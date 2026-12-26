import { useEffect, useState } from 'react';
import { gzipSize } from '@omni/multiomni';
import { useStore } from '../../state/store.jsx';
import { addCSVAsync, getDataset, formatBytes, exportCSV } from '../../state/datasets.js';
import { VIRTUAL_PRESETS, sensorCSV } from '../../data/demo.js';

/**
 * Import CSV (file, drop or paste) -> rules, verified lossless by decoding before anything is
 * kept; then the rules report: raw vs rules vs gzip, per column, with the families used.
 */
export function ImportApp({ win, executor }) {
  const { state, dispatch } = useStore();
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const id = win.props.datasetId && state.datasets[win.props.datasetId] ? win.props.datasetId : null;

  const importText = async (name, text) => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const meta = await addCSVAsync(name, text);
      dispatch({ type: 'dataset', meta });
      dispatch({ type: 'props', id: win.id, props: { datasetId: meta.id }, title: `Rules report · ${name}` });
      dispatch({ type: 'open', kind: 'sheet', props: { datasetId: meta.id, column: meta.columns.find((c) => c.type === 'number')?.name }, title: `Sheets · ${name}` });
      dispatch({ type: 'toast', kind: 'success', text: `${name}: ${formatBytes(meta.stats.rawBytes)} → ${formatBytes(meta.stats.ruleBytes)} of rules (${meta.stats.ratio.toFixed(1)}×), lossless.` });
    } catch (e) {
      dispatch({ type: 'toast', kind: 'error', text: `Import failed: ${e.message}` });
    } finally {
      setBusy(false);
    }
  };
  const files = async (list) => {
    for (const f of list) {
      if (f.size > 64 * 1024 * 1024) {
        dispatch({ type: 'toast', kind: 'error', text: `${f.name} is over 64 MB.` });
        continue;
      }
      await importText(f.name.replace(/\.(csv|tsv|txt)$/i, ''), await f.text());
    }
  };

  return (
    <div className="app import" data-own-wheel>
      <div
        className={`drop${over ? ' over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); files(e.dataTransfer.files); }}
      >
        <b>{busy ? 'Encoding to rules…' : 'Drop a CSV here'}</b>
        <label className="btn">Choose file<input type="file" accept=".csv,.tsv,.txt,text/csv" hidden data-testid="file-input" onChange={(e) => files(e.target.files)} /></label>
        <span className="muted">Encoded in a worker; only the rules are kept.</span>
      </div>
      <div className="toolbar">
        <button className="tool" disabled={busy} onClick={() => executor.loadDemo()}>Sales demo (57,600 rows)</button>
        <button className="tool" disabled={busy} onClick={() => importText('Sensor demo', sensorCSV())}>Sensor demo</button>
        {VIRTUAL_PRESETS.map((p) => (
          <button key={p.spec} className="tool" onClick={() => executor.run({ intent: 'virtual', spec: p.spec })}>{p.label}</button>
        ))}
      </div>
      <details>
        <summary>Paste CSV</summary>
        <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="a,b&#10;1,2" data-testid="paste-csv" />
        <button className="btn" disabled={busy || !paste.trim()} onClick={() => importText('Pasted', paste)} data-testid="paste-import">Import</button>
      </details>
      {id && <Report id={id} />}
    </div>
  );
}

function Report({ id }) {
  const meta = getDataset(id);
  const s = meta?.stats;
  const [gz, setGz] = useState(null);
  useEffect(() => {
    let live = true;
    setGz(null);
    if (!meta?.table) return;
    (async () => {
      const rules = JSON.stringify(meta.table);
      const csv = exportCSV(id);
      const [a, b] = await Promise.all([gzipSize(csv), gzipSize(rules)]);
      if (live) setGz({ csv: a, rules: b });
    })();
    return () => {
      live = false;
    };
  }, [id]);
  if (!s) return null;
  return (
    <section className="report" data-testid="rules-report">
      <div className="report-head">
        <div><span>raw</span><b>{formatBytes(s.rawBytes)}</b></div>
        <div><span>rules</span><b className="accent">{formatBytes(s.ruleBytes)}</b></div>
        <div><span>ratio</span><b>{s.ratio.toFixed(1)}×</b></div>
        <div><span>gzip csv → rules</span><b>{gz ? `${formatBytes(gz.csv)} → ${formatBytes(gz.rules)}` : '…'}</b></div>
        <div><span>lossless</span><b>{s.lossless ? 'verified' : 'no'}</b></div>
      </div>
      {s.perColumn && (
        <table className="report-cols">
          <thead><tr><th>column</th><th>type</th><th>segments</th><th>exceptions</th><th>families</th><th>bytes</th></tr></thead>
          <tbody>
            {s.perColumn.map((c) => (
              <tr key={c.name}>
                <td>{c.name}</td><td>{c.type}</td><td>{c.segments}</td><td>{c.exceptions}</td>
                <td>{Object.entries(c.families).map(([f, n]) => `${f}·${n}`).join(' ')}</td>
                <td className={c.bytes > s.ruleBytes * 0.4 ? 'warn' : ''}>{formatBytes(c.bytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small">Noisy columns stay as raw values (flagged): rules only help where data has structure.</p>
    </section>
  );
}
