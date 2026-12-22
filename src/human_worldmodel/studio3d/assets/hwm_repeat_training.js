/* Independent CPU implementation of learning/repeat_training.py.
 * Only numeric parameters and participant-balanced summaries leave train().
 * Row order, recipe names and person codes are never predictive features. */
(function (S) {
  'use strict';
  const format = 'hwm.cgm-repeat.v1',
    maxBytes = 512 * 1024,
    maxRows = 2000,
    modelBytes = 16384;
  const steps = [35, 40, 45, 50, 55, 60],
    header = [
      'source',
      'person',
      'start_min',
      'carbs_g',
      'fat_g',
      'protein_g',
      'pre',
      'at_10',
      'at_15',
      ...steps.map((t) => 'at_' + t),
    ];
  const specs = { average: [0], nutrients: [0, 1, 2, 3], state: [0, 4, 5, 6], joint: [0, 1, 2, 3, 4, 5, 6] };
  const valid = new WeakSet();
  const array = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const zero = () => steps.map(() => 0);
  const matrix = (n, m) => array(n, () => new Float64Array(m));
  const subtract = (b, a) => b.map((v, i) => v - a[i]);
  const checkedSource = (s) => s === 'synthetic' || s === 'local';
  const sensor = (v) => Number.isFinite(v) && v >= 40 && v <= 400;
  const check = (ok, code = 'fields') => {
    if (!ok) throw RangeError(code);
  };
  function features(grams, readings) {
    check(
      Array.isArray(grams) &&
        grams.length === 3 &&
        grams[0] >= 10 &&
        [150, 60, 75].every((lim, i) => Number.isFinite(grams[i]) && grams[i] >= 0 && grams[i] <= lim),
      'meal',
    );
    check(Array.isArray(readings) && readings.length === 3 && [...readings].every(sensor), 'sensor');
    const [pre, ten, fifteen] = readings;
    return [
      1,
      grams[0] / 50,
      grams[1] / 20,
      grams[2] / 25,
      (fifteen - 110) / 25,
      (fifteen - pre) / 20,
      (fifteen - ten) / 10,
    ];
  }
  function local(text) {
    check(
      typeof text === 'string' && text.length <= modelBytes && new TextEncoder().encode(text).length <= modelBytes,
      'model',
    );
    let m;
    try {
      m = JSON.parse(text);
    } catch {
      throw RangeError('model');
    }
    check(
      m &&
        m.format === format &&
        checkedSource(m.source) &&
        Object.keys(m).sort().join(',') === 'direct,format,joint,source',
      'model',
    );
    for (const [rows, n, hasIntercept] of [
      [m.direct, 3, 0],
      [m.joint, 7, 1],
    ]) {
      check(
        Array.isArray(rows) &&
          rows.length === n &&
          rows.every(
            (row) =>
              Array.isArray(row) &&
              row.length === steps.length &&
              row.every((v) => Number.isFinite(v) && Math.abs(v) <= 6500),
          ),
        'model',
      );
      const slopes = rows.slice(hasIntercept);
      for (let k = 0; k < steps.length; k++)
        check(Math.hypot(...slopes.map((row) => row[k])) <= (hasIntercept ? 144 : 288) + 1e-8, 'model');
      rows.forEach(Object.freeze);
      Object.freeze(rows);
    }
    valid.add(m);
    return Object.freeze(m);
  }
  const apply = (w, x) => steps.map((_, j) => 25 * w.reduce((s, row, i) => s + row[j] * x[i], 0));
  function compare(model, grams, first, second) {
    check(valid.has(model), 'model');
    const a = features(grams, first),
      b = features(grams, second);
    const left = apply(model.joint, a),
      right = apply(model.joint, b);
    return {
      first: left,
      second: right,
      subtracted: subtract(right, left),
      direct: apply(model.direct, subtract(b, a).slice(4)),
    };
  }
  function cells(line) {
    check(line.length <= 16384);
    return line
      .split(',')
      .map((v) => (v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v).trim());
  }
  function parse(line) {
    const fields = cells(line);
    check(fields.length === header.length && checkedSource(fields[0]));
    for (const code of fields.slice(1, 3)) check(/^[0-9]{1,10}$/.test(code) && +code <= 2147483647);
    const values = fields.slice(3).map((s) => {
      check(/^[0-9]+(?:\.[0-9]+)?$/.test(s) && Number.isFinite(+s));
      return +s;
    });
    const dose = values.slice(0, 3),
      prefix = values.slice(3, 6),
      later = values.slice(6);
    check(later.every(sensor), 'sensor');
    return {
      source: fields[0],
      person: +fields[1],
      minute: +fields[2],
      dose: dose.join('/'),
      x: features(dose, prefix),
      y: later.map((v) => v - prefix[2]),
    };
  }
  function panel(text) {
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
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      try {
        const row = parse(lines[i]);
        check(!rows.length || row.source === rows[0].source, 'mix');
        rows.push(row);
      } catch (err) {
        const e = RangeError(err instanceof RangeError ? err.message : 'fields');
        e.line = i + 1;
        throw e;
      }
    }
    rows.sort((a, b) => a.person - b.person || a.minute - b.minute);
    const groups = new Map(),
      pairs = [];
    for (let i = 0; i < rows.length; i++) {
      const item = rows[i],
        { person, dose } = item;
      check(!i || person !== rows[i - 1].person || item.minute - rows[i - 1].minute >= 65, 'overlap');
      const key = person + ':' + dose;
      if (!groups.has(key)) groups.set(key, { person, dose, items: [], pairs: [] });
      const group = groups.get(key);
      group.items.push(item);
    }
    for (const group of groups.values()) {
      const { person, dose, items } = group;
      for (let i = 1; i < items.length; i += 2) {
        const a = items[i - 1],
          b = items[i];
        const pair = { person, dose, a, b, x: subtract(b.x, a.x).slice(4), y: subtract(b.y, a.y) };
        pairs.push(pair);
        group.pairs.push(pair);
      }
    }
    check(pairs.length, 'pairs');
    return { rows, pairs, groups };
  }

  // Coefficients at the six horizons share one design. Accumulate X'WX
  // and X'WY together using just the training portion of the current fold.
  function counts(rows) {
    const n = new Map();
    for (const { person } of rows) n.set(person, (n.get(person) || 0) + 1);
    return n;
  }
  function gram(rows, held) {
    const train = held ? rows.filter((row) => row.person !== held.person && row.dose !== held.dose) : rows;
    check(train.length, 'split');
    const n = counts(train),
      dim = train[0].x.length,
      g = matrix(dim, dim + 6);
    for (const { person, x, y } of train) {
      const scale = 1 / (n.size * n.get(person));
      for (let i = 0; i < dim; i++) {
        const s = scale * x[i],
          u = g[i];
        for (let j = 0; j <= i; j++) u[j] += s * x[j];
        for (let j = 0; j < 6; j++) u[dim + j] += s * (y[j] / 25);
      }
    }
    return g;
  }
  function solve(g, columns, intercept = true) {
    const n = columns.length,
      m = g.length;
    const l = matrix(n, n),
      w = columns.map((i) => Array.from(g[i].subarray(m)));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let v = g[columns[i]][columns[j]];
        if (i === j && (!intercept || i)) v += 0.01;
        for (let k = 0; k < j; k++) v -= l[i][k] * l[j][k];
        if (i !== j) l[i][j] = v / l[j][j];
        else {
          check(v > 0 && Number.isFinite(v), 'unstable');
          l[i][i] = Math.sqrt(v);
        }
      }
      for (let h = 0; h < 6; h++) {
        for (let k = 0; k < i; k++) w[i][h] -= l[i][k] * w[k][h];
        w[i][h] /= l[i][i];
      }
    }
    for (let i = n - 1; i >= 0; i--)
      for (let h = 0; h < 6; h++) {
        for (let k = n - 1; k > i; k--) w[i][h] -= l[k][i] * w[k][h];
        w[i][h] /= l[i][i];
      }
    return w;
  }
  const fitPairs = (pairs, held) => solve(gram(pairs, held), [0, 1, 2], false);
  function evaluate({ rows, pairs }, held) {
    const g = gram(rows, held);
    for (const row of held.items) row.pred = { zero: zero() };
    for (const [k, cols] of Object.entries(specs)) {
      const w = solve(g, cols);
      for (const row of held.items)
        row.pred[k] = apply(
          w,
          cols.map((i) => row.x[i]),
        );
    }
    if (held.pairs.length) {
      const w = fitPairs(pairs, held);
      for (const pair of held.pairs)
        pair.pred = {
          zero: zero(),
          direct: apply(w, pair.x),
          subtracted: subtract(pair.b.pred.joint, pair.a.pred.joint),
        };
    }
  }
  function scores(rows, shift = false) {
    const n = counts(rows),
      summary = {};
    for (const k of Object.keys(rows[0].pred)) {
      let mse = 0,
        mae = 0;
      for (const { person, y, pred } of rows) {
        const error = subtract(pred[k], y);
        const weight = 1 / (n.size * n.get(person) * (shift ? 5 : 6));
        for (let j = shift ? 1 : 0; j < 6; j++) {
          const e = error[j] - (shift ? error[0] : 0);
          mse += weight * e * e;
          mae += weight * Math.abs(e);
        }
      }
      summary[k] = { rmse: Math.sqrt(mse), mae };
    }
    return summary;
  }
  function summarize({ rows, pairs, groups }) {
    const n = counts(pairs),
      diff = new Map();
    for (const { person, y, pred } of pairs) {
      const gain = y.reduce((s, v, i) => s + (pred.direct[i] - v) ** 2 - v * v, 0) / (6 * n.get(person));
      diff.set(person, (diff.get(person) || 0) + gain);
    }
    return Object.freeze({
      source: rows[0].source,
      people: counts(rows).size,
      visits: rows.length,
      compositions: new Set(rows.map((row) => row.dose)).size,
      folds: groups.size,
      paired_people: n.size,
      pairs: pairs.length,
      single: scores(rows),
      repeat: scores(pairs),
      after_35: scores(pairs, true),
      improved: [...diff.values()].filter((v) => v < -1e-9).length,
    });
  }
  async function train(text, { signal, progress = () => {} } = {}) {
    let last;
    async function tick(fraction) {
      signal?.throwIfAborted();
      progress(fraction);
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      last = performance.now();
    }
    await tick(0);
    const data = panel(text),
      { rows, pairs, groups } = data;
    let i = 0;
    for (const held of groups.values()) {
      evaluate(data, held);
      i++;
      if (performance.now() - last > 14) await tick((0.96 * i) / groups.size);
    }
    await tick(0.97);
    const report = summarize(data);
    const model = local(
      JSON.stringify({
        format,
        source: report.source,
        joint: solve(gram(rows), specs.joint),
        direct: fitPairs(pairs),
      }),
    );
    progress(1);
    return { model, report };
  }
  S.RepeatTrainer = Object.freeze({ train, local, compare, maxBytes, modelBytes, maxRows });
})(globalThis.HWMStudio);
