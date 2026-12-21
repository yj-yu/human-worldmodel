/* Frozen Wu training fit. Each observation is a completed response and
 * its previously fixed reference. No context matching is inferred from
 * the food, participant or future choices. See MEAL_COMMON_PROTOCOL.md. */
(function (root) {
  'use strict';
  const S = (root.HWMStudio ||= {});
  const common = 0.5584350277274318,
    detail = 0.22959874940561434;
  function create(samples = 8) {
    if (samples !== 8 && samples !== 2) throw new RangeError('8 quarter-hourly or 2 hourly changes');
    const records = new Map();
    function curve(v) {
      if (!v || v.length !== samples || !Array.from(v).every((x) => Number.isFinite(x) && Math.abs(x) <= 10000))
        throw new RangeError('complete curve required');
      return Array.from(v);
    }
    function add(key, expected, observed) {
      if (!Number.isSafeInteger(key) && (typeof key !== 'string' || !key.trim()))
        throw new TypeError('history key');
      const mean = curve(expected),
        history = curve(observed);
      records.set(key, { mean, residual: history.map((x, j) => x - mean[j]) });
    }
    function state() {
      const offset = Array(samples).fill(0);
      for (const { residual } of records.values())
        for (let i = 0; i < samples; i++) offset[i] += residual[i] / records.size;
      return { count: records.size, offset };
    }
    function novel(expected) {
      const { offset } = state();
      return curve(expected).map((v, j) => v + common * offset[j]);
    }
    function repeat(key) {
      const record = records.get(key);
      if (!record) throw new RangeError('no complete history for that action');
      const { mean, residual } = record,
        { offset } = state();
      return mean.map((v, j) => v + common * offset[j] + detail * (residual[j] - offset[j]));
    }
    return Object.freeze({
      add,
      state,
      novel,
      repeat,
      remove: (key) => records.delete(key),
      clear: () => records.clear(),
    });
  }
  S.MealCommon = Object.freeze({ create, common, detail });
})(globalThis);
