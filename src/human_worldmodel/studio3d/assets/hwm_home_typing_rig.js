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
  S.HomeTypingRig = Object.freeze({ unit, aim, keycaps });
})(globalThis);
