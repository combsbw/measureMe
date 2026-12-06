// On-screen measuring keypad. No units needed: "75 5/8" and "6 3 5/8" mean the same length.
import { parseLength, fmtFtIn, fmtIn, fmtSigned, toEntry } from './measure.js';

const FR = ['1/16', '1/8', '3/16', '1/4', '5/16', '3/8', '7/16', '1/2', '9/16', '5/8', '11/16', '3/4', '13/16', '7/8', '15/16'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function openKeypad(o) {
  const root = document.getElementById('modals');
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', o.title);
  let entry = '', picked = null;
  const keys = ['7', '8', '9', '⌫', '4', '5', '6', 'space', '1', '2', '3', '/', '0', '.', 'C', '= plan'];
  wrap.innerHTML = `
  <div class="modal-card" style="max-width:480px">
    <div class="modal-head">
      <div><div class="eyebrow">${esc(o.eyebrow || 'Measure')}</div><h2>${esc(o.title)}</h2>${o.hint ? `<p>${esc(o.hint)}</p>` : ''}</div>
      <button class="icon-btn" data-k="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>
    ${o.locator || ''}
    <div class="kp-display" aria-live="polite"><div class="kp-entry"></div><div class="kp-preview"></div></div>
    <div class="kp-meta"><span>Plan <b>${o.plan != null ? fmtFtIn(o.plan) : '—'}</b></span><span>${o.current != null ? `Measured <b>${fmtFtIn(o.current)}</b>` : 'Not measured yet'}</span></div>
    ${o.suggest && o.suggest.length ? `<div class="kp-same" role="group" aria-label="Same as a matching item"><span>Same as</span>${o.suggest.map((g, i) => `<button data-sv="${i}" title="Measured on ${esc(g.label)}">${esc(g.label)} <b>${fmtFtIn(g.v)}</b></button>`).join('')}</div>` : ''}
    <div class="kp-fr" role="group" aria-label="Fractions">${FR.map((f) => `<button data-fr="${f}" class="${['1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8'].includes(f) ? 'e' : ''}">${f}</button>`).join('')}</div>
    <div class="kp-keys">${keys.map((k) => `<button data-k="${k}" class="${k.length > 1 && k !== '⌫' ? 'fn' : ''}" aria-label="${k === '⌫' ? 'Delete' : k === 'C' ? 'Clear entry' : k}">${k === 'space' ? 'space' : k}</button>`).join('')}</div>
    <div class="kp-actions">
      ${o.current != null && o.onClear ? '<button class="btn danger" data-k="unmeasure">Clear</button>' : '<button class="btn" data-k="close">Cancel</button>'}
      <button class="btn primary" data-k="save">Save</button>
      <button class="btn accent" data-k="next" ${o.canNext ? '' : 'disabled'}>Save + next</button>
    </div>
    ${o.footer ? `<p class="note">${esc(o.footer)}</p>` : ''}
  </div>`;
  root.appendChild(wrap);
  const $e = wrap.querySelector('.kp-entry'), $p = wrap.querySelector('.kp-preview');

  function show() {
    $e.innerHTML = esc(entry || '') + '<span class="caret"></span>';
    if (!entry.trim()) { $p.className = 'kp-preview'; $p.textContent = 'Type 75 5/8 or 6 3 5/8'; return; }
    const r = parseLength(entry);
    if (!r.ok) { $p.className = 'kp-preview err'; $p.textContent = r.error; return; }
    const diff = o.plan != null ? ` · ${fmtSigned(r.inches - o.plan)} vs plan` : '';
    $p.className = 'kp-preview' + (r.warn ? ' warn' : '');
    $p.innerHTML = `<b>${fmtFtIn(r.inches)}</b> = ${fmtIn(r.inches)}${diff}${r.warn ? ` · ${esc(r.warn)}` : ''}`;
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
    else if (k === '= plan') { if (o.plan != null) entry = toEntry(o.plan); }
    else if (k === '.') { if (!/\.\d*$/.test(entry)) entry += '.'; }
    else if (/^\d$/.test(k)) entry += k;
    show();
  }
  function close() { document.removeEventListener('keydown', onKey, true); wrap.remove(); o.onClose && o.onClose(); }
  function save(next) {
    const r = parseLength(entry);
    if (!entry.trim()) { $p.className = 'kp-preview err'; $p.textContent = 'Type the measurement first'; return; }
    if (!r.ok) { $p.className = 'kp-preview err'; $p.textContent = r.error; return; }
    document.removeEventListener('keydown', onKey, true);
    wrap.remove();
    o.onSave(r.inches, { next, from: picked && Math.abs(picked.v - r.inches) < 0.01 ? picked.label : null });
  }
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) { close(); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.fr) { setFraction(b.dataset.fr); return; }
    if (b.dataset.sv) { const g = o.suggest[+b.dataset.sv]; entry = toEntry(g.v); picked = g; show(); wrap.querySelectorAll('[data-sv]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); return; }
    const k = b.dataset.k;
    if (k === 'close') close();
    else if (k === 'save') save(false);
    else if (k === 'next') save(true);
    else if (k === 'unmeasure') { document.removeEventListener('keydown', onKey, true); wrap.remove(); o.onClear(); }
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
  return { close };
}
