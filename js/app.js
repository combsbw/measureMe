// measureMe app controller: one shared project, every view derived from it.
import * as m from './model.js';
import { fmtFtIn } from './measure.js';
import { loadProject, saveProject, snapshot, persist, flush, listSnaps } from './store.js';
import { PlanView } from './plan.js';
import { ElevView, elevCtx } from './elev.js';
import { openKeypad, closeKeypad } from './keypad.js';
import { measureGuide, guideBox } from './guide.js';
import { locatorHtml } from './locator.js';
import { renderInspector, bindInspector } from './inspector.js';
import { openMenu, openVerifyList, openAddItem, checkUpdates, loadPhotos, confirmModal, mergeImport } from './sheets.js';
import { refreshRulerCache, newRulerId, rulerEnds, analyzeRuler, planPoint, elevFrame, elevPoint, point3, dist3, sameCtx } from './ruler.js';
import { initLists, openLists, closeLists, listsOpen, refreshLists } from './lists.js';
import { gcMedia } from './media.js';
import { mediaIds } from './listmodel.js';
import { renderElecHome, bindElec, openAddDevice } from './elecui.js';
import { isDevice, devicesOn, sortedCircuits, circuitColor, usesPower } from './elec.js';
import { gridChips, toggleGridPanel } from './grid.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const ICON = {
  back: '<svg class="ic" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  house: '<svg class="ic" viewBox="0 0 24 24"><path d="M3 11l9-7 9 7M5 10v10h14V10"/></svg>',
};

const PREFS_KEY = 'mm-ui';
const app = {
  p: null, scene: null, sel: null, room: null, view: 'plan', kp: null, dragTemp: null,
  tool: null, mdraft: null, mstart: null, mpreview: null, rulerEdit: null, rulerPick: null, calc: null, needSet: null,
  ui: { grid: { on: false, major: 12, minor: 6, minorOn: true }, color: 'status', elevWall: 'front', elevEdge: 0, objects: true, elecLinks: true, d3: { shell: true, roof: false, ceiling: false, labels: true }, theme: 'system' },
  sheet: 'peek', undo: [], redo: [], photos: [],
};
window.__mm = app;

function loadPrefs() {
  try { const u = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null'); if (u) app.ui = Object.assign(app.ui, u, { d3: Object.assign(app.ui.d3, u.d3 || {}) }); } catch (e) { /* defaults */ }
}
function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...app.ui, view: app.view })); } catch (e) { /* ignore */ } }
export function applyTheme() {
  const t = app.ui.theme;
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  else document.documentElement.removeAttribute('data-theme');
}

app.derive = () => { app.scene = m.derive(app.p); };

app.commit = (label, fn, opts = {}) => {
  const before = JSON.stringify(app.p);
  try {
    const r = fn(app.p);
    m.touch(app.p);
    app.undo.push({ label, data: before });
    if (app.undo.length > 80) app.undo.shift();
    app.redo = [];
    app.derive();
    refreshRulerCache(app.p, app.scene);
    saveProject(app.p);
    if (!opts.quiet) app.render();
    return r;
  } catch (e) {
    app.p = JSON.parse(before);
    app.derive();
    app.toast(e.message || String(e));
    app.render();
    return undefined;
  }
};
app.replaceProject = (p, label) => {
  app.undo.push({ label, data: JSON.stringify(app.p) });
  app.redo = [];
  app.p = m.migrate(p);
  if (app.sel && !m.getItem(p, app.sel)) app.sel = null;
  if (app.room && !p.rooms.find((r) => r.id === app.room)) app.room = null;
  app.derive(); saveProject(app.p, 0); app.render();
};
function undoRedo(from, to, verb) {
  const s = from.pop();
  if (!s) return;
  to.push({ label: s.label, data: JSON.stringify(app.p) });
  app.p = JSON.parse(s.data);
  if (app.sel && !m.getItem(app.p, app.sel)) app.sel = null;
  app.derive(); saveProject(app.p); app.render();
  app.toast(`${verb}: ${s.label}`);
}
app.doUndo = () => undoRedo(app.undo, app.redo, 'Undid');
app.doRedo = () => undoRedo(app.redo, app.undo, 'Redid');

