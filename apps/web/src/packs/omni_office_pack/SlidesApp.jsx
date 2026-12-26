import { useEffect, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { exportSlides, chartFromDataset } from '../../lib/exporters.js';
import { activeContext } from '../../commands/execute.js';
import { formatNumber } from '../../state/datasets.js';

/**
 * Slides: a deck editor with a live 16:9 preview, charts from the board's data (closed-form
 * group-by), a presenter mode (full screen, arrow keys) and .pptx export with native shapes.
 */
export function SlidesApp({ win, fullscreen }) {
  const { state, dispatch } = useStore();
  const slides = win.props.slides?.length ? win.props.slides : [{ title: 'Untitled deck', subtitle: '', body: '' }];
  const [cur, setCur] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const i = Math.min(cur, slides.length - 1);
  const s = slides[i];
  const set = (next) => dispatch({ type: 'props', id: win.id, props: { slides: next } });
  const edit = (patch) => set(slides.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const add = () => {
    set([...slides.slice(0, i + 1), { title: 'New slide', body: '- point one\n- point two' }, ...slides.slice(i + 1)]);
    setCur(i + 1);
  };
  const del = () => {
    if (slides.length < 2) return;
    set(slides.filter((_, k) => k !== i));
    setCur(Math.max(0, i - 1));
  };
  const moveBy = (d) => {
    const j = i + d;
    if (j < 0 || j >= slides.length) return;
    const next = [...slides];
    [next[i], next[j]] = [next[j], next[i]];
    set(next);
    setCur(j);
  };
  const insertChart = () => {
    const ctx = activeContext(state);
    const c = ctx.datasetId && chartFromDataset(ctx.datasetId, ctx.column);
    if (!c) {
      dispatch({ type: 'toast', kind: 'error', text: 'Load data with a category column first (say "load demo data").' });
      return;
    }
    edit({ chart: { labels: c.labels, values: c.values }, title: s.title === 'New slide' ? c.title : s.title });
  };

  useEffect(() => {
    if (!presenting) return;
    const onKey = (e) => {
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) setCur((c) => Math.min(slides.length - 1, c + 1));
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) setCur((c) => Math.max(0, c - 1));
      else if (e.key === 'Escape') setPresenting(false);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [presenting, slides.length]);

  if (presenting) {
    return (
      <div className="app slides presenting" data-testid="slides-present" onClick={() => setCur((c) => Math.min(slides.length - 1, c + 1))}>
        <SlideView s={s} n={i} total={slides.length} big />
        <button className="btn present-exit" onClick={(e) => { e.stopPropagation(); setPresenting(false); }}>End show (Esc)</button>
      </div>
    );
  }

  return (
    <div className="app slides">
      <div className="toolbar">
        <input className="title-input" value={win.props.title ?? 'Untitled deck'} aria-label="Deck title" onChange={(e) => dispatch({ type: 'props', id: win.id, props: { title: e.target.value }, title: `Slides · ${e.target.value || 'Untitled'}` })} />
        <button className="tool" onClick={add} data-testid="slide-add">+ Slide</button>
        <button className="tool" onClick={del} disabled={slides.length < 2}>Delete</button>
        <button className="tool" onClick={() => moveBy(-1)} disabled={i === 0}>↑</button>
        <button className="tool" onClick={() => moveBy(1)} disabled={i === slides.length - 1}>↓</button>
        <button className="tool" onClick={insertChart} data-testid="slide-chart">Chart from data</button>
        <span className="spacer" />
        <button className="tool" onClick={() => { if (!fullscreen) dispatch({ type: 'fullscreen', id: win.id }); setPresenting(true); }} data-testid="slide-present">▶ Present</button>
        <button className="btn" onClick={() => exportSlides(win)} data-testid="export-pptx">Export .pptx</button>
      </div>
      <div className="slides-main">
        <ol className="thumbs">
          {slides.map((x, k) => (
            <li key={k} className={k === i ? 'on' : ''} onClick={() => setCur(k)}>
              <span className="tn">{k + 1}</span>
              <SlideView s={x} n={k} total={slides.length} />
            </li>
          ))}
        </ol>
        <div className="slide-edit">
          <SlideView s={s} n={i} total={slides.length} />
          <label>Title<input value={s.title || ''} data-testid="slide-title" onChange={(e) => edit({ title: e.target.value })} /></label>
          <label>Subtitle<input value={s.subtitle || ''} onChange={(e) => edit({ subtitle: e.target.value })} /></label>
          <label>Bullets (one per line)<textarea rows={4} value={s.body || ''} data-testid="slide-body" onChange={(e) => edit({ body: e.target.value })} /></label>
          {s.chart && <button className="tool" onClick={() => edit({ chart: null })}>Remove chart</button>}
        </div>
      </div>
    </div>
  );
}

function SlideView({ s, n, total, big }) {
  const bullets = String(s.body || '').split('\n').map((x) => x.replace(/^\s*[-*•]\s*/, '')).filter(Boolean);
  const vals = s.chart?.values || [];
  const max = Math.max(1e-12, ...vals.map(Math.abs));
  return (
    <div className={`slide${big ? ' big' : ''}`}>
      <div className="slide-band" />
      <div className={`slide-title${!bullets.length && !s.chart ? ' cover' : ''}`}>{s.title}</div>
      {s.subtitle && <div className="slide-sub">{s.subtitle}</div>}
      <div className="slide-body">
        {bullets.length > 0 && <ul>{bullets.map((b, k) => <li key={k}>{b}</li>)}</ul>}
        {vals.length > 0 && (
          <div className="slide-chart">
            {vals.map((v, k) => (
              <div key={k} className="bar-col">
                <span className="bar-val">{formatNumber(v)}</span>
                <div className={`bar${k % 2 ? ' alt' : ''}`} style={{ height: `${(Math.abs(v) / max) * 100}%` }} />
                <span className="bar-lab">{s.chart.labels?.[k]}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="slide-foot">{n + 1} / {total}</div>
    </div>
  );
}
