/* An optional readout for confirmed measurement journals. Each forecast
 * can learn only from errors already received. Nothing is saved globally.
 * Equations and limits in tools/evidence/LOCAL_PROTOCOL.md.
 */
(function (S) {
  'use strict';
  const leads = Object.freeze([30, 60, 120]),
    channels = ['glucose', 'pulse'];
  const names = Object.freeze(['fixed', 'offset', 'context', 'action']);
  const penalty = 32,
    size = 11;
  const clip = (x, r = 2) => Math.max(-r, Math.min(r, x));
  const check = (ok, code = 'personal') => {
    if (!ok) throw new Error(code);
  };
  // Factor the accumulated normal equations. The first k Cholesky rows
  // solve the k-feature fit without mixing in any of the later features.
  function coefficients(matrix, vector, x) {
    const l = matrix.slice(),
      u = vector.slice();
    for (let i = 0; i < size; i++) {
      for (let j = 0; j <= i; j++) {
        let a = l[i * size + j];
        for (let k = 0; k < j; k++) a -= l[i * size + k] * l[j * size + k];
        l[i * size + j] = i === j ? Math.sqrt(a) : a / l[j * size + j];
      }
      for (let j = 0; j < i; j++) u[i] -= l[i * size + j] * u[j];
      u[i] /= l[i * size + i];
    }
    return [
      0,
      ...[1, 6, 11].map((k) => {
        const beta = u.slice(0, k);
        let delta = 0;
        for (let i = k - 1; i >= 0; i--) {
          for (let j = i + 1; j < k; j++) beta[i] -= l[j * size + i] * beta[j];
          beta[i] /= l[i * size + i];
          delta += beta[i] * x[i];
        }
        check(Number.isFinite(delta));
        return clip(delta, 1);
      }),
    ];
  }
  function channel(c) {
    check(c === 0 || c === 1);
    const center = c ? 75 : 100,
      d = c ? 15 : 20;
    const m = new Float64Array(size * size),
      v = new Float64Array(size),
      loss = new Float64Array(4);
    for (let i = 0; i < size; i++) m[i * size + i] = penalty;
    let n = 0;
    function forecast(clock, mean, last, e, base, radius) {
      const phase = (2 * Math.PI * (clock % 1440)) / 1440;
      const x = [
        1,
        (mean - center) / d,
        (last - mean) / d,
        (base - last) / d,
        Math.sin(phase),
        Math.cos(phase),
        ...e,
      ].map((z) => clip(z));
      check(
        x.length === size &&
          x.every(Number.isFinite) &&
          Number.isFinite(base) &&
          Number.isFinite(radius) &&
          radius > 0,
      );
      const values = coefficients(m, v, x).map((delta, k) =>
        Object.freeze({
          point: base + d * delta,
          radius,
          adjusted_radius: radius * Math.min(3, Math.max(0.5, (penalty + loss[k]) / (penalty + n))),
        }),
      );
      let settled = false;
      return {
        prior: n,
        values: Object.freeze(values),
        receive(y) {
          check(!settled && Number.isFinite(y));
          settled = true;
          const error = clip((y - base) / d);
          for (let i = 0; i < size; i++) {
            v[i] += x[i] * error;
            for (let j = 0; j <= i; j++) m[i * size + j] += x[i] * x[j];
          }
          for (let i = 0; i < 4; i++) loss[i] += (Math.LN10 * Math.abs(y - values[i].point)) / radius;
          n++;
        },
      };
    }
    return Object.freeze({ forecast });
  }
  function exposure(at, events) {
    const result = [0, 0, 0, 0, 0];
    for (let t = at - 30; t < at; t += 5) {
      const active = [0, 0, 0, 0, 0, 0];
      for (const e of events) {
        const length = Math.min(t + 5, e.start + e.duration) - Math.max(t, e.start);
        if (length <= 0) continue;
        if (e.kind) {
          const k = S.Timeline.activities.indexOf(e.kind);
          active[k] = Math.min(1, active[k] + length / 5);
        } else {
          const portion = length / e.duration;
          result[0] += (e.carbs * portion) / 50;
          result[1] += (e.fat * portion) / 20;
          result[2] += (e.protein * portion) / 25;
        }
      }
      for (let i = 0; i < active.length; i++) result[i === 5 ? 4 : 3] += active[i] / 6;
    }
    return result;
  }
  function review(stream, { measured = false } = {}) {
    check(stream instanceof S.Timeline);
    check(!stream.simulatedThrough, 'simulation');
    check(measured === true, 'measurements');
    const fits = channels.map((_, c) => leads.map(() => channel(c)));
    const used = new Set(),
      pairs = [new Map(), new Map()],
      actions = new Map(),
      due = [new Map(), new Map()];
    const forecasts = stream.forecasts,
      results = [];
    let serial = 0,
      receiptIndex = 0;
    for (const [at, op, key, payload] of stream.entries) {
      receiptIndex++;
      if (op === 'observe') {
        const { end } = payload;
        channels.forEach((label, c) => {
          const y = payload[label];
          if (y == null) return;
          pairs[c].set(end, y);
          for (const { prediction, item } of due[c].get(end) || []) {
            prediction.receive(y);
            item.measured = y;
            item.received = at;
            Object.defineProperty(item, 'arrivalIndex', { value: receiptIndex });
          }
          due[c].delete(end);
        });
      } else if (op === 'meal' || op === 'activity') actions.set(key, payload);
      else if (op === 'remove') actions.delete(key);
      else if (op === 'issue') {
        const receipt = forecasts[serial++];
        check(receipt.at === at && receipt.serial === serial);
        if (receipt.with_plan || receipt.notes.includes('insufficient_sensor_history')) continue;
        const inputs = exposure(at, [...actions.values()]);
        channels.forEach((label, c) => {
          const values = [];
          for (let t = at - 115; t <= at; t += 5) if (pairs[c].has(t)) values.push(pairs[c].get(t));
          const mean = values.reduce((a, b) => a + b, 0) / values.length;
          leads.forEach((lead, j) => {
            const slot = at * 6 + c * 3 + j;
            const point = receipt.points[lead / 5 - 1];
            if (!point || used.has(slot)) return;
            used.add(slot);
            const prediction = fits[c][j].forecast(
              stream.start + at,
              mean,
              pairs[c].get(at),
              inputs,
              point[label],
              point[label + '_radius'],
            );
            const item = {
              serial,
              at,
              end: point.end,
              signal: label,
              prior: prediction.prior,
              measured: null,
              received: null,
            };
            names.forEach((name, i) => {
              item[name] = prediction.values[i];
            });
            if (!due[c].has(point.end)) due[c].set(point.end, []);
            due[c].get(point.end).push({ prediction, item });
            results.push(item);
          });
        });
      }
    }
    return Object.freeze(results.map(Object.freeze));
  }
  // All targets must be known by the selected issue. Receipt order breaks
  // ties when an observation and an issue share the same minute.
  function stats(rows, signal, lead, serial = Infinity) {
    const byEnd = new Map();
    const data = rows.filter((r) => r.signal === signal && r.end - r.at === lead);
    const focus = data.find((r) => r.serial === serial) ?? (serial === Infinity ? data.at(-1) : null);
    if (!focus) return null;
    // The number at issue is stored at issuance. Reconstruct arrival order
    // using the sensor receipt minute plus the recorded within-minute order.
    for (const r of data) if (r.measured != null) byEnd.set(r.end, r);
    const scored = [...byEnd.values()].sort((a, b) => a.arrivalIndex - b.arrivalIndex);
    const selected = serial === Infinity ? scored : scored.slice(0, focus.prior);
    const values = names.map((name) => {
      let total = 0,
        covered = 0,
        width = 0,
        score = 0;
      for (const r of selected) {
        const a = r[name],
          error = Math.abs(a.point - r.measured);
        total += error;
        covered += +(error <= a.radius);
        width += 2 * a.radius;
        score += 0.5 * error + 0.1 * a.radius + Math.max(0, error - a.radius);
      }
      const n = selected.length;
      return {
        name,
        n,
        mae: n ? total / n : null,
        covered: n ? covered / n : null,
        width: n ? width / n : null,
        wis: n ? score / (1.5 * n) : null,
      };
    });
    const available = new Set(selected);
    const visible = data
      .filter((r) => r.serial <= serial)
      .map((r) => (available.has(r) ? r : { ...r, measured: null, received: null }));
    return { focus: visible.at(-1), data: visible, values };
  }
  S.PersonalReadout = Object.freeze({ channel, review, stats, names, leads });
})(globalThis.HWMStudio);