/* ---------- selection and focus ---------- */
function refBox(ref) {
  const sc = app.scene;
  if (!ref || ref === 'house') return [-40, -40, sc.M.L + 40, sc.M.D + 40];
  const it = m.getItem(app.p, ref);
  if (!it) return null;
  const grow = (b, g) => [b[0] - g, b[1] - g, b[2] + g, b[3] + g];
  if (it.kind === 'room') return grow(sc.rooms.find((r) => r.ref === ref).g.bbox, 30);
  if (it.kind === 'opening') { const o = sc.openings.find((x) => x.ref === ref); return grow(m.bbox([o.a, o.b]), 90); }
  if (it.kind === 'structure') return grow(m.bbox(sc.structures.find((x) => x.ref === ref).corners), 60);
  if (it.kind === 'feature') { const f = sc.features.find((x) => x.ref === ref); return grow(sc.rooms.find((r) => r.item === f.room).g.bbox, 30); }
  if (it.kind === 'object') return grow(sc.objects.find((x) => x.ref === ref).box, isDevice(it) ? 110 : 70);
  if (it.kind === 'circuit') { const ds = devicesOn(app.p, it.id); return ds.length ? grow(m.bbox(ds.map((o) => [o.x, o.y])), 60) : null; }
  if (it.kind === 'ruler' && it.view === 'plan') { const E = rulerEnds(app, it); return grow(m.bbox(E.pts), 60); }
  return null;
}
app.select = (ref, opts = {}) => {
  if (ref && !m.getItem(app.p, ref)) ref = null;
  // adding items to a circuit: a tap on a device puts it on the circuit, or takes it off
  if (app.ui.ckPick && ref && ref.startsWith('ob:') && app.sel === 'ci:' + app.ui.ckPick) {
    const o = m.getItem(app.p, ref), cid = app.ui.ckPick;
    if (o && usesPower(o)) {
      const off = String(o.circuit || '') === cid;
      app.commit(off ? `Take off circuit ${cid}` : `Put on circuit ${cid}`, (pp) => { m.getItem(pp, ref).circuit = off ? '' : cid; });
      app.toast(`${o.name} ${off ? 'taken off' : 'put on'} circuit ${cid}`);
      return;
    }
  }
  if (app.ui.ckPick && ref !== 'ci:' + app.ui.ckPick) app.ui.ckPick = null;
  if (app.ui.epMove && ref) { app.ui.epMove = false; app.ui.epPick = null; }
  // a device just added pins itself once it is placed and something else is picked
  if (app.sel && app.sel !== ref && app.sel.startsWith('ob:')) {
    const prev = m.getItem(app.p, app.sel);
    if (prev && prev.fresh) { delete prev.fresh; prev.pinned = true; saveProject(app.p); }
  }
  if (ref && ref.startsWith('ci:') && app.view !== 'elec') { app.sel = ref; app.setView('elec'); return; }
  // Electric view: tapping empty floor with the schedule put away brings it back
  if (!ref && !app.sel && app.view === 'elec' && app.sheet === 'closed') app.sheet = 'peek';
  if (app.rulerPick && ref !== 'ru:' + app.rulerPick.id) app.rulerPick = null;
  app.sel = ref;
  if (ref) app.sheet = opts.full ? 'full' : app.sheet === 'full' ? 'full' : 'peek';
  if (ref && ref.startsWith('ft:') && opts.focus) { const r = m.featureRoom(app.p, ref.slice(3)); if (r) app.room = r.id; }
  if (ref && ref.startsWith('rm:') && opts.focus) app.room = ref.slice(3);
  if (ref && app.view === 'elev' && !opts.keepView) syncElevToSel();
  app.render();
  if (opts.fit && isPlanView()) { const bb = refBox(ref); if (bb) requestAnimationFrame(() => app.planView.fitBox(bb)); }
};
function syncElevToSel() {
  const it = m.getItem(app.p, app.sel);
  if (!it) return;
  if (it.kind === 'opening' && !app.room) app.ui.elevWall = it.wall;
  if (it.kind === 'feature') { const r = m.featureRoom(app.p, it.id); if (r) { app.room = r.id; app.ui.elevEdge = it.edge; } }
}
app.focusRoom = (id) => {
  app.room = id; app.sel = 'rm:' + id; app.ui.elevEdge = 0; app.sheet = 'peek';
  app.render();
  requestAnimationFrame(() => { const bb = refBox('rm:' + id); if (bb && isPlanView()) app.planView.fitBox(bb, 40); });
};
app.unfocus = () => {
  app.room = null; app.sel = null;
  app.render();
  requestAnimationFrame(() => app.planView.fitHouse());
};
const isPlanView = () => app.view === 'plan' || app.view === 'elec';
app.isPlanView = isPlanView;
app.setView = (v) => {
  app.view = v;
  // a half-drawn ruler belongs to the view it was started in
  if (app.mdraft && (app.mdraft.view === '3d') !== (v === '3d')) app.mdraft = null;
  app.mstart = null; app.mpreview = null;
  document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
  $('#plan').toggleAttribute('hidden', v !== 'plan' && v !== 'elec'); $('#elev').toggleAttribute('hidden', v !== 'elev'); $('#three').toggleAttribute('hidden', v !== '3d');
  document.body.classList.toggle('elec-view', v === 'elec');
  $('#btnAdd').setAttribute('aria-label', v === 'elec' ? 'Add a device' : 'Add an item');
  savePrefs();
  if (v === 'elev' && app.sel) syncElevToSel();
  if (v === '3d') ensure3D().then(() => app.render());
  else { app.render(); (v === 'elev' ? app.elevView : app.planView).pz.shown(); }
};
let v3promise = null;
function ensure3D() {
  if (app.view3d) return Promise.resolve(app.view3d);
  if (!v3promise) v3promise = import('./view3d.js').then(({ View3D }) => { app.view3d = new View3D($('#three'), app); app.view3d.init(); return app.view3d; })
    .catch((e) => { app.toast('3D could not start on this device: ' + e.message); throw e; });
  return v3promise;
}
app.ensure3D = ensure3D;

