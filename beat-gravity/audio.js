/* =====================================================================
 * audio.js — Web Audio API を使ったハードロックBGM＆効果音エンジン
 * 音声ファイルを使わずに、ブラウザ内でドラム・歪みギター・ツインリード・
 * ベース・シンセアルペジオの華やかなハードロック演奏を生成します。
 * ===================================================================== */
(() => {
  'use strict';

  // 音名（MIDIノート番号）を周波数（Hz）へ変換する便利関数
  // 例: 69 = A4(440Hz), 60 = C4, 57 = A3
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // Aマイナースケール上で美しくハモる3度上の音程を返す（ツインギター用）
  function getDiatonicThird(midiNote) {
    const pc = ((midiNote % 12) + 12) % 12;
    const shift = (pc === 0 || pc === 5 || pc === 7) ? 4 : 3;
    return midiNote + shift;
  }

  // 選べるBGMジャンル一覧（今後さらにジャンルを増やしやすい構造）
  const BGM_GENRES = [
    { id: 'rock',     name: 'ハードロック',       short: '🎸 ロック' },
    { id: 'edm',      name: 'EDM',                short: '🎧 EDM' },
    { id: 'chiptune', name: '8bitチップチューン', short: '👾 8bit' }
  ];

  // ===== 8bitチップチューン調 16小節楽曲データ（王道レトロ・アクション風） =====
  // 1〜8小節: 軽快な冒険Aメロ / 9〜16小節: 熱血ピロリロ・アルペジオ＆ハモリサビ
  const CHIP_BARS = [
    // --- Aメロ（1〜8小節：ワクワク駆け抜ける王道カノン進行系） ---
    { root: 48, chord: [60, 64, 67], section: 'A' }, // 1: C
    { root: 43, chord: [55, 59, 62], section: 'A' }, // 2: G
    { root: 45, chord: [57, 60, 64], section: 'A' }, // 3: Am
    { root: 40, chord: [52, 55, 59], section: 'A', fill: true }, // 4: Em
    { root: 41, chord: [53, 57, 60], section: 'A' }, // 5: F
    { root: 48, chord: [60, 64, 67], section: 'A' }, // 6: C
    { root: 50, chord: [62, 65, 69], section: 'A' }, // 7: Dm
    { root: 43, chord: [55, 59, 62], section: 'A', fill: true }, // 8: G（サビへ！）

    // --- サビ（9〜16小節：熱血8bitアクション・サビ！） ---
    { root: 45, chord: [57, 60, 64], section: 'B' }, // 9:  Am
    { root: 41, chord: [53, 57, 60], section: 'B' }, // 10: F
    { root: 43, chord: [55, 59, 62], section: 'B' }, // 11: G
    { root: 48, chord: [60, 64, 67], section: 'B' }, // 12: C
    { root: 50, chord: [62, 65, 69], section: 'B' }, // 13: Dm
    { root: 40, chord: [52, 55, 59], section: 'B' }, // 14: Em
    { root: 41, chord: [53, 57, 60], section: 'B' }, // 15: F
    { root: 43, chord: [55, 59, 62], section: 'B', fill: true } // 16: G（ループ頭へ！）
  ];

  // 8bitパルス波メインメロディ（8分音符8個 / 小節）
  const CHIP_LEAD = [
    // Aメロ（軽快でキャッチーなピコピコ・フレーズ）
    [72, 76, 79, null, 76, 74, 72, 74],   // 1: C
    [71, 74, 79, null, 74, 72, 71, 67],   // 2: G
    [69, 72, 76, null, 72, 71, 69, 71],   // 3: Am
    [71, 74, 76, null, 79, 76, 74, 71],   // 4: Em
    [77, 76, 72, null, 74, 76, 77, 81],   // 5: F
    [79, 76, 72, null, 76, 79, 84, null], // 6: C
    [81, 79, 77, 74, 77, 81, 79, 77],     // 7: Dm
    [79, null, 74, 76, 79, 81, 83, 86],   // 8: G（ピコピコ駆け上がり！）

    // サビ（熱血ヒーロー風の爽快メロディ）
    [81, null, 79, 81, 84, null, 81, 79], // 9:  Am
    [77, null, 76, 77, 81, null, 77, 76], // 10: F
    [79, null, 74, 79, 83, null, 81, 79], // 11: G
    [84, null, 79, 76, 79, 84, 83, 79],   // 12: C
    [86, null, 84, 81, 86, null, 84, 81], // 13: Dm
    [83, null, 79, 76, 83, null, 81, 79], // 14: Em
    [81, 84, 86, 84, 81, 79, 77, 81],     // 15: F（大団円へ！）
    [79, 83, 86, 83, 86, 88, 91, null]    // 16: G（ハイトーン決め！）
  ];

  // ===== EDM調 16小節楽曲データ（キー：Aマイナー／Cメジャー・王道フェスEDM進行） =====
  // 1〜6小節: メロディック・プラック＆4つ打ち / 7〜8小節: 盛り上げビルドアップ / 9〜16小節: 爆発ドロップ！
  const EDM_BARS = [
    // --- Aセクション（1〜8小節：ブレイク＆ビルドアップ） ---
    { root: 41, chord: [53, 57, 60, 64], section: 'build', riser: 0 }, // 1: Fmaj7
    { root: 43, chord: [55, 59, 62, 67], section: 'build', riser: 0 }, // 2: G
    { root: 45, chord: [57, 60, 64, 67], section: 'build', riser: 0 }, // 3: Am7
    { root: 48, chord: [60, 64, 67, 71], section: 'build', riser: 0 }, // 4: Cmaj7
    { root: 41, chord: [53, 57, 60, 64], section: 'build', riser: 0 }, // 5: Fmaj7
    { root: 43, chord: [55, 59, 62, 67], section: 'build', riser: 0 }, // 6: G
    { root: 45, chord: [57, 60, 64, 69], section: 'build', riser: 1 }, // 7: Am（スネア8分ロール開始）
    { root: 43, chord: [55, 59, 62, 67], section: 'build', riser: 2 }, // 8: G（スネア16分連打→ドロップへ！）

    // --- Bセクション（9〜16小節：爆発ドロップ！スーパーソー＆バウンスベース） ---
    { root: 41, chord: [53, 57, 60, 64], section: 'drop', riser: 0 }, // 9:  Fmaj7
    { root: 43, chord: [55, 59, 62, 67], section: 'drop', riser: 0 }, // 10: G
    { root: 40, chord: [52, 55, 59, 64], section: 'drop', riser: 0 }, // 11: Em7
    { root: 45, chord: [57, 60, 64, 69], section: 'drop', riser: 0 }, // 12: Am
    { root: 41, chord: [53, 57, 60, 64], section: 'drop', riser: 0 }, // 13: Fmaj7
    { root: 43, chord: [55, 59, 62, 67], section: 'drop', riser: 0 }, // 14: G
    { root: 48, chord: [60, 64, 67, 72], section: 'drop', riser: 0 }, // 15: C
    { root: 43, chord: [55, 59, 62, 67], section: 'drop', riser: 0, fill: true } // 16: G (キメ!)
  ];

  // EDMドロップ＆ブレイクのキャッチーなシンセリード・メロディ（8分音符8個 / 小節）
  const EDM_LEAD = [
    // Aセクション（透き通るプラックシンセのメロディ）
    [76, null, 72, null, 76, 79, 76, null], // 1: F
    [74, null, 71, null, 74, 79, 74, null], // 2: G
    [72, null, 69, null, 72, 76, 72, null], // 3: Am
    [76, null, 79, null, 81, 79, 76, 74],   // 4: C
    [76, null, 72, 76, 79, null, 76, 72],   // 5: F
    [74, null, 71, 74, 79, null, 76, 74],   // 6: G
    [72, 76, 79, 76, 81, 79, 76, 79],       // 7: Am（上昇フレーズ）
    [79, 81, 83, 81, 83, 84, 86, 88],       // 8: G（駆け上がり！）

    // Bセクション（フェス系アゲアゲ・ドロップフック！）
    [81, null, 79, 81, 84, null, 81, 79],   // 9:  F
    [79, null, 76, 79, 83, null, 79, 76],   // 10: G
    [76, null, 79, 83, 81, null, 79, 76],   // 11: Em
    [72, null, 76, 79, 81, null, 79, 76],   // 12: Am
    [81, null, 84, 81, 86, null, 84, 81],   // 13: F（最高潮！）
    [83, null, 86, 83, 88, null, 86, 83],   // 14: G
    [84, null, 83, 81, 79, null, 76, 79],   // 15: C
    [83, 83, null, 86, 84, 83, 79, null]    // 16: G（ドロップ締め）
  ];

  // オーバードライブ／ディストーション用の歪みカーブを作る
  function makeDistortionCurve(amount) {
    const samples = 1024;
    const curve = new Float32Array(samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  // ===== 16小節の華やかハードロック楽曲データ（キー：Aマイナー） =====
  // 1小節 = 4拍、合計16小節（前半8小節：疾走Aメロ / 後半8小節：華やかツインリード・サビ）
  // root: ベースのルート音(MIDI), chord: パワーコード＆シンセ和音構成音
  const BARS = [
    // --- Aメロ（1〜8小節）：王道疾走ロックリフ ---
    { root: 45, chord: [57, 60, 64], section: 'A' }, // 1: Am
    { root: 45, chord: [57, 60, 64], section: 'A' }, // 2: Am
    { root: 41, chord: [53, 57, 60], section: 'A' }, // 3: F
    { root: 43, chord: [55, 59, 62], section: 'A', fill: true }, // 4: G (フィル)
    { root: 45, chord: [57, 60, 64], section: 'A' }, // 5: Am
    { root: 48, chord: [60, 64, 67], section: 'A' }, // 6: C
    { root: 50, chord: [62, 65, 69], section: 'A' }, // 7: Dm
    { root: 40, chord: [52, 56, 59], section: 'A', fill: true }, // 8: E (サビ前盛り上げ)

    // --- サビ（9〜16小節）：華やかメロディック・ハードロック ---
    { root: 41, chord: [53, 57, 60], section: 'B' }, // 9:  F
    { root: 43, chord: [55, 59, 62], section: 'B' }, // 10: G
    { root: 40, chord: [52, 55, 59], section: 'B' }, // 11: Em
    { root: 45, chord: [57, 60, 64], section: 'B' }, // 12: Am
    { root: 41, chord: [53, 57, 60], section: 'B' }, // 13: F
    { root: 43, chord: [55, 59, 62], section: 'B' }, // 14: G
    { root: 48, chord: [60, 64, 67], section: 'B' }, // 15: C
    { root: 40, chord: [52, 56, 59], section: 'B', fill: true } // 16: E7 (ループ頭へ爆発)
  ];

  // 各小節のリードギター・メロディ（8分音符8個 / 小節、nullは休符または伸ばし）
  // 音域は高めのA4(69)〜A5(81)で華やかに抜けるように設計
  const LEAD_MELODY = [
    // Aメロ（キレのあるハードロック・リフ）
    [69, null, 72, 76, 74, null, 72, 71], // 1: Am
    [69, null, 67, 69, 72, null, 71, 69], // 2: Am
    [65, null, 69, 72, 74, null, 72, 69], // 3: F
    [67, null, 71, 74, 76, null, 74, 71], // 4: G
    [69, null, 72, 76, 79, null, 76, 74], // 5: Am
    [72, null, 76, 79, 76, null, 74, 72], // 6: C
    [74, null, 77, 81, 79, null, 77, 74], // 7: Dm
    [76, 76, 79, 76, 74, 72, 71, 76],     // 8: E (駆け上がり)

    // サビ（華やかに歌い上げるツインリード・メロディ）
    [77, null, 76, 77, 81, null, 79, 77], // 9:  F
    [79, null, 76, 79, 83, null, 81, 79], // 10: G
    [76, null, 74, 76, 79, null, 76, 74], // 11: Em
    [72, null, 74, 76, 81, null, 79, 76], // 12: Am
    [77, null, 79, 81, 84, null, 81, 79], // 13: F (最高潮!)
    [79, null, 81, 83, 86, null, 83, 79], // 14: G
    [84, null, 83, 81, 79, null, 76, 79], // 15: C
    [80, null, 83, 80, 79, 76, 79, 83]    // 16: E (キメ!)
  ];

  class BeatAudioEngine {
    constructor() {
      // 音のON/OFF状態（デフォルトはON）
      this.enabled = true;
      // 現在のBGMジャンル（'rock' | 'edm'）
      this.genre = 'rock';
      // ブラウザの音声再生エンジン（最初の操作時に作成します）
      this.ctx = null;
      // iPhone Safariの音声ロックを無音再生で解除済みかどうか
      this.unlocked = false;

      // 使い回す音声ノード・バッファ（処理負荷を軽く保つため）
      this.masterComp = null;
      this.bgmGain = null;
      this.sfxGain = null;
      this.guitarBus = null;
      this.chordGuitarBus = null;
      this.noiseBuffer = null;
    }

    // 音声ミキサー・歪みギター用アンプ・ノイズ音源を初期化
    initAudioGraph() {
      if (!this.ctx || this.masterComp) return;

      // 全体の音割れを防ぎつつドラムとベースの迫力を出すコンプレッサー
      this.masterComp = this.ctx.createDynamicsCompressor();
      this.masterComp.threshold.value = -10;
      this.masterComp.knee.value = 14;
      this.masterComp.ratio.value = 5;
      this.masterComp.attack.value = 0.004;
      this.masterComp.release.value = 0.12;
      this.masterComp.connect(this.ctx.destination);

      // BGM用と効果音用で音量バランスを分ける
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.78;
      this.bgmGain.connect(this.masterComp);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.98;
      this.sfxGain.connect(this.masterComp);

      // リード＆パワーコード用 強歪みエレキギターチェーン
      const dist = this.ctx.createWaveShaper();
      dist.curve = makeDistortionCurve(32);
      dist.oversample = '2x';

      const cabFilter = this.ctx.createBiquadFilter();
      cabFilter.type = 'lowpass';
      cabFilter.frequency.value = 3400;
      cabFilter.Q.value = 1.2;

      const midBoost = this.ctx.createBiquadFilter();
      midBoost.type = 'peaking';
      midBoost.frequency.value = 1400;
      midBoost.Q.value = 1.0;
      midBoost.gain.value = 4.5;

      dist.connect(midBoost);
      midBoost.connect(cabFilter);
      cabFilter.connect(this.bgmGain);
      this.guitarBus = dist;

      // 和音ギター専用クランチ・オーバードライブ（3度の響きが濁らず華やかに抜ける歪み）
      const crunch = this.ctx.createWaveShaper();
      crunch.curve = makeDistortionCurve(15);
      crunch.oversample = '2x';

      const chordHp = this.ctx.createBiquadFilter();
      chordHp.type = 'highpass';
      chordHp.frequency.value = 260; // ベース帯域を邪魔しないよう低音をスッキリ整理

      const chordLp = this.ctx.createBiquadFilter();
      chordLp.type = 'lowpass';
      chordLp.frequency.value = 4200;

      const chordPresence = this.ctx.createBiquadFilter();
      chordPresence.type = 'peaking';
      chordPresence.frequency.value = 2400;
      chordPresence.gain.value = 3.5;

      crunch.connect(chordHp);
      chordHp.connect(chordPresence);
      chordPresence.connect(chordLp);
      chordLp.connect(this.bgmGain);
      this.chordGuitarBus = crunch;

      // スネア・ハイハット・シンバル用のホワイトノイズ（1.5秒分を作って使い回す）
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 1.5);
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    // クリックやタップの同期処理の中で音声エンジンを起動・解除する（iOS Safari対策）
    unlock() {
      try {
        if (!this.ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            this.ctx = new AudioCtx();
          }
        }
        if (!this.ctx) return;

        this.initAudioGraph();

        // iPhoneでは通知やアプリ切替で 'interrupted' 状態になることもあるため両方復帰する
        if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
          this.ctx.resume().catch(() => {});
        }

        // 初回のみごく短い無音を同期再生して、iOSの音声制限を確実に解除する
        if (!this.unlocked) {
          const silentBuffer = this.ctx.createBuffer(1, 1, 22050);
          const source = this.ctx.createBufferSource();
          source.buffer = silentBuffer;
          source.connect(this.ctx.destination);
          source.start(0);
          this.unlocked = true;
        }
      } catch (e) {
        // 音声が使えない環境でもゲーム自体は止まらないようにする
      }
    }

    // サウンドのON/OFFを切り替えて、今の状態を返す
    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) {
        this.unlock();
        if (this.bgmGain && this.ctx) {
          this.bgmGain.gain.setTargetAtTime(0.78, this.ctx.currentTime, 0.02);
        }
      } else if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.02);
      }
      return this.enabled;
    }

    // 選べるBGMジャンル一覧を返す
    getGenres() {
      return BGM_GENRES;
    }

    // 現在のBGMジャンル設定オブジェクトを返す
    getGenre() {
      return BGM_GENRES.find((g) => g.id === this.genre) || BGM_GENRES[0];
    }

    // BGMジャンルを指定IDへ切り替える
    setGenre(genreId) {
      const found = BGM_GENRES.find((g) => g.id === genreId);
      if (found) {
        this.genre = found.id;
      }
      return this.getGenre();
    }

    // 次のBGMジャンルへ循環切り替えする
    cycleGenre() {
      const idx = BGM_GENRES.findIndex((g) => g.id === this.genre);
      const next = BGM_GENRES[(idx + 1) % BGM_GENRES.length];
      this.genre = next.id;
      return next;
    }

    // ゲーム開始・リトライ時にBGM音量をしっかり戻す
    resetBgm() {
      if (!this.ctx || !this.bgmGain) return;
      const t = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(t);
      this.bgmGain.gain.setValueAtTime(this.enabled ? 0.78 : 0.0001, t);
    }

    // ゲームオーバー時にBGMの余韻をスッと下げてミス音を聞きやすくする
    stopBgm() {
      if (!this.ctx || !this.bgmGain) return;
      const t = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(t);
      this.bgmGain.gain.setTargetAtTime(0.0001, t, 0.04);
    }

    // =================================================================
    // ハードロック各楽器の生成メソッド
    // =================================================================

    // 1. パワフルなロック・キック（バスドラム・重低音とアタックを強化）
    triggerKick(t, accent = 1.0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(175, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);

      gain.gain.setValueAtTime(0.62 * accent, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + 0.22);

      // ビーターのアタック音（カチッという力強い輪郭）
      const click = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(1050, t);
      click.frequency.exponentialRampToValueAtTime(110, t + 0.028);
      cg.gain.setValueAtTime(0.25 * accent, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.034);
      click.connect(cg);
      cg.connect(this.bgmGain);
      click.start(t);
      click.stop(t + 0.04);
    }

    // 2. 抜けの良いロック・スネアドラム（存在感を大幅アップ）
    triggerSnare(t, accent = 1.0) {
      // スナッピー（ジャッというノイズ成分）
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2200;
      filter.Q.value = 0.65;

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.48 * accent, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

      noise.connect(filter);
      filter.connect(ng);
      ng.connect(this.bgmGain);
      noise.start(t);
      noise.stop(t + 0.2);

      // 胴鳴り（バーンッという太い芯）
      const body = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(235, t);
      body.frequency.exponentialRampToValueAtTime(115, t + 0.09);
      bg.gain.setValueAtTime(0.4 * accent, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      body.connect(bg);
      bg.connect(this.bgmGain);
      body.start(t);
      body.stop(t + 0.14);
    }

    // 3. ハイハット（クローズ／オープン）
    triggerHiHat(t, isOpen = false, volume = 0.14) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = isOpen ? 6800 : 8400;

      const gain = this.ctx.createGain();
      const dur = isOpen ? 0.24 : 0.06;
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      noise.connect(hp);
      hp.connect(gain);
      gain.connect(this.bgmGain);
      noise.start(t);
      noise.stop(t + dur + 0.02);
    }

    // 4. 華やかなクラッシュシンバル（セクション頭で「シャーーーン！」）
    triggerCrash(t) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 5000;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.34, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.0);

      noise.connect(hp);
      hp.connect(gain);
      gain.connect(this.bgmGain);
      noise.start(t);
      noise.stop(t + 1.05);
    }

    // 5. フィルイン用のロック・タム（迫力アップ）
    triggerTom(t, startFreq, endFreq) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.13);
      gain.gain.setValueAtTime(0.42, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + 0.19);
    }

    // 6. 歪みパワーコード・エレキギター（低音のザクザク刻み）
    triggerPowerChord(t, rootMidi, dur, isMuted = false) {
      const intervals = isMuted ? [0, 7] : [0, 7, 12];
      const vol = isMuted ? 0.048 : 0.062;

      intervals.forEach((semi) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        // ほんのわずかにチューニングをずらして厚み（コーラス感）を出す
        const freq = midiToFreq(rootMidi + semi + 12);
        osc.frequency.setValueAtTime(freq, t);
        osc.detune.value = semi === 7 ? 5 : -4;

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        osc.connect(gain);
        gain.connect(this.guitarBus);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      });
    }

    // 6.5 華やかな和音エレキギター（フルコードを弦を弾き下ろすようにジャラーンと鳴らす）
    triggerChordGuitar(t, chordMidis, dur, accent = 1.0) {
      // ルート・3度・5度 ＋ トップのオクターブで4和音にする
      const notes = [chordMidis[0], chordMidis[1], chordMidis[2], chordMidis[0] + 12];
      const vol = 0.064 * accent;

      notes.forEach((midi, idx) => {
        // 弦を順番にかき鳴らす（ストラミング）ことで生々しい和音ギター感を出す
        const start = t + idx * 0.011;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(midi), start);
        osc.detune.value = (idx % 2 === 0 ? -5 : 6);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(vol, start + 0.009);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

        osc.connect(gain);
        gain.connect(this.chordGuitarBus);
        osc.start(start);
        osc.stop(start + dur + 0.03);
      });
    }

    // 7. 歌うリードギター（サビでは3度上を重ねて華やかなツインリードに！）
    triggerLeadGuitar(t, midiNote, dur, withHarmony = false) {
      const playVoice = (note, detuneCents, gainLevel) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        const freq = midiToFreq(note);
        osc.frequency.setValueAtTime(freq, t);
        osc.detune.value = detuneCents;

        // 音に艶を出す軽いビブラート
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 6.2;
        lfoGain.gain.value = 10; // ±10セントの揺れ
        lfo.connect(lfoGain);
        lfoGain.connect(osc.detune);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(gainLevel, t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        osc.connect(gain);
        gain.connect(this.guitarBus);

        osc.start(t);
        lfo.start(t);
        osc.stop(t + dur + 0.03);
        lfo.stop(t + dur + 0.03);
      };

      playVoice(midiNote, 0, 0.082);
      if (withHarmony) {
        // Aマイナースケール上で美しくハモる3度上を重ねて華やかなツインリードに
        playVoice(getDiatonicThird(midiNote), 6, 0.052);
      }
    }

    // 8. 重厚な2層ロックベース（太い低音の芯 ＋ ゴリゴリしたピック弾きの輪郭）
    triggerBass(t, rootMidi, dur) {
      const freq = midiToFreq(rootMidi);

      // ① どっしり支えるサブ低音（三角波）
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(freq, t);
      subGain.gain.setValueAtTime(0.32, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      subOsc.connect(subGain);
      subGain.connect(this.bgmGain);
      subOsc.start(t);
      subOsc.stop(t + dur + 0.02);

      // ② ゴリゴリ前に抜けるピック弾き成分（ノコギリ波＋フィルター）
      const gritOsc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gritGain = this.ctx.createGain();
      gritOsc.type = 'sawtooth';
      gritOsc.frequency.setValueAtTime(freq, t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, t);
      filter.frequency.exponentialRampToValueAtTime(260, t + dur);

      gritGain.gain.setValueAtTime(0.24, t);
      gritGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      gritOsc.connect(filter);
      filter.connect(gritGain);
      gritGain.connect(this.bgmGain);
      gritOsc.start(t);
      gritOsc.stop(t + dur + 0.02);
    }

    // 9. 華やかシンセ・アルペジオ＆ブラスコード（キラキラ感をプラス）
    triggerSynthArp(t, midiNote, dur, vol = 0.065) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(midiToFreq(midiNote + 12), t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3600, t);
      filter.frequency.exponentialRampToValueAtTime(900, t + dur);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // サビをゴージャスにするロックオルガン／ブラスの白玉コード
    triggerBrassChord(t, chordMidis, dur) {
      chordMidis.forEach((m) => {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(m), t);
        osc.detune.value = (Math.random() - 0.5) * 8;

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1900, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.028, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(t);
        osc.stop(t + dur + 0.03);
      });
    }

    // =================================================================
    // EDM調 楽器の生成メソッド（4つ打ち・クラップ・スーパーソー・プラック）
    // =================================================================

    // EDM用 クラブ仕様の極太4つ打ちキック（ズンッ！と沈み込む低音）
    triggerEdmKick(t, accent = 1.0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, t);
      osc.frequency.exponentialRampToValueAtTime(46, t + 0.085);
      osc.frequency.exponentialRampToValueAtTime(36, t + 0.22);

      gain.gain.setValueAtTime(0.68 * accent, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + 0.26);

      // 短いパンチ音（クラブキックの輪郭）
      const punch = this.ctx.createOscillator();
      const pg = this.ctx.createGain();
      punch.type = 'triangle';
      punch.frequency.setValueAtTime(1200, t);
      punch.frequency.exponentialRampToValueAtTime(140, t + 0.02);
      pg.gain.setValueAtTime(0.22 * accent, t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + 0.024);
      punch.connect(pg);
      pg.connect(this.bgmGain);
      punch.start(t);
      punch.stop(t + 0.03);
    }

    // EDM用 ハンドクラップ（3連の極短バーストで「パァン！」と華やかに広がる拍手音）
    triggerClap(t, accent = 1.0) {
      [0, 0.011, 0.022].forEach((offset, idx) => {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1600;
        bp.Q.value = 0.9;

        const gain = this.ctx.createGain();
        const dur = idx === 2 ? 0.17 : 0.022;
        gain.gain.setValueAtTime((idx === 2 ? 0.42 : 0.26) * accent, t + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, t + offset + dur);

        noise.connect(bp);
        bp.connect(gain);
        gain.connect(this.bgmGain);
        noise.start(t + offset);
        noise.stop(t + offset + dur + 0.02);
      });
    }

    // EDM用 ビルドアップ・スネア（ピッチが徐々に上がって爆発を予感させる）
    triggerBuildSnare(t, progress01) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400 + progress01 * 2400;
      bp.Q.value = 1.1;

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22 + progress01 * 0.24, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.bgmGain);
      noise.start(t);
      noise.stop(t + 0.11);

      const tone = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(190 + progress01 * 260, t);
      tg.gain.setValueAtTime(0.18 + progress01 * 0.16, t);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      tone.connect(tg);
      tg.connect(this.bgmGain);
      tone.start(t);
      tone.stop(t + 0.09);
    }

    // EDM用 オフビート・バウンスベース（裏拍で「ウン・ボン！」と跳ねる極太シンセベース）
    triggerEdmBass(t, rootMidi, dur, isDrop = true) {
      const freq = midiToFreq(rootMidi);

      // 極太サブベース（サイン波）
      const sub = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(freq, t);
      sg.gain.setValueAtTime(0.001, t);
      sg.gain.linearRampToValueAtTime(isDrop ? 0.42 : 0.3, t + 0.014);
      sg.gain.exponentialRampToValueAtTime(0.001, t + dur);
      sub.connect(sg);
      sg.connect(this.bgmGain);
      sub.start(t);
      sub.stop(t + dur + 0.02);

      // フィルターがワウッと開くシンセベース（ノコギリ波）
      const saw = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const wg = this.ctx.createGain();
      saw.type = 'sawtooth';
      saw.frequency.setValueAtTime(freq, t);

      filter.type = 'lowpass';
      filter.Q.value = 3.2;
      filter.frequency.setValueAtTime(isDrop ? 1600 : 820, t);
      filter.frequency.exponentialRampToValueAtTime(190, t + dur);

      wg.gain.setValueAtTime(0.001, t);
      wg.gain.linearRampToValueAtTime(isDrop ? 0.24 : 0.16, t + 0.01);
      wg.gain.exponentialRampToValueAtTime(0.001, t + dur);

      saw.connect(filter);
      filter.connect(wg);
      wg.connect(this.bgmGain);
      saw.start(t);
      saw.stop(t + dur + 0.02);
    }

    // EDM用 スーパーソー和音（サイドチェイン風「フワッ」と波打つ華やかシンセコード）
    triggerSuperSawChord(t, chordMidis, dur) {
      const detunes = [-14, 0, 14]; // 3本重ねて分厚いフェスティバル音色に
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, t);
      filter.frequency.exponentialRampToValueAtTime(5200, t + dur * 0.45);
      filter.frequency.exponentialRampToValueAtTime(2200, t + dur);

      // キック直後は音量を抑え、裏拍で一気に膨らむサイドチェイン演出
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.018, t + dur * 0.18);
      env.gain.linearRampToValueAtTime(0.044, t + dur * 0.52);
      env.gain.exponentialRampToValueAtTime(0.001, t + dur);

      filter.connect(env);
      env.connect(this.bgmGain);

      chordMidis.forEach((midi) => {
        const freq = midiToFreq(midi);
        detunes.forEach((dt) => {
          const osc = this.ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t);
          osc.detune.value = dt;
          osc.connect(filter);
          osc.start(t);
          osc.stop(t + dur + 0.03);
        });
      });
    }

    // EDM用 透き通るプラックシンセ（Aセクションやキラキラ装飾用）
    triggerEdmPluck(t, midiNote, dur, vol = 0.09) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midiNote), t);

      filter.type = 'lowpass';
      filter.Q.value = 2.0;
      filter.frequency.setValueAtTime(4800, t);
      filter.frequency.exponentialRampToValueAtTime(480, t + dur);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // EDM用 ドロップの華やかリードシンセ（デチューン2本＋やまびこディレイ付き！）
    triggerEdmLead(t, midiNote, dur, echoDelaySec) {
      const playHit = (startTime, level) => {
        const freq = midiToFreq(midiNote);
        [-9, 9].forEach((dt) => {
          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const gain = this.ctx.createGain();

          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, startTime);
          osc.detune.value = dt;

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(5200, startTime);
          filter.frequency.exponentialRampToValueAtTime(1600, startTime + dur);

          gain.gain.setValueAtTime(0.001, startTime);
          gain.gain.linearRampToValueAtTime(level, startTime + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(this.bgmGain);
          osc.start(startTime);
          osc.stop(startTime + dur + 0.03);
        });
      };

      playHit(t, 0.068);
      // 16分音符3つ分のタイミングに小さなエコーを入れて空間の広がりを演出
      playHit(t + echoDelaySec, 0.024);
    }

    // =================================================================
    // 8bitチップチューン調 楽器の生成メソッド（ファミコン風4チャンネル構成）
    // =================================================================

    // 8bit風キック（矩形波＋三角波の高速ピッチ降下で「ドゥン！」）
    triggerChipKick(t, accent = 1.0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(50, t + 0.085);

      gain.gain.setValueAtTime(0.55 * accent, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + 0.13);
    }

    // 8bit風ノイズ・スネア（ファミコンの「ザッ！」という歯切れ良いスネア）
    triggerChipSnare(t, accent = 1.0) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1750;
      bp.Q.value = 1.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.36 * accent, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(this.bgmGain);
      noise.start(t);
      noise.stop(t + 0.12);
    }

    // 8bit風チキチキ・ハイハット（極短ノイズ）
    triggerChipHat(t, isOpen = false, vol = 0.13) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6400;

      const dur = isOpen ? 0.11 : 0.032;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      noise.connect(hp);
      hp.connect(gain);
      gain.connect(this.bgmGain);
      noise.start(t);
      noise.stop(t + dur + 0.015);
    }

    // 8bit風パルス波リード（クリアな矩形波＋サビは3度ハモリ重ね）
    triggerChipLead(t, midiNote, dur, withHarmony = false) {
      const playPulse = (note, vol) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(midiToFreq(note), t);

        // レトロ音源らしいパキッとした立ち上がりと少しの減衰
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.004);
        gain.gain.setValueAtTime(vol * 0.78, t + Math.min(0.04, dur * 0.35));
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        osc.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(t);
        osc.stop(t + dur + 0.015);
      };

      playPulse(midiNote, 0.115);
      if (withHarmony) {
        // 1オクターブ下の3度上で華やかな2声パルス・ハーモニー
        playPulse(getDiatonicThird(midiNote) - 12, 0.068);
      }
    }

    // 8bit名物・超高速ピロリロ・アルペジオ（1つの音の中に和音を高速で鳴らす）
    triggerChipArpBurst(t, chordMidis, dur, vol = 0.068) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';

      // 約35ミリ秒ごとにコード構成音を高速切替してファミコン和音を再現！
      const stepDur = 0.036;
      const steps = Math.max(3, Math.floor(dur / stepDur));
      const notes = [chordMidis[0], chordMidis[1], chordMidis[2], chordMidis[0] + 12];
      for (let i = 0; i < steps; i++) {
        osc.frequency.setValueAtTime(midiToFreq(notes[i % notes.length]), t + i * stepDur);
      }

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // ファミコン名物・三角波ベース（太く跳ねるポコポコ低音）
    triggerChipBass(t, midiNote, dur) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midiNote), t);

      gain.gain.setValueAtTime(0.36, t);
      gain.gain.setValueAtTime(0.3, t + dur * 0.65);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + dur + 0.015);
    }

    // =================================================================
    // 1拍（4分音符）ごとに呼ばれ、選択中ジャンルの16分音符4つ分を演奏予約する
    // =================================================================
    playBeat(stepIndex, beatSec = 60 / 128) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      this.initAudioGraph();

      if (this.genre === 'edm') {
        this.playEdmBeat(stepIndex, beatSec);
      } else if (this.genre === 'chiptune') {
        this.playChiptuneBeat(stepIndex, beatSec);
      } else {
        this.playRockBeat(stepIndex, beatSec);
      }
    }

    // 8bitチップチューン調の1拍分の演奏スケジュール
    playChiptuneBeat(stepIndex, beatSec) {
      const t = this.ctx.currentTime + 0.008;
      const s16 = beatSec / 4;
      const s8 = beatSec / 2;

      const totalBeats = Math.max(0, stepIndex);
      const barIdx = Math.floor(totalBeats / 4) % CHIP_BARS.length;
      const beatInBar = totalBeats % 4;
      const bar = CHIP_BARS[barIdx];
      const isChorus = bar.section === 'B';

      // --- 1. 8bitノイズドラム ---
      if (bar.fill && beatInBar === 3) {
        // 小節終わりのピコピコ・ドラムフィル！
        this.triggerChipSnare(t, 1.0);
        this.triggerChipSnare(t + s16 * 1, 0.75);
        this.triggerChipKick(t + s16 * 2, 1.0);
        this.triggerChipSnare(t + s16 * 3, 1.1);
      } else {
        if (beatInBar === 0) {
          this.triggerChipKick(t, 1.05);
          if (isChorus) this.triggerChipKick(t + s16 * 3, 0.8);
        } else if (beatInBar === 1) {
          this.triggerChipSnare(t, 1.0);
        } else if (beatInBar === 2) {
          this.triggerChipKick(t, 1.0);
          this.triggerChipKick(t + s8, 0.9);
        } else {
          this.triggerChipSnare(t, 1.05);
        }

        // チキチキ16分／8分ノイズハット
        this.triggerChipHat(t, isChorus && beatInBar === 0, 0.13);
        this.triggerChipHat(t + s8, isChorus && beatInBar === 3, 0.15);
        if (isChorus) {
          this.triggerChipHat(t + s16 * 1, false, 0.07);
          this.triggerChipHat(t + s16 * 3, false, 0.08);
        }
      }

      // --- 2. 跳ねる三角波ベース（ルート→オクターブ→5度の王道8bit進行） ---
      const b1 = bar.root;
      const b2 = beatInBar % 2 === 0 ? bar.root + 12 : bar.root + 7;
      this.triggerChipBass(t, b1, s8 * 0.9);
      this.triggerChipBass(t + s8, b2, s8 * 0.88);

      // --- 3. 高速ピロリロ・アルペジオ和音（8bitの華やかさの要！） ---
      if (isChorus) {
        // サビ：毎拍キラキラと高速アルペジオを鳴らし続ける
        this.triggerChipArpBurst(t, bar.chord, beatSec * 0.92, 0.072);
      } else if (beatInBar === 0 || beatInBar === 2) {
        // Aメロ：1拍目と3拍目で軽快にピロリロ和音
        this.triggerChipArpBurst(t, bar.chord, beatSec * 0.85, 0.058);
      } else {
        // 裏拍に短いコードの刻み
        this.triggerChipArpBurst(t + s8, bar.chord, s8 * 0.8, 0.048);
      }

      // --- 4. パルス波メインメロディ（サビは2声ハモリ付き） ---
      const melodyBar = CHIP_LEAD[barIdx];
      const n1 = melodyBar[beatInBar * 2];
      const n2 = melodyBar[beatInBar * 2 + 1];

      if (n1 !== null) {
        const dur1 = n2 === null ? beatSec * 0.92 : s8 * 0.88;
        this.triggerChipLead(t, n1, dur1, isChorus);
      }
      if (n2 !== null) {
        this.triggerChipLead(t + s8, n2, s8 * 0.88, isChorus);
      }
    }

    // EDM調の1拍分の演奏スケジュール
    playEdmBeat(stepIndex, beatSec) {
      const t = this.ctx.currentTime + 0.008;
      const s16 = beatSec / 4;
      const s8 = beatSec / 2;

      const totalBeats = Math.max(0, stepIndex);
      const barIdx = Math.floor(totalBeats / 4) % EDM_BARS.length;
      const beatInBar = totalBeats % 4;
      const bar = EDM_BARS[barIdx];
      const isDrop = bar.section === 'drop';

      // --- 1. ドラム＆ビルドアップ ---
      // ドロップ頭（9小節目）＆13小節目＆1小節目で華やかなクラッシュ！
      if (beatInBar === 0 && (barIdx === 0 || barIdx === 8 || barIdx === 12)) {
        this.triggerCrash(t);
      }

      if (bar.riser === 1) {
        // 7小節目：8分音符で加速スネアロール（期待感を高める）
        const p1 = (beatInBar * 2) / 16;
        const p2 = (beatInBar * 2 + 1) / 16;
        this.triggerEdmKick(t, 0.85);
        this.triggerBuildSnare(t, p1);
        this.triggerBuildSnare(t + s8, p2);
      } else if (bar.riser === 2) {
        // 8小節目：16分音符で怒涛のビルドアップ連打！（最後の2音はブレイクで落とす）
        for (let k = 0; k < 4; k++) {
          if (beatInBar === 3 && k >= 2) break; // ドロップ直前の「一瞬の静寂」が最高にアツい！
          const prog = 0.5 + ((beatInBar * 4 + k) / 16) * 0.5;
          this.triggerBuildSnare(t + s16 * k, prog);
        }
      } else {
        // 基本のEDM 4つ打ちキック（毎拍ドンドン！）
        this.triggerEdmKick(t, isDrop ? 1.05 : 0.88);
        // 2拍目・4拍目に華やかなハンドクラップ
        if (beatInBar === 1 || beatInBar === 3) {
          this.triggerClap(t, isDrop ? 1.05 : 0.82);
        }
        // 裏拍のオープンハイハット（EDM特有の「ツァーッ！」）
        this.triggerHiHat(t + s8, true, isDrop ? 0.19 : 0.12);
        if (isDrop) {
          // ドロップ中は16分裏の細かいハイハットも混ぜて疾走感アップ
          this.triggerHiHat(t + s16 * 1, false, 0.065);
          this.triggerHiHat(t + s16 * 3, false, 0.08);
        }
        // 16小節目ラストにタム＋クラップのキメ
        if (bar.fill && beatInBar === 3) {
          this.triggerClap(t + s8, 0.9);
          this.triggerEdmKick(t + s16 * 3, 0.9);
        }
      }

      // --- 2. オフビート・バウンスベース ---
      if (bar.riser !== 2) {
        // 8分音符の裏で跳ねるEDMベース（ドロップでは16分目のシンコペーションも追加）
        this.triggerEdmBass(t + s8, bar.root, s8 * 0.95, isDrop);
        if (isDrop && (beatInBar === 1 || beatInBar === 3)) {
          this.triggerEdmBass(t + s16 * 3, bar.root + 12, s16 * 0.9, true);
        }
      }

      // --- 3. スーパーソー和音（サイドチェイン・ポンピング） ---
      if (isDrop) {
        this.triggerSuperSawChord(t, bar.chord, beatSec * 0.96);
      } else if (bar.riser === 0 && (beatInBar === 0 || beatInBar === 2)) {
        // ブレイク中はプラックで和音をアルペジオ刻み
        this.triggerEdmPluck(t, bar.chord[0], s8 * 0.85, 0.075);
        this.triggerEdmPluck(t + s16, bar.chord[1], s8 * 0.8, 0.07);
        this.triggerEdmPluck(t + s8, bar.chord[2], s8 * 0.85, 0.075);
        this.triggerEdmPluck(t + s16 * 3, bar.chord[3], s8 * 0.8, 0.07);
      }

      // --- 4. キャッチーなEDMリード＆プラック・メロディ ---
      const melodyBar = EDM_LEAD[barIdx];
      const n1 = melodyBar[beatInBar * 2];
      const n2 = melodyBar[beatInBar * 2 + 1];

      if (isDrop) {
        if (n1 !== null) {
          const dur1 = n2 === null ? beatSec * 0.9 : s8 * 0.9;
          this.triggerEdmLead(t, n1, dur1, s16 * 3);
        }
        if (n2 !== null) {
          this.triggerEdmLead(t + s8, n2, s8 * 0.9, s16 * 3);
        }
        // ドロップをさらに華やかにする高音16分アルペジオ
        const arp = bar.chord;
        for (let k = 0; k < 4; k++) {
          this.triggerEdmPluck(t + s16 * k, arp[(beatInBar + k) % arp.length] + 12, s16 * 0.9, 0.042);
        }
      } else {
        if (n1 !== null) {
          this.triggerEdmPluck(t, n1, n2 === null ? beatSec * 0.85 : s8 * 0.9, 0.095);
        }
        if (n2 !== null) {
          this.triggerEdmPluck(t + s8, n2, s8 * 0.9, 0.09);
        }
      }
    }

    // ハードロック調の1拍分の演奏スケジュール
    playRockBeat(stepIndex, beatSec) {
      const t = this.ctx.currentTime + 0.008; // わずかに先に予約して音のプチノイズを防ぐ
      const s16 = beatSec / 4; // 16分音符の長さ
      const s8 = beatSec / 2;  // 8分音符の長さ

      const totalBeats = Math.max(0, stepIndex);
      const barIdx = Math.floor(totalBeats / 4) % BARS.length;
      const beatInBar = totalBeats % 4; // 0, 1, 2, 3
      const bar = BARS[barIdx];
      const isChorus = bar.section === 'B'; // サビかどうか

      // --- 1. ドラムパート ---
      // 4小節ごとの頭＆サビの頭でクラッシュシンバル！
      if (beatInBar === 0 && (barIdx % 4 === 0 || isChorus && barIdx % 2 === 0)) {
        this.triggerCrash(t);
      }

      if (bar.fill && beatInBar === 3) {
        // 小節終わりの熱いドラムフィル（タタ・タム回し！）
        this.triggerSnare(t, 0.95);
        this.triggerTom(t + s16 * 1, 210, 130);
        this.triggerTom(t + s16 * 2, 170, 95);
        this.triggerTom(t + s16 * 3, 135, 68);
        this.triggerKick(t + s16 * 3, 0.9);
      } else {
        // 疾走8ビート／16ビート・ハードロックドラム
        if (beatInBar === 0) {
          this.triggerKick(t, 1.05);
          if (isChorus) this.triggerKick(t + s16 * 3, 0.78); // サビは裏キックで躍動感！
        } else if (beatInBar === 1) {
          this.triggerSnare(t, 1.0);
        } else if (beatInBar === 2) {
          this.triggerKick(t, 1.0);
          this.triggerKick(t + s8, 0.9); // ド・ドン！と2連キック
        } else if (beatInBar === 3) {
          this.triggerSnare(t, 1.05);
          if (isChorus) this.triggerSnare(t + s16 * 3, 0.55); // ゴーストノート
        }

        // ハイハット（サビはオープン交じりでキラキラ派手に！）
        this.triggerHiHat(t, isChorus && beatInBar === 0, isChorus ? 0.17 : 0.13);
        this.triggerHiHat(t + s8, isChorus && beatInBar === 3, isChorus ? 0.18 : 0.12);
        if (isChorus) {
          // サビは16分刻みも軽く混ぜてにぎやかに
          this.triggerHiHat(t + s16 * 1, false, 0.075);
          this.triggerHiHat(t + s16 * 3, false, 0.085);
        }
      }

      // --- 2. ロックベース（8分音符2発で力強くドライブ） ---
      const bassNote1 = bar.root;
      // 4拍目の裏だけ1オクターブ上を鳴らしてノリを出す
      const bassNote2 = beatInBar === 3 ? bar.root + 12 : bar.root;
      this.triggerBass(t, bassNote1, s8 * 0.94);
      this.triggerBass(t + s8, bassNote2, s8 * 0.9);

      // --- 3. 歪みパワーコード ＋ 華やかな和音ギター（3度入りフルコード） ---
      if (beatInBar === 0) {
        // 1拍目：パワーコード＋フルコード和音を「ジャラーーン！」と重ねる
        this.triggerPowerChord(t, bar.root, beatSec * 0.95, false);
        this.triggerChordGuitar(t, bar.chord, beatSec * (isChorus ? 1.85 : 1.4), isChorus ? 1.15 : 0.95);
      } else if (beatInBar === 1) {
        // 2拍目：ズクズク刻み（サビは裏拍で和音ギターを熱くかき鳴らす）
        this.triggerPowerChord(t, bar.root, s8 * 0.65, true);
        this.triggerPowerChord(t + s8, bar.root, s8 * 0.75, false);
        if (isChorus) {
          this.triggerChordGuitar(t + s8, bar.chord, s8 * 0.95, 0.9);
        }
      } else if (beatInBar === 2) {
        // 3拍目：力強い刻み＋和音ギターで厚みをキープ
        this.triggerPowerChord(t, bar.root, s8 * 0.85, false);
        this.triggerPowerChord(t + s8, bar.root, s8 * 0.65, true);
        if (isChorus) {
          this.triggerChordGuitar(t, bar.chord, beatSec * 1.5, 1.05);
        } else {
          // Aメロは裏拍でキレのあるコードカッティング
          this.triggerChordGuitar(t + s8, bar.chord, s8 * 0.85, 0.8);
        }
      } else {
        // 4拍目：次へつなぐ刻み（フィル小節は和音も大きくかき鳴らして盛り上げる）
        this.triggerPowerChord(t, bar.root, s8 * 0.7, !bar.fill);
        this.triggerPowerChord(t + s8, bar.root, s8 * 0.85, false);
        if (bar.fill) {
          this.triggerChordGuitar(t, bar.chord, beatSec * 0.9, 1.0);
        }
      }

      // --- 4. 華やかリードギター（サビはツインギターの3度ハモリ！） ---
      const melodyBar = LEAD_MELODY[barIdx];
      const idx1 = beatInBar * 2;
      const idx2 = beatInBar * 2 + 1;
      const note1 = melodyBar[idx1];
      const note2 = melodyBar[idx2];

      if (note1 !== null) {
        // 次がnullなら長く伸ばして歌わせる
        const dur1 = note2 === null ? beatSec * 0.95 : s8 * 0.92;
        this.triggerLeadGuitar(t, note1, dur1, isChorus);
      }
      if (note2 !== null) {
        this.triggerLeadGuitar(t + s8, note2, s8 * 0.95, isChorus);
      }

      // --- 5. 華やかシンセ・アルペジオ＆ブラスコード（ギターとドラムが引き立つ控えめバランス） ---
      if (isChorus) {
        // サビ：1拍目と3拍目に隠し味のシンセブラス和音
        if (beatInBar === 0 || beatInBar === 2) {
          this.triggerBrassChord(t, bar.chord, beatSec * 1.6);
        }
        // サビ：16分音符でキラキラ駆け上がるシンセ・アルペジオ（4音）
        const arpPattern = [bar.chord[0], bar.chord[1], bar.chord[2], bar.chord[0] + 12];
        for (let k = 0; k < 4; k++) {
          this.triggerSynthArp(t + s16 * k, arpPattern[(beatInBar + k) % 4], s16 * 0.85, 0.036);
        }
      } else {
        // Aメロ：8分音符でさりげないキラキラ・シンセのアクセント
        this.triggerSynthArp(t, bar.chord[beatInBar % 3], s8 * 0.65, 0.022);
        this.triggerSynthArp(t + s8, bar.chord[(beatInBar + 1) % 3], s8 * 0.6, 0.018);
      }
    }

    // =================================================================
    // 効果音（BGMに埋もれないよう sfxGain へクリアに出力）
    // =================================================================

    // 重力を反転したときの効果音（上向きと下向きで音の高さを少し変える）
    playFlip(gravityDir, isBeatSync) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      this.initAudioGraph();

      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = isBeatSync ? 'triangle' : 'sine';
      if (gravityDir < 0) {
        // 上へ浮くとき：音が上がる
        osc.frequency.setValueAtTime(300, t);
        osc.frequency.exponentialRampToValueAtTime(isBeatSync ? 740 : 560, t + 0.09);
      } else {
        // 下へ落ちるとき：音が下がる
        osc.frequency.setValueAtTime(520, t);
        osc.frequency.exponentialRampToValueAtTime(isBeatSync ? 280 : 220, t + 0.09);
      }

      gain.gain.setValueAtTime(isBeatSync ? 0.16 : 0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.12);
    }

    // ジェムを取ったときのキラキラ音（種類によって音の豪華さが変わる）
    playGem(gemType) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      this.initAudioGraph();

      const t = this.ctx.currentTime;
      const chordMap = {
        normal:  [587.3, 880.0],                   // 通常ジェム：軽やかな2音
        rare:    [784.0, 1046.5, 1318.5, 1568.0],  // レアジェム：華やかな4音アルペジオ
        cyan:    [587.3, 880.0],
        emerald: [659.3, 987.8],
        gold:    [784.0, 1046.5, 1318.5],
        prism:   [784.0, 1046.5, 1318.5, 1568.0]
      };
      const notes = chordMap[gemType] || chordMap.normal;
      const isFancy = gemType === 'rare' || gemType === 'prism';

      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = t + idx * 0.04;
        osc.type = isFancy ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(isFancy ? 0.15 : 0.13, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.17);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.19);
      });
    }

    // 2段ジャンプステージでのジャンプ音（1段目・2段目で音程が変わる）
    playJump(jumpCount, gravityDir, isBeatSync) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      this.initAudioGraph();

      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const isSecond = jumpCount >= 2;

      osc.type = isSecond ? 'triangle' : 'sine';
      const base = isSecond ? 420 : 280;
      const target = isSecond ? 840 : 580;
      // 逆さジャンプでも爽快に抜けるよう少し音色を変える
      osc.frequency.setValueAtTime(gravityDir < 0 ? base * 1.08 : base, t);
      osc.frequency.exponentialRampToValueAtTime(gravityDir < 0 ? target * 1.08 : target, t + 0.1);

      gain.gain.setValueAtTime(isBeatSync ? 0.16 : 0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.13);
    }

    // ステージ切替ゲートを通過したときの華やかな上昇シンセ音
    playStageChange() {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      this.initAudioGraph();

      const t = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5-E5-G5-C6
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = t + idx * 0.045;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.14, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    }

    // ミスしたときの効果音
    playMiss() {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      this.initAudioGraph();

      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.3);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.34);
    }
  }

  // main.js から使えるように公開
  window.BeatAudio = new BeatAudioEngine();
})();
