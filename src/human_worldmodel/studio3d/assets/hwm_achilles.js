/* Stance phase in percent. Every trace is from one bilateral group
 * summary. Do not wrap toe-off into heel strike or synthesize swing.
 * See tools/evidence/ACHILLES.md for the separate force-only estimate.
 */
(function (S) {
  'use strict';
  const data = S.AchillesData;
  const channels = ['emg', 'force', 'length'];
  const phase = (p) => {
    if (!Number.isFinite(p) || p < 0 || p > 100) throw RangeError('Stance');
    return p;
  };
  const sample = (series, p) => {
    const i = (phase(p) * (series.length - 1)) / 100;
    const k = Math.min(series.length - 2, Math.floor(i));
    return series[k] + (i - k) * (series[k + 1] - series[k]);
  };
  const peaks = Object.fromEntries(
    channels.map((key) => {
      const a = data[key].mean;
      return [key, (100 * a.indexOf(Math.max(...a))) / (a.length - 1)];
    }),
  );
  function factor(prior = null) {
    if (prior === null) return 1;
    const d = data.prior;
    if (!d || !Number.isFinite(prior) || prior < d.min || prior > d.max) throw RangeError('Prior peak');
    // Only the inverse-dynamics force estimate changes. No change
    // to the ultrasound trace, EMG, pose or day simulation.
    return (1 + prior / d.mean) / 2;
  }
  function read(p, prior = null) {
    const state = { phase: p, prior };
    for (const k of channels) {
      const v = data[k];
      state[k] = sample(v.mean, p);
      state[k + 'Range'] = [sample(v.q1, p), sample(v.q3, p)];
    }
    state.estimate = prior === null ? null : factor(prior) * state.force;
    state.distance = data.contact + state.length;
    return state;
  }
  function trace(key, prior = null) {
    if (!channels.includes(key)) throw RangeError('Tendon trace');
    const { mean, q1, q3 } = data[key];
    const predicted = key === 'force' && prior !== null ? mean.map((f) => f * factor(prior)) : [];
    // Keep one fixed vertical scale when moving the optional slider.
    const max = key === 'force' && data.prior ? Math.max(...mean) * factor(data.prior.max) : 0;
    const low = Math.min(0, ...q1, ...mean, ...predicted),
      high = Math.max(...q3, ...mean, max);
    const project = (y) => 29 - (26 * (y - low)) / (high - low);
    const points = (a) =>
      a.map((v, i) => ((300 * i) / (a.length - 1)).toFixed(2) + ' ' + project(v).toFixed(2));
    const path = (a) => (a.length ? 'M' + points(a).join('L') : '');
    return {
      line: path(mean),
      area: path(q1) + 'L' + points(q3).reverse().join('L') + 'Z',
      predicted: path(predicted),
      zero: project(0),
      project,
    };
  }
  S.Achilles = Object.freeze({
    read,
    trace,
    factor,
    sample,
    channels: Object.freeze(channels),
    peaks: Object.freeze(peaks),
  });
})(globalThis.HWMStudio);
