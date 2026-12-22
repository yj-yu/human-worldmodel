'use strict';
// Validate registration, UI identity and clocks without a GPU.
const assert = require('node:assert/strict');
for (const mod of `math atlas_data atlas_details skin_model world_data atlas_renderer body
 food_data foods dynamics session meal_model pathway urinary_data urinary gastric pathway_mesh
 lv_data lv breath_data lung_model home_breath home_cycle home_inside home_map home_mesh home_room home_day home_sun home_air
 walkway_motion home_footsteps home_gait home_sneaker chair_motion home_chair home_cup home_serving home_kitchen
 home_pantry home_tray home_avatar home_reach home_wash home_dishes home_actor home_player
 home_follow home_render home_section home_section_view`.split(/\s+/))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const {
  HomeMesh: M,
  HomeMap: map,
  HomeFollow: F,
  HomeRoom: R,
  HomeRender: Render,
  HomePlayer: P,
  HomeActor: A,
  HomeSection: Q,
  Body: B,
  HomeSectionView: UI,
  HomeDay: D,
  HomeBreath: L,
  Pathway: flow,
} = globalThis.HWMStudio;
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
function equal(a, b) {
  a.forEach((v, i) => near(v, b[i]));
}
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// Preserve anatomical left and anterior under the actor's convention.
equal(Q.point(I, [0.03, 1, 0.06]), [-0.03, 1 - Q.anchor, -0.06]);
const { layers, groups } = Q.anatomy();
assert.equal(groups.flat().length, 621);
assert.equal(new Set(groups.flat()).size, 621);
assert.equal(
  layers.reduce((s, l) => s + l.indices.length / 3, 0),
  335339,
);
// The optional software cache may replay only the two moving kinds.
// Account for every index once, including the alternating ventricular
// and arterial runs within layer seven.
let movingTriangles = 0;
for (const layer of layers) {
  const { vertices, indices } = layer;
  const ranges = Q.motionRanges(layer);
  const visited = new Uint8Array(indices.length);
  for (const [path, runs] of ranges.entries()) {
    for (const [first, length] of runs) {
      assert(length > 0 && length % 3 === 0 && first % 3 === 0);
      for (let i = first; i < first + length; i++) {
        assert(!visited[i]);
        visited[i] = 1;
        const k = Math.floor(vertices[12 * indices[i] + 10] / 4096);
        assert.equal(path, Number(k === 6 || k === 7));
      }
      if (path) movingTriangles += length / 3;
    }
  }
  assert(visited.every(Boolean));
}
assert.equal(movingTriangles, 79554);
const parts = new Set();
for (let mode = 0; mode < Q.sets.length; mode++) {
  const inMode = Q.catalog(mode);
  for (const [i, list] of inMode) {
    const v = layers[i].vertices;
    const ids = new Set();
    for (let k = 10; k < v.length; k += 12) ids.add(v[k] % 4096);
    for (const p of list) {
      assert(ids.has(p.id));
      assert.equal(B.anatomy().byId[p.id], p);
      assert(p.ko && p.name);
      assert(Q.center(mode, p.id).every(Number.isFinite));
      parts.add(p.key);
    }
  }
  for (const eye of [
    [0, 0, -1],
    [0.1, 0.2, 1],
    [1, 0.33, 0.5],
    [-1, 0.49, -1],
  ]) {
    const samples = [0, 1, 25, 50, 90, 100].map((percent) => Q.plane(I, eye, mode, percent)[3]);
    assert(samples.every(Number.isFinite));
    assert(samples.every((x, i) => !i || x < samples[i - 1]));
  }
}
assert.equal(parts.size, 617); // Four upper cervical surfaces are outside the trunk.
const has = (mode, key) => Q.catalog(mode).some(([, rows]) => rows.some((p) => p.key === key));
assert(has(0, 'FJ2428') && has(2, 'FJ2428') && !has(3, 'FJ2428'));
assert(has(1, 'lung-right-upper') && !has(2, 'lung-right-upper'));
assert(has(3, 'FJ2564') && has(4, 'FJ3149') && !has(5, 'FJ2564'));
const portal = groups[7].filter((p) => p.group === 'portal' || p.group.startsWith('hepatic'));
assert(portal.length > 0);
for (const { key } of portal) {
  assert(!has(1, key) && !has(4, key));
  assert.equal(has(0, key), has(2, key));
}
const rig = F.create(R.build());
const actions = [
  null,
  { id: 'sofa', kind: 'rest', facing: Math.PI / 2 },
  { id: 'table', kind: 'meal', foods: ['pie'] },
  { id: 'sink', kind: 'dishes' },
  { id: 'sink', kind: 'water', water: 300 },
  { id: 'desk', kind: 'stress' },
  { id: 'basin', kind: 'wash' },
  { id: 'bike', kind: 'ergometer', rpm: 70 },
  { id: 'bed', kind: 'rest' },
  { id: 'bed', kind: 'asleep' },
];
const phase = [0, 0.09, 0.4, 0.61, 0.95, 1];
let rows = 0;
for (const action of actions)
  for (const coarse of [false, true])
    for (const t of phase) {
      const place = action ? map.stations[action.id][0] : map.spawn;
      const a = action ? { ...action, phase: t } : null;
      const s = {
        ...P.initial(),
        p: place,
        heading: -1.163,
        walking: !a && t !== 0,
        phase: t * 6.28,
        action: a,
        follow: true,
        coarse,
        section: {
          mode: 0,
          azimuth: 0,
          tilt: 0,
          zoom: 1,
          frame: { top: 86, left: 288, right: 288, bottom: 123 },
        },
      };
      const saved = JSON.stringify(s);
      const placement = {};
      const patches = A.build({ ...s, plan: true, section: placement });
      const ranges = Q.indices(patches),
        { matrix } = placement;
      assert(matrix?.every(Number.isFinite));
      // Check the posed frame is orthonormal and right-handed.
      const m = (i) => Array.from(matrix.slice(i, i + 3));
      equal(M.cross(m(0), m(4)), m(8));
      for (const i of [0, 4, 8]) near(Math.hypot(...m(i)), 1);
      assert(ranges.length && ranges.every(([i, n]) => n > 0 && i % 3 === 0 && n % 3 === 0));
      assert(patches.some((p) => p.section));
      assert(!patches.some((p) => p.section && p.m === M.Mat.nail));
      let at = 0;
      for (const p of patches) {
        assert.equal(
          !!p.section,
          ranges.some(([first, n]) => at >= first && at < first + n),
        );
        at += p.nx * p.ny * 6;
      }
      for (const mode of [0, 1, 3, 4, 5]) {
        s.section.mode = mode;
        const view = Render.camera(1440, 900, s, rig);
        assert(view.body && view.detail && view.distance > 0.4);
        const pt = view.project(view.pivot);
        near(pt[0], 720, 0.01);
        near(pt[1], (86 + 900 - 123) / 2, 0.01);
        if (a?.kind !== 'asleep') {
          const expected = Q.point(matrix, [
            0,
            Q.anchor + M.sub(view.pivot, m(12)).reduce((total, d, j) => total + d * matrix[4 + j], 0),
            0,
          ]);
          equal(expected, view.pivot);
        }
      }
      s.section.mode = 0;
      assert.equal(JSON.stringify(s), saved);
      rows++;
    }
