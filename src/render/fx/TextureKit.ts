import { seededRandom } from './SeededNoise';

/**
 * 【シリーズ共通 FX】プロシージャル質感テクスチャ焼き込みキット
 *  ・黒板スレート背景（黒板消しの拭き跡・チョーク粉・薄く残った板書の落書き・周辺減光）
 *  ・木目天板（板目・節・導管・継ぎ目・ツヤ）
 *  ・紙/粉ノイズ（細かい粒子）
 * すべて画像素材を使わず Canvas 2D だけで描き、オフスクリーンに一度だけ焼き込む。
 * 毎フレームは drawImage 1回で済むため、重い描画は解像度変更・ステージ切替時のみ。
 */

export function createOffscreen(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('offscreen 2D context unavailable');
  return { canvas, ctx };
}

/**
 * 細かい粒子ノイズ（紙の繊維・粉・ホコリ）を散らす
 * @param density 1px² あたりの粒の数（0.002〜0.02 程度）
 */
export function sprinkleGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  density: number,
  light: string,
  dark: string,
  maxSize = 1.6
): void {
  const rnd = seededRandom(seed);
  const count = Math.min(60000, Math.floor(w * h * density));
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const s = 0.5 + rnd() * maxSize;
    ctx.globalAlpha = 0.25 + rnd() * 0.75;
    ctx.fillStyle = rnd() < 0.5 ? light : dark;
    ctx.fillRect(x, y, s, s);
  }
  ctx.restore();
}

/** 周辺減光（ビネット）。焼き込みにも毎フレーム描画にも使える */
export function drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number, strength: number, color = '0,0,0'): void {
  if (strength <= 0) return;
  const g = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.32, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.56);
  g.addColorStop(0, `rgba(${color},0)`);
  g.addColorStop(1, `rgba(${color},${strength})`);
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export interface ChalkboardPalette {
  readonly center: string;
  readonly base: string;
  readonly edge: string;
}

/**
 * 黒板スレート背景を焼き込む（w,h は論理px、scale はデバイス解像度倍率）
 */
