'use strict';
// Motion-only check. No WebGL context and no source records required.
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
const S = (globalThis.HWMStudio = {});
for (const key of 'gait_data gait_rig reach_weights reach reach_props motion_jaw reach_bind reach_rig cooldown_kit cooldown_hardware stairs_data stairs_rig'.split(
  ' ',
))
  require(root + key + '.js');
const R = S.StairsRig,
  K = S.CooldownKit,
  G = S.GaitRig.skeleton,
  H = S.CooldownHardware;
const dense = process.argv.includes('--dense');
// Testing vertices alone misses the interior of an edge straddling
// two heights. Check each unique mesh edge at every crossed riser.
function edges(m) {
  const seen = new Set();
  for (let i = 0; i < m.indices.length; i++) {
    const a = m.indices[i],
      b = m.indices[i % 3 === 2 ? i - 2 : i + 1];
    seen.add(Math.max(a, b) * m.count + Math.min(a, b));
  }
  const arr = new Uint32Array(seen.size * 2);
  let j = 0;
  for (const id of seen) {
    arr[j++] = 12 * Math.floor(id / m.count);
    arr[j++] = 12 * (id % m.count);
  }
  return arr;
}
const patella = S.StairsData.patella;
assert.equal(patella.preferCT, false);
for (const [i, deg] of patella.knee.entries()) {
  assert.ok(Math.abs(R.patellar(deg) - patella.methods.blend.prediction[i]) < 1e-6);
}
let edgeMin = Infinity;
function onEdge(g, p, v, arcs) {
  const scale = 1e3 / g.depth;
  const y0 = p.offset[1],
    z0 = p.offset[2];
  for (let x = 0; x < arcs.length; x += 2) {
    const a = arcs[x],
      b = arcs[x + 1];
    const za = (v[a + 2] - z0) * scale,
      zb = (v[b + 2] - z0) * scale;
    if (Math.floor(za) === Math.floor(zb)) continue;
    for (let band = Math.ceil(Math.min(za, zb)); band <= Math.max(za, zb); band++) {
      if (!g.loop && (band < 0 || band > 3)) continue;
      const level = g.sign * (band + (g.sign > 0)) * g.rise;
      const y = 1e3 * (v[a + 1] - y0 + ((v[b + 1] - v[a + 1]) * (band - za)) / (zb - za)) - level;
      edgeMin = Math.min(edgeMin, y);
    }
  }
}
const meshes = [false, true].map((detail) => {
  const builder = { ...H.builder(detail), grip: true };
  for (const s of [-1, 1]) K.buildShoe(s, builder);
  const m = builder.finish();
  m.arcs = edges(m);
  return m;
});
const soles = [-1, 1].map((s) => K.support(s));
const near = (x, y, eps = 1e-7) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y);
const length = (p, q) => G.norm(G.sub(p, q));
assert.deepEqual(R.sizes, [97, 120, 146, 162]);
for (const args of [['up', 150], ['side'], ['down', 120, 'reverse']])
  assert.throws(() => R.reference(...args));
assert.throws(() => R.frame(R.reference(), NaN));
let low = Infinity,
  high = -Infinity,
  slide = 0,
  frames = 0,
  vertices = 0;
