// Menus and full-screen sheets: lists, add item, finishes, photos, import/export, updates, settings.
import * as m from './model.js';
import { fmtFtIn } from './measure.js';
import { snapshot, listSnaps, kvGet, kvSet, clearSnaps } from './store.js';
import { openKeypad } from './keypad.js';
import { openColorPicker, openFinishEditor } from './color.js';
import { applyUpdate, validateUpdate, UPDATE_SCHEMA } from './updates.js';
import { drawPlan, palette } from './plan.js';
import { drawElev } from './elev.js';
import { exportMedia, importMedia, gcMedia } from './media.js';
import { mediaIds, LISTS_SCHEMA } from './listmodel.js';
import { mergeProject, mergeListLines, undoMerge, receiptText, receiptCount, newImportId } from './merge.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const XI = '<svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const CHEV = '<svg class="chev" viewBox="0 0 24 24" style="width:16px;height:16px;stroke:var(--faint);fill:none;stroke-width:2"><path d="M9 6l6 6-6 6"/></svg>';
export const APP_VERSION = '1.10.0';

export function sheet(title, sub, body, label) {
  const w = document.createElement('div');
  w.className = 'modal';
  w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', label || title);
  w.innerHTML = `<div class="modal-card"><div class="modal-head"><div><h2>${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}</div><button class="icon-btn" data-x aria-label="Close">${XI}</button></div><div data-body>${body}</div></div>`;
  document.getElementById('modals').appendChild(w);
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-x]')) w.remove(); });
  return w;
}

// Copy sizes (never positions) from another item that is the same element.
export function openCopySizes(app, ref) {
  const p = app.p, it = m.getItem(p, ref);
  const keys = m.sizeKeys(p, ref);
  const label = (r, k) => { const sl = m.slots(p, r).find((x) => x.key === k); return sl ? sl.label : k; };
  const why = (c) => (it.tag && c.it.tag === it.tag ? `Same tag ${c.it.tag}` : it.spec && c.it.spec === it.spec ? 'Same spec' : c.score >= 2 ? 'Same size on the plan' : 'Different size on the plan');
  const nMeas = (c) => keys.filter((k) => c.it.dims[k] && m.isMeasured(c.it.dims[k])).length;
  const src = m.sameKind(p, ref).filter((c) => nMeas(c) > 0).sort((a, b) => b.score - a.score || nMeas(b) - nMeas(a));
  const w = sheet('Copy sizes', `Into <b>${esc(it.name)}</b>. Positions are never copied.`, src.map((c, i) => {
    const got = keys.filter((k) => c.it.dims[k] && m.isMeasured(c.it.dims[k]));
    return `<button class="list-item" data-src="${i}"><span></span><span>${esc(c.it.name)}<small>${esc(why(c))} · ${got.map((k) => `${label(c.ref, k)} ${fmtFtIn(c.it.dims[k].val)}`).join(' · ')}</small></span>${CHEV}</button>`;
  }).join(''));
  w.addEventListener('click', (e) => {
    const b = e.target.closest('[data-src]');
    if (!b) return;
    const c = src[+b.dataset.src];
    const rows = keys.filter((k) => c.it.dims[k] && m.isMeasured(c.it.dims[k])).map((k) => {
      const v = c.it.dims[k].val, cur = it.dims[k];
      const same = m.isMeasured(cur) && Math.abs(cur.val - v) < 0.01;
      const on = !m.isMeasured(cur);
      const now = m.isMeasured(cur) ? `measured ${fmtFtIn(cur.val)}` : `plan ≈ ${fmtFtIn(cur.plan)}`;
      return `<label class="toggle"><span>${esc(label(ref, k))} <b style="font-family:var(--display);font-size:17px">${fmtFtIn(v)}</b><small style="display:block;color:var(--muted);font-size:12px">${same ? 'Already the same' : 'Now ' + now}</small></span>
        <span class="switch"><input type="checkbox" data-k="${k}" ${on ? 'checked' : ''} ${same ? 'disabled' : ''}><i></i></span></label>`;
    }).join('');
    w.querySelector('[data-body]').innerHTML = `<p class="note" style="margin-top:0">From <b>${esc(c.it.name)}</b>. Values you already measured here are left off unless you turn them on.</p>${rows}
      <div class="row-btns" style="margin-top:12px"><button class="btn" data-back>Back</button><button class="btn primary" data-copy>Copy</button></div>`;
    const btn = w.querySelector('[data-copy]');
    const upd = () => { const n = w.querySelectorAll('input[data-k]:checked').length; btn.textContent = n ? `Copy ${n}` : 'Copy'; btn.disabled = !n; };
    upd();
    w.querySelector('[data-body]').addEventListener('change', upd);
    w.querySelector('[data-back]').addEventListener('click', (ev) => { ev.stopPropagation(); w.remove(); openCopySizes(app, ref); });
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const ks = [...w.querySelectorAll('input[data-k]:checked')].map((x) => x.dataset.k);
      w.remove();
      const short = c.it.kind === 'opening' ? c.it.id : c.it.name;
      app.commit(`Copy sizes from ${short}`, (pp) => { for (const k of ks) m.setMeasure(pp, ref, k, c.it.dims[k].val, 'Same as ' + short); });
      app.toast(`Copied ${ks.length} size${ks.length > 1 ? 's' : ''} from ${short}`, 'Undo', () => app.doUndo());
    });
  });
}

export function confirmModal(title, body, ok = 'OK', danger = false) {
  return new Promise((res) => {
    const w = sheet(title, '', `<p style="margin:0 0 14px">${esc(body)}</p><div class="row-btns"><button class="btn" data-n>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-y>${esc(ok)}</button></div>`);
    w.addEventListener('click', (e) => {
      if (e.target.closest('[data-y]')) { w.remove(); res(true); }
      else if (e.target.closest('[data-n]') || e.target === w || e.target.closest('[data-x]')) { w.remove(); res(false); }
    });
  });
}

