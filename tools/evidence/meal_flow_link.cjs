// Replay the two outlet conditions. The independent verifier receives the
// original circuits, not the browser's resistance estimates as inputs.
'use strict';
const path = require('node:path');
const folder = path.join(__dirname, '..', '..', 'src', 'human_worldmodel', 'studio3d', 'assets');
const S = (globalThis.HWMStudio = {});
for (const k of ['pulse_data', 'pulse_wave', 'perfusion_data', 'perfusion', 'meal_flow_data', 'meal_flow'])
  require(path.join(folder, 'hwm_' + k + '.js'));
const P = S.PulseWave,
  M = S.MealFlow;
const short = process.argv.includes('--quick');
function trial(a) {
  return {
    ratios: [a.ratio, ...(a.renal ?? [])],
    flows: a.after.branches.slice(1),
    error: a.error,
    miss: a.miss,
  };
}
const results = [];
for (const speed of short ? [1] : [0.75, 1, 1.25]) {
  for (const [share, rest] of [
    [0, 0],
    [0.32, 0.75],
    [0.515, 0.54],
    [S.PerfusionData.share, 0.21],
  ]) {
    const model = P.recruit(P.tree(speed), share, rest);
    const rows = [];
    const branches = model.rows.slice(1).map((r) => ({
      id: r.id,
      parent: r.parent,
      R: model.cells.slice(r.first, r.end).reduce((sum, c) => sum + c.R, 0),
      load: r.load?.resistance || 0,
    }));
    for (const volume of short ? [5040] : [2600, 5040, 10000, 18000]) {
      for (const kcal of short ? [650] : [M.limits[0], 448, M.limits[1]]) {
        for (const duration of short ? [0, 15] : [0, 5, 15]) {
          for (const time of short ? [1, 45] : [1, 15, 30, 60, 90, 120]) {
            for (const mode of ['clock', 'dose']) {
              const changes = M.curve(kcal, time + duration, duration, mode);
              const a = M.balance(model, volume, changes[1] * 1000, changes[2]);
              const b = M.preserve(model, a.before, a.after.output, a.after.sma);
              rows.push({ volume, kcal, duration, time, mode, changes, free: trial(a), fixed: trial(b) });
            }
          }
        }
      }
    }
    results.push({ speed, share, rest, legG: model.legG || 0, branches, rows });
  }
}
process.stdout.write(JSON.stringify(results) + '\n');
