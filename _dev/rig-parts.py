"""水の装置の部品を、設計図（rigs/*.json）と同じ寸法で3Dにして、正面から撮る。
   blender -b --python-exit-code 1 --python _dev/rig-parts.py -- --out /tmp/x --rig home-l --what art,wheel,gate,tap,funnel --samples 64
   1単位＝100px。カメラは真正面（平行投影）＝計算の座標と、絵がぴったり重なる。"""
import bpy, sys, json, math, os
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]; A = {argv[i][2:]: argv[i + 1] for i in range(0, len(argv), 2)}
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = A['out']; SPP = int(A.get('samples', 64)); SC = float(A.get('scale', 2))
cfg = json.load(open(os.path.join(HERE, '..', 'rigs', A['rig'] + '.json'))) if 'rig' in A else None
U = 0.01

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'
    try:
        p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
        for d in p.devices: d.use = True
        s.cycles.device = 'GPU'
    except Exception as e: print('GPUなし', e)
    s.cycles.samples = SPP; s.cycles.use_denoising = True; s.cycles.max_bounces = 6
    s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = srgb('#EAF6FA'); w.node_tree.nodes['Background'].inputs[1].default_value = .62
    MATS.clear()

MATS = {}
def mat(name, color, rough=.35, trans=0, alpha=1, coat=.0, metal=0, wood=None):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(color); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Alpha'].default_value = alpha; b.inputs['Coat Weight'].default_value = coat; b.inputs['Transmission Weight'].default_value = trans
    if wood:
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.55, 9, 9) if wood == 'x' else (9, 9, .55)
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 2.2; n.inputs['Detail'].default_value = 5; n.inputs['Distortion'].default_value = .5
        r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .32; r.color_ramp.elements[0].color = srgb('#D9A566'); r.color_ramp.elements[1].position = .68; r.color_ramp.elements[1].color = srgb('#F6D9AC')
        geo = nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(geo.outputs['Position'], mp.inputs['Vector']); nt.links.new(mp.outputs[0], n.inputs['Vector']); nt.links.new(n.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Base Color'])
    MATS[name] = m; return m

WOOD = lambda ax='x': mat('wood' + ax, '#EBC48C', .5, wood=ax, coat=.15)
YEL = lambda: mat('yel', '#FFC21A', .28, coat=.5)
YEL2 = lambda: mat('yel2', '#FFD75A', .32, coat=.4)
COR = lambda: mat('cor', '#FF4B3A', .26, coat=.6)
WHT = lambda: mat('wht', '#FAFDFE', .3, coat=.4)
AQU = lambda: mat('aqu', '#12B5D6', .28, coat=.5)
INK = lambda: mat('ink', '#12384A', .4, coat=.3)
STL = lambda: mat('stl', '#C9D4DA', .25, metal=1)
GLS = lambda: mat('gls', '#BDEBF5', .1, alpha=.34)

def shape(pts_list, y0, y1, material, bevel=.03, name='s'):
    """閉じた輪郭（px・下向きy）→ 厚みのある板。1つ目が外側、残りは穴"""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    for pts in pts_list:
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
        for i, (x, y) in enumerate(pts): sp.points[i].co = (x * U, -y * U, 0, 1)
        sp.use_cyclic_u = True
    th = abs(y1 - y0); cu.extrude = max(.001, th / 2 - bevel); cu.bevel_depth = bevel; cu.bevel_resolution = 4; cu.offset = -bevel
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o); o.rotation_euler = (math.pi / 2, 0, 0); o.location = (0, -(y0 + y1) / 2, 0)
    cu.materials.append(material); return o

def circ(cx, cy, r, n=72): return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
def rrect(x0, y0, x1, y1, r, n=8):
    r = min(r, abs(x1 - x0) / 2, abs(y1 - y0) / 2); P = []
    for cx, cy, a in [(x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)]:
        for i in range(n + 1): t = math.radians(a + 90 * i / n); P.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return P
def fillet(p, r):
    out = [p[0]]
    for i in range(1, len(p) - 1):
        a, b, c = map(Vector, (p[i - 1], p[i], p[i + 1])); u = (a - b); v = (c - b); lu, lv = u.length, v.length; u /= lu; v /= lv
        if abs(u.dot(v) + 1) < .02: out.append(p[i]); continue
        d = min(r, lu * .45, lv * .45)
        for k in range(9): t = k / 8; q = (b + u * d) * (1 - t) ** 2 + b * 2 * t * (1 - t) + (b + v * d) * t * t; out.append((q.x, q.y))
    return out + [p[-1]]
