/* Three continuations of one completed meal. Keep the comparison
 * window and walking distance fixed and shift only the onset. The
 * no-walk continuation remains at the table for the same 120 minutes. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    C = S.HomeComposer,
    J = S.HomeJourney;
  const windowMinutes = 120;
  const keys = ['glucose', 'hr', 'ventilation', 'bladder', 'urineMass', 'urinePct'];
  const column = [
    'glucose_mg_dL',
    'heart_rate_bpm',
    'ventilation_L_min',
    'bladder_mL',
    'bladder_glucose_mg',
    'bladder_glucose_percent_w_v',
  ];
  function range(n, lo, hi) {
    if (!Number.isInteger(n) || n < lo || n > hi) throw new RangeError('duration');
  }
  async function meal(text, record, player) {
    const base = await C.project(text, record, player);
    const { jobs, setup } = base.result;
    if (
      setup ||
      !base.track ||
      jobs?.length !== 1 ||
      jobs[0].input?.kind !== 'meal' ||
      jobs[0].stopAt ||
      jobs[0].input.resumeAt !== undefined
    )
      throw new RangeError('walkMeal');
    if (base.day.at + windowMinutes > 1440) throw new RangeError('time');
    // Save the start pose so replays remain independent of a moving camera.
    const { p, heading, phase } = player;
    const origin = { p: p.slice(), heading, phase };
    const position = base.track.stops.at(-1).p;
    const row = base.day.log.at(-1);
    if (row.id !== 'table' || row.action?.kind !== 'meal') throw new RangeError('walkMeal');
    return { base, origin, position, food: row.action };
  }
  function study(source, delayA = 0, delayB = 30, duration = 10) {
    range(duration, 1, 30);
    range(delayA, 0, 90);
    range(delayB, 0, 90);
    const { base, position } = source;
    const start = base.day;
    const path = S.HomeMap.stroll(position, 'home', H.strideMinute * duration, start.opening);
    const empty = { legs: [], position };
    function branch(label, delay) {
      const jobs = base.result.jobs.slice();
      let state = start;
      function add(job, route) {
        state = H.stage(state, route, job);
        jobs.push(job);
      }
      function wait(minutes, p) {
        if (minutes)
          add({ id: 'wait', input: { kind: 'rest', duration: minutes } }, { ...empty, position: p });
      }
      if (delay === null) wait(windowMinutes, position);
      else {
        wait(delay, position);
        add({ id: 'walk', input: { kind: 'walk', amount: H.speed * 3.6, area: 'home', duration } }, path);
        wait(windowMinutes - duration - delay, path.position);
      }
      const day = H.evaluate(state);
      if (day.at !== start.at + windowMinutes) throw new RangeError('time');
      return { label, delay, jobs, day };
    }
    const arms = [branch('A', delayA), branch('B', delayB), branch('rest', null)];
    return { source, start, duration, arms };
  }
  // Integrate using one-minute trapezoids. No interpolation across
  // an empty bladder or another undefined measurement.
  function average(xs) {
    if (xs.length !== windowMinutes + 1 || !xs.every(Number.isFinite)) return null;
    let sum = 0;
    for (let i = 1; i < xs.length; i++) sum += 0.5 * (xs[i - 1] + xs[i]);
    return sum / windowMinutes;
  }
  function traces(result, key = 'glucose') {
    if (!keys.includes(key)) throw new RangeError('metric');
    const items = result.arms.map(({ day }) => ({ plan: { start: result.start }, tail: day }));
    const rows = C.values({ items, length: windowMinutes }, key).map((r) => r.series);
    return rows.map((series) => {
      const difference = series.map((v, i) => C.gap(rows[2][i], v));
      return { series, difference, mean: average(series), contrast: average(difference) };
    });
  }
  // Build the full animated tracks only when requested. They include
  // the approach, meal and rests, starting before the first bite.
  function pair(result) {
    const {
      source: { origin, base },
    } = result;
    const plans = result.arms.slice(0, 2).map(({ jobs, day }) => {
      const track = J.build(
        base.start,
        origin,
        jobs.map((job) => ({ job })),
      );
      if (track.day.at !== day.at || Math.abs(track.day.metres - day.metres) > 1e-6)
        throw new RangeError('taskMiss');
      const samples = track.day.run.samples.filter((s) => s.at >= base.start.at);
      return { ...base, track, day: track.day, length: day.at - base.start.at, samples, result: { jobs } };
    });
    return C.align(plans[1], plans[0]);
  }
  function csv(result) {
    const {
      start,
      arms,
      duration,
      source: { food },
    } = result;
    const header = [
      'arm',
      'day_minute',
      'minute_after_last_bite',
      'walk_delay_min',
      'walk_minutes',
      'walking_now',
      'walk_distance_m',
      'speed_km_h',
      'meal_duration_min',
      'carbohydrate_g',
      'protein_g',
      'fat_g',
      'early_response_enabled',
      ...column,
    ];
    const data = keys.map((key) => traces(result, key));
    const lines = [header.join(',')];
    for (let minute = 0; minute <= windowMinutes; minute++)
      arms.forEach(({ label, delay }, i) => {
        const walking = delay !== null && minute >= delay && minute < delay + duration;
        lines.push(
          [
            label,
            start.at + minute,
            minute,
            delay,
            delay === null ? 0 : duration,
            Number(walking),
            delay === null ? 0 : Math.max(0, Math.min(duration, minute - delay)) * H.strideMinute,
            delay === null ? 0 : H.speed * 3.6,
            start.at - food.at,
            food.amount,
            food.protein ?? 0,
            food.fat ?? 0,
            Number(!!start.person.walkGlucose),
            ...data.map((rows) => rows[i].series[minute]),
          ].join(','),
        );
      });
    return lines.join('\r\n') + '\r\n';
  }
  S.HomeWalkStudy = Object.freeze({ meal, study, average, traces, pair, csv, windowMinutes });
})(globalThis);
