/* Two independent home journeys on the same elapsed-minute ruler. A
 * clock, ledger or forecast is never shared between candidate worlds.
 * Extra stationary rest starts on the last tile after any conditional
 * jobs have resolved. It cannot move or re-evaluate a trigger. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    J = S.HomeJourney,
    C = S.HomeComposer;
  function padding(plan, rest) {
    if (!rest) return null;
    const { scene: last } = J.sceneAt(plan.track, plan.track.seconds);
    const waits = [];
    while (rest > 0) {
      const duration = Math.min(240, rest);
      waits.push({ job: { id: 'wait', input: { kind: 'rest', duration } } });
      rest -= duration;
    }
    return J.build(plan.day, last, waits);
  }
  function make(aligned) {
    const { items, length } = aligned;
    if (items.length !== 2 || length < 1) throw new RangeError('taskEmpty');
    const limits = new Set([0, length]);
    const lanes = items.map(({ plan, rest, tail }) => {
      const extra = padding(plan, rest);
      const base = plan.start.at;
      const ribbon = [];
      let prev = 0;
      const span = (start, end, kind, step) => {
        if (end <= start) return;
        limits.add(start);
        limits.add(end);
        ribbon.push({ start, end, kind, step });
      };
      for (const { step } of plan.track.stops) {
        const a = step.at - base,
          b = step.end - base;
        span(prev, a, 'walk');
        span(a, b, 'action', step);
        prev = b;
      }
      span(plan.length, length, 'padding');
      const samples = new Map(plan.samples.map((s) => [s.at - base, s]));
      function sample(elapsed) {
        if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > length) throw new RangeError('time');
        const m = Math.floor(elapsed),
          at = base + m;
        const padded = !!extra && m >= plan.length;
        const track = padded ? extra : plan.track;
        const seconds = J.seek(track, base + elapsed);
        const cursor = J.sceneAt(track, seconds);
        const segment = m === length ? null : ribbon.find((s) => m >= s.start && m < s.end);
        return { at, scene: cursor.scene, cursor, segment, padded, specimen: samples.get(m) };
      }
      return { plan, tail, sample, ribbon, ledger: C.ledger(tail.run) };
    });
    const boundaries = [...limits].sort((a, b) => a - b);
    function signals(metric) {
      const rows = C.values(aligned, metric);
      const gaps = rows[0].series.map((a, m) => C.gap(a, rows[1].series[m]));
      const peak = gaps.reduce(
        (best, v, m) => (v !== null && (best === null || Math.abs(v) > Math.abs(gaps[best])) ? m : best),
        null,
      );
      return { rows, gaps, peak };
    }
    // Start where both plans still have real actions but the person is in
    // different places. Otherwise highlight the largest absolute gap.
    function opening(metric) {
      let best = 0,
        minute = null;
      for (let i = 1; i < boundaries.length; i++) {
        const a = boundaries[i - 1],
          b = boundaries[i];
        const [l, r] = lanes.map((lane) => lane.ribbon.find((s) => s.start <= a && s.end >= b));
        if (!l?.step || !r?.step || l.step.job.id === r.step.job.id || b - a <= best) continue;
        minute = Math.floor((a + b - 1) / 2);
        best = b - a;
      }
      return minute ?? signals(metric).peak ?? 0;
    }
    // Use a common gram scale for matched tissue colours. Consumption
    // includes earlier food that is still part of this virtual day.
    const scale = Math.max(1, ...lanes.map((lane) => lane.ledger.mass.consumed[lane.tail.at]));
    function digestion(index, m) {
      const { ledger, plan } = lanes[index];
      const at = plan.start.at + m;
      const mass = ledger.mass;
      const grams = [mass.stomach[at], mass.intestine[at], mass.absorbed[at]];
      return { grams, portions: grams.map((q) => q / scale), scale };
    }
    return { lanes, signals, boundaries, length, opening, digestion };
  }
  S.HomePair = Object.freeze({ make });
})(globalThis);
