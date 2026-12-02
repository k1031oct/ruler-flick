import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const webDistDir = path.join(rootDir, 'dist', 'web');
const winDistDir = path.join(rootDir, 'dist', 'win-64');
const desktopDir = path.join(rootDir, 'desktop');
const publishTempDir = path.join(desktopDir, 'publish_out');

/**
 * CRC32 計算テーブルと関数（PNG-in-ICO 生成用）
 */
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // Filter type 0 (None)
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);
}

/**
 * プロシージャルに RULER FLICK 用 64x64 アプリアイコン (.ico) を生成する
 */
function generateAppIcon(icoPath) {
  const size = 64;
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x - 31.5) / 30;
      const ny = (y - 31.5) / 30;

      // 角丸スクエア判定
      const rx = Math.max(0, Math.abs(nx) - 0.72);
      const ry = Math.max(0, Math.abs(ny) - 0.72);
      const cornerDist = Math.hypot(rx, ry);
      if (cornerDist > 0.28) {
        rgba[idx + 3] = 0;
        continue;
      }

      // 木目デスク風ウォームダーク背景
      let r = Math.round(38 + (1 - ny) * 24);
      let g = Math.round(44 + (1 - ny) * 20);
      let b = Math.round(58 + (1 - ny) * 22);

      // 斜めに横切るクリアブルー定規
      const rotX = (x - 32) * 0.866 - (y - 34) * 0.5;
      const rotY = (x - 32) * 0.5 + (y - 34) * 0.866;
      if (Math.abs(rotX) < 24 && Math.abs(rotY) < 8.5) {
        r = Math.round(r * 0.25 + 56 * 0.75);
        g = Math.round(g * 0.25 + 178 * 0.75);
        b = Math.round(b * 0.25 + 255 * 0.75);
        // 目盛りとエッジハイライト
        if (Math.abs(rotY + 7.2) < 1.3 || (rotY < -3.5 && Math.abs(rotX % 5) < 1.0)) {
          r = 235;
          g = 248;
          b = 255;
        }
      }

      // 黄色えんぴつ＋キャップのアクセント
      const pX = (x - 22) * 0.707 + (y - 20) * 0.707;
      const pY = -(x - 22) * 0.707 + (y - 20) * 0.707;
      if (pX > -14 && pX < 8 && Math.abs(pY) < 4.2) {
        if (pX > -2) {
          r = 210;
          g = 242;
          b = 255;
        } else {
          r = 246;
          g = 192;
          b = 48;
        }
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = cornerDist > 0.24 ? Math.round(((0.28 - cornerDist) / 0.04) * 255) : 255;
    }
  }

  const pngBuf = encodeRgbaToPng(size, size, rgba);
  // ICO ヘッダ (6 bytes) + Directory Entry (16 bytes) + PNG データ
  const icoHeader = Buffer.alloc(22);
  icoHeader.writeUInt16LE(0, 0); // Reserved
  icoHeader.writeUInt16LE(1, 2); // Type 1 = ICO
  icoHeader.writeUInt16LE(1, 4); // Count = 1
  icoHeader[6] = size; // Width
  icoHeader[7] = size; // Height
  icoHeader[8] = 0; // Palette
  icoHeader[9] = 0; // Reserved
  icoHeader.writeUInt16LE(1, 10); // Planes
  icoHeader.writeUInt16LE(32, 12); // BPP
  icoHeader.writeUInt32LE(pngBuf.length, 14); // Size
  icoHeader.writeUInt32LE(22, 18); // Offset

  fs.writeFileSync(icoPath, Buffer.concat([icoHeader, pngBuf]));
}

/**
 * node_modules 内の本番依存パッケージとデスクトップラッパーのOSSライセンスを自動抽出して LICENSE.txt を生成する
 */
