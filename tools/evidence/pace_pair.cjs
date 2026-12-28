/* Observation-free part of PACE_PAIR_PROTOCOL.md. The inputs contain no
 * participant codes or measured exercise responses. Each pulse estimate
 * goes through the two-body solver used by the browser. */
'use strict';
const { resolve } = require('node:path');
const fs = require('node:fs');
for (const name of 'dynamics cardio_clock walk_return_data walk_return live_motion motion_compare'.split(
  ' ',
)) {
  require(resolve(__dirname, '../../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js'));
}
const { Dynamics: D, LiveMotion, MotionCompare } = globalThis.HWMStudio;
const kmh = (mph) => mph * 1.609344;
function means(person, levelCost, left, right) {
  const event = D.makeEvent('walk', 0, { duration: 5, amount: kmh(left), levelCost });
  const day = D.plan(person, [event], 5);
  const paired = MotionCompare.compile(day, LiveMotion.compile(day), 0, { kind: 'walk', amount: kmh(right) });
  const sum = [
    { hr: 0, oxygen: 0, cadence: 0 },
    { hr: 0, oxygen: 0, cadence: 0 },
  ];
  for (let t = 165; t <= 285; t++) {
    const s = paired.read(t);
    const weight = (t === 165 || t === 285 ? 0.5 : 1) / 120;
    [s.left, s.right].forEach((v, i) => {
      for (const k of Object.keys(sum[i])) sum[i][k] += v[k] * weight;
    });
  }
  return sum;
}
function calculate({ profiles, heights }) {
  const speeds = [1, 1.5, 2, 3, 3.5];
  const d = profiles.map(([age, hr]) => {
    const person = { age, hr, fitness: 44, mass: 72, height: 170 };
    const regular = means(person, false, 2, 3);
    const alternate = means(person, true, 2, 3);
    const extra = means(person, false, 2, 3.5)[1];
    return [
      ...means(person, false, 1, 1.5),
      ...regular,
      extra,
      ...alternate,
      means(person, true, 2, 3.5)[1],
    ].map((row) => row.hr);
  });
  const base = { age: 35, hr: 65, fitness: 44, mass: 72, height: 170 };
  const oxygen = [...means(base, false, 2, 3), means(base, false, 2, 3.5)[1]].map((x) => x.oxygen);
  // Clock cadence equals the gait equation during every second of these
  // bouts. Height affects cadence, not the default oxygen calculation.
  const cadence = heights.map((h) => speeds.slice(2).map((s) => D.levelWalk(kmh(s), h).cadence));
  return { pulse: d, oxygen, cadence };
}
if (require.main === module) console.log(JSON.stringify(calculate(JSON.parse(fs.readFileSync(0, 'utf8')))));
module.exports = { calculate, means };
