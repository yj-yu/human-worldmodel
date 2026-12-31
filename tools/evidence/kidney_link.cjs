// Replay the exact browser solver and export the recruited circuit inputs.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const folder = path.join(__dirname, '..', '..', 'src', 'human_worldmodel', 'studio3d', 'assets');
const S = (globalThis.HWMStudio = {});
for (const k of [
  'pulse_data',
  'pulse_wave',
  'perfusion_data',
  'perfusion',
  'kidney_data',
  'kidney',
  'kidney_link',
])
  require(path.join(folder, 'hwm_' + k + '.js'));
const L = S.KidneyLink;
async function main() {
  const { states, changes } = JSON.parse(fs.readFileSync(0, 'utf8'));
  const tree = await S.Kidney.prepare();
  const circuits = states.map(([output, share, rest]) => {
    const c = L.state(output, share, rest),
      { model } = c;
    const branches = model.rows.slice(1).map((row) => ({
      id: row.id,
      parent: row.parent,
      R: model.cells.slice(row.first, row.end).reduce((a, b) => a + b.R, 0),
      load: row.load?.resistance || 0,
    }));
    const sides = [0, 1].map((i) => {
      const net = L.prepare(c, i);
      return {
        before: net.before,
        response: net.response,
        estimated: changes.map(({ vessel, scale }) => {
          const info = L.solve(tree, net, tree.index.get(vessel), scale);
          return {
            after: info.after,
            ratio: info.ratio,
            inlet: info.inlet,
            initial: info.initial,
            supported: info.inRange,
            flow: info.current?.total ?? null,
            error: info.error,
            alternative: info.alt,
          };
        }),
      };
    });
    return { branches, legG: model.legG, output, sides };
  });
  process.stdout.write(JSON.stringify(circuits) + '\n');
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
