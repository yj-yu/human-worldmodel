/* A local state for repeated actions. A point is a source curve for
 * one condition and an independently supplied prior for that condition.
 * No meal labels, participant rows or target measurements are bundled.
 * See tools/evidence/MEAL_REPEATS_PROTOCOL.md for the estimand. */
(function (root) {
  'use strict';
  const S = (root.HWMStudio ||= {});
  const length = 8;
  function curve(values) {
    if (
      !values ||
      values.length !== length ||
      !Array.from(values).every((v) => Number.isFinite(v) && Math.abs(v) <= 10000)
    )
      throw new RangeError('eight finite samples required');
    return Array.from(values);
  }
  function item(prior, source) {
    const mean = curve(prior),
      previous = curve(source);
    let sum = 0,
      weight = 0;
    for (let i = 0; i < length; i++) {
      sum += mean[i] * (previous[i] - mean[i]);
      weight += mean[i] * mean[i] + 100;
    }
    return { mean, previous, sum, weight };
  }
  function create() {
    const seen = new Map();
    // A replacement first validates the whole episode. On failure the
    // existing history survives. Replaying an ID cannot double its weight.
    function add(key, prior, source) {
      const point = item(prior, source);
      seen.set(key, point);
    }
    function gain(omit = []) {
      const skip = new Set(omit);
      let sum = 0,
        weight = 0;
      for (const [key, point] of seen) {
        if (skip.has(key)) continue;
        sum += point.sum;
        weight += point.weight;
      }
      if (!weight) throw new RangeError('no reference curves for the gain');
      return sum / weight;
    }
    function predict(key, coefficients, g = gain()) {
      const point = seen.get(key);
      if (
        !point ||
        !Number.isFinite(g) ||
        coefficients?.length !== 2 ||
        !Array.from(coefficients).every((x) => Number.isFinite(x) && x >= 0 && x <= 1)
      )
        throw new RangeError('reference or coefficients');
      const [a, b] = coefficients;
      // Equivalent to the two-feature update. Equal coefficients give
      // shrinkage, independent of the gain and of every other record.
      return point.mean.map((m, t) => m * (1 - b + (a - b) * g) + b * point.previous[t]);
    }
    function pair(left, right, coefficients, outside = false) {
      const g = gain(outside ? [left, right] : []);
      const a = predict(left, coefficients, g),
        b = predict(right, coefficients, g);
      return { gain: g, a, b, difference: b.map((v, i) => v - a[i]) };
    }
    return {
      add,
      gain,
      pair,
      predict,
      remove: (key) => seen.delete(key),
      clear: () => seen.clear(),
      size: () => seen.size,
    };
  }
  S.MealRepeats = Object.freeze({ create });
})(globalThis);