def strip(p, r, r2=None, capn=8):
    """太さのある線 → 輪郭（端は丸い）"""
    n = len(p); L, R = [], []
    for i in range(n):
        a = Vector(p[max(0, i - 1)]); b = Vector(p[min(n - 1, i + 1)]); d = (b - a).normalized(); nx, ny = -d.y, d.x
        L.append((p[i][0] + nx * r, p[i][1] + ny * r)); R.append((p[i][0] - nx * r, p[i][1] - ny * r))
    def cap(c, a0): return [(c[0] + r * math.cos(a0 + math.pi * k / capn), c[1] + r * math.sin(a0 + math.pi * k / capn)) for k in range(1, capn)]
    e = Vector(p[-1]) - Vector(p[-2]); s = Vector(p[1]) - Vector(p[0])
    ce = cap(p[-1], math.atan2(e.y, e.x) + math.pi / 2)[::1]; ce = [(p[-1][0] + r * math.cos(math.atan2(e.y, e.x) + math.pi / 2 - math.pi * k / capn), p[-1][1] + r * math.sin(math.atan2(e.y, e.x) + math.pi / 2 - math.pi * k / capn)) for k in range(1, capn)]
    cs = [(p[0][0] + r * math.cos(math.atan2(s.y, s.x) - math.pi / 2 - math.pi * k / capn), p[0][1] + r * math.sin(math.atan2(s.y, s.x) - math.pi / 2 - math.pi * k / capn)) for k in range(1, capn)]
    return L + ce + R[::-1] + cs
def pts(w): return [(w['p'][i], w['p'][i + 1]) for i in range(0, len(w['p']), 2)]
def off(p, d):
    n = len(p); o = []
    for i in range(n):
        a = Vector(p[max(0, i - 1)]); b = Vector(p[min(n - 1, i + 1)]); q = (b - a).normalized(); o.append((p[i][0] - q.y * d, p[i][1] + q.x * d))
    return o

def screw(x, y, d, r=6, m=None):
    shape([circ(x, y, r)], d, d + .05, m or STL(), .015, 'screw')
    shape([rrect(x - r * .62, y - r * .14, x + r * .62, y + r * .14, 1)], d + .045, d + .056, INK(), .002, 'slot')

def camera(x0, y0, x1, y1, w=None, h=None):
    s = bpy.context.scene; c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o)
    W, H = x1 - x0, y1 - y0; c.ortho_scale = max(W, H) * U; c.sensor_fit = 'AUTO'
    o.location = ((x0 + x1) / 2 * U, -20, -(y0 + y1) / 2 * U); o.rotation_euler = (math.pi / 2, 0, 0); s.camera = o
    s.render.resolution_x = int(round(w or W * SC)); s.render.resolution_y = int(round(h or H * SC)); c.clip_end = 60
def lights(cx, cy, size, soft=1.0, key=1.0):
    def area(loc, sz, e, col='#FFFFFF'):
        l = bpy.data.lights.new('a', 'AREA'); l.size = sz; l.energy = e; l.color = srgb(col)[:3]; o = bpy.data.objects.new('a', l); bpy.context.collection.objects.link(o); o.location = loc
        d = Vector((cx * U, 0, -cy * U)) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 2.5 * key; sun.angle = math.radians(13 * soft); sun.color = srgb('#FFF7EA')[:3]
    o = bpy.data.objects.new('sun', sun); bpy.context.collection.objects.link(o); o.rotation_euler = Vector((.30, 1, -.52)).to_track_quat('-Z', 'Y').to_euler()
    area((cx * U - size * .6, -size * .9, -cy * U + size * .7), size * .7, 26 * size * size * .12)
def catcher(x0, y0, x1, y1):
    """影だけの1枚（部品はカメラに写さない）。色と濃さは、あとで付ける"""
    for o in bpy.context.scene.objects:
        if o.type in ('CURVE', 'MESH'): o.visible_camera = False
    bpy.ops.mesh.primitive_plane_add(size=1, location=((x0 + x1) / 2 * U, 0, -(y0 + y1) / 2 * U), rotation=(math.pi / 2, 0, 0)); o = bpy.context.object
    o.scale = ((x1 - x0) * U * 1.4, (y1 - y0) * U * 1.4, 1); o.is_shadow_catcher = True; o.data.materials.append(mat('cat', '#FFFFFF', .9))
def render(name): bpy.context.scene.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True); print('RIG', name)

