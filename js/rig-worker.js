/* AquaBit LAB — 水の装置（計算と描画。画面とは別のスレッドで動く）
   ・水：粒どうしの押し合い（二重密度緩和）を毎秒120回ほど解く。ライブラリなし
   ・水車：羽根に当たった水の力（トルク）だけで回る。決められた速さで回しているのではない
   ・描画：WebGL2。粒を濃さの地図にしてから、屈折・影・光を足す
   ページ側（rig.js）から設計図（JSON）と絵を受け取る。 */
'use strict';

/* ------------------------------------------------------------------ 水 */
class Water {
  constructor(cfg) {
    this.cfg = cfg;
    this.W = cfg.w; this.HH = cfg.h;
    const R = this.R = cfg.radius || 13;         // 粒が影響し合う距離
    this.max = cfg.max || 4000;
    const m = this.max;
    this.n = 0;
    this.x = new Float32Array(m); this.y = new Float32Array(m);
    this.ox = new Float32Array(m); this.oy = new Float32Array(m);
    this.vx = new Float32Array(m); this.vy = new Float32Array(m);
    this.f = new Float32Array(m);                 // しぶき（白さ）
    this.rho = new Float32Array(m); this.rhoN = new Float32Array(m);
    this.tmp = new Float32Array(m);
    this.ax = new Float32Array(m); this.ay = new Float32Array(m); this.aw = new Float32Array(m);
    this.cell = new Int32Array(m); this.order = new Int32Array(m);
    this.pad = 60;
    this.gx = Math.ceil((this.W + this.pad * 2) / R) + 1;
    this.gy = Math.ceil((this.HH + this.pad * 2) / R) + 1;
    this.start = new Int32Array(this.gx * this.gy + 1);
    this.pairMax = m * 24;
    this.pi = new Int32Array(this.pairMax); this.pj = new Int32Array(this.pairMax);
    this.pq = new Float32Array(this.pairMax); this.pnx = new Float32Array(this.pairMax); this.pny = new Float32Array(this.pairMax);
    this.g = cfg.gravity || 0.085;
    this.rest = cfg.rest || 1.9;
    this.k = (cfg.k || 0.028) * R; this.kn = (cfg.kn || 0.05) * R;
    this.visc = cfg.visc == null ? 0.05 : cfg.visc;
    this.calm = cfg.calm == null ? 0.35 : cfg.calm; // まわりと速さをならす強さ（たまった水を静かにする）
    this.pr = cfg.pr || 2.2;                      // 粒の半径（壁との間）
    this.buildSdf(cfg.walls);
    this.gates = (cfg.gates || []).map(g => Object.assign({ open: 0, to: 0 }, g));
    this.taps = cfg.taps || [];
    this.wheels = (cfg.wheels || []).map(w => {
      const o = Object.assign({ a: w.a0 || 0, w: 0, tq: 0, segs: [] }, w);
      for (let i = 0; i < w.n; i++) {
        const t = (i / w.n) * Math.PI * 2, d = (w.dir || 1) * (w.lean == null ? 0.3 : w.lean);
        const rm = w.r0 + (w.r - w.r0) * 0.56;
        const p0 = [Math.cos(t) * w.r0, Math.sin(t) * w.r0], p1 = [Math.cos(t) * rm, Math.sin(t) * rm];
        const p2 = [Math.cos(t + d) * w.r, Math.sin(t + d) * w.r];
        o.segs.push([p0[0], p0[1], p1[0], p1[1]], [p1[0], p1[1], p2[0], p2[1]]);
      }
      return o;
    });
    this.floats = (cfg.floats || []).map(b => Object.assign({ vx: 0, vy: 0, a: 0, va: 0, x0: b.x, y0: b.y }, b));
    this.pointer = null;
    this.cups = (cfg.cups || []).map(c => Object.assign({ c: 0, full: false, empty: false }, c));
    this.sinks = cfg.sinks || [];
    this.t = 0;
    if (cfg.seed) this.plant(cfg.seed); else for (const f of cfg.fill || []) this.fill(f);
  }
  // 落ち着くまでの計算は、先に済ませてある（_dev/rig-seed.mjs が rigs/*.json の seed に書く）。すぐ動きだせる
  plant(S) {
    const B = atob(S.p), b = new Uint8Array(B.length); for (let i = 0; i < B.length; i++) b[i] = B.charCodeAt(i);
    const n = this.n = Math.min(S.n, this.max), q = new Int16Array(b.buffer, 0, S.n * 2), v = new Int8Array(b.buffer, S.n * 4);
    for (let i = 0; i < n; i++) { this.x[i] = this.ox[i] = q[i * 2] / 16; this.y[i] = this.oy[i] = q[i * 2 + 1] / 16; this.vx[i] = v[i * 2] / 12; this.vy[i] = v[i * 2 + 1] / 12; this.f[i] = 0; }
    ['wheels', 'floats', 'cups'].forEach((k) => (S[k] || []).forEach((o, i) => Object.assign(this[k][i], o)));
  }
  buildSdf(walls) {
    // 壁までの距離の地図（2pxきざみ）。壁＝太さのある線
    const s = this.ss = 2, p = this.pad;
    const nx = this.sx = Math.ceil((this.W + p * 2) / s) + 2, ny = this.sy = Math.ceil((this.HH + p * 2) / s) + 2;
    const D = this.sdf = new Float32Array(nx * ny).fill(40);
    for (const w of walls) {
      // cr・s：見た目より厚い壁。外側（s の向き）へ厚くして、水がすり抜けないようにする
      const r = w.cr || w.r || 4, pts = w.p, off = w.cr ? (w.cr - w.r) * (w.s || 1) : 0;
      for (let k = 0; k + 3 < pts.length; k += 2) {
        let ax = pts[k], ay = pts[k + 1], bx = pts[k + 2], by = pts[k + 3];
        if (off) { const L0 = Math.hypot(bx - ax, by - ay) || 1, ex = -(by - ay) / L0 * off, ey = (bx - ax) / L0 * off; ax += ex; bx += ex; ay += ey; by += ey; }
        const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1e-6, m = r + 40;
        const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - m + p) / s)), x1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + m + p) / s));
        const y0 = Math.max(0, Math.floor((Math.min(ay, by) - m + p) / s)), y1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) + m + p) / s));
        for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
          const px = i * s - p - ax, py = j * s - p - ay;
          let t = (px * dx + py * dy) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = px - dx * t, ey = py - dy * t, d = Math.sqrt(ex * ex + ey * ey) - r, q = j * nx + i;
          if (d < D[q]) D[q] = d;
        }
      }
    }
  }
  fill(f) {
    const d = f.d || this.R * 0.47, h = d * 0.866;
    let row = 0;
    for (let y = f.y + f.h; y > f.y; y -= h, row++) for (let x = f.x + (row & 1 ? d / 2 : 0); x < f.x + f.w; x += d) this.add(x, y, 0, 0);
  }
  add(x, y, vx, vy) {
    if (this.n >= this.max) return false;
    const i = this.n++;
    this.x[i] = this.ox[i] = x; this.y[i] = this.oy[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.f[i] = 0;
    return true;
  }
  sortParticles() {
    const { n, gx, gy, R, pad, x, y, cell, order, start } = this;
    start.fill(0);
    const inv = 1 / R;
    for (let i = 0; i < n; i++) {
      let cx = ((x[i] + pad) * inv) | 0, cy = ((y[i] + pad) * inv) | 0;
      cx = cx < 0 ? 0 : cx >= gx ? gx - 1 : cx; cy = cy < 0 ? 0 : cy >= gy ? gy - 1 : cy;
      const c = cy * gx + cx; cell[i] = c; start[c + 1]++;
    }
    for (let c = 0, m = gx * gy; c < m; c++) start[c + 1] += start[c];
    const at = this._at || (this._at = new Int32Array(gx * gy)); at.set(start.subarray(0, gx * gy));
    for (let i = 0; i < n; i++) order[at[cell[i]]++] = i;
    for (const key of ['x', 'y', 'ox', 'oy', 'vx', 'vy', 'f']) {
      const a = this[key], b = this.tmp; for (let i = 0; i < n; i++) b[i] = a[order[i]];
      this.tmp = a; this[key] = b;
    }
  }
  findPairs() {
    const { n, gx, gy, R, pad, x, y, start, pi, pj, pq, pnx, pny, rho, rhoN, pairMax } = this;
    const R2 = R * R, inv = 1 / R;
    let m = 0;
    rho.fill(0, 0, n); rhoN.fill(0, 0, n);
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i];
      let cx = ((xi + pad) * inv) | 0, cy = ((yi + pad) * inv) | 0;
      cx = cx < 0 ? 0 : cx >= gx ? gx - 1 : cx; cy = cy < 0 ? 0 : cy >= gy ? gy - 1 : cy;
      const c = cy * gx + cx;
      // 同じマスの後ろ側と、右・下の行だけ見る（1組を1回だけ数える）
      let e = cx + 1 < gx ? start[c + 2] : start[c + 1];
      for (let pass = 0; pass < 2; pass++) {
        let j, end;
        if (pass === 0) { j = i + 1; end = e; }
        else { if (cy + 1 >= gy) break; const b = c + gx; j = start[cx > 0 ? b - 1 : b]; end = start[(cx + 1 < gx ? b + 1 : b) + 1]; }
        for (; j < end; j++) {
          const dx = x[j] - xi; if (dx > R || dx < -R) continue;
          const dy = y[j] - yi, r2 = dx * dx + dy * dy;
          if (r2 >= R2 || m >= pairMax) continue;
          const r = Math.sqrt(r2) + 1e-6, q = 1 - r * inv, q2 = q * q;
          rho[i] += q2; rho[j] += q2; rhoN[i] += q2 * q; rhoN[j] += q2 * q;
          pi[m] = i; pj[m] = j; pq[m] = q; pnx[m] = dx / r; pny[m] = dy / r; m++;
        }
      }
    }
    this.np = m;
  }
  step() {
    this.t++;
    this.tap(); this.drain(); if (this.cups.length && this.t % 8 === 0) this.watch();
    const { g, max } = this;
    let { n } = this;
    // 1. 速さ → 位置
    for (let i = 0; i < n; i++) {
      this.vy[i] += g;
      const v2 = this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i];
      if (v2 > 64) { const s = 8 / Math.sqrt(v2); this.vx[i] *= s; this.vy[i] *= s; }
    }
    if (this.pointer) this.poke();
    for (let i = 0; i < n; i++) {
      this.ox[i] = this.x[i]; this.oy[i] = this.y[i];
      this.x[i] += this.vx[i]; this.y[i] += this.vy[i];
    }
    // 2. 押し合い
    this.sortParticles(); this.findPairs();
    const { pi, pj, pq, pnx, pny, rho, rhoN, x, y, ox, oy, vx, vy, f, k, kn, rest, visc } = this, np = this.np;
    for (let m = 0; m < np; m++) {
      const i = pi[m], j = pj[m], q = pq[m];
      const P = k * (rho[i] + rho[j] - 2 * rest), N = kn * (rhoN[i] + rhoN[j]);
      let d = (P + N * q) * q * 0.5;
      const lim = 2.2; if (d > lim) d = lim; else if (d < -0.35) d = -0.35;
      // ねばり（近い粒どうしの速さをそろえる）
      const ux = vx[i] - vx[j], uy = vy[i] - vy[j], un = ux * pnx[m] + uy * pny[m];
      const s = visc * q * (un > 0 ? un : un * 0.25);
      const D = d + s, ax = pnx[m] * D, ay = pny[m] * D;
      x[i] -= ax; y[i] -= ay; x[j] += ax; y[j] += ay;
    }
    const cap = this.R * 0.62, cap2 = cap * cap;
    for (let i = 0; i < this.n; i++) { const dx = x[i] - ox[i], dy = y[i] - oy[i], d2 = dx * dx + dy * dy; if (d2 > cap2) { const s = cap / Math.sqrt(d2); x[i] = ox[i] + dx * s; y[i] = oy[i] + dy * s; } }
    // 3. 動く部品・壁
    for (const G of this.gates) { G.open += (G.to - G.open) * 0.06; }
    this.collideWheels(); this.collideGates(); this.collideFloats(); this.collideWalls();
    // 4. 位置の差から、速さを取り直す
    n = this.n;
    for (let i = 0; i < n; i++) {
      vx[i] = x[i] - ox[i]; vy[i] = y[i] - oy[i];
      const sp = Math.abs(vx[i]) + Math.abs(vy[i]);
      const lone = rho[i] < 1.0 ? 1 : 0;
      const goal = sp > 2.6 ? Math.min(1, (sp - 2.6) * 0.22 + lone * 0.25) : 0;
      f[i] += (goal - f[i]) * (goal > f[i] ? 0.16 : 0.012);
    }
    // 5. まわりの粒と、速さをならす（流れは残して、細かなふるえだけ消す）
    if (this.calm) {
      const { ax, ay, aw, calm } = this;
      ax.fill(0, 0, n); ay.fill(0, 0, n); aw.fill(0, 0, n);
      for (let m = 0; m < np; m++) {
        const i = pi[m], j = pj[m], q = pq[m], dx = (vx[j] - vx[i]) * q, dy = (vy[j] - vy[i]) * q;
        ax[i] += dx; ay[i] += dy; aw[i] += q; ax[j] -= dx; ay[j] -= dy; aw[j] += q;
      }
      for (let i = 0; i < n; i++) if (aw[i] > 0.4) { const c = calm / aw[i]; vx[i] += ax[i] * c; vy[i] += ay[i] * c; }
    }
  }
  collideWalls() {
    const { n, x, y, sdf, sx, sy, ss, pad, pr } = this;
    for (let i = 0; i < n; i++) {
      for (let it = 0; it < 2; it++) {
        const u = (x[i] + pad) / ss, v = (y[i] + pad) / ss;
        const a = u | 0, b = v | 0; if (a < 1 || b < 1 || a >= sx - 2 || b >= sy - 2) break;
        const fu = u - a, fv = v - b, q = b * sx + a;
        const d00 = sdf[q], d10 = sdf[q + 1], d01 = sdf[q + sx], d11 = sdf[q + sx + 1];
        const d = (d00 * (1 - fu) + d10 * fu) * (1 - fv) + (d01 * (1 - fu) + d11 * fu) * fv - pr;
        if (d >= 0) break;
        let nx = (d10 - d00) * (1 - fv) + (d11 - d01) * fv, ny = (d01 - d00) * (1 - fu) + (d11 - d10) * fu;
        const L = Math.sqrt(nx * nx + ny * ny); if (L < 1e-4) { y[i] -= 1; break; }
        x[i] -= (nx / L) * d; y[i] -= (ny / L) * d;
      }
    }
  }
  segPush(i, ax, ay, bx, by, r) {
    const { x, y } = this, dx = bx - ax, dy = by - ay, px = x[i] - ax, py = y[i] - ay;
    let t = (px * dx + py * dy) / (dx * dx + dy * dy); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - dx * t, ey = py - dy * t, d2 = ex * ex + ey * ey;
    if (d2 >= r * r || d2 < 1e-8) return;
    const d = Math.sqrt(d2), s = (r - d) / d; x[i] += ex * s; y[i] += ey * s;
  }
  collideGates() {
    for (const G of this.gates) {
      const lx = G.open * (G.dx || 0), ly = G.open * (G.dx ? G.dy || 0 : G.dy || -G.lift), ax = G.x1 + lx, ay = G.y1 + ly, bx = G.x2 + lx, by = G.y2 + ly, r = (G.r || 5) + this.pr;
      const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r, y0 = Math.min(ay, by) - r, y1 = Math.max(ay, by) + r;
      for (let i = 0; i < this.n; i++) if (this.x[i] > x0 && this.x[i] < x1 && this.y[i] > y0 && this.y[i] < y1) this.segPush(i, ax, ay, bx, by, r);
    }
  }
  collideWheels() {
    const { x, y, pr } = this;
    for (const W of this.wheels) {
      const R = W.r + 14, R2 = R * R, r = (W.t || 3.6) + pr, r2 = r * r, c = Math.cos(W.a), s = Math.sin(W.a);
      const hub = W.r0 - 2 + pr, nseg = W.segs.length, stepA = (Math.PI * 2) / W.n;
      let tq = 0;
      for (let i = 0; i < this.n; i++) {
        const dx = x[i] - W.x, dy = y[i] - W.y, d2 = dx * dx + dy * dy; if (d2 > R2) continue;
        // 水車といっしょに回る座標へ
        let lx = dx * c + dy * s, ly = -dx * s + dy * c; const bx = lx, by = ly;
        if (d2 < hub * hub) { const d = Math.sqrt(d2) || 1; lx *= hub / d; ly *= hub / d; }
        const k0 = Math.floor(Math.atan2(ly, lx) / stepA);
        for (let q = -2; q <= 2; q++) {
          const b = ((k0 + q) % W.n + W.n) % W.n;
          for (let e = 0; e < 2; e++) {
            const S = W.segs[b * 2 + e]; if (!S) continue;
            const ex = S[2] - S[0], ey = S[3] - S[1], px = lx - S[0], py = ly - S[1];
            let t = (px * ex + py * ey) / (ex * ex + ey * ey); t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ux = px - ex * t, uy = py - ey * t, u2 = ux * ux + uy * uy;
            if (u2 < r2 && u2 > 1e-8) { const u = Math.sqrt(u2), z = (r - u) / u; lx += ux * z; ly += uy * z; }
          }
        }
        const mx = lx - bx, my = ly - by;
        if (mx !== 0 || my !== 0) {
          x[i] += mx * c - my * s; y[i] += mx * s + my * c;
          tq -= lx * my - ly * mx;                // 押し返した分だけ、水車が押される
        }
      }
      W.tq += (tq - W.tq) * 0.25;
      W.w += (W.tq * (W.gain || 1)) / W.I; W.w *= W.damp || 0.996; W.w -= Math.sign(W.w) * Math.min(Math.abs(W.w), W.fric || 0.000006);
      const lim = W.lim || 0.03; if (W.w > lim) W.w = lim; else if (W.w < -lim) W.w = -lim;
      W.a += W.w;
    }
  }
  collideFloats() {
    const { x, y, pr } = this;
    for (const B of this.floats) {
      if (B.wait > 0) { B.wait--; B.hide = true; B.x = B.x0; B.y = B.y0; B.vx = B.vy = 0; continue; } B.hide = false;
      const r = B.r + pr, r2 = r * r, near = (B.r + this.R * 1.4) ** 2;
      let fx = 0, fy = 0, wet = 0, ux = 0, uy = 0;
      B.vy += this.g * 0.8;
      for (let i = 0; i < this.n; i++) {
        const dx = x[i] - B.x, dy = y[i] - B.y, d2 = dx * dx + dy * dy;
        if (d2 > near) continue;
        wet++; ux += this.vx[i]; uy += this.vy[i];
        if (d2 < r2 && d2 > 1e-6) { const d = Math.sqrt(d2), z = (r - d) / d; x[i] += dx * z * 0.7; y[i] += dy * z * 0.7; fx -= dx * z; fy -= dy * z; }
      }
      const m = B.m || 60;
      B.vx += fx / m; B.vy += fy / m;
      if (wet) { B.vx += (ux / wet - B.vx) * 0.02; B.vy += (uy / wet - B.vy) * 0.03; }
      B.vx *= 0.995; B.vy *= 0.99; B.x += B.vx; B.y += B.vy;
      // 壁
      const u = (B.x + this.pad) / this.ss | 0, v = (B.y + this.pad) / this.ss | 0;
      if (u > 1 && v > 1 && u < this.sx - 2 && v < this.sy - 2) {
        const q = v * this.sx + u, d = this.sdf[q] - B.r;
        if (d < 0) { let nx = this.sdf[q + 1] - this.sdf[q - 1], ny = this.sdf[q + this.sx] - this.sdf[q - this.sx]; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
          B.x -= nx * d; B.y -= ny * d; const vn = B.vx * nx + B.vy * ny; if (vn < 0) { B.vx -= nx * vn * 1.4; B.vy -= ny * vn * 1.4; } }
      }
      B.va += (B.vx / B.r - B.va) * 0.02; B.a += B.va;
      if (B.y > this.HH + 60 || B.x < -80 || B.x > this.W + 80) { B.x = B.x0; B.y = B.y0; B.vx = B.vy = 0; B.wait = 60 + Math.random() * 200; }
    }
  }
  tap() {
    // 蛇口：水そうの水が減ったぶんだけ、太く出す（水位を保つ）
    for (const T of this.taps) {
      if (T.on === false) { T.now = 0; continue; }
      const d = this.R * 0.42, vy = T.vy || 2.2, max = Math.max(1, Math.floor(T.w / d));
      let want = max; if (T.keep) { const lack = (T.level - this.count(T.keep)) / (T.level * (T.soft || 0.05)); want = lack <= 0 ? 0 : max * Math.min(1, lack); }
      T.now = T.now == null ? 0 : T.now + (want - T.now) * 0.03;
      const m = T.now < 0.6 ? 0 : Math.max(2, Math.round(T.now));
      T.acc = (T.acc || 0) + vy;
      while (T.acc >= d) { T.acc -= d; T.row = !T.row; for (let i = 0; i < m; i++) { const o = (i - (m - 1) / 2) * d + (T.row ? d * 0.25 : -d * 0.25); this.add(T.x + o, T.y + T.acc, 0, vy); } }
    }
  }
  watch() {
    // コップ：いっぱいになったら水門をしめる。もう一度あけると、からにしてからそそぐ
    for (const C of this.cups) {
      const c = C.c = this.count(C.box);
      if (C.empty) { if (c < 6) C.empty = false; }
      else if (C.gate != null && c >= C.level && this.gates[C.gate].to > 0) { this.gates[C.gate].to = 0; C.full = true; }
    }
  }
  count(b) {
    let c = 0; for (let i = 0; i < this.n; i++) if (this.x[i] > b[0] && this.x[i] < b[2] && this.y[i] > b[1] && this.y[i] < b[3]) c++;
    return c;
  }
  drain() {
    const kill = i => { const j = --this.n; for (const k of ['x', 'y', 'ox', 'oy', 'vx', 'vy', 'f']) this[k][i] = this[k][j]; };
    for (const Q of this.sinks) if (this.t % 4 === 0 && this.count(Q.keep) > Q.level) { const b = Q.box; for (let i = this.n - 1; i >= 0; i--) if (this.y[i] > b[1] && this.y[i] < b[3] && this.x[i] > b[0] && this.x[i] < b[2]) { kill(i); break; } }
    for (const C of this.cups) if (C.empty) { const b = C.box; for (let i = this.n - 1, m = 0; i >= 0 && m < 5; i--) if (this.x[i] > b[0] && this.x[i] < b[2] && this.y[i] > b[3] - 26 && this.y[i] < b[3] + 8) { kill(i); m++; } }
    for (let i = this.n - 1; i >= 0; i--) if (this.y[i] > this.HH + 44 || this.x[i] < -50 || this.x[i] > this.W + 50 || this.y[i] < -56 || this.x[i] !== this.x[i]) {
      const j = --this.n; for (const k of ['x', 'y', 'ox', 'oy', 'vx', 'vy', 'f']) this[k][i] = this[k][j];
    }
  }
  poke() {
    const P = this.pointer, r = 54, r2 = r * r;
    for (let i = 0; i < this.n; i++) { const dx = this.x[i] - P.x, dy = this.y[i] - P.y, d2 = dx * dx + dy * dy; if (d2 < r2) { const q = 1 - d2 / r2; this.vx[i] += P.vx * q * 0.1 + dx * 0.004 * q; this.vy[i] += P.vy * q * 0.1 + dy * 0.004 * q; } }
    P.vx *= 0.8; P.vy *= 0.8; if (++P.age > 24) this.pointer = null;
  }
}