/* ---------- menu ---------- */
export function openMenu(app) {
  const t = m.totals(app.p);
  const items = [
    ['next', 'Measure next', t.dims - t.done ? `${t.dims - t.done} key measurements left` : 'All key measurements are in'],
    ['verify', 'All measurements', `${t.done} of ${t.dims} key measurements · the rest are optional`],
    ['finishes', 'Finishes and colors', `${app.p.finishes.length} in the library`],
    ['photos', 'Reference photos', `${app.photos.length} saved on this device`],
    ['lists', 'Lists and notes', `${(app.p.lists || []).filter((x) => !x.done).length} open · by room, with photos and links`],
    ['add', 'Add an item', 'Furniture, cabinets, appliances, coverings'],
    ['elec', 'Electrical plan', `${app.p.objects.filter((o) => o.dev).length} outlets, switches, lights and vents · ${(app.p.circuits || []).length} circuits`],
    ['rulers', 'Rulers and spans', `${(app.p.rulers || []).length} saved · ${app.p.settings.showRulers === false ? 'hidden' : 'shown'} on drawings`],
    ['png', 'Export picture (PNG)', 'The current plan, elevation, 3D or electrical view'],
    ['json', 'Export data file', 'Everything, with list photos. Back up or move to another device'],
    ['import', 'Import a file', 'Adds a measureMe data or lists file to yours, or applies a design update'],
    ...((app.p.imports || []).length ? [['imports', 'Past imports', `${app.p.imports.length} · undo one`]] : []),
    ['updates', 'Design updates', 'Changes pushed to the project repo'],
    ['snaps', 'Snapshots', 'Restore an earlier version'],
    ['settings', 'Settings', 'Tolerance, snapping, theme'],
    ['guide', 'Guide', 'How measureMe works, with pictures'],
    ['about', 'About measureMe', `Version ${APP_VERSION}`],
  ];
  const w = sheet(app.p.name, esc(app.p.meta.model || ''), items.map(([k, l, s]) => `<button class="list-item" data-k="${k}"><span></span><span>${esc(l)}<small>${esc(s)}</small></span>${CHEV}</button>`).join(''), 'Menu');
  w.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    w.remove();
    ({
      next: () => app.measureNext(), verify: () => openVerifyList(app), finishes: () => openFinishes(app), photos: () => openPhotos(app),
      lists: () => app.openLists(), add: () => openAddItem(app), elec: () => { app.sel = null; app.setView('elec'); }, rulers: () => openRulers(app), png: () => exportPNG(app), json: () => exportJSON(app), import: () => importFile(app), imports: () => openImports(app),
      updates: () => checkUpdates(app, false), snaps: () => openSnaps(app), settings: () => openSettings(app), about: () => openAbout(app),
      guide: () => import('./tour.js').then((t) => t.openTour(app)),
    })[b.dataset.k]();
  });
}

/* ---------- measurement list ---------- */
export async function openVerifyList(app, filter = 'todo') {
  const { ringSvg, statusText } = await import('./inspector.js');
  const p = app.p, t = m.totals(p);
  const row = (ref, indent) => {
    const it = m.getItem(p, ref), st = m.status(p, ref);
    if (st.state === 'none') return '';
    if (filter === 'todo' && (st.state === 'complete' || st.state === 'locked' || !st.total)) return '';
    if (filter === 'locked' && st.state !== 'locked') return '';
    return `<button class="list-item" data-ref="${esc(ref)}" ${indent ? 'style="padding-left:18px"' : ''}>${ringSvg(st)}<span>${esc(it.name)}<small>${esc(statusText(st))}${st.fails ? ` · ${st.fails} check off` : ''}</small></span><span class="n">${st.total ? `${st.done}/${st.total}` : ''}</span></button>`;
  };
  const sec = (title, rows) => { const r = rows.join(''); return r ? `<div class="sec"><h3>${esc(title)}</h3>${r}</div>` : ''; };
  const M = app.scene.M;
  let body = `<div class="row-btns" style="margin-bottom:8px"><button class="btn accent" data-next>Measure next</button>
    ${['todo', 'all', 'locked'].map((f) => `<button class="chip" data-f="${f}" aria-pressed="${filter === f}">${{ todo: 'Key to do', all: 'All', locked: 'Locked' }[f]}</button>`).join('')}</div>
    <p class="note" style="margin:0 0 8px">Only the key measurements are needed: each room's length and width wall to wall, the ceiling height once, and one window of each size. Everything else is worked out from them and the plan. The rest are there if you want to check something.</p>`;
  body += sec('House', [row('house')]);
  body += sec('Rooms and interior doors', p.rooms.flatMap((r) => [row('rm:' + r.id), ...(r.features || []).map((f) => row('ft:' + f.id, true))]));
  for (const w of m.WALL_ORDER) {
    const ops = p.openings.filter((o) => o.wall === w).sort((a, b) => m.spanOnLine(a.dims, M.wallLen(w)).s - m.spanOnLine(b.dims, M.wallLen(w)).s);
    body += sec(`${m.WALLS[w].name} openings`, ops.map((o) => row('op:' + o.id)));
  }
  if (p.structures.length) body += sec('Outdoor', p.structures.map((s) => row('st:' + s.id)));
  body += sec('Built-ins', p.objects.filter((o) => o.track).map((o) => row('ob:' + o.id)));
  if (!/list-item/.test(body.split('</div>').slice(1).join(''))) body += '<p class="empty">Nothing here.</p>';
  const w = sheet('Measurements', `${t.done} of ${t.dims} key measurements in · ${t.locked} items locked`, body);
  w.addEventListener('click', (e) => {
    const f = e.target.closest('[data-f]');
    if (f) { w.remove(); openVerifyList(app, f.dataset.f); return; }
    if (e.target.closest('[data-next]')) { w.remove(); app.measureNext(); return; }
    const r = e.target.closest('[data-ref]');
    if (r) { w.remove(); app.select(r.dataset.ref, { fit: true, focus: /^(ft|rm):/.test(r.dataset.ref) }); }
  });
}

