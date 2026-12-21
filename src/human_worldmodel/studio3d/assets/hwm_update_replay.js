/* An independent drink test. A replay at minute m admits only
 * observations available by m. Only forward predictions leave the
 * viewer. See GLUCOSE_UPDATE.md for the evaluation task. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.UpdateData,
    T = S.Transit,
    U = S.GlucoseUpdate;
  const through = T.windowMinutes;
  function prepare(input, method, noise, readings) {
    if (
      input.reason ||
      !['joint', 'glucose'].includes(method) ||
      ![7.5, 15, 30].includes(noise) ||
      !Array.isArray(readings) ||
      readings.length > 6 ||
      ![input.carbs, input.watts].every((seq) => seq?.length === 180)
    )
      throw new RangeError('drink test');
    const sorted = readings
      .map((pair) => {
        if (
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          !Number.isInteger(pair[0]) ||
          pair[0] < 1 ||
          pair[0] >= through ||
          !Number.isFinite(pair[1]) ||
          pair[1] < -60 ||
          pair[1] > 200
        )
          throw new RangeError('reading');
        return pair.slice();
      })
      .sort((a, b) => a[0] - b[0]);
    if (sorted.some(([at], i) => i && sorted[i - 1][0] === at)) throw new RangeError('duplicate time');
    const models = U.bank(D.points[method], T.history(input.carbs, input.watts));
    return { input, method, noise, sorted, models };
  }
  function replay(state, minute) {
    if (!Number.isInteger(minute) || minute < 0 || minute > through) throw new RangeError('replay clock');
    const { input, method, noise, sorted, models } = state;
    const past = sorted.filter(([at]) => at <= minute);
    const issued = U.successive(models, past, noise);
    return { input, method, noise, past, models, issued };
  }
  function records({ input, method, noise, past, issued, models }) {
    const headers = [
      'kind',
      'origin_min',
      'minute',
      'prior_carb_g',
      'prior_cycling_W',
      'observation_change_mg_dL',
      'method',
      'discrepancy_mg_dL',
      'intake_to_date_g',
      'appeared_g',
      'in_transit_g',
      'unassigned_g',
      'rate_g_min',
      'glucose_change_mg_dL',
      ...models.map((_, i) => 'weight_' + (i + 1)),
    ];
    const lines = [headers.join(',')];
    const write = (row) => {
      row.length = headers.length;
      lines.push(row.map((v) => (typeof v === 'number' ? Number(v.toFixed(10)) : v)).join(','));
    };
    for (let m = -180; m < 0; m++) write(['history', '', m, input.carbs[m + 180], input.watts[m + 180]]);
    for (const [i, curve] of issued.entries()) {
      const { at } = curve;
      for (let m = at; m <= through; m++) {
        const start = m === at;
        // The estimate at issuance already uses the new reading. Keep it
        // distinct from a prediction made before the target minute.
        write([
          start ? 'estimate' : 'forecast',
          at,
          m,
          '',
          '',
          start && i ? past[i - 1][1] : '',
          method,
          noise,
          curve.consumed[m],
          curve.appeared[m],
          curve.inTransit[m],
          curve.unassigned[m],
          curve.rate[m],
          curve.glucose[m],
          ...curve.weights,
        ]);
      }
    }
    return {
      name: 'glucose-updates.csv',
      blob: new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }),
    };
  }
  S.UpdateReplay = Object.freeze({ prepare, replay, records });
})(globalThis);
