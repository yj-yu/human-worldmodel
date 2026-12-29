/* Keep one exact triangle for model queries. Boundary couplings are
 * sparse and need at most 2n - 1 positive matches. Coloring bins never
 * alters the minute precision of a selection or the compact export. */
(function (S) {
  'use strict';
  const A = S.JetDwell,
    offset = (j) => (j * (j + 1)) / 2;
  const index = (i, j) => offset(j) + i;
  function create(clock) {
    const { n } = clock;
    const cells = new Float64Array(offset(n));
    const model = A.mix(clock, (i, j, mass) => {
      cells[index(i, j)] = mass;
    });
    const stats = A.analyze(model);
    const { entry, renal, delay, mg } = model;
    const mixing = A.envelope(entry, renal);
    const first = entry.findIndex((v) => v > 0);
    const last = renal.findLastIndex((v) => v > 0);
    const diagonal = entry.map((_, i) => cells[index(i, i)]);
    function sheet(d, kind = 'model') {
      if (!['min', 'model', 'max'].includes(kind)) throw RangeError('Unknown pairing');
      const tail = stats.tail(d);
      const band = mixing.interval(d, tail);
      if (tail.actual < band.low - 1e-9 || tail.actual > band.high + 1e-9)
        throw RangeError('Model outside mixing interval');
      const sparse = kind !== 'model';
      const edges = sparse ? [] : null;
      const hist = sparse ? new Float64Array(n) : delay;
      const other = sparse ? new Map() : null;
      if (sparse)
        A.couple(entry, renal, d, kind === 'max', (i, j, v) => {
          edges.push([i, j, v]);
          other.set(index(i, j), v);
          hist[j - i] += v;
        });
      function each(fn) {
        if (edges) {
          for (const [i, j, v] of edges) fn(i, j, v);
          return;
        }
        for (let j = first; j <= last; j++) {
          let k = offset(j) + first;
          for (let i = first; i <= j; i++, k++) if (cells[k] > 0) fn(i, j, cells[k]);
        }
      }
      function at(i, j) {
        if (!Number.isInteger(i) || !Number.isInteger(j) || i > j || i < first || j > last) return 0;
        return sparse ? (other.get(index(i, j)) ?? 0) : cells[index(i, j)];
      }
      // Select a real pair. Snap a miss to a nonempty minute, preserving
      // the complementary coordinate when navigating along one axis.
      function near(x, y) {
        let hit = null,
          best = Infinity;
        const i = Math.round(x),
          j = Math.round(y);
        const exact = at(i, j);
        if (exact > 0) return { i, j, v: exact };
        each((i, j, v) => {
          const cost = (x - i) ** 2 + (y - j) ** 2;
          if (cost < best || (cost === best && v > hit.v)) {
            best = cost;
            hit = { i, j, v };
          }
        });
        return hit;
      }
      function peak() {
        let hit = null;
        each((i, j, v) => {
          if (!hit || v > hit.v) hit = { i, j, v };
        });
        return hit;
      }
      // Keep the entry bin when inspecting another coupling. Select
      // the lower conditional median exit, always on its support.
      function representative(i) {
        if (!(entry[i] > 0)) return peak();
        let left = entry[i] / 2;
        for (let j = i; j <= last; j++) {
          const v = at(i, j);
          if (v > 0 && (left -= v) <= 0) return { i, j, v };
        }
        return peak();
      }
      function step(hit, axis, delta) {
        const dir = Math.sign(delta);
        if (!dir) return hit;
        const other = axis === 'i' ? 'j' : 'i';
        const target = hit[axis] + delta;
        let pick = hit,
          cost = Infinity;
        each((i, j, v) => {
          const x = axis === 'i' ? i : j;
          if (dir * (x - hit[axis]) <= 0) return;
          const dist = Math.abs(x - target) * n + Math.abs((axis === 'i' ? j : i) - hit[other]);
          if (dist < cost || (dist === cost && v > pick.v)) {
            cost = dist;
            pick = { i, j, v };
          }
        });
        return pick;
      }
      return { d, kind, tail, band, hist, each, at, near, step, peak, representative };
    }
    // Keep a single profile on demand for the active threshold. The
    // independent first-crossing time belongs to the pinned clock.
    let profile;
    function continuous(d) {
      if (profile?.d === d) return profile;
      const solver = S.JetElapsed.cached(clock);
      profile = { d, ...solver.profile(d * 60), median: solver.median(stats.median) };
      return profile;
    }
    return { n, mg, stats, continuous, mixing, first, last, entry, renal, diagonal, delay, sheet };
  }
  function csv(grid, table, d) {
    const { n, mg, entry, renal, diagonal } = grid;
    const header =
      'minute,from_s,to_s,target_mg,entry_mg,renal_mg,same_bin_mg,delay_steps,min_pair_mg,model_mg,max_pair_mg,threshold_steps';
    const { hist: min } = grid.sheet(d, 'min'),
      { hist: max } = grid.sheet(d, 'max');
    const lines = [header];
    // The paired histograms are indexed by delay. They do not measure
    // an entry or exit flux in the calendar minute beside them.
    for (let i = 0; i < n; i++)
      lines.push(
        [
          i,
          table.time(i),
          table.time(i + 1),
          mg,
          entry[i],
          renal[i],
          diagonal[i],
          i,
          min[i],
          grid.delay[i],
          max[i],
          d,
        ].join(','),
      );
    return lines.join('\r\n') + '\r\n';
  }
  S.JetDwellGrid = Object.freeze({ create, csv });
})(globalThis.HWMStudio);
