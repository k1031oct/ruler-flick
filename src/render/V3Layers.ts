import type { Vec2 } from '../data/StationeryCatalog';
import { chalkRoundRect, SERIES_COLORS, SERIES_FONTS } from '../ui/SeriesShell';
import type {
  DustMoteRenderState,
  LiveSpeechState,
  RulerRenderState,
  ZeroGRenderState
} from '../viewmodel/GameBattleUiState';

/**
 * 【V3.0 ZERO-G & KING'S GUARD】追加描画レイヤー群
 *  ・無重力：黒板に浮かぶ宇宙グリッド（水色チョーク線）／外周バリア（窓サッシ反射壁）／重力復帰の衝撃波
 *  ・空間歪み場で舞うチョーク粉・消しカス
 *  ・王冠つき巨大MONO消しゴム（VIP）＋ 危険時の赤点滅
 *  ・ソロ対戦相手の見下ろし映り込み（机の奥）＆ プレイヤーの手元・制服の袖（手前）＆ ライブ発言の吹き出し
 */

export interface DeskScreenFrame {
  /** 机の四隅（スクリーン座標、左下→右下→右上→左上） */
  readonly corners: ReadonlyArray<Vec2>;
  readonly pxPerCm: number;
  readonly center: Vec2;
}

export interface AvatarLike {
  readonly bgHex: string;
  readonly hairHex: string;
  readonly hasGlasses?: boolean;
  readonly hasBandana?: boolean;
  readonly hasCrown?: boolean;
  readonly expression?: 'calm' | 'grin' | 'focus' | 'stern';
}

// ---------------------------------------------------------------------------
// 無重力
// ---------------------------------------------------------------------------

export function drawZeroGSpaceGrid(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  zeroG: ZeroGRenderState,
  clock: number
): void {
  if (!zeroG.active) return;
  const fadeIn = Math.min(1, zeroG.transitionSec / 0.8);
  ctx.save();
  ctx.globalAlpha = 0.22 * fadeIn;
  ctx.strokeStyle = SERIES_COLORS.accentPhysics;
  ctx.lineWidth = 1;
  const step = 56;
  const drift = (clock * 6) % step;
  // 遠近感のある宇宙グリッド（中心に向かって歪む）
  const cx = vw * 0.5;
  const cy = vh * 0.55;
  for (let x = -step; x < vw + step; x += step) {
    ctx.beginPath();
    const xx = x + drift;
    ctx.moveTo(xx, 0);
    ctx.quadraticCurveTo(cx + (xx - cx) * 0.82, cy, xx, vh);
    ctx.stroke();
  }
  for (let y = -step; y < vh + step; y += step) {
    ctx.beginPath();
    const yy = y + drift * 0.6;
    ctx.moveTo(0, yy);
    ctx.quadraticCurveTo(cx, cy + (yy - cy) * 0.82, vw, yy);
    ctx.stroke();
  }
  // 遠い星（チョークの点）
  ctx.globalAlpha = 0.5 * fadeIn;
  ctx.fillStyle = SERIES_COLORS.textPrimary;
  for (let i = 0; i < 40; i++) {
    const sx = ((i * 97.3) % 1) * vw + ((i * 211) % vw);
    const sy = ((i * 53.7) % vh);
    const tw = 0.5 + 0.5 * Math.sin(clock * 2 + i);
    ctx.globalAlpha = 0.35 * fadeIn * tw;
    ctx.fillRect(sx % vw, sy, 1.6, 1.6);
  }
  ctx.restore();
}

