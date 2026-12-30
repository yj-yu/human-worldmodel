/* Sensor-only outputs. The state advances from nutrient-driven simulation
 * and three observed residuals. Later CGM never enters the recurrent cell. */
(function (S) {
  'use strict';
  const A = S.MealPathData.model,
    H = S.MealHourModel;
  const steps = Object.freeze([...A.horizons]),
    methods = Object.freeze([...A.methods]);
  function request(text) {
    if (typeof text !== 'string' || text.length > 480) return null;
    const match =
      /^(?:식후\s*(?:두\s*시간\s*경로|경로\s*예측|곡선\s*예측)|meal\s+path)(?=$|[\s:·])(?:[\s:·]+([\s\S]*))?$/iu.exec(
        text.normalize('NFKC').trim(),
      );
    return match
      ? {
          tissue: true,
          mealUpdate: true,
          mealHour: true,
          mealDay: true,
          mealPath: true,
          updateText: match[1] || '',
        }
      : null;
  }
  const dot = (w, x) => w.reduce((sum, v, i) => sum + v * x[i], 0);
  const sigmoid = (z) => 1 / (1 + Math.exp(-z));
  // PyTorch GRU order is reset, update, candidate. Include both bias
  // vectors. Compute every gate from the previous hidden state.
  function advance(net, x, h) {
    const n = A.hidden;
    const input = (i) => dot(net.ih[i], x) + net.bi[i];
    const old = (i) => dot(net.hh[i], h) + net.bh[i];
    return h.map((v, i) => {
      const r = sigmoid(input(i) + old(i));
      const z = sigmoid(input(i + n) + old(i + n));
      const g = Math.tanh(input(i + 2 * n) + r * old(i + 2 * n));
      return (1 - z) * g + z * v;
    });
  }
  function ensemble(nets, b, e, z, v, anchor) {
    const total = steps.map(() => 0);
    for (const net of nets) {
      let state = Array(A.hidden).fill(0);
      for (let i = 0; i < b.length; i++) {
        const j = A.observations.indexOf((i + 1) * A.step);
        const x = [
          b[i],
          b[i] - (i ? b[i - 1] : 0),
          j < 0 ? 0 : e[j],
          Number(j >= 0),
          z,
          v,
          (i + 1) / b.length,
        ];
        state = advance(net, x, state);
        if (i >= 4) total[i - 4] += dot(net.w, state) + net.b;
      }
    }
    return total.map((sum, i) => A.scale * (anchor[i] + sum / nets.length));
  }
  function issue(ref, raw, median, iqr, age) {
    if (H.time(age).length !== 4) throw new RangeError('cutoff');
    const y = H.validate(raw).map((x) => x / A.scale);
    if (y.length !== 3) throw new RangeError('prefix');
    if (!Array.isArray(ref) || ref.length !== 8 || !Array.from(ref).every(Number.isFinite))
      throw new RangeError('reference');
    if (
      !Number.isFinite(median) ||
      !Number.isFinite(iqr) ||
      median < 20 ||
      median > 600 ||
      iqr < 0 ||
      iqr > 580
    )
      throw new RangeError('day');
    const b = ref.map((a) => a / A.scale);
    const e = y.map((value, i) => value - b[A.observations[i] / A.step - 1]);
    const z = Math.max(-A.clip, Math.min(A.clip, median - raw[0])) / A.scale;
    const v = (Math.min(iqr, A.clip) - A.iqr_center) / A.scale;
    const keep = steps.map((t) => Math.exp((A.issue - t) / A.lag));
    const anchor = keep.map((d, i) => b[4 + i] + e[2] * d);
    const coef = A.parameters;
    const predictions = {
      hold: steps.map(() => raw[3] - raw[0]),
      body: ref.slice(4),
      decay: anchor.map((a) => a * A.scale),
      linear: coef.linear.map(
        (w, i) => A.scale * (anchor[i] + dot(w, [1, ...e, z, v, ...b.slice(0, 5 + i)])),
      ),
      gru: ensemble(coef.gru, b, e, z, v, anchor),
      sensor: ensemble(
        coef.sensor,
        b.map(() => 0),
        y,
        z,
        v,
        keep.map((d) => y[2] * d),
      ),
    };
    return Object.fromEntries(
      methods.map((k) => [
        k,
        predictions[k].map((center, i) => {
          const at = steps[i],
            half = A.radius[k] * Math.sqrt((at - A.issue) / 60);
          if (!Number.isFinite(center)) throw new RangeError('estimate');
          return { at, center, low: center - half, high: center + half };
        }),
      ]),
    );
  }
  function csv(result) {
    const rows = ['method,observed_through_min,target_min,forecast_change_mg_dl,joint90_low,joint90_high'];
    for (const key of methods)
      for (const p of result[key])
        rows.push([key, A.issue, p.at, ...[p.center, p.low, p.high].map((x) => x.toFixed(5))].join(','));
    return rows.join('\r\n') + '\r\n';
  }
  S.MealPathModel = Object.freeze({ request, issue, steps, methods, csv });
})(globalThis.HWMStudio);
