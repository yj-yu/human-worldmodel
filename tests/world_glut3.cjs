'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const name of [
  'glucan_data',
  'glucan',
  'glut3_data',
  'glut3',
  'glut3_mesh',
  'glut3_camera',
  'glut3_cpu',
  'glut3_gpu',
  'glut3_marks',
  'glut3_scene',
  'glut3_files',
  'glut3_lab',
]) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { Glut3: G, Glut3Mesh: M, Glut3Camera: C, Glut3Cpu: R } = HWMStudio;
const near = (a, b, epsilon = 1e-7) => assert.ok(Math.abs(a - b) < epsilon, a + ' vs ' + b);
for (let i = 0; i < 4; i++) {
  const q = G.pose(i),
    t = G.pocket(i);
  assert.equal(q.protein.length, i ? 3593 : 3607);
  assert.equal(q.chain.length, i ? 468 : 470);
  assert.equal(q.waters.length, [4, 4, 1, 1][i]);
  assert.equal(q.chain.filter((r) => r.tm > 0).length, 261);
  assert.equal(t.sugar.length, i ? 23 : 12);
  assert.equal(t.links.length, i ? 24 : 12);
  assert.equal(t.contacts.length, [11, 15, 9, 10][i]);
  assert.equal(t.near.length, [23, 29, 24, 26][i]);
  assert.ok(t.contacts.every((x) => x.a.el === 'O' && ['N', 'O'].includes(x.b.el) && x.gap <= 3.5));
  for (const atom of q.all) {
    assert.equal(q.all[atom.id - 1], atom);
    assert.ok(atom.p.every(Number.isFinite));
    assert.ok(atom.raw.every(Number.isFinite));
    assert.ok(atom.B >= 0 && atom.occ > 0 && atom.occ <= 1);
  }
  for (const [a, b] of q.bonds.concat(t.links)) {
    const gap = G.distance(a.p, b.p);
    near(gap, G.distance(a.raw, b.raw));
    assert.ok(gap > 1 && gap < 2.1);
  }
  if (i) {
    assert.deepEqual(q.maltose[0].map(G.title), ['GLC1 · O4', 'GLC2 · C1']);
    assert.equal(t, G.pocket(i, 1));
  }
  const cmp = G.compare(i);
  assert.equal(cmp.lengths.length, 468);
  assert.equal(cmp.tm.length, 12);
  if (i >= 2) assert.equal(Math.max(...cmp.tm), cmp.tm[6]);
  near(cmp.tm[6], [0.36044664, 0, 1.5976447, 1.20913184][i]);
  near(cmp.total, [0.43441804, 0, 0.89254576, 0.82071318][i]);
  near(G.between(i), [8.66784102, 8.84644906, 12.63513166, 12.49422351][i]);
  near(G.between(i), G.distance(q.by[29].ca.raw, q.by[290].ca.raw));
}
assert.equal(G.compare(2, 3).total.toFixed(3), '0.460');
assert.deepEqual(G.spans[6], [270, 290]);
assert.throws(() => G.between(1, 1, 2));
assert.throws(() => G.pocket(0, 2));
assert.throws(() => G.pose(-1));
assert.throws(() => G.compare(2, 4));
assert.throws(() => G.contours(NaN));
for (let form = 0; form < 2; form++) {
  const t = G.pocket(0, form);
  assert.equal(t.sugar.length, 12);
  const code = form ? 'BGC' : 'GLC';
  assert.ok(t.sugar.every((x) => x.aa === code && x.occ === (form ? 0.31 : 0.69)));
  assert.equal(t.contacts.filter((x) => x.a.name === 'O1').length, form ? 5 : 2);
  assert.ok(t.links.every(([a, b]) => a.aa === b.aa && a.aa === code));
}
const alpha = G.pocket(0),
  beta = G.pocket(0, 1);
near(G.distance(alpha.rings[0].named.O1.p, beta.rings[0].named.O1.p), 1.798, 0.00051);
for (const [sigma, n] of [
  [0.5, 4405],
  [1, 3843],
  [2, 2734],
  [3, 1955],
  [4, 1083],
]) {
  const lines = G.contours(sigma);
  assert.equal(lines.length, n);
  for (const [a, b] of lines) assert.ok(G.distance(a, b) <= 0.46);
}
// Exercise real z-buffer hits. No DOM or GPU is required.
let frame,
  strokes = 0;
