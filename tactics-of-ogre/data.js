/* =====================================================================
 * data.js — TACTICS OF OGRE マスターデータ定義
 * ロール（職業）・列スキル・属性相性・状態異常・連携コンボ・陣形・
 * タロットカード・プリセット部隊などの設定をまとめて管理します。
 * ===================================================================== */

(function (global) {
  'use strict';

  const TOG = (global.TacticsOgre = global.TacticsOgre || {});

  // 部隊編成のルール定数
  const RULES = {
    MAX_COST: 15,
    MAX_BONUS_COST: 9,  // 敗北ごとの採用コスト加算上限（+9）
    MAX_TOTAL_COST: 24, // 基本15pt + 最大加算9pt = MAX 24pt
    MAX_UNITS: 9,
    GRID_COLS: 3, // 0: 後衛, 1: 中衛, 2: 前衛
    GRID_ROWS: 3, // 0: 上段, 1: 中段, 2: 下段
    MANA_MAX: 10.0,
    MANA_RATE_BASE: 0.5,
    MANA_RATE_CROSS_BONUS: 0.15,
    CHAIN_WINDOW: 5.0,
    CHAIN_MAX: 6,
    OVERTIME_START: 45.0, // 45秒経過でオーバードライブ発動
    ENEMY_TAROT_TELEGRAPH: 1.5, // 敵タロット発動前の予兆秒数
    MONSTER_TAROT_CASTERS: ['mon_10', 'mon_17', 'mon_18'], // モンスター軍でタロット発動可能な術師ユニット
    MONSTER_FORBIDDEN_TAROTS: ['sun'], // モンスター軍が使用不可のタロット（THE SUN除外）
    ENEMY_STAT_MULT: 1.1, // 敵全体の基礎ステータス倍率（難易度調整：1.1x）
    SPEED_CYCLE: [0.25, 0.5, 1, 1.5, 2]
  };

  // 列の名前（日本語表記）
  const COL_LABELS = ['後衛', '中衛', '前衛'];
  const ROW_LABELS = ['上段', '中段', '下段'];

  // 6属性の定義（相性・耐性の解説付き）
  const ELEMENTS = {
    fire:      { id: 'fire',      name: '火', icon: '🔥', color: '#ff6b4a', glow: 'rgba(255, 107, 74, 0.45)', ailment: 'burn',     trait: '🌪️風に有利(+20%) ／ ❄️氷に不利(-20%)' },
    wind:      { id: 'wind',      name: '風', icon: '🌪️', color: '#34d399', glow: 'rgba(52, 211, 153, 0.45)', ailment: 'blind',    trait: '⚡雷に有利(+20%) ／ 🔥火に不利(-20%)' },
    lightning: { id: 'lightning', name: '雷', icon: '⚡', color: '#facc15', glow: 'rgba(250, 204, 21, 0.45)', ailment: 'paralyze', trait: '❄️氷に有利(+20%) ／ 🌪️風に不利(-20%)' },
    ice:       { id: 'ice',       name: '氷', icon: '❄️', color: '#38bdf8', glow: 'rgba(56, 189, 248, 0.45)', ailment: 'freeze',   trait: '🔥火に有利(+20%) ／ ⚡雷に不利(-20%)' },
    light:     { id: 'light',     name: '光', icon: '✨', color: '#fde68a', glow: 'rgba(253, 230, 138, 0.55)', ailment: 'holySeal', trait: '闇含む全属性から被ダメ -20% ＆ 全状態異常に高耐性' },
    dark:      { id: 'dark',      name: '闇', icon: '🌑', color: '#c084fc', glow: 'rgba(192, 132, 252, 0.50)', ailment: 'poison',   trait: '光を除く全属性へ攻撃 +20% ＆ 状態異常付与UP' }
  };

  const ELEMENT_ORDER = ['fire', 'wind', 'lightning', 'ice', 'light', 'dark'];

  // 4属性じゃんけんループ（有利方向: 火 -> 風 -> 雷 -> 氷 -> 火）
  const FOUR_ELEMENTS = ['fire', 'wind', 'lightning', 'ice'];
  const LOOP_ADVANTAGE = {
    fire: 'wind',
    wind: 'lightning',
    lightning: 'ice',
    ice: 'fire'
  };

  /**
   * 属性相性倍率を計算する（有利 1.2 / 不利 0.8 / 等倍 1.0）
   * - 光属性は闇を含む全属性から不利属性とみなされ、受けるダメージが -20% (×0.80)
   * - 闇属性は光を除くすべての属性を有利とみなし、攻撃が +20% (×1.20)
   * - 4属性（火→風→雷→氷→火）はじゃんけん相性（有利 +20% / 不利 -20%）
   */
  function getElementalMultiplier(atkElem, defElem) {
    if (!atkElem || !defElem) return 1.0;

    // 1. 防御側が光属性：闇を含む全属性から不利とみなされ被ダメ -20%
    if (defElem === 'light') {
      return 0.8;
    }

    // 2. 攻撃側が闇属性：光を除く全属性を有利とみなし攻撃 +20%
    if (atkElem === 'dark') {
      return 1.2;
    }

    // 3. 4属性ループ（同属性は等倍）
    if (atkElem === defElem) return 1.0;
    if (LOOP_ADVANTAGE[atkElem] === defElem) return 1.2;
    if (LOOP_ADVANTAGE[defElem] === atkElem) return 0.8;
    return 1.0;
  }

  /**
   * 属性相性による状態異常耐性（付与率倍率と持続時間補正）を計算する
   */
  function getAilmentResistance(atkElem, defElem) {
    if (!atkElem || !defElem) return { chanceMult: 1.0, durationDelta: 0 };

    // 光属性：全属性から不利とみなされるため、全状態異常に高耐性
    if (defElem === 'light') {
      return { chanceMult: 0.65, durationDelta: -1.5 };
    }

    // 同属性の状態異常には高い耐性を持つ（例：火に燃焼、氷に氷結）
    if (atkElem === defElem) {
      return { chanceMult: 0.50, durationDelta: -2.0 };
    }

    const mult = getElementalMultiplier(atkElem, defElem);
    // 有利属性からの攻撃：状態異常にかかりやすく持続も延長
    if (mult > 1.05) {
      return { chanceMult: 1.25, durationDelta: 1.2 };
    }
    // 不利属性からの攻撃：状態異常に耐性があり早く治る
    if (mult < 0.95) {
      return { chanceMult: 0.65, durationDelta: -1.5 };
    }

    return { chanceMult: 1.0, durationDelta: 0 };
  }

  /**
   * キャラクター（ロール）ごとの固定属性を返す
   * - 自軍：ロール固有の defaultElem
   * - 敵軍：ロール固有の属性（味方の光属性ロール＝聖騎士・僧侶は闇属性に固定）
   */
  function getRoleFixedElem(roleId, team = 'ally') {
    const role = ROLES[roleId];
    if (!role) return 'light';
    if (team === 'enemy' && role.defaultElem === 'light') {
      return 'dark';
    }
    return role.defaultElem;
  }

  // 7種の状態異常定義
  const AILMENTS = {
    burn:     { id: 'burn',     name: '燃焼', elem: 'fire',      icon: '🔥', color: '#fb923c', duration: 6.0, desc: '1秒ごとにスリップダメージ' },
    blind:    { id: 'blind',    name: '盲目', elem: 'wind',      icon: '💨', color: '#6ee7b7', duration: 6.0, desc: '攻撃命中率 -35%' },
    freeze:   { id: 'freeze',   name: '氷結', elem: 'ice',       icon: '❄️', color: '#7dd3fc', duration: 6.0, desc: 'ATB蓄積速度 -40%' },
    paralyze: { id: 'paralyze', name: '麻痺', elem: 'lightning', icon: '⚡', color: '#fde047', duration: 6.0, desc: '行動時35%で行動不能＋0.8秒スタン' },
    poison:   { id: 'poison',   name: '毒',   elem: 'dark',      icon: '☠️', color: '#d8b4fe', duration: 7.0, desc: '防御力 -30%' },
    holySeal: { id: 'holySeal', name: '聖印', elem: 'light',     icon: '✨', color: '#fef08a', duration: 7.0, desc: '対闇：全能力-25%＆命中-20%／連携起点' },
    shatter:  { id: 'shatter',  name: '砕氷', elem: null,        icon: '💠', color: '#67e8f9', duration: 5.0, desc: '防御力 -20%（感電砕氷で付与）' }
  };

  // 属性連携コンボ一覧（図鑑表示と判定基準に利用）
  const COMBO_RECIPES = [
    {
      id: 'fireSpread',
      name: '🔥 烈火拡散',
      ailment: 'burn',
      triggers: ['wind'],
      mult: 1.40,
      color: '#ff7849',
      desc: '燃焼＋風：×1.40 ／ 隣接敵へ36ダメ拡散＋燃焼'
    },
    {
      id: 'electroShatter',
      name: '⚡ 感電砕氷',
      ailment: 'freeze',
      triggers: ['lightning'],
      mult: 1.50,
      color: '#facc15',
      desc: '氷結＋雷：×1.50 ／ 確定で麻痺＆砕氷(DEF-20%)'
    },
    {
      id: 'frostStorm',
      name: '❄️ 極寒暴風',
      ailment: 'blind',
      triggers: ['ice'],
      mult: 1.35,
      color: '#38bdf8',
      desc: '盲目＋氷：×1.35 ／ 敵全体へ氷結を拡散付与'
    },
    {
      id: 'overload',
      name: '💥 過負荷爆轟',
      ailment: 'burn',
      triggers: ['lightning'],
      mult: 1.45,
      color: '#fb923c',
      desc: '燃焼＋雷：×1.45 ／ 対象のATB -35%押し戻し'
    },
    {
      id: 'miasmaBurst',
      name: '☠️ 瘴気爆燃',
      ailment: 'poison',
      triggers: ['fire', 'lightning', 'wind'],
      mult: 1.45,
      color: '#c084fc',
      desc: '毒＋火/雷/風：×1.45 ／ 固定42ダメージ追加'
    },
    {
      id: 'holyPurge',
      name: '✨ 聖光浄化',
      ailment: 'holySeal',
      triggers: ['fire', 'wind', 'lightning', 'ice', 'dark'],
      mult: 1.50,
      multVsDark: 1.75,
      color: '#fde68a',
      desc: '聖印＋光以外：×1.50(対闇×1.75) ／ 攻撃者38＆味方45回復'
    },
    {
      id: 'resonance',
      name: '🌟 属性共鳴',
      ailment: null,
      triggers: [],
      mult: 1.25,
      color: '#a5b4fc',
      desc: 'その他異属性の異常＋追撃：×1.25 汎用共鳴ボーナス'
    }
  ];

  // 全6ロールの基礎ステータスと、列ごと（0:後衛, 1:中衛, 2:前衛）のスキル定義
  const ROLES = {
    paladin: {
      id: 'paladin',
      name: '聖騎士',
      shortName: '聖騎',
      jobIcon: '🛡️',
      raceGender: '人間／男',
      sprite: './assets/char-paladin.png',
      hdSprite: './assets/char-paladin-hd.png',
      cost: 4,
      defaultElem: 'light',
      hp: 390,
      atk: 42,
      def: 26,
      spd: 26,
      crit: 0.14,
      guardChance: 0.62,
      guardMult: 0.68,
      bodyColor: '#f5d061',
      accentColor: '#fef9c3',
      roleNote: '高耐久＆かばうで前線を守る攻防一体の要',
      skills: {
        2: {
          id: 'holy_rush',
          name: 'ホーリーラッシュ',
          tag: '物理/盾',
          kind: 'physical',
          targetType: 'single',
          hits: [
            { mult: 0.72, ailmentChance: 0.65, delay: 0 },
            { mult: 0.72, ailmentChance: 0.35, delay: 0.18 }
          ],
          desc: '2連撃（×0.72×2）＋異常65%/35%。前衛かばう有効。'
        },
        1: {
          id: 'holy_lance',
          name: 'ホーリーランス',
          tag: '貫通',
          kind: 'physical',
          targetType: 'col_pierce',
          mult: 0.92,
          ailmentChance: 0.60,
          desc: '対象と同じ縦列（最大2体）を貫通（×0.92）。'
        },
        0: {
          id: 'holy_blessing',
          name: '聖なる加護',
          tag: '支援',
          kind: 'support',
          targetType: 'ally_all',
          defBuff: 0.35,
          buffDuration: 6.0,
          flatHeal: 24,
          desc: '味方全体にDEF+35%(6秒)＋HP24回復。'
        }
      }
    },
    wizard: {
      id: 'wizard',
      name: '魔導士',
      shortName: '魔導',
      jobIcon: '🪄',
      raceGender: 'エルフ／女',
      sprite: './assets/char-wizard.png',
      hdSprite: './assets/char-wizard-hd.png',
      cost: 4,
      defaultElem: 'lightning',
      hp: 225,
      atk: 54,
      def: 12,
      spd: 25,
      crit: 0.16,
      guardChance: 0,
      guardMult: 1,
      bodyColor: '#6366f1',
      accentColor: '#c7d2fe',
      roleNote: '圧倒的な範囲魔法で敵部隊を一掃する切り札',
      skills: {
        2: {
          id: 'element_burst',
          name: 'エレメントバースト',
          tag: '魔法/速攻',
          kind: 'magic',
          targetType: 'cross_aoe',
          mult: 0.92,
          ailmentChance: 0.75,
          desc: '対象と十字隣接マスへ範囲魔法（×0.92・異常75%）。'
        },
        1: {
          id: 'chain_cast',
          name: 'チェインキャスト',
          tag: '魔法/連鎖',
          kind: 'magic',
          targetType: 'random_two',
          mult: 1.05,
          ailmentChance: 0.70,
          desc: 'ランダムな敵2体へ連鎖魔法（×1.05・異常70%）。'
        },
        0: {
          id: 'catastrophe',
          name: 'カタストロフ',
          tag: '魔法/全体',
          kind: 'magic',
          targetType: 'enemy_all',
          mult: 0.85,
          ailmentChance: 0.58,
          desc: '敵全体へ属性大魔法（×0.85・異常58%）。'
        }
      }
    },
    knight: {
      id: 'knight',
      name: '重戦士',
      shortName: '重戦',
      jobIcon: '🪓',
      raceGender: 'ドワーフ／男',
      sprite: './assets/char-knight.png',
      hdSprite: './assets/char-knight-hd.png',
      cost: 3,
      defaultElem: 'ice',
      hp: 345,
      atk: 32,
      def: 28,
      spd: 22,
      crit: 0.08,
      guardChance: 0.72,
      guardMult: 0.55,
      bodyColor: '#60a5fa',
      accentColor: '#dbeafe',
      roleNote: '最高防御と強かばう・遅延・バリアで鉄壁の守り',
      skills: {
        2: {
          id: 'shield_bash',
          name: 'シールドバッシュ',
          tag: '物理/強盾',
          kind: 'physical',
          targetType: 'single',
          mult: 1.10,
          ailmentChance: 0.80,
          atbDelay: 30,
          desc: '盾打撃（×1.10）＋対象ATB-30%遅延＋異常80%。強かばう有効。'
        },
        1: {
          id: 'taunt_roar',
          name: '挑発の鬨',
          tag: '挑発',
          kind: 'support',
          targetType: 'self',
          defBuff: 0.35,
          taunt: true,
          buffDuration: 7.0,
          desc: '自身にDEF+35%＆挑発(7秒)を付与して敵の攻撃を引きつける。'
        },
        0: {
          id: 'iron_command',
          name: '鉄壁の号令',
          tag: '支援',
          kind: 'support',
          targetType: 'ally_front_or_all',
          shieldAmount: 65,
          shieldCap: 120,
          defBuff: 0.35,
          buffDuration: 6.5,
          desc: '味方前衛(不在時全体)に吸収バリア+65(上限120)＋DEF+35%。'
        }
      }
    },
    priest: {
      id: 'priest',
      name: '僧侶',
      shortName: '僧侶',
      jobIcon: '✝️',
      raceGender: '人間／男',
      sprite: './assets/char-priest.png',
      hdSprite: './assets/char-priest-hd.png',
      cost: 3,
      defaultElem: 'light',
      hp: 220,
      atk: 38,
      def: 15,
      spd: 25,
      crit: 0.10,
      guardChance: 0,
      guardMult: 1,
      bodyColor: '#34d399',
      accentColor: '#d1fae5',
      roleNote: '単体大回復・全体回復・攻撃バフで部隊を支える',
      skills: {
        2: {
          id: 'holy_mace',
          name: 'ホーリーメイス',
          tag: '吸収',
          kind: 'magic',
          targetType: 'single',
          mult: 1.00,
          ailmentChance: 0.75,
          lifeSteal: 0.60,
          desc: '属性打撃（×1.00・異常75%）＋与ダメージの60%をHP吸収。'
        },
        1: {
          id: 'high_heal',
          name: 'ハイヒール',
          tag: '単体回復',
          kind: 'heal',
          targetType: 'ally_lowest',
          healMult: 1.55,
          atkBuff: 0.25,
          buffDuration: 6.5,
          desc: '最低HP割合の味方を大回復（ATK×1.55）＋ATK+25%(6.5秒)。'
        },
        0: {
          id: 'area_heal',
          name: 'エリアヒール',
          tag: '全体回復',
          kind: 'heal',
          targetType: 'ally_all',
          healMult: 0.82,
          desc: '味方全員のHPを同時に回復（ATK×0.82）。'
        }
      }
    },
    blader: {
      id: 'blader',
      name: '剣士',
      shortName: '剣士',
      jobIcon: '⚔️',
      raceGender: '人間／女',
      sprite: './assets/char-blader.png',
      hdSprite: './assets/char-blader-hd.png',
      cost: 2,
      defaultElem: 'fire',
      hp: 175,
      atk: 31,
      def: 11,
      spd: 36,
      crit: 0.22,
      guardChance: 0,
      guardMult: 1,
      bodyColor: '#fb7185',
      accentColor: '#ffe4e6',
      roleNote: '低コスト高回転。連撃と状態異常でチェインを回す',
      skills: {
        2: {
          id: 'twin_slash',
          name: 'ツインスラッシュ',
          tag: '連撃',
          kind: 'physical',
          targetType: 'single',
          hits: [
            { mult: 0.78, ailmentChance: 0.70, delay: 0 },
            { mult: 0.78, ailmentChance: 0.40, delay: 0.16 }
          ],
          desc: '高速2連撃（×0.78×2）＋異常70%/40%。'
        },
        1: {
          id: 'shadow_bind',
          name: '影縫い',
          tag: '後衛妨害',
          kind: 'physical',
          targetType: 'single_backline',
          mult: 0.95,
          ailmentChance: 0.85,
          desc: '敵後衛を優先して投擲攻撃（×0.95・高異常85%）。'
        },
        0: {
          id: 'vital_strike',
          name: '急所狙い',
          tag: '必殺',
          kind: 'physical',
          targetType: 'single_lowest',
          mult: 1.05,
          ailmentChance: 0.75,
          sureHit: true,
          forceCrit: true,
          ignoreGuard: true,
          ignoreTaunt: true,
          desc: '最低HP敵へ必中・確定クリティカル・かばう無視（×1.05）。'
        }
      }
    },
    archer: {
      id: 'archer',
      name: '弓兵',
      shortName: '弓兵',
      jobIcon: '🏹',
      raceGender: 'エルフ／女',
      sprite: './assets/char-archer.png',
      hdSprite: './assets/char-archer-hd.png?v=2',
      cost: 2,
      defaultElem: 'wind',
      hp: 150,
      atk: 29,
      def: 9,
      spd: 38,
      crit: 0.20,
      guardChance: 0,
      guardMult: 1,
      bodyColor: '#a3e635',
      accentColor: '#ecfccb',
      roleNote: '最速ATBの遠距離手数役。後衛狙撃・貫通・連携起点',
      skills: {
        2: {
          id: 'quick_shot',
          name: 'クイックショット',
          tag: '回避/連射',
          kind: 'physical',
          targetType: 'single',
          selfEvadeBuff: 0.30,
          buffDuration: 5.5,
          hits: [
            { mult: 0.68, ailmentChance: 0.65, delay: 0 },
            { mult: 0.68, ailmentChance: 0.35, delay: 0.14 }
          ],
          desc: '自身に回避+30%(5.5秒)＋高速2連射（×0.68×2）。'
        },
        1: {
          id: 'snipe',
          name: 'スナイプ',
          tag: '狙撃',
          kind: 'physical',
          targetType: 'single_backline',
          mult: 1.15,
          extraCritChance: 0.50,
          ailmentChance: 0.80,
          ignoreTaunt: true,
          desc: '敵後衛優先の精密射撃（×1.15・追加50%クリ・異常80%）。'
        },
        0: {
          id: 'piercing_arrow',
          name: 'ピアシングアロー',
          tag: '貫通',
          kind: 'magic', // 防御無視のため魔法計算（DEF×0.15）相当
          ignoreDef: true,
          targetType: 'row_pierce',
          mult: 0.88,
          ailmentChance: 0.60,
          desc: '対象と同じ横一列を貫通・防御無視（×0.88・異常60%）。'
        }
      }
    }
  };

  const ROLE_ORDER = ['paladin', 'wizard', 'knight', 'priest', 'blader', 'archer'];

  // 6種類の陣形定義（優先度順）
  // previewSlots は条件成立の必須配置マス（3体・4体・5体構成を正確に表現）
  // optionalSlots は強制前進防止のため実編成で追加が必要な補助マス
  // layoutSlots はワンクリック適用時の優先配置先（col=2から埋まるよう調整済み）
  const FORMATIONS = [
    {
      id: 'phalanx',
      name: 'ファランクス',
      icon: '🛡️',
      color: '#facc15',
      unitBadge: '3体〜',
      condition: '最前列（前衛）に3体すべて配置',
      bonus: '味方全体の物理被ダメージ -20%',
      detail: '前衛3体で鉄壁の盾壁を築く防御陣形。前衛のかばう持ちと組み合わせると圧倒的な硬さを発揮します。',
      minUnits: 3,
      previewSlots: [
        { col: 2, row: 0 }, { col: 2, row: 1 }, { col: 2, row: 2 }
      ],
      optionalSlots: [],
      layoutSlots: [
        { col: 2, row: 1 }, { col: 2, row: 0 }, { col: 2, row: 2 },
        { col: 1, row: 1 }, { col: 1, row: 0 }, { col: 1, row: 2 },
        { col: 0, row: 1 }, { col: 0, row: 0 }, { col: 0, row: 2 }
      ]
    },
    {
      id: 'cross',
      name: 'クロス陣',
      icon: '✚',
      color: '#eab308',
      unitBadge: '5体〜',
      condition: '中央＋前後左右の十字5マスに配置',
      bonus: '中央の被回復 +30% ／ タロットマナ回復 +0.15/秒（計+0.65/秒）',
      detail: '十字の5体で組む万能陣形。中央ユニットの回復力が上がり、タロットカードの発動サイクルも最速になります。',
      minUnits: 5,
      previewSlots: [
        { col: 2, row: 1 }, { col: 1, row: 0 }, { col: 1, row: 1 }, { col: 1, row: 2 }, { col: 0, row: 1 }
      ],
      optionalSlots: [],
      layoutSlots: [
        { col: 2, row: 1 }, { col: 1, row: 1 }, { col: 1, row: 0 },
        { col: 1, row: 2 }, { col: 0, row: 1 },
        { col: 2, row: 0 }, { col: 2, row: 2 }, { col: 0, row: 0 }, { col: 0, row: 2 }
      ]
    },
    {
      id: 'triangle',
      name: '魔導トライアングル',
      icon: '🔺',
      color: '#38bdf8',
      unitBadge: '3体条件 (実編成4体〜)',
      condition: '中衛中央に1体 ＋ 後衛に2体以上（※空白列防止のため前衛にも1体必要）',
      bonus: '味方全体のATB行動速度 +25%',
      detail: '中衛中央と後衛2体の三角形（3体）が条件の速攻陣形。全員の行動ゲージが高速化し、手数と連携コンボで圧倒できます。',
      minUnits: 4, // 強制前進整合のため前衛に最低1体必要
      previewSlots: [
        { col: 1, row: 1 }, { col: 0, row: 0 }, { col: 0, row: 2 }
      ],
      optionalSlots: [
        { col: 2, row: 1 }
      ],
      layoutSlots: [
        { col: 2, row: 1 }, { col: 1, row: 1 }, { col: 0, row: 0 }, { col: 0, row: 2 },
        { col: 2, row: 0 }, { col: 2, row: 2 }, { col: 1, row: 0 }, { col: 1, row: 2 }, { col: 0, row: 1 }
      ]
    },
    {
      id: 'gyorin',
      name: '魚鱗の陣',
      icon: '🐟',
      color: '#fb923c',
      unitBadge: '4体〜',
      condition: '前衛中央に1体 ＋ 中衛に2体以上 ＋ 後衛に1体以上',
      bonus: '前衛ユニットのATK（攻撃力） +20%',
      detail: '前衛中央を先端に4体以上で組む楔（くさび）型の突破陣形。最前線のエース火力を底上げして敵前衛を素早く崩せます。',
      minUnits: 4,
      previewSlots: [
        { col: 2, row: 1 }, { col: 1, row: 0 }, { col: 1, row: 2 }, { col: 0, row: 1 }
      ],
      optionalSlots: [],
      layoutSlots: [
        { col: 2, row: 1 }, { col: 1, row: 0 }, { col: 1, row: 2 }, { col: 0, row: 1 },
        { col: 1, row: 1 }, { col: 2, row: 0 }, { col: 2, row: 2 }, { col: 0, row: 0 }, { col: 0, row: 2 }
      ]
    },
    {
      id: 'kakuyoku',
      name: '鶴翼の陣',
      icon: '🦅',
      color: '#f43f5e',
      unitBadge: '4体〜',
      condition: '左端の列（上段）に2体以上 ＆ 右端の列（下段）に2体以上',
      bonus: '後衛ユニットのATK / MAG（攻撃・魔法力） +20%',
      detail: '両翼に2体ずつ（計4体〜）広げて敵を包み込む包囲陣形。後衛に置いた大魔導士や弓兵の全体・貫通火力を最大化します。',
      minUnits: 4,
      previewSlots: [
        { col: 2, row: 0 }, { col: 2, row: 2 }, { col: 1, row: 0 }, { col: 1, row: 2 }
      ],
      optionalSlots: [],
      layoutSlots: [
        { col: 2, row: 0 }, { col: 2, row: 2 }, { col: 1, row: 0 }, { col: 1, row: 2 },
        { col: 0, row: 0 }, { col: 0, row: 2 }, { col: 2, row: 1 }, { col: 1, row: 1 }, { col: 0, row: 1 }
      ]
    },
    {
      id: 'scatter',
      name: '散開陣',
      icon: '💨',
      color: '#94a3b8',
      unitBadge: '1体〜 (自由配置)',
      condition: '上記5陣形の条件に当てはまらない自由な配置',
      bonus: '味方全体の回避率 +15%',
      detail: '特定の陣形を組まないときに自動発動する基本陣形。人数が減った終盤でも回避アップで粘り強く戦えます。',
      minUnits: 1,
      previewSlots: [
        { col: 2, row: 0 }, { col: 1, row: 2 }, { col: 0, row: 0 }
      ],
      optionalSlots: [],
      layoutSlots: [
        { col: 2, row: 0 }, { col: 1, row: 2 }, { col: 0, row: 0 },
        { col: 2, row: 2 }, { col: 1, row: 0 }, { col: 0, row: 2 },
        { col: 2, row: 1 }, { col: 1, row: 1 }, { col: 0, row: 1 }
      ]
    }
  ];

  // タロットカード4種定義
  const TAROTS = [
    {
      id: 'sun',
      name: 'THE SUN',
      jpName: '太陽の審判',
      icon: '☀️',
      cost: 4,
      elem: 'light',
      color: '#fde047',
      power: 62,
      desc: '敵全体へ光魔法(威力62)＋確定で「聖印」付与'
    },
    {
      id: 'empress',
      name: 'THE EMPRESS',
      jpName: '女帝の慈愛',
      icon: '🌿',
      cost: 4,
      elem: null,
      color: '#34d399',
      heal: 100,
      desc: '味方全員をHP100回復＋すべての状態異常を浄化'
    },
    {
      id: 'chariot',
      name: 'THE CHARIOT',
      jpName: '戦車の進撃',
      icon: '🔥',
      cost: 5,
      elem: 'fire',
      color: '#fb923c',
      power: 78,
      buffDuration: 8.0,
      desc: '敵前中衛へ火大ダメ(威力78)＋確定燃焼。味方全体ATK/SPD+25%(8秒)'
    },
    {
      id: 'tower',
      name: 'THE TOWER',
      jpName: '崩壊の塔',
      icon: '🌩️',
      cost: 6,
      elem: 'lightning',
      color: '#a78bfa',
      power: 70,
      ailmentChance: 0.90,
      desc: '敵全体へ落雷魔法(威力70)＋90%で「麻痺」付与（連携発動可）'
    }
  ];

  // 作戦AI 5種類
  const TACTICS = [
    { id: 'balanced',  name: 'バランス',   desc: '前衛から順に攻撃する標準作戦' },
    { id: 'strongest', name: '最強狙い',   desc: '現在HPが最も高い敵を優先' },
    { id: 'weakest',   name: '弱者狙い',   desc: '現在HPが最も低い敵を集中撃破' },
    { id: 'backline',  name: '後衛狙い',   desc: '後衛の魔導士・司祭を優先狙い' },
    { id: 'combo',     name: '連携優先',   desc: '異属性の状態異常の敵を狙いコンボ発動' }
  ];

  // 自軍プリセット（すべて15pt・役割ごとの固定属性・3列整合済み）
  const ALLY_PRESETS = [
    {
      id: 'elite',
      name: '👑 少数精鋭 (4体/15pt)',
      desc: '光属性の鉄壁かばう＋雷大魔法の王道精鋭型',
      units: [
        { role: 'paladin', elem: 'light',     col: 2, row: 0 },
        { role: 'paladin', elem: 'light',     col: 2, row: 2 },
        { role: 'priest',  elem: 'light',     col: 1, row: 1 },
        { role: 'wizard',  elem: 'lightning', col: 0, row: 1 }
      ]
    },
    {
      id: 'swarm',
      name: '🌊 手数重視 (7体/15pt)',
      desc: '剣士(火)＋弓兵(風)で烈火拡散コンボ連打＆僧侶(光)支援',
      units: [
        { role: 'blader', elem: 'fire',  col: 2, row: 0 },
        { role: 'blader', elem: 'fire',  col: 2, row: 1 },
        { role: 'blader', elem: 'fire',  col: 2, row: 2 },
        { role: 'archer', elem: 'wind',  col: 1, row: 0 },
        { role: 'priest', elem: 'light', col: 1, row: 1 },
        { role: 'archer', elem: 'wind',  col: 1, row: 2 },
        { role: 'archer', elem: 'wind',  col: 0, row: 1 }
      ]
    },
    {
      id: 'balanced',
      name: '⚖️ バランス部隊 (6体/15pt)',
      desc: '光・火・風の3属性と3列の厚みを両立した標準編成',
      units: [
        { role: 'paladin', elem: 'light', col: 2, row: 1 },
        { role: 'blader',  elem: 'fire',  col: 2, row: 0 },
        { role: 'blader',  elem: 'fire',  col: 1, row: 2 },
        { role: 'priest',  elem: 'light', col: 1, row: 1 },
        { role: 'archer',  elem: 'wind',  col: 0, row: 0 },
        { role: 'archer',  elem: 'wind',  col: 0, row: 2 }
      ]
    }
  ];

  // 敵モンスターのティア区分（Tier = コスト1〜4pt／属性はすべて兵種・ロールに完全連動）
  const MONSTER_TIERS = {
    1: { tier: 1, cost: 1, name: 'TIER 1（コスト1）：ゴブリン＆軽装斥候部隊', badge: 'TIER 1', color: '#4ade80', note: 'コスト1pt・軽装・高回転の斥候と魔狼（属性は兵種固定）' },
    2: { tier: 2, cost: 2, name: 'TIER 2（コスト2）：オーク主力歩兵部隊',     badge: 'TIER 2', color: '#38bdf8', note: 'コスト2pt・攻防バランスの整った主力歩兵＆呪術師（属性は兵種固定）' },
    3: { tier: 3, cost: 3, name: 'TIER 3（コスト3）：大型・重量級部隊',       badge: 'TIER 3', color: '#fb923c', note: 'コスト3pt・14/15は4マス占有＆能力3.0倍の超大型戦力（属性は兵種固定）' },
    4: { tier: 4, cost: 4, name: 'TIER 4（コスト4）：魔法・幹部・ボス部隊',   badge: 'TIER 4', color: '#c084fc', note: 'コスト4pt・最強の暗黒幹部＆魔王軍（属性は兵種固定）' }
  };

  // 敵モンスター20体マスター定義（人間6ロールと役割が対になる設計・Tier=コスト・全透過PNG右向き高精細）
  // すべての敵キャラ属性は兵種（ロール）固定：剣士=火 / 弓兵=風 / 魔導士=雷 / 重戦士=氷 / 聖騎士・僧侶=闇
  // tileSpan: 2 の大型モンスター（14・15）は 2×2＝4マスを占有し、能力も通常サイズの 3.0 倍
  const MONSTERS = {
    // --- TIER 1（コスト1）: ゴブリン＆軽装斥候部隊 ---
    mon_01: {
      id: 'mon_01', num: '01', name: 'ゴブリン斥候', enName: 'Goblin Scout',
      tier: 1, cost: 1, role: 'blader', elem: 'fire', tileSpan: 1,
      sprite: './assets/mon-01.png', faceFlip: 1, heightPx: 164, shadowScale: 0.86,
      statMult: { hp: 0.92, atk: 0.95, def: 0.92, spd: 1.04 },
      note: '双短剣で切り込む卑劣な軽量斥候（対ロール：剣士／🔥火）'
    },
    mon_02: {
      id: 'mon_02', num: '02', name: 'ゴブリン弓兵', enName: 'Goblin Archer',
      tier: 1, cost: 1, role: 'archer', elem: 'wind', tileSpan: 1,
      sprite: './assets/mon-02.png', faceFlip: 1, heightPx: 170, shadowScale: 0.84,
      statMult: { hp: 0.92, atk: 0.96, def: 0.92, spd: 1.04 },
      note: '軽装の遠距離射撃で後衛を狙う（対ロール：弓兵／🌪️風）'
    },
    mon_03: {
      id: 'mon_03', num: '03', name: 'ゴブリン略奪兵', enName: 'Goblin Marauder',
      tier: 1, cost: 1, role: 'blader', elem: 'fire', tileSpan: 1,
      sprite: './assets/mon-03.png', faceFlip: 1, heightPx: 170, shadowScale: 0.88,
      statMult: { hp: 0.95, atk: 1.00, def: 0.94, spd: 1.05 },
      note: '錆びた曲刀の連撃で隊列をかき乱す略奪兵（対ロール：剣士／🔥火）'
    },
    mon_04: {
      id: 'mon_04', num: '04', name: 'ワーグ', enName: 'Wild Warg',
      tier: 1, cost: 1, role: 'blader', elem: 'fire', tileSpan: 1,
      sprite: './assets/mon-04.png', faceFlip: 1, heightPx: 158, shadowScale: 1.08,
      statMult: { hp: 0.96, atk: 1.02, def: 0.90, spd: 1.12 },
      note: '鋭い牙と最速クラスの機動で噛みつく獰猛な魔狼（対ロール：剣士／🔥火）'
    },
    mon_05: {
      id: 'mon_05', num: '05', name: 'ワーグ・ライダー', enName: 'Warg Rider',
      tier: 1, cost: 1, role: 'blader', elem: 'fire', tileSpan: 1,
      sprite: './assets/mon-05.png', faceFlip: 1, heightPx: 194, shadowScale: 1.14,
      statMult: { hp: 0.94, atk: 1.00, def: 0.94, spd: 1.08 },
      note: '魔狼の機動力と長槍の連撃で斬り込む軽騎兵（対ロール：剣士／🔥火）'
    },

    // --- TIER 2（コスト2）: オーク主力歩兵部隊 ---
    mon_06: {
      id: 'mon_06', num: '06', name: 'オーク歩兵', enName: 'Orc Footman',
      tier: 2, cost: 2, role: 'blader', elem: 'fire', tileSpan: 1,
      sprite: './assets/mon-06.png', faceFlip: 1, heightPx: 206, shadowScale: 0.98,
      statMult: { hp: 1.04, atk: 1.02, def: 1.04, spd: 1.00 },
      note: '黒鉄兜と長剣で前中列から斬り込む主力戦士（対ロール：剣士／🔥火）'
    },
    mon_07: {
      id: 'mon_07', num: '07', name: 'オーク重装兵', enName: 'Orc Ironclad',
      tier: 2, cost: 2, role: 'knight', elem: 'ice', tileSpan: 1,
      sprite: './assets/mon-07.png', faceFlip: 1, heightPx: 214, shadowScale: 1.06,
      statMult: { hp: 1.02, atk: 1.00, def: 1.04, spd: 0.98 },
      note: '黒鉄甲冑と大盾で味方をかばう鉄壁の盾兵（対ロール：重戦士／❄️氷）'
    },
    mon_08: {
      id: 'mon_08', num: '08', name: 'オーク狂戦士', enName: 'Orc Berserker',
      tier: 2, cost: 2, role: 'blader', elem: 'fire', tileSpan: 1,
      sprite: './assets/mon-08.png', faceFlip: 1, heightPx: 210, shadowScale: 1.02,
      statMult: { hp: 1.05, atk: 1.08, def: 0.95, spd: 1.02 },
      note: '双斧の烈火連撃で前線を斬り裂く猛将（対ロール：剣士／🔥火）'
    },
    mon_09: {
      id: 'mon_09', num: '09', name: 'オーク弩弓兵', enName: 'Orc Crossbowman',
      tier: 2, cost: 2, role: 'archer', elem: 'wind', tileSpan: 1,
      sprite: './assets/mon-09.png', faceFlip: 1, heightPx: 204, shadowScale: 0.96,
      statMult: { hp: 1.04, atk: 1.06, def: 1.02, spd: 0.98 },
      note: '重クロスボウで精密狙撃・貫通射撃を放つ（対ロール：弓兵／🌪️風）'
    },
    mon_10: {
      id: 'mon_10', num: '10', name: 'オーク呪術師', enName: 'Orc Shaman',
      tier: 2, cost: 2, role: 'priest', elem: 'dark', tileSpan: 1,
      sprite: './assets/mon-10.png', faceFlip: 1, heightPx: 212, shadowScale: 1.00,
      statMult: { hp: 1.00, atk: 1.02, def: 0.98, spd: 1.00 },
      note: '邪悪な骨杖と闇の呪術で味方を癒し鼓舞する祈祷師（対ロール：僧侶／🌑闇）'
    },

    // --- TIER 3（コスト3）: 大型・重量級部隊（14・15は4マス大型＆能力3.0倍） ---
    mon_11: {
      id: 'mon_11', num: '11', name: 'オーガ棍棒兵', enName: 'Ogre Mauler',
      tier: 3, cost: 3, role: 'blader', elem: 'fire', tileSpan: 1,
      sprite: './assets/mon-11.png', faceFlip: 1, heightPx: 236, shadowScale: 1.14,
      statMult: { hp: 1.14, atk: 1.12, def: 1.04, spd: 0.96 },
      note: '巨体と剛腕の連撃で前中列を叩き潰す重量級（対ロール：剣士／🔥火）'
    },
    mon_12: {
      id: 'mon_12', num: '12', name: '装甲オーガ重兵', enName: 'Armored Ogre',
      tier: 3, cost: 3, role: 'knight', elem: 'ice', tileSpan: 1,
      sprite: './assets/mon-12.png', faceFlip: 1, heightPx: 242, shadowScale: 1.18,
      statMult: { hp: 1.12, atk: 1.04, def: 1.12, spd: 0.94 },
      note: '鋼鉄装甲と鉄球・大盾で完全防衛する最硬ガーディアン（対ロール：重戦士／❄️氷）'
    },
    mon_13: {
      id: 'mon_13', num: '13', name: 'オーク魔獣使い', enName: 'Orc Beastmaster',
      tier: 3, cost: 3, role: 'blader', elem: 'fire', tileSpan: 1,
      sprite: './assets/mon-13.png', faceFlip: 1, heightPx: 222, shadowScale: 1.24,
      statMult: { hp: 1.08, atk: 1.08, def: 1.04, spd: 1.04 },
      note: '装甲猟犬と共に曲刀と鞭の連撃を叩き込む残忍な剣士（対ロール：剣士／🔥火）'
    },
    mon_14: {
      id: 'mon_14', num: '14', name: 'バトル・トロール', enName: 'Battle Troll',
      tier: 3, cost: 3, role: 'paladin', elem: 'dark', tileSpan: 2,
      sprite: './assets/mon-14.png', faceFlip: 1, heightPx: 306, shadowScale: 1.72,
      statMult: { hp: 3.0, atk: 3.0, def: 3.0, spd: 0.92 },
      note: '【大型4マス・能力3.0倍】闇の巨鎚と圧巻の巨体で前線を支配する巨人（対ロール：聖騎士／🌑闇）'
    },
    mon_15: {
      id: 'mon_15', num: '15', name: '装甲突撃獣', enName: 'Armored War Beast',
      tier: 3, cost: 3, role: 'knight', elem: 'ice', tileSpan: 2,
      sprite: './assets/mon-15.png', faceFlip: 1, heightPx: 282, shadowScale: 1.88,
      statMult: { hp: 3.0, atk: 3.0, def: 3.0, spd: 0.90 },
      note: '【大型4マス・能力3.0倍】ゴブリン兵を乗せた鋼鉄巨獣。鉄壁の耐久と突撃力（対ロール：重戦士／❄️氷）'
    },

    // --- TIER 4（コスト4）: 魔法・幹部・ボス部隊 ---
    mon_16: {
      id: 'mon_16', num: '16', name: 'ダーク・エルフ弓兵', enName: 'Dark Elf Archer',
      tier: 4, cost: 4, role: 'archer', elem: 'wind', tileSpan: 1,
      sprite: './assets/mon-16.png', faceFlip: 1, heightPx: 226, shadowScale: 0.98,
      statMult: { hp: 1.06, atk: 1.12, def: 1.02, spd: 1.06 },
      note: '冷酷な視線と疾風の黒弓で後衛を射抜く精鋭暗殺射手（対ロール：弓兵／🌪️風）'
    },
    mon_17: {
      id: 'mon_17', num: '17', name: 'ダーク・ネクロマンサー', enName: 'Dark Necromancer',
      tier: 4, cost: 4, role: 'wizard', elem: 'lightning', tileSpan: 1,
      sprite: './assets/mon-17.png', faceFlip: 1, heightPx: 234, shadowScale: 1.02,
      statMult: { hp: 1.06, atk: 1.10, def: 1.02, spd: 1.02 },
      note: '紫電と死霊魔術で敵部隊を一掃する冥界魔導士（対ロール：魔導士／⚡雷）'
    },
    mon_18: {
      id: 'mon_18', num: '18', name: '闇の神官', enName: 'Shadow Cleric',
      tier: 4, cost: 4, role: 'priest', elem: 'dark', tileSpan: 1,
      sprite: './assets/mon-18.png', faceFlip: 1, heightPx: 230, shadowScale: 0.98,
      statMult: { hp: 1.06, atk: 1.08, def: 1.04, spd: 1.02 },
      note: '鉄仮面と暗黒祈祷で部隊全体を支える高位の闇司祭（対ロール：僧侶／🌑闇）'
    },
    mon_19: {
      id: 'mon_19', num: '19', name: '暗黒騎士・魔将', enName: 'Death Knight',
      tier: 4, cost: 4, role: 'knight', elem: 'ice', tileSpan: 1,
      sprite: './assets/mon-19.png', faceFlip: 1, heightPx: 244, shadowScale: 1.12,
      statMult: { hp: 1.12, atk: 1.12, def: 1.12, spd: 1.02 },
      note: '漆黒の角兜と重装甲で最前列を鉄壁防衛する魔将（対ロール：重戦士／❄️氷）'
    },
    mon_20: {
      id: 'mon_20', num: '20', name: '冥王・覇王', enName: 'Dark Overlord',
      tier: 4, cost: 4, role: 'paladin', elem: 'dark', tileSpan: 1,
      sprite: './assets/mon-20.png', faceFlip: 1, heightPx: 256, shadowScale: 1.16,
      statMult: { hp: 1.15, atk: 1.14, def: 1.10, spd: 1.04 },
      note: '暗黒の鉄冠を戴く魔王軍の絶対君主。圧倒的威光の最終ボス（対ロール：聖騎士／🌑闇）'
    }
  };

  const MONSTER_ORDER = [
    'mon_01', 'mon_02', 'mon_03', 'mon_04', 'mon_05',
    'mon_06', 'mon_07', 'mon_08', 'mon_09', 'mon_10',
    'mon_11', 'mon_12', 'mon_13', 'mon_14', 'mon_15',
    'mon_16', 'mon_17', 'mon_18', 'mon_19', 'mon_20'
  ];

  // 敵軍プリセット（モンスター軍団5種・人間部隊3種を明確に分離／作戦「バランス」固定）
  const ENEMY_PRESETS = [
    // --- モンスター軍団（タロットは10/17/18生存時のみ・THE SUN除外） ---
    {
      id: 'enemy_tier1_goblin',
      faction: 'monster',
      name: 'TIER 1 ゴブリン遊撃群 (6体)',
      desc: 'ゴブリン＆魔狼ワーグの俊足ラッシュ部隊（術師不在＝タロットなし）',
      tactic: 'balanced',
      units: [
        { monsterId: 'mon_05', role: 'blader', elem: 'fire', col: 2, row: 1 },
        { monsterId: 'mon_04', role: 'blader', elem: 'fire', col: 2, row: 0 },
        { monsterId: 'mon_01', role: 'blader', elem: 'fire', col: 2, row: 2 },
        { monsterId: 'mon_03', role: 'blader', elem: 'fire', col: 1, row: 1 },
        { monsterId: 'mon_02', role: 'archer', elem: 'wind', col: 0, row: 0 },
        { monsterId: 'mon_02', role: 'archer', elem: 'wind', col: 0, row: 2 }
      ]
    },
    {
      id: 'enemy_tier2_orc',
      faction: 'monster',
      name: 'TIER 2 オーク正規軍 (5体)',
      desc: '歩兵・重装・狂戦士・弩弓兵・呪術師(10)の王道オーク軍団',
      tactic: 'balanced',
      units: [
        { monsterId: 'mon_07', role: 'knight', elem: 'ice',  col: 2, row: 0 },
        { monsterId: 'mon_06', role: 'blader', elem: 'fire', col: 2, row: 2 },
        { monsterId: 'mon_08', role: 'blader', elem: 'fire', col: 1, row: 0 },
        { monsterId: 'mon_10', role: 'priest', elem: 'dark', col: 1, row: 2 },
        { monsterId: 'mon_09', role: 'archer', elem: 'wind', col: 0, row: 1 }
      ]
    },
    {
      id: 'enemy_tier3_heavy',
      faction: 'monster',
      name: 'TIER 3 巨人バトル・トロール軍団 (大型4マス＋3体)',
      desc: '4マス占有・能力3.0倍のバトル・トロールとオーガ・魔獣使い剣士の重量級パーティ',
      tactic: 'balanced',
      units: [
        { monsterId: 'mon_14', role: 'paladin', elem: 'dark', col: 2, row: 0 },
        { monsterId: 'mon_11', role: 'blader',  elem: 'fire', col: 2, row: 2 },
        { monsterId: 'mon_12', role: 'knight',  elem: 'ice',  col: 1, row: 2 },
        { monsterId: 'mon_13', role: 'blader',  elem: 'fire', col: 0, row: 1 }
      ]
    },
    {
      id: 'enemy_tier3_beast',
      faction: 'monster',
      name: 'TIER 3 装甲突撃獣・重装突貫隊 (大型4マス＋3体)',
      desc: '4マス占有・能力3.0倍の装甲突撃獣とオーク呪術師(10)・魔獣使いの鉄壁布陣',
      tactic: 'balanced',
      units: [
        { monsterId: 'mon_15', role: 'knight', elem: 'ice',  col: 2, row: 1 },
        { monsterId: 'mon_12', role: 'knight', elem: 'ice',  col: 2, row: 0 },
        { monsterId: 'mon_10', role: 'priest', elem: 'dark', col: 0, row: 0 },
        { monsterId: 'mon_13', role: 'blader', elem: 'fire', col: 0, row: 2 }
      ]
    },
    {
      id: 'enemy_tier4_abyss',
      faction: 'monster',
      name: 'TIER 4 冥王と闇の幹部軍 (5体)',
      desc: '冥王・魔将(重騎士)・闇の神官(18)・ダークエルフ弓兵＆ネクロマンサー(17)の最強軍団',
      tactic: 'balanced',
      units: [
        { monsterId: 'mon_20', role: 'paladin', elem: 'dark',      col: 2, row: 1 },
        { monsterId: 'mon_19', role: 'knight',  elem: 'ice',       col: 2, row: 0 },
        { monsterId: 'mon_18', role: 'priest',  elem: 'dark',      col: 1, row: 2 },
        { monsterId: 'mon_16', role: 'archer',  elem: 'wind',      col: 0, row: 0 },
        { monsterId: 'mon_17', role: 'wizard',  elem: 'lightning', col: 0, row: 2 }
      ]
    },

    // --- 人間部隊（モンスターと完全分離／THE SUN含む全タロット制限なし） ---
    {
      id: 'enemy_human_standard',
      faction: 'human',
      name: '人間・暗黒騎士団 標準部隊 (5体)',
      desc: '人間6ロールの標準バランス部隊（THE SUN含む全タロット制限なし）',
      tactic: 'balanced',
      units: [
        { role: 'paladin', elem: 'dark',      col: 2, row: 0 },
        { role: 'knight',  elem: 'ice',       col: 2, row: 2 },
        { role: 'blader',  elem: 'fire',      col: 1, row: 1 },
        { role: 'archer',  elem: 'wind',      col: 0, row: 0 },
        { role: 'wizard',  elem: 'lightning', col: 0, row: 2 }
      ]
    },
    {
      id: 'enemy_human_elite',
      faction: 'human',
      name: '人間・暗黒精鋭騎士団 (4体)',
      desc: '闇の聖騎士×2・闇僧侶・雷魔導士の高火力精鋭人間部隊（タロット制限なし）',
      tactic: 'balanced',
      units: [
        { role: 'paladin', elem: 'dark',      col: 2, row: 0 },
        { role: 'paladin', elem: 'dark',      col: 2, row: 2 },
        { role: 'priest',  elem: 'dark',      col: 1, row: 1 },
        { role: 'wizard',  elem: 'lightning', col: 0, row: 1 }
      ]
    },
    {
      id: 'enemy_human_swarm',
      faction: 'human',
      name: '人間・疾風の遊撃大隊 (6体)',
      desc: '火剣士×3＋風弓兵×2＋闇僧侶の烈火拡散ラッシュ人間部隊（タロット制限なし）',
      tactic: 'balanced',
      units: [
        { role: 'blader', elem: 'fire', col: 2, row: 0 },
        { role: 'blader', elem: 'fire', col: 2, row: 1 },
        { role: 'blader', elem: 'fire', col: 2, row: 2 },
        { role: 'priest', elem: 'dark', col: 1, row: 1 },
        { role: 'archer', elem: 'wind', col: 0, row: 0 },
        { role: 'archer', elem: 'wind', col: 0, row: 2 }
      ]
    }
  ];

  // 戦場テーマ（背景全体と足場ブロックの5パターン）
  const STAGES = [
    { id: 'grassland', name: '🌿 草原', desc: '青空と緑の丘が広がる爽やかな平原の戦場' },
    { id: 'mountain',  name: '⛰️ 山岳', desc: '雪嶺と雲海を見下ろす険しい岩場の高地' },
    { id: 'seaside',   name: '🌊 海辺', desc: 'きらめく水平線と白波が寄せる海岸の戦場' },
    { id: 'town',      name: '🏘️ 街',   desc: '夕暮れの城下町、石畳とレンガが並ぶ広場' },
    { id: 'castle',    name: '🏰 城内', desc: 'ステンドグラスと松明が照らす王宮の大広間' }
  ];

  // ステージ攻略モード（全6ステージ：全5戦場・モンスター軍と人間騎士団が段階的に登場・作戦「バランス」固定）
  // ※敵全体は RULES.ENEMY_STAT_MULT (1.1x) で底上げされ、大型4マスユニット(14/15)は通常比 3.0x となります
  const CAMPAIGN_STAGES = [
    {
      id: 'stage_1',
      number: 1,
      faction: 'monster',
      name: 'STAGE 1',
      title: '緑風の街道・ゴブリン斥候隊',
      difficulty: '★☆☆☆☆☆ 入門',
      stageBg: 'grassland',
      enemyLevel: 1,
      statScale: { hp: 0.82, atk: 0.82, def: 0.82, spd: 0.90 },
      tarotCooldown: 10.0,
      tactic: 'balanced',
      desc: 'ゴブリン＆魔狼の先遣隊4体と激突！術師がいないため敵タロットは発動せず、陣形と連携の基本を掴めます。',
      units: [
        { monsterId: 'mon_07', role: 'knight', elem: 'ice',  col: 2, row: 0 },
        { monsterId: 'mon_01', role: 'blader', elem: 'fire', col: 2, row: 2 },
        { monsterId: 'mon_02', role: 'archer', elem: 'wind', col: 1, row: 1 },
        { monsterId: 'mon_05', role: 'blader', elem: 'fire', col: 1, row: 2 }
      ]
    },
    {
      id: 'stage_2',
      number: 2,
      faction: 'monster',
      name: 'STAGE 2',
      title: '白波の入り江・オーク正規軍',
      difficulty: '★★☆☆☆☆ 初級',
      stageBg: 'seaside',
      enemyLevel: 2,
      statScale: { hp: 0.88, atk: 0.88, def: 0.88, spd: 0.95 },
      tarotCooldown: 8.0,
      tactic: 'balanced',
      desc: 'オーク正規軍5体との海辺決戦！中衛の「オーク呪術師(10)」が生存中は敵タロット（太陽除く）が発動します。',
      units: [
        { monsterId: 'mon_07', role: 'knight', elem: 'ice',  col: 2, row: 0 },
        { monsterId: 'mon_06', role: 'blader', elem: 'fire', col: 2, row: 2 },
        { monsterId: 'mon_08', role: 'blader', elem: 'fire', col: 1, row: 0 },
        { monsterId: 'mon_10', role: 'priest', elem: 'dark', col: 1, row: 2 },
        { monsterId: 'mon_09', role: 'archer', elem: 'wind', col: 0, row: 1 }
      ]
    },
    {
      id: 'stage_3',
      number: 3,
      faction: 'human',
      name: 'STAGE 3',
      title: '夕暮れの城下町・黒翼の傭兵騎士団',
      difficulty: '★★★☆☆☆ 中級',
      stageBg: 'town',
      enemyLevel: 3,
      statScale: { hp: 0.95, atk: 0.94, def: 0.94, spd: 0.98 },
      tarotCooldown: 6.5,
      tactic: 'balanced',
      desc: '【人間編成】黒翼の傭兵騎士団5体が立ち塞がる！人間部隊はTHE SUNを含む全タロットを制限なく使用します。',
      units: [
        { role: 'paladin', elem: 'dark',      col: 2, row: 0 },
        { role: 'knight',  elem: 'ice',       col: 2, row: 2 },
        { role: 'blader',  elem: 'fire',      col: 1, row: 0 },
        { role: 'priest',  elem: 'dark',      col: 1, row: 2 },
        { role: 'wizard',  elem: 'lightning', col: 0, row: 1 }
      ]
    },
    {
      id: 'stage_4',
      number: 4,
      faction: 'monster',
      name: 'STAGE 4',
      title: '蒼嶺の関所・装甲突撃獣とオーガ軍団',
      difficulty: '★★★★☆☆ 上級',
      stageBg: 'mountain',
      enemyLevel: 4,
      statScale: { hp: 0.92, atk: 0.90, def: 0.88, spd: 0.98 },
      tarotCooldown: 5.8,
      tactic: 'balanced',
      desc: '4マス占有・能力3.0倍の「装甲突撃獣(15)」が登場！後衛のオーク呪術師(10)を狙撃してタロットを封じよう。',
      units: [
        { monsterId: 'mon_15', role: 'knight', elem: 'ice',  col: 2, row: 1 },
        { monsterId: 'mon_11', role: 'blader', elem: 'fire', col: 2, row: 0 },
        { monsterId: 'mon_10', role: 'priest', elem: 'dark', col: 0, row: 0 },
        { monsterId: 'mon_16', role: 'archer', elem: 'wind', col: 0, row: 2 }
      ]
    },
    {
      id: 'stage_5',
      number: 5,
      faction: 'human',
      name: 'STAGE 5',
      title: '王宮の回廊・暗黒精鋭騎士団',
      difficulty: '★★★★★☆ 最上級',
      stageBg: 'castle',
      enemyLevel: 5,
      statScale: { hp: 0.98, atk: 0.96, def: 0.95, spd: 1.00 },
      tarotCooldown: 5.2,
      tactic: 'balanced',
      desc: '【人間編成】ファランクスを組む暗黒精鋭騎士団6体！鉄壁の前衛3枚と全タロットの波状攻撃を突破せよ。',
      units: [
        { role: 'paladin', elem: 'dark',      col: 2, row: 0 },
        { role: 'knight',  elem: 'ice',       col: 2, row: 1 },
        { role: 'paladin', elem: 'dark',      col: 2, row: 2 },
        { role: 'priest',  elem: 'dark',      col: 1, row: 1 },
        { role: 'archer',  elem: 'wind',      col: 0, row: 0 },
        { role: 'wizard',  elem: 'lightning', col: 0, row: 2 }
      ]
    },
    {
      id: 'stage_6',
      number: 6,
      faction: 'monster',
      name: 'STAGE 6',
      title: '王宮の玉座・冥王と巨人の最終決戦',
      difficulty: '★★★★★★ 最終決戦',
      stageBg: 'castle',
      enemyLevel: 6,
      statScale: { hp: 1.02, atk: 1.00, def: 0.98, spd: 1.03 },
      tarotCooldown: 4.5,
      tactic: 'balanced',
      desc: '4マス大型・能力3.0倍の「バトル・トロール(14)」と冥王(20)・闇の神官(18)・ネクロマンサー(17)ら6体が全9マスを埋め尽くす最終決戦！',
      units: [
        { monsterId: 'mon_14', role: 'paladin', elem: 'dark',      col: 2, row: 0 },
        { monsterId: 'mon_20', role: 'paladin', elem: 'dark',      col: 2, row: 2 },
        { monsterId: 'mon_18', role: 'priest',  elem: 'dark',      col: 1, row: 2 },
        { monsterId: 'mon_16', role: 'archer',  elem: 'wind',      col: 0, row: 0 },
        { monsterId: 'mon_17', role: 'wizard',  elem: 'lightning', col: 0, row: 1 },
        { monsterId: 'mon_16', role: 'archer',  elem: 'wind',      col: 0, row: 2 }
      ]
    }
  ];

  TOG.Data = {
    RULES,
    COL_LABELS,
    ROW_LABELS,
    ELEMENTS,
    ELEMENT_ORDER,
    FOUR_ELEMENTS,
    getElementalMultiplier,
    getAilmentResistance,
    getRoleFixedElem,
    getRoleElement: getRoleFixedElem,
    AILMENTS,
    COMBO_RECIPES,
    ROLES,
    ROLE_ORDER,
    MONSTER_TIERS,
    MONSTERS,
    MONSTER_ORDER,
    FORMATIONS,
    TAROTS,
    TACTICS,
    ALLY_PRESETS,
    ENEMY_PRESETS,
    STAGES,
    CAMPAIGN_STAGES
  };
})(window);
