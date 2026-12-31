/* One stored interstitial sensor value, 15 minutes ahead.
 * Forecast accepts a past-only vector. It cannot read a run, a clock,
 * future events, a labelled example, the next value or subject attributes.
 * Tools and provenance in tools/evidence/SENSOR_TREND.md. */
(function (S) {
  'use strict';
  const file = S.SensorTrendData;
  const fit = JSON.parse(file.raw),
    C = fit.spec,
    M = S.MealNextModel;
  const points = Object.freeze(C.methods.filter((k) => k !== 'conditional'));
  const cap = (x) => Math.max(-C.clip, Math.min(C.clip, x));
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const diff = (v, i) => v[i] - v[i - 1];
  const valid = M.valid;
  const assert = (test, why) => {
    if (!test) throw new RangeError(why);
  };
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const parsed =
      /^(?:센서\s*추세|다음\s*센서값|연속혈당\s*예측|(?:CGM|sensor)\s+trend|next\s+(?:CGM|sensor)\s+reading)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        text.normalize('NFKC').trim(),
      );
    return parsed ? { text: parsed[1] || '' } : null;
  }
  function run(key, inputs) {
    const members = fit.models[key];
    return members.reduce((acc, layers) => {
      let a = inputs;
      layers.forEach(([weights, bias], i) => {
        a = weights.map((row, j) => {
          const out = dot(row, a) + bias[j];
          return i === layers.length - 1 ? out : Math.tanh(out);
        });
      });
      const z = a[0];
      const value = key === 'width' ? Math.log1p(Math.exp(-Math.abs(z))) + Math.max(z, 0) + C.width_floor : z;
      return acc + value / members.length;
    }, 0);
  }
  function features(past) {
    assert(Array.isArray(past) && past.length === 101, 'length');
    const old = past.slice(0, 95),
      recent = past.slice(-6);
    assert([...recent].every(valid), 'recent');
    const h = M.history(old, C.anchor);
    assert(h.local, 'windows');
    const { median, spread, local, count } = h;
    const now = recent[5],
      delta = diff(recent, 5);
    const last = Array.from({ length: 5 }, (_, i) => cap(diff(recent, 5 - i) / C.scale));
    const z = [last[0], last[1], cap((now - median) / 40)];
    const offset = cap(dot(z, local));
    const previous = cap(dot(z, M.history(old, fit.previous).local));
    const x = [...last, z[2], (now - 120) / 80, ...local, offset, Math.log(spread / 7)].map(cap);
    const perturbed = [...x.slice(0, 7), ...C.anchor, last[0] / 2, 0];
    return {
      now,
      delta,
      x,
      perturbed,
      previous,
      local,
      median,
      spread,
      count,
      present: old.filter(valid).length,
    };
  }
  const group = (delta) => (Math.abs(delta) <= 5 ? 'quiet' : Math.abs(delta) >= 15 ? 'rapid' : 'middle');
  function forecast(past) {
    const profile = features(past);
    const { now, delta, previous, x, perturbed, spread } = profile;
    const offsets = {
      hold: 0,
      trend: delta / 40,
      previous,
      adaptive: x[10],
      linear: x[10] + run('linear', x),
      perturbed: perturbed[10] + run('neural', perturbed),
      neural: x[10] + run('neural', x),
    };
    offsets.conditional = offsets.neural;
    const values = {};
    for (const k of C.methods) {
      const center = now + C.scale * cap(offsets[k]);
      const r = fit.factor[k] * (k === 'conditional' ? C.scale * run('width', x) : spread);
      assert(Number.isFinite(center) && Number.isFinite(r) && r > 0, 'network');
      values[k] = { center, r, lo: center - r, hi: center + r };
    }
    return { profile, values, group: group(delta) };
  }
  // Call separately and only on an explicit reveal. Point forecasts and
  // intervals are never recomputed based on the revealed outcome.
  function grade(issue, target) {
    assert(valid(target), 'label');
    const rows = {};
    for (const key of C.methods) {
      const { center, r } = issue.values[key];
      const error = center - target,
        distance = Math.abs(error);
      rows[key] = { error, distance, covered: distance <= r, score: 2 * r + 20 * Math.max(0, distance - r) };
    }
    return { target, rows, group: group(target - issue.profile.now) };
  }
  S.SensorTrendModel = Object.freeze({ points, valid, request, features, group, forecast, grade });
})(globalThis.HWMStudio);
