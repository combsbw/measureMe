// Lists drawer: check-off notes for the whole house and for each room or space, nested to any
// depth (projects with steps, things to buy, furniture, ideas), with photos and web links on lines.
// Slides in from the right. Opens on the room you are in, or on the whole house split by space.
import * as m from './model.js';
import * as L from './listmodel.js';
import * as media from './media.js';

let app = null, el = null, scrim = null, tab = null;
const FOLD_KEY = 'measureme.lists.fold';
const S = {
  open: false, scope: 'all', follow: true, seenRoom: null, tag: '', hideDone: false, q: '', search: false,
  edit: null, // { id } or { draft: { space, parent, after, ref, tag } }
  tagPick: false, order: [],
  fold: new Set((() => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || '[]'); } catch (e) { return []; } })()),
  secFold: new Set(),
};
const saveFold = () => { try { localStorage.setItem(FOLD_KEY, JSON.stringify([...S.fold])); } catch (e) { /* private mode */ } };

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const I = (d, cls = 'ic') => `<svg viewBox="0 0 24 24" class="${cls}" aria-hidden="true">${d}</svg>`;
const IC = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-9 8"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  sub: '<path d="M6 4v8a3 3 0 0 0 3 3h10M15 11l4 4-4 4"/>',
  indent: '<path d="M4 6h16M10 12h10M10 18h10M4 10l3 2-3 2"/>', outdent: '<path d="M4 6h16M10 12h10M10 18h10M7 10l-3 2 3 2"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  chev: '<path d="M9 6l6 6-6 6"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  list: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17"/>',
  item: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>', save: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
};
const TAG_COLORS = { todo: 'var(--ink)', buy: 'var(--accent)', furniture: 'var(--door)', project: 'var(--win)', addition: 'var(--ok)', mod: 'var(--sel)', custom: 'var(--idoor)', idea: 'var(--warn)' };

/* ======================= setup ======================= */
export function initLists(a) {
  app = a;
  scrim = document.createElement('div'); scrim.className = 'drawer-scrim';
  el = document.createElement('aside'); el.className = 'drawer'; el.setAttribute('aria-label', 'Lists'); el.setAttribute('aria-hidden', 'true'); el.inert = true;
  tab = document.createElement('button'); tab.className = 'lists-tab'; tab.id = 'btnLists'; tab.setAttribute('aria-label', 'Lists and notes');
  document.body.append(scrim, el);
  document.getElementById('stage').appendChild(tab);
  tab.addEventListener('click', () => (S.open ? closeLists() : openLists()));
  scrim.addEventListener('click', () => closeLists());
  el.addEventListener('click', onClick);
  el.addEventListener('keydown', onKey);
  el.addEventListener('input', (e) => { if (e.target.matches('.li-input')) autosize(e.target); if (e.target.matches('[data-q]')) { S.q = e.target.value; renderBody(); } });
  el.addEventListener('change', onChange);
  el.addEventListener('paste', onPaste);
  el.addEventListener('focusout', (e) => { if (e.target.matches('.li-input')) setTimeout(() => { if (S.edit && !el.contains(document.activeElement)) commitText(); }, 0); });
  // toolbar buttons keep the keyboard up
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-t]') && !e.target.closest('label')) e.preventDefault(); });
  el.addEventListener('dragover', (e) => { if (e.target.closest('.li') && [...(e.dataTransfer.items || [])].some((i) => i.kind === 'file')) { e.preventDefault(); e.target.closest('.li').classList.add('drop'); } });
  el.addEventListener('dragleave', (e) => { const r = e.target.closest && e.target.closest('.li'); if (r) r.classList.remove('drop'); });
  el.addEventListener('drop', onDrop);
  // swipe the header to the right to close
  let x0 = null;
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('.dr-head') && !e.target.closest('button')) x0 = e.clientX; });
  el.addEventListener('pointerup', (e) => { if (x0 != null && e.clientX - x0 > 60) closeLists(); x0 = null; });
  updateTab();
}
export const listsOpen = () => S.open;
export function openLists(opt = {}) {
  if (!el) return;
  const room = app.room;
  S.scope = opt.space || (room ? room : S.open ? S.scope : 'all');
  S.follow = !opt.space || opt.space === room; S.seenRoom = room;
  S.open = true;
  el.classList.add('open'); scrim.classList.add('on'); el.setAttribute('aria-hidden', 'false'); el.inert = false;
  document.body.classList.add('lists-open');
  tab.classList.add('on');
  S.edit = null; S.tagPick = false;
  if (opt.focusId) {
    // make sure the line can be seen: open its parents and its space, clear filters
    for (const x of [L.byId(app.p, opt.focusId), ...L.ancestors(app.p, opt.focusId)]) if (x) { S.fold.delete(x.id); S.secFold.delete(x.space); }
    S.tag = ''; S.q = ''; S.hideDone = false;
  }
  if (opt.add) { S.edit = { draft: { space: S.scope === 'all' ? 'house' : S.scope, parent: null, after: lastTop(S.scope === 'all' ? 'house' : S.scope), ref: opt.ref || null } }; }
  render();
  if (opt.add) focusEditor();
  else if (opt.focusId) { const r = el.querySelector(`[data-id="${opt.focusId}"]`); if (r) { r.scrollIntoView({ block: 'center' }); r.classList.add('flash'); } }
}
export function closeLists() {
  if (!el || !S.open) return;
  if (S.edit) { commitText(); dropIfEmpty(); }
  S.open = false; S.edit = null; S.tagPick = false;
  // hand focus back to the tab so keys like L work on the plan again
  if (el.contains(document.activeElement)) tab.focus({ preventScroll: true });
  document.body.classList.remove('lists-open');
  el.classList.remove('open'); scrim.classList.remove('on'); el.setAttribute('aria-hidden', 'true'); el.inert = true;
  tab.classList.remove('on');
  updateTab();
}
// called after every app render: keep the drawer in step unless a line is being typed
export function refreshLists() {
  updateTab();
  if (!S.open) return;
  // the drawer follows the room you open on the plan, until you pick a space in it yourself
  if (app.room !== S.seenRoom) { S.seenRoom = app.room; if (S.follow && !S.edit && app.room) S.scope = app.room; }
  if (!S.edit) render();
}
function updateTab() {
  if (!tab || !app.p) return;
  const lists = app.p.lists || [];
  const sp = app.room;
  const open = lists.filter((x) => !x.done && (!sp || x.space === sp)).length;
  tab.innerHTML = I(IC.list) + (open ? `<b>${open > 99 ? '99+' : open}</b>` : '');
  tab.title = sp ? `Lists: ${L.spaceName(app.p, sp)}` : 'Lists';
  tab.hidden = false;
}

