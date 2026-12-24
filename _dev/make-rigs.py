#!/usr/bin/env python3
"""水の装置の設計図（rigs/*.json）を作る。数字はここだけ直す → python3 _dev/make-rigs.py
   同じ設計図を、ブラウザの計算（js/rig-worker.js）と、3Dの部品づくり（_dev/rig-parts.py）の両方が読む。
   壁の m：wood＝木／white＝白い金具／glass＝すき通ったコップ／hide＝絵なし（受け口の中の壁）
   s：線の進む向きに対して、水のない側（厚みを付ける側）。+1 / -1"""
import json, math, os
OUT = os.path.join(os.path.dirname(__file__), '..', 'rigs')

def hood(cx, cy, r, k):
    # 水車のおおい。口をラッパ形に広げて、勢いのついた水も受ける
    p = []
    for a, d in [(-113, 62), (-121, 50), (-130, 38), (-140, 27), (-150, 20), (-160, 17), (-170, 16), (-180, 16), (-190, 16), (-200, 16), (-207, 16)]:
        t = math.radians(a); p += [round(cx + (r + d * k) * math.cos(t), 1), round(cy + (r + d * k) * math.sin(t), 1)]
    return p

C = dict(pitch=36, hole=3.1, off=[0, 0], k=.01, kn=.04, rest=.8, calm=.85)
S = dict(C, w=640, h=440, radius=9, gravity=.055)          # 下層ページ用の大きさ
def wood(id, r, p, s, cr=16): return dict(id=id, r=r, p=p, s=s, cr=cr, m='wood')
def wheel(x, y, r, r0, n, **k): return dict(dict(x=x, y=y, r=r, r0=r0, n=n, dir=1, lean=.36, I=1.1e6 * (r / 86) ** 3, damp=.996, lim=.02, t=2.8), **k)
def vgate(x, y1, y2, lift, **k): h = y2 - y1 + 84; return dict(dict(x1=x, y1=y1, x2=x, y2=y2, r=5, lift=lift, spr=dict(x=x, y=round(y2 + 7 - h / 2), w=60, h=h)), **k)

def home_l():
    wx, wy, r = 764, 506, 138
    return dict(C, name='home-l', w=1440, h=800, radius=11, max=7600,
        walls=[
            dict(id='tank', r=5, p=[1050, 214, 1050, 92], m='guide'),
            dict(wood('tankfloor', 5, [1050, 322, 1396, 322, 1396, 86], 1, 22), m='hide'),
            dict(id='chute', r=5, p=[1050, 322, 930, 338, 846, 341], m='hide'),
            dict(id='case', r=4, p=hood(wx, wy, r, 1), m='white'),
            wood('gutter', 6, [1000, 540, 988, 690, 700, 706, 300, 722, 176, 732], -1),
            dict(id='funL', r=4, p=[22, 690, 26, 742, 52, 800], m='hide'),
            dict(id='funR', r=4, p=[166, 756, 128, 800], m='hide')],
        gates=[dict(x1=1050, y1=220, x2=1050, y2=314, r=6, lift=25, spr=dict(x=1050, y=222, w=84, h=212))],
        wheels=[dict(x=wx, y=wy, r=r, r0=82, n=12, dir=1, lean=.34, I=9e6, damp=.9965, lim=.02, t=3.4)],
        taps=[dict(x=1330, y=-26, w=40, vy=4.2, keep=[1054, 60, 1392, 322], level=2900)],
        fill=[dict(x=1064, y=120, w=320, h=194)],
        parts=dict(wood=[dict(r=5, s=1, m='wood', p=[846, 341, 930, 338, 1050, 322, 1396, 322, 1396, 86])], tap=[[1330, 20]], funnel=[[94, 744, 82]], glass=[[1050, 102, 1394, 322]]))

def home_p():
    # スマホ・タブレット用（縦長）。水は左の水車を回して、右へ流れていく
    wx, wy, r = 122, 326, 86
    return dict(C, name='home-p', w=420, h=560, radius=9, max=3600, gravity=.052,
        walls=[
            dict(id='tank', r=4, p=[222, 128, 222, 66], m='guide'),
            dict(wood('tankfloor', 4, [222, 206, 402, 206, 402, 60], 1, 18), m='hide'),
            dict(id='chute', r=4, p=[222, 206, 190, 211, 168, 212], m='hide'),
            dict(id='case', r=3.5, p=hood(wx, wy, r, .66), m='white'),
            wood('gutter', 5, [14, 398, 18, 452, 200, 464, 330, 475], 1, 14),
            dict(id='funR', r=3, p=[410, 452, 408, 500, 390, 560], m='hide'),
            dict(id='funL', r=3, p=[330, 505, 350, 560], m='hide')],
        gates=[dict(x1=222, y1=132, x2=222, y2=199, r=5, lift=19, spr=dict(x=222, y=134, w=60, h=150))],
        wheels=[wheel(wx, wy, r, 49, 10)],
        taps=[dict(x=356, y=-22, w=26, vy=2.8, keep=[226, 40, 398, 206], level=1500)],
        fill=[dict(x=234, y=88, w=156, h=112)],
        parts=dict(wood=[dict(r=4, s=1, m='wood', p=[168, 212, 190, 211, 222, 206, 402, 206, 402, 60])], tap=[[356, 14]], funnel=[[370, 512, 46]], glass=[[222, 74, 400, 206]]))

