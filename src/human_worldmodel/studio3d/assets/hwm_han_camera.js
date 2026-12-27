/* Shared perspective between rasterisation, screen labels and hit
 * tests. Map mode keeps north up even when the orbit angle changes. */
(function (S) {
  'use strict';
  const { Mat4: Mat, Ray, Vec3: V } = S.Math;
  const { clamp, mix, edgePoint } = S.HanParks;
  const pi = Math.PI;
  function direction(yaw, pitch) {
    const scale = Math.cos(pitch);
    return [Math.sin(yaw) * scale, -Math.sin(pitch), -Math.cos(yaw) * scale];
  }
  // Close landmarks are framed from a point inside a real corridor.
  // Expanding the orbit radius on portrait screens would put the lens
  // behind a wall. Use the wider vertical FOV at that same point.
  function viewpoint(eye, center, portrait) {
    const distance = S.HanParks.gap(eye, center);
    const yaw = Math.atan2(center[0] - eye[0], eye[2] - center[2]);
    const pitch = Math.asin((eye[1] - center[1]) / distance);
    const view = { center, distance, yaw, pitch, indoor: 1 };
    if (portrait) {
      const narrow = viewpoint(portrait.eye, portrait.target);
      view.narrow = {
        yaw: Math.atan2(Math.sin(narrow.yaw - yaw), Math.cos(narrow.yaw - yaw)),
        pitch: narrow.pitch - pitch,
        scale: narrow.distance / distance,
        delta: V.sub(narrow.center, center),
      };
    }
    return view;
  }
  function initial(g) {
    const [yaw, pitch, distance] = g.view;
    return {
      mode: 'orbit',
      center: g.center.slice(),
      distance,
      yaw,
      pitch,
      zoom: 1,
      follow: 6.1,
      turn: 0,
      lift: 0.31,
      eyeTilt: 0.065,
    };
  }
  // The follow camera should stop in front of an arcade, a retaining wall
  // or the underside of a deck. Store just the triangles near the mapped
  // walks, without retaining the full vertex buffers after GPU upload.
  function obstacles(g, ...parts) {
    const cell = (v) => Math.floor(v / 12);
    const cells = new Map(),
      wide = [];
    const id = (x, z) => x * 65536 + z;
    for (const { a, b } of g.edges) {
      for (let x = cell(Math.min(a.p[0], b.p[0])) - 2; x <= cell(Math.max(a.p[0], b.p[0])) + 2; x++)
        for (let z = cell(Math.min(a.p[2], b.p[2])) - 2; z <= cell(Math.max(a.p[2], b.p[2])) + 2; z++) {
          const key = id(x, z);
          if (!cells.has(key)) cells.set(key, []);
        }
    }
    const list = [];
    for (const { indices: t, vertices: v } of parts) {
      for (let k = 0; k < t.length; k += 3) {
        const a = t[k] * 12,
          b = t[k + 1] * 12,
          c = t[k + 2] * 12;
        if (v[a + 9] === S.HanGeo.M.leaf) continue;
        if (Math.max(v[a + 1], v[b + 1], v[c + 1]) < 0.95) continue;
        const ax = v[a],
          ay = v[a + 1],
          az = v[a + 2];
        const ux = v[b] - ax,
          uy = v[b + 1] - ay,
          uz = v[b + 2] - az;
        const vx = v[c] - ax,
          vy = v[c + 1] - ay,
          vz = v[c + 2] - az;
        // Ignore tiny fittings and joint caps that would jerk the view.
        if ((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2 < 0.098) continue;
        const l = cell(Math.min(ax, v[b], v[c])),
          r = cell(Math.max(ax, v[b], v[c]));
        const j = cell(Math.min(az, v[b + 2], v[c + 2])),
          n = cell(Math.max(az, v[b + 2], v[c + 2]));
        let used = false;
        if ((r - l + 1) * (n - j + 1) > 48) {
          wide.push(list.length);
          used = true;
        } else {
          for (let x = l; x <= r; x++)
            for (let z = j; z <= n; z++) {
              const bin = cells.get(id(x, z));
              if (!bin) continue;
              bin.push(list.length);
              used = true;
            }
        }
        if (used) list.push(ax, ay, az, ux, uy, uz, vx, vy, vz);
      }
    }
    for (const [key, bin] of cells) cells.set(key, new Uint32Array(bin));
    return clipper(cells, wide, new Float32Array(list), id, cell);
  }

  function clipper(cells, wide, data, id, cell) {
    // Two-sided ray/triangle tests between the avatar's shoulders and
    // the lens. A small tolerance at triangle edges closes cracks.
    return (origin, direction, distance) => {
      const [x, y, z] = origin,
        [dx, dy, dz] = direction;
      const ax = cell(x),
        az = cell(z),
        bx = cell(x + dx * distance),
        bz = cell(z + dz * distance);
      let limit = distance;
      function scan(rows) {
        if (!rows) return;
        for (let j = 0; j < rows.length; j++) {
          const i = rows[j];
          const ux = data[i + 3],
            uy = data[i + 4],
            uz = data[i + 5];
          const vx = data[i + 6],
            vy = data[i + 7],
            vz = data[i + 8];
          const px = dy * vz - dz * vy,
            py = dz * vx - dx * vz,
            pz = dx * vy - dy * vx;
          const det = ux * px + uy * py + uz * pz;
          if (Math.abs(det) < 1e-8) continue;
          const tx = x - data[i],
            ty = y - data[i + 1],
            tz = z - data[i + 2];
          const u = (tx * px + ty * py + tz * pz) / det;
          if (u < -0.000001 || u > 1.000001) continue;
          const qx = ty * uz - tz * uy,
            qy = tz * ux - tx * uz,
            qz = tx * uy - ty * ux;
          const v = (dx * qx + dy * qy + dz * qz) / det;
          if (v < -0.000001 || u + v > 1.000001) continue;
          const d = (vx * qx + vy * qy + vz * qz) / det;
          if (d > 0 && d < limit) limit = d;
        }
      }
      scan(wide);
      for (let i = Math.min(ax, bx); i <= Math.max(ax, bx); i++)
        for (let j = Math.min(az, bz); j <= Math.max(az, bz); j++) scan(cells.get(id(i, j)));
      return limit;
    };
  }
  function optic(g, camera, frame, w, h, map = false, offset = [0, 0], sight = null) {
    const aspect = w / h;
    // Shift the viewpoint along the pavement on a phone. A simple
    // dolly backwards would enter the café. Keep user pan and zoom.
    if (!map && camera.mode === 'orbit' && camera.narrow && aspect < 1.13) {
      const a = clamp((1.13 - aspect) / 0.61),
        p = camera.narrow;
      camera = {
        ...camera,
        center: camera.center.map((x, i) => x + a * p.delta[i]),
        distance: camera.distance * (1 + a * (p.scale - 1)),
        yaw: camera.yaw + a * p.yaw,
        pitch: camera.pitch + a * p.pitch,
      };
    }
    const { mode, yaw, pitch, center } = camera;
    const target = center.slice();
    if (map) {
      const scale = Math.min(w / (g.nodeul ? 850 : 910), h / (g.nodeul ? 539 : 618)) * camera.zoom;
      const cx = w * (0.5 + offset[0]),
        cy = h * (0.5 + offset[1]);
      const project = (p) => [cx + (p[0] - target[0]) * scale, cy + (p[2] - target[2]) * scale, 1];
      const ground = (x, y) => [target[0] + (x - cx) / scale, target[2] + (y - cy) / scale];
      return {
        map: true,
        scale,
        yaw: 0,
        project,
        ground,
        w,
        h,
        center: target,
        eye: [target[0], 950, target[2]],
      };
    }
    let eye,
      distance,
      look,
      heading,
      fov = 0.753;
    if (mode === 'orbit') {
      // Preserve the horizontal field across portrait and narrow windows.
      const widthGain = Math.max(0.78, Math.min(2.28, 1.39 / aspect));
      distance = camera.distance * (1 + (widthGain - 1) * (1 - (camera.indoor || 0)));
      if (aspect < 1) fov = 0.98;
      if (camera.aperture) fov = camera.aperture;
      heading = yaw;
      look = direction(yaw, pitch);
      eye = V.scaleAndAdd(target, look, -distance);
    } else {
      heading = frame.yaw + camera.turn;
      const p = frame.p;
      // Look farther up a rising stair or down a descending one. Looking
      // backwards reverses that correction, looking sideways cancels it.
      const incline = clamp(frame.incline || 0, -0.63, 0.63) * Math.cos(camera.turn);
      if (mode === 'follow') {
        const target = [p[0], p[1] + 1.06, p[2]];
        let reach = Math.min(18, camera.follow * Math.max(1, 0.82 / aspect));
        // Ease into confined areas before truss posts reach the sight
        // ray. Three-dimensional distance separates the floors below.
        for (const { a, b, r } of g.clearances || []) {
          if (reach <= r) continue;
          const d = S.HanParks.edgePoint(p, a, b).d;
          reach = Math.min(reach, r + Math.max(0, d - 1.2) * 0.58);
        }
        if (frame.edge?.maxTrail) {
          const t = frame.edge.enter ? frame.u : 1;
          reach += Math.min(0, frame.edge.maxTrail - reach) * t * t * (3 - 2 * t);
        }
        let lift = clamp(camera.lift - (incline < 0 ? 0.84 : 0.57) * incline, -0.08, 1.36);
        if (frame.edge?.ceiling) {
          // Enter a covered walk smoothly. Keep the lens itself below the
          // soffit even at the longer follow distance in a portrait view.
          const free = frame.edge.ceiling - target[1] - 0.25;
          const lower = Math.asin(clamp(free / reach, 0, 1));
          const t = frame.edge.approach ? frame.u : 1;
          lift += Math.min(0, lower - lift) * t * t * (3 - 2 * t);
        }
        fov = 0.84;
        const behind = (angle) => {
          const dir = direction(heading, angle);
          const free = sight
            ? sight(
                target,
                dir.map((v) => -v),
                reach + 0.26,
              ) - 0.26
            : reach;
          return { dir, free };
        };
        let best = behind(lift);
        // Try a slightly higher line of sight before switching to a close
        // shot. This keeps the lens above the stair and outside low rails.
        if (best.free < 2.16) {
          for (let j = 0; j < 3 && best.free < 2.16; j++) {
            lift += 0.227;
            if (lift > 1.22) break;
            const raised = behind(lift);
            if (raised.free > best.free + 0.12) best = raised;
          }
        }
        if (best.free >= 1.34) {
          distance = best.free;
          const radius = frame.room ? Math.max(1.22, 1.044 / frame.room) : 1.22;
          fov = Math.max(fov, 2 * Math.atan(radius / distance));
          look = best.dir;
          eye = V.scaleAndAdd(target, look, -distance);
        }
      }
      if (!eye) {
        fov = 1.12;
        look = direction(heading, clamp(camera.eyeTilt - 0.84 * incline, -1.36, 1.36));
        eye = [p[0], p[1] + 1.72, p[2]];
      }
      for (let i = 0; i < 3; i++) target[i] = eye[i] + look[i];
    }
    const near = mode === 'orbit' ? clamp(distance * 0.0045, 0.056, 6) : 0.052;
    const proj = Mat.perspective(fov, aspect, near, 36000);
    proj[8] = -2 * offset[0];
    proj[9] = 2 * offset[1];
    const vp = Mat.multiply(proj, Mat.lookAt(eye, target, [0, 1, 0]));
    const inv = Mat.invert(vp);
    const project = (p) => {
      const depth = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
      if (depth <= near) return null;
      const a = V.transformMat4(p, vp);
      return [w * (1 + a[0]) * 0.5, h * (1 - a[1]) * 0.5, depth];
    };
    const ground = (x, y, height = g.ground) => {
      const { origin: o, direction: d } = Ray.unproject(x, y, { width: w, height: h }, inv);
      const t = (height - o[1]) / d[1];
      return t > 0 && t < 4000 ? [o[0] + t * d[0], o[2] + t * d[2]] : null;
    };
    return {
      w,
      h,
      eye,
      firstPerson: !distance,
      look,
      near,
      vp,
      inv,
      yaw: heading,
      distance,
      ground,
      project,
      center: target,
      scale: h / (2 * Math.tan(fov * 0.5) * (distance || 12)),
    };
  }
  function mirror(view, level = 0) {
    const r = Mat.identity();
    r[5] = -1;
    r[13] = 2 * level;
    const vp = Mat.multiply(view.vp, r),
      eye = [view.eye[0], 2 * level - view.eye[1], view.eye[2]];
    return { ...view, vp, inv: Mat.invert(vp), eye };
  }
  function closest(g, view, x, y, limit = Infinity) {
    let best = null;
    for (const e of g.edges) {
      const a = view.project(e.a.p),
        b = view.project(e.b.p);
      if (!a || !b) continue;
      const q = edgePoint([x, y], a.slice(0, 2), b.slice(0, 2));
      if (q.d > limit) continue;
      // A screen-linear fraction must be converted back to distance
      // along the world-space leg with perspective-correct interpolation.
      const t = (a[2] * q.u) / (b[2] * (1 - q.u) + a[2] * q.u),
        depth = (1 - t) * a[2] + t * b[2];
      const p = mix(e.a.p, e.b.p, t);
      if (
        !best ||
        q.d < best.d - 0.3 ||
        (Math.abs(q.d - best.d) <= 0.3 && (view.map ? p[1] > best.p[1] : depth < best.depth))
      )
        best = { edge: e, u: t, p, d: q.d, depth };
    }
    return best;
  }
  function shadow(eye, sun, extent) {
    const radius = Math.max(1900, extent * 1.52);
    const view = Mat.lookAt(
      V.scaleAndAdd(eye, sun, radius),
      eye,
      Math.abs(sun[1]) > 0.996 ? [0, 0, 1] : [0, 1, 0],
    );
    const proj = Mat.identity();
    proj[0] = proj[5] = 1 / extent;
    proj[10] = -1 / radius;
    proj[14] = -1;
    return Mat.multiply(proj, view);
  }
  S.HanCamera = Object.freeze({
    initial,
    viewpoint,
    obstacles,
    optic,
    mirror,
    closest,
    shadow,
    direction,
    pi,
  });
})(globalThis.HWMStudio);
