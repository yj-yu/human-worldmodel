(function (S) {
  'use strict';
  const source = S.AirwayShaders;
  function program(gl, v, f) {
    const p = gl.createProgram();
    try {
      function compile(type, code) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        const log = gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? '' : gl.getShaderInfoLog(shader);
        if (!log) gl.attachShader(p, shader);
        gl.deleteShader(shader);
        if (log) throw Error(log);
      }
      compile(gl.VERTEX_SHADER, v);
      compile(gl.FRAGMENT_SHADER, f);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      const loc = {};
      return { p, get: (k) => (loc[k] ??= gl.getUniformLocation(p, k)) };
    } catch (error) {
      gl.deleteProgram(p);
      throw error;
    }
  }
  function create(canvas, allowSoftware = false) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      depth: true,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (
      !allowSoftware &&
      ext &&
      /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
    ) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
    const wall = program(gl, source.vertex, source.fragment),
      glow = program(gl, source.sprite, source.glow);
    const noise = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, noise);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 64, 64, 64, 0, gl.RED, gl.UNSIGNED_BYTE, S.AirwayMaterial.noise());
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, p, gl.REPEAT);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR);
    const cache = new Map();
    function bind(stride, width, instance) {
      const vao = gl.createVertexArray(),
        buffer = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (let i = 0; i < 2; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, i ? width : 4, gl.FLOAT, false, 4 * stride, i * 16);
        gl.vertexAttribDivisor(i, instance ? 1 : 0);
      }
      return { vao, buffer };
    }
    const trail = bind(5, 1, true);
    function use(surface) {
      if (cache.has(surface)) {
        gl.bindVertexArray(cache.get(surface).vao);
        return;
      }
      const handle = bind(8, 4, false);
      gl.bufferData(gl.ARRAY_BUFFER, surface.v, gl.STATIC_DRAW);
      handle.ix = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, handle.ix);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, surface.faces, gl.STATIC_DRAW);
      cache.set(surface, handle);
    }
    function draw(surface, cam, w, h, focal, mode, list) {
      if (gl.isContextLost()) return false;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.depthMask(true);
      gl.clearColor(0.06, 0.015, 0.035, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.disable(gl.BLEND);
      gl.useProgram(wall.p);
      use(surface);
      const { get } = wall;
      const { scale, vertical } = cam.transform;
      gl.uniform2f(get('size'), w, h);
      gl.uniform1f(get('focal'), focal);
      gl.uniformMatrix3fv(get('frame'), false, [...cam.right, ...cam.up, ...cam.front]);
      gl.uniform3fv(get('eye'), cam.eye);
      gl.uniform2f(get('stretch'), scale, vertical);
      gl.uniform1f(get('reach'), 5.5 + 2.31 * cam.at.r);
      gl.uniform1i(get('field3'), 0);
      gl.uniform1i(get('mode'), mode);
      gl.uniform1i(get('connector'), 0);
      const n = surface.faces.length;
      if (mode === 1) {
        gl.drawElements(gl.TRIANGLES, surface.join, gl.UNSIGNED_INT, 0);
        gl.uniform1i(get('connector'), 1);
        gl.drawElements(gl.TRIANGLES, n - surface.join, gl.UNSIGNED_INT, 4 * surface.join);
      } else gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0);
      if (list?.length) {
        gl.useProgram(glow.p);
        gl.bindVertexArray(trail.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, trail.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, list, gl.STREAM_DRAW);
        gl.uniform2f(glow.get('size'), w, h);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length / 5);
        gl.depthMask(true);
      }
      gl.bindVertexArray(null);
      return !gl.isContextLost();
    }
    function dispose() {
      for (const a of [trail, ...cache.values()]) {
        gl.deleteVertexArray(a.vao);
        gl.deleteBuffer(a.buffer);
        if (a.ix) gl.deleteBuffer(a.ix);
      }
      cache.clear();
      gl.deleteTexture(noise);
      gl.deleteProgram(wall.p);
      gl.deleteProgram(glow.p);
    }
    return { draw, dispose };
  }
  S.AirwayGL = Object.freeze({ create });
})(globalThis.HWMStudio);
