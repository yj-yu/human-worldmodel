'use strict';
const assert = require('node:assert/strict');
for (const k of 'kidney_data kidney kidney_time_data kidney_time kidney_late_data kidney_late kidney_camera kidney_color kidney_density kidney_raster kidney_shaders kidney_gl'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const S = globalThis.HWMStudio,
  K = S.Kidney,
  C = S.KidneyCamera;

async function main() {
  const t = await K.prepare();
  const d = t.display,
    spine = C.build(d);
  const { chains, xyz, offsets } = spine;
  const cam = C.project(C.start(), 460, 440);
  const vertices = new Float32Array(xyz.length);
  cam.all(xyz, vertices);
  assert.equal(d.paths, 59520);
  assert.equal(d.dots, 101741);
  assert(vertices.every(Number.isFinite));
  let longest = 0;
  for (let i = 0; i < d.paths; i++) {
    assert.equal(chains[offsets[i]], i ? d.parent[i] : d.size);
    assert.equal(chains[offsets[i + 1] - 1], i);
    const a = C.point(vertices, i),
      b = cam.position(...C.point(xyz, i));
    assert(a.every((v, k) => Math.abs(v - b[k]) < 1e-3));
    assert(spine.center(i).every(Number.isFinite));
    longest = Math.max(longest, offsets[i + 1] - offsets[i]);
  }
  assert(longest > 10);
  const surface = S.KidneyDensity.build(d);
  const { indices, normals } = surface;
  assert(indices.length > 100000);
  assert(normals.every(Number.isFinite));
  const counts = new Map();
  for (let i = 0; i < indices.length; i++) {
    const a = indices[i],
      b = indices[i % 3 === 2 ? i - 2 : i + 1];
    assert(a !== b && a < normals.length / 3);
    const key = Math.min(a, b) * normals.length + Math.max(a, b);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  assert([...counts.values()].every((n) => n === 2));
  // One outer and two interior components at the fixed density threshold.
  const links = new Int32Array(normals.length / 3);
  for (let i = 0; i < links.length; i++) links[i] = i;
  function root(a) {
    while (a !== links[a]) {
      links[a] = links[links[a]];
      a = links[a];
    }
    return a;
  }
  for (let i = 0; i < indices.length; i++) {
    const a = root(indices[i]),
      b = root(indices[i % 3 === 2 ? i - 2 : i + 1]);
    links[a] = b;
  }
  const components = new Set(links.map(root));
  assert.equal(components.size, 3);
  assert.equal(normals.length / 3 - counts.size + indices.length / 3, 2 * components.size);
  const f = K.solve(t, { selected: 2, scale: 0.5 }),
    flags = C.territory(t, 2);
  assert.equal(flags[0], 1);
  assert.equal(flags[2], 2);
  assert.equal(flags.filter((x) => x === 2).length, 1);
  let affected = 0;
  for (let i = 0; i < t.n; i++) if (flags[i] >= 2) affected += t.hidden[i];
  assert.equal(t.count[2], affected);
  const colors = new Float32Array(d.size * 3);
  for (const mode of Object.keys(S.KidneyColor.ramps)) {
    const ui = { layer: 'all', mode, plasma: 0.55 };
    S.KidneyColor.color(t, f, ui, flags, colors);
    assert(colors.every((x) => x >= 0 && x <= 255));
    S.KidneyColor.color(t, f, { ...ui, isolate: true }, flags, colors);
    for (let i = 0; i < d.size; i++) assert.equal(colors[3 * i] >= 0, !!flags[d.owner[i]]);
  }
  const packet = await S.KidneyLate.prepare(t);
  const clock = S.KidneyTime.clock(t, packet, f);
  const saved = t.baseField.flow.slice();
  let pixels;
  const ctx = {
    createImageData(w, h) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
    putImageData(image) {
      assert.equal(image.width, canvas.width);
      assert.equal(image.height, canvas.height);
      pixels = image.data.slice();
    },
  };
  const canvas = {
    getContext(type) {
      return type === '2d' ? ctx : null;
    },
  };
  assert.equal(S.KidneyGL.create(canvas, t, spine, surface), null);
  const engine = S.KidneyRaster.create(canvas, t, spine, surface);
  const ui = { mode: 'artery', layer: 'all', cut: 0, shell: 0.9 };
  engine.draw(cam, ui, f, flags, false, clock, 0.112);
  const early = pixels;
  function probe(x, y, r) {
    const keys = new Set();
    engine.hits(x, y, r, (id, a, b) => {
      assert(id >= 0 && id < d.size && Math.abs(x - a) <= r && Math.abs(y - b) <= r);
      keys.add(id);
    });
    return keys;
  }
  const [x, y] = cam.position(...C.point(xyz, d.size)).map(Math.round);
  assert(probe(x, y, 1).has(0));
  assert.equal(probe(-4, 5, 1).size, 0);
  const hits = probe(230, 220, 230);
  assert(hits.size > 20000);
  assert([...hits].some((i) => i > d.paths));
  engine.play(0.22);
  const later = pixels;
  assert(later.filter((v, i) => v !== early[i]).length > 25000);
  engine.play(0.112);
  assert.deepEqual(early, pixels);
  const preview = C.project(C.start(), 193, 183);
  engine.draw(preview, ui, f, flags, true, clock, 0.3);
  assert.equal(pixels.length, 4 * 193 * 183);
  engine.play(0.5);
  engine.draw(cam, ui, f, flags, false, clock, 0.22);
  assert.deepEqual(pixels, later);
  engine.draw(cam, { ...ui, cut: 48, layer: 'arteries', mode: 'pressure' }, f, flags, false);
  const section = probe(230, 220, 230);
  assert(section.size > 300);
  assert([...section].every((i) => i < d.paths));
  assert(!section.has(0));
  assert.deepEqual(saved, t.baseField.flow);
  engine.dispose();
  assert.equal(canvas.width, 1);
  console.log(
    JSON.stringify({ paths: d.paths, triangles: indices.length / 3, hits: hits.size, section: section.size }),
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
