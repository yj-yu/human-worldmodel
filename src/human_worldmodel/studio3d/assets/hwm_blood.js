/* A small, inspectable correction to the shared 120 min response.
 * This experiment reads two blood draws. It cannot read the image, the
 * avatar, the dinner plan or the 120 min outcome of an unseen person. */
(function (S) {
  'use strict';
  const D = S.BloodData;
  const ids = [0, 1, 2, 3],
    methods = ['common', 'carry', 'own', 'context'];
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const matrix = (fn) => ids.map((i) => ids.map((j) => fn(i, j)));
  // A four-column ridge problem is positive definite even when a
  // local cohort has repeated ratios. Solve all four outputs together.
  function solve(gram, rhs) {
    const rows = ids.map((i) => [...gram[i], ...rhs[i]]);
    for (const i of ids) {
      const d = rows[i][i];
      if (!Number.isFinite(d) || d <= 0) throw new RangeError('variance');
      for (let k = i; k < 8; k++) rows[i][k] /= d;
      for (const j of ids)
        if (j !== i) {
          const factor = rows[j][i];
          for (let k = i; k < 8; k++) rows[j][k] -= factor * rows[i][k];
        }
    }
    return rows.map((r) => r.slice(4));
  }
  // Zeroing both sides of each excluded feature's normal equation leaves
  // the exact reduced design plus independent penalty-only rows.
  function fit({ n, center, common, covX, covXY }, mask = 15) {
    if (!Number.isInteger(mask) || mask < 0 || mask > 15) throw new RangeError('mask');
    if (n < 2) throw new RangeError('size');
    const scale = ids.map((i) => Math.sqrt(Math.max(0, covX[i][i])));
    const inv = scale.map((s, i) => (mask & (1 << i) && s > 1e-12 ? 1 / s : 0));
    const gram = matrix((i, j) => covX[i][j] * inv[i] * inv[j] + (i === j ? D.penalty : 0));
    const rhs = matrix((i, j) => covXY[i][j] * inv[i]);
    const own = ids.map((i) => rhs[i][i] / gram[i][i]);
    return { n, center, common, scale, own, weights: solve(gram, rhs) };
  }
  function predict(model, x) {
    if (!Array.isArray(x) || x.length !== 4 || !ids.every((i) => Number.isFinite(x[i])))
      throw new RangeError('prefix');
    return project(model, x, model.weights, 15);
  }
  function reductions(stats) {
    return Array.from({ length: 14 }, (_, i) => fit(stats, i + 1).weights);
  }
  // null alone denotes an unobserved 30 min ratio. It has no contribution,
  // repeat-last prediction, or single-marker prediction for its own output.
  function project(model, x, weights, mask) {
    const z = ids.map((i) =>
      x[i] !== null && model.scale[i] > 1e-12 ? (x[i] - model.center[i]) / model.scale[i] : 0,
    );
    const terms = matrix((i, j) => (x[i] === null ? 0 : z[i] * weights[i][j]));
    const own = ids.map((i) => (x[i] === null ? null : model.common[i] + z[i] * model.own[i]));
    const context = ids.map((j) => model.common[j] + sum(terms.map((r) => r[j])));
    return { common: model.common, carry: x, own, context, terms, mask };
  }
  function observe(pack, x) {
    if (!Array.isArray(x) || x.length !== 4 || !ids.every((i) => x[i] === null || Number.isFinite(x[i])))
      throw new RangeError('prefix');
    const mask = ids.reduce((m, i) => (x[i] === null ? m : m | (1 << i)), 0);
    if (mask === 15) return predict(pack.model, x);
    if (mask && !pack.reduced) throw new RangeError('partial');
    return project(pack.model, x, mask ? pack.reduced[mask - 1] : null, mask);
  }
  function reference() {
    return {
      kind: 'public',
      model: fit(D.stats),
      reduced: reductions(D.stats),
      subsets: D.subsets,
      cuts: D.cuts,
      errors: D.errors,
      scores: D.scores,
    };
  }
  function weights(pack) {
    const isStudy = pack.kind === 'public';
    return {
      format: 'hwm-blood-response-v1',
      protocol: '75 g OGTT only. Research use. Concentration ratios, not secretion rates.',
      markers: D.markers.slice(),
      source: isStudy ? D.source.sugar : pack.kind,
      credit: isStudy ? D.credit : undefined,
      equation:
        'x = ln(C30 / C0). z = (x - center) / scale, or 0 for scale <= 1e-12. C120 / C0 = exp(common + z @ weights). Rows are inputs.',
      penalty: D.penalty,
      n: pack.model.n,
      center: [...pack.model.center],
      common: [...pack.model.common],
      scale: [...pack.model.scale],
      own: [...pack.model.own],
      weights: pack.model.weights.map((r) => r.slice()),
    };
  }
  // Held-out predictions can be extreme if the fitting rows are almost
  // constant. Never draw or export a nonrepresentable multiplicative band.
  function errorBand(pack, q, j) {
    const limits = q.mask === 15 ? pack.errors?.[j] : pack.subsets?.[q.mask]?.errors?.[j];
    if (!limits) return null;
    for (const v of limits) {
      for (const w of [v, q.context[j] + v]) {
        if (!Number.isFinite(Math.exp(w)) || Math.exp(w) === 0) return null;
      }
    }
    return limits;
  }
  function csv(pack, x) {
    const q = observe(pack, x);
    const exp = (v) => (v === null ? '' : Math.exp(v));
    const headers = [
      'source',
      'n',
      'load_g',
      'input_min',
      'target_min',
      'marker',
      'input_over_fasting',
      'common',
      'carry',
      'own',
      'context',
      'observed_over_predicted_p10',
      'observed_over_predicted_p90',
      ...D.markers.map((k) => 'log_term_' + k),
      'observed_mask',
      'observed_markers',
      'loo_context_mae_log',
    ];
    const body = D.markers.map((key, j) => [
      pack.kind,
      pack.model.n,
      75,
      30,
      120,
      key,
      exp(x[j]),
      ...methods.map((k) => exp(q[k][j])),
      ...(errorBand(pack, q, j)?.map(Math.exp) ?? ['', '']),
      ...q.terms.map((r, i) => (x[i] === null ? '' : r[j])),
      q.mask,
      D.markers.filter((_, i) => x[i] !== null).join('|'),
      pack.subsets?.[q.mask]?.mae[j + 1] ?? '',
    ]);
    return [headers, ...body].map((row) => row.join(',')).join('\n') + '\n';
  }
  S.BloodResponse = Object.freeze({
    ids,
    methods,
    sum,
    matrix,
    fit,
    predict,
    reductions,
    observe,
    reference,
    weights,
    errorBand,
    csv,
  });
})(globalThis.HWMStudio);