/* ======================= rendering ======================= */
const lastTop = (space) => { const k = L.kids(app.p, null, space); return k.length ? k[k.length - 1].id : null; };
function shownSpaces() {
  const p = app.p, all = L.spaces(p);
  if (S.scope !== 'all') return all.filter((s) => s.id === S.scope);
  const used = new Set((p.lists || []).map((x) => x.space));
  return all.filter((s) => s.id === 'house' || used.has(s.id));
}
function render() {
  const p = app.p;
  L.ensureLists(p);
  const prevScroll = el.querySelector('.dr-body') ? el.querySelector('.dr-body').scrollTop : 0;
  const openCount = p.lists.filter((x) => !x.done && (S.scope === 'all' || x.space === S.scope)).length;
  const title = S.scope === 'all' ? 'Lists' : L.spaceName(p, S.scope);
  const sp = L.spaces(p);
  const counts = new Map();
  for (const x of p.lists) if (!x.done) counts.set(x.space, (counts.get(x.space) || 0) + 1);
  let h = `<header class="dr-head"><div class="dr-title"><div class="eyebrow">${S.scope === 'all' ? 'Whole house, by space' : 'Notes and lists'}</div><h2>${esc(title)}</h2>
      <p>${openCount} open${S.scope === 'all' ? '' : ' here'}</p></div>
      <button class="icon-btn" data-a="search" aria-label="Search lists" aria-pressed="${S.search}">${I(IC.search)}</button>
      <button class="icon-btn" data-a="menu" aria-label="List options">${I(IC.more)}</button>
      <button class="icon-btn" data-a="close" aria-label="Close lists">${I(IC.x)}</button></header>`;
  // where: whole house, the room you are in, or any space
  h += `<div class="dr-scope">`;
  h += `<button class="chip" data-a="scope" data-space="all" aria-pressed="${S.scope === 'all'}">Whole house</button>`;
  if (app.room && app.room !== S.scope) h += `<button class="chip" data-a="scope" data-space="${esc(app.room)}">${esc(L.spaceName(p, app.room))}</button>`;
  if (S.scope !== 'all') h += `<button class="chip" aria-pressed="true" data-a="scope" data-space="${esc(S.scope)}">${esc(L.spaceName(p, S.scope))}</button>`;
  h += `<label class="chip dr-pick">${I(IC.chev, 'ic rot90')}<select data-pick aria-label="Go to a room or space"><option value="">Room or space…</option>${sp.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${counts.get(s.id) ? ` (${counts.get(s.id)})` : ''}</option>`).join('')}</select></label>`;
  h += `</div>`;
  if (S.search) h += `<div class="dr-search"><input type="search" data-q placeholder="Search lines and links" value="${esc(S.q)}" aria-label="Search lists" enterkeyhint="search"></div>`;
  h += `<div class="dr-filters"><button class="chip" data-a="tagf" data-tag="" aria-pressed="${!S.tag}">All</button>${L.TAGS.map((t) => `<button class="chip" data-a="tagf" data-tag="${t.id}" aria-pressed="${S.tag === t.id}"><i class="tdot" style="background:${TAG_COLORS[t.id]}"></i>${t.label}</button>`).join('')}
    <button class="chip" data-a="hidedone" aria-pressed="${S.hideDone}">Hide checked</button></div>`;
  h += `<div class="dr-body"></div>`;
  el.innerHTML = h;
  renderBody();
  el.querySelector('.dr-body').scrollTop = prevScroll;
}
function visibleSet(p) {
  const filtering = S.tag || S.q.trim() || S.hideDone;
  if (!filtering) return null;
  const q = S.q.trim().toLowerCase();
  const hit = (x) => (!S.tag || x.tag === S.tag) && (!q || x.text.toLowerCase().includes(q) || x.links.some((l) => (l.url + ' ' + l.title).toLowerCase().includes(q)));
  const out = new Set();
  for (const x of p.lists) {
    if (S.hideDone && x.done && L.descendants(p, x.id).every((d) => d.done)) continue;
    if (!hit(x)) continue;
    out.add(x.id);
    for (const a of L.ancestors(p, x.id)) out.add(a.id);
    if (S.tag || q) for (const d of L.descendants(p, x.id)) if (!(S.hideDone && d.done)) out.add(d.id);
  }
  return out;
}
function renderBody() {
  const p = app.p, body = el.querySelector('.dr-body');
  const vis = visibleSet(p);
  S.order = [];
  let h = '';
  for (const s of shownSpaces()) h += sectionHtml(s, vis);
  if (S.scope === 'all') {
    const rest = L.spaces(p).filter((s) => !shownSpaces().some((x) => x.id === s.id));
    if (rest.length) h += `<div class="dr-start"><label>Start a list for <select data-start aria-label="Start a list for a room or space"><option value="">a room or space…</option>${rest.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label></div>`;
  } else {
    h += `<div class="dr-start"><button class="btn small" data-a="scope" data-space="all">${I(IC.left)} Whole house</button></div>`;
  }
  body.innerHTML = h;
  hydrateThumbs(body);
  const ta = body.querySelector('.li-input');
  if (ta) autosize(ta);
}
function sectionHtml(s, vis) {
  const p = app.p;
  const st = L.spaceStats(p, s.id);
  const folded = S.scope === 'all' && S.secFold.has(s.id);
  const stat = [st.total ? `${st.done} of ${st.total} checked` : 'Nothing yet', st.buy ? `${st.buy} to buy${st.priced ? ` · ${st.priced < st.buy ? 'at least ' : ''}${L.fmtMoney(st.cost)}` : ''}` : ''].filter(Boolean).join(' · ');
  let h = `<section class="ls-sec" data-space="${esc(s.id)}">`;
  if (S.scope === 'all') h += `<div class="ls-head"><button class="ls-fold" data-a="secfold" data-space="${esc(s.id)}" aria-expanded="${!folded}" aria-label="${folded ? 'Show' : 'Hide'} ${esc(s.name)}">${I(IC.chev)}</button>
      <button class="ls-name" data-a="scope" data-space="${esc(s.id)}">${esc(s.name)}</button><span class="ls-stat">${esc(stat)}</span></div>`;
  else h += `<div class="ls-head solo"><span class="ls-stat">${esc(stat)}</span></div>`;
  if (!folded) {
    h += `<div class="ls-items">${rowsHtml(null, s.id, 0, vis)}</div>`;
    const d = S.edit && S.edit.draft;
    if (!(d && !d.parent && d.space === s.id && d.after === lastTop(s.id))) h += `<button class="ls-add" data-a="add" data-space="${esc(s.id)}">${I(IC.plus)}<span>Add a line${S.scope === 'all' ? ' to ' + esc(s.name) : ''}</span></button>`;
  }
  return h + '</section>';
}
function rowsHtml(parent, space, lvl, vis) {
  const p = app.p;
  let h = '';
  const list = L.kids(p, parent, space);
  const d = S.edit && S.edit.draft;
  if (d && (d.parent || null) === parent && (parent || d.space === space) && !d.after) h += draftHtml(d, lvl);
  for (const it of list) {
    if (vis && !vis.has(it.id)) continue;
    h += rowHtml(it, lvl, vis);
    if (d && (d.parent || null) === parent && d.after === it.id) h += draftHtml(d, lvl);
  }
  return h;
}
function linkify(text) {
  return esc(text).replace(/\b((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)\]'"])/gi, (u) => {
    const href = L.normalizeUrl(u.replace(/&amp;/g, '&'));
    return href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${u}</a>` : u;
  });
}
function rowHtml(it, lvl, vis) {
  const p = app.p;
  const kids = L.kids(p, it.id);
  const editing = S.edit && S.edit.id === it.id;
  const folded = S.fold.has(it.id) && !vis;
  S.order.push(it.id);
  const pr = kids.length ? L.progress(p, it.id) : null;
  let h = `<div class="li${it.done ? ' done' : ''}${editing ? ' editing' : ''}" data-id="${it.id}" style="--lvl:${Math.min(lvl, 6)}">`;
  h += kids.length ? `<button class="li-fold" data-a="fold" aria-expanded="${!folded}" aria-label="${folded ? 'Show' : 'Hide'} steps">${I(IC.chev)}</button>` : '<span class="li-fold"></span>';
  h += `<button class="li-chk" data-a="done" role="checkbox" aria-checked="${it.done}" aria-label="${it.done ? 'Uncheck' : 'Check off'}">${I(IC.check)}</button>`;
  h += `<div class="li-main">`;
  h += editing ? editorHtml(it.text) : `<div class="li-text" data-a="edit">${it.text ? linkify(it.text) : '<span class="li-ph">Tap to write</span>'}</div>`;
  h += metaHtml(it, pr);
  h += mediaHtml(it, editing);
  if (editing) h += toolsHtml(it);
  h += `</div>`;
  if (!editing) h += `<button class="li-more" data-a="more" aria-label="More for this line">${I(IC.more)}</button>`;
  h += `</div>`;
  if (kids.length && !folded) h += rowsHtml(it.id, it.space, lvl + 1, vis);
  return h;
}
function draftHtml(d, lvl) {
  return `<div class="li editing draft" data-draft="1" style="--lvl:${Math.min(lvl, 6)}"><span class="li-fold"></span><span class="li-chk ghost"></span>
    <div class="li-main">${editorHtml('')}${d.ref || d.tag ? metaHtml({ ref: d.ref, tag: d.tag, images: [], links: [] }, null) : ''}${toolsHtml(null)}</div></div>`;
}
const editorHtml = (text) => `<textarea class="li-input" rows="1" placeholder="Type a line. Return adds the next." aria-label="Line text" enterkeyhint="next">${esc(text)}</textarea>`;
function refName(ref) {
  const it = m.getItem(app.p, ref);
  if (!it) return null;
  return it.name || it.id;
}
function metaHtml(it, pr) {
  const bits = [];
  if (it.tag) bits.push(`<span class="li-tagchip"><i class="tdot" style="background:${TAG_COLORS[it.tag] || 'var(--muted)'}"></i>${esc(L.tagLabel(it.tag))}</span>`);
  if (it.qty != null || it.cost != null) bits.push(`<span class="li-price">${it.qty != null ? `${it.qty} ×` : ''}${it.cost != null ? ' ' + L.fmtMoney(it.cost) : ''}${it.qty > 1 && it.cost != null ? ` = ${L.fmtMoney(it.qty * it.cost)}` : ''}</span>`);
  if (pr) bits.push(`<span class="li-prog${pr.done === pr.total ? ' all' : ''}">${pr.done}/${pr.total} steps</span>`);
  if (it.ref) { const nm = refName(it.ref); if (nm) bits.push(`<button class="li-ref" data-a="ref" data-ref="${esc(it.ref)}">${I(IC.item)}${esc(nm)}</button>`); }
  return bits.length ? `<div class="li-meta">${bits.join('')}</div>` : '';
}
function mediaHtml(it, editing) {
  if (!it.images.length && !it.links.length) return '';
  let h = '<div class="li-media">';
  it.images.forEach((mid, i) => {
    const t = media.thumbOf(mid);
    h += `<span class="li-thumbwrap"><button class="li-thumb${t ? '' : ' ph'}" data-a="img" data-mid="${esc(mid)}" data-i="${i}" aria-label="Open photo ${i + 1}">${t ? `<img src="${t}" alt="">` : ''}</button>${editing ? `<button class="li-x" data-t="rmimg" data-i="${i}" aria-label="Remove photo">${I(IC.x)}</button>` : ''}</span>`;
  });
  it.links.forEach((l, i) => {
    h += `<span class="li-linkwrap"><a class="li-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.url)}">${I(IC.link)}<span>${esc(L.linkLabel(l))}</span></a>${editing ? `<button class="li-x" data-t="rmlink" data-i="${i}" aria-label="Remove link">${I(IC.x)}</button>` : ''}</span>`;
  });
  return h + '</div>';
}
function toolsHtml(it) {
  const T = (t, ic, lbl) => `<button class="li-tool" data-t="${t}" aria-label="${lbl}">${I(ic)}<span>${lbl}</span></button>`;
  let h = '<div class="li-tools">';
  h += T('sub', IC.sub, 'Step');
  h += `<label class="li-tool" data-t="photo" aria-label="Add photo"><input type="file" accept="image/*" multiple hidden class="li-file">${I(IC.photo)}<span>Photo</span></label>`;
  h += T('link', IC.link, 'Link') + T('tag', IC.tag, 'Tag') + T('outdent', IC.outdent, 'Out') + T('indent', IC.indent, 'In') + T('up', IC.up, 'Up') + T('down', IC.down, 'Down');
  if (it) h += T('more', IC.more, 'More');
  h += `<button class="li-tool ok" data-t="ok" aria-label="Done editing">${I(IC.check)}<span>Done</span></button></div>`;
  if (S.tagPick) {
    const cur = it ? it.tag : S.edit && S.edit.draft && S.edit.draft.tag;
    h += `<div class="li-tags">${L.TAGS.map((t) => `<button class="chip" data-t="settag" data-tag="${t.id}" aria-pressed="${cur === t.id}"><i class="tdot" style="background:${TAG_COLORS[t.id]}"></i>${t.label}</button>`).join('')}<button class="chip" data-t="settag" data-tag="" aria-pressed="${!cur}">No tag</button></div>`;
  }
  return h;
}
async function hydrateThumbs(root) {
  const ids = [...root.querySelectorAll('.li-thumb.ph')].map((b) => b.dataset.mid);
  if (!ids.length) return;
  try { await media.warmThumbs(ids); } catch (e) { return; }
  for (const b of root.querySelectorAll('.li-thumb.ph')) { const t = media.thumbOf(b.dataset.mid); if (t) { b.classList.remove('ph'); b.innerHTML = '<img src="' + t + '" alt="">'; } else b.classList.add('missing'); }
}
function autosize(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 220) + 'px'; }
function focusEditor() {
  const ta = el.querySelector('.li-input');
  if (!ta) return;
  ta.focus({ preventScroll: true });
  const n = ta.value.length; ta.setSelectionRange(n, n);
  autosize(ta);
  ta.closest('.li').scrollIntoView({ block: 'nearest' });
}

