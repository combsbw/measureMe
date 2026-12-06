// The small "measure here" picture at the top of the measuring keypad: the real drawing around
// the item (plan, or the wall elevation for heights), with the line to tape highlighted.
import { drawPlan, palette } from './plan.js';
import { drawElev, elevCtx } from './elev.js';
import { measureGuide, guideSvg, guideBox } from './guide.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const WALL = { front: 'Front', back: 'Back', left: 'Left end', right: 'Right end' };
const ASPECT = 3, PX = 380; // drawn about 380 px wide

export function locatorHtml(app, ref, key) {
  const prefer = app.view === 'elev' ? elevCtx(app) : null;
  const g = measureGuide(app, ref, key, prefer);
  if (!g) return '';
  const gb = guideBox(g);
  const gw = gb[2] - gb[0], gh = gb[3] - gb[1];
  const pad = g.box ? 0 : Math.max(30, Math.max(gw, gh) * 0.45);
  const bb = [gb[0] - pad, gb[1] - pad, gb[2] + pad, gb[3] + pad];
  let bw = bb[2] - bb[0], bh = bb[3] - bb[1];
  if (bw / bh < ASPECT) { const nw = bh * ASPECT; bb[0] -= (nw - bw) / 2; bw = nw; } else { const nh = bw / ASPECT; bb[1] -= (nh - bh) / 2; bh = nh; }
  const s = PX / bw, pal = palette(false);
  // draw with the item selected so its own dimensions show, and without any ruler being drawn
  const keep = { sel: app.sel, room: app.room, view: app.view, ew: app.ui.elevWall, ee: app.ui.elevEdge };
  let body = '', where = '';
  try {
    app.sel = ref; app.view = 'locator';
    if (g.view === 'plan') { body = drawPlan(app, s, pal); where = 'on the plan'; }
    else if (g.view === 'sketch') {
      const F = { wall: pal.room2, trim: '#F2F1EC', floor: '#8b6e54', obj: '#7e95ad', none: 'none' };
      body = g.rects.map(([x0, z0, x1, z1, f]) => `<rect x="${Math.min(x0, x1)}" y="${-Math.max(z0, z1)}" width="${Math.abs(x1 - x0)}" height="${Math.abs(z1 - z0)}" fill="${F[f] || f}" stroke="${pal.ink}" stroke-opacity="0.45" stroke-width="${1 / s}"/>`).join('');
      where = g.where;
    }
    else {
      if (g.ctx.room != null) { app.room = g.ctx.room; app.ui.elevEdge = g.ctx.edge; } else { app.room = null; app.ui.elevWall = g.ctx.wall; }
      body = drawElev(app, s, pal).h;
      const rm = g.ctx.room != null && app.p.rooms.find((r) => r.id === g.ctx.room);
      where = rm ? `${rm.name}, wall ${g.ctx.edge + 1}, from inside` : `${WALL[g.ctx.wall] || ''} wall, from outside`;
    }
  } finally {
    app.sel = keep.sel; app.room = keep.room; app.view = keep.view; app.ui.elevWall = keep.ew; app.ui.elevEdge = keep.ee;
  }
  body += guideSvg(g, 1 / s, pal);
  return `<figure class="kp-loc" data-k="min" role="button" tabindex="0" aria-label="See it on the drawing"><span class="kp-loc-go">See it on the drawing</span><svg viewBox="${bb[0]} ${bb[1]} ${bw} ${bh}" preserveAspectRatio="xMidYMid meet" style="background:${pal.canvas}" aria-hidden="true">${body}</svg>
    <figcaption><i></i>Measure the orange line · ${esc(where)}</figcaption></figure>`;
}

