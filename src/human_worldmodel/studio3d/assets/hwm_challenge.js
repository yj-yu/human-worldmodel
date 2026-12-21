/* Refit a population transition in this tab. Score tables and entered values
 * have no path into training. Time is measured in 30-minute intervals. */
(function (S) {
  'use strict';
  const { train: source, penalties, reference, widths } = S.ChallengeData;
  const methods = ['full', 'levels', 'glucose'];
  const limits = [
    [40, 420],
    [0, 999],
  ];
  const defaults = () => [
    [94, 9],
    [154, 53],
    [172, 78],
    [151, 55],
    [126, 38],
  ];
  const masks = (enabled = true) => Array.from({ length: 5 }, (_, i) => [!i || enabled, !i || enabled]);
  const valid = (x, j) => Number.isFinite(x) && x >= limits[j][0] && x <= limits[j][1];
  const difference = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const encode = ([g, i]) => [(g - 100) / 40, i === null ? 0 : Math.log((1 + i) / 11)];
  // Solve for one or two channels. Omissions remove both rows and columns
  // before factorization. Each clock intercept is unpenalized.
  function train(key = 'full', penalty = reference) {
    if (!methods.includes(key) || !penalties.includes(penalty)) throw new RangeError('Unknown fit');
    const rows = source.rows[key],
      k = rows.length,
      dim = key === 'glucose' ? 1 : 2;
    const l = rows.map((i) => rows.map((j) => source.xx[i][j] + (i === j && i >= 4 ? penalty : 0)));
    const coefficients = rows.map((i) => source.xy[i].slice(0, dim));
    for (let i = 0; i < k; i++) {
      for (let j = 0; j <= i; j++) {
        let q = l[i][j];
        for (let h = 0; h < j; h++) q -= l[i][h] * l[j][h];
        if (i === j && !(q > 0)) throw new RangeError('Rank deficient');
        l[i][j] = i === j ? Math.sqrt(q) : q / l[j][j];
      }
      for (let c = 0; c < dim; c++) {
        for (let j = 0; j < i; j++) coefficients[i][c] -= l[i][j] * coefficients[j][c];
        coefficients[i][c] /= l[i][i];
      }
    }
    for (let i = k - 1; i >= 0; i--) {
      for (let c = 0; c < dim; c++) {
        for (let j = i + 1; j < k; j++) coefficients[i][c] -= l[j][i] * coefficients[j][c];
        coefficients[i][c] /= l[i][i];
      }
    }
    const weights = Array.from({ length: 10 }, () => [0, 0]);
    rows.forEach((j, i) => {
      for (let c = 0; c < dim; c++) weights[j][c] = coefficients[i][c];
    });
    return { key, penalty, dim, weights, coefficients };
  }
  function step(model, i, b, prior, now) {
    const clock = [0, 0, 0, 0];
    clock[i] = 1;
    const feat = [...clock, ...b, ...difference(now, b), ...difference(now, prior)];
    const pair = b.slice();
    for (let r = 0; r < 10; r++) {
      pair[0] += feat[r] * model.weights[r][0];
      pair[1] += feat[r] * model.weights[r][1];
    }
    const result = [100 + 40 * pair[0], model.dim === 2 ? 11 * Math.exp(pair[1]) - 1 : null];
    if (result.some((x) => x !== null && !Number.isFinite(x))) throw new RangeError('Unstable forecast');
    return result;
  }
  function prefix(values, use, cut) {
    if (!Number.isInteger(cut) || cut < 0 || cut > 3 || cut >= values.length) throw new RangeError('Cutoff');
    return values.slice(0, cut + 1).map((row, i) => row.map((x, j) => (i && !use[i][j] ? null : x)));
  }
  function rollout(model, known) {
    if (!Array.isArray(known) || !known.length || known.length > 4)
      throw new RangeError('Expected prefix through minute 90 at most');
    const input = known.map((pair, i) => {
      if (!Array.isArray(pair) || pair.length !== 2) throw new RangeError('Two assays');
      return [0, 1].map((j) => {
        if (j >= model.dim) return null;
        if ((!i || pair[j] !== null) && !valid(pair[j], j)) throw new RangeError('Invalid assay');
        return pair[j];
      });
    });
    const cut = input.length - 1,
      path = [input[0].slice()],
      predicted = [null],
      raw = [null];
    const b = encode(path[0]);
    let clipped = false;
    for (let i = 0; i < 4; i++) {
      const u = step(model, i, b, encode(path[Math.max(0, i - 1)]), encode(path[i]));
      raw.push(u);
      const next = u.map((x) => (x === null ? null : Math.max(0, x)));
      predicted.push(next);
      const row = next.map((x, j) => input[i + 1]?.[j] ?? x);
      if (u.some((x, j) => x !== null && x < 0 && input[i + 1]?.[j] == null)) clipped = true;
      path.push(row);
    }
    const standard = model.key === 'full' && model.penalty === reference;
    const complete = input.every((r) => r.every((x) => x !== null));
    const band =
      standard && complete
        ? path.map((row, i) =>
            i <= cut
              ? null
              : row.map((x, j) => {
                  const w = widths[cut][i - cut - 1][j];
                  return [Math.max(0, x - w), x + w];
                }),
          )
        : null;
    return { cut, input, path, predicted, raw, clipped, band };
  }
  function compare(model, known) {
    const current = rollout(model, known);
    const prior = rollout(model, known.length === 1 ? known : known.slice(0, -1));
    const changes = current.path[4].map((x, j) => (x === null ? null : x - prior.path[4][j]));
    return { model, current, prior, changes };
  }
  // Coordinate-specific slopes at 60 minutes with both assays available.
  // A step through a floor invalidates the analytic expression.
  function slopes(model) {
    if (model.dim < 2) return null;
    const w = model.weights;
    const effect = (i) => [w[i][0], w[i][1]];
    const a = effect(5),
      d = effect(7),
      v = effect(9);
    const compose = (row) => row[0] * (w[6][0] + w[8][0]) + row[1] * (d[0] + v[0]);
    const b = [a[0] - d[0], 1 + a[1] - d[1]];
    return [b[0] + compose(b), -compose(v), compose([d[0] + v[0], d[1] + v[1]]) - v[0]].map((x) => x * 40);
  }
  const fixed = (x) => (x == null ? '' : Number(x).toFixed(6));
  function csv({ model, current, prior }) {
    const rows = [
      [
        'source',
        'load_g',
        'model',
        'lambda',
        'issue_min',
        'target_min',
        'assay',
        'unit',
        'input',
        'before_update',
        'state',
        'prior_path',
        'lower',
        'upper',
        'unclipped',
      ],
    ];
    for (let i = 0; i <= 4; i++)
      for (let j = 0; j < model.dim; j++) {
        const band = current.band?.[i]?.[j];
        rows.push([
          'hypothetical',
          75,
          model.key,
          model.penalty,
          30 * current.cut,
          i * 30,
          j ? 'insulin' : 'glucose',
          j ? 'uIU/mL' : 'mg/dL',
          fixed(current.input[i]?.[j]),
          fixed(current.predicted[i]?.[j]),
          fixed(current.path[i][j]),
          fixed(prior.path[i][j]),
          fixed(band?.[0]),
          fixed(band?.[1]),
          fixed(current.raw[i]?.[j]),
        ]);
      }
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  S.Challenge = Object.freeze({
    methods,
    penalties,
    reference,
    limits,
    defaults,
    masks,
    valid,
    train,
    prefix,
    rollout,
    compare,
    slopes,
    csv,
  });
})(globalThis.HWMStudio);
