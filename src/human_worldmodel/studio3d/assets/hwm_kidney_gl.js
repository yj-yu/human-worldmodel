/* WebGL 2. Keep camera, shading, picking and time independent. Draw the
   final pass again for tracer playback without rebuilding the vascular tree. */
(function (S) {
  'use strict';
  const B = S.KidneyShaders;
  function create(canvas, t, spine, surface, force = false) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      depth: false,
    });
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const close = () => {
      if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
    if (!force && ext && /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))) {
      close();
      return null;
    }
    const release = [];
    function own(resource, method) {
      if (!resource) throw Error('Kidney GPU resource');
      release.push(() => gl[method](resource));
      return resource;
    }
    function dispose() {
      while (release.length) release.pop()();
      canvas.width = canvas.height = 1;
      close();
    }
    function program(vert, frag) {
      const handle = own(gl.createProgram(), 'deleteProgram');
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vert],
        [gl.FRAGMENT_SHADER, frag],
      ]) {
        const shader = gl.createShader(type);
        if (!shader) throw Error('Kidney shader unavailable');
        try {
          gl.shaderSource(shader, source);
          gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
          gl.attachShader(handle, shader);
        } finally {
          gl.deleteShader(shader);
        }
      }
      gl.linkProgram(handle);
      if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(handle));
      const locations = new Map();
      return {
        handle,
        at(k) {
          if (!locations.has(k)) locations.set(k, gl.getUniformLocation(handle, k));
          return locations.get(k);
        },
      };
    }
    function storage(data, target = gl.ARRAY_BUFFER) {
      const b = own(gl.createBuffer(), 'deleteBuffer');
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, gl.STATIC_DRAW);
    }
    function input(slot, n, step = 0, offset = 0, instances = false) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, n, gl.FLOAT, false, step * 4, offset * 4);
      if (instances) gl.vertexAttribDivisor(slot, 1);
    }
    function vao() {
      const obj = own(gl.createVertexArray(), 'deleteVertexArray');
      gl.bindVertexArray(obj);
      return obj;
    }
    function makeMap(linear = false) {
      const tex = own(gl.createTexture(), 'deleteTexture');
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }
    const target = gl.TEXTURE_2D;
    function fill(tex, w, h, kind = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, data = null) {
      gl.bindTexture(target, tex);
      gl.texImage2D(target, 0, kind, w, h, 0, format, type, data);
    }
    function buffer(layers, depth = true, divisor = 1) {
      const fb = own(gl.createFramebuffer(), 'deleteFramebuffer');
      const color = Array.from({ length: layers }, () => makeMap(!depth));
      const z = depth ? makeMap() : null;
      let width = 0,
        height = 0;
      return {
        fb,
        color,
        z,
        bind(w, h) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
          const x = Math.ceil(w / divisor),
            y = Math.ceil(h / divisor);
          if (width !== x || height !== y) {
            width = x;
            height = y;
            color.forEach((tex, i) => {
              fill(tex, x, y);
              gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, target, tex, 0);
            });
            if (z) {
              fill(z, x, y, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT);
              gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, target, z, 0);
            }
            gl.drawBuffers(color.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
              throw Error('Kidney framebuffer');
          }
          gl.viewport(0, 0, x, y);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        },
      };
    }
    function initialize() {
      const d = t.display;
      const tube = program(B.tube, B.section),
        dots = program(B.dots, B.drop);
      const coat = program(B.surface, B.envelope),
        color = program(B.screen, B.shade);
      const tree = buffer(2),
        samples = buffer(1),
        skin = buffer(1),
        glow = buffer(1, false, 4);
      const palette = makeMap(),
        time = makeMap();
      const rows = Math.ceil(d.size / 512);
      const colors = new Float32Array(d.size * 3),
        raw = new Uint8Array(512 * rows * 4);
      fill(time, 1, 1, gl.RG32F, gl.RG, gl.FLOAT, new Float32Array(2));
      const { chains, offsets, xyz } = spine;
      const count = chains.length - d.paths;
      const list = new Float32Array(count * 10);
      let k = 0;
      for (let i = 0; i < d.paths; i++) {
        const start = offsets[i],
          end = offsets[i + 1] - 1,
          n = end - start;
        for (let j = start; j < end; j++) {
          for (let m = j; m <= j + 1; m++) {
            const p = chains[m] * 3;
            list[k++] = xyz[p];
            list[k++] = xyz[p + 1];
            list[k++] = xyz[p + 2];
          }
          list[k++] = d.r[i];
          list[k++] = i;
          list[k++] = (j - start) / n;
          list[k++] = (j - start + 1) / n;
        }
      }
      const vessels = vao();
      storage(list);
      input(0, 3, 10, 0, true);
      input(1, 3, 10, 3, true);
      input(2, 4, 10, 6, true);
      const tips = vao();
      storage(xyz.subarray(3 * d.paths, 3 * d.size));
      input(0, 3);
      const film = vao();
      storage(surface.vertices);
      input(0, 3);
      storage(surface.normals);
      input(1, 3);
      storage(surface.indices, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindVertexArray(null);
      const textures = {
        colors: palette,
        tubeKey: tree.color[0],
        tubeNormal: tree.color[1],
        tubeDepth: tree.z,
        dotKey: samples.color[0],
        dotDepth: samples.z,
        density: glow.color[0],
        coat: skin.color[0],
        coatDepth: skin.z,
        clockMap: time,
      };
      gl.useProgram(color.handle);
      for (const [slot, name] of Object.keys(textures).entries()) gl.uniform1i(color.at(name), slot);
      gl.disable(gl.DITHER);
      gl.clearColor(0, 0, 0, 0);
      let previous,
        cf,
        appearance,
        w = 0,
        h = 0;
      function update(tint, ui, f, flags, clock) {
        gl.activeTexture(gl.TEXTURE0);
        if (f !== previous || tint !== appearance) {
          S.KidneyColor.color(t, f, ui, flags, colors);
          for (let i = 0; i < d.size; i++) {
            const index = i * 4,
              j = i * 3;
            raw[index] = colors[j];
            raw[index + 1] = colors[j + 1];
            raw[index + 2] = colors[j + 2];
            raw[index + 3] = colors[j] < 0 ? 0 : 255;
          }
          fill(palette, 512, rows, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, raw);
          previous = f;
          appearance = tint;
        }
        if (clock && cf !== clock) {
          const a = clock.arrival,
            values = new Float32Array(rows * 512 * 2);
          for (let i = 0; i < d.size; i++) {
            const p = i < d.paths ? d.parent[i] : i;
            values[i * 2] = p < 0 ? 0 : Math.min(a[p], 1e7);
            values[i * 2 + 1] = Math.min(a[i], 1e7);
          }
          fill(time, 512, rows, gl.RG32F, gl.RG, gl.FLOAT, values);
          cf = clock;
        }
      }
      function finish(instant = -1) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.viewport(0, 0, w, h);
        gl.useProgram(color.handle);
        gl.uniform1f(color.at('instant'), instant);
        let i = 0;
        for (const tex of Object.values(textures)) {
          gl.activeTexture(gl.TEXTURE0 + i++);
          gl.bindTexture(target, tex);
        }
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      function draw(cam, ui, f, flags, quick, clock = null, instant = -1) {
        if (gl.isContextLost()) throw Error('Context lost');
        if (w !== cam.w || h !== cam.h) {
          canvas.width = w = cam.w;
          canvas.height = h = cam.h;
        }
        const unit = cam.unit,
          plane = ui.cut ? (50 - ui.cut) * 1.04 * unit : 256 * unit;
        const focus = ui.layer === 'ends' || ui.mode === 'supply';
        const shell = ui.layer === 'all' && !ui.isolate ? (ui.shell ?? 1) : 0;
        update([ui.mode, ui.layer, ui.isolate, ui.dim, ui.plasma, f.selected].join(','), ui, f, flags, clock);
        function use(shader) {
          const at = shader.at;
          gl.useProgram(shader.handle);
          gl.uniformMatrix3fv(at('camera'), false, cam.rotation);
          gl.uniform3f(at('offset'), cam.tx, cam.ty, cam.tz - cam.z0);
          gl.uniform2f(at('size'), w, h);
          gl.uniform1f(at('unit'), unit);
          gl.uniform1f(at('plane'), plane);
          gl.uniform1i(at('selected'), f.selected);
          gl.uniform1f(at('ratio'), f.scale);
          gl.uniform1i(at('emphasis'), focus ? 1 : 0);
          gl.uniform1i(at('quick'), quick ? 1 : 0);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(target, palette);
        }
        const a = cam.position(...spine.xyz.subarray(chains[0] * 3, chains[0] * 3 + 3));
        const b = cam.position(...spine.xyz.subarray(chains[1] * 3, chains[1] * 3 + 3));
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        tree.bind(w, h);
        use(tube);
        gl.uniform3f(tube.at('inlet'), a[0], a[1], a[2] - cam.z0);
        gl.uniform3f(tube.at('axis'), b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        gl.bindVertexArray(vessels);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        skin.bind(w, h);
        if (shell > 0) {
          use(coat);
          gl.bindVertexArray(film);
          gl.drawElements(gl.TRIANGLES, surface.indices.length, gl.UNSIGNED_INT, 0);
        }
        samples.bind(w, h);
        if (ui.layer !== 'arteries') {
          use(dots);
          gl.uniform1i(dots.at('start'), d.paths);
          gl.uniform1i(dots.at('diffuse'), 0);
          gl.bindVertexArray(tips);
          gl.drawArrays(gl.POINTS, 0, d.dots);
        }
        glow.bind(w, h);
        if (ui.layer !== 'arteries' && !quick) {
          gl.disable(gl.DEPTH_TEST);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          use(dots);
          gl.uniform1i(dots.at('diffuse'), 1);
          gl.drawArrays(gl.POINTS, 0, d.dots);
        }
        use(color);
        gl.uniform1i(color.at('artery'), ui.mode === 'artery' ? 1 : 0);
        gl.uniform1i(color.at('pressure'), ui.mode === 'pressure' ? 1 : 0);
        gl.uniform1f(color.at('shell'), shell);
        finish(clock ? instant : -1);
      }
      function hits(x, y, r, visit) {
        const left = Math.max(0, x - r),
          bottom = Math.max(0, h - 1 - y - r);
        const width = Math.min(w, x + r + 1) - left,
          height = Math.min(h, h - y + r) - bottom;
        if (width <= 0 || height <= 0) return;
        const keys = new Uint8Array(width * height * 4);
        for (const pass of [tree, samples]) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, pass.fb);
          gl.readBuffer(gl.COLOR_ATTACHMENT0);
          gl.readPixels(left, bottom, width, height, gl.RGBA, gl.UNSIGNED_BYTE, keys);
          for (let i = 0; i < keys.length; i += 4) {
            const id = keys[i] + 256 * keys[i + 1] + (pass === tree ? 0 : 65536 * keys[i + 2]) - 1;
            if (id >= 0) visit(id, left + ((i / 4) % width), h - 1 - bottom - Math.floor(i / 4 / width));
          }
        }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      }
      if (gl.getError() !== gl.NO_ERROR) throw Error('Could not create kidney buffers');
      return { draw, hits, dispose, play: finish };
    }
    try {
      return initialize();
    } catch (err) {
      dispose();
      throw err;
    }
  }
  S.KidneyGL = Object.freeze({ create });
})(globalThis.HWMStudio);
