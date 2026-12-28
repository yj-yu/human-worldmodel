'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = { WorldView: {} };
for (const name of ['data', '', 'render', 'marks', 'view']) {
  require('../src/human_worldmodel/studio3d/assets/hwm_glucan' + (name ? '_' + name : '') + '.js');
}
const { Glucan: G, GlucanRender: R, GlucanView: V, GlucanMarks: M } = HWMStudio;
const near = (a, b, epsilon = 1e-7) => assert.ok(Math.abs(a - b) < epsilon, a + ' vs ' + b);
assert.equal(G.branch.acceptor, 2);
assert.equal(G.linear.acceptor, 2);
assert.equal(G.branch.donor, 3);
assert.equal(G.linear.donor, 6);
assert.deepEqual(
  G.order.map((r) => r.index),
  [1, 4, 0, 2, 3],
);
assert.deepEqual(
  G.order.map((r) => +r.length.toFixed(3)),
  [1.439, 1.426, 1.453, 1.431, 1.445],
);
assert.deepEqual(
  G.order.map((r) => +r.angle.toFixed(1)),
  [118.5, 113.4, 116.3, 114.9, 117.7],
);
assert.equal(G.tag(G.branch.ids[1]), 'B2 · O6');
assert.equal(M.distance(V.defaults()), null);
assert.equal(G.unpack(G.data.map).length, 103776);
assert.throws(() => G.unpack({ ...G.data.map, rle: 'AA==' }));
assert.throws(() => G.unpack({ ...G.data.map, rle: 'AQ==' }));
function square(a, b, c, d) {
  const out = [];
  G.square(a, b, c, d, 5, (...pts) => out.push(pts));
  return out;
}
assert.deepEqual(square(0, 7, 1, 7), []);
assert.deepEqual(square(7, 3, 3, 7), [[0.5, 0, 0.5, 1]]);
assert.deepEqual(square(7, 7, 3, 3), [[0, 0.5, 1, 0.5]]);
// Ambiguous configurations connect across the high or low diagonal.
assert.deepEqual(square(9, 4, 9, 4), [
  [0.8, 0, 1, 0.2],
  [0.2, 1, 0, 0.8],
]);
assert.deepEqual(square(6, 1, 6, 1), [
  [0.2, 0, 0, 0.2],
  [0.8, 1, 1, 0.8],
]);
for (const [threshold, count] of [
  [0.6, 10758],
  [1, 8974],
  [2, 5760],
  [3, 2578],
]) {
  const grid = G.contours(threshold);
  assert.equal(grid.length, count);
  assert.equal(grid, G.contours(threshold));
  for (const row of grid) {
    assert.equal(row.length, 6);
    assert.ok(row.every(Number.isFinite));
    const d = Math.hypot(row[0] - row[3], row[1] - row[4], row[2] - row[5]);
    assert.ok(d > 1e-7 && d <= G.data.map.spacing * Math.SQRT2 + 1e-7);
  }
}
assert.equal(G.contours(1, G.branch).length, 3163);
assert.equal(G.contours(1, G.linear).length, 2992);
const state = V.defaults();
const camera = { yaw: 0, pitch: 0, x: 0, y: 0, zoom: 1 };
let pixels;
const raster = R.raster({
  getContext: () => ({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (img) => {
      pixels = img.data;
    },
  }),
});
for (const link of G.order)
  for (const pair of [false, true]) {
    const cam = G.camera(625, 468, camera, pair ? link : null);
    assert.equal(
      cam.subset.length,
      pair ? G.ringAtoms[link.donor - 1].length + G.ringAtoms[link.acceptor - 1].length : 67,
    );
    const spec = { ...state, link: link.index, pair, style: 'sticks' };
    raster.render(cam, spec, 1);
    for (const id of link.ids) {
      const [x, y] = cam.points[id];
      assert.equal(raster.pick(x, y, 0), id);
      const j = Math.round(y) * cam.w + Math.round(x);
      assert.equal(pixels[4 * j + 3], 255);
    }
    assert.equal(raster.pick(0, 0), null);
    assert.equal(pixels[3], 0);
    const moved = G.camera(420, 310, { yaw: 2.1, pitch: -0.61, x: 1, y: -1, zoom: 1.65 }, pair ? link : null);
    for (const [i, j] of [
      [link.ids[0], link.ids[1]],
      [link.ids[1], link.ids[2]],
    ]) {
      const r = Math.hypot(...moved.points[i].map((v, k) => v - moved.points[j][k]));
      near(r / moved.scale, G.distance(i, j));
      near(M.distance({ picks: [i, j] }), G.distance(i, j));
    }
  }
state.picks = [23, 22];
const csv = V.csv(state)
  .trim()
  .split('\r\n')
  .map((line) => line.split(','));
assert.equal(csv.length, 7);
assert.ok(csv.every((row) => row.length === 17));
assert.deepEqual(csv[1].slice(3, 11), ['3', '2', 'C1', 'O6', 'C6', '1.439', '1.435', '118.5']);
assert.deepEqual(csv[6].slice(11, 14), ['B3-C1', 'B2-O6', '1.439']);

const coordinates = V.coordinates()
  .trim()
  .split('\r\n')
  .map((s) => s.split(','));
assert.equal(coordinates.length, 68);
assert.ok(coordinates.every((row) => row.length === 10));
assert.deepEqual(coordinates[23], [
  '4J3W',
  'B',
  '2',
  'O6',
  '-47.132',
  '-5.051',
  '-11.795',
  '12.55',
  '0.952',
  '0.060',
]);
