/**
 * Kaggle from the workspace: the same API the official kaggle CLI uses (kagglesdk): every call is
 * POST https://api.kaggle.com/v1/<service>/<Method> with a camelCase JSON body. Auth is your own
 * Kaggle API token (Bearer, from kaggle.com > Settings > API) or a legacy kaggle.json
 * username + key (Basic). Browsers go through the server edition's pass-through relay
 * (/api/kaggle/relay), which forwards the token and never keeps it.
 *
 * Also here: notebooks as cells -> .ipynb (nbformat 4) and .py (percent cells), and starter
 * notebooks for competitions, datasets, models and benchmarks. The workspace never runs Python;
 * Kaggle runs the notebooks you push.
 */

export const KAGGLE_API = 'https://api.kaggle.com/v1';
export const KAGGLE_WEB = 'https://www.kaggle.com';

export function authHeader({ token, username, key } = {}) {
  if (token) return `Bearer ${token.trim()}`;
  if (username && key) return `Basic ${btoa(`${username.trim()}:${key.trim()}`)}`;
  return null;
}

/** One API call. relay: the API base of the server edition ('' = call Kaggle directly). */
export async function kaggleCall(service, method, body = {}, { creds, relay = '', fetchImpl = (...a) => fetch(...a), signal } = {}) {
  const auth = authHeader(creds);
  if (!auth) throw new Error('add your Kaggle API token first (kaggle.com → Settings → API → Create new token)');
  const url = relay ? `${relay.replace(/\/$/, '')}/api/kaggle/relay/${service}/${method}` : `${KAGGLE_API}/${service}/${method}`;
  let r;
  try {
    r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth }, body: JSON.stringify(clean(body)), signal });
  } catch (e) {
    throw new Error(relay ? `Kaggle relay unreachable: ${e.message}` : `Kaggle did not answer this browser directly (${e.message}). Use the server edition, whose relay passes your request through.`);
  }
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text.slice(0, 300) };
  }
  if (!r.ok) {
    const msg = data?.message || data?.error || r.statusText;
    throw Object.assign(new Error(r.status === 401 || r.status === 403 ? `Kaggle refused the token (${r.status}): ${msg}` : `Kaggle ${method} failed (${r.status}): ${msg}`), { status: r.status, data });
  }
  return data;
}

/** Drop empty values, as the SDK does (ignore_defaults). */
function clean(o) {
  if (Array.isArray(o)) return o.map(clean);
  if (!o || typeof o !== 'object') return o;
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    out[k] = clean(v);
  }
  return out;
}

const S = {
  comp: 'competitions.CompetitionApiService',
  data: 'datasets.DatasetApiService',
  kern: 'kernels.KernelsApiService',
  model: 'models.ModelApiService',
  bench: 'benchmarks.BenchmarksApiService',
  task: 'benchmarks.BenchmarkTasksApiService',
  blob: 'blobs.BlobApiService',
};

