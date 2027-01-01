/* Study summaries only. Forecast paths are functions of the conditioning
 * readings. Score them against the held points only after propagation. */
(function (S) {
  'use strict';
  const D = S.ExposureResponseData,
    A = D.audit,
    R = S.ExposureResponse;
  const { mean, mae } = R;
  const { exp, cos, sin, sqrt, min, max } = Math;
  const keys = Object.keys,
    entries = Object.entries;
  const map = (obj, fn) => Object.fromEntries(entries(obj).map(([k, v]) => [k, fn(v, k)]));
  function pick(records, key) {
    if (!Object.hasOwn(records, key)) throw new RangeError('Unknown glucose group');
    return records[key];
  }
  function physical(early, length) {
    if (early.length !== length || !early.every((v) => Number.isFinite(v) && v > 0))
      throw new RangeError('Check conditioning window');
  }
  // All three fitted return dynamics are underdamped. These are exact
  // observations of the linear propagator, not time-stepping or a fit.
  function returned(early) {
    physical(early, 5);
    const [g, , a, b, c] = early,
      x = c - g;
    const paths = map(A.dynamics, ({ omega, zeta, eta }) => {
      if (!(0 < zeta && zeta < 1 && omega > 0)) throw new RangeError('Check archived damping');
      const p = omega * zeta,
        q = omega * sqrt(1 - zeta ** 2);
      const v = 2 * (c - b) + eta * (c - 2 * b + a);
      return (t) => g + exp(-p * t) * (x * cos(q * t) + ((v + p * x) / q) * sin(q * t));
    });
    paths.straight = (t) => c - (t * x) / 2;
    paths.slope = (t) => c + 2 * t * (c - b);
    return map(paths, (fn) => D.times.map((t) => (t < 120 ? null : fn((t - 120) / 60))));
  }
  function beforeAfter(early, fit) {
    const previous = R.comparator(early, fit);
    return {
      ...returned(early),
      ...map(previous, (rows) => D.times.map((t) => (t < 120 ? null : rows[t].glucose))),
    };
  }
  function update(early, gain = null) {
    physical(early, 3);
    if (gain !== null && !(Number.isFinite(gain) && gain >= 0 && gain <= 1.5))
      throw new RangeError('Expected 0–150%');
    const [first, start, reading] = early;
    const ref = (t) => start + ((first - start) * (t - 120)) / 120;
    const delta = reading - ref(150);
    const shifted = (w) => [
      null,
      null,
      ...A.updateTimes.slice(2).map((t, j) => ref(t) + delta * (Array.isArray(w) ? w[max(0, j - 1)] : w)),
    ];
    const fromReading = (v) => [null, null, ...A.updateTimes.slice(2).map((t) => reading + v * (t - 150))];
    const paths = {
      offset: shifted(1),
      straight: [null, ...A.updateTimes.slice(1).map(ref)],
      restart: fromReading((first - reading) / 90),
      hold: fromReading(0),
      slope: fromReading((reading - start) / 30),
      ridge: shifted(A.gain),
      half: shifted(0.5),
      extra: shifted(1.25),
      scaled: shifted(min(1, max(0, (start - first) / 100))),
    };
    if (gain !== null) paths.custom = shifted(gain);
    return { paths, delta };
  }
  function score(y, paths, cut) {
    return map(paths, (path) => {
      const errors = path.map((v, i) => (i <= cut ? null : v - y[i]));
      const test = errors.slice(cut + 1);
      if (!test.every(Number.isFinite)) throw new RangeError('Missing forecast');
      return { errors, mae: mae(test), bias: mean(test) };
    });
  }
  function unit(name, study, y, paths, cut) {
    return { name, study, y, paths, scores: score(y, paths, cut) };
  }
  function contrast(name, parts) {
    const first = parts[0],
      cut = 4;
    if (!parts.every((u) => u.study === first.study) || ![2, 4].includes(parts.length))
      throw new RangeError('Check contrast');
    const combine = (f) =>
      f(first).map((v, i) =>
        v == null ? null : parts.reduce((acc, p, j) => acc + (j % 2 === 0 ? 1 : -1) * f(p)[i], 0),
      );
    const diff = combine((p) => p.y);
    const paths = map(first.paths, (_, m) => combine((p) => p.paths[m]));
    return { ...unit(name, first.study, diff, paths, cut), parts };
  }
  // Neither six visits in a study nor two measurements of an outcome
  // are six or two independent publications.
  function pool(rows) {
    const values = Object.values(rows);
    const blocks = [...new Set(values.map((r) => r.study))].map((s) => values.filter((r) => r.study === s));
    return map(values[0].scores, (_, m) =>
      mean(blocks.map((block) => mean(block.map((r) => r.scores[m].mae)))),
    );
  }
  function changes() {
    const arms = map(A.arms, ({ y, study, fit }, k) => unit(k, study, y, beforeAfter(y.slice(0, 5), fit), 4));
    const diff = (names, k) =>
      contrast(
        k,
        names.map((id) => arms[id]),
      );
    const pairs = map(A.pairs, diff),
      parallel = map(A.contrasts, diff);
    const summary = { level: pool(arms), change: pool(pairs), parallel: pool(parallel) };
    return { mode: 'change', times: D.times, cut: 4, arms, pairs, parallel, summary };
  }
  function updates(gain = null) {
    const groups = map(A.groups, ({ y, study, margin }, k) => {
      const { paths, delta } = update(y.slice(0, 3), gain);
      return { ...unit(k, study, y, paths, 2), delta, margin };
    });
    return { mode: 'update', times: A.updateTimes, cut: 2, groups, summary: pool(groups), gain };
  }
  function choose(bank, id) {
    return pick(bank.mode === 'change' ? bank.pairs : bank.groups, id);
  }
  function history(row, i) {
    if (i < 3 || i > 4) return null;
    const point = row.paths.offset[i];
    return [point - A.history[1][i - 3], point - A.history[0][i - 3]];
  }
  function exportCsv(bank) {
    const staged = bank.mode === 'change';
    const rows = [
      [
        'archive',
        'task',
        'publication',
        'series',
        'model',
        'minute',
        'role',
        'observed_mg_dl',
        'calculated_mg_dl',
        'residual_mg_dl',
        'curve_mae_mg_dl',
        'publication_weighted_mae_mg_dl',
        'custom_gain',
        'past_low_mg_dl',
        'past_high_mg_dl',
      ],
    ];
    function add(task, records, summary) {
      for (const z of Object.values(records))
        for (const [m, path] of entries(z.paths)) {
          const { errors, mae: loss } = z.scores[m];
          bank.times.forEach((t, i) => {
            const held = i > bank.cut;
            const bounds = !staged && m === 'offset' ? history(z, i) : null;
            const earlyRole = staged ? 'early' : m === 'straight' && i === 2 ? 'unused' : 'early';
            rows.push([
              A.locks[staged ? 0 : 1],
              task,
              z.study,
              z.name,
              m,
              t,
              held ? 'test' : earlyRole,
              z.y[i],
              held ? path[i] : null,
              errors[i],
              loss,
              summary[m],
              m === 'custom' ? bank.gain : null,
              ...(bounds || [null, null]),
            ]);
          });
        }
    }
    if (staged) {
      add('level', bank.arms, bank.summary.level);
      add('change', bank.pairs, bank.summary.change);
      add('difference_of_changes', bank.parallel, bank.summary.parallel);
    } else add('update', bank.groups, bank.summary);
    return R.csv(rows);
  }
  S.ExposureAudit = Object.freeze({
    beforeAfter,
    returned,
    update,
    changes,
    updates,
    choose,
    history,
    exportCsv,
  });
})(globalThis.HWMStudio);
