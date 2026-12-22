/**
 * Hybrid omnidimensional data structures (book Part IV).
 *
 *   OmniArray       segments + exceptions + a Fenwick tree over the K segment totals per power
 *   OmniStack       a stack of runs [rule, n]: push/pop a trillion values in one step
 *   OmniQueue       the same, first in first out
 *   OmniLinkedList  nodes are whole segments; insert splits one node into at most three
 *   boxSum          sum over a d-dimensional box of (a + sum h_i x_i)^p, multinomial closed form
 *   OmniTensor      tiled affine blocks in any dimension with exact box sums
 *   grid*           grid-graph closed forms: counts, Manhattan distance, shortest-path counts
 *   OmniChainGraph  Dijkstra where long equal-weight chains are formula edges
 */
import { Rat, R0, toExact } from './rational.js';
import { MultiOmni } from './multi.js';
import { APSegment, GPSegment, PolySegment, CycSegment, RawSegment, HPSegment } from './segment.js';
import { powerSums, smallBinom, binom } from './powsum.js';

// -------------------------------------------------------------- Fenwick over segment totals

class Fenwick {
  constructor(values) {
    const n = values.length;
    this.n = n;
    this.t = new Array(n + 1).fill(R0);
    for (let i = 0; i < n; i++) {
      this.t[i + 1] = this.t[i + 1].add(values[i]);
      const j = i + 1 + ((i + 1) & -(i + 1));
      if (j <= n) this.t[j] = this.t[j].add(this.t[i + 1]);
    }
  }

  /** sum of values[0 .. k-1] */
  prefix(k) {
    let s = R0;
    for (let i = k; i > 0; i -= i & -i) s = s.add(this.t[i]);
    return s;
  }

  add(k, delta) {
    for (let i = k + 1; i <= this.n; i += i & -i) this.t[i] = this.t[i].add(delta);
  }
}

export class OmniArray extends MultiOmni {
  static fromValues(values, opts) {
    const m = MultiOmni.fromValues(values, opts);
    return OmniArray.fromMulti(m);
  }

  static fromMulti(m) {
    const a = new OmniArray([]);
    a.segs = m.segs;
    a.ex = m.ex;
    a._reindex();
    return a;
  }

  _fen(p) {
    if (!this._fens) this._fens = {};
    let f = this._fens[p];
    if (!f) {
      const totals = this.segs.map((g, k) => {
        const v = this._part(k, 0, g.n, p, false).join();
        return typeof v === 'number' ? Rat.of(BigInt(Math.round(v * 1e6)), 1000000n) : v;
      });
      f = this._fens[p] = new Fenwick(totals);
    }
    return f;
  }

  _between(k0, k1, p) {
    const out = super._between(0, 0, p); // empty Parts
    if (k1 <= k0) return out;
    const f = this._fen(p);
    out.ex = f.prefix(k1).sub(f.prefix(k0));
    return out;
  }

  _structureChanged() {
    for (const e of this.ex) {
      e._keys = null;
      e._pre = null;
    }
    this._reindex();
    this._fens = null;
    this._runsCache = null;
    this._mm = null;
  }

  _valueChanged(k) {
    this._runsCache = null;
    if (this._mm) this._mm.delete(k);
    if (this.ex[k]) {
      this.ex[k]._keys = null;
      this.ex[k]._pre = null;
    }
  }

  /** Point update in O(log K): stored as an exception (or written into a RAW block). */
  set(i, v) {
    const V = toExact(v);
    const [k, t] = this.locate(i);
    const g = this.segs[k];
    const e = this.ex[k];
    const old = e.has(t) ? e.get(t) : g.value(t);
    if (this._fens) {
      for (const p of Object.keys(this._fens)) {
        const P = Number(p);
        this._fens[p].add(k, V.pow(P).sub(old.pow(P)));
      }
    }
    if (g.family === 'RAW') {
      if (g.rats) g.rats[t] = V;
      else {
        const scaled = V.mulInt(g.scale);
        if (scaled.isInt && Number.isSafeInteger(Number(scaled.n))) g.ints[t] = Number(scaled.n);
        else e.set(t, V);
      }
      g._prefix = {};
      g._sorted = null;
      g._sortedVals = null;
      g._blocks = null;
    } else if (g.value(t).eq(V)) e.delete(t);
    else e.set(t, V);
    this._valueChanged(k);
    return this;
  }

