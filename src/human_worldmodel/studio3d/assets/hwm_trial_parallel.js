/* Balanced parallel trials. Rerandomize the same frozen participants.
 * Shared background changes and stratum weights mirror trials/parallel.py. */
(function (S) {
  'use strict';
  const T = S.Trial;
  const { sqrt, PI, cos, log, floor, max } = Math;
  const draws = 400,
    schemes = ['simple', 'age-sex', 'renal-glucose'];
  const check = (ok, key) => {
    if (!ok) throw RangeError(key);
  };
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  const mean = (a) => sum(a) / a.length;
  const variance = (a) => {
    const mu = mean(a);
    return a.reduce((s, x) => s + (x - mu) ** 2, 0) / (a.length - 1);
  };
  const indices = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  function layout(people, seed, count = 3, scheme = 'simple') {
    const n = people.length;
    check([2, 3].includes(count) && schemes.includes(scheme), 'scheme');
    check(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295, 'seed');
    check(n <= 5000 && n >= count, 'size');
    const byGroup = indices(6, () => []);
    const slots = people.map((q) => q.id - 1);
    check(
      slots.every((i) => Number.isInteger(i) && i >= 0 && i < 5000) && new Set(slots).size === n,
      'candidate',
    );
    const normal = new Float64Array(n);
    people.forEach((q, i) => {
      const block =
        scheme === 'simple'
          ? 0
          : scheme === 'age-sex'
            ? (q.age < 45 ? 0 : q.age < 65 ? 2 : 4) + +q.female
            : 2 * (q.egfr < 60) + (q.a1c >= 8.5);
      byGroup[block].push(i);
      normal[i] = sqrt(-2 * log(T.uniform(seed, slots[i], 16))) * cos(2 * PI * T.uniform(seed, slots[i], 17));
    });
    const parts = byGroup.filter((v) => v.length);
    check(
      parts.every((v) => v.length >= count),
      'block',
    );
    const assignment = new Uint8Array(n * draws);
    const weight = indices(count, () => new Float64Array(n));
    let start = 0;
    const groups = parts.map((ids) => {
      const m = ids.length,
        share = m / n;
      const sizes = indices(count, (a) => floor((m + count - 1 - ((a - start + count) % count)) / count));
      for (let a = 0; a < count; a++) for (const i of ids) weight[a][i] = share / sizes[a];
      const keys = new Float64Array(m);
      for (let j = 0; j < draws; j++) {
        // Each 32-bit key and a 13-bit participant index fit exactly in
        // a double. Sorting typed numbers avoids per-draw object arrays.
        for (let k = 0; k < m; k++) {
          const i = ids[k];
          const rank = floor(T.uniform(seed, 8192 * j + slots[i], 19) * 4294967296);
          keys[k] = rank * 8192 + i;
        }
        keys.sort();
        for (let k = 0; k < m; k++) assignment[j * n + (keys[k] & 8191)] = (k + start) % count;
      }
      start = (start + m) % count;
      return { ids, share, sizes };
    });
    return { groups, assignment, normal, weight, scheme, count, seed, n };
  }
  function evaluate(plan, rows, protocol, sd = 0.6) {
    const { groups, assignment, normal, weight, count, n } = plan;
    const { mg, weeks } = protocol;
    check([10, 25].includes(mg) && n === rows.length, 'protocol');
    check(Number.isFinite(sd) && sd >= 0 && sd <= 2, 'sd');
    const doses = count === 3 ? [0, 10, 25] : [0, mg];
    const y = doses.map((m) =>
      rows.map(({ p }, i) => (weeks ? sd : 0) * normal[i] + T.response(p, m, weeks).deltaA1c),
    );
    const sums = doses.map(() => new Float64Array(draws));
    const weighted = y.map((list, k) => list.map((x, i) => x * weight[k][i]));
    for (let j = 0; j < draws; j++) {
      for (let i = 0; i < n; i++) {
        const a = assignment[j * n + i];
        sums[a][j] += weighted[a][i];
      }
    }
    function contrast(i, j) {
      const values = indices(draws, (k) => sums[i][k] - sums[j][k]);
      const sorted = values.slice().sort((a, b) => a - b);
      const paired = mean(y[i].map((x, k) => x - y[j][k]));
      let v = 0;
      for (const { ids, share, sizes } of groups) {
        const a = ids.map((k) => y[i][k]),
          b = ids.map((k) => y[j][k]);
        const varDiff = variance(a.map((x, k) => x - b[k]));
        v += share ** 2 * max(0, variance(a) / sizes[i] + variance(b) / sizes[j] - varDiff / ids.length);
      }
      return {
        paired,
        allocation_sd: sqrt(v),
        mean_draws: mean(values),
        p025_p50_p975: [0.025, 0.5, 0.975].map((z) => T.quantile(sorted, z)),
        positive: values.filter((x) => x > 0).length,
        values,
      };
    }
    const contrasts = {};
    for (let j = 0; j < count; j++)
      for (let i = j + 1; i < count; i++) contrasts[doses[i] + '-' + doses[j]] = contrast(i, j);
    function sample(draw) {
      check(Number.isInteger(draw) && draw >= 1 && draw <= draws, 'draw');
      const ix = draw - 1;
      const assigned = assignment.subarray(ix * n, (ix + 1) * n);
      const arms = {};
      doses.forEach((d, j) => {
        const row = { n: 0, mean_change_pp: sums[j][ix], age: 0, female: 0, bmi: 0, egfr: 0, a1c: 0, fpg: 0 };
        for (let i = 0; i < n; i++) {
          if (assigned[i] !== j) continue;
          row.n++;
          for (const k of ['age', 'female', 'bmi', 'egfr', 'a1c', 'fpg'])
            row[k] += weight[j][i] * rows[i].q[k];
        }
        arms[d] = row;
      });
      return {
        arms,
        assigned,
        estimates: Object.fromEntries(Object.entries(contrasts).map(([k, d]) => [k, d.values[ix]])),
      };
    }
    return { sample, contrasts, doses, y };
  }
  function csv(design, protocol, { count, scheme, sd, draw }) {
    const people = T.generate(design),
      rows = T.simulate(people, protocol).rows;
    const plan = layout(people, design.seed, count, scheme);
    const trial = evaluate(plan, rows, protocol, sd);
    const { assigned } = trial.sample(draw);
    const filter = T.screenMeta(design);
    const head =
      'synthetic_id,seed,arm_count,scheme,draw,background_sd_pp,weeks,assigned_mg,assigned_change_pp,stratum_weight,age_years,recorded_sex,us_survey_group,baseline_hba1c_pct,egfr_ml_min_1_73m2,bmi,baseline_fpg_mg_dl,background,smoking,random_effects,baseline_mode' +
      filter.keys;
    const lines = people.map((q, i) => {
      const j = assigned[i];
      return [
        'S' + String(q.id).padStart(4, '0'),
        design.seed,
        count,
        scheme,
        draw,
        protocol.weeks ? sd : 0,
        protocol.weeks,
        trial.doses[j],
        trial.y[j][i],
        plan.weight[j][i],
        q.age,
        q.female ? 'F' : 'M',
        T.groups[q.group],
        q.a1c,
        q.egfr,
        q.bmi,
        q.fpg,
        protocol.background,
        protocol.smoking,
        +protocol.variable,
        protocol.measured ? 'direct' : 'latent',
        ...filter.values,
      ]
        .map((x) => (typeof x === 'number' ? +x.toFixed(10) : x))
        .join(',');
    });
    return [head, ...lines].join('\n') + '\n';
  }
  S.TrialParallel = Object.freeze({ layout, evaluate, csv, draws });
})(globalThis.HWMStudio);
