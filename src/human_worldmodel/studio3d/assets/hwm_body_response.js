/* Exact contributions of this day's events to the model's trajectories.
 * No observations are assigned to a condition. Every subset replays the
 * same profile, clock, onset times and doses through Dynamics.metabolism.
 * The clock is fixed even for events scheduled by a rule in the prompt.
 * See docs/86-body-response.md for the estimand and the limits.
 */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const maxInputs = 6;
  // Group related conditions only for larger days. This bounds the work
  // to 64 runs without estimating individual contributions from samples.
  function family(kind) {
    if (D.events[kind]?.exercise) return 'activity';
    if (kind === 'meal') return 'food';
    if (kind === 'water' || kind === 'coffee') return 'drink';
    if (kind === 'wind' || kind === 'heat') return 'weather';
    if (kind === 'stress' || kind === 'asleep' || kind === 'sleep') return 'recovery';
    if (kind === 'void') return 'urinary';
    throw new RangeError('condition');
  }
  function inputs(events) {
    const groups = [];
    for (const [i, event] of events.entries()) {
      const type = family(event.kind);
      let bucket = events.length > maxInputs && groups.find((g) => g.type === type);
      if (!bucket) {
        bucket = { type, kind: event.kind, members: [], at: event.at };
        groups.push(bucket);
      }
      bucket.members.push(i);
      if (bucket.kind !== event.kind) bucket.kind = null;
      bucket.at = Math.min(bucket.at, event.at);
    }
    return groups;
  }
  // The closing minute belongs to the just-completed interval. Volume and
  // mass in a sample are defined after release; concentration is read before
  // the void, including if the bladder becomes empty at the boundary.
  const fields = Object.freeze([
    'hr',
    'flow',
    'breaths',
    'ventilation',
    'oxygen',
    'glucose',
    'insulin',
    'stomach',
    'intestine',
    'absorbed',
    'sweatRate',
    'evap',
    'energy',
    'retained',
    'formed',
    'excreted',
    'transit',
    'bladder',
    'storedGlucose',
    'concentration',
    'released',
    'voided',
  ]);
  const minuteRates = ['formed', 'excreted', 'sweatRate'];
  function channels(audit) {
    const { data: d, mass: m, renal: r } = audit;
    const values = {
      ...d,
      stomach: m.stomach,
      intestine: m.intestine,
      absorbed: m.absorbed,
      formed: r.formed,
      excreted: r.excreted,
      transit: r.transitVolume,
      storedGlucose: r.mass,
      concentration: r.concentration,
      released: r.released,
      voided: r.voided,
    };
    // Retain only the displayed fields of each subset on long days.
    return Object.fromEntries(fields.map((key) => [key, values[key]]));
  }
  const factorial = [1];
  while (factorial.length <= maxInputs) factorial.push(factorial.length * factorial.at(-1));
  function weight(mask, count) {
    let size = 0;
    for (let m = mask; m; m &= m - 1) size++;
    return (factorial[size] * factorial[count - size - 1]) / factorial[count];
  }
  const cache = new WeakMap();
  function create(run) {
    if (cache.has(run)) return cache.get(run);
    const groups = inputs(run.events),
      count = groups.length,
      total = 1 << count,
      all = total - 1;
    const bits = [];
    groups.forEach((g, j) => g.members.forEach((i) => (bits[i] = 1 << j)));
    // The first paint only needs the full and reference runs. The UI
    // schedules the remaining work in small cancellable batches.
    const rows = Array(total).fill(null);
    function evaluate(mask) {
      const { person, n, start } = run;
      const events = run.events.filter((_, i) => mask & bits[i]);
      rows[mask] = channels(D.metabolism({ person, events, n, start }));
    }
    evaluate(all);
    if (all) evaluate(0);
    const pending = Array.from({ length: Math.max(0, all - 1) }, (_, i) => i + 1);
    function advance(limit = Infinity) {
      const stop = performance.now() + limit;
      while (pending.length) {
        evaluate(pending.pop());
        if (performance.now() >= stop) break;
      }
      return !pending.length;
    }
    const memo = new Map();
    function series(key) {
      if (!fields.includes(key)) throw new RangeError('field');
      const cached = memo.get(key);
      if (cached && (pending.length || cached.parts)) return cached;
      const validStart = minuteRates.includes(key) ? 1 : 0;
      const value = (mask, t) => (t >= validStart ? rows[mask][key][t] : null);
      const sample = (mask) => Array.from({ length: run.n + 1 }, (_, t) => value(mask, t));
      const actual = cached?.actual ?? sample(all),
        base = cached?.base ?? sample(0);
      const delta =
        cached?.delta ?? actual.map((x, t) => (x == null || base[t] == null ? null : x - base[t]));
      if (pending.length) {
        const preview = { actual, base, delta, parts: null };
        memo.set(key, preview);
        return preview;
      }
      const deltas = (a, b) => a.map((x, t) => (x == null || b[t] == null ? null : x - b[t]));
      const parts = groups.map((_, index) => {
        const bit = 1 << index;
        const share = Array(run.n + 1).fill(0);
        // Average over all insertion orders, using the exact multiplicity
        // of each predecessor set. Undefined concentrations are not zeros.
        for (let mask = 0; mask < all; mask++) {
          if (mask & bit) continue;
          const w = weight(mask, count);
          for (let t = 0; t <= run.n; t++) {
            const a = value(mask, t),
              b = value(mask | bit, t);
            if (share[t] == null || a == null || b == null) share[t] = null;
            else share[t] += w * (b - a);
          }
        }
        const without = sample(all ^ bit);
        return { share, without, removal: deltas(actual, without), alone: deltas(sample(bit), base) };
      });
      const result = { actual, base, delta, parts };
      memo.set(key, result);
      return result;
    }
    function trace(key, index = -1) {
      const set = series(key);
      if (!Number.isInteger(index) || index < -1 || index >= count) throw new RangeError('input');
      return index < 0 ? set.delta : (set.parts?.[index].share ?? null);
    }
    function read(key, minute, index = -1) {
      if (!Number.isInteger(minute) || minute < 0 || minute > run.n) throw new RangeError('minute');
      const table = series(key);
      const parts =
        table.parts?.map((part) => ({
          share: part.share[minute],
          without: part.without[minute],
          alone: part.alone[minute],
          removal: part.removal[minute],
        })) ?? null;
      const selected = trace(key, index);
      return {
        actual: table.actual[minute],
        base: table.base[minute],
        delta: table.delta[minute],
        change: selected?.[minute] ?? null,
        parts,
      };
    }
    function peak(key, index = -1) {
      const changes = trace(key, index);
      if (!changes) return null;
      let high = 1e-10,
        at = null;
      for (let t = 0; t <= run.n; t++)
        if (changes[t] != null && Math.abs(changes[t]) > high) {
          high = Math.abs(changes[t]);
          at = t;
        }
      return at;
    }
    function csv(key) {
      if (pending.length) throw new Error('pending');
      const table = series(key);
      const number = (x) => (Number.isFinite(x) ? Number(x.toFixed(10)) : '');
      const rows = [
        'source,minute,channel,empty_schedule,scheduled,difference,input,type,members,share,alone,scheduled_minus_without,without',
      ];
      for (let t = 0; t <= run.n; t++) {
        const head = ['simulation', t, key, ...[table.base[t], table.actual[t], table.delta[t]].map(number)];
        if (!count) rows.push([...head, '', '', '', '', '', '', ''].join(','));
        for (const [i, bucket] of groups.entries()) {
          const p = table.parts[i];
          rows.push(
            [
              ...head,
              i + 1,
              bucket.type,
              bucket.members.map((k) => k + 1).join('+'),
              ...[p.share[t], p.alone[t], p.removal[t], p.without[t]].map(number),
            ].join(','),
          );
        }
      }
      return rows.join('\r\n') + '\r\n';
    }
    const api = {
      groups,
      all,
      advance,
      series,
      trace,
      read,
      peak,
      csv,
      progress: () => ({ ready: !pending.length, done: total - pending.length, total }),
    };
    cache.set(run, api);
    return api;
  }
  S.BodyResponse = Object.freeze({ fields, inputs, create, weight });
})(globalThis.HWMStudio);
