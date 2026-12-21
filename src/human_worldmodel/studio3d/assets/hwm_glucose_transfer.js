/* Keep meal appearance and glucose response separate. Every row
 * carries one transit hypothesis. Columns change feedback and volume.
 * See GLUCOSE_TRANSFER_PROTOCOL.md for the estimating assumptions. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    T = S.Transit,
    U = S.GlucoseUpdate;
  function crossed(points, design) {
    if (
      !Array.isArray(points) ||
      !points.length ||
      points.length > 24 ||
      !points.every((row) => row.length === 14 && row.every(Number.isFinite))
    )
      throw new RangeError('population');
    const models = [];
    for (const a of points)
      for (const b of points) {
        const theta = [...a.slice(0, 6), ...b.slice(6, 12), a[12], b[13]];
        models.push(T.predict(theta, design));
      }
    return { models, n: points.length };
  }
  function infer(reference, series = [], mode = 'both', mix = 0, noise = 15) {
    if (
      !['both', 'response', 'transit', 'none'].includes(mode) ||
      !(typeof mix === 'number' && mix >= 0 && mix <= 1)
    )
      throw new RangeError('conditioning');
    const { n, models } = reference;
    const { at, log } = U.evidence(models, series, noise);
    const weights = new Float64Array(n * n);
    // Stable normalization, global or within each fixed marginal.
    const groups = mode === 'response' || mode === 'transit' ? n : 1;
    const group = (index) => (mode === 'response' ? Math.floor(index / n) : mode === 'transit' ? index % n : 0);
    const peaks = new Float64Array(groups).fill(-Infinity),
      sums = new Float64Array(groups);
    for (let k = 0; k < weights.length; k++) {
      const prior = (1 - mix) / (n * n) + (k % (n + 1) === 0 ? mix / n : 0);
      const value = Math.log(prior) + (mode === 'none' ? 0 : log[k]);
      weights[k] = value;
      const g = group(k);
      peaks[g] = Math.max(peaks[g], value);
    }
    for (let k = 0; k < weights.length; k++) {
      const g = group(k);
      weights[k] = Math.exp(weights[k] - peaks[g]);
      sums[g] += weights[k];
    }
    const rows = new Float64Array(n),
      columns = new Float64Array(n);
    for (let k = 0; k < weights.length; k++) {
      const w = (weights[k] /= sums[group(k)] * groups);
      rows[Math.floor(k / n)] += w;
      columns[k % n] += w;
    }
    const uniform = (values) => values.every((v) => Math.abs(v - 1 / n) < 1e-9);
    if ((mode === 'response' && !uniform(rows)) || (mode === 'transit' && !uniform(columns)))
      throw new RangeError('marginal');
    return { n, at, noise, mix, mode, weights, rows, columns };
  }
  // A posterior is held fixed across both proposed histories. Its time
  // belongs to the reference visit, not to either new drink clock.
  function project(target, posterior) {
    if (target.n !== posterior.n) throw new RangeError('population mismatch');
    return U.combine(target.models, posterior.weights, 0, posterior.noise);
  }
  S.GlucoseTransfer = Object.freeze({ crossed, infer, project });
})(globalThis);