  _splitAt(k, t) {
    // split segment k so that local position t starts a new segment; returns index of right part
    const g = this.segs[k];
    if (t <= 0) return k;
    if (t >= g.n) return k + 1;
    const e = this.ex[k];
    const L = new Map();
    const R = new Map();
    for (const [x, v] of e) (x < t ? L : R).set(x < t ? x : x - t, v);
    this.segs.splice(k, 1, g.slice(0, t), g.slice(t, g.n));
    this.ex.splice(k, 1, L, R);
    return k + 1;
  }

  /** Insert v before position i: one segment splits into at most three. */
  insert(i, v) {
    const V = toExact(v);
    if (i >= this.N) return this.push(V);
    const [k, t] = this.locate(i);
    const r = this._splitAt(k, t);
    this.segs.splice(r, 0, new APSegment(V, 0, 1));
    this.ex.splice(r, 0, new Map());
    this._structureChanged();
    return this;
  }

  delete(i) {
    const [k, t] = this.locate(i);
    const r = this._splitAt(k, t);
    const r2 = this._splitAt(r, 1);
    this.segs.splice(r, r2 - r);
    this.ex.splice(r, r2 - r);
    this._structureChanged();
    return this;
  }

  /** Append; extends the last rule when the value continues it (O(1)). */
  push(v) {
    const V = toExact(v);
    const K = this.segs.length;
    const g = this.segs[K - 1];
    if (g && !this.ex[K - 1].size) {
      if (g.n === 1 && (g.family === 'AP' || g.family === 'RAW')) {
        this.segs[K - 1] = new APSegment(g.value(0), V.sub(g.value(0)), 2);
        this._structureChanged();
        return this;
      }
      if (g.family !== 'RAW' && g.value(g.n).eq(V)) {
        g.n += 1;
        g._pieces = null;
        g._runs = null;
        this._structureChanged();
        return this;
      }
    }
    this.segs.push(new APSegment(V, 0, 1));
    this.ex.push(new Map());
    this._structureChanged();
    return this;
  }

  /**
   * Add the AP c, c+d, c+2d, ... to positions i .. j-1. AP + AP = AP and ladder + AP = ladder, so
   * rule segments stay rules; other families inside the range become RAW.
   */
  addAP(i, j, c, d = 0) {
    const C = toExact(c);
    const Dd = toExact(d);
    i = Math.max(0, i);
    j = Math.min(this.N, j);
    if (j <= i) return this;
    let [kl, tl] = this.locate(i);
    kl = this._splitAt(kl, tl);
    this._reindex();
    let [kr, tr] = this.locate(j - 1);
    kr = this._splitAt(kr, tr + 1) - 1;
    this._reindex();
    for (let k = kl; k <= kr; k++) {
      const g = this.segs[k];
      const off = this.starts[k] - i;
      const c0 = C.add(Dd.mulInt(off));
      const add = (t) => c0.add(Dd.mulInt(t));
      let ng;
      if (g.family === 'AP') ng = new APSegment(g.a.add(c0), g.h.add(Dd), g.n);
      else if (g.family === 'POLY') {
        const L = g.L.slice();
        L[0] = L[0].add(c0);
        if (L.length > 1) L[1] = L[1].add(Dd);
        else if (!Dd.isZero()) L.push(Dd);
        ng = new PolySegment(L, g.n);
      } else if (g.family === 'CYC' && Dd.isZero()) ng = new CycSegment(g.P.map((x) => x.add(c0)), g.n);
      else ng = new RawSegment(g.values().map((x, t) => x.add(add(t))));
      const e = this.ex[k];
      for (const [t, x] of e) e.set(t, x.add(add(t)));
      this.segs[k] = ng;
    }
    this._structureChanged();
    return this;
  }
}

