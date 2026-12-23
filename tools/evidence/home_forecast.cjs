/* Generate independent synthetic decisions with the actual room and body.
 * No player files are accepted. Pipe one split at a time into home_forecast.py. */
'use strict';
const assert = require('node:assert/strict');
for (const m of 'food_data foods dynamics session home_map home_day home_air home_player home_tray time_use_data home_rhythm home_living home_forecast'.split(
  ' ',
))
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + m + '.js');
const {
  HomeMap: M,
  HomeDay: H,
  Foods: F,
  Dynamics: D,
  HomeLiving: L,
  HomeForecast: X,
} = globalThis.HWMStudio;
const splits = {
  train: [20261223, 4096],
  dev: [20261224, 512],
  ordinary: [20261225, 512],
  challenge: [20261226, 1024],
};
const novel = ['pie', 'apple'];
const known = F.labels.filter((k) => !novel.includes(k));
function random(seed) {
  function integer(a, b) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return a + Math.floor((seed / 4294967296) * (b + 1 - a));
  }
  function item(options) {
    return options[integer(0, options.length - 1)];
  }
  return { integer, item };
}
function start(i, { integer: u, item: pick }, challenge = false) {
  const person = {
    age: u(20, 65),
    mass: u(475, 1080) / 10,
    height: u(1510, 1960) / 10,
    hr: u(48, 84),
    fitness: u(25, 61),
    glucose: u(76, 112),
    thermalSweat: !!u(0, 1),
  };
  const clock = u(0, 1439),
    wake = (clock - u(0, 1100) + 1440) % 1440;
  const night = u(4, 10);
  let day = H.initial(H.fresh(person, clock, wake, night));
  day = H.climate(day, challenge ? u(32, 36) : u(20, 31), u(20, 95), u(1, 40) / 10);
  day = H.vent(day, pick([0, 0, 0, 10, 25, 50, 75, 100]), u(2, 20) / 2);
  function use(id, input) {
    day = H.use(day, M.stations[id][0], id, input);
  }
  function rest(n) {
    if (n) day = H.wait(day, n);
  }
  const meal = challenge ? pick(novel) : pick(known);
  const type = challenge && i % 2 === 0 ? 3 : u(0, 7);
  const bike = [3, 4, 6].includes(type);
  const fed = [2, 4, 5, 7].includes(type);
  const drank = [1, 5, 6].includes(type);
  if (drank) use('sink', { kind: 'water', duration: u(1, 5), amount: u(40, 650) });
  if (fed) {
    const portion = F.meal([F.entry(meal, pick([0.5, 1]))]);
    const minutes = pick([portion.duration, u(1, portion.duration - 1)]);
    const offered = { kind: 'meal', ...portion };
    use('table', minutes === portion.duration ? offered : D.serve(offered, minutes));
  }
  if (bike) use('bike', { kind: 'ergometer', duration: u(5, 36), amount: u(50, 165), rpm: u(55, 100) });
  if (type === 7) use('toilet', { kind: 'void', amount: 100 });
  rest(challenge ? u(21, 110) : pick([0, u(1, 18), u(20, 60), u(21, 155)]));
  if (!challenge && u(0, 10) === 0) use('toilet', { kind: 'void', amount: 100 });
  day = H.walk(day, pick([u(0, 7499), u(6500, 7499)]) / 100);
  // Freeze the eleven originally sampled destinations and their order.
  const places = [
    'window',
    'sofa',
    'table',
    'sink',
    'coffee',
    'fridge',
    'bike',
    'bed',
    'desk',
    'basin',
    'toilet',
  ];
  const position = pick([M.spawn, ...places.map((id) => M.stations[id][0])]);
  const opts = {
    minutes: 60,
    carbs: challenge ? u(52, 60) : u(0, 60),
    energy: u(0, 120),
    retained: u(0, 250),
    pressure: u(25, 90),
    bladder: u(100, 500),
    roomCO2: u(450, 720),
  };
  const plan = L.start(day, opts);
  const accept = ({ job }) => {
    if (job.input.kind !== 'meal') return true;
    return D.offered(job.input).items.every((x) => novel.includes(x.id) === challenge);
  };
  const group = L.menu(day, position, plan);
  group.rows = group.rows.filter(accept);
  assert.equal(group.base, group.rows[0]);
  assert(group.rows.length >= 4 && day.at + 30 === group.horizon);
  if (challenge) for (const id of novel) assert(group.rows.some((r) => r.job.input.items?.[0].id === id));
  return { group, position, person: Object.values(person), type };
}
function sample({ group, person, type }) {
  const { day, plan } = group;
  const current = X.read(day, plan),
    context = X.context(day),
    history = X.history(day);
  const terms = ['energy', 'retained', 'bladder', 'roomCO2', 'pressure'];
  const options = group.rows.map((r) => {
    // Take the candidate features and fixed cost before solving the body.
    const x = X.action(day, r);
    const known = L.assess(group, r, plan.goal).cost;
    const fixed = Object.entries(known)
      .filter(([k]) => !terms.includes(k))
      .reduce((s, [, v]) => s + v, 0);
    const outcome = X.read(r.evaluate(), plan);
    const exact = L.assess(group, r, Object.fromEntries(X.keys.map((k, j) => [k, outcome[j]])));
    const kind = r.job.input.kind;
    const food = kind === 'meal' ? D.offered(r.job.input).items[0].id : null;
    return { x, fixed, kind, food, outcome, cost: exact.score };
  });
  return {
    person,
    type,
    temperature: day.temperature,
    goal: terms.map((k) => plan.goal[k]),
    current,
    context,
    history,
    options,
  };
}
function* decisions(split, count) {
  if (!Object.hasOwn(splits, split)) throw Error('Expected train, dev, ordinary or challenge');
  const [seed, n] = splits[split],
    rng = random(seed);
  for (let i = 0; i < (count ?? n); i++) yield start(i, rng, split === 'challenge');
}
if (require.main === module) {
  const split = process.argv[2],
    limit = process.argv[3] ? Number(process.argv[3]) : undefined;
  for (const d of decisions(split, limit)) console.log(JSON.stringify(sample(d)));
}
module.exports = { splits, decisions, sample, random, start };
