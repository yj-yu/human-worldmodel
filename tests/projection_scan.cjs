'use strict';
// Compact analytic phantoms independent of the human mesh or GPU.
const assert = require('node:assert/strict');
const vm = require('node:vm');
globalThis.HWMStudio = {};
for (const key of ['scan', 'physics', 'pixels', 'pipeline'])
  require('../src/human_worldmodel/studio3d/assets/hwm_projection_' + key + '.js');
const {
  ProjectionScan: R,
  ProjectionPhysics: P,
  ProjectionPixels: Pixels,
  ProjectionPipeline: Q,
} = globalThis.HWMStudio;
function near(a, b, tolerance = 1e-6) {
  assert(Math.abs(a - b) < tolerance, a + ' != ' + b);
}
function camera(width = 101, height = 101, yaw = 0, pitch = 0) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  return { width, height, scale: 500, m: [c, s * sp, s * cp, 0, cp, -sp, -s, c * sp, c * cp], x: 0, y: 0 };
}
// right-handed mm boxes. Faces deliberately meet on the central ray.
function boxes(rows) {
  const position = [],
    faces = [],
    labels = [];
  for (const [m, low, high, r = 100, reverse = false, open = false] of rows) {
    const start = position.length / 3;
    for (const z of [low, high])
      for (const [x, y] of [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ])
        position.push(x * 0.001, 0.86 + y * 0.001, z * 0.001);
    for (const [a, b, c, d] of [
      [0, 3, 2, 1],
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
      [4, 5, 6, 7],
    ]) {
      if (open && a === 4) continue;
      const indices = [a, b, c, a, c, d];
      if (reverse) indices.reverse();
      faces.push(...indices.map((i) => i + start));
      labels.push(m, m);
    }
  }
  return {
    position: Float64Array.from(position),
    faces: Uint32Array.from(faces),
    labels: Uint8Array.from(labels),
  };
}
const mu = P.coefficients(60);
const water = boxes([
  [0, -50, 50],
  [4, -50, 50],
]);
near(mu[0], (0.2048 * 1.06) / 10, 1e-14);
near(mu[4], 0.02059, 1e-14);
near(P.coefficients(40, 1, 0)[6], (0.6655 * 1.92) / 10, 1e-14);
near(P.coefficients(40, 0, 1)[1], (0.2485 * 0.001205) / 10, 1e-14);
near(P.coefficients(80, 0, 0.7)[6], P.coefficients(80)[0], 1e-14);
assert.throws(() => P.coefficients(70), RangeError);
assert.throws(() => P.coefficients(50, 1.25), RangeError);
assert.throws(() => P.coefficients(60, 0.5, NaN), RangeError);
const f = camera();
const clear = R.scan(water, f);
assert.equal(clear.rejected, 0);
const middle = P.sample(clear, 50, 50, mu);
near(middle.total, 100);
near(middle.water, 100);
near(middle.primary, Math.exp(-2.059), 1e-13);
near(middle.tau, 2.059, 1e-13);
assert.equal(P.sample(clear, -1, 0, mu), null);
assert.equal(P.sample(clear, 0, 101, mu), null);
const area = clear.mm.reduce((a, x) => a + x, 0) / 100;
// Filled exactly once across both shared diagonals, 100 x 100 pixels.
near(area, 10000);
const cube = boxes([[0, -100, 100]]);
for (const [yaw, pitch] of [
  [0, 0],
  [0.38, -0.4],
  [0.87, 0.42],
  [Math.PI / 2, 0],
  [2.5, 0.11],
  [Math.PI, 0],
]) {
  const view = camera(95, 95, yaw, pitch);
  const volume = R.scan(cube, view);
  const analytical = 200 / Math.max(...[2, 5, 8].map((i) => Math.abs(view.m[i])));
  near(P.sample(volume, 47, 47, mu).total, analytical, 0.00003);
  assert.equal(volume.rejected, 0);
  for (const row of [0, 5, 47, 82]) {
    const line = R.slice(cube, view, row);
    assert.equal(line.rejected, 0);
    for (let col = 0; col < view.width; col += 7)
      near(P.sample(line, col, 0, mu).total, P.sample(volume, col, row, mu).total, 0.0002);
  }
}
const layers = [
  [0, -100, 100],
  [0, -210, -170],
  [1, -50, 50],
  [4, 15, 35],
  [5, -20, -14],
  [6, 0, 25],
  [6, -10, 10],
  [6, 130, 150],
]; // a disconnected bone beyond skin must not cast a shadow
const phantom = boxes(layers),
  image = R.scan(phantom, f);
