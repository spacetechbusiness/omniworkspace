#!/usr/bin/env node
/**
 * The documentation website: README.md and every docs/*.md as static HTML pages, with a sidebar,
 * search, "on this page" links and Mermaid diagrams. No server needed; GitHub Pages serves it at
 * https://spacetechbusiness.github.io/omniworkspace-docs/ (repository spacetechbusiness/omniworkspace-docs,
 * whose workflow checks out this repository and runs this script).
 *
 *   node scripts/build-docs.mjs [out]      default out: docs-site/
 *   npm run build:docs
 *
 * Links between the .md files become links between the pages (anchors kept). Links to code and
 * other repository files go to GitHub. A new docs/*.md is picked up by itself (under "More" until
 * it is given a group below).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.resolve(root, process.argv[2] || 'docs-site');
const REPO = 'https://github.com/spacetechbusiness/omniworkspace';
const BRANCH = 'main';
const APP = 'https://spacetechbusiness.github.io/omniworkspace/';

// sidebar groups, in order; files not listed go under "More"
const GROUPS = [
  ['Start here', ['README', 'how-to-use', 'how-it-works', 'features', 'purpose']],
  ['Use it', ['omnistack', 'omnistack-api', 'devices-and-glasses', 'gestures', 'crew', 'agents-connectors', 'sign-talk', 'NAHM-NAHAI', 'wellness-neuroscience']],
  ['Design', ['architecture', 'design-hld', 'design-lld', 'specification', 'sign-talk-spec', 'multi-omnidimensional', 'overlaps']],
  ['Requirements', ['BRD', 'PRD', 'FRD', 'SRS']],
  ['Quality', ['testing', 'test-results', 'quality-performance', 'benchmarks', 'optimization-kpis']],
  ['Business', ['marketing']],
];

// ---------------------------------------------------------------- collect the pages

const sources = [{ id: 'README', file: 'README.md', dir: '' }];
for (const f of readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md')).sort()) sources.push({ id: f.slice(0, -3), file: `docs/${f}`, dir: 'docs' });

const pageName = (id) => (id === 'README' ? 'index.html' : `${id}.html`);
const byFile = new Map(sources.map((s) => [s.file.toLowerCase(), s]));

/** GitHub's heading anchors: lower case, punctuation out, spaces to hyphens, repeats get -1, -2. */
function slugger() {
  const seen = new Map();
  return (text) => {
    let s = text.toLowerCase().trim().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const n = seen.get(s) || 0;
    seen.set(s, n + 1);
    if (n) s = `${s}-${n}`;
    return s;
  };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** A link written in a .md file -> where it points on the site. */
function resolveLink(href, src) {
  if (!href || /^(https?:|mailto:|#|data:)/i.test(href)) return href;
  const [p, hash = ''] = href.split('#');
  const abs = path.posix.normalize(path.posix.join(src.dir, decodeURIComponent(p)));
  if (abs.startsWith('..')) return href;
  const doc = byFile.get(abs.toLowerCase());
  if (doc) return `${pageName(doc.id)}${hash ? `#${hash}` : ''}`;
  if (!p) return `#${hash}`;
  // anything else in the repository: open it on GitHub
  const isDir = !path.posix.extname(abs);
  return `${REPO}/${isDir ? 'tree' : 'blob'}/${BRANCH}/${abs}${hash ? `#${hash}` : ''}`;
}

// ---------------------------------------------------------------- render

const images = new Set();
const pages = sources.map((src) => {
  const md = readFileSync(path.join(root, src.file), 'utf8');
  const slug = slugger();
  const toc = [];
  let title = '';
  let mermaid = false;
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const id = slug(plain(html));
        if (depth === 1 && !title) title = plain(html);
        if (depth === 2 || depth === 3) toc.push({ depth, id, text: plain(html) });
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-label="Link to this section">#</a>${html}</h${depth}>\n`;
      },
      link({ href, title: t, tokens }) {
        const to = resolveLink(href, src);
        const ext = /^https?:/i.test(to);
        return `<a href="${esc(to)}"${t ? ` title="${esc(t)}"` : ''}${ext ? ' target="_blank" rel="noopener"' : ''}>${this.parser.parseInline(tokens)}</a>`;
      },
      image({ href, title: t, text }) {
        // pictures in docs/screenshots/ are copied into the site; others are read from GitHub
        const abs = /^https?:/i.test(href) ? null : path.posix.normalize(path.posix.join(src.dir, decodeURIComponent(href)));
        let url;
        if (abs && abs.startsWith('docs/screenshots/')) {
          url = abs.slice('docs/'.length);
          images.add(abs);
        } else {
          const to = resolveLink(href, src);
          url = to.startsWith(REPO) ? to.replace('/blob/', '/raw/') : to;
        }
        const img = `<img src="${esc(url)}" alt="${esc(text)}"${t ? ` title="${esc(t)}"` : ''} loading="lazy">`;
        return `<a class="shot" href="${esc(url)}" target="_blank" rel="noopener">${img}</a>`;
      },
      code({ text, lang }) {
        if (lang === 'mermaid') {
          mermaid = true;
          return `<pre class="mermaid">${esc(text)}</pre>\n`;
        }
        return `<pre><code${lang ? ` class="lang-${esc(lang)}"` : ''}>${esc(text)}</code></pre>\n`;
      },
      table(token) {
        // wide tables scroll sideways on phones instead of breaking the page
        return `<div class="table">${defaultTable.call(this, token)}</div>`;
      },
    },
  });
  const body = marked.parse(md);
  const text = plain(body).replace(/\s+/g, ' ').trim();
  return { ...src, title: title || src.id, body, toc, mermaid, text };
});

