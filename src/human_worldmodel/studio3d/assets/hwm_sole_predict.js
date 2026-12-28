/* Transfer in heel-to-metatarsal coordinates. These are paths on a known
 * stance clock. No intensity of pressure or contact force is inferred.
 * Reference means use different eligibility from paired training means. */
(function (S) {
  'use strict';
  const counts = Object.freeze([1, 2, 3, 5, 8]);
  const controls = Object.freeze({ forward: 15, medial: 8, roll: 10 });
  const methods = (target) => [
    'mean',
    'copy',
    'half',
    'full',
    'fixed',
    ...(target === 'slow' ? ['adaptive'] : []),
  ];
  function defaults(target) {
    return { target, rule: target === 'slow' ? 'adaptive' : 'fixed', k: 1, forward: 0, medial: 0, roll: 0 };
  }
  function adjust(state, key, value) {
    if (key === 'target' && (value === 'fast' || value === 'slow')) {
      if (value === state.target) return state;
      const rule = ['adaptive', 'fixed'].includes(state.rule) ? defaults(value).rule : state.rule;
      return { ...state, target: value, rule };
    }
    if (key === 'rule' && methods(state.target).includes(value)) return { ...state, rule: value };
    if (key === 'k' && counts.includes(value)) return { ...state, k: value };
    if (Object.hasOwn(controls, key) && Number.isFinite(value)) {
      const limit = controls[key];
      const number = Math.min(limit, Math.max(-limit, Math.round(value * 10) / 10));
      return { ...state, [key]: number };
    }
    return state;
  }
  function sanitize(next) {
    let cfg = defaults(next?.target === 'slow' ? 'slow' : 'fast');
    for (const key of ['rule', 'k', ...Object.keys(controls)]) cfg = adjust(cfg, key, next?.[key]);
    return cfg;
  }
  function construct(side, settings, recorded = null) {
    if (side !== 'R' && side !== 'L') return null;
    const c = sanitize(settings);
    const m = S.SolePredictData[side][c.target];
    const template = S.SoleData[side + 'C4'];
    const slow = c.target === 'slow';
    const coefficient = { mean: 0, copy: 1, half: 0.5, full: 1, fixed: m.fixed, adaptive: m.adaptive?.[c.k] }[
      c.rule
    ];
    const source = [],
      predicted = [];
    for (let i = 0; i <= 80; i++) {
      const base = recorded?.[i] ?? [template.forward[0][i], template.medial[0][i]];
      // Zero-mean forward tilt shifts early and late stance oppositely.
      const x = recorded
        ? base
        : [base[0] + c.forward - c.roll * Math.cos((i * Math.PI) / 80), base[1] + c.medial];
      source.push(x);
      predicted.push(
        c.rule === 'copy' ? x : m.target[i].map((y, j) => y + coefficient * (x[j] - m.comfortable[i][j])),
      );
    }
    return {
      side,
      settings: c,
      source,
      predicted,
      mean: m.target,
      coefficient,
      people: m.n,
      external: m.external,
      errors: slow ? m.errors[c.k] : m.errors,
      recorded: !!recorded,
    };
  }
  function value(curve, percent) {
    if (!Number.isFinite(percent) || percent < 10 || percent > 90) return null;
    const x = percent - 10,
      j = Math.min(79, Math.floor(x));
    return curve[j].map((v, q) => v + (curve[j + 1][q] - v) * (x - j));
  }
  function at(model, percent) {
    if (!model) return null;
    const source = value(model.source, percent);
    if (!source) return null;
    const predicted = value(model.predicted, percent);
    const mean = value(model.mean, percent);
    return { source, predicted, mean, delta: predicted.map((v, i) => v - source[i]) };
  }

  // A local, numeric-only interchange. Inputs must already use the plate-frame
  // registration in SOLE_PATH.md. Keep only the mean for the chosen foot.
  const header = 'pass,stance_pct,forward_pct,medial_pct';
  const maxBytes = 65000;
  function parse(text) {
    if (typeof text !== 'string' || text.length > maxBytes) return null;
    const rows = text.trim().split(/\r?\n/);
    if (rows.shift() !== header || !counts.includes(rows.length / 81)) return null;
    const k = rows.length / 81;
    const mean = Array.from({ length: 81 }, () => [0, 0]);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].split(',');
      const j = i % 81;
      if (r.length !== 4 || r[0] !== String(Math.floor(i / 81) + 1) || r[1] !== String(j + 10)) return null;
      for (let a = 0; a < 2; a++) {
        const field = r[a + 2];
        if (!/^-?\d{1,3}(?:\.\d{1,9})?$/.test(field)) return null;
        const v = Number(field);
        if (a ? Math.abs(v) > 35 : v < -15 || v > 145) return null;
        mean[j][a] += v / k;
      }
    }
    return { k, mean };
  }
  function template(side) {
    const g = construct(side, defaults('fast'));
    if (!g) return '';
    return [header, ...g.source.map((v, i) => [1, i + 10, ...v].join(','))].join('\n') + '\n';
  }
  function report(model) {
    const c = model.settings;
    return (
      [
        'side,target,rule,weight,comfortable_passes,input,stance_pct,input_forward_pct,input_medial_pct,output_forward_pct,output_medial_pct,mean_forward_pct,mean_medial_pct',
        ...model.source.map((v, i) =>
          [
            model.side,
            c.target,
            c.rule,
            model.coefficient.toFixed(6),
            c.target === 'slow' || model.recorded ? c.k : '',
            model.recorded ? 'local_mean' : 'synthetic',
            i + 10,
            ...[...v, ...model.predicted[i], ...model.mean[i]].map((x) => x.toFixed(6)),
          ].join(','),
        ),
      ].join('\n') + '\n'
    );
  }
  S.SolePredict = Object.freeze({
    controls,
    counts,
    methods,
    defaults,
    adjust,
    sanitize,
    construct,
    value,
    at,
    template,
    report,
    parse,
    maxBytes,
  });
})(globalThis.HWMStudio);
