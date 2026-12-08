// Graph-paper grid laid over any view: major and minor lines at set spacings, measured from the
// house's back-left outside corner (A) on the plan and from the floor and the wall's start on an
// elevation; on the floor in 3D. A view preference (app.ui.grid), not project data.
import { fmtFtIn, parseLength } from './measure.js';

export const GRID_DEFAULTS = { on: false, major: 12, minor: 6, minorOn: true };
export const gridOpts = (app) => Object.assign({}, GRID_DEFAULTS, app.ui.grid || {});
// lines closer than this on screen are skipped (minor) or thinned to every other one (major)
const MIN_PX = 5, MIN_MAJOR_PX = 3.5;

// SVG lines over the world box [x0, y0, x1, y1] (y down), s = screen px per inch.
// flipY: the drawing's y is minus height (elevations), so lines count up from y = 0 the same way.
export function gridSvg(app, box, s, pal) {
  const o = gridOpts(app);
  if (!o.on) return '';
  let major = o.major;
  while (major * s < MIN_MAJOR_PX) major *= 2;
  const minor = o.minorOn && o.minor < major && o.minor * s >= MIN_PX ? o.minor : null;
  const [x0, y0, x1, y1] = box;
  const k = 1 / s;
  const lines = (step, skipEvery) => {
    let d = '';
    const i0 = Math.ceil(x0 / step), i1 = Math.floor(x1 / step);
    const j0 = Math.ceil(y0 / step), j1 = Math.floor(y1 / step);
    if (i1 - i0 > 2000 || j1 - j0 > 2000) return '';
    for (let i = i0; i <= i1; i++) {
      const v = i * step;
      if (skipEvery && Math.abs(v / skipEvery - Math.round(v / skipEvery)) < 1e-6) continue;
      d += `M${v} ${y0}V${y1}`;
    }
    for (let j = j0; j <= j1; j++) {
      const v = j * step;
      if (skipEvery && Math.abs(v / skipEvery - Math.round(v / skipEvery)) < 1e-6) continue;
      d += `M${x0} ${v}H${x1}`;
    }
    return d;
  };
  let h = '<g class="grid" pointer-events="none">';
  if (minor) h += `<path d="${lines(minor, major)}" fill="none" stroke="${pal.grid || pal.ink}" stroke-opacity="0.16" stroke-width="${0.6 * k}"/>`;
  h += `<path d="${lines(major, null)}" fill="none" stroke="${pal.grid || pal.ink}" stroke-opacity="0.34" stroke-width="${1 * k}"/>`;
  return h + '</g>';
}

// Line positions for the 3D floor grid over [x0, x1] × [y0, y1] (plan inches).
export function gridLines(app, x0, y0, x1, y1) {
  const o = gridOpts(app);
  if (!o.on) return null;
  const major = [], minor = [];
  const add = (step, out, skip) => {
    for (let v = Math.ceil(x0 / step) * step; v <= x1 + 1e-6; v += step) { if (skip && Math.abs(v / skip - Math.round(v / skip)) < 1e-6) continue; out.push([v, y0, v, y1]); }
    for (let v = Math.ceil(y0 / step) * step; v <= y1 + 1e-6; v += step) { if (skip && Math.abs(v / skip - Math.round(v / skip)) < 1e-6) continue; out.push([x0, v, x1, v]); }
  };
  add(o.major, major, null);
  if (o.minorOn && o.minor < o.major && (x1 - x0) / o.minor < 1500) add(o.minor, minor, o.major);
  return { major, minor };
}

// The chips: Grid on or off, and its sizes (opens the panel)
export function gridChips(app) {
  const o = gridOpts(app);
  return `<button class="chip" data-c="grid" aria-pressed="${o.on}">Grid</button>` +
    (o.on ? `<button class="chip" data-c="grid-set" aria-pressed="${!!document.getElementById('gridPanel')}" title="Grid sizes">${fmtFtIn(o.major)}${o.minorOn && o.minor < o.major ? ' / ' + fmtFtIn(o.minor) : ''}</button>` : '');
}

