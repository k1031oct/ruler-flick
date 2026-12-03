import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const outDir = path.join(rootDir, 'store-assets');

const WIDTH = 630;
const HEIGHT = 500;

// --- 外部依存ゼロ PNG エンコーダ ---
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const rowOffset = y * (w * 4 + 1);
    raw[rowOffset] = 0;
    rgba.copy(raw, rowOffset + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

// --- 5x7 チョークドットフォント（package.json の任意の英語タイトル・シリーズ番号を自動描画） ---
const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '[': ['01110', '01000', '01000', '01000', '01000', '01000', '01110'],
  ']': ['01110', '00010', '00010', '00010', '00010', '00010', '01110'],
  '/': ['00001', '00010', '00100', '00100', '01000', '10000', '00000'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

function blendPixel(rgba, x, y, r, g, b, a) {
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT || a <= 0) return;
  const idx = (y * WIDTH + x) * 4;
  const alpha = Math.min(1, a);
  rgba[idx] = Math.round(rgba[idx] * (1 - alpha) + r * alpha);
  rgba[idx + 1] = Math.round(rgba[idx + 1] * (1 - alpha) + g * alpha);
  rgba[idx + 2] = Math.round(rgba[idx + 2] * (1 - alpha) + b * alpha);
  rgba[idx + 3] = 255;
}

function drawBitmapText(rgba, text, centerX, topY, scale, color, shadow = true) {
  const upper = String(text).toUpperCase();
  const charW = 5 * scale;
  const gap = Math.max(2, scale);
  const totalW = upper.length * charW + Math.max(0, upper.length - 1) * gap;
  let curX = Math.round(centerX - totalW * 0.5);

  for (let i = 0; i < upper.length; i++) {
    const glyph = FONT_5X7[upper[i]] ?? FONT_5X7[' '];
    for (let gr = 0; gr < 7; gr++) {
      for (let gc = 0; gc < 5; gc++) {
        if (glyph[gr][gc] !== '1') continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const px = curX + gc * scale + sx;
            const py = topY + gr * scale + sy;
            if (shadow) blendPixel(rgba, px + 3, py + 3, 10, 16, 13, 0.65);
            blendPixel(rgba, px, py, color[0], color[1], color[2], color[3] ?? 1);
          }
        }
      }
    }
    curX += charW + gap;
  }
}

function sdRoundBox(px, py, cx, cy, hx, hy, r, angleRad = 0) {
  const dx = px - cx;
  const dy = py - cy;
  const c = Math.cos(-angleRad);
  const s = Math.sin(-angleRad);
  const lx = Math.abs(dx * c - dy * s) - hx + r;
  const ly = Math.abs(dx * s + dy * c) - hy + r;
  return Math.hypot(Math.max(lx, 0), Math.max(ly, 0)) + Math.min(Math.max(lx, ly), 0) - r;
}

function loadSeriesMetadata() {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const meta = pkg.seriesMeta ?? {};
  return {
    version: pkg.version ?? '1.0.0',
    gameId: meta.gameId ?? pkg.name ?? 'series-game',
    seriesIndex: meta.seriesIndex ?? '01/06',
    title: meta.title ?? String(pkg.name ?? 'GAME').toUpperCase(),
    subtitle: meta.subtitle ?? '4D SPACE PHYSICS MICRO-GAME',
    taglineJa: meta.taglineJa ?? '黒板スレート × 4D空間パケット物理ショートゲーム',
    storeUrl: meta.storeUrl ?? `https://k1031oct.itch.io/${pkg.name ?? 'game'}`,
    hashtags: Array.isArray(meta.hashtags) ? meta.hashtags : ['SurrealSchoolLab', 'indiegame']
  };
}

/**
 * 黒板スレート(#1B2A24) ＋ チョーク二重枠 ＋ 赤ペン先生の花丸スタンプ ＋ [SERIES: XX/06] 刻印入り
 * itch.io ストアカバー画像 (630x500) をプロシージャル生成する
 */