function checkSurface(g, pose) {
  for (const m of meshes) {
    const v = S.GaitRig.deform(m, pose, 0, 0, m.weights).vertices;
    for (let leg = 0; leg < 2; leg++) {
      let clearance = Infinity;
      for (let i = m.count * 6 * leg; i < m.count * 6 * (leg + 1); i += 12) {
        const z = (v[i + 2] - pose.offset[2]) * 1000;
        const y = (v[i + 1] - pose.offset[1]) * 1000;
        // Every inside vertex lies below at least one tread.
        const step = Math.floor(z / g.depth) + 1;
        const level = g.loop ? step : Math.max(0, Math.min(step, 4));
        clearance = Math.min(clearance, y - g.sign * g.rise * level);
      }
      low = Math.min(low, clearance);
      if (pose.legs[leg].stance) high = Math.max(high, clearance);
    }
    onEdge(g, pose, v, m.arcs);
    vertices += m.count;
  }
  frames++;
}
function support(g, pose, k, wrap, prior) {
  const leg = pose.markers[k],
    side = 2 * k - 1;
  const bone = (j) => pose.bones.subarray(8 * j, 8 * j + 8);
  const start = G.first(side);
  const at = (j, id) => G.point(bone(start + j), G.sidePoint(id, side));
  const { hinge } = S.StairsData;
  const axis = [G.sidePoint('knee', side)[0], hinge[0] / 1000, hinge[1] / 1000];
  const knee = G.point(bone(start), axis);
  near(length(knee, leg.knee), 0, 1e-6);
  near(length(knee, G.point(bone(start + 1), axis)), hinge[2] / 1000, 1e-6);
  near(length(at(0, 'hip'), leg.hip), 0, 1e-6);
  for (const [key, j] of [
    ['ankle', 2],
    ['ball', 3],
  ]) {
    near(length(at(j, key), leg[key]), 0, 1e-6);
    near(length(at(j - 1, key), leg[key]), 0, 1e-6);
  }
  // Relative rotation is the angle between the two bone frames.
  // The displaced knee pivots are distinct from the old common point.
  const relative = (joint) => {
    const u = G.unit(G.turn(bone(start), [0, 0, 1]));
    const v = G.unit(G.turn(bone(joint), [0, 0, 1]));
    return (180 / Math.PI) * Math.acos(G.dot(u, v));
  };
  near(relative(start + 1), pose.legs[k].flex, 2e-5);
  near(relative(G.kneecap(side)), R.patellar(pose.legs[k].flex), 2e-5);
  if (!leg.stance) return null;
  const pts = soles[k].map(({ p, toe }) => {
    const pt = G.sub(G.point(G.blend(bone(start + 2), bone(start + 3), toe), p), pose.offset);
    if (wrap) {
      pt[1] += 0.002 * g.sign * g.rise;
      pt[2] += 0.002 * g.depth;
    }
    return pt;
  });
  let id = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i][1] < pts[id][1]) id = i;
  if (prior) {
    // Track the same point on the shoe. Rolling changes which point is lowest.
    const delta = (i) => G.sub(pts[i], prior.pts[i]);
    const d = G.mix(delta(id), delta(prior.id), 0.5);
    slide = Math.max(slide, 1000 * Math.hypot(d[0], d[2]));
  }
  return { id, pts };
}
for (const mode of ['flight', 'loop'])
  for (const dir of ['up', 'down'])
    for (const h of R.sizes) {
      const g = R.reference(dir, h, mode);
      const n = g.step.length * 40,
        m = dense ? 10 : 1;
      assert.equal(g.knots.length, g.loop ? 80 : 201);
      assert.ok(g.cadence > 85 && g.cadence < 125);
      for (let i = 0; i < 4; i++) {
        for (const s of [-1, 1])
          near(R.surface(g, (i * g.depth + s) / 1000), (g.sign * (i + (s > 0)) * h) / 1000);
      }
      const prev = [null, null];
      for (let j = 0; j <= n * m; j++) {
        const a = j / (40 * m);
        const pose = R.pose(g, a);
        if (!dense || j % m === 0) {
          near(R.steps(g, R.time(g, a)), g.loop && j === n * m ? 0 : a);
          assert.equal(pose.bones.length, S.ReachRig.joints * 8);
          assert.ok(pose.bones.every(Number.isFinite));
          assert.ok(pose.markers.some((m) => m.stance));
          for (let k = 0; k < 2; k++) prev[k] = support(g, pose, k, g.loop && j === n * m, prev[k]);
        }
        if (dense || j % 7 === 0 || j % 40 === 0) checkSurface(g, pose);
      }
      if (g.loop) {
        const first = R.frame(g, 0);
        const end = R.frame(g, g.duration - 1e-8);
        for (let i = 0; i < first.bones.length; i++) near(first.bones[i], end.bones[i], 2e-6);
        assert.deepEqual(R.pose(g, -0.5), R.pose(g, 1.5));
      } else {
        assert.deepEqual(R.frame(g, -1), R.frame(g, 0));
        assert.deepEqual(R.frame(g, g.duration + 1), R.frame(g, g.duration));
      }
    }
console.log({ low, high, slide, edgeMin, frames, vertices });
assert.ok(edgeMin >= 0 && Number.isFinite(edgeMin));
assert.ok(low >= 0 && high < 2.0);
assert.ok(slide < 0.28);
