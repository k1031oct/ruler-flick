"""教室の背景を Blender(Cycles) で描き起こす。素材はすべてこのスクリプト内の形状・ノードで作る（外部素材なし）。

  pip install bpy  （Python 3.13 / bpy 5.3）
  python classroom.py <board.png> <outdir> <time|all> [width] [samples] [cam|env]

time : morning / noon / afternoon / sunset
cam  : 背景画像（1600x1000）、env : 机の位置からの全周画像（反射用）
"""
import math
import random
import sys

import bpy
from mathutils import Vector

BOARD, OUT, TIME = sys.argv[1:4]
WIDTH = int(sys.argv[4]) if len(sys.argv) > 4 else 1600
SAMPLES = int(sys.argv[5]) if len(sys.argv) > 5 else 128
KIND = sys.argv[6] if len(sys.argv) > 6 else "cam"

# 教室の寸法 (m)。x=左右, y=奥行き（黒板が y=0、手前が負）, z=高さ
HW, DEPTH, CEIL = 3.45, 9.0, 3.0

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
random.seed(5)


# ---------------------------------------------------------------- マテリアル
def mat(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.12
    return m


def nodes(m):
    nt = m.node_tree
    return nt, nt.nodes["Principled BSDF"], nt.nodes.new, nt.links.new


def ramp(new, stops):
    r = new("ShaderNodeValToRGB")
    e = r.color_ramp.elements
    e[0].position, e[0].color = stops[0][0], (*stops[0][1], 1)
    e[1].position, e[1].color = stops[-1][0], (*stops[-1][1], 1)
    for p, c in stops[1:-1]:
        k = e.new(p)
        k.color = (*c, 1)
    return r


def wood(name, dark, mid, light, scale=(1.2, 14, 14), rough=0.35, coat=0.0, bump=0.08, planks=None):
    """木目：引き伸ばしたノイズの多重化。planks=(長さ, 幅) で床板の割り付けを加える"""
    m = mat(name, mid, rough, 0, coat)
    nt, bsdf, new, link = nodes(m)
    tc = new("ShaderNodeTexCoord")
    src = tc.outputs["Object"]
    mp = new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    vec = src
    brick = None
    if planks:
        brick = new("ShaderNodeTexBrick")
        brick.inputs["Scale"].default_value = 1
        brick.inputs["Brick Width"].default_value = planks[0]
        brick.inputs["Row Height"].default_value = planks[1]
        brick.inputs["Mortar Size"].default_value = 0.0022
        brick.inputs["Mortar Smooth"].default_value = 0.2
        brick.offset = 0.37
        brick.inputs["Color1"].default_value = (0, 0, 0, 1)
        brick.inputs["Color2"].default_value = (1, 1, 1, 1)
        brick.inputs["Mortar"].default_value = (0.5, 0.5, 0.5, 1)
        rot = new("ShaderNodeMapping")
        rot.inputs["Rotation"].default_value = (0, 0, math.pi / 2)
        link(src, rot.inputs["Vector"])
        link(rot.outputs["Vector"], brick.inputs["Vector"])
        # 板ごとに木目の位置をずらす
        off = new("ShaderNodeVectorMath")
        off.operation = "MULTIPLY_ADD"
        off.inputs[1].default_value = (7.3, 3.1, 5.7)
        link(brick.outputs["Color"], off.inputs[0])
        link(rot.outputs["Vector"], off.inputs[2])
        vec = off.outputs["Vector"]
    link(vec, mp.inputs["Vector"])
    n1 = new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 2.2
    n1.inputs["Detail"].default_value = 7
    n1.inputs["Roughness"].default_value = 0.62
    n1.inputs["Distortion"].default_value = 0.8
    link(mp.outputs["Vector"], n1.inputs["Vector"])
    cr = ramp(new, [(0.28, dark), (0.5, mid), (0.72, light)])
    link(n1.outputs["Fac"], cr.inputs["Fac"])
    col = cr.outputs["Color"]
    if brick:
        hv = new("ShaderNodeHueSaturation")
        mr = new("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value = 0.62
        mr.inputs["To Max"].default_value = 1.25
        link(brick.outputs["Color"], mr.inputs["Value"])
        link(mr.outputs["Result"], hv.inputs["Value"])
        link(col, hv.inputs["Color"])
        mx = new("ShaderNodeMix")
        mx.data_type = "RGBA"
        mx.inputs["B"].default_value = (0.012, 0.007, 0.004, 1)
        link(brick.outputs["Fac"], mx.inputs["Factor"])
        link(hv.outputs["Color"], mx.inputs["A"])
        col = mx.outputs["Result"]
    link(col, bsdf.inputs["Base Color"])
    # 使い込んだ床・机のツヤむら
    n2 = new("ShaderNodeTexNoise")
    n2.inputs["Scale"].default_value = 3.0 if planks else 6
    n2.inputs["Detail"].default_value = 6
    link(src, n2.inputs["Vector"])
    rr = new("ShaderNodeMapRange")
    rr.inputs["From Min"].default_value = 0.3
    rr.inputs["From Max"].default_value = 0.7
    rr.inputs["To Min"].default_value = rough * 0.65
    rr.inputs["To Max"].default_value = min(1, rough * 1.5)
    link(n2.outputs["Fac"], rr.inputs["Value"])
    link(rr.outputs["Result"], bsdf.inputs["Roughness"])
    bp = new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = bump
    bp.inputs["Distance"].default_value = 0.002
    link(n1.outputs["Fac"], bp.inputs["Height"])
    if brick:
        bp2 = new("ShaderNodeBump")
        bp2.inputs["Strength"].default_value = 0.5
        bp2.inputs["Distance"].default_value = 0.002
        bp2.invert = True
        link(brick.outputs["Fac"], bp2.inputs["Height"])
        link(bp.outputs["Normal"], bp2.inputs["Normal"])
        link(bp2.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        link(bp.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def plaster(name, color, dirt=0.12):
    m = mat(name, color, 0.85)
    nt, bsdf, new, link = nodes(m)
    tc = new("ShaderNodeTexCoord")
    n = new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 1.4
    n.inputs["Detail"].default_value = 9
    n.inputs["Roughness"].default_value = 0.65
    link(tc.outputs["Object"], n.inputs["Vector"])
    cr = ramp(new, [(0.3, tuple(c * (1 - dirt) for c in color)), (0.7, color)])
    link(n.outputs["Fac"], cr.inputs["Fac"])
    link(cr.outputs["Color"], bsdf.inputs["Base Color"])
    f = new("ShaderNodeTexNoise")
    f.inputs["Scale"].default_value = 160
    f.inputs["Detail"].default_value = 3
    link(tc.outputs["Object"], f.inputs["Vector"])
    bp = new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = 0.25
    bp.inputs["Distance"].default_value = 0.002
    link(f.outputs["Fac"], bp.inputs["Height"])
    link(bp.outputs["Normal"], bsdf.inputs["Normal"])
    return m


FLOOR = wood("floor", (0.09, 0.04, 0.017), (0.19, 0.092, 0.04), (0.30, 0.16, 0.075), (0.7, 11, 11), 0.27, 0.25, 0.12, planks=(1.8, 0.105))
TOP = wood("desktop", (0.33, 0.18, 0.078), (0.46, 0.27, 0.125), (0.56, 0.36, 0.18), (1.1, 13, 13), 0.3, 0.3)
PLY = wood("ply", (0.30, 0.16, 0.07), (0.42, 0.24, 0.11), (0.5, 0.31, 0.15), (13, 1.4, 13), 0.35, 0.3)
TRIM = wood("trim", (0.12, 0.057, 0.024), (0.2, 0.1, 0.045), (0.27, 0.14, 0.065), (1.0, 16, 16), 0.38, 0.1)
WALL = plaster("wall", (0.62, 0.58, 0.49))
WALL_LOW = plaster("wall_low", (0.38, 0.43, 0.38), 0.18)
STEEL = mat("steel", (0.34, 0.37, 0.37), 0.32, 0.85)
ALU = mat("alu", (0.72, 0.73, 0.74), 0.32, 0.9)
BOX = mat("box", (0.30, 0.34, 0.35), 0.45, 0.4)
WHITE = mat("white", (0.8, 0.79, 0.75), 0.5)
BLACK = mat("black", (0.02, 0.02, 0.022), 0.4)
RUBBER = mat("rubber", (0.05, 0.05, 0.05), 0.8)


# ---------------------------------------------------------------- 形状
def finish(o, m, bevel=0.0, smooth=False):
    if m:
        o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new("b", "BEVEL")
        b.width = bevel
        b.segments = 3
    if smooth or bevel:
        for p in o.data.polygons:
            p.use_smooth = True
        if bevel:
            w = o.modifiers.new("w", "WEIGHTED_NORMAL")
            w.keep_sharp = True
    return o


def box(size, loc, m, rot=(0, 0, 0), bevel=0.0, parent=None):
    x, y, z = (s / 2 for s in size)
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new("box")
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new("box", me)
    sc.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    o.parent = parent
    return finish(o, m, bevel)


def tube(points, r, m, parent=None, closed=False):
    cu = bpy.data.curves.new("tube", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = 4
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    pts = []
    n = len(points)
    # 角を丸める
    for i, p in enumerate(points):
        p = Vector(p)
        if (0 < i < n - 1) or closed:
            a, b = Vector(points[i - 1]), Vector(points[(i + 1) % n])
            d1, d2 = (a - p), (b - p)
            k = min(0.035, d1.length / 2, d2.length / 2)
            s, e = p + d1.normalized() * k, p + d2.normalized() * k
            for t in (0, 0.25, 0.5, 0.75, 1):
                pts.append(s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t**2)
        else:
            pts.append(p)
    sp.points.add(len(pts) - 1)
    for q, p in zip(sp.points, pts):
        q.co = (*p, 1)
    sp.use_cyclic_u = closed
    o = bpy.data.objects.new("tube", cu)
    cu.materials.append(m)
    sc.collection.objects.link(o)
    o.parent = parent
    return o


def empty(loc, rz=0.0):
    e = bpy.data.objects.new("e", None)
    sc.collection.objects.link(e)
    e.location = loc
    e.rotation_euler = (0, 0, rz)
    return e


def desk(x, y, rz=0.0):
    e = empty((x, y, 0), rz)
    H = 0.7
    box((0.65, 0.45, 0.022), (0, 0, H), TOP, bevel=0.006, parent=e)
    box((0.56, 0.36, 0.1), (0, 0.02, H - 0.075), BOX, bevel=0.006, parent=e)
    box((0.52, 0.01, 0.075), (0, -0.162, H - 0.075), BLACK, parent=e)
    for s in (-1, 1):
        # 横から見て「コ」の字のパイプ脚
        tube([(s * 0.29, 0.17, H - 0.02), (s * 0.29, 0.17, 0.02), (s * 0.29, -0.19, 0.02)], 0.0125, STEEL, e)
        tube([(s * 0.29, -0.15, H - 0.02), (s * 0.29, -0.02, 0.02)], 0.0125, STEEL, e)
        for yy in (0.17, -0.19):
            box((0.032, 0.05, 0.02), (s * 0.29, yy, 0.01), RUBBER, bevel=0.004, parent=e)
    tube([(-0.29, 0.17, 0.16), (0.29, 0.17, 0.16)], 0.01, STEEL, e)
    # 荷物フック
    tube([(0.33, 0.05, H - 0.05), (0.36, 0.05, H - 0.09), (0.345, 0.05, H - 0.11)], 0.004, ALU, e)


def chair(x, y, rz=0.0):
    e = empty((x, y, 0), rz)
    S = 0.42
    box((0.38, 0.37, 0.014), (0, 0, S), PLY, bevel=0.005, parent=e)
    box((0.37, 0.014, 0.17), (0, -0.215, 0.71), PLY, rot=(math.radians(8), 0, 0), bevel=0.005, parent=e)
    for s in (-1, 1):
        tube([(s * 0.17, -0.225, 0.79), (s * 0.17, -0.185, S), (s * 0.17, -0.2, 0.012)], 0.0115, STEEL, e)
        tube([(s * 0.17, -0.185, S - 0.02), (s * 0.17, 0.16, S - 0.02), (s * 0.17, 0.18, 0.012)], 0.0115, STEEL, e)
    tube([(-0.17, -0.195, 0.2), (0.17, -0.195, 0.2)], 0.009, STEEL, e)
    tube([(-0.17, 0.172, 0.2), (0.17, 0.172, 0.2)], 0.009, STEEL, e)


# ---------------------------------------------------------------- 部屋
def quad(vs, m, uv=False):
    me = bpy.data.meshes.new("q")
    me.from_pydata(vs, [], [tuple(range(len(vs)))])
    if uv:
        l = me.uv_layers.new()
        for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
            l.data[i].uv = c
    o = bpy.data.objects.new("q", me)
    sc.collection.objects.link(o)
    me.materials.append(m)
    return o


box((2 * HW + 0.4, DEPTH + 0.4, 0.1), (0, -DEPTH / 2, -0.05), FLOOR)
box((2 * HW + 0.4, DEPTH + 0.4, 0.1), (0, -DEPTH / 2, CEIL + 0.05), WHITE)
box((2 * HW + 0.4, 0.15, CEIL), (0, 0.075, CEIL / 2), WALL)
box((2 * HW, 0.02, 0.8), (0, -0.01, 0.4), WALL_LOW)
box((2 * HW, 0.03, 0.035), (0, -0.015, 0.8), TRIM, bevel=0.004)
box((2 * HW, 0.035, 0.1), (0, -0.0175, 0.05), TRIM, bevel=0.004)
box((2 * HW + 0.4, 0.15, CEIL), (0, -DEPTH - 0.075, CEIL / 2), WALL)
# 右壁（廊下側）：腰壁・引き戸・すりガラス
box((0.15, DEPTH, CEIL), (HW + 0.075, -DEPTH / 2, CEIL / 2), WALL)
box((0.02, DEPTH, 0.8), (HW - 0.01, -DEPTH / 2, 0.4), WALL_LOW)
box((0.03, DEPTH, 0.035), (HW - 0.015, -DEPTH / 2, 0.8), TRIM)
box((0.035, DEPTH, 0.1), (HW - 0.0175, -DEPTH / 2, 0.05), TRIM)
FROST = mat("frost", (0.75, 0.78, 0.76), 0.35)
box((0.05, 0.95, 2.0), (HW - 0.025, -1.0, 1.0), TRIM, bevel=0.004)
box((0.06, 0.6, 0.7), (HW - 0.03, -1.0, 1.45), FROST)
# 左壁（窓側）：腰壁の上がアルミサッシの連窓
SILL, HEAD = 0.85, 2.55
box((0.15, DEPTH, SILL), (-HW - 0.075, -DEPTH / 2, SILL / 2), WALL)
box((0.15, DEPTH, CEIL - HEAD), (-HW - 0.075, -DEPTH / 2, (CEIL + HEAD) / 2), WALL)
box((0.26, DEPTH, 0.03), (-HW + 0.0, -DEPTH / 2, SILL + 0.0), TRIM, bevel=0.005)
box((0.035, DEPTH, 0.1), (-HW + 0.0175, -DEPTH / 2, 0.05), TRIM)
PIL = [0.0, 2.9, 5.8, 8.7]
for i, y in enumerate(PIL):
    box((0.22, 0.4, CEIL), (-HW - 0.06, -y - 0.2 if i else -0.2, CEIL / 2), WALL)
for a, b in ((0.4, 2.9), (3.3, 5.8), (6.2, 8.7)):
    L = b - a
    for z in (SILL + 0.03, HEAD - 0.02, 2.05):
        box((0.06, L, 0.05), (-HW - 0.09, -(a + b) / 2, z), ALU, bevel=0.004)
    for k in range(4 + 1):
        box((0.05, 0.045, HEAD - SILL), (-HW - (0.08 if k % 2 else 0.11), -(a + L * k / 4), (HEAD + SILL) / 2), ALU, bevel=0.004)
    # 束ねたカーテン：ひだのある面
    for y0, w in ((a + 0.02, 0.34), (b - 0.36, 0.34)):
        vs, fs = [], []
        n = 90
        for i in range(n + 1):
            t = i / n
            for j, z in enumerate((HEAD + 0.12, 1.55, 1.3, 0.62)):
                pinch = (1, 0.72, 0.6, 0.9)[j]
                yy = y0 + w * (0.5 + (t - 0.5) * pinch)
                xx = -HW + 0.07 + 0.035 * math.sin(t * math.pi * 2 * 6 + j * 0.25) * (0.6 + 0.4 * pinch)
                vs.append((xx, -yy, z))
        for i in range(n):
            for j in range(3):
                q = i * 4 + j
                fs.append((q, q + 1, q + 5, q + 4))
        me = bpy.data.meshes.new("curtain")
        me.from_pydata(vs, [], fs)
        o = bpy.data.objects.new("curtain", me)
        sc.collection.objects.link(o)
        if "curtain" not in bpy.data.materials:
            cm = mat("curtain", (0.72, 0.66, 0.5), 0.9)
            bb = cm.node_tree.nodes["Principled BSDF"]
            bb.inputs["Transmission Weight"].default_value = 0.0
            nt = cm.node_tree
            tr = nt.nodes.new("ShaderNodeBsdfTranslucent")
            tr.inputs["Color"].default_value = (0.8, 0.7, 0.5, 1)
            mx = nt.nodes.new("ShaderNodeMixShader")
            mx.inputs[0].default_value = 0.35
            nt.links.new(bb.outputs[0], mx.inputs[1])
            nt.links.new(tr.outputs[0], mx.inputs[2])
            nt.links.new(mx.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
        finish(o, bpy.data.materials["curtain"], smooth=True)
    tube([(-HW + 0.07, -a, HEAD + 0.13), (-HW + 0.07, -b, HEAD + 0.13)], 0.012, ALU)

# 黒板
BW, BH, BZ = 3.9, 1.2, 1.5
bm = mat("board", (0.05, 0.1, 0.07), 0.62)
nt, bsdf, new, link = nodes(bm)
im = new("ShaderNodeTexImage")
im.image = bpy.data.images.load(BOARD)
link(im.outputs["Color"], bsdf.inputs["Base Color"])
z0, z1 = BZ - BH / 2, BZ + BH / 2
quad([(-BW / 2, -0.035, z0), (BW / 2, -0.035, z0), (BW / 2, -0.035, z1), (-BW / 2, -0.035, z1)], bm, uv=True)
box((BW, 0.03, BH), (0, -0.018, BZ), BLACK)
for z in (z0 - 0.03, z1 + 0.03):
    box((BW + 0.12, 0.06, 0.06), (0, -0.03, z), TRIM, bevel=0.006)
for s in (-1, 1):
    box((0.06, 0.06, BH), (s * (BW / 2 + 0.03), -0.03, BZ), TRIM, bevel=0.006)
box((BW, 0.11, 0.018), (0, -0.085, z0 - 0.03), TRIM, bevel=0.004)
for x, c in ((-1.55, (0.85, 0.85, 0.82)), (-1.42, (0.8, 0.35, 0.32)), (-1.3, (0.85, 0.72, 0.25)), (1.7, (0.85, 0.85, 0.82))):
    tube([(x, -0.1, z0 - 0.013), (x + 0.07, -0.095, z0 - 0.013)], 0.0055, mat("chalk", c, 0.95))
for x in (-1.75, 1.45):
    box((0.15, 0.055, 0.03), (x, -0.095, z0 + 0.01), mat("er", (0.05, 0.08, 0.2), 0.8), bevel=0.006)
    box((0.15, 0.055, 0.02), (x, -0.095, z0 - 0.012), mat("er2", (0.6, 0.58, 0.5), 0.95), bevel=0.004)

# 時計
CX, CZ = 2.6, 1.85
def disc(r, y, m, d=0.02):
    n = 64
    vs = [(CX + r * math.cos(i * 2 * math.pi / n), yy, CZ + r * math.sin(i * 2 * math.pi / n)) for yy in (y, y - d) for i in range(n)]
    fs = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new("d")
    me.from_pydata(vs, [], fs)
    o = bpy.data.objects.new("d", me)
    sc.collection.objects.link(o)
    finish(o, m)
disc(0.19, 0, BLACK, 0.045)
disc(0.17, -0.045, WHITE, 0.003)
for i in range(60):
    a = i * math.pi / 30
    big = i % 5 == 0
    r = 0.152 if big else 0.158
    box((0.007 if big else 0.003, 0.002, 0.024 if big else 0.01), (CX + r * math.sin(a), -0.049, CZ + r * math.cos(a)), BLACK, rot=(0, a, 0))
HH, MM = {"morning": (8, 20), "noon": (12, 35), "afternoon": (3, 25), "sunset": (5, 10)}[TIME]
for a, l, w in ((math.radians(HH * 30 + MM / 2), 0.09, 0.012), (math.radians(MM * 6), 0.135, 0.008)):
    box((w, 0.003, l), (CX + l / 2 * math.sin(a), -0.052, CZ + l / 2 * math.cos(a)), BLACK, rot=(0, a, 0))

# 掲示物（紙を少し浮かせて影を出す）
def paper(x, z, w, h, c, rot, lines):
    box((w, 0.001, h), (x, -0.006, z), mat("paper", c, 0.9), rot=(math.radians(-1.5), math.radians(rot), 0))
    for k in range(lines):
        box((w * random.uniform(0.5, 0.78), 0.001, 0.006), (x, -0.0075 - 0.0006, z + h * 0.3 - k * h * 0.09), mat("ink", (0.16, 0.18, 0.24), 0.9), rot=(math.radians(-1.5), math.radians(rot), 0))
paper(2.3, 1.32, 0.24, 0.33, (0.78, 0.77, 0.72), -2, 8)
paper(2.61, 1.30, 0.25, 0.34, (0.78, 0.66, 0.36), 1.5, 5)
paper(2.95, 1.34, 0.27, 0.37, (0.66, 0.74, 0.78), -1, 7)
paper(2.35, 0.97, 0.3, 0.21, (0.76, 0.62, 0.6), 2, 4)
paper(2.78, 0.96, 0.3, 0.21, (0.78, 0.77, 0.72), -1, 5)
# 左の壁の掲示（時間割）
paper(-2.45, 1.55, 0.5, 0.7, (0.76, 0.76, 0.7), 0.4, 9)
paper(-2.95, 1.5, 0.28, 0.38, (0.62, 0.72, 0.6), -1.5, 6)

# 机と椅子（手前中央はゲームの机が来るので空ける）
for ix, x in enumerate((-2.62, -1.62, 1.62, 2.62)):
    for iy, y in enumerate((-1.75, -2.85, -3.95, -5.05)):
        rz = math.radians(random.uniform(-3, 3))
        jx, jy = random.uniform(-0.03, 0.03), random.uniform(-0.04, 0.04)
        desk(x + jx, y + jy, rz)
        chair(x + jx + random.uniform(-0.03, 0.03), y + jy - 0.32 - random.uniform(0, 0.1), rz + math.radians(random.uniform(-6, 6)))

# 天井の蛍光灯
LIGHT = {
    #            太陽の強さ, 色,              仰角, 方位, 空の色,             空の強さ, 蛍光灯
    "morning": (9.0, (1.0, 0.88, 0.72), 33, -12, (0.62, 0.78, 1.0), 5.0, 9),
    "noon": (10.0, (1.0, 0.95, 0.88), 44, -8, (0.70, 0.84, 1.0), 6.5, 9),
    "afternoon": (11.0, (1.0, 0.70, 0.40), 29, -16, (0.92, 0.84, 0.76), 4.2, 5),
    "sunset": (12.0, (1.0, 0.42, 0.15), 20, -14, (0.95, 0.55, 0.38), 1.8, 1.5),
}[TIME]
for x in (-1.9, 1.9):
    for y in (-1.6, -4.4, -7.2):
        l = bpy.data.lights.new("tube", "AREA")
        l.shape = "RECTANGLE"
        l.size, l.size_y = 0.18, 1.2
        l.energy = LIGHT[6]
        l.color = (0.93, 0.98, 1.0)
        o = bpy.data.objects.new("tube", l)
        o.location = (x, y, CEIL - 0.08)
        sc.collection.objects.link(o)
sun = bpy.data.lights.new("sun", "SUN")
sun.energy, sun.color, sun.angle = LIGHT[0], LIGHT[1], math.radians(0.9)
so = bpy.data.objects.new("sun", sun)
el, az = math.radians(LIGHT[2]), math.radians(LIGHT[3])
d = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), -math.sin(el)))
so.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
sc.collection.objects.link(so)

w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
bg = w.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (*LIGHT[4], 1)
bg.inputs["Strength"].default_value = LIGHT[5]
# 窓の外：校庭の木立と向かいの校舎
LEAF = mat("leaf", (0.07, 0.13, 0.035), 0.8)
for i in range(16):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=random.uniform(1.4, 2.4), location=(-random.uniform(11, 15), 6 - i * 1.1, random.uniform(-0.5, 1.4) - {"noon": 0, "morning": 0.9, "afternoon": 1.3, "sunset": 2.3}[TIME]))
    o = bpy.context.object
    tx = bpy.data.textures.new("n", "CLOUDS")
    tx.noise_scale = 0.45
    dm = o.modifiers.new("d", "DISPLACE")
    dm.texture, dm.strength = tx, 0.9
    finish(o, LEAF, smooth=True)
BLD = mat("bld", (0.55, 0.52, 0.47), 0.8)
box((6, 40, 9), (-34, -4, 0), BLD)
for f in range(3):
    for k in range(14):
        box((0.2, 1.7, 1.3), (-30.95, 14 - k * 2.6, 0.2 + f * 1.7 - 1), mat("win", (0.1, 0.14, 0.18), 0.1))

# ---------------------------------------------------------------- カメラ
cam = bpy.data.cameras.new("cam")
co = bpy.data.objects.new("cam", cam)
sc.collection.objects.link(co)
sc.camera = co
sc.render.engine = "CYCLES"
if KIND == "env":
    cam.type = "PANO"
    cam.panorama_type = "EQUIRECTANGULAR"
    co.location = (0, -4.2, 1.05)
    co.rotation_euler = (math.pi / 2, 0, 0)  # 画像中央 = 黒板の向き
    sc.render.resolution_x, sc.render.resolution_y = WIDTH, WIDTH // 2
else:
    co.location = (0, -6.3, 2.35)
    co.rotation_euler = (math.radians(90 - 21), 0, 0)
    cam.sensor_width = 36
    cam.lens = 24.5
    cam.dof.use_dof = True
    cam.dof.focus_distance = 3.2
    cam.dof.aperture_fstop = 0.8
    sc.render.resolution_x, sc.render.resolution_y = WIDTH, int(WIDTH * 0.625)
sc.render.resolution_percentage = 100
sc.cycles.samples = SAMPLES
sc.cycles.use_adaptive_sampling = True
sc.cycles.adaptive_threshold = 0.03
sc.cycles.use_denoising = True
sc.cycles.denoiser = "OPENIMAGEDENOISE"
sc.cycles.max_bounces = 8
sc.cycles.diffuse_bounces = 5
sc.cycles.sample_clamp_indirect = 6
sc.render.use_persistent_data = True
sc.view_settings.view_transform = "AgX" if KIND == "cam" else "Standard"
try:
    sc.view_settings.look = "AgX - Medium High Contrast" if KIND == "cam" else "None"
except TypeError:
    pass
sc.view_settings.exposure = {"morning": 0.55, "noon": 0.45, "afternoon": 0.6, "sunset": 1.0}[TIME] - (1.6 if KIND == "env" else 0)
sc.render.image_settings.file_format = "PNG"
sc.render.filepath = f"{OUT}/{KIND}_{TIME}.png"
bpy.ops.render.render(write_still=True)
