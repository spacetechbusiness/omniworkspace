import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { loadCatalogue, searchTemplates, materialize, normalizeDiagram, DIAGRAM_TOOL, DIAGRAM_SYSTEM } from './lib/templates.js';
import { runAgent } from '../../ai/agent.js';
import { getKey } from '../../ai/keys.js';
import { PROVIDERS } from '../../ai/providers.js';
import { apiBase } from '../../lib/api.js';
import { FEATURES } from '../../features.js';

const MINE = 'omni.mytemplates.v1';
const KIND_LABEL = { doc: 'Doc', sheet: 'Sheet', deck: 'Deck', diagram: 'Diagram' };

function loadMine() {
  try {
    return JSON.parse(localStorage.getItem(MINE) || '[]');
  } catch {
    return [];
  }
}

const IDEAS = ['Customer onboarding with KYC checks and manual review', 'Insurance claim from first notice to payout', 'Incident response: detect, triage, escalate, resolve, review', 'Checkout with payment retry and fraud check', 'Feature request from idea to release with approval gates'];

/**
 * Templates: the business analyst / product library (BABOK deliverables, product docs, decks and
 * sheets, technical diagrams, discipline, industry and regional packs), opened as real Docs,
 * Sheets, Slides and Whiteboard windows; plus custom flow diagrams designed by your own AI key
 * (Claude, OpenAI, Grok or Gemini), which can be kept as your own templates.
 */
export function TemplatesApp({ win }) {
  const { state, dispatch } = useStore();
  const [cat, setCat] = useState(null);
  const [err, setErr] = useState('');
  const tab = win.props.tab || 'library';
  const q = win.props.q || '';
  const family = win.props.family || '';
  const [pick, setPick] = useState(null);
  const [mine, setMine] = useState(loadMine);
  const set = (props) => dispatch({ type: 'props', id: win.id, props });

  useEffect(() => {
    loadCatalogue().then(setCat, (e) => setErr(e.message));
  }, []);

  const list = useMemo(() => (family === 'mine' ? searchTemplates(mine, q) : searchTemplates(cat?.templates || [], q, family)), [cat, mine, q, family]);
  const groups = useMemo(() => {
    const m = new Map();
    for (const t of list) {
      const g = t.group || 'Other';
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(t);
    }
    return [...m];
  }, [list]);

  const use = (t) => {
    try {
      const w = materialize(t);
      if (!FEATURES.apps.includes(w.kind)) throw new Error(`this edition has no ${w.kind} app; the ${KIND_LABEL[t.kind].toLowerCase()} template needs it`);
      dispatch({ type: 'open', ...w });
      dispatch({ type: 'toast', text: `${KIND_LABEL[t.kind]} template opened: ${t.title}` });
    } catch (e) {
      setErr(e.message);
    }
  };

  const keep = (t) => {
    const next = [{ ...t, id: t.id?.startsWith('mine-') ? t.id : `mine-${Date.now().toString(36)}`, family: 'mine', group: t.group || 'My diagrams' }, ...mine.filter((m) => m.id !== t.id)].slice(0, 100);
    setMine(next);
    localStorage.setItem(MINE, JSON.stringify(next));
  };
  const drop = (id) => {
    const next = mine.filter((m) => m.id !== id);
    setMine(next);
    localStorage.setItem(MINE, JSON.stringify(next));
    setPick(null);
  };

  return (
    <div className="app templates-app">
      <div className="toolbar">
        <span className="seg" role="tablist">
          <button role="tab" aria-selected={tab === 'library'} className={tab === 'library' ? 'on' : ''} onClick={() => set({ tab: 'library' })} data-testid="tpl-tab-library">Library</button>
          {FEATURES.ai && <button role="tab" aria-selected={tab === 'ai'} className={tab === 'ai' ? 'on' : ''} onClick={() => set({ tab: 'ai' })} data-testid="tpl-tab-ai">Design with AI</button>}
        </span>
        <span className="grow" />
        <span className="muted small">{cat ? `${cat.templates.length} templates${mine.length ? ` + ${mine.length} of yours` : ''}` : 'loading…'}</span>
      </div>
      {err && <p className="error small">{err}</p>}

      {tab === 'library' && (
        <div className="tpl-body">
          <div className="tpl-filters">
            <input type="search" placeholder="Search: BRD, roadmap, RACI, flowchart, insurance…" value={q} onChange={(e) => set({ q: e.target.value })} data-testid="tpl-search" />
            <div className="chips">
              <button className={!family ? 'chip on' : 'chip'} onClick={() => set({ family: '' })}>All</button>
              {(cat?.families || []).map((f) => (
                <button key={f.id} className={family === f.id ? 'chip on' : 'chip'} title={f.blurb} onClick={() => set({ family: f.id })} data-testid={`tpl-family-${f.id}`}>{f.label}</button>
              ))}
              {mine.length > 0 && <button className={family === 'mine' ? 'chip on' : 'chip'} onClick={() => set({ family: 'mine' })}>Mine</button>}
            </div>
          </div>
          <div className="tpl-split">
            <ul className="tpl-list" data-testid="tpl-list">
              {groups.map(([g, ts]) => (
                <li key={g}>
                  <h5>{g}</h5>
                  {ts.map((t) => (
                    <button key={t.id} className={`tpl-item${pick?.id === t.id ? ' on' : ''}`} onClick={() => setPick(t)} onDoubleClick={() => use(t)} data-testid="tpl-item" data-id={t.id}>
                      <span className={`tpl-kind k-${t.kind}`}>{KIND_LABEL[t.kind]}</span>
                      <span className="grow">{t.title}</span>
                    </button>
                  ))}
                </li>
              ))}
              {cat && !list.length && <li className="muted">No template matches “{q}”.</li>}
            </ul>
            <aside className="tpl-preview" data-testid="tpl-preview">
              {pick ? (
                <>
                  <h4>{pick.title}</h4>
                  <p className="muted small">{pick.summary}</p>
                  <p className="small">{(pick.tags || []).map((t) => <span key={t} className="chip small">{t}</span>)}</p>
                  {pick.kind === 'doc' && <ol className="small">{pick.sections.map((s) => <li key={s.heading}>{s.heading.replace(/^\d+\.\s*/, '')}</li>)}</ol>}
                  {pick.kind === 'deck' && <ol className="small">{pick.slides.map((s) => <li key={s.title}>{s.title}</li>)}</ol>}
                  {pick.kind === 'sheet' && <p className="small">Columns: {pick.columns.join(' · ')} ({pick.rows.length} seed rows)</p>}
                  {pick.kind === 'diagram' && <p className="small">{pick.nodes.length} shapes, {pick.edges.length} connectors: {pick.nodes.slice(0, 8).map((n) => n.label).join(' → ')}{pick.nodes.length > 8 ? ' …' : ''}</p>}
                  <div className="row">
                    <button className="btn" onClick={() => use(pick)} data-testid="tpl-use">Use template</button>
                    {pick.family === 'mine' && <button className="tool danger" onClick={() => drop(pick.id)}>Delete</button>}
                  </div>
                </>
              ) : (
                <p className="muted small">Pick a template to preview it. Double-click opens it straight away as a Doc, Sheet, Slides deck or Whiteboard diagram, ready to edit and export (.docx, .xlsx, .pptx, .png).</p>
              )}
            </aside>
          </div>
        </div>
      )}

      {tab === 'ai' && FEATURES.ai && <DiagramDesigner key={win.props.brief || ''} state={state} initial={win.props.brief || ''} onOpen={use} onKeep={keep} />}
    </div>
  );
}

