// Replay the exact viewer code. The full-tree evaluator supplies the vessel IDs.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..', 'src', 'human_worldmodel', 'studio3d', 'assets');
require(path.join(root, 'hwm_kidney_data.js'));
require(path.join(root, 'hwm_kidney.js'));
const K = globalThis.HWMStudio.Kidney;
function toBase64(row) {
  const data = Buffer.alloc(8 * row.length);
  row.forEach((value, i) => data.writeDoubleLE(value, 8 * i));
  return data.toString('base64');
}
async function replay() {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const t = await K.prepare();
  process.stdout.write(JSON.stringify(Array.from(t.id)) + '\n');
  for (const { inlet, vessel, scale } of input) {
    const f = K.solve(t, { inlet, selected: t.index.get(vessel), scale });
    process.stdout.write(
      JSON.stringify({
        q: toBase64(f.flow),
        p: toBase64(f.pressure),
        cv: f.cv,
        equalCV: f.equalCV,
        filtration: f.affine,
        supply: [1, 0.55].map((x) => K.supply(t, f, x)),
      }) + '\n',
    );
  }
}
replay().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
