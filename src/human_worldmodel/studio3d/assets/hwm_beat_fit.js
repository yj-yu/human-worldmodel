/* A browser implementation of the frozen Fantasia -> CEBS protocol.
 * Each coefficient vector belongs to this fit only. Estimates consume
 * past observations. Test labels are read by the scorer after prediction. */
(function (S) {
  'use strict';
  const scheme = 'hwm.rr.ridge.v1';
  const penalty = 0.1;
  const methods = ['persistence', 'history', 'fresh', 'matched', 'delayed'];
  const fitted = methods.slice(1);
  const width = (key) => (key === 'matched' ? 4 : 8);
  const sum = (arr) => arr.reduce((total, x) => total + x, 0);
  const mean = (arr) => sum(arr) / arr.length;
  const dot = (x, y) => x.reduce((s, v, i) => s + v * y[i], 0);
  function features(row, key) {
    if (key === 'history') return row.history.slice(0, 8);
    const x = row.history.slice(0, 4);
    return key === 'matched' ? x : x.concat(row[key]);
  }
  function solve(gram, target) {
    // Cholesky factor the positive definite ridge system in place.
    const n = target.length,
      a = gram,
      x = target.slice();
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let s = a[i][j];
        for (let k = 0; k < j; k++) s -= a[i][k] * a[j][k];
        a[i][j] = i === j ? Math.sqrt(s) : s / a[j][j];
      }
      for (let j = 0; j < i; j++) x[i] -= a[i][j] * x[j];
      x[i] /= a[i][i];
    }
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j < n; j++) x[i] -= a[j][i] * x[j];
      x[i] /= a[i][i];
    }
    return x;
  }
  function calibrate(train, key) {
    const x = train.map((r) => features(r, key)),
      y = train.map((r) => r.target - r.history[0]);
    const intercept = mean(y);
    const center = [],
      scale = [],
      columns = [];
    for (let j = 0; j < width(key); j++) {
      const a = x.map((row) => row[j]);
      const c = mean(a),
        constant = a.every((v) => v === a[0]);
      const sd = constant ? 1 : Math.sqrt(mean(a.map((v) => (v - c) ** 2)));
      center.push(c);
      scale.push(sd);
      columns.push(a.map((v) => (constant ? 0 : (v - c) / sd)));
    }
    const gram = columns.map((a, i) => columns.map((b, j) => dot(a, b) + (i === j ? x.length * penalty : 0)));
    const centered = y.map((v) => v - intercept);
    const slopes = solve(
      gram,
      columns.map((col) => dot(col, centered)),
    );
    return { intercept, center, scale, slopes };
  }
  function invalid() {
    throw RangeError('beat-model');
  }
  function validate(model) {
    // Accept only bounded finite numerical parameters of the exact model
    // family, never executable expressions or caller-specified feature names.
    if (
      model?.scheme !== scheme ||
      model?.penalty !== penalty ||
      !Number.isInteger(model?.rate) ||
      model.rate < 4 ||
      model.rate > 5000 ||
      !Number.isInteger(model?.n) ||
      model.n < 40 ||
      model.n > 3000 ||
      typeof model.synthetic !== 'boolean'
    )
      invalid();
    const { n, rate, synthetic } = model;
    const clean = { scheme, penalty, rate, n, synthetic };
    for (const key of fitted) {
      const f = model[key];
      if (!f || !Number.isFinite(f.intercept) || Math.abs(f.intercept) > 120000) invalid();
      const fit = { intercept: f.intercept };
      for (const name of ['slopes', 'center', 'scale']) {
        const a = f[name];
        if (!Array.isArray(a) || a.length !== width(key)) invalid();
        fit[name] = Array.from(a, (v) => {
          if (!Number.isFinite(v) || Math.abs(v) > 1e11 || (name === 'scale' && v < 1e-30)) invalid();
          return v;
        });
      }
      clean[key] = fit;
    }
    return clean;
  }
  function fit(block, synthetic = false) {
    const rows = block.train.rows;
    if (rows.length < 40) throw RangeError('beat-train');
    const model = { scheme, penalty, n: rows.length, rate: block.rate, synthetic };
    for (const key of fitted) model[key] = calibrate(rows, key);
    return validate(model);
  }
  function predict(model, row) {
    const last = row.history[0];
    const values = { persistence: last };
    for (const key of fitted) {
      const f = model[key];
      const z = features(row, key).map((v, i) => (v - f.center[i]) / f.scale[i]);
      const y = last + f.intercept + dot(z, f.slopes);
      if (!Number.isFinite(y)) invalid();
      values[key] = y;
    }
    return values;
  }
  function score(model, block) {
    const checked = validate(model);
    if (block.rate !== checked.rate) throw RangeError('beat-mismatch');
    if (block.test.rows.length < 50) throw RangeError('beat-test');
    const observed = block.test.rows.map((row) => {
      const predictions = predict(checked, row);
      const regular = [...row.history, row.target].every((v) => v >= 300 && v <= 2000);
      return { sample: row.sample, target: row.target, predictions, regular };
    });
    const mae = (rows) =>
      Object.fromEntries(
        methods.map((k) => [k, mean(rows.map((v) => Math.abs(v.predictions[k] - v.target)))]),
      );
    const regular = observed.filter((v) => v.regular);
    const absolute = mae(observed);
    return {
      observed,
      mae: absolute,
      regular: regular.length,
      restricted: regular.length >= 50 ? mae(regular) : null,
      delta: absolute.fresh - absolute.history,
    };
  }
  function file(model) {
    return [
      new Blob([JSON.stringify(validate(model)) + '\n'], { type: 'application/json' }),
      'beat-model.json',
    ];
  }
  function table(report, rate) {
    const lines = [
      ['sample', 'seconds', 'observed_ms', ...methods.map((k) => k + '_ms'), 'retrospective_subset'].join(
        ',',
      ),
    ];
    for (const v of report.observed)
      lines.push(
        [
          v.sample,
          (v.sample / rate).toFixed(8),
          v.target.toFixed(8),
          ...methods.map((k) => v.predictions[k].toFixed(8)),
          Number(v.regular),
        ].join(','),
      );
    return [
      new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }),
      'beat-predictions.csv',
    ];
  }
  S.BeatFit = Object.freeze({
    fit,
    score,
    predict,
    validate,
    file,
    table,
    methods: Object.freeze(methods),
    penalty,
  });
})(globalThis.HWMStudio);
