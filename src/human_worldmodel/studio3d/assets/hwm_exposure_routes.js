/* Historical group replays. Interpolation never fits a later observation.
 * The local urine transport and collections are hypothetical. They never
 * change the upstream predictions, trial scores or the user's world. */
(function (S) {
  'use strict';
  const D = S.ExposureRoutesData,
    F = S.ExposureFlow;
  const { min, max, abs, round, log1p } = Math;
  const { profiles, fields, clock, scale } = D;

  const cut = (key) => (key === 'urine4' ? 4 : key === 'urine12' ? 12 : 0);
  const defaults = Object.freeze({ flow: 1, delay: 5, period: 180, kind: 'shift', residual: 40 });
  const check = (ok) => {
    if (!ok) throw RangeError('Route replay');
  };
  const index = Object.fromEntries(fields.map((k, i) => [k, i]));
  const firstRate = index.renal_in;
  function limit(v, a, b) {
    return max(a, min(b, v));
  }
  function measure(key, mode) {
    check(Object.hasOwn(profiles, key));
    return trajectory(key, mode, profiles[key], clock);
  }
  function paired(key, arm, mode) {
    const d = S.ExposurePairedData;
    check(Object.hasOwn(d.pairs, key) && ['alone', 'together'].includes(arm));
    check(
      d.scale === scale && fields.length === d.fields.length && fields.every((k, j) => d.fields[j] === k),
    );
    // Unlike an excretion trial, a pair has no observed urinary series
    // in this dataset. Only the paired analysis defines its error clock.
    const { group, model, at, hours, plasma, percent } = trajectory(key, mode, d.pairs[key][arm], d.clock);
    return { key, arm, mode, group, model, at, hours, plasma, percent };
  }
  function trajectory(key, mode, group, grid) {
    check(Object.hasOwn(group.models, mode));
    const frozen = group.models[mode],
      rows = frozen.trajectory,
      hours = grid.slice(0, rows.length);
    check(hours.at(-1) === group.through);
    const params = S.ExposureData.fast;
    const model = { flow: { B: 1 - params.hct + params.hct * params.cells }, p: params, mw: 450.91 };
    const column = (k) => rows.map((r) => r[index[k]] / scale);
    const values = fields.map(column);
    const baseline = values[index.urine][0];
    // Solve for cubic spline slopes on the nonuniform clock. A common
    // linear operator for all live fields preserves cancellations between
    // large inflows and outflows, including near a turning point.
    const L = hours.length,
      span = hours.slice(1).map((h, i) => h - hours[i]);
    function spline(a) {
      const d = span.map((h, i) => (a[i + 1] - a[i]) / h);
      // Match the third derivatives at the second and penultimate times.
      const endpoint = (s, t, b, c) => ((s + 2 * (s + t)) * t * b + s * s * c) / (s + t);
      const u = [span[0] + span[1]],
        v = [span[1]],
        z = [endpoint(span[0], span[1], d[0], d[1])];
      for (let i = 1; i < L; i++) {
        const last = i === L - 1,
          s = span[i - 1],
          t = span[last ? i - 2 : i];
        const lower = last ? s + t : t;
        const rhs = last ? endpoint(s, t, d[i - 1], d[i - 2]) : 3 * (t * d[i - 1] + s * d[i]);
        const r = lower / v[i - 1];
        v[i] = (last ? t : 2 * (s + t)) - r * u[i - 1];
        u[i] = s;
        z[i] = rhs - r * z[i - 1];
      }
      z[L - 1] /= v[L - 1];
      for (let i = L - 2; i >= 0; i--) z[i] = (z[i] - u[i] * z[i + 1]) / v[i];
      return z;
    }
    const slope = values.map((a, j) => (j === index.urine ? values[index.renal_loss] : spline(a)));
    const sink = new Set(F.sinks.map((k) => index[k]));
    function at(time) {
      check(Number.isFinite(time) && time >= 0 && time <= group.through);
      let lo = 0,
        hi = L - 1;
      while (hi - lo > 1) {
        const k = (lo + hi) >>> 1;
        if (hours[k] > time) hi = k;
        else lo = k;
      }
      const dt = span[lo],
        t = limit((time - hours[lo]) / dt, 0, 1),
        q = 1 - t;
      const value = (j) => {
        const a = values[j][lo],
          b = values[j][hi];
        if (a === b) return a;
        if (t === 0) return a;
        if (t === 1) return b;
        const d = (b - a) / dt;
        // The [0,3] slope-ratio box is a sufficient monotonicity condition.
        const left = sink.has(j) ? d * limit(slope[j][lo] / d, 0, 3) : slope[j][lo],
          right = sink.has(j) ? d * limit(slope[j][hi] / d, 0, 3) : slope[j][hi];
        return max(
          0,
          (1 + 2 * t) * q * q * a + (1 + 2 * q) * t * t * b + dt * q * t * (q * left - t * right),
        );
      };
      const mass = {};
      for (let j = 0; j < firstRate; j++) mass[fields[j]] = value(j);
      const sum = F.sinks.reduce((v, k) => v + mass[k], 0);
      const target = group.mg * group.events - sum;
      const live = F.organs.reduce((v, k) => v + mass[k], mass.oral);
      check(target >= -1e-6 && live > 0);
      // Enforce mass closure between grid points. This does not rescale
      // accumulated losses, reported sample times or measured group values.
      const rescale = max(0, target) / live;
      for (const k of F.organs) mass[k] *= rescale;
      mass.oral *= rescale;
      const sample = F.sample(mass, model.flow.B, params);
      const parent = max(0, mass.urine - baseline);
      const flows = fields.slice(firstRate).map((_, j) => value(j + firstRate));
      return {
        minute: 60 * time,
        mass,
        sample,
        parent,
        percent: (100 * parent) / group.mg,
        retained: live * rescale - mass.oral,
        flows,
        net: flows[0] - flows[1] - flows[2],
      };
    }
    const urineAt = (h) => group.urine.find((x) => x[0] === h)?.[1];
    const horizon = group.through;
    function error(t = 0) {
      const a = at(horizon).percent - (t ? at(t).percent : 0);
      const b = urineAt(horizon) - (t ? urineAt(t) : 0);
      check(Number.isFinite(b) && t < horizon);
      return { estimated: a, observed: b, difference: a - b };
    }
    const percent = values[index.urine].map((x) => (100 * (x - baseline)) / group.mg);
    const plasma = values[index.vein].map((x) => (1000 * x) / (model.flow.B * S.ExposureData.volume.vein));
    function errors(since = max(6, cut(mode))) {
      const later = group.plasma.filter((x) => x[0] > since);
      const mae = later.reduce((n, [h, c]) => n + abs(plasma[hours.indexOf(h)] - c), 0) / later.length;
      return { n: later.length, mae, normalized: mae / max(...group.plasma.map((x) => x[1])) };
    }
    return {
      key,
      mode,
      group,
      model,
      at,
      plasma,
      percent,
      hours,
      horizon,
      urineAt,
      cut: cut(mode),
      error,
      errors,
      frozen,
    };
  }
  function readings(m, prior) {
    const list = [];
    for (const kind of ['plasma', 'urine']) {
      const blood = kind === 'plasma';
      for (const [h, observed] of m.group[kind]) {
        if (!h && m.group.events === 1) continue;
        const j = m.hours.indexOf(h);
        check(j !== -1);
        const field = blood ? 'plasma' : 'percent';
        const estimate = m[field][j],
          reference = prior[field][j];
        list.push({
          kind,
          h,
          minute: round(h * 60),
          observed,
          estimate,
          reference,
          known: blood ? [1, 2, 6].includes(h) : h === m.cut,
          later: h > max(m.cut, 6),
          residual: estimate - observed,
          baseline: reference - observed,
        });
      }
    }
    return list.sort((a, b) => a.h - b.h);
  }
  function compare(key, mode) {
    const b = measure(key, 'linked'),
      m = mode === 'linked' ? b : measure(key, mode);
    const prior = mode === 'linked' || m.cut ? measure(key, 'varied') : b;
    const since = max(m.cut, 6);
    const stop = m.group.through;
    const before = m.group.urine.some((x) => x[0] === 12) && stop === 24 ? m.cut || 12 : 0;
    const comparison = [m, prior].map((x) => ({
      mode: x.mode,
      blood: x.errors(since),
      end: x.error(),
      increment: before ? x.error(before) : null,
    }));
    let ratio = null;
    if (before) {
      const estimated = (b.error().estimated * m.urineAt(before)) / b.at(before).percent;
      ratio = estimated - m.urineAt(stop);
    }
    const points = readings(m, prior);
    const worst = points
      .filter((p) => p.kind === 'plasma' && p.later)
      .reduce((a, b) => (abs(a.residual) >= abs(b.residual) ? a : b));
    return { m, prior, since, before, comparison, ratio, points, worst };
  }
  // Fixed-delay line or exact one-minute integration of two well-mixed
  // compartments. Steady drug-free carrier upstream, residual in bladder.
  // Only parent released since the collection boundary enters this stock.
  function collect(m, settings = {}, manual = []) {
    const { delay, period, kind, flow, residual } = { ...defaults, ...settings };
    const n = m.horizon * 60;
    check(Number.isFinite(flow) && flow >= 0.4 && flow <= 1.4 && [60, 120, 180, 240, 360].includes(period));
    check(
      residual === 40 && Array.isArray(manual) && manual.every((x) => Number.isInteger(x) && x > 0 && x <= n),
    );
    const k = S.Specimen.transport(kind, delay);
    const extra = new Set(manual),
      samples = [],
      stock = [],
      formed = new Float64Array(n + 1);
    let bladder = 0,
      ml = residual,
      total = 0,
      water = 0,
      a = 0,
      b = 0,
      moving = 0,
      last = 0,
      drift = 0;
    for (let i = 0; i <= n; i++) {
      const parent = i ? m.at(i / 60).parent : 0;
      check(parent >= last - 1e-10);
      const input = (formed[i] = max(0, parent - last));
      last = parent;
      let arrive = 0;
      if (i) {
        if (k.shift) {
          arrive = i > delay ? formed[i - delay] : 0;
          moving = max(0, moving + input - arrive);
        } else {
          arrive = k.c * a + k.d * b + k.f * input;
          b = k.h * a + k.a * b + k.e * input;
          a = k.a * a + k.b * input;
          moving = a + b;
        }
        bladder += arrive;
        ml += flow;
        if (i % period === 0 || extra.has(i)) {
          const volume = ml - residual;
          const amount = (bladder * volume) / ml;
          samples.push({
            minute: i,
            volume,
            amount,
            mgL: (1000 * amount) / volume,
            automatic: i % period === 0,
          });
          water += volume;
          total += amount;
          ml = residual;
          bladder -= amount;
        }
      }
      drift = max(drift, abs(total + moving + bladder - parent));
      check(
        abs(water + ml - residual - flow * i) < 1e-7 &&
          ml >= residual &&
          ml <= 550 &&
          moving >= 0 &&
          bladder >= 0 &&
          drift < 1e-8,
      );
      stock.push({
        ml,
        bladder,
        mgL: (1000 * bladder) / ml,
        moving,
        arrive,
        total,
        water,
        source: (1000 * input) / flow,
        a,
        b,
        count: samples.length,
      });
    }
    function at(i) {
      check(Number.isInteger(i) && i >= 0 && i <= n);
      const r = stock[i];
      const stain = new Float32Array(17);
      const dye = (x) => min(1, log1p(max(0, x)) / log1p(100));
      stain[0] = delay;
      stain[1] = dye(r.mgL);
      stain[2] = dye(r.source);
      for (let j = 1; j < delay; j++) {
        const concentration = k.shift
          ? (1000 * formed[max(0, i - j)]) / flow
          : (2000 * (2 * j < delay ? r.a : r.b)) / (flow * delay);
        stain[2 + j] = dye(concentration);
      }
      return { ...r, minute: i, stain, latest: r.count ? samples[r.count - 1] : null };
    }
    return { samples, stock, at, minuteCount: n, drift, flow, period, kind, delay, residual };
  }
  const fixed = (v) => (v == null ? '' : round(v * 1e8) / 1e8);
  function csv(m) {
    let rows = [
      [
        'study',
        'group',
        'method',
        'event_mg',
        'event_number',
        'n_plasma',
        'n_recovery',
        'hour',
        'plasma_ng_ml',
        'observed_plasma_ng_ml',
        'plasma_input',
        'parent_percent',
        'observed_percent',
        'urine_input',
        'interval_parent_mg',
        'posterior_renal_clearance_ml_min',
        'area_inf_ng_h_ml',
        ...fields.map((k, j) => k + (j < firstRate ? '_mg' : '_mg_h')),
      ],
    ];
    // Two summary fields describe the whole fitted trajectory, never local rates.
    m.hours.forEach((h, i) => {
      const row = m.frozen.trajectory[i];
      const c = m.group;
      rows.push([
        c.study,
        c.group,
        m.mode,
        c.mg,
        c.events,
        c.plasma_n,
        c.urine_n,
        h,
        fixed(m.plasma[i]),
        fixed(c.plasma.find((p) => p[0] === h)?.[1]),
        +[1, 2, 6].includes(h),
        fixed(m.percent[i]),
        fixed(m.urineAt(h)),
        +(m.cut !== 0 && h === m.cut),
        fixed((m.percent[i] * c.mg) / 100),
        m.frozen.rate,
        m.frozen.area,
        ...row.map((x) => x / scale),
      ]);
    });
    return rows.map((x) => x.join(',')).join('\n') + '\n';
  }
  function urineCsv(m, run) {
    const header =
      'study,group,method,scenario_minute,flow_ml_min,lag_min,mixing,period_min,residual_ml,new_urine_mg_l,transit_mg,bladder_ml,bladder_mg,bladder_mg_l,cumulative_collected_mg,void_ml,void_mg,void_mg_l,scheduled';
    const rows = run.stock.map((v, i) => {
      const latest = run.samples[v.count - 1],
        s = latest?.minute === i ? latest : null;
      return [
        m.group.study,
        m.group.group,
        m.mode,
        i,
        run.flow,
        run.delay,
        run.kind,
        run.period,
        run.residual,
        ...[v.source, v.moving, v.ml, v.bladder, v.mgL, v.total, s?.volume, s?.amount, s?.mgL].map(fixed),
        s ? +s.automatic : '',
      ].join(',');
    });
    return [header, ...rows].join('\n') + '\n';
  }
  S.ExposureRoutes = Object.freeze({
    measure,
    paired,
    compare,
    collect,
    profiles,
    cut,
    defaults,
    csv,
    urineCsv,
  });
})(globalThis.HWMStudio);
