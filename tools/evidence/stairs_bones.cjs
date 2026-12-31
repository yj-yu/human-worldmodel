'use strict';
// Native BodyParts3D surfaces and actual packed rendering matrices.
// Pass a scratch directory. No WebGL context or motion archive is required.
const os = require('node:os');
if (os.endianness() !== 'LE') throw Error('Expected little-endian host');
const root = '../../src/human_worldmodel/studio3d/assets/hwm_';
const S = (globalThis.HWMStudio = {});
for (const key of 'math atlas_data atlas_details skin_model atlas_renderer gait_data gait_rig reach_weights reach reach_props motion_jaw reach_bind reach_rig cooldown_kit cooldown_hardware stairs_data stairs_rig'.split(
  ' ',
))
  require(root + key + '.js');
const R = S.StairsRig,
  K = S.CooldownKit,
  G = S.GaitRig.skeleton,
  H = S.CooldownHardware;
const ids = '3259 3260 3275 3282 3365 3366 3381 3387'.split(' ').map((id) => 'FJ' + id);
const parts = S.AtlasRenderer.studySurfaces(ids);
const fs = require('node:fs');
const dir = process.argv[2];
if (!dir || parts.length !== 8) throw Error('Missing output directory or incomplete knees');
const segments = [];
for (const p of parts) {
  const v = Float32Array.from(p.geometry.positions),
    i = p.geometry.indices;
  fs.writeFileSync(dir + '/' + p.id + '.bin', Buffer.from(v.buffer, v.byteOffset, v.byteLength));
  fs.writeFileSync(dir + '/' + p.id + '.tri', Buffer.from(new Uint32Array(i).buffer));
  segments.push({ id: p.id, key: p.key, triangles: i.length / 3 });
}
const motion = {};
for (const side of [-1, 1]) {
  let rows = [];
  for (const mode of ['flight', 'loop'])
    for (const dir of ['up', 'down'])
      for (const rise of R.sizes) {
        const g = R.reference(dir, rise, mode);
        for (let j = 0; j < g.knots.length; j++) {
          const p = R.pose(g, j / S.StairsData.knotsPerStep);
          const matrix = (k) => {
            const q = p.bones.subarray(8 * k, 8 * k + 8),
              m = [
                [1, 0, 0],
                [0, 1, 0],
                [0, 0, 1],
              ].map((v) => G.turn(q, v));
            return [...m, G.point(q, [0, 0, 0])];
          };
          rows.push([
            p.legs[side > 0 ? 1 : 0].flex,
            matrix(G.first(side)),
            matrix(G.first(side) + 1),
            matrix(G.kneecap(side)),
          ]);
        }
      }
  motion[side] = rows;
}
fs.writeFileSync(dir + '/axes.json', JSON.stringify({ segments, motion }));
