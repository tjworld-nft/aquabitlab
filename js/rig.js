/* AquaBit LAB — 水の装置をページにのせる
 * 計算と描画は js/rig-worker.js（別の働き手）がする。ここは、始める・止める・水門・さわった場所を伝えるだけ。
 * 使えない端末・動きを減らす設定・省データでは、本体を読み込まず、静止画のまま水門だけが切り替わる。
 */
(() => {
  'use strict';
  const V = (document.currentScript && new URL(document.currentScript.src).searchParams.get('v')) || '1';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const q = new URLSearchParams(location.search);
  const able = () => q.get('rig') !== 'off' && !calm.matches && !(navigator.connection && navigator.connection.saveData)
    && 'OffscreenCanvas' in window && 'transferControlToOffscreen' in HTMLCanvasElement.prototype
    && 'createImageBitmap' in window && 'IntersectionObserver' in window && (navigator.hardwareConcurrency || 4) >= 4;

  class Rig {
    constructor(el) {
      this.el = el; el.rig = this; this.open = []; this.seen = false; this.live = false; this.level = null;
      const two = (el.dataset.rig || '').split(' ');
      this.pick = () => (two.length > 1 && !matchMedia('(min-width: 1024px)').matches ? two[1] : two[0]);
      this.name = this.pick();
      this.btns = $$('[data-gate]', el.closest('[data-rig-scope]') || el.parentElement);
      this.btns.forEach((b) => b.addEventListener('click', () => { this.touched = true; this.gate(+b.dataset.gate, !this.open[+b.dataset.gate]); }));
      this.still = $('.rig__still', el);
      if (!able()) { el.classList.add('is-still'); return; }
      const io = new IntersectionObserver((es) => { es.forEach((e) => { e.target._in = e.isIntersecting; }); this.seen = this.watch.some((n) => n._in); this.sync(); }, { rootMargin: '120px 0px' });
      this.watch = [el, ...$$(el.dataset.with || 'x-none')]; this.watch.forEach((n) => io.observe(n));
      document.addEventListener('visibilitychange', () => this.sync());
      if (two.length > 1) matchMedia('(min-width: 1024px)').addEventListener('change', () => { if (this.pick() !== this.name) { this.stop(); this.name = this.pick(); this.sync(); } });
      let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => this.size(), 160); }).observe(el);
      let p = null; const send = () => { if (p && this.wk) this.wk.postMessage(p); p = null; };
      el.addEventListener('pointermove', (e) => {
        if (!this.cfg) return; const r = el.getBoundingClientRect(); const was = p;
        p = { type: 'point', x: (e.clientX - r.left) / r.width * this.cfg.w, y: (e.clientY - r.top) / r.height * this.cfg.h }; if (!was) requestAnimationFrame(send);
      }, { passive: true });
    }
    px() { const r = this.el.getBoundingClientRect(); const d = Math.min(devicePixelRatio || 1, 2, 2000 / Math.max(1, r.width)); return [Math.max(2, Math.round(r.width * d)), Math.max(2, Math.round(r.height * d))]; }
    size() { if (!this.wk) return; const [w, h] = this.px(); if (Math.abs(w - this.w) + Math.abs(h - this.h) > 6) { this.w = w; this.h = h; this.wk.postMessage({ type: 'resize', w, h }); } }
    async start() {
      if (this.booting) return; this.booting = true; const name = this.name;
      try {
        const base = '/images/rig/';
        const cfg = await (await fetch(`/rigs/${name}.json?v=${V}`)).json();
        const need = { art: `${name}-art` }; if (cfg.wheels.length) need.wheel = `${name}-wheel`; if (cfg.gates.length) need.gate = `${name}-gate`; (cfg.floats || []).forEach((f) => { need[f.key] = f.key; });
        const tex = {}; await Promise.all(Object.keys(need).map(async (k) => { tex[k] = await createImageBitmap(await (await fetch(`${base}${need[k]}.webp?v=${V}`)).blob()); }));
        if (name !== this.name) { this.booting = false; return; }
        const cv = document.createElement('canvas'); cv.className = 'rig__cv'; cv.setAttribute('aria-hidden', 'true'); this.el.insertBefore(cv, $(':scope > .rig__set, :scope > .rig__front', this.el)); this.cv = cv; this.cfg = cfg;
        const wk = new Worker(`/js/rig-worker.js?v=${V}`); this.wk = wk; [this.w, this.h] = this.px();
        const off = cv.transferControlToOffscreen();
        wk.onmessage = (e) => this.hear(e.data); wk.onerror = () => this.fail('worker');
        wk.postMessage({ type: 'init', canvas: off, cfg, w: this.w, h: this.h, tex }, [off, ...Object.values(tex)]);
      } catch (err) { this.fail(err); }
    }
    hear(m) {
      if (m.type === 'ready') { this.live = true; this.el.classList.add('is-on'); this.open.forEach((o, i) => o && this.wk.postMessage({ type: 'gate', i, to: 1 })); if (this.level != null) this.wk.postMessage({ type: 'tap', i: 0, level: this.level }); this.sync(); this.tell({ ready: true }); }
      else if (m.type === 'state') {
        m.to.forEach((t, i) => { const o = t > 0; if (this.lock && this.lock[i] > performance.now()) return; if (o !== !!this.open[i]) { this.open[i] = o; this.paint(); } });
        this.state = m; this.tell(m);
      } else if (m.type === 'fail') this.fail(m.why);
    }
    tell(d) { this.el.dispatchEvent(new CustomEvent('rig', { detail: d })); }
    fail(why) { if (q.has('rigdebug')) console.warn('rig', why); this.stop(); this.dead = true; this.el.classList.add('is-still'); this.paint(); this.tell({ dead: true }); }
    stop() { if (this.wk) this.wk.terminate(); if (this.cv) this.cv.remove(); this.wk = this.cv = this.cfg = null; this.live = this.booting = false; this.el.classList.remove('is-on'); }
    sync() {
      if (this.dead) return; const go = this.seen && !document.hidden;
      if (go && !this.wk) { if (document.readyState === 'complete') this.start(); else addEventListener('load', () => setTimeout(() => this.sync(), 60), { once: true }); return; }
      if (this.wk && this.live && go !== this.going) { this.going = go; this.wk.postMessage({ type: 'run', on: go }); }
    }
    gate(i, to) { this.open[i] = !!to; (this.lock = this.lock || [])[i] = performance.now() + 250; if (this.wk && this.live) this.wk.postMessage({ type: 'gate', i, to: to ? 1 : 0 }); this.paint(); this.tell({ gate: i, to: !!to }); }
    fill(level) { this.level = level; if (this.wk && this.live) this.wk.postMessage({ type: 'tap', i: 0, level }); }
    paint() {
      this.btns.forEach((b) => { const o = !!this.open[+b.dataset.gate]; b.setAttribute('aria-pressed', String(o)); const t = $('[data-on]', b); if (t) t.textContent = o ? t.dataset.on : t.dataset.off; });
      this.el.classList.toggle('is-open', this.open.some(Boolean));
      if (this.still && this.still.dataset.flow && (this.dead || this.el.classList.contains('is-still'))) { const f = this.open.some(Boolean); $$('source,img', this.still.parentElement.tagName === 'PICTURE' ? this.still.parentElement : this.el).forEach((n) => { if (!n.dataset.flow) return; const k = n.tagName === 'SOURCE' ? 'srcset' : 'src'; n.dataset.rest = n.dataset.rest || n.getAttribute(k); n.setAttribute(k, f ? n.dataset.flow : n.dataset.rest); }); }
    }
  }
  const all = $$('[data-rig]').map((el) => new Rig(el));

  // ---------------------------------------------------------- トップ：水車の回転 → 数字と、流れる棚
  const home = $('[data-home-rig]'), belt = $('[data-belt]');
  if (home) {
    const rig = home.rig, rpmEl = $('[data-rpm]'), nEl = $('[data-drops]'); let rpm = 0, t0 = 0;
    home.addEventListener('rig', (e) => { const m = e.detail; if (!m.wheels) return; rpm += (Math.abs(m.wheels[0][1]) * 60 / (Math.PI * 2) - rpm) * 0.06; const t = performance.now(); if (t - t0 > 220) { t0 = t; if (rpmEl) rpmEl.textContent = rpm < 0.4 ? '0' : rpm.toFixed(0); if (nEl) nEl.textContent = m.n.toLocaleString('ja-JP'); } });
    let first = true; home.addEventListener('rig', () => { if (!first || !rig.live) return; first = false; setTimeout(() => { if (!rig.touched && !rig.open[0]) rig.gate(0, true); }, 1500); });   // はじめに1回だけ、自分で流して見せる
    addEventListener('scroll', () => { if (!rig.touched && !rig.open[0] && scrollY > 60 && rig.live) rig.gate(0, true); }, { passive: true });
    if (belt && able()) {
      const run = $('.belt__run', belt), list = $('.belt__list', belt), band = $('.belt__band', belt); const n = list.children.length;
      $$(':scope > *', list).forEach((c) => { const k = c.cloneNode(true); k.setAttribute('aria-hidden', 'true'); $$('a', k).concat(k.matches('a') ? [k] : []).forEach((a) => { a.tabIndex = -1; }); $$('img', k).forEach((i) => { i.alt = ''; }); list.append(k); });
      let x = 0, last = 0, hold = 0, vis = false, bx = 0; const span = () => list.children[n].offsetLeft - list.children[0].offsetLeft;
      new IntersectionObserver((es) => { vis = es[0].isIntersecting; if (vis) { last = 0; requestAnimationFrame(tick); } }).observe(belt);
      const stop = (ms) => { hold = performance.now() + ms; };
      ['wheel', 'touchstart', 'pointerdown'].forEach((ev) => run.addEventListener(ev, () => stop(2600), { passive: true })); run.addEventListener('focusin', () => stop(1e9)); run.addEventListener('focusout', () => stop(300)); run.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') stop(1e9); }); run.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') stop(200); });
      const tick = (t) => {
        if (!vis) return; const dt = last ? Math.min(60, t - last) : 0; last = t;
        const v = rig.live && t > hold ? rpm * 3.1 : 0, s = span();
        if (Math.abs(run.scrollLeft - x) > 2) x = run.scrollLeft;
        if (v > 0.5 && s > 0) { x += v * dt / 1000; bx -= v * dt / 1000; if (x >= s) x -= s; run.scrollLeft = x; band.style.setProperty('--bx', `${bx % 43}px`); }
        requestAnimationFrame(tick);
      };
    }
  }

  // ---------------------------------------------------------- AI導入サポート：はじめに1つだけ、自分で注いで見せる
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => { const to = document.getElementById(b.dataset.go); const move = able() && svc && svc.rig && svc.rig.live && b.getAttribute('aria-pressed') !== 'false'; if (to) setTimeout(() => to.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), move ? 850 : 0); }));
  const svc = $('[data-rig="svc"]');
  if (svc) { let shown = false; svc.addEventListener('rig', () => { if (shown || !svc.rig.live) return; shown = true; setTimeout(() => { if (!svc.rig.touched && !svc.rig.open.some(Boolean)) svc.rig.gate(0, true); }, 900); }); }

  // ---------------------------------------------------------- お問い合わせ：書いた分だけ、水がたまる
  const form = $('[data-contact]'), tank = $('[data-rig="tank"]');
  if (form && tank && tank.rig) {
    const need = $$('[required]', form), cap = $('[data-tank-cap]'); let done = false;
    const say = () => {
      if (done) return; const k = need.filter((f) => (f.type === 'checkbox' ? f.checked : f.value.trim().length > (f.tagName === 'TEXTAREA' ? 5 : 0))).length;
      tank.rig.fill(260 + Math.round((+tank.dataset.max || 900) * k / need.length)); if (cap) cap.textContent = k === need.length ? '水がいっぱいです。「送信する」で、流れます。' : k ? `あと${need.length - k}つで、いっぱいに。` : '書いた分だけ、水がたまります。';
    };
    form.addEventListener('input', say); form.addEventListener('change', say); say();
    const st = $('[data-status]', form); if (st) new MutationObserver(() => { if (!st.hidden && !st.classList.contains('is-err') && st.textContent.trim()) { done = true; tank.rig.fill(0); tank.rig.gate(0, true); if (cap) cap.textContent = '流れていきました。ありがとうございます。'; } }).observe(st, { attributes: true, childList: true, subtree: true });
  }
  window.ablRigs = all;
})();
