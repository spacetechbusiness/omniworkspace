/**
 * Rules, not raw data: compact, lossless encodings built on MultiOmni.
 *
 *   encodeNumbers / decodeNumbers   number[] <-> compact rule payload
 *   encodeTable / decodeTable       CSV text <-> rule-encoded table (numbers, dates, categories, text)
 *   encodeStroke / decodeStroke     pen/hand strokes as AP pieces within a tolerance (lossy, bounded)
 *   gzipSize / packJSON / unpackJSON  optional byte compression on top of the rules
 *
 * Every table encode is checked by decoding it again; a column that would not round-trip exactly
 * falls back to a plainer encoding, so the guarantee is "same cells back", always.
 */
import { Rat, toExact, parseDecimal } from './rational.js';
import { MultiOmni } from './multi.js';
import { APSegment, GPSegment, HPSegment, PolySegment, CycSegment, RawSegment, NestSegment } from './segment.js';
import { snapTimes, piecewiseFit, expandPieces } from './omnifit.js';

export const FORMAT_VERSION = 1;

// -------------------------------------------------------------- numbers

const j = (r) => r.toJSON();

export function segmentToTuple(g) {
  switch (g.family) {
    case 'AP':
      return ['A', j(g.a), j(g.h), g.n];
    case 'GP':
      return ['G', j(g.a), j(g.r), g.n];
    case 'HP':
      return ['H', j(g.a), j(g.h), g.n];
    case 'POLY':
      return ['P', g.L.map(j), g.n];
    case 'CYC':
      return ['C', g.P.map(j), g.n];
    case 'NEST':
      return ['N', segmentToTuple(g.inner), g.n, j(g.delta)];
    case 'RAW': {
      if (g.ints && g.scale === 1n) return ['R', Array.from(g.ints)];
      if (g.ints) {
        const D = Number(g.scale);
        return ['R', Array.from(g.ints, (x) => x / D)];
      }
      return ['R', g.rats.map(j)];
    }
    default:
      throw new RangeError(`cannot encode family ${g.family}`);
  }
}

export function tupleToSegment(t) {
  switch (t[0]) {
    case 'A':
      return new APSegment(t[1], t[2], t[3]);
    case 'G':
      return new GPSegment(t[1], t[2], t[3]);
    case 'H':
      return new HPSegment(t[1], t[2], t[3]);
    case 'P':
      return new PolySegment(t[1], t[2]);
    case 'C':
      return new CycSegment(t[1], t[2]);
    case 'R':
      return rawFromJSON(t[1]);
    case 'N':
      return new NestSegment(tupleToSegment(t[1]), t[2], t[3]);
    default:
      throw new RangeError(`unknown segment tag ${t[0]}`);
  }
}

function rawFromJSON(vals) {
  if (vals.every((x) => typeof x === 'number' && Number.isSafeInteger(x))) return new RawSegment(vals, 1n);
  return new RawSegment(vals.map(toExact));
}

/** MultiOmni -> compact payload { n, s: [tuples], x: [[i, v]] }. */
export function multiToPayload(m) {
  const x = [];
  for (const [i, v] of m.exceptions()) x.push([i, v.toJSON()]);
  const p = { n: m.length, s: m.segs.map(segmentToTuple) };
  if (x.length) p.x = x;
  return p;
}

export function payloadToMulti(p) {
  const segs = p.s.map(tupleToSegment);
  const ex = new Map((p.x || []).map(([i, v]) => [i, toExact(v)]));
  const m = new MultiOmni(segs, ex);
  if (p.n !== undefined && m.length !== p.n) throw new RangeError('payload length mismatch');
  return m;
}

export function encodeNumbers(values, opts) {
  return multiToPayload(MultiOmni.fromValues(values, opts));
}

export function decodeNumbers(payload) {
  return payloadToMulti(payload).toNumbers();
}

// -------------------------------------------------------------- CSV

/** RFC-4180-style CSV parser with delimiter detection (comma, semicolon, tab). */
export function parseCSV(text, delimiter) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const delim = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [];
  let cell = '';
  let i = 0;
  let quoted = false;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      cell += c;
      i++;
      continue;
    }
    if (c === '"' && cell === '') {
      quoted = true;
      i++;
      continue;
    }
    if (c === delim) {
      row.push(cell);
      cell = '';
      i++;
      continue;
    }
    if (c === '\n' || c === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      if (c === '\r' && text[i + 1] === '\n') i++;
      i++;
      continue;
    }
    cell += c;
    i++;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
  const header = rows.shift() || [];
  return { header, rows, delimiter: delim };
}

