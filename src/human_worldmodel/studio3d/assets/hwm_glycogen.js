/* Temporary change in liver glycogen, not a deduction from the blood or gut.
 * Model, group-level cross-study check and limitations in tools/evidence/GLYCOGEN.md. */
(function (S) {
  'use strict';
  const data = S.GlycogenData;
  const { fits, breakfast, dinner } = data;
  const nominal = Object.freeze({ tau: fits.uptake.tau, scale: 100 });
  const { abs, exp, max, min } = Math;
  const studies = new Map();
  // Exact update of equal-time-constant stages for a pulse placed at the
  // midpoint of each interval. A pulse at 0.5 min first affects minute 1.
  function response(cumulative, { tau, gain }) {
    if (!Number.isFinite(tau) || tau <= 0 || !Number.isFinite(gain) || gain < 0 || cumulative[0] !== 0)
      throw RangeError('glycogen-input');
    const a = exp(-1 / tau),
      b = exp(-0.5 / tau);
    const y = new Float64Array(cumulative.length);
    let p = 0,
      q = 0;
    for (let i = 1; i < y.length; i++) {
      const delta = cumulative[i] - cumulative[i - 1];
      if (!Number.isFinite(delta) || delta < -1e-8) throw RangeError('glycogen-pulse');
      const half = b * max(0, delta);
      q = a * (q + p / tau) + half / (2 * tau);
      p = a * p + half;
      y[i] = Math.E * gain * q;
    }
    return y;
  }
  function interpolate(curve, t) {
    if (!(Number.isFinite(t) && t >= 0 && t <= curve.length - 1)) throw RangeError('glycogen-time');
    const lo = Math.floor(t);
    return curve[lo] + (curve[Math.ceil(t)] - curve[lo]) * (t - lo);
  }
  function trace(run, ledger, params = nominal) {
    const { tau, scale } = params;
    if (
      !(
        Number.isInteger(tau) &&
        tau >= 30 &&
        tau <= 360 &&
        Number.isInteger(scale) &&
        scale >= 50 &&
        scale <= 150
      )
    )
      throw RangeError('glycogen-probe');
    const { mass, rows } = ledger;
    const fitted = response(mass.absorbed, fits.uptake);
    const tuned = tau !== nominal.tau || scale !== 100;
    const value = tuned ? response(mass.absorbed, { tau, gain: (fits.uptake.gain * scale) / 100 }) : fitted;
    const intake = response(mass.consumed, fits.intake);
    const first = rows.reduce((a, b) => (!a || b.event.at < a.event.at ? b : a), null);
    const start = first?.event.at ?? null;
    const end = first ? start + (first.event.offer?.duration || first.event.duration || 45) : null;
    const morning = breakfast.meal.amount,
      evening = dinner.meal.amount;
    let peak = 0;
    for (let i = 1; i <= run.n; i++) if (value[i] > value[peak]) peak = i;
    function read(i) {
      if (!Number.isInteger(i) || i < 0 || i > run.n) throw RangeError('glycogen-minute');
      const age = start === null || i < start ? null : i - start;
      let count = 0,
        ongoing = false;
      // Do not warn on a future serving. The common ledger has already
      // subtracted declared fibre and excluded any unconsumed fraction.
      for (const r of rows)
        if (i >= r.event.at) {
          count++;
          if (i < r.event.at + (r.event.duration || 45)) ongoing = true;
        }
      return {
        minute: i,
        clock: (run.start + i) % 1440,
        age,
        meals: count,
        ongoing,
        consumed: mass.consumed[i],
        absorbed: mass.absorbed[i],
        fitted: fitted[i],
        delta: value[i],
        rate: i ? value[i] - value[i - 1] : 0,
        accumulation: fits.accumulation.gain * mass.absorbed[i],
        intake: intake[i],
        early: age !== null && age > 0 && age < dinner.means[0][0],
        late: age !== null && age > breakfast.horizon,
        large: mass.consumed[i] > morning + 1e-7,
        small: count > 0 && !ongoing && mass.consumed[i] + 1e-7 < evening,
      };
    }
    return { n: run.n, start, end, peak, read, fitted, value, tuned, tau, scale };
  }
  // Use only meal inputs and frozen coefficients. Survey points are used
  // below for scoring after the simulated trajectory is complete.
  function study(key) {
    if (studies.has(key)) return studies.get(key);
    if (!['breakfast', 'dinner'].includes(key)) throw RangeError('glycogen-study');
    const spec = data[key];
    const D = S.Dynamics;
    const run = D.plan({}, [D.makeEvent('meal', 0, spec.meal)], spec.horizon, key === 'dinner' ? 1020 : 480);
    const ledger = D.metabolism(run);
    const model = trace(run, ledger);
    const cumulative = ledger.mass.absorbed.map((x) => x * fits.accumulation.gain);
    const samples = spec.means.map(([minute, c]) => {
      const observed = c - spec.baseline;
      const value = interpolate(model.value, minute);
      return {
        minute,
        observed,
        value,
        error: value - observed,
        accumulation: interpolate(cumulative, minute),
      };
    });
    const groups =
      key === 'dinner'
        ? data.windows.map(([a, b]) => samples.filter((r) => r.minute >= a && r.minute <= b))
        : samples.slice(1).map((s) => [s]);
    const means = groups.map((group) => {
      const average = (k) => group.reduce((a, s) => a + s[k], 0) / group.length;
      return {
        minute: average('minute'),
        observed: average('observed'),
        value: average('value'),
        accumulation: average('accumulation'),
      };
    });
    const mae = (measure, k) => measure.reduce((a, s) => a + abs(s[k] - s.observed), 0) / measure.length;
    const result = {
      ...spec,
      model,
      cumulative,
      samples,
      means,
      mae: mae(means, 'value'),
      control: mae(means, 'accumulation'),
      pointMae: mae(key === 'dinner' ? samples : samples.slice(1), 'value'),
    };
    studies.set(key, result);
    return result;
  }
  const number = (v) => (v === null ? '' : +v.toFixed(8));
  const table = (rows) => rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  function csv(s) {
    const rows = [
      [
        'minute',
        'clock_min',
        'since_first_meal_min',
        'meals_started',
        'available_carbohydrate_eaten_g',
        'absorbed_g',
        'tau_min',
        'gain_percent',
        'model_delta_mmol_per_L_liver',
        'last_min_change_mmol_per_L_liver',
        'fitted_delta_mmol_per_L_liver',
        'cumulative_control_delta_mmol_per_L_liver',
        'intake_control_delta_mmol_per_L_liver',
        'below_first_postmeal_time',
        'beyond_560min',
        'over_training_dose',
        'below_dinner_dose',
        'still_eating',
      ],
    ];
    for (let i = 0; i <= s.n; i++) {
      const r = s.read(i);
      rows.push([
        i,
        r.clock,
        r.age,
        r.meals,
        number(r.consumed),
        number(r.absorbed),
        s.tau,
        s.scale,
        number(r.delta),
        number(r.rate),
        number(r.fitted),
        number(r.accumulation),
        number(r.intake),
        +r.early,
        +r.late,
        +r.large,
        +r.small,
        +r.ongoing,
      ]);
    }
    return table(rows);
  }
  function referenceCsv() {
    const rows = [
      [
        'study',
        'group_n',
        'summary',
        'minute_from_meal',
        'baseline_mmol_per_L_liver',
        'observed_delta_mmol_per_L_liver',
        'predicted_delta_mmol_per_L_liver',
        'cumulative_control_delta_mmol_per_L_liver',
        'prediction_minus_observation_mmol_per_L_liver',
        'source_doi',
      ],
    ];
    for (const k of ['breakfast', 'dinner']) {
      const s = study(k);
      function append(row, kind) {
        rows.push([
          k,
          s.n,
          kind,
          row.minute,
          number(s.baseline),
          number(row.observed),
          number(row.value),
          number(row.accumulation),
          number(row.value - row.observed),
          k === 'breakfast' ? data.source[0] : data.source[2],
        ]);
      }
      s.samples.forEach((r) => append(r, 'group_mean'));
      if (k === 'dinner') s.means.forEach((r) => append(r, 'window_mean'));
    }
    return table(rows);
  }
  S.Glycogen = Object.freeze({ data, nominal, response, interpolate, trace, study, csv, referenceCsv });
})(globalThis.HWMStudio);
