/* Rewind from a selected specimen or residual. Each marginal counts
 * the SAME mass once, at a different boundary. It does not identify
 * a molecule or assign a particular meal minute to a particular jet. */
(function (S) {
  'use strict';
  const { Dynamics: D, JetSources: Source } = S;
  const keys = ['intake', 'gastric', 'entry', 'renal', 'arrival'];
  const near = (a, b) => {
    if (!(Math.abs(a - b) < 3e-8 + 2e-10 * Math.max(Math.abs(a), Math.abs(b))))
      throw RangeError('Meal transit balance: ' + a + ' vs ' + b);
  };
  // One mg at the opening of a minute in one compartment, or one mg
  // supplied uniformly within it. The fourth output counts absorption.
  function basis(coeff, k) {
    const a = +(k === 0),
      b = +(k === 1),
      c = +(k === 2),
      f = +(k === 3);
    function rhs(stage, dt = 0, last = [0, 0, 0]) {
      const [rapid, grind, drain, take] = coeff[stage];
      const x = grind * (a + dt * last[0]),
        y = drain * (b + dt * last[1]),
        z = take * (c + dt * last[2]);
      return [(1 - rapid) * f - x, rapid * f + x - y, y - z, z];
    }
    const r = rhs(0),
      s = rhs(1, 0.5, r),
      t = rhs(2, 0.5, s),
      u = rhs(3, 1, t);
    return [a, b, c, 0].map((v, i) => v + (r[i] + 2 * s[i] + 2 * t[i] + u[i]) / 6);
  }
  const tables = new WeakMap();
  function columns(source) {
    const { run, index } = source;
    let slot = tables.get(run);
    if (!slot) tables.set(run, (slot = new Map()));
    if (!slot.has(index)) {
      const matrices = [];
      let stage = [];
      D.recordTract(run, index, (...v) => {
        stage.push(v);
        if (stage.length === 4) {
          matrices.push([0, 1, 2, 3].map((k) => basis(stage, k)));
          stage = [];
        }
      });
      slot.set(index, matrices);
    }
    return slot.get(index);
  }
  function upstream(source, c) {
    const { n, minutes } = c,
      { part, meal, label } = source;
    const transfer = columns(source);
    const intake = new Float64Array(n),
      gastric = new Float64Array(n);
    let after = [0, 0, 0];
    for (let m = n - 1; m >= meal.at; m--) {
      // Entry is spread over the minute in the blood solver. Use its
      // entire GI increment as the denominator even at a fractional pin.
      const w = label[m + 1] > 0 ? (D.systemicFraction * minutes[m]) / label[m + 1] : 0;
      const supply = [
        part.solid[m],
        part.liquid[m],
        part.intestine[m],
        part.consumed[m + 1] - part.consumed[m],
      ];
      // Stages are recorded only while this meal exists. Time in
      // the specimen clock is indexed from the start of the day.
      after = transfer[m - meal.at].map(([s, l, i, a], k) => {
        const passed = i * after[2] + a * w;
        const value = s * after[0] + l * after[1] + passed;
        if (k !== 2) gastric[m] += passed * supply[k] * 1000;
        if (k === 3) intake[m] = value * supply[k] * 1000;
        return value;
      });
    }
    return { intake, gastric };
  }
  function downstream(trace, c, history) {
    const renal = new Float64Array(c.n),
      arrival = new Float64Array(c.n);
    for (const z of c.steps) {
      const formed = trace.body.through(z.b) - trace.body.through(z.a);
      renal[z.m] += formed * (z.l + z.r);
    }
    // A split pulse can straddle a minute, several withdrawals or
    // the pin itself. Integrate only the retained part of the waveform.
    const { cdf } = S.Jets,
      width = trace.plan.cfg.width;
    let cursor = 0;
    for (const { side, pulse: p, marked } of history.rows) {
      if (!(marked > 0)) continue;
      const mass = trace.tag[side].pulses[p.index].mg;
      while (cursor < history.windows.length && history.windows[cursor].to <= p.at) cursor++;
      let sum = 0;
      for (let j = cursor; j < history.windows.length; j++) {
        const w = history.windows[j];
        if (w.from >= p.finish) break;
        let t = Math.max(w.from, p.at),
          end = Math.min(w.to, p.finish);
        while (t < end) {
          const m = Math.floor(t / 60),
            next = Math.min(end, (m + 1) * 60);
          const amount = mass * w.weight * (cdf((next - p.at) / width) - cdf((t - p.at) / width));
          arrival[m] += amount;
          sum += amount;
          t = next;
        }
      }
      near(sum, marked);
    }
    return { renal, arrival };
  }
  const eligible = (pin) => pin.target.marked > 1e-8;
  function create(trace, pin, history = trace.history(pin)) {
    const mg = pin.target.marked;
    if (!eligible(pin)) return null;
    const c = Source.clock(trace, pin, history);
    const n = c.n;
    const mass = { ...upstream(trace.v.source, c), entry: c.minutes, ...downstream(trace, c, history) };
    const total = {};
    for (const k of keys) {
      const sum = (total[k] = new Float64Array(n + 1));
      for (let m = 0; m < n; m++) {
        const v = mass[k][m];
        if (!(v >= -1e-9)) throw RangeError('Negative transit');
        sum[m + 1] = sum[m] + Math.max(0, v);
      }
      near(sum[n], mg);
      // Beyond the last nonzero flux at this boundary, exactly the
      // pinned mass has passed. Prevent roundoff between independent
      // sums from creating artificial residuals in the ledger or CSV.
      const end = mass[k].findLastIndex((v) => v > 0) + 1;
      if (!end) throw RangeError('Missing transit');
      sum.fill(mg, end);
    }
    function stock(j) {
      if (!Number.isInteger(j) || j < 0 || j > n) throw RangeError('Transit minute');
      const cumulative = [mg, ...keys.map((k) => total[k][j]), 0];
      const portions = cumulative.slice(1).map((v, i) => {
        const held = cumulative[i] - v;
        if (held < -3e-8) throw RangeError('Transit order');
        return Math.max(0, held);
      });
      near(
        portions.reduce((a, b) => a + b),
        mg,
      );
      return portions;
    }
    const time = (i) => Math.min(pin.t, i * 60);
    function quantile(k, q = 0.5) {
      if (!keys.includes(k) || !(q > 0 && q < 1)) throw RangeError('Transit quantile');
      const end = total[k].findIndex((v) => v >= mg * q);
      return { m: end - 1, from: time(end - 1), to: time(end) };
    }
    const bins = Array.from({ length: n + 1 }, (_, i) => stock(i));
    // No interpolated digestion within an unobserved minute.
    const at = (t) => (t >= pin.t ? n : Math.max(0, Math.floor(t / 60)));
    return { keys, mg, n, time, mass, total, bins, quantile, at, clock: c };
  }
  function csv(table) {
    const header = [
      'from_s',
      'to_s',
      'target_mark_mg',
      ...keys.map((k) => k + '_mg'),
      ...['pending', 'stomach', 'intestine', 'blood', 'transport', 'bladder'].map((k) => 'held_' + k + '_mg'),
    ];
    const rows = [header.join(',')];
    for (let i = 0; i < table.n; i++) {
      rows.push(
        [
          table.time(i),
          table.time(i + 1),
          table.mg,
          ...keys.map((k) => table.mass[k][i]),
          ...table.bins[i + 1],
        ].join(','),
      );
    }
    return rows.join('\r\n') + '\r\n';
  }
  S.JetJourney = Object.freeze({ create, csv, eligible });
})(globalThis.HWMStudio);