// -------------------------------------------------------------- stack and queue of runs

function runSegment(family, a, b, n) {
  switch (family) {
    case 'AP':
      return new APSegment(a, b, n);
    case 'GP':
      return new GPSegment(a, b, n);
    case 'HP':
      return new HPSegment(a, b, n);
    default:
      throw new RangeError(`runs support AP, GP, HP; got ${family}`);
  }
}

export class OmniStack {
  constructor() {
    this.runs = [];
    this.size = 0;
  }

  get length() {
    return this.size;
  }

  pushRun(family, a, b, n) {
    if (n > 0) {
      this.runs.push(runSegment(family, a, b, n));
      this.size += n;
    }
    return this;
  }

  push(v) {
    const V = toExact(v);
    const top = this.runs[this.runs.length - 1];
    if (top && top.family !== 'HP' && top.n >= 1 && top.value(top.n).eq(V)) top.n += 1;
    else if (top && top.family === 'AP' && top.n === 1) this.runs[this.runs.length - 1] = new APSegment(top.a, V.sub(top.a), 2);
    else this.runs.push(new APSegment(V, 0, 1));
    this.size += 1;
    return this;
  }

  peekExact() {
    const top = this.runs[this.runs.length - 1];
    if (!top) throw new RangeError('stack is empty');
    return top.value(top.n - 1);
  }

  peek() {
    return this.peekExact().toNumber();
  }

  pop() {
    return this.popMany(1).toNumber();
  }

  /** Remove the top k values; returns the sum of their p-th powers, exactly, in O(runs touched). */
  popMany(k, p = 1) {
    if (k > this.size) throw new RangeError('not enough values');
    let acc = R0;
    while (k > 0) {
      const top = this.runs[this.runs.length - 1];
      const take = Math.min(k, top.n);
      const s = top.powerSum(top.n - take, top.n, p);
      acc = acc.add(typeof s === 'number' ? toExact(s) : s);
      top.n -= take;
      if (top.n === 0) this.runs.pop();
      this.size -= take;
      k -= take;
    }
    return acc;
  }

  sumExact(p = 1) {
    return this.runs.reduce((acc, g) => {
      const s = g.total(p);
      return acc.add(typeof s === 'number' ? toExact(s) : s);
    }, R0);
  }
}

export class OmniQueue {
  constructor() {
    this.runs = [];
    this.head = 0;
    this.size = 0;
  }

  get length() {
    return this.size;
  }

  enqueueRun(family, a, b, n) {
    if (n > 0) {
      this.runs.push(runSegment(family, a, b, n));
      this.size += n;
    }
    return this;
  }

  enqueue(v) {
    const V = toExact(v);
    const tail = this.runs[this.runs.length - 1];
    if (tail && this.runs.length > this.head && tail.family !== 'HP' && tail.value(tail.n).eq(V)) tail.n += 1;
    else if (tail && this.runs.length > this.head && tail.family === 'AP' && tail.n === 1) {
      this.runs[this.runs.length - 1] = new APSegment(tail.a, V.sub(tail.a), 2);
    } else this.runs.push(new APSegment(V, 0, 1));
    this.size += 1;
    return this;
  }

  dequeue() {
    return this.dequeueMany(1).toNumber();
  }

