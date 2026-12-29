/* Counterfactual bilateral transport on the current day's renal flux.
 * Time is in seconds. Every stock carries both mL and mg. The observation
 * in a timed cup cannot identify these alternative jet clocks. */
(function (S) {
  'use strict';
  const limits = Object.freeze({
    left: [12, 150, 50],
    right: [12, 150, 50],
    phaseL: [0, 100, 0],
    phaseR: [0, 100, 50],
    width: [1, 8, 2.5],
    travel: [4, 60, 25],
    share: [5, 95, 50],
  });
  const defaults = Object.freeze({
    mode: 'time',
    ...Object.fromEntries(Object.entries(limits).map(([k, v]) => [k, v[2]])),
  });
  function settings(changes) {
    const cfg = { ...defaults, ...changes };
    if (!['time', 'fill'].includes(cfg.mode)) throw RangeError('Jet timing');
    for (const [key, x] of Object.entries(cfg)) {
      if (key === 'mode') continue;
      if (!Object.hasOwn(limits, key) || !Number.isFinite(x) || x < limits[key][0] || x > limits[key][1])
        throw RangeError('Jet parameter');
    }
    return Object.freeze(cfg);
  }
  const add = (a, b) => ({ ml: a.ml + b.ml, mg: a.mg + b.mg });
  const diff = (a, b) => ({ ml: a.ml - b.ml, mg: a.mg - b.mg });
  const times = (a, k) => ({ ml: a.ml * k, mg: a.mg * k });
  const empty = () => ({ ml: 0, mg: 0 });
  const sample = ({ ml, mg }) => ({ ml, mg, mgDl: ml > 0 ? (100 * mg) / ml : null });
  const clamp = (x) => Math.min(1, Math.max(0, x));
  function cdf(x) {
    const u = clamp(x);
    return u * u * (3 - 2 * u);
  }
  function speed(x) {
    const u = clamp(x);
    return 6 * u * (1 - u);
  }
  function upper(rows, t) {
    let l = 0,
      h = rows.length;
    while (l < h) {
      const m = (l + h) >> 1;
      if (rows[m].at <= t) l = m + 1;
      else h = m;
    }
    return l;
  }
  // The world supplies totals over (minute - 1, minute]. Interpolate
  // integrated amounts, never the concentrations of consecutive samples.
  function flux(r) {
    const n = r.formed.length - 1;
    if (n < 1 || r.excreted.length !== n + 1) throw RangeError('Jet horizon');
    const ml = new Float64Array(n + 1),
      mg = new Float64Array(n + 1);
    const { background } = r.settings;
    if (!(background > 0 && Number.isFinite(background) && Number.isFinite(r.baseline) && r.baseline >= 0))
      throw RangeError('Jet baseline');
    for (let i = 1; i <= n; i++) {
      if (!(r.formed[i] > 0 && r.excreted[i] >= 0)) throw RangeError('Jet input');
      ml[i] = ml[i - 1] + r.formed[i];
      mg[i] = mg[i - 1] + r.excreted[i];
    }
    if (!Number.isFinite(ml[n] + mg[n])) throw RangeError('Jet input');
    function through(t) {
      if (t <= 0) return { ml: (t * background) / 60, mg: (t * r.baseline) / 60 };
      if (t > 60 * n + 1e-7) throw RangeError('Beyond renal history');
      const i = Math.min(n - 1, Math.floor(t / 60)),
        u = clamp(t / 60 - i);
      return { ml: ml[i] + u * r.formed[i + 1], mg: mg[i] + u * r.excreted[i + 1] };
    }
    // First source time with this cumulative volume, allowing carry-in.
    function when(v) {
      if (v <= 0) return (v * 60) / background;
      if (v > ml[n]) return Infinity;
      let l = 0,
        h = n;
      while (h > l + 1) {
        const m = (h + l) >> 1;
        if (ml[m] < v) l = m;
        else h = m;
      }
      return 60 * (l + (v - ml[l]) / r.formed[h]);
    }
    return { through, when, background, end: n * 60, delay: r.settings.delay * 60 };
  }
  function channel(source, cfg, side, until) {
    const left = side === 'left';
    const period = cfg[side],
      share = (left ? cfg.share : 100 - cfg.share) / 100;
    const { width, travel } = cfg;
    const phase = (left ? cfg.phaseL : cfg.phaseR) / 100;
    // Match the chosen mean delay for steady production when possible.
    // Width/2 is the mean exit time of our symmetric pulse.
    const hold = Math.max(0, source.delay - travel - (period + width) / 2);
    const lag = hold + travel;
    const target = (source.background * period) / 60;
    const emitted = (t) => times(source.through(t), share);
    const first = ((phase * period + width / 2) % period) - width;
    const base = first - lag - period,
      origin = emitted(base);
    const pulses = [];
    let start = base,
      before = origin;
    for (;;) {
      let end = start + period;
      if (cfg.mode === 'fill' && end > 0) {
        // Hold until the nominal volume has formed, with no overlapping
        // discharges at a single outlet. Excess remains in this parcel.
        end = Math.max(start + width, source.when(source.through(start).ml + target));
      }
      if (end > until - hold + 1e-8) break;
      const after = emitted(end);
      const at = end + lag;
      pulses.push({
        index: pulses.length,
        side,
        at,
        peak: at + width / 2,
        finish: at + width,
        launch: at - travel,
        from: start,
        to: end,
        before,
        after,
        ...sample(diff(after, before)),
      });
      before = after;
      start = end;
    }
    function cumulative(t) {
      const pulse = pulses[upper(pulses, t) - 1];
      if (!pulse) return origin;
      if (t >= pulse.finish) return pulse.after;
      return add(pulse.before, times(pulse, cdf((t - pulse.at) / width)));
    }
    const zero = cumulative(0);
    const admitted = (t) => diff(cumulative(t), zero);
    const initial = times(zero, -1);
    function frame(t) {
      const current = cumulative(t),
        loaded = cumulative(t + travel);
      const ready = emitted(t - hold);
      const active = [];
      let flow = empty();
      for (let j = upper(pulses, t - width); j < pulses.length; j++) {
        const p = pulses[j];
        if (p.launch >= t) break;
        const x = (t - p.at) / width;
        const entered = cdf((t - p.launch) / width),
          left = cdf(x);
        const rate = times(p, speed(x) / width);
        flow = add(flow, rate);
        active.push({
          pulse: p,
          entered,
          left,
          rate,
          inPipe: times(p, entered - left),
          front: clamp((t - p.launch) / travel),
          back: clamp((t - p.launch - width) / travel),
          center: clamp((t - p.launch - width / 2) / travel),
        });
      }
      return {
        side,
        active,
        flow,
        initial,
        admitted: diff(current, zero),
        held: diff(emitted(t), ready),
        waiting: diff(ready, loaded),
        pipe: diff(loaded, current),
      };
    }
    return {
      side,
      period,
      share,
      hold,
      steadyDelay: lag + (period + width) / 2,
      target: target * share,
      pulses,
      initial,
      admitted,
      frame,
    };
  }
  // Admission is evaluated before a void at the same instant. Random
  // access uses indexed withdrawals so a backwards scrub is exact.
  function bladder(r, dose, until) {
    const initial = { ml: r.settings.initial, mg: r.initialMass };
    const events = [];
    let previous = empty(),
      stock = initial,
      removed = empty();
    for (const item of r.samples) {
      const at = item.at * 60;
      if (at > until) break;
      const incoming = dose(at);
      const before = sample(add(stock, diff(incoming, previous)));
      const fraction = item.percent / 100;
      const out = sample(times(before, fraction));
      stock = times(before, 1 - fraction);
      removed = add(removed, out);
      previous = incoming;
      events.push({ at, percent: item.percent, incoming, before, out, after: sample(stock), removed });
    }
    function read(t) {
      const last = events[upper(events, t) - 1];
      const arrived = dose(t);
      const event = last?.at === t ? last : null;
      const after = event
        ? event.after
        : sample(add(last?.after ?? initial, diff(arrived, last?.incoming ?? empty())));
      return { arrived, before: event?.before ?? after, after, event, removed: last?.removed ?? empty() };
    }
    return { initial, events, read };
  }
  function plan(r, source, cfg) {
    const { through, delay, end } = source;
    const left = channel(source, cfg, 'left', end),
      right = channel(source, cfg, 'right', end);
    const alternative = bladder(r, (t) => add(left.admitted(t), right.admitted(t)), end);
    const fixed = bladder(r, (t) => diff(through(t - delay), through(-delay)), end);
    const initial = add(left.initial, right.initial);
    function check(t) {
      if (!Number.isFinite(t) || t < 0 || t > end) throw RangeError('Jet clock');
    }
    function at(t) {
      check(t);
      const a = left.frame(t),
        b = right.frame(t);
      const formed = through(t),
        bladder = alternative.read(t);
      const held = add(a.held, b.held),
        waiting = add(a.waiting, b.waiting),
        pipe = add(a.pipe, b.pipe);
      const transit = add(add(held, waiting), pipe);
      const stock = add(add(transit, bladder.after), bladder.removed);
      const supply = add(add(initial, alternative.initial), formed);
      return {
        t,
        left: a,
        right: b,
        formed,
        held,
        waiting,
        pipe,
        transit,
        flow: add(a.flow, b.flow),
        initial,
        bladder,
        fixed: fixed.read(t),
        balance: diff(supply, stock),
      };
    }
    // Sweep starting phases independently. This is a finite sensitivity
    // grid, not a probability distribution. Reuse per-side arrivals at
    // each void to avoid rerunning the schedule for every pair of phases.
    function sweep(t, count = 8) {
      check(t);
      if (!Number.isInteger(count) || count < 2 || count > 24) throw RangeError('Jet phase grid');
      const times = [...alternative.events.filter((x) => x.at <= t).map((x) => x.at), t];
      function choices(side, key) {
        return Array.from({ length: count }, (_, i) => {
          const phase = (i * 100) / count,
            leg = channel(source, { ...cfg, [key]: phase }, side, t);
          return { phase, entry: new Map(times.map((s) => [s, leg.admitted(s)])) };
        });
      }
      const l = choices('left', 'phaseL'),
        rt = choices('right', 'phaseR');
      const rows = [];
      for (const a of l)
        for (const b of rt) {
          const mix = bladder(r, (s) => add(a.entry.get(s), b.entry.get(s)), t).read(t);
          rows.push({ phaseL: a.phase, phaseR: b.phase, ...mix.before });
        }
      return rows;
    }
    // Observe an initially absent, passive component of the same
    // glucose. Packet times, water and withdrawals must be identical.
    // The signed history before the day has none of the new mark.
    function label(integral) {
      if (typeof integral !== 'function') throw TypeError('Missing tracer integral');
      function marked(t) {
        const total = through(t);
        const mg = t <= 0 ? 0 : integral(t);
        if (!(Number.isFinite(mg) && mg >= -1e-8 && mg <= Math.max(0, total.mg) + 1e-8))
          throw RangeError('Tracer exceeds glucose');
        return { ml: total.ml, mg };
      }
      return plan({ ...r, initialMass: 0 }, { ...source, through: marked }, cfg);
    }
    return { cfg, end, source, left, right, alternative, fixed, initial, at, sweep, label };
  }
  function create(renal, changes = {}) {
    return plan(renal, flux(renal), settings(changes));
  }
  S.Jets = Object.freeze({ limits, defaults, cdf, speed, create });
})(globalThis.HWMStudio);
