/* =====================================================================
 * renderer.js — 16:9 クォータービュー戦場 ＆ エフェクト描画層
 * 高DPI（Retina）対応、アイソメトリック座標変換＆正確なヒットテスト、
 * 6ロール別のドット絵風ミニキャラ、陣形ライン、攻撃・コンボ・タロット
 * エフェクトを一括して描画します。
 * ===================================================================== */

(function (global) {
  'use strict';

  const TOG = (global.TacticsOgre = global.TacticsOgre || {});
  const D = TOG.Data;

  const LOGICAL_W = 1280;
  const LOGICAL_H = 720;

  // なだらかなクォータービュー・タイル寸法と原点（切れない限界まで戦場パネル＆キャラクターを最大化）
  const TILE_W = 246;
  const TILE_H = 82;
  const TILE_DEPTH = 20;
  const ORIGIN_X = 442;
  const ORIGIN_Y = 304;
  const BOARD_MAX_GX = 5.45; // 敵軍（左上）gx=0..2、中央ギャップ 0.45、自軍（右下）gx=3.45..5.45

  class BattleRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.logicalW = LOGICAL_W;
      this.logicalH = LOGICAL_H;

      // 選択・ホバー・移動モード・ドラッグ状態
      this.selectedTile = null; // { team, col, row }
      this.hoverTile = null;    // { team, col, row }
      this.moveMode = false;
      this.dragFromTile = null; // { team, col, row }
      this.dragPointer = null;  // { x, y } 論理座標
      this.stageId = 'grassland'; // 'grassland' | 'mountain' | 'seaside' | 'town' | 'castle'

      // Wixelで生成したリアル戦場背景画像をプリロード
      this.bgImages = {};
      const stageImagePaths = {
        grassland: './assets/bg-grassland.jpg',
        mountain:  './assets/bg-mountain.jpg',
        seaside:   './assets/bg-seaside.jpg',
        town:      './assets/bg-town.jpg',
        castle:    './assets/bg-castle.jpg'
      };
      for (const sid of Object.keys(stageImagePaths)) {
        const img = new Image();
        img.src = stageImagePaths[sid];
        this.bgImages[sid] = img;
      }

      // Wixelで生成した華麗な2Dペイント・キャラクター透過スプライトをプリロード
      this.charImages = {};
      for (const rid of D.ROLE_ORDER) {
        const role = D.ROLES[rid];
        if (role && role.sprite) {
          const img = new Image();
          img.src = role.sprite;
          this.charImages[rid] = img;
        }
      }

      // 敵モンスター（全20体・Tier 1〜4）の透過スプライトをプリロード
      this.monsterImages = {};
      if (D.MONSTERS && D.MONSTER_ORDER) {
        for (const mid of D.MONSTER_ORDER) {
          const mon = D.MONSTERS[mid];
          if (mon && mon.sprite) {
            const img = new Image();
            img.src = mon.sprite;
            this.monsterImages[mid] = img;
          }
        }
      }

      // 画面演出用リスト
      this.effects = [];
      this.floatTexts = [];
      this.particles = [];
      this.screenShake = 0;
      this.screenFlash = { alpha: 0, color: '#ffffff' };
      this.clock = 0;

      // 背景の星空パーティクル（一度だけ生成）
      this.bgStars = [];
      for (let i = 0; i < 65; i++) {
        this.bgStars.push({
          x: Math.random() * LOGICAL_W,
          y: Math.random() * (LOGICAL_H * 0.65),
          r: 0.7 + Math.random() * 1.6,
          phase: Math.random() * Math.PI * 2
        });
      }

      this.resize();
    }

    /**
     * 戦場テーマ（草原・山岳・海辺・街・城内）を切り替える
     */
    setStage(stageId) {
      if (D.STAGES && D.STAGES.some((s) => s.id === stageId)) {
        this.stageId = stageId;
      }
    }

    /**
     * 現在スマホ縦持ちの「強制90度横画面モード」かどうかを判定する
     */
    isForcedRotated() {
      const stage = document.getElementById('landscapeStage');
      if (!stage) return false;
      const tf = window.getComputedStyle(stage).transform;
      return Boolean(tf && tf !== 'none');
    }

    /**
     * 高DPI対応リサイズ（CSS回転の影響を受けない clientWidth/clientHeight を基準にする）
     */
    resize() {
      const cssW = this.canvas.clientWidth;
      const cssH = this.canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
    }

    /**
     * どんな横画面比率でも16:9論理空間を歪みゼロで中央フィットさせるビューポート情報を計算
     */
    getViewport() {
      const cw = this.canvas.width || LOGICAL_W;
      const ch = this.canvas.height || LOGICAL_H;
      const scale = Math.min(cw / LOGICAL_W, ch / LOGICAL_H);
      const offsetX = (cw - LOGICAL_W * scale) / 2;
      const offsetY = (ch - LOGICAL_H * scale) / 2;
      return { cw, ch, scale, offsetX, offsetY };
    }

    /**
     * クライアント座標（マウス・タッチ）を論理座標 (1280×720) へ正確に変換
     * 強制90度回転モード時は時計回り90度の逆変換（u = ry, v = 1 - rx）を自動適用
     */
    clientToLogical(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { x: -1, y: -1 };
      const rx = (clientX - rect.left) / rect.width;
      const ry = (clientY - rect.top) / rect.height;

      const rotated = this.isForcedRotated();
      const u = rotated ? ry : rx;
      const v = rotated ? 1 - rx : ry;

      const vp = this.getViewport();
      const px = u * vp.cw;
      const py = v * vp.ch;
      return {
        x: (px - vp.offsetX) / vp.scale,
        y: (py - vp.offsetY) / vp.scale
      };
    }

    /**
     * チーム＋(col, row) を戦場全体のグリッド座標 (gx, gy) へ変換
     * 敵軍（左上）：gx = col (0:後衛, 1:中衛, 2:前衛)
     * 自軍（右下）：gx = BOARD_MAX_GX - col (3.45:前衛, 4.45:中衛, 5.45:後衛)
     */
    teamToGlobalGrid(team, col, row) {
      const gx = team === 'enemy' ? col : BOARD_MAX_GX - col;
      return { gx, gy: row };
    }

    /**
     * グリッド座標 (gx, gy) を画面論理座標 (x, y) へ変換（タイル中心）
     * 左上（敵軍後衛 gx=0）から右下（自軍後衛 gx=5.45）へ向かうなだらかなクォータービュー
     */
    isoToScreen(gx, gy) {
      return {
        x: ORIGIN_X + (gx - gy) * (TILE_W / 2),
        y: ORIGIN_Y + (gx + gy) * (TILE_H / 2)
      };
    }

    /**
     * ユニットの現在位置（スライド補間済み）を画面座標へ変換
     * 大型4マス（tileSpan=2）は占有する 2×2 マスのちょうど中央へ配置する
     */
    unitToScreen(unit) {
      const span = unit.tileSpan || 1;
      const colCenter = span === 2 ? unit.visualCol - 0.5 : unit.visualCol;
      const rowCenter = span === 2 ? unit.visualRow + 0.5 : unit.visualRow;
      const gx = unit.team === 'enemy' ? colCenter : BOARD_MAX_GX - colCenter;
      return this.isoToScreen(gx, rowCenter);
    }

    /**
     * 画面論理座標 (lx, ly) からクリックされたタイル { team, col, row } を逆算
     * engine が渡された場合は、拡大されたキャラ本体の当たり判定を最優先（手前から順に判定）する
     */
    screenToTile(lx, ly, engine = null) {
      // 1. まず生存ユニットの体・頭・バー周辺へのクリックを手前から優先判定
      if (engine && Array.isArray(engine.units)) {
        const alive = engine.units
          .filter((u) => u.alive)
          .map((u) => ({ unit: u, pos: this.unitToScreen(u) }))
          .sort((a, b) => b.pos.y - a.pos.y); // 手前（Y大）から優先

        for (const item of alive) {
          const { unit, pos } = item;
          const isLarge = unit.tileSpan === 2;
          const halfW = isLarge ? 124 : 76;
          const topH = isLarge ? 320 : 245;
          const botH = isLarge ? 34 : 22;
          if (
            lx >= pos.x - halfW &&
            lx <= pos.x + halfW &&
            ly >= pos.y - topH &&
            ly <= pos.y + botH
          ) {
            return { team: unit.team, col: unit.col, row: unit.row };
          }
        }
      }

      // 2. ユニットに当たらなければタイルひし形面を判定（敵軍 gx=0..2 ／ 自軍 gx=3.45..5.45）
      const u = (lx - ORIGIN_X) / (TILE_W / 2); // gx - gy
      const v = (ly - ORIGIN_Y) / (TILE_H / 2); // gx + gy
      const gxFloat = (u + v) / 2;
      const gyFloat = (v - u) / 2;
      const gy = Math.round(gyFloat);

      if (gy < 0 || gy > 2) return null;

      // 敵軍グリッド判定 (左上：gx = 0, 1, 2)
      const enemyGx = Math.round(gxFloat);
      if (enemyGx >= 0 && enemyGx <= 2 && Math.abs(gxFloat - enemyGx) + Math.abs(gyFloat - gy) <= 0.54) {
        return { team: 'enemy', col: enemyGx, row: gy };
      }

      // 自軍グリッド判定 (右下：gx = 3.45, 4.45, 5.45 -> col = 2, 1, 0)
      const allyCol = Math.round(BOARD_MAX_GX - gxFloat);
      const allyGx = BOARD_MAX_GX - allyCol;
      if (allyCol >= 0 && allyCol <= 2 && Math.abs(gxFloat - allyGx) + Math.abs(gyFloat - gy) <= 0.54) {
        return { team: 'ally', col: allyCol, row: gy };
      }

      return null;
    }

    // -----------------------------------------------------------------
    // エンジンイベントからエフェクト＆音効を発生させる
    // -----------------------------------------------------------------

    /**
     * スキルやロールから「斬撃・打撃・貫通・射撃・魔法」の視覚スタイルを判定
     */
    _classifyAttackStyle(ev) {
      const sid = ev.skillId || '';
      if (sid === 'shield_bash' || sid === 'holy_mace') return 'blunt';
      if (sid === 'holy_lance') return 'pierce';
      if (ev.roleId === 'archer' || sid === 'shadow_bind') return 'shot';
      if (ev.kind === 'magic' || sid.startsWith('tarot_')) return 'magic';
      return 'slash';
    }

    handleEngineEvent(ev, engine, sound) {
      const findUnit = (id) => engine.units.find((u) => u.id === id);

      if (ev.type === 'attackEffect') {
        const atk = ev.attackerId ? findUnit(ev.attackerId) : null;
        const tgt = findUnit(ev.targetId);
        if (!tgt) return;

        const from = atk ? this.unitToScreen(atk) : { x: tgt.team === 'enemy' ? 960 : 320, y: 260 };
        const to = this.unitToScreen(tgt);
        const elemKey = ev.elem || 'light';
        const elemInfo = D.ELEMENTS[elemKey] || D.ELEMENTS.light;
        const ids = ev.targetIds && ev.targetIds.length ? ev.targetIds : [ev.targetId];
        const style = this._classifyAttackStyle(ev);
        // 右下（自軍）から左上（敵軍）への攻撃時に斬撃向きを反転
        const isRightToLeftAtk = atk ? atk.team === 'ally' : true;

        if (style === 'shot') {
          // 射撃（弓矢・貫通矢・投擲短剣）
          sound.playArrow();
          const isPierceArrow = ev.skillId === 'piercing_arrow';
          const isDagger = ev.skillId === 'shadow_bind';

          if (isPierceArrow && ids.length > 0) {
            // 貫通光矢：最遠ターゲットまで一直線に突き抜けるビーム矢＋全敵に着弾バースト
            let farthest = to;
            let maxDist = 0;
            for (const tid of ids) {
              const tu = findUnit(tid);
              if (!tu) continue;
              const p = this.unitToScreen(tu);
              const d = Math.hypot(p.x - from.x, p.y - from.y);
              if (d >= maxDist) {
                maxDist = d;
                farthest = p;
              }
              this.effects.push({
                kind: 'shotHit',
                x: p.x,
                y: p.y - 58,
                color: elemInfo.color,
                t: -0.06,
                dur: 0.30
              });
              this._spawnBurstParticles(p.x, p.y - 58, elemInfo.color, 9, { shape: 'spark', speedMin: 90, speedMax: 210 });
            }
            this.effects.push({
              kind: 'pierceBeam',
              from: { x: from.x, y: from.y - 68 },
              to: { x: farthest.x, y: farthest.y - 58 },
              color: elemInfo.color,
              t: 0,
              dur: 0.28
            });
          } else {
            // 矢または投擲短剣の飛翔 → 着弾時に shotHit＆火花を自動発火
            this.effects.push({
              kind: 'projectile',
              variant: isDagger ? 'dagger' : 'arrow',
              from: { x: from.x, y: from.y - 68 },
              to: { x: to.x, y: to.y - 58 },
              color: elemInfo.color,
              t: 0,
              dur: isDagger ? 0.20 : 0.19
            });
          }
        } else if (style === 'magic') {
          // 魔法（火・氷・雷・風・光・闇の6属性専用ビジュアル＋属性別自然音）
          if (!ev.skillId || !ev.skillId.startsWith('tarot_')) {
            sound.playMagic(elemKey);
          }
          for (const tid of ids) {
            const tu = findUnit(tid);
            if (!tu) continue;
            const pos = this.unitToScreen(tu);
            this.effects.push({
              kind: 'magicBurst',
              elem: elemKey,
              x: pos.x,
              y: pos.y - 22,
              color: elemInfo.color,
              t: 0,
              dur: 0.54
            });
            // 属性に合わせた飛び散りパーティクル
            if (elemKey === 'fire') {
              this._spawnBurstParticles(pos.x, pos.y - 44, '#fb923c', 12, { shape: 'spark', gravity: -140, speedMin: 40, speedMax: 140 });
            } else if (elemKey === 'ice') {
              this._spawnBurstParticles(pos.x, pos.y - 54, '#bae6fd', 12, { shape: 'shard', gravity: 240, speedMin: 70, speedMax: 170 });
            } else if (elemKey === 'lightning') {
              this._spawnBurstParticles(pos.x, pos.y - 56, '#fef08a', 14, { shape: 'spark', gravity: 60, speedMin: 110, speedMax: 240 });
            } else if (elemKey === 'wind') {
              this._spawnBurstParticles(pos.x, pos.y - 52, '#6ee7b7', 11, { shape: 'shard', gravity: -90, speedMin: 60, speedMax: 165 });
            } else if (elemKey === 'dark') {
              this._spawnBurstParticles(pos.x, pos.y - 48, '#c084fc', 12, { shape: 'diamond', gravity: -70, speedMin: 40, speedMax: 130 });
            } else {
              this._spawnBurstParticles(pos.x, pos.y - 52, '#fef9c3', 12, { shape: 'cross', gravity: -80, speedMin: 50, speedMax: 140 });
            }
          }
        } else if (style === 'blunt') {
          // 打撃（シールドバッシュ・ホーリーメイス）：重厚な衝撃波＋星形インパクト＋破片
          if (typeof sound.playBlunt === 'function') sound.playBlunt();
          else sound.playSlash();
          this.screenShake = Math.max(this.screenShake, 5);
          for (const tid of ids) {
            const tu = findUnit(tid);
            if (!tu) continue;
            const pos = this.unitToScreen(tu);
            this.effects.push({
              kind: 'bluntImpact',
              x: pos.x,
              y: pos.y - 54,
              color: elemInfo.color,
              t: 0,
              dur: 0.36
            });
            this._spawnBurstParticles(pos.x, pos.y - 54, elemInfo.color, 12, { shape: 'shard', gravity: 320, speedMin: 80, speedMax: 200 });
            this._spawnBurstParticles(pos.x, pos.y - 54, '#ffffff', 6, { shape: 'spark', gravity: 180, speedMin: 100, speedMax: 220 });
            // ホーリーメイスのHP吸収：敵から術者へ光のオーブが還る
            if (ev.skillId === 'holy_mace' && atk) {
              this.effects.push({
                kind: 'drainOrb',
                from: { x: pos.x, y: pos.y - 56 },
                to: { x: from.x, y: from.y - 56 },
                color: '#4ade80',
                t: 0,
                dur: 0.38
              });
            }
          }
        } else if (style === 'pierce') {
          // 貫通突撃（ホーリーランス）：光の槍閃光＋対象全員へ貫通衝撃
          sound.playSlash();
          for (const tid of ids) {
            const tu = findUnit(tid);
            if (!tu) continue;
            const pos = this.unitToScreen(tu);
            this.effects.push({
              kind: 'pierceThrust',
              from: { x: from.x, y: from.y - 62 },
              to: { x: pos.x, y: pos.y - 56 },
              color: elemInfo.color,
              t: 0,
              dur: 0.30
            });
            this._spawnBurstParticles(pos.x, pos.y - 56, elemInfo.color, 10, { shape: 'spark', speedMin: 90, speedMax: 220 });
          }
        } else {
          // 斬撃（ホーリーラッシュ・ツインスラッシュ・急所狙い・通常剣撃）
          sound.playSlash();
          const isCross = ev.skillId === 'vital_strike';
          const isSecondHit = (ev.hitIndex || 0) % 2 === 1;
          for (const tid of ids) {
            const tu = findUnit(tid);
            if (!tu) continue;
            const pos = this.unitToScreen(tu);
            this.effects.push({
              kind: 'slash',
              x: pos.x,
              y: pos.y - 56,
              color: elemInfo.color,
              flip: isRightToLeftAtk !== isSecondHit,
              cross: isCross,
              t: 0,
              dur: isCross ? 0.34 : 0.28
            });
            this._spawnBurstParticles(pos.x, pos.y - 56, elemInfo.color, isCross ? 14 : 9, { shape: 'spark', speedMin: 80, speedMax: 210 });
          }
        }

        if (ev.skillName && atk) {
          this.spawnFloatText(from.x, from.y - 134, ev.skillName, '#fef08a', 13, 0.95);
        }
      } else if (ev.type === 'damage') {
        const tgt = findUnit(ev.targetId);
        if (!tgt) return;
        const pos = this.unitToScreen(tgt);
        const elemColor = ev.elem && D.ELEMENTS[ev.elem] ? D.ELEMENTS[ev.elem].color : '#ffffff';

        if (ev.isCrit) {
          sound.playCrit();
          this.screenShake = Math.max(this.screenShake, 8);
          // クリティカル専用：8方向スパイク閃光
          this.effects.push({
            kind: 'critFlash',
            x: pos.x,
            y: pos.y - 58,
            color: '#fde047',
            t: 0,
            dur: 0.34
          });
          this._spawnBurstParticles(pos.x, pos.y - 58, '#fef08a', 14, { shape: 'spark', speedMin: 120, speedMax: 260 });
        } else if (ev.isBurn) {
          // 燃焼スリップダメージの炎演出
          this._spawnBurstParticles(pos.x, pos.y - 44, '#fb923c', 6, { shape: 'spark', gravity: -160, speedMin: 30, speedMax: 90 });
        } else {
          // 通常ヒット時の軽い白い着弾フラッシュ
          this.effects.push({
            kind: 'hitFlash',
            x: pos.x,
            y: pos.y - 56,
            color: elemColor,
            t: 0,
            dur: 0.16
          });
        }

        let label = `${ev.amount}`;
        if (ev.isCrit) label = `CRIT! ${ev.amount}`;
        else if (ev.elemMult > 1.05) label = `${ev.amount} ↑`;
        else if (ev.elemMult < 0.95) label = `${ev.amount} ↓`;
        else if (ev.isBurn) label = `🔥${ev.amount}`;

        const size = ev.isCrit ? 22 : ev.elemMult > 1.05 ? 18 : 16;
        const color = ev.isCrit ? '#fde047' : ev.isBurn ? '#fb923c' : elemColor;
        this.spawnFloatText(pos.x + (Math.random() - 0.5) * 28, pos.y - 98, label, color, size, 1.0);
        this.spawnHitParticles(pos.x, pos.y - 56, color, ev.isCrit ? 12 : 6);
      } else if (ev.type === 'heal') {
        const tgt = findUnit(ev.targetId);
        if (!tgt) return;
        sound.playHeal();
        const pos = this.unitToScreen(tgt);
        this.spawnFloatText(pos.x, pos.y - 102, `+${ev.amount}`, '#4ade80', 18, 1.05);
        // 回復専用：二重魔法陣＋上昇する光の癒やし柱＋上昇リング
        this.effects.push({
          kind: 'healColumn',
          x: pos.x,
          y: pos.y - 6,
          color: '#4ade80',
          t: 0,
          dur: 0.62
        });
        // ふわっと立ち昇る「＋（十字）」と「◆（光粒）」
        this._spawnBurstParticles(pos.x, pos.y - 26, '#86efac', 7, { shape: 'cross', gravity: -130, speedMin: 18, speedMax: 58, spreadX: 34 });
        this._spawnBurstParticles(pos.x, pos.y - 20, '#fef08a', 6, { shape: 'diamond', gravity: -155, speedMin: 15, speedMax: 50, spreadX: 32 });
      } else if (ev.type === 'miss') {
        const tgt = findUnit(ev.targetId);
        if (!tgt) return;
        sound.playMiss();
        const pos = this.unitToScreen(tgt);
        this.spawnFloatText(pos.x, pos.y - 98, 'MISS', '#cbd5e1', 15, 0.85);
      } else if (ev.type === 'guard') {
        const g = findUnit(ev.guardianId);
        if (!g) return;
        sound.playGuard();
        const pos = this.unitToScreen(g);
        this.spawnFloatText(pos.x, pos.y - 126, '🛡️ GUARD!', '#93c5fd', 16, 1.0);
        // かばう専用：輝く紋章シールド展開＋弾き火花（正面側：自軍は左、敵軍は右）
        this.effects.push({
          kind: 'shieldGuard',
          x: pos.x + (g.team === 'ally' ? -22 : 22),
          y: pos.y - 54,
          color: '#60a5fa',
          t: 0,
          dur: 0.42
        });
        this._spawnBurstParticles(pos.x + (g.team === 'ally' ? -22 : 22), pos.y - 54, '#bae6fd', 10, { shape: 'spark', speedMin: 80, speedMax: 190 });
      } else if (ev.type === 'buff') {
        const tgt = findUnit(ev.targetId);
        if (!tgt) return;
        sound.playBuff();
        const pos = this.unitToScreen(tgt);
        const lbl = ev.label || '';
        this.spawnFloatText(pos.x, pos.y - 118, lbl, '#7dd3fc', 13, 0.9);
        if (lbl.includes('バリア')) {
          // バリア専用：六角形エネルギーシールド
          this.effects.push({ kind: 'barrierDome', x: pos.x, y: pos.y - 50, color: '#38bdf8', t: 0, dur: 0.56 });
        } else {
          // バフ種別に応じたオーラ色（攻撃＝橙、防御＝青、挑発＝赤、浄化＝金）
          const auraColor = lbl.includes('ATK')
            ? '#fb923c'
            : lbl.includes('挑発')
            ? '#f43f5e'
            : lbl.includes('浄化')
            ? '#fde047'
            : '#38bdf8';
          this.effects.push({ kind: 'buffAura', x: pos.x, y: pos.y - 12, color: auraColor, t: 0, dur: 0.50 });
          this._spawnBurstParticles(pos.x, pos.y - 28, auraColor, 6, { shape: 'arrowUp', gravity: -140, speedMin: 15, speedMax: 45, spreadX: 30 });
        }
      } else if (ev.type === 'ailment') {
        const tgt = findUnit(ev.targetId);
        if (!tgt) return;
        const pos = this.unitToScreen(tgt);
        this.spawnFloatText(pos.x, pos.y - 122, ev.label, ev.color || '#f8fafc', 13, 0.95);
        this.effects.push({ kind: 'ring', x: pos.x, y: pos.y - 14, color: ev.color || '#f8fafc', maxR: 44, t: 0, dur: 0.36 });
      } else if (ev.type === 'resist') {
        const tgt = findUnit(ev.targetId);
        if (!tgt) return;
        const pos = this.unitToScreen(tgt);
        this.spawnFloatText(pos.x, pos.y - 116, '🛡️ RESIST', '#bae6fd', 13, 0.9);
      } else if (ev.type === 'combo') {
        const tgt = findUnit(ev.targetId);
        sound.playCombo();
        this.screenShake = Math.max(this.screenShake, 11);
        if (tgt) {
          const pos = this.unitToScreen(tgt);
          this.effects.push({ kind: 'comboBurst', x: pos.x, y: pos.y - 46, color: ev.color, t: 0, dur: 0.62 });
          this.spawnFloatText(pos.x, pos.y - 142, ev.name, ev.color, 21, 1.4);
          this._spawnBurstParticles(pos.x, pos.y - 54, ev.color, 22, { shape: 'spark', speedMin: 110, speedMax: 270 });
        }
      } else if (ev.type === 'floatingText') {
        const tgt = findUnit(ev.targetId);
        if (!tgt) return;
        const pos = this.unitToScreen(tgt);
        this.spawnFloatText(pos.x, pos.y - 118, ev.text, ev.color || '#ffffff', 14, 1.0);
      } else if (ev.type === 'skillBanner') {
        const u = findUnit(ev.unitId);
        if (!u) return;
        const pos = this.unitToScreen(u);
        this.spawnFloatText(pos.x, pos.y - 134, ev.text, ev.color || '#fde68a', 14, 1.0);
      } else if (ev.type === 'advance') {
        sound.playAdvance();
      } else if (ev.type === 'ko') {
        sound.playKO();
        this.screenShake = Math.max(this.screenShake, 8);
      } else if (ev.type === 'tarot') {
        const tarot = ev.tarot || {};
        const tid = tarot.id || 'sun';
        sound.playTarot(tid);
        this.screenShake = Math.max(this.screenShake, tid === 'tower' ? 18 : tid === 'chariot' ? 16 : 14);
        this.screenFlash = { alpha: 0.52, color: tarot.color || '#fde047' };

        // 発動陣営と対象陣営の盤面中心座標を取得（敵軍＝左上 gx=1、自軍＝右下 gx=4.45）
        const allyCenter = this.isoToScreen(BOARD_MAX_GX - 1, 1);
        const enemyGridCenter = this.isoToScreen(1, 1);
        const casterCenter = ev.team === 'ally' ? allyCenter : enemyGridCenter;
        const enemyCenter = ev.team === 'ally' ? enemyGridCenter : allyCenter;
        const boardCenter = this.isoToScreen(BOARD_MAX_GX / 2, 1);

        // 1. 共通のドラマチック暗転＋巨大アルカナ大魔法陣
        this.effects.push({
          kind: 'tarotOverlay',
          x: tid === 'empress' ? casterCenter.x : tid === 'chariot' ? boardCenter.x : enemyCenter.x,
          y: tid === 'empress' ? casterCenter.y : tid === 'chariot' ? boardCenter.y : enemyCenter.y,
          color: tarot.color || '#fde047',
          t: 0,
          dur: 1.05
        });

        // 2. タロット4種それぞれのド派手な専用スペクタクル演出
        if (tid === 'sun') {
          this.effects.push({
            kind: 'tarotSun',
            x: enemyCenter.x,
            y: enemyCenter.y,
            color: '#fde047',
            t: 0,
            dur: 1.15
          });
          this._spawnBurstParticles(enemyCenter.x, enemyCenter.y - 80, '#fef08a', 26, { shape: 'cross', gravity: -45, speedMin: 35, speedMax: 160, spreadX: 160 });
          this._spawnBurstParticles(enemyCenter.x, enemyCenter.y - 40, '#ffffff', 22, { shape: 'diamond', gravity: -80, speedMin: 40, speedMax: 170, spreadX: 150 });
        } else if (tid === 'empress') {
          this.effects.push({
            kind: 'tarotEmpress',
            x: casterCenter.x,
            y: casterCenter.y,
            color: '#34d399',
            t: 0,
            dur: 1.25
          });
          this._spawnBurstParticles(casterCenter.x, casterCenter.y - 20, '#6ee7b7', 24, { shape: 'cross', gravity: -135, speedMin: 20, speedMax: 75, spreadX: 170 });
          this._spawnBurstParticles(casterCenter.x, casterCenter.y - 10, '#fef08a', 20, { shape: 'diamond', gravity: -150, speedMin: 20, speedMax: 70, spreadX: 160 });
          this._spawnBurstParticles(casterCenter.x, casterCenter.y - 50, '#a7f3d0', 16, { shape: 'shard', gravity: -90, speedMin: 25, speedMax: 85, spreadX: 165 });
        } else if (tid === 'chariot') {
          this.effects.push({
            kind: 'tarotChariot',
            from: casterCenter,
            to: enemyCenter,
            color: '#fb923c',
            t: 0,
            dur: 1.10
          });
          // 敵陣への業火スパーク＆味方陣への鼓舞矢印
          this._spawnBurstParticles(enemyCenter.x, enemyCenter.y - 40, '#fb923c', 28, { shape: 'spark', gravity: -110, speedMin: 80, speedMax: 240, spreadX: 140 });
          this._spawnBurstParticles(enemyCenter.x, enemyCenter.y - 40, '#fef08a', 16, { shape: 'shard', gravity: 180, speedMin: 90, speedMax: 220, spreadX: 120 });
          this._spawnBurstParticles(casterCenter.x, casterCenter.y - 24, '#fbbf24', 18, { shape: 'arrowUp', gravity: -165, speedMin: 20, speedMax: 60, spreadX: 150 });
        } else if (tid === 'tower') {
          this.effects.push({
            kind: 'tarotTower',
            x: enemyCenter.x,
            y: enemyCenter.y,
            color: '#a78bfa',
            t: 0,
            dur: 1.20
          });
          this._spawnBurstParticles(enemyCenter.x, enemyCenter.y - 50, '#facc15', 30, { shape: 'spark', gravity: 90, speedMin: 120, speedMax: 290, spreadX: 165 });
          this._spawnBurstParticles(enemyCenter.x, enemyCenter.y - 50, '#c4b5fd', 22, { shape: 'spark', gravity: 50, speedMin: 100, speedMax: 250, spreadX: 165 });
        }
      } else if (ev.type === 'tarotWarning') {
        sound.playEnemyWarning();
      } else if (ev.type === 'result') {
        if (ev.winner === 'ally') sound.playVictory();
        else sound.playDefeat();
      }
    }

    spawnFloatText(x, y, text, color, size, dur) {
      this.floatTexts.push({ x, y, text, color, size, t: 0, dur });
    }

    spawnHitParticles(x, y, color, count) {
      this._spawnBurstParticles(x, y, color, count, { shape: 'circle', gravity: 280, speedMin: 55, speedMax: 190 });
    }

    /**
     * 敗北時の採用コスト+1加算を祝う黄金エフェクト（自陣中央の波動リング＋上昇パーティクル＋大文字ポップ）
     */
    playCostBonusEffect(prevMax, nextMax, bonusCost) {
      const center = this.isoToScreen(BOARD_MAX_GX - 1, 1);
      this.screenFlash = { alpha: 0.34, color: '#facc15' };

      // 2重の黄金波動リング
      this.effects.push({
        kind: 'ring',
        x: center.x,
        y: center.y,
        maxR: 210,
        color: '#facc15',
        t: 0,
        dur: 0.85
      });
      this.effects.push({
        kind: 'ring',
        x: center.x,
        y: center.y,
        maxR: 280,
        color: '#fef08a',
        t: -0.14,
        dur: 0.95
      });

      // 上昇矢印＆ダイヤ光のパーティクル群
      this._spawnBurstParticles(center.x, center.y - 35, '#facc15', 22, {
        shape: 'arrowUp',
        gravity: -155,
        speedMin: 35,
        speedMax: 115,
        spreadX: 160
      });
      this._spawnBurstParticles(center.x, center.y - 25, '#fef08a', 18, {
        shape: 'diamond',
        gravity: -110,
        speedMin: 45,
        speedMax: 150,
        spreadX: 150
      });
      this._spawnBurstParticles(center.x, center.y - 20, '#fb923c', 16, {
        shape: 'spark',
        gravity: 40,
        speedMin: 70,
        speedMax: 190,
        spreadX: 130
      });

      this.spawnFloatText(
        center.x,
        center.y - 120,
        `🔥 採用コスト +1pt！（${prevMax}→${nextMax}pt ／ 累積+${bonusCost}）`,
        '#fde047',
        22,
        2.0
      );
    }

    /**
     * 形状・重力・広がりを指定できる汎用エフェクトパーティクル生成
     * shape: 'circle' | 'spark' | 'shard' | 'cross' | 'diamond' | 'arrowUp'
     */
    _spawnBurstParticles(x, y, color, count, opts = {}) {
      const shape = opts.shape || 'circle';
      const gravity = opts.gravity !== undefined ? opts.gravity : 240;
      const speedMin = opts.speedMin !== undefined ? opts.speedMin : 55;
      const speedMax = opts.speedMax !== undefined ? opts.speedMax : 185;
      const spreadX = opts.spreadX || 0;

      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        const isRising = gravity < 0;
        const vx = isRising ? (Math.random() - 0.5) * 46 : Math.cos(angle) * speed;
        const vy = isRising ? -(35 + Math.random() * 65) : Math.sin(angle) * speed - 45;
        this.particles.push({
          x: x + (spreadX ? (Math.random() - 0.5) * spreadX * 2 : 0),
          y: y + (spreadX ? (Math.random() - 0.5) * 18 : 0),
          vx,
          vy,
          gravity,
          shape,
          r: shape === 'cross' || shape === 'arrowUp' ? 4.5 + Math.random() * 2.5 : 2.4 + Math.random() * 3.2,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 9,
          color,
          t: 0,
          dur: (isRising ? 0.55 : 0.32) + Math.random() * 0.24
        });
      }
    }

    // -----------------------------------------------------------------
    // フレーム更新 ＆ メイン描画
    // -----------------------------------------------------------------

    render(engine, realDt) {
      const dt = Math.min(0.05, Math.max(0, realDt));
      this.clock += dt;
      this.resize();

      // エフェクト寿命更新
      this._updateEffects(dt);

      const ctx = this.ctx;
      const vp = this.getViewport();

      // 画面揺れオフセット（論理ピクセル単位）
      let shakeX = 0;
      let shakeY = 0;
      if (this.screenShake > 0.2) {
        shakeX = (Math.random() - 0.5) * this.screenShake * 2;
        shakeY = (Math.random() - 0.5) * this.screenShake * 2;
        this.screenShake *= Math.pow(0.04, dt);
      } else {
        this.screenShake = 0;
      }

      // 1. リアル背景画像だけは画面いっぱいに余白なしでカバー描画
      const stage = this.stageId || 'grassland';
      const bgImg = this.bgImages[stage];
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        const imgAspect = bgImg.naturalWidth / bgImg.naturalHeight;
        const canvasAspect = vp.cw / vp.ch;
        let drawW = vp.cw;
        let drawH = vp.ch;
        let ox = 0;
        let oy = 0;
        if (imgAspect > canvasAspect) {
          drawW = vp.ch * imgAspect;
          ox = (vp.cw - drawW) / 2;
        } else {
          drawH = vp.cw / imgAspect;
          oy = (vp.ch - drawH) / 2;
        }
        ctx.drawImage(bgImg, ox + shakeX * vp.scale * 0.5, oy + shakeY * vp.scale * 0.5, drawW, drawH);

        // 周辺ビネット（全面カバー）
        const vig = ctx.createRadialGradient(vp.cw * 0.5, vp.ch * 0.52, vp.ch * 0.32, vp.cw * 0.5, vp.ch * 0.52, Math.max(vp.cw, vp.ch) * 0.65);
        vig.addColorStop(0, 'rgba(6, 10, 24, 0.14)');
        vig.addColorStop(1, 'rgba(4, 7, 18, 0.52)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, vp.cw, vp.ch);
      } else {
        ctx.fillStyle = '#070a18';
        ctx.fillRect(0, 0, vp.cw, vp.ch);
      }
      ctx.restore();

      // 2. 16:9論理空間（盤面・ユニット・エフェクト）を歪みゼロで中央フィット描画
      ctx.save();
      ctx.setTransform(vp.scale, 0, 0, vp.scale, vp.offsetX + shakeX * vp.scale, vp.offsetY + shakeY * vp.scale);

      // 背景フォールバック・接地影・オーバードライブ・ガイド文字
      this._drawBackground(ctx, engine);

      // 2. クォータービュー戦場グリッド描画（奥から手前へ）
      this._drawBoard(ctx, engine);

      // 3. 陣形ライン描画
      this._drawFormationLines(ctx, engine, 'ally');
      this._drawFormationLines(ctx, engine, 'enemy');

      // 4. ユニット描画（画面Y昇順で奥から手前へソート）
      const aliveUnits = engine.units.filter((u) => u.alive);
      aliveUnits.sort((a, b) => this.unitToScreen(a).y - this.unitToScreen(b).y);
      for (const u of aliveUnits) {
        this._drawUnit(ctx, u, engine);
      }

      // 5. 攻撃エフェクト・パーティクル・フローティングテキスト
      this._drawEffects(ctx);
      this._drawParticles(ctx);
      this._drawFloatTexts(ctx);

      // 5.5 ドラッグ中の移動ガイドライン
      if (this.dragFromTile && this.dragPointer && engine.phase === 'prep') {
        const g = this.teamToGlobalGrid(this.dragFromTile.team, this.dragFromTile.col, this.dragFromTile.row);
        const from = this.isoToScreen(g.gx, g.gy);
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3.5;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y - 20);
        ctx.lineTo(this.dragPointer.x, this.dragPointer.y);
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(this.dragPointer.x, this.dragPointer.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 6. タロット画面フラッシュ
      if (this.screenFlash.alpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = this.screenFlash.alpha;
        ctx.fillStyle = this.screenFlash.color;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
        ctx.restore();
        this.screenFlash.alpha = Math.max(0, this.screenFlash.alpha - dt * 1.4);
      }

      ctx.restore();
    }

    _updateEffects(dt) {
      const spawnedOnFinish = [];
      this.effects = this.effects.filter((ef) => {
        ef.t += dt;
        if (ef.t >= ef.dur) {
          // 射撃（弓矢・投擲短剣）が着弾した瞬間に着弾バースト＆火花を自動生成
          if (ef.kind === 'projectile') {
            spawnedOnFinish.push({
              kind: 'shotHit',
              x: ef.to.x,
              y: ef.to.y,
              color: ef.color,
              t: 0,
              dur: 0.28
            });
            this._spawnBurstParticles(ef.to.x, ef.to.y, ef.color, 11, { shape: 'spark', speedMin: 90, speedMax: 230 });
            this._spawnBurstParticles(ef.to.x, ef.to.y, '#ffffff', 5, { shape: 'spark', speedMin: 110, speedMax: 240 });
          }
          return false;
        }
        return true;
      });
      if (spawnedOnFinish.length > 0) {
        this.effects.push(...spawnedOnFinish);
      }

      this.particles = this.particles.filter((p) => {
        p.t += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += (p.gravity !== undefined ? p.gravity : 280) * dt;
        if (p.vrot) p.rot = (p.rot || 0) + p.vrot * dt;
        return p.t < p.dur;
      });
      this.floatTexts = this.floatTexts.filter((ft) => {
        ft.t += dt;
        ft.y -= 32 * dt;
        return ft.t < ft.dur;
      });
    }

    _drawBackground(ctx, engine) {
      const stage = this.stageId || 'grassland';
      const bgImg = this.bgImages[stage];

      // リアル背景は render() で全面カバー済み。ここでは盤面下の影のみ重ね、未読込時のみフォールバック背景を描画
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        // 盤面下の接地感を強める柔らかなドロップシャドウ
        const boardShadow = ctx.createRadialGradient(640, 415, 60, 640, 415, 420);
        boardShadow.addColorStop(0, 'rgba(2, 6, 20, 0.42)');
        boardShadow.addColorStop(1, 'rgba(2, 6, 20, 0)');
        ctx.fillStyle = boardShadow;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      } else if (stage === 'grassland') {
        this._drawBgGrassland(ctx);
      } else if (stage === 'mountain') {
        this._drawBgMountain(ctx);
      } else if (stage === 'seaside') {
        this._drawBgSeaside(ctx);
      } else if (stage === 'town') {
        this._drawBgTown(ctx);
      } else {
        this._drawBgCastle(ctx);
      }

      // 45秒以降のオーバードライブ時は背景に赤い熱気オーバーレイを重ねる
      if (engine.overtimeActive) {
        ctx.save();
        ctx.fillStyle = 'rgba(180, 30, 45, 0.22)';
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
        ctx.restore();
      }
    }

    // 1. 草原背景：青空・流れる雲・緑の丘・舞う光の綿毛
    _drawBgGrassland(ctx) {
      const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      sky.addColorStop(0, '#1e6091');
      sky.addColorStop(0.42, '#52a8d8');
      sky.addColorStop(0.68, '#8ecae6');
      sky.addColorStop(1, '#26532b');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // 太陽の光輪
      const sun = ctx.createRadialGradient(1040, 110, 15, 1040, 110, 220);
      sun.addColorStop(0, 'rgba(255, 250, 210, 0.85)');
      sun.addColorStop(0.35, 'rgba(255, 235, 160, 0.28)');
      sun.addColorStop(1, 'rgba(255, 235, 160, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // ゆったり流れる白い雲
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      const clouds = [
        { x: 160, y: 110, s: 1.0, spd: 8 },
        { x: 540, y: 80, s: 1.25, spd: 6 },
        { x: 910, y: 135, s: 0.9, spd: 10 }
      ];
      for (const c of clouds) {
        const cx = ((c.x + this.clock * c.spd) % (LOGICAL_W + 240)) - 120;
        ctx.beginPath();
        ctx.arc(cx, c.y, 26 * c.s, 0, Math.PI * 2);
        ctx.arc(cx + 28 * c.s, c.y - 8 * c.s, 32 * c.s, 0, Math.PI * 2);
        ctx.arc(cx + 62 * c.s, c.y, 24 * c.s, 0, Math.PI * 2);
        ctx.fill();
      }

      // 遠景の丘
      ctx.fillStyle = '#387643';
      ctx.beginPath();
      ctx.moveTo(0, 390);
      ctx.quadraticCurveTo(280, 280, 620, 360);
      ctx.quadraticCurveTo(960, 420, LOGICAL_W, 320);
      ctx.lineTo(LOGICAL_W, LOGICAL_H);
      ctx.lineTo(0, LOGICAL_H);
      ctx.closePath();
      ctx.fill();

      // 近景の草原
      const meadow = ctx.createLinearGradient(0, 360, 0, LOGICAL_H);
      meadow.addColorStop(0, '#2d6a36');
      meadow.addColorStop(1, '#16381d');
      ctx.fillStyle = meadow;
      ctx.beginPath();
      ctx.moveTo(0, 430);
      ctx.quadraticCurveTo(380, 360, 740, 430);
      ctx.quadraticCurveTo(1040, 480, LOGICAL_W, 400);
      ctx.lineTo(LOGICAL_W, LOGICAL_H);
      ctx.lineTo(0, LOGICAL_H);
      ctx.closePath();
      ctx.fill();

      // 風に舞う綿毛・花びら
      for (const st of this.bgStars) {
        const px = (st.x + this.clock * 18) % LOGICAL_W;
        const py = (st.y + Math.sin(this.clock * 2 + st.phase) * 14 + LOGICAL_H) % LOGICAL_H;
        ctx.fillStyle = 'rgba(254, 249, 195, 0.55)';
        ctx.beginPath();
        ctx.arc(px, py, st.r * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. 山岳背景：蒼天と夕靄・雪を頂く連山・たなびく雲海
    _drawBgMountain(ctx) {
      const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      sky.addColorStop(0, '#1d2d44');
      sky.addColorStop(0.45, '#4a607a');
      sky.addColorStop(0.75, '#9d8189');
      sky.addColorStop(1, '#222733');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // 遠景の雪山連峰
      const drawPeak = (x1, peakX, peakY, x2, bodyCol, snowCol) => {
        ctx.fillStyle = bodyCol;
        ctx.beginPath();
        ctx.moveTo(x1, 520);
        ctx.lineTo(peakX, peakY);
        ctx.lineTo(x2, 520);
        ctx.closePath();
        ctx.fill();
        if (snowCol) {
          ctx.fillStyle = snowCol;
          ctx.beginPath();
          ctx.moveTo(peakX, peakY);
          ctx.lineTo(peakX - (peakX - x1) * 0.28, peakY + (520 - peakY) * 0.28);
          ctx.lineTo(peakX - 10, peakY + (520 - peakY) * 0.22);
          ctx.lineTo(peakX + 12, peakY + (520 - peakY) * 0.3);
          ctx.lineTo(peakX + (x2 - peakX) * 0.26, peakY + (520 - peakY) * 0.26);
          ctx.closePath();
          ctx.fill();
        }
      };

      drawPeak(-80, 190, 140, 490, '#3a4a63', '#e2e8f0');
      drawPeak(240, 560, 110, 880, '#2e3c52', '#f1f5f9');
      drawPeak(660, 990, 130, 1360, '#36455d', '#e2e8f0');

      // 雲海バンド
      const mist = ctx.createLinearGradient(0, 360, 0, 560);
      mist.addColorStop(0, 'rgba(226, 232, 240, 0)');
      mist.addColorStop(0.45, 'rgba(226, 232, 240, 0.26)');
      mist.addColorStop(1, 'rgba(30, 35, 48, 0.92)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, 360, LOGICAL_W, 360);

      // 手前の険しい岩山シルエット
      ctx.fillStyle = '#1f2633';
      ctx.beginPath();
      ctx.moveTo(0, 460);
      ctx.lineTo(150, 390);
      ctx.lineTo(310, 470);
      ctx.lineTo(960, 480);
      ctx.lineTo(1140, 380);
      ctx.lineTo(LOGICAL_W, 440);
      ctx.lineTo(LOGICAL_W, LOGICAL_H);
      ctx.lineTo(0, LOGICAL_H);
      ctx.closePath();
      ctx.fill();
    }

    // 3. 海辺背景：南国の空・きらめく水平線・波紋・カモメ
    _drawBgSeaside(ctx) {
      const sky = ctx.createLinearGradient(0, 0, 0, 340);
      sky.addColorStop(0, '#0284c7');
      sky.addColorStop(0.6, '#38bdf8');
      sky.addColorStop(1, '#bae6fd');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, LOGICAL_W, 340);

      // 深い海〜浅瀬グラデーション
      const sea = ctx.createLinearGradient(0, 310, 0, LOGICAL_H);
      sea.addColorStop(0, '#0369a1');
      sea.addColorStop(0.42, '#0ea5e9');
      sea.addColorStop(0.76, '#2dd4bf');
      sea.addColorStop(1, '#c29d67');
      ctx.fillStyle = sea;
      ctx.fillRect(0, 310, LOGICAL_W, LOGICAL_H - 310);

      // 太陽と海面のきらめき
      const sun = ctx.createRadialGradient(240, 120, 12, 240, 120, 170);
      sun.addColorStop(0, 'rgba(255, 253, 224, 0.95)');
      sun.addColorStop(0.4, 'rgba(254, 240, 138, 0.28)');
      sun.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, 500, 340);

      // ゆらめく白い波線
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const wy = 345 + i * 42;
        const shift = Math.sin(this.clock * 1.4 + i) * 28;
        ctx.beginPath();
        ctx.moveTo(40 + shift, wy);
        ctx.quadraticCurveTo(320 + shift, wy - 8, 620 + shift, wy + 2);
        ctx.quadraticCurveTo(940 + shift, wy + 10, 1240 + shift, wy - 4);
        ctx.stroke();
      }

      // 遠くを飛ぶカモメ（3羽）
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const bx = ((280 + i * 190 + this.clock * 22) % (LOGICAL_W + 100)) - 50;
        const by = 135 + i * 28 + Math.sin(this.clock * 3 + i) * 6;
        ctx.beginPath();
        ctx.moveTo(bx - 12, by);
        ctx.quadraticCurveTo(bx - 6, by - 7, bx, by);
        ctx.quadraticCurveTo(bx + 6, by - 7, bx + 12, by);
        ctx.stroke();
      }
    }

    // 4. 街背景：夕暮れの中世城下町・三角屋根の家並み・灯る窓明かり
    _drawBgTown(ctx) {
      const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      sky.addColorStop(0, '#1e1b4b');
      sky.addColorStop(0.45, '#6d2856');
      sky.addColorStop(0.75, '#c2593f');
      sky.addColorStop(1, '#1c1917');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // 遠景の時計塔と中世家並みシルエット
      const buildings = [
        { x: 20,  w: 110, h: 210, roof: 55 },
        { x: 120, w: 95,  h: 175, roof: 48 },
        { x: 210, w: 125, h: 245, roof: 70 },
        { x: 330, w: 90,  h: 160, roof: 42 },
        { x: 860, w: 105, h: 185, roof: 50 },
        { x: 960, w: 120, h: 260, roof: 80 }, // 時計塔風
        { x: 1075, w: 100, h: 190, roof: 48 },
        { x: 1170, w: 120, h: 220, roof: 56 }
      ];
      const baseY = 475;
      for (const b of buildings) {
        ctx.fillStyle = '#23192d';
        ctx.fillRect(b.x, baseY - b.h, b.w, b.h + 250);
        // 三角屋根
        ctx.fillStyle = '#3b1d35';
        ctx.beginPath();
        ctx.moveTo(b.x - 8, baseY - b.h);
        ctx.lineTo(b.x + b.w / 2, baseY - b.h - b.roof);
        ctx.lineTo(b.x + b.w + 8, baseY - b.h);
        ctx.closePath();
        ctx.fill();

        // 温かいオレンジの窓明かり
        ctx.fillStyle = '#fbbf24';
        for (let wy = baseY - b.h + 24; wy < baseY - 35; wy += 36) {
          for (let wx = b.x + 18; wx < b.x + b.w - 22; wx += 30) {
            ctx.fillRect(wx, wy, 12, 16);
          }
        }
      }

      // 石畳広場の地面ベース
      const floor = ctx.createLinearGradient(0, 440, 0, LOGICAL_H);
      floor.addColorStop(0, 'rgba(41, 37, 36, 0.72)');
      floor.addColorStop(1, 'rgba(20, 18, 22, 0.96)');
      ctx.fillStyle = floor;
      ctx.fillRect(0, 440, LOGICAL_W, LOGICAL_H - 440);
    }

    // 5. 城内背景：王宮の大広間・ステンドグラスの光柱・松明の炎
    _drawBgCastle(ctx) {
      const wall = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      wall.addColorStop(0, '#0f1224');
      wall.addColorStop(0.55, '#1b203c');
      wall.addColorStop(1, '#090b16');
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // 石柱とアーチ窓（3連ステンドグラス）
      const windows = [240, 640, 1040];
      for (const wx of windows) {
        // アーチ窓の枠
        ctx.fillStyle = '#090d1c';
        ctx.beginPath();
        ctx.arc(wx, 130, 52, Math.PI, 0);
        ctx.lineTo(wx + 52, 290);
        ctx.lineTo(wx - 52, 290);
        ctx.closePath();
        ctx.fill();

        // ステンドグラスの輝き
        const glass = ctx.createLinearGradient(wx, 80, wx, 290);
        glass.addColorStop(0, 'rgba(99, 102, 241, 0.65)');
        glass.addColorStop(0.5, 'rgba(56, 189, 248, 0.42)');
        glass.addColorStop(1, 'rgba(250, 204, 21, 0.35)');
        ctx.fillStyle = glass;
        ctx.beginPath();
        ctx.arc(wx, 130, 44, Math.PI, 0);
        ctx.lineTo(wx + 44, 284);
        ctx.lineTo(wx - 44, 284);
        ctx.closePath();
        ctx.fill();

        // 窓格子
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(wx, 84);
        ctx.lineTo(wx, 284);
        ctx.moveTo(wx - 44, 185);
        ctx.lineTo(wx + 44, 185);
        ctx.stroke();

        // 差し込む光の柱（ゴッドレイ）
        const ray = ctx.createLinearGradient(wx, 130, wx + 90, 560);
        ray.addColorStop(0, 'rgba(186, 230, 253, 0.14)');
        ray.addColorStop(1, 'rgba(186, 230, 253, 0)');
        ctx.fillStyle = ray;
        ctx.beginPath();
        ctx.moveTo(wx - 42, 284);
        ctx.lineTo(wx + 42, 284);
        ctx.lineTo(wx + 150, 620);
        ctx.lineTo(wx + 20, 620);
        ctx.closePath();
        ctx.fill();
      }

      // 両脇の石柱とゆらめく松明（たいまつ）
      for (const tx of [96, 440, 840, 1184]) {
        ctx.fillStyle = '#14182b';
        ctx.fillRect(tx - 24, 0, 48, 420);
        const flicker = 1 + Math.sin(this.clock * 11 + tx) * 0.16;
        const glow = ctx.createRadialGradient(tx, 255, 4, tx, 255, 62 * flicker);
        glow.addColorStop(0, 'rgba(254, 240, 138, 0.9)');
        glow.addColorStop(0.35, 'rgba(249, 115, 22, 0.42)');
        glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(tx, 255, 62 * flicker, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawBoard(ctx, engine) {
      // 奥（y小）から手前（y大）の順に全タイルを描画（敵軍 gx=0..2、自軍 gx=3.45..5.45）
      const tiles = [];
      for (const team of ['enemy', 'ally']) {
        for (let col = 0; col < 3; col++) {
          const gx = team === 'enemy' ? col : BOARD_MAX_GX - col;
          for (let gy = 0; gy <= 2; gy++) {
            const pos = this.isoToScreen(gx, gy);
            tiles.push({ gx, gy, team, col, row: gy, x: pos.x, y: pos.y });
          }
        }
      }
      tiles.sort((a, b) => a.y - b.y);

      const selectedUnit =
        this.selectedTile && engine.getUnitAt
          ? engine.getUnitAt(this.selectedTile.team, this.selectedTile.col, this.selectedTile.row, true)
          : null;
      const hoverUnit =
        this.hoverTile && engine.getUnitAt
          ? engine.getUnitAt(this.hoverTile.team, this.hoverTile.col, this.hoverTile.row, true)
          : null;

      for (const tile of tiles) {
        const tileUnit = engine.getUnitAt ? engine.getUnitAt(tile.team, tile.col, tile.row, true) : null;
        const isSelected = Boolean(
          (this.selectedTile &&
            this.selectedTile.team === tile.team &&
            this.selectedTile.col === tile.col &&
            this.selectedTile.row === tile.row) ||
            (selectedUnit && selectedUnit.tileSpan === 2 && tileUnit && tileUnit.id === selectedUnit.id)
        );
        const isHover = Boolean(
          (this.hoverTile &&
            this.hoverTile.team === tile.team &&
            this.hoverTile.col === tile.col &&
            this.hoverTile.row === tile.row) ||
            (hoverUnit && hoverUnit.tileSpan === 2 && tileUnit && tileUnit.id === hoverUnit.id)
        );

        this._drawIsoTile(ctx, tile, isSelected, isHover, engine.phase === 'prep');
      }

      // 大型4マスモンスター（tileSpan=2）が占有する 2×2 エリアを黄金の連結フレームで強調
      const largeUnits = engine.units.filter((u) => u.alive && u.tileSpan === 2);
      for (const lu of largeUnits) {
        const cCenter = this.unitToScreen(lu);
        const halfW = TILE_W - 8;
        const halfH = TILE_H - 3;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cCenter.x, cCenter.y - halfH);
        ctx.lineTo(cCenter.x + halfW, cCenter.y);
        ctx.lineTo(cCenter.x, cCenter.y + halfH);
        ctx.lineTo(cCenter.x - halfW, cCenter.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.10)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
        ctx.lineWidth = 3.2;
        ctx.setLineDash([10, 6]);
        ctx.stroke();
        ctx.restore();
      }

      // 列ラベル（敵軍：後・中・前 ｜ 自軍：前・中・後）を左下辺に沿って切れない位置へくっきり表示
      ctx.save();
      ctx.font = '900 26px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
      const colShort = ['後', '中', '前'];
      for (let c = 0; c < 3; c++) {
        const p = this.isoToScreen(c, 2.66);
        const ly = Math.min(LOGICAL_H - 12, p.y + 16);
        ctx.strokeText(colShort[c], p.x, ly);
        ctx.fillStyle = c === 2 ? '#fca5a5' : '#e2e8f0';
        ctx.fillText(colShort[c], p.x, ly);
      }
      for (let c = 0; c < 3; c++) {
        const p = this.isoToScreen(BOARD_MAX_GX - c, 2.66);
        const ly = Math.min(LOGICAL_H - 12, p.y + 16);
        ctx.strokeText(colShort[c], p.x, ly);
        ctx.fillStyle = c === 2 ? '#fde047' : '#bae6fd';
        ctx.fillText(colShort[c], p.x, ly);
      }
      ctx.restore();
    }

    /**
     * リアル背景の光と質感に調和する、戦場テーマ別の足場パネル配色パレットを返す
     */
    _getTilePalette(stage, team, col) {
      if (stage === 'grassland') {
        // 朝日を受ける緑の草原＋肥沃な土石ブロック
        const pair =
          team === 'ally'
            ? col === 2 ? ['#7f843a', '#555d26'] : col === 1 ? ['#387756', '#22523f'] : ['#295d4c', '#1a3f38']
            : col === 2 ? ['#8a4a3a', '#5d2f27'] : col === 1 ? ['#703d38', '#4d2929'] : ['#583134', '#3b2027'];
        return {
          sideL: '#5c4632',
          sideR: '#3b2b1e',
          topLight: pair[0],
          topDark: pair[1],
          alpha: 0.87,
          stroke: team === 'ally' ? 'rgba(236, 252, 203, 0.62)' : 'rgba(254, 215, 170, 0.50)'
        };
      }
      if (stage === 'mountain') {
        // 高山の冷光を受けた花崗岩盤＋層状岩壁
        const pair =
          team === 'ally'
            ? col === 2 ? ['#8f8463', '#615a43'] : col === 1 ? ['#4c6782', '#31465c'] : ['#3d506b', '#27354a']
            : col === 2 ? ['#844848', '#5b2e32'] : col === 1 ? ['#693d46', '#482832'] : ['#513347', '#362133'];
        return {
          sideL: '#5c6b7e',
          sideR: '#374252',
          topLight: pair[0],
          topDark: pair[1],
          alpha: 0.89,
          stroke: team === 'ally' ? 'rgba(226, 232, 240, 0.62)' : 'rgba(254, 202, 202, 0.48)'
        };
      }
      if (stage === 'seaside') {
        // きらめく海辺の白砂＆透き通るターコイズ浅瀬＋サンゴ岩側面
        const pair =
          team === 'ally'
            ? col === 2 ? ['#c8ae74', '#947c4c'] : col === 1 ? ['#2292a8', '#15677d'] : ['#1b6b91', '#114766']
            : col === 2 ? ['#a65d50', '#753d37'] : col === 1 ? ['#874c54', '#5e323c'] : ['#643e58', '#44283e'];
        return {
          sideL: '#a68c63',
          sideR: '#735e40',
          topLight: pair[0],
          topDark: pair[1],
          alpha: 0.84,
          stroke: team === 'ally' ? 'rgba(224, 247, 255, 0.72)' : 'rgba(254, 215, 170, 0.54)'
        };
      }
      if (stage === 'town') {
        // 夕暮れとランタンの温もりが映る石畳広場＋レンガ積み側面
        const pair =
          team === 'ally'
            ? col === 2 ? ['#94754b', '#664e30'] : col === 1 ? ['#4d5b78', '#313c54'] : ['#414669', '#2b2e4a']
            : col === 2 ? ['#8c4040', '#5e282b'] : col === 1 ? ['#703542', '#4c222e'] : ['#562c44', '#391c30'];
        return {
          sideL: '#6e5245',
          sideR: '#46322b',
          topLight: pair[0],
          topDark: pair[1],
          alpha: 0.88,
          stroke: team === 'ally' ? 'rgba(253, 230, 138, 0.58)' : 'rgba(253, 164, 175, 0.50)'
        };
      }
      // castle（王宮の城内：ステンドグラス光を受ける大理石＆深紅の絨毯）
      const pair =
        team === 'ally'
          ? col === 2 ? ['#8b7744', '#5c4d29'] : col === 1 ? ['#375a94', '#223a66'] : ['#3e3c7a', '#262552']
          : col === 2 ? ['#8c2a42', '#5c192b'] : col === 1 ? ['#6e2544', '#49172e'] : ['#522454', '#35163a'];
      return {
        sideL: team === 'ally' ? '#4b5b7e' : '#633349',
        sideR: team === 'ally' ? '#29334d' : '#3d1c2e',
        topLight: pair[0],
        topDark: pair[1],
        alpha: 0.86,
        stroke: team === 'ally' ? 'rgba(253, 224, 71, 0.58)' : 'rgba(251, 113, 133, 0.52)'
      };
    }

    _drawIsoTile(ctx, tile, isSelected, isHover, isPrep) {
      const { x, y, team, col } = tile;
      const stage = this.stageId || 'grassland';
      const pal = this._getTilePalette(stage, team, col);
      const hw = TILE_W / 2 - 3;
      const hh = TILE_H / 2 - 2;

      const top = { x, y: y - hh };
      const right = { x: x + hw, y };
      const bottom = { x, y: y + hh };
      const left = { x: x - hw, y };

      // 0. 背景への接地ドロップシャドウ（リアル背景の上に立体パネルが自然に据わる）
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 18, 0.34)';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y + TILE_DEPTH + 5);
      ctx.lineTo(right.x + 2, right.y + TILE_DEPTH + 5);
      ctx.lineTo(bottom.x, bottom.y + TILE_DEPTH + 7);
      ctx.lineTo(left.x - 2, left.y + TILE_DEPTH + 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 1. 側面の厚み（立体ブロック感・左面は光を受け右面は影）
      ctx.save();
      ctx.globalAlpha = 0.94;
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(bottom.x, bottom.y + TILE_DEPTH);
      ctx.lineTo(left.x, left.y + TILE_DEPTH);
      ctx.closePath();
      ctx.fillStyle = pal.sideL;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(right.x, right.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(bottom.x, bottom.y + TILE_DEPTH);
      ctx.lineTo(right.x, right.y + TILE_DEPTH);
      ctx.closePath();
      ctx.fillStyle = pal.sideR;
      ctx.fill();

      // 側面のステージ別ディテール（苔縁・岩層・白波・レンガ積み・金装飾）
      if (stage === 'grassland') {
        // 芝・苔が垂れ下がる縁＋地層の石線
        ctx.strokeStyle = team === 'ally' ? '#65a30d' : '#a16207';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y + 2);
        ctx.lineTo(bottom.x, bottom.y + 2);
        ctx.lineTo(right.x, right.y + 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(20, 14, 8, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y + 10);
        ctx.lineTo(bottom.x, bottom.y + 10);
        ctx.lineTo(right.x, right.y + 10);
        ctx.stroke();
      } else if (stage === 'mountain') {
        // 岩層の水平割れ目＋雪霜ハイライト
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y + 2);
        ctx.lineTo(bottom.x, bottom.y + 2);
        ctx.lineTo(right.x, right.y + 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y + 9);
        ctx.lineTo(bottom.x, bottom.y + 9);
        ctx.lineTo(right.x, right.y + 9);
        ctx.stroke();
      } else if (stage === 'seaside') {
        // 底辺で揺らめく白波の泡エッジ
        const foam = 0.48 + 0.25 * Math.sin(this.clock * 2.6 + tile.gx * 0.9 + tile.gy);
        ctx.strokeStyle = `rgba(255, 255, 255, ${foam.toFixed(2)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y + TILE_DEPTH - 2);
        ctx.lineTo(bottom.x, bottom.y + TILE_DEPTH - 2);
        ctx.lineTo(right.x, right.y + TILE_DEPTH - 2);
        ctx.stroke();
      } else if (stage === 'town') {
        // レンガ積みの横目地＋縦目地
        ctx.strokeStyle = 'rgba(255, 237, 213, 0.26)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y + TILE_DEPTH * 0.5);
        ctx.lineTo(bottom.x, bottom.y + TILE_DEPTH * 0.5);
        ctx.lineTo(right.x, right.y + TILE_DEPTH * 0.5);
        // 縦のレンガ区切り
        for (const t of [0.33, 0.66]) {
          const lx = left.x + (bottom.x - left.x) * t;
          const ly = left.y + (bottom.y - left.y) * t;
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx, ly + TILE_DEPTH);
          const rx = right.x + (bottom.x - right.x) * t;
          const ry = right.y + (bottom.y - right.y) * t;
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx, ry + TILE_DEPTH);
        }
        ctx.stroke();
      } else if (stage === 'castle') {
        // 大理石台座の二重金色モールディング
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.58)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y + 3);
        ctx.lineTo(bottom.x, bottom.y + 3);
        ctx.lineTo(right.x, right.y + 3);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y + TILE_DEPTH - 3);
        ctx.lineTo(bottom.x, bottom.y + TILE_DEPTH - 3);
        ctx.lineTo(right.x, right.y + TILE_DEPTH - 3);
        ctx.stroke();
      }
      ctx.restore();

      // 2. タイル上面（左上からの光を受けた立体グラデーション＋背景と馴染む半透明感）
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(right.x, right.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(left.x, left.y);
      ctx.closePath();

      // 移動モード中またはドラッグ中の「移動先候補」タイルハイライト
      const isMoveCandidate =
        isPrep &&
        team === 'ally' &&
        !isSelected &&
        (this.moveMode || Boolean(this.dragFromTile));

      if (isSelected) {
        ctx.globalAlpha = 0.94;
        ctx.fillStyle = this.moveMode ? '#0284c7' : team === 'ally' ? '#3464b0' : '#8a2b4b';
      } else if (isHover && isPrep && team === 'ally') {
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = isMoveCandidate ? '#1e6b9e' : '#2d589c';
      } else if (isMoveCandidate) {
        ctx.globalAlpha = 0.88;
        ctx.fillStyle = '#1e467a';
      } else {
        ctx.globalAlpha = pal.alpha;
        const topGrad = ctx.createLinearGradient(left.x, top.y, right.x, bottom.y);
        topGrad.addColorStop(0, pal.topLight);
        topGrad.addColorStop(1, pal.topDark);
        ctx.fillStyle = topGrad;
      }
      ctx.fill();
      ctx.restore();

      // 3. 足場ブロック上面のリアル質感ディテール（5ステージ別パターン）
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(right.x, right.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(left.x, left.y);
      ctx.closePath();
      ctx.clip();

      if (stage === 'grassland') {
        // 繊細な草の穂と小石アクセント
        ctx.strokeStyle = 'rgba(236, 252, 203, 0.24)';
        ctx.lineWidth = 1.4;
        for (const [ox, oy] of [[-28, -2], [20, 6], [-6, 15], [10, -12]]) {
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.lineTo(x + ox - 4, y + oy - 6);
          ctx.moveTo(x + ox, y + oy);
          ctx.lineTo(x + ox + 4, y + oy - 5);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.beginPath();
        ctx.ellipse(x + 26, y - 4, 4, 2, 0.2, 0, Math.PI * 2);
        ctx.ellipse(x - 18, y + 10, 3, 1.5, -0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (stage === 'mountain') {
        // 岩盤のクラック＋角にうっすら残る雪霜ハイライト
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x - 32, y - 3);
        ctx.lineTo(x - 8, y + 4);
        ctx.lineTo(x + 14, y - 6);
        ctx.moveTo(x + 2, y + 12);
        ctx.lineTo(x + 28, y + 5);
        ctx.stroke();
        ctx.fillStyle = 'rgba(241, 245, 249, 0.18)';
        ctx.beginPath();
        ctx.ellipse(x - 16, y - 12, 14, 5, -0.25, 0, Math.PI * 2);
        ctx.ellipse(x + 22, y + 8, 9, 3.5, 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (stage === 'seaside') {
        // 揺らめく水面のコースティクス（光の網目波紋）
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1.5;
        const wShift = Math.sin(this.clock * 2.2 + tile.gx + tile.gy) * 5;
        ctx.beginPath();
        ctx.moveTo(x - 34 + wShift, y - 8);
        ctx.quadraticCurveTo(x + wShift, y - 15, x + 34 + wShift, y - 8);
        ctx.moveTo(x - 26 - wShift, y + 9);
        ctx.quadraticCurveTo(x - wShift, y + 3, x + 26 - wShift, y + 9);
        ctx.stroke();
        ctx.fillStyle = 'rgba(254, 249, 195, 0.16)';
        ctx.beginPath();
        ctx.ellipse(x - 10 + wShift * 0.5, y - 1, 16, 4, -0.1, 0, Math.PI * 2);
        ctx.fill();
      } else if (stage === 'town') {
        // 中世広場の石畳ブロック分割線＋ランタン光の温かな照り返し
        ctx.strokeStyle = 'rgba(25, 18, 16, 0.34)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        // 2×2 石畳格子
        ctx.moveTo(x - hw * 0.5, y - hh * 0.5);
        ctx.lineTo(x + hw * 0.5, y + hh * 0.5);
        ctx.moveTo(x + hw * 0.5, y - hh * 0.5);
        ctx.lineTo(x - hw * 0.5, y + hh * 0.5);
        ctx.stroke();
        // 石畳のハイライト縁
        ctx.strokeStyle = 'rgba(254, 243, 199, 0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - hw * 0.5 + 1, y - hh * 0.5 + 1);
        ctx.lineTo(x + hw * 0.5 + 1, y + hh * 0.5 + 1);
        ctx.stroke();
      } else if (stage === 'castle') {
        // 王宮大理石の斜め鏡面反射シマー＋金細工の菱形フレーム
        const gloss = ctx.createLinearGradient(left.x, top.y, right.x, bottom.y);
        gloss.addColorStop(0.2, 'rgba(255, 255, 255, 0)');
        gloss.addColorStop(0.45, 'rgba(224, 242, 254, 0.18)');
        gloss.addColorStop(0.65, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = gloss;
        ctx.fillRect(left.x, top.y, hw * 2, hh * 2);

        ctx.strokeStyle = 'rgba(253, 224, 71, 0.36)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x, y - hh * 0.64);
        ctx.lineTo(x + hw * 0.64, y);
        ctx.lineTo(x, y + hh * 0.64);
        ctx.lineTo(x - hw * 0.64, y);
        ctx.closePath();
        ctx.stroke();
      }

      // 左上（光源側）の上面エッジハイライト
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(left.x + 2, left.y);
      ctx.lineTo(top.x, top.y + 1);
      ctx.lineTo(right.x - 2, right.y);
      ctx.stroke();
      ctx.restore();

      // 4. 外枠ハイライト
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(right.x, right.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(left.x, left.y);
      ctx.closePath();
      ctx.lineWidth = isSelected ? 3.5 : isHover ? 2.4 : isMoveCandidate ? 2 : 1.3;
      ctx.strokeStyle = isSelected
        ? this.moveMode
          ? '#38bdf8'
          : '#fde047'
        : isHover
        ? '#7dd3fc'
        : isMoveCandidate
        ? 'rgba(56, 189, 248, 0.78)'
        : pal.stroke;
      ctx.stroke();

      // 選択中のパルス発光リング
      if (isSelected) {
        const pulse = 0.6 + 0.35 * Math.sin(this.clock * 6);
        ctx.save();
        ctx.strokeStyle = this.moveMode
          ? `rgba(56, 189, 248, ${pulse.toFixed(2)})`
          : `rgba(253, 224, 71, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.ellipse(x, y, hw * 0.6, hh * 0.6, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    /**
     * 成立中の陣形に合わせてユニット間を光のラインで結ぶ
     */
    _drawFormationLines(ctx, engine, team) {
      const form = engine.getTeamFormation(team);
      if (!form || form.id === 'scatter') return;
      const units = engine.getTeamUnits(team, true);
      if (units.length < 2) return;

      const pts = [];
      const at = (c, r) => units.find((u) => u.col === c && u.row === r);

      if (form.id === 'phalanx') {
        const front = units.filter((u) => u.col === 2).sort((a, b) => a.row - b.row);
        for (let i = 0; i < front.length - 1; i++) pts.push([front[i], front[i + 1]]);
      } else if (form.id === 'cross') {
        const center = at(1, 1);
        if (center) {
          for (const [c, r] of [[1, 0], [1, 2], [0, 1], [2, 1]]) {
            const n = at(c, r);
            if (n) pts.push([center, n]);
          }
        }
      } else if (form.id === 'triangle') {
        const center = at(1, 1);
        const backs = units.filter((u) => u.col === 0);
        if (center) {
          for (const b of backs) pts.push([center, b]);
          if (backs.length >= 2) pts.push([backs[0], backs[1]]);
        }
      } else if (form.id === 'gyorin') {
        const tip = at(2, 1);
        const mids = units.filter((u) => u.col === 1);
        const backs = units.filter((u) => u.col === 0);
        if (tip) {
          for (const m of mids) pts.push([tip, m]);
        }
        for (const m of mids) {
          for (const b of backs) pts.push([m, b]);
        }
      } else if (form.id === 'kakuyoku') {
        const topWing = units.filter((u) => u.row === 0).sort((a, b) => a.col - b.col);
        const botWing = units.filter((u) => u.row === 2).sort((a, b) => a.col - b.col);
        for (let i = 0; i < topWing.length - 1; i++) pts.push([topWing[i], topWing[i + 1]]);
        for (let i = 0; i < botWing.length - 1; i++) pts.push([botWing[i], botWing[i + 1]]);
      }

      if (pts.length === 0) return;

      ctx.save();
      ctx.strokeStyle = form.color;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.2 * Math.sin(this.clock * 4);
      ctx.setLineDash([8, 5]);
      for (const [a, b] of pts) {
        const pa = this.unitToScreen(a);
        const pb = this.unitToScreen(b);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    /**
     * 6ロール別の華麗な2Dペイント・キャラクターと立体影・HP/ATB/状態異常HUDを描画
     */
    _drawUnit(ctx, unit, engine) {
      const base = this.unitToScreen(unit);
      const role = D.ROLES[unit.roleId];
      const mon = unit.monsterId && D.MONSTERS ? D.MONSTERS[unit.monsterId] : null;
      const elem = D.ELEMENTS[unit.elem];
      const isAlly = unit.team === 'ally';

      // ロール／モンスターごとの身長バランス（大型モンスターは迫力あるサイズで表示）
      const roleHeights = {
        paladin: 222,
        knight:  196,
        blader:  214,
        priest:  218,
        archer:  214,
        wizard:  226
      };
      const charH = mon ? (mon.heightPx || 214) : (roleHeights[unit.roleId] || 214);

      // 待機時の生き生きした呼吸リズム ＋ 攻撃時の踏み込み ＋ 被弾ノックバック
      const breathPhase = this.clock * 3.4 + unit.col * 1.2 + unit.row * 1.9;
      const breathScaleY = 1 + Math.sin(breathPhase) * 0.022;
      const breathScaleX = 1 - Math.sin(breathPhase) * 0.012;
      const lunge = unit.animAttack > 0 ? Math.sin(unit.animAttack * Math.PI) * 30 : 0;
      const knockback = unit.animHit > 0 ? Math.sin(unit.animHit * Math.PI) * -10 : 0;
      // 攻撃の踏み込み方向（自軍は右下→左上へ、敵軍は左上→右下へ）
      const dirX = isAlly ? -1 : 1;
      const dirY = isAlly ? -0.34 : 0.34;
      const footX = base.x + (lunge + knockback) * dirX;
      const footY = base.y + (lunge + knockback) * dirY + 10;

      ctx.save();

      // 1. 立体感を支える2重の接地シャドウ（濃い内影＋柔らかい外影・モンスターの体格に合わせて最適化）
      const footScale = mon ? (mon.shadowScale || 1.0) : 1.0;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(footX, footY, 64 * footScale, 22 * footScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.60)';
      ctx.beginPath();
      ctx.ellipse(footX, footY, 48 * footScale, 15 * footScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. 陣営＆属性リング（自軍：鮮やか属性リング、敵軍：深紅の外周＋属性リングで一目判別）
      if (!isAlly) {
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.88)';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.ellipse(base.x, base.y + 10, 66 * footScale, 23 * footScale, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = elem.color;
      ctx.lineWidth = 3.4;
      ctx.globalAlpha = 0.90;
      ctx.beginPath();
      ctx.ellipse(base.x, base.y + 10, 56 * footScale, 19 * footScale, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // 挑発中は赤いパルスオーラ強調
      if (unit.buffs.taunt > 0) {
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.ellipse(base.x, base.y + 10, 74 * footScale, 27 * footScale, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3. 華麗な2Dペイント・透過スプライト描画（足元を支点に呼吸・攻撃・被弾を表現）
      const spriteImg =
        mon && this.monsterImages[mon.id]
          ? this.monsterImages[mon.id]
          : this.charImages[unit.roleId];
      ctx.save();
      ctx.translate(footX, footY);
      // キャラの向き（自軍は左向き・敵モンスターは全20体右向き高精細PNGをそのまま描画）
      const facing = isAlly ? -1 : mon ? (mon.faceFlip || 1) : 1;
      const atkZoom = unit.animAttack > 0 ? 1 + Math.sin(unit.animAttack * Math.PI) * 0.08 : 1;
      ctx.scale(facing * breathScaleX * atkZoom, breathScaleY * atkZoom);

      if (spriteImg && spriteImg.complete && spriteImg.naturalWidth > 0) {
        const aspect = spriteImg.naturalWidth / spriteImg.naturalHeight;
        const drawH = charH;
        const drawW = drawH * aspect;

        // 拡大・縮小してもぼやけない高品質補間＋立体的な縁取りドロップシャドウ
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        if (unit.animHit > 0.25) {
          ctx.filter = 'brightness(2.3) saturate(0.4)';
        } else if (!isAlly) {
          ctx.filter = mon
            ? 'contrast(1.05) saturate(1.04) drop-shadow(0px 6px 6px rgba(18, 6, 24, 0.78))'
            : 'brightness(0.90) contrast(1.08) drop-shadow(0px 4px 5px rgba(80, 10, 28, 0.72))';
        } else {
          ctx.filter = 'drop-shadow(0px 4px 5px rgba(5, 12, 30, 0.68))';
        }

        ctx.drawImage(spriteImg, -drawW / 2, -drawH, drawW, drawH);
        ctx.filter = 'none';
      } else {
        // 画像読み込み前の簡易フォールバック
        ctx.fillStyle = role.bodyColor;
        ctx.fillRect(-20, -90, 40, 86);
      }
      ctx.restore();

      // 4. ユニット上部のアイコン表示（枠なし・アイコンのみ）＆細い体力ゲージ・WTバー
      const isLarge = unit.tileSpan === 2;
      const barW = isLarge ? 112 : 78;
      const barX = base.x - barW / 2;
      const barY = Math.max(40, base.y - charH - 8);

      // 属性アイコン ＋ 職業アイコンのみ（背景ボックスなしのすっきり表示＋視認用シャドウ）
      const iconY = Math.max(26, barY - 6);
      ctx.save();
      ctx.font = `700 ${isLarge ? 28 : 24}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${elem.icon}${role.jobIcon || ''}`, base.x, iconY);
      ctx.restore();

      // 体力（HP）ゲージ（シャープな細身デザイン・陣営カラー極細枠）
      const hpH = isLarge ? 7 : 6;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.fillRect(barX, barY, barW, hpH);
      const hpRatio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
      ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#eab308' : '#ef4444';
      ctx.fillRect(barX + 1, barY + 1, (barW - 2) * hpRatio, hpH - 2);
      ctx.strokeStyle = isAlly ? 'rgba(56, 189, 248, 0.65)' : isLarge ? 'rgba(251, 146, 60, 0.92)' : 'rgba(251, 113, 133, 0.78)';
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, barY, barW, hpH);

      // バリア（シールド）がある場合はシアン色の極細重ね線
      if (unit.shield > 0) {
        const shieldRatio = Math.min(1, unit.shield / 120);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(barX + 1, barY + 1, (barW - 2) * shieldRatio, 2);
      }

      // WT（ATB行動）バー（さらに細いシャープなゲージ／敵の射程外待機中は落ち着いたグレー表示）
      const canActNow = engine.canUnitAct ? engine.canUnitAct(unit) : true;
      const wtY = barY + hpH + 1.5;
      const wtH = isLarge ? 4 : 3.5;
      ctx.fillStyle = canActNow ? 'rgba(2, 6, 23, 0.92)' : 'rgba(15, 23, 42, 0.68)';
      ctx.fillRect(barX, wtY, barW, wtH);
      const atbRatio = canActNow ? Math.max(0, Math.min(1, unit.atb / 100)) : 0;
      ctx.fillStyle = unit.stunTimer > 0 ? '#94a3b8' : '#facc15';
      ctx.fillRect(barX + 0.75, wtY + 0.75, (barW - 1.5) * atbRatio, wtH - 1.5);
      if (!canActNow) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(barX, wtY, barW, wtH);
      }

      // 状態異常アイコン一覧を右上に並べる
      const statusKeys = Object.keys(unit.statuses);
      if (statusKeys.length > 0) {
        ctx.font = '22px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
        statusKeys.slice(0, 3).forEach((sid, idx) => {
          const info = D.AILMENTS[sid];
          if (info) {
            ctx.fillText(info.icon, barX + barW + 16 + idx * 24, barY + 8);
          }
        });
      }

      // バフアイコン（剣/盾/羽）を左上に表示
      let buffIcons = '';
      if (unit.buffs.atkUp > 0) buffIcons += '⚔';
      if (unit.buffs.defUp > 0) buffIcons += '🛡';
      if (unit.buffs.spdUp > 0 || unit.buffs.evadeUp > 0) buffIcons += '💨';
      if (buffIcons) {
        ctx.font = '20px sans-serif';
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(buffIcons, barX - 20, barY + 8);
      }

      // 選択中のキャラには頭上にわかりやすくマーカーを表示（大型4マスはどのマス選択時でも強調）
      const isUnitSelected = Boolean(
        this.selectedTile &&
          this.selectedTile.team === unit.team &&
          (engine.getUnitTiles
            ? engine.getUnitTiles(unit).some(
                (t) => t.col === this.selectedTile.col && t.row === this.selectedTile.row
              )
            : this.selectedTile.col === unit.col && this.selectedTile.row === unit.row)
      );
      if (isUnitSelected) {
        const bounce = Math.sin(this.clock * 7) * 4;
        const tagY = Math.max(30, iconY - 26 + bounce);
        const isMove = this.moveMode && engine.phase === 'prep' && unit.team === 'ally';
        const tagText = isMove ? '🔀 移動先' : '▼ 選択中';
        ctx.font = '900 22px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
        const tw = ctx.measureText(tagText).width + 24;
        ctx.fillStyle = isMove ? 'rgba(2, 132, 199, 0.96)' : 'rgba(202, 138, 4, 0.96)';
        ctx.fillRect(base.x - tw / 2, tagY - 24, tw, 30);
        ctx.strokeStyle = isMove ? '#bae6fd' : '#fef9c3';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(base.x - tw / 2, tagY - 24, tw, 30);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(tagText, base.x, tagY - 1);
      }

      ctx.restore();
    }

    _darkenForEnemy(hex) {
      // 敵ユニットは少し重厚な赤紫寄りにトーンダウンして敵味方を即判別できるようにする
      const map = {
        '#f5d061': '#b45309',
        '#6366f1': '#4c1d95',
        '#60a5fa': '#334155',
        '#34d399': '#0f766e',
        '#fb7185': '#be123c',
        '#a3e635': '#3f6212'
      };
      return map[hex] || '#991b1b';
    }

    /**
     * 全エフェクト描画（斬撃・打撃・貫通・射撃・6属性魔法・回復・バフ・バリア・ガード・クリティカル・コンボ）
     */
    _drawEffects(ctx) {
      for (const ef of this.effects) {
        if (ef.t < 0) continue; // 遅延開始エフェクト
        const p = Math.min(1, ef.t / ef.dur);
        const easeOut = 1 - Math.pow(1 - p, 3);
        ctx.save();

        if (ef.kind === 'slash') {
          // 斬撃：二層の鋭い発光三日月ブレード＋十字閃光（急所狙いはX字クロス斬撃）
          const drawSingleBlade = (flipSign) => {
            ctx.save();
            ctx.translate(ef.x, ef.y);
            ctx.scale(flipSign, 1);
            ctx.globalCompositeOperation = 'lighter';
            const r = 30 + easeOut * 24;
            const startAng = -Math.PI * 0.85 + p * 0.25;
            const endAng = Math.PI * 0.22 + p * 0.15;

            // 外側の属性色オーラ弧
            ctx.strokeStyle = ef.color;
            ctx.lineCap = 'round';
            ctx.lineWidth = 14 * (1 - p);
            ctx.globalAlpha = 0.72 * (1 - p);
            ctx.beginPath();
            ctx.arc(0, 0, r, startAng, endAng);
            ctx.stroke();

            // 中心の鋭い白い刃芯
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 5.5 * (1 - p);
            ctx.globalAlpha = 0.95 * (1 - p);
            ctx.beginPath();
            ctx.arc(0, 0, r + 2, startAng + 0.1, endAng);
            ctx.stroke();

            // 斜めの切断閃光ライン
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3.5 * (1 - p);
            ctx.globalAlpha = (1 - p) * 0.9;
            ctx.beginPath();
            ctx.moveTo(-34 * (0.4 + easeOut * 0.7), -26 * (0.4 + easeOut * 0.7));
            ctx.lineTo(36 * (0.4 + easeOut * 0.7), 28 * (0.4 + easeOut * 0.7));
            ctx.stroke();
            ctx.restore();
          };

          drawSingleBlade(ef.flip ? -1 : 1);
          if (ef.cross) {
            drawSingleBlade(ef.flip ? 1 : -1);
          }

          // 中心のクロス星形閃光
          if (p < 0.65) {
            const sp = 1 - p / 0.65;
            this._drawStarFlash(ctx, ef.x, ef.y, 26 * sp, 6 * sp, '#ffffff', ef.color, sp);
          }
        } else if (ef.kind === 'bluntImpact') {
          // 打撃：重厚な二重衝撃波＋星形インパクト＋放射状の集中線
          ctx.translate(ef.x, ef.y);
          ctx.globalCompositeOperation = 'lighter';

          // 中心の強烈な打撃フラッシュ
          if (p < 0.45) {
            const fp = 1 - p / 0.45;
            const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 44 * (1 - fp * 0.4));
            g.addColorStop(0, `rgba(255,255,255,${0.95 * fp})`);
            g.addColorStop(0.45, ef.color);
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.globalAlpha = fp;
            ctx.beginPath();
            ctx.arc(0, 0, 46, 0, Math.PI * 2);
            ctx.fill();
          }

          // 放射状の8方向ギザギザ集中スパイク（打撃の重い手応え）
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3.2 * (1 - p);
          ctx.globalAlpha = 0.9 * (1 - p);
          for (let i = 0; i < 8; i++) {
            const ang = (Math.PI * 2 * i) / 8 + 0.25;
            const r1 = 10 + easeOut * 16;
            const r2 = 24 + easeOut * 38;
            ctx.beginPath();
            ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
            ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
            ctx.stroke();
          }

          // 広がる二重衝撃輪（立体楕円＋真円）
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 6 * (1 - p);
          ctx.globalAlpha = 0.85 * (1 - p);
          ctx.beginPath();
          ctx.arc(0, 0, 14 + easeOut * 44, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3 * (1 - p);
          ctx.globalAlpha = 0.75 * (1 - p);
          ctx.beginPath();
          ctx.ellipse(0, 34, 16 + easeOut * 46, (16 + easeOut * 46) * 0.44, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (ef.kind === 'pierceThrust') {
          // 貫通突撃（ホーリーランス）：光の槍が貫く鋭い直線スラスト＋貫通輪
          const ang = Math.atan2(ef.to.y - ef.from.y, ef.to.x - ef.from.x);
          const dist = Math.hypot(ef.to.x - ef.from.x, ef.to.y - ef.from.y);
          const tip = Math.min(1, p * 2.1);
          const tx = ef.from.x + (ef.to.x - ef.from.x) * tip;
          const ty = ef.from.y + (ef.to.y - ef.from.y) * tip;

          ctx.globalCompositeOperation = 'lighter';
          // 槍の軌跡ビーム
          ctx.strokeStyle = ef.color;
          ctx.lineCap = 'round';
          ctx.lineWidth = 10 * (1 - p);
          ctx.globalAlpha = 0.8 * (1 - p);
          ctx.beginPath();
          ctx.moveTo(ef.from.x + Math.cos(ang) * dist * 0.25, ef.from.y + Math.sin(ang) * dist * 0.25);
          ctx.lineTo(tx, ty);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 4 * (1 - p);
          ctx.globalAlpha = 0.95 * (1 - p);
          ctx.beginPath();
          ctx.moveTo(ef.from.x + Math.cos(ang) * dist * 0.35, ef.from.y + Math.sin(ang) * dist * 0.35);
          ctx.lineTo(tx, ty);
          ctx.stroke();

          // 対象を貫通した衝撃の楕円リング
          ctx.save();
          ctx.translate(ef.to.x, ef.to.y);
          ctx.rotate(ang);
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 4 * (1 - p);
          ctx.globalAlpha = 0.9 * (1 - p);
          ctx.beginPath();
          ctx.ellipse(0, 0, 8 + easeOut * 14, 18 + easeOut * 28, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (ef.kind === 'projectile') {
          // 射撃（弓矢／投擲短剣）：放物線飛翔＋輝くトレイル
          const arcH = ef.variant === 'dagger' ? 18 : 34;
          const x = ef.from.x + (ef.to.x - ef.from.x) * p;
          const y = ef.from.y + (ef.to.y - ef.from.y) * p - Math.sin(p * Math.PI) * arcH;
          const prevP = Math.max(0, p - 0.14);
          const px = ef.from.x + (ef.to.x - ef.from.x) * prevP;
          const py = ef.from.y + (ef.to.y - ef.from.y) * prevP - Math.sin(prevP * Math.PI) * arcH;
          const ang = Math.atan2(y - py, x - px);

          ctx.globalCompositeOperation = 'lighter';
          // 発光トレイル尾
          const trail = ctx.createLinearGradient(px, py, x, y);
          trail.addColorStop(0, 'rgba(255,255,255,0)');
          trail.addColorStop(1, ef.color);
          ctx.strokeStyle = trail;
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(x, y);
          ctx.stroke();

          ctx.translate(x, y);
          if (ef.variant === 'dagger') {
            // 回転する投擲短剣（影縫い）
            ctx.rotate(p * Math.PI * 5);
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(14, 0);
            ctx.lineTo(-4, 5);
            ctx.lineTo(-10, 0);
            ctx.lineTo(-4, -5);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = ef.color;
            ctx.lineWidth = 2;
            ctx.stroke();
          } else {
            // 光矢本体（鏃＋矢軸＋羽根）
            ctx.rotate(ang);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.moveTo(-22, 0);
            ctx.lineTo(10, 0);
            ctx.stroke();
            // 鋭い光の鏃
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(14, 0);
            ctx.lineTo(4, -5);
            ctx.lineTo(7, 0);
            ctx.lineTo(4, 5);
            ctx.closePath();
            ctx.fill();
            // 矢羽根
            ctx.strokeStyle = ef.color;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(-16, 0);
            ctx.lineTo(-24, -6);
            ctx.moveTo(-16, 0);
            ctx.lineTo(-24, 6);
            ctx.stroke();
          }
        } else if (ef.kind === 'pierceBeam') {
          // 貫通光矢（ピアシングアロー）：横列を貫く一直線の光矢レーザー
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = ef.color;
          ctx.lineCap = 'round';
          ctx.lineWidth = 14 * (1 - p);
          ctx.globalAlpha = 0.78 * (1 - p);
          ctx.beginPath();
          ctx.moveTo(ef.from.x, ef.from.y);
          ctx.lineTo(ef.to.x, ef.to.y);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 5 * (1 - p);
          ctx.globalAlpha = 0.95 * (1 - p);
          ctx.beginPath();
          ctx.moveTo(ef.from.x, ef.from.y);
          ctx.lineTo(ef.to.x, ef.to.y);
          ctx.stroke();
        } else if (ef.kind === 'shotHit') {
          // 射撃着弾バースト：鋭い十字閃光＋衝撃リング
          ctx.globalCompositeOperation = 'lighter';
          const sp = 1 - p;
          this._drawStarFlash(ctx, ef.x, ef.y, 28 * (0.4 + easeOut * 0.8), 6 * sp, '#ffffff', ef.color, sp);
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 4 * sp;
          ctx.globalAlpha = sp * 0.9;
          ctx.beginPath();
          ctx.arc(ef.x, ef.y, 8 + easeOut * 32, 0, Math.PI * 2);
          ctx.stroke();
        } else if (ef.kind === 'magicBurst') {
          // 6属性別の本格魔法エフェクト（共通の回転魔法陣＋属性専用メイン演出）
          this._drawMagicEffect(ctx, ef, p, easeOut);
        } else if (ef.kind === 'healColumn') {
          // 味方への回復エフェクト：足元の二重聖魔法陣＋立ち昇るエメラルド光柱＋上昇リング
          ctx.globalCompositeOperation = 'lighter';
          const fade = Math.sin(p * Math.PI);

          // 足元の二重回復魔法陣
          const rBase = 24 + easeOut * 28;
          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 3 * (1 - p * 0.6);
          ctx.globalAlpha = 0.85 * fade;
          ctx.beginPath();
          ctx.ellipse(ef.x, ef.y + 4, rBase, rBase * 0.46, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.75 * fade;
          ctx.beginPath();
          ctx.ellipse(ef.x, ef.y + 4, rBase * 0.68, rBase * 0.30, 0, 0, Math.PI * 2);
          ctx.stroke();

          // 柔らかく立ち昇る光の癒やし柱
          const colH = 115;
          const colW = 36 * (0.7 + 0.3 * fade);
          const grad = ctx.createLinearGradient(ef.x, ef.y - colH, ef.x, ef.y + 8);
          grad.addColorStop(0, 'rgba(134, 239, 172, 0)');
          grad.addColorStop(0.55, 'rgba(74, 222, 128, 0.48)');
          grad.addColorStop(1, 'rgba(254, 249, 195, 0.75)');
          ctx.fillStyle = grad;
          ctx.globalAlpha = fade * 0.82;
          ctx.fillRect(ef.x - colW / 2, ef.y - colH, colW, colH + 8);

          // 足元から頭上へ昇っていく2本の光の輪
          for (let i = 0; i < 2; i++) {
            const rp = (p + i * 0.32) % 1;
            const ry = ef.y - rp * 98;
            ctx.strokeStyle = i === 0 ? '#86efac' : '#fef08a';
            ctx.lineWidth = 3.2 * (1 - rp);
            ctx.globalAlpha = (1 - rp) * 0.9;
            ctx.beginPath();
            ctx.ellipse(ef.x, ry, 28 - rp * 6, (28 - rp * 6) * 0.42, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if (ef.kind === 'buffAura') {
          // バフ付与：足元から上昇する強化オーラリング
          ctx.globalCompositeOperation = 'lighter';
          const fade = Math.sin(p * Math.PI);
          for (let i = 0; i < 2; i++) {
            const rp = Math.min(1, p * 1.2 - i * 0.18);
            if (rp <= 0) continue;
            ctx.strokeStyle = ef.color;
            ctx.lineWidth = 3.5 * (1 - rp);
            ctx.globalAlpha = (1 - rp) * 0.92;
            ctx.beginPath();
            ctx.ellipse(ef.x, ef.y - rp * 82, 32, 14, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          // 中央の淡いオーラ光
          const g = ctx.createRadialGradient(ef.x, ef.y - 36, 4, ef.x, ef.y - 36, 44);
          g.addColorStop(0, ef.color);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.globalAlpha = fade * 0.38;
          ctx.beginPath();
          ctx.arc(ef.x, ef.y - 36, 44, 0, Math.PI * 2);
          ctx.fill();
        } else if (ef.kind === 'barrierDome') {
          // バリア付与：六角形の輝く魔法盾ドーム
          ctx.translate(ef.x, ef.y);
          ctx.globalCompositeOperation = 'lighter';
          const fade = Math.sin(p * Math.PI);
          const rad = 36 + easeOut * 12;

          ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 3;
          ctx.globalAlpha = fade * 0.95;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i - Math.PI / 2;
            const hx = Math.cos(a) * rad;
            const hy = Math.sin(a) * rad * 1.08;
            if (i === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // 内側の光リング
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.globalAlpha = fade * 0.7;
          ctx.beginPath();
          ctx.arc(0, 0, rad * 0.72, 0, Math.PI * 2);
          ctx.stroke();
        } else if (ef.kind === 'shieldGuard') {
          // かばう／ガード：前面に展開する光の紋章シールド＋衝撃輪
          ctx.translate(ef.x, ef.y);
          ctx.globalCompositeOperation = 'lighter';
          const fade = 1 - p;
          const sc = 0.75 + easeOut * 0.35;
          ctx.scale(sc, sc);

          // 紋章シールドのシルエット
          ctx.fillStyle = 'rgba(96, 165, 250, 0.38)';
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 3.2;
          ctx.globalAlpha = fade;
          ctx.beginPath();
          ctx.moveTo(0, -28);
          ctx.lineTo(22, -18);
          ctx.lineTo(19, 8);
          ctx.quadraticCurveTo(0, 28, 0, 30);
          ctx.quadraticCurveTo(0, 28, -19, 8);
          ctx.lineTo(-22, -18);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // シールド中央の十字紋章
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(0, -18);
          ctx.lineTo(0, 18);
          ctx.moveTo(-12, -4);
          ctx.lineTo(12, -4);
          ctx.stroke();

          // 弾き返す波紋
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 4 * fade;
          ctx.beginPath();
          ctx.arc(0, 0, 18 + easeOut * 34, 0, Math.PI * 2);
          ctx.stroke();
        } else if (ef.kind === 'critFlash') {
          // クリティカル命中：強烈な8方向スターバースト＋リング
          ctx.globalCompositeOperation = 'lighter';
          const sp = 1 - p;
          this._drawStarFlash(ctx, ef.x, ef.y, 48 * (0.45 + easeOut * 0.75), 11 * sp, '#ffffff', ef.color, sp, 8);
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 5 * sp;
          ctx.globalAlpha = sp * 0.9;
          ctx.beginPath();
          ctx.arc(ef.x, ef.y, 12 + easeOut * 46, 0, Math.PI * 2);
          ctx.stroke();
        } else if (ef.kind === 'hitFlash') {
          // 通常被弾の瞬間フラッシュ（攻撃が当たった手応えを強調）
          ctx.globalCompositeOperation = 'lighter';
          const sp = 1 - p;
          const r = 14 + easeOut * 16;
          const g = ctx.createRadialGradient(ef.x, ef.y, 1, ef.x, ef.y, r);
          g.addColorStop(0, `rgba(255,255,255,${0.9 * sp})`);
          g.addColorStop(0.5, ef.color);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.globalAlpha = sp * 0.85;
          ctx.beginPath();
          ctx.arc(ef.x, ef.y, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (ef.kind === 'drainOrb') {
          // HP吸収オーブ（ホーリーメイス）：敵から術者へ弧を描いて飛ぶ緑の光玉
          const x = ef.from.x + (ef.to.x - ef.from.x) * p;
          const y = ef.from.y + (ef.to.y - ef.from.y) * p - Math.sin(p * Math.PI) * 44;
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(x, y, 2, x, y, 16);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.45, ef.color);
          g.addColorStop(1, 'rgba(74, 222, 128, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, 16, 0, Math.PI * 2);
          ctx.fill();
        } else if (ef.kind === 'comboBurst') {
          // 属性連携コンボ：多重衝撃波＋特大スター閃光
          ctx.globalCompositeOperation = 'lighter';
          const sp = 1 - p;
          this._drawStarFlash(ctx, ef.x, ef.y, 64 * (0.4 + easeOut * 0.8), 14 * sp, '#ffffff', ef.color, sp, 8);
          for (let i = 0; i < 2; i++) {
            const rr = 16 + easeOut * (72 + i * 32);
            ctx.strokeStyle = i === 0 ? '#ffffff' : ef.color;
            ctx.lineWidth = (5 - i) * sp;
            ctx.globalAlpha = sp * 0.85;
            ctx.beginPath();
            ctx.ellipse(ef.x, ef.y + 24, rr, rr * 0.5, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if (ef.kind === 'tarotOverlay') {
          this._drawTarotOverlay(ctx, ef, p, easeOut);
        } else if (ef.kind === 'tarotSun') {
          this._drawTarotSun(ctx, ef, p, easeOut);
        } else if (ef.kind === 'tarotEmpress') {
          this._drawTarotEmpress(ctx, ef, p, easeOut);
        } else if (ef.kind === 'tarotChariot') {
          this._drawTarotChariot(ctx, ef, p, easeOut);
        } else if (ef.kind === 'tarotTower') {
          this._drawTarotTower(ctx, ef, p, easeOut);
        } else if (ef.kind === 'ring') {
          const r = 12 + easeOut * ef.maxR;
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 4 * (1 - p);
          ctx.globalAlpha = 1 - p;
          ctx.beginPath();
          ctx.ellipse(ef.x, ef.y, r, r * 0.55, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    /**
     * タロット共通：ドラマチックな暗転幕＋戦場規模の巨大回転大魔法陣
     */
    _drawTarotOverlay(ctx, ef, p, easeOut) {
      const fade = Math.sin(Math.min(1, p) * Math.PI);

      // 1. 周辺暗転ビネット（光のエフェクトを一気に映えさせる）
      ctx.save();
      const vig = ctx.createRadialGradient(ef.x, ef.y - 30, 90, ef.x, ef.y - 30, 740);
      vig.addColorStop(0, 'rgba(4, 8, 22, 0.05)');
      vig.addColorStop(1, `rgba(2, 5, 16, ${0.46 * fade})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      ctx.restore();

      // 2. 戦場全体を覆う巨大な二重回転アルカナ魔法陣
      ctx.save();
      ctx.translate(ef.x, ef.y + 12);
      ctx.scale(1, 0.48);
      ctx.globalCompositeOperation = 'lighter';
      const maxR = 170 + easeOut * 110;

      // 外周リング（時計回り）
      ctx.save();
      ctx.rotate(p * Math.PI * 0.9);
      ctx.strokeStyle = ef.color;
      ctx.lineWidth = 4.5 * (1 - p * 0.4);
      ctx.globalAlpha = 0.85 * fade;
      ctx.beginPath();
      ctx.arc(0, 0, maxR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, maxR * 0.86, 0, Math.PI * 2);
      ctx.stroke();

      // 12方向の星形ルーン紋様
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (Math.PI * 2 * i) / 12;
        const r1 = maxR * 0.86;
        const r2 = maxR;
        ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      }
      ctx.stroke();
      ctx.restore();

      // 内周の六芒星（反時計回り）
      ctx.save();
      ctx.rotate(-p * Math.PI * 1.2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.8;
      ctx.globalAlpha = 0.72 * fade;
      for (let tri = 0; tri < 2; tri++) {
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = (Math.PI * 2 * i) / 3 + (tri * Math.PI) / 3;
          const x = Math.cos(a) * maxR * 0.74;
          const y = Math.sin(a) * maxR * 0.74;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
    }

    /**
     * ☀️ THE SUN（太陽の審判）：上空の巨大太陽＋5本の極太聖光柱＋黄金衝撃波
     */
    _drawTarotSun(ctx, ef, p, easeOut) {
      const fade = 1 - p;
      const pulse = Math.sin(p * Math.PI);
      const sunX = ef.x;
      const sunY = 92;
      ctx.globalCompositeOperation = 'lighter';

      // 1. 敵陣全体へ降り注ぐ5本の極太ゴッドレイ（審判の光柱）
      const rays = [-150, -75, 0, 75, 150];
      rays.forEach((dx, idx) => {
        const localP = Math.max(0, Math.min(1, (p - idx * 0.04) * 1.25));
        if (localP <= 0) return;
        const lf = Math.sin(localP * Math.PI);
        const bw = (idx === 2 ? 78 : 48) * (0.65 + lf * 0.5);
        const grad = ctx.createLinearGradient(sunX + dx * 0.35, sunY, ef.x + dx, ef.y + 30);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
        grad.addColorStop(0.55, 'rgba(253, 224, 71, 0.65)');
        grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = grad;
        ctx.globalAlpha = lf * 0.85;
        ctx.beginPath();
        ctx.moveTo(sunX + dx * 0.35 - bw * 0.35, sunY);
        ctx.lineTo(sunX + dx * 0.35 + bw * 0.35, sunY);
        ctx.lineTo(ef.x + dx + bw * 0.85, ef.y + 30);
        ctx.lineTo(ef.x + dx - bw * 0.85, ef.y + 30);
        ctx.closePath();
        ctx.fill();
      });

      // 2. 上空に顕現する灼熱の太陽オーブ＆回転コロナ光条
      const sunR = 54 + pulse * 36;
      const sg = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, sunR * 2.2);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.32, 'rgba(254, 240, 138, 0.95)');
      sg.addColorStop(0.65, 'rgba(250, 204, 21, 0.45)');
      sg.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = sg;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR * 2.2, 0, Math.PI * 2);
      ctx.fill();

      // 12方向コロナ光条
      ctx.save();
      ctx.translate(sunX, sunY);
      ctx.rotate(p * 1.4);
      this._drawStarFlash(ctx, 0, 0, sunR * 1.9, sunR * 0.42, '#ffffff', '#fde047', pulse * 0.9, 12);
      ctx.restore();

      // 3. 敵陣中央の特大黄金衝撃輪＆十字閃光
      for (let i = 0; i < 2; i++) {
        const rr = 30 + easeOut * (175 + i * 75);
        ctx.strokeStyle = i === 0 ? '#ffffff' : '#fde047';
        ctx.lineWidth = (7 - i * 2) * fade;
        ctx.globalAlpha = fade * 0.9;
        ctx.beginPath();
        ctx.ellipse(ef.x, ef.y + 10, rr, rr * 0.46, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      this._drawStarFlash(ctx, ef.x, ef.y - 35, 115 * pulse, 20 * pulse, '#ffffff', '#fde047', pulse, 4);
    }

    /**
     * 🌿 THE EMPRESS（女帝の慈愛）：癒やしのオーロラ光帯＋3重上昇リング＋生命の大光柱
     */
    _drawTarotEmpress(ctx, ef, p, easeOut) {
      const pulse = Math.sin(p * Math.PI);
      ctx.globalCompositeOperation = 'lighter';

      // 1. 味方陣地全体を優しく包む5本のエメラルド＆ゴールド光カーテン
      const cols = [-145, -72, 0, 72, 145];
      cols.forEach((dx, idx) => {
        const wave = Math.sin(p * 7 + idx * 1.2) * 14;
        const w = idx === 2 ? 76 : 52;
        const grad = ctx.createLinearGradient(ef.x + dx, ef.y - 260, ef.x + dx, ef.y + 42);
        grad.addColorStop(0, 'rgba(52, 211, 153, 0)');
        grad.addColorStop(0.45, idx % 2 === 0 ? 'rgba(52, 211, 153, 0.45)' : 'rgba(254, 240, 138, 0.36)');
        grad.addColorStop(1, 'rgba(167, 243, 208, 0.72)');
        ctx.fillStyle = grad;
        ctx.globalAlpha = pulse * 0.82;
        ctx.fillRect(ef.x + dx + wave - w / 2, ef.y - 260, w, 302);
      });

      // 2. 地面から空へ舞い上がる3重の巨大な光の輪
      for (let i = 0; i < 3; i++) {
        const rp = (p * 1.35 + i * 0.28) % 1;
        const ry = ef.y + 24 - rp * 210;
        const rw = 165 - rp * 35;
        ctx.strokeStyle = i === 1 ? '#fef08a' : '#6ee7b7';
        ctx.lineWidth = 5 * (1 - rp);
        ctx.globalAlpha = (1 - rp) * pulse * 1.1;
        ctx.beginPath();
        ctx.ellipse(ef.x, ry, rw, rw * 0.44, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3. 中央の柔らかな聖光クロス輝き
      const glow = ctx.createRadialGradient(ef.x, ef.y - 45, 10, ef.x, ef.y - 45, 170);
      glow.addColorStop(0, 'rgba(255, 255, 255, 0.75)');
      glow.addColorStop(0.45, 'rgba(52, 211, 153, 0.36)');
      glow.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = glow;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(ef.x, ef.y - 45, 170, 0, Math.PI * 2);
      ctx.fill();
    }

    /**
     * 🔥 THE CHARIOT（戦車の進撃）：戦場を横断する紅蓮の炎突撃波＋連続業火柱＋味方鼓舞波
     */
    _drawTarotChariot(ctx, ef, p, easeOut) {
      const fade = 1 - p;
      const chargeP = Math.min(1, p * 1.65);
      const cx = ef.from.x + (ef.to.x - ef.from.x) * chargeP;
      const cy = ef.from.y + (ef.to.y - ef.from.y) * chargeP - 38;
      const dir = ef.to.x >= ef.from.x ? 1 : -1;
      ctx.globalCompositeOperation = 'lighter';

      // 1. 戦場を焼き払う紅蓮の炎の突撃軌跡
      const trailGrad = ctx.createLinearGradient(ef.from.x, cy, cx, cy);
      trailGrad.addColorStop(0, 'rgba(251, 146, 60, 0)');
      trailGrad.addColorStop(0.6, 'rgba(249, 115, 22, 0.65)');
      trailGrad.addColorStop(1, 'rgba(254, 240, 138, 0.92)');
      ctx.fillStyle = trailGrad;
      ctx.globalAlpha = fade * 0.85;
      const h = 110 * (0.6 + 0.4 * fade);
      ctx.fillRect(Math.min(ef.from.x, cx), cy - h / 2, Math.abs(cx - ef.from.x), h);

      // 2. 先端の巨大な三日月フレイムチャージウェーブ
      if (chargeP < 1.0) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(dir, 1);
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 24 * (1 - chargeP * 0.35);
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(-20, 0, 76, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 10 * (1 - chargeP * 0.35);
        ctx.beginPath();
        ctx.arc(-14, 0, 78, -Math.PI * 0.4, Math.PI * 0.4);
        ctx.stroke();
        ctx.restore();
      }

      // 3. 敵陣に連続で噴き上がる3本の特大業火柱
      const pillars = [
        { dx: -75, dy: -20, delay: 0.16, h: 175 },
        { dx: 0,   dy: 10,  delay: 0.24, h: 215 },
        { dx: 75,  dy: -15, delay: 0.32, h: 165 }
      ];
      pillars.forEach((pl) => {
        const lp = Math.max(0, Math.min(1, (p - pl.delay) * 1.55));
        if (lp <= 0) return;
        const lf = Math.sin(lp * Math.PI);
        const px = ef.to.x + pl.dx;
        const py = ef.to.y + pl.dy;
        const ph = pl.h * Math.min(1, lp * 2.2);
        const pw = 66 * (0.7 + lf * 0.4);
        const fg = ctx.createLinearGradient(px, py - ph, px, py + 24);
        fg.addColorStop(0, 'rgba(255, 80, 30, 0)');
        fg.addColorStop(0.45, 'rgba(249, 115, 22, 0.85)');
        fg.addColorStop(1, 'rgba(254, 249, 195, 0.95)');
        ctx.fillStyle = fg;
        ctx.globalAlpha = lf * 0.92;
        ctx.beginPath();
        ctx.moveTo(px - pw * 0.6, py + 20);
        ctx.quadraticCurveTo(px - pw * 0.35, py - ph * 0.6, px, py - ph);
        ctx.quadraticCurveTo(px + pw * 0.35, py - ph * 0.6, px + pw * 0.6, py + 20);
        ctx.closePath();
        ctx.fill();
      });

      // 4. 味方陣地側にも鼓舞の黄金＆紅蓮オーラリングが立ち昇る
      const allyR = 40 + easeOut * 140;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 5 * fade;
      ctx.globalAlpha = fade * 0.85;
      ctx.beginPath();
      ctx.ellipse(ef.from.x, ef.from.y - easeOut * 55, allyR, allyR * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    /**
     * 🌩️ THE TOWER（崩壊の塔）：暗紫の雷雲渦＋5本の極太連続メガ落雷＋放電衝撃波
     */
    _drawTarotTower(ctx, ef, p, easeOut) {
      const fade = 1 - p;
      const pulse = Math.sin(p * Math.PI);

      // 1. 敵陣上空に広がる暗雲の雷雲渦
      ctx.save();
      const cloudY = 82;
      const cg = ctx.createRadialGradient(ef.x, cloudY, 20, ef.x, cloudY, 260);
      cg.addColorStop(0, `rgba(88, 28, 135, ${0.85 * pulse})`);
      cg.addColorStop(0.55, `rgba(30, 27, 75, ${0.72 * pulse})`);
      cg.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(ef.x, cloudY, 260, 88, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.globalCompositeOperation = 'lighter';

      // 2. 時間差で敵陣全域に直撃する5本の極太メガ落雷ボルト
      const bolts = [
        { dx: -120, dy: -22, delay: 0.02, seed: 11 },
        { dx: 110,  dy: -16, delay: 0.12, seed: 23 },
        { dx: 0,    dy: 10,  delay: 0.20, seed: 37 },
        { dx: -60,  dy: 28,  delay: 0.30, seed: 51 },
        { dx: 68,   dy: 24,  delay: 0.38, seed: 67 }
      ];
      bolts.forEach((b, idx) => {
        const lp = Math.max(0, Math.min(1, (p - b.delay) * 2.1));
        if (lp <= 0 || lp >= 1) return;
        const bf = 1 - lp;
        const tx = ef.x + b.dx;
        const ty = ef.y + b.dy;
        const jitter = Math.floor(p * 24) + b.seed;
        const pts = [
          { x: tx + ((jitter * 17) % 36) - 18, y: 30 },
          { x: tx - ((jitter * 13) % 44) + 22, y: 125 },
          { x: tx + ((jitter * 19) % 48) - 24, y: 225 },
          { x: tx - ((jitter * 11) % 40) + 20, y: 325 },
          { x: tx, y: ty }
        ];

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // 外側の紫電オーラ
        ctx.strokeStyle = idx === 2 ? '#fde047' : '#a78bfa';
        ctx.lineWidth = (idx === 2 ? 22 : 15) * bf;
        ctx.globalAlpha = 0.85 * bf;
        ctx.beginPath();
        pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();

        // 中心の白熱雷芯
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (idx === 2 ? 8 : 5.5) * bf;
        ctx.globalAlpha = bf;
        ctx.stroke();

        // 落雷着弾点の極大放電フラッシュ＆衝撃輪
        this._drawStarFlash(ctx, tx, ty - 12, (idx === 2 ? 85 : 58) * bf, 14 * bf, '#ffffff', '#fde047', bf, 8);
        ctx.strokeStyle = '#c4b5fd';
        ctx.lineWidth = 4.5 * bf;
        ctx.globalAlpha = bf * 0.85;
        ctx.beginPath();
        ctx.ellipse(tx, ty + 8, 22 + lp * 78, (22 + lp * 78) * 0.46, 0, 0, Math.PI * 2);
        ctx.stroke();
      });

      // 3. 敵陣全体を覆う崩壊ショックウェーブ
      const sr = 40 + easeOut * 210;
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 6 * fade;
      ctx.globalAlpha = fade * 0.9;
      ctx.beginPath();
      ctx.ellipse(ef.x, ef.y + 12, sr, sr * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    /**
     * 6属性別の魔法ヒットエフェクトを描画
     */
    _drawMagicEffect(ctx, ef, p, easeOut) {
      const fade = 1 - p;
      const elem = ef.elem || 'light';
      ctx.globalCompositeOperation = 'lighter';

      // 1. 全属性共通：足元に展開する回転ルーン魔法陣
      const ringR = 22 + easeOut * 36;
      ctx.save();
      ctx.translate(ef.x, ef.y + 14);
      ctx.scale(1, 0.48);
      ctx.rotate(p * Math.PI * 1.4);
      ctx.strokeStyle = ef.color;
      ctx.lineWidth = 3.2 * fade;
      ctx.globalAlpha = 0.88 * fade;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      // 内接する星形・三角形の魔法陣模様
      ctx.lineWidth = 2 * fade;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const nx = Math.cos(a) * ringR * 0.88;
        const ny = Math.sin(a) * ringR * 0.88;
        if (i === 0) ctx.moveTo(nx, ny);
        else ctx.lineTo(nx, ny);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // 2. 属性ごとの特徴的なメインヒット表現
      if (elem === 'fire') {
        // 🔥 火：噴き上がる業火柱＋爆炎球
        const h = 115 * Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5);
        const w = 44 * (1 - p * 0.45);
        const grad = ctx.createLinearGradient(ef.x, ef.y - h, ef.x, ef.y + 18);
        grad.addColorStop(0, 'rgba(255, 107, 74, 0)');
        grad.addColorStop(0.45, 'rgba(255, 120, 50, 0.72)');
        grad.addColorStop(1, 'rgba(254, 240, 138, 0.92)');
        ctx.fillStyle = grad;
        ctx.globalAlpha = fade;
        ctx.beginPath();
        ctx.moveTo(ef.x - w * 0.65, ef.y + 14);
        ctx.quadraticCurveTo(ef.x - w * 0.4, ef.y - h * 0.65, ef.x, ef.y - h);
        ctx.quadraticCurveTo(ef.x + w * 0.4, ef.y - h * 0.65, ef.x + w * 0.65, ef.y + 14);
        ctx.closePath();
        ctx.fill();

        // 中心の白熱爆炎コア
        const coreR = 26 + easeOut * 18;
        const cg = ctx.createRadialGradient(ef.x, ef.y - 28, 3, ef.x, ef.y - 28, coreR);
        cg.addColorStop(0, '#ffffff');
        cg.addColorStop(0.45, '#fb923c');
        cg.addColorStop(1, 'rgba(255, 107, 74, 0)');
        ctx.fillStyle = cg;
        ctx.globalAlpha = fade * 0.95;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y - 28, coreR, 0, Math.PI * 2);
        ctx.fill();
      } else if (elem === 'ice') {
        // ❄️ 氷：地面から突き上げる3本のクリスタル氷柱＋冷気霧
        const spikes = [
          { dx: -20, h: 66, tilt: -0.22 },
          { dx: 0,   h: 96, tilt: 0 },
          { dx: 20,  h: 62, tilt: 0.24 }
        ];
        const grow = Math.min(1, p * 2.6);
        for (const sp of spikes) {
          ctx.save();
          ctx.translate(ef.x + sp.dx, ef.y + 12);
          ctx.rotate(sp.tilt);
          const sh = sp.h * grow;
          ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.globalAlpha = fade;
          ctx.beginPath();
          ctx.moveTo(-9, 0);
          ctx.lineTo(0, -sh);
          ctx.lineTo(9, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      } else if (elem === 'lightning') {
        // ⚡ 雷：天から落ちるギザギザ稲妻ボルト＋分岐放電
        const jitter = Math.floor(p * 18);
        const pts = [
          { x: ef.x - 10 + ((jitter * 13) % 21), y: ef.y - 165 },
          { x: ef.x + 14 - ((jitter * 7) % 18),  y: ef.y - 122 },
          { x: ef.x - 16 + ((jitter * 11) % 16), y: ef.y - 84 },
          { x: ef.x + 12 - ((jitter * 9) % 14),  y: ef.y - 46 },
          { x: ef.x, y: ef.y - 10 }
        ];
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // 外側の黄色い雷光
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 10 * fade;
        ctx.globalAlpha = 0.85 * fade;
        ctx.beginPath();
        pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();
        // 中心の白熱電撃芯
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4 * fade;
        ctx.globalAlpha = fade;
        ctx.stroke();
        // 落雷点の閃光
        this._drawStarFlash(ctx, ef.x, ef.y - 18, 36 * fade, 8 * fade, '#ffffff', '#facc15', fade, 6);
      } else if (elem === 'wind') {
        // 🌪️ 風：敵を巻き込む螺旋の斬風トルネードアーク
        for (let i = 0; i < 4; i++) {
          const yOff = ef.y + 8 - i * 24 - p * 22;
          const rw = 24 + i * 7 + easeOut * 16;
          const start = p * 9 + i * 1.4;
          ctx.strokeStyle = i % 2 === 0 ? '#34d399' : '#d1fae5';
          ctx.lineWidth = (4.5 - i * 0.6) * fade;
          ctx.globalAlpha = 0.9 * fade;
          ctx.beginPath();
          ctx.ellipse(ef.x, yOff, rw, rw * 0.36, 0, start, start + Math.PI * 1.35);
          ctx.stroke();
        }
      } else if (elem === 'dark') {
        // 🌑 闇：深淵のダークボイド渦＋立ち昇る紫黒の波動
        ctx.globalCompositeOperation = 'source-over';
        const vr = 22 + easeOut * 34;
        const vg = ctx.createRadialGradient(ef.x, ef.y - 26, 4, ef.x, ef.y - 26, vr);
        vg.addColorStop(0, `rgba(15, 5, 30, ${0.9 * fade})`);
        vg.addColorStop(0.55, `rgba(147, 51, 234, ${0.65 * fade})`);
        vg.addColorStop(1, 'rgba(192, 132, 252, 0)');
        ctx.fillStyle = vg;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y - 26, vr, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 3; i++) {
          const a = p * 6 + (Math.PI * 2 * i) / 3;
          ctx.strokeStyle = '#d8b4fe';
          ctx.lineWidth = 3 * fade;
          ctx.globalAlpha = 0.85 * fade;
          ctx.beginPath();
          ctx.arc(ef.x, ef.y - 26, vr * (0.45 + i * 0.18), a, a + Math.PI * 0.9);
          ctx.stroke();
        }
      } else {
        // ✨ 光：天から降り注ぐ聖なる光柱＋十字星屑フラッシュ
        const colW = 46 * (1 - p * 0.55);
        const grad = ctx.createLinearGradient(ef.x, ef.y - 140, ef.x, ef.y + 18);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        grad.addColorStop(0.5, 'rgba(253, 230, 138, 0.72)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0.92)');
        ctx.fillStyle = grad;
        ctx.globalAlpha = fade;
        ctx.fillRect(ef.x - colW / 2, ef.y - 140, colW, 158);
        this._drawStarFlash(ctx, ef.x, ef.y - 36, 42 * fade, 9 * fade, '#ffffff', '#fde68a', fade, 4);
      }
    }

    /**
     * 十字・星形インパクト閃光を描画するヘルパー
     */
    _drawStarFlash(ctx, x, y, outerR, innerR, coreColor, glowColor, alpha, spikes = 4) {
      if (outerR <= 1 || alpha <= 0.01) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

      // 外側グロー
      ctx.fillStyle = glowColor;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outerR * 1.25 : innerR * 1.2;
        const a = (Math.PI * i) / spikes;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();

      // 内側ホワイトコア
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outerR * 0.85 : innerR * 0.65;
        const a = (Math.PI * i) / spikes;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawParticles(ctx) {
      for (const pt of this.particles) {
        const alpha = Math.max(0, 1 - pt.t / pt.dur);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pt.x, pt.y);

        const shape = pt.shape || 'circle';
        if (shape === 'spark') {
          // 速度方向に伸びる鋭い火花スパーク
          ctx.globalCompositeOperation = 'lighter';
          const ang = Math.atan2(pt.vy, pt.vx);
          ctx.rotate(ang);
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = Math.max(1.5, pt.r * 0.75);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-pt.r * 2.4, 0);
          ctx.lineTo(pt.r * 1.6, 0);
          ctx.stroke();
        } else if (shape === 'shard') {
          // 回転する破片・氷晶・風の刃
          ctx.rotate(pt.rot || 0);
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.moveTo(pt.r * 1.8, 0);
          ctx.lineTo(0, pt.r * 0.8);
          ctx.lineTo(-pt.r * 1.4, 0);
          ctx.lineTo(0, -pt.r * 0.8);
          ctx.closePath();
          ctx.fill();
        } else if (shape === 'cross') {
          // 回復・聖光で浮かぶ「＋」クロス粒子
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          const s = pt.r;
          ctx.beginPath();
          ctx.moveTo(-s, 0);
          ctx.lineTo(s, 0);
          ctx.moveTo(0, -s);
          ctx.lineTo(0, s);
          ctx.stroke();
        } else if (shape === 'diamond') {
          // キラキラ光粒（回復・闇魔法）
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = pt.color;
          const s = pt.r * 1.2;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.65, 0);
          ctx.lineTo(0, s);
          ctx.lineTo(-s * 0.65, 0);
          ctx.closePath();
          ctx.fill();
        } else if (shape === 'arrowUp') {
          // バフ上昇を示す「▲」シェブロン粒子
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          const s = pt.r;
          ctx.beginPath();
          ctx.moveTo(-s, s * 0.5);
          ctx.lineTo(0, -s * 0.6);
          ctx.lineTo(s, s * 0.5);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(0, 0, pt.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    _drawFloatTexts(ctx) {
      ctx.save();
      ctx.textAlign = 'center';
      for (const ft of this.floatTexts) {
        const alpha = Math.min(1, (1 - ft.t / ft.dur) * 1.5);
        // iPhone等の縮小表示でもハッキリ読めるよう、フローティング文字を約2倍サイズへ拡大
        const scaledSize = Math.max(24, Math.round(ft.size * 1.95));
        ctx.globalAlpha = alpha;
        ctx.font = `900 ${scaledSize}px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif`;
        ctx.lineWidth = Math.max(5.5, scaledSize * 0.18);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.95)';
        ctx.strokeText(ft.text, ft.x, ft.y - 36);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y - 36);
      }
      ctx.restore();
    }
  }

  TOG.BattleRenderer = BattleRenderer;
})(window);
