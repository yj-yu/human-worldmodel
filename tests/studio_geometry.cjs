// Run with Node via test_studio_explorer.py. No DOM or GPU required.
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const dir = path.resolve(__dirname, '../src/human_worldmodel/studio3d/assets');

for (const file of ['math', 'atlas_data', 'atlas_details', 'atlas_artwork', 'studio_locale', 'skin_model', 'atlas_renderer', 'anatomy_book']) {
  require(path.join(dir, 'hwm_' + file + '.js'));
}
const { AtlasData, AtlasRenderer, Skin, AnatomyBook, Math: math } = globalThis.HWMStudio;
const { decodeAtlas, refGroups, sectionTriangles } = AtlasRenderer;
const { REF_INDEX, MOTION_PARTS, FMA_INDEX } = AtlasData;

const fma = new Map();
let assignments = 0;
for (const [key, title, offsets] of FMA_INDEX) {
  assert.match(key, /^FMA\d+$/);
  assert.ok(!fma.has(key) && title && offsets.length);
  assert.ok(offsets.every(i => Number.isInteger(i) && i >= 0 && i < REF_INDEX.length));
  const members = offsets.map(i => REF_INDEX[i][0]);
  assert.equal(new Set(members).size, members.length);
  fma.set(key, members);
  assignments += members.length;
}
assert.equal(fma.size, 3432);
assert.equal(assignments, 46234);
assert.deepEqual(fma.get('FMA22559'), ['FJ1437M']);
assert.deepEqual(fma.get('FMA50454').sort(), ['FJ1655','FJ1713','FJ1713M','FJ1723','FJ1723M']);
assert.equal(fma.get('FMA7371').length, 56);

function checkGeometry(part, mesh) {
  const { start, vertex, n, m, id, key } = part;
  assert.ok(n >= 3 && m > 0, key);
  assert.ok(part.bounds.center.every(Number.isFinite), key);
  assert.ok(
    part.bounds.size.every((x) => x >= 0 && Number.isFinite(x)),
    key,
  );
  for (let i = start; i < start + m * 3; ++i) {
    const v = mesh.indices[i];
    assert.ok(v >= vertex && v < vertex + n, key + ' references a vertex from another part');
  }
  for (let v = vertex; v < vertex + n; ++v) {
    assert.equal(mesh.uvs[v * 2], id, key + ' picking ID');
    const light = mesh.uvs[v * 2 + 1];
    assert.ok(0 <= light && light <= 1, key);
  }
}

function checkAtlas(moving) {
  const atlas = decodeAtlas(moving);
  const keys = new Set();
  for (const [group, batch] of atlas.groups) {
    assert.ok(Object.hasOwn(refGroups, group), group);
    // Metadata must be usable before a large position or index buffer
    // exists. Accessing one group cannot decode the other groups.
    if (!moving) {
      assert.equal(typeof Object.getOwnPropertyDescriptor(batch, 'geometry').get, 'function');
      assert.ok(batch.parts.every(p => p.bounds.radius > 0));
    }
    const mesh = batch.geometry;
    assert.equal(batch.geometry, mesh);
    assert.equal(mesh.positions.length, 3 * batch.count);
    assert.equal(mesh.normals.length, mesh.positions.length);
    assert.equal(mesh.indices.length, 3 * batch.triangles);
    assert.ok(mesh.positions.every(Number.isFinite));
    assert.ok(mesh.normals.every(Number.isFinite));
    for (const part of batch.parts) {
      const [key, name, fma, scope] = REF_INDEX[part.id - 1];
      assert.deepEqual([part.key, part.name, part.fma, part.group], [key, name, fma, scope]);
      assert.ok(name && !keys.has(key), key);
      keys.add(key);
      checkGeometry(part, mesh);
      if (!moving) {
        const start = part.vertex * 3;
        const v = mesh.positions.subarray(start, start + part.n*3);
        assert.deepEqual(math.computeBounds(v), part.bounds, key);
      }
    }
  }
  assert.equal(keys.size, moving ? MOTION_PARTS.filter(([, f]) => f > 0).length : 2234);
  return atlas;
}

const ref = checkAtlas(false);
const reduced = checkAtlas(true);
assert.equal(REF_INDEX.length, 2234);
assert.equal(MOTION_PARTS.length, REF_INDEX.length);
const triangleCount = (atlas) => atlas.parts.reduce((n, p) => n + p.m, 0);
assert.ok(triangleCount(reduced) < triangleCount(ref) * 0.25);
assert.ok(triangleCount(ref) >= 9_340_190);
assert.ok(triangleCount(reduced) < 150_000);
assert.equal(ref.groups.get('pectorals').triangles, 20992);
// The 16-bit escape in the stream encodes a distance, not a vertex ID.
// The original skin has vertices on both sides of the 65,535 boundary.
const outerSkin = ref.groups.get('skin');
assert.equal(outerSkin.parts[0].key, 'FJ2810');
assert.equal(outerSkin.count, 101_691);
assert.equal(outerSkin.triangles, 203_382);
assert.ok(outerSkin.geometry.indices instanceof Uint32Array);
assert.ok(outerSkin.geometry.indices.includes(101_690));
for (const [name, count, triangles] of [['arteries', 281, 677_520], ['veins', 255, 840_362]]) {
  const batch = ref.groups.get(name);
  assert.equal(batch.parts.length, count);
  assert.equal(batch.triangles, triangles);
}

// The thin mesenteries and oral structures have their own precision.
// Bones, discs, the heart and brain must survive position quantization.
for (const [group, count, triangles] of [
  ['arm bones',64,340662], ['leg bones',64,323944], ['pelvis',2,75296],
  ['spine',25,297282], ['discs',23,54134], ['thorax',41,194110],
  ['heart',8,267136], ['valves',11,139112], ['chamber',4,27792],
  ['coronary',54,109392], ['cardiac vein',7,17544],
  ['brain',63,543952], ['white matter',10,285720], ['deep brain',16,170944],
  ['brainstem',8,56392], ['cerebellum',2,190800], ['ventricles',6,193520],
  ['meninges',1,21924],
]) {
  const batch = ref.groups.get(group);
  assert.equal(batch.parts.length, count);
  assert.equal(batch.triangles, triangles);
  const { positions:v, indices:ix } = batch.geometry;
  for (let i = 0; i < ix.length; i += 3) {
    const a=ix[i]*3, b=ix[i+1]*3, c=ix[i+2]*3;
    const x=v[b]-v[a], y=v[b+1]-v[a+1], z=v[b+2]-v[a+2];
    const dx=v[c]-v[a], dy=v[c+1]-v[a+1], dz=v[c+2]-v[a+2];
    assert.ok(y*dz!==z*dy || z*dx!==x*dz || x*dy!==y*dx, group);
  }
}
const discs = ref.groups.get('discs');
const fitted = AtlasRenderer.discCoordinates(discs);
assert.equal(fitted.length, discs.count*4);
for (const p of discs.parts) {
  const coords = fitted.subarray(p.vertex*4, (p.vertex+p.n)*4);
  for (const channel of [0,1,3]) {
    const values = coords.filter((_,i) => i%4===channel);
    assert.ok(Math.abs(Math.min(...values)+1)<1e-5 && Math.abs(Math.max(...values)-1)<1e-5);
  }
  for (let axis=0; axis<3; axis++) {
    const face=sectionTriangles(discs.geometry,[p],axis,p.bounds.center[axis]);
    const guide=AtlasRenderer.discCoordinates(discs,face);
    assert.ok(face.length && guide.length===face.length);
    assert.ok(guide.every((v,j) => j%4===2 ? v===0 : Math.abs(v)<1.0001));
  }
}
const digestive = ref.groups.get('digestive');
assert.equal(digestive.parts.length, 81);
assert.equal(digestive.triangles, 397_214);
assert.equal(new Set(digestive.parts.map(p => AtlasRenderer.partFinish(p)[3])).size, 16);
assert.equal(REF_INDEX.find(row => row[0] === 'FJ3396')[7], 10_000);
assert.equal(REF_INDEX.find(row => row[0] === 'FJ2814')[7], 40_000);
assert.equal(MOTION_PARTS.length, MOTION_PARTS.filter(row => row.length === 2).length);
for (const p of digestive.parts) {
  const { positions: v, indices } = digestive.geometry;
  const coat = AtlasRenderer.partFinish(p);
  assert.ok(coat[3] >= 20 && coat[3] <= 35);
  for (let t = p.start; t < p.start + 3 * p.m; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const x = v[b] - v[a], y = v[b+1] - v[a+1], z = v[b+2] - v[a+2];
    const u = v[c] - v[a], s = v[c+1] - v[a+1], w = v[c+2] - v[a+2];
    assert.ok(y*w !== z*s || z*u !== x*w || x*s !== y*u, p.key + ' collapsed during packing');
  }
}
// Count the pickable parts separately from their anatomical context. In
// particular, the atlas also contains overlapping pancreas representations.
const bowelSizes = {
  tract:[67,0,223748], abdomen:[79,0,364812], upper:[3,0,45648],
  stomach:[1,0,28960], gastric:[14,1,18544], small:[56,0,64232],
  jejunum:[23,0,24104], ileum:[31,0,31536], colon:[9,0,105372],
  bands:[3,3,44500], mesentery:[4,0,42914], mesenteric:[25,3,17680],
  pancreas:[2,0,24528], ducts:[3,2,6074], pancreatic:[18,2,14622],
  oral:[41,0,283644], mouth:[36,0,247324], tongue:[5,0,23264],
};
assert.deepEqual(Object.keys(AnatomyBook.gutModes).sort(), Object.keys(bowelSizes).sort());
for (const [mode, counts] of Object.entries(bowelSizes)) {
  const key = 'gut_' + mode;
  const view = AnatomyBook.gutStudy(key);
  assert.equal(AnatomyBook.gutModes[mode], view);
  const solid = ref.parts.filter(view.include);
  const guides = ref.parts.filter(p => view.guide?.(p));
  assert.deepEqual([solid.length, guides.length, solid.reduce((t,p) => t+p.m, 0)], counts, mode);
  assert.ok(guides.every(p => !view.include(p)));
  assert.ok(view.labels.every(k => solid.some(p => p.key === k)));
  assert.ok([...solid, ...guides].every(p => view.groups.includes(p.group) && !['FJ1895','FJ1896'].includes(p.key)));
  assert.ok(AnatomyBook.validStudy(key, 3, null) && !AnatomyBook.validStudy(key, 3, 'heart'));
  assert.ok(!AnatomyBook.validStudy(key, 2, null));
  assert.ok(AnatomyBook.gutView(key, .42).radius > AnatomyBook.gutView(key, 1.6).radius);
}
assert.equal(AnatomyBook.gutStudy('constructor'), null);
for (const name of ['oral','upper','stomach','small','colon','mesentery','pancreas','abdomen']) {
  assert.match(AtlasData.chapterImages['gut-' + name], /^data:image\/webp;base64,/);
}
const stomach = digestive.parts.find(p => p.key === 'FJ2564');
assert.equal(stomach.m, 28960);
for (let axis = 0; axis < 3; axis++) {
  const outlines = [];
  const cap = sectionTriangles(digestive.geometry, [stomach], axis, stomach.bounds.center[axis], outlines);
  assert.ok(cap.length && outlines.length === 1);
  const tile = AtlasRenderer.sectionField(cap, axis, outlines, .006);
  assert.ok(tile.coords.every(x => x >= 0 && x <= 1));
  assert.ok(tile.pixels.some(x => x < 30) && tile.pixels.some(x => x > 190 && x < 255));
}