/** A client bound to credentials and a relay. Every method returns Kaggle's JSON (camelCase). */
export function kaggleClient(opts) {
  const call = (svc, m, body) => kaggleCall(svc, m, body, opts);
  const put = async (createUrl, bytes, type = 'application/octet-stream') => {
    const url = opts.relay ? `${opts.relay.replace(/\/$/, '')}/api/kaggle/relay/upload?url=${encodeURIComponent(createUrl)}` : createUrl;
    const r = await (opts.fetchImpl || fetch)(url, { method: 'PUT', headers: { 'content-type': type }, body: bytes });
    if (!r.ok) throw new Error(`upload failed (${r.status})`);
  };
  const now = () => Math.floor(Date.now() / 1000);
  return {
    call,
    // competitions
    competitions: ({ search, page = 1 } = {}) => call(S.comp, 'ListCompetitions', { search, page }),
    competition: (competitionName) => call(S.comp, 'GetCompetition', { competitionName }),
    dataFiles: (competitionName) => call(S.comp, 'ListDataFiles', { competitionName, pageSize: 200 }),
    leaderboard: (competitionName) => call(S.comp, 'GetLeaderboard', { competitionName, pageSize: 50 }),
    submissions: (competitionName) => call(S.comp, 'ListSubmissions', { competitionName, pageSize: 20 }),
    /** Upload a submission file and submit it. */
    async submit(competitionName, { name, bytes, description }) {
      const start = await call(S.comp, 'StartSubmissionUpload', { competitionName, fileName: name, contentLength: bytes.byteLength, lastModifiedEpochSeconds: now() });
      await put(start.createUrl, bytes, 'text/csv');
      return call(S.comp, 'CreateSubmission', { competitionName, blobFileTokens: start.token, submissionDescription: description || 'Submitted from Omni Workspace' });
    },
    // datasets
    datasets: ({ search, user, page = 1 } = {}) => call(S.data, 'ListDatasets', { search, user, page }),
    datasetFiles: (ownerSlug, datasetSlug) => call(S.data, 'ListDatasetFiles', { ownerSlug, datasetSlug, pageSize: 200 }),
    /** Create a dataset from files ({ name, bytes, type }[]). */
    async createDataset({ ownerSlug, slug, title, isPrivate = true, licenseName = 'CC0-1.0', subtitle, description, files }) {
      const tokens = [];
      for (const f of files) {
        const start = await call(S.blob, 'StartBlobUpload', { type: 'DATASET', name: f.name, contentType: f.type || 'application/octet-stream', contentLength: f.bytes.byteLength, lastModifiedEpochSeconds: now() });
        await put(start.createUrl, f.bytes, f.type);
        tokens.push({ token: start.token });
      }
      return call(S.data, 'CreateDataset', { ownerSlug, slug, title, isPrivate, licenseName, subtitle, description, files: tokens });
    },
    // notebooks (kernels)
    kernels: ({ search, user, competition, dataset, page = 1, pageSize = 20 } = {}) => call(S.kern, 'ListKernels', { search, user, competition, dataset, page, pageSize }),
    /** Create or update a notebook / script on Kaggle and start a run. */
    pushKernel: ({ slug, title, text, kernelType = 'notebook', language = 'python', isPrivate = true, enableGpu = false, enableTpu = false, enableInternet = true, competitionDataSources = [], datasetDataSources = [], kernelDataSources = [], modelDataSources = [] }) =>
      call(S.kern, 'SaveKernel', { slug, newTitle: title, text, kernelType, language, isPrivate, enableGpu, enableTpu, enableInternet, competitionDataSources, datasetDataSources, kernelDataSources, modelDataSources }),
    kernelStatus: (userName, kernelSlug) => call(S.kern, 'GetKernelSessionStatus', { userName, kernelSlug }),
    kernelOutput: (userName, kernelSlug) => call(S.kern, 'ListKernelSessionOutput', { userName, kernelSlug, pageSize: 100 }),
    pullKernel: (userName, kernelSlug) => call(S.kern, 'GetKernel', { userName, kernelSlug }),
    // models
    models: ({ search, owner } = {}) => call(S.model, 'ListModels', { search, owner, pageSize: 20 }),
    model: (ownerSlug, modelSlug) => call(S.model, 'GetModel', { ownerSlug, modelSlug }),
    createModel: ({ ownerSlug, slug, title, subtitle, description, isPrivate = true }) => call(S.model, 'CreateModel', { ownerSlug, slug, title, subtitle, description, isPrivate }),
    // benchmarks
    benchmarkModels: () => call(S.bench, 'ListBenchmarkModels', { pageSize: 50 }),
    benchmarkLeaderboard: (ownerSlug, benchmarkSlug) => call(S.bench, 'GetBenchmarkLeaderboard', { ownerSlug, benchmarkSlug }),
    benchmarkTasks: ({ ownerSlug, benchmarkSlug, regexFilter } = {}) => call(S.task, 'ListBenchmarkTasks', { ownerSlug, benchmarkSlug, regexFilter, pageSize: 50 }),
  };
}

