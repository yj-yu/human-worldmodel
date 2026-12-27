// Internal geometric audit. Stream the positions actually drawn by the
// software body to check_thorax.py. No scans or downloaded study meshes.
'use strict';
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract breath_data lung_model thorax'.split(
  ' ',
)) {
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { Body: B, BodyTract, Thorax: T } = globalThis.HWMStudio;
function group(p) {
  if (p.group.startsWith('lung-')) return 'lung';
  if (p.key === T.diaphragm) return 'diaphragm';
  if (p.layer === 6) return 'heart';
  if (['skin', 'thorax', 'liver', 'spine', 'spleen', 'kidney'].includes(p.group)) return p.group;
  return null;
}
function parts() {
  const m = B.anatomy(),
    layers = T.layers(BodyTract.layers(m.layers)),
    mesh = {};
  for (const layer of layers) {
    const raw = layer.tract?.project(150, false) ?? layer;
    const v = raw.vertices,
      f = raw.indices;
    const table = new Map();
    for (let i = 0; i < f.length; i += 3) {
      const target = group(m.byId[v[f[i] * 12 + 10] & 4095]);
      if (!target) continue;
      const data = (mesh[target] ??= { indices: [], refs: [] });
      for (let k = i; k < i + 3; k++) {
        const id = f[k];
        if (!table.has(id)) {
          table.set(id, data.refs.length);
          data.refs.push([layer, raw, id]);
        }
        data.indices.push(table.get(id));
      }
    }
  }
  return mesh;
}
const pack = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const steps = Number(process.argv[2]),
  pumps = Number(process.argv[3]);
if (!Number.isInteger(steps) || !Number.isInteger(pumps) || steps < 1 || pumps < 1) throw Error('samples');
const rows = parts();
const print = (r) => process.stdout.write(JSON.stringify(r) + '\n');
print(Object.fromEntries(Object.entries(rows).map(([k, m]) => [k, pack(Uint32Array.from(m.indices))])));
const xyz = new Float64Array(5);
for (let j = 0; j <= steps; j++) {
  const volume = (T.LIMIT * j) / steps;
  const c = T.expansion(volume);
  const used = new Map();
  const surfaces = {};
  for (const [k, { refs }] of Object.entries(rows)) {
    const p = new Float32Array(refs.length * 3);
    for (const [i, [layer, raw, id]] of refs.entries()) {
      if (!used.has(layer)) used.set(layer, layer.vent.project(raw, c, false).vertices);
      const v = used.get(layer);
      for (let a = 0; a < 3; a++) p[i * 3 + a] = v[id * 12 + a];
    }
    if (k === 'heart') {
      surfaces.heart = [];
      for (let u = 0; u <= pumps; u++) {
        const q = new Float32Array(p.length);
        for (let i = 0; i < q.length; i += 3) {
          B.pose(p[i], p[i + 1], p[i + 2], 7, u / pumps, 0, xyz);
          q[i] = xyz[0];
          q[i + 1] = xyz[1];
          q[i + 2] = xyz[2];
        }
        surfaces.heart.push(pack(q));
      }
    } else surfaces[k] = pack(p);
  }
  print({ volume, surfaces });
}
