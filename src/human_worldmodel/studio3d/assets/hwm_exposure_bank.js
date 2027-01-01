/* Condition a finite set of mass-conserving impulse responses. Only
 * prefix observations enter update(). Scoring consumes a separate object.
 * Group means in ng/mL. No participant-level parameter estimates. */
(function (S) {
  'use strict';
  const F = S.ExposureFlow,
    D = S.ExposureData,
    T = D.circuits,
    nodes = [
      [-Math.sqrt(3), 1 / 6],
      [0, 2 / 3],
      [Math.sqrt(3), 1 / 6],
    ];
  function* support(meal) {
    const records = Object.entries(T.profiles).filter(([, v]) => v.meal === meal);
    if (!records.length) throw new RangeError('Unknown formulation');
    const sd = T.log_sd;
    for (const [key, record] of records) {
      const p = record.pk,
        u = F.circuit(p);
      for (const [x, a] of nodes)
        for (const [y, b] of nodes)
          for (const [z, c] of nodes)
            for (const [w, d] of nodes) {
              const speed = Math.exp(sd.tempo * z),
                gain = Math.exp(sd.exposure * w);
              const adjusted = {
                ...p,
                ka: p.ka * speed * Math.exp(sd.input * x),
                transit: p.transit * speed * Math.exp(sd.arrival * y),
                scale: p.scale / (gain * speed),
                slow: p.slow / (gain * speed),
                ps: p.ps / gain,
              };
              const pk = F.convert(adjusted, u.cr / gain, u.ch / gain, u.F);
              yield { key, pk, weight: (a * b * c * d) / records.length };
            }
    }
  }
  function* prepare(meal, mg, events = 1) {
    if (![10, 25].includes(mg) || ![1, 5].includes(events)) throw new RangeError('Unknown protocol');
    const grid = Array.from({ length: 97 }, (_, i) => i * 0.25);
    // All plotted post-origin draws have their exact nominal positions.
    // Extra early time marks are inserted with the same continuous solver.
    const time = [...grid, 0.33, 0.67].sort((a, b) => a - b);
    const index = T.reveal.map((t) => time.indexOf(t));
    const paths = [];
    const count = meal === 'fast' ? 243 : 162;
    for (const { key, weight, pk } of support(meal)) {
      const f = F.system(pk),
        k = 1000 / f.cap.vein;
      let row = F.days(f, events, mg);
      const initial = F.area(f, row);
      const step = F.transition(f, 0.25);
      const states = [],
        plasma = [],
        area = [];
      for (let i = 0; i < grid.length; i++) {
        if (i) row = F.advance(row, step);
        states.push(row);
        if (i === 1 || i === 2) states.push(F.advance(row, F.transition(f, i === 1 ? 0.08 : 0.17)));
      }
      for (const state of states) {
        plasma.push(state[F.id.vein] * k);
        area.push(F.area(f, state) - initial);
      }
      paths.push({ states, plasma, area, key, weight });
      yield paths.length / count;
    }
    return { paths, time, index, meal, mg, events };
  }
  function build(...args) {
    const iter = prepare(...args);
    for (;;) {
      const result = iter.next();
      if (result.done) return result.value;
    }
  }
  const weights = (bank, history) => {
    if (!Array.isArray(history) || history.length > 3) throw new RangeError('Unsupported prefix');
    for (const x of history) F.valid(x, 0.001, 5000);
    const ll = bank.paths.map(({ plasma }) =>
      history.reduce((sum, y, j) => {
        const r = Math.log(y / plasma[bank.index[j]]) / T.observation[j];
        return sum - 0.5 * r * r;
      }, 0),
    );
    const best = Math.max(...ll);
    const w = bank.paths.map((q, j) => Math.exp(ll[j] - best) * q.weight);
    const total = w.reduce((s, x) => s + x, 0);
    return { w: w.map((x) => x / total), best };
  };
  function update(bank, history = []) {
    const { w, best } = weights(bank, history);
    const { paths, time, mg, events, meal } = bank;
    const fields = {};
    let residual = 0;
    for (let i = 0; i < w.length; i++) fields[paths[i].key] = (fields[paths[i].key] || 0) + w[i];
    const rows = time.map((hour, j) => {
      const states = new Float64Array(F.n);
      let plasma = 0,
        prior = 0,
        area = 0;
      for (let i = 0; i < w.length; i++) {
        const q = paths[i],
          x = q.states[j];
        plasma += w[i] * q.plasma[j];
        prior += q.weight * q.plasma[j];
        area += w[i] * q.area[j];
        for (let k = 0; k < x.length; k++) states[k] += x[k] * w[i];
      }
      residual = Math.max(residual, Math.abs(states.reduce((s, x) => s + x, 0) - mg * events));
      const order = paths.map((_, i) => i).sort((a, b) => paths[a].plasma[j] - paths[b].plasma[j]);
      const quantile = (alpha) => {
        let s = 0;
        for (const i of order) {
          s += w[i];
          if (s >= alpha) return paths[i].plasma[j];
        }
        return paths[order.at(-1)].plasma[j];
      };
      return {
        hour,
        plasma,
        prior,
        area,
        low: quantile(0.05),
        high: quantile(0.95),
        muscle: F.mass(states, 'muscle'),
        fat: F.mass(states, 'fat', true),
      };
    });
    if (!(residual < 1e-7)) throw new Error('Conditional balance');
    return {
      rows,
      history: history.slice(),
      origin: T.reveal[history.length - 1] ?? 0,
      effective: 1 / w.reduce((s, x) => s + x * x, 0),
      best,
      residual,
      fields,
      mg,
      events,
      meal,
    };
  }
  function prefix(trial, count) {
    if (![0, 1, 2, 3].includes(count)) throw new RangeError('Unknown prefix');
    return T.reveal.slice(0, count).map((t) => trial.observed[trial.time.indexOf(t)]);
  }
  function score(trial, forecast) {
    const { rows, origin } = forecast;
    const expected = prefix(trial, forecast.history.length);
    if (
      trial.meal !== forecast.meal ||
      trial.mg !== forecast.mg ||
      trial.events !== forecast.events ||
      expected.some((v, i) => v !== forecast.history[i])
    )
      return null;
    const pairs = [];
    trial.time.forEach((t, i) => {
      if (t <= origin || t > 24) return;
      const row = rows.find((r) => r.hour === t);
      if (!row) throw new RangeError('Missing study mark');
      const y = trial.observed[i];
      pairs.push({
        hour: t,
        y,
        prior: row.prior - y,
        difference: row.plasma - y,
        inside: y >= row.low && y <= row.high,
      });
    });
    const n = pairs.length,
      peak = Math.max(...trial.observed);
    const mean = (k) => pairs.reduce((s, r) => s + Math.abs(r[k]), 0) / n;
    return {
      n,
      inside: pairs.filter((r) => r.inside).length,
      mae: mean('difference'),
      prior: mean('prior') / peak,
      normalized: mean('difference') / peak,
      pairs,
    };
  }
  function csv(result) {
    const keys = S.Exposure.ledger;
    const columns = [
      'hour',
      'venous_plasma_ng_ml',
      'prior_ng_ml',
      'p05_ng_ml',
      'p95_ng_ml',
      'interval_auc_ng_h_ml',
      ...keys.map((k) => k + '_A_mg'),
      ...keys.map((k) => k + '_B_mg'),
    ];
    return (
      [
        columns.join(','),
        ...result.rows
          .filter((r) => r.hour >= result.origin)
          .map((r) =>
            [
              r.hour,
              r.plasma,
              r.prior,
              r.low,
              r.high,
              r.area,
              ...keys.map((k) => r.muscle[k]),
              ...keys.map((k) => r.fat[k]),
            ].join(','),
          ),
      ].join('\n') + '\n'
    );
  }
  S.ExposureBank = Object.freeze({ support, prepare, build, weights, update, prefix, score, csv });
})(globalThis.HWMStudio);
