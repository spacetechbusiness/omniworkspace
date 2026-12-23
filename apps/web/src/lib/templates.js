/**
 * Templates -> board windows. The catalogue (business analysis, product, technical, discipline,
 * industry and regional templates from the ootw business product library) is loaded on demand;
 * these functions turn one template into a window of the matching app:
 *   doc     -> Docs (markdown: headings, guidance in italics, prompts to fill in)
 *   sheet   -> Sheets (header row + seed rows)
 *   deck    -> Slides (one slide per section, bullets)
 *   diagram -> Whiteboard diagram layer (shapes + connectors, editable labels)
 * AI-made flow diagrams come back through normalizeDiagram, which repairs what a model may get
 * wrong (missing ids, unknown shapes, edges to nowhere, no coordinates) before anything is drawn.
 */

export const SHAPES = ['box', 'process', 'decision', 'terminator', 'io', 'store', 'wide', 'component', 'interface', 'actor', 'lifeline', 'message', 'entity'];

export async function loadCatalogue() {
  const m = await import('../data/templates/templates.js');
  return { families: m.families, templates: m.allTemplates };
}

/** Text a search box matches against. */
export const haystack = (t) => [t.title, t.summary, t.group, t.family, ...(t.tags || [])].join(' ').toLowerCase();

export function searchTemplates(templates, q = '', family = '') {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return templates.filter((t) => (!family || t.family === family) && words.every((w) => haystack(t).includes(w)));
}

