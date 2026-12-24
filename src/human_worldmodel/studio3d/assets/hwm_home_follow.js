/* An orbit around the avatar's shoulders. Sweep the sightline through
 * the room's metres, including lamps and lintels above the walking map.
 * The camera can shorten its arm. It never moves the player. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const clip = (x, a, b) => Math.min(b, Math.max(a, x));
  // Compose a standing figure inside the space between the controls.
  // The collision sweep still owns the eye. Off-axis projection leaves
  // rails, floor picking and all other views on the same world rays.
  function compose(view, fov, aspect, tracking, { top, bottom, side: lane }, zoom) {
    const [x, , z] = tracking.pivot;
    const sample = (height, depth = z) => {
      const p = S.Math.Vec3.transformMat4([x, height, depth], view);
      return [p[0] / -p[2], p[1] / -p[2]];
    };
    // Fade out as the lens retracts through a doorway or into first person.
    const t = clip((tracking.distance * zoom - 1.08) / 0.76, 0, 1);
    if (!t) return { fov };
    const framed = !!tracking.crown;
    const weight = framed ? 1 : t * t * (3 - 2 * t);
    const crown = tracking.crown ? sample(...tracking.crown) : sample(1.81);
    const sole = tracking.sole ? sample(...tracking.sole) : sample(-0.055);
    const tangent = Math.tan(fov / 2);
    const safe = clip(1 - top - bottom, framed ? 0.21 : 0.48, 1);
    const fit = (crown[1] - sole[1]) / (1.62 * safe * zoom);
    const lens = tangent + weight * (clip(fit, tangent * 0.78, tangent * (framed ? 2.75 : 1.16)) - tangent);
    // Keep the open side on wide screens and ease to centre on a phone.
    const side = lane ?? 0.157 * clip((aspect - 0.48) / 0.79, 0, 1);
    return {
      fov: 2 * Math.atan(lens),
      shift: [
        weight *
          clip(
            (crown[0] + sole[0]) / (2 * aspect * lens) + side,
            framed ? -0.66 : -0.35,
            framed ? 0.66 : 0.35,
          ),
        weight * clip((crown[1] + sole[1]) / (2 * lens) + top - bottom, -0.44, framed ? 0.86 : 0.26),
      ],
    };
  }
  function bounds(patches, floor = 0.65) {
    const boxes = [];
    for (const { layer, points, m } of patches) {
      if (layer === 3 || m === S.HomeMesh.Mat.leaf) continue;
      const lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < points.length; i += 6)
        for (let j = 0; j < 3; j++) {
          lo[j] = Math.min(lo[j], points[i + j]);
          hi[j] = Math.max(hi[j], points[i + j]);
        }
      if (hi[1] < floor || lo[1] > 2.67) continue;
      boxes.push(...lo, ...hi);
    }
    // Keep the camera inside even at a fully glazed opening.
    const [a, b, c, d] = S.HomeMap.extent;
    boxes.push(a, 0, b, a, 3, d, c, 0, b, c, 3, d, a, 0, b, c, 3, b, a, 0, d, c, 3, d);
    return new Float32Array(boxes);
  }
  function create(patches) {
    const boxes = bounds(patches);
    const routeCamera = S.HomeRouteCamera?.create(bounds(patches, 0.085));
    // First intersection of a segment against padded patch bounds. The
    // clearance also keeps the small near plane inside the room.
    function sweep(origin, direction, clearance = 0.078) {
      let stop = 1;
      outer: for (let j = 0; j < boxes.length; j += 6) {
        let enter = 0,
          exit = stop;
        for (let k = 0; k < 3; k++) {
          const low = boxes[j + k] - clearance - origin[k],
            high = boxes[j + k + 3] + clearance - origin[k];
          const d = direction[k];
          if (Math.abs(d) < 1e-9) {
            if (low > 0 || high < 0) continue outer;
            continue;
          }
          const p = low / d,
            q = high / d;
          enter = Math.max(enter, Math.min(p, q));
          exit = Math.min(exit, Math.max(p, q));
          if (enter > exit) continue outer;
        }
        stop = enter;
      }
      return stop;
    }
    let last = Infinity,
      subject = '';
    function reset() {
      last = Infinity;
      subject = '';
    }
    // A temporary lens for a single action. Its coordinates never feed
    // the walking controller, activity replay or saved player pose.
    function detail(aspect, s, height) {
      const {
        center: [x, z],
        angle,
      } = S.HomeActor.floorPose(s);
      const { id, kind } = s.action || {};
      const short = height <= 532;
      const couch = id === 'sofa' || id === 'toilet';
      // The phone readout spans both shoulders. Frame the whole transfer
      // between the readout and transport, including the instant of standing.
      const portrait = aspect <= 1 && aspect * height < 680.5;
      const top = portrait ? (s.studying ? 143 : 126) : short ? 53 : 83;
      const bottom = s.studying ? (short && aspect * height >= 480 ? 65 : 123) : height <= 430 ? 132 : 166;
      const available = Math.max(height * 0.337, height - top - bottom);
      const center = s.comparing && couch ? 0.84 : 0.929 + (top - bottom) / available;
      const shoes = !!(s.target && !s.action && s.orbit.feet);
      const walk = !!(s.target && !s.action && !s.tray?.length && !shoes);
      // Aim between the eyes and the working hands. For wall-backed
      // activities start from the accessible side of the room.
      const [dx, y, dz, angle0, elevation, radius] =
        {
          hob: [0, 1.128, 0.584, -1.88, 0.803, aspect > 1 ? 0.608 : 0.548],
          sink:
            kind === 'dishes'
              ? [-0.446, 1.067, -0.035, 0.166, 0.692, 0.641]
              : [-0.265, 1.361, -0.034, 0.204, 0.258, 1.302],
          basin: [0.417, 1.114, 0, -0.178, 0.493, 0.581],
          table: [0, 1.222, -0.162, 2.14, 0.084, 0.876],
          desk: [0.322, 0.852, 0.014, Math.PI / 2, 1.275, 0.333],
          bike: [0, 1.397, -0.412, 4.456, 0.108, 1.529],
          bed: kind === 'asleep' ? [0, 0.988, -0.529, 1.198, 0.608, 0.912] : [0, 1.283, 0.159, 0.985, 0.18, 1.24],
          sofa: [0.81 - x, center, 0, 0.26, 0.15, 3.12],
          toilet: [0, center, Math.min(0, 2.92 - z), 2.596, 0.295, 2.26],
        }[id] ||
        (shoes
          ? [0, height < 820 ? 0.156 : 0.182, 0, angle - 1.87, 0.321, Math.max(1.099, 0.956 / aspect)]
          : walk
            ? [0, height < 640 ? 0.698 : 0.79, 0, angle - 2.08, 0.113, 3.185]
            : s.target
              ? [0.14 * Math.sin(angle), 1.32, -0.14 * Math.cos(angle), angle - 2.43, 0.15, 1.57]
              : [0.15 * Math.sin(angle), 1.53, -0.15 * Math.cos(angle), angle + 2.03, 0.078, 0.92]);
      const pivot = [x + dx, y, z + dz];
      let yaw = angle0 + s.orbit.azimuth;
      const pitch = clip(elevation + s.orbit.tilt, -0.63, 1.28);
      const reach = radius / s.orbit.zoom;
      // When the wall would put the eye inside the face, look from the
      // nearest safe direction. The stepping is in space, independent of
      // animation time, so dragging a replay never changes the saved pose.
      const minimum = Math.min(0.462, reach * 0.96);
      const candidate = (turn, elev, span = reach) => {
        const angle = clip(elev, -0.63, 1.36);
        const length = span * Math.cos(angle);
        const ray = [
          -length * Math.sin(turn),
          clip(span * Math.sin(angle), (shoes ? 0.127 : 0.705) - y, 2.52 - y),
          length * Math.cos(turn),
        ];
        const limit = sweep(pivot, ray, 0.056);
        const distance = limit * Math.hypot(...ray);
        return { eye: pivot.map((v, i) => v + ray[i] * limit), distance };
      };
      if (walk || shoes) {
        // Choose a clear initial view at the unzoomed distance. Keep
        // its bearing fixed as the user orbits, zooms or scrubs the pose.
        let safe = 0;
        for (let j = 0; j < 24 && safe < radius * 0.957; j++) {
          const turn = angle0 + ((j % 2 ? 1 : -1) * Math.ceil(j / 2) * Math.PI) / 12;
          const open = candidate(turn, elevation, radius).distance;
          if (open > safe) {
            yaw = turn + s.orbit.azimuth;
            safe = open;
          }
        }
      }
      let choice = candidate(yaw, pitch);
      if (choice.distance < minimum) {
        search: for (let i = 1; i <= 18; i++) {
          const step = (i * Math.PI) / 18;
          for (const [a, b] of [
            [step, 0],
            [-step, 0],
            [0, step],
            [step * 0.72, step * 0.72],
            [-step * 0.72, step * 0.72],
          ]) {
            const test = candidate(yaw + a, pitch + b);
            if (test.distance > choice.distance) choice = test;
            if (choice.distance >= minimum) break search;
          }
        }
      }
      const { eye, distance } = choice;
      if (distance < (id === 'desk' ? 0.104 : 0.327)) return null;
      let fov = clip(0.792 * (1.45 / aspect) ** 0.32, 0.733, 1.423);
      if (id === 'desk')
        fov = clip(2 * Math.atan(0.173 / ((distance * s.orbit.zoom + 0.054) * aspect)), 0.484, 1.78);
      if (s.comparing && couch) {
        // Each split view owns an unobstructed pane. Its controls sit
        // outside the viewport, so reserve only the local caption.
        fov = clip(2 * Math.atan(Math.max(0.79, 0.55 / aspect) / (distance * s.orbit.zoom)), 0.31, 1.6);
      } else if (walk || shoes || couch) {
        // Leave room for the controls under the contact points.
        const span = couch
          ? Math.max(1.225, height / available)
          : shoes
            ? Math.max(0.598 / aspect, short ? 0.532 : height < 640 ? 0.652 : height < 820 ? 0.526 : 0.492)
            : short
              ? 1.438
              : height < 640
                ? 1.57
                : height < 820
                  ? 1.36
                  : 1.183;
        fov = Math.max(fov, Math.min(1.51, 2 * Math.atan(span / (distance * s.orbit.zoom))));
      }
      return { eye, target: pivot, pivot, distance, body: true, settling: false, detail: true, fov };
    }
    function frame(aspect, s, dt = Infinity, height = 900) {
      if (s.night) {
        reset();
        return S.HomeBedside.camera(s.night, aspect, height);
      }
      if (s.section || s.portrait || s.stance) {
        reset();
        return S.HomeSection.camera(s, aspect, height, sweep, routeCamera);
      }
      if (s.action?.transfer) {
        reset();
        return S.HomeBedLens.camera(s, aspect, height, sweep);
      }
      if (s.orbit && (s.action || s.target)) {
        const closer = detail(aspect, s, height);
        if (closer) {
          reset();
          return closer;
        }
      }
      if (s.tray?.length) {
        const pivot = [s.p[0] + 0.128 * Math.sin(s.heading), 1.34, s.p[1] - 0.128 * Math.cos(s.heading)];
        const yaw = s.heading - 2.43;
        const extent = 1.572 / (s.zoom || 1);
        const arm = [-extent * Math.sin(yaw), 0.23, extent * Math.cos(yaw)];
        const safe = sweep(pivot, arm);
        const distance = Math.hypot(...arm) * safe;
        if (distance > 0.58) {
          reset();
          return {
            eye: pivot.map((n, i) => n + arm[i] * safe),
            target: pivot,
            pivot,
            distance,
            body: true,
            settling: false,
            fov: clip(0.966 * (1.44 / aspect) ** 0.244, 0.912, 1.535),
          };
        }
      }
      const seat = s.action && S.HomeActor.seat(s.action.id, s.action.kind);
      const couch = s.action?.id === 'sofa' ? S.HomeChair.frame(s.action, s.heading) : null;
      const bath = s.action?.id === 'toilet' ? S.HomeBath.frame(s.action, s.heading) : null;
      const u = bath?.facing ?? couch?.facing ?? 1;
      const blend = u * u * (3 - 2 * u);
      const v = couch
        ? [s.p[0] + (0.818 - s.p[0]) * blend, s.p[1] + (couch.center[1] - s.p[1]) * blend]
        : bath
          ? [bath.center[0], bath.center[1] - 0.3 * bath.fold]
          : seat?.p || s.p;
      // At the wall-backed seats the open side faces the room. Pick
      // a fixed reverse angle so the backrest cannot mask the action.
      const seated =
        seat &&
        {
          table: [-2.08, 1.135, 0.275],
          bike: [-2.58, 1.58, 0.34],
          bed: s.action.kind === 'asleep' ? [-0.54, 1.064, 0.526] : [0.24, 1.21, 0.29],
          sofa: [
            s.yaw + blend * Math.atan2(Math.sin(0.563 - s.yaw), Math.cos(0.563 - s.yaw)),
            1.517 - 0.552 * blend,
            0.204,
          ],
          // Look diagonally into the open floor, clear of the shower glass.
          toilet: [
            s.yaw + blend * Math.atan2(Math.sin(2.588 - s.yaw), Math.cos(2.588 - s.yaw)),
            1.517 - blend * (0.375 + 0.235 * (bath?.fold ?? 0)),
            0.29,
          ],
          desk: [0.725, 1.218, 0.419],
          hob: [3.95, 1.194, 0.462],
          sink: s.action.kind === 'dishes' ? [-0.36, 1.218, 0.42] : [-0.26, 1.331, 0.384],
          basin: [1.245, 1.331, 0.384],
        }[s.action.id];
      let yaw = seated?.[0] ?? s.yaw;
      // Aim along the corridor just traversed. A shoulder offset sweeps
      // into the door jamb as the actor turns the corner. Ease back to
      // the usual view on the approach to the selected station.
      let trail = 0;
      const guide = seated ? null : s.guide;
      if (guide && guide.d > 0.001) {
        const d = Math.min(guide.d, 0.596);
        const [x, z] = S.HomeFootsteps.at(guide, guide.d - d);
        const angle = Math.atan2(v[0] - x, z - v[1]) - yaw;
        const t = clip(Math.min(guide.d, guide.span - guide.d) / 0.68, 0, 1);
        trail = t * t * (3 - 2 * t);
        yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * trail;
      }
      // Move to the open side on the final approach to the sliding
      // window. From directly behind the torso would mask both hands.
      // Use heading here so dragging the orbit still adds the same yaw.
      if (!s.action) {
        const map = S.HomeMap;
        const d = map.dist(s.p, map.stations.window[0]);
        const close = clip(1 - d / 1.28, 0, 1);
        const facing = clip((Math.cos(s.heading) - 0.07) / 0.86, 0, 1);
        yaw -= 1.045 * close * close * (3 - 2 * close) * facing * facing * (3 - 2 * facing);
      }
      const desk = s.action?.id === 'desk';
      const level = seated?.[1] ?? 1.517;
      const baseSlope = clip(0.371 - 0.67 * (s.pitch + 0.192), -0.158, 0.742);
      const slope = couch || bath ? baseSlope + blend * (seated[2] - baseSlope) : (seated?.[2] ?? baseSlope);
      const c = Math.cos(yaw),
        t = Math.sin(yaw);
      const zoom = s.zoom ?? 1;
      const length =
        (couch ? 2.24 + 0.363 * blend : bath ? 2.24 - 0.166 * blend : desk ? 1.084 : seated ? 2.01 : 2.24) /
        zoom;
      const offset =
        (couch?.center
          ? 0.646 - 0.574 * blend
          : bath
            ? 0.646 - 0.554 * blend
            : seated
              ? 0.152
              : 0.646 * (1 - trail)) * clip(aspect / 1.02, 0.532, 1);
      const pivot = desk ? [4.46, level, -0.318] : [v[0], level, v[1]];
      const direction = [
        offset * c - length * t,
        clip(Math.tan(slope) * length - 0.298, 0.87 - level, 2.495 - level),
        offset * t + length * c,
      ];
      const allowed = sweep(pivot, direction);
      const reach = Math.hypot(...direction);
      const requested = reach * allowed;
      const id = seated ? s.action.id : 'stand';
      // Pull inward immediately. Ease outward once an obstacle clears.
      if (id !== subject) last = Infinity;
      subject = id;
      const d =
        last < requested - 0.004 ? requested - (requested - last) * Math.exp(-Math.max(0, dt) * 9.8) : requested;
      last = d;
      const settling = d < requested - 0.004;
      // Ease the lens to eye level in the last handspan by a wall.
      // A continuous displacement avoids a camera jump on exit.
      const x = clip((d - 0.13) / 0.32, 0, 1);
      const distance = d * x * x * (3 - 2 * x),
        tight = distance < 0.34;
      const eye = pivot.map((q, i) => q + (direction[i] * distance) / reach);
      const look = x * -slope + (1 - x) * s.pitch;
      const ahead = seated && tight ? seat.yaw : yaw;
      const away = clip((distance - 0.34) / 1.08, 0, 1);
      const turn =
        ahead +
        (couch || bath ? 1 - blend : seated ? 0 : 1 - trail) *
          x *
          (0.19 - 0.296 * away) *
          clip(aspect / 0.91, 0.65, 1);
      const target = [
        eye[0] + Math.sin(turn) * Math.cos(look),
        eye[1] + Math.sin(look),
        eye[2] - Math.cos(turn) * Math.cos(look),
      ];
      const fov = clip(1.151 * (1.48 / aspect) ** 0.24, 1.086, 1.525);
      const frame = { eye, target, fov, body: !tight, settling, pivot, distance };
      if (bath) {
        const lean = bath.gait.root.lean;
        const z = bath.center[1];
        frame.crown = [bath.gait.y + 0.826 - 0.48 * (1 - Math.cos(lean)), z - 0.6 * Math.sin(lean)];
        frame.sole = [-0.055, z + bath.gait.feet[0].ankle[2] - 0.16 * blend];
      }
      return frame;
    }
    return Object.freeze({ frame, sweep, reset });
  }
  S.HomeFollow = Object.freeze({ create, compose });
})(globalThis);
