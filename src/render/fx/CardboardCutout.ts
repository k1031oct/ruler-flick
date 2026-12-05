import { seededRandom } from './SeededNoise';

/**
 * 【シリーズ共通 FX】段ボール切り抜き（ペラペラの段ボールにイラストを貼った見た目）
 *  透明背景に描いた絵（人物・手など）を受け取り、
 *   1) 段ボールの切り口（クラフト色の縁）
 *   2) 印刷シールの白フチ
 *   3) 絵そのもの（紙の粒子感つき）
 *  の順に重ねる。厚み（下にずらしたクラフトの側面）や、定規が貫通した穴・刺さった切れ目も開けられる。
 *  輪郭の膨張は「絵を周囲 12 方向にずらして重ね塗り」で行うので、毎フレーム呼んでも軽い。
 */

export const KRAFT = {
  face: '#c49a63',
  edge: '#8a6239',
  side: '#6f4c2b',
  flute: '#5a3c20',
  paper: '#f6f0e1'
} as const;

export interface CardboardHole {
  /** 穴の中心（合成先キャンバスの px） */
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly kind: 'pierce' | 'stick';
  /** 刺さった定規の向き（stick の切れ目の角度, rad） */
  readonly angle: number;
  readonly seed: number;
}

export interface CardboardStyle {
  /** 白フチの幅 px */
  readonly margin: number;
  /** 段ボール切り口の幅 px（白フチの外側） */
  readonly rim: number;
  /** 側面の厚み（下方向へのずらし量 px）。0 で厚み無し */
  readonly thickness: number;
}

const DIRS = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)] as const;
});

function ensure(c: HTMLCanvasElement | null, w: number, h: number): HTMLCanvasElement {
  const cv = c ?? document.createElement('canvas');
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  return cv;
}

function jaggedPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number, rough: number): void {
  const rnd = seededRandom(seed);
  const n = 14;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (1 - rough + rnd() * rough * 2);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export class CardboardCompositor {
  private tmp: HTMLCanvasElement | null = null;
  private grain: HTMLCanvasElement | null = null;

  /** src の輪郭を radius だけ膨らませ、color 一色で塗ったシルエットを tmp に作る */
  private silhouette(src: HTMLCanvasElement, radius: number, color: string): HTMLCanvasElement {
    const t = (this.tmp = ensure(this.tmp, src.width, src.height));
    const c = t.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, t.width, t.height);
    c.drawImage(src, 0, 0);
    if (radius > 0) {
      for (const [dx, dy] of DIRS) c.drawImage(src, dx * radius, dy * radius);
      for (const [dx, dy] of DIRS) c.drawImage(src, dx * radius * 0.5, dy * radius * 0.5);
    }
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, t.width, t.height);
    c.globalCompositeOperation = 'source-over';
    return t;
  }

  private paperGrain(): HTMLCanvasElement {
    if (this.grain) return this.grain;
    const g = ensure(null, 128, 128);
    const c = g.getContext('2d')!;
    const rnd = seededRandom(77);
    for (let i = 0; i < 900; i++) {
      const v = rnd() < 0.5 ? 0 : 255;
      c.fillStyle = `rgba(${v},${v},${v},${0.015 + rnd() * 0.02})`;
      c.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
    }
    this.grain = g;
    return g;
  }

  /**
   * art（透明背景の絵）を段ボール切り抜きとして dst に描く。dst はクリアしてから呼ぶこと。
   */
  public compose(dst: CanvasRenderingContext2D, art: HTMLCanvasElement, style: CardboardStyle, holes: ReadonlyArray<CardboardHole> = []): void {
    const outer = style.margin + style.rim;
    dst.save();
    dst.setTransform(1, 0, 0, 1, 0, 0);
    // 側面（厚み）：切り口色のシルエットを下へずらして積む
    if (style.thickness > 0) {
      const side = this.silhouette(art, outer, KRAFT.side);
      const steps = Math.max(1, Math.round(style.thickness));
      for (let i = steps; i >= 1; i--) dst.drawImage(side, 0, i);
    }
    // 切り口（段ボールの茶色）
    dst.drawImage(this.silhouette(art, outer, KRAFT.edge), 0, 0);
    // 白フチ
    dst.drawImage(this.silhouette(art, style.margin, KRAFT.paper), 0, 0);
    // 絵
    dst.drawImage(art, 0, 0);
    // 印刷紙の粒子（絵と白フチの上だけ）
    dst.globalCompositeOperation = 'source-atop';
    const pat = dst.createPattern(this.paperGrain(), 'repeat');
    if (pat) {
      dst.fillStyle = pat;
      dst.fillRect(0, 0, art.width, art.height);
    }
    dst.globalCompositeOperation = 'source-over';
    dst.restore();
    for (const h of holes) this.punch(dst, h);
  }

  /** 穴・切れ目を開ける（周りの紙のしわ影と、断面の段ボールの波も描く） */
  public punch(dst: CanvasRenderingContext2D, h: CardboardHole): void {
    dst.save();
    dst.setTransform(1, 0, 0, 1, 0, 0);
    dst.globalCompositeOperation = 'source-atop';
    // しわの影
    const g = dst.createRadialGradient(h.x, h.y, h.r * 0.6, h.x, h.y, h.r * 2.1);
    g.addColorStop(0, 'rgba(40, 24, 10, 0.45)');
    g.addColorStop(1, 'rgba(40, 24, 10, 0)');
    dst.fillStyle = g;
    dst.fillRect(h.x - h.r * 2.2, h.y - h.r * 2.2, h.r * 4.4, h.r * 4.4);
    // しわの筋
    const rnd = seededRandom(h.seed);
    dst.strokeStyle = 'rgba(60, 36, 16, 0.35)';
    dst.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) {
      const a = rnd() * Math.PI * 2;
      const r0 = h.r * 1.05;
      const r1 = h.r * (1.6 + rnd() * 0.8);
      dst.beginPath();
      dst.moveTo(h.x + Math.cos(a) * r0, h.y + Math.sin(a) * r0);
      dst.lineTo(h.x + Math.cos(a + 0.2) * r1, h.y + Math.sin(a + 0.2) * r1);
      dst.stroke();
    }
    if (h.kind === 'pierce') {
      // 断面（波打つ中芯が見える茶色の輪）
      dst.fillStyle = KRAFT.edge;
      jaggedPath(dst, h.x, h.y, h.r * 1.22, h.seed, 0.22);
      dst.fill();
      dst.strokeStyle = KRAFT.flute;
      dst.lineWidth = 1;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        dst.beginPath();
        dst.moveTo(h.x + Math.cos(a) * h.r * 0.98, h.y + Math.sin(a) * h.r * 0.98);
        dst.lineTo(h.x + Math.cos(a) * h.r * 1.18, h.y + Math.sin(a) * h.r * 1.18);
        dst.stroke();
      }
      dst.globalCompositeOperation = 'destination-out';
      jaggedPath(dst, h.x, h.y, h.r, h.seed + 1, 0.3);
      dst.fill();
    } else {
      // 刺さった切れ目（定規の断面の形）
      dst.translate(h.x, h.y);
      dst.rotate(h.angle);
      dst.fillStyle = KRAFT.edge;
      dst.fillRect(-h.r * 1.25, -h.r * 0.42, h.r * 2.5, h.r * 0.84);
      dst.globalCompositeOperation = 'destination-out';
      dst.fillRect(-h.r, -h.r * 0.22, h.r * 2, h.r * 0.44);
    }
    dst.restore();
  }

  /** 段ボールの裏・断面用：dst の不透明部分をクラフト色一色に塗る（厚みの層に使う） */
  public static tintAsKraft(dst: CanvasRenderingContext2D, from: HTMLCanvasElement, color: string = KRAFT.edge): void {
    dst.save();
    dst.setTransform(1, 0, 0, 1, 0, 0);
    dst.clearRect(0, 0, from.width, from.height);
    dst.drawImage(from, 0, 0);
    dst.globalCompositeOperation = 'source-in';
    dst.fillStyle = color;
    dst.fillRect(0, 0, from.width, from.height);
    dst.restore();
  }
}