def svc():
    # AI導入サポート：1つの水そうから、3つの大きさのコップへ。赤いつまみを押すと、そのぶんだけ注ぐ
    fl = [[40, 38, 40, 126, 84, 126], [112, 126, 268, 126], [296, 126, 476, 126], [504, 126, 600, 126, 600, 38]]
    W = [dict(id=f'floor{i}', r=5, p=p, m='wood', s=1, **(dict(cr=9) if i in (0, 3) else {})) for i, p in enumerate(fl)]
    G, cups = [], []
    for i, (x, w, h) in enumerate([(98, 104, 84), (282, 140, 120), (490, 180, 160)]):
        b = 396; W.append(dict(id=f'cup{i}', r=3.5, p=[x - w / 2, b - h, x - w / 2 + 7, b, x + w / 2 - 7, b, x + w / 2, b - h], cr=11, s=1, m='glass'))
        G.append(dict(x1=x - 16, y1=126, x2=x + 16, y2=126, r=5, dx=32, dy=0, lift=0, spr=dict(x=x, y=138, w=76, h=56)))
        area = (w - 18) * (h - 16); cups.append(dict(box=[x - w / 2, b - h - 30, x + w / 2, b], level=round(area / 12.6), gate=i))
    return dict(S, name='svc', max=4200, walls=W, gates=G, cups=cups, taps=[dict(x=552, y=-22, w=26, vy=2.8, keep=[44, 0, 596, 126], level=2050)],
        fill=[dict(x=50, y=66, w=540, h=54)], wheels=[], parts=dict(tap=[[552, 8]], funnel=[], glass=[[40, 48, 600, 126]], shelf=[40, 408, 600]))

def flow():
    # 作ったもの：3段の樋を、カプセルが流れてくる
    return dict(S, name='flow', max=3000,
        walls=[wood('g1', 5, [34, 46, 40, 118, 300, 132, 548, 142], 1), wood('g2', 5, [630, 146, 618, 240, 360, 252, 104, 264], -1), wood('g3', 5, [20, 272, 34, 366, 300, 378, 560, 388], 1),
               dict(id='funR', r=3, p=[636, 380, 632, 440], m='hide'), dict(id='funL', r=3, p=[560, 410, 572, 440], m='hide')],
        gates=[], wheels=[], taps=[dict(x=84, y=-22, w=17, vy=2.6, always=True)], fill=[],
        floats=[dict(x=110 + i * 4, y=70, r=17, m=70, key=f'cap{i}', spin=1, wait=i * 210) for i in range(5)],
        parts=dict(tap=[[84, 12]], funnel=[[600, 408, 44]], glass=[]))

def lab():
    # 実験室：水が2つの水車を順に回す（作る → 数字を見て直す）
    return dict(S, name='lab', max=3000,
        walls=[wood('g0', 5, [636, 24, 628, 84, 520, 92, 470, 94], -1),
               dict(id='case1', r=3.5, p=hood(434, 196, 78, .6), m='white'),
               wood('g1', 5, [562, 122, 540, 300, 400, 306, 262, 310], -1),
               dict(id='lip', r=3.5, p=[262, 310, 246, 311], m='hide'),
               dict(id='case2', r=3.5, p=[118, 286, 104, 318, 100, 350, 106, 384], m='white'),
               dict(id='funL', r=3, p=[70, 398, 78, 440], m='hide'), dict(id='funR', r=3, p=[250, 402, 236, 440], m='hide')],
        gates=[], wheels=[wheel(434, 196, 78, 45, 10), wheel(176, 350, 60, 33, 9)],
        taps=[dict(x=588, y=-22, w=18, vy=2.8, always=True)], fill=[], parts=dict(tap=[[588, 10]], funnel=[[160, 408, 92]], glass=[]))

