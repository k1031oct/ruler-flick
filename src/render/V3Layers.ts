import type { Vec2 } from '../data/StationeryCatalog';
import { chalkRoundRect, SERIES_COLORS, SERIES_FONTS } from '../ui/SeriesShell';
import { drawIllustHeadBack, drawIllustHeadFront, drawIllustTorso, illustReady } from './illust/CharacterIllust';
import {
  drawFace,
  drawHairBack,
  drawHairFront,
  drawHand,
  drawHeadwear,
  drawTorso,
  shadeHex as shade,
  uniformColors,
  type CharacterStyle,
  type FaceRig,
  type HandPose
} from './fx/CharacterRig';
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

// ---------------------------------------------------------------------------
// 人物の配置計算（手の追従ターゲットを Renderer 側で HandRig に渡すため分離）
// ---------------------------------------------------------------------------

export interface OpponentAnchors {
  readonly headCx: number;
  readonly headCy: number;
  readonly headR: number;
  readonly shoulderY: number;
  readonly edgeY: number;
  /** 机の縁に置いた左右の手の定位置 */
  readonly restHands: readonly [Vec2, Vec2];
  /** 左右の肩（腕の付け根） */
  readonly shoulders: readonly [Vec2, Vec2];
}

export function computeOpponentAnchors(desk: DeskScreenFrame, sway: number, headROverride?: number): OpponentAnchors {
  const topLeft = desk.corners[3];
  const topRight = desk.corners[2];
  const edgeMidX = (topLeft.x + topRight.x) * 0.5;
  const edgeY = Math.min(topLeft.y, topRight.y);
  const deskW = Math.abs(topRight.x - topLeft.x);
  const headR = headROverride ?? Math.max(26, Math.min(58, deskW * 0.07));
  const shoulderY = edgeY + headR * 0.15;
  const headCx = edgeMidX + sway;
  // 上部HUD（高さ約52px）に顔が隠れないよう、机に身を乗り出す位置まで下げる
  const headCy = Math.max(shoulderY - headR * 0.95, 58 + headR * 1.02);
  const handY = edgeY + headR * 0.55;
  return {
    headCx,
    headCy,
    headR,
    shoulderY,
    edgeY,
    restHands: [
      { x: headCx - headR * 1.15, y: handY },
      { x: headCx + headR * 1.15, y: handY }
    ],
    shoulders: [
      { x: headCx - headR * 2.0, y: shoulderY + headR * 0.1 },
      { x: headCx + headR * 2.0, y: shoulderY + headR * 0.1 }
    ]
  };
}

export interface PersonPose {
  readonly hands: readonly [Vec2, Vec2];
  readonly poses: readonly [HandPose, HandPose];
  /** 0..1 指の溜め */
  readonly curl: number;
  /** 0..1 負けてうなだれる */
  readonly slump: number;
  /** 0..1 勝って身を乗り出す */
  readonly cheer: number;
}

function drawArm(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<Vec2>, width: number, sleeve: string, cuff: string): void {
  const path = (): void => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = width + 3;
  path();
  ctx.stroke();
  ctx.strokeStyle = sleeve;
  ctx.lineWidth = width;
  path();
  ctx.stroke();
  // 袖のシワ（布のハイライト）
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = Math.max(1, width * 0.3);
  path();
  ctx.stroke();
  // 袖口
  const to = pts[pts.length - 1];
  const from = pts[pts.length - 2];
  const ang = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.strokeStyle = cuff;
  ctx.lineWidth = width * 0.98;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(to.x - Math.cos(ang) * width * 0.24, to.y - Math.sin(ang) * width * 0.24);
  ctx.lineTo(to.x - Math.cos(ang) * width * 0.04, to.y - Math.sin(ang) * width * 0.04);
  ctx.stroke();
  ctx.lineCap = 'round';
}

/**
 * 机の奥（対面）から見下ろしている対戦相手の上半身・腕・表情を描く。
 * 頭と肩は机の奥側の縁より向こう、両腕は机の縁に乗せている（弾く時は手を伸ばす）。
 */
