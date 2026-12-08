// The guide: a short illustrated walk through measureMe, opened from the menu (never on start).
// Five chapters of steps. Each step is a small picture of the screen, drawn in the theme's colors,
// with numbered callouts that match the numbered lines under it.

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const KEY = 'mm-tour-step';
const XI = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

/* ---------- drawing kit: 360 × 220 mini screens ---------- */
const R = (x, y, w, h, c, rx = 0, a = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="${c}" ${a}/>`;
const T = (x, y, s, c = 't-ink', size = 9, anchor = 'middle', weight = 600, a = '') => `<text x="${x}" y="${y}" class="${c}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" ${a}>${s}</text>`;
const L = (x1, y1, x2, y2, c = 's-ink', w = 1.5, a = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${c}" stroke-width="${w}" ${a}/>`;
const P = (d, c, w = 1.5, a = '') => `<path d="${d}" class="${c}" stroke-width="${w}" ${a}/>`;
const C = (x, y, r, c, a = '') => `<circle cx="${x}" cy="${y}" r="${r}" class="${c}" ${a}/>`;

function topbar(active = 'plan') {
  let h = R(0, 0, 360, 28, 'f-surf') + L(0, 28, 360, 28, 's-line', 1);
  h += P('M9 9h12M9 14h12M9 19h12', 's-ink f-none', 1.8, 'stroke-linecap="round"');
  h += R(104, 4, 152, 20, 'f-surf2 s-line', 7, 'stroke-width="0.8"');
  [['plan', 'PLAN'], ['elev', 'ELEV'], ['3d', '3D'], ['elec', 'ELEC']].forEach(([k, l], i) => {
    const x = 106 + i * 37;
    if (k === active) h += R(x, 6, 36, 16, 'f-ink', 5);
    h += T(x + 18, 17.5, l, k === active ? 't-inv' : 't-muted', 8.5, 'middle', 700);
  });
  h += T(348, 14, '12/32', 't-ink', 8.5, 'end', 700) + R(318, 18, 30, 2.5, 'f-line', 1.2) + R(318, 18, 11, 2.5, 'f-ok', 1.2);
  return h;
}
function chips(list, y = 32) {
  let h = R(0, 28.5, 360, 20.5, 'f-surf') + L(0, 49, 360, 49, 's-line', 1), x = 8;
  for (const [l, on, dot] of list) {
    const w = l.length * 4.3 + (dot ? 22 : 14);
    h += R(x, y, w, 13.5, on ? 'f-ink' : 'f-surf s-line', 6.75, 'stroke-width="0.8"');
    if (dot) h += C(x + 9, y + 6.75, 2.6, '', `style="fill:${dot}"`);
    h += T(x + w / 2 + (dot ? 4 : 0), y + 9.6, l, on ? 't-inv' : 't-ink', 7.5, 'middle', 500);
    x += w + 4;
  }
  return h;
}
const stage = (y = 49) => R(0, y, 360, 220 - y, 'f-bg');
function fabs(on = {}) {
  let h = '';
  const ghost = (y, icon, k) => C(338, y, 10, on[k] ? 'f-ink' : 'f-surf s-line', 'stroke-width="0.8"') + P(icon, (on[k] ? 's-inv' : 's-ink') + ' f-none', 1.3, `transform="translate(${338 - 6} ${y - 6}) scale(.5)" stroke-linecap="round" stroke-linejoin="round"`);
  h += ghost(104, 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', 'fit');
  h += ghost(130, 'M3 15.5L15.5 3 21 8.5 8.5 21z M7 11.5l2 2M9.5 9l1.5 1.5M12 6.5l2 2', 'ruler');
  h += ghost(156, 'M4 18l6-9 5 5 5-8', 'span');
  h += C(338, 188, 12, 'f-acc') + P('M338 182v12M332 188h12', 's-accink f-none', 2, 'stroke-linecap="round"');
  h += R(8, 186, 20, 20, 'f-surf s-line', 6, 'stroke-width="0.8"') + P('M15 193l-3 3 3 3M12 196h7a3 3 0 0 1 0 6', 's-ink f-none', 1.2);
  h += R(32, 186, 20, 20, 'f-surf s-line', 6, 'stroke-width="0.8"') + P('M45 193l3 3-3 3M48 196h-7a3 3 0 0 0 0 6', 's-muted f-none', 1.2);
  return h;
}
// the house from above, schematic
function house(x0, y0, w, o = {}) {
  const H = (w * 30) / 76, X = (f) => x0 + f * w, Y = (f) => y0 + f * H;
  let h = R(x0, y0, w, H, (o.tint ? '' : 'f-room ') + 's-ink', 0, `stroke-width="${o.thin ? 1.4 : 2.2}"`);
  if (o.tint) {
    const rooms = [[0, 0, .16, .5, '#d9c9b0'], [.16, 0, .33, .5, '#c9d8c6'], [.33, 0, .58, .5, '#e5dcc4'], [0, .5, .5, 1, '#cfd9e0'], [.5, .5, .74, 1, '#e3d1d1'], [.74, .5, 1, 1, '#d4cfe3'], [.58, 0, 1, .5, '#d8dccd']];
    for (const [a, b, c, d, col] of rooms) h += `<rect x="${X(a)}" y="${Y(b)}" width="${(c - a) * w}" height="${(d - b) * H}" style="fill:${col}"/>`;
    h += R(x0, y0, w, H, 'f-none s-ink', 0, 'stroke-width="2.2"');
  }
  const walls = [[.16, 0, .16, .38], [.16, .62, .16, 1], [.33, 0, .33, .42], [.5, .5, .5, .8], [.58, 0, .58, .5], [.72, 0, .72, .5], [.74, .62, .74, 1], [.86, 0, .86, .5], [.33, .5, .45, .5], [.55, .5, .92, .5]];
  for (const [a, b, c, d] of walls) h += L(X(a), Y(b), X(c), Y(d), 's-ink', o.thin ? 0.9 : 1.3);
  if (!o.noWin) {
    for (const f of [.05, .24, .4, .64, .79, .93]) h += R(X(f) - w * .025, y0 - 1.3, w * .05, 2.6, 'f-win');
    for (const f of [.04, .09, .14, .28, .33, .38, .6, .66, .8, .88, .95]) h += R(X(f) - w * .018, y0 + H - 1.3, w * .036, 2.6, 'f-win');
  }
  h += R(X(.47) - w * .02, y0 + H - 1.6, w * .04, 3.2, 'f-room');
  return h;
}
function sheet(y, inner = '') {
  return R(0, y, 360, 230 - y, 'f-surf s-line', 12, 'stroke-width="0.8" filter="url(#tsh)"') + R(166, y + 5, 28, 3, 'f-line', 1.5) + inner;
}
function callout(n, x, y) {
  return `<g class="tcall">${C(x, y, 9, 'f-acc tpulse')}${C(x, y, 8, 'f-acc s-ink', 'stroke-width="1.2"')}${T(x, y + 3.4, n, 't-accink', 9.5, 'middle', 700)}</g>`;
}
const ring = (x, y, w, h, rx = 5) => R(x - 3, y - 3, w + 6, h + 6, 'f-none s-sel', rx, 'stroke-width="1.8" stroke-dasharray="4 3"');
const finger = (x, y) => C(x, y, 7, 'f-sel', 'opacity=".28"') + C(x, y, 3.2, 'f-sel');
const btn = (x, y, w, label, c = 'f-surf2 s-line', tc = 't-ink', h = 15) => R(x, y, w, h, c, 5, 'stroke-width="0.8"') + T(x + w / 2, y + h / 2 + 3.2, label, tc, 7.5, 'middle', 600);
const arrowHead = (x, y, ang, c = 'f-sel') => `<path d="M0 0L-6 -3L-6 3Z" class="${c}" transform="translate(${x} ${y}) rotate(${ang})"/>`;
function dimLabel(x, y, s, unverified) {
  const w = s.length * 4.4 + 10;
  return R(x - w / 2, y - 7, w, 13, unverified ? 'f-surf s-warn' : 'f-surf s-ok', 4, `stroke-width="1" ${unverified ? 'stroke-dasharray="2.5 2"' : ''}`) + T(x, y + 2.6, s, unverified ? 't-warn' : 't-ok', 8, 'middle', 700, unverified ? 'font-style="italic"' : '');
}
// electrical symbols
const sym = {
  recept: (x, y, col) => C(x, y, 4, 'f-surf', `style="stroke:${col}" stroke-width="1.2"`) + L(x - 1.5, y - 2.5, x - 1.5, y + 2.5, '', 1.1, `style="stroke:${col}"`) + L(x + 1.5, y - 2.5, x + 1.5, y + 2.5, '', 1.1, `style="stroke:${col}"`),
  letter: (x, y, col, s) => C(x, y, 4.4, 'f-surf', `style="stroke:${col}" stroke-width="1.2"`) + `<text x="${x}" y="${y + 2.3}" font-size="5.6" text-anchor="middle" font-weight="700" style="fill:${col}">${s}</text>`,
  light: (x, y, col) => C(x, y, 3.3, 'f-surf', `style="stroke:${col}" stroke-width="1.2"`) + [45, 135, 225, 315].map((a) => { const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180); return L(x + c * 2.4, y + s * 2.4, x + c * 5.3, y + s * 5.3, '', 1.1, `style="stroke:${col}"`); }).join(''),
  register: (x, y) => R(x - 5, y - 2, 10, 4, 'f-surf', 1, 'style="stroke:#4B6270" stroke-width="1"') + [-2.5, 0, 2.5].map((d) => L(x + d, y - 1.2, x + d, y + 1.2, '', 0.7, 'style="stroke:#4B6270"')).join(''),
};
const CK = ['#c0392b', '#2f6fd1', '#1e9a6b', '#9b3fc4', '#c77d0a'];
// the main panel, two columns of breakers; hot: positions lit up
function panelMini(x0, y0, w, rows, hot = [], names = true) {
  const cw = (w - 18) / 2, rh = 11;
  let h = R(x0, y0, w, rows * (rh + 2) + 20, '', 6, 'style="fill:#2c3530"') + T(x0 + 8, y0 + 10, 'MAIN BREAKER', '', 6, 'start', 700, 'style="fill:#b7c2ba"') + T(x0 + w - 8, y0 + 11, '200 A', '', 8, 'end', 700, 'style="fill:#fff"');
  h += R(x0 + w / 2 - 1.5, y0 + 16, 3, rows * (rh + 2), '', 1.5, 'style="fill:#4a554e"');
  const lbl = ['Lights', 'Kitchen', 'Bedrooms', 'Washer', 'Dryer', 'Bath', 'Fridge', 'Living', 'Outdoor', 'Furnace'];
  for (let i = 0; i < rows * 2; i++) {
    const col = i % 2, row = Math.floor(i / 2), x = x0 + 6 + col * (cw + 6), y = y0 + 16 + row * (rh + 2);
    const n = i + 1, on = hot.includes(n), dim = hot.length && !on, c = CK[i % CK.length];
    h += `<g opacity="${dim ? 0.35 : 1}">` + R(x, y, cw, rh, '', 2.5, `style="fill:#e9ece6${on ? ';stroke:var(--accent);stroke-width:2' : ''}"`) + R(col ? x + cw - 3 : x, y, 3, rh, '', 1, `style="fill:${c}"`);
    h += R(x + (col ? 5 : 7), y + 2, 11, 7, '', 2, `style="fill:${c}"`) + `<text x="${x + (col ? 10.5 : 12.5)}" y="${y + 7.6}" font-size="5.5" text-anchor="middle" font-weight="700" style="fill:#fff">${n}</text>`;
    if (names) h += `<text x="${x + (col ? 20 : 22)}" y="${y + 7.8}" font-size="5.6" font-weight="500" style="fill:#2b352e">${lbl[i % lbl.length]}</text>`;
    h += '</g>';
  }
  return h;
}
// a frame with the shared defs
const frame = (inner, label) => `<svg viewBox="0 0 360 220" class="tart" role="img" aria-label="${esc(label)}"><defs><filter id="tsh" x="-5%" y="-20%" width="110%" height="140%"><feDropShadow dx="0" dy="-2" stdDeviation="3" flood-opacity=".18"/></filter></defs>${R(0, 0, 360, 220, 'f-bg')}${inner}</svg>`;

/* ---------- the pictures ---------- */
const ART = {
  views() {
    let h = topbar('plan') + stage(28.5);
    const card = (x, y, title, inner) => R(x, y, 168, 82, 'f-surf s-line', 8, 'stroke-width="0.8"') + T(x + 8, y + 13, title, 't-muted', 7.5, 'start', 700) + inner;
    h += card(8, 38, 'PLAN · FROM ABOVE', house(26, 56, 132, { thin: true }));
    let el = R(198, 62, 140, 44, 'f-room s-ink', 0, 'stroke-width="1.2"');
    for (const x of [208, 228, 262, 282, 312]) el += R(x, 70, 13, 26, 'f-win', 1);
    el += R(244, 76, 12, 30, 'f-surf s-ink', 0, 'stroke-width="0.8"') + L(190, 106, 346, 106, 's-ink', 1.4);
    h += card(184, 38, 'ELEVATION · A WALL, STRAIGHT ON', el);
    let d3 = P('M40 186 L110 200 L162 172 L92 160 Z', 'f-room s-ink', 1) + P('M40 186 V160 L92 140 V160', 'f-surf2 s-ink', 1) + P('M92 140 L162 152 V172', 'f-surf s-ink', 1) + P('M40 160 L110 174 V200', 'f-none s-ink', 1);
    d3 += P('M50 166 L58 168 V178 L50 176 Z M66 170 L74 172 V182 L66 180 Z M86 174 L94 176 V186 L86 184 Z', 'f-win', 0) + P('M118 172 L132 166 V176 L118 182 Z', 'f-win', 0);
    h += card(8, 128, '3D · TURN IT AROUND', d3);
    let ec = house(202, 146, 132, { thin: true, noWin: true });
    [[210, 150, 'recept', 0], [240, 150, 'recept', 1], [222, 166, 'light', 2], [270, 166, 'light', 2], [300, 192, 'recept', 3], [320, 158, 'light', 4], [252, 192, 'recept', 0]].forEach(([x, y, k, c]) => { ec += sym[k](x, y, CK[c]); });
    h += card(184, 128, 'ELECTRIC · CIRCUITS AND PANEL', ec);
    h += callout('1', 166, 40) + callout('2', 342, 40) + callout('3', 166, 130) + callout('4', 342, 130) + ring(104, 4, 152, 20, 8);
    return h;
  },
  move() {
    let h = topbar() + chips([['Status', true], ['Colors'], ['Items', true], ['Electrical'], ['Rulers', true]]) + stage() + house(40, 90, 250) + fabs();
    // drag
    h += finger(110, 160) + P('M110 160 h34', 's-sel f-none', 1.6, 'stroke-dasharray="3 3"') + arrowHead(150, 160, 0);
    // pinch
    h += finger(210, 140) + finger(232, 162) + P('M206 136 l-10 -10 M236 166 l10 10', 's-sel f-none', 1.6) + arrowHead(194, 124, 225) + arrowHead(248, 178, 45);
    // double tap
    h += finger(160, 112) + C(160, 112, 11, 'f-none s-sel', 'stroke-width="1"') + C(160, 112, 15, 'f-none s-sel', 'stroke-width="0.8" opacity=".6"');
    h += ring(328, 94, 20, 20, 10);
    h += callout('1', 128, 175) + callout('2', 254, 132) + callout('3', 178, 96) + callout('4', 316, 104);
    return h;
  },
  details() {
    let h = topbar() + chips([['Status', true], ['Colors'], ['Items', true], ['Electrical'], ['Rulers', true]]) + stage() + house(80, 54, 190);
    const H = (190 * 30) / 76;
    h += R(80 + 190 * .28 - 6, 54 + H - 2.4, 12, 4.8, 'f-sel') + finger(133, 54 + H) + callout('1', 150, 54 + H - 12);
    h += sheet(132, T(16, 152, 'WINDOW · NOT MEASURED', 't-muted', 7, 'start', 700, 'letter-spacing=".08em"') + T(16, 168, 'Living room window F5', 't-ink', 13, 'start', 700) + btn(262, 145, 54, 'Measure', 'f-acc', 't-accink', 16) + C(334, 153, 7, 'f-none') + P('M330 149l8 8M338 149l-8 8', 's-ink f-none', 1.4));
    h += R(16, 178, 328, 0.8, 'f-line') + T(16, 192, 'From corner D', 't-ink', 8, 'start', 500) + dimLabel(312, 189, '≈ 22\' 6"', true);
    h += R(16, 199, 328, 0.8, 'f-line') + T(16, 213, 'Width', 't-ink', 8, 'start', 500) + dimLabel(316, 210, '≈ 3\' 0"', true);
    h += callout('2', 180, 126) + callout('3', 334, 132);
    return h;
  },
  bar() {
    let h = topbar('elev') + chips([['Front', true], ['Right end'], ['Back'], ['Left end'], ['Electrical', true], ['Lights'], ['Rulers', true]]) + stage();
    h += R(30, 90, 290, 70, 'f-room s-ink', 0, 'stroke-width="1.4"');
    for (const x of [46, 70, 118, 142, 166, 230, 280]) h += R(x, 104, 18, 40, 'f-win', 1);
    h += R(198, 112, 20, 48, 'f-surf s-ink', 0, 'stroke-width="1"') + L(20, 160, 340, 160, 's-ink', 1.6) + fabs();
    h += ring(6, 30, 348, 17, 8) + ring(8, 186, 44, 20, 6);
    h += callout('1', 16, 60) + callout('2', 64, 182);
    return h;
  },
  unverified() {
    let h = topbar() + stage(28.5);
    h += L(40, 120, 320, 120, 's-ink', 3) + R(150, 118, 46, 4, 'f-win');
    h += P('M40 98v12M150 98v12', 's-muted', 1) + L(40, 104, 150, 104, 's-warn', 1, 'stroke-dasharray="3 2"') + arrowHead(150, 104, 0, 'f-warn') + arrowHead(40, 104, 180, 'f-warn') + dimLabel(95, 104, '≈ 17\' 9"', true);
    h += P('M196 140v12M320 140v12', 's-muted', 1) + L(196, 146, 320, 146, 's-ok', 1) + arrowHead(320, 146, 0, 'f-ok') + arrowHead(196, 146, 180, 'f-ok') + dimLabel(258, 146, '19\' 10 3/8"', false);
    h += C(310, 146, 0, '') + ring(316, 4, 36, 20, 6);
    h += T(95, 184, 'From the plans', 't-warn', 9, 'middle', 700) + T(258, 184, 'Taped on site', 't-ok', 9, 'middle', 700);
    h += callout('1', 95, 82) + callout('2', 258, 166) + callout('3', 300, 14);
    return h;
  },
  next() {
    let h = topbar() + stage(28.5) + house(40, 62, 250) + R(0, 28.5, 360, 191.5, '', 0, 'style="fill:rgba(10,16,13,.3)"');
    h += R(60, 42, 240, 170, 'f-surf', 12, 'filter="url(#tsh)"') + T(76, 62, 'Giant Sequoia', 't-ink', 12, 'start', 700);
    const rows = [['Measure next', '20 key measurements left'], ['All measurements', '12 of 32 key measurements'], ['Finishes and colors', '34 in the library'], ['Lists and notes', '5 open'], ['Guide', 'How measureMe works']];
    rows.forEach(([a, b], i) => { const y = 72 + i * 27; h += R(72, y, 216, 0.7, 'f-line') + T(76, y + 12, a, 't-ink', 8.5, 'start', 600) + T(76, y + 22, b, 't-muted', 6.8, 'start', 500); });
    h += ring(70, 74, 220, 24, 5) + ring(316, 4, 36, 20, 6);
    h += callout('1', 296, 86) + callout('2', 300, 14);
    return h;
  },
  keypad() {
    let h = R(0, 0, 360, 220, 'f-surf') + T(16, 16, 'PRIMARY BEDROOM', 't-muted', 7, 'start', 700, 'letter-spacing=".08em"') + T(16, 31, 'Left wall to right wall', 't-ink', 12, 'start', 700);
    h += R(16, 38, 210, 44, 'f-surf2 s-ink', 8, 'stroke-width="1.4"') + T(26, 60, '16 3 1/2', 't-ink', 18, 'start', 700) + R(98, 47, 1.5, 16, 'f-sel') + T(26, 75, '16\' 3 1/2" = 195 1/2" · matches plan', 't-muted', 7.5, 'start', 500);
    ['1/8', '1/4', '3/8', '1/2', '5/8', '3/4'].forEach((f, i) => { h += btn(16 + i * 35, 88, 31, f, f === '1/2' ? 'f-ink' : 'f-surf s-line', f === '1/2' ? 't-inv' : 't-ink', 14); });
    const keys = ['7', '8', '9', '⌫', '4', '5', '6', 'space', '1', '2', '3', '/', '0', '.', 'C', '= plan'];
    keys.forEach((k, i) => { const c = i % 4, r = Math.floor(i / 4); h += btn(16 + c * 53, 108 + r * 21, 49, k, 'f-surf2 s-line', 't-ink', 18); });
    h += btn(16, 196, 62, 'Cancel', 'f-surf2 s-line') + btn(84, 196, 62, 'Save', 'f-ink', 't-inv') + btn(152, 196, 74, 'Save + next', 'f-acc', 't-accink');
    // where-to-measure picture: across the room
    h += R(238, 38, 108, 84, 'f-surf2 s-line', 8, 'stroke-width="0.8"') + R(248, 48, 88, 56, 'f-room s-ink', 0, 'stroke-width="1.6"') + L(250, 76, 334, 76, 's-sel', 1.6) + arrowHead(334, 76, 0) + arrowHead(250, 76, 180) + T(292, 116, 'wall to wall', 't-muted', 7, 'middle', 600);
    // how it was taped
    h += btn(238, 130, 108, 'Wall to wall', 'f-surf2 s-ink', 't-ink', 22) + R(238, 130, 108, 22, 'f-none s-ink', 5, 'stroke-width="1.6"');
    h += btn(238, 158, 108, 'Baseboard to baseboard', 'f-surf s-line', 't-ink', 22) + T(292, 192, 'on the floor: adds 1"', 't-muted', 7, 'middle', 600);
    h += callout('1', 222, 44) + callout('2', 224, 94) + callout('3', 234, 192) + callout('4', 342, 130);
    return h;
  },
  // the short list: two per room, the ceiling once, one window of each size
  few() {
    let h = topbar() + stage(28.5);
    h += R(40, 50, 200, 120, 'f-room s-ink', 0, 'stroke-width="2.4"');
    h += R(70, 48.7, 30, 2.6, 'f-win') + R(170, 48.7, 30, 2.6, 'f-win') + R(150, 168.7, 34, 3, 'f-room');
    h += L(42, 96, 238, 96, 's-sel', 1.8) + arrowHead(238, 96, 0) + arrowHead(42, 96, 180) + dimLabel(140, 96, '≈ 16\' 3 1/2"', true);
    h += L(110, 52, 110, 168, 's-sel', 1.8) + arrowHead(110, 168, 90) + arrowHead(110, 52, -90) + dimLabel(110, 138, '≈ 14\' 3 1/2"', true);
    h += R(256, 60, 92, 30, 'f-surf s-line', 8, 'stroke-width="0.8"') + P('M266 84v-16h12v16M264 68h16', 's-ink f-none', 1.2) + T(286, 73, 'Ceiling', 't-ink', 8, 'start', 700) + T(286, 84, 'once: 9\' 0"', 't-muted', 7.5, 'start', 500);
    h += R(256, 104, 92, 30, 'f-surf s-line', 8, 'stroke-width="0.8"') + R(266, 110, 10, 18, 'f-win', 1) + T(286, 117, 'Window', 't-ink', 8, 'start', 700) + T(286, 128, 'one of 18', 't-muted', 7.5, 'start', 500);
    h += T(140, 190, 'Two tape measurements a room', 't-ink', 9, 'middle', 700) + T(140, 204, 'closets, doors and positions come from the plan', 't-muted', 7.5, 'middle', 500);
    h += callout('1', 196, 84) + callout('2', 124, 62) + callout('3', 344, 58) + callout('4', 344, 102);
    return h;
  },
  where() {
    let h = topbar() + stage(28.5) + house(30, 50, 300);
    const H = (300 * 30) / 76;
    h += L(31, 50 + H * .78, 30 + 300 * .5 - 1, 50 + H * .78, 's-sel', 2.2) + arrowHead(30 + 300 * .5 - 1, 50 + H * .78, 0) + arrowHead(31, 50 + H * .78, 180);
    h += R(54, 50 + H * .78 - 18, 104, 12, 'f-surf', 3) + T(106, 50 + H * .78 - 9, 'wall to wall, above the baseboard', 't-sel', 7, 'middle', 700);
    h += R(0, 190, 360, 30, 'f-surf s-line', 0, 'stroke-width="0.8" filter="url(#tsh)"') + T(16, 209, 'Left wall to right wall', 't-ink', 9, 'start', 700) + T(250, 209, '19 5 7/8', 't-ink', 11, 'end', 700) + btn(262, 197, 46, 'Save', 'f-ink', 't-inv', 16) + btn(314, 197, 30, '⌃', 'f-surf2 s-line', 't-ink', 16);
    h += callout('1', 30 + 300 * .5 - 14, 50 + H * .78 + 14) + callout('2', 330, 182);
    return h;
  },
  // a measured room moves its wall; the room beside gives up the difference; the outside stays
  stretch() {
    let h = topbar() + stage(28.5);
    h += R(30, 60, 300, 110, 'f-room s-ink', 0, 'stroke-width="2.4"');
    h += L(150, 60, 150, 170, 's-muted', 1.2, 'stroke-dasharray="4 3"') + L(168, 60, 168, 170, 's-ink', 2.2);
    h += P('M152 115h12', 's-sel f-none', 1.6) + arrowHead(166, 115, 0);
    h += R(176, 128, 40, 22, 'f-surf2 s-ink', 3, 'stroke-width="0.8"') + R(158, 128, 40, 22, 'f-none s-muted', 3, 'stroke-width="0.8" stroke-dasharray="3 2"') + P('M200 139h12', 's-sel f-none', 1.2);
    h += L(32, 84, 166, 84, 's-ok', 1.2) + arrowHead(166, 84, 0, 'f-ok') + arrowHead(32, 84, 180, 'f-ok') + dimLabel(99, 84, '10\' 3"', false);
    h += T(99, 104, 'plan said 9\' 9"', 't-muted', 7.5, 'middle', 600) + T(250, 104, 'gives up 6"', 't-muted', 7.5, 'middle', 600);
    h += L(30, 186, 330, 186, 's-ink', 1) + arrowHead(330, 186, 0, 'f-ink') + arrowHead(30, 186, 180, 'f-ink') + R(132, 179, 96, 14, 'f-surf s-ink', 4, 'stroke-width="1"') + T(180, 189, 'outside stays 76\' 0"', 't-ink', 8, 'middle', 700);
    h += callout('1', 99, 68) + callout('2', 168, 50) + callout('3', 226, 130) + callout('4', 240, 186);
    return h;
  },
  items() {
    let h = topbar() + chips([['Status', true], ['Colors'], ['Items', true], ['Electrical'], ['Rulers', true]]) + stage();
    h += R(40, 62, 260, 120, 'f-room s-ink', 0, 'stroke-width="2.2"') + R(110, 96, 90, 34, 'f-surf2 s-sel', 6, 'stroke-width="2"') + T(155, 116, 'Sofa', 't-ink', 9, 'middle', 700);
    h += L(110, 113, 42, 113, 's-sel', 1, 'stroke-dasharray="3 2"') + dimLabel(76, 113, '5\' 7"', false) + L(155, 96, 155, 64, 's-sel', 1, 'stroke-dasharray="3 2"') + dimLabel(155, 80, '2\' 10"', false) + L(155, 130, 155, 180, 's-sel', 1, 'stroke-dasharray="3 2"') + dimLabel(155, 156, '4\' 2"', false);
    h += finger(196, 128) + P('M196 128 h26', 's-sel f-none', 1.4, 'stroke-dasharray="3 3"') + arrowHead(228, 128, 0) + fabs() + ring(326, 176, 24, 24, 12);
    h += callout('1', 316, 172) + callout('2', 230, 116) + callout('3', 92, 98);
    return h;
  },
  pinned() {
    let h = topbar() + chips([['Status', true], ['Colors'], ['Items', true], ['Electrical'], ['Rulers', true]]) + stage();
    h += R(40, 62, 280, 110, 'f-room s-ink', 0, 'stroke-width="2.2"') + R(42, 64, 140, 18, 'f-surf2 s-ink', 2, 'stroke-width="0.8"') + R(110, 106, 90, 30, 'f-surf2 s-ink', 4, 'stroke-width="0.8"') + T(155, 125, 'Island', 't-ink', 9, 'middle', 700);
    const pin = (x, y) => C(x, y - 4, 4.2, 'f-sel') + P(`M${x} ${y}v6`, 's-sel', 1.6);
    h += pin(196, 104) + pin(176, 72) + finger(150, 120);
    h += R(70, 184, 220, 24, 'f-ink', 8) + T(82, 199.5, 'Island is pinned in place', 't-inv', 8.5, 'start', 600) + T(278, 199.5, 'UNPIN', '', 8.5, 'end', 700, 'style="fill:var(--accent)"');
    h += callout('1', 210, 96) + callout('2', 60, 196) + callout('3', 300, 196);
    return h;
  },
  rulers() {
    let h = topbar() + chips([['Status', true], ['Colors'], ['Items', true], ['Electrical'], ['Rulers', true]]) + stage() + house(30, 66, 280) + fabs({ ruler: true });
    h += L(70, 82, 70, 160, 's-sel', 1.8) + C(70, 82, 3, 'f-sel') + C(70, 160, 3, 'f-sel') + dimLabel(70, 121, '9\' 1/2"', false);
    h += P('M150 150 L150 100 L250 100 L250 82', 's-warn f-none', 1.8, 'stroke-dasharray="4 2.5"') + [[150, 150], [150, 100], [250, 100], [250, 82]].map(([x, y]) => C(x, y, 2.6, 'f-warn')).join('') + dimLabel(200, 92, '≈ 18\' 4"', true);
    h += ring(328, 120, 20, 20, 10) + ring(328, 146, 20, 20, 10);
    h += callout('1', 86, 150) + callout('2', 200, 120) + callout('3', 316, 116) + callout('4', 316, 160);
    return h;
  },
  colors() {
    let h = topbar() + chips([['Status'], ['Colors', true], ['Items', true], ['Electrical'], ['Rulers', true]]) + stage() + house(20, 70, 220, { tint: true });
    h += R(252, 60, 98, 130, 'f-surf s-line', 8, 'stroke-width="0.8" filter="url(#tsh)"') + T(260, 74, 'FINISHES', 't-muted', 7, 'start', 700);
    [['#e9e4d8', 'Wall paint'], ['#2a3038', 'Siding'], ['#f4f3ee', 'Trim'], ['#8a6a4c', 'Floor'], ['#3c4a40', 'Cabinets']].forEach(([c, n], i) => { const y = 82 + i * 21; h += `<rect x="260" y="${y}" width="16" height="16" rx="4" style="fill:${c};stroke:var(--line)"/>` + T(282, y + 11, n, 't-ink', 8, 'start', 500); });
    h += ring(56, 32, 40, 13.5, 7) + callout('1', 76, 60) + callout('2', 300, 52);
    return h;
  },
  lists() {
    let h = topbar() + chips([['Status', true], ['Colors'], ['Items', true], ['Electrical'], ['Rulers', true]]) + stage() + house(16, 80, 170);
    h += R(196, 49, 164, 171, 'f-surf s-line', 0, 'stroke-width="0.8" filter="url(#tsh)"') + T(206, 66, 'Kitchen', 't-ink', 11, 'start', 700) + T(206, 78, '3 of 5 checked · $186 to buy', 't-muted', 7, 'start', 500);
    const rows = [['Pantry shelves', 'PROJECT', false], ['Measure the alcove', '', true, 1], ['Buy brackets ×6', 'TO BUY', false, 1], ['Under-cabinet lights', 'IDEA', false], ['Bar stools', 'FURNITURE', true]];
    rows.forEach(([s, tag, done, ind], i) => { const y = 88 + i * 22, x = 206 + (ind ? 10 : 0); h += R(x, y, 9, 9, done ? 'f-ok' : 'f-surf s-ink', 2, 'stroke-width="1"') + (done ? P(`M${x + 2} ${y + 4.5}l2 2 3-4`, 's-inv f-none', 1.4) : '') + T(x + 14, y + 8, s, done ? 't-muted' : 't-ink', 8, 'start', 500) + (tag ? T(352, y + 8, tag, 't-muted', 6, 'end', 700) : ''); });
    h += R(206, 198, 30, 16, 'f-surf2 s-line', 3) + P('M210 210l6-6 4 4 3-3 7 7', 's-muted f-none', 1);
    h += R(186, 96, 10, 34, 'f-surf s-line', 4, 'stroke-width="0.8"') + ring(186, 96, 10, 34, 5);
    h += callout('1', 178, 88) + callout('2', 196, 140) + callout('3', 250, 206);
    return h;
  },
  elec() {
    let h = topbar('elec') + chips([['All circuits', true], ['2', false, CK[0]], ['3', false, CK[1]], ['5', false, CK[2]], ['6', false, CK[3]], ['24', false, CK[4]]]) + stage() + house(30, 62, 300, { thin: true });
    const pts = [[40, 64, 'recept', 4], [110, 64, 'recept', 4], [70, 90, 'light', 2], [130, 90, 'light', 2], [200, 64, 'letter', 3, 'G'], [230, 64, 'letter', 3, 'G'], [216, 92, 'light', 1], [280, 92, 'light', 0], [310, 64, 'recept', 0], [60, 176, 'recept', 4], [160, 176, 'recept', 4], [100, 150, 'light', 2], [250, 150, 'light', 0], [300, 176, 'recept', 0], [150, 120, 'letter', 2, 'S']];
    for (const [x, y, k, c, s] of pts) h += k === 'letter' ? sym.letter(x, y, CK[c], s) : sym[k](x, y, CK[c]);
    h += P('M150 120 Q120 96 100 150 M150 120 Q 110 100 70 90', 'f-none', 1.1, `style="stroke:${CK[2]}" stroke-dasharray="3 2.5"`);
    h += sym.register(90, 172) + sym.register(240, 66);
    h += R(14, 192, 332, 22, 'f-surf s-line', 6, 'stroke-width="0.8"');
    const lg = [['recept', 'Receptacle'], ['letter', 'GFCI', 'G'], ['letter', 'Switch', 'S'], ['light', 'Light'], ['register', 'Floor register']];
    let x = 26; for (const [k, n, s] of lg) { h += k === 'letter' ? sym.letter(x, 203, '#6b7570', s) : k === 'register' ? sym.register(x, 203) : sym[k](x, 203, '#6b7570'); h += T(x + 9, 206, n, 't-ink', 7.5, 'start', 500); x += n.length * 4.2 + 28; }
    h += callout('1', 40, 58) + callout('2', 162, 128) + callout('3', 346, 192);
    return h;
  },
  trace() {
    let h = topbar('elec') + chips([['All circuits'], ['2', false, CK[0]], ['3', false, CK[1]], ['5', false, CK[2]], ['6', false, CK[3]], ['24', true, CK[4]]]) + stage() + house(30, 62, 300, { thin: true });
    const on = [[40, 64], [110, 64], [60, 176], [160, 176], [8 + 30, 120]];
    const off = [[70, 90, 'light'], [130, 90, 'light'], [216, 92, 'light'], [310, 64, 'recept'], [300, 176, 'recept'], [250, 150, 'light']];
    for (const [x, y, k] of off) h += `<g opacity=".25">${sym[k](x, y, '#777')}</g>`;
    h += R(254, 98, 14, 8, 'f-ink', 1) + T(261, 116, 'panel', 't-muted', 6.5, 'middle', 600);
    h += P('M261 102 H160 V176 M160 150 H60 V176 M60 150 V64 H40 M60 64 H110', 'f-none', 2, `style="stroke:${CK[4]}" stroke-dasharray="6 3.5" stroke-linejoin="round"`);
    for (const [x, y] of on) h += sym.recept(x, y, CK[4]);
    h += ring(201, 30, 26, 15, 7);
    h += callout('1', 214, 60) + callout('2', 210, 92) + callout('3', 261, 86);
    return h;
  },
  panel() {
    let h = topbar('elec') + chips([['All circuits', true], ['2', false, CK[0]], ['3', false, CK[1]], ['5', false, CK[2]], ['24', false, CK[4]]]) + stage();
    h += R(14, 58, 120, 64, 'f-room s-ink', 0, 'stroke-width="1.6"') + R(66, 60, 28, 14, 'f-surf2 s-ink', 2, 'stroke-width="0.6"') + T(80, 70, 'Fridge', 't-ink', 6, 'middle', 600) + sym.recept(80, 79, CK[1]) + finger(80, 67);
    h += P('M80 79 V100 H130', 'f-none', 1.6, `style="stroke:${CK[1]}" stroke-dasharray="5 3"`);
    h += panelMini(150, 56, 196, 6, [7], true);
    h += btn(150, 158, 70, 'Move breakers') + btn(226, 158, 70, 'Panel options') + btn(150, 180, 70, 'Add a circuit');
    h += callout('1', 66, 52) + callout('2', 140, 104) + callout('3', 158, 152);
    return h;
  },
  devices() {
    let h = topbar('elec') + stage(28.5) + house(20, 46, 200, { thin: true, noWin: true }) + sym.recept(60, 47.5, CK[4]) + sym.recept(110, 47.5, CK[4]) + sym.recept(170, 47.5, CK[0]) + finger(170, 47.5);
    h += sheet(104, T(16, 124, 'CIRCUIT 24 · 15 A · 120 V · AFCI', 't-muted', 7, 'start', 700) + T(16, 140, 'Receptacles: bedrooms and living room', 't-ink', 11, 'start', 700) + btn(16, 150, 150, 'Add or remove items on the plan', 'f-acc', 't-accink', 17) + T(16, 184, 'Tap one on another circuit: it moves onto circuit 24.', 't-muted', 7.5, 'start', 500) + T(16, 196, 'Tap one already on it: it comes off.', 't-muted', 7.5, 'start', 500));
    h += btn(230, 150, 114, 'Checked at the panel  ✓', 'f-ok', 't-inv', 17);
    h += C(338, 80, 12, 'f-acc') + P('M338 74v12M332 80h12', 's-accink f-none', 2, 'stroke-linecap="round"');
    h += callout('1', 322, 70) + callout('2', 182, 40) + callout('3', 172, 160) + callout('4', 286, 144);
    return h;
  },
  lights() {
    let h = topbar('plan') + chips([['Status', true], ['Colors'], ['Items', true], ['Electrical', true], ['Lights'], ['Rulers', true]]) + stage() + house(16, 64, 190, { thin: true });
    for (const [x, y, k] of [[24, 65.5, 'recept'], [70, 65.5, 'recept'], [130, 65.5, 'recept'], [40, 138, 'recept'], [150, 138, 'recept'], [196, 100, 'recept']]) h += sym[k](x, y, '#B45309');
    h += sym.letter(88, 100, '#B45309', 'S') + sym.letter(160, 92, '#B45309', 'S') + sym.register(60, 128) + sym.register(120, 72);
    // a wall inside: outlet under the window
    h += R(220, 60, 128, 120, 'f-room s-ink', 0, 'stroke-width="1.2"') + R(254, 70, 40, 84, 'f-win', 1) + R(250, 66, 48, 92, 'f-none s-line', 2, 'stroke-width="3"');
    h += R(268, 163, 9, 12, 'f-surf', 1.5, 'style="stroke:#B45309" stroke-width="1"') + L(220, 180, 348, 180, 's-ink', 1.6);
    h += L(310, 175, 310, 180, 's-sel', 1) + L(305, 163, 320, 163, 's-sel', 1, 'stroke-dasharray="2 2"') + T(314, 196, 'one height', 't-sel', 7.5, 'middle', 700) + T(314, 206, 'under the windows', 't-sel', 7.5, 'middle', 700);
    h += ring(188, 32, 34, 13.5, 7);
    h += callout('1', 166, 60) + callout('2', 205, 60) + callout('3', 330, 168);
    return h;
  },
  saved() {
    let h = topbar() + stage(28.5) + house(30, 60, 300) + fabs();
    h += R(80, 150, 200, 28, 'f-ink', 8) + P('M94 164l4 4 8-8', 's-acc f-none', 2) + T(114, 168, 'Saved on this phone', 't-inv', 9, 'start', 600);
    h += ring(8, 186, 44, 20, 6) + callout('1', 180, 140) + callout('2', 64, 182);
    return h;
  },
  backup() {
    let h = topbar() + stage(28.5) + house(40, 62, 250) + R(0, 28.5, 360, 191.5, '', 0, 'style="fill:rgba(10,16,13,.3)"');
    h += R(60, 38, 240, 176, 'f-surf', 12, 'filter="url(#tsh)"');
    const rows = [['Export picture (PNG)', 'The current plan, elevation, 3D or electrical view'], ['Export data file', 'Everything, with list photos'], ['Import a file', 'Adds to yours; nothing is changed or removed'], ['Design updates', 'Changes pushed to the project'], ['Snapshots', 'Restore an earlier version']];
    rows.forEach(([a, b], i) => { const y = 46 + i * 33; h += R(72, y, 216, 0.7, 'f-line') + T(76, y + 14, a, 't-ink', 8.5, 'start', 600) + T(76, y + 25, b, 't-muted', 6.8, 'start', 500); });
    h += ring(70, 82, 220, 60, 5) + ring(70, 148, 220, 60, 5);
    h += callout('1', 296, 96) + callout('2', 296, 162);
    return h;
  },
};

/* ---------- the chapters ---------- */
// lines: [callout number or '', text]. go: a button that closes the guide and shows the real thing.
const CHAPTERS = [
  { id: 'around', title: 'Getting around', steps: [
    { art: 'views', title: 'Four views of one house', lines: [['1', 'Plan: the floor plan from above.'], ['2', 'Elevation: one wall straight on, from inside a room or from outside.'], ['3', '3D: the whole house to turn and look into.'], ['4', 'Electric: outlets, switches, lights, circuits and the panel.']], tip: 'Change a number in one view and every view redraws.' },
    { art: 'move', title: 'Move around', lines: [['1', 'Drag with one finger to slide the drawing.'], ['2', 'Pinch to zoom in and out.'], ['3', 'Double-tap a room to zoom in on just that room. The House chip goes back to the whole house.'], ['4', 'Fit brings the whole house (or room) back into view.']], tip: 'In 3D, drag to turn the model and use two fingers to slide it.' },
    { art: 'details', title: 'Tap anything for its details', lines: [['1', 'Tap a wall, window, door, room or item.'], ['2', 'Its details slide up. Drag the handle up for more, down to see the drawing.'], ['3', 'Close them with ×, or tap empty floor.']] },
    { art: 'bar', title: 'The chips under the tabs', lines: [['1', 'The chips change with the view: wall pickers in Elevation, the Status and Colors views on the Plan, Siding, Roof and Sizes in 3D, and what to show (items, electrical, rulers).'], ['2', 'Undo and redo any change.']] },
  ] },
  { id: 'measure', title: 'Measuring', steps: [
    { art: 'few', title: 'Only a few measurements', lines: [['1', 'Each room: its length, wall to wall…'], ['2', '…and its width.'], ['3', 'The ceiling height, once for the whole house.'], ['4', 'One window of each size; the rest of that size follow it.']], tip: 'About 30 in all. Closets, doors and window positions come from the plan, which is close enough for planning; measure any of them only if you want to check.' },
    { art: 'unverified', title: '≈ means not measured yet', lines: [['1', 'Every number starts from the plans. Those show with ≈, in italics, with a dashed edge.'], ['2', 'A number you taped shows plain.'], ['3', 'The counter at the top right counts the key measurements.']] },
    { art: 'next', title: 'Let it lead you', lines: [['1', 'Menu → Measure next walks you through the key measurements, room by room.'], ['2', 'Or tap the counter for the list.']], go: { label: 'Measure next', fn: (app) => app.measureNext() } },
    { art: 'where', title: 'Where to put the tape', lines: [['1', 'The line to tape shows in orange: wall to wall, just above the baseboard, along a line clear of counters and built-ins.'], ['2', 'Shrink the keypad to a slim bar to see the whole drawing while you measure.']] },
    { art: 'keypad', title: 'Typing a measurement', lines: [['1', 'No units or quote marks: feet, space, inches, space, fraction. 16 3 1/2 and 195 1/2 are the same length.'], ['2', 'Tap a fraction instead of typing it.'], ['3', 'Save + next goes straight to the next key measurement.'], ['4', 'Say how you taped it: wall to wall above the baseboard, or on the floor between baseboards (1" is added for them).']] },
    { art: 'stretch', title: 'The plan stretches to fit', lines: [['1', 'A room that measures longer than the plan…'], ['2', '…moves its wall, and the room beside it gives up the difference.'], ['3', 'Furniture and fixtures between the walls move with them.'], ['4', 'The outside of the house stays put.']], tip: 'A room\'s details show how far each measurement was from the plan. Measure any wall, door or window too if you want a closer check.' },
  ] },
  { id: 'plan', title: 'Planning', steps: [
    { art: 'items', title: 'Add and place items', lines: [['1', '+ adds furniture, shelving and storage, cabinets, appliances or window coverings by size.'], ['2', 'Drag it; it snaps to walls and other items and stops at them.'], ['3', 'The gaps to the walls update as you drag. Tap a gap to type the exact distance.']], tip: 'In its details, Center on wall puts it in the middle of the wall space it is in: between a doorway and the corner, not the whole side of the room.', go: { label: 'Show the plan', fn: (app) => { app.sel = null; app.setView('plan'); } } },
    { art: 'pinned', title: 'Pinned items stay put', lines: [['1', 'Cabinets, the island, built-ins and every outlet, switch, light and vent start pinned, so a stray drag cannot move them.'], ['2', 'Try to drag one and a message says so.'], ['3', 'Unpin it there, or in its details, when you do want to move it.']], tip: 'Items you add start unpinned. You can still measure a pinned item.' },
    { art: 'rulers', title: 'Rulers and spans', lines: [['1', 'A ruler: tap a start and an end, or press, drag and let go. Ends stick to walls, corners, windows and items.'], ['2', 'A span adds up several legs: tap each turn, then Finish.'], ['3', 'The ruler button.'], ['4', 'The span button.']], tip: 'Rulers work on the plan, on an elevation (heights and diagonals) and in 3D.' },
    { art: 'colors', title: 'Colors and finishes', lines: [['1', 'The Colors chip paints the plan in your finishes.'], ['2', 'Menu → Finishes and colors keeps the paint and materials. Change one and every wall, door or cabinet that uses it changes.']], tip: 'Pick a color by hex, from a photo, or with the eyedropper.' },
    { art: 'lists', title: 'Lists and notes', lines: [['1', 'Lists for the whole house, each room and each space: to dos, things to buy, projects with steps.'], ['2', 'Open the drawer with the tab at the right edge.'], ['3', 'Add photos, links, quantities and prices; point a line at a window, door or item.']], go: { label: 'Open the lists', fn: (app) => app.openLists() } },
  ] },
  { id: 'elec', title: 'Electrical', steps: [
    { art: 'elec', title: 'The Electric view', lines: [['1', 'Every circuit has a color and a chip. All circuits shows everything.'], ['2', 'Dashed lines show which switch runs which lights.'], ['3', 'The symbols: receptacle, GFCI, switch, light, floor register.']], go: { label: 'Open the Electric view', fn: (app) => { app.sel = null; app.setView('elec'); } } },
    { art: 'trace', title: 'Trace a circuit', lines: [['1', 'Tap a circuit chip (or a breaker).'], ['2', 'Its devices stand out and the rest fade.'], ['3', 'An estimated cable route runs from the panel, with its length and voltage drop in the details.']] },
    { art: 'panel', title: 'The main panel', lines: [['1', 'Pick anything: an outlet, a switch, an appliance, a room.'], ['2', 'The breakers it is tied to light up on the panel, and its wiring shows on the plan.'], ['3', 'Move breakers to match your panel door. Panel options choose what each breaker shows and what lights up.']], go: { label: 'Show the panel', fn: (app) => { const pn = app.p.objects.find((o) => o.dev === 'panel'); app.setView('elec'); app.select(pn ? 'ob:' + pn.id : null, { fit: true }); } } },
    { art: 'devices', title: 'Add, move and check devices', lines: [['1', '+ in the Electric view adds a device; it rides along the nearest wall.'], ['2', 'Tap a device to set its circuit, height and load.'], ['3', 'From a circuit, add or remove items by tapping them on the plan.'], ['4', 'Mark circuits checked at the panel, and devices checked on site, as you confirm them.']], tip: 'Everything starts as read from the factory drawing.' },
    { art: 'lights', title: 'Outlets without the lights', lines: [['1', 'On the Plan, Elevation or 3D, the Electrical chip shows outlets, switches and vents.'], ['2', 'Turn Lights off to hide the lights, fans and ceiling alarms.'], ['3', 'Wall receptacles share one height, just under the windows. Set it once in the Electric view.']] },
  ] },
  { id: 'safe', title: 'Saving and sharing', steps: [
    { art: 'saved', title: 'It saves as you go', lines: [['1', 'Everything stays on this phone and works with no signal. Snapshots are kept automatically.'], ['2', 'Undo and redo any change.']] },
    { art: 'backup', title: 'Back up, share, update', lines: [['1', 'Export a picture of any view, or a data file to back up or move to another device. Importing a file adds to yours and never changes what you have.'], ['2', 'Design updates bring in changes from the project. They never overwrite a measured or locked value. Snapshots restore an earlier version.']], go: { label: 'Open the menu', fn: (app) => import('./sheets.js').then((s) => s.openMenu(app)) } },
  ] },
];
const STEPS = CHAPTERS.flatMap((ch, ci) => ch.steps.map((s, si) => Object.assign({ ch, ci, si }, s)));
export const tourSteps = () => STEPS;
export const tourArt = (k) => frame(ART[k](), k);

/* ---------- the sheet ---------- */
const save = (i) => { try { localStorage.setItem(KEY, String(i)); } catch (e) { /* private mode */ } };
const saved = () => { try { const n = parseInt(localStorage.getItem(KEY), 10); return isFinite(n) && n > 0 && n < STEPS.length ? n : 0; } catch (e) { return 0; } };

function indexHtml() {
  const at = saved();
  let h = `<div class="tour-intro"><p>A short walk through measureMe, with pictures. About five minutes; open any part on its own.</p>
    <div class="row-btns"><button class="btn accent" data-t="go" data-i="0">Start the guide</button>${at ? `<button class="btn" data-t="go" data-i="${at}">Pick up at “${esc(STEPS[at].title)}”</button>` : ''}</div></div><div class="tour-grid">`;
  CHAPTERS.forEach((ch, ci) => {
    const first = STEPS.findIndex((s) => s.ci === ci);
    h += `<button class="tour-card" data-t="go" data-i="${first}"><span class="tour-thumb">${frame(ART[ch.steps[0].art](), ch.title)}</span><span class="tour-ct"><b>${ci + 1}. ${esc(ch.title)}</b><small>${ch.steps.map((s) => esc(s.title)).join(' · ')}</small></span></button>`;
  });
  return h + '</div>';
}
function stepHtml(i) {
  const s = STEPS[i], ch = s.ch, n = ch.steps.length;
  const last = i === STEPS.length - 1, endOfCh = s.si === n - 1;
  const nextLabel = last ? 'Done' : endOfCh ? `Next: ${STEPS[i + 1].ch.title}` : 'Next';
  return `<div class="tour-step">
    <div class="tour-top"><button class="chip" data-t="index">‹ Contents</button><span class="tour-where">${s.ci + 1}. ${esc(ch.title)} · ${s.si + 1} of ${n}</span></div>
    <div class="tour-prog" aria-hidden="true">${CHAPTERS.map((c, ci) => `<span class="${ci < s.ci ? 'done' : ci === s.ci ? 'cur' : ''}">${c.steps.map((_, k) => `<i class="${ci < s.ci || (ci === s.ci && k <= s.si) ? 'on' : ''}${ci === s.ci && k === s.si ? ' now' : ''}"></i>`).join('')}</span>`).join('')}</div>
    <div class="tour-art" data-swipe>${frame(ART[s.art](), s.title)}</div>
    <h3 class="tour-title">${esc(s.title)}</h3>
    <ol class="tour-lines">${s.lines.map(([k, txt]) => `<li>${k ? `<span class="tour-num">${k}</span>` : '<span></span>'}<span>${esc(txt)}</span></li>`).join('')}</ol>
    ${s.tip ? `<p class="note tour-tip">${esc(s.tip)}</p>` : ''}
    <div class="tour-nav"><button class="btn" data-t="prev" ${i === 0 ? 'disabled' : ''}>Back</button>${s.go ? `<button class="btn" data-t="try">${esc(s.go.label)}</button>` : '<span></span>'}<button class="btn accent" data-t="next">${esc(nextLabel)}</button></div>
    <p class="tour-count">Step ${i + 1} of ${STEPS.length}</p></div>`;
}

export function openTour(app, start = null) {
  const w = document.createElement('div');
  w.className = 'modal tour';
  w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', 'Guide');
  w.innerHTML = `<div class="modal-card"><div class="modal-head"><div><h2>How measureMe works</h2><p>Guide</p></div><button class="icon-btn" data-x aria-label="Close the guide">${XI}</button></div><div data-body></div></div>`;
  document.getElementById('modals').appendChild(w);
  const body = w.querySelector('[data-body]'), card = w.querySelector('.modal-card');
  let cur = null;
  const show = (i) => {
    cur = i;
    body.innerHTML = i == null ? indexHtml() : stepHtml(i);
    w.querySelector('.modal-head p').textContent = i == null ? `${CHAPTERS.length} parts · ${STEPS.length} steps` : 'Guide';
    if (i != null) save(i);
    card.scrollTop = 0;
    const f = body.querySelector(i == null ? '[data-t="go"]' : '[data-t="next"]');
    if (f) f.focus({ preventScroll: true });
  };
  const close = () => { w.remove(); document.removeEventListener('keydown', onKey); };
  const go = (d) => {
    if (cur == null) return;
    const j = cur + d;
    if (j >= STEPS.length) { save(0); close(); app.toast('Guide finished. It is in the menu whenever you want it.'); return; }
    if (j >= 0) show(j);
  };
  function onKey(e) {
    if (!w.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight' && cur != null) { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft' && cur != null) { e.preventDefault(); go(-1); }
  }
  document.addEventListener('keydown', onKey);
  w.addEventListener('click', (e) => {
    if (e.target === w || e.target.closest('[data-x]')) { close(); return; }
    const b = e.target.closest('[data-t]');
    if (!b) return;
    const t = b.dataset.t;
    if (t === 'go') show(+b.dataset.i);
    else if (t === 'index') show(null);
    else if (t === 'next') go(1);
    else if (t === 'prev') go(-1);
    else if (t === 'try') { const s = STEPS[cur]; close(); s.go.fn(app); }
  });
  // swipe the picture to turn the page
  let sx = null, sy = 0;
  w.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-swipe]')) { sx = e.clientX; sy = e.clientY; } });
  w.addEventListener('pointerup', (e) => {
    if (sx == null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  });
  show(start);
  return w;
}
