/* One or two completed reference revolutions. Only the selected power,
 * cadence and time interval can be applied to the whole-body model. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.PedalModel;
  const header = 'rpm,watts,degree,moment_Nm',
    maxSize = 98304;
  const degrees = Array.from({ length: 360 }, (_, i) => i);
  const theta = (i) => (i * Math.PI) / 180;
  const number = (x) => (Number.isFinite(x) ? String(Number(x.toFixed(6))) : '');
  function read(text) {
    if (typeof text !== 'string' || text.length > maxSize) throw new RangeError('file');
    const lines = text
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    if (lines.shift() !== header || ![360, 720].includes(lines.length)) throw new RangeError('file');
    const seen = new Map();
    for (const line of lines) {
      const parts = line.split(',').map((x) => x.trim());
      if (parts.length !== 4 || !parts.every((v) => /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(v)))
        throw new RangeError('file');
      const [rpm, watts, angle, load] = parts.map(Number);
      if (!M.supported(watts, rpm)) throw new RangeError('setting');
      if (!Number.isInteger(angle) || angle < 0 || angle >= 360 || Math.abs(load) > 1000)
        throw new RangeError('file');
      const key = watts + '/' + rpm;
      if (!seen.has(key)) seen.set(key, { watts, rpm, moment: new Float64Array(360).fill(NaN) });
      const ref = seen.get(key);
      if (seen.size > 2 || !Number.isNaN(ref.moment[angle])) throw new RangeError('file');
      ref.moment[angle] = load;
    }
    const refs = [...seen.values()];
    if (refs.some((r) => !r.moment.every(Number.isFinite))) throw new RangeError('file');
    return refs;
  }
  // Deterministic practice inputs. A synthetic perturbation of the fitted
  // mean shows the mechanism. It is never included in the study results.
  function example() {
    const rows = [header];
    for (const [rpm, watts] of [
      [80, 210],
      [60, 157],
    ]) {
      const f = M.predict(watts, rpm);
      for (const i of degrees) {
        const t = theta(i);
        const v = 0.94 * f.moment(t - 0.09) + 1.4 + 2 * Math.cos(2 * t) + (rpm - 80) * 0.13 * Math.sin(t);
        rows.push([rpm, watts, i, number(v)].join(','));
      }
    }
    return rows.join('\n') + '\n';
  }
  function forecast(watts, rpm, learner) {
    const model = M.predict(watts, rpm);
    if (!model) return null;
    const personal = learner.predict(watts, rpm);
    const moment = learner.count ? personal.adaptive : model.moment;
    const compare = learner.count ? personal.population : model.baseline;
    const trace = degrees.map((i) => moment(theta(i)));
    const other = degrees.map((i) => compare(theta(i)));
    const peak = trace.reduce((k, v, i) => (Math.abs(v) > Math.abs(trace[k]) ? i : k), 0);
    const delta = trace.reduce((sum, v, i) => sum + Math.abs(v - other[i]), 0) / 360;
    return { ...model, trace, other, peak, delta, used: personal.used, personal, conditioned: !!learner.count };
  }
  function records(watts, rpm, learner, synthetic) {
    const f = forecast(watts, rpm, learner);
    const columns = [
      'rpm',
      'watts',
      'degree',
      'display_left_knee_deg',
      'torque_Nm',
      'torque_only_Nm',
      'population_Nm',
      'carry_Nm',
      'adaptive_Nm',
      'references',
      'observed_setting',
      'synthetic_reference',
      'on_study_grid',
    ];
    const rows = degrees.map((i) => {
      const t = theta(i);
      return [
        rpm,
        watts,
        i,
        M.leg(1, t).flex,
        M.torque(watts, rpm),
        f?.baseline(t),
        f?.personal.population(t),
        f?.personal.carry?.(t),
        f?.conditioned ? f.trace[i] : undefined,
        learner.count,
        +!!f?.used,
        +!!(synthetic && learner.count),
        +!!f?.grid,
      ]
        .map(number)
        .join(',');
    });
    return [columns.join(','), ...rows].join('\n') + '\n';
  }
  function branch(st, watts, rpm, duration) {
    const target = S.Dynamics.makeEvent('ergometer', st.minute, { amount: watts, rpm, duration });
    return S.RunTrial.changeExercise(st, target, 'oxygen');
  }
  S.PedalTrial = Object.freeze({ read, example, records, forecast, branch, maxSize, header });
})(globalThis);
