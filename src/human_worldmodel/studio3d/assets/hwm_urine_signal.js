/* HuMet assay ratios and a separate concentration identity.
 * No conversion between a normalized assay and the concentration of a void.
 * See tools/evidence/URINE_SIGNAL.md.
 */
(function (S) {
  'use strict';
  const D = S.UrineSignalData,
    { fit, observed } = D;
  const valid = (j) => Number.isInteger(j) && j >= 0 && j < 3;
  const enabled = Object.freeze({
    mean: [],
    start: ['g0'],
    glucose: ['g0', 'g1'],
    blood: ['g0', 'g1', 'i0', 'i1'],
    hour2: ['g0', 'g1', 'i0', 'i1', 'g2', 'i2'],
    spot: ['u0'],
    both: ['u0', 'g0', 'g1'],
    panel: ['u0', 'g0', 'g1', 'i0', 'i1'],
  });
  const order = ['g0', 'g1', 'g2', 'i0', 'i1', 'i2', 'u0'];
  function quartiles(j, key) {
    if (!valid(j) || !order.includes(key)) throw RangeError('HuMet window');
    if (key === 'u0') return observed.beforeQuartiles.map((a) => 2 ** a[j]);
    const h = Number(key[1]),
      col = key[0] === 'g' ? 0 : 1;
    return fit.plasmaQuartiles.map((a) => a[j][h][col]);
  }
  function fixture(j) {
    return Object.fromEntries(order.map((key) => [key, quartiles(j, key)[1]]));
  }
  function predict(j, key, input) {
    if (!valid(j) || !Object.hasOwn(enabled, key) || !input) throw RangeError('HuMet drink or model');
    // Read only declared inputs, no future values and no simulated signals.
    const x = {};
    for (const field of enabled[key]) {
      const v = input[field],
        [a, , b] = quartiles(j, field);
      if (!Number.isFinite(v) || v < a - 1e-9 || v > b + 1e-9)
        throw RangeError('Outside central half of source measurements');
      x[field] = v;
    }
    const features = {
      u: () => Math.log2(x.u0),
      g: () => x.g0,
      dg: () => x.g1 - x.g0,
      dg2: () => x.g2 - x.g0,
      i: () => Math.log2(1 + x.i0),
      di: () => Math.log2(1 + x.i1) - Math.log2(1 + x.i0),
      di2: () => Math.log2(1 + x.i2) - Math.log2(1 + x.i0),
    };
    const m = fit.models[key];
    const base = observed.mean[j];
    const terms =
      m?.inputs.map((k, i) => ({
        name: k,
        value: (m.slope[i] * (features[k]() - m.center[j][i])) / m.scale[i],
      })) || [];
    const change = terms.reduce((sum, t) => sum + t.value, m ? m.mean[j] : base);
    const folds = observed.quartiles.map((row) => 2 ** row[j]);
    return {
      j,
      key,
      x,
      terms,
      hour: m?.hour ?? 0,
      change,
      ratio: 2 ** change,
      folds,
      reference: 2 ** base,
      final: 'u0' in x ? x.u0 * 2 ** change : null,
    };
  }
  function csv(d) {
    const { j, key, x, hour, folds, ratio, change, reference, final } = d;
    const table = [
      [
        'protocol',
        'model',
        'available_hour',
        'start_g_mg_dL',
        'h1_g_mg_dL',
        'h2_g_mg_dL',
        'start_i_uU_mL',
        'h1_i_uU_mL',
        'h2_i_uU_mL',
        'initial_spot_over_fasting',
        'log2_fold_pred4',
        'fold_pred4',
        'fold_from_mean_log',
        'fold_q25',
        'fold_q50',
        'fold_q75',
        'relative_end_over_fasting',
        'held_out_mae_log2',
        'unit',
      ],
      [
        fit.protocols[j],
        key,
        hour,
        ...order.map((k) => x[k]),
        change,
        ratio,
        reference,
        ...folds,
        final,
        D.scores[key].mae,
        'relative_glucose_signal',
      ],
    ];
    return table.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  // Quantitative assays only. To split concentration error, change mass
  // then volume and vice versa. Average contributions across the two orders.
  function difference({ mg, ml }, sampleMl, sampleMgDl) {
    if (
      ![mg, ml, sampleMl, sampleMgDl].every(Number.isFinite) ||
      mg < 0 ||
      ml <= 0 ||
      sampleMl <= 0 ||
      sampleMgDl < 0
    )
      throw RangeError('Positive sample volume and nonnegative glucose required');
    const seen = (sampleMl * sampleMgDl) / 100;
    const delta = (100 * mg) / ml - sampleMgDl;
    const fromMass = 50 * (mg - seen) * (1 / ml + 1 / sampleMl);
    const fromVolume = 50 * (mg + seen) * (1 / ml - 1 / sampleMl);
    if (![seen, delta, fromMass, fromVolume].every(Number.isFinite))
      throw RangeError('Unrepresentable sample');
    return { ml: sampleMl, mg: seen, mgDl: sampleMgDl, pct: sampleMgDl / 1000, delta, fromMass, fromVolume };
  }
  function request(text) {
    const s = String(text)
      .normalize('NFKC')
      .trim()
      .replace(/[.?!。]/g, '')
      .toLowerCase();
    const m = s.match(
      /^(?:(포도당|초콜릿|초코|지방)\s*(?:음료|식사)?\s*)?(?:요당|소변\s*포도당)\s*(?:신호|실측|실험|자료)(?:\s*(?:보여\s*줘|보기|비교))?$/,
    );
    if (m) {
      return { drink: ['초콜릿', '초코'].includes(m[1]) ? 1 : m[1] === '지방' ? 2 : 0 };
    }
    const en = s.match(
      /^(?:(glucose|chocolate|fat)\s+(?:drink\s+)?)?urine (?:glucose )?(?:signal|study|data)$/,
    );
    if (en) return { drink: en[1] === 'chocolate' ? 1 : en[1] === 'fat' ? 2 : 0 };
    if (/^(?:배뇨\s*기록\s*비교|요당\s*농도\s*비교|compare (?:a )?urine sample)$/.test(s)) return { tab: 2 };
    return null;
  }
  S.UrineSignal = Object.freeze({ enabled, quartiles, fixture, predict, csv, difference, request });
})(globalThis.HWMStudio);
