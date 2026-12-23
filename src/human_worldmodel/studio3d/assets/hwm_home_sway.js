/* Quiet standing. The moving figure uses PDS v1 eye and floor conditions.
 * Every forecast keeps the original open-eye, rigid-floor regressions.
 * Inputs to the animator are seconds, outputs are horizontal millimetres
 * in the order [anterior, right] for pelvis, shoulders, head. See SWAY.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    data = S.SwayData;
  const tau = 2 * Math.PI;
  function preset(condition) {
    if (!['OR', 'CR', 'OF', 'CF'].includes(condition)) throw new RangeError('Unknown stance condition');
    return S.SwayTasks.conditions[condition];
  }
  function oscillators(seed, condition = 'OR') {
    const modes = condition === 'OR' ? data.modes : preset(condition).modes;
    let state = seed >>> 0;
    const random = () => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const waves = [];
    let k = 0;
    // Pair the real and imaginary columns of 2 * chol(S). Share
    // each mode's phase across the whole chain, never across modes.
    for (let bin = 1; bin <= data.bins; bin++) {
      for (let first = 0; first < 6; first++) {
        const omega = (tau * (bin + 0.9 * (random() - 0.5))) / data.duration;
        const phase = tau * random();
        const offset = k;
        let last = first;
        for (let channel = first; channel < 6; channel++, k += 2) {
          if (modes[k] || modes[k + 1]) last = channel + 1;
        }
        if (last > first) waves.push({ omega, phase, first, last, offset });
      }
    }
    // Direct evaluation makes a backwards seek independent of frame rate.
    return function sample(seconds) {
      const y = [0, 0, 0, 0, 0, 0];
      for (const w of waves) {
        const theta = w.phase + w.omega * seconds;
        const cos = Math.cos(theta),
          sin = Math.sin(theta);
        let i = w.offset;
        for (let j = w.first; j < w.last; j++, i += 2) y[j] += modes[i] * cos + modes[i + 1] * sin;
      }
      return y.map((v) => v / data.units);
    };
  }
  const sample = oscillators(data.seed);
  // Limit radial displacement smoothly near the end of each segment's
  // available excursion. Ordinary millimetre-scale movement is unchanged.
  function bound(x, y, radius) {
    const r = Math.hypot(x, y);
    const start = radius * 0.75;
    const k = r < start ? 1 : (start + (radius - start) * Math.tanh((r - start) / (radius - start))) / r;
    return [x * k, y * k];
  }
  function limited(values) {
    const [a, r] = bound(values[0], values[1], 38);
    const [da, dr] = bound(values[2] - values[0], values[3] - values[1], 27);
    const [ha, hr] = bound(values[4] - values[2], values[5] - values[3], 16);
    return [a, r, a + da, r + dr, a + da + ha, r + dr + hr];
  }
  const at = (seconds) => limited(sample(seconds));
  // The stance rig faces -Z. Rotate the chest about the moving pelvis, then
  // solve the head independently about a second joint inside the collar.
  function pose(seconds, mm = at(seconds)) {
    const [p, x, a, r, h, u] = mm.map((q) => q * 0.001);
    const bend = -Math.asin((r - x) / 0.45);
    const lean = Math.asin((Math.sin(0.035) + (a - p) / 0.45) / Math.cos(bend));
    const frame = S.HomeMesh.basis(0, bend, -lean);
    const base = 0.542,
      length = 0.684 - base,
      back = -0.022;
    const dx = u - x - base * frame[1][0];
    const dz = back * Math.cos(0.035) - 0.684 * Math.sin(0.035) - h + p - base * frame[1][2];
    const dy = Math.sqrt(length ** 2 + back ** 2 - dx ** 2 - dz ** 2);
    const [lx, ly, lz] = frame.map(([a, b, c]) => a * dx + b * dy + c * dz);
    const roll = -Math.asin(lx / length);
    const pitch = Math.atan2(lz, ly) - Math.atan2(back, length * Math.cos(roll));
    // Keep the same distance from the midpoint between the ankles.
    const drop = 0.87186 - Math.sqrt(0.87186 ** 2 - x * x - p * p);
    return { seconds, x, z: -p, drop, bend, lean, neck: { base, roll, pitch, tip: [lx, base + ly, lz] } };
  }
  // No forward samples here. Each coefficient multiplies a displacement
  // from a past frame to the last frame the observer has seen.
  function forecast(read) {
    const now = read(0);
    const joint = now.slice(4);
    const separate = now.slice(4);
    let k = 0;
    for (const lag of data.lags) {
      const before = read(lag);
      for (let j = 0; j < 6; j++, k++) {
        const d = now[j] - before[j];
        for (let axis = 0; axis < 2; axis++) {
          joint[axis] += d * data.joint[k][axis];
          separate[axis] += d * data.separate[k][axis];
        }
      }
    }
    return { joint, separate };
  }
  // One synthetic person has a shared eyes-open speed and a correlated
  // three-task residual. No raw marker record or demographic is loaded.
  function traits(seed) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Invalid motion seed');
    let state = (Math.imul(seed, 2654435761) ^ 0x56ad71c3) >>> 0;
    function draw() {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return (state + 0.5) / 4294967296;
    }
    const z = () => Math.sqrt(-2 * Math.log(draw())) * Math.cos(tau * draw());
    const p = S.SwayProfiles;
    let reference;
    do {
      reference = Math.round(Math.exp(p.x_mean + p.x_sd * z()) * 10) / 10;
    } while (reference < 4 || reference > 11);
    const shifts = [z(), z(), z()];
    const residual = p.residual.map((row) => row.reduce((v, a, i) => v + a * shifts[i], 0));
    return { reference, residual };
  }
  function profile(reference, mode = 'regression', seed = data.seed) {
    if (!Number.isFinite(reference) || reference < 4 || reference > 11)
      throw new RangeError('Expected 4–11 mm/s');
    if (!['regression', 'ratio', 'sample'].includes(mode)) throw new RangeError('Unknown speed method');
    const p = S.SwayProfiles;
    const { residual } = traits(seed);
    const target = { OR: reference };
    p.tasks.forEach((task, i) => {
      const f = p.regression[task];
      const x = Math.log(reference);
      const y =
        mode === 'ratio'
          ? x + f.y_mean - f.x_mean
          : f.intercept + f.slope * x + (mode === 'sample' ? residual[i] : 0);
      target[task] = Math.exp(y);
    });
    const scale = {};
    for (const c of Object.keys(target)) scale[c] = target[c] / p.expected[c];
    return Object.freeze({
      reference,
      mode,
      seed,
      target: Object.freeze(target),
      scale: Object.freeze(scale),
    });
  }
  const person = (seed) => profile(traits(seed).reference, 'sample', seed);

  function source(start, condition, seed) {
    const draw = condition === 'OR' && seed === data.seed ? sample : oscillators(seed, condition);
    const values = new Map();
    return Object.freeze({
      start,
      condition,
      seed,
      read(i) {
        if (!values.has(i)) values.set(i, draw(start + i / data.rate));
        return values.get(i);
      },
    });
  }
  // A separate 60 s clip never advances the body's clock. Expose *current*
  // position vs forecasts issued 250 ms earlier, so the chart can be scrubbed
  // without giving the predictor a future sample. Negative ticks are warm-up.
  function clip(start = 0, condition = 'OR', model = null, raw = null) {
    const task = preset(condition);
    const seed = model?.seed ?? data.seed;
    const amp = model?.scale[condition] ?? 1;
    if (raw && (raw.start !== start || raw.condition !== condition || raw.seed !== seed))
      throw new Error('Wrong motion cache');
    raw ??= source(start, condition, seed);
    const rate = data.rate;
    const count = 60 * rate;
    const values = new Map(),
      frames = new Map();
    function point(i) {
      if (!values.has(i)) {
        const y = raw.read(i);
        values.set(i, limited(amp === 1 ? y : y.map((value) => value * amp)));
      }
      return values.get(i);
    }
    function read(i) {
      if (!frames.has(i)) {
        const now = point(i);
        const { joint, separate } = forecast((lag) => point(i - data.horizon - lag));
        const error = ([a, r]) => Math.hypot(now[4] - a, now[5] - r);
        frames.set(i, { now, joint, separate, errors: [error(joint), error(separate)] });
      }
      return frames.get(i);
    }
    function csv() {
      const extras = model
        ? [
            condition,
            model.mode,
            model.seed,
            model.reference,
            model.target[condition].toFixed(6),
            summary().headSpeed.toFixed(6),
            amp.toFixed(9),
          ]
        : [];
      const rows = [
        'elapsed_s,issued_s,pelvis_anterior_mm,pelvis_right_mm,shoulder_anterior_mm,shoulder_right_mm,head_anterior_mm,head_right_mm,joint_pred_anterior_mm,joint_pred_right_mm,axis_pred_anterior_mm,axis_pred_right_mm,joint_error_mm,axis_error_mm' +
          (model
            ? ',condition,speed_model,synthetic_seed,baseline_mm_s,model_speed_mm_s,clip_mean_mm_s,amplitude_gain'
            : ''),
      ];
      for (let i = 0; i <= count; i++) {
        const { now, joint, separate, errors } = read(i);
        rows.push(
          [
            i / rate,
            (i - data.horizon) / rate,
            ...[...now, ...joint, ...separate, ...errors].map((n) => n.toFixed(6)),
            ...extras,
          ].join(','),
        );
      }
      return rows.join('\r\n') + '\r\n';
    }
    // Use the same half-open 60 s interval as the source. The optional
    // terminal sample in the CSV closes the scrubber at exactly 60 s.
    let headSpeed;
    function summary() {
      if (headSpeed == null) {
        let length = 0;
        for (let i = 1; i < count; i++) {
          const a = point(i - 1),
            b = point(i);
          length += Math.hypot(b[4] - a[4], b[5] - a[5]);
        }
        headSpeed = (length * rate) / (count - 1);
      }
      return { headSpeed, observed: task.speed, people: task.people };
    }
    return Object.freeze({ read, point, csv, count, start, condition, summary, model });
  }
  S.HomeSway = Object.freeze({
    clip,
    preset,
    source,
    profile,
    person,
    seed: data.seed,
    sample,
    oscillators,
    limited,
    at,
    pose,
    forecast,
    rate: data.rate,
    horizon: data.horizon,
  });
})(globalThis);
