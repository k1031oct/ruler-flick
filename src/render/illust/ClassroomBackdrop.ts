import { rasterizeSvg } from './SvgRaster';
import { seededRandom } from '../fx/SeededNoise';

/**
 * 【シリーズ共通】教室の背景イラスト（Claude 描き下ろし SVG）
 *  机を斜め上から見下ろす構図に合わせ、画面上部に前の壁と黒板、下部に床と隣の机を置く。
 *  黒板はシリーズ共通色 #1B2A24。HUD の文字が読めるよう全体を暗めに沈めてある。
 */

const VB_W = 1600;
const VB_H = 1000;

function planks(): string {
  const vpX = 800;
  const vpY = -1400;
  const top = 396;
  let s = '';
  const n = 26;
  for (let i = 0; i < n; i++) {
    const xb0 = -900 + (i * 3400) / n;
    const xb1 = -900 + ((i + 1) * 3400) / n;
    const at = (xb: number, y: number) => vpX + ((xb - vpX) * (y - vpY)) / (VB_H - vpY);
    const shade = i % 3 === 0 ? '#6e4c30' : i % 3 === 1 ? '#76533a' : '#684629';
    s += `<path d="M${at(xb0, top).toFixed(1)} ${top} L${at(xb1, top).toFixed(1)} ${top} L${xb1.toFixed(1)} ${VB_H} L${xb0.toFixed(1)} ${VB_H} Z" fill="${shade}" stroke="#3b2717" stroke-width="2"/>`;
  }
  // 板の継ぎ目（横線）
  const rnd = seededRandom(11);
  for (let k = 0; k < 40; k++) {
    const y = top + 20 + rnd() * (VB_H - top - 20);
    const x = rnd() * VB_W;
    const len = 30 + ((y - top) / (VB_H - top)) * 90;
    s += `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l${len.toFixed(0)} 0" stroke="#3b2717" stroke-width="2" opacity="0.6"/>`;
  }
  return s;
}

function neighbourDesk(x: number, y: number, w: number, h: number, skew: number): string {
  const legH = h * 1.6;
  return `<g>
<path d="M${x + 10} ${y + h} l${skew * 0.2} ${legH} M${x + w - 10} ${y + h} l${skew * 0.2} ${legH}" stroke="#4a5560" stroke-width="${w * 0.04}"/>
<path d="M${x} ${y} L${x + w} ${y} L${x + w + skew} ${y + h} L${x + skew} ${y + h} Z" fill="#b98a55" stroke="#4a2f19" stroke-width="3"/>
<path d="M${x + skew} ${y + h} L${x + w + skew} ${y + h} L${x + w + skew} ${y + h + h * 0.12} L${x + skew} ${y + h + h * 0.12} Z" fill="#7a5532" stroke="#4a2f19" stroke-width="2"/>
<path d="M${x + w * 0.1} ${y + h * 0.3} L${x + w * 0.6} ${y + h * 0.3}" stroke="#d9b483" stroke-width="3" opacity="0.6"/>
</g>`;
}

export function classroomSvg(): string {
  const chalk = 'fill="none" stroke="#eef3ec" stroke-linecap="round" stroke-linejoin="round"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VB_W} ${VB_H}" width="${VB_W}" height="${VB_H}">
<defs>
  <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d7867"/><stop offset="1" stop-color="#a59e88"/></linearGradient>
  <radialGradient id="board" cx="0.5" cy="0.5" r="0.7"><stop offset="0" stop-color="#2a4237"/><stop offset="0.6" stop-color="#1B2A24"/><stop offset="1" stop-color="#13201b"/></radialGradient>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe0f2"/><stop offset="1" stop-color="#fdf3d6"/></linearGradient>
  <linearGradient id="light" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3c8" stop-opacity="0.32"/><stop offset="1" stop-color="#fff3c8" stop-opacity="0"/></linearGradient>
  <radialGradient id="vig" cx="0.5" cy="0.55" r="0.75"><stop offset="0.45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.62"/></radialGradient>
</defs>
<rect width="${VB_W}" height="396" fill="url(#wall)"/>
<g transform="translate(0 44)">
<!-- 窓 -->
<g>
  <rect x="34" y="40" width="190" height="250" fill="url(#sky)" stroke="#5d5a50" stroke-width="10"/>
  <path d="M129 40 L129 290 M34 165 L224 165" stroke="#5d5a50" stroke-width="8"/>
  <path d="M60 230 q30 -30 60 0 q20 -24 50 4" fill="#e8f2ea" opacity="0.8"/>
  <rect x="26" y="34" width="40" height="264" fill="#c9b07a" stroke="#6b5530" stroke-width="3"/>
</g>
<!-- 時計 -->
<g transform="translate(1460 110)">
  <circle r="54" fill="#f4f1ea" stroke="#3b3a36" stroke-width="9"/>
  ${Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return `<path d="M${(Math.sin(a) * 40).toFixed(1)} ${(-Math.cos(a) * 40).toFixed(1)} L${(Math.sin(a) * 46).toFixed(1)} ${(-Math.cos(a) * 46).toFixed(1)}" stroke="#3b3a36" stroke-width="${i % 3 === 0 ? 5 : 2.5}"/>`;
  }).join('')}
  <path d="M0 0 L22 -16 M0 0 L-6 -36" stroke="#2b2a26" stroke-width="5" stroke-linecap="round"/>
  <circle r="5" fill="#d9483a"/>