/* ======================= editing ======================= */
const editingItem = () => (S.edit && S.edit.id ? L.byId(app.p, S.edit.id) : null);
function commitText() {
  const ta = el.querySelector('.li-input');
  if (!ta || !S.edit) return null;
  const text = ta.value.replace(/\s+$/, '');
  if (S.edit.draft) {
    if (!text.trim()) return null;
    return materialize(text);
  }
  const it = editingItem();
  if (!it) return null;
  if (it.text !== text) app.commit('Edit list line', (pp) => { const x = L.byId(pp, it.id); x.text = text; L.touchItem(x); });
  return it.id;
}
function materialize(text) {
  const d = S.edit.draft;
  let id = null;
  app.commit('Add list line', (pp) => { id = L.insertItem(pp, { text, ref: d.ref, tag: d.tag }, { parent: d.parent, space: d.space, after: d.after }).id; });
  S.edit = { id };
  return id;
}
// for actions that need the line to exist (photo, link, step on a new line)
function ensureReal() {
  if (!S.edit) return null;
  if (S.edit.draft) { const ta = el.querySelector('.li-input'); return materialize(ta ? ta.value.replace(/\s+$/, '') : ''); }
  return commitText();
}
function dropIfEmpty() {
  const it = editingItem();
  if (it && !it.text.trim() && !it.images.length && !it.links.length && !L.kids(app.p, it.id).length) app.commit('Remove empty line', (pp) => { L.removeItem(pp, it.id); });
}
function finishEdit() {
  commitText(); dropIfEmpty();
  S.edit = null; S.tagPick = false;
  render();
}
function startEdit(id) {
  if (S.edit) { commitText(); if (S.edit.id !== id) dropIfEmpty(); }
  S.edit = { id }; S.tagPick = false;
  render(); focusEditor();
}
function startDraft(d) {
  if (S.edit) { commitText(); }
  S.edit = { draft: d }; S.tagPick = false;
  render(); focusEditor();
}
function rerenderEditing() { render(); focusEditor(); }

