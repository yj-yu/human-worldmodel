/* Conditional empagliflozin forecasts from paired published group means.
 * A replay never consumes its evaluation observations, even on a clock seek.
 * Includes numerical data adapted under CC BY-SA 4.0. See EXPOSURE_PAIRED.md. */
(function (S) {
  'use strict';
  const D = S.ExposurePairedData,
    R = S.ExposureRoutes;
  const modes = ['narrow_six', 'wide_six', 'wide_noon', 'wide_last', 'wide_both'];
  const keyOf = (h) => Math.round(h * 100000);
  function create(key, mode = 'wide_both') {
    if (!Object.hasOwn(D.pairs, key) || !modes.includes(mode)) throw RangeError('Study contrast');
    const d = D.pairs[key],
      through = d.alone.through;
    const alone = R.paired(key, 'alone', mode);
    const together = R.paired(key, 'together', mode);
    const last = through === 47 ? 23 : 24;
    const panel = [1, 2, 6];
    if (['wide_noon', 'wide_both'].includes(mode)) panel.push(12);
    if (['wide_last', 'wide_both'].includes(mode)) panel.push(last);
    const cutoff = panel.at(-1);
    const a = new Map(d.alone.plasma);
    const common = d.together.plasma.filter(([h, y]) => y > 0 && a.get(h) > 0);
    if (
      !panel.every((x) => common.some(([h]) => x === h)) ||
      d.together.through !== through ||
      d.alone.mg !== d.together.mg
    )
      throw RangeError('Inconsistent study clocks');
    const minHour = common[0][0];
    function at(h) {
      const plain = alone.at(h),
        withDrug = together.at(h);
      const x = plain.sample.plasma,
        y = withDrug.sample.plasma;
      return { h, alone: plain, together: withDrug, x, y, ratio: h >= minHour && x > 0 ? y / x : null };
    }
    const points = common.map(([h, y]) => {
      const x = a.get(h);
      const fit = at(h);
      const ratio = y / x;
      return {
        h,
        x,
        y,
        ratio,
        fit,
        residual: fit.ratio - ratio,
        role: panel.includes(h) ? 'input' : h <= cutoff ? 'prior' : 'future',
      };
    });
    const sampled = new Map(points.map((p) => [keyOf(p.h), p]));
    const draw = (h) => sampled.get(keyOf(h));
    const held = draw(cutoff).ratio;
    const late = points.filter((p) => p.h > 24);
    if (late.length !== 2 || late.some((p) => p.role !== 'future')) throw RangeError('Study endpoints');
    const error = (fn) =>
      Math.exp(late.reduce((u, j) => u + Math.abs(Math.log(fn(j) / j.ratio)), 0) / late.length);
    const worst = late.reduce((a, b) => (Math.abs(b.residual) > Math.abs(a.residual) ? b : a));
    return {
      key,
      mode,
      through,
      alone,
      together,
      panel,
      cutoff,
      minHour,
      points,
      held,
      late,
      draw,
      at,
      worst,
      factor: error((p) => p.fit.ratio),
      persistence: error(() => held),
      area: d.area,
      trial: d.trial,
    };
  }
  function exportCsv(p) {
    const header = [
      'agent',
      'trial',
      'empagliflozin_mg',
      'meal',
      'assessment',
      'input_hours',
      'hour',
      'role',
      'late_score',
      'observed_alone_ng_ml',
      'estimated_alone_ng_ml',
      'observed_combined_ng_ml',
      'estimated_combined_ng_ml',
      'observed_ratio',
      'estimated_ratio',
      'ratio_error',
      'last_input_ratio',
      'illustrative_urinary_parent_alone_mg',
      'illustrative_urinary_parent_combined_mg',
      'source_doi',
      'data_license',
    ];
    const fixed = (x) => Math.round(x * 1e7) / 1e7;
    return (
      [
        header,
        ...p.points.map((q) => [
          p.key,
          p.trial,
          p.alone.group.mg,
          p.alone.group.meal,
          p.mode,
          p.panel.join('+'),
          q.h,
          q.role,
          Number(q.h > 24),
          ...[
            q.x,
            q.fit.x,
            q.y,
            q.fit.y,
            q.ratio,
            q.fit.ratio,
            q.residual,
            p.held,
            q.fit.alone.parent,
            q.fit.together.parent,
          ].map(fixed),
          '10.5281/zenodo.18480677',
          'CC BY-SA 4.0',
        ]),
      ]
        .map((row) => row.join(','))
        .join('\n') + '\n'
    );
  }
  S.ExposurePaired = Object.freeze({ create, exportCsv, modes: Object.freeze(modes) });
})(globalThis.HWMStudio);
