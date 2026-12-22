/* Apartment ergometer. The crank has the room's dimensions, the ankle
 * pitch comes from the public linkage fit, and the knee uses the same
 * two segment lengths as walking. See tools/evidence/PEDAL.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const tau = 2 * Math.PI,
    seconds = 2.8,
    defaultRPM = 70;
  const centre = Object.freeze([0.421, 3.208]);
  const axle = Object.freeze([centre[0], 0.376, 3.033]);
  const height = 1.135,
    radius = 0.166,
    halfThickness = 0.014,
    cleat = 0.106;
  // Angle zero is top dead centre of the left pedal. The short preview
  // begins with that pedal pointing forward, as it does at rest.
  function turn(action) {
    if (action?.kind !== 'ergometer') return 0.25;
    const value =
      action.pedalTurn ?? 0.25 + (seconds * (action.rpm ?? defaultRPM) * (action.phase ?? 0)) / 60;
    return value - Math.floor(value);
  }
  function position(action, side) {
    const a = turn(action) * tau;
    return [
      axle[0] + 0.136 * side,
      axle[1] - side * radius * Math.cos(a),
      axle[2] + side * radius * Math.sin(a),
    ];
  }
  function platform(action, side) {
    const centre = position(action, side);
    const angle = tau * turn(action) + (side === 1 ? Math.PI : 0);
    const pitch = action?.kind === 'ergometer' ? S.PedalModel.leg(-side, angle).beta : 0;
    return { centre, pitch };
  }
  function pose(action) {
    const feet = [-1, 1].map((side) => {
      const { centre: point, pitch } = platform(action, side);
      const boot = S.HomeGait.shoe(pitch);
      // The forefoot touches the tilted platform in shoe coordinates.
      // Its shift is constant along the crank's axis to clear the arm.
      const [y, z] = boot.below(cleat);
      const ankle = [
        0.15 * side,
        point[1] + halfThickness * Math.cos(pitch) - y,
        point[2] - centre[1] + halfThickness * Math.sin(pitch) - z,
      ];
      return { side, ankle, hip: [0.088 * side, 0, 0], boot, toeOut: 0 };
    });
    return S.HomeGait.articulate(null, feet, height).feet;
  }
  function cycle(action) {
    const rpm = action.rpm ?? defaultRPM;
    const watts = action.watts;
    const period = 60 / rpm;
    const at = (f) => ({ ...action, pedalTurn: f });
    function angles(f) {
      return pose(at(f)).map(({ hip, knee, ankle }) => {
        const { sub } = S.HomeMesh;
        return S.HomeLimbs.angle(sub(knee, hip), sub(ankle, knee));
      });
    }
    return {
      rpm,
      watts,
      phase: turn(action),
      seconds: period,
      at,
      angles,
      work: watts * period,
      torque: S.PedalModel.torque(watts, rpm),
      assumed: action.rpm == null,
    };
  }
  // Both knees use the same 0–135 degree scale. Values under the cursor
  // come from the actual world-space joints, not interpolation on this plot.
  const plotY = (degrees) => 41 - (38 * degrees) / 135;
  function traces(clip) {
    const traces = [[], []];
    for (let i = 0; i <= 180; i++) {
      const f = i / 180;
      clip
        .angles(f)
        .forEach((degrees, j) => traces[j].push((280 * f).toFixed(2) + ',' + plotY(degrees).toFixed(2)));
    }
    return traces.map((points) => 'M' + points.join(' '));
  }
  S.HomePedal = Object.freeze({
    plotY,
    traces,
    centre,
    axle,
    height,
    radius,
    halfThickness,
    cleat,
    seconds,
    defaultRPM,
    turn,
    position,
    platform,
    pose,
    cycle,
  });
})(globalThis);
