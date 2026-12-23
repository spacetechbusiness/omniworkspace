/**
 * Photo -> 3D element (pure functions: no DOM, so the same code runs in tests and workers).
 *
 *   1. foregroundMask   the object, cut out: alpha if the image has it, else everything that differs
 *                       from the border colours (3-means on the border ring, Otsu threshold), cleaned
 *                       by an opening and a closing, the largest 4-connected component (BFS), holes
 *                       filled (flood fill from the border). Too little or too much -> a photo card.
 *   2. distanceField    exact Euclidean distance to the outline: Felzenszwalb-Huttenlocher lower
 *                       envelope of parabolas, O(n) per row and column.
 *   3. reliefHeights    inflation: a quarter-circle profile over the distance (round like a pillow at
 *                       the outline, full at the medial axis) + fine relief from the photo's light.
 *   4. depthToRules     the height map as multi-omni rules (runs of zero, ramps as AP segments,
 *                       exceptions): what the workspace stores instead of raw depth.
 *   5. buildMesh        a closed (watertight) solid: front relief, flatter back, side walls along
 *                       every outline edge (edges used once). Normals per vertex.
 *   6. toGLB            glTF 2.0 binary with the photo as its texture: opens in 3D viewers, Blender,
 *                       Android Scene Viewer and other AR viewers.
 */
import { encodeNumbers, decodeNumbers } from '@omni/multiomni';

/** img: { data: RGBA bytes, width, height } */
const lumAt = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;

// ---------------------------------------------------------------- 1. mask

function kmeans3(samples) {
  // samples: array of [r,g,b]; three centres seeded far apart along the samples
  const n = samples.length;
  let c = [samples[0], samples[Math.floor(n / 3)], samples[Math.floor((2 * n) / 3)]].map((s) => [...s]);
  for (let it = 0; it < 8; it++) {
    const acc = c.map(() => [0, 0, 0, 0]);
    for (const s of samples) {
      let best = 0;
      let bd = Infinity;
      for (let k = 0; k < c.length; k++) {
        const d = (s[0] - c[k][0]) ** 2 + (s[1] - c[k][1]) ** 2 + (s[2] - c[k][2]) ** 2;
        if (d < bd) {
          bd = d;
          best = k;
        }
      }
      const a = acc[best];
      a[0] += s[0];
      a[1] += s[1];
      a[2] += s[2];
      a[3]++;
    }
    c = c.map((old, k) => (acc[k][3] ? [acc[k][0] / acc[k][3], acc[k][1] / acc[k][3], acc[k][2] / acc[k][3]] : old));
  }
  return c;
}

/** Otsu's threshold over values in [0, maxV]. */
export function otsu(values, maxV, bins = 256) {
  const hist = new Float64Array(bins);
  for (const v of values) hist[Math.min(bins - 1, Math.floor((v / maxV) * bins))]++;
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < bins; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let at = 0;
  for (let i = 0; i < bins; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      at = i;
    }
  }
  return ((at + 0.5) / bins) * maxV;
}

function morph(mask, w, h, grow) {
  // 3x3 dilation (grow) or erosion
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = grow ? 0 : 1;
      for (let dy = -1; dy <= 1 && v !== (grow ? 1 : 0); dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          const m = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : mask[yy * w + xx];
          if (grow && m) {
            v = 1;
            break;
          }
          if (!grow && !m) {
            v = 0;
            break;
          }
        }
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

/** Keep the largest 4-connected component (BFS with an index queue). */
export function largestComponent(mask, w, h) {
  const label = new Int32Array(w * h).fill(-1);
  const queue = new Int32Array(w * h);
  let bestLabel = -1;
  let bestSize = 0;
  let next = 0;
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || label[s] !== -1) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = s;
    label[s] = next;
    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) {
        if (q >= 0 && mask[q] && label[q] === -1) {
          label[q] = next;
          queue[tail++] = q;
        }
      }
    }
    if (tail > bestSize) {
      bestSize = tail;
      bestLabel = next;
    }
    next++;
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = label[i] === bestLabel ? 1 : 0;
  return out;
}