function onKey(e) {
  if (!e.target.matches('.li-input')) {
    if (e.key === 'Escape' && !document.querySelector('.modal, .lightbox')) closeLists();
    return;
  }
  if (e.isComposing) return;
  const ta = e.target;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const empty = !ta.value.trim();
    if (S.edit.draft && empty) { finishEdit(); return; }
    const id = commitText();
    const it = id && L.byId(app.p, id);
    if (!it) { finishEdit(); return; }
    startDraft({ space: it.space, parent: it.parent, after: it.id });
  } else if (e.key === 'Escape') { e.preventDefault(); finishEdit(); }
  else if (e.key === 'Tab') { e.preventDefault(); tool(e.shiftKey ? 'outdent' : 'indent'); }
  else if (e.key === 'Backspace' && !ta.value && ta.selectionStart === 0) {
    e.preventDefault();
    const prev = prevVisible();
    if (S.edit.draft) { S.edit = null; if (prev) startEdit(prev); else render(); return; }
    const it = editingItem();
    if (it && !it.images.length && !it.links.length && !L.kids(app.p, it.id).length) {
      app.commit('Remove list line', (pp) => { L.removeItem(pp, it.id); });
      S.edit = null;
      if (prev && prev !== it.id) startEdit(prev); else render();
    }
  } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); tool(e.key === 'ArrowUp' ? 'up' : 'down'); }
  else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); const id = ensureReal(); if (id) { const it = L.byId(app.p, id); app.commit(it.done ? 'Uncheck' : 'Check off', (pp) => L.setDone(pp, id, !it.done)); rerenderEditing(); } }
}
function prevVisible() {
  const cur = S.edit && S.edit.id;
  const rows = [...el.querySelectorAll('.li')];
  const i = rows.findIndex((r) => (cur ? r.dataset.id === cur : r.dataset.draft));
  for (let j = i - 1; j >= 0; j--) if (rows[j].dataset.id) return rows[j].dataset.id;
  return null;
}

// toolbar actions on the line being edited
function tool(t, btn) {
  const p = app.p;
  if (t === 'ok') { finishEdit(); return; }
  if (t === 'tag') { S.tagPick = !S.tagPick; commitText(); rerenderEditing(); return; }
  if (t === 'settag') {
    const tag = btn.dataset.tag || null;
    if (S.edit.draft && !el.querySelector('.li-input').value.trim()) { S.edit.draft.tag = tag; S.tagPick = false; rerenderEditing(); return; }
    const id = ensureReal();
    app.commit('Tag list line', (pp) => { const x = L.byId(pp, id); x.tag = tag; L.touchItem(x); });
    S.tagPick = false; rerenderEditing(); return;
  }
  if (t === 'link') { const id = ensureReal(); linkDialog(id); return; }
  if (t === 'more') { const id = ensureReal(); if (id) itemSheet(id); return; }
  if (t === 'rmimg' || t === 'rmlink') {
    const id = S.edit && S.edit.id, i = +btn.dataset.i;
    if (!id) return;
    commitText();
    app.commit(t === 'rmimg' ? 'Remove photo' : 'Remove link', (pp) => { const x = L.byId(pp, id); (t === 'rmimg' ? x.images : x.links).splice(i, 1); L.touchItem(x); });
    rerenderEditing(); return;
  }
  const id = ensureReal();
  if (!id) return;
  const it = L.byId(p, id);
  if (t === 'sub') { S.edit = null; startDraft({ space: it.space, parent: it.id, after: lastChild(it.id) }); S.fold.delete(it.id); saveFold(); return; }
  const ops = { indent: L.indent, outdent: L.outdent, up: (pp, x) => L.move(pp, x, -1), down: (pp, x) => L.move(pp, x, 1) };
  if (ops[t]) {
    let okk = false;
    app.commit({ indent: 'Indent line', outdent: 'Outdent line', up: 'Move line up', down: 'Move line down' }[t], (pp) => { okk = ops[t](pp, id); });
    if (!okk) app.toast({ indent: 'Nothing above to nest under', outdent: 'Already at the top level', up: 'Already first', down: 'Already last' }[t]);
    rerenderEditing();
  }
}
const lastChild = (id) => { const k = L.kids(app.p, id); return k.length ? k[k.length - 1].id : null; };

