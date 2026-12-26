/* Park stairs in metres. The renderer and both moving figures use the
 * same treads. Poses are illustrative. The walk ledger never reads them. */
(function (S) {
  'use strict';
  const { mix, clamp } = S.HanParks;
  const G = S.HomeGait;
  const flat = G.shoe();
  const tau = 2 * Math.PI;
  const smooth = (x) => {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  function flight(a, b, landing = 0.123) {
    const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const lift = Math.abs(b[1] - a[1]);
    if (lift < 0.06 || span < 0.01) return null;
    // Avoid unnecessarily narrow steps on steep runs while leaving the
    // full measured path length and both landing coordinates untouched.
    const n = Math.max(Math.ceil(lift / 0.134), Math.min(Math.ceil(lift / 0.104), Math.floor(span / 0.269)));
    const depth = span / n,
      rise = lift / n;
    const up = b[1] > a[1];
    const low = up ? a : b,
      high = up ? b : a;
    const unit = [(high[0] - low[0]) / span, 0, (high[2] - low[2]) / span];
    const yaw = Math.atan2(unit[0], -unit[2]);
    const project = (p) => (p[0] - low[0]) * unit[0] + (p[2] - low[2]) * unit[2];
    const centre = (k) => mix(low, high, (k + 0.5) / n);
    const offset = 0.139;
    function top(k) {
      if (k < 0) return low[1] + landing;
      if (k >= n) return high[1] + landing;
      return Math.min(high[1] + landing, low[1] + (k + 0.5) * rise + offset);
    }
    return { a, b, up, low, high, unit, n, span, depth, rise, yaw, project, centre, top };
  }
  const byEdge = new WeakMap();
  function stairs(edge) {
    if (!edge || (edge.kind !== 'stairs' && edge.way !== 'plant-stair')) return null;
    if (!byEdge.has(edge))
      byEdge.set(edge, flight(edge.a.p, edge.b.p, edge.way === 'plant-stair' ? 0.12 : 0.123));
    return byEdge.get(edge);
  }

  // q counts treads in walking order. At integer q the leading shoe
  // meets the new tread. Leave the other one planted a little longer.
  function frame(f, q, ascending, walking = true) {
    const { n, depth, rise, low, top } = f;
    const sign = ascending ? 1 : -1;
    const index = (k) => (ascending ? k : n - 1 - k);
    const height = low[1] + (ascending ? q : n - q) * rise + 0.133;
    const phase = tau * (0.25 + q * 0.5);
    const seed = walking ? G.frame(phase) : G.stand();
    const { root, y } = seed;
    const feet = [];
    const slack = 0.014;
    // Allow heel overhang on the narrow indoor staircase. Leave the
    // front of the shoe clear of the next riser. Reverse on descent.
    const shift = 0.075 + sign * Math.max(0, 0.127 + slack - depth / 2);
    let hips = walking ? 0.901 + 0.017 * Math.sin(tau * (q - 0.19)) : 0.957;
    root.lean += walking ? (ascending ? 0.107 : 0.035) : 0.014;
    for (const foot of seed.feet) {
      const { side } = foot;
      const offset = side < 0 ? 1 : 0;
      const k = walking ? Math.floor((q + offset) * 0.5) * 2 - offset : clamp(Math.floor(q), 0, n - 1);
      const time = walking ? clamp((q - k - 1.16) / 0.84) : 0;
      // Lift before reaching the first nosing. Pass the second one
      // before lowering the shoe. Descending uses the reverse order.
      const along = ascending ? smooth((time - 0.32) / 0.68) : 1 - smooth((0.68 - time) / 0.68);
      const climb = ascending ? smooth(time / 0.74) : 1 - smooth((1 - time) / 0.74);
      const clear = 0.101 * Math.sin(Math.PI * time) ** 2;
      const floor = lerp(top(index(k)), top(index(k + 2)), climb) + 0.002 - height;
      const z = (q - k - 0.5 - 2 * along) * depth + shift;
      const hip = foot.hip.slice();
      hip[1] -= y;
      const x = side * 0.094;
      const ankle = [x, floor + clear + 0.097, z];
      const span2 = (x - hip[0]) ** 2 + (z - hip[2]) ** 2;
      const ceiling = ankle[1] + Math.sqrt((G.shin + G.thigh - 0.001) ** 2 - span2) - hip[1];
      // Smooth the height limit while transferring weight. Solve the
      // knee on the two fixed-length segments after both ankles are known.
      const d = Math.max(0, 0.025 - Math.abs(ceiling - hips));
      hips = Math.min(hips, ceiling) - (d * d) / 0.1;
      feet.push({
        ...foot,
        hip,
        ankle,
        floor,
        boot: flat,
        toeOut: 0,
        swing: time > 0,
        anchor: [x, z - 0.064, clear],
        tread: index(k),
        nextTread: index(k + 2),
      });
    }
    return G.articulate(root, feet, hips);
  }

  function place(f, d, ascending, walking) {
    const q = clamp((ascending ? d : f.span - d) / f.depth, 0, f.n);
    const yaw = f.yaw + (ascending ? 0 : Math.PI);
    const gait = frame(f, q, ascending, walking);
    return { yaw, gait, q, ascending };
  }
  function placement(pose, walking) {
    const f = stairs(pose.edge);
    if (!f) return null;
    return place(f, f.project(pose.p), Math.cos(pose.yaw - f.yaw) > 0, walking);
  }
  // A visitor can be on a parallel path above a flight. Resolve the
  // height and the lateral footprint as well as the plan coordinates.
  function visible(g) {
    const flights = [];
    for (const edge of g.edges) {
      const f = stairs(edge);
      if (f && !flights.includes(f)) flights.push(f);
    }
    return function (p, yaw) {
      for (const f of flights) {
        const x = p[0] - f.low[0],
          z = p[2] - f.low[2];
        if (Math.abs(x * f.unit[2] - z * f.unit[0]) > 0.92) continue;
        const d = f.project(p);
        if (d < 0 || d > f.span) continue;
        const y = f.low[1] + 0.133 + (f.rise * d) / f.depth;
        if (Math.abs(p[1] - y) > 0.048) continue;
        const q = place(f, d, Math.cos(yaw + Math.PI * 0.5 - f.yaw) > 0, true);
        return { ...q, yaw: q.yaw - Math.PI * 0.5, p: [p[0], y, p[2]] };
      }
      return null;
    };
  }

  // Visitors follow a closed lane with its own measured arc length.
  // Convert its steep runs to extra walking time and invert the same
  // map for playback, including negative offsets and multiple laps.
  function timing(points, pos) {
    const cost = [0];
    for (let i = 1; i < points.length; i++) {
      const ds = pos[i] - pos[i - 1];
      const dh = Math.abs(points[i][1] - points[i - 1][1]);
      cost.push(cost.at(-1) + (dh > 0.22 * ds ? 1.74 : 1) * ds);
    }
    function project(d, a, b) {
      const turns = Math.floor(d / a.at(-1));
      const q = d - turns * a.at(-1);
      let l = 0,
        r = a.length - 1;
      while (l + 1 < r) {
        const mid = (l + r) >> 1;
        if (a[mid] <= q) l = mid;
        else r = mid;
      }
      return turns * b.at(-1) + lerp(b[l], b[r], (q - a[l]) / (a[r] - a[l]));
    }
    const effort = (d) => project(d, pos, cost);
    const travel = (d, t) => project(effort(d) + t, cost, pos);
    const duration = (d, x) => effort(d + x) - effort(d);
    return { travel, duration };
  }

  S.HanSteps = Object.freeze({ flight, stairs, frame, placement, visible, timing });
})(globalThis.HWMStudio);
