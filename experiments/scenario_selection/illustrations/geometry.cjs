// SPDX-License-Identifier: MIT
// Export only geometry. The host decoder and atlas retain their own terms.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function extract(destination) {
  if (!destination) throw Error('Usage: node geometry.cjs EMPTY_OUTPUT_DIRECTORY');
  const assets = path.resolve(__dirname, '../../../src/human_worldmodel/studio3d/assets');
  const source = path.join(assets, 'hwm_atlas_data.js');
  const digest = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
  for (const name of ['math', 'atlas_data', 'skin_model', 'atlas_renderer']) {
    require(path.join(assets, 'hwm_' + name + '.js'));
  }
  const { groups } = globalThis.HWMStudio.AtlasRenderer.decodeAtlas(false);
  const parts = [];
  fs.mkdirSync(destination, { recursive: true });
  const stream = fs.openSync(path.join(destination, 'atlas.bin'), 'wx');
  let offset = 0;
  function save(array) {
    const begin = offset;
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    for (let i = 0; i < bytes.length; ) {
      const written = fs.writeSync(stream, bytes, i, bytes.length - i);
      if (!written) throw Error('Could not write mesh data');
      i += written;
      offset += written;
    }
    return begin;
  }
  try {
    for (const { parts: members, geometry } of groups.values()) {
      const { positions, indices } = geometry;
      for (const { key, name, group, n, m, vertex, start } of members) {
        const vertices = positions.subarray(vertex * 3, (vertex + n) * 3);
        const triangles = indices.slice(start, start + 3 * m);
        if (vertices.length !== 3 * n || triangles.length !== 3 * m) throw Error('Size of ' + key);
        for (let i = 0; i < triangles.length; i++) {
          triangles[i] -= vertex;
          if (triangles[i] >= n) throw Error('Triangle outside ' + key);
        }
        parts.push({ key, name, group, n, m, xyz: save(vertices), ijk: save(triangles) });
      }
    }
  } finally {
    fs.closeSync(stream);
  }
  const metadata = {
    credit: 'BodyParts3D, © The Database Center for Life Science (DBCLS)',
    license: 'https://creativecommons.org/licenses/by/4.0/',
    source: 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html',
    changes: 'Converted from the project reference meshes into part-local arrays.',
    sha256: digest,
    byteOrder: require('node:os').endianness(),
    bytes: offset,
    parts,
  };
  fs.writeFileSync(path.join(destination, 'atlas.json'), JSON.stringify(metadata) + '\n', { flag: 'wx' });
  console.log(parts.length + ' reference meshes from atlas ' + digest.slice(0, 12));
}

try {
  extract(process.argv[2]);
} catch (error) {
  // Avoid writing a one-line mesh payload to the console in a stack trace.
  console.error(error.message.slice(0, 280));
  process.exitCode = 1;
}
