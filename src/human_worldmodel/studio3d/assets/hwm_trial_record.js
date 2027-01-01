/* Synthetic longitudinal input and one fixed oral study protocol.
 * The empirically fitted example supplies an editable scenario lab. Only
 * actual study readings were used to score forecasts. No health service. */
(function (S) {
  'use strict';
  const { care, drug } = S.TrialRecordData;
  const { min, max, log, exp, expm1, sqrt, abs, cos, PI } = Math;
  const finite = (v, a, b, k) => {
    if (!Number.isFinite(v) || v < a || v > b) throw RangeError(k);
    return v;
  };
  const integer = (v, a, b, k) => {
    if (!Number.isInteger(v)) throw RangeError(k);
    return finite(v, a, b, k);
  };
  const dot = (v, b) => b.reduce((sum, beta, i) => sum + v[i] * beta, 0);
  const defaults = Object.freeze({
    year: 2,
    program: true,
    adherence: 80,
    diet: 3,
    exercise: 3,
    mid: 'example',
  });
  // Both demographic labels in the UIC file are used for reporting
  // validation counts and errors only. They are not survey group codes.
  function visits(q, input = {}) {
    const c = { ...defaults, ...input };
    const year = integer(c.year, 1, 2, 'year');
    if (typeof q.female !== 'boolean' || typeof c.program !== 'boolean') throw RangeError('code');
    const start = finite(q.a1c, 3, 20, 'start');
    const age = finite(q.age, 20, 79, 'age'),
      duration = finite(q.duration, 0, 59, 'duration');
    const bmi = finite(q.bmi, 18, 48, 'bmi');
    const X = [
      1,
      +c.program,
      start - 9,
      (age + year - 1 - 55) / 10,
      +q.female,
      (bmi - 33.8) / 5,
      0,
      (duration + year - 1 - 10) / 5,
    ];
    const example = dot(X, care.midpoint);
    const observed = c.mid !== null;
    const mid = observed ? (c.mid === 'example' ? example : finite(c.mid, 3, 20, 'mid')) : null;
    const entry = dot(X, care.fit.entry);
    const habits = [
      (finite(c.adherence, 0, 100, 'adherence') - 80) / 20,
      (finite(c.diet, 0, 7, 'diet') - 3) / 2,
      (finite(c.exercise, 0, 7, 'exercise') - 3) / 2,
    ];
    const z = observed ? [...X, mid - 9] : null;
    const update = observed ? dot(z, care.fit.update) : null;
    const context = observed ? dot([...z, ...habits], care.fit.context) : null;
    return {
      year,
      program: c.program,
      start,
      example,
      mid,
      entry,
      update,
      context,
      twoLabs: observed ? dot([...X.slice(0, 3), mid - 9], care.fit.two_labs) : null,
      current: update ?? entry,
      source: !observed ? 'absent' : c.mid === 'example' ? 'example' : 'edited',
      startFit: dot(X, care.fit.start_fit),
      outside: age < 27 || age > 75,
    };
  }

  // Exact signed terms at a fixed program and year. The reference is the
  // initial synthetic subject with the same missingness or an example lab.
  // A changed example is assigned to midpoint, never counted a second time.
  function changes(q, initial, cfg = {}) {
    const current = visits(q, cfg);
    const ref = visits(initial, { ...cfg, mid: current.mid === null ? null : 'example' });
    const b = current.mid === null ? care.fit.entry : care.fit.update;
    const delta = {
      start: b[2] * (q.a1c - initial.a1c),
      age: (b[3] * (q.age - initial.age)) / 10,
      sex: b[4] * (Number(q.female) - Number(initial.female)),
      bmi: (b[5] * (q.bmi - initial.bmi)) / 5,
      duration: (b[7] * (q.duration - initial.duration)) / 5,
      midpoint: current.mid === null ? 0 : b[8] * (current.mid - ref.mid),
    };
    return { ref, delta, total: current.current - ref.current };
  }

  // A block of records is either left intact or randomly permuted.
  // The probability controls blocks, not people. Ties and fixed points
  // mean fewer people actually receive a different numerical value.
  const labels = Object.freeze(['care', 'demographic', 'start', 'combined']);
  function linkage(estimator, label, percent) {
    if (!['update', 'latest'].includes(estimator) || !labels.includes(label)) throw RangeError('mode');
    const mix = finite(percent, 0, 100, 'percent') / 100;
    const [blocks, correct, shuffled, centroid, moved, sd, lo, hi] = care.linkage[estimator][label];
    const gap = shuffled - correct;
    return {
      blocks,
      correct,
      shuffled,
      centroid,
      sd,
      percent,
      moved: mix * moved,
      loss: correct + mix * gap,
      extra: mix * gap,
      link: mix * (centroid - correct),
      dispersion: mix * (shuffled - centroid),
      lo: lo * mix,
      hi: hi * mix,
    };
  }
  function stratum(year, category = 'all', sex = 'all', age = 'all') {
    const check = (v, keys) => {
      if (v !== 'all' && !keys.includes(v)) throw RangeError('stratum');
      return v;
    };
    const k =
      [
        check(category, ['african_american', 'latino_hispanic']),
        check(sex, ['female', 'male']),
        check(age, ['age_lt60', 'age_ge60']),
      ]
        .filter((v) => v !== 'all')
        .join('_') || 'all';
    const d = care['year' + integer(year, 1, 2, 'year')].rows[k];
    if (!d) return null;
    const [total, n, entry, update, latest, bias, coverage, diff, low, high] = d;
    return { k, total, n, entry, update, latest, bias, coverage, diff, low, high };
  }
  // Gauss–Legendre on the unit interval with u=s². The Jacobian clusters
  // nodes where oral drug first appears. See trials/dapagliflozin.py.
  function rule(n) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      let z = cos((PI * (i + 0.75)) / (n + 0.5)),
        p = 0;
      for (let step = 0; step < 20; step++) {
        let a = 1,
          b = 0;
        for (let j = 1; j <= n; j++) {
          const old = b;
          b = a;
          a = ((2 * j - 1) * z * b - (j - 1) * old) / j;
        }
        p = (n * (z * a - b)) / (z * z - 1);
        const next = z - a / p;
        if (abs(next - z) < 2e-16) {
          z = next;
          break;
        }
        z = next;
      }
      const w = 2 / ((1 - z * z) * p * p);
      for (const s of [(1 - z) / 2, (1 + z) / 2]) pairs.push([s * s, w * s]);
    }
    return pairs;
  }
  const nodes = rule(32);
  function oral(q) {
    const weight = finite(q.weight, 30, 240, 'weight'),
      start = finite(q.a1c, 5, 14, 'a1c');
    const ka = 57.4,
      volume = 73.9,
      clearance = 229.3 * (weight / 77) ** 0.41,
      ke = clearance / volume,
      k = log(2) / 16.1;
    const amount = 10;
    const multiplier = (amount * ka) / (ka - ke);
    const scale = (0.034 * (start - 5)) / 3;
    const sum = (rate, n) => expm1(-rate * n) / expm1(-rate);
    const days = [{ day: 0, hba: start }];
    let reduction = 0;
    for (let day = 1; day <= 84; day++) {
      const ga = sum(ka, day),
        ge = sum(ke, day);
      const mass = (t) => multiplier * (ge * exp(-ke * t) - ga * exp(-ka * t));
      const input = (dt) => {
        let value = 0;
        for (const [s, w] of nodes) {
          const t = s * dt,
            ng = (1000 / volume) * mass(t);
          value += (w * exp(-k * (dt - t)) * ng) / (23.7 + ng);
        }
        return value * dt * scale;
      };
      const initial = amount * ga + mass(0);
      const before = reduction;
      reduction = before * exp(-k) + input(1);
      const peak = (24 * log((ka * ga) / (ke * ge))) / (ka - ke);
      function read(hour) {
        const t = finite(hour, 0, 24, 'hour') / 24;
        const depot = ga * amount * exp(-ka * t),
          central = mass(t);
        const removed = max(0, initial - depot - central);
        return {
          hour,
          initial,
          depot,
          central,
          removed,
          auc: (removed * 24000) / clearance,
          plasma: (1000 * central) / volume,
          hba: start - (before * exp(-k * t) + input(t)),
        };
      }
      days.push({ day, hba: start - reduction, peak: read(peak), trough: read(24), read });
    }
    return {
      weight,
      start,
      clearance,
      days,
      end: days[84].hba,
      outside: weight < 49 || weight > 118 || start < 5.6 || start > 8.8,
      read(day, hour) {
        return days[integer(day, 1, 84, 'day')].read(hour);
      },
    };
  }

  function pilot(key, arm, model, size) {
    const d = drug.reference[key]?.[arm],
      v = d?.methods?.[model];
    if (!Array.isArray(v) || !Number.isInteger(d?.n)) throw RangeError('protocol');
    const [predicted, mae, rmse, variance, leaveOne] = v;
    const m = integer(size, 1, d.n - 1, 'pilot');
    return {
      n: d.n,
      m,
      predicted,
      measured: d.observed,
      mae,
      rmse,
      variance,
      leaveOne,
      expected: sqrt(variance * (1 + 1 / m)),
    };
  }
  // Parse only a constrained set of labelled values. Reuse the cohort
  // editor's all-or-nothing parsing of the remaining profile fields.
  function parse(raw) {
    if (typeof raw !== 'string' || raw.length > 256 || !raw.trim()) throw RangeError('input');
    const values = {};
    let text = raw.normalize('NFKC').trim().toLowerCase();
    for (const [name, re, a, b] of [
      [
        'mid',
        /(?:^|[\s,;·])(?:중간(?:\s*(?:검사|hb\s*a1c|당화혈색소))?|재검|mid(?:point)?(?:\s*(?:lab|hb\s*a1c))?|follow[- ]up)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*%?(?=$|[\s,;·])/g,
        5,
        14,
      ],
      [
        'adherence',
        /(?:^|[\s,;·])(?:복약(?:률)?|adherence)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*%?(?=$|[\s,;·])/g,
        0,
        100,
      ],
      [
        'diet',
        /(?:^|[\s,;·])(?:식사(?:\s*관리)?|diet)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(?:일|days?)?(?=$|[\s,;·])/g,
        0,
        7,
      ],
      [
        'exercise',
        /(?:^|[\s,;·])(?:운동|exercise)\s*[=:]?\s*(\d+(?:\.\d+)?)\s*(?:일|days?)?(?=$|[\s,;·])/g,
        0,
        7,
      ],
    ]) {
      text = text.replace(re, (_, n) => {
        if (Object.hasOwn(values, name)) throw RangeError('duplicate');
        values[name] = finite(Number(n), a, b, name);
        return ' ';
      });
    }
    text = text.replace(/^[\s,;·]+|[\s,;·]+$/g, '');
    if (!text && !Object.keys(values).length) throw RangeError('input');
    return { profile: text ? S.TrialTransfer.parse(text) : {}, values };
  }
  S.TrialRecord = Object.freeze({ visits, changes, stratum, linkage, oral, pilot, parse, defaults });
})(globalThis.HWMStudio);