/* ------------------------------------------------------------------ 描画 */
const VS_FIELD = `#version 300 es
in vec2 p; in float f; in vec2 v; uniform vec2 S; uniform float R, Z; out float vf; out vec2 vv;
void main(){ vf=f; vv=v; gl_Position=vec4(p/S*2.-1.,0,1); gl_Position.y*=-1.; gl_PointSize=R*Z; }`;
const FS_FIELD = `#version 300 es
precision highp float; in float vf; in vec2 vv; out vec4 o; uniform float G;
void main(){ vec2 d=gl_PointCoord*2.-1.; float r=dot(d,d); if(r>1.)discard; float w=(1.-r); w*=w*G; o=vec4(w,w*vf,w*vv.x,w*vv.y); }`;
const VS_QUAD = `#version 300 es
in vec2 q; out vec2 uv; void main(){ uv=q*.5+.5; uv.y=1.-uv.y; gl_Position=vec4(q,0,1); }`;
// 水と影：板の穴は式で描く（CSS の下地とぴったり同じ場所に出る）
const FS_WATER = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D F, A; uniform vec2 S, T; uniform float pitch, hole, art, time, netS; uniform vec2 off; uniform vec3 board, deep, lite;
vec4 fld(vec2 p){ return texture(F, vec2(p.x/S.x, 1.-p.y/S.y)); }
float hgt(vec2 p){ float d=fld(p).r; return smoothstep(.36,1.9,d); }
vec3 peg(vec2 p){ vec2 c=mod(p-off,pitch)-pitch*.5; float r=length(c); float aa=S.x/T.x;
  vec3 col=board; float h=1.-smoothstep(hole-aa,hole+aa,r);
  vec2 l=c-vec2(-.9,-1.3); float inner=1.-smoothstep(hole*.55,hole*1.15,length(l));
  col=mix(col, mix(vec3(.62,.73,.78),vec3(.80,.88,.91),inner), h); return col; }