  /** Remove the first k values; returns the sum of their p-th powers. */
  dequeueMany(k, p = 1) {
    if (k > this.size) throw new RangeError('not enough values');
    let acc = R0;
    while (k > 0) {
      const g = this.runs[this.head];
      const take = Math.min(k, g.n);
      const s = g.powerSum(0, take, p);
      acc = acc.add(typeof s === 'number' ? toExact(s) : s);
      if (take === g.n) this.head += 1;
      else this.runs[this.head] = g.slice(take, g.n);
      this.size -= take;
      k -= take;
    }
    if (this.head > 64 && this.head * 2 > this.runs.length) {
      this.runs = this.runs.slice(this.head);
      this.head = 0;
    }
    return acc;
  }

  sumExact(p = 1) {
    let acc = R0;
    for (let q = this.head; q < this.runs.length; q++) {
      const s = this.runs[q].total(p);
      acc = acc.add(typeof s === 'number' ? toExact(s) : s);
    }
    return acc;
  }
}

// -------------------------------------------------------------- linked list of segments

export class OmniLinkedList {
  /** @param {Array} segments OmniSegments, or plain values (scanned into segments) */
  constructor(segments = []) {
    this.head = null;
    this.tail = null;
    this.size = 0;
    this.nodes = 0;
    const segs = segments.length && segments[0] && segments[0].family ? segments : MultiOmni.fromValues(segments).segs;
    for (const g of segs) this._append(g);
  }

  _append(seg) {
    const node = { seg, prev: this.tail, next: null };
    if (this.tail) this.tail.next = node;
    else this.head = node;
    this.tail = node;
    this.size += seg.n;
    this.nodes += 1;
    return node;
  }

  get length() {
    return this.size;
  }

  _find(i) {
    let node = this.head;
    let base = 0;
    while (node && base + node.seg.n <= i) {
      base += node.seg.n;
      node = node.next;
    }
    return [node, i - base];
  }

  getExact(i) {
    const [node, t] = this._find(i);
    if (!node) throw new RangeError('index out of range');
    return node.seg.value(t);
  }

  get(i) {
    return this.getExact(i).toNumber();
  }

  _replace(node, segs) {
    const first = { seg: segs[0], prev: node.prev, next: null };
    let cur = first;
    for (let q = 1; q < segs.length; q++) {
      const nx = { seg: segs[q], prev: cur, next: null };
      cur.next = nx;
      cur = nx;
    }
    cur.next = node.next;
    if (node.prev) node.prev.next = first;
    else this.head = first;
    if (node.next) node.next.prev = cur;
    else this.tail = cur;
    this.nodes += segs.length - 1;
  }

  /** Insert v before position i: the node splits into at most three nodes. */
  insert(i, v) {
    const V = toExact(v);
    if (i >= this.size) {
      this._append(new APSegment(V, 0, 1));
      return this;
    }
    const [node, t] = this._find(i);
    const g = node.seg;
    const parts = [];
    if (t > 0) parts.push(g.slice(0, t));
    parts.push(new APSegment(V, 0, 1));
    parts.push(g.slice(t, g.n));
    this._replace(node, parts);
    this.size += 1;
    return this;
  }

  delete(i) {
    const [node, t] = this._find(i);
    if (!node) throw new RangeError('index out of range');
    const g = node.seg;
    const parts = [];
    if (t > 0) parts.push(g.slice(0, t));
    if (t + 1 < g.n) parts.push(g.slice(t + 1, g.n));
    if (parts.length) this._replace(node, parts);
    else {
      if (node.prev) node.prev.next = node.next;
      else this.head = node.next;
      if (node.next) node.next.prev = node.prev;
      else this.tail = node.prev;
      this.nodes -= 1;
    }
    this.size -= 1;
    return this;
  }

  sumExact(p = 1) {
    let acc = R0;
    for (let n = this.head; n; n = n.next) {
      const s = n.seg.total(p);
      acc = acc.add(typeof s === 'number' ? toExact(s) : s);
    }
    return acc;
  }

