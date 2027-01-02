/* =====================================================================
 * main.js — TACTICS OF OGRE UIコントローラー ＆ メインループ
 * エンジン（BattleEngine）と描画（BattleRenderer）と音効（SoundManager）を
 * 橋渡しし、編成・配置入替・図鑑・タロット・リザルト統計を制御します。
 * ===================================================================== */

(function (global) {
  'use strict';

  const TOG = global.TacticsOgre;
  const D = TOG.Data;
  const DECK_STORAGE_KEY = 'tactics_of_ogre_saved_deck_v1';
  const STAGE_STORAGE_KEY = 'tactics_of_ogre_stage_v1';
  const PROGRESS_STORAGE_KEY = 'tactics_of_ogre_campaign_v1';

  const engine = new TOG.BattleEngine();
  const sound = new TOG.SoundManager();
  const canvas = document.getElementById('battleCanvas');
  const renderer = new TOG.BattleRenderer(canvas);

  // DOM要素の参照
  const el = {
    stagePill: document.getElementById('stagePill'),
    phasePill: document.getElementById('phasePill'),
    mainLayout: document.getElementById('mainLayout'),
    collapsePanelBtn: document.getElementById('collapsePanelBtn'),
    expandPanelBtn: document.getElementById('expandPanelBtn'),
    sideTabs: document.getElementById('sideTabs'),
    campaignStageGrid: document.getElementById('campaignStageGrid'),
    campaignStageInfo: document.getElementById('campaignStageInfo'),
    resetProgressBtn: document.getElementById('resetProgressBtn'),
    allyFormationChip: document.getElementById('allyFormationChip'),
    allyFormationName: document.getElementById('allyFormationName'),
    allyCostBadge: document.getElementById('allyCostBadge'),
    enemyFormationName: document.getElementById('enemyFormationName'),
    enemyManaMini: document.getElementById('enemyManaMini'),
    battleTimer: document.getElementById('battleTimer'),
    overtimeTag: document.getElementById('overtimeTag'),
    startPauseBtn: document.getElementById('startPauseBtn'),
    resetBtn: document.getElementById('resetBtn'),
    speedBtn: document.getElementById('speedBtn'),
    codexBtn: document.getElementById('codexBtn'),
    battleBgmBtn: document.getElementById('battleBgmBtn'),
    victoryPreviewBtn: document.getElementById('victoryPreviewBtn'),
    muteBtn: document.getElementById('muteBtn'),
    soundEngineStatus: document.getElementById('soundEngineStatus'),
    enemyWarningBanner: document.getElementById('enemyWarningBanner'),
    enemyWarningText: document.getElementById('enemyWarningText'),
    allyChainBadge: document.getElementById('allyChainBadge'),
    allyChainNum: document.getElementById('allyChainNum'),
    allyChainMult: document.getElementById('allyChainMult'),
    tarotCutin: document.getElementById('tarotCutin'),
    tarotCutinInner: document.getElementById('tarotCutinInner'),
    cutinTeam: document.getElementById('cutinTeam'),
    cutinIcon: document.getElementById('cutinIcon'),
    cutinTitle: document.getElementById('cutinTitle'),
    cutinSub: document.getElementById('cutinSub'),
    manaValue: document.getElementById('manaValue'),
    manaFill: document.getElementById('manaFill'),
    manaRateText: document.getElementById('manaRateText'),
    tarotCards: document.getElementById('tarotCards'),
    tacticButtons: document.getElementById('tacticButtons'),
    allyPresetSelect: document.getElementById('allyPresetSelect'),
    enemyPresetSelect: document.getElementById('enemyPresetSelect'),
    stageSelect: document.getElementById('stageSelect'),
    saveDeckBtn: document.getElementById('saveDeckBtn'),
    loadDeckBtn: document.getElementById('loadDeckBtn'),
    inspectorHeading: document.getElementById('inspectorHeading'),
    inspectorSubHint: document.getElementById('inspectorSubHint'),
    inspectorBody: document.getElementById('inspectorBody'),
    battleLog: document.getElementById('battleLog'),
    codexModal: document.getElementById('codexModal'),
    closeCodexBtn: document.getElementById('closeCodexBtn'),
    codexTabs: document.getElementById('codexTabs'),
    codexContent: document.getElementById('codexContent'),
    unitViewerModal: document.getElementById('unitViewerModal'),
    unitViewerStage: document.getElementById('unitViewerStage'),
    unitViewerCounter: document.getElementById('unitViewerCounter'),
    unitViewerArtModeBtn: document.getElementById('unitViewerArtModeBtn'),
    closeUnitViewerBtn: document.getElementById('closeUnitViewerBtn'),
    unitViewerPrevBtn: document.getElementById('unitViewerPrevBtn'),
    unitViewerNextBtn: document.getElementById('unitViewerNextBtn'),
    unitViewerArtPane: document.getElementById('unitViewerArtPane'),
    unitViewerImg: document.getElementById('unitViewerImg'),
    unitViewerArtHint: document.getElementById('unitViewerArtHint'),
    unitViewerInfo: document.getElementById('unitViewerInfo'),
    resultModal: document.getElementById('resultModal'),
    closeResultBtn: document.getElementById('closeResultBtn'),
    resultTitle: document.getElementById('resultTitle'),
    resultBody: document.getElementById('resultBody'),
    resultPrepBtn: document.getElementById('resultPrepBtn'),
    resultRematchBtn: document.getElementById('resultRematchBtn'),
    resultNextStageBtn: document.getElementById('resultNextStageBtn'),
    toastMsg: document.getElementById('toastMsg')
  };

  // キャンペーン進捗（クリア済みステージ番号・最短タイム・敗北による採用コスト加算を保存）
  function loadProgress() {
    try {
      const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.cleared)) {
          const cap = D.RULES.MAX_BONUS_COST || 9;
          const bonusCost = Math.max(0, Math.min(cap, Math.floor(Number(parsed.bonusCost) || 0)));
          return {
            cleared: parsed.cleared,
            bestTimes: parsed.bestTimes || {},
            bonusCost
          };
        }
      }
    } catch {}
    return { cleared: [], bestTimes: {}, bonusCost: 0 };
  }

  function saveProgress() {
    try {
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(campaignProgress));
    } catch {}
  }

  function isStageUnlocked(stageNum) {
    return stageNum === 1 || campaignProgress.cleared.includes(stageNum - 1);
  }

  let campaignProgress = loadProgress();
  // 保存されていた敗北コストボーナスをエンジンに復元（ステージクリアでは維持され、全面クリアやリスタートでリセット）
  engine.setBonusCost(campaignProgress.bonusCost || 0);
  let lastClearBanner = null; // 勝利直後のクリア演出情報

  let selectedTile = null; // 初期状態は未選択（クリックで自由に選択・再クリックで解除）
  let moveMode = false;    // 編成時の「位置を移動・入替」モード
  let dragStart = null;    // ドラッグ＆ドロップ配置入替用の開始情報
  let activeCodexTab = 'formations';
  let cutinTimer = 0;
  let toastTimer = null;
  let logItems = [];
  let lastInspectorRefresh = 0;

  // -----------------------------------------------------------------
  // トースト通知・ログ・カットイン演出
  // -----------------------------------------------------------------

  function showToast(msg) {
    el.toastMsg.textContent = msg;
    el.toastMsg.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toastMsg.classList.add('hidden');
    }, 2200);
  }

  function pushLog(text, tone = 'normal') {
    logItems.unshift({ text, tone });
    if (logItems.length > 16) logItems.pop();
    el.battleLog.innerHTML = logItems
      .map((item) => `<li class="${item.tone}">${escapeHtml(item.text)}</li>`)
      .join('');
  }

  function showTarotCutin(team, tarot) {
    el.cutinTeam.textContent = team === 'ally' ? 'ALLY TAROT ARCANA' : 'ENEMY TAROT ARCANA';
    el.cutinIcon.textContent = tarot.icon;
    el.cutinTitle.textContent = tarot.name;
    el.cutinSub.textContent = tarot.jpName;
    el.tarotCutinInner.classList.toggle('enemy', team === 'enemy');
    el.tarotCutinInner.style.setProperty('--tarot-glow', tarot.color || '#fde047');
    // 連続発動時でもアニメーションが毎回鮮やかに再生されるように再トリガー
    el.tarotCutin.classList.add('hidden');
    void el.tarotCutin.offsetWidth;
    el.tarotCutin.classList.remove('hidden');
    cutinTimer = 1.45;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function formatTime(sec) {
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  // -----------------------------------------------------------------
  // 初期UI構築（作戦・プリセット・タロットカード）
  // -----------------------------------------------------------------

  let activeSideTab = 'inspector';
  let sidePanelCollapsed = false;

  // 右側パネルの折りたたみ／展開（折りたたみ時は左端に縦タロット＆戦場最大化）
  function setSidePanelCollapsed(collapsed) {
    sidePanelCollapsed = Boolean(collapsed);
    if (el.mainLayout) {
      el.mainLayout.classList.toggle('panel-collapsed', sidePanelCollapsed);
    }
    // レイアウト変更直後にCanvasの描画解像度とフィットサイズを即再計算
    renderer.resize();
    requestAnimationFrame(() => renderer.resize());
  }

  // 右側3タブ（編成・作戦 / ステージ / ログ）の切替
  function switchSideTab(tabName) {
    activeSideTab = tabName;
    if (el.sideTabs) {
      el.sideTabs.querySelectorAll('[data-side-tab]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.sideTab === tabName);
      });
    }
    document.querySelectorAll('[data-side-pane]').forEach((pane) => {
      pane.classList.toggle('active', pane.dataset.sidePane === tabName);
    });
  }

  // 対応ブラウザ（Android Chrome 等）では初回操作時に横画面ロックを試行する
  function tryLockLandscape() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } catch {}
  }

  function buildStaticControls() {
    if (el.collapsePanelBtn) {
      el.collapsePanelBtn.addEventListener('click', () => {
        sound.playUiClick();
        setSidePanelCollapsed(true);
      });
    }
    if (el.expandPanelBtn) {
      el.expandPanelBtn.addEventListener('click', () => {
        sound.playUiClick();
        setSidePanelCollapsed(false);
      });
    }
    if (el.sideTabs) {
      el.sideTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-side-tab]');
        if (!btn) return;
        sound.playUiClick();
        switchSideTab(btn.dataset.sideTab);
      });
    }

    // 初回タップで横画面ロック（対応端末のみ）とオーディオ解放・生オーケストラ音源読込を試行
    window.addEventListener(
      'pointerdown',
      () => {
        sound.unlock();
        tryLockLandscape();
      },
      { once: true }
    );

    // 生楽器オーケストラ（SoundFont）の読み込み状態を「サウンド設定」カードへリアルタイム表示
    let sfReadyNotified = false;
    sound.onStatusChange((st) => {
      if (!el.soundEngineStatus) return;
      if (st.status === 'ready') {
        el.soundEngineStatus.textContent = '🎻 生オーケストラ ON';
        el.soundEngineStatus.style.color = '#fde047';
        if (!sfReadyNotified) {
          sfReadyNotified = true;
          showToast('🎻 生楽器フルオーケストラ音源の準備が完了しました！');
        }
      } else if (st.status === 'loading') {
        el.soundEngineStatus.textContent = `🎻 生音源読込中 (${st.loaded}/${st.total})`;
        el.soundEngineStatus.style.color = '#7dd3fc';
      } else if (st.status === 'fallback') {
        el.soundEngineStatus.textContent = '🎹 内蔵オーケストラ音源';
        el.soundEngineStatus.style.color = '#cbd5e1';
      } else {
        el.soundEngineStatus.textContent = '🎻 生オーケストラ待機';
        el.soundEngineStatus.style.color = '';
      }
    });

    // 画面回転・リサイズ時にCanvasを即フィットさせる
    window.addEventListener('resize', () => renderer.resize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => renderer.resize(), 150);
    });

    // 作戦ボタン5種
    el.tacticButtons.innerHTML = D.TACTICS.map(
      (t) =>
        `<button type="button" class="tactic-btn" data-tactic="${t.id}" title="${t.desc}">${t.name}</button>`
    ).join('');

    el.tacticButtons.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tactic]');
      if (!btn) return;
      sound.playUiClick();
      engine.setAllyTactic(btn.dataset.tactic);
      syncTacticButtons();
      const info = D.TACTICS.find((t) => t.id === btn.dataset.tactic);
      if (info) pushLog(`🎯 作戦を「${info.name}」に変更（${info.desc}）`, 'system');
    });

    // 自軍プリセット選択
    el.allyPresetSelect.innerHTML =
      D.ALLY_PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('') +
      '<option value="custom">🛠️ カスタム編成</option>';
    el.allyPresetSelect.value = engine.allyPresetId;

    el.allyPresetSelect.addEventListener('change', () => {
      const val = el.allyPresetSelect.value;
      if (val === 'custom') return;
      sound.playUiClick();
      engine.loadAllyPreset(val);
      selectedTile = null;
      moveMode = false;
      logItems = [];
      pushLog('🏰 自軍プリセットを読み込みました', 'system');
      syncAllUI();
    });

    // 敵軍プリセット選択（フリー対戦モード用：モンスター軍団と人間部隊を明確に分離）
    const monsterPresets = D.ENEMY_PRESETS.filter((p) => p.faction !== 'human');
    const humanPresets = D.ENEMY_PRESETS.filter((p) => p.faction === 'human');
    el.enemyPresetSelect.innerHTML =
      '<option value="campaign">🗺️ ステージ攻略（自動設定）</option>' +
      `<optgroup label="👹 モンスター軍団（10/17/18生存時のみタロット・SUN除く）">${monsterPresets
        .map((p) => `<option value="${p.id}">👹 ${p.name}</option>`)
        .join('')}</optgroup>` +
      `<optgroup label="🛡️ 人間部隊（タロット制限なし）">${humanPresets
        .map((p) => `<option value="${p.id}">🛡️ ${p.name}</option>`)
        .join('')}</optgroup>`;
    el.enemyPresetSelect.value = engine.enemyPresetId;

    el.enemyPresetSelect.addEventListener('change', () => {
      const val = el.enemyPresetSelect.value;
      if (val === 'campaign') {
        selectCampaignStage(engine.currentStage ? engine.currentStage.number : 1);
        return;
      }
      sound.playUiClick();
      engine.loadEnemyPreset(val);
      selectedTile = null;
      moveMode = false;
      logItems = [];
      const preset = D.ENEMY_PRESETS.find((p) => p.id === val);
      pushLog(`⚔️ フリー対戦：敵軍を「${preset ? preset.name : ''}」に変更`, 'system');
      syncAllUI();
    });

    // ステージ攻略カードのクリック＆進捗リセット
    el.campaignStageGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-campaign-stage]');
      if (!btn || btn.disabled) return;
      if (engine.phase !== 'prep') {
        showToast('ステージ変更は編成フェーズ（リセット後）に行えます');
        return;
      }
      sound.playUiClick();
      selectCampaignStage(Number(btn.dataset.campaignStage));
    });

    el.resetProgressBtn.addEventListener('click', () => {
      sound.playUiClick();
      restartCampaign();
    });

    // 戦場テーマ選択（草原・山岳・海辺・街・城内 ※戦闘中でもいつでも切替可能）
    el.stageSelect.innerHTML = D.STAGES.map(
      (s) => `<option value="${s.id}">${s.name}</option>`
    ).join('');
    let savedStage = 'grassland';
    try {
      const stored = localStorage.getItem(STAGE_STORAGE_KEY);
      if (stored && D.STAGES.some((s) => s.id === stored)) savedStage = stored;
    } catch {}
    el.stageSelect.value = savedStage;
    renderer.setStage(savedStage);

    el.stageSelect.addEventListener('change', () => {
      sound.playUiClick();
      const sid = el.stageSelect.value;
      renderer.setStage(sid);
      try {
        localStorage.setItem(STAGE_STORAGE_KEY, sid);
      } catch {}
      const info = D.STAGES.find((s) => s.id === sid);
      if (info) {
        showToast(`戦場を「${info.name}」に変更しました`);
        pushLog(`🗺️ 戦場を「${info.name}」へ変更（${info.desc}）`, 'system');
      }
    });

    // タロットカード4種（戦場内はシンプル＆押しやすいアイコン＋コスト数字バッジ！解説は図鑑へ）
    el.tarotCards.innerHTML = D.TAROTS.map(
      (t) => `
      <button type="button" class="tarot-icon-btn" data-tarot="${t.id}" title="${t.name}（${t.jpName}）MP${t.cost}：${t.desc}" disabled>
        <span class="tarot-icon-glyph">${t.icon}</span>
        <span class="tarot-icon-cost">${t.cost}</span>
      </button>
    `
    ).join('');

    el.tarotCards.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tarot]');
      if (!btn || btn.disabled) return;
      sound.unlock();
      engine.castTarot('ally', btn.dataset.tarot);
    });
  }

  // -----------------------------------------------------------------
  // HUD・作戦・タロット・インスペクタ同期
  // -----------------------------------------------------------------

  function syncTacticButtons() {
    el.tacticButtons.querySelectorAll('[data-tactic]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tactic === engine.allyTactic);
    });
  }

  function selectCampaignStage(stageNum) {
    if (!isStageUnlocked(stageNum)) {
      showToast(`STAGE ${stageNum - 1} をクリアすると解放されます`);
      return;
    }
    const st = engine.loadCampaignStage(stageNum);
    selectedTile = null;
    moveMode = false;
    // ステージ専用の戦場背景を自動適用
    if (st && st.stageBg) {
      renderer.setStage(st.stageBg);
      el.stageSelect.value = st.stageBg;
    }
    logItems = [];
    pushLog(`🗺️ ${st.name}「${st.title}」（敵${st.units.length}体）を選択！`, 'system');
    syncAllUI();
  }

  /**
   * 上部HUDの採用コストバッジに黄金のポップ演出を再生する
   */
  function triggerCostBadgePop() {
    if (!el.allyCostBadge) return;
    el.allyCostBadge.classList.remove('cost-pop');
    // リフローでアニメーションを確実に再始動
    void el.allyCostBadge.offsetWidth;
    el.allyCostBadge.classList.add('cost-pop');
  }

  /**
   * キャンペーン進行と敗北ボーナス（採用コスト加算）をリセットして STAGE 1 からリスタートする
   */
  function restartCampaign() {
    sound.stopMusic();
    syncVictoryPreviewBtn();
    el.resultModal.classList.add('hidden');

    const prevBonus = engine.bonusCost;
    campaignProgress = { cleared: [], bestTimes: {}, bonusCost: 0 };
    saveProgress();

    engine.resetBonusCost(true);
    selectedTile = null;
    moveMode = false;
    selectCampaignStage(1);

    if (prevBonus > 0) {
      pushLog(
        `🔄 リスタート：ステージ進行と採用コストボーナス(+${prevBonus}pt)をリセットし、基本 ${D.RULES.MAX_COST}pt で STAGE 1 から再開します。`,
        'system'
      );
      showToast(`🔄 STAGE 1 からリスタート（採用コスト ${D.RULES.MAX_COST}pt にリセット）`);
    } else {
      pushLog(`🔄 リスタート：ステージ進行を初期化し、STAGE 1 から再開します。`, 'system');
      showToast('🔄 STAGE 1 からリスタートしました');
    }
  }

  function syncCampaignPanel() {
    const isPrep = engine.phase === 'prep';
    const currentNum = engine.currentStage ? engine.currentStage.number : null;

    el.campaignStageGrid.innerHTML = D.CAMPAIGN_STAGES.map((st) => {
      const unlocked = isStageUnlocked(st.number);
      const cleared = campaignProgress.cleared.includes(st.number);
      const active = currentNum === st.number;
      const badge = !unlocked ? '🔒 未解放' : cleared ? '✅ CLEAR' : active ? '⚔️ 挑戦中' : '▶ 挑戦可';
      return `
        <button
          type="button"
          class="stage-card-btn ${active ? 'active' : ''} ${cleared ? 'cleared' : ''} ${!unlocked ? 'locked' : ''}"
          data-campaign-stage="${st.number}"
          ${!unlocked || !isPrep ? 'disabled' : ''}
          title="${unlocked ? `${st.title}（${st.difficulty}）` : `STAGE ${st.number - 1} クリアで解放`}"
        >
          <div class="stage-card-top">
            <strong>${st.name}</strong>
            <span class="stage-state">${badge}</span>
          </div>
          <div class="stage-card-meta">敵 ${st.units.length} 体</div>
          <div class="stage-card-diff">${st.difficulty}</div>
        </button>
      `;
    }).join('');

    const bonusHtml =
      engine.bonusCost > 0
        ? `<div class="cost-bonus-chip">🔥 敗北ボーナス +${engine.bonusCost}pt（上限 ${engine.getMaxAllyCost()} / ${D.RULES.MAX_TOTAL_COST}pt）</div>`
        : '';

    const factionTag = engine.isEnemyMonsterArmy()
      ? engine.hasAliveEnemyTarotCaster()
        ? '👹 モンスター軍（術師生存中：太陽以外タロット可）'
        : '👹 モンスター軍（術師不在：敵タロット不可）'
      : '🛡️ 人間部隊（タロット制限なし）';

    if (engine.currentStage) {
      const st = engine.currentStage;
      const bgInfo = D.STAGES.find((b) => b.id === st.stageBg);
      const best = campaignProgress.bestTimes[String(st.number)];
      el.campaignStageInfo.innerHTML = `
        <strong>${st.name}：${st.title}</strong>（${bgInfo ? bgInfo.name : ''} ／ 敵${st.units.length}体）
        ${best ? `<span class="best-time-tag">最短 ${formatTime(best)}</span>` : ''}<br>
        <div class="panel-hint" style="color:#fde68a; margin:2px 0;">${factionTag}</div>
        <span>${st.desc}</span>
        ${bonusHtml}
      `;
    } else {
      el.campaignStageInfo.innerHTML =
        `<strong>フリー対戦モード</strong><br><div class="panel-hint" style="color:#fde68a; margin:2px 0;">${factionTag}</div><span>任意の敵軍プリセットと自由に対戦中です。上のSTAGEボタンを押すと攻略モードに戻れます。</span>${bonusHtml}`;
    }
  }

  function syncHeaderAndTarots() {
    // 現在のステージ表示ピル（敵数・レベルは不要なのでシンプルにステージ名のみ）
    if (engine.currentStage) {
      el.stagePill.textContent = engine.currentStage.name;
      el.stagePill.classList.remove('free');
    } else {
      el.stagePill.textContent = 'フリー';
      el.stagePill.classList.add('free');
    }

    // フェーズ表示と開始/一時停止ボタン
    el.phasePill.className = 'phase-pill';
    if (engine.phase === 'prep') {
      el.phasePill.textContent = '編成フェーズ';
      el.startPauseBtn.textContent = '⚔️ 開戦';
      el.startPauseBtn.disabled = false;
    } else if (engine.phase === 'battle') {
      el.phasePill.textContent = '戦闘中';
      el.phasePill.classList.add('battle');
      el.startPauseBtn.textContent = '⏸ 一時停止';
      el.startPauseBtn.disabled = false;
    } else if (engine.phase === 'pause') {
      el.phasePill.textContent = '一時停止';
      el.phasePill.classList.add('pause');
      el.startPauseBtn.textContent = '▶ 再開';
      el.startPauseBtn.disabled = false;
    } else {
      el.phasePill.textContent = engine.winner === 'ally' ? '勝利！' : '敗北';
      el.startPauseBtn.textContent = '🛠️ 編成へ';
      el.startPauseBtn.disabled = false;
    }

    // プリセット変更は prep 中のみ
    const isPrep = engine.phase === 'prep';
    el.allyPresetSelect.disabled = !isPrep;
    el.enemyPresetSelect.disabled = !isPrep;
    el.loadDeckBtn.disabled = !isPrep;
    el.allyPresetSelect.value = engine.allyPresetId;
    el.enemyPresetSelect.value = engine.enemyPresetId;

    // 陣形とコスト（上部バーが絶対に2段にならないコンパクト表記・敗北ボーナス時は黄金ハイライト）
    const maxAllyCost = engine.getMaxAllyCost();
    el.allyFormationName.textContent = `${engine.allyFormation.icon} ${engine.allyFormation.name}`;
    el.enemyFormationName.textContent = `${engine.enemyFormation.icon} ${engine.enemyFormation.name}`;
    el.allyCostBadge.textContent = `${engine.getTeamCost('ally')}/${maxAllyCost}`;
    el.allyCostBadge.classList.toggle('boosted', engine.bonusCost > 0);
    el.allyCostBadge.title =
      engine.bonusCost > 0
        ? `採用コスト上限 ${maxAllyCost}pt（基本${D.RULES.MAX_COST}pt ＋ 敗北ボーナス+${engine.bonusCost}pt ／ 最大${D.RULES.MAX_TOTAL_COST}pt）`
        : `採用コスト上限 ${D.RULES.MAX_COST}pt（敗北ごとに+1pt、最大${D.RULES.MAX_TOTAL_COST}pt）`;
    const enemyCanTarot = engine.hasAliveEnemyTarotCaster ? engine.hasAliveEnemyTarotCaster() : true;
    el.enemyManaMini.textContent = enemyCanTarot ? `MP ${engine.mana.enemy.toFixed(1)}` : 'MP 封印';
    el.enemyManaMini.style.opacity = enemyCanTarot ? '1' : '0.52';
    el.enemyManaMini.title = engine.isEnemyMonsterArmy()
      ? enemyCanTarot
        ? 'モンスター術師（10/17/18）生存中：THE SUN 以外のタロットを発動可能'
        : 'モンスター術師（10/17/18）が戦場にいないため敵タロット封印中'
      : '人間部隊：THE SUN を含む全タロットを制限なく発動可能';

    // タイマー＆オーバードライブ
    el.battleTimer.textContent = formatTime(engine.simTime);
    el.overtimeTag.classList.toggle('hidden', !engine.overtimeActive);
    el.speedBtn.textContent = `${engine.battleSpeed}x`;

    // タロットマナとアイコン点灯
    const allyMana = engine.mana.ally;
    el.manaValue.textContent = `${allyMana.toFixed(1)}`;
    el.manaFill.style.width = `${(allyMana / D.RULES.MANA_MAX) * 100}%`;
    const baseRate =
      D.RULES.MANA_RATE_BASE + (engine.allyFormation.id === 'cross' ? D.RULES.MANA_RATE_CROSS_BONUS : 0);
    const totalRate = baseRate * (engine.overtimeActive ? 2 : 1);
    el.manaRateText.textContent = `+${totalRate.toFixed(2)}/s`;

    el.tarotCards.querySelectorAll('[data-tarot]').forEach((btn) => {
      const canCast = engine.canCastTarot('ally', btn.dataset.tarot);
      btn.disabled = !canCast;
      btn.classList.toggle('ready', canCast);
    });

    // 自軍チェインバッジ
    const ch = engine.chain.ally;
    if (ch.count >= 2 && engine.phase === 'battle') {
      const mult = 1 + 0.1 * (ch.count - 1);
      el.allyChainNum.textContent = ch.count;
      el.allyChainMult.textContent = `×${mult.toFixed(2)}`;
      el.allyChainBadge.classList.remove('hidden');
    } else {
      el.allyChainBadge.classList.add('hidden');
    }

    // 敵タロット予兆バナー
    if (engine.enemyTarotPending && engine.phase === 'battle') {
      const remain = Math.max(0, engine.enemyTarotPending.castAt - engine.simTime);
      const t = engine.enemyTarotPending.tarot;
      el.enemyWarningText.textContent = `敵アルカナ発動予兆！ ${t.icon} ${t.name}（${remain.toFixed(1)}秒後）`;
      el.enemyWarningBanner.classList.remove('hidden');
    } else {
      el.enemyWarningBanner.classList.add('hidden');
    }
  }

  /**
   * 選択されたマス／ユニットの詳細インスペクタを描画
   */
  function syncInspector() {
    if (engine.phase !== 'prep') moveMode = false;
    renderer.selectedTile = selectedTile;
    renderer.moveMode = moveMode;

    if (!selectedTile) {
      el.inspectorHeading.textContent = '🔍 ユニット・マス詳細';
      el.inspectorSubHint.textContent = '未選択（マスをクリック）';
      el.inspectorBody.innerHTML =
        '<p class="inspector-empty">戦場の自軍・敵軍キャラや空きマスをクリックすると詳細が表示されます。<br>・同じキャラを再クリック：選択解除<br>・ドラッグ＆ドロップ／移動ボタン：配置入替</p>';
      return;
    }

    const { team, col, row } = selectedTile;
    const unit = engine.getUnitAt(team, col, row, true);
    const posLabel = `${team === 'ally' ? '自軍' : '敵軍'}・${D.COL_LABELS[col]}（${D.ROW_LABELS[row]}）`;
    el.inspectorSubHint.textContent = posLabel;

    // ユニットがいる場合：詳細＆属性変更＆移動＆除隊
    if (unit) {
      const role = D.ROLES[unit.roleId];
      const mon = unit.monsterId && D.MONSTERS ? D.MONSTERS[unit.monsterId] : null;
      const tierInfo = mon && D.MONSTER_TIERS ? D.MONSTER_TIERS[mon.tier] : null;
      const elem = D.ELEMENTS[unit.elem];
      const eff = engine.getEffectiveStats(unit);
      const activeSkill = engine.getUnitSkill(unit);

      el.inspectorHeading.textContent = mon
        ? `${elem.icon} ${unit.name}（${tierInfo ? tierInfo.badge : ''}・コスト${unit.cost}）`
        : `${elem.icon} ${unit.name}（コスト${unit.cost}）`;

      const statusChips = Object.keys(unit.statuses)
        .map((sid) => {
          const info = D.AILMENTS[sid];
          return info ? `<span class="skill-tag">${info.icon}${info.name} ${unit.statuses[sid].remaining.toFixed(1)}s</span>` : '';
        })
        .join(' ');

      // 固有属性＆相性・耐性ボックス（自軍・敵軍ともにロール固定属性／大型4マス表示）
      const largeBadgeHtml =
        unit.tileSpan === 2
          ? `<div class="monster-large-pill" style="margin-top:4px;">🦖 大型4マス占有・能力通常比3.0倍</div>`
          : '';
      const elemTraitBox = `
        <div class="fixed-elem-box" style="border-color:${elem.color}66;">
          <strong style="color:${elem.color};">🔒 役割固定属性：${elem.icon} ${elem.name}属性</strong>
          <div class="panel-hint" style="color:#e2e8f0; margin-top:2px;">${elem.trait || ''}</div>
          ${largeBadgeHtml}
        </div>
      `;

      let editSection = '';
      if (engine.phase === 'prep' && team === 'ally') {
        editSection = `
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:6px; margin-top:2px;">
            <button type="button" class="btn btn-xs ${moveMode ? 'btn-accent' : 'btn-primary'}" id="toggleMoveModeBtn">
              ${moveMode ? '🔀 移動先マスをクリック（解除）' : '🔀 位置を移動・入替'}
            </button>
            <button type="button" class="btn btn-xs btn-danger" id="dismissUnitBtn">除隊（+${unit.cost}pt）</button>
          </div>
          <div class="panel-hint">※同じキャラを再クリックで選択解除／ドラッグでも入替できます</div>
        `;
      }

      // 他の列に移動した場合のスキル変化プレビュー（敵の列制限による待機列も明記）
      const canActNow = engine.canUnitAct ? engine.canUnitAct(unit) : true;
      const reqColText =
        unit.team === 'enemy' && (unit.roleId === 'knight' || unit.roleId === 'paladin')
          ? '最前列'
          : unit.team === 'enemy' && unit.roleId === 'blader'
          ? '前列・中列'
          : '';
      const colSkillsHtml = [2, 1, 0]
        .map((c) => {
          const sk = role.skills[c];
          const isCurrent = c === unit.col;
          const canHere = engine.canUnitActAtCol ? engine.canUnitActAtCol(unit, c) : true;
          if (!canHere) {
            return `<div style="font-size:0.71rem; color:${isCurrent ? '#fca5a5' : '#64748b'};">
              ${isCurrent ? '▶ ' : '・'}${D.COL_LABELS[c]}：<strong>攻撃不可（待機）</strong> [${reqColText}へ移動で攻撃可]
            </div>`;
          }
          return `<div style="font-size:0.71rem; color:${isCurrent ? '#fef08a' : '#94a3b8'};">
            ${isCurrent ? '▶ ' : '・'}${D.COL_LABELS[c]}：<strong>${sk.name}</strong> [${sk.tag}]
          </div>`;
        })
        .join('');

      const activeSkillHeadHtml = canActNow
        ? `<strong>発動スキル：${activeSkill.name}</strong><span class="skill-tag">${activeSkill.tag}</span>`
        : `<strong style="color:#fca5a5;">⏸ 待機中（攻撃不可）</strong><span class="skill-tag">射程外</span>`;
      const activeSkillDescHtml = canActNow
        ? activeSkill.desc
        : `この兵種は${reqColText}に配置・前進した時のみ攻撃を開始します。`;

      const portraitSrc = mon ? mon.sprite : role.sprite;
      const subMetaLabel = mon
        ? `${tierInfo ? tierInfo.badge : ''}・対ロール：${role.jobIcon || ''}${role.name} ｜ HP ${unit.hp}/${unit.maxHp}${unit.shield > 0 ? ` (+${unit.shield})` : ''}`
        : `${role.raceGender || ''} ｜ HP ${unit.hp}/${unit.maxHp}${unit.shield > 0 ? ` (+${unit.shield})` : ''}`;

      el.inspectorBody.innerHTML = `
        <div class="unit-header-box">
          <div style="display:flex; align-items:center; gap:9px;">
            <img class="unit-portrait" src="${portraitSrc}" alt="${unit.name}" />
            <div>
              <div class="unit-name-lg">${elem.icon}${role.jobIcon || ''} ${unit.name}</div>
              <div class="unit-sub-meta">${subMetaLabel}</div>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <div class="cost-pill">${D.COL_LABELS[unit.col]}</div>
            <button type="button" class="btn btn-xs btn-ghost" id="deselectBtn" title="選択を解除">✕ 解除</button>
          </div>
        </div>
        <div class="stat-mini-grid">
          <div class="stat-pill"><span>ATK</span><strong>${Math.round(eff.atk)}</strong></div>
          <div class="stat-pill"><span>DEF</span><strong>${Math.round(eff.def)}</strong></div>
          <div class="stat-pill"><span>SPD</span><strong>${Math.round(eff.spd)}</strong></div>
        </div>
        <div class="skill-box">
          <div class="skill-box-head">
            ${activeSkillHeadHtml}
          </div>
          <div style="font-size:0.74rem; color:#e2e8f0;">${activeSkillDescHtml}</div>
        </div>
        <div style="display:flex; flex-direction:column; gap:2px;">${colSkillsHtml}</div>
        ${elemTraitBox}
        ${statusChips ? `<div style="display:flex; flex-wrap:wrap; gap:4px;">${statusChips}</div>` : ''}
        ${editSection}
      `;

      // 選択解除・移動モード切替・除隊のイベント登録
      const deselectBtn = document.getElementById('deselectBtn');
      if (deselectBtn) {
        deselectBtn.addEventListener('click', () => {
          sound.playUiClick();
          selectedTile = null;
          moveMode = false;
          syncInspector();
        });
      }

      const toggleMoveBtn = document.getElementById('toggleMoveModeBtn');
      if (toggleMoveBtn) {
        toggleMoveBtn.addEventListener('click', () => {
          sound.playUiClick();
          moveMode = !moveMode;
          if (moveMode) showToast('移動したい自軍マスをクリックしてください');
          syncInspector();
        });
      }

      const dismissBtn = document.getElementById('dismissUnitBtn');
      if (dismissBtn) {
        dismissBtn.addEventListener('click', () => {
          sound.playUiClick();
          const res = engine.dismissAlly(unit.id);
          if (!res.ok) {
            showToast(res.reason);
          } else {
            selectedTile = null;
            moveMode = false;
            showToast(`${unit.name}を除隊しました（コスト+${unit.cost}pt）`);
          }
          syncAllUI();
        });
      }
      return;
    }

    // 空きマスの場合：自軍かつ prep 中なら採用パネルを表示
    if (team === 'ally' && engine.phase === 'prep') {
      const maxCost = engine.getMaxAllyCost();
      const remainCost = maxCost - engine.getTeamCost('ally');
      const count = engine.getTeamUnits('ally', false).length;
      el.inspectorHeading.textContent = `➕ ユニット採用（残り ${remainCost} pt）`;
      const bonusNote =
        engine.bonusCost > 0
          ? `<div class="cost-bonus-chip" style="margin-top:0; margin-bottom:2px;">🔥 敗北ボーナス +${engine.bonusCost}pt 適用中（上限 ${maxCost}pt）</div>`
          : '';

      const cards = D.ROLE_ORDER.map((rid) => {
        const r = D.ROLES[rid];
        const eInfo = D.ELEMENTS[r.defaultElem];
        const disabled = r.cost > remainCost || count >= D.RULES.MAX_UNITS;
        return `
          <button type="button" class="recruit-btn" data-recruit="${rid}" ${disabled ? 'disabled' : ''}>
            <div class="recruit-top-row">
              <img class="recruit-thumb" src="${r.sprite}" alt="${r.name}" />
              <div style="flex:1; min-width:0;">
                <div class="recruit-head">
                  <span>${eInfo.icon} ${r.name}</span>
                  <span style="color:#facc15;">${r.cost}pt</span>
                </div>
                <div class="recruit-meta">${r.raceGender || ''}</div>
                <div class="recruit-meta">HP${r.hp} / ATK${r.atk}</div>
              </div>
            </div>
            <div class="recruit-meta">${D.COL_LABELS[col]}：${r.skills[col].name}</div>
          </button>
        `;
      }).join('');

      el.inspectorBody.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span class="panel-hint">この空きマス（${D.COL_LABELS[col]}）に採用するロールを選択</span>
          <button type="button" class="btn btn-xs btn-ghost" id="deselectBtn">✕ 解除</button>
        </div>
        ${bonusNote}
        <div class="recruit-grid">${cards}</div>
      `;

      const deselectBtn = document.getElementById('deselectBtn');
      if (deselectBtn) {
        deselectBtn.addEventListener('click', () => {
          sound.playUiClick();
          selectedTile = null;
          moveMode = false;
          syncInspector();
        });
      }

      el.inspectorBody.querySelectorAll('[data-recruit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sound.playUiClick();
          const res = engine.recruitAlly(btn.dataset.recruit, col, row);
          if (!res.ok) {
            showToast(res.reason);
          } else {
            // 強制前進で列が変わった場合、採用ユニットの実際のマスを追従選択する
            selectedTile = { team: 'ally', col: res.unit.col, row: res.unit.row };
            moveMode = false;
            showToast(`${res.unit.name}を部隊に採用しました！`);
          }
          syncAllUI();
        });
      });
    } else {
      el.inspectorHeading.textContent = '空きマス';
      el.inspectorBody.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <p class="inspector-empty" style="padding:0;">このマス（${posLabel}）には生存ユニットがいません。</p>
          <button type="button" class="btn btn-xs btn-ghost" id="deselectBtn">✕ 解除</button>
        </div>
      `;
      const deselectBtn = document.getElementById('deselectBtn');
      if (deselectBtn) {
        deselectBtn.addEventListener('click', () => {
          sound.playUiClick();
          selectedTile = null;
          moveMode = false;
          syncInspector();
        });
      }
    }
  }

  function syncAllUI() {
    syncCampaignPanel();
    syncTacticButtons();
    syncHeaderAndTarots();
    syncInspector();
  }

  // -----------------------------------------------------------------
  // Canvas ポインター操作（選択・再クリック解除・移動モード・ドラッグ入替）
  // -----------------------------------------------------------------

  function isSameTile(a, b) {
    return Boolean(a && b && a.team === b.team && a.col === b.col && a.row === b.row);
  }

  canvas.addEventListener('pointerdown', (e) => {
    sound.unlock();
    const pt = renderer.clientToLogical(e.clientX, e.clientY);
    const hit = renderer.screenToTile(pt.x, pt.y, engine);
    dragStart = {
      clientX: e.clientX,
      clientY: e.clientY,
      tile: hit,
      dragging: false
    };
  });

  canvas.addEventListener('pointermove', (e) => {
    const pt = renderer.clientToLogical(e.clientX, e.clientY);
    renderer.hoverTile = renderer.screenToTile(pt.x, pt.y, engine);

    if (dragStart && engine.phase === 'prep' && dragStart.tile && dragStart.tile.team === 'ally') {
      const dist = Math.hypot(e.clientX - dragStart.clientX, e.clientY - dragStart.clientY);
      const srcUnit = engine.getUnitAt('ally', dragStart.tile.col, dragStart.tile.row, false);
      if (srcUnit && dist >= 10) {
        dragStart.dragging = true;
        renderer.dragFromTile = dragStart.tile;
        renderer.dragPointer = pt;
      }
    }
  });

  canvas.addEventListener('pointerleave', () => {
    renderer.hoverTile = null;
    renderer.dragFromTile = null;
    renderer.dragPointer = null;
    dragStart = null;
  });

  canvas.addEventListener('pointerup', (e) => {
    const pt = renderer.clientToLogical(e.clientX, e.clientY);
    const hit = renderer.screenToTile(pt.x, pt.y, engine);
    const prevDrag = dragStart;
    dragStart = null;
    renderer.dragFromTile = null;
    renderer.dragPointer = null;

    // 1. ドラッグ＆ドロップ完了による配置入替
    if (prevDrag && prevDrag.dragging && engine.phase === 'prep') {
      if (hit && hit.team === 'ally' && !isSameTile(prevDrag.tile, hit)) {
        const srcUnit = engine.getUnitAt('ally', prevDrag.tile.col, prevDrag.tile.row, false);
        if (srcUnit) {
          sound.playUiClick();
          engine.moveOrSwapAlly(prevDrag.tile.col, prevDrag.tile.row, hit.col, hit.row);
          selectedTile = { team: 'ally', col: srcUnit.col, row: srcUnit.row };
          moveMode = false;
          showToast(`${srcUnit.name}の位置を変更しました`);
          syncAllUI();
        }
      }
      return;
    }

    // 2. 盤面の余白クリック → 選択解除
    if (!hit) {
      if (selectedTile) {
        sound.playUiClick();
        selectedTile = null;
        moveMode = false;
        syncInspector();
      }
      return;
    }

    sound.playUiClick();

    // 3. 同じマス（同じキャラ）を再クリック → 選択解除！
    if (isSameTile(selectedTile, hit)) {
      selectedTile = null;
      moveMode = false;
      syncInspector();
      return;
    }

    // 4. 移動・入替モードON中に別の自軍マスをクリック → 移動・位置入替を実行！
    if (
      engine.phase === 'prep' &&
      moveMode &&
      selectedTile &&
      selectedTile.team === 'ally' &&
      hit.team === 'ally'
    ) {
      const selectedUnit = engine.getUnitAt('ally', selectedTile.col, selectedTile.row, false);
      if (selectedUnit) {
        engine.moveOrSwapAlly(selectedTile.col, selectedTile.row, hit.col, hit.row);
        selectedTile = { team: 'ally', col: selectedUnit.col, row: selectedUnit.row };
        moveMode = false;
        showToast(`${selectedUnit.name}の位置を変更しました`);
        syncAllUI();
        return;
      }
    }

    // 5. 通常クリック → クリックしたキャラ／空きマスを素直に選択し、詳細タブを表示！
    selectedTile = hit;
    moveMode = false;
    switchSideTab('inspector');
    syncInspector();
  });

  // -----------------------------------------------------------------
  // 各種ボタン操作（開戦・一時停止・リセット・速度・音・保存・図鑑）
  // -----------------------------------------------------------------

  function syncVictoryPreviewBtn() {
    const track = sound.getCurrentTrack();
    if (el.victoryPreviewBtn) {
      const playingVictory = track === 'victory';
      el.victoryPreviewBtn.textContent = playingVictory ? '⏹ 停止' : '🎺 勝利曲';
      el.victoryPreviewBtn.title = playingVictory ? '再生中の勝利ファンファーレを停止' : '勝利ファンファーレを試聴';
    }
    if (el.battleBgmBtn) {
      const inBattle = engine.phase === 'battle' || engine.phase === 'pause';
      if (inBattle) {
        const bgmOn = sound.isBgmEnabled() && !sound.muted;
        el.battleBgmBtn.textContent = bgmOn ? '🎵 BGM ON' : '🎵 BGM OFF';
        el.battleBgmBtn.title = bgmOn ? '戦闘BGMをOFFにする' : '戦闘BGMをONにする';
      } else {
        const playingBattle = track === 'battle';
        el.battleBgmBtn.textContent = playingBattle ? '⏹ 停止' : '🎵 戦闘曲';
        el.battleBgmBtn.title = playingBattle ? '試聴中の戦闘BGMを停止' : '戦闘BGMを試聴';
      }
    }
  }

  el.startPauseBtn.addEventListener('click', () => {
    sound.unlock();
    sound.playUiClick();
    if (engine.phase === 'prep') {
      engine.startBattle();
      sound.playBattleBgm();
    } else if (engine.phase === 'battle' || engine.phase === 'pause') {
      engine.togglePause();
      sound.setMusicDucked(engine.phase === 'pause');
    } else if (engine.phase === 'result') {
      sound.stopMusic();
      el.resultModal.classList.add('hidden');
      engine.resetToPrep();
    }
    syncAllUI();
    syncVictoryPreviewBtn();
  });

  el.resetBtn.addEventListener('click', () => {
    sound.stopMusic();
    sound.playUiClick();
    engine.resetToPrep();
    el.resultModal.classList.add('hidden');
    pushLog('↺ 編成フェーズへリセットしました', 'system');
    syncAllUI();
    syncVictoryPreviewBtn();
  });

  el.speedBtn.addEventListener('click', () => {
    sound.playUiClick();
    const spd = engine.cycleSpeed();
    el.speedBtn.textContent = `${spd}x`;
    showToast(`戦闘スピード：${spd}x`);
  });

  if (el.battleBgmBtn) {
    el.battleBgmBtn.addEventListener('click', () => {
      sound.unlock();
      const inBattle = engine.phase === 'battle' || engine.phase === 'pause';
      if (inBattle) {
        // 戦闘中はBGMのON/OFF切替
        if (sound.muted) {
          sound.setMuted(false);
          el.muteBtn.textContent = '🔊 音 ON';
        }
        const nextOn = !sound.isBgmEnabled();
        sound.setBgmEnabled(nextOn);
        if (nextOn) {
          sound.playBattleBgm();
          if (engine.phase === 'pause') sound.setMusicDucked(true);
          showToast('🎵 戦闘BGMをONにしました');
        } else {
          showToast('🎵 戦闘BGMをOFFにしました（効果音は鳴ります）');
        }
      } else {
        // 編成画面ではワンクリック試聴／停止
        if (sound.getCurrentTrack() === 'battle') {
          sound.stopMusic();
          showToast('⏹ 戦闘BGMを停止しました');
        } else {
          if (sound.muted) {
            sound.setMuted(false);
            el.muteBtn.textContent = '🔊 音 ON';
          }
          sound.playBattleBgm(true);
          showToast('🎵 FF調シンフォニック戦闘BGMを試聴中（もう一度押すと停止）');
        }
      }
      syncVictoryPreviewBtn();
    });
  }

  if (el.victoryPreviewBtn) {
    el.victoryPreviewBtn.addEventListener('click', () => {
      sound.unlock();
      if (sound.getCurrentTrack() === 'victory') {
        sound.stopMusic();
        syncVictoryPreviewBtn();
        showToast('⏹ 勝利ファンファーレを停止しました');
      } else {
        if (sound.muted) {
          sound.setMuted(false);
          el.muteBtn.textContent = '🔊 音 ON';
        }
        sound.playVictory();
        syncVictoryPreviewBtn();
        showToast('🎺 オーケストラ勝利ファンファーレを試聴中（もう一度押すと停止）');
      }
    });
  }

  el.muteBtn.addEventListener('click', () => {
    const muted = sound.toggleMute();
    el.muteBtn.textContent = muted ? '🔇 音 OFF' : '🔊 音 ON';
    if (!muted && (engine.phase === 'battle' || engine.phase === 'pause') && sound.isBgmEnabled()) {
      sound.playBattleBgm();
      if (engine.phase === 'pause') sound.setMusicDucked(true);
    }
    syncVictoryPreviewBtn();
    if (!muted) sound.playUiClick();
  });

  // マイ部隊セーブ＆ロード（LocalStorage）
  el.saveDeckBtn.addEventListener('click', () => {
    sound.playUiClick();
    try {
      localStorage.setItem(DECK_STORAGE_KEY, JSON.stringify(engine.exportAllySpec()));
      showToast('💾 現在の自軍編成を保存しました！');
    } catch {
      showToast('保存できませんでした（ブラウザ設定をご確認ください）');
    }
  });

  el.loadDeckBtn.addEventListener('click', () => {
    sound.playUiClick();
    try {
      const raw = localStorage.getItem(DECK_STORAGE_KEY);
      if (!raw) {
        showToast('保存されたマイ部隊がまだありません');
        return;
      }
      const ok = engine.loadCustomAllySpec(JSON.parse(raw));
      if (ok) {
        showToast('📂 保存したマイ部隊を読み込みました！');
        syncAllUI();
      } else {
        showToast(`読み込み不可（現在の採用コスト上限 ${engine.getMaxAllyCost()}pt を超えています等）`);
      }
    } catch {
      showToast('保存データの読み込みに失敗しました');
    }
  });

  // -----------------------------------------------------------------
  // 陣形・属性連携コンボ・18列スキル図鑑モーダル
  // -----------------------------------------------------------------

  function openCodex(tabName = 'formations') {
    activeCodexTab = tabName;
    el.codexModal.classList.remove('hidden');
    renderCodex();
  }

  function renderCodex() {
    el.codexTabs.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeCodexTab);
    });

    if (activeCodexTab === 'formations') {
      const allyCount = engine.getTeamUnits('ally', false).length;
      const rowLabelsShort = ['前', '中', '後']; // 上の行から col=2(前衛), col=1(中衛), col=0(後衛)

      const cards = D.FORMATIONS.map((f, idx) => {
        const isCurrent = engine.allyFormation.id === f.id;
        // 3×3 プレビューマス生成（上が前衛 col=2 → 真ん中が中衛 col=1 → 下が後衛 col=0）
        const reqSlots = f.previewSlots || [];
        const optSlots = f.optionalSlots || [];
        let gridRowsHtml = '';
        for (let visualRow = 0; visualRow < 3; visualRow++) {
          const col = 2 - visualRow; // 0行目=前衛(col=2), 1行目=中衛(col=1), 2行目=後衛(col=0)
          gridRowsHtml += `<span class="mini-row-label ${col === 2 ? 'front' : ''}">${rowLabelsShort[visualRow]}</span>`;
          for (let r = 0; r < 3; r++) {
            const isReq = reqSlots.some((s) => s.col === col && s.row === r);
            const isOpt = !isReq && optSlots.some((s) => s.col === col && s.row === r);
            const styleAttr = isReq ? `style="background:${f.color}; border-color:#ffffff;"` : '';
            const cls = isReq ? 'filled' : isOpt ? 'optional' : '';
            const tip = `${D.COL_LABELS[col]}・${D.ROW_LABELS[r]}${isReq ? '（必須）' : isOpt ? '（前衛維持用）' : ''}`;
            gridRowsHtml += `<div class="mini-cell ${cls}" ${styleAttr} title="${tip}"></div>`;
          }
        }

        const canApply = engine.phase === 'prep' && allyCount >= f.minUnits;
        return `
          <div class="codex-card ${isCurrent ? 'current' : ''}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
              <strong style="color:${f.color}; font-size:0.95rem;">#${idx + 1} ${f.icon} ${f.name}</strong>
              <div style="display:flex; align-items:center; gap:4px;">
                <span class="unit-count-badge">${f.unitBadge}</span>
                ${isCurrent ? '<span class="skill-tag">発動中</span>' : ''}
              </div>
            </div>
            <div style="display:flex; gap:12px; align-items:flex-start;">
              <div class="mini-formation-wrap">
                <div class="mini-front-caption">▲ 前（敵側）</div>
                <div class="mini-grid-3x3">${gridRowsHtml}</div>
              </div>
              <div style="font-size:0.75rem; color:#cbd5e1; line-height:1.48; flex:1;">
                <div><strong>条件：</strong>${f.condition}</div>
                <div style="color:#fef08a; margin-top:2px;"><strong>効果：</strong>${f.bonus}</div>
                <div style="color:#94a3b8; font-size:0.71rem; margin-top:4px;">${f.detail}</div>
              </div>
            </div>
            <button type="button" class="btn btn-sm ${canApply ? 'btn-primary' : 'btn-secondary'}" data-apply-form="${f.id}" ${canApply ? '' : 'disabled'}>
              ${engine.phase !== 'prep' ? '編成中のみ自動配置可' : allyCount < f.minUnits ? `最低${f.minUnits}体必要（現在${allyCount}体）` : '✨ この陣形をワンクリック自動配置'}
            </button>
          </div>
        `;
      }).join('');

      el.codexContent.innerHTML = `
        <div class="formation-guide-banner">
          <strong>▲ 上が「前（前衛／敵のいる方向）」</strong>・真ん中が「中衛」・下が「後衛」です。<br>
          <span>※色付きのマスが成立条件となる必須配置（3体〜5体）、点線枠は空白列の強制前進を防ぐための前衛枠です。複数成立時は番号が若い陣形が優先されます。</span>
        </div>
        <div class="codex-grid">${cards}</div>
      `;

      el.codexContent.querySelectorAll('[data-apply-form]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sound.playUiClick();
          const res = engine.applyFormationToAlly(btn.dataset.applyForm);
          if (!res.ok) {
            showToast(res.reason);
          } else {
            showToast(`陣形【${res.formation.name}】を適用しました！`);
            el.codexModal.classList.add('hidden');
            syncAllUI();
          }
        });
      });
    } else if (activeCodexTab === 'combos') {
      // 6属性＋特殊の状態異常リスト
      const ailmentOrder = [
        { elem: 'fire',      id: 'burn',     title: '火：燃焼',   time: '6秒', effect: '1秒毎スリップ (最大HP3.5%, 最低8)' },
        { elem: 'wind',      id: 'blind',    title: '風：盲目',   time: '6秒', effect: '命中率 -35% (攻撃MISS発生)' },
        { elem: 'ice',       id: 'freeze',   title: '氷：氷結',   time: '6秒', effect: 'ATB行動ゲージ速度 -40%' },
        { elem: 'lightning', id: 'paralyze', title: '雷：麻痺',   time: '6秒', effect: '行動時35%で行動不能＋0.8秒スタン' },
        { elem: 'dark',      id: 'poison',   title: '闇：毒',     time: '7秒', effect: '防御力 DEF -30%' },
        { elem: 'light',     id: 'holySeal', title: '光：聖印',   time: '7秒', effect: '対闇:全能力-25%＆命中-20% / 他:連携起点' },
        { elem: null,        id: 'shatter',  title: '特殊：砕氷', time: '5秒', effect: '防御力 DEF -20% (感電砕氷で付与)' }
      ];

      const ailmentRowsHtml = ailmentOrder
        .map((row) => {
          const info = D.AILMENTS[row.id];
          const elInfo = row.elem ? D.ELEMENTS[row.elem] : null;
          const color = elInfo ? elInfo.color : info.color;
          return `
            <div class="ailment-row">
              <span class="ailment-name" style="color:${color};">${info.icon} ${row.title} <small>(${row.time})</small></span>
              <span class="ailment-effect">${row.effect}</span>
            </div>
          `;
        })
        .join('');

      // 7種の連携コンボをアイコン式でわかりやすく図解
      const comboVisuals = [
        {
          name: '🔥 烈火拡散',
          mult: '×1.40',
          color: '#ff7849',
          left: '🔥 燃焼(火)',
          leftColor: '#ff6b4a',
          right: '🌪️ 風攻撃',
          rightColor: '#34d399',
          effect: '隣接タイルへ36ダメ拡散＆燃焼付与'
        },
        {
          name: '⚡ 感電砕氷',
          mult: '×1.50',
          color: '#facc15',
          left: '❄️ 氷結(氷)',
          leftColor: '#38bdf8',
          right: '⚡ 雷攻撃',
          rightColor: '#facc15',
          effect: '確定で麻痺＆砕氷(DEFさらに-20%)'
        },
        {
          name: '❄️ 極寒暴風',
          mult: '×1.35',
          color: '#38bdf8',
          left: '💨 盲目(風)',
          leftColor: '#34d399',
          right: '❄️ 氷攻撃',
          rightColor: '#38bdf8',
          effect: '敵全体へ氷結(行動遅延)を拡散'
        },
        {
          name: '💥 過負荷爆轟',
          mult: '×1.45',
          color: '#fb923c',
          left: '🔥 燃焼(火)',
          leftColor: '#ff6b4a',
          right: '⚡ 雷攻撃',
          rightColor: '#facc15',
          effect: '対象のATBゲージを35%押し戻す'
        },
        {
          name: '☠️ 瘴気爆燃',
          mult: '×1.45',
          color: '#c084fc',
          left: '☠️ 毒(闇)',
          leftColor: '#c084fc',
          right: '🔥/⚡/🌪️',
          rightColor: '#fb923c',
          effect: '固定42の瘴気爆発ダメージを追加'
        },
        {
          name: '✨ 聖光浄化',
          mult: '×1.50 (対闇×1.75)',
          color: '#fde68a',
          left: '✨ 聖印(光)',
          leftColor: '#fde68a',
          right: '🔥🌪️⚡❄️🌑',
          rightColor: '#e2e8f0',
          effect: '攻撃者(38)＆最低HP味方(45)を回復'
        },
        {
          name: '🌟 属性共鳴',
          mult: '×1.25',
          color: '#a5b4fc',
          left: '状態異常',
          leftColor: '#94a3b8',
          right: '異なる属性',
          rightColor: '#a5b4fc',
          effect: '上記以外の異属性追撃で汎用共鳴ボーナス'
        }
      ];

      const comboCards = comboVisuals
        .map(
          (c) => `
          <div class="combo-card" style="border-color:${c.color}66;">
            <div class="combo-card-head">
              <strong style="color:${c.color};">${c.name}</strong>
              <span class="combo-mult-pill" style="background:${c.color}24; color:${c.color}; border-color:${c.color}88;">${c.mult}</span>
            </div>
            <div class="combo-formula">
              <span class="elem-chip" style="border-color:${c.leftColor}; color:${c.leftColor};">${c.left}</span>
              <span class="formula-op">＋</span>
              <span class="elem-chip" style="border-color:${c.rightColor}; color:${c.rightColor};">${c.right}</span>
            </div>
            <div class="combo-effect-text">▶ ${c.effect}</div>
          </div>
        `
        )
        .join('');

      // 6属性相性SVGチャート（左：4属性じゃんけんループ、右：光＝全耐性 / 闇＝対光以外攻撃+20%）
      const elemChartSvg = `
        <svg class="elem-chart-svg" viewBox="0 0 380 202" role="img" aria-label="6属性相性チャート">
          <defs>
            <marker id="arrowGold" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#facc15" />
            </marker>
            <marker id="arrowLight" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#fde68a" />
            </marker>
            <marker id="arrowPurple" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#c084fc" />
            </marker>
          </defs>

          <!-- 4属性じゃんけんループ矢印：火 → 風 → 雷 → 氷 → 火 -->
          <line x1="86" y1="48" x2="152" y2="48" stroke="#facc15" stroke-width="2.4" marker-end="url(#arrowGold)" />
          <line x1="184" y1="78" x2="184" y2="122" stroke="#facc15" stroke-width="2.4" marker-end="url(#arrowGold)" />
          <line x1="154" y1="152" x2="88" y2="152" stroke="#facc15" stroke-width="2.4" marker-end="url(#arrowGold)" />
          <line x1="56" y1="122" x2="56" y2="78" stroke="#facc15" stroke-width="2.4" marker-end="url(#arrowGold)" />

          <!-- ループ中央ラベル -->
          <text x="120" y="96" text-anchor="middle" fill="#fef08a" font-size="11" font-weight="800">有利 +20%</text>
          <text x="120" y="111" text-anchor="middle" fill="#94a3b8" font-size="9.5">不利 -20%＆耐性UP</text>

          <!-- 闇 → 4属性へ攻撃 +20% -->
          <line x1="286" y1="152" x2="218" y2="152" stroke="#c084fc" stroke-width="2.4" marker-end="url(#arrowPurple)" />
          <text x="252" y="142" text-anchor="middle" fill="#e9d5ff" font-size="9.5" font-weight="800">光以外へ +20%</text>

          <!-- 闇 → 光は阻まれる（被ダメ -20%） -->
          <line x1="316" y1="122" x2="316" y2="78" stroke="#fde68a" stroke-width="2" stroke-dasharray="4,3" marker-end="url(#arrowLight)" />
          <text x="348" y="98" text-anchor="middle" fill="#fde68a" font-size="9.5" font-weight="800">全属性</text>
          <text x="348" y="110" text-anchor="middle" fill="#fde68a" font-size="9.5" font-weight="800">被ダメ-20%</text>

          <!-- ノード：火（剣士） -->
          <circle cx="56" cy="48" r="26" fill="rgba(255,107,74,0.22)" stroke="#ff6b4a" stroke-width="2.5" />
          <text x="56" y="45" text-anchor="middle" font-size="15">🔥</text>
          <text x="56" y="61" text-anchor="middle" fill="#ffedd5" font-size="10.5" font-weight="800">火・剣士</text>

          <!-- ノード：風（弓兵） -->
          <circle cx="184" cy="48" r="26" fill="rgba(52,211,153,0.22)" stroke="#34d399" stroke-width="2.5" />
          <text x="184" y="45" text-anchor="middle" font-size="15">🌪️</text>
          <text x="184" y="61" text-anchor="middle" fill="#d1fae5" font-size="10.5" font-weight="800">風・弓兵</text>

          <!-- ノード：雷（魔導士） -->
          <circle cx="184" cy="152" r="26" fill="rgba(250,204,21,0.22)" stroke="#facc15" stroke-width="2.5" />
          <text x="184" y="149" text-anchor="middle" font-size="15">⚡</text>
          <text x="184" y="165" text-anchor="middle" fill="#fef9c3" font-size="10.5" font-weight="800">雷・魔導</text>

          <!-- ノード：氷（重戦士） -->
          <circle cx="56" cy="152" r="26" fill="rgba(56,189,248,0.22)" stroke="#38bdf8" stroke-width="2.5" />
          <text x="56" y="149" text-anchor="middle" font-size="15">❄️</text>
          <text x="56" y="165" text-anchor="middle" fill="#e0f2fe" font-size="10.5" font-weight="800">氷・重戦</text>

          <!-- ノード：光（聖騎士・僧侶） -->
          <circle cx="316" cy="48" r="27" fill="rgba(253,230,138,0.25)" stroke="#fde68a" stroke-width="2.8" />
          <text x="316" y="43" text-anchor="middle" font-size="15">✨</text>
          <text x="316" y="59" text-anchor="middle" fill="#fef9c3" font-size="9.5" font-weight="900">光・聖/僧</text>
          <text x="316" y="14" text-anchor="middle" fill="#fde68a" font-size="9.5" font-weight="800">🛡️ 守護特化</text>

          <!-- ノード：闇（TIER 4 幹部・ボスモンスター） -->
          <circle cx="316" cy="152" r="27" fill="rgba(192,132,252,0.25)" stroke="#c084fc" stroke-width="2.8" />
          <text x="316" y="149" text-anchor="middle" font-size="15">🌑</text>
          <text x="316" y="165" text-anchor="middle" fill="#f3e8ff" font-size="9.5" font-weight="900">闇・Tier4</text>
          <text x="316" y="194" text-anchor="middle" fill="#e9d5ff" font-size="9.5" font-weight="800">⚔️ 攻撃特化(対光以外+20%)</text>
        </svg>
      `;

      // チェイン段階バー
      const chainSteps = [1, 2, 3, 4, 5, 6]
        .map((n) => {
          const mult = (1 + 0.1 * (n - 1)).toFixed(2);
          return `<div class="chain-step ${n === 6 ? 'max' : ''}"><span>${n} CHAIN</span><strong>×${mult}</strong></div>`;
        })
        .join('');

      el.codexContent.innerHTML = `
        <div class="elem-top-split">
          <div class="codex-card">
            <strong class="section-heading">✦ 6属性相性チャート（役割固定属性・じゃんけん相性）</strong>
            ${elemChartSvg}
            <div class="panel-hint" style="line-height:1.5; color:#cbd5e1;">
              ・<strong style="color:#fde68a;">✨ 光（味方：聖騎士・僧侶）</strong>：闇を含む全属性から不利とみなされ、<strong>被ダメ -20%</strong> ＆ <strong>全状態異常に高耐性</strong>。<br>
              ・<strong style="color:#e9d5ff;">🌑 闇（敵 TIER 4 モンスター）</strong>：光を除く全属性を有利とみなし、<strong>攻撃 +20%</strong> ＆ <strong>状態異常付与率UP</strong>。<br>
              ・<strong>状態異常耐性</strong>：不利属性からの異常は付与率 <strong>-35%</strong>（<code>RESIST</code>発動＆短縮）、同属性異常は <strong>-50%</strong>、有利属性からは <strong>+25%</strong> 延長！
            </div>
          </div>
          <div class="codex-card">
            <strong class="section-heading">✦ 6属性の状態異常効果（＋特殊）</strong>
            <div class="ailment-list">${ailmentRowsHtml}</div>
          </div>
        </div>

        <div class="codex-card">
          <strong class="section-heading">✦ 属性連携コンボ（状態異常中の敵へ別属性で攻撃すると発動！）</strong>
          <div class="combo-grid">${comboCards}</div>
        </div>

        <div class="codex-card">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <strong class="section-heading">✦ 属性チェインボーナス</strong>
            <span class="panel-hint">5秒以内に「別ユニット」が「別属性」で連続攻撃すると加算！</span>
          </div>
          <div class="chain-step-bar">${chainSteps}</div>
        </div>
      `;
    } else if (activeCodexTab === 'skills') {
      const roleCards = D.ROLE_ORDER.map((rid) => {
        const r = D.ROLES[rid];
        const allyElem = D.ELEMENTS[D.getRoleFixedElem(rid, 'ally')];
        const enemyElem = D.ELEMENTS[D.getRoleFixedElem(rid, 'enemy')];
        const elemBadgeText =
          allyElem.id === enemyElem.id
            ? `${allyElem.icon}${allyElem.name}（両軍共通）`
            : `味方:${allyElem.icon}${allyElem.name} ／ 敵:${enemyElem.icon}${enemyElem.name}`;
        return `
          <div class="codex-card codex-role-card" data-view-role="${rid}" role="button" tabindex="0" title="クリック／タップで高精細イラストを全画面表示">
            <div style="display:flex; align-items:center; gap:10px;">
              <img class="codex-portrait" src="${r.sprite}" alt="${r.name}" />
              <div style="flex:1; min-width:0;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; flex-wrap:wrap;">
                  <strong style="font-size:0.95rem;">${allyElem.icon} ${r.name}（コスト${r.cost}）</strong>
                  <div style="display:flex; align-items:center; gap:4px;">
                    <span class="unit-count-badge">${r.raceGender || ''}</span>
                    <span class="role-zoom-badge">🔍 全画面</span>
                  </div>
                </div>
                <div class="panel-hint" style="margin-top:2px; color:#e2e8f0;">固定属性：${elemBadgeText}</div>
                <div class="panel-hint" style="margin-top:2px;">HP${r.hp} / ATK${r.atk} / DEF${r.def} / SPD${r.spd}</div>
                <div style="font-size:0.73rem; color:#94a3b8; margin-top:2px;">${r.roleNote}</div>
              </div>
            </div>
            ${[2, 1, 0]
              .map(
                (c) => `
              <div style="font-size:0.76rem; border-top:1px solid rgba(148,163,184,0.2); padding-top:5px;">
                <strong style="color:#fef08a;">[${D.COL_LABELS[c]}] ${r.skills[c].name}</strong>
                <span class="skill-tag">${r.skills[c].tag}</span>
                <div style="color:#cbd5e1; margin-top:2px;">${r.skills[c].desc}</div>
              </div>
            `
              )
              .join('')}
          </div>
        `;
      }).join('');
      el.codexContent.innerHTML = `
        <div class="formation-guide-banner">
          <strong>✨ 味方6ロール図鑑</strong> — 各ユニットのカードをタップすると、<strong>高精細イラスト付きで画面いっぱいに拡大表示</strong>できます（◀ ▶ で連続鑑賞・画像タップでイラストのみ表示にも対応）。
        </div>
        <div class="codex-grid">${roleCards}</div>
      `;
    } else if (activeCodexTab === 'monsters') {
      // 敵モンスター20体図鑑（Tier 1〜4別：対になる人間ロール＋固定属性＋特徴）
      const tierSections = [1, 2, 3, 4]
        .map((tierNum) => {
          const tInfo = D.MONSTER_TIERS[tierNum];
          const list = D.MONSTER_ORDER.map((mid) => D.MONSTERS[mid]).filter((m) => m && m.tier === tierNum);
          const cards = list
            .map((m) => {
              const r = D.ROLES[m.role];
              const e = D.ELEMENTS[m.elem];
              return `
                <div class="codex-card monster-card" style="border-color:${e.color}55;">
                  <div style="display:flex; align-items:center; gap:10px;">
                    <img class="codex-portrait monster-portrait" src="${m.sprite}" alt="${m.name}" />
                    <div style="flex:1; min-width:0;">
                      <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; flex-wrap:wrap;">
                        <strong style="font-size:0.92rem; color:#f8fafc;">${m.num}. ${m.name}</strong>
                        <span class="monster-tier-badge" style="color:${tInfo.color}; border-color:${tInfo.color}66;">${tInfo.badge} / コスト${m.cost}</span>
                      </div>
                      <div class="monster-badges">
                        <span class="monster-elem-pill" style="color:${e.color}; border-color:${e.color}66;">${e.icon} ${e.name}属性</span>
                        <span class="monster-role-pill">対ロール：${r.jobIcon || ''} ${r.name}</span>
                        ${m.tileSpan === 2 ? '<span class="monster-large-pill">🦖 大型4マス・能力3.0倍</span>' : ''}
                      </div>
                      <div style="font-size:0.74rem; color:#cbd5e1; margin-top:4px; line-height:1.4;">${m.note}</div>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');

          return `
            <section class="monster-tier-section">
              <div class="monster-tier-head" style="border-left:4px solid ${tInfo.color};">
                <strong style="color:${tInfo.color};">${tInfo.name}</strong>
                <span class="panel-hint">${tInfo.note}</span>
              </div>
              <div class="monster-codex-grid">${cards}</div>
            </section>
          `;
        })
        .join('');

      el.codexContent.innerHTML = `
        <div class="formation-guide-banner">
          <strong>👹 敵モンスター図鑑（全20体 ／ TIER 1〜4）</strong><br>
          <span>人間の6ロールと対になるスキル構成を持つモンスター軍団です。<strong>すべての敵キャラの属性は兵種（ロール）に完全連動</strong>（⚔️剣士=🔥火 ／ 🏹弓兵=🌪️風 ／ 🪄魔導士=⚡雷 ／ 🪓重戦士=❄️氷 ／ 🛡️聖騎士・✝️僧侶=🌑闇）、<strong>TIER の数値がそのままコスト（1〜4pt）</strong>になります。<strong>14・15 は大型キャラ（4マス占有・能力3.0倍）</strong>です。<br>※<strong>攻撃可能列ルール</strong>：敵モンスターの重戦士(重騎士)・聖騎士は<strong>最前列のみ</strong>、剣士は<strong>前列・中列のみ</strong>攻撃可能。<br>※<strong>モンスターのタロット制限</strong>：<strong>10（オーク呪術師）・17（ネクロマンサー）・18（闇の神官）</strong>が戦場に生存している間のみ発動可能で、<strong>THE SUN は使用不可</strong>です（人間の敵部隊は制限なし）。</span>
        </div>
        ${tierSections}
      `;
    } else if (activeCodexTab === 'tarots') {
      const tarotCardsHtml = D.TAROTS.map((t) => {
        const elemInfo = t.elem ? D.ELEMENTS[t.elem] : null;
        return `
          <div class="codex-card" style="border-color:${t.color}66;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <strong style="color:${t.color}; font-size:1rem;">${t.icon} ${t.name}（${t.jpName}）</strong>
              <span class="cost-pill">MP ${t.cost}</span>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <span class="unit-count-badge">${elemInfo ? `${elemInfo.icon} ${elemInfo.name}属性` : '🌿 回復・浄化'}</span>
            </div>
            <div style="font-size:0.86rem; color:#e2e8f0; line-height:1.5;">${t.desc}</div>
          </div>
        `;
      }).join('');

      el.codexContent.innerHTML = `
        <div class="formation-guide-banner">
          <strong>🔮 TAROT ARCANA（タロットアルカナ）</strong><br>
          <span>戦闘中はマナが自動回復（初期 0.0 ／ 最大 10.0 ／ 基本 +0.50/秒、クロス陣 +0.65/秒、45秒以降は2倍）。戦場内のアイコンが金色に光ったらタップして大技を発動できます！<br>※敵モンスター軍は <strong>10（オーク呪術師）・17（ネクロマンサー）・18（闇の神官）</strong> が戦場にいる場合のみ <strong>THE SUN 以外の3種</strong> を使用します（人間編成の敵は全4種を制限なく使用）。</span>
        </div>
        <div class="codex-grid">${tarotCardsHtml}</div>
      `;
    }
  }

  el.codexBtn.addEventListener('click', () => {
    sound.playUiClick();
    openCodex('formations');
  });
  el.allyFormationChip.addEventListener('click', () => {
    sound.playUiClick();
    openCodex('formations');
  });
  el.closeCodexBtn.addEventListener('click', () => el.codexModal.classList.add('hidden'));
  el.codexTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    sound.playUiClick();
    activeCodexTab = btn.dataset.tab;
    renderCodex();
  });

  // -----------------------------------------------------------------
  // 味方ユニット全画面ギャラリービューワー（戦術図鑑「6ロール」から起動）
  // -----------------------------------------------------------------

  let activeViewerRoleId = null;
  let viewerArtOnly = false;

  function renderUnitViewer() {
    if (!activeViewerRoleId || !el.unitViewerModal) return;
    const idx = D.ROLE_ORDER.indexOf(activeViewerRoleId);
    const safeIdx = idx >= 0 ? idx : 0;
    const rid = D.ROLE_ORDER[safeIdx];
    const r = D.ROLES[rid];
    const allyElem = D.ELEMENTS[D.getRoleFixedElem(rid, 'ally')];
    const enemyElem = D.ELEMENTS[D.getRoleFixedElem(rid, 'enemy')];
    const elemBadgeText =
      allyElem.id === enemyElem.id
        ? `${allyElem.icon} ${allyElem.name}属性（両軍共通）`
        : `味方：${allyElem.icon} ${allyElem.name} ／ 敵：${enemyElem.icon} ${enemyElem.name}`;

    // 属性カラーに合わせたドラマチックな背景オーラを設定
    el.unitViewerStage.style.setProperty('--viewer-accent', allyElem.color);
    el.unitViewerStage.style.setProperty('--viewer-glow', allyElem.glow || 'rgba(250, 204, 21, 0.35)');
    el.unitViewerStage.classList.toggle('art-only', viewerArtOnly);
    el.unitViewerCounter.textContent = `${safeIdx + 1} / ${D.ROLE_ORDER.length}`;
    el.unitViewerArtModeBtn.textContent = viewerArtOnly ? '📋 詳細を表示' : '🖼️ イラストのみ';
    if (el.unitViewerArtHint) {
      el.unitViewerArtHint.textContent = viewerArtOnly
        ? '画像タップで詳細パネルを再表示'
        : '画像タップでイラスト全画面切替';
    }

    // 高精細HDイラストを美麗なまま表示（万一読込失敗時は通常スプライトへフォールバック）
    el.unitViewerImg.alt = `${r.name}（${r.raceGender || ''}）`;
    el.unitViewerImg.onerror = () => {
      if (el.unitViewerImg.src !== r.sprite) {
        el.unitViewerImg.onerror = null;
        el.unitViewerImg.src = r.sprite;
      }
    };
    el.unitViewerImg.src = r.hdSprite || r.sprite;

    // 右側ステータス＆列スキル詳細カードを構築
    const guardInfo =
      r.guardChance > 0
        ? `<div class="viewer-trait-chip">🛡️ 前衛かばう ${Math.round(r.guardChance * 100)}%（被ダメ×${r.guardMult}）</div>`
        : '';

    el.unitViewerInfo.innerHTML = `
      <div class="viewer-header-block">
        <div class="viewer-badges">
          <span class="viewer-elem-badge" style="color:${allyElem.color}; border-color:${allyElem.color}88;">${elemBadgeText}</span>
          <span class="unit-count-badge">${r.raceGender || ''}</span>
          <span class="cost-pill">COST ${r.cost}</span>
        </div>
        <h2 class="viewer-name">${r.jobIcon || ''} ${r.name}</h2>
        <p class="viewer-note">${r.roleNote}</p>
        ${guardInfo}
      </div>

      <div class="viewer-stat-grid">
        <div class="viewer-stat-box"><span>HP</span><strong>${r.hp}</strong></div>
        <div class="viewer-stat-box"><span>ATK</span><strong>${r.atk}</strong></div>
        <div class="viewer-stat-box"><span>DEF</span><strong>${r.def}</strong></div>
        <div class="viewer-stat-box"><span>SPD</span><strong>${r.spd}</strong></div>
      </div>

      <div class="viewer-skills-list">
        <div class="viewer-skills-heading">✦ 配置列ごとの発動スキル</div>
        ${[2, 1, 0]
          .map(
            (c) => `
          <div class="viewer-skill-item">
            <div class="viewer-skill-head">
              <strong>[${D.COL_LABELS[c]}] ${r.skills[c].name}</strong>
              <span class="skill-tag">${r.skills[c].tag}</span>
            </div>
            <div class="viewer-skill-desc">${r.skills[c].desc}</div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  function openUnitViewer(roleId) {
    if (!D.ROLES[roleId] || !el.unitViewerModal) return;
    activeViewerRoleId = roleId;
    viewerArtOnly = false;
    renderUnitViewer();
    el.unitViewerModal.classList.remove('hidden');
  }

  function closeUnitViewer() {
    if (!el.unitViewerModal) return;
    el.unitViewerModal.classList.add('hidden');
    activeViewerRoleId = null;
  }

  function stepUnitViewer(delta) {
    if (!activeViewerRoleId) return;
    const idx = D.ROLE_ORDER.indexOf(activeViewerRoleId);
    const nextIdx = (idx + delta + D.ROLE_ORDER.length) % D.ROLE_ORDER.length;
    activeViewerRoleId = D.ROLE_ORDER[nextIdx];
    renderUnitViewer();
  }

  // 戦術図鑑「6ロール」のカードクリック／キーボード選択で全画面ビューワーを起動
  el.codexContent.addEventListener('click', (e) => {
    const card = e.target.closest('[data-view-role]');
    if (!card) return;
    sound.playUiClick();
    openUnitViewer(card.dataset.viewRole);
  });

  el.codexContent.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('[data-view-role]');
    if (!card) return;
    e.preventDefault();
    sound.playUiClick();
    openUnitViewer(card.dataset.viewRole);
  });

  if (el.closeUnitViewerBtn) {
    el.closeUnitViewerBtn.addEventListener('click', () => {
      sound.playUiClick();
      closeUnitViewer();
    });
  }
  if (el.unitViewerPrevBtn) {
    el.unitViewerPrevBtn.addEventListener('click', () => {
      sound.playUiClick();
      stepUnitViewer(-1);
    });
  }
  if (el.unitViewerNextBtn) {
    el.unitViewerNextBtn.addEventListener('click', () => {
      sound.playUiClick();
      stepUnitViewer(1);
    });
  }
  if (el.unitViewerArtModeBtn) {
    el.unitViewerArtModeBtn.addEventListener('click', () => {
      sound.playUiClick();
      viewerArtOnly = !viewerArtOnly;
      renderUnitViewer();
    });
  }
  if (el.unitViewerArtPane) {
    el.unitViewerArtPane.addEventListener('click', () => {
      sound.playUiClick();
      viewerArtOnly = !viewerArtOnly;
      renderUnitViewer();
    });
  }
  if (el.unitViewerModal) {
    el.unitViewerModal.addEventListener('click', (e) => {
      if (e.target === el.unitViewerModal) {
        sound.playUiClick();
        closeUnitViewer();
      }
    });
  }

  window.addEventListener('keydown', (e) => {
    if (!activeViewerRoleId || !el.unitViewerModal || el.unitViewerModal.classList.contains('hidden')) return;
    if (e.key === 'Escape') {
      closeUnitViewer();
    } else if (e.key === 'ArrowLeft') {
      stepUnitViewer(-1);
    } else if (e.key === 'ArrowRight') {
      stepUnitViewer(1);
    }
  });

  // -----------------------------------------------------------------
  // リザルト統計 ＆ MVP モーダル
  // -----------------------------------------------------------------

  function openResultModal() {
    const summary = engine.getResultSummary();
    const curStage = engine.currentStage;
    let clearBannerHtml = '';
    let nextStageObj = null;
    let isAllClear = false;

    if (summary.winner === 'ally' && curStage) {
      const isFirstClear = !campaignProgress.cleared.includes(curStage.number);
      if (isFirstClear) {
        campaignProgress.cleared.push(curStage.number);
        campaignProgress.cleared.sort((a, b) => a - b);
      }
      const key = String(curStage.number);
      if (!campaignProgress.bestTimes[key] || summary.duration < campaignProgress.bestTimes[key]) {
        campaignProgress.bestTimes[key] = summary.duration;
      }

      nextStageObj = D.CAMPAIGN_STAGES.find((s) => s.number === curStage.number + 1) || null;

      if (nextStageObj) {
        // 通常ステージクリア時は敗北コストボーナスを維持したまま次ステージへ引き継ぐ
        saveProgress();
        syncCampaignPanel();
        const carryNote =
          engine.bonusCost > 0
            ? `<div class="cost-bonus-chip">🔥 採用コスト上限 ${engine.getMaxAllyCost()}pt（+${engine.bonusCost}pt）は次のステージへ引き継がれます</div>`
            : '';
        clearBannerHtml = `
          <div class="clear-banner">
            <div class="clear-banner-title">🎉 ${curStage.name}「${curStage.title}」CLEAR！</div>
            <div class="clear-banner-sub">${isFirstClear ? `✨ 新ステージ【${nextStageObj.name}：${nextStageObj.title}（敵${nextStageObj.units.length}体）】が解放されました！` : `次の【${nextStageObj.name}（敵${nextStageObj.units.length}体）】へ挑戦できます！`}</div>
            ${carryNote}
          </div>
        `;
      } else {
        // 全面クリア時は累積していた採用コストボーナスをリセット（基本15ptへ戻す）
        isAllClear = true;
        const hadBonus = engine.resetBonusCost(false);
        campaignProgress.bonusCost = 0;
        saveProgress();
        syncCampaignPanel();
        syncHeaderAndTarots();

        if (hadBonus) {
          pushLog(
            `👑 全面クリア達成！累積していた採用コストボーナスが基本の ${D.RULES.MAX_COST}pt にリセットされました。`,
            'system'
          );
        }
        const resetNote = hadBonus
          ? `<div class="panel-hint" style="margin-top:4px; color:#fef08a;">※全面クリアにより、累積した採用コストボーナスは基本の ${D.RULES.MAX_COST}pt にリセットされました。</div>`
          : '';
        clearBannerHtml = `
          <div class="clear-banner all-clear">
            <div class="clear-banner-title">👑 ALL STAGES CLEAR！全${D.CAMPAIGN_STAGES.length}ステージ完全制覇！</div>
            <div class="clear-banner-sub">おめでとうございます！異なる編成・陣形・フリー対戦でもぜひ遊んでみてください！</div>
            ${resetNote}
          </div>
        `;
      }
    } else if (summary.winner === 'enemy') {
      // 敗北時：ユニット採用コストを +1（最大+9、計24ptまで累積）
      const bonusRes = engine.addDefeatBonusCost();
      campaignProgress.bonusCost = engine.bonusCost;
      saveProgress();
      syncCampaignPanel();
      syncHeaderAndTarots();

      const maxBonus = D.RULES.MAX_BONUS_COST || 9;
      const pipsHtml = Array.from({ length: maxBonus }, (_, idx) => {
        const filled = idx < bonusRes.bonusCost;
        const newest = bonusRes.added && idx === bonusRes.bonusCost - 1;
        return `<span class="cost-pip ${filled ? 'filled' : ''} ${newest ? 'newest' : ''}"></span>`;
      }).join('');

      if (bonusRes.added) {
        // 戦況ログ・戦場エフェクト・上昇サウンド・コストバッジ跳ね演出を発火
        pushLog(
          `🔥 敗北ボーナス発動！採用コスト +1pt（${bonusRes.prevMax}pt → ${bonusRes.nextMax}pt ／ 累積 +${bonusRes.bonusCost}/${maxBonus}）`,
          'combo'
        );
        renderer.playCostBonusEffect(bonusRes.prevMax, bonusRes.nextMax, bonusRes.bonusCost);
        sound.playCostUp(0.5);
        triggerCostBadgePop();
        showToast(`🔥 採用コスト +1pt！（上限 ${bonusRes.nextMax}pt ／ 累積 +${bonusRes.bonusCost}）`);

        clearBannerHtml = `
          <div class="clear-banner cost-bonus">
            <div class="clear-banner-title">🔥 援軍要請！ユニット採用コスト +1pt！</div>
            <div class="cost-bonus-flow">
              <span class="cost-bonus-prev">${bonusRes.prevMax}pt</span>
              <span class="cost-bonus-arrow">➔</span>
              <span class="cost-bonus-next">${bonusRes.nextMax}pt</span>
              <span class="cost-bonus-delta">+1pt UP!</span>
            </div>
            <div class="cost-bonus-pips" aria-label="累積ボーナス ${bonusRes.bonusCost}/${maxBonus}">${pipsHtml}</div>
            <div class="clear-banner-sub">累積ボーナス +${bonusRes.bonusCost} / 最大+${maxBonus}（MAX ${D.RULES.MAX_TOTAL_COST}pt）<br>「🛠️ 編成を調整」から空きマスに仲間を追加して再挑戦しよう！</div>
          </div>
        `;
      } else {
        pushLog(
          `✨ 採用コストは最大上限（${D.RULES.MAX_TOTAL_COST}pt ／ 累積 +${maxBonus}）に到達済みです！フル編成で突破しよう！`,
          'system'
        );
        clearBannerHtml = `
          <div class="clear-banner cost-bonus">
            <div class="clear-banner-title">✨ 採用コスト最大上限（MAX ${D.RULES.MAX_TOTAL_COST}pt）到達中！</div>
            <div class="cost-bonus-pips" aria-label="累積ボーナス ${maxBonus}/${maxBonus}">${pipsHtml}</div>
            <div class="clear-banner-sub">「🛠️ 編成を調整」から陣形・ロール・属性相性を組み替えて突破しよう！</div>
          </div>
        `;
      }
    }

    el.resultTitle.textContent =
      summary.winner === 'ally'
        ? curStage
          ? `🏆 ${curStage.name} CLEAR! — 敵部隊を撃破！`
          : '🏆 VICTORY! — 敵部隊を撃破！'
        : curStage
        ? `💔 ${curStage.name} 敗北... — 編成を増強しよう`
        : '💔 DEFEAT... — 部隊全滅';

    // 「次のステージへ進む」／全面クリア時は「最初からリスタート」ボタンを表示
    if (nextStageObj) {
      el.resultNextStageBtn.textContent = `▶ ${nextStageObj.name} へ進む（敵${nextStageObj.units.length}体）`;
      el.resultNextStageBtn.dataset.action = 'next';
      el.resultNextStageBtn.dataset.nextStage = String(nextStageObj.number);
      el.resultNextStageBtn.classList.remove('hidden');
    } else if (isAllClear) {
      el.resultNextStageBtn.textContent = '🔄 最初からリスタート';
      el.resultNextStageBtn.dataset.action = 'restart';
      el.resultNextStageBtn.dataset.nextStage = '';
      el.resultNextStageBtn.classList.remove('hidden');
    } else {
      el.resultNextStageBtn.dataset.action = '';
      el.resultNextStageBtn.dataset.nextStage = '';
      el.resultNextStageBtn.classList.add('hidden');
    }

    const maxDmg = Math.max(1, ...summary.allies.map((u) => u.stats.damageDealt));
    const maxHeal = Math.max(1, ...summary.allies.map((u) => u.stats.healingDone));
    const maxGuard = Math.max(1, ...summary.allies.map((u) => u.stats.guardMitigated));

    const unitRows = summary.allies
      .map((u) => {
        const isMvp = u.id === summary.mvpAllyId;
        const elem = D.ELEMENTS[u.elem];
        return `
          <div class="stat-bar-row ${isMvp ? 'mvp' : ''}">
            <div class="stat-bar-head">
              <span>${elem.icon} ${u.name}${isMvp ? '<span class="mvp-badge">★ MVP</span>' : ''}${u.alive ? '' : ' 💀'}</span>
              <span class="panel-hint">撃破 ${u.stats.kills} ／ 連携 ${u.stats.combosTriggered}</span>
            </div>
            <div class="bar-tracks">
              <div class="bar-line">
                <span>与ダメ</span>
                <div class="bar-bg"><div class="bar-fill dmg" style="width:${(u.stats.damageDealt / maxDmg) * 100}%"></div></div>
                <strong>${u.stats.damageDealt}</strong>
              </div>
              ${
                u.stats.healingDone > 0
                  ? `<div class="bar-line">
                      <span>回復量</span>
                      <div class="bar-bg"><div class="bar-fill heal" style="width:${(u.stats.healingDone / maxHeal) * 100}%"></div></div>
                      <strong>${u.stats.healingDone}</strong>
                    </div>`
                  : ''
              }
              ${
                u.stats.guardMitigated > 0
                  ? `<div class="bar-line">
                      <span>かばう軽減</span>
                      <div class="bar-bg"><div class="bar-fill guard" style="width:${(u.stats.guardMitigated / maxGuard) * 100}%"></div></div>
                      <strong>${u.stats.guardMitigated}</strong>
                    </div>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    el.resultBody.innerHTML = `
      ${clearBannerHtml}
      <div class="summary-kpis">
        <div class="kpi-box"><span>戦闘時間</span><strong>${formatTime(summary.duration)}</strong></div>
        <div class="kpi-box"><span>最大チェイン</span><strong>${summary.allyMaxChain} CHAIN</strong></div>
        <div class="kpi-box"><span>属性連携発動</span><strong>${summary.battleStats.allyCombos} 回</strong></div>
        <div class="kpi-box"><span>タロット使用</span><strong>${summary.battleStats.allyTarotsUsed} 回</strong></div>
      </div>
      <div style="display:flex; flex-direction:column; gap:7px;">${unitRows}</div>
    `;

    el.resultModal.classList.remove('hidden');
  }

  el.closeResultBtn.addEventListener('click', () => {
    sound.stopMusic();
    sound.playUiClick();
    el.resultModal.classList.add('hidden');
    // ✕ボタンで閉じた場合も必ず編成フェーズへ戻し、即座に再編成・追加採用できるようにする
    if (engine.phase === 'result') {
      const wasDefeat = engine.winner === 'enemy';
      engine.resetToPrep();
      if (wasDefeat) switchSideTab('inspector');
    }
    syncAllUI();
    syncVictoryPreviewBtn();
  });
  el.resultPrepBtn.addEventListener('click', () => {
    sound.stopMusic();
    sound.playUiClick();
    el.resultModal.classList.add('hidden');
    engine.resetToPrep();
    switchSideTab('inspector');
    syncAllUI();
    syncVictoryPreviewBtn();
  });
  el.resultRematchBtn.addEventListener('click', () => {
    sound.stopMusic();
    sound.playUiClick();
    el.resultModal.classList.add('hidden');
    engine.resetToPrep();
    engine.startBattle();
    sound.playBattleBgm();
    syncAllUI();
    syncVictoryPreviewBtn();
  });
  el.resultNextStageBtn.addEventListener('click', () => {
    sound.stopMusic();
    syncVictoryPreviewBtn();
    sound.playUiClick();
    if (el.resultNextStageBtn.dataset.action === 'restart') {
      restartCampaign();
      return;
    }
    const nextNum = Number(el.resultNextStageBtn.dataset.nextStage);
    el.resultModal.classList.add('hidden');
    if (nextNum) {
      selectCampaignStage(nextNum);
      showToast(`STAGE ${nextNum} に移動しました！編成を確認して開戦しよう`);
    }
  });

  // -----------------------------------------------------------------
  // メインフレームループ（requestAnimationFrame）
  // -----------------------------------------------------------------

  let prevTime = performance.now();

  function frame(now) {
    const realDt = (now - prevTime) / 1000;
    prevTime = now;

    // 1. 戦闘エンジン更新
    engine.update(realDt);

    // 2. エンジンが発行したイベントをすべて処理（描画・音効・ログ・カットイン・リザルト）
    const events = engine.consumeEvents();
    for (const ev of events) {
      renderer.handleEngineEvent(ev, engine, sound);
      if (ev.type === 'log') {
        pushLog(ev.text, ev.tone);
      } else if (ev.type === 'tarot') {
        showTarotCutin(ev.team, ev.tarot);
      } else if (ev.type === 'result') {
        openResultModal();
        syncVictoryPreviewBtn();
      }
    }

    // カットインの自動クローズ
    if (cutinTimer > 0) {
      cutinTimer -= realDt;
      if (cutinTimer <= 0) {
        el.tarotCutin.classList.add('hidden');
      }
    }

    // 3. Canvas 描画
    renderer.render(engine, realDt);

    // 4. HUD 更新（毎フレーム軽く同期、インスペクタは0.25秒おきに最新HP等を反映）
    syncHeaderAndTarots();
    if (engine.phase === 'battle' && now - lastInspectorRefresh > 250) {
      lastInspectorRefresh = now;
      syncInspector();
    }

    requestAnimationFrame(frame);
  }

  // 初期化して起動！（未クリアの最新解放ステージを自動選択）
  buildStaticControls();
  const nextInitialStage =
    D.CAMPAIGN_STAGES.find((s) => isStageUnlocked(s.number) && !campaignProgress.cleared.includes(s.number)) ||
    D.CAMPAIGN_STAGES[0];
  selectCampaignStage(nextInitialStage.number);
  requestAnimationFrame(frame);
})(window);
