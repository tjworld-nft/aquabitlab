#!/usr/bin/env python3
"""3Dの部品（PNG）を、サイト用の絵にまとめる： python3 _dev/rig-pack.py <PNGの場所>
   影は黒のままだと重いので、水色がかった紺を薄く付ける。すき通った板（水そうの後ろ）はここで描く。"""
import sys, os, json, glob
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
src = sys.argv[1]; H = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(H, '..', 'images', 'rig'); os.makedirs(out, exist_ok=True)
SH = (24, 74, 96); K = .40
def rd(n): return Image.open(os.path.join(src, n + '.png')).convert('RGBA')
for f in sorted(glob.glob(os.path.join(H, '..', 'rigs', '*.json'))):
    c = json.load(open(f)); n = c['name']
    if not os.path.exists(os.path.join(src, n + '-art-sh.png')): continue
    o = rd(n + '-art'); s = np.asarray(rd(n + '-art-sh')).astype(float)[..., 3] / 255; k = o.size[0] / c['w']
    base = Image.new('RGBA', o.size, (0, 0, 0, 0))
    for g in c['parts'].get('glass', []):
        b = [round(v * k) for v in g]; p = Image.new('RGBA', o.size, (0, 0, 0, 0)); d = ImageDraw.Draw(p)
        d.rounded_rectangle(b, radius=int(8 * k), fill=(150, 222, 238, 74), outline=(255, 255, 255, 190), width=max(1, int(1.6 * k)))
        hl = Image.new('L', o.size, 0); e = ImageDraw.Draw(hl); w = b[2] - b[0]; h = b[3] - b[1]
        for t, ww, a in ((.16, .07, 74), (.27, .022, 58)): e.polygon([(b[0] + w * t + h * .4, b[1]), (b[0] + w * (t + ww) + h * .4, b[1]), (b[0] + w * (t + ww) - h * .1, b[3]), (b[0] + w * t - h * .1, b[3])], fill=a)
        m = Image.new('L', o.size, 0); ImageDraw.Draw(m).rounded_rectangle(b, radius=int(8 * k), fill=255)
        w2 = Image.new('RGBA', o.size, (255, 255, 255, 0)); w2.putalpha(Image.fromarray(np.minimum(np.asarray(hl), np.asarray(m)))); base.alpha_composite(p); base.alpha_composite(w2)
    a = np.zeros(s.shape + (4,), np.uint8); a[..., :3] = SH; a[..., 3] = np.clip(s * K * 255, 0, 255)
    im = Image.new('RGBA', o.size, (0, 0, 0, 0)); im.alpha_composite(base); im.alpha_composite(Image.fromarray(a)); im.alpha_composite(o)
    im.save(os.path.join(out, n + '-art.webp'), quality=86, alpha_quality=88, method=6)
    for w in ('wheel', 'gate', 'funnel', 'tap'):
        if os.path.exists(os.path.join(src, f'{n}-{w}.png')): rd(f'{n}-{w}').save(os.path.join(out, f'{n}-{w}.webp'), quality=88, alpha_quality=92, method=6)
for w in [f'cap{i}' for i in range(5)] + ['boat', 'buoy'] + [os.path.basename(x)[:-4] for x in glob.glob(src + '/toy-*.png')]:
    if os.path.exists(os.path.join(src, w + '.png')): rd(w).save(os.path.join(out, w + '.webp'), quality=88, alpha_quality=92, method=6)
t = sum(os.path.getsize(x) for x in glob.glob(out + '/*')); print('絵の合計', t // 1024, 'KB', len(os.listdir(out)), '枚')
# 静止画（_dev/rig-still.mjs の PNG）も、同じ置き場に still/ があればまとめる
for f in sorted(glob.glob(src + '/still/*.png') + glob.glob(os.path.dirname(src.rstrip('/')) + '/still/*.png')):
    Image.open(f).convert('RGBA').save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'images', 'rig', os.path.basename(f)[:-4] + '.webp'), quality=80, alpha_quality=80, method=6)
