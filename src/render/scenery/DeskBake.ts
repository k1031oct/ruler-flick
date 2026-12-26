import type { StageConfig } from '../../data/StageData';
import type { SpatialPacketGrid } from '../../core/SpatialPacketGrid';
import { seededRandom } from '../fx/SeededNoise';
import { deskFlip, deskMaterialKind, sceneryImage } from './SceneryAssets';

type Ctx = CanvasRenderingContext2D;

/** 写実的な天板画像を敷く。まだ読み込めていなければ false（呼び出し側が従来の模様を描く） */
export function paintDeskPhoto(ctx: Ctx, w: number, h: number, stage: StageConfig): boolean {
  const img = sceneryImage(`desk_${deskMaterialKind(stage.theme)}`);
  if (!img) return false;
  const f = deskFlip(stage.stageNumber);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(f.x ? w : 0, f.y ? h : 0);
  ctx.scale(f.x ? -1 : 1, f.y ? -1 : 1);
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();
  const tint = stage.theme === 'sunbeam' ? '#f0c49a' : stage.theme === 'window' ? '#e8dcca' : null;
  if (tint) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  return true;
}

/** パケット場のマスクをなめらかに引き伸ばした canvas（alpha = 量）を作る */
function maskCanvas(grid: SpatialPacketGrid, w: number, h: number, value: (i: number) => number, blurCells: number): HTMLCanvasElement | null {
  let any = false;
  const small = document.createElement('canvas');
  small.width = grid.cols;
  small.height = grid.rows;
  const sx = small.getContext('2d');
  if (!sx || typeof sx.createImageData !== 'function') return null;
  const im = sx.createImageData(grid.cols, grid.rows);
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const v = value(r * grid.cols + c);
      if (v <= 0) continue;
      any = true;
      const o = ((grid.rows - 1 - r) * grid.cols + c) * 4;
      im.data[o] = im.data[o + 1] = im.data[o + 2] = 255;
      im.data[o + 3] = Math.round(v * 255);
    }
  }
  if (!any) return null;
  sx.putImageData(im, 0, 0);
  const out = document.createElement('canvas');
  out.width = Math.round(w);
  out.height = Math.round(h);
  const ox = out.getContext('2d')!;
  ox.imageSmoothingQuality = 'high';
  ox.filter = `blur(${(blurCells * w) / grid.cols}px)`;
  ox.drawImage(small, 0, 0, out.width, out.height);
  return out;
}

/** きな粉・チョーク粉：薄く積もった粉。中心ほど濃く、外側は粒がまばらに散る */
export function paintPowder(ctx: Ctx, w: number, h: number, grid: SpatialPacketGrid, seed: number): void {
  for (const kind of [1, 2] as const) {
    const mask = maskCanvas(grid, w, h, (i) => (grid.powderMask[i] === kind ? 1 : 0), 3.2);
    if (!mask) continue;
    const mx = mask.getContext('2d')!;
    const im = mx.getImageData(0, 0, mask.width, mask.height);
    const d = im.data;
    const rnd = seededRandom(seed + kind * 97);
    // むら（指でならした筋と溜まり）
    const k1 = 0.012 + rnd() * 0.004;
    const k2 = 0.021 + rnd() * 0.006;
    const [cr, cg, cb] = kind === 2 ? [246, 243, 240] : [238, 206, 128];
    for (let y = 0, o = 0; y < mask.height; y++) {
      for (let x = 0; x < mask.width; x++, o += 4) {
        const a = d[o + 3] / 255;
        if (a <= 0.004) continue;
        const clump = 0.5 + 0.25 * Math.sin(x * k1 + Math.sin(y * k2) * 2.2) + 0.25 * Math.sin(y * k2 * 1.3 + Math.sin(x * k1 * 1.7) * 1.9);
        const amount = a * (0.45 + 0.75 * clump);
        const g = rnd();
        // 粒が乗る確率 = 量。乗った粒は明暗のばらつきを持つ
        const on = g < amount * 0.92;
        const shade = 0.8 + rnd() * 0.28;
        d[o] = cr * shade;
        d[o + 1] = cg * shade;
        d[o + 2] = cb * shade;
        d[o + 3] = Math.min(255, (on ? 185 : 0) + amount * (kind === 2 ? 70 : 120));
      }
    }
    mx.putImageData(im, 0, 0);
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.drawImage(mask, 0, 0, w, h);
    ctx.restore();
  }
}

