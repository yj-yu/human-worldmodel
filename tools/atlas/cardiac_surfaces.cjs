'use strict';
// Emit the exact float coordinates and oriented faces the viewer uses.
const assets = '../../src/human_worldmodel/studio3d/assets/hwm_';
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer'.split(' '))
  require(assets + name + '.js');
const S = globalThis.HWMStudio;
const keys = S.AtlasData.REF_INDEX.filter((r) =>
  ['chamber', 'heart', 'valves', 'coronary', 'cardiac vein'].includes(r[3]),
).map((r) => r[0]);
for (const { key, geometry: g } of S.AtlasRenderer.studySurfaces(keys)) {
  const { positions, indices } = g;
  const words = new Uint32Array([Number(key.slice(2)), positions.length, indices.length]);
  for (const data of [words, positions, Uint32Array.from(indices)])
    process.stdout.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
}