assert.equal(ref.groups.get('liver').triangles, 137338);
// Every separated segment must have the same translation during a drag.
// Only use the inspection coordinates in the exploded view.
AtlasRenderer.layoutLiver(ref.groups, reduced.groups);
const segments = ref.groups.get('liver').parts;
assert.equal(segments.length, 10);
for (const entry of segments) {
  const other = reduced.parts.find((p) => p.key === entry.key);
  assert.deepEqual(entry.offset, other.offset);
  assert.equal(AtlasRenderer.partFinish(entry)[3], 7);
  assert.ok(entry.splitBounds.center.every(Number.isFinite));
  for (const piece of segments) {
    if (piece === entry) continue;
    assert.ok(entry.splitBounds.max.some((v, i) =>
      v < piece.splitBounds.min[i] || entry.splitBounds.min[i] > piece.splitBounds.max[i]));
    if (entry.fma === piece.fma) assert.equal(entry.segmentTint, piece.segmentTint);
  }
}
for (const [key, count] of Object.entries({
  'hepatic arteries': 20, 'hepatic veins': 17, portal: 19, 'renal arteries': 32, 'renal veins': 4,
})) {
  assert.equal(ref.groups.get(key).parts.length, count);
  assert.ok(AnatomyBook.GROUPS.vasculature_aorta_vc.includes(key));
  assert.equal(refGroups[key][0], 'vasculature');
}
// Classify by direction, including the pulmonary vessels and portal system.
const trees = ['arterial_tree', 'venous_tree'].map(AnatomyBook.vesselStudy);
for (const part of ref.parts) {
  const expected = refGroups[part.group][2] === 4 ? 1 : 0;
  assert.equal(trees.filter(tree => tree.include(part)).length, expected, part.key);
}
assert.ok(trees[0].include(ref.parts.find(p => p.key === 'FJ2966')));
assert.ok(trees[1].include(ref.parts.find(p => p.key === 'FJ2925')));
assert.ok(trees[1].include(ref.parts.find(p => p.key === 'FJ2404')));
for (const [i,count,faces] of [[0, 639, 1_089_292], [1, 395, 968_662]]) {
  const parts = ref.parts.filter(trees[i].include);
  assert.equal(parts.length, count);
  assert.equal(parts.reduce((acc,p) => acc + p.m, 0), faces);
}
assert.equal(Object.keys(AnatomyBook.vascularRegions).length, 6);
for (const key of Object.keys(AnatomyBook.vascularRegions)) {
  assert.match(AtlasData.chapterImages['vessels-' + key], /^data:image\/webp;base64,/);
  const pose = AnatomyBook.vascularView(key, .57);
  assert.ok(pose.target.every(Number.isFinite) && pose.radius > 0);
}
for (const key of ['FJ1780', 'FJ1828', 'FJ1758', 'FJ1806']) {
  assert.ok(REF_INDEX.find(row => row[0] === key)[7] >= 1024, key);
}
const arterial = ref.groups.get('cerebral arteries');
assert.equal(arterial.parts.length, 149);
assert.equal(arterial.triangles, 177838);
assert.ok(AnatomyBook.GROUPS.vasculature_aorta_vc.includes(arterial.group));
for (const atlas of [ref, reduced]) {
  const brain = atlas.groups.get('brain');
  const field = AtlasRenderer.vesselField(brain, ref.groups, ['cerebral arteries'], 0.00245);
  assert.equal(field.length, brain.count * 4);
  assert.ok(field.every((v) => v >= 0 && v <= 1));
  assert.ok(field.some((v) => v > 0.6));
  assert.ok(field.every((v, i) => i % 4 === 0 || v === 0));
  if (atlas === ref) {
    assert.deepEqual(AtlasRenderer.corticalWeights(brain), field);
    const roots = AtlasRenderer.corticalRoots(brain, field);
    assert.equal(roots.length, 2);
    for (const side of roots) {
      assert.ok(side.length >= 35);
      side.forEach(([x, y, strength], i) => {
        assert.ok(x*x + y*y < 94*94 && strength >= 0.306 && strength <= 1);
        for (const [a,b] of side.slice(0, i)) assert.ok((a-x)**2+(b-y)**2 >= 201);
      });
    }
    // Each hemisphere has its own texture channel, with a clear margin
    // for bilinear sampling around the outside of its equal-area chart.
    const vessels = AtlasRenderer.corticalVessels(brain, 512);
    assert.equal(vessels.length, 512*512*2);
    const ink = [0, 0];
    let different = 0;
    for (let i = 0; i < 512*512; i++) {
      const a=vessels[i*2], b=vessels[i*2+1];
      if (a || b) assert.ok((i%512-255.5)**2+((i>>9)-255.5)**2 < 240**2);
      ink[0]+=a;
      ink[1]+=b;
      if (a!==b) different++;
    }
    assert.ok(different > 15_000);
    assert.ok(ink.every(v => v > 350_000 && v < 3_000_000));
  }
}

// Valve frames follow each leaflet on the stationary and motion meshes.
// The local frame is an orthogonal transform, including the radial length.
for (const atlas of [ref, reduced]) {
  const batch = atlas.groups.get('valves');
  const weights = AtlasRenderer.valveCoordinates(batch);
  assert.equal(weights.length, batch.count * 4);
  assert.ok(weights.every(Number.isFinite));
  const codes = new Map();
  for (const p of batch.parts) {
    const code = AtlasRenderer.partFinish(p)[3];
    codes.set(code, (codes.get(code)||0)+1);
    for(let i=p.vertex;i<p.vertex+p.n;i++) {
      assert.ok(Math.abs(weights[i*4+3]-Math.hypot(weights[i*4],weights[i*4+1])) < .00001);
    }
  }
  if (atlas === ref) assert.deepEqual([...codes].sort(), [[44,2],[45,3],[46,3],[47,3]]);
}

// The coronary shading mask belongs to the wall only. Papillary muscle
// must not inherit a hint from a nearby vessel in a different chamber.
for (const atlas of [ref, reduced]) {
  const heart = atlas.groups.get('heart');
  const field = AtlasRenderer.coronaryField(heart, ref.groups);
  const wall = AtlasRenderer.cardiacField(heart, ref.groups);
  if (atlas === ref) {
    const stored = AtlasRenderer.wallWeights(heart);
    assert.equal(stored.length, wall.length);
    assert.ok(stored.every((x,i) => x === wall[i]));
  }
  assert.ok(wall.every(v => v >= 0 && v <= 1));
  assert.ok(wall.some((v, i) => i % 4 === 1 && v > .9));
  assert.ok(wall.some((v, i) => i % 4 === 0 && v > .5));
  for (let i = 0; i < wall.length; i += 4) {
    assert.ok(Math.abs(wall[i] - field[i]*(1-wall[i+1])) < 1e-6);
  }
  assert.equal(field.length, heart.count * 4);
  assert.ok(field.every(v => v >= 0 && v <= 1));
  for (const p of heart.parts) {
    const values = field.subarray(4 * p.vertex, 4 * (p.vertex + p.n));
    if (p.key === 'FJ2428') assert.ok(values.some(v => v > 0.6));
    if (p.name.includes('papillary')) assert.ok(values.every(v => v === 0));
  }
}

// Paired meshes share only the corner order. Reversing the winding keeps
// normals outward on both sides. Residuals retain the source asymmetry and
// the lighting pass remains independent, even with different storage grids.
const paired = ref.parts.filter(p => REF_INDEX[p.id - 1][12] !== undefined);
assert.equal(paired.length, 162);
let asymmetric = 0, mixedGrid = 0;
for (const p of paired) {
  const entry = REF_INDEX[p.id - 1], prior = ref.parts[entry[12]];
  assert.ok(prior.id < p.id);
  assert.equal(prior.key + 'M', p.key);
  assert.deepEqual([p.group, p.n, p.m], [prior.group, prior.n, prior.m]);
  if (REF_INDEX[prior.id - 1][7] !== entry[7]) ++mixedGrid;
  const {positions, indices, uvs} = ref.groups.get(p.group).geometry;
  let changed = false, relit = false;
  for (let i = 0; i < p.m * 3; i += 3) {
    const a = prior.start + i, b = p.start + i, offset = p.vertex - prior.vertex;
    assert.equal(indices[b], indices[a] + offset);
    assert.equal(indices[b+1], indices[a+2] + offset);
    assert.equal(indices[b+2], indices[a+1] + offset);
  }
  for (let i = 0; i < p.n; ++i) {
    const a = prior.vertex + i, b = p.vertex + i;
    changed ||= positions[b*3] !== -positions[a*3] ||
      positions[b*3+1] !== positions[a*3+1] || positions[b*3+2] !== positions[a*3+2];
    relit ||= uvs[b*2+1] !== uvs[a*2+1];
  }
  if (changed) ++asymmetric;
  assert.ok(relit, p.key);
}
assert.equal(asymmetric, 160);
assert.equal(mixedGrid, 9);
for (const [key, faces] of Object.entries({
  FJ1459: 49212, FJ1459M: 49212, FJ1520: 10530, FJ2749: 12966,
})) {
  assert.equal(ref.parts.find(p => p.key === key).m, faces, key);
}
for (const key of ['FJ1588', 'FJ1595', 'FJ1599', 'FJ2549', 'FJ2550', 'FJ2551']) {
  assert.ok(ref.parts.find(p => p.key === key).bounds.max[0] < 0, key + ' must stay on the anatomical right');
}

