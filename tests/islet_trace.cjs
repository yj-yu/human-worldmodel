'use strict';
const assert = require('node:assert/strict');
for (const n of [
  'islet_data',
  'islet',
  'islet_sections',
  'islet_sections_render',
  'islet_trace',
  'islet_trace_render',
  'challenge_prompt',
])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + n + '.js');
const {
  ChallengePrompt: C,
  IsletTrace: T,
  Islet: I,
  IsletTraceRender: R,
  IsletSections: Q,
} = globalThis.HWMStudio;
const close = (a, b, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' vs ' + b);
const equal = (a, b, tol) => a.forEach((x, k) => close(x, b[k], tol));
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((v, q, i) => v + q * b[i], 0);
const wanted = { scope: true, sections: { trace: { path: 232, percent: 25 } } };
for (const input of ['이자섬 경로', '췌장 이자섬 경로 단면 232번 25%', 'Islet trace #232 25%'])
  assert.deepEqual(C.request(input), wanted);
for (const q of ['0', '145', '286', '232 120%', '1 then eat', '3 75g', '10.5', '14 70% 3'])
  assert(C.request('islet trace ' + q).sections.invalid);
assert.equal(T.paths().length, 285);
assert.equal(T.paths().filter((p) => p.length > 0).length, 284);
for (const k of [-1, 0, 1.5, 145, 286, Infinity]) assert.throws(() => T.path(k), RangeError);
const line = T.path(232),
  base = T.sampler();
const q = Q.read([183, 174, 23]);
const d = T.distance(line, q.trace);
equal(T.frame(line, d).center, q.trace.point);
close(line.length, 96.66198842);
close(line.chord, 80.273864987);
assert.throws(() => T.distance(T.path(1), q.trace), RangeError);
assert.throws(() => T.frame(line, NaN), RangeError);
assert.throws(() => T.frame(line, 1, Infinity), RangeError);
const rev = T.build(0, [
  [1, 0, 0, 3],
  [1, 0, 0, 2],
  [1, 1, 0, 1],
  [1, 0, 0, 4],
]);
assert.equal(rev.parts.length, 2);
assert.equal(T.frame(rev, 1).segment, 3);
assert.equal(T.frame(rev, 0).diameter, 2);
equal(T.frame(rev, 0).u, T.frame(rev, 1).u);
let count = 0;
for (const row of T.paths()) {
  if (!row.length) continue;
  assert(row.length >= row.chord - 1e-9);
  equal(T.frame(row, -1).center, row.points[0]);
  equal(T.frame(row, 1e6).center, row.points.at(-1));
  for (const part of row.parts) {
    count++;
    const f = T.frame(row, part.start + part.size / 2);
    assert.equal(f.segment, part.segment);
    close(f.frac, 0.5);
    for (const dir of [f.t, f.u, f.v]) close(Math.hypot(...dir), 1);
    close(dot(f.t, f.u), 0);
    close(dot(f.t, f.v), 0);
    close(dot(f.u, f.v), 0);
    const point = T.point(f, 2, -3);
    close(dot(f.t, sub(point, f.center)), 0);
    close(Math.hypot(...sub(point, f.center)), Math.sqrt(13));
    const spin = T.frame(row, f.d, 90);
    equal(spin.u, f.v);
    equal(
      spin.v,
      f.u.map((v) => -v),
    );
    equal(T.point(spin, -3, -2), point);
    equal(T.frame(row, f.d, 360).u, f.u);
    close(f.diameter, (part.a[3] + part.b[3]) / 2);
    const continuous = T.frame(row, f.d, 90, true);
    equal(continuous.t, f.t);
    equal(continuous.u, spin.u);
    equal(continuous.v, spin.v);
    // Compare the propagated axes just before a corner and on the
    // following segment. Tilting never moves the measured centre.
    if (part.start > 0) {
      const first = T.frame(row, part.start - 1e-10, 29, true);
      const second = T.frame(row, part.start, 29, true);
      for (const key of ['t', 'u', 'v', 'center']) equal(first[key], second[key], 1e-6);
      const previous = row.parts[row.parts.indexOf(part) - 1];
      close(dot(previous.t, second.t), dot(part.t, second.t));
      close(dot(second.u, second.t), 0);
      close(dot(second.v, second.t), 0);
    }
    const at = part.start + part.size * 0.715;
    const soft = T.frame(row, at, 113, true),
      hard = T.frame(row, at, 113);
    equal(soft.center, hard.center);
    close(soft.diameter, hard.diameter);
  }
}
assert.equal(count, 3450);
// Between voxel centres signal is trilinear, with the categorical mask
// from the containing bin. Include the two changes in bin width.
for (const ids of [
  [0, 0, 0],
  [55, 55, 20],
  [56, 56, 22],
  [327, 327, 35],
  [328, 328, 34],
  [390, 390, 66],
  [177, 179, 26],
]) {
  const a = Q.position(ids),
    b = Q.position(ids.map((i) => i + 1));
  equal(base.at(a), Q.grid.sample(ids));
  const site = a.map((x, i) => 0.5 * (x + b[i]));
  const levels = [0, 0, 0];
  for (let k = 0; k < 8; k++) {
    const sample = Q.grid.sample(ids.map((x, i) => x + ((k >> i) & 1)));
    for (let i = 0; i < 3; i++) levels[i] += sample[i] / 8;
  }
  equal(base.at(site), [...levels, Q.grid.sample(Q.locate(site))[3]]);
}
for (let k = 0; k < 3; k++) {
  for (const val of [-1e-9, I.span[k], NaN, Infinity]) {
    const a = q.site.slice();
    a[k] = val;
    assert.equal(base.at(a), null);
  }
}
equal(base.at([0, 0, 0]), Q.grid.sample([0, 0, 0]));
const section = T.frame(line, 12.3, 52);
const field = R.field(21, 17);
field.transverse(section, 72, base);
function verify(x, y, expected) {
  const n = 4 * (field.w * y + x);
  if (expected) equal(field.data.slice(n, n + 4), expected, 0.00002);
  else assert.equal(field.data[n], -1);
}
for (let y = 0; y < field.h; y++)
  for (let x = 0; x < field.w; x++)
    verify(x, y, base.at(T.point(section, ((x - 10) * 72) / 21, ((y - 8) * 72) / 17)));
