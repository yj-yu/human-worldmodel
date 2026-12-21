/* One reference visit supplies the weights for two different histories.
 * No target observations enter the prediction. Group means, if present,
 * are added afterwards as a separate, labelled comparison. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    F = S.GlucoseTransfer,
    T = S.Transit;
  const keys = ['glucose', 'rate', 'appeared', 'inTransit', 'unassigned'];
  const units = ['glucose_change_mg_dL', 'rate_g_min', 'appeared_g', 'in_transit_g', 'unassigned_g'];
  function defaults(visit) {
    // Test the two unseen histories. These values only set the controls.
    const a = visit === 'BR' ? [0, 160] : [65, 0];
    const b = visit === 'BE' ? [0, 160] : [65, 160];
    return [a, b].map(([meal, bike]) => [meal, bike, 60, 180]);
  }
  function measurements(a, b) {
    const group = (h) => (h.visit ? S.FluxData.arms[h.visit] : null);
    const x = group(a),
      y = group(b);
    return !x || !y
      ? null
      : S.FluxData.times.map((minute, i) => {
          const means = [x, y].map((visit) => ({ glucose: visit.glucose.mean[i], rate: visit.rate.mean[i] }));
          return { minute, means };
        });
  }
  function create({ input, method, noise, past }) {
    const readings = S.UpdateReplay.prepare(input, method, noise, past).sorted;
    const points = S.UpdateData.points[method];
    const cache = new Map();
    function bank(h) {
      if (h.reason) throw new RangeError('history is outside this test');
      const d = T.history(h.carbs, h.watts),
        key = d.join(',');
      if (!cache.has(key)) {
        if (cache.size >= 5) cache.delete(cache.keys().next().value);
        cache.set(key, F.crossed(points, d));
      }
      return cache.get(key);
    }
    const reference = bank(input);
    function solve(a, b, mode = 'both', mix = 0) {
      const distribution = F.infer(reference, readings, mode, mix, noise);
      const prior = F.infer(reference, [], 'none', mix, noise);
      function forecast(h) {
        const paths = bank(h);
        return { input: h, current: F.project(paths, distribution), prior: F.project(paths, prior) };
      }
      const targets = [forecast(a), forecast(b)];
      const observed = measurements(a, b);
      return { input, method, noise, readings, distribution, targets, observed };
    }
    return { solve };
  }
  function records(r) {
    const { input, method, noise, readings, distribution: d, targets, observed } = r;
    const columns = [
      'kind',
      'minute',
      'reference_carb_g',
      'reference_cycling_W',
      'a_carb_g',
      'a_cycling_W',
      'b_carb_g',
      'b_cycling_W',
      'reference_change_mg_dL',
      'fit',
      'discrepancy_mg_dL',
      'update',
      'paired_share',
      'cumulative_intake_g',
    ];
    for (const when of ['prior', 'current'])
      for (const name of ['a', 'b', 'b_minus_a']) for (const u of units) columns.push(when + '_' + name + '_' + u);
    columns.push(
      'comparison_source',
      'mean_a_glucose_change_mg_dL',
      'mean_a_rate_g_min',
      'mean_b_glucose_change_mg_dL',
      'mean_b_rate_g_min',
    );
    const lines = [columns.join(',')];
    function write(row) {
      if (row.length > columns.length) throw new RangeError('export row');
      row.length = columns.length;
      lines.push(row.map((v) => (typeof v === 'number' ? Number(v.toFixed(10)) : v)).join(','));
    }
    for (let i = 0; i < 180; i++)
      write([
        'history',
        i - 180,
        ...[input, ...targets.map((p) => p.input)].flatMap((h) => [h.carbs[i], h.watts[i]]),
      ]);
    for (const [m, y] of readings) write(['reference', m, '', '', '', '', '', '', y]);
    const annotations = new Map(observed?.map((x) => [x.minute, x.means]));
    for (let m = 0; m <= 120; m++) {
      const row = [
        'target',
        m,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        method,
        noise,
        d.mode,
        d.mix,
        targets[0].current.consumed[m],
      ];
      for (const name of ['prior', 'current']) {
        const [a, b] = targets.map((t) => keys.map((key) => t[name][key][m]));
        row.push(...a, ...b, ...b.map((v, i) => v - a[i]));
      }
      if (annotations.has(m))
        row.push('Bath_608_CC_BY_4.0', ...annotations.get(m).flatMap((x) => [x.glucose, x.rate]));
      write(row);
    }
    return {
      name: 'glucose-action-transfer.csv',
      blob: new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }),
    };
  }
  S.TransferPair = Object.freeze({ defaults, create, records });
})(globalThis);
