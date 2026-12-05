// Length parsing and formatting. All lengths are stored in inches.
// Accepted forms (units and quote marks are optional):
//   75            -> 75"
//   75 5/8        -> 75 5/8"
//   6 3           -> 6' 3"
//   6 3 5/8       -> 6' 3 5/8"
//   6' 3 5/8"     -> same
//   6-3-5/8       -> same
//   5/8           -> 5/8"
//   75.625        -> 75 5/8"
//   6'            -> 72"
// One whole number means inches. Two whole numbers mean feet then inches.
// A fraction (a/b) is always the last part and adds to the inches.

const UNI = { '½': ' 1/2', '¼': ' 1/4', '¾': ' 3/4', '⅛': ' 1/8', '⅜': ' 3/8', '⅝': ' 5/8', '⅞': ' 7/8' };

function tokenize(s) {
  const out = [];
  const re = /(\d+\/\d+)|(\d*\.\d+|\d+)|(')|(")|(\S)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[1]) { const [a, b] = m[1].split('/').map(Number); out.push({ t: 'frac', v: b ? a / b : NaN, a, b }); }
    else if (m[2]) out.push({ t: m[2].includes('.') ? 'dec' : 'int', v: Number(m[2]) });
    else if (m[3]) out.push({ t: 'ft' });
    else if (m[4]) out.push({ t: 'in' });
    else return { error: `“${m[5]}” is not part of a measurement` };
  }
  return { tokens: out };
}

function inchPart(nums) {
  // nums: tokens after feet (no markers). Allowed: [], [n], [frac], [n, frac]
  if (nums.length === 0) return { v: 0 };
  if (nums.length === 1) return { v: nums[0].v, frac: nums[0].t === 'frac' ? nums[0] : null };
  if (nums.length === 2 && nums[0].t !== 'frac' && nums[1].t === 'frac') return { v: nums[0].v + nums[1].v, frac: nums[1] };
  return { error: 'Use a space between inches and the fraction, like 3 5/8' };
}

