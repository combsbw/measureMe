// 3D view (three.js). Rebuilt from the same derived scene as the plan, so it stays in step.
// World mapping: X = plan x, Y = height (z), Z = plan y. Units are inches.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { RoundedBoxGeometry } from '../vendor/three/RoundedBoxGeometry.js';
// Items get softened edges: a radius of about an inch, less on thin things.
const edgeR = (w, h, d) => Math.max(0.05, Math.min(1.25, Math.min(w, h, d) * 0.12));
const softBox = (w, h, d) => new RoundedBoxGeometry(w, h, d, 3, edgeR(w, h, d));
// outline of a soft box: rounded rectangles at the top and bottom
function softOutline(w, h, d, mat) {
  const r = Math.min(edgeR(w, h, d), w / 2 - 0.01, d / 2 - 0.01), g = new THREE.Group();
  const shape = new THREE.Shape();
  const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  shape.moveTo(x0 + r, z0); shape.lineTo(x1 - r, z0); shape.quadraticCurveTo(x1, z0, x1, z0 + r); shape.lineTo(x1, z1 - r); shape.quadraticCurveTo(x1, z1, x1 - r, z1);
  shape.lineTo(x0 + r, z1); shape.quadraticCurveTo(x0, z1, x0, z1 - r); shape.lineTo(x0, z0 + r); shape.quadraticCurveTo(x0, z0, x0 + r, z0);
  const pts = shape.getPoints(4).map((q) => new THREE.Vector3(q.x, 0, q.y));
  for (const y of [-h / 2 + 0.05, h / 2 - 0.05]) { const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), mat); l.position.y = y; g.add(l); }
  return g;
}
import * as m from './model.js';
import { rulerPts, elevFrame, rulerBasis, planPoint, point3, heightOf, dist3 } from './ruler.js';
import { fmtDim } from './measure.js';
import { DEV, isLight, snapDevice, deviceShown } from './elec.js';
import { gridLines } from './grid.js';

const col = (hex) => new THREE.Color(hex);
// the floor-plan part of a 3D point (where it is, not how high)
const PLAN_KEYS = ['x', 'y', 'hc', 'hw', 'f', 'op', 's', 'q', 'ft', 'rm', 'e', 'ob', 'fu', 'fv'];
function planPart(an) { const o = {}; for (const k of PLAN_KEYS) if (an[k] !== undefined) o[k] = an[k]; return o; }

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

