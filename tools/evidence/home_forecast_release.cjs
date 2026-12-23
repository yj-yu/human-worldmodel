/* Deployment compatibility, version 23259e1. Use the original generator,
 * rebuild the prior visits, then offer all foods. No player files enter. */
'use strict';
const assert = require('node:assert/strict');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { random, start } = require('./home_forecast.cjs');
for (const mod of ['home_forecast_data', 'home_search', 'home_sun', 'home_archive'])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const {
  HomeArchive: A,
  HomeForecast: X,
  HomePlayer: P,
  HomeLiving: L,
  HomeSearch: N,
  HomeForecastData: fit,
  HomeDay: H,
  Dynamics: D,
} = globalThis.HWMStudio;
const profile = { age: 35, mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
function replay(d, locked) {
  const { position, group } = d;
  const record = JSON.parse(
    A.dump({ day: group.day, player: { ...P.initial(), p: position }, lights: 'auto' }),
  );
  const person = { ...record.person, ...(locked ? profile : { flow: 3.7 }), renal: D.kidney() };
  function rebuild(flow) {
    const day = H.replay({ ...record, person: { ...person, flow } });
    return L.menu(day, position, L.start(day, { ...group.plan.goal, search: 'shortlist' }));
  }
  return [rebuild(3.7), rebuild(D.profile.flow.value)];
}
function run(seed, locked) {
  const count = 1024,
    rng = random(seed);
  let same = 0,
    direct = 0,
    regret = 0,
    peak = 0,
    n = 0,
    calls = 0;
  const errors = X.keys.map(() => 0);
  const options = {},
    foods = {},
    picked = {};
  function add(group, k) {
    group[k] = (group[k] ?? 0) + 1;
  }
  for (let i = 0; i < count; i++) {
    const [g, other] = replay(start(i, rng, i % 2 === 1), locked);
    assert.deepEqual(X.history(g.day), X.history(other.day));
    assert.deepEqual(X.context(g.day), X.context(other.day));
    assert.equal(g.rows.length, other.rows.length);
    const readings = g.rows.map((r, j) => {
      const { job } = r,
        kind = job.input.kind;
      add(options, kind);
      if (kind === 'meal') add(foods, D.offered(job.input).items[0].id);
      const a = r.evaluate(),
        b = other.rows[j].evaluate();
      assert.notEqual(H.value(a, 'flow'), H.value(b, 'flow'));
      assert.notEqual(H.value(a, 'stroke'), H.value(b, 'stroke'));
      assert.deepEqual(X.action(g.day, r), X.action(other.day, other.rows[j]));
      const actual = X.read(a, g.plan);
      assert.deepEqual(actual, X.read(b, other.plan));
      return { actual, score: L.assess(g, r, L.state(a, g.plan)).score };
    });
    n += g.rows.length;
    const forecast = N.propose(g, readings[0].actual);
    const all = forecast
      .map((r, j) => {
        r.output.forEach((x, k) => {
          errors[k] += Math.abs(x - readings[j].actual[k]) / g.rows.length;
        });
        return { ...r, exact: readings[j].score };
      })
      .sort((a, b) => a.exact - b.exact);
    const best = all[0],
      checked = all.filter((x) => x.keep);
    assert.equal(checked.length, 4);
    const lost = checked[0].exact - best.exact;
    calls += checked.length;
    direct += Number(best.rank === 1);
    same += Number(best === checked[0]);
    add(picked, best.row.job.input.kind);
    regret += lost;
    peak = Math.max(peak, lost);
  }
  const passed = same / count >= 0.97 && regret / count <= 0.01 && calls / n <= 0.5;
  return {
    seed,
    decisions: count,
    options,
    foods,
    chosen_by_full_search: picked,
    direct,
    same,
    agreement: same / count,
    mean_regret: regret / count,
    maximum_regret: peak,
    mae: Object.fromEntries(X.keys.map((k, i) => [k, errors[i] / count])),
    full: n,
    shortlist: calls,
    reduction: 1 - calls / n,
    flow_pairs: n,
    passed,
  };
}
const result = {
  plan: '23259e11938ac415173c3d2e132884cdec567051',
  fit: fit.fit,
  renal: D.kidney(),
  profile,
  public: run(70261223, true),
  varied: run(70261224, false),
};
const output = path.join(__dirname, 'home_forecast_release.json');
const text = JSON.stringify(result, (_, v) => (typeof v === 'number' ? Number(v.toFixed(9)) : v), 2) + '\n';
if (process.argv.includes('--check')) assert.equal(text, readFileSync(output, 'utf8'));
else writeFileSync(output, text);
for (const r of [result.public, result.varied])
  console.log(r.direct, r.same, r.decisions, r.mean_regret, r.maximum_regret, r.reduction, r.passed);