assert.equal(image.rejected, 0);
assert.deepEqual(R.scan(boxes(layers.slice().reverse()), f).mm, image.mm);
const read = P.sample(image, 50, 50, mu);
assert.deepEqual(read.lengths, [140, 49, 0, 0, 10, 6, 35]);
near(read.total, 240);
near(read.tau, 140 * mu[0] + 49 * mu[1] + 10 * mu[4] + 6 * mu[5] + 35 * mu[6]);
const intervals = P.intervals(R.slice(phantom, f, 50), 50);
assert.deepEqual(
  intervals.map((i) => i.material),
  [0, 1, 4, 6, 1, 5, 1, 0, 0],
);
near(intervals[7].far - intervals[8].near, 70);
const insideOut = R.scan(
  boxes([
    [0, -50, 50],
    [0, -25, 25, 50, true],
  ]),
  f,
);
near(P.sample(insideOut, 50, 50, mu).total, 50);
const hole = R.scan(boxes([[0, -50, 50, 40, false, true]]), f);
assert(hole.rejected > 0);
assert.equal(P.sample(hole, 50, 50, mu), null);
near(P.sample(hole, 0, 0, mu).primary, 1);
const deep = boxes(Array.from({ length: 100 }, (_, i) => [0, i * 2, i * 2 + 1]));
const stacked = R.scan(deep, camera(1, 1));
near(P.sample(stacked, 0, 0, mu).total, 100);
assert.equal(P.intervals(stacked, 0).length, 100);
// Exercise the actual no-network worker string, paired display, geometry
// cache, material controls, baseline-specific µ and zero-difference view.
let posted;
const self = {
  postMessage(data) {
    posted = data;
  },
};
vm.runInNewContext(Q.workerSource(), { self });
const packet = {
  current: { id: 'A', geometry: phantom, mu },
  camera: f,
  row: 50,
  style: { mu, mode: 'film', second: 'organ', detail: true },
};
self.onmessage({ data: packet });
const pixels = Pixels.render(image, f.scale, { mu });
assert.deepEqual(Array.from(posted.rgba), Array.from(pixels));
assert.notDeepEqual(Array.from(posted.pair), Array.from(pixels));
assert.deepEqual(Array.from(posted.line.mm), Array.from(R.slice(phantom, f, 50).mm));
delete packet.current.geometry;
packet.baseline = { id: 'A', mu };
packet.style.mode = 'delta';
packet.style.second = null;
self.onmessage({ data: packet });
const equal = posted.rgba;
assert(posted.other);
const spot = (50 * 101 + 50) * 4;
packet.baseline.mu = P.coefficients(60, 0.45, 0.2);
self.onmessage({ data: packet });
assert(posted.rgba[spot + 2] > equal[spot + 2]);
packet.baseline.mu = P.coefficients(60, 0.45, 0.9);
self.onmessage({ data: packet });
assert(posted.rgba[spot] > equal[spot]);
assert.deepEqual(P.sample(image, 50, 50, mu).lengths, read.lengths);

// The section carried by a full scan and a separately probed row
// agree. A change in row alone must not invalidate image rendering.
let scans = 0,
  slices = 0,
  renders = 0;
const processor = Q.processor(
  (...x) => {
    scans++;
    return R.scan(...x);
  },
  (...x) => {
    slices++;
    return R.slice(...x);
  },
  (...x) => {
    renders++;
    return Pixels.render(...x);
  },
);
const clean = {
  ...packet,
  current: { ...packet.current, geometry: phantom },
  style: { ...packet.style, mode: 'film', second: 'organ' },
  baseline: null,
};
const initial = processor(clean);
assert.deepEqual([scans, slices, renders], [1, 0, 2]);
for (const row of [32, 48, 83]) {
  const obs = processor({ ...clean, row });
  const direct = R.slice(phantom, f, row);
  assert.equal(obs.rgba, initial.rgba);
  assert.deepEqual(obs.line.mm, direct.mm);
  assert.deepEqual(obs.line.sections, direct.sections);
}
assert.deepEqual([scans, slices, renders], [1, 3, 2]);
processor({ ...clean, row: 83, style: { ...clean.style, gain: 1.2 } });
assert.deepEqual([scans, slices, renders], [1, 3, 4]);

// A comparison changes the state, with both plates using the same display
// processing. Retain the other plate's own air fraction and projection.
const reference = { id: 'ref', geometry: cube, mu: P.coefficients(60, 0.45, 0.1) };
const dual = processor({
  ...clean,
  baseline: reference,
  style: { ...clean.style, match: true, second: 'film' },
});
assert.deepEqual(dual.rgba, initial.rgba);
assert.deepEqual(dual.pair, Pixels.render(R.scan(cube, f), f.scale, { mu: reference.mu }));
const airChanged = processor({
  ...clean,
  baseline: { ...clean.current, mu: reference.mu },
  style: { ...clean.style, match: true, second: 'film' },
});
assert.deepEqual(airChanged.pair, Pixels.render(image, f.scale, { mu: reference.mu }));
assert.notDeepEqual(airChanged.rgba, airChanged.pair);
