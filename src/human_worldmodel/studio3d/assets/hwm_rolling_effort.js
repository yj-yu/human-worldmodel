/* Fixed 15 s clock. No action, activity boundary, phase or ID is accepted.
 * The only outputs with movement labels are retrospective study counts. */
(function (S) {
  'use strict';
  const { series, check, exact, deep, avg, sub, linear, network, clean } = S.EffortMath;
  const D = deep(S.RollingData),
    { fit } = D;
  const methods = ['history', 'fusion', 'network', 'emg', 'motion', 'last', 'mean'];
  const devices = ['reference', 'emg', 'motion', 'fusion'];
  const array = (v, n) => exact(v, n) && v.every((x) => Number.isFinite(x) && Math.abs(x) <= 3);
  function ratios(raw, n) {
    if (raw == null) return null;
    check(array(raw, n), 'rolling-ratios');
    return raw.slice();
  }
  function detector(row, coefficients) {
    check(coefficients.length === row.length + 1, 'rolling-logit');
    const z = row.reduce((v, x, i) => v + Math.abs(x) * coefficients[i + 1], coefficients[0]);
    check(Number.isFinite(z), 'rolling-score');
    return z < 0 ? Math.exp(z) / (1 + Math.exp(z)) : 1 / (1 + Math.exp(-z));
  }
  function issue(history, signals = {}) {
    const past = series(history, 4),
      level = avg(past),
      trend = sub(avg(past.slice(2)), avg(past.slice(0, 2)));
    const inputs = [sub(level, fit.center), sub(past[3], level), trend].flatMap((r) =>
      r.map((v, j) => Math.min(4, Math.max(-4, v / fit.scale[j]))),
    );
    check(inputs.concat(level, trend).every(Number.isFinite), 'rolling-range');
    const emg = ratios(signals.emg, 8),
      motion = ratios(signals.motion, 4);
    const features = { history: [], emg, motion, fusion: emg && motion ? emg.concat(motion) : null };
    const flags = {},
      paths = { mean: [level, level], last: [past[3], past[3]] };
    const scores = {};
    const apply = (residual) =>
      [0, 1].map((k) => level.map((x, j) => x + residual[5 * k + j] * fit.scale[j]));
    for (const [key, row] of Object.entries(features)) {
      if (!row) continue;
      const z = inputs.concat(row);
      paths[key] = apply(linear(z, fit.coefficients[key]));
      if (key === 'fusion') paths.network = apply(network(z, fit.net));
      const k = key === 'history' ? 'reference' : key;
      scores[k] = detector(row, fit.detectors[k]);
    }
    return deep({ history: past, emg, motion, flags, paths: clean(paths, flags), scores });
  }
  S.RollingEffort = deep({ methods, devices, issue, save: () => JSON.stringify(fit, null, 2) + '\n' });
})(globalThis.HWMStudio);
