// Omni Workspace docs: the phone menu, search over every page, and "on this page" tracking.
(() => {
  const body = document.body;
  const menu = document.querySelector('.menu');
  menu?.addEventListener('click', () => {
    const open = body.classList.toggle('nav-open');
    menu.setAttribute('aria-expanded', String(open));
  });
  document.querySelector('.side')?.addEventListener('click', (e) => {
    if (e.target.closest('a')) body.classList.remove('nav-open');
  });

  // ---- search: loads search.json the first time the box is used
  const box = document.querySelector('.search');
  const list = document.querySelector('.results');
  let index = null;
  let sel = -1;
  const load = () => (index ??= fetch('search.json').then((r) => r.json()).catch(() => []));
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const mark = (s, words) => words.reduce((h, w) => h.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'), '<b>$1</b>'), esc(s));

  async function find(q) {
    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    if (!words.length) return hide();
    const pages = await load();
    const hits = [];
    for (const p of pages) {
      const text = p.x.toLowerCase();
      for (const [id, name] of p.s) {
        const n = name.toLowerCase();
        const score = words.reduce((s, w) => s + (n.includes(w) ? 3 : 0), 0);
        if (score && words.every((w) => n.includes(w) || text.includes(w))) hits.push({ score: score + 1, u: `${p.u}#${id}`, t: name, sub: p.t });
      }
      if (words.every((w) => text.includes(w) || p.t.toLowerCase().includes(w))) {
        const at = text.indexOf(words[0]);
        const snip = at >= 0 ? p.x.slice(Math.max(0, at - 50), at + 110) : '';
        hits.push({ score: words.reduce((s, w) => s + (p.t.toLowerCase().includes(w) ? 4 : 1), 0), u: p.u, t: p.t, sub: snip ? `…${snip}…` : '' });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    const top = hits.slice(0, 14);
    sel = -1;
    list.innerHTML = top.length ? top.map((h) => `<a href="${h.u}"><span>${mark(h.t, words)}</span><small>${mark(h.sub, words)}</small></a>`).join('') : '<div class="none">Nothing found.</div>';
    list.hidden = false;
  }
  function hide() {
    list.hidden = true;
    sel = -1;
  }
  let timer;
  box?.addEventListener('focus', load, { once: true });
  box?.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => find(box.value), 120);
  });
  box?.addEventListener('keydown', (e) => {
    const items = [...list.querySelectorAll('a')];
    if (e.key === 'Escape') return hide(), box.blur();
    if (!items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((a, i) => a.classList.toggle('sel', i === sel));
      items[sel].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      location.href = (items[sel] || items[0]).href;
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.results, .search')) hide();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== box) {
      e.preventDefault();
      box?.focus();
    }
  });

  // ---- "on this page": highlight the section being read
  const links = [...document.querySelectorAll('.toc a')];
  if (links.length && 'IntersectionObserver' in window) {
    const byId = new Map(links.map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
    const seen = new Set();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) e.isIntersecting ? seen.add(e.target.id) : seen.delete(e.target.id);
      const first = [...byId.keys()].find((id) => seen.has(id));
      if (first) links.forEach((a) => a.classList.toggle('on', a === byId.get(first)));
    }, { rootMargin: '-60px 0px -60% 0px' });
    for (const id of byId.keys()) {
      const h = document.getElementById(id);
      if (h) io.observe(h);
    }
  }
})();
