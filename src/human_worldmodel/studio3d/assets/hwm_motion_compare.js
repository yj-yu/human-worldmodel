/* Keep both continuous clocks on the same time axis. The day editor
 * changes one bout. The six-hour study changes a schedule of breaks. */
(function (S) {
  'use strict';
  const D = S.Dynamics;
  const timed = ['hr', 'breaths', 'oxygen', 'cadence', 'flow', 'stroke', 'tidal', 'ventilation', 'o2Pulse'];
  const minute = ['glucose', 'insulin', 'energy', 'sweat', 'bladder', 'glucoseLoss'];
  const totals = ['beats', 'breathCount', 'steps', 'oxygenL', 'airL'];
  const signals = [...timed, ...minute, ...totals];
  const allowed = (e) => e?.kind === 'walk' || e?.kind === 'run';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function limits(event, kind) {
    if (!allowed({ kind })) throw new RangeError('pace');
    const { min, max, step } = D.events[kind];
    return { min: kind === 'walk' && event.grade > 0 ? 2 : min, max, step };
  }
  function suggestion(e) {
    return { kind: 'walk', amount: e.kind === 'walk' && e.amount < 4.5 ? 5.5 : 3.5 };
  }
  function alternate(run, index, option) {
    const e = run.events[index];
    if (!Number.isInteger(index) || !allowed(e)) throw new RangeError('exercise');
    const { kind, amount } = option ?? suggestion(e);
    const list = run.events.slice();
    if (kind === 'rest') list.splice(index, 1);
    else {
      const { min, max } = limits(e, kind);
      if (!Number.isFinite(amount) || amount < min || amount > max) throw new RangeError('pace');
      list[index] = D.makeEvent(kind, e.at, {
        amount,
        grade: e.grade,
        duration: e.duration,
        levelCost: kind === 'walk' ? e.levelCost : undefined,
      });
    }
    const next = D.plan(run.person, list, run.n, run.start);
    return { run: next, option: kind === 'rest' ? { kind } : { kind, amount } };
  }
  function compile(run, primary, index, request) {
    const { run: other, option } = alternate(run, index, request);
    const peer = S.LiveMotion.compile(other);
    const event = run.events[index];
    const start = event.at * 60,
      stop = (event.at + event.duration) * 60;
    return paired(run, primary, other, peer, { index, event, option, start, stop });
  }
  function breaks(trial, primary) {
    const { a, b, options, walks } = trial;
    const peer = S.SitMotion.compile(b, trial.day);
    return paired(a, primary, b, peer, {
      index: null,
      event: { kind: 'rest', at: 0, grade: 0, duration: a.n },
      option: { kind: 'walk', amount: options.speed },
      start: 0,
      stop: a.n * 60,
      trial,
      windows: (trial.day ? b.events.filter((e) => D.events[e.kind].exercise) : walks).map((e) => [
        e.at * 60,
        (e.at + e.duration) * 60,
      ]),
    });
  }
  function paired(
    run,
    primary,
    other,
    peer,
    { index, event, option, start, stop, trial = null, windows = [[start, stop]] },
  ) {
    const duration = primary.clock.duration;
    if (peer.clock.duration !== duration || run.start !== other.start) throw new RangeError('mismatched day');
    const from = Math.max(0, start - 5);
    const to = Math.min(duration, stop + 120 * 60);
    const origins = [primary.clock.frame(start), peer.clock.frame(start)];
    function point(day, state, i) {
      const result = {};
      for (const k of timed) result[k] = state[k];
      // The metabolic and renal solvers close one-minute bins. Do not
      // interpolate across a meal, a void, a stop or another discontinuity.
      for (const k of minute) result[k] = day.data[k][state.minute];
      for (const k of totals) result[k] = state.seconds <= start ? 0 : state[k] - origins[i][k];
      return result;
    }
    function values(a, b) {
      const left = point(run, a, 0),
        right = point(other, b, 1),
        delta = {};
      for (const k of signals) delta[k] = right[k] - left[k];
      return { seconds: a.seconds, minute: a.minute, left, right, delta };
    }
    function read(sec) {
      if (!Number.isFinite(sec)) throw new RangeError('time');
      return values(primary.clock.frame(sec), peer.clock.frame(sec));
    }
    function sample(sec, activity = false, left = primary.frame(sec, activity)) {
      if (left.state.seconds !== clamp(sec, 0, duration)) throw new RangeError('clock');
      const right = peer.frame(sec, activity);
      return { ...values(left.state, right.state), first: left, second: right };
    }
    function series(key, begin = from, end = to) {
      if (
        !signals.includes(key) ||
        !Number.isFinite(begin) ||
        !Number.isFinite(end) ||
        begin < 0 ||
        end > duration ||
        end <= begin
      )
        throw new RangeError('curve');
      const step = minute.includes(key) ? 60 : Math.max(1, Math.ceil((end - begin) / 360));
      const grid = new Set([begin, end]);
      if (!minute.includes(key)) for (let t = begin + step; t < end; t += step) grid.add(t);
      for (let t = 60 * Math.floor(begin / 60) + 60; t < end; t += 60) grid.add(t);
      if (!minute.includes(key)) {
        for (const [first, last] of windows) {
          for (const t of [
            first + 1,
            first + 5,
            last - 1,
            last - 0.01,
            last + 1,
            last + 5,
            last + 15,
            last + 30,
            last + 60,
          ])
            if (t > begin && t < end) grid.add(t);
        }
      }
      return [...grid]
        .sort((a, b) => a - b)
        .map((sec) => {
          const s = read(sec);
          return [sec, s.left[key], s.right[key]];
        });
    }
    function exportCsv(key, begin, end) {
      const unit =
        { beats: 'beats', breathCount: 'breaths', oxygenL: 'L', airL: 'L', cadence: 'steps/min' }[key] ??
        D.metrics?.[key]?.[0];
      const rows = series(key, begin, end);
      const head =
        'day_seconds,minute_bin,signal,unit,original,alternative,alternative_minus_original,' +
        (trial?.day
          ? 'source,original_kind,alternative_kind,interval_min,walks,duration_min,kmh,grade_pct,anchor_min,skipped_walks,added_walk_active,scheduled_void' +
            (trial.drink ? ',added_water_ml,drink_min' : '')
          : trial
            ? 'source,original_kind,alternative_kind,interval_min,walks,duration_min,kmh,grade_pct,carbohydrate_g,breakfast_fraction,planned_draw'
            : 'bout_start_min,bout_duration_min,grade_pct,original_kind,original_kmh,alternative_kind,alternative_kmh');
      const context = trial?.day
        ? [
            'simulation',
            'schedule',
            S.WalkDay.condition(trial),
            trial.options.interval,
            trial.walks.length,
            trial.options.duration,
            trial.options.speed,
            trial.options.grade,
            trial.options.anchor,
            trial.skipped.length,
          ]
        : trial
          ? [
              'simulation',
              'rest',
              'walk',
              trial.options.interval,
              windows.length,
              trial.options.duration,
              trial.options.speed,
              trial.options.grade,
              trial.options.carbs,
              trial.options.share,
            ]
          : [
              event.at,
              event.duration,
              event.grade,
              event.kind,
              event.amount,
              option.kind,
              option.amount ?? '',
            ];
      return (
        head +
        '\n' +
        rows
          .map(([sec, a, b]) =>
            [
              sec.toFixed(3),
              Math.floor(sec / 60),
              key,
              unit,
              ...[a, b, b - a].map((x) => x.toFixed(6)),
              ...context,
              ...(trial?.day
                ? [
                    Number(trial.walks.some((e) => e.at * 60 <= sec && sec < (e.at + e.duration) * 60)),
                    Number(trial.samples.some((s) => s.at * 60 === sec)),
                    ...(trial.drink ? [trial.drink.amount, trial.drink.at] : []),
                  ]
                : trial
                  ? [Number(S.MealBreaks.draws.includes(sec / 60))]
                  : []),
            ].join(','),
          )
          .join('\n') +
        '\n'
      );
    }
    return Object.freeze({
      peer,
      other,
      trial,
      windows,
      index,
      event,
      option,
      read,
      values,
      sample,
      series,
      exportCsv,
      from,
      to,
      start,
      stop,
    });
  }
  S.MotionCompare = Object.freeze({
    compile,
    breaks,
    alternate,
    limits,
    allowed,
    suggestion,
    minute,
    signals,
    totals,
  });
})(globalThis.HWMStudio);
