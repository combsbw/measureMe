// Advanced color picker: project finish library, HSV square, hex and RGB entry,
// sampling from a photo of a paint chip or surface, and the eyedropper where supported.
import { finishUsage } from './model.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const BASIC = ['#FFFFFF', '#F4F1EA', '#EAE6DD', '#DCD6CA', '#C9C2B5', '#A8A196', '#7E786E', '#55524C', '#2F3136', '#141414',
  '#E9E4D8', '#D8CBB3', '#B89B74', '#8B6E54', '#6A4E3A', '#3E2C21', '#CFD8D2', '#9FB3A6', '#5F7D6A', '#2E4A3A',
  '#D5DEE6', '#9BB3C7', '#55799A', '#2B4660', '#E8C9C0', '#C98F7E', '#9A4F3C', '#F2D48A', '#D9A53B', '#B9BCBF'];
const TYPES = ['paint', 'stain', 'flooring', 'cabinet', 'counter', 'tile', 'appliance', 'fixture', 'material', 'roofing', 'glass', 'fabric'];

export const hexOk = (h) => /^#[0-9a-fA-F]{6}$/.test(h);
export function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function rgb2hex(r, g, b) { return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase(); }
export function hsv2rgb(h, s, v) { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(Math.min(k, 4 - k, 1), 0); }; return [f(5) * 255, f(3) * 255, f(1) * 255]; }
export function rgb2hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return [h, mx ? d / mx : 0, mx];
}
function recent() { try { return JSON.parse(localStorage.getItem('mm-recent') || '[]'); } catch (e) { return []; } }
function pushRecent(h) { try { const r = [h, ...recent().filter((x) => x !== h)].slice(0, 12); localStorage.setItem('mm-recent', JSON.stringify(r)); } catch (e) { /* ignore */ } }

function modal(html, label) {
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', label);
  wrap.innerHTML = `<div class="modal-card">${html}</div>`;
  document.getElementById('modals').appendChild(wrap);
  return wrap;
}