void main(){
  vec2 p=uv*S; vec4 f=fld(p); float d=f.r;
  float px=S.x/T.x;
  float a=smoothstep(.40,.40+.055*max(1.,px*1.6),d);
  // 板に落ちる影
  float sh=0.; for(int i=0;i<6;i++){ float t=float(i)/5.; sh+=smoothstep(.2,1.1,fld(p-vec2(5.+7.*t,9.+13.*t)+vec2(sin(float(i)*2.4),cos(float(i)*2.4))*3.).r); }
  sh=sh/6.*.20;
  if(a<.004){ o=vec4(vec3(.02,.20,.28)*sh,sh); return; }
  float e=2.2; vec2 g=vec2(hgt(p+vec2(e,0))-hgt(p-vec2(e,0)), hgt(p+vec2(0,e))-hgt(p-vec2(0,e)));
  float H=hgt(p); vec3 N=normalize(vec3(-g*1.55,.62));
  vec2 vel=f.ba/max(d,.001); float foam=clamp(f.g/max(d,.001),0.,1.);
  // 水の中にゆれる、光の網
  vec2 n1=p*netS+vec2(time*.16,time*.05); n1+=.85*sin(n1.yx*1.35+vec2(time*.62,-time*.5)); n1+=.42*sin(n1.yx*2.6+vec2(-time*.8,time*.66)+1.7);
  vec2 rg=1.-abs(sin(n1)); float net=pow(rg.x,7.)+pow(rg.y,7.)+pow(rg.x*rg.y,2.)*.8;
  vec2 q=p-N.xy*17.*(.35+.65*H)+(rg-.5)*2.4*H;
  vec3 bg=peg(q); vec4 ar=texture(A,vec2(q.x/S.x,1.-q.y/S.y)); if(art>.5) bg=bg*(1.-ar.a)+ar.rgb;
  float th=smoothstep(.35,2.9,d);
  vec3 tint=mix(lite,deep,th*.86);
  vec3 col=bg*mix(vec3(1.),tint,.72+.2*th);
  col=mix(col,tint,.26+.16*th);
  // ふちの濃い線と、光
  float rim=1.-smoothstep(.40,.95,d); col=mix(col,deep*.86,rim*.34);
  vec3 L=normalize(vec3(-.42,-.72,.62)); float df=max(dot(N,L),0.);
  float sp=pow(max(dot(reflect(-L,N),vec3(0,0,1)),0.),26.);
  float up=smoothstep(.22,.75,-N.y)*smoothstep(.40,.72,d);
  col+=vec3(1.)*(sp*.62+up*.30)+df*.05;
  col+=vec3(.62,.95,1.)*net*.15*th*(1.-foam);
  col=mix(col,vec3(.97,1.,1.),smoothstep(.12,.85,foam)*(.66-.22*th));
  o=vec4(col*a+vec3(.02,.20,.28)*sh*(1.-a), a+sh*(1.-a));
}`;
// 動く部品（水車・水門・浮き）
const VS_SPR = `#version 300 es
in vec2 q; uniform vec2 S, C, E; uniform float ANG; out vec2 uv; void main(){ uv=q*.5+.5; vec2 l=q*E; float c=cos(ANG),s=sin(ANG); vec2 w=C+vec2(l.x*c-l.y*s,l.x*s+l.y*c); gl_Position=vec4(w/S*2.-1.,0,1); gl_Position.y*=-1.; }`;
const FS_SPR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A; uniform float sh, bias; uniform vec4 crop;
void main(){ vec2 u=mix(crop.xy,crop.zw,uv); if(sh>.5){ float a=0.; for(int i=0;i<5;i++){ float t=float(i)*1.2566; a+=texture(A,u+vec2(cos(t),sin(t))*.012,bias).a; } a=a/5.*.24; o=vec4(vec3(.02,.20,.28)*a,a); return; } vec4 c=texture(A,u); o=c; }`;

