'use strict';
// Static group template, no participants' scans and no network access.
const assert = require('node:assert/strict');
const path = require('node:path');
const { inflateSync } = require('node:zlib');
const { createHash } = require('node:crypto');

const S = (globalThis.HWMStudio = {});
for (const module of ['volume', 'mri', 'mesh', 'cast', 'gpu', 'input']) {
  require(path.join(__dirname, '../src/human_worldmodel/studio3d/assets/hwm_neuro_' + module + '.js'));
}
const { NeuroVolume: V, NeuroMRI: M, NeuroMesh: G, NeuroCast: C } = S;
const sha = (a) => createHash('sha256').update(a).digest('hex');
const unpack = (s) => new Uint8Array(inflateSync(Buffer.from(s, 'base64')));
const t1 = M.reconstruct(unpack(V.deflate));
const priors = unpack(V.probabilities);
const fields = M.expand(t1, priors);
assert.equal(sha(t1), V.meta.sha256);
assert.equal(sha(priors), V.meta.fieldsSha256);
assert.equal(M.guide.ml, 18);
assert.deepEqual(M.guide.centre, [0, -82, 13]);
assert.deepEqual(M.last, [73, 74, 83]);
assert.deepEqual(M.origin, [-73, -109, -73]);
assert.equal(t1[M.index([0, -82, 13])], 136);
assert.equal(M.index([-74, 0, 0]), -1);
assert.equal(M.index([0, 75, 0]), -1);
assert.equal(M.index([0, 0, 86]), -1);
assert.deepEqual(M.snap([-74, 98, -91]), [-73, 74, -73]);
assert.equal(M.contains([0, -92, 28]), true);
assert.equal(M.contains([0, -93, 28]), false);
assert.throws(() => M.reconstruct(t1.subarray(2)));
assert.throws(() => M.expand(t1, priors.subarray(2)));
for (const [j, k] of ['gm', 'wm', 'csf'].entries()) {
  let n = 0;
  const a = fields[k];
  for (let i = 0; i < a.length; i++) {
    if (!t1[i] && a[i]) throw Error('Escaped mask');
    if (a[i] % 17) throw Error('Unexpected quantization');
    if (a[i] > 127) n++;
  }
  assert.equal(n, V.meta.halfCounts[j]);
}
for (let axis = 0; axis < 3; axis++) {
  const { h, v } = M.axes[axis];
  const f = M.layout(axis, 517, 349, 14);
  for (const p of [M.guide.centre, M.origin, M.last, [-31, 18, 49], [17, -66, 1], [28, -82, 18]]) {
    assert.deepEqual(f.cursor(...f.point(p), p), p);
    const img = M.sections(t1, axis, p[axis]);
    const j = M.last[v] - p[v];
    const i = axis === 0 ? M.last[h] - p[h] : p[h] - M.origin[h];
    assert.equal(img.data[j * img.width + i], t1[M.index(p)]);
  }
  const dirs = M.axes[axis].labels;
  assert.equal(dirs, ['APSI', 'LRSI', 'LRAP'][axis]);
  assert.equal(f.point(M.origin)[0] < f.point(M.last)[0], axis !== 0);
}
const raster = C.raster();
const w = 298,
  h = 256;
const rgba = new Uint8ClampedArray(w * h * 4);
const options = { point: [0, -82, 13], axis: 0, cut: true, yaw: -1.2, pitch: 0.1, layer: 't1' };
const pose = C.frame(w, h, options);
const iso = G.make(t1, 150.5);
assert.equal(iso.count, 371685);
assert.equal(iso.triangles, 753248);
assert.ok(iso.indices.every((i) => i < iso.count));
assert.ok(iso.vertices.every(Number.isFinite));
for (const p of [M.guide.centre, M.origin, M.last, [-26, 15, 11]]) {
  const recovered = pose.at(...pose.project(p));
  assert.ok(recovered.every((t, j) => Math.abs(p[j] - t) < 1e-10));
}
raster.draw(t1, iso, pose, rgba);
const centrePick = raster.pick(pose, w / 2, h / 2);
assert.ok(centrePick);
assert.equal(centrePick[0], 0);
assert.equal(raster.pick(pose, -1, 0), null);
assert.equal(raster.pick(pose, 0, 0), null);
const normal = C.frame(w, h, { ...options, cut: false });
raster.draw(t1, iso, normal, rgba);
assert.ok(raster.pick(normal, w / 2, h / 2)[0] < -18);
const coarse = G.make(t1, 150.5, 3);
assert.ok(coarse.triangles > 15000 && coarse.triangles < iso.triangles / 4);
for (const layer of ['gm', 'wm', 'csf']) {
  const field = fields[layer],
    mesh = G.make(field, 127.5, 3);
  assert.ok(mesh.indices.every((i) => i < mesh.count));
  const f = C.frame(w, h, { ...options, layer, axis: 2, cut: false });
  const depth = raster.draw(t1, mesh, f, rgba, field, coarse);
  // Contextual silhouette is visible but not pickable.
  const i = depth.findIndex((t, j) => !Number.isFinite(t) && rgba[j * 4 + 3] > 0);
  assert.ok(i >= 0);
  assert.equal(raster.pick(f, i % w, Math.floor(i / w)), null);
}

// Navigation keeps the fixed guide independent of a movable RAS cursor.
const nav = S.NeuroInput;
const viewer = nav.initial(false);
assert.equal(viewer.primary, 3);
assert.deepEqual(viewer.point, [0, -82, 13]);
for (const axis of [1, 2, 0]) {
  if (viewer.cut) nav.move(viewer, 'cut');
  nav.move(viewer, 'axis', axis);
  nav.move(viewer, 'coord', 1000);
  assert.equal(viewer.point[axis], M.last[axis]);
  nav.move(viewer, 'coord', -999);
  assert.equal(viewer.point[axis], M.origin[axis]);
  nav.move(viewer, 'centre');
  nav.move(viewer, 'cut');
  for (const side of [viewer.side, -viewer.side]) {
    const f = C.frame(w, h, viewer);
    assert.equal(f.side, side);
    assert.ok(f.eye[axis] * side > 0.9);
    assert.equal(f.slice, M.guide.centre[axis]);
    nav.move(viewer, 'flip');
  }
}
nav.move(viewer, 'primary', 0);
nav.move(viewer, 'locate', 2);
assert.equal(viewer.primary, 0);
assert.equal(viewer.axis, 2);
nav.move(viewer, 'zoom', 27);
assert.equal(viewer.zoom, 5);
nav.move(viewer, 'home');
assert.equal(viewer.zoom, 1);
assert.equal(viewer.cut, false);
assert.deepEqual(M.guide.centre, [0, -82, 13]);
