/* Fifteen-minute ATUS forecast. Read only the history ending at the
 * requested minute. A score for the game's next action is separate. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    data = S.TimeUseData;
  const names = Object.freeze(data.names.slice());
  const slots = 95,
    n = names.length;
  function read(table, index) {
    const v = table.slice(index * n, (index + 1) * n).map((x) => Math.exp(-x * 0.0001));
    const s = v.reduce((a, b) => a + b, 0);
    return v.map((x) => x / s);
  }
  // The survey day runs from 04:00 to 04:00. The last quarter hour
  // has no target in the same diary. Do not splice in someone else's day.
  function alternatives(reference, c, age, prior, terms) {
    const base = c * 5 + age;
    const row = reference.map((p, j) => {
      if (j === c) return 0;
      const v =
        terms.age[base * n + j] +
        (terms.prior ? terms.prior[(c * n + prior) * n + j] : 0) +
        (terms.back && j === prior ? terms.back[base] : 0);
      return p * Math.exp(v * 0.0001);
    });
    const mass = row.reduce((a, b) => a + b, 0);
    return row.map((x) => x / mass);
  }
  function predict(wall, weekend, current, elapsed = null, previous = null) {
    if (!Number.isInteger(wall) || wall < 0 || wall >= 1440 || typeof weekend !== 'boolean')
      throw new RangeError('clock');
    const slot = Math.floor(((wall + 1200) % 1440) / 15);
    if (slot >= slots) return null;
    const i = slot + (weekend ? slots : 0),
      c = names.indexOf(current);
    const clock = read(data.clock, i);
    if (c < 0) return { reference: clock, baseline: clock, probabilities: clock, previous: null };
    if (elapsed !== null && (!Number.isInteger(elapsed) || elapsed < 0)) throw new RangeError('elapsed');
    const age = elapsed === null ? 5 : [15, 30, 60, 120].filter((k) => k <= elapsed).length;
    const cell = c * slots * 2 + i;
    const reference = read(data.joint, cell);
    const move = 1 / (1 + Math.exp(-0.0001 * (data.change[cell] + data.age[6 * c + age])));
    const other = reference.reduce((a, p, j) => a + (j === c ? 0 : p), 0);
    const baseline = reference.map((p, j) => (j === c ? 1 - move : (p * move) / other));
    const prior = names.indexOf(previous);
    if (prior < 0 || c === prior || elapsed === null)
      return { reference, baseline, probabilities: baseline, previous: null, switchProbability: move };
    // Keep the switch probability fixed. Compare the two independently
    // fitted destination models on exactly the same six alternatives.
    const conditional = alternatives(reference, c, age, prior, data.history);
    const control = alternatives(reference, c, age, prior, data.elapsed);
    const probabilities = conditional.map((p, j) => (j === c ? 1 - move : p * move));
    return { reference, baseline, probabilities, previous, switchProbability: move, conditional, control };
  }
  function category(id, kind) {
    if (kind === 'asleep') return 'sleep';
    if (['meal', 'water', 'coffee'].includes(kind)) return 'eat';
    if (kind === 'dishes') return 'household';
    if (id === 'desk') return 'work';
    if (id === 'sofa') return 'leisure';
    if (id === 'bike') return 'exercise';
    return 'other';
  }
  function forecast(day, mode, at = day.at, history = false) {
    if (!Number.isInteger(at) || at < 0 || at > day.at) throw new RangeError('time');
    if (!['weekday', 'weekend'].includes(mode)) throw new RangeError('dayType');
    const wall = (day.start + at) % 1440;
    let current = null,
      previous = null,
      begin = at;
    // Count completed time on the left of the chosen instant. Ignore
    // any future log entries and merge visits of the same broad type.
    for (let i = day.log.length - 1; i >= 0; i--) {
      const row = day.log[i];
      if (row.at >= at) continue;
      const key = category(row.id, row.action?.kind);
      if (current !== null && current !== key) {
        if (history) previous = key;
        break;
      }
      current = key;
      begin = row.at;
    }
    const elapsed = current === null || at - begin >= (wall + 1200) % 1440 ? null : at - begin;
    const values = predict(wall, mode === 'weekend', current, elapsed, previous);
    return values && { mode, current, elapsed, wall, ...values };
  }
  S.HomeRhythm = Object.freeze({ names, predict, category, forecast });
})(globalThis);
