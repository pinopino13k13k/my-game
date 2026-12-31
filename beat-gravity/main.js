/* =====================================================================
 * main.js — ビート・グラビティ・シフト ゲーム本体
 * 128BPMのビート同期、上下無限空間の重力反転、多層足場の自動生成を行います。
 * ===================================================================== */
(() => {
  'use strict';

  // ===== 定数（ゲームのバランス設定） =====
  const VOID_LIMIT = 360;    // 上下のミスになる境界ライン（Y座標）
  const WARN_LIMIT = 230;    // 警告が出始めるY座標
  const STAGE_LENGTH = 2600; // ステージが切り替わる距離（X座標の間隔）
  const BEST_STORAGE_KEY = 'beat_gravity_accel_best_v3';
  const SPEED_STORAGE_KEY = 'beat_gravity_speed_level_v1';
  const BGM_STORAGE_KEY = 'beat_gravity_bgm_genre_v1';

  // 連続して切れ目なく切り替わる3種類のステージ定義
  const STAGE_TYPES = [
    {
      id: 'gravity',
      name: '重力反転ゾーン',
      short: '⇅ 重力反転',
      sub: 'タップで重力を上下反転！',
      accent: '#8b5cf6',
      gridRgb: '139, 92, 246',
      bgTop: '#070514',
      bgMid: '#0c0824'
    },
    {
      id: 'jump_down',
      name: '下重力・2段ジャンプ',
      short: '⬇ 2段ジャンプ',
      sub: '重力を下に固定！タップで2段ジャンプ',
      accent: '#10b981',
      gridRgb: '16, 185, 129',
      bgTop: '#041218',
      bgMid: '#082628'
    },
    {
      id: 'jump_up',
      name: '上重力・逆さ2段ジャンプ',
      short: '⬆ 逆さ2段ジャンプ',
      sub: '重力を上に固定！天井で2段ジャンプ',
      accent: '#f59e0b',
      gridRgb: '245, 158, 11',
      bgTop: '#160912',
      bgMid: '#26101f'
    }
  ];

  // 5段階のスピード設定（1: 初心者 〜 5: 鬼モード）
  // 走る速さに合わせて重力・反転初速・BPMも気持ちよく連動させます
  const SPEED_LEVELS = [
    { level: 1, name: '初心者',       cls: 'lv1', bpm: 128, baseVx: 230, maxAddVx: 110, gravity: 740,  maxVy: 400, flipVy: 90  },
    { level: 2, name: 'ふつう',       cls: 'lv2', bpm: 138, baseVx: 276, maxAddVx: 125, gravity: 890,  maxVy: 460, flipVy: 108 },
    { level: 3, name: 'むずかしい',   cls: 'lv3', bpm: 150, baseVx: 326, maxAddVx: 140, gravity: 1060, maxVy: 520, flipVy: 126 },
    { level: 4, name: 'エキスパート', cls: 'lv4', bpm: 164, baseVx: 386, maxAddVx: 155, gravity: 1260, maxVy: 590, flipVy: 148 },
    { level: 5, name: '鬼モード',     cls: 'lv5', bpm: 180, baseVx: 460, maxAddVx: 180, gravity: 1520, maxVy: 680, flipVy: 175 }
  ];

  // 2種類のジェム設定（見た目・サイズ。点数の計算は score.js の ScoreManager が担当）
  const GEM_TYPES = {
    normal: { r: 8,  color: '#38bdf8', shape: 'diamond' }, // 通常ジェム：シアンひし形
    rare:   { r: 11, color: '#fbbf24', shape: 'star'    }  // レアジェム：ゴールド星型（後半加速ボーナス）
  };

  // スコア管理インスタンス（後半加速型ロジック）
  const scoreManager = new window.ScoreManager();

  // 数値が最小〜最大の範囲に収まるようにする便利関数
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  // ===== 画面のパーツ（HTML要素）を取得 =====
  const stageWrap = document.getElementById('stageWrap');
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const beatLamp = document.getElementById('beatLamp');
  const bpmBadge = document.getElementById('bpmBadge');
  const scoreValEl = document.getElementById('scoreVal');
  const multValEl = document.getElementById('multVal');
  const bestValEl = document.getElementById('bestVal');
  const bgmBtn = document.getElementById('bgmBtn');
  const speedBtn = document.getElementById('speedBtn');
  const soundBtn = document.getElementById('soundBtn');
  const retryBtn = document.getElementById('retryBtn');
  const bgmChips = document.querySelectorAll('.bgm-chip');
  const speedChips = document.querySelectorAll('.speed-chip');

  const titleOverlay = document.getElementById('titleOverlay');
  const gameoverOverlay = document.getElementById('gameoverOverlay');
  const gameoverTag = document.getElementById('gameoverTag');
  const startBtn = document.getElementById('startBtn');
  const gameoverRetryBtn = document.getElementById('gameoverRetryBtn');
  const newRecordBadge = document.getElementById('newRecordBadge');
  const resScoreEl = document.getElementById('resScore');
  const resDistEl = document.getElementById('resDist');
  const resGemsEl = document.getElementById('resGems');
  const resBestEl = document.getElementById('resBest');

  // ===== ゲームの状態 =====
  const state = {
    // ゲームの状態
    mode: 'title', // 'title'（デモ背景付き） | 'play'（プレイ中） | 'gameover'
    viewW: 960,
    viewH: 520,
    dpr: 1,

    // スコア関連（ジェム回収の累積ポイント）
    score: 0,
    best: loadBestScore(),
    gemsCollected: 0,
    isNewRecord: false,

    // スピード設定（0: 初心者 〜 4: 鬼モード）
    speedIdx: loadSpeedLevel(),

    // ビート同期関連
    beatTimer: 0,
    beatPulse: 0,
    beatCount: 0,

    // プレイヤーとカメラ
    player: null,
    camX: 0,
    camY: 0,
    shake: 0,

    // ステージ内のオブジェクト
    platforms: [],
    gems: [],
    spikes: [], // 足場トゲ＆空中トゲのリスト
    gates: [],  // ステージ切替ネオンゲート
    rings: [],  // 2段ジャンプ時の光リング演出
    trail: [],
    particles: [],
    popups: [], // 「+15」「BEAT!」などの浮き上がる文字
    nextSpawnX: 0,
    nextGateStageNum: 2,
    lastJumpY: 110,
    currentStageNum: 1,
    currentStageType: STAGE_TYPES[0],
    stageBanner: { title: '', sub: '', color: '#8b5cf6', timer: 0, maxTimer: 2.4 },
    elapsedTime: 0 // 空中トゲの回転アニメーション用タイマー
  };

  // X座標から対応するステージ番号（1, 2, 3...）と種類を求める
  function getStageTypeByNum(stageNum) {
    return STAGE_TYPES[(stageNum - 1) % STAGE_TYPES.length];
  }

  function getStageNumAtX(x) {
    return Math.max(1, Math.floor(Math.max(0, x) / STAGE_LENGTH) + 1);
  }

  // 保存してある自己ベストを読み込む
  function loadBestScore() {
    try {
      const saved = Number(localStorage.getItem(BEST_STORAGE_KEY));
      return Number.isFinite(saved) && saved > 0 ? saved : 0;
    } catch (e) {
      return 0;
    }
  }

  // 自己ベストをブラウザに保存する
  function saveBestScore(value) {
    try {
      localStorage.setItem(BEST_STORAGE_KEY, String(Math.floor(value)));
    } catch (e) {}
  }

  // 保存してあるスピード設定（0〜4）を読み込む
  function loadSpeedLevel() {
    try {
      const saved = Number(localStorage.getItem(SPEED_STORAGE_KEY));
      if (Number.isInteger(saved) && saved >= 0 && saved < SPEED_LEVELS.length) {
        return saved;
      }
    } catch (e) {}
    return 0; // デフォルトは 1: 初心者
  }

  function saveSpeedLevel(idx) {
    try {
      localStorage.setItem(SPEED_STORAGE_KEY, String(idx));
    } catch (e) {}
  }

  // 現在選ばれているスピード設定を取得する
  function getSpeedSpec() {
    return SPEED_LEVELS[state.speedIdx] || SPEED_LEVELS[0];
  }

  // スピードの見た目（ボタン・BPM表示・タイトル選択チップ）を同期する
  function updateSpeedUI() {
    const spec = getSpeedSpec();
    speedBtn.textContent = spec.level === 5
      ? `🔥 ${spec.level}: ${spec.name}`
      : `⚡ ${spec.level}: ${spec.name}`;
    speedBtn.className = `hud-btn speed-btn ${spec.cls}`;
    bpmBadge.textContent = `${spec.bpm} BPM`;

    speedChips.forEach((chip) => {
      chip.classList.toggle('active', Number(chip.dataset.speed) === state.speedIdx);
    });
  }

  // スピードを特定のレベル（0〜4）に変更する
  function setSpeedLevel(idx) {
    const clamped = clamp(idx, 0, SPEED_LEVELS.length - 1);
    state.speedIdx = clamped;
    saveSpeedLevel(clamped);
    updateSpeedUI();

    // プレイ中に切り替えたときは、プレイヤーの頭上に新しいレベル名を表示
    if (state.mode === 'play' && state.player) {
      const spec = getSpeedSpec();
      spawnPopup(
        state.player.x,
        state.player.y - 28,
        `SPEED ${spec.level}: ${spec.name}`,
        spec.level === 5 ? '#fb7185' : '#38bdf8'
      );
    }
  }

  // ボタンを押すたびに 1 → 2 → 3 → 4 → 5 → 1 と切り替える
  function cycleSpeedLevel() {
    setSpeedLevel((state.speedIdx + 1) % SPEED_LEVELS.length);
  }

  // 保存してあるBGMジャンルを読み込む
  function loadBgmGenre() {
    try {
      const saved = localStorage.getItem(BGM_STORAGE_KEY);
      if (saved) return saved;
    } catch (e) {}
    return 'rock';
  }

  function saveBgmGenre(genreId) {
    try {
      localStorage.setItem(BGM_STORAGE_KEY, genreId);
    } catch (e) {}
  }

  // BGMジャンルのボタンとタイトル選択チップの見た目を同期する
  function updateBgmUI() {
    const genre = window.BeatAudio.getGenre();
    bgmBtn.textContent = genre.short;
    bgmBtn.className = `hud-btn bgm-btn ${genre.id}`;

    bgmChips.forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.bgm === genre.id);
    });
  }

  // BGMジャンルを指定ID（'rock' | 'edm'）に切り替える
  function setBgmGenre(genreId) {
    const genre = window.BeatAudio.setGenre(genreId);
    saveBgmGenre(genre.id);
    updateBgmUI();

    // プレイ中に切り替えたときは、プレイヤーの頭上に新しいBGM名を表示
    if (state.mode === 'play' && state.player) {
      const popColor = genre.id === 'edm' ? '#22d3ee' : (genre.id === 'chiptune' ? '#4ade80' : '#f87171');
      spawnPopup(
        state.player.x,
        state.player.y - 28,
        `BGM: ${genre.name}`,
        popColor
      );
    }
  }

  function cycleBgmGenre() {
    const next = window.BeatAudio.cycleGenre();
    saveBgmGenre(next.id);
    updateBgmUI();

    if (state.mode === 'play' && state.player) {
      const popColor = next.id === 'edm' ? '#22d3ee' : (next.id === 'chiptune' ? '#4ade80' : '#f87171');
      spawnPopup(
        state.player.x,
        state.player.y - 28,
        `BGM: ${next.name}`,
        popColor
      );
    }
  }

  // Canvasのサイズを画面枠に合わせてくっきり（高解像度対応）調整する
  function resizeCanvas() {
    // 強制90度回転中も正しい横幅・高さになるよう、CSS変形前の clientWidth/clientHeight を使う
    const rawW = stageWrap.clientWidth || stageWrap.getBoundingClientRect().width;
    const rawH = stageWrap.clientHeight || stageWrap.getBoundingClientRect().height;
    const w = Math.max(240, Math.round(rawW));
    const h = Math.max(180, Math.round(rawH));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    state.viewW = w;
    state.viewH = h;
    state.dpr = dpr;

    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
  }

  // ===== ステージ初期化と無限生成 =====
  function resetWorld() {
    scoreManager.reset();
    state.score = 0;
    state.gemsCollected = 0;
    state.isNewRecord = false;
    state.shake = 0;

    // プレイヤー初期位置（gDir: 1が下向き重力、-1が上向き重力）
    state.player = {
      x: 100,
      y: 0,
      vx: getSpeedSpec().baseVx,
      vy: 0,
      gDir: 1,
      r: 11,
      grounded: false,
      jumpsUsed: 0,
      coyoteTimer: 0
    };

    state.camX = 0;
    state.camY = 0;
    state.platforms = [];
    state.gems = [];
    state.spikes = [];
    state.gates = [];
    state.rings = [];
    state.trail = [];
    state.particles = [];
    state.popups = [];
    state.currentStageNum = 1;
    state.currentStageType = STAGE_TYPES[0];
    state.nextGateStageNum = 2;
    state.lastJumpY = 105;
    state.stageBanner = { title: '', sub: '', color: STAGE_TYPES[0].accent, timer: 0, maxTimer: 2.4 };

    // スタート直後の安全な上下足場
    state.platforms.push({ x: -80, y: 74, w: 360, h: 14, tier: 'mid' });
    state.platforms.push({ x: -80, y: -88, w: 360, h: 14, tier: 'mid' });
    state.nextSpawnX = 280;

    generateAhead(1600);
    updateScoreHUD();
  }

  // ステージ切替時の画面内バナーを表示する
  function showStageBanner(stageNum, stageType) {
    state.stageBanner = {
      title: `STAGE ${stageNum}  ${stageType.short}`,
      sub: stageType.sub,
      color: stageType.accent,
      timer: 2.4,
      maxTimer: 2.4
    };
  }

  // 右方向へ足場・ジェム・トゲ・ステージ切替ゲートを切れ目なく生成する
  function generateAhead(limitX) {
    while (state.nextSpawnX < limitX) {
      // 次のステージ境界に達したら、切り替えゲートと安全な着地ロング足場を敷く
      const nextBoundaryX = (state.nextGateStageNum - 1) * STAGE_LENGTH;
      if (state.nextSpawnX >= nextBoundaryX - 90) {
        const nextNum = state.nextGateStageNum;
        const nextType = getStageTypeByNum(nextNum);
        const gateX = Math.max(nextBoundaryX, state.nextSpawnX + 40);

        state.gates.push({
          x: gateX,
          stageNum: nextNum,
          type: nextType,
          passed: false
        });

        // 切替直後に安全に着地できるロング足場（トゲなし）
        const safeStart = gateX - 80;
        const safeW = 360;
        if (nextType.id === 'jump_down') {
          state.platforms.push({ x: safeStart, y: 110, w: safeW, h: 14, tier: 'low' });
          state.lastJumpY = 110;
          // 誘導用の通常ジェム列
          for (let i = 0; i < 3; i++) {
            state.gems.push({
              type: 'normal', x: gateX + 50 + i * 52, y: 76,
              r: GEM_TYPES.normal.r,
              color: GEM_TYPES.normal.color, shape: GEM_TYPES.normal.shape,
              phase: i, taken: false
            });
          }
        } else if (nextType.id === 'jump_up') {
          state.platforms.push({ x: safeStart, y: -120, w: safeW, h: 14, tier: 'high' });
          state.lastJumpY = -120;
          // 逆さ天井へ誘導する通常ジェム列
          for (let i = 0; i < 3; i++) {
            state.gems.push({
              type: 'normal', x: gateX + 50 + i * 52, y: -76,
              r: GEM_TYPES.normal.r,
              color: GEM_TYPES.normal.color, shape: GEM_TYPES.normal.shape,
              phase: i, taken: false
            });
          }
        } else {
          // 重力反転ステージへ戻る安全上下足場
          state.platforms.push({ x: safeStart, y: 86, w: safeW, h: 14, tier: 'mid' });
          state.platforms.push({ x: safeStart, y: -100, w: safeW, h: 14, tier: 'mid' });
        }

        state.nextSpawnX = safeStart + safeW;
        state.nextGateStageNum++;
        continue;
      }

      // 現在の生成位置がどのステージか判定して、専用コースを生成する
      const stageNum = getStageNumAtX(state.nextSpawnX);
      const stageType = getStageTypeByNum(stageNum);

      if (stageType.id === 'gravity') {
        generateGravityChunk();
      } else if (stageType.id === 'jump_down') {
        generateJumpChunk(1);
      } else {
        generateJumpChunk(-1);
      }
    }
  }

  // ===== ステージ種別1：重力反転ゾーンのチャンク生成 =====
  function generateGravityChunk() {
    const w = 135 + Math.random() * 115;
    const gap = 52 + Math.random() * 68;
    const x = state.nextSpawnX + gap;

    // 下層（シアン）：広めで着地しやすい安全ルート
    const lowPlat = {
      x,
      y: 120 + Math.random() * 30,
      w,
      h: 12,
      tier: 'low'
    };
    state.platforms.push(lowPlat);

    // 中層（パープル）：基本のルート
    let midPlat = null;
    if (Math.random() > 0.22) {
      midPlat = {
        x: x + 14,
        y: -18 + (Math.random() - 0.5) * 44,
        w: w * 0.85,
        h: 12,
        tier: 'mid'
      };
      state.platforms.push(midPlat);
    }

    // 上層（ゴールド）：狭めだが高得点のゴールドジェムがある挑戦ルート
    const highY = -145 - Math.random() * 40;
    const highPlat = {
      x: x + 12,
      y: highY,
      w: w * 0.72,
      h: 12,
      tier: 'high'
    };
    state.platforms.push(highPlat);

    // ===== 2種類のジェム（通常・レア）を配置 =====
    const chunkGems = [];
    const addGem = (type, gx, gy) => {
      const spec = GEM_TYPES[type] || GEM_TYPES.normal;
      const gem = {
        type,
        x: gx,
        y: gy,
        r: spec.r,
        color: spec.color,
        shape: spec.shape,
        phase: Math.random() * Math.PI * 2,
        taken: false
      };
      state.gems.push(gem);
      chunkGems.push(gem);
    };

    // 1. レアジェム（基本50pt・後半加速ボーナス）：上層ルートのご褒美
    if (Math.random() < 0.72) {
      addGem('rare', x + w * 0.46, highY - 28);
    }

    // 2. 通常ジェム（基本10pt）：下層〜中層に安定して配置
    if (Math.random() > 0.15) {
      const lowOrMidY = Math.random() < 0.55
        ? lowPlat.y - 26
        : 24 + (Math.random() - 0.5) * 26;
      addGem('normal', x + w * (0.3 + Math.random() * 0.4), lowOrMidY);
    }

    // 3. 中層〜上層の間に追加の通常ジェム（約45%）
    if (Math.random() < 0.45) {
      const emY = midPlat
        ? (Math.random() < 0.5 ? midPlat.y - 28 : midPlat.y + midPlat.h + 28)
        : -55 + (Math.random() - 0.5) * 30;
      addGem('normal', x + w * (0.25 + Math.random() * 0.5), emY);
    }

    // ジェムの近くかどうかを調べる補助関数（トゲと重ならないようにする）
    const isNearAnyGem = (tx, ty, minDist) =>
      chunkGems.some((g) => Math.hypot(tx - g.x, ty - g.y) < minDist);

    // ===== 障害物（トゲ）の生成 =====
    // スタート直後（x <= 560）は慣れる時間としてトゲを出さない
    if (x > 560) {
      // 進むほど少しずつトゲが出やすくなる（最大 65%）
      const difficulty = clamp((x - 560) / 4500, 0, 1);
      const surfaceChance = 0.32 + difficulty * 0.33;

      // 1. 足場トゲ（プラットフォームの上面または下面に生える三角トゲ）
      if (Math.random() < surfaceChance) {
        // 下層・中層・上層の中からトゲを置く足場を1つ選ぶ
        const candidates = [lowPlat, highPlat];
        if (midPlat) candidates.push(midPlat);
        const targetPlat = candidates[Math.floor(Math.random() * candidates.length)];

        // 端ギリギリを避けて中央付近に置く
        if (targetPlat.w >= 110) {
          const spikeW = 24;
          const spikeH = 22;
          const count = targetPlat.w > 190 && Math.random() < 0.35 + difficulty * 0.25 ? 2 : 1;
          const totalW = spikeW * count;
          const minStart = targetPlat.x + 28;
          const maxStart = targetPlat.x + targetPlat.w - 28 - totalW;
          const startX = minStart + Math.random() * Math.max(0, maxStart - minStart);

          // 上向き（dir: -1）か下向き（dir: 1）かを決める
          let dir;
          if (targetPlat.tier === 'low') {
            dir = Math.random() < 0.7 ? -1 : 1;
          } else if (targetPlat.tier === 'high') {
            dir = Math.random() < 0.7 ? 1 : -1;
          } else {
            dir = Math.random() < 0.5 ? -1 : 1;
          }

          const baseY = dir === -1 ? targetPlat.y : targetPlat.y + targetPlat.h;
          for (let i = 0; i < count; i++) {
            const sx = startX + i * spikeW;
            const tipY = baseY + dir * (spikeH * 0.5);
            if (!isNearAnyGem(sx + spikeW / 2, tipY, 36)) {
              state.spikes.push({
                kind: 'surface',
                x: sx,
                y: baseY,
                w: spikeW,
                h: spikeH,
                dir
              });
            }
          }
        }
      }

      // 2. 空中トゲ（少し進んだ x > 1100 以降に登場する回転する赤いトゲ結晶）
      const orbChance = 0.16 + difficulty * 0.22;
      if (x > 1100 && Math.random() < orbChance) {
        const orbX = x + w * (0.25 + Math.random() * 0.5);
        const orbY = (Math.random() < 0.5 ? -80 : 62) + (Math.random() - 0.5) * 26;
        if (!isNearAnyGem(orbX, orbY, 44)) {
          state.spikes.push({
            kind: 'orb',
            x: orbX,
            y: orbY,
            r: 13,
            phase: Math.random() * Math.PI * 2
          });
        }
      }
    }

    state.nextSpawnX = x + w;
  }

  // ===== ステージ種別2・3：重力固定・2段ジャンプコースのチャンク生成 =====
  // gDir = 1: 下重力（床を走って上へ2段ジャンプ） / gDir = -1: 上重力（天井を走って下へ2段ジャンプ）
  function generateJumpChunk(gDir) {
    const isDown = gDir > 0;
    const gap = 58 + Math.random() * 68;
    const w = 155 + Math.random() * 135;
    const x = state.nextSpawnX + gap;

    // 前の足場から2段ジャンプで必ず届く高低差に抑える
    const dy = (Math.random() - 0.5) * 110;
    const minY = isDown ? 15 : -165;
    const maxY = isDown ? 155 : -15;
    const mainY = clamp(state.lastJumpY + dy, minY, maxY);
    state.lastJumpY = mainY;

    const mainPlat = {
      x,
      y: mainY,
      w,
      h: 14,
      tier: isDown ? 'low' : 'high'
    };
    state.platforms.push(mainPlat);

    // ジャンプ方向（下重力なら上=-1、上重力なら下=+1）
    const jumpDir = isDown ? -1 : 1;
    const surfaceY = isDown ? mainY : mainY + mainPlat.h;

    const chunkGems = [];
    const addGem = (type, gx, gy) => {
      const spec = GEM_TYPES[type] || GEM_TYPES.normal;
      const gem = {
        type,
        x: gx,
        y: gy,
        r: spec.r,
        color: spec.color,
        shape: spec.shape,
        phase: Math.random() * Math.PI * 2,
        taken: false
      };
      state.gems.push(gem);
      chunkGems.push(gem);
    };

    // 1. メイン足場上（または下）の通常ジェム
    if (Math.random() > 0.18) {
      addGem('normal', x + w * 0.32, surfaceY + jumpDir * 28);
    }

    // 2. ギャップをジャンプで飛び越える途中の通常ジェム
    if (Math.random() < 0.55) {
      addGem('normal', x - gap * 0.5, surfaceY + jumpDir * 52);
    }

    // 3. 約45%で2段ジャンプ専用の高台ボーナス足場＋レアジェム！
    if (Math.random() < 0.45) {
      const bonusW = Math.max(90, w * 0.56);
      const bonusX = x + (w - bonusW) * 0.5;
      const bonusY = clamp(mainY + jumpDir * 96, -185, 175);
      state.platforms.push({
        x: bonusX,
        y: bonusY,
        w: bonusW,
        h: 12,
        tier: 'mid'
      });
      const bonusSurfaceY = isDown ? bonusY : bonusY + 12;
      addGem('rare', bonusX + bonusW * 0.5, bonusSurfaceY + jumpDir * 28);
    } else if (Math.random() < 0.32) {
      // 高台がないときも、2段ジャンプで届く空中にレアジェムを浮かべる
      addGem('rare', x + w * 0.55, surfaceY + jumpDir * 92);
    }

    const isNearAnyGem = (tx, ty, minDist) =>
      chunkGems.some((g) => Math.hypot(tx - g.x, ty - g.y) < minDist);

    // 4. ジャンプで飛び越える足場トゲ（進行面のみに生える）
    const difficulty = clamp(x / 5000, 0, 1);
    if (w >= 145 && Math.random() < 0.36 + difficulty * 0.28) {
      const spikeW = 24;
      const spikeH = 22;
      const count = w > 225 && Math.random() < 0.35 ? 2 : 1;
      const startX = x + w * 0.5 - (spikeW * count) * 0.5;
      for (let i = 0; i < count; i++) {
        const sx = startX + i * spikeW;
        const tipY = surfaceY + jumpDir * (spikeH * 0.5);
        if (!isNearAnyGem(sx + spikeW * 0.5, tipY, 34)) {
          state.spikes.push({
            kind: 'surface',
            x: sx,
            y: surfaceY,
            w: spikeW,
            h: spikeH,
            dir: jumpDir
          });
        }
      }
    }

    // 5. たまに空中トゲも浮かべて2段ジャンプのタイミングに変化をつける
    if (Math.random() < 0.16 + difficulty * 0.16) {
      const orbX = x + w * (0.28 + Math.random() * 0.44);
      const orbY = surfaceY + jumpDir * (68 + Math.random() * 34);
      if (!isNearAnyGem(orbX, orbY, 44)) {
        state.spikes.push({
          kind: 'orb',
          x: orbX,
          y: orbY,
          r: 13,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    state.nextSpawnX = x + w;
  }

  // ===== 演出用パーツ（パーティクルとポップアップ文字） =====
  function spawnParticles(x, y, color, count = 12, speed = 150) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.8) * speed;
      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        size: 2 + Math.random() * 3,
        color
      });
    }
  }

  function spawnPopup(x, y, text, color) {
    state.popups.push({
      x,
      y,
      text,
      color,
      life: 0.75,
      maxLife: 0.75
    });
  }

  // ===== ゲームの進行操作 =====
  // 対応ブラウザ（Android等）では横画面ロックも試みる（iOS Safariでは自動で無視）
  function tryLockLandscape() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } catch (e) {}
  }

  function startGame() {
    window.BeatAudio.unlock();
    window.BeatAudio.resetBgm();
    tryLockLandscape();
    state.mode = 'play';
    titleOverlay.classList.add('hidden');
    gameoverOverlay.classList.add('hidden');
    resetWorld();
    showStageBanner(1, STAGE_TYPES[0]);
    // 開始直後に1小節目の1拍目（クラッシュシンバル）から即スタートさせる
    state.beatCount = -1;
    state.beatTimer = 60 / getSpeedSpec().bpm;
  }

  function triggerGameOver(reason = 'void') {
    if (state.mode !== 'play') return;
    state.mode = 'gameover';
    state.shake = 14;
    window.BeatAudio.stopBgm();
    window.BeatAudio.playMiss();
    spawnParticles(state.player.x, state.player.y, '#f43f5e', 24, 220);

    // ミスした理由をタグに表示する
    gameoverTag.textContent = reason === 'spike' ? 'SPIKE HIT!' : 'OUT OF BOUNDS';

    // 自己ベスト更新チェック（プレイ中に更新していた場合も確実に保存する）
    if (state.isNewRecord || Math.floor(state.score) > Math.floor(state.best)) {
      state.best = Math.max(Math.floor(state.best), Math.floor(state.score));
      state.isNewRecord = true;
      saveBestScore(state.best);
    }

    updateScoreHUD();
    resScoreEl.textContent = `${scoreManager.getTotalScore()} pt`;
    resDistEl.textContent = `${Math.floor(scoreManager.distance)}m (×${scoreManager.getCurrentMultiplier().toFixed(1)})`;
    resGemsEl.textContent = String(scoreManager.getTotalGems());
    resBestEl.textContent = `${Math.floor(state.best)} pt`;
    newRecordBadge.classList.toggle('hidden', !state.isNewRecord);
    gameoverOverlay.classList.remove('hidden');
  }

  // 重力を上下反転させる
  function flipGravity() {
    const p = state.player;
    const spec = getSpeedSpec();
    const beatSec = 60 / spec.bpm;

    p.gDir *= -1;
    // 反転した瞬間に少し初速を与えて、キビキビ動く手触りにする
    p.vy = p.gDir * spec.flipVy;

    // 1拍のタイミングに近いかどうか判定（ビート同期演出）
    const distToBeat = Math.min(state.beatTimer, beatSec - state.beatTimer);
    const isBeatSync = state.mode === 'play' && distToBeat < 0.085;

    if (isBeatSync) {
      spawnPopup(p.x, p.y - 20, 'BEAT!', '#fbbf24');
      spawnParticles(p.x, p.y, '#fbbf24', 14, 170);
    } else {
      const col = p.gDir > 0 ? '#8b5cf6' : '#fbbf24';
      spawnParticles(p.x, p.y, col, 10, 125);
    }

    if (state.mode === 'play') {
      window.BeatAudio.playFlip(p.gDir, isBeatSync);
    }
  }

  // 重力固定ステージでの2段ジャンプ（最大2回まで、着地で回数リセット）
  function performJump() {
    const p = state.player;
    const spec = getSpeedSpec();
    const beatSec = 60 / spec.bpm;

    // すでに2段ジャンプを使い切っていたら空振り
    if (p.jumpsUsed >= 2) return;

    // コヨテタイム（足場から離れた直後）なら1段目、それ以外は段数を進める
    if (p.grounded || p.coyoteTimer > 0) {
      p.jumpsUsed = 1;
    } else {
      p.jumpsUsed++;
    }
    p.grounded = false;
    p.coyoteTimer = 0;

    // どのスピード設定でも常に同じ高さだけ気持ちよく跳べる物理計算
    const baseJumpSpeed = Math.sqrt(2 * spec.gravity * 102);
    const jumpPower = p.jumpsUsed === 2 ? baseJumpSpeed * 0.94 : baseJumpSpeed;
    // 重力と反対方向へジャンプ！
    p.vy = -p.gDir * jumpPower;

    const distToBeat = Math.min(state.beatTimer, beatSec - state.beatTimer);
    const isBeatSync = state.mode === 'play' && distToBeat < 0.085;
    const fxCol = p.jumpsUsed === 2 ? '#38bdf8' : state.currentStageType.accent;

    if (p.jumpsUsed === 2) {
      // 2段目ジャンプ時は足元から光の波紋リングを広げる
      state.rings.push({
        x: p.x,
        y: p.y + p.gDir * p.r,
        r: 8,
        maxR: 38,
        life: 0.32,
        maxLife: 0.32,
        color: '#38bdf8'
      });
    }

    if (isBeatSync) {
      spawnPopup(p.x, p.y - p.gDir * 22, 'BEAT!', '#fbbf24');
      spawnParticles(p.x, p.y, '#fbbf24', 14, 170);
    } else {
      spawnParticles(p.x, p.y + p.gDir * p.r, fxCol, p.jumpsUsed === 2 ? 12 : 8, 130);
    }

    if (state.mode === 'play') {
      window.BeatAudio.playJump(p.jumpsUsed, p.gDir, isBeatSync);
    }
  }

  function updateScoreHUD() {
    scoreValEl.textContent = `${scoreManager.getTotalScore()} pt`;
    multValEl.textContent = `×${scoreManager.getCurrentMultiplier().toFixed(1)}`;
    bestValEl.textContent = `${Math.floor(state.best)} pt`;
  }

  function updateSoundButtonUI() {
    const on = window.BeatAudio.enabled;
    soundBtn.textContent = on ? '♪ サウンド ON' : '♪ サウンド OFF';
    soundBtn.classList.toggle('sound-on', on);
  }

  // ===== 毎フレームの更新処理（物理・ビート・当たり判定） =====
  function update(dt) {
    state.elapsedTime += dt;
    const spec = getSpeedSpec();
    const beatSec = 60 / spec.bpm;

    // 選んだスピードのBPMに合わせてビート計算（タイトル画面でも常にリズムを刻む）
    state.beatTimer += dt;
    if (state.beatTimer >= beatSec) {
      state.beatTimer %= beatSec;
      state.beatPulse = 1.0;
      state.beatCount++;

      // 上部のランプを一瞬光らせる
      beatLamp.classList.add('pulse');
      setTimeout(() => beatLamp.classList.remove('pulse'), 90);

      if (state.mode === 'play') {
        window.BeatAudio.playBeat(state.beatCount, beatSec);
      }
    }
    state.beatPulse = Math.max(0, state.beatPulse - dt * 3.8);

    // 画面揺れ・パーティクル・文字の更新
    if (state.shake > 0) {
      state.shake = Math.max(0, state.shake - dt * 34);
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }

    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        state.popups.splice(i, 1);
        continue;
      }
      pop.y -= 36 * dt;
    }

    for (let i = state.rings.length - 1; i >= 0; i--) {
      const ring = state.rings[i];
      ring.life -= dt;
      if (ring.life <= 0) {
        state.rings.splice(i, 1);
        continue;
      }
      const prog = 1 - ring.life / ring.maxLife;
      ring.r = 8 + (ring.maxR - 8) * prog;
    }

    if (state.stageBanner.timer > 0) {
      state.stageBanner.timer = Math.max(0, state.stageBanner.timer - dt);
    }

    if (state.mode === 'gameover') return;

    const p = state.player;

    // ステージ切替ゲートを通過したら、切れ目なく次のステージへ移行する
    for (const gate of state.gates) {
      if (!gate.passed && p.x >= gate.x) {
        gate.passed = true;
        state.currentStageNum = gate.stageNum;
        state.currentStageType = gate.type;

        // 重力固定ステージなら向きを固定、ジャンプ回数も全回復して安全に着地できるようにする
        if (gate.type.id === 'jump_down') {
          p.gDir = 1;
        } else if (gate.type.id === 'jump_up') {
          p.gDir = -1;
        }
        p.jumpsUsed = 0;
        p.vy = clamp(p.vy, -130, 130);

        if (state.mode === 'play') {
          showStageBanner(gate.stageNum, gate.type);
          window.BeatAudio.playStageChange();
        }
        spawnParticles(gate.x, p.y, gate.type.accent, 22, 210);
      }
    }

    // タイトル画面では現在のステージに合わせた自動デモ走行を見せる
    if (state.mode === 'title') {
      if (state.currentStageType.id === 'gravity') {
        if (p.y > 110 && p.gDir > 0) flipGravity();
        if (p.y < -125 && p.gDir < 0) flipGravity();
      } else {
        // ジャンプステージの自動デモ：崖際や落下しそうなときに自動で2段ジャンプ
        if (p.grounded) {
          for (const pl of state.platforms) {
            if (p.x >= pl.x && p.x <= pl.x + pl.w && pl.x + pl.w - p.x < 32) {
              performJump();
              break;
            }
          }
        } else if (p.jumpsUsed < 2 && ((p.gDir > 0 && p.y > 160 && p.vy > 80) || (p.gDir < 0 && p.y < -160 && p.vy < -80))) {
          performJump();
        }
      }
    }

    // 選んだスピード設定＋走った距離に応じてスピードアップ
    const runDist = Math.max(0, (p.x - 100) / 26);
    if (state.mode === 'play') {
      scoreManager.updateDistance(runDist);
      state.score = scoreManager.getTotalScore();
      if (state.score > state.best) {
        state.best = state.score;
        state.isNewRecord = true;
      }
      updateScoreHUD();
    }
    p.vx = spec.baseVx + Math.min(spec.maxAddVx, runDist * 0.24);
    p.x += p.vx * dt;
    p.vy += p.gDir * spec.gravity * dt;

    // 落下方向の上限は spec.maxVy、ジャンプ上昇方向はジャンプ初速を邪魔しない上限にする
    const jumpCap = Math.max(spec.maxVy, Math.sqrt(2 * spec.gravity * 102) * 1.15);
    if (p.gDir > 0) {
      p.vy = clamp(p.vy, -jumpCap, spec.maxVy);
    } else {
      p.vy = clamp(p.vy, -spec.maxVy, jumpCap);
    }

    // コヨテタイム（足場から離れた直後の猶予時間）を更新
    if (p.grounded) {
      p.coyoteTimer = 0.09;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }
    p.grounded = false;

    const prevY = p.y;
    p.y += p.vy * dt;

    // 足場への着地判定（重力下向きなら上面、上向きなら下面に着地できる）
    for (const pl of state.platforms) {
      if (p.x + p.r > pl.x && p.x - p.r < pl.x + pl.w) {
        if (p.gDir > 0 && p.vy >= 0 && prevY + p.r <= pl.y + 14 && p.y + p.r >= pl.y) {
          p.y = pl.y - p.r;
          p.vy = 0;
          p.grounded = true;
          p.jumpsUsed = 0;
        } else if (p.gDir < 0 && p.vy <= 0 && prevY - p.r >= pl.y + pl.h - 14 && p.y - p.r <= pl.y + pl.h) {
          p.y = pl.y + pl.h + p.r;
          p.vy = 0;
          p.grounded = true;
          p.jumpsUsed = 0;
        }
      }
    }

    // ジェム取得判定（取得時点の距離倍率でリアルタイム加算）
    for (const g of state.gems) {
      if (!g.taken && Math.hypot(p.x - g.x, p.y - g.y) < p.r + g.r + 7) {
        g.taken = true;
        const isRare = g.type === 'rare';
        const fxColor = g.color;

        if (state.mode === 'play') {
          const gained = scoreManager.addGem(g.type);
          state.score = scoreManager.getTotalScore();
          state.gemsCollected = scoreManager.getTotalGems();
          if (state.score > state.best) {
            state.best = state.score;
            state.isNewRecord = true;
          }
          updateScoreHUD();
          window.BeatAudio.playGem(g.type);
          spawnPopup(g.x, g.y - 14, isRare ? `RARE +${gained}!` : `+${gained}`, fxColor);
        }
        spawnParticles(g.x, g.y, fxColor, isRare ? 20 : 12, isRare ? 185 : 140);
      }
    }

    // トゲ（障害物）との当たり判定（プレイ中のみ、見た目より少しやさしめの判定）
    if (state.mode === 'play') {
      for (const sp of state.spikes) {
        if (sp.kind === 'surface') {
          // 三角トゲの中心付近を円としてやさしめに判定
          const cx = sp.x + sp.w * 0.5;
          const cy = sp.y + sp.dir * (sp.h * 0.36);
          if (Math.hypot(p.x - cx, p.y - cy) < p.r + 6) {
            triggerGameOver('spike');
            return;
          }
        } else if (sp.kind === 'orb') {
          // 空中トゲとの距離判定（トゲ先端より少し内側を当たり判定にする）
          if (Math.hypot(p.x - sp.x, p.y - sp.y) < p.r + sp.r - 4) {
            triggerGameOver('spike');
            return;
          }
        }
      }
    }

    // 上下の虚無ゾーンに出たらミス（タイトルデモ中はリセット）
    if (Math.abs(p.y) > VOID_LIMIT) {
      if (state.mode === 'title') {
        resetWorld();
      } else {
        triggerGameOver('void');
      }
      return;
    }

    // 2Dカメラがプレイヤーを滑らかに追従
    state.camX = p.x - state.viewW * 0.25;
    state.camY += (p.y - state.camY) * Math.min(1, dt * 6.5);

    // 軌跡（リボントレイル）を記録
    state.trail.push({
      x: p.x,
      y: p.y,
      color: p.gDir > 0 ? '#8b5cf6' : '#fbbf24'
    });
    if (state.trail.length > 28) {
      state.trail.shift();
    }

    // 先の足場を生成し、画面左に消えた古いデータを片付ける（鬼モードでも途切れないよう広めに先読み）
    generateAhead(state.camX + state.viewW + 960);
    const cutX = state.camX - 280;
    state.platforms = state.platforms.filter((pl) => pl.x + pl.w > cutX);
    state.gems = state.gems.filter((g) => !g.taken && g.x + 30 > cutX);
    state.spikes = state.spikes.filter((sp) => (sp.kind === 'surface' ? sp.x + sp.w : sp.x + sp.r) > cutX);
    state.gates = state.gates.filter((gate) => gate.x + 120 > cutX);
  }

  // ===== 描画処理（Canvasに図形と光を描く） =====
  function render() {
    const w = state.viewW;
    const h = state.viewH;

    ctx.save();
    ctx.scale(state.dpr, state.dpr);

    // ミス時の画面揺れ
    if (state.shake > 0.2) {
      const sx = (Math.random() - 0.5) * state.shake;
      const sy = (Math.random() - 0.5) * state.shake;
      ctx.translate(sx, sy);
    }

    // 1. 深い夜空の背景（ステージ種類に合わせて色が変わり、鬼モード時は深紅）
    const isOni = state.speedIdx === 4;
    const stType = state.currentStageType;
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (isOni) {
      bgGrad.addColorStop(0, '#14040c');
      bgGrad.addColorStop(0.5, '#220616');
      bgGrad.addColorStop(1, '#14040c');
    } else {
      bgGrad.addColorStop(0, stType.bgTop);
      bgGrad.addColorStop(0.5, stType.bgMid);
      bgGrad.addColorStop(1, stType.bgTop);
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. ビートに合わせて脈動する背景グリッド
    const gridAlpha = 0.08 + state.beatPulse * 0.16;
    ctx.strokeStyle = isOni
      ? `rgba(244, 63, 94, ${gridAlpha.toFixed(3)})`
      : `rgba(${stType.gridRgb}, ${gridAlpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    const gs = 46;
    const ox = -((state.camX * 0.55) % gs);
    const oy = -((state.camY * 0.55) % gs);
    for (let x = ox; x < w; x += gs) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = oy; y < h; y += gs) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // ワールドY座標を画面Y座標へ変換するための基準
    const midY = h / 2 - state.camY;

    // 3. 上下の虚無ライン（これを超えるとミスになる境界線）
    drawVoidLine(midY - VOID_LIMIT, w, true);
    drawVoidLine(midY + VOID_LIMIT, w, false);

    // 3.5 ステージ切替ネオンゲート（光の縦カーテン＋次ステージ予告ラベル）
    for (const gate of state.gates) {
      const gx = gate.x - state.camX;
      if (gx < -80 || gx > w + 80) continue;

      ctx.save();
      const beamGrad = ctx.createLinearGradient(gx - 24, 0, gx + 24, 0);
      beamGrad.addColorStop(0, 'rgba(255,255,255,0)');
      beamGrad.addColorStop(0.5, gate.type.accent);
      beamGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.28 + state.beatPulse * 0.22;
      ctx.fillStyle = beamGrad;
      ctx.fillRect(gx - 24, 0, 48, h);

      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = gate.type.accent;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
      ctx.setLineDash([]);

      // ゲート上部の予告ラベル
      const label = `STAGE ${gate.stageNum} ${gate.type.short}`;
      ctx.font = '800 12px sans-serif';
      const tw = ctx.measureText(label).width + 18;
      ctx.fillStyle = 'rgba(7, 5, 20, 0.86)';
      ctx.fillRect(gx - tw / 2, 16, tw, 24);
      ctx.strokeStyle = gate.type.accent;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(gx - tw / 2, 16, tw, 24);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(label, gx, 32);
      ctx.restore();
    }

    // 4. ビートリング（拍に合わせてプレイヤーから広がる光の輪）
    if (state.beatPulse > 0.04) {
      const px = state.player.x - state.camX;
      const py = midY + state.player.y;
      ctx.strokeStyle = `rgba(251, 191, 36, ${(state.beatPulse * 0.32).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 20 + (1 - state.beatPulse) * 56, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 5. 多層プラットフォーム（足場）
    for (const pl of state.platforms) {
      const sx = pl.x - state.camX;
      const sy = midY + pl.y;
      const col = pl.tier === 'high' ? '#fbbf24' : (pl.tier === 'mid' ? '#8b5cf6' : '#38bdf8');
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 4 + state.beatPulse * 12;
      ctx.fillRect(sx, sy, pl.w, pl.h);
      ctx.shadowBlur = 0;

      // 光沢ハイライト
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(sx, sy, pl.w, 3);
    }

    // 5.5 障害物（足場トゲ＆空中トゲ）
    for (const sp of state.spikes) {
      if (sp.kind === 'surface') {
        const sx = sp.x - state.camX;
        const sy = midY + sp.y;
        const tipX = sx + sp.w * 0.5;
        const tipY = sy + sp.dir * (sp.h + state.beatPulse * 2.5);

        // 赤いネオンの三角形トゲ
        ctx.fillStyle = '#f43f5e';
        ctx.shadowColor = '#f43f5e';
        ctx.shadowBlur = 8 + state.beatPulse * 10;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(sx + sp.w, sy);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;

        // 内側の明るい芯（危険な形をくっきり見せる）
        ctx.fillStyle = '#fda4af';
        ctx.beginPath();
        ctx.moveTo(sx + sp.w * 0.3, sy);
        ctx.lineTo(tipX, sy + sp.dir * (sp.h * 0.55));
        ctx.lineTo(sx + sp.w * 0.7, sy);
        ctx.closePath();
        ctx.fill();
      } else if (sp.kind === 'orb') {
        const sx = sp.x - state.camX;
        const sy = midY + sp.y;
        const outerR = sp.r + 3 + state.beatPulse * 2.5;
        const innerR = sp.r * 0.52;
        const teeth = 8; // 8本のトゲを持つ星型
        const rot = state.elapsedTime * 2.4 + sp.phase;

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(rot);

        ctx.fillStyle = '#f43f5e';
        ctx.shadowColor = '#f43f5e';
        ctx.shadowBlur = 10 + state.beatPulse * 10;
        ctx.beginPath();
        for (let i = 0; i < teeth * 2; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const ang = (i * Math.PI) / teeth;
          const px = Math.cos(ang) * r;
          const py = Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;

        // 中央のダークコアと光点
        ctx.fillStyle = '#4c0519';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.72, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fda4af';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 6. 2種類のジェム描画（通常：シアンひし形 / レア：回転するゴールド星型）
    for (const g of state.gems) {
      if (g.taken) continue;
      const sx = g.x - state.camX;
      const sy = midY + g.y;
      const pulseSize = g.r + state.beatPulse * 2.2;
      const isRare = g.type === 'rare';
      const col = g.color;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = isRare ? 18 : 12;

      if (!isRare) {
        // 通常ジェム：シアンひし形
        ctx.beginPath();
        ctx.moveTo(0, -pulseSize);
        ctx.lineTo(pulseSize, 0);
        ctx.lineTo(0, pulseSize);
        ctx.lineTo(-pulseSize, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        // レアジェム：回転するゴールドの5角星型＋外周の光輪
        ctx.rotate(state.elapsedTime * 1.8 + g.phase);
        const inner = pulseSize * 0.48;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? pulseSize * 1.18 : inner;
          const ang = (Math.PI / 5) * i - Math.PI / 2;
          const px = Math.cos(ang) * r;
          const py = Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }

      // 中央の白い輝き
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, pulseSize * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. プレイヤーの軌跡（リボントレイル）
    if (state.trail.length > 1) {
      ctx.lineCap = 'round';
      for (let i = 1; i < state.trail.length; i++) {
        const a = state.trail[i - 1];
        const b = state.trail[i];
        const ratio = i / state.trail.length;
        ctx.strokeStyle = b.color;
        ctx.globalAlpha = ratio * 0.7;
        ctx.lineWidth = 6 * ratio;
        ctx.beginPath();
        ctx.moveTo(a.x - state.camX, midY + a.y);
        ctx.lineTo(b.x - state.camX, midY + b.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 8. プレイヤー本体（重力の向きがひと目でわかる三角形付き）
    if (state.mode !== 'gameover') {
      const p = state.player;
      const px = p.x - state.camX;
      const py = midY + p.y;
      const mainCol = p.gDir > 0 ? '#a78bfa' : '#fcd34d';

      ctx.fillStyle = mainCol;
      ctx.shadowColor = mainCol;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // 現在の重力方向を示す小さな白い矢印
      ctx.fillStyle = '#090718';
      ctx.beginPath();
      if (p.gDir > 0) {
        ctx.moveTo(px - 4, py - 2);
        ctx.lineTo(px + 4, py - 2);
        ctx.lineTo(px, py + 4);
      } else {
        ctx.moveTo(px - 4, py + 2);
        ctx.lineTo(px + 4, py + 2);
        ctx.lineTo(px, py - 4);
      }
      ctx.closePath();
      ctx.fill();

      // ジャンプステージ中：残りジャンプ回数（2つの小さな光ドット）を足元側に表示
      if (state.currentStageType.id !== 'gravity') {
        const leftJumps = Math.max(0, 2 - p.jumpsUsed);
        const dotY = py + p.gDir * (p.r + 7);
        for (let i = 0; i < 2; i++) {
          const dotX = px + (i === 0 ? -5 : 5);
          ctx.fillStyle = i < leftJumps ? '#38bdf8' : 'rgba(148, 163, 184, 0.28)';
          ctx.beginPath();
          ctx.arc(dotX, dotY, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 8.5 2段ジャンプ時の光リング波紋
    for (const ring of state.rings) {
      ctx.save();
      ctx.globalAlpha = clamp(ring.life / ring.maxLife, 0, 1) * 0.8;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ring.x - state.camX, midY + ring.y, ring.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 9. パーティクル（弾ける光の粒）
    for (const pt of state.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x - state.camX, midY + pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 10. ポップアップ文字（+15 / BEAT! +3）
    ctx.font = '800 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    for (const pop of state.popups) {
      ctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x - state.camX, midY + pop.y);
    }
    ctx.globalAlpha = 1;

    // 11. 虚無ゾーン接近時の警告表示
    if (state.mode === 'play' && Math.abs(state.player.y) > WARN_LIMIT) {
      const isBottom = state.player.y > 0;
      const dangerRatio = clamp((Math.abs(state.player.y) - WARN_LIMIT) / (VOID_LIMIT - WARN_LIMIT), 0, 1);

      // 画面の上端または下端を赤く光らせる
      const grad = isBottom
        ? ctx.createLinearGradient(0, h - 70, 0, h)
        : ctx.createLinearGradient(0, 0, 0, 70);
      grad.addColorStop(isBottom ? 0 : 1, 'rgba(244, 63, 94, 0)');
      grad.addColorStop(isBottom ? 1 : 0, `rgba(244, 63, 94, ${(0.45 * dangerRatio).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, isBottom ? h - 70 : 0, w, 70);

      ctx.fillStyle = '#fda4af';
      ctx.font = '800 14px sans-serif';
      ctx.textAlign = 'center';
      const warnText = state.currentStageType.id === 'gravity'
        ? (isBottom ? '▲ 重力反転で復帰！' : '▼ 重力反転で復帰！')
        : (isBottom ? '▲ ジャンプで足場に戻ろう！' : '▼ ジャンプで足場に戻ろう！');
      ctx.fillText(warnText, w / 2, isBottom ? h - 22 : 34);
    }

    // 12. 画面左上の現在ステージ＆距離倍率バッジ（常時ひと目でルールと倍率がわかる）
    if (state.mode === 'play') {
      const distInt = Math.floor(scoreManager.distance);
      const multStr = scoreManager.getCurrentMultiplier().toFixed(1);
      const badgeText = `STAGE ${state.currentStageNum} • ${stType.short}  |  ${distInt}m (×${multStr})`;
      ctx.font = '800 12px sans-serif';
      const bw = ctx.measureText(badgeText).width + 20;
      ctx.fillStyle = 'rgba(7, 5, 20, 0.72)';
      ctx.fillRect(12, 12, bw, 26);
      ctx.strokeStyle = stType.accent;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(12, 12, bw, 26);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'left';
      ctx.fillText(badgeText, 22, 29);
    }

    // 13. ステージ切替直後のネオン予告バナー
    if (state.mode === 'play' && state.stageBanner.timer > 0) {
      const b = state.stageBanner;
      const alpha = b.timer < 0.45 ? b.timer / 0.45 : Math.min(1, (b.maxTimer - b.timer) / 0.25);
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      const boxW = Math.min(w - 32, 340);
      const boxX = (w - boxW) / 2;
      const boxY = 46;
      ctx.fillStyle = 'rgba(7, 5, 20, 0.82)';
      ctx.fillRect(boxX, boxY, boxW, 54);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX, boxY, boxW, 54);

      ctx.fillStyle = b.color;
      ctx.font = '900 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.title, w / 2, boxY + 24);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 12px sans-serif';
      ctx.fillText(b.sub, w / 2, boxY + 43);
      ctx.restore();
    }

    ctx.restore();
  }

  // 上下の危険境界ラインを描く補助関数
  function drawVoidLine(screenY, width, isTop) {
    if (screenY < -40 || screenY > state.viewH + 40) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(0, screenY);
    ctx.lineTo(width, screenY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(244, 63, 94, 0.75)';
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('VOID LIMIT', 14, isTop ? screenY - 8 : screenY + 16);
    ctx.restore();
  }

  // ===== 入力イベント（キーボード・マウス・iPhoneタッチ・ボタン） =====
  // 画面上の最初のタップ・クリックで確実にiPhoneの音声ロックを解除する
  const unlockAudioOnce = () => {
    window.BeatAudio.unlock();
  };
  window.addEventListener('touchstart', unlockAudioOnce, { passive: true });
  window.addEventListener('click', unlockAudioOnce);

  // タッチ直後の重複クリック（二重反転）を防ぐための時刻記録
  let lastTouchTime = 0;

  function handleActionInput() {
    window.BeatAudio.unlock();
    if (state.mode === 'title' || state.mode === 'gameover') {
      startGame();
      return;
    }
    // 現在のステージ種別に応じて「重力反転」または「2段ジャンプ」を実行
    if (state.currentStageType.id === 'gravity') {
      flipGravity();
    } else {
      performJump();
    }
  }

  // iPhoneのSafariで画面ズレやスクロールを防ぎながら即座に反応させるタッチ操作
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    lastTouchTime = performance.now();
    handleActionInput();
  }, { passive: false });

  // 指でなぞっても画面が上下に跳ね返ったりズレたりしないようにする
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
  }, { passive: false });

  // パソコンのマウスクリック操作（タッチ直後の二重反応は無視する）
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || performance.now() - lastTouchTime < 500) {
      return;
    }
    e.preventDefault();
    handleActionInput();
  });

  startBtn.addEventListener('click', startGame);
  gameoverRetryBtn.addEventListener('click', startGame);

  retryBtn.addEventListener('click', () => {
    startGame();
  });

  soundBtn.addEventListener('click', () => {
    window.BeatAudio.toggle();
    updateSoundButtonUI();
  });

  bgmBtn.addEventListener('click', () => {
    window.BeatAudio.unlock();
    cycleBgmGenre();
    bgmBtn.blur();
  });

  bgmChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      window.BeatAudio.unlock();
      setBgmGenre(chip.dataset.bgm);
      chip.blur();
    });
  });

  speedBtn.addEventListener('click', () => {
    window.BeatAudio.unlock();
    cycleSpeedLevel();
    // ボタンにフォーカスが残ってSpaceキーで誤作動しないように外す
    speedBtn.blur();
  });

  speedChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      window.BeatAudio.unlock();
      setSpeedLevel(Number(chip.dataset.speed));
      chip.blur();
    });
  });

  window.addEventListener('keydown', (e) => {
    // スペースや矢印キーでページがスクロールしないように防ぐ
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) {
      e.preventDefault();
    }
    // 押しっぱなしの連続発火（キーリピート）は無視して1回ずつ正確に反応させる
    if (e.repeat) return;

    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      handleActionInput();
    } else if (e.code === 'KeyR') {
      startGame();
    } else if (e.code === 'KeyM') {
      window.BeatAudio.toggle();
      updateSoundButtonUI();
    } else if (e.code === 'KeyB') {
      window.BeatAudio.unlock();
      cycleBgmGenre();
    } else if (e.key >= '1' && e.key <= '5') {
      setSpeedLevel(Number(e.key) - 1);
    }
  });

  // 画面リサイズやiPhoneの縦横回転時にキャンバスサイズを合わせ直す
  const handleViewportChange = () => {
    resizeCanvas();
  };

  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', () => {
    setTimeout(handleViewportChange, 120);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleViewportChange);
  }

  // ===== メインループ（毎秒約60回、更新と描画を繰り返す） =====
  let lastTime = performance.now();
  function gameLoop(now) {
    // タブ切り替え直後などに時間が飛びすぎないよう上限を0.05秒にする
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  // 初期起動（強制90度回転のレイアウト確定直後にもサイズを合わせ直す）
  resizeCanvas();
  requestAnimationFrame(resizeCanvas);
  window.BeatAudio.setGenre(loadBgmGenre());
  updateBgmUI();
  updateSpeedUI();
  updateSoundButtonUI();
  resetWorld();
  requestAnimationFrame(gameLoop);
})();
