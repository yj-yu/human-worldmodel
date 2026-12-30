/* Food-response experiments. Frozen fold averages and the all-visit
 * exploration head live on separate paths. All values are baseline changes.
 * The nine-feature readout never enters the body's state transition. */
(function (S) {
  'use strict';
  const A = S.FruitData,
    F = A.exploration;
  const foods = ['CONTROL', 'PRODUCT', 'SLOW', 'DOSE', 'FIBRE', 'WHOLE', 'BLEND'];
  const pairs = [
    'SLOW-PRODUCT',
    'DOSE-PRODUCT',
    'FIBRE-PRODUCT',
    'CONTROL-PRODUCT',
    'WHOLE-PRODUCT',
    'BLEND-WHOLE',
  ];
  const limits = { grams: [30, 50, 1], fiber: [4, 10, 1], ratio: [1.2, 1.8, 0.1], minutes: [2, 30, 1] };
  const names = Object.keys(limits);
  const require = (ok, code) => {
    if (!ok) throw new RangeError(code);
  };
  const fromArray = (a) => Object.fromEntries(names.map((k, i) => [k, a[i]]));
  function recipe(code) {
    require(foods.includes(code), 'food');
    return fromArray(F.conditions[code]);
  }
  function validate(row) {
    const checked = {};
    for (const key of names) {
      const [a, b, step] = limits[key],
        v = row[key];
      require(Number.isFinite(v) &&
        v >= a &&
        v <= b &&
        Math.abs(v / step - Math.round(v / step)) < 1e-7, key);
      checked[key] = v;
    }
    return checked;
  }
  const parameters = (q) => (typeof q === 'string' ? recipe(q) : validate(q));
  function world(input, original) {
    // The evidence reference always uses a fresh standard body. Users can
    // send the recipe, never any measurements, to a separate temporary trial.
    const { grams: g, fiber: f, minutes: d } = parameters(input);
    const changes =
      input === 'CONTROL'
        ? { amount: g, duration: d, drinkRate: 2.5 }
        : { amount: g + f, fiber: f, duration: d };
    return S.Dynamics.plan(
      original?.person ?? {},
      [S.Dynamics.makeEvent('meal', 0, changes)],
      original ? Math.max(360, original.n) : 120,
      original?.start ?? 480,
    );
  }
  function signal(row) {
    return S.TissueSignal.trace(world(row), 9.7).path;
  }
  const unit = (path, channel) => (channel === 'sensor' ? path.fluid : path.blood);
  function changes(path, channel, clock) {
    require(F.channels.includes(channel), 'channel');
    const source = unit(path, channel);
    return clock.map((t) => source[t] - source[0]);
  }
  function estimate(row, t, channel, method = 'correction') {
    const index = F.channels.indexOf(channel);
    require(index >= 0 && ['direct', 'correction'].includes(method), 'channel');
    require(Number.isInteger(t) && t >= 0 && t <= 120, 'clock');
    const { grams, fiber, minutes, ratio } = parameters(row);
    const mix = [1, ratio / (1 + ratio), fiber / 10];
    let answer = 0;
    for (const [j, peak] of F.knots_min.entries()) {
      let wave = 0;
      for (let i = 0; i < Math.min(minutes, t); i++) {
        const u = (t - i - 0.5) / peak;
        wave += u * u * Math.exp(2 - 2 * u);
      }
      const offset = 3 * j;
      for (let k = 0; k < 3; k++) answer += wave * mix[k] * F[method][offset + k][index];
    }
    return (answer * F.scale * grams) / 50 / minutes;
  }
  const difference = (a, b) => a.map((v, i) => v - b[i]);
  // Each paired contrast was fitted with BOTH conditions held out. Never
  // subtract two different individual-meal test folds.
  function study(section, code, channel = 'capillary', get = signal) {
    const pair = section === 'contrasts';
    require((pair ? pairs : section === 'meals' ? foods : []).includes(code), 'case');
    require(F.channels.includes(channel), 'channel');
    const paths = code.split('-').map((c) => get(c));
    const clocks = A.clock;
    const source = A[section][channel].cases[code];
    const single = changes(paths[0], channel, clocks);
    const solver = pair ? difference(single, changes(paths[1], channel, clocks)) : single;
    const add = (a) => [0, ...a];
    const [low, high] = source.observed.interval;
    return {
      channel,
      section,
      code,
      paths,
      clock: clocks,
      solver,
      observed: add(source.observed.mean),
      low: add(low),
      high: add(high),
      corrected: add(source.predicted.corrected),
      mean: add(source.predicted.mean),
      mae: source.mae,
      average: source.average,
      predictedAverage: source.predictedAverage,
    };
  }
  function trial(recipe, channel = 'capillary') {
    const row = validate(recipe);
    const path = signal(row);
    const clock = Array.from({ length: 121 }, (_, i) => i);
    const solver = changes(path, channel, clock);
    return {
      section: 'edit',
      channel,
      code: 'edit',
      row,
      clock,
      paths: [path],
      solver,
      corrected: clock.map((t, i) => solver[i] + estimate(row, t, channel)),
      direct: clock.map((t) => estimate(row, t, channel, 'direct')),
    };
  }
  function csv(result, includeFit = false) {
    const { clock, section, channel, code } = result;
    const manual = section === 'edit';
    const cols = manual
      ? includeFit
        ? ['solver', 'corrected']
        : ['solver']
      : ['observed', 'low', 'high', 'solver', 'corrected', 'mean'];
    const header = ['source', 'challenge', 'channel', 'minute', ...cols.map((k) => k + '_delta_mg_dl')];
    if (manual) header.push('available_g', 'fiber_g', 'fructose_glucose', 'duration_min');
    const rows = [header.join(',')];
    for (const [i, t] of clock.entries()) {
      const row = [
        manual ? (includeFit ? 'exploration_full_fit' : 'simulation') : section + '_held_out',
        code,
        channel,
        t,
        ...cols.map((k) => result[k][i].toFixed(5)),
      ];
      if (manual) row.push(...names.map((k) => result.row[k]));
      rows.push(row.join(','));
    }
    return rows.join('\r\n') + '\r\n';
  }
  for (const v of Object.values(limits)) Object.freeze(v);
  S.FruitModel = Object.freeze({
    foods: Object.freeze(foods),
    pairs: Object.freeze(pairs),
    limits: Object.freeze(limits),
    recipe,
    validate,
    world,
    signal,
    estimate,
    study,
    trial,
    csv,
  });
})(globalThis.HWMStudio);
