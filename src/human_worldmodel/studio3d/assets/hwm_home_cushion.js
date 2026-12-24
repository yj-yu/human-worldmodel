/* Clothing contact for the middle sofa cushions. The lower envelope
 * spreads the indentation from each sample into nearby foam. This is
 * a visual support constraint, with no estimate of force or pressure. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const stride = 13;
  function surface({ nx, ny, cushion }, start, original, vertices) {
    const { axis, center, roll, sign, dims } = cushion;
    const back = axis === 0,
      a = (axis + 1) % 3,
      b = (axis + 2) % 3;
    const c = Math.cos(roll),
      s = Math.sin(roll);
    const width = nx + 1,
      size = width * (ny + 1);
    const u = new Float32Array(size),
      v = u.slice(),
      height = u.slice(),
      limit = u.slice(),
      depth = u.slice(),
      mean = u.slice(),
      last = u.slice();
    const axes = [
      [c, s, 0],
      [-s, c, 0],
      [0, 0, 1],
    ];
    const normal = axes[axis].map((q) => sign * q);
    let high = 0;
    for (let i = 0; i < size; i++) {
      const k = start + i * stride,
        x = original[k] - center[0],
        y = original[k + 1] - center[1],
        z = original[k + 2] - center[2];
      const local = [c * x + s * y, c * y - s * x, z];
      u[i] = local[a];
      v[i] = local[b];
      height[i] = sign * local[axis];
      high = Math.max(high, height[i]);
    }
    // The upholstery has a regular grid before the rounded edge. Include
    // two extra samples in the search near the radius of the welt.
    const slope = back ? 5.5 : 7.3;
    const margin = 0.0018;
    const sx = nx / dims[a],
      sy = ny / dims[b];
    function press(x, y, h) {
      h -= margin;
      const room = high - h;
      if (room <= 0 || h < 0.005 || Math.abs(x) > dims[a] * 0.5 + 0.04 || Math.abs(y) > dims[b] * 0.5 + 0.04)
        return;
      const radius = Math.sqrt(room / slope);
      const left = Math.max(1, Math.floor((x - radius) * sx + nx / 2) - 2);
      const right = Math.min(nx - 1, Math.ceil((x + radius) * sx + nx / 2) + 2);
      const low = Math.max(1, Math.floor((y - radius) * sy + ny / 2) - 2);
      const top = Math.min(ny - 1, Math.ceil((y + radius) * sy + ny / 2) + 2);
      for (let j = low; j <= top; j++) {
        const end = j * width + right;
        for (let i = j * width + left; i <= end; i++) {
          const du = x - u[i],
            dv = y - v[i];
          const bound = h + slope * (du * du + dv * dv);
          if (bound < limit[i]) limit[i] = bound;
        }
      }
    }
    function touch(body) {
      const T = S.HomeMesh.Mat;
      for (const { points: p, m } of body) {
        if (m !== T.denim && (!back || (m !== T.knit && m !== T.sleeve && m !== T.linen))) continue;
        for (let i = 0; i < p.length; i += 6) {
          const dx = p[i] - center[0],
            dy = p[i + 1] - center[1],
            z = p[i + 2] - center[2];
          const x = c * dx + s * dy,
            y = c * dy - s * dx;
          if (back) press(y, z, -x);
          else press(z, x, y);
        }
      }
    }
    function write(i, du, dv) {
      const k = start + stride * i,
        h = last[i];
      const dot = original[k + 3] * normal[0] + original[k + 4] * normal[1];
      let length = 0;
      for (let j = 0; j < 3; j++) {
        vertices[k + j] = original[k + j] - normal[j] * h;
        const n = original[k + j + 3] + dot * (du * axes[a][j] + dv * axes[b][j]);
        vertices[k + j + 3] = n;
        length += n * n;
      }
      const norm = 1 / Math.sqrt(length);
      for (let j = k + 3; j < k + 6; j++) vertices[j] *= norm;
    }
    let peak = 0;
    function pose(body) {
      if (!body && !peak) return false;
      limit.set(height);
      if (body) touch(body);
      // Smooth the shoulder of the indent without relaxing the contact
      // bound. The perimeter stays sewn to the adjacent static patches.
      for (let i = 0; i < size; i++) depth[i] = height[i] - limit[i];
      for (let i = 1; i < size - 1; i++) mean[i] = (2 * depth[i] + depth[i - 1] + depth[i + 1]) * 0.25;
      let moved = false;
      peak = 0;
      for (let j = 1; j < ny; j++)
        for (let x = 1; x < nx; x++) {
          const i = j * width + x;
          const filtered = (2 * mean[i] + mean[i - width] + mean[i + width]) * 0.25;
          const radius = Math.min(x, j, nx - x, ny - j);
          const h = Math.fround(Math.max(depth[i], filtered * 1.04) * (radius === 1 ? 0.34 : 1));
          moved ||= last[i] !== h;
          last[i] = h;
          peak = Math.max(peak, h);
        }
      if (!moved) return false;
      if (!peak) vertices.set(original.subarray(start, start + size * stride), start);
      else
        for (let j = 1; j < ny; j++)
          for (let x = 1; x < nx; x++) {
            const i = j * width + x;
            write(
              i,
              (last[i + 1] - last[i - 1]) / (u[i + 1] - u[i - 1]),
              (last[i + width] - last[i - width]) / (v[i + width] - v[i - width]),
            );
          }
      return true;
    }
    return { pose, peak: () => peak };
  }
  function create(patches, lightSize) {
    const geometry = S.HomeMesh.arrays(patches, lightSize);
    const { vertices } = geometry,
      rest = vertices.slice();
    let offset = 0;
    const parts = patches.map((p) => {
      const view = surface(p, offset, rest, vertices);
      offset += stride * (p.nx + 1) * (p.ny + 1);
      return view;
    });
    let active = false,
      revision = 0;
    function pose(body) {
      let dirty = false;
      active = false;
      for (const p of parts) {
        if (p.pose(body)) dirty = true;
        if (p.peak()) active = true;
      }
      if (dirty) revision++;
      return dirty;
    }
    return { geometry, pose, peaks: () => parts.map((p) => p.peak()), key: () => (active ? revision : 0) };
  }
  S.HomeCushion = Object.freeze({ create });
})(globalThis);
