'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = { WorldView: {} };
for (const k of 'math body micro_mesh micro_spheres micro_render food_data foods dynamics tract_view liver_data liver liver_mesh liver_detail glycogen_mesh liver_lens liver_render liver_scope'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const S = HWMStudio,
  D = S.Dynamics,
  F = S.Foods,
  L = S.Liver,
  M = S.LiverMesh,
  Q = S.LiverScope,
  X = S.LiverDetail,
  R = S.LiverRender,
  V = S.Math.Vec3;
const p = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7, renal: D.kidney({}) };
const run = D.plan(
  p,
  [D.makeEvent('meal', 0, F.meal([F.entry('pie', 1, 'box')])), D.makeEvent('void', 80)],
  210,
);
const near = (a, b, tol = 1e-7) => assert(Math.abs(a - b) < tol, a + ' vs ' + b);
const distance = (p, q) => V.length(V.sub(p, q));
const domains = new Set(Object.keys(R.palette).map((k) => M.K[k]));
function basis(p) {
  const { right: r, up: u, front: f } = p;
  assert(p.center.every(Number.isFinite));
  for (const v of [r, u, f]) near(V.length(v), 1, 1e-6);
  near(distance(V.cross(r, u), f), 0, 1e-6);
}
function check({ positions: q, indices: f, values: a, normals: n }) {
  assert(q.length > 0 && q.length % 3 === 0 && n.length === q.length && a.length === n.length);
  assert(q.every(Number.isFinite) && a.every(Number.isFinite) && n.every(Number.isFinite));
  assert(f.length > 0 && f.length % 3 === 0 && f.every((i) => i < q.length / 3));
  for (let j = 0; j < q.length; j += 3) {
    assert(domains.has(a[j]) && a[j + 1] > 0);
  }
}
assert.equal(L.data.controls, 14);
assert.equal(L.data.cells, 509);
assert.equal(
  L.data.bins.reduce((acc, b) => acc + b.observed.cells, 0),
  509,
);
assert.equal(L.bin(1), 4);
for (const z of [0, 1, 2, 3, 4]) {
  assert.equal(L.bin(z * 0.2), z);
  assert.equal(L.bin((z + 0.99) / 5), z);
  const q = L.profile(z);
  assert(q.every((v, i) => Number.isFinite(v) && L.abundance(z, i).n >= 5));
  const example = L.estimate(q);
  const target = L.data.fit;
  near(
    example.raw,
    target.intercept +
      q.reduce((sum, x, i) => sum + (target.slope[i] * (x - target.center[i])) / target.scale[i], 0),
  );
  assert(example.raw > 0 && example.raw < 1);
  if (z) assert(example.raw > L.estimate(L.profile(z - 1)).raw);
}
assert.throws(() => L.bin(-1));
assert.throws(() => L.bin(NaN));
assert.throws(() => L.estimate([0]));
assert.throws(() => L.estimate(Array(8).fill(Infinity)));
near(L.estimate(Array(8).fill(null)).raw, L.data.fit.intercept);
near(L.estimate([1e5, ...Array(7).fill(0)]).value, 0);
assert.equal(L.csv().trim().split('\r\n').length, 41);
assert(
  L.data.scores.local.mae < L.data.scores.shared.mae && L.data.scores.local.mae < L.data.scores.shift.mae,
);
assert(
  L.data.context.central.local > L.data.scores.shared.mae &&
    L.data.context.portal.local > L.data.scores.shared.mae,
);
near(L.data.scores.local.mae, 0.113285026);
near(M.portals.reduce((a, p) => a + V.length(p), 0) / 6, L.anatomy.radius);
near(M.coordinate(0, 0), 0);
assert(M.inside(0, 0) && !M.inside(850, 220));
for (const p of M.portals) near(M.coordinate(...p), 1);
// Illustrative nanometre geometry. Count vertices independently from the concentration estimate.
const sugar = S.GlycogenMesh;
const subunits = sugar.rosette();
assert.equal(subunits.length, 39);
const diameter = Math.max(...subunits.flatMap((a) => subunits.map((b) => distance(a.p, b.p) + a.r + b.r)));
assert(diameter > 90 && diameter < 110);
for (const q of subunits) {
  assert(q.r > 9 && q.r < 12 && q.neighbors.length);
  for (const other of subunits) if (other !== q) assert(distance(q.p, other.p) >= 0.97 * (q.r + other.r));
}
const strands = sugar.chains();
assert.equal(strands.filter((b) => b.parent === -1).length, 4);
assert.equal(strands.length, 204);
assert.equal(
  strands.reduce((n, b) => n + b.path.length - 1, 0),
  2894,
);
for (const [i, b] of strands.entries()) {
  assert(b.parent < i);
  for (const j of b.sites) {
    assert(j > 0 && j < b.path.length - 1);
    assert.equal(strands.filter((child) => child.parent === i && child.path[0] === b.path[j]).length, 1);
  }
  if (b.parent === -1) {
    assert(!b.front && b.level === 0);
    continue;
  }
  const parent = strands[b.parent];
  assert.equal(parent.level + 1, b.level);
  assert(parent.sites.some((j) => parent.path[j] === b.path[0]));
  if (!b.front) assert(!parent.front);
}
const molecularCam = R.camera(980, 710, R.initial('glycogen'));
for (const section of [false, true]) {
  const labels = [];
  sugar.labels(
    molecularCam,
    { spread: true, section },
    (ko, en) => en,
    (p, w) => labels.push([p, w]),
  );
  assert.equal(labels.length, 1);
  assert(labels[0][1].startsWith('β'));
  const centre = V.scaleAndAdd(labels[0][0], molecularCam.front, -9);
  assert(subunits.some((q) => (!section || !q.near) && distance(centre, V.scale(q.p, 1.38)) < 5e-6));
}
// Sphere intersections and triangle surfaces share one depth buffer. Test
// front/back clipping and an intervening tissue fragment at an exact pixel.
const P = S.MicroSpheres;
const testCam = {
  ...R.camera(31, 31, R.initial('chain')),
  aim: [0, 0, 0],
  scale: 1,
  right: [1, 0, 0],
  up: [0, 1, 0],
  front: [0, 0, 1],
  z: 100,
};
const frame = {
  depth: new Float32Array(31 * 31),
  rgba: new Uint8ClampedArray(31 * 31 * 4),
  ids: new Uint16Array(31 * 31),
};
const mid = 15 * 31 + 15;
function sphere(z, kind, clipAt) {
  const beads = new Float32Array([0, 0, z, 5, kind, 1]);
  P.rasterize(beads, { ...S.MicroMesh.identity, clipAt }, testCam, frame, () => [95, 56, 92]);
}
sphere(2, 42);
near(frame.depth[mid], 7);
near(frame.depth[mid + 3], 6);
assert(frame.ids[mid + 5] && !frame.ids[mid + 6]);
sphere(-2, 41);
assert.equal(frame.ids[mid], 43);
frame.ids.fill(0);
sphere(2, 42, 2);
near(frame.depth[mid], -3);
near(frame.depth[mid + 3], -2);
frame.ids.fill(0);
sphere(2, 41, -4);
assert(!frame.ids.some(Boolean));

