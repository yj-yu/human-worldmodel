'use strict';
// Exercise actual geometry and both clocks without loading a GPU.
const assert = require('node:assert/strict');
for (const name of `math food_data time_use_data foods dynamics session walkway_motion pedal_data pedal_model chair_motion bed_motion
 home_map home_day home_mesh home_room home_sun home_rhythm home_pupil home_cup home_serving home_kitchen home_pantry home_tray
 home_footsteps home_gait home_pedal home_chair home_uroflow home_bath home_bed
 home_quilt home_bed_lens home_sneaker home_jaw home_avatar home_reach home_actor home_follow home_player home_hob home_clip home_render`.split(
  /\s+/,
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  B = S.HomeBed,
  G = S.HomeGait,
  M = S.HomeMesh,
  A = S.HomeActor;
const mark = S.HomeMap.stations.bed[0];
const facing = 0.1;
const cfg = { id: 'bed', kind: 'asleep', transfer: true, facing, kept: 360, at: 0 };
const at = (phase) => ({
  ...S.HomePlayer.initial(),
  p: mark,
  heading: facing,
  action: { ...cfg, phase },
  follow: true,
  minute: 1240,
  plan: true,
});
const times = B.timeline(facing);
const phase = (stage, u = 0, p = times) => {
  const s = p.cuts.find((c) => c.stage === stage);
  return (s.start + s.seconds * u) / p.length;
};
const pose = (f) => B.frame(at(f).action);
const pp = (p, [x, y, z]) => [
  p.center[0] + x * Math.cos(p.angle) - z * Math.sin(p.angle),
  y,
  p.center[1] + x * Math.sin(p.angle) + z * Math.cos(p.angle),
];
const pt = (p, k = 1) => p.gait.feet[k];
const dx = (a, b) => Math.hypot(...M.sub(a, b));
const close = (a, b, e = 1e-8) => assert(Math.abs(a - b) < e, [a, b, e].join(' / '));
const shoulder = (p, f) =>
  M.add(
    [p.gait.root.x, p.gait.y, 0],
    M.apply([f.side * 0.168, 0.45, 0], M.basis(p.gait.root.chest, p.gait.root.bend, -p.gait.root.lean)),
  );
function arms(p) {
  return p.gait.feet.map((f) => {
    const s = shoulder(p, f);
    return { shoulder: s, ...B.arm(p, f, s) };
  });
}

const H = S.HomeDay;
for (const [kind, minutes] of [
  ['asleep', 480],
  ['asleep', 1],
  ['rest', 10],
]) {
  const initial = H.initial(),
    result = H.use(initial, mark, 'bed', { kind, duration: minutes });
  const before = JSON.stringify([initial, result]);
  const clip = S.HomeClip.config(result, result.log.at(-1));
  assert.equal(clip.transfer, true);
  for (const angle of [0, Math.PI / 2, -Math.PI / 2, -0.53, Math.PI]) {
    const { timeline: clock, end, seconds } = S.HomeClip.clock({ ...clip, facing: angle }),
      info = clock.times;
    assert.equal(info.length, seconds);
    assert.equal(end, 1);
    assert.equal(info.sleep, kind === 'asleep');
    assert.equal(info.cuts.filter((c) => c.stage === 'walk').length, 4);
    close(clock.read(info.rest / seconds) * minutes * 60, info.rest);
    close((1 - clock.read(info.up / seconds)) * minutes * 60, seconds - info.up);
    for (const t of [0, 1]) {
      const p = B.frame({ ...clip, facing: angle, phase: t });
      close(dx(p.center, mark), 0);
      close(Math.cos(p.angle - angle), 1);
      close(p.gait.y, G.stand(null, { p: mark, heading: angle }).y);
      assert.equal(p.lids, 0);
      assert(!p.shoes);
    }
    let previous = Infinity;
    for (let i = 200; i >= 0; i--) {
      const u = i / 200;
      const film = clock.seek(u);
      close(clock.read(film), u);
      close(clock.seek(clock.read(u)), u);
      assert(film < previous);
      previous = film;
      const p = B.frame({ ...clip, facing: angle, phase: film });
      if (kind === 'rest') assert(!p.recline && !p.lids && !p.quilt);
    }
  }
  assert.equal(before, JSON.stringify([initial, result]));
}
close(B.amount('lie', 0.5), 0.559184497);
close(B.amount('sit', 0.5), 0.485915026);
// Accumulate the shortest relative rotation between successive frames.
// Compare actual actor section matrices to the double precision path
// and check the timing independently of the rig's inverse lookup.
for (const key of ['lie', 'sit']) {
  let prev;
  const n = 400,
    arc = [0];
  for (let i = 0; i <= n; i++) {
    const f = phase(key, i / n),
      p = pose(f);
    const { lean, chest, bend } = p.gait.root;
    const axes = M.basis(chest - p.angle, bend, -lean).flat();
    if (i % 20 === 0) {
      const section = {};
      A.build({ ...at(f), coarse: true, section, motion: { volume: 0, lid: 0 } });
      for (let j = 0; j < 9; j++) close(section.matrix[j + Math.floor(j / 3)], axes[j], 1e-7);
    }
    if (prev) {
      const trace = axes.reduce((s, v, j) => s + v * prev[j], 0);
      arc.push(arc.at(-1) + Math.acos(Math.min(1, (trace - 1) / 2)));
    }
    prev = axes;
  }
  close(arc.at(-1), 2.47742, 0.0001);
  const dev = arc.map((v, i) => Math.abs(v / arc.at(-1) - B.amount(key, i / n)));
  assert(Math.max(...dev) < 0.0045);
  assert(Math.max(...dev.slice(15, -15)) < 0.00004);
  assert(dev.reduce((a, b) => a + b, 0) / n < 0.00015);
}
for (const u of [0, 0.0001, 0.01, 0.5, 0.99, 0.9999]) assert.equal(pose(phase('rest', u)).lids, 1);
for (const stage of ['cover', 'open']) {
  const opening = stage === 'open';
  const lids = (u) => pose(phase(stage, opening ? 1 - u : u)).lids;
  assert.equal(lids(0.5), 0);
  assert(lids(0.85) > 0.4 && lids(0.85) < 0.65);
  assert.equal(lids(1), 1);
}
assert.equal(B.frame({ ...at(0.5).action, awake: true }).lids, 0);
for (const c of times.cuts.slice(1)) {
  const l = pose((c.start - 1e-7) / times.length),
    r = pose((c.start + 1e-7) / times.length);
  const a = arms(l),
    b = arms(r);
  for (const i of [0, 1]) {
    for (const key of ['shoulder', 'elbow', 'wrist'])
      close(dx(pp(l, a[i][key]), pp(r, b[i][key])), 0, 0.00001);
    for (const key of ['hip', 'knee', 'ankle'])
      close(dx(pp(l, pt(l, i)[key]), pp(r, pt(r, i)[key])), 0, 0.00001);
  }
}
const prior = new Map();
for (let i = 0; i <= 3600; i++) {
  const t = i / 3600,
    p = pose(t);
  if (['turn', 'walk'].includes(p.stage)) assert(S.HomeMap.free(p.center));
  const rig = arms(p);
  assert(dx(rig[0].wrist, rig[1].wrist) > 0.14);
  for (const [slot, arm] of rig.entries()) {
    const f = pt(p, slot);
    close(dx(arm.shoulder, arm.elbow), 0.28);
    close(dx(arm.elbow, arm.wrist), 0.261);
    close(dx(f.hip, f.knee), G.thigh);
    close(dx(f.knee, f.ankle), G.shin);
    close(f.hip[1], p.gait.y + f.side * 0.088 * Math.sin(p.gait.root.roll));
    const points = { ...f, ...arm };
    for (const key of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']) {
      const world = pp(p, points[key]);
      assert(world.every(Number.isFinite) && world[0] > 2.016);
      const last = prior.get(key + slot);
      if (last) assert((dx(last, world) * 3600) / times.length < 5.7, key + ' jumped during ' + p.stage);
      prior.set(key + slot, world);
    }
    if (['lower', 'rise'].includes(p.stage))
      close(dx(pp(p, f.ankle), pp(B.stance(), pt(B.stance(), slot).ankle)), 0);
  }
  const eye = B.eye(p, -0.19);
  assert(eye.height > 1 && eye.height < 1.65);
}

// Spatial index of the actual rendered triangle heights.
function ceiling(cover) {
  const { vertices: v, indices: j } = M.arrays(cover),
    cells = new Map();
  const x = (i) => v[i * 13],
    z = (i) => v[i * 13 + 2],
    y = (i) => v[i * 13 + 1],
    grid = (x) => Math.floor(27 * x);
  for (let k = 0; k < j.length; k += 3) {
    const a = j[k],
      b = j[k + 1],
      c = j[k + 2];
    const ux = x(b) - x(a),
      uz = z(b) - z(a),
      vx = x(c) - x(a),
      vz = z(c) - z(a),
      det = ux * vz - vx * uz;
    if (Math.abs(det) < 1e-12) continue;
    const at = (xx, zz) => {
      const p = xx - x(a),
        q = zz - z(a),
        u = (p * vz - q * vx) / det,
        w = (ux * q - uz * p) / det;
      return u >= -1e-7 && w >= -1e-7 && u + w <= 1.0000001
        ? y(a) + u * (y(b) - y(a)) + w * (y(c) - y(a))
        : -Infinity;
    };
    for (let ix = grid(Math.min(x(a), x(b), x(c))); ix <= grid(Math.max(x(a), x(b), x(c))); ix++)
      for (let iz = grid(Math.min(z(a), z(b), z(c))); iz <= grid(Math.max(z(a), z(b), z(c))); iz++) {
        const index = ix * 10000 + iz;
        if (!cells.has(index)) cells.set(index, []);
        cells.get(index).push(at);
      }
  }
  return (x, z) => {
    let best = -Infinity;
    for (const f of cells.get(grid(x) * 10000 + grid(z)) || []) best = Math.max(best, f(x, z));
    return best;
  };
}
const sockColor = [0x75887f, 0xf3ecdb, 0x57746e, 0x71928a, 0xe4dcc8];
function testCover(t, coarse) {
  const parts = A.build({ ...at(t), coarse, section: {}, motion: { volume: 0, lid: 0 } });
  const quilt = parts.filter((p) => p.region === 13);
  const above = ceiling(quilt);
  const peaks = {};
  for (const p of parts) {
    const k =
      p.region === 13
        ? 'quilt'
        : sockColor.includes(p.color)
          ? 'sock'
          : p.m === T.denim
            ? 'jeans'
            : p.m === T.knit
              ? 'shirt'
              : null;
    if (!k) continue;
    for (let i = 0; i < p.points.length; i += 6) {
      const [x, y, z] = p.points.slice(i, i + 3);
      const v = k === 'quilt' ? B.support(x, z) - y : y - above(x, z);
      if (!Number.isFinite(v) || (k === 'shirt' && z < -2.812)) continue;
      if (!peaks[k] || peaks[k][0] < v) peaks[k] = [v, x, y, z];
    }
  }
  return peaks;
}
const T = M.Mat;
for (const coarse of [false, true]) {
  for (const u of [0, 0.34, 0.45, 0.51, 0.66, 0.74, 0.82, 0.91, 1]) {
    const gaps = testCover(phase('cover', u), coarse);
    for (const gap of Object.values(gaps)) assert(gap[0] < -0.001, JSON.stringify(gaps));
    if (u === 1) assert(gaps.jeans && gaps.sock && gaps.shirt);
  }
  const lamp = A.build({ ...at(phase('rest', 0.44)), coarse, section: {}, motion: { volume: 0, lid: 0 } });
  const breath = A.build({
    ...at(phase('rest', 0.44)),
    coarse,
    section: {},
    motion: { volume: 1284, lid: 0 },
  });
  const cloth = (x) => x.filter((p) => p.region === 13);
  const flat = cloth(lamp),
    raised = cloth(breath);
  assert.equal(flat.length, 6);
  let peak = 0;
  for (const [i, p] of flat.entries()) {
    for (let k = 0; k < p.points.length; k += 6) {
      close(Math.hypot(...p.points.slice(k + 3, k + 6)), 1, 1e-6);
      peak = Math.max(peak, raised[i].points[k + 1] - p.points[k + 1]);
    }
  }
  assert(peak > 0.001 && peak < 0.03);
}

for (const stage of ['lower', 'slip', 'lie', 'sit', 'rise']) {
  for (let i = 0; i <= 10; i++) {
    const f = phase(stage, i / 10);
    const parts = A.build({ ...at(f), coarse: true, section: {} });
    for (const p of parts) {
      if (!sockColor.includes(p.color) && ![T.denim, T.knit, T.sleeve, T.skin].includes(p.m)) continue;
      for (let j = 0; j < p.points.length; j += 6) {
        const x = p.points[j],
          y = p.points[j + 1],
          z = p.points[j + 2];
        assert(x > 1.96 && y > B.support(x, z) - 0.000004, [stage, i, x, y, z].join(','));
      }
    }
  }
}
const rig = S.HomeFollow.create(S.HomeRoom.build({ outside: false }));
function probe({ w = 1280, h = 828, top = 0.1, bottom = 0.19, orbit = null } = {}) {
  const peaks = {};
  const max = (key, x, desc) => {
    if (!Number.isFinite(x)) throw Error('bad ' + desc);
    if (!peaks[key] || peaks[key][0] < x) peaks[key] = [x, desc];
  };
  let last;
  for (let i = 0; i <= 620; i++) {
    const f = i / 620,
      p = pose(f),
      s = { ...at(f), plan: false, orbit, followFrame: { top, bottom } };
    const view = S.HomeRender.camera(w, h, s, rig);
    const d = [p.stage, +f.toFixed(4)];
    max('fov', view.fov, d);
    max('min', -view.fov, d);
    max('near', -view.distance, d);
    if (last) {
      max('rate', Math.abs(view.fov - last.fov) * 20, d);
      max('eye', dx(view.eye, last.eye) * 20, d);
    }
    last = view;

    const { root, y } = p.gait;
    for (const foot of p.gait.feet) {
      const head = M.add(
        [root.x, y, 0],
        M.apply(p.skull || [0, 0.684, -0.022], M.basis(root.chest, root.bend, -root.lean)),
      );
      const ankle = foot.ankle.slice();
      ankle[2] -= 0.164;
      ankle[1] -= 0.095;
      const { elbow, wrist, tip } = B.arm(p, foot, shoulder(p, foot));
      for (const [v, b] of [
        [head, 0.137],
        [wrist, 0.049],
        [elbow, 0.081],
        [tip, 0.039],
        ...(p.quilt > 0.05
          ? []
          : [
              [ankle, 0],
              [foot.knee, 0.059],
            ]),
      ]) {
        const a = view.project(pp(p, v));
        if (!a) throw Error('invisible ' + d);
        const r = (b * view.projection[5] * 0.5) / a[2];
        max('top', top - a[1] / h + r, d);
        max('btm', a[1] / h + bottom - 1 + r, d);
        max('x', Math.abs(a[0] / w - 0.5) + (r * h) / w - 0.5, d);
      }
    }
  }
  for (const name of ['top', 'btm', 'x']) assert(peaks[name][0] < 0, JSON.stringify(peaks));
  assert(
    peaks.fov[0] < 2.2 &&
      peaks.near[0] < -1.4 &&
      peaks.eye[0] < 2.65 &&
      peaks.rate[0] < 2.4 &&
      peaks.min[0] < -0.48,
  );
}
probe();
probe({ w: 401, h: 874, top: 0.163, bottom: 0.218 });
probe({ w: 868, h: 411, top: 0.17, bottom: 0.346 });
