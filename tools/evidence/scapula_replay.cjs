// No trial responses enter this process. Drive the production browser
// calculators with chamber inputs, including two explicit recovery periods.
'use strict';
const root = '../../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of ['dynamics', 'thermal_network', 'regional_heat_data', 'regional_heat', 'sweat_budget'])
  require(root + key + '.js');
const { Dynamics: D, RegionalHeat: H, SweatBudget: W } = globalThis.HWMStudio;
const sum = (x) => x.reduce((a, b) => a + b, 0);
const avg = (x) => sum(x) / x.length;
function visit({ height, mass, temperature, humidity, power }, gap) {
  const events = [],
    starts = [0, 30, 60 + gap, 90 + gap * 2],
    n = starts[3] + 30;
  for (const [k, t] of starts.entries()) {
    const duration = (starts[k + 1] ?? n) - t;
    events.push(D.makeEvent('heat', t, { amount: temperature[k], humidity: humidity[k], air: 1, duration }));
    if (k) {
      events.push(D.makeEvent('ergometer', t, { amount: power[k - 1], duration: 30 }));
      events.push(D.makeEvent('water', starts[k - 1] + 30, { amount: 200 }));
    }
  }
  const run = D.plan({ height, mass, age: 29, fitness: 44 }, events, n);
  const other = D.plan({ ...run.person, thermalSweat: true }, events, n);
  const attr = (run) => {
    const s = run.data.sweat;
    return { stages: starts.map((t) => s[t + 30] - s[t]), total: s[n] };
  };
  const predict = (sex) => {
    const heat = H.trace(run, { clo: 0.1, collar: true, fat: 15, sex });
    if (heat.blocked) throw Error('Outside replay domain: ' + heat.blocked);
    const points = heat.points.slice(1).map((q) => {
      const m = W.minute(q, heat.area);
      if (!m || q.room.capped) throw Error('Unsupported replay step');
      return {
        liquid: m.liquid,
        sweat: m.sweat,
        reference: m.reference,
        demand: m.demand[3],
        effective: m.effective[3],
        skin: 0.3 * (q.skin[2] + q.skin[8]) + 0.2 * (q.skin[14] + q.skin[15]),
        deep: q.core[4],
      };
    });
    const result = {};
    for (const k of ['liquid', 'sweat', 'reference']) {
      const values = points.map((p) => p[k]);
      result[k] = { total: sum(values), stages: starts.map((t) => sum(values.slice(t, t + 30))) };
    }
    for (const k of ['demand', 'effective', 'skin', 'deep']) {
      const values = points.map((p) => p[k]);
      result[k] = starts.map((t) => avg(values.slice(t + 25, t + 30)));
      if (k === 'skin' || k === 'deep') result[k + 'All'] = starts.map((t) => avg(values.slice(t, t + 30)));
    }
    return result;
  };
  return { activity: attr(run), lagged: attr(other), male: predict('male'), female: predict('female') };
}
const rows = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(rows.map((r) => ({ straight: visit(r, 0), pause: visit(r, 10) }))));
