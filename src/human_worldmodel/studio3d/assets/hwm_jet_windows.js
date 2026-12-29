/* Sharp tail limits for one delay threshold. Only the two mass
 * histograms enter here. See tools/evidence/MEAL_WINDOWS.md. */
(function (S) {
  'use strict';
  // One extra state bit bounds elapsed times at the last UI threshold.
  const limit = 16;
  // R is the mass still waiting at the start of a bin. First reserve
  // same-bin loss s. The older cohorts then survive in proportion u.
  function prepare(entry, renal, capped) {
    const n = entry.length;
    if (!Number.isInteger(n) || !n || n !== renal.length) throw RangeError('Margin lengths');
    let mg = 0,
      lost = 0;
    for (let i = 0; i < n; i++) {
      if (!(Number.isFinite(entry[i]) && entry[i] >= 0 && Number.isFinite(renal[i]) && renal[i] >= 0))
        throw RangeError('Invalid margin');
      mg += entry[i];
      lost += renal[i];
    }
    if (!(mg > 0 && Number.isFinite(mg) && Math.abs(mg - lost) <= mg * 1e-10))
      throw RangeError('Unequal margins');
    const vector = () => new Float64Array(n);
    const low = vector(),
      high = vector(),
      fresh0 = vector(),
      fresh1 = vector(),
      keep0 = vector(),
      keep1 = vector();
    let r = 0;
    for (let i = 0; i < n; i++) {
      const a = entry[i] / mg,
        b = renal[i] / mg,
        available = r + a;
      if (b > available + 1e-10) throw RangeError('Loss before entry');
      const h = Math.min(a, b),
        l = Math.min(h, Math.max(0, b - r));
      const m = capped && available ? Math.max(l, Math.min(h, a * (b / available))) : h;
      low[i] = l * mg;
      high[i] = m * mg;
      fresh0[i] = a - l;
      fresh1[i] = a - m;
      keep0[i] = r > 0 ? Math.max(0, 1 - b / r) : 0;
      keep1[i] = r > 0 ? Math.max(0, 1 - (b - m) / r) : 0;
      r = Math.max(0, available - b);
    }
    return { n, low, high, fresh0, fresh1, keep0, keep1 };
  }
  // Holding all other choices fixed, the sum is affine in s[j]. Thus
  // it suffices to use endpoints, even when intervals touch or collapse.
  // The generator lets the browser abandon stale work between chunks.
  function* solve(entry, renal, d, capped) {
    if (!Number.isInteger(d) || d < 0 || (d > limit && d < entry.length) || typeof capped !== 'boolean')
      throw RangeError('Unsupported window');
    const { n, low, high, fresh0, fresh1, keep0, keep1 } = prepare(entry, renal, capped);
    if (!d || d >= n) {
      const value = d ? 0 : 1;
      return { low: value, high: value, minimizer: low, maximizer: low.slice() };
    }
    if (d === 1) {
      const tail = (x) =>
        Math.min(
          1,
          x.subarray(0, n - 1).reduce((v, w) => v + w, 0),
        );
      return { low: tail(fresh1), high: tail(fresh0), minimizer: high, maximizer: low };
    }
    const steps = n - d,
      count = 1 << (d - 1),
      half = count >> 1;
    const buffer = () => new Float64Array(count);
    let lo = buffer(),
      hi = buffer(),
      nextLo = buffer(),
      nextHi = buffer();
    const factor = buffer();
    // Two predecessor bits per state (minimum and maximum).
    const path = new Uint8Array(Math.ceil((count * steps) / 4));
    let work = 0;
    for (let i = 0; i < steps; i++) {
      // State z encodes choices for i+1 ... i+d-1, newest at the
      // low bit. Expand each suffix product just once without division.
      factor[0] = 1;
      for (let j = i + d - 1, span = 1; j > i; j--, span *= 2) {
        const a = keep0[j],
          b = keep1[j];
        for (let k = 0; k < span; k++) {
          const x = factor[k];
          factor[k + span] = b * x;
          factor[k] = a * x;
        }
      }
      const left = fresh0[i],
        right = fresh1[i];
      for (let z = 0; z < count; z++) {
        const p = z >> 1,
          q = p + half,
          a = left * factor[z],
          b = right * factor[z];
        const l0 = lo[p] + a,
          l1 = lo[q] + b,
          h0 = hi[p] + a,
          h1 = hi[q] + b;
        const takeLo = l1 < l0,
          takeHi = h1 > h0;
        nextLo[z] = takeLo ? l1 : l0;
        nextHi[z] = takeHi ? h1 : h0;
        const pos = i * count + z;
        path[pos >>> 2] |= ((takeLo ? 1 : 0) | (takeHi ? 2 : 0)) << ((pos & 3) * 2);
      }
      [lo, nextLo] = [nextLo, lo];
      [hi, nextHi] = [nextHi, hi];
      work += count;
      if (work >= 131072 && i + 1 < steps) {
        yield (i + 1) / steps;
        work = 0;
      }
    }
    let first = 0,
      last = 0;
    for (let z = 1; z < count; z++) {
      if (lo[z] < lo[first]) first = z;
      if (hi[z] > hi[last]) last = z;
    }
    function backtrack(z, bit) {
      const diagonal = low.slice();
      // The last loss never affects these tails. Pick its lower endpoint.
      for (let j = 0; j < d - 1; j++) if ((z >> j) & 1) diagonal[n - 2 - j] = high[n - 2 - j];
      for (let i = steps - 1; i >= 0; i--) {
        const pos = i * count + z;
        const upper = (path[pos >>> 2] >> ((pos & 3) * 2 + bit)) & 1;
        if (upper) diagonal[i] = high[i];
        z = (z >> 1) + upper * half;
      }
      return diagonal;
    }
    return {
      low: Math.min(1, lo[first]),
      high: Math.min(1, hi[last]),
      minimizer: backtrack(first, 0),
      maximizer: backtrack(last, 1),
    };
  }
  function bounds(entry, renal, d, capped) {
    const job = solve(entry, renal, d, capped);
    for (;;) {
      const x = job.next();
      if (x.done) return x.value;
    }
  }
  // For a positive integer d, pairs d bins apart can fall on
  // either side of d minutes. With unknown phases the smallest
  // elapsed share is the (d+1)-step minimum, the largest is the
  // d-step maximum. The two extrema have separate witnesses.
  function* compare(grid, sheet) {
    const { entry, renal } = grid,
      { d, tail } = sheet;
    if (!Number.isInteger(d) || d < 1 || d >= limit) throw RangeError('Elapsed window');
    const steps = {},
      minutes = {};
    let completed = 0;
    for (const key of ['older', 'capped']) {
      const job = function* (offset) {
        const iterator = solve(entry, renal, d + offset, key === 'capped');
        for (;;) {
          const part = iterator.next();
          const weight = offset === 0 ? 1 : 2;
          if (part.done) {
            completed += weight;
            return part.value;
          }
          yield (completed + weight * part.value) / 6;
        }
      };
      const a = yield* job(0),
        b = yield* job(1);
      steps[key] = a;
      minutes[key] = { low: b.low, high: a.high, minimizer: b.minimizer, maximizer: a.maximizer };
    }
    const next = grid.stats.tail(d + 1);
    const order = { low: next.low, high: tail.high };
    const fixed = { low: next.actual, high: tail.actual };
    const chain = [order, minutes.older, minutes.capped, fixed];
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1],
        b = chain[i];
      if (!(a.low <= b.low + 1e-9 && b.low <= b.high + 1e-9 && b.high <= a.high + 1e-9))
        throw RangeError('Incompatible clocks');
    }
    return { steps, minutes, order, fixed };
  }
  S.JetWindows = Object.freeze({ bounds, solve, compare, limit });
})(globalThis.HWMStudio);