// The draw buffers can be opened independently, in any order. Compare each
// attribute and every corner with the unsplit reference group, including
// mixed-precision pairs and part IDs used in selection and section caps.
const paged = decodeAtlas(false, true);
for (const group of ['muscle','arm bones','leg bones','arteries','veins']) {
  const original = ref.groups.get(group).geometry;
  const batch = paged.groups.get(group);
  assert.ok(batch.pages.length > 1);
  assert.deepEqual(batch.pages.flatMap(page => page.parts.map(p => p.key)), batch.parts.map(p => p.key));
  for (const page of [...batch.pages].reverse()) {
    const first = ref.parts[page.parts[0].id - 1];
    const mesh = page.geometry;
    for (const [key, stride] of [['positions',3],['normals',3],['uvs',2]]) {
      const start = first.vertex * stride;
      const expected = original[key].subarray(start, start + page.count * stride);
      assert.ok(mesh[key].length === expected.length && mesh[key].every((v,i) => v === expected[i]), group + ' ' + key);
    }
    assert.equal(mesh.indices.length, page.triangles * 3);
    for (let i = 0; i < mesh.indices.length; ++i) {
      assert.equal(mesh.indices[i] + first.vertex, original.indices[first.start + i]);
    }
  }
  assert.equal(typeof Object.getOwnPropertyDescriptor(batch, 'geometry').get, 'function');
}

// The full and interactive meshes use one local frame per muscle or ligament.
// A change of detail level must not restart the pattern in a new direction.
const frames = new Map();
for (const atlas of [ref, reduced]) {
  const original = frames.get('FJ1464');
  for (const [group, batch] of atlas.groups) {
    if (![3, -1].includes(refGroups[group][2])) continue;
    const field = AtlasRenderer.tissueCoordinates(batch, frames);
    assert.equal(field.length, batch.count * 4);
    assert.ok(field.every(Number.isFinite), group);
    for (const p of batch.parts) {
      assert.ok(Math.abs(Math.hypot(...frames.get(p.key).axis) - 1) < 1e-6, p.key);
      const start = p.vertex * 4;
      let low = Infinity, high = -Infinity;
      for (let i = start; i < start + p.n * 4; i += 4) {
        low = Math.min(low, field[i]);
        high = Math.max(high, field[i]);
        assert.ok(field[i + 3] >= 0 && field[i + 3] <= 1, p.key);
        if ((p.key === 'FJ1497' || p.key === 'FJ1497M') && batch.geometry.positions[i*3/4+1] < .892) {
          assert.equal(field[i+3], 1, p.key);
        }
      }
      assert.ok(high > low, p.key);
    }
  }
  assert.equal(frames.size, 469);
  assert.equal(typeof frames.get('FJ1464'), 'function');
  if (original) assert.equal(frames.get('FJ1464'), original);
}
// Teeth and cartilage share draw batches with bones. A section must
// preserve the assignment even if a motion mesh is missing a small part.
const finishCode = p => AtlasRenderer.partFinish(p)?.[3] || 0;
const fullFinish = new Map(ref.parts.map(p => [p.key, finishCode(p)]));
assert.equal(fullFinish.get('FJ1254'), 1);
assert.equal(fullFinish.get('FJ3245'), 2);
assert.equal(fullFinish.get('FJ3215'), 3);
assert.equal(fullFinish.get('FJ3365'), 0);
assert.deepEqual(
  ref.parts.filter((p) => finishCode(p) === 6).map((p) => p.key).sort(),
  ['FJ1655', 'FJ1713', 'FJ1713M', 'FJ1723', 'FJ1723M'],
);
for (const p of reduced.parts) assert.equal(finishCode(p), fullFinish.get(p.key), p.key);
assert.equal(ref.groups.get('ocular attachments').parts.length, 9);
assert.equal(refGroups[ref.parts.find(p => p.key === 'FJ1320').group][0], 'nervous');

// The left side has its own source IDs. Validate every filter against
// coordinates as well as names, including the four shared midline bones.
const {muscleAreas, muscleStudy, muscleKey, muscleBounds, muscleView, muscleThickness} = AnatomyBook;
assert.equal(Object.keys(muscleAreas).length, 13);
const regionalIds = new Set();
const midline = new Set(['FJ3153', 'FJ3178', 'FJ3290', 'FJ3393']);
for (const [area, profile] of Object.entries(muscleAreas)) {
  assert.match(AtlasData.chapterImages['muscles-' + area], /^data:image\/webp;base64,/);
  for (const left of [false, true]) {
    const all = muscleStudy(muscleKey(area,left,'surface'));
    for (const mode of ['surface', 'deep', 'vessels']) {
      const key = muscleKey(area,left,mode);
      const study = muscleStudy(key);
      assert.equal(AnatomyBook.partStudy(key), study);
      assert.ok(AnatomyBook.validStudy(key,2,null) && !AnatomyBook.validStudy(key,1,null));
      const members = ref.parts.filter(study.include);
      assert.deepEqual(members.map(p=>p.key).sort(), [...study.ids].sort(), key);
      assert.ok(study.labels.length && study.labels.every(k=>study.ids.includes(k)), key);
      if (mode==='deep') assert.ok(members.every(all.include) && members.length < all.ids.length, key);
      for (const p of members) {
        regionalIds.add(p.key);
        assert.ok(study.groups.includes(p.group), p.key);
        if (!midline.has(p.key)) assert.equal(p.bounds.center[0] > 0, left, key+' '+p.key);
        if (mode==='vessels') assert.notEqual(refGroups[p.group][2], 3, p.key);
      }
      const view = muscleView(key,.59);
      assert.equal(view.target[0] > 0, left);
      assert.ok(view.radius >= muscleView(key,1.5).radius);
    }
    const {min, max, center} = muscleBounds(all.key);
    const axis = profile.cut[4];
    const near = muscleView(all.key,1,true,.5);
    const far = muscleView(all.key,1,true,.7,true);
    assert.ok(Math.abs(near.target[axis] - center[axis]) < 1e-8);
    assert.ok(Math.abs(far.target[axis] - near.target[axis] - .2*(max[axis]-min[axis])) < 1e-8);
    assert.equal(near.radius, far.radius);
    for (const distance of [center[axis], center[axis]-muscleThickness(area)]) {
      let count = 0;
      for (const group of all.groups) {
        const batch = ref.groups.get(group);
        const cut = sectionTriangles(batch.geometry, batch.parts.filter(all.include), axis, distance);
        for (let j=0; j<cut.length; j+=4) {
          assert.ok(all.include(ref.parts[cut[j+3]-1]));
          assert.ok(Math.abs(cut[j+axis]-distance) < 1e-6);
        }
        count += cut.length / 12;
      }
      assert.ok(count > 12, all.key);
    }
  }
}
assert.equal(regionalIds.size, 647);
assert.ok(!regionalIds.has('FJ2190'));
assert.deepEqual(muscleStudy('limb_shoulder_l_deep').ids.filter(id=>id.endsWith('M')).sort(),
  ['FJ1500M', 'FJ1504M', 'FJ1506M', 'FJ1508M']);

// Verify each linked interval against source coordinates and project the
// actual vertices at phone and desktop aspect ratios, with rigid offsets.
for (const name of ['spine', 'spine-map']) {
  assert.match(AtlasData.chapterImages[name], /^data:image\/webp;base64,/);
}
const columnRef = { groups: ref.groups, byKey: new Map(ref.parts.map(p => [p.key,p])) };
const {spinalColumn, spineStudy, spineKey, spineView, spinePart} = AnatomyBook;
assert.equal(spinalColumn.length, 25);
assert.equal(spinalColumn[0].disc, null);
assert.equal(spinalColumn.at(-1).bone, 'FJ3393');
assert.equal(spinalColumn.filter(row => row.disc).length, 23);
for (const [i,row] of spinalColumn.entries()) {
  const vertebra = columnRef.byKey.get(row.bone);
  assert.equal(vertebra.group, 'spine');
  assert.equal(spinePart(row.bone).row, row);
  if (!row.disc) continue;
  const disc = columnRef.byKey.get(row.disc);
  const lower = columnRef.byKey.get(spinalColumn[i+1].bone);
  assert.equal(disc.group, 'discs');
  assert.equal(spinePart(row.disc).label, row.interval);
  assert.ok(vertebra.bounds.center[1] > disc.bounds.center[1] &&
    disc.bounds.center[1] > lower.bounds.center[1], row.code);
}
assert.deepEqual(spineStudy('column_T12').ids, ['FJ3156', 'FJ3211', 'FJ3157']);
assert.deepEqual(spineStudy('column_L4').ids, ['FJ3165', 'FJ3216', 'FJ3168']);
assert.equal(spineStudy('column_all').ids.length, 48);
assert.equal(spineStudy('column_C1').ids.length, 2);
assert.equal(spineStudy('column_S1'), undefined);
for (const area of ['all','cervical','thoracic','lumbar',...spinalColumn.slice(0,-1).map(r => r.code)]) {
  const ids = spineStudy(spineKey(area)).ids;
  for (const mode of ['surface','section','split']) {
    const key = spineKey(area, mode === 'split');
    const study = spineStudy(key);
    const members = ref.parts.filter(study.include);
    assert.deepEqual(members.map(p => p.key).sort(), [...ids].sort());
    assert.ok(study.labels.every(k => ids.includes(k)));
    assert.ok(AnatomyBook.validStudy(key,2,null) && !AnatomyBook.validStudy(key,3,null));
    if (study.split) {
      const y = ids.map(k => study.offset(columnRef.byKey.get(k))[1]);
      assert.ok(y.every((v,i) => i===0 || v<y[i-1]));
    }
    const mid = .5*(Math.min(...members.map(p => p.bounds.min[0])) + Math.max(...members.map(p => p.bounds.max[0])));
    for (const aspect of [.62,1.6]) {
      const section = mode === 'section';
      const view = spineView(columnRef,key,aspect,section,aspect<1?320:950);
      const camera = new math.OrbitCamera(view);
      const m = camera.getViewProjMatrix(aspect);
      let extent = 0;
      for (const p of members) {
        const v = columnRef.groups.get(p.group).geometry.positions;
        const dy = study.offset?.(p)?.[1] || 0;
        for (let j = p.vertex*3; j < (p.vertex+p.n)*3; j+=3) {
          const x=v[j], y=v[j+1]+dy, z=v[j+2];
          if (section && x>mid) continue;
          const w = m[3]*x + m[7]*y + m[11]*z + m[15];
          const u = m[0]*x + m[4]*y + m[8]*z + m[12];
          const t = m[1]*x + m[5]*y + m[9]*z + m[13];
          extent = Math.max(extent, Math.abs(u)/w, Math.abs(t)/w);
        }
      }
      assert.ok(extent > .64 && extent < .85, [key,mode,aspect,extent]);
    }
  }
}