function textSprite(text, color = '#15201A', bg = 'rgba(250,251,248,0.92)', opt = {}) {
  const c = document.createElement('canvas');
  const x = c.getContext('2d');
  const fs = 44;
  const font = `${opt.italic ? 'italic ' : ''}${opt.bold ? 700 : 600} ${fs}px ${opt.cond ? 'Barlow Condensed, ' : ''}Barlow, system-ui, sans-serif`;
  x.font = font;
  const w = Math.ceil(x.measureText(text).width) + 28;
  c.width = w; c.height = fs + 22;
  x.font = font;
  x.fillStyle = bg; x.beginPath(); x.roundRect ? x.roundRect(2, 2, w - 4, c.height - 4, 14) : x.rect(2, 2, w - 4, c.height - 4); x.fill();
  if (opt.border) { x.strokeStyle = opt.border; x.lineWidth = 4; if (opt.dashed) x.setLineDash([12, 8]); x.stroke(); x.setLineDash([]); }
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
    this.overlay = new THREE.Group(); // ruler being drawn, snap marker
    this.scene.add(this.overlay);
    this.ptrs = new Set();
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
    this.insKey = null;
    this.applyInsets();
    this.draw();
  }
  // On a phone the details sheet covers the bottom of the view: center the picture in what is left.
  applyInsets() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    const ins = Math.round(Math.min(this.app.insets().bottom, h * 0.5));
    const key = `${w}x${h}:${ins}`;
    if (key === this.insKey) return;
    this.insKey = key;
    this.ins = ins;
    this.camera.aspect = w / (h + ins);
    if (ins > 1) this.camera.setViewOffset(w, h + ins, 0, ins, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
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
    this.applyInsets();
    this.clear();
    this.pick = [];
    this.snaps = []; this.ends = []; this.dimSprites = [];
    const G = this.group;
    const focus = app.room;
    const roomsShown = sc.rooms.filter((r) => !focus || r.item.id === focus);
    const shell = ui.shell && !focus, roof = ui.roof && !focus;
    const selCol = getComputedStyle(document.documentElement).getPropertyValue('--sel').trim() || '#DB540D';

    // graph-paper grid on the floor
    {
      const fr = focus && roomsShown[0] ? roomsShown[0].g.bbox : null;
      const pad = fr ? 24 : 48;
      const bx = fr ? [fr[0] - pad, fr[1] - pad, fr[2] + pad, fr[3] + pad] : [-pad, -pad, M.L + pad, M.D + pad];
      const gl = gridLines(app, bx[0], bx[1], bx[2], bx[3]);
      if (gl) {
        const dark = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
        const add = (segs, op) => {
          if (!segs.length) return;
          const pos = new Float32Array(segs.length * 6);
          segs.forEach((q, i) => pos.set([q[0], 0.35, q[1], q[2], 0.35, q[3]], i * 6));
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          const ln = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: dark ? '#e9efe9' : '#16201a', transparent: true, opacity: op, depthWrite: false }));
          ln.renderOrder = 2;
          G.add(ln);
        };
        add(gl.minor, 0.18);
        add(gl.major, 0.42);
      }
    }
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
          cm.userData.ref = ref; cm.userData.ceil = true;
          G.add(cm); this.pick.push(cm);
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
      if (o.dev && !deviceShown(p, o, { sel: app.sel })) continue;
      const x = drag && drag.id === o.id ? drag.x : o.x, y = drag && drag.id === o.id ? drag.y : o.y;
      const grp = new THREE.Group();
      grp.position.set(x, o.z || 0, y);
      grp.rotation.y = -(((drag && drag.id === o.id && drag.rot != null ? drag.rot : o.rot) || 0) * Math.PI) / 180;
      if (o.dev) { this.addDevice(grp, o, so.ref, app.sel === so.ref, selCol); G.add(grp); continue; }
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
        const bm = new THREE.Mesh(softBox(o.w, o.h - topT, o.d), this.mat(body, op < 1 ? { transparent: true, opacity: op, depthWrite: false } : {}));
        bm.position.y = (o.h - topT) / 2; bm.userData.ref = so.ref; grp.add(bm); this.pick.push(bm);
        if (o.top) {
          const tm = new THREE.Mesh(softBox(o.w + 1, topT, o.d + 1), this.mat(m.resolveColor(p, o.top.color, body), { roughness: 0.4 }));
          tm.position.y = o.h - topT / 2; tm.userData.ref = so.ref; grp.add(tm); this.pick.push(tm);
        }
        const eg = softOutline(o.w, o.h, o.d, new THREE.LineBasicMaterial({ color: col(app.dragTemp && app.dragTemp.id === o.id && app.dragTemp.blocked ? '#C2410C' : isSel ? selCol : '#1b241f'), transparent: !isSel, opacity: isSel ? 1 : 0.35 }));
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
        const ed = app.rulerEdit && app.rulerEdit.id === r.id && app.rulerEdit.res ? app.rulerEdit : null;
        if (r.view === '3d') {
          if (ed && ed.res.pt.length === 3) raw[ed.i] = ed.res.pt;
          if (focusRoom) { const c = raw.reduce((s2, q) => [s2[0] + q[0] / raw.length, s2[1] + q[1] / raw.length], [0, 0]); if (!m.pointInPoly(c, focusRoom.g.pts)) continue; }
          V = raw.map((q) => new THREE.Vector3(q[0], q[2], q[1]));
          V.forEach((v, i) => this.ends.push({ id: r.id, i, v }));
        } else if (r.view === 'plan') {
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
        const pick = isSel && app.rulerPick && app.rulerPick.id === r.id ? app.rulerPick.i : -1;
        V.forEach((q, i) => {
          const big = i === pick ? 3.6 : isSel && r.view === '3d' ? 2.4 : 1.6;
          const cap = new THREE.Mesh(new THREE.SphereGeometry(big, 14, 10), new THREE.MeshBasicMaterial({ color: col(i === pick ? selCol : isSel && r.view === '3d' ? '#FAFBF8' : '#15201A'), depthTest: i !== pick }));
          cap.position.copy(q); cap.renderOrder = i === pick ? 12 : 0; G.add(cap);
          if (isSel && r.view === '3d' && i !== pick) { const rim = new THREE.Mesh(new THREE.SphereGeometry(big + 0.5, 14, 10), new THREE.MeshBasicMaterial({ color: col(selCol), side: THREE.BackSide })); rim.position.copy(q); G.add(rim); }
        });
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
    if (ui.dims) this.addDims(G, focus, roomsShown, selCol);
    if (app.sel && app.sel.startsWith('ob:')) this.addGaps(G, app.sel, selCol);
    this.collectSnaps(focus, roomsShown, shell);
    const key = focus ? 'r:' + focus : 'house';
    if (this.framed !== key) { this.framed = key; this.fit(); }
    this.drawOverlay();
  }

  /* ---------- room sizes ---------- */
  addDims(G, focus, roomsShown, selCol) {
    const app = this.app, p = app.p, sc = app.scene, M = sc.M;
    const V3 = (x, y, z) => new THREE.Vector3(x, z, y);
    const lm = new THREE.LineBasicMaterial({ color: col('#15201A'), depthTest: false, transparent: true, opacity: 0.85 });
    const line = (a, b) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), lm); l.renderOrder = 8; G.add(l); };
    const dim = (a, b, tick, ref, key, prefix = '') => {
      line(a, b);
      for (const q of [a, b]) line(q.clone().addScaledVector(tick, -4), q.clone().addScaledVector(tick, 4));
      const it = m.getItem(p, ref), d = it && it.dims && it.dims[key];
      const measured = d && m.isMeasured(d), active = app.kp && app.kp.ref === ref && app.kp.key === key;
      const v = a.distanceTo(b);
      const sp = textSprite(`${prefix}${measured ? '' : '≈ '}${fmtDim(v)}`, active ? '#1B1A10' : '#15201A', active ? selCol : measured ? 'rgba(250,251,248,0.95)' : 'rgba(250,251,248,0.88)',
        { italic: !measured, cond: true, bold: true, border: active ? '#15201A' : measured ? 'rgba(21,32,26,0.55)' : 'rgba(154,91,0,0.9)', dashed: !measured });
      sp.position.copy(a).add(b).multiplyScalar(0.5);
      sp.userData.dim = ref + '|' + key;
      G.add(sp); this.dimSprites.push(sp);
    };
    if (focus) {
      const r = roomsShown[0];
      if (!r) return;
      const { g, item } = r, H = m.val(item.dims.h);
      for (const e of g.edges) {
        if (e.type === 'open') continue;
        const off = 10, a = [e.a[0] + e.n[0] * off, e.a[1] + e.n[1] * off], b = [e.b[0] + e.n[0] * off, e.b[1] + e.n[1] * off];
        dim(V3(a[0], a[1], 1.5), V3(b[0], b[1], 1.5), V3(e.n[0], e.n[1], 0), 'rm:' + item.id, 'e' + e.i);
      }
      const e = g.edges.filter((x) => x.type !== 'open').sort((x, y) => y.len - x.len)[0];
      if (e) {
        const c = [e.a[0] + (e.n[0] + e.u[0]) * 14, e.a[1] + (e.n[1] + e.u[1]) * 14];
        dim(V3(c[0], c[1], 0), V3(c[0], c[1], H), V3(e.u[0], e.u[1], 0), 'rm:' + item.id, 'h', 'Ceiling ');
      }
      return;
    }
    for (const w of m.WALL_ORDER) {
      const W = m.WALLS[w], o = m.OUT[w], A = M.corner(W.a), B = M.corner(W.b), off = 36;
      dim(V3(A[0] + o[0] * off, A[1] + o[1] * off, 0), V3(B[0] + o[0] * off, B[1] + o[1] * off, 0), V3(o[0], o[1], 0), 'house', w);
    }
    const D = M.corner('D');
    dim(V3(D[0] - 30, D[1] + 30, 0), V3(D[0] - 30, D[1] + 30, M.wallH), V3(1, 0, 0), 'house', 'wallH', 'Wall ');
    // each room's size at its middle (rectangles), or its floor area
    for (const { item: r, g } of roomsShown) {
      const square = g.edges.every((e) => Math.abs(e.u[0]) < 1e-6 || Math.abs(e.u[1]) < 1e-6) && g.pts.length === 4;
      const all = r.edges.every((e, i) => e.type === 'open' || m.isMeasured(r.dims['e' + i]));
      const bw = g.bbox[2] - g.bbox[0], bh = g.bbox[3] - g.bbox[1];
      const txt = square ? `${fmtDim(bw)} × ${fmtDim(bh)}` : `${Math.round(g.area / 144)} sq ft`;
      const sp = textSprite((all ? '' : '≈ ') + txt, '#15201A', 'rgba(250,251,248,0.85)', { italic: !all, cond: true });
      sp.position.set(g.lp[0], 3, g.lp[1] + 14);
      G.add(sp);
    }
  }

  // gaps from the selected item to the walls and items around it, live while it is dragged
  addGaps(G, ref, selCol) {
    const app = this.app, p = app.p, sc = app.scene, o0 = m.getItem(p, ref);
    if (!o0) return;
    const dr = app.dragTemp;
    const o = dr && dr.id === o0.id ? Object.assign({}, o0, { x: dr.x, y: dr.y }) : o0;
    const y = (o.z || 0) + 1;
    for (const c of m.clearances(p, sc, o)) {
      if (c.gap < 0.125) continue;
      const wall = c.target.kind === 'wall', active = app.kp && app.kp.ref === ref && app.kp.key === 'gap:' + c.dir;
      const hex = active ? selCol : wall ? '#15201A' : '#1E66B0';
      const A = new THREE.Vector3(c.from[0], y, c.from[1]), B = new THREE.Vector3(c.to[0], y, c.to[1]);
      const lm = new THREE.LineBasicMaterial({ color: col(hex), depthTest: false, transparent: true });
      const add = (a, b) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), lm); l.renderOrder = 9; G.add(l); };
      add(A, B);
      const t = new THREE.Vector3(-c.n[1], 0, c.n[0]).multiplyScalar(4);
      for (const q of [A, B]) add(q.clone().sub(t), q.clone().add(t));
      const nm = wall ? '' : ' · ' + (c.target.name.length > 14 ? c.target.name.slice(0, 13) + '…' : c.target.name);
      const sp = textSprite(fmtDim(c.gap) + nm, wall ? '#15201A' : '#1E66B0', active ? 'rgba(255,235,220,0.97)' : 'rgba(250,251,248,0.95)', { bold: true, cond: true, border: hex });
      sp.position.copy(A).add(B).multiplyScalar(0.5); sp.position.y += 3;
      sp.userData.dim = ref + '|gap:' + c.dir;
      G.add(sp); this.dimSprites.push(sp);
    }
  }

  /* ---------- ruler points in 3D ---------- */
  // Corners worth snapping to, for what is on screen: room corners at floor and ceiling,
  // window and door corners, item corners, and the house corners from outside.
  collectSnaps(focus, roomsShown, shell) {
    const app = this.app, p = app.p, sc = app.scene, M = sc.M;
    const S = (q, z, an, lbl) => this.snaps.push({ v: new THREE.Vector3(q[0], z, q[1]), an: Object.assign({}, an, { x: q[0], y: q[1], z, lbl }), lbl });
    for (const { item: r, g } of roomsShown) {
      const H = m.val(r.dims.h);
      g.pts.forEach((q, i) => {
        S(q, 0, { rm: r.id, e: i, f: 0, za: { k: 'floor' } }, `${r.name} corner ${i + 1}, floor`);
        S(q, H, { rm: r.id, e: i, f: 0, za: { k: 'ceil', rm: r.id } }, `${r.name} corner ${i + 1}, ceiling`);
      });
      for (const e of g.edges) {
        if (e.type === 'open') continue;
        for (const h of m.holesOnEdge(sc, e, M.ext)) {
          const it = m.getItem(p, h.ref);
          if (!it) continue;
          const ends = h.ref.startsWith('op:') ? [['s', { op: it.id, s: 's', q: 'in' }], ['e', { op: it.id, s: 'e', q: 'in' }]] : [['s', { ft: it.id, s: 's' }], ['e', { ft: it.id, s: 'e' }]];
          for (const t of [h.t0, h.t1]) {
            const q = [e.a[0] + e.u[0] * t, e.a[1] + e.u[1] * t];
            // the opening's own edge nearest this corner, so the point follows the opening
            const [, an] = ends.slice().sort((x, y) => m.dist(planPoint(sc, x[1]), q) - m.dist(planPoint(sc, y[1]), q))[0];
            const pq = planPoint(sc, an);
            for (const [z, side] of [[h.z0, 'b'], [h.z1, 't']]) S(pq, z, Object.assign({}, an, { za: { k: 'hole', ref: h.ref, side } }), `${it.name}, ${side === 't' ? 'top' : 'bottom'} corner`);
          }
        }
      }
    }
    for (const so of sc.objects) {
      const o = so.item;
      if (focus && o.room !== focus) continue;
      for (const [fu, fv] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
        const q = planPoint(sc, { ob: o.id, fu, fv });
        for (const side of ['b', 't']) S(q, side === 't' ? (o.z || 0) + o.h : o.z || 0, { ob: o.id, fu, fv, za: { k: 'obj', ob: o.id, side } }, `${o.name}, ${side === 't' ? 'top' : 'bottom'} corner`);
      }
    }
    if (shell) {
      for (const c of ['A', 'B', 'C', 'D']) {
        const q = M.corner(c);
        S(q, -M.floorH, { hc: c, za: { k: 'grade' } }, `Corner ${c}, grade`);
        S(q, 0, { hc: c, za: { k: 'floor' } }, `Corner ${c}, floor line`);
        S(q, M.wallH, { hc: c, za: { k: 'eave' } }, `Corner ${c}, eave`);
      }
      for (const o of sc.openings) for (const s2 of ['s', 'e']) {
        const an = { op: o.item.id, s: s2, q: 'out' }, q = planPoint(sc, an);
        for (const [z, side] of [[o.z0, 'b'], [o.z1, 't']]) S(q, z, Object.assign({}, an, { za: { k: 'hole', ref: o.ref, side } }), `${o.item.name}, outside ${side === 't' ? 'top' : 'bottom'} corner`);
      }
    }
  }
  toScreen(v) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const q = v.clone().project(this.camera);
    return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height, behind: q.z > 1 };
  }
  rayAt(cx, cy) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
  }
  surfaceAt(cx, cy) {
    this.rayAt(cx, cy);
    return this.ray.intersectObjects(this.pick || [], false).find((h) => !String(h.object.userData.ref || '').startsWith('ru:')) || null;
  }
  // A point under the finger: a nearby corner first, else the surface it is on.
  snap3(cx, cy, from) {
    const surf = this.surfaceAt(cx, cy);
    let best = null;
    for (const c of this.snaps || []) {
      const sp = this.toScreen(c.v);
      if (sp.behind) continue;
      const d = Math.hypot(sp.x - cx, sp.y - cy);
      if (d > 22 || (best && d >= best.d)) continue;
      if (surf && this.camera.position.distanceTo(c.v) > surf.distance + 4) continue; // hidden behind something
      best = { d, c };
    }
    let res;
    if (best) res = { pt: [best.c.v.x, best.c.v.z, best.c.v.y], an: Object.assign({}, best.c.an), lbl: best.c.lbl, kind: 'point' };
    else if (surf) res = this.surfaceAnchor(surf);
    else return null;
    if (from && res.kind !== 'point') {
      const dxy = Math.hypot(res.pt[0] - from.pt[0], res.pt[1] - from.pt[1]), dz = Math.abs(res.pt[2] - from.pt[2]);
      if (dxy < 3 && dz > 3) {
        const an = Object.assign(planPart(from.an), { z: res.pt[2], za: res.an.za || null, lbl: 'Plumb' });
        res = { pt: [from.pt[0], from.pt[1], res.pt[2]], an, lbl: 'Plumb', kind: 'axis' };
      } else if (dz < 1.5 && dxy > 3) {
        const lbl = (res.lbl ? res.lbl + ', ' : '') + 'level';
        res = { pt: [res.pt[0], res.pt[1], from.pt[2]], an: Object.assign({}, res.an, { z: from.pt[2], za: from.an.za || null, lbl }), lbl, kind: 'axis' };
      }
    }
    return res;
  }
  surfaceAnchor(hit) {
    const app = this.app, sc = app.scene, p = app.p, P = hit.point;
    const x = P.x, y = P.z, z = P.y, ref = String(hit.object.userData.ref || '');
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    let an = { x, y, z }, lbl = '';
    if (ref.startsWith('rm:')) {
      const r = sc.rooms.find((q) => q.ref === ref);
      const nm = r ? r.item.name : 'Room';
      if (hit.object.userData.ceil) { an.za = { k: 'ceil', rm: ref.slice(3) }; lbl = nm + ' ceiling'; }
      else if (Math.abs(n.y) > 0.7) { an.z = 0; an.za = { k: 'floor' }; lbl = nm + ' floor'; }
      else if (r) {
        let best = null;
        for (const e of r.g.edges) {
          const t = clamp((x - e.a[0]) * e.u[0] + (y - e.a[1]) * e.u[1], 0, e.len);
          const d = Math.hypot(e.a[0] + e.u[0] * t - x, e.a[1] + e.u[1] * t - y);
          if (!best || d < best.d) best = { d, e, t };
        }
        an = { rm: r.item.id, e: best.e.i, f: best.t / best.e.len, x, y, z };
        lbl = `${nm} wall ${best.e.i + 1}`;
      }
    } else if (ref.startsWith('ob:')) {
      const o = m.getItem(p, ref);
      if (o) {
        const a = ((o.rot || 0) * Math.PI) / 180, c = Math.cos(a), s2 = Math.sin(a), dx = x - o.x, dy = y - o.y;
        const fu = clamp((dx * c + dy * s2) / o.w, -0.5, 0.5), fv = clamp((-dx * s2 + dy * c) / o.d, -0.5, 0.5);
        const z0 = o.z || 0, z1 = z0 + o.h;
        an = { ob: o.id, fu, fv, x, y, z };
        lbl = o.name;
        if (Math.abs(z - z1) < 0.8) { an.z = z1; an.za = { k: 'obj', ob: o.id, side: 't' }; lbl += ', top'; }
        else if (Math.abs(z - z0) < 0.8) { an.z = z0; an.za = { k: 'obj', ob: o.id, side: 'b' }; lbl += ', bottom'; }
      }
    } else if (ref === 'house') {
      const M = sc.M;
      let best = null;
      for (const w of m.WALL_ORDER) {
        const W = m.WALLS[w], A = M.corner(W.a), B = M.corner(W.b), L = m.dist(A, B), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
        const t = clamp((x - A[0]) * u[0] + (y - A[1]) * u[1], 0, L), d = Math.hypot(A[0] + u[0] * t - x, A[1] + u[1] * t - y);
        if (!best || d < best.d) best = { d, w, f: t / L, W };
      }
      an = { hw: best.w, f: best.f, x, y, z };
      lbl = 'Outside of ' + best.W.name.toLowerCase();
    }
    const q = planPoint(sc, an);
    const h = heightOf(sc, an);
    an.lbl = lbl;
    return { pt: [q[0], q[1], h], an, lbl, kind: 'surface' };
  }
  endAt(cx, cy) {
    let best = null;
    for (const e of this.ends || []) {
      const sp = this.toScreen(e.v);
      if (sp.behind) continue;
      const d = Math.hypot(sp.x - cx, sp.y - cy);
      if (d < 24 && (!best || d < best.d)) best = { d, id: e.id, i: e.i };
    }
    return best;
  }
  draft() { const d = this.app.mdraft; return d && d.view === '3d' ? d : null; }
  // the ruler being drawn: points, the leg under the finger, and what it snapped to
  drawOverlay() {
    const O = this.overlay;
    O.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    O.clear();
    const app = this.app, d = this.draft(), pv = this.preview;
    const res = d ? d.pts.slice() : [];
    if (pv && !res.length) res.push(pv.from);
    if (pv) res.push(pv.res);
    const V = res.map((r) => new THREE.Vector3(r.pt[0], r.pt[2], r.pt[1]));
    const sel = getComputedStyle(document.documentElement).getPropertyValue('--sel').trim() || '#DB540D';
    for (let i = 1; i < V.length; i++) {
      const A = V[i - 1], B = V[i], len = A.distanceTo(B);
      if (len < 0.1) continue;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, len, 8), new THREE.MeshBasicMaterial({ color: col('#F2C230'), depthTest: false, transparent: true, opacity: 0.9 }));
      rod.position.copy(A).add(B).multiplyScalar(0.5);
      rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
      rod.renderOrder = 11; O.add(rod);
      const sp = textSprite(fmtDim(len), '#1B1A10', 'rgba(242,194,48,0.96)', { bold: true, cond: true, border: '#15201A' });
      sp.position.copy(A).add(B).multiplyScalar(0.5); sp.position.y += 4; sp.renderOrder = 13; O.add(sp);
    }
    V.forEach((v) => { const b = new THREE.Mesh(new THREE.SphereGeometry(2.2, 14, 10), new THREE.MeshBasicMaterial({ color: col(sel), depthTest: false })); b.position.copy(v); b.renderOrder = 12; O.add(b); });
    const cur = pv ? pv.res : this.holdStart || null;
    if (cur) {
      const v = new THREE.Vector3(cur.pt[0], cur.pt[2], cur.pt[1]);
      const ring = new THREE.Mesh(new THREE.SphereGeometry(5, 18, 12), new THREE.MeshBasicMaterial({ color: col(sel), transparent: true, opacity: 0.25, depthTest: false }));
      ring.position.copy(v); ring.renderOrder = 11; O.add(ring);
      const txt = this.holdStart && !pv ? 'Start' + (cur.lbl ? ' · ' + cur.lbl : '') + ' · now drag' : cur.lbl;
      if (txt) { const sp = textSprite(txt, '#15201A', 'rgba(250,251,248,0.95)', { border: sel }); sp.position.copy(v); sp.position.y += 9; sp.renderOrder = 13; O.add(sp); }
    }
    this.draw();
  }
  neighbor(r, i) {
    const nb = i > 0 ? i - 1 : r.pts.length > 1 ? 1 : null;
    return nb == null ? null : { pt: point3(this.app.scene, r.pts[nb]), an: r.pts[nb] };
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
    this.applyInsets();
    const vf = (this.camera.fov * Math.PI) / 360, hh = this.el.clientHeight || 1, ins = this.ins || 0;
    const half = Math.min(Math.atan((Math.tan(vf) * (hh - ins)) / (hh + ins)), Math.atan(Math.tan(vf) * this.camera.aspect));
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
  /* ---------- gestures ----------
     Tool off: tap selects, double tap opens a room, drag the selected item to move it.
     Ruler or span on: tap adds a point (it snaps), press and hold then drag draws a whole ruler,
     a quick drag still turns the view. Any 3D ruler: tap an end to pick it, then drag it
     or tap where it should go. Tap a size label to measure it. */
  down(e) {
    const app = this.app;
    this.ptrs.add(e.pointerId);
    clearTimeout(this.holdT);
    if (this.ptrs.size > 1) { this.cancelDraw(); return; }
    this.start = { x: e.clientX, y: e.clientY, t: performance.now(), cam: this.camera.position.clone(), tgt: this.controls.target.clone(), moved: false };
    // the selected 3D ruler's ends can be dragged
    const end = this.endAt(e.clientX, e.clientY);
    if (end && app.sel === 'ru:' + end.id) {
      this.editEnd = { id: end.id, i: end.i, moved: false };
      this.controls.enabled = false;
      this.renderer.domElement.setPointerCapture(e.pointerId);
      return;
    }
    if (!app.tool && app.sel && app.sel.startsWith('ob:') && e.isPrimary) {
      const h = this.hit(e);
      if (h && h.object.userData.ref === app.sel) {
        const o = m.getItem(app.p, app.sel);
        if (o && o.pinned) app.pinnedToast(app.sel);
        else if (o && !o.locked && !(o.track && (m.isMeasured(o.dims.offL) || m.isMeasured(o.dims.offB)))) {
          const fp = this.floorPoint(e, o.z || 0);
          if (fp) {
            this.dragO = { o, dx: o.x - fp.x, dy: o.y - fp.z };
            this.controls.enabled = false;
            this.renderer.domElement.setPointerCapture(e.pointerId);
          }
        }
      }
      return;
    }
    if (app.tool === 'ruler' || app.tool === 'span') {
      const st = this.start;
      this.holdT = setTimeout(() => this.holdFire(st, e.pointerId), 380);
    }
  }
  holdFire(st, pid) {
    if (this.start !== st || st.moved || this.ptrs.size !== 1) return;
    const app = this.app, d = this.draft();
    const last = d && d.pts.length ? d.pts[d.pts.length - 1] : null;
    // undo the bit of turning that happened while the finger settled
    this.camera.position.copy(st.cam); this.controls.target.copy(st.tgt); this.controls.update();
    const res = this.snap3(st.x, st.y, last);
    if (!res) return;
    this.controls.enabled = false;
    try { this.renderer.domElement.setPointerCapture(pid); } catch (er) { /* already released */ }
    this.drawing = { from: last || res, start: res };
    this.holdStart = res;
    app.mstart = { held: true, view: '3d' };
    if (navigator.vibrate) try { navigator.vibrate(12); } catch (er) { /* not allowed */ }
    app.renderCtx();
    this.drawOverlay();
  }
  cancelDraw() {
    clearTimeout(this.holdT);
    if (this.drawing || this.editEnd) {
      this.drawing = null; this.holdStart = null; this.preview = null; this.editEnd = null;
      this.app.mstart = null; this.app.rulerEdit = null;
      this.controls.enabled = true;
      this.app.render();
    }
  }
  move(e) {
    if (this.start && !this.start.moved && Math.hypot(e.clientX - this.start.x, e.clientY - this.start.y) > 7) { this.start.moved = true; if (!this.drawing) clearTimeout(this.holdT); }
    const app = this.app;
    if (this.editEnd) {
      if (!this.start.moved) return;
      const r = m.getItem(app.p, 'ru:' + this.editEnd.id);
      if (!r) return;
      const res = this.snap3(e.clientX, e.clientY, this.neighbor(r, this.editEnd.i));
      if (!res) return;
      this.editEnd.moved = true;
      app.rulerEdit = { id: r.id, i: this.editEnd.i, res };
      this.preview = null; this.holdStart = null;
      this.rebuild();
      this.showLabel(res);
      return;
    }
    if (this.drawing) {
      const res = this.snap3(e.clientX, e.clientY, this.drawing.from);
      if (res) { this.preview = { from: this.drawing.from, res }; this.drawOverlay(); }
      return;
    }
    if (!this.dragO) return;
    const { o, dx, dy } = this.dragO;
    const fp = this.floorPoint(e, o.z || 0);
    if (!fp) return;
    if (o.dev) {
      const sn = snapDevice(app.scene, o, fp.x + dx, fp.z + dy) || { x: fp.x + dx, y: fp.z + dy, rot: o.rot };
      app.dragTemp = { id: o.id, x: sn.x, y: sn.y, rot: sn.rot, guides: [] };
      this.rebuild();
      return;
    }
    const r = app.p.settings.snap !== false ? m.snapObject(app.p, app.scene, o, fp.x + dx, fp.z + dy, { grid: app.p.settings.grid || 0, tol: 3 }) : { x: fp.x + dx, y: fp.z + dy, guides: [] };
    app.dragTo(o, r.x, r.y, r.guides);
    this.rebuild();
  }
  // Electrical layer: plates on walls, discs on ceilings, grilles in floors (sizes are the real ones)
  addDevice(grp, o, ref, isSel, selCol) {
    const t = DEV[o.dev], mount = o.mount || t.mount;
    const hv = t.cat === 'hvac';
    const base = isSel ? selCol : o.dev === 'panel' ? '#8d969b' : hv ? '#5d6970' : isLight(o.dev) ? '#f3e6b0' : '#f4f3ee';
    const mat = this.mat(base, isLight(o.dev) && !isSel ? { emissive: col('#6b5a1d'), emissiveIntensity: 0.5 } : {});
    const add = (geo, y, x = 0, z = 0) => { const me = new THREE.Mesh(geo, mat); me.position.set(x, y, z); me.userData.ref = ref; grp.add(me); this.pick.push(me); return me; };
    if (mount === 'ceiling') {
      if (o.dev === 'fanlight') {
        add(new THREE.CylinderGeometry(4, 4, 6, 18), o.h - 3);
        for (let i = 0; i < 5; i++) { const b = add(new THREE.BoxGeometry(o.w / 2 - 4, 0.4, 5), o.h - 6); const a = (i * 2 * Math.PI) / 5; b.position.set(Math.cos(a) * o.w / 4, o.h - 6, Math.sin(a) * o.w / 4); b.rotation.y = -a; }
      } else if (o.dev === 'exhaust' || o.dev === 'whf') add(new THREE.BoxGeometry(o.w, o.h, o.d), o.h / 2);
      else add(new THREE.CylinderGeometry(o.w / 2, o.w / 2 * 0.85, o.h, 20), o.h / 2);
    } else if (mount === 'floor') {
      add(new THREE.BoxGeometry(o.w, 0.3, o.d), 0.2);
    } else {
      // plate on the wall face: local +z is its back; the front faces local -z after the turn
      add(new THREE.BoxGeometry(o.w, o.h, Math.max(0.3, Math.min(o.d, 0.6))), o.h / 2);
      if (o.dev === 'extlight' || o.dev === 'vanity') add(new THREE.BoxGeometry(o.w * 0.8, o.h * 0.6, o.d), o.h / 2, 0, 0);
    }
  }
  // what a dragged end snapped to, shown beside it
  showLabel(res) {
    if (!res.lbl) return;
    const sel = getComputedStyle(document.documentElement).getPropertyValue('--sel').trim() || '#DB540D';
    const sp = textSprite(res.lbl, '#15201A', 'rgba(250,251,248,0.95)', { border: sel });
    sp.position.set(res.pt[0], res.pt[2] + 9, res.pt[1]); sp.renderOrder = 13;
    this.overlay.add(sp);
    this.draw();
  }
  up(e, cancel) {
    const app = this.app;
    this.ptrs.delete(e.pointerId);
    clearTimeout(this.holdT);
    if (this.editEnd) {
      const ed = this.editEnd; this.editEnd = null; this.controls.enabled = true;
      const live = app.rulerEdit; app.rulerEdit = null;
      if (ed.moved && live && live.res && !cancel) {
        app.commit('Move ruler point', (p) => { m.getItem(p, 'ru:' + ed.id).pts[ed.i] = live.res.an; });
        app.rulerPick = { id: ed.id, i: ed.i };
        app.render();
      } else {
        if (!cancel) app.rulerPick = app.rulerPick && app.rulerPick.id === ed.id && app.rulerPick.i === ed.i ? null : { id: ed.id, i: ed.i };
        app.render();
      }
      return;
    }
    if (this.drawing) {
      const dr = this.drawing, pv = this.preview;
      this.drawing = null; this.holdStart = null; this.preview = null; app.mstart = null;
      this.controls.enabled = true;
      if (cancel) { app.render(); return; }
      const d = this.draft() || (app.mdraft = { view: '3d', ctx: null, pts: [] });
      if (pv && dist3(pv.res.pt, dr.start.pt) > 0.5) { if (!d.pts.length) d.pts.push(dr.start); d.pts.push(pv.res); }
      else d.pts.push(dr.start);
      this.afterPoint();
      return;
    }
    if (this.dragO) {
      const d = app.dragTemp;
      this.dragO = null; this.controls.enabled = true; app.dragTemp = null;
      if (d && !cancel) app.moveObject(d.id, d.x, d.y, d.rot); else this.rebuild();
      return;
    }
    if (!this.start || cancel) return;
    const moved = Math.hypot(e.clientX - this.start.x, e.clientY - this.start.y);
    if (moved > 6 || performance.now() - this.start.t > 600) return;
    if (this.tapTools(e.clientX, e.clientY)) return;
    // a size label: measure it
    this.rayAt(e.clientX, e.clientY);
    const lab = this.ray.intersectObjects(this.dimSprites || [], false)[0];
    if (lab) { const [ref, key] = lab.object.userData.dim.split('|'); app.openDim(ref, key); return; }
    const h = this.hit(e);
    const now = performance.now();
    const ref = h ? h.object.userData.ref : null;
    if (this.lastTap && now - this.lastTap.t < 320 && ref && ref.startsWith('rm:')) { this.lastTap = null; app.focusRoom(ref.slice(3)); return; }
    this.lastTap = { t: now };
    app.select(ref || null, { keepView: true });
  }
  tapTools(cx, cy) {
    const app = this.app, tool = app.tool === 'ruler' || app.tool === 'span';
    const d = this.draft();
    const end = this.endAt(cx, cy);
    if (end && !(tool && d && d.pts.length)) { app.rulerPick = { id: end.id, i: end.i }; app.select('ru:' + end.id, { keepView: true }); return true; }
    const pk = app.rulerPick;
    if (pk) {
      const r = m.getItem(app.p, 'ru:' + pk.id);
      if (r && r.view === '3d') {
        const res = this.snap3(cx, cy, this.neighbor(r, pk.i));
        if (res) { app.commit('Move ruler point', (p) => { m.getItem(p, 'ru:' + pk.id).pts[pk.i] = res.an; }); if (res.lbl) app.toast('Point moved to ' + res.lbl); }
        return true;
      }
      app.rulerPick = null;
    }
    if (!tool) return false;
    const last = d && d.pts.length ? d.pts[d.pts.length - 1] : null;
    if (!last && app.tool === 'ruler') {
      this.rayAt(cx, cy);
      const h = this.ray.intersectObjects(this.pick || [], false)[0];
      const ref = h && String(h.object.userData.ref || '');
      if (ref && ref.startsWith('ru:')) { app.select(ref, { keepView: true }); return true; }
    }
    const res = this.snap3(cx, cy, last);
    if (!res) { app.toast('Tap a floor, wall, ceiling, window or item'); return true; }
    if (last && dist3(last.pt, res.pt) < 1) { if (app.tool === 'span' && d.pts.length >= 2) app.finishDraft(); return true; }
    (d || (app.mdraft = { view: '3d', ctx: null, pts: [] })).pts.push(res);
    this.afterPoint();
    return true;
  }
  afterPoint() {
    const app = this.app, d = this.draft();
    if (app.tool === 'ruler' && d && d.pts.length >= 2) { app.finishDraft(); return; }
    app.render();
  }
  png() {
    this.draw();
    return new Promise((res) => this.renderer.domElement.toBlob(res, 'image/png'));
  }
}
