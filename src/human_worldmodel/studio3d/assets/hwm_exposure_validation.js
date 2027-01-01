/* Historical group measurements, never a dose or person record.
 * See EXPOSURE_REFERENCE.md, EXPOSURE_EXCHANGE.md and EXPOSURE_URINARY_TRIAL.md.
 * The measured reference is allowed only at a scheduled draw in the same trial. */
(function (S) {
  'use strict';
  const D = S.ExposureValidationData,
    C = S.ExposureCirculation,
    { abs, max, sqrt } = Math;
  const eligible = {
    reference: [
      'learned',
      'half',
      'fixed',
      'full',
      'copy',
      'scaled',
      'empirical',
      'ratio24',
      'exp12',
      'closest',
    ],
    sampling: ['F', 'E', 'D', 'two', 'four', 'C', 'scale', 'empirical'],
    registry: ['nominal', 'calibrated', 'duration', 'custom'],
  };
  const families = {
    reference: ['chen', 'jiang'],
    sampling: [...Object.keys(D.cases).slice(2), 'chen', 'jiang'],
    registry: Object.keys(D.trials),
  };
  const needsReference = new Set(['learned', 'half', 'full', 'copy', 'scaled', 'ratio24']);
  const allowed = (family, hide = false) =>
    eligible[family].filter((k) => family !== 'reference' || !hide || !needsReference.has(k));
  function valid(list, v) {
    if (!list.includes(v)) throw new RangeError('Unknown historical comparison');
    return v;
  }
  const onClock = (x, h) => x.findIndex((v) => abs(v - h) < 1e-7);
  function stats(points, field) {
    if (!points.length) return null;
    const vals = points.map((u) => [u[field], u.measured]);
    const result = C.score(vals);
    return { ...result, n: points.length };
  }
  function score(points, from, to) {
    const within = points.filter((o) => o.h > from && o.h <= to && o.pred != null);
    if (!within.length) return null;
    return {
      from,
      to,
      current: stats(within, 'pred'),
      other: stats(within, 'other'),
      hours: within.map((o) => o.h),
    };
  }
  function worst(points) {
    return points.reduce((p, q) => (p && abs(p.pred - p.measured) >= abs(q.pred - q.measured) ? p : q), null);
  }
  // A tiny, per-view cache supports instant A/B comparisons and is released
  // with the panel. Every trajectory is computed independently of the scores.
  function create() {
    const cache = new Map();
    function build(protocol, input) {
      const key = JSON.stringify([protocol, input]);
      if (cache.has(key)) return cache.get(key);
      const fit = C.experiment(protocol, input);
      if (cache.size >= 7) cache.delete(cache.keys().next().value);
      cache.set(key, fit);
      return fit;
    }
    function study(row, params, split = null) {
      if (typeof params === 'number') return build('sample' + row.mg, { entry: params, kidneySplit: split });
      const [speed, entry, partition, storage, conductance = 1] = params;
      return build('sample' + row.mg, {
        speed,
        entry: entry * D.entry,
        partition,
        storage,
        conductance,
        kidneySplit: split,
      });
    }
    function run(key, opts = {}) {
      const family = valid(
        Object.keys(families),
        opts.family ??
          (Object.hasOwn(D.trials, key)
            ? 'registry'
            : families.reference.includes(key)
              ? 'reference'
              : 'sampling'),
      );
      valid(families[family], key);
      if (family === 'registry') return registry(key, opts, build);
      const sampling = family === 'sampling',
        row = D.cases[key],
        { hours, observed, mg } = row;
      const hidden = !sampling && !!opts.hidden;
      const methods = allowed(family, hidden),
        method = valid(methods, opts.method ?? (sampling ? 'F' : hidden ? 'fixed' : 'learned'));
      const start = valid(['AA', 'BB', 'AB', 'BA'], opts.start ?? 'AA');
      const external = !sampling && needsReference.has(method);
      const origin = sampling ? 6 : ['ratio24', 'exp12', 'closest'].includes(method) ? 24 : 2;
      const end = max(hours.at(-1), row.through || 0);
      const day = (h) => observed[hours.indexOf(h)];
      let baseline,
        compare,
        ref = null,
        fit,
        other,
        used,
        estimate,
        physical,
        projection,
        split = null;
      if (sampling) {
        const all = methods.filter((k) => k !== 'empirical');
        const comparator = valid(all, opts.compare ?? (method === 'D' ? 'scale' : 'D'));
        if (comparator === method) throw new RangeError('Identical models');
        physical = method === 'empirical' ? comparator : method;
        projection = physical !== method;
        compare = comparator;
        const params = (k) => (k === 'scale' ? row.scale : row.factors[k]);
        if (opts.split != null) {
          if (!row.through || projection) throw new RangeError('No recovery observation');
          S.ExposureFlow.valid(opts.split, 0, 1);
          split = opts.split;
        }
        baseline = study(row, params(physical));
        fit = split == null ? baseline : study(row, params(physical), split);
        other = study(row, params(compare));
        used =
          method === 'scale'
            ? [6]
            : method === 'four'
              ? [1, 2, 4]
              : ['two', 'C'].includes(method)
                ? [1, 2]
                : [1, 2, 6];
        estimate = (h, i) => (projection ? (row.empirical[i] ?? null) : fit.plasma(h));
      } else {
        const path = (k) => study(row, row.factors[k]);
        // Access to hour 24 of the test is exclusive to the three later benchmarks.
        const closer =
          method === 'closest' && abs(path('B').plasma(24) - day(24)) < abs(path('A').plasma(24) - day(24));
        physical = method === 'closest' ? (closer ? 'B' : 'A') : start[0];
        compare = physical === 'A' ? 'B' : 'A';
        fit = baseline = path(physical);
        other = path(compare);
        if (!hidden) ref = study(row, row['ref' + start[1]]);
        used =
          method === 'exp12'
            ? [12, 24]
            : method === 'ratio24'
              ? [24]
              : method === 'closest'
                ? [1, 2, 24]
                : method === 'copy'
                  ? []
                  : [1, 2];
        const reference = (h) => row.reference[hours.indexOf(h)];
        const ratio = method === 'scaled' ? sqrt((day(1) * day(2)) / (reference(1) * reference(2))) : null;
        projection = !['fixed', 'closest'].includes(method);
        estimate = (h, i) => {
          if (origin === 24 && h <= 24) return null;
          if (!projection) return fit.plasma(h);
          if (i < 0) return null;
          if (method === 'exp12') return day(24) * (day(24) / day(12)) ** ((h - 24) / 12);
          if (method === 'empirical') return row.empirical2[i];
          if (method === 'copy') return row.reference[i];
          if (method === 'scaled') return row.reference[i] * ratio;
          if (method === 'ratio24') return (row.reference[i] * day(24)) / reference(24);
          const w = method === 'learned' ? D.weight : method === 'half' ? 0.5 : 1;
          return fit.plasma(h) * (row.reference[i] / ref.plasma(h)) ** w;
        };
      }
      const modelFor = { all: fit, compare: other };
      if (ref) modelFor.reference = ref;
      if (sampling && split !== null) modelFor.nominal = baseline;
      const curve = (h) => {
        S.ExposureFlow.valid(h, 0, end);
        const i = onClock(hours, h),
          plasma = fit.plasma(h),
          pred = estimate(h, i);
        return {
          h,
          plasma,
          pred,
          other: (sampling || !projection ? other : fit).plasma(h),
          alt: other.plasma(h),
          measured: i < 0 ? null : observed[i],
          reference: !ref || i < 0 ? null : row.reference[i],
          ref: ref?.plasma(h) ?? null,
        };
      };
      const points = hours.map((h) => ({
        ...curve(h),
        used: used.includes(h),
        eligible: h > origin && h <= 72,
      }));
      const scores = [score(points, origin, 24), score(points, 24, 72)].filter(Boolean);
      const view = (h, part = 'all') => {
        S.ExposureFlow.valid(h, 0, end);
        const model = modelFor[valid(Object.keys(modelFor), part)],
          state = model.at(h);
        return { state, model, total: mg, interval: state.amounts.urine };
      };
      const trials = [...hours];
      if (row.through && row.through > hours.at(-1)) trials.push(row.through);
      return {
        review: true,
        family,
        row,
        key,
        method,
        methods,
        origin,
        end,
        hours: trials,
        used,
        points,
        scores,
        mass: mg,
        curve,
        view,
        fit,
        ref,
        other,
        physical,
        baseline,
        compare,
        split,
        modelFor,
        start,
        projection,
        hidden,
        external,
        worst: worst(points.filter((o) => o.eligible && o.pred != null)),
        settings: { family, method, compare, start, split, hidden },
      };
    }
    return { run, clear: () => cache.clear() };
  }
  // Integrated parent occupancy per unit in the pinned 31-state template,
  // independently verified through the single and periodic propagators.
  function registrations(p, withArea) {
    S.ExposureFlow.valid(p, 0, 1);
    const rows = [];
    for (const [key, r] of Object.entries(D.trials)) {
      for (const j of [0, 1]) {
        const whole = !!(j || r.whole);
        const scale = withArea ? (r.area[j] * D.nm) / (r.mg * (whole ? D.period : D.first)) : 1;
        const entry = D.entry * scale;
        if (!(entry > 0 && entry < 1)) throw new RangeError('No physical entry');
        const pred = D.renal[j] * scale * p,
          measured = r.recovery[j];
        const converted = r.amount == null ? null : (r.amount[j] * D.nm) / (10 * r.mg);
        rows.push({
          key,
          nct: r.nct,
          study: r.study,
          mg: r.mg,
          phase: j ? 'steady' : 'first',
          whole,
          entry,
          area: r.area[j],
          converted,
          pred,
          measured,
          error: pred - measured,
        });
      }
    }
    const summarize = (group) => {
      const mae = group.reduce((t, x) => t + abs(x.error), 0) / group.length;
      return {
        mae,
        n: group.length,
        bias: group.reduce((t, x) => t + x.error, 0) / group.length,
        factor: p > 0 ? C.score(group.map((q) => [q.pred, q.measured])).factor : null,
      };
    };
    return {
      rows,
      all: summarize(rows),
      first: summarize(rows.filter((z) => z.phase === 'first')),
      steady: summarize(rows.filter((z) => z.phase === 'steady')),
    };
  }
  function registry(key, opts, build) {
    const row = D.trials[key],
      family = 'registry',
      methods = eligible.registry;
    const phase = valid(['first', 'steady'], opts.phase ?? 'steady');
    const method = valid(methods, opts.method ?? 'nominal');
    const compare = method === 'nominal' ? 'calibrated' : 'nominal';
    const withArea = opts.withArea !== false;
    const split = method === 'custom' ? S.ExposureFlow.valid(opts.split, 0, 1) : D.partition[method];
    const tables = registrations(split, withArea),
      benchmarks = registrations(D.partition[compare], withArea);
    const condition = tables.rows.find((q) => q.phase === phase && q.key === key);
    const make = (p) =>
      build((phase === 'first' ? 'sample' : 'interval') + row.mg, { entry: condition.entry, kidneySplit: p });
    const fit = make(split),
      other = make(D.partition[compare]);
    if (abs(fit.at(24).percent - condition.pred) > 1e-5) throw new RangeError('Inconsistent recovery');
    const modelFor = { all: fit, compare: other };
    function view(h, part = 'all') {
      S.ExposureFlow.valid(h, 0, 24);
      const model = modelFor[valid(Object.keys(modelFor), part)];
      const state = model.at(h);
      return { state, model, total: model.study.totalMass, interval: state.amounts.urine };
    }
    function curve(h) {
      const v = view(h).state;
      return {
        h,
        plasma: v.plasma,
        pred: v.percent,
        other: other.at(h).percent,
        measured: abs(h - 24) < 1e-7 ? condition.measured : null,
      };
    }
    const point = { ...curve(24), eligible: true, used: false };
    return {
      review: true,
      family,
      key,
      row,
      method,
      compare,
      methods,
      fit,
      other,
      modelFor,
      baseline: fit,
      mass: row.mg,
      condition,
      tables,
      benchmarks,
      phase,
      withArea,
      split,
      end: 24,
      origin: 0,
      hours: [0, 6, 12, 18, 24],
      points: [point],
      worst: point,
      curve,
      view,
      settings: { family, method, phase, split, withArea },
    };
  }
  function csv(sim) {
    const registry = sim.family === 'registry';
    const rows = registry
      ? sim.tables.rows.map((r) => ({
          trial: r.nct,
          study: r.study,
          oral_event_mg: r.mg,
          phase: r.phase,
          summary: 'geometric',
          duration_h: 24,
          auc_input_used: +sim.withArea,
          area_nmol_h_L: sim.withArea ? r.area : null,
          area_basis: sim.withArea ? (r.whole ? 'infinite_or_steady' : 'first_interval') : null,
          entry_fraction: r.entry,
          partition_mode: sim.method,
          renal_parent_fraction: sim.split,
          reported_percent: r.measured,
          predicted_percent: r.pred,
          error_pp: r.error,
          amount_implied_percent_posthoc: r.converted,
          prediction_lock: sim.method === 'custom' ? null : D.locks.registry,
        }))
      : sim.points.map((o) => {
          const isRef = sim.family === 'reference',
            x = sim.view(o.h),
            z = x.state,
            m = z.amounts,
            params = x.model.study;
          return {
            study: sim.key,
            pmid: sim.row.pmid,
            experiment: sim.family,
            hour: o.h,
            oral_event_mg: sim.mass,
            estimator: sim.method,
            fit_draw: +o.used,
            scored: +o.eligible,
            plasma_ng_mL: o.measured,
            uses_full_reference: +!!sim.external,
            paired_reference_ng_mL: sim.ref ? o.reference : null,
            estimate_ng_mL: o.pred,
            estimate_minus_observed_ng_mL: o.pred == null ? null : o.pred - o.measured,
            comparator: isRef && sim.projection ? sim.physical : sim.compare,
            comparator_ng_mL: o.other,
            vessel_model: sim.physical,
            reference_model: sim.ref ? sim.start[1] : null,
            physical_vein_ng_mL: z.plasma,
            alternate_vein_ng_mL: o.alt,
            slow_pool_mg: m.deep,
            plasma_parent_mg: m.plasma,
            urine_parent_mg: m.urine,
            urine_conjugate_parent_eq_mg: m.urineEG,
            renal_parent_fraction: params.kidneySplit,
            conductance_factor: params.conductance,
            total_parent_eq_mg: Object.values(m).reduce((a, b) => a + b, 0),
            recovery_hour: sim.row.through ?? null,
            observed_recovery_percent: sim.row.recovery ?? null,
            estimated_recovery_percent: sim.row.through ? sim.fit.at(sim.row.through).percent : null,
            forecast_commit: isRef ? (o.h > 24 ? D.locks.late : D.locks.first) : null,
          };
        });
    const data = rows.map((r) => ({
      ...r,
      model_source: '10.5281/zenodo.18480677',
      derived_license: 'CC BY-SA 4.0',
    }));
    return [Object.keys(data[0]), ...data.map(Object.values)].map((r) => r.join(',')).join('\n') + '\n';
  }
  S.ExposureValidation = Object.freeze({ create, csv, registrations, families, allowed });
})(globalThis.HWMStudio);
