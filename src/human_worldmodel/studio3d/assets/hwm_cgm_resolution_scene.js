/* A rest-surface landmark on the left upper arm. Reuse the skin
 * vertex's rig weights, including in the walking and running poses.
 * This is a schematic CGM marker with the same projection as the pins. */
(function (S) {
  'use strict';
  const V = S.Math.Vec3;
  let site;
  function landmark() {
    if (site) return site;
    const { count, vertices: v } = S.Body.anatomy().layers[0];
    const target = [0.232, 1.249, 0.016];
    let best = Infinity,
      id = -1;
    for (let k = 0; k < count; k++) {
      const j = 12 * k;
      const d = (v[j] - target[0]) ** 2 + (v[j + 1] - target[1]) ** 2 + (v[j + 2] - target[2]) ** 2;
      if (d < best) {
        id = k;
        best = d;
      }
    }
    if (id < 0 || best > 0.0025) throw new RangeError('upper arm landmark');
    const j = 12 * id,
      center = Array.from(v.slice(j, j + 3));
    let n = V.normalize(Array.from(v.slice(j + 3, j + 6)));
    if (n[0] < 0) n = V.scale(n, -1);
    const tangent = V.normalize(V.cross([0, 1, 0], n));
    const other = V.cross(n, tangent);
    site = { layer: 0, layerVertex: id, n: 1, bounds: { center }, normal: n, tangent, other };
    return site;
  }
  function project(cam, pose) {
    const mark = landmark(),
      p = mark.bounds.center;
    const cast = (v) => cam.project(S.ReachRig.anchor(mark, pose, v));
    const origin = cast(p);
    const tip = cast(V.scaleAndAdd(p, mark.normal, 0.006));
    const x = cast(V.scaleAndAdd(p, mark.tangent, 0.016)),
      y = cast(V.scaleAndAdd(p, mark.other, 0.016));
    // The small cut surface is shown only from the outer side.
    if (tip[2] <= origin[2]) return { origin, art: '' };
    const circle = (ctr, r, color, edge = 'none') => {
      const d = Array.from({ length: 29 }, (_, i) => {
        const a = (i / 28) * Math.PI * 2;
        return [0, 1]
          .map((k) =>
            (ctr[k] + r * (Math.cos(a) * (x[k] - origin[k]) + Math.sin(a) * (y[k] - origin[k]))).toFixed(2),
          )
          .join(' ');
      }).join(' ');
      return `<polygon points="${d}" fill="${color}" stroke="${edge}" stroke-width=".65"/>`;
    };
    return {
      origin: tip,
      art:
        circle(origin, 1.16, '#c4e2db', '#102b3e') +
        circle(origin, 0.96, '#416079') +
        circle(tip, 0.91, '#f1fcfb', '#49888c') +
        circle(tip, 0.59, '#1a6870') +
        circle(tip, 0.28, '#5cf9df'),
    };
  }
  S.CgmResolutionScene = Object.freeze({ landmark, project });
})(globalThis.HWMStudio);
