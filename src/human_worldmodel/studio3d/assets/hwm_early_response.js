/* At +15 s estimate the two bins beginning at +60 s. The recorded
 * envelopes are bilateral log ratios, never state or force percentages. */
(function (S) {
  'use strict';
  const D = S.EarlyData,
    M = S.EffortResponse;
  const { fit } = D;
  const known = ['ridge', 'emg', 'motion', 'fusion', 'shared'];
  const hidden = known.map((k) => 'blind' + k[0].toUpperCase() + k.slice(1));
  const keys = known.concat(hidden);
  function freeze(x) {
    if (x && typeof x === 'object' && !Object.isFrozen(x)) {
      for (const v of Object.values(x)) freeze(v);
      Object.freeze(x);
    }
    return x;
  }
  const fail = () => {
    throw new RangeError('early-input');
  };
  const clip = (x, m) => Math.min(m, Math.max(-m, x));
  function vector(x, n, test) {
    if (!Array.isArray(x) || x.length !== n) fail();
    return Array.from({ length: n }, (_, i) => {
      if (!Object.hasOwn(x, i) || !Number.isFinite(x[i]) || !test(x[i])) fail();
      return x[i];
    });
  }
  // The input UI accepts fold changes. This also works with a calibration
  // described by paired means, without any device or sample access.
  function ratios(values, n) {
    return vector(values, n, (x) => x >= 0.125 && x <= 8).map(Math.log2);
  }
  function design({ before, after, history }) {
    if (!Array.isArray(history) || history.length !== 4 || M.task(before) !== M.task(after)) fail();
    const past = Array.from({ length: 4 }, (_, i) => vector(history[i], 5, (v) => v > 0));
    const from = fit.actions[before],
      to = fit.actions[after];
    const level = M.avg(past);
    const diff = (a, b) => a.map((v, i) => v - b[i]);
    const trend = diff(M.avg(past.slice(2)), M.avg(past.slice(0, 2)));
    const delta = diff(to, from);
    const x = [diff(level, fit.center), diff(level, from), diff(past[3], level), trend, delta].flatMap(
      (row) => row.map((v, i) => clip(v / fit.scale[i], 4)),
    );
    if (!level.concat(delta, x).every(Number.isFinite)) fail();
    return { x, delta, level };
  }
  function forecast(input, observations = {}) {
    const { x, delta, level } = design(input);
    const change = (v, n) => (v == null ? null : vector(v, n, (a) => Math.abs(a) <= 3));
    const emg = change(observations.emg, 8),
      motion = change(observations.motion, 4);
    const signal = {
      ridge: [],
      emg,
      motion,
      fusion: emg && motion ? emg.concat(motion) : null,
      shared: emg ? [emg.reduce((u, v) => u + v, 0) / 8] : null,
    };
    const issued = {},
      flags = {};
    for (const key of keys) {
      const masked = hidden.includes(key);
      const extra = signal[masked ? known[hidden.indexOf(key)] : key];
      if (!extra) continue;
      // Hidden models were refitted with the action delta held at zero.
      // The prior for these rules is constant across future bins too.
      const z = [1, ...(masked ? x.slice(0, 20).concat([0, 0, 0, 0, 0]) : x), ...extra];
      const w = fit.weights[key];
      if (w.length !== z.length) throw new RangeError('early-weights');
      issued[key] = [2, 3].map((b, i) =>
        level.map((u, j) => {
          const d = z.reduce((v, n, r) => v + n * w[r][i * 5 + j], 0);
          const v = u + (masked ? 0 : delta[j] * fit.lag[b]) + fit.scale[j] * d;
          if (!Number.isFinite(v)) fail();
          if (v < 1) flags[key] = (flags[key] || 0) + 1;
          return Math.max(1, v);
        }),
      );
    }
    return freeze({ issued, flags, emg, motion });
  }
  freeze(D);
  S.EarlyResponse = freeze({
    known,
    hidden,
    keys,
    ratios,
    forecast,
    save: () => JSON.stringify(fit, null, 2) + '\n',
  });
})(globalThis.HWMStudio);
