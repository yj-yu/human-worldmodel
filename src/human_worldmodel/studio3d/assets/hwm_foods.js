/* Public, per-100-g nutrition facts and reversible quantities, with no
 * glucose templates. The solver receives numeric composition only. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const menu = S.FoodData;
  const labels = Object.keys(menu);
  const fields = Object.freeze(['amount', 'protein', 'fat', 'fiber', 'sugars', 'moisture']);
  const limit = 8;
  const round = (x, d = 1) => Number(x.toFixed(d));
  function record(id) {
    if (typeof id !== 'string' || !Object.hasOwn(menu, id)) throw new RangeError('food');
    return menu[id];
  }
  function entry(id, count = 1, unit = 'portion') {
    const item = record(id);
    let scale = item.grams;
    if (unit === 'grams') scale = 1;
    else if (unit === 'box' && item.box) scale *= item.box;
    else if (unit === 'ml' && item.unit[1] === 'glass') scale = 1;
    else if (unit !== 'portion') throw new RangeError('foodUnit');
    if (!Number.isFinite(count) || count <= 0) throw new RangeError('foodUnit');
    const grams = round(count * scale, 2);
    if (grams < 1 || grams > 2000) throw new RangeError('foodUnit');
    return { id, grams };
  }
  function total(items) {
    if (!Array.isArray(items) || items.length < 1 || items.length > limit) throw new RangeError('food');
    const recipe = [],
      missing = new Set();
    const values = Object.fromEntries([...fields, 'kcal', 'sodium'].map((k) => [k, 0]));
    let weight = 0;
    for (const raw of items) {
      if (!raw || !Number.isFinite(raw.grams)) throw new RangeError('food');
      const part = entry(raw.id, raw.grams, 'grams');
      if (part.grams !== raw.grams) throw new RangeError('foodUnit');
      const row = record(part.id);
      for (const key of Object.keys(values)) {
        if (row.per100[key] === null) missing.add(key);
        else values[key] += (part.grams * row.per100[key]) / 100;
      }
      weight += part.grams;
      recipe.push(part);
    }
    const numeric = {};
    for (const key of fields) if (!missing.has(key) || values[key] !== 0) numeric[key] = round(values[key]);
    if (round(numeric.amount - (numeric.fiber || 0)) <= 0) throw new RangeError('foodUnit');
    // No component can exceed its parent after decimal rounding.
    if (numeric.sugars !== undefined)
      numeric.sugars = Math.min(numeric.sugars, round(numeric.amount - (numeric.fiber || 0)));
    // Editable assumption for otherwise unspecified eating windows.
    const duration = Math.min(60, Math.max(5, 5 * Math.ceil(weight / 125)));
    return {
      numeric,
      items: recipe,
      weight: round(weight, 2),
      missing: [...missing],
      duration,
      kcal: round(values.kcal, 0),
      sodium: round(values.sodium, 0),
    };
  }
  function meal(items, duration, gi) {
    const summary = total(items);
    return { ...summary.numeric, items: summary.items, duration: duration ?? summary.duration, gi: gi ?? 0.65 };
  }
  function check(event, items) {
    const calc = total(items);
    if (fields.some((k) => event[k] !== calc.numeric[k])) throw new RangeError('recipe');
    return calc.items;
  }
  function describe(items, t) {
    return items
      .map(({ id, grams }) => {
        const row = record(id);
        return t(...row.name) + ' ' + grams + ' g';
      })
      .join(' + ');
  }
  S.Foods = Object.freeze({
    limit,
    record,
    labels: Object.freeze(labels),
    fields,
    entry,
    total,
    meal,
    check,
    describe,
  });
})(globalThis);
