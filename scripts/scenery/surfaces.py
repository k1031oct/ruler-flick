"""机の天板（木・ステンレス・実験台）、水滴、宇宙の質感テクスチャを数式だけで作る（外部素材なし）。

  python surfaces.py <outdir>     （numpy / scipy / pillow）

出力
  desk_*.webp   : 色
  desk_*_s.webp : R = 高さ（bumpMap）, G = 粗さ（roughnessMap）
  droplets.webp : RG = 水滴表面の傾き, B = 粒の出やすさ（しきい値）, 0 は粒なし  ※タイル可能
  space.webp    : 無重力タイムの星空
"""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

OUT = sys.argv[1]
W, H = 1536, 1024
rng = np.random.default_rng(11)


def noise(w, h, cx, cy, octaves=5, gain=0.5, seed=0, wrap=False):
    """cx×cy セルの滑らかな値ノイズを重ねた 0..1（平均 0.5）"""
    r = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        gx, gy = max(2, int(cx * 2**o)), max(2, int(cy * 2**o))
        if gx > w * 1.5 and gy > h * 1.5:
            break
        g = r.random((gy, gx), np.float32)
        yy, xx = np.meshgrid(np.arange(h) * gy / h, np.arange(w) * gx / w, indexing="ij")
        out += amp * map_coordinates(g, [yy, xx], order=1 if o > 3 else 3, mode="grid-wrap")
        tot += amp
        amp *= gain
    return out / tot


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t[..., None]


def save(name, rgb, q=84):
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(f"{OUT}/{name}.webp", quality=q, method=6)


def surf(name, height, rough, size=(1536, 1024), q=80):
    a = np.stack([height * 255, rough * 255, np.zeros_like(height)], -1)
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize(size, Image.LANCZOS)
    im.save(f"{OUT}/{name}.webp", quality=q, method=6)


yy, xx = np.meshgrid(np.arange(H, dtype=np.float32), np.arange(W, dtype=np.float32), indexing="ij")


def wood():
    """幅はぎの天板：丸太を平らに切った時の年輪（たけのこ杢〜柾目）を板ごとに作る"""
    edges = [0, 170, 352, 540, 706, 884, H]
    alb = np.zeros((H, W, 3), np.float32)
    hgt = np.zeros((H, W), np.float32)
    early, late = np.array([214, 172, 120.0]), np.array([178, 127, 77.0])
    for k in range(6):
        a, b = edges[k], edges[k + 1]
        n = b - a
        y = yy[:n] - n * [0.5, -0.6, 0.3, 1.7, 0.6, -1.1][k]
        x = xx[:n]
        warp = noise(W, n, 2.2, 1.0, 3, 0.45, 20 + k) - 0.5
        warp2 = noise(W, n, 9, 5, 3, 0.5, 40 + k) - 0.5
        depth = 34 + 60 * (noise(W, n, 1.6, 1, 2, 0.5, 60 + k) - 0.2) + x * [0.05, 0.02, -0.03, 0.03, -0.035, 0.02][k]
        r = np.sqrt((y * 0.62 + warp * 60) ** 2 + depth**2) + warp2 * 5
        ph = r / [8.5, 10, 7.5, 11, 9, 8][k]
        ring = np.floor(ph)
        f = ph - ring
        # 早材→晩材：じわっと濃くなって急に戻る
        late_w = smooth(0.25, 0.93, f) * (1 - smooth(0.93, 1.0, f))
        ringvar = np.random.default_rng(80 + k).random(400)[ring.astype(int) % 400]
        t = np.clip(late_w * (0.35 + 0.5 * ringvar) + 0.12, 0, 1)
        fib = noise(W, n, 26, n / 2.2, 2, 0.6, 100 + k)
        c = lerp(early, late, t) * (0.90 + 0.2 * fib)[..., None]
        tone = [1.0, 0.93, 1.05, 0.97, 0.9, 1.03][k]
        c *= tone
        c[..., 2] *= [1.0, 0.95, 1.02, 0.93, 0.98, 1.0][k]
        # 導管：木目方向に細長い暗い溝
        pr = noise(W, n, 58, n / 1.05, 1, 0.5, 120 + k)
        pore = smooth(0.8, 0.95, pr) * (0.35 + 0.65 * (1 - late_w))
        c *= (1 - 0.26 * pore)[..., None]
        # 光の当たり方で揺れる照り
        c *= (0.95 + 0.1 * noise(W, n, 14, 1.5, 3, 0.5, 140 + k))[..., None]
        alb[a:b] = c
        hgt[a:b] = 0.62 - 0.3 * pore - 0.06 * late_w + 0.05 * (fib - 0.5)
        if k:
            alb[a - 1 : a + 1] *= 0.7
            hgt[a - 1 : a + 1] -= 0.25
    # 使い込み：手垢・薄い染み・細かい擦り傷
    stain = noise(W, H, 5, 4, 5, 0.55, 7)
    alb *= (1.03 - 0.14 * smooth(0.5, 0.75, stain))[..., None]
    scr = scratches(260, 7)
    alb = alb * (1 - 0.10 * scr[..., None]) + 255 * 0.05 * scr[..., None]
    hgt -= 0.16 * scr
    rough = 0.40 + 0.22 * (noise(W, H, 7, 5, 5, 0.55, 8) - 0.5) * 2 + 0.16 * scr + 0.2 * (0.62 - hgt)
    save("desk_wood", alb, 82)
    surf("desk_wood_s", hgt, np.clip(rough, 0.2, 0.9))


