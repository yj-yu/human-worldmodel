/* Auditory guidance clocks. Plain, numeric local CSV only. The optional
 * chest channel is never passed to a clock or a candidate trajectory.
 * All windows are right-closed, including those used for re-issues. */
(function (S) {
  'use strict';
  const R = S.Rhythm;
  const headers = {
    control: [
      'time_s,step_frequency_hz,respiratory_signal',
      'time_s,gyro_x_deg_s,step_frequency_hz,activity_active,locomotion_output_active,coasting,respiratory_signal,cue_suppressed',
    ],
    belt: ['time_s,resp', 'time_s,resp,acc_x,acc_y,acc_z'],
  };
  const maxFile = 24000000,
    maxSeconds = 600;
  const ok = (v, k) => {
    if (!v) throw new RangeError(k);
  };
  const valid = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const read = (raw, i) => {
    const s = raw[i].trim();
    ok(s.length < 42 && valid.test(s) && Number.isFinite(Number(s)), 'number');
    return Number(s);
  };
  function decode(text, kind) {
    ok(typeof text === 'string' && text.length < maxFile && Object.hasOwn(headers, kind), 'file');
    const list = text.trim().split(/\r?\n/u);
    const layout = headers[kind].indexOf(list[0]);
    ok(layout >= 0, 'header');
    const n = list.length - 1,
      count = list[0].split(',').length;
    const control = kind === 'control',
      rate = control ? 100 : 400;
    ok(n >= 30 * rate + 1 && n <= maxSeconds * rate + 1, 'size');
    const values = control ? new Float64Array(n) : new Float64Array(1 + Math.floor((n - 1) / 40));
    const step = control ? new Float64Array(n) : null;
    const enabled = control ? new Uint8Array(n) : null;
    if (!control) values[0] = NaN;
    let sum = 0;
    for (let j = 0; j < n; j++) {
      const part = list[j + 1].split(',');
      ok(part.length === count, 'header');
      ok(Math.abs(read(part, 0) - j / rate) < 0.00001, 'time');
      if (control) {
        const hz = read(part, layout ? 2 : 1);
        const flags = layout ? [3, 4, 5, 7].map((k) => read(part, k)) : [1, 1, 0, 0];
        ok(
          flags.every((v) => v === 0 || v === 1),
          'number',
        );
        step[j] = hz;
        enabled[j] = Number(flags[0] && flags[1] && !flags[2] && !flags[3] && hz > 0);
        values[j] = read(part, layout ? 6 : 2);
      } else if (j) {
        sum += read(part, 1);
        if (j % 40 === 0) {
          values[j / 40] = sum / 40;
          sum = 0;
        }
      }
    }
    return control ? { hz: step, signal: values, enabled } : values;
  }
  function stepsAt(log, steps, second) {
    ok(Number.isFinite(steps) && steps >= 3 && steps <= 8, 'steps');
    const i = Math.round(100 * second);
    ok(i >= 300 && i < log.hz.length && Math.abs(i / 100 - second) < 1e-6, 'time');
    const recent = log.hz.slice(i - 299, i + 1).sort();
    if (log.enabled)
      ok(log.enabled[i] && log.enabled.slice(i - 299, i + 1).reduce((a, b) => a + b) >= 270, 'missing');
    const n = recent.length;
    const cadence = 30 * (recent[n >> 1] + recent[(n - 1) >> 1]);
    const f = cadence / (60 * steps);
    ok(f >= 0.1 && f <= 1, 'missing');
    return { cadence, f, i };
  }
  function window(log, steps, second) {
    const { cadence, f, i } = stepsAt(log, steps, second);
    let cc = 0,
      cs = 0,
      ss = 0,
      yc = 0,
      ys = 0;
    for (let j = -49; j <= 0; j++) {
      const theta = (2 * Math.PI * f * j) / 100;
      const c = Math.cos(theta),
        s = Math.sin(theta),
        v = log.signal[i + j];
      cc += c * c;
      cs += c * s;
      ss += s * s;
      yc += v * c;
      ys += v * s;
    }
    const det = cc * ss - cs ** 2;
    ok(det > 1e-9, 'phase');
    const a = (ss * yc - cs * ys) / det,
      b = (cc * ys - cs * yc) / det;
    const norm = Math.hypot(a, b);
    ok(norm >= 0.1 && Number.isFinite(norm), 'phase');
    return { cadence, f, cue: [a / norm, b / norm] };
  }
  function meanCadence(log, second) {
    const i = Math.round(100 * second);
    ok(i >= 3000 && i < log.hz.length, 'time');
    let total = 0,
      n = 0;
    for (let j = i - 2999; j <= i; j++) {
      if (log.enabled ? log.enabled[j] : Number.isFinite(log.hz[j]) && log.hz[j] > 0) {
        n++;
        total += log.hz[j];
      }
    }
    ok(n >= 2700, 'missing');
    return (60 * total) / n;
  }
  function fitRate(current, prior, free, steps, at) {
    ok(free >= 60 && free <= 150 && Number.isFinite(free), 'free');
    const x = [
      1,
      Math.log(current / prior) / 0.04,
      Math.log(free / prior) / 0.04,
      Math.log(prior / 102) / 0.1,
      Math.log(steps / 5) / 0.5,
      (at - 168) / 48,
    ];
    const { coefficients } = S.RhythmData.cadence;
    return prior * Math.exp(coefficients.reduce((a, w, j) => a + x[j] * w, 0));
  }
  function path(steps, cadence, cue) {
    const hz = cadence / (60 * steps);
    const anchor = cue ? { cue, chest: R.target(cue, hz) } : R.initial(hz);
    return { cadence, hz, anchor, trace: [] };
  }
  function add(p, from, until) {
    const state = R.transition(p.anchor, p.hz, from);
    const first = state.chest[0];
    let previous = first;
    for (let t = from + 0.5; t <= until; t += 0.5) {
      const value = R.transition(p.anchor, p.hz, t).chest[0];
      p.trace.push([previous, value]);
      previous = value;
    }
    return p;
  }
  function predict(log, steps, at, free = null) {
    const { cadence, cue } = window(log, steps, at);
    const prior = meanCadence(log, at);
    const anchor = {
      current: path(steps, cadence, cue),
      arbitrary: path(steps, cadence, null),
      trailing: path(steps, prior, cue),
    };
    if (free != null) {
      ok([120, 144, 168, 192, 216].includes(at), 'fitted');
      anchor.fitted = path(steps, fitRate(cadence, prior, free, steps, at), cue);
    }
    for (const p of Object.values(anchor)) add(p, 0, 24);
    return anchor;
  }
  // A sequence of shorter, renewed predictions. A rate refresh has access
  // to a new cadence only. Reconstruct a new cue just for the fresh series.
  function updates(log, steps, at) {
    const initial = window(log, steps, at);
    const rate = path(steps, initial.cadence, initial.cue),
      fresh = path(steps, initial.cadence, initial.cue);
    let cue = initial.cue,
      phaseReady = true;
    for (let t = 0; t < 24; t += 2) {
      if ((at + t) * 100 > log.hz.length - 1) return {};
      const c = stepsAt(log, steps, at + t);
      const local = path(steps, c.cadence, cue);
      rate.trace.push(...add(local, 0, 2).trace);
      if (phaseReady) {
        try {
          const newCue = t === 0 ? initial.cue : window(log, steps, at + t).cue;
          fresh.trace.push(...add(path(steps, c.cadence, newCue), 0, 2).trace);
        } catch (e) {
          if (e.message !== 'phase') throw e;
          phaseReady = false;
        }
      }
      cue = R.transition(local.anchor, c.f, 2).cue;
    }
    return phaseReady ? { rate, fresh } : { rate };
  }
  function observed(belt, at) {
    const i = Math.round(10 * at);
    ok(i >= 300 && i + 240 < belt.length && Math.abs(i / 10 - at) < 1e-6, 'belt');
    const bins = belt.slice(i - 299, i + 1);
    const avg = bins.reduce((a, b) => a + b, 0) / 300;
    const sd = Math.sqrt(bins.reduce((a, b) => a + (b - avg) ** 2, 0) / 300);
    ok(sd > 1e-10 && Number.isFinite(sd), 'belt');
    return Array.from({ length: 49 }, (_, k) => (belt[i + 5 * k] - avg) / sd);
  }
  function compare(p, y, first = 0, end = 24) {
    ok(
      Number.isInteger(first * 2) &&
        Number.isInteger(end * 2) &&
        first >= 0 &&
        end <= 24 &&
        first < end &&
        p.trace.length === 48 &&
        y.length === 49,
      'time',
    );
    let correct = 0,
      error = 0;
    for (let j = first * 2; j < end * 2; j++) {
      const [a, b] = p.trace[j];
      correct += 0.5 + 0.5 * Math.sign(b - a) * Math.sign(y[j + 1] - y[j]);
      error += Math.abs(b - y[j + 1]);
    }
    const n = 2 * (end - first);
    return { agreement: correct / n, mae: error / n, n };
  }
  S.RhythmSync = Object.freeze({
    decode,
    stepsAt,
    window,
    meanCadence,
    fitRate,
    predict,
    updates,
    observed,
    compare,
    maxFile,
    maxSeconds,
    headers,
  });
})(globalThis.HWMStudio);
