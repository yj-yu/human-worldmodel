'use strict';
// Sections in trunk coordinates. The numerical tests run without a GPU.
const assert = require('node:assert/strict');
for (const mod of `math atlas_data atlas_details skin_model world_data atlas_renderer body pancreas
 food_data foods dynamics session meal_model pathway urinary_data urinary gastric pathway_mesh
 lv_data lv breath_data lung_model home_breath home_cycle home_inside home_map home_mesh
 home_section home_lumen home_slice home_lumen_view home_slice_render home_slice_view home_section_view`.split(
  /\s+/,
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
}
const {
  HomeSection: H,
  HomeSectionView: UI,
  HomeSlice: R,
  HomeSliceView: T,
  HomeSliceRender: D,
  Body: B,
} = globalThis.HWMStudio;
const A = B.anatomy();
function config(id = 960, mode = 1, axis = 1, extra = {}) {
  return {
    ...UI.neutral(),
    selected: id,
    mode,
    pump: 0.7,
    air: 0.72,
    volume: 240,
    slice: T.start(mode, id, axis),
    ...extra,
  };
}
const close = (a, b, tol = 1e-8) => assert(Math.abs(a - b) < tol, `${a} != ${b} ± ${tol}`);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const trunk = ([x, y, z]) => [x * 1000, (y - H.anchor) * 1000, z * 1000];
assert.throws(() => R.axes(-1), RangeError);
assert.throws(() => R.axes(2, NaN), RangeError);
assert.throws(() => R.axes(2, 61), RangeError);
for (let axis = 0; axis < 3; axis++)
  for (const tilt of [-60, -15, 0, 21, 60]) {
    const state = { slice: { axis, tilt, offset: 128 } };
    const f = R.pose(state);
    for (const v of [f.u, f.v, f.n]) close(dot(v, v), 1);
    close(dot(f.u, f.v), 0);
    close(dot(f.v, f.n), 0);
    close(dot(f.n, f.u), 0);
    const point = trunk(R.model(f, 13, -61));
    close(dot(point, f.n), 128);
    close(dot(point, f.u), 13);
    close(dot(point, f.v), -61);
    close(dot([-point[0], point[1], -point[2]], f.clip) / 1000, f.clip[3]);
    state.slice.reverse = true;
    const r = R.pose(state);
    assert.deepEqual(
      r.clip,
      f.clip.map((x) => -x),
    );
    assert.deepEqual(R.model(r, 13, -61), R.model(f, 13, -61));
  }
// Closed cube with 20 mm sides. Cut in each direction, including
// a plane through vertices and full source edges.
const cube = { vertices: [], indices: [] };
for (let k = 0; k < 8; k++) {
  cube.vertices.push(
    k & 1 ? 0.01 : -0.01,
    H.anchor + (k & 2 ? 0.01 : -0.01),
    k & 4 ? 0.01 : -0.01,
    0,
    0,
    0,
    0,
    0,
    0,
    0x888888,
    1,
    0,
  );
}
for (const [a, b, c, d] of [
  [0, 1, 3, 2],
  [4, 5, 7, 6],
  [0, 2, 6, 4],
  [1, 3, 7, 5],
  [0, 4, 5, 1],
  [2, 6, 7, 3],
]) {
  cube.indices.push(a, b, c, a, c, d);
}
for (const axis of [0, 1, 2]) {
  for (const tilt of [-30, 0, 30]) {
    const parts = new Map(),
      frame = R.pose({ slice: { axis, tilt, offset: 0 } });
    R.cross(cube, 1, 3, frame, parts);
    const p = R.fill(parts.get(1)),
      factor = 1 / Math.cos((tilt * Math.PI) / 180);
    close(p.area, 400 * factor);
    close(p.length, 40 * (1 + factor));
    assert.equal(p.issue, '');
    assert(R.contains(p, 0, 0));
  }
}
const through = {
  u: [0, 1, 0],
  v: [Math.SQRT1_2, 0, -Math.SQRT1_2],
  n: [Math.SQRT1_2, 0, Math.SQRT1_2],
  offset: 0,
};
const edges = new Map();
R.cross(cube, 1, 3, through, edges);
close(R.fill(edges.get(1)).area, 400 * Math.SQRT2);
function loop(points) {
  const q = points.map(([x, y]) => ({ x, y }));
  return q.map((v, i) => [v, q[(i + 1) % q.length]]);
}
const square = (size) =>
  loop([
    [-size, -size],
    [size, -size],
    [size, size],
    [-size, size],
  ]);
const hollow = R.fill({ id: 7, lines: [...square(10), ...square(5), ...square(1)] });
close(hollow.area, 304);
close(hollow.length, 128);
assert(R.contains(hollow, 0, 0));
assert(!R.contains(hollow, 2, 2));
assert(R.contains(hollow, 8, 8));
const chart = D.view(360, 260, hollow.range);
for (const [u, v, id] of [
  [0, 0, 7],
  [2, 2, null],
  [8, -7, 7],
  [16, 4, null],
]) {
  assert.equal(D.pick(chart, { shapes: [hollow] }, ...chart.point(u, v), 0), id);
}
const bow = R.fill({
  lines: loop([
    [0, 0],
    [8, 4],
    [0, 4],
    [8, 0],
  ]),
});
close(bow.area, 16);
assert.equal(bow.crossings, 1);
const open = R.fill({ lines: square(10).slice(1) });
assert.equal(open.issue, 'open');
assert.equal(open.area, null);
assert.equal(open.quads.length, 0);
close(open.length, 60);
const detached = square(2);
detached[0][0] = { ...detached[0][0] };
assert.equal(R.fill({ lines: detached }).area, null); // no distance weld
assert.equal(UI.request('몸속 심장 축상 단면 열어 줘').windowPart, 'FJ2428');
assert.equal(UI.request('slice pancreas coronal').sliceAxis, 2);
assert.equal(UI.request('몸속 FJ3149 시상단면').mode, 4);
assert.equal(UI.request('밥 먹고 몸속 심장 가로 단면'), null);
assert.equal(UI.request('몸속 심장 정면 단면 먹기'), null);
for (const [organ, group] of [
  ['간', 3],
  ['콩팥', 5],
  ['폐', 8],
]) {
  for (const plane of ['가로', '정면', '옆면']) {
    const req = UI.request('몸속 ' + organ + ' ' + plane + ' 단면');
    assert.equal(req.sliceGroup, group);
    const s = config(0, req.mode, req.sliceAxis, { slice: T.start(req.mode, 0, req.sliceAxis, group) });
    assert(
      R.intersect(s).shapes.some((p) => p.index === group && p.area > 0),
      organ + plane,
    );
  }
}

// The stream sent to WebGL uses float32. Measure those triangles
// directly, including their residual distance to the selected plane.
// This particular oblique slice hits an edge shared by four triangles.
const folded = config(960, 2, 0);
folded.slice.tilt = -29;
T.center(folded);
const ambiguous = R.intersect(folded).parts.get(960);
assert.equal(ambiguous.issue, 'branch');
assert.equal(ambiguous.area, null);
const calculator = R.create();
for (const [key, mode, axis, tilt] of [
  ['FJ2428', 1, 1, 0],
  ['FJ2428', 2, 0, -18],
  ['lung-left-upper', 1, 2, 34],
  ['FJ2564', 3, 1, 7],
  ['FJ3149', 4, 2, -18],
  ['FJ3145', 0, 0, 11],
  ['FJ2629', 3, 1, -12],
]) {
  const part = A.ranges.get(key),
    id = part.id,
    s = config(id, mode, axis);
  s.slice.tilt = tilt;
  T.center(s);
  const a = calculator.cut(s),
    direct = R.intersect(s);
  assert.equal(a, calculator.cut({ ...s, azimuth: 1, tilt: -0.4, zoom: 2.3 }));
  assert.equal(a.shapes.at(-1).id, id);
  assert.deepEqual(
    a.shapes.map((p) => [p.id, p.length, p.area, p.issue]),
    direct.shapes.map((p) => [p.id, p.length, p.area, p.issue]),
  );
  const p = a.parts.get(id);
  assert(p.area > 0, key + ' at ' + s.slice.offset);
  const { cap, frame } = a;
  assert.equal(cap.length % 36, 0);
  let total = 0;
  for (let i = 0; i < cap.length; i += 36) {
    if (cap[i + 10] % 4096 !== id || cap[i + 5]) continue;
    const [[x, y], [u, v], [j, k]] = [i, i + 12, i + 24].map((at) => {
      const point = trunk(cap.subarray(at, at + 3));
      close(dot(point, frame.n), frame.offset, 0.00008);
      return [dot(point, frame.u), dot(point, frame.v)];
    });
    total += Math.abs((u - x) * (k - y) - (v - y) * (j - x)) * 0.5;
  }
  close(total, p.area, 0.005 + 0.00002 * p.area);
  const rows = D.csv(s, a, 79)
    .trim()
    .split('\r\n')
    .map((r) => r.split(','));
  const names = rows.shift();
  for (const row of rows) assert.equal(row.length, names.length);
  const selected = rows.filter(
    (row) => row[names.indexOf('selected')] === '1' && row[names.indexOf('region')] !== 'urine',
  );
  assert.equal(selected.length, p.lines.length);
  let length = 0;
  for (const row of selected) {
    const number = (k) => +row[names.indexOf(k)];
    assert.equal(row[names.indexOf('surface')], key);
    assert.equal(number('model_minute'), 79);
    close(number('even_odd_area_mm2'), p.area);
    const xyz = (i) => [
      number('x' + i + '_mm'),
      number('y' + i + '_mm') - number('hip_y_mm'),
      number('z' + i + '_mm'),
    ];
    const m = xyz(0),
      n = xyz(1);
    close(dot(m, frame.n), frame.offset);
    close(dot(n, frame.n), frame.offset);
    length += Math.hypot(...m.map((v, j) => v - n[j]));
  }
  close(length, p.length, 0.000005);
  s.slice.reverse = true;
  close(calculator.cut(s).parts.get(id).area, p.area);
  s.solo = true;
  const solo = calculator.cut(s);
  assert.equal(solo.parts.size, 1);
  close(solo.parts.get(id).area, p.area);
}
for (const [id, mode, key, lo, hi] of [
  [960, 1, 'pump', 0, 1],
  [2238, 1, 'air', 0, 1],
  [1952, 4, 'volume', 40, 550],
]) {
  const state = config(id, mode, 1, { solo: true });
  const at = (n) => calculator.cut({ ...state, [key]: n }).parts.get(id);
  const a = at(lo),
    b = at(hi);
  assert(Math.abs(a.area - b.area) > 20);
  close(at(lo).area, a.area);
  if (id === 1952) {
    const span = R.support(state, R.pose(state), id);
    for (const part of [a, b])
      for (let k = 0; k < 2; k++) {
        assert(part.range[k][0] >= span[k][0] && part.range[k][1] <= span[k][1]);
      }
    close(at(0).area, a.area);
    close(at(800).area, b.area);
  }
}
calculator.clear();
const outside = config(1003, 4, 1, { solo: true });
outside.slice.offset = -106;
assert.equal(calculator.cut(outside).cap.length, 0);

// The outer area includes the fluid. Test both triangle sets independently.
const { HomeLumen: L, Urinary: U, PathwayMesh: P, HomeLumenView: LV } = globalThis.HWMStudio;
assert.equal(L.id(), 1952);
const box = Array.from({ length: 8 }, (_, k) => [
  k & 1 ? 10 : -10,
  k & 2 ? 10 : -10,
  k & 4 ? 10 : -10,
]).flat();
const faces = [
  [0, 2, 3, 1],
  [4, 5, 7, 6],
  [0, 4, 6, 2],
  [1, 3, 7, 5],
  [0, 1, 5, 4],
  [2, 6, 7, 3],
].flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
for (const axis of [0, 1, 2]) {
  const curve = L.profile(box, faces, R.axes(axis, 0), 0);
  close(curve.total, 8);
  for (let z = -12; z <= 12; z++) {
    const p = L.point(curve, z);
    close(p.below, Math.max(0, Math.min(8, 0.4 * (z + 10))));
    if (Math.abs(z) < 10) close(p.area, 400);
  }
  for (const tilt of [-45, -30, 30, 45]) {
    const a = L.profile(box, faces, R.axes(axis, tilt), 0);
    close(a.total, 8);
    close(L.point(a, 0).area, 400 / Math.cos((tilt * Math.PI) / 180));
    close(L.point(a, 0).below, 4);
  }
}
const row = P.build().bladder;
const dxyz = (i) => row.center.map((v, j) => row.xyz[3 * i + j] - v);
for (let i = 0; i < row.faces.length; i += 3) {
  const [a, b, c] = [0, 1, 2].map((j) => dxyz(row.faces[i + j]));
  const signed =
    a[0] * (b[1] * c[2] - b[2] * c[1]) +
    a[1] * (b[2] * c[0] - b[0] * c[2]) +
    a[2] * (b[0] * c[1] - b[1] * c[0]);
  assert(signed > 0, 'A contracted face must stay within its radial wedge');
}
for (const volume of [40, 100, 240.2, 550]) {
  const mass = volume * 0.0731;
  for (const [axis, tilt] of [
    [1, 0],
    [0, 43],
    [2, -29],
  ]) {
    const s = config(1952, 4, axis, { volume, solo: true });
    s.slice.tilt = tilt;
    T.center(s);
    const f = R.pose(s),
      curves = L.curves(volume, f);
    close(curves.outer.total, volume + U.wall);
    close(curves.fluid.total, volume);
    const original = L.measure(volume, mass, f);
    for (let z = curves.outer.first - 1; z <= curves.outer.last + 1; z++) {
      let q = L.measure(volume, mass, { ...f, offset: z });
      const flip = L.measure(volume, mass, { ...f, offset: z, reverse: true });
      close(q.left + q.removed, volume);
      close(q.left, flip.removed);
      close(q.leftMass + q.removedMass, mass);
      close(q.leftMass, flip.removedMass);
      close(q.concentration, 7.31);
      assert(q.left >= 0 && q.removed >= 0);
      close(q.fluid + q.wall, L.point(curves.outer, z).area);
      assert(q.left + 1e-10 >= L.point(curves.fluid, z - 1).below);
      if (z % 9 !== 0 && z !== f.offset) continue;
      s.slice.offset = z;
      const slice = R.intersect(s);
      const fluid = slice.faces.find((p) => p.fluid);
      close(fluid?.area ?? 0, q.fluid, 0.0001);
      close(slice.parts.get(1952)?.area ?? 0, q.fluid + q.wall, 0.06);
      if (fluid) {
        assert.equal(fluid.id, 1952);
        assert.equal(slice.parts.size, 1);
        const { cap } = R.vertices(slice);
        let area = 0;
        for (let i = 0; i < cap.length; i += 36)
          if (cap[i + 5]) {
            const [[x, y], [u, v], [a, b]] = [i, i + 12, i + 24].map((at) => {
              const p = trunk(cap.subarray(at, at + 3));
              return [dot(p, f.u), dot(p, f.v)];
            });
            area += Math.abs((u - x) * (b - y) - (v - y) * (a - x)) * 0.5;
          }
        close(area, fluid.area, 0.02);
      }
    }
    const rows = LV.csv(f, original, 7)
      .trim()
      .split('\r\n')
      .map((row) => row.split(','));
    const titles = rows.shift();
    assert.equal(rows.length, curves.outer.last - curves.outer.first + 1);
    for (const row of rows) {
      const field = (name) => +row[titles.indexOf(name)];
      assert.equal(row.length, titles.length);
      close(field('shown_ml') + field('hidden_ml'), volume, 2e-8);
      close(field('shown_mg') + field('hidden_mg'), mass, 2e-8);
    }
  }
}
for (const v of [0, 39.999, 550.01, 1000]) {
  const s = config(1952, 4, 1, { volume: v });
  assert.equal(L.measure(v, 1, R.pose(s)), null);
  assert(!R.intersect(s).faces.some((p) => p.fluid));
}
const unknown = L.measure(100, null, R.pose(config(1952, 4, 1)));
assert.equal(unknown.leftMass, null);
assert.equal(unknown.removedMass, null);
assert.equal(unknown.concentration, null);