/* ---------- rulers ---------- */
export async function openRulers(app) {
  const { rulerEnds, rulerWhere, analyzeRuler } = await import('./ruler.js');
  const { openRulerView } = await import('./inspector.js');
  const p = app.p, list = p.rulers || [];
  const shown = p.settings.showRulers !== false;
  const body = `<div class="row-btns" style="margin-bottom:8px">
      <button class="btn accent" data-new>New ruler</button>
      <button class="btn" data-span>New span</button>
      <button class="btn" data-all>${shown ? 'Hide all' : 'Show all'}</button>
      ${list.length ? '<button class="btn danger" data-clear>Delete all</button>' : ''}</div>
    <p class="note" style="margin:0 0 8px">Rulers measure on the plan in any direction, or heights and diagonals on an elevation. Spans add up several legs. Points snap to walls, corners, windows, doors and items, and follow them as they move. Each one is worked out from your tape measurements where you have them and plan values for the rest, and shows ≈ until every value it uses is taped.</p>
    ${list.length ? list.map((r) => {
      const E = rulerEnds(app, r), A = analyzeRuler(p, r);
      const BL = { verified: 'verified', estimate: `unverified · uses ${A.needs.length} plan value${A.needs.length > 1 ? 's' : ''}`, sketch: 'unverified · loose point' }[A.basis];
      return `<div class="list-item" style="grid-template-columns:1fr auto auto"><button data-open="${r.id}" style="all:unset;cursor:pointer;display:block">${esc(r.name || (r.pts.length > 2 ? 'Span' : 'Ruler'))} · <b style="font-family:var(--display)">${A.basis === 'verified' ? '' : '≈ '}${fmtFtIn(E.len)}</b><small>${esc(rulerWhere(p, r))} · ${BL}${r.hidden ? ' · hidden' : ''}</small></button>
        <span class="switch" title="Show"><input type="checkbox" data-show="${r.id}" ${r.hidden ? '' : 'checked'} aria-label="Show ${esc(r.name || 'ruler')}"><i></i></span>
        <button class="icon-btn" data-del="${r.id}" aria-label="Delete ruler">${XI}</button></div>`;
    }).join('') : '<p class="empty">No rulers yet. Tap New ruler, then drag between two points.</p>'}`;
  const w = sheet('Rulers and spans', '', body);
  w.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-new')) { w.remove(); if (app.view === '3d') app.setView('plan'); if (app.tool !== 'ruler') app.setTool('ruler'); }
    else if (b.hasAttribute('data-span')) { w.remove(); if (app.view === '3d') app.setView('plan'); if (app.tool !== 'span') app.setTool('span'); }
    else if (b.hasAttribute('data-all')) { app.commit(shown ? 'Hide rulers' : 'Show rulers', (pp) => { pp.settings.showRulers = !shown; }); w.remove(); openRulers(app); }
    else if (b.hasAttribute('data-clear')) { if (await confirmModal('Delete every ruler?', 'Undo can bring them back.', 'Delete all', true)) { app.commit('Delete all rulers', (pp) => { pp.rulers = []; }); w.remove(); } }
    else if (b.dataset.del) { app.deleteRuler('ru:' + b.dataset.del); w.remove(); openRulers(app); }
    else if (b.dataset.open) { w.remove(); openRulerView(app, 'ru:' + b.dataset.open); }
  });
  w.addEventListener('change', (e) => {
    const id = e.target.dataset.show;
    if (id) app.commit(e.target.checked ? 'Show ruler' : 'Hide ruler', (pp) => { pp.rulers.find((r) => r.id === id).hidden = !e.target.checked; });
  });
}

