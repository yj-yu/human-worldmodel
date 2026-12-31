/* Compare rolling changes in standardized five-second sensor bins.
 * The model receives no position in the exercise, action code or outcome. */
(function (S) {
  'use strict';
  const { check, exact, deep, avg, sub, linear } = S.EffortMath;
  const { fit, replay } = deep(S.OnsetData);
  const views = ['waist', 'emg', 'motion', 'both', 'network'];
  const widths = { waist: 1, emg: 8, motion: 4, both: 12 };
  const limit = (x, edge) => Math.min(edge, Math.max(-edge, x));
  const inside = (v) => Number.isFinite(v) && Math.abs(v) <= 3;
  const sigmoid = (x) => (x < 0 ? Math.exp(x) / (1 + Math.exp(x)) : 1 / (1 + Math.exp(-x)));
  const dot = (a, b, c) => a.reduce((total, x, j) => total + x * b[j], c);
  const max = (rows) => rows[0].map((_, j) => Math.max(...rows.map((r) => r[j])));
  function contrast(rows) {
    const tracks = [];
    for (let i = 3; i < rows.length; i++) {
      const slow = sub(avg(rows.slice(i, i + 3)), avg(rows.slice(i - 3, i)));
      const fast = sub(rows[i], rows[i - 1]);
      const values = [];
      for (const delta of [slow, fast]) {
        const size = delta.reduce((s, x) => s + Math.abs(x), 0);
        values.push(Math.log1p((10 * size) / delta.length));
        if (delta.length > 1)
          values.push(Math.log1p((10 * Math.abs(delta.reduce((s, x) => s + x, 0))) / delta.length));
      }
      tracks.push(values);
    }
    const peak = max(tracks.slice(3, 6)),
      result = tracks.flat().concat(peak, sub(peak, max(tracks.slice(0, 3))));
    return tracks.length > 6 ? result.concat(sub(peak, max(tracks.slice(6)))) : result;
  }
  function issue(rows, deadline, kind = 'both') {
    check(
      Object.hasOwn(widths, kind) && Object.hasOwn(fit.bins, deadline) && exact(rows, fit.bins[deadline]),
      'onset-length',
    );
    check(
      rows.every((r) => exact(r, widths[kind]) && r.every(inside)),
      'onset-values',
    );
    const features = {},
      values = {};
    if (kind === 'emg' || kind === 'both') features.emg = contrast(rows.map((r) => r.slice(0, 8)));
    if (kind === 'motion' || kind === 'both') features.motion = contrast(rows.map((r) => r.slice(-4)));
    if (kind !== 'emg') features.waist = contrast(rows.map((r) => [r[kind === 'both' ? 8 : 0]]));
    if (kind === 'both') features.both = features.emg.concat(features.motion);
    for (const [name, x] of Object.entries(features)) {
      const { center, scale, beta, net } = fit[deadline][name];
      check(x.length === center.length && beta.length === x.length + 1, 'onset-shape');
      const z = x.map((a, j) => limit((a - center[j]) / scale[j], 5));
      values[name] = sigmoid(dot(z, beta.slice(1), beta[0]));
      if (net) {
        const p = net.map(([a, b, v, c]) => sigmoid(dot(linear(z, a, b).map(Math.tanh), v, c[0])));
        values.network = p.reduce((a, b) => a + b, 0) / p.length;
      }
    }
    check(
      Object.values(values).every((p) => Number.isFinite(p) && p >= 0 && p <= 1),
      'onset-fit',
    );
    return Object.freeze(values);
  }
  // A delayed reading refers to the same 15 seconds as the immediate one.
  // Look up already held-out probabilities. Applying the population fit to
  // mean inputs would answer a different question.
  function observed(key, now) {
    check(Object.hasOwn(replay, key) && Number.isFinite(now), 'onset-clock');
    const visible = [];
    for (const f of replay[key].frames) {
      if (f.issued > now) break;
      const ready = now >= f.issued + 15;
      const read = (mode) => Object.fromEntries(views.map((k) => [k, f.scores[mode + '_' + k]]));
      visible.push({
        issued: f.issued,
        series: f.series.slice(0, ready ? 12 : 9),
        now: read('now'),
        later: ready ? read('later') : null,
        original: f.scores.original,
      });
    }
    return visible;
  }
  S.EffortOnset = deep({ views, widths, issue, observed, save: () => JSON.stringify(fit, null, 2) + '\n' });
})(globalThis.HWMStudio);
