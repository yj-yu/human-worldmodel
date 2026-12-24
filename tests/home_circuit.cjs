/* A missing fraction of a millimetre at the end of a turn used to
 * prevent completed walks from advancing time. Compare geometry and
 * the live controller independently of display cadence. */
'use strict';
const assert = require('node:assert/strict');
for (const k of 'math food_data foods dynamics session home_map home_day home_player home_footsteps walkway_motion home_gait'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k);
const { HomeMap: M, HomeDay: H, HomePlayer: P } = globalThis.HWMStudio;
let seed = 70054;
const random = () => {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
};
function sample(n, opening) {
  const points = [],
    last = 2 + (n % 7);
  for (let tries = 0; points.length <= last; tries++) {
    assert(tries < 512);
    const x = +(random() * 9.42 - 4.61).toFixed(3);
    const z = +(opening && random() > 0.71 ? -(random() * 0.8 + 4.12) : random() * 6.98 - 3.43).toFixed(3);
    const q = [x, z];
    if (M.free(q, M.radius, opening) && !points.some((t) => M.dist(t, q) < 0.65)) points.push(q);
  }
  return { origin: points.pop(), points };
}
function walk(n, opening, origin, points) {
  const p = P.initial();
  p.p = origin;
  const route = M.stroll(origin, 'custom', 75, opening, points);
  const trace = M.walkTrace(origin, route.paths);
  let walked = 0,
    out = 0;
  let checks = 0;
  for (const path of route.paths) {
    assert(P.go(p, 'walk', path, null, opening));
    for (let j = 0; ; j++) {
      assert(j < 800, 'blocked walk ' + n);
      const f = P.step(p, 0.1, {}, false, false, opening);
      walked += f.m;
      for (let k = 0; k < (f.outdoor?.length ?? 0); k += 2) out += f.outdoor[k + 1] - f.outdoor[k];
      if (j % 7 === 0 || f.arrived) {
        const v = trace(walked);
        assert(M.dist(v.p, p.p) < 1e-9, 'cursor ' + n);
        assert(Math.abs(v.outdoor - out) < 1e-9, 'threshold ' + n);
        checks++;
      }
      assert(M.free(p.p, M.radius, opening));
      if (f.arrived === 'walk') break;
      assert.equal(p.target, 'walk');
    }
  }
  assert(H.completedStride(walked), 'missed body tick on route ' + n);
  assert(Math.abs(75 - walked) < 1e-9, 'path length ' + n);
  return checks;
}
let checks = 0;
for (let n = 0; n < 670; n++) {
  const opening = [65, 100, 0, 73][n % 4];
  const { origin, points } = sample(n, opening);
  checks += walk(n, opening, origin, points);
}
assert(checks > 90000);
