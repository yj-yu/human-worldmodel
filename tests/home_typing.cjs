'use strict';
// A typed desk note uses only the readings available when sitting down.
// The visual clock is independent of the number of minutes on the visit.
const assert = require('node:assert/strict');
for (const mod of `math food_data foods dynamics session home_map home_sun home_day home_air home_hob
 home_mesh home_room home_serving home_typing home_typing_rig home_typing_skin home_avatar home_clip
 home_cup home_kitchen home_jaw walkway_motion home_gait home_sneaker home_tray home_actor home_follow home_render
 home_screen home_player`.split(/\s+/))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const { HWMStudio } = globalThis;
const {
  HomeTyping: K,
  HomeTypingRig: R,
  HomeTypingSkin: Skin,
  HomeDay: H,
  HomeMap: M,
  HomeClip: C,
  HomeMesh: G,
  HomeActor: A,
} = HWMStudio;
const letters = K.keys.map((k) => k.ch).join('');
assert.equal(letters, '1234567890qwertyuiopasdfghjkl;zxcvbnm,./ ');
assert.equal(K.keys.length, 61);
for (const s of ['', '    ', '~', 'aa\n', 'action?', null, 'a'.repeat(65)])
  assert.throws(() => K.schedule(s), /homeTyping/);
assert.throws(() => K.schedule('hello', 'auto'), /homeTyping/);
const at = H.wait(H.initial(), 11);
const duration = 10;
const desk = H.use(at, M.stations.desk[0], 'desk', { kind: 'rest', duration });
const cfg = C.config(desk, desk.log.at(-1));
const note = cfg.typing;
assert.equal(
  note.text,
  'pulse ' + Math.round(H.value(at, 'hr')) + ' glucose ' + Math.round(H.value(at, 'glucose')),
);
assert.equal(C.clock(cfg).seconds, note.ms / 1000);
assert.equal(desk.at, 21);
const suffix = structuredClone(desk);
for (const v of Object.values(suffix.run.data)) if (v?.fill) v.fill(NaN, 12);
assert.deepEqual(C.config(suffix, suffix.log.at(-1)).typing, note);
assert.equal(K.state(note, -1).typed, '');
assert.equal(K.state(note, 1.2).typed, note.text);
assert.deepEqual(K.hits(note, 0.6, 0.12), []);
assert.deepEqual([...K.hits(note, 0, 0.3), ...K.hits(note, 0.3, 1)], note.strokes);
const clip = K.schedule(letters + 'hello');
const wide = K.schedule(letters, 'slow'),
  fast = K.schedule(letters, 'fast');
