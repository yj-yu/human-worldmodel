/* Optional local study. Prefix/suffix centered products keep each leave-one-
 * person-out fit independent of its test record, including its normalizers.
 * The caller receives aggregated coefficients and scores only. */
(function (S) {
  'use strict';
  const B = S.BloodResponse,
    D = S.BloodData;
  const { ids, methods, matrix, sum } = B;
  const bytes = 1 << 20,
    limit = 3000;
  const columns = ['person', ...[0, 30, 120].flatMap((t) => D.markers.map((k) => k + '_' + t))].join(',');
  function parse(text) {
    if (typeof text !== 'string' || text.length > bytes) throw new RangeError('size');
    const lines = text.trim().split(/\r?\n/);
    if (lines.shift()?.trim() !== columns) throw new RangeError('columns');
    if (lines.length < 3 || lines.length > limit) throw new RangeError('size');
    const seen = new Set();
    return lines.map((line) => {
      const values = line.split(',').map((u) => u.trim()),
        key = values.shift().toUpperCase();
      if (!/^[A-Z0-9_-]{1,40}$/.test(key) || seen.has(key)) throw new RangeError('person');
      seen.add(key);
      if (
        values.length !== 12 ||
        values.some((v) => !/^\d+(?:\.\d+)?$/.test(v) || !Number.isFinite(+v) || +v <= 0)
      )
        throw new RangeError('measure');
      const row = values.map((v) => Math.log(+v));
      const x = ids.map((i) => row[i + 4] - row[i]),
        y = ids.map((i) => row[i + 8] - row[i]);
      if ([...x, ...y].some((u) => Math.abs(u) > Math.log(1e4))) throw new RangeError('measure');
      return { x, y };
    });
  }
  function sample(test = false) {
    // Constructed examples for exercising the import. No source records.
    let seed = test ? 81844 : 37214;
    function noise() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2147483648 - 1;
    }
    const rows = [columns];
    for (let i = 1; i <= (test ? 36 : 48); i++) {
      const base = [92, 8, 2.9, 6].map((x) => x * Math.exp(noise() * 0.3));
      const early = [1.65, 7.8, 2.75, 0.78].map(
        (x, j) => Math.log(x) + noise() * [0.23, 0.75, 0.38, 0.41][j],
      );
      const late = [
        0.32 + 0.4 * (early[0] - 0.5),
        1.95 + 0.5 * (early[1] - 2),
        1.28 + 0.6 * (early[2] - 1),
        -0.5 + 0.7 * (early[3] + 0.25),
      ];
      const levels = [
        ...base,
        ...early.map((x, j) => base[j] * Math.exp(x)),
        ...late.map((x, j) => base[j] * Math.exp(x + noise() * [0.15, 0.45, 0.22, 0.29][j])),
      ];
      rows.push([(test ? 'test_' : 'demo_') + i, ...levels.map((x) => x.toFixed(4))].join(','));
    }
    return rows.join('\n') + '\n';
  }
  function item({ x, y }) {
    const zero = matrix(() => 0);
    return { n: 1, center: x, common: y, covX: zero, covXY: zero };
  }
  function merge(a, b) {
    if (!a) return b;
    if (!b) return a;
    const n = a.n + b.n,
      p = a.n / n,
      q = b.n / n;
    const dx = ids.map((i) => b.center[i] - a.center[i]);
    const dy = ids.map((i) => b.common[i] - a.common[i]);
    const center = ids.map((i) => a.center[i] + q * dx[i]);
    const common = ids.map((i) => a.common[i] + q * dy[i]);
    const combined = (k, d) => matrix((i, j) => p * a[k][i][j] + q * b[k][i][j] + p * q * dx[i] * d[j]);
    return { n, center, common, covX: combined('covX', dx), covXY: combined('covXY', dy) };
  }
  function quantiles(xs, ps) {
    xs.sort((a, b) => a - b);
    return ps.map((p) => {
      const h = p * (xs.length - 1),
        i = Math.floor(h);
      return xs[i] + (xs[Math.ceil(h)] - xs[i]) * (h - i);
    });
  }
  // Use the same held-out people for every subset. Each training fold
  // supplies 14 separate fits, plus the constant and the complete model.
  function summarize(errors) {
    const perMarker = errors.map((v) => sum(v.map(Math.abs)) / v.length);
    return { mae: [sum(perMarker) / 4, ...perMarker], errors: errors.map((e) => quantiles(e, [0.1, 0.9])) };
  }
  function score(rows, modelAt, partial) {
    const n = rows.length;
    const mae = Array.from({ length: 5 }, () => Object.fromEntries(methods.map((k) => [k, 0])));
    const errors = ids.map(() => []);
    const byMask = partial ? Array.from({ length: 15 }, () => ids.map(() => [])) : [];
    const better = { common: 0, carry: 0, own: 0 };
    for (let i = 0; i < n; i++) {
      const { model: fold, reduced } = modelAt(i);
      const { x, y } = rows[i],
        pred = B.predict(fold, x);
      byMask.forEach((outputs, mask) => {
        const prefix = ids.map((j) => (mask & (1 << j) ? x[j] : null));
        const q = B.observe({ model: fold, reduced }, prefix);
        for (const j of ids) outputs[j].push(y[j] - q.context[j]);
      });
      const loss = {};
      for (const method of methods) {
        const diff = ids.map((j) => y[j] - pred[method][j]);
        loss[method] = sum(diff.map(Math.abs)) / 4;
        mae[0][method] += loss[method] / n;
        for (const j of ids) {
          mae[j + 1][method] += Math.abs(diff[j]) / n;
          if (method === 'context') errors[j].push(diff[j]);
        }
      }
      for (const k of Object.keys(better)) if (loss.context < loss[k] - 1e-12) better[k]++;
    }
    const vs = Object.fromEntries(
      Object.entries(better).map(([k, v]) => [k, { better: v, change: mae[0].context - mae[0][k] }]),
    );
    const complete = summarize(errors);
    const subsets = partial ? [...byMask.map(summarize), complete] : undefined;
    return { mae, n, vs, errors: complete.errors, subsets };
  }
  function train(text, kind = 'local') {
    const rows = parse(text);
    const n = rows.length,
      suffix = Array(n + 1);
    for (let i = n - 1; i >= 0; i--) suffix[i] = merge(item(rows[i]), suffix[i + 1]);
    const model = B.fit(suffix[0]);
    let prefix = null;
    const { mae, vs, errors, subsets } = score(
      rows,
      (i) => {
        const stats = merge(prefix, suffix[i + 1]);
        prefix = merge(prefix, item(rows[i]));
        return { model: B.fit(stats), reduced: B.reductions(stats) };
      },
      true,
    );
    const percentiles = [0.05, 0.25, 0.5, 0.75, 0.95];
    const perInput = ids.map((j) =>
      quantiles(
        rows.map((r) => r.x[j]),
        percentiles,
      ),
    );
    const cuts = percentiles.map((_, i) => perInput.map((r) => r[i]));
    return {
      kind: kind === 'synthetic' ? 'synthetic' : 'local',
      model,
      cuts,
      errors,
      reduced: B.reductions(suffix[0]),
      subsets,
      scores: { primary: { mae, n, vs } },
    };
  }
  // Supplied rows are scored with a frozen fit. Keep no identifiers or raw errors.
  function assess(model, text, example = false, reduced) {
    const rows = parse(text);
    const { mae, n, vs, subsets } = score(rows, () => ({ model, reduced }), Boolean(reduced));
    const outside = rows.filter(({ x }) =>
      ids.some((i) => Math.abs(x[i] - model.center[i]) > 3 * model.scale[i] + 1e-12),
    ).length;
    return { mae, n, vs, outside, example, subsets };
  }
  function report(pack, test) {
    const rows = [
      [
        'model',
        'trained_n',
        'evaluation',
        'evaluated_n',
        'outlying_prefix_n',
        'load_g',
        'input_min',
        'target_min',
        'marker',
        ...methods.map((m) => m + '_mae_log'),
        'beat_common_n',
        'beat_carry_n',
        'beat_own_n',
      ],
    ];
    for (const [i, m] of ['joint', ...D.markers].entries()) {
      rows.push([
        pack.kind,
        pack.model.n,
        test.example ? 'synthetic' : 'file',
        test.n,
        test.outside,
        75,
        30,
        120,
        m,
        ...methods.map((k) => test.mae[i][k]),
        ...['common', 'carry', 'own'].map((k) => (i === 0 ? test.vs[k].better : '')),
      ]);
    }
    return rows.map((row) => row.join(',')).join('\n') + '\n';
  }
  // A separate export keeps full-panel comparisons backward compatible.
  function combinations(pack, test) {
    const rows = [
      [
        'model',
        'trained_n',
        'evaluation',
        'evaluated_n',
        'load_g',
        'input_min',
        'target_min',
        'observed_mask',
        'observed_markers',
        'target',
        'mae_log',
      ],
    ];
    for (const [label, n, subsets] of [
      ['leave_one_out', pack.model.n, pack.subsets],
      [test?.example ? 'synthetic' : 'file', test?.n, test?.subsets],
    ]) {
      if (!subsets) continue;
      subsets.forEach(({ mae }, mask) => {
        const markers = D.markers.filter((_, i) => mask & (1 << i)).join('|');
        ['joint', ...D.markers].forEach((target, i) => {
          rows.push([pack.kind, pack.model.n, label, n, 75, 30, 120, mask, markers, target, mae[i]]);
        });
      });
    }
    return rows.map((row) => row.join(',')).join('\n') + '\n';
  }
  S.BloodTrain = Object.freeze({ combinations, report, assess, columns, train, parse, sample, limit, bytes });
})(globalThis.HWMStudio);