# ------------------------------------------------------------------ 装置
def wheel(cx, cy, r, r0, n, lean, spokes=6):
    k = r / 138; D0, D1 = .16, .62
    # 後ろの円板（うすい黄色・まど付き）
    holes = []
    for i in range(spokes):
        a0 = 2 * math.pi * (i + .14) / spokes; a1 = 2 * math.pi * (i + .86) / spokes; ri, ro = r0 * .46, r0 * .80
        h = [(cx + ro * math.cos(a0 + (a1 - a0) * j / 12), cy + ro * math.sin(a0 + (a1 - a0) * j / 12)) for j in range(13)] + [(cx + ri * math.cos(a1 - (a1 - a0) * j / 8 - .0), cy + ri * math.sin(a1 - (a1 - a0) * j / 8)) for j in range(9)]
        holes.append(h)
    shape([circ(cx, cy, r0 + 2 * k, 120)] + holes, D0, D1, YEL(), .045 * k, 'disc')
    shape([circ(cx, cy, r0 * .985, 120), circ(cx, cy, r0 * .87, 120)], D1 - .01, D1 + .03, YEL2(), .012, 'ring')
    for i in range(n):
        t = 2 * math.pi * i / n; rm = r0 + (r - r0) * .56; P = [(cx + (r0 - 5 * k) * math.cos(t), cy + (r0 - 5 * k) * math.sin(t)), (cx + rm * math.cos(t), cy + rm * math.sin(t)), (cx + r * math.cos(t + lean), cy + r * math.sin(t + lean))]
        shape([strip(fillet(P, 12 * k), 3.9 * k)], D0 + .02, D1 - .04, YEL(), .025 * k, 'blade')
    shape([circ(cx, cy, 25 * k)], D1 - .02, D1 + .11, WHT(), .04 * k, 'hub'); shape([circ(cx, cy, 11 * k, 6)], D1 + .10, D1 + .17, STL(), .02 * k, 'nut')

def gate(G, k):
    x = G['x1']; y1, y2 = G['y1'], G['y2']; r = G['r']; s = G['spr']; top = s['y'] - s['h'] / 2 + 6 * k
    shape([rrect(x - r - .5, y1 - 6, x + r + .5, y2 + r, 3)], .1, .66, COR(), .03, 'blade')
    shape([rrect(x - 3.4 * k, top + 14 * k, x + 3.4 * k, y1 + 4, 3)], .3, .46, STL(), .02, 'rod')
    shape([rrect(x - 36 * k, top, x + 36 * k, top + 26 * k, 13 * k)], .22, .74, COR(), .09 * k, 'grip')
    for i in range(-2, 3): shape([rrect(x + i * 10 * k - 1.6 * k, top + 7 * k, x + i * 10 * k + 1.6 * k, top + 19 * k, 1.6 * k)], .73, .755, WHT(), .006, 'g')