/* ---------- add item ---------- */
const PRESETS = [
  ['Living', [['Sofa', 84, 38, 34], ['Loveseat', 64, 38, 34], ['Sectional', 112, 88, 34], ['Armchair', 34, 36, 34], ['Coffee table', 48, 24, 18], ['End table', 22, 22, 24], ['TV stand', 60, 18, 24], ['Bookcase', 36, 12, 72]]],
  ['Bedroom', [['Queen bed', 64, 86, 24], ['King bed', 80, 86, 24], ['Full bed', 58, 80, 24], ['Twin bed', 42, 80, 24], ['Nightstand', 24, 18, 26], ['Dresser', 60, 20, 34], ['Chest', 36, 20, 48], ['Desk', 48, 24, 30]]],
  ['Dining and kitchen', [['Dining table', 72, 40, 30], ['Round table 48"', 48, 48, 30], ['Dining chair', 18, 21, 36], ['Bar stool', 17, 17, 30], ['Base cabinet', 36, 24, 34.5, 'cabinet'], ['Upper cabinet', 36, 12, 30, 'cabinet', 54], ['Microwave', 30, 16, 17, 'appliance', 66]]],
  // [name, width, depth, height, category, bottom above floor]
  ['Shelving and storage', [
    ['Bookcase 24"', 24, 12, 72], ['Bookcase 36"', 36, 12, 72], ['Tall bookcase 30"', 30, 12, 84], ['Low bookcase 36"', 36, 12, 30],
    ['Under-window shelf 36"', 36, 12, 12], ['Under-window shelf 48"', 48, 12, 12],
    ['Cube shelf 2 x 2', 30, 15, 30], ['Cube shelf 2 x 4', 58, 15, 30], ['Cube shelf 4 x 4', 58, 15, 58],
    ['Wire shelving 36"', 36, 18, 72], ['Wire shelving 48"', 48, 18, 72], ['Pantry shelving 30"', 30, 16, 72], ['Garage shelving 48 x 24', 48, 24, 72],
    ['Wall shelf 24"', 24, 8, 1, 'decor', 48], ['Wall shelf 36"', 36, 10, 1.5, 'decor', 54], ['Closet shelf 48"', 48, 12, 1, 'other', 66],
    ['Under-bed storage', 36, 18, 6, 'other'], ['Under-sink shelf', 22, 16, 14, 'other'],
  ]],
  ['Windows', [['Curtain panel', 52, 4, 96, 'covering'], ['Roller shade', 36, 3, 80, 'covering', 14], ['Curtain rod', 96, 4, 2, 'covering', 100], ['Valance', 40, 6, 12, 'covering', 94]]],
  ['Other', [['TV 65"', 57, 3, 33, 'decor', 40], ['Rug 8 x 10', 96, 120, 0.5, 'decor'], ['Rug 5 x 8', 60, 96, 0.5, 'decor'], ['Office chair', 26, 26, 40], ['Plant', 18, 18, 48, 'decor'], ['Storage bin', 24, 16, 12, 'other']]],
];
export function openAddItem(app, roomId) {
  const p = app.p, sc = app.scene;
  const st = { name: 'New item', cat: 'furniture', w: 36, d: 24, h: 30, z: 0, color: '#7E95AD', room: roomId || app.room || null };
  if (!st.room) {
    const v = app.planView.pz.visible();
    const r = m.roomOfPoint(p, [(v[0] + v[2]) / 2, (v[1] + v[3]) / 2]);
    st.room = r ? r.id : 'liv';
  }
  const w = sheet('Add an item', 'Pick a preset or type a size. You can drag it into place after.', '', 'Add an item');
  const body = w.querySelector('[data-body]');
  const draw = () => {
    body.innerHTML = `
      <label class="field"><span>Name</span><input type="text" data-n value="${esc(st.name)}"></label>
      ${PRESETS.map(([g, list]) => `<div class="sec"><h3>${g}</h3><div class="chips">${list.map((x, i) => `<button class="chip" data-p="${g}|${i}">${esc(x[0])}</button>`).join('')}</div></div>`).join('')}
      <div class="sec"><h3>Size</h3><div class="fgrid">
        ${['w', 'd', 'h', 'z'].map((k) => `<button class="valbtn" data-v="${k}"><small>${{ w: 'Width', d: 'Depth', h: 'Height', z: 'Bottom above floor' }[k]}</small>${fmtFtIn(st[k])}</button>`).join('')}</div></div>
      <div class="sec"><h3>Room and color</h3><div class="fgrid">
        <label class="field"><span>Room</span><select data-r>${p.rooms.map((r) => `<option value="${r.id}" ${st.room === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Type</span><select data-c>${['furniture', 'cabinet', 'appliance', 'fixture', 'covering', 'decor', 'other'].map((c) => `<option ${st.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
        <button class="swrow" data-color><span class="sw" style="background:${m.resolveColor(p, st.color)}"></span><span class="lbl">Color<small>${esc(m.colorLabel(p, st.color))}</small></span><span class="tag">change</span></button></div>
      <div class="row-btns" style="margin-top:14px"><button class="btn" data-x>Cancel</button><button class="btn primary" data-add>Add to ${esc((p.rooms.find((r) => r.id === st.room) || {}).name || 'house')}</button></div>`;
  };
  draw();
  body.addEventListener('input', (e) => { if (e.target.matches('[data-n]')) st.name = e.target.value; });
  body.addEventListener('change', (e) => {
    if (e.target.matches('[data-r]')) { st.room = e.target.value; draw(); }
    if (e.target.matches('[data-c]')) st.cat = e.target.value;
  });
  body.addEventListener('click', (e) => {
    const pr = e.target.closest('[data-p]');
    if (pr) {
      const [g, i] = pr.dataset.p.split('|');
      const x = PRESETS.find((q) => q[0] === g)[1][+i];
      Object.assign(st, { name: x[0], w: x[1], d: x[2], h: x[3], cat: x[4] || 'furniture', z: x[5] || 0 });
      draw(); return;
    }
    const vb = e.target.closest('[data-v]');
    if (vb) {
      const k = vb.dataset.v;
      openKeypad({ eyebrow: st.name, title: { w: 'Width', d: 'Depth', h: 'Height', z: 'Bottom above floor' }[k], plan: st[k], onSave: (v) => { st[k] = v; draw(); } });
      return;
    }
    if (e.target.closest('[data-color]')) {
      openColorPicker({ title: st.name + ' color', value: st.color, p, onPick: (v) => { st.color = v || '#7E95AD'; draw(); }, onLibraryChange: (f) => app.commit('Add finish', (pp) => pp.finishes.push(f), { quiet: true }) });
      return;
    }
    if (e.target.closest('[data-add]')) {
      const r = sc.rooms.find((x) => x.item.id === st.room);
      const c = r ? r.g.lp : [sc.M.L / 2, sc.M.D / 2];
      const o = m.newObject(p, { name: st.name.trim() || 'New item', cat: st.cat, w: st.w, d: st.d, h: st.h, z: st.z, color: st.color, room: st.room, x: c[0], y: c[1] + (r ? 20 : 0) });
      w.remove();
      app.sheet = 'peek';
      app.commit('Add ' + o.name, (pp) => { pp.objects.push(o); });
      app.select('ob:' + o.id, { full: false });
      app.toast(`Added ${o.name}. Drag it into place or type exact distances.`);
    }
  });
}

/* ---------- finishes library ---------- */
export function openFinishes(app) {
  const p = app.p;
  const body = `<div class="row-btns" style="margin-bottom:8px"><button class="btn primary" data-new>New finish</button></div>` +
    p.finishes.map((f) => {
      const n = m.finishUsage(p, f.id).length;
      return `<button class="swrow" data-f="${esc(f.id)}"><span class="sw" style="background:${f.hex}"></span><span class="lbl">${esc(f.name)}<small>${esc([f.brand, f.code, f.sheen].filter(Boolean).join(' · ') || f.type)} · ${n ? `used ${n}×` : 'unused'}${f.confirmed ? ' · confirmed' : ' · to confirm'}</small></span><span class="tag">${esc(f.type)}</span></button>`;
    }).join('');
  const w = sheet('Finishes and colors', 'Paint, flooring, cabinets, counters, appliances. Edit one and every place that uses it updates.', body);
  w.addEventListener('click', (e) => {
    const b = e.target.closest('[data-f],[data-new]');
    if (!b) return;
    const f = b.dataset.f ? p.finishes.find((x) => x.id === b.dataset.f) : { id: '', name: '', brand: '', code: '', sheen: '', hex: '#B5AFA5', type: 'paint', note: '', confirmed: false };
    w.remove();
    openFinishEditor({
      p, finish: f,
      onSave: (nf) => {
        app.commit('Edit finish', (pp) => {
          if (!nf.id) { nf.id = 'f' + Date.now().toString(36); pp.finishes.push(nf); }
          else Object.assign(pp.finishes.find((x) => x.id === nf.id), nf);
        });
        openFinishes(app);
      },
      onDelete: (df) => { app.commit('Delete finish', (pp) => { pp.finishes = pp.finishes.filter((x) => x.id !== df.id); }); openFinishes(app); },
    });
  });
}

/* ---------- reference photos (kept on this device only) ---------- */
export async function loadPhotos(app) { try { app.photos = (await kvGet('photos')) || []; } catch (e) { app.photos = []; } }
async function savePhotos(app) { await kvSet('photos', app.photos); }
function shrink(file, max = 2000) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const sc = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = rej; img.src = url;
  });
}
export function openPhotos(app) {
  const body = `<p class="note" style="margin:0 0 10px">Photos stay on this device and go into data exports. Use them to compare the elevation and to sample colors.</p>
    <div class="row-btns"><label class="btn primary"><input type="file" accept="image/*" multiple hidden data-add>Add photos</label></div>
    <div class="fgrid" style="margin-top:12px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">${app.photos.map((ph) => `<button data-ph="${ph.id}" style="padding:0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface2);text-align:left"><img src="${ph.data}" alt="" style="width:100%;aspect-ratio:4/3;object-fit:cover;display:block"><span style="display:block;padding:6px 8px;font-size:13px">${esc(ph.title)}</span></button>`).join('') || '<p class="empty">No photos yet.</p>'}</div>`;
  const w = sheet('Reference photos', '', body);
  w.querySelector('[data-add]').addEventListener('change', async (e) => {
    for (const f of e.target.files) { try { app.photos.push({ id: 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), title: f.name.replace(/\.[^.]+$/, ''), at: new Date().toISOString(), data: await shrink(f) }); } catch (er) { app.toast('Could not read ' + f.name); } }
    await savePhotos(app); w.remove(); openPhotos(app);
  });
  w.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ph]');
    if (!b) return;
    const ph = app.photos.find((x) => x.id === b.dataset.ph);
    const v = sheet(ph.title, new Date(ph.at).toLocaleString(), `<img src="${ph.data}" alt="" style="width:100%;border-radius:12px"><label class="field" style="margin-top:10px"><span>Title</span><input type="text" data-t value="${esc(ph.title)}"></label><div class="row-btns" style="margin-top:10px"><button class="btn danger" data-del>Delete photo</button><button class="btn primary" data-x>Done</button></div>`);
    v.querySelector('[data-t]').addEventListener('change', async (ev) => { ph.title = ev.target.value; await savePhotos(app); });
    v.querySelector('[data-del]').addEventListener('click', async () => { app.photos = app.photos.filter((x) => x !== ph); await savePhotos(app); v.remove(); w.remove(); openPhotos(app); });
  });
}

