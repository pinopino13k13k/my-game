/* =====================================================================
 * engine.js — TACTICS OF OGRE 純粋バトルエンジン
 * DOMやCanvasに一切依存せず、戦闘ルール・ATB・強制前進・陣形・
 * 属性連携コンボ・チェイン・タロット・作戦AIをすべて管理します。
 * 連撃ディレイ等は setTimeout を使わず simTime ベースのキューで管理し、
 * 速度切替(0.5x〜2x)や一時停止・リセット時の整合性を100%保証します。
 * ===================================================================== */

(function (global) {
  'use strict';

  const TOG = (global.TacticsOgre = global.TacticsOgre || {});
  const D = TOG.Data;

  let unitIdCounter = 1;

  /**
   * ユニットの実体オブジェクトを生成する
   * statScale が渡された場合はステージ難易度（敵レベル）に応じて基礎能力を補正する
   * monsterId が渡された場合は敵モンスター（全20体・Tier 1〜4）のロール・属性・能力補正を適用する
   */
  function createUnit(team, roleId, elemId, col, row, level = 1, statScale = null, monsterId = null) {
    const mon = monsterId && D.MONSTERS ? D.MONSTERS[monsterId] : null;
    const resolvedRoleId = mon ? mon.role : roleId;
    const role = D.ROLES[resolvedRoleId];
    // 自軍・敵軍（モンスター含む）すべて兵種（ロール）の固定属性に完全統一
    // （剣士=火 / 弓兵=風 / 魔導士=雷 / 重戦士=氷 / 味方聖騎士・僧侶=光 / 敵聖騎士・僧侶=闇）
    const elem = D.getRoleFixedElem
      ? D.getRoleFixedElem(resolvedRoleId, team)
      : team === 'enemy' && role.defaultElem === 'light'
      ? 'dark'
      : role.defaultElem;
    const id = `${team}_${unitIdCounter++}`;
    const mMult = mon && mon.statMult ? mon.statMult : null;
    // 敵全体へ難易度補正倍率（1.1倍）を適用（大型ユニット3.0倍等とも乗算される）
    const enemyBoost = team === 'enemy' ? (D.RULES.ENEMY_STAT_MULT || 1.1) : 1;
    const hpMult = (statScale && statScale.hp ? statScale.hp : 1) * (mMult && mMult.hp ? mMult.hp : 1) * enemyBoost;
    const atkMult = (statScale && statScale.atk ? statScale.atk : 1) * (mMult && mMult.atk ? mMult.atk : 1) * enemyBoost;
    const defMult = (statScale && statScale.def ? statScale.def : 1) * (mMult && mMult.def ? mMult.def : 1) * enemyBoost;
    const spdMult = (statScale && statScale.spd ? statScale.spd : 1) * (mMult && mMult.spd ? mMult.spd : 1) * enemyBoost;
    const maxHp = Math.max(40, Math.round(role.hp * hpMult));
    const tileSpan = mon && mon.tileSpan ? mon.tileSpan : 1;
    // 大型4マス（tileSpan=2）はアンカー(col, row)が必ず [1..2]×[0..1] に収まるよう安全クランプ
    const safeCol = tileSpan === 2 ? Math.max(1, Math.min(2, col)) : col;
    const safeRow = tileSpan === 2 ? Math.max(0, Math.min(1, row)) : row;

    return {
      id,
      team, // 'ally' | 'enemy'
      roleId: resolvedRoleId,
      monsterId: mon ? mon.id : null,
      tier: mon ? mon.tier : null,
      tileSpan, // 1: 通常1マス / 2: 大型2×2＝4マス占有
      name: mon ? mon.name : role.name,
      level,
      // モンスターは Tier（1〜4）をそのままコスト数値として扱う
      cost: mon ? (mon.cost || mon.tier) : role.cost,
      elem,
      col: safeCol, // 0:後衛, 1:中衛, 2:前衛（大型は最前列側）
      row: safeRow, // 0:上段, 1:中段, 2:下段（大型は上段側）
      // スライド移動アニメーション用の描画座標（論理グリッド座標）
      visualCol: safeCol,
      visualRow: safeRow,
      maxHp,
      hp: maxHp,
      baseAtk: Math.max(8, Math.round(role.atk * atkMult)),
      baseDef: Math.max(4, Math.round(role.def * defMult)),
      baseSpd: Math.max(10, Math.round(role.spd * spdMult)),
      baseCrit: role.crit,
      shield: 0,
      // 敵モンスターの列制限（重騎士・聖騎士は最前列のみ、剣士は前中列のみ）に該当する待機ユニットは初期ATBを0にする
      // ※人間敵部隊（monsterIdなし）には列制限なし
      atb:
        team === 'enemy' &&
        Boolean(mon) &&
        (((resolvedRoleId === 'knight' || resolvedRoleId === 'paladin') && safeCol < 2) ||
          (resolvedRoleId === 'blader' && safeCol < 1))
          ? 0
          : Math.random() * 16, // 開幕の行動タイミングにわずかな自然なバラつきを持たせる
      stunTimer: 0,
      alive: true,
      statuses: {}, // { burn: { remaining, tickTimer }, ... }
      buffs: {
        atkUp: 0,   // 残り秒数 (+25%)
        defUp: 0,   // 残り秒数 (+35%)
        spdUp: 0,   // 残り秒数 (+25%)
        evadeUp: 0, // 残り秒数 (+30%)
        taunt: 0    // 残り秒数
      },
      // 行動モーション用の演出タイマー（実時間ではなくsimTime基準で減衰）
      animAttack: 0,
      animHit: 0,
      // リザルト画面用の個人統計
      stats: {
        damageDealt: 0,
        damageTaken: 0,
        guardMitigated: 0,
        healingDone: 0,
        combosTriggered: 0,
        kills: 0
      }
    };
  }

  class BattleEngine {
    constructor() {
      this.phase = 'prep'; // 'prep' | 'battle' | 'pause' | 'result'
      this.battleSpeed = 0.25;
      this.simTime = 0;
      this.overtimeActive = false;

      this.units = [];
      // prep 時の編成を保存し、リセット・再戦時に完全復元できるようにする
      this.prepAllySpec = [];
      this.prepEnemySpec = [];

      this.allyTactic = 'balanced';
      this.enemyTactic = 'balanced';
      this.allyPresetId = 'balanced';
      this.enemyPresetId = 'enemy_tier1_goblin';

      // ステージ攻略モード管理（null の場合はフリー対戦モード）
      this.currentStage = null;
      this.enemyFaction = 'monster'; // 'monster' | 'human'
      this.enemyLevel = 1;
      this.enemyStatScale = null;
      this.enemyTarotBaseCooldown = 5.0;

      // 敗北による採用コスト加算（0〜+9pt、計15〜24pt。ステージクリアでは維持し、全面クリアやリスタートで0へリセット）
      this.bonusCost = 0;

      this.allyFormation = D.FORMATIONS[D.FORMATIONS.length - 1];
      this.enemyFormation = D.FORMATIONS[D.FORMATIONS.length - 1];

      // タロットマナ（初期 0.0 / 最大 10.0）
      this.mana = { ally: 0.0, enemy: 0.0 };
      // 敵AIタロット予兆管理
      this.enemyTarotPending = null; // { tarot, castAt }
      this.enemyTarotCooldown = 0;

      // 属性チェイン管理（チーム別）
      this.chain = {
        ally:  { count: 0, lastUnitId: null, lastElem: null, timer: 0, maxChain: 0 },
        enemy: { count: 0, lastUnitId: null, lastElem: null, timer: 0, maxChain: 0 }
      };

      // 戦闘全体の統計
      this.battleStats = {
        allyCombos: 0,
        enemyCombos: 0,
        allyTarotsUsed: 0,
        enemyTarotsUsed: 0
      };

      // simTime ベースの予約実行キュー（連撃2ヒット目など）
      this.timeline = [];

      // 描画・音効・UIへ渡すイベントキュー
      this.events = [];

      this.winner = null; // 'ally' | 'enemy' | null

      // 初期プリセット読み込み（自軍標準＋STAGE 1）
      this.loadAllyPreset('balanced');
      this.loadCampaignStage(1);
    }

    emit(event) {
      this.events.push(event);
    }

    consumeEvents() {
      if (this.events.length === 0) return [];
      const out = this.events;
      this.events = [];
      return out;
    }

    // -----------------------------------------------------------------
    // 編成・プリセット・陣形管理（prepフェーズ）
    // -----------------------------------------------------------------

    getTeamUnits(team, aliveOnly = true) {
      return this.units.filter((u) => u.team === team && (!aliveOnly || u.alive));
    }

    /**
     * ユニットが占有している全タイル座標を返す（通常1マス／大型2×2＝4マス）
     */
    getUnitTiles(unit) {
      if (unit && unit.tileSpan === 2) {
        return [
          { col: unit.col,     row: unit.row },
          { col: unit.col - 1, row: unit.row },
          { col: unit.col,     row: unit.row + 1 },
          { col: unit.col - 1, row: unit.row + 1 }
        ];
      }
      return unit ? [{ col: unit.col, row: unit.row }] : [];
    }

    getUnitAt(team, col, row, aliveOnly = true) {
      return (
        this.units.find(
          (u) =>
            u.team === team &&
            (!aliveOnly || u.alive) &&
            this.getUnitTiles(u).some((t) => t.col === col && t.row === row)
        ) || null
      );
    }

    getTeamCost(team) {
      return this.getTeamUnits(team, false).reduce((sum, u) => sum + u.cost, 0);
    }

    /**
     * 自軍の現在の採用コスト上限を返す（基本15pt ＋ 敗北ボーナス0〜9pt ＝ 最大24pt）
     */
    getMaxAllyCost() {
      return D.RULES.MAX_COST + this.bonusCost;
    }

    /**
     * 敗北ボーナス（採用コスト加算）を外部保存値などから設定する
     */
    setBonusCost(val) {
      const cap = D.RULES.MAX_BONUS_COST || 9;
      this.bonusCost = Math.max(0, Math.min(cap, Math.floor(Number(val) || 0)));
      return this.bonusCost;
    }

    /**
     * 敗北時に採用コストを +1（最大+9、計24ptまで）加算する
     */
    addDefeatBonusCost() {
      const cap = D.RULES.MAX_BONUS_COST || 9;
      const prevMax = this.getMaxAllyCost();
      if (this.bonusCost >= cap) {
        return {
          added: false,
          bonusCost: this.bonusCost,
          prevMax,
          nextMax: prevMax,
          isCap: true
        };
      }
      this.bonusCost += 1;
      const nextMax = this.getMaxAllyCost();
      return {
        added: true,
        bonusCost: this.bonusCost,
        prevMax,
        nextMax,
        isCap: this.bonusCost >= cap
      };
    }

    /**
     * 全面クリアまたはリスタート時に採用コスト加算を 0 にリセットする
     * enforceNow=true の場合は即座に現在の編成上限（15pt）へ収まるよう調整する
     */
    resetBonusCost(enforceNow = false) {
      const hadBonus = this.bonusCost > 0;
      this.bonusCost = 0;
      if (enforceNow) {
        this._enforceAllyCostLimit();
        if (this.phase === 'prep') {
          this.resetToPrep();
        }
      }
      return hadBonus;
    }

    /**
     * リセット後などで自軍コストが上限（基本15pt等）を超えている場合に自動で上限内へ収める
     */
    _enforceAllyCostLimit() {
      if (!Array.isArray(this.prepAllySpec) || this.prepAllySpec.length === 0) return false;
      const maxCost = this.getMaxAllyCost();
      const calcSpecCost = (list) =>
        list.reduce((sum, item) => {
          const r = D.ROLES[item.role];
          return sum + (r ? r.cost : 0);
        }, 0);
      if (calcSpecCost(this.prepAllySpec) <= maxCost) return false;

      // 末尾（追加採用したユニット側）から上限内に収まるまで外す（最低1体は残す）
      const trimmed = [...this.prepAllySpec];
      while (trimmed.length > 1 && calcSpecCost(trimmed) > maxCost) {
        trimmed.pop();
      }
      if (trimmed.length === 0 || calcSpecCost(trimmed) > maxCost) {
        const preset = D.ALLY_PRESETS[0];
        this.allyPresetId = preset.id;
        this.prepAllySpec = preset.units.map((u) => ({ ...u }));
      } else {
        this.prepAllySpec = trimmed;
      }
      return true;
    }

    /**
     * 自軍プリセットを読み込む
     */
    loadAllyPreset(presetId) {
      const preset = D.ALLY_PRESETS.find((p) => p.id === presetId) || D.ALLY_PRESETS[0];
      this.allyPresetId = preset.id;
      this.prepAllySpec = preset.units.map((u) => ({ ...u }));
      this.resetToPrep();
    }

    /**
     * 敵軍プリセットを読み込む（フリー対戦モード）
     */
    loadEnemyPreset(presetId) {
      const preset = D.ENEMY_PRESETS.find((p) => p.id === presetId) || D.ENEMY_PRESETS[0];
      this.currentStage = null;
      this.enemyFaction = preset.faction || (preset.units.some((u) => u.monsterId) ? 'monster' : 'human');
      this.enemyLevel = 1;
      this.enemyStatScale = null;
      this.enemyTarotBaseCooldown = 5.0;
      this.enemyPresetId = preset.id;
      // 敵の作戦指示は常に「バランス」固定
      this.enemyTactic = 'balanced';
      this.prepEnemySpec = preset.units.map((u) => ({ ...u }));
      this.resetToPrep();
    }

    /**
     * キャンペーンステージ（1〜6）を読み込む
     */
    loadCampaignStage(stageNumber) {
      const st = D.CAMPAIGN_STAGES.find((s) => s.number === stageNumber) || D.CAMPAIGN_STAGES[0];
      this.currentStage = st;
      this.enemyFaction = st.faction || (st.units.some((u) => u.monsterId) ? 'monster' : 'human');
      this.enemyLevel = st.enemyLevel;
      this.enemyStatScale = st.statScale;
      this.enemyTarotBaseCooldown = st.tarotCooldown || 5.0;
      this.enemyPresetId = 'campaign';
      // 敵の作戦指示は常に「バランス」固定
      this.enemyTactic = 'balanced';
      this.prepEnemySpec = st.units.map((u) => ({ ...u }));
      this.resetToPrep();
      return st;
    }

    /**
     * 外部保存された自軍構成（LocalStorageなど）を読み込む
     */
    loadCustomAllySpec(specList) {
      if (!Array.isArray(specList) || specList.length === 0) return false;
      const totalCost = specList.reduce((sum, item) => {
        const r = D.ROLES[item.role];
        return sum + (r ? r.cost : 0);
      }, 0);
      const maxCost = this.getMaxAllyCost();
      if (totalCost > maxCost || specList.length > D.RULES.MAX_UNITS) return false;
      this.allyPresetId = 'custom';
      this.prepAllySpec = specList
        .filter((item) => D.ROLES[item.role])
        .map((item) => ({
          role: item.role,
          elem: D.ROLES[item.role].defaultElem, // 役割ごとの固定属性を保証
          col: Math.max(0, Math.min(2, Number(item.col) || 0)),
          row: Math.max(0, Math.min(2, Number(item.row) || 0))
        }));
      this.resetToPrep();
      return true;
    }

    /**
     * 現在の自軍編成を保存用の配列データとして取得する
     */
    exportAllySpec() {
      return this.prepAllySpec.map((u) => ({ ...u }));
    }

    /**
     * 現在の自軍配置を prepAllySpec に同期する
     */
    _syncPrepSpecFromUnits() {
      this.prepAllySpec = this.getTeamUnits('ally', false).map((u) => ({
        role: u.roleId,
        elem: u.elem,
        col: u.col,
        row: u.row
      }));
    }

    /**
     * 準備フェーズ（prep）に完全リセットする
     */
    resetToPrep() {
      this.phase = 'prep';
      this.simTime = 0;
      this.overtimeActive = false;
      this.winner = null;
      this.timeline = [];
      this.mana = { ally: 0.0, enemy: 0.0 };
      this.enemyTarotPending = null;
      this.enemyTarotCooldown = 0;
      this.chain = {
        ally:  { count: 0, lastUnitId: null, lastElem: null, timer: 0, maxChain: 0 },
        enemy: { count: 0, lastUnitId: null, lastElem: null, timer: 0, maxChain: 0 }
      };
      this.battleStats = {
        allyCombos: 0,
        enemyCombos: 0,
        allyTarotsUsed: 0,
        enemyTarotsUsed: 0
      };

      // コスト上限（全面クリア・リスタート後の15pt戻り等）を超えていれば自動で上限内に収める
      this._enforceAllyCostLimit();

      this.units = [];
      for (const spec of this.prepAllySpec) {
        this.units.push(createUnit('ally', spec.role, spec.elem, spec.col, spec.row, 1, null));
      }
      for (const spec of this.prepEnemySpec) {
        this.units.push(
          createUnit(
            'enemy',
            spec.role,
            spec.elem,
            spec.col,
            spec.row,
            this.enemyLevel,
            this.enemyStatScale,
            spec.monsterId || null
          )
        );
      }

      // 初期配置でも空白列があれば即座に詰めて整合性を保つ
      this.enforceFrontLineAdvance('ally', false);
      this.enforceFrontLineAdvance('enemy', false);
      // 準備フェーズリセット時はスライド位置を即座に同期
      for (const u of this.units) {
        u.visualCol = u.col;
        u.visualRow = u.row;
      }
      this._syncPrepSpecFromUnits();
      this.evaluateFormations();
    }

    /**
     * 空きマスに新ユニットを採用する（prep中のみ）
     */
    recruitAlly(roleId, col, row) {
      if (this.phase !== 'prep') return { ok: false, reason: '戦闘中は編成できません' };
      const role = D.ROLES[roleId];
      if (!role) return { ok: false, reason: '不明なロールです' };
      if (this.getUnitAt('ally', col, row, false)) {
        return { ok: false, reason: 'そのマスにはすでにユニットがいます' };
      }
      const currentUnits = this.getTeamUnits('ally', false);
      if (currentUnits.length >= D.RULES.MAX_UNITS) {
        return { ok: false, reason: `最大${D.RULES.MAX_UNITS}体までです` };
      }
      const maxCost = this.getMaxAllyCost();
      if (this.getTeamCost('ally') + role.cost > maxCost) {
        return { ok: false, reason: `コスト上限(${maxCost}pt)を超えます` };
      }

      const unit = createUnit('ally', roleId, role.defaultElem, col, row);
      this.units.push(unit);
      this.allyPresetId = 'custom';
      this.enforceFrontLineAdvance('ally', true);
      this._syncPrepSpecFromUnits();
      this.evaluateFormations();
      return { ok: true, unit };
    }

    /**
     * 自軍ユニットを除隊してコスト返却する（最低1体は残す）
     */
    dismissAlly(unitId) {
      if (this.phase !== 'prep') return { ok: false, reason: '戦闘中は除隊できません' };
      const allies = this.getTeamUnits('ally', false);
      if (allies.length <= 1) {
        return { ok: false, reason: '最低1体は部隊に残す必要があります' };
      }
      const idx = this.units.findIndex((u) => u.id === unitId && u.team === 'ally');
      if (idx === -1) return { ok: false, reason: 'ユニットが見つかりません' };

      this.units.splice(idx, 1);
      this.allyPresetId = 'custom';
      this.enforceFrontLineAdvance('ally', true);
      this._syncPrepSpecFromUnits();
      this.evaluateFormations();
      return { ok: true };
    }

    /**
     * 属性は役割ごとに固定されているため変更不可
     */
    changeAllyElement() {
      return false;
    }

    /**
     * 自軍マス同士の移動・位置入替（prep中のみ）
     */
    moveOrSwapAlly(fromCol, fromRow, toCol, toRow) {
      if (this.phase !== 'prep') return false;
      if (fromCol === toCol && fromRow === toRow) return false;
      const src = this.getUnitAt('ally', fromCol, fromRow, false);
      if (!src) return false;
      const dst = this.getUnitAt('ally', toCol, toRow, false);

      if (dst) {
        dst.col = fromCol;
        dst.row = fromRow;
      }
      src.col = toCol;
      src.row = toRow;

      this.allyPresetId = 'custom';
      this.enforceFrontLineAdvance('ally', true);
      this._syncPrepSpecFromUnits();
      this.evaluateFormations();
      return true;
    }

    /**
     * 指定した陣形を現在の自軍ユニットにワンクリック適用する
     */
    applyFormationToAlly(formationId) {
      if (this.phase !== 'prep') return { ok: false, reason: '戦闘中は陣形変更できません' };
      const form = D.FORMATIONS.find((f) => f.id === formationId);
      if (!form) return { ok: false, reason: '陣形が見つかりません' };

      const allies = this.getTeamUnits('ally', false);
      if (allies.length < form.minUnits) {
        return { ok: false, reason: `${form.name}の成立には最低${form.minUnits}体が必要です` };
      }

      // 前衛向き（耐久・かばう重視）を先頭に、後衛向き（大魔導士・司祭・弓兵）を後ろに並べる
      const frontPriority = { knight: 1, paladin: 2, blader: 3, priest: 4, archer: 5, wizard: 6 };
      const sorted = [...allies].sort((a, b) => (frontPriority[a.roleId] || 9) - (frontPriority[b.roleId] || 9));

      // スロットを列順（前衛→中衛→後衛）に並べて、前衛向きから割り当てる
      const slotsToUse = form.layoutSlots.slice(0, sorted.length);
      slotsToUse.sort((a, b) => b.col - a.col || Math.abs(a.row - 1) - Math.abs(b.row - 1));

      sorted.forEach((unit, idx) => {
        unit.col = slotsToUse[idx].col;
        unit.row = slotsToUse[idx].row;
      });

      this.allyPresetId = 'custom';
      this.enforceFrontLineAdvance('ally', true);
      this._syncPrepSpecFromUnits();
      this.evaluateFormations();
      return { ok: true, formation: this.allyFormation };
    }

    // -----------------------------------------------------------------
    // 強制前進（空白列の自動詰め）＆ 陣形自動判定
    // -----------------------------------------------------------------

    /**
     * 仕様2-2：前衛が空なら詰める（反復）、中衛が空かつ後衛がいれば詰める
     */
    enforceFrontLineAdvance(team, emitEvent = true) {
      let movedAny = false;
      const movedUnits = [];

      const alive = () => this.getTeamUnits(team, true);
      const countCol = (c) => alive().filter((u) => this.getUnitTiles(u).some((t) => t.col === c)).length;

      // ルール1：前衛(col=2)の生存数が0なら、前衛が埋まるまで全体を1列前へ進める
      let guardLoop = 0;
      while (alive().length > 0 && countCol(2) === 0 && guardLoop < 3) {
        guardLoop++;
        for (const u of alive()) {
          if (u.col < 2) {
            u.col += 1;
            movedAny = true;
            if (!movedUnits.includes(u)) movedUnits.push(u);
          }
        }
      }

      // ルール2：中衛(col=1)が空で後衛(col=0)に生存がいれば、後衛を中衛へ詰める
      if (countCol(1) === 0 && countCol(0) > 0) {
        for (const u of alive()) {
          if (u.col === 0) {
            u.col = 1;
            movedAny = true;
            if (!movedUnits.includes(u)) movedUnits.push(u);
          }
        }
      }

      if (movedAny) {
        this.evaluateFormations();
        if (emitEvent) {
          this.emit({
            type: 'advance',
            team,
            unitIds: movedUnits.map((u) => u.id)
          });
          if (this.phase === 'battle') {
            const teamLabel = team === 'ally' ? '自軍' : '敵軍';
            const form = team === 'ally' ? this.allyFormation : this.enemyFormation;
            this.emit({
              type: 'log',
              tone: 'advance',
              text: `⚡ ${teamLabel}に空白列発生！隊列が強制前進（陣形：${form.name}）`
            });
          }
        }
      }
      return movedAny;
    }

    /**
     * 仕様5：生存ユニットの配置から6陣形を優先度順に自動判定する
     */
    evaluateTeamFormation(team) {
      const alive = this.getTeamUnits(team, true);
      const hasAt = (c, r) =>
        alive.some((u) => this.getUnitTiles(u).some((t) => t.col === c && t.row === r));
      const colCount = [0, 0, 0];
      const rowCount = [0, 0, 0];
      for (const u of alive) {
        for (const t of this.getUnitTiles(u)) {
          if (t.col >= 0 && t.col <= 2) colCount[t.col]++;
          if (t.row >= 0 && t.row <= 2) rowCount[t.row]++;
        }
      }

      // 1. ファランクス：前衛3体
      if (colCount[2] >= 3) return D.FORMATIONS[0];
      // 2. クロス陣：十字5マス
      if (hasAt(1, 1) && hasAt(1, 0) && hasAt(1, 2) && hasAt(0, 1) && hasAt(2, 1)) {
        return D.FORMATIONS[1];
      }
      // 3. 魔導トライアングル：後衛2体以上 かつ 中衛中央
      if (colCount[0] >= 2 && hasAt(1, 1)) return D.FORMATIONS[2];
      // 4. 魚鱗の陣：前衛中央 ＋ 中衛2体以上 ＋ 後衛1体以上
      if (hasAt(2, 1) && colCount[1] >= 2 && colCount[0] >= 1) return D.FORMATIONS[3];
      // 5. 鶴翼の陣：上段2体以上 かつ 下段2体以上
      if (rowCount[0] >= 2 && rowCount[2] >= 2) return D.FORMATIONS[4];
      // 6. 散開陣
      return D.FORMATIONS[5];
    }

    evaluateFormations() {
      this.allyFormation = this.evaluateTeamFormation('ally');
      this.enemyFormation = this.evaluateTeamFormation('enemy');
    }

    getTeamFormation(team) {
      return team === 'ally' ? this.allyFormation : this.enemyFormation;
    }

    // -----------------------------------------------------------------
    // 進行コントロール
    // -----------------------------------------------------------------

    startBattle() {
      if (this.phase === 'prep') {
        if (this.getTeamUnits('ally', true).length === 0) return false;
        this.phase = 'battle';
        this.emit({
          type: 'log',
          tone: 'system',
          text: `⚔️ 開戦！自軍【${this.allyFormation.name}】 vs 敵軍【${this.enemyFormation.name}】`
        });
        return true;
      }
      if (this.phase === 'pause') {
        this.phase = 'battle';
        return true;
      }
      return false;
    }

    togglePause() {
      if (this.phase === 'battle') {
        this.phase = 'pause';
        return true;
      }
      if (this.phase === 'pause') {
        this.phase = 'battle';
        return true;
      }
      return false;
    }

    cycleSpeed() {
      const idx = D.RULES.SPEED_CYCLE.indexOf(this.battleSpeed);
      this.battleSpeed = D.RULES.SPEED_CYCLE[(idx + 1) % D.RULES.SPEED_CYCLE.length];
      return this.battleSpeed;
    }

    setAllyTactic(tacticId) {
      if (D.TACTICS.some((t) => t.id === tacticId)) {
        this.allyTactic = tacticId;
      }
    }

    // -----------------------------------------------------------------
    // 実効ステータス算出
    // -----------------------------------------------------------------

    /**
     * 指定した列からユニットが攻撃・行動できるか判定する
     * - 敵モンスターの重騎士(重戦士)・聖騎士：最前列（col=2）のみ攻撃可
     * - 敵モンスターの剣士：前列（col=2）・中列（col=1）のみ攻撃可
     * - 自軍・人間敵部隊：全列で行動可
     */
    canUnitActAtCol(unit, col) {
      if (!unit) return false;
      if (unit.team === 'enemy' && unit.monsterId) {
        if (unit.roleId === 'knight' || unit.roleId === 'paladin') {
          return col === 2;
        }
        if (unit.roleId === 'blader') {
          return col >= 1;
        }
      }
      return true;
    }

    /**
     * ユニットが現在の列で攻撃・行動可能かどうかを返す
     */
    canUnitAct(unit) {
      return Boolean(unit && unit.alive && this.canUnitActAtCol(unit, unit.col));
    }

    getUnitSkill(unit) {
      const role = D.ROLES[unit.roleId];
      return role.skills[unit.col] || role.skills[2];
    }

    getEffectiveStats(unit) {
      const form = this.getTeamFormation(unit.team);
      let atk = unit.baseAtk;
      let def = unit.baseDef;
      let spd = unit.baseSpd;
      let crit = unit.baseCrit;
      let accPenalty = 0;
      let evadeBonus = 0;

      // 陣形ボーナス
      if (form.id === 'triangle') spd *= 1.25;
      if (form.id === 'gyorin' && unit.col === 2) atk *= 1.20;
      if (form.id === 'kakuyoku' && unit.col === 0) atk *= 1.20;
      if (form.id === 'scatter') evadeBonus += 0.15;

      // バフ効果
      if (unit.buffs.atkUp > 0) atk *= 1.25;
      if (unit.buffs.defUp > 0) def *= 1.35;
      if (unit.buffs.spdUp > 0) spd *= 1.25;
      if (unit.buffs.evadeUp > 0) evadeBonus += 0.30;

      // 状態異常デバフ
      if (unit.statuses.blind) accPenalty += 0.35;
      if (unit.statuses.freeze) spd *= 0.60;
      if (unit.statuses.poison) def *= 0.70;
      if (unit.statuses.shatter) def *= 0.80;
      if (unit.statuses.holySeal && unit.elem === 'dark') {
        atk *= 0.75;
        def *= 0.75;
        spd *= 0.75;
        accPenalty += 0.20;
      }

      // 45秒以降のサドンデス（オーバードライブ）：与ダメ徐々に上昇
      if (this.overtimeActive) {
        const extraSec = Math.max(0, this.simTime - D.RULES.OVERTIME_START);
        atk *= 1 + Math.min(0.8, 0.25 + extraSec * 0.015);
      }

      return { atk, def, spd, crit, accPenalty, evadeBonus };
    }

    // -----------------------------------------------------------------
    // メイン更新ループ（requestAnimationFrameから呼ばれる）
    // -----------------------------------------------------------------

    update(realDt) {
      const clampedRealDt = Math.min(0.05, Math.max(0, realDt));

      // 視覚的なスライド移動・モーション減衰は prep/pause 中でも滑らかに補間する
      const lerpRate = Math.min(1, clampedRealDt * 10);
      for (const u of this.units) {
        u.visualCol += (u.col - u.visualCol) * lerpRate;
        u.visualRow += (u.row - u.visualRow) * lerpRate;
        if (Math.abs(u.col - u.visualCol) < 0.005) u.visualCol = u.col;
        if (Math.abs(u.row - u.visualRow) < 0.005) u.visualRow = u.row;
        if (u.animAttack > 0) u.animAttack = Math.max(0, u.animAttack - clampedRealDt * 3.5);
        if (u.animHit > 0) u.animHit = Math.max(0, u.animHit - clampedRealDt * 4.0);
      }

      if (this.phase !== 'battle') return;

      const dt = clampedRealDt * this.battleSpeed;
      this.simTime += dt;

      // 45秒経過でオーバードライブ発動（千日手防止）
      if (!this.overtimeActive && this.simTime >= D.RULES.OVERTIME_START) {
        this.overtimeActive = true;
        this.emit({
          type: 'log',
          tone: 'system',
          text: '🔥 オーバードライブ突入！マナ回復2倍＆攻撃力上昇！'
        });
      }

      // 1. タロットマナ自然回復
      const overtimeMult = this.overtimeActive ? 2.0 : 1.0;
      for (const team of ['ally', 'enemy']) {
        const form = this.getTeamFormation(team);
        const rate = (D.RULES.MANA_RATE_BASE + (form.id === 'cross' ? D.RULES.MANA_RATE_CROSS_BONUS : 0)) * overtimeMult;
        this.mana[team] = Math.min(D.RULES.MANA_MAX, this.mana[team] + rate * dt);
      }

      // 2. チェインタイマー減衰
      for (const team of ['ally', 'enemy']) {
        if (this.chain[team].count > 0) {
          this.chain[team].timer -= dt;
          if (this.chain[team].timer <= 0) {
            this.chain[team].count = 0;
            this.chain[team].lastUnitId = null;
            this.chain[team].lastElem = null;
            this.chain[team].timer = 0;
          }
        }
      }

      // 3. 予約キュー（連撃2ヒット目など）を simTime 基準で実行
      this._processTimeline();
      if (this.phase !== 'battle') return;

      // 4. 敵AIタロットの予兆・発動チェック
      this._updateEnemyTarotAI(dt);
      if (this.phase !== 'battle') return;

      // 5. 各生存ユニットのバフ・状態異常・ATB更新
      let burnKilledAny = false;
      const aliveUnits = this.units.filter((u) => u.alive);

      for (const u of aliveUnits) {
        if (!u.alive) continue;

        // バフ残り時間更新
        for (const key of Object.keys(u.buffs)) {
          if (u.buffs[key] > 0) {
            u.buffs[key] = Math.max(0, u.buffs[key] - dt);
          }
        }

        // 状態異常の残り時間・燃焼スリップ更新
        for (const statusId of Object.keys(u.statuses)) {
          const st = u.statuses[statusId];
          st.remaining -= dt;
          if (statusId === 'burn') {
            st.tickTimer += dt;
            while (st.tickTimer >= 1.0 && u.alive) {
              st.tickTimer -= 1.0;
              const burnDmg = Math.max(8, Math.floor(u.maxHp * 0.035));
              const src = { kind: 'status', statusId: 'burn', team: u.team === 'ally' ? 'enemy' : 'ally', elem: 'fire' };
              const dealt = this._dealHpDamage(u, burnDmg, src);
              this.emit({
                type: 'damage',
                targetId: u.id,
                amount: dealt,
                elem: 'fire',
                isBurn: true
              });
              if (!u.alive) burnKilledAny = true;
            }
          }
          if (st.remaining <= 0) {
            delete u.statuses[statusId];
          }
        }
      }

      // 燃焼スリップで倒れたユニットがいれば強制前進＆勝敗チェック
      if (burnKilledAny) {
        this._flushDeathsAndAdvance();
        if (this.phase !== 'battle') return;
      }

      // 6. ATBゲージ蓄積＆行動実行
      // 行動順が公平になるようATBが高い順にチェック
      const readyUnits = [];
      for (const u of this.units) {
        if (!u.alive) continue;
        // 敵の列制限（重騎士・聖騎士＝最前列のみ／剣士＝前中列のみ）：射程外は前進するまで待機
        if (!this.canUnitAct(u)) {
          u.atb = 0;
          continue;
        }
        if (u.stunTimer > 0) {
          u.stunTimer = Math.max(0, u.stunTimer - dt);
          continue;
        }
        const eff = this.getEffectiveStats(u);
        u.atb += eff.spd * 1.15 * dt;
        if (u.atb >= 100) {
          readyUnits.push(u);
        }
      }

      readyUnits.sort((a, b) => b.atb - a.atb);
      for (const actor of readyUnits) {
        if (!actor.alive || this.phase !== 'battle' || !this.canUnitAct(actor)) continue;
        actor.atb = 0;

        // 麻痺判定：35%で行動不能＋0.8秒スタン
        if (actor.statuses.paralyze && Math.random() < 0.35) {
          actor.stunTimer = 0.8;
          this.emit({
            type: 'floatingText',
            targetId: actor.id,
            text: '⚡ 麻痺で動けない!',
            color: '#fde047'
          });
          continue;
        }

        this._executeUnitAction(actor);
        this._flushDeathsAndAdvance();
        if (this.phase !== 'battle') return;
      }
    }

    /**
     * タイムラインキューへ simTime ベースの遅延タスクを登録する
     */
    _schedule(delaySec, fn) {
      this.timeline.push({
        executeAt: this.simTime + delaySec,
        fn
      });
    }

    _processTimeline() {
      if (this.timeline.length === 0) return;
      const due = [];
      const rest = [];
      for (const item of this.timeline) {
        if (item.executeAt <= this.simTime) due.push(item);
        else rest.push(item);
      }
      this.timeline = rest;
      for (const item of due) {
        if (this.phase !== 'battle') break;
        item.fn();
        this._flushDeathsAndAdvance();
      }
    }

    // -----------------------------------------------------------------
    // ターゲット選択AI（仕様2-4）
    // -----------------------------------------------------------------

    _selectTarget(actor, overrideMode = null, ignoreTaunt = false) {
      const enemyTeam = actor.team === 'ally' ? 'enemy' : 'ally';
      const enemies = this.getTeamUnits(enemyTeam, true);
      if (enemies.length === 0) return null;

      // 挑発状態の敵がいる場合は単体攻撃を強制誘導（狙撃・必殺などは除外）
      if (!ignoreTaunt) {
        const taunters = enemies.filter((e) => e.buffs.taunt > 0);
        if (taunters.length > 0) {
          return taunters[0];
        }
      }

      const mode = overrideMode || (actor.team === 'ally' ? this.allyTactic : this.enemyTactic);

      if (mode === 'strongest') {
        return [...enemies].sort((a, b) => b.hp - a.hp)[0];
      }
      if (mode === 'weakest') {
        return [...enemies].sort((a, b) => a.hp - b.hp)[0];
      }
      if (mode === 'backline') {
        return [...enemies].sort((a, b) => a.col - b.col || a.hp - b.hp)[0];
      }
      if (mode === 'combo') {
        // 自身と異なる属性の状態異常を持つ敵を最優先
        const comboReady = enemies.filter((e) => this._findTriggerableAilment(e, actor.elem));
        if (comboReady.length > 0) {
          return comboReady.sort((a, b) => a.hp - b.hp)[0];
        }
        return [...enemies].sort((a, b) => b.col - a.col || a.hp - b.hp)[0];
      }

      // balanced：前衛（col最大）優先
      return [...enemies].sort((a, b) => b.col - a.col || Math.abs(a.row - actor.row) - Math.abs(b.row - actor.row))[0];
    }

    // -----------------------------------------------------------------
    // スキル実行（18列スキルすべて対応）
    // -----------------------------------------------------------------

    _executeUnitAction(actor) {
      if (!this.canUnitAct(actor)) return;
      const skill = this.getUnitSkill(actor);
      actor.animAttack = 1.0;

      const allies = this.getTeamUnits(actor.team, true);
      const enemyTeam = actor.team === 'ally' ? 'enemy' : 'ally';
      const enemies = this.getTeamUnits(enemyTeam, true);
      if (enemies.length === 0) return;

      // 支援・回復系スキル
      if (skill.kind === 'support' || skill.kind === 'heal') {
        this._executeSupportOrHeal(actor, skill, allies);
        return;
      }

      // 自己回避バフ付きの攻撃（弓兵前衛クイックショット）
      if (skill.selfEvadeBuff) {
        actor.buffs.evadeUp = Math.max(actor.buffs.evadeUp, skill.buffDuration || 5.5);
        this.emit({
          type: 'buff',
          targetId: actor.id,
          label: '回避UP'
        });
      }

      // 対象決定
      let targets = [];
      let isSingleAttack = false;

      if (skill.targetType === 'single') {
        const t = this._selectTarget(actor, null, Boolean(skill.ignoreTaunt));
        if (t) targets = [t];
        isSingleAttack = true;
      } else if (skill.targetType === 'single_backline') {
        const t = this._selectTarget(actor, 'backline', Boolean(skill.ignoreTaunt));
        if (t) targets = [t];
        isSingleAttack = true;
      } else if (skill.targetType === 'single_lowest') {
        const t = this._selectTarget(actor, 'weakest', Boolean(skill.ignoreTaunt));
        if (t) targets = [t];
        isSingleAttack = true;
      } else if (skill.targetType === 'col_pierce') {
        // 聖騎士中衛：対象と同じ縦列（同col）最大2体貫通（大型4マスの占有列も判定）
        const primary = this._selectTarget(actor, null, false);
        if (primary) {
          const sameCol = enemies.filter(
            (e) => e.id !== primary.id && this.getUnitTiles(e).some((t) => t.col === primary.col)
          );
          sameCol.sort((a, b) => Math.abs(a.row - primary.row) - Math.abs(b.row - primary.row));
          targets = [primary, ...sameCol.slice(0, 1)];
        }
      } else if (skill.targetType === 'row_pierce') {
        // 弓兵後衛：対象と同じ横一列（同row）を貫通（大型4マスの占有行も判定・同一対象は重複ヒットしない）
        const primary = this._selectTarget(actor, null, false);
        if (primary) {
          targets = enemies
            .filter((e) => this.getUnitTiles(e).some((t) => t.row === primary.row))
            .sort((a, b) => b.col - a.col);
        }
      } else if (skill.targetType === 'cross_aoe') {
        // 大魔導士前衛：対象と十字隣接マス（大型4マスは4マスのいずれかが範囲内なら対象）
        const primary = this._selectTarget(actor, null, false);
        if (primary) {
          const pTiles = this.getUnitTiles(primary);
          targets = enemies.filter((e) =>
            this.getUnitTiles(e).some((et) =>
              pTiles.some((pt) => Math.abs(et.col - pt.col) + Math.abs(et.row - pt.row) <= 1)
            )
          );
        }
      } else if (skill.targetType === 'random_two') {
        // 大魔導士中衛：ランダムな敵2体
        const pool = [...enemies];
        while (targets.length < 2 && pool.length > 0) {
          const rIdx = Math.floor(Math.random() * pool.length);
          targets.push(pool.splice(rIdx, 1)[0]);
        }
      } else if (skill.targetType === 'enemy_all') {
        // 大魔導士後衛：敵全体
        targets = [...enemies];
      }

      if (targets.length === 0) return;

      const source = { kind: 'unit', unit: actor, team: actor.team, elem: actor.elem };

      // 2連撃などのマルチヒット（TimelineQueue による simTime ベース予約）
      if (skill.hits && skill.hits.length > 0) {
        const primaryTarget = targets[0];
        skill.hits.forEach((hit, hitIdx) => {
          const runHit = () => {
            if (!actor.alive || this.phase !== 'battle') return;
            // 1撃目で対象が倒れていたら、生存している次の敵へ自動ターゲット切替
            let currentTarget = primaryTarget;
            if (!currentTarget.alive) {
              currentTarget = this._selectTarget(actor, null, Boolean(skill.ignoreTaunt));
            }
            if (!currentTarget || !currentTarget.alive) return;

            this.emit({
              type: 'attackEffect',
              attackerId: actor.id,
              targetId: currentTarget.id,
              kind: skill.kind,
              skillId: skill.id,
              hitIndex: hitIdx,
              roleId: actor.roleId,
              elem: actor.elem,
              skillName: hitIdx === 0 ? skill.name : null
            });

            this._resolveSingleHit(source, currentTarget, {
              mult: hit.mult,
              kind: skill.kind,
              ailmentChance: hit.ailmentChance,
              isSingleAttack: true,
              sureHit: skill.sureHit,
              forceCrit: skill.forceCrit,
              extraCritChance: skill.extraCritChance,
              ignoreGuard: skill.ignoreGuard,
              ignoreDef: skill.ignoreDef
            });
          };

          if (hit.delay <= 0) {
            runHit();
          } else {
            this._schedule(hit.delay, runHit);
          }
        });
        return;
      }

      // 単発または範囲攻撃（全ターゲットへ一括ヒット後、呼び出し元でまとめて死亡＆強制前進）
      this.emit({
        type: 'attackEffect',
        attackerId: actor.id,
        targetId: targets[0].id,
        targetIds: targets.map((t) => t.id),
        kind: skill.kind,
        skillId: skill.id,
        hitIndex: 0,
        roleId: actor.roleId,
        elem: actor.elem,
        isAoe: targets.length > 1,
        skillName: skill.name
      });

      for (const target of targets) {
        if (!target.alive) continue;
        this._resolveSingleHit(source, target, {
          mult: skill.mult,
          kind: skill.kind,
          ailmentChance: skill.ailmentChance || 0,
          isSingleAttack,
          sureHit: skill.sureHit,
          forceCrit: skill.forceCrit,
          extraCritChance: skill.extraCritChance,
          ignoreGuard: skill.ignoreGuard,
          ignoreDef: skill.ignoreDef,
          atbDelay: skill.atbDelay || 0,
          lifeSteal: skill.lifeSteal || 0
        });
      }
    }

    _executeSupportOrHeal(actor, skill, allies) {
      const eff = this.getEffectiveStats(actor);
      let targets = [];

      if (skill.targetType === 'self') {
        targets = [actor];
      } else if (skill.targetType === 'ally_all') {
        targets = [...allies];
      } else if (skill.targetType === 'ally_lowest') {
        const sorted = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
        if (sorted[0]) targets = [sorted[0]];
      } else if (skill.targetType === 'ally_front_or_all') {
        const front = allies.filter((u) => u.col === 2);
        targets = front.length > 0 ? front : [...allies];
      }

      this.emit({
        type: 'skillBanner',
        unitId: actor.id,
        text: skill.name,
        color: skill.kind === 'heal' ? '#34d399' : '#60a5fa'
      });

      for (const t of targets) {
        if (!t.alive) continue;
        if (skill.flatHeal) {
          this._applyHeal(t, skill.flatHeal, actor);
        }
        if (skill.healMult) {
          this._applyHeal(t, Math.round(eff.atk * skill.healMult), actor);
        }
        if (skill.defBuff) {
          t.buffs.defUp = Math.max(t.buffs.defUp, skill.buffDuration || 6.0);
          this.emit({ type: 'buff', targetId: t.id, label: 'DEF UP' });
        }
        if (skill.atkBuff) {
          t.buffs.atkUp = Math.max(t.buffs.atkUp, skill.buffDuration || 6.5);
          this.emit({ type: 'buff', targetId: t.id, label: 'ATK UP' });
        }
        if (skill.taunt) {
          t.buffs.taunt = Math.max(t.buffs.taunt, skill.buffDuration || 7.0);
          this.emit({ type: 'buff', targetId: t.id, label: '挑発!' });
        }
        if (skill.shieldAmount) {
          t.shield = Math.min(skill.shieldCap || 120, t.shield + skill.shieldAmount);
          this.emit({ type: 'buff', targetId: t.id, label: `バリア+${skill.shieldAmount}` });
        }
      }
    }

    // -----------------------------------------------------------------
    // ダメージ計算・かばう・チェイン・属性連携コンボ（仕様7〜8）
    // -----------------------------------------------------------------

    /**
     * 攻撃1ヒット分の処理（ユニット攻撃・タロット攻撃の両方を型安全に処理）
     */
    _resolveSingleHit(source, originalTarget, opts) {
      if (!originalTarget || !originalTarget.alive) return 0;

      const isUnitSource = source.kind === 'unit';
      const attacker = isUnitSource ? source.unit : null;
      const atkEff = isUnitSource ? this.getEffectiveStats(attacker) : null;

      // 1. 前衛「かばう（GUARD）」判定（単体攻撃で中後衛狙いの場合）
      let target = originalTarget;
      let guardMult = 1.0;
      let guardedBy = null;

      if (opts.isSingleAttack && !opts.ignoreGuard && originalTarget.col < 2) {
        const guardians = this.getTeamUnits(originalTarget.team, true).filter(
          (u) => u.col === 2 && (u.roleId === 'paladin' || u.roleId === 'knight') && u.id !== originalTarget.id
        );
        for (const g of guardians) {
          const role = D.ROLES[g.roleId];
          if (Math.random() < role.guardChance) {
            target = g;
            guardMult = role.guardMult;
            guardedBy = g;
            break;
          }
        }
      }

      const defEff = this.getEffectiveStats(target);

      // 2. 命中・回避判定（必中やタロット以外）
      if (!opts.sureHit && isUnitSource) {
        const hitRate = Math.max(0.15, 1.0 - atkEff.accPenalty - defEff.evadeBonus);
        if (Math.random() > hitRate) {
          this.emit({ type: 'miss', targetId: target.id });
          return 0;
        }
      }

      // 3. 基礎ダメージ算出
      const isMagicOrIgnoreDef = opts.kind === 'magic' || Boolean(opts.ignoreDef);
      let baseDmg = 0;
      if (isUnitSource) {
        const rawPower = atkEff.atk * (opts.mult || 1.0);
        baseDmg = isMagicOrIgnoreDef
          ? Math.max(8, rawPower - defEff.def * 0.15)
          : Math.max(6, rawPower - defEff.def * 0.45);
      } else {
        // タロット等の固定威力魔法
        const rawPower = opts.flatPower || 60;
        baseDmg = Math.max(12, rawPower - defEff.def * 0.15);
      }

      // 4. 属性相性倍率
      const elemMult = D.getElementalMultiplier(source.elem, target.elem);

      // 5. 属性連携コンボ判定（状態異常中の敵へ異属性攻撃）
      let comboMult = 1.0;
      let triggeredCombo = null;
      if (source.elem) {
        const match = this._findTriggerableAilment(target, source.elem);
        if (match) {
          triggeredCombo = this._evaluateCombo(match.statusId, source.elem, target);
          comboMult = triggeredCombo.mult;
          // 連携発動時に元の状態異常を消費する
          delete target.statuses[match.statusId];
        }
      }

      // 6. チェイン更新＆倍率（ユニット攻撃のみチェインを繋ぐ）
      let chainMult = 1.0;
      if (isUnitSource && source.elem) {
        const ch = this.chain[source.team];
        if (ch.count > 0 && ch.timer > 0 && ch.lastUnitId !== attacker.id && ch.lastElem !== source.elem) {
          ch.count = Math.min(D.RULES.CHAIN_MAX, ch.count + 1);
        } else if (ch.count === 0) {
          ch.count = 1;
        }
        ch.lastUnitId = attacker.id;
        ch.lastElem = source.elem;
        ch.timer = D.RULES.CHAIN_WINDOW;
        if (ch.count > ch.maxChain) ch.maxChain = ch.count;
        chainMult = 1 + 0.10 * Math.max(0, ch.count - 1);
      }

      // 7. クリティカル判定
      let isCrit = false;
      if (opts.forceCrit) {
        isCrit = true;
      } else if (isUnitSource) {
        const critProb = Math.min(0.95, atkEff.crit + (opts.extraCritChance || 0));
        isCrit = Math.random() < critProb;
      }
      const critMult = isCrit ? 1.5 : 1.0;

      // 8. ファランクス物理軽減（-20%）
      const defForm = this.getTeamFormation(target.team);
      const phalanxMult = !isMagicOrIgnoreDef && defForm.id === 'phalanx' ? 0.80 : 1.0;

      // 9. 乱数補正（0.94〜1.06）
      const variance = 0.94 + Math.random() * 0.12;

      const preGuardDmg = baseDmg * elemMult * comboMult * chainMult * critMult * phalanxMult * variance;
      const finalDmg = Math.max(1, Math.round(preGuardDmg * guardMult));

      // かばう発動時の統計＆演出
      if (guardedBy) {
        const mitigated = Math.max(0, Math.round(preGuardDmg) - finalDmg);
        guardedBy.stats.guardMitigated += mitigated;
        this.emit({
          type: 'guard',
          guardianId: guardedBy.id,
          protectedId: originalTarget.id
        });
      }

      // 10. 単一のHP減算関数でダメージ適用
      const dealt = this._dealHpDamage(target, finalDmg, source);

      this.emit({
        type: 'damage',
        targetId: target.id,
        amount: dealt,
        elem: source.elem,
        elemMult,
        isCrit,
        guarded: Boolean(guardedBy),
        comboName: triggeredCombo ? triggeredCombo.name : null
      });

      // 11. 追加効果（ATB遅延・HP吸収）
      if (opts.atbDelay && target.alive) {
        target.atb = Math.max(0, target.atb - opts.atbDelay);
        this.emit({ type: 'floatingText', targetId: target.id, text: `ATB -${opts.atbDelay}%`, color: '#93c5fd' });
      }
      if (opts.lifeSteal && isUnitSource && attacker.alive && dealt > 0) {
        this._applyHeal(attacker, Math.max(1, Math.round(dealt * opts.lifeSteal)), attacker);
      }

      // 12. 連携コンボの追加効果を実行
      if (triggeredCombo) {
        if (source.team === 'ally') this.battleStats.allyCombos++;
        else this.battleStats.enemyCombos++;
        if (isUnitSource) attacker.stats.combosTriggered++;

        this.emit({
          type: 'combo',
          team: source.team,
          targetId: target.id,
          name: triggeredCombo.name,
          color: triggeredCombo.color
        });
        this.emit({
          type: 'log',
          tone: 'combo',
          text: `${triggeredCombo.name} 発動！（×${triggeredCombo.mult.toFixed(2)}）`
        });

        this._applyComboExtraEffect(triggeredCombo, source, target);
      } else if (opts.ailmentChance && opts.ailmentChance > 0 && target.alive && source.elem) {
        // 連携が発動しなかった場合のみ、属性相性による状態異常耐性を加味して付与判定
        const res = D.getAilmentResistance(source.elem, target.elem);
        const effChance = Math.min(0.98, Math.max(0.05, opts.ailmentChance * res.chanceMult));
        const roll = Math.random();
        if (roll < effChance) {
          const ailmentId = D.ELEMENTS[source.elem].ailment;
          this._applyAilment(target, ailmentId, res.durationDelta);
        } else if (res.chanceMult < 1.0 && roll < opts.ailmentChance) {
          // 属性耐性によって状態異常を防いだことを通知
          this.emit({
            type: 'resist',
            targetId: target.id
          });
        }
      }

      return dealt;
    }

    /**
     * 対象に付いている状態異常のうち、攻撃属性と異なる属性の異常を探す
     */
    _findTriggerableAilment(target, atkElem) {
      if (!atkElem) return null;
      for (const statusId of Object.keys(target.statuses)) {
        const info = D.AILMENTS[statusId];
        if (!info || !info.elem) continue; // shatter等は連携起点にならない
        if (info.elem !== atkElem) {
          return { statusId, info };
        }
      }
      return null;
    }

    _evaluateCombo(statusId, atkElem, target) {
      if (statusId === 'burn' && atkElem === 'wind') {
        return { id: 'fireSpread', name: '🔥 烈火拡散', mult: 1.40, color: '#ff7849' };
      }
      if (statusId === 'freeze' && atkElem === 'lightning') {
        return { id: 'electroShatter', name: '⚡ 感電砕氷', mult: 1.50, color: '#facc15' };
      }
      if (statusId === 'blind' && atkElem === 'ice') {
        return { id: 'frostStorm', name: '❄️ 極寒暴風', mult: 1.35, color: '#38bdf8' };
      }
      if (statusId === 'burn' && atkElem === 'lightning') {
        return { id: 'overload', name: '💥 過負荷爆轟', mult: 1.45, color: '#fb923c' };
      }
      if (statusId === 'poison' && (atkElem === 'fire' || atkElem === 'lightning' || atkElem === 'wind')) {
        return { id: 'miasmaBurst', name: '☠️ 瘴気爆燃', mult: 1.45, color: '#c084fc' };
      }
      if (statusId === 'holySeal' && atkElem !== 'light') {
        const mult = target.elem === 'dark' ? 1.75 : 1.50;
        return { id: 'holyPurge', name: '✨ 聖光浄化', mult, color: '#fde68a' };
      }
      return { id: 'resonance', name: '🌟 属性共鳴', mult: 1.25, color: '#a5b4fc' };
    }

    _applyComboExtraEffect(combo, source, target) {
      const targetTeamUnits = this.getTeamUnits(target.team, true);
      const sourceTeamUnits = this.getTeamUnits(source.team, true);

      if (combo.id === 'fireSpread') {
        // 隣接敵マスへ36ダメ拡散＋燃焼
        const neighbors = targetTeamUnits.filter(
          (u) => u.id !== target.id && Math.abs(u.col - target.col) + Math.abs(u.row - target.row) === 1
        );
        for (const n of neighbors) {
          const dealt = this._dealHpDamage(n, 36, source);
          this._applyAilment(n, 'burn');
          this.emit({ type: 'damage', targetId: n.id, amount: dealt, elem: 'fire' });
        }
      } else if (combo.id === 'electroShatter') {
        // 確定で麻痺＆砕氷
        if (target.alive) {
          this._applyAilment(target, 'paralyze');
          this._applyAilment(target, 'shatter');
        }
      } else if (combo.id === 'frostStorm') {
        // 敵全体へ氷結拡散
        for (const e of targetTeamUnits) {
          this._applyAilment(e, 'freeze');
        }
      } else if (combo.id === 'overload') {
        // 対象のATB -35%
        if (target.alive) {
          target.atb = Math.max(0, target.atb - 35);
        }
      } else if (combo.id === 'miasmaBurst') {
        // 固定42ダメージ追加
        if (target.alive) {
          const dealt = this._dealHpDamage(target, 42, source);
          this.emit({ type: 'damage', targetId: target.id, amount: dealt, elem: 'dark' });
        }
      } else if (combo.id === 'holyPurge') {
        // 攻撃者（ユニット攻撃時のみ型安全に回復！）＆最低HP割合味方を回復
        if (source.kind === 'unit' && source.unit.alive) {
          this._applyHeal(source.unit, 38, source.unit);
        }
        if (sourceTeamUnits.length > 0) {
          const lowest = [...sourceTeamUnits].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          const healer = source.kind === 'unit' ? source.unit : null;
          this._applyHeal(lowest, 45, healer);
        }
      }
    }

    _applyAilment(target, ailmentId, durationDelta = 0) {
      if (!target || !target.alive) return;
      const info = D.AILMENTS[ailmentId];
      if (!info) return;
      const duration = Math.max(2.5, info.duration + durationDelta);
      target.statuses[ailmentId] = {
        remaining: duration,
        tickTimer: 0
      };
      this.emit({
        type: 'ailment',
        targetId: target.id,
        ailmentId,
        label: `${info.icon}${info.name}`,
        color: info.color
      });
    }

    /**
     * すべてのHP減算を集約する単一関数（バリア吸収→HP減算→死亡フラグ）
     */
    _dealHpDamage(target, rawAmount, source) {
      if (!target || !target.alive) return 0;
      let remaining = Math.max(1, Math.round(rawAmount));
      const original = remaining;

      // バリア吸収
      if (target.shield > 0) {
        const absorbed = Math.min(target.shield, remaining);
        target.shield -= absorbed;
        remaining -= absorbed;
      }

      if (remaining > 0) {
        target.hp = Math.max(0, target.hp - remaining);
      }

      target.animHit = 1.0;
      target.stats.damageTaken += original;

      if (source && source.kind === 'unit' && source.unit) {
        source.unit.stats.damageDealt += original;
      }

      if (target.hp <= 0 && target.alive) {
        target.alive = false;
        target.hp = 0;
        target.shield = 0;
        target.statuses = {};
        if (source && source.kind === 'unit' && source.unit) {
          source.unit.stats.kills += 1;
        }
        this.emit({
          type: 'ko',
          unitId: target.id,
          team: target.team,
          name: target.name
        });
        this.emit({
          type: 'log',
          tone: 'ko',
          text: `💀 ${target.team === 'ally' ? '自軍' : '敵軍'}の${target.name}が戦闘不能！`
        });
      }

      return original;
    }

    /**
     * 1アクション内の全ヒット終了後にまとめて強制前進と勝敗判定を実行する
     */
    _flushDeathsAndAdvance() {
      this.enforceFrontLineAdvance('ally', true);
      this.enforceFrontLineAdvance('enemy', true);

      const allyAlive = this.getTeamUnits('ally', true).length;
      const enemyAlive = this.getTeamUnits('enemy', true).length;

      if (enemyAlive === 0 || allyAlive === 0) {
        this.phase = 'result';
        this.winner = enemyAlive === 0 ? 'ally' : 'enemy';
        this.enemyTarotPending = null;
        this.timeline = [];
        this.emit({
          type: 'result',
          winner: this.winner
        });
        this.emit({
          type: 'log',
          tone: 'system',
          text: this.winner === 'ally' ? '🏆 勝利！敵部隊を完全に撃破した！' : '💔 敗北…部隊が全滅した。編成を見直そう！'
        });
      }
    }

    _applyHeal(target, rawAmount, healerUnit = null) {
      if (!target || !target.alive) return 0;
      let amount = Math.max(1, Math.round(rawAmount));

      // クロス陣：中央(1,1)ユニットの被回復量 +30%
      const form = this.getTeamFormation(target.team);
      if (form.id === 'cross' && target.col === 1 && target.row === 1) {
        amount = Math.round(amount * 1.30);
      }

      const before = target.hp;
      target.hp = Math.min(target.maxHp, target.hp + amount);
      const actual = target.hp - before;

      if (healerUnit) {
        healerUnit.stats.healingDone += actual > 0 ? actual : amount;
      }

      this.emit({
        type: 'heal',
        targetId: target.id,
        amount
      });
      return actual;
    }

    // -----------------------------------------------------------------
    // タロットカード発動（自軍・敵軍共通／非ユニットSourceで型安全）
    // -----------------------------------------------------------------

    /**
     * 現在の敵軍がモンスター編成かどうかを返す（人間編成とは分離）
     */
    isEnemyMonsterArmy() {
      if (this.enemyFaction === 'human') return false;
      if (this.enemyFaction === 'monster') return true;
      return this.prepEnemySpec.some((u) => Boolean(u.monsterId));
    }

    /**
     * 敵軍がタロットを発動できる状態か判定する
     * - 人間編成：制限なし（常に発動可能）
     * - モンスター編成：ユニット 10（オーク呪術師）・17（ネクロマンサー）・18（闇の神官）のいずれかが戦場に生存中のみ発動可能
     */
    hasAliveEnemyTarotCaster() {
      if (!this.isEnemyMonsterArmy()) return true;
      const casters = D.RULES.MONSTER_TAROT_CASTERS || ['mon_10', 'mon_17', 'mon_18'];
      return this.getTeamUnits('enemy', true).some((u) => u.monsterId && casters.includes(u.monsterId));
    }

    /**
     * 敵軍が指定したタロットIDを使用可能か判定する
     * - モンスター編成は「THE SUN」を使用不可
     * - 人間編成は制限なし
     */
    canEnemyUseTarotId(tarotId) {
      if (!this.hasAliveEnemyTarotCaster()) return false;
      if (this.isEnemyMonsterArmy()) {
        const forbidden = D.RULES.MONSTER_FORBIDDEN_TAROTS || ['sun'];
        if (forbidden.includes(tarotId)) return false;
      }
      return true;
    }

    canCastTarot(team, tarotId) {
      if (this.phase !== 'battle') return false;
      const tarot = D.TAROTS.find((t) => t.id === tarotId);
      if (!tarot) return false;
      if (team === 'enemy' && !this.canEnemyUseTarotId(tarotId)) return false;
      return this.mana[team] >= tarot.cost;
    }

    castTarot(team, tarotId) {
      if (!this.canCastTarot(team, tarotId)) return false;
      const tarot = D.TAROTS.find((t) => t.id === tarotId);
      this.mana[team] = Math.max(0, this.mana[team] - tarot.cost);

      if (team === 'ally') this.battleStats.allyTarotsUsed++;
      else this.battleStats.enemyTarotsUsed++;

      const allies = this.getTeamUnits(team, true);
      const enemyTeam = team === 'ally' ? 'enemy' : 'ally';
      const enemies = this.getTeamUnits(enemyTeam, true);

      // 判別共用体風の非ユニット攻撃源（dummyAllyバグを構造的に根絶）
      const source = {
        kind: 'tarot',
        tarotId: tarot.id,
        team,
        elem: tarot.elem
      };

      this.emit({
        type: 'tarot',
        team,
        tarot
      });
      this.emit({
        type: 'log',
        tone: 'tarot',
        text: `🃏 ${team === 'ally' ? '自軍' : '敵軍'}アルカナ発動！【${tarot.name}（${tarot.jpName}）】`
      });

      if (tarot.id === 'sun') {
        if (enemies.length > 0) {
          this.emit({
            type: 'attackEffect',
            attackerId: null,
            targetId: enemies[0].id,
            targetIds: enemies.map((e) => e.id),
            kind: 'magic',
            skillId: 'tarot_sun',
            elem: tarot.elem,
            isAoe: true
          });
        }
        for (const e of enemies) {
          this._resolveSingleHit(source, e, {
            flatPower: tarot.power,
            kind: 'magic',
            ailmentChance: 1.0,
            sureHit: true,
            ignoreGuard: true
          });
          // 連携で消費されず生存していれば確定で聖印
          if (e.alive && !e.statuses.holySeal) {
            this._applyAilment(e, 'holySeal');
          }
        }
      } else if (tarot.id === 'empress') {
        for (const a of allies) {
          a.statuses = {};
          this._applyHeal(a, tarot.heal, null);
          this.emit({ type: 'buff', targetId: a.id, label: '浄化!' });
        }
      } else if (tarot.id === 'chariot') {
        const frontMid = enemies.filter((e) => e.col >= 1);
        const targets = frontMid.length > 0 ? frontMid : enemies;
        if (targets.length > 0) {
          this.emit({
            type: 'attackEffect',
            attackerId: null,
            targetId: targets[0].id,
            targetIds: targets.map((e) => e.id),
            kind: 'magic',
            skillId: 'tarot_chariot',
            elem: tarot.elem,
            isAoe: true
          });
        }
        for (const e of targets) {
          this._resolveSingleHit(source, e, {
            flatPower: tarot.power,
            kind: 'magic',
            ailmentChance: 1.0,
            sureHit: true,
            ignoreGuard: true
          });
          if (e.alive && !e.statuses.burn) {
            this._applyAilment(e, 'burn');
          }
        }
        for (const a of allies) {
          a.buffs.atkUp = Math.max(a.buffs.atkUp, tarot.buffDuration);
          a.buffs.spdUp = Math.max(a.buffs.spdUp, tarot.buffDuration);
          this.emit({ type: 'buff', targetId: a.id, label: 'ATK/SPD UP' });
        }
      } else if (tarot.id === 'tower') {
        if (enemies.length > 0) {
          this.emit({
            type: 'attackEffect',
            attackerId: null,
            targetId: enemies[0].id,
            targetIds: enemies.map((e) => e.id),
            kind: 'magic',
            skillId: 'tarot_tower',
            elem: tarot.elem,
            isAoe: true
          });
        }
        for (const e of enemies) {
          this._resolveSingleHit(source, e, {
            flatPower: tarot.power,
            kind: 'magic',
            ailmentChance: tarot.ailmentChance,
            sureHit: true,
            ignoreGuard: true
          });
        }
      }

      this._flushDeathsAndAdvance();
      return true;
    }

    /**
     * 敵AIタロット発動と1.5秒前予兆演出（Phase 2機能）
     * モンスター編成は 10/17/18 生存時のみ発動可能＆THE SUN除外、人間編成は制限なし
     */
    _updateEnemyTarotAI(dt) {
      if (this.enemyTarotCooldown > 0) {
        this.enemyTarotCooldown = Math.max(0, this.enemyTarotCooldown - dt);
      }

      // 予兆中のタロットが発動時刻に達したら実行（モンスター術師が直前に倒された場合は詠唱中断！）
      if (this.enemyTarotPending) {
        if (!this.canEnemyUseTarotId(this.enemyTarotPending.tarot.id)) {
          this.enemyTarotPending = null;
          this.emit({
            type: 'log',
            tone: 'system',
            text: '✨ 敵の術師（10/17/18）を撃破！敵アルカナの発動を阻止した！'
          });
          return;
        }
        if (this.simTime >= this.enemyTarotPending.castAt) {
          const tarot = this.enemyTarotPending.tarot;
          this.enemyTarotPending = null;
          if (this.canCastTarot('enemy', tarot.id)) {
            this.castTarot('enemy', tarot.id);
            this.enemyTarotCooldown = this.enemyTarotBaseCooldown || 5.0;
          }
        }
        return;
      }

      if (this.enemyTarotCooldown > 0) return;
      if (!this.hasAliveEnemyTarotCaster()) return;

      const enemies = this.getTeamUnits('enemy', true);
      const allies = this.getTeamUnits('ally', true);
      if (enemies.length === 0 || allies.length === 0) return;

      const avgHpRatio = enemies.reduce((s, u) => s + u.hp / u.maxHp, 0) / enemies.length;
      let chosen = null;

      // 戦況に応じたタロット選択（モンスター編成では THE SUN を除外）
      if (avgHpRatio < 0.65 && this.mana.enemy >= 4.2 && this.canEnemyUseTarotId('empress')) {
        chosen = D.TAROTS.find((t) => t.id === 'empress');
      } else if (this.mana.enemy >= 6.2 && allies.length >= 3 && this.canEnemyUseTarotId('tower')) {
        chosen = D.TAROTS.find((t) => t.id === 'tower');
      } else if (this.mana.enemy >= 5.3 && Math.random() < 0.04 && this.canEnemyUseTarotId('chariot')) {
        chosen = D.TAROTS.find((t) => t.id === 'chariot');
      } else if (this.mana.enemy >= 4.6 && Math.random() < 0.025 && this.canEnemyUseTarotId('sun')) {
        chosen = D.TAROTS.find((t) => t.id === 'sun');
      }

      if (chosen) {
        this.enemyTarotPending = {
          tarot: chosen,
          castAt: this.simTime + D.RULES.ENEMY_TAROT_TELEGRAPH
        };
        this.emit({
          type: 'tarotWarning',
          tarot: chosen,
          duration: D.RULES.ENEMY_TAROT_TELEGRAPH
        });
      }
    }

    /**
     * リザルト画面用の統計サマリーを返す
     */
    getResultSummary() {
      const sortScore = (u) => u.stats.damageDealt + u.stats.healingDone * 1.15 + u.stats.guardMitigated * 1.3;
      const allies = this.getTeamUnits('ally', false).sort((a, b) => sortScore(b) - sortScore(a));
      const enemies = this.getTeamUnits('enemy', false).sort((a, b) => sortScore(b) - sortScore(a));
      return {
        winner: this.winner,
        duration: this.simTime,
        allyMaxChain: this.chain.ally.maxChain,
        enemyMaxChain: this.chain.enemy.maxChain,
        battleStats: { ...this.battleStats },
        allies,
        enemies,
        mvpAllyId: allies[0] ? allies[0].id : null
      };
    }
  }

  TOG.BattleEngine = BattleEngine;
})(window);