function generateLicenseFile() {
  const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const runtimeDeps = Object.keys(pkgJson.dependencies ?? {});
  const sections = [];

  sections.push(
    [
      '================================================================================',
      'RULER FLICK - THIRD-PARTY OPEN SOURCE SOFTWARE NOTICES & LICENSES',
      '================================================================================',
      'This product includes the following open-source software components.',
      ''
    ].join('\n')
  );

  for (const depName of runtimeDeps) {
    const depDir = path.join(rootDir, 'node_modules', depName);
    if (!fs.existsSync(depDir)) continue;
    const depPkg = JSON.parse(fs.readFileSync(path.join(depDir, 'package.json'), 'utf8'));
    const licenseFiles = fs
      .readdirSync(depDir)
      .filter((f) => /^(license|licence|copying)/i.test(f));

    let licenseBody = `License: ${depPkg.license ?? 'MIT'}`;
    if (licenseFiles.length > 0) {
      licenseBody = fs.readFileSync(path.join(depDir, licenseFiles[0]), 'utf8').trim();
    }

    sections.push(
      [
        '--------------------------------------------------------------------------------',
        `Package: ${depPkg.name} (${depPkg.version})`,
        `Repository: ${typeof depPkg.repository === 'string' ? depPkg.repository : (depPkg.repository?.url ?? '')}`,
        '--------------------------------------------------------------------------------',
        licenseBody,
        ''
      ].join('\n')
    );
  }

  // .NET Runtime & Microsoft.Web.WebView2 SDK ライセンス表記を追加
  sections.push(
    [
      '--------------------------------------------------------------------------------',
      'Package: Microsoft.NETCore.App / System.Windows.Forms (.NET Runtime)',
      'License: MIT License',
      '--------------------------------------------------------------------------------',
      'Copyright (c) .NET Foundation and Contributors',
      'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software.',
      '',
      '--------------------------------------------------------------------------------',
      'Package: Microsoft.Web.WebView2 (1.0.2903.40)',
      'License: BSD-style Redistribution License',
      '--------------------------------------------------------------------------------',
      'Copyright (C) Microsoft Corporation. All rights reserved.',
      'Redistribution and use in binary forms, with or without modification, are permitted provided that the copyright notice and disclaimer are retained.',
      ''
    ].join('\n')
  );

  const fullText = sections.join('\n');
  fs.writeFileSync(path.join(rootDir, 'LICENSE.txt'), fullText, 'utf8');
  fs.mkdirSync(winDistDir, { recursive: true });
  fs.writeFileSync(path.join(winDistDir, 'LICENSE.txt'), fullText, 'utf8');
}

/**
 * Vite の出力 (dist/web) を単一のインライン bundle.html に結合する
 */
function buildSingleBundleHtml() {
  const indexPath = path.join(webDistDir, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');

  // <script type="module" crossorigin src="./assets/index-xxx.js"></script> をインライン化
  html = html.replace(
    /<script\s+[^>]*src=["']([^"']+\.js)["'][^>]*><\/script>/gi,
    (_match, relSrc) => {
      const cleanRel = relSrc.replace(/^\.\//, '');
      const jsPath = path.join(webDistDir, cleanRel);
      const jsCode = fs.readFileSync(jsPath, 'utf8');
      // </script> が文字列リテラル内にある場合の安全なエスケープ
      const safeJs = jsCode.replace(/<\/script>/gi, '<\\/script>');
      return `<script type="module">\n${safeJs}\n</script>`;
    }
  );

  fs.writeFileSync(path.join(desktopDir, 'bundle.html'), html, 'utf8');
}

function main() {
  console.log('[1/5] Building FULL EDITION web bundle for Windows standalone (.exe)...');
  execSync('npm run build', {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, RULER_FLICK_EDITION: 'FULL' }
  });

  console.log('[2/5] Generating inline bundle.html (FULL EDITION) & procedural app.ico...');
  buildSingleBundleHtml();
  generateAppIcon(path.join(desktopDir, 'app.ico'));

  console.log('[3/5] Publishing standalone Windows x64 executable (.exe)...');
  fs.rmSync(publishTempDir, { recursive: true, force: true });
  fs.rmSync(winDistDir, { recursive: true, force: true });
  fs.mkdirSync(winDistDir, { recursive: true });

  execSync(
    `dotnet publish "${path.join(desktopDir, 'RulerFlick.csproj')}" -c Release -r win-x64 --self-contained true -o "${publishTempDir}"`,
    { cwd: rootDir, stdio: 'inherit' }
  );

  // Publish された実行ファイルおよび必要なネイティブローダーがあれば dist/win-64/ へコピー
  for (const entry of fs.readdirSync(publishTempDir)) {
    if (entry.endsWith('.pdb') || entry.endsWith('.xml')) continue;
    fs.copyFileSync(path.join(publishTempDir, entry), path.join(winDistDir, entry));
  }
  fs.rmSync(publishTempDir, { recursive: true, force: true });

  console.log('[4/5] Re-building WEB_TRIAL EDITION in dist/web for browser test-play...');
  execSync('npm run build', {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, RULER_FLICK_EDITION: 'WEB_TRIAL' }
  });

  console.log('[5/5] Extracting OSS licenses to LICENSE.txt...');
  generateLicenseFile();

  const exePath = path.join(winDistDir, 'RulerFlick.exe');
  const sizeMb = (fs.statSync(exePath).size / (1024 * 1024)).toFixed(2);
  console.log(`\nSUCCESS! Full Windows package & Browser Trial bundle ready:`);
  console.log(` -> Full Windows Executable: ${exePath} (${sizeMb} MB)`);
  console.log(` -> Browser Trial Bundle:    ${webDistDir}`);
  console.log(` -> License:                 ${path.join(winDistDir, 'LICENSE.txt')}`);
}

main();
