'use strict';
// Rebuild the local arteries and stops from exactly the paths passed to
// the renderer. No network, real-time transit feed or WebGL is required.
const assert = require('node:assert/strict');
for (const name of 'math walkway_motion home_gait han_data han_parks han_route han_geometry han_steps han_camera han_district han_city han_bridges han_transit han_green han_signs han_yanghwa han_ichon han_naru han_visitors han_walkers han_vehicles han_cruise han_motion'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio;
const { HanGeo: H, HanParks: P, HanCamera: C, HanMotion: motion, HanTransit: T, HanVehicles: V } = S;
const near = (x, y, e = 1e-5) => assert.ok(Math.abs(x - y) <= e, x + ' vs ' + y);
const flat = ([x, , z]) => [x, z];
const fixed = new Set();
const routes = {
  nodeul: { bus: 238.951, northbus: 381.102, skybus: 654.342, plantbus: 819.438 },
  seonyudo: { bus: 1200.179, parkbus: 910.688 },
};
for (const key of ['nodeul', 'seonyudo']) {
  const g = P.create(key),
    roads = [];
  S.HanBridges.draw(H.writer(), g, roads);
  const origin = g.names.find((p) => p.code === (g.nodeul ? 'yard' : 'park'));
  const buses = motion.fleet(g, roads).filter((q) => q.schedule);
  assert.equal(buses.length, 2);
  const visible = [];
  for (const [i, { speed, t, schedule, rows }] of buses.entries()) {
    const { points, width, core, stops } = roads[i];
    assert.ok(t.length > 1790 && t.length < 1950);
    assert.ok(points[0][2] > 380 && points.at(-1)[2] < -550);
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1],
        b = points[j];
      const d = P.gap(a, b);
      assert.ok(d > 0.05 && Math.abs(a[1] - b[1]) / d < 0.05);
    }
    // Check lane order and actual bumper separation, including the
    // transition back to the far entry at the end of a cycle.
    for (let time = 0; time < schedule.loop; time += 0.05) {
      const queue = rows.map(({ kind, index, rank }) => {
        const state = schedule.sample(time, index, rank);
        assert.ok(state.d >= 0 && state.d <= t.length);
        assert.ok(state.speed >= 0 && state.speed <= Math.abs(speed) + 1e-8);
        if (state.door > 0) {
          assert.equal(state.speed, 0);
          assert.equal(kind, 'bus');
          fixed.add(state.stop);
        }
        return { ...state, width: V.spec[kind].length };
      });
      for (let j = 0; j < queue.length; j++) {
        const a = queue[j],
          b = queue[(j + 1) % queue.length];
        const gap = (t.length + a.travel - b.travel) % t.length;
        assert.ok(gap - (a.width + b.width) * 0.5 > 2.95);
      }
    }
    const sign = Math.sign(speed);
    const boundary = (path, bias) => T.track(H.ribbon(path, 0, bias).map((pair) => pair[0]));
    const kerbs = T.split(core, stops, -35, 35).map((path) => boundary(path, sign * (width / 2 - 0.39)));
    const pavement = boundary(points, sign * (width / 2 + (g.nodeul ? 0.75 : 0.78)));
    const { half, width: w, length: l } = V.spec.bus;
    for (const { p, f, code, id } of stops) {
      const station = t.station(flat(p));
      const middle = station - 2.42 * sign;
      // Both doors face the kerb. For each stop, trace the two outer
      // body corners and sill for 64 metres on either side of the pole.
      for (let x = -64; x <= 64; x += 0.5) {
        const pose = motion.placement(t, station + sign * x, sign, half);
        const chassis = H.frame(pose.p[0], pose.p[2], pose.yaw);
        for (const end of [-l / 2, 0, l / 2]) {
          const q = flat(chassis.point(end, w * 0.5, 0));
          for (const edge of [pavement, ...kerbs]) {
            const [closest] = edge.at(edge.station(q));
            assert.ok(P.gap(q, flat(closest)) > 0.064);
          }
        }
      }
      const pose = motion.placement(t, middle, sign, half);
      near(Math.cos(pose.yaw - f.yaw), 1, 0.0001);
      for (const x of [4.172, -0.511]) {
        const point = H.transform(pose.p, pose.yaw)(x, 0, w / 2);
        const [u, z] = f.coord(flat(point));
        near(u, x - 2.42, 0.029);
        const offset = -z - (g.nodeul ? 1.6 : 1.5);
        assert.ok(offset > 0.34 && offset < 0.52);
      }
      if (!code) continue;
      const place = g.names.find((p) => p.code === code);
      assert.ok(P.gap(place.p, p) < 0.029);
      const length = S.HanRoute.join(g, [origin, place]).length;
      near(length, routes[key][code], 0.001);
      visible.push(code);
      const { eye, target, portrait } = T.lens(g, code);
      const camera = { ...C.initial(g), ...C.viewpoint(eye, target, portrait) };
      const a = C.optic(g, camera, {}, 390, 844),
        b = C.optic(g, camera, {}, 1200, 720);
      near(P.gap(a.eye, portrait.eye), 0, 0.001);
      near(P.gap(b.eye, eye), 0, 0.001);
      for (const view of [a, b]) {
        for (const z of [-0.9, 0.9]) {
          const panel = H.transform(pose.p, pose.yaw)(l * 0.5, 2.653, z);
          const [x, y] = view.project(panel);
          assert.ok(x > view.w * 0.07 && x < view.w * 0.87 && y > view.h * 0.13 && y < view.h * 0.79);
        }
      }
      for (const phase of ['approach', 'berth', 'leaving']) {
        const clock = schedule.preview(code, phase);
        const state = schedule.sample(clock);
        near(schedule.sample(clock + schedule.loop).d, state.d);
        if (phase === 'berth') {
          near(state.d, middle);
          assert.equal(state.stop, id);
          assert.equal(state.door, 1);
        } else {
          assert.equal(state.door, 0);
          assert.ok(state.speed > 0 && sign * (state.d - middle) * (phase === 'leaving' ? 1 : -1) > 4);
        }
        // Analytic velocity must agree with displacement on both sides.
        const dx = schedule.sample(clock + 0.001).travel - schedule.sample(clock - 0.001).travel;
        near(dx / 0.002, state.speed, 0.00001);
      }
    }
  }
  assert.deepEqual(visible.sort(), Object.keys(routes[key]).sort());
  assert.deepEqual(
    S.HanRoute.search(g, '버스 정류장')
      .map((p) => p.code)
      .sort(),
    visible,
  );
  // Wheels, panes and door leaves in both LODs must carry finite
  // drive parameters and valid indices in the main and shadow passes.
  for (const kind of ['bus', 'car', 'suv', 'parked']) {
    let triangles = Infinity;
    for (const far of [false, true]) {
      const { body, glass } = V.build(kind, g.nodeul, far);
      assert.ok(body.indices.length < triangles);
      triangles = body.indices.length;
      for (const mesh of [body, glass].filter(Boolean)) {
        assert.ok(mesh.vertices.every(Number.isFinite));
        assert.ok(mesh.indices.every((i) => i < mesh.vertices.length / 12));
      }
      const v = body.vertices;
      let lowest = Infinity,
        doors = 0;
      for (let i = 0; i < v.length; i += 12) {
        const m = v[i + 9];
        if (m === H.M.door) doors++;
        if (m === H.M.wheel) {
          const { half, r } = V.spec[kind] || V.spec.car;
          near(Math.abs(v[i + 10]), half);
          near(v[i + 11], r);
          lowest = Math.min(lowest, v[i + 1]);
        }
      }
      assert.equal(doors > 0, kind === 'bus');
      near(lowest, 0, 0.001);
    }
  }
}
assert.deepEqual(
  [...fixed].sort(),
  [5549259936, 5549718800, 3408347393, 11715052048, 357915387, 357915294, 9796331098, 9796362773].sort(),
);
