/* Standalone group PK replay and mass ledger. A hypothetical tracer
 * takes physical inputs only and never inherits empagliflozin response. */
(function (S) {
  'use strict';
  const D = S.ExposureData,
    F = S.ExposureFlow;
  const { id, valid, organs } = F;
  const ledger = ['oral', ...organs, ...F.sinks];
  const standard = {
    meal: 'fast',
    mg: 10,
    events: 1,
    hours: 24,
    site: 'muscle',
    mode: 'unchanged',
    egfr: 100,
    hct: D.fast.hct,
    cells: D.fast.cells,
    work: 1,
    cardiac: 1,
    kidney_k: 1,
    liver_k: 1,
    glucose: D.reference.glucose,
    filtration: D.reference.filtration,
    custom: null,
  };
  // The retained quantities change only when a model parameter changes.
  // Free and bound signals decompose a sample, never an extra amount.
  const tracer = {
    mg: 5,
    mw: 400,
    absorbed: 0.75,
    ka: 1.2,
    transit: 4,
    renal: 4,
    hepatic: 4,
    scale: 0.7,
    slow: 18,
    ps: 2,
    unbound: 0.25,
  };
  const ranges = {
    mg: [0.01, 1000],
    mw: [30, 3000],
    absorbed: [0.01, 1],
    ka: [0.05, 10],
    transit: [0.5, 30],
    renal: [0, 80],
    hepatic: [0, 80],
    scale: [0.1, 3],
    slow: [1, 200],
    ps: [0.05, 50],
    unbound: [0, 1],
  };
  function setup(opts = {}) {
    const c = { ...standard, ...opts };
    if (
      !['fast', 'fed'].includes(c.meal) ||
      ![1, 5].includes(c.events) ||
      ![24, 72].includes(c.hours) ||
      (c.events === 5 && c.hours !== 24) ||
      !['muscle', 'fat'].includes(c.site)
    )
      throw new RangeError('Unknown exposure protocol');
    const custom = c.custom !== null;
    let p, mg, mw;
    if (custom) {
      for (const [k, range] of Object.entries(ranges)) valid(c.custom?.[k], ...range);
      if (c.meal !== 'fast' || c.events !== 1 || c.mode !== 'unchanged')
        throw new RangeError('Single tracer only');
      ({ mg, mw } = c.custom);
      p = { ...D.fast };
      for (const k of Object.keys(F.limits)) if (Object.hasOwn(ranges, k)) p[k] = c.custom[k];
    } else {
      if (![10, 25].includes(c.mg)) throw new RangeError('Use study masses');
      mg = c.mg;
      mw = D.mass;
      p = { ...F.renalShift(D[c.meal], c.egfr, c.mode) };
    }
    for (const k of ['site', 'cells', 'hct', 'work', 'cardiac', 'kidney_k', 'liver_k']) p[k] = c[k];
    const flow = F.system(p);
    valid(c.glucose, 40, 400);
    valid(c.filtration, 10, 180);
    return { c, p, custom, mg, mw, events: c.events, total: mg * c.events, minutes: c.hours * 60, flow };
  }
  function pd(cp, glucose, filtration, minute) {
    const pd = D.pd,
      L = D.reference;
    const x = (cp / pd.ec50) ** pd.hill;
    const fraction = (pd.ceiling * x) / (1 + x);
    const filtered = glucose * filtration * 0.0006;
    const background = minute <= 1440 ? L.background24 / 24 : (L.background72 - L.background24) / 48;
    const extra = Math.max(0, filtered - background) * fraction;
    return { filtered, fraction, extra, recovered: Math.max(0, filtered - background) - extra };
  }
  function run(opts = {}, day = null) {
    const model = setup(opts),
      { mg, minutes, flow, c, custom, total, p } = model;
    if (day && (day.length !== 1441 || minutes > 1440 || custom)) throw new RangeError('Need one body day');
    const step = F.transition(flow, 1 / 60),
      half = F.transition(flow, 1 / 120);
    let row = F.days(flow, c.events, mg);
    const startArea = F.area(flow, row),
      pastUrine = row[id.urine];
    let filtered = 0,
      extra = 0,
      residual = 0;
    const rows = [];
    for (let i = 0; i <= minutes; i++) {
      let response = null;
      const sugar = day ? valid(day[i], 0, 1000) : c.glucose;
      if (i) {
        if (!custom) {
          const mid = F.advance(row, half);
          const mean = day?.length ? (sugar + day[i - 1]) * 0.5 : sugar;
          const d = pd((mid[id.vein] * 1000) / flow.cap.vein, mean, c.filtration, i);
          extra += d.extra / 60;
          filtered += d.filtered / 60;
        }
        row = F.advance(row, step);
      }
      const current = F.at(flow, row);
      const m = current.mass;
      const sum = ledger.reduce((s, k) => s + m[k], 0);
      residual = Math.max(residual, Math.abs(sum - total));
      if (!custom)
        response = {
          ...pd(current.sample.plasma, sugar, c.filtration, i),
          glucose: sugar,
          cumulative: extra,
          load: filtered,
        };
      rows.push({
        ...current,
        minute: i,
        auc: current.auc - startArea,
        intervalUrine: m.urine - pastUrine,
        retained: organs.reduce((s, k) => s + m[k], 0),
        response,
      });
    }
    if (!(residual < 1e-8)) throw new Error('Parent balance');
    const peak = rows.reduce((a, b) => (a.sample.plasma > b.sample.plasma ? a : b));
    return { ...model, rows, residual, peak, day: !!day };
  }
  function pair(opts, day) {
    const muscle = run({ ...opts, site: 'muscle' }, day);
    const fat = muscle.c.work === 1 ? alternate(muscle) : run({ ...opts, site: 'fat' }, day);
    return { muscle, fat };
  }
  // The weights of the two equal-flow interpretations are identical at
  // rest. Run the second physical realization, never swap whole organs.
  function alternate(model) {
    const { c, mg, rows, p } = model;
    const alt = { ...p, site: 'fat' },
      flow = F.system(alt),
      step = F.transition(flow, 1 / 60);
    let row = F.days(flow, c.events, mg);
    const list = rows.map((s, i) => {
      if (i) row = F.advance(row, step);
      return { ...s, mass: F.mass(row, 'fat') };
    });
    return { ...model, c: { ...c, site: 'fat' }, p: alt, flow, rows: list, peak: list[model.peak.minute] };
  }
  function point(model, row, organ) {
    if (!Object.hasOwn(D.volume, organ)) throw new RangeError('Unknown tissue');
    const amount = row.mass[organ],
      mean = (1000 * amount) / D.volume[organ];
    const sample = F.blood.includes(organ) ? F.sample(row.mass, model.flow.B, model.p, organ) : null;
    return { amount, mean, sample, nmol: ((sample?.plasma ?? mean) * 1000) / model.mw };
  }
  function csv(model) {
    const fixed = (v) => Math.round(v * 1e9) / 1e9;
    const columns = [
      'minute',
      'venous_plasma_ng_ml',
      'venous_free_ng_ml',
      'venous_bound_ng_ml',
      'venous_cells_ng_ml',
      'whole_vein_ng_ml',
      'area_interval_ng_h_ml',
      'interval_urine_parent_mg',
      ...ledger.map((k) => k + '_mg'),
      ...organs.map((k) => k + '_ng_ml'),
    ];
    if (!model.custom) columns.push('scenario_glucose_mg_dl', 'filtered_g', 'additional_glucose_g');
    return (
      [
        columns.join(','),
        ...model.rows.map((r) =>
          [
            r.minute,
            r.sample.plasma,
            r.sample.free,
            r.sample.bound,
            r.sample.cells,
            r.sample.whole,
            r.auc,
            r.intervalUrine,
            ...ledger.map((k) => r.mass[k]),
            ...organs.map((k) => (1000 * r.mass[k]) / D.volume[k]),
            ...(model.custom ? [] : [r.response.glucose, r.response.load, r.response.cumulative]),
          ]
            .map(fixed)
            .join(','),
        ),
      ].join('\n') + '\n'
    );
  }
  S.Exposure = Object.freeze({ standard, tracer, ranges, setup, pd, run, pair, point, csv, ledger });
})(globalThis.HWMStudio);