def scratches(n, seed, lmin=20, lmax=170):
    from PIL import ImageDraw

    r = np.random.default_rng(seed)
    im = Image.new("L", (W * 2, H * 2), 0)
    d = ImageDraw.Draw(im)
    for _ in range(n):
        x, y, a, l = r.random() * W * 2, r.random() * H * 2, r.normal(0, 0.9), r.uniform(lmin, lmax) * 2
        c = r.normal(0, 0.12)
        pts = [(x + np.cos(a + c * t) * l * t, y + np.sin(a + c * t) * l * t) for t in np.linspace(0, 1, 9)]
        d.line(pts, fill=int(r.uniform(50, 190)), width=int(r.choice([1, 1, 2])))
    return np.asarray(im.resize((W, H), Image.LANCZOS), np.float32) / 255


def steel():
    """ヘアライン仕上げのステンレス天板"""
    line = 0.6 * noise(W, H, 5, H / 1.5, 1, 1, 201) + 0.4 * noise(W, H, 16, H / 1.1, 1, 1, 202)
    line = (line - 0.5) * 2
    cloud = noise(W, H, 4, 3, 5, 0.55, 203) - 0.5
    scr = scratches(420, 21, 10, 120)
    smear = smooth(0.52, 0.72, noise(W, H, 5, 6, 5, 0.6, 204))
    v = 176 + 15 * line + 16 * cloud + 18 * scr - 7 * smear
    save("desk_steel", np.stack([v * 0.985, v, v * 1.02], -1), 80)
    surf("desk_steel_s", 0.5 + 0.22 * line - 0.2 * scr, np.clip(0.38 + 0.09 * line + 0.05 * smear + 0.14 * scr + 0.06 * cloud, 0.15, 0.9), q=72)


def lab():
    """理科室の黒い実験台（耐薬品の樹脂天板）：細かい斑、薬品の輪じみ、拭き跡"""
    speck = rng.random((H, W)).astype(np.float32)
    speck = gaussian_filter((speck > 0.985).astype(np.float32), 0.7) * 2.2
    cloud = noise(W, H, 6, 4, 6, 0.55, 301) - 0.5
    wipe = noise(W, H, 5, 26, 4, 0.55, 302)
    base = np.array([76, 86, 89.0])
    alb = base * (1 + 0.28 * cloud + 0.14 * (wipe - 0.5))[..., None] + 40 * speck[..., None]
    rings = np.zeros((H, W), np.float32)
    r = np.random.default_rng(33)
    for _ in range(9):
        cx, cy, rad = r.random() * W, r.random() * H, r.uniform(34, 62)
        d = np.hypot(xx - cx, yy - cy) + (noise(W, H, 12, 8, 3, 0.5, int(r.integers(1e6))) - 0.5) * 9
        rings += r.uniform(0.3, 0.9) * np.exp(-(((d - rad) / 3.2) ** 2)) * smooth(0.35, 0.6, noise(W, H, 9, 6, 3, 0.5, int(r.integers(1e6))))
    scr = scratches(300, 34)
    alb += (rings * 26 + scr * 26)[..., None] * np.array([1, 0.99, 0.94])
    save("desk_lab", alb, 82)
    surf("desk_lab_s", 0.5 + 0.12 * speck - 0.2 * scr, np.clip(0.34 + 0.24 * (wipe - 0.5) + 0.2 * rings + 0.2 * scr + 0.2 * cloud, 0.16, 0.9), q=74)


