'use strict';
// Rendering checks only. The held pose has no measured motion target.
const assert = require('node:assert/strict');
for (const name of `math food_data foods dynamics session home_day home_map home_mesh home_room
walkway_motion home_footsteps home_gait home_sneaker chair_motion home_chair home_cup home_serving
home_noodles home_kitchen home_tray home_jaw home_avatar home_reach home_wash home_dishes home_actor
home_player`.split(/\s+/))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { HomeChair: C, HomeActor: A, HomeMesh: M, HomeMap: room, HomePlayer: P } = globalThis.HWMStudio;
const from = Math.PI / 2,
  times = C.timeline(from),
  p = room.stations.sofa[0];
function frame(minutes, at) {
  const phase = C.clock(from, minutes).seek(at / minutes);
  return {
    ...P.initial(),
    p,
    plan: true,
    heading: from,
    action: { id: 'sofa', kind: 'rest', phase, facing: from, kept: minutes, minutes },
  };
}
// The end of settling must stay on the physical clock, even for
// an hour-long visit. The rise has the same constraint in reverse.
for (const minutes of [1, 10, 60, 240]) {
  const read = (sec) => A.floorPose(frame(minutes, sec / 60)).chair;
  for (const t of [0, 0.1, 0.32, 0.5, 0.68, 0.72]) {
    const a = read(times.rest + t),
      b = read(minutes * 60 - times.length + times.up - t);
    assert(Math.abs((a.relax || 0) - (b.relax || 0)) < 1e-10);
    if (t > 0.68) assert.equal(a.relax, 1);
    if (t > 0.1 && t < 0.68) assert(a.relax > 0 && a.relax < 1);
  }
}

// Index the trouser triangles in 12.5 mm bins. Project the rendered\n// skin vertices onto these faces, including the thumb and each finger.
function support(parts) {
  const grid = new Map(),
    scale = 80,
    key = (x, z) => x * 2048 + z;
  function triangle(p, i, j, k) {
    const ax = p[i],
      ay = p[i + 1],
      az = p[i + 2],
      bx = p[j] - ax,
      by = p[j + 1] - ay,
      bz = p[j + 2] - az,
      cx = p[k] - ax,
      cy = p[k + 1] - ay,
      cz = p[k + 2] - az;
    const det = bx * cz - bz * cx;
    if (Math.abs(det) < 1e-12) return;
    const sample = (x, z) => {
      const s = x - ax,
        t = z - az,
        u = (s * cz - t * cx) / det,
        v = (t * bx - s * bz) / det;
      return u >= 0 && v >= 0 && u + v <= 1 ? ay + u * by + v * cy : -Infinity;
    };
    for (let a = Math.floor(scale * Math.min(ax, p[j], p[k])); a <= scale * Math.max(ax, p[j], p[k]); a++)
      for (
        let b = Math.floor(scale * Math.min(az, p[j + 2], p[k + 2]));
        b <= scale * Math.max(az, p[j + 2], p[k + 2]);
        b++
      ) {
        const h = key(a, b);
        if (!grid.has(h)) grid.set(h, []);
        grid.get(h).push(sample);
      }
  }
  for (const { points: p, nx, ny } of parts) {
    const stride = (nx + 1) * 6;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * stride + i * 6;
        triangle(p, k, k + 6, k + stride);
        triangle(p, k + 6, k + stride + 6, k + stride);
      }
  }
  return ({ points: p }) => {
    let gap = Infinity;
    for (let i = 0; i < p.length; i += 6) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2];
      for (const read of grid.get(key(Math.floor(scale * x), Math.floor(scale * z))) || [])
        gap = Math.min(gap, y - read(x, z));
    }
    return gap;
  };
}

function pose(t, coarse) {
  const s = frame(60, t),
    headFrame = new Float32Array(16),
    axes = {};
  const body = A.build({ ...s, plan: true, coarse, headFrame });
  const point = A.airway(s, axes);
  const { chair } = A.floorPose(s);
  assert.equal(chair.stage, 'rest');
  const gap = support(body.filter((e) => e.m === M.Mat.denim));
  for (const side of [-1, 1]) {
    const hand = body.filter(
      (e) =>
        e.m === M.Mat.skin && e.ny > 1 && e.points[1] < 0.85 && (e.points[2] - chair.center[1]) * side < 0,
    );
    assert.equal(hand.length, 6);
    const closest = Math.min(...hand.map(gap));
    assert(closest > -0.0005 && closest < 0.0025, 'hand gap ' + closest);
  }
  // Test the point in the actual head frame as well as the fast path
  // used by the air solver without building the avatar mesh.
  for (let i = 0; i < 3; i++) {
    const rendered = headFrame[12 + i] + A.nose.reduce((q, v, j) => q + headFrame[4 * j + i] * v, 0);
    assert(Math.abs(rendered - point[i]) < 2e-7);
  }
  const eyes = body.filter((e) => e.m === M.Mat.iris).map((e) => e.color);
  assert.equal(eyes.length, 2);
  return { eyes, point, forward: axes.forward, turn: chair.gait.root.chest };
}
for (const coarse of [true, false]) {
  const a = pose(1, coarse),
    b = pose(44, coarse);
  assert.notDeepEqual(a.eyes, b.eyes);
  assert(a.turn > 0.08 && b.turn < -0.08);
  assert(a.forward[2] > 0.18 && b.forward[2] < -0.35);
  for (let i = 0; i <= 40; i++) pose(0.1 + (59.8 * i) / 40, coarse);
  assert.deepEqual(a, pose(1, coarse));
}
