// Lists: check-off notes for each room or space (and the whole house), nested to any depth.
// Items are stored flat with a parent link so they merge, export and update cleanly.
// Pure module (runs in Node).
//
// item: { id, space, parent, order, text, done, doneAt, tag, qty, cost, images: [mediaId],
//         links: [{ url, title }], ref, collapsed, created, updated }
// space: 'house' (whole house, general), a room id, 'outside', or 'elec' (the Electrical list).

export const LISTS_SCHEMA = 'measureme-lists/1';
export const TAGS = [
  { id: 'todo', label: 'To do' },
  { id: 'buy', label: 'To buy' },
  { id: 'furniture', label: 'Furniture' },
  { id: 'project', label: 'Project' },
  { id: 'addition', label: 'Addition' },
  { id: 'mod', label: 'Modification' },
  { id: 'custom', label: 'Customization' },
  { id: 'idea', label: 'Idea' },
];
export const tagLabel = (id) => (TAGS.find((t) => t.id === id) || { label: '' }).label;

export function spaces(p) {
  return [{ id: 'house', name: 'Whole house' }, ...(p.rooms || []).map((r) => ({ id: r.id, name: r.name })), { id: 'outside', name: 'Outside' }, { id: 'elec', name: 'Electrical' }];
}
export const spaceName = (p, id) => (spaces(p).find((s) => s.id === id) || { name: id }).name;
export const newListId = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const now = () => new Date().toISOString();

export function ensureLists(p) { p.lists = Array.isArray(p.lists) ? p.lists : []; return p.lists; }
export const byId = (p, id) => (p.lists || []).find((x) => x.id === id) || null;

export function kids(p, parent, space) {
  return (p.lists || []).filter((x) => (parent ? x.parent === parent : !x.parent && x.space === space)).sort((a, b) => a.order - b.order);
}
export function descendants(p, id) {
  const out = [];
  const walk = (pid) => { for (const c of (p.lists || []).filter((x) => x.parent === pid)) { out.push(c); walk(c.id); } };
  walk(id);
  return out;
}
export function ancestors(p, id) {
  const out = [];
  let it = byId(p, id);
  while (it && it.parent) { it = byId(p, it.parent); if (it) out.push(it); }
  return out;
}
function renumber(p, parent, space) { kids(p, parent, space).forEach((x, i) => { x.order = i + 1; }); }

// Normalize an item from anywhere (UI, update file, another device).
export function makeItem(init = {}) {
  const t = now();
  return {
    id: init.id || newListId(), space: init.space || 'house', parent: init.parent || null, order: typeof init.order === 'number' ? init.order : 1e9,
    text: String(init.text || ''), done: !!init.done, doneAt: init.doneAt || null, tag: init.tag || null,
    qty: typeof init.qty === 'number' ? init.qty : null, cost: typeof init.cost === 'number' ? init.cost : null,
    images: Array.isArray(init.images) ? init.images.slice() : [],
    links: Array.isArray(init.links) ? init.links.map((l) => ({ url: normalizeUrl(l.url) || '', title: l.title || '' })).filter((l) => l.url) : [],
    ref: init.ref || null, collapsed: !!init.collapsed, created: init.created || t, updated: init.updated || t,
  };
}

// Insert after a sibling (or at the end of a parent's children, or of a space).
export function insertItem(p, init, opt = {}) {
  ensureLists(p);
  const parent = opt.parent !== undefined ? opt.parent : init.parent || null;
  const space = parent ? byId(p, parent).space : opt.space || init.space || 'house';
  const it = makeItem(Object.assign({}, init, { parent, space }));
  const sibs = kids(p, parent, space);
  const at = opt.after ? sibs.findIndex((x) => x.id === opt.after) : -1;
  it.order = at >= 0 ? sibs[at].order + 0.5 : sibs.length ? sibs[sibs.length - 1].order + 1 : 1;
  p.lists.push(it);
  renumber(p, parent, space);
  return it;
}
export function touchItem(it) { it.updated = now(); }

