/* Recompute the oral challenge and renal collections from group inputs.
 * Time is in minutes, plasma in ng/mL, glucose in mg/dL. The glucose
 * balance follows an increment from the observed or assumed fasting state.
 * No personal predictions and no changes to the live person's physiology. */
(function (S) {
  'use strict';
  const D = S.ExposureResponseData,
    E = S.Exposure,
    F = S.ExposureFlow;
  const { abs, log, log1p, exp, expm1, min, max } = Math;
  const { oral: A, kidney: K } = D;
  const methods = ['gamma', 'gamma_delay', 'sustained', 'sustained_delay'];
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const mae = (a) => mean(a.map(abs));
  function check(key, record) {
    if (!Object.hasOwn(record, key)) throw new RangeError('Unexpected response study selection');
    return record[key];
  }
  const h = (c) => E.pd(c, K.reference, 100, 1).fraction;
  const ratio = A.observed.pk.empagliflozin.area_ratio[0];
  function exposure(arm) {
    if (arm === 'partner') return A.cp.map(() => 0);
    if (arm === 'combined') return A.cp.map((x) => x * ratio);
    if (arm === 'clearance') return A.clearance;
    if (arm === 'single') return A.cp;
    throw new RangeError('Unknown plasma condition');
  }
  function arrival(t, rate, duration) {
    if (!duration) return 1 - (1 + rate * t) * exp(-rate * t);
    const T = duration / 60;
    return t < T
      ? (t + expm1(-rate * t) / rate) / T
      : 1 + (expm1(-rate * T) * exp(-rate * (t - T))) / (rate * T);
  }
  function integrate(cp, initial, method, rate, k, fraction, relax) {
    const { volume, filtration } = A.settings;
    const dt = 1 / 60,
      scale = 100 / volume;
    const delay = method.endsWith('_delay'),
      duration = method.startsWith('sustained') ? D.duration : 0;
    const [t, s] = K.base,
      basal = initial / scale;
    const spill = (g) => s * log1p(exp((g - t) / s)),
      zero = spill(initial);
    const input = (i) => A.drink * fraction * arrival(i * dt, rate, duration);
    function losses(x, memory, drug) {
      const d = x * scale,
        block = h(drug);
      const u = filtration * 0.0006 * (block * d + (1 - block) * (spill(initial + d) - zero));
      const sink = relax * x + k * (delay ? memory * (1 + x / basal) : x);
      return [u, sink];
    }
    let mass = 0,
      action = 0,
      source = 0,
      renal = 0,
      other = 0,
      area = 0;
    const rows = [];
    for (let i = 0; i <= 240; i++) {
      if (!(abs(source - mass - renal - other) < 1e-8 && mass >= -basal && action >= 0))
        throw new Error('Glucose mass balance');
      rows.push({
        minute: i,
        plasma: cp[2 * i],
        glucose: initial + mass * scale,
        area,
        source,
        mass,
        renal,
        other,
        action,
      });
      if (i === 240) break;
      const [u0, o0] = losses(mass, action, cp[2 * i]);
      const mid = mass + (input(i + 0.5) - source) - 0.5 * dt * (u0 + o0);
      const z = delay ? action + (0.5 * dt * (max(mass, 0) - action)) / D.tau : 0;
      const [u, o] = losses(mid, z, cp[2 * i + 1]),
        end = input(i + 1);
      if (delay) action += (dt * (max(mid, 0) - z)) / D.tau;
      mass += end - source - dt * (u + o);
      source = end;
      area += dt * scale * mid;
      renal += dt * u;
      other += dt * o;
    }
    return rows;
  }
  // A mixture averages complete traces. It is not a single feedback law.
  function mix(a, b, w) {
    F.valid(w, 0, 1);
    return a.map((row, i) =>
      Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v + w * (b[i][k] - v)])),
    );
  }
  function conditioned(study, key, early, fit) {
    const cp = exposure(study === 'external' ? 'partner' : key);
    const models = {};
    for (const m of methods) models[m] = integrate(cp, early[0], m, ...fit[m], A.settings.fraction, D.relax);
    if (study === 'external') {
      models.mixture = mix(models.gamma_delay, models.sustained_delay, D.weight);
      models.equal = mix(models.gamma_delay, models.sustained_delay, 0.5);
    }
    // Only the 120-minute and later values exist for this comparator.
    models.hold = range(241).map((i) => ({
      minute: i,
      plasma: cp[2 * i],
      glucose: i >= 120 ? early[4] : null,
    }));
    return models;
  }
  function forecast(study, key) {
    const { y, fit } = check(key, check(study, D.study));
    const models = conditioned(study, key, y.slice(0, 5), fit);
    const scores = {};
    for (const [k, rows] of Object.entries(models)) {
      const errors = D.times.map((m, i) => (rows[m].glucose == null ? null : rows[m].glucose - y[i]));
      const late = errors.slice(5);
      scores[k] = {
        errors,
        mae: mae(late),
        bias: mean(late),
        early: k === 'hold' ? null : mae(errors.slice(1, 5)),
      };
    }
    return { study, key, y, models, scores, fit };
  }
  // Share the earlier no-empagliflozin hypotheses with the change experiment.
  // Only the five conditioning readings enter the trace calculation.
  function comparator(early, fit) {
    if (early.length !== 5 || !early.every(Number.isFinite)) throw new RangeError('Five readings required');
    return conditioned('external', '', early, fit);
  }
  function challenge(key, override = null) {
    const [k0, f0] = check(key, A.fit);
    const k = override ? F.valid(override.k, 0, 3) : k0;
    const fraction = override ? F.valid(override.fraction, 0.3, 1) : f0;
    const single = key === 'single';
    const cp = exposure(single ? key : key === 'clearance' ? key : 'combined');
    const rows = integrate(cp, A.settings.fasting, 'gamma', A.settings.rate, k, fraction, 0);
    const observed = A.observed.pd.glucose.mean[single ? 0 : 1];
    const area = rows.at(-1).area;
    return { key, k, fraction, custom: !!override, observed, rows, area, error: area - observed };
  }
  function visits(key) {
    const { y, pred } = check(key, D.visits),
      scores = {};
    for (const [m, p] of Object.entries(pred)) {
      const errors = p.map((v, i) => v - y.day14[i]);
      scores[m] = { errors, mae: mae(errors), bias: mean(errors) };
    }
    return { key, y, pred, scores };
  }
  // At a given plasma concentration, compare transport hypotheses in
  // mg/min. The baseline constants come from the healthy calibration.
  const rules = ['base', 'capacity', 'lower', 'fraction', 'graded', 'borrowed'];
  function rates(rule, group, c, g, q) {
    const [t, w] = rule === 'borrowed' ? group.borrowed : rule === 'lower' ? K.low : K.base;
    const loss = (T) => w * (log1p(exp((g - T) / w)) - log1p(exp(-T / w)));
    const filtered = (g * q) / 100,
      block = h(c);
    const placebo =
      rule === 'base'
        ? min(filtered, (S.ExposureData.reference.background24 * 1000) / 1440)
        : (loss(t) * q) / 100;
    const ref = K.reference - K.background;
    let active;
    if (rule === 'capacity' || rule === 'lower') {
      const res = ref * (1 - block),
        lost = K.reference - res;
      const target = block ? res + w * (log(-expm1(-res / w)) - log(-expm1(-lost / w))) : t;
      active = (loss(target) * q) / 100;
    } else if (rule === 'graded' || rule === 'borrowed') {
      const b = K.power,
        untreated = g - loss(t);
      const factor = log1p(expm1(-b * log1p(-block)) * (untreated / ref) ** b) / b;
      active = ((g - untreated * exp(-factor)) * q) / 100;
    } else active = placebo + block * (filtered - placebo);
    if (!(active >= placebo - 1e-8 && active <= filtered + 1e-8 && placebo >= 0))
      throw new Error('Filtration balance');
    return { filtered, placebo, active, difference: active - placebo, recovered: filtered - active };
  }
  let parent;
  function circulation() {
    if (!parent) {
      const model = E.run({ mg: 25, meal: 'fast' }),
        { flow } = model;
      const half = F.transition(flow, 1 / 120);
      let state = F.days(flow, 1, model.mg);
      const midpoints = range(300).map(() => {
        state = F.advance(state, half);
        const cp = (state[F.id.vein] * 1000) / flow.cap.vein;
        state = F.advance(state, half);
        return cp;
      });
      parent = { model, midpoints };
    }
    return parent;
  }
  function clamp(key, rule, override = null) {
    const group = check(key, K.groups);
    if (!rules.includes(rule)) throw new RangeError('Unknown glucose recovery model');
    const { model, midpoints } = circulation();
    const { table, y } = group;
    const gfr = override ? F.valid(override.gfr, 30, 160) : table.gfr;
    const load = override ? override.load : K.load;
    if (!Array.isArray(load) || load.length !== 3) throw new RangeError('Need three targets');
    for (const g of load) F.valid(g, 5, 22);
    const custom = gfr !== table.gfr || load.some((x, i) => x !== K.load[i]);
    const windows = K.windows.map(([start, stop], i) => {
      const obs = custom
        ? null
        : {
            placebo: y.placebo[i],
            active: y.active[i],
            difference: y.placebo[i] == null ? null : y.active[i] - y.placebo[i],
          };
      return {
        start,
        stop,
        minutes: stop - start,
        obs,
        placebo: 0,
        active: 0,
        difference: 0,
        filtered: 0,
        plasma: 0,
        glucose: 0,
      };
    });
    let total = 0;
    const rows = range(301).map((i) => {
      const t = i - 120,
        glucose = K.unit * (t < 0 ? table.fasting : load[min(2, Math.floor(t / 60))]);
      const plasma = model.rows[i].sample.plasma;
      const period = windows.findIndex((x) => t >= x.start && t < x.stop);
      const row = {
        minute: i,
        t,
        glucose,
        plasma,
        period,
        total,
        ...rates(rule, group, plasma, glucose, gfr),
      };
      if (period !== -1) {
        const w = windows[period],
          cp = midpoints[i];
        const r = { plasma: cp, glucose, ...rates(rule, group, cp, glucose, gfr) };
        for (const k of ['plasma', 'glucose', 'filtered', 'placebo', 'active', 'difference'])
          w[k] += r[k] / w.minutes;
        if (period > 0) total += r.active / 1000;
      }
      return row;
    });
    const sums = ['placebo', 'active', 'difference'].map((k) =>
      windows.slice(1).reduce((s, x) => s + (x[k] * x.minutes) / 1000, 0),
    );
    if (abs(total - sums[1]) > 1e-8) throw new Error('Collection balance');
    return {
      key,
      rule,
      rows,
      windows,
      gfr,
      load,
      custom,
      model,
      sums,
      observed: custom ? null : table.total_g,
    };
  }
  const csv = (rows) =>
    rows
      .map((r) => r.map((v) => (typeof v === 'number' ? Number(v.toFixed(8)) : (v ?? ''))).join(','))
      .join('\n') + '\n';
  function exportCsv(study) {
    if (study.models) {
      return csv([
        [
          'study',
          'group',
          'model',
          'minute',
          'role',
          'observed_mg_dl',
          'calculated_mg_dl',
          'residual_mg_dl',
          'late_mae_mg_dl',
          'late_bias_mg_dl',
        ],
        ...Object.entries(study.models).flatMap(([k, rows]) =>
          D.times.map((m, i) => {
            const s = study.scores[k];
            return [
              study.study,
              study.key,
              k,
              m,
              i === 0 ? 'baseline' : i < 5 ? 'conditioning' : 'later',
              study.y[i],
              rows[m].glucose,
              s.errors[i],
              s.mae,
              s.bias,
            ];
          }),
        ),
      ]);
    }
    if (study.pred)
      return csv([
        [
          'group',
          'model',
          'target_mg_dl',
          'baseline_pct',
          'hours48_pct',
          'day14_pct',
          'calculated_pct',
          'residual_pp',
        ],
        ...Object.entries(study.pred).flatMap(([k, values]) =>
          D.targets.map((g, i) => [
            study.key,
            k,
            g,
            study.y.baseline[i],
            study.y.hours48[i],
            study.y.day14[i],
            values[i],
            study.scores[k].errors[i],
          ]),
        ),
      ]);
    if (study.windows)
      return csv([
        [
          'cohort_template',
          'custom',
          'rule',
          'gfr_ml_min',
          'start_min',
          'stop_min',
          'plasma_ng_ml',
          'glucose_mg_dl',
          'filtered_mg_min',
          'placebo_mg_min',
          'active_mg_min',
          'diff_mg_min',
          'obs_placebo_mg_min',
          'obs_active_mg_min',
          'obs_diff_mg_min',
        ],
        ...study.windows.map((w) => [
          study.key,
          study.custom,
          study.rule,
          study.gfr,
          w.start,
          w.stop,
          w.plasma,
          w.glucose,
          w.filtered,
          w.placebo,
          w.active,
          w.difference,
          w.obs?.placebo,
          w.obs?.active,
          w.obs?.difference,
        ]),
      ]);
    return csv([
      [
        'scenario',
        'custom',
        'k_per_h',
        'appearance_fraction',
        'minute',
        'plasma_ng_ml',
        'glucose_mg_dl',
        'iauc_mg_h_dl',
        'appearance_g',
        'retained_g',
        'extra_urine_g',
        'other_g',
      ],
      ...study.rows.map((r) => [
        study.key,
        study.custom,
        study.k,
        study.fraction,
        r.minute,
        r.plasma,
        r.glucose,
        r.area,
        r.source,
        r.mass,
        r.renal,
        r.other,
      ]),
    ]);
  }
  S.ExposureResponse = Object.freeze({
    forecast,
    comparator,
    csv,
    challenge,
    visits,
    clamp,
    exportCsv,
    methods,
    rules,
    mae,
    mean,
  });
})(globalThis.HWMStudio);