/* ---------- measuring ---------- */
const FREE = { w: 'Width', d: 'Depth', h: 'Height', z: 'Bottom above floor', offL: 'From left-end side wall', offB: 'From back side wall', offR: 'From right-end side wall', offF: 'From front side wall' };
function objRoomBox(o) {
  const r = o.room && app.scene.rooms.find((x) => x.item.id === o.room);
  return r ? r.g.bbox : [app.scene.M.ext, app.scene.M.ext, app.scene.M.L - app.scene.M.ext, app.scene.M.D - app.scene.M.ext];
}
function freeValue(o, key) {
  const bb = m.objBox(o), rb = objRoomBox(o);
  return { w: o.w, d: o.d, h: o.h, z: o.z || 0, offL: bb[0] - rb[0], offB: bb[1] - rb[1], offR: rb[2] - bb[2], offF: rb[3] - bb[3] }[key];
}
export function setObjectValue(p, o, key, v) {
  const bb = m.objBox(o), rb = objRoomBox(o);
  if (key === 'w' || key === 'd' || key === 'h' || key === 'z') { o[key] = v; m.syncObjDims(p, o); app.settle(p, o); return; }
  let x = o.x, y = o.y;
  if (key === 'offL') x += rb[0] + v - bb[0];
  else if (key === 'offB') y += rb[1] + v - bb[1];
  else if (key === 'offR') x += rb[2] - v - bb[2];
  else if (key === 'offF') y += rb[3] - v - bb[3];
  placeClear(p, o, x, y);
}
// opts.calc: measuring for a calculation (ruler ref). Keeps the calculation selected and
// "Save and next" walks through the rest of what it needs.
app.openDim = (ref, key, opts = {}) => {
  closeKeypad();
  const p = app.p, it = m.getItem(p, ref);
  if (!it) return;
  if (!opts.calc && app.sel && app.sel.startsWith('ru:') && app.needSet && app.needSet.has(ref + '|' + key)) opts = { calc: app.sel };
  const slot = m.slots(p, ref).find((s) => s.key === key);
  if (it.locked) { app.toast(`${it.name} is locked`, 'Unlock', () => app.unlock(ref)); return; }
  if (key.startsWith('gap:') && it.kind === 'object') { openGap(it, ref, key); return; }
  if (!slot) {
    if (it.kind !== 'object' || !FREE[key]) return;
    if (it.track && it.dims && it.dims[key]) return;
    app.kp = { ref, key }; app.render();
    openKeypad({
      eyebrow: it.name, title: FREE[key], plan: freeValue(it, key), current: null, locator: locatorHtml(app, ref, key), onPeek: (on, inset) => app.peekGuide(ref, key, on, inset),
      hint: key.startsWith('off') ? 'Sets the exact position. Distance from the room wall face to the nearest edge of the item.' : null,
      onSave: (v) => { app.kp = null; app.endPeek(); app.commit(`${it.name} ${FREE[key].toLowerCase()}`, (pp) => setObjectValue(pp, m.getItem(pp, ref), key, v)); },
      onClose: () => { app.kp = null; app.endPeek(); app.render(); },
    });
    return;
  }
  const calc = opts.calc && m.getItem(p, opts.calc) ? opts.calc : null;
  if (!calc && app.sel !== ref) app.sel = ref;
  app.kp = { ref, key };
  app.render();
  const d = it.dims[key];
  const nextKey = m.nextInItem(p, ref, key);
  const q = m.queue(p).filter((x) => !(x.ref === ref && x.key === key));
  const calcLeft = calc ? analyzeRuler(p, m.getItem(p, calc)).needs.filter((n) => !(n.ref === ref && n.key === key)).length : 0;
  const nd = calc && app.calc ? app.calc.needs.find((n) => n.ref === ref && n.key === key) : null;
  // room sizes: say whether the tape went wall to wall above the baseboard or on the floor between
  // baseboards; the plan and the stored value are wall to wall (drywall face to drywall face)
  const across = it.kind === 'room' && (/^e\d+$/.test(key) || (it.spans || []).some((x) => x.key === key));
  const bt = m.trimSpec(p).bt;
  const modes = across ? [
    { id: 'wall', label: 'Wall to wall', sub: 'Just above the baseboard, drywall to drywall', add: 0 },
    { id: 'base', label: 'Baseboard to baseboard', sub: `On the floor; adds ${fmtFtIn(2 * bt)} for the two baseboards`, add: 2 * bt, planNote: 'between baseboards', savedAs: 'wall to wall' },
  ] : null;
  openKeypad({
    modes, mode: app.ui.kpMode || 'wall', onMode: (md) => { app.ui.kpMode = md; },
    warnBeyond: d.plan != null ? Math.max(6, d.plan * 0.05) : null,
    eyebrow: (calc ? 'For ' + (m.getItem(p, calc).name || 'the calculation') + ' · ' : '') + it.name, title: slot.label,
    hint: [slot.hint ? slot.hint.replace(/([^.])$/, '$1.') : '', nd && nd.alt ? `Or measure “${nd.alt}” instead if that end is easier to reach.` : ''].filter(Boolean).join(' '),
    plan: d.plan, current: d.val, locator: locatorHtml(app, ref, key), suggest: sameAs(p, ref, key), onPeek: (on, inset) => app.peekGuide(ref, key, on, inset), canNext: calc ? calcLeft > 0 : !!(nextKey && nextKey !== key) || q.length > 0,
    footer: calc ? (calcLeft ? `${calcLeft} more after this for the calculation` : 'Last one the calculation needs') : slot.req ? null : 'Optional measurement',
    onSave: (v, { next, from, mode, typed }) => {
      app.kp = null; app.endPeek();
      const note = from ? 'Same as ' + from : mode === 'base' ? `Taped ${fmtFtIn(typed)} between baseboards; ${fmtFtIn(v - typed)} added for them` : undefined;
      app.commit(`${it.name}: ${slot.label}`, (pp) => { m.setMeasure(pp, ref, key, v, note); const d = m.getItem(pp, ref).dims[key]; if (!note) delete d.note; if (mode) d.how = mode; });
      const st = m.status(app.p, ref);
      if (calc) {
        const A = analyzeRuler(app.p, m.getItem(app.p, calc));
        if (next && A.needs[0]) { app.openDim(A.needs[0].ref, A.needs[0].key, { calc }); return; }
        app.toast(A.basis === 'verified' ? 'Calculation verified: ' + fmtFtIn(A.total) : `Saved ${fmtFtIn(v)} · now ≈ ${fmtFtIn(A.total)}, ${A.needs.length} plan value${A.needs.length > 1 ? 's' : ''} still used`);
        return;
      }
      if (next) {
        const nk = m.nextInItem(app.p, ref, key);
        if (nk && nk !== key) { app.openDim(ref, nk); return; }
        const nq = m.queue(app.p)[0];
        if (nq) { app.goMeasure(nq); return; }
      }
      if (st.state === 'complete' && st.total) app.toast(`${it.name}: key measurements in`, 'Lock in', () => app.lock(ref));
      else app.toast(`Saved ${fmtFtIn(v)}`);
    },
    onClear: () => { app.kp = null; app.endPeek(); app.commit(`Clear ${slot.label}`, (pp) => m.clearMeasure(pp, ref, key)); },
    onClose: () => { app.kp = null; app.endPeek(); app.render(); },
  });
};
// Show the line being measured on the big drawing: when the keypad shrinks to a bar (mode true,
// inset = bar height), or beside the docked keypad on a wide screen (mode 'dock', only if hidden).
// Switches to the plan or wall view that shows it if needed, and goes back when the keypad closes.
app.peekGuide = (ref, key, mode, inset = 0) => {
  if (!mode) { app.kpInset = 0; positionFabs(); return; }
  const g = measureGuide(app, ref, key, app.view === 'elev' ? elevCtx(app) : null);
  app.kpDock = mode === 'dock';
  app.kpInset = mode === 'dock' ? 0 : inset;
  positionFabs();
  if (!g || g.view === 'sketch') { if (mode !== 'dock') app.toast('This one is only in the keypad picture'); return; }
  const save = () => { if (!app.peekSaved) app.peekSaved = { view: app.view, room: app.room, edge: app.ui.elevEdge, wall: app.ui.elevWall }; };
  if (mode === 'dock') {
    // beside a docked keypad only bring it into view, never change views
    if (g.view !== app.view || (g.view === 'elev' && !sameCtx(g.ctx, elevCtx(app)))) return;
  } else if (g.view === 'plan' && !isPlanView()) { save(); app.setView('plan'); }
  else if (g.view === 'elev' && (app.view !== 'elev' || !sameCtx(g.ctx, elevCtx(app)))) {
    save();
    if (g.ctx.room != null) { app.room = g.ctx.room; app.ui.elevEdge = g.ctx.edge; } else { app.room = null; app.ui.elevWall = g.ctx.wall; }
    if (app.view === 'elev') app.render(); else app.setView('elev');
  }
  requestAnimationFrame(() => {
    const V = g.view === 'plan' ? app.planView : app.elevView, pz = V.pz;
    const bb = guideBox(g), gw = bb[2] - bb[0], gh = bb[3] - bb[1];
    if (mode === 'dock') { const vb = pz.visible(); if (bb[0] >= vb[0] && bb[2] <= vb[2] && bb[1] >= vb[1] && bb[3] <= vb[3] && Math.max(gw, gh) * pz.s > 30) return; }
    const pad = Math.max(36, Math.max(gw, gh) * 0.6);
    pz.fit([bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad], 24);
  });
};
app.endPeek = () => {
  app.kpInset = 0; app.kpDock = false;
  const sv = app.peekSaved;
  app.peekSaved = null;
  if (!sv) { positionFabs(); return; }
  app.room = sv.room; app.ui.elevEdge = sv.edge; app.ui.elevWall = sv.wall;
  if (app.view !== sv.view) app.setView(sv.view); else app.render();
};

