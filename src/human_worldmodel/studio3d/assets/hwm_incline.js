/* Nominal speeds in km/h, angles in degrees, grade in percent.
 * Interpolate the pooled, normalized sagittal profiles from Reznick et al.
 * The renderer solves the two feet in belt coordinates. Only then is the
 * entire pose rotated back into the vertical world frame. */
(function (S) {
  'use strict';
  const D = S.InclineData,
    R = S.GaitRig;
  const { smooth, clip, turn, qx, qmul, coordinates } = R.skeleton;
  const cache = new Map();
  const mix = (a, b, u) => a + (b - a) * u;
  function interpolate(a, b, u) {
    return {
      cadence: mix(a.cadence, b.cadence, u),
      support: mix(a.support, b.support, u),
      series: a.series.map((row, j) => row.map((v, i) => mix(v, b.series[j][i], u))),
    };
  }
  function reference(amount, grade) {
    if (
      !Number.isFinite(amount) ||
      amount < 1.6 ||
      amount > 6.5 ||
      !Number.isFinite(grade) ||
      grade < 0 ||
      grade > 15
    )
      throw new RangeError('incline');
    return profiles(amount, (Math.atan(grade / 100) * 180) / Math.PI);
  }
  function profiles(amount, degrees) {
    const speed = clip(amount, 2.88, 4.32);
    const si = speed <= 3.6 ? 0 : 1;
    const ai = degrees <= 5 ? 0 : 1;
    const across = (i) =>
      interpolate(D.groups[si * 3 + i], D.groups[si * 3 + i + 3], (speed - D.groups[si * 3].speed) / 0.72);
    const out = interpolate(across(ai), across(ai + 1), (degrees - 5 * ai) / 5);
    return { ...out, speed, degrees, limited: speed !== amount };
  }
  function group(amount, grade) {
    const key = 'p/' + amount + '/' + grade;
    if (typeof amount === 'number' && typeof grade === 'number' && cache.has(key)) return cache.get(key);
    return build(key, amount, reference(amount, grade));
  }
  // The six-task archive specifies degrees. Nine degrees lies within
  // the measured profiles but outside the day editor's 15 percent.
  function laboratory(amount, degrees) {
    if (
      !Number.isFinite(amount) ||
      amount < 1.6 ||
      amount > 6.5 ||
      !Number.isFinite(degrees) ||
      degrees < 0 ||
      degrees > 10
    )
      throw new RangeError('belt');
    const key = 'd/' + amount + '/' + degrees;
    return cache.get(key) ?? build(key, amount, profiles(amount, degrees));
  }
  // Use the separate power grid on both sides of level without extending
  // the day editor's validated grade range or sharing its cache entries.
  function paired(ref, level) {
    const { speed, degrees, cadence, support } = ref;
    if (
      ![speed, degrees, cadence, support].every(Number.isFinite) ||
      level.speed !== speed ||
      level.degrees !== 0 ||
      Math.abs(degrees) > 10 ||
      speed < 2.88 - 1e-8 ||
      speed > 4.32 + 1e-8 ||
      cadence <= 0 ||
      support <= 50 ||
      support >= 76 ||
      ![ref, level].every(
        (p) => p.series.length === 5 && p.series.every((a) => a.length === 100 && a.every(Number.isFinite)),
      )
    )
      throw new RangeError('paired belt');
    return build(null, speed, ref, level.series[3]);
  }
  function build(label, amount, ref, levelPelvis) {
    if (cache.has(label)) return cache.get(label);
    const { degrees, speed, cadence, support, series } = ref;
    const [hip, knee, , pelvis, progress] = series;
    // The lower-body study cannot specify the thorax and arms. Preserve
    // the existing level-walk template for these and for the coronal plane.
    const poses = S.GaitData.speeds;
    const nearest = poses.reduce((a, b) => (Math.abs(a.speed - speed) <= Math.abs(b.speed - speed) ? a : b));
    const pose = { ...nearest.motion.pose };
    const baseline = levelPelvis ?? reference(amount, 0).series[3];
    const tilt = pelvis.reduce((a, x, i) => a + x - baseline[i], 0) / 100;
    pose.lean = pose.lean.map((x) => x + degrees + tilt);
    for (const [side, phase] of [
      ['R', 0],
      ['L', 50],
    ]) {
      const values = (fn) => Array.from({ length: 100 }, (_, i) => fn((i + phase) % 100));
      const thigh = (i) => hip[i] - pelvis[i] - degrees;
      const foot = (i) => -progress[i] - 90 - degrees;
      pose[side + 'thigh'] = values(thigh);
      pose[side + 'shank'] = values((i) => thigh(i) - knee[i]);
      pose[side + 'foot'] = values(foot);
      // The optical foot segment is rigid. Let the toes roll off after
      // the heel and rejoin the metatarsals over the swing phase.
      pose[side + 'toe'] = values((i) =>
        foot(i) < 0 ? foot(i) * smooth(support - 12, support + 3, i) : foot(i),
      );
    }
    const out = {
      speed,
      condition: 'incline',
      incline: ref,
      motion: { cadence, stance: support, pose },
      emg: { amplitude: { center: [] } },
    };
    if (label === null) return out;
    if (cache.size >= 20) cache.delete(cache.keys().next().value);
    cache.set(label, out);
    return out;
  }
  function sampler(run) {
    const items = run.events
      .filter((e) => e.kind === 'walk')
      .map((e) => {
        const g = group(e.amount, e.grade ?? 0);
        return { group: g, speed: e.amount, cadence: g.motion.cadence, at: e.at, end: e.at + e.duration };
      });
    return (minute) => items.find((x) => x.at <= minute && minute < x.end) ?? null;
  }
  function tilt(pose, angle) {
    if (!pose || !angle) return pose;
    const r = qx((-angle * Math.PI) / 180);
    const bones = pose.bones;
    for (let j = 0; j < bones.length; j += 4) bones.set(qmul(r, bones.subarray(j, j + 4)), j);
    const markers = pose.markers.map((row) =>
      Object.fromEntries(Object.entries(row).map(([k, p]) => [k, typeof p === 'boolean' ? p : turn(r, p)])),
    );
    return { ...pose, markers, coordinates: coordinates(bones), incline: angle };
  }
  S.Incline = Object.freeze({ reference, group, sampler, tilt, laboratory, paired });
})(globalThis.HWMStudio);