function defaultTable(token) {
  let head = '';
  for (const cell of token.header) head += this.tablecell(cell);
  let rows = '';
  for (const row of token.rows) {
    let r = '';
    for (const cell of row) r += this.tablecell(cell);
    rows += this.tablerow({ text: r });
  }
  return `<table><thead>${this.tablerow({ text: head })}</thead>${rows ? `<tbody>${rows}</tbody>` : ''}</table>\n`;
}

// ---------------------------------------------------------------- the sidebar

const byId = new Map(pages.map((p) => [p.id, p]));
const listed = new Set(GROUPS.flatMap(([, ids]) => ids));
const groups = GROUPS.map(([name, ids]) => [name, ids.filter((id) => byId.has(id))]);
const more = pages.filter((p) => !listed.has(p.id)).map((p) => p.id);
if (more.length) groups.push(['More', more]);

const short = (p) => {
  if (p.id === 'README') return 'Overview';
  const t = p.title.replace(/^Omni Workspace[:\s—–-]*/i, '').slice(0, 60) || p.id;
  return t[0].toUpperCase() + t.slice(1);
};

function nav(current) {
  return groups
    .map(([name, ids]) => `<div class="group"><div class="group-name">${esc(name)}</div>${ids.map((id) => {
      const p = byId.get(id);
      return `<a href="${pageName(id)}"${id === current ? ' aria-current="page" class="on"' : ''}>${esc(short(p))}</a>`;
    }).join('')}</div>`)
    .join('');
}

// ---------------------------------------------------------------- the page

const CSS = readFileSync(new URL('./docs-site.css', import.meta.url), 'utf8');
const JS = readFileSync(new URL('./docs-site.js', import.meta.url), 'utf8');

function html(p) {
  const order = groups.flatMap(([, ids]) => ids);
  const i = order.indexOf(p.id);
  const prev = i > 0 ? byId.get(order[i - 1]) : null;
  const next = i >= 0 && i < order.length - 1 ? byId.get(order[i + 1]) : null;
  const desc = p.text.slice(0, 180);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.id === 'README' ? 'Omni Workspace documentation' : `${p.title} · Omni Workspace docs`)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="#05070d">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="site.css">
</head>
<body>
<a class="skip" href="#main">Skip to the page</a>
<header class="top">
  <button class="menu" aria-label="Pages" aria-expanded="false" aria-controls="side">☰</button>
  <a class="brand" href="index.html"><span class="dot"></span>Omni Workspace <span class="muted">docs</span></a>
  <input class="search" type="search" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off">
  <a class="pill" href="${APP}" title="Open the app">Open the app ↗</a>
</header>
<div class="results" role="listbox" hidden></div>
<div class="layout">
  <nav class="side" id="side" aria-label="Pages">${nav(p.id)}</nav>
  <main id="main">
    <article class="doc">${p.body}</article>
    <footer class="pager">
      ${prev ? `<a class="prev" href="${pageName(prev.id)}"><span class="muted">← Previous</span>${esc(short(prev))}</a>` : '<span></span>'}
      ${next ? `<a class="next" href="${pageName(next.id)}"><span class="muted">Next →</span>${esc(short(next))}</a>` : '<span></span>'}
    </footer>
    <p class="source muted"><a href="${REPO}/blob/${BRANCH}/${p.file}" target="_blank" rel="noopener">View ${esc(p.file)} on GitHub</a></p>
  </main>
  ${p.toc.length > 2 ? `<aside class="toc" aria-label="On this page"><div class="group-name">On this page</div>${p.toc.map((t) => `<a class="d${t.depth}" href="#${t.id}">${esc(t.text)}</a>`).join('')}</aside>` : ''}
</div>
<script src="site.js" defer></script>
${p.mermaid ? `<script type="module">
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
mermaid.initialize({ startOnLoad: true, theme: matchMedia('(prefers-color-scheme: light)').matches ? 'default' : 'dark', securityLevel: 'strict' });
</script>` : ''}
</body>
</html>
`;
}

// ---------------------------------------------------------------- write

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const p of pages) writeFileSync(path.join(out, pageName(p.id)), html(p));
const missing = [];
for (const img of images) {
  if (!existsSync(path.join(root, img))) {
    missing.push(img);
    continue;
  }
  mkdirSync(path.join(out, path.posix.dirname(img.slice('docs/'.length))), { recursive: true });
  copyFileSync(path.join(root, img), path.join(out, img.slice('docs/'.length)));
}
if (missing.length) console.warn(`warning: ${missing.length} pictures are missing (run npm run docs:shots):\n  ${missing.join('\n  ')}`);
copyFileSync(path.join(root, 'apps/web/public/icon.svg'), path.join(out, 'icon.svg'));
writeFileSync(path.join(out, 'site.css'), CSS);
writeFileSync(path.join(out, 'site.js'), JS);
// the search index: titles, section names and the start of each section's text
const index = pages.map((p) => ({ u: pageName(p.id), t: short(p), s: p.toc.map((t) => [t.id, t.text]), x: p.text.slice(0, 20000) }));
writeFileSync(path.join(out, 'search.json'), JSON.stringify(index));
writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`docs site: ${pages.length} pages -> ${path.relative(root, out) || out}`);