  /** Merge neighbouring nodes that continue one AP. */
  compact() {
    for (let n = this.head; n && n.next; ) {
      const a = n.seg;
      const b = n.next.seg;
      if (a.family === 'AP' && b.family === 'AP') {
        const step = a.n >= 2 ? a.h : b.a.sub(a.a);
        if (a.value(a.n).eq(b.a) || (a.n === 1 && b.n >= 1)) {
          const cand = new APSegment(a.a, step, a.n + b.n);
          let ok = true;
          for (const t of [a.n, a.n + b.n - 1]) ok = ok && cand.value(t).eq(b.value(t - a.n));
          if (ok) {
            n.seg = cand;
            const gone = n.next;
            n.next = gone.next;
            if (gone.next) gone.next.prev = n;
            else this.tail = n;
            this.nodes -= 1;
            continue;
          }
        }
      }
      n = n.next;
    }
    return this;
  }

  toList() {
    const out = [];
    for (let n = this.head; n; n = n.next) for (const v of n.seg.values()) out.push(v);
    return out;
  }
}

// -------------------------------------------------------------- tensors

/**
 * sum over the box lo_i <= x_i < hi_i of (a + sum_i h_i x_i)^p.
 * Multinomial expansion: C(p + d, d) terms, each a product of 1-D power sums. Exact.
 */
export function boxSum(a, hs, lo, hi, p = 1) {
  const A = toExact(a);
  const H = hs.map(toExact);
  const d = H.length;
  const sums = H.map((_, i) => {
    const up = powerSums(BigInt(hi[i]), p);
    const dn = powerSums(BigInt(lo[i]), p);
    return up.map((x, j) => x - dn[j]);
  });
  let acc = R0;
  const ks = new Array(d).fill(0);
  const rec = (i, left, coef) => {
    if (i === d) {
      // coef = p! / (k0! k1! ... kd!) built incrementally; term a^k0 prod h_i^k_i S_i[k_i]
      let term = A.pow(left).mulInt(coef);
      for (let q = 0; q < d; q++) term = term.mul(H[q].pow(ks[q])).mulInt(sums[q][ks[q]]);
      acc = acc.add(term);
      return;
    }
    for (let k = 0; k <= left; k++) {
      ks[i] = k;
      rec(i + 1, left - k, coef * smallBinom(left, k));
    }
  };
  rec(0, p, 1n);
  return acc;
}

/**
 * Tiled affine tensor: each tile covers [lo, hi) and holds v(x) = a + sum h_i x_i (x in global
 * coordinates). Exceptions override single cells. box() sums any box exactly.
 */
export class OmniTensor {
  constructor(shape) {
    this.shape = shape.slice();
    this.tiles = [];
    this.ex = new Map();
  }

  addTile(lo, hi, a, hs) {
    this.tiles.push({ lo: lo.slice(), hi: hi.slice(), a: toExact(a), h: hs.map(toExact) });
    return this;
  }

  /** Book form: tile of values a + h_i * (x_i - lo_i) relative to the tile corner. */
  addLocalTile(lo, hi, a, hs) {
    let A = toExact(a);
    hs.forEach((h, i) => {
      A = A.sub(toExact(h).mulInt(lo[i]));
    });
    return this.addTile(lo, hi, A, hs);
  }

  set(coords, v) {
    this.ex.set(coords.join(','), { coords: coords.slice(), v: toExact(v) });
    return this;
  }

  _tileAt(coords) {
    return this.tiles.find((t) => coords.every((x, i) => x >= t.lo[i] && x < t.hi[i]));
  }

  formulaAt(coords) {
    const t = this._tileAt(coords);
    if (!t) return R0;
    return coords.reduce((acc, x, i) => acc.add(t.h[i].mulInt(x)), t.a);
  }

  valueExact(coords) {
    const e = this.ex.get(coords.join(','));
    return e ? e.v : this.formulaAt(coords);
  }

  value(coords) {
    return this.valueExact(coords).toNumber();
  }

