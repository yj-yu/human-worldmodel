/* A liquid research visit independent of the current body. The measured
 * 75 g challenges enter only as optional plot points and held-out scores.
 * F and S always start from empty stores and see the exact same inputs. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    db = S.LiquidData;
  const indices = (n) => Array.from({ length: n }, (_, i) => i);
  const times = Object.freeze([...db.minutes]);
  const scales = Object.freeze(indices(96).map((i) => (30 + i) / 100));
  const values = Object.freeze(indices(18).map((i) => (15 + 5 * i) / 1000));
  const fixed = (q) => {
    if (!Number.isFinite(q) || q < 0.3 || q > 1.25) throw new RangeError('scale');
    return { a: 0.078 * q, b: 0.06 * q, q };
  };
  const grid = Object.freeze(
    [...scales.map(fixed), ...values.flatMap((a, i) => values.slice(0, i + 1).map((b) => ({ a, b })))].map((r) =>
      Object.freeze(r),
    ),
  );
  function profile(group) {
    if (!['first', 'second'].includes(group)) throw new RangeError('group');
    const { age, height, mass } = db[group].profile;
    return { age, height, mass, glucose: 90 };
  }
  const schedule = (amount) => [{ at: 0, amount, duration: 2 }];
  function check(drinks, capacity = 4) {
    if (
      !Array.isArray(drinks) ||
      !drinks.length ||
      drinks.some((e) => !e || ![e.at, e.amount, e.duration].every(Number.isFinite) || !e.duration)
    )
      throw new RangeError('schedule');
    const list = D.check(
      drinks.map(({ at, amount, duration }) => D.makeEvent('meal', at, { amount, duration, drinkRate: capacity })),
    );
    if (list.reduce((n, e) => n + e.amount, 0) > 360 + 1e-9) throw new RangeError('amount');
    return list;
  }
  function run(group, drinks, capacity) {
    const events = check(drinks, capacity),
      end = Math.max(...events.map((e) => e.at + e.duration));
    const n = Math.min(1440, Math.max(180, end + 60));
    return { person: profile(group), n, start: 480, events };
  }
  function visit(group, drinks, capacity, rates, through = 0) {
    if (!Number.isInteger(through) || through < 0 || through > 1440) throw new RangeError('time');
    const args = run(group, drinks, capacity),
      { a, b } = rates;
    args.n = Math.max(args.n, through);
    if (a < b) throw new RangeError('order');
    const dose =
      args.events.length === 1 && args.events[0].at === 0 && args.events[0].duration === 2
        ? args.events[0].amount
        : null;
    const arms = [
      [a, b],
      [b, a],
    ].map(([gastric, intestinal]) => {
      const { mass, data } = D.liquidTransport(args, gastric, intestinal);
      const delta = (key) => Float64Array.from(data[key], (v) => v - data[key][0]);
      return { gastric, intestinal, ...mass, glucose: delta('glucose'), insulin: delta('insulin') };
    });
    return {
      group,
      capacity,
      args,
      dose,
      n: args.n,
      total: args.events.reduce((sum, e) => sum + e.amount, 0),
      arms,
    };
  }
  const errors = (pair, f) => pair.reduce((sum, v, i) => sum + f(v, i), 0) / pair.length;
  function readings(values) {
    if (
      !Array.isArray(values) ||
      values.length !== times.length ||
      !Array.from(values).every((v) => Number.isFinite(v) && Math.abs(v) <= 1000)
    )
      throw new RangeError('seven measurements');
    return values;
  }
  function targets(group) {
    const curves = run(group, schedule(10), 4);
    return function compute(index) {
      const { a, b } = grid[index];
      const g = D.liquidTransport(curves, a, b).data.glucose;
      return times.map((t) => g[t] - g[0]);
    };
  }
  function fit(candidates, changes) {
    readings(changes);
    if (!Array.isArray(candidates) || candidates.length !== grid.length) throw new RangeError('candidates');
    const mse = Array.from(candidates, (p) => errors(readings(p), (v, i) => (v - changes[i]) ** 2));
    const min = (from, to) => {
      const lowest = Math.min(...mse.slice(from, to));
      const i = mse.findIndex((v, i) => i >= from && i < to && v <= lowest + 1e-10);
      return { ...grid[i], rmse: Math.sqrt(mse[i]) };
    };
    return { fixed: min(0, scales.length), free: min(scales.length, grid.length), rmse: mse.map(Math.sqrt) };
  }
  function choose(group, rates, changes) {
    readings(changes);
    const { arms } = visit(group, schedule(25), 4, rates);
    const [f, s] = arms.map((arm) => errors(times, (t, i) => Math.abs(arm.glucose[t] - changes[i])));
    return { f, s, order: Math.abs(f - s) <= 1e-9 ? 'tie' : f < s ? 'F' : 'S' };
  }
  function observed(x, key) {
    if (!['glucose', 'insulin'].includes(key) || ![10, 25, 75].includes(x.dose)) return null;
    return db[x.group][key][x.dose];
  }
  const gap = (x, key) => Math.max(...Array.from(x.arms[0][key], (v, i) => Math.abs(v - x.arms[1][key][i])));
  function cells(fit) {
    // At the training load neither order saturates. The other half of the
    // matrix is a reflection. Never reflect a capped challenge this way.
    return values.map((a, i) =>
      values.map((b, j) => {
        const fast = Math.max(i, j),
          slow = Math.min(i, j);
        const k = scales.length + (fast * (fast + 1)) / 2 + slow;
        return { a, b, rmse: fit.rmse[k] };
      }),
    );
  }
  function forecast(x, order, key) {
    if (!['F', 'S', 'tie'].includes(order) || !['glucose', 'insulin'].includes(key))
      throw new RangeError('forecast');
    if (order !== 'tie') return x.arms[order === 'F' ? 0 : 1][key].slice();
    return Float64Array.from(x.arms[0][key], (v, i) => (v + x.arms[1][key][i]) / 2);
  }
  function records(x, choice = null) {
    const { n, arms, args, capacity } = x;
    const columns = [
      'minute',
      'arm',
      'body_mass_kg',
      'start_minute',
      'fasting_glucose_mg_dl',
      'initial_insulin_uU_ml',
      'cap_kcal_min',
      'gastric_per_min',
      'intestinal_per_min',
      'input_previous_min_g',
      'consumed_g',
      'gastric_g',
      'intestinal_g',
      'uptake_cumulative_g',
      'systemic_g_min',
      'glucose_change_mg_dl',
      'insulin_change_uU_ml',
      ...(choice ? ['selected_order', 'selected_glucose_change_mg_dl', 'selected_insulin_change_uU_ml'] : []),
    ];
    const chosen = choice ? ['glucose', 'insulin'].map((k) => forecast(x, choice, k)) : null;
    const rows = [columns.join(',')];
    for (let m = 0; m <= n; m++)
      arms.forEach((v, i) => {
        const input = m === 0 ? 0 : v.consumed[m] - v.consumed[m - 1];
        rows.push(
          [
            m,
            i ? 'S' : 'F',
            args.person.mass,
            args.start,
            args.person.glucose,
            6.5,
            capacity,
            v.gastric,
            v.intestinal,
            input,
            v.consumed[m],
            v.stomach[m],
            v.intestine[m],
            v.absorbed[m],
            v.systemicRate[m],
            v.glucose[m],
            v.insulin[m],
            ...(chosen ? [choice, chosen[0][m], chosen[1][m]] : []),
          ]
            .map((v) => (typeof v === 'number' ? Number(v.toFixed(10)) : v))
            .join(','),
        );
      });
    return rows.join('\r\n') + '\r\n';
  }
  S.Liquid = Object.freeze({
    times,
    scales,
    values,
    fixed,
    grid,
    schedule,
    check,
    visit,
    targets,
    fit,
    choose,
    observed,
    gap,
    cells,
    forecast,
    records,
  });
})(globalThis.HWMStudio);