/* ---------- export / import ---------- */
async function saveBlob(blob, name) {
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (coarse && navigator.canShare) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const stamp = () => new Date().toISOString().slice(0, 10);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function exportJSON(app) {
  // list photos travel with the file as data URLs, keyed by the ids the list lines use
  const _media = await exportMedia([...mediaIds(app.p.lists)]);
  const data = Object.assign({}, app.p, { _photos: app.photos, _media, _exported: new Date().toISOString(), _app: APP_VERSION });
  await saveBlob(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), `measureMe-${slug(app.p.name)}-${stamp()}.json`);
}
const EXPORT_CSS = (pal) => `.dimlab rect{fill:${pal.surface};stroke:${pal.line}}.dimlab text{font-family:'Barlow Condensed','Arial Narrow',sans-serif;font-weight:600;fill:${pal.ink};text-anchor:middle;dominant-baseline:central}
.dimlab.plan text{fill:${pal.muted};font-style:italic}.dimlab.plan rect{stroke-dasharray:2 2}.dimlab.done rect{stroke:${pal.ok}}.dimlab.warn rect{stroke:${pal.warn}}.dimline{stroke:${pal.muted};fill:none}.dimline.done{stroke:${pal.ok}}`;
async function svgToPng(svg, W, H) {
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H); x.drawImage(img, 0, 0, W, H);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
export async function exportPNG(app) {
  try {
    // settle every ruler's verified / unverified status before drawing the picture
    const { analyzeRuler } = await import('./ruler.js');
    for (const r of app.p.rulers || []) analyzeRuler(app.p, r);
    if (app.view === '3d' && app.view3d) { await saveBlob(await app.view3d.png(), `measureMe-3d-${stamp()}.png`); return; }
    const pal = palette(true);
    let bb, inner;
    if (app.view === 'plan' || app.view === 'elec') {
      const sc = app.scene;
      if (app.room) bb = sc.rooms.find((r) => r.item.id === app.room).g.bbox.slice(); else bb = [0, 0, sc.M.L, sc.M.D];
      for (const st of app.room ? [] : sc.structures) { const b = m.bbox(st.corners); bb = [Math.min(bb[0], b[0]), Math.min(bb[1], b[1]), Math.max(bb[2], b[2]), Math.max(bb[3], b[3])]; }
      const pad = (bb[2] - bb[0]) * 0.08;
      bb = [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad];
      const s = 2400 / (bb[2] - bb[0]);
      inner = drawPlan(app, s / 2, pal);
      return finishPng(app, bb, s, inner, pal);
    }
    const s0 = 2400 / 1000;
    const first = drawElev(app, s0, pal);
    bb = first.bb;
    const s = 2400 / (bb[2] - bb[0]);
    inner = drawElev(app, s / 2, pal).h;
    return finishPng(app, bb, s, inner, pal);
  } catch (e) { app.toast('Export failed: ' + e.message); }
}
async function finishPng(app, bb, s, inner, pal) {
  const W = Math.round((bb[2] - bb[0]) * s), H0 = Math.round((bb[3] - bb[1]) * s), band = 140, H = H0 + band;
  const k = 2 / s;
  const t = m.totals(app.p);
  const title = `${app.p.name}${app.room ? ' · ' + (app.p.rooms.find((r) => r.id === app.room) || {}).name : ''} · ${app.view === 'plan' ? 'Plan' : app.view === 'elec' ? 'Electrical plan' : 'Elevation'}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${bb[0]} ${bb[1]} ${bb[2] - bb[0]} ${(bb[3] - bb[1]) + band / s}">
    <style>${EXPORT_CSS(pal)}</style><rect x="${bb[0]}" y="${bb[1]}" width="${bb[2] - bb[0]}" height="${bb[3] - bb[1] + band / s}" fill="#ffffff"/>${inner}
    <text x="${bb[0] + 24 * k}" y="${bb[3] + 30 * k}" font-size="${22 * k}" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" fill="${pal.ink}">${esc(title)}</text>
    <text x="${bb[0] + 24 * k}" y="${bb[3] + 54 * k}" font-size="${14 * k}" font-family="Barlow, Arial, sans-serif" fill="${pal.muted}">${new Date().toLocaleDateString()} · ${t.done} of ${t.dims} key measurements taken · values marked ≈ are plan estimates</text></svg>`;
  const blob = await svgToPng(svg, W, H);
  await saveBlob(blob, `measureMe-${app.view}-${app.room || 'house'}-${stamp()}.png`);
}

export function importFile(app) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    let data;
    try { data = JSON.parse(await f.text()); } catch (e) { app.toast('That file is not valid JSON'); return; }
    if (data.schema === UPDATE_SCHEMA) { reviewUpdate(app, data); return; }
    if (data.schema === LISTS_SCHEMA) { await mergeImport(app, data, f.name); return; }
    if (data.schema !== m.SCHEMA) { app.toast('That is not a measureMe file'); return; }
    const how = await chooseImport(app, data, f.name);
    if (how === 'merge') await mergeImport(app, data, f.name);
    else if (how === 'replace' && (await confirmReplace(app, data, f.name))) await replaceAll(app, data);
  };
  inp.click();
}

