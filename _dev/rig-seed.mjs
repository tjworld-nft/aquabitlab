// 水が落ち着いた所までの計算を先に済ませて、rigs/*.json の seed に書く： node _dev/rig-seed.mjs
// 装置の形（walls など）を変えたら、もう一度動かす
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), D = path.join(H, '..', 'rigs');
const src = fs.readFileSync(path.join(H, '..', 'js', 'rig-worker.js'), 'utf8'), mod = { exports: {} }; new Function('module', 'self', src)(mod, {}); const { Water } = mod.exports;
const r = (v, k = 1000) => Math.round(v * k) / k;
for (const f of fs.readdirSync(D).filter((x) => x.endsWith('.json') && (process.argv.length < 3 || process.argv.includes(x.slice(0, -5))))) {
  const c = JSON.parse(fs.readFileSync(path.join(D, f))); delete c.seed; const t0 = Date.now(), s = new Water(c); for (let i = 0; i < (c.settle ?? 260); i++) s.step();
  const n = s.n, b = Buffer.alloc(n * 6), cl = (v, m) => Math.max(-m, Math.min(m, Math.round(v))); let far = 0;
  for (let i = 0; i < n; i++) { b.writeInt16LE(cl(s.x[i] * 16, 32767), i * 4); b.writeInt16LE(cl(s.y[i] * 16, 32767), i * 4 + 2); b.writeInt8(cl(s.vx[i] * 12, 127), n * 4 + i * 2); b.writeInt8(cl(s.vy[i] * 12, 127), n * 4 + i * 2 + 1); if (Math.abs(s.vx[i]) > 10.5 || Math.abs(s.vy[i]) > 10.5) far++; }
  c.seed = { n, p: b.toString('base64') };
  if (s.wheels.length) c.seed.wheels = s.wheels.map((w) => ({ a: r(w.a), w: r(w.w, 1e5) })); if (s.floats.length) c.seed.floats = s.floats.map((o) => ({ x: r(o.x), y: r(o.y), a: r(o.a), vx: r(o.vx), vy: r(o.vy), va: r(o.va, 1e5) })); if (s.cups.length) c.seed.cups = s.cups.map((o) => ({ c: r(o.c), full: o.full, empty: o.empty }));
  fs.writeFileSync(path.join(D, f), JSON.stringify(c)); console.log(f, '粒', n, '計算', Date.now() - t0, 'ms', Math.round(fs.statSync(path.join(D, f)).size / 1024) + 'KB', far ? '速すぎ ' + far : '');
}
