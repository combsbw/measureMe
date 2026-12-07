// The Electric view's details sheet: the panel schedule, house load, calculators and
// troubleshooting when nothing is selected; a device or a circuit when one is.
import * as m from './model.js';
import { fmtFtIn } from './measure.js';
import * as E from './elec.js';
import { insertItem, kids } from './listmodel.js';
import { sheet, confirmModal } from './sheets.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const CHEV = '<svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
const X = '<svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const kva = (va) => (va >= 1000 ? (Math.round(va / 100) / 10).toLocaleString() + ' kVA' : Math.round(va) + ' VA');
const dot = (id) => `<i class="cdot" style="background:${id ? E.circuitColor(id) : 'var(--faint)'}"></i>`;
const breaker = (c) => `${c.amps || 15} A · ${c.volts || 120} V${c.gfci ? ' · GFCI' : ''}${c.afci ? ' · AFCI' : ''}`;
const AMPS = [15, 20, 25, 30, 40, 50, 60, 70, 100];
const sqft = (app) => Math.round(app.scene.rooms.reduce((s, r) => s + r.g.area, 0) / 144);

// share of the breaker, with a mark at 80% (the limit for loads that run for hours)
function loadBar(L) {
  const cls = L.pct > 1 ? 'over' : L.pct > 0.8 ? 'high' : '';
  return `<span class="loadbar ${cls}" title="${Math.round(L.pct * 100)}% of the breaker"><i style="width:${Math.min(100, L.pct * 100)}%"></i><b></b></span>`;
}
function circuitRow(app, c) {
  const L = E.circuitLoad(app.p, c);
  const sub = `${breaker(c)} · ${L.devices} device${L.devices === 1 ? '' : 's'}${L.va ? ' · ' + kva(L.va) + ' planned' : ''}${c.confirmed ? ' · checked' : ''}`;
  return `<button class="list-item ckt" data-e="sel" data-ref="ci:${esc(c.id)}"><span class="cnum" style="--c:${E.circuitColor(c.id)}">${esc(c.id)}</span><span>${esc(c.name)}<small>${esc(sub)}</small>${loadBar(L)}</span>${CHEV}</button>`;
}

