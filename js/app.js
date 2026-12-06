// measureMe app controller: one shared project, every view derived from it.
import * as m from './model.js';
import { fmtFtIn } from './measure.js';
import { loadProject, saveProject, snapshot, persist, flush, listSnaps } from './store.js';
import { PlanView } from './plan.js';
import { ElevView } from './elev.js';
import { openKeypad } from './keypad.js';
import { locatorHtml } from './locator.js';
import { renderInspector, bindInspector } from './inspector.js';
import { openMenu, openVerifyList, openAddItem, checkUpdates, loadPhotos, confirmModal } from './sheets.js';
import { refreshRulerCache, newRulerId, rulerEnds, analyzeRuler, planPoint, elevFrame, elevPoint, point3, dist3 } from './ruler.js';
import { initLists, openLists, closeLists, listsOpen, refreshLists } from './lists.js';
import { gcMedia } from './media.js';
import { mediaIds } from './listmodel.js';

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
  ui: { color: 'status', elevWall: 'front', elevEdge: 0, objects: true, d3: { shell: true, roof: false, ceiling: false, labels: true }, theme: 'system' },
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
  if (it.kind === 'object') return grow(sc.objects.find((x) => x.ref === ref).box, 70);
  if (it.kind === 'ruler' && it.view === 'plan') { const E = rulerEnds(app, it); return grow(m.bbox(E.pts), 60); }
  return null;
}
app.select = (ref, opts = {}) => {
  if (ref && !m.getItem(app.p, ref)) ref = null;
  if (app.rulerPick && ref !== 'ru:' + app.rulerPick.id) app.rulerPick = null;
  app.sel = ref;
  if (ref) app.sheet = opts.full ? 'full' : app.sheet === 'full' ? 'full' : 'peek';
  if (ref && ref.startsWith('ft:') && opts.focus) { const r = m.featureRoom(app.p, ref.slice(3)); if (r) app.room = r.id; }
  if (ref && ref.startsWith('rm:') && opts.focus) app.room = ref.slice(3);
  if (ref && app.view === 'elev' && !opts.keepView) syncElevToSel();
  app.render();
  if (opts.fit && app.view === 'plan') { const bb = refBox(ref); if (bb) requestAnimationFrame(() => app.planView.fitBox(bb)); }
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
  requestAnimationFrame(() => { const bb = refBox('rm:' + id); if (bb && app.view === 'plan') app.planView.fitBox(bb, 40); });
};
app.unfocus = () => {
  app.room = null; app.sel = null;
  app.render();
  requestAnimationFrame(() => app.planView.fitHouse());
};
app.setView = (v) => {
  app.view = v;
  // a half-drawn ruler belongs to the view it was started in
  if (app.mdraft && (app.mdraft.view === '3d') !== (v === '3d')) app.mdraft = null;
  app.mstart = null; app.mpreview = null;
  document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
  $('#plan').toggleAttribute('hidden', v !== 'plan'); $('#elev').toggleAttribute('hidden', v !== 'elev'); $('#three').toggleAttribute('hidden', v !== '3d');
  savePrefs();
  if (v === 'elev' && app.sel) syncElevToSel();
  if (v === '3d') ensure3D().then(() => app.render());
  else { app.render(); (v === 'plan' ? app.planView : app.elevView).pz.shown(); }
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
  if (key === 'w' || key === 'd' || key === 'h') o[key] = v;
  else if (key === 'z') o.z = v;
  else if (key === 'offL') o.x += rb[0] + v - bb[0];
  else if (key === 'offB') o.y += rb[1] + v - bb[1];
  else if (key === 'offR') o.x += rb[2] - v - bb[2];
  else if (key === 'offF') o.y += rb[3] - v - bb[3];
  m.syncObjDims(p, o);
}
// opts.calc: measuring for a calculation (ruler ref). Keeps the calculation selected and
// "Save and next" walks through the rest of what it needs.
app.openDim = (ref, key, opts = {}) => {
  const p = app.p, it = m.getItem(p, ref);
  if (!it) return;
  if (!opts.calc && app.sel && app.sel.startsWith('ru:') && app.needSet && app.needSet.has(ref + '|' + key)) opts = { calc: app.sel };
  const slot = m.slots(p, ref).find((s) => s.key === key);
  if (it.locked) { app.toast(`${it.name} is locked`, 'Unlock', () => app.unlock(ref)); return; }
  if (!slot) {
    if (it.kind !== 'object' || !FREE[key]) return;
    if (it.track && it.dims && it.dims[key]) return;
    app.kp = { ref, key }; app.render();
    openKeypad({
      eyebrow: it.name, title: FREE[key], plan: freeValue(it, key), current: null, locator: locatorHtml(app, ref, key),
      hint: key.startsWith('off') ? 'Sets the exact position. Distance from the room wall face to the nearest edge of the item.' : null,
      onSave: (v) => { app.kp = null; app.commit(`${it.name} ${FREE[key].toLowerCase()}`, (pp) => setObjectValue(pp, m.getItem(pp, ref), key, v)); },
      onClose: () => { app.kp = null; app.render(); },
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
  openKeypad({
    eyebrow: (calc ? 'For ' + (m.getItem(p, calc).name || 'the calculation') + ' · ' : '') + it.name, title: slot.label,
    hint: [slot.hint ? slot.hint.replace(/([^.])$/, '$1.') : '', nd && nd.alt ? `Or measure “${nd.alt}” instead if that end is easier to reach.` : ''].filter(Boolean).join(' '),
    plan: d.plan, current: d.val, locator: locatorHtml(app, ref, key), suggest: sameAs(p, ref, key), canNext: calc ? calcLeft > 0 : !!(nextKey && nextKey !== key) || q.length > 0,
    footer: calc ? (calcLeft ? `${calcLeft} more after this for the calculation` : 'Last one the calculation needs') : slot.req ? null : 'Optional measurement',
    onSave: (v, { next, from }) => {
      app.kp = null;
      app.commit(`${it.name}: ${slot.label}`, (pp) => m.setMeasure(pp, ref, key, v, from ? 'Same as ' + from : undefined));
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
      if (st.state === 'complete') app.toast(`${it.name} is fully measured`, 'Lock in', () => app.lock(ref));
      else app.toast(`Saved ${fmtFtIn(v)}`);
    },
    onClear: () => { app.kp = null; app.commit(`Clear ${slot.label}`, (pp) => m.clearMeasure(pp, ref, key)); },
    onClose: () => { app.kp = null; app.render(); },
  });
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
  if (!q) { app.toast('Everything required is measured'); return; }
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

app.moveObject = (id, x, y) => app.commit('Move item', (p) => {
  const o = p.objects.find((q) => q.id === id);
  o.x = Math.round(x * 16) / 16; o.y = Math.round(y * 16) / 16;
  const r = m.roomOfPoint(p, [o.x, o.y]);
  o.room = r ? r.id : null;
  m.syncObjDims(p, o);
});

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
  const sh = $('#sheet');
  if (sh.hidden || window.innerWidth >= 960) return { top: 0, bottom: 0 };
  const stage = $('#stage').getBoundingClientRect();
  const r = sh.getBoundingClientRect();
  return { top: 0, bottom: Math.max(0, stage.bottom - r.top) };
};

function renderCtx() {
  const bar = $('#ctxbar');
  const p = app.p;
  let h = '';
  const room = app.room && p.rooms.find((r) => r.id === app.room);
  if (room) h += `<button class="chip back" data-c="unfocus">${ICON.back}House</button><span class="chip crumb">${esc(room.name)}</span><span class="ctx-sep"></span>`;
  const rulersChip = `<button class="chip" data-c="rulers" aria-pressed="${p.settings.showRulers !== false}">Rulers</button>`;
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
  if (app.view === 'plan') {
    h += `<button class="chip" data-c="color" data-v="status" aria-pressed="${app.ui.color === 'status'}">Status</button><button class="chip" data-c="color" data-v="finish" aria-pressed="${app.ui.color === 'finish'}">Colors</button>`;
    h += `<button class="chip" data-c="objects" aria-pressed="${app.ui.objects !== false}">Items</button>` + rulersChip;
    if (room) h += `<span class="ctx-sep"></span><button class="chip" data-c="view" data-v="elev">Walls</button><button class="chip" data-c="view" data-v="3d">3D</button>`;
  } else if (app.view === 'elev') {
    if (room) {
      const g = app.scene.rooms.find((r) => r.item.id === room.id).g;
      h += `<span class="ctx-label">Wall</span>` + g.edges.map((e) => `<button class="chip" data-c="edge" data-v="${e.i}" aria-pressed="${app.ui.elevEdge === e.i}">${e.i + 1} · ${m.sideName(e.n)}${e.type === 'open' ? ' (open)' : ''}</button>`).join('');
    } else {
      h += `<span class="ctx-label">Seen from outside</span>` + [['front', 'Front'], ['right', 'Right end'], ['back', 'Back'], ['left', 'Left end']].map(([w, n]) => `<button class="chip" data-c="wall" data-v="${w}" aria-pressed="${app.ui.elevWall === w}">${n}</button>`).join('');
    }
    h += '<span class="ctx-sep"></span>' + rulersChip;
  } else {
    const d = app.ui.d3;
    if (!room) h += `<button class="chip" data-c="d3" data-v="shell" aria-pressed="${d.shell}">Siding</button><button class="chip" data-c="d3" data-v="roof" aria-pressed="${d.roof}">Roof</button>`;
    h += `<button class="chip" data-c="d3" data-v="dims" aria-pressed="${!!d.dims}">Sizes</button><button class="chip" data-c="d3" data-v="ceiling" aria-pressed="${d.ceiling}">Ceiling</button><button class="chip" data-c="d3" data-v="labels" aria-pressed="${d.labels}">Labels</button>`;
    h += `<span class="ctx-sep"></span><button class="chip" data-c="top">Top view</button><button class="chip" data-c="angle">Angled</button>` + rulersChip;
  }
  bar.innerHTML = h;
  const pr = bar.querySelector('[data-c="edge"][aria-pressed="true"],[data-c="wall"][aria-pressed="true"]');
  if (pr) bar.scrollLeft = Math.max(0, pr.offsetLeft - bar.clientWidth / 2 + pr.offsetWidth / 2);
}

app.renderCtx = () => renderCtx();
function renderProgress() {
  const t = m.totals(app.p);
  $('#progNum').textContent = `${t.done}/${t.dims}`;
  $('#progBar').style.width = (t.dims ? (t.done / t.dims) * 100 : 0) + '%';
  $('#btnProgress').setAttribute('aria-label', `${t.done} of ${t.dims} required measurements done, ${t.locked} items locked`);
}

function renderSheet() {
  const sh = $('#sheet');
  const ref = app.sel || (app.room ? 'rm:' + app.room : null);
  document.body.classList.toggle('no-sel', !ref);
  if (!ref || !m.getItem(app.p, ref)) { sh.hidden = true; positionFabs(); return; }
  sh.hidden = false;
  sh.classList.toggle('peek', app.sheet === 'peek');
  const keep = app.sheet === 'peek' || app.lastSheetRef !== ref ? 0 : $('#sheetBody').scrollTop;
  app.lastSheetRef = ref;
  $('#sheetBody').innerHTML = renderInspector(app, ref);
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
  if (app.view === 'plan') app.planView.render();
  else if (app.view === 'elev') app.elevView.render();
  else if (app.view3d) app.view3d.rebuild();
  savePrefs();
  refreshLists();
};
app.openLists = (opt) => openLists(opt);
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
    else if (dy > 30) { if (app.sheet === 'full') app.sheet = 'peek'; else { app.sel = null; if (app.room) app.unfocus(); } }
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
  $('#btnAdd').addEventListener('click', () => openAddItem(app));
  $('#btnRuler').addEventListener('click', () => app.setTool('ruler'));
  $('#btnSpan').addEventListener('click', () => app.setTool('span'));
  $('#btnUndo').addEventListener('click', () => app.doUndo());
  $('#btnRedo').addEventListener('click', () => app.doRedo());
  $('#btnFit').addEventListener('click', () => {
    if (app.view === 'plan') { const bb = app.room ? refBox('rm:' + app.room) : null; if (bb) app.planView.fitBox(bb, 40); else app.planView.fitHouse(); }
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
      if (o && !o.locked && !o.track) { app.commit('Delete item', (p) => { p.objects = p.objects.filter((x) => x.id !== o.id); }); app.select(null); }
    }
  });
  window.addEventListener('resize', () => { app.render(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush().catch(() => {}); });

  const saved = (() => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}').view; } catch (e) { return null; } })();
  app.setView(saved === 'elev' || saved === '3d' ? saved : 'plan');
  requestAnimationFrame(() => { app.planView.fitHouse(); app.render(); });
  // a view keeps its scale and center when the screen turns or resizes
  window.addEventListener('resize', () => { if (app.view === 'plan') app.planView.pz.apply(); else if (app.view === 'elev') app.elevView.pz.apply(); });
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
