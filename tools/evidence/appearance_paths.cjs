'use strict';
// Freeze the actual browser equations and the published complete-sample fits.
// No external mean or chart value is an input to this entry point.
const path = require('node:path');
const assert = require('node:assert/strict');
const assets = path.resolve(__dirname, '../../src/human_worldmodel/studio3d/assets');
globalThis.HWMStudio = {};
for (const item of ['dynamics', 'flux_data', 'transit', 'transit_data']) {
  require(path.join(assets, 'hwm_' + item + '.js'));
}
const { Dynamics: D, Transit: T, TransitData: params, FluxData: train } = globalThis.HWMStudio;
const dose = D.makeEvent('meal', 0, { amount: 75, gi: 1, duration: 5, drinkRate: 2.5 });
const mass = D.metabolism(D.plan(train.inputs, [dose], 120)).mass;
const range = Array.from({ length: 121 }, (_, i) => i);
const fixed = range.map((i) => mass.systemicRate[i]);
for (const [i, t] of train.times.entries()) assert.ok(Math.abs(fixed[t] - train.model.rate[i]) < 0.000006);
const fits = {};
for (const key of ['joint', 'glucose', 'pooled_joint', 'pooled_glucose']) {
  const result = T.predict(params.weights[key], [1, 0, 0]);
  assert.ok(result.error < 1e-9);
  fits[key] = { rate: Array.from(result.rate), glucose: Array.from(result.glucose) };
}
const observed = ['BR', 'FE', 'BE'].map((k) => train.arms[k].rate.mean);
const output = { times: train.times, observed, fixed, fits };
process.stdout.write(JSON.stringify(output) + '\n');
