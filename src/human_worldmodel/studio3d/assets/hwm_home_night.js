/* R&K labels sampled every 30 seconds after lights out. The optional
 * forced interval changes its own copy of the history. No model here
 * writes to HomeDay, imports a person's signal or schedules an action. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    fit = S.HomeNightData;
  const models = ['memory', 'age', 'recurrent', 'duration', 'chain', 'clock'];
  const stages = ['W', '1', '2', '3+4', 'R'],
    size = 720;
  const hot = stages.map((_, i) => stages.map((_, j) => +(i === j)));
  const decay = [2, 15, 60].map((m) => Math.exp(-0.5 / m));
  const limit = (v, a, b) => Math.max(a, Math.min(v, b));
  const bucket = (age) => limit(5 * Math.round(age / 5), 25, 95);
  const dot = (x, w) => w.reduce((v, a, i) => v + a * x[i], 0);
  // Float64 arithmetic throughout, including the PyTorch GRU candidate gate.
  function stepGRU(c, x, h) {
    const g = fit.recurrent;
    const a = hot[c].concat(x);
    const input = g.weight_ih_l0.map((w, i) => dot(a, w) + g.bias_ih_l0[i]);
    const past = g.weight_hh_l0.map((w, i) => dot(h, w) + g.bias_hh_l0[i]);
    const gate = (i) => 1 / (1 + Math.exp(-input[i] - past[i]));
    for (let i = 0; i < h.length; i++) {
      const z = gate(i + 12),
        candidate = Math.tanh(input[i + 24] + gate(i) * past[i + 24]);
      h[i] = z * h[i] + (1 - z) * candidate;
    }
    return g.weight.map((w, i) => dot(h, w) + g.bias[i]);
  }
  function create(model = 'memory', age = 40) {
    if (!models.includes(model) || !Number.isFinite(age)) throw new RangeError('night model');
    let c = 0,
      last = -1,
      run = 1,
      t = 0,
      cache = null;
    const trace = decay.map(() => hot[0].slice()),
      h = Array(12).fill(0);
    function forecast() {
      if (t >= 960) throw new RangeError('night horizon');
      const base = fit.chain[c];
      if (model === 'clock') return fit.clock[Math.floor(t / 30)].slice();
      if (model === 'chain') return base.slice();
      const u = t / 960;
      const x = [
        1,
        u,
        u * u,
        Math.exp(-t / 60),
        Math.exp(-t / 180),
        Math.log1p(run) / 4,
        +(run === 1),
        +(run <= 4),
        +(run <= 20),
      ];
      for (let i = 0; i < 5; i++) x.push(+(last === i));
      let delta;
      if (model === 'recurrent') delta = stepGRU(c, x, h);
      else {
        if (model !== 'duration') for (const row of trace) x.push(...row);
        if (model === 'age') x.push((bucket(age) - 60) / 20);
        delta = [0, 0, 0, 0, 0];
        const weights = fit[model][c];
        for (let i = 0; i < x.length; i++) for (let j = 0; j < 5; j++) delta[j] += x[i] * weights[i][j];
      }
      const z = base.map((p, i) => Math.log(p) + delta[i]);
      const max = Math.max(...z);
      const p = z.map((v) => Math.exp(v - max));
      const sum = p.reduce((v, a) => v + a, 0);
      return p.map((a) => a / sum);
    }
    function probabilities() {
      // Surveying odds twice never consumes a second recurrent step.
      cache ??= forecast();
      return cache.slice();
    }
    function observe(next) {
      if (!Number.isInteger(next) || next < 0 || next >= 5 || t >= 960) throw new RangeError('night label');
      if (!cache && model === 'recurrent') forecast();
      if (c === next) run++;
      else {
        last = c;
        c = next;
        run = 1;
      }
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 5; j++) trace[i][j] = trace[i][j] * decay[i] + (1 - decay[i]) * hot[c][j];
      cache = null;
      t++;
    }
    return { probabilities, observe };
  }
  // Mulberry32 gives one reproducible uniform per epoch, even during a
  // forced wake interval. A and B can then share the same future draws.
  function uniforms(seed, n) {
    let value = seed | 0;
    return Array.from({ length: n }, () => {
      value = (value + 0x6d2b79f5) | 0;
      let z = Math.imul(value ^ (value >>> 15), 1 | value);
      z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    });
  }
  function sample(p, u) {
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      sum += p[j];
      if (u < sum) return j;
    }
    return 4;
  }
  function simulate(
    { model = 'memory', age = 40, drive = 0.71, seed = 1, n = size, force = null } = {},
    draws,
  ) {
    if (
      !Number.isInteger(n) ||
      n < 1 ||
      n > 960 ||
      !Number.isSafeInteger(seed) ||
      !Number.isFinite(drive) ||
      drive < 0 ||
      drive > 1 ||
      (force &&
        (!Number.isInteger(force.at) ||
          force.at < 0 ||
          force.at >= n ||
          !Number.isInteger(force.length) ||
          force.length < 1 ||
          force.length > n))
    )
      throw new RangeError('night inputs');
    const sequence = create(model, age);
    const u = draws || uniforms(seed, n);
    const predicted = [],
      labels = [],
      pressure = [drive],
      minutes = [0, 0, 0, 0, 0],
      fixed = [];
    let changes = 0;
    for (let i = 0; i < n; i++) {
      const p = sequence.probabilities();
      const hold = !!force && i >= force.at && i < force.at + force.length;
      const next = hold ? 0 : sample(p, u[i]);
      predicted.push(p);
      labels.push(next);
      fixed.push(hold);
      minutes[next] += 0.5;
      if (i && next !== labels[i - 1]) changes++;
      pressure.push(S.Dynamics.sleepStep(pressure[i], 1 / 120, next !== 0));
      sequence.observe(next);
    }
    return {
      model,
      age: model === 'age' ? bucket(age) : null,
      seed,
      labels,
      predicted,
      pressure,
      minutes,
      fixed,
      changes,
    };
  }
  function origins(shown) {
    const current = shown.at,
      start = shown.start,
      at = start + current;
    const pressure = (i) => shown.run.data.pressure[i] / 100;
    const last = shown.log.findLast((row) => row.action?.kind === 'asleep');
    const wait = (1350 - (at % 1440) + 1440) % 1440;
    return {
      ...(last ? { recent: { minute: start + last.at, drive: pressure(last.at) } } : {}),
      evening: { minute: at + wait, drive: S.Dynamics.sleepStep(pressure(current), wait / 60, false), wait },
      now: { minute: at, drive: pressure(current) },
    };
  }
  function draw(config) {
    return simulate(config);
  }
  function pair({ drive, seed, model = 'memory', age = 40, force = null }, draws) {
    const a = simulate({ drive, seed }, draws),
      b = model === 'memory' && !force ? a : simulate({ drive, seed, model, age, force }, draws);
    const difference = b.labels.reduce((dt, y, i) => dt + (a.labels[i] === y ? 0 : 0.5), 0);
    return { a, b, difference };
  }
  function compare(config) {
    return pair(config);
  }
  // Regenerate the common random tape from the given epoch, retaining each
  // model's own prior history. A saved row can rebuild the entire pair.
  function branch(config, seed, keep = 0) {
    if (
      !Number.isSafeInteger(seed) ||
      !Number.isSafeInteger(config.seed) ||
      !Number.isInteger(keep) ||
      keep < 0 ||
      keep >= size
    )
      throw new RangeError('trial origin');
    const u = uniforms(seed, size);
    if (keep) {
      const prefix = uniforms(config.seed, keep);
      for (let i = 0; i < keep; i++) u[i] = prefix[i];
    }
    return { ...pair({ ...config, seed }, u), prefixSeed: config.seed, keep };
  }
  function trial(config, seed, keep = 0) {
    const { a, b, difference } = branch(config, seed, keep);
    function summary(p) {
      return { minutes: p.minutes, changes: p.changes, pressure: p.pressure.at(-1) };
    }
    return { seed, keep, difference, a: summary(a), b: summary(b) };
  }
  // A passive readout at the same 30 s boundaries as pressure. Both
  // paths start at the chosen wake reference. No pulse value feeds into
  // a transition, a random draw or the home profile.
  function pulse({ a, b }, rest, model = 'sleep') {
    const { min, max } = S.Dynamics.profile.hr;
    if (
      !Number.isFinite(rest) ||
      rest < min ||
      rest > max ||
      !['none', 'sleep', 'stages'].includes(model) ||
      a.labels.length !== b.labels.length
    )
      throw new RangeError('night pulse inputs');
    function trace(path) {
      const values = [rest];
      for (const label of path.labels)
        values.push(
          model === 'none' ? rest : S.Dynamics.nightPulse(values.at(-1), rest, label, model === 'stages'),
        );
      return values;
    }
    const left = trace(a),
      right = a === b ? left : trace(b);
    // Include the terminal boundary even if the last forced epoch ends
    // at lights-out + 6 h. Ties go to the earliest boundary.
    let peak = 0;
    for (let i = 1; i < left.length; i++)
      if (Math.abs(right[i] - left[i]) > Math.abs(right[peak] - left[peak])) peak = i;
    return { a: left, b: right, peak, rest, model };
  }
  function csv({ a, b, prefixSeed, keep }, minute, readings) {
    const branched = prefixSeed !== undefined;
    const columns = [
      'synthetic',
      'start_minute',
      'seed',
      'model',
      'age_bin',
      'epoch',
      'elapsed_s',
      'forced_wake',
      'stage',
      'w_prob',
      'one_prob',
      'two_prob',
      'slow_prob',
      'rem_prob',
      'pressure_start',
      'pressure_end',
      ...(readings ? ['waking_bpm', 'pulse_model', 'pulse_start_bpm', 'pulse_end_bpm'] : []),
      ...(branched ? ['prefix_seed', 'preserved_epochs'] : []),
    ];
    const rows = [['path', ...columns].join(',')];
    for (const [name, path] of [
      ['A', a],
      ['B', b],
    ]) {
      path.labels.forEach((v, i) => {
        rows.push(
          [
            name,
            1,
            minute,
            path.seed,
            path.model,
            path.age ?? '',
            i,
            i * 30,
            +path.fixed[i],
            stages[v],
            ...path.predicted[i],
            path.pressure[i],
            path.pressure[i + 1],
            ...(readings
              ? [
                  readings.rest,
                  readings.model,
                  readings[name.toLowerCase()][i],
                  readings[name.toLowerCase()][i + 1],
                ]
              : []),
            ...(branched ? [prefixSeed, keep] : []),
          ].join(','),
        );
      });
    }
    return new Blob([rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeNight = Object.freeze({
    models: Object.freeze(models),
    stages: Object.freeze(stages),
    size,
    bucket,
    create,
    draw,
    origins,
    compare,
    branch,
    trial,
    pulse,
    csv,
  });
})(globalThis);