// Add a file to what is here. Never overwrites, never adds the same thing twice, and keeps a
// receipt so it can be undone later (Menu, Past imports) even after other changes.
export async function mergeImport(app, data, name, opt = {}) {
  const inc = data.schema === m.SCHEMA ? m.migrate(JSON.parse(JSON.stringify(data))) : { lists: Array.isArray(data.lists) ? data.lists : [] };
  if (opt.listsOnly) for (const k of ['house', 'rooms', 'openings', 'structures', 'objects', 'finishes', 'rulers', 'appliedUpdates']) delete inc[k];
  await importMedia(data._media);
  // reference photos: new ones only (same id or same picture is a duplicate)
  const photos = opt.listsOnly ? [] : (Array.isArray(data._photos) ? data._photos : []).filter((ph) => ph && ph.id && ph.data && !app.photos.some((x) => x.id === ph.id || x.data === ph.data));
  // nothing new: say so without touching anything
  const trial = JSON.parse(JSON.stringify(app.p));
  const t = inc.house || inc.rooms ? mergeProject(trial, JSON.parse(JSON.stringify(inc))) : (() => { const L = mergeListLines(trial, inc.lists); return { lists: L.added, dims: [], dup: L.dup }; })();
  if (!receiptCount(t) && !(t.dims || []).length && !photos.length) { app.toast(`Nothing new in that file${t.dup ? ` (${t.dup} duplicate${t.dup > 1 ? 's' : ''} skipped)` : ''}`); return null; }
  const id = newImportId();
  let rc = null;
  const before = app.undo.length;
  app.commit(`Import ${name || 'file'}`, (pp) => {
    rc = inc.house || inc.rooms ? mergeProject(pp, inc) : (() => { const L = mergeListLines(pp, inc.lists); return { rooms: [], features: [], openings: [], structures: [], objects: [], finishes: [], rulers: [], lists: L.added, dims: [], updates: [], dup: L.dup }; })();
    rc.photos = photos.map((ph) => ph.id);
    if (receiptCount(rc) || rc.dims.length || rc.photos.length) pp.imports = (pp.imports || []).concat([{ id, at: new Date().toISOString(), file: name || 'file', rc }]).slice(-20);
  });
  if (app.undo.length === before) return null; // the commit failed and said why
  if (photos.length) { app.photos = app.photos.concat(photos); await kvSet('photos', app.photos); }
  const added = receiptCount(rc) + rc.dims.length + rc.photos.length;
  if (!added) { app.toast(`Nothing new in that file${rc.dup ? ` (${rc.dup} duplicate${rc.dup > 1 ? 's' : ''} skipped)` : ''}`); return rc; }
  app.toast(`Added ${receiptText(rc)}${rc.dup ? ` · ${rc.dup} duplicate${rc.dup > 1 ? 's' : ''} skipped` : ''}`, 'Undo import', () => undoImport(app, id));
  return rc;
}
export async function undoImport(app, id) {
  const entry = (app.p.imports || []).find((x) => x.id === id);
  if (!entry) { app.toast('That import was already undone'); return; }
  let res = null;
  app.commit(`Undo import ${entry.file}`, (pp) => {
    res = undoMerge(pp, entry.rc);
    pp.imports = (pp.imports || []).filter((x) => x.id !== id);
  });
  if (!res) return;
  if ((entry.rc.photos || []).length) { const s2 = new Set(entry.rc.photos); app.photos = app.photos.filter((x) => !s2.has(x.id)); await kvSet('photos', app.photos); }
  app.toast(`Import undone${res.kept ? `. ${res.kept} measurement${res.kept > 1 ? 's' : ''} you changed since were kept` : ''}`);
}
export function openImports(app) {
  const list = (app.p.imports || []).slice().reverse();
  const w = sheet('Past imports', 'Undo takes out what an import added. Anything you changed since is kept.', list.map((x) => `<div class="list-item" style="cursor:default"><span></span><span>${esc(x.file)}<small>${new Date(x.at).toLocaleString()} · ${esc(receiptText(x.rc))}</small></span><button class="btn small" data-undo="${esc(x.id)}">Undo</button></div>`).join('') || '<p class="empty">No imports to undo.</p>');
  w.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-undo]');
    if (!b) return;
    w.remove();
    await undoImport(app, b.dataset.undo);
  });
}

function chooseImport(app, data, name) {
  const when = `${esc(name || data.name || 'File')} · saved ${data.meta && data.meta.updated ? new Date(data.meta.updated).toLocaleString() : 'at an unknown date'}`;
  return new Promise((res) => {
    const w = sheet('Import this file?', when, `
      <button class="list-item imp-main" data-how="merge"><span></span><span>Add to my data <b class="cnt" style="font-size:11px">Recommended</b><small>Adds rooms, items, rulers, list lines and photos you don't have yet, and fills in measurements you haven't taken. Nothing you have is changed or removed, and nothing is added twice. You can undo it.</small></span>${CHEV}</button>
      <button class="list-item" data-how="replace"><span></span><span style="color:var(--warn)">Replace all my data<small>Deletes everything on this device and uses the file instead. Cannot be undone.</small></span>${CHEV}</button>
      <div class="row-btns" style="margin-top:10px"><button class="btn" data-x>Cancel</button></div>`);
    w.addEventListener('click', (e) => {
      const b = e.target.closest('[data-how]');
      if (b) { w.remove(); res(b.dataset.how); } else if (e.target === w || e.target.closest('[data-x]')) res(null);
    });
  });
}
// Replacing wipes this device: say so plainly, offer an export first, and require a tick.
function confirmReplace(app, data, name) {
  return new Promise((res) => {
    const w = sheet('Delete my data and replace it?', '', `
      <p style="margin:0 0 10px">Everything on this device will be <b>deleted</b> and replaced with <b>${esc(name || 'the file')}</b>: the plan, every measurement, rulers, lists, colors, reference photos, list photos, saved snapshots and the undo history.</p>
      <p style="margin:0 0 12px;color:var(--warn);font-weight:600">This cannot be undone.</p>
      <div class="row-btns" style="margin-bottom:12px"><button class="btn" data-export>Export my data first</button></div>
      <label class="toggle"><span>I understand my data on this device will be deleted</span><span class="switch"><input type="checkbox" data-ok><i></i></span></label>
      <div class="row-btns" style="margin-top:12px"><button class="btn" data-x>Cancel</button><button class="btn danger" data-go disabled>Delete and replace</button></div>`);
    const go = w.querySelector('[data-go]');
    w.querySelector('[data-ok]').addEventListener('change', (e) => { go.disabled = !e.target.checked; });
    w.querySelector('[data-export]').addEventListener('click', (e) => { e.stopPropagation(); exportJSON(app); });
    go.addEventListener('click', (e) => { e.stopPropagation(); w.remove(); res(true); });
    w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-x]')) res(false); });
  });
}
async function replaceAll(app, data) {
  const photos = Array.isArray(data._photos) ? data._photos : [];
  const media = data._media;
  const p = JSON.parse(JSON.stringify(data));
  delete p._photos; delete p._media; delete p._exported; delete p._app; delete p.imports;
  m.migrate(p);
  try { await clearSnaps(); } catch (e) { /* no snapshots */ }
  await gcMedia(new Set());
  await importMedia(media);
  app.photos = photos; await kvSet('photos', photos);
  app.sel = null; app.room = null; app.mdraft = null; app.rulerPick = null;
  app.replaceProject(p, 'Replace');
  app.undo = []; app.redo = [];
  app.render();
  app.toast('Your data was replaced with the file');
}

