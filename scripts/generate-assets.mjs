import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'store-assets');
const outPath = path.join(outDir, 'cover.png');

const WIDTH = 630;
const HEIGHT = 500;

// --- PNG エンコーダ (外部依存ゼロ・Node標準 zlib のみ) ---
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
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

// --- SDF ベクタープリミティブ & ブレンドヘルパー ---
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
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

function sdSegment(px, py, ax, ay, bx, by) {
  const vx = px - ax;
  const vy = py - ay;
  const ux = bx - ax;
  const uy = by - ay;
  const h = clamp((vx * ux + vy * uy) / (ux * ux + uy * uy || 1), 0, 1);
  return Math.hypot(vx - ux * h, vy - uy * h);
}

function blendPixel(buf, x, y, r, g, b, a) {
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT || a <= 0.002) return;
  const idx = (y * WIDTH + x) * 4;
  const inv = 1 - a;
  buf[idx] = Math.round(buf[idx] * inv + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * a);
  buf[idx + 3] = 255;
}

function fillSdfShape(buf, minX, minY, maxX, maxY, sdfFn, r, g, b, alpha) {
  const x0 = Math.max(0, Math.floor(minX));
  const y0 = Math.max(0, Math.floor(minY));
  const x1 = Math.min(WIDTH - 1, Math.ceil(maxX));
  const y1 = Math.min(HEIGHT - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = sdfFn(x + 0.5, y + 0.5);
      if (d < 1.2) {
        const cov = 1 - smoothstep(-0.7, 0.9, d);
        blendPixel(buf, x, y, r, g, b, alpha * cov);
      }
    }
  }
}

function strokeSdfShape(buf, minX, minY, maxX, maxY, sdfFn, halfWidth, r, g, b, alpha) {
  fillSdfShape(
    buf,
    minX,
    minY,
    maxX,
    maxY,
    (x, y) => Math.abs(sdfFn(x, y)) - halfWidth,
    r,
    g,
    b,
    alpha
  );
}

// --- 5x7 モダンブロックベクターフォントによるシャープなタイトルロゴ描画 ---
const GLYPHS = {
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  ' ': ['000', '000', '000', '000', '000', '000', '000']
};

function drawTitleText(buf, text, startX, startY, cellSize, colorTop, colorBot) {
  let cursorX = startX;
  for (const ch of text) {
    const rows = GLYPHS[ch] ?? GLYPHS[' '];
    const cols = rows[0].length;

    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < cols; c++) {
        if (rows[r][c] !== '1') continue;
        const bx = cursorX + c * cellSize;
        const by = startY + r * cellSize;
        const t = r / 6;
        const cr = Math.round(colorTop[0] * (1 - t) + colorBot[0] * t);
        const cg = Math.round(colorTop[1] * (1 - t) + colorBot[1] * t);
        const cb = Math.round(colorTop[2] * (1 - t) + colorBot[2] * t);

        // ドロップシャドウ
        fillSdfShape(
          buf,
          bx - 2,
          by + 2,
          bx + cellSize + 5,
          by + cellSize + 7,
          (x, y) => sdRoundBox(x, y, bx + cellSize * 0.5 + 3, by + cellSize * 0.5 + 4, cellSize * 0.54, cellSize * 0.54, 1.5),
          10,
          16,
          26,
          0.75
        );
        // 本体ピクセルブロック
        fillSdfShape(
          buf,
          bx - 1,
          by - 1,
          bx + cellSize + 2,
          by + cellSize + 2,
          (x, y) => sdRoundBox(x, y, bx + cellSize * 0.5, by + cellSize * 0.5, cellSize * 0.53, cellSize * 0.53, 1.4),
          cr,
          cg,
          cb,
          1.0
        );
      }
    }
    cursorX += (cols + 1.35) * cellSize;
  }
}

/**
 * 半透明アクリル定規（目盛り・ベベルハイライト・ドロップシャドウ付き）を描画
 */
