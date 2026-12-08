// Details sheet for whatever is selected: lock-in measurements, checks, finishes, editing.
import * as m from './model.js';
import { fmtFtIn, fmtSigned, fmtIn } from './measure.js';
import { rulerEnds, rulerWhere, describeAnchor, isAttached, sameCtx, analyzeRuler } from './ruler.js';
import { openColorPicker } from './color.js';
import { confirmModal, openCopySizes } from './sheets.js';
import { spaceOfRef } from './lists.js';
import { kids, progress, spaceName } from './listmodel.js';
import { renderDevice, renderCircuit, panelSection } from './elecui.js';
import { isDevice } from './elec.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const CHEV = '<svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
const X = '<svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const LOCK = '<svg class="ic" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
export const CATS = [['furniture', 'Furniture'], ['cabinet', 'Cabinet'], ['appliance', 'Appliance'], ['fixture', 'Fixture'], ['covering', 'Window covering'], ['decor', 'Decor'], ['other', 'Other']];

export function ringSvg(st) {
  if (st.state === 'none') return '';
  const r = 8, c = 2 * Math.PI * r;
  const frac = st.total ? st.done / st.total : st.state === 'complete' ? 1 : 0;
  if (st.state === 'locked') return `<svg class="ring locked" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="currentColor" style="color:var(--ink)"/><rect x="6.2" y="9" width="7.6" height="6" rx="1.2" fill="var(--surface)"/><path d="M7.6 9V7.4a2.4 2.4 0 0 1 4.8 0V9" fill="none" stroke="var(--surface)" stroke-width="1.6"/></svg>`;
  if (frac >= 1) return `<svg class="ring" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="var(--ok)"/><path d="M6 10.4l2.7 2.7L14 7.6" fill="none" stroke="var(--surface)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `<svg class="ring" viewBox="0 0 20 20" aria-hidden="true"><circle class="bg" cx="10" cy="10" r="${r}"/><circle class="fg" cx="10" cy="10" r="${r}" stroke-dasharray="${(frac * c).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 10 10)"/></svg>`;
}
export function statusText(st) {
  if (st.state === 'locked') return 'Locked';
  if (st.state === 'complete') return st.total ? 'Key measurements in' : 'Measured';
  if (st.state === 'partial') return `${st.done} of ${st.total} key measurements`;
  if (st.state === 'plan') return st.total ? 'Not measured' : 'Plan sizes · optional';
  return '';
}
export function kindLabel(p, it) {
  if (it.kind === 'house') return 'House';
  if (it.kind === 'opening') return (it.type === 'window' ? 'Window' : it.type === 'slider' ? 'Sliding door' : 'Exterior door') + ' · ' + m.WALLS[it.wall].name;
  if (it.kind === 'structure') return 'Outdoor · ' + m.WALLS[it.wall].name;
  if (it.kind === 'room') return 'Room';
  if (it.kind === 'feature') { const r = m.featureRoom(p, it.id); return ({ door: 'Interior door', double: 'Double doors', bifold: 'Bifold doors', pocket: 'Pocket door', slider: 'Sliding doors' }[it.type] || 'Opening') + (r ? ' · ' + r.name : ''); }
  if (it.kind === 'object') return (CATS.find((c) => c[0] === it.cat) || ['', 'Item'])[1] + (it.track ? ' · built-in' : '');
  if (it.kind === 'ruler') return (it.pts && it.pts.length > 2 ? 'Span' : 'Ruler') + ' · ' + rulerWhere(p, it);
  return '';
}
const when = (iso) => { try { return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return ''; } };

function mrow(app, ref, it, s) {
  const d = it.dims[s.key];
  const meas = m.isMeasured(d);
  // set by another measurement: a same-size window, or the house ceiling height
  const via = !meas && d.from ? (d.from === 'house' ? 'house ceiling' : d.from) : null;
  const active = app.kp && app.kp.ref === ref && app.kp.key === s.key;
  const how = meas && d.how === 'base' ? ' · between baseboards' : '';
  const plan0 = d.p0 != null ? d.p0 : d.plan;
  return `<button class="mrow ${meas || via ? 'done' : 'plan'}" data-dim="${esc(ref)}|${s.key}" ${active ? 'style="background:var(--surface2)"' : ''}>
    <span class="dot ${meas || via ? 'done' : ''} ${s.req ? '' : 'opt'}"></span>
    <span class="lbl">${esc(s.label)}<small>${meas ? `Measured ${when(d.at)}${how}${d.hist && d.hist.length ? ` · ${d.hist.length} earlier` : ''}` : esc(s.hint || (s.req ? 'Key measurement' : 'Optional'))}</small></span>
    <span class="v">${meas ? fmtFtIn(d.val) : via ? fmtFtIn(d.plan) : '≈ ' + fmtFtIn(d.plan)}<small>${meas ? (Math.abs(d.val - d.plan) >= 1 / 16 ? `plan ${fmtSigned(d.val - d.plan)}` : 'matches plan') : via ? `from ${esc(via)}${Math.abs(d.plan - plan0) >= 1 / 16 ? ` · plan ${fmtSigned(d.plan - plan0)}` : ''}` : 'plan'}</small></span>${CHEV}</button>`;
}

function measureSection(app, ref, it) {
  const sl = m.slots(app.p, ref);
  if (!sl.length) return '';
  const st = m.status(app.p, ref);
  let h = '';
  const groups = [...new Set(sl.map((s) => s.group))];
  const T = m.trimSpec(app.p);
  for (const g of groups) {
    const rows = sl.filter((s) => s.group === g);
    const done = rows.filter((s) => s.req && m.doneBy(app.p, it, s.key)).length, need = rows.filter((s) => s.req).length;
    const many = rows.length > 3 && !need;
    const note = it.kind === 'room' && g === 'Key measurements' ? `<p class="note" style="margin:0 0 4px">Tape wall to wall just above the baseboard (drywall to drywall), along the line shown on the plan. Taping on the floor between the baseboards works too: pick that in the keypad and ${fmtFtIn(2 * T.bt)} is added for them. Everything else in the room is worked out from these.</p>` : '';
    const body = note + rows.map((s) => mrow(app, ref, it, s)).join('');
    h += many ? `<details class="sec"><summary><h3 style="display:inline">${esc(g)}</h3> <span class="note">${rows.filter((s) => m.isMeasured(it.dims[s.key])).length ? rows.filter((s) => m.isMeasured(it.dims[s.key])).length + ' measured' : rows.length + ', only if you need them'}</span></summary>${body}</details>`
      : `<div class="sec"><h3>${esc(g)}<span>${need ? `${done}/${need}` : 'optional'}</span></h3>${body}</div>`;
  }
  // the same window, door or cabinet measured elsewhere: copy its sizes in one go
  const sk = m.sizeKeys(app.p, ref);
  if (sk.length && !it.locked) {
    const src = m.sameKind(app.p, ref).filter((c) => sk.some((k) => c.it.dims[k] && m.isMeasured(c.it.dims[k])));
    if (src.length) h += `<div class="row-btns" style="margin:2px 0 12px"><button class="btn small" data-a="copy-sizes" data-ref="${esc(ref)}">Copy sizes from a matching ${esc(sameNoun(it))} <b class="cnt">${src.length}</b></button></div>`;
  }
  const ck = m.checks(app.p, ref);
  if (ck.length) {
    h += `<div class="sec"><h3>Checks<span>tolerance ${fmtFtIn((app.p.settings && app.p.settings.tol) || 0.25)}</span></h3>` +
      ck.map((c) => `<div class="check ${c.ok == null ? 'info' : c.ok ? 'ok' : 'bad'}"><span>${esc(c.label)}${c.note ? `<small>${esc(c.note)}</small>` : ''}</span><b>${c.ok ? '✓ ' : ''}${fmtSigned(c.diff)}</b></div>`).join('') + '</div>';
  }
  if (st.state === 'locked') h += `<div class="lockbar"><p>${LOCK.replace('class="ic"', 'class="ic" style="vertical-align:-4px"')} Locked ${it.lockedAt ? when(it.lockedAt) : ''}. Values are protected.</p><button class="btn small" data-a="unlock" data-ref="${esc(ref)}">Unlock</button></div>`;
  else if (st.state === 'complete' && !st.total) h += `<div class="lockbar"><p>Nothing here is a key measurement${sl.some((s) => it.dims[s.key] && it.dims[s.key].from && !m.isMeasured(it.dims[s.key])) ? '; its sizes follow a measured one' : ''}. Lock it to protect what you measured.</p><button class="btn small primary" data-a="lock" data-ref="${esc(ref)}">${LOCK} Lock in</button></div>`;
  else if (!st.total) h += `<div class="lockbar"><p>No key measurements here: the plan sizes are good enough for planning. Measure any of them if you want to check.</p></div>`;
  else if (st.state === 'complete') h += `<div class="lockbar"><p>Key measurements are in${st.fails ? `, but ${st.fails} check${st.fails > 1 ? 's are' : ' is'} out of tolerance` : ''}.</p><button class="btn small primary" data-a="lock" data-ref="${esc(ref)}">${LOCK} Lock in</button></div>`;
  else h += `<div class="lockbar"><p>${st.done} of ${st.total} key measurements in.</p><button class="btn small accent" data-a="next-in" data-ref="${esc(ref)}">Measure next</button></div>`;
  return h;
}

export function sameNoun(it) {
  if (it.kind === 'opening') return it.type === 'window' ? 'window' : 'door';
  return { feature: 'door', room: 'room', object: 'item', structure: it.type || 'structure' }[it.kind] || 'item';
}

function swrow(app, ref, surf, label, value, extra = '') {
  const p = app.p;
  const hex = m.resolveColor(p, value, 'transparent');
  const f = value && value.startsWith('f:') ? m.finishById(p, value.slice(2)) : null;
  const sub = f ? [f.brand, f.code, f.sheen].filter(Boolean).join(' · ') + (f.confirmed ? '' : (f.brand || f.code ? ' · ' : '') + 'to confirm') : value ? 'Custom color' : 'Not set';
  return `<button class="swrow" data-a="color" data-ref="${esc(ref)}" data-surf="${surf}" ${extra}><span class="sw" style="background:${hex}"></span><span class="lbl">${esc(label)}<small>${esc(f ? f.name : value ? value : '')}${sub ? ' · ' + esc(sub) : ''}</small></span><span class="tag">${f ? 'library' : value ? 'custom' : ''}</span></button>`;
}

function finishSection(app, ref, it) {
  if (it.kind === 'object') return '';
  const surf = m.surfacesFor(it);
  if (!surf.length) return '';
  return `<div class="sec"><h3>Colors and finishes</h3>${surf.map(([k, l]) => swrow(app, ref, k, l, m.getSurface(it, k))).join('')}</div>`;
}

function roomExtras(app, ref, r) {
  const sc = app.scene, g = sc.rooms.find((x) => x.ref === ref).g;
  let h = '';
  const btns = [];
  if (app.room !== r.id) btns.push(`<button class="btn primary" data-a="focus" data-ref="${ref}">Open room</button>`);
  btns.push(`<button class="btn" data-a="view" data-v="elev" data-ref="${ref}">Walls</button><button class="btn" data-a="view" data-v="3d" data-ref="${ref}">3D</button>`);
  const open = (app.p.lists || []).filter((x) => x.space === r.id && !x.done).length;
  btns.push(`<button class="btn" data-a="lists" data-ref="${ref}">List${open ? ` <b class="cnt">${open}</b>` : ''}</button>`);
  h += `<div class="row-btns" style="margin-top:6px">${btns.join('')}</div>`;
  const bt2 = 2 * m.trimSpec(app.p).bt;
  h += `<p class="note">${fmtFtIn(g.bbox[2] - g.bbox[0])} × ${fmtFtIn(g.bbox[3] - g.bbox[1])} wall to wall · ${fmtFtIn(g.bbox[2] - g.bbox[0] - bt2)} × ${fmtFtIn(g.bbox[3] - g.bbox[1] - bt2)} on the floor between baseboards · ${Math.round(g.area / 144)} sq ft</p>`;
  h += '\u0000';
  const seen = new Map();
  g.edges.forEach((e) => m.holesOnEdge(sc, e, sc.M.ext).forEach((ho) => { if (!seen.has(ho.ref)) seen.set(ho.ref, e.i); }));
  if (seen.size) {
    h += `<div class="sec"><h3>Doors and windows</h3>` + [...seen.entries()].map(([hr, ei]) => {
      const it = m.getItem(app.p, hr), st = m.status(app.p, hr);
      return `<button class="list-item" data-a="sel" data-ref="${esc(hr)}">${ringSvg(st)}<span>${esc(it.name)}<small>Wall ${ei + 1} · ${statusText(st)}</small></span><span class="n">${it.kind === 'opening' ? it.id : ''}</span></button>`;
    }).join('') + '</div>';
  }
  const objs = app.p.objects.filter((o) => o.room === r.id && !o.dev);
  const devs = app.p.objects.filter((o) => o.room === r.id && o.dev);
  h += `<div class="sec"><h3>Items<span>${objs.length}</span></h3>` + (objs.length ? objs.map((o) => {
    const st = m.status(app.p, 'ob:' + o.id);
    return `<button class="list-item" data-a="sel" data-ref="ob:${esc(o.id)}"><span class="sw" style="width:22px;height:22px;border-radius:6px;background:${m.resolveColor(app.p, o.color)}"></span><span>${esc(o.name)}<small>${fmtFtIn(o.w)} × ${fmtFtIn(o.d)} × ${fmtFtIn(o.h)}${st.state !== 'none' ? ' · ' + statusText(st) : ''}</small></span>${CHEV}</button>`;
  }).join('') : '<p class="empty">No items yet.</p>') + `<div class="row-btns" style="margin-top:8px"><button class="btn small" data-a="add-here" data-ref="${ref}">Add item here</button></div></div>`;
  if (devs.length) {
    const n = (f) => devs.filter(f).length;
    const parts = [[n((o) => ['recept', 'gfi', 'usb', 'r240'].includes(o.dev)), 'receptacle', 'receptacles'], [n((o) => /switch/.test(o.dev)), 'switch box', 'switch boxes'], [n((o) => ['light', 'fanlight', 'vanity', 'exhaust', 'whf'].includes(o.dev)), 'light or fan', 'lights and fans'], [n((o) => ['register', 'return'].includes(o.dev)), 'vent', 'vents']].filter(([c]) => c).map(([c, one, many]) => `${c} ${c > 1 ? many : one}`);
    h += `<div class="sec"><h3>Electrical<span>${devs.length}</span></h3><p class="note" style="margin-top:0">${parts.join(' · ')}</p><div class="row-btns" style="margin-top:8px"><button class="btn small" data-a="elec-room" data-ref="${ref}">Show in the Electric view</button></div></div>` + panelSection(app, ref);
  }
  const walls = g.edges.filter((e) => e.type !== 'open');
  h += `<details class="sec"><summary class="note">Color each wall separately</summary>` + walls.map((e) =>
    swrow(app, ref, 'edge', `Wall ${e.i + 1} · ${m.sideName(e.n)}`, m.wallColorRef(app.p, r, e.i), `data-edge="${e.i}"`)).join('') + '</details>';
  return h;
}

const LINK = '<svg class="ic" viewBox="0 0 24 24" style="width:15px;height:15px;vertical-align:-3px"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
// The figure is always worked out: tape measurements where you have them, plan values for the rest.
const BASIS = {
  verified: ['Verified', 'Every measurement this depends on has been taped.'],
  estimate: ['Unverified', 'Worked out from your tape measurements where you have them and plan values for the rest.'],
  sketch: ['Unverified', 'Worked out from your tape measurements where you have them and plan values for the rest. A point is loose, so part of it is drawn by eye.'],
};
const legNums = (legs) => legs.map((on, i) => (on ? i + 1 : 0)).filter(Boolean);
function needRow(app, n, nLegs) {
  const ln = legNums(n.legs);
  const sub = [n.alt ? `or ${n.alt}` : '', nLegs > 1 ? `leg${ln.length > 1 ? 's' : ''} ${ln.join(', ')}` : ''].filter(Boolean).join(' · ');
  return `<button class="mrow need" data-need="${esc(n.ref)}|${n.key}"><span class="dot"></span>
    <span class="lbl">${esc(n.name)} · ${esc(n.label)}<small>${esc(sub || 'Measure it to verify')}</small></span>
    <span class="v">≈ ${fmtFtIn(n.plan)}<small>plan, used</small></span>${CHEV}</button>`;
}
function rulerSection(app, ref, r) {
  const E = rulerEnds(app, r);
  const A = app.calc && app.calc.id === r.id ? app.calc : analyzeRuler(app.p, r);
  const plan = r.view === 'plan', d3 = r.view === '3d';
  const nLegs = E.legs.length;
  const [bl, bt] = BASIS[A.basis];
  const unv = A.basis !== 'verified';
  let h = `<div class="sec"><div class="calc-total${unv ? ' unv' : ''}"><b>${unv ? '≈ ' : ''}${fmtFtIn(E.total)}</b><span class="basis ${A.basis}">${bl}</span></div>
    <p class="note">${fmtIn(E.total)} · ${nLegs > 1 ? `${nLegs} legs added up` : plan ? 'straight line on the plan' : d3 ? 'straight line in 3D' : 'on ' + esc(rulerWhere(app.p, r))}${nLegs > 1 ? ` · ${fmtFtIn(E.straight)} start to end in a straight line` : ''}</p>`;
  // what is still needed, in plain words
  if (A.basis === 'verified') {
    h += `<div class="callout ok"><p>${bt}${A.planned.length ? ` It uses the planned spot of ${esc(A.planned.join(', '))}.` : ''}</p></div>`;
  } else {
    const nm = A.measured.length, nu = A.needs.length;
    h += '<div class="callout muted">';
    h += `<p>${bt}${nu ? ` It uses <b>${nu} unverified</b> measurement${nu > 1 ? 's' : ''}${nm ? ` and ${nm} taped` : ''}. Figures that rest on them show <b>≈</b> with a dashed edge, and the measurements are outlined in amber on the drawing. The figure updates as you measure.` : ''}</p>`;
    if (A.loose.length) h += `<p>Point${A.loose.length > 1 ? 's' : ''} ${A.loose.map((i) => i + 1).join(', ')} ${A.loose.length > 1 ? 'are' : 'is'} loose (marked <b>?</b>). Drag ${A.loose.length > 1 ? 'them' : 'it'} onto a corner, wall, window, door or item to tie ${A.loose.length > 1 ? 'them' : 'it'} to measurements.</p>`;
    if (nu) h += `<div class="row-btns"><button class="btn small" data-a="calc-measure">Measure ${nu > 1 ? 'them' : 'it'}</button></div>`;
    h += '</div>';
  }
  if (A.fails.length) h += `<div class="callout"><p><b>Check out of tolerance</b> on something this depends on:</p>${A.fails.map((f) => `<p>${esc(f.label)} · ${fmtSigned(f.diff)}</p>`).join('')}</div>`;
  h += '</div>';
  if (A.needs.length) h += `<div class="sec"><h3>Unverified values used<span>${A.needs.length}</span></h3>${A.needs.map((n) => needRow(app, n, nLegs)).join('')}</div>`;
  // legs
  if (nLegs > 1) {
    h += `<div class="sec"><h3>Legs<span>${fmtFtIn(E.total)}</span></h3>` + E.legs.map((l, i) => {
      const st = A.legState[i] || 'ok';
      const from = describeAnchor(app.p, r.pts[i]), to = describeAnchor(app.p, r.pts[i + 1]);
      return `<div class="leg ${st}"><i>${i + 1}</i><span>${esc(from)} → ${esc(to)}<small>${st === 'ok' ? 'Verified' : st === 'est' ? 'Unverified: uses plan values' : 'Unverified: loose point'}</small></span><b${st === 'ok' ? '' : ' class="unv"'}>${st === 'ok' ? '' : '≈ '}${fmtFtIn(l.len)}</b></div>`;
    }).join('') + '</div>';
  } else {
    const comp = plan
      ? [['Along the house', Math.abs(E.dx)], ['Back to front', Math.abs(E.dy)]]
      : d3 ? [['Across the floor', Math.hypot(E.dx, E.dy)], ['Height difference', Math.abs(E.dz)]]
        : [['Along the wall', Math.abs(E.dx)], ['Height difference', Math.abs(E.dy)]];
    const ang = plan ? (((E.ang % 180) + 180) % 180) : Math.abs(E.ang);
    h += `<div class="fgrid" style="margin-top:8px">${comp.map(([l, v]) => `<div class="valbtn" style="cursor:default"><small>${l}</small>${fmtFtIn(v)}</div>`).join('')}<div class="valbtn" style="cursor:default"><small>Angle</small>${Math.round(ang * 10) / 10}°</div></div>`;
  }
  // points
  const lbl = (i) => (i === 0 ? 'Start' : i === r.pts.length - 1 ? 'End' : 'Point ' + (i + 1));
  h += `<div class="sec"><h3>Points<span>${r.pts.length}</span></h3>` + r.pts.map((an, i) => {
    const loose = A.loose.includes(i);
    return `<div class="check${loose ? ' bad' : ''}"><span>${lbl(i)}<small>${loose ? 'Loose · drag it onto something real' : isAttached(an) ? LINK + ' Follows it when it moves' : 'Fixed point'}</small></span><b style="font-size:15px;font-family:var(--font);font-weight:600;text-align:right">${esc(describeAnchor(app.p, an))}</b></div>`;
  }).join('') + `<div class="row-btns" style="margin-top:8px"><button class="btn small" data-a="ru-extend">Add points</button>${r.pts.length > 2 ? '<button class="btn small" data-a="ru-droplast">Remove last point</button>' : ''}</div>
    <p class="note">Tap an end to pick it, then drag it or tap its new spot. Points snap to walls, corners, windows, doors and items.</p></div>`;
  if (A.measured.length) {
    h += `<details class="sec"><summary class="note">Based on ${A.measured.length} taped measurement${A.measured.length > 1 ? 's' : ''}</summary>` +
      A.measured.map((d) => `<div class="check"><span>${esc(d.name)}<small>${esc(d.label)}</small></span><b>${fmtFtIn(d.val)}</b></div>`).join('') + '</details>';
  }
  if (r.pts.length === 2) {
    h += `<div class="sec"><h3>Straighten</h3><div class="chips">${d3
      ? '<button class="chip" data-a="ru-straight" data-v="h">Level</button><button class="chip" data-a="ru-straight" data-v="v">Plumb (straight up)</button>'
      : plan
      ? '<button class="chip" data-a="ru-straight" data-v="h">Along the house</button><button class="chip" data-a="ru-straight" data-v="v">Back to front</button>'
      : '<button class="chip" data-a="ru-straight" data-v="h">Level</button><button class="chip" data-a="ru-straight" data-v="v">Plumb (vertical)</button>'}</div></div>`;
  }
  h += `<div class="toggle"><span>Show on drawing</span><span class="switch"><input type="checkbox" data-a="ru-show" ${r.hidden ? '' : 'checked'}><i></i></span></div>
    <div class="row-btns" style="margin-top:10px">`;
  const here = plan ? app.view === 'plan' : d3 ? app.view === '3d' : app.view === 'elev' && sameCtx(r.ctx, app.room ? { room: app.room, edge: app.ui.elevEdge || 0 } : { wall: app.ui.elevWall });
  if (!here) h += `<button class="btn" data-a="ru-open">Show it</button>`;
  h += `<button class="btn danger" data-a="ru-del">Delete</button></div>`;
  return h;
}

function valbtn(app, ref, key, label, v, state) {
  const dot = state ? `<span class="dot ${state === 'done' ? 'done' : ''}" style="display:inline-block;vertical-align:1px;margin-right:4px"></span>` : '';
  return `<button class="valbtn" data-dim="${esc(ref)}|${key}"><small>${dot}${esc(label)}</small>${fmtFtIn(v)}</button>`;
}

function objectSection(app, ref, o) {
  const p = app.p;
  const sc = app.scene;
  const so = sc.objects.find((x) => x.ref === ref);
  const r = o.room && sc.rooms.find((x) => x.item.id === o.room);
  const rb = r ? r.g.bbox : [sc.M.ext, sc.M.ext, sc.M.L - sc.M.ext, sc.M.D - sc.M.ext];
  const bb = so.box;
  let h = '';
  if (!o.track) {
    h += `<div class="sec"><h3>Size<span>tap to type</span></h3><div class="fgrid">${valbtn(app, ref, 'w', 'Width', o.w)}${valbtn(app, ref, 'd', 'Depth', o.d)}${valbtn(app, ref, 'h', 'Height', o.h)}</div></div>`;
    h += `<div class="sec"><h3>Placement<span>${r ? esc(r.item.name) : 'house'}</span></h3><div class="fgrid">
      ${valbtn(app, ref, 'offL', 'From left-end side', bb[0] - rb[0])}${valbtn(app, ref, 'offR', 'From right-end side', rb[2] - bb[2])}
      ${valbtn(app, ref, 'offB', 'From back side', bb[1] - rb[1])}${valbtn(app, ref, 'offF', 'From front side', rb[3] - bb[3])}
      ${valbtn(app, ref, 'z', 'Bottom above floor', o.z || 0)}</div><p class="note">Drag it on the plan or in 3D. It snaps to walls and other items.</p></div>`;
  } else {
    h += `<div class="sec"><h3>Placement<span>${r ? esc(r.item.name) : 'house'}</span></h3><div class="fgrid">${valbtn(app, ref, 'offR', 'From right-end side', rb[2] - bb[2])}${valbtn(app, ref, 'offF', 'From front side', rb[3] - bb[3])}</div></div>`;
  }
  h += placeSection(app, ref, o);
  const rot = (((o.rot || 0) % 360) + 360) % 360;
  h += `<div class="sec"><h3>Rotation<span>${Math.round(rot * 10) / 10}°</span></h3><div class="chips">
    ${[0, 90, 180, 270].map((a) => `<button class="chip" data-a="rot" data-v="${a}" aria-pressed="${Math.abs(rot - a) < 0.01}">${a}°</button>`).join('')}
    <button class="chip" data-a="rotd" data-v="-15">−15°</button><button class="chip" data-a="rotd" data-v="15">+15°</button>
    <label class="chip" style="gap:4px">Exact <input data-a="rotnum" type="number" inputmode="decimal" step="any" value="${Math.round(rot * 10) / 10}" style="width:64px;border:0;background:transparent;text-align:right"></label></div></div>`;
  h += `<div class="sec"><h3>Look</h3>${swrow(app, ref, 'color', 'Body color', o.color)}
    ${o.top ? swrow(app, ref, 'top', `Top (${fmtFtIn(o.top.t || 1.5)} thick)`, o.top.color) : ''}
    <div class="row-btns" style="margin:6px 0">${o.top ? '<button class="btn small" data-a="rmtop">Remove top</button>' : '<button class="btn small" data-a="addtop">Add a countertop or top</button>'}</div>
    <label class="field"><span>Opacity ${Math.round((o.opacity ?? 1) * 100)}%</span><input type="range" min="0.1" max="1" step="0.05" value="${o.opacity ?? 1}" data-a="opacity"></label>
    <div class="toggle"><span>Wireframe outline</span><span class="switch"><input type="checkbox" data-a="wire" ${o.wire ? 'checked' : ''}><i></i></span></div>
    <div class="toggle"><span>Show name</span><span class="switch"><input type="checkbox" data-a="label" ${o.label !== false ? 'checked' : ''}><i></i></span></div></div>`;
  h += `<div class="sec"><h3>Details</h3><div class="fgrid">
    <label class="field"><span>Type</span><select data-a="cat">${CATS.map(([k, l]) => `<option value="${k}" ${o.cat === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="field"><span>Room</span><select data-a="room"><option value="">None</option>${p.rooms.map((rr) => `<option value="${rr.id}" ${o.room === rr.id ? 'selected' : ''}>${esc(rr.name)}</option>`).join('')}</select></label></div>
    <div class="toggle"><span>Built-in (measure to lock in)</span><span class="switch"><input type="checkbox" data-a="track" ${o.track ? 'checked' : ''}><i></i></span></div>
    <div class="toggle"><span>Pinned in place<small style="display:block;color:var(--muted);font-size:12px">Cannot be dragged or nudged by accident. You can still measure it.</small></span><span class="switch"><input type="checkbox" data-a="pinobj" ${o.pinned ? 'checked' : ''}><i></i></span></div>
    <div class="toggle"><span>Lock position, size and measurements</span><span class="switch"><input type="checkbox" data-a="lockobj" ${o.locked ? 'checked' : ''}><i></i></span></div>
    <label class="field" style="margin-top:6px"><span>Notes</span><textarea rows="2" data-a="note" placeholder="Model, store, link, delivery date">${esc(o.note || '')}</textarea></label>
    <div class="row-btns" style="margin-top:10px"><button class="btn" data-a="dup">Duplicate</button><button class="btn danger" data-a="del">Delete</button></div></div>`;
  return h;
}

// One-tap placement: a pad of arrows (push to what is that way), corners, center, and
// center on the wall or on a window in it.
const AR = (deg) => `<svg class="ic" viewBox="0 0 24 24" style="transform:rotate(${deg}deg)"><path d="M12 19V5M6 11l6-6 6 6"/></svg>`;
function placeSection(app, ref, o) {
  if (o.locked) return '';
  if (o.pinned) return `<div class="sec pinbar"><p>Pinned in place, so it is not dragged by accident.</p><button class="btn small" data-a="unpin">Unpin to move</button></div>`;
  if (o.track && o.dims && (m.isMeasured(o.dims.offL) || m.isMeasured(o.dims.offB))) return '';
  const cl = m.clearances(app.p, app.scene, o);
  const wall = cl.filter((c) => c.target.kind === 'wall').sort((a, b) => a.gap - b.gap)[0];
  let win = false;
  if (wall) {
    const r = app.scene.rooms.find((x) => x.ref === wall.target.ref), e = r && r.g.edges[wall.target.e];
    win = !!e && m.holesOnEdge(app.scene, e, app.scene.M.ext).length > 0;
  }
  const B = (v, deg, lbl) => `<button data-a="place" data-v="${v}" aria-label="${lbl}" title="${lbl}">${deg == null ? '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></svg>' : AR(deg)}</button>`;
  return `<div class="sec"><h3>Move it<span>to what is around it</span></h3><div class="place">
    <div class="placepad" role="group" aria-label="Move the item">
      ${B('NW', -45, 'Into the back left corner')}${B('N', 0, 'To the back')}${B('NE', 45, 'Into the back right corner')}
      ${B('W', -90, 'To the left end')}${B('C', null, 'Center between what is around it')}${B('E', 90, 'To the right end')}
      ${B('SW', -135, 'Into the front left corner')}${B('S', 180, 'To the front')}${B('SE', 135, 'Into the front right corner')}
    </div>
    <div class="placemore">
      ${wall ? `<button class="chip" data-a="place" data-v="wall" title="Centers it in the wall space it is in: between a doorway and the corner, or the whole wall when there is no door">Center on wall</button>` : ''}
      ${win ? `<button class="chip" data-a="place" data-v="window">Center on window</button>` : ''}
      <p class="note">Arrows push it against the wall or item that way (up is the back of the house on the plan). The middle centers it. Center on wall centers it in the wall space it is in, between a doorway and the corner. Gaps show on the plan as it moves; tap one to type it.</p>
    </div></div></div>`;
}

export function openRulerView(app, ref) {
  const r = m.getItem(app.p, ref);
  if (!r) return;
  if (r.view === 'plan') { app.room = null; app.setView('plan'); app.select(ref, { fit: true }); return; }
  if (r.view === '3d') { app.sel = ref; app.setView('3d'); return; }
  if (r.ctx.room != null) { app.room = r.ctx.room; app.ui.elevEdge = r.ctx.edge; } else { app.room = null; app.ui.elevWall = r.ctx.wall; }
  app.sel = ref;
  app.setView('elev');
}

export function renderInspector(app, ref) {
  const p = app.p, it = m.getItem(p, ref);
  if (!it) return '';
  if (it.kind === 'circuit') return renderCircuit(app, ref, it);
  if (isDevice(it)) return renderDevice(app, ref, it);
  const st = m.status(p, ref);
  let h = `<div class="insp-head"><div><div class="eyebrow">${esc(kindLabel(p, it))}${st.state !== 'none' ? ' · ' + statusText(st) : ''}</div>
    <h2><button data-a="rename" data-ref="${esc(ref)}" aria-label="Rename">${esc(it.name || (it.kind === 'ruler' ? (it.pts && it.pts.length > 2 ? 'Span' : 'Ruler') : it.id))}</button></h2></div>
    <div class="insp-actions">${st.state === 'plan' || st.state === 'partial' ? `<button class="btn small accent" data-a="next-in" data-ref="${esc(ref)}">Measure</button>` : ringSvg(st)}<button class="icon-btn" data-a="close" aria-label="Close details">${X}</button></div></div>`;
  if (it.kind === 'house') h += `<p class="note">${esc(p.meta.model || '')}. Plan values come from the floor plan and quote until you measure them.</p>`;
  if (it.kind === 'feature') { const r = m.featureRoom(p, it.id); h += `<div class="row-btns" style="margin-top:6px"><button class="btn small" data-a="sel" data-ref="rm:${r.id}">${esc(r.name)}</button><button class="btn small" data-a="view" data-v="elev" data-ref="${ref}">Wall view</button></div>`; }
  if (it.kind === 'room') {
    const [top, rest] = roomExtras(app, ref, it).split('\u0000');
    h += top + measureSection(app, ref, it) + rest;
  } else if (it.kind === 'ruler') {
    h += rulerSection(app, ref, it);
  } else {
    if (it.kind === 'object') h += objectSection(app, ref, it) + panelSection(app, ref);
    if (it.kind === 'opening') h += coverSection(app, it);
    h += measureSection(app, ref, it);
  }
  if (it.kind !== 'ruler') h += notesSection(app, ref, it);
  h += finishSection(app, ref, it);
  if (it.kind === 'opening') h += `<p class="note">${esc(it.spec || '')}${it.room ? ` · ${esc(it.room)}` : ''} · tag ${esc(it.tag)} · ${it.id}</p>`;
  if (it.kind === 'object' && it.track) h += '';
  return h;
}

// Lines from the lists about this room or item, with a way to add one.
const BOX = '<i></i>';
function notesSection(app, ref, it) {
  const p = app.p, all = p.lists || [];
  let lines, title, space;
  if (it.kind === 'room') { space = it.id; lines = kids(p, null, it.id); title = 'List'; }
  else if (it.kind === 'house') { space = 'house'; lines = kids(p, null, 'house'); title = 'Whole-house list'; }
  else { space = spaceOfRef(ref); lines = all.filter((x) => x.ref === ref); title = 'Notes'; }
  const open = lines.filter((x) => !x.done);
  const show = [...open, ...lines.filter((x) => x.done)].slice(0, 4);
  let h = `<div class="sec"><h3><span>${title}</span><span>${lines.length ? `${lines.length - open.length} of ${lines.length} checked` : ''}</span></h3>`;
  for (const x of show) {
    const pr = kids(p, x.id).length ? progress(p, x.id) : null;
    const extra = [x.images.length ? `${x.images.length} photo${x.images.length > 1 ? 's' : ''}` : '', x.links.length ? `${x.links.length} link${x.links.length > 1 ? 's' : ''}` : '', pr ? `${pr.done}/${pr.total} steps` : ''].filter(Boolean).join(' · ');
    h += `<button class="note-line${x.done ? ' done' : ''}" data-a="note-go" data-id="${esc(x.id)}" data-space="${esc(x.space)}">${BOX}<span>${esc(x.text || 'Untitled line')}${extra ? `<small style="display:block;color:var(--muted);font-size:12px;text-decoration:none">${extra}</small>` : ''}</span></button>`;
  }
  if (lines.length > show.length) h += `<p class="note">${lines.length - show.length} more in the list</p>`;
  h += `<div class="row-btns" style="margin-top:8px"><button class="btn small" data-a="note-add" data-ref="${esc(ref)}" data-space="${esc(space)}">+ Add a ${it.kind === 'room' || it.kind === 'house' ? 'line' : 'note'}</button>`;
  h += `<button class="btn small" data-a="lists" data-ref="${esc(ref)}" data-space="${esc(space)}">Open ${esc(it.kind === 'room' || it.kind === 'house' ? 'list' : spaceName(p, space) + ' list')}</button></div></div>`;
  return h;
}

// Window-covering sizes at a glance: inside mount (the drywall opening) and outside mount (outside of casing).
function coverSection(app, it) {
  const c = m.coverSizes(app.p, it), T = m.trimSpec(app.p);
  const meas = (k) => m.isMeasured(it.dims[k]);
  const sz = ([w, hh], kw, kh) => `${meas(kw) && meas(kh) ? '' : '≈ '}${fmtFtIn(w)} × ${fmtFtIn(hh)}`;
  return `<div class="sec"><h3>For coverings</h3><div class="fgrid">
    <div class="valbtn" style="cursor:default"><small>Inside mount</small>${sz(c.inside, 'opW', 'opH')}</div>
    <div class="valbtn" style="cursor:default"><small>Outside mount, over casing</small>${sz(c.outside, 'inW', 'inH')}</div></div>
    <p class="note">Casing ${fmtIn(T.cw)} sides${it.type === 'window' ? ' and bottom' : ''}, ${fmtIn(T.ch)} head, ${fmtIn(T.ct)} thick. Change the trim on the House.</p></div>`;
}

export function bindInspector(app, el) {
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-dim],[data-a],[data-need]');
    if (!t) return;
    if (t.dataset.dim) { const [ref, key] = t.dataset.dim.split('|'); app.openDim(ref, key); return; }
    if (t.dataset.need) { const [ref, key] = t.dataset.need.split('|'); app.openDim(ref, key, { calc: app.sel }); return; }
    const a = t.dataset.a, ref = t.dataset.ref || app.sel || (app.room ? 'rm:' + app.room : null);
    const p = app.p;
    if (a === 'close' && app.view === 'elec' && !app.sel) { app.sheet = 'closed'; app.render(); return; }
    if (a === 'close') { if (app.sel && app.room && app.sel !== 'rm:' + app.room) app.select(null); else if (app.room) app.unfocus(); else app.select(null); }
    else if (a === 'lock') app.lock(ref);
    else if (a === 'unlock') app.unlock(ref);
    else if (a === 'next-in') { const sl = m.slots(p, ref).find((s) => s.req && !m.doneBy(p, m.getItem(p, ref), s.key)) || m.slots(p, ref).find((s) => !m.doneBy(p, m.getItem(p, ref), s.key)); if (sl) app.openDim(ref, sl.key); }
    else if (a === 'focus') app.focusRoom(ref.slice(3));
    else if (a === 'copy-sizes') openCopySizes(app, ref);
    else if (a === 'place') app.placeItem(ref, t.dataset.v);
    else if (a === 'elec-room') { app.room = ref.slice(3); app.sel = null; app.setView('elec'); requestAnimationFrame(() => app.planView.fitBox(app.scene.rooms.find((x) => x.ref === ref).g.bbox, 40)); }
    else if (a === 'unpin') app.commit('Unpin', (pp) => { m.getItem(pp, ref).pinned = false; });
    else if (a === 'lists') app.openLists({ space: t.dataset.space || (ref && ref.startsWith('rm:') ? ref.slice(3) : spaceOfRef(ref)) });
    else if (a === 'note-add') { const it = m.getItem(p, ref); app.openLists({ space: t.dataset.space, add: true, ref: it && (it.kind === 'room' || it.kind === 'house') ? null : ref }); }
    else if (a === 'note-go') app.openLists({ space: t.dataset.space, focusId: t.dataset.id });
    else if (a === 'sel') app.select(ref, { fit: true, focus: ref.startsWith('ft:') });
    else if (a === 'view') {
      const it = m.getItem(p, ref);
      if (it.kind === 'room') app.room = it.id;
      if (it.kind === 'feature') { const r = m.featureRoom(p, it.id); app.room = r.id; app.ui.elevEdge = it.edge; app.sel = ref; }
      app.setView(t.dataset.v);
    } else if (a === 'add-here') { const { openAddItem } = await import('./sheets.js'); openAddItem(app, ref.slice(3)); }
    else if (a === 'color') {
      const it = m.getItem(p, ref), surf = t.dataset.surf;
      const edge = t.dataset.edge != null ? +t.dataset.edge : null;
      const cur = surf === 'edge' ? m.wallColorRef(p, it, edge) : m.getSurface(it, surf);
      const label = surf === 'edge' ? `${it.name}, wall ${edge + 1}` : `${it.name} · ${(m.surfacesFor(it).find((s) => s[0] === surf) || [0, surf === 'top' ? 'top' : 'body color'])[1]}`;
      openColorPicker({
        title: label, value: cur, p, allowNone: surf === 'edge',
        onLibraryChange: (f) => app.commit('Add finish', (pp) => { pp.finishes.push(f); }, { quiet: true }),
        onPick: (v) => app.commit('Change color', (pp) => {
          const x = m.getItem(pp, ref);
          if (surf === 'edge') x.edges[edge].finish = v || null;
          else m.setSurface(pp, x, surf, v);
        }),
      });
    } else if (a === 'rename') {
      const it = m.getItem(p, ref);
      const h2 = t.parentElement;
      h2.innerHTML = `<input type="text" value="${esc(it.name)}" style="font:inherit;width:100%;border:1px solid var(--line);border-radius:10px;padding:4px 8px;background:var(--surface2)">`;
      const inp = h2.querySelector('input');
      inp.focus(); inp.select();
      const done = () => { const v = inp.value.trim(); if (v && v !== it.name) app.commit('Rename', (pp) => { m.getItem(pp, ref).name = v; }); else app.render(); };
      inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') inp.blur(); if (ev.key === 'Escape') { inp.value = it.name; inp.blur(); } });
      inp.addEventListener('blur', done, { once: true });
    } else if (a === 'rot' || a === 'rotd') {
      app.commit('Rotate', (pp) => { const o = m.getItem(pp, ref); if (o.locked) throw new Error('This item is locked'); if (o.pinned) throw new Error('Pinned in place. Unpin it to turn it.'); o.rot = a === 'rot' ? +t.dataset.v : (((o.rot || 0) + +t.dataset.v) % 360 + 360) % 360; m.syncObjDims(pp, o); app.settle(pp, o); });
    } else if (a === 'ru-del') app.deleteRuler(ref);
    else if (a === 'calc-measure') app.measureCalc(ref);
    else if (a === 'ru-extend') app.extendRuler(ref);
    else if (a === 'ru-droplast') app.commit('Remove point', (pp) => { const x = m.getItem(pp, ref); if (x.pts.length > 2) x.pts.pop(); });
    else if (a === 'ru-open') openRulerView(app, ref);
    else if (a === 'ru-straight') {
      const r = m.getItem(p, ref), E = rulerEnds(app, r), v = t.dataset.v;
      app.commit('Straighten ruler', (pp) => {
        const x = m.getItem(pp, ref), a = x.pts[0], b = x.pts[1];
        if (x.view === '3d') {
          const P = ['x', 'y', 'hc', 'hw', 'f', 'op', 's', 'q', 'ft', 'rm', 'e', 'ob', 'fu', 'fv'], plan = (an) => Object.fromEntries(P.filter((k) => an[k] !== undefined).map((k) => [k, an[k]]));
          x.pts[1] = v === 'h' ? Object.assign({}, b, { z: E.a[2], za: a.za || null, lbl: 'Level' }) : Object.assign(plan(a), { z: E.b[2], za: b.za || null, lbl: 'Plumb' });
        } else if (x.view === 'plan') x.pts[1] = v === 'h' ? { x: E.b[0], y: E.a[1], lbl: 'Straightened' } : { x: E.a[0], y: E.b[1], lbl: 'Straightened' };
        // keep each axis tied to what it was tied to
        else x.pts[1] = v === 'h' ? { t: E.b[0], z: E.a[1], ta: b.ta || null, za: a.za || null, lbl: 'Level' } : { t: E.a[0], z: E.b[1], ta: a.ta || null, za: b.za || null, lbl: 'Plumb' };
      });
    } else if (a === 'addtop') app.commit('Add top', (pp) => { const o = m.getItem(pp, ref); o.top = { color: 'f:counter', t: 1.5 }; });
    else if (a === 'rmtop') app.commit('Remove top', (pp) => { m.getItem(pp, ref).top = null; });
    else if (a === 'dup') {
      const id = m.newId('o');
      app.commit('Duplicate', (pp) => {
        const o = m.getItem(pp, ref);
        const c = JSON.parse(JSON.stringify(o));
        Object.assign(c, { id, name: o.name + ' copy', x: o.x + 12, y: o.y + 12, locked: false, track: false, dims: null, pinned: false, verified: false });
        pp.objects.push(c);
      });
      app.select('ob:' + id);
    } else if (a === 'del') {
      const o = m.getItem(p, ref);
      if (o.locked) { app.toast('Unlock it first'); return; }
      if (await confirmModal(`Delete ${o.name}?`, o.track ? 'It is a built-in with lock-in measurements. Undo can bring it back.' : 'Undo can bring it back.', 'Delete', true)) {
        app.commit('Delete item', (pp) => { pp.objects = pp.objects.filter((x) => x.id !== o.id); });
        app.select(null);
      }
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target, a = t.dataset.a;
    if (!a) return;
    const ref = app.sel;
    const it = m.getItem(app.p, ref);
    if (!it) return;
    if (a === 'ru-show') app.commit(t.checked ? 'Show ruler' : 'Hide ruler', (pp) => { m.getItem(pp, ref).hidden = !t.checked; });
    else if (a === 'opacity') app.commit('Opacity', (pp) => { m.getItem(pp, ref).opacity = +t.value; });
    else if (a === 'wire') app.commit('Wireframe', (pp) => { m.getItem(pp, ref).wire = t.checked; });
    else if (a === 'label') app.commit('Show name', (pp) => { m.getItem(pp, ref).label = t.checked; });
    else if (a === 'cat') app.commit('Type', (pp) => { m.getItem(pp, ref).cat = t.value; });
    else if (a === 'room') app.commit('Room', (pp) => { m.getItem(pp, ref).room = t.value || null; m.syncObjDims(pp, m.getItem(pp, ref)); });
    else if (a === 'pinobj') app.commit(t.checked ? 'Pin in place' : 'Unpin', (pp) => { m.getItem(pp, ref).pinned = t.checked; });
    else if (a === 'lockobj') app.commit(t.checked ? 'Lock item' : 'Unlock item', (pp) => { m.setLock(pp, ref, t.checked); });
    else if (a === 'note') app.commit('Note', (pp) => { m.getItem(pp, ref).note = t.value; });
    else if (a === 'rotnum') { const v = parseFloat(t.value); if (isFinite(v)) app.commit('Rotate', (pp) => { const o = m.getItem(pp, ref); if (o.pinned) throw new Error('Pinned in place. Unpin it to turn it.'); o.rot = ((v % 360) + 360) % 360; m.syncObjDims(pp, o); app.settle(pp, o); }); }
    else if (a === 'track') {
      if (t.checked) app.commit('Make built-in', (pp) => m.makeTracked(pp, m.getItem(pp, ref)));
      else app.commit('Not built-in', (pp) => { const o = m.getItem(pp, ref); o.track = false; });
    }
  });
  el.addEventListener('input', (e) => {
    if (e.target.dataset.a === 'opacity') {
      const lab = e.target.previousElementSibling;
      if (lab) lab.textContent = `Opacity ${Math.round(e.target.value * 100)}%`;
    }
  });
}