export function setDone(p, id, done) {
  const it = byId(p, id);
  if (!it) return;
  const t = now();
  it.done = !!done; it.doneAt = done ? t : null; it.updated = t;
  // checking off a project checks off its steps
  if (done) for (const d of descendants(p, id)) if (!d.done) { d.done = true; d.doneAt = t; d.updated = t; }
}
export function indent(p, id) {
  const it = byId(p, id);
  if (!it) return false;
  const sibs = kids(p, it.parent, it.space);
  const i = sibs.findIndex((x) => x.id === id);
  if (i <= 0) return false;
  const np = sibs[i - 1];
  const last = kids(p, np.id);
  const old = it.parent;
  it.parent = np.id; it.order = last.length ? last[last.length - 1].order + 1 : 1; np.collapsed = false;
  renumber(p, old, it.space); renumber(p, np.id, it.space); touchItem(it);
  return true;
}
export function outdent(p, id) {
  const it = byId(p, id);
  if (!it || !it.parent) return false;
  const par = byId(p, it.parent);
  const old = it.parent;
  it.parent = par.parent; it.order = par.order + 0.5;
  renumber(p, it.parent, it.space); renumber(p, old, it.space); touchItem(it);
  return true;
}
export function move(p, id, dir) {
  const it = byId(p, id);
  if (!it) return false;
  const sibs = kids(p, it.parent, it.space);
  const i = sibs.findIndex((x) => x.id === id), j = i + dir;
  if (j < 0 || j >= sibs.length) return false;
  [sibs[i].order, sibs[j].order] = [sibs[j].order, sibs[i].order];
  renumber(p, it.parent, it.space); touchItem(it);
  return true;
}
export function moveToSpace(p, id, space) {
  const it = byId(p, id);
  if (!it || (it.space === space && !it.parent)) return false;
  const old = { parent: it.parent, space: it.space };
  const tail = kids(p, null, space);
  it.parent = null; it.space = space; it.order = tail.length ? tail[tail.length - 1].order + 1 : 1;
  for (const d of descendants(p, id)) d.space = space;
  renumber(p, old.parent, old.space); touchItem(it);
  return true;
}
export function removeItem(p, id) {
  const it = byId(p, id);
  if (!it) return [];
  const gone = [it, ...descendants(p, id)];
  const ids = new Set(gone.map((x) => x.id));
  p.lists = p.lists.filter((x) => !ids.has(x.id));
  renumber(p, it.parent, it.space);
  return gone;
}
export function duplicate(p, id) {
  const it = byId(p, id);
  if (!it) return null;
  const copy = insertItem(p, Object.assign({}, it, { id: null, done: false, doneAt: null, created: null, updated: null }), { after: id, parent: it.parent, space: it.space });
  const cloneKids = (from, to) => { for (const c of kids(p, from)) { const n = insertItem(p, Object.assign({}, c, { id: null, done: false, doneAt: null, created: null, updated: null }), { parent: to }); cloneKids(c.id, n.id); } };
  cloneKids(id, copy.id);
  return copy;
}

export function progress(p, id) {
  const d = descendants(p, id);
  return { done: d.filter((x) => x.done).length, total: d.length };
}
export function spaceStats(p, space) {
  const all = (p.lists || []).filter((x) => x.space === space);
  const buy = all.filter((x) => x.tag === 'buy' && !x.done);
  const cost = buy.reduce((s, x) => s + (x.cost || 0) * (x.qty || 1), 0);
  return { total: all.length, done: all.filter((x) => x.done).length, open: all.filter((x) => !x.done).length, buy: buy.length, cost, priced: buy.filter((x) => x.cost != null).length };
}
export function mediaIds(lists) {
  const s = new Set();
  for (const x of lists || []) for (const id of x.images || []) s.add(id);
  return s;
}

// Bring in items from another device or file. New ids are added; an item that already exists
// takes the incoming copy only if that copy was edited later.
export function mergeLists(p, incoming) {
  ensureLists(p);
  let added = 0, updated = 0;
  const known = new Set(spaces(p).map((s) => s.id));
  for (const raw of incoming || []) {
    if (!raw || !raw.id) continue;
    const it = makeItem(raw);
    if (!known.has(it.space)) it.space = 'house';
    const cur = byId(p, it.id);
    if (!cur) { p.lists.push(it); added++; }
    else if ((it.updated || '') > (cur.updated || '')) { Object.assign(cur, it); updated++; }
  }
  // parents that did not come along
  for (const x of p.lists) if (x.parent && !byId(p, x.parent)) x.parent = null;
  const seen = new Set();
  for (const x of p.lists) { const k = (x.parent || '') + '|' + x.space; if (!seen.has(k)) { seen.add(k); renumber(p, x.parent, x.space); } }
  return { added, updated };
}

// Links: only web, mail and phone links are kept.
export function normalizeUrl(s) {
  let u = String(s || '').trim();
  if (!u) return null;
  if (/^(mailto:|tel:)/i.test(u)) return u;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u.replace(/^\/+/, '');
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; }
}
export function linkLabel(l) {
  if (l.title) return l.title;
  try { const x = new URL(l.url); return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname.replace(/\/$/, '').slice(0, 24) : ''); } catch (e) { return l.url; }
}
export function fmtMoney(v) {
  if (v == null || isNaN(v)) return '';
  return '$' + (Math.round(v * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
}
// Plain text, for copying into a message or a shopping app.
export function listsText(p, spaceIds) {
  const lines = [];
  for (const sp of spaceIds) {
    const top = kids(p, null, sp);
    if (!top.length) continue;
    lines.push(spaceName(p, sp).toUpperCase());
    const walk = (items, lvl) => {
      for (const it of items) {
        const extra = [it.tag ? tagLabel(it.tag) : '', it.qty ? `×${it.qty}` : '', it.cost != null ? fmtMoney(it.cost) : ''].filter(Boolean).join(' ');
        lines.push(`${'  '.repeat(lvl)}${it.done ? '[x]' : '[ ]'} ${it.text}${extra ? ` (${extra})` : ''}${it.images.length ? ` [${it.images.length} photo${it.images.length > 1 ? 's' : ''}]` : ''}`);
        for (const l of it.links) lines.push(`${'  '.repeat(lvl + 1)}${l.title ? l.title + ': ' : ''}${l.url}`);
        walk(kids(p, it.id), lvl + 1);
      }
    };
    walk(top, 0);
    lines.push('');
  }
  return lines.join('\n').trim();
}
