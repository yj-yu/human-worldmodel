/* Two-level sun shadow atlas, planar river reflection and retained
 * static meshes. The day solver never depends on frame rate or GL. */
(function (S) {
  'use strict';
  const { Mat4 } = S.Math;
  const Cam = S.HanCamera,
    G = S.HanGeo,
    A = S.HanShaders;
  function noise() {
    const n = 256,
      rand = G.random(313),
      a = new Uint8Array(n * n * 4);
    for (const [band, res] of [
      [0, 32],
      [1, 16],
      [2, 8],
    ]) {
      const map = Float32Array.from({ length: res * res }, () => rand());
      const get = (i, j) => map[(i % res) + (j % res) * res];
      for (let z = 0; z < n; z++)
        for (let x = 0; x < n; x++) {
          const r = (x * res) / n,
            s = (z * res) / n,
            i = r | 0,
            j = s | 0;
          let u = r - i,
            v = s - j;
          u = u * u * (3 - 2 * u);
          v = v * v * (3 - 2 * v);
          const val =
            (1 - v) * ((1 - u) * get(i, j) + u * get(i + 1, j)) +
            v * ((1 - u) * get(i, j + 1) + u * get(i + 1, j + 1));
          a[(z * n + x) * 4 + band] = Math.round(255 * val);
          a[(z * n + x) * 4 + 3] = Math.floor(rand() * 256);
        }
    }
    return a;
  }
  function light(time, date) {
    const sun = S.HomeSun.position(time, { date: date || S.HomeSun.standard.date, facing: 0 }).ray;
    const day = S.Math.smoothstep(-0.118, 0.22, sun[1]),
      warm = S.Math.smoothstep(-0.16, 0.012, sun[1]) * (1 - S.Math.smoothstep(0.05, 0.43, sun[1]));
    return { sun, day, warm, mist: 0.000192 + 0.000117 * warm - 0.000057 * (1 - day) };
  }
  // No time key for traffic here. It is drawn after the static pass.
  // Everything that can change the opaque scene, including the local
  // contact shadow at the walker, must participate in reuse.
  function ambientKey(software, view, sun, options) {
    const { moving, ambient, walking, setting = 'park', pose } = options;
    if (!software || !moving || !ambient || walking || setting === 'festival') return null;
    return [setting, view.distance, pose?.p, sun, view.eye, view.vp].join('/');
  }
  function create(canvas, g) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
      depth: true,
      stencil: false,
    });
    if (!gl) return null;
    const multi = gl.getExtension('WEBGL_multi_draw');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const software = /swiftshader|llvmpipe|software/i.test(
      ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
    );
    const release = [],
      partials = [],
      units = [];
    const use = (obj, method, bag = release) => {
      if (!obj) throw new Error('Insufficient graphics resources');
      bag.push(() => gl[method](obj));
      return obj;
    };
    function drop(bag) {
      while (bag.length) bag.pop()();
    }
    function dispose() {
      drop(partials);
      drop(release);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindVertexArray(null);
      gl.useProgram(null);
    }
    function program(vs, fs) {
      const p = use(gl.createProgram(), 'deleteProgram');
      for (const [type, src] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          const message = gl.getShaderInfoLog(shader);
          gl.deleteShader(shader);
          throw Error(message);
        }
        gl.attachShader(p, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(p, i);
        u[name] = gl.getUniformLocation(p, name);
      }
      gl.useProgram(p);
      for (const [i, k] of [
        'uNoise',
        'uLeaves',
        'uSigns',
        'uReflection',
        'uShadow',
        'uLocal',
        'uCast',
        'uLamps',
        'uBlocks',
        'uCover',
        'uStones',
        'uIvy',
        'uStreet',
        'uDepth',
        'uPool',
        'uThatch',
      ].entries()) {
        if (u[k]) gl.uniform1i(u[k], i);
      }
      if (u.uCraft) gl.uniform1i(u.uCraft, 15);
      return { p, u };
    }
    function bind(i, texture) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    }
    function texture(i, repeat = false) {
      const tex = use(gl.createTexture(), 'deleteTexture');
      units[i] = tex;
      bind(i, tex);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, p, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
      return tex;
    }
    function pixels(unit, src, size = 256, height = size) {
      texture(unit, unit === 0 || unit === 10 || unit === 11 || unit === 15);
      if (src instanceof Uint8Array)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          1,
          1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          new Uint8Array([255, 255, 255, 255]),
        );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    function target(i, width, height = width, shadow = true) {
      const tex = texture(i);
      const fb = use(gl.createFramebuffer(), 'deleteFramebuffer');
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      if (shadow) {
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, width, height);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
      } else {
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const z = use(gl.createRenderbuffer(), 'deleteRenderbuffer');
        gl.bindRenderbuffer(gl.RENDERBUFFER, z);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('River framebuffer');
      return { fb, width, height, tex };
    }
    function upload(mesh, kind = 0, dynamic = false, bag = release, walkable = false) {
      const vao = use(gl.createVertexArray(), 'deleteVertexArray', bag);
      gl.bindVertexArray(vao);
      const vbo = use(gl.createBuffer(), 'deleteBuffer', bag);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const ebo = use(gl.createBuffer(), 'deleteBuffer', bag);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      const bytes = kind === 1 ? 52 : 48;
      for (const [i, size] of [3, 3, 3, 1, 2].entries()) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, bytes, [0, 12, 24, 36, kind === 1 ? 44 : 40][i]);
      }
      const instanced = kind >= 2;
      const driven = kind === 5 || kind === 6;
      const stride = driven ? 11 : 7;
      if (kind === 6) {
        const step = use(gl.createBuffer(), 'deleteBuffer', bag);
        gl.bindBuffer(gl.ARRAY_BUFFER, step);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.next, gl.STATIC_DRAW);
        for (const i of [8, 9]) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i === 8 ? 0 : 12);
        }
      }
      const instances = instanced && use(gl.createBuffer(), 'deleteBuffer', bag);
      if (instanced) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        for (const i of driven ? [5, 6, 7] : [5, 6]) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribDivisor(i, 1);
          gl.vertexAttribPointer(
            i,
            i === 6 ? 3 : 4,
            gl.FLOAT,
            false,
            stride * 4,
            i === 5 ? 0 : i === 6 ? 16 : 28,
          );
        }
      }
      let size = 0,
        total = 0,
        coarse = 0,
        near = null,
        far = null,
        local = null;
      function update(mesh) {
        size = mesh?.indices.length || 0;
        if (!size) return;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        const mode = dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW;
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, mode);
        if (kind === 0 && !dynamic && size > 130000) {
          near = G.sectors(mesh.vertices, mesh.indices, 0, walkable ? 16 : 48);
          const reduced = G.distant(mesh);
          coarse = reduced.length;
          if (coarse === size) {
            coarse = 0;
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, mode);
            return;
          }
          far = G.sectors(mesh.vertices, reduced, size);
          const extra = walkable && software ? G.distant(mesh, true) : null;
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, (size + coarse + (extra?.length || 0)) * 4, mode);
          if (extra) {
            local = G.sectors(mesh.vertices, extra, size + coarse, 12);
            gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, (size + coarse) * 4, extra);
          }
          gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, mesh.indices);
          gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, size * 4, reduced);
        } else gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, mode);
      }
      function place(matrix) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        gl.bufferData(gl.ARRAY_BUFFER, matrix, gl.DYNAMIC_DRAW);
        total = matrix.length / stride;
      }
      function draw(u, model = null, lod = false, vp = null, focus = null) {
        if (!size || (instanced && !total)) return;
        gl.uniform1i(u.uKind, kind);
        if (model) gl.uniformMatrix4fv(u.uModel, false, model);
        gl.bindVertexArray(vao);
        const simple = !!(lod && coarse);
        if (instanced) {
          gl.drawElementsInstanced(gl.TRIANGLES, size, gl.UNSIGNED_INT, 0, total);
          calls++;
          triangles += (size / 3) * total;
          return;
        }
        const ranges = simple ? far : near;
        const all = simple ? coarse : size;
        drawRanges(ranges, all, simple ? size : 0, vp, simple ? null : focus);
        if (simple && focus && local) drawRanges(local, size - coarse, size + coarse, vp, focus);
      }
      function drawRanges(ranges, all, start, vp, focus) {
        const plan = vp && ranges?.visible(vp, multi ? 42 : 180, multi ? 256 : 27, focus);
        if (plan && plan.entries < all * 0.94) {
          if (!plan.size) return;
          if (multi && plan.size > 1) {
            multi.multiDrawElementsWEBGL(
              gl.TRIANGLES,
              plan.counts,
              0,
              gl.UNSIGNED_INT,
              plan.offsets,
              0,
              plan.size,
            );
            calls++;
          } else {
            for (let i = 0; i < plan.size; i++)
              gl.drawElements(gl.TRIANGLES, plan.counts[i], gl.UNSIGNED_INT, plan.offsets[i]);
            calls += plan.size;
          }
          triangles += plan.entries / 3;
        } else {
          gl.drawElements(gl.TRIANGLES, all, gl.UNSIGNED_INT, start * 4);
          calls++;
          triangles += all / 3;
        }
      }
      update(mesh);
      return { update, place, draw };
    }
    let calls = 0,
      triangles = 0,
      frames = 0,
      previous = '',
      nearby = '',
      landMatrix,
      detailMatrix,
      front = false;
    let quick = false,
      actorMatrix = null,
      cityMatrix = null;
    try {
      const atrium = g.urban
        ? [g.urban.x, g.urban.z, Math.cos(g.urban.yaw), Math.sin(g.urban.yaw)]
        : [0, 0, 0, 0];
      const backdrop = program(A.skyVertex, A.sky),
        land = program(A.vertex, A.surface),
        depth = program(A.vertex, A.shadow);
      const movingLand = software ? program(A.vertex, A.motion) : land;
      const normal = upload(S.HanCity.relief(g)),
        urban = upload(S.HanCity.context(g));
      const metropolis = S.HanMetro.scene(g, upload);
      const { pixels: mask, width: mw, height: mh, crop } = S.HanMetro.cover(g);
      pixels(9, mask, mw, mh);
      const main = G.writer(),
        extras = G.writer(),
        traffic = [];
      S.HanCity.terrain(main, g);
      S.HanCity.paths(main, g);
      S.HanBridges.draw(main, g, traffic);
      S.HanDistrict.structures(main, g, traffic);
      const greens = S.HanGreen?.create(g);
      S.HanPavilions?.draw(main, extras, g, greens);
      S.HanGarden?.draw(main, extras, g, greens);
      const glass = g.nodeul
        ? S.HanNaru?.draw(main, extras, g, greens)
        : S.HanYanghwa?.draw(main, extras, g, greens);
      const panes = glass?.indices.length ? upload(glass) : null;
      const features = new Set();
      if (greens) {
        greens.grow(main, extras);
        features.add('trees');
      }
      const baseMesh = main.finish(),
        trimMesh = extras.finish();
      const sight = Cam.obstacles(g, baseMesh, trimMesh);
      const meadow = S.HanMeadow.create(g, baseMesh, upload);
      const base = upload(baseMesh, 0, false, release, true),
        detail = upload(trimMesh);
      const distant = greens ? S.HanMetro.trees(greens.distant, upload) : null;
      const motion = S.HanMotion?.create(g, upload, traffic);
      const world = [base];
      // Upload each activity only on first selection. Keep its light
      // and visitors alongside the static mesh so toggling is atomic.
      const activities = new Map();
      let activity = null,
        glow = panes ? program(A.vertex, A.effects) : null;
      function layout(setting) {
        if (activity && activity.setting === setting) return;
        let cached = activities.get(setting);
        if (!cached) {
          const { mesh, light, people, anchor } = S.HanStage.create(g, setting);
          if (light.indices.length && !glow) glow = program(A.vertex, A.effects);
          cached = {
            setting,
            anchor,
            people,
            cover: S.HanMeadow.clearings(g, mesh),
            solid: mesh.indices.length ? upload(mesh) : null,
            glow: light.indices.length ? upload(light) : null,
          };
          activities.set(setting, cached);
        }
        activity = cached;
        world.length = 1;
        if (activity.solid) world.push(activity.solid);
        mirrorStamp = '';
        nearby = '';
        previous = '';
      }
      pixels(0, noise());
      pixels(15, S.HanMeadow.thatch(), S.HanMeadow.size);
      pixels(1, greens?.atlas());
      pixels(2, S.HanSigns?.atlas(g));
      const garden = g.nodeul ? null : S.HanGarden?.finishes();
      pixels(10, garden?.stones);
      pixels(11, garden?.ivy);
      pixels(7, S.HanLights.ground(g, greens, traffic), S.HanLights.size);
      const reflection = target(3, software ? 552 : 1280, software ? 330 : 800, false),
        sun = target(4, 2048),
        close = target(5, 1536),
        cast = target(6, 1024),
        citySun = target(8, 1536);
      // Keep a moving reflection out of the cached land texture. The
      // background sampler and grass texture share unit 15 in disjoint
      // programs, within the WebGL 2 minimum on handheld devices.
      const turf = units[15];
      const craft = target(15, software ? 448 : 896, software ? 274 : 544, false);
      units[15] = turf;
      bind(15, turf);
      let afloat = null;
      const error = gl.getError();
      if (error !== gl.NO_ERROR) throw new Error('Park GPU allocation ' + error);
      const seed = Mat4.identity();
      let lastReflection = seed;
      function switchTo(buffer) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer?.fb || null);
        gl.viewport(0, 0, buffer?.width || canvas.width, buffer?.height || canvas.height);
      }
      function shadow(buffer, focus, size, day, include, clock = 0) {
        const eye = G.add(focus, day.sun, 1900);
        const vp = Cam.shadow(focus, day.sun, size);
        switchTo(buffer);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1.4, 2);
        const { p, u } = depth;
        gl.useProgram(p);
        gl.uniform1f(u.uClock, clock);
        gl.uniformMatrix4fv(u.uVp, false, vp);
        gl.uniform3fv(u.uEye, eye);
        if (buffer === cast) motion.draw(u, false, vp);
        else if (buffer === citySun) {
          urban.draw(u, null, true, vp);
          metropolis.draw(u, vp);
          distant?.draw(u, vp);
        } else {
          for (const mesh of world) mesh.draw(u, null, false, vp);
          if (include) detail.draw(u, null, false, vp);
        }
        gl.disable(gl.POLYGON_OFFSET_FILL);
        return vp;
      }
      // A stationary camera on a CPU rasterizer spends most of its time
      // redrawing identical city blocks and foliage. Keep a single colour
      // and depth pair, only during ambient playback (at most 318k pixels).
      // Stage lighting is time-dependent. Never reuse it across frames.
      let street = null,
        restored = false,
        disabled = false;
      function fixedFrame(width, height, stamp) {
        if (disabled) return null;
        if (!street) {
          const pass = program(A.skyVertex, A.restore);
          const fb = use(gl.createFramebuffer(), 'deleteFramebuffer');
          const layer = (unit, point) => {
            const tex = texture(unit);
            for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
              gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, point, gl.TEXTURE_2D, tex, 0);
            return tex;
          };
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
          const color = layer(12, gl.COLOR_ATTACHMENT0),
            depth = layer(13, gl.DEPTH_ATTACHMENT);
          street = { fb, pass, color, depth, width: 0, height: 0, stamp: '' };
        }
        if (width !== street.width || height !== street.height) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, street.fb);
          bind(12, street.color);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          bind(13, street.depth);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.DEPTH_COMPONENT24,
            width,
            height,
            0,
            gl.DEPTH_COMPONENT,
            gl.UNSIGNED_INT,
            null,
          );
          disabled = gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE;
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          if (disabled) return null;
          street.width = width;
          street.height = height;
          street.stamp = '';
        }
        restored = stamp === street.stamp;
        street.stamp = stamp;
        return street;
      }
      // Inland tanks live several metres above the river. Pool resources
      // are lazy and a single target serves both levels, since the two
      // local neighbourhoods do not overlap. Static reflected geometry
      // uses the same crop, shadows and sun as the primary view.
      let poolPass = null,
        wet = null;
      function preparePool(view, day, clock, stamp, lightKey, reproject) {
        wet = g.nodeul || !S.HanWetland ? null : S.HanWetland.nearby(view);
        if (!wet) return;
        const { pool } = wet;
        if (!poolPass) {
          poolPass = {
            program: program(A.vertex, A.basin),
            buffer: target(14, software ? 540 : 1120, software ? 352 : 774, false),
            planes: new Map(),
            stamp: null,
          };
        }
        const r = poolPass;
        if (!r.planes.has(pool)) r.planes.set(pool, upload(S.HanWetland.sheet(pool)));
        const changed = r.pool !== pool;
        // In a software drag reuse the previous capture briefly. Redraw
        // when changing tank, leaving the last view, or coming to rest.
        if (!changed && r.stamp === stamp) return;
        if (
          !changed &&
          reproject &&
          r.eye &&
          S.HanParks.gap(r.eye, view.eye) < 4.5 &&
          S.HanParks.gap(r.look, view.look) < 0.26 &&
          r.light === lightKey
        )
          return;
        r.pool = pool;
        r.stamp = stamp;
        r.eye = view.eye;
        r.look = view.look;
        r.last = view.vp;
        r.light = lightKey;
        switchTo(r.buffer);
        scene(Cam.mirror(view, pool.y), day, clock, null, true, null, pool);
      }
      function glints(view, day, clock) {
        const { p, u } = poolPass.program;
        gl.useProgram(p);
        gl.uniformMatrix4fv(u.uVp, false, view.vp);
        gl.uniformMatrix4fv(u.uLast, false, poolPass.last);
        gl.uniformMatrix4fv(u.uClose, false, detailMatrix || seed);
        // While dragging on software, the close shadow texture may
        // belong to a different light or a different patch of ground.
        gl.uniformMatrix4fv(u.uLight, false, landMatrix || seed);
        gl.uniform1i(
          u.uNear,
          day.sun[1] <= 0.015 ? 0 : front && detailMatrix && !(software && quick) ? 1 : 2,
        );
        gl.uniform3fv(u.uEye, view.eye);
        gl.uniform3fv(u.uSun, day.sun);
        gl.uniform1f(u.uDay, day.day);
        gl.uniform1f(u.uMist, day.mist);
        gl.uniform1f(u.uWarm, day.warm);
        gl.uniform1f(u.uClock, clock);
        gl.uniform1f(u.uGain, wet.gain);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        poolPass.planes.get(wet.pool).draw(u);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      function scene(view, day, clock, pose, mirror, fixed = null, pool = null, boat = null) {
        const uEye = view.eye,
          draft = quick && software;
        function env(program) {
          const { p, u } = program;
          gl.useProgram(p);
          gl.uniform3fv(u.uEye, uEye);
          gl.uniform3fv(u.uSun, day.sun);
          gl.uniform1f(u.uDay, day.day);
          gl.uniform1f(u.uWarm, day.warm);
          gl.uniform1i(u.uMirror, mirror ? 1 : 0);
          return u;
        }
        gl.depthMask(true);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        if (boat) {
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        } else {
          gl.disable(gl.DEPTH_TEST);
          const b = env(backdrop);
          const hull = !mirror && afloat;
          gl.uniform1f(b.uCruise, hull ? hull.time : -1);
          if (hull) {
            bind(15, craft.tex);
            gl.uniform2fv(b['uTrail[0]'], hull.path);
          }
          gl.uniform1f(b.uClock, clock);
          gl.uniform1i(b.uWaves, draft ? 2 : 1);
          gl.uniformMatrix4fv(b.uLast, false, lastReflection);
          gl.uniform1f(b.uLevel, 0);
          gl.uniformMatrix4fv(b.uLight, false, landMatrix || seed);
          gl.uniform1i(b.uMode, day.sun[1] > 0.015 ? 1 : 0);
          gl.uniformMatrix4fv(b.uInv, false, view.inv);
          gl.bindVertexArray(null);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (hull) bind(15, turf);
        }
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        const u = env(draft && !pool ? movingLand : land);
        gl.uniform1f(u.uClipY, pool ? pool.y + 0.001 : -0.025);
        gl.uniform1f(u.uClock, clock);
        gl.uniform4fv(u.uShow, activity.anchor);
        gl.uniform4fv(u.uAtrium, atrium);
        gl.uniform1f(u.uMist, day.mist);
        gl.uniform4fv(u.uCrop, crop);
        gl.uniform1i(u.uMode, day.sun[1] > 0.015 ? 1 : 0);
        gl.uniform1i(u.uNear, !pool && front && detailMatrix && !(software && quick) ? 1 : 0);
        gl.uniform3fv(u.uFoot, pose?.p || [9000, 0, 0]);
        gl.uniformMatrix4fv(u.uVp, false, view.vp);
        gl.uniformMatrix4fv(u.uModel, false, seed);
        gl.uniformMatrix4fv(u.uLight, false, landMatrix || seed);
        gl.uniformMatrix4fv(u.uClose, false, detailMatrix || seed);
        gl.uniform1i(u.uMobile, !pool && actorMatrix ? 1 : 0);
        gl.uniformMatrix4fv(u.uActors, false, actorMatrix || seed);
        gl.uniformMatrix4fv(u.uDistrict, false, cityMatrix || seed);
        if (boat) {
          boat.mesh.draw(u, view.vp);
          return;
        }
        if (pool) {
          // Limit reflections to the fixed landscape around this tank.
          // Moving people would leave silhouettes when the texture is reused.
          const area = [...pool.center, 71];
          base.draw(u, null, false, view.vp, area);
          detail.draw(u, null, false, view.vp, area);
          return;
        }
        // Keep full detail around the lens during a walk. The same
        // original index order is used for the full scene at rest.
        const focus = draft && !mirror && front ? [...view.eye, 45] : null;
        if (!fixed || !restored) {
          if (fixed) {
            switchTo(fixed);
            gl.clear(gl.DEPTH_BUFFER_BIT);
          }
          for (const mesh of world) mesh.draw(u, null, mirror || draft, view.vp, focus);
          if (!mirror && front) {
            detail.draw(u, null, false, view.vp, focus);
            meadow?.draw(u, view, activity.cover);
          }
          if (!fixed) motion?.draw(u, mirror, view.vp);
          if (!mirror || !software) distant?.draw(u, view.vp, draft ? 0.004 : mirror ? 0.0027 : 0.00055);
          urban.draw(u, null, mirror || draft, view.vp);
          metropolis.draw(u, view.vp, draft ? 0.0058 : mirror ? 0.0028 : 0);
          if (!draft && (!mirror || !software)) normal.draw(u, null, false, view.vp);
        }
        if (fixed) {
          switchTo(null);
          gl.useProgram(fixed.pass.p);
          gl.bindVertexArray(null);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.useProgram(movingLand.p);
          motion?.draw(u, false, view.vp);
        }
        if (!mirror && wet) glints(view, day, clock);
        const visible = activity.glow && S.HanParks.gap(uEye, activity.anchor) < 238;
        if (!mirror && (panes || visible)) {
          const { u, p } = glow;
          gl.useProgram(p);
          gl.uniform1f(u.uClock, clock);
          gl.uniform1f(u.uDay, day.day);
          gl.uniform3fv(u.uEye, uEye);
          gl.uniform4fv(u.uAtrium, atrium);
          gl.uniformMatrix4fv(u.uVp, false, view.vp);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          if (panes) panes.draw(u, null, false, view.vp);
          motion?.contacts(u, view.vp);
          if (visible) activity.glow.draw(u);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
      }
      let mirrorStamp = '';
      function draw(view, options) {
        const { time = 480, date, clock = 0, pose = null, eye = false, moving = false } = options;
        layout(options.setting || 'park');
        const day = light(time, date);
        calls = triangles = 0;
        quick = !!moving;
        const ratio = Math.min(
          moving ? (software ? (options.ambient ? 0.98 : 0.65) : 1.12) : 1.65,
          Math.sqrt(
            (moving
              ? software
                ? options.ambient
                  ? 318000
                  : 123000
                : 1500000
              : software
                ? 1800000
                : 3550000) /
              (view.w * view.h),
          ),
        );
        const w = Math.max(1, Math.floor(view.w * ratio)),
          h = Math.max(1, Math.floor(view.h * ratio));
        if (w !== canvas.width || h !== canvas.height) {
          canvas.width = w;
          canvas.height = h;
        }
        front = !view.distance || view.distance < 188;
        const lightKey = [date, Math.floor(time)].join('/');
        if (day.sun[1] > 0.015) {
          if (!landMatrix || previous !== lightKey) {
            previous = lightKey;
            landMatrix = shadow(sun, g.center, 650, day, false);
            cityMatrix = shadow(citySun, g.center, 2640, day, false);
          }
          if (front && !(software && quick)) {
            const focus = [Math.round(view.center[0] / 25) * 25, 8, Math.round(view.center[2] / 25) * 25];
            const key = lightKey + '/' + focus.join('/');
            if (key !== nearby) {
              detailMatrix = shadow(close, focus, 98, day, true);
              nearby = key;
            }
          }
        }
        motion?.update(view, {
          ...options,
          people: activity.people,
          pose: eye || view.firstPerson ? null : pose,
          software,
        });
        actorMatrix =
          motion && day.sun[1] > 0.015 && !(software && moving)
            ? shadow(
                cast,
                view.center,
                Math.min(668, Math.max(17, (view.distance || 24) * 0.8)),
                day,
                false,
                clock,
              )
            : null;
        const stamp = Array.from(view.vp, (v) => v.toFixed(5)).join('/') + lightKey;
        if (stamp !== mirrorStamp && !(quick && software && mirrorStamp)) {
          mirrorStamp = stamp;
          lastReflection = view.vp;
          bind(3, units[0]);
          switchTo(reflection);
          scene(Cam.mirror(view), day, clock, pose, true);
          bind(3, units[3]);
        }
        preparePool(view, day, clock, stamp, lightKey, software && quick && !options.ambient);
        afloat = null;
        const ship = motion?.boat();
        if (ship) {
          const span = G.sub(ship.p, view.eye);
          const projected = view.project(ship.p);
          const range = Math.hypot(...span);
          if (
            range < 118 ||
            (projected &&
              projected[0] >= -view.w * 0.43 &&
              projected[0] < view.w * 1.43 &&
              projected[1] >= -view.h * 0.44 &&
              projected[1] < view.h * 1.44)
          ) {
            afloat = ship;
            switchTo(craft);
            scene(Cam.mirror(view), day, clock, null, true, null, null, ship);
          }
        }
        switchTo(null);
        restored = false;
        const key = ambientKey(software, view, day.sun, options);
        const fixed = key ? fixedFrame(w, h, key) : null;
        scene(view, day, clock, pose, false, fixed);
        frames++;
        gl.bindVertexArray(null);
      }
      function info() {
        return {
          frames,
          calls,
          triangles,
          quick,
          cached: restored,
          pool: wet?.pool.id || null,
          software,
          buildings: metropolis.count,
          people: activity?.people.length || 0,
          setting: activity?.setting || 'park',
          features: Array.from(features),
          width: canvas.width,
          height: canvas.height,
        };
      }
      return { draw, dispose, info, gl, sight, cue: motion?.cue };
    } catch (e) {
      dispose();
      throw e;
    }
  }
  S.HanRender = Object.freeze({ create, light, noise, ambientKey });
})(globalThis.HWMStudio);
