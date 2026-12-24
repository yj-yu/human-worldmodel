/* Sit down and rise from a fixed, planted stance. The direction-specific
 * median curves and short-horizon linear predictor use COMFI optical data,
 * CC BY 4.0. See tools/evidence/CHAIR.md. These are visual constraints. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    G = S.HomeGait,
    data = S.ChairMotion;
  const mark = S.HomeMap.stations.sofa[0],
    west = -Math.PI / 2;
  const cushion = 0.629,
    depth = 0.457;
  const clamp = (t) => Math.min(1, Math.max(0, t));
  const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
  const mix = (a, b, t) => a + t * (b - a);

  // A short, symmetric low-pass on the recorded group medians. Use
  // separate extrema for each direction to fit the endpoints to this seat.
  function channel(values) {
    const end = values.length - 1;
    const at = (i) => values[Math.min(end, Math.max(0, i))];
    const y = values.map((v, i) => (at(i - 2) + 4 * at(i - 1) + 6 * v + 4 * at(i + 1) + at(i + 2)) / 16);
    return (t) => {
      const q = clamp(t) * end,
        i = Math.floor(q),
        f = q - i;
      const a = y[Math.max(i - 1, 0)],
        b = y[i],
        c = y[Math.min(end, i + 1)],
        d = y[Math.min(end, i + 2)];
      return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    };
  }
  function profile(source, rising) {
    const h = channel(source.height),
      s = channel(source.setback),
      a = channel(source.lean);
    const seated = rising ? 0 : 1,
      upright = 1 - seated;
    const fraction = (read, t) => clamp((read(t) - read(upright)) / (read(seated) - read(upright)));
    return (percent) => {
      const u = clamp(percent);
      // Match the held poses with zero velocity at the ends.
      const edge = (t) => ((t * t) / 0.105) * (2 - t / 0.105);
      const t = u < 0.105 ? edge(u) : u > 0.895 ? 1 - edge(1 - u) : u;
      const fold = fraction(h, t),
        distance = depth * fraction(s, t);
      const neutral = mix(a(upright), a(seated), fold);
      const lean = mix(0.035, 0.081, fold) + ((a(t) - neutral) * Math.PI) / 180;
      return { fold, distance, lean };
    };
  }
  const curves = { rise: profile(data.rise, true), lower: profile(data.lower, false) };
  const seconds = (direction) => data[direction].seconds;

  // Share only normalized transfer curves with seats of another height.
  // Cushion relaxation and the short-horizon forecast remain sofa-specific.
  function path(direction, fraction) {
    const { fold, distance, lean } = curves[direction](fraction);
    return { fold, setback: distance / depth, lean };
  }

  // Each transfer includes the short, unmeasured time to settle back
  // or lean forward. Only compress minutes once the body is at rest.
  const settle = 0.68;
  function timeline(from) {
    const initial = { heading: from };
    S.HomeFootsteps.face(initial, west, 0);
    const spin = initial.pivot ? initial.pivot.seconds * initial.pivot.count : 0;
    const down = spin,
      rest = down + seconds('lower'),
      up = rest + 2 * settle + 3.46,
      turn = up + seconds('rise');
    return { down, rest, up, turn, length: turn + spin };
  }
  // The same shoes stay planted on the same patch of rug in both
  // transfers. Compute that support once, and solve knees only when
  // drawing a pose. The trajectory and predictor need the pelvis alone.
  let stance;
  function posture(direction, fraction, relax = 0) {
    stance ??= G.stand(null, { p: mark, heading: west });
    const measured = curves[direction](fraction);
    const { fold } = measured;
    // Settle back into the cushion during the compressed rest only.
    // This pose is specific to the room, outside the observed curves.
    const distance = measured.distance + 0.058 * relax,
      lean = measured.lean - 0.229 * relax;
    let y = mix(stance.y, cushion, fold);
    for (const foot of stance.feet) {
      const x = foot.ankle[0] - foot.hip[0];
      // Keep a small amount of flexion, including the start of descent.
      y = Math.min(y, foot.ankle[1] + Math.sqrt((G.thigh + G.shin) ** 2 - x * x - distance * distance) - 0.002);
    }
    return { y, distance, lean, fold };
  }
  function sample(direction, fraction, relax = 0) {
    const { y, distance, lean, fold } = posture(direction, fraction, relax);
    const feet = stance.feet.map((foot) => ({
      ...foot,
      hip: [foot.hip[0], 0, 0],
      ankle: [foot.ankle[0], foot.ankle[1], -distance],
      anchor: [foot.anchor[0], foot.anchor[1] - distance, 0],
    }));
    const gait = G.articulate({ ...stance.root, lean }, feet, y);
    const travel = clamp(distance / depth);
    const reach = smooth(travel / 0.65);
    return {
      gait,
      center: [mark[0] + distance, mark[1]],
      angle: west,
      stage: direction,
      relax,
      travel,
      reach,
      fold,
      fraction: clamp(fraction),
    };
  }
  // A compact illustration of the hold, outside the two marker traces.
  // Use fixed room targets. Eyes lead the head, then the shoulders and
  // hands shift a little on the thighs. A seek is independent of history.
  function repose(t, duration) {
    const r = smooth(Math.min(t, duration - t) / settle);
    const pose = sample('lower', 1, r);
    const { root: body, y } = pose.gait;
    const { sink, window } = S.HomeMap.stations;
    const glance = (seconds) => smooth((seconds - 1.48) / 1.09) * (1 - smooth((seconds - 3.44) / 1.35));
    const target = (seconds) => sink[1].map((a, i) => mix(a, window[1][i], glance(seconds)));
    const [x, h, z] = target(t);
    const dx = pose.center[0] - x,
      dz = z - pose.center[1];
    const turn = Math.atan2(dz, dx) * r;
    const shift = (1 - 2 * glance(t - 0.27)) * r;
    body.chest = 0.124 * shift;
    body.bend = -0.045 * shift;
    body.lean += (0.016 + 0.042 * Math.sin(t * 1.52 + 0.37) ** 2) * r;
    const pitch = Math.atan2(h - y - 0.684, Math.hypot(dx, dz));
    return {
      ...pose,
      stage: 'rest',
      shift,
      yaw: turn * 0.72 - body.chest,
      pitch: mix(-0.0189 + 0.47 * (body.lean - 0.035), body.lean + 0.72 * pitch, r),
      focus: target(t + 0.13),
      look: turn * 0.72,
    };
  }
  function frame(action, heading = Math.PI / 2) {
    const from = action.facing ?? heading;
    const times = timeline(from),
      t = clamp(action.phase ?? 0.5) * times.length;
    const { down, rest, up, turn } = times;
    if (t < down || t >= turn) {
      const enter = t < down;
      const pivot = { heading: enter ? from : west };
      S.HomeFootsteps.face(pivot, enter ? west : from, enter ? t : t - turn);
      const angle = pivot.heading;
      const gait = G.stand(pivot.pivot, { p: mark, heading: angle });
      return {
        gait,
        center: mark,
        angle,
        stage: 'turn',
        travel: 0,
        reach: 0,
        fold: 0,
        facing: down > 0 ? clamp((enter ? t : times.length - t) / down) : 0,
      };
    }
    if (t < rest) return sample('lower', (t - down) / (rest - down));
    if (t < up) return repose(t - rest, up - rest);
    return sample('rise', (t - up) / (turn - up));
  }
  function phase(from, direction, progress) {
    const times = timeline(from);
    return (
      ((direction === 'rise' ? times.up : times.down) + seconds(direction) * clamp(progress)) / times.length
    );
  }
  function eye(pose, pitch) {
    const lean = pose.gait.root.lean;
    const head = 0.53 * (Math.sin(lean) - Math.sin(0.035));
    const tilt = pose.facing ?? 1;
    return {
      p: [pose.center[0] - head, pose.center[1]],
      height: pose.gait.y + 0.54314 + 0.53 * (Math.cos(lean) - Math.cos(0.035)),
      yaw: pose.angle - (pose.look ?? 0),
      pitch: mix(pitch, -0.214 - 0.085 * pose.fold - 0.36 * (lean - 0.035), tilt),
    };
  }
  // The COMFI sessions give a trunk path. The avatar has its own arm
  // lengths and rests each hand on its thigh. Follow the outside first.
  function arm(pose, step, shoulder) {
    const { add, sub, scale, unit } = S.HomeMesh;
    const { side, hip, knee } = step;
    const r = pose.reach;
    const x = 0.231 * side;
    const upper = Math.sqrt(0.28 ** 2 - (x - shoulder[0]) ** 2);
    const free = [x, shoulder[1] - upper * Math.cos(0.15), shoulder[2] + upper * Math.sin(0.15)];
    const rest = [x, free[1] - 0.261 * Math.cos(0.449), free[2] - 0.261 * Math.sin(0.449)];
    const up = unit([0, -knee[2], knee[1] - hip[1]]);
    // A few centimetres of asymmetric glide on the taper of the denim.
    // Use the same wrist for inverse kinematics, contact and shadows.
    const weight = pose.shift === undefined ? 0 : pose.relax;
    const alongLeg = 0.53 - 0.031 * weight + 0.061 * side * (pose.shift || 0);
    // Leave room for the thicker cuff and watch. Pitch the relaxed
    // hand towards the thigh before fitting to the actual cloth.
    const height = 0.129;
    const palm = add(add(hip, scale(sub(knee, hip), alongLeg)), scale(up, height));
    palm[0] += mix(0.016, 0.013, weight) * side;
    const arc = 4 * r * (1 - r);
    const wrist = palm.map((v, i) => mix(rest[i], v, r));
    wrist[0] += 0.068 * arc * side;
    wrist[1] += 0.066 * arc;
    wrist[2] -= 0.051 * arc;
    const chord = sub(wrist, shoulder);
    const d = Math.min(0.536, Math.hypot(...chord));
    const axis = unit(chord);
    const pole = sub(free, shoulder).map((v, i) => mix(v, [0.228 * side, -0.22, 0.32][i], r));
    const normal = unit(
      sub(
        pole,
        scale(
          axis,
          pole.reduce((s, v, i) => s + v * axis[i], 0),
        ),
      ),
    );
    const along = (0.28 ** 2 - 0.261 ** 2 + d * d) / (2 * d);
    const elbow = add(
      shoulder,
      add(scale(axis, along), scale(normal, Math.sqrt(Math.max(0, 0.28 ** 2 - along * along)))),
    );
    const hand = add(shoulder, scale(axis, d));
    const pitch = Math.max(-0.35, Math.atan2(knee[1] - hip[1], -knee[2])) * r - 0.164 * r;
    const yaw = -0.156 * side * weight;
    const tip = add(hand, [
      (-0.022 + 0.022 * weight) * side,
      -0.144 + 0.135 * r + 0.138 * Math.sin(pitch),
      -0.018 - 0.12 * r * Math.cos(pitch),
    ]);
    return { elbow, wrist: hand, tip, pitch, yaw };
  }

  // Cushion profile under the thigh. The denim compresses against the
  // slanted, rounded front of the static seat. Leave 2 mm for the seam.
  function seatTop(x) {
    const { width, height, center, level, roll } = S.HomeMap.sofaPad;
    const r = height * 0.42,
      bend = Math.max(0, Math.abs(x - center) - (width / 2 - r));
    if (bend > r) return 0;
    return level + height / 2 + (x - center) * Math.tan(roll) - r + Math.sqrt(r * r - bend * bend) - 0.002;
  }

  // Hands, hips and feet move at real speed at the two ends of a rest.
  // Only the seated interval compresses the intervening virtual minutes.
  function clock(facing, minutes) {
    const times = timeline(facing);
    return warp({ ...times, rest: times.rest + settle, up: times.up - settle }, minutes);
  }
  function warp({ rest, up, length }, minutes) {
    const duration = minutes * 60;
    const inverse = duration - (length - up);
    function convert(x, a, b, end, c, d, total) {
      return x <= a ? x : x >= b ? total - (end - x) : mix(c, d, (x - a) / (b - a));
    }
    const read = (t) => convert(clamp(t) * length, rest, up, length, rest, inverse, duration) / duration;
    const seek = (f) => convert(clamp(f) * duration, rest, inverse, duration, rest, up, length) / length;
    return { read, seek, end: 1, seconds: length };
  }
  // Stateless playback supports arbitrary seeks. Derive five observations
  // from the visible rig at 20 Hz. The forecast takes those observations
  // alone, before we sample the later frame for the comparison.
  function observe(direction, fraction) {
    const { y, distance, lean } = posture(direction, fraction);
    return [y, -distance, Math.sin(lean), Math.cos(lean)];
  }
  function predict(history) {
    const { weights, bias } = data.forecast;
    const input = history[4].slice();
    for (let i = 1; i <= 4; i++) for (let j = 0; j < 4; j++) input.push(history[i][j] - history[i - 1][j]);
    return history[4][0] + input.reduce((s, v, i) => s + weights[i] * v, bias);
  }
  function comparison(direction, t) {
    const duration = seconds(direction);
    const history = Array.from({ length: 5 }, (_, i) => observe(direction, t + ((i - 4) * 0.05) / duration));
    const estimated = predict(history);
    const goal = posture(direction, t + 0.25 / duration);
    return { estimated, actual: goal.y, now: history[4][0], lean: Math.atan2(history[4][2], history[4][3]) };
  }
  S.HomeChair = Object.freeze({
    frame,
    path,
    warp,
    phase,
    timeline,
    sample,
    seconds,
    eye,
    arm,
    posture,
    predict,
    comparison,
    seatTop,
    clock,
  });
})(globalThis);
