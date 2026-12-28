'use strict';
const assert = require('node:assert/strict');
for (const name of [
  'math',
  'micro_mesh',
  'gas_mesh',
  'micro_render',
  'sglt2_data',
  'sglt2_mesh',
  'epithelium',
  'tubule_mesh',
  'tubule_render',
])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const {
  Sglt2Mesh: G,
  TubuleMesh: M,
  Epithelium: { mat },
  TubuleRender: R,
  Math: { Vec3: V },
} = globalThis.HWMStudio;
const near = (a, b, e = 1e-6) => assert(Math.abs(a - b) <= e, a + ' vs ' + b);
const distance = (a, b) => V.length(V.sub(a, b));
const types = new Set([...Object.values(mat), ...Object.values(G.kind)]);
function check({ positions: p, normals: n, values: a, indices: f }) {
  assert(p.length > 0 && p.length % 3 === 0 && n.length === p.length && a.length === n.length);
  assert(p.every(Number.isFinite) && a.every(Number.isFinite) && f.length && f.length % 3 === 0);
  for (let i = 0; i < n.length; i += 3) {
    near(Math.hypot(n[i], n[i + 1], n[i + 2]), 1);
    assert(types.has(a[i]));
  }
  for (let i = 0; i < f.length; i += 3) {
    const x = f[i] * 3,
      y = f[i + 1] * 3,
      z = f[i + 2] * 3;
    assert(x < p.length && y < p.length && z < p.length);
    const A = p[y] - p[x],
      B = p[y + 1] - p[x + 1],
      C = p[y + 2] - p[x + 2];
    const D = p[z] - p[x],
      E = p[z + 1] - p[x + 1],
      F = p[z + 2] - p[x + 2];
    assert(Math.hypot(B * F - C * E, C * D - A * F, A * E - B * D) > 0);
  }
}
// Check the common coordinate mask independently, including unresolved
// gaps. The ribbon must have one component per observed segment.
assert.deepEqual(G.ids, ['9KKQ', '9KMN', '9KKW', '9KL0']);
assert.throws(() => G.structure('9KKX'), RangeError);
const ref = G.structure('9KKQ');
const common = [...ref.resolved.keys()].filter((k) => G.ids.every((id) => G.structure(id).resolved.has(k)));
assert.equal(common.length, 502);
for (const [j, id] of G.ids.entries()) {
  const st = G.structure(id);
  assert.equal(st.resolved.size, [579, 572, 565, 503][j]);
  assert.equal(Object.keys(st.atoms).length, [13, 12, 0, 0][j]);
  assert.equal(!!st.atoms.NA, !j);
  let sum = 0;
  for (const path of st.paths) {
    for (const [i, row] of path.entries()) {
      if (i) {
        assert.equal(row.index, path[i - 1].index + 1);
        const d = distance(row.pos, path[i - 1].pos);
        assert(d > 0.37 && d < 0.39);
      }
      if (row.chain !== 'A' || !common.includes(row.index)) assert.equal(row.shift, null);
      else {
        const d = distance(row.pos, ref.resolved.get(row.index).pos);
        near(row.shift, d);
        sum += d * d;
      }
    }
  }
  near(Math.sqrt(sum / common.length) * 10, st.rmsd, 0.001);
  for (const low of [false, true]) {
    const record = G.build(id, low);
    const cut = record.section();
    assert.equal(cut, record.section());
    check(record.whole);
    check(cut);
    if (j < 2) check(record.ligand);
    else assert.equal(record.ligand, null);
    assert(cut.indices.length < record.whole.indices.length);
    let edge = 0;
    for (let h = 2; h < cut.positions.length; h += 3) {
      assert(cut.positions[h] <= G.cleavage + 1e-7);
      if (Math.abs(cut.positions[h] - G.cleavage) < 1e-7) edge++;
    }
    assert(edge > 10);
    // Each trace is capped at both ends. Expect twice the Euler
    // characteristic difference in triangle count per segment.
    assert.equal(
      record.whole.indices.length / 3,
      (2 * record.whole.positions.length) / 3 - 4 * st.paths.length,
    );
  }
}
assert.deepEqual(M.diameters, [54.2, 58.1, 56.6]);
assert.throws(() => M.tube(3, true), RangeError);
for (const [depth, d] of M.diameters.entries()) {
  for (let i = 0; i <= 56; i++) {
    let a = M.chart(i / 8, 0, 1, depth).p;
    near(distance(a, M.chart(i / 8, 12, 1, depth).p), 0);
    for (let j = 0; j < 96; j++) {
      const q = M.chart(i / 8, j / 8, 1, depth);
      near(2 * distance(q.p, M.axis(q.p[0])), d, 0.00001);
      assert(q.r > M.chart(i / 8, j / 8, 0, depth).r);
    }
  }
  // The symbolic sugar lane ends inside the wall in peripheral
  // plasma, away from the central red cell stream.
  for (let i of [1, 3, 5]) {
    const p = M.returnPath(i, depth).at(-1);
    const r = distance(p, M.blood(p[0], false, depth));
    assert(r > 3.91 && r < 4.48);
  }
}
const terminal = M.route.at(-1);
const r = distance(terminal, M.blood(terminal[0], true));
assert(r > 3.91 && r < 4.48);
assert.deepEqual(M.route[2], M.gate);
assert.deepEqual(M.route[11], M.outlet);
for (const mode of ['tubule', 'epithelium']) {
  for (const low of [true, false]) {
    const cache = {};
    const layers = (extra = {}) =>
      M.layers(cache, { mode }, { phase: 0, trace: true, spill: true, ...extra }, low);
    const full = layers();
    for (const mesh of new Set(full.map((l) => l.mesh))) check(mesh);
    const find = (draws, k) => draws.filter((v) => v.mesh.values[0] === mat[k]);
    const red = find(full, 'blood');
    const next = layers({ phase: 0.14 });
    assert(red.length >= 3 && find(full, 'sugar').length >= 3);
    assert.notDeepEqual(find(next, 'blood')[0].pose.center, red[0].pose.center);
    assert.notDeepEqual(find(next, 'sugar')[0].pose.center, find(full, 'sugar')[0].pose.center);
    assert(!find(layers({ vessels: false }), 'blood').length);
    assert.equal(layers({ markers: false, vessels: false }).length, 1);
    for (const kind of ['sugar', 'trace', 'spill', 'sodium'])
      assert.equal(find(layers({ trace: false, spill: false, returned: false }), kind).length, 0);
    assert(find(full, mode === 'tubule' ? 'spill' : 'sodium').length);
    if (mode === 'tubule') assert(find(full, 'trace').length);
    assert.equal(full[0].mesh, next[0].mesh);
    for (const { pose } of full) {
      near(V.dot(V.cross(pose.right, pose.up), pose.front), 1);
      assert(pose.scale > 0);
    }
    assert.deepEqual(
      layers({ phase: 1 }).map((l) => l.pose.center),
      full.map((l) => l.pose.center),
    );
  }
}
// A scale bar uses CSS pixels per unit even when the drawing buffer
// has a different pixel density.
for (const mode of ['tubule', 'epithelium', 'sglt2', 'binding']) {
  const cam = R.camera(390, 552, { ...R.initial(mode), zoom: 1.7, x: 0.78, y: -1 });
  const [x, y] = cam.project(cam.aim);
  near(x, 195);
  near(y, 276);
  near(cam.project(V.add(cam.aim, cam.right))[0] - x, cam.scale, 0.0001);
  near(cam.project(V.add(cam.aim, cam.up))[1] - y, -cam.scale, 0.0001);
}