// Match the arch map to both the original names and the FDI quadrants.
assert.match(AtlasData.chapterImages.skull, /^data:image\/webp;base64,/);
const jaw = ref.groups.get('skull');
const enamel = AtlasRenderer.enamelCoordinates(jaw);
for(const [key,parts,triangles] of [
  ['skull_surface',50,285664],['skull_exploded',50,285664],['dental_arches',28,158912],
  ['dental_upper',14,89008],['dental_lower',14,69904],
]){
  const study=AnatomyBook.skullStudy(key);
  const members=ref.parts.filter(study.include);
  assert.equal(members.length,parts);
  assert.equal(members.reduce((n,p)=>n+p.m,0),triangles);
  assert.ok(members.every(p=>!p.name.includes('Hyoid') && !p.name.includes('cartilage')));
  assert.ok(!study.offset||members.every(p=>study.offset(p).every(Number.isFinite)));
  assert.ok(AnatomyBook.skullView(key,.61).target.every(Number.isFinite));
}
const fdiNumbers=new Set();
for(const part of jaw.parts){
  const fdi=AnatomyBook.toothCode(part.key);
  const guide=AtlasRenderer.toothGuide(part);
  assert.equal(!!fdi,!!guide);
  if(!fdi)continue;
  fdiNumbers.add(fdi);
  assert.equal(AnatomyBook.toothKey(fdi),part.key);
  const side=['Right upper','Left upper','Left lower','Right lower'][Math.floor(fdi/10)-1];
  const position=['central secondary incisor','lateral secondary incisor','secondary canine',
    'first secondary premolar','second secondary premolar','first secondary molar','second secondary molar'][fdi%10-1];
  assert.equal(part.name,side+' '+position+' tooth');
  assert.equal(guide.scale>0,fdi<30);
  let min=Infinity,max=-Infinity;
  for(let i=part.vertex;i<part.vertex+part.n;i++){
    min=Math.min(min,enamel[i*4]);
    max=Math.max(max,enamel[i*4]);
  }
  assert.ok(Math.abs(min)<1e-5&&max>1.3,part.key);
}
assert.equal(fdiNumbers.size,28);
assert.equal(AnatomyBook.toothKey(18),undefined);
assert.equal(AnatomyBook.toothKey(48),undefined);

// The globe, retinal cup and separated anterior structures share the
// same vertex IDs. Fragments across the midline must not distort a fit.
assert.match(AtlasData.chapterImages.eye, /^data:image\/webp;base64,/);
for (const [key, count, faces] of [
  ['eye_globe',11,141656], ['eye_retina',3,91832], ['eye_optics',5,34608], ['eye_muscles',23,173152],
]) {
  const { groups, include } = AnatomyBook.eyeStudy(key);
  const members = ref.parts.filter(include);
  assert.equal(members.length, count);
  assert.ok(members.every(p => groups.includes(p.group) && p.bounds.min[0] >= 0));
  assert.equal(triangleCount({parts: members}), faces);
  for (const cut of [false,true]) {
    assert.ok(AnatomyBook.eyeLandmarks(key,cut).every(id => members.some(p => p.key === id)));
  }
  assert.ok(AnatomyBook.validStudy(key,4,null));
  assert.ok(!AnatomyBook.validStudy(key,3,null));
}
for (const atlas of [ref,reduced]) {
  AtlasRenderer.layoutOptics(atlas.groups);
  for (const part of atlas.parts) {
    if (['FJ1337','FJ1340','FJ1368','FJ1371'].includes(part.key))assert.ok(part.bounds.max[0] < 0);
    const coat = AtlasRenderer.partFinish(part);
    if (refGroups[part.group][2] === 13)assert.ok(coat[3] >= 8 && coat[3] <= 16);
    assert.equal(!!part.frontShift, AnatomyBook.eyeStudy('eye_optics').include(part));
    if (!part.frontShift)continue;
    for(let i=0;i<3;++i) {
      assert.ok(Math.abs(part.frontBounds.center[i]-part.bounds.center[i]-part.frontShift[i])<1e-6);
      assert.ok(Math.abs(part.frontBounds.size[i]-part.bounds.size[i])<1e-6);
    }
  }
}
const opticalPlanes = ['FJ1289','FJ1297','FJ1305','FJ1320'].map(key => ref.parts.find(p => p.key === key).frontBounds);
for (let i=1; i<opticalPlanes.length; ++i) assert.ok(opticalPlanes[i-1].min[2] > opticalPlanes[i].max[2]);
const retinalField = AtlasRenderer.ocularVessels(256);
assert.deepEqual(retinalField,AtlasRenderer.ocularVessels(256));
for(let c=0;c<3;++c)assert.ok(retinalField.filter((v,i)=>i%4===c && v>65).length>360);

