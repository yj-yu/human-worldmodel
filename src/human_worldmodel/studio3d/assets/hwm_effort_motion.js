/* Independent motion references. Ankle timing is pooled over stable
 * windows, never supplied to an individual gas or pulse forecast. */
(function (S) {
  'use strict';
  const A = S.GaitRig.skeleton,
    T = S.EffortTask,
    D = S.EffortData;
  const frac = (x) => x - Math.floor(x);
  const cache = new Map();
  const seconds = 1.25;
  function template(code) {
    const spec = T.value(code);
    if (cache.has(code)) return cache.get(code);
    const { kind, speed, angle } = spec;
    const sample = D.cadence[code];
    const median = sample.quartiles?.[1] ?? null;
    const track = kind !== 'cycle' && kind !== 'stairs';
    const sign = kind === 'back' ? -1 : 1;
    let group,
      rate,
      source,
      proxy = false,
      artSpeed = null;
    if (track) {
      const amount = speed * 3.6;
      let base;
      if (kind === 'run') {
        base = S.RunRig.group(amount);
      } else if (kind === 'incline' || speed >= 0.8) {
        base = S.Incline.laboratory(amount, angle);
      } else {
        const delta = (p) => Math.abs(p.speed - amount);
        base = S.GaitData.speeds.reduce((a, b) => (delta(a) < delta(b) ? a : b));
      }
      artSpeed = base.speed / 3.6;
      proxy = Math.abs(artSpeed - speed) > 0.0001 || sign < 0;
      rate = median ?? base.motion.cadence;
      source = median ? 'ankle' : 'template';
      // Match the stance travel to the requested belt speed. Keep the
      // existing joint trajectory and foot solver when a pose hits a limit.
      group = { ...base, motion: { ...base.motion, cadence: rate } };
      if (kind === 'run') group.motion.stride = (120 * speed) / rate;
      else group.speed = amount;
    } else if (kind === 'stairs') {
      group = S.StairsRig.reference('up', 146, 'loop');
      rate = median ?? D.stairRhythm[code - 19];
      source = median ? 'ankle' : 'spectral';
      proxy = true;
    } else {
      rate = spec.rpm;
      source = 'command';
      proxy = true;
    }
    const row = Object.freeze({
      ...spec,
      source,
      proxy,
      artSpeed,
      median,
      group,
      sign,
      track,
      rate,
      perCycle: kind === 'cycle' ? 1 : 2,
      n: sample.contributors,
    });
    cache.set(code, row);
    return row;
  }
  function clock(before, after, horizon = 120) {
    if (![120, 225].includes(horizon)) throw new RangeError('elapsed');
    const a = template(before),
      b = template(after);
    if (a.task !== b.task) throw new RangeError('effort-kind');
    function settings(s) {
      if (!Number.isFinite(s) || s < -120 || s > horizon) throw new RangeError('elapsed');
      const u = Math.max(0, Math.min(1, s / seconds));
      const w = u * u * u * (10 - 15 * u + 6 * u * u);
      // Integral of the same quintic as the pose. No phase reset.
      const area = seconds * u ** 4 * (2.5 - 3 * u + u * u) + Math.max(0, s - seconds);
      const rate = (v, q) => v + w * (q - v);
      const integral = (v, q) => v * s + (q - v) * area;
      const row = s < 0 ? a : b;
      const cycles = integral(a.rate, b.rate) / (60 * row.perCycle);
      const phase = 100 * frac(0.132 + row.sign * cycles);
      const angle = rate(a.angle, b.angle);
      const travel = row.track ? row.sign * integral(a.speed, b.speed) : 0;
      return {
        row,
        u,
        phase,
        angle,
        rate: rate(a.rate, b.rate),
        cycles,
        travel,
        speed: row.track ? rate(a.speed, b.speed) : null,
      };
    }
    function frame(s) {
      const f = settings(s);
      const { row, phase, u } = f;
      if (row.kind === 'cycle') return { ...f, pose: S.PedalRig.frame(phase) };
      if (row.kind === 'stairs') return { ...f, pose: S.StairsRig.pose(row.group, phase / 50) };
      const start = S.WorldStride.makePose(u >= 1 ? b : a, phase);
      const end = u === 0 || u === 1 || a === b ? start : S.WorldStride.makePose(b, phase);
      const body = S.StrideTransition.join(start, end, u);
      const clearance = Math.max(0, Math.min(...body.markers.map((m) => m.contact[1])));
      return { ...f, clearance, pose: S.ReachRig.walk(S.Incline.tilt(body, f.angle)) };
    }
    return Object.freeze({ a, b, settings, frame });
  }
  function wear(f, detail = true, kit = true) {
    if (f.row.kind === 'stairs') return S.StairsStage.wear(f.row.group, f.pose, detail, kit, true);
    if (f.row.kind === 'cycle') return f.pose;
    return S.CooldownHardware.wear(f, 0, -1, detail, kit ? 'training' : 'shoes');
  }
  S.EffortMotion = Object.freeze({ template, clock, wear, seconds });
})(globalThis.HWMStudio);