/** Fill holes: background is what a flood fill from the border reaches. */
export function fillHoles(mask, w, h) {
  const seen = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let tail = 0;
  const push = (p) => {
    if (!mask[p] && !seen[p]) {
      seen[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  for (let head = 0; head < tail; head++) {
    const p = queue[head];
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < (h - 1) * w) push(p + w);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = seen[i] ? 0 : 1;
  return out;
}

/** Rounded-rectangle mask for a photo card. */
function cardMask(w, h) {
  const r = Math.round(Math.min(w, h) * 0.08);
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = Math.min(Math.max(x, r), w - 1 - r);
      const cy = Math.min(Math.max(y, r), h - 1 - r);
      m[y * w + x] = (x - cx) ** 2 + (y - cy) ** 2 <= r * r ? 1 : 0;
    }
  }
  return m;
}

/**
 * The object's silhouette. Returns { mask, mode: 'alpha' | 'object' | 'card', coverage }.
 * mode 'card': no clear object (busy background or full-bleed photo), the whole photo becomes a
 * rounded relief card.
 */
export function foregroundMask(img, { minCover = 0.03, maxCover = 0.9 } = {}) {
  const { data, width: w, height: h } = img;
  const n = w * h;
  let mask = new Uint8Array(n);
  let mode = 'object';
  let transparent = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 128) transparent++;
  if (transparent > n * 0.02) {
    mode = 'alpha';
    for (let i = 0; i < n; i++) mask[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  } else {
    const ring = Math.max(1, Math.round(Math.min(w, h) * 0.03));
    const samples = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (x >= ring && y >= ring && x < w - ring && y < h - ring) continue;
        if ((x + y) % 2) continue; // half the ring is plenty
        const i = (y * w + x) * 4;
        samples.push([data[i], data[i + 1], data[i + 2]]);
      }
    }
    const centres = kmeans3(samples);
    const dist = new Float32Array(n);
    for (let p = 0; p < n; p++) {
      const i = p * 4;
      let bd = Infinity;
      for (const c of centres) bd = Math.min(bd, (data[i] - c[0]) ** 2 + (data[i + 1] - c[1]) ** 2 + (data[i + 2] - c[2]) ** 2);
      dist[p] = Math.sqrt(bd);
    }
    const t = Math.max(38, otsu(dist, 442));
    for (let p = 0; p < n; p++) mask[p] = dist[p] > t ? 1 : 0;
  }
  mask = morph(morph(mask, w, h, false), w, h, true); // opening: specks go
  mask = morph(morph(mask, w, h, true), w, h, false); // closing: cracks close
  mask = fillHoles(largestComponent(mask, w, h), w, h);
  let cover = 0;
  for (let i = 0; i < n; i++) cover += mask[i];
  cover /= n;
  if (mode !== 'alpha' && (cover < minCover || cover > maxCover)) return { mask: cardMask(w, h), mode: 'card', coverage: cover };
  return { mask, mode, coverage: cover };
}

// ---------------------------------------------------------------- 2. distance field

/** 1-D squared distance transform of f (Felzenszwalb & Huttenlocher 2004). */
function dt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) {
      const p = v[k];
      s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k] && k > 0) k--;
      else break;
    }
    if (s <= z[k]) {
      // k === 0 and the new parabola wins everywhere
      v[0] = q;
      z[0] = -Infinity;
      z[1] = Infinity;
      continue;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}

/**
 * Euclidean distance from each inside pixel to the nearest outside pixel (the image border counts
 * as outside). O(w h).
 */
export function distanceField(mask, w, h) {
  const INF = 1e20;
  // pad by one pixel of "outside" so the frame edge is an outline too
  const W = w + 2;
  const H = h + 2;
  const g = new Float64Array(W * H).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[(y + 1) * W + x + 1] = mask[y * w + x] ? INF : 0;
  const m = Math.max(W, H);
  const f = new Float64Array(m);
  const d = new Float64Array(m);
  const v = new Int32Array(m);
  const z = new Float64Array(m + 1);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = g[y * W + x];
    dt1d(f, H, d, v, z);
    for (let y = 0; y < H; y++) g[y * W + x] = d[y];
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = g[y * W + x];
    dt1d(f, W, d, v, z);
    for (let x = 0; x < W; x++) g[y * W + x] = d[x];
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(g[(y + 1) * W + x + 1]);
  return out;
}

// ---------------------------------------------------------------- 3. heights

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    let cnt = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) {
        acc += src[y * w + x + r];
        cnt++;
      }
      if (x - r - 1 >= 0) {
        acc -= src[y * w + x - r - 1];
        cnt--;
      }
      if (x >= 0) tmp[y * w + x] = acc / cnt;
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    let cnt = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) {
        acc += tmp[(y + r) * w + x];
        cnt++;
      }
      if (y - r - 1 >= 0) {
        acc -= tmp[(y - r - 1) * w + x];
        cnt--;
      }
      if (y >= 0) out[y * w + x] = acc / cnt;
    }
  }
  return out;
}

/**
 * Heights 0..~1 inside the mask, 0 outside. mode 'card' keeps a flat top (rounded rim), objects
 * are inflated to the medial axis. detail: how much of the photo's light becomes relief.
 */
