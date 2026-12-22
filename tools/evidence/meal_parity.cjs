/* Use the local trainer in a second runtime. Do not emit any participant data. */
'use strict';
globalThis.HWMStudio = {};
for (const k of ['intake_data', 'intake_model', 'passage_data', 'passage', 'passage_training']) {
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
}
const { train } = globalThis.HWMStudio.PassageTrainer;
train(require('node:fs').readFileSync(0, 'utf8')).then(
  (result) => process.stdout.write(JSON.stringify(result)),
  () => {
    process.stderr.write('Check training windows and splitting criteria.\n');
    process.exitCode = 1;
  },
);
