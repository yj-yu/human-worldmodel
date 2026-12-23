/* Plan a smooth inspection camera before replaying a walk. A frame-by-frame
 * search can alternate sides of a doorway. Optimise one path through the
 * available sightlines, then look it up by distance in either direction. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const sq = (x) => x * x;
  const count = 24,
    step = (2 * Math.PI) / count;
  // A room has thousands of patch bounds. Organise their padded ray tests
  // once for the thousands of candidate cameras on the first walk.
  function index(boxes) {
    const ids = Array.from({ length: boxes.length / 6 }, (_, i) => i * 6);
    function build(a, b) {
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = a; i < b; i++) {
        const offset = ids[i];
        for (let k = 0; k < 3; k++) {
          box[k] = Math.min(box[k], boxes[offset + k]);
          box[k + 3] = Math.max(box[k + 3], boxes[offset + k + 3]);
        }
      }
      if (b - a <= 5) return { box, a, b };
      const span = (k) => box[k + 3] - box[k];
      const axis = [0, 1, 2].reduce((x, y) => (span(x) > span(y) ? x : y));
      const value = (i) => boxes[i + axis] + boxes[i + axis + 3];
      const order = ids.slice(a, b).sort((x, y) => value(x) - value(y));
      for (let i = a; i < b; i++) ids[i] = order[i - a];
      const c = (a + b) >> 1;
      return { box, left: build(a, c), right: build(c, b) };
    }
    const root = build(0, ids.length);
    return function hit(origin, ray, radius = 0.09) {
      let best = 1;
      function enter(box, i) {
        let lo = 0,
          hi = best;
        for (let k = 0; k < 3; k++) {
          const a = box[i + k] - radius - origin[k],
            b = box[i + k + 3] + radius - origin[k],
            d = ray[k];
          if (Math.abs(d) < 1e-9) {
            if (a > 0 || b < 0) return 1;
          } else {
            lo = Math.max(lo, (d > 0 ? a : b) / d);
            hi = Math.min(hi, (d > 0 ? b : a) / d);
            if (lo > hi) return 1;
          }
        }
        return lo;
      }
      function visit(node) {
        if (enter(node.box, 0) >= best) return;
        if (node.left) {
          visit(node.left);
          visit(node.right);
        } else for (let i = node.a; i < node.b; i++) best = Math.min(best, enter(boxes, ids[i]));
      }
      visit(root);
      return best;
    };
  }
  function smooth(rows) {
    return rows.map((row, i) =>
      row.map((v, j) => (2 * v + (rows[i - 1] ?? row)[j] + (rows[i + 1] ?? row)[j]) * 0.25),
    );
  }
  function plan(guide, height, bearing, hit) {
    const n = Math.max(9, Math.ceil(guide.span / 0.099)),
      delta = guide.span / n;
    const radius = height > 0.8 ? 2.16 : 1.62;
    const candidates = [];
    for (const rise of height > 0.8 ? [0.11, 0.224, 0.338] : [0.178, 0.398, 0.618, 0.838, 1.058]) {
      for (let i = 0; i < count; i++) {
        const yaw = i * step,
          reach = radius * Math.cos(rise);
        const ray = [
          reach * Math.sin(yaw),
          Math.min(2.57 - height, radius * Math.sin(rise)),
          -reach * Math.cos(yaw),
        ];
        candidates.push({ yaw, rise, ray });
      }
    }
    // Permitted transitions and their angular velocities are independent
    // of the route. Include the wrap from the last yaw bin to the first.
    const edges = candidates.map(({ yaw, rise }) => {
      const previous = [];
      for (const [i, c] of candidates.entries()) {
        const dy = Math.abs(wrap(c.yaw - yaw)),
          dt = Math.abs(c.rise - rise);
        if (dy > step * 1.1 || dt > 0.23) continue;
        previous.push([i, 30 * (sq(dy * Math.cos(rise)) + sq(dt))]);
      }
      return previous;
    });
    const path = [],
      positions = [];
    let cost;
    for (let j = 0; j <= n; j++) {
      const d = j * delta,
        [x, z] = S.HomeFootsteps.at(guide, d);
      const pivot = [x, height, z],
        desired = S.HomeFootsteps.course(guide, d) + bearing;
      positions.push(pivot);
      const parents = new Int16Array(candidates.length);
      const next = new Float64Array(candidates.length);
      for (let i = 0; i < candidates.length; i++) {
        const { yaw, rise, ray } = candidates[i];
        const distance = hit(pivot, ray, 0.123);
        const obstruction = sq(1 - distance) * 51;
        const angle = wrap(yaw - desired);
        next[i] = sq(angle) + sq(rise - 0.165) * 4.2 + obstruction;
        if (cost) {
          let low = Infinity;
          for (const [from, price] of edges[i]) {
            const total = cost[from] + price;
            if (total < low) {
              low = total;
              parents[i] = from;
            }
          }
          next[i] += low;
        }
      }
      path.push(parents);
      cost = next;
    }
    let cur = cost.indexOf(Math.min(...cost)),
      rays = [];
    for (let k = n; k >= 0; k--) {
      rays[k] = candidates[cur].ray;
      cur = path[k][cur];
    }
    // Ease the direction in world coordinates before testing clearances.
    // Approaching a wall also retracts the arm in earlier samples.
    for (let i = 0; i < 9; i++) rays = smooth(rays);
    const limits = rays.map((v, i) => [Math.hypot(...v) * hit(positions[i], v, 0.095)]);
    for (let i = 1; i <= n; i++) limits[i][0] = Math.min(limits[i][0], limits[i - 1][0] + delta * 0.47);
    for (let i = n; i > 0; i--) limits[i - 1][0] = Math.min(limits[i - 1][0], limits[i][0] + delta * 0.47);
    const reach = smooth(smooth(limits));
    return function at(d) {
      const q = Math.min(n, Math.max(0, d / delta)),
        i = Math.min(n - 1, Math.floor(q));
      const mix = (a, b) => a + (q - i) * (b - a);
      const direction = M.unit(rays[i].map((x, k) => mix(x, rays[i + 1][k])));
      return M.scale(direction, mix(reach[i][0], reach[i + 1][0]));
    };
  }
  function create(boxes) {
    let hit,
      cache = null;
    return (guide, height, bearing) => {
      if (!hit) hit = index(boxes);
      if (cache?.nodes !== guide.nodes || cache.height !== height || cache.bearing !== bearing)
        cache = { nodes: guide.nodes, height, bearing, at: plan(guide, height, bearing, hit) };
      return cache.at(guide.d);
    };
  }
  // Project an envelope of the stride into a unit-distance image plane.
  // Enclose both possible foot placements instead of following whichever
  // leg is closest. This keeps framing independent of alternating contact.
  function aperture(pivot, eye, heading, high, wide, h, zoom, whole) {
    const back = M.unit(M.sub(eye, pivot));
    const arm = Math.hypot(...M.sub(eye, pivot));
    const right = M.unit(M.cross([0, 1, 0], back)),
      up = M.cross(back, right);
    const forward = [Math.sin(heading), 0, -Math.cos(heading)];
    const across = [Math.cos(heading), 0, Math.sin(heading)];
    const dot = (v, q) => v[0] * q[0] + v[1] * q[1] + v[2] * q[2];
    let x = 0,
      lo = 0,
      hi = 0;
    function frame(halfWidth, from, to, height) {
      for (const side of [-halfWidth, halfWidth])
        for (const progress of [from, to]) {
          const point = M.add(M.scale(forward, progress), M.scale(across, side));
          point[1] = height - pivot[1];
          const d = Math.max(0.073, arm - dot(point, back));
          x = Math.max(x, Math.abs(dot(right, point) / d));
          const y = dot(up, point) / d;
          hi = Math.max(y, hi);
          lo = Math.min(y, lo);
        }
    }
    frame(0.176, -0.53, 0.545, -0.022);
    frame(0.21, -0.34, 0.403, 0.55);
    if (whole) {
      frame(0.34, -0.24, 0.31, 1.37);
      frame(0.158, -0.18, 0.234, 1.88);
    } else frame(0.164, -0.173, 0.178, 1.087);
    const half = Math.max((x * h) / wide, ((hi - lo) * 0.5 * h) / high);
    const slope = (half * 1.035) / zoom;
    return {
      fov: Math.max(0.174, Math.min(2.97, 2 * Math.atan(slope))),
      vertical: ((hi + lo) * 0.5) / (half * 1.035),
    };
  }
  S.HomeRouteCamera = Object.freeze({ create, index, plan, aperture });
})(globalThis);
