/* Exact risk for one held-out person and k distinct completed reference
 * panels. Aggregate error terms evaluate a rule. They cannot predict a person. */
(function (S) {
  'use strict';
  const D = S.TransferData,
    { methods } = S.BloodResponse;
  const keys = Object.keys(D.routes);
  const markers = ['joint', 'glucose', 'insulin'];
  function score(route, method, k, a, marker) {
    if (
      !Number.isInteger(k) ||
      k < 1 ||
      k >= route.n ||
      ![0, 0.5, 1].includes(a) ||
      !methods.includes(method) ||
      !markers[marker]
    )
      throw new RangeError('transfer');
    const { bias, variance } = route.errors[method];
    const take = (values) => (marker === 0 ? (values[0] + values[1]) / 2 : values[marker - 1]);
    const meanSquare = take(bias.map((b) => b * b));
    const s2 = take(variance);
    // The reference and the test participant are sampled without replacement.
    const systematic = (1 - a) ** 2 * meanSquare;
    const residual = (1 - 1 / route.n) * s2;
    const cost = ((a * a) / k + (2 * a - a * a) / route.n) * s2;
    return { systematic, residual, cost, total: systematic + residual + cost };
  }
  function csv(key, selected, a) {
    if (!keys.includes(key)) throw new RangeError('cohort');
    const route = D.routes[key];
    const lines = [
      'route,train_n,test_n,load_g,input_min,target_min,reference_n,selected,correction_fraction,marker,rule,remaining_bias_squared,residual_spread,reference_cost,mean_squared_log_error,plan',
    ];
    for (let k = 1; k < route.n; k++) {
      for (const [i, m] of markers.entries())
        for (const name of methods)
          for (const fraction of [0, a]) {
            const v = score(route, name, k, fraction, i);
            lines.push(
              [
                key,
                route.train,
                route.n,
                75,
                30,
                120,
                k,
                Number(k === selected),
                fraction,
                m,
                name,
                v.systematic,
                v.residual,
                v.cost,
                v.total,
                D.plan,
              ].join(','),
            );
          }
    }
    return lines.join('\n') + '\n';
  }
  S.BloodTransfer = Object.freeze({ score, keys, markers, csv });
})(globalThis.HWMStudio);
