/* Contact geometry for a clothed desk visit. The animated caps retain
 * the same world pose whether a hand, a reflection or the room is drawn. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    K = S.HomeTyping,
    M = S.HomeMesh,
    T = M.Mat;
  const unit = (p) => p.map((x) => x * 0.001);
  // Reuse pre-tessellated rounded surfaces. Only the keys whose travel has
  // changed need new vertices. Top legends use the lower part of the monitor
  // texture and remain registered during vertical movement.
  function neutral(key) {
    const m = M.create();
    const tint = key.ch === ' ' ? 0x418680 : key.ch ? 0xf2eadc : 0x54676e;
    m.part(4, () => {
      m.group(4.21 - key.z * 0.001, K.top * 0.001, -0.324 + key.x * 0.001, -Math.PI / 2, () => {
        m.box(0, -0.0046, 0, key.width / 1000, 0.0092, 0.01765, tint, T.paint, 0.00155, 1);
        const cap = m.patches[3];
        cap.m = T.print;
        for (const { points } of m.patches) {
          for (let i = 0; i < points.length; i += 6) {
            const h = points[i + 1],
              inset = 1 - 12 * (h - 0.7888);
            points[i] = (4.21 - key.z * 0.001) * (1 - inset) + points[i] * inset;
            points[i + 2] = (-0.324 + key.x * 0.001) * (1 - inset) + points[i + 2] * inset;
          }
        }
        if (key.ch === 'f' || key.ch === 'j')
          m.box(0, 0.00008, 0.005, 0.006, 0.00044, 0.00094, 0xccbfa9, T.paint, 0.0002, 1);
      });
    });
    return m.patches;
  }
  let neutralKeys;
  function keycaps(state = null) {
    neutralKeys ??= K.keys.map(neutral);
    const out = [];
    for (const key of K.keys) {
      const patches = neutralKeys[key.index];
      const depth = state?.moving.find((s) => s.key.index === key.index)?.press || 0;
      if (!depth) out.push(...patches);
      else
        for (const part of patches) {
          const points = new Float32Array(part.points);
          for (let i = 1; i < points.length; i += 6) points[i] -= depth * K.travel * 0.001;
          out.push({ ...part, points });
        }
    }
    return out;
  }
  function aim(state) {
    const { last, next, ms } = state;
    const near = next ?? last;
    const progress = state.count / state.clip.text.length;
    // Read along the current line. Briefly check the keyboard when reaching
    // for the number row, then look back to the monitor.
    const peek = Math.max(
      ...state.clip.strokes.map((s) => (s.key.row === 0 ? Math.exp(-(((ms - s.down + 65) / 128) ** 2)) : 0)),
      0,
    );
    const x = (0.217 * progress - 0.11) * (1 - peek) + (peek * near.x) / 1000;
    return [x, 1.025 - 0.23 * peek, -0.524 + 0.135 * peek];
  }
  // Keep both hands clear of the transport in either orientation. Fit
  // the complete work surface at 1x so movement of a finger never pulls
  // the camera. Undo only the camera dolly for the calculation of the
  // focal length. Zooming in may then crop the keys intentionally.
  function compose(view, h, rect, zoom, distance) {
    const { Vec3 } = S.Math;
    const xs = [],
      ys = [];
    const keyboard = distance > 0;
    // The high point is at the knuckles, well inside the edge of the
    // case. Use two support planes to keep that empty corner from
    // shrinking the whole keyboard on narrow screens.
    const planes = keyboard
      ? [
          [4.505, 4.616, 0.796, -0.461, -0.158],
          [4.462, 4.572, 0.862, -0.442, -0.179],
        ]
      : [
          [4.731, 4.731, 1.334, -0.672, 0.052],
          [4.731, 4.731, 0.917, -0.672, 0.052],
        ];
    for (const [near, far, y, start, end] of planes)
      for (const x of [near, far])
        for (const z of [start, end]) {
          const [a, b, c] = Vec3.transformMat4([x, y, z], view);
          const depth = Math.max(0.056, -c + (zoom - 1) * distance);
          xs.push(a / depth);
          ys.push(-b / depth);
        }
    const l = Math.min(...xs),
      r = Math.max(...xs),
      t = Math.min(...ys),
      b = Math.max(...ys);
    const scale = 0.955 * Math.min(rect.width / (r - l), rect.height / (b - t));
    const frame = { ...rect, x: rect.x - 0.5 * (l + r) * scale, y: rect.y - 0.5 * (t + b) * scale };
    return { fov: 2 * Math.atan(h / (2 * scale)), frame };
  }
  S.HomeTypingRig = Object.freeze({ unit, aim, keycaps, compose });
})(globalThis);