export function reliefHeights(img, mask, { mode = 'object', detail = 0.18 } = {}) {
  const { data, width: w, height: h } = img;
  const dist = distanceField(mask, w, h);
  let R;
  if (mode === 'card') R = Math.min(w, h) * 0.1;
  else {
    const inside = [];
    for (let i = 0; i < w * h; i++) if (mask[i]) inside.push(dist[i]);
    inside.sort((a, b) => a - b);
    R = inside.length ? inside[Math.floor(inside.length * 0.98)] || 1 : 1;
  }
  const lum = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) lum[p] = lumAt(data, p * 4);
  const soft = boxBlur(lum, w, h, Math.max(2, Math.round(Math.min(w, h) / 40)));
  const hts = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (!mask[p]) continue;
    const t = Math.min(1, dist[p] / R);
    const dome = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))); // quarter circle: round rim, full centre
    const fine = (lum[p] - soft[p]) * detail * t; // relief fades to nothing at the rim
    hts[p] = Math.max(0, (mode === 'card' ? 0.35 * dome : dome) + fine);
  }
  // two light passes smooth pixel steps without losing the shape
  const sm = boxBlur(boxBlur(hts, w, h, 1), w, h, 1);
  for (let p = 0; p < w * h; p++) hts[p] = mask[p] ? sm[p] : 0;
  return hts;
}

// ---------------------------------------------------------------- 4. rules

/** Height map -> multi-omni rules (heights quantised to 0..255). */
export function depthToRules(hts) {
  let max = 0;
  for (const v of hts) max = Math.max(max, v);
  const scale = max > 0 ? 255 / max : 1;
  const q = Array.from(hts, (v) => (v > 0 ? Math.max(1, Math.round(v * scale)) : 0)); // inside stays inside
  const payload = encodeNumbers(q);
  const rawBytes = JSON.stringify(q).length;
  const ruleBytes = JSON.stringify(payload).length;
  return { payload, max, stats: { values: q.length, segments: payload.s.length, exceptions: payload.x ? payload.x.length : 0, rawBytes, ruleBytes, ratio: rawBytes / ruleBytes } };
}

export function rulesToDepth({ payload, max }) {
  const q = decodeNumbers(payload);
  const k = max / 255;
  return Float32Array.from(q, (v) => Number(v) * k);
}

// ---------------------------------------------------------------- 5. mesh

/**
 * Closed solid from a height map. Units: the longer image side spans 2 (x, y in -1..1).
 * Returns { positions, normals, uvs, indices, vertexCount, triangleCount, bounds }.
 */
export function buildMesh(hts, mask, w, h, { depth = 0.42, back = 0.45, base = 0.035 } = {}) {
  const S = Math.max(w, h) / 2;
  const front = new Int32Array(w * h).fill(-1);
  let nv = 0;
  for (let p = 0; p < w * h; p++) if (mask[p]) front[p] = nv++;
  const positions = new Float32Array(nv * 2 * 3);
  const uvs = new Float32Array(nv * 2 * 2);
  for (let p = 0; p < w * h; p++) {
    const i = front[p];
    if (i < 0) continue;
    const x = p % w;
    const y = (p - x) / w;
    const px = (x + 0.5 - w / 2) / S;
    const py = -(y + 0.5 - h / 2) / S;
    const zf = base + hts[p] * depth;
    const zb = -(base + hts[p] * depth * back);
    positions.set([px, py, zf], i * 3);
    positions.set([px, py, zb], (i + nv) * 3);
    const u = (x + 0.5) / w;
    const v = (y + 0.5) / h;
    uvs.set([u, v], i * 2);
    uvs.set([u, v], (i + nv) * 2);
  }
  const tris = [];
  const edges = new Map(); // directed boundary bookkeeping: undirected key -> count and one direction
  const addTri = (a, b, c) => {
    tris.push(a, b, c);
    for (const [s, t] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = s < t ? s * 4294967296 + t : t * 4294967296 + s;
      const e = edges.get(key);
      if (e) e.n++;
      else edges.set(key, { n: 1, s, t });
    }
  };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const a = front[y * w + x];
      const b = front[y * w + x + 1];
      const c = front[(y + 1) * w + x];
      const d = front[(y + 1) * w + x + 1];
      const inside = (a >= 0) + (b >= 0) + (c >= 0) + (d >= 0);
      if (inside === 4) {
        addTri(a, c, b); // counter-clockwise seen from +z (y grows downward in the image)
        addTri(b, c, d);
      } else if (inside === 3) {
        if (a < 0) addTri(b, c, d);
        else if (b < 0) addTri(a, c, d);
        else if (c < 0) addTri(a, d, b);
        else addTri(a, c, b);
      }
    }
  }
  const frontTris = tris.length;
  // back: the same triangles, reversed, on the back vertices
  for (let i = 0; i < frontTris; i += 3) tris.push(tris[i] + nv, tris[i + 2] + nv, tris[i + 1] + nv);
  // side walls along outline edges (used by exactly one front triangle), in that triangle's direction
  for (const e of edges.values()) {
    if (e.n !== 1) continue;
    const { s, t } = e;
    tris.push(t, s, s + nv, t, s + nv, t + nv);
  }
  const indices = Uint32Array.from(tris);
  // vertex normals: area-weighted face normals
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a];
    const vy = positions[c + 1] - positions[a + 1];
    const vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      normals[k] += nx;
      normals[k + 1] += ny;
      normals[k + 2] += nz;
    }
  }
  for (let k = 0; k < normals.length; k += 3) {
    const l = Math.hypot(normals[k], normals[k + 1], normals[k + 2]) || 1;
    normals[k] /= l;
    normals[k + 1] /= l;
    normals[k + 2] /= l;
  }
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < positions.length; k += 3) {
    for (let j = 0; j < 3; j++) {
      min[j] = Math.min(min[j], positions[k + j]);
      max[j] = Math.max(max[j], positions[k + j]);
    }
  }
  return { positions, normals, uvs, indices, vertexCount: nv * 2, triangleCount: indices.length / 3, bounds: { min, max } };
}

