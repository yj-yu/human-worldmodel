/* Route the camera along validated, linear atlas segments. The interpolated
 * objects are the gaze and frame. Interpolating the eye on a spline instead
 * would let it leave a narrow bend. Distances always refer to the rest mesh. */
(function (S) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    offset = S.AirwayJoint.y;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (v) => {
    const h = Math.hypot(...v);
    if (!(h > 1e-8)) throw Error('Undefined airway direction');
    return v.map((x) => x / h);
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const blend = (a, b, t) => a.map((v, k) => mix(v, b[k], t));
  const subtract = (a, b) => a.map((x, i) => x - b[i]);
  const turn = (a, b, t) => a.map((x, i) => Math.cos(t) * x + Math.sin(t) * b[i]);
  function locate(path, d) {
    const a = path.stops;
    let i = 0,
      j = a.length - 1;
    while (j > i + 1) {
      const m = (i + j) >> 1;
      if (a[m].distance > d) j = m;
      else i = m;
    }
    const u = a[i],
      v = a[j];
    const t = clamp((d - u.distance) / (v.distance - u.distance), 0, 1);
    return { i, u, v, t };
  }
  function station(path, d) {
    const { i, u, v, t } = locate(path, d);
    return {
      i,
      t,
      point: [mix(u.x, v.x, t), mix(u.y, v.y, t) - offset, mix(u.z, v.z, t)],
      r: mix(u.r, v.r, t),
      node: t < 0.5 ? u : v,
      edge: v,
    };
  }
  // Minimal rotation transport. Reconstructing a transverse axis from a
  // world vertical at every bend would flip the view on vertical stretches.
  function transport(a, b, right) {
    const axis = cross(a, b);
    const swing = cross(axis, right);
    const tail = cross(axis, swing);
    const factor = 1 / (1 + dot(a, b));
    return unit(right.map((x, j) => x + swing[j] + tail[j] * factor));
  }
  function frames(path) {
    if (path.frames) return path.frames;
    const row = [];
    for (const v of path.stops) {
      const step = 1.12 * v.r + 1.72;
      const a = station(path, v.distance - step * 0.74).point;
      const b = station(path, v.distance + step * 1.38).point;
      const front = unit(subtract(b, a));
      const p = row[row.length - 1];
      const right = p ? transport(p.front, front, p.right) : unit(cross(front, [0, 0, -1]));
      row.push({ front, right, up: cross(right, front) });
    }
    return (path.frames = row);
  }
  function graph(tree) {
    const { nodes } = tree;
    if (tree.fine || nodes.length !== S.AirwayData.nodes) throw Error('Stay on inside-tested branches');
    const next = nodes.map(() => []);
    const through = nodes.map(() => []);
    const byLobe = Array.from({ length: 5 }, () => []);
    for (const a of nodes) if (a.up >= 0) next[a.up].push(a.id);
    const paths = tree.paths.map(({ ids, tip }, id) => {
      const stops = ids.map((i) => nodes[i]);
      const forks = stops.filter((n) => next[n.id].length > 1);
      const path = { id, stops, ids, tip: tip.id, lobe: tip.lobe, end: tip.distance, forks };
      // Favor a long, open continuation without taking a sharp side branch.
      let sum = 0,
        bend = 0,
        prior;
      for (let i = 1; i < stops.length; i++) {
        const a = stops[i - 1],
          b = stops[i];
        const dir = unit([b.x - a.x, b.y - a.y, b.z - a.z]);
        if (prior) bend += 1 - dot(prior, dir);
        prior = dir;
        sum += Math.min(a.r, b.r) * (b.distance - a.distance);
      }
      path.score = sum / (1 + 0.068 * bend);
      for (const k of ids) through[k].push(path);
      byLobe[tip.lobe].push(path);
      return path;
    });
    for (const list of [...through, ...byLobe]) list.sort((a, b) => b.score - a.score || a.id - b.id);
    const fork = paths[0].forks[0];
    function choose(node = 0, lobe = -1, current = null) {
      const choices = through[node] || through[0];
      if (current && choices.includes(current) && (lobe < 0 || current.lobe === lobe)) return current;
      return choices.find((a) => a.lobe === lobe) || choices[0];
    }
    function junction(path, d) {
      const at = path.forks.find((v) => v.distance >= d - 0.02);
      if (!at) return null;
      const i = path.ids.indexOf(at.id);
      return {
        at,
        branches: next[at.id].map((id) => {
          const route = choose(id, -1, path);
          return { id, route, on: path.ids[i + 1] === id, mask: nodes[id].mask, count: through[id].length };
        }),
      };
    }
    function shared(a, b) {
      let i = 0;
      while (i + 1 < Math.min(a.ids.length, b.ids.length) && a.ids[i + 1] === b.ids[i + 1]) i++;
      return a.stops[i];
    }
    return { tree, paths, through, byLobe, nodes, next, choose, shared, junction, fork };
  }
  // In free deformation both sides use the same vertical coefficient.
  // Coordinates are rebased around the torso to retain submillimetre precision.
  function stretch(cal, volume) {
    if (cal.mode !== 'free') throw Error('Neutral breathing calibration required');
    const f = S.Lung.frame(cal, volume);
    return { scale: f.radius, vertical: 1 + f.shift * cal.a[0] };
  }
  function deform([x, y, z], { scale, vertical }) {
    const mid = 1455 - offset;
    return [x * scale, y > mid ? y : mid + (y - mid) * vertical, (z + 39) * scale - 39];
  }
  function camera(path, position, transform, yaw = 0, pitch = 0) {
    const d = clamp(position, 0, path.end);
    const at = station(path, d),
      { i, t, point } = at;
    const basis = frames(path);
    const x = basis[i],
      y = basis[i + 1];
    const a = blend(x.front, y.front, t),
      b = blend(x.right, y.right, t);
    // Blend the optical axis at the anchor plane. The eye itself applies the
    // exact piecewise map below. A hard derivative here would jerk the view.
    const dy = mix(1, transform.vertical, clamp((1461 - offset - point[1]) / 12, 0, 1));
    const f = unit([a[0] * transform.scale, a[1] * dy, a[2] * transform.scale]);
    const u = unit(cross(b, f));
    const r = unit(cross(f, u));
    const flat = turn(f, r, yaw);
    return {
      eye: deform(point, transform),
      right: turn(r, f, -yaw),
      front: turn(flat, u, pitch),
      up: turn(u, flat, -pitch),
      at,
      d,
      transform,
    };
  }
  function unwarp([x, y, z], { scale, vertical }) {
    const mid = 1455 - offset;
    return [x / scale, y > mid ? y : mid + (y - mid) / vertical, (z + 39) / scale - 39];
  }
  function project(cam, point) {
    const a = subtract(deform(point, cam.transform), cam.eye);
    const z = dot(cam.front, a);
    return { z, x: dot(cam.right, a) / z, y: -dot(cam.up, a) / z };
  }
  S.AirwayTravel = Object.freeze({ graph, station, frames, camera, stretch, deform, unwarp, project });
})(globalThis.HWMStudio);