// The HSV + fields + swatches panel. Calls onChange(hex) as the color moves.
class Panel {
  constructor(el, hex, onChange) {
    this.el = el; this.onChange = onChange;
    el.innerHTML = `
      <div class="cp-sv"><canvas></canvas><span class="cp-knob"></span></div>
      <div class="cp-bar"><canvas></canvas><span class="cp-knob"></span></div>
      <div class="cp-fields">
        <label>Hex<input data-f="hex" inputmode="text" maxlength="7" autocomplete="off" spellcheck="false"></label>
        <label>R<input data-f="r" inputmode="numeric" maxlength="3"></label>
        <label>G<input data-f="g" inputmode="numeric" maxlength="3"></label>
        <label>B<input data-f="b" inputmode="numeric" maxlength="3"></label>
      </div>
      <div class="sec"><h3>Common colors</h3><div class="cp-swatches" data-g="basic">${BASIC.map((c) => `<button data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div></div>
      <div class="sec" data-recent-wrap><h3>Recent</h3><div class="cp-swatches" data-g="recent"></div></div>`;
    this.sv = el.querySelector('.cp-sv'); this.bar = el.querySelector('.cp-bar');
    this.set(hexOk(hex) ? hex : '#888888', true);
    this.bindDrag(this.sv, (fx, fy) => { this.hsv[1] = fx; this.hsv[2] = 1 - fy; this.fromHsv(); });
    this.bindDrag(this.bar, (fx) => { this.hsv[0] = fx * 359.9; this.drawSV(); this.fromHsv(); });
    el.querySelectorAll('.cp-fields input').forEach((inp) => inp.addEventListener('input', () => this.fromFields(inp.dataset.f)));
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) this.set(b.dataset.c); });
    this.renderRecent();
    requestAnimationFrame(() => { this.sizeCanvases(); });
  }
  renderRecent() {
    const r = recent();
    const g = this.el.querySelector('[data-g="recent"]');
    this.el.querySelector('[data-recent-wrap]').hidden = !r.length;
    g.innerHTML = r.map((c) => `<button data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('');
  }
  sizeCanvases() {
    const dpr = window.devicePixelRatio || 1;
    for (const box of [this.sv, this.bar]) { const c = box.querySelector('canvas'); c.width = Math.round(box.clientWidth * dpr); c.height = Math.round(box.clientHeight * dpr); }
    const bc = this.bar.querySelector('canvas'), bx = bc.getContext('2d');
    const gr = bx.createLinearGradient(0, 0, bc.width, 0);
    for (let i = 0; i <= 6; i++) gr.addColorStop(i / 6, `hsl(${i * 60},100%,50%)`);
    bx.fillStyle = gr; bx.fillRect(0, 0, bc.width, bc.height);
    this.drawSV(); this.knobs();
  }
  drawSV() {
    const c = this.sv.querySelector('canvas'), x = c.getContext('2d');
    if (!c.width) return;
    x.fillStyle = `hsl(${this.hsv[0]},100%,50%)`; x.fillRect(0, 0, c.width, c.height);
    const w = x.createLinearGradient(0, 0, c.width, 0); w.addColorStop(0, '#fff'); w.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = w; x.fillRect(0, 0, c.width, c.height);
    const b = x.createLinearGradient(0, 0, 0, c.height); b.addColorStop(0, 'rgba(0,0,0,0)'); b.addColorStop(1, '#000');
    x.fillStyle = b; x.fillRect(0, 0, c.width, c.height);
  }
  knobs() {
    const k1 = this.sv.querySelector('.cp-knob'), k2 = this.bar.querySelector('.cp-knob');
    k1.style.left = this.hsv[1] * 100 + '%'; k1.style.top = (1 - this.hsv[2]) * 100 + '%'; k1.style.background = this.hex;
    k2.style.left = (this.hsv[0] / 360) * 100 + '%'; k2.style.background = `hsl(${this.hsv[0]},100%,50%)`;
  }
  bindDrag(box, fn) {
    const go = (e) => { const r = box.getBoundingClientRect(); fn(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))); };
    box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); go(e); box.onpointermove = go; });
    box.addEventListener('pointerup', () => { box.onpointermove = null; });
    box.addEventListener('pointercancel', () => { box.onpointermove = null; });
  }
  fields(skip) {
    const [r, g, b] = hex2rgb(this.hex);
    const f = (n) => this.el.querySelector(`[data-f="${n}"]`);
    if (skip !== 'hex') f('hex').value = this.hex;
    if (skip !== 'r') f('r').value = r; if (skip !== 'g') f('g').value = g; if (skip !== 'b') f('b').value = b;
  }
  set(hex, silent) {
    this.hex = hex.toUpperCase();
    this.hsv = rgb2hsv(...hex2rgb(this.hex));
    this.drawSV(); this.knobs(); this.fields();
    if (!silent) this.onChange(this.hex);
  }
  fromHsv() {
    this.hex = rgb2hex(...hsv2rgb(...this.hsv));
    this.knobs(); this.fields(); this.onChange(this.hex);
  }
  fromFields(which) {
    const f = (n) => this.el.querySelector(`[data-f="${n}"]`).value;
    let hex;
    if (which === 'hex') { let v = f('hex').trim(); if (!v.startsWith('#')) v = '#' + v; if (!hexOk(v)) return; hex = v.toUpperCase(); }
    else { const n = ['r', 'g', 'b'].map((c) => Math.max(0, Math.min(255, parseInt(f(c), 10) || 0))); hex = rgb2hex(...n); }
    this.hex = hex; this.hsv = rgb2hsv(...hex2rgb(hex)); this.drawSV(); this.knobs(); this.fields(which); this.onChange(hex);
  }
}

function photoSampler(el, onColor) {
  const refs = (window.__mm && window.__mm.photos) || [];
  el.innerHTML = `
    <p class="note">Take a photo of a paint chip, cabinet door or surface in good light, then tap it to sample the color.</p>
    <div class="row-btns" style="margin-top:8px"><label class="btn"><input type="file" accept="image/*" hidden data-photo>Take or choose photo</label>
    ${window.EyeDropper ? '<button class="btn" data-eye>Pick from screen</button>' : ''}</div>
    ${refs.length ? `<div class="sec"><h3>Reference photos</h3><div class="chips">${refs.map((ph) => `<button class="chip" data-ref-ph="${ph.id}" style="padding:2px 8px 2px 2px"><img src="${ph.data}" alt="" style="width:30px;height:30px;object-fit:cover;border-radius:50%">${esc(ph.title)}</button>`).join('')}</div></div>` : ''}
    <div class="cp-photo" hidden><canvas></canvas><span class="cp-knob"></span></div>`;
  const box = el.querySelector('.cp-photo'), c = box.querySelector('canvas'), knob = box.querySelector('.cp-knob');
  const load = (src, revoke) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 1400, sc = Math.min(1, maxW / img.width);
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      if (revoke) URL.revokeObjectURL(src);
      box.hidden = false;
    };
    img.src = src;
  };
  el.querySelector('[data-photo]').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) load(URL.createObjectURL(f), true);
  });
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-ref-ph]'); if (b) { const ph = refs.find((x) => x.id === b.dataset.refPh); if (ph) load(ph.data); } });
  const sample = (e) => {
    const r = c.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return;
    const x = Math.round(fx * c.width), y = Math.round(fy * c.height), R = 5;
    const d = c.getContext('2d').getImageData(Math.max(0, x - R), Math.max(0, y - R), R * 2 + 1, R * 2 + 1).data;
    let rr = 0, gg = 0, bb = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { rr += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; }
    const hex = rgb2hex(rr / n, gg / n, bb / n);
    knob.style.left = fx * 100 + '%'; knob.style.top = fy * 100 + '%'; knob.style.background = hex;
    onColor(hex);
  };
  box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); sample(e); box.onpointermove = sample; });
  box.addEventListener('pointerup', () => { box.onpointermove = null; });
  const eye = el.querySelector('[data-eye]');
  if (eye) eye.addEventListener('click', async () => { try { const r = await new window.EyeDropper().open(); onColor(r.sRGBHex.toUpperCase()); } catch (e) { /* cancelled */ } });
}

