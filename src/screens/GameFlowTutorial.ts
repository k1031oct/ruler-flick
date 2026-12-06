import { OWNER_ACCENT } from '../data/StationeryCatalog';
import { SERIES_COLORS, SERIES_FONTS, chalkRoundRect } from '../ui/SeriesShell';
import type { RegisterHitFn } from './TutorialOverlay';

/**
 * 【V3.4】「1ゲームの流れ」チュートリアル。
 * 先攻後攻ルーレット → 文房具を置く → 弾く → 交代 → 落としたら勝ち → 結果、を 1 ページずつ
 * 小さな動く図解と短い文章で説明する（黒板×段ボールのシリーズ調）。
 */

interface FlowPage {
  readonly title: string;
  readonly lines: ReadonlyArray<string>;
  readonly draw: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number) => void;
}

const KRAFT = '#c9a36b';
const KRAFT_DARK = '#9c7745';
const DESK = '#b98a55';
const DESK_EDGE = '#7a5530';

function deskTop(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = DESK_EDGE;
  chalkRoundRect(ctx, x, y + 6, w, h, 8);
  ctx.fill();
  ctx.fillStyle = DESK;
  chalkRoundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90, 60, 30, 0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(x + 10, y + (h / 6) * i);
    ctx.bezierCurveTo(x + w * 0.3, y + (h / 6) * i - 3, x + w * 0.7, y + (h / 6) * i + 3, x + w - 10, y + (h / 6) * i);
    ctx.stroke();
  }
}

function ruler(ctx: CanvasRenderingContext2D, cx: number, cy: number, len: number, yaw: number, color: string, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(yaw);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  chalkRoundRect(ctx, -len / 2 + 2, -len * 0.09 + 3, len, len * 0.18, 3);
  ctx.fill();
  ctx.fillStyle = color;
  chalkRoundRect(ctx, -len / 2, -len * 0.09, len, len * 0.18, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 10; i++) {
    const tx = -len / 2 + (len / 10) * i;
    ctx.beginPath();
    ctx.moveTo(tx, -len * 0.09);
    ctx.lineTo(tx, -len * 0.09 + (i % 5 === 0 ? len * 0.09 : len * 0.05));
    ctx.stroke();
  }
  ctx.restore();
}