const stub = {
  getContext() {
    return {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
      putImageData: (d) => {
        frame = d.data;
      },
      beginPath() {},
      moveTo() {},
      lineTo() {
        strokes++;
      },
      stroke() {},
    };
  },
};
const r = R.renderer(stub);
const states = [
  C.view(),
  { ...C.view('whole', 2), membrane: false, space: true, cut: false },
  { ...C.view('pocket'), map: true, isolate: true },
  { ...C.view('pocket'), overlay: true, form: 1, water: true },
  C.view('pocket', 1),
  C.view('pair', 1),
  C.view('pair', 2),
  { ...C.view('pair', 3), a: 231, b: 299, tm: 12 },
];
for (const v of states) {
  const m = M.build(v),
    q = G.pose(v.i),
    c = C.camera(v, 372, 318);
  near(c.range / c.scale, 112);
  for (const n of [c.r, c.u, c.f]) near(G.norm(n), 1);
  near(G.dot(c.r, c.u), 0);
  near(G.dot(c.f, c.r), 0);
  const a = q.by[29].ca.p,
    b = q.by[290].ca.p;
  near(G.distance(c.project(a), c.project(b)) / c.scale, G.distance(a, b));
  assert.equal(m.indices.length % 3, 0);
  assert.ok(m.indices.every((x) => 8 * x < m.vertices.length));
  assert.ok(m.vertices.every(Number.isFinite) && m.spheres.every(Number.isFinite));
  r.draw(c, m);
  assert.equal(frame.length, c.w * c.h * 4);
  assert.equal(r.pick(-1, 0), 0);
  assert.equal(r.pick(c.w, 0), 0);
  const ids = new Set();
  for (let x = 0; x < c.w; x += 2) for (let y = 0; y < c.h; y += 2) ids.add(r.pick(x, y));
  assert.ok(ids.size > 14);
  for (const id of ids) assert.ok(id === 0 || q.all[id - 1]);
  if (v.mode === 'pocket' && v.map) {
    assert.ok(strokes > 2000);
    const a = alpha.rings[0].named.O1;
    assert.equal(r.pick(...c.project(a.p)), a.id);
    assert.ok(ids.has(alpha.contacts[0].b.id));
    assert.ok(!ids.has(beta.rings[0].named.O1.id));
  }
  C.drag(v, 900, 900);
  C.pan(v, 9, -8, c.scale);
  C.dolly(v, 1000);
  assert.equal(v.pitch, 1.56);
  assert.equal(v.zoom, 6);
  C.dolly(v, 0.0001);
  assert.equal(v.zoom, 0.45);
}
// The same residue pair and camera can be used on both sides.
for (const k of ['r', 'u', 'f', 'aim', 'scale'])
  assert.deepEqual(C.camera(C.view('pair', 1), 321, 364)[k], C.camera(C.view('pair', 2), 321, 364)[k]);
r.dispose();

const { Glut3Scene: Scene, Glut3Files: Files, Glut3Marks: Marks } = HWMStudio;
const custom = { ...C.view('pair', 3), a: 405, b: 120, tm: 12 };
Scene.fitPair(custom);
assert.deepEqual(Scene.lanes(custom), [1, 3]);
for (const i of [1, 3]) {
  const state = { ...custom, i };
  const c = C.camera(state, 166, 332);
  for (const point of Marks.selection(state)) {
    const [x, y] = c.project(point.p);
    assert.ok(x > 0 && x < c.w && y > 0 && y < c.h);
  }
  Scene.focus(state);
  const centered = C.camera(state, 166, 332);
  const [x, y] = centered.project(G.mean(Marks.selection(state).map((a) => a.p)));
  near(x, 83);
  near(y, 166);
}
const rows = async (file, n) => {
  const records = (await file[0].text())
    .trimEnd()
    .split('\r\n')
    .map((s) => s.split(','));
  const header = records.shift();
  assert.equal(records.length, n);
  assert.ok(records.every((q) => q.length === header.length));
  return records.map((row) => Object.fromEntries(row.map((x, i) => [header[i], x])));
};
async function checkTables() {
  const atoms = await rows(Files.atoms(C.view()), 3635);
  assert.equal(atoms.filter((a) => a.alternative_glucose === 'alpha').length, 12);
  assert.equal(atoms.filter((a) => a.alternative_glucose === 'beta').length, 12);
  const contacts = await rows(Files.contacts(C.view('pocket')), 25);
  for (const r of [...contacts, ...(await rows(Files.contacts(C.view('pocket', 3)), 10))]) {
    near(Math.hypot(r.x1_A - r.x2_A, r.y1_A - r.y2_A, r.z1_A - r.z2_A), Number(r.distance_A));
  }
  const ca = await rows(Files.differences(custom), 468);
  near(Math.sqrt(ca.reduce((sum, line) => sum + line.Ca_offset_A ** 2, 0) / 468), G.compare(3).total);
  const gaps = await rows(Files.pair(custom), 3);
  gaps.forEach((r, i) => near(+r.gap_A, G.between(i + 1, 405, 120)));
  assert.deepEqual(
    gaps.map((r) => r.chain1),
    ['A', 'A', 'B'],
  );
}
checkTables().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
