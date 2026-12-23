/* Geometric regression for the apartment's travelling anatomy camera.
 * No framebuffer, physiology labels or individual marker records are used.
 * Run with Node from any directory. Pass --quick for the spawn routes. */
'use strict';
const assert = require('node:assert/strict');
for (const k of [
  'food_data',
  'foods',
  'dynamics',
  'session',
  'home_map',
  'home_day',
  'walkway_motion',
  'home_mesh',
  'home_limbs',
  'home_footsteps',
  'home_gait',
  'home_sneaker',
  'home_player',
  'home_stride',
  'math',
  'home_actor',
  'home_follow',
  'home_room',
  'home_route_camera',
  'home_render',
  'home_section',
])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const {
  HomeMap: M,
  HomeFootsteps: F,
  HomePlayer: P,
  HomeStride: Q,
  HomeGait: G,
  HomeDay: H,
  HomeMesh: B,
  HomeFollow: L,
  HomeRoom: R,
  HomeRender: W,
} = globalThis.HWMStudio;
const quick = process.argv.includes('--quick');
const cameras = L.create(R.build());
const homes = [M.spawn, ...(quick ? [] : Object.values(M.stations).map((v) => v[0]))];
const stats = { routes: 0, frames: 0, doubleSupport: 0, airborne: 0, closures: 0, peakKnee: 0, peakGap: 0 };
const lenses = [
  // Conservative space for controls on the desktop and portrait phone.
  [1440, 900, 78, 270, 112, 270],
  [320, 568, 299, 0, 96, 0],
  [390, 844, 358, 0, 112, 0],
  [568, 320, 48, 240, 59, 0],
];
const modes = [7, 5];
const reports = modes.map(() => ({ projections: 0, peakRotation: 0, peakShift: 0, peakZoom: 0, clipped: 0 }));
const gap = (a, b) => Math.hypot(...B.sub(a, b));
function controls(s, sample, mode, prior) {
  const section = { mode, extended: true, side: 0, zoom: 1, tilt: 0, azimuth: 0, rig: { links: [] } };
  const report = reports[modes.indexOf(mode)];
  for (const [i, [width, height, top, right, bottom, left]] of lenses.entries()) {
    section.frame = { top, right, bottom, left };
    const view = W.camera(width, height, { ...s, section }, cameras);
    const direction = B.unit(B.sub(view.eye, view.pivot));
    assert(view.eye.every(Number.isFinite) && view.distance > 0);
    const before = prior[i];
    if (before) {
      const angle = (2 * Math.asin(Math.min(1, 0.5 * gap(direction, before.direction))) * 180) / Math.PI;
      report.peakRotation = Math.max(report.peakRotation, angle);
      report.peakShift = Math.max(report.peakShift, gap(view.eye, before.eye));
      report.peakZoom = Math.max(report.peakZoom, Math.abs(view.fov - before.fov));
    }
    prior[i] = { direction, eye: view.eye, fov: view.fov };
    const points = mode === 5 ? sample.concat([[0, 1.843, -0.121]]) : sample;
    const cos = Math.cos(s.heading),
      sin = Math.sin(s.heading);
    for (const [x, y, z] of points) {
      const p = view.project([s.p[0] + cos * x - sin * z, y, s.p[1] + sin * x + cos * z]);
      report.projections++;
      if (!p || p[0] < left || p[0] > width - right || p[1] < top || p[1] > height - bottom) report.clipped++;
    }
  }
}
function checkpoints({ hip, knee, ankle, boot, toeOut }) {
  const points = [hip, knee, ankle];
  for (const u of [-0.053, 0.15, 0.19]) {
    const [dy, dz] = boot.below(u);
    points.push([ankle[0] + dz * Math.sin(toeOut), ankle[1] + dy, ankle[2] + dz * Math.cos(toeOut)]);
  }
  return points;
}
function check(origin, option) {
  const paused = { ...origin, guide: option.guide, target: option.id },
    original = JSON.stringify(paused);
  assert.deepEqual(Q.choices(paused), [option]);
  const c = Q.clip(option);
  const first = c.study(0),
    last = c.study(1);
  assert(M.dist(origin.p, first.p) < 1e-7);
  assert(M.dist(M.stations[option.id][0], last.p) < 1e-7);
  assert(c.seconds >= c.guide.span / H.speed);
  assert(c.contacts.every((d) => d.startsWith('M')));
  assert(c.curves.every((d) => d.startsWith('M') && !d.includes('NaN')));
  const samples = [];
  const current = { ...c.guide };
  let was;
  for (let step = 0; step <= 120; step++) {
    const f = step / 120;
    const s = { ...paused, ...c.study(f), follow: true },
      feet = s.strideStudy.feet;
    if (step) current.d = Math.min(current.span, current.d + F.advance(current, (c.seconds * H.speed) / 120));
    assert(Math.abs(current.d - s.guide.d) < 1e-6);
    assert(Math.abs(current.strength - s.guide.strength) < 1e-6);
    assert(M.free(s.p));
    const airborne = feet.filter((x) => x.swing).length;
    if (airborne === 0) stats.doubleSupport++;
    if (airborne === 2) stats.airborne++;
    const rendered = G.frame(s.phase, s);
    for (const [i, foot] of feet.entries()) {
      const leg = rendered.feet[i];
      assert(Math.abs(gap(leg.hip, leg.knee) - G.thigh) < 1e-6);
      assert(Math.abs(gap(leg.knee, leg.ankle) - G.shin) < 1e-6);
      assert(foot.degrees >= 0 && foot.degrees < 78);
      if (!foot.swing) {
        assert(foot.gap < 1e-6);
        if (was && !was[i].swing) {
          assert(M.dist(was[i].pad, foot.pad) < 1e-6);
          stats.closures++;
        }
      }
      stats.peakGap = Math.max(stats.peakGap, foot.gap);
      stats.peakKnee = Math.max(stats.peakKnee, foot.degrees);
    }
    was = feet;
    stats.frames++;
    samples.push([s, rendered.feet.flatMap(checkpoints)]);
  }
  for (const mode of modes) {
    const prior = [];
    for (const [s, points] of samples) controls(s, points, mode, prior);
  }
  assert.deepEqual(c.study(0.5).strideStudy, samples[60][0].strideStudy);
  assert.equal(JSON.stringify(paused), original);
  stats.routes++;
}
for (const p of homes) {
  const player = { ...P.initial(), p };
  for (const q of Q.choices(player)) check(player, q);
}
console.log(JSON.stringify({ stats, legs: reports[0], whole: reports[1] }, null, 2));
const count = Object.keys(M.stations).length;
assert.equal(stats.routes, quick ? count : count * count);
assert.equal(stats.airborne, 0);
assert(stats.doubleSupport && stats.closures && stats.peakGap > 0.05);
for (const record of reports) {
  assert.equal(record.clipped, 0);
  assert(record.peakRotation < 10);
  assert(record.peakShift < 0.35);
  assert(record.peakZoom < 0.15);
}
