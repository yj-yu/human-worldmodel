/* Fit isolated meal windows locally. Mirrors learning/meal_training.py.
 * Keep private rows in this call. Only parameters and group summaries return.
 * No files, storage, imports or networking inside this module. */
(function (S) {
  'use strict';
  const P = S.Passage,
    M = S.IntakeModel;
  const D = 21,
    N = 12,
    rise = 20,
    maxBytes = 4 * 1024 * 1024,
    maxRows = 5000;
  const length = (n) => ({ length: n });
  const zeros = (n) => new Float64Array(n);
  const matrix = (n, m = n) => Array.from(length(n), () => zeros(m));
  const bins = (prefix) => Array.from(length(24), (_, i) => prefix + '_' + String(i + 1).padStart(2, '0'));
  const header = [
    'source',
    'person',
    'start_min',
    'offset_min',
    'duration_min',
    'carbs_g',
    'fat_g',
    'protein_g',
    ...bins('pre'),
    ...bins('post'),
  ];
  function check(ok, code = 'fields') {
    if (!ok) throw RangeError(code);
  }
  // The schema is numeric, so quotes may enclose a cell, but commas, escaped
  // quotes, and newlines can never be part of a valid field.
  function cells(line) {
    check(line.length <= 65536);
    return line
      .split(',')
      .map((v) => (v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v).trim());
  }
  function decimal(s) {
    check(/^[0-9]+(?:\.[0-9]+)?$/.test(s) && Number.isFinite(+s));
    return +s;
  }
  function code(s) {
    check(/^[0-9]{1,10}$/.test(s) && +s <= 2147483647);
    return +s;
  }
  function parse(line) {
    const a = cells(line);
    check(a.length === header.length);
    const source = a[0],
      id = code(a[1]),
      time = code(a[2]);
    check(time % 5 === 0 && ['local', 'synthetic'].includes(source));
    const [at, minutes, ...grams] = a.slice(3, 8).map(decimal);
    check(
      at < 5 &&
        minutes >= 1 &&
        minutes <= 120 &&
        grams[0] >= 10 &&
        grams.every((v, i) => v <= [150, 60, 75][i] + 1e-9),
      'meal',
    );
    const readings = a.slice(8).map((v) => (v ? decimal(v) : null));
    const history = readings.slice(0, 24),
      post = readings.slice(24);
    check(
      M.validHistory(history) &&
        post.every((v) => v === null || (v >= 40 && v <= 400)) &&
        post.filter(Number.isFinite).length >= 20,
      'bins',
    );
    const design = M.run(history, time % 1440, [{ at, minutes, grams }], { design: true });
    const x = zeros(D * 24),
      y = zeros(24);
    let present = 0,
      complete = true;
    for (let j = 0; j < 24; j++) {
      x.set(design[j + 1].features, D * j);
      y[j] = post[j] === null ? NaN : post[j] - history[23];
      if (post[j] !== null) present++;
      else if (j < N) complete = false;
    }
    return { source, id, time, x, y, present, complete };
  }
  function group(rows) {
    // First average within a meal over available readings, then over meals.
    const h = matrix(D, D + 1);
    for (const r of rows) {
      const rate = 1 / (rows.length * r.present);
      const { x, y } = r;
      for (let i = 0; i < 24; i++) {
        if (!Number.isFinite(y[i])) continue;
        const k = i * D;
        for (let a = 0; a < D; a++) {
          const scale = x[k + a] * rate,
            v = h[a];
          for (let b = 0; b <= a; b++) v[b] += scale * x[k + b];
          v[D] += (scale * y[i]) / 25;
        }
      }
    }
    return { h, full: rows.filter((q) => q.complete) };
  }
  function solve(groups) {
    // Cholesky of weighted normal equations with the prespecified ridge.
    const l = matrix(D),
      w = Array(D).fill(0);
    for (const { h } of groups)
      for (let a = 0; a < D; a++) {
        for (let b = 0; b <= a; b++) l[a][b] += h[a][b] / groups.length;
        w[a] += h[a][D] / groups.length;
      }
    for (let a = 0; a < D; a++) {
      l[a][a] += 0.005;
      for (let b = 0; b <= a; b++) {
        let v = l[a][b];
        for (let i = 0; i < b; i++) v -= l[a][i] * l[b][i];
        if (a === b) {
          l[a][b] = Math.sqrt(v);
          w[a] /= l[a][b];
        } else {
          l[a][b] = v / l[b][b];
          w[a] -= l[a][b] * w[b];
        }
      }
    }
    for (let a = D - 1; a >= 0; a--) {
      for (let b = a + 1; b < D; b++) w[a] -= l[b][a] * w[b];
      w[a] /= l[a][a];
    }
    return w;
  }
  function means(w, row) {
    const m = zeros(N);
    for (let i = 0; i < N; i++) {
      let q = 0;
      for (let j = 0; j < D; j++) q += w[j] * row.x[D * i + j];
      m[i] = 25 * q;
    }
    return m;
  }
  function fit(groups, source) {
    const targets = groups.filter((g) => g.full.length);
    check(targets.length, 'split');
    const weights = solve(groups),
      second = matrix(N),
      freq = zeros(N);
    let complete = 0;
    for (const g of targets) {
      const rate = 1 / (targets.length * g.full.length);
      complete += g.full.length;
      for (const r of g.full) {
        const delta = means(weights, r);
        let hit = false;
        for (let i = 0; i < N; i++) {
          delta[i] -= r.y[i];
          for (let j = 0; j <= i; j++) second[i][j] += delta[i] * delta[j] * rate;
          hit ||= r.y[i] >= rise;
          if (hit) freq[i] += rate;
        }
      }
    }
    for (let i = 0; i < N; i++) {
      second[i][i] += 1e-6;
      for (let j = 0; j < i; j++) second[j][i] = second[i][j];
    }
    const model = P.local(
      JSON.stringify({ format: 'hwm.cgm-path.v1', source, weights, second: second.map((row) => Array.from(row)) }),
    );
    return { model, freq, complete };
  }
  function scores(row, model, full, short, freq) {
    const m = means(model.weights, row),
      p = full(m, rise),
      q = short(m, rise);
    let hit = 0;
    const out = zeros(5);
    for (let i = 0; i < N; i++) {
      if (row.y[i] >= rise) hit = 1;
      out[0] += (p[i] - hit) ** 2 / N;
      out[1] += (q[i] - hit) ** 2 / N;
      out[2] += (freq[i] - hit) ** 2 / N;
    }
    out[3] = p[N - 1];
    out[4] = hit;
    return out;
  }
  function split(people, groups) {
    if (groups.length === 1) {
      const full = groups[0].full,
        quarter = Math.ceil(full.length / 4);
      check(full.length >= 2, 'split');
      const when = full[full.length - quarter].time;
      const before = people[0].filter((q) => q.time + 240 <= when);
      const embargoed = people[0].filter((q) => q.time < when).length - before.length;
      check(
        before.some((q) => q.complete),
        'embargo',
      );
      return [{ train: [group(before)], test: [{ full: full.slice(-quarter) }], embargoed }];
    }
    const n = groups.length > 64 ? 10 : groups.length;
    return Array.from(length(n), (_, i) => ({
      train: groups.filter((_, j) => j % n !== i),
      test: groups.filter((q, j) => j % n === i && q.full.length),
      embargoed: 0,
    })).filter((f) => f.test.length);
  }
  async function train(text, { signal, progress = () => {} } = {}) {
    let clock = performance.now();
    const tick = async (fraction) => {
      signal?.throwIfAborted();
      progress(fraction);
      // Yield between bounded chunks to let Stop, close and screen readers run.
      await new Promise((r) => setTimeout(r, 0));
      signal?.throwIfAborted();
      clock = performance.now();
    };
    check(
      typeof text === 'string' && text.length <= maxBytes && new TextEncoder().encode(text).length <= maxBytes,
      'size',
    );
    const lines = text
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .split('\n', maxRows + 3);
    if (lines.at(-1) === '') lines.pop();
    check(lines.length <= maxRows + 1, 'size');
    check(lines.length >= 2 && cells(lines[0]).join(',') === header.join(','), 'header');
    const byPerson = new Map();
    let source,
      complete_hours = 0;
    await tick(0);
    for (let i = 1; i < lines.length; i++) {
      try {
        const r = parse(lines[i]);
        if (!source) source = r.source;
        check(source === r.source, 'mix');
        if (!byPerson.has(r.id)) byPerson.set(r.id, []);
        byPerson.get(r.id).push(r);
        if (r.complete) complete_hours++;
      } catch (e) {
        const err = RangeError(e instanceof RangeError ? e.message : 'fields');
        err.line = i + 1;
        throw err;
      }
      if (!(i % 16) && performance.now() - clock > 14) await tick((0.25 * i) / lines.length);
    }
    const people = [...byPerson.keys()].sort((a, b) => a - b).map((k) => byPerson.get(k));
    const groups = [];
    for (const rows of people) {
      rows.sort((a, b) => a.time - b.time);
      check(
        rows.every((r, i) => !i || r.time - rows[i - 1].time >= 120),
        'overlap',
      );
      groups.push(group(rows));
      if (performance.now() - clock > 14) await tick(0.25 + (0.1 * groups.length) / people.length);
    }
    const folds = split(people, groups);
    const summary = zeros(5);
    let scored_people = 0,
      scored_meals = 0,
      rank_warning = false;
    const total = folds.reduce((s, f) => s + f.test.reduce((n, g) => n + g.full.length, 0), 0);
    check(total, 'split');
    await tick(0.35);
    for (const f of folds) {
      const { model, freq, complete } = fit(f.train, source);
      rank_warning ||= complete <= N;
      const full = P.scorer(model, 'full'),
        short = P.scorer(model, 'adjacent');
      for (const { full: rows } of f.test) {
        scored_people++;
        for (const r of rows) {
          const obs = scores(r, model, full, short, freq);
          for (let j = 0; j < 5; j++) summary[j] += obs[j] / rows.length;
          scored_meals++;
          if (performance.now() - clock > 14) await tick(0.35 + (0.62 * scored_meals) / total);
        }
      }
    }
    await tick(0.97);
    const { model } = fit(groups, source);
    const [full_score, adjacent_score, frequency_score, predicted_by_60, observed_by_60] = summary.map(
      (v) => v / scored_people,
    );
    progress(1);
    return {
      model,
      report: Object.freeze({
        source,
        people: people.length,
        meals: lines.length - 1,
        complete_hours,
        split: people.length === 1 ? 'forward' : 'person',
        folds: folds.length,
        scored_people,
        scored_meals,
        embargoed: folds[0].embargoed,
        full_score,
        adjacent_score,
        frequency_score,
        predicted_by_60,
        observed_by_60,
        rank_warning,
      }),
    };
  }
  S.PassageTrainer = Object.freeze({ train, maxBytes, maxRows });
})(globalThis.HWMStudio);