export function parseLength(input) {
  if (input == null) return { ok: false, error: 'Enter a measurement' };
  let s = String(input).trim().toLowerCase();
  if (!s) return { ok: false, error: 'Enter a measurement' };
  s = s.replace(/[½¼¾⅛⅜⅝⅞]/g, (m) => UNI[m]);
  s = s.replace(/feet|foot|ft/g, "'").replace(/inches|inch|in\b/g, '"');
  s = s.replace(/[’′‘`]/g, "'").replace(/[”″“]/g, '"').replace(/''/g, '"');
  s = s.replace(/(\d)\s*-\s*(?=\d)/g, '$1 ');
  s = s.replace(/(\d)\s*\/\s*(\d)/g, '$1/$2');
  s = s.replace(/,/g, ' ');
  const tk = tokenize(s);
  if (tk.error) return { ok: false, error: tk.error };
  const toks = tk.tokens;
  if (!toks.length) return { ok: false, error: 'Enter a measurement' };
  for (const t of toks) {
    if (t.t === 'frac') {
      if (!t.b) return { ok: false, error: 'A fraction needs a bottom number above 0' };
      if (t.a >= t.b && toks.length > 1) return { ok: false, error: 'The fraction should be less than 1, like 5/8' };
    }
  }
  let total = 0, form = 'in', warn = null;
  const ftIdx = toks.findIndex((t) => t.t === 'ft');
  if (ftIdx >= 0) {
    if (toks.filter((t) => t.t === 'ft').length > 1) return { ok: false, error: 'Use the feet mark once' };
    const before = toks.slice(0, ftIdx);
    if (!before.length) return { ok: false, error: 'Put the feet number before the feet mark' };
    const fp = inchPart(before);
    if (fp.error) return { ok: false, error: fp.error };
    const after = toks.slice(ftIdx + 1).filter((t) => t.t !== 'in');
    const ip = inchPart(after);
    if (ip.error) return { ok: false, error: ip.error };
    total = fp.v * 12 + ip.v;
    form = 'ftin';
    const wholeIn = after.length && after[0].t !== 'frac' ? after[0].v : 0;
    if (wholeIn >= 12) warn = 'The inches part is 12 or more';
  } else {
    const inIdx = toks.findIndex((t) => t.t === 'in');
    if (inIdx >= 0 && inIdx !== toks.length - 1) return { ok: false, error: 'Put the inch mark at the end' };
    const nums = toks.filter((t) => t.t !== 'in');
    const kinds = nums.map((t) => t.t);
    if (nums.length === 1) total = nums[0].v;
    else if (nums.length === 2 && kinds[1] === 'frac' && kinds[0] !== 'frac') total = nums[0].v + nums[1].v;
    else if (nums.length === 2 && kinds[0] === 'int' && kinds[1] !== 'frac') {
      total = nums[0].v * 12 + nums[1].v; form = 'ftin';
      if (nums[1].v >= 12) warn = 'The inches part is 12 or more';
    } else if (nums.length === 3 && kinds[0] === 'int' && kinds[1] !== 'frac' && kinds[2] === 'frac') {
      total = nums[0].v * 12 + nums[1].v + nums[2].v; form = 'ftin';
      if (nums[1].v >= 12) warn = 'The inches part is 12 or more';
    } else if (nums.length === 3 && kinds.every((k) => k === 'int')) {
      return { ok: false, error: 'Use / for the fraction, like 6 3 5/8' };
    } else return { ok: false, error: 'Try 75 5/8 or 6 3 5/8' };
  }
  if (!isFinite(total)) return { ok: false, error: 'That is not a number' };
  if (total <= 0) return { ok: false, error: 'Enter a length above 0' };
  if (total > 12000) return { ok: false, error: 'That is longer than 1,000 feet' };
  const r = Math.round(total * 16) / 16;
  if (Math.abs(r - total) > 1e-6) warn = (warn ? warn + '. ' : '') + 'Rounded to the nearest 1/16"';
  return { ok: true, inches: r, form, warn };
}

function fracParts(x) {
  const n = Math.round(Math.abs(x) * 16);
  const whole = Math.floor(n / 16);
  let num = n % 16, den = 16;
  while (num && num % 2 === 0) { num /= 2; den /= 2; }
  return { whole, num, den, neg: x < 0 && n > 0 };
}

export function fracStr(x) {
  const { whole, num, den, neg } = fracParts(x);
  const f = num ? `${num}/${den}` : '';
  const body = whole && f ? `${whole} ${f}` : (f || String(whole));
  return (neg ? '−' : '') + body;
}

// 6' 3 5/8"  (feet omitted under 12")
export function fmtFtIn(x) {
  if (x == null || !isFinite(x)) return '—';
  const neg = x < 0;
  const n = Math.round(Math.abs(x) * 16);
  const ft = Math.floor(n / 192);
  const rest = (n - ft * 192) / 16;
  const inch = fracStr(rest);
  const s = ft ? `${ft}' ${inch}"` : `${inch}"`;
  return (neg ? '−' : '') + s;
}

// compact for drawings: 6'-3 5/8"
export function fmtDim(x) {
  if (x == null || !isFinite(x)) return '—';
  const neg = x < 0;
  const n = Math.round(Math.abs(x) * 16);
  const ft = Math.floor(n / 192);
  const rest = (n - ft * 192) / 16;
  return (neg ? '−' : '') + (ft ? `${ft}'-${fracStr(rest)}"` : `${fracStr(rest)}"`);
}

export function fmtIn(x) {
  if (x == null || !isFinite(x)) return '—';
  return `${fracStr(x)}"`;
}

export function fmtSigned(x) {
  if (x == null || !isFinite(x)) return '—';
  const r = Math.round(x * 16) / 16;
  if (r === 0) return '0"';
  return (r > 0 ? '+' : '−') + fmtFtIn(Math.abs(r));
}

// Turn a value back into the shortest keypad string: 75 5/8 or 6 3 5/8
export function toEntry(x, form = 'ftin') {
  if (x == null) return '';
  const n = Math.round(Math.abs(x) * 16);
  if (form === 'in' || n < 192) return fracStr(n / 16);
  const ft = Math.floor(n / 192);
  const rest = (n - ft * 192) / 16;
  return `${ft} ${fracStr(rest)}`;
}
