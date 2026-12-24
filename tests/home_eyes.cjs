'use strict';
// First-person viewing, support geometry and navigation on the same rig.
// Side and backward steps have no measured trajectory target.
const assert = require('node:assert/strict');
for (const name of `math food_data foods dynamics session home_day home_map home_mesh home_room
walkway_motion home_footsteps home_gait home_sneaker chair_motion home_chair home_cup home_serving
home_noodles home_kitchen home_tray home_jaw home_avatar home_reach home_wash home_dishes home_actor
home_player home_cushion home_render home_section home_watch_rig`.split(/\s+/))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { HomeActor: A, HomeMesh: M, HomeMap: room, HomePlayer: P } = globalThis.HWMStudio;

const S = globalThis.HWMStudio,
  R = S.HomeRender;
function loadView(pitch = P.lookDown, phase = null, w = 1280, h = 800, extra = {}) {
  const state = {
    ...P.initial(),
    pitch,
    walking: phase != null,
    phase: phase ?? 0,
    plan: false,
    follow: false,
    opening: 0,
    zoom: 1,
    ...extra,
  };
  const view = R.camera(w, h, state);
  const patches = A.build({ ...state, plan: true });
  return { state, view, patches };
}

const G = S.HomeGait,
  tau = Math.PI * 2;
const near = (a, b, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' != ' + b);

// Visibility needs depth testing. Counting projected vertices alone
// would pass with both feet hidden behind the collar. Rasterise a small
// material mask using the same triangle order as HomeMesh.arrays.
function visibility(w, h, phase = null, extra = {}) {
  const { view, patches } = loadView(P.lookDown, phase, w, h, extra);
  assert(view.ownBody);
  const parts = M.ranges(patches, (p) => !p.headOnly);
  assert.equal(parts.length, 2);
  const depth = new Float64Array(w * h);
  const seen = new Array(w * h);
  function triangle(tag, a, b, c) {
    if (!a || !b || !c) return;
    const u = b[0] - a[0],
      v = b[1] - a[1],
      s = c[0] - a[0],
      t = c[1] - a[1],
      area = u * t - v * s;
    if (Math.abs(area) < 1e-10) return;
    const left = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const right = Math.min(w, Math.ceil(Math.max(a[0], b[0], c[0])));
    const top = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const bottom = Math.min(h, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++) {
        const dx = x + 0.5 - a[0],
          dy = y + 0.5 - a[1];
        const l = (dx * t - dy * s) / area,
          m = (u * dy - v * dx) / area;
        if (l < 0 || m < 0 || l + m > 1) continue;
        const q = (1 - l - m) / a[2] + l / b[2] + m / c[2];
        const i = y * w + x;
        if (q > depth[i]) {
          depth[i] = q;
          seen[i] = tag;
        }
      }
  }
  let index = 0;
  for (const patch of patches) {
    const { points, nx, ny } = patch;
    assert.equal(
      parts.some(([start, len]) => index >= start && index < start + len),
      !patch.headOnly,
    );
    index += 6 * nx * ny;
    if (patch.headOnly) continue;
    assert(![M.Mat.face, M.Mat.iris, M.Mat.hair].includes(patch.m));
    const tag = patch.m === M.Mat.linen && points[1] < 0.27 ? 'shoe' : patch.m;
    const q = [];
    for (let at = 0; at < points.length; at += 6)
      q.push(view.project([points[at], points[at + 1], points[at + 2]]));
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const i = y * (nx + 1) + x,
          j = i + nx + 1;
        triangle(tag, q[i], q[i + 1], q[j]);
        triangle(tag, q[j], q[i + 1], q[j + 1]);
      }
  }
  return [0, 1].map((side) => {
    const counts = {};
    for (let i = 0; i < seen.length; i++) {
      if (Number(i % w >= w / 2) !== side || seen[i] == null) continue;
      counts[seen[i]] = (counts[seen[i]] ?? 0) + 1;
    }
    return counts;
  });
}
for (const [w, h] of [
  [128, 80],
  [80, 157],
  [64, 114],
  [144, 66],
]) {
  for (const part of visibility(w, h)) {
    assert(part.shoe > 20 && part[M.Mat.skin] > 20 && part[M.Mat.denim] > 20 && part[M.Mat.knit] > 60);
  }
}
// Forward heel strike alternates the visible shoe. Step back while
// still facing the room. A sidestep opens the stance without a spin.
const land = Math.PI / 2;
assert(visibility(128, 80, land)[1].shoe > 18);
assert(visibility(128, 80, 3 * land)[0].shoe > 18);
assert(visibility(128, 80, 3 * land, { direction: G.direction(0, -1) })[1].shoe > 18);
assert(visibility(128, 80, land, { direction: G.direction(1, 0) }).every((c) => c.shoe > 10));

