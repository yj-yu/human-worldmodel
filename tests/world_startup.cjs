'use strict';
// Compare the suspended five-scale inspector with eager construction. A
// viewer may change context or replace a mesh before it draws the atlas.
const assert = require('node:assert/strict');
const S = require('../src/human_worldmodel/studio3d/assets/hwm_scenes_5scale.js').SceneGraph5Scale;
let epoch = 1;
const made = [];
const renderer = {
  uploadMesh(g) {
    assert.ok(g?.positions && g?.indices);
    const record = { g, epoch };
    made.push(record);
    return record;
  },
  disposeMesh(g) {
    assert.equal(g.epoch, epoch);
  },
};
const world = new S(renderer, { lazyGeometry: true });
assert.equal(made.length, 0);
world.setScale(1, null, true);
world.syncHonestyFromPayload({ body_systems: [], plugins: [], scale_views: {} });
assert.equal(world.slotNodeMap.size, 15);
assert.equal(made.length, 0);
const base = new S(null);
assert.equal(world.nodes.length, base.nodes.length);
assert.deepEqual(world.curves, base.curves);
const core = world.nodeById.get('skeleton_spine');
assert.deepEqual(core.calloutAnchor, base.nodeById.get(core.component_id).calloutAnchor);
assert.equal(made.length, 0);
assert.equal(core.proceduralGpuMesh, core.gpuMesh);
assert.equal(made.length, 1);
const slot = 'fem_l4_l5_disc',
  node = world.slotNodeMap.get(slot),
  ref = base.slotNodeMap.get(slot);
assert.deepEqual(node.proceduralGeometry, ref.proceduralGeometry);
assert.equal(made.length, 1);
world.replaceSlotMesh(slot, ref.geometry, 'test-slot.stl');
assert.equal(made.length, 3);
assert.notEqual(node.gpuMesh, node.proceduralGpuMesh);
assert.equal(node.gpuMesh.g, node.geometry);
epoch++;
world.rebuildGPUResources();
assert.equal(made.length, 6);
assert.equal(node.gpuMesh.g, node.geometry);
assert.equal(core.gpuMesh.epoch, epoch);
assert.equal(node.proceduralGpuMesh.epoch, epoch);
assert.equal(node.gpuMesh.epoch, epoch);
world.revertSlotMesh(slot, { body_systems: [], plugins: [], scale_views: {} });
assert.equal(node.geometry, node.proceduralGeometry);
assert.equal(node.gpuMesh, node.proceduralGpuMesh);
assert.deepEqual(world.getStats(), base.getStats());
for (let i = 0; i < world.nodes.length; i++) {
  const a = world.nodes[i],
    b = base.nodes[i];
  assert.equal(a.component_id, b.component_id);
  assert.deepEqual(a.geometry, b.geometry, a.component_id);
  assert.deepEqual(a.calloutAnchor, b.calloutAnchor);
  assert.equal(a.geometry, a.proceduralGeometry);
  assert.equal(a.gpuMesh, a.proceduralGpuMesh);
  assert.equal(a.gpuMesh.g, a.geometry);
  assert.equal(a.gpuMesh.epoch, epoch);
}
assert.equal(made.length, world.nodes.length + 4);
const n = made.length;
for (let i = 1; i <= 5; i++) {
  world.setScale(i, null, true);
  base.setScale(i, null, true);
  const items = (g) => g.update(0.016, 1, {}).drawItems.map(({ gpuMesh, ...state }) => state);
  assert.deepEqual(items(world), items(base));
}
assert.equal(made.length, n);
epoch++;
world.rebuildGPUResources();
assert.equal(made.length, n + world.nodes.length);

require('../src/human_worldmodel/studio3d/assets/hwm_body.js');
const { Body } = globalThis.HWMStudio;
// Exercise the packed part ID, skipped and missing groups, and the order
// of disjoint source runs and additions within each draw range.
const vertices = new Float32Array(9 * 12);
for (const [i, id] of [1, 4, 3, 4, 3, 1, 3, 9, 2].entries()) vertices[12 * i + 10] = (i << 12) | id;
const order = new Int8Array(4096).fill(-1);
order[1] = 2;
order[3] = 0;
order[4] = 3;
const layer = {
  vertices,
  indices: new Uint32Array([1, 0, 2, 4, 3, 5, 2, 1, 0, 5, 6, 7, 8, 1, 5, 7, 0, 3, 3, 4, 5]),
};
const added = [
  { group: 0, offset: 9, indices: [1, 2, 0] },
  { group: 0, offset: 12, indices: [2, 0, 1] },
  { group: 2, offset: 15, indices: [3, 2, 1] },
];
const out = Body.groupFaces(layer, order, 4, added);
assert.deepEqual([...out.limits], [0, 12, 12, 18, 24]);
assert.deepEqual(
  [...out.indices],
  [4, 3, 5, 2, 1, 0, 10, 11, 9, 14, 12, 13, 5, 6, 7, 18, 17, 16, 1, 0, 2, 3, 4, 5],
);