class Painter {
  constructor(canvas, cfg) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'low-power', preserveDrawingBuffer: !!cfg.keep });
    if (!gl) throw new Error('no webgl2');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float buffer');
    this.cv = canvas; this.cfg = cfg;
    this.pF = this.prog(VS_FIELD, FS_FIELD); this.pW = this.prog(VS_QUAD, FS_WATER); this.pS = this.prog(VS_SPR, FS_SPR);
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.vb = gl.createBuffer(); this.tex = {}; this.fb = gl.createFramebuffer(); this.ft = gl.createTexture(); this.bb = gl.createFramebuffer(); this.bt = gl.createTexture();
    this.blank = this.texture(null);
  }
  prog(v, f) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a] = gl.getUniformLocation(p, a); }
    return { p, u, a: n => gl.getAttribLocation(p, n) };
  }
  texture(img) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (img) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return t;
  }
  resize(w, h) {
    const gl = this.gl; this.cv.width = w; this.cv.height = h;
    const fs = this.fs = Math.min(1, 900 / w, 0.62), fw = this.fw = Math.max(2, Math.round(w * fs)), fh = this.fh = Math.max(2, Math.round(h * fs));
    gl.bindTexture(gl.TEXTURE_2D, this.ft); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, fw, fh, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.ft, 0);
    const bs = Math.min(1, 1600 / w); this.bw = Math.round(w * bs); this.bh = Math.round(h * bs);
    gl.bindTexture(gl.TEXTURE_2D, this.bt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.bw, this.bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.bt, 0);
  }
  attr(pr, name, size, stride, offset) { const gl = this.gl, l = pr.a(name); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, offset); }
  sprite(key, x, y, ex, ey, a, shadow, crop) {
    const gl = this.gl, P = this.pS, t = this.tex[key]; if (!t) return;
    gl.useProgram(P.p); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); this.attr(P, 'q', 2, 0, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(P.u.A, 0);
    gl.uniform2f(P.u.S, this.cfg.w, this.cfg.h); gl.uniform2f(P.u.C, x + (shadow ? 9 : 0), y + (shadow ? 15 : 0)); gl.uniform2f(P.u.E, ex, ey);
    gl.uniform1f(P.u.sh, shadow ? 1 : 0); gl.uniform1f(P.u.bias, shadow ? 2.5 : -0.4);
    const c = crop || [0, 0, 1, 1]; gl.uniform4f(P.u.crop, c[0], c[1], c[2], c[3]);
    gl.uniform1f(P.u.ANG, a);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  parts(sim, back) {
    const gl = this.gl, c = this.cfg;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (back) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.bb); gl.viewport(0, 0, this.bw, this.bh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.sprite('art', c.w / 2, c.h / 2, c.w / 2, c.h / 2, 0, false); }
    for (let pass = 0; pass < 2; pass++) {
      for (const W of sim.wheels) { const e = W.r * (W.pad || 1.16); this.sprite('wheel', W.x, W.y, e, e, W.a - (W.a0 || 0), pass === 0); }
      for (const G of sim.gates) { const s = G.spr; if (!s) continue; const lx = G.open * (G.dx || 0), ly = G.open * (G.dx ? G.dy || 0 : G.dy || -G.lift); this.sprite('gate', s.x + lx, s.y + ly, s.w / 2, s.h / 2, 0, pass === 0); }
    }
  }
  draw(sim, time) {
    const gl = this.gl, c = this.cfg, n = sim.n;
    // 1. 粒 → 濃さの地図
    if (!this.buf || this.buf.length < sim.max * 5) this.buf = new Float32Array(sim.max * 5);
    const b = this.buf; for (let i = 0, k = 0; i < n; i++) { b[k++] = sim.x[i]; b[k++] = sim.y[i]; b[k++] = sim.f[i]; b[k++] = sim.vx[i]; b[k++] = sim.vy[i]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, this.fw, this.fh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const F = this.pF; gl.useProgram(F.p); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, b.subarray(0, n * 5), gl.DYNAMIC_DRAW);
    this.attr(F, 'p', 2, 20, 0); this.attr(F, 'f', 1, 20, 8); this.attr(F, 'v', 2, 20, 12);
    gl.uniform2f(F.u.S, c.w, c.h); const bl = c.blob || 2.1; gl.uniform1f(F.u.R, sim.R * bl); gl.uniform1f(F.u.G, 3.06 / (bl * bl)); gl.uniform1f(F.u.Z, this.fw / c.w);
    if (n) gl.drawArrays(gl.POINTS, 0, n);
    for (const nm of ['p', 'f', 'v']) { const l = F.a(nm); if (l >= 0) gl.disableVertexAttribArray(l); }
    // 2. 画面へ
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.parts(sim, true);                       // 水ごしに見える絵（屈折させる）
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    this.parts(sim, false);
    const P = this.pW; gl.useProgram(P.p); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); this.attr(P, 'q', 2, 0, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.ft); gl.uniform1i(P.u.F, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bt); gl.uniform1i(P.u.A, 1); gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(P.u.S, c.w, c.h); gl.uniform2f(P.u.T, this.cv.width, this.cv.height); gl.uniform1f(P.u.time, time); gl.uniform1f(P.u.netS, c.net || 0.042 * 11 / sim.R);
    gl.uniform1f(P.u.pitch, c.pitch || 36); gl.uniform1f(P.u.hole, c.hole || 3.1); gl.uniform2f(P.u.off, (c.off || [0, 0])[0], (c.off || [0, 0])[1]); gl.uniform1f(P.u.art, 1);
    gl.uniform3f(P.u.board, 0.957, 0.98, 0.984); gl.uniform3f(P.u.deep, 0.0, 0.60, 0.79); gl.uniform3f(P.u.lite, 0.55, 0.93, 0.97);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    for (const W of sim.wheels) if (this.tex.wheelFront) { const e = W.r * (W.pad || 1.16); this.sprite('wheelFront', W.x, W.y, e, e, W.a - (W.a0 || 0), false); }
    for (const B of sim.floats) { if (B.hide) continue; const e = B.r * (B.pad || 1.3); this.sprite(B.key || 'float', B.x, B.y + (B.dy || 0), e, e, B.spin ? B.a : B.a * 0.12 + B.vx * 0.05, false); }
    if (this.tex.front) this.sprite('front', c.w / 2, c.h / 2, c.w / 2, c.h / 2, 0, false);
  }
}

