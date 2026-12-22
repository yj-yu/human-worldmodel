'use strict';
// Receive only model settings, no participant observations. Use a binary
// output so rounding to display precision never hides a solver discrepancy.
const fs = require('node:fs');
require('../../src/human_worldmodel/studio3d/assets/hwm_dynamics.js');
const D = globalThis.HWMStudio.Dynamics;
const { person, n, start, rates, drinks } = JSON.parse(fs.readFileSync(0, 'utf8'));
const events = drinks.map(({ at, ...values }) => D.makeEvent('meal', at, values));
for (const [a, b] of rates) {
  const { mass, data } = D.liquidTransport({ person, n, start, events }, a, b);
  const { consumed, stomach, intestine, absorbed, systemicRate } = mass;
  for (const values of [consumed, stomach, intestine, absorbed, systemicRate, data.glucose, data.insulin]) {
    process.stdout.write(Buffer.from(values.buffer, values.byteOffset, values.byteLength));
  }
}
