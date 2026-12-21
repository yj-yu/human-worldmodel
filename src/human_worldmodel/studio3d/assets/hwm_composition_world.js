/* Apply the same edits once, in world units. The sensor model uses the
 * recorded dose at onset. Only explicitly selected schedules are exported. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    C = S.Composition,
    L = S.WorldRollout;
  const moves = (e) => ['walk', 'run', 'cycle', 'ergometer', 'lift'].includes(e.kind);
  const upcoming = (e, t) => e.at >= t && e.at < t + 120;
  const active = (e, t) => moves(e) && e.at < t + 120 && e.at + e.duration > t;
  const percent = (e, value) => {
    if (value === 100) return e;
    const scale = (g) => (g * value) / 100;
    if (e.items) {
      const items = e.items.map((it) => S.Foods.entry(it.id, scale(it.grams), 'grams'));
      return D.makeEvent('meal', e.at, S.Foods.meal(items, e.duration, e.gi));
    }
    const next = { ...e };
    for (const k of S.Foods.fields) if (e[k] !== undefined) next[k] = Number(scale(e[k]).toFixed(6));
    return next;
  };
  function limits(run, at) {
    const bars = L.actions(run.events, at);
    const range = C.bounds(bars.future);
    const bounded = run.events.some((e) => active(e, at) && (e.at < at || e.at + e.duration > at + 120));
    return {
      range: bounded ? [0, 0] : range,
      meals: run.events.some((e) => e.kind === 'meal' && upcoming(e, at)),
    };
  }
  function edit(run, at, shift, scale) {
    const { range } = limits(run, at);
    const [min, max] = range || [0, 0];
    if (
      !Number.isInteger(shift) ||
      shift % 5 !== 0 ||
      shift < min ||
      shift > max ||
      !Number.isFinite(scale) ||
      scale < 25 ||
      scale > 200
    )
      throw new RangeError('edit');
    const events = D.check(
      run.events.map((e) => {
        if (e.kind === 'meal' && upcoming(e, at)) return percent(e, scale);
        if (active(e, at) && shift) return { ...e, at: e.at + shift };
        return e;
      }),
    );
    return { events, log: L.actions(events, at) };
  }
  function omit(events, at, key) {
    if (!['M', 'A', 'Z'].includes(key)) throw new RangeError('reference');
    return D.check(
      events.flatMap((e) => {
        if (e.kind === 'meal' && upcoming(e, at) && key !== 'M') return [];
        if (active(e, at) && key !== 'A') {
          // An underway action can stop at issue. Retain its elapsed portion.
          return e.at < at ? [{ ...e, duration: at - e.at }] : [];
        }
        return [e];
      }),
    );
  }
  function pair(run, at, edits, reference, h, assumed) {
    if (!Number.isInteger(h) || h < 5 || h > 120 || at + h > 1440) throw new RangeError('time');
    const current = edits.events,
      base = omit(current, at, reference);
    if (JSON.stringify(base) === JSON.stringify(current)) throw new RangeError('unchanged');
    const n = Math.max(run.n, D.span(base, current), Math.min(1440, at + 120));
    const plan = (events) => D.plan(run.person, events, n, run.start);
    const before = plan(base),
      after = plan(current);
    // The two simulated bodies can only diverge at or after this issue time.
    const changes = S.WorldSession.compare(before, after, at);
    const expected = C.branch(edits.log.future, reference);
    const elements = L.actions(base, at);
    const equal = (a, b) =>
      a.every((z, i) => S.Rollout.encode(0, z).every((v, j) => v === S.Rollout.encode(0, b[i])[j]));
    if (!equal(expected, elements.future) || !equal(edits.log.past, elements.past))
      throw new RangeError('history');
    const assumptions = current.map((_, i) => assumed?.[i] || []);
    return {
      preview: { at, before, after, assumptions, ...changes },
      tick: at + h,
      composition: true,
      key: reference === 'M' ? 'hr' : 'glucose',
    };
  }
  S.CompositionWorld = Object.freeze({ limits, edit, omit, pair });
})(globalThis.HWMStudio);
