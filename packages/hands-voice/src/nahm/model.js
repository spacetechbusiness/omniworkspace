/**
 * NAHM intent model: a small, real neural network that reads a sentence and says which of the
 * app's actions it most likely asks for. It complements the rule parser (commands.js): rules are
 * exact and fill slots; the network generalises to wordings the rules never saw ("could you pop
 * open my calendar thing").
 *
 *   input   feature hashing (FNV-1a, D = 4096 buckets) of word unigrams, word bigrams and
 *           character trigrams of each word; values 1/sqrt(n) so long sentences do not shout
 *   hidden  64 ReLU units
 *   output  softmax over the lexicon's classes (lexicon.js)
 *
 * Trained with plain SGD (cross-entropy) on a stratified sample of the generated lexicon, with
 * a fixed seed: the same weights every time. Forward pass O(a·H + H·C) for a active features
 * (about 40 for a short sentence), H hidden units, C classes; memory O(D·H + H·C) floats
 * (≈ 280 k, 1.1 MB). It is a pattern classifier, not a model of a brain.
 */
import { INTENT_GRAMMAR, expandLexicon } from './lexicon.js';

export const DEFAULTS = { dims: 4096, hidden: 64, epochs: 3, lr: 0.08, perClass: 80, seed: 20261226 };

