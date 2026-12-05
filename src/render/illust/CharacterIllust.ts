import type { CharacterStyle, HairStyle, UniformStyle } from '../fx/CharacterRig';
import { seededRandom, hashString } from '../fx/SeededNoise';
import { rasterizeSvg } from './SvgRaster';

/**
 * 【シリーズ共通】キャラクターの SVG イラスト素材（Claude 描き下ろし）
 *  レイヤー構成（頭の半径 r = 100 単位の座標系）
 *   torso      : 首の付け根を原点にした上半身（制服 6 種）
 *   headBack   : 後ろ髪・耳・首・顔の地（セル影つき）。原点は頭の中心
 *   headFront  : 前髪・ハイライト・バンダナ・王冠。原点は頭の中心
 *  目・眉・口・ほお・小物（メガネ等）は FaceRig がアニメーションさせながらコードで重ねる。
 */

const O = '#2b1c14';
const SW = 4.5;
/** 1 単位あたりのラスタ解像度（r=100 → 150px。頭半径 75px までは等倍以下で描ける） */
const RASTER_Q = 1.5;

const HEAD_BOX = { x: -210, y: -240, w: 420, h: 440 };
const TORSO_BOX = { x: -260, y: -80, w: 520, h: 280 };

function mix(hex: string, amt: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  if (!Number.isFinite(n)) return hex;
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (amt >= 0) {
    r += (255 - r) * amt;
    g += (255 - g) * amt;
    b += (255 - b) * amt;
  } else {
    r *= 1 + amt;
    g *= 1 + amt;
    b *= 1 + amt;
  }
  const h = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function wrap(box: { x: number; y: number; w: number; h: number }, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" width="${box.w * RASTER_Q}" height="${box.h * RASTER_Q}" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
}

function hairGrad(id: string, hair: string): string {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0.25" y2="1"><stop offset="0" stop-color="${mix(hair, 0.28)}"/><stop offset="0.45" stop-color="${hair}"/><stop offset="1" stop-color="${mix(hair, -0.38)}"/></linearGradient>`;
}

/** 輪の外周に沿ってギザギザ（交互半径）のパスを作る */
function jaggedRing(cx: number, cy: number, a0: number, a1: number, n: number, rIn: number, rOut: number, seed: number): string {
  const rnd = seededRandom(seed);
  let d = '';
  for (let i = 0; i <= n * 2; i++) {
    const t = a0 + ((a1 - a0) * i) / (n * 2);
    const rr = i % 2 === 0 ? rIn : rOut * (0.9 + rnd() * 0.2);
    const x = cx + Math.cos(t) * rr;
    const y = cy + Math.sin(t) * rr;
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  return d;
}

/** 輪郭線だけが外周に残る「くっついた円の集まり」（もこもこ髪） */
function blobCluster(circles: ReadonlyArray<[number, number, number]>, fill: string): string {
  const ring = (grow: number) => circles.map(([x, y, r]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(r + grow).toFixed(1)}"/>`).join('');
  return `<g fill="${O}">${ring(SW * 0.5)}</g><g fill="${fill}">${ring(-SW * 0.5)}</g>`;
}

// ---------------------------------------------------------------------------
// 顔の地
// ---------------------------------------------------------------------------

const FACE = 'M-100 -4 C-100 -62 -56 -102 0 -102 C56 -102 100 -62 100 -4 C100 46 66 90 0 102 C-66 90 -100 46 -100 -4 Z';

function faceBase(skin: string): string {
  const sS = mix(skin, -0.16);
  const sD = mix(skin, -0.3);
  return `
<defs><clipPath id="fc"><path d="${FACE}"/></clipPath>
<radialGradient id="sk" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="${mix(skin, 0.1)}"/><stop offset="0.7" stop-color="${skin}"/><stop offset="1" stop-color="${mix(skin, -0.08)}"/></radialGradient></defs>
<path d="M-34 66 L-38 150 L38 150 L34 66 Z" fill="${sS}" stroke="${O}" stroke-width="${SW}"/>
<path d="M-36 84 Q0 118 36 84 L37 104 Q0 132 -37 104 Z" fill="${sD}" opacity="0.7"/>
${[-1, 1]
  .map(
    (s) => `<ellipse cx="${s * 96}" cy="10" rx="17" ry="25" fill="${sS}" stroke="${O}" stroke-width="${SW}"/>
<path d="M${s * 92} -2 Q${s * 104} 8 ${s * 94} 22" fill="none" stroke="${sD}" stroke-width="4"/>`
  )
  .join('')}
<path d="${FACE}" fill="url(#sk)"/>
<g clip-path="url(#fc)">
  <path d="M58 -96 C98 -52 106 28 72 78 C54 96 24 104 0 108 L130 110 L130 -110 Z" fill="${sS}" opacity="0.55"/>
  <ellipse cx="0" cy="-74" rx="104" ry="34" fill="${sS}" opacity="0.55"/>
  <path d="M-8 30 Q-2 42 6 38" fill="none" stroke="${sD}" stroke-width="3.5"/>
  <ellipse cx="-50" cy="-26" rx="26" ry="15" fill="#ffffff" opacity="0.16"/>
</g>
<path d="${FACE}" fill="none" stroke="${O}" stroke-width="${SW}"/>`;
}

// ---------------------------------------------------------------------------
// 髪
// ---------------------------------------------------------------------------

function hairBack(style: HairStyle, hair: string, seed: number): string {
  const d = mix(hair, -0.4);
  const st = `stroke="${O}" stroke-width="${SW}"`;
  switch (style) {
    case 'hime':
      return `<path d="M-114 -20 C-120 -102 -66 -132 0 -132 C66 -132 120 -102 114 -20 L122 150 C84 162 44 154 0 148 C-44 154 -84 162 -122 150 Z" fill="${d}" ${st}/>
<g fill="none" stroke="${mix(hair, -0.55)}" stroke-width="3" opacity="0.6"><path d="M-108 20 L-112 140"/><path d="M108 20 L112 140"/><path d="M-96 40 L-98 146"/><path d="M96 40 L98 146"/></g>`;
    case 'spiky':
      return `<path d="${jaggedRing(0, -8, Math.PI * 0.95, Math.PI * 2.05, 9, 104, 150, seed)} Z" fill="${d}" ${st}/>`;
    case 'frizz': {
      const cs: Array<[number, number, number]> = [];
      for (let i = 0; i <= 12; i++) {
        const t = Math.PI * 0.85 + (Math.PI * 1.3 * i) / 12;
        cs.push([Math.cos(t) * 118, -10 + Math.sin(t) * 112, 42]);
      }
      cs.push([-118, 50, 38], [118, 50, 38], [-100, 86, 32], [100, 86, 32]);
      return blobCluster(cs, d);
    }
    case 'labmop':
      return `<path d="${jaggedRing(0, -6, Math.PI * 0.82, Math.PI * 2.18, 11, 112, 132, seed)} Z" fill="${d}" ${st}/>`;
    case 'buzz':
      return `<path d="M-102 0 C-105 -66 -58 -108 0 -109 C58 -108 105 -66 102 0 Z" fill="${d}" ${st}/>`;
    case 'slick':
      return `<path d="M-106 44 C-116 -72 -66 -120 0 -122 C66 -120 116 -72 106 44 C90 30 -90 30 -106 44 Z" fill="${d}" ${st}/>`;
    case 'pompadour':
    case 'messy':
    default:
      return `<path d="M-110 30 C-122 -72 -70 -124 0 -126 C70 -124 122 -72 110 30 Z" fill="${d}" ${st}/>`;
  }
}

function hairFront(style: HairStyle, hair: string, seed: number): string {
  const hi = mix(hair, 0.45);
  const sh = mix(hair, -0.45);
  const st = `stroke="${O}" stroke-width="${SW}"`;
  const g = `<defs>${hairGrad('hg', hair)}</defs>`;
  const shine = (d: string, w = 7) => `<path d="${d}" fill="none" stroke="${hi}" stroke-width="${w}" opacity="0.75"/>`;
  switch (style) {
    case 'messy':
      return `${g}<path d="M-106 -6 C-112 -82 -62 -124 0 -124 C64 -124 112 -84 106 -4 L92 -30 L84 -4 L70 -42 L52 -20 L40 -54 L22 -28 L6 -60 L-12 -30 L-28 -58 L-44 -26 L-62 -50 L-74 -18 L-90 -42 Z" fill="url(#hg)" ${st}/>
<path d="M8 -122 Q28 -156 56 -146 Q36 -140 30 -120" fill="${hair}" ${st}/>
${shine('M-70 -88 Q-40 -106 -14 -108')}${shine('M14 -110 Q40 -106 60 -92', 5)}
<path d="M-60 -48 L-52 -74 M-10 -54 L-4 -84 M40 -50 L46 -76" stroke="${sh}" stroke-width="3.5"/>`;
    case 'hime':
      return `${g}<path d="M-104 -20 C-110 -88 -60 -126 0 -126 C60 -126 110 -88 104 -20 Q60 -30 30 -24 Q0 -32 -30 -24 Q-60 -30 -104 -20 Z" fill="url(#hg)" ${st}/>
<path d="M-106 -26 L-78 -24 L-76 74 L-98 80 Z" fill="${hair}" ${st}/><path d="M106 -26 L78 -24 L76 74 L98 80 Z" fill="${hair}" ${st}/>
${shine('M-74 -84 Q-40 -104 -10 -106', 8)}${shine('M14 -106 Q44 -102 72 -84', 8)}
<path d="M-50 -30 L-46 -70 M0 -30 L0 -76 M50 -30 L46 -70" stroke="${sh}" stroke-width="3" opacity="0.7"/>`;
    case 'pompadour':
      return `${g}<path d="M-104 -2 C-110 -70 -64 -110 0 -112 C64 -110 110 -70 104 -2 L94 -40 Q0 -64 -94 -40 Z" fill="url(#hg)" ${st}/>
<path d="M-86 -80 C-100 -152 -20 -184 54 -172 C118 -160 132 -110 100 -84 C72 -62 -62 -60 -86 -80 Z" fill="url(#hg)" ${st}/>
<path d="M-44 -108 C-14 -154 62 -154 86 -114" fill="none" stroke="${sh}" stroke-width="5"/>
<path d="M-22 -96 C10 -132 62 -130 76 -100" fill="none" stroke="${sh}" stroke-width="4"/>
${shine('M-56 -132 C-30 -164 20 -170 50 -160', 8)}
<path d="M-94 -36 Q-80 -62 -60 -70 M94 -36 Q80 -62 60 -70" fill="none" stroke="${hi}" stroke-width="3" opacity="0.6"/>`;
    case 'spiky':
      return `${g}<path d="M-60 -98 L-104 -150 L-44 -118 L-46 -176 L-8 -122 L18 -188 L34 -120 L84 -164 L68 -100 Z" fill="url(#hg)" ${st}/>
<path d="M-106 -6 C-112 -76 -62 -120 0 -120 C62 -120 112 -76 106 -6 L88 -46 L76 -10 L58 -56 L36 -18 L20 -64 L0 -24 L-18 -66 L-36 -20 L-56 -58 L-74 -14 L-90 -50 Z" fill="url(#hg)" ${st}/>
${shine('M-66 -90 L-40 -104', 6)}${shine('M10 -108 L30 -104', 6)}
<path d="M-36 -24 L-40 -60 M36 -22 L40 -58" stroke="${sh}" stroke-width="3.5"/>`;
    case 'frizz': {
      const cs: Array<[number, number, number]> = [];
      for (let i = 0; i <= 9; i++) {
        const t = Math.PI * 1.08 + (Math.PI * 0.84 * i) / 9;
        cs.push([Math.cos(t) * 94, -6 + Math.sin(t) * 92, 28]);
      }
      for (let x = -66; x <= 66; x += 33) cs.push([x, -56 + Math.abs(x) * 0.12, 22]);
      const rnd = seededRandom(seed);
      let curls = '';
      for (const [x, y] of cs) {
        if (rnd() < 0.3) curls += `<path d="M${x - 8} ${y} q8 -10 14 0 q-4 8 -10 2" fill="none" stroke="${sh}" stroke-width="3"/>`;
      }
      return `${blobCluster(cs, hair)}${curls}${shine('M-60 -96 Q-30 -112 -4 -112', 7)}`;
    }
    case 'slick':
      return `${g}<path d="M-104 -4 C-112 -78 -62 -118 0 -118 C62 -118 112 -78 104 -4 L98 -40 C70 -62 30 -60 0 -56 C-30 -60 -70 -62 -98 -40 Z" fill="url(#hg)" ${st}/>
<g fill="none" stroke="${sh}" stroke-width="3"><path d="M-84 -50 C-60 -98 40 -112 86 -66"/><path d="M-70 -58 C-40 -90 30 -100 70 -64"/><path d="M-90 -36 C-80 -70 -40 -96 10 -104"/></g>
${shine('M-50 -96 C-10 -114 40 -110 70 -88', 7)}
<path d="M54 -60 C66 -44 60 -34 68 -22" fill="none" stroke="${O}" stroke-width="${SW + 5}"/><path d="M54 -60 C66 -44 60 -34 68 -22" fill="none" stroke="${hair}" stroke-width="5"/>`;
    case 'labmop':
      return `${g}<path d="M-110 12 C-122 -82 -62 -130 0 -128 C62 -130 122 -82 110 12 L96 -14 L88 10 L74 -24 L60 -4 L48 -30 L30 -10 L18 -34 L0 -14 L-16 -36 L-30 -12 L-48 -32 L-62 -6 L-76 -28 L-90 6 L-96 -20 Z" fill="url(#hg)" ${st}/>
<path d="M0 -126 C-10 -164 34 -176 28 -146" fill="none" stroke="${O}" stroke-width="${SW + 5}"/><path d="M0 -126 C-10 -164 34 -176 28 -146" fill="none" stroke="${hair}" stroke-width="5"/>
${shine('M-70 -92 Q-40 -112 -6 -114', 7)}
<path d="M-40 -30 L-34 -62 M20 -32 L26 -64 M70 -26 L64 -56" stroke="${sh}" stroke-width="3"/>`;
    case 'buzz': {
      const rnd = seededRandom(seed);
      let dots = '';
      for (let i = 0; i < 70; i++) {
        const x = (rnd() - 0.5) * 180;
        const y = -100 + rnd() * 56;
        if (x * x / 8100 + (y + 50) * (y + 50) / 3600 > 1.1) continue;
        dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.8"/>`;
      }
      return `${g}<path d="M-101 -6 C-104 -68 -58 -108 0 -108 C58 -108 104 -68 101 -6 L92 -30 L80 -50 L40 -58 L0 -50 L-40 -58 L-80 -50 L-92 -30 Z" fill="url(#hg)" ${st}/>
<path d="M-101 -10 L-90 -10 L-90 20 L-99 22 Z M101 -10 L90 -10 L90 20 L99 22 Z" fill="${hair}" ${st}/>
<g fill="${sh}" opacity="0.55">${dots}</g>${shine('M-50 -92 Q-10 -104 30 -100', 6)}`;
    }
    default:
      return '';
  }
}

function headwear(style: CharacterStyle): string {
  let s = '';
  if (style.bandana) {
    const red = '#d9483a';
    const dk = mix(red, -0.35);
    s += `<path d="M112 -48 L158 -26 L146 -4 Z" fill="${dk}" stroke="${O}" stroke-width="${SW}"/>
<path d="M112 -50 L150 -80 L162 -56 Z" fill="${red}" stroke="${O}" stroke-width="${SW}"/>
<path d="M-108 -58 C-60 -86 60 -86 108 -58 L104 -32 C60 -58 -60 -58 -104 -32 Z" fill="${red}" stroke="${O}" stroke-width="${SW}"/>
<path d="M-100 -40 C-60 -62 60 -62 100 -40" fill="none" stroke="${dk}" stroke-width="5" opacity="0.6"/>
<circle cx="110" cy="-46" r="13" fill="${red}" stroke="${O}" stroke-width="${SW}"/>
<g fill="#fff6ea" opacity="0.9">${[-70, -35, 0, 35, 70].map((x) => `<circle cx="${x}" cy="${-62 + Math.abs(x) * 0.08 - (x === 0 ? 8 : 0)}" r="4.5"/>`).join('')}</g>`;
  }
  if (style.crown) {
    s += `<defs><linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset="0.5" stop-color="#f2b705"/><stop offset="1" stop-color="#a87600"/></linearGradient></defs>
<path d="M-62 -94 L-78 -176 L-34 -132 L0 -192 L34 -132 L78 -176 L62 -94 Q0 -108 -62 -94 Z" fill="url(#gold)" stroke="#5c3d00" stroke-width="${SW}"/>
<path d="M-62 -110 Q0 -124 62 -110" fill="none" stroke="#5c3d00" stroke-width="3.5"/>
<circle cx="-78" cy="-178" r="7" fill="#ffe27a" stroke="#5c3d00" stroke-width="3"/><circle cx="0" cy="-194" r="8" fill="#ffe27a" stroke="#5c3d00" stroke-width="3"/><circle cx="78" cy="-178" r="7" fill="#ffe27a" stroke="#5c3d00" stroke-width="3"/>
<ellipse cx="0" cy="-114" rx="11" ry="9" fill="#d9483a" stroke="#5c3d00" stroke-width="3"/><circle cx="-36" cy="-110" r="6" fill="#3b82f6" stroke="#5c3d00" stroke-width="2.5"/><circle cx="36" cy="-110" r="6" fill="#10b981" stroke="#5c3d00" stroke-width="2.5"/>
<path d="M-48 -148 L-40 -120" stroke="#fff6c8" stroke-width="4" opacity="0.8"/>`;
  }
  return s;
}

// ---------------------------------------------------------------------------
// 制服（上半身）
// ---------------------------------------------------------------------------

const TORSO = 'M-216 60 C-212 -10 -170 -44 -100 -48 L-42 -38 L42 -38 L100 -48 C170 -44 212 -10 216 60 L224 200 L-224 200 Z';

function torso(u: UniformStyle, accent: string, skin: string): string {
  const pal: Record<UniformStyle, { body: string; trim: string }> = {
    gakuran: { body: '#1f2a44', trim: '#c9a227' },
    banchou: { body: '#151922', trim: '#f2b705' },
    sailor: { body: '#1f2a44', trim: '#f4f1ea' },
    blazer: { body: '#2c3446', trim: '#c9a227' },
    labcoat: { body: '#eef1f0', trim: '#9fb0ad' },
    cardigan: { body: '#b89c74', trim: '#f4f1ea' }
  };
  const { body, trim } = pal[u];
  const st = `stroke="${O}" stroke-width="${SW}"`;
  const dark = mix(body, -0.3);
  let s = `<defs><linearGradient id="tb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(body, 0.12)}"/><stop offset="1" stop-color="${mix(body, -0.25)}"/></linearGradient></defs>
<path d="M-28 -60 L-30 -20 L30 -20 L28 -60 Z" fill="${mix(skin, -0.18)}"/>
<path d="${TORSO}" fill="url(#tb)" ${st}/>
<ellipse cx="-130" cy="-24" rx="60" ry="14" transform="rotate(-10 -130 -24)" fill="#ffffff" opacity="0.08"/>
<ellipse cx="130" cy="-24" rx="60" ry="14" transform="rotate(10 130 -24)" fill="#ffffff" opacity="0.05"/>
<path d="M-150 10 Q-140 90 -152 200 M150 10 Q140 90 152 200" fill="none" stroke="${dark}" stroke-width="4" opacity="0.6"/>`;
  const btn = (y: number, c = trim) =>
    `<circle cx="0" cy="${y}" r="9" fill="${c}" stroke="${O}" stroke-width="3"/><circle cx="-3" cy="${y - 3}" r="3" fill="#ffffff" opacity="0.6"/>`;
  switch (u) {
    case 'gakuran':
      s += `<path d="M0 -6 L0 200" stroke="${dark}" stroke-width="4"/>
<path d="M-48 -42 L48 -42 L44 -4 Q0 6 -44 -4 Z" fill="${mix(body, -0.12)}" ${st}/>
<path d="M-44 -10 Q0 0 44 -10" fill="none" stroke="#f4f1ea" stroke-width="3" opacity="0.8"/>
<path d="M-30 -36 l8 0 M22 -36 l8 0" stroke="${trim}" stroke-width="5"/>${btn(22)}${btn(70)}${btn(118)}`;
      break;
    case 'banchou':
      s += `<path d="M-50 -38 L0 130 L50 -38 Z" fill="#f4f1ea" ${st}/>
<path d="M-50 -40 L-104 -30 L-24 170 L-8 130 Z" fill="#b3262e" ${st}/><path d="M50 -40 L104 -30 L24 170 L8 130 Z" fill="#b3262e" ${st}/>
<path d="M-58 -42 L-112 -32 L-44 180 L-30 176 Z" fill="${body}" ${st}/><path d="M58 -42 L112 -32 L44 180 L30 176 Z" fill="${body}" ${st}/>
<path d="M-108 -30 L-40 176 M108 -30 L40 176" stroke="${trim}" stroke-width="3" opacity="0.9"/>
<path d="M-20 10 Q0 30 20 10" fill="none" stroke="${trim}" stroke-width="4"/>`;
      break;
    case 'sailor':
      s += `<path d="M-40 -38 L0 70 L40 -38 Z" fill="#f4f1ea" ${st}/>
<path d="M-124 -46 L-44 -40 L0 76 L-60 64 Z" fill="${body}" ${st}/><path d="M124 -46 L44 -40 L0 76 L60 64 Z" fill="${body}" ${st}/>
<path d="M-112 -36 L-48 -32 L-4 62 M112 -36 L48 -32 L4 62" fill="none" stroke="${trim}" stroke-width="4"/>
<path d="M0 66 L-46 46 L-40 92 Z M0 66 L46 46 L40 92 Z" fill="${accent}" ${st}/><path d="M-8 64 L-22 130 L-6 124 L0 80 L6 124 L22 130 L8 64" fill="${mix(accent, -0.15)}" ${st}/>
<rect x="-12" y="56" width="24" height="20" rx="6" fill="${accent}" ${st}/>`;
      break;
    case 'blazer':
      s += `<path d="M-46 -38 L0 120 L46 -38 Z" fill="#f4f1ea" ${st}/>
<path d="M-12 -24 L12 -24 L18 100 L0 124 L-18 100 Z" fill="${accent}" ${st}/><path d="M-12 -24 L12 -24 L8 -8 L-8 -8 Z" fill="${mix(accent, -0.2)}"/>
<path d="M-48 -42 L-100 -26 L-30 140 L-8 104 Z" fill="${mix(body, -0.12)}" ${st}/><path d="M48 -42 L100 -26 L30 140 L8 104 Z" fill="${mix(body, -0.12)}" ${st}/>
<path d="M-140 40 l40 0 l-4 30 l-32 0 Z" fill="${mix(body, -0.08)}" stroke="${O}" stroke-width="3"/><circle cx="-120" cy="50" r="9" fill="${trim}" stroke="${O}" stroke-width="2.5"/>`;
      break;
    case 'labcoat':
      s += `<path d="M-46 -38 L0 110 L46 -38 Z" fill="#cfe3ea" ${st}/>
<path d="M-8 -26 L8 -26 L12 86 L0 102 L-12 86 Z" fill="${accent}" stroke="${O}" stroke-width="3"/>
<path d="M-50 -42 L-104 -24 L-28 150 L-6 104 Z" fill="#f8faf9" ${st}/><path d="M50 -42 L104 -24 L28 150 L6 104 Z" fill="#f8faf9" ${st}/>
<path d="M-96 -18 L-34 130 M96 -18 L34 130" stroke="${trim}" stroke-width="3" opacity="0.8"/>
<path d="M88 40 l14 -40 M104 40 l8 -36 M118 40 l2 -32" stroke-width="7" stroke="#3b82f6"/><path d="M104 40 l8 -36" stroke="#d9483a" stroke-width="7"/>
<path d="M80 36 L136 36 L134 96 L82 96 Z" fill="#f8faf9" ${st}/>`;
      break;
    case 'cardigan':
      s += `<path d="M-52 -38 L0 96 L52 -38 Z" fill="#f4f1ea" ${st}/>
<path d="M-40 -40 L-14 -12 L-2 -38 Z M40 -40 L14 -12 L2 -38 Z" fill="#ffffff" stroke="${O}" stroke-width="3"/>
<path d="M-8 -20 L8 -20 L12 70 L0 86 L-12 70 Z" fill="${accent}" stroke="${O}" stroke-width="3"/>
<path d="M-52 -40 L-4 96 L-4 200 M52 -40 L4 96 L4 200" fill="none" stroke="${mix(body, -0.25)}" stroke-width="12"/>
<path d="M-52 -40 L-4 96 L-4 200 M52 -40 L4 96 L4 200" fill="none" stroke="${O}" stroke-width="2" opacity="0.5"/>
<g fill="none" stroke="${mix(body, -0.12)}" stroke-width="2" opacity="0.7">${[-180, -150, -120, -90, 90, 120, 150, 180].map((x) => `<path d="M${x} 0 L${x + (x < 0 ? -4 : 4)} 200"/>`).join('')}</g>
${[40, 90, 140].map((y) => `<circle cx="-14" cy="${y + 30}" r="6" fill="#f4f1ea" stroke="${O}" stroke-width="2.5"/>`).join('')}`;
      break;
  }
  return s;
}

// ---------------------------------------------------------------------------
// 公開 API
// ---------------------------------------------------------------------------

function styleKey(s: CharacterStyle): string {
  return [s.hair, s.hairHex, s.uniform, s.accentHex, s.skinHex, s.bandana ? 'b' : '', s.crown ? 'c' : ''].join('|');
}

function blit(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, box: { x: number; y: number; w: number; h: number }, r: number): void {
  const k = r / 100;
  ctx.drawImage(img, box.x * k, box.y * k, box.w * k, box.h * k);
}

export function illustHeadBackSvg(style: CharacterStyle): string {
  const seed = hashString(styleKey(style));
  return wrap(HEAD_BOX, hairBack(style.hair, style.hairHex, seed) + faceBase(style.skinHex));
}

export function illustHeadFrontSvg(style: CharacterStyle): string {
  const seed = hashString(styleKey(style)) + 7;
  return wrap(HEAD_BOX, hairFront(style.hair, style.hairHex, seed) + headwear(style));
}

export function illustTorsoSvg(style: CharacterStyle): string {
  return wrap(TORSO_BOX, torso(style.uniform, style.accentHex, style.skinHex));
}

/** 後ろ髪＋耳＋首＋顔の地。焼き上がっていなければ false（コード描画にフォールバック） */
export function drawIllustHeadBack(ctx: CanvasRenderingContext2D, style: CharacterStyle, r: number): boolean {
  const img = rasterizeSvg(`hb:${styleKey(style)}`, () => illustHeadBackSvg(style), HEAD_BOX.w * RASTER_Q, HEAD_BOX.h * RASTER_Q);
  if (!img) return false;
  blit(ctx, img, HEAD_BOX, r);
  return true;
}

export function drawIllustHeadFront(ctx: CanvasRenderingContext2D, style: CharacterStyle, r: number): boolean {
  const img = rasterizeSvg(`hf:${styleKey(style)}`, () => illustHeadFrontSvg(style), HEAD_BOX.w * RASTER_Q, HEAD_BOX.h * RASTER_Q);
  if (!img) return false;
  blit(ctx, img, HEAD_BOX, r);
  return true;
}

export function drawIllustTorso(ctx: CanvasRenderingContext2D, style: CharacterStyle, r: number): boolean {
  const img = rasterizeSvg(`to:${styleKey(style)}`, () => illustTorsoSvg(style), TORSO_BOX.w * RASTER_Q, TORSO_BOX.h * RASTER_Q);
  if (!img) return false;
  blit(ctx, img, TORSO_BOX, r);
  return true;
}

/** 3 レイヤーとも焼き上がっているか（揃うまではコード描画を使い、レイヤーの混在を避ける） */
export function illustReady(style: CharacterStyle): boolean {
  const k = styleKey(style);
  const a = rasterizeSvg(`hb:${k}`, () => illustHeadBackSvg(style), HEAD_BOX.w * RASTER_Q, HEAD_BOX.h * RASTER_Q);
  const b = rasterizeSvg(`hf:${k}`, () => illustHeadFrontSvg(style), HEAD_BOX.w * RASTER_Q, HEAD_BOX.h * RASTER_Q);
  const c = rasterizeSvg(`to:${k}`, () => illustTorsoSvg(style), TORSO_BOX.w * RASTER_Q, TORSO_BOX.h * RASTER_Q);
  return a !== null && b !== null && c !== null;
}
