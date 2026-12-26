// 黒板テクスチャ（教室背景レンダリング用の素材）を焼く。
// 使い方: node board.cjs <fontDir(@fontsource/klee-one/package)> <out.png>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const [, , fontDir, out] = process.argv;
  const css = fs
    .readFileSync(path.join(fontDir, '600.css'), 'utf8')
    .replace(/url\(\.\/(files\/[^)]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(fontDir, f)).toString('base64')})`);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 2400, height: 800 } });
  await p.setContent(`<style>${css} body{margin:0;background:#000}</style><canvas id=c width=2400 height=800></canvas>`);
  await p.evaluate(async () => {
    await document.fonts.load('600 90px "Klee One"', '定規はじき大会日直月火水木金土F=mav²2μgdKING黒板');
    const c = document.getElementById('c');
    const x = c.getContext('2d');
    let s = 7;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 4294967296);
    // 地の色：深緑の黒板。拭きムラを横長の帯で重ねる
    x.fillStyle = '#20392e';
    x.fillRect(0, 0, 2400, 800);
    x.filter = 'blur(14px)';
    for (let i = 0; i < 90; i++) {
      x.strokeStyle = `rgba(225,235,225,${0.012 + rnd() * 0.03})`;
      x.lineWidth = 40 + rnd() * 70;
      x.beginPath();
      const px = rnd() * 2400 - 300, py = rnd() * 800;
      x.moveTo(px, py);
      x.quadraticCurveTo(px + 300, py + (rnd() - 0.5) * 200, px + 500 + rnd() * 500, py + (rnd() - 0.5) * 90);
      x.stroke();
    }
    x.filter = 'none';
    // チョーク層：別キャンバスに描き、ざらつきで削る
    const l = document.createElement('canvas');
    l.width = 2400; l.height = 800;
    const g = l.getContext('2d');
    g.lineCap = g.lineJoin = 'round';
    const W = '#f2f3ea', Y = '#f0dc86', R = '#eda093', B = '#a7d3e6';
    const t = (str, px, py, size, col, rot = 0) => { g.save(); g.translate(px, py); g.rotate(rot); g.fillStyle = col; g.font = `600 ${size}px "Klee One"`; g.fillText(str, 0, 0); g.restore(); };
    const line = (pts, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([a, d], i) => (i ? g.lineTo(a, d) : g.moveTo(a, d))); g.stroke(); };
    t('定規はじき 大会', 110, 330, 104, W, -0.008);
    g.strokeStyle = Y; g.lineWidth = 7; g.beginPath(); g.moveTo(112, 366); g.quadraticCurveTo(420, 380, 880, 360); g.stroke();
    t('F = m · a', 130, 500, 84, W, 0.01);
    t('v² = 2μgd', 130, 630, 78, Y, -0.01);
    // 定規の図・矢印
    g.save(); g.translate(1500, 330); g.rotate(-0.16);
    g.strokeStyle = B; g.lineWidth = 7; g.strokeRect(0, 0, 400, 66);
    for (let i = 0; i < 20; i++) line([[14 + i * 19.4, 0], [14 + i * 19.4, i % 5 ? 18 : 32]], B, 4);
    g.restore();
    g.strokeStyle = R; g.lineWidth = 8; g.beginPath(); g.moveTo(1560, 520); g.quadraticCurveTo(1680, 400, 1850, 480); g.stroke();
    line([[1812, 440], [1852, 482], [1796, 492]], R, 8);
    line([[2010, 460], [2040, 390], [2072, 440], [2105, 375], [2138, 440], [2170, 390], [2200, 460], [2010, 460]], Y, 7);
    t('KING', 2030, 530, 60, Y);
    t('日直', 2250, 420, 62, R); line([[2230, 330], [2230, 720]], W, 5);
    // ざらつき（黒板の凹みに粉が乗らない）
    const im = g.getImageData(0, 0, 2400, 800);
    const d = im.data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) d[i] *= rnd() < 0.24 ? 0.15 : 0.55 + rnd() * 0.45;
    g.putImageData(im, 0, 0);
    x.globalAlpha = 0.25; x.filter = 'blur(5px)'; x.drawImage(l, 0, 0);
    x.globalAlpha = 0.9; x.filter = 'blur(0.8px)'; x.drawImage(l, 0, 0);
  });
  await (await p.$('#c')).screenshot({ path: out });
  await b.close();
})();
