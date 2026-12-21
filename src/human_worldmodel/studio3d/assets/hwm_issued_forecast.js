/* A small immutable receipt for two predictions issued at one fork.
 * No sensor input, participant data, latent vectors or text is retained.
 * Later forecasts can be issued from simulated data in each body. Never
 * replace the first path or feed a forecast back into either body. */
(function (S) {
  'use strict';
  const R = S.Rollout,
    L = S.WorldRollout,
    C = S.Composition;
  const { step, horizon } = R;
  const frozen = Object.freeze;
  const keys = frozen(['glucose', 'hr']);
  function requireValue(ok, why) {
    if (!ok) throw new RangeError(why);
  }
  function request(text) {
    if (typeof text !== 'string' || text.length > S.ScenarioPrompt.MAX_LENGTH) return null;
    const prefix =
      /^(?:(?:학습\s*)?예측\s*(?:재생|따라가기)|forecast (?:playback|replay)|play (?:the )?forecast)(?:[\s,:.?!]+|$)/iu;
    const clean = text.normalize('NFKC').trim();
    return prefix.test(clean) ? { issued: true, text: clean.replace(prefix, '').trim(), source: text } : null;
  }
  function pairs(path) {
    requireValue(Array.isArray(path) && path.length === horizon, 'horizon');
    return frozen(
      path.map((row) => {
        requireValue(Array.isArray(row) && row.length === 2 && row.every(Number.isFinite), 'pair');
        return frozen([row[0], row[1]]);
      }),
    );
  }
  function issue(
    { at, clock, a, b, held = 0, external = false, delta = null, outside = false, log, right, masked = false },
    fit = 'all',
  ) {
    requireValue(Number.isInteger(at) && at >= 0 && at <= 1440 - step, 'time');
    requireValue(Number.isInteger(clock) && clock >= 0 && clock < 1440, 'clock');
    requireValue(Object.hasOwn(C.fits, fit), 'fit');
    requireValue(Number.isInteger(held) && held >= 0 && held <= R.past * step, 'held');
    const paths = frozen([pairs(a), pairs(b)]);
    const active = [log, right].filter(Boolean);
    const ignored = frozen(
      Array.from(new Set(active.flatMap((item) => item.ignored))).filter((k) =>
        Object.hasOwn(S.Dynamics.events, k),
      ),
    );
    // Only nutritional amounts from the schedules. Separate a new excess
    // at a later issue from a dose that was already in the history.
    const excess = [];
    const seen = new Set();
    for (const item of active)
      for (const { offset, key, grams, limit } of item.clipped) {
        if (!['carb', 'fat', 'protein'].includes(key)) continue;
        requireValue([offset, grams, limit].every(Number.isFinite), 'amount');
        const id = [offset, key, grams, limit].join('/');
        if (!seen.has(id)) excess.push(frozen({ offset, key, grams, limit }));
        seen.add(id);
      }
    const caps = frozen([...new Set(excess.map((c) => c.key))]);
    return frozen({
      at,
      clock,
      fit,
      paths,
      held,
      origin: delta ? 'local' : external ? 'csv' : 'body',
      ignored,
      caps,
      excess: frozen(excess),
      masked: !!(delta || masked),
      zeros: active.some((x) => x.zeros),
      outside: !!outside || L.outsideChannels(...paths).length > 0,
    });
  }
  function transfer(source) {
    requireValue(source.policy === 'F', 'plan');
    return issue(source);
  }
  function combination(original, sim, ref, edits) {
    requireValue(['Z', 'M', 'A'].includes(ref), 'branch');
    // A four-way composition always runs its selected shared fit. The
    // personal correction displayed on the first tab is not used by it.
    const selected = original.delta ? L.futureOnly(edits.log, edits.events, original.at) : edits.log;
    return issue(
      {
        ...original,
        delta: null,
        masked: !!original.delta,
        log: selected,
        right: null,
        a: sim.values[ref],
        b: sim.values.J,
      },
      sim.arm,
    );
  }
  function end(initial, n) {
    return initial.at + Math.min(horizon, Math.floor((n - initial.at) / step)) * step;
  }
  function latest(initial, minute) {
    return initial.at + step * Math.floor((minute - initial.at) / step);
  }
  function sample(run, minute) {
    const i = (minute - run.at) / step - 1;
    return Number.isInteger(i) && i >= 0 && i < horizon ? [run.paths[0][i], run.paths[1][i]] : null;
  }
  // Median of the same five-minute half-open interval as the history
  // encoder. This is an internal body summary, never a measured outcome.
  function body(run, minute) {
    requireValue(Number.isInteger(minute) && minute >= step && minute <= run.n, 'time');
    return keys.map((k) => {
      const xs = Array.from(run.data[k].subarray(minute - step, minute));
      return xs.sort((a, b) => a - b)[Math.floor(step / 2)];
    });
  }
  function roll(run, at, fit, stop) {
    // A later meal beyond the first horizon must not alter the warning
    // flags for the common targets. Future bins beyond stop are not shown.
    const projected = { ...run, events: run.events.filter((e) => e.kind === 'sleep' || e.at < stop) };
    const data = L.fromRun(projected, at);
    if (fit !== 'all') data.values = C.run(fit, data.clock, data.history, data.log.past, data.log.future).values.J;
    return data;
  }
  function revise(first, current, base, at) {
    requireValue(first.origin === 'body', 'private');
    requireValue(
      at === latest(first, at) && at > first.at && at < end(first, Math.min(current.n, base.n)),
      'time',
    );
    requireValue(base.start === current.start && (base.start + first.at) % 1440 === first.clock, 'clock');
    // At this time the two bodies have their own histories and diaries.
    const stop = end(first, Math.min(current.n, base.n));
    const left = roll(base, at, first.fit, stop),
      right = roll(current, at, first.fit, stop);
    return issue(
      { ...left, a: left.values, b: right.values, right: right.log, outside: left.outside || right.outside },
      first.fit,
    );
  }
  function rows(first, current, base, rev = null) {
    requireValue(base.start === current.start && (base.start + first.at) % 1440 === first.clock, 'clock');
    const stop = end(first, Math.min(current.n, base.n));
    requireValue(stop > first.at, 'time');
    if (rev)
      requireValue(
        first.origin === 'body' &&
          rev.origin === 'body' &&
          rev.fit === first.fit &&
          rev.at === latest(first, rev.at) &&
          rev.at > first.at &&
          rev.at < stop &&
          (current.start + rev.at) % 1440 === rev.clock,
        'update',
      );
    const list = [];
    for (let t = first.at + step; t <= stop; t += step) {
      list.push({
        t,
        issued: sample(first, t),
        update: rev ? sample(rev, t) : null,
        body: [body(base, t), body(current, t)],
      });
    }
    return list;
  }
  function records(first, current, base, rev) {
    const measures = ['issued', 'update', 'body'];
    const names = ['glucose_mg_dl', 'pulse_bpm'];
    const list = rows(first, current, base, rev);
    const head = [
      'issue_day_min',
      'target_day_min',
      'target_clock_min',
      'lead_min',
      'history',
      'fit',
      'fit_sha256',
      'past_diary_masked',
      'baseline_held_min',
      'issue_capped',
      'issue_outside',
      'revision_day_min',
      'revision_capped',
      'revision_outside',
      ...measures.flatMap((m) => ['a', 'b'].flatMap((side) => names.map((q) => m + '_' + side + '_' + q))),
    ];
    const values = list.map((r) => {
      const report = r.update ? rev : null;
      return [
        first.at,
        r.t,
        (current.start + r.t) % 1440,
        r.t - first.at,
        first.origin,
        first.fit,
        C.fits[first.fit].source_fit_sha256,
        +first.masked,
        first.held,
        +!!first.caps.length,
        +first.outside,
        report?.at,
        report ? +!!report.caps.length : null,
        report ? +report.outside : null,
        ...measures.flatMap((k) => (r[k] ? r[k].flat().map((v) => v.toFixed(6)) : [null, null, null, null])),
      ];
    });
    return [head, ...values].map((r) => r.map((n) => n ?? '').join(',')).join('\r\n') + '\r\n';
  }
  S.IssuedForecast = frozen({
    request,
    issue,
    transfer,
    combination,
    end,
    latest,
    sample,
    body,
    revise,
    rows,
    records,
    keys,
    step,
  });
})(globalThis.HWMStudio);
