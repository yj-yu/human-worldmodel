/* Forecast changes using only two past CGM points and a simulated meal.
 * A fingerstick input is a score, never a predictor. */
(function (S) {
  'use strict';
  const A = S.MealPairData,
    F = A.model;
  const times = Object.freeze([...F.targets]);
  const methods = Object.freeze(['paired', 'history', 'body', 'hold']);
  const valid = (x) => Number.isFinite(x) && x >= 20 && x <= 600;
  const finite = (x) => Number.isFinite(x) && Math.abs(x) <= 580;
  const clip = (x) => Math.max(-F.clip, Math.min(F.clip, x / F.scale));
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const found =
      /^(?:식후\s*(?:혈액과?\s*센서|두\s*지표|혈액)\s*(?:비교|예측)|혈액과\s*센서\s*비교|meal\s+pair)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        text.normalize('NFKC').trim(),
      );
    return found ? { tissue: true, mealUpdate: true, mealPair: true, updateText: found[1] || '' } : null;
  }
  // Link a real clock in the world to a private replay. Do not advance the world.
  function schedule(anchors, minute) {
    const usable = anchors.filter((row) => row.available > 0);
    const anchor = usable.filter((row) => row.at <= minute).at(-1) ?? usable[0];
    if (!anchor) return null;
    return { index: anchor.index, age: Math.min(120, Math.max(0, minute - anchor.at)) };
  }
  function issue(target, previous, latest, projected, method) {
    const i = times.indexOf(target);
    if (
      i < 0 ||
      !methods.includes(method) ||
      !Array.isArray(projected) ||
      projected.length !== 2 ||
      !Array.from(projected).every(finite)
    )
      throw new RangeError('paired clock');
    const output = (values, terms = null) => ({
      values,
      terms,
      half: method === 'paired' ? F.half[i] : null,
    });
    if (method === 'body') return output(projected.slice());
    if (latest === null) return null;
    if (!finite(latest)) throw new RangeError('latest');
    if (method === 'hold') return output([latest, latest]);
    if (previous === null) return null;
    if (!finite(previous)) throw new RangeError('earlier');
    const x = [1, clip(latest), clip(latest - previous), ...projected.map(clip)];
    const terms = F.params[method][i].map((row, j) => row.map((w) => w * x[j] * F.scale));
    const values = [0, 1].map((c) => terms.reduce((sum, row) => sum + row[c], 0));
    return output(values, terms);
  }
  function points({ age, method, menu = null, reading, body, measure }) {
    if (
      !Number.isInteger(age) ||
      age < 0 ||
      age > 120 ||
      !methods.includes(method) ||
      (menu !== null && !Object.hasOwn(A.menu, menu))
    )
      throw new RangeError('replay');
    const group = menu === null ? null : A.menu[menu];
    return times.map((at, i) => {
      const from = at - 15;
      if (from > age) return null;
      const result = group
        ? { values: group.methods[method].point[i].slice(), terms: null, half: null }
        : issue(at, from === 15 ? 0 : reading(from - 15), reading(from), body(at), method);
      const observed =
        at <= age ? (group ? group.observed[i].slice() : [measure(at), reading(at)]) : [null, null];
      return {
        from,
        at,
        result,
        observed,
        errors: observed.map((v, j) =>
          v === null || !result
            ? null
            : group
              ? group.methods[method].error[i][j]
              : Math.abs(result.values[j] - v),
        ),
      };
    });
  }
  function focus(rows, age) {
    const all = rows.filter(Boolean);
    return all.find((row) => row.at >= age) ?? all.at(-1) ?? null;
  }
  function csv(rows, method, source) {
    if (!methods.includes(method) || !['group', 'sim', 'manual'].includes(source))
      throw new RangeError('mode');
    const text = [
      'source,method,observed_through_min,target_min,blood_change_mg_dl,cgm_change_mg_dl,paired_half_width_mg_dl',
    ];
    for (const row of rows) {
      if (!row?.result) continue;
      const { values, half } = row.result;
      text.push(
        [
          source,
          method,
          row.from,
          row.at,
          ...values.map((x) => x.toFixed(5)),
          half === null ? '' : half.toFixed(5),
        ].join(','),
      );
    }
    return text.join('\r\n') + '\r\n';
  }
  S.MealPairModel = Object.freeze({ times, methods, request, valid, schedule, issue, points, focus, csv });
})(globalThis.HWMStudio);
