import type { DeskTheme } from '../../data/StageData';
import type { DeskWearMark, DeskWearState } from '../../viewmodel/GameBattleUiState';

/**
 * 【V3.2】机に残る使用痕（擦り跡・打痕・消しカス）を焼き込む永続レイヤー。
 * 新しく増えた痕だけを差分で描くので、毎フレームのコストは drawImage 1 回だけ。
 */
export class DeskWearLayer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private painted = 0;
  private epoch = -1;
  private sizeKey = '';

  /**
   * @param toPx 世界座標(cm) → デカール px
   * @param ppc  デカールの px/cm
   */
  public draw(
    target: CanvasRenderingContext2D,
    w: number,
    h: number,
    wear: DeskWearState,
    theme: DeskTheme,
    toPx: (x: number, y: number) => { x: number; y: number },
    ppc: number
  ): void {
    const key = `${w}x${h}|${theme}`;
    if (!this.canvas || this.sizeKey !== key || this.epoch !== wear.epoch || wear.marks.length < this.painted) {
      if (!this.canvas) {
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d');
      }
      this.canvas.width = w;
      this.canvas.height = h;
      this.ctx?.clearRect(0, 0, w, h);
      this.sizeKey = key;
      this.epoch = wear.epoch;
      this.painted = 0;
    }
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.painted < wear.marks.length) {
      // 木目の机は削れた白っぽい跡、明るい金属・化粧板の机は樹脂が転写した灰色の跡が目立つ
      const dark = theme !== 'wood' && theme !== 'sunbeam';
      for (let i = this.painted; i < wear.marks.length; i++) this.paintMark(ctx, wear.marks[i], toPx, ppc, dark);
      this.painted = wear.marks.length;
    }
    if (this.painted > 0) target.drawImage(this.canvas!, 0, 0);
  }

  private paintMark(
    ctx: CanvasRenderingContext2D,
    m: DeskWearMark,
    toPx: (x: number, y: number) => { x: number; y: number },
    ppc: number,
    darkDesk: boolean
  ): void {
    const a = toPx(m.x, m.y);
    if (m.kind === 'scuff') {
      const b = toPx(m.x2, m.y2);
      const k = m.strength;
      // 擦り跡：表面のツヤが削れた細線 ＋ 片側にうっすら樹脂の転写
      ctx.lineCap = 'round';
      ctx.strokeStyle = darkDesk ? `rgba(70, 78, 90, ${0.08 + k * 0.2})` : `rgba(255, 248, 232, ${0.05 + k * 0.14})`;
      ctx.lineWidth = Math.max(0.7, ppc * (0.06 + k * 0.08));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const nx = -(b.y - a.y);
      const ny = b.x - a.x;
      const nl = Math.max(1e-3, Math.hypot(nx, ny));
      const off = Math.max(0.6, ppc * 0.07);
      ctx.strokeStyle = darkDesk ? `rgba(255, 255, 255, ${0.05 + k * 0.12})` : `rgba(50, 34, 20, ${0.05 + k * 0.1})`;
      ctx.lineWidth = Math.max(0.5, ppc * 0.05);
      ctx.beginPath();
      ctx.moveTo(a.x + (nx / nl) * off, a.y + (ny / nl) * off);
      ctx.lineTo(b.x + (nx / nl) * off, b.y + (ny / nl) * off);
      ctx.stroke();
    } else if (m.kind === 'dent') {
      // 打痕：つぶれて白化した中心 ＋ 影になる縁
      const r = ppc * (0.18 + m.strength * 0.32);
      const g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, r);
      g.addColorStop(0, darkDesk ? 'rgba(120, 128, 140, 0.3)' : 'rgba(255, 244, 222, 0.34)');
      g.addColorStop(0.6, darkDesk ? 'rgba(150, 158, 170, 0.06)' : 'rgba(255, 244, 222, 0.05)');
      g.addColorStop(0.8, `rgba(45, 30, 18, ${0.14 + m.strength * 0.16})`);
      g.addColorStop(1, 'rgba(45, 30, 18, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(a.x, a.y, r, r * (0.75 + m.seed * 0.25), m.seed * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 消しカス：よれた細長いゴムくず（影つき）
      const len = ppc * (0.26 + m.strength * 0.3);
      const thick = Math.max(1.2, ppc * (0.1 + m.seed * 0.06));
      const ang = m.seed * Math.PI * 2;
      const dx = Math.cos(ang) * len * 0.5;
      const dy = Math.sin(ang) * len * 0.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(30, 20, 12, 0.18)';
      ctx.lineWidth = thick * 1.25;
      ctx.beginPath();
      ctx.moveTo(a.x - dx + 0.8, a.y - dy + 1);
      ctx.quadraticCurveTo(a.x + dy * 0.4 + 0.8, a.y - dx * 0.4 + 1, a.x + dx + 0.8, a.y + dy + 1);
      ctx.stroke();
      const tone = 214 + Math.round(m.seed * 30);
      ctx.strokeStyle = `rgba(${tone}, ${tone - 6}, ${tone - 14}, 0.92)`;
      ctx.lineWidth = thick;
      ctx.beginPath();
      ctx.moveTo(a.x - dx, a.y - dy);
      ctx.quadraticCurveTo(a.x + dy * 0.4, a.y - dx * 0.4, a.x + dx, a.y + dy);
      ctx.stroke();
    }
  }
}
