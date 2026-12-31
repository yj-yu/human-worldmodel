/* Early CGM updates predict a sensor CHANGE. This module never feeds observations,
 * offsets or forecasts back into the whole-body transition. */
(function (S) {
  'use strict';
  const F = S.FruitModel,
    T = S.TissueSignal,
    D = S.Dynamics;
  const { weights, clock } = S.MealUpdateData;
  const methods = ['decay', 'residual', 'signals'];
  const issues = ['prior', 'first', 'both'];
  const finite = (a) => Array.isArray(a) && Array.from(a).every(Number.isFinite);
  function require(ok, reason) {
    if (!ok) throw new RangeError(reason);
  }
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const match =
      /^(?:식후\s*(?:센서\s*)?보정|식후\s*30분\s*예측|meal\s+update|postmeal\s+update)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        text.normalize('NFKC').trim(),
      );
    return match ? { tissue: true, mealUpdate: true, updateText: match[1] || '' } : null;
  }
  function observed(raw) {
    require(finite(raw) &&
      raw.length >= 1 &&
      raw.length <= 3 &&
      raw.every((v) => v >= 20 && v <= 600), 'readings');
    return raw.slice(1).map((v) => v - raw[0]);
  }
  // Received contains only changes through 15 or 30 min, never a full trial.
  // Reference is a forward pass through the simulator at 15, 30, ..., 120 min.
  function forecast(reference, received, method) {
    require(finite(received) && received.length <= 2, 'prefix');
    require(finite(reference) && reference.length === 8, 'body');
    require(methods.includes(method), 'method');
    const n = received.length,
      cutoff = n * 15;
    const time = clock.slice(2);
    const issue = issues[n];
    const curve = method === 'signals' ? reference.map(() => 0) : reference;
    const readout = {
      time,
      cutoff,
      method,
      policy: method === 'decay' ? (n ? 'decay' : 'body') : method + '_' + issue,
    };
    if (method === 'decay') {
      const innovation = n ? received[n - 1] - curve[n - 1] : 0;
      const center = time.map((t, i) => curve[i + 2] + innovation * Math.exp((cutoff - t) / 45));
      return { ...readout, center, low: null, high: null };
    }
    const { intercept, coeff, half } = weights[method][issue];
    const center = time.map(
      (_, i) =>
        curve[i + 2] +
        intercept[i] +
        received.reduce((sum, item, k) => sum + coeff[k][i] * (item - curve[k]), 0),
    );
    return {
      ...readout,
      center,
      low: center.map((v, i) => v - half[i]),
      high: center.map((v, i) => v + half[i]),
    };
  }
  function anchors(run) {
    return run.events
      .filter((e) => e.kind === 'meal')
      .map((e, i) => ({ index: i, at: e.at, available: e.amount - (e.fiber || 0) }))
      .filter((x) => x.at + 120 <= 1440);
  }
  function create(run, index = 0) {
    const item = anchors(run).find((x) => x.index === index);
    require(item, 'meal');
    const start = item.at,
      end = start + 120;
    // Any extension is private. Preserve the existing event list and person.
    const body = run.n >= end ? run : D.plan(run.person, run.events, end, run.start);
    const path = T.trace(body, T.reference).path;
    const delayed = T.trace(body, 20.5).path;
    const ref = clock.map((t) => path.fluid[start + t] - path.fluid[start]);
    const meal = D.metabolism(body).rows[index];
    require(meal?.event.at === start && meal.available > 0, 'meal');
    const sample = (minute) => {
      require(Number.isInteger(minute) && minute >= 0 && minute <= 120, 'minute');
      const j = start + minute;
      return {
        ...T.sample(path, j),
        age: minute,
        consumed: meal.consumed[j],
        total: meal.available,
        stomach: meal.stomach[j],
        intestine: meal.intestine[j],
        absorbed: meal.absorbed[j],
        pulse: body.data.hr[j],
        breaths: body.data.breaths[j],
      };
    };
    const reading = (t) => {
      require([0, 15, 30, 60, 75, 90, 105, 120].includes(t), 'reading');
      return Number(delayed.fluid[start + t].toFixed(1));
    };
    const mock = (count) => {
      require(Number.isInteger(count) && count >= 0 && count <= 2, 'cutoff');
      return Array.from({ length: 1 + count }, (_, i) => reading(i * 15));
    };
    const answer = () => clock.slice(2).map((t) => delayed.fluid[start + t] - delayed.fluid[start]);
    const label =
      body.events.some((e) => e.kind !== 'meal' && e.at < end && e.at + (e.duration || 1) > start) ||
      body.events.filter((e) => e.kind === 'meal' && e.at < end && e.at >= start - 180).length !== 1 ||
      item.available < 30 ||
      item.available > 50;
    // The +45 sample belongs only to the optional rolling analysis.
    const middleReading = (at) => {
      require(Number.isInteger(at) && at >= 60 && at <= 120, 'reading');
      return Number(delayed.fluid[start + 45].toFixed(1));
    };
    const fiveAt = (at, through) => {
      require(Number.isInteger(through) && through >= 0 && through <= 120 && at <= through, 'reading');
      require(Number.isInteger(at) && at >= 0 && at % 5 === 0, 'clock');
      return Number(delayed.fluid[start + at].toFixed(1));
    };
    const sensorAt = (at, through) => {
      require(at % 15 === 0, 'clock');
      return fiveAt(at, through);
    };
    return { body, index, start, ref, sample, mock, reading, middleReading, sensorAt, fiveAt, answer, outside: label };
  }
  function menu(value, original) {
    if (value === 'world') return original;
    if (typeof value === 'string' && F.foods.includes(value)) return F.world(value);
    return F.world(F.validate(value));
  }
  function parse(text, original) {
    require(typeof text === 'string' && text.trim() && text.length <= 480, 'sentence');
    let spec;
    try {
      spec = S.FruitPrompt.read(text);
    } catch (error) {
      // A smoothie-specific request must respect the explicit recipe ranges.
      if (/^(?:스무디|smoothie)\b/i.test(text.trim()) || /^스무디/u.test(text.trim())) throw error;
      const run = T.scenario(text, original);
      require(anchors(run).length, 'meal');
      return { run, item: 'sentence' };
    }
    require(spec.section !== 'contrasts', 'pair');
    const input = spec.row ?? spec.code;
    return { run: menu(input, original), item: spec.row ? 'custom' : spec.code };
  }
  function csv(result, ref) {
    const header = [
      'model',
      'observed_through_min',
      'target_min',
      'lead_min',
      'body_change_mg_dl',
      'forecast_change_mg_dl',
      'nominal90_low',
      'nominal90_high',
    ];
    const field = (x) => (Number.isFinite(x) ? x.toFixed(5) : '');
    return (
      [
        header.join(','),
        ...result.time.map((t, i) =>
          [
            result.policy,
            result.cutoff,
            t,
            t - result.cutoff,
            field(ref[i + 2]),
            field(result.center[i]),
            field(result.low?.[i]),
            field(result.high?.[i]),
          ].join(','),
        ),
      ].join('\r\n') + '\r\n'
    );
  }
  S.MealUpdateModel = Object.freeze({
    methods: Object.freeze(methods),
    request,
    observed,
    forecast,
    anchors,
    create,
    menu,
    parse,
    csv,
  });
})(globalThis.HWMStudio);