assert(wide.ms > clip.ms && clip.ms > fast.ms);
// Equal keys and equal fingers lift before pressing again. Each stroke
// has one electrical onset and release, including the first and last.
for (const pace of [clip, wide, fast]) {
  for (const [i, s] of pace.strokes.entries()) {
    for (const [ms, down] of [
      [s.down - 0.01, false],
      [s.down + 0.01, true],
      [s.up - 0.01, true],
      [s.up + 0.01, false],
    ]) {
      const k = K.state(pace, ms / pace.ms);
      assert.equal(k.held.includes(s), down);
      if (ms <= s.down + 0.02) assert.equal(k.count, ms < s.down ? i : i + 1);
      else assert.equal(k.count, pace.strokes.filter((stroke) => stroke.down <= ms).length);
      assert.equal(k.typed, pace.text.slice(0, k.count));
    }
    assert(Math.abs(s.down - s.up + K.speeds[pace.pace][1] * (s.key.ch === ' ' ? 1.06 : 1)) < 1e-7);
  }
  for (const list of pace.hands)
    for (let i = 1; i < list.length; i++) assert(list[i - 1].up + 26 < list[i].down);
}
function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
for (let ms = 0; ms < fast.ms; ms += 7) {
  const hands = K.pose(fast, ms / fast.ms).hands;
  for (const { digits } of hands)
    for (const [i, d] of digits.entries()) {
      const points = d.points;
      assert(d.gap > 0);
      for (let j = 1; j < 4; j++)
        assert(Math.abs(distance(points[j - 1], points[j]) - K.phalanges[i][j - 1]) < 0.00001);
    }
}
const idle = R.keycaps();
for (const s of clip.strokes) {
  const m = K.pose(clip, (s.down + 32) / clip.ms);
  const on = m.hands[Number(s.finger > 0)],
    slot = Math.abs(s.finger);
  const active = on.digits[slot - 1];
  assert.equal(active.press, 1);
  const [x, , z] = active.points.at(-1);
  assert(Math.abs(x - s.key.x) < s.key.width / 2 && Math.abs(z - s.key.z) < 8);
  const moved = R.keycaps(m);
  assert.equal(idle.length, moved.length);
  const diff = moved.findIndex((v, i) => v !== idle[i]);
  assert(diff >= 0);
  assert(Math.abs(idle[diff].points[1] - moved[diff].points[1] - 0.003) < 1e-7);
  for (const coarse of [false, true]) {
    const hand = G.create();
    Skin.draw(hand, on, coarse);
    const surfaces = hand.patches.filter((p) => p.m === G.Mat.skin);
    assert.equal(surfaces.length, 6);
    assert.equal(hand.patches.filter((p) => p.m === G.Mat.nail).length, 10);
    let nearest = Infinity;
    for (const [i, { points: p }] of surfaces.entries())
      for (let j = 0; j < p.length; j += 6) {
        const x = p[j] * 1000,
          y = p[j + 1] * 1000,
          z = p[j + 2] * 1000;
        assert(Math.abs(Math.hypot(p[j + 3], p[j + 4], p[j + 5]) - 1) < 1e-5);
        if (y > K.top + 1) continue;
        const below = K.keys.find((k) => Math.abs(x - k.x) < k.width / 2 - 0.4 && Math.abs(z - k.z) < 8.4);
        if (!below) continue;
        const clearance = y - K.top + (below === s.key ? K.travel : 0);
        assert(clearance >= -0.001, s.key.ch + ' would pass through ' + below.ch);
        if (i === slot && below === s.key) nearest = Math.min(nearest, clearance);
      }
    assert(nearest < 0.05, s.key.ch + ' hovers ' + nearest + ' mm above cap');
    // Match the two adjacent loops at the web between each pair of fingers.
    const fingers = surfaces.slice(2);
    if (on.side < 0) fingers.reverse();
    for (let i = 1; i < fingers.length; i++) {
      const a = fingers[i - 1],
        b = fingers[i];
      for (const [u, v] of [
        [a.nx / 2 - 1, 1],
        [a.nx / 2, 0],
        [a.nx / 2 + 1, a.nx - 1],
      ])
        assert.deepEqual(a.points.slice(6 * u, 6 * u + 6), b.points.slice(6 * v, 6 * v + 6));
    }
  }
}
const player = HWMStudio.HomePlayer.initial();
for (const plan of [false, true]) {
  const scene = { ...player, plan, action: { ...cfg, phase: 0.36 } };
  const initial = A.build(scene);
  assert(initial.filter((p) => p.m === G.Mat.nail).length >= 20);
  A.build({ ...scene, action: { ...cfg, phase: 0.885 } });
  assert.deepEqual(A.build(scene), initial);
}
const rig = HWMStudio.HomeFollow.create(HWMStudio.HomeRoom.build({ outside: false }));
for (const [w, h] of [
  [320, 568],
  [390, 844],
  [740, 380],
  [1440, 900],
]) {
  const state = {
    ...player,
    ...A.seat('desk', 'rest'),
    follow: true,
    action: { ...cfg, phase: 0.36 },
    orbit: { azimuth: 0, tilt: 0, zoom: 1 },
  };
  const camera = HWMStudio.HomeRender.camera(w, h, state, rig);
  assert(camera.detail && camera.eye[0] > 4.4 && camera.eye[1] > 0.99);
}