// The gap from an item to the wall or item beside it: type it and the item moves to suit.
function posMeasured(o) { return o.track && o.dims && (m.isMeasured(o.dims.offL) || m.isMeasured(o.dims.offB)); }
function openGap(it, ref, key) {
  const dir = key.slice(4);
  const c = m.clearances(app.p, app.scene, it).find((x) => x.dir === dir);
  if (!c) return;
  if (posMeasured(it)) { app.toast('Its position is measured. Clear the position measurements to move it.'); return; }
  const what = c.target.kind === 'wall' ? 'the wall' : c.target.name;
  app.kp = { ref, key }; app.render();
  openKeypad({
    eyebrow: it.name, title: `Gap to ${c.target.kind === 'wall' ? 'the wall' : c.target.name}`, plan: c.gap, planLabel: 'Now', current: null,
    locator: locatorHtml(app, ref, key), onPeek: (on, inset) => app.peekGuide(ref, key, on, inset),
    hint: `${c.target.kind === 'wall' ? c.target.name : c.target.name} stays put; ${it.name} moves to make the gap.`,
    onSave: (v) => {
      app.kp = null; app.endPeek();
      app.commit(`${it.name}: gap to ${what}`, (pp) => {
        const o = m.getItem(pp, ref);
        const cc = m.clearances(pp, m.derive(pp), o).find((x) => x.dir === dir) || c;
        moveBy(pp, o, cc.n, cc.gap - v);
      });
    },
    onClose: () => { app.kp = null; app.endPeek(); app.render(); },
  });
}
function moveBy(p, o, n, d) { placeClear(p, o, o.x + n[0] * d, o.y + n[1] * d); }
// One-tap placement: N/S/E/W push to what is that way (back, front, left end, right end on the plan),
// corners push both ways, C centers between what is around it, 'wall' and 'window' center on the
// wall it is nearest (and pushes it there), on the wall itself or on a window in it.
const PLACE = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };
const PLACE_LABEL = { N: 'Move to the back', S: 'Move to the front', W: 'Move to the left end', E: 'Move to the right end', NW: 'Move into the back left corner', NE: 'Move into the back right corner', SW: 'Move into the front left corner', SE: 'Move into the front right corner', C: 'Center between what is around it', wall: 'Center in the wall space', window: 'Center on the window' };
app.placeItem = (ref, how) => {
  const it = m.getItem(app.p, ref);
  if (!it) return;
  if (it.locked) { app.toast(`${it.name} is locked`); return; }
  if (it.pinned) { app.pinnedToast(ref); return; }
  if (posMeasured(it)) { app.toast('Its position is measured. Clear the position measurements to move it.'); return; }
  const before = app.undo.length;
  app.commit(PLACE_LABEL[how] || 'Place item', (pp) => {
    const o = m.getItem(pp, ref), sc = m.derive(pp);
    const gaps = () => m.clearances(pp, sc, o);
    const toward = (cl, v) => cl.find((c) => c.n[0] * v[0] + c.n[1] * v[1] > 0.7);
    const push = (k) => {
      const c = toward(gaps(), PLACE[k]);
      if (!c) throw new Error('Nothing that way to move it to');
      const d = c.gap - (c.target.kind === 'wall' ? m.wallStop(pp, o) : 0);
      if (d > 0) moveBy(pp, o, c.n, d);
    };
    const center = (a, b) => {
      const cl = gaps(), ca = toward(cl, PLACE[a]), cb = toward(cl, PLACE[b]);
      if (!ca || !cb) return false;
      moveBy(pp, o, cb.n, (cb.gap - ca.gap) / 2);
      return true;
    };
    if (PLACE[how]) push(how);
    else if (/^[NS][EW]$/.test(how)) { push(how[0]); push(how[1]); }
    else if (how === 'C') { const a = center('W', 'E'), b = center('N', 'S'); if (!a && !b) throw new Error('Nothing around it to center between'); }
    else if (how === 'wall' || how === 'window') {
      const w = gaps().filter((c) => c.target.kind === 'wall').sort((a, b) => a.gap - b.gap)[0];
      if (!w) throw new Error('No wall near it');
      const d = w.gap - m.wallStop(pp, o);
      if (d > 0) moveBy(pp, o, w.n, d);
      const r = sc.rooms.find((x) => x.ref === w.target.ref), e = r && r.g.edges[w.target.e];
      if (!e) return;
      const tc = (o.x - e.a[0]) * e.u[0] + (o.y - e.a[1]) * e.u[1];
      // centered in the wall space it stands in: between a doorway's casing and the corner, not
      // the whole side of the room
      const along = m.objCorners(o).map((c) => (c[0] - e.a[0]) * e.u[0] + (c[1] - e.a[1]) * e.u[1]);
      let goal = m.wallCenter(pp, sc, e, tc, Math.max(...along) - Math.min(...along));
      if (how === 'window') {
        const holes = m.holesOnEdge(sc, e, sc.M.ext);
        const pool = holes.filter((h) => h.kind === 'window').length ? holes.filter((h) => h.kind === 'window') : holes;
        if (!pool.length) throw new Error('No window on that wall');
        goal = pool.map((h) => (h.t0 + h.t1) / 2).sort((a, b) => Math.abs(a - tc) - Math.abs(b - tc))[0];
      }
      moveBy(pp, o, e.u, goal - tc);
    }
  });
  if (app.undo.length > before) app.toast(PLACE_LABEL[how] || 'Moved', 'Undo', () => app.doUndo());
};

