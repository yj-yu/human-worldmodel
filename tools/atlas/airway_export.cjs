'use strict';
// Export only already decoded BodyParts3D 3.0 reference triangles to a temporary directory.
// No network and no output in the source tree.
const fs = require('node:fs'),
  path = require('node:path');
const target = process.argv[2];
if (!target || require('node:os').endianness() !== 'LE')
  throw Error('Expected a temporary directory and little-endian storage');
for (const name of [
  'math',
  'atlas_data',
  'atlas_details',
  'skin_model',
  'atlas_renderer',
  'breath_data',
  'lung_model',
])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const study = globalThis.HWMStudio.Lung.model();
for (const mesh of study.meshes.slice(0, 7)) {
  for (const key of ['base', 'batch']) {
    const { positions, indices } = mesh[key].geometry;
    for (const [suffix, data] of [
      ['v', Float32Array.from(positions)],
      ['f', Uint32Array.from(indices)],
    ]) {
      fs.writeFileSync(path.join(target, mesh.id + '-' + key + '.' + suffix), Buffer.from(data.buffer), {
        flag: 'wx',
      });
    }
  }
}
