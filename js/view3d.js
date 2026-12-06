// 3D view (three.js). Rebuilt from the same derived scene as the plan, so it stays in step.
// World mapping: X = plan x, Y = height (z), Z = plan y. Units are inches.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import * as m from './model.js';
import { rulerPts, elevFrame, rulerBasis } from './ruler.js';
import { fmtDim } from './measure.js';

const col = (hex) => new THREE.Color(hex);

function quadsGeometry(a, u, n, len, z0, z1, holes) {
  // Wall face from z0 to z1 with rectangular holes, as plain quads (no triangulation edge cases).
  const hs = holes.map((h) => ({ t0: Math.max(0, h.t0), t1: Math.min(len, h.t1), z0: Math.max(z0, h.z0), z1: Math.min(z1, h.z1) }))
    .filter((h) => h.t1 - h.t0 > 0.5 && h.z1 - h.z0 > 0.5).sort((x, y) => x.t0 - y.t0);
  // merge overlapping holes along t
  const merged = [];
  for (const h of hs) {
    const last = merged[merged.length - 1];
    if (last && h.t0 <= last.t1) { last.t1 = Math.max(last.t1, h.t1); last.z0 = Math.min(last.z0, h.z0); last.z1 = Math.max(last.z1, h.z1); }
    else merged.push({ ...h });
  }
  const quads = [];
  let t = 0;
  for (const h of merged) {
    if (h.t0 > t) quads.push([t, h.t0, z0, z1]);
    if (h.z0 > z0) quads.push([h.t0, h.t1, z0, h.z0]);
    if (h.z1 < z1) quads.push([h.t0, h.t1, h.z1, z1]);
    t = h.t1;
  }
  if (t < len) quads.push([t, len, z0, z1]);
  const front = -u[1] * n[0] + u[0] * n[1] > 0;
  const pos = [];
  const W = (tt, zz) => [a[0] + u[0] * tt, zz, a[1] + u[1] * tt];
  for (const [ta, tb, za, zb] of quads) {
    const p0 = W(ta, za), p1 = W(tb, za), p2 = W(tb, zb), p3 = W(ta, zb);
    if (front) pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    else pos.push(...p0, ...p2, ...p1, ...p0, ...p3, ...p2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// Thin boxes standing off a wall face (baseboards, casings), merged into one geometry.
function trimGeometry(pieces) {
  const pos = [], nor = [];
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  for (const P of pieces) {
    const L = P.t1 - P.t0, H = P.z1 - P.z0;
    if (L <= 0.05 || H <= 0.05) continue;
    const g = new THREE.BoxGeometry(L, H, P.th).toNonIndexed();
    const tc = (P.t0 + P.t1) / 2;
    v.set(P.a[0] + P.u[0] * tc + P.n[0] * P.th / 2, (P.z0 + P.z1) / 2, P.a[1] + P.u[1] * tc + P.n[1] * P.th / 2);
    q.setFromAxisAngle(Y, Math.atan2(-P.u[1], P.u[0]));
    g.applyMatrix4(mtx.compose(v, q, one));
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
function trimPieces(e, holes, T) {
  const P = [], clip = (t) => Math.max(0, Math.min(e.len, t));
  const add = (t0, t1, z0, z1, th) => { t0 = clip(t0); t1 = clip(t1); if (t1 > t0) P.push({ a: e.a, u: e.u, n: e.n, t0, t1, z0, z1, th }); };
  const cuts = holes.filter((h) => h.z0 < 1).map((h) => [h.t0 - T.cw, h.t1 + T.cw]).sort((x, y) => x[0] - y[0]);
  let t = 0;
  for (const [c0, c1] of cuts.concat([[e.len, e.len]])) { if (c0 > t) add(t, c0, 0, T.bh, T.bt); t = Math.max(t, c1); }
  for (const h of holes) {
    const floor = h.z0 < 1;
    add(h.t0 - T.cw, h.t0, floor ? 0 : h.z0, h.z1, T.ct);
    add(h.t1, h.t1 + T.cw, floor ? 0 : h.z0, h.z1, T.ct);
    add(h.t0 - T.cw, h.t1 + T.cw, h.z1, h.z1 + T.ch, T.ct);
    if (!floor) add(h.t0 - T.cw, h.t1 + T.cw, h.z0 - T.cw, h.z0, T.ct);
  }
  return P;
}

function textSprite(text, color = '#15201A', bg = 'rgba(250,251,248,0.92)') {
  const c = document.createElement('canvas');
  const x = c.getContext('2d');
  const fs = 44;
  x.font = `600 ${fs}px Barlow, system-ui, sans-serif`;
  const w = Math.ceil(x.measureText(text).width) + 28;
  c.width = w; c.height = fs + 22;
  x.font = `600 ${fs}px Barlow, system-ui, sans-serif`;
  x.fillStyle = bg; x.beginPath(); x.roundRect ? x.roundRect(0, 0, w, c.height, 14) : x.rect(0, 0, w, c.height); x.fill();
  x.fillStyle = color; x.textBaseline = 'middle'; x.fillText(text, 14, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
  const hgt = 0.024;
  sp.scale.set((hgt * w) / c.height, hgt, 1);
  sp.renderOrder = 10;
  return sp;
}

export class View3D {
  constructor(el, app) {
    this.el = el; this.app = app; this.ready = false; this.dirty = true; this.framed = null;
  }
  init() {
    if (this.ready) return;
    this.ready = true;
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.el.appendChild(r.domElement);
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 2, 40000);
    this.camera.position.set(-300, 900, 1100);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = false;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('change', () => this.draw());
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x7d837a, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 1.25);
    sun.position.set(-600, 1400, 900);
    this.scene.add(sun);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.25));
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.ray = new THREE.Raycaster();
    new ResizeObserver(() => this.resize()).observe(this.el);
    const cv = r.domElement;
    cv.addEventListener('pointerdown', (e) => this.down(e));
    cv.addEventListener('pointermove', (e) => this.move(e));
    cv.addEventListener('pointerup', (e) => this.up(e));
    cv.addEventListener('pointercancel', (e) => this.up(e, true));
    this.resize();
  }
  resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }
  draw() {
    if (!this.ready || this.el.hidden) return;
    const dark = getComputedStyle(document.documentElement).colorScheme === 'dark' || document.documentElement.getAttribute('data-theme') === 'dark' ||
      (!document.documentElement.getAttribute('data-theme') && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    this.scene.background = col(dark ? '#101814' : '#AFBDB6');
    this.renderer.render(this.scene, this.camera);
  }
  clear() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((mt) => { if (mt.map) mt.map.dispose(); mt.dispose(); }); }
    });
    this.group.clear();
  }
  mat(hex, opts = {}) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: col(hex), roughness: 0.85, metalness: 0.02 }, opts));
  }
  rebuild() {
    if (!this.ready) return;
    const app = this.app, p = app.p, sc = app.scene, M = sc.M, ui = app.ui.d3;
    this.clear();
    this.pick = [];
    const G = this.group;
    const focus = app.room;
    const roomsShown = sc.rooms.filter((r) => !focus || r.item.id === focus);
    const shell = ui.shell && !focus, roof = ui.roof && !focus;
    const selCol = getComputedStyle(document.documentElement).getPropertyValue('--sel').trim() || '#DB540D';

    // ground and subfloor
    if (!focus) {
      const gnd = new THREE.Mesh(new THREE.PlaneGeometry(M.L + 1200, M.D + 1200), this.mat('#8F9A88'));
      gnd.rotation.x = -Math.PI / 2; gnd.position.set(M.L / 2, -M.floorH - 0.5, M.D / 2);
      G.add(gnd);
      const base = new THREE.Mesh(new THREE.BoxGeometry(M.L, 1, M.D), this.mat('#CFCBC2'));
      base.position.set(M.L / 2, -0.6, M.D / 2);
      G.add(base);
    }
    for (const { item: r, g, ref } of roomsShown) {
      const shape = new THREE.Shape(g.pts.map(([x, y]) => new THREE.Vector2(x, y)));
      const fl = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.mat(m.resolveColor(p, r.finish && r.finish.floor, '#a49d93'), { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
      fl.rotation.x = Math.PI / 2;
      fl.userData.ref = ref;
      G.add(fl); this.pick.push(fl);
      if (app.sel === ref) {
        const pts = g.pts.map(([x, y]) => new THREE.Vector3(x, 0.4, y));
        const ln = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col(selCol) }));
        G.add(ln);
      }
      const H = m.val(r.dims.h);
      const TR = m.trimSpec(p), trimPcs = [];
      for (const e of g.edges) {
        if (e.type === 'open') continue;
        const holes = m.holesOnEdge(sc, e, M.ext);
        trimPcs.push(...trimPieces(e, holes, TR));
        const wallHex = m.resolveColor(p, m.wallColorRef(p, r, e.i), '#e8e5de');
        const geo = quadsGeometry(e.a, e.u, e.n, e.len, 0, H, holes);
        const mesh = new THREE.Mesh(geo, this.mat(wallHex, { side: THREE.FrontSide }));
        mesh.userData.ref = ref;
        G.add(mesh); this.pick.push(mesh);
        // corner and top lines for definition
        G.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(e.a[0], 0, e.a[1]), new THREE.Vector3(e.a[0], H, e.a[1])]), new THREE.LineBasicMaterial({ color: 0x7a847e })));
        const top = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(e.a[0], H, e.a[1]), new THREE.Vector3(e.b[0], H, e.b[1])]), new THREE.LineBasicMaterial({ color: 0x5a645e }));
        G.add(top);
        for (const h of holes) {
          const it = m.getItem(p, h.ref);
          const isWin = h.kind === 'window';
          const a = [e.a[0] + e.u[0] * h.t0, e.a[1] + e.u[1] * h.t0], b = [e.a[0] + e.u[0] * h.t1, e.a[1] + e.u[1] * h.t1];
          const frameHex = isWin ? m.resolveColor(p, (it.finish && it.finish.trim) || (r.finish && r.finish.trim), '#f2f1ec') : m.resolveColor(p, it.finish && it.finish.trim, '#f2f1ec');
          const outline = [[a, h.z0], [b, h.z0], [b, h.z1], [a, h.z1]].map(([pt, z]) => new THREE.Vector3(pt[0] + e.n[0] * 0.3, z, pt[1] + e.n[1] * 0.3));
          const lmat = new THREE.LineBasicMaterial({ color: app.sel === h.ref ? col(selCol) : col(isWin ? frameHex : m.resolveColor(p, it.finish && it.finish.door, '#f1efe9')) });
          G.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(outline), lmat));
          if (isWin) {
            const gl = quadsGeometry([a[0] - e.n[0] * 3, a[1] - e.n[1] * 3], e.u, e.n, h.t1 - h.t0, h.z0, h.z1, []);
            const gm = new THREE.Mesh(gl, this.mat(m.resolveColor(p, it.finish && it.finish.glass, '#9fc6df'), { transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
            gm.userData.ref = h.ref; G.add(gm); this.pick.push(gm);
          }
        }
      }
      if (trimPcs.length) {
        const tm = new THREE.Mesh(trimGeometry(trimPcs), this.mat(m.resolveColor(p, r.finish && r.finish.trim, '#f2f1ec'), { roughness: 0.6 }));
        tm.userData.ref = ref;
        G.add(tm);
      }
      if (ui.ceiling || focus) {
        if (ui.ceiling) {
          const cm = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.mat(m.resolveColor(p, r.finish && r.finish.ceiling, '#f6f5f1'), { side: THREE.BackSide }));
          cm.rotation.x = Math.PI / 2; cm.position.y = H;
          G.add(cm);
        }
      }
    }

    if (shell) {
      const fin = p.house.finish || {};
      const body = m.resolveColor(p, fin.body, '#2b2e33'), skirt = m.resolveColor(p, fin.skirting, '#5c5f62');
      const C = { A: [0, 0], B: [M.L, 0], C: [M.L, M.D], D: [0, M.D] };
      for (const w of m.WALL_ORDER) {
        const W = m.WALLS[w];
        const a = C[W.a], b = C[W.b];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = m.OUT[w];
        const holes = sc.openings.filter((o) => o.wall === w).map((o) => ({ t0: o.s, t1: o.e, z0: o.z0, z1: o.z1, ref: o.ref, o }));
        const mesh = new THREE.Mesh(quadsGeometry(a, u, n, len, 0, M.wallH, holes), this.mat(body, { roughness: 0.9 }));
        mesh.userData.ref = 'house'; G.add(mesh); this.pick.push(mesh);
        const sk = new THREE.Mesh(quadsGeometry(a, u, n, len, -M.floorH, 0, []), this.mat(skirt));
        sk.userData.ref = 'house'; G.add(sk);
        for (const h of holes) {
          const it = h.o.item;
          const isWin = it.type === 'window';
          const pa = [a[0] + u[0] * h.t0 - n[0] * 2, a[1] + u[1] * h.t0 - n[1] * 2];
          const fill = isWin || it.type === 'slider' ? m.resolveColor(p, it.finish && (it.finish.glass || '#9fc6df'), '#9fc6df') : m.resolveColor(p, it.finish && it.finish.door, '#f2f2ee');
          const pane = new THREE.Mesh(quadsGeometry(pa, u, n, h.t1 - h.t0, h.z0, h.z1, []), this.mat(it.type === 'slider' ? '#9fc6df' : fill, isWin || it.type === 'slider' ? { transparent: true, opacity: 0.55, depthWrite: false } : {}));
          pane.userData.ref = h.ref; G.add(pane); this.pick.push(pane);
          const frameHex = app.sel === h.ref ? selCol : m.resolveColor(p, it.finish && it.finish.frame, '#f3f3f0');
          const ol = [[h.t0, h.z0], [h.t1, h.z0], [h.t1, h.z1], [h.t0, h.z1]].map(([t, z]) => new THREE.Vector3(a[0] + u[0] * t + n[0] * 0.4, z, a[1] + u[1] * t + n[1] * 0.4));
          G.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ol), new THREE.LineBasicMaterial({ color: col(frameHex) })));
        }
      }
    }
    if (roof) {
      const pitch = (p.house.roof && p.house.roof.pitch) || 2.57;
      const ridge = M.wallH + (M.D / 2) * (pitch / 12);
      const rc = m.resolveColor(p, p.house.finish.roof, '#4b4d50');
      const v = (x, y, z) => [x, z, y];
      const tri = [];
      const quad = (q) => { tri.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); };
      quad([v(0, 0, M.wallH), v(M.L, 0, M.wallH), v(M.L, M.D / 2, ridge), v(0, M.D / 2, ridge)]);
      quad([v(0, M.D, M.wallH), v(0, M.D / 2, ridge), v(M.L, M.D / 2, ridge), v(M.L, M.D, M.wallH)]);
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3)); rg.computeVertexNormals();
      G.add(new THREE.Mesh(rg, this.mat(rc, { side: THREE.DoubleSide })));
      const gtri = [...v(0, 0, M.wallH), ...v(0, M.D, M.wallH), ...v(0, M.D / 2, ridge), ...v(M.L, 0, M.wallH), ...v(M.L, M.D / 2, ridge), ...v(M.L, M.D, M.wallH)];
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gtri, 3)); gg.computeVertexNormals();
      G.add(new THREE.Mesh(gg, this.mat(m.resolveColor(p, p.house.finish.body, '#2b2e33'), { side: THREE.DoubleSide })));
    }
    for (const st of sc.structures) {
      if (focus) break;
      const it = st.item, c = st.corners;
      const bb = m.bbox(c);
      const top = (st.top || 4) - M.floorH;
      const isAwn = it.type === 'awning';
      const hgt = isAwn ? 3 : Math.max(1, top + M.floorH);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(bb[2] - bb[0], hgt, bb[3] - bb[1]), this.mat(m.resolveColor(p, it.finish && it.finish.surface, '#bab7af'), isAwn ? { transparent: true, opacity: 0.6 } : {}));
      mesh.position.set((bb[0] + bb[2]) / 2, isAwn ? top : -M.floorH + hgt / 2, (bb[1] + bb[3]) / 2);
      mesh.userData.ref = st.ref; G.add(mesh); this.pick.push(mesh);
    }

    // objects
    const drag = app.dragTemp;
    for (const so of sc.objects) {
      const o = so.item;
      if (focus && o.room !== focus) continue;
      const x = drag && drag.id === o.id ? drag.x : o.x, y = drag && drag.id === o.id ? drag.y : o.y;
      const grp = new THREE.Group();
      grp.position.set(x, o.z || 0, y);
      grp.rotation.y = -((o.rot || 0) * Math.PI) / 180;
      const body = m.resolveColor(p, o.color, '#7e95ad');
      const isSel = app.sel === so.ref;
      const topT = o.top ? o.top.t || 1.5 : 0;
      if (o.wire) {
        const eg = new THREE.EdgesGeometry(new THREE.BoxGeometry(o.w, o.h, o.d));
        const ls = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: col(isSel ? selCol : body) }));
        ls.position.y = o.h / 2; grp.add(ls);
        const hit = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), new THREE.MeshBasicMaterial({ visible: false }));
        hit.position.y = o.h / 2; hit.userData.ref = so.ref; grp.add(hit); this.pick.push(hit);
      } else {
        const op = o.opacity ?? 1;
        const bm = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h - topT, o.d), this.mat(body, op < 1 ? { transparent: true, opacity: op, depthWrite: false } : {}));
        bm.position.y = (o.h - topT) / 2; bm.userData.ref = so.ref; grp.add(bm); this.pick.push(bm);
        if (o.top) {
          const tm = new THREE.Mesh(new THREE.BoxGeometry(o.w + 1, topT, o.d + 1), this.mat(m.resolveColor(p, o.top.color, body), { roughness: 0.4 }));
          tm.position.y = o.h - topT / 2; tm.userData.ref = so.ref; grp.add(tm); this.pick.push(tm);
        }
        const eg = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(o.w, o.h, o.d)), new THREE.LineBasicMaterial({ color: col(isSel ? selCol : '#1b241f'), transparent: !isSel, opacity: isSel ? 1 : 0.35 }));
        eg.position.y = o.h / 2; grp.add(eg);
      }
      if (ui.labels && o.label !== false && !roof) {
        const sp = textSprite(o.name);
        sp.position.set(0, o.h + 7, 0);
        grp.add(sp);
      }
      G.add(grp);
    }
    // rulers: tape-yellow rods with a length label
    if (p.settings.showRulers !== false || (app.sel && app.sel.startsWith('ru:'))) {
      const focusRoom = focus ? sc.rooms.find((x) => x.item.id === focus) : null;
      for (const r of p.rulers || []) {
        const isSel = app.sel === 'ru:' + r.id;
        if (!isSel && (r.hidden || p.settings.showRulers === false)) continue;
        let V;
        const raw = rulerPts(sc, r, app.dragTemp);
        if (r.view === 'plan') {
          if (focusRoom) { const c = raw.reduce((s2, q) => [s2[0] + q[0] / raw.length, s2[1] + q[1] / raw.length], [0, 0]); if (!m.pointInPoly(c, focusRoom.g.pts)) continue; }
          V = raw.map((q) => new THREE.Vector3(q[0], 1.2, q[1]));
        } else {
          const F = elevFrame(sc, r.ctx);
          if (!F) continue;
          if (r.ctx.room != null) {
            if (focus && r.ctx.room !== focus) continue;
            const e = F.e;
            V = raw.map(([t, z]) => new THREE.Vector3(e.a[0] + e.u[0] * t + e.n[0] * 1.2, z, e.a[1] + e.u[1] * t + e.n[1] * 1.2));
          } else {
            if (focus || !shell) continue;
            const o = m.OUT[r.ctx.wall];
            V = raw.map(([t, z]) => { const q = m.wallPoint(M, r.ctx.wall, t); return new THREE.Vector3(q[0] + o[0] * 1.5, z, q[1] + o[1] * 1.5); });
          }
        }
        let total = 0;
        const RB = rulerBasis(app, r), unv = (i) => !RB || (i == null ? RB.basis !== 'verified' : RB.legState[i] !== 'ok');
        for (let i = 1; i < V.length; i++) {
          const A = V[i - 1], B = V[i], len = A.distanceTo(B);
          total += len;
          if (len < 0.1) continue;
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, len, 8), new THREE.MeshBasicMaterial({ color: col(isSel ? selCol : '#F2C230') }));
          rod.position.copy(A).add(B).multiplyScalar(0.5);
          rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
          rod.userData.ref = 'ru:' + r.id;
          G.add(rod); this.pick.push(rod);
          if (ui.labels && V.length > 2) {
            const sp = textSprite((unv(i - 1) ? '≈ ' : '') + fmtDim(len), '#1B1A10', 'rgba(242,194,48,0.95)');
            sp.position.copy(A).add(B).multiplyScalar(0.5); sp.position.y += 5;
            G.add(sp);
          }
        }
        for (const q of V) { const cap = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), new THREE.MeshBasicMaterial({ color: col('#15201A') })); cap.position.copy(q); G.add(cap); }
        if (ui.labels && V.length >= 2) {
          const sp = textSprite((r.name ? r.name + ' · ' : '') + (V.length > 2 ? 'Total ' : '') + (unv() ? '≈ ' : '') + fmtDim(total), V.length > 2 ? '#F2C230' : '#1B1A10', V.length > 2 ? 'rgba(21,32,26,0.92)' : 'rgba(242,194,48,0.95)');
          if (V.length > 2) { sp.position.copy(V[V.length - 1]); sp.position.y += 12; } else { sp.position.copy(V[0]).add(V[1]).multiplyScalar(0.5); sp.position.y += 5; }
          G.add(sp);
        }
      }
    }
    if (focus) {
      const r = roomsShown[0];
      if (r && ui.labels) { const sp = textSprite(r.item.name); sp.position.set(r.g.lp[0], m.val(r.item.dims.h) + 12, r.g.lp[1]); G.add(sp); }
    }
    const key = focus ? 'r:' + focus : 'house';
    if (this.framed !== key) { this.framed = key; this.fit(); }
    this.draw();
  }
  bounds() {
    const sc = this.app.scene;
    if (this.app.room) {
      const r = sc.rooms.find((x) => x.item.id === this.app.room);
      if (r) return { bb: r.g.bbox, h: m.val(r.item.dims.h) };
    }
    return { bb: [0, 0, sc.M.L, sc.M.D], h: sc.M.wallH };
  }
  fit(top) {
    if (!this.ready) return;
    const { bb, h } = this.bounds();
    const cx = (bb[0] + bb[2]) / 2, cz = (bb[1] + bb[3]) / 2;
    const rad = Math.hypot(bb[2] - bb[0], bb[3] - bb[1], h) / 2;
    const vf = (this.camera.fov * Math.PI) / 360;
    const half = Math.min(vf, Math.atan(Math.tan(vf) * this.camera.aspect));
    const dist = (rad / Math.sin(half)) * (this.app.room ? 0.9 : 0.8);
    const dir = top ? new THREE.Vector3(0, 1, 0.0001) : new THREE.Vector3(-0.35, 0.9, 0.75).normalize();
    this.controls.target.set(cx, this.app.room ? h * 0.3 : 0, cz);
    this.camera.position.set(cx + dir.x * dist, dir.y * dist, cz + dir.z * dist);
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }
  hit(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hits = this.ray.intersectObjects(this.pick || [], false);
    return hits.length ? hits[0] : null;
  }
  floorPoint(e, y) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const pt = new THREE.Vector3();
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), pt) ? pt : null;
  }
  down(e) {
    this.start = { x: e.clientX, y: e.clientY, t: performance.now() };
    const app = this.app;
    if (app.sel && app.sel.startsWith('ob:') && e.isPrimary) {
      const h = this.hit(e);
      if (h && h.object.userData.ref === app.sel) {
        const o = m.getItem(app.p, app.sel);
        if (o && !o.locked && !(o.track && (m.isMeasured(o.dims.offL) || m.isMeasured(o.dims.offB)))) {
          const fp = this.floorPoint(e, o.z || 0);
          if (fp) {
            this.dragO = { o, dx: o.x - fp.x, dy: o.y - fp.z };
            this.controls.enabled = false;
            this.renderer.domElement.setPointerCapture(e.pointerId);
          }
        }
      }
    }
  }
  move(e) {
    if (!this.dragO) return;
    const { o, dx, dy } = this.dragO;
    const fp = this.floorPoint(e, o.z || 0);
    if (!fp) return;
    const app = this.app;
    const r = app.p.settings.snap !== false ? m.snapObject(app.p, app.scene, o, fp.x + dx, fp.z + dy, { grid: app.p.settings.grid || 0, tol: 3 }) : { x: fp.x + dx, y: fp.z + dy, guides: [] };
    app.dragTemp = { id: o.id, x: r.x, y: r.y, guides: r.guides };
    this.rebuild();
  }
  up(e, cancel) {
    if (this.dragO) {
      const d = this.app.dragTemp;
      this.dragO = null; this.controls.enabled = true; this.app.dragTemp = null;
      if (d && !cancel) this.app.moveObject(d.id, d.x, d.y); else this.rebuild();
      return;
    }
    if (!this.start || cancel) return;
    const moved = Math.hypot(e.clientX - this.start.x, e.clientY - this.start.y);
    if (moved > 6 || performance.now() - this.start.t > 600) return;
    const h = this.hit(e);
    const now = performance.now();
    const ref = h ? h.object.userData.ref : null;
    if (this.lastTap && now - this.lastTap.t < 320 && ref && ref.startsWith('rm:')) { this.lastTap = null; this.app.focusRoom(ref.slice(3)); return; }
    this.lastTap = { t: now };
    this.app.select(ref || null, { keepView: true });
  }
  png() {
    this.draw();
    return new Promise((res) => this.renderer.domElement.toBlob(res, 'image/png'));
  }
}