/** こぼれた薬品：縁に成分が濃く残った、乾きかけの染み */
export function paintChemStains(ctx: Ctx, w: number, h: number, grid: SpatialPacketGrid, seed: number): void {
  const mask = maskCanvas(grid, w, h, (i) => (grid.chemMask[i] === 1 ? 1 : 0), 1.5);
  if (!mask) return;
  const mx = mask.getContext('2d')!;
  const im = mx.getImageData(0, 0, mask.width, mask.height);
  const d = im.data;
  const rnd = seededRandom(seed + 311);
  const p = [rnd() * 6, rnd() * 6, rnd() * 6];
  const bump = (v: number, c: number, s: number): number => Math.exp(-(((v - c) / s) ** 2));
  for (let y = 0, o = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++, o += 4) {
      let a = d[o + 3] / 255;
      if (a <= 0.01) continue;
      // 縁を不規則にゆらす
      a += 0.13 * Math.sin(x * 0.045 + p[0] + Math.sin(y * 0.06) * 1.6) * Math.sin(y * 0.052 + p[1]) + 0.05 * Math.sin(x * 0.17 + y * 0.13 + p[2]);
      const body = Math.max(0, Math.min(1, (a - 0.42) / 0.1));
      const rim = bump(a, 0.5, 0.055);
      const inner = bump(a, 0.78, 0.05) * 0.4;
      const grit = 0.88 + rnd() * 0.24;
      d[o] = (150 + 75 * rim) * grit;
      d[o + 1] = (178 + 60 * rim) * grit;
      d[o + 2] = (92 + 70 * rim) * grit;
      d[o + 3] = 255 * Math.min(0.85, body * 0.34 + rim * 0.55 + inner * body);
    }
  }
  mx.putImageData(im, 0, 0);
  ctx.drawImage(mask, 0, 0, w, h);
}

/** 彫刻刀の溝：両端が細い V 字。光の当たる斜面と影の斜面、めくれた縁を描き分ける */
export function paintGouge(ctx: Ctx, sx: number, sy: number, ex: number, ey: number, width: number, seed: number, metal: boolean): void {
  const len = Math.hypot(ex - sx, ey - sy) || 1;
  const ux = (ex - sx) / len;
  const uy = (ey - sy) / len;
  // 法線は画面の下向き側に揃える（光は左上から）
  let nx = -uy;
  let ny = ux;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const rnd = seededRandom(seed);
  const N = 28;
  const half: number[] = [];
  const mid: number[] = [];
  const bow = (rnd() - 0.5) * width * 1.6;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    half.push(width * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.03)), 0.55) * (0.86 + rnd() * 0.28));
    mid.push(Math.sin(t * Math.PI) * bow + (rnd() - 0.5) * width * 0.08);
  }
  const strip = (a: number, b: number, fill: string): void => {
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const s = (i / N) * len;
      const k = mid[i] + half[i] * a;
      ctx.lineTo(sx + ux * s + nx * k, sy + uy * s + ny * k);
    }
    for (let i = N; i >= 0; i--) {
      const s = (i / N) * len;
      const k = mid[i] + half[i] * b;
      ctx.lineTo(sx + ux * s + nx * k, sy + uy * s + ny * k);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  ctx.save();
  ctx.lineJoin = 'round';
  if (metal) {
    strip(-1.35, 1.45, 'rgba(255, 255, 255, 0.28)');
    strip(-1, 1, 'rgba(92, 100, 110, 0.9)');
    strip(-1, 0.05, 'rgba(38, 44, 52, 0.9)');
    strip(0.5, 1, 'rgba(214, 224, 232, 0.75)');
  } else {
    strip(-1.4, 1.5, 'rgba(70, 38, 14, 0.22)');
    strip(-1, 1, 'rgba(150, 96, 50, 1)');
    strip(-1, 0.1, 'rgba(70, 37, 15, 0.95)');
    strip(-0.35, 0.12, 'rgba(38, 18, 6, 0.75)');
    strip(0.55, 1, 'rgba(226, 184, 128, 0.85)');
    // 溝に沿った繊維の筋
    for (let k = 0; k < 5; k++) {
      const off = -0.7 + k * 0.32;
      ctx.strokeStyle = k % 2 ? 'rgba(30, 14, 4, 0.35)' : 'rgba(240, 206, 158, 0.28)';
      ctx.lineWidth = Math.max(0.5, width * 0.05);
      ctx.beginPath();
      const i0 = 3 + Math.floor(rnd() * 6);
      const i1 = N - 3 - Math.floor(rnd() * 6);
      for (let i = i0; i <= i1; i++) {
        const s = (i / N) * len;
        const v = mid[i] + half[i] * off;
        ctx.lineTo(sx + ux * s + nx * v, sy + uy * s + ny * v);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}