assert.equal(rows, 120);

// Keep the physical tray in front of the overlay and out of its mask.
for (const coarse of [false, true]) {
  const shades = new Float32Array(24);
  const scene = { ...P.initial(), plan: true, walking: true, phase: 0.47, coarse, shades, tray: ['pie'] };
  const bare = A.build({ ...scene, tray: null });
  const service = A.build(scene);
  assert(shades[3] > 0.02 && service.length > bare.length);
  const exposure = {};
  const overlay = A.build({ ...scene, section: exposure });
  // Avoid materialising an enormous typed-array diff if an index changes.
  assert(require('node:util').isDeepStrictEqual(M.arrays(overlay), M.arrays(service)));
  const first = overlay.findIndex((p) => p.section);
  const trayPatches = M.create(undefined, coarse);
  const tray = globalThis.HWMStudio.HomeTray;
  tray.carry(trayPatches, ['pie'], tray.pose(scene.phase, true));
  assert(first >= trayPatches.patches.length);
}

// Scrub backwards across an exercise, a mixed meal and a void. The
// organ numbers come from the displayed minute of the shared ledger.
const { Foods: food, HomeInside: inside } = globalThis.HWMStudio;
let day = D.initial();
for (const [id, event] of [
  ['table', { kind: 'meal', ...food.meal([food.entry('pie', 12)], 20) }],
  ['sink', { kind: 'water', amount: 300, duration: 1 }],
  ['bike', { kind: 'ergometer', amount: 100, duration: 10 }],
  ['sofa', { kind: 'rest', duration: 30 }],
  ['toilet', { kind: 'void', amount: 100 }],
])
  day = D.use(day, map.stations[id][0], id, event);