export function bakeChalkboardBackdrop(w: number, h: number, scale: number, seed: number, pal: ChalkboardPalette): HTMLCanvasElement {
  const { canvas, ctx } = createOffscreen(w * scale, h * scale);
  ctx.scale(scale, scale);
  const rnd = seededRandom(seed);

  // 1) ベースの深緑グラデーション
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 60, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  bg.addColorStop(0, pal.center);
  bg.addColorStop(0.55, pal.base);
  bg.addColorStop(1, pal.edge);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 2) 黒板消しで横に拭いた跡（幅広・半透明の弧ストローク）
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 34; i++) {
    const y = rnd() * h;
    const x0 = rnd() * w * 0.4 - w * 0.1;
    const len = w * (0.35 + rnd() * 0.6);
    const sag = (rnd() - 0.5) * 60;
    ctx.strokeStyle = `rgba(230, 240, 232, ${0.006 + rnd() * 0.012})`;
    ctx.lineWidth = 70 + rnd() * 110;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo(x0 + len * 0.5, y + sag, x0 + len, y + (rnd() - 0.5) * 30);
    ctx.stroke();
  }
  // 拭き残しのスジ（細い平行線の束）
  for (let i = 0; i < 14; i++) {
    const y = rnd() * h;
    const x0 = rnd() * w;
    const len = 80 + rnd() * 220;
    const ang = (rnd() - 0.5) * 0.25;
    for (let k = 0; k < 5; k++) {
      ctx.strokeStyle = `rgba(240, 245, 238, ${0.02 + rnd() * 0.03})`;
      ctx.lineWidth = 0.8 + rnd() * 1.2;
      ctx.beginPath();
      const oy = k * 3.2;
      ctx.moveTo(x0, y + oy);
      ctx.lineTo(x0 + Math.cos(ang) * len, y + oy + Math.sin(ang) * len);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 3) 消し忘れた板書のうっすら残像（文字ゼロ原則に従い、図形・矢印・放物線のみ）
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 241, 234, 0.045)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  const doodles = 7;
  for (let i = 0; i < doodles; i++) {
    const cx = rnd() * w;
    const cy = rnd() * h;
    const s = 30 + rnd() * 60;
    const kind = Math.floor(rnd() * 4);
    ctx.beginPath();
    if (kind === 0) {
      // 放物線（投射の軌跡）
      ctx.moveTo(cx - s, cy + s * 0.5);
      ctx.quadraticCurveTo(cx, cy - s * 1.1, cx + s, cy + s * 0.5);
      ctx.moveTo(cx - s * 1.2, cy + s * 0.5);
      ctx.lineTo(cx + s * 1.2, cy + s * 0.5);
    } else if (kind === 1) {
      // 円と半径
      ctx.arc(cx, cy, s * 0.6, 0, Math.PI * 2);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + s * 0.6, cy);
    } else if (kind === 2) {
      // ベクトル矢印
      ctx.moveTo(cx - s, cy);
      ctx.lineTo(cx + s, cy - s * 0.4);
      ctx.lineTo(cx + s * 0.72, cy - s * 0.46);
      ctx.moveTo(cx + s, cy - s * 0.4);
      ctx.lineTo(cx + s * 0.8, cy - s * 0.18);
    } else {
      // 三角形（直角）
      ctx.moveTo(cx - s * 0.6, cy + s * 0.4);
      ctx.lineTo(cx + s * 0.6, cy + s * 0.4);
      ctx.lineTo(cx - s * 0.6, cy - s * 0.5);
      ctx.closePath();
    }
    ctx.stroke();
  }
  ctx.restore();

  // 4) 方眼の計器グリッド（以前の背景を踏襲・少しだけ手描きのゆらぎ）
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 241, 234, 0.03)';
  ctx.lineWidth = 1;
  const step = 48;
  for (let x = 0; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x + (rnd() - 0.5), 0);
    ctx.lineTo(x + (rnd() - 0.5) * 2, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y + (rnd() - 0.5));
    ctx.lineTo(w, y + (rnd() - 0.5) * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 5) チョーク粉のザラつき
  sprinkleGrain(ctx, w, h, seed + 11, 0.0045, 'rgba(240, 244, 236, 0.07)', 'rgba(0, 0, 0, 0.10)', 1.4);

  // 6) 黒板下部の粉受け溜まり（画面下端にうっすら白い粉）
  const dustG = ctx.createLinearGradient(0, h - 40, 0, h);
  dustG.addColorStop(0, 'rgba(244,241,234,0)');
  dustG.addColorStop(1, 'rgba(244,241,234,0.05)');
  ctx.fillStyle = dustG;
  ctx.fillRect(0, h - 40, w, 40);

  drawVignette(ctx, w, h, 0.45);
  return canvas;
}

export interface WoodTones {
  readonly light: string;
  readonly mid: string;
  readonly dark: string;
  /** 木目線（濃） */
  readonly grainDark: string;
  /** 木目線（明） */
  readonly grainLight: string;
  readonly knot: string;
}

export const WOOD_TONES: Record<'classic' | 'honey' | 'sunbeam', WoodTones> = {
  classic: {
    light: '#d4a670',
    mid: '#c39159',
    dark: '#a87843',
    grainDark: '92, 54, 22',
    grainLight: '255, 232, 195',
    knot: '96, 56, 24'
  },
  honey: {
    light: '#cc9f6b',
    mid: '#b88954',
    dark: '#9d6f3c',
    grainDark: '88, 50, 18',
    grainLight: '255, 228, 186',
    knot: '90, 50, 20'
  },
  sunbeam: {
    light: '#d08d52',
    mid: '#b8743c',
    dark: '#98592a',
    grainDark: '84, 40, 12',
    grainLight: '255, 220, 170',
    knot: '80, 36, 10'
  }
};

/**
 * 学校机の木目天板（合板の板目・節・導管・継ぎ目・使い込んだツヤ）を描く
 * @param pxPerCm 1cm あたりのピクセル数（焼き込み解像度込み）
 */
