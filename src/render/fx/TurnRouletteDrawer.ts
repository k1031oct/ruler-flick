import { OWNER_ACCENT } from '../../data/StationeryCatalog';
import type { UiActionPayload } from '../../input/SnapController';
import { SERIES_COLORS, SERIES_FONTS, SeriesShell } from '../../ui/SeriesShell';
import type { TurnRouletteState } from '../../viewmodel/GameBattleUiState';

type RegisterHitFn = (x: number, y: number, w: number, h: number, action: UiActionPayload | 'BLOCKED') => void;

const KRAFT = '#c79a61';
const KRAFT_DARK = '#9c7443';
const KRAFT_EDGE = '#e2c191';

/**
 * 【V3.3】先攻・後攻ルーレット：段ボールを丸く切った円盤に、名前シールを貼った扇形。
 * 真上に鉛筆が刺さっていて、止まったときに鉛筆が刺している扇形が先攻。
 */
export function drawTurnRoulette(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  st: TurnRouletteState,
  clock: number,
  registerHit: RegisterHitFn
): void {
  // 縦の内訳：見出し 0.3R ＋ 鉛筆 0.55R ＋ 円盤 2R ＋ ボタンと説明 0.75R ≒ 3.6R（上の HUD 56px を除いた高さに収める）
  const HUD = 56;
  const R = Math.max(70, Math.min(vw * 0.24, (vh - HUD - 16) / 3.65));
  const top = HUD + 8;
  const cx = vw * 0.5;
  const cy = top + R * 0.3 + R * 0.55 + R;
  const spinAction: UiActionPayload = { type: 'SPIN_TURN_ROULETTE' };

  ctx.save();
  // 机は見えたまま、少しだけ暗くして円盤を浮かせる
  ctx.fillStyle = 'rgba(10, 16, 13, 0.42)';
  ctx.fillRect(0, 0, vw, vh);

  // 見出し（黒板チョーク）
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(Math.max(16, R * 0.14))}px ${SERIES_FONTS.sans}`;
  ctx.fillStyle = SERIES_COLORS.textPrimary;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 6;
  ctx.fillText('先攻・後攻ルーレット', cx, top + R * 0.15);
  ctx.shadowBlur = 0;

  // 接地影
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(cx + R * 0.05, cy + R * 0.08, R * 1.02, R * 1.0, 0, 0, Math.PI * 2);
  ctx.fill();

  // 段ボールの厚み（下側に少しずらした切り口）
  ctx.fillStyle = KRAFT_DARK;
  ctx.beginPath();
  ctx.arc(cx, cy + R * 0.045, R, 0, Math.PI * 2);
  ctx.fill();
  // 切り口の波（中しん）
  ctx.strokeStyle = 'rgba(80, 55, 28, 0.55)';
  ctx.lineWidth = 1;
  for (let k = 0; k < 120; k++) {
    const a = (k / 120) * Math.PI * 2;
    if (Math.sin(a) < 0.05) continue;
    const x0 = cx + Math.cos(a) * R;
    const y0 = cy + Math.sin(a) * R;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0, y0 + R * 0.045);
    ctx.stroke();
  }

  // 円盤（回る部分）
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(st.angle);
  ctx.fillStyle = KRAFT;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.fill();
  // 段ボールの表面の筋
  ctx.strokeStyle = 'rgba(120, 85, 45, 0.16)';
  ctx.lineWidth = 2;
  for (let y = -R; y <= R; y += R * 0.07) {
    ctx.beginPath();
    ctx.moveTo(-R, y);
    ctx.lineTo(R, y);
    ctx.stroke();
  }

  const n = st.sectorCount;
  const sa = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const isP1 = i % 2 === 0;
    const a0 = i * sa;
    const a1 = (i + 1) * sa;
    const winner = st.phase === 'RESULT' && (isP1 ? 'P1' : 'P2') === st.first;
    // シール（白フチ＋色紙）を扇形より少し内側に貼る
    const inset = R * 0.035;
    ctx.beginPath();
    ctx.moveTo(Math.cos((a0 + a1) / 2) * inset, Math.sin((a0 + a1) / 2) * inset);
    ctx.arc(0, 0, R * 0.92, a0 + 0.025, a1 - 0.025);
    ctx.closePath();
    ctx.fillStyle = '#fbf7ee';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(Math.cos((a0 + a1) / 2) * inset * 2.6, Math.sin((a0 + a1) / 2) * inset * 2.6);
    ctx.arc(0, 0, R * 0.88, a0 + 0.05, a1 - 0.05);
    ctx.closePath();
    const base = isP1 ? OWNER_ACCENT.P1 : OWNER_ACCENT.P2;
    ctx.fillStyle = base;
    ctx.globalAlpha = st.phase === 'RESULT' && !winner ? 0.45 : 1;
    ctx.fill();
    ctx.globalAlpha = 1;

    // 名前＋「先攻」：扇形の中心線に沿って外向きに書く
    ctx.save();
    ctx.rotate((a0 + a1) / 2);
    ctx.translate(R * 0.56, 0);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#1d1a16';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = isP1 ? st.p1Label : st.p2Label;
    ctx.font = `900 ${Math.round(R * (label.length > 5 ? 0.075 : 0.095))}px ${SERIES_FONTS.sans}`;
    ctx.fillText(label, 0, -R * 0.06);
    ctx.font = `900 ${Math.round(R * 0.11)}px ${SERIES_FONTS.sans}`;
    ctx.fillText('先攻', 0, R * 0.08);
    ctx.restore();
  }

  // 中心の割りピン（真ちゅう）
  const pinR = R * 0.085;
  const g = ctx.createRadialGradient(-pinR * 0.3, -pinR * 0.3, pinR * 0.1, 0, 0, pinR);
  g.addColorStop(0, '#fff3c4');
  g.addColorStop(0.5, '#d9a93c');
  g.addColorStop(1, '#8a6417');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, pinR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 円盤のフチ（切り口のハイライト）
  ctx.strokeStyle = KRAFT_EDGE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 1, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();

  // 真上に刺さった鉛筆（芯先が円盤のフチに食い込んでいる）
  drawStuckPencil(ctx, cx, cy - R * 0.9, R, st.phase === 'SPINNING' ? Math.sin(clock * 70) * 0.025 : 0);

  // 円盤そのものもボタン（タップで回る）
  if (st.phase === 'READY') registerHit(cx - R, cy - R, R * 2, R * 2, spinAction);
  else registerHit(cx - R, cy - R, R * 2, R * 2, 'BLOCKED');

  // 下：回すボタン / 結果
  const by = cy + R + R * 0.12;
  if (st.phase === 'READY') {
    const bw = Math.max(160, R * 0.9);
    const bh = Math.max(42, R * 0.22);
    const pulse = 1 + Math.sin(clock * 5) * 0.03;
    ctx.save();
    ctx.translate(cx, by + bh / 2);
    ctx.scale(pulse, pulse);
    ctx.translate(-cx, -(by + bh / 2));
    SeriesShell.drawChalkButton(
      ctx,
      cx - bw / 2,
      by,
      bw,
      bh,
      '🎯 回す',
      { active: true, accent: SERIES_COLORS.accentPrimary, fontSize: Math.max(15, R * 0.09) },
      spinAction,
      registerHit
    );
    ctx.restore();
    ctx.font = `700 ${Math.round(Math.max(11, R * 0.055))}px ${SERIES_FONTS.sans}`;
    ctx.fillStyle = SERIES_COLORS.textSecondary;
    ctx.textAlign = 'center';
    ctx.fillText('ボタン・円盤のタップ・スペースキーで回る', cx, by + bh + Math.max(10, R * 0.09));
  } else if (st.phase === 'RESULT') {
    const name = st.first === 'P1' ? st.p1Label : st.p2Label;
    const text = st.first === 'P1' && st.p1Label === 'あなた' ? 'あなたが先攻！' : `${name} が先攻！`;
    const k = Math.min(1, st.resultSec / 0.22);
    const s = 1.6 - 0.6 * k;
    ctx.save();
    ctx.translate(cx, by + R * 0.16);
    ctx.scale(s, s);
    ctx.rotate(-0.05);
    ctx.globalAlpha = k;
    ctx.font = `900 ${Math.round(Math.max(22, R * 0.17))}px ${SERIES_FONTS.sans}`;
    const w = ctx.measureText(text).width + R * 0.2;
    const h = R * 0.26;
    ctx.fillStyle = '#fbf7ee';
    ctx.strokeStyle = SERIES_COLORS.accentDanger;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = SERIES_COLORS.accentDanger;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 2);
    ctx.restore();
  }
  ctx.restore();
}

/** 芯先を下に向けて円盤のフチに刺さっている鉛筆 */
function drawStuckPencil(ctx: CanvasRenderingContext2D, tipX: number, tipY: number, R: number, wobble: number): void {
  const len = R * 0.62;
  const w = R * 0.085;
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(wobble);
  // 影
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(w * 0.6, -len * 0.45, w * 0.7, len * 0.5, 0.05, 0, Math.PI * 2);
  ctx.fill();
  const coneH = w * 1.7;
  // 刺さった穴のへこみ
  ctx.fillStyle = 'rgba(70, 45, 20, 0.6)';
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.45, w * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // 削った木の部分
  ctx.fillStyle = '#f2c98f';
  ctx.beginPath();
  ctx.moveTo(-w / 2, -coneH);
  ctx.lineTo(w / 2, -coneH);
  ctx.lineTo(w * 0.12, -w * 0.25);
  ctx.lineTo(-w * 0.12, -w * 0.25);
  ctx.closePath();
  ctx.fill();
  // 芯（先が少しだけ円盤に埋まっている）
  ctx.fillStyle = '#2b2b2b';
  ctx.beginPath();
  ctx.moveTo(-w * 0.12, -w * 0.25);
  ctx.lineTo(w * 0.12, -w * 0.25);
  ctx.lineTo(0, w * 0.05);
  ctx.closePath();
  ctx.fill();
  // 六角の軸（3面の塗り分け）
  const bodyTop = -len + w * 1.2;
  ctx.fillStyle = '#eab308';
  ctx.fillRect(-w / 2, bodyTop, w, -coneH - bodyTop);
  ctx.fillStyle = '#f6cf3c';
  ctx.fillRect(-w / 6, bodyTop, w / 3, -coneH - bodyTop);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(w / 6, bodyTop, w / 3, -coneH - bodyTop);
  // 口金と消しゴム
  ctx.fillStyle = '#c0c4c8';
  ctx.fillRect(-w / 2, bodyTop - w * 0.55, w, w * 0.55);
  ctx.fillStyle = '#f08aa0';
  ctx.beginPath();
  ctx.rect(-w / 2, bodyTop - w * 1.2, w, w * 0.65);
  ctx.fill();
  ctx.restore();
}