/** "owner/slug" from a ref or a kaggle.com URL. */
export function parseRef(s) {
  const str = String(s || '').trim();
  const m = /kaggle\.com\/(?:code|datasets|models|competitions|benchmarks)\/([\w.-]+)\/([\w.-]+)/.exec(str) || /^([\w.-]+)\/([\w.-]+)/.exec(str);
  return m ? { owner: m[1], slug: m[2] } : null;
}

export const slugify = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'omni-notebook';

// ---------------------------------------------------------------- notebooks

/** cells: [{ type: 'code' | 'markdown', source: string }] -> .ipynb JSON string (nbformat 4.5). */
export function toIpynb(cells, { title = '' } = {}) {
  const lines = (s) => {
    const parts = String(s).split('\n');
    return parts.map((l, i) => (i < parts.length - 1 ? `${l}\n` : l)).filter((l, i, a) => l !== '' || i < a.length - 1);
  };
  const nb = {
    cells: cells.map((c, i) => ({
      cell_type: c.type === 'markdown' ? 'markdown' : 'code',
      id: `cell-${i + 1}`,
      metadata: {},
      source: lines(c.source),
      ...(c.type === 'markdown' ? {} : { execution_count: null, outputs: [] }),
    })),
    metadata: {
      kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
      language_info: { name: 'python', pygments_lexer: 'ipython3' },
      ...(title ? { title } : {}),
    },
    nbformat: 4,
    nbformat_minor: 5,
  };
  return JSON.stringify(nb, null, 1);
}

/** .ipynb JSON -> cells (outputs are dropped). */
export function fromIpynb(json) {
  const nb = typeof json === 'string' ? JSON.parse(json) : json;
  if (!Array.isArray(nb?.cells)) throw new Error('not a Jupyter notebook (no cells)');
  return nb.cells.filter((c) => c.cell_type === 'code' || c.cell_type === 'markdown').map((c) => ({ type: c.cell_type, source: Array.isArray(c.source) ? c.source.join('') : String(c.source || '') }));
}

