/* Secondary experiments keep the regular forecast intact. Scale models
 * apply ONLY to pulse at +60 after a paired +30 update. Optional +45
 * request reads one five-minute bin, independently of the scale model. */
(function (S) {
  'use strict';
  const data = S.PulseWidthData,
    types = ['extra_pulse', 'extra_pair'];
  const check = (ok, k) => {
    if (!ok) throw new RangeError(k);
  };
  check(data.condition === S.ConditionData.sha256, 'curve');
  const extra = (mode) => types.includes(mode);
  function query(run, at, mode) {
    check(extra(mode) && Number.isInteger(at) && at >= 0 && at + 45 <= run.n, 'extra');
    function median(key) {
      const values = Array.from({ length: 5 }, (_, i) => run.data[key][at + 40 + i]);
      check(values.every(Number.isFinite), 'value');
      return values.sort((a, b) => a - b)[2];
    }
    return [mode === 'extra_pair' ? median('glucose') : null, median('hr')];
  }
  function compare(base, r) {
    if (r.mode !== 'both' || r.n !== 6 || r.used !== 12) return null;
    check(base.policy === r.policy && r.at === base.at && base.first === r.first, 'origin');
    const past = base.history.at(-1)[1];
    const values = [past, ...r.early.map((v) => v[1])];
    const peak = Math.max(...values.slice(1).map((v, i) => Math.abs(v - values[i])));
    const change = values.at(-1) - past;
    const error = values.at(-1) - base.first[5][1];
    const raw = [change, Math.abs(change), peak, error];
    const scaled = raw.map((v) => Math.max(-data.bound, Math.min(data.bound, v / 15)));
    const bounded = raw.some((v) => Math.abs(v) > 15 * data.bound);
    const fit = data.weights[r.policy];
    const center = r.updated.mean[11][1];
    const radius = r.updated.high[11][1] - center;
    const make = (weights) => {
      const terms = weights.map((v, i) => (i === 0 ? v : v * scaled[i - 1]));
      const factor = Math.exp(terms.reduce((a, b) => a + b));
      const half = radius * factor;
      return { factor, low: center - half, high: center + half, width: 2 * half, terms };
    };
    const result = {
      raw,
      scaled,
      bounded,
      center,
      original: make([0]),
      constant: make(fit.constant),
      pulse: make(fit.pulse),
    };
    result.outside = result.pulse.low < 35 || result.pulse.high > 220;
    return result;
  }
  S.PulseWidth = Object.freeze({ extra, query, compare });
})(globalThis.HWMStudio);
