/* Conditional origin of urinary glucose in a modelled specimen.
 * Rows are systemic appearance minutes. Columns are arrival pulses,
 * including fractional arrivals. One forward and one adjoint pass
 * give the marginals without materializing the full matrix.
 * Units are seconds on the clock, mg for glucose and minutes for fluxes. */
(function (S) {
  'use strict';
  const L = S.OralLabel;
  function near(a, b) {
    if (!(Math.abs(a - b) < 2e-7 + 1e-10 * Math.abs(b))) throw RangeError('Meal appearance balance');
  }
  const total = (v) => v.reduce((a, b) => a + b, 0);
  // Back-trace each collected pulse to its production interval. Two
  // channels can take different shares of a single interval.
  function partition(trace, history) {
    const { rows, t } = history,
      { plan, v } = trace;
    const source = v.source;
    const cuts = new Set([0, t]);
    for (let x = 60; x < t; x += 60) cuts.add(x);
    const sides = { left: [], right: [] };
    for (let j = 0; j < rows.length; j++) {
      const { pulse: p, weight, side } = rows[j];
      if (p.to <= 0 || p.from >= t) continue;
      const a = Math.max(0, p.from),
        b = Math.min(t, p.to);
      cuts.add(a);
      cuts.add(b);
      sides[side].push({ a, b, j, w: weight * plan[side].share });
    }
    const edges = Array.from(cuts).sort((a, b) => a - b);
    const outside = { j: -1, w: 0 };
    const locate = (list) => {
      let i = 0;
      return (a, b) => {
        while (i < list.length && list[i].b <= a) i++;
        return i < list.length && list[i].a <= a && list[i].b >= b ? list[i] : outside;
      };
    };
    const left = locate(sides.left),
      right = locate(sides.right);
    const { pool, input, output, renal, label } = source;
    const steps = [];
    for (let j = 1; j < edges.length; j++) {
      const a = edges[j - 1],
        b = edges[j],
        dt = (b - a) / 60;
      const i = Math.min(source.n, 1 + Math.floor(a / 60)),
        m = i - 1;
      const start = pool[m],
        delta = pool[i] - start;
      const l = left(a, b),
        r = right(a, b);
      steps.push({
        a,
        b,
        dt,
        m,
        b0: start + delta * (a / 60 - m),
        b1: start + delta * (b / 60 - m),
        supply: input[i] * dt,
        loss: output[i] * dt,
        marked: label[i] * dt,
        urine: renal.excreted[i] * dt,
        left: l.j,
        right: r.j,
        l: l.w,
        r: r.w,
      });
    }
    return steps;
  }
  // Map opening tagged stock (mg) to closing stock and to all renal
  // exits. Then make the same calculation for this segment's new input.
  // Both basis functions use the analytic partial-minute solution.
  function transfer(z, exchange, mass) {
    if (!(Number.isFinite(exchange) && exchange >= 0 && exchange <= 5)) throw RangeError('Exchange');
    const e = exchange * mass * z.dt;
    const i = z.supply + e,
      o = z.loss + e;
    const old = L.minute(z.b0, z.b1, i, o, 0, 1);
    const fresh = L.minute(z.b0, z.b1, i, o, z.marked, 0);
    return {
      keep: (z.b1 * old.f) / z.b0,
      exit: (z.urine * old.mean) / z.b0,
      add: z.b1 * fresh.f,
      first: z.urine * fresh.mean,
    };
  }
  function solve(steps, mass, exchange) {
    const varying = typeof exchange === 'function';
    return steps.map((z) => transfer(z, varying ? exchange(z) : exchange, mass));
  }
  function clock(trace, q, history = trace.history(q)) {
    const source = trace.v.source,
      weight = source.run.person.mass,
      r = trace.v.r;
    const n = Math.ceil(q.t / 60),
      p = history.rows.length;
    const steps = partition(trace, history);
    const base = solve(steps, weight, r);
    const input = new Float64Array(n);
    for (const z of steps) input[z.m] += z.marked;
    function forward(from = 0, to = n, coeff = base) {
      const jets = new Float64Array(p);
      let stock = 0;
      for (let j = 0; j < steps.length; j++) {
        const z = steps[j],
          c = coeff[j],
          include = z.m >= from && z.m < to;
        const out = stock * c.exit + (include ? c.first : 0);
        if (z.left >= 0) jets[z.left] += z.l * out;
        if (z.right >= 0) jets[z.right] += z.r * out;
        stock = stock * c.keep + (include ? c.add : 0);
      }
      return jets;
    }
    function reverse(jet = -1, coeff = base) {
      const minutes = new Float64Array(n);
      let next = 0;
      for (let j = steps.length - 1; j >= 0; j--) {
        const z = steps[j],
          c = coeff[j];
        const w = jet === -1 ? z.l + z.r : jet === z.left ? z.l : jet === z.right ? z.r : 0;
        minutes[z.m] += w * c.first + c.add * next;
        next = w * c.exit + c.keep * next;
      }
      return minutes;
    }
    const jets = forward(),
      minutes = reverse(),
      mg = total(minutes);
    near(mg, q.target.marked);
    for (let i = 0; i < p; i++) near(jets[i], history.rows[i].marked);
    function vary(exchange) {
      if (exchange === r) return minutes.slice();
      return reverse(-1, solve(steps, weight, exchange));
    }
    // Aggregate production intervals only after applying the left and
    // right retention factors. Existing and newly entering labels take
    // different paths within their first minute in the systemic pool.
    function renalKernel() {
      const keep = new Float64Array(n).fill(1),
        exit = new Float64Array(n),
        add = new Float64Array(n),
        same = new Float64Array(n);
      for (let j = 0; j < steps.length; j++) {
        const z = steps[j],
          m = z.m,
          c = base[j],
          w = z.l + z.r;
        exit[m] += w * keep[m] * c.exit;
        same[m] += w * (add[m] * c.exit + c.first);
        add[m] = c.keep * add[m] + c.add;
        keep[m] *= c.keep;
      }
      return { keep, exit, add, same };
    }
    return { steps, n, p, jets, minutes, input, mg, r, massKg: weight, vary, forward, reverse, renalKernel };
  }
  // The time bins below only rasterize the joint distribution. Queries
  // and exports always refer to a specific minute or to an actual pulse.
  function best(values, first = 0, last = values.length) {
    let picked = -1;
    for (let j = first; j < last; j++) if (values[j] > (picked >= 0 ? values[picked] : 0)) picked = j;
    return picked;
  }
  function summary(values) {
    const mg = total(values),
      peak = best(values);
    const edges = [];
    if (mg > 0) {
      let s = 0;
      for (let m = 0; m < values.length && edges.length < 3; m++) {
        s += values[m];
        while (edges.length < 3 && s >= (1 + edges.length) * 0.25 * mg) edges.push(m);
      }
    }
    const center = mg > 0 ? values.reduce((v, x, i) => v + x * (i + 0.5), 0) / mg : null;
    return { mg, peak, edges, center };
  }
  function sheet(trace, q, history = trace.history(q), size = 96) {
    if (!Number.isInteger(size) || size < 2 || size > 192) throw RangeError('Origin grid size');
    const c = clock(trace, q, history);
    const { rows } = history;
    const { n, mg, jets, minutes, input, forward, reverse } = c;
    const entry = summary(input),
      kept = summary(minutes);
    const lo = c.vary(5),
      hi = c.vary(0);
    for (let i = 0; i < n; i++) {
      if (lo[i] > minutes[i] + 1e-9 || hi[i] < minutes[i] - 1e-9 || hi[i] > input[i] + 1e-9)
        throw RangeError('Meal origin order');
    }
    // Include the peak when a collection cuts through a parcel that
    // has only just started to arrive. The grid can extend beyond the
    // pinned instant. Entries remain truncated exactly at the pin.
    const last = Math.max(1, n, Math.floor((rows.at(-1)?.pulse.peak ?? 0) / 60) + 1);
    const first = Math.max(0, Math.min(trace.v.source.meal.at, last - 1));
    const step = Math.ceil((last - first) / size);
    const count = Math.ceil((last - first) / step);
    const y = rows.map((r) => Math.floor((r.pulse.peak / 60 - first) / step));
    const w = new Float64Array(count * count),
      arrivals = new Float64Array(count);
    const blood = new Float64Array(count),
      through = new Float64Array(count);
    const begin = (x) => first + x * step;
    const index = (x) => Math.floor((x - first) / step);
    for (let x = 0; x < count; x++) {
      const a = begin(x),
        b = Math.min(begin(x + 1), n);
      for (let m = a; m < b; m++) {
        blood[x] += input[m];
        through[x] += minutes[m];
      }
      if (!through[x]) continue;
      const col = forward(a, b);
      for (let j = 0; j < col.length; j++)
        if (y[j] >= 0 && col[j] > 0) {
          w[y[j] * count + x] += col[j];
          arrivals[y[j]] += col[j];
        }
    }
    near(total(w), mg);
    const maximum = w.reduce((z, v) => Math.max(z, v), 0);
    // Select the actual parcel with greatest contribution to a cell,
    // then the greatest contributing minute for that parcel in the cell.
    function point(x, yBin) {
      if (
        !Number.isInteger(x) ||
        !Number.isInteger(yBin) ||
        x < 0 ||
        yBin < 0 ||
        x >= count ||
        yBin >= count ||
        !w[yBin * count + x]
      )
        return null;
      const a = begin(x),
        b = Math.min(n, begin(x + 1));
      const col = forward(a, b);
      let j = -1;
      for (let k = 0; k < col.length; k++) if (y[k] === yBin && col[k] > (j === -1 ? 0 : col[j])) j = k;
      if (j === -1) return null;
      const m = best(reverse(j), a, b);
      return { m, j };
    }
    function select(m, j = -1) {
      if (!(Number.isInteger(m) && m >= 0 && m < n)) return null;
      const column = forward(m, m + 1);
      if (j === -1) j = best(column);
      if (!Number.isInteger(j) || j < -1 || j >= c.p) throw RangeError('Jet number');
      const row = j < 0 ? new Float64Array(n) : reverse(j);
      const joint = j < 0 ? 0 : column[j];
      near(total(column), minutes[m]);
      near(joint, row[m]);
      near(total(row), j < 0 ? 0 : jets[j]);
      return { m, j, column, row, joint, x: index(m), y: j < 0 ? -1 : y[j] };
    }
    return {
      entry,
      kept,
      c,
      lo,
      hi,
      minimum: total(lo),
      maximum: total(hi),
      grid: { first, last, step, count, w, y, blood, through, arrivals, maximum, point, begin, index },
      select,
    };
  }
  // Counterfactual extra withdrawal of a fraction of the residual at u.
  // Earlier amounts that survive to the target are uniformly thinned.
  // This only holds because voids do not feed back to production here.
  function earlier(trace, q, sheet, u) {
    if (!Number.isFinite(u) || u < 0 || u >= q.t) throw RangeError('Prior withdrawal time');
    const b = trace.at(u, true);
    const prior = clock(trace, b);
    const { c, entry, kept } = sheet;
    let factor = 1;
    for (const e of trace.plan.alternative.events) {
      if (e.at <= u) continue;
      if (e.at > q.t) break;
      factor *= e.at === q.t && q.cup ? e.percent / 100 : 1 - e.percent / 100;
    }
    const remove = (x, y) => {
      if (y === 0) return x;
      const delta = x - y;
      if (delta < -2e-7) throw RangeError('Prior exceeds total');
      return delta <= Math.max(x, y) * 2e-12 ? 0 : delta;
    };
    const retained = prior.minutes.map((x) => factor * x);
    const first = summary(retained);
    function at(percent) {
      if (!(Number.isFinite(percent) && percent >= 0 && percent <= 100))
        throw RangeError('Withdrawal fraction');
      const r = percent / 100;
      const minutes = c.minutes.map((x, i) => remove(x, r * (retained[i] || 0)));
      const ml = remove(q.target.ml, r * factor * b.bladder.ml),
        mg = remove(q.target.mg, r * factor * b.bladder.mg);
      const stats = summary(minutes);
      const marked = stats.mg;
      near(marked, q.target.marked - r * factor * b.bladder.marked);
      return {
        percent,
        minutes,
        ml,
        mg,
        marked,
        mgDl: ml > 0 ? (100 * mg) / ml : null,
        share: mg > 0 ? Math.min(1, marked / mg) : null,
        center: stats.center,
        delta: stats.center === null || entry.center === null ? null : stats.center - entry.center,
      };
    }
    let crossing = null;
    if (entry.mg > 0 && first.mg > 0 && kept.mg > 0) {
      const a = kept.mg * (kept.center - entry.center);
      const b = first.mg * (first.center - entry.center);
      const percent = b === 0 ? null : (100 * a) / b;
      if (percent > 0 && percent < 100 && at(percent).marked > 0) crossing = percent;
    }
    return { at, crossing, factor, retained, stock: b.bladder, u };
  }
  S.JetSources = Object.freeze({ clock, sheet, best, summary, earlier });
})(globalThis.HWMStudio);
