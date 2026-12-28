'use strict';
// Topology, volume and contact checks on the same buffers sent to WebGL.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig home_section home_lumen home_slice void_mesh'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { BodyTract: T, Urinary: U, VoidMesh: V } = globalThis.HWMStudio;
const near = (a, b, t = 1e-5) => assert.ok(Math.abs(a - b) < t, a + ' vs ' + b);
const source = T.build(),
  reference = U.reference(),
  src = source.tissue.vertices.slice(),
  radial = V.shellRadius(reference);
const m = V.geometry();
const { indices, vertices: v, count } = m.layer;
const bladder = source.ranges.get(T.bladder);
const duct = source.ranges.get('FJ3148');
assert.ok(m.edgeCount > 100);
assert.ok(indices.every((i) => i < count));
const volumes = [0, 39.999, 40, 55, 101, 164, 275, 338, 446, 550, 720];
for (const volume of volumes) {
  const frame = m.update(volume, 0.43, 13);
  assert.equal(frame, m.update(volume, 0.43, 13));
  const { center, scale, inner } = frame.state;
  assert.ok(v.every(Number.isFinite));
  assert.equal(frame.bounded, volume < 40 || volume > 550);
  const point = (i) => [v[12 * i], v[12 * i + 1], v[12 * i + 2]];
  const ref = (i) => point(i).map((x, k) => (1000 * x - center[k]) / scale[k]);
  let checks = 0;
  for (let i = 0; i < m.base; i++) {
    const id = v[12 * i + 10] & 4095;
    if ((v[12 * i + 7] === 3 || id === duct.id) && src[12 * i + 1] < 0.925 && src[12 * i + 1] > 0.865) {
      const ratio = radial(...ref(i));
      assert.ok(ratio > inner, volume + ' mL, tube ratio ' + ratio + ' should be > ' + inner);
      checks++;
    }
  }
  assert.ok(checks > 30);
  for (let i = m.base; i < m.base + m.points; i += 11) {
    const a = ref(i),
      b = ref(i + m.points);
    near(radial(...a), 1, 6e-6);
    near(radial(...b), inner, 6e-6);
    assert.ok(a[2] < 1e-5);
    for (let j = 0; j < 3; j++) near(a[j] * inner, b[j], 7e-5);
    assert.equal(v[12 * i + 10] & 4095, bladder.id);
  }
  // Material seams have duplicated coordinates, but every oriented
  // topological edge of this half-wall must have one reverse.
  if (volume === 164 || volume === 550 || volume === 40) {
    const edges = new Set(),
      ids = new Map();
    const index = (i) => {
      const key = point(i).join('/');
      if (!ids.has(key)) ids.set(key, ids.size);
      return ids.get(key);
    };
    let rimArea = 0;
    for (let j = 0; j < indices.length; j += 3) {
      const a = indices[j],
        b = indices[j + 1],
        c = indices[j + 2];
      if (a < m.base) continue;
      if (a >= m.ring) {
        const [x, y] = point(a),
          [u, w] = point(b),
          [s, t] = point(c);
        const area = 0.5 * ((u - x) * (t - y) - (w - y) * (s - x));
        assert.ok(area > 0);
        rimArea += area * 1e6;
      }
      const tri = [index(a), index(b), index(c)];
      for (let k = 0; k < 3; k++) {
        const u = tri[k],
          w = tri[(k + 1) % 3];
        assert.notEqual(u, w);
        const key = u * count + w;
        assert.ok(!edges.has(key), 'duplicate directed edge');
        edges.add(key);
      }
    }
    for (const edge of edges)
      assert.ok(edges.has((edge % count) * count + Math.floor(edge / count)), 'open wall');
    const segments = U.contour(reference, 2);
    // The order of each segment in contour() follows face iteration.
    const positive = segments.reduce((s, [a, b]) => s + 0.5 * Math.abs(a[0] * b[1] - a[1] * b[0]), 0);
    near(rimArea, positive * scale[0] * scale[1] * (1 - inner * inner), 0.02);
  }
}
assert.deepEqual(src, source.tissue.vertices);
assert.throws(() => m.update(34, 1.2, 1), RangeError);
assert.throws(() => m.update(34, 0.5, -1), RangeError);
assert.throws(() => m.update(-2, 0, 0), RangeError);
console.log('Watertight clipped wall with', m.edgeCount, 'shared edges. Tube ends and atlas checked.');