def droplets(n=512):
    """結露の粒：大小の水滴を重ならないように詰める。タイルの端はつながる"""
    r = np.random.default_rng(55)
    h = np.zeros((n, n), np.float32)
    thr = np.zeros((n, n), np.float32)
    occ = np.zeros((n, n), bool)
    sizes = np.concatenate([r.uniform(9, 14, 34), r.uniform(5, 9, 170), r.uniform(2.8, 5, 800), r.uniform(1.6, 2.8, 2300)])
    for R in sizes:
        cx, cy = r.integers(0, n, 2)
        m = int(R * 1.5) + 3
        ix = (np.arange(-m, m + 1) + cx) % n
        iy = (np.arange(-m, m + 1) + cy) % n
        g = np.ix_(iy, ix)
        dy, dx = np.meshgrid(np.arange(-m, m + 1), np.arange(-m, m + 1), indexing="ij")
        ang = np.arctan2(dy, dx)
        p = r.uniform(0, 6.28, 3)
        k = 1 + (0.09 * np.sin(2 * ang + p[0]) + 0.05 * np.sin(3 * ang + p[1]) + 0.025 * np.sin(5 * ang + p[2])) * min(1.0, R / 9)
        d = np.hypot(dx, dy) / (R * k)
        ins = d < 1
        if (occ[g] & (d < 1.12)).any():
            continue
        dome = np.where(ins, np.sqrt(np.clip(1 - d**2, 0, 1)) ** 0.8, 0) * R * 0.62
        h[g] = np.maximum(h[g], dome)
        # 大きい粒ほど、よく濡れた所にだけ出る
        t = np.clip(0.18 + 0.045 * R + r.uniform(-0.12, 0.2), 0.08, 0.92)
        thr[g] = np.where(ins, t, thr[g])
        occ[g] |= ins
    hs = gaussian_filter(h, 0.7, mode="wrap")
    gx = (np.roll(hs, -1, 1) - np.roll(hs, 1, 1)) / 2
    gy = (np.roll(hs, -1, 0) - np.roll(hs, 1, 0)) / 2
    a = np.stack([127.5 + 110 * np.tanh(gx * 0.9), 127.5 + 110 * np.tanh(gy * 0.9), thr * 255], -1)
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f"{OUT}/droplets.webp", lossless=True, method=6)


def space():
    w, h = 1280, 800
    r = np.random.default_rng(77)
    y, x = np.meshgrid(np.linspace(-0.5, 0.5, h), np.linspace(-0.8, 0.8, w), indexing="ij")
    band = np.exp(-(((y + 0.42 * x + 0.05) / 0.2) ** 2))
    n1, n2 = noise(w, h, 5, 3, 7, 0.58, 401), noise(w, h, 7, 5, 7, 0.6, 402)
    dust = smooth(0.46, 0.66, noise(w, h, 8, 5, 7, 0.6, 403))
    glow = band * smooth(0.3, 0.75, n1)
    col = np.array([5, 8, 15.0]) + glow[..., None] * np.array([92, 98, 124.0]) * (1 - 0.72 * dust * band)[..., None]
    col += (smooth(0.55, 0.8, n2) * band)[..., None] * np.array([74, 30, 52.0]) * (1 - dust)[..., None]
    col += (smooth(0.56, 0.82, n1) * (1 - band))[..., None] * np.array([10, 24, 40.0])
    st = np.zeros((h, w, 3), np.float32)
    for lum, cnt in ((60, 5200), (130, 1300), (255, 260)):
        px, py = r.integers(0, w, cnt), r.integers(0, h, cnt)
        t = r.random(cnt)[:, None]
        st[py, px] += lum * (np.array([1, 0.86, 0.7]) * t + np.array([0.75, 0.87, 1]) * (1 - t)) * r.uniform(0.5, 1, (cnt, 1))
    st[py[:40], px[:40]] *= 5
    st = 1.0 * st + 6 * gaussian_filter(st, (1.0, 1.0, 0)) + 14 * gaussian_filter(np.where(st > 500, st, 0), (3.5, 3.5, 0))
    save("space", col + st * 0.55, 80)


for f in (wood, steel, lab, droplets, space):
    if len(sys.argv) < 3 or f.__name__ in sys.argv[2:]:
        f()
