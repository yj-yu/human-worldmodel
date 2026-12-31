/* Fasted-state gallbladder dynamics. A fat signal changes storage.
 * Neither effective term measures bile delivery or lipid absorption.
 * Reproduction and study limits in tools/evidence/GALLBLADDER.md. */
(function (S) {
  'use strict';
  const D = S.BileData,
    M = D.model,
    dt = 0.25;
  const inside = (x, a, b) => Number.isFinite(x) && x >= a && x <= b;
  function events(schedule) {
    const meals = schedule
      .filter((e) => e.kind === 'meal')
      .map((e) => ({
        at: e.at,
        fat: e.fat ?? 0,
        duration: e.duration ?? 0,
      }));
    // Interrupted servings already carry the consumed amount and duration.
    // The original offer is deliberately not counted a second time.
    if (
      meals.some(
        (e) =>
          !Number.isInteger(e.at) ||
          !inside(e.at, 0, 1440) ||
          !Number.isInteger(e.duration) ||
          !inside(e.duration, 0, 120) ||
          !inside(e.fat, 0, 90),
      )
    )
      throw RangeError('Invalid meal');
    return meals.sort((a, b) => a.at - b.at);
  }
  function validate(fast) {
    if (!inside(fast, 5, 60)) throw RangeError('Fasting volume outside display range');
  }
  function step(x, fill, contract, h) {
    // dx/dt = fill*(1-x) - contract*x. Exact solution under constant drive.
    const k = fill + contract;
    const w = -Math.expm1(-k * h) / k;
    const delta = (fill - k * x) * w;
    const integral = x * w + (fill * (h - w)) / k;
    return { x: x + delta, incoming: fill * (h - integral), outgoing: contract * integral };
  }
  function curve(meals, fast, end, m = M, scale = 1) {
    validate(fast);
    if (!inside(end, 0, 1440) || !Number.isInteger(end) || !inside(scale, 0, 6))
      throw RangeError('Invalid time or scale');
    // Back-to-back portions at the same delivery rate should neither
    // double a dose nor cause a spurious extra quadrature step.
    const switches = new Map();
    function source(minute, rate, bolus = 0) {
      const entry = switches.get(minute) ?? { t: minute + m.delay, rate: 0, bolus: 0 };
      entry.rate += rate;
      entry.bolus += bolus;
      switches.set(minute, entry);
    }
    for (const { at, duration, fat } of meals) {
      if (!fat) continue;
      if (duration) {
        source(at, fat / duration);
        source(at + duration, -fat / duration);
      } else source(at, 0, fat);
    }
    const input = [...switches.values()].filter((e) => e.bolus || e.rate).sort((a, b) => a.t - b.t);
    let rate = 0,
      z = 0,
      x = 1,
      t = 0,
      index = 0,
      refill = 0,
      empty = 0,
      peak = 0;
    const rows = [];
    const advance = (start, h) => start + (rate * m.tau - start) * -Math.expm1(-h / m.tau);
    function integrate(h) {
      const mid = advance(z, h * 0.5),
        c = (m.contraction * scale * mid) / (m.half + mid);
      const next = step(x, m.recovery, c, h);
      x = next.x;
      z = advance(z, h);
      refill += fast * next.incoming;
      empty += fast * next.outgoing;
      t += h;
    }
    for (let q = 0; q <= end / dt; q++) {
      const target = q * dt;
      while (index < input.length && input[index].t <= target) {
        const e = input[index++];
        if (e.t > t) integrate(e.t - t);
        rate += e.rate;
        if (Math.abs(rate) < 1e-12) rate = 0;
        z += e.bolus;
      }
      if (target > t) integrate(target - t);
      if (q % 4) continue;
      let grams = 0;
      for (const e of meals) {
        if (e.at > target) break;
        grams += e.duration ? e.fat * Math.min(1, (target - e.at) / e.duration) : e.fat;
      }
      const volume = x * fast,
        drive = z / (m.half + z);
      const speed = fast * (m.recovery * (1 - x) - m.contraction * scale * drive * x);
      const row = {
        minute: target,
        volume,
        change: fast - volume,
        pct: 100 * (1 - x),
        grams,
        z,
        drive,
        recovery: refill,
        contraction: empty,
        speed,
      };
      rows.push(row);
      if (rows[peak].volume > volume) peak = target;
    }
    return { rows, peak, fast, meals };
  }
  function simulate(schedule, fast = 24, end = 180) {
    const list = events(schedule);
    const trace = curve(list, fast, end);
    const shapes = D.near.map((m) => curve(list, fast, end, m));
    for (let i = 0; i <= end; i++) {
      const row = trace.rows[i];
      row.earlier = shapes[0].rows[i].volume;
      row.later = shapes[1].rows[i].volume;
    }
    return trace;
  }
  function challenge(fat, fast = 24, minutes = 0, end = 180) {
    return simulate([{ kind: 'meal', at: 0, duration: minutes, fat }], fast, end);
  }
  function day(run, fast = 24) {
    const end = run.data.glucose.length - 1;
    return simulate(run.events, fast, end);
  }
  const csvValue = (value) => (value == null ? '' : value.toFixed(7));
  function csv(trace, body = null) {
    const header = [
      'minute',
      'fast_ml',
      'eaten_fat_g',
      'effective_drive',
      'storage_ml',
      'net_reduction_ml',
      'net_reduction_pct',
      'volume_rate_ml_min',
      'model_recovery_ml',
      'model_contraction_ml',
      'alternative_1_ml',
      'alternative_2_ml',
    ];
    if (body) header.push('sim_glucose_mg_dl', 'sim_bladder_ml');
    const rows = trace.rows.map((v) =>
      [
        v.minute,
        trace.fast,
        v.grams,
        v.drive,
        v.volume,
        v.change,
        v.pct,
        v.speed,
        v.recovery,
        v.contraction,
        v.earlier,
        v.later,
        ...(body ? [body.data.glucose[v.minute], body.data.bladder[v.minute]] : []),
      ]
        .map(csvValue)
        .join(','),
    );
    return [header.join(','), ...rows].join('\n') + '\n';
  }
  S.Bile = Object.freeze({ events, validate, inside, dt, step, curve, simulate, challenge, day, csv });
})(globalThis.HWMStudio);