/* ======================= clicks ======================= */
function onClick(e) {
  const tb = e.target.closest('[data-t]');
  if (tb && el.contains(tb)) { if (tb.dataset.t !== 'photo') { e.preventDefault(); tool(tb.dataset.t, tb); } return; }
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const a = b.dataset.a, row = b.closest('.li'), id = row && row.dataset.id;
  if (a === 'close') closeLists();
  else if (a === 'menu') { if (S.edit) finishEdit(); drawerMenu(); }
  else if (a === 'search') { S.search = !S.search; if (!S.search) S.q = ''; render(); const q = el.querySelector('[data-q]'); if (q) q.focus(); }
  else if (a === 'scope') { if (S.edit) { commitText(); dropIfEmpty(); S.edit = null; } S.scope = b.dataset.space; S.follow = S.scope === app.room; render(); el.querySelector('.dr-body').scrollTop = 0; }
  else if (a === 'tagf') { S.tag = b.dataset.tag; render(); }
  else if (a === 'hidedone') { S.hideDone = !S.hideDone; render(); }
  else if (a === 'secfold') { const s = b.dataset.space; if (S.secFold.has(s)) S.secFold.delete(s); else S.secFold.add(s); render(); }
  else if (a === 'add') { const s = b.dataset.space; S.secFold.delete(s); startDraft({ space: s, parent: null, after: lastTop(s), tag: S.tag || null }); }
  else if (a === 'edit') { if (e.target.closest('a')) return; startEdit(id); }
  else if (a === 'done') {
    if (S.edit) { commitText(); if (S.edit.id !== id) { dropIfEmpty(); S.edit = null; } }
    const it = L.byId(app.p, id);
    if (it) app.commit(it.done ? 'Uncheck' : 'Check off', (pp) => L.setDone(pp, id, !it.done));
    if (S.edit) rerenderEditing(); else render();
  } else if (a === 'fold') { if (S.fold.has(id)) S.fold.delete(id); else S.fold.add(id); saveFold(); if (S.edit) commitText(); render(); }
  else if (a === 'more') { if (S.edit) finishEdit(); itemSheet(id); }
  else if (a === 'img') { const it = L.byId(app.p, id); if (it) lightbox(it.id, +b.dataset.i); }
  else if (a === 'ref') {
    const ref = b.dataset.ref;
    if (window.innerWidth < 960) closeLists();
    app.select(ref, { fit: true });
  }
}
async function onChange(e) {
  const t = e.target;
  if (t.matches('[data-pick]')) { if (t.value) { if (S.edit) { commitText(); dropIfEmpty(); S.edit = null; } S.scope = t.value; S.follow = S.scope === app.room; render(); } return; }
  if (t.matches('[data-start]')) { if (t.value) { S.scope = t.value; S.follow = S.scope === app.room; S.edit = null; render(); startDraft({ space: t.value, parent: null, after: null }); } return; }
  if (t.matches('.li-file')) {
    const files = [...t.files].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(f.name));
    t.value = '';
    if (!files.length) return;
    const id = ensureReal();
    await addImagesTo(id, files);
  }
}
async function addImagesTo(id, files) {
  if (!id) return;
  const ids = [];
  app.toast(files.length > 1 ? `Adding ${files.length} photos…` : 'Adding photo…');
  for (const f of files) { try { ids.push(await media.addImage(f)); } catch (er) { app.toast('Could not read ' + (f.name || 'that image')); } }
  if (!ids.length) return;
  app.commit(ids.length > 1 ? 'Add photos' : 'Add photo', (pp) => { const x = L.byId(pp, id); if (x) { x.images.push(...ids); L.touchItem(x); } });
  app.toast(ids.length > 1 ? `${ids.length} photos added` : 'Photo added');
  if (S.edit && S.edit.id === id) rerenderEditing(); else render();
}
async function onPaste(e) {
  if (!e.target.matches('.li-input')) return;
  const files = [...(e.clipboardData && e.clipboardData.files || [])].filter((f) => /^image\//.test(f.type));
  if (!files.length) return;
  e.preventDefault();
  const id = ensureReal();
  await addImagesTo(id, files);
}
async function onDrop(e) {
  const row = e.target.closest('.li');
  if (!row) return;
  e.preventDefault();
  row.classList.remove('drop');
  const files = [...(e.dataTransfer.files || [])].filter((f) => /^image\//.test(f.type));
  const url = e.dataTransfer.getData('text/uri-list') || '';
  let id = row.dataset.id;
  if (!id && row.dataset.draft) id = ensureReal();
  if (files.length) await addImagesTo(id, files);
  else if (url && L.normalizeUrl(url.split('\n')[0])) { const u = L.normalizeUrl(url.split('\n')[0]); app.commit('Add link', (pp) => { const x = L.byId(pp, id); x.links.push({ url: u, title: '' }); L.touchItem(x); }); render(); }
}

/* ======================= dialogs ======================= */
function modal(title, body, sub = '') {
  const w = document.createElement('div');
  w.className = 'modal';
  w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', title);
  w.innerHTML = `<div class="modal-card"><div class="modal-head"><div><h2>${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}</div><button class="icon-btn" data-x aria-label="Close">${I(IC.x)}</button></div><div data-body>${body}</div></div>`;
  document.getElementById('modals').appendChild(w);
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-x]')) w.remove(); });
  return w;
}
function linkDialog(id) {
  if (!id) return;
  const w = modal('Add a link', `<label class="field"><span>Web address</span><input type="url" data-url placeholder="https://" inputmode="url" autocomplete="off" autocapitalize="off"></label>
    <label class="field"><span>Label (optional)</span><input type="text" data-title placeholder="For example: Blinds, 36 x 80"></label>
    <div class="row-btns" style="margin-top:12px">${navigator.clipboard && navigator.clipboard.readText ? '<button class="btn" data-paste>Paste</button>' : ''}<button class="btn primary" data-save>Add link</button></div>`);
  const u = w.querySelector('[data-url]');
  setTimeout(() => u.focus(), 50);
  const save = () => {
    const url = L.normalizeUrl(u.value);
    if (!url) { u.setCustomValidity('Enter a web address, for example homedepot.com/…'); u.reportValidity(); return; }
    const title = w.querySelector('[data-title]').value.trim();
    app.commit('Add link', (pp) => { const x = L.byId(pp, id); x.links.push({ url, title }); L.touchItem(x); });
    w.remove();
    if (S.edit && S.edit.id === id) render(); else render();
  };
  u.addEventListener('input', () => u.setCustomValidity(''));
  w.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
  w.querySelector('[data-save]').addEventListener('click', save);
  const ps = w.querySelector('[data-paste]');
  if (ps) ps.addEventListener('click', async () => { try { u.value = (await navigator.clipboard.readText()).trim(); u.focus(); } catch (e) { app.toast('Paste is not allowed here. Long-press the box instead.'); } });
}
// items in or around a space that a line can point at
function refsFor(space) {
  const p = app.p, out = [];
  if (space === 'elec') {
    // circuits, then the panel and devices people most often note
    for (const c of (p.circuits || []).slice().sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }))) out.push(['ci:' + c.id, `Circuit ${c.id} · ${c.name}`]);
    for (const o of p.objects) if (o.dev && ['panel', 'jbox', 'r240', 'thermostat'].includes(o.dev)) out.push(['ob:' + o.id, o.name]);
    return out;
  }
  if (space === 'house' || space === 'outside') {
    out.push(['house', 'House']);
    if (space === 'outside') for (const o of p.openings) out.push(['op:' + o.id, o.name]);
    for (const s of p.structures || []) out.push(['st:' + s.id, s.name]);
    return out;
  }
  const sc = app.scene, r = sc.rooms.find((x) => x.item.id === space);
  out.push(['rm:' + space, (r && r.item.name) || space]);
  for (const o of p.objects) if (o.room === space && !o.dev) out.push(['ob:' + o.id, o.name]);
  if (r) {
    const seen = new Set();
    for (const e of r.g.edges) for (const ho of m.holesOnEdge(sc, e, sc.M.ext)) if (!seen.has(ho.ref)) { seen.add(ho.ref); const it = m.getItem(p, ho.ref); if (it) out.push([ho.ref, it.name]); }
  }
  return out;
}
function itemSheet(id) {
  const p = app.p, it = L.byId(p, id);
  if (!it) return;
  const kids = L.kids(p, id);
  const refs = refsFor(it.space);
  const body = `<div class="li-sheet"><div class="fgrid">
      <label class="field"><span>Quantity</span><input type="number" inputmode="decimal" min="0" step="any" data-f="qty" value="${it.qty ?? ''}" placeholder="1"></label>
      <label class="field"><span>Cost each ($)</span><input type="number" inputmode="decimal" min="0" step="0.01" data-f="cost" value="${it.cost ?? ''}" placeholder="0.00"></label></div>
    <div class="sec"><h3>Tag</h3><div class="chips">${L.TAGS.map((t) => `<button class="chip" data-tag="${t.id}" aria-pressed="${it.tag === t.id}"><i class="tdot" style="background:${TAG_COLORS[t.id]}"></i>${t.label}</button>`).join('')}<button class="chip" data-tag="" aria-pressed="${!it.tag}">No tag</button></div></div>
    <label class="field"><span>Room or space</span><select data-f="space">${L.spaces(p).map((s) => `<option value="${esc(s.id)}" ${s.id === it.space ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    <label class="field"><span>About this item</span><select data-f="ref"><option value="">Nothing in particular</option>${refs.map(([r, n]) => `<option value="${esc(r)}" ${r === it.ref ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <div class="row-btns" style="margin-top:14px">
      <button class="btn" data-do="sub">${I(IC.sub)} Add a step</button>
      <label class="btn"><input type="file" accept="image/*" multiple hidden data-do="photo">${I(IC.photo)} Add photo</label>
      <button class="btn" data-do="link">${I(IC.link)} Add link</button>
      ${kids.length ? `<button class="btn" data-do="checkall">Check all steps</button><button class="btn" data-do="uncheckall">Uncheck all steps</button>` : ''}
      <button class="btn" data-do="dup">Duplicate</button>
      <button class="btn danger" data-do="del">${I(IC.trash)} Delete${kids.length ? ` with ${L.descendants(p, id).length} step${L.descendants(p, id).length > 1 ? 's' : ''}` : ''}</button>
    </div>
    <p class="note">Added ${new Date(it.created).toLocaleDateString()}${it.updated !== it.created ? ` · changed ${new Date(it.updated).toLocaleDateString()}` : ''}${it.done && it.doneAt ? ` · checked ${new Date(it.doneAt).toLocaleDateString()}` : ''}</p></div>`;
  const w = modal(it.text ? (it.text.length > 48 ? it.text.slice(0, 46) + '…' : it.text) : 'Line', body, esc(L.spaceName(p, it.space)));
  const num = (v) => (v === '' || v == null ? null : Math.max(0, parseFloat(v)));
  w.addEventListener('change', async (e) => {
    const f = e.target.dataset.f;
    if (f === 'qty' || f === 'cost') { const v = num(e.target.value); app.commit(f === 'qty' ? 'Quantity' : 'Cost', (pp) => { const x = L.byId(pp, id); x[f] = Number.isFinite(v) ? v : null; L.touchItem(x); }); render(); }
    else if (f === 'space') { app.commit('Move to ' + L.spaceName(p, e.target.value), (pp) => L.moveToSpace(pp, id, e.target.value)); w.remove(); render(); app.toast('Moved to ' + L.spaceName(app.p, e.target.value)); }
    else if (f === 'ref') { app.commit('Point line at an item', (pp) => { const x = L.byId(pp, id); x.ref = e.target.value || null; L.touchItem(x); }); render(); }
    else if (e.target.dataset.do === 'photo') { const files = [...e.target.files]; w.remove(); await addImagesTo(id, files); }
  });
  w.addEventListener('click', async (e) => {
    const tg = e.target.closest('[data-tag]');
    if (tg) { const tag = tg.dataset.tag || null; app.commit('Tag list line', (pp) => { const x = L.byId(pp, id); x.tag = tag; L.touchItem(x); }); w.querySelectorAll('[data-tag]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.tag || null) === tag))); render(); return; }
    const d = e.target.closest('[data-do]');
    if (!d || d.dataset.do === 'photo') return;
    const k = d.dataset.do;
    if (k === 'sub') { w.remove(); S.fold.delete(id); saveFold(); startDraft({ space: it.space, parent: id, after: lastChild(id) }); }
    else if (k === 'link') { w.remove(); linkDialog(id); }
    else if (k === 'checkall' || k === 'uncheckall') { app.commit(k === 'checkall' ? 'Check all steps' : 'Uncheck all steps', (pp) => { for (const x of [L.byId(pp, id), ...L.descendants(pp, id)]) { x.done = k === 'checkall'; x.doneAt = x.done ? new Date().toISOString() : null; L.touchItem(x); } }); w.remove(); render(); }
    else if (k === 'dup') { let nid; app.commit('Duplicate line', (pp) => { nid = L.duplicate(pp, id).id; }); w.remove(); render(); }
    else if (k === 'del') {
      const n = 1 + L.descendants(p, id).length;
      app.commit(n > 1 ? `Delete ${n} lines` : 'Delete line', (pp) => { L.removeItem(pp, id); });
      w.remove(); render();
      app.toast(n > 1 ? `Deleted ${n} lines` : 'Line deleted', 'Undo', () => app.doUndo());
    }
  });
}

/* ======================= photos, full size ======================= */
async function lightbox(itemId, start) {
  const it = L.byId(app.p, itemId);
  if (!it || !it.images.length) return;
  let i = Math.max(0, Math.min(start, it.images.length - 1));
  const w = document.createElement('div');
  w.className = 'lightbox'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', 'Photo');
  w.innerHTML = `<div class="lb-top"><span class="lb-cap"></span><button class="icon-btn" data-lb="save" aria-label="Save photo">${I(IC.save)}</button><button class="icon-btn" data-lb="rm" aria-label="Remove photo from this line">${I(IC.trash)}</button><button class="icon-btn" data-lb="x" aria-label="Close">${I(IC.x)}</button></div>
    <div class="lb-stage"><img alt=""></div>
    <button class="lb-nav prev" data-lb="prev" aria-label="Previous photo">${I(IC.left)}</button><button class="lb-nav next" data-lb="next" aria-label="Next photo">${I(IC.right)}</button>`;
  document.getElementById('modals').appendChild(w);
  const img = w.querySelector('img'), stage = w.querySelector('.lb-stage'), cap = w.querySelector('.lb-cap');
  let z = { s: 1, x: 0, y: 0 }, cur = null;
  const apply = () => { img.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`; };
  const show = async () => {
    const ids = L.byId(app.p, itemId).images;
    if (!ids.length) { w.remove(); return; }
    i = (i + ids.length) % ids.length;
    z = { s: 1, x: 0, y: 0 }; apply();
    const mid = ids[i];
    img.src = media.thumbOf(mid) || '';
    w.querySelectorAll('.lb-nav').forEach((b) => { b.hidden = ids.length < 2; });
    cur = await media.mediaInfo(mid);
    if (ids[i] !== mid) return;
    if (cur) { img.src = cur.data; cap.textContent = `${ids.length > 1 ? `${i + 1} of ${ids.length} · ` : ''}${cur.w} × ${cur.h}`; }
    else cap.textContent = 'This photo is not on this device. Import the file it came with.';
  };
  const close = () => { w.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') { i--; show(); } else if (e.key === 'ArrowRight') { i++; show(); } };
  document.addEventListener('keydown', key);
  w.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-lb]');
    if (!b) { if (e.target === w || e.target === stage) close(); return; }
    const k = b.dataset.lb;
    if (k === 'x') close();
    else if (k === 'prev') { i--; show(); } else if (k === 'next') { i++; show(); }
    else if (k === 'save' && cur) saveImage(cur);
    else if (k === 'rm') {
      const mid = L.byId(app.p, itemId).images[i];
      app.commit('Remove photo', (pp) => { const x = L.byId(pp, itemId); x.images = x.images.filter((v) => v !== mid); L.touchItem(x); });
      render(); app.toast('Photo removed from the line', 'Undo', () => app.doUndo());
      show();
    }
  });
  // pinch, drag, double tap, wheel
  const pts = new Map();
  let base = null, lastTap = 0, swipe = null;
  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, c] = [...pts.values()]; base = { d: Math.hypot(a[0] - c[0], a[1] - c[1]), s: z.s }; }
    else { swipe = { x: e.clientX, y: e.clientY, zx: z.x, zy: z.y, t: Date.now() }; }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && base) { const [a, c] = [...pts.values()]; z.s = Math.max(1, Math.min(6, base.s * Math.hypot(a[0] - c[0], a[1] - c[1]) / base.d)); apply(); }
    else if (swipe && z.s > 1) { z.x = swipe.zx + e.clientX - swipe.x; z.y = swipe.zy + e.clientY - swipe.y; apply(); }
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) base = null;
    if (!swipe || pts.size) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    if (z.s === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) { i += dx < 0 ? 1 : -1; show(); }
    else if (Math.hypot(dx, dy) < 8) {
      if (Date.now() - lastTap < 300) { z = z.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }; apply(); lastTap = 0; } else lastTap = Date.now();
    }
    if (z.s === 1) { z.x = 0; z.y = 0; apply(); }
    swipe = null;
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => { e.preventDefault(); z.s = Math.max(1, Math.min(6, z.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); if (z.s === 1) { z.x = 0; z.y = 0; } apply(); }, { passive: false });
  show();
}
async function saveImage(rec) {
  const name = (rec.name || 'photo').replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '').trim() || 'photo';
  try {
    const blob = await (await fetch(rec.data)).blob();
    const file = new File([blob], name + '.jpg', { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  } catch (e) { if (e && e.name !== 'AbortError') app.toast('Could not save the photo'); }
}

/* ======================= export, import ======================= */
const scopeSpaces = () => (S.scope === 'all' ? L.spaces(app.p).map((s) => s.id) : [S.scope]);
const scopeItems = () => { const ids = new Set(scopeSpaces()); return (app.p.lists || []).filter((x) => ids.has(x.space)); };
function drawerMenu() {
  const items = scopeItems();
  const nDone = items.filter((x) => x.done).length;
  const where = S.scope === 'all' ? 'every space' : L.spaceName(app.p, S.scope);
  const w = modal('List options', [
    ['copy', 'Copy as text', `Checkboxes, steps and links from ${esc(where)}, for a message or notes app`],
    ['page', 'Save as a web page', 'One file with the photos and links that opens anywhere'],
    ['file', 'Export a lists file', 'For another device or person. Photos and links included'],
    ['import', 'Add lists from a file', 'A lists file or a measureMe data file. Adds to what you have'],
    ['expand', 'Show all steps', ''],
    ['collapse', 'Hide all steps', ''],
    ...(nDone ? [['clear', `Delete ${nDone} checked line${nDone > 1 ? 's' : ''}`, `In ${esc(where)}`]] : []),
  ].map(([k, l, s]) => `<button class="list-item" data-k="${k}"><span></span><span>${esc(l)}${s ? `<small>${s}</small>` : ''}</span><span></span></button>`).join(''));
  w.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    w.remove();
    const k = b.dataset.k;
    if (k === 'copy') {
      const txt = L.listsText(app.p, scopeSpaces());
      try { await navigator.clipboard.writeText(txt); app.toast('Copied'); } catch (er) { textDialog(txt); }
    } else if (k === 'page') savePage();
    else if (k === 'file') exportListsFile();
    else if (k === 'import') importListsFile();
    else if (k === 'expand') { for (const x of items) S.fold.delete(x.id); saveFold(); render(); }
    else if (k === 'collapse') { for (const x of items) if (L.kids(app.p, x.id).length) S.fold.add(x.id); saveFold(); render(); }
    else if (k === 'clear') {
      app.commit('Delete checked lines', (pp) => { for (const x of scopeItems().filter((y) => y.done)) if (L.byId(pp, x.id) && L.descendants(pp, x.id).every((d) => d.done)) L.removeItem(pp, x.id); });
      render(); app.toast('Checked lines deleted', 'Undo', () => app.doUndo());
    }
  });
}
function textDialog(txt) {
  const w = modal('Copy this text', `<textarea class="fld-area" rows="12" readonly>${esc(txt)}</textarea>`);
  const ta = w.querySelector('textarea'); ta.focus(); ta.select();
}
const stamp = () => new Date().toISOString().slice(0, 10);
const fileSlug = (s) => String(s || 'lists').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
async function download(blob, name) {
  try {
    const file = new File([blob], name, { type: blob.type });
    if (window.innerWidth < 960 && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
export async function exportListsFile() {
  const lists = scopeItems();
  const data = { schema: L.LISTS_SCHEMA, project: app.p.name, scope: S.scope, exported: new Date().toISOString(), lists, _media: await media.exportMedia([...L.mediaIds(lists)]) };
  await download(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), `measureMe-lists-${fileSlug(S.scope === 'all' ? 'house' : L.spaceName(app.p, S.scope))}-${stamp()}.json`);
}
// Lists from a lists file or a full measureMe file: added to what is here, never overwriting,
// never adding the same line twice. Undo from the message or Menu, Past imports.
export async function mergeListsData(data, name) {
  const lists = Array.isArray(data.lists) ? data.lists : [];
  if (!lists.length) { app.toast('No lists in that file'); return null; }
  const res = await app.mergeImport(data, name || 'lists file', { listsOnly: true });
  if (S.open) render();
  return res;
}
function importListsFile() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    let data;
    try { data = JSON.parse(await f.text()); } catch (e) { app.toast('That file is not valid JSON'); return; }
    if (data.schema !== L.LISTS_SCHEMA && data.schema !== m.SCHEMA) { app.toast('That is not a measureMe lists or data file'); return; }
    await mergeListsData(data, f.name);
  };
  inp.click();
}
async function savePage() {
  const p = app.p, sp = scopeSpaces();
  const items = scopeItems();
  const med = await media.exportMedia([...L.mediaIds(items)]);
  const row = (it) => {
    const kids = L.kids(p, it.id);
    const meta = [it.tag ? `<span class="t">${esc(L.tagLabel(it.tag))}</span>` : '', it.qty != null ? `${it.qty} ×` : '', it.cost != null ? L.fmtMoney(it.cost) : '', it.ref && refName(it.ref) ? `<span class="r">${esc(refName(it.ref))}</span>` : ''].filter(Boolean).join(' ');
    const imgs = it.images.filter((id) => med[id]).map((id) => `<img src="${med[id].data}" alt="${esc(med[id].name || '')}" loading="lazy" onclick="this.classList.toggle('big')">`).join('');
    const links = it.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(L.linkLabel(l))}</a>`).join('');
    return `<li class="${it.done ? 'done' : ''}"><span class="b">${it.done ? '☑' : '☐'}</span> ${linkify(it.text)}${meta ? ` <small>${meta}</small>` : ''}${imgs || links ? `<div class="m">${imgs}${links}</div>` : ''}${kids.length ? `<ul>${kids.map(row).join('')}</ul>` : ''}</li>`;
  };
  let sections = '';
  for (const s of sp) {
    const top = L.kids(p, null, s);
    if (!top.length) continue;
    const st = L.spaceStats(p, s);
    sections += `<section><h2>${esc(L.spaceName(p, s))}</h2><p class="s">${st.done} of ${st.total} checked${st.buy ? ` · ${st.buy} to buy${st.priced ? ` · ${st.priced < st.buy ? 'at least ' : ''}${L.fmtMoney(st.cost)}` : ''}` : ''}</p><ul>${top.map(row).join('')}</ul></section>`;
  }
  const title = `${p.name} · ${S.scope === 'all' ? 'Lists' : L.spaceName(p, S.scope)}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>body{font:16px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#15201A;background:#FAFBF8;margin:0 auto;max-width:760px;padding:20px 16px 60px}h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:28px 0 2px;border-bottom:2px solid #F2C230;padding-bottom:4px}.s,.d{color:#56645B;font-size:13px;margin:0 0 8px}ul{list-style:none;padding-left:22px;margin:4px 0}section>ul{padding-left:0}li{margin:6px 0}li.done>span.b,li.done{color:#7A857E}li.done{text-decoration:line-through}li.done li{text-decoration:none}.b{font-size:18px}small{color:#56645B}.t{background:#F1F4EF;border:1px solid #CBD3CC;border-radius:99px;padding:0 7px;font-size:12px}.r{color:#1E66B0}.m{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 2px 26px}.m img{width:84px;height:84px;object-fit:cover;border-radius:8px;border:1px solid #CBD3CC;cursor:zoom-in}.m img.big{width:100%;height:auto;max-width:720px;cursor:zoom-out}.m a{display:inline-block;padding:4px 10px;border:1px solid #CBD3CC;border-radius:99px;color:#1E66B0;text-decoration:none;font-size:14px;align-self:center}@media print{.m img.big{max-width:100%}}</style></head>
<body><h1>${esc(title)}</h1><p class="d">From measureMe, ${new Date().toLocaleString()}. Tap a photo to enlarge it.</p>${sections || '<p>No lines yet.</p>'}</body></html>`;
  await download(new Blob([html], { type: 'text/html' }), `measureMe-${fileSlug(S.scope === 'all' ? 'lists' : L.spaceName(p, S.scope))}-${stamp()}.html`);
}

// Which space an item of the house belongs to, for "Notes" buttons on items.
export function spaceOfRef(ref) {
  const p = app.p, it = m.getItem(p, ref);
  if (!it || ref === 'house') return 'house';
  if (it.kind === 'room') return it.id;
  if (it.kind === 'circuit' || (it.kind === 'object' && it.dev)) return 'elec';
  if (it.kind === 'object') return it.room || m.roomOfPoint(p, [it.x, it.y])?.id || 'house';
  if (it.kind === 'feature') { const r = m.featureRoom(p, it.id); return r ? r.id : 'house'; }
  if (it.kind === 'opening') {
    const sc = app.scene, o = sc.openings.find((x) => x.ref === ref);
    if (o) { const q = m.wallOutPoint(sc.M, o.wall, (o.s + o.e) / 2, -(sc.M.ext + 12)); const r = m.roomOfPoint(p, q); if (r) return r.id; }
    return 'house';
  }
  if (it.kind === 'structure') return 'outside';
  return 'house';
}
export function notesFor(ref) { return (app.p.lists || []).filter((x) => x.ref === ref); }