const s = P.initial();
P.turn(s, 0, 10);
near(s.pitch, P.lookDown);
const home = R.camera(1200, 800, s);
near(room.dist([home.eye[0], home.eye[2]], s.p), 0.267);
assert(home.ownBody);
assert(!R.camera(1200, 800, P.initial()).ownBody);
for (const extra of [
  { action: { kind: 'water' } },
  { tray: ['water'] },
  { reach: { level: 0.1 } },
  { plan: true },
]) {
  const v = R.camera(1200, 800, { ...s, ...extra });
  assert(!v.ownBody);
  if (!extra.plan) near(room.dist([v.eye[0], v.eye[2]], s.p), 0);
}
// Preserve the side and angle of the wrist in the very same lens.
const dial = A.build({ ...s, plan: true }).find((p) => p.standby);
const q = dial.points;
const strap = [0, 1, 2].map((i) => q[i] - 0.0398 * q[i + 3]);
const wrist = home.project(strap);
assert(wrist && wrist[0] > 0 && wrist[0] < 600);
assert(S.HomeWatchRig.standbyHit(home, dial, wrist[0], wrist[1]));
assert(!S.HomeWatchRig.standbyHit(home, dial, 1200 - wrist[0], wrist[1]));

// Test the full lean against walls, including the last step before
// each object. No movement or clock update is allowed in a camera call.
let limited = 0;
for (const [p] of Object.values(room.stations)) {
  for (let i = 0; i < 32; i++) {
    const yaw = (i * tau) / 32,
      x = 0.6 * Math.sin(yaw),
      z = -0.6 * Math.cos(yaw);
    const at = room.move(p, x, z);
    for (const pitch of [-0.35, -0.7, -1.24, P.lookDown]) {
      const state = { ...s, p: at, pitch, yaw, opening: 50 };
      const saved = JSON.stringify(state);
      const v = R.camera(812, 375, state),
        end = [v.eye[0], v.eye[2]];
      assert.equal(JSON.stringify(state), saved);
      if (pitch === P.lookDown) {
        assert(room.clear(at, end, 0.04499));
        if (room.dist(at, end) < 0.261) limited++;
      }
    }
  }
}
assert(limited > 100);

// The measured forward motion remains the default. A free sidestep
// alters travel per stride, never the distance credited to the body.
const length = (a, b) => Math.hypot(...M.sub(a, b));
for (let i = 0; i < 60; i++) {
  const angle = (tau * i) / 60,
    right = Math.sin(angle),
    forward = Math.cos(angle);
  const direction = G.direction(right, forward),
    stride = direction?.length ?? G.stride;
  const player = P.initial(),
    first = player.phase;
  const start = player.p.slice();
  const { m } = P.step(player, 0.08, { right, forward });
  assert(m > 0);
  near(room.dist(start, player.p), m);
  near(player.heading, player.yaw);
  near(player.phase - first, (tau * m) / stride);
  assert(P.go(player, 'table'));
  assert.equal(player.direction, null);
  const n = 320;
  let prev;
  for (let j = 0; j <= n; j++) {
    const pose = G.frame((j * tau) / n, { direction });
    const [left, r] = pose.feet;
    assert(r.ankle[0] - left.ankle[0] > 0.16 && r.knee[0] - left.knee[0] > 0.17);
    assert(pose.y > 0.9 && pose.y < 0.99);
    if (prev) assert(Math.abs(pose.y - prev.y) < 0.004);
    pose.feet.forEach(({ hip, knee, ankle, floor, boot, anchor, swing }, k) => {
      near(length(hip, knee), G.thigh);
      near(length(knee, ankle), G.shin);
      assert(ankle[1] >= floor + boot.height - 1e-10);
      const last = prev?.feet[k];
      if (last && !swing && !last.swing) {
        near(anchor[0] + (right * stride) / n, last.anchor[0]);
        near(anchor[1] - (forward * stride) / n, last.anchor[1]);
      }
    });
    prev = pose;
  }
}
console.log('First person: feet, wrist, camera limits, 60 travel directions, 320 samples per stride');