function detectDelimiter(text) {
  const line = text.slice(0, text.indexOf('\n') > 0 ? text.indexOf('\n') : 2000);
  const counts = [',', ';', '\t'].map((d) => [d, line.split(d).length]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 1 ? counts[0][0] : ',';
}

function quoteCell(s, delim) {
  if (s === null || s === undefined) return '';
  return /["\r\n]/.test(s) || s.includes(delim) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(header, rows, delim = ',') {
  const out = [header.map((h) => quoteCell(h, delim)).join(delim)];
  for (const r of rows) out.push(r.map((c) => quoteCell(c, delim)).join(delim));
  return out.join('\n') + '\n';
}

// -------------------------------------------------------------- cell formats

const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DT_RE = /^(\d{4})-(\d{2})-(\d{2})([T ])(\d{2}):(\d{2})(?::(\d{2}))?(Z?)$/;

/** Exact decimal string of a Rat whose denominator is 2^a 5^b, else null. */
export function formatDecimal(r, fixed = null) {
  let d = r.d;
  let k = 0;
  let mul = 1n;
  while (d % 10n === 0n) {
    d /= 10n;
    k++;
  }
  while (d % 2n === 0n) {
    d /= 2n;
    mul *= 5n;
    k++;
  }
  while (d % 5n === 0n) {
    d /= 5n;
    mul *= 2n;
    k++;
  }
  if (d !== 1n) return null;
  // value = r.n * mul / 10^k
  if (fixed !== null && fixed < k) return null;
  const digits = fixed !== null ? fixed : k;
  let scaled = (r.n < 0n ? -r.n : r.n) * mul * 10n ** BigInt(digits - k);
  let s = scaled.toString();
  if (digits > 0) {
    s = s.padStart(digits + 1, '0');
    s = `${s.slice(0, s.length - digits)}.${s.slice(s.length - digits)}`;
  }
  return (r.n < 0n ? '-' : '') + s;
}

function decimalsOf(s) {
  const dot = s.indexOf('.');
  if (dot < 0 || /[eE]/.test(s)) return 0;
  return s.length - dot - 1;
}

const pad = (x, w = 2) => String(x).padStart(w, '0');

function dayToISO(day) {
  const d = new Date(day * 86400000);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function secToISO(sec, sep, withSec, z) {
  const d = new Date(sec * 1000);
  const base = `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}${sep}${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return base + (withSec ? `:${pad(d.getUTCSeconds())}` : '') + (z ? 'Z' : '');
}

// -------------------------------------------------------------- columns

function encodeNumberColumn(name, cells) {
  const n = cells.length;
  const nulls = [];
  const vals = new Array(n);
  const decs = new Map();
  let prev = Rat.int(0);
  let firstSeen = false;
  for (let i = 0; i < n; i++) {
    const s = cells[i];
    if (s === '' || s === undefined) {
      if (nulls.length && nulls[nulls.length - 1][0] + nulls[nulls.length - 1][1] === i) nulls[nulls.length - 1][1]++;
      else nulls.push([i, 1]);
      vals[i] = null;
      continue;
    }
    const v = parseDecimal(s);
    vals[i] = v;
    if (!firstSeen) {
      firstSeen = true;
      prev = v;
    }
    const d = decimalsOf(s);
    decs.set(d, (decs.get(d) || 0) + 1);
  }
  // Fill nulls with the previous value so runs stay unbroken; the null list restores them.
  let fill = prev;
  for (let i = 0; i < n; i++) {
    if (vals[i] === null) vals[i] = fill;
    else fill = vals[i];
  }
  // Column format: a fixed decimal count (prices "12.50") or the shortest decimal ("12.5", "49").
  // Whichever leaves fewer cells to store as spelled-out overrides wins.
  let fixedD = 0;
  let best = -1;
  for (const [d, c] of decs) if (c > best || (c === best && d > fixedD)) [fixedD, best] = [d, c];
  const nullSet = expandRuns(nulls);
  const overrides = (mode) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      if (nullSet.has(i)) continue;
      if (formatDecimal(vals[i], mode) !== cells[i]) out.push([i, cells[i]]);
    }
    return out;
  };
  let fixed = fixedD;
  let ovr = overrides(fixedD);
  if (ovr.length) {
    const alt = overrides(null);
    if (alt.length < ovr.length) {
      fixed = null;
      ovr = alt;
    }
  }
  const m = MultiOmni.fromValues(vals);
  const col = { name, type: 'number', fixed, ...multiToPayload(m) };
  if (nulls.length) col.nulls = nulls;
  if (ovr.length) col.ovr = ovr;
  return { col, multi: m };
}

function expandRuns(runs) {
  const s = new Set();
  for (const [a, len] of runs || []) for (let i = a; i < a + len; i++) s.add(i);
  return s;
}

function encodeDateColumn(name, cells) {
  const n = cells.length;
  const first = cells.find((c) => c !== '');
  const dt = DT_RE.exec(first);
  const fmt = dt ? { kind: 'datetime', sep: dt[4], sec: dt[7] !== undefined, z: dt[8] === 'Z' } : { kind: 'date' };
  const nums = [];
  const nulls = [];
  const ovr = [];
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const s = cells[i];
    if (s === '') {
      if (nulls.length && nulls[nulls.length - 1][0] + nulls[nulls.length - 1][1] === i) nulls[nulls.length - 1][1]++;
      else nulls.push([i, 1]);
      nums.push(prev);
      continue;
    }
    let v;
    if (fmt.kind === 'date') {
      const m = DATE_RE.exec(s);
      v = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : NaN;
    } else {
      const m = DT_RE.exec(s);
      v = m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[5], +m[6], +(m[7] || 0)) / 1000 : NaN;
    }
    if (!Number.isFinite(v)) return null;
    nums.push(v);
    prev = v;
    const back = fmt.kind === 'date' ? dayToISO(v) : secToISO(v, fmt.sep, fmt.sec, fmt.z);
    if (back !== s) ovr.push([i, s]);
  }
  if (ovr.length > n / 10) return null;
  const m = MultiOmni.fromValues(nums);
  const col = { name, type: 'date', fmt, ...multiToPayload(m) };
  if (nulls.length) col.nulls = nulls;
  if (ovr.length) col.ovr = ovr;
  return { col, multi: m };
}

function encodeCategoryColumn(name, cells) {
  const dict = [];
  const index = new Map();
  const codes = new Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    const s = cells[i];
    let c = index.get(s);
    if (c === undefined) {
      c = dict.length;
      dict.push(s);
      index.set(s, c);
    }
    codes[i] = c;
  }
  const m = MultiOmni.fromValues(codes);
  return { col: { name, type: 'category', dict, ...multiToPayload(m) }, multi: m };
}

function inferType(cells) {
  let nonEmpty = 0;
  let nums = 0;
  let dates = 0;
  const uniq = new Set();
  for (const c of cells) {
    if (c === '') continue;
    nonEmpty++;
    if (NUM_RE.test(c)) nums++;
    else if (DATE_RE.test(c) || DT_RE.test(c)) dates++;
    if (uniq.size <= 100000) uniq.add(c);
  }
  if (!nonEmpty) return 'text';
  if (nums === nonEmpty) return 'number';
  if (dates === nonEmpty) return 'date';
  if (uniq.size <= Math.max(16, nonEmpty * 0.5)) return 'category';
  return 'text';
}

function decodeColumn(col, n) {
  const out = new Array(n);
  const nulls = expandRuns(col.nulls);
  if (col.type === 'text') {
    for (let i = 0; i < n; i++) out[i] = col.values[i];
    return out;
  }
  const m = payloadToMulti(col);
  const vals = m.toList();
  for (let i = 0; i < n; i++) {
    if (nulls.has(i)) {
      out[i] = '';
      continue;
    }
    const v = vals[i];
    if (col.type === 'number') out[i] = formatDecimal(v, col.fixed ?? null) ?? formatDecimal(v) ?? v.toString();
    else if (col.type === 'date') {
      const x = v.toNumber();
      out[i] = col.fmt.kind === 'date' ? dayToISO(x) : secToISO(x, col.fmt.sep, col.fmt.sec, col.fmt.z);
    } else if (col.type === 'category') out[i] = col.dict[v.toNumber()];
  }
  for (const [i, s] of col.ovr || []) out[i] = s;
  return out;
}

function sameCells(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if ((a[i] ?? '') !== (b[i] ?? '')) return false;
  return true;
}

function utf8Length(s) {
  let bytes = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * CSV text (or { header, rows }) -> { table, columns: MultiOmni per column, stats }.
 * table is plain JSON: store it, send it, decode it anywhere (browser or Node).
 */
export function encodeTable(input, opts = {}) {
  const parsed = typeof input === 'string' ? parseCSV(input, opts.delimiter) : input;
  const { header, rows } = parsed;
  const n = rows.length;
  const columns = {};
  const cols = header.map((name, c) => {
    const cells = new Array(n);
    for (let r = 0; r < n; r++) cells[r] = rows[r][c] ?? '';
    let type = opts.types?.[name] || inferType(cells);
    let enc = null;
    if (type === 'number') enc = encodeNumberColumn(name, cells);
    else if (type === 'date') enc = encodeDateColumn(name, cells) || encodeCategoryColumn(name, cells);
    else if (type === 'category') enc = encodeCategoryColumn(name, cells);
    if (enc && !sameCells(decodeColumn(enc.col, n), cells)) enc = null; // guarantee
    if (!enc) {
      const uniq = new Set(cells);
      enc = uniq.size < n * 0.9 ? encodeCategoryColumn(name, cells) : { col: { name, type: 'text', values: cells }, multi: null };
      if (enc.multi && !sameCells(decodeColumn(enc.col, n), cells)) enc = { col: { name, type: 'text', values: cells }, multi: null };
    }
    if (enc.multi) columns[name] = enc.multi;
    return enc.col;
  });
  const table = { v: FORMAT_VERSION, kind: 'omni-table', rows: n, delimiter: parsed.delimiter || ',', cols };
  const rawBytes = typeof input === 'string' ? utf8Length(input) : utf8Length(toCSV(header, rows));
  const ruleBytes = utf8Length(JSON.stringify(table));
  const perColumn = cols.map((col) => ({
    name: col.name,
    type: col.type,
    segments: col.s ? col.s.length : 0,
    exceptions: col.x ? col.x.length : 0,
    families: col.s ? col.s.reduce((acc, t) => ((acc[t[0]] = (acc[t[0]] || 0) + 1), acc), {}) : {},
    bytes: utf8Length(JSON.stringify(col)),
  }));
  return { table, columns, stats: { rows: n, cols: header.length, rawBytes, ruleBytes, ratio: rawBytes / Math.max(1, ruleBytes), perColumn, lossless: true } };
}

/** Rule table -> { header, rows } (cells as strings). */
export function decodeTableRows(table) {
  const n = table.rows;
  const colsOut = table.cols.map((c) => decodeColumn(c, n));
  const rows = new Array(n);
  for (let r = 0; r < n; r++) rows[r] = colsOut.map((c) => c[r]);
  return { header: table.cols.map((c) => c.name), rows };
}

export function decodeTable(table) {
  const { header, rows } = decodeTableRows(table);
  return toCSV(header, rows, table.delimiter || ',');
}

/** Columns of a rule table as MultiOmni (numbers, dates as day/second numbers, category codes). */
export function tableColumns(table) {
  const out = {};
  for (const c of table.cols) if (c.type !== 'text') out[c.name] = payloadToMulti(c);
  return out;
}

// -------------------------------------------------------------- strokes (bounded loss)

/**
 * Stroke points [{x, y, t}] -> rules. Times snap to one clock (t0, h) with ticks stored as a
 * MultiOmni (usually one AP); x and y become AP pieces within +-tol. Every decoded point is within
 * tol of the original in x and y, and within h/2 in t.
 */
export function encodeStroke(points, tol = 0.5) {
  const ts = points.map((p) => p.t ?? 0);
  const snap = snapTimes(ts);
  const kPayload = encodeNumbers(Array.from(snap.k));
  const q = (pieces) => pieces.map(({ a, h, n }) => [round(a), round(h, 1e6), n]);
  return {
    v: 1,
    tol,
    t0: snap.t0,
    h: snap.h,
    k: kPayload,
    x: q(piecewiseFit(points.map((p) => p.x), tol / 2)),
    y: q(piecewiseFit(points.map((p) => p.y), tol / 2)),
  };
}

function round(x, s = 1000) {
  return Math.round(x * s) / s;
}

export function decodeStroke(enc) {
  const k = decodeNumbers(enc.k);
  const xs = expandPieces(enc.x.map(([a, h, n]) => ({ a, h, n })));
  const ys = expandPieces(enc.y.map(([a, h, n]) => ({ a, h, n })));
  return k.map((kk, i) => ({ x: xs[i], y: ys[i], t: enc.t0 + kk * enc.h }));
}

// -------------------------------------------------------------- bytes

async function streamBytes(data, Stream) {
  const s = new Blob([data]).stream().pipeThrough(new Stream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** gzip size of a string in bytes (null when CompressionStream is unavailable). */
export async function gzipSize(str) {
  if (typeof CompressionStream === 'undefined') return null;
  return (await streamBytes(str, CompressionStream)).length;
}

export async function packJSON(obj) {
  const text = JSON.stringify(obj);
  if (typeof CompressionStream === 'undefined') return new TextEncoder().encode(text);
  return streamBytes(text, CompressionStream);
}

export async function unpackJSON(bytes) {
  if (typeof DecompressionStream === 'undefined') return JSON.parse(new TextDecoder().decode(bytes));
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(s).text());
}
