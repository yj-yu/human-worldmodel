/* Geometry input for stairs_paths.py. Reuse the actual shoe profile,
 * bind locations and quantized forefoot weights at both resolutions. */
'use strict';
const dir = '../../src/human_worldmodel/studio3d/assets/hwm_';
const S = (globalThis.HWMStudio = { ReachRig: { joints: 58 } });
for (const key of ['gait_rig', 'reach_props', 'cooldown_kit', 'cooldown_hardware'])
  require(dir + key + '.js');
const K = S.CooldownKit;
const hull = K.support(1).map(({ p, toe }) => [...p, toe]);
const shell = new Map();
for (const detail of [false, true]) {
  const gear = S.CooldownHardware.builder(detail);
  K.buildShoe(1, { ...gear, grip: true });
  const { vertices: v, weights: w, count } = gear.finish();
  for (let i = 0; i < count; i++) {
    const x = 12 * i,
      j = 8 * i;
    if (w[j + 4] !== 0) continue;
    const row = [...v.subarray(x, x + 3), w[j + 6] / 255];
    shell.set(row.join('/'), row);
  }
}
process.stdout.write(JSON.stringify({ joints: S.GaitRig.lengths, hull, shell: [...shell.values()] }));
