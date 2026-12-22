/**
 * Office exports for every app: Docs/Notepad/Sticky -> .docx, Sheets/Tasks -> .xlsx,
 * Slides -> .pptx, Calendar -> .ics, Whiteboard -> .png. Files are built in the browser
 * (@omni/office-writers); nothing is uploaded.
 */
import { docx, xlsx, pptx, ics, textToBlocks, DOCX_MIME, XLSX_MIME, PPTX_MIME, ICS_MIME } from '@omni/office-writers';
import { groupBy } from '@omni/multiomni';
import { getDataset, displayWindow, getColumn, columnMeta } from '../state/datasets.js';

/** Last exported file, for tests and the comms log: { name, bytes, mime }. */
export const lastExport = { current: null };

export function download(name, data, mime = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  lastExport.current = { name, bytes: blob.size, mime, blob };
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const safe = (s) => String(s || 'omni').replace(/[^\w\- .]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'omni';

/** Rows of a dataset for .xlsx: header + up to `cap` rows (Excel's limit is 1,048,576). */
export function datasetRows(datasetId, cap = 100000) {
  const d = getDataset(datasetId);
  if (!d) return [];
  const n = Math.min(d.rows, cap);
  const cols = d.cols.map((c) => c.name);
  const colsData = cols.map((c) => {
    const meta = columnMeta(datasetId, c);
    const vals = displayWindow(datasetId, c, 0, n);
    if (meta.type !== 'number') return vals;
    const nums = getColumn(datasetId, c).window(0, n);
    return vals.map((v, i) => (v === '' ? '' : nums[i]));
  });
  const rows = [cols];
  for (let i = 0; i < n; i++) rows.push(colsData.map((col) => col[i]));
  return rows;
}

export function exportDoc(win) {
  const title = win.props.title || win.title;
  const blocks = [{ type: 'title', text: title }, ...textToBlocks(win.props.text || '')];
  download(`${safe(title)}.docx`, docx({ title, blocks }), DOCX_MIME);
  return `${safe(title)}.docx`;
}

export function exportSheet(win, state) {
  const sheets = [];
  if (win.props.datasetId && getDataset(win.props.datasetId)) {
    const d = getDataset(win.props.datasetId);
    sheets.push({ name: d.name, rows: datasetRows(win.props.datasetId) });
  }
  const cells = win.props.cells || {};
  const keys = Object.keys(cells);
  if (keys.length || !sheets.length) {
    let maxR = 0;
    let maxC = 0;
    for (const k of keys) {
      const [r, c] = k.split(':').map(Number);
      maxR = Math.max(maxR, r + 1);
      maxC = Math.max(maxC, c + 1);
    }
    const rows = Array.from({ length: maxR }, (_, r) => Array.from({ length: maxC }, (_, c) => {
      const v = cells[`${r}:${c}`];
      if (v === undefined || v === '') return '';
      if (String(v).startsWith('=')) return { f: String(v).slice(1) };
      const n = Number(v);
      return v.trim() !== '' && Number.isFinite(n) ? n : v;
    }));
    sheets.push({ name: 'Sheet1', rows });
  }
  const name = `${safe(win.title)}.xlsx`;
  download(name, xlsx({ title: win.title, sheets }), XLSX_MIME);
  return name;
}

export function exportTasks(tasks) {
  const rows = [['done', 'task', 'priority', 'due'], ...tasks.map((t) => [!!t.done, t.title, t.priority || 'normal', t.due ? new Date(t.due).toISOString().slice(0, 10) : ''])];
  download('tasks.xlsx', xlsx({ title: 'Tasks', sheets: [{ name: 'Tasks', rows }] }), XLSX_MIME);
  return 'tasks.xlsx';
}

export function exportSlides(win) {
  const slides = (win.props.slides || []).map((s) => ({ title: s.title, subtitle: s.subtitle, bullets: String(s.body || '').split('\n').map((x) => x.replace(/^\s*[-*•]\s*/, '')).filter(Boolean), chart: s.chart, notes: s.notes }));
  const name = `${safe(win.props.title || win.title)}.pptx`;
  download(name, pptx({ title: win.props.title || win.title, slides, theme: win.props.theme || 'dark' }), PPTX_MIME);
  return name;
}

export function exportCalendar(meetings) {
  download('omni-calendar.ics', ics(meetings), ICS_MIME);
  return 'omni-calendar.ics';
}

export function exportCanvasPNG(canvas, title) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      const name = `${safe(title)}.png`;
      if (blob) download(name, blob, 'image/png');
      resolve(name);
    }, 'image/png');
  });
}

/** A slide chart from the active dataset: sum of a number column per category (closed form). */
export function chartFromDataset(datasetId, valueCol) {
  const d = getDataset(datasetId);
  if (!d) return null;
  const cat = d.cols.find((c) => c.type === 'category');
  const num = valueCol && columnMeta(datasetId, valueCol)?.type === 'number' ? valueCol : d.cols.find((c) => c.type === 'number' && c.name !== 'order_id')?.name;
  if (!cat || !num) return null;
  const g = groupBy(getColumn(datasetId, cat.name), getColumn(datasetId, num), cat.dict).slice(0, 8);
  return { title: `${num} by ${cat.name}`, labels: g.map((x) => x.key), values: g.map((x) => Math.round(x.sum * 100) / 100) };
}