</g>
<!-- 掲示物 -->
<g>
  <rect x="1380" y="200" width="70" height="92" fill="#f4f1ea" transform="rotate(-3 1415 246)"/><rect x="1390" y="214" width="50" height="6" fill="#8aa0b0" transform="rotate(-3 1415 246)"/><rect x="1390" y="230" width="44" height="4" fill="#b9b2a0" transform="rotate(-3 1415 246)"/>
  <rect x="1470" y="196" width="80" height="96" fill="#f6e3a8" transform="rotate(2 1510 244)"/><circle cx="1510" cy="236" r="22" fill="none" stroke="#d9483a" stroke-width="6" transform="rotate(2 1510 244)"/>
  <circle cx="1415" cy="204" r="5" fill="#d9483a"/><circle cx="1510" cy="200" r="5" fill="#3b82f6"/>
</g>
<!-- 黒板 -->
<rect x="250" y="26" width="1100" height="288" rx="6" fill="#8a6038" stroke="#4a2f19" stroke-width="4"/>
<rect x="266" y="40" width="1068" height="258" fill="url(#board)"/>
<g opacity="0.08">${Array.from({ length: 9 }, (_, i) => `<path d="M${300 + i * 120} ${70 + (i % 3) * 60} q240 -18 420 12" stroke="#eef3ec" stroke-width="44" fill="none"/>`).join('')}</g>
<g opacity="0.55">
  <text x="320" y="104" font-family="'Yu Gothic','Hiragino Sans','Noto Sans JP',sans-serif" font-size="40" fill="#eef3ec">定規はじき 大会</text>
  <path d="M320 118 q140 8 300 -2" ${chalk} stroke-width="3"/>
  <text x="330" y="176" font-family="'Courier New',monospace" font-size="34" fill="#eef3ec">F = m · a</text>
  <text x="330" y="236" font-family="'Courier New',monospace" font-size="30" fill="#f6e3a8">v² = 2μgd</text>
  <g transform="translate(760 150) rotate(-12)"><rect x="0" y="0" width="230" height="36" ${chalk} stroke-width="4"/>${Array.from({ length: 12 }, (_, i) => `<path d="M${12 + i * 18} 0 l0 ${i % 2 ? 10 : 18}" ${chalk} stroke-width="3"/>`).join('')}</g>
  <path d="M1000 200 q40 -60 90 -20" ${chalk} stroke-width="4"/><path d="M1078 176 l14 4 l-6 14" ${chalk} stroke-width="4"/>
  <path d="M1140 120 l18 -34 l18 22 l18 -30 l18 30 l18 -22 l18 34 z" fill="none" stroke="#f6e3a8" stroke-width="4" stroke-linejoin="round"/>
  <text x="1150" y="160" font-family="'Courier New',monospace" font-size="22" fill="#f6e3a8">KING</text>
  <text x="1170" y="268" font-family="'Yu Gothic','Hiragino Sans','Noto Sans JP',sans-serif" font-size="28" fill="#f4a9a0">日直</text>
</g>
<!-- チョーク受け -->
<rect x="250" y="300" width="1100" height="16" fill="#6b4a2c" stroke="#3b2717" stroke-width="3"/>
<rect x="520" y="292" width="40" height="10" rx="4" fill="#f4f1ea"/><rect x="580" y="293" width="30" height="9" rx="4" fill="#f4a9a0"/><rect x="628" y="292" width="36" height="10" rx="4" fill="#f6e3a8"/>
<rect x="980" y="284" width="80" height="18" rx="3" fill="#3a4a6a" stroke="#1a2232" stroke-width="3"/><rect x="980" y="296" width="80" height="6" fill="#d8d4c8"/>
</g>
<!-- 幅木と床 -->
<rect x="0" y="380" width="${VB_W}" height="18" fill="#3e352b"/>
${planks()}
<!-- 窓から床に落ちる光 -->
<path d="M0 460 L260 404 L520 660 L0 830 Z" fill="url(#light)"/>
<path d="M0 860 L360 690 L640 1000 L0 1000 Z" fill="url(#light)" opacity="0.7"/>
<!-- 隣の机 -->
${neighbourDesk(40, 440, 200, 56, -30)}
${neighbourDesk(1360, 440, 200, 56, 30)}
${neighbourDesk(-140, 640, 300, 110, -60)}
${neighbourDesk(1440, 640, 300, 110, 60)}
<!-- 全体を沈めて HUD を読みやすく -->
<rect width="${VB_W}" height="${VB_H}" fill="#0d1612" opacity="0.38"/>
<rect width="${VB_W}" height="${VB_H}" fill="url(#vig)"/>
</svg>`;
}

/**
 * 背景イラストを画面サイズ（cover）で焼いた canvas を返す。SVG が読み込めていなければ null。
 */
export function bakeClassroomBackdrop(w: number, h: number, scale: number): HTMLCanvasElement | null {
  const src = rasterizeSvg('classroom', classroomSvg, VB_W * 1.25, VB_H * 1.25);
  if (!src) return null;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const k = Math.max(c.width / src.width, c.height / src.height);
  const dw = src.width * k;
  const dh = src.height * k;
  // 横長画面では上下を少し切る（上の壁は残す）
  ctx.drawImage(src, (c.width - dw) / 2, Math.min(0, (c.height - dh) * 0.2), dw, dh);
  return c;
}