// The isolated study is drawn from a different reconstruction. Never
// register its meshes in the whole-body or motion render batches.
ref.lungs = AtlasRenderer.pulmonaryStudy();
const lungs = ref.lungs.parts;
assert.equal(lungs.length, 9);
assert.equal(triangleCount(ref.lungs), 1012880);
assert.equal(triangleCount({parts:[...ref.lungs.motion.values()].flatMap(b=>b.parts)}), 130580);
assert.deepEqual(lungs.filter(p=>p.pulmonaryVessel).map(p=>p.fma), ['FMA66326', 'FMA66643']);
const pulmonaryFaces = [6078,4694,13118,8130,8860,5548,46252,23390,14510];
for(const [i,part] of lungs.entries()){
  const batch = ref.lungs.groups.get(part.group);
  assert.ok(Object.getOwnPropertyDescriptor(batch, 'geometry').get);
  const coarse = ref.lungs.motion.get(part.group);
  const base = coarse.parts[0];
  assert.equal(coarse.triangles, pulmonaryFaces[i]);
  assert.equal(base.m*(part.isLobe ? 16 : 4), part.m);
  assert.equal(base.id, part.id);
  checkGeometry(base,coarse.geometry);
  assert.equal(coarse.geometry.positions.buffer,part.geometry.positions.buffer);
  assert.equal(coarse.geometry.normals.buffer,part.geometry.normals.buffer);
  // Recover each original corner from the corresponding child at every
  // level. No midpoint can become an endpoint in the motion mesh.
  const faces = part.geometry.indices;
  for(let j=0;j<base.m;j++){
    for(let corner=0;corner<3;corner++){
      let k=j;
      for(let count=base.m;count<part.m;count*=4)k+=corner*count;
      assert.equal(coarse.geometry.indices[3*j+corner],faces[3*k+corner]);
    }
  }
}
assert.equal(lungs.filter(p=>p.isLobe).length, 5);
assert.deepEqual(lungs.map(p=>p.key), AnatomyBook.GROUPS.organ_lungs);
for (const [i,p] of lungs.entries()) {
  assert.equal(p.id, ref.parts.length + i + 1);
  assert.ok(p.lungStudy && p.key === p.group);
  assert.ok(!ref.groups.has(p.group) && !reduced.groups.has(p.group));
  assert.ok(Object.hasOwn(refGroups,p.group));
  assert.equal(AnatomyBook.nodeOf(p),'organ_lungs');
  assert.equal(p.isLobe,Math.hypot(...p.offset)>0);
  if(p.isLobe)assert.equal(p.bounds.center[0]<0,p.key.includes('right'));
  checkGeometry(p,p.geometry);
  for(let axis=0;axis<3;axis++){
    assert.ok(Math.abs(p.splitBounds.center[axis]-p.bounds.center[axis]-p.offset[axis])<1e-6);
    const cut=p.bounds.center[axis];
    if(p.key==='lung-vein'&&axis===0){
      // The paired venous trees stop at the atrial ostia. Preserve the
      // midline gap and intersect actual branches on both sides.
      assert.equal(sectionTriangles(p.geometry,[p],axis,cut).length,0);
      for(const mm of [-52,52]){
        const cross=sectionTriangles(p.geometry,[p],axis,mm/1000);
        assert.ok(cross.length>0 && cross.length%12===0);
        for(let j=3;j<cross.length;j+=4)assert.equal(cross[j],p.id);
      }
      continue;
    }
    const cap=sectionTriangles(p.geometry,[p],axis,cut);
    assert.ok(cap.length>0&&cap.length%12===0,p.key+' section axis '+axis);
    for(let j=3;j<cap.length;j+=4)assert.equal(cap[j],p.id);
  }
}
// Each gallery entry is a subset of the same nine local meshes. Camera
// framing has to survive portrait displays and match the thumbnail source.
assert.equal(AnatomyBook.lungViews.size,15);
for(const study of AnatomyBook.lungViews.values()){
  const {key,image,axis,depth}=study;
  assert.ok(AtlasData.chapterImages[image].startsWith('data:image/webp;base64,'));
  assert.equal(AnatomyBook.lungRoute('lungs-'+key),study);
  assert.equal(AnatomyBook.lungStudy(key),study);
  const mask=AnatomyBook.lungMask(key,lungs);
  const visible=lungs.filter(p=>mask[p.group]>=.13);
  assert.ok(visible.length>=2);
  for(const p of lungs){
    const alpha=mask[p.group];
    assert.equal(AnatomyBook.lungOpacity(study,p),alpha);
    if(alpha>0 && alpha<1)assert.ok(p.isLobe && alpha<.13);
  }
  assert.equal(AnatomyBook.lungOpacity(study,ref.parts[0]),0);
  const camera=AnatomyBook.lungView(key,1.21);
  const phone=AnatomyBook.lungView(key,.61);
  assert.equal(camera.target.length,3);
  assert.ok(camera.radius>0&&phone.radius>=camera.radius);
  assert.deepEqual(camera.target,phone.target);
  if(axis!==undefined){
    const {min,max}=ref.lungs.bounds;
    const position=min[axis]+(max[axis]-min[axis])*depth/100;
    assert.ok(depth>0&&depth<100);
    for(const p of visible.filter(p=>p.pulmonaryVessel)){
      assert.ok(sectionTriangles(p.geometry,[p],axis,position).length>0,key+' misses '+p.key);
    }
  }
}
assert.equal(AnatomyBook.lungRoute('lungs-constructor'),undefined);
for(const key of ['arteries','veins','vessels']){
  assert.deepEqual(AnatomyBook.lungView(key),AnatomyBook.lungView('tree'));
}
assert.equal(AnatomyBook.lungMask('veins',lungs)['lung-artery'],0);
assert.equal(AnatomyBook.lungMask('arteries',lungs)['lung-vein'],0);
assert.equal(AnatomyBook.lungMask('vessels',lungs)['lung-bronchi'],0);
// Fitted cartilage is confined to the two main bronchi of the 3.0 reconstruction.
for(const source of [ref.lungs.groups,ref.lungs.motion]){
  const batch=source.get('lung-bronchi');
  const arcs=AtlasRenderer.airwayRelief(batch);
  assert.equal(arcs.length,4*batch.count);
  assert.ok(arcs.every(Number.isFinite));
  const sides=[0,0];
  for(let i=0;i<batch.count;i++){
    const along=arcs[4*i+2],blend=arcs[4*i+3];
    assert.ok(blend>=0&&blend<=1);
    if(blend>.25){
      assert.ok(along>1&&along<58);
      sides[Number(batch.geometry.positions[3*i]>0)]++;
    }
  }
  assert.ok(sides.every(n=>n>10));
}
// The independent lung study must never receive release 4.0 landmarks.
// Cartilage lighting must follow both ridges and the intervening grooves.
for (const batch of [ref.lungs.groups.get('lung-trachea'), ref.groups.get('airway')]) {
  const field = AtlasRenderer.airwayRelief(batch);
  assert.equal(field.length, 4 * batch.count);
  assert.ok(field.every(v => v >= 0 && v <= 1));
  const trachea = batch.parts.find(p => p.fma === 'FMA7394');
  const signal = field.slice(4 * trachea.vertex, 4 * (trachea.vertex + trachea.n));
  assert.ok(signal.filter((v,i) => !(i%4) && v > .90).length > 200);
  assert.ok(signal.filter((v,i) => !(i%4) && v < .20).length > 200);
}
for (const [key, count, faces] of [
  ['airways',142,211228], ['pulmonary_vessels',291,167896],
  ['pulmonary_arteries',98,70090], ['pulmonary_veins',92,31340], ['larynx',41,144762], ['vocal_folds',13,34622],
]) {
  const { groups, include, landmarks } = AnatomyBook.airwayStudy(key);
  const members = ref.parts.filter(include);
  assert.equal(members.length, count);
  assert.ok(members.every(p => groups.includes(p.group)));
  assert.equal(triangleCount({parts: members}), faces);
  assert.ok(landmarks.every(id => members.some(p => p.key === id)));
  assert.ok(!lungs.some(include));
  if (key.startsWith('pulmonary_')) {
    assert.ok(members.every(p => p.key !== 'FJ2041' && p.key !== 'FJ2044'));
  }
  assert.ok(AnatomyBook.validStudy(key, 3, null));
  assert.ok(!AnatomyBook.validStudy(key, 4, null));
  assert.ok(!AnatomyBook.validStudy(key, 3, 'liver'));
}
const arteries = AnatomyBook.airwayStudy('pulmonary_arteries').include;
const veins = AnatomyBook.airwayStudy('pulmonary_veins').include;
const combined = AnatomyBook.airwayStudy('pulmonary_vessels').include;
const pulmonary = new Set([...fma.get('FMA7309'), ...fma.get('FMA7310'), ...fma.get('FMA45621')]);
for (const part of ref.parts.filter(p => arteries(p) || veins(p))) {
  assert.ok(arteries(part) !== veins(part) && combined(part) && pulmonary.has(part.key));
}
const skinId = REF_INDEX.length + lungs.length + 1;
ref.tissue = Skin.skinCatalog(skinId);
assert.equal(ref.tissue.size, 12);
const skinSurface = ref.tissue.get('skin-epidermis');
const sweat = ref.tissue.get('skin-sweat');
assert.equal(skinSurface.id, skinId);
assert.equal(sweat.id, skinId + 7);
assert.equal(sweat.ko, '에크린 땀샘');
assert.equal(typeof Object.getOwnPropertyDescriptor(sweat, 'geometry').get, 'function');
const renalStart = skinId + ref.tissue.size;
ref.renal = AtlasRenderer.renalAtlas(renalStart);
for (const [name,groups] of Object.entries(AnatomyBook.GROUPS)) {
  const source=name==='organ_lungs'?ref.lungs.groups:AnatomyBook.renalStudy(name)?ref.renal.groups:ref.groups;
  for (const group of groups) assert.ok(source.has(group), group);
}

// These two HRA reference kidneys share neither spatial frame nor IDs
// with the whole body, the lung study or the twelve skin components.
assert.equal(ref.renal.parts.length, 46);
assert.equal(triangleCount(ref.renal), 671424);
assert.equal(new Set(ref.renal.parts.map(p => p.key)).size, 46);
const renalByKey = new Map(ref.renal.parts.map(p => [p.key, p]));
for (const [side, count] of [['l', 9], ['r', 10]]) {
  const sideParts = ref.renal.parts.filter(p => p.side === side);
  assert.equal(sideParts.length, 4 + count * 2);
  assert.equal(sideParts.filter(p => p.role === 'pyramid').length, count);
  assert.equal(sideParts.filter(p => p.role === 'papilla').length, count);
  assert.equal(new Set(sideParts.map(p => p.fma)).size, 6);
  for (const part of sideParts) {
    const batch = ref.renal.groups.get(part.group);
    const mesh = batch.geometry;
    assert.equal(part.id, renalStart + ref.renal.parts.indexOf(part));
    assert.equal(part.geometry, mesh);
    assert.equal(part.bounds.center[0] > 0, side === 'l');
    assert.match(part.fma, /^UBERON:\d{7}$/);
    assert.ok(part.ko && part.name && AtlasRenderer.partFinish(part)[3] >= 70);
    checkGeometry(part, mesh);
    const xyz = mesh.positions.subarray(3 * part.vertex, 3 * (part.vertex + part.n));
    assert.deepEqual(math.computeBounds(xyz), part.bounds);
    if (part.peer) {
      const mate = renalByKey.get(part.peer);
      assert.equal(mate.peer, part.key);
      assert.equal(mate.side, part.side);
      assert.equal(mate.letter, part.letter);
      assert.equal(mate.group, part.group);
      assert.equal(sectionTriangles(mesh, [part], 0, part.bounds.center[0]).length, 0);
      if (!part.solid) continue;
      assert.equal(part.solid.m, part.m + mate.m);
      assert.deepEqual(part.tip, mate.bounds.center);
    }
    const solid = part.solid || part;
    const members = part.peer ? [part, renalByKey.get(part.peer)] : [part];
    for (let axis = 0; axis < 3; axis++) {
      const depth = solid.bounds.center[axis];
      const cap = sectionTriangles(mesh, members, axis, depth);
      assert.ok(cap.length > 0 && cap.length % 12 === 0, part.key + ' axis ' + axis);
      for (let j = 0; j < cap.length; j += 4) {
        assert.equal(cap[j + 3], part.id);
        assert.ok(Math.abs(cap[j + axis] - depth) < 1e-6);
      }
    }
  }
}

// Every view uses real selectable surfaces. A faint outline must not
// replace the underlying pyramid in the interaction buffer.
const renalImages = new Set(), renalKeys = new Set();
assert.equal(AnatomyBook.renalViews.size, 15);
for (const [key, study] of AnatomyBook.renalViews) {
  assert.equal(AnatomyBook.renalStudy(key), study);
  assert.ok(AtlasData.chapterImages[key].startsWith('data:image/webp;base64,'));
  renalImages.add(AtlasData.chapterImages[key]);
  const visible = ref.renal.parts.filter(study.include);
  assert.ok(visible.length > 0 && !study.include(ref.parts[0]));
  for (const p of visible) {
    assert.ok(!study.outline?.(p));
    if (p.peer) assert.ok(visible.includes(renalByKey.get(p.peer)));
    if (study.side) assert.equal(p.side, study.side);
    if (study.offset) assert.ok(study.offset(p).every(Number.isFinite));
    renalKeys.add(p.key);
  }
  const pose = AnatomyBook.renalView(key, 1.6);
  const phone = AnatomyBook.renalView(key, .55);
  assert.deepEqual(phone.target, pose.target);
  assert.ok(phone.radius >= pose.radius && pose.radius > 0);
  assert.ok([pose.yaw, pose.pitch, ...pose.target].every(Number.isFinite));
  const section = AnatomyBook.studyPlane(study);
  if (!study.normal) {
    assert.equal(section, null);
    continue;
  }
  assert.ok(Math.abs(Math.hypot(...section.slice(0, 3)) - 1) < 1e-8);
  assert.deepEqual(AnatomyBook.studyPlane(study, .5, true), section.map(v => -v));
  assert.ok(AnatomyBook.studyPlane(study, 0)[3] < section[3]);
  assert.ok(AnatomyBook.studyPlane(study, 1)[3] > section[3]);
}
assert.equal(renalImages.size, 15);
assert.deepEqual(renalKeys, new Set(renalByKey.keys()));