/* ---------- design updates ---------- */
export async function checkUpdates(app, silent) {
  let list = [];
  try {
    const r = await fetch('updates/index.json', { cache: 'no-store' });
    if (r.ok) list = ((await r.json()).updates || []);
  } catch (e) { if (!silent) app.toast('Could not reach the update list. Are you online?'); return; }
  const applied = new Set(app.p.appliedUpdates || []);
  const pending = list.filter((u) => !applied.has(u.id));
  if (silent) { if (pending.length) app.toast(`${pending.length} design update${pending.length > 1 ? 's' : ''} ready`, 'Review', () => checkUpdates(app, false)); return; }
  const body = list.length ? list.slice().reverse().map((u) => `<button class="list-item" data-u="${esc(u.file)}" ${applied.has(u.id) ? 'disabled style="opacity:.6"' : ''}><span></span><span>${esc(u.title)}<small>${esc(u.date || '')}${u.summary ? ' · ' + esc(u.summary) : ''}${applied.has(u.id) ? ' · applied' : ''}</small></span>${CHEV}</button>`).join('')
    : '<p class="empty">No design updates yet. They appear here when one is pushed to the repo.</p>';
  const w = sheet('Design updates', 'Updates add or adjust plan data. They never overwrite what you measured.', body);
  w.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-u]');
    if (!b) return;
    try {
      const r = await fetch('updates/' + b.dataset.u, { cache: 'no-store' });
      const upd = await r.json();
      w.remove(); reviewUpdate(app, upd);
    } catch (er) { app.toast('Could not load that update'); }
  });
}
// Plain-language outline of an update: what it touches, grouped.
function outlineUpdate(p, ops) {
  const G = { op: new Set(), rm: new Set(), ft: new Set(), ob: new Set(), st: new Set(), li: new Set() };
  const added = [], fins = [], lines = [];
  let house = false, notes = 0;
  for (const o of ops) {
    if (o.op === 'add' && o.collection === 'objects') added.push(o.item.name || o.item.id);
    else if (o.op === 'add' && o.collection === 'finishes') fins.push(o.item.name || o.item.id);
    else if (o.op === 'add' && o.collection === 'lists') lines.push(o.item.text || 'List line');
    else if (o.op === 'add') { const k = { rooms: 'rm', openings: 'op', structures: 'st', rulers: null }[o.collection]; if (k) G[k].add(k + ':' + o.item.id); else added.push(o.item.name || 'Ruler'); }
    else if (o.op === 'addFeature') G.ft.add('ft:' + o.item.id);
    else if (o.op === 'setFinish') fins.push((o.set && o.set.name) || o.id);
    else if (o.op === 'note') notes++;
    else if (o.ref === 'house') house = true;
    else if (o.ref) { const k = o.ref.split(':')[0]; if (G[k]) G[k].add(o.ref); }
  }
  const names = (set) => [...set].map((r) => { const it = m.getItem(p, r); return it ? it.name || it.id : r.split(':')[1]; });
  const line = (n, one, many, list) => (n ? `<p class="note" style="margin:0 0 6px"><b>${n} ${n > 1 ? many : one}</b>${list && list.length ? ': ' + list.map(esc).join(', ') : ''}</p>` : '');
  return line(G.op.size, 'window or door', 'windows and doors', names(G.op)) +
    line(G.rm.size, 'room', 'rooms', names(G.rm)) +
    line(G.ft.size, 'interior door', 'interior doors', names(G.ft)) +
    line(G.ob.size, 'item adjusted', 'items adjusted', names(G.ob)) +
    line(added.length, 'item added', 'items added', added) +
    line(G.st.size, 'outdoor structure', 'outdoor structures', names(G.st)) +
    line(fins.length, 'finish', 'finishes', fins) +
    line(lines.length, 'list line', 'list lines', lines.slice(0, 6).concat(lines.length > 6 ? [`and ${lines.length - 6} more`] : [])) +
    line(G.li.size, 'list line changed', 'list lines changed', []) +
    (house ? line(1, 'house setting', '', ['footprint, trim or entry values']) : '') +
    line(notes, 'note', 'notes');
}
export async function reviewUpdate(app, upd) {
  const errs = validateUpdate(upd);
  if (errs.length) { sheet('This update has problems', '', `<p class="note">${errs.map(esc).join('<br>')}</p>`); return; }
  const ops = upd.ops.map((o) => `${o.op}${o.collection ? ' ' + o.collection : ''}${o.ref ? ' ' + o.ref : ''}${o.key ? ' ' + o.key : ''}${o.item && o.item.name ? ' · ' + o.item.name : ''}`);
  const w = sheet(upd.title || upd.id, esc(upd.summary || ''), `${outlineUpdate(app.p, upd.ops)}<p class="note" style="margin:8px 0">A snapshot is saved first. Measured values, locked items, and names, colors and positions you changed are kept.</p>
    <details><summary class="note">Show all ${upd.ops.length} changes</summary><p class="note">${ops.map(esc).join('<br>')}</p></details>
    <div class="row-btns" style="margin-top:12px"><button class="btn" data-x>Not now</button><button class="btn primary" data-apply>Apply update</button></div>`);
  w.querySelector('[data-apply]').addEventListener('click', async () => {
    w.remove();
    await snapshot(app.p, 'Before ' + (upd.title || upd.id));
    if (upd.media) await importMedia(upd.media);
    const copy = JSON.parse(JSON.stringify(app.p));
    let res;
    try { res = applyUpdate(copy, upd); } catch (e) { app.toast('Update failed: ' + e.message); return; }
    app.replaceProject(copy, upd.title || 'Design update');
    sheet('Update applied', '', `<p>${res.applied.length} applied${res.skipped.length ? `, ${res.skipped.length} skipped` : ''}.</p>${res.skipped.length ? `<p class="note">${res.skipped.map(esc).join('<br>')}</p>` : ''}<div class="row-btns" style="margin-top:10px"><button class="btn primary" data-x>Done</button></div>`);
  });
}

