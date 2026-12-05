import { seededRandom } from './SeededNoise';

/**
 * 【シリーズ共通 FX】段ボール切り抜き（ペラペラの段ボールにイラストを貼った見た目）
 *  透明背景に描いた絵（人物・手など）を受け取り、
 *   1) 段ボールの切り口（クラフト色の縁）
 *   2) 印刷シールの白フチ
 *   3) 絵そのもの（紙の粒子感つき）
 *  の順に重ねる。厚み（下にずらしたクラフトの側面）や、定規が貫通した穴・刺さった切れ目も開けられる。
 *  輪郭の膨張は縮小キャンバス上で「絵を周囲 8 方向にずらして重ね塗り」するので、毎フレーム呼んでも軽い。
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

const DIRS8 = Array.from({ length: 8 }, (_, i) => {
  const a = (i / 8) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)] as const;
});

/** 作業用キャンバス：必要な大きさまで広げるだけで縮めない（毎フレームの再確保を避ける） */
export function ensureAtLeast(c: HTMLCanvasElement | null, w: number, h: number): HTMLCanvasElement {
  const cv = c ?? document.createElement('canvas');
  if (cv.width < w || cv.height < h) {
    cv.width = Math.max(cv.width, Math.ceil(w));
    cv.height = Math.max(cv.height, Math.ceil(h));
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
  private small: HTMLCanvasElement | null = null;
  private edgeSil: HTMLCanvasElement | null = null;
  private paperSil: HTMLCanvasElement | null = null;

  /**
   * 輪郭の膨張は縮小キャンバス（silScale 倍）で行い、拡大して重ねる。
   * 合成の重さは「全画面の重ね描き 5 回＋縮小キャンバス上の 16 回」程度に抑えてある。
   */
  public constructor(private readonly silScale = 0.5) {}

  private dilate(target: HTMLCanvasElement, src: HTMLCanvasElement, sw: number, sh: number, radius: number, color: string): void {
    const c = target.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, sw + 2, sh + 2);
    c.save();
    c.beginPath();
    c.rect(0, 0, sw, sh);
    c.clip();
    c.drawImage(src, 0, 0, sw, sh, 0, 0, sw, sh);
    if (radius > 0.5) {
      for (const [dx, dy] of DIRS8) c.drawImage(src, 0, 0, sw, sh, dx * radius, dy * radius, sw, sh);
      for (const [dx, dy] of DIRS8) c.drawImage(src, 0, 0, sw, sh, dx * radius * 0.55, dy * radius * 0.55, sw, sh);
    }
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, sw, sh);
    c.restore();
    c.globalCompositeOperation = 'source-over';
  }

  /**
   * art（透明背景の絵）を段ボール切り抜きとして dst に描く。dst はクリアしてから呼ぶこと。
   */
  /**
   * @param w,h  art の左上から使う範囲（省略時は art 全体）。作業キャンバスを使い回すときに指定する
   */
  public compose(
    dst: CanvasRenderingContext2D,
    art: HTMLCanvasElement,
    style: CardboardStyle,
    holes: ReadonlyArray<CardboardHole> = [],
    w: number = art.width,
    h: number = art.height
  ): void {
    const k = this.silScale;
    const W = Math.min(w, art.width);
    const H = Math.min(h, art.height);
    const sw = Math.max(1, Math.round(W * k));
    const sh = Math.max(1, Math.round(H * k));
    const small = (this.small = ensureAtLeast(this.small, sw + 2, sh + 2));
    const edge = (this.edgeSil = ensureAtLeast(this.edgeSil, sw + 2, sh + 2));
    const paper = (this.paperSil = ensureAtLeast(this.paperSil, sw + 2, sh + 2));
    const sc = small.getContext('2d')!;
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.clearRect(0, 0, sw + 2, sh + 2);
    sc.drawImage(art, 0, 0, W, H, 0, 0, sw, sh);
    this.dilate(edge, small, sw, sh, (style.margin + style.rim) * k, KRAFT.edge);
    this.dilate(paper, small, sw, sh, style.margin * k, KRAFT.paper);

    dst.save();
    dst.setTransform(1, 0, 0, 1, 0, 0);
    dst.imageSmoothingEnabled = true;
    if (style.thickness > 0) {
      // 側面（厚み）：切り口のシルエットを下へずらし、暗く重ねる
      dst.globalAlpha = 0.85;
      dst.drawImage(edge, 0, 0, sw, sh, 0, style.thickness, W, H);
      dst.drawImage(edge, 0, 0, sw, sh, 0, style.thickness * 0.5, W, H);
      dst.globalAlpha = 1;
    }
    dst.drawImage(edge, 0, 0, sw, sh, 0, 0, W, H);
    dst.drawImage(paper, 0, 0, sw, sh, 0, 0, W, H);
    dst.drawImage(art, 0, 0, W, H, 0, 0, W, H);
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
