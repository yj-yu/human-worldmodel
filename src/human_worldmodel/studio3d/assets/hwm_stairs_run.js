/* Stair bouts have two clocks. The scene can inspect one measured
 * flight at rescaled cadence or a full bout. All physiological signals
 * come from a freshly integrated day with the exact requested rise.
 * The trial observations never enter this path. */
(function (S) {
  'use strict';
  const R = S.StairsRig,
    D = S.Dynamics,
    E = S.MealStairsData;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const doses = [0, 1, 3, 10];
  const metrics = ['hr', 'oxygen', 'breaths', 'ventilation', 'flow', 'glucose', 'insulin', 'energy', 'steps'];
  function locate(day, minute) {
    let index = -1,
      distance = Infinity;
    for (const [i, e] of day.events.entries()) {
      if (e.kind !== 'stairs') continue;
      if (e.at < minute && minute <= e.at + e.duration) return i;
      const d = Math.max(e.at - minute, 0, minute - e.at - e.duration);
      if (d < distance) {
        index = i;
        distance = d;
      }
    }
    return index;
  }
  function measuredMeal(minutes) {
    if (!doses.includes(minutes)) throw RangeError('dose');
    const meal = D.makeEvent('meal', 0, {
      amount: (650 * 0.53) / 4,
      protein: (650 * 0.14) / 4,
      fat: (650 * 0.33) / 9,
      duration: E.reference.eating,
      gi: E.reference.gi,
    });
    if (!minutes) return [meal];
    return [
      meal,
      D.makeEvent('stairs', meal.duration + 28 - minutes, {
        amount: E.reference.spm,
        rise: 150,
        duration: minutes,
        direction: 'both',
      }),
    ];
  }
  // Remove one event only. If the day also contains another stair
  // bout, it stays in both paths. Never rewrite the caller's schedule.
  function compare(person, events, index, start, n) {
    const valid = D.check(events),
      e = valid[index];
    if (e?.kind !== 'stairs') throw RangeError('stairs');
    const pinned = valid.filter((_, i) => i !== index);
    const end = e.at + e.duration;
    const length = Math.min(1440, Math.max(end + 30, n ?? 0, ...valid.map((x) => x.at + (x.duration || 1))));
    const current = D.plan(person, valid, length, start);
    const base = D.plan(person, pinned, length, start);
    const cost = D.stairsCost(e, current.person.mass);
    const thermal = D.thermalAt(current, e.at);
    const clock = S.CardioClock.compile(current);
    const duration = e.duration * 60,
      zero = e.at * 60;
    const cap = 3.5 + 0.95 * (current.person.fitness - 3.5);
    const limited = cost.oxygen > cap;
    return { e, index, end, current, base, cost, thermal, clock, duration, zero, limited };
  }
  function meal(minutes, person = E.profile) {
    if (!minutes) throw RangeError('dose');
    return compare(person, measuredMeal(minutes), 1, 540, 120);
  }
  function transfer(pair, signal, time) {
    if (!metrics.includes(signal) || !Number.isInteger(time) || time < 0 || time > pair.current.n)
      throw RangeError('time');
    return {
      events: D.check(pair.current.events),
      pinned: D.check(pair.base.events),
      signal,
      trialMinute: time,
      stairsStart: pair.current.start,
    };
  }
  function series(pair, k) {
    if (!metrics.includes(k)) throw RangeError('metric');
    const { current, base, e, end } = pair;
    const lo = Math.max(0, e.at - 3);
    const hi = Math.min(current.n, end + 15);
    return Array.from({ length: hi - lo + 1 }, (_, i) => {
      const at = lo + i;
      return { at, with: current.data[k][at], without: base.data[k][at] };
    });
  }
  function readout(duration, k = 'glucose', compared = true) {
    const i = doses.indexOf(duration);
    if (i < 0 || !['glucose', 'insulin'].includes(k)) throw RangeError('study');
    const d = E.study[k],
      f = E.reference;
    const observed = compared ? (i === 0 ? 0 : d.printed[i - 1]) : d.absolute[i];
    const forecast = compared ? (i === 0 ? 0 : f[k].forecast[i - 1]) : f.changes[k][i];
    const range = compared ? (i === 0 ? [0, 0] : [observed - 0.05, observed + 0.05]) : d.barRange[i];
    return { duration, observed, forecast, error: forecast - observed, range };
  }
  function side(e, seconds) {
    return e.direction === 'both' ? (seconds < 30 * e.duration ? 'up' : 'down') : e.direction;
  }
  // The five intervals of a measured traverse contain four risers and
  // the last transfer onto the landing. Preserve their relative timing.
  // In repeated mode each cycle spans exactly two steps. A change of
  // direction is a cut, not a measured turn.
  function windowAt(pair, mode, seconds = 0) {
    if (!Number.isFinite(seconds) || !['loop', 'flight'].includes(mode)) throw RangeError('view');
    const { duration, e } = pair;
    const t = clamp(seconds, 0, duration);
    const direction = side(e, t);
    const rise = R.nearest(e.rise);
    const g = R.reference(direction, rise, mode);
    const rate = e.amount / g.cadence;
    const length = g.duration / rate;
    let lo = 0,
      hi = duration;
    if (e.direction === 'both') {
      if (direction === 'up') hi /= 2;
      else lo = duration / 2;
    }
    const origin = g.loop ? lo : clamp(t, lo, hi - length);
    return {
      g,
      mode,
      rate,
      length,
      origin,
      lo,
      hi,
      from: g.loop ? 0 : origin,
      to: g.loop ? duration : origin + length,
    };
  }
  function phaseAt(win, seconds) {
    return R.steps(win.g, (seconds - win.origin) * win.rate);
  }
  function atStep(win, index, now = win.origin) {
    const { g, length, origin, rate } = win;
    const offset = R.time(g, index) / rate;
    if (!g.loop) return clamp(origin + offset, win.from, win.to);
    // The final cycle can be partial. Reach the requested phase in the
    // previous cycle instead of clamping every later angle to the endpoint.
    const last = Math.floor((win.hi - origin - offset) / length + 1e-9);
    const cycle = clamp(Math.floor((now - origin) / length + 1e-9), 0, last);
    return clamp(origin + cycle * length + offset, win.lo, win.hi);
  }
  function focus(pair, mode, anchor, index = null) {
    const t = clamp(anchor, 0, pair.duration);
    const win = windowAt(pair, mode, t);
    if (mode === 'flight' && index != null) {
      win.from = win.origin = clamp(t - R.time(win.g, index) / win.rate, win.lo, win.hi - win.length);
      win.to = win.origin + win.length;
    }
    const seconds = index == null ? t : atStep(win, index, t);
    return { win, seconds };
  }
  function frame(pair, win, seconds) {
    if (!Number.isFinite(seconds)) throw RangeError('time');
    const t = clamp(seconds, win.from, win.to);
    if (win.g.loop && side(pair.e, t) !== win.g.direction) win = windowAt(pair, 'loop', t);
    const u = phaseAt(win, t);
    const pose = R.pose(win.g, u);
    const air = pair.clock.frame(pair.zero + t);
    const steps = (pair.e.amount * t) / 60;
    return { win, seconds: t, air, pose, steps, index: u };
  }
  function trajectory(win, n = 200) {
    if (!Number.isInteger(n) || n < 2 || n > 1000) throw RangeError('samples');
    return Array.from({ length: n + 1 }, (_, i) => {
      const sec = (win.length * i) / n;
      const u = R.steps(win.g, sec * win.rate);
      const { legs } = R.sample(win.g, u);
      return { sec, u, legs };
    });
  }
  function csv(rows) {
    // Only fixed field names, identifiers, numeric data and enums.
    const str = (x) => (typeof x === 'number' ? Number(x.toFixed(6)) : x);
    return rows.map((r) => r.map(str).join(',')).join('\r\n') + '\r\n';
  }
  function poseCSV(pair, win) {
    const { e } = pair;
    return csv([
      [
        'mode',
        'direction',
        'input_rise_mm',
        'pose_rise_mm',
        'depth_mm',
        'cadence_spm',
        'display_second',
        'side',
        'support',
        'hip_reference_deg',
        'knee_reference_deg',
        'ankle_reference_deg',
        'knee_display_deg',
        'patella_relative_display_deg',
      ],
      ...trajectory(win).flatMap(({ sec, legs }) =>
        legs.map((l, i) => [
          win.mode,
          win.g.direction,
          e.rise,
          win.g.rise,
          win.g.depth,
          e.amount,
          sec,
          i ? 'L' : 'R',
          Number(l.stance),
          ...l.reference,
          l.flex,
          R.patellar(l.flex),
        ]),
      ),
    ]);
  }
  function dayCSV(pair) {
    const { current, base, e } = pair;
    const fields = [
      'hr_bpm',
      'oxygen_mL_kg_min',
      'breaths_min',
      'ventilation_L_min',
      'flow_L_min',
      'glucose_mg_dL',
      'insulin_uIU_mL',
      'energy_kcal',
      'steps',
    ];
    const table = [
      [
        'minute',
        'stair_offset_min',
        'stair_direction',
        'stair_cadence_spm',
        'stair_rise_mm',
        ...fields.flatMap((k) => [k + '_with', k + '_without']),
      ],
    ];
    for (let i = 0; i <= current.n; i++) {
      table.push([
        i,
        i - e.at,
        e.direction,
        e.amount,
        e.rise,
        ...metrics.flatMap((k) => [current.data[k][i], base.data[k][i]]),
      ]);
    }
    return csv(table);
  }
  function studyCSV() {
    const table = [
      [
        'compared_to',
        'minutes',
        'signal',
        'unit',
        'source_kind',
        'published',
        'limit_low',
        'limit_high',
        'frozen_model',
        'signed_error',
        'missing_of_124',
        'doi',
        'forecast_commit',
      ],
    ];
    for (const k of ['glucose', 'insulin'])
      for (const relative of [true, false])
        for (const d of doses) {
          const r = readout(d, k, relative);
          table.push([
            relative ? 'sitting' : 'fasting',
            d,
            k,
            k === 'glucose' ? 'mg/dL' : 'uIU/mL',
            relative ? (d ? 'text' : 'baseline') : 'digitized',
            r.observed,
            ...r.range,
            r.forecast,
            r.error,
            E.study[k].missing,
            E.source,
            E.plan,
          ]);
        }
    return csv(table);
  }
  S.StairsRun = Object.freeze({
    metrics,
    doses,
    locate,
    compare,
    transfer,
    series,
    meal,
    measuredMeal,
    side,
    windowAt,
    frame,
    phaseAt,
    atStep,
    focus,
    trajectory,
    readout,
    poseCSV,
    dayCSV,
    studyCSV,
  });
})(globalThis.HWMStudio);