function DiagramDesigner({ state, initial, onOpen, onKeep }) {
  const ai = state.settings.ai || {};
  const [provider, setProvider] = useState(ai.provider || 'claude');
  const [brief, setBrief] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [made, setMade] = useState(null);
  const stop = useRef(null);
  const model = ai.models?.[provider] || PROVIDERS[provider].model;

  const design = async (e) => {
    e?.preventDefault();
    if (!brief.trim()) return;
    const key = getKey(provider);
    if (!key) return setErr(`No ${PROVIDERS[provider].label} key yet. Open AI Studio → Keys and paste your own key (it stays in this browser).`);
    setBusy(true);
    setErr('');
    setMade(null);
    const ctrl = new AbortController();
    stop.current = ctrl;
    let result = null;
    try {
      const tool = {
        ...DIAGRAM_TOOL,
        run: async (input) => {
          result = normalizeDiagram(input);
          return `Diagram received: ${result.nodes.length} nodes, ${result.edges.length} edges. Stop here; do not call the tool again.`;
        },
      };
      const relay = FEATURES.relay && ai.relay ? apiBase(state.settings) : '';
      await runAgent({ provider, key, model, relay, effort: 'low', system: DIAGRAM_SYSTEM, prompt: `Design a flow diagram for: ${brief.trim()}`, tools: [tool], maxSteps: 2, signal: ctrl.signal });
      if (!result) throw new Error('the model answered without a diagram; try again or rephrase the brief');
      const t = { id: null, kind: 'diagram', family: 'mine', group: 'My diagrams', title: result.title, summary: `Designed with ${PROVIDERS[provider].label} from: ${brief.trim()}`, tags: ['AI', 'Flow'], ...result };
      setMade(t);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
      stop.current = null;
    }
  };

  return (
    <form className="tpl-ai" onSubmit={design}>
      <p className="muted small">Describe a process; your own AI key designs a flow diagram (start, steps, decisions with Yes/No branches, data stores, end). It opens on a Whiteboard you can annotate, and you can keep it as one of your templates.</p>
      <div className="row small">
        <select value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="AI provider" data-testid="tpl-ai-provider">
          {Object.entries(PROVIDERS).map(([p, m]) => <option key={p} value={p}>{m.label}{getKey(p) ? '' : ' (no key)'}</option>)}
        </select>
        <span className="muted">{model}</span>
      </div>
      <textarea rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. Loan application: submit, credit check, auto-approve under 10k, manual review above, notify the applicant" data-testid="tpl-ai-brief" />
      <div className="chips">
        {IDEAS.map((i) => <button type="button" key={i} className="chip" onClick={() => setBrief(i)}>{i}</button>)}
      </div>
      <div className="row">
        <button className="btn" type="submit" disabled={busy || !brief.trim()} data-testid="tpl-ai-go">{busy ? 'Designing…' : 'Design diagram'}</button>
        {busy && <button className="tool" type="button" onClick={() => stop.current?.abort()}>Stop</button>}
      </div>
      {err && <p className="error small" data-testid="tpl-ai-error">{err}</p>}
      {made && (
        <div className="tpl-made" data-testid="tpl-ai-made">
          <strong>{made.title}</strong> <span className="muted small">{made.nodes.length} shapes · {made.edges.length} connectors</span>
          <div className="row">
            <button className="btn" type="button" onClick={() => onOpen(made)}>Open on a whiteboard</button>
            <button className="tool" type="button" onClick={() => onKeep(made)}>Keep as my template</button>
          </div>
        </div>
      )}
    </form>
  );
}
