/* Orthographic micrographs with a common projection, physical scale,
 * depth compositing and a Canvas z-buffer fallback after context loss.
 * Each inset supplies its own materials, units and scene instances. */
(function (S) {
  'use strict';
  const { Vec3: V, clamp } = S.Math;
  const { min, max, cos, sin, hypot } = Math;
  function configure({
    views,
    fragment: shader,
    layers,
    color,
    pulmonaryRadius = 1,
    sharp = [],
    cacheStatic = false,
    focusDepth = {},
    framing,
    spheres = false,
  }) {
    const initial = (mode) => ({ mode, yaw: views[mode][4], pitch: views[mode][5], zoom: 1 });
    function camera(w, h, view) {
      const { mode, yaw, pitch, zoom, x = 0, y = 0 } = view;
      const frame = framing?.(view);
      const [center, span, minimum, z] = frame || views[mode];
      // Preserve a readable cut in the very shallow landscape phone pane.
      const wide = mode === 'vessel' ? clamp(w / h / 2.5, 1, 1.48) : 1;
      const scale = min((wide * h) / span, w / minimum) * zoom;
      const a = cos(yaw),
        b = sin(yaw),
        p = cos(pitch),
        q = sin(pitch);
      const right = [a, 0, -b],
        up = [-b * q, p, -a * q],
        front = [b * p, q, a * p];
      const aim = V.scaleAndAdd(V.scaleAndAdd(center, right, -x), up, -y);
      function project(pos) {
        const d = V.sub(pos, aim);
        return [w * 0.5 + scale * V.dot(d, right), h * 0.5 - scale * V.dot(d, up), V.dot(d, front)];
      }
      const cam = { w, h, aim, right, up, front, scale, z, span, mode, project };
      return frame ? { ...cam, span: span / zoom, focus: frame[4], view: { ...view } } : cam;
    }
    const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 attributes;
uniform mat3 view;
uniform mat3 pose;
uniform vec3 translate;
uniform vec3 aim;
uniform vec3 scale;
uniform float radius;
uniform float inflate;
out vec3 dir;
out vec3 point;
out vec2 uv;
flat out int kind;
void main(){
  kind=int(attributes.x+.5);
  vec3 p=position;
  vec3 n=normal;
  if(inflate>0.){
    // Same mapping as GasMesh.breathing. Transport normals by the
    // inverse transpose of the radial and circumferential stretches.
    const float r0=${pulmonaryRadius.toFixed(1)};
    vec2 d=p.xz-vec2(0.,r0);
    float r=length(d);
    float radial=1.-.06*inflate;
    float tangential=(r0*(1.+.035*inflate)+(r-r0)*radial)/r;
    vec2 unit=d/r;
    vec2 nr=dot(unit,n.xz)*unit;
    n.xz=nr/radial+(n.xz-nr)/tangential;
    p.xz=d*tangential+vec2(0.,r0);
  }
  point=position;
  dir=view*pose*n;
  uv=attributes.yz;
  gl_Position=vec4(scale*(view*(translate-aim+pose*(p*radius))),1.);
}`;
    const noise = `
float hash(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float field(vec3 p){
  vec3 u=fract(p);
  u=u*u*(3.-2.*u);
  vec3 a=floor(p),b=a+vec3(0.,0.,1.);
  vec3 x=vec3(1.,0.,0.),y=vec3(0.,1.,0.);
  return mix(
    mix(mix(hash(a),hash(a+x),u.x),mix(hash(a+y),hash(a+y+x),u.x),u.y),
    mix(mix(hash(b),hash(b+x),u.x),mix(hash(b+y),hash(b+y+x),u.x),u.y),u.z);
}`;
    const fragment = shader(noise);
    const quad = `#version 300 es
out vec2 uv;
void main(){
  vec2 t=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  uv=t;
  gl_Position=vec4(t*2.-1.,0.,1.);
}`;
    const finish = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D lit;
uniform sampler2D depth;
uniform vec2 pixel;
uniform float focus;
uniform float extent;
uniform float resolution;
uniform float span;
uniform int mode;
uniform int samples;
out vec4 color;
${noise}
float z(vec2 p){ return (.5-texture(depth,p).r)*2.*extent; }
void main(){
  vec2 xy=uv-.5;
  float d=z(uv);
  float g=hash(vec3(gl_FragCoord.xy,2.5))-.5;
  float vignette=dot(xy,xy);
  if(d< -extent*.999){
    vec2 pos=vec2(xy.x*pixel.y/pixel.x,xy.y);
    float glow=exp(-3.5*dot(pos,pos));
    vec3 bg=mix(vec3(.026,.052,.091),vec3(.18,.102,.155),glow);
    bg+=vec3(.028,.052,.059)*field(vec3(pos*2.8,5.));
    color=vec4(bg+g*.012,1.);
    return;
  }
  vec3 c=texture(lit,uv).rgb;
  float t=abs(d-focus)/span;
  float blur=mode==2?.03:min(3.7,smoothstep(.08,.42,t)*3.5);
  // Paired horizon differences attenuate folds in the open tissue. Keep
  // out-of-focus surfaces separate at the edge of the cut.
  float ao=0.;
  vec3 sum=c*1.8;
  float weights=1.8;
  vec2 ray=vec2(cos(g*3.14),sin(g*3.14));
  for(int i=0;i<12;i++){
    if(i>=samples)break;
    float f=(float(i)+.5)/float(samples);
    float reach=.72+resolution*span*.062*f*f;
    vec2 offset=pixel*ray*reach;
    float a=(z(uv+offset)-d)*resolution/reach;
    float b=(z(uv-offset)-d)*resolution/reach;
    float convex=max(a,0.)+max(b,0.);
    float slope=max(-a,0.)+max(-b,0.);
    ao+=smoothstep(.04,1.65,convex)*(.32+.68*smoothstep(-.14,1.42,convex-slope))*(1.-smoothstep(3.,13.,convex));
    vec2 other=uv+pixel*ray*(.48+blur*sqrt(f));
    float neighbor=z(other);
    float blend=neighbor< -extent*.999?0.:1.-smoothstep(.09,.27,abs(d-neighbor)/span);
    sum+=texture(lit,other).rgb*blend;
    weights+=blend;
    ray=mat2(-.737369,.67549,-.67549,-.737369)*ray;
  }
  float occlusion=ao/float(samples);
  c=sum/weights;
  c*=1.-occlusion*vec3(.46,.63,.6);
  float fog=mode==2?0.:smoothstep(.1,.53,(focus-d)/span);
  c=mix(c,vec3(.168,.06,.12),.42*fog);
  float v=1.-smoothstep(.04,.6,vignette)*(mode==2?.18:.5);
  color=vec4(c*v+g*.013,1.);
}`;

    // Static tissue and flowing elements share the same depth test.
    // Only opt-in renderers with immutable geometry may mark draws fixed.
    // Camera moves, material edits and layer changes all invalidate the pair.
    function partition() {
      let previous;
      return function group(cam, draws, motion) {
        if (!cacheStatic) return { fixed: [], moving: draws, hit: false };
        const fixed = [],
          moving = [];
        const key = [
          cam.w,
          cam.h,
          cam.scale,
          cam.span,
          cam.z,
          cam.mode,
          ...cam.aim,
          ...cam.right,
          ...cam.up,
          motion,
        ];
        for (const d of draws) {
          if (!d.fixed) {
            moving.push(d);
            continue;
          }
          fixed.push(d);
          const p = d.pose;
          if (p.omit) key.push(...p.omit);
          key.push(d.mesh, p.scale, p.tint, p.marked, p.clipAt, ...p.center, ...p.right, ...p.up, ...p.front);
        }
        const hit = previous?.length === key.length && key.every((v, i) => v === previous[i]);
        previous = key;
        return { fixed, moving, hit };
      };
    }
    function graphics(gl) {
      const mat = S.Body.material(gl, vertex, fragment),
        post = S.Body.material(gl, quad, finish);
      const fbo = gl.createFramebuffer(),
        color = gl.createTexture(),
        depth = gl.createTexture();
      const group = partition();
      const particles = spheres ? S.MicroSpheres.graphics(gl, shader(noise, true)) : null;
      const backdrop = cacheStatic ? gl.createFramebuffer() : null;
      const baseColor = cacheStatic ? gl.createTexture() : null,
        baseDepth = cacheStatic ? gl.createTexture() : null;
      const meshes = new Map(),
        buffers = [];
      const plane = gl.createVertexArray();
      let width = 0,
        height = 0;
      function allocate(w, h, color, depth) {
        for (const tex of [color, depth]) {
          const d = tex === depth;
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, d ? gl.NEAREST : gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, d ? gl.NEAREST : gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            d ? gl.DEPTH_COMPONENT24 : gl.RGBA8,
            w,
            h,
            0,
            d ? gl.DEPTH_COMPONENT : gl.RGBA,
            d ? gl.UNSIGNED_INT : gl.UNSIGNED_BYTE,
            null,
          );
          gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            d ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            tex,
            0,
          );
        }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
          throw Error('Microscopic depth buffer');
        width = w;
        height = h;
      }
      function buffer(target, data) {
        const b = gl.createBuffer();
        buffers.push(b);
        gl.bindBuffer(target, b);
        gl.bufferData(target, data, gl.STATIC_DRAW);
      }
      function upload(mesh) {
        let vao = meshes.get(mesh);
        if (vao) {
          gl.bindVertexArray(vao);
          return;
        }
        vao = gl.createVertexArray();
        meshes.set(mesh, vao);
        gl.bindVertexArray(vao);
        [mesh.positions, mesh.normals, mesh.values].forEach((v, i) => {
          buffer(gl.ARRAY_BUFFER, v);
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
        });
        buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
      }
      function draw(cam, draws, motion, coarse) {
        const { w, h, aim, scale, right: r, up: u, front: f, z, span, mode } = cam;
        const { fixed, moving, hit } = group(cam, draws, motion);
        gl.viewport(0, 0, w, h);
        if (w !== width || h !== height) {
          if (cacheStatic) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, backdrop);
            allocate(w, h, baseColor, baseDepth);
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          allocate(w, h, color, depth);
        }
        gl.enable(gl.DEPTH_TEST);
        gl.useProgram(mat.program);
        gl.uniform3f(mat.scale, (2 * scale) / w, (2 * scale) / h, -1 / z);
        gl.uniform3fv(mat.aim, aim);
        gl.uniform1f(mat.inflate, mode === 'sac' ? motion : 0);
        gl.uniformMatrix3fv(mat.view, false, [r[0], u[0], f[0], r[1], u[1], f[1], r[2], u[2], f[2]]);
        function submit({ mesh, pose }) {
          if (!mesh.indices.length) return;
          upload(mesh);
          gl.uniform3fv(mat.translate, pose.center);
          gl.uniform1f(mat.radius, pose.scale);
          if (mat.clipAt) gl.uniform1f(mat.clipAt, pose.clipAt ?? 1e9);
          gl.uniform1f(mat.tint, pose.tint);
          gl.uniform1i(mat.marked, pose.marked ? 1 : 0);
          gl.uniformMatrix3fv(mat.pose, false, [...pose.right, ...pose.up, ...pose.front]);
          if (pose.omit) {
            const [a, b] = pose.omit;
            gl.drawElements(gl.TRIANGLES, a, gl.UNSIGNED_INT, 0);
            gl.drawElements(gl.TRIANGLES, mesh.indices.length - b, gl.UNSIGNED_INT, 4 * b);
          } else gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
        }
        const mask = gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT;
        if (cacheStatic) {
          if (!hit) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, backdrop);
            gl.clear(mask);
            for (const d of fixed) submit(d);
            particles?.render(cam, fixed);
            gl.useProgram(mat.program);
          }
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, backdrop);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
          gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, mask, gl.NEAREST);
        } else {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.clear(mask);
        }
        for (const d of moving) submit(d);
        particles?.render(cam, moving);
        gl.bindVertexArray(plane);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(post.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, color);
        gl.uniform1i(post.lit, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, depth);
        gl.uniform1i(post.depth, 1);
        gl.uniform2f(post.pixel, 1 / w, 1 / h);
        gl.uniform1f(post.focus, cam.focus ?? focusDepth[mode] ?? (mode === 'vessel' ? 1 : 0));
        gl.uniform1f(post.extent, z);
        gl.uniform1f(post.resolution, scale);
        gl.uniform1f(post.span, span);
        gl.uniform1i(post.samples, cacheStatic && coarse ? 4 : 12);
        gl.uniform1i(post.mode, sharp.includes(mode) ? 2 : mode === 'sac' ? 0 : 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
      }
      function dispose() {
        for (const vao of meshes.values()) gl.deleteVertexArray(vao);
        for (const b of buffers) gl.deleteBuffer(b);
        particles?.dispose();
        gl.deleteVertexArray(plane);
        gl.deleteTexture(color);
        gl.deleteTexture(depth);
        gl.deleteFramebuffer(fbo);
        if (cacheStatic) {
          gl.deleteTexture(baseColor);
          gl.deleteTexture(baseDepth);
          gl.deleteFramebuffer(backdrop);
        }
        gl.deleteProgram(mat.program);
        gl.deleteProgram(post.program);
      }
      return { draw, dispose };
    }
    // Use Studio's indexed triangle rasterizer, including the same z test for
    // the far wall, connecting branches, moving discs and gas markers.
    function software(canvas) {
      const ctx = canvas.getContext('2d', { alpha: false }),
        cache = new WeakMap();
      const group = partition();
      let frame, backdrop;
      function layer(mesh) {
        if (!cache.has(mesh)) {
          const n = mesh.positions.length / 3;
          const vertices = new Uint16Array(n * 12);
          const flecks = new Float32Array(n);
          const p = mesh.positions;
          for (let i = 0; i < n; i++) {
            const j = 3 * i,
              m = mesh.values[j];
            vertices[i * 12 + 10] = m + 1;
            const k = m === 0 ? 12 : m < 3 ? 0.72 : 3;
            const x = p[j] * k,
              y = p[j + 1] * k,
              z = p[j + 2] * k;
            flecks[i] = 1 + 0.052 * sin(2 * x - y) * cos(z + x) + 0.034 * sin(y + 2 * z) * sin(x);
          }
          cache.set(mesh, { vertices, indices: mesh.indices, q: new Float32Array(n * 8), flecks });
        }
        return cache.get(mesh);
      }
      function submit({ mesh, pose }, cam, motion) {
        if (spheres && mesh.spheres) S.MicroSpheres.rasterize(mesh.spheres, pose, cam, frame, color);
        if (!mesh.indices.length) return;
        const { w, h, aim, scale, mode } = cam;
        const { right: r, up: u, front: f, tint, center, scale: size } = pose;
        const { positions: p, values: attrs, normals: ns } = mesh;
        const data = layer(mesh),
          q = data.q;
        const eye = V.sub(center, aim);
        const matrix = [cam.right, cam.up, cam.front].flatMap((axis) => [
          V.dot(r, axis),
          V.dot(u, axis),
          V.dot(f, axis),
          V.dot(eye, axis),
        ]);
        const [a, b, c, x0, d, e, g, y0, i, j, k, z0] = matrix;
        for (let o = 0, m = 0, l = 0; o < p.length; o += 3, m += 8, l++) {
          const type = attrs[o],
            rgb = color(type, attrs[o + 1], attrs[o + 2], pose);
          let x = p[o],
            y = p[o + 1],
            z = p[o + 2],
            s = ns[o],
            t = ns[o + 1],
            v = ns[o + 2];
          if (mode === 'sac') {
            const R = pulmonaryRadius,
              r = hypot(x, R - z),
              radial = 1 - 0.06 * motion;
            const stretch = (R * (1 + 0.035 * motion) + (r - R) * radial) / r;
            const radialNormal = ((x * s + (z - R) * v) / (r * r)) * (1 / radial - 1 / stretch);
            s = s / stretch + x * radialNormal;
            v = v / stretch + (z - R) * radialNormal;
            x *= stretch;
            z = R + (z - R) * stretch;
          }
          q[m] = w * 0.5 + scale * (x0 + size * (a * x + b * y + c * z));
          q[m + 1] = h * 0.5 - scale * (y0 + size * (d * x + e * y + g * z));
          q[m + 2] = z0 + size * (i * x + j * y + k * z);
          const sign =
            (i * s + j * t + k * v < 0 ? -1 : 1) *
            (mode === 'sac' ? 1 / Math.sqrt(s * s + t * t + v * v) : 1);
          const nx = sign * (a * s + b * t + c * v),
            ny = sign * (d * s + e * t + g * v),
            nz = sign * (i * s + j * t + k * v);
          const light = -0.453 * nx + 0.635 * ny + 0.626 * nz;
          const rim = (1 - clamp(nz, 0, 1)) ** 3;
          const coat =
            (type === 0 ? 121 : 87) * clamp(2 * light * nz - 0.626, 0, 1) ** 27 +
            87 * max(0, 0.76 * nx + 0.42 * ny) ** 8;
          let brightness = (0.38 + 0.735 * max(0, 0.33 + 0.67 * light)) * data.flecks[l];
          if (type === 1) brightness *= 0.46 + 0.6 * attrs[o + 1];
          if (type === 0) brightness *= 0.79 + 0.21 * min(1, attrs[o + 1] * 3);
          const signal = type === 7 || type === 8;
          if (signal) brightness = 0.68 + 0.41 * nz;
          const hot = signal ? 97 * max(0, light) ** 6 : coat;
          q[m + 3] = rgb[0] * brightness * (type === 0 ? 0.58 + 0.42 * tint : 1) + hot + rim * 115;
          q[m + 4] = rgb[1] * brightness * (type === 0 ? 0.4 + 0.55 * tint : 1) + hot * 0.91 + rim * 75;
          q[m + 5] = rgb[2] * brightness + hot * 0.88 + rim * 73;
          if (pose.marked) {
            const border = (1 - clamp(nz, 0, 1)) ** 2.2;
            q[m + 3] += 38 + 33 * border;
            q[m + 4] += 11 + 245 * border;
            q[m + 5] += 6 + 217 * border;
          }
          q[m + 6] = 1;
          q[m + 7] = pose.clipAt == null ? 1 : pose.clipAt - z;
        }
        if (pose.omit) {
          const [a, b] = pose.omit;
          for (const indices of [data.indices.subarray(0, a), data.indices.subarray(b)])
            S.Body.rasterize({ ...data, indices }, q, w, h, frame, false);
        } else S.Body.rasterize(data, q, w, h, frame, false);
      }
      function draw(cam, draws, inflation) {
        const { w, h, scale, span, mode } = cam,
          n = w * h;
        if (!frame || frame.w !== w || frame.h !== h) {
          const image = ctx.createImageData(w, h);
          frame = { w, h, image, rgba: image.data, depth: new Float32Array(n), ids: new Uint16Array(n) };
        }
        const { image, ids, depth, rgba } = frame;
        const { fixed, moving, hit } = group(cam, draws, inflation);
        if (hit) {
          rgba.set(backdrop.rgba);
          ids.set(backdrop.ids);
          depth.set(backdrop.depth);
        } else {
          ids.fill(0);
          if (cacheStatic) {
            for (const d of fixed) submit(d, cam, inflation);
            if (backdrop?.ids.length !== n)
              backdrop = { rgba: rgba.slice(), depth: depth.slice(), ids: ids.slice() };
            else {
              backdrop.rgba.set(rgba);
              backdrop.depth.set(depth);
              backdrop.ids.set(ids);
            }
          }
        }
        for (const draw of moving) submit(draw, cam, inflation);
        const step = max(1, Math.round(scale * span * 0.012));
        const offsets = [-step, step, w * step, -w * step];
        for (let j = 0, t = 0; j < h; j++) {
          const y = j / h - 0.5;
          for (let i = 0; i < w; i++, t++) {
            const q = t * 4,
              x = i / w - 0.5,
              v = x * x + y * y;
            if (!ids[t]) {
              rgba[q] = 41 - 64 * v;
              rgba[q + 1] = 32 - 38 * v;
              rgba[q + 2] = 48 - 40 * v;
              rgba[q + 3] = 255;
              continue;
            }
            let shade = 1 - v * (sharp.includes(mode) ? 0.21 : 0.72);
            const d = depth[t];
            if (!sharp.includes(mode)) shade *= 1 - 0.29 * clamp((-d / span) * 2.8, 0, 1);
            if (!sharp.includes(mode) && i >= step && i + step < w && j >= step && j + step < h) {
              for (const offset of offsets) {
                if (ids[t + offset])
                  shade *= 1 - 0.074 * clamp((((depth[t + offset] - d) * scale) / step - 0.36) / 2, 0, 1);
              }
            }
            rgba[q] *= shade;
            rgba[q + 1] *= shade;
            rgba[q + 2] *= shade;
          }
        }
        ctx.putImageData(image, 0, 0);
      }
      return {
        draw,
        dispose() {
          frame = backdrop = null;
        },
      };
    }
    function create(host, redraw) {
      let scenes = {};
      let canvas,
        engine,
        softwareOnly = false,
        dead = false,
        triangles = 0,
        particles = 0;
      let error = '';
      function attach(cpu) {
        const node = document.createElement('canvas');
        node.setAttribute('aria-hidden', 'true');
        host.replaceChildren(node);
        const gl =
          !cpu &&
          node.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
            preserveDrawingBuffer: false,
          });
        canvas = node;
        if (gl) {
          try {
            engine = graphics(gl);
          } catch (e) {
            error = String(e);
            gl.getExtension('WEBGL_lose_context')?.loseContext();
            return attach(true);
          }
          node.addEventListener(
            'webglcontextlost',
            (e) => {
              e.preventDefault();
              if (dead || canvas !== node) return;
              engine.dispose();
              scenes = {};
              attach(true);
              redraw();
            },
            { once: true },
          );
        } else engine = software(node);
        softwareOnly = !gl;
        host.dataset.backend = gl ? 'gl' : 'cpu';
      }
      function draw(view, clock, moving, capture = false) {
        if (dead) return;
        if (!canvas) attach(false);
        const w = host.clientWidth,
          h = host.clientHeight;
        if (!w || !h) return;
        const maxPixels = capture
          ? 3120000
          : softwareOnly
            ? moving
              ? 185000
              : 520000
            : moving
              ? cacheStatic
                ? 495000
                : 820000
              : 1840000;
        const ratio = min(
          capture ? 3 : moving || softwareOnly ? 1 : max(window.devicePixelRatio || 1, 1.55),
          capture ? 3 : 2,
          3200 / w,
          3200 / h,
          Math.sqrt(maxPixels / (w * h)),
        );
        const cam = camera(max(1, Math.round(w * ratio)), max(1, Math.round(h * ratio)), view);
        if (canvas.width !== cam.w || canvas.height !== cam.h) {
          canvas.width = cam.w;
          canvas.height = cam.h;
        }
        const draws = layers(scenes, view, clock, softwareOnly);
        triangles = draws.reduce((n, q) => n + q.mesh.indices.length / 3, 0);
        if (spheres)
          particles = draws.reduce((n, q) => n + (q.mesh.spheres?.length || 0) / S.MicroSpheres.stride, 0);
        engine.draw(cam, draws, clock.inflation ?? 0, moving);
        return camera(w, h, view);
      }
      return {
        draw,
        info: () => ({
          backend: host.dataset.backend || '',
          triangles,
          ...(spheres ? { particles } : {}),
          error,
        }),
        dispose() {
          dead = true;
          engine?.dispose();
          canvas?.remove();
          engine = canvas = null;
        },
      };
    }
    return Object.freeze({ create, camera, initial });
  }
  S.MicroRender = Object.freeze({ configure });
})(globalThis.HWMStudio);