/** FNV-1a 32-bit hash of a string. O(len). */
export function fnv1a(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Words of a sentence: lower case, letters and digits only. */
export function words(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/**
 * Sparse feature vector of a sentence: {idx: Int32Array, val: Float32Array}. Unigrams,
 * bigrams and character trigrams of each word, hashed into `dims` buckets. O(len).
 */
export function features(text, dims = DEFAULTS.dims) {
  const w = words(text);
  const acc = new Map();
  const add = (f) => {
    const i = fnv1a(f) % dims;
    acc.set(i, (acc.get(i) || 0) + 1);
  };
  for (let i = 0; i < w.length; i++) {
    add(`w:${w[i]}`);
    if (i) add(`b:${w[i - 1]}_${w[i]}`);
    const g = `#${w[i]}#`;
    for (let j = 0; j + 3 <= g.length; j++) add(`c:${g.slice(j, j + 3)}`);
  }
  const n = acc.size || 1;
  const idx = new Int32Array(acc.size);
  const val = new Float32Array(acc.size);
  let k = 0;
  const norm = 1 / Math.sqrt(n);
  for (const [i, v] of acc) {
    idx[k] = i;
    val[k++] = v * norm;
  }
  return { idx, val };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class IntentModel {
  constructor({ dims = DEFAULTS.dims, hidden = DEFAULTS.hidden, classes = INTENT_GRAMMAR.map((g) => g.id), seed = DEFAULTS.seed } = {}) {
    this.dims = dims;
    this.hidden = hidden;
    this.classes = classes;
    this.index = new Map(classes.map((c, i) => [c, i]));
    const rand = mulberry32(seed);
    const C = classes.length;
    // small uniform init (He-style scale for the sparse first layer)
    this.W1 = new Float32Array(dims * hidden);
    for (let i = 0; i < this.W1.length; i++) this.W1[i] = (rand() * 2 - 1) * 0.3;
    this.b1 = new Float32Array(hidden).fill(0.01);
    this.W2 = new Float32Array(C * hidden);
    const s2 = Math.sqrt(6 / (hidden + C));
    for (let i = 0; i < this.W2.length; i++) this.W2[i] = (rand() * 2 - 1) * s2;
    this.b2 = new Float32Array(C);
    this.rand = rand;
    this.trained = false;
  }

  /** Hidden activations and class probabilities for one feature vector. O(a·H + H·C). */
  _forward(f, h = new Float32Array(this.hidden), p = new Float32Array(this.classes.length)) {
    const H = this.hidden;
    h.set(this.b1);
    for (let k = 0; k < f.idx.length; k++) {
      const row = f.idx[k] * H;
      const v = f.val[k];
      for (let j = 0; j < H; j++) h[j] += this.W1[row + j] * v;
    }
    for (let j = 0; j < H; j++) if (h[j] < 0) h[j] = 0;
    const C = this.classes.length;
    let max = -Infinity;
    for (let c = 0; c < C; c++) {
      let z = this.b2[c];
      const row = c * H;
      for (let j = 0; j < H; j++) z += this.W2[row + j] * h[j];
      p[c] = z;
      if (z > max) max = z;
    }
    let sum = 0;
    for (let c = 0; c < C; c++) {
      p[c] = Math.exp(p[c] - max);
      sum += p[c];
    }
    for (let c = 0; c < C; c++) p[c] /= sum;
    return { h, p };
  }

  /**
   * Train on [{text, intent}] with SGD. Each step updates only the first-layer rows of the
   * sentence's active features (sparse) and the whole small output layer.
   * O(epochs · N · (a·H + H·C)).
   */
  train(examples, { epochs = DEFAULTS.epochs, lr = DEFAULTS.lr } = {}) {
    const data = examples.map((e) => ({ f: features(e.text, this.dims), y: this.index.get(e.intent) })).filter((e) => e.y !== undefined);
    const H = this.hidden;
    const C = this.classes.length;
    const h = new Float32Array(H);
    const p = new Float32Array(C);
    const dh = new Float32Array(H);
    const order = data.map((_, i) => i);
    let loss = 0;
    for (let ep = 0; ep < epochs; ep++) {
      // Fisher-Yates with the seeded generator: same order every run
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const rate = lr / (1 + ep * 0.5);
      loss = 0;
      for (const i of order) {
        const { f, y } = data[i];
        this._forward(f, h, p);
        loss -= Math.log(p[y] + 1e-9);
        dh.fill(0);
        for (let c = 0; c < C; c++) {
          const g = p[c] - (c === y ? 1 : 0);
          if (g > -1e-3 && g < 1e-3) continue; // a class already near its target: skip (most of them once learned)
          const row = c * H;
          for (let j = 0; j < H; j++) {
            dh[j] += this.W2[row + j] * g;
            this.W2[row + j] -= rate * g * h[j];
          }
          this.b2[c] -= rate * g;
        }
        for (let j = 0; j < H; j++) if (h[j] <= 0) dh[j] = 0;
        for (let k = 0; k < f.idx.length; k++) {
          const row = f.idx[k] * H;
          const v = f.val[k] * rate;
          for (let j = 0; j < H; j++) this.W1[row + j] -= v * dh[j];
        }
        for (let j = 0; j < H; j++) this.b1[j] -= rate * dh[j];
      }
      loss /= data.length || 1;
    }
    this.trained = true;
    this.loss = loss;
    return { examples: data.length, loss };
  }

  /** Top-k classes for a sentence: [{intent, p}], most likely first. O(a·H + H·C + C log k). */
  predict(text, k = 3) {
    const { p } = this._forward(features(text, this.dims));
    const out = [];
    for (let c = 0; c < p.length; c++) out.push({ intent: this.classes[c], p: p[c] });
    out.sort((a, b) => b.p - a.p);
    return out.slice(0, k);
  }

  /** Weights as typed arrays plus shape, to ship pre-trained or cache. */
  serialize() {
    return { v: 1, dims: this.dims, hidden: this.hidden, classes: [...this.classes], W1: this.W1, b1: this.b1, W2: this.W2, b2: this.b2 };
  }

  static deserialize(o) {
    const m = new IntentModel({ dims: o.dims, hidden: o.hidden, classes: o.classes, seed: 1 });
    m.W1 = Float32Array.from(o.W1);
    m.b1 = Float32Array.from(o.b1);
    m.W2 = Float32Array.from(o.W2);
    m.b2 = Float32Array.from(o.b2);
    m.trained = true;
    return m;
  }
}

/**
 * Stratified training sample: up to perClass phrases of each class, taken evenly from the
 * lexicon (expandLexicon already spreads each class over its whole combination space).
 */
export function trainingSet({ perClass = DEFAULTS.perClass } = {}) {
  return [...expandLexicon({ perClass })];
}

let shared = null;
/** The app's model: trained on first use (well under a second), then cached. */
export function getModel(opts = {}) {
  if (!shared) {
    shared = new IntentModel(opts);
    const t0 = Date.now();
    shared.train(trainingSet(opts), opts);
    shared.trainMs = Date.now() - t0;
  }
  return shared;
}

/** Forget the cached model (tests). */
export function resetModel() {
  shared = null;
}
