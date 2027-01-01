/* Mirror trials/intersections.py. All axes crossed on the same frozen people.
 * An input decomposition explains model differences only. No racial term. */
(function (S) {
  'use strict';
  const T = S.Trial;
  const axes = [['20-44', '45-64', '65-79'], ['F', 'M'], T.groups];
  const all = 'all/all/all';
  const metrics = ['deltaA1c', 'deltaFpg', 'auc'];
  const blocks = ['age_duration', 'bmi', 'egfr', 'fpg', 'effects', 'recorded_sex'];
  const zero = Object.freeze([0, 0, 0, 0, 0, 0]);
  const anchor = Object.freeze({ age: 60, duration: 5, bmi: 30, egfr: 90, fpg: 150, effects: zero });
  const columns = 18;
  function labels(q) {
    return [axes[0][q.age < 45 ? 0 : q.age < 65 ? 1 : 2], q.female ? 'F' : 'M', T.groups[q.group]];
  }
  function expand(row) {
    let result = [''];
    for (const key of row) {
      result = result.flatMap((p) => key.map((k) => (p ? p + '/' + k : k)));
    }
    return result;
  }
  const keys = expand(axes.map((axis) => ['all', ...axis]));
  function partition(rows) {
    const table = new Map(keys.map((k) => [k, []]));
    rows.forEach(({ q }, i) => {
      for (const k of expand(labels(q).map((v) => ['all', v]))) table.get(k).push(i);
    });
    return table;
  }
  function measure(rows, table, metric) {
    if (!metrics.includes(metric)) throw RangeError('metric');
    const sorted = new Map();
    const value = (i) => rows[i].y[metric];
    for (const [key, ids] of table) {
      const n = ids.length;
      if (!n) continue;
      const order = ids.slice().sort((a, b) => value(a) - value(b) || a - b);
      const v = order.map(value);
      const avg = ids.reduce((z, i) => z + value(i), 0) / n;
      const q = (p) => T.quantile(v, p);
      const at = (p) => order[Math.round(p * (n - 1))];
      sorted.set(key, { key, n, order, avg, p10: q(0.1), median: q(0.5), p90: q(0.9), at });
    }
    return sorted;
  }
  // A six-block game. A missing sex block means 50:50 averaging of
  // endpoints, not a made-up sex value. Each coalition reuses the same
  // random effects for both sexes. Accumulate all three metrics together.
  const edges = blocks.map((_, j) => {
    let pairs = [];
    for (let bits = 0; bits < 64; ++bits) {
      if (bits & (1 << j)) continue;
      const count = bits.toString(2).split('1').length - 1;
      pairs.push([bits * 3, (bits | (1 << j)) * 3, 1 / (6 * [1, 5, 10, 10, 5, 1][count])]);
    }
    return pairs;
  });
  function effects(q, cfg) {
    T.parameters(q, cfg);
    const y = new Float64Array(64 * 3);
    const x = { ...q };
    function run(female) {
      x.female = female;
      return T.response(T.parameters(x, cfg), cfg.mg, cfg.weeks);
    }
    for (let i = 0; i < 32; ++i) {
      x.age = i & 1 ? q.age : anchor.age;
      x.duration = i & 1 ? q.duration : anchor.duration;
      x.bmi = i & 2 ? q.bmi : anchor.bmi;
      x.egfr = i & 4 ? q.egfr : anchor.egfr;
      x.fpg = i & 8 ? q.fpg : anchor.fpg;
      x.effects = i & 16 ? q.effects : zero;
      const male = run(false),
        female = run(true);
      for (let j = 0; j < 3; j++) {
        const k = metrics[j];
        y[3 * i + j] = 0.5 * (male[k] + female[k]);
        y[3 * (i + 32) + j] = (q.female ? female : male)[k];
      }
    }
    const out = new Float64Array(columns);
    edges.forEach((pairs, j) => {
      for (const [a, b, w] of pairs) for (let k = 0; k < 3; k++) out[j * 3 + k] += w * (y[b + k] - y[a + k]);
    });
    return out;
  }
  function computation(rows, protocol = {}) {
    const cfg = { ...T.standard, ...protocol };
    const parts = [];
    return {
      get done() {
        return parts.length === rows.length;
      },
      get count() {
        return parts.length;
      },
      advance(n = 1) {
        const stop = Math.min(parts.length + n, rows.length);
        while (parts.length < stop) parts.push(effects(rows[parts.length].q, cfg));
      },
      averages(table) {
        if (parts.length !== rows.length) throw Error('incomplete');
        const out = new Map();
        for (const [key, ids] of table) {
          if (!ids.length) continue;
          const sum = new Float64Array(columns);
          for (const i of ids) for (let j = 0; j < columns; ++j) sum[j] += parts[i][j];
          out.set(
            key,
            sum.map((v) => v / ids.length),
          );
        }
        return out;
      },
    };
  }
  function gap(means, metric, a, b) {
    const k = metrics.indexOf(metric);
    if (k < 0 || !means.has(a) || !means.has(b)) throw RangeError('contrast');
    return blocks.map((_, i) => means.get(a)[i * 3 + k] - means.get(b)[i * 3 + k]);
  }
  function support(key) {
    return ['exam', 'fasting'].map((k) => key === all || S.TrialData.cells[k].retained.includes(key));
  }
  function csv(data, means, metric, ref, design, cfg) {
    const screen = T.screenMeta(design);
    const m = ['delta_hba1c_pp', 'delta_fpg_mg_dl', 'auc_ss_ng_h_ml'][metrics.indexOf(metric)];
    const head = [
      'age_band',
      'recorded_sex',
      'us_survey_group',
      'n',
      'metric',
      'mean',
      'p10',
      'median',
      'p90',
      'reference',
      'reference_n',
      'reference_mean',
      'gap',
      ...blocks.map((k) => 'part_' + k),
      'exam_sample_supported',
      'fasting_sample_supported',
      'seed',
      'enrolled',
      'study_mg',
      'weeks',
      'background',
      'smoking',
      'random_effects',
      'baseline_mode',
      'generator',
      'age_min',
      'age_max',
      'female_share',
      ...T.groups.map((k) => 'weight_' + k),
    ];
    const r = data.get(ref);
    const pool = { ...T.defaults, ...design };
    const weights =
      typeof pool.mix === 'string'
        ? T.groups.map((k) => +(k === pool.mix))
        : pool.mix || T.groups.map(() => '');
    const lines = keys.map((k) => {
      const a = data.get(k);
      const diff = a ? [a.avg - r.avg, ...gap(means, metric, k, ref)] : Array(7).fill('');
      // ISO-like age bands can be parsed as dates in spreadsheets.
      return [
        k.split('/')[0].replace('-', '_'),
        ...k.split('/').slice(1),
        a?.n ?? 0,
        m,
        a?.avg,
        a?.p10,
        a?.median,
        a?.p90,
        ref,
        r.n,
        r.avg,
        ...diff,
        ...support(k).map(Number),
        pool.seed,
        data.get(all).n,
        cfg.mg,
        cfg.weeks,
        cfg.background,
        cfg.smoking,
        +cfg.variable,
        cfg.measured ? 'direct' : 'latent',
        pool.mode,
        pool.low,
        pool.high,
        pool.femaleShare ?? '',
        ...weights,
        ...screen.values,
      ]
        .map((x) => (typeof x === 'number' ? +x.toFixed(10) : x))
        .join(',');
    });
    return [head.join(',') + screen.keys, ...lines].join('\n') + '\n';
  }
  S.TrialCells = Object.freeze({
    axes,
    keys,
    metrics,
    all,
    blocks,
    labels,
    partition,
    measure,
    effects,
    computation,
    support,
    gap,
    csv,
  });
})(globalThis.HWMStudio);