def art(c):
    """設計図の m（wood・white・glass・bucket・guide）を見て、部品を置く"""
    big = c['w'] > 800; kk = 1 if big else .72; P = c['pitch']
    PLY = lambda: mat('ply', '#C98F4E', .6)
    def sup(x, y):
        hx = round((x - 18) / P) * P + 18; hy = math.ceil((y + 12 * kk - 18) / P) * P + 18
        if hy > c['h'] - 8: return
        shape([rrect(hx - 9 * kk, y, hx + 9 * kk, hy + 11 * kk, 9 * kk)], .02, .3, WHT(), .03, 'sup'); screw(hx, hy, .3, 6 * kk)
    def yat(Q, x):
        for a, b in zip(Q, Q[1:]):
            if min(a[0], b[0]) <= x <= max(a[0], b[0]) and abs(a[0] - b[0]) > 30: return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    for w in c['walls'] + c['parts'].get('wood', []):
        m = w.get('m', 'white'); q = pts(w); r = w['r']; s = w.get('s', 1)
        if m == 'hide': continue
        if m == 'wood':
            g = fillet(q, 18 * kk); t = (4.4 if big else 4.6) * kk; side = -s
            shape([strip(off(g, side * -t), r + t)], .02, .7, WOOD('x'), .045 * kk, 'wood')
            shape([strip(off(g, side * -(t + .6)), 1.0 * kk)], .692, .706, PLY(), .002, 'ply')
            xs = [p[0] for p in q]; x0, x1 = min(xs), max(xs); L = x1 - x0
            if L > 90:
                for f in ([.18, .82] if L < 500 else [.14, .5, .86] if not big else [.1, .45, .86]):
                    x = x0 + L * f; hx = round((x - 18) / P) * P + 18; y = yat(q, hx)
                    if y is not None: sup(hx, y + (r + 2 * t) - 3)
        elif m == 'white':
            shape([strip(q, r + 1.2 * kk)], .02, .6, WHT(), .03 * kk, 'white')
            if len(q) > 5 and c['wheels']:
                W = min(c['wheels'], key=lambda W: abs(math.hypot(q[6][0] - W['x'], q[6][1] - W['y']) - W['r'])) if len(q) > 6 else c['wheels'][0]
                for e in (q[3], q[-3]):
                    a = math.atan2(e[1] - W['y'], e[0] - W['x']); ex, ey = e[0] + math.cos(a) * 17 * kk, e[1] + math.sin(a) * 17 * kk
                    shape([strip([e, (ex, ey)], 6.5 * kk)], .02, .16, WHT(), .02, 'clip'); screw(ex, ey, .16, 4.6 * kk)
        elif m == 'guide':
            G = c['gates'][0]; x0, yt = q[0][0], min(p[1] for p in q); yb = G['y1']
            for sx in (-1, 1): shape([rrect(x0 + sx * (G['r'] + 5 * kk) - 3 * kk, yt - 6, x0 + sx * (G['r'] + 5 * kk) + 3 * kk, yb - 14 * kk, 3 * kk)], .02, .5, WHT(), .02, 'guide')
            shape([rrect(x0 - 17 * kk, yb - 28 * kk, x0 + 17 * kk, yb - 15 * kk, 5 * kk)], .02, .22, WHT(), .02, 'yoke')
        elif m == 'glass':
            shape([strip(off(fillet(q, 12), 2.4), r + .4)], .04, .5, mat('gl', '#E4F5FA', .12, coat=.8), .02, 'glass')
            shape([strip(off(fillet(q, 12), 2.4), .9)], .5, .512, mat('glh', '#9BD3E4', .3), .002, 'glassline')
        elif m == 'bucket':
            shape([strip(off(fillet(q, 14), 3), r + 3)], .04, .6, COR(), .05, 'bucket'); a, d = q[0], q[-1]
            for e in (a, d): shape([circ(e[0], e[1] + 14, 7)], .55, .68, WHT(), .02, 'ear')
    # 水車の台
    for W in c['wheels']: kz = W['r'] / 138; shape([rrect(W['x'] - 15 * kz, W['y'] - 15 * kz, W['x'] + 15 * kz, W['y'] + 15 * kz, 14 * kz)], .02, .15, WHT(), .02, 'mount')
    sh = c['parts'].get('shelf')
    if sh:
        shape([rrect(sh[0] - 16, sh[1] - 4, sh[2] + 16, sh[1] + 11, 6)], .02, .8, WOOD('x'), .04, 'shelf')
        for x in (sh[0] + 60, (sh[0] + sh[2]) / 2, sh[2] - 60): hx = round((x - 18) / P) * P + 18; shape([rrect(hx - 8, sh[1] + 8, hx + 8, sh[1] + 40, 8)], .02, .3, WHT(), .03, 'b')
    lp = c['parts'].get('leakpipe')
    if lp:
        y = lp[0][1]
        shape([rrect(-40, y - 20, 326, y + 20, 14)], .1, .5, AQU(), .13, 'pL'); shape([rrect(336, y - 20, 700, y + 20, 14)], .1, .5, AQU(), .13, 'pR')
        for x in (302, 360): shape([rrect(x - 11, y - 28, x + 11, y + 28, 5)], .05, .62, WHT(), .05, 'fl')
        for x in (90, 550): shape([rrect(x - 9, y - 25, x + 9, y + 25, 5)], .05, .58, YEL(), .04, 'band')

GRN = lambda: mat('grn', '#2FBF8A', .3, coat=.5)
PNK = lambda: mat('pnk', '#FF8FB0', .3, coat=.5)
def bubble(x, y, w, h, m, z0, z1, tail=-1):
    P = rrect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, h * .42); shape([P], z0, z1, m, .09, 'bub'); shape([[(x + tail * w * .10, y + h * .36), (x + tail * w * .36, y + h * .36), (x + tail * w * .34, y + h * .78)]], z0 + .03, z1 - .03, m, .03, 'tail')
TOY = {}
def toy(f): TOY[f.__name__[2:]] = f; return f
@toy
def t_talk():
    bubble(14, -16, 74, 50, AQU(), .1, .5, 1); bubble(-14, 16, 80, 54, WHT(), .45, .9)
    for i in (-1, 0, 1): shape([circ(-14 + i * 18, 16, 5.6)], .88, .97, COR(), .03, 'd')
