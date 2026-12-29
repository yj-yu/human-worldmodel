/* The same discrete markers and volume clock as the outer 91-tip
 * illustration. Spread them on disks within checked rest-frame
 * clearance limits. Width and exposure of the glyphs are display choices. */
(function (S) {
  'use strict';
  const T = S.AirwayTravel,
    R = S.AirwayRoutes;
  const cap = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const fract = (x) => x - Math.floor(x);
  let radii;
  function limits() {
    if (radii) return radii;
    const text = atob(S.AirwayJoint.radii);
    if (text.length !== S.AirwayData.nodes) throw Error('Airway radii');
    return (radii = Float64Array.from(text, (c) => c.charCodeAt(0) / 40));
  }
  function seed(i) {
    const theta = 6.28318530718 * fract(0.414213562373095 * i);
    const radius = 0.72 * Math.sqrt(fract(0.75487766624669 * (i + 0.37)));
    return [radius * Math.cos(theta), radius * Math.sin(theta)];
  }
  function position(path, { k, t }, vector) {
    const row = T.frames(path),
      r = limits();
    const a = path.stops[k],
      b = path.stops[k + 1];
    function offset(i, axis) {
      const f = row[i];
      return r[path.ids[i]] * (f.right[axis] * vector[0] + f.up[axis] * vector[1]);
    }
    function value(j, x, y) {
      return (x + offset(k, j)) * (1 - t) + (y + offset(k + 1, j)) * t;
    }
    return [value(0, a.x, b.x), value(1, a.y, b.y) - S.AirwayJoint.y, value(2, a.z, b.z)];
  }
  function spray(graph) {
    const { tree, paths } = graph;
    const routes = [];
    for (const p of paths) routes[p.tip] = p;
    let list = new Float32Array(5 * 1024);
    function create(cam, sample, w, h, focal) {
      let count = 0;
      const { volume, flow, transport } = sample;
      const network = transport?.tree || tree;
      const delta = cap((transport?.speed ?? flow * R.slow) * 0.004, -0.00045, 0.00045);
      const tail = Math.min(10, Math.round(Math.abs(delta) * 29000));
      const size = Math.max(0.72, Math.min(1.82, focal / 335));
      R.markers(network, volume, -1, (p, cost, hit, i) => {
        const tagged = transport?.tagged(p.tip, cost, i);
        const path = routes[p.tip.id],
          v = seed(i);
        for (let j = 0; j <= tail; j++) {
          const t = tail ? j / tail : 0,
            d = cost + t * delta;
          if (d <= 0 || d >= p.tip.cost) break;
          const at = j ? R.locate(network.nodes, p.ids, d, !!transport) : hit;
          const q = T.project(cam, position(path, at, v));
          if (q.z <= 1 || q.z > 86) continue;
          const x = w * 0.5 + q.x * focal,
            y = h * 0.5 + q.y * focal;
          const r = cap((0.26 * focal) / q.z, 1.2 * size, 10 * size) * (1 - 0.52 * t);
          if (x + r <= 0 || y + r <= 0 || x - r >= w || y - r >= h) continue;
          const gain = cap(q.z - 1, 0, 1) * cap(1.22 - q.z * 0.016, 0, 1);
          const strength = gain * (j === 0 ? (tail ? 0.91 : 0.56) : 0.41 * (1 - t));
          if (strength < 0.01) continue;
          if (count + 5 > list.length) {
            const bigger = new Float32Array(2 * list.length);
            bigger.set(list);
            list = bigger;
          }
          list[count++] = x;
          list[count++] = y;
          list[count++] = q.z;
          list[count++] = r;
          // A negative gain selects the warm sprite in both backends.
          list[count++] = tagged ? -strength : strength;
        }
      }, transport);
      return list.subarray(0, count);
    }
    return { create };
  }
  // Draw against per-pixel wall depth. A hidden trail must stay hidden even
  // when the camera looks back up the route.
  function composite({ width, height, depth }, rgba, list) {
    for (let i = 0; i < list.length; i += 5) {
      const x = list[i],
        y = list[i + 1],
        inv = 1 / list[i + 2],
        r = list[i + 3],
        gain = list[i + 4];
      const x0 = Math.max(0, Math.floor(x - r)),
        x1 = Math.min(width, Math.ceil(x + r));
      const y0 = Math.max(0, Math.floor(y - r)),
        y1 = Math.min(height, Math.ceil(y + r));
      for (let row = y0; row < y1; row++)
        for (let col = x0; col < x1; col++) {
          const t = width * row + col;
          if (inv <= depth[t]) continue;
          const a = 1 - ((col + 0.5 - x) ** 2 + (row + 0.5 - y) ** 2) / (r * r);
          if (a <= 0) continue;
          const w = a * a,
            b = w * w;
          const alpha = Math.abs(gain) * w * (0.37 + 0.63 * b);
          const k = 4 * t;
          if (gain < 0) {
            rgba[k] += (255 - rgba[k]) * alpha;
            rgba[k + 1] += (181 + 50 * b - rgba[k + 1]) * alpha;
            rgba[k + 2] += (32 + 88 * b * b - rgba[k + 2]) * alpha;
          } else {
            rgba[k] += (40 + 168 * b * b - rgba[k]) * alpha;
            rgba[k + 1] += (243 - rgba[k + 1]) * alpha;
            rgba[k + 2] += (251 - rgba[k + 2]) * alpha;
          }
        }
    }
  }
  S.AirwayFlow = Object.freeze({ limits, seed, position, spray, composite });
})(globalThis.HWMStudio);
