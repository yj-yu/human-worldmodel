/* Two observed action channels, four rollouts of one state. D is a
 * contrast in output units. It has no model state or implied 3D body. */
(function (S) {
  'use strict';
  const R = S.Rollout;
  const { models } = S.CompositionData;
  const fits = Object.freeze({ all: S.RolloutData.model, ...models });
  const engines = Object.freeze(
    Object.fromEntries(Object.entries(fits).map(([k, model]) => [k, k === 'all' ? R : S.SensorGRU.build(model)])),
  );
  const kinds = ['walk', 'run', 'cycle', 'strength', 'other'];
  const nutrients = ['carb', 'fat', 'protein'];
  const keys = Object.freeze(['Z', 'M', 'A', 'J']);
  const motion = (b) => kinds.some((k) => b[k] > 0);
  function bounds(bins) {
    const first = bins.findIndex(motion);
    if (first < 0) return null;
    return [-first * R.step, (bins.length - 1 - bins.findLastIndex(motion)) * R.step];
  }
  function requireBins(bins) {
    if (!Array.isArray(bins) || bins.length !== R.horizon) throw new RangeError('horizon');
    for (const b of bins) {
      if (!b || ![b.meals_known ?? true, b.activity_known ?? true].every(Boolean))
        throw new RangeError('unavailable future');
      R.encode(0, b);
    }
  }
  function branch(bins, key) {
    requireBins(bins);
    if (!keys.includes(key)) throw new RangeError('branch');
    return bins.map((b) => {
      const out = { ...b };
      if (key === 'Z' || key === 'A')
        Object.assign(out, { meal: false, carb: 0, fat: 0, protein: 0, dose_known: true });
      if (key === 'Z' || key === 'M') for (const k of kinds) delete out[k];
      return out;
    });
  }
  function run(arm, clock, history, past, future) {
    if (!Object.hasOwn(engines, arm)) throw new RangeError('fit');
    const engine = engines[arm],
      start = engine.prime(clock, history, past);
    const values = {};
    for (const key of keys) values[key] = engine.forecast(start, branch(future, key)).values;
    const m = future.findIndex((b) => b.meal),
      a = future.findIndex(motion);
    const both = m < 0 || a < 0 ? null : (Math.max(m, a) + 1) * R.step;
    const add = (v, i, j) => v + values.A[i][j] - values.Z[i][j];
    values.D = values.M.map((pair, i) => pair.map((v, j) => add(v, i, j)));
    const gap = values.J.map((pair, i) =>
      pair.map((v, j) => {
        const delta = v - values.D[i][j];
        if ((both === null || R.step * (i + 1) < both) && Math.abs(delta) > 1e-8)
          throw new Error('early interaction');
        return Math.abs(delta) < 1e-10 ? 0 : delta;
      }),
    );
    return { arm, clock, both, values, gap };
  }
  function describe(bins) {
    const sums = nutrients.map(() => 0),
      clipped = [];
    const { dose_scale_g, dose_ceiling } = fits.all;
    let activity = 0,
      meals = 0;
    bins.forEach((b, i) => {
      if (b.meal) {
        meals++;
        nutrients.forEach((k, j) => {
          const limit = dose_scale_g[j] * dose_ceiling,
            grams = b[k] || 0;
          sums[j] += Math.min(limit, grams);
          if (grams > limit) clipped.push({ key: k, grams, limit, offset: i * R.step });
        });
      }
      activity += R.step * kinds.reduce((v, k) => v + (b[k] || 0), 0);
    });
    return { meals, sums, activity, clipped };
  }
  function csv(result, bins, shift, percent) {
    const fields = [...keys, 'D', 'gap'];
    const unit = ['glucose_mg_dl', 'pulse_bpm'];
    const header = [
      'fit',
      'fit_sha256',
      'origin_local_min',
      'horizon_min',
      'move_shift_min',
      'meal_percent',
      'meal',
      'carb_input_g',
      'fat_input_g',
      'protein_input_g',
      ...kinds.map((k) => k + '_fraction'),
      'sleep_fraction',
      ...fields.flatMap((k) => unit.map((u) => k + '_' + u)),
    ];
    const rows = bins.map((b, i) => {
      const encoded = R.encode(result.clock + i * R.step, b);
      return [
        result.arm,
        fits[result.arm].source_fit_sha256,
        result.clock,
        (i + 1) * R.step,
        shift,
        percent,
        +!!b.meal,
        ...encoded.slice(3, 6).map((q, j) => q * fits.all.dose_scale_g[j]),
        ...encoded.slice(6, 12),
        ...fields.flatMap((key) => (key === 'gap' ? result.gap[i] : result.values[key][i])),
      ];
    });
    return [header, ...rows].map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  S.Composition = Object.freeze({ run, describe, branch, bounds, csv, fits, keys });
})(globalThis.HWMStudio);