export function drawZeroGBarrier(
  ctx: CanvasRenderingContext2D,
  desk: DeskScreenFrame,
  zeroG: ZeroGRenderState,
  clock: number,
  marginCm: number
): void {
  if (!zeroG.active || !zeroG.barrier) return;
  const fadeIn = Math.min(1, zeroG.transitionSec / 0.5);
  const [a, b, c, d] = desk.corners;
  const inset = marginCm * desk.pxPerCm;
  const ctr = desk.center;
  const shrink = (p: Vec2): Vec2 => {
    const dx = p.x - ctr.x;
    const dy = p.y - ctr.y;
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.max(0, (len - inset * 1.25) / len);
    return { x: ctr.x + dx * k, y: ctr.y + dy * k };
  };
  const pts = [shrink(a), shrink(b), shrink(c), shrink(d)];
  ctx.save();
  ctx.globalAlpha = fadeIn;
  // 窓サッシ風の二重レール
  for (const [w, col, dash] of [
    [7, 'rgba(76, 201, 240, 0.16)', [] as number[]],
    [2.2, 'rgba(76, 201, 240, 0.85)', [14, 8]]
  ] as const) {
    ctx.lineWidth = w;
    ctx.strokeStyle = col;
    ctx.setLineDash(dash as number[]);
    ctx.lineDashOffset = -clock * 30;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

export function drawGravityShockwave(
  ctx: CanvasRenderingContext2D,
  center: Vec2,
  progress: number,
  maxRadius: number
): void {
  if (progress < 0) return;
  ctx.save();
  for (let k = 0; k < 3; k++) {
    const p = Math.max(0, progress - k * 0.12);
    if (p <= 0) continue;
    ctx.globalAlpha = (1 - p) * 0.8;
    ctx.strokeStyle = k === 0 ? SERIES_COLORS.textPrimary : SERIES_COLORS.accentPhysics;
    ctx.lineWidth = 10 * (1 - p) + 1;
    ctx.beginPath();
    ctx.arc(center.x, center.y, maxRadius * p, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 画面全体の一瞬の白フラッシュ
  if (progress < 0.15) {
    ctx.globalAlpha = (0.15 - progress) * 2.2;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(center.x - maxRadius * 2, center.y - maxRadius * 2, maxRadius * 4, maxRadius * 4);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 空間歪み場で舞う粉
// ---------------------------------------------------------------------------

export function drawDustMotes(
  ctx: CanvasRenderingContext2D,
  motes: ReadonlyArray<DustMoteRenderState>,
  worldToScreen: (x: number, y: number) => Vec2,
  pxPerCm: number
): void {
  if (motes.length === 0) return;
  ctx.save();
  for (const m of motes) {
    const scr = worldToScreen(m.x, m.y);
    const lift = m.z * pxPerCm * 0.6;
    const fade = m.lifeRatio < 0.15 ? m.lifeRatio / 0.15 : 1 - Math.max(0, (m.lifeRatio - 0.7) / 0.3);
    const size = (m.kind === 0 ? 1.3 : 2.1) * (1 + m.z * 0.15);
    // 浮いた粉の影
    if (m.z > 0.2) {
      ctx.globalAlpha = 0.18 * fade;
      ctx.fillStyle = '#000';
      ctx.fillRect(scr.x + lift * 0.4, scr.y, size, size * 0.6);
    }
    ctx.globalAlpha = (m.kind === 0 ? 0.75 : 0.85) * fade;
    ctx.fillStyle = m.kind === 0 ? 'rgba(250, 248, 240, 1)' : 'rgba(205, 196, 188, 1)';
    if (m.kind === 0) {
      ctx.fillRect(scr.x - size * 0.5, scr.y - lift - size * 0.5, size, size);
    } else {
      // 消しカス：小さなよじれた粒
      ctx.beginPath();
      ctx.ellipse(scr.x, scr.y - lift, size, size * 0.55, (m.x + m.y) % Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 王様消しゴム（VIP）
// ---------------------------------------------------------------------------

/**
 * 王様消しゴム本体と王冠を描く（ctx は駒中心・駒の向きに変換済みで呼ぶ）
 */
export function drawKingEraserBody(
  ctx: CanvasRenderingContext2D,
  ruler: RulerRenderState,
  pxPerCm: number,
  _clock: number,
  shadowDist: number
): void {
  const halfL = ruler.spec.length * 0.5 * pxPerCm;
  const halfW = ruler.spec.width * 0.5 * pxPerCm;
  const sleeveColor = ruler.spec.palette.strokeColor;

  // 影
  ctx.save();
  ctx.translate(shadowDist * 0.65, shadowDist);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  chalkRoundRect(ctx, -halfL, -halfW, halfL * 2, halfW * 2, halfW * 0.35);
  ctx.fill();
  ctx.restore();

  // 側面の厚み（2.5D）
  ctx.fillStyle = 'rgba(190, 190, 180, 1)';
  chalkRoundRect(ctx, -halfL, -halfW + 3, halfL * 2, halfW * 2, halfW * 0.35);
  ctx.fill();
  // 白いゴム本体
  const g = ctx.createLinearGradient(-halfL, -halfW, halfL, halfW);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#e6e6dc');
  ctx.fillStyle = g;
  chalkRoundRect(ctx, -halfL, -halfW, halfL * 2, halfW * 2, halfW * 0.35);
  ctx.fill();
  // 紙スリーブ（陣営色 × 白黒ストライプ。商標ロゴは描かない）
  const sleeveL = halfL * 1.15;
  ctx.fillStyle = sleeveColor;
  ctx.fillRect(-sleeveL * 0.5, -halfW, sleeveL, halfW * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-sleeveL * 0.5, -halfW * 0.28, sleeveL, halfW * 0.56);
  ctx.fillStyle = '#1B2A24';
  ctx.fillRect(-sleeveL * 0.5, -halfW * 0.08, sleeveL, halfW * 0.16);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  chalkRoundRect(ctx, -halfL, -halfW, halfL * 2, halfW * 2, halfW * 0.35);
  ctx.stroke();

  // 操作中の駒ハイライト
  if (ruler.isControlled) {
    ctx.strokeStyle = SERIES_COLORS.accentPrimary;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    chalkRoundRect(ctx, -halfL - 4, -halfW - 4, halfL * 2 + 8, halfW * 2 + 8, halfW * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/**
 * 王冠はスクリーン上で常に「上向き」に描く（駒の回転に追従しない）
 */
export function drawKingCrown(ctx: CanvasRenderingContext2D, scr: Vec2, ruler: RulerRenderState, pxPerCm: number, clock: number): void {
  const size = Math.max(14, ruler.spec.width * pxPerCm * 0.9);
  const danger = ruler.kingDanger;
  const blinkOn = danger > 0.45 && Math.sin(clock * (10 + danger * 14)) > 0;
  const lift = size * 0.55 + Math.sin(clock * 3 + ruler.position3D.x) * 1.5;
  ctx.save();
  ctx.translate(scr.x, scr.y - lift);
  const w = size;
  const h = size * 0.62;
  // 光輪
  if (danger > 0.45) {
    ctx.globalAlpha = 0.35 + danger * 0.4;
    ctx.fillStyle = SERIES_COLORS.accentDanger;
    ctx.beginPath();
    ctx.arc(0, -h * 0.3, w * (0.75 + danger * 0.3), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = blinkOn ? SERIES_COLORS.accentDanger : '#F2B705';
  ctx.strokeStyle = blinkOn ? '#7a1d12' : '#8a6400';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-w * 0.5, 0);
  ctx.lineTo(-w * 0.5, -h * 0.75);
  ctx.lineTo(-w * 0.25, -h * 0.35);
  ctx.lineTo(0, -h);
  ctx.lineTo(w * 0.25, -h * 0.35);
  ctx.lineTo(w * 0.5, -h * 0.75);
  ctx.lineTo(w * 0.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 宝石
  ctx.fillStyle = blinkOn ? '#ffffff' : SERIES_COLORS.accentDanger;
  for (const dx of [-0.5, 0, 0.5]) {
    ctx.beginPath();
    ctx.arc(dx * w * 0.5, -h * 0.22, Math.max(1.5, w * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// ソロ対戦：机を挟んだ人物の映り込み ＆ ライブ発言
// ---------------------------------------------------------------------------

function moodFace(mood: LiveSpeechState['mood'] | null, base: AvatarLike['expression']): 'happy' | 'shock' | 'panic' | 'smug' | 'calm' {
  if (mood) return mood;
  if (base === 'grin') return 'smug';
  if (base === 'stern' || base === 'focus') return 'calm';
  return 'calm';
}

/**
 * 机の奥（対面）から見下ろしている対戦相手の上半身・腕・表情を描く。
 * 頭と肩は机の奥側の縁より向こう、両腕は机の縁に乗せている。
 */
export function drawOpponentLookingDown(
  ctx: CanvasRenderingContext2D,
  desk: DeskScreenFrame,
  avatar: AvatarLike,
  mood: LiveSpeechState['mood'] | null,
  clock: number,
  isThinking: boolean
): { headCenter: Vec2; headRadius: number } {
  const topLeft = desk.corners[3];
  const topRight = desk.corners[2];
  const edgeMidX = (topLeft.x + topRight.x) * 0.5;
  const edgeY = Math.min(topLeft.y, topRight.y);
  const deskW = Math.abs(topRight.x - topLeft.x);
  const headR = Math.max(26, Math.min(58, deskW * 0.07));
  const sway = Math.sin(clock * 1.3) * 3 + (isThinking ? Math.sin(clock * 5) * 2 : 0);
  const shoulderY = edgeY + headR * 0.15;
  const headCx = edgeMidX + sway;
  // 上部HUD（高さ約52px）に顔が隠れないよう、机に身を乗り出す位置まで下げる
  const headCy = Math.max(shoulderY - headR * 0.95, 58 + headR * 0.92);
  const face = moodFace(mood, avatar.expression);

  ctx.save();
  // 机の表面に落ちる人物の影（見下ろしの映り込み）
  const shadowG = ctx.createRadialGradient(headCx, edgeY + headR * 0.4, 4, headCx, edgeY + headR * 0.4, headR * 3.4);
  shadowG.addColorStop(0, 'rgba(0,0,0,0.28)');
  shadowG.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadowG;
  ctx.fillRect(headCx - headR * 3.4, edgeY, headR * 6.8, headR * 2.6);

  // 胴体（制服：学ランのダークネイビー＋キャラ色のアクセント）
  ctx.fillStyle = '#1f2a44';
  ctx.beginPath();
  ctx.moveTo(headCx - headR * 2.1, shoulderY + headR * 0.3);
  ctx.quadraticCurveTo(headCx - headR * 1.9, shoulderY - headR * 0.55, headCx - headR * 0.5, shoulderY - headR * 0.25);
  ctx.lineTo(headCx + headR * 0.5, shoulderY - headR * 0.25);
  ctx.quadraticCurveTo(headCx + headR * 1.9, shoulderY - headR * 0.55, headCx + headR * 2.1, shoulderY + headR * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = avatar.bgHex;
  ctx.fillRect(headCx - headR * 0.18, shoulderY - headR * 0.3, headR * 0.36, headR * 0.5);

  // 両腕（机の縁に前腕を乗せ、手が盤面に少しはみ出す）
  for (const side of [-1, 1]) {
    const elbowX = headCx + side * headR * 2.0;
    const handX = headCx + side * headR * (1.1 + (isThinking && side > 0 ? 0.25 * Math.sin(clock * 3) : 0));
    const handY = edgeY + headR * 0.55;
    ctx.strokeStyle = '#1f2a44';
    ctx.lineCap = 'round';
    ctx.lineWidth = headR * 0.62;
    ctx.beginPath();
    ctx.moveTo(elbowX, shoulderY + headR * 0.1);
    ctx.lineTo(handX, handY - headR * 0.1);
    ctx.stroke();
    ctx.fillStyle = '#f1c9a5';
    ctx.beginPath();
    ctx.ellipse(handX, handY, headR * 0.32, headR * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 頭（見下ろしの俯き角度で少し潰す）
  ctx.save();
  ctx.translate(headCx, headCy);
  ctx.scale(1, 0.92);
  ctx.fillStyle = '#f1c9a5';
  ctx.beginPath();
  ctx.arc(0, 0, headR, 0, Math.PI * 2);
  ctx.fill();
  // 髪
  ctx.fillStyle = avatar.hairHex;
  ctx.beginPath();
  ctx.arc(0, -headR * 0.12, headR * 1.02, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(headR * 0.4, -headR * 0.5, -headR * 1.0, -headR * 0.05);
  ctx.fill();
  if (avatar.hasBandana) {
    ctx.fillStyle = SERIES_COLORS.accentDanger;
    ctx.fillRect(-headR, -headR * 0.55, headR * 2, headR * 0.2);
  }
  // 目（俯いて盤面を見下ろす：瞳は下寄り）
  const eyeY = headR * 0.12;
  ctx.fillStyle = '#1b1b1b';
  for (const ex of [-0.38, 0.38]) {
    ctx.beginPath();
    if (face === 'shock' || face === 'panic') {
      ctx.arc(ex * headR, eyeY, headR * 0.13, 0, Math.PI * 2);
    } else if (face === 'happy' || face === 'smug') {
      ctx.lineWidth = Math.max(1.5, headR * 0.07);
      ctx.strokeStyle = '#1b1b1b';
      ctx.arc(ex * headR, eyeY + headR * 0.05, headR * 0.12, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      continue;
    } else {
      ctx.ellipse(ex * headR, eyeY + headR * 0.05, headR * 0.09, headR * 0.07, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  if (avatar.hasGlasses) {
    ctx.strokeStyle = '#c8d0d0';
    ctx.lineWidth = Math.max(1.2, headR * 0.05);
    for (const ex of [-0.38, 0.38]) {
      ctx.beginPath();
      ctx.arc(ex * headR, eyeY + headR * 0.03, headR * 0.21, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // 口
  ctx.strokeStyle = '#7a2e22';
  ctx.fillStyle = '#7a2e22';
  ctx.lineWidth = Math.max(1.4, headR * 0.06);
  ctx.beginPath();
  if (face === 'shock') {
    ctx.ellipse(0, headR * 0.52, headR * 0.14, headR * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (face === 'panic') {
    ctx.moveTo(-headR * 0.25, headR * 0.55);
    for (let i = 1; i <= 4; i++) ctx.lineTo(-headR * 0.25 + i * headR * 0.125, headR * (i % 2 ? 0.48 : 0.56));
    ctx.stroke();
    // 冷や汗
    ctx.fillStyle = SERIES_COLORS.accentPhysics;
    ctx.beginPath();
    ctx.ellipse(headR * 0.78, -headR * 0.1 + ((clock * 18) % 8), headR * 0.07, headR * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (face === 'smug' || face === 'happy') {
    ctx.arc(0, headR * 0.38, headR * 0.26, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  } else {
    ctx.moveTo(-headR * 0.18, headR * 0.5);
    ctx.lineTo(headR * 0.18, headR * 0.5);
    ctx.stroke();
  }
  if (avatar.hasCrown) {
    ctx.fillStyle = '#F2B705';
    ctx.beginPath();
    ctx.moveTo(-headR * 0.5, -headR * 0.95);
    ctx.lineTo(-headR * 0.5, -headR * 1.35);
    ctx.lineTo(-headR * 0.2, -headR * 1.12);
    ctx.lineTo(0, -headR * 1.45);
    ctx.lineTo(headR * 0.2, -headR * 1.12);
    ctx.lineTo(headR * 0.5, -headR * 1.35);
    ctx.lineTo(headR * 0.5, -headR * 0.95);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
  return { headCenter: { x: headCx, y: headCy }, headRadius: headR };
}

/**
 * 手前側：プレイヤーの手元・腕・制服の袖（机の手前の縁から盤面に差し込む）
 */
export function drawPlayerSleeves(ctx: CanvasRenderingContext2D, desk: DeskScreenFrame, clock: number, vh: number): void {
  const bl = desk.corners[0];
  const br = desk.corners[1];
  const edgeY = Math.max(bl.y, br.y);
  const deskW = Math.abs(br.x - bl.x);
  const armW = Math.max(30, Math.min(70, deskW * 0.075));
  ctx.save();
  for (const side of [-1, 1]) {
    const baseX = (bl.x + br.x) * 0.5 + side * deskW * 0.36;
    const breathe = Math.sin(clock * 1.1 + side) * 2;
    const handX = baseX - side * armW * 0.6;
    const handY = edgeY - armW * 0.55 + breathe;
    // 袖（学ラン）
    ctx.strokeStyle = '#18213a';
    ctx.lineCap = 'round';
    ctx.lineWidth = armW;
    ctx.beginPath();
    ctx.moveTo(baseX + side * armW * 0.6, vh + armW);
    ctx.lineTo(handX, handY + armW * 0.45);
    ctx.stroke();
    // 袖口のボタン
    ctx.fillStyle = '#c9a227';
    ctx.beginPath();
    ctx.arc(handX + side * armW * 0.15, handY + armW * 0.5, Math.max(2, armW * 0.07), 0, Math.PI * 2);
    ctx.fill();
    // 手
    ctx.fillStyle = '#f0c4a0';
    ctx.beginPath();
    ctx.ellipse(handX, handY, armW * 0.42, armW * 0.32, side * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * ライブ発言の吹き出し（黒板チョーク風）
 */
export function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  anchor: Vec2,
  anchorRadius: number,
  speech: LiveSpeechState,
  vw: number
): void {
  const alphaIn = Math.min(1, speech.ageSec / 0.12);
  const alphaOut = Math.min(1, (3.0 - speech.ageSec) / 0.4);
  const alpha = Math.max(0, Math.min(alphaIn, alphaOut));
  if (alpha <= 0) return;
  const pop = speech.ageSec < 0.18 ? 0.85 + (speech.ageSec / 0.18) * 0.15 : 1;
  const shake = speech.mood === 'shock' || speech.mood === 'panic' ? Math.sin(speech.ageSec * 60) * Math.max(0, 0.4 - speech.ageSec) * 6 : 0;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `800 15px ${SERIES_FONTS.sans}`;
  const tw = ctx.measureText(speech.text).width;
  const bw = tw + 28;
  const bh = 36;
  let bx = anchor.x + anchorRadius * 1.15 + shake;
  if (bx + bw > vw - 10) bx = anchor.x - anchorRadius * 1.15 - bw + shake;
  const by = Math.max(60, anchor.y - anchorRadius * 0.9 - bh * 0.5);
  ctx.translate(bx + bw * 0.5, by + bh * 0.5);
  ctx.scale(pop, pop);
  ctx.translate(-(bx + bw * 0.5), -(by + bh * 0.5));

  const accent =
    speech.mood === 'panic' || speech.mood === 'shock'
      ? SERIES_COLORS.accentDanger
      : speech.mood === 'smug'
        ? SERIES_COLORS.accentPrimary
        : SERIES_COLORS.textPrimary;
  ctx.fillStyle = 'rgba(244, 241, 234, 0.97)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  chalkRoundRect(ctx, bx, by, bw, bh, 14);
  ctx.fill();
  ctx.stroke();
  // しっぽ
  const tailX = bx < anchor.x ? bx + bw - 10 : bx + 10;
  ctx.beginPath();
  ctx.moveTo(tailX - 6, by + bh - 1);
  ctx.lineTo(bx < anchor.x ? anchor.x - anchorRadius * 0.7 : anchor.x + anchorRadius * 0.7, anchor.y - anchorRadius * 0.2);
  ctx.lineTo(tailX + 6, by + bh - 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1B2A24';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(speech.text, bx + bw * 0.5, by + bh * 0.5 + 1);
  ctx.restore();
}
