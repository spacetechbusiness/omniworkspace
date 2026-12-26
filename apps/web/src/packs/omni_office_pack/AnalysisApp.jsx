import { useMemo } from 'react';
import { describe, trend, forecast, groupBy, correlation } from '@omni/multiomni';
import { useStore } from '../../state/store.jsx';
import { getColumn, getDataset, formatNumber } from '../../state/datasets.js';

/** Analysis from the rules: summary statistics, trend, forecast, group-by and correlations. */
export function AnalysisApp({ win }) {
  const { dispatch } = useStore();
  const id = win.props.datasetId;
  const d = id && getDataset(id);
  const nums = d ? d.cols.filter((c) => c.type === 'number').map((c) => c.name) : [];
  const col = win.props.column && nums.includes(win.props.column) ? win.props.column : nums[0];
  const cats = d ? d.cols.filter((c) => c.type === 'category') : [];
  const by = cats.find((c) => c.name === win.props.groupBy) || cats[0];

  const res = useMemo(() => {
    if (!d || !col) return null;
    const m = getColumn(id, col);
    const t0 = performance.now();
    const ds = describe(m);
    const tr = trend(m);
    const fc = forecast(m, win.props.forecast || 7);
    const gb = by ? groupBy(getColumn(id, by.name), m, by.dict).slice(0, 8) : null;
    const corr = nums.filter((n) => n !== col).slice(0, 5).map((n) => [n, correlation(m, getColumn(id, n))]);
    return { ds, tr, fc, gb, corr, ms: performance.now() - t0 };
  }, [d, id, col, by, win.props.forecast, nums.join()]);

  if (!d) return <div className="app empty-app">No data yet. Say <em>“load demo data”</em>.</div>;
  if (!res) return <div className="app empty-app">This dataset has no number columns.</div>;
  const { ds, tr, fc, gb, corr, ms } = res;
  const maxG = gb ? Math.max(...gb.map((g) => Math.abs(g.sum))) : 1;
  const stat = [
    ['count', ds.count.toLocaleString('en-US')], ['sum', formatNumber(ds.sum)], ['mean', formatNumber(ds.mean)], ['std', formatNumber(ds.std)],
    ['min', formatNumber(ds.min)], ['q1', formatNumber(ds.q1)], ['median', formatNumber(ds.median)], ['q3', formatNumber(ds.q3)],
    ['p90', formatNumber(ds.p90)], ['max', formatNumber(ds.max)],
  ];
  return (
    <div className="app analysis" data-own-wheel>
      <div className="toolbar">
        <select value={col} aria-label="Column" onChange={(e) => dispatch({ type: 'props', id: win.id, props: { column: e.target.value }, title: `Analysis · ${e.target.value}` })}>
          {nums.map((n) => <option key={n}>{n}</option>)}
        </select>
        {cats.length > 0 && (
          <select value={by?.name} aria-label="Group by" onChange={(e) => dispatch({ type: 'props', id: win.id, props: { groupBy: e.target.value } })}>
            {cats.map((c) => <option key={c.name} value={c.name}>by {c.name}</option>)}
          </select>
        )}
        <span className="spacer" />
        <span className="pill accent">{ms.toFixed(1)} ms from rules</span>
      </div>
      <div className="stat-grid" data-testid="stat-grid">
        {stat.map(([k, v]) => (
          <div key={k} className="stat"><span>{k}</span><b>{v}</b></div>
        ))}
      </div>
      <section className="an-sec">
        <h4>Rules</h4>
        <p>{ds.segments} segments, {ds.exceptions} exceptions · {Object.entries(ds.families).map(([f, n]) => `${f} ${n}`).join(' · ')} · {ds.storedNumbers.toLocaleString('en-US')} stored numbers for {ds.rawNumbers.toLocaleString('en-US')} values ({ds.compression.toFixed(1)}×){ds.exact ? ' · exact' : ''}</p>
      </section>
      <section className="an-sec">
        <h4>Trend & forecast</h4>
        <p>slope {formatNumber(tr.slope)} per row · r² {tr.r2.toFixed(3)} · next {fc.values.length}: {fc.values.map((v) => formatNumber(v)).join(', ')} <span className="muted">({fc.method})</span></p>
      </section>
      {gb && (
        <section className="an-sec">
          <h4>{col} by {by.name}</h4>
          {gb.map((g) => (
            <div key={g.key} className="gb-row">
              <span className="gb-key">{g.key}</span>
              <span className="gb-bar"><i style={{ width: `${(Math.abs(g.sum) / maxG) * 100}%` }} /></span>
              <span className="gb-val">{formatNumber(g.sum)} <small>avg {formatNumber(g.mean)} · n {g.count.toLocaleString('en-US')}</small></span>
            </div>
          ))}
        </section>
      )}
      {corr.length > 0 && (
        <section className="an-sec">
          <h4>Correlation with {col}</h4>
          <div className="corr">
            {corr.map(([n, r]) => (
              <span key={n} className="pill" style={{ '--r': Number.isFinite(r) ? Math.abs(r) : 0 }}>{n} {Number.isFinite(r) ? r.toFixed(3) : 'n/a'}</span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
