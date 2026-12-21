/* Synthetic body -> frozen forecast + arrivals. The conditioned model has
 * no access to physiology after the chosen cutoff. No measurements or
 * conditioned values flow back into the body or its urine calculation. */
(function (S) {
  'use strict';
  const R = S.Rollout,
    L = S.WorldRollout,
    M = S.Condition;
  const check = (ok, k) => {
    if (!ok) throw new RangeError(k);
  };
  const masks = ['both', 'glucose', 'pulse', 'last'];
  function request(input) {
    if (typeof input !== 'string' || input.length > S.ScenarioPrompt.MAX_LENGTH) return null;
    const prefix =
      /^(?:예측\s*(?:범위|구간)|경로\s*갱신|forecast (?:range|intervals)|trajectory update)(?:[\s,:.?!]+|$)/iu;
    const text = input.normalize('NFKC').trim();
    return prefix.test(text)
      ? { dose: true, condition: true, text: text.replace(prefix, '').trim(), source: input }
      : null;
  }
  function start(run, at, policy) {
    check(Number.isInteger(at) && at >= 0 && at + 60 <= run.n, 'time');
    check(['index', 'recorded'].includes(policy), 'policy');
    const clock = (run.start + at) % 1440;
    const history = L.simulated(run, at);
    const { past, future: logged } = L.actions(run.events, at);
    check(logged[0].meal, 'meal');
    const future =
      policy === 'recorded'
        ? logged
        : logged.map((b, i) =>
            i === 0
              ? {
                  meal: true,
                  carb: b.carb,
                  fat: b.fat,
                  protein: b.protein,
                  activity_known: false,
                  sleep_known: false,
                }
              : { meals_known: false, dose_known: false, activity_known: false, sleep_known: false },
          );
    const first = R.forecast(R.prime(clock, history, past), future).values;
    const limit = Math.min(24, Math.floor((run.n - at) / 5));
    return { at, clock, history, past, future, first, policy, limit };
  }
  function allowed(index, n, mode) {
    return (
      index < n * 2 &&
      (mode !== 'last' || index >= n * 2 - 2) &&
      (mode !== 'glucose' || index % 2 === 0) &&
      (mode !== 'pulse' || index % 2 === 1)
    );
  }
  function arrive(run, at, n) {
    check(Number.isInteger(n) && n >= 0 && n <= 6, 'time');
    return n ? L.simulated(run, at + n * 5).slice(-n) : [];
  }
  function update(base, arrivals, mode, seed, extra = null) {
    const later = S.PulseWidth.extra(mode);
    check(masks.includes(mode) || later, 'mask');
    check(Array.isArray(arrivals) && arrivals.length <= 6, 'window');
    if (later)
      check(
        arrivals.length === 6 &&
          Array.isArray(extra) &&
          extra.length === 2 &&
          Number.isFinite(extra[1]) &&
          (mode === 'extra_pulse' ? extra[0] === null : Number.isFinite(extra[0])),
        'extra',
      );
    else check(extra === null, 'extra');
    const n = later ? 9 : arrivals.length;
    const early = Array.from({ length: 6 }, (_, i) =>
      [0, 1].map((j) => {
        if (!allowed(2 * i + j, n, mode)) return null;
        check(Array.isArray(arrivals[i]) && arrivals[i].length === 2, 'pair');
        const v = arrivals[i][j];
        check(v === null || Number.isFinite(v), 'reading');
        return v;
      }),
    );
    if (later) early.push([null, null], [null, null], extra.slice());
    const { at, clock, history, past, future, first, policy, limit } = base;
    const result = M.forecast(policy, first, early, M.noise(seed));
    const rerun = R.forecast(
      R.prime(clock + 5 * n, history.slice(n).concat(early.slice(0, n)), past.slice(n).concat(future.slice(0, n))),
      future.slice(n),
    ).values;
    const { updated, prior, draws } = result;
    const outside = L.outsideChannels(
      history,
      ...[first, prior.mean, updated.low, updated.high, ...draws].map((v) => v.slice(n, limit)),
      rerun.slice(0, limit - n),
    );
    const observed = early.flat().some((v, i) => v !== null && (v < (i % 2 ? 35 : 40) || v > (i % 2 ? 220 : 400)));
    const out = outside.length > 0 || observed;
    return { ...result, first, early, rerun, n, seed, mode, policy, limit, at, clock, out };
  }
  // Public references exist only for the exact reveal designs listed in
  // CONDITION_PROTOCOL.md. Do not relabel a masked experiment after edits.
  function design(result, manual = false) {
    if (!result.n || !result.used) return 'prior';
    if (manual) return null;
    if (result.n === 6 || result.n === 9) return result.mode;
    return result.n === 3 && result.mode === 'both' ? 'first15' : null;
  }
  function csv(r, g, manual) {
    check(Number.isFinite(g) && g > 0, 'grams');
    const header = [
      'origin_min_of_day',
      'carb_g',
      'policy',
      'reveal_min',
      'mask',
      'inputs',
      'observations',
      'seed',
      'end_min',
      'sensor',
      'unit',
      'first_gru',
      'rerun_gru',
      'prior_mean',
      'prior_p05',
      'prior_p95',
      'updated_mean',
      'pointwise_p05',
      'pointwise_p95',
      ...r.draws.map((_, i) => 'path_' + (i + 1)),
    ];
    const rows = [header.join(',')];
    for (let i = r.n; i < r.limit; i++)
      for (let j = 0; j < 2; j++) {
        const values = [
          r.first[i][j],
          r.rerun[i - r.n][j],
          ...[r.prior, r.updated].flatMap((v) => [v.mean[i][j], v.low[i][j], v.high[i][j]]),
          ...r.draws.map((v) => v[i][j]),
        ];
        rows.push(
          [
            r.clock,
            g,
            r.policy,
            r.n * 5,
            r.mode,
            manual ? 'edited_synthetic' : 'synthetic',
            r.used,
            r.seed,
            5 * (i + 1),
            j ? 'pulse' : 'glucose',
            j ? 'bpm' : 'mg/dL',
            ...values.map((v) => v.toFixed(6)),
          ].join(','),
        );
      }
    return rows.join('\r\n') + '\r\n';
  }
  // Only forecasts past the reveal are allowed into playback. A prior
  // cell conditioned on itself would otherwise expose the input reading.
  function receipt(r, edited) {
    const freeze = Object.freeze;
    const keep = (branch) => freeze(branch.slice(r.n, r.limit).map((v) => freeze(v.slice())));
    return freeze({
      at: r.at,
      cutoff: r.at + 5 * r.n,
      policy: r.policy,
      mode: r.mode,
      used: r.used,
      edited,
      low: keep(r.updated.low),
      high: keep(r.updated.high),
      mean: keep(r.updated.mean),
    });
  }
  function pair(ctx, g, reference, assumed, r, edited, minute, channel) {
    check(
      ctx.at === r.at && minute % 5 === 0 && minute > r.n * 5 && minute <= r.limit * 5 && [0, 1].includes(channel),
      'target',
    );
    const out = S.DoseWorld.pair(ctx, g, reference, 60, ['glucose', 'hr'][channel], assumed);
    return { ...out, tick: ctx.at + minute, range: receipt(r, edited) };
  }
  S.ConditionWorld = Object.freeze({ request, start, allowed, arrive, update, design, csv, masks, receipt, pair });
})(globalThis.HWMStudio);
