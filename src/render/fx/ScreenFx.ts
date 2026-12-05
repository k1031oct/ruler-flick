import { clamp01, easeInOutSine } from './SeededNoise';

/**
 * 【シリーズ共通 FX】画面全体の演出
 *  ・drawGlow           : 加算合成の柔らかい光（ブルーム風）
 *  ・drawSlowMoOverlay  : スローモーション中の周辺減光＋上下の映画帯＋集中線
 *  ・ChalkWipeTransition: 画面切替時の「黒板消しで拭う」トランジション
 */

export function drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, rgb: string, alpha: number): void {
  if (alpha <= 0.01 || radius <= 0.5) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  g.addColorStop(0.35, `rgba(${rgb}, ${alpha * 0.45})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * スローモーション演出（amount 0..1）
 * @param focus 集中線の中心（落下した駒など）
 */
export function drawSlowMoOverlay(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  amount: number,
  focus: { x: number; y: number } | null,
  clock: number
): void {
  const a = clamp01(amount);
  if (a <= 0.01) return;
  ctx.save();
  // 周辺減光（中心は明るいまま）
  const cx = focus?.x ?? vw * 0.5;
  const cy = focus?.y ?? vh * 0.5;
  const g = ctx.createRadialGradient(cx, cy, Math.min(vw, vh) * 0.18, cx, cy, Math.hypot(vw, vh) * 0.62);
  g.addColorStop(0, 'rgba(10, 18, 15, 0)');
  g.addColorStop(1, `rgba(10, 18, 15, ${0.55 * a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, vw, vh);

  // 集中線（チョークの白線が中心へ向かう）
  ctx.strokeStyle = `rgba(244, 241, 234, ${0.16 * a})`;
  ctx.lineCap = 'round';
  const n = 42;
  const rOuter = Math.hypot(vw, vh) * 0.6;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.05;
    const jitter = 0.5 + 0.5 * Math.sin(clock * 30 + i * 7.1);
    const rInner = Math.min(vw, vh) * (0.3 + 0.08 * jitter);
    ctx.lineWidth = 1 + (i % 3) * 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
    ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
    ctx.stroke();
  }

  // 上下の映画帯
  const bar = vh * 0.07 * easeInOutSine(a);
  ctx.fillStyle = 'rgba(8, 12, 10, 0.92)';
  ctx.fillRect(0, 0, vw, bar);
  ctx.fillRect(0, vh - bar, vw, bar);
  ctx.restore();
}

/**
 * 画面切替時の黒板消しワイプ
 * start() で開始 → update/draw を毎フレーム呼ぶ。0.5 秒で消える。
 */
export class ChalkWipeTransition {
  private t = -1;
  private readonly duration = 0.55;

  public start(): void {
    this.t = 0;
  }

  public get active(): boolean {
    return this.t >= 0;
  }

  public update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t > this.duration) this.t = -1;
  }

  public draw(ctx: CanvasRenderingContext2D, vw: number, vh: number, baseColor: string): void {
    if (this.t < 0) return;
    const p = this.t / this.duration;
    // 前半：画面を覆った黒板色が、黒板消しが左→右に動くにつれて拭い取られる
    const eraserX = -vw * 0.15 + easeInOutSine(p) * vw * 1.3;
    ctx.save();
    ctx.fillStyle = baseColor;
    ctx.fillRect(eraserX, 0, vw - eraserX + 2, vh);
    // 拭いた直後のチョーク粉のスジ
    const smearW = 90;
    const g = ctx.createLinearGradient(eraserX - smearW, 0, eraserX, 0);
    g.addColorStop(0, 'rgba(244, 241, 234, 0)');
    g.addColorStop(1, 'rgba(244, 241, 234, 0.10)');
    ctx.fillStyle = g;
    ctx.fillRect(eraserX - smearW, 0, smearW, vh);
    // 黒板消し本体（縦長、フェルト＋木の背）
    const ew = 46;
    const eh = Math.min(220, vh * 0.32);
    const ey = vh * 0.5 - eh * 0.5 + Math.sin(p * Math.PI * 3) * vh * 0.18;
    ctx.fillStyle = '#4a5560';
    ctx.fillRect(eraserX - ew * 0.5, ey, ew, eh);
    ctx.fillStyle = '#b07a42';
    ctx.fillRect(eraserX - ew * 0.5 + 6, ey + 4, ew - 12, eh - 8);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(eraserX - ew * 0.5 + 8, ey + 6, 4, eh - 12);
    ctx.restore();
  }
}
