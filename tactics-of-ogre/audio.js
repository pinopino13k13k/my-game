/* =====================================================================
 * audio.js — 自然音バトルSE ＆ 重厚オーケストラ・サウンドエンジン
 * 戦闘効果音（SE）はシンセ音を排した物理・フォーリー自然音（打撃の「ゴッ／ガッ」、
 * 斬撃の「ザシュッ」、射撃の「シュッ…ブスッ」、6属性の自然現象音、水と風の回復音など）
 * で鳴らし、勝利・敗北曲はコンサートホール残響＋ステレオ楽器配置による
 * 壮大なシンフォニック・オーケストラ演奏（BPM 118 / 完全4/4拍子）をお届けします。
 * ===================================================================== */

(function (global) {
  'use strict';

  const TOG = (global.TacticsOgre = global.TacticsOgre || {});

  // A4 = 440Hz 基準で MIDIノート番号から周波数を厳密計算する
  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // =====================================================================
  // 重厚オーケストラ勝利ファンファーレ楽譜
  // ト長調 (G Major) / ミディアムテンポ (BPM 118) / 完全 4/4 拍子
  // 冒頭2小節（英雄3連符ファンファーレ：G → Eb → F → G）＋
  // メインループ8小節（晴れやかな凱旋オーケストラマーチ）の10小節構成
  // =====================================================================
  const ORCHESTRA_VICTORY_SCORE = {
    title: 'Symphonic Victory Fanfare (G Major / Medium Tempo)',
    bpm: 118,
    loopFromIndex: 9,
    // 和音定義（中音域のストリングス＆ホルン用ボイシング＋低音ルート）
    chords: {
      G:    { root: 43, notes: [55, 59, 62, 67] }, // G2 / G3-B3-D4-G4
      Eb:   { root: 39, notes: [51, 55, 58, 63] }, // Eb2 / Eb3-G3-Bb3-Eb4
      F:    { root: 41, notes: [53, 57, 60, 65] }, // F2 / F3-A3-C4-F4
      D:    { root: 38, notes: [50, 54, 57, 62] }, // D2 / D3-F#3-A3-D4
      D7:   { root: 38, notes: [50, 54, 57, 60] }, // D2 / D3-F#3-A3-C4
      C:    { root: 48, notes: [48, 52, 55, 60] }, // C3 / C3-E3-G3-C4
      G_B:  { root: 47, notes: [47, 55, 59, 62] }, // B2 / B2-G3-B3-D4（滑らかなベース進行）
      Am7:  { root: 45, notes: [45, 52, 55, 60] }, // A2 / A2-E3-G3-C4
      Em:   { root: 40, notes: [52, 55, 59, 64] }  // E2 / E3-G3-B3-E4
    },
    events: [
      // -----------------------------------------------------------------
      // 【導入 1小節目（4.0拍）】勇壮な3連符ファンファーレ → 英雄転調（G → Eb → F）
      // -----------------------------------------------------------------
      { note: 'D5',  midi: 74, beats: 1 / 3, chord: 'G',  gate: 0.78, accent: true,  timpani: true,  snare: 'hit' },
      { note: 'D5',  midi: 74, beats: 1 / 3, chord: 'G',  gate: 0.78, accent: false, snare: 'soft' },
      { note: 'D5',  midi: 74, beats: 1 / 3, chord: 'G',  gate: 0.78, accent: false, snare: 'soft' },
      { note: 'G5',  midi: 79, beats: 1.0,   chord: 'G',  gate: 0.92, accent: true,  timpani: true,  cymbal: true,  snare: 'hit' },
      { note: 'Eb5', midi: 75, beats: 1.0,   chord: 'Eb', gate: 0.92, accent: true,  timpani: true,  snare: 'hit' },
      { note: 'F5',  midi: 77, beats: 1.0,   chord: 'F',  gate: 0.92, accent: true,  timpani: true,  snare: 'hit' },

      // -----------------------------------------------------------------
      // 【導入 2小節目（4.0拍）】堂々たる凱旋解決（G）＋ ハープ閃光＆クレッシェンドロール
      // -----------------------------------------------------------------
      { note: 'G5',  midi: 79, beats: 1.5,   chord: 'G',  gate: 0.94, accent: true,  timpani: true,  cymbal: true,  harpGliss: 'up' },
      { note: 'F#5', midi: 78, beats: 0.5,   chord: 'G',  gate: 0.86, accent: false },
      { note: 'G5',  midi: 79, beats: 2.0,   chord: 'G',  gate: 0.96, accent: true,  timpani: true,  timpaniRoll: true, snareRoll: true },

      // -----------------------------------------------------------------
      // 【メインループ 1小節目（index 9 / 4.0拍）】晴れやかな勝利マーチ 第1主題（G）
      // -----------------------------------------------------------------
      { note: 'B4',  midi: 71, beats: 1.0,   chord: 'G',   gate: 0.88, accent: true,  timpani: true,  snare: 'march', flute: false },
      { note: 'D5',  midi: 74, beats: 0.5,   chord: 'G',   gate: 0.84, accent: false },
      { note: 'G5',  midi: 79, beats: 1.0,   chord: 'G',   gate: 0.90, accent: true,  snare: 'hit',   flute: true },
      { note: 'F#5', midi: 78, beats: 0.5,   chord: 'G',   gate: 0.84, accent: false, flute: true },
      { note: 'E5',  midi: 76, beats: 1.0,   chord: 'G',   gate: 0.88, accent: false, snare: 'march', flute: true },

      // 【メインループ 2小節目（4.0拍）】気品ある応答（D）
      { note: 'D5',  midi: 74, beats: 1.5,   chord: 'D',   gate: 0.90, accent: true,  timpani: true,  snare: 'march', flute: true },
      { note: 'B4',  midi: 71, beats: 0.5,   chord: 'D',   gate: 0.84, accent: false },
      { note: 'A4',  midi: 69, beats: 1.0,   chord: 'D',   gate: 0.88, accent: true,  snare: 'hit' },
      { note: 'D5',  midi: 74, beats: 1.0,   chord: 'D',   gate: 0.88, accent: false, snare: 'march' },

      // 【メインループ 3小節目（4.0拍）】広がりのある転回進行（C → G/B）
      { note: 'E5',  midi: 76, beats: 1.5,   chord: 'C',   gate: 0.90, accent: true,  timpani: true,  snare: 'march', flute: true },
      { note: 'C5',  midi: 72, beats: 0.5,   chord: 'C',   gate: 0.84, accent: false },
      { note: 'D5',  midi: 74, beats: 1.5,   chord: 'G_B', gate: 0.90, accent: true,  timpani: true,  snare: 'march', flute: true },
      { note: 'B4',  midi: 71, beats: 0.5,   chord: 'G_B', gate: 0.84, accent: false },

      // 【メインループ 4小節目（4.0拍）】後半の高まりへ繋ぐブリッジ（Am7 → D7）
      { note: 'C5',  midi: 72, beats: 1.0,   chord: 'Am7', gate: 0.88, accent: true,  timpani: true,  snare: 'march' },
      { note: 'B4',  midi: 71, beats: 0.5,   chord: 'Am7', gate: 0.84, accent: false },
      { note: 'A4',  midi: 69, beats: 0.5,   chord: 'Am7', gate: 0.84, accent: false },
      { note: 'D5',  midi: 74, beats: 2.0,   chord: 'D7',  gate: 0.94, accent: true,  timpani: true,  snareRoll: true },

      // -----------------------------------------------------------------
      // 【メインループ 5小節目（4.0拍）】後半クライマックス：フルート＆高音弦がユニゾン参加！（G → Em）
      // -----------------------------------------------------------------
      { note: 'B4',  midi: 71, beats: 1.0,   chord: 'G',   gate: 0.90, accent: true,  timpani: true,  snare: 'march', tutti: true, flute: true },
      { note: 'D5',  midi: 74, beats: 0.5,   chord: 'G',   gate: 0.86, accent: false, tutti: true, flute: true },
      { note: 'G5',  midi: 79, beats: 1.0,   chord: 'Em',  gate: 0.92, accent: true,  timpani: true,  snare: 'hit',   tutti: true, flute: true },
      { note: 'A5',  midi: 81, beats: 0.5,   chord: 'Em',  gate: 0.86, accent: false, tutti: true, flute: true },
      { note: 'G5',  midi: 79, beats: 1.0,   chord: 'Em',  gate: 0.90, accent: false, snare: 'march', tutti: true, flute: true },

      // 【メインループ 6小節目（4.0拍）】凱旋への駆け上がり（C → D）
      { note: 'E5',  midi: 76, beats: 1.0,   chord: 'C',   gate: 0.90, accent: true,  timpani: true,  snare: 'march', tutti: true, flute: true },
      { note: 'G5',  midi: 79, beats: 0.5,   chord: 'C',   gate: 0.86, accent: false, tutti: true, flute: true },
      { note: 'F#5', midi: 78, beats: 1.0,   chord: 'D',   gate: 0.90, accent: true,  timpani: true,  snare: 'hit',   tutti: true, flute: true },
      { note: 'E5',  midi: 76, beats: 0.5,   chord: 'D',   gate: 0.86, accent: false, tutti: true, flute: true },
      { note: 'D5',  midi: 74, beats: 1.0,   chord: 'D',   gate: 0.90, accent: false, snare: 'march', tutti: true, flute: true },

      // 【メインループ 7小節目（4.0拍）】英雄転調の再臨！全オーケストラ最大迫力（Eb → F）
      { note: 'G5',  midi: 79, beats: 1.5,   chord: 'Eb',  gate: 0.94, accent: true,  timpani: true,  cymbal: true,  snare: 'hit', tutti: true, flute: true },
      { note: 'Eb5', midi: 75, beats: 0.5,   chord: 'Eb',  gate: 0.86, accent: false, tutti: true, flute: true },
      { note: 'F5',  midi: 77, beats: 1.5,   chord: 'F',   gate: 0.94, accent: true,  timpani: true,  snare: 'hit',  tutti: true, flute: true },
      { note: 'A5',  midi: 81, beats: 0.5,   chord: 'F',   gate: 0.88, accent: false, tutti: true, flute: true },

      // 【メインループ 8小節目（4.0拍）】壮大な解決（G）→ D7ロールで1小節目へシームレス復帰！
      { note: 'G5',  midi: 79, beats: 2.0,   chord: 'G',   gate: 0.95, accent: true,  timpani: true,  cymbal: true,  harpGliss: 'down', tutti: true, flute: true },
      { note: 'F#5', midi: 78, beats: 0.5,   chord: 'D7',  gate: 0.86, accent: true,  snare: 'soft', tutti: true, flute: true },
      { note: 'E5',  midi: 76, beats: 0.5,   chord: 'D7',  gate: 0.86, accent: false, snare: 'soft', tutti: true, flute: true },
      { note: 'D5',  midi: 74, beats: 1.0,   chord: 'D7',  gate: 0.92, accent: true,  timpani: true,  snareRoll: true, timpaniRoll: true }
    ]
  };

  // =====================================================================
  // FF調 シンフォニック戦闘BGM『Clash of Arcana』楽譜
  // ニ短調 (D Minor) / 疾走テンポ (BPM 150) / 完全 4/4 拍子
  // イントロ2小節（疾走オスティナート）＋ Aメロ8小節 ＋ クライマックスBメロ8小節
  // （2小節ずつ先読み予約する軽量チャンク演奏でスマホでも60fps軽快に動作）
  // =====================================================================
  const BATTLE_BGM_SCORE = {
    title: 'Clash of Arcana (D Minor / BPM 150)',
    bpm: 150,
    loopFromBar: 2,
    chords: {
      Dm: { root: 38, fifth: 45, pad: [50, 53, 57], ost: [50, 57, 53, 57] },
      C:  { root: 36, fifth: 43, pad: [48, 52, 55], ost: [48, 55, 52, 55] },
      Bb: { root: 34, fifth: 41, pad: [46, 50, 53], ost: [46, 53, 50, 53] },
      A7: { root: 33, fifth: 40, pad: [45, 49, 55], ost: [45, 52, 49, 55] },
      F:  { root: 41, fifth: 48, pad: [53, 57, 60], ost: [53, 60, 57, 60] },
      Gm: { root: 43, fifth: 50, pad: [55, 58, 62], ost: [55, 62, 58, 62] },
      Am: { root: 45, fifth: 52, pad: [57, 60, 64], ost: [57, 64, 60, 64] }
    },
    bars: [
      // 【イントロ 2小節（bar 0〜1）】緊張感あるベース＆弦の駆け上がりオスティナート
      {
        chord: 'Dm',
        section: 'intro',
        cymbal: true,
        introRiff: [50, 50, 53, 55, 56, 55, 53, 52],
        melody: []
      },
      {
        chord: 'A7',
        section: 'intro',
        rollEnd: true,
        introRiff: [50, 50, 53, 55, 57, 58, 61, 64],
        melody: []
      },

      // 【Aメロ 8小節（bar 2〜9）】勇壮かつ疾走感あふれる王道RPGバトル主題
      {
        chord: 'Dm',
        section: 'A',
        cymbal: true,
        melody: [
          { midi: 74, beats: 1.0, acc: true },
          { midi: 77, beats: 0.5 },
          { midi: 76, beats: 0.5 },
          { midi: 74, beats: 0.5 },
          { midi: 72, beats: 0.5 },
          { midi: 69, beats: 1.0 }
        ]
      },
      {
        chord: 'C',
        section: 'A',
        melody: [
          { midi: 72, beats: 1.0, acc: true },
          { midi: 76, beats: 0.5 },
          { midi: 74, beats: 0.5 },
          { midi: 72, beats: 0.5 },
          { midi: 71, beats: 0.5 },
          { midi: 67, beats: 1.0 }
        ]
      },
      {
        chord: 'Bb',
        section: 'A',
        melody: [
          { midi: 70, beats: 1.0, acc: true },
          { midi: 74, beats: 0.5 },
          { midi: 72, beats: 0.5 },
          { midi: 70, beats: 0.5 },
          { midi: 69, beats: 0.5 },
          { midi: 67, beats: 1.0 }
        ]
      },
      {
        chord: 'A7',
        section: 'A',
        rollEnd: true,
        melody: [
          { midi: 69, beats: 1.5, acc: true },
          { midi: 73, beats: 0.5 },
          { midi: 76, beats: 1.0 },
          { midi: 79, beats: 1.0, acc: true }
        ]
      },
      {
        chord: 'Dm',
        section: 'A',
        cymbal: true,
        melody: [
          { midi: 77, beats: 1.0, acc: true },
          { midi: 81, beats: 0.5 },
          { midi: 79, beats: 0.5 },
          { midi: 77, beats: 0.5 },
          { midi: 76, beats: 0.5 },
          { midi: 74, beats: 1.0 }
        ]
      },
      {
        chord: 'F',
        section: 'A',
        melody: [
          { midi: 72, beats: 1.0, acc: true },
          { midi: 77, beats: 0.5 },
          { midi: 76, beats: 0.5 },
          { midi: 74, beats: 0.5 },
          { midi: 72, beats: 0.5 },
          { midi: 69, beats: 1.0 }
        ]
      },
      {
        chord: 'Gm',
        section: 'A',
        melody: [
          { midi: 70, beats: 1.5, acc: true },
          { midi: 74, beats: 0.5 },
          { midi: 79, beats: 1.0, acc: true },
          { midi: 77, beats: 1.0 }
        ]
      },
      {
        chord: 'A7',
        section: 'A',
        rollEnd: true,
        melody: [
          { midi: 76, beats: 1.5, acc: true },
          { midi: 74, beats: 0.5 },
          { midi: 73, beats: 1.0 },
          { midi: 69, beats: 1.0 }
        ]
      },

      // 【Bメロ／サビ 8小節（bar 10〜17）】哀愁と決意が爆発するシンフォニック・クライマックス
      {
        chord: 'Bb',
        section: 'B',
        cymbal: true,
        melody: [
          { midi: 77, beats: 1.5, acc: true },
          { midi: 79, beats: 0.5 },
          { midi: 77, beats: 1.0 },
          { midi: 74, beats: 1.0 }
        ]
      },
      {
        chord: 'C',
        section: 'B',
        melody: [
          { midi: 76, beats: 1.5, acc: true },
          { midi: 77, beats: 0.5 },
          { midi: 76, beats: 1.0 },
          { midi: 72, beats: 1.0 }
        ]
      },
      {
        chord: 'Dm',
        section: 'B',
        cymbal: true,
        melody: [
          { midi: 74, beats: 1.0, acc: true },
          { midi: 77, beats: 0.5 },
          { midi: 81, beats: 1.5, acc: true },
          { midi: 79, beats: 1.0 }
        ]
      },
      {
        chord: 'Am',
        section: 'B',
        melody: [
          { midi: 76, beats: 1.5, acc: true },
          { midi: 72, beats: 0.5 },
          { midi: 71, beats: 1.0 },
          { midi: 69, beats: 1.0 }
        ]
      },
      {
        chord: 'Gm',
        section: 'B',
        melody: [
          { midi: 79, beats: 1.5, acc: true },
          { midi: 77, beats: 0.5 },
          { midi: 76, beats: 1.0 },
          { midi: 74, beats: 1.0 }
        ]
      },
      {
        chord: 'A7',
        section: 'B',
        cymbal: true,
        melody: [
          { midi: 73, beats: 1.0, acc: true },
          { midi: 76, beats: 0.5 },
          { midi: 79, beats: 0.5 },
          { midi: 81, beats: 2.0, acc: true }
        ]
      },
      {
        chord: 'Bb',
        section: 'B',
        cymbal: true,
        melody: [
          { midi: 82, beats: 1.0, acc: true },
          { midi: 81, beats: 0.5 },
          { midi: 79, beats: 0.5 },
          { midi: 77, beats: 1.0 },
          { midi: 74, beats: 1.0 }
        ]
      },
      {
        chord: 'A7',
        section: 'B',
        rollEnd: true,
        melody: [
          { midi: 76, beats: 1.0, acc: true },
          { midi: 79, beats: 0.5 },
          { midi: 77, beats: 0.5 },
          { midi: 76, beats: 1.0 },
          { midi: 73, beats: 1.0 }
        ]
      }
    ]
  };

  class SoundManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.bgmEnabled = true;
      this.masterVolume = 0.72;

      // マスター出力バス（ドライ＋コンサートホール残響＋コンプレッサー）
      this.masterGain = null;
      this.compressor = null;
      this.reverbNode = null;
      this.reverbSend = null;
      this.sfxReverbSend = null;
      this.sfxBus = null;
      this.musicBus = null;
      this.noiseBuffer = null;
      this.pinkNoiseBuffer = null;
      this.crackleBuffer = null;
      this.impactShaper = null;

      // 音楽（戦闘BGM・勝利ファンファーレ・敗北曲）の再生・ループ管理
      this.bgmTimer = null;
      this.bgmGeneration = 0;
      this.musicPlaying = false;
      this.currentTrack = null; // null | 'battle' | 'victory' | 'defeat'
      this.musicDucked = false;

      // 将来的に Gemini API 等で生成した外部MP3/WAV音声を差し替えたい場合用のスロット
      this.customVictoryAudio = null;

      // 生楽器録音データ（SoundFont / SymphonicEngine）管理
      this.symphonic = null;
      this.sfStatus = 'idle'; // 'idle' | 'loading' | 'ready' | 'fallback'
      this.sfLoadedCount = 0;
      this.sfTotalCount = 11;
      this._sfListeners = [];
    }

    /**
     * SoundFont 読み込み状態の変化を受け取るリスナーを登録する
     */
    onStatusChange(cb) {
      if (typeof cb === 'function') {
        this._sfListeners.push(cb);
        cb(this.getSoundFontStatus());
      }
    }

    getSoundFontStatus() {
      return {
        status: this.sfStatus,
        loaded: this.sfLoadedCount,
        total: this.sfTotalCount,
        isLiveOrchestra: this._hasSoundFont()
      };
    }

    _notifySfStatus() {
      const snap = this.getSoundFontStatus();
      for (const cb of this._sfListeners) {
        try { cb(snap); } catch {}
      }
    }

    _hasSoundFont() {
      return Boolean(this.symphonic && this.symphonic.hasAnyInstrument && this.symphonic.hasAnyInstrument());
    }

    /**
     * file:// 直接起動時など ES Module が読み込めなかった環境でも、
     * ネット接続があれば CDN (smplr) から直接生楽器 SoundFont を読み込む安全ブリッジ
     */
    _createInlineSymphonicFallback(ctx, dest, onProgress) {
      const SPECS = {
        strings:    { gm: 'string_ensemble_1', pan: -0.35, gain: 0.85, wet: 0.45 },
        cello:      { gm: 'cello',             pan:  0.26, gain: 0.90, wet: 0.40 },
        contrabass: { gm: 'contrabass',        pan:  0.42, gain: 1.00, wet: 0.35 },
        horn:       { gm: 'french_horn',       pan: -0.18, gain: 0.95, wet: 0.52 },
        trumpet:    { gm: 'trumpet',           pan:  0.20, gain: 0.78, wet: 0.50 },
        trombone:   { gm: 'trombone',          pan:  0.34, gain: 0.88, wet: 0.50 },
        tuba:       { gm: 'tuba',              pan:  0.46, gain: 0.98, wet: 0.42 },
        timpani:    { gm: 'timpani',           pan: -0.06, gain: 1.08, wet: 0.58 },
        harp:       { gm: 'orchestral_harp',   pan: -0.46, gain: 0.75, wet: 0.55 },
        choir:      { gm: 'choir_aahs',        pan:  0.00, gain: 0.72, wet: 0.68 },
        flute:      { gm: 'flute',             pan: -0.14, gain: 0.66, wet: 0.48 }
      };
      const self = this;
      const dryBus = ctx.createGain();
      dryBus.gain.value = 0.88;
      const reverbNode = ctx.createConvolver();
      reverbNode.buffer = self._createHallImpulse(2.8, 2.5);
      const reverbGain = ctx.createGain();
      reverbGain.gain.value = 0.44;
      const warmthEq = ctx.createBiquadFilter();
      warmthEq.type = 'lowshelf';
      warmthEq.frequency.value = 120;
      warmthEq.gain.value = 3.8;
      const presenceEq = ctx.createBiquadFilter();
      presenceEq.type = 'peaking';
      presenceEq.frequency.value = 2800;
      presenceEq.Q.value = 1.2;
      presenceEq.gain.value = 1.5;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 3.2;
      comp.attack.value = 0.012;
      comp.release.value = 0.18;
      const outGain = ctx.createGain();
      outGain.gain.value = 0.92;
      dryBus.connect(warmthEq);
      reverbNode.connect(reverbGain);
      reverbGain.connect(warmthEq);
      warmthEq.connect(presenceEq);
      presenceEq.connect(comp);
      comp.connect(outGain);
      outGain.connect(dest);

      const instMap = new Map();
      let handles = [];
      let initPromise = null;

      return {
        init(keys = Object.keys(SPECS)) {
          if (initPromise) return initPromise;
          initPromise = (async () => {
            let SoundfontCtor = null;
            const urls = ['https://esm.sh/smplr', 'https://unpkg.com/smplr?module'];
            for (const url of urls) {
              try {
                const mod = await import(url);
                if (mod && mod.Soundfont) { SoundfontCtor = mod.Soundfont; break; }
              } catch {}
            }
            if (!SoundfontCtor) {
              if (onProgress) onProgress({ loaded: 0, readyCount: 0, total: keys.length, done: true, fallback: true });
              return false;
            }
            let done = 0;
            let ok = 0;
            const total = keys.length;
            await Promise.all(
              keys.map(async (k) => {
                const sp = SPECS[k];
                if (!sp) return;
                const inG = ctx.createGain();
                inG.gain.value = sp.gain;
                const dryS = ctx.createGain();
                dryS.gain.value = 1.0;
                const wetS = ctx.createGain();
                wetS.gain.value = sp.wet;
                if (ctx.createStereoPanner) {
                  const p = ctx.createStereoPanner();
                  p.pan.value = sp.pan;
                  inG.connect(p);
                  p.connect(dryS);
                  p.connect(wetS);
                } else {
                  inG.connect(dryS);
                  inG.connect(wetS);
                }
                dryS.connect(dryBus);
                wetS.connect(reverbNode);

                let sf = null;
                for (const kit of ['MusyngKite', 'FluidR3_GM']) {
                  try {
                    try {
                      sf = new SoundfontCtor(ctx, { instrument: sp.gm, kit, destination: inG, volume: 112, decayTime: 0.48 });
                    } catch {
                      sf = SoundfontCtor(ctx, { instrument: sp.gm, kit, destination: inG, volume: 112, decayTime: 0.48 });
                    }
                    const pLoad = sf.load || sf.ready || sf.loaded;
                    if (pLoad && typeof pLoad.then === 'function') await pLoad;
                    break;
                  } catch {
                    sf = null;
                  }
                }
                if (sf) ok += 1;
                instMap.set(k, { sf });
                done += 1;
                if (onProgress) {
                  onProgress({ loaded: done, readyCount: ok, total, done: done >= total, fallback: ok === 0 && done >= total });
                }
              })
            );
            return ok > 0;
          })();
          return initPromise;
        },
        hasInstrument(k) {
          const c = instMap.get(k);
          return Boolean(c && c.sf);
        },
        hasAnyInstrument() {
          for (const c of instMap.values()) { if (c && c.sf) return true; }
          return false;
        },
        setVolume(v) {
          outGain.gain.cancelScheduledValues(ctx.currentTime);
          outGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, v)), ctx.currentTime, 0.04);
        },
        playNote(k, noteOrChord, { time = null, duration = 1.2, velocity = 96 } = {}) {
          const c = instMap.get(k);
          if (!c || !c.sf) return false;
          const when = time ?? ctx.currentTime + 0.01;
          const notes = Array.isArray(noteOrChord) ? noteOrChord : [noteOrChord];
          const vel = Math.max(1, Math.min(127, Math.round(velocity)));
          for (const n of notes) {
            try {
              const h = c.sf.start({ note: n, time: when, duration: Math.max(0.08, duration), velocity: vel });
              if (h) handles.push(h);
            } catch {}
          }
          if (handles.length > 400) handles = handles.slice(-220);
          return true;
        },
        stopAll() {
          for (const h of handles) {
            try {
              if (typeof h === 'function') h();
              else if (h && typeof h.stop === 'function') h.stop();
            } catch {}
          }
          handles = [];
          for (const { sf } of instMap.values()) {
            try { if (sf && typeof sf.stop === 'function') sf.stop(); } catch {}
          }
        }
      };
    }

    /**
     * 初回タップ後にバックグラウンドで生楽器 SoundFont（全11楽器）を並列読込する
     */
    initSymphonic() {
      if (!this.ctx || !this.masterGain) return;
      if (this.sfStatus === 'loading' || this.sfStatus === 'ready' || this.sfStatus === 'fallback') return;

      const keys = [
        'strings', 'cello', 'contrabass', 'horn', 'trumpet',
        'trombone', 'tuba', 'timpani', 'harp', 'choir', 'flute'
      ];
      this.sfStatus = 'loading';
      this.sfLoadedCount = 0;
      this.sfTotalCount = keys.length;
      this._notifySfStatus();

      const handleProgress = (info) => {
        this.sfLoadedCount = info.loaded || 0;
        this.sfTotalCount = info.total || keys.length;
        if (info.done) {
          this.sfStatus = info.fallback || !this._hasSoundFont() ? 'fallback' : 'ready';
        }
        this._notifySfStatus();
      };

      if (TOG.SymphonicEngine) {
        this.symphonic = new TOG.SymphonicEngine({
          audioContext: this.ctx,
          destination: this.masterGain,
          reverbMix: 0.44,
          masterVolume: 0.92,
          onProgress: handleProgress
        });
      } else {
        this.symphonic = this._createInlineSymphonicFallback(this.ctx, this.masterGain, handleProgress);
      }

      this.symphonic.init(keys).catch(() => {
        this.sfStatus = 'fallback';
        this._notifySfStatus();
      });
    }

    /**
     * 生楽器 SoundFont で1音または和音を鳴らす。未読込・オフライン時は false を返す
     */
    _sfPlay(instKey, midiOrArr, time, duration, velocity = 96) {
      if (!this.symphonic || !this.symphonic.hasInstrument(instKey)) return false;
      return this.symphonic.playNote(instKey, midiOrArr, { time, duration, velocity });
    }

    /**
     * 生ティンパニのクレッシェンドロール
     */
    _sfTimpaniRoll(midi, startTime, duration, maxVel = 114) {
      if (!this.symphonic || !this.symphonic.hasInstrument('timpani')) return false;
      const hitInterval = 0.085;
      const count = Math.max(3, Math.floor(duration / hitInterval));
      for (let i = 0; i < count; i++) {
        const ratio = i / Math.max(1, count - 1);
        const vel = Math.round(maxVel * (0.45 + 0.55 * ratio));
        this._sfPlay('timpani', midi, startTime + i * hitInterval, 0.24, vel);
      }
      return true;
    }

    /**
     * 生オーケストラハープの華麗なグリッサンド（Gメジャースケール）
     */
    _sfHarpGliss(startTime, direction = 'up', velocity = 92) {
      if (!this.symphonic || !this.symphonic.hasInstrument('harp')) return false;
      const scale = [67, 69, 71, 74, 76, 78, 79, 81, 83, 86];
      const seq = direction === 'down' ? [...scale].reverse() : scale;
      seq.forEach((m, idx) => {
        this._sfPlay('harp', m, startTime + idx * 0.036, 0.72, Math.min(120, velocity + idx * 2));
      });
      return true;
    }

    /**
     * ユーザーの最初のクリック／タップでオーディオ環境とオーケストラバスを初期化
     */
    unlock() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this._initAudioGraph();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
        // iOS Safari 向けに無音1サンプルを鳴らして確実に音声ロックを解除
        try {
          const silent = this.ctx.createBuffer(1, 1, 22050);
          const src = this.ctx.createBufferSource();
          src.buffer = silent;
          src.connect(this.ctx.destination);
          src.start(0);
        } catch {}
      }
      // 初回操作と同時に生楽器オーケストラ SoundFont の読込をバックグラウンド開始
      this.initSymphonic();
    }

    _initAudioGraph() {
      const ctx = this.ctx;

      // 迫力と音割れ防止を両立するマスタリング・コンプレッサー
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-13, ctx.currentTime);
      this.compressor.knee.setValueAtTime(16, ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4.0, ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      this.compressor.release.setValueAtTime(0.20, ctx.currentTime);

      this.masterGain = ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      // コンサートホール風のステレオ残響（初期反射＋温かみのある空気吸収減衰）
      this.reverbNode = ctx.createConvolver();
      this.reverbNode.buffer = this._createHallImpulse(2.15, 2.55);

      // 残響のキンキン感を抑えて大ホールらしい温厚な響きにするフィルター
      const reverbTone = ctx.createBiquadFilter();
      reverbTone.type = 'lowpass';
      reverbTone.frequency.setValueAtTime(3400, ctx.currentTime);

      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.setValueAtTime(0.36, ctx.currentTime);
      this.reverbSend.connect(this.reverbNode);
      this.reverbNode.connect(reverbTone);
      reverbTone.connect(this.compressor);

      // 効果音バス（自然音の輪郭がボヤけないよう残響は戦場の空気感程度に抑える）
      this.sfxReverbSend = ctx.createGain();
      this.sfxReverbSend.gain.setValueAtTime(0.14, ctx.currentTime);
      this.sfxReverbSend.connect(this.reverbNode);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.setValueAtTime(0.92, ctx.currentTime);
      this.sfxBus.connect(this.compressor);
      this.sfxBus.connect(this.sfxReverbSend);

      // 音楽（ファンファーレ／敗北曲）バス
      this._resetMusicBus();

      // 共用ホワイトノイズバッファ（2秒：風切り・金属エッジ・放電用）
      const len = ctx.sampleRate * 2;
      this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = Math.random() * 2 - 1;
      }

      // 自然界に近いピンクノイズバッファ（2秒：打撃・炎・風・足音・倒れる音用）
      this.pinkNoiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const pch = this.pinkNoiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        pch[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.13));
        b6 = w * 0.115926;
      }

      // 粒状クラックルバッファ（2秒：火の粉・氷の破砕・雷のパチパチ・破片用）
      this.crackleBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const cch = this.crackleBuffer.getChannelData(0);
      let decay = 0;
      for (let i = 0; i < len; i++) {
        if (Math.random() < 0.0028) {
          decay = (Math.random() * 2 - 1) * (0.65 + Math.random() * 0.35);
        }
        cch[i] = decay;
        decay *= 0.84;
      }

      // 打撃・衝撃音に肉厚な生々しさを与えるソフトサチュレーションカーブ
      this.impactShaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i * 2) / 255 - 1;
        curve[i] = Math.tanh(x * 2.4);
      }
      this.impactShaper.curve = curve;
      this.impactShaper.oversample = '2x';
      this.impactShaper.connect(this.sfxBus);
    }

    _resetMusicBus() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      if (this.musicBus) {
        try {
          this.musicBus.gain.cancelScheduledValues(now);
          this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, now);
          this.musicBus.gain.linearRampToValueAtTime(0.0001, now + 0.08);
          const oldBus = this.musicBus;
          setTimeout(() => {
            try { oldBus.disconnect(); } catch {}
          }, 140);
        } catch {}
      }
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.setValueAtTime(0.90, now);
      this.musicBus.connect(this.compressor);
      this.musicBus.connect(this.reverbSend);
    }

    /**
     * ステレオ・コンサートホール残響用のインパルス応答を生成
     * （壁の初期反射＋時間経過で高音が自然に丸くなる大ホール音響）
     */
    _createHallImpulse(durationSec, decay) {
      const rate = this.ctx.sampleRate;
      const length = Math.floor(rate * durationSec);
      const impulse = this.ctx.createBuffer(2, length, rate);
      const earlyTaps = [0.011, 0.019, 0.028, 0.039];

      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        let lp = 0; // 時間経過とともに高域を丸くする簡易ローパス状態
        for (let i = 0; i < length; i++) {
          const t = i / length;
          const raw = Math.random() * 2 - 1;
          // 後半ほど強く平滑化してホールの空気吸収を再現
          const damp = 0.22 + t * 0.62;
          lp = lp * damp + raw * (1 - damp);
          const env = Math.pow(1 - t, decay);
          data[i] = lp * env * (i < rate * 0.025 ? 0.55 : 1.0);
        }
        // コンサートホールの左右側壁からの初期反射を追加
        earlyTaps.forEach((sec, idx) => {
          const pos = Math.floor((sec + ch * 0.003) * rate);
          if (pos < length) {
            data[pos] += (idx % 2 === 0 ? 1 : -1) * (0.28 / (idx + 1));
          }
        });
      }
      return impulse;
    }

    /**
     * ステレオ定位（左右の楽器配置）を通過させて出力バスへ接続するヘルパー
     * pan: -1.0（左）〜 0.0（中央）〜 +1.0（右）
     */
    _connectWithPan(node, dest, pan = 0) {
      if (pan !== 0 && this.ctx && typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), this.ctx.currentTime);
        node.connect(panner);
        panner.connect(dest);
      } else {
        node.connect(dest);
      }
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
      if (this.muted) this.stopMusic();
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    isMusicPlaying() {
      return this.musicPlaying;
    }

    getCurrentTrack() {
      return this.currentTrack;
    }

    isBgmEnabled() {
      return this.bgmEnabled;
    }

    setBgmEnabled(flag) {
      this.bgmEnabled = Boolean(flag);
      if (!this.bgmEnabled && this.currentTrack === 'battle') {
        this.stopMusic();
      }
    }

    /**
     * 一時停止中などにBGM音量をスッと下げて雰囲気を保つダッキング機能
     */
    setMusicDucked(ducked) {
      this.musicDucked = Boolean(ducked);
      if (!this.ctx || !this.musicBus) return;
      const now = this.ctx.currentTime;
      const baseVol = this.currentTrack === 'battle' ? 0.62 : 0.90;
      const target = this.musicDucked ? baseVol * 0.25 : baseVol;
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setTargetAtTime(target, now, 0.08);
      if (this.symphonic) {
        const sfBase = this.currentTrack === 'battle' ? 0.78 : 1.02;
        this.symphonic.setVolume(this.musicDucked ? sfBase * 0.25 : sfBase);
      }
    }

    stopMusic() {
      this.musicPlaying = false;
      this.currentTrack = null;
      this.musicDucked = false;
      this.bgmGeneration++;
      if (this.bgmTimer) {
        clearTimeout(this.bgmTimer);
        this.bgmTimer = null;
      }
      if (this.symphonic) {
        this.symphonic.stopAll();
      }
      if (this.customVictoryAudio) {
        try {
          this.customVictoryAudio.pause();
          this.customVictoryAudio.currentTime = 0;
        } catch {}
      }
      if (this.ctx) {
        this._resetMusicBus();
      }
    }

    _ready() {
      if (this.muted) return false;
      this.unlock();
      return Boolean(this.ctx && this.ctx.state === 'running');
    }

    // -----------------------------------------------------------------
    // オーケストラ楽器シンセ群
    // （トランペット・ホルン・低音金管・弦楽・フルート・ティンパニ・スネア・シンバル・ハープ）
    // -----------------------------------------------------------------

    /**
     * オーケストラ金管セクション（トランペット／フレンチホルン／トロンボーン＆チューバ）
     * 金管特有のフォーマント共鳴＋ブレス立ち上がり＋複数デチューンで生の迫力を再現
     */
    _playBrass(freq, startTime, duration, volume, opts = {}) {
      const ctx = this.ctx;
      const dest = opts.bus || this.sfxBus;
      const style = opts.style || 'trumpet'; // 'trumpet' | 'horn' | 'lowbrass'
      const pan = opts.pan || 0;

      const brightness =
        opts.brightness ||
        (style === 'trumpet' ? 3200 : style === 'horn' ? 1650 : 780);
      const attack =
        opts.attack ||
        (style === 'trumpet' ? 0.022 : style === 'horn' ? 0.042 : 0.038);
      const release =
        opts.release ||
        (style === 'trumpet' ? 0.14 : 0.22);
      const detunes =
        opts.detunes ||
        (style === 'trumpet' ? [-6, 0, 6] : style === 'horn' ? [-7, 7] : [-4, 4]);

      // 金管の倍音を開くローパスフィルター
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(opts.q || (style === 'trumpet' ? 2.6 : 1.6), startTime);
      filter.frequency.setValueAtTime(Math.max(220, freq * 1.1), startTime);
      filter.frequency.exponentialRampToValueAtTime(brightness, startTime + attack + 0.05);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(320, brightness * 0.58),
        startTime + duration + release
      );

      // 金管楽器特有のベル共鳴（フォーマント）を加えてシンセ感を消す
      const formant = ctx.createBiquadFilter();
      formant.type = 'peaking';
      formant.frequency.setValueAtTime(
        style === 'trumpet' ? 1280 : style === 'horn' ? 680 : 340,
        startTime
      );
      formant.Q.setValueAtTime(1.5, startTime);
      formant.gain.setValueAtTime(style === 'trumpet' ? 4.5 : 3.0, startTime);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(volume, startTime + attack);
      env.gain.setValueAtTime(volume * 0.88, startTime + Math.max(attack + 0.015, duration * 0.85));
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + release);

      filter.connect(formant);
      formant.connect(env);
      this._connectWithPan(env, dest, pan);

      // 伸ばし音に自然なオーケストラ・ビブラートを追加
      let vib = null;
      let vibGain = null;
      if (duration >= 0.34 && opts.vibrato !== false) {
        vib = ctx.createOscillator();
        vibGain = ctx.createGain();
        vib.frequency.setValueAtTime(style === 'trumpet' ? 5.5 : 4.8, startTime);
        vibGain.gain.setValueAtTime(0.0001, startTime);
        vibGain.gain.linearRampToValueAtTime(freq * 0.0052, startTime + 0.22);
        vib.connect(vibGain);
        vib.start(startTime);
        vib.stop(startTime + duration + release + 0.05);
      }

      for (const dt of detunes) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        // 吹き始めにわずかなピッチの立ち上がり（リップアタック）を付与
        osc.frequency.setValueAtTime(freq * 0.994, startTime);
        osc.frequency.exponentialRampToValueAtTime(freq, startTime + Math.min(0.032, attack + 0.008));
        osc.detune.setValueAtTime(dt, startTime);
        if (vibGain) vibGain.connect(osc.frequency);
        osc.connect(filter);
        osc.start(startTime);
        osc.stop(startTime + duration + release + 0.04);
      }

      // トランペットの華やかな発音立ち上がりに繊細な息アタックを添える
      if (style === 'trumpet' && opts.breath !== false) {
        this._playFilteredNoise(
          startTime,
          0.035,
          volume * 0.14,
          'bandpass',
          2200,
          dest,
          1600,
          2.0,
          pan
        );
      }
    }

    /**
     * オーケストラ・ストリングスアンサンブル（バイオリン／ビオラ／チェロ）
     * 4ボイスの豊かなアンサンブル揺らぎと温かい弓の立ち上がり
     */
    _playStrings(freq, startTime, duration, volume, opts = {}) {
      const ctx = this.ctx;
      const dest = opts.bus || this.sfxBus;
      const attack = opts.attack || 0.085;
      const release = opts.release || 0.28;
      const pan = opts.pan || 0;
      const detunes = opts.detunes || [-10, -3.5, 3.5, 10];

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(0.8, startTime);
      filter.frequency.setValueAtTime(opts.cutoff || 2150, startTime);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(volume, startTime + attack);
      env.gain.setValueAtTime(volume * 0.86, startTime + Math.max(attack + 0.02, duration));
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + release);

      filter.connect(env);
      this._connectWithPan(env, dest, pan);

      // 弦の歌うようなビブラート
      let vibGain = null;
      if (duration >= 0.4 && opts.vibrato !== false) {
        const vib = ctx.createOscillator();
        vibGain = ctx.createGain();
        vib.frequency.setValueAtTime(5.1, startTime);
        vibGain.gain.setValueAtTime(0.0001, startTime);
        vibGain.gain.linearRampToValueAtTime(freq * 0.0042, startTime + 0.26);
        vib.connect(vibGain);
        vib.start(startTime);
        vib.stop(startTime + duration + release + 0.05);
      }

      for (const dt of detunes) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.detune.setValueAtTime(dt, startTime);
        if (vibGain) vibGain.connect(osc.frequency);
        osc.connect(filter);
        osc.start(startTime);
        osc.stop(startTime + duration + release + 0.04);
      }
    }

    /**
     * オーケストラ・フルート（高音域に華やかな輝きと息遣いを添える木管）
     */
    _playFlute(freq, startTime, duration, volume, opts = {}) {
      const ctx = this.ctx;
      const dest = opts.bus || this.musicBus;
      const pan = opts.pan !== undefined ? opts.pan : -0.30;
      const attack = opts.attack || 0.045;
      const release = opts.release || 0.16;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.frequency.setValueAtTime(freq * 2, startTime);

      const g1 = ctx.createGain();
      const g2 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, startTime);
      g1.gain.linearRampToValueAtTime(volume, startTime + attack);
      g1.gain.setValueAtTime(volume * 0.90, startTime + Math.max(attack + 0.01, duration * 0.85));
      g1.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + release);

      g2.gain.setValueAtTime(0.0001, startTime);
      g2.gain.linearRampToValueAtTime(volume * 0.16, startTime + attack);
      g2.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + release * 0.7);

      // 優雅なフルート・ビブラート
      if (duration >= 0.30) {
        const vib = ctx.createOscillator();
        const vibGain = ctx.createGain();
        vib.frequency.setValueAtTime(5.6, startTime);
        vibGain.gain.setValueAtTime(0.0001, startTime);
        vibGain.gain.linearRampToValueAtTime(freq * 0.006, startTime + 0.18);
        vib.connect(vibGain);
        vibGain.connect(osc1.frequency);
        vib.start(startTime);
        vib.stop(startTime + duration + release + 0.04);
      }

      osc1.connect(g1);
      osc2.connect(g2);
      this._connectWithPan(g1, dest, pan);
      this._connectWithPan(g2, dest, pan);

      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + duration + release + 0.04);
      osc2.stop(startTime + duration + release + 0.04);

      // フルートの繊細な息音
      this._playFilteredNoise(
        startTime,
        Math.min(0.18, duration * 0.5),
        volume * 0.10,
        'bandpass',
        Math.min(6000, freq * 2.2),
        dest,
        null,
        3.2,
        pan
      );
    }

    /**
     * オーケストラ・ティンパニ（重厚な低音打楽器）
     */
    _playTimpani(freq, startTime, volume, opts = {}) {
      const ctx = this.ctx;
      const dest = opts.bus || this.sfxBus;
      const dur = opts.duration || 0.62;
      const pan = opts.pan || -0.05;

      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc.type = 'sine';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 1.18, startTime);
      osc.frequency.exponentialRampToValueAtTime(freq, startTime + 0.065);
      osc2.frequency.setValueAtTime(freq * 1.5, startTime);
      osc2.frequency.exponentialRampToValueAtTime(freq * 1.48, startTime + 0.12);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, startTime);
      g1.gain.linearRampToValueAtTime(volume, startTime + 0.008);
      g1.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, startTime);
      g2.gain.linearRampToValueAtTime(volume * 0.24, startTime + 0.006);
      g2.gain.exponentialRampToValueAtTime(0.0001, startTime + dur * 0.45);

      osc.connect(g1);
      osc2.connect(g2);
      this._connectWithPan(g1, dest, pan);
      this._connectWithPan(g2, dest, pan);
      osc.start(startTime);
      osc2.start(startTime);
      osc.stop(startTime + dur + 0.04);
      osc2.stop(startTime + dur + 0.04);

      // マレットの皮叩きアタック
      this._playFilteredNoise(startTime, 0.045, volume * 0.34, 'lowpass', 420, dest, null, 1.2, pan);
    }

    /**
     * ティンパニ・クレッシェンドロール（小節の変わり目で壮大に盛り上げる連打）
     */
    _playTimpaniRoll(freq, startTime, duration, maxVolume, bus) {
      const step = 0.072;
      const count = Math.max(3, Math.floor(duration / step));
      for (let i = 0; i < count; i++) {
        const ratio = (i + 1) / count;
        const vol = maxVolume * (0.28 + 0.72 * ratio * ratio);
        this._playTimpani(freq, startTime + i * step, vol, { bus, duration: 0.26, pan: -0.05 });
      }
    }

    /**
     * オーケストラ・マーチングスネア（勝利行進の引き締まったリズム）
     */
    _playSnare(startTime, volume, bus, pan = 0.08) {
      const ctx = this.ctx;
      const dest = bus || this.musicBus;

      // 胴鳴り（195Hz → 135Hz）
      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(195, startTime);
      body.frequency.exponentialRampToValueAtTime(135, startTime + 0.055);

      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, startTime);
      bg.gain.linearRampToValueAtTime(volume * 0.65, startTime + 0.004);
      bg.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.085);

      body.connect(bg);
      this._connectWithPan(bg, dest, pan);
      body.start(startTime);
      body.stop(startTime + 0.10);

      // 響き線（スナッピー）
      this._playFilteredNoise(startTime, 0.12, volume * 0.85, 'highpass', 1850, dest, null, 1.0, pan);
    }

    /**
     * スネアドラム・クレッシェンドロール（ファンファーレや展開の盛り上げ）
     */
    _playSnareRoll(startTime, duration, maxVolume, bus) {
      const step = 0.055;
      const count = Math.max(4, Math.floor(duration / step));
      for (let i = 0; i < count; i++) {
        const ratio = (i + 1) / count;
        const vol = maxVolume * (0.25 + 0.75 * ratio * ratio);
        this._playSnare(startTime + i * step, vol, bus, 0.08);
      }
    }

    /**
     * オーケストラ・クラッシュシンバル
     */
    _playCymbal(startTime, duration, volume, bus, pan = 0.10) {
      const ctx = this.ctx;
      const dest = bus || this.sfxBus;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(4600, startTime);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(8400, startTime);
      bp.Q.setValueAtTime(0.7, startTime);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(volume, startTime + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      src.connect(hp);
      hp.connect(bp);
      bp.connect(env);
      this._connectWithPan(env, dest, pan);
      src.start(startTime);
      src.stop(startTime + duration + 0.06);
    }

    /**
     * オーケストラ・ハープ（澄んだ撥弦音）
     */
    _playHarp(freq, startTime, duration, volume, bus, pan = -0.22) {
      const ctx = this.ctx;
      const dest = bus || this.sfxBus;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.frequency.setValueAtTime(freq * 2, startTime);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, startTime);
      g1.gain.linearRampToValueAtTime(volume, startTime + 0.007);
      g1.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, startTime);
      g2.gain.linearRampToValueAtTime(volume * 0.34, startTime + 0.005);
      g2.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.45);

      osc1.connect(g1);
      osc2.connect(g2);
      this._connectWithPan(g1, dest, pan);
      this._connectWithPan(g2, dest, pan);
      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + duration + 0.04);
      osc2.stop(startTime + duration + 0.04);
    }

    /**
     * ハープの華麗なグリッサンド（Gメジャースケールの上昇／下降）
     */
    _playHarpGlissando(startTime, direction, volume, bus) {
      // G4〜G6のGメジャースケール
      const notes = [67, 69, 71, 74, 76, 78, 79, 81, 83, 86, 91];
      const seq = direction === 'down' ? [...notes].reverse() : notes;
      seq.forEach((m, idx) => {
        this._playHarp(midiToFreq(m), startTime + idx * 0.032, 0.72, volume, bus, -0.25 + idx * 0.04);
      });
    }

    /**
     * フィルター付きノイズバースト（剣戟・風切り・爆発・ブレス・スネア用）
     */
    _playFilteredNoise(startTime, duration, volume, filterType, freqStart, bus, freqEnd = null, q = 1.4, pan = 0) {
      const ctx = this.ctx;
      const dest = bus || this.sfxBus;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.setValueAtTime(q, startTime);
      filter.frequency.setValueAtTime(freqStart, startTime);
      if (freqEnd !== null && freqEnd !== freqStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
      }

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(volume, startTime + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      src.connect(filter);
      filter.connect(env);
      this._connectWithPan(env, dest, pan);
      src.start(startTime);
      src.stop(startTime + duration + 0.04);
    }

    // -----------------------------------------------------------------
    // 自然音フォーリー生成ヘルパー（打撃ボディ・風切り・金属・水滴）
    // -----------------------------------------------------------------

    /**
     * 物理衝突の重い胴鳴り・打撃ボディ（「ゴッ」「ドスッ」「ガッ」の芯）
     * 楽器の音程感が出ないよう極短時間で低音へ一気に沈ませ、サチュレーションで肉厚にする
     */
    _playImpactBody(startTime, freqStart, freqEnd, duration, volume, useSaturation = true) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqStart, startTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), startTime + Math.min(duration * 0.72, 0.08));

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(volume, startTime + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(g);
      g.connect(useSaturation && this.impactShaper ? this.impactShaper : this.sfxBus);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.03);
    }

    /**
     * 自然素材ノイズ（white / pink / crackle）を使った汎用フォーリー音
     * ランダムな開始オフセットで毎回わずかに違う生のニュアンスを出す
     */
    _playFoleyNoise(kind, startTime, duration, volume, filterType, freqStart, freqEnd = null, q = 1.2, opts = {}) {
      const ctx = this.ctx;
      const buf =
        kind === 'pink'
          ? this.pinkNoiseBuffer
          : kind === 'crackle'
          ? this.crackleBuffer
          : this.noiseBuffer;
      if (!buf) return;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const offset = Math.random() * Math.max(0.1, buf.duration - 0.2);

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.setValueAtTime(q, startTime);
      filter.frequency.setValueAtTime(Math.max(30, freqStart), startTime);
      if (freqEnd !== null && freqEnd !== freqStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), startTime + duration);
      }

      const attack = opts.attack !== undefined ? opts.attack : 0.005;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(volume, startTime + attack);
      if (opts.hold) {
        env.gain.setValueAtTime(volume * 0.85, startTime + attack + opts.hold);
      }
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      src.connect(filter);
      filter.connect(env);
      const dest = opts.saturate && this.impactShaper ? this.impactShaper : this.sfxBus;
      this._connectWithPan(env, dest, opts.pan || 0);
      src.start(startTime, offset);
      src.stop(startTime + duration + 0.04);
    }

    /**
     * 非整数倍音による生々しい金属・氷の衝突音（「ガキンッ」「シャキン」「パリン」）
     */
    _playMetalClang(startTime, baseFreq, duration, volume, pan = 0) {
      const ctx = this.ctx;
      const ratios = [1.0, 1.48, 2.13, 2.91, 3.84, 5.12];
      ratios.forEach((r, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const f = baseFreq * r;
        osc.frequency.setValueAtTime(f, startTime);
        osc.frequency.exponentialRampToValueAtTime(f * 0.985, startTime + duration);

        const g = ctx.createGain();
        const partVol = volume / (idx * 0.7 + 1);
        const partDur = duration / (1 + idx * 0.35);
        g.gain.setValueAtTime(0.0001, startTime);
        g.gain.linearRampToValueAtTime(partVol, startTime + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, startTime + partDur);

        osc.connect(g);
        this._connectWithPan(g, this.sfxBus, pan);
        osc.start(startTime);
        osc.stop(startTime + partDur + 0.03);
      });
    }

    /**
     * 澄んだ水滴音（「ポチャン」「ピチャッ」：回復の自然音に使用）
     */
    _playWaterDrop(startTime, baseFreq, volume, pan = 0) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      // 水面の泡が弾ける瞬間の自然なピッチ上昇
      osc.frequency.setValueAtTime(baseFreq * 0.72, startTime);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, startTime + 0.055);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(volume, startTime + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.095);

      osc.connect(g);
      this._connectWithPan(g, this.sfxBus, pan);
      osc.start(startTime);
      osc.stop(startTime + 0.12);
    }

    // -----------------------------------------------------------------
    // 自然音バトル効果音（フォーリー＆物理サウンドSE）
    // -----------------------------------------------------------------

    playUiClick() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // 木や石の盤面コマを置くような乾いて心地よい「コツッ」
      this._playImpactBody(now, 420, 145, 0.038, 0.22, false);
      this._playFoleyNoise('pink', now, 0.032, 0.16, 'bandpass', 1800, 900, 2.2, { attack: 0.002 });
    }

    playSlash() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      const v = 0.92 + Math.random() * 0.16; // 連撃でも機械的にならない微小な揺らぎ
      // 1. 鋭く空気を切り裂く「シュッ／ザッ！」
      this._playFoleyNoise('white', now, 0.095, 0.36, 'bandpass', 4800 * v, 860 * v, 1.9, { attack: 0.004 });
      // 2. 刃が鎧・肉体に斬り込む「ザクッ／ガッ！」
      this._playFoleyNoise('pink', now + 0.018, 0.085, 0.44, 'bandpass', 1500 * v, 360, 1.3, { attack: 0.003, saturate: true });
      this._playImpactBody(now + 0.016, 155 * v, 52, 0.085, 0.38, true);
      // 3. 鋼鉄の刃がかすれる極短い金属エッジ「キッ」
      this._playMetalClang(now + 0.008, 1950 * v, 0.075, 0.07);
    }

    playBlunt() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      const v = 0.92 + Math.random() * 0.16;
      // 1. 硬い衝突の瞬間「ガッ！」（極短のクラックアタック）
      this._playFoleyNoise('white', now, 0.022, 0.34, 'bandpass', 1900 * v, 620, 1.4, { attack: 0.002, saturate: true });
      // 2. 鈍器・大盾が重くめり込む「ゴッ！／ドスッ！」（肉厚な低音ボディ＋中低域ノイズ）
      this._playImpactBody(now, 190 * v, 42, 0.135, 0.68, true);
      this._playFoleyNoise('pink', now, 0.115, 0.56, 'lowpass', 920 * v, 190, 1.0, { attack: 0.003, saturate: true });
      // 3. わずかな鎧の衝撃軋み
      this._playFoleyNoise('crackle', now + 0.012, 0.08, 0.24, 'bandpass', 1400, 500, 1.2);
    }

    playArrow() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      const v = 0.93 + Math.random() * 0.14;
      // 1. 弓弦が弾かれる短い張力音「ビッ」
      this._playImpactBody(now, 210 * v, 95, 0.042, 0.20, false);
      // 2. 矢が空気を切り裂く鋭い「シュッ！」
      this._playFoleyNoise('white', now + 0.005, 0.095, 0.34, 'bandpass', 5600 * v, 1200 * v, 2.8, { attack: 0.006 });
      this._playFoleyNoise('pink', now + 0.008, 0.085, 0.22, 'bandpass', 2400 * v, 760 * v, 2.0, { attack: 0.005 });
      // 3. 着弾タイミング（約0.15秒後）の乾いた突き刺さり音「ブスッ／ドスッ！」
      const hitAt = now + 0.155;
      this._playImpactBody(hitAt, 165 * v, 56, 0.075, 0.36, true);
      this._playFoleyNoise('pink', hitAt, 0.065, 0.32, 'lowpass', 1100, 280, 1.1, { attack: 0.002, saturate: true });
    }

    playMagic(elem = 'light') {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;

      if (elem === 'fire') {
        // 🔥 火：業火が一気に燃え上がる「ボワッ！ゴォォ…パチパチッ」
        this._playImpactBody(now, 130, 38, 0.20, 0.48, true);
        this._playFoleyNoise('pink', now, 0.44, 0.56, 'bandpass', 280, 1150, 1.1, { attack: 0.035, hold: 0.08, saturate: true });
        this._playFoleyNoise('pink', now + 0.12, 0.36, 0.38, 'lowpass', 1200, 240, 0.9, { attack: 0.02 });
        this._playFoleyNoise('crackle', now + 0.03, 0.42, 0.42, 'highpass', 1800, 3400, 1.0, { attack: 0.02 });
      } else if (elem === 'ice') {
        // ❄️ 氷：冷気が凍りつき氷柱が砕ける「シャリキンッ！パキパキッ」
        this._playFoleyNoise('white', now, 0.18, 0.30, 'highpass', 3600, 6200, 1.2, { attack: 0.015 });
        this._playMetalClang(now + 0.02, 2350, 0.26, 0.15, -0.15);
        this._playMetalClang(now + 0.06, 3180, 0.22, 0.12, 0.15);
        this._playFoleyNoise('crackle', now + 0.04, 0.32, 0.50, 'bandpass', 3800, 2200, 1.4, { attack: 0.006 });
        this._playImpactBody(now + 0.03, 140, 50, 0.12, 0.30, false);
      } else if (elem === 'lightning') {
        // ⚡ 雷：落雷の炸裂「バチィッ！バリバリッ…ゴロゴロ」
        this._playFoleyNoise('white', now, 0.045, 0.58, 'highpass', 1400, 4800, 0.9, { attack: 0.002, saturate: true });
        this._playFoleyNoise('crackle', now, 0.36, 0.65, 'bandpass', 2800, 1200, 1.2, { attack: 0.004, saturate: true });
        this._playImpactBody(now, 210, 34, 0.22, 0.56, true);
        // 遅れて響く雷鳴の轟き
        this._playFoleyNoise('pink', now + 0.07, 0.48, 0.48, 'lowpass', 380, 110, 0.8, { attack: 0.03, hold: 0.10 });
      } else if (elem === 'wind') {
        // 🌪️ 風：突風と斬風が渦巻く「ヒュゴォォッ！シュバッ！」
        this._playFoleyNoise('pink', now, 0.42, 0.48, 'bandpass', 360, 2100, 3.0, { attack: 0.04, hold: 0.08 });
        this._playFoleyNoise('white', now + 0.08, 0.24, 0.34, 'bandpass', 3800, 900, 2.4, { attack: 0.01 });
        this._playFoleyNoise('pink', now + 0.16, 0.28, 0.32, 'bandpass', 1600, 420, 2.2, { attack: 0.02 });
      } else if (elem === 'dark') {
        // 🌑 闇：空間が軋み重く沈む「ズゥゥン…ゴゴゴ…」
        this._playImpactBody(now, 105, 30, 0.36, 0.58, true);
        this._playFoleyNoise('pink', now, 0.48, 0.50, 'lowpass', 460, 130, 1.8, { attack: 0.04, hold: 0.14, saturate: true });
        this._playFoleyNoise('crackle', now + 0.05, 0.34, 0.26, 'bandpass', 900, 340, 1.8);
      } else {
        // ✨ 光（および汎用）：空気が澄み渡って収束・炸裂する「シュワァ…キィン！」
        this._playFoleyNoise('white', now, 0.34, 0.28, 'bandpass', 2200, 5600, 2.2, { attack: 0.04 });
        this._playImpactBody(now + 0.04, 150, 46, 0.18, 0.38, false);
        this._playMetalClang(now + 0.03, 1760, 0.34, 0.10, 0);
        this._playFoleyNoise('pink', now + 0.03, 0.28, 0.34, 'bandpass', 1200, 420, 1.2, { attack: 0.015 });
      }
    }

    playGuard() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      const v = 0.94 + Math.random() * 0.12;
      // 大盾が刃を弾き返す生々しい「ガキンッ！カァン！」
      this._playFoleyNoise('white', now, 0.028, 0.38, 'bandpass', 3200, 1200, 1.4, { attack: 0.002, saturate: true });
      this._playMetalClang(now, 690 * v, 0.26, 0.22);
      this._playImpactBody(now, 180 * v, 62, 0.11, 0.48, true);
    }

    playCrit() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // 会心の一撃：空気の破裂＋腹に響く重い打撃「バゴォッ！ズガァン！」
      this._playFoleyNoise('white', now, 0.045, 0.56, 'bandpass', 3400, 720, 1.3, { attack: 0.002, saturate: true });
      this._playImpactBody(now, 240, 36, 0.22, 0.78, true);
      this._playFoleyNoise('pink', now, 0.24, 0.62, 'lowpass', 1350, 180, 1.0, { attack: 0.003, saturate: true });
      this._playFoleyNoise('crackle', now + 0.015, 0.20, 0.44, 'bandpass', 2400, 800, 1.2);
      this._playMetalClang(now + 0.005, 1180, 0.18, 0.12);
    }

    playHeal() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // 湧き水と木漏れ日のそよ風のような自然回復音「サラサラ…ピチャ、ポチャン…」
      this._playFoleyNoise('pink', now, 0.44, 0.20, 'bandpass', 1600, 3800, 2.4, { attack: 0.07, hold: 0.08 });
      this._playWaterDrop(now + 0.03, 760, 0.15, -0.18);
      this._playWaterDrop(now + 0.11, 1020, 0.14, 0.16);
      this._playWaterDrop(now + 0.20, 1280, 0.12, -0.06);
      // 繊細なガラス風鈴のような微かな自然余韻
      this._playMetalClang(now + 0.05, 1560, 0.34, 0.045, 0.08);
    }

    playBuff() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // 気合と風が身体に巻き上がる「シュワァッ！バサッ！」
      this._playFoleyNoise('pink', now, 0.28, 0.34, 'bandpass', 340, 2600, 2.2, { attack: 0.03 });
      this._playFoleyNoise('white', now + 0.05, 0.16, 0.18, 'bandpass', 1800, 4200, 2.6, { attack: 0.02 });
      this._playImpactBody(now + 0.08, 120, 58, 0.12, 0.26, false);
    }

    playMiss() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // 空振りして空気を切る自然な「ヒュッ／スッ」
      this._playFoleyNoise('pink', now, 0.11, 0.26, 'bandpass', 1900, 460, 2.4, { attack: 0.008 });
    }

    playCombo() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // 属性連携コンボ：大気が震える大爆発「ドゴォォン！」
      this._playImpactBody(now, 210, 32, 0.34, 0.78, true);
      this._playFoleyNoise('white', now, 0.07, 0.50, 'bandpass', 2800, 620, 1.2, { attack: 0.003, saturate: true });
      this._playFoleyNoise('pink', now + 0.01, 0.48, 0.64, 'lowpass', 1100, 140, 0.9, { attack: 0.01, hold: 0.10, saturate: true });
      this._playFoleyNoise('crackle', now + 0.03, 0.38, 0.48, 'bandpass', 2200, 750, 1.1);
    }

    playAdvance() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // 部隊が地面を力強く踏みしめて前進する2歩の足音「ザッ！ドスッ！」
      [0, 0.15].forEach((delay, idx) => {
        this._playImpactBody(now + delay, 125 + idx * 15, 42, 0.11, 0.42, true);
        this._playFoleyNoise('pink', now + delay, 0.10, 0.34, 'bandpass', 950, 320, 1.2, { attack: 0.005 });
        this._playFoleyNoise('crackle', now + delay + 0.01, 0.07, 0.20, 'highpass', 1600, 900, 1.0);
      });
    }

    playTarot(tarotId = null) {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;

      // 共通導入：大アルカナのカードが風を切る「バサッ！」＋一瞬の空気吸い込み「シュゥ…」
      this._playFoleyNoise('pink', now, 0.14, 0.44, 'bandpass', 2400, 620, 1.5, { attack: 0.004 });
      this._playFoleyNoise('white', now + 0.02, 0.18, 0.24, 'bandpass', 600, 3200, 2.2, { attack: 0.08 });

      if (tarotId === 'sun') {
        // ☀️ THE SUN（太陽の審判）：天が裂ける轟き＋降り注ぐ極大光柱の風圧＋大聖堂の大鐘共鳴
        this._playImpactBody(now + 0.10, 165, 36, 0.48, 0.72, true);
        this._playFoleyNoise('pink', now + 0.08, 0.85, 0.56, 'bandpass', 420, 2200, 1.4, { attack: 0.06, hold: 0.22, saturate: true });
        this._playFoleyNoise('white', now + 0.12, 0.72, 0.34, 'bandpass', 2600, 6200, 2.0, { attack: 0.08, hold: 0.18 });
        // 荘厳な大聖堂の鐘が響き渡る自然金属残響（左右ステレオで立体感）
        this._playMetalClang(now + 0.12, 440, 1.15, 0.22, -0.22);
        this._playMetalClang(now + 0.18, 660, 1.05, 0.16, 0.22);
        this._playFoleyNoise('crackle', now + 0.22, 0.55, 0.28, 'highpass', 3200, 5200, 1.2);
      } else if (tarotId === 'empress') {
        // 🌿 THE EMPRESS（女帝の慈愛）：森を吹き抜ける清らかな大風＋湧き水の連続水滴＋澄んだ風鈴
        this._playFoleyNoise('pink', now + 0.05, 0.92, 0.34, 'bandpass', 850, 3600, 2.2, { attack: 0.14, hold: 0.28 });
        this._playFoleyNoise('white', now + 0.12, 0.75, 0.18, 'bandpass', 2400, 5400, 2.6, { attack: 0.12 });
        // 癒やしの湧き水が次々と弾ける水滴音（左右に広がる6粒）
        const drops = [
          { dt: 0.08, f: 680,  pan: -0.35 },
          { dt: 0.16, f: 860,  pan:  0.28 },
          { dt: 0.25, f: 1080, pan: -0.20 },
          { dt: 0.34, f: 1240, pan:  0.32 },
          { dt: 0.44, f: 1460, pan: -0.10 },
          { dt: 0.56, f: 1620, pan:  0.12 }
        ];
        drops.forEach((d) => this._playWaterDrop(now + d.dt, d.f, 0.18, d.pan));
        // 浄化の澄んだガラス風鈴の余韻
        this._playMetalClang(now + 0.14, 1520, 0.85, 0.09, -0.18);
        this._playMetalClang(now + 0.28, 2040, 0.80, 0.07, 0.18);
      } else if (tarotId === 'chariot') {
        // 🔥 THE CHARIOT（戦車の進撃）：地響き3連突撃「ドドドッ！」＋業火の大爆発「ボワァァッ！」
        [0.06, 0.16, 0.26].forEach((dt, idx) => {
          this._playImpactBody(now + dt, 150 + idx * 25, 34, 0.24, 0.62 + idx * 0.08, true);
          this._playFoleyNoise('pink', now + dt, 0.22, 0.48, 'lowpass', 720, 160, 1.0, { attack: 0.006, saturate: true });
        });
        // 戦場を焼き払う紅蓮の業火バースト
        this._playFoleyNoise('pink', now + 0.14, 0.78, 0.66, 'bandpass', 260, 1450, 1.0, { attack: 0.04, hold: 0.22, saturate: true });
        this._playFoleyNoise('crackle', now + 0.16, 0.72, 0.56, 'highpass', 1600, 3800, 1.0, { attack: 0.02 });
        // 鼓舞の突風スウィープ
        this._playFoleyNoise('white', now + 0.22, 0.46, 0.30, 'bandpass', 900, 3400, 2.0, { attack: 0.04 });
      } else if (tarotId === 'tower') {
        // 🌩️ THE TOWER（崩壊の塔）：3連続の極大落雷「ピシャァァン!! バリバリッ!!」＋地を揺らす雷鳴
        const strikes = [0.08, 0.22, 0.38];
        strikes.forEach((dt, idx) => {
          const pan = idx === 0 ? -0.25 : idx === 1 ? 0.28 : 0;
          this._playFoleyNoise('white', now + dt, 0.065, 0.66, 'highpass', 1200, 5200, 0.85, { attack: 0.002, saturate: true, pan });
          this._playFoleyNoise('crackle', now + dt, 0.38, 0.72, 'bandpass', 2900, 1100, 1.1, { attack: 0.003, saturate: true, pan });
          this._playImpactBody(now + dt, 230 - idx * 20, 30, 0.30, 0.74, true);
        });
        // 大地を揺らす重厚な遠雷の轟き
        this._playFoleyNoise('pink', now + 0.16, 0.95, 0.62, 'lowpass', 420, 95, 0.8, { attack: 0.04, hold: 0.32, saturate: true });
      } else {
        // 汎用フォールバック大アルカナ音
        this._playImpactBody(now + 0.05, 145, 34, 0.42, 0.68, true);
        this._playFoleyNoise('pink', now + 0.06, 0.65, 0.52, 'bandpass', 420, 1600, 1.8, { attack: 0.06, hold: 0.15 });
        this._playMetalClang(now + 0.08, 392, 0.95, 0.22);
      }
    }

    playEnemyWarning() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // 敵アルカナ予兆：足元から響く不穏な地鳴り2連「ゴゴッ…ゴゴゴ…」＋冷たい風
      this._playImpactBody(now, 88, 36, 0.24, 0.48, true);
      this._playImpactBody(now + 0.24, 80, 32, 0.32, 0.54, true);
      this._playFoleyNoise('pink', now, 0.54, 0.38, 'lowpass', 280, 120, 1.4, { attack: 0.04, hold: 0.22 });
      this._playFoleyNoise('white', now + 0.04, 0.42, 0.16, 'bandpass', 1400, 680, 3.0, { attack: 0.06 });
    }

    playKO() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // 撃破：鎧を着た戦士が地面へ倒れ込む「ドサッ…ガシャッ」
      this._playImpactBody(now, 130, 32, 0.22, 0.62, true);
      this._playFoleyNoise('pink', now, 0.22, 0.50, 'lowpass', 680, 130, 1.0, { attack: 0.006, saturate: true });
      this._playMetalClang(now + 0.04, 820, 0.16, 0.10);
      this._playFoleyNoise('crackle', now + 0.05, 0.16, 0.28, 'bandpass', 1500, 600, 1.2);
    }

    // -----------------------------------------------------------------
    // FF調 シンフォニック戦闘BGM（D Minor / BPM 150 / 2小節チャンク先読み）
    // -----------------------------------------------------------------

    playBattleBgm(force = false) {
      if (this.muted) return;
      if (!this.bgmEnabled && !force) return;
      this.unlock();
      if (!this.ctx) return;

      this.stopMusic();
      this.musicPlaying = true;
      this.currentTrack = 'battle';
      const gen = this.bgmGeneration;

      const startPlayback = () => {
        if (this.muted || gen !== this.bgmGeneration || !this.ctx) return;
        // 戦闘中の自然音SEがしっかり聴こえる絶妙なBGM音量バランス
        if (this.musicBus) {
          this.musicBus.gain.setValueAtTime(this.musicDucked ? 0.16 : 0.62, this.ctx.currentTime);
        }
        if (this.symphonic) {
          this.symphonic.setVolume(this.musicDucked ? 0.20 : 0.78);
        }
        const startAt = this.ctx.currentTime + 0.06;
        this._scheduleBattleChunk(0, startAt, gen);
      };

      if (this.ctx.state === 'running') {
        startPlayback();
      } else {
        this.ctx.resume().then(startPlayback).catch(() => {
          if (gen === this.bgmGeneration) {
            this.musicPlaying = false;
            this.currentTrack = null;
          }
        });
      }
    }

    /**
     * 戦闘BGMを2小節ずつ先読み予約（スマホでも軽快＆停止応答が速い）
     */
    _scheduleBattleChunk(startBarIdx, startTime, gen) {
      if (this.muted || gen !== this.bgmGeneration || !this.ctx) return;

      const score = BATTLE_BGM_SCORE;
      const secPerBeat = 60 / score.bpm; // 0.40 秒
      const bus = this.musicBus;
      const chunkBars = 2;

      let cursor = startTime;
      let barIdx = startBarIdx;

      for (let step = 0; step < chunkBars; step++) {
        const bar = score.bars[barIdx];
        const chord = score.chords[bar.chord];
        const barDur = 4 * secPerBeat;
        const isIntro = bar.section === 'intro';
        const isB = bar.section === 'B';

        // 1. イントロ：FFバトル象徴の駆け上がりオスティナート（生チェロ＋コントラバス＋トロンボーン＋ホルン＋ティンパニ）
        if (isIntro && bar.introRiff) {
          const eighth = secPerBeat * 0.5;
          bar.introRiff.forEach((m, idx) => {
            const t = cursor + idx * eighth;
            const freq = midiToFreq(m);
            const usedCello = this._sfPlay('cello', m, t, eighth * 0.78, idx % 2 === 0 ? 104 : 88);
            const usedBass = this._sfPlay('contrabass', m - 12, t, eighth * 0.80, 102);
            const usedTrom = this._sfPlay('trombone', m - 12, t, eighth * 0.72, 92);
            if (!usedCello) {
              this._playStrings(freq, t, eighth * 0.72, 0.15, {
                bus, pan: -0.22, attack: 0.012, release: 0.07, cutoff: 2400, detunes: [-6, 6], vibrato: false
              });
            }
            if (!usedBass && !usedTrom) {
              this._playBrass(freq * 0.5, t, eighth * 0.68, 0.14, {
                bus, style: 'lowbrass', pan: 0.24, attack: 0.012, release: 0.07, brightness: 1100, detunes: [-3, 3], vibrato: false
              });
            }
            if (idx % 2 === 0) {
              this._playSnare(t, idx === 0 ? 0.16 : 0.11, bus);
            }
          });
          // 1拍目・3拍目にズッシリ響く生ティンパニ（＋チューバ重低音）
          this._sfPlay('tuba', chord.root, cursor, secPerBeat * 1.9, 102);
          if (!this._sfPlay('timpani', chord.root, cursor, 0.55, 118)) {
            this._playTimpani(midiToFreq(chord.root), cursor, 0.36, { bus, duration: 0.42 });
          }
          if (!this._sfPlay('timpani', chord.fifth, cursor + secPerBeat * 2, 0.50, 110)) {
            this._playTimpani(midiToFreq(chord.fifth), cursor + secPerBeat * 2, 0.32, { bus, duration: 0.38 });
          }
        } else {
          // 2. A/Bメロの重厚フルオーケストラ伴奏（生楽器SoundFont優先＋未読込時は内蔵シンセへ自動フォールバック）
          const eighth = secPerBeat * 0.5;

          // 2a. 生チェロの8分音符スピッカート刻み（FFバトルの疾走感の心臓部）
          for (let e = 0; e < 8; e++) {
            const t = cursor + e * eighth;
            const ostMidi = chord.ost[e % chord.ost.length];
            if (!this._sfPlay('cello', ostMidi, t, eighth * 0.68, e % 2 === 0 ? 94 : 76)) {
              this._playStrings(midiToFreq(ostMidi), t, eighth * 0.62, e % 2 === 0 ? 0.095 : 0.07, {
                bus, pan: 0.28, attack: 0.01, release: 0.06, cutoff: 1950, detunes: [-5, 5], vibrato: false
              });
            }
          }

          // 2b. 重低音3層レイヤー（コントラバス1オクターブ下＋チューバ＋トロンボーン和音）
          const usedCb1 = this._sfPlay('contrabass', Math.max(28, chord.root - 12), cursor, secPerBeat * 1.92, 108);
          const usedTuba1 = this._sfPlay('tuba', chord.root, cursor, secPerBeat * 1.92, 98);
          this._sfPlay('trombone', [chord.root + 12, chord.fifth + 12], cursor, secPerBeat * 1.85, isB ? 96 : 86);
          if (!usedCb1 && !usedTuba1) {
            this._playBrass(midiToFreq(chord.root), cursor, secPerBeat * 1.85, 0.16, {
              bus, style: 'lowbrass', pan: 0.34, attack: 0.02, release: 0.14, brightness: 720, detunes: [-3, 3], vibrato: false
            });
          }

          const usedCb2 = this._sfPlay('contrabass', Math.max(28, chord.fifth - 12), cursor + secPerBeat * 2, secPerBeat * 1.92, 100);
          const usedTuba2 = this._sfPlay('tuba', chord.fifth, cursor + secPerBeat * 2, secPerBeat * 1.92, 92);
          this._sfPlay('trombone', [chord.fifth + 12, chord.root + 24], cursor + secPerBeat * 2, secPerBeat * 1.85, isB ? 90 : 80);
          if (!usedCb2 && !usedTuba2) {
            this._playBrass(midiToFreq(chord.fifth), cursor + secPerBeat * 2, secPerBeat * 1.85, 0.13, {
              bus, style: 'lowbrass', pan: 0.34, attack: 0.02, release: 0.14, brightness: 680, detunes: [-3, 3], vibrato: false
            });
          }

          // 2c. 弦楽合奏和音パッド（Bメロでは聖歌隊クワイアも荘厳に重ねて重厚クライマックス！）
          const padNotes = chord.pad.map((m) => m + (isB ? 12 : 0));
          if (!this._sfPlay('strings', padNotes, cursor, barDur * 0.96, isB ? 92 : 80)) {
            chord.pad.forEach((m, idx) => {
              this._playStrings(midiToFreq(m + (isB ? 12 : 0)), cursor, barDur * 0.94, isB ? 0.062 : 0.048, {
                bus, pan: idx % 2 === 0 ? -0.34 : 0.26, attack: 0.06, release: 0.22, cutoff: isB ? 2350 : 1750, detunes: [-7, 7], vibrato: false
              });
            });
          }
          if (isB) {
            // サビBメロ：聖歌隊クワイアが重厚な和音で戦場を包み込む
            this._sfPlay('choir', [chord.pad[0] + 12, chord.pad[2] + 12], cursor, barDur * 0.96, 86);
          }

          // 2d. 戦闘ドラム（生ティンパニ＋マーチングスネアの緊迫ビート）
          if (!this._sfPlay('timpani', chord.root, cursor, 0.52, 114)) {
            this._playTimpani(midiToFreq(chord.root), cursor, 0.32, { bus, duration: 0.38 });
          }
          if (!this._sfPlay('timpani', chord.fifth, cursor + secPerBeat * 2.5, 0.45, 102)) {
            this._playTimpani(midiToFreq(chord.fifth), cursor + secPerBeat * 2.5, 0.26, { bus, duration: 0.34 });
          }
          this._playSnare(cursor + secPerBeat * 1.0, 0.13, bus);
          this._playSnare(cursor + secPerBeat * 1.75, 0.075, bus);
          this._playSnare(cursor + secPerBeat * 3.0, 0.14, bus);
          if (!bar.rollEnd) {
            this._playSnare(cursor + secPerBeat * 3.5, 0.08, bus);
          }

          // 3. 主旋律（トランペット＋フレンチホルン1オクターブ下＋弦楽ユニゾン＋Bメロはフルート参戦！）
          let mCur = cursor;
          for (const note of bar.melody) {
            const ndur = note.beats * secPerBeat;
            const gate = ndur * 0.90;
            const freq = midiToFreq(note.midi);
            const leadVol = note.acc ? 0.19 : 0.155;

            // 主旋律：輝かしい生トランペット
            if (!this._sfPlay('trumpet', note.midi, mCur, gate, note.acc ? 108 : 94)) {
              this._playBrass(freq, mCur, gate, leadVol, {
                bus, style: 'trumpet', pan: 0.10, attack: note.beats <= 0.5 ? 0.015 : 0.022,
                release: note.beats <= 0.5 ? 0.06 : 0.12, brightness: note.acc ? 3300 : 2700, detunes: [-5, 5], breath: false
              });
            }

            // 英雄的フレンチホルン（1オクターブ下で常に重厚な芯を支える）
            if (!this._sfPlay('horn', note.midi - 12, mCur, gate, isB ? 108 : (note.acc ? 102 : 90))) {
              if (note.acc || isB) {
                this._playBrass(freq * 0.5, mCur, gate, isB ? 0.085 : 0.065, {
                  bus, style: 'horn', pan: -0.20, attack: 0.028, release: 0.14, brightness: 1550, detunes: [-4, 4], vibrato: false
                });
              }
            }

            // 弦楽合奏ユニゾン（左配置：歌心と厚み）
            if (!this._sfPlay('strings', note.midi, mCur, gate, isB ? 98 : 84)) {
              this._playStrings(freq, mCur, gate, isB ? 0.105 : 0.075, {
                bus, pan: -0.36, attack: 0.028, release: 0.14, cutoff: 2900, detunes: [-6, 6], vibrato: note.beats >= 1.0
              });
            }

            // サビBメロ：高音フルートがきらめくユニゾンで参戦！
            if (isB) {
              if (!this._sfPlay('flute', note.midi, mCur, gate * 0.96, 86)) {
                this._playFlute(freq, mCur, gate * 0.95, 0.075, { bus, pan: -0.28 });
              }
            }

            mCur += ndur;
          }
        }

        // 4. 小節頭のクラッシュシンバル＆小節末のティンパニ／スネアロール
        if (bar.cymbal) {
          this._playCymbal(cursor, 0.95, 0.15, bus, 0.12);
        }
        if (bar.rollEnd) {
          const rollStart = cursor + secPerBeat * 3.0;
          this._playSnareRoll(rollStart, secPerBeat * 0.95, 0.15, bus);
          if (!this._sfTimpaniRoll(chord.root, rollStart, secPerBeat * 0.95, 114)) {
            this._playTimpaniRoll(midiToFreq(chord.root), rollStart, secPerBeat * 0.95, 0.28, bus);
          }
        }

        cursor += barDur;
        barIdx++;
        if (barIdx >= score.bars.length) {
          barIdx = score.loopFromBar;
        }
      }

      // 次の2小節チャンクをわずかに手前で予約してシームレス継続
      const waitMs = Math.max(100, (cursor - this.ctx.currentTime - 0.22) * 1000);
      this.bgmTimer = setTimeout(() => {
        if (gen !== this.bgmGeneration) return;
        this._scheduleBattleChunk(barIdx, cursor, gen);
      }, waitMs);
    }

    // -----------------------------------------------------------------
    // 重厚オーケストラ勝利ファンファーレ（BPM 118 / ト長調 / 完全4/4拍子ループ）
    // -----------------------------------------------------------------

    playVictory() {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx) return;

      this.stopMusic();
      this.musicPlaying = true;
      this.currentTrack = 'victory';
      const gen = this.bgmGeneration;

      const startPlayback = () => {
        if (this.muted || gen !== this.bgmGeneration) return;
        if (this.symphonic) {
          this.symphonic.setVolume(1.02);
        }
        // 戦闘BGMフェードアウト(0.08s)の直後に冒頭3連符がクッキリ立ち上がるよう 0.10s 先から開始
        const startAt = this.ctx.currentTime + 0.10;
        // 2拍（約1秒）ずつの軽量チャンク予約で冒頭の音欠け・頭切れを完全に防止
        this._scheduleVictoryChunk(0, startAt, gen, null);
      };

      if (this.ctx.state === 'running') {
        startPlayback();
      } else {
        this.ctx.resume().then(startPlayback).catch(() => {
          if (gen === this.bgmGeneration) {
            this.musicPlaying = false;
            this.currentTrack = null;
          }
        });
      }
    }

    /**
     * 勝利ファンファーレを約2拍（約1秒）ずつの軽量チャンクで先読み予約する
     * （全10小節を一括生成するとノード数が数千個になり冒頭1〜2秒が頭切れするため分割実行）
     */
    _scheduleVictoryChunk(startIndex, startTime, gen, prevChord = null) {
      if (this.muted || gen !== this.bgmGeneration || !this.ctx) return;

      const score = ORCHESTRA_VICTORY_SCORE;
      const secPerBeat = 60 / score.bpm; // 約 0.50847 秒（堂々としたミディアムテンポ）
      const bus = this.musicBus;

      // ブラウザ負荷で時刻がわずかに過ぎた場合も必ず現在時刻以降へ安全補正する
      let cursor = Math.max(startTime, this.ctx.currentTime + 0.02);
      let chunkBeats = 0;
      let i = startIndex;

      while (i < score.events.length && chunkBeats < 2.0) {
        const ev = score.events[i];
        const durSec = ev.beats * secPerBeat;
        const gateSec = durSec * (ev.gate || 0.88);
        const chordObj = score.chords[ev.chord];
        const isIntro = i < score.loopFromIndex;

        // 1. 主旋律（生トランペット主導＋生フレンチホルン1オクターブ下＋後半は弦楽合奏＆フルート！）
        if (ev.midi !== null) {
          const freq = midiToFreq(ev.midi);
          const leadVol = ev.accent ? (isIntro ? 0.21 : 0.18) : (isIntro ? 0.17 : 0.15);

          // トランペットセクション
          if (!this._sfPlay('trumpet', ev.midi, cursor, gateSec, ev.accent ? (isIntro ? 114 : 104) : 92)) {
            this._playBrass(freq, cursor, gateSec, leadVol, {
              bus, style: 'trumpet', pan: 0.12, attack: ev.beats < 0.4 ? 0.014 : 0.022,
              release: ev.beats < 0.4 ? 0.05 : 0.15, brightness: ev.accent ? 3500 : 2850
            });
          }

          // フレンチホルン（1オクターブ下で温かく重厚な英雄の芯を支える）
          if (!this._sfPlay('horn', ev.midi - 12, cursor, gateSec, ev.accent ? 108 : 94)) {
            this._playBrass(freq * 0.5, cursor, gateSec, leadVol * 0.42, {
              bus, style: 'horn', pan: -0.18, attack: 0.032, release: 0.18, brightness: 1650, vibrato: false
            });
          }

          // 弦楽合奏ユニゾン（後半tuttiや導入の凱旋部で華やかに歌う）
          if (ev.tutti || (isIntro && ev.beats >= 1.0)) {
            if (!this._sfPlay('strings', ev.midi, cursor, gateSec, ev.tutti ? 98 : 88)) {
              this._playStrings(freq, cursor, gateSec, 0.095, {
                bus, pan: -0.38, attack: 0.055, release: 0.24, cutoff: 2700
              });
            }
          }

          // フルート（メインループの晴れやかな高音に煌めきを添える）
          if (ev.flute) {
            const fluteMidi = ev.tutti && ev.midi <= 76 ? ev.midi + 12 : ev.midi;
            if (!this._sfPlay('flute', fluteMidi, cursor, gateSec * 0.96, ev.tutti ? 92 : 80)) {
              const fluteFreq = ev.tutti && ev.midi <= 76 ? freq * 2 : freq;
              this._playFlute(fluteFreq, cursor, gateSec * 0.96, ev.tutti ? 0.085 : 0.065, { bus, pan: -0.28 });
            }
          }
        }

        // 2. フルオーケストラ和音伴奏（弦楽＋トロンボーン＋チェロ＋コントラバス＆チューバ重低音＋後半クワイア！）
        const isSectionStart = i === 0 || i === score.loopFromIndex;
        const chordChanged = ev.chord !== prevChord || isSectionStart || (ev.accent && ev.beats >= 1.0);
        if (chordChanged && chordObj) {
          prevChord = ev.chord;
          let holdBeats = ev.beats;
          for (let j = i + 1; j < score.events.length; j++) {
            const nxt = score.events[j];
            if (nxt.chord !== ev.chord || (nxt.accent && nxt.beats >= 1.0)) break;
            holdBeats += nxt.beats;
          }
          const chordDur = Math.max(durSec * 0.92, holdBeats * secPerBeat * 0.96);

          // 弦楽合奏和音
          const usedStr = this._sfPlay('strings', chordObj.notes, cursor, chordDur, isIntro ? 94 : 88);
          // トロンボーン中低音和音
          const usedTrom = this._sfPlay('trombone', [chordObj.notes[0], chordObj.notes[2]], cursor, Math.min(chordDur, durSec * 1.45), isIntro ? 98 : 84);
          // チェロ（温かな低中音ルート）
          this._sfPlay('cello', chordObj.root, cursor, chordDur * 0.95, isIntro ? 102 : 94);

          if (!usedStr || !usedTrom) {
            chordObj.notes.forEach((m, idx) => {
              const cf = midiToFreq(m);
              const panPos = idx % 2 === 0 ? -0.32 : 0.30;
              if (!usedStr) {
                this._playStrings(cf, cursor, chordDur, isIntro ? 0.075 : 0.068, {
                  bus, pan: panPos, attack: isIntro ? 0.04 : 0.075, release: 0.28, cutoff: 1950
                });
              }
              if (!usedTrom && (idx === 0 || idx === 2)) {
                this._playBrass(cf, cursor, Math.min(chordDur, durSec * 1.35), isIntro ? 0.072 : 0.056, {
                  bus, style: 'horn', pan: idx === 0 ? -0.14 : 0.22, attack: 0.032, release: 0.20, brightness: 1500, vibrato: false
                });
              }
            });
          }

          // 重低音2層：コントラバス（1オクターブ下）＋チューバ
          const bassLowMidi = Math.max(28, chordObj.root - 12);
          const usedCb = this._sfPlay('contrabass', bassLowMidi, cursor, chordDur * 0.96, isIntro ? 112 : 102);
          const usedTuba = this._sfPlay('tuba', chordObj.root, cursor, chordDur * 0.94, isIntro ? 104 : 94);
          if (!usedCb && !usedTuba) {
            this._playBrass(midiToFreq(chordObj.root), cursor, chordDur * 0.94, isIntro ? 0.16 : 0.13, {
              bus, style: 'lowbrass', pan: 0.34, attack: 0.036, release: 0.24, brightness: 680, vibrato: false
            });
          }

          // 後半クライマックス（Tutti）＆凱旋着地：聖歌隊クワイアが壮大に重なる！
          if (ev.tutti || (isIntro && i >= 6)) {
            this._sfPlay('choir', [chordObj.notes[1], chordObj.notes[3]], cursor, chordDur * 0.95, 86);
          }

          // メインループ中は生オーケストラハープの優雅なアルペジオを添える
          if (!isIntro && !ev.harpGliss) {
            chordObj.notes.forEach((m, idx) => {
              const tH = cursor + idx * 0.065;
              if (!this._sfPlay('harp', m + 12, tH, 0.72, 84)) {
                this._playHarp(midiToFreq(m + 12), tH, 0.62, 0.068, bus, -0.28 + idx * 0.08);
              }
            });
          }
        }

        // 3. 華麗な生ハープグリッサンド（凱旋の瞬間）
        if (ev.harpGliss) {
          if (!this._sfHarpGliss(cursor, ev.harpGliss, 94)) {
            this._playHarpGlissando(cursor, ev.harpGliss, 0.088, bus);
          }
        }

        // 4. オーケストラ打楽器（生ティンパニ・マーチングスネア・シンバル・クレッシェンドロール）
        if (ev.timpani && chordObj) {
          if (!this._sfPlay('timpani', chordObj.root, cursor, 0.70, isIntro ? 120 : 108)) {
            this._playTimpani(midiToFreq(chordObj.root), cursor, isIntro ? 0.38 : 0.30, {
              bus, duration: 0.58, pan: -0.05
            });
          }
        }
        if (ev.cymbal) {
          this._playCymbal(cursor, 1.25, isIntro ? 0.20 : 0.17, bus, 0.10);
        }
        if (ev.snare === 'hit') {
          this._playSnare(cursor, isIntro ? 0.16 : 0.13, bus);
        } else if (ev.snare === 'soft') {
          this._playSnare(cursor, 0.085, bus);
        } else if (ev.snare === 'march') {
          this._playSnare(cursor, 0.12, bus);
          if (ev.beats >= 1.0) {
            this._playSnare(cursor + secPerBeat * 0.75, 0.065, bus);
          }
        }

        // 小節の終端で次の展開へ向けてロール（クレッシェンド連打）
        if (ev.timpaniRoll && chordObj) {
          const rollStart = cursor + durSec * 0.45;
          const rollDur = durSec * 0.52;
          if (!this._sfTimpaniRoll(chordObj.root, rollStart, rollDur, 118)) {
            this._playTimpaniRoll(midiToFreq(chordObj.root), rollStart, rollDur, 0.32, bus);
          }
        }
        if (ev.snareRoll) {
          const rollStart = cursor + durSec * 0.42;
          const rollDur = durSec * 0.55;
          this._playSnareRoll(rollStart, rollDur, 0.16, bus);
        }

        cursor += durSec;
        chunkBeats += ev.beats;
        i += 1;
      }

      // 次のチャンク先頭インデックス（末尾に達したらメインループ先頭へ戻る）
      const wrapped = i >= score.events.length;
      const nextIndex = wrapped ? score.loopFromIndex : i;
      const nextPrevChord = wrapped ? null : prevChord;

      // 次のチャンクを少し手前（約0.26秒前）で予約して途切れなくシームレス継続
      const waitMs = Math.max(80, (cursor - this.ctx.currentTime - 0.26) * 1000);
      this.bgmTimer = setTimeout(() => {
        if (gen !== this.bgmGeneration) return;
        this._scheduleVictoryChunk(nextIndex, cursor, gen, nextPrevChord);
      }, waitMs);
    }

    /**
     * 敗北時の重厚な短調オーケストラ・レクイエム
     */
    playDefeat() {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx) return;

      const startDefeat = () => {
        if (this.muted) return;
        this.stopMusic();
        this.musicPlaying = true;
        this.currentTrack = 'defeat';
        const now = this.ctx.currentTime + 0.06;
        const bus = this.musicBus;
        if (this.symphonic) {
          this.symphonic.setVolume(0.98);
        }

        const chords = [
          { root: 52, notes: [52, 55, 59, 64], t: 0.0,  dur: 0.78 }, // Em
          { root: 50, notes: [50, 53, 57, 62], t: 0.80, dur: 0.78 }, // Dm
          { root: 48, notes: [48, 52, 55, 60], t: 1.60, dur: 0.84 }, // C
          { root: 47, notes: [47, 50, 54, 59], t: 2.46, dur: 1.55 }  // Bm
        ];
        for (const c of chords) {
          const at = now + c.t;
          if (!this._sfPlay('timpani', c.root - 12, at, 0.75, 108)) {
            this._playTimpani(midiToFreq(c.root - 12), at, 0.34, { bus, duration: 0.68, pan: -0.05 });
          }
          const usedCb = this._sfPlay('contrabass', c.root - 24, at, c.dur + 0.25, 102);
          const usedTuba = this._sfPlay('tuba', c.root - 12, at, c.dur + 0.2, 92);
          this._sfPlay('cello', c.root - 12, at, c.dur + 0.25, 96);
          if (!usedCb && !usedTuba) {
            this._playBrass(midiToFreq(c.root - 12), at, c.dur, 0.14, {
              bus, style: 'lowbrass', pan: 0.25, attack: 0.06, release: 0.40, brightness: 740, vibrato: false
            });
          }
          const usedStr = this._sfPlay('strings', c.notes, at, c.dur + 0.3, 92);
          this._sfPlay('choir', [c.notes[1], c.notes[3]], at, c.dur + 0.35, 88);
          this._sfPlay('horn', c.notes[2], at, c.dur + 0.15, 86);
          if (!usedStr) {
            c.notes.forEach((m, idx) => {
              this._playStrings(midiToFreq(m), at, c.dur, 0.095, {
                bus, pan: idx % 2 === 0 ? -0.3 : 0.3, attack: 0.08, release: 0.50, cutoff: 1450
              });
            });
          }
        }
      };

      if (this.ctx.state === 'running') {
        startDefeat();
      } else {
        this.ctx.resume().then(startDefeat).catch(() => {});
      }
    }

    /**
     * 敗北時の採用コスト+1加算演出（希望を灯す上昇ハープ＆温かな金管・弦和音）
     * sfxBus で鳴らすため敗北BGMを止めずに自然な余韻で重ねられます
     */
    playCostUp(delaySec = 0.45) {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx) return;

      const trigger = () => {
        if (this.muted) return;
        const t0 = this.ctx.currentTime + Math.max(0.02, delaySec);
        const bus = this.sfxBus;

        // 煌めく上昇ハープアルペジオ（D5 → F#5 → A5 → D6）
        const notes = [74, 78, 81, 86];
        notes.forEach((midi, idx) => {
          const at = t0 + idx * 0.065;
          if (!this._sfPlay('harp', midi, at, 1.0, 96)) {
            this._playHarp(midiToFreq(midi), at, 0.95, 0.16, bus, -0.22 + idx * 0.14);
          }
        });

        // 頂点で温かなストリングス＆ブラス和音が響く
        const chordAt = t0 + 0.20;
        if (!this._sfPlay('strings', [62, 66, 69, 74], chordAt, 0.95, 88)) {
          [62, 66, 69, 74].forEach((midi, idx) => {
            this._playStrings(midiToFreq(midi), chordAt, 0.85, 0.085, {
              bus, pan: idx % 2 === 0 ? -0.24 : 0.24, attack: 0.04, release: 0.45, cutoff: 2200
            });
          });
        }
        if (!this._sfPlay('horn', 74, chordAt, 0.65, 96)) {
          this._playBrass(midiToFreq(74), chordAt, 0.55, 0.11, {
            bus, style: 'horn', pan: 0, attack: 0.03, release: 0.35, brightness: 1650
          });
        }
      };

      if (this.ctx.state === 'running') {
        trigger();
      } else {
        this.ctx.resume().then(trigger).catch(() => {});
      }
    }
  }

  TOG.SoundManager = SoundManager;
})(window);