function finishFields(f) {
  return `<div class="fgrid" style="margin-top:12px">
    <label class="field"><span>Name</span><input type="text" data-ff="name" value="${esc(f.name)}" placeholder="Agreeable Gray"></label>
    <label class="field"><span>Brand or line</span><input type="text" data-ff="brand" value="${esc(f.brand)}" placeholder="Sherwin-Williams"></label>
    <label class="field"><span>Code</span><input type="text" data-ff="code" value="${esc(f.code)}" placeholder="SW 7029"></label>
    <label class="field"><span>Sheen or finish</span><input type="text" data-ff="sheen" value="${esc(f.sheen)}" placeholder="Eggshell"></label>
    <label class="field"><span>Type</span><select data-ff="type">${TYPES.map((t) => `<option ${t === f.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  </div>
  <label class="field" style="margin-top:8px"><span>Notes</span><input type="text" data-ff="note" value="${esc(f.note)}" placeholder="Where it is used, store, batch"></label>
  <div class="toggle"><span>Confirmed on site</span><span class="switch"><input type="checkbox" data-ff="confirmed" ${f.confirmed ? 'checked' : ''}><i></i></span></div>`;
}
function readFields(root, f) {
  root.querySelectorAll('[data-ff]').forEach((i) => { f[i.dataset.ff] = i.type === 'checkbox' ? i.checked : i.value.trim(); });
  if (!f.name) f.name = 'Untitled color';
  return f;
}

// Pick a color or a library finish for a surface.
export function openColorPicker({ title, value, p, onPick, onLibraryChange, allowNone }) {
  const isF = value && value.startsWith('f:');
  const lib = p.finishes || [];
  const cur = isF ? lib.find((f) => f.id === value.slice(2)) : null;
  let hex = cur ? cur.hex : hexOk(value || '') ? value.toUpperCase() : '#888888';
  let tab = isF || !value ? 'lib' : 'custom';
  const w = modal(`
    <div class="modal-head"><div><div class="eyebrow">Color</div><h2>${esc(title)}</h2></div>
      <button class="icon-btn" data-a="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="cp-now"><span class="sw" data-now></span><div><b data-now-name></b><small data-now-sub></small></div></div>
    <div class="cp-tabs" role="tablist">
      <button class="chip" data-tab="lib">Finish library</button><button class="chip" data-tab="custom">Custom</button><button class="chip" data-tab="photo">From photo</button>
    </div>
    <div data-pane="lib"></div><div data-pane="custom"></div><div data-pane="photo"></div>
    <div class="row-btns" style="margin-top:14px" data-actions></div>`, title);
  const $ = (s) => w.querySelector(s);
  const close = () => w.remove();
  const now = (h, name, sub) => { $('[data-now]').style.background = h; $('[data-now-name]').textContent = name; $('[data-now-sub]').textContent = sub || ''; };
  const panel = new Panel($('[data-pane="custom"]'), hex, (h) => { hex = h; now(h, h, 'Custom color'); });
  photoSampler($('[data-pane="photo"]'), (h) => { hex = h; panel.set(h, true); now(h, h, 'Sampled from photo'); });
  function renderLib() {
    const sel = value && value.startsWith('f:') ? value.slice(2) : null;
    $('[data-pane="lib"]').innerHTML = (lib.length ? '' : '<p class="empty">No finishes yet. Make one from a custom color.</p>') +
      `<div class="cp-lib">${lib.map((f) => `<button class="swrow" data-fid="${esc(f.id)}" aria-pressed="${f.id === sel}"><span class="sw" style="background:${f.hex}"></span>
        <span class="lbl">${esc(f.name)}${f.id === sel ? ' ✓' : ''}<small>${esc([f.brand, f.code, f.sheen].filter(Boolean).join(' · ') || f.type)}${f.confirmed ? '' : ' · to confirm'}</small></span><span class="tag">${esc(f.type)}</span></button>`).join('')}</div>`;
  }
  function renderActions() {
    const a = $('[data-actions]');
    if (tab === 'lib') a.innerHTML = `${allowNone ? '<button class="btn" data-a="none">No color</button>' : ''}<button class="btn" data-a="close">Cancel</button>`;
    else a.innerHTML = `<button class="btn" data-a="save">Save to library…</button><button class="btn primary" data-a="use">Use this color</button>`;
  }
  function setTab(t) {
    tab = t;
    w.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
    w.querySelectorAll('[data-pane]').forEach((pn) => { pn.hidden = pn.dataset.pane !== t; });
    if (t === 'custom') requestAnimationFrame(() => panel.sizeCanvases());
    renderActions();
  }
  renderLib();
  if (cur) now(cur.hex, cur.name, [cur.brand, cur.code].filter(Boolean).join(' · ') || 'From library'); else now(hex, value ? hex : 'Not set', value ? 'Custom color' : '');
  setTab(tab);
  w.addEventListener('click', (e) => {
    if (e.target === w) { close(); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) { setTab(b.dataset.tab); return; }
    if (b.dataset.fid) { close(); onPick('f:' + b.dataset.fid); return; }
    const a = b.dataset.a;
    if (a === 'close') close();
    else if (a === 'none') { close(); onPick(null); }
    else if (a === 'use') { pushRecent(hex); close(); onPick(hex); }
    else if (a === 'save') {
      const f = { id: 'f' + Date.now().toString(36), name: '', brand: '', code: '', sheen: '', hex, type: 'paint', note: '', confirmed: false };
      $('[data-actions]').innerHTML = '';
      const box = document.createElement('div');
      box.innerHTML = finishFields(f) + '<div class="row-btns" style="margin-top:12px"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="addlib">Save and use</button></div>';
      $('[data-pane="custom"]').hidden = true; $('[data-pane="photo"]').hidden = true;
      w.querySelector('.modal-card').appendChild(box);
      box.querySelector('[data-a="addlib"]').addEventListener('click', () => {
        readFields(box, f); f.hex = hex; pushRecent(hex);
        close(); onLibraryChange && onLibraryChange(f); onPick('f:' + f.id);
      });
    }
  });
}

// Edit a finish in the library (color plus paint details). Changes show everywhere it is used.
export function openFinishEditor({ p, finish, onSave, onDelete }) {
  const f = Object.assign({}, finish);
  const uses = finish.id ? finishUsage(p, finish.id) : [];
  const w = modal(`
    <div class="modal-head"><div><div class="eyebrow">Finish</div><h2>${esc(f.name || 'New finish')}</h2>
      <p>${uses.length ? `Used in ${uses.length} place${uses.length > 1 ? 's' : ''}. A change here updates all of them.` : 'Not used yet.'}</p></div>
      <button class="icon-btn" data-a="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="cp-now"><span class="sw" data-now style="background:${f.hex}"></span><div><b data-hex>${f.hex}</b><small>${esc(f.type)}</small></div></div>
    <div class="cp-tabs"><button class="chip" data-tab="custom" aria-pressed="true">Color</button><button class="chip" data-tab="photo">From photo</button></div>
    <div data-pane="custom"></div><div data-pane="photo" hidden></div>
    ${finishFields(f)}
    ${uses.length ? `<details class="sec"><summary class="note">Where it is used</summary><p class="note">${uses.map(esc).join('<br>')}</p></details>` : ''}
    <div class="row-btns" style="margin-top:14px">${onDelete && !uses.length && finish.id ? '<button class="btn danger" data-a="del">Delete</button>' : ''}<button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="ok">Save</button></div>`, 'Edit finish');
  const $ = (s) => w.querySelector(s);
  const upd = (h) => { f.hex = h; $('[data-now]').style.background = h; $('[data-hex]').textContent = h; };
  const panel = new Panel($('[data-pane="custom"]'), f.hex, upd);
  photoSampler($('[data-pane="photo"]'), (h) => { upd(h); panel.set(h, true); });
  w.addEventListener('click', (e) => {
    if (e.target === w) { w.remove(); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) {
      w.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      $('[data-pane="custom"]').hidden = b.dataset.tab !== 'custom'; $('[data-pane="photo"]').hidden = b.dataset.tab !== 'photo';
      if (b.dataset.tab === 'custom') requestAnimationFrame(() => panel.sizeCanvases());
      return;
    }
    if (b.dataset.a === 'close') w.remove();
    else if (b.dataset.a === 'ok') { readFields(w, f); pushRecent(f.hex); w.remove(); onSave(f); }
    else if (b.dataset.a === 'del') { w.remove(); onDelete(finish); }
  });
}
