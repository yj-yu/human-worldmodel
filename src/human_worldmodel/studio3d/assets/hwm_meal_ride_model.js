/* Two complete worlds share a history, a meal and a person. Only the
 * selected bouts change. The two fitted readouts never enter either run.
 * See tools/evidence/MEAL_RIDE_PLAN.md for the distinct observation clocks. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    F = S.MealRideData;
  const span = 120;
  const kinds = Object.freeze(['ergometer', 'walk', 'run']);
  const keys = Object.freeze([
    'glucose',
    'hr',
    'insulin',
    'breaths',
    'ventilation',
    'oxygen',
    'energy',
    'sweat',
    'bladder',
    'glucoseLoss',
  ]);
  const clip = (x, a, b) => Math.min(b, Math.max(a, x));
  function expect(test, reason) {
    if (!test) throw new RangeError(reason);
  }
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const raw = text.trim();
    if (/^(?:glut\s*4|근절\s*비교|근섬유\s*단면|sarcomeres?|muscle\s+fib(?:er|re))$/iu.test(raw)) {
      return { layer: /^glut/i.test(raw) ? 'glut' : /^(?:근절|sarco)/iu.test(raw) ? 'unit' : 'fiber' };
    }
    const match =
      /^(?:식후\s*(?:운동|자전거)\s*비교|운동\s*전후\s*비교|meal\s+ride|post[- ]?meal\s+exercise)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        raw,
      );
    return match ? { text: match[1] || '' } : null;
  }
  function input(text, day) {
    expect(typeof text === 'string' && text.trim() && text.length <= 480, 'sentence');
    const parsed = S.ScenarioPrompt.parse(text.trim(), {
      start: day.start,
      after: 0,
      height: day.person.height,
    });
    expect(parsed.ok && !parsed.keep && parsed.events?.length, 'sentence');
    const events = D.check(parsed.events);
    const run = D.plan(day.person, events, D.span(events), parsed.start);
    return { run, assumptions: parsed.assumptions || [] };
  }
  function meals(run) {
    return run.events.filter((e) => e.kind === 'meal');
  }
  const inside = (e, start, end) => e.at < end && e.at + (e.duration || 1) > start;
  function at(row, minute) {
    return minute >= row.offset && minute < row.offset + row.duration;
  }
  function make(kind, offset) {
    expect(kinds.includes(kind), 'activity');
    const e = D.makeEvent(kind, 0, kind === 'ergometer' ? { rpm: 75 } : {});
    return { ...e, offset, duration: 20 };
  }
  function prepare(run, index = 0, assumptions = []) {
    const meal = meals(run)[index];
    expect(meal, 'meal');
    const start = meal.at + (meal.duration || 0),
      end = start + span;
    expect(end <= 1440, 'window');
    const base = [],
      history = [],
      rows = [];
    run.events.forEach((e, i) => {
      if (kinds.includes(e.kind) && inside(e, start, end)) {
        // Cutting an activity across either boundary could change its physiology.
        expect(e.at >= start && e.at + e.duration <= end, 'crossing');
        rows.push({ ...e, offset: e.at - start, guessed: [...(assumptions[i] || [])] });
      } else {
        base.push(e);
        history.push([...(assumptions[i] || [])]);
      }
    });
    rows.sort((a, b) => a.offset - b.offset);
    const n = Math.max(run.n, end);
    const before = D.plan(run.person, base, n, run.start);
    const context = base.filter((e) => e !== meal && inside(e, start, end));
    const fallback = !rows.length;
    if (fallback) {
      const free = Array.from({ length: span - 20 + 1 }, (_, i) => (i + 20) % (span - 20 + 1)).find(
        (i) =>
          !context.some(
            (e) => (D.events[e.kind].exercise || e.kind === 'asleep') && inside(e, start + i, start + i + 20),
          ),
      );
      expect(free !== undefined, 'noSpace');
      rows.push(make('ergometer', free));
    }
    expect(before.events.length + rows.length <= D.maxEvents, 'count');
    return { index, meal, start, end, before, rows, context, history, fallback };
  }
  function event(row, start) {
    const { kind, amount, duration, offset, rpm, grade } = row;
    expect(kinds.includes(kind), 'activity');
    expect(
      Number.isInteger(duration) &&
        duration >= 1 &&
        Number.isInteger(offset) &&
        offset >= 0 &&
        offset + duration <= span,
      'window',
    );
    expect(Number.isFinite(amount) && amount >= D.events[kind].min && amount <= D.events[kind].max, kind);
    expect(
      rpm === undefined || (kind === 'ergometer' && Number.isFinite(rpm) && rpm >= 50 && rpm <= 110),
      'rpm',
    );
    const props = { amount, duration };
    if (rpm !== undefined) props.rpm = rpm;
    if (kind !== 'ergometer') {
      props.grade = grade ?? 0;
      if (row.levelCost) props.levelCost = true;
    }
    return D.makeEvent(kind, start + offset, props);
  }
  function branch(setup, rows) {
    expect(rows.length > 0, 'activity');
    const { before, start } = setup;
    const events = rows.map((row) => event(row, start));
    const after = D.plan(before.person, [...before.events, ...events], before.n, before.start);
    return { after, events };
  }
  function free(setup, rows) {
    if (rows.length + setup.before.events.length >= D.maxEvents) return null;
    const last = Math.max(...rows.map((v) => v.offset + v.duration), 0);
    for (const duration of [15, 5, 1]) {
      for (let i = 0; i < span; i++) {
        const offset = (last + 5 + i) % span;
        if (offset + duration > span) continue;
        if (rows.some((e) => offset < e.offset + e.duration && e.offset < offset + duration)) continue;
        if (
          setup.context.some(
            (e) =>
              (e.kind === 'asleep' || D.events[e.kind].exercise) &&
              inside(e, setup.start + offset, setup.start + offset + duration),
          )
        )
          continue;
        return { ...make('ergometer', offset), duration };
      }
    }
    return null;
  }
  const vector = () => new Float64Array(span + 1);
  function smooth(u, tau) {
    const out = vector(),
      a = -Math.expm1(-1 / tau);
    for (let i = 1; i <= span; i++) out[i] = out[i - 1] + a * (u[i - 1] - out[i - 1]);
    return out;
  }
  function fit(rest, increment, studio) {
    for (const a of [rest, increment, studio])
      expect(a?.length === span + 1 && a.every(Number.isFinite), 'readout');
    expect(rest.every((x) => x > 0) && increment.every((x) => x >= 0), 'readout');
    const drive = vector();
    let clipped = false;
    for (let j = 0; j < span; j++) {
      const power = increment[j] / F.cost;
      drive[j] = clip(power, 0, 1.5) * clip(rest[j] / 120, 0.5, 1.5);
      if (power > 0 && (power > 1.5 || rest[j] > 180 || rest[j] < 60)) clipped = true;
    }
    const features = [smooth(drive, 4)];
    let z = drive;
    for (let k = 0; k < 4; k++) {
      z = smooth(smooth(z, 8), 8);
      features.push(z);
    }
    const predict = (key) =>
      vector().map((_, i) => F.weights[key].reduce((s, b, k) => s + b * features[k][i], 0));
    const capillary = predict('capillary');
    return {
      capillary,
      sensor: predict('sensor'),
      filtered_capillary: smooth(capillary, 10),
      filtered_studio: smooth(studio, 10),
      clipped,
    };
  }
  function response(setup, rows, after) {
    if (
      rows.some((r) => r.kind !== 'ergometer') ||
      setup.context.some((e) => D.events[e.kind].exercise || e.kind === 'asleep')
    )
      return null;
    const { before, start, end } = setup;
    const rest = before.data.glucose.slice(start, end + 1);
    const studio = rest.map((g, j) => after.data.glucose[start + j] - g);
    const drive = vector();
    // The workload proxy uses power and mass alone, unlike the two full-body runs.
    for (const r of rows)
      drive.fill(3.5 + (10.8 * r.amount) / before.person.mass, r.offset, r.offset + r.duration);
    return fit(rest, drive, studio);
  }
  function decompose(before, after, start, index) {
    const a = D.metabolism(before),
      b = D.metabolism(after);
    const total = vector(),
      parts = {};
    for (const k of D.glucoseTerms) {
      const v = (parts[k] = vector());
      for (let i = 1; i <= span; i++) {
        v[i] = v[i - 1] + b.terms[k][start + i] - a.terms[k][start + i];
        total[i] += v[i];
      }
    }
    const err = total.map((g, i) =>
      Math.abs(g - (after.data.glucose[start + i] - before.data.glucose[start + i])),
    );
    const error = Math.max(...err);
    expect(error < 1e-7, 'balance');
    return { parts, total, error, meal: [a.rows[index], b.rows[index]] };
  }
  function compare(setup, rows) {
    const { start, before } = setup;
    rows = rows.map((e) => ({ ...e, guessed: [...(e.guessed || [])] }));
    const { after, events } = branch(setup, rows);
    const arms = [before, after];
    const assumed = setup.history.concat(rows.map((e) => [...(e.guessed || [])]));
    const work = vector();
    for (let i = 1; i <= span; i++) {
      const active = rows.find((r) => at(r, i - 1) && r.kind === 'ergometer');
      work[i] = work[i - 1] + (active ? active.amount * 0.06 : 0);
    }
    const diff = (key) => vector().map((_, j) => after.data[key][start + j] - before.data[key][start + j]);
    const learned = response(setup, rows, after);
    let parts = null;
    const balance = () => (parts ??= decompose(before, after, start, setup.index));
    const sample = (m) => arms.map((run) => run.samples.find((v) => v.at === m + start));
    function trial(minute, metric) {
      expect(Number.isInteger(minute) && minute >= 0 && minute <= span && keys.includes(metric), 'minute');
      return {
        key: metric,
        tick: start + minute,
        basis: true,
        mealPair: true,
        preview: { before, after, at: start, assumptions: assumed },
      };
    }
    return { setup, start, arms, rows, events, work, diff, learned, balance, sample, trial };
  }
  function csv(pair) {
    const header = ['meal_end_min', 'ride_work_kJ'];
    for (const key of keys) header.push(key + '_A', key + '_B');
    for (const k of D.glucoseTerms) header.push('cumulative_' + k + '_difference_mg_dL');
    for (const code of ['A', 'B'])
      header.push('sample_mL_' + code, 'sample_mg_' + code, 'sample_mg_dL_' + code, 'sample_pct_w_v_' + code);
    const data = [header.join(',')],
      { parts } = pair.balance();
    for (let i = 0; i <= span; i++) {
      const row = [i, pair.work[i]];
      for (const key of keys) for (const run of pair.arms) row.push(run.data[key][pair.start + i]);
      for (const k of D.glucoseTerms) row.push(parts[k][i]);
      for (const sample of pair.sample(i))
        row.push(sample?.ml, sample?.mg, sample?.mgDl, sample?.weightVolumePct);
      data.push(row.map((v) => (v == null ? '' : Number(v.toFixed(9)))).join(','));
    }
    return data.join('\n') + '\n';
  }
  S.MealRideModel = Object.freeze({
    request,
    input,
    meals,
    make,
    prepare,
    branch,
    compare,
    free,
    fit,
    at,
    span,
    kinds,
    keys,
    csv,
  });
})(globalThis.HWMStudio);
