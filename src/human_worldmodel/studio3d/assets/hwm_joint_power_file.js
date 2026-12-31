/* One de-identified stride in memory. This module has no network,
 * persistence, filenames, free text fields or access to the day log. */
(function (S) {
  'use strict';
  const P = S.JointPower,
    D = S.JointPowerData;
  const header = 'phase_pct,hip_w_kg,knee_w_kg,ankle_w_kg',
    limit = 65536;
  const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  function fail(code) {
    throw new RangeError(code);
  }
  function parse(text, speed) {
    if (typeof text !== 'string' || text.length > limit) fail('size');
    const lines = text
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .split('\n');
    if (lines.at(-1) === '') lines.pop();
    if (lines.shift() !== header) fail('header');
    const n = lines.length;
    if (n !== 100 && n !== 150) fail('rows');
    const result = [[], [], []];
    lines.forEach((line, i) => {
      const fields = line.split(',');
      if (
        fields.length !== 4 ||
        !fields.every((x) => x.length <= 28 && number.test(x) && Number.isFinite(Number(x)))
      )
        fail('number');
      const [pct, ...parts] = fields.map(Number);
      if (Math.abs(pct - (100 * i) / (n - 1)) > 0.01) fail('phase');
      parts.forEach((x, j) => result[j].push(x));
    });
    if (n === 100 && speed !== 1) fail('speed');
    return P.trial(result, speed);
  }
  function csv(columns, n, series = null) {
    const body = Array.from({ length: n }, (_, i) => {
      const values = series ? series.map((v) => v[i].toFixed(6)) : ['', '', ''];
      return [((100 * i) / (n - 1)).toFixed(6), ...values].join(',');
    });
    return [columns, ...body, ''].join('\r\n');
  }
  const template = (over = false) => csv(header, over ? 100 : 150);
  const example = () => csv(header, 100, D.overground.power[0]);
  function result(run) {
    const n = run.power[0].length;
    const names = ['power', 'reference'].concat(run.actual ? ['lab_mean'] : []);
    const columns = [
      'phase_pct',
      ...names.flatMap((k) => D.joints.map((j) => k + '_' + j.toLowerCase() + '_w_kg')),
    ];
    return csv(columns.join(','), n, [...run.power, ...run.base, ...(run.actual || [])]);
  }
  function model() {
    // Always the public grid including the published example. Never include
    // a personal calibration in a model download.
    return (
      JSON.stringify({
        ...D,
        instructions: {
          units: 'Signed joint power in W/kg. Positive generation. Negative absorption.',
          grid: 'Speed then grade then joint then phase. Complete strides, 150 samples from heel strike to heel strike. Each curve averages ten participant medians.',
          coefficients:
            'b is indexed by downhill / uphill then Hip, Knee, Ankle. Use at matched source speed.',
          treadmill:
            'At ±5° take half the sum of level and ±10° power. Add (1+b)/2 times the difference of the personal and pooled level waveforms.',
          ramp: 'At ±10° resample the 1.0 m/s level and steep profiles linearly to 100 points including endpoints. Add b times the level deviation to the steep profile. Our display starts at heel strike.',
          ascent:
            'Only to compare with the independent lab native ascent target, roll the entire 100-point prediction forward by 36 samples.',
          inputs:
            'Power columns follow ' +
            header +
            '. Reference interval is a complete stride at level. No missing data or phase rescaling.',
          uncertainty:
            'p10 and p90 show marginal participant quantiles at the grid points. They describe the development sample. They do not estimate individual prediction intervals.',
        },
      }) + '\n'
    );
  }
  S.JointPowerFile = Object.freeze({ parse, template, example, result, model, header, limit });
})(globalThis.HWMStudio);
