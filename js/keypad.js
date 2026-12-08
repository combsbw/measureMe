// On-screen measuring keypad. No units needed: "75 5/8" and "6 3 5/8" mean the same length.
import { parseLength, fmtFtIn, fmtIn, fmtSigned, toEntry } from './measure.js';

const FR = ['1/16', '1/8', '3/16', '1/4', '5/16', '3/8', '7/16', '1/2', '9/16', '5/8', '11/16', '3/4', '13/16', '7/8', '15/16'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// One keypad at a time. On a phone it can shrink to a slim bar so the highlighted line on the
// drawing shows (o.onPeek(true, barHeight)); on a wide screen it docks at the side (o.onPeek('dock')).
let current = null;
export function closeKeypad() { if (current) current.close(); }
const ICO = {
  min: '<svg class="ic" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  max: '<svg class="ic" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
};
export function openKeypad(o) {
  closeKeypad();
  const root = document.getElementById('modals');
  const wrap = document.createElement('div');
  wrap.className = 'modal kp';
  const dock = window.innerWidth >= 900;
  if (dock) wrap.classList.add('kp-dock');
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', o.title);
  let entry = '', picked = null;
  // o.modes: how it was measured, e.g. wall to wall or between baseboards; add is inches added to
  // what is typed to get the stored value
  let mode = o.modes ? (o.modes.find((x) => x.id === o.mode) || o.modes[0]) : null;
  const addOf = () => (mode ? mode.add || 0 : 0);
  const keys = ['7', '8', '9', '⌫', '4', '5', '6', 'space', '1', '2', '3', '/', '0', '.', 'C', '= plan'];
  wrap.innerHTML = `
  <div class="modal-card" style="max-width:480px">
    <div class="modal-head">
      <div><div class="eyebrow">${esc(o.eyebrow || 'Measure')}</div><h2>${esc(o.title)}</h2>${o.hint ? `<p>${esc(o.hint)}</p>` : ''}</div>
      <div class="kp-headbtns"><button class="icon-btn" data-k="min" aria-label="Shrink the keypad to see the drawing" title="See the drawing">${ICO.min}</button>
      <button class="icon-btn" data-k="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    </div>
    ${o.locator || ''}
    ${o.modes ? `<div class="kp-mode" role="radiogroup" aria-label="How you measured">${o.modes.map((x) => `<button role="radio" data-md="${x.id}" aria-checked="${x === mode}"><b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</button>`).join('')}</div>` : ''}
    <div class="kp-display" aria-live="polite"><div class="kp-entry"></div><div class="kp-preview"></div></div>
    <div class="kp-meta"><span class="kp-plan"></span><span>${o.current != null ? `Measured <b>${fmtFtIn(o.current)}</b>` : 'Not measured yet'}</span></div>
    ${o.suggest && o.suggest.length ? `<div class="kp-same" role="group" aria-label="Same as a matching item"><span>Same as</span>${o.suggest.map((g, i) => `<button data-sv="${i}" title="Measured on ${esc(g.label)}">${esc(g.label)} <b>${fmtFtIn(g.v)}</b></button>`).join('')}</div>` : ''}
    <div class="kp-fr" role="group" aria-label="Fractions">${FR.map((f) => `<button data-fr="${f}" class="${['1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8'].includes(f) ? 'e' : ''}">${f}</button>`).join('')}</div>
    <div class="kp-keys">${keys.map((k) => `<button data-k="${k}" class="${k.length > 1 && k !== '⌫' ? 'fn' : ''}" aria-label="${k === '⌫' ? 'Delete' : k === 'C' ? 'Clear entry' : k}">${k === 'space' ? 'space' : k}</button>`).join('')}</div>
    <div class="kp-actions">
      ${o.current != null && o.onClear ? '<button class="btn danger" data-k="unmeasure">Clear</button>' : '<button class="btn" data-k="close">Cancel</button>'}
      <button class="btn primary" data-k="save">Save</button>
      <button class="btn accent" data-k="next" ${o.canNext ? '' : 'disabled'}>Save + next</button>
    </div>
    ${o.footer ? `<p class="note">${esc(o.footer)}</p>` : ''}
    <div class="kp-minbar">
      <button class="kp-mintitle" data-k="max" aria-label="Open the keypad">${ICO.max}<span><small>${esc(o.eyebrow || 'Measure')}</small>${esc(o.title)}</span></button>
      <b class="kp-minval"></b>
      <button class="btn primary" data-k="save">Save</button>
    </div>
  </div>`;
  root.appendChild(wrap);
  const $e = wrap.querySelector('.kp-entry'), $p = wrap.querySelector('.kp-preview'), $mv = wrap.querySelector('.kp-minval');
  const card = wrap.querySelector('.modal-card');
  let mini = false;
  function setMini(on) {
    mini = on;
    wrap.classList.toggle('kp-min', on);
    if (!o.onPeek) return;
    if (on) requestAnimationFrame(() => o.onPeek(true, Math.max(0, window.innerHeight - card.getBoundingClientRect().top)));
    else o.onPeek(dock ? 'dock' : false, 0);
  }

  const $pl = wrap.querySelector('.kp-plan');
  // the plan as it would read the way you are measuring
  const planHere = () => (o.plan != null ? o.plan - addOf() : null);
  function show() {
    const pr = entry.trim() ? parseLength(entry) : null;
    $pl.innerHTML = `${esc(o.planLabel || 'Plan')} <b>${planHere() != null ? fmtFtIn(planHere()) : '—'}</b>${addOf() ? ` <small>${esc(mode.planNote || '')}</small>` : ''}`;
    $mv.textContent = pr && pr.ok ? fmtFtIn(pr.inches) : o.plan != null ? `${o.planLabel || 'Plan'} ${fmtFtIn(planHere())}` : '';
    $mv.classList.toggle('dim', !(pr && pr.ok));
    $e.innerHTML = esc(entry || '') + '<span class="caret"></span>';
    if (!entry.trim()) { $p.className = 'kp-preview'; $p.textContent = 'Type 75 5/8 or 6 3 5/8'; return; }
    const r = parseLength(entry);
    if (!r.ok) { $p.className = 'kp-preview err'; $p.textContent = r.error; return; }
    const diff = o.plan != null ? ` · ${fmtSigned(r.inches - planHere())} vs plan` : '';
    // far from the plan: probably the wrong line or a typo
    const far = o.plan != null && o.warnBeyond != null && Math.abs(r.inches - planHere()) > o.warnBeyond;
    if (far && !r.warn) r.warn = `that is ${fmtFtIn(Math.abs(r.inches - planHere()))} off the plan, so check the line and the number`;
    $p.className = 'kp-preview' + (r.warn ? ' warn' : '');
    $p.innerHTML = `<b>${fmtFtIn(r.inches)}</b> = ${fmtIn(r.inches)}${diff}${addOf() ? ` · saved as <b>${fmtFtIn(r.inches + addOf())}</b> ${esc(mode.savedAs || '')}` : ''}${r.warn ? ` · ${esc(r.warn)}` : ''}`;
  }
  function setFraction(f) {
    const t = entry.trim().replace(/\s*\d+\/\d*$/, '');
    entry = (t ? t + ' ' : '') + f;
    show();
  }
  function press(k) {
    if (k === '⌫') entry = entry.slice(0, -1);
    else if (k === 'C') entry = '';
    else if (k === 'space') { if (entry && !entry.endsWith(' ')) entry += ' '; }
    else if (k === '/') { if (/\d$/.test(entry)) entry += '/'; }
    else if (k === '= plan') { if (o.plan != null) entry = toEntry(planHere()); }
    else if (k === '.') { if (!/\.\d*$/.test(entry)) entry += '.'; }
    else if (/^\d$/.test(k)) entry += k;
    show();
  }
  function close() { if (current === api) current = null; document.removeEventListener('keydown', onKey, true); wrap.remove(); o.onClose && o.onClose(); }
  function save(next) {
    const r = parseLength(entry);
    if (!entry.trim()) { $p.className = 'kp-preview err'; $p.textContent = 'Type the measurement first'; return; }
    if (!r.ok) { $p.className = 'kp-preview err'; $p.textContent = r.error; return; }
    if (current === api) current = null;
    document.removeEventListener('keydown', onKey, true);
    wrap.remove();
    o.onSave(r.inches + addOf(), { next, from: picked && Math.abs(picked.v - r.inches) < 0.01 ? picked.label : null, mode: mode ? mode.id : null, typed: r.inches });
  }
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) { if (!mini && !dock) close(); return; }
    const b = e.target.closest('button, [data-k]');
    if (!b) return;
    if (b.dataset.k === 'min') { setMini(!mini); return; }
    if (b.dataset.k === 'max') { setMini(false); return; }
    if (b.dataset.fr) { setFraction(b.dataset.fr); return; }
    if (b.dataset.md) { mode = o.modes.find((x) => x.id === b.dataset.md) || mode; wrap.querySelectorAll('[data-md]').forEach((x) => x.setAttribute('aria-checked', String(x === b))); o.onMode && o.onMode(mode.id); show(); return; }
    if (b.dataset.sv) { const g = o.suggest[+b.dataset.sv]; entry = toEntry(g.v); picked = g; show(); wrap.querySelectorAll('[data-sv]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); return; }
    const k = b.dataset.k;
    if (k === 'close') close();
    else if (k === 'save') save(false);
    else if (k === 'next') save(true);
    else if (k === 'unmeasure') { if (current === api) current = null; document.removeEventListener('keydown', onKey, true); wrap.remove(); o.onClear(); }
    else press(k);
  });
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Enter') { e.preventDefault(); save(!!o.canNext); return; }
    if (e.key === 'Backspace') { e.preventDefault(); press('⌫'); return; }
    if (/^[0-9]$/.test(e.key)) { press(e.key); e.preventDefault(); return; }
    if (e.key === ' ' || e.key === '-') { press('space'); e.preventDefault(); return; }
    if (e.key === '/' || e.key === '.') { press(e.key); e.preventDefault(); return; }
    if (e.key === "'" || e.key === '"') { entry += e.key; show(); e.preventDefault(); }
  }
  document.addEventListener('keydown', onKey, true);
  show();
  setTimeout(() => wrap.querySelector('[data-k="save"]').focus({ preventScroll: true }), 30);
  // docked at the side: make sure the highlighted line is in view beside it
  if (dock && o.onPeek) requestAnimationFrame(() => o.onPeek('dock', 0));
  const api = { close };
  current = api;
  return api;
}
