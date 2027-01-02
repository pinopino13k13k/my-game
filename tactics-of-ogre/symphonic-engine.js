/**
 * symphonic-engine.js
 * =====================================================================
 * 生楽器録音データ（SoundFont / smplr）＋ コンサートホール残響 ＋
 * ステレオ座席配置 ＋ マスタリングEQ・コンプレッサーによる
 * 「重厚オーケストラ音源エンジン」（無料・APIキー不要・ビルド不要）
 *
 * - TACTICS OF OGRE の既存 AudioContext と安全に共有でき、
 *   オフラインや CDN 障害時は自動で内蔵オーケストラ音源へフォールバックします。
 * =====================================================================
 */

// CDN からモダンな SoundFont ライブラリ smplr を動的インポートする URL
const SMPLR_CDN_URLS = [
  'https://esm.sh/smplr',
  'https://unpkg.com/smplr?module',
];

/**
 * フルオーケストラの座席配置と音量バランス定義
 * pan: -1.0（左）〜 0.0（中央）〜 +1.0（右）
 * wet: コンサートホール残響の深さ（奥の楽器ほど響きを深くする）
 */
export const ORCHESTRA_INSTRUMENTS = {
  strings:    { gm: 'string_ensemble_1', label: '弦楽合奏（ストリングス）', pan: -0.35, gain: 0.85, wet: 0.45 },
  cello:      { gm: 'cello',             label: 'チェロ',                   pan:  0.26, gain: 0.90, wet: 0.40 },
  contrabass: { gm: 'contrabass',        label: 'コントラバス',             pan:  0.42, gain: 1.00, wet: 0.35 },
  horn:       { gm: 'french_horn',       label: 'フレンチホルン',           pan: -0.18, gain: 0.95, wet: 0.52 },
  trumpet:    { gm: 'trumpet',           label: 'トランペット',             pan:  0.20, gain: 0.78, wet: 0.50 },
  trombone:   { gm: 'trombone',          label: 'トロンボーン',             pan:  0.34, gain: 0.88, wet: 0.50 },
  tuba:       { gm: 'tuba',              label: 'チューバ',                 pan:  0.46, gain: 0.98, wet: 0.42 },
  timpani:    { gm: 'timpani',           label: 'ティンパニ',               pan: -0.06, gain: 1.08, wet: 0.58 },
  harp:       { gm: 'orchestral_harp',   label: 'オーケストラハープ',       pan: -0.46, gain: 0.75, wet: 0.55 },
  choir:      { gm: 'choir_aahs',        label: '聖歌隊（クワイア）',       pan:  0.00, gain: 0.72, wet: 0.68 },
  flute:      { gm: 'flute',             label: 'フルート',                 pan: -0.14, gain: 0.66, wet: 0.48 },
};

/**
 * 音名（例: "G4", "Eb3", "F#5"）または MIDI番号を MIDIノート番号に正規化する
 */
export function noteToMidi(note) {
  if (typeof note === 'number') return note;
  const match = String(note).trim().match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!match) return 60;
  const baseMap = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let semitone = baseMap[match[1].toUpperCase()];
  if (match[2] === '#') semitone += 1;
  if (match[2] === 'b') semitone -= 1;
  const octave = parseInt(match[3], 10);
  return (octave + 1) * 12 + semitone;
}

/**
 * コンサートホール残響用のステレオ・インパルス応答（温かい木造ホールの響き）を生成する
 */
function createConcertHallImpulse(ctx, durationSec = 2.8, decay = 2.5) {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      // 最初の 0.04 秒は初期反射音（ホールの壁からの跳ね返り）を強調
      const earlyBoost = i < sampleRate * 0.04 ? 1.35 : 1.0;
      const white = (Math.random() * 2 - 1) * env * earlyBoost;
      lp = lp * 0.62 + white * 0.38;
      data[i] = lp * (ch === 0 ? 1.0 : 0.96);
    }
  }
  return impulse;
}

/**
 * smplr のバージョン差（関数呼び出し vs new 呼び出し / load vs ready）を吸収する安全ラッパー
 */
function instantiateSoundfont(SoundfontCtor, ctx, options) {
  try {
    return new SoundfontCtor(ctx, options);
  } catch (_) {
    return SoundfontCtor(ctx, options);
  }
}

async function waitSoundfontReady(inst) {
  if (!inst) return;
  const pending = inst.load ?? inst.ready ?? inst.loaded;
  if (pending && typeof pending.then === 'function') {
    await pending;
  }
}

/**
 * 重厚オーケストラ SoundFont エンジンクラス
 */