function generateSeriesCoverImage() {
  const meta = loadSeriesMetadata();
  const rgba = Buffer.alloc(WIDTH * HEIGHT * 4);

  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const idx = (y * WIDTH + x) * 4;
      const distCenter = Math.hypot((x - WIDTH * 0.5) / WIDTH, (y - HEIGHT * 0.46) / HEIGHT);

      // 1. 深緑の黒板スレート (#1B2A24 = 27, 42, 36) ベース＋周辺減光＋微細チョーク粉ノイズ
      const vignette = Math.max(0.68, 1.08 - distCenter * 0.65);
      const grain = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const dust = (grain - Math.floor(grain) - 0.5) * 6;
      let r = Math.max(12, Math.min(255, Math.round(27 * vignette + dust)));
      let g = Math.max(18, Math.min(255, Math.round(42 * vignette + dust)));
      let b = Math.max(15, Math.min(255, Math.round(36 * vignette + dust)));

      // 物理観測計器チョーク方眼グリッド
      if (x % 42 === 0 || y % 42 === 0) {
        r = Math.round(r * 0.92 + 244 * 0.08);
        g = Math.round(g * 0.92 + 241 * 0.08);
        b = Math.round(b * 0.92 + 234 * 0.08);
      }

      // 外周の二重チョーク枠線
      const outerBox = sdRoundBox(x, y, WIDTH * 0.5, HEIGHT * 0.5, WIDTH * 0.5 - 12, HEIGHT * 0.5 - 12, 16);
      if (Math.abs(outerBox) < 1.3 || Math.abs(outerBox + 6) < 0.8) {
        r = Math.round(r * 0.45 + 244 * 0.55);
        g = Math.round(g * 0.45 + 241 * 0.55);
        b = Math.round(b * 0.45 + 234 * 0.55);
      }

      // 中央ミニチュア木目デスク (2.5D アイソメ風プレート)
      const deskD = sdRoundBox(x, y, 315, 226, 206, 108, 14, -0.06);
      if (deskD < 14 && deskD > 0) {
        const sh = (1 - deskD / 14) * 0.45;
        r = Math.round(r * (1 - sh));
        g = Math.round(g * (1 - sh));
        b = Math.round(b * (1 - sh));
      }
      if (deskD <= 0) {
        const woodWave = Math.sin((y + x * 0.1) * 0.18) * 8;
        r = Math.round(188 + woodWave);
        g = Math.round(138 + woodWave * 0.8);
        b = Math.round(82 + woodWave * 0.5);
        if (deskD > -3.2) {
          r = 244;
          g = 241;
          b = 234;
        }
      }

      // 水色チョーク (--accent-physics #4CC9F0) エアクッション波紋リング
      const ringDist = Math.hypot(x - 295, y - 234);
      if (Math.abs(ringDist - 68) < 1.8 || Math.abs(ringDist - 92) < 1.3) {
        r = Math.round(r * 0.35 + 76 * 0.65);
        g = Math.round(g * 0.35 + 201 * 0.65);
        b = Math.round(b * 0.35 + 240 * 0.65);
      }

      // 斜めにしなるクリアブルー定規
      const rulerD = sdRoundBox(x, y, 292, 232, 98, 22, 5, -0.32);
      if (rulerD <= 0) {
        r = Math.round(r * 0.22 + 76 * 0.78);
        g = Math.round(g * 0.22 + 201 * 0.78);
        b = Math.round(b * 0.22 + 240 * 0.78);
        if (rulerD > -2.4) {
          r = 244;
          g = 241;
          b = 234;
        }
      }

      // 黄チョーク (#F2B705) 六角鉛筆＆キャップ
      const penD = sdRoundBox(x, y, 396, 178, 56, 9, 4, -0.78);
      if (penD <= 0) {
        r = 242;
        g = 183;
        b = 5;
      }

      // 右上：赤ペン先生の手描き花丸スタンプ (#E05A47 = 224, 90, 71)
      const hx = x - 548;
      const hy = y - 78;
      const hRad = Math.hypot(hx, hy);
      const hTh = Math.atan2(hy, hx);
      const petalTarget = 38 * (0.74 + 0.26 * Math.abs(Math.sin(hTh * 2.5)));
      const spiralR = ((hTh + Math.PI) / (Math.PI * 2)) * 11;
      const inSpiral =
        hRad < 25 && (Math.abs(hRad - spiralR) < 2.1 || Math.abs(hRad - (spiralR + 11)) < 2.1);
      if (Math.abs(hRad - petalTarget) < 2.4 || inSpiral) {
        r = 224;
        g = 90;
        b = 71;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }

  // 上部左バッジ: SURREAL SCHOOL LAB [SERIES: 01/06]
  drawBitmapText(rgba, `SURREAL SCHOOL LAB [SERIES:${meta.seriesIndex}]`, 238, 34, 2, [242, 183, 5, 1]);

  // 下部メインタイトル ＆ サブタイトル
  drawBitmapText(rgba, meta.title, WIDTH * 0.5, 376, 6, [244, 241, 234, 1]);
  drawBitmapText(rgba, meta.subtitle, WIDTH * 0.5, 436, 2, [184, 196, 190, 1]);
  drawBitmapText(rgba, 'WEB DEMO + FREE WINDOWS EDITION', WIDTH * 0.5, 462, 2, [82, 183, 136, 1]);

  fs.mkdirSync(outDir, { recursive: true });
  const coverPath = path.join(outDir, 'cover.png');
  fs.writeFileSync(coverPath, encodePng(WIDTH, HEIGHT, rgba));
  console.log(`[series-cli] Generated cover image (630x500): ${coverPath}`);
}

