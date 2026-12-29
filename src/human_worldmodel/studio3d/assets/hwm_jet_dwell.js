/* Residence in an effective systemic pool, restricted to a fixed sample.
 * Times are minute BIN INDICES. No subminute ordering is inferred.
 * The ordered bounds impose only the marginal masses and entry <= exit. */
(function (S) {
  'use strict';
  const sum = (v) => v.reduce((a, b) => a + b, 0);
  function mix(c, record) {
    const { n } = c,
      { keep, exit, add, same } = c.renalKernel();
    const entry = new Float64Array(n),
      renal = new Float64Array(n),
      delay = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let x = add[i];
      for (let j = i; j < n; j++) {
        const amount = j === i ? same[i] : x * exit[j];
        if (amount > 0) {
          entry[i] += amount;
          renal[j] += amount;
          delay[j - i] += amount;
          record?.(i, j, amount);
        } else if (!(amount >= -1e-12)) throw RangeError('Negative renal cohort');
        if (j !== i) x *= keep[j];
      }
    }
    const mg = sum(delay);
    if (!(Math.abs(mg - c.mg) < 3e-8 + mg * 1e-10)) throw RangeError('Renal cohort total');
    for (let i = 0; i < n; i++)
      if (!(Math.abs(entry[i] - c.minutes[i]) < 3e-8 + mg * 1e-10)) throw RangeError('Renal cohort entry');
    return { entry, renal, delay, mg };
  }
  // Serve output bins in chronological order. At the maximum, use
  // already-long entries first. Otherwise use the newest entry to
  // preserve older ones. At the minimum, use the oldest entry still
  // short before any already-long mass. O(n), with optional witness.
  function couple(entry, renal, d, maximum, record) {
    const n = entry.length;
    if (!Number.isInteger(d) || d < 0 || !n || n !== renal.length) throw RangeError('Delay dimensions');
    const mg = sum(entry);
    const tolerance = mg * 1e-10;
    if (!(mg > 0 && Number.isFinite(mg) && Math.abs(mg - sum(renal)) <= tolerance))
      throw RangeError('Delay marginals');
    const left = Float64Array.from(entry);
    const fresh = [],
      old = [];
    let head = 0,
      expired = 0,
      tail = 0,
      used = 0;
    for (let j = 0; j < n; j++) {
      let need = renal[j];
      if (!(left[j] >= 0 && need >= 0)) throw RangeError('Negative marginal');
      if (left[j] > 0) fresh.push(j);
      while (head < fresh.length && fresh[head] <= j - d) old.push(fresh[head++]);
      while (need > 0) {
        const long = expired < old.length && (maximum || head === fresh.length);
        if (!long && head === fresh.length) {
          if (need <= tolerance) break;
          throw RangeError('Renal loss before entry');
        }
        const i = long ? old[expired] : maximum ? fresh.at(-1) : fresh[head];
        const v = Math.min(need, left[i]);
        if (long) tail += v;
        used += v;
        record?.(i, j, v);
        left[i] -= v;
        need -= v;
        if (left[i] === 0) {
          if (long) expired++;
          else if (maximum) fresh.pop();
          else head++;
        }
      }
    }
    if (Math.abs(used - mg) > tolerance) throw RangeError('Unmatched delay mass');
    return Math.min(1, tail / mg);
  }
  function center(a) {
    return a.reduce((x, v, i) => x + i * v, 0) / sum(a);
  }
  const half = 0.5 + 1e-9;
  function median(a) {
    const target = (1 - half) * sum(a);
    let x = 0;
    return a.findIndex((v) => (x += v) >= target);
  }
  function limit(a, b, max) {
    let lo = 0,
      hi = a.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (couple(a, b, mid + 1, max) <= half) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }
  function analyze(model) {
    const { entry, renal, delay, mg } = model;
    if (!(mg > 0)) throw RangeError('Empty model');
    const mean = center(renal) - center(entry);
    if (!(Math.abs(center(delay) - mean) < 1e-6)) throw RangeError('Residence mean');
    function tail(d) {
      const actual = sum(delay.subarray(d)) / mg;
      const low = couple(entry, renal, d, false),
        high = couple(entry, renal, d, true);
      if (!(low <= actual + 1e-9 && actual <= high + 1e-9)) throw RangeError('Unreachable pairing');
      return { low, actual: Math.min(1, actual), high };
    }
    return {
      mean,
      median: median(delay),
      gap: median(renal) - median(entry),
      low: limit(entry, renal, false),
      high: limit(entry, renal, true),
      tail,
    };
  }
  S.JetDwell = Object.freeze({ couple, mix, analyze });
})(globalThis.HWMStudio);