export class SymphonicEngine {
  constructor(options = {}) {
    this.kit = options.kit || 'MusyngKite'; // 高品質オーケストラ音源キット
    this.reverbMix = options.reverbMix ?? 0.44; // ホール残響の量（0.0〜1.0）
    this.masterVolume = options.masterVolume ?? 0.90;
    this.onProgress = options.onProgress || null;

    this.ctx = options.audioContext || null;
    this.outputNode = options.destination || null;
    this.masterGain = null;
    this.reverbGain = null;
    this.dryBus = null;
    this.reverbNode = null;
    this.instruments = new Map(); // key -> { sf, inputGain, panner, drySend, wetSend, spec }
    this.smplrLoaded = false;
    this.isReady = false;
    this.usingFallback = false;
    this._initPromise = null;
    this._scheduledHandles = [];
  }

  /**
   * 音響システムと生楽器 SoundFont を初期化する（初回ユーザー操作内で呼ぶ）
   */
  async init(instrumentKeys = Object.keys(ORCHESTRA_INSTRUMENTS), options = {}) {
    if (options.audioContext && !this.ctx) {
      this.ctx = options.audioContext;
    }
    if (options.destination && !this.outputNode) {
      this.outputNode = options.destination;
    }
    if (this._initPromise) return this._initPromise;

    this._initPromise = this._doInit(instrumentKeys);
    return this._initPromise;
  }

  async _doInit(instrumentKeys) {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (!this.masterGain) {
      this._buildMasterChain();
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (_) {}
    }

    // smplr ライブラリを CDN から読み込み（オフライン時は自動でフォールバック通知）
    let SoundfontCtor = null;
    for (const url of SMPLR_CDN_URLS) {
      try {
        const mod = await import(url);
        if (mod && mod.Soundfont) {
          SoundfontCtor = mod.Soundfont;
          break;
        }
      } catch (err) {
        console.warn(`[SymphonicEngine] CDN 読み込み失敗 (${url}):`, err);
      }
    }

    if (!SoundfontCtor) {
      this.usingFallback = true;
      this.isReady = true;
      if (this.onProgress) {
        this.onProgress({ loaded: 0, total: instrumentKeys.length, done: true, fallback: true });
      }
      return false;
    }

    // 指定された生楽器を並列で読み込み、オーケストラ座席バスへ接続する
    const targets = instrumentKeys.filter((k) => ORCHESTRA_INSTRUMENTS[k] && !this.instruments.has(k));
    let doneCount = 0;
    let successCount = 0;
    const total = targets.length || 1;

    await Promise.all(
      targets.map(async (key) => {
        const spec = ORCHESTRA_INSTRUMENTS[key];
        const channel = this._createInstrumentBus(spec);
        let sf = null;

        try {
          sf = instantiateSoundfont(SoundfontCtor, this.ctx, {
            instrument: spec.gm,
            kit: this.kit,
            destination: channel.inputGain,
            volume: 112,
            decayTime: 0.48,
          });
          await waitSoundfontReady(sf);
        } catch (err) {
          // MusyngKite が失敗したら FluidR3_GM で再試行
          try {
            sf = instantiateSoundfont(SoundfontCtor, this.ctx, {
              instrument: spec.gm,
              kit: 'FluidR3_GM',
              destination: channel.inputGain,
              volume: 112,
              decayTime: 0.48,
            });
            await waitSoundfontReady(sf);
          } catch (err2) {
            console.warn(`[SymphonicEngine] 楽器 ${key} の読込に失敗:`, err2);
            sf = null;
          }
        }

        if (sf) successCount += 1;
        this.instruments.set(key, { ...channel, sf, spec });
        doneCount += 1;
        if (this.onProgress) {
          this.onProgress({
            loaded: doneCount,
            readyCount: successCount,
            total,
            instrument: key,
            done: doneCount >= total,
            fallback: successCount === 0 && doneCount >= total,
          });
        }
      })
    );

    this.smplrLoaded = successCount > 0;
    this.usingFallback = successCount === 0;
    this.isReady = true;
    return this.smplrLoaded;
  }

