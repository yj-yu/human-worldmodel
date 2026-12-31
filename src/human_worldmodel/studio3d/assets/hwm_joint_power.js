/* Sagittal power. Normalized kinetic profiles remain separate from the
 * constraints of the display rig and from the energy balance in the day model. */
(function (S) {
  'use strict';
  const D = S.JointPowerData,
    modes = ['group', 'full', 'learned'];
  const bound = (v, a, b) => Math.max(a, Math.min(v, b));
  function check(x, min, max) {
    if (!Number.isFinite(x) || x < min || x > max) throw new RangeError('power grid');
    return x;
  }
  const at = (row, phase) => {
    const f = ((row.length - 1) * check(phase, 0, 100)) / 100;
    const i = Math.floor(f);
    return i === row.length - 1 ? row[i] : row[i] + (f - i) * (row[i + 1] - row[i]);
  };
  const resize = (row, n) => Array.from({ length: n }, (_, i) => at(row, (100 * i) / (n - 1)));
  const blend = (a, b, t = 0.5) => (Array.isArray(a) ? a.map((v, i) => blend(v, b[i], t)) : a + (b - a) * t);
  const rowKeys = ['angle', 'moment', 'power', 'p10', 'p90', 'seconds', 'support'];
  function profile(speed, degrees) {
    check(speed, 0.8, 1.2);
    check(degrees, -10, 10);
    const i = speed <= 1 ? 0 : 1,
      u = bound((speed - D.speeds[i]) / 0.2, 0, 1);
    const j = Math.min(3, Math.floor((degrees + 10) / 5)),
      v = (degrees - D.degrees[j]) / 5;
    const out = { speed, degrees, grid: D.degrees.includes(degrees) && D.speeds.includes(speed) };
    for (const key of rowKeys) {
      const byGrade = (k) => blend(D.grid[i][k][key], D.grid[i + 1][k][key], u);
      out[key] = blend(byGrade(j), byGrade(j + 1), v);
    }
    return out;
  }
  // Magnitudes of the positive and negative areas. Split at the sample
  // values before the trapezoids, matching the study's integration rule.
  function integral(row, seconds) {
    check(seconds, 0.001, 20);
    const n = row.length;
    if (n < 2 || !row.every(Number.isFinite)) throw new RangeError('power curve');
    const gain = [0],
      loss = [0],
      dt = seconds / (2 * (n - 1));
    for (let i = 1; i < n; i++) {
      gain.push(gain[i - 1] + dt * (Math.max(0, row[i - 1]) + Math.max(0, row[i])));
      loss.push(loss[i - 1] + dt * (Math.max(0, -row[i - 1]) + Math.max(0, -row[i])));
    }
    const positive = gain.at(-1),
      negative = loss.at(-1);
    const peak = (s) => {
      let j = 0;
      for (let i = 1; i < n; i++) if (s * row[i] > s * row[j]) j = i;
      return { phase: (100 * j) / (n - 1), magnitude: Math.max(0, s * row[j]) };
    };
    return { gain, loss, positive, negative, net: positive - negative, high: peak(1), low: peak(-1) };
  }
  function cycle(raw) {
    // Only the visual angles need a closed seam. Preserve both endpoints
    // of every measured power, moment and angle curve in the numerical views.
    const { angle, speed, degrees, seconds, support } = raw;
    const series = angle.map((row) => {
      const delta = 0.5 * (row.at(-1) - row[0]);
      const circular = row.map((x, i) => {
        const t = i / (row.length - 1) - 0.5;
        const f = bound((Math.abs(t) - 0.46) / 0.04, 0, 1);
        return x - delta * f * f * (3 - 2 * f) * Math.sign(t);
      });
      return Array.from({ length: 100 }, (_, i) => at(circular, i));
    });
    // Some absolute foot orientations are on another angular branch.
    // Close the sagittal chain in relative angles before rotating to the belt.
    const [hip, knee, ankle, pelvis] = series;
    series.push(hip.map((x, i) => -90 - (x - pelvis[i] - knee[i] + ankle[i])));
    return { series, speed: speed * 3.6, degrees, cadence: 120 / seconds, support, limited: false };
  }
  const shift = (row, offset) => row.map((_, i) => row[(i + offset) % row.length]);
  function trial(samples, speed) {
    const n = samples?.[0]?.length;
    if (
      ![100, 150].includes(n) ||
      !Array.isArray(samples) ||
      samples.length !== 3 ||
      !samples.every(
        (row) =>
          Array.isArray(row) &&
          row.length === n &&
          Array.from(row).every((x) => Number.isFinite(x) && Math.abs(x) <= 20) &&
          row.some((x) => x !== 0),
      )
    )
      throw new RangeError('reference');
    if (!D.speeds.includes(speed) || (n === 100 && speed !== 1)) throw new RangeError('reference speed');
    return Object.freeze({
      kind: n === 150 ? 'belt' : 'ramp',
      speed,
      samples: Object.freeze(samples.map((row) => Object.freeze([...row]))),
    });
  }
  function example() {
    return Object.freeze({ ...trial(D.overground.power[0], 1), example: true });
  }
  function solve(speed, degrees, reference = null, method = 'learned') {
    const grid = profile(speed, degrees),
      flat = profile(speed, 0);
    const over = reference?.kind === 'ramp';
    let seconds = grid.seconds,
      power = grid.power,
      actual = null,
      base = flat.power,
      level = flat.power,
      b = null;
    if (reference) {
      const { samples, kind } = trial(reference.samples, reference.speed);
      if (
        reference.kind !== kind ||
        speed !== reference.speed ||
        !modes.includes(method) ||
        Math.abs(degrees) !== (over ? 10 : 5)
      )
        throw new RangeError('calibrated condition');
      const side = Number(degrees > 0),
        n = samples[0].length;
      const endpoint = profile(speed, degrees > 0 ? 10 : -10);
      if (!over) seconds = blend(flat.seconds, endpoint.seconds);
      level = samples;
      // Profiles are displayed from heel strike. For the independent lab
      // the stored ascent outcome begins near toe-off. The fixed 36-bin
      // shift reindexes only the measured overlay, preserving the comparison.
      if (
        over &&
        reference.example &&
        samples.every((r, j) => r.every((x, i) => x === D.overground.power[0][j][i]))
      ) {
        actual = D.overground.power[side + 1].map((row) => shift(row, side * D.overground.shift));
      }
      const group = flat.power.map((row) => resize(row, n));
      base = endpoint.power.map((row) => resize(row, n));
      if (!over) base = blend(group, base);
      b = D.b[side].map((x) => (method === 'full' ? 1 : method === 'group' ? 0 : over ? x : (1 + x) / 2));
      power = base.map((row, j) => row.map((y, i) => y + b[j] * (samples[j][i] - group[j][i])));
    }
    const work = power.map((row) => integral(row, seconds));
    const baseWork = base.map((row) => integral(row, reference ? seconds : flat.seconds));
    return {
      ...grid,
      seconds,
      power,
      work,
      base,
      baseWork,
      actual,
      level,
      b,
      over,
      method: reference ? method : 'population',
      native: cycle({ ...grid, seconds }),
      levelPose: cycle(flat),
    };
  }
  function reading(run, phase, mass = 1) {
    if (mass !== 1) check(mass, 25, 250);
    check(phase, 0, 100);
    const sample = (row, scale = mass) => at(row, phase) * scale;
    return run.power.map((row, j) => {
      const w = run.work[j],
        p = sample(row),
        base = sample(run.base[j]);
      return {
        power: p,
        base,
        change: p - base,
        angle: sample(run.angle[j], 1),
        moment: sample(run.moment[j]),
        positive: w.positive * mass,
        negative: w.negative * mass,
        net: w.net * mass,
        gain: sample(w.gain),
        loss: sample(w.loss),
        peak: w.high.magnitude * mass,
        trough: w.low.magnitude * mass,
        actual: run.actual ? sample(run.actual[j]) : null,
      };
    });
  }
  function errors(which, speed, degrees, joint) {
    const belt = which === 'treadmill',
      index = D.speeds.indexOf(speed);
    const row = D.validation.phaseMAE[which],
      j = Number(degrees > 0);
    if (
      !Array.isArray(row) ||
      index < 0 ||
      ![0, 1, 2].includes(joint) ||
      Math.abs(degrees) !== (belt ? 5 : 10) ||
      (!belt && speed !== 1)
    )
      throw new RangeError('validation selection');
    // Local fits align ascent from the other participants' force profiles.
    // Direct transfer uses its pre-specified lag with no local training.
    const align = which === 'local' ? D.overground.localShift : D.overground.shift;
    return row.map((x) => (belt ? x[index][j][joint] : shift(x[j][joint], j * align)));
  }
  S.JointPower = Object.freeze({ at, profile, integral, trial, example, solve, reading, errors });
})(globalThis.HWMStudio);
