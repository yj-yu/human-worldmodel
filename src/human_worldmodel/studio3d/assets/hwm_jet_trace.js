/* A passive meal mark on two ureter clocks. Time is seconds, amounts
 * are mg of glucose or digestible carbohydrate equivalents, fluid is mL.
 * No quantity calculated here feeds back into the original day. */
(function (S) {
  'use strict';
  const L = S.OralLabel;
  const sides = ['left', 'right'];
  const close = (a, b, what) => {
    if (!(Math.abs(a - b) < 2e-7 + Math.abs(b) * 1e-10)) throw RangeError('Meal tracer ' + what);
  };
  function fraction(n, d) {
    if (d <= 0) return null;
    if (!(n >= -1e-8 && n <= d + 1e-8)) throw RangeError('Meal tracer fraction');
    return Math.max(0, Math.min(1, n / d));
  }
  // The systemic pool and the source rates interpolate conservatively.
  // The fraction removed from that pool need not be constant over the
  // minute. Use the analytic mixing integral on every partial minute.
  function timeline(v) {
    const { n, pool, renal, label, part } = v.source;
    const cumulative = new Float64Array(n + 1);
    for (let i = 1; i <= n; i++) cumulative[i] = cumulative[i - 1] + v.excreted[i];
    function partial(t) {
      if (!(Number.isFinite(t) && t >= 0 && t <= 60 * n + 1e-7)) throw RangeError('Meal tracer time');
      const j = Math.min(n - 1, Math.floor(t / 60)),
        i = j + 1;
      const u = Math.min(1, t / 60 - j),
        b = pool[j] + u * (pool[i] - pool[j]);
      const m = L.minute(pool[j], b, v.supply[i] * u, v.sink[i] * u, label[i] * u, v.fraction[j]);
      const formed = cumulative[j] + u * renal.excreted[i] * m.mean;
      return { i, j, u, b, m, formed };
    }
    const through = (t) => (t <= 0 ? 0 : partial(t).formed);
    function at(t) {
      const { i, j, u, b, m, formed } = partial(t);
      const mass = (k) => 1000 * (part[k][j] + u * (part[k][i] - part[k][j]));
      const consumed = mass('consumed'),
        stomach = mass('stomach'),
        intestine = mass('intestine');
      const first = (1 - S.Dynamics.systemicFraction) * mass('absorbed');
      const blood = b * m.f;
      const other = v.other[j] + u * (v.sink[i] - renal.excreted[i]) * m.mean;
      close(consumed, stomach + intestine + first + blood + other + formed, 'gut to kidney');
      return { consumed, stomach, intestine, first, blood, other, formed, bloodShare: m.f };
    }
    return { through, at };
  }
  function stock(f, after) {
    const b = f.bladder;
    return after ? b.after : b.before;
  }
  function mix(value, tagged) {
    close(tagged.ml, value.ml, 'water');
    return {
      ml: value.ml,
      mg: value.mg,
      marked: tagged.mg,
      share: fraction(tagged.mg, value.mg),
      mgDl: value.mgDl,
      markedDl: tagged.mgDl,
    };
  }
  // At an actual withdrawal target the cup. Otherwise target the
  // bladder, optionally including only the post-void residual.
  function choose(f, after) {
    return !after && f.bladder.event ? f.bladder.event.out : stock(f, after);
  }
  function at(trace, t, after = false) {
    const { plan, tag, body } = trace;
    const f = plan.at(t),
      d = tag.at(t);
    const now = body.at(t);
    const q = d.bladder;
    const held = d.held.mg,
      waiting = d.waiting.mg,
      pipe = d.pipe.mg;
    const stored = stock(d, after).mg;
    const removed = q.removed.mg - (!after && q.event ? q.event.out.mg : 0);
    const renal = held + waiting + pipe + stored + removed;
    close(now.formed, renal, 'kidney to cup');
    const target = mix(choose(f, after), choose(d, after));
    return {
      t,
      after,
      frame: f,
      marked: d,
      ...now,
      held,
      waiting,
      pipe,
      stored,
      removed,
      balance: now.consumed - (now.stomach + now.intestine + now.first + now.blood + now.other + renal),
      bladder: mix(stock(f, after), stock(d, after)),
      target,
      recovered: fraction(target.marked, now.consumed),
      cup: !!f.bladder.event && !after,
    };
  }
  // Each arrival time in a window has the same retention multiplier.
  // If the requested time is exactly a void, that void contributes
  // either the sampled fraction or its complement, never both.
  function retention(plan, t, after) {
    const events = plan.alternative.events;
    const windows = [];
    let stop = t,
      weight = 1;
    for (let i = events.length - 1; i >= 0 && weight > 0; i--) {
      const e = events[i];
      if (e.at > t) continue;
      if (e.at === t) weight = after ? 1 - e.percent / 100 : e.percent / 100;
      else {
        windows.push({ from: e.at, to: stop, weight });
        stop = e.at;
        weight *= 1 - e.percent / 100;
      }
    }
    if (stop > 0 && weight > 0) windows.push({ from: 0, to: stop, weight });
    return { windows: windows.reverse(), opening: weight };
  }

  // Give each bolus a weight by integrating the arriving fraction across
  // every withdrawal it straddles. The bolus is mixed, not a timestamp.
  function history(trace, snapshot) {
    const { plan, tag } = trace;
    const { t, after, target } = snapshot;
    const { windows, opening } = retention(plan, t, after);
    const initial = plan.alternative.initial;
    const rows = [];
    let volume = opening * initial.ml,
      glucose = opening * initial.mg,
      marked = 0;
    const channels = {};
    for (const k of sides) {
      const channel = plan[k],
        pulses = tag[k].pulses;
      const boundary = [];
      let cursor = 0,
        prior = 0;
      for (const p of channel.pulses) {
        if (p.from >= t) break;
        while (cursor < windows.length && windows[cursor].to <= p.at) cursor++;
        let coefficient = 0;
        const arrived = (s) => S.Jets.cdf((s - p.at) / plan.cfg.width);
        for (let j = cursor; j < windows.length && windows[j].from < p.finish; j++) {
          const w = windows[j];
          coefficient += w.weight * (arrived(w.to) - arrived(w.from));
        }
        // There are usually far fewer changes of weight than packets.
        if (prior !== coefficient) {
          boundary.push({ at: Math.max(0, p.from), weight: coefficient * channel.share });
          prior = coefficient;
        }
        if (!coefficient) continue;
        const a = pulses[p.index];
        const row = {
          side: k,
          pulse: p,
          weight: coefficient,
          ml: p.ml * coefficient,
          mg: p.mg * coefficient,
          marked: a.mg * coefficient,
          share: fraction(a.mg, p.mg),
        };
        rows.push(row);
        volume += row.ml;
        glucose += row.mg;
        marked += row.marked;
      }
      // The unassembled tail has not entered any sample.
      if (prior !== 0) boundary.push({ at: channel.pulses.at(-1).to, weight: 0 });
      channels[k] = boundary;
    }
    close(volume, target.ml, 'pulse volume');
    close(glucose, target.mg, 'pulse glucose');
    close(marked, target.marked, 'pulse contribution');
    rows.sort((a, b) => a.pulse.peak - b.pulse.peak);
    const strongest = rows.reduce((best, x) => (x.marked > (best?.marked ?? 0) ? x : best), null);
    return { t, rows, channels, windows, opening: initial.mg * opening, openingMl: initial.ml * opening, strongest };
  }
  // Split at a minute or a change in either side's *retained* weight.
  // Within a piece the total source and sink rates, including those for
  // marked input, are constant. Both sides receive the same fraction
  // of marked and unmarked glucose as of the urine volume.
  function partition(v, history) {
    const { pool, label, renal } = v.source;
    const { t, channels } = history;
    const cuts = [0, t];
    for (let s = 60; s < t; s += 60) cuts.push(s);
    for (const k of sides) for (const x of channels[k]) if (x.at > 0 && x.at < t) cuts.push(x.at);
    cuts.sort((a, b) => a - b);
    const steps = [];
    let left = 0,
      right = 0,
      l = 0,
      r = 0;
    for (let j = 1; j < cuts.length; j++) {
      const from = cuts[j - 1],
        to = cuts[j];
      if (to === from) continue;
      while (l < channels.left.length && channels.left[l].at <= from) left = channels.left[l++].weight;
      while (r < channels.right.length && channels.right[r].at <= from) right = channels.right[r++].weight;
      const i = Math.min(v.source.n, Math.floor(from / 60) + 1);
      const fraction = (to - from) / 60,
        u = to / 60 - (i - 1);
      steps.push({
        from,
        to,
        weight: left + right,
        renal: fraction * renal.excreted[i],
        supply: fraction * v.supply[i],
        marked: fraction * label[i],
        sink: fraction * v.sink[i],
        pool: pool[i - 1] + u * (pool[i] - pool[i - 1]),
      });
    }
    return steps;
  }
  function bounds(trace, snapshot, path = history(trace, snapshot)) {
    const v = trace.v;
    const steps = partition(v, path);
    let sum = 0;
    for (const s of steps) {
      s.mixed = trace.body.through(s.to) - trace.body.through(s.from);
      sum += s.weight * s.mixed;
    }
    close(sum, snapshot.target.marked, 'weighted formation');
    const start = v.source.pool[0];
    const low = S.JetAllocation.allocation(start, steps, false);
    const high = S.JetAllocation.allocation(start, steps, true);
    if (!(low.mg <= sum + 2e-7 && sum <= high.mg + 2e-7 && high.mg <= snapshot.target.mg + 2e-7))
      throw RangeError('Meal tracer envelope');
    return { steps, low, high };
  }
  function create(run, plan, { index = 0, from = 0, to = 1, exchange = 0, audit } = {}) {
    const v = L.solve(L.source(run, index, { from, to, audit }), exchange);
    const body = timeline(v);
    const tag = plan.label(body.through);
    const trace = { v, plan, body, tag };
    if (plan.end !== run.n * 60) throw RangeError('Meal tracer day');
    return {
      ...trace,
      at: (t, after) => at(trace, t, after),
      history: (snapshot) => history(trace, snapshot),
      bounds: (snapshot, path) => bounds(trace, snapshot, path),
    };
  }
  S.JetTrace = Object.freeze({ create });
})(globalThis.HWMStudio);