  /**
   * マスター音響チェーン（低音強調EQ → ホール艶出しEQ → 迫力コンプレッサー → マスター音量）を構築
   */
  _buildMasterChain() {
    const ctx = this.ctx;

    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 0.88;

    // コンサートホール残響（2.8秒の温かい木造大ホール）
    this.reverbNode = ctx.createConvolver();
    this.reverbNode.buffer = createConcertHallImpulse(ctx, 2.8, 2.5);

    this.reverbGain = ctx.createGain();
    this.reverbGain.gain.value = this.reverbMix;

    // 重厚な低音を支えるローシェルフEQ（120Hz 以下を +3.8dB）
    const warmthEq = ctx.createBiquadFilter();
    warmthEq.type = 'lowshelf';
    warmthEq.frequency.value = 120;
    warmthEq.gain.value = 3.8;

    // 金管と弦楽の輪郭を引き立てるプレゼンスEQ（2.8kHz を +1.5dB）
    const presenceEq = ctx.createBiquadFilter();
    presenceEq.type = 'peaking';
    presenceEq.frequency.value = 2800;
    presenceEq.Q.value = 1.2;
    presenceEq.gain.value = 1.5;

    // 複数楽器を重ねても音割れせず迫力をまとめるマスタリング・コンプレッサー
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.18;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.masterVolume;

    this.dryBus.connect(warmthEq);
    this.reverbNode.connect(this.reverbGain);
    this.reverbGain.connect(warmthEq);

    warmthEq.connect(presenceEq);
    presenceEq.connect(compressor);
    compressor.connect(this.masterGain);
    this.masterGain.connect(this.outputNode || ctx.destination);
  }

  /**
   * 楽器ごとのステレオ定位（オーケストラ座席配置）とホール残響センドを作成
   */
  _createInstrumentBus(spec) {
    const ctx = this.ctx;
    const inputGain = ctx.createGain();
    inputGain.gain.value = spec.gain;

    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const drySend = ctx.createGain();
    drySend.gain.value = 1.0;

    const wetSend = ctx.createGain();
    wetSend.gain.value = spec.wet;

    if (panner) {
      panner.pan.value = spec.pan;
      inputGain.connect(panner);
      panner.connect(drySend);
      panner.connect(wetSend);
    } else {
      inputGain.connect(drySend);
      inputGain.connect(wetSend);
    }

    drySend.connect(this.dryBus);
    wetSend.connect(this.reverbNode);

    return { inputGain, panner, drySend, wetSend };
  }

  /**
   * 指定した楽器の生 SoundFont が利用可能か判定する
   */
  hasInstrument(key) {
    const ch = this.instruments.get(key);
    return Boolean(ch && ch.sf);
  }

  /**
   * 少なくとも1つ以上の生楽器が鳴らせる状態か
   */
  hasAnyInstrument() {
    for (const ch of this.instruments.values()) {
      if (ch && ch.sf) return true;
    }
    return false;
  }

  /**
   * マスター音量を滑らかに変更する（ダッキングや音量バランス用）
   */
  setVolume(value) {
    this.masterVolume = Math.max(0, Math.min(1.5, value));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  /**
   * 指定した生楽器で 1 音または和音を鳴らす（利用不可なら false を返し呼び出し側フォールバックへ）
   */
  playNote(instrumentKey, noteOrChord, { time = null, duration = 1.2, velocity = 96 } = {}) {
    if (!this.ctx) return false;
    const ch = this.instruments.get(instrumentKey);
    if (!ch || !ch.sf) return false;

    const when = time ?? this.ctx.currentTime + 0.01;
    const notes = Array.isArray(noteOrChord) ? noteOrChord : [noteOrChord];
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));

    for (const n of notes) {
      const midi = noteToMidi(n);
      try {
        const handle = ch.sf.start({
          note: midi,
          time: when,
          duration: Math.max(0.08, duration),
          velocity: vel,
        });
        if (handle) this._scheduledHandles.push(handle);
      } catch (_) {}
    }

    // 古いハンドル配列が肥大化しないよう適度に間引く
    if (this._scheduledHandles.length > 400) {
      this._scheduledHandles = this._scheduledHandles.slice(-220);
    }
    return true;
  }

  /**
   * 再生中・予約済みの生楽器音をすべて即座に停止する
   */
  stopAll() {
    for (const h of this._scheduledHandles) {
      try {
        if (typeof h === 'function') h();
        else if (h && typeof h.stop === 'function') h.stop();
      } catch (_) {}
    }
    this._scheduledHandles = [];
    for (const { sf } of this.instruments.values()) {
      try {
        if (sf && typeof sf.stop === 'function') sf.stop();
      } catch (_) {}
    }
  }
}

// 既存の非モジュール構成（window.TacticsOgre）からもすぐ使えるようグローバル登録
if (typeof window !== 'undefined') {
  const TOG = (window.TacticsOgre = window.TacticsOgre || {});
  TOG.SymphonicEngine = SymphonicEngine;
  TOG.ORCHESTRA_INSTRUMENTS = ORCHESTRA_INSTRUMENTS;
}
