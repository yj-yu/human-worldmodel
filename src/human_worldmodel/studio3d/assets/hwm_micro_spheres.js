/* Exact orthographic ray / sphere intersections for microscopic granules.
 * Intersect each sphere at the pixel centre and depth-test its surface
 * against the indexed tissue and bonds. Use the same local section in both
 * renderers. None of the radii are specified in screen pixels. */
(function (S) {
  'use strict';
  const { Vec3: V, clamp } = S.Math;
  const { min, max, ceil, floor, sqrt, abs } = Math;
  const stride = 6;
  const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 particle;
layout(location=1) in vec2 attributePair;
uniform mat3 view;
uniform mat3 pose;
uniform vec3 translate;
uniform vec3 aim;
uniform vec3 scale;
uniform float size;
out vec2 local;
flat out vec4 ball;
flat out vec2 depthPair;
flat out int kind;
flat out vec2 uv;
void main(){
  local=vec2((gl_VertexID&1)==0?-1.:1.,(gl_VertexID&2)==0?-1.:1.);
  ball=particle;
  kind=int(attributePair.x+.5);
  uv=vec2(attributePair.y,0.);
  vec3 p=view*(translate-aim+pose*(particle.xyz*size));
  float radius=particle.w*size;
  depthPair=vec2(p.z,radius)*scale.z;
  gl_Position=vec4((p+vec3(local*radius,0.))*scale,1.);
}`;
  const inputs = `in vec2 local;
flat in vec4 ball;
flat in vec2 depthPair;
flat in vec2 uv;
uniform mat3 view;
uniform mat3 pose;`;
  const surface = `float q=1.-dot(local,local);
 if(q<0.)discard;
 vec3 dir=vec3(local,sqrt(q));
 mat3 inv=transpose(view*pose);
 vec3 point=ball.xyz+ball.w*(inv*dir);
 if(point.z>clipAt){
   dir.z=-dir.z;
   point=ball.xyz+ball.w*(inv*dir);
 }
 gl_FragDepth=.5+.5*(depthPair.x+depthPair.y*dir.z);`;
  function graphics(gl, fragment) {
    const material = S.Body.material(gl, vertex, fragment);
    const cache = new Map();
    function bind(data) {
      let item = cache.get(data);
      if (item) {
        gl.bindVertexArray(item.vao);
        return;
      }
      const vao = gl.createVertexArray(),
        buffer = gl.createBuffer();
      cache.set(data, { vao, buffer });
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (let i = 0; i < 2; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, i === 0 ? 4 : 2, gl.FLOAT, false, stride * 4, i * 16);
        gl.vertexAttribDivisor(i, 1);
      }
    }
    function render(cam, draws) {
      if (!draws.some((d) => d.mesh.spheres?.length)) return;
      const { right: r, up: u, front: f } = cam;
      const m = material;
      gl.useProgram(m.program);
      gl.uniformMatrix3fv(m.view, false, [r[0], u[0], f[0], r[1], u[1], f[1], r[2], u[2], f[2]]);
      gl.uniform3fv(m.aim, cam.aim);
      gl.uniform3f(m.scale, (2 * cam.scale) / cam.w, (2 * cam.scale) / cam.h, -1 / cam.z);
      for (const { mesh, pose } of draws) {
        const data = mesh.spheres;
        if (!data?.length) continue;
        bind(data);
        gl.uniformMatrix3fv(m.pose, false, [...pose.right, ...pose.up, ...pose.front]);
        gl.uniform3fv(m.translate, pose.center);
        gl.uniform1f(m.size, pose.scale);
        gl.uniform1f(m.clipAt, pose.clipAt ?? 1e9);
        gl.uniform1f(m.tint, pose.tint);
        gl.uniform1i(m.marked, pose.marked ? 1 : 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / stride);
      }
    }
    function dispose() {
      for (const { buffer, vao } of cache.values()) {
        gl.deleteBuffer(buffer);
        gl.deleteVertexArray(vao);
      }
      cache.clear();
      gl.deleteProgram(material.program);
    }
    return { render, dispose };
  }
  function rasterize(data, pose, cam, frame, color) {
    const { w, h, aim, scale } = cam,
      { depth, rgba, ids } = frame;
    const { right: r, up: u, front: f, center, scale: size } = pose;
    const move = V.sub(center, aim);
    const [a, b, c, x0, d, e, g, y0, i, j, k, z0] = [cam.right, cam.up, cam.front].flatMap((axis) => [
      V.dot(axis, r),
      V.dot(axis, u),
      V.dot(axis, f),
      V.dot(axis, move),
    ]);
    const clip = pose.clipAt ?? Infinity;
    for (let m = 0; m < data.length; m += stride) {
      const x = data[m],
        y = data[m + 1],
        z = data[m + 2],
        radius = data[m + 3],
        kind = data[m + 4];
      const cx = w * 0.5 + scale * (x0 + size * (a * x + b * y + c * z));
      const cy = h * 0.5 - scale * (y0 + size * (d * x + e * y + g * z));
      const world = radius * size,
        pixels = world * scale;
      if (cx + pixels < 0 || cy + pixels < 0 || cx - pixels >= w || cy - pixels >= h || z - radius > clip)
        continue;
      const cz = z0 + size * (i * x + j * y + k * z);
      const top = max(0, ceil(cy - pixels - 0.5));
      const bottom = min(h - 1, floor(cy + pixels - 0.5));
      const left = max(0, ceil(cx - pixels - 0.5));
      const right = min(w - 1, floor(cx + pixels - 0.5));
      if (bottom < top || right < left) continue;
      const rgb = color(kind, data[m + 5], 0, pose);
      const unit = 1 / pixels;
      for (let row = top; row <= bottom; row++) {
        const ny = (cy - row - 0.5) * unit;
        const disc = 1 - ny * ny;
        for (let col = left, t = row * w + col; col <= right; col++, t++) {
          const nx = (col + 0.5 - cx) * unit;
          const q = disc - nx * nx;
          if (q < 0) continue;
          let nz = sqrt(q);
          if (z + radius * (c * nx + g * ny + k * nz) > clip) {
            nz = -nz;
            if (z + radius * (c * nx + g * ny + k * nz) > clip) continue;
          }
          const height = cz + world * nz;
          if ((ids[t] && depth[t] >= height) || abs(height) > cam.z) continue;
          const sign = nz < 0 ? -1 : 1;
          const light = sign * (-0.453 * nx + 0.635 * ny + 0.626 * nz);
          nz = abs(nz);
          const rim = (1 - nz) ** 3;
          const hot =
            99 * clamp(2 * light * nz - 0.626, 0, 1) ** 25 + 76 * max(0, sign * (0.76 * nx + 0.42 * ny)) ** 8;
          const value = 0.4 + 0.744 * max(0, 0.33 + 0.67 * light);
          const n = t * 4;
          rgba[n] = rgb[0] * value + hot + rim * 103;
          rgba[n + 1] = rgb[1] * value + hot * 0.91 + rim * 69;
          rgba[n + 2] = rgb[2] * value + hot * 0.82 + rim * 77;
          rgba[n + 3] = 255;
          ids[t] = kind + 1;
          depth[t] = height;
        }
      }
    }
  }
  S.MicroSpheres = Object.freeze({ inputs, surface, graphics, rasterize, stride });
})(globalThis.HWMStudio);
