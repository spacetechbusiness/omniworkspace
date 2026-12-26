import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalogue, searchTemplates, materialize, normalizeDiagram, layoutDiagram, DIAGRAM_TOOL } from '../src/packs/omni_office_pack/lib/templates.js';
import { kaggleCall, kaggleClient, authHeader, toIpynb, fromIpynb, toPy, fromPy, STARTERS, parseRef, slugify } from '../src/packs/omni_ai_pack/lib/kaggle.js';
import { validate } from '../src/ai/agent.js';

test('templates: the whole ootw library loads and every template opens as a real window', async () => {
  const { families, templates } = await loadCatalogue();
  assert.ok(templates.length >= 100, `${templates.length} templates`);
  assert.deepEqual(families.map((f) => f.id), ['babok', 'product', 'tech', 'discipline', 'industry', 'region']);
  const kinds = { doc: 'doc', sheet: 'sheet', deck: 'slides', diagram: 'whiteboard' };
  for (const t of templates) {
    const w = materialize(t);
    assert.equal(w.kind, kinds[t.kind], t.id);
    if (t.kind === 'doc') assert.ok(w.props.text.startsWith(`# ${t.title}`) && w.props.text.includes('## '), t.id);
    if (t.kind === 'sheet') assert.equal(w.props.cells['0:0'], String(t.columns[0]), t.id);
    if (t.kind === 'deck') assert.equal(w.props.slides.length, t.slides.length, t.id);
    if (t.kind === 'diagram') assert.equal(w.props.diagram.nodes.length, t.nodes.length, t.id);
  }
  const brd = searchTemplates(templates, 'business requirements');
  assert.ok(brd.some((t) => t.id === 'babok-brd'));
  assert.ok(searchTemplates(templates, '', 'tech').every((t) => t.family === 'tech'));
  assert.equal(searchTemplates(templates, 'zzzz-no-such').length, 0);
});

test('AI diagrams: model output is repaired (ids, shapes, dangling edges) and laid out in layers', () => {
  const d = normalizeDiagram({
    title: 'Loan',
    nodes: [{ id: 'a', label: 'Start', shape: 'terminator' }, { id: 'b', label: 'Credit ok?', shape: 'hexagon' }, { label: 'Approve' }, { id: 'a', label: 'Duplicate id' }, null],
    edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'n3', label: 'Yes' }, { from: 'b', to: 'ghost' }, { from: 'a', to: 'b' }, { from: 'n3', to: 'n3' }],
  });
  assert.deepEqual(d.nodes.map((n) => n.id), ['a', 'b', 'n3', 'a_']);
  assert.equal(d.nodes[1].shape, 'decision'); // unknown shape, label ends with ?
  assert.equal(d.edges.length, 2); // dangling, duplicate and self edges dropped
  const y = Object.fromEntries(d.nodes.map((n) => [n.id, n.y]));
  assert.ok(y.a < y.b && y.b < y.n3, 'layers follow the flow');
  // a loop back (cycle) still lays out every node
  const loop = layoutDiagram([{ id: 'x' }, { id: 'y' }, { id: 'z' }], [{ from: 'x', to: 'y' }, { from: 'y', to: 'z' }, { from: 'z', to: 'y' }]);
  assert.ok(loop.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)));
  assert.throws(() => normalizeDiagram({ nodes: [] }), /no nodes/);
  // the structured-output tool schema accepts a good answer and rejects a bad one
  assert.equal(validate(DIAGRAM_TOOL.schema, { title: 't', nodes: [{ id: 'a', label: 'A', shape: 'box' }], edges: [{ from: 'a', to: 'a', label: '' }] }), null);
  assert.ok(validate(DIAGRAM_TOOL.schema, { title: 't', nodes: [{ id: 'a', label: 'A', shape: 'blob' }], edges: [] }));
});