// Compare the clearance envelope to the real geometry at both LODs.
// Then put the same feet in narrow spaces. --dense increases phases and
// checks the actual world vertices at a deterministic subset of poses.
function sole(side, boot, coarse) {
  const mesh = M.create();
  S.HomeSneaker.draw(mesh, side, boot, coarse);
  const points = [];
  for (const { points: a } of mesh.patches) {
    for (let i = 0; i < a.length; i += 6) points.push([a[i], a[i + 2]]);
  }
  return points;
}
function nearWalls() {
  const dense = process.argv.includes('--dense');
  const count = dense ? 80 : 8;
  const locations = [];
  for (const [start] of Object.values(room.stations))
    for (let i = 0; i < 16; i++) {
      const yaw = (i * tau) / 16,
        p = room.move(start, 0.72 * Math.sin(yaw), -0.72 * Math.cos(yaw));
      if (!room.free(p, 0.42)) locations.push([p, yaw]);
    }
  let blocked = 0,
    tested = 0,
    vertices = 0,
    checked = 0,
    maxRadius = 0;
  for (let d = 0; d < 8; d++)
    for (let k = d ? 0 : -1; k < count; k++) {
      const angle = (d * tau) / 8,
        direction = G.direction(Math.sin(angle), Math.cos(angle));
      const phase = (k * tau) / count;
      const base = k < 0 ? G.stand() : G.frame(phase, { direction });
      const clouds = base.feet.map(({ side, boot }) => {
        const points = [...sole(side, boot, false), ...sole(side, boot, true)];
        for (const [x, z] of points) {
          const index = Math.max(0, Math.min(6, Math.round((0.05 - z) / 0.034)));
          const radius = Math.hypot(x, z - (0.05 - index * 0.034));
          maxRadius = Math.max(maxRadius, radius);
          vertices++;
        }
        return points;
      });
      for (const [j, [p, heading]] of locations.entries()) {
        const { gait } = A.floorPose({ p, heading, phase, walking: k >= 0, direction });
        const c = Math.cos(heading),
          s = Math.sin(heading);
        assert(gait.feet[1].knee[0] - gait.feet[0].knee[0] > 0.15);
        for (const [i, { ankle, hip, knee, toeOut }] of gait.feet.entries()) {
          near(length(hip, knee), G.thigh);
          near(length(knee, ankle), G.shin);
          const h = Math.cos(heading - toeOut),
            t = Math.sin(heading - toeOut);
          const world = ([x, , z]) => [p[0] + x * c - z * s, p[1] + x * s + z * c];
          const free = (point) => {
            const [x, z] = world(point);
            for (let j = 0; j <= 6; j++) {
              const u = 0.034 * j - 0.05;
              if (!room.free([x + u * t, z - u * h], 0.07699)) return false;
            }
            return true;
          };
          if (!free(base.feet[i].ankle)) blocked++;
          assert(free(ankle));
          tested++;
          if ((d * 17 + j * 11 + k * 3 + i) % 1107 === 0) {
            const [x, z] = world(ankle);
            for (const [u, v] of clouds[i]) {
              assert(room.free([x + u * h - v * t, z + u * t + v * h], 0.000005));
              checked++;
            }
          }
        }
      }
    }
  assert(blocked > 500 && maxRadius < 0.077 && checked > 0);
  console.log({ locations: locations.length, tested, blocked, vertices, maxRadius, checked });
}
nearWalls();