/** cells -> a .py script with "# %%" cell markers (VS Code / Jupytext percent format). */
export function toPy(cells) {
  return `${cells
    .map((c) =>
      c.type === 'markdown'
        ? `# %% [markdown]\n${String(c.source)
            .split('\n')
            .map((l) => (l ? `# ${l}` : '#'))
            .join('\n')}`
        : `# %%\n${c.source}`,
    )
    .join('\n\n')}\n`;
}

/** .py with percent markers -> cells; a script without markers is one code cell. */
export function fromPy(text) {
  const src = String(text).replace(/\r\n/g, '\n');
  if (!/^# %%/m.test(src)) return [{ type: 'code', source: src.trim() }];
  const out = [];
  for (const chunk of src.split(/^(?=# %%)/m)) {
    const m = /^# %%(.*)\n?([\s\S]*)$/.exec(chunk);
    if (!m) continue;
    const md = /\[markdown\]/.test(m[1]);
    const body = m[2].replace(/\n+$/, '');
    out.push(md ? { type: 'markdown', source: body.split('\n').map((l) => l.replace(/^# ?/, '')).join('\n') } : { type: 'code', source: body });
  }
  return out;
}

// ---------------------------------------------------------------- starters

const md = (source) => ({ type: 'markdown', source });
const code = (source) => ({ type: 'code', source });

/** Starter notebooks. ctx: { competition, dataset, model, target } fill the placeholders. */
export const STARTERS = [
  {
    id: 'eda',
    title: 'Exploratory data analysis',
    blurb: 'Load every CSV in /kaggle/input, shapes, types, missing values, distributions and correlations.',
    cells: (c) => [
      md(`# Exploratory data analysis${c.competition ? ` · ${c.competition}` : ''}\nCreated in Omni Workspace.`),
      code("import os\nimport numpy as np\nimport pandas as pd\nimport matplotlib.pyplot as plt\n\nfor root, _, files in os.walk('/kaggle/input'):\n    for f in files:\n        print(os.path.join(root, f))"),
      code("csvs = [os.path.join(r, f) for r, _, fs in os.walk('/kaggle/input') for f in fs if f.endswith('.csv')]\nframes = {os.path.basename(p): pd.read_csv(p) for p in csvs[:5]}\nfor name, df in frames.items():\n    print(name, df.shape)\n    display(df.head())"),
      code("df = next(iter(frames.values()))\ndisplay(df.describe(include='all').T)\nmissing = df.isna().mean().sort_values(ascending=False)\nmissing[missing > 0].plot.barh(figsize=(6, 4), title='Missing share'); plt.show()"),
      code("num = df.select_dtypes('number')\nif num.shape[1] > 1:\n    plt.figure(figsize=(7, 6)); plt.imshow(num.corr(), cmap='coolwarm', vmin=-1, vmax=1)\n    plt.xticks(range(num.shape[1]), num.columns, rotation=90); plt.yticks(range(num.shape[1]), num.columns)\n    plt.colorbar(); plt.title('Correlation'); plt.show()"),
    ],
  },
  {
    id: 'baseline',
    title: 'Baseline model + submission',
    blurb: 'Gradient-boosted baseline with cross-validation; writes submission.csv for the competition.',
    cells: (c) => [
      md(`# Baseline${c.competition ? ` for ${c.competition}` : ''}\nTarget column: \`${c.target || 'target'}\`. Change it below if needed.`),
      code(`import glob, numpy as np, pandas as pd\nfrom sklearn.model_selection import KFold, cross_val_score\nfrom sklearn.ensemble import HistGradientBoostingRegressor, HistGradientBoostingClassifier\n\nTARGET = '${c.target || 'target'}'\ntrain = pd.read_csv(glob.glob('/kaggle/input/**/train*.csv', recursive=True)[0])\ntest = pd.read_csv(glob.glob('/kaggle/input/**/test*.csv', recursive=True)[0])\nprint(train.shape, test.shape)`),
      code("y = train.pop(TARGET)\nfeatures = [c for c in train.columns if c in test.columns]\nX = pd.get_dummies(train[features], dummy_na=True)\nXt = pd.get_dummies(test[features], dummy_na=True).reindex(columns=X.columns, fill_value=0)\nclassify = y.nunique() <= 20\nmodel = HistGradientBoostingClassifier() if classify else HistGradientBoostingRegressor()\nscores = cross_val_score(model, X, y, cv=KFold(5, shuffle=True, random_state=0))\nprint('CV', scores.mean().round(4), '+/-', scores.std().round(4))"),
      code("model.fit(X, y)\nid_col = test.columns[0]\nsub = pd.DataFrame({id_col: test[id_col], TARGET: model.predict(Xt)})\nsub.to_csv('submission.csv', index=False)\nsub.head()"),
    ],
  },
  {
    id: 'dataset',
    title: 'Dataset profile',
    blurb: 'Profile a dataset you attach: columns, cardinality, outliers, and a tidy data card.',
    cells: (c) => [
      md(`# Dataset profile${c.dataset ? ` · ${c.dataset}` : ''}`),
      code("import glob, pandas as pd\npath = sorted(glob.glob('/kaggle/input/**/*.csv', recursive=True))[0]\ndf = pd.read_csv(path)\nprint(path, df.shape)"),
      code("card = pd.DataFrame({'dtype': df.dtypes.astype(str), 'missing': df.isna().mean().round(3), 'unique': df.nunique(), 'example': df.iloc[0]})\ncard"),
      code("num = df.select_dtypes('number')\nq1, q3 = num.quantile(0.25), num.quantile(0.75)\noutliers = ((num < q1 - 1.5 * (q3 - q1)) | (num > q3 + 1.5 * (q3 - q1))).mean().round(3)\noutliers.sort_values(ascending=False).head(10)"),
    ],
  },
  {
    id: 'model',
    title: 'Use a Kaggle model',
    blurb: 'Load a model from Kaggle Models (attach it as an input) and run a first prediction.',
    cells: (c) => [
      md(`# Using a Kaggle model${c.model ? ` · ${c.model}` : ''}\nAttach the model under **Add input → Models**, then run.`),
      code("import os\nfor root, _, files in os.walk('/kaggle/input'):\n    for f in files[:20]:\n        print(os.path.join(root, f))"),
      code("# Example for a Hugging Face style transformers model attached from Kaggle Models\nimport glob\nfrom transformers import AutoTokenizer, AutoModelForCausalLM\npath = os.path.dirname(sorted(glob.glob('/kaggle/input/**/config.json', recursive=True))[0])\ntok = AutoTokenizer.from_pretrained(path)\nlm = AutoModelForCausalLM.from_pretrained(path, device_map='auto')\nout = lm.generate(**tok('Omni Workspace is', return_tensors='pt').to(lm.device), max_new_tokens=40)\nprint(tok.decode(out[0], skip_special_tokens=True))"),
    ],
  },
  {
    id: 'benchmark',
    title: 'Benchmark: compare models',
    blurb: 'A small, honest benchmark: same split, several models, scores and timings in one table.',
    cells: (c) => [
      md(`# Model benchmark${c.competition ? ` · ${c.competition}` : ''}\nSame data, same folds, every model timed. Publish the table with the notebook.`),
      code(`import glob, time, numpy as np, pandas as pd\nfrom sklearn.model_selection import KFold, cross_val_score\nfrom sklearn.linear_model import LogisticRegression, Ridge\nfrom sklearn.ensemble import RandomForestClassifier, RandomForestRegressor, HistGradientBoostingClassifier, HistGradientBoostingRegressor\n\nTARGET = '${c.target || 'target'}'\ntrain = pd.read_csv(glob.glob('/kaggle/input/**/train*.csv', recursive=True)[0])\ny = train.pop(TARGET)\nX = pd.get_dummies(train, dummy_na=True).fillna(0)\nclassify = y.nunique() <= 20`),
      code("models = {'linear': LogisticRegression(max_iter=2000) if classify else Ridge(), 'forest': (RandomForestClassifier if classify else RandomForestRegressor)(n_estimators=200, n_jobs=-1), 'boosting': HistGradientBoostingClassifier() if classify else HistGradientBoostingRegressor()}\nrows = []\nfor name, m in models.items():\n    t = time.time(); s = cross_val_score(m, X, y, cv=KFold(5, shuffle=True, random_state=0))\n    rows.append({'model': name, 'score': s.mean(), 'std': s.std(), 'seconds': time.time() - t})\nboard = pd.DataFrame(rows).sort_values('score', ascending=False)\nboard.to_csv('benchmark.csv', index=False)\nboard"),
    ],
  },
  {
    id: 'llm-eval',
    title: 'LLM evaluation task',
    blurb: 'Score a language model on your own question set (exact-match and a judge rubric); results to CSV.',
    cells: () => [
      md('# LLM evaluation task\nWrite your questions and expected answers, run a model, score exact match. Attach a model under Add input → Models, or call an API with a Kaggle secret.'),
      code("import pandas as pd\ncases = pd.DataFrame([\n    {'q': 'What is 17 * 23?', 'a': '391'},\n    {'q': 'Capital of Australia?', 'a': 'Canberra'},\n    {'q': 'Next in 2, 5, 8, 11?', 'a': '14'},\n])\ncases"),
      code("def answer(q: str) -> str:\n    # replace with your model call (transformers pipeline, or an API using a Kaggle secret)\n    return ''\n\ncases['got'] = cases.q.map(answer)\ncases['exact'] = cases.apply(lambda r: r.a.strip().lower() in str(r.got).strip().lower(), axis=1)\nprint('exact match', cases.exact.mean())\ncases.to_csv('llm_eval.csv', index=False)"),
    ],
  },
  { id: 'blank', title: 'Blank notebook', blurb: 'One markdown cell and one code cell.', cells: () => [md('# New notebook'), code("import numpy as np\nimport pandas as pd\nprint('hello Kaggle')")] },
];