def salon():
    # サロン：小さなうつわに少しずつたまって、あふれたら次へ。最後は自分の水車が回る
    def cup(i, x, y, w, h): return dict(id=f'cup{i}', r=3.5, p=[x, y - 14, x + 5, y + h, x + w - 5, y + h, x + w, y + 12], cr=9, s=1, m='glass')
    return dict(S, name='salon', max=2600,
        walls=[cup(0, 44, 92, 116, 64), cup(1, 156, 176, 116, 64), cup(2, 268, 260, 116, 64), wood('g', 5, [392, 330, 440, 338], 1, 8),
               dict(id='funL', r=3, p=[420, 430, 424, 440], m='hide'), dict(id='funR', r=3, p=[620, 424, 612, 440], m='hide')],
        gates=[], wheels=[wheel(520, 340, 78, 45, 10, dir=-1)],
        taps=[dict(x=92, y=-22, w=12, vy=2.4, always=True)], fill=[], parts=dict(tap=[[92, 10]], funnel=[[520, 424, 96]], glass=[]))

def sea():
    # 海：さわると波が立つ水そう。ボートと浮き
    return dict(C, name='sea', w=640, h=440, radius=15, max=3200, gravity=.06,
        walls=[wood('tank', 6, [26, 120, 30, 404, 610, 404, 614, 120], 1, 24)],
        gates=[], wheels=[], taps=[], fill=[dict(x=48, y=210, w=544, h=186)],
        floats=[dict(x=210, y=190, r=34, m=46, key='boat', pad=1.75), dict(x=470, y=190, r=20, m=15, key='buoy', pad=1.8)],
        parts=dict(tap=[], funnel=[], glass=[[28, 130, 612, 404]]))

def merge():
    # わたしたちのこと：海の仕事とAIの仕事、2つの流れが1つになる
    return dict(S, name='merge', max=3400,
        walls=[wood('l', 5, [20, 60, 28, 110, 150, 136, 268, 158], 1), wood('r', 5, [620, 60, 612, 110, 490, 136, 372, 158], -1),
               dict(id='pinch', r=3.5, p=[268, 158, 262, 176], m='hide'),
               dict(id='spoutR', r=3.5, p=[372, 158, 350, 186, 344, 206], m='white'), dict(id='spoutL', r=3.5, p=[268, 158, 284, 186, 290, 206], m='white'),
               wood('g', 5, [168, 326, 178, 396, 400, 404, 560, 410], 1),
               dict(id='funR', r=3, p=[636, 400, 632, 440], m='hide'), dict(id='funL', r=3, p=[560, 424, 572, 440], m='hide')],
        gates=[], wheels=[wheel(374, 292, 76, 44, 10)], taps=[dict(x=70, y=-22, w=15, vy=2.6, always=True), dict(x=570, y=-22, w=15, vy=2.6, always=True)], fill=[],
        parts=dict(tap=[[70, 12], [570, 12]], funnel=[[600, 414, 42]], glass=[]))

def tank():
    # お問い合わせ：項目をうめると水がたまる。送ると水門が開く
    return dict(S, name='tank', w=360, h=440, max=3600,
        walls=[dict(id='guide', r=4, p=[40, 214, 40, 60], m='guide'), wood('t', 5, [40, 340, 318, 340, 318, 52], 1, 18)],
        gates=[vgate(40, 218, 333, 34)], wheels=[], taps=[dict(x=262, y=-22, w=26, vy=2.8, keep=[44, 0, 314, 340], level=260)], fill=[],
        parts=dict(tap=[[262, 14]], funnel=[], glass=[[40, 74, 316, 340]]))

def leak():
    # 404：管のつぎ目から水もれ。バケツで受けている
    return dict(S, name='leak', max=2200,
        walls=[dict(id='bucket', r=5, p=[236, 268, 256, 396, 404, 396, 424, 268], cr=14, s=1, m='bucket')],
        gates=[], wheels=[], taps=[dict(x=330, y=112, w=8, vy=1.6, always=True)], sinks=[dict(box=[250, 370, 410, 400], keep=[230, 200, 430, 400], level=1250)], fill=[dict(x=262, y=350, w=136, h=40)],
        parts=dict(tap=[], funnel=[], glass=[], leakpipe=[[0, 96], [330, 96], [640, 96]]))

if __name__ == '__main__':
    for f in (home_l, home_p, svc, flow, lab, salon, sea, merge, tank, leak):
        c = f(); c.setdefault('settle', {'svc': 420, 'salon': 2800}.get(c['name'], 420 if c['gates'] else 1000)); json.dump(c, open(os.path.join(OUT, c['name'] + '.json'), 'w'), ensure_ascii=False, separators=(',', ':')); print(c['name'], end=' ')
