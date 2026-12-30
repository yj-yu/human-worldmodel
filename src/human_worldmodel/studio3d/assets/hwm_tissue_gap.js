/* Replay sparse paired meter checks. The only output is an aggregate
 * comparison. No dates, identifiers, traces or personal coefficients. */
(function (S) {
  'use strict';
  const header = 'end_min,cgm_mg_dl,meter_mg_dl',
    maximum = 512 * 1024,
    span = 31 * 1440;
  const check = (ok, code) => {
    if (!ok) throw new RangeError(code);
  };
  const clamp = (x, m) => Math.max(-m, Math.min(m, x));
  const methods = ['raw', 'simple', 'fixed', 'updated'];
  function parse(raw) {
    check(typeof raw === 'string' && raw.length <= maximum, 'size');
    const rows = raw
      .replace(/^\ufeff/, '')
      .trim()
      .split(/\r?\n/);
    check(rows.shift() === header, 'header');
    check(rows.length > 0 && rows.length <= span / 15, 'size');
    let last = -Infinity;
    const number = (s) => {
      if (!s) return null;
      check(/^\d+(?:\.\d+)?$/.test(s), 'value');
      const v = Number(s);
      check(v >= 20 && v <= 600, 'value');
      return v;
    };
    return rows.map((row) => {
      const cols = row.split(',').map((v) => v.trim());
      check(cols.length === 3, 'header');
      const t = Number(cols[0]);
      check(/^(?:0|-[1-9]\d*)$/.test(cols[0]) && t % 15 === 0 && t > -span && t <= 0 && t > last, 'order');
      last = t;
      return [t, number(cols[1]), number(cols[2])];
    });
  }
  function compare(text, delay = 30) {
    check([15, 30, 60].includes(delay), 'delay');
    const table = parse(text);
    let previous = null,
      last = -Infinity,
      observed = 0,
      known = 0;
    let rawSum = 0,
      modelSum = 0;
    const past = [];
    const total = Object.fromEntries(methods.map((k) => [k, 0]));
    const [a, b, c] = S.SensorGapData.fixed;
    for (const [time, sensor, meter] of table) {
      const prior = time === last + 15 ? previous : null;
      last = time;
      previous = sensor;
      if (sensor === null || meter === null) continue;
      observed++;
      if (prior === null) continue;
      while (known < past.length && past[known].at <= time) {
        const p = past[known++];
        rawSum += p.raw;
        modelSum += p.error;
      }
      const fixed = a + b * clamp((sensor - 140) / 80, 3) + c * clamp((sensor - prior) / 15, 4);
      const prediction = {
        raw: 0,
        simple: rawSum / (4 + known),
        fixed,
        updated: fixed + modelSum / (4 + known),
      };
      const difference = meter - sensor;
      for (const key of methods) total[key] += Math.abs(prediction[key] - difference);
      past.push({ at: time + delay, raw: clamp(difference, 60), error: clamp(difference - fixed, 60) });
    }
    const pairs = past.length;
    check(pairs >= 5, 'few');
    return { pairs, observed, delay, mae: Object.fromEntries(methods.map((k) => [k, total[k] / pairs])) };
  }
  function template() {
    return [header, ...Array.from({ length: 96 }, (_, i) => (i - 95) * 15 + ',,')].join('\r\n') + '\r\n';
  }
  S.TissueGap = Object.freeze({ compare, template, maximum, methods: Object.freeze(methods) });
})(globalThis.HWMStudio);