for (const part of ref.tissue.values()) {
  assert.ok(part.skinStudy && part.id >= skinId);
  checkGeometry(part, part.geometry);
}
assert.equal(ref.tissue.get('skin-epidermis'), skinSurface);
assert.equal(ref.tissue.get('skin-sweat'), sweat);
assert.equal(Object.getOwnPropertyDescriptor(sweat, 'geometry').value, sweat.geometry);
assert.equal(skinSurface.sheet.cols * skinSurface.sheet.rows > 1, true);
const mobileSkin = Skin.buildSkinModel(skinId, true);
// Frustum culling uses the contiguous solid ranges. A swapped winding
// would make an outer wall disappear as soon as back faces are culled.
function checkSkinRanges(part) {
  const { positions: v, indices } = part.geometry;
  let end = 0;
  for (const solid of part.sections) {
    assert.equal(solid.id, part.id);
    assert.equal(solid.start, end);
    end += 3 * solid.m;
    let volume = 0;
    for (let i = solid.start; i < end; i += 3) {
      const a = 3*indices[i], b = 3*indices[i+1], c = 3*indices[i+2];
      volume += v[a] * (v[b+1]*v[c+2]-v[b+2]*v[c+1])
              + v[a+1] * (v[b+2]*v[c]-v[b]*v[c+2])
              + v[a+2] * (v[b]*v[c+1]-v[b+1]*v[c]);
    }
    assert.ok(volume > 0, part.key);
  }
  assert.equal(end, indices.length, part.key);
}
let simpleTriangles = 0;
let skinTriangles = 0;
// Geometry returned to the renderer owns just the occupied range. A
// transfer or another call to begin() must not invalidate a prior layer.
const layerBuffers = new Set();
let fullVertices = 0, mobileVertices = 0;
for (const [key, part] of ref.tissue) {
  const small = mobileSkin.get(key);
  fullVertices += part.n;
  mobileVertices += small.n;
  for (const layer of [part, small]) {
    for (const data of Object.values(layer.geometry)) {
      assert.equal(data.buffer.byteLength, data.byteLength, key);
      assert.ok(!layerBuffers.has(data.buffer), key);
      layerBuffers.add(data.buffer);
    }
  }
  assert.equal(part.id, small.id);
  checkGeometry(small, small.geometry);
  assert.equal(part.geometry.fibers.length, part.n * 4);
  assert.ok(part.geometry.fibers.every(Number.isFinite), key);
  assert.equal(small.geometry.fibers, undefined);
  assert.deepEqual(small.offset, part.offset);
  for (const axis of [0, 1, 2]) {
    const moved = part.bounds.center[axis] + part.offset[axis];
    assert.ok(Math.abs(moved - part.splitBounds.center[axis]) < 1e-9);
  }
  simpleTriangles += small.m;
  skinTriangles += part.m;
  checkSkinRanges(part);
  checkSkinRanges(small);
}
assert.equal(fullVertices, 391444);
assert.equal(mobileVertices, 56001);
assert.equal(skinTriangles, 759116);
assert.equal(simpleTriangles, 102412);
assert.ok(simpleTriangles < skinTriangles / 5);

// A watertight wall has one opposing half-edge for every directed edge.
// Test each volume independently so a seam in one cannot hide another.
function checkClosedWall(part, solid) {
  const edges = new Set();
  const { indices } = part.geometry;
  for (let i = solid.start; i < solid.start + 3 * solid.m; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i+j], b = indices[i+(j+1)%3];
      assert.notEqual(a, b);
      edges.add(a * part.n + b);
    }
  }
  assert.equal(edges.size, 3 * solid.m, part.key);
  for (const id of edges) {
    const a = Math.floor(id / part.n), b = id % part.n;
    assert.ok(edges.has(b * part.n + a), part.key);
  }
}
const corpuscle = ref.tissue.get('skin-receptor');
const follicle = ref.tissue.get('skin-follicle');
assert.equal(corpuscle.sections.length, 14 + 2);
for (const layer of corpuscle.sections.slice(0, 14)) checkClosedWall(corpuscle, layer);
for (const wall of follicle.sections.slice(0, 3)) checkClosedWall(follicle, wall);

// Recover the tube path from the outer rings. A second, smaller ring
// must follow it all the way through the coil and up to the surface.
function checkLumen(part, solid, cols, ratio) {
  checkClosedWall(part, solid);
  const { positions, indices } = part.geometry;
  const first = indices[solid.start], stride = solid.m / 4;
  assert.equal(stride % cols, 0);
  const distance = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
  const rings = [];
  let arc = 0;
  for (let i = first; i < first + stride; i += cols) {
    const center = [0, 0, 0];
    for (let k = i; k < i+cols; k++) {
      for (let j = 0; j < 3; j++) center[j] += positions[k*3+j] / cols;
    }
    const r = distance(center, positions.subarray(3*i, 3*i+3));
    const inner = distance(center, positions.subarray(3*(i+stride), 3*(i+stride)+3));
    assert.ok(inner > 0 && inner < r, part.key);
    if (ratio) assert.ok(Math.abs(inner/r - ratio) < 1e-4);
    if (rings.length) arc += distance(center, rings.at(-1).center);
    // Ignore adjacent samples on the same bend. Opposite sides of a
    // loop must clear one another, even through the tightest turns.
    for (const other of rings) {
      if (arc-other.arc > 1.8*(r+other.r)) {
        assert.ok(distance(center, other.center) > r + other.r, part.key);
      }
    }
    rings.push({ center, arc, r });
  }
}
checkLumen(sweat, sweat.sections[0], 20);
checkLumen(sweat, sweat.sections[2], 14);
for (const [key, ratio] of [['skin-arteriole', .693], ['skin-venule', .81]]) {
  const part = ref.tissue.get(key);
  checkLumen(part, part.sections[0], 22, ratio);
}
const cutCoil = sectionTriangles(sweat.geometry, [sweat.sections[0]], 2, .000579);
assert.ok(cutCoil.length > 0 && cutCoil.length % 12 === 0);
assert.ok(cutCoil.every(Number.isFinite));

// The epidermal and dermal sheets meet even at a papilla. Section shading
// samples the same pair of heights as the geometry, including near pores.
const epidermis = ref.tissue.get('skin-epidermis');
const dermis = ref.tissue.get('skin-dermis');
const { cols, rows } = epidermis.sheet;
const gridLength = 3 * cols * rows;
assert.deepEqual(dermis.geometry.positions.subarray(0, gridLength),
  epidermis.geometry.positions.subarray(gridLength, 2 * gridLength));
for (let i = 1; i < gridLength; i += 3) {
  const top = epidermis.geometry.positions[i];
  const seam = dermis.geometry.positions[i];
  assert.ok(top > seam && top >= .001 && top <= .0015 && seam >= .0008 && seam <= .0013);
}
assert.ok(epidermis.splitBounds.min[1] > dermis.splitBounds.max[1]);
assert.ok(dermis.splitBounds.min[1] > ref.tissue.get('skin-subcutis').splitBounds.max[1]);
assert.ok(ref.tissue.get('skin-follicle').bounds.min[2] < -0.001);
assert.ok(ref.tissue.get('skin-follicle').detailBounds.min[2] > 0);
const fat = ref.tissue.get('skin-subcutis');
assert.ok(fat.sections.length > 100);
for (let axis = 0; axis < 3; axis++) {
  const cut = sectionTriangles(fat.geometry, [fat], axis, fat.bounds.center[axis]);
  assert.ok(cut.length && cut.length % 12 === 0);
  assert.ok(cut.every(Number.isFinite));
  for (let i = 3; i < cut.length; i += 4) assert.equal(cut[i], fat.id);
}
const catalog = AnatomyBook.makeCatalog({ nodes: [] }, ref);
// A close-up keeps all twelve teaching structures in their shared frame.
// Its focus ID is never a mesh ID. The local slider spans its camera target.
const { skinDetails, skinDetail, skinView } = AnatomyBook;
assert.equal(skinDetails.size, 12);
assert.equal(skinDetail('skin-receptor'), undefined);
for (const [key, detail] of skinDetails) {
  assert.equal(skinDetail(key), detail);
  assert.ok(!ref.tissue.has(key) && !catalog.book.has(key));
  assert.match(AtlasData.chapterImages[key], /^data:image\/webp;base64,/);
  assert.ok(catalog.search(detail.name).some(item => item.key === key), detail.name);
  assert.ok(catalog.search(detail.ko).some(item => item.key === key), detail.ko);
  const portrait = skinView(key, .5);
  assert.equal(portrait.radius, 2 * skinView(key).radius);
  assert.deepEqual(portrait.target, detail.pose.target);
  assert.ok(detail.labels.length >= 2);
  for (const [label, id, side, anchor] of detail.labels) {
    assert.ok(ref.tissue.has(id) && label === id && Math.abs(side) === 1);
    assert.ok(anchor.length === 3 && anchor.every(Number.isFinite));
  }
  for (const axis of [0, 1, 2]) {
    const { min, max } = detail.bounds;
    assert.ok(min[axis] < max[axis]);
    assert.ok(Math.abs((min[axis] + max[axis]) / 2 - portrait.target[axis]) < 1e-12);
  }
}
assert.equal(skinDetail('skin-root').axis, 1);
assert.equal(skinDetail('skin-coil-section').axis, 2);
assert.equal(catalog.concepts.size, 3432);
assert.equal(catalog.search('FMA:22559')[0].key,'FJ1437M');
assert.equal(catalog.search('FMA7371')[0].key,'lung-left-lower');
assert.equal(catalog.search('FMA7371')[1].key,'FMA7371');
for (const label of ['FMA: 50454', 'FMA50454', '윌리스동맥고리', 'Circle of Willis']) {
  assert.equal(catalog.search(label)[0].key,'FMA50454');
}
assert.equal(catalog.search('FMA:404040404').length,0);
assert.equal(catalog.study('FJ1655'),null);
assert.ok(catalog.containing('FJ1655').some(row=>row.key==='FMA50454'));
assert.equal(catalog.containing('lung-left-lower').length,0);
assert.ok(catalog.study('FMA7309').lowBranches);
assert.equal(catalog.study('FMA46565').parts.length,43);
for (const [key, elements] of fma) {
  const study = catalog.study(key);
  assert.deepEqual(study.parts.map(p=>p.key).sort(),elements.slice().sort(),key);
  assert.ok(study.triangles > 0);
  assert.ok(study.parts.every(p => study.include(p) && study.groups.includes(p.group)));
  assert.ok(!study.include(lungs[0]));
}
for (const [query, key] of [
  ['FJ2420', 'FJ2420'],
  ['Mitral valve', 'FJ2420'],
  ['승모판', 'FJ2420'],
  ['왼쪽가자미근', 'FJ1437M'],
  ['FMA:22559', 'FJ1437M'],
  ['fj 1437m', 'FJ1437M'],
  ['왼쪽 콩팥', 'FJ3145'],
  ['오른쪽넙다리뼈', 'FJ3365'],
  ['담낭관', 'FJ3080'],
  ['left 내경동맥','FJ1682M'],
  ['모낭', 'skin-follicle'],
  ['땀샘', 'skin-sweat'],
  ['우중엽','lung-right-middle'],
  ['FMA7371','lung-left-lower'],
  ['Left upper lobe','lung-left-upper'],
  ['LefT KidNeY', 'FJ3145'],
]) {
  assert.ok(
    catalog.search(query).some((hit) => hit.key === key),
    query,
  );
}
assert.equal(catalog.book.get('FJ2420').part.name, 'Anterior leaflet of mitral valve');
assert.equal(catalog.book.get('FJ3145').part.group, 'kidney');
assert.equal(catalog.book.get('FJ1858').part.group, 'liver');
assert.equal(catalog.book.get('FJ1742').part.group, 'white matter');
for (const {ko,key,part} of catalog.entries) {
  assert.ok(ko && /[가-힣]/.test(ko),key);
  if (!part.skinStudy) assert.ok(part.name && part.fma && part.key===key);
}
assert.equal(catalog.book.get('FJ3080').scope,'bile');
assert.ok(catalog.search('간').every(entry=>!entry.ko.includes('늑간근')));
assert.ok(catalog.search('심실').every(entry=>entry.scope!=='ventricles'));
assert.equal(catalog.search('위')[0].key,'FJ2564');
assert.ok(catalog.search('위').every(item=>item.scope!=='muscle'));
assert.equal(catalog.search('간')[0].scope,'liver');
assert.equal(AnatomyBook.nodeOf(catalog.book.get('FJ2420').part), 'organ_heart');
assert.equal(AnatomyBook.nodeOf(catalog.book.get('skin-sweat').part), null);

