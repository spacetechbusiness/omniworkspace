import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store.jsx';
import { kaggleClient, toIpynb, fromIpynb, toPy, fromPy, STARTERS, slugify, parseRef, KAGGLE_WEB } from './lib/kaggle.js';
import { getKey, setKey, mask, loadSecrets } from '../../ai/keys.js';
import { apiBase } from '../../lib/api.js';
import { FEATURES } from '../../features.js';

const PAGES = [
  ['notebooks', 'Notebooks'],
  ['competitions', 'Competitions'],
  ['datasets', 'Datasets'],
  ['models', 'Models'],
  ['benchmarks', 'Benchmarks'],
  ['account', 'Account'],
];

function creds() {
  return { token: getKey('kaggle'), username: getKey('kaggleUser'), key: getKey('kaggleKey') };
}

function saveBytes(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const fmtBytes = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n > 1e3 ? `${Math.round(n / 1e3)} KB` : `${n || 0} B`);
const day = (d) => (d ? new Date(d).toLocaleDateString() : '');

/**
 * Kaggle: notebooks and scripts written here (cells -> .ipynb / .py), pushed to Kaggle to run on
 * its CPUs / GPUs / TPUs, with status and outputs; competitions (data, leaderboard, submissions,
 * submit a file), datasets (search, create from files), models (search, create) and benchmarks
 * (models, leaderboards, tasks). Your Kaggle token stays in this browser.
 */
export function KaggleApp({ win }) {
  const { state, dispatch } = useStore();
  const p = win.props;
  const page = p.page || (creds().token || creds().key ? 'notebooks' : 'account');
  const set = useCallback((props) => dispatch({ type: 'props', id: win.id, props }), [dispatch, win.id]);
  const relay = FEATURES.relay ? apiBase(state.settings) : '';
  const [, bump] = useState(0);
  const client = useMemo(() => kaggleClient({ creds: creds(), relay }), [relay, bump]); // eslint-disable-line react-hooks/exhaustive-deps
  const signedIn = !!(creds().token || (creds().username && creds().key));
  const user = getKey('kaggleUser');
  const toast = (text, kind) => dispatch({ type: 'toast', text, kind });
  const ctx = { p, set, client, user, toast, signedIn, refresh: () => bump((n) => n + 1) };

  return (
    <div className="app kaggle-app">
      <nav className="kg-nav" role="tablist" aria-label="Kaggle">
        {PAGES.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={page === id} className={page === id ? 'on' : ''} onClick={() => set({ page: id })} data-testid={`kg-page-${id}`}>
            {label}
          </button>
        ))}
        <span className="grow" />
        <span className={`chip small ${signedIn ? 'ok' : ''}`} data-testid="kg-who">{signedIn ? `● ${user || 'token set'}` : 'not signed in'}</span>
      </nav>
      <div className="kg-page" data-testid={`kg-${page}`}>
        {page === 'account' && <Account {...ctx} />}
        {page === 'notebooks' && <Notebooks {...ctx} />}
        {page === 'competitions' && <Competitions {...ctx} />}
        {page === 'datasets' && <Datasets {...ctx} />}
        {page === 'models' && <Models {...ctx} />}
        {page === 'benchmarks' && <Benchmarks {...ctx} />}
      </div>
    </div>
  );
}

