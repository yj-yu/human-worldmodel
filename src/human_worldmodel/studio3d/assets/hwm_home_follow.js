/* An orbit around the avatar's shoulders. Sweep the sightline through
 * the room's metres, including lamps and lintels above the walking map.
 * The camera can shorten its arm. It never moves the player. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const clip = (x, a, b) => Math.min(b, Math.max(a, x));
  function bounds(patches) {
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
      if (hi[1] < 0.65 || lo[1] > 2.67) continue;
      boxes.push(...lo, ...hi);
    }
    // Keep the camera inside even at a fully glazed opening.
    const [a, b, c, d] = S.HomeMap.extent;
    boxes.push(a, 0, b, a, 3, d, c, 0, b, c, 3, d, a, 0, b, c, 3, b, a, 0, d, c, 3, d);
    return new Float32Array(boxes);
  }
  function create(patches) {
    const boxes = bounds(patches);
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
    function frame(aspect, s, dt = Infinity) {
      const seat = s.action && S.HomeActor.seat(s.action.id, s.action.kind);
      const v = seat?.p || s.p;
      // At the wall-backed seats the open side faces the room. Pick
      // a fixed reverse angle so the backrest cannot mask the action.
      const seated =
        seat &&
        {
          table: [-2.08, 1.135, 0.275],
          bike: [-2.58, 1.58, 0.34],
          bed: s.action.kind === 'asleep' ? [-0.54, 1.064, 0.526] : [0.24, 1.21, 0.29],
          sofa: [1.25, 1.12, 0.265],
          desk: [1.13, 1.09, 0.31],
        }[s.action.id];
      const yaw = seated?.[0] ?? s.yaw;
      const level = seated?.[1] ?? 1.517;
      const slope = seated?.[2] ?? clip(0.371 - 0.67 * (s.pitch + 0.192), -0.158, 0.742);
      const c = Math.cos(yaw),
        t = Math.sin(yaw);
      const zoom = s.zoom ?? 1;
      const length = (seated ? 2.01 : 2.24) / zoom;
      const offset = (seated ? 0.152 : 0.646) * clip(aspect / 1.02, 0.532, 1);
      const pivot = [v[0], level, v[1]];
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
      const turn = ahead + (seated ? 0 : x * (0.19 - 0.296 * away) * clip(aspect / 0.91, 0.65, 1));
      const target = [
        eye[0] + Math.sin(turn) * Math.cos(look),
        eye[1] + Math.sin(look),
        eye[2] - Math.cos(turn) * Math.cos(look),
      ];
      const fov = clip(1.151 * (1.48 / aspect) ** 0.24, 1.086, 1.525);
      return { eye, target, fov, body: !tight, settling, pivot, distance };
    }
    return Object.freeze({ frame, sweep, reset });
  }
  S.HomeFollow = Object.freeze({ create });
})(globalThis);
