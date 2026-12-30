// Run only with trusted versions of the four local atlas modules.
// Keep the other assets identical and compare byte-level digests in
// separate processes. See docs/119-first-frame.md.
'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const dir = path.resolve(__dirname, '../../src/human_worldmodel/studio3d/assets');
const versions = ['body', 'body_tract', 'body_digestive', 'thorax'];
function signatures(folder) {
  const names =
    'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive digestion_view gastric_fill gastric_render'.split(
      ' ',
    );
  for (const name of names) {
    const source = versions.includes(name) ? folder : dir;
    require(path.join(source, 'hwm_' + name + '.js'));
  }
  const S = globalThis.HWMStudio;
  const all = {};
  const hash = (k, x) =>
    (all[k] = [
      x.length,
      crypto
        .createHash('sha256')
        .update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength))
        .digest('hex'),
    ]);
  const test = (k, g) => {
    hash(k + '-v', g.vertices);
    hash(k + '-i', g.indices);
  };
  for (const c of [0, 1]) {
    const a = S.Body.anatomy(!!c);
    const b = S.BodyDigestive.layers(a.layers);
    const u = S.BodyTract.layers(b);
    const t = S.Thorax.layers(u);
    for (let [k, v] of Object.entries({ b, u, t })) {
      for (let i = 0; i < v.length; i++) test(k + c + '/' + i, v[i]);
    }
    let i = -1;
    for (const l of t) {
      ++i;
      const k = c + '-' + i;
      hash(k + 'd', l.vent.offsets);
      for (const expansion of [0.01, 0.25, 0.78]) {
        const v = l.vent.project(l, S.Thorax.expansion(expansion), false);
        test(k + 't' + expansion, v);
        const w = l.vent.project(l, S.Thorax.expansion(expansion), true);
        test(k + 'o' + expansion, w);
      }
    }
    for (const vol of [75, 250, 470]) {
      for (let q of [true, false]) {
        const v = u[4].tract.project(vol, q);
        test(c + 'v' + vol + q, v);
      }
    }
    for (const id of [4, 7]) {
      const cut = b[id];
      for (const mode of ['route', 'wall', 'portal', 'pancreas']) {
        let [a, n] = cut.gut.range(mode, 0);
        hash(c + 'g' + id + mode, cut.indices.subarray(a, a + n));
      }
    }
  }

  return all;
}
if (process.argv[2] === '--worker') {
  console.log(JSON.stringify(signatures(path.resolve(process.argv[3]))));
} else {
  const folder = process.argv[2];
  if (!folder) throw Error('Expected a directory with the four trusted baseline modules');
  const read = (p) =>
    JSON.parse(execFileSync(process.execPath, [__filename, '--worker', p], { encoding: 'utf8' }));
  const before = read(path.resolve(folder));
  const after = read(dir);
  for (const [key, x] of Object.entries(before)) assert.deepEqual(after[key], x, key);
  assert.deepEqual(Object.keys(after), Object.keys(before));
  console.log('Identical buffer signatures:', Object.keys(after).length);
}