export function drawOpponentLookingDown(
  ctx: CanvasRenderingContext2D,
  anchors: OpponentAnchors,
  style: CharacterStyle,
  rig: FaceRig,
  pose: PersonPose,
  clock: number,
  parts: 'all' | 'body' | 'arms' = 'all'
): { headCenter: Vec2; headRadius: number } {
  const { headR, shoulderY, edgeY } = anchors;
  const drawBody = parts !== 'arms';
  const drawArms = parts !== 'body';
  const breathe = rig.breathe();
  const startleJump = rig.startle * headR * 0.18;
  const headCx = anchors.headCx;
  const headCy = anchors.headCy - breathe * headR * 0.03 - startleJump + pose.slump * headR * 0.22 - pose.cheer * headR * 0.08;
  const col = uniformColors(style.uniform);

  ctx.save();
  if (drawArms) {
  // 机の表面に落ちる人物の影（見下ろしの映り込み）
  const shadowG = ctx.createRadialGradient(headCx, edgeY + headR * 0.4, 4, headCx, edgeY + headR * 0.4, headR * 3.4);
  shadowG.addColorStop(0, 'rgba(0,0,0,0.30)');
  shadowG.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadowG;
  ctx.fillRect(headCx - headR * 3.4, edgeY, headR * 6.8, headR * 2.6);
  }
  if (drawBody) {

  // 胴体（机の奥の縁から先は机に隠れる）
  ctx.save();
  ctx.beginPath();
  ctx.rect(headCx - headR * 4, 0, headR * 8, edgeY + headR * 0.05);
  ctx.clip();
  ctx.translate(headCx, shoulderY);
  const illust = illustReady(style);
  if (illust) {
    ctx.scale(1 + breathe * 0.012, 1 + breathe * 0.02);
    drawIllustTorso(ctx, style, headR);
  } else {
    drawTorso(ctx, style, headR, breathe);
  }
  ctx.restore();

  // 後ろ髪 → 頭 → 顔 → 前髪 → 小物
  ctx.save();
  ctx.translate(headCx, headCy);
  const tilt = pose.slump * 0.08 + Math.sin(clock * 0.7) * 0.03 + (rig.mood === 'smug' ? 0.06 : 0);
  ctx.rotate(tilt);
  const squash = 0.92 + rig.startle * 0.08;
  ctx.scale(1 + rig.startle * 0.04, squash);
  // 頭の影（首元）
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(0, headR * 0.95, headR * 0.6, headR * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  if (illust) {
    drawIllustHeadBack(ctx, style, headR);
    drawFace(ctx, rig, style, headR, clock, true);
    drawIllustHeadFront(ctx, style, headR);
  } else {
    drawHairBack(ctx, style, headR, clock);
    drawFace(ctx, rig, style, headR, clock);
    drawHairFront(ctx, style, headR, clock);
    drawHeadwear(ctx, style, headR, clock);
  }
  ctx.restore();
  }

  // 両腕（机の縁に前腕を乗せ、手が盤面に少しはみ出す）
  const armW = headR * 0.62;
  for (let i = 0; i < (drawArms ? 2 : 0); i++) {
    const side = i === 0 ? -1 : 1;
    const sh = anchors.shoulders[i];
    const hand = pose.hands[i];
    const elbow = {
      x: (sh.x + hand.x) * 0.5 + side * headR * 0.2,
      y: Math.max(sh.y, (sh.y + hand.y) * 0.5 - headR * 0.1)
    };
    drawArm(ctx, [sh, elbow, hand], armW, col.sleeve, col.trim === '#f4f1ea' ? '#f4f1ea' : shade(col.sleeve, -0.25));
    const fingerAng = Math.atan2(hand.y - elbow.y, hand.x - elbow.x);
    drawHand(ctx, hand.x, hand.y, headR * 0.3, fingerAng, pose.poses[i], style.skinHex, pose.curl, -side);
  }
  ctx.restore();
  return { headCenter: { x: headCx, y: headCy }, headRadius: headR };
}

export interface PlayerAnchors {
  readonly armW: number;
  readonly restHands: readonly [Vec2, Vec2];
  /** 袖の付け根（画面下外） */
  readonly roots: readonly [Vec2, Vec2];
}

export function computePlayerAnchors(desk: DeskScreenFrame, vh: number): PlayerAnchors {
  const bl = desk.corners[0];
  const br = desk.corners[1];
  const edgeY = Math.max(bl.y, br.y);
  const deskW = Math.abs(br.x - bl.x);
  const armW = Math.max(30, Math.min(70, deskW * 0.075));
  const midX = (bl.x + br.x) * 0.5;
  const rest: Vec2[] = [];
  const roots: Vec2[] = [];
  for (const side of [-1, 1]) {
    const baseX = midX + side * deskW * 0.36;
    rest.push({ x: baseX - side * armW * 0.6, y: edgeY - armW * 0.55 });
    roots.push({ x: baseX + side * armW * 0.6, y: vh + armW });
  }
  return { armW, restHands: [rest[0], rest[1]], roots: [roots[0], roots[1]] };
}

/**
 * 手前側：プレイヤーの手元・腕・制服の袖（机の手前の縁から盤面に差し込む）
 */
export function drawPlayerSleeves(
  ctx: CanvasRenderingContext2D,
  anchors: PlayerAnchors,
  pose: PersonPose,
  clock: number
): void {
  const armW = anchors.armW;
  ctx.save();
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const breathe = Math.sin(clock * 1.1 + side) * 2;
    const hand = { x: pose.hands[i].x, y: pose.hands[i].y + breathe };
    const root = anchors.roots[i];
    // 袖（学ラン）
    drawArm(ctx, [root, { x: hand.x, y: hand.y + armW * 0.45 }], armW, '#18213a', '#10162a');
    // 袖口のボタン
    ctx.fillStyle = '#c9a227';
    ctx.beginPath();
    ctx.arc(hand.x + side * armW * 0.15, hand.y + armW * 0.5, Math.max(2, armW * 0.07), 0, Math.PI * 2);
    ctx.fill();
    const ang = Math.atan2(hand.y - root.y, hand.x - root.x);
    drawHand(ctx, hand.x, hand.y, armW * 0.4, ang, pose.poses[i], '#f0c4a0', pose.curl, side);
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