// The neural atlas separates selectable anatomy from translucent guides.
// Check both sides of each outline and all structures in the section presets.
const brainSizes = {
  lobes: [36, 448952], central: [4, 61168, 32], insula: [2, 19584, 34],
  hemispheres: [105, 1441328], coronal: [105, 1441328], 'white-matter': [6, 56022],
  ventricles: [6, 193520], plexus: [2, 39488, 2], basal: [10, 157954], limbic: [9, 36904],
  diencephalon: [16, 50008], optic: [8, 14410], stem: [14, 59792], tectum: [13, 12946],
  cerebellum: [10, 247192], arbor: [12, 277024], tentorium: [12, 296876],
};
assert.equal(AnatomyBook.brainViews.size, Object.keys(brainSizes).length);
for (const [mode, [count, faces, guides=0]] of Object.entries(brainSizes)) {
  const key = 'brain-' + mode;
  const study = AnatomyBook.brainStudy(key);
  assert.equal(AnatomyBook.partStudy(key), study);
  assert.ok(AnatomyBook.validStudy(key, 4, null));
  assert.ok(!AnatomyBook.validStudy(key, 4, 'heart') && !AnatomyBook.validStudy(key, 3, null));
  assert.match(AtlasData.chapterImages[key], /^data:image\/webp;base64,/);
  const shown = ref.parts.filter(study.include);
  const guide = ref.parts.filter(p => study.outline?.(p));
  assert.equal(shown.length, count);
  assert.equal(study.ids.length, count);
  assert.equal(guide.length, guides);
  assert.ok(guide.every(p => !study.include(p)));
  assert.equal(shown.reduce((n,p) => n+p.m,0), faces);
  assert.equal(study.triangles, faces + guide.reduce((n,p) => n+p.m,0));
  assert.ok(study.labels.every(k => shown.some(p => p.key === k)));
  assert.ok([...shown,...guide].every(p => AnatomyBook.GROUPS[key].includes(p.group)));
  if (study.offset) {
    const moving = shown.filter(p => study.offset(p)[0] !== 0);
    assert.equal(moving.length, 38);
    for (const part of moving) {
      const x = 0.062 * Math.sign(part.bounds.center[0]);
      assert.deepEqual(study.offset(part), [x,0,0]);
      const preview = reduced.parts.find(p => p.key === part.key);
      if (preview) assert.deepEqual(study.offset(preview), [x,0,0]);
    }
  }
  const view = AnatomyBook.neuralView(key, 1.2);
  assert.ok(view.target.every(Number.isFinite) && view.radius>0);
  assert.ok(AnatomyBook.neuralView(key, .57).radius>view.radius);
  if (study.axis!==undefined) {
    const reverse=AnatomyBook.neuralView(key,1.2,true);
    assert.ok(Math.abs(reverse.yaw - view.yaw - Math.PI) < 1e-6);
  }
}
const cortexTints = ref.parts.filter(AnatomyBook.brainStudy('brain-lobes').include)
  .map(p => AtlasRenderer.partFinish(p));
assert.ok(cortexTints.every(c => c[3] === 50));
assert.equal(new Set(cortexTints.map(c => c.join())).size, 6);
const arborPlane = AnatomyBook.brainStudy('brain-arbor').middle;
const half = ref.groups.get('cerebellum');
assert.ok(sectionTriangles(half.geometry, half.parts, 0, arborPlane).length > 5000);
for (const name of ['brain-section', 'brain-arteries', 'brain-circle']) {
  assert.match(AtlasData.chapterImages[name], /^data:image\/webp;base64,/);
}

// Multi-part stops use a single atlas batch. Each leaflet keeps its own ID.
// Vessel classes in the reference are dispersed across four surface groups.
// Cardiac studies retain the full resolution groups even while orbiting.
const heartSizes = {
  'four-chamber':[80,533184], 'short-axis':[80,533184],
  'left-outflow':[80,533184], 'right-outflow':[80,533184],
  chambers:[4,27792], valves:[11,139112], mitral:[4,51896], tricuspid:[6,80120],
  'aortic-valve':[3,8600], 'pulmonary-valve':[3,14552],
  coronary:[104,142586], arteries:[59,111188], veins:[45,31398],
};
assert.equal(AnatomyBook.cardiacViews.size, Object.keys(heartSizes).length);
for (const [mode, counts] of Object.entries(heartSizes)) {
  const key = 'heart-' + mode;
  const study = AnatomyBook.cardiacStudy(key);
  assert.equal(AnatomyBook.partStudy(key), study);
  assert.ok(AnatomyBook.validStudy(key, 3, 'heart'));
  assert.ok(!AnatomyBook.validStudy(key, 3, null) && !AnatomyBook.validStudy(key, 3, 'liver'));
  assert.ok(!AnatomyBook.validStudy(key, 1, 'heart'));
  assert.match(AtlasData.chapterImages[key], /^data:image\/webp;base64,/);
  const solid = ref.parts.filter(study.include);
  const guide = ref.parts.filter(p => study.outline?.(p));
  const keys = parts => parts.map(p => p.key).sort();
  assert.deepEqual([solid.length, solid.reduce((n,p) => n+p.m,0)], counts);
  if (study.outline) {
    // The whole-body proxy omits small veins. Dragging a coronary study
    // needs the full atlas to keep these three landmarks in the hit map.
    const missing = mode === 'arteries' ? [] : ['FJ2683','FJ2691','FJ2712'];
    const detailed = new Set(keys(reduced.parts.filter(study.include)));
    assert.deepEqual(keys(solid).filter(k => !detailed.has(k)), missing);
  } else assert.deepEqual(keys(reduced.parts.filter(study.include)), keys(solid));
  assert.ok(study.labels.every(k => solid.some(p => p.key === k)));
  assert.equal(guide.length, study.outline ? 8 : 0);
  assert.ok(guide.every(p => !study.include(p)));
  assert.ok([...solid,...guide].every(p => study.groups.includes(p.group)));
  const view = AnatomyBook.heartView(key, 1.6);
  assert.ok(AnatomyBook.heartView(key, .57).radius > view.radius);
  const cut = AnatomyBook.heartPlane(key);
  if (counts[0] === 80) {
    assert.ok(Math.abs(Math.hypot(...cut.slice(0,3))-1) < 1e-8);
    const far = AnatomyBook.heartPlane(key, .65);
    assert.ok(far[3] > cut[3] && far[3] - cut[3] < .020);
    assert.deepEqual(AnatomyBook.heartPlane(key, .65, true), far.map(n => -n));
    const inFront = p => p.reduce((a,v,i) => a + v*cut[i], cut[3]);
    const eye = [Math.sin(view.yaw)*Math.cos(view.pitch),Math.sin(view.pitch),Math.cos(view.yaw)*Math.cos(view.pitch)];
    assert.ok(Math.abs(inFront(view.target)) < .025);
    assert.ok(inFront(view.target.map((v,i) => v + eye[i]*view.radius)) < 0);
  } else assert.equal(cut, null);
}
for (const p of ref.parts) {
  const pair = ['heart-arteries','heart-veins'].filter(k => AnatomyBook.cardiacStudy(k).include(p));
  assert.equal(pair.length, Number(AnatomyBook.cardiacStudy('heart-coronary').include(p)));
}
assert.equal(AnatomyBook.heartPath.length, 12);
for (const [i, step] of AnatomyBook.heartPath.entries()) {
  const structures = step.keys.map((id) => catalog.book.get(id).part);
  assert.equal(new Set(structures.map((p) => p.group)).size, 1, step.en);
  assert.ok(structures.every((p) => AnatomyBook.nodeOf(p) === 'organ_heart'));
  assert.equal(new Set(structures.map((p) => p.id)).size, step.keys.length);
  assert.equal(step.oxygenated, i >= 6);
  assert.ok(step.ko && step.en && step.detail && step.explanation);
}
assert.deepEqual(AnatomyBook.heartPath[2].keys, ['FJ2421', 'FJ2433', 'FJ2436']);
assert.deepEqual(AnatomyBook.heartPath[8].keys, ['FJ2420', 'FJ2432']);

