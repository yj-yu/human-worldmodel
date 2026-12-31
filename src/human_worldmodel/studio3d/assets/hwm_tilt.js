/* Passive 70 degree tilt. The two directions have different, independent
 * baselines. Times in seconds relative to the end of the movement. See
 * tools/evidence/TILT_RESPONSE.md and EJECTION_CLOCK.md for the estimands. */
(function (S) {
  'use strict';
  const D = S.TiltData;
  const limits = [
    [35, 135],
    [25, 175],
    [150, 450],
    [70, 195],
    [45, 155],
    [30, 125],
  ];
  const columns = ['hr_bpm', 'sv_ml', 'lvet_ms', 'sbp_mmhg', 'map_mmhg', 'dbp_mmhg', 'co_l_min'];
  const valid = (v, [a, b]) => Number.isFinite(v) && v >= a && v <= b;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
  const mix = (a, b, t) => a + (b - a) * t;
  const flow = (x) => [...x.slice(0, 6), (x[0] * x[1]) / 1000];
  const ordered = (x) => x[3] >= x[4] && x[4] >= x[5];
  const blend = (x, y, p) => x.map((v, j) => mix(v, y[j], p));
  const angle = (dir, t, seconds) => {
    const x = clamp(1 + t / seconds, 0, 1),
      smooth = x * x * (3 - 2 * x);
    return 70 * (dir === 'up' ? smooth : 1 - smooth);
  };
  // Relative *static* head only. Local tissue pressure, cardiac output and
  // the pulse readings are not inputs. Return values at illustrative landmarks.
  function column(incline, along, anterior = 0) {
    if (!valid(incline, [0, 70]) || ![along, anterior].every(Number.isFinite)) throw RangeError('angle');
    const a = (incline * Math.PI) / 180;
    const dy = along * Math.sin(a) + anterior * Math.cos(a);
    return { cm: dy * 100, mmHg: (-1060 * 9.80665 * dy) / 133.322387415 };
  }
  function tags(sec) {
    return Array.from({ length: 22 }, (_, i) =>
      i === 0 ? -sec : i <= 3 ? ((2 * i - 7) * sec) / 6 : (i - 4) * 10 + 5,
    );
  }
  function interpolate(rows, times, at) {
    const k = times.findIndex((s) => s >= at);
    if (k <= 0 || at === times[k]) return rows[k === -1 ? rows.length - 1 : k].slice();
    return blend(rows[k - 1], rows[k], (at - times[k - 1]) / (times[k] - times[k - 1]));
  }
  function line(key, dir, start) {
    const [intercept, slope] = D.clocks[key][dir].line;
    return intercept + slope * start;
  }
  function solve({ dir = 'up', base, update = [null, null], qb } = {}) {
    if (dir !== 'up' && dir !== 'down') throw RangeError('direction');
    const data = D[dir],
      duration = data.seconds,
      times = tags(duration),
      means = data.avg;
    const initial = base === undefined ? means[0].slice(0, 6) : base;
    if (
      !Array.isArray(initial) ||
      initial.length !== 6 ||
      limits.some((r, j) => !valid(initial[j], r)) ||
      !Array.isArray(update) ||
      update.length !== 2 ||
      [0, 1].some((j) => update[j] !== null && !valid(update[j], limits[j]))
    )
      throw RangeError('range');
    if (!ordered(initial)) throw RangeError('pressure');
    const early = qb === undefined ? D.clocks.qb[dir].median[0] : qb;
    if (!valid(early, [60, 230])) throw RangeError('timing');
    const qbStart = dir === 'up' ? early : line('qb', 'up', early),
      qbEnd = line('qb', dir, early);
    const before = [
      flow(initial),
      ...data.ridge.map((row) => flow(row.map(([a, b, c], j) => a + b * initial[0] + c * initial[j]))),
    ];
    // Row 6 is 20--30 s after motion. After the window closes update only
    // channels supplied by the user, using the group's mean change since then.
    const after = before.map((row, k) => {
      if (k <= 6) return row.slice();
      const x = row.slice(0, 6);
      update.forEach((v, j) => {
        if (v !== null) x[j] = v + (means[k][j] - means[6][j]);
      });
      return flow(x);
    });
    // Bridge the display from the untouched +30 value to the +35 midpoint.
    // Never interpolate a later reading backwards into its collection window.
    const knots = times.slice();
    knots.splice(7, 0, 30);
    const rows = after.slice();
    rows.splice(7, 0, flow(interpolate(before, times, 30)));
    const qbAt = (s) =>
      mix(qbStart, qbEnd, dir === 'up' ? angle(dir, s, duration) / 70 : 1 - angle(dir, s, duration) / 70);
    rows.forEach((v, i) => {
      if (!ordered(v)) throw RangeError('pressure');
      if (!v.every((x) => x > 0 && Number.isFinite(x))) throw RangeError('positive');
      // Bound even the extrema between successive samples. The two intervals
      // come from separate instruments and may not fit together in one beat.
      const next = rows[i + 1] || v;
      const pre = Math.max(qbAt(knots[i]), qbAt(knots[i + 1] ?? 0));
      if (Math.max(v[0], next[0]) * (pre + Math.max(v[2], next[2])) >= 60000) throw RangeError('cycle');
    });
    const extrapolate =
      initial.some((v, j) => Math.abs(v - means[0][j]) > 2 * data.baseSD[j]) ||
      update.some((v, j) => v !== null && Math.abs(v - means[6][j]) > 2 * data.updateSD[j]);
    function at(t) {
      if (!Number.isFinite(t)) throw RangeError('time');
      const s = clamp(t, -duration, 180),
        degree = angle(dir, s, duration);
      const current = flow(interpolate(rows, knots, s)),
        reference = flow(interpolate(before, times, s));
      return {
        s,
        degree,
        current,
        reference,
        qb: qbAt(s),
        period: 60000 / current[0],
        avg: interpolate(means, times, s),
        lo: interpolate(data.lower, times, s),
        hi: interpolate(data.upper, times, s),
      };
    }
    return {
      dir,
      duration,
      initial: initial.slice(),
      update: update.slice(),
      measured: update.some((v) => v !== null),
      early,
      extrapolate,
      qbStart,
      qbEnd,
      times,
      before,
      after,
      data,
      at,
    };
  }
  // Phase on the registered volume trace, re-timed to accommodate the B
  // proxy for ejection onset and monitor-derived ejection duration.
  function beat(state, fraction) {
    if (!valid(fraction, [0, 1])) throw RangeError('phase');
    let elapsed = fraction * state.period;
    const start = state.qb,
      end = start + state.current[2],
      peak = S.Ventricle.peak;
    if (Math.abs(elapsed - start) < 1e-7) elapsed = start;
    if (Math.abs(elapsed - end) < 1e-7) elapsed = end;
    const phase =
      elapsed <= start
        ? 0
        : elapsed < end
          ? (peak * (elapsed - start)) / (end - start)
          : peak + ((1 - peak) * (elapsed - end)) / (state.period - end);
    return {
      elapsed,
      phase,
      part: elapsed < start ? 0 : elapsed < end ? 1 : 2,
      ejected: state.current[1] * (elapsed < start ? 0 : elapsed >= end ? 1 : S.Ventricle.wave(phase)),
    };
  }
  function interview({
    key = 'qb',
    earlyMs = 110,
    earlyRate = 75,
    currentRate = 95,
    math = false,
    stress = true,
  } = {}) {
    if (
      !['qb', 'rb'].includes(key) ||
      ![math, stress].every((x) => typeof x === 'boolean') ||
      !valid(earlyMs, key === 'qb' ? [50, 220] : [20, 190]) ||
      ![earlyRate, currentRate].every((x) => valid(x, [35, 180]))
    )
      throw RangeError('input');
    const { models } = D.clocks[key];
    const inputs = { constant: 1, earlyMs, earlyRate, currentRate, math: +math, stress: +stress };
    const calc = (m) => Object.keys(m).reduce((s, k) => s + inputs[k] * m[k], 0);
    const known = calc(models.known),
      updated = calc(models.early);
    if ([known, updated].some((x) => !(x > 0 && x * currentRate < 60000))) throw RangeError('cycle');
    return { carry: earlyMs, known, updated };
  }
  function request(text) {
    const s = String(text).normalize('NFKC').toLowerCase().trim();
    const intent =
      /^(기립\s*(?:경사|실험|보정|검사|테이블)|수평\s*복귀|심장\s*박출\s*(?:시점|시간)|면접\s*심박\s*보정|암산\s*심박\s*보정|tilt(?:\s+(?:up|down|table|test|update))?|ejection\s+clock|(?:interview|math)\s+(?:clock|timing))(?=$|[\s:])/;
    const match = intent.exec(s);
    if (!match) return null;
    const prefix = match[0],
      rest = s.slice(prefix.length).replace(/^[\s:]+/, '');
    const dir = /down|복귀/.test(prefix) ? 'down' : 'up',
      talk = /면접|암산|interview|math/.test(prefix);
    const view = talk ? 'interview' : /시점|시간|ejection/.test(prefix) ? 'heart' : 'table';
    const values = rest ? rest.split(/[\s,]+/) : [];
    const error = { invalid: true, talk };
    if (values.some((v) => !/^\d{1,3}(?:\.\d+)?$/.test(v))) return error;
    const x = values.map(Number);
    try {
      if (talk) {
        if (x.length !== 0 && x.length !== 3) return error;
        const task = { math: /암산|math/.test(prefix) };
        if (x.length) [task.earlyMs, task.earlyRate, task.currentRate] = x;
        interview(task);
        return { view, task };
      }
      const result = { view, dir };
      if (view === 'heart') {
        if (x.length > 1) return error;
        if (x.length) result.qb = x[0];
      } else if (x.length) {
        if (x.length < 2 || x.length > 4) return error;
        result.base = [...x.slice(0, 2), ...D[dir].avg[0].slice(2, 6)];
        if (x.length > 2) result.update = [x[2], x[3] ?? null];
      }
      solve(result);
      return result;
    } catch {
      return error;
    }
  }
  function csv(f) {
    const header = [
      'direction',
      'window',
      'start_s',
      'stop_s',
      'midpoint_or_marker_s',
      'illustrative_degrees',
      'supine_qb_ms',
      'illustrative_qb_ms',
      'early20_30_hr_bpm',
      'early20_30_sv_ml',
      ...['model', 'prior', 'mean', 'p25', 'p75'].flatMap((s) => columns.map((c) => s + '_' + c)),
    ];
    const rows = f.times.map((t, i) => {
      const a = f.at(t);
      const range =
        i === 0
          ? ['earlier_reference', '', '']
          : i <= 3
            ? ['moving', ((i - 4) * f.duration) / 3, ((i - 3) * f.duration) / 3]
            : ['settled', t - 5, t + 5];
      return [
        f.dir,
        ...range,
        t,
        a.degree,
        f.early,
        a.qb,
        ...(i >= 7 ? f.update : ['', '']),
        ...a.current,
        ...a.reference,
        ...a.avg,
        ...a.lo,
        ...a.hi,
      ].map((x) => (Number.isFinite(x) ? Number(x.toFixed(7)) : (x ?? '')));
    });
    return [header, ...rows].map((v) => v.join(',')).join('\r\n') + '\r\n';
  }
  S.TiltModel = Object.freeze({ limits, columns, solve, beat, column, interview, request, csv });
})(globalThis.HWMStudio);
