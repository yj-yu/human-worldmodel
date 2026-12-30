/* Compare two distinct issues for the same endpoint. The +120 observation
 * is reserved for comparison in the viewer, outside all inference paths. */
(function (S) {
  'use strict';
  const A = S.MealHourData.model;
  const clock = [0, ...A.observations];
  const methods = ['residual', 'decay', 'signals'];
  function require(ok, message) {
    if (!ok) throw new RangeError(message);
  }
  const finite = (x) => Array.isArray(x) && Array.from(x).every(Number.isFinite);
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const found =
      /^(?:식후\s*(?:한\s*시간|1\s*시간|60\s*분)\s*(?:보정|예측)|meal\s+hour|meal\s+checkpoint)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        text.normalize('NFKC').trim(),
      );
    return found ? { tissue: true, mealUpdate: true, mealHour: true, updateText: found[1] || '' } : null;
  }
  function validate(raw) {
    require(finite(raw) &&
      raw.length >= 1 &&
      raw.length <= clock.length &&
      raw.every((v) => v >= 20 && v <= 600), 'readings');
    return raw.slice(1).map((v) => v - raw[0]);
  }
  function time(age) {
    require(Number.isInteger(age) && age >= 0 && age <= 120, 'minute');
    return clock.filter((t) => t <= age);
  }
  function issue(ref, changes, kind) {
    require(finite(ref) && ref.length === 8, 'reference');
    require(finite(changes) && (changes.length === 2 || changes.length === 3), 'prefix');
    require(methods.includes(kind), 'method');
    const n = changes.length;
    const useBody = kind !== 'signals';
    const cutoff = clock[n];
    const goal = useBody ? ref[7] : 0;
    const error = changes.map((v, i) => v - (useBody ? ref[A.observations[i] / 15 - 1] : 0));
    const remaining = error[n - 1] * Math.exp((cutoff - A.target) / A.decay);
    const center = goal + remaining;
    const coefficients = A.weights[cutoff][kind];
    const adjustment =
      kind === 'decay'
        ? 0
        : A.scale * coefficients[0] +
          error.reduce((sum, v, i) => sum + coefficients[i + 1] * v, 0) +
          goal * coefficients[n + 1];
    const value = center + adjustment;
    const method = kind + '_' + cutoff;
    const radius = A.radius[method];
    const terms = { body: goal, remaining, adjustment };
    return {
      method,
      cutoff,
      target: A.target,
      center: value,
      low: value - radius,
      high: value + radius,
      terms,
    };
  }
  function replay(ref, raw, kind, age) {
    const changes = validate(raw);
    require(raw.length <= time(age).length, 'future');
    const out = [];
    if (changes.length >= 2) out.push(issue(ref, changes.slice(0, 2), kind));
    if (changes.length === 3) out.push(issue(ref, changes, kind));
    return out;
  }
  function outside(lap) {
    const { body, start, index } = lap;
    const meals = body.events.filter((e) => e.kind === 'meal');
    const e = meals[index];
    if (e.amount > 160 || e.amount < 1 || e.fat > 90 || e.protein > 120 || e.fiber > 50) return true;
    return body.events.some(
      (other) =>
        other !== e &&
        (other.kind === 'meal'
          ? other.at >= start - 180 && other.at <= start + 120
          : other.at < start + 120 && other.at + (other.duration || 1) > start),
    );
  }
  function csv(rows) {
    const fields = [
      'method',
      'observed_through_min',
      'target_min',
      'lead_min',
      'forecast_change_mg_dl',
      'nominal90_low',
      'nominal90_high',
    ];
    return (
      [
        fields.join(','),
        ...rows.map((r) =>
          [
            r.method,
            r.cutoff,
            r.target,
            r.target - r.cutoff,
            ...[r.center, r.low, r.high].map((x) => x.toFixed(5)),
          ].join(','),
        ),
      ].join('\r\n') + '\r\n'
    );
  }
  S.MealHourModel = Object.freeze({
    request,
    validate,
    time,
    issue,
    replay,
    clock: Object.freeze(clock),
    methods: Object.freeze(methods),
    outside,
    csv,
  });
})(globalThis.HWMStudio);