test('Kaggle: calls are POST <service>/<Method> with camelCase JSON, Bearer or Basic auth, via the relay', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('StartSubmissionUpload')) return new Response(JSON.stringify({ token: 'tok1', createUrl: 'https://storage.googleapis.com/up/1' }), { status: 200 });
    if (url.includes('fail')) return new Response(JSON.stringify({ message: 'nope' }), { status: 401 });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  assert.equal(authHeader({ token: ' KGAT_x ' }), 'Bearer KGAT_x');
  assert.equal(authHeader({ username: 'ann', key: 'k1' }), `Basic ${btoa('ann:k1')}`);
  assert.equal(authHeader({}), null);
  await assert.rejects(() => kaggleCall('kernels.KernelsApiService', 'ListKernels', {}, { creds: {}, fetchImpl }), /token/);

  const k = kaggleClient({ creds: { token: 'KGAT_x' }, relay: 'https://api.example.com/', fetchImpl });
  await k.pushKernel({ slug: 'ann/my-nb', title: 'My nb', text: '{}', enableGpu: true });
  assert.equal(calls[0].url, 'https://api.example.com/api/kaggle/relay/kernels.KernelsApiService/SaveKernel');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.authorization, 'Bearer KGAT_x');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(Object.keys(body).sort(), ['enableGpu', 'enableInternet', 'enableTpu', 'isPrivate', 'kernelType', 'language', 'newTitle', 'slug', 'text']); // empty lists dropped
  assert.equal(body.kernelType, 'notebook');
  // submission: start upload -> PUT through the relay -> create
  await k.submit('titanic', { name: 'submission.csv', bytes: new TextEncoder().encode('id,y\n1,0\n') });
  assert.match(calls[1].url, /CompetitionApiService\/StartSubmissionUpload$/);
  assert.equal(JSON.parse(calls[1].init.body).contentLength, 9);
  assert.equal(calls[2].url, `https://api.example.com/api/kaggle/relay/upload?url=${encodeURIComponent('https://storage.googleapis.com/up/1')}`);
  assert.equal(calls[2].init.method, 'PUT');
  assert.equal(JSON.parse(calls[3].init.body).blobFileTokens, 'tok1');
  // direct (client edition) and errors
  const direct = kaggleClient({ creds: { token: 't' }, fetchImpl });
  await direct.models({ search: 'gemma' });
  assert.equal(calls[4].url, 'https://api.kaggle.com/v1/models.ModelApiService/ListModels');
  await assert.rejects(() => kaggleCall('x.FailService', 'Go', {}, { creds: { token: 't' }, fetchImpl: async () => new Response('{"message":"bad token"}', { status: 401 }) }), /refused the token/);
});

test('notebooks: cells <-> .ipynb (nbformat 4) and .py percent format round-trip; starters are valid', () => {
  const cells = [
    { type: 'markdown', source: '# Title\nSome *text*' },
    { type: 'code', source: 'import pandas as pd\nprint(1)' },
    { type: 'code', source: 'x = 2' },
  ];
  const nb = JSON.parse(toIpynb(cells, { title: 'T' }));
  assert.equal(nb.nbformat, 4);
  assert.equal(nb.cells.length, 3);
  assert.deepEqual(nb.cells[1].source, ['import pandas as pd\n', 'print(1)']);
  assert.deepEqual(nb.cells[1].outputs, []);
  assert.equal(nb.metadata.kernelspec.language, 'python');
  assert.deepEqual(fromIpynb(JSON.stringify(nb)), cells);
  const py = toPy(cells);
  assert.match(py, /^# %% \[markdown\]\n# # Title\n# Some \*text\*\n\n# %%\nimport pandas/);
  assert.deepEqual(fromPy(py), cells);
  assert.deepEqual(fromPy('print(1)\n'), [{ type: 'code', source: 'print(1)' }]);
  assert.throws(() => fromIpynb('{"x":1}'), /not a Jupyter notebook/);
  for (const s of STARTERS) {
    const c = s.cells({ competition: 'titanic', target: 'Survived', dataset: 'a/b', model: 'google/gemma' });
    assert.ok(c.length >= 2 && c.every((x) => ['code', 'markdown'].includes(x.type) && typeof x.source === 'string'), s.id);
    assert.doesNotThrow(() => JSON.parse(toIpynb(c)));
  }
  assert.match(STARTERS.find((s) => s.id === 'baseline').cells({ target: 'Survived' })[1].source, /TARGET = 'Survived'/);
  assert.deepEqual(parseRef('https://www.kaggle.com/code/ann/my-nb'), { owner: 'ann', slug: 'my-nb' });
  assert.deepEqual(parseRef('ann/data-set'), { owner: 'ann', slug: 'data-set' });
  assert.equal(slugify('  My Great Notebook!! v2 '), 'my-great-notebook-v2');
});
