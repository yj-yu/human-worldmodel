/* Matched synthetic adults. Same seed, equations and bounds as
 * human_worldmodel.trials. No reads from a body store or network. */
(function (S) {
  'use strict';
  const D = S.TrialData.generator,
    { abs, max, min, exp, expm1, log, cos, sin, PI, sqrt, floor, imul } = Math;
  const defaults = Object.freeze({
    n: 500,
    seed: 1245,
    low: 20,
    high: 79,
    femaleShare: null,
    mix: null,
    mode: 'joint',
  });
  const standard = Object.freeze({
    mg: 10,
    weeks: 24,
    variable: true,
    background: 'none',
    smoking: 'never',
    measured: false,
  });
  const groups = Object.freeze(D.groups.slice());
  const MM = 18.0156;
  const limits = Object.freeze({
    age: [20, 79],
    height: [130, 208],
    bmi: [18, 48],
    egfr: [30, 135],
    duration: [0, 59],
    fpg: [75, 260],
    a1c: [6.5, 10.5],
  });
  const number = (v, lo, hi, integer = false) =>
    Number.isFinite(v) && v >= lo && v <= hi && (!integer || Number.isInteger(v));
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const assert = (ok, key) => {
    if (!ok) throw RangeError(key);
  };
  const histogram = (a) => {
    let w = sum(a),
      total = 0;
    assert(w > 0, 'weights');
    const c = a.map((v) => (total += v) / w);
    c[c.length - 1] = 1;
    return c;
  };
  const pick = (cdf, u) => cdf.findIndex((v) => v > u);
  function curve(xs, ys, x) {
    if (x <= xs[0]) return ys[0];
    for (let i = 1; i < xs.length; i++)
      if (x < xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
    return ys[ys.length - 1];
  }
  // Monte Carlo draws indexed by person and slot. A design edit or a
  // different number of subjects never shifts the next person's noise.
  function uniform(seed, index, slot) {
    let x = (imul(index * 32 + slot + 1, 0x9e3779b9) + seed) >>> 0;
    x = imul(x ^ (x >>> 16), 0x85ebca6b);
    x = imul(x ^ (x >>> 13), 0xc2b2ae35);
    return (((x ^ (x >>> 16)) >>> 0) + 0.5) / 4294967296;
  }
  function draws(seed, index) {
    const unit = (slot) => uniform(seed, index, slot);
    const z = [];
    for (let i = 4; i < 16; i += 2) {
      const r = sqrt(-2 * log(unit(i))),
        a = 2 * PI * unit(i + 1);
      z.push(r * cos(a), r * sin(a));
    }
    return { u: [unit(0), unit(1), unit(2)], z };
  }
  // Eligibility uses only baseline values. Do not round measurements in
  // the PK or response equations, re-number candidates, or replace exclusions.
  const screenKeys = Object.freeze(['age', 'bmi', 'egfr', 'a1c', 'fpg', 'duration']);
  const presets = S.TrialData.screening.presets;
  function screenRule(config = {}) {
    assert(
      config &&
        typeof config === 'object' &&
        !Array.isArray(config) &&
        Object.keys(config).every((k) => ['preset', 'ranges', 'reported', 'open_bmi'].includes(k)),
      'screen',
    );
    const { preset = null, ranges = {}, reported = false } = config;
    assert(preset === null || (typeof preset === 'string' && Object.hasOwn(presets, preset)), 'preset');
    assert(
      ranges &&
        typeof ranges === 'object' &&
        !Array.isArray(ranges) &&
        Object.keys(ranges).every((k) => screenKeys.includes(k)),
      'ranges',
    );
    const base = presets[preset] || { bounds: {}, open_bmi: false };
    const { open_bmi = base.open_bmi } = config;
    assert(typeof reported === 'boolean' && typeof open_bmi === 'boolean', 'precision');
    const parts = {};
    let exact = base.open_bmi === open_bmi;
    for (const k of screenKeys) {
      const reference = base.bounds[k] ?? limits[k];
      const pair = Object.hasOwn(ranges, k) ? ranges[k] : reference;
      const integer = k === 'age' || k === 'duration';
      assert(
        Array.isArray(pair) &&
          pair.length === 2 &&
          Array.from(pair).every((x) => number(x, ...limits[k], integer)) &&
          pair[0] <= pair[1],
        k,
      );
      parts[k] = [...pair];
      if (pair.some((x, i) => x !== reference[i])) exact = false;
    }
    return { ranges: parts, open_bmi, reported, preset: exact ? preset : null };
  }
  function screenValue(k, x, reported) {
    const unit = reported ? { bmi: 10, a1c: 10, fpg: 1 }[k] : 0;
    return unit ? floor(x * unit + 0.5) / unit : x;
  }
  function screening(people, config) {
    const rule = screenRule(config);
    const reasons = Object.fromEntries(screenKeys.map((k) => [k, { any: 0, only: 0, share: 0 }]));
    const enrolled = [],
      misses = [];
    let overlap = 0;
    for (const q of people) {
      const failed = screenKeys.filter((k) => {
        const [lo, hi] = rule.ranges[k];
        assert(Number.isFinite(q[k]), k);
        const x = screenValue(k, q[k], rule.reported);
        return (k === 'bmi' && rule.open_bmi ? x <= lo : x < lo) || x > hi;
      });
      misses.push(failed);
      if (!failed.length) enrolled.push(q);
      if (failed.length > 1) overlap++;
      for (const k of failed) {
        reasons[k].any++;
        reasons[k].only += +(failed.length === 1);
        reasons[k].share += 1 / failed.length;
      }
    }
    const candidates = people.length,
      eligible = enrolled.length;
    return {
      enrolled,
      misses,
      report: {
        ...rule,
        candidates,
        eligible,
        fraction: candidates ? eligible / candidates : null,
        overlap,
        reasons,
      },
    };
  }
  function screenMeta(design) {
    if (design.screen == null) return { keys: '', values: [] };
    const s = screenRule(design.screen);
    return {
      keys:
        ',candidate_count,screen,screen_rounded,strict_bmi_min,' +
        screenKeys.map((k) => 'min_' + k + ',max_' + k).join(','),
      values: [
        design.n ?? defaults.n,
        s.preset || 'custom',
        +s.reported,
        +s.open_bmi,
        ...screenKeys.flatMap((k) => s.ranges[k]),
      ],
    };
  }
  // A deterministic draw, shared by ordinary enrollment and paired designs.
  function condition(id, age, female, group, z, mode) {
    const a = (age - 60) / 15;
    const x = [1, a, a * a, +female - 0.5, ...groups.map((_, j) => +(j === group))];
    const q = { id, age, female, group, effects: z.slice(6) };
    D.traits.forEach((k, j) => {
      const v = mode === 'independent' ? z[j] : dot(D[mode].mean[j], x) + dot(D[mode].scale[j], z);
      q[k] = curve(D.grid, D.curves[j], v);
    });
    q.duration = floor(0.5 + q.duration * (age - 20));
    q.weight = q.bmi * (q.height / 100) ** 2;
    return q;
  }
  function generate(settings = {}) {
    const { n, seed, low, high, femaleShare: f, mix, mode } = { ...defaults, ...settings };
    assert(number(n, 1, 5000, true), 'n');
    assert(number(seed, 0, 4294967295, true), 'seed');
    assert(number(low, 20, 79, true) && number(high, low, 79, true), 'age');
    assert(f === null || number(f, 0, 1), 'sex');
    assert(['joint', 'pooled', 'independent'].includes(mode), 'mode');
    let custom = null;
    if (typeof mix === 'string') {
      assert(groups.includes(mix), 'mix');
      custom = groups.map((k) => +(mix === k));
    } else if (mix !== null) {
      assert(
        Array.isArray(mix) &&
          mix.length === groups.length &&
          Array.from(mix).every((w) => number(w, 0, 1e6)) &&
          sum(mix) > 0,
        'mix',
      );
      custom = mix;
    }
    const w = D.age_mass.map((g) => g.map((v) => v.slice(low - 20, high - 19)));
    const ages = w.map((pair) => pair.map(histogram));
    const cells = w.map((pair) => pair.map(sum));
    const totals = [0, 1].map((i) => sum(cells.map((a) => a[i])));
    const mass = f === null ? cells : cells.map(([m, a]) => [((1 - f) * m) / totals[0], (f * a) / totals[1]]);
    const proportions = histogram(custom ?? mass.map(sum));
    const male = mass.map(([m, a]) => (f !== null && custom ? 1 - f : m / (m + a)));
    const people = [];
    for (let i = 0; i < n; i++) {
      const { u, z } = draws(seed, i),
        group = pick(proportions, u[0]),
        female = u[1] >= male[group],
        age = low + pick(ages[group][+female], u[2]);
      people.push(condition(i + 1, age, female, group, z, mode));
    }
    return settings.screen == null ? people : screening(people, settings.screen).enrolled;
  }
  function validate(q, study = false) {
    for (const [k, [lo, hi]] of Object.entries(limits)) assert(number(q[k], lo, hi, k === 'age'), k);
    assert(q.duration <= q.age - 20, 'duration');
    assert(typeof q.female === 'boolean', 'sex');
    if (!study) assert(number(q.group, 0, groups.length - 1, true), 'group');
    assert(
      Array.isArray(q.effects) &&
        q.effects.length === 6 &&
        Array.from(q.effects).every((v) => number(v, -8, 8)),
      'effects',
    );
    return q;
  }
  function edit(q, changes) {
    const p = { ...q };
    for (const k of Object.keys(changes)) {
      assert(Object.hasOwn(limits, k) || k === 'female' || k === 'group' || k === 'weight', 'attribute');
      p[k] = changes[k];
    }
    if (Object.hasOwn(changes, 'weight')) {
      assert(number(changes.weight, 0, 220) && !Object.hasOwn(changes, 'bmi'), 'weight');
      p.bmi = p.weight / (p.height / 100) ** 2;
    } else p.weight = p.bmi * (p.height / 100) ** 2;
    return validate(p);
  }
  // Baron et al. S1-S4. Group is deliberately absent from these equations.
  function parameters(q, options = {}) {
    validate(q);
    return coefficients(q, { ...standard, ...options });
  }
  // The population transfer uses the pooled age/sex regression and has
  // no US survey category. All other profile checks remain in force.
  function studyParameters(q, background) {
    validate(q, true);
    return coefficients(q, { ...standard, background, variable: false });
  }
  function pooledRanks(age, female, z) {
    const a = (age - 60) / 15;
    const x = [1, a, a * a, +female - 0.5, 0, 0, 0, 0, 0];
    return D.traits.map((k, j) => {
      const v = dot(D.pooled.mean[j], x) + dot(D.pooled.scale[j], z);
      return k === 'duration' ? floor(0.5 + curve(D.grid, D.curves[j], v) * (age - 20)) : v;
    });
  }
  function coefficients(q, { variable, background, smoking, measured }) {
    assert(typeof variable === 'boolean' && typeof measured === 'boolean', 'mode');
    assert(['none', 'metformin', 'metformin+su', 'pioglitazone'].includes(background), 'background');
    const smoke = { never: 1, former: 1.02, current: 1.06 };
    assert(typeof smoking === 'string' && Object.hasOwn(smoke, smoking), 'smoking');
    const met = background === 'metformin' || background === 'metformin+su',
      su = background === 'metformin+su',
      pio = background === 'pioglitazone';
    const [u, v, a, b, g, h] = variable ? q.effects : [0, 0, 0, 0, 0, 0];
    const A = q.age / 50,
      B = q.bmi / 25,
      R = q.egfr / 100,
      F = q.female,
      D = q.duration < 1 ? 0.5 : q.duration <= 5 ? 1 : 1.5;
    const cl =
      10.6 * A ** -0.241 * B ** 0.32 * R ** 0.333 * (F ? 0.886 : 1) * smoke[smoking] * exp(sqrt(0.142) * u);
    const vc = 3.14 * A ** 0.795 * B ** 1.04 * (F ? 1.25 : 1);
    const vp =
      70.6 *
      A ** 0.135 *
      B ** 0.672 *
      (F ? 0.831 : 1) *
      exp((0.0447 / sqrt(0.142)) * u + sqrt(0.0744 - 0.0447 ** 2 / 0.142) * v);
    const ka = 0.196 * A ** 0.108 * (F ? 1.17 : 1) * exp(sqrt(0.0262) * a);
    const baseline = measured
      ? q.fpg / MM
      : 14.2 *
        exp((-0.497 * 8 * MM) / q.fpg) *
        A ** -0.1 *
        B ** 0.0248 *
        R ** -0.0364 *
        (F ? 0.996 : 1) *
        D ** 0.0512 *
        (met ? 0.995 : 1) *
        (su ? 1.01 : 1) *
        (pio ? 0.999 : 1) *
        exp(sqrt(0.0165) * b);
    const gmax =
      0.217 *
      (baseline / 8) ** 1.76 *
      A ** -0.401 *
      B ** -0.288 *
      R ** 0.512 *
      (F ? 0.89 : 1) *
      D ** 0.0117 *
      (met ? 0.931 : 1) *
      (su ? 1.27 : 1) *
      (pio ? 1.02 : 1) *
      exp(sqrt(0.237) * g);
    const kh =
      0.00159 *
      A ** -0.241 *
      B ** 0.328 *
      R ** -0.119 *
      (F ? 0.858 : 1) *
      D ** -0.577 *
      (met ? 1.48 : 1) *
      exp(sqrt(0.0242) * h);
    return { cl, vc, vp, ka, baseline, gmax, kh, a1c: q.a1c };
  }
  function area(p, mg) {
    assert([0, 10, 25].includes(mg), 'protocol');
    return (1000 * mg) / p.cl;
  }
  function response(p, mg, weeks, stepped = false) {
    assert(typeof stepped === 'boolean' && number(weeks, 0, 52) && (!stepped || mg === 25), 'schedule');
    return schedule(p, mg, weeks, stepped ? 4 : 0);
  }
  function pioneerResponse(p, weeks, switched = true) {
    assert(number(weeks, 0, 52) && typeof switched === 'boolean', 'schedule');
    return schedule(p, switched ? 25 : 10, weeks, switched ? 8 : 0);
  }
  function schedule(p, mg, weeks, atWeek) {
    let df = 0,
      dh = 0;
    function phase(dose, w) {
      const t = w * 168,
        auc = area(p, dose) / 0.45091,
        s = (p.gmax * auc) / (703 + auc),
        kf = 0.0407 * (1 + s),
        kh = p.kh,
        target = (-p.baseline * s) / (1 + s),
        ef = exp(-t * kf),
        eh = exp(-t * kh),
        cross = abs(kf - kh) < 1e-10 ? t * eh : (eh - ef) / (kf - kh);
      dh = eh * dh + 0.466 * (-target * expm1(-t * kh) + (df - target) * kh * cross);
      df = df * ef - target * expm1(-t * kf);
    }
    if (atWeek) {
      phase(10, min(weeks, atWeek));
      phase(25, max(0, weeks - atWeek));
    } else phase(mg, weeks);
    return {
      deltaFpg: df * MM,
      deltaA1c: dh,
      a1c: p.a1c + dh,
      auc: area(p, atWeek && weeks <= atWeek ? 10 : mg),
    };
  }
  // Apparent oral-event equivalents and central plasma, including lag and
  // carryover from previous events at periodicity. No organ concentrations.
  // Prior oral events have crossed the 30 min lag. Sum their amplitudes once
  // at the new day's origin, then propagate them with each exponential mode.
  // The first time moment supplies the continuous limit as k approaches ka.
  function pastEvents(history, mg, alpha, beta, ka) {
    const weights = new Map();
    let moment = 0;
    for (const k of new Set([alpha, beta, ka])) {
      let sum = 0;
      for (let i = 0; i < history.length; i++) {
        const age = 24 * (i + 1) - 0.5,
          w = (history[i] / mg) * exp(-k * age);
        sum += w;
        if (k === ka) moment += age * w;
      }
      weights.set(k, sum);
    }
    return { weights, moment };
  }
  function interval(p, mg, steady = true) {
    return plasmaInterval(p, mg, steady, null);
  }
  function plasmaInterval(p, mg, steady, history) {
    area(p, mg);
    assert(typeof steady === 'boolean', 'interval');
    const { cl, vc, vp, ka } = p;
    const k10 = cl / vc,
      k12 = 6.34 / vc,
      k21 = 6.34 / vp,
      total = k10 + k12 + k21,
      alpha = (total + sqrt(total * total - 4 * k10 * k21)) / 2,
      beta = (k10 * k21) / alpha;
    const past = history && pastEvents(history, mg, alpha, beta, ka);
    function at(t) {
      const tau = steady && t < 0.5 ? 23.5 + t : max(0, t - 0.5);
      const source = (k) =>
        past
          ? exp(-k * tau) + past.weights.get(k) * exp(-k * t)
          : exp(-k * tau) / (steady ? -expm1(-k * 24) : 1);
      function absorb(k) {
        const v = source(ka);
        if (past && abs(k - ka) < 1e-8)
          return ka * (tau * exp(-ka * tau) + (t * past.weights.get(ka) + past.moment) * exp(-ka * t));
        return abs(k - ka) < 1e-8
          ? ka * v * (tau + (steady ? 24 / expm1(ka * 24) : 0))
          : (ka * (v - source(k))) / (k - ka);
      }
      const a = absorb(alpha),
        b = absorb(beta);
      const central = (mg * ((alpha - k21) * a + (k21 - beta) * b)) / (alpha - beta);
      const peripheral = (mg * k12 * (b - a)) / (alpha - beta);
      const depot = mg * (source(ka) + +(steady && t < 0.5));
      return {
        central,
        peripheral,
        depot,
        plasma: (1000 * central) / vc,
        mass: depot + central + peripheral,
      };
    }
    const initial = at(0).mass;
    function read(t) {
      assert(number(t, 0, 24), 'hour');
      const state = at(t),
        eliminated = max(0, initial - state.mass);
      return { ...state, t, eliminated, auc: (1000 * eliminated) / cl };
    }
    return { read, initial };
  }
  function kinetics(p, mg, steady = true) {
    return peakWindow(interval(p, mg, steady));
  }
  function pioneerKinetics(p, day, switched = true) {
    assert(number(day, 0, 363, true) && typeof switched === 'boolean', 'day');
    const mg = (i) => (switched && i >= 56 ? 25 : 10);
    const history = Array.from({ length: day }, (_, i) => mg(day - 1 - i));
    return peakWindow(plasmaInterval(p, mg(day), false, history));
  }
  function peakWindow({ read, initial }) {
    // Locate the highest sampled peak before refining its neighborhood.
    const trace = Array.from({ length: 145 }, (_, i) => read(i / 6));
    const candidate = trace.reduce((a, b) => (a.plasma >= b.plasma ? a : b));
    let l = max(0.5, candidate.t - 1 / 6),
      h = min(24, candidate.t + 1 / 6);
    for (let i = 0; i < 26; i++) {
      const a = l + (h - l) / 3,
        b = h - (h - l) / 3;
      if (read(a).plasma > read(b).plasma) h = b;
      else l = a;
    }
    const peak = read((l + h) / 2);
    return { read, initial, trace, peak: peak.plasma > candidate.plasma ? peak : candidate };
  }
  // Exact Shapley decomposition of the change from a *single* original
  // to its edit under a shared set of random effects. Age/duration move
  // together so no intermediate profile implies diagnosis before age 20.
  // This explains the model only, with no population or causal estimand.
  function explain(q, edit, options = {}) {
    const cfg = { ...standard, ...options };
    validate(q);
    validate(edit);
    assert(
      q.effects.every((v, i) => v === edit.effects[i]),
      'unmatched effects',
    );
    const blocks = {
      age: ['age', 'duration'],
      female: ['female'],
      bmi: ['bmi'],
      egfr: ['egfr'],
      fpg: ['fpg'],
      a1c: ['a1c'],
      group: ['group'],
    };
    const keys = Object.keys(blocks).filter((k) => blocks[k].some((s) => q[s] !== edit[s]));
    const n = keys.length;
    if (!n) return [];
    const factorial = [1];
    for (let j = 1; j <= n; j++) factorial.push(factorial[j - 1] * j);
    const values = Array.from({ length: 1 << n }, (_, mask) => {
      const p = { ...q };
      let size = 0;
      keys.forEach((k, j) => {
        if (!(mask & (1 << j))) return;
        for (const s of blocks[k]) p[s] = edit[s];
        size++;
      });
      return { size, y: response(parameters(p, cfg), cfg.mg, cfg.weeks) };
    });
    return keys.map((key, j) => {
      const change = { deltaA1c: 0, deltaFpg: 0, auc: 0, a1c: 0 },
        bit = 1 << j;
      values.forEach(({ size, y }, mask) => {
        if (mask & bit) return;
        const w = (factorial[size] * factorial[n - 1 - size]) / factorial[n],
          next = values[mask | bit].y;
        for (const k of Object.keys(change)) change[k] += w * (next[k] - y[k]);
      });
      return { key, ...change };
    });
  }
  function quantile(sorted, u) {
    const x = (sorted.length - 1) * u,
      i = floor(x);
    return sorted[i] + (sorted[min(i + 1, sorted.length - 1)] - sorted[i]) * (x - i);
  }
  function summarize(rows) {
    if (!rows.length) return null;
    const distribution = (key) => {
      const vs = rows.map((v) => v.y[key]).sort((a, b) => a - b);
      return {
        mean: sum(vs) / vs.length,
        p10: quantile(vs, 0.1),
        median: quantile(vs, 0.5),
        p90: quantile(vs, 0.9),
      };
    };
    return {
      n: rows.length,
      h: distribution('deltaA1c'),
      f: distribution('deltaFpg'),
      auc: distribution('auc'),
      flagged: rows.filter((v) => v.y.a1c < 4).length,
    };
  }
  function simulate(people, settings = {}) {
    const cfg = { ...standard, ...settings };
    const rows = people.map((q) => {
      const p = parameters(q, cfg);
      return { q, p, y: response(p, cfg.mg, cfg.weeks) };
    });
    return { rows, summary: summarize(rows) };
  }
  function strata(rows, by) {
    assert(['age', 'sex', 'group'].includes(by), 'strata');
    const keys = by === 'sex' ? [true, false] : by === 'age' ? [0, 1, 2] : [0, 1, 2, 3, 4];
    const label = (q) =>
      by === 'sex' ? q.female : by === 'age' ? (q.age < 45 ? 0 : q.age < 65 ? 1 : 2) : q.group;
    return keys.map((key) => ({ key, summary: summarize(rows.filter((v) => label(v.q) === key)) }));
  }
  // Export only newly generated participants. The UI's manual case is
  // separate. IDs, settings and column values are recomputed here.
  function csv(design, protocol) {
    const cfg = { ...standard, ...protocol },
      opts = { ...defaults, ...design };
    const sim = simulate(generate(opts), cfg);
    const filter = screenMeta(opts);
    const head =
      'synthetic_id,seed,age_years,recorded_sex,us_survey_group,height_cm,mass_kg,bmi,egfr_ml_min_1_73m2,years_since_diagnosis,baseline_fpg_mg_dl,baseline_hba1c_pct,study_mg,weeks,background,smoking,random_effects,baseline_mode,auc_ss_ng_h_ml,delta_fpg_mg_dl,delta_hba1c_pp,flag_below_4' +
      filter.keys;
    const lines = sim.rows.map(({ q, y }) =>
      [
        'S' + String(q.id).padStart(4, '0'),
        opts.seed,
        q.age,
        q.female ? 'F' : 'M',
        groups[q.group],
        q.height,
        q.weight,
        q.bmi,
        q.egfr,
        q.duration,
        q.fpg,
        q.a1c,
        cfg.mg,
        cfg.weeks,
        cfg.background,
        cfg.smoking,
        +cfg.variable,
        cfg.measured ? 'direct' : 'latent',
        y.auc,
        y.deltaFpg,
        y.deltaA1c,
        +(y.a1c < 4),
        ...filter.values,
      ]
        .map((x) => (typeof x === 'number' ? +x.toFixed(6) : x))
        .join(','),
    );
    return [head, ...lines].join('\n') + '\n';
  }
  function filtration(age, female, creatinine) {
    assert(
      number(age, 20, 79, true) && typeof female === 'boolean' && number(creatinine, 0.2, 8),
      'creatinine',
    );
    const z = creatinine / (female ? 0.7 : 0.9);
    return (
      142 * min(z, 1) ** (female ? -0.241 : -0.302) * max(z, 1) ** -1.2 * 0.9938 ** age * (female ? 1.012 : 1)
    );
  }
  function request(text) {
    const input = String(text)
      .trim()
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/^(?:약물\s*(?:실험실|실험|연구)|drug lab|엠파글리플로진|empagliflozin)\s+/, '')
      .replace(/\s*(?:보여\s*줘|열어\s*줘|만들어\s*줘|주세요|시뮬레이션)$/, '')
      .trim();
    if (input === 'effisaem') return { tab: 'cohort', trialPage: 'joint' };
    if (/^pioneer\s*2$/.test(input)) return { tab: 'cohort', trialPage: 'individual', trialLens: 'pioneer' };
    const m =
      /^(?:가상\s*(?:임상\s*시험|환자|코호트)|임상\s*시험\s*시뮬레이터|virtual (?:clinical trial|trial|patients?|cohort))(?:\s+|$)/.exec(
        input,
      );
    if (!m) return null;
    const tail = input.slice(m[0].length);
    if (!tail) return { tab: 'cohort' };
    for (const [trialSection, pattern] of [
      ['visits', /^(?:경과 예측|검사 기록|visits?|follow[- ]up records?)$/],
      ['equity', /^(?:집단별 검증|집단 오차 검증|group audit|equity)$/],
      ['linkage', /^(?:검사값 교환|기록 연결|shuffle labs|linkage)$/],
      ['transport', /^(?:혈장 추적|혈중 농도|plasma kinetics|blood pk|disposition)$/],
      ['blood-draw', /^(?:가상 채혈|채혈 실험|혈장 검사|virtual labs?|blood draw)$/],
      ['plasma-check', /^(?:혈장 검증|논문 평균|연구 평균|plasma check|mean profiles)$/],
      ['sampling-check', /^(?:채혈 검증|채혈 오차|혈중 농도 검증|draw subsets|sampling check)$/],
      ['oral', /^(?:다파글리플로진|약물 경로|dapagliflozin)$/],
      ['pilot', /^(?:오차 보정|pilot|pilot calibration)$/],
    ]) {
      if (pattern.test(tail)) return { tab: 'cohort', trialPage: 'records', trialSection };
    }
    if (/^(?:임상 비교|개인 조건|trial replay|replay)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'transfer', trialSection: 'person' };
    if (/^(?:연구 집단|모집 집단|study cohort|population)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'transfer', trialSection: 'cohort' };
    if (/^(?:임상 대조|논문 대조|transfer|study results)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'transfer', trialSection: 'study' };
    if (/^(?:채혈 곡선|두 정점|peaks|two peaks)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'transfer', trialSection: 'plasma' };
    if (
      /^(?:집단\s*오차|구성\s*효과|성별\s*(?:차이|비교)|성별과\s*나이|방글라데시|effisaem|sex gap|group gaps)$/.test(
        tail,
      )
    )
      return { tab: 'cohort', trialPage: 'joint' };
    if (/^(?:(?:연령|나이)\s*(?:차이|비교)|age gap)$/.test(tail))
      return { tab: 'cohort', trialPage: 'joint', byAge: true };
    if (
      /^(?:두\s*집단(?:\s*비교)?|조건\s*비교|모집\s*비교|짝\s*비교|matched|compare groups|paired recruitment)$/.test(
        tail,
      )
    )
      return { tab: 'cohort', trialPage: 'matching' };
    const two =
      /^(?:비교\s*|compare )?(\d{2})(?:\s*세|\s*y(?:ears?)?)?\s*(남성|여성|남자|여자|남|여|male|female|man|woman)\s*(?:과|와|대|vs\.?|and|↔)\s*(\d{2})(?:\s*세|\s*y(?:ears?)?)?\s*(남성|여성|남자|여자|남|여|male|female|man|woman)(?:\s*비교)?$/.exec(
        tail,
      );
    if (two) {
      const pair = [1, 3].map((i) => ({ age: +two[i], female: /^(?:여|female|woman)/.test(two[i + 1]) }));
      return pair.some((x) => x.age < 20 || x.age > 79)
        ? { invalid: true }
        : { tab: 'cohort', trialPage: 'matching', trialStrata: pair };
    }
    if (/^(?:무작위\s*배정|배정|randomi[sz]ed|parallel)$/.test(tail))
      return { tab: 'cohort', trialPage: 'parallel' };
    if (/^(?:교차|교차\s*비교|교차표|교차\s*집단|intersections?|cross groups)$/.test(tail))
      return { tab: 'cohort', intersections: true };
    if (/^(?:도달률|도달율|목표\s*도달률|목표|response(?: rates?)?|targets?)$/.test(tail))
      return { tab: 'cohort', targets: true };
    if (/^(?:개인(?:별)?\s*도달률|개인\s*목표|individual (?:rates?|targets?)|profile rates?)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'targets' };
    if (
      /^(?:한국|국내|한국\s*시험|도달률\s*검증|korea|korean trials?|response (?:checks?|validation))$/.test(
        tail,
      )
    )
      return { tab: 'cohort', trialPage: 'evidence', korea: true };
    if (/^(?:52\s*주(?:\s*변화)?|8\s*주\s*전환|pioneer\s*2|52\s*weeks?|week 8 switch)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'pioneer' };
    if (
      /^(?:추적\s*검사|12\s*주\s*(?:추적\s*)?검사|개인\s*예측\s*검증|safe[- ]?pak|follow[- ]?up|week 12 (?:test|visit))$/.test(
        tail,
      )
    )
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'followup' };
    if (/^(?:개인|한 사람|individual|profile)$/.test(tail)) return { tab: 'cohort', trialPage: 'individual' };
    if (/^(?:개인차|반응\s*범위|variation|variability)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'variation' };
    if (/^(?:공복\s*혈당(?:\s*미상)?|혈당\s*미상|fasting|missing fpg)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'fasting' };
    if (
      /^(?:신장\s*기능\s*미상|egfr(?:\s*미상)?|혈중\s*요소\s*질소|bun|missing egfr|renal scenarios)$/.test(
        tail,
      )
    )
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'kidney' };
    if (/^(?:개인\s*오차|혈당\s*오차|paths|profile errors|glucose errors)$/.test(tail))
      return { tab: 'cohort', trialPage: 'evidence', paths: true };
    if (/^(?:두\s*사람\s*비교|농도\s*비교|혈장\s*농도\s*비교|order|compare two|compare plasma)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'levels', order: true };
    if (/^(?:모의\s*채혈|혈장\s*농도|채혈|levels|plasma samples)$/.test(tail))
      return { tab: 'cohort', trialPage: 'individual', trialLens: 'levels' };
    if (/^(?:방문\s*보정|채혈\s*예측|혈장\s*검증|calibration|plasma checks)$/.test(tail))
      return { tab: 'cohort', trialPage: 'evidence', calibration: true };
    const screening = /^(?:선별|모집\s*기준|스크리닝|screening|screen)(?:\s+(nct\d{8}))?$/.exec(tail);
    if (screening) {
      const preset = screening[1]?.toUpperCase();
      if (preset && !Object.hasOwn(presets, preset)) return { invalid: true };
      return { tab: 'cohort', trialPage: 'screening', ...(preset ? { preset } : {}) };
    }
    if (/^(?:재모집|시험 재현|resampling|resample)$/.test(tail))
      return { tab: 'cohort', trialPage: 'evidence', resampling: true };
    if (/^(?:하위집단|하위 집단|subgroups)$/.test(tail))
      return { tab: 'cohort', trialPage: 'evidence', within: true };
    if (/^(?:검증|실측 대조|validation|results)$/.test(tail)) return { tab: 'cohort', trialPage: 'evidence' };
    if (/^(?:모집|설정|recruitment|design)$/.test(tail)) return { tab: 'cohort', trialPage: 'design' };
    // Small explicit recruitment grammar. No free text or individual
    // measurements become part of a command, URL, or saved state.
    const recruitment = {};
    const rest = tail
      .replace(/(?:^|\s)(\d{1,5})\s*(?:명|participants|adults|people)(?=\s|$)/, (v, n) => {
        recruitment.n = +n;
        return '';
      })
      .replace(
        /(?:^|\s)(?:ages?\s+)?(\d{2})\s*(?:[-~–]\s*(\d{2}))?\s*(?:세|years?|y)?(?=\s|$)/,
        (v, a, b) => {
          recruitment.low = +a;
          recruitment.high = +(b || a);
          return '';
        },
      )
      .replace(/(?:^|\s)(여성|남성|female|male|women|men)(?=\s|$)/, (v, sex) => {
        recruitment.femaleShare = +['여성', 'female', 'women'].includes(sex);
        return '';
      })
      .trim();
    if (
      rest ||
      !Object.keys(recruitment).length ||
      recruitment.n === 0 ||
      recruitment.n > 5000 ||
      recruitment.low < 20 ||
      recruitment.high > 79 ||
      recruitment.low > recruitment.high
    )
      return { invalid: true };
    return { tab: 'cohort', recruitment };
  }
  S.Trial = Object.freeze({
    request,
    screenKeys,
    screenRule,
    screening,
    screenValue,
    screenMeta,
    uniform,
    draws,
    interval,
    quantile,
    filtration,
    defaults,
    standard,
    groups,
    limits,
    generate,
    condition,
    parameters,
    pooledRanks,
    studyParameters,
    area,
    response,
    kinetics,
    peakWindow,
    pioneerResponse,
    pioneerKinetics,
    simulate,
    summarize,
    strata,
    edit,
    explain,
    csv,
  });
})(globalThis.HWMStudio);
