'use strict';
// Emit the trunk frame used by the internal anatomy layer at uniform
// fractions of film time. Use actual section matrices, independent of
// the lookup in HomeBed and the room camera. No UCI files are needed.
const assert = require('node:assert/strict');
for (const name of `math food_data time_use_data foods dynamics session walkway_motion chair_motion bed_motion home_map home_day home_mesh home_room
  home_cup home_kitchen home_footsteps home_gait home_chair home_bed
  home_quilt home_sneaker home_avatar home_reach home_actor home_player`.split(/\s+/)) {
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { HomeMesh: M, HomeBed: B, HomeActor: A, HomePlayer: P, BedMotion } = globalThis.HWMStudio;
const facing = 0.1,
  times = B.timeline(facing);
const at = (phase, section) => ({
  ...P.initial(),
  heading: facing,
  action: { id: 'bed', kind: 'asleep', transfer: true, facing, phase },
  coarse: true,
  plan: true,
  section,
  motion: { volume: 0, lid: 0 },
});

// Freeze the authored pose path of release 5037a1b. Cross-check against
// the actual transform at the new pose fractions as well as calculating
// what a direct substitution of the rotation clock used to produce.
function reference(q) {
  const t = (a, b) => Math.max(0, Math.min(1, (q - a) / (b - a)));
  const fade = (a, b) => {
    const u = t(a, b);
    return u * u * (3 - 2 * u);
  };
  const arc = (a, b) => Math.sin(Math.PI * t(a, b)) ** 2;
  const angle = (-Math.PI / 2) * (1 + fade(0.203, 0.823));
  const chest = -0.164 * arc(0.024, 0.785);
  const bend = -0.281 * arc(0.014, 0.679);
  const lean = 0.081 - (0.081 + Math.PI / 2) * fade(0.041, 0.974);
  return M.basis(chest - angle, bend, -lean).flat();
}
function series(stage, count) {
  const { start, seconds } = times.cuts.find((c) => c.stage === stage);
  assert.equal(seconds, BedMotion[stage].seconds);
  const revised = [],
    direct = [],
    clock = [];
  let maxAxisError = 0;
  for (let i = 0; i <= count; i++) {
    const u = i / count,
      section = {};
    const scene = at((start + u * seconds) / times.length, section);
    A.build(scene);
    const axes = Array.from(section.matrix.slice(0, 12)).filter((_, j) => j % 4 !== 3);
    const pose = B.frame(scene.action);
    const old = reference(pose.recline);
    maxAxisError = Math.max(maxAxisError, ...axes.map((x, j) => Math.abs(x - old[j])));
    const v = B.amount(stage, u);
    clock.push(v);
    direct.push(reference(stage === 'lie' ? v : 1 - v));
    revised.push(axes);
  }
  assert.ok(maxAxisError < 1e-7);
  return { seconds, direct, revised, clock, maxAxisError };
}
const n = Number(process.argv[2] ?? 400);
assert(Number.isSafeInteger(n) && n > 0 && n <= 3200);
process.stdout.write(JSON.stringify({ lie: series('lie', n), sit: series('sit', n) }));