@toy
def t_build():
    for x, y, m in [(-26, 26, AQU()), (14, 26, YEL()), (-6, -10, COR())]:
        shape([rrect(x - 17.4, y - 16, x + 17.4, y + 16, 6)], .1, .7, m, .045, 'blk')
        for dx in (-9, 9): shape([rrect(x + dx - 6, y - 24, x + dx + 6, y - 15, 2.4)], .2, .6, m, .03, 'stud')
    shape([rrect(33.4, -34, 42.6, 40, 4.5)], .5, .8, COR(), .035, 'han'); shape([strip([(38 + 12 * math.cos(math.radians(a)), -44 + 12 * math.sin(math.radians(a))) for a in range(-50, 231, 10)], 4.6)], .5, .8, STL(), .035, 'wr')
@toy
def t_run(): wheel(0, 0, 56, 32, 9, .36, 6)
@toy
def t_phone():
    shape([rrect(-29, -54, 29, 54, 11)], .1, .62, INK(), .07, 'b'); shape([rrect(-24, -45, 24, 44, 5)], .61, .64, mat('scr', '#DFF6FB', .2, coat=.8), .008, 's')
    for i, m in enumerate([COR(), YEL(), AQU(), GRN()]): x, y = (-11 if i % 2 == 0 else 11), (-24 + 24 * (i // 2)); shape([rrect(x - 8.5, y - 8.5, x + 8.5, y + 8.5, 4)], .63, .74, m, .03, 'a')
    shape([rrect(-10, 32, 10, 36, 2)], .63, .66, INK(), .008, 'h')
@toy
def t_film():
    shape([rrect(-50, -14, 50, 46, 6)], .1, .6, INK(), .05, 'b'); shape([[(-14, 0), (18, 16), (-14, 32)]], .59, .74, YEL(), .04, 'p')
    t = math.radians(-10)
    def rot(P): return [(-48 + (x + 48) * math.cos(t) - (y + 18) * math.sin(t), -18 + (x + 48) * math.sin(t) + (y + 18) * math.cos(t)) for x, y in P]
    shape([rot(rrect(-50, -36, 50, -18, 4))], .2, .66, WHT(), .04, 'c')
    for i in range(4): x = -40 + i * 25; shape([rot([(x, -35), (x + 11, -35), (x + 4, -19), (x - 7, -19)])], .655, .675, INK(), .004, 'st')
@toy
def t_book():
    shape([[(-54, -36), (-2, -28), (-2, 44), (-54, 34)]], .1, .34, COR(), .05, 'c1'); shape([[(54, -36), (2, -28), (2, 44), (54, 34)]], .1, .34, COR(), .05, 'c2')
    shape([[(-49, -38), (-2, -30), (-2, 37), (-49, 28)]], .33, .52, WHT(), .04, 'p1'); shape([[(49, -38), (2, -30), (2, 37), (49, 28)]], .33, .52, WHT(), .04, 'p2')
    for x0, y0, x1, y1, m in [(-43, -27, -8, -4, AQU()), (-43, 2, -27, 22, YEL()), (-22, 5, -8, 27, PNK()), (8, -21, 24, 2, YEL()), (29, -26, 43, -1, COR()), (8, 9, 43, 25, AQU())]: shape([rrect(x0, y0, x1, y1, 2)], .515, .55, m, .008, 'k')
@toy
def t_web():
    shape([rrect(-54, -40, 54, 40, 9)], .1, .5, WHT(), .06, 'w'); shape([rrect(-54, -40, 54, -20, 8)], .3, .56, AQU(), .05, 'bar')
    for i, m in enumerate([COR(), YEL(), WHT()]): shape([circ(-42 + i * 13, -30, 4)], .55, .62, m, .02, 'd')
    shape([rrect(-44, -10, 0, 28, 4)], .49, .56, YEL(), .02, 'im')
    for i, w in enumerate((40, 32, 22)): shape([rrect(8, -8 + i * 13, 8 + w, -1 + i * 13, 3)], .49, .55, mat('gry', '#BFD5DD', .4), .02, 'l')
@toy
def t_note():
    shape([circ(-24, 30, 17)], .1, .6, COR(), .12, 'n1'); shape([circ(26, 20, 17)], .1, .6, COR(), .12, 'n2')
    shape([rrect(-15, -40, -7, 30, 3)], .2, .5, COR(), .03, 's1'); shape([rrect(35, -50, 43, 20, 3)], .2, .5, COR(), .03, 's2'); shape([[(-15, -40), (43, -50), (43, -33), (-15, -23)]], .15, .55, COR(), .03, 'b')
@toy
def t_mail():
    shape([rrect(-52, -34, 52, 36, 7)], .1, .5, WHT(), .06, 'e'); shape([[(-50, -32), (50, -32), (0, 8)]], .45, .6, AQU(), .03, 'f'); shape([circ(0, 2, 11)], .58, .72, COR(), .05, 'seal')
@toy
def t_cal():
    shape([rrect(-44, -36, 44, 44, 8)], .1, .5, WHT(), .06, 'b'); shape([rrect(-44, -40, 44, -16, 8)], .3, .6, COR(), .05, 't')
    for x in (-22, 22): shape([rrect(x - 4, -52, x + 4, -28, 4)], .5, .74, STL(), .03, 'r')
    for j in range(3):
        for i in range(4): shape([rrect(-36 + i * 19, -7 + j * 16, -24 + i * 19, 4 + j * 16, 3)], .49, .55, (YEL() if (i, j) == (2, 1) else mat('gry', '#BFD5DD', .4)), .02, 'd')
@toy
def t_doc():
    shape([rrect(-34, -48, 34, 48, 7)], .1, .4, WHT(), .05, 'p')
    for i, w in enumerate((46, 52, 38, 50)): shape([rrect(-26, -34 + i * 15, -26 + w, -27 + i * 15, 3)], .39, .45, (AQU() if i == 0 else mat('gry', '#BFD5DD', .4)), .02, 'l')
    shape([circ(22, 32, 19)], .35, .75, COR(), .08, 'ok'); [shape([strip(q, 3)], .74, .84 + i * .003, WHT(), .015, 'v') for i, q in enumerate([[(13, 32), (20, 39)], [(20, 39), (32, 25)]])]
@toy
def t_lens():
    t = math.radians(45); shape([strip([(16, 16), (44, 44)], 8)], .1, .6, COR(), .08, 'h'); shape([circ(-10, -10, 38, 96), circ(-10, -10, 27, 96)], .15, .7, YEL(), .07, 'r'); shape([circ(-10, -10, 28, 96)], .2, .4, mat('ls', '#CFF1F8', .1, coat=1), .02, 'g'); shape([strip([(-24, -16), (-14, -26)], 3)], .39, .43, WHT(), .01, 'sh')
@toy
def t_mask():
    shape([rrect(-50, -30, 40, 26, 20), rrect(-40, -20, -10, 12, 11), rrect(0, -20, 30, 12, 11)], .1, .7, COR(), .04, 'f'); shape([rrect(-42, -22, 32, 14, 12)], .15, .4, mat('ls', '#BFEFF8', .1, coat=1), .02, 'g')
    shape([rrect(-15, 10, 5, 34, 8)], .3, .82, COR(), .06, 'n')
    shape([strip(fillet([(50, -52), (50, 24), (44, 38), (12, 42)], 16), 7)], .2, .62, YEL(), .05, 'snk'); shape([strip([(-34, -14), (-24, -8)], 2)], .39, .43, WHT(), .01, 'sh')
@toy
def t_bulb():
    shape([circ(0, -12, 34, 96)], .1, .8, YEL(), .2, 'b'); shape([[(-20, 10), (20, 10), (14, 28), (-14, 28)]], .2, .7, YEL(), .06, 'n')
    for i in range(3): shape([rrect(-14 + i, 28 + i * 8, 14 - i, 34 + i * 8, 3)], .25, .68, STL(), .03, 's')
    [shape([strip(q, 2.3)], .79, .84 + i * .002, COR(), .008, 'w') for i, q in enumerate([[(0, 16), (0, -2)], [(0, -2), (-10, -14)], [(0, -2), (10, -14)]])]
@toy
def t_horn():
    shape([[(-42, -12), (-14, -16), (38, -42), (38, 40), (-14, 16), (-42, 12)]], .1, .6, COR(), .07, 'h'); shape([rrect(34, -48, 46, 46, 6)], .05, .72, WHT(), .06, 'rim'); shape([rrect(-52, -14, -36, 14, 6)], .1, .64, YEL(), .045, 'bk'); shape([strip([(-16, 14), (-10, 42)], 8)], .15, .5, YEL(), .05, 'hd')
@toy
def t_team():
    for x, y, r, m in [(-32, 2, 15, AQU()), (32, 2, 15, YEL()), (0, -8, 18, COR())]:
        shape([circ(x, y - 14, r)], .3, .8, m, .12, 'hd'); b = r * 1.5; shape([[(x + b * math.cos(math.pi + math.pi * i / 20), y + 46 - 8 + (b * 1.35 - 8) * math.sin(math.pi + math.pi * i / 20)) for i in range(21)] + [(x + b - 8 + 8 * math.cos(math.pi / 2 * i / 6), y + 38 + 8 * math.sin(math.pi / 2 * i / 6)) for i in range(1, 7)] + [(x - b + 8 - 8 * math.sin(math.pi / 2 * i / 6), y + 38 + 8 * math.cos(math.pi / 2 * i / 6)) for i in range(0, 6)]], .2 + (.1 if x == 0 else 0), .7 + (.1 if x == 0 else 0), m, .06, 'bd')
@toy
def t_shield():
    P = [(0, -50), (40, -36), (38, 6), (22, 34), (0, 50), (-22, 34), (-38, 6), (-40, -36)]; shape([fillet(P + P[:1], 14)[:-1]], .1, .56, AQU(), .08, 's'); [shape([strip(q, 5.2)], .55, .72 + i * .004, WHT(), .03, 'v') for i, q in enumerate([[(-16, 0), (-4, 13)], [(-4, 13), (18, -14)]])]

def hslide(G):
    # 床の水門：横にすべる板と、赤いつまみ
    s = G['spr']; x, y = s['x'], G['y1']
    shape([rrect(G['x1'] - 6, y - 5, G['x2'] + 6, y + 6, 3)], .1, .74, COR(), .03, 'plate')
    shape([rrect(x - 4, y, x + 4, y + 16, 2)], .5, .72, COR(), .02, 'neck'); shape([circ(x, y + 22, 14)], .4, .9, COR(), .09, 'knob'); shape([circ(x, y + 22, 5)], .89, .91, WHT(), .008, 'dot')

ICON = {}
def icon(name):
    def d(f): ICON[name] = f; return f
    return d
@icon('phone')
def _(z): shape([rrect(-6, -10, 6, 10, 3)], z, z + .06, WHT(), .015); shape([rrect(-4.2, -7, 4.2, 6, 1)], z + .058, z + .066, AQU(), .002)
@icon('film')
def _(z): shape([[(-6, -8), (9, 0), (-6, 8)]], z, z + .06, WHT(), .015)
@icon('book')
def _(z): shape([[(-10, -7), (-1, -5), (-1, 8), (-10, 6)]], z, z + .06, WHT(), .012); shape([[(10, -7), (1, -5), (1, 8), (10, 6)]], z, z + .06, WHT(), .012)
@icon('note')
def _(z): shape([circ(-4, 6, 4)], z, z + .06, WHT(), .012); shape([rrect(-1.6, -9, .8, 6, 1)], z, z + .06, WHT(), .008); shape([[(-1.6, -9), (8, -6), (8, -1), (-1.6, -4)]], z, z + .06, WHT(), .008)
@icon('web')
def _(z): shape([rrect(-10, -8, 10, 8, 2.5)], z, z + .06, WHT(), .012); shape([rrect(-7.6, -3, 7.6, 5.6, 1)], z + .058, z + .066, AQU(), .002); shape([circ(-6.4, -5.4, 1.1)], z + .058, z + .066, COR(), .002)

def cap(i, r=17):
    m = [COR, YEL, AQU, lambda: mat('grn', '#2FBF8A', .3, coat=.5), lambda: mat('pnk', '#FF8FB0', .3, coat=.5)][i]()
    shape([circ(0, 0, r + 2.4, 96)], .1, .62, m, .16, 'cap'); shape([circ(0, 0, r - 1.2, 96), circ(0, 0, r - 2.4, 96)], .612, .626, WHT(), .003, 'ln'); ICON[['phone', 'film', 'book', 'note', 'web'][i]](.61)
def boat():
    hull = [(-46, -4), (46, -4), (34, 22), (24, 28), (-26, 28), (-36, 22)]
    shape([fillet(hull + hull[:1], 8)[:-1]], .1, .75, WHT(), .06, 'hull'); shape([[(-41, 8), (41, 8), (38, 15), (-38, 15)]], .745, .765, COR(), .004, 'line')
    shape([rrect(-20, -26, 14, -4, 5)], .15, .65, WOOD('x'), .04, 'cabin'); shape([rrect(-14, -21, -4, -11, 2)], .64, .67, AQU(), .01, 'w1'); shape([rrect(0, -21, 9, -11, 2)], .64, .67, AQU(), .01, 'w2')
    shape([rrect(-1.6, -56, 1.6, -26, 1)], .3, .42, STL(), .01, 'pole'); shape([[(1.6, -55), (24, -47), (1.6, -38)]], .32, .4, YEL(), .015, 'flag')
def buoy():
    shape([circ(0, 4, 20, 96)], .1, .8, COR(), .18, 'b'); shape([rrect(-19, -1, 19, 9, 3)], .6, .82, WHT(), .02, 'band'); shape([rrect(-5, -26, 5, -13, 2)], .3, .55, YEL(), .03, 'top')

def tap(cx, y, k):
    # 蛇口：上から来る管と、口
    shape([rrect(cx - 23 * k, -80, cx + 23 * k, y - 24 * k, 2)], .1, .8, AQU(), .16 * k, 'pipe')
    shape([rrect(cx - 34 * k, y - 34 * k, cx + 34 * k, y - 16 * k, 8 * k)], .05, .9, WHT(), .06 * k, 'collar')
    shape([rrect(cx - 27 * k, y - 18 * k, cx + 27 * k, y + 6 * k, 8 * k)], .08, .86, AQU(), .06 * k, 'mouth')

def funnel(cx, y, w, k):
    # 受け口：下の段へ続く管
    P = [(cx - w, y), (cx + w, y), (cx + w - 4 * k, y + 14 * k), (cx + 30 * k, y + 62 * k), (cx + 30 * k, y + 120 * k), (cx - 30 * k, y + 120 * k), (cx - 30 * k, y + 62 * k), (cx - w + 4 * k, y + 14 * k)]
    shape([P], .5, .95, AQU(), .05, 'fun'); shape([rrect(cx - w - 6 * k, y - 8 * k, cx + w + 6 * k, y + 8 * k, 8 * k)], .48, 1.02, WHT(), .06 * k, 'lip')
    shape([rrect(cx - 38 * k, y + 60 * k, cx + 38 * k, y + 76 * k, 7 * k)], .48, 1.0, WHT(), .05 * k, 'col2')

if __name__ == '__main__' and cfg:
    c = cfg; big = c['w'] > 800; kk = 1 if big else .72
    for what in A.get('what', 'art').split(','):
        reset(); n = c['name'] + '-' + what
        if what == 'art':
            art(c); lights(c['w'] / 2, c['h'] / 2, 16 if big else 9); camera(0, 0, c['w'], c['h']); render(n); catcher(0, 0, c['w'], c['h']); render(n + '-sh')
        elif what == 'wheel': w = c['wheels'][0]; e = w['r'] * 1.16; wheel(0, 0, w['r'], w['r0'], w['n'], w['lean'] * w['dir']); lights(0, 0, 6, 3, .85); camera(-e, -e, e, e, 720 if big else 480, 720 if big else 480); render(n)
        elif what == 'gate':
            G = c['gates'][0]; s = G['spr']; (hslide(G) if G.get('dx') else gate(G, kk)); lights(s['x'], s['y'], 5); x, y, a, b = s['x'], s['y'], s['w'] / 2, s['h'] / 2; camera(x - a, y - b, x + a, y + b, s['w'] * 3, s['h'] * 3); render(n)
        elif what == 'tap': tap(0, 60 * kk, kk); a = 48 * kk; lights(0, 0, 5); camera(-a, 0, a, 90 * kk, round(a * 2 * 3), round(90 * kk * 3)); render(n)
        elif what == 'funnel': fx, fy, fw = c['parts']['funnel'][0]; funnel(fx, fy, fw, kk); a = fw + 26 * kk; H = c['h'] - fy + 16 * kk; lights(fx, fy, 5); camera(fx - a, fy - 16 * kk, fx + a, c['h'], round(a * 2 * 2.5), round(H * 2.5)); render(n)
        elif what.startswith('cap'): cap(int(what[3])); lights(0, 0, 4, 2, .9); e = 17 * 1.3; camera(-e, -e, e, e, 180, 180); render(what)
        elif what == 'toys':
            for t in (A.get('toys') or ','.join(TOY)).split(','): reset(); TOY[t](); lights(0, 0, 5); camera(-66, -66, 66, 66, 384, 384); render('toy-' + t)
        elif what == 'boat': boat(); lights(0, 0, 4); e = 34 * 1.75; camera(-e, -e, e, e, 360, 360); render(what)
        elif what == 'buoy': buoy(); lights(0, 0, 4); e = 20 * 1.8; camera(-e, -e, e, e, 240, 240); render(what)