function drawCoverRuler(buf, cx, cy, halfLen, halfW, angleRad, rgbFill, rgbEdge) {
  // 浮き上がりドロップシャドウ
  fillSdfShape(
    buf,
    cx - halfLen - 28,
    cy - halfLen - 28,
    cx + halfLen + 28,
    cy + halfLen + 28,
    (x, y) => sdRoundBox(x, y, cx + 10, cy + 14, halfLen, halfW, 4, angleRad),
    8,
    12,
    18,
    0.42
  );

  // 半透明アクリル本体
  fillSdfShape(
    buf,
    cx - halfLen - 20,
    cy - halfLen - 20,
    cx + halfLen + 20,
    cy + halfLen + 20,
    (x, y) => sdRoundBox(x, y, cx, cy, halfLen, halfW, 4, angleRad),
    rgbFill[0],
    rgbFill[1],
    rgbFill[2],
    0.66
  );

  // 上辺テーパーハイライト＆目盛り刻み
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  for (let lx = -halfLen + 10; lx <= halfLen - 10; lx += 6) {
    const tickLen = lx % 30 === 0 ? 11 : lx % 15 === 0 ? 7.5 : 4.5;
    const x1 = cx + lx * cosA - (-halfW + 1) * sinA;
    const y1 = cy + lx * sinA + (-halfW + 1) * cosA;
    const x2 = cx + lx * cosA - (-halfW + 1 + tickLen) * sinA;
    const y2 = cy + lx * sinA + (-halfW + 1 + tickLen) * cosA;
    fillSdfShape(
      buf,
      Math.min(x1, x2) - 3,
      Math.min(y1, y2) - 3,
      Math.max(x1, x2) + 3,
      Math.max(y1, y2) + 3,
      (x, y) => sdSegment(x, y, x1, y1, x2, y2) - 0.85,
      245,
      252,
      255,
      0.88
    );
  }

  // 外周エッジ輪郭
  strokeSdfShape(
    buf,
    cx - halfLen - 20,
    cy - halfLen - 20,
    cx + halfLen + 20,
    cy + halfLen + 20,
    (x, y) => sdRoundBox(x, y, cx, cy, halfLen, halfW, 4, angleRad),
    1.2,
    rgbEdge[0],
    rgbEdge[1],
    rgbEdge[2],
    0.95
  );
}

