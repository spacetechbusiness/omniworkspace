/**
 * Dataset registry. Datasets live here as rules (omni tables or virtual specs) plus their
 * MultiOmni columns; React state only holds the small metadata. Nothing raw is kept: a CSV is
 * encoded to rules on import and the text is dropped.
 */
import { encodeTable, tableColumns, decodeTableRows, virtualColumn, describe, decodeTable } from '@omni/multiomni';

const registry = new Map();
let seq = 0;

const newId = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

function metaOf(id, entry) {
  return {
    id,
    name: entry.name,
    rows: entry.rows,
    kind: entry.spec ? 'virtual' : 'table',
    spec: entry.spec || null,
    columns: entry.cols.map((c) => ({ name: c.name, type: c.type })),
    stats: entry.stats || null,
  };
}

/** Import CSV text: encode to rules (verified lossless), keep only rules. */
export function addCSV(name, csv) {
  const { table, columns, stats } = encodeTable(csv);
  const id = newId('d');
  registry.set(id, { name, table, columns, rows: table.rows, cols: table.cols, stats });
  return metaOf(id, registry.get(id));
}

let worker = null;
const pending = new Map();
let jobs = 0;

function encodeInWorker(csv) {
  if (typeof Worker === 'undefined') return Promise.resolve(encodeTable(csv));
  if (!worker) {
    worker = new Worker(new URL('./encode.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve(e.data);
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'worker failed'));
      pending.clear();
      worker = null;
    };
  }
  const id = ++jobs;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, csv });
  });
}

/** Import CSV text without blocking the UI: rules are built in a worker. */
export async function addCSVAsync(name, csv) {
  const { table, stats } = await encodeInWorker(csv);
  const meta = addTable(name, table);
  registry.get(meta.id).stats = stats;
  return { ...meta, stats };
}

export function addTable(name, table, id = newId('d')) {
  const columns = tableColumns(table);
  registry.set(id, { name, table, columns, rows: table.rows, cols: table.cols, stats: null });
  return metaOf(id, registry.get(id));
}

/** A virtual column from a rule spec: 10^12 rows cost the same as 10. */
export function addVirtual(spec, name = spec, id = newId('v')) {
  const m = virtualColumn(spec);
  const col = { name: 'value', type: 'number' };
  registry.set(id, { name, spec, columns: { value: m }, rows: m.length, cols: [col], stats: { rows: m.length, cols: 1, rawBytes: m.length * 8, ruleBytes: JSON.stringify(spec).length, ratio: (m.length * 8) / JSON.stringify(spec).length, lossless: true } });
  return metaOf(id, registry.get(id));
}

export function getDataset(id) {
  return registry.get(id) || null;
}

export function getColumn(id, name) {
  const d = registry.get(id);
  return d ? d.columns[name] || null : null;
}

export function columnMeta(id, name) {
  const d = registry.get(id);
  return d ? d.cols.find((c) => c.name === name) || null : null;
}

export function removeDataset(id) {
  registry.delete(id);
}

/**
 * Display values for rows [from, to) of a column: numbers, ISO dates, category labels, text.
 */
export function displayWindow(id, name, from, to) {
  const d = registry.get(id);
  if (!d) return [];
  const col = d.cols.find((c) => c.name === name);
  if (!col) return [];
  if (col.type === 'text') return col.values.slice(from, to);
  const m = d.columns[name];
  const vals = m.window(from, to);
  const nulls = col.nulls ? new Set(col.nulls.flatMap(([a, n]) => (a + n > from && a < to ? Array.from({ length: n }, (_, k) => a + k) : []))) : null;
  const ovr = col.ovr ? new Map(col.ovr.filter(([i]) => i >= from && i < to)) : null;
  return vals.map((v, k) => {
    const i = from + k;
    if (nulls && nulls.has(i)) return '';
    if (ovr && ovr.has(i)) return ovr.get(i);
    if (col.type === 'date') {
      const ms = col.fmt?.kind === 'datetime' ? v * 1000 : v * 86400000;
      const iso = new Date(ms).toISOString();
      return col.fmt?.kind === 'datetime' ? iso.slice(0, 19).replace('T', col.fmt.sep || 'T') : iso.slice(0, 10);
    }
    if (col.type === 'category') return col.dict[v];
    return formatNumber(v);
  });
}

export function formatNumber(v, digits = 6) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '-∞';
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e15 || a < 1e-6)) return v.toExponential(4);
  if (Number.isInteger(v)) return v.toLocaleString('en-US');
  return Number(v.toPrecision(digits)).toLocaleString('en-US', { maximumFractionDigits: 6 });
}

export function formatBytes(b) {
  if (b === null || b === undefined) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(2)} MB`;
  if (b < 1024 ** 4) return `${(b / 1024 ** 3).toFixed(2)} GB`;
  return `${(b / 1024 ** 4).toFixed(2)} TB`;
}

export function describeColumn(id, name) {
  const m = getColumn(id, name);
  return m ? describe(m) : null;
}

export function exportCSV(id) {
  const d = registry.get(id);
  if (!d || !d.table) return null;
  return decodeTable(d.table);
}

export function rowsSample(id, n = 5) {
  const d = registry.get(id);
  if (!d || !d.table) return null;
  const { header, rows } = decodeTableRows({ ...d.table, rows: Math.min(n, d.rows) });
  return { header, rows };
}

/** Rules for storage: tables and virtual specs, never raw cells. */
export function serializeDatasets(ids) {
  const out = {};
  for (const id of ids) {
    const d = registry.get(id);
    if (!d) continue;
    out[id] = d.spec ? { name: d.name, spec: d.spec } : { name: d.name, table: d.table, stats: d.stats };
  }
  return out;
}

export function hydrateDatasets(saved = {}) {
  const metas = [];
  for (const [id, d] of Object.entries(saved)) {
    try {
      if (d.spec) metas.push(addVirtual(d.spec, d.name, id));
      else if (d.table) {
        const meta = addTable(d.name, d.table, id);
        registry.get(id).stats = d.stats || null;
        metas.push({ ...meta, stats: d.stats || null });
      }
    } catch (e) {
      console.warn('could not restore dataset', id, e);
    }
  }
  return metas;
}