  box(lo, hi, p = 1) {
    let acc = R0;
    for (const t of this.tiles) {
      const l = t.lo.map((x, i) => Math.max(x, lo[i]));
      const h = t.hi.map((x, i) => Math.min(x, hi[i]));
      if (l.some((x, i) => x >= h[i])) continue;
      acc = acc.add(boxSum(t.a, t.h, l, h, p));
    }
    for (const { coords, v } of this.ex.values()) {
      if (coords.every((x, i) => x >= lo[i] && x < hi[i])) acc = acc.add(v.pow(p)).sub(this.formulaAt(coords).pow(p));
    }
    return acc;
  }
}

// -------------------------------------------------------------- grid graphs

/** Nodes n^d and edges d n^(d-1) (n-1) of the n x ... x n grid graph. */
export function gridCounts(n, d) {
  const N = BigInt(n);
  const D = BigInt(d);
  const nodes = N ** D;
  const edges = d === 0 ? 0n : D * N ** (D - 1n) * (N - 1n);
  const out = (x) => (x <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(x) : x);
  return { nodes: out(nodes), edges: out(edges) };
}

export function gridDist(a, b) {
  return a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0);
}

/** Number of shortest grid paths: multinomial (sum |d_i|)! / prod |d_i|!. No BFS. */
export function gridPaths(a, b) {
  let total = 0;
  let acc = 1n;
  for (let i = 0; i < a.length; i++) {
    const k = Math.abs(b[i] - a[i]);
    total += k;
    acc *= binom(total, k);
  }
  return acc <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(acc) : acc;
}

/** Points of Z^d at Manhattan distance exactly k: N_d(k) = sum_i 2^i C(d,i) C(k-1,i-1). */
export function gridSphereCount(d, k) {
  if (k === 0) return 1;
  let acc = 0n;
  for (let i = 1; i <= Math.min(d, k); i++) acc += 2n ** BigInt(i) * binom(d, i) * binom(k - 1, i - 1);
  return acc <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(acc) : acc;
}

/**
 * Dijkstra with formula edges: a chain of `length` equal edges of `weight` between two hub nodes
 * is one edge of weight length * weight, and every inner node's distance is a formula
 * (chain contraction). The work depends on hubs and chains, not on the inner nodes.
 */
export class OmniChainGraph {
  constructor() {
    this.adj = new Map();
    this.chains = [];
  }

  _node(u) {
    if (!this.adj.has(u)) this.adj.set(u, []);
    return this.adj.get(u);
  }

  addEdge(u, v, w) {
    this._node(u).push([v, w]);
    this._node(v).push([u, w]);
    return this;
  }

  /** A chain u - x1 - ... - x(length-1) - v; inner node k is at distance k * weight from u. */
  addChain(u, v, length, weight, name = `${u}~${v}`) {
    this.chains.push({ u, v, length, weight, name });
    return this.addEdge(u, v, length * weight);
  }

  shortest(src) {
    const dist = new Map([[src, 0]]);
    const heap = [[0, src]];
    const pop = () => {
      let b = 0;
      for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[b][0]) b = i;
      return heap.splice(b, 1)[0];
    };
    while (heap.length) {
      const [d, u] = pop();
      if (d > (dist.get(u) ?? Infinity)) continue;
      for (const [v, w] of this.adj.get(u) || []) {
        const nd = d + w;
        if (nd < (dist.get(v) ?? Infinity)) {
          dist.set(v, nd);
          heap.push([nd, v]);
        }
      }
    }
    const chainDist = (name, k) => {
      const c = this.chains.find((x) => x.name === name);
      if (!c) throw new RangeError(`no chain ${name}`);
      const du = dist.get(c.u) ?? Infinity;
      const dv = dist.get(c.v) ?? Infinity;
      return Math.min(du + k * c.weight, dv + (c.length - k) * c.weight);
    };
    return { dist, chainDist };
  }
}