field.longitudinal(line, 52, 16, base);
for (let x = 0; x < field.w; x++) {
  const frame = T.frame(line, ((x + 0.5) * line.length) / field.w, 52);
  for (let y = 0; y < field.h; y++) verify(x, y, base.at(T.point(frame, ((y - 8) * 16) / 17)));
}
// CSV includes both ends at regular spacing. Missing data differs from
// a measured zero, even when the centreline itself leaves the image.
for (const id of [114, 232, 230, 257]) {
  const line = T.path(id);
  const csv = T.csv(line, base, T.frame(line, line.length), 0, 0)
    .trim()
    .split('\r\n')
    .map((s) => s.split(','));
  const [head, cursor, ...rows] = csv;
  assert(csv.every((row) => row.length === head.length));
  const read = (row, key) => row[head.indexOf(key)];
  assert.equal(read(cursor, 'row'), 'cursor');
  assert.equal(read(cursor, 'in_field'), id === 257 ? '0' : '1');
  assert.equal(read(cursor, 'interpolated_actin_display') === '', id === 257);
  close(+read(rows[0], 'arc_um'), 0);
  close(+read(rows.at(-1), 'arc_um'), line.length);
  assert(rows.length === Math.ceil(2 * line.length) + 1);
  for (const size of [284, 700])
    for (const span of [24, 48, 96]) {
      const g = R.layout(size, span, line.length),
        box = g.strip;
      close(box.w / line.length, box.h / g.extent);
      close(g.pick('strip', box.x + box.w * 0.6, box.y + box.h * 0.5).d, line.length * 0.6);
      const center = g.cross.w * 0.5;
      assert.equal(g.which(center, center), 'cross');
      close(g.pick('cross', center, center).x, 0);
      close(g.pick('cross', center, center).y, 0);
      const camera = R.camera(line);
      for (const p of line.points) assert(Math.hypot(...sub(camera.focus, p)) * camera.zoom < 120);
    }
}
