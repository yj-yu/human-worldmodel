/* Fit one shared transition to the HuMet population sums. This experiment is
 * deliberately independent of the whole-body, CGM and urinary mass models. */
(function (S) {
  'use strict';
  const data = S.HumetData,
    { settings, population, validation } = data;
  const { center, scale, events, decay } = settings;
  const sides = ['A', 'B'];
  const valid = (ok, code) => {
    if (!ok) throw new RangeError('HuMet ' + code);
  };
  const signal = () => [0, 0, 0];
  const lanes = () => Array(decay.length).fill(0);
  const plus = (a, b) => a.map((x, i) => x + b[i]);
  const difference = (a, b) => a.map((x, i) => b[i] - x);
  const product = (a, b) => a.map((x, i) => b[i] * x);
  const relative = (a) => a.map((x, i) => x / scale[i]);
  const standard = (a) => relative(difference(center, a));
  const factors = ['level', 'breakfast', 'plan', 'history', 'floor', 'measurement'];
  const penalties = [0.1, 1, 10, 100];
  const limits = [
    [50, 195],
    [0, 126],
    [4, 60],
  ];
  const dimensions = 1 + center.length + decay.length + center.length;
  valid(
    population.xx[0][0] === data.participants * data.pairs && population.xx.length === dimensions,
    'population',
  );

  // Cholesky solve for all three outputs. The intercept is unpenalized.
  // Omitting memory removes its three rows and columns before the refit.
  function train(memory = true, penalty = 1, objective = 'hourly') {
    valid(objective === 'hourly' || objective === 'trajectory', 'objective');
    valid(typeof memory === 'boolean' && penalties.includes(penalty), 'settings');
    const n = memory ? dimensions : dimensions - 3;
    const l = population.xx.slice(0, n).map((row) => row.slice(0, n));
    const w = population.xy.map((row, i) => (i < n ? row.slice() : signal()));
    for (let i = 0; i < n; i++) {
      if (i !== 0) l[i][i] += penalty;
      for (let j = 0; j <= i; j++) {
        let v = l[i][j];
        for (let k = 0; k < j; k++) v -= l[i][k] * l[j][k];
        if (i === j) valid(v > 0, 'rank');
        l[i][j] = i === j ? Math.sqrt(v) : v / l[j][j];
      }
      w[i] = w[i].map((v, h) => {
        for (let j = 0; j < i; j++) v -= l[i][j] * w[j][h];
        return v / l[i][i];
      });
    }
    for (let i = n - 1; i >= 0; i--)
      w[i] = w[i].map((v, h) => {
        for (let j = i + 1; j < n; j++) v -= l[j][i] * w[j][h];
        return v / l[i][i];
      });
    valid(
      w.every((row) => row.every(Number.isFinite)),
      'weights',
    );
    const initial = { memory, penalty, weights: w, objective: 'hourly' };
    return objective === 'trajectory' ? S.HumetFit.train(initial, l) : initial;
  }
  function read(model, x, offset = 0) {
    const out = signal();
    x.forEach((v, i) => {
      for (let c = 0; c < out.length; c++) out[c] += model.weights[i + offset][c] * v;
    });
    return out;
  }
  const blankUpdates = () => Array.from({ length: 3 }, () => ({ readings: [null, null, null], gain: 1 }));
  const taken = (r) => r.readings.some((x) => x !== null);
  function fresh(side) {
    valid(sides.includes(side), 'visit');
    const labs = population.onset[side];
    return {
      updates: blankUpdates(),
      labs: labs.map((row) => row.slice()),
      morning: side === 'A' ? 'formula' : 'glucose',
      plan: ['formula', 'none', 'none', 'none'],
    };
  }
  function same(a, b) {
    return (
      (a.updates ?? blankUpdates()).every((r, i) => {
        const other = (b.updates ?? blankUpdates())[i];
        return (!taken(r) || r.gain === other.gain) && r.readings.every((x, j) => x === other.readings[j]);
      }) &&
      a.morning === b.morning &&
      a.plan.every((v, i) => v === b.plan[i]) &&
      a.labs.every((r, i) => r.every((v, j) => v === b.labs[i][j]))
    );
  }
  function add(traces, event, age) {
    if (event === 'none') return;
    const j = events.indexOf(event) * 2;
    valid(j >= 0, 'event');
    for (let i = j; i <= j + 1; i++) traces[i] += decay[i] ** age;
  }
  function rollout(model, visit, ignore = false) {
    const { labs, morning, plan, updates = blankUpdates() } = visit;
    valid(
      Array.isArray(updates) &&
        updates.length === 3 &&
        Array.from(updates).every(
          (row) =>
            row &&
            Number.isFinite(row.gain) &&
            row.gain >= 0 &&
            row.gain <= 1 &&
            Array.isArray(row.readings) &&
            row.readings.length === 3 &&
            Array.from(row.readings).every(
              (x, i) => x === null || (Number.isFinite(x) && x >= limits[i][0] && x <= limits[i][1]),
            ),
        ),
      'updates',
    );
    valid(
      Array.isArray(labs) &&
        labs.length === 3 &&
        labs.every(
          (r) => r.length === 3 && r.every((v, i) => Number.isFinite(v) && v >= limits[i][0] && v <= limits[i][1]),
        ),
      'observations',
    );
    valid(plan.length === 4 && ['formula', 'glucose'].includes(morning), 'schedule');
    const [early, mid, noon] = labs;
    let summary = relative(
      difference(
        noon,
        early.map((v, i) => (v + mid[i]) / 2),
      ),
    );
    let before = lanes(),
      after = lanes();
    add(before, morning, 4);
    const path = [noon.slice()],
      inputs = [],
      steps = [];
    for (let h = 0; h < 4; h++) {
      add(after, plan[h], 0);
      // The prior at h stays available for inspection. Only the input to
      // the next step can include a reading taken at h.
      const update = h && !ignore ? updates[h - 1] : null;
      const input = path[h].map((v, i) => {
        if (!update || update.readings[i] === null) return v;
        return update.gain === 1 ? update.readings[i] : v + update.gain * (update.readings[i] - v);
      });
      inputs.push(input);
      const correction = relative(difference(path[h], input));
      const x = standard(input);
      const raw = plus(center, product(scale, read(model, [1, ...x, ...plus(before, after), ...summary])));
      valid(raw.every(Number.isFinite), 'unstable');
      const value = raw.map((v) => Math.max(0, v));
      steps.push({ before, after, summary, correction, floor: relative(difference(raw, value)) });
      path.push(value);
      before = product(before, decay);
      after = product(after, decay);
      summary = summary.map((v) => v * settings.history_decay);
    }
    return { path, inputs: [...inputs, path[4].slice()], steps, hasReading: updates.some(taken) };
  }

  // Track each additive term through future hours, including the nonnegative
  // floor. This is an algebraic identity inside the fitted model, not attribution
  // of causal effects in people. The summary itself is relative to noon.
  function explain(model, left, right) {
    let terms = [
      relative(difference(left.path[0], right.path[0])),
      signal(),
      signal(),
      signal(),
      signal(),
      signal(),
    ];
    const history = [terms.map((r) => product(r, scale))];
    for (let h = 0; h < 4; h++) {
      terms = terms.map((x) => read(model, x, 1));
      const diff = (k) => difference(left.steps[h][k], right.steps[h][k]);
      terms[1] = plus(terms[1], read(model, diff('before'), 4));
      terms[2] = plus(terms[2], read(model, diff('after'), 4));
      terms[3] = plus(terms[3], read(model, diff('summary'), 4 + decay.length));
      terms[4] = plus(terms[4], diff('floor'));
      terms[5] = plus(terms[5], read(model, diff('correction'), 1));
      history.push(terms.map((r) => product(r, scale)));
    }
    return history;
  }
  function compare(model, visits) {
    const [left, right] = sides.map((k) => rollout(model, visits[k]));
    const terms = explain(model, left, right);
    const gap = left.path.map((v, h) => difference(v, right.path[h]));
    for (let h = 0; h <= 4; h++) {
      valid(
        difference(gap[h], terms[h].reduce(plus)).every((x) => Math.abs(x) < 1e-7),
        'accounting',
      );
    }
    const applied = left.hasReading || right.hasReading;
    const inputs = { A: left.inputs, B: right.inputs };
    // Unrevised paths use exactly the same fit, labs and actions.
    const originalPath = (o, k) => (o.hasReading ? rollout(model, visits[k], true).path : o.path);
    const prior = { A: originalPath(left, 'A'), B: originalPath(right, 'B') };
    return {
      applied,
      inputs,
      prior,
      A: left.path,
      B: right.path,
      gap,
      terms,
      floor: [left, right].map((o) => [signal(), ...o.steps.map((r) => product(r.floor, scale))]),
      clipped: [left, right].map((o) => o.steps.filter((r) => r.floor.some((v) => v > 0)).length),
      original: sides.every((k) => same(visits[k], fresh(k))),
    };
  }
  function evaluated() {
    const [a, b] = sides.map((k) => [population.onset[k][2], ...validation.observed[k]]);
    const gap = a.map((v, h) => difference(v, b[h]));
    const withStart = (k) => [gap[0], ...validation.predicted[k]];
    return { A: a, B: b, gap, memory: withStart('memory'), refit: withStart('refit') };
  }
  function weightsFile(model) {
    const labels = [
      'intercept',
      ...data.columns,
      ...events.flatMap((v) => [v + '_fast', v + '_slow']),
      ...data.columns.map((v) => 'history_' + v),
    ];
    return JSON.stringify(
      {
        format: 'hwm-humet-hourly/1',
        source: data.credit,
        release: data.source,
        report_sha256: data.report_sha256,
        training_people: data.participants,
        training_pairs: population.xx[0][0],
        units: ['mg/dL', 'µU/mL', 'mg/dL'],
        step_minutes: 60,
        features: labels,
        outputs: data.columns,
        ...settings,
        ...model,
        input:
          '[1, (y-center)/scale, sum of event traces, (mean of -4h and -2h labs - onset labs)/scale times history_decay^h]',
        next: 'max(0, center + scale * (input @ weights)). Unit events add 1 to both corresponding traces before prediction. Multiply traces by decay after prediction.',
        scope:
          'Population demonstration. No held-out performance applies to these weights. No individual, treatment, CGM or urine prediction.',
      },
      null,
      2,
    );
  }
  function csv(result, model, visits) {
    const rows = [
      [
        'scope',
        'hour_after_noon',
        'measure',
        'unit',
        'A',
        'B',
        'B_minus_A',
        ...(model
          ? [
              ...factors,
              'A_floor_lift',
              'B_floor_lift',
              ...sides.flatMap((k) =>
                ['original_forecast', 'reading', 'gain', 'next_input'].map((field) => k + '_' + field),
              ),
              'training_objective',
              'memory_fit',
              'penalty',
              'A_morning',
              'B_morning',
              'A_preceding_event',
              'B_preceding_event',
            ]
          : ['held_out_memory_gap', 'held_out_refit_gap']),
      ],
    ];
    for (let h = 0; h < 5; h++)
      for (let i = 0; i < 3; i++) {
        const fixed = (x) => x.toFixed(8);
        const extra = model
          ? [
              ...result.terms[h].map((v) => fixed(v[i])),
              ...result.floor.map((side) => fixed(side[h][i])),
              ...sides.flatMap((k) => {
                const row = visits[k].updates?.[h - 1],
                  reading = row?.readings[i];
                return [
                  fixed(result.prior[k][h][i]),
                  reading == null ? '' : fixed(reading),
                  reading == null ? '' : fixed(row.gain),
                  h < 4 ? fixed(result.inputs[k][h][i]) : '',
                ];
              }),
              model.objective,
              Number(model.memory),
              model.penalty,
              visits.A.morning,
              visits.B.morning,
              ...sides.map((k) => (h ? visits[k].plan[h - 1] : '')),
            ]
          : ['memory', 'refit'].map((k) => (h ? fixed(result[k][h][i]) : ''));
        rows.push([
          model ? 'population_simulation' : 'observed_means',
          h,
          data.columns[i],
          ['mg/dL', 'uU/mL', 'mg/dL'][i],
          ...['A', 'B', 'gap'].map((k) => fixed(result[k][h][i])),
          ...extra,
        ]);
      }
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  S.Humet = Object.freeze({
    sides,
    limits,
    penalties,
    factors,
    train,
    fresh,
    blankUpdates,
    same,
    compare,
    evaluated,
    weightsFile,
    csv,
  });
})(globalThis.HWMStudio);
