/* Sharp allocations conditional on the total glucose path. This is an
 * accounting problem, not a claim that these extremal flows are biological.
 * See tools/evidence/JET_ORIGINS.md for the backward recursion. */
(function (S) {
  'use strict';
  const epsilon = 2e-7;
  function check(value, cap) {
    if (!(Number.isFinite(value) && value >= -epsilon && value <= cap + epsilon))
      throw RangeError('Tracer capacity');
  }
  function allocation(start, steps, maximize = true) {
    check(start, Infinity);
    const n = steps.length;
    const exits = new Float64Array(n),
      other = new Float64Array(n),
      stock = new Float64Array(n + 1);
    // The suffix reward is piecewise linear and concave in the arriving
    // marked mass. Its slopes are only zero and the retention weights.
    const levels = Array.from(new Set([0, ...steps.map((s) => s.weight)])).sort((a, b) => a - b);
    const rank = new Map(levels.map((w, i) => [w, i]));
    const available = levels.map(() => []);
    let lo = levels.length,
      hi = -1;
    function add(w, amount, sink, index) {
      if (amount <= 0) return;
      const k = rank.get(w);
      lo = Math.min(lo, k);
      hi = Math.max(hi, k);
      available[k].push({ amount, sink, index });
    }
    function take(amount, marked) {
      const largest = marked === maximize;
      while (amount > 0) {
        while (lo <= hi && available[lo].length === 0) lo++;
        while (lo <= hi && available[hi].length === 0) hi--;
        if (lo > hi) {
          if (amount > epsilon) throw RangeError('Tracer inventory');
          return;
        }
        const q = available[largest ? hi : lo],
          slot = q[q.length - 1];
        const chosen = Math.min(amount, slot.amount);
        if (marked && slot.sink) slot.sink[slot.index] += chosen;
        amount -= chosen;
        slot.amount -= chosen;
        if (slot.amount === 0) q.pop();
      }
    }
    add(0, n ? steps[n - 1].pool : start, null, -1);
    for (let j = n - 1; j >= 0; j--) {
      const { weight, renal, sink, marked, supply, pool } = steps[j];
      check(weight, 1);
      check(sink, Infinity);
      check(renal, sink);
      check(supply, Infinity);
      check(marked, supply);
      check(pool, Infinity);
      if (Math.abs((j ? steps[j - 1].pool : start) + supply - sink - pool) > epsilon)
        throw RangeError('Tracer balance');
      add(weight, renal, exits, j);
      add(0, sink - renal, other, j);
      // The marked inflow occupies the preferred end of the slope list.
      // Incoming unmarked mass excludes the opposite end. The remaining
      // slots have exactly the capacity of the preceding pool.
      take(marked, true);
      take(supply - marked, false);
    }
    // The opening glucose in the body is unmarked.
    take(start, false);
    let mg = 0;
    for (let j = 0; j < n; j++) {
      const { weight, renal, sink, marked, pool } = steps[j];
      stock[j + 1] = stock[j] + marked - exits[j] - other[j];
      check(stock[j + 1], pool);
      check(exits[j], renal);
      check(other[j], sink - renal);
      mg += weight * exits[j];
    }
    return { mg, exits, other, stock };
  }
  S.JetAllocation = Object.freeze({ allocation });
})(globalThis.HWMStudio);