export function bakeWoodSurface(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pxPerCm: number,
  seed: number,
  tones: WoodTones
): void {
  const rnd = seededRandom(seed);

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, tones.light);
  grad.addColorStop(0.5, tones.mid);
  grad.addColorStop(1, tones.dark);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 板（プランク）ごとの色ムラ：横長の帯を3〜4枚
  const planks = 3 + Math.floor(rnd() * 2);
  const plankH = h / planks;
  for (let p = 0; p < planks; p++) {
    const tone = rnd();
    ctx.fillStyle = tone < 0.5 ? `rgba(${tones.grainDark}, ${0.03 + rnd() * 0.05})` : `rgba(${tones.grainLight}, ${0.03 + rnd() * 0.05})`;
    ctx.fillRect(0, p * plankH, w, plankH);
  }

  // 板目（年輪の波線）：ゆらぐサイン波を重ねる
  const lines = Math.max(40, Math.round(h / Math.max(3, pxPerCm * 0.55)));
  ctx.lineCap = 'round';
  for (let i = 0; i < lines; i++) {
    const yBase = (i / lines) * h + rnd() * 3;
    const amp = 2 + rnd() * pxPerCm * 0.6;
    const freq = 0.004 + rnd() * 0.01;
    const phase = rnd() * 10;
    const dark = rnd() < 0.62;
    ctx.strokeStyle = dark
      ? `rgba(${tones.grainDark}, ${0.06 + rnd() * 0.12})`
      : `rgba(${tones.grainLight}, ${0.05 + rnd() * 0.09})`;
    ctx.lineWidth = 0.6 + rnd() * 1.8;
    ctx.beginPath();
    const stepX = Math.max(6, w / 90);
    for (let x = -stepX; x <= w + stepX; x += stepX) {
      const y = yBase + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1 + phase * 1.7) * amp * 0.25;
      if (x <= -stepX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // 節（ノット）：楕円の同心リングと周囲の木目の回り込み
  const knots = 1 + Math.floor(rnd() * 3);
  for (let k = 0; k < knots; k++) {
    const kx = w * (0.1 + rnd() * 0.8);
    const ky = h * (0.1 + rnd() * 0.8);
    const kr = pxPerCm * (0.5 + rnd() * 0.8);
    ctx.fillStyle = `rgba(${tones.knot}, 0.42)`;
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr * 1.5, kr * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let ring = 1; ring <= 5; ring++) {
      ctx.strokeStyle = `rgba(${tones.grainDark}, ${0.22 - ring * 0.03})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(kx, ky, kr * 1.5 + ring * pxPerCm * 0.35, kr * 0.7 + ring * pxPerCm * 0.18, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 導管（細かい縦長の点＝木の毛穴）
  ctx.fillStyle = `rgba(${tones.grainDark}, 0.16)`;
  const pores = Math.min(9000, Math.floor((w * h) / 90));
  for (let i = 0; i < pores; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    ctx.fillRect(x, y, 1.6 + rnd() * 3.2, 0.7);
  }

  // 合板の継ぎ目（うっすら暗い線）
  for (let p = 1; p < planks; p++) {
    const y = p * plankH;
    ctx.fillStyle = `rgba(${tones.grainDark}, 0.16)`;
    ctx.fillRect(0, y - 0.6, w, 1.2);
    ctx.fillStyle = `rgba(${tones.grainLight}, 0.10)`;
    ctx.fillRect(0, y + 0.6, w, 1);
  }

  // 長年の使用で手が触れる中央付近のツヤと、四隅の手垢の暗がり
  const sheen = ctx.createRadialGradient(w * 0.42, h * 0.38, 4, w * 0.5, h * 0.5, Math.max(w, h) * 0.62);
  sheen.addColorStop(0, 'rgba(255, 246, 225, 0.16)');
  sheen.addColorStop(0.6, 'rgba(255, 246, 225, 0.02)');
  sheen.addColorStop(1, 'rgba(40, 20, 4, 0.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // 消しカス・鉛筆の粉のザラつき
  sprinkleGrain(ctx, w, h, seed + 5, 0.0016, 'rgba(255, 244, 220, 0.35)', 'rgba(60, 40, 20, 0.30)', 1.2);

  // 鉛筆の薄い落書き線（グラファイトのテカり）
  ctx.strokeStyle = 'rgba(70, 70, 80, 0.10)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 3; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      ctx.lineTo(x + (rnd() - 0.3) * pxPerCm * 4, y + (rnd() - 0.5) * pxPerCm * 2);
    }
    ctx.stroke();
  }
}

/**
 * 金属天板（ヘアライン）/ 実験台（耐薬品レジン）用の微細ノイズ
 */
export function bakeMetalHairline(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
  const rnd = seededRandom(seed);
  for (let y = 0; y < h; y += 1.5) {
    ctx.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.04 + rnd() * 0.1})` : `rgba(0,0,0,${0.02 + rnd() * 0.05})`;
    ctx.fillRect(0, y, w, 0.8);
  }
  sprinkleGrain(ctx, w, h, seed + 3, 0.001, 'rgba(255,255,255,0.4)', 'rgba(0,0,0,0.25)', 1);
}