function docMarkdown(t) {
  const out = [`# ${t.title}`, '', t.summary ? `_${t.summary}_` : '', ''];
  for (const s of t.sections || []) {
    out.push(`## ${s.heading}`);
    if (s.guidance) out.push(`_${s.guidance}_`);
    out.push('');
    for (const line of String(s.body || '').split('\n')) out.push(/^\s*[-*\d]/.test(line) || !line.trim() ? line : `- ${line}`);
    out.push('');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** { kind, title, props } for dispatch({ type: 'open', ... }). */
export function materialize(t) {
  switch (t.kind) {
    case 'doc':
      return { kind: 'doc', title: `Docs · ${t.title}`, props: { title: t.title, text: docMarkdown(t), template: t.id } };
    case 'sheet': {
      const cells = {};
      (t.columns || []).forEach((c, j) => (cells[`0:${j}`] = String(c)));
      (t.rows || []).forEach((row, i) => row.forEach((v, j) => v !== '' && v != null && (cells[`${i + 1}:${j}`] = String(v))));
      return { kind: 'sheet', title: `Sheets · ${t.title}`, props: { cells, template: t.id } };
    }
    case 'deck':
      return {
        kind: 'slides',
        title: `Slides · ${t.title}`,
        props: { title: t.title, template: t.id, slides: (t.slides || []).map((s, i) => ({ title: s.title, subtitle: i === 0 ? t.summary || '' : '', body: (s.bullets || []).map((b) => `- ${b}`).join('\n') })) },
      };
    case 'diagram':
      return { kind: 'whiteboard', title: `Whiteboard · ${t.title}`, props: { strokes: [], diagram: normalizeDiagram(t), template: t.id } };
    default:
      throw new Error(`unknown template kind ${t.kind}`);
  }
}

/** Layered layout (longest path from the sources, BFS order within a layer) for nodes without x/y. */
export function layoutDiagram(nodes, edges, { dx = 220, dy = 130 } = {}) {
  const ids = nodes.map((n) => n.id);
  const out = new Map(ids.map((id) => [id, []]));
  const indeg = new Map(ids.map((id) => [id, 0]));
  for (const e of edges) {
    out.get(e.from).push(e.to);
    indeg.set(e.to, indeg.get(e.to) + 1);
  }
  // Kahn's order; cycles (loops back in a flowchart) are broken by taking the lowest in-degree node
  const layer = new Map();
  const remaining = new Map(indeg);
  const done = new Set();
  let frontier = ids.filter((id) => remaining.get(id) === 0);
  if (!frontier.length && ids.length) frontier = [ids[0]];
  while (done.size < ids.length) {
    if (!frontier.length) {
      const rest = ids.filter((id) => !done.has(id));
      frontier = [rest.reduce((a, b) => (remaining.get(b) < remaining.get(a) ? b : a))];
    }
    const next = [];
    for (const id of frontier) {
      if (done.has(id)) continue;
      done.add(id);
      if (!layer.has(id)) layer.set(id, 0);
      for (const to of out.get(id)) {
        if (done.has(to)) continue; // a back edge
        layer.set(to, Math.max(layer.get(to) ?? 0, layer.get(id) + 1));
        remaining.set(to, remaining.get(to) - 1);
        if (remaining.get(to) <= 0) next.push(to);
      }
    }
    frontier = next;
  }
  const rows = new Map();
  for (const id of ids) {
    const l = layer.get(id);
    if (!rows.has(l)) rows.set(l, []);
    rows.get(l).push(id);
  }
  const pos = new Map();
  for (const [l, row] of rows) row.forEach((id, i) => pos.set(id, { x: (i - (row.length - 1) / 2) * dx, y: l * dy }));
  return nodes.map((n) => ({ ...n, ...pos.get(n.id) }));
}

/** Clean any diagram (template or model output) into { title, nodes, edges } that can be drawn. */
export function normalizeDiagram(d) {
  if (!d || typeof d !== 'object') throw new Error('no diagram');
  const seen = new Set();
  const nodes = [];
  for (const [i, n] of (Array.isArray(d.nodes) ? d.nodes : []).entries()) {
    if (!n || typeof n !== 'object') continue;
    let id = String(n.id ?? `n${i + 1}`).trim() || `n${i + 1}`;
    while (seen.has(id)) id = `${id}_`;
    seen.add(id);
    const label = String(n.label ?? n.text ?? n.name ?? id).slice(0, 80);
    const shape = SHAPES.includes(n.shape) ? n.shape : /\?$/.test(label) ? 'decision' : 'box';
    const x = Number(n.x);
    const y = Number(n.y);
    nodes.push({ id, label, shape, ...(Number.isFinite(x) && Number.isFinite(y) ? { x, y } : {}) });
  }
  if (!nodes.length) throw new Error('the diagram has no nodes');
  if (nodes.length > 80) nodes.length = 80;
  const has = new Set(nodes.map((n) => n.id));
  const edges = [];
  const pairs = new Set();
  for (const e of Array.isArray(d.edges) ? d.edges : []) {
    const from = String(e?.from ?? e?.source ?? '');
    const to = String(e?.to ?? e?.target ?? '');
    if (!has.has(from) || !has.has(to) || from === to || pairs.has(`${from}>${to}`)) continue;
    pairs.add(`${from}>${to}`);
    edges.push({ from, to, label: String(e.label ?? '').slice(0, 40) });
  }
  const placed = nodes.every((n) => 'x' in n) ? nodes : layoutDiagram(nodes, edges);
  return { title: String(d.title || 'Diagram').slice(0, 120), nodes: placed, edges };
}

/** The structured-output tool an AI model fills in to design a flow diagram. */
export const DIAGRAM_TOOL = {
  name: 'create_flow_diagram',
  description: 'Return the flow diagram as nodes and directed edges. Use shape "terminator" for start/end, "decision" for yes/no questions (label ends with ?), "io" for inputs/outputs, "store" for data stores, "actor" for people or systems outside, otherwise "process". Give edges out of a decision a label such as Yes or No. Leave x and y out; the app lays the diagram out. Use an empty label on edges that need none.',
  schema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Diagram title' },
      nodes: {
        type: 'array',
        items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, shape: { type: 'string', enum: SHAPES } }, required: ['id', 'label', 'shape'], additionalProperties: false },
      },
      edges: {
        type: 'array',
        items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' } }, required: ['from', 'to', 'label'], additionalProperties: false },
      },
    },
    required: ['title', 'nodes', 'edges'],
    additionalProperties: false,
  },
};

export const DIAGRAM_SYSTEM = 'You are a business analyst who designs clear flow diagrams (process flows, swimlane-free flowcharts, decision flows, customer journeys, system and data flows). Keep 5 to 25 nodes, short labels (under 6 words), one start and at least one end. Always answer by calling create_flow_diagram exactly once; do not write the diagram as text.';