/* ---------- the panel: sliders and typed sizes, beside the drawing ---------- */
const PRESETS = [[6, 3], [12, 6], [12, 3], [24, 12], [48, 12], [120, 12]];
// slider positions map to these sizes (inches) so the useful ones are easy to hit
const STEPS = [0.5, 1, 1.5, 2, 3, 4, 6, 8, 9, 12, 16, 18, 24, 30, 36, 48, 60, 72, 96, 120, 144, 240];
const stepIdx = (v) => STEPS.reduce((bi, x, i) => (Math.abs(x - v) < Math.abs(STEPS[bi] - v) ? i : bi), 0);

export function toggleGridPanel(app, force) {
  const old = document.getElementById('gridPanel');
  if (old && force !== true) { old.remove(); app.renderCtx(); return; }
  if (old) old.remove();
  const w = document.createElement('div');
  w.id = 'gridPanel';
  w.className = 'gridpanel';
  w.setAttribute('role', 'dialog');
  w.setAttribute('aria-label', 'Grid sizes');
  document.body.appendChild(w);
  const set = (patch) => {
    const o = Object.assign(gridOpts(app), patch);
    if (o.minor > o.major) o.minor = o.major;
    app.ui.grid = o;
    app.render();
    draw();
  };
  const row = (key, label) => {
    const o = gridOpts(app), v = o[key], dis = key === 'minor' && !o.minorOn;
    return `<div class="gp-row${dis ? ' off' : ''}"><label for="gp-${key}">${label}</label>
      <input id="gp-${key}" type="range" min="0" max="${STEPS.length - 1}" step="1" value="${stepIdx(v)}" data-g="${key}" ${dis ? 'disabled' : ''} aria-valuetext="${fmtFtIn(v)}">
      <input class="gp-txt" type="text" inputmode="decimal" value="${fmtFtIn(v)}" data-gt="${key}" ${dis ? 'disabled' : ''} aria-label="${label}, typed"></div>`;
  };
  function draw() {
    const o = gridOpts(app);
    w.innerHTML = `<div class="gp-head"><b>Grid</b><button class="icon-btn" data-gx aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      ${row('major', 'Major lines')}
      <label class="gp-check"><input type="checkbox" data-gm ${o.minorOn ? 'checked' : ''}> Minor lines</label>
      ${row('minor', 'Minor lines every')}
      <div class="gp-presets">${PRESETS.map(([a, b]) => `<button class="chip" data-gp="${a},${b}" aria-pressed="${o.major === a && o.minor === b && o.minorOn}">${fmtFtIn(a)} / ${fmtFtIn(b)}</button>`).join('')}</div>
      <p class="gp-note">Squares count from the house's back-left corner (A); on a wall, from the corner and the floor; in 3D, on the floor. Type a size in inches or feet and inches (1 6 = 1' 6").</p>`;
  }
  w.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.g) {
      const v = STEPS[+t.value];
      const o = gridOpts(app);
      const patch = { [t.dataset.g]: v };
      if (t.dataset.g === 'major' && o.minor > v) patch.minor = v;
      if (t.dataset.g === 'minor' && v > o.major) patch.minor = o.major;
      app.ui.grid = Object.assign(o, patch);
      const tx = w.querySelector(`[data-gt="${t.dataset.g}"]`);
      if (tx) tx.value = fmtFtIn(app.ui.grid[t.dataset.g]);
      t.setAttribute('aria-valuetext', fmtFtIn(app.ui.grid[t.dataset.g]));
      app.render();
    }
  });
  w.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.g) { draw(); return; }
    if (t.dataset.gm != null) { set({ minorOn: t.checked }); return; }
    if (t.dataset.gt) {
      const r = parseLength(t.value);
      if (!r.ok || !(r.inches >= 0.25 && r.inches <= 1200)) { app.toast('Type a size like 12, 1 0 or 6 1/2'); draw(); return; }
      const v = Math.round(r.inches * 16) / 16;
      const o = gridOpts(app);
      if (t.dataset.gt === 'major') set({ major: v, minor: Math.min(o.minor, v) });
      else set({ minor: Math.min(v, o.major) });
    }
  });
  w.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.gt) e.target.blur(); if (e.key === 'Escape') { w.remove(); app.renderCtx(); } });
  w.addEventListener('click', (e) => {
    if (e.target.closest('[data-gx]')) { w.remove(); app.renderCtx(); return; }
    const b = e.target.closest('[data-gp]');
    if (b) { const [a, c] = b.dataset.gp.split(',').map(Number); set({ major: a, minor: c, minorOn: true }); }
  });
  draw();
  app.renderCtx();
}
