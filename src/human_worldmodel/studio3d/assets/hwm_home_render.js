/* WebGL 2 apartment. All programs, source geometry and illumination ship
 * inside the Studio. Nothing from the GPU is used as a simulation input. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh,
    { Mat4, Ray, Vec3 } = S.Math;
  // Limit the lens, not the walking path. Stop short of the wall even
  // when the observer leans towards a corner between two cabinets.
  function lean(p, yaw, reach, opening) {
    const point = (d) => [p[0] + Math.sin(yaw) * d, p[1] - Math.cos(yaw) * d];
    const clear = (d) =>
      S.HomeMap.passage(p) ? S.HomeMap.free(point(d), 0.045, opening) : S.HomeMap.clear(p, point(d), 0.045);
    if (clear(reach)) return point(reach);
    let lo = 0,
      hi = reach;
    for (let i = 0; i < 9; i++) {
      const d = (lo + hi) * 0.5;
      if (clear(d)) lo = d;
      else hi = d;
    }
    return point(lo);
  }
  function camera(w, h, scene, rig = null, dt = Infinity) {
    const { p, yaw, pitch, plan = false, bob = 0, height = 1.54, zoom = 1 } = scene;
    const aspect = w / h;
    let eye,
      target,
      fov,
      ownBody = false,
      feet = 0;
    const tracking =
      scene.windowShot ||
      (scene.cabinet
        ? S.HomePantry.lens(aspect)
        : !plan && scene.follow && rig
          ? rig.frame(aspect, scene, dt, h)
          : null);
    if (tracking) ({ eye, target, fov } = tracking);
    else rig?.reset();
    if (plan) {
      // A long lens keeps the miniature legible all the way to the far wall.
      // Steepen only the live outdoor walk. The far lane is separated
      // from the headboard by less than a metre. A shallow lens projects
      // the shoes and the route arrow onto the front of that furniture.
      const deck = S.HomeMap.showDeck(scene);
      const lane = deck && (scene.mapDeck || scene.target === 'walk');
      const length = lane ? 28 : 18;
      const angle = (73 * Math.PI) / 180;
      eye = lane
        ? [0.1, length * Math.sin(angle), length * Math.cos(angle)]
        : [0.1, length * 0.856, length * 0.517];
      target = [0.1, 0.21, 0.14];
      fov = 2 * Math.atan(Math.max(4.23, 5.98 / aspect) / length / zoom);
      if (deck) {
        eye[2] -= 0.744;
        target[2] -= 0.744;
        fov = 2 * Math.atan(Math.max(lane ? 5.9 : 5.37, (lane ? 5.89 : 6.45) / aspect) / length / zoom);
      }
      if (scene.mapFrame) {
        const area = scene.mapFrame;
        const fit = Math.max(((deck ? 5.24 : 4.01) * h) / area.height, (5.72 * h) / area.width);
        fov = 2 * Math.atan(fit / length);
      }
      if (scene.airLens && scene.mapFrame) {
        const { azimuth: a, tilt, zoom: scale } = scene.airLens;
        const theta = Math.max(0.36, Math.min(1.51, 1.02 + tilt));
        const ca = Math.cos(a),
          sa = Math.sin(a),
          ct = Math.cos(theta),
          st = Math.sin(theta);
        target = [0.1, 0.95, 0];
        eye = [0.1 + length * sa * ct, 0.95 + length * st, length * ca * ct];
        // Fit all eight corners at the new angle. The field must stay
        // inside the space between the tools, timeline and probe panel.
        let fit = 0;
        for (const x of [-4.9, 4.9])
          for (const z of [-3.75, 3.75])
            for (const y of [-0.95, 1.77]) {
              const away = x * sa + z * ca,
                depth = length - away * ct - y * st;
              fit = Math.max(
                fit,
                (Math.abs(x * ca - z * sa) * h) / (depth * scene.mapFrame.width),
                (Math.abs(y * ct - away * st) * h) / (depth * scene.mapFrame.height),
              );
            }
        fov = 2 * Math.atan((fit * 1.035) / scale);
      }
      if (zoom > 1) {
        const dx = p[0] * (1 - 1 / zoom),
          dz = p[1] * (1 - 1 / zoom);
        eye[0] += dx;
        eye[2] += dz;
        target[0] += dx;
        target[2] += dz;
      }
    } else if (!tracking) {
      eye = [p[0], height + bob, p[1]];
      fov = Math.max(0.87, Math.min(1.46, 1.115 * Math.pow(1.55 / aspect, 0.45))) / zoom;
      // Ease to an eye point ahead of the shoulders when facing the
      // pull. Keep both ends in reach on a phone. The lens is entirely
      // independent of the arm and pane, even at the handover.
      let tilt = pitch,
        pull = 0;
      if (!scene.fixedLens && scene.opening != null) {
        const { sash, stations } = S.HomeMap;
        const smooth = (k) => {
          const u = Math.min(1, Math.max(0, k));
          return u * u * (3 - 2 * u);
        };
        const [x, z] = stations.window[0];
        const d = Math.hypot(p[0] - x, p[1] - z);
        const weight =
          smooth((0.62 - d) / 0.56) *
          smooth((Math.cos(yaw) - 0.7) / 0.23) *
          smooth((Math.cos(pitch) - 0.68) / 0.22);
        if (weight > 0) {
          pull = weight;
          eye[2] -= 0.226 * weight;
          eye[1] += 0.082 * weight;
          tilt -= 0.153 * weight;
          const depth =
            (z - 0.226 - sash.track - sash.pull) * Math.cos(0.442) + (1.622 - sash.y) * Math.sin(0.442);
          const span = Math.max(0.47, (0.635 * sash.travel) / aspect);
          const wide = Math.min(2.51, 2 * Math.atan(span / depth));
          fov += weight * (wide / zoom - fov);
        }
      }
      // Move the lens ahead of the collar as the head bows. Keep the
      // existing window composition and the hands of task-specific poses.
      // A dedicated device camera can point down too. Its optical centre
      // and aim must stay fixed for the outlet dial to line up with taps.
      if (!scene.fixedLens && !scene.action && !scene.tray?.length && !scene.reach && !scene.cabinet) {
        const t = Math.max(0, Math.min(1, (-pitch - 0.24) / 1.16));
        const bend = 1 - (1 - t) ** 3;
        if (bend && pull < 1) {
          const [x, z] = lean(p, yaw, 0.267 * bend, scene.opening);
          eye[0] += (x - p[0]) * (1 - pull);
          eye[2] += (z - p[1]) * (1 - pull);
          eye[1] -= 0.046 * bend * (1 - pull);
        }
        const aim = Math.max(0, Math.min(1, (-pitch - 0.89) / 0.57));
        feet = aim * aim * (3 - 2 * aim);
        // Keep the shoes above the control dock and leave room for
        // both wrists at the narrower edge of a portrait display.
        const wide = Math.min(1.84, 2 * Math.atan(0.536 / aspect)) / zoom;
        fov += feet * Math.max(0, wide - fov);
        ownBody = -tilt + fov * 0.5 > 0.94;
      }
      target = M.add(eye, [Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), -Math.cos(yaw) * Math.cos(tilt)]);
    }
    const view = Mat4.lookAt(eye, target, tracking?.up || [0, 1, 0]);
    if (scene.followFrame && tracking?.body && !tracking.fit) {
      const shot = S.HomeFollow.compose(view, fov, aspect, tracking, scene.followFrame, zoom);
      fov = shot.fov;
      tracking.shift = shot.shift;
    }
    if (scene.actorFrame)
      fov = 2 * Math.atan(Math.tan(fov / 2) * Math.min(1.48, h / scene.actorFrame.height));
    let frame = scene.mapFrame || scene.actorFrame;
    if (scene.keyFrame) {
      ({ fov, frame } = S.HomeTypingRig.compose(
        view,
        h,
        scene.keyFrame,
        scene.orbit?.zoom ?? 1,
        tracking?.distance ?? 0,
      ));
    }
    const projection = Mat4.perspective(fov, aspect, 0.029, 212);
    if (frame) {
      projection[8] += 1 - (2 * frame.x + frame.width) / w;
      projection[9] += (2 * frame.y + frame.height) / h - 1;
    }
    if (feet) projection[9] -= feet * 0.28;
    if (tracking?.shift) {
      projection[8] += tracking.shift[0];
      projection[9] += tracking.shift[1];
    }
    const vp = Mat4.multiply(projection, view);
    const inv = Mat4.invert(vp);
    function project(pos) {
      const a = Vec3.transformMat4(pos, vp);
      const z = vp[3] * pos[0] + vp[7] * pos[1] + vp[11] * pos[2] + vp[15];
      return z < 0.04 ? null : [(w * (1 + a[0])) / 2, (h * (1 - a[1])) / 2, z];
    }
    function ray(x, y) {
      return Ray.unproject(x, y, { width: w, height: h }, inv);
    }
    function ground(x, y) {
      const { direction: d, origin: o } = ray(x, y);
      if (d[1] > -0.005) return null;
      return [o[0] - (o[1] * d[0]) / d[1], o[2] - (o[1] * d[2]) / d[1]];
    }
    return { ...tracking, eye, vp, view, projection, inv, project, ground, ray, ownBody };
  }
  // Both orthographic shadow maps share the same light axis. Keep the
  // avatar map small and independent of the room's static caster pass.
  const reference = M.unit([-0.53, 0.66, -1]);
  function sunView([x, z], ray = reference) {
    const p = Mat4.identity();
    p[0] = p[5] = 1 / 1.46;
    p[10] = -2 / 9;
    p[14] = -11 / 9;
    const center = [x, 0.942, z];
    return Mat4.multiply(p, Mat4.lookAt(M.add(center, M.scale(ray, 4)), center, [0, 1, 0]));
  }
  function roomView(ray) {
    const center = [0.1, 1.35, -0.8],
      half = [5.28, 1.77, 5.08];
    const right = M.unit(M.cross([0, 1, 0], ray)),
      top = M.cross(ray, right);
    // Fit all eight corners, including balcony plants and the rail. A
    // fixed 18 m depth span keeps the comparison bias in metres.
    const extent = (v) => v.reduce((d, x, i) => d + half[i] * Math.abs(x), 0);
    const p = Mat4.identity();
    p[0] = 1 / extent(right);
    p[5] = 1 / extent(top);
    p[10] = -2 / 18;
    p[14] = -20 / 18;
    return Mat4.multiply(p, Mat4.lookAt(M.add(center, M.scale(ray, 10)), center, [0, 1, 0]));
  }
  function lighting(time, lights, sky = 'clear', sun) {
    return S.HomeSun.daylight(S.HomeSun.position(time, sun).ray, lights, sky);
  }
  // Same physical lens as the direct view. Multiplication by the world-space
  // reflection keeps the projected mirror frame fixed, even off axis.
  function reflectView(view, x) {
    const r = Mat4.identity();
    r[0] = -1;
    r[12] = x * 2;
    const vp = Mat4.multiply(view.vp, r);
    const eye = [x * 2 - view.eye[0], view.eye[1], view.eye[2]];
    return { eye, vp, inv: Mat4.invert(vp) };
  }
  function mirrorRegion(view) {
    const [x, , z] = view.eye;
    const bath = x > 1.9 && z > 0.78;
    if (!bath && x > 1.76) return null;
    const [plane, cy, cz, r, s] = bath ? [4.8925, 1.729, 2.929, 0.379, 0.499] : [1.78, 1.6, 1.26, 0.354, 0.354];
    if (x > plane - 0.08) return null;
    const region = S.HomeVisibility.aperture(view, {
      axis: 0,
      at: plane,
      panes: [[cz - s, cy - r, cz + s, cy + r]],
    });
    return region ? { plane, region } : null;
  }
  function mirrorPlane(view) {
    return mirrorRegion(view)?.plane ?? 0;
  }
  function mirrorRect(region, w, h) {
    // Enlarge the projected bounds by two reflected pixels for filtering
    // and the rounded mirror rim. Do not shade or submit the far corners.
    const x = Math.max(0, Math.floor(w * region[0]) - 2),
      y = Math.max(0, Math.floor(h * region[1]) - 2);
    const endX = Math.min(w, Math.ceil(w * region[2]) + 2),
      endY = Math.min(h, Math.ceil(h * region[3]) + 2);
    return {
      scissor: [x, y, endX - x, endY - y],
      frame: [(2 * x) / w - 1, (2 * y) / h - 1, (2 * endX) / w - 1, (2 * endY) / h - 1],
    };
  }
  // Keep one software frame in flight. In a software WebGL context a
  // full room can take longer than several input events. Submitting every
  // intermediate pose would leave the visible body behind its controls.
  function frameFence(gl, now) {
    let fence = null, sent = 0, preview = false, budget = 2250000, settleAfter = 0;
    function clear() {
      if (fence) gl.deleteSync(fence);
      fence = null;
    }
    function submit(small, began = now()) {
      clear();
      preview = small;
      sent = began;
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    }
    function pending() {
      if (!fence) return false;
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) return true;
      const at = now(), ms = at - sent;
      clear();
      if (status === gl.WAIT_FAILED || !preview) return false;
      // Measure interactive work only. Idle time between stills carries
      // no information about GPU speed. Preserve full quality on fast
      // devices and let the budget recover after a transient stall.
      if (ms > 1000) budget = Math.max(360000, Math.round(2250000000 / ms));
      else if (ms < 400) budget = Math.min(2250000, Math.ceil(budget * 1.5));
      // Allow another view change to reuse the preview path even when
      // presenting the last frame delayed event dispatch.
      settleAfter = at + (ms > 400 ? Math.min(1400, Math.max(250, ms / 2)) : 0);
      return false;
    }
    return { submit, pending, clear, pixels: () => budget, settling: () => pending() || now() < settleAfter };
  }
  function pixelBudget(room, scene, moving, stillMap) {
    if (moving) return stillMap ? 360000 : Math.min(125000, Math.max(84000, room / 5));
    if (scene.wrist || scene.airField || scene.cabinet) return 2250000;
    // Changing the organ resolution must not invalidate the retained room.
    // The foreground has its own higher-resolution target and pick grid.
    if (scene.section) return room < 1400000 ? 810000 : 2250000;
    if (scene.sway || scene.strideStudy) return Math.max(810000, room);
    if (scene.portrait) return Math.max(560000, room);
    return scene.plan ? Math.max(640000, room) : room;
  }
  function create(canvas, wake) {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const software = !!(
      ext && /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
    );
    const release = [],
      src = S.HomeMaterials;
    function program(vs, fs) {
      const p = gl.createProgram();
      release.push(() => gl.deleteProgram(p));
      for (const [kind, code] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ]) {
        const shader = gl.createShader(kind);
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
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
      return { p, u };
    }
    function buffer() {
      const vao = gl.createVertexArray(),
        v = gl.createBuffer(),
        f = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, v);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f);
      let offset = 0;
      [3, 3, 3, 2, 2].forEach((n, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, 52, offset);
        offset += n * 4;
      });
      release.push(() => {
        gl.deleteVertexArray(vao);
        gl.deleteBuffer(v);
        gl.deleteBuffer(f);
      });
      let count = 0;
      return {
        upload({ vertices, indices }, mode = gl.STATIC_DRAW) {
          gl.bindVertexArray(vao);
          gl.bindBuffer(gl.ARRAY_BUFFER, v);
          gl.bufferData(gl.ARRAY_BUFFER, vertices, mode);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, mode);
          count = indices.length;
        },
        update(data) {
          gl.bindBuffer(gl.ARRAY_BUFFER, v);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
        },
        surface(blocks) {
          gl.bindVertexArray(vao);
          for (const [first, n] of blocks) gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, first * 4);
        },
        draw(indices) {
          gl.bindVertexArray(vao);
          if (indices) {
            if (!indices.length) return;
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STREAM_DRAW);
            count = indices.length;
          }
          gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
        },
      };
    }
    function texture(i, linear) {
      const tx = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      release.push(() => gl.deleteTexture(tx));
      return tx;
    }
    const backdrop = program(src.background, src.sky),
      room = program(src.vs, src.fs);
    const fast = software
      ? program(src.vs, src.fs.replace('#version 300 es', '#version 300 es\n#define QUICK'))
      : room;
    const staticBatch = buffer(),
      actor = buffer();
    const light = S.HomeLight,
      patches = S.HomeRoom.build();
    const rig = S.HomeFollow.create(patches);
    const spec = M.layout(patches, light.size, light.rate);
    // Assign light-map charts before separating the two loose sticks.
    // Display either the pair on the mat or the one in the hand.
    // Keep the deforming patches out of the large fixed room buffer.
    // Their original chart order still belongs to the diffuse bake.
    const cutlery = buffer(),
      fixed = patches.filter(
        (p) => !p.chopsticks && !(S.HomeBreeze && p.breeze) && !(S.HomeCushion && p.cushion),
      ),
      pads = S.HomeCushion?.create(
        patches.filter((p) => p.cushion),
        light.size,
      ),
      cushion = pads ? buffer() : null,
      flexible = S.HomeBreeze?.create(
        patches.filter((p) => p.breeze),
        light.size,
      ),
      strips = flexible ? buffer() : null;
    strips?.upload(flexible.geometry, gl.DYNAMIC_DRAW);
    cushion?.upload(pads.geometry, gl.DYNAMIC_DRAW);
    const looseCount = ((flexible?.geometry.indices.length || 0) + (pads?.geometry.indices.length || 0)) / 3;
    cutlery.upload(
      M.arrays(
        patches.filter((p) => p.chopsticks),
        light.size,
      ),
    );
    const geometry = M.arrays(fixed, light.size),
      triangles = geometry.indices.length / 3 + looseCount;
    staticBatch.upload(geometry);
    // On hardware a single immutable batch is cheaper than a CPU copy.
    const visibility = software ? S.HomeVisibility.create(fixed, geometry) : null;
    let submitted = 0;
    texture(0, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.grainMap());
    gl.generateMipmap(gl.TEXTURE_2D);
    const field = texture(1, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([75, 0, 20, 255]));
    let ready = false,
      live = true,
      frames = 0;
    // On software the scene defers the first render until both local
    // light maps have either decoded or failed. One wake covers both.
    let loading = spec.code === light.code ? 2 : 0;
    function decoded() {
      loading--;
      if (live && (!software || !loading)) wake();
    }
    if (spec.code === light.code) {
      const atlas = new Image();
      atlas.onerror = decoded;
      atlas.onload = () => {
        if (!live || atlas.width !== light.size || atlas.height !== light.size) return decoded();
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, field);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
        ready = true;
        decoded();
      };
      atlas.src = 'data:image/webp;base64,' + light.webp;
    }
    // Keep one tiny mipmapped texture for all six reflection probes.
    // HomeWindows owns units 8–11. WebGL 2 guarantees 16 fragment units.
    const specular = texture(12, false),
      glossy = light.gloss;
    const origins = new Float32Array(glossy.positions.flat());
    const pitch = glossy.size + 2 * glossy.gutter;
    let glossReady = false;
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([72, 77, 80, 255]),
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    if (spec.code === light.code) {
      const image = new Image();
      image.onerror = decoded;
      image.onload = () => {
        if (!live || image.width !== pitch * glossy.positions.length || image.height !== pitch * 3)
          return decoded();
        gl.activeTexture(gl.TEXTURE12);
        gl.bindTexture(gl.TEXTURE_2D, specular);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        glossReady = true;
        decoded();
      };
      image.src = 'data:image/webp;base64,' + light.gloss_webp;
    }
    // Six ambient cube faces stacked as consecutive z slabs. Clamping
    // inside a half texel prevents filtering across directions.
    const { size, origin, spacing } = light.grid;
    const probe = gl.createTexture();
    release.push(() => gl.deleteTexture(probe));
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_3D, probe);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, a, gl.CLAMP_TO_EDGE);
    const volume = S.HomeSun.volume(light);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, size[0], size[1], 6 * size[2], 0, gl.RGB, gl.UNSIGNED_BYTE, volume);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const gridScale = size.map((n, i) => 1 / (n * spacing[i]));
    const cell = size.map((n) => 0.5 / n);
    const probes = size[0] * size[1] * size[2];
    // The two screens and the key legends share a single sampler. Key
    // geometry changes continuously but a texture update is only needed
    // when the note, the displayed minute or a screen value changes.
    const display = texture(2, false);
    const screen = document.createElement('canvas');
    screen.width = 1024;
    screen.height = 512;
    S.HomeScreen.legends(screen);
    const keys = buffer();
    let capToken,
      screenToken,
      hangul = false;
    function uploadKeys(state) {
      const token = state?.moving.map((s) => [s.key.index, s.press]).join('|') || '';
      if (token === capToken) return;
      const parts = S.HomeTypingRig.keycaps(state);
      keys.upload(M.arrays(parts), gl.DYNAMIC_DRAW);
      capToken = token;
    }
    let screenData = null,
      screenAt = -1;
    function updateMonitor(scene) {
      const act = scene.action;
      const state = act?.typing ? S.HomeTyping.state(act.typing, act.phase) : null;
      uploadKeys(state);
      if (hangul !== !!state?.clip.hangul) {
        hangul = !!state?.clip.hangul;
        S.HomeScreen.legends(screen, hangul);
        screenAt = -1;
      }
      const token = state ? [state.typed, state.count, state.clip.text.length].join('|') : null;
      if (scene.data === screenData && scene.at === screenAt && token === screenToken) return;
      if (scene.data) {
        S.HomeScreen.draw(screen, scene);
        S.HomeScreen.desktop(screen, scene, state);
      }
      screenToken = token;
      screenData = scene.data;
      screenAt = scene.at;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, display);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, screen);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    const weather = texture(6, false);
    const panel = document.createElement('canvas');
    panel.width = 512;
    panel.height = 1024;
    // Keep a dial beside the wall controls on the same texture unit.
    // An optical update leaves all room displays and key caps intact.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1024, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    let lastClimate, lastDial;
    const daily = document.createElement('canvas');
    daily.width = daily.height = 512;
    function updateWall(scene, spec, rememberDial = false) {
      const watch = scene.wrist;
      const minute = Math.floor(scene.minute || 0);
      const hr = Math.round(scene.data?.hr?.[scene.at]);
      const token = watch ? watch.token : 'daily/' + minute + '/' + hr;
      const change = token !== lastDial;
      if (lastClimate === spec && !change && !rememberDial) return;
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, weather);
      if (lastClimate !== spec) {
        S.HomeScreen.wall(panel, scene);
        lastClimate = spec;
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, panel);
      }
      if (change) {
        if (!watch) S.HomeDial.standby(daily, minute, hr);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, watch?.dial ?? daily);
        lastDial = token;
      }
      if (rememberDial) gl.texSubImage2D(gl.TEXTURE_2D, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, watch.dial);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    // Mirrors and software motion use single-sample offscreen buffers.
    // The default framebuffer retains the canvas multisample grid.
    function target(unit) {
      const tex = texture(unit, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const framebuffer = gl.createFramebuffer(),
        depth = gl.createRenderbuffer();
      release.push(() => {
        gl.deleteFramebuffer(framebuffer);
        gl.deleteRenderbuffer(depth);
      });
      let oldWidth = 0,
        oldHeight = 0,
        available = true;
      const bind = (w, h, rebind = false) => {
        if (!available) return false;
        if (rebind) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, tex);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        if (w === oldWidth && h === oldHeight) return true;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
        oldWidth = w;
        oldHeight = h;
        available = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        if (!available) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return available;
      };
      bind.attach = () => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
      };
      bind.read = () => gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
      return bind;
    }
    const windows = S.HomeWindows.create({ gl, program, texture, target, software });
    const beginMirror = target(3);
    const motion = software && gl.getParameter(gl.SAMPLES) > 1 ? target(5) : null;
    const copy = motion ? program(src.background, src.copy) : null;
    // Store the visible sample before evaluating lighting. On software
    // WebGL this avoids shading the apartment behind every finger.
    // Full materials at rest. For eligible apartment views, replay
    // coverage on the canvas after shading the visible samples.
    function deferred() {
      if (!software || !gl.getExtension('EXT_color_buffer_float')) return null;
      let capture, shade;
      try {
        capture = program(src.vs, src.capture);
        shade = program(
          src.background,
          src.fs.replace('#version 300 es', '#version 300 es\n#define QUICK\n#define DEFERRED'),
        );
      } catch {
        return null;
      }
      let detailed,
        detailedFrames = 0;
      function still() {
        if (detailed === undefined) {
          try {
            detailed = program(
              src.background,
              src.fs.replace('#version 300 es', '#version 300 es\n#define DEFERRED'),
            );
          } catch {
            detailed = null;
          }
        }
        return detailed;
      }
      const units = [10, 11, 14, 15];
      const layers = units.map((i) => {
        const tex = texture(i, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        return tex;
      });
      const fb = gl.createFramebuffer(),
        depth = gl.createRenderbuffer();
      release.push(() => {
        gl.deleteFramebuffer(fb);
        gl.deleteRenderbuffer(depth);
      });
      let w = 0,
        h = 0,
        ok = true,
        frames = 0;
      const clear = new Float32Array([0, 0, 0, 1]);
      function prepare(x, y) {
        if (!ok) return false;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        if (x !== w || y !== h) {
          // WebGL 2 guarantees at least four draw buffers. Allocate
          // three RGBA32F attachments and one colour+code RGBA8,
          // for 56 bytes per pixel. Bound the pixel count at rest.
          const buffers = [];
          w = x;
          h = y;
          layers.forEach((tex, i) => {
            gl.activeTexture(gl.TEXTURE0 + units[i]);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              i === 3 ? gl.RGBA8 : gl.RGBA32F,
              w,
              h,
              0,
              gl.RGBA,
              i === 3 ? gl.UNSIGNED_BYTE : gl.FLOAT,
              null,
            );
            const dst = gl.COLOR_ATTACHMENT0 + i;
            gl.framebufferTexture2D(gl.FRAMEBUFFER, dst, gl.TEXTURE_2D, tex, 0);
            buffers.push(dst);
          });
          gl.drawBuffers(buffers);
          gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
          ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return ok;
      }
      function begin(view, scene, pass) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.clearBufferfv(gl.COLOR, 0, clear);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        const { u, p } = capture;
        gl.useProgram(p);
        gl.uniform1i(u.uDetailed, Number(pass === detailed));
        gl.uniformMatrix4fv(u.uHead, false, headFrame);
        gl.uniform1i(u.uMacro, Number(!!scene.portrait?.snack));
        gl.uniformMatrix4fv(u.uVP, false, view.vp);
        gl.uniform1f(u.uMap, scene.plan ? (S.HomeMap.showDeck(scene) ? 2 : 1) : 0);
        gl.uniform1f(u.uPantry, scene.cabinet || 0);
        gl.uniform1i(u.grain, 0);
        gl.uniform1i(u.monitor, 2);
        gl.uniform1i(u.uNightClock, Math.floor(scene.minute || 0) % 1440);
        gl.uniform2f(u.uNightPulse, scene.night?.pulse || 0, scene.night?.flash || 0);
        gl.uniform1i(u.uRoom, 6);
        gl.uniform1i(u.uField, 7);
        gl.uniform3fv(u.uOrigin, origin);
        gl.uniform3fv(u.uGridScale, gridScale);
        gl.uniform3fv(u.uInset, cell);
      }
      function resolve(pass) {
        if (pass === detailed) detailedFrames++;
        else frames++;
        if (!motion?.(w, h)) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        // Rain, snow and the contact map share these units in other passes.
        for (let i = 0; i < layers.length; i++) {
          gl.activeTexture(gl.TEXTURE0 + units[i]);
          gl.bindTexture(gl.TEXTURE_2D, layers[i]);
        }
        gl.useProgram(pass.p);
        const { u } = pass;
        gl.uniform1i(u.uWorldZ, 10);
        gl.uniform1i(u.uNormalU, 11);
        gl.uniform1i(u.uLightV, 14);
        gl.uniform1i(u.uColourType, 15);
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      return { shade, still, prepare, begin, resolve, frames: () => frames, stills: () => detailedFrames };
    }
    const gbuffer = deferred();
    let coverageProgram,
      coverageFrames = 0;
    function coverage() {
      if (coverageProgram === undefined) {
        try {
          coverageProgram = program(src.vs, src.coverage);
        } catch {
          coverageProgram = null;
        }
      }
      return coverageProgram;
    }
    const contact = S.HomeContact?.create({ gl, program, texture, release, software });
    // Keep depth with its frame. A close-up sees the single visible
    // surface on software, and the resolved MSAA colour on hardware.
    let drawAir,
      airFailed = false;
    let focusProgram,
      focusedFrames = 0;
    function optics() {
      if (focusProgram === undefined) {
        try {
          focusProgram = program(src.background, src.focus);
        } catch {
          focusProgram = null;
        }
      }
      return focusProgram;
    }
    function displayFocus(view, w, h, offscreen, worldDepth, moving) {
      if (!offscreen) rememberRoom(w, h);
      const { p, u } = focusProgram;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(p);
      gl.uniform1i(u.uScene, offscreen ? 5 : 14);
      gl.uniform1i(u.uDepth, worldDepth ? 10 : 15);
      gl.uniform1i(u.uWorld, Number(worldDepth));
      gl.uniform1i(u.uMoving, Number(moving));
      const a = view.vp;
      gl.uniform4f(u.uViewDepth, a[3], a[7], a[11], a[15]);
      const focus = Math.hypot(...M.sub(view.target, view.eye));
      // A 5.7 mm entrance pupil. Project its radius through the
      // current field of view, including zoom and portrait framing.
      gl.uniform2f(u.uLens, 1 / focus, 0.00285 * h * 0.5 * view.projection[5]);
      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      focusedFrames++;
    }
    function displayMotion(smooth) {
      const pass = copyPass(smooth);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(pass.p);
      gl.uniform1i(pass.u.uFrame, 5);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
    }
    // On software WebGL an unchanged apartment is much costlier to shade
    // than the anatomy on top. Retain only the latest settled RGB image.
    // Unit 14 is rebound by the overlay as soon as this copy is drawn.
    let roomImage,
      roomCopy,
      smoothCopy,
      cachedW,
      cachedH,
      reusedRoom = 0,
      lastLayer;
    function rememberRoom(w, h) {
      roomImage ??= texture(14, true);
      gl.activeTexture(gl.TEXTURE0 + 14);
      gl.bindTexture(gl.TEXTURE_2D, roomImage);
      if (w !== cachedW || h !== cachedH) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
        cachedW = w;
        cachedH = h;
      }
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    }
    function copyPass(smooth) {
      if (smooth && smoothCopy === undefined) {
        try {
          smoothCopy = program(src.background, src.contour);
        } catch {
          smoothCopy = null;
        }
      }
      roomCopy ??= copy || program(src.background, src.copy);
      return (smooth && smoothCopy) || roomCopy;
    }
    function restoreRoom(w, h, smooth = false, image = roomImage) {
      const pass = copyPass(smooth);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.activeTexture(gl.TEXTURE0 + 14);
      gl.bindTexture(gl.TEXTURE_2D, image);
      gl.useProgram(pass.p);
      gl.uniform1i(pass.u.uFrame, 14);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
    }
    // The editor pauses the apartment clock. A rehearsal can replace all
    // its render targets, including the anatomy background. Keep a single
    // independent resolved frame on the GPU until this editor closes.
    let returns = 0;
    function retain() {
      if (!software || quick || !ready || gl.isContextLost()) return null;
      const image = gl.createTexture();
      if (!image) return null;
      const { width: w, height: h } = canvas;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0 + 14);
      gl.bindTexture(gl.TEXTURE_2D, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
      return {
        show() {
          if (gl.isContextLost()) return;
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          restoreRoom(w, h, false, image);
          returns++;
          quick = false;
        },
        dispose: () => gl.deleteTexture(image),
      };
    }
    let previous = null,
      lastData = null,
      reflections = 0;
    const firstPerson = buffer();
    const depthPass = program(src.depthVS, src.depthFS);
    // A settled frame may have been discarded after presentation. To
    // check a tap without re-shading the room, rasterize its foreground
    // depth at the tapped pixel with the canvas sample count and precision.
    // If either differs, retain the regular scene pass.
    let tile;
    function tapDepth() {
      if (tile !== undefined) return tile;
      tile = null;
      if (gl.getParameter(gl.DEPTH_BITS) !== 24) return null;
      const samples = gl.getParameter(gl.SAMPLES);
      if (
        samples &&
        !gl.getInternalformatParameter(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, gl.SAMPLES).includes(samples)
      )
        return null;
      const f = gl.createFramebuffer(),
        d = gl.createRenderbuffer();
      release.push(() => {
        gl.deleteFramebuffer(f);
        gl.deleteRenderbuffer(d);
      });
      if (!f || !d) return null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, 1, 1);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      if (
        gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE &&
        gl.getParameter(gl.SAMPLES) === samples
      )
        tile = f;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return tile;
    }
    function shadowMap(unit, size) {
      const image = texture(unit, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH_COMPONENT24,
        size,
        size,
        0,
        gl.DEPTH_COMPONENT,
        gl.UNSIGNED_INT,
        null,
      );
      const output = gl.createFramebuffer();
      release.push(() => gl.deleteFramebuffer(output));
      gl.bindFramebuffer(gl.FRAMEBUFFER, output);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, image, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!complete) return null;
      const draw = (matrix, batch, indices, extra, detail, seat) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, output);
        gl.viewport(0, 0, size, size);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(depthPass.p);
        gl.uniformMatrix4fv(depthPass.u.uVP, false, matrix);
        batch.draw(indices);
        extra?.draw();
        detail?.draw();
        seat?.draw();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      };
      draw.attach = () => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, image);
      };
      return draw;
    }
    const silhouette = shadowMap(4, software ? 384 : 640);
    const shadows = !!silhouette;
    const depthSize = software ? 1280 : root.navigator?.deviceMemory <= 4 ? 1536 : 2048;
    const building = shadowMap(13, depthSize);
    const stripSize = software ? 896 : Math.min(1536, depthSize);
    let stripMap,
      stripKey = '',
      stripMaps = 0;
    let roomKey = '',
      figureKey = '',
      maps = 0;
    let slider, panelBounds, position;
    function setPanel(opening) {
      if (position === opening) return;
      position = opening;
      if (opening == null) return;
      slider ??= buffer();
      const parts = S.HomeWindows.sash(opening);
      slider.upload(M.arrays(parts), gl.DYNAMIC_DRAW);
      panelBounds = undefined;
      for (const { points } of parts) panelBounds = S.HomeVisibility.bounds(points, panelBounds);
    }
    function projectSun(key, roomVP, lightVP, cabinet, wind) {
      // Reserve the extra depth texture only in a sunlit moving scene.
      // Reuse texture unit 9 between glazing passes.
      const load = pads?.key() || 0;
      const flexibleKey = (wind?.key || '') + ':' + load;
      if (building && (wind?.gain || load) && stripMap === undefined) stripMap = shadowMap(9, stripSize);
      const separate = !!((wind?.gain || load) && stripMap);
      const roomStamp = key + '@' + (position ?? '') + ':' + (separate ? 'moving' : flexibleKey);
      if (separate && stripKey !== key + '@' + flexibleKey) {
        stripMap(roomVP, strips || cushion, undefined, strips ? cushion : null);
        stripKey = key + '@' + flexibleKey;
        stripMaps++;
      }
      if (building && roomStamp !== roomKey) {
        // Culling streams a new index list on software. Restore the full
        // room for the sun, including objects behind the current camera.
        building(
          roomVP,
          staticBatch,
          visibility ? geometry.indices : undefined,
          position == null ? null : slider,
          separate ? null : strips,
          separate ? null : cushion,
        );
        roomKey = roomStamp;
        maps++;
      }
      const id = key + '|' + uploads;
      if (!cabinet && silhouette && id !== figureKey) {
        silhouette(lightVP, actor);
        figureKey = id;
      }
    }
    const occlusion = new Float32Array(12 * 8);
    const headFrame = new Float32Array(16);
    const shades = new Float32Array(8 * 4);
    const dryFabric = new Float32Array(16);
    let pickPanel,
      shirtFrame = null;
    function shirtAt(x, y) {
      if (!shirtFrame || gl.isContextLost()) return -1;
      pickPanel ??= S.HomeShirtPick.create(gl, program, release);
      return pickPanel(x, y, shirtFrame.vp, shirtFrame.draw);
    }
    let uploads = 0,
      bodyKey = '';
    let bodyBox,
      dialBlocks = null,
      dialReuse = 0,
      dialView = null;
    let standbyFace, bodyBelowNeck;
    let section = null,
      anatomy = null,
      sectionFailed = false;
    function cast(scene, base) {
      const { heading, phase, walking, action: a } = scene;
      const linked = !!scene.section && S.HomeLimbs.active(scene.section);
      const key = [
        ...base,
        !!scene.section,
        linked,
        scene.detail,
        scene.coarse,
        scene.motion?.lid,
        scene.motion?.look,
        scene.reach?.level,
        scene.reach?.opening,
        scene.wrist?.progress,
        scene.wrist?.wave,
        scene.motion?.volume,
        scene.sway?.seconds,
        scene.sway?.condition,
        scene.sway?.profile,
        heading,
        walking,
        scene.direction?.right,
        scene.direction?.forward,
        scene.guide?.beat,
        scene.strideStudy?.id,
        scene.strideStudy?.f,
        scene.pivot?.elapsed,
        phase,
        a?.kind,
        a?.awake,
        a?.transfer,
        a?.facing,
        a?.id,
        a?.phase,
        a?.typing?.phrase ?? a?.typing?.text,
        a?.typing?.pace,
        a?.rpm,
        a?.pedalTurn,
        a?.water,
        a?.food,
        a?.foods,
        a?.plate?.count,
        a?.plate?.offset,
        a?.plate?.portions,
        a?.served,
        scene.leftover?.key,
        scene.dishes?.map((p) => [p.at, p.food, p.left]),
        a?.plateFood,
        a?.washingAt,
        S.HomeHobRender?.key(scene.pot),
        scene.tray,
        scene.trayPlate?.count,
      ].join('|');
      if (key === bodyKey) return;
      bodyKey = key;
      section = scene.section ? {} : null;
      const body = S.HomeActor.build({ ...scene, occlusion, headFrame, shades, section });
      standbyFace = body.find((q) => q.standby);
      bodyBelowNeck = M.ranges(body, (q) => !q.headOnly);
      if (pads?.pose(a?.id === 'sofa' ? body : null)) cushion.update(pads.geometry.vertices);
      if (section) {
        section.blocks = S.HomeSection.indices(body);
        // A side-on body plane can be behind a sleeve. Keep the wrist,
        // hands, carried items and furniture as ordinary occluders.
        section.sleeves = S.HomeSection.indices(body, (p) => p.limb === 1 || p.limb === 2);
        if (linked && section.matrix) {
          section.rig = S.HomeLimbs.solve(occlusion, section.matrix, S.HomeActor.floorPose(scene).angle);
          if (section.rig) section.parts = S.HomeLimbs.receiver(body);
        }
      }
      if (scene.strideStudy) body.push(...S.HomeStride.traces(scene.strideStudy));
      if (a?.kind === 'ergometer') body.push(...S.HomeActor.crank(a));
      // Include any tray, props and crank in the box. A loose box can
      // cause extra work, but can never clip a fingertip in a reflection.
      bodyBox = undefined;
      for (const { points } of body) bodyBox = S.HomeVisibility.bounds(points, bodyBox);
      dialBlocks =
        software && scene.wrist
          ? S.HomeSection.indices(body, (p) => p.layer === 4 && p.m === M.Mat.display)
          : null;
      actor.upload(M.arrays(body), gl.DYNAMIC_DRAW);
      uploads++;
    }
    let shelving, doors, previousDoor;
    function drawCabinet(amount) {
      if (!shelving) {
        shelving = buffer();
        doors = buffer();
        shelving.upload(M.arrays(S.HomePantry.cabinet()));
      }
      if (amount !== previousDoor) {
        previousDoor = amount;
        doors.upload(M.arrays(S.HomePantry.doors(amount)), gl.DYNAMIC_DRAW);
      }
      shelving.draw();
      doors.draw();
    }
    // The folded cover stays visible before and after the transfer. Keep
    // its own buffer so the room bake and the actor's shadow bounds don't
    // grow and the whole grid doesn't need uploading on every step.
    let folded;
    const quiltBox = [3.39, 0.51, -2.921, 4.365, 0.91, -1.274];
    function blanket(scene, lens, frame) {
      if (scene.action?.transfer || scene.action?.kind === 'asleep') return;
      const v = S.HomeVisibility;
      if (v.outside(quiltBox, v.planes(lens.vp, frame))) return;
      if (!folded) {
        const m = M.create(undefined, software);
        m.part(4, () => S.HomeQuilt.draw(m, 0, 0));
        folded = buffer();
        folded.upload(M.arrays(m.patches));
      }
      folded.draw();
    }
    const restCranks = buffer();
    restCranks.upload(M.arrays(S.HomeActor.crank()));
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const queue = software ? frameFence(gl, () => performance.now()) : null;
    let quick = false;
    // Solve before the inspection camera. Reusing cast's pose key also
    // ensures the joint readout and selected-part camera refer to this frame.
    function inspectPose(scene, moving) {
      const coarse = software && !!(moving || scene.motion?.playing);
      const full = { ...scene, plan: true, coarse, detail: true };
      cast(full, S.HomeActor.floorPose(full).center);
      return section?.rig ?? null;
    }
    function skinWater(uniform, film) {
      if (film && film.depth > 0.002) {
        gl.uniform4f(
          uniform,
          film.depth / S.HomeForehead.depthLimit,
          Math.min(1, (film.drained * 5) / film.area / S.HomeForehead.depthLimit),
          film.runoff * 1000,
          film.input * 1000,
        );
      } else gl.uniform4f(uniform, 0, 0, 0, 0);
    }
    // The single-sample target survives presentation. At a fixed overhead
    // camera, only the figure, contact patch and its cast shadow move
    // between two steps. Include the *previous* footprint so uncovered
    // pixels return to their original room materials on the next frame.
    let planSnapshot = null,
      planHits = 0,
      planFraction = 1;
    function reusePlan(key, view, width, height, data, center, ray, direct) {
      const prior = planSnapshot;
      planSnapshot = null;
      planFraction = 1;
      if (!key || !bodyBox) return false;
      const box = S.HomeVisibility.planFootprint(view, width, height, center, ray, direct, bodyBox);
      planSnapshot = { key, data, box };
      if (prior?.key !== key || data !== prior.data) return false;
      const region = S.HomeVisibility.planRegion(box, prior.box, width, height);
      if (!region) return false;
      const [x, y, w, h] = region;
      if (w * h > 0.85 * width * height) return false;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x, y, w, h);
      planHits++;
      planFraction = (w * h) / (width * height);
      return true;
    }
    function render(view, scene, moving = false, size = canvas) {
      const { plan, p, minute, lights, highlight } = scene;
      const fabric = scene.fabric ?? 'cotton';
      const wet = scene.shown && S.HomeGarment?.pattern(scene.shown, fabric);
      const film = scene.forehead ?? (scene.shown && S.HomeForehead?.read(scene.shown));
      const dew =
        !plan && !scene.cabinet && (scene.dewdrops ?? (scene.shown && S.HomeMoisture?.depths(scene.shown)));
      const waterScale = scene.portrait?.waterMap ? S.HomeGarment.fabrics[fabric].cap / 250 : 0;
      const sunTime = scene.sunMinute ?? minute;
      const sunlight = S.HomeSun.position(sunTime, scene.sun);
      const { share } = S.HomeSun.neighbourhood(sunTime, scene.sun);
      const day = S.HomeSun.daylight(sunlight.ray, lights, scene.sky ?? 'clear');
      const pupil = S.HomePupil.reading(scene, light.grid, volume, day);
      const ray = building ? sunlight.ray : reference;
      const sunKey = sunlight.ray.join('|');
      const sky = Math.max(0, S.HomeMap.skies.indexOf(scene.sky));
      const w = Math.max(1, size.clientWidth),
        h = Math.max(1, size.clientHeight);
      const pane = !plan && !scene.cabinet ? mirrorRegion(view) : null;
      // A first-person viewer of a mini lung has no visible torso. Leave the
      // finished room intact while the independent organ canvas animates.
      // Visible mirrors, the blanket and third-person views do follow it.
      const visible =
        !scene.cabinet && (plan || view.body || view.ownBody || pane || scene.action?.kind === 'asleep');
      const animateBody = visible && !(software && scene.resting && !scene.section && !scene.portrait);
      if ((software && loading) || (animateBody && scene.motion?.playing)) moving = true;
      // During a stationary close-up the OLED pixels can change much faster
      // than the environment. Keep the full lens resolution while scrubbing.
      // Moving the wrist or changing the camera resumes the regular pipeline.
      // A shallow view or a tiny disc can put the bezel inside a filtered
      // texel on the progress ring. Keep a conservative projected radius.
      function clearDial() {
        const { limb } = scene.wrist;
        const v = M.sub(view.eye, limb.display),
          distance = Math.hypot(...v);
        const cosine = limb.world[2].reduce((x, value, i) => x + value * v[i], 0) / distance;
        const radius = (0.01952 * view.projection[5] * Math.min(h, 1500 * Math.sqrt(h / w)) * 0.5) / distance;
        return cosine >= 0.75 && cosine * radius >= 56;
      }
      const stableFace =
        software &&
        scene.wrist?.progress === 1 &&
        !scene.wrist.wave &&
        !scene.wrist.wide &&
        !plan &&
        view.body &&
        !pane &&
        !scene.cabinet &&
        !scene.section &&
        clearDial();
      const faceView = stableFace ? [w, h, ...view.vp].join('|') : null;
      if (faceView && faceView === dialView && lastData === scene.data) moving = false;
      const holdDial = stableFace && !moving;
      // At 12x or more the miniature can skip several seconds per frame.
      // Sample distant leaves and curtains with the minute's sunlight on
      // software WebGL. Normal-speed gusts still use the live cloth clock.
      const breeze =
        software && plan && moving && scene.fastWalk && !scene.reduced
          ? { ...scene, breezeTime: (scene.at ?? 0) * 60 }
          : scene;
      const wind = flexible && S.HomeBreeze.sample(breeze);
      const stillMap =
        software &&
        moving &&
        plan &&
        (!wind?.gain || scene.fastWalk || scene.reduced) &&
        (scene.walking || scene.target || scene.pivot) &&
        motion &&
        gbuffer &&
        ready &&
        !loading &&
        !scene.cabinet &&
        !scene.airField &&
        !scene.section &&
        !scene.action &&
        !scene.reach &&
        !scene.wrist &&
        !scene.portrait &&
        !scene.strideStudy &&
        !scene.sway;
      const roomBudget = queue?.pixels() ?? 2250000;
      const pixelsAvailable = software
        ? pixelBudget(roomBudget, scene, moving, stillMap)
        : moving ? 1572864 : 2250000;
      const factor = Math.min(root.devicePixelRatio || 1, Math.sqrt(pixelsAvailable / (w * h)));
      const width = Math.max(1, Math.round(w * factor)),
        height = Math.max(1, Math.round(h * factor));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const climate = [
        scene.temperature,
        scene.humidity,
        scene.air,
        lights,
        scene.cleaner?.indoor?.toFixed(1),
        scene.cleaner?.cadr,
        scene.cleaner?.ahead,
        scene.cleaner?.range,
      ].join('/');
      const layer = scene.section
        ? [
            scene.section?.mode,
            scene.section?.selected,
            scene.section?.solo,
            scene.section?.peel,
            // Camera, body clocks and garment can all stay unchanged
            // while an anatomical plane moves through the same organ.
            scene.section?.cutaway?.frame.clip,
            scene.section?.opening,
            scene.section?.refined,
            scene.section?.contrast,
            scene.section?.ribs,
            scene.section?.muscle,
            scene.section?.side,
            scene.section?.extended,
            scene.section?.pump,
            scene.section?.air,
            scene.section?.transit,
            scene.section?.intake,
            scene.section?.gastric?.key,
            scene.section?.volume,
            scene.section?.trace,
            scene.section?.swallow,
          ].join('|')
        : null;
      const stamp = [
        wind?.key,
        w,
        h,
        width,
        height,
        ready,
        glossReady,
        minute,
        scene.wrist ? null : Math.round(scene.data?.hr?.[scene.at]),
        scene.night?.pulse,
        scene.night?.flash,
        sunKey,
        share,
        climate,
        wet,
        film?.depth,
        film?.input,
        film?.drained,
        film?.runoff,
        scene.foreheadLine,
        scene.foreheadB?.depth,
        scene.foreheadB?.input,
        scene.foreheadB?.drained,
        scene.foreheadB?.runoff,
        waterScale,
        scene.portrait?.shirt,
        scene.portrait?.autoFocus,
        scene.portrait?.snack,
        scene.portrait?.panel,
        holdDial ? 'face' : scene.wrist?.token,
        scene.wrist?.progress,
        scene.wrist?.wave,
        pupil,
        sky,
        scene.opening,
        dew,
        moving ? scene.wipeMask?.token : null,
        scene.airField?.stamp,
        scene.reach?.level,
        scene.cabinet,
        !!scene.section,
        !!scene.section?.rig,
        moving,
        plan,
        view.body,
        view.ownBody,
        ...p,
        scene.heading,
        animateBody ? scene.motion?.lid : 0,
        animateBody ? scene.motion?.look : 0,
        animateBody ? scene.motion?.volume : 0,
        animateBody ? scene.sway?.seconds : 0,
        animateBody ? scene.sway?.condition : '',
        animateBody ? scene.sway?.profile : '',
        scene.strideStudy?.id,
        scene.strideStudy?.f,
        scene.phase,
        scene.walking,
        scene.direction?.right,
        scene.direction?.forward,
        scene.guide?.beat,
        scene.pivot?.elapsed,
        scene.action?.kind,
        scene.action?.awake,
        scene.action?.transfer,
        scene.action?.facing,
        scene.action?.id,
        scene.action?.rpm,
        scene.action?.pedalTurn,
        scene.action?.water,
        scene.action?.food,
        scene.action?.foods,
        scene.action?.phase,
        scene.action?.typing?.phrase ?? scene.action?.typing?.text,
        scene.action?.typing?.pace,
        scene.action?.hold,
        scene.action?.served,
        scene.leftover?.key,
        scene.dishes?.map((p) => [p.at, p.food, p.left]),
        scene.action?.plateFood,
        scene.action?.washingAt,
        S.HomeHobRender?.key(scene.pot),
        scene.action?.plate?.count,
        scene.action?.plate?.offset,
        scene.action?.plate?.portions,
        scene.action?.plate?.heat?.start.temp,
        scene.trayPlate?.count,
        scene.tray,
        highlight,
        ...view.vp,
      ].join('|');
      const hold =
        software && !moving && scene.section && view.body && !plan && !scene.cabinet && !sectionFailed;
      // The last forward pass left the main visible index stream in
      // staticBatch. Replay the foreground at all samples, preserving
      // occlusion from hands, dishes, the window and the bicycle.
      function foregroundSurfaces() {
        staticBatch.draw();
        strips?.draw();
        cushion?.draw();
        if (!scene.action?.plate?.portions) cutlery.draw();
        if (position != null) slider.draw();
        if (scene.action?.kind !== 'ergometer') restCranks.draw();
        keys.draw();
        blanket(scene, view);
        actor.draw();
      }
      shirtFrame = scene.portrait?.shirt ? { vp: view.vp, draw: foregroundSurfaces } : null;
      function foreground() {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(depthPass.p);
        gl.uniformMatrix4fv(depthPass.u.uVP, false, view.vp);
        gl.colorMask(false, false, false, false);
        foregroundSurfaces();
        gl.colorMask(true, true, true, true);
      }
      function overlay(offscreen) {
        if (section && scene.section && view.body && !sectionFailed) {
          function restore() {
            if (offscreen) motion(width, height);
            else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          }
          // Compile only on the first request. If this optional target is
          // unavailable, retain the room and the separate organ inspector.
          try {
            anatomy ??= S.HomeSectionGL.create({ gl, program, target, release, software });
            sectionFailed = !anatomy.draw(
              view,
              scene.section,
              section,
              width,
              height,
              moving,
              actor,
              restore,
            );
          } catch (error) {
            sectionFailed = true;
            restore();
            gl.viewport(0, 0, width, height);
            gl.depthMask(true);
            gl.disable(gl.SCISSOR_TEST);
            gl.colorMask(true, true, true, true);
            gl.disable(gl.BLEND);
            console.warn('Apartment anatomy unavailable', error);
          }
        }
      }
      if (previous === stamp && lastData === scene.data) {
        if (holdDial && lastDial !== scene.wrist.token) {
          if (dialView && dialBlocks?.length && roomImage) {
            // The camera, sunlight, pose, foreground and all program
            // uniforms are unchanged. Restore colour, reconstruct depth
            // at the canvas sample count, and shade just the actual fan.
            // The deep bezel can occlude the glass at grazing angles.
            updateWall(scene, climate);
            restoreRoom(width, height);
            foreground();
            gl.useProgram(room.p);
            gl.uniform1i(room.u.uRefreshDial, 1);
            actor.surface(dialBlocks);
            gl.uniform1i(room.u.uRefreshDial, 0);
            frames++;
            dialReuse++;
            return;
          }
        } else if (layer === lastLayer) {
          if (!scene.section?.hit) {
            if (scene.airField) scene.airField.drawn = !airFailed;
            if (!moving && windows.repaint(scene.wipeMask, scene.weatherTime || 0)) frames++;
            return;
          }
          if (hold && anatomy && section && tapDepth()) {
            function depth(x, y) {
              gl.bindFramebuffer(gl.FRAMEBUFFER, tile);
              gl.viewport(-x, -y, width, height);
              foreground();
            }
            const restore = () => gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            if (anatomy.draw(view, scene.section, section, width, height, false, actor, restore, depth))
              return;
          }
        } else if (hold && anatomy && section && roomImage) {
          lastLayer = layer;
          restoreRoom(width, height);
          reusedRoom++;
          foreground();
          overlay(false);
          windows.finish(scene.weatherTime || 0);
          frames++;
          return;
        }
      }
      dialView = null;
      lastLayer = layer;
      // A regular moving tap bypasses the organ motion cache. Repaint
      // the following frame even when the tap did not change selection.
      previous = scene.section?.hit && !hold ? null : stamp;
      lastData = scene.data;
      updateMonitor(scene);
      updateWall(scene, climate, holdDial);
      const cycling = scene.action?.kind === 'ergometer';
      const full = {
        ...scene,
        coarse: software && moving,
        detail: !!view.detail,
        plan: true,
        heading: plan || scene.follow || scene.walking || scene.pivot ? scene.heading : scene.yaw,
      };
      const placement = S.HomeActor.floorPose(full);
      const { center } = placement;
      const soles = S.HomeActor.soles(placement);
      const lightVP = sunView(center, ray);
      const roomVP = roomView(ray);
      // Like the moving figure, the inner sliding frame casts direct
      // shadows independently of the static room and its diffuse bake.
      setPanel(scene.opening);
      if (!scene.cabinet) cast(full, center);
      if (flexible?.pose(wind)) strips.update(flexible.geometry.vertices);
      if (day[1] > 0.002) projectSun(sunKey, roomVP, lightVP, scene.cabinet, wind);
      const movingSun = day[1] > 0.002 && (wind?.gain || pads?.key()) && stripMap;
      function pass(lens, shape, x, y, plane, frame, bank, defer = false, edges = null) {
        gl.viewport(0, 0, x, y);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        function bind({ p: prog, u }) {
          gl.useProgram(prog);
          gl.uniform3fv(u.uEye, lens.eye);
          gl.uniform3fv(u.uLight, day);
          gl.uniform3fv(u.uBeam, ray);
          gl.uniform1f(u.uWeather, sky);
          if (u.uHomeShare) gl.uniform1f(u.uHomeShare, share);
          gl.uniform1f(u.uMap, plan ? (S.HomeMap.showDeck(scene) ? 2 : 1) : 0);
          gl.uniform2f(u.uResolution, x, y);
          gl.uniform1i(u.grain, 0);
        }
        const indices = visibility?.choose(
          lens,
          plan,
          moving,
          Math.max(0, -plane),
          frame,
          bank,
          S.HomeMap.showDeck(scene),
        );
        submitted += indices ? indices.length / 3 + looseCount : triangles;
        let props;
        function draw(reuse = false) {
          staticBatch.draw(reuse && indices?.length ? undefined : indices);
          strips?.draw();
          cushion?.draw();
          if (!scene.action?.plate?.portions) cutlery.draw();
          if (position != null && !scene.cabinet && !plan) {
            const V = S.HomeVisibility;
            if (!V.outside(panelBounds, V.planes(lens.vp, frame))) slider.draw();
          }
          if (!cycling) restCranks.draw();
          keys.draw();
          blanket(scene, lens, frame);
          if (scene.cabinet) drawCabinet(scene.cabinet);
          else if (plane < 0 || bank) {
            const V = S.HomeVisibility;
            if (!bodyBox || !V.outside(bodyBox, V.planes(lens.vp, frame))) actor.draw();
          } else if (plan || view.body) actor.draw();
          else if (view.ownBody) actor.surface(bodyBelowNeck);
          else if (
            scene.action ||
            scene.tray ||
            scene.reach ||
            scene.leftover ||
            scene.dishes?.length ||
            scene.pot
          ) {
            if (!props) {
              props = S.HomeActor.build({ ...scene, coarse: full.coarse });
              if (cycling) props.push(...S.HomeActor.crank(scene.action));
              if (props.length) firstPerson.upload(M.arrays(props), gl.DYNAMIC_DRAW);
            }
            if (props.length) firstPerson.draw();
          }
        }
        // Only the main lens has a corresponding screen-space contact map.
        const visibleContacts = lens === view && ready && contact?.render(lens, scene, x, y, moving, draw);
        // Give the software rasterizer the exact front depth of every
        // sample before running the forward shader, including MSAA edges.
        // The pantry removes a wall in its vertex program so it cannot
        // share the ordinary building caster here.
        if (software && !defer && visibleContacts && !scene.cabinet) {
          gl.useProgram(depthPass.p);
          gl.uniformMatrix4fv(depthPass.u.uVP, false, lens.vp);
          gl.colorMask(false, false, false, false);
          draw(true);
          gl.colorMask(true, true, true, true);
        }
        bind(shape);
        const { u } = shape;
        if (u.uMacro) gl.uniform1i(u.uMacro, Number(lens === view && !!scene.portrait?.snack));
        if (u.uNearField) {
          // The fourth deferred texture also occupies unit 15. Unit
          // 7 is free in the full-screen pass (no 3D vertex sampler).
          if (defer && visibleContacts) contact.bind(7);
          gl.uniform1i(u.uNearField, visibleContacts ? (defer ? 7 : 15) : 0);
          gl.uniform1f(u.uOcclude, visibleContacts ? 1 : 0);
        }
        gl.uniform1i(u.baked, 1);
        gl.uniform1i(u.uField, 7);
        if (u.uGloss) {
          gl.uniform1i(u.uGloss, 12);
          gl.uniform3fv(u['uProbe[0]'], origins);
          gl.uniform1f(u.uSpan, glossReady ? glossy.size / pitch : 0);
        }
        if (u['uCapsule[0]']) gl.uniform4fv(u['uCapsule[0]'], occlusion);
        if (u.uSteam) {
          const pot = scene.pot;
          const covered = !!pot?.pot.cover;
          const strength = pot?.phase === 'simmer' ? (covered ? 0.53 : 1) : 0;
          const height = covered
            ? 0.1246
            : pot?.solid === undefined
              ? 0
              : 0.009 + ((pot.solid + pot.water) * 1e-6) / (Math.PI * S.HomeMap.hob.r ** 2);
          if (scene.action?.plate?.heat) {
            const d = S.HomeKitchen.describe(scene.action);
            const steam = S.HomeNoodles.mist(d);
            gl.uniform4f(u.uSteam, steam.strength, steam.time, -1, d.fill.y);
          } else gl.uniform4f(u.uSteam, strength, pot?.time || 0, +covered, height);
        }
        if (u.uRinse)
          gl.uniform1f(u.uRinse, scene.action?.kind === 'dishes' ? Math.min(1, scene.action.phase * 20) : 0);
        if (u['uDishes[0]']) gl.uniform4fv(u['uDishes[0]'], shades);
        if (u['uFabric[0]']) gl.uniform4fv(u['uFabric[0]'], wet || dryFabric);
        if (u.uClothScale) gl.uniform1f(u.uClothScale, waterScale);
        if (u.uSweatLine) {
          skinWater(u.uSweatA, film);
          skinWater(u.uSweatB, scene.foreheadB);
          gl.uniform1f(u.uSweatLine, scene.foreheadLine ?? 1);
        }
        if (u.uShirtSelection) gl.uniform1i(u.uShirtSelection, 1 + (scene.portrait?.panel ?? -1));
        gl.uniform3fv(u.uOrigin, origin);
        gl.uniform3fv(u.uGridScale, gridScale);
        gl.uniform3fv(u.uInset, cell);
        gl.uniform1i(u.monitor, 2);
        if (u.uNightClock) gl.uniform1i(u.uNightClock, Math.floor(scene.minute || 0) % 1440);
        if (u.uNightPulse) gl.uniform2f(u.uNightPulse, scene.night?.pulse || 0, scene.night?.flash || 0);
        gl.uniform1i(u.uRoom, 6);
        gl.uniform1i(u.uReflection, plane > 0 ? 3 : 0);
        gl.uniform1f(u.uMirror, plane);
        gl.uniform1f(u.uPupil, pupil);
        if (u.uHead) gl.uniformMatrix4fv(u.uHead, false, headFrame);
        if (bank?.axis === 1) gl.uniform3f(u.uWindow, 1, 0, 0);
        else if (bank) {
          const side = bank.exterior ? -1 : 1;
          gl.uniform3f(u.uWindow, side * +(bank.axis === 0), side * +(bank.axis === 2), -side * bank.at);
        } else gl.uniform3f(u.uWindow, 0, 0, 0);
        gl.uniform1f(u.uReady, ready ? 1 : 0);
        gl.uniformMatrix4fv(u.uVP, false, lens.vp);
        gl.uniform2fv(u.uFeet, center);
        gl.uniform3fv(u['uSoles[0]'], soles);
        gl.uniform1i(u.uCaster, 4);
        gl.uniform1i(u.uBuilding, building ? 13 : 4);
        if (movingSun) stripMap.attach();
        gl.uniform1i(u.uStrips, movingSun ? 9 : 4);
        gl.uniform1f(u.uStripSize, movingSun ? stripSize : 0);
        gl.uniform1f(u.uSunSize, building ? depthSize : 0);
        gl.uniformMatrix4fv(u.uRoomVP, false, roomVP);
        gl.uniform1f(u.uPantry, scene.cabinet || 0);
        gl.uniform1f(u.uShadow, shadows && !scene.cabinet ? 1 : 0);
        gl.uniformMatrix4fv(u.uSunVP, false, lightVP);
        gl.uniform4fv(u.uUse, highlight || [0, 0, 0, 0]);
        if (defer) gbuffer.begin(lens, scene, shape);
        draw(visibleContacts);
        if (defer) gbuffer.resolve(shape);
        if (edges) {
          // Use exactly the visible indices and prop geometry submitted
          // above, including in first person. Draw sky into uncovered
          // samples afterwards, with the regular depth test.
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          bind(edges);
          gl.uniformMatrix4fv(edges.u.uVP, false, lens.vp);
          gl.uniform1i(edges.u.uWorldZ, 10);
          gl.uniform1i(edges.u.uColourType, 15);
          gl.uniform1i(edges.u.uFrame, 5);
          gl.uniform1i(edges.u.uField, 7);
          draw(true);
          coverageFrames++;
        }
        bind(backdrop);
        gl.uniformMatrix4fv(backdrop.u.uInv, false, lens.inv);
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        return !!visibleContacts;
      }
      submitted = 0;
      let plane = pane?.plane ?? 0;
      if (plane) {
        const down = Math.min(0.64, Math.sqrt((moving && software ? 46500 : 400000) / (width * height)));
        const mw = Math.max(1, Math.round(width * down)),
          mh = Math.max(1, Math.round(height * down));
        if (beginMirror(mw, mh)) {
          const { scissor, frame } = mirrorRect(pane.region, mw, mh);
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(...scissor);
          pass(reflectView(view, plane), moving ? fast : room, mw, mh, -plane, frame);
          gl.disable(gl.SCISSOR_TEST);
          reflections++;
        } else plane = 0;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      windows.prepare(
        view,
        scene,
        day,
        width,
        height,
        moving,
        (lens, x, y, clip, bank) => {
          pass(lens, moving ? fast : room, x, y, 0, clip, bank);
        },
        dew,
      );
      quick = !!(software && moving);
      // Precipitation on visible glass has its own retained colour pass.
      const wetGlass =
        (dew || scene.sky === 'rain' || scene.sky === 'snow') &&
        (windows.info().windows || windows.info().streetWeather);
      const focus = !!(
        // The preview is already pixel-limited. Keep the focus plane
        // attached to the bite or face when movement changes the pass.
        (scene.portrait?.snack || scene.portrait?.autoFocus) &&
        !plan &&
        view.body &&
        !scene.section &&
        !scene.cabinet &&
        view.target &&
        !wetGlass &&
        optics()
      );
      // Bound the float targets at rest. Small views and tools with
      // dedicated colour/depth passes keep native forward rendering.
      const pixels = width * height;
      const detail = !quick && gbuffer && pixels <= 1400000;
      const wide =
        detail &&
        motion &&
        pixels >= 250000 &&
        !wetGlass &&
        !scene.wrist &&
        !scene.section &&
        !scene.cabinet &&
        (!scene.portrait || scene.portrait.eye) &&
        !plan &&
        coverage();
      const shader = quick ? gbuffer?.shade : detail && (focus || hold || wide) && gbuffer.still();
      const prepared = shader && gbuffer.prepare(width, height);
      const offscreen = (quick || prepared) && motion?.(width, height);
      const deferred = !!(prepared && (!wide || offscreen));
      const edges = deferred && wide;
      const key =
        stillMap && offscreen && deferred
          ? [
              width,
              height,
              glossReady,
              minute,
              scene.at,
              sunKey,
              share,
              climate,
              sky,
              scene.opening,
              wind?.key,
              dew,
              scene.wipeMask?.token,
              scene.leftover?.key,
              scene.dishes?.map((p) => [p.at, p.food, p.left]),
              S.HomeHobRender?.key(scene.pot),
              screenToken,
              capToken,
              lastDial,
              scene.weatherTime,
              scene.curtains,
              S.HomeMap.showDeck(scene),
              highlight,
              ...view.vp,
            ].join('|')
          : null;
      const cropped = reusePlan(key, view, width, height, scene.data, center, ray, shadows && day[1] > 0.002);
      let depth;
      try {
        depth = pass(
          view,
          deferred ? shader : quick ? fast : room,
          width,
          height,
          plane,
          undefined,
          undefined,
          deferred,
          edges,
        );
      } finally {
        if (cropped) gl.disable(gl.SCISSOR_TEST);
      }
      // Visible panes and mirrors own other views of the arm. Leave the
      // original draw intact when even one reflection may change.
      if (holdDial && dialBlocks?.length && windows.info().windows === 0) dialView = faceView;
      if (hold || dialView) {
        // Use the same resolved, antialiased RGB for the first blend
        // and subsequent blends. Otherwise partial coverage on a sleeve
        // mixes different room samples when the selection changes.
        rememberRoom(width, height);
        // For an anatomy still, shade the visible room once but rebuild
        // depth on the destination multisample grid. Picks, occlusion
        // and cached recolouring must all use the same foreground.
        if (deferred) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        restoreRoom(width, height, deferred);
        if (deferred) {
          // Start the first overlay from the same resolved RGB8 bytes
          // as every subsequent layer change, even at covered edges.
          rememberRoom(width, height);
          restoreRoom(width, height);
          foreground();
        }
      }
      if (scene.airField && plan && !airFailed) {
        try {
          drawAir ??= S.HomeAirVolume.create({ gl, program, release, software });
          drawAir(view, scene.airField);
        } catch (error) {
          airFailed = true;
          gl.disable(gl.BLEND);
          gl.depthMask(true);
          gl.enable(gl.DEPTH_TEST);
          console.warn('Room field is using the plan surface', error);
        }
      }
      overlay(offscreen && !hold);
      windows.finish(scene.weatherTime || 0, !moving && depth && contact?.surface);
      // Limit stair steps while scrubbing the small software target. Do
      // not filter its ID pass or the full-resolution settled atlas.
      if (focus && (deferred || depth)) displayFocus(view, width, height, offscreen, deferred, moving);
      else if (offscreen && !hold && !edges) displayMotion(!!scene.section);
      frames++;
    }
    function present(view, scene, moving, target) {
      const before = frames,
        began = queue && performance.now();
      render(view, scene, moving, target);
      if (queue && before !== frames) queue.submit(quick, began);
    }
    return {
      render: present,
      preparing: () => software && loading > 0,
      pending: () => queue?.pending() ?? false,
      previewPending: () => queue?.settling() ?? false,
      retain,
      inspectPose,
      wristAt: (view, x, y) => S.HomeWatchRig.standbyHit(view, standbyFace, x, y),
      standingAt: (view, x, y) => S.HomeBalance.hit(view, x, y, occlusion),
      shirtAt,
      animateWeather: windows.animate,
      glassProbe: windows.glassProbe,
      rig,
      software,
      info: () => ({
        ready,
        ...windows.info(),
        frames,
        shadows,
        sunMaps: maps,
        stripMaps,
        cushion: pads?.peaks(),
        sunSize: building ? depthSize : 0,
        probes,
        glossy: glossReady ? glossy.positions.length : 0,
        uploads,
        reflections,
        triangles,
        quick,
        reusedRoom,
        planHits,
        planFraction,
        returns,
        contourReady: !!smoothCopy,
        coverageFrames,
        dialReuse,
        roomBudget: queue?.pixels() ?? 2250000,
        deferredFrames: gbuffer?.frames() ?? 0,
        deferredStills: gbuffer?.stills() ?? 0,
        focusedFrames,
        contact: contact?.info(),
        section: sectionFailed ? false : anatomy?.info(),
        submitted,
        software,
        code: spec.code,
      }),
      dispose() {
        live = false;
        queue?.clear();
        windows.dispose();
        for (const f of release) f();
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
  }
  S.HomeRender = Object.freeze({
    frameFence,
    pixelBudget,
    create,
    camera,
    lighting,
    reflectView,
    mirrorPlane,
    mirrorRegion,
    mirrorRect,
    sunView,
    roomView,
  });
})(globalThis);