// Measured values of this size on matching items (same window, same door, other rooms' ceilings)
function sameAs(p, ref, key) {
  if (!m.sizeKeys(p, ref).includes(key)) return [];
  const nat = (a, b) => a.localeCompare(b, undefined, { numeric: true });
  return m.copySuggestions(p, ref, key).map((g) => {
    const names = g.names.slice().sort(nat);
    return { v: g.v, label: names.length > 3 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ') };
  });
}
app.goMeasure = (q) => {
  const it = m.getItem(app.p, q.ref);
  let room = null;
  if (it.kind === 'room') room = it.id;
  else if (it.kind === 'feature') { const r = m.featureRoom(app.p, it.id); room = r && r.id; }
  else if (it.kind === 'object') room = it.room;
  app.room = room;
  app.sel = q.ref;
  if (app.view !== 'plan' && app.view !== 'elev') app.setView('plan');
  app.render();
  requestAnimationFrame(() => { const bb = refBox(q.ref); if (bb && app.view === 'plan') app.planView.fitBox(bb, 50); app.openDim(q.ref, q.key); });
};
app.measureNext = () => {
  const q = m.queue(app.p)[0];
  if (!q) { app.toast('All key measurements are in. The rest are optional.'); return; }
  app.goMeasure(q);
};
app.lock = (ref) => app.commit('Lock in', (p) => m.setLock(p, ref, true));
app.unlock = async (ref) => {
  const it = m.getItem(app.p, ref);
  if (await confirmModal(`Unlock ${it.name}?`, 'Its measurements can be changed again. The history of each value is kept.', 'Unlock')) app.commit('Unlock', (p) => m.setLock(p, ref, false));
};
/* ---------- rulers and spans ---------- */
const TOOL_TIPS = {
  ruler: 'Tap the start, then the end. Or press and hold, drag, and let go.',
  span: 'Tap each point in order, then Finish. Press and hold to drag a leg.',
};
app.setTool = (t) => {
  app.tool = t && app.tool === t ? null : t;
  app.mdraft = null; app.mstart = null; app.mpreview = null; app.rulerPick = null;
  if (app.tool) app.toast(app.view === '3d' ? TOOL_TIPS[app.tool] + ' Points snap to corners, windows, doors and items.' : TOOL_TIPS[app.tool]);
  app.render();
};
app.undoPoint = () => { if (app.mdraft && app.mdraft.pts.length) { app.mdraft.pts.pop(); if (!app.mdraft.pts.length && !app.mdraft.replace) app.mdraft = null; app.render(); } };
app.cancelDraft = () => { const rep = app.mdraft && app.mdraft.replace; app.mdraft = null; if (rep) app.setTool(null); else app.render(); };
app.finishDraft = () => {
  const d = app.mdraft;
  if (!d) return;
  const pts = [];
  for (const r of d.pts) if (!pts.length || dist3(pts[pts.length - 1].pt, r.pt) >= 0.25) pts.push(r);
  if (pts.length < 2) { app.toast('Add at least two points'); return; }
  const span = app.tool === 'span';
  app.mdraft = null;
  if (d.replace) {
    app.commit('Change span points', (p) => { const r = m.getItem(p, 'ru:' + d.replace); r.pts = pts.map((x) => x.an); });
    app.tool = null;
    app.select('ru:' + d.replace, { keepView: true });
    return;
  }
  $('#toast').hidden = true;
  app.addRuler(d.view, d.ctx, pts.map((x) => x.an));
  if (span) { app.tool = null; app.render(); }
};
// Continue an existing ruler or span: its points become the draft.
app.extendRuler = (ref) => {
  const r = m.getItem(app.p, ref);
  if (!r) return;
  let toRes;
  if (r.view === 'plan') toRes = (an) => ({ pt: planPoint(app.scene, an), an });
  else if (r.view === '3d') toRes = (an) => ({ pt: point3(app.scene, an), an });
  else { const F = elevFrame(app.scene, r.ctx); toRes = (an) => { const q = elevPoint(F, an); return { pt: [F.X(q[0]), q[1]], an }; }; }
  app.tool = 'span';
  app.mdraft = { view: r.view, ctx: r.ctx, pts: r.pts.map(toRes), replace: r.id };
  app.sel = null;
  app.toast('Tap more points, then Finish');
  app.render();
};
app.addRuler = (view, ctx, pts) => {
  const id = newRulerId();
  app.commit(pts.length > 2 ? 'Add span' : 'Add ruler', (p) => {
    p.rulers = p.rulers || [];
    p.settings.showRulers = true;
    p.rulers.push({ id, kind: 'ruler', name: '', view, ctx: ctx || null, pts, hidden: false, created: new Date().toISOString() });
  });
  app.sel = 'ru:' + id;
  app.render();
};
app.deleteRuler = (ref) => { if (app.rulerPick && 'ru:' + app.rulerPick.id === ref) app.rulerPick = null; app.commit('Delete ruler', (p) => { p.rulers = p.rulers.filter((r) => 'ru:' + r.id !== ref); }); if (app.sel === ref) app.select(null); };
app.measureCalc = (ref) => {
  const r = m.getItem(app.p, ref);
  if (!r) return;
  const A = analyzeRuler(app.p, r);
  if (!A.needs.length) { app.toast(A.loose.length ? 'Snap the loose points to something first' : 'Nothing left to measure'); return; }
  app.openDim(A.needs[0].ref, A.needs[0].key, { calc: ref });
};

// No overlap (Settings, on unless turned off): items stop at walls, trim and other items
// instead of passing into them, and slide along them.
app.noOverlap = () => app.p.settings.noOverlap !== false;
app.dragTo = (o, x, y, guides) => {
  let blocked = null;
  if (app.noOverlap()) {
    const prev = app.dragTemp && app.dragTemp.id === o.id ? app.dragTemp : o;
    if (!app.dragTemp || !app.dragObs || app.dragObs.id !== o.id) app.dragObs = { id: o.id, obs: m.obstacles(app.p, app.scene, o) };
    const r = m.moveClear(app.p, app.scene, Object.assign({}, o, { x: prev.x, y: prev.y }), x, y, { obs: app.dragObs.obs });
    blocked = r.blocked && Math.hypot(r.x - x, r.y - y) > 0.25 ? r.blocked : null;
    x = r.x; y = r.y;
  }
  app.dragTemp = { id: o.id, x, y, guides: blocked ? [] : guides, blocked };
};
// Inside a change: move an item toward (x, y), stopping at what is in the way (when on).
function placeClear(p, o, x, y) {
  if (app.noOverlap()) { const r = m.moveClear(p, m.derive(p), o, x, y); x = r.x; y = r.y; }
  o.x = Math.round(x * 16) / 16; o.y = Math.round(y * 16) / 16;
  const r = m.roomOfPoint(p, [o.x, o.y]);
  o.room = r ? r.id : o.room;
  m.syncObjDims(p, o);
}
app.placeClear = placeClear;
// after a turn or a new size
app.settle = (p, o) => { if (app.noOverlap() && m.settleInPlace(p, m.derive(p), o) === 'moved') { const r = m.roomOfPoint(p, [o.x, o.y]); o.room = r ? r.id : o.room; m.syncObjDims(p, o); app.toast('Moved a little so it does not overlap'); } };
app.moveObject = (id, x, y, rot) => {
  app.dragObs = null;
  app.commit('Move item', (p) => {
    const o = p.objects.find((q) => q.id === id);
    o.x = Math.round(x * 16) / 16; o.y = Math.round(y * 16) / 16;
    if (rot != null) o.rot = rot;
    const r = m.roomOfPoint(p, [o.x, o.y]);
    // a wall device sits in the wall line, so keep its room unless it clearly moved into another
    o.room = r ? r.id : isDevice(o) && (o.mount || 'wall') !== 'ext' ? o.room : null;
    m.syncObjDims(p, o);
  });
};

// Pinned items do not move by drag or one-tap placement; offer to unpin.
app.pinnedToast = (ref) => {
  const it = m.getItem(app.p, ref);
  app.toast(`${it ? it.name : 'This item'} is pinned in place`, 'Unpin', () => app.commit('Unpin', (p) => { const o = m.getItem(p, ref); if (o) o.pinned = false; }));
};

/* ---------- chrome ---------- */
app.toast = (msg, action, fn) => {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  clearTimeout(app.toastT);
  app.toastT = setTimeout(() => { t.hidden = true; }, action ? 6000 : 2600);
};
app.insets = () => {
  const kb = app.kpInset || 0;
  // a docked keypad covers the right of the drawing when no details panel is open
  const right = app.kpDock && document.body.classList.contains('no-sel') ? 400 : 0;
  const sh = $('#sheet');
  if (sh.hidden || window.innerWidth >= 960) return { top: 0, bottom: kb, right };
  const stage = $('#stage').getBoundingClientRect();
  const r = sh.getBoundingClientRect();
  return { top: 0, bottom: Math.max(kb, stage.bottom - r.top), right };
};

function renderCtx() {
  const bar = $('#ctxbar');
  const p = app.p;
  let h = '';
  const room = app.room && p.rooms.find((r) => r.id === app.room);
  if (room) h += `<button class="chip back" data-c="unfocus">${ICON.back}House</button><span class="chip crumb">${esc(room.name)}</span><span class="ctx-sep"></span>`;
  const rulersChip = `<button class="chip" data-c="rulers" aria-pressed="${p.settings.showRulers !== false}">Rulers</button>`;
  // Lights: hide lights, fans and ceiling devices and keep receptacles, switches and vents
  const lightsChip = `<button class="chip" data-c="lights" aria-pressed="${p.settings.showLights !== false}">Lights</button>`;
  const elecChip = `<button class="chip" data-c="devices" aria-pressed="${!!p.settings.showDevices}">Electrical</button>` + (p.settings.showDevices ? lightsChip : '');
  const onStyle = 'style="background:var(--accent);color:var(--accent-ink);border-color:var(--accent);font-weight:600"';
  const pk = app.rulerPick && m.getItem(p, 'ru:' + app.rulerPick.id);
  if (pk) {
    const n = app.rulerPick.i, last = pk.pts.length - 1;
    h += `<span class="chip" ${onStyle}>${n === 0 ? 'Start' : n === last ? 'End' : 'Point ' + (n + 1)} picked: drag it, or tap its new spot</span><button class="chip" data-c="pick-done">Done</button><span class="ctx-sep"></span>`;
  }
  if (app.tool) {
    const d = app.mdraft, n = d ? d.pts.length : 0;
    const on = 'style="background:var(--accent);color:var(--accent-ink);border-color:var(--accent);font-weight:600"';
    const holding = app.mstart && app.mstart.held;
    if (app.tool === 'ruler') h += `<span class="chip" ${on}>${holding ? 'Drag to the end, then let go' : n ? 'Tap the end point' : 'Ruler on'}</span>${n ? '<button class="chip" data-c="draft-cancel">Cancel</button>' : ''}<button class="chip" data-c="tool-off">Done</button>`;
    else {
      let tot = 0;
      for (let i = 1; i < n; i++) tot += dist3(d.pts[i - 1].pt, d.pts[i].pt);
      h += `<span class="chip" ${on}>${n ? `${n} point${n > 1 ? 's' : ''}${n > 1 ? ' · ' + fmtFtIn(tot) : ''}` : 'Span: tap the first point'}</span>`;
      if (n) h += '<button class="chip" data-c="draft-undo">Undo point</button>';
      if (n >= 2) h += '<button class="chip" data-c="draft-finish" style="border-color:var(--ink);font-weight:600">Finish</button>';
      h += `<button class="chip" data-c="${n ? 'draft-cancel' : 'tool-off'}">Cancel</button>`;
    }
    h += '<span class="ctx-sep"></span>';
  }
  if (app.view === 'elec' && app.ui.ckPick && app.sel === 'ci:' + app.ui.ckPick) {
    h += `<span class="chip" ${onStyle}>Tap items to put them on circuit ${esc(app.ui.ckPick)} or take them off</span><button class="chip" data-c="ck-done">Done</button><span class="ctx-sep"></span>`;
  }
  if (app.view === 'elec') {
    // trace one circuit at a time; the chips are the panel schedule in short
    const cur = app.sel && app.sel.startsWith('ci:') ? app.sel.slice(3) : null;
    h += `<button class="chip" data-c="ckt" data-v="" aria-pressed="${!cur}">All circuits</button>`;
    h += sortedCircuits(p).map((c) => `<button class="chip ckt-chip" data-c="ckt" data-v="${esc(c.id)}" aria-pressed="${cur === String(c.id)}" title="${esc(c.name)}"><i class="cdot" style="background:${circuitColor(c.id)}"></i>${esc(c.id)}</button>`).join('');
    h += `<span class="ctx-sep"></span>`+ lightsChip + `<button class="chip" data-c="links" aria-pressed="${app.ui.elecLinks !== false}">Switch legs</button><button class="chip" data-c="objects" aria-pressed="${app.ui.objects !== false}">Items</button>` + rulersChip + gridChips(app);
  } else if (app.view === 'plan') {
    h += `<button class="chip" data-c="color" data-v="status" aria-pressed="${app.ui.color === 'status'}">Status</button><button class="chip" data-c="color" data-v="finish" aria-pressed="${app.ui.color === 'finish'}">Colors</button>`;
    h += `<button class="chip" data-c="objects" aria-pressed="${app.ui.objects !== false}">Items</button>` + elecChip + rulersChip + gridChips(app);
    if (room) h += `<span class="ctx-sep"></span><button class="chip" data-c="view" data-v="elev">Walls</button><button class="chip" data-c="view" data-v="3d">3D</button>`;
  } else if (app.view === 'elev') {
    if (room) {
      const g = app.scene.rooms.find((r) => r.item.id === room.id).g;
      h += `<span class="ctx-label">Wall</span>` + g.edges.map((e) => `<button class="chip" data-c="edge" data-v="${e.i}" aria-pressed="${app.ui.elevEdge === e.i}">${e.i + 1} · ${m.sideName(e.n)}${e.type === 'open' ? ' (open)' : ''}</button>`).join('');
    } else {
      h += `<span class="ctx-label">Seen from outside</span>` + [['front', 'Front'], ['right', 'Right end'], ['back', 'Back'], ['left', 'Left end']].map(([w, n]) => `<button class="chip" data-c="wall" data-v="${w}" aria-pressed="${app.ui.elevWall === w}">${n}</button>`).join('');
    }
    h += '<span class="ctx-sep"></span>' + elecChip + rulersChip + gridChips(app);
  } else {
    const d = app.ui.d3;
    if (!room) h += `<button class="chip" data-c="d3" data-v="shell" aria-pressed="${d.shell}">Siding</button><button class="chip" data-c="d3" data-v="roof" aria-pressed="${d.roof}">Roof</button>`;
    h += `<button class="chip" data-c="d3" data-v="dims" aria-pressed="${!!d.dims}">Sizes</button><button class="chip" data-c="d3" data-v="ceiling" aria-pressed="${d.ceiling}">Ceiling</button><button class="chip" data-c="d3" data-v="labels" aria-pressed="${d.labels}">Labels</button>`;
    h += elecChip + `<span class="ctx-sep"></span><button class="chip" data-c="top">Top view</button><button class="chip" data-c="angle">Angled</button>` + rulersChip + gridChips(app);
  }
  bar.innerHTML = h;
  const pr = bar.querySelector('[data-c="edge"][aria-pressed="true"],[data-c="wall"][aria-pressed="true"],[data-c="ckt"][aria-pressed="true"]');
  if (pr) bar.scrollLeft = Math.max(0, pr.offsetLeft - bar.clientWidth / 2 + pr.offsetWidth / 2);
}

app.renderCtx = () => renderCtx();
function renderProgress() {
  const t = m.totals(app.p);
  $('#progNum').textContent = `${t.done}/${t.dims}`;
  $('#progBar').style.width = (t.dims ? (t.done / t.dims) * 100 : 0) + '%';
  $('#btnProgress').setAttribute('aria-label', `${t.done} of ${t.dims} key measurements done, ${t.locked} items locked`);
}

function renderSheet() {
  const sh = $('#sheet');
  let ref = app.sel || (app.room ? 'rm:' + app.room : null);
  // the Electric view with nothing picked: the panel schedule and tools
  const home = app.view === 'elec' && (!ref || !m.getItem(app.p, ref) || ref.startsWith('rm:'));
  if (home) ref = app.sheet === 'closed' ? null : 'elec:home';
  document.body.classList.toggle('no-sel', !ref);
  if (!ref || (!home && !m.getItem(app.p, ref))) { sh.hidden = true; positionFabs(); return; }
  sh.hidden = false;
  sh.classList.toggle('peek', app.sheet === 'peek');
  const keep = app.sheet === 'peek' || app.lastSheetRef !== ref ? 0 : $('#sheetBody').scrollTop;
  app.lastSheetRef = ref;
  const ae = document.activeElement;
  // do not redraw under a calculator field being typed in
  if (home && ae && ae.dataset && ae.dataset.ec && $('#sheetBody').contains(ae)) { positionFabs(); return; }
  $('#sheetBody').innerHTML = home ? renderElecHome(app) : renderInspector(app, ref);
  $('#sheetBody').scrollTop = keep;
  positionFabs();
}
function positionFabs() {
  const ins = app.insets();
  $('#fabs').style.bottom = (ins.bottom + 14) + 'px';
  $('#fabsL').style.bottom = (ins.bottom + 14) + 'px';
  for (const [id, t] of [['#btnRuler', 'ruler'], ['#btnSpan', 'span']]) {
    const b = $(id);
    b.classList.toggle('on', app.tool === t);
    b.setAttribute('aria-pressed', String(app.tool === t));
  }
  $('#btnUndo').disabled = !app.undo.length;
  $('#btnRedo').disabled = !app.redo.length;
}

function updateCalc() {
  const r = app.sel && app.sel.startsWith('ru:') ? m.getItem(app.p, app.sel) : null;
  if (!r) { app.calc = null; app.needSet = null; return; }
  const A = analyzeRuler(app.p, r);
  app.calc = Object.assign({ id: r.id }, A);
  app.needSet = new Set(A.needs.map((n) => n.ref + '|' + n.key));
}
app.render = () => {
  if (!app.p) return;
  if (!app.scene) app.derive();
  updateCalc();
  renderProgress();
  renderCtx();
  renderSheet();
  if (isPlanView()) app.planView.render();
  else if (app.view === 'elev') app.elevView.render();
  else if (app.view3d) app.view3d.rebuild();
  savePrefs();
  refreshLists();
};
app.openLists = (opt) => openLists(opt);
app.mergeImport = (data, name, opt) => mergeImport(app, data, name, opt);
app.closeLists = () => closeLists();

/* ---------- sheet gestures ---------- */
function bindSheet() {
  const grip = $('#sheetGrip');
  let y0 = null, moved = false;
  grip.addEventListener('pointerdown', (e) => { y0 = e.clientY; moved = false; grip.setPointerCapture(e.pointerId); });
  grip.addEventListener('pointermove', (e) => { if (y0 != null && Math.abs(e.clientY - y0) > 12) moved = true; });
  grip.addEventListener('pointerup', (e) => {
    if (y0 == null) return;
    const dy = e.clientY - y0; y0 = null;
    if (!moved) app.sheet = app.sheet === 'peek' ? 'full' : 'peek';
    else if (dy < -30) app.sheet = 'full';
    else if (dy > 30) { if (app.sheet === 'full') app.sheet = 'peek'; else if (app.view === 'elec' && !app.sel) app.sheet = 'closed'; else { app.sel = null; if (app.room) app.unfocus(); } }
    app.render();
  });
}

/* ---------- boot ---------- */
async function fetchSeed() {
  const r = await fetch('data/seed.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('Could not load the starting plan');
  return r.json();
}
app.fetchSeed = fetchSeed;

async function boot() {
  loadPrefs(); applyTheme();
  let p = await loadProject();
  if (!p || p.schema !== m.SCHEMA) {
    p = await fetchSeed();
    p.meta.created = new Date().toISOString();
    await saveProject(p, 0);
    snapshot(p, 'Starting plan').catch(() => {});
  }
  app.p = m.migrate(p);
  app.derive();
  app.planView = new PlanView($('#plan'), app);
  app.elevView = new ElevView($('#elev'), app);
  bindInspector(app, $('#sheetBody'));
  bindElec(app, $('#sheetBody'));
  bindSheet();
  initLists(app);

  $('#ctxbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    const c = b.dataset.c, v = b.dataset.v;
    if (c === 'unfocus') app.unfocus();
    else if (c === 'color') { app.ui.color = v; app.render(); }
    else if (c === 'objects') { app.ui.objects = app.ui.objects === false; app.render(); }
    else if (c === 'view') app.setView(v);
    else if (c === 'edge') { app.ui.elevEdge = +v; if (app.mdraft && app.mdraft.view === 'elev') app.mdraft = null; app.render(); }
    else if (c === 'wall') { app.ui.elevWall = v; if (app.mdraft && app.mdraft.view === 'elev') app.mdraft = null; app.render(); }
    else if (c === 'draft-undo') app.undoPoint();
    else if (c === 'draft-finish') app.finishDraft();
    else if (c === 'draft-cancel') app.cancelDraft();
    else if (c === 'ckt') { if (v) app.select('ci:' + v, { fit: false }); else app.select(null); }
    else if (c === 'links') { app.ui.elecLinks = app.ui.elecLinks === false; app.render(); }
    else if (c === 'ck-done') { app.ui.ckPick = null; app.render(); }
    else if (c === 'lights') app.commit(app.p.settings.showLights !== false ? 'Hide lights' : 'Show lights', (pp) => { pp.settings.showLights = pp.settings.showLights === false; });
    else if (c === 'grid') { const on = !(app.ui.grid && app.ui.grid.on); app.ui.grid = Object.assign({}, app.ui.grid, { on }); if (!on) { const gp = document.getElementById('gridPanel'); if (gp) gp.remove(); } app.render(); }
    else if (c === 'grid-set') toggleGridPanel(app);
    else if (c === 'devices') app.commit(app.p.settings.showDevices ? 'Hide electrical' : 'Show electrical', (pp) => { pp.settings.showDevices = !pp.settings.showDevices; });
    else if (c === 'rulers') app.commit((app.p.settings.showRulers !== false) ? 'Hide rulers' : 'Show rulers', (pp) => { pp.settings.showRulers = pp.settings.showRulers === false; });
    else if (c === 'tool-off') app.setTool(null);
    else if (c === 'pick-done') { app.rulerPick = null; app.render(); }
    else if (c === 'd3') { app.ui.d3[v] = !app.ui.d3[v]; app.render(); }
    else if (c === 'top') app.view3d && app.view3d.fit(true);
    else if (c === 'angle') app.view3d && app.view3d.fit(false);
  });
  document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => app.setView(b.dataset.view)));
  $('#btnMenu').addEventListener('click', () => openMenu(app));
  $('#btnProgress').addEventListener('click', () => openVerifyList(app));
  $('#btnAdd').addEventListener('click', () => (app.view === 'elec' ? openAddDevice(app) : openAddItem(app)));
  $('#btnRuler').addEventListener('click', () => app.setTool('ruler'));
  $('#btnSpan').addEventListener('click', () => app.setTool('span'));
  $('#btnUndo').addEventListener('click', () => app.doUndo());
  $('#btnRedo').addEventListener('click', () => app.doRedo());
  $('#btnFit').addEventListener('click', () => {
    if (isPlanView()) { const bb = app.room ? refBox('rm:' + app.room) : null; if (bb) app.planView.fitBox(bb, 40); else app.planView.fitHouse(); }
    else if (app.view === 'elev') app.elevView.fit();
    else app.view3d && app.view3d.fit();
  });
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('.modal, .lightbox')) return;
    if (e.target.closest && e.target.closest('input,textarea,select,.drawer')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) app.doRedo(); else app.doUndo(); }
    else if (e.key === 'Escape' && listsOpen()) closeLists();
    else if (e.key === 'l' && !mod) { if (listsOpen()) closeLists(); else openLists(); }
    else if (e.key === 'Escape' && app.rulerPick) { app.rulerPick = null; app.render(); }
    else if (e.key === 'Escape') { if (app.mdraft) app.cancelDraft(); else if (app.tool) app.setTool(null); else if (app.sel) app.select(null); else if (app.room) app.unfocus(); }
    else if (e.key === 'Enter' && app.mdraft) app.finishDraft();
    else if (e.key === 'r' && !mod) app.setTool('ruler');
    else if (e.key === 'c' && !mod) app.setTool('span');
    else if ((e.key === 'Delete' || e.key === 'Backspace') && app.sel && app.sel.startsWith('ru:')) app.deleteRuler(app.sel);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && app.sel && app.sel.startsWith('ob:')) {
      const o = m.getItem(app.p, app.sel);
      if (o && !o.locked && !o.track && !o.pinned) { app.commit('Delete item', (p) => { p.objects = p.objects.filter((x) => x.id !== o.id); }); app.select(null); }
    }
  });
  window.addEventListener('resize', () => { app.render(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush().catch(() => {}); });

  const saved = (() => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}').view; } catch (e) { return null; } })();
  app.setView(saved === 'elev' || saved === '3d' || saved === 'elec' ? saved : 'plan');
  requestAnimationFrame(() => { app.planView.fitHouse(); app.render(); });
  // a view keeps its scale and center when the screen turns or resizes
  window.addEventListener('resize', () => { if (isPlanView()) app.planView.pz.apply(); else if (app.view === 'elev') app.elevView.pz.apply(); });
  persist();
  loadPhotos(app);
  setTimeout(cleanMedia, 5000);
  registerSW();
  if (navigator.onLine) setTimeout(() => checkUpdates(app, true), 1500);
}

// Photos on list lines live in their own store. Drop the ones nothing points at any more:
// not the plan, not a saved snapshot (so restoring one keeps its photos), not the undo history.
async function cleanMedia() {
  try {
    const keep = mediaIds(app.p.lists);
    for (const s of await listSnaps()) for (const id of mediaIds(s.data && s.data.lists)) keep.add(id);
    for (const u of [...app.undo, ...app.redo]) { try { for (const id of mediaIds(JSON.parse(u.data).lists)) keep.add(id); } catch (e) { /* skip */ } }
    await gcMedia(keep);
  } catch (e) { /* not important */ }
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const ask = (w) => app.toast('A new version of measureMe is ready', 'Reload', () => w.postMessage('skipWaiting'));
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); });
    });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; flush().finally(() => location.reload()); } });
}

boot().catch((e) => {
  console.error(e);
  document.getElementById('stage').innerHTML = `<p style="padding:24px">measureMe could not start: ${esc(e.message)}</p>`;
});
