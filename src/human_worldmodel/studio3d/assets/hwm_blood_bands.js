/* Split conformal bands for three updates. A forecast is immutable once
 * issued from its prefix. Later readings can only score earlier guesses. */
(function (S) {
  'use strict';
  const C = S.BloodCurve,
    D = S.BloodBandsData;
  const scopes = Object.freeze(['point', 'visit', 'series']);
  function forecast(raw, baseline = 'mean', method = 'joint', answers = []) {
    if (!Array.isArray(raw) || ![4, 5, 6].includes(raw.length) || !C.methods.includes(method))
      throw new RangeError('history');
    if (
      !Array.isArray(answers) ||
      (answers.length && answers.length + raw.length !== D.times.length) ||
      answers.some(
        (row) =>
          !Array.isArray(row) ||
          row.length !== 3 ||
          ![0, 1, 2].every((j) => Number.isFinite(row[j]) && row[j] > 0),
      )
    )
      throw new RangeError('comparison');
    const latest = D.times[raw.length - 1],
      points = [];
    for (let end = 4; end <= raw.length; end++) {
      const run = C.applyModel(raw.slice(0, end), baseline, D.models);
      const { origin } = run,
        fit = D.models[baseline][origin];
      for (const [i, row] of run.predictions[method].entries()) {
        const index = end + i;
        const at = D.times[index];
        const source = index < raw.length ? 'input' : answers.length ? 'comparison_only' : 'unseen';
        for (const [j, value] of row.entries()) {
          const observation = (index < raw.length ? raw[index] : answers[index - raw.length])?.[j] ?? null;
          const limits = {};
          for (const scope of scopes) {
            const h = fit.radius[method][scope][i][j];
            const lo = value * Math.exp(-h),
              hi = value * Math.exp(h);
            if (!Number.isFinite(hi) || !(lo > 0)) throw new RangeError('band');
            limits[scope] = {
              lo,
              hi,
              hit: observation == null ? null : lo <= observation && observation <= hi,
            };
          }
          points.push({ origin, at, j, value, source, observation, limits, index: points.length });
        }
      }
    }
    return { baseline, method, latest, points, stats: D.results[baseline][method] };
  }
  function csv(raw, baseline, method, scope, answers = []) {
    if (!scopes.includes(scope)) throw new RangeError('scope');
    const { latest, points, stats } = forecast(raw, baseline, method, answers);
    const rows = [
      [
        'source_doi',
        'role',
        'baseline',
        'observed_through_min',
        'method',
        'issued_min',
        'time_min',
        'marker',
        'unit',
        'value',
        'scope',
        'selected',
        'lower',
        'upper',
        'train_n',
        'calibration_n',
        'rank',
        'replay_people',
        'replay_calibration_n',
        'permutations',
        'replay_slot_coverage',
        'replay_issue_coverage',
        'replay_all_18_coverage',
        'replay_log_width',
        'replay_geomean_upper_over_lower',
      ],
    ];
    function append(role, issued, at, j, value, rule = '', interval = null, index = null) {
      const r = stats[rule];
      rows.push([
        '10.6084/m9.figshare.24978102.v1',
        role,
        baseline,
        latest,
        method,
        issued,
        at,
        D.markers[j],
        D.units[j],
        value,
        rule,
        rule ? Number(scope === rule) : '',
        interval?.lo,
        interval?.hi,
        D.train,
        D.cal,
        D.rank,
        D.n,
        D.evaluationCal,
        D.permutations,
        r?.slot_coverage[index],
        r?.visit_coverage[issued / 30 - 1],
        r?.series_coverage,
        r?.log_width,
        r?.upper_over_lower,
      ]);
    }
    for (let i = baseline === 'mean' ? 0 : 2; i < raw.length; i++)
      raw[i].forEach((x, j) => append('input', '', D.times[i], j, x));
    for (const p of points)
      for (const rule of scopes)
        append('forecast', p.origin, p.at, p.j, p.value, rule, p.limits[rule], p.index);
    answers.forEach((row, i) =>
      row.forEach((x, j) => append('comparison_only', '', D.times[i + raw.length], j, x)),
    );
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  S.BloodBands = Object.freeze({ scopes, forecast, csv });
})(globalThis.HWMStudio);
