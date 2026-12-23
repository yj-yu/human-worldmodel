/* Continuous walking through the apartment. Run with node tools/atlas/check_home_routes.js.
 * The pads and simple shoe volumes below are graphical probes. No clinical data needed. */
'use strict';
const assert = require('node:assert/strict');
for (const key of [
  'food_data',
  'foods',
  'dynamics',
  'session',
  'home_map',
  'home_sun',
  'home_day',
  'walkway_motion',
  'home_footsteps',
  'home_gait',
  'home_sneaker',
  'home_mesh',
  'home_actor',
  'home_player',
  'home_sound',
  'home_tray',
])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');

const {
  HomeActor: A,
  HomePlayer: P,
  HomeMap: M,
  HomeGait: G,
  HomeDay: H,
  HomeSound: Audio,
  HomeTray: Tray,
} = globalThis.HWMStudio;
const stats = {
  routes: 0,
  frames: 0,
  pivotFrames: 0,
  fixed: 0,
  strikes: 0,
  drift: 0,
  distanceError: 0,
  legError: 0,
  maxDegPerSecond: 0,
  shoeGap: Infinity,
  samples: { wood: 0, rug: 0, tile: 0 },
  heightRate: 0,
};
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// A chain of spheres down the sole. Each station gives distance towards
// the toes, height relative to the ankle, radius and medial shift (m).
const stations = [
  [-0.051, -0.086, 0.049, 0],
  [-0.008, -0.077, 0.056, 0],
  [0.052, -0.077, 0.055, 0],
  [0.098, -0.077, 0.059, 0.002],
  [0.128, -0.077, 0.061, 0.004],
  [0.158, -0.08, 0.056, 0.007],
  [0.179, -0.08, 0.044, 0.01],
];
function shoe(f) {
  const [x, y, z] = f.ankle,
    c = Math.cos(f.toeOut),
    sn = Math.sin(f.toeOut);
  return stations.map(([u, h, r, q]) => {
    const [dy, dz] = f.boot.below(u, h);
    const shift = -f.side * q;
    return [x + shift * c + dz * sn, y + dy, z + dz * c - shift * sn, r];
  });
}
function checkFeet(s, prev, pose, fps) {
  const speed = fps * Math.abs(pose.gait.y - prev.gait.y);
  stats.heightRate = Math.max(stats.heightRate, speed);
  assert(speed < 1.05, 'pelvis jumped at a threshold');
  const { feet } = pose.gait;
  assert(
    feet.some((f) => !f.swing),
    'both feet in the air',
  );
  const soles = A.soles(pose);
  const cs = Math.cos(s.heading),
    sn = Math.sin(s.heading);
  const volumes = feet.map(shoe);
  for (const a of volumes[0])
    for (const b of volumes[1]) {
      const gap = distance(a, b) - a[3] - b[3];
      stats.shoeGap = Math.min(stats.shoeGap, gap);
      assert(gap >= 0, 'shoes overlap');
    }
  for (const [i, f] of feet.entries()) {
    for (const [x, , z, r] of volumes[i])
      assert(M.free([s.p[0] + cs * x - sn * z, s.p[1] + sn * x + cs * z], r), 'shoe intersects floor obstacle');
    for (let j = 0; j < 4; j++) {
      const k = 12 * i + j * 3;
      const surface = M.covering(soles[k], soles[k + 1]);
      stats.samples[surface?.material ?? 'wood']++;
      assert(soles[k + 2] >= (surface?.height ?? 0) - 1e-6, 'outsole below finished floor');
      assert(M.free([soles[k], soles[k + 1]], j === 3 ? 0.024 : 0.043), 'outsole contact outside room');
    }
    const error = Math.max(
      Math.abs(distance(f.knee, f.ankle) - G.shin),
      Math.abs(distance(f.knee, f.hip) - G.thigh),
    );
    stats.legError = Math.max(stats.legError, error);
    assert(error < 1e-9, 'leg length changed');
    const a = pose.contact[i],
      b = prev.contact[i];
    if (!a[2] && !b[2]) {
      const drift = M.dist(a, b);
      stats.fixed++;
      stats.drift = Math.max(stats.drift, drift);
      assert(drift < 1e-5, 'planted footprint slid');
    }
  }
}
function walk(from, to, fps, phase, approach) {
  const s = P.initial();
  if (from) {
    s.p = M.stations[from][0].slice();
    [s.yaw, s.pitch] = P.aim(s, from);
    s.heading = s.yaw;
  }
  s.phase = phase;
  let prev = A.floorPose(s),
    heading = s.heading;
  assert(P.go(s, to, null, approach));
  const path = [s.p, ...s.path];
  const length = s.path.reduce((total, p, i) => total + M.dist(p, path[i]), 0);
  const expected = s.guide.steps + 1;
  let count = 0,
    travel = 0,
    arrived;
  for (let i = 0; i < fps * 20 && s.target; i++) {
    const moved = P.step(s, 1 / fps);
    travel += moved.m;
    arrived = moved.arrived;
    const pose = A.floorPose(s);
    assert(M.free(s.p) && moved.m <= H.speed / fps + 1e-8, 'blocked or too fast');
    if (s.pivot) stats.pivotFrames++;
    const hit = Audio.footfall(s, moved.m);
    if (hit) {
      assert(!pose.gait.feet[hit.side > 0 ? 1 : 0].swing, 'footstep before landing');
      count++;
      stats.strikes++;
    }
    const ang = s.heading - heading;
    const rate = (Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) * fps * 180) / Math.PI;
    stats.maxDegPerSecond = Math.max(stats.maxDegPerSecond, rate);
    assert(rate < 156, 'heading jumped');
    checkFeet(s, prev, pose, fps);
    prev = pose;
    heading = s.heading;
    stats.frames++;
  }
  assert.equal(arrived, to);
  assert.equal(count, expected);
  assert(!s.pivot && !s.walking && !s.guide && !s.path.length);
  assert(M.dist(s.p, approach || M.stations[to][0]) <= 1e-7);
  stats.distanceError = Math.max(stats.distanceError, Math.abs(travel - length));
  assert(Math.abs(travel - length) <= 1e-6);
  stats.routes++;
}
const names = Object.keys(M.stations);
const routes = [
  ...names.flatMap((to) => [null, ...names].filter((from) => from !== to).map((from) => [from, to])),
  ['fridge', 'table', Tray.approach],
  ['hob', 'table', Tray.approach],
];
for (const fps of [25, 60, 120])
  for (const phase of [0, Math.PI])
    for (const [from, to, approach] of routes) {
      try {
        walk(from, to, fps, phase, approach);
      } catch (e) {
        console.error({ from, to, approach, fps, phase, stats });
        throw e;
      }
    }
console.log(JSON.stringify(stats, null, 2));