/* ---------- the main panel, drawn as breakers ---------- */
// hot: circuits tied to the selection (id -> why). Odd positions down the left, even down the right.
function panelHtml(app, hot, { compact = false } = {}) {
  const p = app.p, L = E.panelLayout(p), o = E.panelOpts(p);
  const move = !compact && app.ui.epMove, pick = move ? app.ui.epPick : null;
  const top = Math.max(2, ...L.used.keys());
  const rows = compact ? Math.ceil(top / 2) : L.spaces / 2;
  let cells = '';
  for (const [cid, a] of L.at) {
    const c = E.circuitById(p, cid), Ld = E.circuitLoad(p, c);
    const col = a.slot % 2 ? 1 : 2, isHot = hot.has(cid), dim = hot.size && !isHot;
    const cls = `ep-bkr${col === 2 ? ' r' : ''}${isHot ? ' hot' : ''}${dim ? ' dim' : ''}${pick === cid ? ' picked' : ''}${a.poles > 1 ? ' p2' : ''}`;
    cells += `<button class="${cls}" style="grid-column:${col};grid-row:${Math.ceil(a.slot / 2)} / span ${a.poles};--c:${E.circuitColor(cid)}" data-e="ep" data-c="${esc(cid)}" data-s="${a.slot}" title="${esc(`Circuit ${cid}: ${c.name}${isHot ? ' (' + hot.get(cid) + ')' : ''}`)}">`
      + `<i class="ep-pos">${E.slotLabel(a.slot, a.poles)}</i><b class="ep-num">${esc(cid)}</b><span class="ep-a">${c.amps || 15} A</span>`
      + (!compact && o.names ? `<span class="ep-name">${esc(c.name)}</span>` : '')
      + (o.load ? `<span class="ep-load ${Ld.over ? 'over' : Ld.high ? 'high' : ''}"><i style="width:${Math.min(100, Ld.pct * 100)}%"></i></span>` : '') + '</button>';
  }
  for (let sl = 1; sl <= rows * 2; sl++) if (!L.used.has(sl)) cells += `<button class="ep-empty${sl % 2 ? '' : ' r'}" style="grid-column:${sl % 2 ? 1 : 2};grid-row:${Math.ceil(sl / 2)}" data-e="ep" data-s="${sl}" ${move ? '' : 'tabindex="-1"'} aria-label="Space ${sl}"><i class="ep-pos">${sl}</i></button>`;
  return `<div class="epanel${compact ? ' compact' : ''}${move ? ' moving' : ''}"><div class="ep-main"><span>Main breaker</span><b>${p.settings.serviceAmps || 200} A</b></div><div class="ep-grid" style="grid-template-rows:repeat(${rows}, auto)">${cells}</div></div>`;
}
// what lit up and why, as rows that open each circuit
function hotRows(app, hot) {
  return [...hot].map(([cid, why]) => {
    const c = E.circuitById(app.p, cid);
    if (!c) return `<p class="note">Circuit ${esc(cid)} (${esc(why)}) is not in the panel schedule yet.</p>`;
    return `<button class="list-item ckt" data-e="sel" data-ref="ci:${esc(cid)}"><span class="cnum" style="--c:${E.circuitColor(cid)}">${esc(cid)}</span><span>${esc(c.name)}<small>${esc(why)} · ${breaker(c)}</small></span>${CHEV}</button>`;
  }).join('');
}
// A small panel in an item's details: its breakers light up.
export function panelSection(app, ref) {
  const p = app.p;
  if (!(p.circuits || []).length) return '';
  const hot = E.relatedCircuits(p, ref);
  if (!hot.size) return '';
  const o = E.panelOpts(p);
  return `<div class="sec"><h3>At the panel<span>${hot.size} breaker${hot.size === 1 ? '' : 's'}${o.wiring ? ' · wiring on the plan' : ''}</span></h3>${panelHtml(app, hot, { compact: true })}${hotRows(app, hot)}
    <div class="row-btns" style="margin-top:8px"><button class="btn small" data-e="panel-open">Panel and options</button></div></div>`;
}
// The whole panel with its options: on the Electric view's home sheet and the panel's own details.
function panelFull(app, hot) {
  const p = app.p, o = E.panelOpts(p), L = E.panelLayout(p);
  const fixed = (p.circuits || []).some((c) => String(c.slot || '').trim());
  const auto = [...L.at.values()].filter((a) => a.auto).length;
  const tog = (k, label, sub) => `<label class="toggle"><span>${label}${sub ? `<small style="display:block;color:var(--muted);font-size:12px">${sub}</small>` : ''}</span><span class="switch"><input type="checkbox" data-e="ep-opt" data-k="${k}" ${o[k] ? 'checked' : ''}><i></i></span></label>`;
  return `<div class="sec"><h3>Main panel<span>${app.ui.epMove ? (app.ui.epPick ? `move breaker ${esc(app.ui.epPick)}: tap its new space` : 'tap the breaker to move') : 'tap a breaker to trace it'}</span></h3>
    ${panelHtml(app, hot)}
    ${hot.size ? hotRows(app, hot) : ''}
    <p class="note">${auto ? `${auto} breaker${auto === 1 ? ' sits' : 's sit'} by circuit number until you place ${auto === 1 ? 'it' : 'them'}. ` : ''}Pick any item, room or circuit and the breakers it is tied to light up here and on its details, with the wiring drawn on the plan.</p>
    <div class="chips" style="margin:6px 0 4px"><button class="chip" data-e="ep-move" aria-pressed="${!!app.ui.epMove}">${app.ui.epMove ? 'Done moving' : 'Move breakers'}</button><button class="chip" data-e="add-ckt">Add a circuit</button>${fixed ? '<button class="chip" data-e="ep-reset">Positions by circuit number</button>' : ''}</div>
    <details class="ep-opts"><summary class="note"><b>Panel options</b></summary>
      <div class="fgrid"><label class="field"><span>Spaces</span><select data-e="ep-spaces">${[20, 24, 30, 32, 40, 42, 48, 60].filter((n) => n >= Math.max(...L.used.keys(), 2) - 1 || n === L.spaces).map((n) => `<option value="${n}" ${n === L.spaces ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      ${tog('names', 'Circuit names on the breakers')}
      ${tog('load', 'Load bars on the breakers', 'Planned load against the breaker size')}
      <p class="eyebrow" style="margin:10px 0 2px">When an item is picked, also light up</p>
      ${tog('legs', 'Switch legs', 'A switch lights up the circuits of what it runs; a light, the circuit of its switch')}
      ${tog('room', 'Everything in its room', 'Every circuit with a device in the same room')}
      ${tog('wiring', 'Wiring on the plan', 'The estimated cable route of each circuit that lights up')}
    </details></div>`;
}

/* ---------- receptacle height ---------- */
function outletSection(app) {
  const p = app.p, z = E.outletHeight(p);
  const list = p.objects.filter(E.isStandardOutlet);
  if (!list.length) return '';
  const off = list.filter((o) => Math.abs((o.z || 0) - z) > 0.01 && !o.locked);
  const set = typeof p.settings.outletZ === 'number';
  return `<div class="sec"><h3>Receptacle height<span>${list.length} wall receptacles</span></h3>
    <div class="fgrid"><label class="field"><span>Bottom of the plate (in)</span><input type="number" inputmode="decimal" step="0.25" min="0" max="23" data-e="oz" value="${z}"></label>
    <div class="valbtn" style="cursor:default"><small>Center of the box</small>${fmtFtIn(z + E.DEV.recept.h / 2)}</div></div>
    <p class="note">Every ordinary wall receptacle sits at this one height${set ? '' : ', for now an inch under the window casing (the low windows have a 16 in sill on the plan). Measure one and enter it here'}. Changing it moves all of them; counter, appliance and outdoor receptacles keep their own heights.${off.length ? ` ${off.length} ${off.length === 1 ? 'is' : 'are'} at another height.` : ''}</p>
    ${off.length ? '<div class="row-btns"><button class="btn small" data-e="oz-all">Put them all at this height</button></div>' : ''}</div>`;
}
function setOutletZ(pp, z) {
  pp.settings.outletZ = z;
  for (const o of pp.objects) if (E.isStandardOutlet(o) && !o.locked) o.z = z;
}

/* ---------- nothing selected: the panel and the tools ---------- */
export function renderElecHome(app) {
  const p = app.p;
  const devs = p.objects.filter(E.isDevice);
  const checked = devs.filter((o) => o.verified).length;
  const panel = devs.find((o) => o.dev === 'panel');
  const cs = E.sortedCircuits(p);
  let h = `<div class="insp-head"><div><div class="eyebrow">Electric · ${devs.length} devices and vents · ${cs.length} circuits</div><h2>Electrical plan</h2></div>
    <div class="insp-actions"><button class="btn small accent" data-e="add-dev">Add device</button><button class="icon-btn" data-a="close" aria-label="Put the schedule away">${X}</button></div></div>`;
  h += `<p class="note">From the factory electrical sheet. ${checked ? `${checked} of ${devs.length} checked on site.` : 'Positions and circuit numbers are read from the drawing; check them on site and at the panel.'} Tap a circuit to trace it, or a symbol to see it.</p>`;
  if (panel) h += `<div class="row-btns" style="margin:4px 0 8px"><button class="btn small" data-e="sel" data-ref="ob:${esc(panel.id)}">Main panel · ${esc((p.rooms.find((r) => r.id === panel.room) || {}).name || 'house')}</button><button class="btn small" data-e="lists">Electrical list${openCount(p) ? ` <b class="cnt">${openCount(p)}</b>` : ''}</button></div>`;
  h += panelFull(app, E.relatedCircuits(p, app.room ? 'rm:' + app.room : null));
  // panel schedule
  h += `<div class="sec"><h3>Panel schedule<span>planned load · mark at 80%</span></h3>${cs.map((c) => circuitRow(app, c)).join('') || '<p class="empty">No circuits yet.</p>'}
    <div class="row-btns" style="margin-top:8px"><button class="btn small" data-e="add-ckt">Add a circuit</button></div></div>`;
  // whole house
  const D = E.houseDemand(p, sqft(app));
  const svc = p.settings.serviceAmps || 200;
  const sp = D.amps240 / svc;
  h += `<div class="sec"><h3>House load<span>planning estimate</span></h3>
    <div class="fgrid"><div class="valbtn" style="cursor:default"><small>Estimated demand</small>${kva(D.demand)}</div><div class="valbtn" style="cursor:default"><small>At 240 V</small>${Math.round(D.amps240)} A</div>
    <label class="field"><span>Service size</span><select data-e="svc">${[100, 125, 150, 200, 225, 320, 400].map((a) => `<option value="${a}" ${a === svc ? 'selected' : ''}>${a} A</option>`).join('')}</select></label></div>
    <p style="margin:8px 0 2px">${loadBar({ pct: sp })} <span class="note">${Math.round(sp * 100)}% of a ${svc} A service</span></p>
    <details><summary class="note">How this is worked out</summary><p class="note">${sqft(app).toLocaleString()} sq ft at 3 VA (${kva(D.lighting)}), ${D.small} small-appliance and ${D.laundry} laundry circuit${D.laundry === 1 ? '' : 's'} at 1,500 VA, fixed appliances ${kva(D.fixed)}; the first 10 kVA at 100% and the rest at 40%, plus electric heat ${kva(D.heat)} at 65%. In the style of the optional dwelling calculation (NEC 220.82). A planning figure, not a code calculation; appliance sizes are typical until you enter nameplate values on each device.</p></details></div>`;
  h += outletSection(app);
  h += calcSection(app);
  h += troubleSection(app, null);
  h += listSection(app, null);
  h += `<p class="note">Safety: turn the breaker off and test with a tester before touching wiring. Work inside the panel is for a licensed electrician.</p>`;
  return h;
}
const openCount = (p) => (p.lists || []).filter((x) => x.space === 'elec' && !x.done).length;

/* ---------- calculators ---------- */
function calcSection(app) {
  const c = app.ui.elecCalc || (app.ui.elecCalc = { amps: 16, feet: 50, awg: 12, volts: 120, bkr: 20, watts: 1500, wv: 120 });
  return `<div class="sec ecalc"><h3>Calculators</h3>
    <details open><summary><b>Voltage drop</b></summary>
      <div class="fgrid f4">
        <label class="field"><span>Amps</span><input type="number" inputmode="decimal" data-ec="amps" value="${c.amps}"></label>
        <label class="field"><span>One-way feet</span><input type="number" inputmode="decimal" data-ec="feet" value="${c.feet}"></label>
        <label class="field"><span>Copper wire</span><select data-ec="awg">${Object.keys(E.OHMS).map(Number).sort((a, b) => b - a).map((a) => `<option value="${a}" ${+c.awg === a ? 'selected' : ''}>${a} AWG</option>`).join('')}</select></label>
        <label class="field"><span>Volts</span><select data-ec="volts">${[120, 240].map((v) => `<option ${+c.volts === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      </div><p class="calc-out" data-out="vd">${vdText(c)}</p></details>
    <details><summary><b>Wire size for a breaker</b></summary>
      <div class="fgrid"><label class="field"><span>Breaker</span><select data-ec="bkr">${AMPS.map((a) => `<option value="${a}" ${+c.bkr === a ? 'selected' : ''}>${a} A</option>`).join('')}</select></label></div>
      <p class="calc-out" data-out="ws">${wsText(c)}</p></details>
    <details><summary><b>Watts and amps</b></summary>
      <div class="fgrid"><label class="field"><span>Watts</span><input type="number" inputmode="decimal" data-ec="watts" value="${c.watts}"></label>
      <label class="field"><span>Volts</span><select data-ec="wv">${[120, 240].map((v) => `<option ${+c.wv === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
      <p class="calc-out" data-out="wa">${waText(c)}</p></details></div>`;
}
function vdText(c) {
  const r = E.voltDrop({ amps: +c.amps, feet: +c.feet, awg: +c.awg, volts: +c.volts });
  if (!r) return 'Enter amps and length.';
  return `<b>${r.v.toFixed(2)} V</b> · ${r.pct.toFixed(1)}% · ${r.ok ? '<span class="good">within 3%</span>' : '<span class="bad">over 3%: use a larger wire or a shorter run</span>'}<br><small>2 × length × amps × ohms per 1,000 ft (${E.OHMS[c.awg]} for ${c.awg} AWG copper)</small>`;
}
function wsText(c) { const a = E.minAWG(+c.bkr); return `<b>${a} AWG copper</b> at least<br><small>Typical NM cable: 14 on 15 A, 12 on 20 A, 10 on 30 A. Long runs may need a size up for voltage drop.</small>`; }
function waText(c) { const a = (+c.watts || 0) / (+c.wv || 120); return `<b>${a.toFixed(1)} A</b> at ${c.wv} V · a ${a <= 12 ? '15' : a <= 16 ? '20' : a <= 24 ? '30' : 'larger'} A circuit carries it as a long-running load (80%)`; }

/* ---------- troubleshooting and the Electrical list ---------- */
function troubleSection(app, ref) {
  return `<div class="sec"><h3>Troubleshooting<span>checklists</span></h3>${E.TROUBLE.map((t) => `<details class="trouble"><summary>${esc(t.title)}</summary><ol>${t.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <div class="row-btns"><button class="btn small" data-e="trouble" data-v="${t.id}" ${ref ? `data-ref="${esc(ref)}"` : ''}>Add to the Electrical list</button></div></details>`).join('')}</div>`;
}
function listSection(app, ref) {
  const p = app.p;
  const lines = ref ? (p.lists || []).filter((x) => x.ref === ref) : kids(p, null, 'elec');
  const open = lines.filter((x) => !x.done);
  const show = [...open, ...lines.filter((x) => x.done)].slice(0, 5);
  let h = `<div class="sec"><h3><span>${ref ? 'Notes' : 'Electrical list'}</span><span>${lines.length ? `${lines.length - open.length} of ${lines.length} checked` : ''}</span></h3>`;
  for (const x of show) h += `<button class="note-line${x.done ? ' done' : ''}" data-a="note-go" data-id="${esc(x.id)}" data-space="elec"><i></i><span>${esc(x.text || 'Untitled line')}</span></button>`;
  if (!lines.length) h += `<p class="empty">${ref ? 'No notes yet.' : 'Plans, parts to buy, what you found when tracing a circuit.'}</p>`;
  h += `<div class="row-btns" style="margin-top:8px"><button class="btn small" data-a="note-add" data-space="elec" ${ref ? `data-ref="${esc(ref)}"` : ''}>+ Add a ${ref ? 'note' : 'line'}</button><button class="btn small" data-e="lists">Open the Electrical list</button></div></div>`;
  return h;
}

/* ---------- a circuit ---------- */
export function renderCircuit(app, ref, c) {
  const p = app.p;
  const L = E.circuitLoad(p, c);
  const cap = E.capacity(c);
  const run = E.runEstimate(p, c);
  const ds = E.devicesOn(p, c.id);
  let h = `<div class="insp-head"><div><div class="eyebrow">${dot(c.id)} Circuit ${esc(c.id)} · ${breaker(c)}</div>
    <h2><button data-a="rename" data-ref="${esc(ref)}" aria-label="Rename">${esc(c.name)}</button></h2></div>
    <div class="insp-actions"><button class="icon-btn" data-a="close" aria-label="Close details">${X}</button></div></div>`;
  h += `<div class="sec"><h3>Load<span>${kva(L.va)} of ${kva(cap)}</span></h3><p style="margin:2px 0 6px">${loadBar(L)}</p>
    <p class="note">${L.over ? '<b class="bad">More than the breaker carries.</b> ' : L.high ? '<b class="bad">Over 80%:</b> fine for short loads, too much for heat, a water heater or anything on for hours. ' : ''}Lights and fixed equipment at their rating, plus what you plan to plug in (set on each receptacle). ${L.outlets ? `${L.outlets} receptacle${L.outlets === 1 ? '' : 's'}${L.outlets > L.outletLimit ? ` (more than the ${L.outletLimit} that fit at 180 VA each, a common rule of thumb)` : ''}.` : ''}</p></div>`;
  h += `<div class="sec"><h3>Breaker</h3><div class="fgrid">
    <label class="field"><span>Amps</span><select data-e="ckt-amps">${AMPS.map((a) => `<option value="${a}" ${a === +c.amps ? 'selected' : ''}>${a} A</option>`).join('')}</select></label>
    <label class="field"><span>Volts</span><select data-e="ckt-volts">${[120, 240].map((v) => `<option value="${v}" ${v === +c.volts ? 'selected' : ''}>${v} V${v === 240 ? ' (2-pole)' : ''}</option>`).join('')}</select></label>
    <label class="field"><span>Panel slot</span><input type="text" data-e="ckt-slot" value="${esc(c.slot || '')}" placeholder="e.g. 7 or 7/9"></label></div>
    <div class="toggle"><span>GFCI protected</span><span class="switch"><input type="checkbox" data-e="ckt-gfci" ${c.gfci ? 'checked' : ''}><i></i></span></div>
    <div class="toggle"><span>AFCI protected</span><span class="switch"><input type="checkbox" data-e="ckt-afci" ${c.afci ? 'checked' : ''}><i></i></span></div>
    <div class="toggle"><span>Checked at the panel<small style="display:block;color:var(--muted);font-size:12px">Number, size and label match the breaker</small></span><span class="switch"><input type="checkbox" data-e="ckt-ok" ${c.confirmed ? 'checked' : ''}><i></i></span></div>
    ${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}</div>`;
  // run length and voltage drop
  if (run) {
    const awg = E.minAWG(c.amps || 15);
    const ampsAt = (va) => va / (c.volts || 120);
    const full = E.voltDrop({ amps: (c.amps || 15) * 0.8, feet: run.feet, awg, volts: c.volts || 120 });
    const planned = L.va ? E.voltDrop({ amps: ampsAt(L.va), feet: run.feet, awg, volts: c.volts || 120 }) : null;
    h += `<div class="sec"><h3>Cable run<span>estimate</span></h3><div class="fgrid">
      <div class="valbtn" style="cursor:default"><small>Panel to the last device</small>≈ ${Math.round(run.feet)} ft</div>
      <div class="valbtn" style="cursor:default"><small>Wire for ${c.amps || 15} A</small>${awg} AWG</div>
      ${full ? `<div class="valbtn" style="cursor:default"><small>Drop at 80% load</small>${full.pct.toFixed(1)}%</div>` : ''}
      ${planned ? `<div class="valbtn" style="cursor:default"><small>Drop at planned load</small>${planned.pct.toFixed(1)}%</div>` : ''}</div>
      <p class="note">Along the floor plan in right angles from the panel, device to device, plus drops in the walls. Drawn on the plan as a dashed line. The drops are a worst case, with the whole load at the far end; real circuits branch, so most devices see less. Real cable routes differ; measure before buying wire.${full && !full.ok ? ' <b class="bad">Over 3% at 80% load: worth checking if you add big loads at the far end.</b>' : ''}</p></div>`;
  }
  h += panelSection(app, ref);
  // devices by room
  const byRoom = new Map();
  for (const o of ds) { const k = o.room || ''; if (!byRoom.has(k)) byRoom.set(k, []); byRoom.get(k).push(o); }
  h += `<div class="sec"><h3>On this circuit<span>${ds.length}</span></h3>`;
  for (const [rid, list] of byRoom) {
    const rn = rid ? (p.rooms.find((r) => r.id === rid) || {}).name || rid : 'Outside';
    h += `<p class="eyebrow" style="margin:10px 0 2px">${esc(rn)}</p>` + list.map((o) => devRow(app, o)).join('');
  }
  if (!ds.length) h += '<p class="empty">Nothing on it yet.</p>';
  const picking = app.ui.ckPick === String(c.id);
  h += `<div class="row-btns" style="margin-top:8px"><button class="btn small${picking ? ' accent' : ''}" data-e="ck-pick">${picking ? 'Done adding and removing' : 'Add or remove items on the plan'}</button></div>
    ${picking ? `<p class="note">Tap receptacles, switches and lights on the plan: one on another circuit moves onto circuit ${esc(c.id)}; one already on it comes off.</p>` : ''}</div>`;
  h += listSection(app, ref);
  h += troubleSection(app, ref);
  h += `<div class="row-btns" style="margin-top:10px"><button class="btn danger" data-e="ckt-del">Delete circuit</button></div>`;
  return h;
}
function devRow(app, o) {
  const sub = [o.z != null && (o.mount || (E.DEV[o.dev] || {}).mount) === 'wall' ? `at ${fmtFtIn(o.z)}` : '', E.deviceVA(o) ? kva(E.deviceVA(o)) : '', o.verified ? 'checked' : ''].filter(Boolean).join(' · ');
  return `<button class="list-item" data-e="sel" data-ref="ob:${esc(o.id)}">${dot(o.circuit)}<span>${esc(o.name)}<small>${esc(sub)}</small></span>${CHEV}</button>`;
}

/* ---------- a device ---------- */
export function renderDevice(app, ref, o) {
  const p = app.p, t = E.DEV[o.dev];
  const c = o.circuit ? E.circuitById(p, o.circuit) : null;
  const room = o.room ? p.rooms.find((r) => r.id === o.room) : null;
  const mount = o.mount || t.mount;
  let h = `<div class="insp-head"><div><div class="eyebrow">${dot(o.circuit)} ${esc(t.name)}${o.circuit ? ' · circuit ' + esc(o.circuit) : ''} · ${esc(room ? room.name : mount === 'ext' ? 'Outside' : 'house')}</div>
    <h2><button data-a="rename" data-ref="${esc(ref)}" aria-label="Rename">${esc(o.name)}</button></h2></div>
    <div class="insp-actions"><button class="icon-btn" data-a="close" aria-label="Close details">${X}</button></div></div>`;
  h += `<div class="chips" style="margin:2px 0 6px"><button class="chip" data-e="verify" aria-pressed="${!!o.verified}">${o.verified ? 'Checked on site' : 'From the drawing: tap when checked'}</button>
    <button class="chip" data-e="pin" aria-pressed="${!!o.pinned}">${o.pinned ? 'Pinned in place' : 'Not pinned: drag to move'}</button></div>`;
  const powered = E.usesPower(o);
  h += `<div class="sec"><h3>Details</h3><div class="fgrid">
    <label class="field"><span>Type</span><select data-e="dev-type">${E.DEV_ORDER.map((d) => `<option value="${d}" ${d === o.dev ? 'selected' : ''}>${esc(E.DEV[d].name)}</option>`).join('')}</select></label>
    ${powered ? `<label class="field"><span>Circuit</span><select data-e="dev-ckt"><option value="">Not known</option>${E.sortedCircuits(p).map((cc) => `<option value="${esc(cc.id)}" ${String(cc.id) === String(o.circuit) ? 'selected' : ''}>${esc(cc.id)} · ${esc(cc.name.length > 28 ? cc.name.slice(0, 27) + '…' : cc.name)}</option>`).join('')}<option value="+">New circuit…</option></select></label>` : ''}
    <button class="valbtn" data-dim="${esc(ref)}|z"><small>${mount === 'ceiling' ? 'Bottom above floor' : mount === 'floor' ? 'Above floor' : 'Bottom of plate above floor'}</small>${fmtFtIn(o.z || 0)}</button>
    ${powered ? `<label class="field"><span>${E.isOutlet(o.dev) ? 'Planned plug-in load (W)' : 'Rated load (W)'}</span><input type="number" inputmode="decimal" data-e="dev-va" value="${o.va != null ? o.va : t.va || 0}"></label>` : ''}
    ${E.isSwitch(o.dev) ? `<label class="field"><span>Switches in the box</span><select data-e="dev-gang">${[1, 2, 3, 4].map((n) => `<option ${n === (o.gang || 1) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
    </div></div>`;
  if (c) {
    const L = E.circuitLoad(p, c);
    h += `<button class="list-item ckt" data-e="sel" data-ref="ci:${esc(c.id)}"><span class="cnum" style="--c:${E.circuitColor(c.id)}">${esc(c.id)}</span><span>${esc(c.name)}<small>${breaker(c)} · ${L.devices} devices · tap to trace</small>${loadBar(L)}</span>${CHEV}</button>`;
  }
  if (o.dev === 'panel') h += panelFull(app, new Map());
  // a switch: the lights it runs
  if (E.isSwitch(o.dev)) {
    const ctl = new Set(o.controls || []);
    const cand = p.objects.filter((x) => E.isDevice(x) && E.isLight(x.dev) && (ctl.has(x.id) || x.room === o.room || x.dev === 'extlight' && Math.hypot(x.x - o.x, x.y - o.y) < 240));
    h += `<div class="sec"><h3>Runs<span>${ctl.size}</span></h3>${cand.length ? cand.map((x) => `<label class="toggle"><span>${dot(x.circuit)} ${esc(x.name)}<small style="display:block;color:var(--muted);font-size:12px">${esc(x.room ? (p.rooms.find((r) => r.id === x.room) || {}).name || '' : 'Outside')}</small></span><span class="switch"><input type="checkbox" data-e="ctl" data-id="${esc(x.id)}" ${ctl.has(x.id) ? 'checked' : ''}><i></i></span></label>`).join('') : '<p class="empty">No lights in this room.</p>'}
      <p class="note">First guess from the room and circuit. Shown as dashed lines in the Electric view.</p></div>`;
  }
  // a light: what switches it
  if (E.isLight(o.dev)) {
    const by = p.objects.filter((x) => E.isSwitch(x.dev) && (x.controls || []).includes(o.id));
    if (by.length) h += `<div class="sec"><h3>Switched by</h3>${by.map((x) => devRow(app, x)).join('')}</div>`;
  }
  if (o.dev !== 'panel') h += panelSection(app, ref);
  h += `<div class="sec"><h3>Notes</h3><label class="field"><textarea rows="2" data-e="dev-note" placeholder="Brand, model, wattage, what you found">${esc(o.note || '')}</textarea></label></div>`;
  h += listSection(app, ref);
  h += `<div class="row-btns" style="margin-top:10px">${app.view === 'elec' ? '<button class="btn" data-e="view" data-v="3d">See in 3D</button><button class="btn" data-e="view" data-v="plan">On the plan</button>' : '<button class="btn" data-e="view" data-v="elec">Electric view</button>'}<button class="btn" data-a="dup">Duplicate</button><button class="btn danger" data-a="del">Delete</button></div>`;
  return h;
}

/* ---------- add a device ---------- */
export function openAddDevice(app) {
  const types = E.DEV_ORDER;
  const w = sheet('Add a device', 'It lands in the middle of the view, on the nearest wall for wall devices. Drag it into place; it pins itself when you are done.',
    `<div class="devgrid">${types.map((d) => `<button class="devpick" data-d="${d}"><b>${esc(E.DEV[d].name)}</b><small>${E.DEV[d].mount === 'ceiling' ? 'Ceiling' : E.DEV[d].mount === 'floor' ? 'Floor' : E.DEV[d].mount === 'ext' ? 'Outside wall' : 'Wall'}</small></button>`).join('')}</div>`, 'Add a device');
  w.addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]');
    if (!b) return;
    w.remove();
    addDevice(app, b.dataset.d);
  });
}
export function addDevice(app, dev) {
  const p = app.p, sc = app.scene;
  const v = app.planView.pz.visible();
  let x = (v[0] + v[2]) / 2, y = (v[1] + v[3]) / 2;
  const focus = app.sel && app.sel.startsWith('ci:') ? app.sel.slice(3) : '';
  const o = E.deviceInit(dev, { id: m.newId('o'), circuit: E.usesPower({ kind: 'object', dev }) ? focus : '', pinned: false, fresh: true, verified: false });
  if (o.mount === 'wall' && dev === 'recept') o.z = E.outletHeight(p);
  const sn = E.snapDevice(sc, o, x, y);
  if (sn) { x = sn.x; y = sn.y; o.rot = sn.rot; o.room = sn.room; }
  o.x = Math.round(x * 16) / 16; o.y = Math.round(y * 16) / 16;
  if (!o.room) { const r = m.roomOfPoint(p, [o.x, o.y]); o.room = r ? r.id : null; }
  if (o.mount === 'ceiling') { const r = p.rooms.find((rr) => rr.id === o.room); const hh = r ? m.val(r.dims.h) : 96; o.z = Math.round((hh - o.h) * 4) / 4; }
  app.commit('Add ' + o.name.toLowerCase(), (pp) => { pp.objects.push(o); });
  app.select('ob:' + o.id);
  app.toast(`Added a ${o.name.toLowerCase()}. Drag it into place.`);
}

/* ---------- events ---------- */
export function bindElec(app, el) {
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-e]');
    if (!t || t.tagName === 'SELECT' || t.tagName === 'INPUT') return;
    const a = t.dataset.e, ref = t.dataset.ref || app.sel;
    const p = app.p;
    if (a === 'sel') { app.select(ref, { fit: false }); }
    else if (a === 'lists') app.openLists({ space: 'elec' });
    else if (a === 'add-dev') openAddDevice(app);
    else if (a === 'ep') {
      const cid = t.dataset.c, slot = +t.dataset.s;
      if (!app.ui.epMove) { if (cid) app.select('ci:' + cid, { fit: false }); return; }
      const pick = app.ui.epPick;
      if (!pick || pick === cid) { app.ui.epPick = pick === cid ? null : cid || null; app.render(); return; }
      // try it on a copy first so a move that does not fit leaves no undo step
      const trial = { circuits: JSON.parse(JSON.stringify(p.circuits)), settings: p.settings };
      if (!E.moveBreaker(trial, pick, slot)) { app.toast(`Breaker ${pick} does not fit there`); return; }
      app.ui.epPick = null;
      app.commit(`Move breaker ${pick}`, (pp) => { E.moveBreaker(pp, pick, slot); });
    } else if (a === 'ep-move') { app.ui.epMove = !app.ui.epMove; app.ui.epPick = null; app.render(); }
    else if (a === 'ep-reset') app.commit('Breakers by circuit number', (pp) => { for (const c of pp.circuits) c.slot = ''; });
    else if (a === 'panel-open') {
      const pn = p.objects.find((o) => o.dev === 'panel');
      if (pn) app.select('ob:' + pn.id, { fit: false }); else { app.sel = null; app.setView('elec'); }
    } else if (a === 'ck-pick') { const id = ref && ref.startsWith('ci:') ? ref.slice(3) : null; app.ui.ckPick = app.ui.ckPick === id ? null : id; app.render(); }
    else if (a === 'oz-all') app.commit('Receptacle height', (pp) => setOutletZ(pp, E.outletHeight(pp)));
    else if (a === 'add-ckt') {
      const ids = (p.circuits || []).map((c) => parseInt(c.id, 10)).filter((n) => isFinite(n));
      const id = String((ids.length ? Math.max(...ids) : 0) + 1);
      app.commit('Add circuit', (pp) => { pp.circuits.push({ id, kind: 'circuit', name: 'New circuit', amps: 20, volts: 120, poles: 1, gfci: false, afci: false, slot: '', note: '', confirmed: false }); });
      app.select('ci:' + id);
    } else if (a === 'view') {
      // leaving the Electric view to look at a device: make sure the Electrical layer shows it
      if (t.dataset.v !== 'elec' && !p.settings.showDevices) app.commit('Show electrical', (pp) => { pp.settings.showDevices = true; }, { quiet: true });
      app.setView(t.dataset.v);
    }
    else if (a === 'verify') app.commit(t.getAttribute('aria-pressed') === 'true' ? 'Not checked' : 'Checked on site', (pp) => { const o = m.getItem(pp, ref); o.verified = !o.verified; o.verifiedAt = o.verified ? new Date().toISOString() : null; });
    else if (a === 'pin') app.commit(t.getAttribute('aria-pressed') === 'true' ? 'Unpin' : 'Pin in place', (pp) => { const o = m.getItem(pp, ref); o.pinned = !o.pinned; delete o.fresh; });
    else if (a === 'trouble') {
      const tr = E.TROUBLE.find((x) => x.id === t.dataset.v);
      const it = t.dataset.ref ? m.getItem(p, t.dataset.ref) : null;
      let top;
      app.commit('Add checklist', (pp) => {
        top = insertItem(pp, { text: tr.title + (it ? ` (${it.kind === 'circuit' ? 'circuit ' + it.id : it.name})` : ''), tag: 'todo', ref: t.dataset.ref || null }, { space: 'elec' });
        let after = null;
        for (const s of tr.steps) after = insertItem(pp, { text: s }, { parent: top.id, after }).id;
      }, { quiet: true });
      app.render();
      app.toast('Added to the Electrical list', 'Open', () => app.openLists({ space: 'elec', focusId: top && top.id }));
    } else if (a === 'ckt-del') {
      const c = m.getItem(p, ref);
      const n = E.devicesOn(p, c.id).length;
      if (await confirmModal(`Delete circuit ${c.id}?`, n ? `${n} device${n > 1 ? 's' : ''} on it will have no circuit. Undo can bring it back.` : 'Undo can bring it back.', 'Delete', true)) {
        app.commit('Delete circuit', (pp) => { pp.circuits = pp.circuits.filter((x) => String(x.id) !== String(c.id)); for (const o of pp.objects) if (E.isDevice(o) && String(o.circuit) === String(c.id)) o.circuit = ''; });
        app.select(null);
      }
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target, a = t.dataset.e;
    if (!a) return;
    const ref = app.sel;
    if (a === 'svc') { app.commit('Service size', (pp) => { pp.settings.serviceAmps = +t.value; }); return; }
    if (a === 'oz') {
      const v = parseFloat(t.value);
      if (!(v >= 0 && v < 24)) { app.toast('Enter a height from 0 to 23 in'); app.render(); return; }
      app.commit('Receptacle height', (pp) => setOutletZ(pp, Math.round(v * 16) / 16));
      return;
    }
    if (a === 'ep-opt') { app.commit('Panel option', (pp) => { pp.settings.panel = Object.assign({}, pp.settings.panel, { [t.dataset.k]: t.checked }); }); return; }
    if (a === 'ep-spaces') { app.commit('Panel spaces', (pp) => { pp.settings.panel = Object.assign({}, pp.settings.panel, { spaces: +t.value }); }); return; }
    if (t.dataset.ec) return;
    const it = m.getItem(app.p, ref);
    if (!it) return;
    const set = (label, fn) => app.commit(label, (pp) => fn(m.getItem(pp, ref), pp));
    if (a === 'ckt-amps') set('Breaker size', (c) => { c.amps = +t.value; });
    else if (a === 'ckt-volts') set('Circuit volts', (c) => { c.volts = +t.value; c.poles = +t.value === 240 ? 2 : 1; });
    else if (a === 'ckt-slot') set('Panel slot', (c) => { c.slot = t.value.trim(); });
    else if (a === 'ckt-gfci') set('GFCI', (c) => { c.gfci = t.checked; });
    else if (a === 'ckt-afci') set('AFCI', (c) => { c.afci = t.checked; });
    else if (a === 'ckt-ok') set(t.checked ? 'Checked at the panel' : 'Not checked', (c) => { c.confirmed = t.checked; });
    else if (a === 'dev-ckt') {
      if (t.value === '+') { const ids = app.p.circuits.map((c) => parseInt(c.id, 10)).filter(isFinite); const id = String((ids.length ? Math.max(...ids) : 0) + 1); set('New circuit', (o, pp) => { pp.circuits.push({ id, kind: 'circuit', name: 'New circuit', amps: 20, volts: 120, poles: 1, gfci: false, afci: false, slot: '', note: '', confirmed: false }); o.circuit = id; }); }
      else set('Circuit', (o) => { o.circuit = t.value; });
    } else if (a === 'dev-va') { const v = parseFloat(t.value); set('Load', (o) => { o.va = isFinite(v) && v >= 0 ? v : 0; }); }
    else if (a === 'dev-gang') set('Switches in the box', (o) => { o.gang = +t.value; o.w = Math.round((2.75 + (o.gang - 1) * 1.81) * 4) / 4; o.name = o.gang > 1 && /^Switch/.test(o.name) ? `Switches (${o.gang})` : o.gang === 1 && /^Switches/.test(o.name) ? E.DEV[o.dev].name : o.name; });
    else if (a === 'dev-note') set('Note', (o) => { o.note = t.value; });
    else if (a === 'ctl') set(t.checked ? 'Switch runs it' : 'Switch does not run it', (o) => { const s = new Set(o.controls || []); if (t.checked) s.add(t.dataset.id); else s.delete(t.dataset.id); o.controls = [...s]; });
    else if (a === 'dev-type') set('Device type', (o, pp) => {
      const old = E.DEV[o.dev], nt = E.DEV[t.value];
      if (o.name === old.name || /^Switches \(/.test(o.name)) o.name = nt.name;
      Object.assign(o, { dev: t.value, cat: nt.cat, w: nt.w, d: nt.d, h: nt.h, mount: nt.mount });
      if (nt.mount === 'wall' || nt.mount === 'ext') { o.z = nt.z || 0; const sn = E.snapDevice(m.derive(pp), o, o.x, o.y); if (sn) Object.assign(o, { x: sn.x, y: sn.y, rot: sn.rot, room: sn.room || o.room }); }
      else if (nt.mount === 'floor') o.z = 0;
      else { const r = pp.rooms.find((rr) => rr.id === o.room); o.z = (r ? m.val(r.dims.h) : 96) - nt.h; }
      if (!E.usesPower(o)) o.circuit = '';
      if (!E.isSwitch(o.dev)) delete o.controls;
    });
  });
  // calculators update in place as you type
  el.addEventListener('input', (e) => {
    const t = e.target, k = t.dataset.ec;
    if (!k) return;
    const c = app.ui.elecCalc;
    c[k] = t.value;
    const box = el.querySelector('.ecalc');
    if (!box) return;
    box.querySelector('[data-out="vd"]').innerHTML = vdText(c);
    box.querySelector('[data-out="ws"]').innerHTML = wsText(c);
    box.querySelector('[data-out="wa"]').innerHTML = waText(c);
  });
}
