/* A sliding action has a visual clock independent of physiological time.
 * Both feet stay on the rug. The second hand takes over in the region
 * both arms can reach, at a different height on the same cylinder. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh,
    { sash, stations } = S.HomeMap;
  const [x, z] = stations.window[0];
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const smooth = (v) => {
    const a = clamp(v);
    return a * a * (3 - 2 * a);
  };
  function position(n, k) {
    return [sash.origin - x + (sash.travel * n) / 100, sash.y - k * 0.05, sash.track + sash.pull - z];
  }
  // Moving to a side of the frame tilts the chest toward that side.
  // The neck turns to track the same handle. No lateral root translation.
  function pose(opening, level = 1) {
    const f = opening / 50 - 1;
    const tip = smooth(level / 0.79);
    return {
      opening,
      level,
      lean: 0.035 + (0.395 + 0.058 * f * f) * tip,
      bend: -0.174 * f * tip,
      look: -0.441 * f * tip,
    };
  }
  const approach = 0.66;
  function duration(a, b) {
    return 2 * approach + 0.31 + Math.abs(b - a) * 0.0138;
  }
  function frame(a, b, seconds) {
    const travel = duration(a, b) - 2 * approach;
    const s = clamp((seconds - approach) / travel);
    const blend = s * s * (3 - 2 * s);
    const opening = a + (b - a) * blend;
    return pose(opening, clamp(Math.min(seconds, duration(a, b) - seconds) / approach));
  }
  const along = (a, b, w) => a.map((v, i) => v + (b[i] - v) * w);
  // The held wrist is a fixed offset from the grip in the palm frame.
  // Orient it along the horizontal projection of the shoulder vector.
  const wrist = Object.freeze([0.032, 0, 0.099]);
  function arm(state, shoulder, free, k) {
    const n = state.opening;
    const side = k === 1 ? n : 100 - n;
    const level = state.level * clamp((side - 6) / 42);
    if (level <= 0) return null;
    const tip = position(n, k);
    const angle = Math.atan2(shoulder[0] - tip[0], shoulder[2] - tip[2]) - Math.atan2(wrist[0] * k, wrist[2]);
    const offset = M.apply([wrist[0] * k, 0, wrist[2]], M.basis(angle, 0, 0));
    const anchor = M.add(tip, offset);
    const reach = smooth(level / 0.82);
    const close = smooth((level - 0.82) / 0.18);
    const lift = smooth(level / 0.74);
    const pitch = (-Math.PI / 2) * (1 - lift);
    const turn = angle * lift;
    const target = along(free, anchor, reach);
    const arc = 4 * reach * (1 - reach);
    target[0] += 0.055 * k * arc;
    target[1] += 0.078 * arc;
    target[2] -= 0.026 * arc;
    return { level, reach, wrist: target, tip, turn, pitch, close };
  }
  S.HomeReach = Object.freeze({ pose, frame, arm, duration, position, wrist });
})(globalThis);
