// Pan, pinch-zoom, tap and drag for an SVG drawn in world units (inches).
export class PanZoom {
  constructor(el, o = {}) {
    this.el = el; this.o = o;
    this.cx = 0; this.cy = 0; this.s = 1;
    this.pts = new Map(); this.mode = null; this.lastTap = null; this.raf = 0;
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // A hidden view measures 0 x 0. Fitting or zooming against that gave a view 1 px wide,
  // zoomed far into one spot. So remember the last real size, and hold fits until shown.
  size() {
    const r = this.el.getBoundingClientRect();
    if (r.width > 2 && r.height > 2) { this.last = { w: r.width, h: r.height }; return { w: r.width, h: r.height, r, ok: true }; }
    return { w: (this.last && this.last.w) || 800, h: (this.last && this.last.h) || 600, r, ok: false };
  }
  // call when the view becomes visible again
  shown() {
    if (this.pendingFit) { const [bb, pad] = this.pendingFit; this.fit(bb, pad); } else this.apply();
  }
  insets() { return (this.o.insets && this.o.insets()) || { top: 0, bottom: 0 }; }
  apply() {
    const { w, h, ok } = this.size();
    if (!ok) return;
    this.el.setAttribute('viewBox', `${this.cx - w / 2 / this.s} ${this.cy - h / 2 / this.s} ${w / this.s} ${h / this.s}`);
  }
  // the whole world box in view (including under the sheet)
  viewBox() {
    const { w, h } = this.size();
    return [this.cx - w / 2 / this.s, this.cy - h / 2 / this.s, this.cx + w / 2 / this.s, this.cy + h / 2 / this.s];
  }
  // visible world box (excluding the area under the sheet)
  visible() {
    const { w, h } = this.size(); const ins = this.insets();
    const x0 = this.cx - w / 2 / this.s, y0 = this.cy - h / 2 / this.s;
    return [x0 + (ins.left || 0) / this.s, y0 + ins.top / this.s, x0 + (w - (ins.right || 0)) / this.s, y0 + (h - ins.bottom) / this.s];
  }
  toWorld(cx, cy) {
    const { w, h, r } = this.size();
    return [this.cx + (cx - r.left - w / 2) / this.s, this.cy + (cy - r.top - h / 2) / this.s];
  }
  fit(bb, pad = 36) {
    const { w, h, ok } = this.size();
    if (!ok) { this.pendingFit = [bb, pad]; return; }
    this.pendingFit = null;
    const i0 = this.insets();
    const ins = { top: i0.top, bottom: Math.min(i0.bottom, h * 0.45), left: i0.left || 0, right: Math.min(i0.right || 0, w * 0.6) };
    const vh = Math.max(80, h - ins.top - ins.bottom), vw = Math.max(80, w - ins.left - ins.right);
    const bw = Math.max(1, bb[2] - bb[0]), bh = Math.max(1, bb[3] - bb[1]);
    this.s = Math.max(this.o.minS || 0.02, Math.min(this.o.maxS || 40, (vw - pad * 2) / bw, (vh - pad * 2) / bh));
    this.cx = (bb[0] + bb[2]) / 2 + (ins.right - ins.left) / 2 / this.s;
    this.cy = (bb[1] + bb[3]) / 2 + (ins.bottom - ins.top) / 2 / this.s;
    this.apply(); this.changed();
  }
  zoomAt(f, clientX, clientY) {
    const [wx, wy] = this.toWorld(clientX, clientY);
    const ns = Math.min(this.o.maxS || 40, Math.max(this.o.minS || 0.05, this.s * f));
    const k = this.s / ns;
    this.cx = wx + (this.cx - wx) * k; this.cy = wy + (this.cy - wy) * k; this.s = ns;
    this.apply(); this.changed();
  }
  changed() {
    if (!this.o.onView || this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.o.onView(); });
  }
  down(e) {
    this.el.setPointerCapture && this.el.setPointerCapture(e.pointerId);
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pts.size === 1) {
      this.start = { x: e.clientX, y: e.clientY, t: performance.now(), target: e.target, cx: this.cx, cy: this.cy };
      this.mode = 'pending';
      if (this.o.dragStart && this.o.dragStart(e, e.target, this.toWorld(e.clientX, e.clientY))) this.mode = 'drag';
      else if (this.o.hold) {
        // press and hold without moving: the view can take over the gesture (drawing a ruler)
        clearTimeout(this.holdT);
        const st = this.start;
        this.holdT = setTimeout(() => {
          if (this.mode !== 'pending' || this.pts.size !== 1 || this.start !== st) return;
          if (this.o.hold(e, st.target, this.toWorld(st.x, st.y))) { this.mode = 'drag'; this.held = true; if (navigator.vibrate) try { navigator.vibrate(12); } catch (er) { /* not allowed */ } }
        }, this.o.holdMs || 380);
      }
    } else if (this.pts.size === 2) {
      clearTimeout(this.holdT);
      if (this.mode === 'drag' && this.o.dragEnd) this.o.dragEnd(null, true);
      const [a, b] = [...this.pts.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, s: this.s, cx: this.cx, cy: this.cy };
      this.mode = 'pinch';
    }
  }
  move(e) {
    if (!this.pts.has(e.pointerId)) return;
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.mode === 'drag') { this.o.drag && this.o.drag(this.toWorld(e.clientX, e.clientY), e); return; }
    if (this.mode === 'pinch' && this.pts.size >= 2) {
      const [a, b] = [...this.pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const P = this.pinch;
      const ns = Math.min(this.o.maxS || 40, Math.max(this.o.minS || 0.05, P.s * (d / Math.max(1, P.d))));
      const { w, h, r } = this.size();
      // keep the world point under the starting midpoint under the current midpoint
      const wx = P.cx + (P.mx - r.left - w / 2) / P.s, wy = P.cy + (P.my - r.top - h / 2) / P.s;
      this.s = ns;
      this.cx = wx - (mx - r.left - w / 2) / ns; this.cy = wy - (my - r.top - h / 2) / ns;
      this.apply(); this.changed();
      return;
    }
    if (this.pts.size === 1 && (this.mode === 'pending' || this.mode === 'pan')) {
      const dx = e.clientX - this.start.x, dy = e.clientY - this.start.y;
      if (this.mode === 'pending' && Math.hypot(dx, dy) > 7) { this.mode = 'pan'; clearTimeout(this.holdT); }
      if (this.mode === 'pan') { this.cx = this.start.cx - dx / this.s; this.cy = this.start.cy - dy / this.s; this.apply(); this.changed(); }
    }
  }
  up(e, cancel) {
    const had = this.pts.has(e.pointerId);
    this.pts.delete(e.pointerId);
    if (!had) return;
    clearTimeout(this.holdT);
    this.held = false;
    if (this.mode === 'drag') { this.o.dragEnd && this.o.dragEnd(this.toWorld(e.clientX, e.clientY), cancel); this.mode = null; return; }
    if (this.mode === 'pinch') { if (this.pts.size === 0) this.mode = null; else { this.mode = 'pan-wait'; } return; }
    if (this.mode === 'pending' && !cancel && performance.now() - this.start.t < 650) {
      const now = performance.now();
      const lt = this.lastTap;
      if (lt && now - lt.t < 320 && Math.hypot(lt.x - e.clientX, lt.y - e.clientY) < 24 && this.o.onDoubleTap) {
        this.lastTap = null; this.o.onDoubleTap(e, this.start.target, this.toWorld(e.clientX, e.clientY));
      } else {
        this.lastTap = { t: now, x: e.clientX, y: e.clientY };
        this.o.onTap && this.o.onTap(e, this.start.target, this.toWorld(e.clientX, e.clientY));
      }
    }
    if (this.pts.size === 0) this.mode = null;
  }
  wheel(e) {
    e.preventDefault();
    const f = e.ctrlKey ? Math.exp(-e.deltaY * 0.01) : Math.exp(-e.deltaY * 0.0016);
    this.zoomAt(f, e.clientX, e.clientY);
  }
}
