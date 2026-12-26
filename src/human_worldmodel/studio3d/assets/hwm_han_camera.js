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
  function optic(g, camera, frame, w, h, map = false, offset = [0, 0]) {
    const { mode, yaw, pitch, center } = camera;
    const aspect = w / h;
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
      distance = camera.distance * Math.max(0.78, Math.min(2.28, 1.39 / aspect));
      if (aspect < 1) fov = 0.98;
      heading = yaw;
      look = direction(yaw, pitch);
      eye = V.scaleAndAdd(target, look, -distance);
    } else {
      heading = frame.yaw + camera.turn;
      const p = frame.p;
      if (mode === 'eye') {
        fov = 1.12;
        look = direction(heading, camera.eyeTilt);
        eye = [p[0], p[1] + 1.72, p[2]];
      } else {
        fov = 0.84;
        look = direction(heading, camera.lift);
        distance = camera.follow * Math.max(1, 0.82 / aspect);
        eye = V.scaleAndAdd([p[0], p[1] + 1.06, p[2]], look, -distance);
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
  function mirror(view) {
    const r = Mat.identity();
    r[5] = -1;
    const vp = Mat.multiply(view.vp, r),
      eye = [view.eye[0], -view.eye[1], view.eye[2]];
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
  S.HanCamera = Object.freeze({ initial, optic, mirror, closest, shadow, direction, pi });
})(globalThis.HWMStudio);