const E = S.LiverLens;
const baseView = R.initial('lens');
const wide = R.camera(930, 684, { ...baseView, mode: 'lobule' });
for (const [site, row] of M.surface().entries()) {
  const cam = R.camera(930, 684, { ...baseView, site });
  const [x, y] = cam.project(E.cell);
  const [xx, yy] = wide.project(row.point);
  near(x, xx, 0.0001);
  near(y, yy, 0.0001);
  if (site % 317 === 0) assert.equal(Q.nearest(cam, x, y), site);
}
assert(E.patch().length > 130);
for (const [i, row] of E.patch().entries()) {
  for (const other of E.patch().slice(i + 1))
    assert(distance(row.p, other.p) >= 55 * (row.size + other.size));
}
assert(sugar.chains().some(({ sites, path, front }) => !front && sites.some((k) => path[k] === E.fork())));
let horizontal = Infinity;
for (let n = 0; n <= 1730; n++) {
  const v = { ...baseView, zoom: 2 ** (n / 100) };
  const cam = R.camera(930, 684, v);
  const width = cam.w / cam.scale;
  assert(Number.isFinite(width) && width < horizontal);
  horizontal = width;
  const { width: px, unit } = Q.scale(cam);
  near(px, unit * cam.scale);
  near(cam.span * cam.scale, 684);
  if (n === 534) near(distance(cam.aim, E.cell), 0);
  if (n === 913) near(distance(cam.aim, [0, 0, 0]), 0);
  if (n === 1559) near(distance(cam.aim, E.front()), 0);
  if (n === 1730) near(distance(cam.aim, V.add(E.front(), E.fork())), 0);
}
const initial = {
  marker: -1,
  zone: 2,
  time: 0.043,
  section: true,
  markers: true,
  bile: true,
  vessels: true,
  focus: false,
};
for (const low of [true, false]) {
  const draws = new Set();
  const store = {};
  const build = (mode, override = {}) => R.layers(store, { mode }, { ...initial, ...override }, low);
  for (const mode of [...L.modes, 'chain']) {
    const v = R.initial(mode);
    for (const zoom of [0.55, 1, 2.9]) {
      const cam = R.camera(980, 710, { ...v, zoom });
      const t = cam.project(cam.aim),
        u = cam.project(V.scaleAndAdd(cam.aim, cam.right, 79));
      near(u[0] - t[0], 79 * cam.scale, 0.001);
      near(t[1], u[1], 0.001);
      const { unit, width } = Q.scale(cam);
      assert(unit > 0 && width > 0 && width <= 93.001);
      near(width, cam.scale * unit);
      if (mode === 'lobule') {
        const site = M.surface()[983];
        const pt = cam.project(site.point);
        assert.equal(Q.nearest(cam, ...pt), 983);
        const other = M.surface()[822];
        const r = Q.span([983, 822]);
        near(r.distance, distance(site.point, other.point));
        near(r.delta, other.s - site.s);
        assert.equal(Q.nearest(cam, -20000, -20000), null);
      } else if (mode === 'cell') assert.equal(Q.nearest(cam, 490, 355), null);
    }
    for (const q of [
      {},
      { marker: 5, focus: true, section: false },
      { bile: false, vessels: false, markers: false },
    ]) {
      for (const item of build(mode, q)) {
        const { mesh, pose } = item;
        basis(pose);
        if (draws.has(mesh)) continue;
        check(mesh);
        draws.add(mesh);
      }
    }
  }
  const spots = new Set();
  for (const z of [0, 3.3, 5.34, 7.17, 8.37, 9.13, 13.34, 14.48, 15.59, 17.3]) {
    const view = { ...baseView, zoom: 2 ** z, site: 100 + (low ? 51 : 0) };
    const draws = R.layers(store, view, { ...initial, glycoTone: 0.6 }, low);
    for (const d of draws) {
      if (d.pose.omit) {
        const [i, j] = d.pose.omit;
        assert(i >= 0 && i % 3 === 0 && j % 3 === 0 && i < j && j <= d.mesh.indices.length);
      }
      basis(d.pose);
      if (spots.has(d.mesh)) continue;
      spots.add(d.mesh);
      const { indices, spheres } = d.mesh;
      if (indices.length) check(d.mesh);
      else assert(spheres?.length > 0);
      if (!spheres) continue;
      assert.equal(spheres.length % P.stride, 0);
      assert(spheres.every(Number.isFinite));
      for (let k = 0; k < spheres.length; k += P.stride)
        assert(spheres[k + 3] > 0 && domains.has(spheres[k + 4]) && spheres[k + 5] > 0);
    }
    if (z === 15.59) {
      const total = [store.chain.front, store.chain.back].reduce(
        (n, m) => n + m.spheres.length / P.stride,
        0,
      );
      assert.equal(total, 2894);
      assert(draws.some((d) => d.mesh === store.chain.back && d.pose.center === E.front()));
      assert(!draws.some((d) => d.mesh === store.chain.front));
    }
  }
  const closed = build('glycogen', { section: false });
  const separated = build('glycogen', { section: false, spread: true });
  assert.equal(closed.length, 1 + subunits.length);
  for (const [i, q] of closed.slice(1).entries()) {
    const other = separated[i + 1];
    assert.strictEqual(q.mesh, other.mesh);
    near(distance(V.scale(q.pose.center, 1.38), other.pose.center), 0);
  }
  const l = store.lobule;
  assert.equal(l.plates.cells.length, 2029);
  assert.equal(l.routes.length, 48);
  assert.equal(l.trails.length, 48);
  for (const {
    point: [x, y],
    zone,
    s,
  } of l.plates.cells) {
    assert(M.inside(x, y, -2)); // slightly uneven margin at outermost plate
    near(s, M.coordinate(x, y));
    assert.equal(zone, L.bin(s));
  }
  const atlas = build('lobule', { marker: 0, focus: true });
  const colors = atlas.filter((x) => x.pose.tint);
  assert.equal(colors.length, 5);
  assert.equal(colors.filter((x) => x.pose.marked).length, 1);
  assert(colors[0].pose.tint > 6 && colors[4].pose.tint < 6);
  assert.equal(new Set(l.routes.map((r) => r.points.at(-1).join())).size, 12);
  for (const [i, r] of l.routes.entries()) {
    const d = l.trails[i],
      v = Math.floor(i / 8);
    near(distance(r.points[0], M.triad(v)[0]), 0);
    near(distance(d.points.at(-1), M.triad(v)[2]), 0);
    const [x, y, z] = r.points.at(-1),
      t = (4 * (z + 145)) / 177;
    near(Math.hypot(x - 5 * Math.sin(t - 0.5), y + 5 * Math.cos(t + 0.5)), 34);
    for (const line of [r, d]) {
      near(
        line.length,
        line.points.slice(1).reduce((a, p, j) => a + distance(line.points[j], p), 0),
      );
      for (let j = 0; j <= 12; j++) basis(line.sample((j * line.length) / 12));
      assert(line.points.every((p, j) => !j || distance(p, line.points[j - 1]) > 0.05));
    }
  }
  const { main, lines, trails } = store.sinusoid;
  assert.equal(lines.length, 5);
  assert(trails.every((r) => r.points[0][0] < r.points.at(-1)[0]));
  assert(main.points[0][0] > main.points.at(-1)[0]);
  const stream = (t) => X.stream(store.red, main, t, 0.31);
  const blood = stream(0);
  const dt = 0.0001;
  const next = stream(dt);
  for (const [i, x] of blood.entries()) {
    const p = x.pose;
    basis(p);
    const q = next[i].pose;
    assert(q.center[0] < p.center[0]);
    near(distance(p.center, q.center), dt * L.anatomy.speed, 0.004);
  }
  const noBile = build('cell', { bile: false });
  assert(!noBile.some((x) => x.mesh === store.cell.bile || x.mesh === store.green));
  assert(!build('cell', { section: false }).some((x) => x.mesh === store.cell.cytoplasm));
  assert(!build('sinusoid', { vessels: false }).some((x) => x.mesh === store.red));
  assert(!build('lobule', { markers: false }).some((x) => !x.fixed));
}
const saved = JSON.stringify(run);
const book = L.balance(run);
assert.equal(book.curve.length, 211);
near(book.peak.minute, 67);
assert.throws(() => book.read(-1));
assert.throws(() => book.read(3.2));
assert.throws(() => book.read(211));
let systemic = 0;
for (const row of book.curve) {
  near(row.consumed, row.stomach + row.bowel + row.absorbed);
  near(row.absorbed, row.systemic + row.other);
  near(row.rate + row.unassignedRate, row.uptake);
  near(row.glucose, run.data.glucose[row.minute]);
  systemic += row.interval;
  near(systemic, row.systemic);
}
assert(Math.abs(book.read(1).interval - book.read(1).rate) > 0.002);
near(book.read(80).systemic, 84.1869355149);
assert.equal(L.budgetCsv(run, book).trim().split('\r\n').length, 212);
assert.equal(saved, JSON.stringify(run));
console.log('Liver micrographs, geometry, transit, aggregates and meal ledger passed');
