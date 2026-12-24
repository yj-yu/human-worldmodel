'use strict';
// Rendering checks only. The held pose has no measured motion target.
const assert = require('node:assert/strict');
for (const name of `math food_data foods dynamics session home_day home_map home_mesh home_room
walkway_motion home_footsteps home_gait home_sneaker chair_motion home_chair home_cup home_serving
home_noodles home_kitchen home_tray home_jaw home_avatar home_reach home_wash home_dishes home_actor
home_player home_cushion home_bath home_uroflow`.split(/\s+/))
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

// Index the trouser triangles in 12.5 mm bins. Project the rendered
// skin vertices onto these faces, including the thumb and each finger.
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

function hands(body, chair) {
  const gap = support(body.filter((e) => e.m === M.Mat.denim));
  let count = 0;
  for (const [index, q] of body.entries()) {
    if (q.region !== 20) continue;
    count++;
    // Scan the whole hand including the thumb and nail tips. A good
    // fingertip fit can still leave the cuff or watch inside the leg.
    const hand = body.slice(index, index + 16);
    assert.equal(hand.filter((e) => e.region === 21).length, 5);
    assert.equal(hand.filter((e) => e.region === 22).length, 10);
    const nearest = Math.min(...hand.map(gap));
    assert(nearest > 0, 'hand gap ' + nearest);
    if (chair.stage === 'rest') assert(nearest < 0.002, 'hand floating ' + nearest);
    const cuff = body[index - 1];
    assert.equal(cuff.m, M.Mat.sleeve);
    assert(gap(cuff) > 0, 'sleeve crosses the trousers');
    if (count === 1) {
      const start = index + hand.length;
      const end = body.findIndex((q) => q.standby);
      assert(end > start);
      const watch = body.slice(start, end + 1);
      assert.equal(watch[0].region, 23);
      assert.equal(watch[1].region, 12);
      assert.equal(watch.at(-1).m, M.Mat.display);
      assert(
        watch.every((e) => gap(e) > 0),
        'watch crosses the trousers',
      );
    }
  }
  assert.equal(count, 2);
}

function pose(t, coarse) {
  const s = frame(60, t),
    headFrame = new Float32Array(16),
    axes = {};
  const body = A.build({ ...s, plan: true, coarse, headFrame });
  const point = A.airway(s, axes);
  const { chair } = A.floorPose(s);
  assert.equal(chair.stage, 'rest');
  hands(body, chair);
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

// Include approach and release. Test both screen resolutions, alternate
// between distant seats and revisit a frame after evicting its cached fit.
for (const coarse of [false, true]) {
  const seen = [];
  function draw(bath, t, held) {
    const facing = bath ? Math.PI : from;
    const id = bath ? 'toilet' : 'sofa';
    const s = {
      ...P.initial(),
      coarse,
      plan: true,
      heading: facing,
      p: room.stations[id][0],
      action: { id, kind: bath ? 'void' : 'rest', phase: t, facing, kept: 1, minutes: 1 },
    };
    const occlusion = new Float32Array(12 * 8);
    const body = A.build({ ...s, occlusion });
    const { chair } = A.floorPose(s);
    if (held) assert.equal(chair.stage, 'rest');
    hands(body, chair);
    const pads = body.filter((q) => q.region === 21).map((q) => q.points);
    const bound = occlusion.slice(32, 48);
    assert(bound.every(Number.isFinite));
    assert(bound[3] > 0 && bound[15] > 0);
    return { pads, bound };
  }
  for (const bath of [true, false]) seen.push(draw(bath, 0.5, true));
  for (let i = 0; i <= 14; i++)
    for (const bath of [true, false]) {
      const T = bath ? globalThis.HWMStudio.HomeBath.timeline(Math.PI) : times;
      for (const [a, b] of [
        [T.down, T.rest],
        [T.rest, T.up],
        [T.up, bath ? T.step : T.turn],
      ])
        draw(bath, (a + ((b - a) * i) / 14) / T.length, false);
    }
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(draw(true, 0.5, true), seen[0]);
    assert.deepEqual(draw(false, 0.5, true), seen[1]);
  }
}

// Probe the final two moving charts and the actual triangles under the
// clothing. A front-facing backrest is a height field along negative x.
const patches = globalThis.HWMStudio.HomeRoom.build();
M.layout(patches, 2048, 54);
const moving = patches.filter((q) => q.cushion);
assert.equal(moving.length, 2);
const pads = globalThis.HWMStudio.HomeCushion.create(moving, 2048),
  { vertices } = pads.geometry,
  rest = vertices.slice();
assert.equal(pads.pose(null), false);
function clearance(body, held) {
  pads.pose(body);
  assert(!pads.pose(body));
  let k = 0;
  for (const {
    nx,
    ny,
    cushion: { axis },
  } of moving) {
    const points = [];
    const rear = axis === 0;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++, k += 13) {
        const x = vertices[k],
          y = vertices[k + 1],
          z = vertices[k + 2];
        points.push(rear ? y : x, rear ? -x : y, z, 0, 0, 0);
        assert(Math.abs(Math.hypot(vertices[k + 3], vertices[k + 4], vertices[k + 5]) - 1) < 1e-5);
        // Retain the perimeter, indices into the light field and material.
        for (let q = i * j * (nx - i) * (ny - j) ? 6 : 0; q < 13; q++)
          assert.equal(vertices[k + q], rest[k + q]);
      }
    const gap = support([{ points, nx, ny }]);
    let nearest = Infinity;
    const T = M.Mat;
    for (const { m, points: p } of body) {
      if (!rear) {
        if (m === T.denim) nearest = Math.min(nearest, gap({ points: p }));
      } else if ([T.denim, T.sleeve, T.knit, T.linen].includes(m)) {
        const projected = p.slice();
        for (let i = 0; i < p.length; i += 6) {
          projected[i] = p[i + 1];
          projected[i + 1] = -p[i];
        }
        nearest = Math.min(nearest, gap({ points: projected }));
      }
    }
    assert(nearest > -0.0004 && (!held || nearest < 0.0025), 'cushion clearance ' + nearest);
  }
  assert.equal(k, vertices.length);
}
function sit(time, coarse) {
  const s = frame(10, time / 60);
  return A.build({ ...s, coarse });
}
for (const coarse of [true, false]) {
  for (const elapsed of [-0.48, -0.22, 0, 0.24, 0.47, 0.68, 60, 240, 425, 580]) {
    const t = times.rest + elapsed;
    clearance(sit(t, coarse), elapsed >= 0.68);
  }
  const [seat, back] = pads.peaks();
  assert(seat > 0.023 && seat < 0.046 && back > 0.04 && back < 0.077);
  const seated = vertices.slice();
  assert(pads.key() > 0 && pads.pose(null));
  assert.equal(pads.key(), 0);
  assert.deepEqual(vertices, rest);
  // Non-monotonic jumps between independent comparison panes.
  pads.pose(sit(times.rest + 580, coarse));
  assert.deepEqual(vertices, seated);
  for (const dt of [0.47, 0.22, 0, -0.17, -0.5])
    clearance(sit(600 - times.length + times.up - dt, coarse), false);
  assert.equal(pads.key(), 0);
  assert.deepEqual(vertices, rest);
}