function generateCoverPng() {
  const rgba = Buffer.alloc(WIDTH * HEIGHT * 4);

  // 1. 教室ダークフロア背景
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const idx = (y * WIDTH + x) * 4;
      const dist = Math.hypot((x - WIDTH * 0.5) / WIDTH, (y - HEIGHT * 0.5) / HEIGHT);
      rgba[idx] = Math.round(34 - dist * 18);
      rgba[idx + 1] = Math.round(39 - dist * 20);
      rgba[idx + 2] = Math.round(49 - dist * 22);
      rgba[idx + 3] = 255;
    }
  }

  // 2. 学習机の立体シルエット＆木目サーフェス + 陽だまり光スポット + 結露ゾーン
  const deskLeft = 46;
  const deskRight = WIDTH - 46;
  const deskTop = 108;
  const deskBot = HEIGHT - 34;

  // 机の床影＆側面厚み
  fillSdfShape(
    rgba,
    deskLeft - 20,
    deskTop - 10,
    deskRight + 20,
    deskBot + 26,
    (x, y) => sdRoundBox(x, y, WIDTH * 0.5, (deskTop + deskBot) * 0.5 + 10, (deskRight - deskLeft) * 0.5, (deskBot - deskTop) * 0.5 + 4, 14),
    10,
    12,
    16,
    0.65
  );
  fillSdfShape(
    rgba,
    deskLeft - 4,
    deskTop,
    deskRight + 4,
    deskBot + 12,
    (x, y) => sdRoundBox(x, y, WIDTH * 0.5, (deskTop + deskBot) * 0.5 + 7, (deskRight - deskLeft) * 0.5, (deskBot - deskTop) * 0.5, 12),
    98,
    62,
    32,
    1.0
  );

  // 机上面ピクセルシェーディング（木目・ツヤ・陽だまりサーマル・水筒結露）
  for (let y = deskTop; y <= deskBot; y++) {
    const grain = Math.sin(y * 0.16 + Math.sin(y * 0.04) * 2.0) * 8;
    for (let x = deskLeft; x <= deskRight; x++) {
      const d = sdRoundBox(x, y, WIDTH * 0.5, (deskTop + deskBot) * 0.5, (deskRight - deskLeft) * 0.5, (deskBot - deskTop) * 0.5, 12);
      if (d > 0.5) continue;

      let r = 198 + grain - (y - deskTop) * 0.08;
      let g = 145 + grain * 0.8 - (y - deskTop) * 0.07;
      let b = 88 + grain * 0.5 - (y - deskTop) * 0.05;

      // 陽だまりスポット (右側)
      const sunDist = Math.hypot((x - 430) / 115, (y - 265) / 78);
      if (sunDist < 1) {
        const s = (1 - sunDist * sunDist) * 0.36;
        r = r * (1 - s) + 255 * s;
        g = g * (1 - s) + 242 * s;
        b = b * (1 - s) + 178 * s;
      }

      // 水筒風裏の結露水膜ゾーン (左側)
      const wetDist = Math.hypot((x - 195) / 82, (y - 255) / 58);
      if (wetDist < 1) {
        const w = (1 - wetDist) * 0.32;
        r = r * (1 - w) + 120 * w;
        g = g * (1 - w) + 215 * w;
        b = b * (1 - w) + 250 * w;
      }

      const cov = 1 - smoothstep(-0.7, 0.6, d);
      blendPixel(rgba, x, y, clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255), cov);
    }
  }

  // 深い木目傷トラップ
  fillSdfShape(
    rgba,
    250,
    200,
    400,
    260,
    (x, y) => sdSegment(x, y, 265, 242, 382, 214) - 2.4,
    78,
    45,
    20,
    0.72
  );

  // 冷たいアイスブルー水筒（左サイド障害物）
  fillSdfShape(rgba, 95, 210, 175, 292, (x, y) => Math.hypot(x - 136, y - 252) - 31, 14, 24, 34, 0.38);
  fillSdfShape(rgba, 90, 205, 170, 285, (x, y) => Math.hypot(x - 130, y - 245) - 30, 56, 152, 212, 0.96);
  strokeSdfShape(rgba, 90, 205, 170, 285, (x, y) => Math.hypot(x - 128, y - 243) - 20, 1.3, 225, 248, 255, 0.85);

  // エアクッション滑走トレイル（プレイヤー定規の軌跡）
  for (let i = 0; i < 6; i++) {
    const ty = 385 - i * 18;
    const tx = 295 + i * 11;
    fillSdfShape(
      rgba,
      tx - 45,
      ty - 20,
      tx + 45,
      ty + 20,
      (x, y) => sdRoundBox(x, y, tx, ty, 34 - i * 3, 6, 3, -0.22),
      135,
      222,
      255,
      0.12 + i * 0.03
    );
  }

  // 3. 激突する2本の半透明アクリル定規（クリアオレンジ CPU ＆ クリアブルー Player）
  drawCoverRuler(rgba, 392, 198, 92, 19, 0.34, [255, 118, 48], [255, 224, 190]);
  drawCoverRuler(rgba, 336, 298, 96, 20, -0.24, [48, 172, 255], [210, 244, 255]);

  // 衝突スパーク＆負圧波紋リング
  strokeSdfShape(rgba, 320, 205, 420, 295, (x, y) => Math.hypot(x - 368, y - 246) - 28, 1.6, 255, 248, 200, 0.78);
  for (let i = 0; i < 8; i++) {
    const ang = (Math.PI * 2 * i) / 8 + 0.25;
    const sx1 = 368 + Math.cos(ang) * 10;
    const sy1 = 246 + Math.sin(ang) * 10;
    const sx2 = 368 + Math.cos(ang) * 26;
    const sy2 = 246 + Math.sin(ang) * 26;
    fillSdfShape(
      rgba,
      Math.min(sx1, sx2) - 3,
      Math.min(sy1, sy2) - 3,
      Math.max(sx1, sx2) + 3,
      Math.max(sy1, sy2) + 3,
      (x, y) => sdSegment(x, y, sx1, sy1, sx2, sy2) - 1.5,
      255,
      245,
      175,
      0.95
    );
  }

  // 4. えんぴつ＋半透明えんぴつキャップ＆テンションライン（右下手前）
  const anchorX = 290;
  const anchorY = 312;
  const capX = 252;
  const capY = 368;
  strokeSdfShape(rgba, anchorX - 20, anchorY - 20, anchorX + 20, anchorY + 20, (x, y) => Math.hypot(x - anchorX, y - anchorY) - 11, 1.8, 255, 215, 72, 0.92);
  fillSdfShape(rgba, 240, 305, 300, 375, (x, y) => sdSegment(x, y, anchorX, anchorY, capX, capY) - 1.4, 255, 195, 68, 0.88);

  // 六角黄色鉛筆＋クリアキャップ
  fillSdfShape(rgba, 170, 350, 285, 455, (x, y) => sdRoundBox(x, y, 224, 404, 48, 8, 3, -0.78), 242, 184, 38, 1.0);
  fillSdfShape(rgba, 225, 342, 285, 398, (x, y) => sdRoundBox(x, y, 252, 374, 22, 9.5, 4, -0.78), 185, 235, 255, 0.68);
  strokeSdfShape(rgba, 225, 342, 285, 398, (x, y) => sdRoundBox(x, y, 252, 374, 22, 9.5, 4, -0.78), 1.2, 235, 250, 255, 0.95);

  // 5. 上部タイトルロゴヘッダー帯 ＆ "RULER FLICK" ロゴ
  fillSdfShape(
    rgba,
    95,
    18,
    WIDTH - 95,
    94,
    (x, y) => sdRoundBox(x, y, WIDTH * 0.5, 56, 215, 34, 17),
    16,
    22,
    32,
    0.84
  );
  strokeSdfShape(
    rgba,
    95,
    18,
    WIDTH - 95,
    94,
    (x, y) => sdRoundBox(x, y, WIDTH * 0.5, 56, 215, 34, 17),
    1.2,
    110,
    205,
    255,
    0.55
  );

  drawTitleText(rgba, 'RULER FLICK', 132, 36, 5.6, [245, 252, 255], [95, 198, 255]);

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outPath, encodePng(WIDTH, HEIGHT, rgba));
  console.log(`Generated store cover image: ${outPath} (${WIDTH}x${HEIGHT}px)`);
}

generateCoverPng();