// ---------------------------------------------------------------- 6. glTF binary

/**
 * glTF 2.0 binary (.glb). scale: metres per mesh unit (default 0.15: a 30 cm object).
 * jpeg: Uint8Array of the texture image, or null.
 */
export function toGLB(mesh, { jpeg = null, scale = 0.15, name = 'Omni 3D element' } = {}) {
  const pos = Float32Array.from(mesh.positions, (v) => v * scale);
  const parts = [];
  const views = [];
  let offset = 0;
  const addView = (bytes, target) => {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) {
      parts.push(new Uint8Array(pad));
      offset += pad;
    }
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
    parts.push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    offset += bytes.byteLength;
    return views.length - 1;
  };
  const vPos = addView(pos, 34962);
  const vNrm = addView(mesh.normals, 34962);
  const vUv = addView(mesh.uvs, 34962);
  const vIdx = addView(mesh.indices, 34963);
  const vImg = jpeg ? addView(jpeg) : -1;
  const min = [0, 1, 2].map((j) => mesh.bounds.min[j] * scale);
  const max = [0, 1, 2].map((j) => mesh.bounds.max[j] * scale);
  const count = mesh.vertexCount;
  const json = {
    asset: { version: '2.0', generator: 'Omni Workspace photo-to-3D' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ name: 'photo', pbrMetallicRoughness: { ...(jpeg ? { baseColorTexture: { index: 0 } } : { baseColorFactor: [0.4, 0.9, 1, 1] }), metallicFactor: 0, roughnessFactor: 0.75 } }],
    accessors: [
      { bufferView: vPos, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: vNrm, componentType: 5126, count, type: 'VEC3' },
      { bufferView: vUv, componentType: 5126, count, type: 'VEC2' },
      { bufferView: vIdx, componentType: 5125, count: mesh.indices.length, type: 'SCALAR' },
    ],
    bufferViews: views,
    buffers: [{ byteLength: 0 }],
  };
  if (jpeg) {
    json.textures = [{ source: 0, sampler: 0 }];
    json.samplers = [{ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }];
    json.images = [{ bufferView: vImg, mimeType: 'image/jpeg' }];
  }
  const binLen = offset + ((4 - (offset % 4)) % 4);
  json.buffers[0].byteLength = binLen;
  const enc = new TextEncoder();
  let jsonBytes = enc.encode(JSON.stringify(json));
  const jpad = (4 - (jsonBytes.length % 4)) % 4;
  if (jpad) {
    const padded = new Uint8Array(jsonBytes.length + jpad).fill(0x20);
    padded.set(jsonBytes);
    jsonBytes = padded;
  }
  const total = 12 + 8 + jsonBytes.length + 8 + binLen;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.length, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(jsonBytes, 20);
  let at = 20 + jsonBytes.length;
  dv.setUint32(at, binLen, true);
  dv.setUint32(at + 4, 0x004e4942, true); // 'BIN\0'
  at += 8;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

/** The whole pipeline on a small image (<= ~200 px a side). */
export function photoTo3D(img, opts = {}) {
  const { mask, mode, coverage } = foregroundMask(img, opts);
  const hts = reliefHeights(img, mask, { mode, detail: opts.detail });
  const rules = depthToRules(hts);
  const mesh = buildMesh(hts, mask, img.width, img.height, opts);
  return { mask, mode, coverage, heights: hts, rules, mesh };
}

/** Rebuild the mask and heights from stored rules (the mask is where height > 0). */
export function fromRules(stored, w, h, opts = {}) {
  const hts = rulesToDepth(stored);
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = hts[i] > 0 ? 1 : 0;
  return { heights: hts, mask, mesh: buildMesh(hts, mask, w, h, opts) };
}
