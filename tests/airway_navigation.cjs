'use strict';
const assert = require('node:assert/strict');
for (const k of 'math atlas_data atlas_details skin_model atlas_renderer breath_data lung_model airway_data airway_routes airway_joint airway_travel airway_shell airway_probe airway_navigation airway_viewport expiration_data expiration_model expiration_input expiration_scene expiration_files'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const S = globalThis.HWMStudio,
  N = S.AirwayNavigation,
  I = S.ExpirationInput,
  T = S.AirwayTravel,
  F = S.ExpirationFiles,
  P = S.AirwayProbe;
const model = S.Lung.model(true),
  cal = model.setup('free'),
  graph = T.graph(S.AirwayRoutes.prepare(cal));
const rider = N.create(graph),
  n = rider.nav;
const close = (a, b, tol = 1e-6) => assert(Math.abs(a - b) < tol, a + ' vs ' + b);
const home = graph.choose();
assert(I.recognizes('기도 안쪽 80 mm'));
assert(I.recognizes('inside the airways'));
assert(!I.recognizes('기도 안쪽 보기 전에 10분 걷기'));
assert(!I.recognizes('Walk 20 minutes after bronchoscopy'));
assert.deepEqual(I.parse('기관지 안으로, 왼쪽 상엽 134.5mm 거리 지도'), {
  layer: 'inside',
  lobe: 3,
  distance: 134.5,
  mode: 2,
});
assert.deepEqual(I.parse('Bronchoscopy right middle lobe, 90 mm junction previous 3.1 L now 3450 mL'), {
  layer: 'inside',
  lobe: 1,
  distance: 90,
  mode: 1,
  previous: 3.1,
  current: 3.45,
});
assert.equal(I.parse('기관지 내부 좌중엽').error, 'target');
assert.equal(I.parse('Inside airways, -8 mm').error, 'distance');
for (const p of graph.paths) {
  const motion = N.profile(p);
  assert.equal(motion.distance(0), 0);
  close(motion.at(p.end), motion.duration);
  for (const a of p.stops) close(motion.distance(motion.at(a.distance)), a.distance);
  let previous;
  const tr = T.stretch(cal, 2100);
  for (let i = 0; i <= motion.duration * 24; i++) {
    const d = motion.distance(i / 24);
    const at = T.camera(p, d, tr);
    if (previous) {
      assert(d >= previous.d && d - previous.d < 0.8);
      const cosine = at.front.reduce((a, x, k) => a + x * previous.front[k], 0);
      assert(cosine > Math.cos(Math.PI / 96)); // less than 45 degrees per second at 24 frames/s
    }
    previous = at;
  }
  rider.open(p.tip);
  assert.equal(n.path, p);
  close(n.d, p.end);
  rider.step(-1, false);
  const stops = N.stops(p);
  close(n.d, stops.at(-2));
  rider.step(1, false);
  close(n.d, p.end);
  assert(stops.slice(1).every((d, i) => d > stops[i]));
  for (const [k, fork] of p.forks.entries()) {
    const a = graph.junction(p, stops[k + 1]);
    assert.equal(a.at, fork);
    for (const [j, b] of a.branches.entries()) {
      rider.open(p.tip);
      rider.seek(stops[k + 1]);
      rider.branch(j, false);
      assert.equal(n.path, b.route);
      close(n.d, N.stops(b.route)[k + 2]);
      assert(n.d > fork.distance);
    }
  }
}
rider.open(home.tip);
rider.lookBack();
rider.sweep();
assert.equal(n.goal, 0);
const before = n.d;
rider.tick(10);
assert(n.d < before && n.d > before - 2.5);
for (let i = 0; i < 1000 && n.goal != null; i++) rider.tick(0.1);
close(n.d, 0);
assert.equal(n.goal, null);
rider.reset();
rider.sweep();
assert.equal(n.goal, home.end);
rider.seek(170);
assert.equal(n.goal, null);
const other = graph.choose(0, 4);
assert(rider.head(other));
assert(n.d < graph.shared(other, home).distance);
const surface = S.AirwayShell.surface(model),
  inspect = P.examiner(surface);
const run = S.ExpirationModel.run(S.ExpirationData.profiles[3]),
  frame = S.ExpirationScene.frame(run, 0.3);
const tr = T.stretch(cal, frame.volume),
  cam = T.camera(n.path, n.d, tr);
rider.measure(true);
for (const dx of [-0.32, 0.32]) rider.pin(inspect.hit(cam, P.ray(cam, dx, -0.18)), tr);
assert(n.baseline > 1);
const observation = { reference: { cal, inspect, surface }, nav: n };
const file = F.csv(run, observation).trim().split('\n');
const stock = F.csv(run).trim().split('\n');
const keys = file[0].split(',');
assert.equal(file.length, 62);
assert.equal(new Set(keys).size, keys.length);
for (const [i, line] of file.entries()) {
  assert(line.startsWith(stock[i] + ','));
  const cells = line.split(',');
  assert.equal(cells.length, keys.length);
  if (!i) continue;
  const row = Object.fromEntries(keys.map((k, j) => [k, cells[j]]));
  assert.equal(row.geometry, 'atlas_simulation');
  assert.equal(row.mesh, 'base');
  assert.equal(row.deformation_mesh, 'base');
  assert.equal(+row.terminal_node, n.path.tip);
  assert.equal(row.lobe, 'LLL');
  close(+row.rest_route_mm, n.d);
  assert(+row.display_center_ray_mm > 0.4);
  close(
    Math.hypot(...['x', 'y', 'z'].map((v) => row['pin_A_' + v + '_mm'] - row['pin_B_' + v + '_mm'])),
    +row.display_AB_mm,
    3e-6,
  );
  close(+row.first_AB_mm, n.baseline);
  close(row.display_AB_mm - row.first_AB_mm, +row.change_AB_mm, 2e-6);
  if (i === 4) close(+row.change_AB_mm, 0);
}
assert.equal(F.file('csv', null, run, null, observation)[1], 'hwm-expiration-inside.csv');
// A refinement can replace the queried triangles while a measurement
// is held. It may not change the transform that set its baseline.
{
  const V = S.AirwayViewport;
  const low = observation.reference,
    model = S.Lung.model(false);
  const high = { cal: model.setup('free'), surface: S.AirwayShell.surface(model) };
  high.inspect = P.examiner(high.surface);
  assert.equal(V.register(null, low, false), low);
  assert.equal(V.register(low, high, false), high);
  const registered = V.register(low, high, true);
  assert.equal(registered.surface, high.surface);
  const held = V.register(registered, low, true);
  assert.equal(held.cal, low.cal);
  assert.equal(held.basis, low.surface);
  assert.equal(held.inspect, high.inspect);
  assert.equal(V.register(held, low, false), high);
  const o = F.optical(run, { reference: held, nav: n });
  const keys = o.header.split(','),
    values = o.row(0.3).split(',');
  const read = (k) => values[keys.indexOf(k)];
  assert.equal(read('mesh'), 'full');
  for (const key of ['deformation_mesh', 'pin_A_mesh', 'pin_B_mesh']) assert.equal(read(key), 'base');
  close(+read('change_AB_mm'), 0);
  close(+read('display_AB_mm'), n.baseline);
}
rider.measure(false);
assert.equal(n.pins.length, 0);
const empty = F.csv(run, observation).split('\n')[1].split(',');
for (const key of ['first_AB_mm', 'display_AB_mm', 'pin_A_z_mm', 'pin_B_mesh'])
  assert.equal(empty[keys.indexOf(key)], '');
console.log('navigation and 61 model rows verified');
