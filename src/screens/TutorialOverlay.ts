import type { FiveStageStats } from '../data/StationeryCatalog';
import type { UiActionPayload } from '../input/SnapController';
import { SERIES_COLORS, SERIES_FONTS } from '../ui/SeriesShell';
import { drawGameFlowTutorial } from './GameFlowTutorial';
import type { FloatingCalloutItem, GameBattleUiState } from '../viewmodel/GameBattleUiState';

export type RegisterHitFn = (x: number, y: number, w: number, h: number, action: UiActionPayload | 'BLOCKED') => void;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * 【文字完全ゼロ】連続ベクターアニメーションのみで操作＆4つの創発空間現象を視覚説明するオーバーレイ
 * ＆ 5段階スペックバー付きフローティングオブジェクト解説
 * 図解エリア内では fillText / strokeText を一切使用せず、図形の動きだけで直感理解させる
 */
export class TutorialOverlay {
  /**
   * 文字ゼロのモーション図解モーダルを描画する
   */
  public drawModal(
    ctx: CanvasRenderingContext2D,
    state: GameBattleUiState,
    vw: number,
    vh: number,
    clock: number,
    registerHit: RegisterHitFn
  ): void {
    const mw = Math.min(860, vw - 36);
    const mh = Math.min(520, vh - 72);
    const mx = (vw - mw) * 0.5;
    const my = (vh - mh) * 0.5 + 10;

    ctx.save();
    ctx.fillStyle = SERIES_COLORS.bgBackdrop;
    ctx.fillRect(0, 0, vw, vh);
    registerHit(mx, my, mw, mh, 'BLOCKED');

    ctx.fillStyle = SERIES_COLORS.bgSurfaceAlpha;
    ctx.strokeStyle = SERIES_COLORS.borderChalkStrong;
    ctx.lineWidth = 2;
    roundRect(ctx, mx, my, mw, mh, 18);
    ctx.fill();
    ctx.stroke();

    // 上部アイコンタブ（文字ゼロ：① 鉛筆＋定規アイコン ⇄ ② 4現象アイコン）
    const tabW = 148;
    const tabH = 44;
    const tabY = my + 14;
    const tab0X = mx + mw * 0.5 - tabW * 1.5 - 16;
    const tab1X = mx + mw * 0.5 - tabW * 0.5;
    const tab2X = mx + mw * 0.5 + tabW * 0.5 + 16;

    // 【V3.4】① 1ゲームの流れ（番号の丸を矢印でつないだアイコン）
    this.drawIconTabButton(ctx, tab0X, tabY, tabW, tabH, state.tutorialTab === 'FLOW', SERIES_COLORS.accentSuccess, () => {
      const cy = tabY + tabH * 0.5;
      const xs = [tab0X + 36, tab0X + 74, tab0X + 112];
      ctx.strokeStyle = SERIES_COLORS.textSecondary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xs[0] + 9, cy);
      ctx.lineTo(xs[1] - 9, cy);
      ctx.moveTo(xs[1] + 9, cy);
      ctx.lineTo(xs[2] - 9, cy);
      ctx.stroke();
      xs.forEach((x, i) => {
        ctx.fillStyle = i === 0 ? SERIES_COLORS.accentSuccess : i === 1 ? SERIES_COLORS.accentPrimary : SERIES_COLORS.accentDanger;
        ctx.beginPath();
        ctx.arc(x, cy, 7, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    registerHit(tab0X, tabY, tabW, tabH, { type: 'SET_TUTORIAL_TAB', tab: 'FLOW' });

    this.drawIconTabButton(ctx, tab1X, tabY, tabW, tabH, state.tutorialTab === 'CONTROLS', SERIES_COLORS.accentPhysics, () => {
      ctx.fillStyle = SERIES_COLORS.accentPhysics;
      roundRect(ctx, tab1X + 34, tabY + 22, 54, 11, 2);
      ctx.fill();
      ctx.strokeStyle = SERIES_COLORS.accentPrimary;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(tab1X + 90, tabY + 26);
      ctx.lineTo(tab1X + 114, tabY + 11);
      ctx.stroke();
    });
    registerHit(tab1X, tabY, tabW, tabH, { type: 'SET_TUTORIAL_TAB', tab: 'CONTROLS' });

    this.drawIconTabButton(ctx, tab2X, tabY, tabW, tabH, state.tutorialTab === 'PHENOMENA', SERIES_COLORS.accentPrimary, () => {
      const cx = tab2X + tabW * 0.5;
      const cy = tabY + tabH * 0.5;
      ctx.fillStyle = SERIES_COLORS.accentPhysics;
      ctx.beginPath();
      ctx.arc(cx - 24, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = SERIES_COLORS.accentDanger;
      ctx.beginPath();
      ctx.arc(cx - 8, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = SERIES_COLORS.accentSuccess;
      ctx.beginPath();
      ctx.arc(cx + 8, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = SERIES_COLORS.accentPrimary;
      ctx.beginPath();
      ctx.arc(cx + 24, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    });
    registerHit(tab2X, tabY, tabW, tabH, { type: 'SET_TUTORIAL_TAB', tab: 'PHENOMENA' });

    // 右上閉じるボタン (✕ ベクター線のみ)
    const closeX = mx + mw - 46;
    const closeY = my + 14;
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.strokeStyle = SERIES_COLORS.borderChalk;
    roundRect(ctx, closeX, closeY, 34, 34, 9);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = SERIES_COLORS.textPrimary;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(closeX + 11, closeY + 11);
    ctx.lineTo(closeX + 23, closeY + 23);
    ctx.moveTo(closeX + 23, closeY + 11);
    ctx.lineTo(closeX + 11, closeY + 23);
    ctx.stroke();
    registerHit(closeX, closeY, 34, 34, { type: 'CLOSE_MODAL' });

    // メインモーション図解領域
    const stageX = mx + 22;
    const stageY = my + 70;
    const stageW = mw - 44;
    const stageH = mh - 134;

    if (state.tutorialTab === 'FLOW') {
      drawGameFlowTutorial(ctx, stageX, stageY, stageW, mh - 70 - 12, state.tutorialFlowPage, clock, registerHit);
      ctx.restore();
      return;
    }
    if (state.tutorialTab === 'CONTROLS') {
      this.drawMotionControlsScene(ctx, stageX, stageY, stageW, stageH, clock);
    } else {
      this.drawMotionPhenomenaGrid(ctx, stageX, stageY, stageW, stageH, clock);
    }

    // 下部：次へ矢印アイコン / 再生開始(▶)ボタン（すべて文字なしベクターアイコン！）
    const btnY = my + mh - 52;
    if (state.tutorialTab === 'CONTROLS') {
      const nextX = mx + mw * 0.5 - 118;
      this.drawIconTabButton(ctx, nextX, btnY, 108, 40, true, '#ffd166', () => {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(nextX + 36, btnY + 20);
        ctx.lineTo(nextX + 72, btnY + 20);
        ctx.lineTo(nextX + 62, btnY + 12);
        ctx.moveTo(nextX + 72, btnY + 20);
        ctx.lineTo(nextX + 62, btnY + 28);
        ctx.stroke();
      });
      registerHit(nextX, btnY, 108, 40, { type: 'SET_TUTORIAL_TAB', tab: 'PHENOMENA' });

      const playX = mx + mw * 0.5 + 10;
      this.drawPlayCheckButton(ctx, playX, btnY, 108, 40);
      registerHit(playX, btnY, 108, 40, { type: 'CLOSE_MODAL' });
    } else {
      const playX = mx + mw * 0.5 - 64;
      this.drawPlayCheckButton(ctx, playX, btnY, 128, 40);
      registerHit(playX, btnY, 128, 40, { type: 'CLOSE_MODAL' });
    }

    ctx.restore();
  }

  private drawIconTabButton(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    active: boolean,
    accent: string,
    drawIcon: () => void
  ): void {
    ctx.save();
    ctx.fillStyle = active ? SERIES_COLORS.bgElevated : SERIES_COLORS.bgPrimary;
    ctx.strokeStyle = active ? accent : SERIES_COLORS.borderChalk;
    ctx.lineWidth = active ? 2 : 1.2;
    roundRect(ctx, x, y, w, h, 11);
    ctx.fill();
    ctx.stroke();
    drawIcon();
    ctx.restore();
  }

  private drawPlayCheckButton(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    ctx.save();
    ctx.fillStyle = SERIES_COLORS.accentSuccess;
    ctx.strokeStyle = SERIES_COLORS.textPrimary;
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 11);
    ctx.fill();
    ctx.stroke();

    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 10);
    ctx.lineTo(cx + 12, cy);
    ctx.lineTo(cx - 8, cy + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /**
   * 操作モーション図解（4.2秒周期ループ：降下接地 → 引きしなり → 縁越えスパーク解放 → スピン滑走＆敵撃墜）
   */
  private drawMotionControlsScene(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    clock: number
  ): void {
    const t = (((clock % 4.2) + 4.2) % 4.2) / 4.2; // 0..1（負の clock でも 0..1 に正規化）

    ctx.save();
    ctx.fillStyle = SERIES_COLORS.bgPrimary;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.clip();

    // ミニチュア木目机
    const deskW = w * 0.74;
    const deskH = h * 0.78;
    const deskX = x + (w - deskW) * 0.5;
    const deskY = y + (h - deskH) * 0.5 + 6;
    ctx.fillStyle = '#6e4725';
    roundRect(ctx, deskX, deskY + 7, deskW, deskH, 12);
    ctx.fill();
    const dGrad = ctx.createLinearGradient(deskX, deskY, deskX + deskW, deskY + deskH);
    dGrad.addColorStop(0, '#ce9e67');
    dGrad.addColorStop(1, '#ab7b45');
    ctx.fillStyle = dGrad;
    roundRect(ctx, deskX, deskY, deskW, deskH, 12);
    ctx.fill();

    // フェーズ計算
    // [0.00 - 0.20]: 鉛筆キャップが右端アンカーへ降下＆押し付け波紋
    // [0.20 - 0.55]: 下方向へドラッグして定規が弓なりにしなりテンション色が緑→黄→赤へ
    // [0.55 - 0.60]: 下エッジ越えスナップ閃光！
    // [0.60 - 1.00]: 青定規がスピン前進→オレンジ定規に衝突→オレンジ定規が机外へ回転落下！
    const basePlayerX = x + w * 0.5 - 16;
    const basePlayerY = deskY + deskH * 0.74;
    const baseEnemyX = x + w * 0.5 + 18;
    const baseEnemyY = deskY + deskH * 0.25;

    let playerX = basePlayerX;
    let playerY = basePlayerY;
    let playerYaw = 0;
    let bend = 0;

    let enemyX = baseEnemyX;
    let enemyY = baseEnemyY;
    let enemyYaw = -0.08;
    let enemyScale = 1.0;

    if (t >= 0.2 && t < 0.55) {
      bend = (t - 0.2) / 0.35;
    } else if (t >= 0.55) {
      const flyT = Math.min(1, (t - 0.55) / 0.22);
      const easeFly = 1 - Math.pow(1 - flyT, 2);
      playerX = basePlayerX + easeFly * 28;
      playerY = basePlayerY - easeFly * (basePlayerY - baseEnemyY - 22);
      playerYaw = easeFly * 0.65;

      // エアクッション滑走トレイル
      for (let k = 1; k <= 4; k++) {
        const trailP = Math.max(0, easeFly - k * 0.12);
        ctx.fillStyle = `rgba(120, 225, 255, ${(1 - k * 0.2) * 0.28})`;
        roundRect(
          ctx,
          basePlayerX + trailP * 28 - 44,
          basePlayerY - trailP * (basePlayerY - baseEnemyY - 22) - 8,
          88,
          16,
          4
        );
        ctx.fill();
      }

      // 衝突後 [0.74 - 1.00]: オレンジ定規が机外上端へ吹き飛び縮小落下
      if (t >= 0.74) {
        const koT = (t - 0.74) / 0.26;
        enemyX = baseEnemyX + koT * 42;
        enemyY = baseEnemyY - koT * (deskH * 0.42);
        enemyYaw = -0.08 + koT * 2.4;
        if (koT > 0.45) {
          enemyScale = Math.max(0.32, 1 - (koT - 0.45) * 1.25);
        }

        // 衝突リング波紋
        if (koT < 0.45) {
          ctx.strokeStyle = `rgba(255, 245, 180, ${1 - koT / 0.45})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(baseEnemyX, baseEnemyY + 12, 12 + koT * 68, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // オレンジ敵定規描画
    ctx.save();
    ctx.translate(enemyX, enemyY);
    ctx.rotate(enemyYaw);
    ctx.scale(enemyScale, enemyScale);
    ctx.fillStyle = 'rgba(255, 112, 48, 0.74)';
    ctx.strokeStyle = '#ffd6ba';
    ctx.lineWidth = 2;
    roundRect(ctx, -68, -14, 136, 28, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 青い自機定規描画（しなりベジェ対応）
    ctx.save();
    ctx.translate(playerX, playerY);
    ctx.rotate(-playerYaw);
    const arch = bend * 20;
    ctx.fillStyle = 'rgba(52, 172, 255, 0.72)';
    ctx.strokeStyle = '#cceeff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-74, -15);
    ctx.quadraticCurveTo(0, -15 + arch, 74, -15);
    ctx.lineTo(74, 15);
    ctx.quadraticCurveTo(0, 15 + arch, -74, 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 端を押さえたことによるスピン回転予告アーク矢印 (t < 0.55)
    if (t > 0.08 && t < 0.55) {
      ctx.strokeStyle = 'rgba(110, 245, 195, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 32, -0.9, 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(28, -22);
      ctx.lineTo(22, -26);
      ctx.lineTo(25, -16);
      ctx.stroke();
    }
    ctx.restore();

    // アンカー押し付け波紋 ＆ テンション矢印 ＆ 鉛筆キャップ動作 (t < 0.62)
    const anchorX = basePlayerX + 38;
    const anchorY = basePlayerY + 2;
    if (t < 0.62) {
      const hoverOffset = t < 0.14 ? (1 - t / 0.14) * 28 : 0;
      const pullY = t >= 0.2 ? Math.min(1, (t - 0.2) / 0.36) * 34 : 0;
      const capX = anchorX - pullY * 0.18 - hoverOffset * 0.4;
      const capY = anchorY + pullY - hoverOffset;

      if (t >= 0.12 && t < 0.56) {
        const hue = Math.round((1 - bend) * 125);
        const col = `hsl(${hue}, 95%, 60%)`;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(anchorX, anchorY, 8 + bend * 6, 0, Math.PI * 2);
        ctx.stroke();

        // 【V3.0】方向矢印・引き点線は廃止。強さは広がる波紋の数と大きさだけで表現
        const rippleN = 1 + Math.round(bend * 3);
        for (let k = 0; k < rippleN; k++) {
          const ph = (((clock * (1.4 + bend * 1.6)) + k / rippleN) % 1 + 1) % 1;
          ctx.globalAlpha = (1 - ph) * 0.85;
          ctx.lineWidth = 1.5 + bend * 2;
          ctx.beginPath();
          ctx.arc(anchorX, anchorY, 10 + ph * (14 + bend * 40), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // 縁越え瞬間のスタースパーク (0.54 .. 0.62)
      if (t >= 0.54) {
        ctx.strokeStyle = '#fff3a8';
        ctx.lineWidth = 2.6;
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(anchorX + Math.cos(a) * 6, anchorY + 16 + Math.sin(a) * 6);
          ctx.lineTo(anchorX + Math.cos(a) * 20, anchorY + 16 + Math.sin(a) * 20);
          ctx.stroke();
        }
      }

      // 六角黄色鉛筆＋クリアキャップ
      ctx.save();
      ctx.translate(capX, capY);
      ctx.rotate(-0.68);
      ctx.fillStyle = '#f2b82e';
      ctx.fillRect(24, -6, 66, 12);
      ctx.fillStyle = '#e8c79e';
      ctx.beginPath();
      ctx.moveTo(24, -6);
      ctx.lineTo(6, 0);
      ctx.lineTo(24, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(180, 232, 255, 0.65)';
      ctx.strokeStyle = '#e5f7ff';
      ctx.lineWidth = 1.6;
      roundRect(ctx, -2, -7.5, 32, 15, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 下部タイムライン進行ドット（文字ゼロ）
    const barW = 180;
    const barX = x + (w - barW) * 0.5;
    const barY = y + h - 18;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, barX, barY, barW, 5, 2.5);
    ctx.fill();
    ctx.fillStyle = '#58c4ff';
    roundRect(ctx, barX, barY, barW * t, 5, 2.5);
    ctx.fill();

    ctx.restore();
  }

  /**
   * 創発する4つの空間物理現象モーション図解（2x2 ライブアニメーション窓・文字完全ゼロ）
   */
  private drawMotionPhenomenaGrid(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    clock: number
  ): void {
    const gap = 14;
    const cw = (w - gap) * 0.5;
    const ch = (h - gap) * 0.5;
    const p = (clock % 3.2) / 3.2; // 0..1 ループ位相

    // ① 左上：正圧エアクッション滑走（ツヤ面＋シアン空気層で等速ロンググライド）
    this.drawPhenomenonBox(ctx, x, y, cw, ch, '#58d5ff', '#c99b66', () => {
      // ツヤ反射斜めハイライト
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(x + 40, y);
      ctx.lineTo(x + 110, y);
      ctx.lineTo(x + 60, y + ch);
      ctx.lineTo(x - 10, y + ch);
      ctx.closePath();
      ctx.fill();

      const rx = x + 36 + p * (cw - 72);
      const ry = y + ch * 0.54;

      // 底面シアン圧縮空気クッション層＋気流線
      ctx.fillStyle = 'rgba(88, 228, 255, 0.45)';
      roundRect(ctx, rx - 52, ry + 8, 96, 10, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 248, 255, 0.85)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const ly = ry + 4 + i * 5;
        ctx.beginPath();
        ctx.moveTo(rx - 68 - i * 8, ly);
        ctx.lineTo(rx - 28, ly);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(52, 172, 255, 0.85)';
      ctx.strokeStyle = '#dff6ff';
      roundRect(ctx, rx - 44, ry - 10, 88, 18, 4);
      ctx.fill();
      ctx.stroke();
    });

    // ② 右上：負圧ダウンフォース急停止（傷溝を跨いだ瞬間に空気抜け＆吸着リングで急停止）
    const bx2 = x + cw + gap;
    this.drawPhenomenonBox(ctx, bx2, y, cw, ch, '#ff8a65', '#be8e58', () => {
      const scratchX = bx2 + cw * 0.52;
      ctx.strokeStyle = '#4d2b12';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(scratchX - 8, y + 16);
      ctx.lineTo(scratchX + 8, y + ch - 16);
      ctx.stroke();

      // p < 0.45 まで高速接近、傷を踏んだ p >= 0.45 でピタッと急停止！
      const travel = p < 0.45 ? p / 0.45 : 1.0;
      const rx = bx2 + 44 + travel * (cw * 0.52 - 44);
      const ry = y + ch * 0.52;

      if (p < 0.45) {
        ctx.fillStyle = 'rgba(88, 228, 255, 0.4)';
        roundRect(ctx, rx - 44, ry + 8, 84, 8, 4);
        ctx.fill();
      } else if (p < 0.85) {
        const snapT = (p - 0.45) / 0.4;
        // 負圧収縮リング＆下向き吸着矢印
        ctx.strokeStyle = `rgba(255, 120, 165, ${1 - snapT})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(rx, ry, 42 - snapT * 24, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#ff9468';
        for (const ox of [-18, 0, 18]) {
          ctx.beginPath();
          ctx.moveTo(rx + ox, ry - 26);
          ctx.lineTo(rx + ox, ry - 8);
          ctx.lineTo(rx + ox - 4, ry - 13);
          ctx.stroke();
        }
      }

      ctx.fillStyle = 'rgba(52, 172, 255, 0.88)';
      ctx.strokeStyle = '#dff6ff';
      ctx.lineWidth = 1.8;
      roundRect(ctx, rx - 40, ry - 8, 80, 18, 4);
      ctx.fill();
      ctx.stroke();
    });

    // ③ 左下：風裏の結露・水膜吸着（水筒が横風を遮り、風下の水滴ゾーンでピタッと表面張力ロック）
    const by3 = y + ch + gap;
    this.drawPhenomenonBox(ctx, x, by3, cw, ch, '#7bf0ff', '#b88b58', () => {
      const bottleX = x + cw * 0.30;
      const bottleY = by3 + ch * 0.52;

      // 左から吹く風ストリーム（水筒の上下だけ流れ、風裏は静寂）
      ctx.strokeStyle = 'rgba(235, 248, 255, 0.48)';
      ctx.lineWidth = 1.8;
      for (const wyOff of [-ch * 0.32, ch * 0.32]) {
        const wxAnim = ((clock * 110) % (cw - 30));
        ctx.beginPath();
        ctx.moveTo(x + 12 + wxAnim, bottleY + wyOff);
        ctx.lineTo(x + 42 + wxAnim, bottleY + wyOff);
        ctx.stroke();
      }

      // 風裏の結露水膜＆水滴ドット
      const wetX = bottleX + 64;
      ctx.fillStyle = 'rgba(110, 215, 255, 0.34)';
      ctx.beginPath();
      ctx.ellipse(wetX, bottleY, 48, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d4f6ff';
      for (let i = 0; i < 8; i++) {
        const a = i * 0.8;
        ctx.beginPath();
        ctx.arc(wetX + Math.cos(a) * 26, bottleY + Math.sin(a) * 15, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // 冷たい青い水筒
      ctx.fillStyle = '#2d82b8';
      ctx.strokeStyle = '#d8f3ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bottleX, bottleY, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 定規が結露エリアに入ってピタッと吸着ロックされる動き
      const slideIn = Math.min(1, p / 0.45);
      const rx = wetX + 58 - slideIn * 56;
      ctx.fillStyle = 'rgba(52, 172, 255, 0.86)';
      roundRect(ctx, rx - 36, bottleY - 9, 72, 18, 4);
      ctx.fill();

      if (p >= 0.45) {
        // 水飛沫＆ロック二重リング
        ctx.strokeStyle = '#7bf0ff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(wetX, bottleY, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#bdf4ff';
        ctx.beginPath();
        ctx.arc(wetX, bottleY, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // ④ 右下：陽だまりサーマル上昇気流（光粒子が昇り、定規がZ浮上して敵定規の背中へ乗り上げる）
    this.drawPhenomenonBox(ctx, bx2, by3, cw, ch, '#ffd966', '#c4935a', () => {
      const sunX = bx2 + cw * 0.48;
      const sunY = by3 + ch * 0.56;

      const sGrad = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 58);
      sGrad.addColorStop(0, 'rgba(255, 246, 175, 0.65)');
      sGrad.addColorStop(1, 'rgba(255, 215, 90, 0)');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 58, 0, Math.PI * 2);
      ctx.fill();

      // 上昇する光の粒
      ctx.fillStyle = 'rgba(255, 252, 210, 0.85)';
      for (let i = 0; i < 5; i++) {
        const up = ((clock * 0.9 + i * 0.2) % 1);
        ctx.beginPath();
        ctx.arc(sunX - 28 + i * 14, sunY + 18 - up * 42, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 待ち構えるオレンジ定規
      const enemyX = bx2 + cw * 0.68;
      ctx.fillStyle = 'rgba(255, 112, 48, 0.80)';
      ctx.strokeStyle = '#ffd8be';
      ctx.lineWidth = 1.6;
      roundRect(ctx, enemyX - 34, sunY - 9, 68, 18, 4);
      ctx.fill();
      ctx.stroke();

      // 青定規が陽だまりでフワッとZ浮上（影分離＋拡大）してオレンジ定規の上を飛び越える！
      const rx = bx2 + 36 + p * (cw - 72);
      const liftArc = Math.sin(Math.max(0, Math.min(1, (p - 0.2) / 0.65)) * Math.PI);
      const scale = 1 + liftArc * 0.24;
      const shadowGap = 3 + liftArc * 16;

      ctx.save();
      ctx.translate(rx, sunY - liftArc * 12);
      ctx.scale(scale, scale);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      roundRect(ctx, -36 + shadowGap * 0.5, -8 + shadowGap, 72, 16, 4);
      ctx.fill();

      ctx.fillStyle = 'rgba(52, 178, 255, 0.88)';
      ctx.strokeStyle = '#e5f7ff';
      roundRect(ctx, -36, -8, 72, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });
  }

  private drawPhenomenonBox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    borderColor: string,
    deskColor: string,
    drawContent: () => void
  ): void {
    ctx.save();
    ctx.fillStyle = deskColor;
    roundRect(ctx, x, y, w, h, 13);
    ctx.fill();
    ctx.clip();
    drawContent();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 13);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * バトル盤面・ホーム盤面上のオブジェクトに対する 5段階スペックバー＆ブラックジョーク解説フローティングカード
   * （※モーダル図解 drawModal とは独立した盤面ホバーHUD）
   */
  public drawFloatingCallouts(
    ctx: CanvasRenderingContext2D,
    callouts: ReadonlyArray<FloatingCalloutItem>,
    worldToScreen: (wx: number, wy: number) => { x: number; y: number },
    vw: number,
    vh: number,
    clock: number
  ): void {
    callouts.forEach((item, idx) => {
      const target = worldToScreen(item.targetWorld.x, item.targetWorld.y);
      const hasStats = item.stats5 !== null;
      const joke = item.jokeDesc ?? '';
      const jokeLines: string[] = [];
      if (joke) {
        let cur = 0;
        while (cur < joke.length && jokeLines.length < 2) {
          jokeLines.push(joke.slice(cur, cur + 18));
          cur += 18;
        }
        if (cur < joke.length && jokeLines.length > 0) {
          const l = jokeLines[jokeLines.length - 1];
          jokeLines[jokeLines.length - 1] = `${l.slice(0, l.length - 1)}…`;
        }
      }

      const cardW = 228;
      const extraJokeH = jokeLines.length > 0 ? jokeLines.length * 14 + 6 : 0;
      const cardH = (hasStats ? 102 : 34) + extraJokeH;

      const sideX = target.x > vw * 0.55 ? -cardW - 22 : 22;
      const sideY = target.y < 150 ? 18 : idx % 2 === 0 ? -cardH - 14 : 14;
      const cardX = Math.max(12, Math.min(vw - cardW - 12, target.x + sideX));
      const cardY = Math.max(64, Math.min(vh - cardH - 12, target.y + sideY));

      ctx.save();
      ctx.strokeStyle = item.accentColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(target.x, target.y, 6 + Math.sin(clock * 5) * 1.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(target.x, target.y);
      ctx.lineTo(cardX + (target.x > cardX + cardW * 0.5 ? cardW : 0), cardY + cardH * 0.5);
      ctx.stroke();

      ctx.fillStyle = SERIES_COLORS.bgSurfaceAlpha;
      roundRect(ctx, cardX, cardY, cardW, cardH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = item.accentColor;
      ctx.beginPath();
      ctx.arc(cardX + 14, cardY + 17, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = SERIES_COLORS.textPrimary;
      ctx.font = `700 12px ${SERIES_FONTS.sans}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.title, cardX + 24, cardY + 17.5);

      let nextY = cardY + 32;
      if (item.stats5) {
        TutorialOverlay.drawMiniFiveStatsBars(
          ctx,
          cardX + 12,
          nextY,
          cardW - 24,
          item.stats5,
          SERIES_COLORS.accentPrimary
        );
        nextY += 68;
      }

      if (jokeLines.length > 0) {
        ctx.fillStyle = SERIES_COLORS.textSecondary;
        ctx.font = `10.5px ${SERIES_FONTS.sans}`;
        jokeLines.forEach((ln, li) => {
          ctx.fillText(ln, cardX + 12, nextY + 6 + li * 14);
        });
      }
      ctx.restore();
    });
  }

  /**
   * 5段階スペックバー（重量・滑り・しなり・回転・耐吸着）を黒板チョーク調で描画する共通ヘルパー
   */
  public static drawMiniFiveStatsBars(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    stats: FiveStageStats,
    accent: string
  ): void {
    const rows: Array<[string, number]> = [
      ['重', stats.weight],
      ['滑', stats.glide],
      ['曲', stats.flex],
      ['転', stats.spin],
      ['耐', stats.gripResist]
    ];
    const barLeft = x + 20;
    const segW = (w - 24) / 5 - 3;

    ctx.save();
    ctx.font = `700 10px ${SERIES_FONTS.mono}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    rows.forEach(([label, val], ri) => {
      const ry = y + ri * 13;
      ctx.fillStyle = SERIES_COLORS.textSecondary;
      ctx.fillText(label, x, ry + 4.5);

      for (let s = 0; s < 5; s++) {
        ctx.fillStyle = s < val ? accent : 'rgba(244, 241, 234, 0.14)';
        roundRect(ctx, barLeft + s * (segW + 3), ry, segW, 8, 2);
        ctx.fill();
      }
    });
    ctx.restore();
  }
}