// A hollow cube cut through the middle has a hole in its cap.
// Test area as well as vertex location and picking ID, on all three axes.
const box = [-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1];
const faces = [
  0, 1, 2, 0, 2, 3, 5, 4, 7, 5, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0,
];
const shell = {
  positions: new Float32Array([...box, ...box.map((x) => x * 0.5)]),
  indices: new Uint32Array([...faces, ...faces.map((i) => i + 8)]),
};
const part = { key: 'hollow', id: 71, start: 0, m: 24, bounds: math.computeBounds(shell.positions) };
for (let axis = 0; axis < 3; ++axis) {
  for (const [depth, expected] of [
    [0, 3],
    [0.25, 3],
    [-0.75, 4],
    [1.25, 0],
  ]) {
    const cap = sectionTriangles(shell, [part], axis, depth);
    let area = 0;
    const x = (axis + 1) % 3,
      y = (axis + 2) % 3;
    for (let i = 0; i < cap.length; i += 12) {
      for (const j of [i, i + 4, i + 8]) {
        assert.equal(cap[j + axis], depth);
        assert.equal(cap[j + 3], part.id);
      }
      const diff = (n, k) => cap[i + 4 * n + k] - cap[i + k];
      area += Math.abs(diff(1, x) * diff(2, y) - diff(1, y) * diff(2, x)) * 0.5;
    }
    assert.ok(Math.abs(area - expected) < 1e-6, [axis, depth, area, expected].join('/'));
  }
}
assert.equal(sectionTriangles(shell, [{ ...part, key: 'FJ3553' }], 0, 0).length, 0);

// A tilted slice through a hollow wall must stay on the displayed plane
// during contraction. The x intercept stays inside both sets of x faces,
// giving a known projected area even when the three scale factors differ.
for (const pump of [0, 0.55, 1]) {
  const center = [.026, 1.303, .044], shift = [.001, -.003, .006];
  const scale = [.047, .021, .046].map(k => 1 - k * pump);
  const wall = { ...shell, positions: Float64Array.from(shell.positions, (v,i) => center[i%3] + v*.01) };
  for (const normal of [[1,.52,.31], [-1,-.52,-.31], [2,1,0]]) {
    const offset = -normal.reduce((n,k,i) => n + k*(center[i]+shift[i]), 0);
    const outlines = [];
    const { planar, vertices } = AtlasRenderer.obliqueSection(wall, [part], [...normal,offset], pump, shift, outlines);
    assert.equal(outlines.length, 1);
    assert.equal(planar.length, vertices.length);
    let area = 0;
    for (let i=0; i<vertices.length; i+=4) {
      const world = center.map((c,k) => c + (vertices[i+k]-c)*scale[k] + shift[k]);
      const distance = normal.reduce((n,v,k) => n + v*world[k], offset);
      assert.ok(Math.abs(distance)<2e-7);
      assert.equal(vertices[i+3], part.id);
      if (i%12===0) {
        const delta = (n,k) => planar[i+4*n+k] - planar[i+k];
        area += .5*Math.abs(delta(1,0)*delta(2,1)-delta(1,1)*delta(2,0));
      }
    }
    const expected = .0003*scale[1]*scale[2]*Math.hypot(...normal)/Math.abs(normal[0]);
    assert.ok(Math.abs(area-expected) < 1e-9);
    const tile = AtlasRenderer.sectionField(planar, 2, outlines);
    assert.ok(tile.coords.every(n => n > 0 && n < 1));
  }
}

// Generate two independent tiles including a hole. No atlas UV crosses
// the outer boundary. Textured and plain sections use identical triangles.
const smallShell = { ...shell, positions: shell.positions.map(n => n * 0.01) };
const bounds = math.computeBounds(smallShell.positions);
const pair = [71, 72].map(id => ({ ...part, bounds, id }));
for (let axis = 0; axis < 3; ++axis) {
  const outlines = [];
  const triangles = sectionTriangles(smallShell, pair, axis, 0, outlines);
  assert.deepEqual(triangles, sectionTriangles(smallShell, pair, axis, 0));
  assert.equal(outlines.length, 2);
  const { width, height, pixels, coords } = AtlasRenderer.sectionField(triangles, axis, outlines);
  assert.ok(width % 4 === 0 && width <= 1024 && height <= 1024);
  assert.equal(pixels.length, width * height);
  assert.equal(coords.length, triangles.length / 2);
  assert.ok(coords.every(n => n > 0 && n < 1));
  assert.notEqual(coords[0], coords[outlines[1].start / 2]);
  for (const { start, end } of outlines) {
    // Some edges of a cut triangle are interior diagonals. Only the real
    // polygon and hole edges should have zero distance.
    const samples = [];
    for (let i = start; i < end; i += 4) {
      const u = Math.floor(coords[i / 2] * width);
      const v = Math.floor(coords[i / 2 + 1] * height);
      samples.push(pixels[u + v * width]);
    }
    assert.ok(Math.min(...samples) <= 2);
  }
  assert.ok(pixels.some(pixel => pixel > 120));
}

// Pick rays must still hit the target when toolbars shift the projection.
const cam = new math.OrbitCamera({ target: [0, 0, 0], radius: 2, yaw: 0, pitch: 0 });
const rect = { left: 37, top: 11, width: 720, height: 580 };
for (const [top, bottom] of [
  [0, 0],
  [30, 155],
  [130, 48],
]) {
  cam.setFrameInsets(top, bottom, rect.height);
  const ray = cam.pickRay(rect.left + rect.width / 2, rect.top + (rect.height + top - bottom) / 2, rect);
  assert.ok(Math.hypot(ray.direction[0], ray.direction[1]) < 1e-5 && ray.direction[2] < -0.999);
}

// Hardware sectioning is valid only when the whole near rectangle is on
// the discarded side. Crops and toolbar insets change the corner rays.
for (const aspect of [.42, 1, 2.33]) {
  const camera = new math.OrbitCamera({ target:[0,0,0], radius:1, yaw:0, pitch:0 });
  camera.setFrameInsets(91, 38, 750);
  camera.near = .01;
  for (const crop of [false, true]) {
    const m = camera.getViewProjMatrix(aspect);
    if (crop) for (let i=0; i<16; i+=4) {
      m[i] = m[i]*1.7 + m[i+3]*.63;
      m[i+1] = m[i+1]*1.4 - m[i+3]*.28;
    }
    const front = AtlasRenderer.nearSectionScale(m, camera, [.4,.23,-1,0]);
    assert.ok(front > 0);
    assert.equal(AtlasRenderer.nearSectionScale(m, camera, [0,0,-1,.998]), 0);
    assert.equal(AtlasRenderer.nearSectionScale(m, camera, [0,0,1,0]), 0);
    for (const u of [-1,1]) for (const v of [-1,1]) {
      const x=(u+m[8])/m[0], y=(v+m[9])/m[5];
      assert.ok(front*(x*.4+y*.23+1) <= 1.501);
    }
  }
}

// The projection has a 0.1 mm minimum even when a close-up requests
// a smaller near distance. A cut through that gap must keep the usual
// near plane. Facing the cut from its other side also uses the shader.
{
  const camera = new math.OrbitCamera({target:[0,0,0],radius:.00079,yaw:0,pitch:0});
  camera.minRadius = .00014;
  camera.radius = .00079;
  camera.near = .000018;
  const view = camera.getViewProjMatrix(1.24);
  const eyeZ = camera.getEyePosition()[2];
  assert.ok(AtlasRenderer.nearSectionScale(view,camera,[0,0,-1,eyeZ-.00037]) > 0);
  assert.equal(AtlasRenderer.nearSectionScale(view,camera,[0,0,-1,eyeZ-.000065]),0);
  assert.equal(AtlasRenderer.nearSectionScale(view,camera,[0,0,1,-eyeZ+.00037]),0);
}

// Cull only boxes that cannot cover the sample. Exercise the camera
// inset, off-axis perspective, tap coordinates and a box across a plane.
{
  const camera = new math.OrbitCamera({target: [0, 0.86, 0.01], radius: 2.64, yaw: 0.19, pitch: -0.05});
  const w = 711, h = 697;
  camera.setFrameInsets(111, 54, h);
  const m = camera.getViewProjMatrix(w / h);
  const full = AtlasRenderer.clipTest(m, null, w, h);
  const tapped = AtlasRenderer.clipTest(m, { x: 0.5, y: 0.5 }, w, h);
  assert.ok(full(outerSkin.parts[0]) && tapped(outerSkin.parts[0]));
  assert.ok(!tapped(ref.parts.find(p => p.key === 'FJ1317')));
  assert.ok(!full({bounds:{min: [5, 0, 0], max: [6, 2, 1]}}));
  assert.ok(full({bounds:{min: [0, 0, 0], max: [6, 2, 1]}}));
  for (const p of ref.parts) {
    const [x,y,z] = math.Vec3.transformMat4(p.bounds.center, m);
    if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 1) continue;
    assert.ok(full(p), p.key);
    assert.ok(AtlasRenderer.clipTest(m, {x: (1+x)/2, y: (1-y)/2}, w, h)(p), p.key);
  }
}

// A vertical view still has a stable screen up direction. Panning along it
// moves the look-at point within the section, without changing its depth.
for(const pitch of [Math.PI/2,-Math.PI/2,0.7,-0.6]){
  const camera = new math.OrbitCamera({target:[0,0,0],radius:1.5,yaw:.65,pitch});
  const eye = camera.getEyePosition();
  const up = camera.getUpDirection();
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  assert.ok(Math.abs(dot(eye,up)) < 1e-6);
  assert.ok(camera.getViewProjMatrix(1.2).every(Number.isFinite));
  camera.pan(0,12);
  assert.ok(Math.abs(dot(eye,camera.target)) < 1e-6);
  assert.ok(dot(up,camera.target) > 0);
  const hit = camera.pickRay(300,250,{left:0,top:0,width:600,height:500});
  assert.ok(dot(eye,hit.direction)<-1.499);
}
