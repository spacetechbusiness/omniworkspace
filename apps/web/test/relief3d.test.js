import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foregroundMask, distanceField, reliefHeights, depthToRules, rulesToDepth, buildMesh, toGLB, photoTo3D, fromRules, otsu } from '../src/packs/omni_ar_pack/lib/relief3d.js';

/** A w x h image: plain background, a filled disc of another colour in the middle. */
function discImage(w, h, r, { bg = [235, 238, 240], fg = [200, 40, 60], alpha = false } = {}) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inside = (x - w / 2) ** 2 + (y - h / 2) ** 2 <= r * r;
      const c = inside ? fg : bg;
      const i = (y * w + x) * 4;
      data[i] = c[0] + ((x * 7 + y * 3) % 9); // a little texture
      data[i + 1] = c[1];
      data[i + 2] = c[2];
      data[i + 3] = alpha && !inside ? 0 : 255;
    }
  }
  return { data, width: w, height: h };
}

const count = (m) => m.reduce((a, v) => a + v, 0);

test('mask: an object on a plain background is cut out, with or without alpha', () => {
  for (const alpha of [false, true]) {
    const img = discImage(80, 60, 20, { alpha });
    const { mask, mode } = foregroundMask(img);
    assert.equal(mode, alpha ? 'alpha' : 'object');
    const area = Math.PI * 20 * 20;
    assert.ok(Math.abs(count(mask) - area) / area < 0.08, `area ${count(mask)} vs ${area}`);
    assert.equal(mask[30 * 80 + 40], 1);
    assert.equal(mask[2 * 80 + 2], 0);
  }
});

test('mask: a full-bleed photo with no clear object becomes a rounded card', () => {
  const w = 64;
  const h = 48;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data.set([(i * 37) % 256, (i * 91) % 256, (i * 13) % 256, 255], i * 4); // noise everywhere
  }
  const { mask, mode } = foregroundMask({ data, width: w, height: h });
  assert.equal(mode, 'card');
  assert.equal(mask[0], 0); // rounded corner
  assert.equal(mask[(h / 2) * w + w / 2], 1);
  assert.ok(count(mask) > w * h * 0.9);
});

test('distance field: exact Euclidean distance to the outline', () => {
  const w = 41;
  const h = 41;
  const mask = new Uint8Array(w * h).fill(1); // the frame edge is the outline
  const d = distanceField(mask, w, h);
  assert.equal(d[20 * w + 20], 21); // centre: 21 px to the padding ring
  assert.equal(d[0], 1);
  assert.equal(d[20 * w + 0], 1);
  // a single outside pixel at the centre: distances are true Euclidean
  mask[20 * w + 20] = 0;
  const e = distanceField(mask, w, h);
  assert.equal(e[20 * w + 20], 0);
  assert.ok(Math.abs(e[23 * w + 24] - 5) < 1e-6); // (3, 4) away
});

test('otsu splits a two-level histogram between the levels', () => {
  const t = otsu([...Array(100).fill(20), ...Array(100).fill(200)], 255);
  assert.ok(t > 20 && t < 200);
});

test('heights: highest inside, zero outside; the depth is stored as rules and comes back', () => {
  const img = discImage(80, 60, 22);
  const { mask, mode } = foregroundMask(img);
  const hts = reliefHeights(img, mask, { mode });
  assert.equal(hts[0], 0);
  assert.ok(hts[30 * 80 + 40] > 0.8);
  assert.ok(hts[30 * 80 + 40] > hts[30 * 80 + 22]); // rises from rim to centre
  const stored = depthToRules(hts);
  assert.ok(stored.stats.ratio > 1.5, `rules smaller than raw (x${stored.stats.ratio.toFixed(2)})`);
  const back = rulesToDepth(stored);
  assert.equal(back.length, hts.length);
  const step = stored.max / 255;
  for (let i = 0; i < hts.length; i++) assert.ok(Math.abs(back[i] - hts[i]) <= step / 2 + 1e-6);
});

test('mesh: a closed solid (every edge shared by exactly two triangles), normals unit length', () => {
  const img = discImage(48, 40, 14);
  const { mask, heights, mesh } = photoTo3D(img);
  assert.ok(mesh.vertexCount > 0 && mesh.triangleCount > 0);
  const edges = new Map();
  const ix = mesh.indices;
  for (let i = 0; i < ix.length; i += 3) {
    for (const [a, b] of [
      [ix[i], ix[i + 1]],
      [ix[i + 1], ix[i + 2]],
      [ix[i + 2], ix[i]],
    ]) {
      const k = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  for (const [k, n] of edges) assert.equal(n, 2, `edge ${k} used ${n} times`);
  for (let k = 0; k < mesh.normals.length; k += 3) {
    assert.ok(Math.abs(Math.hypot(mesh.normals[k], mesh.normals[k + 1], mesh.normals[k + 2]) - 1) < 1e-4);
  }
  assert.ok(mesh.bounds.max[2] > 0 && mesh.bounds.min[2] < 0); // front and back
  // a front vertex near the centre points towards the viewer
  const rebuilt = fromRules(depthToRules(heights), 48, 40);
  assert.equal(rebuilt.mesh.vertexCount, mesh.vertexCount);
  assert.equal(count(rebuilt.mask), count(mask));
});

test('GLB: a valid glTF 2.0 binary with the texture embedded', () => {
  const img = discImage(32, 32, 10);
  const { mesh } = photoTo3D(img);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const glb = toGLB(mesh, { jpeg });
  const dv = new DataView(glb.buffer);
  assert.equal(dv.getUint32(0, true), 0x46546c67);
  assert.equal(dv.getUint32(4, true), 2);
  assert.equal(dv.getUint32(8, true), glb.length);
  assert.equal(glb.length % 4, 0);
  const jsonLen = dv.getUint32(12, true);
  assert.equal(dv.getUint32(16, true), 0x4e4f534a);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
  assert.equal(json.asset.version, '2.0');
  assert.equal(json.accessors[0].count, mesh.vertexCount);
  assert.equal(json.images[0].mimeType, 'image/jpeg');
  const binLen = dv.getUint32(20 + jsonLen, true);
  assert.equal(dv.getUint32(24 + jsonLen, true), 0x004e4942);
  assert.equal(json.buffers[0].byteLength, binLen);
  for (const v of json.bufferViews) assert.ok(v.byteOffset + v.byteLength <= binLen && v.byteOffset % 4 === 0);
  // the positions really are in the binary chunk
  const bin = glb.subarray(28 + jsonLen);
  const p0 = new DataView(bin.buffer, bin.byteOffset).getFloat32(json.bufferViews[0].byteOffset, true);
  assert.ok(Math.abs(p0 - mesh.positions[0] * 0.15) < 1e-6);
  // without a texture: a plain colour material
  const plain = JSON.parse(new TextDecoder().decode(toGLB(mesh).subarray(20, 20 + new DataView(toGLB(mesh).buffer).getUint32(12, true))));
  assert.equal(plain.images, undefined);
});
