/* Mean regional flow. The pulse and distribution views read the same
 * harmonic solution. See tools/evidence/LEG_FLOW.md for the exercise
 * sample, the extrapolation below 30% reserve and the DC constraint.
 */
(function (S) {
  'use strict';
  const P = S.PulseWave;
  // Together these cuts intercept every root-to-terminal route once.
  const regions = [
    ['head', [5, 6, 15, 20]],
    ['arms', [7, 21]],
    ['trunk', [26, 29, 34, 40]],
    ['renal', [36, 38]],
    ['pelvis', [45, 51]],
    ['legs', [44, 50]],
  ].map(([key, ids]) => Object.freeze({ key, ids: Object.freeze(ids) }));
  // Only the fitted load range supports a cycling estimate. Ramp to the
  // observed share as metabolic demand rises. Do not allocate unrelated
  // changes in output (heat, emotional drive, caffeine) to the leg bed.
  function drive(day, t, enabled = true) {
    if (!Number.isInteger(t) || t < 0 || t > day.n) throw RangeError('Perfusion time');
    const { flow, fitness, mass } = day.person,
      output = day.data.flow[t];
    const { gait, pedal, gain } = day.locomotion;
    const reserve = gait[t] + pedal[t];
    const additional = Math.min(Math.max(0, output - flow), (gain * reserve * (fitness - 3.5) * mass) / 1000);
    const exposure =
      reserve > 1e-7 ? Math.min(1, reserve / 0.3) * Math.min(1, (flow + additional) / output) : 0;
    const fixed = P.fixedShare(),
      target = fixed + exposure * (S.PerfusionData.share - fixed);
    const activity = exposure === 0 ? 'rest' : gait[t] > 1e-7 ? 'gait' : 'pedal';
    const recovering =
      exposure > 0 &&
      !day.events.some(
        (e) => ['walk', 'run', 'ergometer', 'cycle'].includes(e.kind) && t > e.at && t <= e.at + e.duration,
      );
    return {
      activity,
      recovering,
      reserve,
      additional,
      exposure,
      fixed,
      target,
      enabled,
      output,
      high: output > S.PerfusionData.maxOutput,
      legShare: enabled && exposure > 0 ? target : 0,
      restFraction: enabled && exposure > 0 ? 1 - additional / output : 0,
    };
  }
  function calculate(day, t, speed = 1, enabled = true) {
    const d = drive(day, t, enabled),
      { hr, stroke } = day.data;
    const run = P.solve(hr[t], stroke[t], speed, d.legShare, d.restFraction);
    return { run, drive: d };
  }
  const allocations = new WeakMap();
  function distribution(run) {
    if (allocations.has(run)) return allocations.get(run);
    const result = regions.map(({ key, ids }) => {
      const flow = ids.reduce((sum, id) => sum + run.q[run.width * run.model.rows[id].first], 0);
      return Object.freeze({ key, litres: 0.06 * flow, share: flow / run.mean });
    });
    allocations.set(run, Object.freeze(result));
    return result;
  }
  function shares(model) {
    const m = P.meanFractions(model);
    return regions.map((r) => r.ids.reduce((s, id) => s + m[id], 0));
  }
  let base;
  const fixed = () => (base ??= Object.freeze(shares(P.tree())));
  const alternative = (d) =>
    d.exposure ? shares(P.recruit(P.tree(), d.target, 1 - d.additional / d.output)) : fixed();
  const colors = ['#88cfff', '#bdabff', '#ffb37e', '#ff92b8', '#f4d281', '#6fefd4'];
  const levels = Object.freeze([0.17, 0.035, 0.18, 0.035, 0.03, 0, 0.65, 1]);
  // These are anatomical landmarks for the six network cuts. A muscle
  // visibly identifies a region. It is not assigned a voxel blood flow.
  function classify({ group, key, bounds }) {
    const [x, y] = bounds.center;
    switch (group) {
      case 'brain':
      case 'brainstem':
      case 'cerebellum':
      case 'eyeball':
        return 1;
      case 'upper arm':
      case 'deltoids':
        return 2;
      case 'bile':
      case 'spleen':
      case 'liver':
        return 3;
      case 'digestive':
        return y < 1.3 ? 3 : 0;
      case 'kidney':
        return 4;
      case 'gluteals':
        return 5;
      case 'urinary':
        return key === 'FJ3149' ? 5 : 0;
      case 'quadriceps':
      case 'calf':
      case 'hamstrings':
        return 6;
      case 'muscle':
        if (/^FJ145[145]M?$/.test(key)) return 3;
        if (Math.abs(x) > 0.182 && y > 0.58 && y < 1.4) return 2;
        return y < 0.82 && Math.abs(x) < 0.155 ? 6 : 0;
      default:
        return 0;
    }
  }
  let parts;
  function membership() {
    if (parts) return parts;
    const codes = new Uint8Array(4096),
      words = new Uint32Array(512);
    for (const p of S.Body.anatomy().ranges.values()) {
      const k = classify(p);
      if (!k) continue;
      codes[p.id] = k;
      words[p.id >> 3] |= k << ((p.id & 7) * 4);
    }
    return (parts = { codes, words });
  }
  function tints(run, focus) {
    const data = distribution(run),
      rgba = new Float32Array(6 * 4);
    for (let i = 0; i < data.length; i++) {
      const active = i === focus;
      const fill = Math.min(1, Math.sqrt(data[i].share / 0.65));
      const c = parseInt(colors[i].slice(1), 16);
      const value = (active ? 1.06 : 0.72) + 0.39 * fill;
      for (let k = 0; k < 3; k++) rgba[i * 4 + k] = (value * ((c >> (16 - 8 * k)) & 255)) / 255;
      rgba[i * 4 + 3] = (active ? 0.69 : 0.29) + 0.22 * fill;
    }
    return { ...membership(), rgba, levels };
  }
  S.Perfusion = Object.freeze({
    fixed,
    alternative,
    colors: Object.freeze(colors),
    classify,
    tints,
    drive,
    regions: Object.freeze(regions),
    calculate,
    distribution,
  });
})(globalThis.HWMStudio);