function finger(ctx: CanvasRenderingContext2D, x: number, y: number, pressed: boolean): void {
  ctx.save();
  ctx.fillStyle = '#f1c9a5';
  ctx.strokeStyle = '#8a5a3c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(x, y, pressed ? 9 : 8, pressed ? 11 : 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fbe6d4';
  ctx.beginPath();
  ctx.ellipse(x, y - 4, 4.5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function arrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, width = 3): void {
  const a = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - Math.cos(a) * 8, y2 - Math.sin(a) * 8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(a - 0.45) * 13, y2 - Math.sin(a - 0.45) * 13);
  ctx.lineTo(x2 - Math.cos(a + 0.45) * 13, y2 - Math.sin(a + 0.45) * 13);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size = 13): void {
  ctx.save();
  ctx.font = `bold ${size}px ${SERIES_FONTS.sans}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

const ease = (u: number): number => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);

// ---------------------------------------------------------------------------
// 各ページの図解
// ---------------------------------------------------------------------------

function drawRoulettePage(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number): void {
  const cx = x + w / 2;
  const R = Math.min(w, h) * 0.32;
  const cy = y + h * 0.52;
  const cycle = t % 4.2;
  const spinU = Math.min(1, cycle / 2.6);
  const ang = -Math.PI / 2 - ease(spinU) * (Math.PI * 2 * 3 + Math.PI / 4) ;
  // 段ボールの厚み
  ctx.fillStyle = KRAFT_DARK;
  ctx.beginPath();
  ctx.arc(cx, cy + 6, R, 0, Math.PI * 2);
  ctx.fill();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a0 = ang + (i / n) * Math.PI * 2;
    const a1 = ang + ((i + 1) / n) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? OWNER_ACCENT.P1 : OWNER_ACCENT.P2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, a0, a1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = KRAFT;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.strokeStyle = KRAFT;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#d8b04a';
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.1, 0, Math.PI * 2);
  ctx.fill();
  // 上から刺さる鉛筆
  ctx.save();
  ctx.translate(cx, cy - R - 4);
  ctx.fillStyle = '#f5c518';
  ctx.fillRect(-5, -46, 10, 36);
  ctx.fillStyle = '#f0a3a3';
  ctx.fillRect(-5, -54, 10, 8);
  ctx.fillStyle = '#e8cfa0';
  ctx.beginPath();
  ctx.moveTo(-5, -10);
  ctx.lineTo(5, -10);
  ctx.lineTo(0, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // 「回す」ボタン
  const bw = 92;
  const bh = 28;
  const pressed = cycle < 0.25;
  ctx.fillStyle = pressed ? SERIES_COLORS.accentPrimary : SERIES_COLORS.bgPrimary;
  ctx.strokeStyle = SERIES_COLORS.accentPrimary;
  ctx.lineWidth = 2;
  chalkRoundRect(ctx, cx - bw / 2, y + h - bh - 4, bw, bh, 8);
  ctx.fill();
  ctx.stroke();
  label(ctx, '🎯 回す', cx, y + h - bh / 2 - 4, pressed ? SERIES_COLORS.bgPrimary : SERIES_COLORS.accentPrimary, 13);
  if (cycle > 2.7) {
    ctx.save();
    ctx.translate(cx + R * 0.95, cy - R * 0.75);
    ctx.rotate(-0.12);
    ctx.fillStyle = '#fbf6ea';
    ctx.strokeStyle = SERIES_COLORS.accentDanger;
    ctx.lineWidth = 2.5;
    chalkRoundRect(ctx, -46, -16, 92, 32, 4);
    ctx.fill();
    ctx.stroke();
    label(ctx, 'あなたが先攻！', 0, 0, SERIES_COLORS.accentDanger, 12);
    ctx.restore();
  }
}

function drawDraftPage(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number): void {
  const dx = x + w * 0.08;
  const dw = w * 0.84;
  const dy = y + h * 0.08;
  const dh = h * 0.6;
  deskTop(ctx, dx, dy, dw, dh);
  // 自陣（手前半分）を薄く示す
  ctx.fillStyle = 'rgba(77, 171, 247, 0.18)';
  chalkRoundRect(ctx, dx + 6, dy + dh / 2, dw - 12, dh / 2 - 6, 6);
  ctx.fill();
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.moveTo(dx + 8, dy + dh / 2);
  ctx.lineTo(dx + dw - 8, dy + dh / 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ruler(ctx, dx + dw * 0.5, dy + dh * 0.82, dw * 0.28, 0, OWNER_ACCENT.P1);
  ruler(ctx, dx + dw * 0.5, dy + dh * 0.18, dw * 0.28, 0, OWNER_ACCENT.P2);
  // 候補トレイ（4 つ）
  const trayY = y + h * 0.78;
  const slotW = Math.min(56, w * 0.16);
  const gap = 10;
  const startX = x + w / 2 - (slotW * 4 + gap * 3) / 2;
  const colors = ['#e6e6e6', '#9ad1ff', '#f7d6a0', '#c8f0c8'];
  for (let i = 0; i < 4; i++) {
    const sx = startX + i * (slotW + gap);
    ctx.fillStyle = i === 1 ? SERIES_COLORS.bgElevated : SERIES_COLORS.bgPrimary;
    ctx.strokeStyle = i === 1 ? SERIES_COLORS.accentPrimary : SERIES_COLORS.borderChalk;
    ctx.lineWidth = 2;
    chalkRoundRect(ctx, sx, trayY, slotW, slotW * 0.7, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colors[i];
    chalkRoundRect(ctx, sx + slotW * 0.25, trayY + slotW * 0.17, slotW * 0.5, slotW * 0.36, 4);
    ctx.fill();
  }
  // 選んだ文房具が自陣へ移動して置かれる
  const u = ease(((t % 3.2) - 0.4) / 1.4);
  const fromX = startX + (slotW + gap) + slotW / 2;
  const fromY = trayY + slotW * 0.35;
  const toX = dx + dw * 0.3;
  const toY = dy + dh * 0.62;
  const px = fromX + (toX - fromX) * u;
  const py = fromY + (toY - fromY) * u - Math.sin(u * Math.PI) * 30;
  ctx.fillStyle = colors[1];
  ctx.strokeStyle = '#3b6e99';
  ctx.lineWidth = 1.5;
  chalkRoundRect(ctx, px - 16, py - 10, 32, 20, 4);
  ctx.fill();
  ctx.stroke();
  finger(ctx, px + 10, py + 12, u > 0.95);
}

function drawFlickPage(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number): void {
  const dx = x + w * 0.06;
  const dw = w * 0.88;
  const dy = y + h * 0.06;
  const dh = h * 0.84;
  deskTop(ctx, dx, dy, dw, dh);
  const cycle = t % 3.6;
  const rx = dx + dw * 0.5;
  const ry = dy + dh * 0.72;
  const len = dw * 0.36;
  ruler(ctx, rx, dy + dh * 0.2, len * 0.9, 0.2, OWNER_ACCENT.P2);
  if (cycle < 2.0) {
    // 押さえて、飛ばしたい方向の反対へ引っぱる
    const pull = ease(Math.max(0, cycle - 0.4) / 1.4);
    ruler(ctx, rx, ry, len, 0, OWNER_ACCENT.P1);
    const ax = rx + len * 0.3;
    const fx = ax - pull * 10;
    const fy = ry + pull * 44;
    if (pull > 0.05) {
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax, ry);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      ctx.restore();
      arrow(ctx, ax, ry - 6, ax + pull * 10, ry - 6 - pull * 70, SERIES_COLORS.accentPrimary, 3.5);
    }
    finger(ctx, fx, fy, true);
    label(ctx, '引っぱって…', rx - len * 0.45, ry + 34, '#3a2a18', 13);
  } else {
    // 離すと飛ぶ（端をつまんだので回りながら）
    const u = ease((cycle - 2.0) / 1.2);
    ruler(ctx, rx + u * 10, ry - u * dh * 0.42, len, u * 1.6, OWNER_ACCENT.P1);
    for (let i = 1; i <= 3; i++) {
      ruler(ctx, rx + u * 10 * (1 - i * 0.12), ry - u * dh * 0.42 * (1 - i * 0.12), len, u * 1.6 * (1 - i * 0.12), OWNER_ACCENT.P1, 0.12);
    }
    label(ctx, 'はなす！', rx + len * 0.55, ry + 6, '#3a2a18', 14);
  }
}

function drawTurnsPage(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number): void {
  const dx = x + w * 0.06;
  const dw = w * 0.88;
  const dy = y + h * 0.14;
  const dh = h * 0.72;
  deskTop(ctx, dx, dy, dw, dh);
  const cycle = t % 4.0;
  const mine = cycle < 2.0;
  const u = ease(((cycle % 2.0) - 0.3) / 1.0);
  const len = dw * 0.26;
  const p1x = dx + dw * 0.32;
  const p1y = dy + dh * 0.78;
  const p2x = dx + dw * 0.66;
  const p2y = dy + dh * 0.22;
  // 自分：中央寄りへ前進 → 相手：こちらへ向けて弾き返す（重ならない位置で止まる）
  const p1ex = dx + dw * 0.4;
  const p1ey = dy + dh * 0.62;
  if (mine) {
    ruler(ctx, p2x, p2y, len, 0.3, OWNER_ACCENT.P2);
    ruler(ctx, p1x + (p1ex - p1x) * u, p1y + (p1ey - p1y) * u, len, u * 0.35, OWNER_ACCENT.P1);
  } else {
    ruler(ctx, p1ex, p1ey, len, 0.35, OWNER_ACCENT.P1);
    ruler(ctx, p2x - u * dw * 0.06, p2y + u * dh * 0.16, len, 0.3 - u * 0.4, OWNER_ACCENT.P2);
    if (u > 0.1 && u < 0.9) arrow(ctx, p2x - dw * 0.02, p2y + 14, p2x - dw * 0.1, p2y + dh * 0.28, 'rgba(255,255,255,0.7)', 2.5);
  }
  // 手番の表示
  const tagW = 120;
  ctx.fillStyle = mine ? OWNER_ACCENT.P1 : OWNER_ACCENT.P2;
  chalkRoundRect(ctx, x + w / 2 - tagW / 2, y + 2, tagW, 24, 12);
  ctx.fill();
  label(ctx, mine ? 'あなたの番' : '相手の番', x + w / 2, y + 14, '#1b1b1b', 13);
  if ((cycle % 2.0) > 1.5) label(ctx, '止まったら交代', x + w / 2, y + h - 10, SERIES_COLORS.textSecondary, 12);
}

function drawFallPage(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number): void {
  const dx = x + w * 0.1;
  const dw = w * 0.6;
  const dy = y + h * 0.16;
  const dh = h * 0.66;
  deskTop(ctx, dx, dy, dw, dh);
  const cycle = t % 3.8;
  const u = ease((cycle - 0.3) / 1.0);
  const len = dw * 0.4;
  // 自分の定規が相手に当たり、相手が机の外へ
  const hitX = dx + dw * 0.62;
  const p1x = dx + dw * 0.28 + u * (dw * 0.22);
  ruler(ctx, p1x, dy + dh * 0.62 - u * dh * 0.18, len, -0.2, OWNER_ACCENT.P1);
  const v = ease((cycle - 1.1) / 1.3);
  const fall = Math.max(0, cycle - 1.9);
  const p2x = hitX + v * dw * 0.55;
  const p2y = dy + dh * 0.38 + fall * fall * 90;
  ruler(ctx, p2x, p2y, len * 0.9, 0.4 + v * 1.2, OWNER_ACCENT.P2, Math.max(0, 1 - fall * 0.5));
  if (cycle > 2.2) {
    ctx.save();
    ctx.translate(x + w * 0.83, y + h * 0.3);
    ctx.rotate(-0.15);
    ctx.strokeStyle = SERIES_COLORS.accentDanger;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0.3, Math.PI * 1.9);
    ctx.stroke();
    label(ctx, '勝ち！', 0, 0, SERIES_COLORS.accentDanger, 16);
    ctx.restore();
  }
}

function drawResultPage(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number): void {
  const cx = x + w / 2;
  // 成績表（段ボールのカード）
  const cw = Math.min(w * 0.78, 300);
  const ch = h * 0.62;
  const cy = y + h * 0.1;
  ctx.fillStyle = KRAFT_DARK;
  chalkRoundRect(ctx, cx - cw / 2 + 4, cy + 5, cw, ch, 10);
  ctx.fill();
  ctx.fillStyle = '#fbf6ea';
  chalkRoundRect(ctx, cx - cw / 2, cy, cw, ch, 10);
  ctx.fill();
  label(ctx, 'ラウンド', cx - cw * 0.22, cy + 26, '#5a4a38', 13);
  const won = Math.min(2, Math.floor((t % 4) / 1.1));
  for (let i = 0; i < 2; i++) {
    ctx.strokeStyle = SERIES_COLORS.accentDanger;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx + cw * 0.08 + i * 34, cy + 26, 11, 0, Math.PI * 2);
    ctx.stroke();
    if (i < won) {
      ctx.fillStyle = SERIES_COLORS.accentDanger;
      ctx.beginPath();
      ctx.arc(cx + cw * 0.08 + i * 34, cy + 26, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const pts = won >= 2 ? '+100 PT' : '';
  label(ctx, pts, cx, cy + ch * 0.52, '#2c7a52', 22);
  label(ctx, won >= 2 ? '次の話へ進める！' : '', cx, cy + ch * 0.78, '#5a4a38', 13);
  // 購買部への矢印
  ctx.fillStyle = SERIES_COLORS.bgPrimary;
  ctx.strokeStyle = SERIES_COLORS.accentPrimary;
  ctx.lineWidth = 2;
  chalkRoundRect(ctx, cx - 70, y + h - 40, 140, 30, 9);
  ctx.fill();
  ctx.stroke();
  label(ctx, '🏫 購買部で強化', cx, y + h - 25, SERIES_COLORS.accentPrimary, 13);
}

const PAGES: ReadonlyArray<FlowPage> = [
  {
    title: '先攻・後攻を決める',
    lines: ['試合が始まるとルーレットが出ます。', '「回す」を押して、止まったときに', '鉛筆が刺さっているマスの人が先攻です。'],
    draw: drawRoulettePage
  },
  {
    title: '文房具を置く',
    lines: ['ドラフトありのルールでは、4つの候補から', '1つ選んで自分の陣地（手前側）に置きます。', '盾にしたり、ジャンプ台にしたり。', '置けたら「準備OK」で試合開始。'],
    draw: drawDraftPage
  },
  {
    title: '定規を弾く',
    lines: ['自分の定規を押さえて、飛ばしたい方向の', '反対へ引っぱり、指を離すと飛びます。', '強く引くほど遠くへ。端をつまむと回転、', '真ん中をつまむと真っすぐ飛びます。'],
    draw: drawFlickPage
  },
  {
    title: '交代で弾き合う',
    lines: ['机の上の物が全部止まったら、相手の番。', '相手も狙ってくるので、机の端に', '残らないように位置取りも大切です。'],
    draw: drawTurnsPage
  },
  {
    title: '机から落としたら勝ち',
    lines: ['相手の定規を机の外へ落とせばラウンド勝ち。', '自分の定規が落ちたら負けです。', '「王様護衛」ルールでは、王冠つきの', '消しゴム（王様）を落とされた方が負け。'],
    draw: drawFallPage
  },
  {
    title: '勝敗と、その次',
    lines: ['決められたラウンド数を先に取れば勝利。', 'ポイント（PT）がもらえて、次の話へ進めます。', 'PT は購買部で新しい文房具に使えます。', 'リプレイや GIF で名場面も共有できます。'],
    draw: drawResultPage
  }
];

export const GAME_FLOW_PAGE_COUNT = PAGES.length;

/**
 * 流れチュートリアルの本文とページ送りを描く（モーダルの枠とタブは TutorialOverlay 側）
 */
export function drawGameFlowTutorial(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  page: number,
  clock: number,
  registerHit: RegisterHitFn
): void {
  const idx = Math.max(0, Math.min(PAGES.length - 1, page));
  const p = PAGES[idx];
  const narrow = w < 560;

  // 図解（左） / 文章（右）。狭い画面では上下に並べる
  const navH = 52;
  const bodyH = h - navH;
  const illW = narrow ? w : w * 0.5;
  const illH = narrow ? bodyH * 0.55 : bodyH;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  chalkRoundRect(ctx, x, y, illW, illH, 12);
  ctx.fill();
  ctx.beginPath();
  chalkRoundRect(ctx, x, y, illW, illH, 12);
  ctx.clip();
  p.draw(ctx, x + 8, y + 8, illW - 16, illH - 16, clock);
  ctx.restore();

  const tx = narrow ? x + 8 : x + illW + 26;
  const ty = narrow ? y + illH + 14 : y + 12;
  const tw = narrow ? w - 16 : w - illW - 34;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = SERIES_COLORS.accentPrimary;
  ctx.font = `bold 13px ${SERIES_FONTS.mono}`;
  ctx.fillText(`STEP ${idx + 1} / ${PAGES.length}`, tx, ty);
  ctx.fillStyle = SERIES_COLORS.textPrimary;
  const titleSize = narrow ? 19 : 24;
  ctx.font = `bold ${titleSize}px ${SERIES_FONTS.sans}`;
  ctx.fillText(p.title, tx, ty + 22);
  ctx.strokeStyle = SERIES_COLORS.accentPrimary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx, ty + 30 + titleSize);
  ctx.lineTo(tx + Math.min(tw, 220), ty + 30 + titleSize);
  ctx.stroke();
  const lineSize = narrow ? 13 : 15;
  ctx.font = `${lineSize}px ${SERIES_FONTS.sans}`;
  ctx.fillStyle = SERIES_COLORS.textPrimary;
  p.lines.forEach((line, i) => {
    ctx.fillText(line, tx, ty + 44 + titleSize + i * (lineSize + 11), tw);
  });
  ctx.restore();

  // ページ送り：◀ 前へ ・ ● ● ○ ・ 次へ ▶ （最後は「はじめる」）
  const ny = y + h - navH + 10;
  const bw = 112;
  const bh = 38;
  const cx = x + w / 2;
  const prevX = cx - bw - 90;
  const nextX = cx + 90;
  const isFirst = idx === 0;
  const isLast = idx === PAGES.length - 1;

  ctx.save();
  ctx.globalAlpha = isFirst ? 0.35 : 1;
  ctx.fillStyle = SERIES_COLORS.bgPrimary;
  ctx.strokeStyle = SERIES_COLORS.borderChalkStrong;
  ctx.lineWidth = 1.5;
  chalkRoundRect(ctx, prevX, ny, bw, bh, 10);
  ctx.fill();
  ctx.stroke();
  label(ctx, '◀ 前へ', prevX + bw / 2, ny + bh / 2, SERIES_COLORS.textPrimary, 14);
  ctx.restore();
  if (!isFirst) registerHit(prevX, ny, bw, bh, { type: 'TUTORIAL_FLOW_PAGE', delta: -1 });

  for (let i = 0; i < PAGES.length; i++) {
    ctx.fillStyle = i === idx ? SERIES_COLORS.accentPrimary : SERIES_COLORS.borderChalk;
    ctx.beginPath();
    ctx.arc(cx - (PAGES.length - 1) * 8 + i * 16, ny + bh / 2, i === idx ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = isLast ? SERIES_COLORS.accentSuccess : SERIES_COLORS.accentPrimary;
  chalkRoundRect(ctx, nextX, ny, bw, bh, 10);
  ctx.fill();
  label(ctx, isLast ? 'はじめる ▶' : '次へ ▶', nextX + bw / 2, ny + bh / 2, SERIES_COLORS.bgPrimary, 14);
  registerHit(nextX, ny, bw, bh, isLast ? { type: 'CLOSE_MODAL' } : { type: 'TUTORIAL_FLOW_PAGE', delta: 1 });
}
