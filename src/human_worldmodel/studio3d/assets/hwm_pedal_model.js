/* Independent fits from two laboratories. The crank moves in metres.
 * Knee moments are signed N m in the OSF release's own phase convention.
 * See tools/evidence/PEDAL.md for sources, assumptions and omissions. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.PedalData;
  const rad = Math.PI / 180,
    length = 0.17;
  const [height, setback, ...pitch] = D.linkage;
  const a = Math.hypot(0.014, 0.437, 0.0015),
    b = Math.hypot(0.002, 0.375, 0.005);
  const forward = Math.sqrt(0.047 ** 2 + 0.097 ** 2 - 0.021 ** 2);
  const shaft = [0, 0.285, -0.022];
  const seat = [0, shaft[1] + height, shaft[2] - setback];
  const pedalX = 0.108;
  const grip = [0.216, 1.192, 0.412];
  function series(coeff, theta) {
    let value = coeff[0];
    for (let i = 1; i < coeff.length; i += 2) {
      const phase = 0.5 * (i + 1) * theta;
      value += coeff[i] * Math.cos(phase) + coeff[i + 1] * Math.sin(phase);
    }
    return value;
  }
  // theta=0 places the pedal at the top. The left side uses the
  // fitted Monark linkage, the right repeats it half a turn later.
  function leg(s, theta) {
    const hip = [s * 0.087, seat[1], seat[2]];
    const pedal = [s * pedalX, shaft[1] + length * Math.cos(theta), shaft[2] + length * Math.sin(theta)];
    const beta = series(pitch, theta - D.offset * rad) * rad;
    const ankle = [
      hip[0],
      pedal[1] + 0.095 * Math.cos(beta) - forward * Math.sin(beta),
      pedal[2] - 0.095 * Math.sin(beta) - forward * Math.cos(beta),
    ];
    const u = ankle[1] - hip[1],
      v = ankle[2] - hip[2],
      r = Math.hypot(u, v);
    const flex = Math.acos((r * r - a * a - b * b) / (2 * a * b));
    const thigh = Math.atan2(v, -u) + Math.acos((r * r + a * a - b * b) / (2 * a * r));
    const knee = [hip[0], hip[1] - a * Math.cos(thigh), hip[2] + a * Math.sin(thigh)];
    return {
      hip,
      knee,
      ankle,
      pedal,
      beta,
      thigh: thigh / rad,
      flex: flex / rad,
      ankleAngle: (beta - thigh + flex) / rad,
    };
  }
  function supported(watts, rpm) {
    return (
      Number.isFinite(watts) && Number.isFinite(rpm) && watts >= 157 && watts <= 261 && rpm >= 60 && rpm <= 100
    );
  }
  function torque(watts, rpm) {
    return (watts * 60) / (2 * Math.PI * rpm);
  }
  function predict(watts, rpm) {
    if (!supported(watts, rpm)) return null;
    const T = torque(watts, rpm);
    const x = [1, (T - 25) / 10, (rpm / 80) ** 2 - 1];
    const project = (rows) => rows[0].map((_, j) => rows.reduce((s, row, i) => s + row[j] * x[i], 0));
    const torqueOnly = project(D.torque),
      proposed = project(D.proposed);
    return {
      watts,
      rpm,
      torque: T,
      grid: [157, 210, 261].includes(watts) && [60, 80, 100].includes(rpm),
      moment: (theta) => series(proposed, theta),
      baseline: (theta) => series(torqueOnly, theta),
    };
  }
  S.PedalModel = Object.freeze({ leg, series, predict, torque, supported, shaft, seat, grip, pedalX, length });
})(globalThis);
