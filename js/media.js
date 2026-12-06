// Images added to list lines. Each is downsized once (long edge 2048, JPEG), stored in IndexedDB
// with a small thumbnail, and referenced from list items by id. Exports carry them as data URLs.
import { mediaPut, mediaGet, mediaGetMany, mediaKeys, mediaDelete } from './store.js';

const thumbs = new Map(); // id -> thumbnail data URL
export const newMediaId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function loadImage(src) {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error('Could not read that image')); img.src = src; });
}
function draw(img, max, q) {
  const sc = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * sc)), h = Math.max(1, Math.round((img.naturalHeight || img.height) * sc));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); // transparent screenshots get a white background
  x.drawImage(img, 0, 0, w, h);
  return { data: c.toDataURL('image/jpeg', q), w, h };
}

// From a picked file, a pasted image or a dropped one.
export async function addImage(file, name) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const full = draw(img, 2048, 0.85), th = draw(img, 240, 0.72);
    const rec = { id: newMediaId(), type: 'image/jpeg', name: name || (file && file.name) || 'Image', w: full.w, h: full.h, at: new Date().toISOString(), data: full.data, thumb: th.data };
    await mediaPut(rec);
    thumbs.set(rec.id, rec.thumb);
    return rec.id;
  } finally { URL.revokeObjectURL(url); }
}
export const thumbOf = (id) => thumbs.get(id) || null;
// Load thumbnails not in memory yet. Resolves to the ids that were found.
export async function warmThumbs(ids) {
  const miss = [...new Set(ids)].filter((id) => !thumbs.has(id));
  if (!miss.length) return [];
  const recs = await mediaGetMany(miss);
  const got = [];
  recs.forEach((r) => { if (r) { thumbs.set(r.id, r.thumb || r.data); got.push(r.id); } });
  return got;
}
export async function mediaInfo(id) { return (await mediaGet(id)) || null; }

// For exports: { id: { type, name, w, h, at, data, thumb } }
export async function exportMedia(ids) {
  const list = [...new Set(ids)];
  const recs = list.length ? await mediaGetMany(list) : [];
  const out = {};
  recs.forEach((r) => { if (r) out[r.id] = { type: r.type, name: r.name, w: r.w, h: r.h, at: r.at, data: r.data, thumb: r.thumb }; });
  return out;
}
// From an export or design update made anywhere. Ids already here are kept as they are.
export async function importMedia(map) {
  let n = 0;
  if (!map || typeof map !== 'object') return 0;
  const have = new Set(await mediaKeys());
  for (const [id, r] of Object.entries(map)) {
    if (have.has(id) || !r || typeof r.data !== 'string' || !/^data:image\//.test(r.data)) continue;
    let thumb = typeof r.thumb === 'string' && /^data:image\//.test(r.thumb) ? r.thumb : null;
    let w = r.w, h = r.h;
    if (!thumb || !w) { try { const img = await loadImage(r.data); thumb = thumb || draw(img, 240, 0.72).data; w = img.naturalWidth; h = img.naturalHeight; } catch (e) { continue; } }
    await mediaPut({ id, type: r.type || 'image/jpeg', name: r.name || 'Image', w, h, at: r.at || new Date().toISOString(), data: r.data, thumb });
    thumbs.set(id, thumb);
    n++;
  }
  return n;
}
// Drop images nothing refers to any more (not the project, not a snapshot).
export async function gcMedia(keep) {
  const all = await mediaKeys();
  const gone = all.filter((id) => !keep.has(id));
  if (gone.length) await mediaDelete(gone);
  gone.forEach((id) => thumbs.delete(id));
  return gone.length;
}
