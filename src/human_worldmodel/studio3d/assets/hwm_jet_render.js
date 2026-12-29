/* Matched orthographic cameras for tract, paired outlets and an opened
 * ureter. Coordinates are millimetres. Lighting and dye are illustrations. */
(function (S) {
  'use strict';
  const V = S.Math.Vec3,
    B = S.Body,
    { min, max, sin, cos } = Math;
  const palette = [
    [69, 120, 184],
    [174, 58, 51],
    [242, 167, 117],
    [206, 58, 45],
    [190, 85, 78],
    [232, 146, 108],
    [191, 79, 75],
    [253, 190, 144],
    [174, 68, 56],
    [28, 146, 167],
    [226, 252, 243],
    [249, 164, 122],
    [66, 24, 35],
    [221, 128, 85],
  ];
  const dye = (row, sugar) =>
    sugar ? [255, 192, 90] : row.side === 'left' ? [61, 222, 209] : [102, 182, 255];
  function home(mode) {
    const yaw = mode === 'tube' ? 0.18 : mode === 'outlet' ? 0.032 : 0.13;
    return { mode, yaw, pitch: mode === 'outlet' ? 0.36 : 0.05, x: 0, y: 0, zoom: 1 };
  }
  function camera(scene, w, h, view, side, u) {
    const { mode, yaw, pitch, x, y, zoom } = view;
    const { center, size } = scene.state;
    let aim = [0, 1000, 0],
      width = 214,
      height = 458;
    if (mode === 'outlet') {
      aim = view.match?.center ?? center;
      width = view.match?.width ?? size[0] * 1.18;
      height = view.match?.height ?? size[1] * 1.34;
    } else if (mode === 'kidney') {
      aim = [0, 1105, 0];
      width = 206;
      height = 165;
    } else if (mode === 'tube') {
      aim = scene[side].locate(u).p;
      width = 14;
      height = 32;
    }
    const scale = min(w / width, h / height) * zoom;
    const a = cos(yaw),
      b = sin(yaw),
      p = cos(pitch),
      q = sin(pitch);
    let right = [a, 0, -b],
      up = [-b * q, p, -a * q],
      front = [b * p, q, a * p];
    if (mode === 'tube') {
      const { b: axis, t, c } = scene[side].section(u);
      const turn = (v) => v.map((_, i) => axis[i] * v[0] - t[i] * v[1] + c[i] * v[2]);
      right = turn(right);
      up = turn(up);
      front = turn(front);
    }
    aim = V.scaleAndAdd(V.scaleAndAdd(aim, right, -x, []), up, -y, []);
    function project(point) {
      const d = V.sub(point, aim, []);
      return [w * 0.5 + scale * V.dot(d, right), h * 0.5 - scale * V.dot(d, up), V.dot(d, front)];
    }
    return { mode, w, h, scale, aim, right, up, front, project };
  }
  const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 n;
layout(location=2) in vec3 info;
uniform mat3 turn;
uniform vec3 center;
uniform vec2 ratio;
out vec3 normal;
out vec3 xyz;
out vec3 light;
void main(){
  normal=turn*n;
  xyz=pos;
  light=info;
  vec3 s=turn*(pos-center);
  gl_Position=vec4(s.xy*ratio,-s.z/750.,1.);
}`;
  const fragment = `#version 300 es
precision highp float;
in vec3 normal;
in vec3 xyz;
in vec3 light;
uniform vec3 tint;
uniform vec3 dyeColor;
uniform int region;
out vec4 outColor;
float hash(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.zyx+31.32);
  return fract((p.x+p.y)*p.z);
}
float grain(vec3 p){
  vec3 a=floor(p),v=fract(p);
  v=v*v*(3.-2.*v);
  vec3 i=vec3(1,0,0),j=i.yxz,k=i.yzx;
  return mix(
    mix(mix(hash(a),hash(a+i),v.x),mix(hash(a+j),hash(a+i+j),v.x),v.y),
    mix(mix(hash(a+k),hash(a+i+k),v.x),mix(hash(a+j+k),hash(a+i+j+k),v.x),v.y),v.z);
}
void main(){
  if(light.z<0.)discard;
  vec3 n=normal/max(length(normal),.0001);
  if(n.z<0.)n=-n;
  vec3 point=xyz-vec3(0,900,0);
  float broad=grain(point*.34);
  float pore=grain(point*2.4);
  float high=grain(point*vec3(6.,2.,6.));
  float bands=sin(point.y*1.74+point.z*1.1+5.*broad+1.3*pore);
  bool fluid=region==9||region==10;
  bool wall=region==4||region==6||region==8;
  bool smoothTube=region==2||region==8||region==13;
  float textureLight=1.+.105*(broad-.5)+.075*(pore-.5);
  vec3 color=tint;
  if(wall||region==1){
    float vein=abs(grain(point*.142+.5*broad)-.5);
    float crease=1.-smoothstep(.004,.025,vein);
    color=mix(color,vec3(.53,.084,.073),crease*(.09+.24*pore));
    textureLight+=(wall?.051:.027)*bands+.05*(high-.5);
  }
  if(smoothTube) textureLight+=.052*sin(dot(point.xz,vec2(7.,4.))+broad*3.);
  if(!fluid){
    n=normalize(n+vec3(pore-.5,high-.5,0.)*(wall?.22:.092));
    color*=textureLight;
  }
  if(region==9)color=mix(vec3(.125,.40,.51),dyeColor,light.y);
  if(region==2||region==13)color=mix(color,dyeColor,light.y);
  vec3 key=normalize(vec3(-.59,.69,.60));
  float shade=max(0.,dot(key,n)*.72+.28);
  float rim=pow(1.-clamp(n.z,0.,1.),2.5);
  float edge=pow(max(0.,dot(n,normalize(vec3(.9,.47,.28)))),6.);
  float gloss=max(dot(n,normalize(key+vec3(0,0,1))),0.);
  float hot=pow(gloss,fluid?50.:32.)*(fluid?.89:.29)+.082*pow(gloss,8.);
  vec3 rgb=color*(vec3(.44,.29,.30)+vec3(.76,.84,.84)*shade)*(.39+.61*light.x);
  rgb+=rim*vec3(.21,.12,.12)+edge*vec3(.24,.28,.32)+hot*vec3(1.,.92,.87);
  if(region==2||region==13)rgb+=light.y*dyeColor*.37;
  if(fluid)rgb+=.18*color+.15*rim;
  outColor=vec4(rgb,1.);
}`;
  function hardware(gl) {
    const program = B.material(gl, vertex, fragment),
      vao = gl.createVertexArray();
    const vertices = gl.createBuffer(),
      faces = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
    for (let j = 0; j < 3; j++) {
      gl.enableVertexAttribArray(j);
      gl.vertexAttribPointer(j, 3, gl.FLOAT, false, 36, 12 * j);
    }
    gl.enable(gl.DEPTH_TEST);
    let v = new Float32Array(0),
      indices = new Uint32Array(0);
    const rgb = (color) => color.map((x) => x / 255);
    function draw(rows, cam, sugar) {
      const { w, h, right: r, up: g, front: b, scale } = cam;
      let size = 0,
        ints = 0;
      for (const row of rows) {
        size += row.xyz.length * 3;
        ints += row.faces.length;
      }
      if (v.length < size) v = new Float32Array(Math.ceil(size * 1.15));
      if (indices.length < ints) indices = new Uint32Array(Math.ceil(ints * 1.15));
      let o = 0,
        next = 0;
      for (const { xyz, normal, light, pulse, cut, reverse, faces } of rows) {
        const sign = reverse ? -1 : 1,
          base = o / 9;
        for (let i = 0, j = 0; i < xyz.length; i += 3, j++, o += 9) {
          v[o] = xyz[i];
          v[o + 1] = xyz[i + 1];
          v[o + 2] = xyz[i + 2];
          v[o + 3] = normal[i] * sign;
          v[o + 4] = normal[i + 1] * sign;
          v[o + 5] = normal[i + 2] * sign;
          v[o + 6] = light?.[j] ?? 1;
          v[o + 7] = pulse?.[j] ?? 0;
          v[o + 8] = cut?.[j] ?? 1;
        }
        for (let i = 0; i < faces.length; i++) indices[next++] = base + faces[i];
      }
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program.program);
      gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW, 0, size);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW, 0, ints);
      gl.uniformMatrix3fv(program.turn, false, [r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]]);
      gl.uniform3fv(program.center, cam.aim);
      gl.uniform2f(program.ratio, (2 * scale) / w, (2 * scale) / h);
      let offset = 0;
      for (const row of rows) {
        gl.uniform3fv(program.tint, rgb(row.tint ?? palette[row.kind]));
        gl.uniform3fv(program.dyeColor, rgb(dye(row, sugar)));
        gl.uniform1i(program.region, row.kind);
        gl.drawElements(gl.TRIANGLES, row.faces.length, gl.UNSIGNED_INT, offset);
        offset += row.faces.length * 4;
      }
    }
    return {
      draw,
      dispose() {
        gl.deleteBuffer(vertices);
        gl.deleteBuffer(faces);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program.program);
      },
    };
  }

  // Compare the actual camera basis. A tracked section can advance
  // while the user's orbit, pan and magnification stay unchanged.
  function sameCamera(a, b) {
    return (
      a.w === b.w &&
      a.h === b.h &&
      a.scale === b.scale &&
      ['aim', 'right', 'up', 'front'].every((k) => a[k].every((x, i) => x === b[k][i]))
    );
  }
  function software(ctx) {
    let backdrop;
    let image,
      buf,
      points = new Float32Array(0);
    const tags = [];
    function draw(rows, cam, sugar, moving) {
      const { w, h, aim, right: r, up: g, front: b, scale } = cam;
      if (image?.width !== w || image?.height !== h) {
        image = ctx.createImageData(w, h);
        buf = { depth: new Float32Array(w * h), ids: new Uint16Array(w * h), rgba: image.data };
      }
      // Only the prefix of stationary atlas surfaces can be reused.
      // Keep depth and IDs as well as colour so a moving duct can cross
      // in front of a vessel or disappear behind it. Never cache the
      // finished contact shadows, which depend on the moving surface.
      let countFixed = 0;
      if (moving) while (rows[countFixed]?.stable) countFixed++;
      const restore =
        countFixed > 0 &&
        backdrop?.rows.length === countFixed &&
        sameCamera(cam, backdrop.cam) &&
        backdrop.rows.every((r, i) => r === rows[i]);
      if (restore) {
        buf.rgba.set(backdrop.rgba);
        buf.depth.set(backdrop.depth);
        buf.ids.set(backdrop.ids);
      } else {
        buf.rgba.fill(0);
        buf.ids.fill(0);
        if (!countFixed) backdrop = null;
      }
      for (let index = restore ? countFixed : 0; index < rows.length; index++) {
        const row = rows[index];
        const { xyz, normal, faces, cut, pulse, light, id, kind } = row;
        const fluid = kind === 9 || kind === 10;
        const tint = row.tint ?? palette[kind],
          d = dye(row, sugar);
        const count = xyz.length / 3;
        if (points.length < count * 8) points = new Float32Array(count * 8);
        let ids = tags[id];
        if (!ids || ids.length < count * 12) {
          tags[id] = ids = new Uint16Array(count * 12);
          for (let k = 10; k < ids.length; k += 12) ids[k] = id;
        }
        for (let i = 0, j = 0, o = 0; i < xyz.length; i += 3, j++, o += 8) {
          const x = xyz[i] - aim[0],
            y = xyz[i + 1] - aim[1],
            z = xyz[i + 2] - aim[2];
          const dx = normal[i],
            dy = normal[i + 1],
            dz = normal[i + 2];
          points[o] = w * 0.5 + scale * (r[0] * x + r[1] * y + r[2] * z);
          points[o + 1] = h * 0.5 - scale * (g[0] * x + g[1] * y + g[2] * z);
          points[o + 2] = b[0] * x + b[1] * y + b[2] * z;
          const facing = b[0] * dx + b[1] * dy + b[2] * dz;
          const side = facing < 0 ? -1 : 1;
          const nx = side * (r[0] * dx + r[1] * dy + r[2] * dz),
            ny = side * (g[0] * dx + g[1] * dy + g[2] * dz),
            nz = min(1, Math.abs(facing));
          const lit = max(0, 0.28 + 0.72 * (-0.543 * nx + 0.634 * ny + 0.551 * nz));
          const rim = (1 - nz) ** 2.5;
          const edge = max(0, 0.859 * nx + 0.446 * ny + 0.266 * nz) ** 6;
          const glare = max(0, -0.308 * nx + 0.36 * ny + 0.88 * nz);
          const hot = glare ** (fluid ? 50 : 32) * (fluid ? 225 : 73) + 19 * glare ** 8;
          const ao = 0.39 + 0.61 * (light?.[j] ?? 1),
            strength = pulse?.[j] ?? 0;
          const shift = kind === 2 || kind === 13 || kind === 9 ? strength : 0;
          const wet = fluid ? 0.18 : 0;
          const gloss = fluid ? rim * 38 : 0;
          const mark = kind === 2 || kind === 13 ? strength * 0.37 : 0;
          const first = kind === 9 ? 32 : tint[0],
            second = kind === 9 ? 102 : tint[1],
            third = kind === 9 ? 130 : tint[2];
          const gain = (0.29 + 0.84 * lit) * ao + wet;
          points[o + 3] =
            (first + (d[0] - first) * shift) * ((0.44 + 0.76 * lit) * ao + wet) +
            54 * rim +
            61 * edge +
            hot +
            gloss +
            d[0] * mark;
          points[o + 4] =
            (second + (d[1] - second) * shift) * gain +
            31 * rim +
            71 * edge +
            hot * 0.92 +
            gloss +
            d[1] * mark;
          points[o + 5] =
            (third + (d[2] - third) * shift) * (gain + 0.01 * ao) +
            31 * rim +
            82 * edge +
            hot * 0.87 +
            gloss +
            d[2] * mark;
          points[o + 6] = 1;
          points[o + 7] = cut?.[j] ?? 1;
        }
        B.rasterize({ vertices: ids, indices: faces }, points, w, h, buf, false);
        if (index + 1 === countFixed) {
          if (backdrop?.ids.length !== buf.ids.length) {
            backdrop = { rgba: buf.rgba.slice(), ids: buf.ids.slice(), depth: buf.depth.slice() };
          } else {
            backdrop.rgba.set(buf.rgba);
            backdrop.ids.set(buf.ids);
            backdrop.depth.set(buf.depth);
          }
          backdrop.cam = cam;
          backdrop.rows = rows.slice(0, countFixed);
        }
      }
      if (!moving) finish(buf, cam);
      ctx.putImageData(image, 0, 0);
    }
    return {
      draw,
      dispose() {
        buf = image = backdrop = null;
      },
    };
  }
  // Contact darkening in millimetres. Keep the tissue grain fixed to the
  // mesh, including when the viewer orbits past the midline.
  function finish({ depth, rgba, ids }, { w, h, aim, right: r, up: g, front: b, scale }) {
    const step = max(1, min(17, Math.round(1.8 * scale)));
    const offsets = [
      step,
      -step,
      step * w,
      -step * w,
      step * (w - 1),
      step * (1 - w),
      step * (w + 1),
      -step * (w + 1),
    ];
    const R = step / scale;
    for (let y = 0, i = 0; y < h; y++) {
      const gy = (h * 0.5 - y) / scale;
      for (let x = 0; x < w; x++, i++) {
        if (!ids[i]) continue;
        const d = depth[i],
          rx = (x - w * 0.5) / scale;
        let cover = 0;
        if (x >= step && x < w - step && y >= step && y < h - step) {
          for (let k = 0; k < 8; k++) {
            const j = i + offsets[k],
              delta = depth[j] - d;
            if (ids[j] && delta > R * 0.55 && delta < 9 * R)
              cover += min(1, (delta / R - 0.55) * 0.78) * (1 - delta / (9 * R));
          }
        }
        const a = aim[0] + rx * r[0] + gy * g[0] + d * b[0],
          c = aim[1] + rx * r[1] + gy * g[1] + d * b[1],
          z = aim[2] + rx * r[2] + gy * g[2] + d * b[2];
        const wave = sin(0.87 * a + z * 0.72 + sin(c * 0.75));
        const grain = sin(a * 3.7 + c * 1.34 + z * 2.1 + wave * 7) * sin(c * 2.48 + wave) + 0.6 * wave;
        const value = 1 + grain * 0.047 - 0.053 * cover;
        const q = 4 * i;
        rgba[q] *= value;
        rgba[q + 1] *= value;
        rgba[q + 2] *= value;
      }
    }
  }
  function create(host, redraw) {
    let last,
      emulated = false,
      preview,
      draft,
      engine,
      canvas,
      backend = '',
      frames = 0,
      error = null,
      triangles = 0,
      dead = false;
    function attach(force) {
      last = null;
      draft?.dispose();
      preview = draft = null;
      emulated = false;
      canvas = document.createElement('canvas');
      host.replaceChildren(canvas);
      const gl =
        !force && canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true });
      if (gl) {
        try {
          engine = hardware(gl);
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          emulated =
            !!ext && /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
        } catch (e) {
          error = String(e.message || e);
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          return attach(true);
        }
        canvas.addEventListener(
          'webglcontextlost',
          (event) => {
            event.preventDefault();
            if (!dead) {
              attach(true);
              redraw();
            }
          },
          { once: true },
        );
      } else engine = software(canvas.getContext('2d'));
      backend = gl ? 'gl' : 'cpu';
      host.dataset.backend = backend;
    }
    function draw(
      scene,
      view,
      { side = 'left', u = 0.5, vessels = true, moving = false, capture = false } = {},
    ) {
      const w = host.clientWidth,
        h = host.clientHeight;
      if (dead || !w || !h) return;
      if (!engine) attach(false);
      // WebGL emulation pays for a full fragment shader in software.
      // Switch only while moving. Leave the antialiased GL canvas at its
      // still-image resolution so pause and export can reuse that context.
      const fast = emulated && moving && !capture;
      if (fast && !preview) {
        preview = document.createElement('canvas');
        draft = software(preview.getContext('2d'));
      }
      const surface = fast ? preview : canvas;
      if (surface !== host.firstElementChild) {
        host.replaceChildren(surface);
        host.dataset.backend = fast ? 'cpu' : backend;
        last = null;
      }
      const cpu = fast || backend === 'cpu';
      const budget = capture ? 2700000 : moving ? (cpu ? 138000 : 580000) : cpu ? 690000 : 1550000;
      const ratio = min(
        Math.sqrt(budget / (w * h)),
        capture ? 3 : moving ? 1 : cpu ? 1.5 : max(1.6, min(2, devicePixelRatio)),
        3300 / w,
        3300 / h,
      );
      const width = max(1, Math.round(w * ratio)),
        height = max(1, Math.round(h * ratio));
      const resized = surface.width !== width || surface.height !== height;
      if (surface.width !== width) surface.width = width;
      if (surface.height !== height) surface.height = height;
      const cam = camera(scene, width, height, view, side, u);
      const rows = scene.layers(view.mode, side, vessels);
      // Geometry changes independently of the clock and the HUD. In
      // particular the two resting ostia can be retained across a pause.
      const clean =
        !resized &&
        last &&
        last.sugar === scene.glucose &&
        last.moving === moving &&
        sameCamera(cam, last.cam) &&
        last.rows.length === rows.length &&
        rows.every((r, i) => r === last.rows[i]);
      if (!clean) {
        (fast ? draft : engine).draw(rows, cam, scene.glucose, moving);
        last = { cam, rows, sugar: scene.glucose, moving };
        frames++;
        triangles = rows.reduce((n, row) => n + row.faces.length / 3, 0);
      }
      return camera(scene, w, h, view, side, u);
    }
    return {
      draw,
      info: () => ({
        backend,
        frames,
        triangles,
        error,
        emulated,
        preview: !!preview && preview === host.firstElementChild,
      }),
      dispose() {
        dead = true;
        engine?.dispose();
        canvas?.remove();
        draft?.dispose();
        preview?.remove();
        draft = preview = last = engine = canvas = null;
      },
    };
  }
  S.JetRender = Object.freeze({ create, camera, home });
})(globalThis.HWMStudio);