const data = day.run.data;
const original = JSON.stringify(day);
const ledger = flow.ledger(day.run);
const track = L.track(data.hr, 21, 10, 2.8);
assert.equal(data.hr.length, data.stroke.length);
for (const at of [day.at, 25, 0, 13, 29, 21, 61, 9, day.at]) {
  const shown = { ...day, at };
  for (const m of [0, 1, 2, 3, 4, 5]) {
    const values = UI.readings(shown, ledger, m);
    assert(values.every(([, ko, en, q]) => ko && en && (q === null || Number.isFinite(q))));
    const measure = (id) => values.find((p) => p[0] === id)[3];
    if (m === 2) near(measure('stroke'), data.stroke[at]);
    if (m === 4) {
      const vol = ledger.renal.volume[at],
        glucose = ledger.renal.mass[at];
      near(measure('volume'), vol);
      if (vol) near(measure('bladder'), (100 * glucose) / vol);
      else assert.equal(measure('bladder'), null);
    }
    if (m === 3) assert.deepEqual(values, inside.atTime(shown, ledger, 1).measures);
    if (m === 0 || m === 1 || m === 2) near(measure('hr'), data.hr[at]);
  }
}
const seen = [];
for (const t of [0.25, 0.51, 0.75, 0.91, 0.25]) {
  const at = 21 + Math.floor(10 * t);
  const beat = track(t, at);
  const { air, pump } = Q.sample(data, at, { fraction: t }, beat.turns);
  near(pump, B.wave(beat.turns));
  assert(air >= 0 && air <= 1);
  seen.push([air, pump]);
}
assert.deepEqual(seen[0], seen[4]);
assert.notDeepEqual(seen[0], seen[1]);
// One locally slowed breath uses the held minute's rate, volume and
// cardiac phase. It must coincide with the ordinary action at the
// source frame even if a visual breath straddles the clip origin.
const C = globalThis.HWMStudio.HomeCycle;
for (const at of [0, 20, 21, 26, 31, 40]) {
  for (const u of [0, 0.1, 0.55, 0.88, 1]) {
    const time = { turns: 3.85 * u, elapsed: u * 15 };
    const beats = u * 16.8;
    const body = L.read(data, at, time);
    const clip = C.segment(body, beats, data.hr[at]);
    near(clip.span, data.hr[at] / data.breaths[at]);
    near(clip.cycle.seconds, 60 / data.breaths[at]);
    near(clip.at(1).beats - clip.at(0).beats, clip.span);
    const now = clip.at(body.phase);
    near(now.beats, beats);
    near(now.motion.volume, body.volume);
    near(now.motion.flow, body.flow);
    assert.equal(now.motion.lid, body.lid);
    near(clip.at(0).motion.volume, 0);
    near(clip.at(clip.cycle.inspiratory).motion.volume, data.tidal[at]);
    near(clip.at(1).motion.volume, 0);
    const [air, heart] = C.traces(clip);
    for (const svg of [air, heart]) assert.match(svg, /^M[0-9,. ]+$/);
    for (const f of [0, 0.25, 0.41, 0.7, 1, 0.25]) {
      const q = clip.at(f);
      const state = Q.sample(data, at, q.motion, q.beats);
      near(state.pump, B.wave(q.beats));
      assert(state.pump >= 0 && state.pump <= 1);
      assert(q.motion.volume <= data.tidal[at] + 1e-6);
    }
  }
}
const watch = C.cursor();
assert.equal(watch.advance(300, 4), null);
watch.toggle();
near(watch.advance(450, 4), 0);
near(watch.advance(1450, 4), 0.25);
watch.slow();
near(watch.advance(1500, 4), 0.25);
near(watch.advance(5500, 4), 0.5);
watch.toggle();
near(watch.advance(7500, 4), 0.5);
watch.seek(0.86);
near(watch.advance(9000, 4), 0.86);
watch.toggle();
near(watch.advance(19000, 4), 0.86);
near(watch.advance(24000, 4), 1);
assert(!watch.playing);
watch.toggle();
near(watch.advance(27000, 4), 0);
watch.hold();
near(watch.advance(30000, 4), 0);
watch.clear();
assert.equal(watch.phase, null);
assert.equal(JSON.stringify(day), original);