/**
 * package.json メタデータと CHANGELOG.md から X告知文・itch.io Devlog テンプレートを一括生成する
 */
function generatePromoTemplates() {
  const meta = loadSeriesMetadata();
  const tagsStr = meta.hashtags.map((h) => `#${h}`).join(' ');

  const promoMd = `# Promos & Devlog Kit — ${meta.title} (v${meta.version})

Generated automatically by \`scripts/series-cli/index.mjs\` from \`package.json (seriesMeta)\`.

---

## 1. X (Twitter) 告知投稿テンプレート（日本語）

\`\`\`text
【新作/更新】${meta.taglineJa}
『${meta.title}』v${meta.version} [SERIES: ${meta.seriesIndex}] を公開しました！🏫📐

・ブラウザですぐ触れるWEBテストプレイ対応
・ベストショットを黒板枠付きGIFで1クリック保存＆URL共有
・全ステージ収録のWindows本編も無料($0/投げ銭歓迎)！

▼今すぐプレイ＆DL
${meta.storeUrl}
${tagsStr}
\`\`\`

## 2. X (Twitter) Post Template (English)

\`\`\`text
${meta.title} v${meta.version} [SERIES: ${meta.seriesIndex}] is LIVE on itch.io! 🏫📐
${meta.subtitle} — Chalkboard slate UI, red-pen grading stamps & 1-click GIF replay sharing!

▶ Play Web Demo or Download Full Windows Edition ($0 / Donate):
${meta.storeUrl}
${tagsStr}
\`\`\`

---

## 3. itch.io Devlog Template (Copy & Paste to "New Post")

**Title:**
\`v${meta.version} Update — ${meta.title} [SERIES: ${meta.seriesIndex}] Chalkboard UI, Daily Challenge & Common Series Kit!\`

**Body:**
\`\`\`markdown
**${meta.title} v${meta.version}** (\`[SERIES: ${meta.seriesIndex}]\`) is now available!

👉 **Play Web Test-Play or Download Full Windows Edition ($0 / Donate):**
${meta.storeUrl}

### Highlights
- **Unified Chalkboard Slate & Red-Pen Stamp UI**: Crisp instrument HUD, monospace readouts, and animated flower-circle grading stamps!
- **Daily Challenge Seed**: Compete on the exact same daily stage & seed worldwide—no server required!
- **1-Click GIF Save & Replay URL Share**: Frame your best shots in chalkboard slate and share deterministic \`?replay=\` links.
- **Free Web Demo + Full Windows Download**: Try instantly in your browser, then grab the full Windows \`.exe\` for free (donations appreciated!).
\`\`\`
`;

  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'PROMO_KIT.md');
  fs.writeFileSync(outPath, promoMd, 'utf8');
  console.log(`[series-cli] Generated promo & devlog templates: ${outPath}`);
}

const cmd = process.argv[2] ?? 'all';
if (cmd === 'cover' || cmd === 'all') generateSeriesCoverImage();
if (cmd === 'promo' || cmd === 'all') generatePromoTemplates();
