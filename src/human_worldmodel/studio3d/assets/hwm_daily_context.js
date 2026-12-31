/* Ordered activity forecasts. One state per recording. The gate sees only
 * completed sensor estimates. Replays carry means of individual forecasts. */
(function (S) {
  'use strict';
  const { check, exact, deep, avg, linear } = S.EffortMath;
  const { clips, model, stats } = deep(S.DailyContextData);
  const learned = ['current', 'context', 'online'];
  const methods = ['uniform', 'fixed', ...learned];
  const experts = ['pair', 'transition', 'future'];
  const sum = (row) => row.reduce((x, y) => x + y, 0);
  const tv = (a, b) => sum(a.map((v, i) => Math.abs(v - b[i]))) * 0.5;
  const clip = (x, m) => Math.max(-m, Math.min(m, x));
  const highest = (a) => a.indexOf(Math.max(...a));
  function normalized(row, n) {
    check(
      exact(row, n) &&
        row.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) &&
        Math.abs(sum(row) - 1) < 5e-6,
      'daily-simplex',
    );
    return row;
  }
  function estimate(frame, w) {
    normalized(w, 3);
    const parts = experts.map((key) => normalized(frame[key], 9));
    const p = linear(w, parts, Array(9).fill(0));
    return { w: w.slice(), p: normalized(p, 9) };
  }
  function fixed(frame, name) {
    return estimate(frame, name === 'uniform' ? [1 / 3, 1 / 3, 1 / 3] : model.fixed);
  }
  function features(p, v, past) {
    const [a, b, g] = p;
    const prev = past.at(-1);
    let stable = 0;
    for (let j = past.length - 1; j >= 0 && highest(past[j].p[0]) === highest(a); j--) stable++;
    const row = [
      ...a,
      ...p.map((q) => Math.max(...q)),
      tv(a, b),
      tv(a, g),
      tv(b, g),
      ...v,
      past.length / 9,
      stable / 9,
      prev ? tv(a, prev.p[0]) : 0,
    ];
    for (const duration of [3, 9]) {
      const subset = past.length ? past.slice(-duration) : [{ p, v }];
      const history = subset.map((z) => z.p[0]);
      const center = avg(history);
      const energy = avg(subset.map((z) => z.v));
      row.push(
        ...center,
        tv(a, center),
        sum(history.map((q) => tv(q, center))) / history.length,
        ...v.map((x, i) => x - energy[i]),
      );
    }
    return row;
  }
  function scores(row, k) {
    const spec = model[k];
    const values = spec.center.map((mu, i) => clip((row[i] - mu) / spec.scale[i], 5));
    return linear(values, spec.weight, spec.bias);
  }
  function softmax(z) {
    const max = Math.max(...z);
    const e = z.map((x) => Math.exp(x - max)),
      s = sum(e);
    return e.map((x) => x / s);
  }
  function stream() {
    const past = [];
    let feedback = [0, 0, 0],
      last = null;
    return (frame) => {
      const { end, signal } = frame;
      check(
        Number.isInteger(end) &&
          end >= 3 &&
          end % 3 === 0 &&
          exact(signal, 2) &&
          signal.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && q[0] >= 0),
        'daily-history',
      );
      const p = experts.map((k) => normalized(frame[k], 9).slice());
      const v = signal.map((a) => Math.log1p(10 * a[0]));
      if (last !== end - 3) {
        past.length = 0;
        feedback = [0, 0, 0];
      }
      last = end;
      const row = features(p, v, past);
      if (past.length >= 5) {
        // The target is a noisy present-time recognition, never a reference label.
        const err = past.at(-5).p.map((r) => sum(r.map((x, i) => (x - p[0][i]) ** 2)));
        feedback = feedback.map((u, j) => clip(0.97 * u - 0.2 * (err[j] - sum(err) / 3), 1.5));
      }
      const z = scores(row, 'context');
      const result = {
        current: estimate(frame, softmax(scores(row, 'current'))),
        context: estimate(frame, softmax(z)),
        online: estimate(frame, softmax(z.map((x, i) => x + feedback[i]))),
      };
      past.push({ p, v });
      if (past.length > 9) past.shift();
      return result;
    };
  }
  function replay(key, index) {
    check(
      Object.hasOwn(clips, key) && Number.isInteger(index) && Object.hasOwn(clips[key], index),
      'daily-context',
    );
    return clips[key][index];
  }
  function read(frame, name, custom) {
    if (name === 'manual') return estimate(frame, custom);
    check(methods.includes(name), 'daily-method');
    return learned.includes(name) ? frame.blends[name] : fixed(frame, name);
  }
  S.DailyContext = deep({
    methods,
    experts,
    stats,
    stream,
    read,
    replay,
    save: () => JSON.stringify(model, null, 2) + '\n',
  });
})(globalThis.HWMStudio);