/* ------------------------------------------------------------------ 進行 */
let sim, painter, on = false, last = 0, acc = 0, time = 0, sent = 0, slow = 0, hz = 120, frames = 0;
const raf = self.requestAnimationFrame ? cb => self.requestAnimationFrame(cb) : cb => setTimeout(() => cb(performance.now()), 16);
function loop(now) {
  if (!on) return;
  raf(loop);
  let dt = Math.min(50, now - last); last = now; acc += dt;
  const st = 1000 / hz; let k = 0; const t0 = performance.now();
  while (acc >= st && k < 6) { sim.step(); acc -= st; k++; }
  if (k === 6) acc = 0;
  time += dt / 1000; painter.draw(sim, time);
  const cost = performance.now() - t0; frames++;
  // 重い端末では、細かさを落とす（とまらないことを優先）
  if (frames > 40) { slow += cost > 13 ? 1 : -0.5; if (slow < 0) slow = 0; if (slow > 45 && hz > 80) { hz = 80; slow = 0; self.postMessage({ type: 'slow' }); } else if (slow > 150 && cost > 26) { on = false; self.postMessage({ type: 'fail', why: 'slow' }); return; } }
  if (now - sent > 33) { sent = now; self.postMessage({ type: 'state', n: sim.n, cost, wheels: sim.wheels.map(w => [w.a, w.w * hz]), gates: sim.gates.map(g => g.open), to: sim.gates.map(g => g.to), cups: sim.cups.map(c => c.c / c.level), floats: sim.floats.map(b => [b.x, b.y, b.a]) }); }
}
function start() { if (!on && sim) { on = true; last = performance.now(); acc = 0; raf(loop); } }
if (typeof self !== 'undefined' && self.addEventListener && typeof importScripts === 'function') self.addEventListener('message', e => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      sim = new Water(m.cfg); painter = new Painter(m.canvas, m.cfg); painter.resize(m.w, m.h);
      for (const k in m.tex || {}) if (m.tex[k]) { painter.tex[k] = painter.texture(m.tex[k]); if (m.tex[k].close) m.tex[k].close(); }
      for (let i = 0, k = m.cfg.seed ? 24 : m.cfg.settle == null ? 260 : m.cfg.settle; i < k; i++) sim.step();
      painter.draw(sim, 0); self.postMessage({ type: 'ready' });
    } else if (m.type === 'tex') { for (const k in m.tex) { painter.tex[k] = painter.texture(m.tex[k]); m.tex[k].close && m.tex[k].close(); } if (!on) painter.draw(sim, time); }
    else if (m.type === 'run') { if (m.on) start(); else on = false; }
    else if (m.type === 'resize') { painter.resize(m.w, m.h); painter.draw(sim, time); }
    else if (m.type === 'gate') { const i = m.i || 0, G = sim.gates[i]; if (G) { G.to = m.to; for (const C of sim.cups) if (C.gate === i && m.to > 0 && C.c > C.level * 0.5) { C.empty = true; C.full = false; } } }
    else if (m.type === 'tap') { const T = sim.taps[m.i || 0]; if (T) { if (m.on != null) T.on = m.on; if (m.level != null) T.level = m.level; } if (!on) { for (let i = 0; i < 2; i++) sim.step(); painter.draw(sim, time); } }
    else if (m.type === 'point') { const p = sim.pointer; sim.pointer = { x: m.x, y: m.y, vx: p ? m.x - p.x : 0, vy: p ? m.y - p.y : 0, age: 0 }; }
    else if (m.type === 'steps') { for (let i = 0; i < m.n; i++) sim.step(); time += m.n / 120; painter.draw(sim, time); self.postMessage({ type: 'stepped', n: sim.n, wheels: sim.wheels.map(w => [w.a, w.w]) }); }
  } catch (err) { on = false; self.postMessage({ type: 'fail', why: String(err && err.message || err) }); }
});
if (typeof module !== 'undefined') module.exports = { Water };
