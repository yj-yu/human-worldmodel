/* Historical empagliflozin experiments. A positive transition on 31
 * amounts (parent-equivalent mg). Fixed rates are derived from published
 * SBML. See tools/evidence/EXPOSURE_CIRCULATION.md for sources and checks.
 * Observations enter the scoring pass only. No event is added to the day. */
(function (S) {
  'use strict';
  const D = S.ExposureCirculationData,
    F = S.ExposureFlow,
    N = D.states.length;
  const { min, max, round, floor, abs, log, exp } = Math;
  const idx = Object.fromEntries(D.states.map((s, i) => [s, i]));
  const partners = { rif: 'rifampicin', gem: 'gemfibrozil', prob: 'probenecid', vera: 'verapamil' };
  const edgeId = (a, b) => idx[a] * N + idx[b];
  const change = edgeId('liver', 'liverEG'),
    renal = edgeId('kidney', 'urine'),
    absorb = edgeId('lumen', 'gut'),
    exclude = edgeId('lumen', 'gut0'),
    dissolve = edgeId('input', 'lumen'),
    deep = edgeId('deep', 'rest'),
    influx = edgeId('rest', 'other');
  const steps = 32;
  function probe(h) {
    const { h: times, c } = D.probe;
    for (let i = 1; i < times.length; i++)
      if (h <= times[i])
        return c[i - 1] + ((c[i] - c[i - 1]) * (h - times[i - 1])) / (times[i] - times[i - 1]);
    return c.at(-1) * exp((log(c.at(-1) / c.at(-2)) * (h - times.at(-1))) / (times.at(-1) - times.at(-2)));
  }
  function setup(key, input = {}) {
    if (!Object.hasOwn(D.cases, key)) throw new RangeError('Unknown arm');
    const arm = D.cases[key];
    const rates = new Float64Array(N * N);
    D.edges.forEach(([a, b], j) => {
      rates[a * N + b] = arm.rates[j];
    });
    const total = rates[absorb] + rates[exclude];
    const defaults = {
      mode: 'released',
      k: D.probe.k,
      activity: arm.activity,
      entry: rates[absorb] / total,
      speed: 1,
      storage: 1,
      partition: 1,
      renal: 1,
    };
    if (Object.keys(input).some((k) => !Object.hasOwn(defaults, k)))
      throw new RangeError('Unknown model control');
    const p = { ...defaults, ...input };
    if (
      !['released', 'control', 'zero', 'fixed', 'transient'].includes(p.mode) ||
      (p.mode === 'transient' && key !== 'rif')
    )
      throw new RangeError('No partner time course');
    F.valid(p.k, 0.1, 20);
    F.valid(p.activity, 0, 1);
    F.valid(p.entry, 0.1, 0.95);
    F.valid(p.speed, 0.25, 4);
    F.valid(p.storage, 0.25, 4);
    F.valid(p.partition, 0.25, 3.5);
    F.valid(p.renal, 0.25, 3);
    const a =
      p.mode === 'control' ? 1 : p.mode === 'zero' ? 0 : p.mode === 'fixed' ? p.activity : arm.activity;
    const dynamic = p.mode === 'transient';
    const activity = dynamic ? (h) => p.k / (p.k + probe(h)) : () => a;
    rates[change] /= arm.activity;
    rates[renal] *= p.renal;
    rates[dissolve] *= p.speed;
    rates[absorb] = total * p.speed * p.entry;
    rates[exclude] = total * p.speed * (1 - p.entry);
    rates[deep] /= p.storage;
    rates[influx] *= p.partition;
    return { key, arm, p, defaults, rates, activity, dynamic };
  }
  // Time is in minutes in the archive. The shared uniformization routine
  // uses hours. Each jump conserves parent plus conjugate equivalents.
  function kernel(model, activity, minutes) {
    const jump = model.rates.slice(),
      exit = new Float64Array(N);
    jump[change] *= activity;
    for (const [i, j] of D.edges) exit[i] += jump[i * N + j];
    const rate = max(...exit);
    for (const [i, j] of D.edges) jump[i * N + j] /= rate;
    for (let i = 0; i < N; i++) jump[i * N + i] = 1 - exit[i] / rate;
    return F.transition({ rate: 60 * rate, jump }, minutes / 60);
  }
  function propagator(model, minutes) {
    const store = [];
    const count = model.dynamic ? steps : 0;
    const get = (i) => (store[i] ??= kernel(model, count ? i / count : model.activity(0), minutes));
    // Convex interpolation on whole transition matrices keeps all mass
    // nonnegative, including near complete loss of a pathway.
    return (src, out, h) => {
      const p = count * model.activity(h),
        i = floor(p),
        a = get(i),
        w = p - i;
      const b = w ? get(i + 1) : a;
      out.fill(0);
      for (let j = 0, off = 0; j < N; j++, off += N) {
        const z = src[j];
        if (z === 0) continue;
        if (!w) for (let k = 0; k < N; k++) out[k] += z * a[off + k];
        else for (let k = 0; k < N; k++) out[k] += z * (a[off + k] + w * (b[off + k] - a[off + k]));
      }
    };
  }
  // These extra clocks describe fixed published protocols only. A fifth-day
  // calculation needs the single-event response through 5 × 24 hours.
  const run = (key, input = {}) => integrate(key, input);
  function experiment(protocol, input = {}) {
    if (protocol === 'repeat') return integrate('rif0', input, 25, 120);
    if (protocol === 'repeatFed') return integrate('gem0', input, 25, 120);
    if (protocol === 'standardMeal') return integrate('gem0', input, 10, 72);
    const single = { sample10: 10, sample25: 25, sample50: 50 };
    const periodic = { interval10: 10, interval25: 25 };
    if (Object.hasOwn(single, protocol) || Object.hasOwn(periodic, protocol)) {
      const { conductance = 1, kidneySplit = null, ...factors } = input;
      if (Object.keys(factors).some((k) => !['entry', 'speed', 'partition', 'storage'].includes(k)))
        throw new RangeError('Unknown study parameter');
      F.valid(conductance, 1 / 3.5 - 1e-9, 3.5 + 1e-9);
      if (kidneySplit !== null) F.valid(kidneySplit, 0, 1);
      const cycle = Object.hasOwn(periodic, protocol);
      return integrate('rif0', factors, (cycle ? periodic : single)[protocol], cycle ? 24 : 96, {
        conductance,
        kidneySplit,
        cycle,
      });
    }
    throw new RangeError('Unknown protocol');
  }
  // At periodicity each interval starts with non-exited material from
  // earlier administrations. Never count their previous sinks twice.
  function initial(model, study, mass) {
    let row = new Float64Array(N);
    row[idx.input] = mass;
    if (!study) return row;
    const r = model.rates,
      conversion = edgeId('kidney', 'kidneyEG'),
      total = r[renal] + r[conversion],
      p = study.kidneySplit ?? r[renal] / total;
    r[renal] = total * p;
    r[conversion] = total * (1 - p);
    r[edgeId('rest', 'deep')] *= study.conductance;
    r[deep] *= study.conductance;
    model.study = { ...study, kidneySplit: p };
    if (study.cycle) {
      const step = propagator(model, 1440);
      let next = new Float64Array(N),
        error = Infinity;
      for (let i = 0; i < 64; i++) {
        step(row, next, 0);
        next[idx.urine] = next[idx.urineEG] = next[idx.feces] = 0;
        next[idx.input] += mass;
        error = 0;
        for (let j = 0; j < N; j++) error += abs(row[j] - next[j]);
        [row, next] = [next, row];
        if (error < 1e-12 * mass) break;
      }
      if (error > 1e-9 * mass) throw new RangeError('No periodic limit');
    }
    return row;
  }
  function integrate(key, input, mass, duration, study) {
    const m = setup(key, input);
    if (duration) m.arm = { mg: mass, volumes: m.arm.volumes, unbound: m.arm.unbound, meal: m.arm.meal };
    const { arm } = m;
    const horizon = duration ?? (Object.hasOwn(arm, 'recovery') ? 96 : key.startsWith('gem') ? 47 : 48);
    const end = horizon * 60;
    let row = initial(m, study, arm.mg),
      next = new Float64Array(N);
    const totalMass = study?.cycle ? row.reduce((x, y) => x + y, 0) : arm.mg;
    if (study) m.study.totalMass = totalMass;
    const rows = [row.slice()],
      vein = idx.vein,
      unit = 1000 / arm.volumes.vein;
    let sample72,
      defect = 0,
      peak = 0,
      atPeak = 0,
      auc = 0,
      floorMass = 0;
    function interval(t0, last, dt) {
      const fn = propagator(m, dt);
      for (let step = 1, count = round((last - t0) / dt); step <= count; step++) {
        const t = t0 + step * dt;
        fn(row, next, (t - dt / 2) / 60);
        let sum = 0;
        for (let i = 0; i < N; i++) {
          sum += next[i];
          floorMass = min(floorMass, next[i]);
        }
        defect = max(defect, abs(sum - totalMass));
        auc += (0.5 * (row[vein] + next[vein]) * unit * dt) / 60;
        if (next[vein] * unit > peak) {
          peak = next[vein] * unit;
          atPeak = t / 60;
        }
        const tmp = row;
        row = next;
        next = tmp;
        if (t === 72 * 60 && (key === 'rif' || key === 'rif0')) sample72 = row[vein] * unit;
        if ((t <= 120 && step % round(0.2 / dt) === 0) || (t > 120 && t <= end && Number.isInteger(t)))
          rows.push(row.slice());
      }
    }
    interval(0, 120, m.dynamic ? 0.05 : 0.2);
    interval(120, end, 0.5);
    if (!duration && (key === 'rif' || key === 'rif0')) interval(end, 240 * 60, 4);
    if (!(defect < 1e-7 && floorMass >= 0 && rows.length === end + 481))
      throw new RangeError('Mass or clock');
    function vector(h) {
      F.valid(h, 0, horizon);
      const t = h * 60,
        j = t <= 120 ? t * 5 : t + 480;
      if (abs(j - round(j)) < 1e-8) return rows[round(j)];
      const a = floor(j),
        b = rows[a + 1];
      return rows[a].map((v, k) => v + (j - a) * (b[k] - v));
    }
    const plasma = (h) => vector(h)[vein] * unit;
    function through(r, i, j, h) {
      const id = i * N + j;
      return r[i] * 60 * m.rates[id] * (id === change ? m.activity(h) : 1);
    }
    function transfers(h) {
      const r = vector(h);
      return D.edges.map(([i, j]) => ({
        case_id: key,
        mode: m.p.mode,
        hour: h,
        oral_event_mg: arm.mg,
        from_state: D.states[i],
        to_state: D.states[j],
        from_amount_mg_equiv: r[i],
        to_amount_mg_equiv: r[j],
        transfer_mg_equiv_h: through(r, i, j, h),
        portal_fraction: m.p.entry,
        input_speed_factor: m.p.speed,
        deep_capacity_factor: m.p.storage,
        tissue_influx_factor: m.p.partition,
        urinary_rate_factor: m.p.renal,
        hepatic_activity: m.activity(h),
        apparent_k_uM: m.dynamic ? m.p.k : null,
        probe_uM: m.dynamic ? probe(h) : null,
        source: '10.5281/zenodo.18480677',
        license: 'CC BY-SA 4.0',
      }));
    }
    function at(h) {
      return summarize(h, vector(h), arm.mg);
    }
    // Sum contributions of distinct administrations. Do not reintroduce
    // mass already accounted for in the irreversible exit compartments.
    function repeated(h, offsets) {
      if (
        duration !== 120 ||
        !Array.isArray(offsets) ||
        !offsets.length ||
        new Set(offsets).size !== offsets.length ||
        [...offsets].some((j) => !Number.isInteger(j) || j < 0 || j > 4)
      )
        throw new RangeError('Unknown historical event');
      F.valid(h, 0, 24);
      const r = new Float64Array(N);
      for (const j of offsets) {
        const w = vector(h + j * 24);
        for (let i = 0; i < N; i++) r[i] += w[i];
      }
      return summarize(h, r, arm.mg * offsets.length);
    }
    function summarize(h, r, totalMg) {
      const z = m.activity(h);
      const sites = {},
        amounts = {};
      for (const [name, v] of Object.entries(arm.volumes)) sites[name] = (1000 * r[idx[name]]) / v;
      const pools = Object.keys(arm.volumes);
      amounts.oral = r[idx.input] + r[idx.lumen];
      for (let k = 0; k < 5; k++) amounts.oral += r[idx['gut' + k]];
      amounts.plasma = pools.reduce((a, k) => a + r[idx[k]], 0);
      amounts.lung = r[idx.lungTissue];
      amounts.other = r[idx.other];
      amounts.deep = r[idx.deep];
      amounts.conjugate = pools.reduce((a, k) => a + r[idx[k + 'EG']], 0);
      amounts.urine = r[idx.urine];
      amounts.urineEG = r[idx.urineEG];
      amounts.feces = r[idx.feces];
      const flux = (a, b) => through(r, idx[a], idx[b], h);
      const rate = {
        entry: flux('lumen', 'gut'),
        liver: flux('liver', 'liverEG'),
        kidney: flux('kidney', 'kidneyEG'),
        urine: flux('kidney', 'urine'),
        deposit: flux('rest', 'deep'),
        release: flux('deep', 'rest'),
      };
      return {
        h,
        sites,
        amounts,
        rate,
        activity: z,
        probe: m.dynamic ? probe(h) : null,
        plasma: sites.vein,
        percent: (100 * amounts.urine) / totalMg,
      };
    }
    // Fluxes are instantaneous rates. Material may cross the same boundary
    // repeatedly. Never accumulate throughflow as a fraction of input.
    function exchange(h, site, conjugate = false) {
      if (!Object.hasOwn(arm.volumes, site)) throw new RangeError('Unknown plasma space');
      const r = vector(h);
      const k = idx[site + (conjugate ? 'EG' : '')];
      const incoming = [],
        outgoing = [];
      let net = 0;
      for (const [i, j] of D.edges) {
        if (i !== k && j !== k) continue;
        const rate = through(r, i, j, h);
        if (j === k) incoming.push({ space: D.states[i], rate });
        else outgoing.push({ space: D.states[j], rate });
        net += j === k ? rate : -rate;
      }
      return {
        mg: r[k],
        volume: arm.volumes[site],
        concentration: (1000 * r[k]) / arm.volumes[site],
        incoming,
        outgoing,
        net,
      };
    }
    const sampled = duration
      ? []
      : key === 'rif' || key === 'rif0'
        ? [1 / 3, 2 / 3, ...D.cases.rif.hours.slice(2)]
        : arm.hours.filter((h) => h <= horizon);
    const samplePeak = duration ? null : max(...sampled.map(plasma), sample72 ?? 0),
      sampleTime = duration ? null : (sampled.find((h) => plasma(h) === samplePeak) ?? 72);
    return {
      ...m,
      vector,
      at,
      repeated,
      exchange,
      transfers,
      plasma,
      auc,
      peak,
      atPeak,
      samplePeak,
      sampleTime,
      defect,
      horizon,
    };
  }
  function score(pairs) {
    if (!pairs.length || !pairs.every(([u, v]) => Number.isFinite(u + v) && min(u, v) > 0))
      throw new RangeError('Missing draws');
    const mean = (fn) => pairs.reduce((n, [u, v]) => n + fn(u, v), 0) / pairs.length;
    return {
      mae: mean((u, v) => abs(u - v)),
      bias: mean((u, v) => u - v),
      factor: exp(mean((u, v) => abs(log(u / v)))),
    };
  }
  const lookup = (v, h) => v.observed[v.hours.indexOf(h)];
  // One reusable baseline per open panel. Neither control nor observation
  // selection changes the input to a mechanistic trajectory.
  function study(key) {
    if (!Object.hasOwn(D.cases, key) || !D.cases[key].hoursLate) throw new RangeError('No comparison');
    const paired = Object.hasOwn(partners, key);
    const baseline = run(key),
      plain = paired ? run(key + '0') : null;
    const { arm, horizon } = baseline;
    const times = arm.hours.filter((h) => h <= horizon && (!plain || plain.arm.hours.includes(h)));
    const late = arm.hoursLate,
      cut = arm.cutoff;
    const ceiling = key === 'rif' ? run(key, { mode: 'zero' }) : null;
    const pairVal = (fit, h) =>
      !paired ? fit.plasma(h) : h >= times[0] ? fit.plasma(h) / plain.plasma(h) : null;
    const choose = (p) => {
      if (!Object.keys(p).length) return baseline;
      if (ceiling && Object.keys(p).length === 1 && p.mode === 'zero') return ceiling;
      return run(key, p);
    };
    function compare(p = {}, reference = 'original') {
      if (
        !['original', 'mean', 'other'].includes(reference) ||
        (reference !== 'original' && !['rif', 'prob'].includes(key))
      )
        throw new RangeError('Unknown reference');
      const fit = choose(p);
      const read = (h) => {
        const y = lookup(arm, h);
        let x = plain ? lookup(plain.arm, h) : null;
        if (reference !== 'original') {
          const other = lookup(D.cases[key === 'rif' ? 'prob0' : 'rif0'], h);
          x = reference === 'other' ? other : (x + other) * 0.5;
        }
        return { x, y, value: paired ? y / x : y };
      };
      const origin = read(cut).value;
      const scale = origin / pairVal(fit, cut);
      const points = times.map((h) => {
        const { x, y, value } = read(h);
        const j = late.indexOf(h);
        const current = pairVal(fit, h);
        return {
          h,
          x,
          y,
          value,
          current,
          delta: current - value,
          ref: pairVal(baseline, h),
          ceiling: ceiling ? pairVal(ceiling, h) : null,
          plasma: fit.plasma(h),
          control: plain ? plain.plasma(h) : null,
          anchor: j >= 0 ? scale * current : null,
          carry: j >= 0 ? origin : null,
          regional: j >= 0 && !paired ? arm.hwm.regional.plasma[j] : null,
          joint: j >= 0 ? (paired ? arm.joint[j] : arm.hwm.joint.plasma[j]) : null,
        };
      });
      const day = points.filter((z) => z.h <= cut),
        later = points.filter((z) => z.h > cut);
      const stats = {};
      for (const method of ['current', 'ref', 'anchor', 'carry', 'joint', ...(!paired ? ['regional'] : [])]) {
        const calc = (vs) => score(vs.map((r) => [r[method], r.value]));
        stats[method] = { later: calc(later), day: ['current', 'ref'].includes(method) ? calc(day) : null };
      }
      const recovery = paired
        ? null
        : {
            observed: arm.recovery,
            current: fit.at(96).percent,
            ref: baseline.at(96).percent,
            regional: arm.hwm.regional.parent,
            joint: arm.hwm.joint.parent,
          };
      const registry =
        key === 'rif'
          ? {
              auc: fit.auc / plain.auc,
              peak: fit.samplePeak / plain.samplePeak,
              continuous: fit.peak / plain.peak,
              measured: D.registry,
            }
          : null;
      const draw = (h) => points.find((o) => abs(h - o.h) < 1e-6);
      const worst = points.reduce((a, b) => (abs(b.delta) > abs(a.delta) ? b : a));
      return { fit, reference, scale, points, day, later, stats, registry, recovery, draw, worst };
    }
    return { key, paired, baseline, plain, arm, horizon, ceiling, pairVal, cut, late, times, compare };
  }
  function csv(study, trial) {
    const { key, paired, plain, baseline } = study;
    const { fit, points, registry, recovery } = trial;
    const rows = [];
    const { mode, entry, activity, speed, storage, renal, k } = fit.p;
    for (const o of points) {
      const c = fit.at(o.h);
      rows.push({
        case_id: key,
        mode,
        control_read: paired ? trial.reference : null,
        unit: paired ? 'ratio' : 'ng/mL',
        hour: o.h,
        oral_event_mg: fit.arm.mg,
        portal_fraction: entry,
        input_speed_factor: speed,
        deep_capacity_factor: storage,
        tissue_influx_factor: fit.p.partition,
        urinary_rate_factor: renal,
        apparent_k_uM: fit.dynamic ? k : null,
        activity_setting: mode === 'fixed' ? activity : null,
        hepatic_activity: c.activity,
        probe_uM: c.probe,
        observed: o.value,
        simulated: o.current,
        residual: o.delta,
        released: o.ref,
        released_zero_hepatic_loss: o.ceiling,
        scaled_from_cutoff: o.anchor,
        carry: o.carry,
        hwm_prior: o.regional,
        hwm_with_draws: o.joint,
        measured_venous_ng_ml: o.y,
        simulated_venous_ng_ml: o.plasma,
        measured_alone_ng_ml: o.x,
        simulated_alone_ng_ml: o.control,
        cutoff_h: study.cut,
        late: +(o.h > study.cut),
        late_mae: trial.stats.current.later.mae,
        late_factor: trial.stats.current.later.factor,
        release_ng_ml: baseline.plasma(o.h),
        ...Object.fromEntries(Object.entries(c.sites).map(([s, v]) => [s + '_plasma_ng_ml', v])),
        ...Object.fromEntries(Object.entries(c.amounts).map(([s, v]) => [s + '_mg_equiv', v])),
        ...Object.fromEntries(Object.entries(c.rate).map(([s, v]) => [s + '_mg_equiv_h', v])),
        recovery_96h_pct_observed: recovery?.observed,
        recovery_96h_pct_simulated: recovery?.current,
        peak_ratio_sampled: registry?.peak,
        peak_ratio_measured: registry?.measured.peak[0],
        area_ratio_240h: registry?.auc,
        area_ratio_measured_inf: registry?.measured.auc[0],
        control_urine_parent_mg: plain?.at(o.h).amounts.urine,
        initial_state: 'single_oral',
        source: '10.5281/zenodo.18480677',
        license: 'CC BY-SA 4.0',
      });
    }
    return csvText(rows);
  }
  function csvText(rows) {
    return (
      [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))].map((a) => a.join(',')).join('\n') + '\n'
    );
  }
  const fluxCsv = (model, h) => csvText(model.transfers(h));
  S.ExposureCirculation = Object.freeze({
    run,
    experiment,
    idx,
    probe,
    setup,
    partners,
    study,
    csv,
    score,
    fluxCsv,
  });
})(globalThis.HWMStudio);
