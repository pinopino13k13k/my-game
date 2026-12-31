/* =====================================================================
 * score.js — 後半加速型スコア管理モジュール（ScoreManager）
 * 走行距離に応じてジェムの獲得倍率が上がるスコア計算を一元管理します。
 * バランス調整は冒頭の SCORE_CONFIG を書き換えるだけで行えます。
 * ===================================================================== */
(() => {
  'use strict';

  // ===== バランス調整用パラメータ（定数オブジェクト） =====
  const SCORE_CONFIG = Object.freeze({
    DISTANCE_WEIGHT: 1,       // 1mあたりの基本点
    BASE_DISTANCE: 1000,      // 通常倍率が +1.0 される基準距離（m）
    MAX_MULTIPLIER: 5.0,      // 通常ジェム倍率の上限（インフレ防止）
    NORMAL_GEM_POINTS: 10,    // 通常ジェムの基本点
    RARE_GEM_POINTS: 50,      // レアジェムの基本点
    RARE_ACCEL_BONUS: 1.5,    // レアジェムの後半加速ボーナス係数
    // レアジェム専用の上限キャップ（通常上限 5.0 時の 1 + (5.0 - 1) * 1.5 = 7.0）
    RARE_MAX_MULTIPLIER: 7.0
  });

  // ===== スコア管理クラス =====
  class ScoreManager {
    constructor(config = SCORE_CONFIG) {
      this.config = config;
      this.reset();
    }

    // プレイ開始時の初期化処理
    reset() {
      this.distance = 0;         // 現在の走行距離（m）
      this.gemScore = 0;         // 累計ジェムスコア（整数）
      this.normalGemCount = 0;   // 通常ジェム取得数
      this.rareGemCount = 0;     // レアジェム取得数
    }

    // 現在距離を更新する（負の値や後退は防ぐ）
    updateDistance(distance) {
      if (!Number.isFinite(distance)) return;
      const safeDist = Math.max(0, distance);
      if (safeDist > this.distance) {
        this.distance = safeDist;
      }
    }

    // 内部計算用：現在の正確な通常距離倍率 M(D) を返す
    _getRawMultiplier() {
      const raw = 1 + (this.distance / this.config.BASE_DISTANCE);
      return Math.min(this.config.MAX_MULTIPLIER, raw);
    }

    // 内部計算用：現在の正確なレアジェム用倍率を返す
    _getRawRareMultiplier() {
      const raw = 1 + (this.distance / this.config.BASE_DISTANCE) * this.config.RARE_ACCEL_BONUS;
      return Math.min(this.config.RARE_MAX_MULTIPLIER, raw);
    }

    // UI表示用：現在の距離倍率を小数点第1位までで返す（浮動小数点誤差を防止）
    getCurrentMultiplier() {
      const raw = this._getRawMultiplier();
      return Math.floor((raw + 1e-9) * 10) / 10;
    }

    // 距離スコア（整数）を返す
    getDistanceScore() {
      return Math.floor(this.distance * this.config.DISTANCE_WEIGHT + 1e-9);
    }

    // 累計ジェムスコア（整数）を返す
    getGemScore() {
      return this.gemScore;
    }

    // ジェム取得時のリアルタイム加算処理
    // type: 'normal' または 'rare'
    // 戻り値: 今回加算された整数スコア（UIのポップアップ表示用）
    addGem(type) {
      let gained = 0;

      if (type === 'rare') {
        const rareMult = this._getRawRareMultiplier();
        gained = Math.floor(this.config.RARE_GEM_POINTS * rareMult + 1e-9);
        this.rareGemCount += 1;
      } else {
        const normalMult = this._getRawMultiplier();
        gained = Math.floor(this.config.NORMAL_GEM_POINTS * normalMult + 1e-9);
        this.normalGemCount += 1;
      }

      this.gemScore += gained;
      return gained;
    }

    // 現在の合計スコア（整数：距離スコア + 累計ジェムスコア）を返す
    getTotalScore() {
      return this.getDistanceScore() + this.gemScore;
    }

    // 総ジェム回収数を返す（リザルト表示用）
    getTotalGems() {
      return this.normalGemCount + this.rareGemCount;
    }
  }

  // main.js から使えるようにグローバルへ公開
  window.SCORE_CONFIG = SCORE_CONFIG;
  window.ScoreManager = ScoreManager;
})();
