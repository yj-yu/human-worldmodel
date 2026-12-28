/* A temporary, level-treadmill session. Recorded group summaries never
 * enter a person's physiology, their clock, or the two posed bodies. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const labels = ['hr', 'cadence', 'oxygen'];
  const span = [165, 285];
  const kmh = (mph) => mph * 1.609344;
  function speeds(pair) {
    if (!['primary', 'secondary'].includes(pair)) throw new RangeError('pace pair');
    return S.PacePairData[pair].mph.map(kmh);
  }
  function record(pair, band, signal) {
    speeds(pair);
    if (!['middle', 'older'].includes(band) || !labels.includes(signal)) throw new RangeError('pace group');
    return S.PacePairData[pair][band][signal];
  }
  function trial(person, pair) {
    const [a, b] = speeds(pair);
    const effort = D.makeEvent('walk', 0, { duration: 5, amount: a, levelCost: false });
    return {
      run: D.plan(person, [effort], 8, 0),
      option: { kind: 'walk', amount: b },
    };
  }
  // Use the same trapezoid rule and endpoint weights as pace_pair.cjs.
  // Cadence is constant for these isolated, level walks.
  function means(model) {
    const [start, end] = span;
    const out = Object.fromEntries(labels.map((k) => [k, { a: 0, b: 0 }]));
    for (let t = start; t <= end; t++) {
      const s = model.read(t);
      const weight = (t === start || t === end ? 0.5 : 1) / (end - start);
      for (const k of labels) {
        out[k].a += s.left[k] * weight;
        out[k].b += s.right[k] * weight;
      }
    }
    for (const k of labels) out[k].change = out[k].b - out[k].a;
    return out;
  }
  S.PacePair = Object.freeze({
    speeds,
    trial,
    record,
    means,
    labels: Object.freeze(labels),
    span: Object.freeze(span),
  });
})(globalThis.HWMStudio);
