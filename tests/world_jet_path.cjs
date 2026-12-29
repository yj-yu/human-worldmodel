'use strict';
const assert = require('node:assert/strict');
for (const mod of 'math atlas_data atlas_details skin_model atlas_renderer urinary_data food_data foods dynamics urinary urinary_render body jet_clock jet_trigone jet_path jet_mesh jet_render'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const S = globalThis.HWMStudio,
  { Urinary: U, JetPath: P, JetMesh: M, Jets: J, Dynamics: D, Foods: F } = S;
const V = S.Math.Vec3;
const near = (a, b, t = 1e-7) => assert(Math.abs(a - b) < t, a + ' vs ' + b);
const person = {
  mass: 71.92,
  height: 175,
  hr: 57.31,
  glucose: 88.9,
  fitness: 44,
  flow: 3.7,
  renal: D.kidney(),
};
const pie = D.makeEvent('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const r = D.metabolism(D.plan(person, [pie, D.makeEvent('void', 80)], 135)).renal;
const day = J.create(r);

const original = U.anatomy().map((m) => m.xyz.slice());
const row = U.reference(),
  base = P.reference();
for (const side of ['left', 'right']) {
  const source = base[side],
    isLeft = side === 'left';
  assert.equal(source.row.part.key, isLeft ? 'FJ3144' : 'FJ3146');
  assert.equal(source.points.length, isLeft ? 177 : 161);
  assert.equal(P.slice(source.row, source.top + 1), null);
  for (let i = 0; i < source.points.length; i += 13) {
    const p = source.points[i],
      section = P.slice(source.row, p[1]);
    assert.ok(V.distance(p, section.point) < 0.35);
    assert.ok(p[0] > 0 === isLeft);
    assert.ok(source.radii[i] > 1 && source.radii[i] < 4);
  }
  const { index, weights } = source.mark;
  near(
    weights.reduce((a, b) => a + b),
    1,
  );
  assert.ok(weights.every((x) => x >= 0 && x <= 1));

  for (const volume of [0, 40, 80, 164, 338, 550, 690]) {
    const state = U.shape(row, volume),
      path = P.bind(source, state);
    if (volume === 164) near(path.length, isLeft ? 262.47 : 248.245, 0.01);
    assert.ok(path.length > 215 && path.length < 305);
    assert.ok(path.arc.every((x, i) => !i || (x > path.arc[i - 1] && x - path.arc[i - 1] < 10)));
    near(V.distance(path.locate(1).p, path.outlet), 0);
    near(V.distance(path.locate(0).p, source.points[0]), 0);
    assert.ok(path.outlet[2] < state.center[2]);
    for (const inner of [false, true]) {
      const xyz = U.shell(row, state, inner);
      const target = inner ? path.outlet : path.outer;
      const { index, weights } = inner ? path.seat : source.mark;
      near(
        weights.reduce((a, b) => a + b),
        1,
      );
      assert.ok(weights.every((x) => x >= -1e-9 && x <= 1 + 1e-9));
      for (let k = 0; k < 3; k++)
        near(
          target[k],
          weights.reduce((a, w, j) => a + w * xyz[row.faces[index + j] * 3 + k], 0),
        );
    }
    near(V.distance(path.outlet, path.neck), 25, 2e-5);
    assert.ok(path.outlet[1] < state.center[1] && path.outlet[1] > path.neck[1]);
    assert.ok(path.join > 0.6 && path.join < 0.89);
    assert.ok(V.dot(path.inward, V.sub(state.center, path.outlet, [])) > 10);
    near(V.distance(path.locate(path.join).p, path.outer), 0);
    let prev;
    for (let i = 0; i <= 300; i++) {
      const u = i / 300;
      const { t, b, c, p } = path.section(u);
      near(V.dot(c, t), 0);
      near(V.dot(t, b), 0);
      near(V.dot(b, c), 0);
      near(V.length(c), 1);
      assert.ok(!prev || V.dot(prev, c) > 0.68);
      prev = c;
      const cam = S.JetRender.camera({ state, [side]: path }, 517, 702, S.JetRender.home('tube'), side, u);
      near(cam.project(p)[0], 258.5);
      near(cam.project(p)[1], 351);
      assert.ok(cam.project(V.add(t, p, []))[1] > 370);
    }
    for (let j = 0; j < source.points.length; j++) {
      const u = path.fraction(source.points[j][1]);
      near(V.distance(path.locate(u).p, path.points[j]), 0);
    }
  }
}
function inspect(rows) {
  let n = 0;
  for (const item of rows) {
    const { xyz, faces, normal, cut, light, pulse } = item;
    assert.ok(xyz.length === normal.length && faces.length % 3 === 0);
    assert.ok(xyz.every(Number.isFinite) && normal.every(Number.isFinite));
    for (const v of [light, pulse, cut])
      if (v) assert(v.length * 3 === xyz.length && v.every(Number.isFinite));
    assert.ok(faces.every((x) => x * 3 < xyz.length));
    n += faces.length / 3;
  }
  return n;
}
const snapshot = M.create(day, day.at(4800));
const full = snapshot.layers('whole');
const count = inspect(full);
assert.ok(count > 85000);
assert.equal(new Set(full.map((x) => x.id)).size, 48);
assert.ok(snapshot.layers('whole', 'left', false).every((x) => ![0, 3].includes(x.kind)));
const view = snapshot.layers('outlet');
inspect(view);
assert.ok(view.some((x) => x.kind === 9 && x.side === 'left'));
assert.ok(!view.some((x) => x.kind === 9 && x.side === 'right'));
assert.equal(view.filter((x) => x.kind === 12).length, 2);
assert.equal(full.filter((x) => x.kind === 13).length, 2);
for (let volume = 40; volume <= 550; volume += 1) {
  const s = U.shape(row, volume);
  const [a, b] = [true, false].map((left) => S.JetTrigone.seat(s, left));
  for (const x of [a, b]) near(V.distance(x.neck, x.outlet), 25, 2e-5);
  const span = V.distance(a.outlet, b.outlet);
  assert.ok(span >= 26 && span <= 28);
}
const quiet = M.create(day, day.at(4806));
assert.ok(!quiet.layers('outlet').some((x) => x.kind === 9));
const empty = M.create(day, day.at(4800), { after: true });
assert.equal(empty.state.shown, 40);
assert.equal(empty.state.volume, 0);
assert.equal(snapshot.state.shown, snapshot.state.volume);
const wave = M.create(day, day.at(4762.5));
const tag = M.create(day, day.at(4762.5), { glucose: true });
for (const side of ['left', 'right']) {
  inspect(wave.layers('tube', side));
  for (const p of wave.f[side].active) {
    const a = M.signal(wave, side, p.center),
      b = M.signal(tag, side, p.center);
    near(a.strength, 1);
    near(b.cue, p.pulse.mgDl / (p.pulse.mgDl + 5));
    near(a.scale, b.scale);
    assert.ok(b.cue > 0 && b.cue < a.cue);
  }
}
assert.ok(wave.layers('whole').some((x) => x.kind === 2 && x.pulse.some((p) => p > 0.8)));
U.anatomy().forEach((m, i) => assert.deepEqual(m.xyz, original[i]));
console.log('Surfaces', count, 'triangles, two attached centres, mass-independent display limits');