/** Run an API call with busy / error state. */
function useCall() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = useCallback(async (fn) => {
    setBusy(true);
    setErr('');
    try {
      return await fn();
    } catch (e) {
      setErr(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, err, run, setErr };
}

function Account({ refresh, toast }) {
  const [token, setToken] = useState('');
  const [user, setUser] = useState(getKey('kaggleUser'));
  const [legacy, setLegacy] = useState('');
  // one "remember on this device" choice covers every saved key (AI Studio shows the same switch);
  // it is on unless turned off, so the token is still there on the next visit
  const [remember, setRemember] = useState(() => loadSecrets().remember);
  const has = getKey('kaggle') || getKey('kaggleKey');
  const save = (e) => {
    e.preventDefault();
    if (token.trim()) setKey('kaggle', token, remember);
    if (legacy.trim()) setKey('kaggleKey', legacy, remember);
    setKey('kaggleUser', user, remember);
    setToken('');
    setLegacy('');
    refresh();
    toast(remember ? 'Kaggle credentials saved on this device' : 'Kaggle credentials saved for this tab only (gone when it closes)');
  };
  const importJson = async (file) => {
    try {
      const j = JSON.parse(await file.text());
      if (j.username) setUser(j.username);
      if (j.key) setLegacy(j.key);
    } catch {
      toast('that is not a kaggle.json file', 'error');
    }
  };
  return (
    <form className="kg-account" onSubmit={save}>
      <p className="small">Create a token at <a href={`${KAGGLE_WEB}/settings/account`} target="_blank" rel="noreferrer">kaggle.com → Settings → API → Create new token</a>, paste it here with your Kaggle username. It stays in this browser (never in exports or cloud saves){FEATURES.relay ? '; requests pass through this workspace\'s server, which forwards it and keeps nothing' : ''}.</p>
      <label>
        Kaggle username <input value={user} onChange={(e) => setUser(e.target.value.trim())} placeholder="your-kaggle-username" autoComplete="username" data-testid="kg-user" />
      </label>
      <label>
        API token {getKey('kaggle') && <span className="muted small">(saved: {mask(getKey('kaggle'))})</span>}
        <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="KGAT_…" autoComplete="off" data-testid="kg-token" />
      </label>
      <details>
        <summary className="small">Legacy kaggle.json key instead</summary>
        <label className="tool file small">
          Read kaggle.json… <input type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files[0] && importJson(e.target.files[0])} />
        </label>
        <input type="password" value={legacy} onChange={(e) => setLegacy(e.target.value)} placeholder="key from kaggle.json" autoComplete="off" />
      </details>
      <label className="small row">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} data-testid="kg-remember" /> remember keys on this device (off: this tab only; applies to all saved keys)
      </label>
      <div className="row">
        <button className="btn" type="submit" data-testid="kg-save">Save</button>
        {has && (
          <button
            className="tool danger"
            type="button"
            onClick={() => {
              setKey('kaggle', '');
              setKey('kaggleKey', '');
              refresh();
            }}
          >
            Forget token
          </button>
        )}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- notebooks

function Notebooks({ p, set, client, user, toast, signedIn }) {
  const cells = p.cells || null;
  const nb = p.nb || { title: 'My notebook', type: 'notebook', isPrivate: true, enableGpu: false, enableInternet: true, competition: '', datasets: '' };
  const setNb = (x) => set({ nb: { ...nb, ...x } });
  const setCells = (c) => set({ cells: c });
  const { busy, err, run } = useCall();
  const [status, setStatus] = useState(null);
  const [outputs, setOutputs] = useState(null);
  const [mine, setMine] = useState(null);
  const poll = useRef(null);
  useEffect(() => () => clearInterval(poll.current), []);

  const start = (s) => {
    setCells(s.cells({ competition: nb.competition, dataset: nb.datasets.split(',')[0]?.trim(), target: nb.target }));
    setNb({ title: s.title });
  };
  const openFile = async (file) => {
    const text = await file.text();
    try {
      const c = file.name.endsWith('.ipynb') ? fromIpynb(text) : fromPy(text);
      setCells(c);
      setNb({ title: file.name.replace(/\.(ipynb|py)$/, ''), type: file.name.endsWith('.py') ? 'script' : 'notebook' });
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const slug = `${user || 'you'}/${slugify(nb.title)}`;
  const text = () => (nb.type === 'script' ? toPy(cells) : toIpynb(cells, { title: nb.title }));

  const push = () =>
    run(async () => {
      if (!user) throw new Error('add your Kaggle username on the Account page (it names the notebook: username/slug)');
      const r = await client.pushKernel({
        slug,
        title: nb.title,
        text: text(),
        kernelType: nb.type,
        isPrivate: nb.isPrivate,
        enableGpu: nb.enableGpu,
        enableInternet: nb.enableInternet,
        competitionDataSources: nb.competition ? [nb.competition.trim()] : [],
        datasetDataSources: nb.datasets
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      if (r.error) throw new Error(r.error);
      set({ pushed: { ref: r.ref || slug, url: r.url, version: r.versionNumber, at: Date.now() } });
      toast(`Pushed to Kaggle (version ${r.versionNumber ?? '?'}): running`);
      watch();
    });
  const watch = () => {
    clearInterval(poll.current);
    const tick = async () => {
      try {
        const s = await client.kernelStatus(user, slugify(nb.title));
        setStatus(s);
        if (/COMPLETE|ERROR|CANCEL/.test(s.status || '')) {
          clearInterval(poll.current);
          if (/COMPLETE/.test(s.status)) setOutputs(await client.kernelOutput(user, slugify(nb.title)));
        }
      } catch (e) {
        setStatus({ status: 'unknown', failureMessage: e.message });
        clearInterval(poll.current);
      }
    };
    tick();
    poll.current = setInterval(tick, 10000);
  };

  if (!cells) {
    return (
      <div className="kg-start">
        <p className="muted small">Start a notebook here, then push it to Kaggle to run on its free CPUs / GPUs. Or open a .ipynb / .py file.</p>
        <div className="kg-cards">
          {STARTERS.map((s) => (
            <button key={s.id} className="kg-card" onClick={() => start(s)} data-testid={`kg-starter-${s.id}`}>
              <strong>{s.title}</strong>
              <span className="small muted">{s.blurb}</span>
            </button>
          ))}
        </div>
        <div className="row">
          <label className="tool file">
            Open .ipynb / .py… <input type="file" accept=".ipynb,.py,application/json,text/x-python" hidden onChange={(e) => e.target.files[0] && openFile(e.target.files[0])} data-testid="kg-open" />
          </label>
          {signedIn && user && (
            <button className="tool" onClick={() => run(async () => setMine((await client.kernels({ user, pageSize: 30 })).kernels || []))}>
              My Kaggle notebooks
            </button>
          )}
        </div>
        {err && <p className="error small">{err}</p>}
        {mine && (
          <ul className="kg-list">
            {mine.map((k) => (
              <li key={k.ref}>
                <span className="grow">
                  <strong>{k.title}</strong> <span className="muted small">{k.ref} · {k.language} {k.kernelType} · {day(k.lastRunTime)}</span>
                </span>
                <button
                  className="tool"
                  onClick={() =>
                    run(async () => {
                      const ref = parseRef(k.ref);
                      const g = await client.pullKernel(ref.owner, ref.slug);
                      const src = g.blob?.source || g.source || '';
                      setCells(/^\s*\{/.test(src) ? fromIpynb(src) : fromPy(src));
                      setNb({ title: k.title, type: k.kernelType === 'script' ? 'script' : 'notebook' });
                    })
                  }
                >
                  Pull
                </button>
              </li>
            ))}
            {!mine.length && <li className="muted">No notebooks yet.</li>}
          </ul>
        )}
      </div>
    );
  }

  const edit = (i, src) => setCells(cells.map((c, j) => (j === i ? { ...c, source: src } : c)));
  const add = (i, type) => setCells([...cells.slice(0, i + 1), { type, source: '' }, ...cells.slice(i + 1)]);
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= cells.length) return;
    const c = [...cells];
    [c[i], c[j]] = [c[j], c[i]];
    setCells(c);
  };
  return (
    <div className="kg-editor">
      <div className="toolbar small">
        <input className="grow" value={nb.title} onChange={(e) => setNb({ title: e.target.value })} aria-label="Notebook title" data-testid="kg-nb-title" />
        <select value={nb.type} onChange={(e) => setNb({ type: e.target.value })} aria-label="Kind">
          <option value="notebook">notebook (.ipynb)</option>
          <option value="script">script (.py)</option>
        </select>
        <button className="tool" onClick={() => saveBytes(toIpynb(cells, { title: nb.title }), `${slugify(nb.title)}.ipynb`, 'application/x-ipynb+json')} data-testid="kg-dl-ipynb">.ipynb</button>
        <button className="tool" onClick={() => saveBytes(toPy(cells), `${slugify(nb.title)}.py`, 'text/x-python')} data-testid="kg-dl-py">.py</button>
        <button className="tool" onClick={() => set({ cells: null, pushed: null })}>New</button>
      </div>
      <div className="kg-cells" data-testid="kg-cells">
        {cells.map((c, i) => (
          <div key={i} className={`kg-cell ${c.type}`}>
            <div className="kg-cell-bar small">
              <span className="muted">{c.type === 'code' ? `In [${i + 1}]` : 'Markdown'}</span>
              <span className="grow" />
              <button className="tool" onClick={() => setCells(cells.map((x, j) => (j === i ? { ...x, type: x.type === 'code' ? 'markdown' : 'code' } : x)))}>{c.type === 'code' ? 'md' : 'code'}</button>
              <button className="tool" onClick={() => move(i, -1)} aria-label="Move up">↑</button>
              <button className="tool" onClick={() => move(i, 1)} aria-label="Move down">↓</button>
              <button className="tool" onClick={() => add(i, 'code')}>+ code</button>
              <button className="tool" onClick={() => add(i, 'markdown')}>+ text</button>
              <button className="tool danger" onClick={() => setCells(cells.filter((_, j) => j !== i))} aria-label="Delete cell">✕</button>
            </div>
            <textarea spellCheck={c.type === 'markdown'} value={c.source} onChange={(e) => edit(i, e.target.value)} rows={Math.min(18, Math.max(2, c.source.split('\n').length + 1))} data-testid="kg-cell" />
          </div>
        ))}
        {!cells.length && <button className="tool" onClick={() => add(-1, 'code')}>+ code cell</button>}
      </div>
      <fieldset className="kg-run">
        <legend>Run on Kaggle</legend>
        <div className="row small wrap">
          <label>
            Competition <input value={nb.competition} onChange={(e) => setNb({ competition: e.target.value })} placeholder="e.g. titanic" />
          </label>
          <label>
            Datasets <input value={nb.datasets} onChange={(e) => setNb({ datasets: e.target.value })} placeholder="owner/dataset, …" />
          </label>
          <label>
            <input type="checkbox" checked={nb.enableGpu} onChange={(e) => setNb({ enableGpu: e.target.checked })} /> GPU
          </label>
          <label>
            <input type="checkbox" checked={nb.enableInternet} onChange={(e) => setNb({ enableInternet: e.target.checked })} /> internet
          </label>
          <label>
            <input type="checkbox" checked={!nb.isPrivate} onChange={(e) => setNb({ isPrivate: !e.target.checked })} /> public
          </label>
        </div>
        <div className="row small">
          <button className="btn" disabled={busy || !signedIn} onClick={push} data-testid="kg-push" title={signedIn ? `as ${slug}` : 'add your Kaggle token first'}>
            {busy ? 'Pushing…' : 'Push & run'}
          </button>
          {p.pushed && <button className="tool" onClick={watch}>Status</button>}
          {p.pushed?.url && (
            <a className="tool" href={p.pushed.url.startsWith('http') ? p.pushed.url : `${KAGGLE_WEB}${p.pushed.url}`} target="_blank" rel="noreferrer">
              Open on Kaggle
            </a>
          )}
          <span className="muted">{slug}</span>
        </div>
        {status && (
          <p className="small" data-testid="kg-status">
            Status: <strong>{status.status}</strong> {status.failureMessage && <span className="error">{status.failureMessage}</span>}
          </p>
        )}
        {outputs?.files?.length > 0 && (
          <ul className="kg-list small">
            {outputs.files.map((f) => (
              <li key={f.fileName}>
                <a href={f.url} target="_blank" rel="noreferrer">{f.fileName}</a>
              </li>
            ))}
          </ul>
        )}
        {err && <p className="error small" data-testid="kg-error">{err}</p>}
      </fieldset>
    </div>
  );
}

// ---------------------------------------------------------------- browse pages

function Search({ placeholder, onSearch, busy, testid }) {
  const [q, setQ] = useState('');
  return (
    <form
      className="row kg-search"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(q.trim());
      }}
    >
      <input className="grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} data-testid={testid} />
      <button className="btn" type="submit" disabled={busy}>{busy ? '…' : 'Search'}</button>
    </form>
  );
}

function NeedSignIn({ signedIn }) {
  return signedIn ? null : <p className="muted small">Add your Kaggle token on the Account page to browse and create.</p>;
}

function Competitions({ client, signedIn, set, toast }) {
  const { busy, err, run } = useCall();
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const [detail, setDetail] = useState({});
  const show = (c) => {
    setOpen(c);
    setDetail({});
    const name = c.ref.split('/').pop();
    run(async () => {
      const [files, board] = await Promise.all([client.dataFiles(name).catch(() => null), client.leaderboard(name).catch(() => null)]);
      const subs = await client.submissions(name).catch(() => null);
      setDetail({ files: files?.files || [], board: board?.submissions || [], subs: subs?.submissions || [] });
    });
  };
  const submit = (file) => {
    const name = open.ref.split('/').pop();
    run(async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const r = await client.submit(name, { name: file.name, bytes });
      toast(r.message || 'Submitted');
      show(open);
    });
  };
  return (
    <div className="kg-browse">
      <NeedSignIn signedIn={signedIn} />
      <Search placeholder="Search competitions (e.g. titanic, llm, playground)" busy={busy} testid="kg-comp-search" onSearch={(q) => run(async () => setList((await client.competitions({ search: q })).competitions || []))} />
      {err && <p className="error small">{err}</p>}
      {open ? (
        <div className="kg-detail">
          <button className="tool" onClick={() => setOpen(null)}>← all</button>
          <h4>{open.title}</h4>
          <p className="small muted">{open.description} · {open.reward} · {open.teamCount} teams · deadline {day(open.deadline)} · metric {open.evaluationMetric || '—'}</p>
          <div className="row small">
            <button className="btn" onClick={() => set({ page: 'notebooks', cells: STARTERS[1].cells({ competition: open.ref.split('/').pop() }), nb: { title: `${open.title} baseline`, type: 'notebook', isPrivate: true, enableGpu: false, enableInternet: false, competition: open.ref.split('/').pop(), datasets: '' } })}>
              New baseline notebook
            </button>
            <label className="tool file">
              Submit a file… <input type="file" accept=".csv,.zip,.gz" hidden onChange={(e) => e.target.files[0] && submit(e.target.files[0])} />
            </label>
            <a className="tool" href={`${KAGGLE_WEB}/competitions/${open.ref.split('/').pop()}`} target="_blank" rel="noreferrer">Open on Kaggle</a>
          </div>
          {detail.files && (
            <>
              <h5>Data ({detail.files.length})</h5>
              <ul className="kg-list small">{detail.files.slice(0, 30).map((f) => <li key={f.name}>{f.name} <span className="muted">{fmtBytes(f.totalBytes)}</span></li>)}</ul>
              <h5>Leaderboard</h5>
              <ol className="kg-list small">{detail.board.slice(0, 15).map((s) => <li key={s.teamId}>{s.teamName} <span className="muted">{s.score}</span></li>)}</ol>
              <h5>Your submissions</h5>
              <ul className="kg-list small">{detail.subs.length ? detail.subs.map((s) => <li key={s.ref}>{s.fileName} · {s.status} · public {s.publicScore || '—'} <span className="muted">{day(s.date)}</span></li>) : <li className="muted">none yet</li>}</ul>
            </>
          )}
        </div>
      ) : (
        <ul className="kg-list" data-testid="kg-comp-list">
          {(list || []).map((c) => (
            <li key={c.ref}>
              <span className="grow">
                <strong>{c.title}</strong> <span className="muted small">{c.category} · {c.reward} · {c.teamCount} teams · {day(c.deadline)}</span>
              </span>
              <button className="tool" onClick={() => show(c)}>Open</button>
            </li>
          ))}
          {list && !list.length && <li className="muted">No competitions found.</li>}
        </ul>
      )}
    </div>
  );
}

function Datasets({ client, signedIn, user, toast, set }) {
  const { busy, err, run } = useCall();
  const [list, setList] = useState(null);
  const [form, setForm] = useState(null);
  const create = (e) => {
    e.preventDefault();
    run(async () => {
      if (!user) throw new Error('add your Kaggle username on the Account page');
      const files = await Promise.all([...form.files].map(async (f) => ({ name: f.name, type: f.type || 'text/csv', bytes: new Uint8Array(await f.arrayBuffer()) })));
      const r = await client.createDataset({ ownerSlug: user, slug: slugify(form.title), title: form.title, isPrivate: form.isPrivate, subtitle: form.subtitle, files });
      if (r.error) throw new Error(r.error);
      toast(`Dataset ${r.status || 'created'}: ${r.ref || slugify(form.title)}`);
      setForm(null);
    });
  };
  return (
    <div className="kg-browse">
      <NeedSignIn signedIn={signedIn} />
      <Search placeholder="Search datasets" busy={busy} testid="kg-data-search" onSearch={(q) => run(async () => setList((await client.datasets({ search: q })).datasets || []))} />
      <div className="row small">
        <button className="tool" onClick={() => setForm(form ? null : { title: '', subtitle: '', isPrivate: true, files: [] })} disabled={!signedIn}>{form ? 'Cancel' : 'New dataset from files'}</button>
      </div>
      {form && (
        <form className="kg-form" onSubmit={create}>
          <input required minLength={6} placeholder="Title (6+ characters)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input placeholder="Subtitle" value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} />
          <input type="file" multiple required onChange={(e) => setForm({ ...form, files: e.target.files })} />
          <label className="small">
            <input type="checkbox" checked={!form.isPrivate} onChange={(e) => setForm({ ...form, isPrivate: !e.target.checked })} /> public
          </label>
          <button className="btn" type="submit" disabled={busy}>Upload & create</button>
        </form>
      )}
      {err && <p className="error small">{err}</p>}
      <ul className="kg-list">
        {(list || []).map((d) => (
          <li key={d.ref}>
            <span className="grow">
              <strong>{d.title}</strong> <span className="muted small">{d.ref} · {fmtBytes(d.totalBytes)} · {d.downloadCount} downloads · usability {d.usabilityRating ? d.usabilityRating.toFixed(2) : '—'}</span>
            </span>
            <button className="tool" onClick={() => set({ page: 'notebooks', cells: STARTERS[2].cells({ dataset: d.ref }), nb: { title: `${d.title} profile`, type: 'notebook', isPrivate: true, enableGpu: false, enableInternet: false, competition: '', datasets: d.ref } })}>Notebook</button>
            <a className="tool" href={`${KAGGLE_WEB}/datasets/${d.ref}`} target="_blank" rel="noreferrer">Open</a>
          </li>
        ))}
        {list && !list.length && <li className="muted">No datasets found.</li>}
      </ul>
    </div>
  );
}

function Models({ client, signedIn, user, toast, set }) {
  const { busy, err, run } = useCall();
  const [list, setList] = useState(null);
  const [form, setForm] = useState(null);
  const create = (e) => {
    e.preventDefault();
    run(async () => {
      if (!user) throw new Error('add your Kaggle username on the Account page');
      const r = await client.createModel({ ownerSlug: user, slug: slugify(form.title), title: form.title, subtitle: form.subtitle, description: form.description, isPrivate: form.isPrivate });
      if (r.error) throw new Error(r.error);
      toast(`Model created: ${r.ref || slugify(form.title)} (add a framework instance and files on Kaggle)`);
      setForm(null);
    });
  };
  return (
    <div className="kg-browse">
      <NeedSignIn signedIn={signedIn} />
      <Search placeholder="Search models (e.g. gemma, llama, bert)" busy={busy} testid="kg-model-search" onSearch={(q) => run(async () => setList((await client.models({ search: q })).models || []))} />
      <div className="row small">
        <button className="tool" onClick={() => setForm(form ? null : { title: '', subtitle: '', description: '', isPrivate: true })} disabled={!signedIn}>{form ? 'Cancel' : 'New model'}</button>
      </div>
      {form && (
        <form className="kg-form" onSubmit={create}>
          <input required placeholder="Model title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input placeholder="Subtitle" value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} />
          <textarea rows={3} placeholder="Model card: what it does, data, limits" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <label className="small">
            <input type="checkbox" checked={!form.isPrivate} onChange={(e) => setForm({ ...form, isPrivate: !e.target.checked })} /> public
          </label>
          <button className="btn" type="submit" disabled={busy}>Create model</button>
        </form>
      )}
      {err && <p className="error small">{err}</p>}
      <ul className="kg-list">
        {(list || []).map((m) => (
          <li key={m.ref}>
            <span className="grow">
              <strong>{m.title}</strong> <span className="muted small">{m.ref} · {m.subtitle} · {m.voteCount} votes</span>
            </span>
            <button className="tool" onClick={() => set({ page: 'notebooks', cells: STARTERS[3].cells({ model: m.ref }), nb: { title: `Try ${m.title}`, type: 'notebook', isPrivate: true, enableGpu: true, enableInternet: true, competition: '', datasets: '' } })}>Notebook</button>
            <a className="tool" href={`${KAGGLE_WEB}/models/${m.ref}`} target="_blank" rel="noreferrer">Open</a>
          </li>
        ))}
        {list && !list.length && <li className="muted">No models found.</li>}
      </ul>
    </div>
  );
}

function Benchmarks({ client, signedIn, set }) {
  const { busy, err, run } = useCall();
  const [models, setModels] = useState(null);
  const [ref, setRef] = useState('');
  const [board, setBoard] = useState(null);
  return (
    <div className="kg-browse">
      <NeedSignIn signedIn={signedIn} />
      <p className="small muted">Kaggle Benchmarks rank AI models on shared tasks. Look up a benchmark's leaderboard and tasks, list the models Kaggle benchmarks, or start your own benchmark notebook.</p>
      <form
        className="row kg-search"
        onSubmit={(e) => {
          e.preventDefault();
          const r = parseRef(ref);
          if (!r) return;
          run(async () => {
            const [lb, tasks] = await Promise.all([client.benchmarkLeaderboard(r.owner, r.slug), client.benchmarkTasks({ ownerSlug: r.owner, benchmarkSlug: r.slug }).catch(() => ({ tasks: [] }))]);
            setBoard({ lb, tasks: tasks.tasks || [] });
          });
        }}
      >
        <input className="grow" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="benchmark: owner/slug or its kaggle.com/benchmarks URL" data-testid="kg-bench-ref" />
        <button className="btn" type="submit" disabled={busy}>Leaderboard</button>
      </form>
      <div className="row small">
        <button className="tool" disabled={!signedIn || busy} onClick={() => run(async () => setModels((await client.benchmarkModels()).benchmarkModels || []))}>Benchmarked models</button>
        <button className="tool" onClick={() => set({ page: 'notebooks', cells: STARTERS[4].cells({}), nb: { title: 'Model benchmark', type: 'notebook', isPrivate: true, enableGpu: false, enableInternet: false, competition: '', datasets: '' } })}>New benchmark notebook</button>
        <button className="tool" onClick={() => set({ page: 'notebooks', cells: STARTERS[5].cells({}), nb: { title: 'LLM evaluation', type: 'notebook', isPrivate: true, enableGpu: true, enableInternet: true, competition: '', datasets: '' } })}>New LLM eval notebook</button>
      </div>
      {err && <p className="error small">{err}</p>}
      {board && <Leaderboard data={board} />}
      {models && (
        <ul className="kg-list small">
          {models.map((m, i) => <li key={m.id || i}>{m.displayName || m.name || m.slug || JSON.stringify(m).slice(0, 80)}</li>)}
          {!models.length && <li className="muted">none</li>}
        </ul>
      )}
    </div>
  );
}

/** Benchmark leaderboards come in a few shapes; show rows of { name, score } wherever they are. */
function Leaderboard({ data }) {
  const rows = useMemo(() => {
    const lb = data.lb || {};
    const arr = Object.values(lb).find((v) => Array.isArray(v)) || [];
    return arr.slice(0, 30).map((r, i) => {
      const name = r.modelDisplayName || r.displayName || r.modelName || r.name || r.teamName || `#${i + 1}`;
      const score = r.score ?? r.averageScore ?? r.overallScore ?? (r.scores ? JSON.stringify(r.scores).slice(0, 40) : '');
      return { name, score };
    });
  }, [data]);
  return (
    <div className="kg-detail">
      <h5>Leaderboard</h5>
      <ol className="kg-list small">{rows.length ? rows.map((r, i) => <li key={i}>{r.name} <span className="muted">{String(r.score)}</span></li>) : <li className="muted">no rows returned</li>}</ol>
      {data.tasks.length > 0 && (
        <>
          <h5>Tasks ({data.tasks.length})</h5>
          <ul className="kg-list small">{data.tasks.slice(0, 30).map((t, i) => <li key={i}>{t.slug?.taskSlug || t.slug?.slug || t.url || `task ${i + 1}`} <span className="muted">{t.description?.slice(0, 80)}</span></li>)}</ul>
        </>
      )}
    </div>
  );
}