/* ---------- snapshots ---------- */
export async function openSnaps(app) {
  const snaps = await listSnaps();
  const body = `<div class="row-btns" style="margin-bottom:8px"><button class="btn primary" data-save>Save a snapshot now</button></div>` +
    (snaps.length ? snaps.map((s) => `<button class="list-item" data-id="${s.id}"><span></span><span>${esc(s.label)}<small>${new Date(s.at).toLocaleString()} · rev ${s.rev}</small></span><span class="n">Restore</span></button>`).join('') : '<p class="empty">No snapshots yet.</p>');
  const w = sheet('Snapshots', 'Saved on this device. One is taken every 10 minutes of editing and before imports and updates.', body);
  w.addEventListener('click', async (e) => {
    if (e.target.closest('[data-save]')) { await snapshot(app.p, 'Saved by hand'); w.remove(); openSnaps(app); app.toast('Snapshot saved'); return; }
    const b = e.target.closest('[data-id]');
    if (!b) return;
    const s = snaps.find((x) => String(x.id) === b.dataset.id);
    if (await confirmModal('Restore this snapshot?', `${s.label}, ${new Date(s.at).toLocaleString()}. The current project is saved as a snapshot first.`, 'Restore')) {
      await snapshot(app.p, 'Before restore');
      w.remove();
      app.replaceProject(JSON.parse(JSON.stringify(s.data)), 'Restore snapshot');
    }
  });
}

/* ---------- settings and about ---------- */
export function openSettings(app) {
  const p = app.p, s = p.settings;
  const tol = [[1 / 16, '1/16"'], [1 / 8, '1/8"'], [0.25, '1/4"'], [0.5, '1/2"'], [1, '1"']];
  const grid = [[0, 'Off'], [0.25, '1/4"'], [0.5, '1/2"'], [1, '1"'], [6, '6"'], [12, '12"']];
  const body = `
    <div class="sec"><h3>Check tolerance</h3><div class="chips">${tol.map(([v, l]) => `<button class="chip" data-tol="${v}" aria-pressed="${s.tol === v}">${l}</button>`).join('')}</div>
      <p class="note">How far corner + width + corner can be from the wall length before a check is flagged.</p></div>
    <div class="sec"><h3>Snapping when you move items</h3>
      <div class="toggle"><span>Snap to walls and items</span><span class="switch"><input type="checkbox" data-snap ${s.snap !== false ? 'checked' : ''}><i></i></span></div>
      <div class="toggle"><span>No overlap<small style="display:block;color:var(--muted);font-size:12px">Items stop at walls, baseboards, window and door casings and other items instead of passing into them. Rugs, coverings and wireframes are exempt.</small></span><span class="switch"><input type="checkbox" data-overlap ${s.noOverlap !== false ? 'checked' : ''}><i></i></span></div>
      <div class="chips" style="margin-top:8px"><span class="ctx-label">Grid</span>${grid.map(([v, l]) => `<button class="chip" data-grid="${v}" aria-pressed="${(s.grid || 0) === v}">${l}</button>`).join('')}</div></div>
    <div class="sec"><h3>Theme</h3><div class="chips">${['system', 'light', 'dark'].map((t) => `<button class="chip" data-theme="${t}" aria-pressed="${app.ui.theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
    <div class="sec"><h3>Project</h3><label class="field"><span>Name</span><input type="text" data-name value="${esc(p.name)}"></label>
      <div class="row-btns" style="margin-top:10px"><button class="btn danger" data-reset>Start over from the plan</button></div></div>`;
  const w = sheet('Settings', '', body);
  w.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tol) app.commit('Tolerance', (pp) => { pp.settings.tol = +b.dataset.tol; });
    else if (b.dataset.grid) app.commit('Grid', (pp) => { pp.settings.grid = +b.dataset.grid; });
    else if (b.dataset.theme) { app.ui.theme = b.dataset.theme; const { applyTheme } = await import('./app.js'); applyTheme(); app.render(); }
    else if (b.hasAttribute('data-reset')) {
      if (!(await confirmModal('Start over from the plan?', 'Every measurement, item and color change is cleared. A snapshot is saved first, so you can restore it.', 'Start over', true))) return;
      await snapshot(app.p, 'Before start over');
      const seed = await app.fetchSeed();
      w.remove(); app.replaceProject(seed, 'Start over'); return;
    } else return;
    if (b.dataset.tol || b.dataset.grid || b.dataset.theme) { w.remove(); openSettings(app); }
  });
  w.querySelector('[data-snap]').addEventListener('change', (e) => app.commit('Snap', (pp) => { pp.settings.snap = e.target.checked; }));
  w.querySelector('[data-overlap]').addEventListener('change', (e) => app.commit(e.target.checked ? 'No overlap on' : 'No overlap off', (pp) => { pp.settings.noOverlap = e.target.checked; }));
  w.querySelector('[data-name]').addEventListener('change', (e) => { const v = e.target.value.trim(); if (v) app.commit('Rename project', (pp) => { pp.name = v; }); });
}
export async function openAbout(app) {
  let est = '';
  try { const q = await navigator.storage.estimate(); est = `${(q.usage / 1048576).toFixed(1)} MB used on this device`; } catch (e) { /* ignore */ }
  const sw = 'serviceWorker' in navigator && navigator.serviceWorker.controller ? 'Ready to work offline' : 'Offline support starts after the next load';
  sheet('About measureMe', `Version ${APP_VERSION}`, `
    <p>Measure the house, check each number against the plan, and lock it in. Then plan rooms, finishes and furniture at true scale.</p>
    <p class="note"><b>Entering lengths.</b> One number is inches, two numbers are feet and inches, and a fraction goes last: 75 5/8 and 6 3 5/8 are the same. Values marked ≈ are plan estimates until you measure them.</p>
    <p class="note"><b>Lock-in.</b> Each window or door needs both corner distances and its width, so the three add up to the wall. When everything for an item is in, lock it to protect the numbers.</p>
    <p class="note"><b>Your data</b> lives on this device in the browser's storage. Export a data file now and then as a backup. ${esc(est)}. ${esc(sw)}.</p>`);
}
