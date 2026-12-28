/* A depth-resolved, micrometre-scale cutaway. One orthographic camera
 * drives the scale bar, point measurements, WebGL and Canvas fallback.
 * Geometry and marker transport live in hwm_gas_mesh.js. */
(function (S) {
  'use strict';
  const M = S.GasMesh;
  const { Vec3: V, clamp } = S.Math;
  const { min, max, abs, cos, sin, hypot } = Math;
  // Center of interest, field height, minimum width, z span and pose.
  const views = {
    sac: [[0, 0, -49], 324, 291, 680, -0.182, 0.22],
    vessel: [[0, 1, 0], 29, 33, 140, -0.075, 0.17],
    cell: [[0, 0, 0], 9.25, 10, 14, 0.32, -0.71],
  };
  const initial = (mode) => ({ mode, yaw: views[mode][4], pitch: views[mode][5], zoom: 1 });
  function camera(w, h, { mode, yaw, pitch, zoom, x = 0, y = 0 }) {
    const [center, span, minimum, z] = views[mode];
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
    return { w, h, aim, right, up, front, scale, z, span, mode, project };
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
    const float r0=${M.duct.radius.toFixed(1)};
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
  const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec3 dir;
in vec3 point;
in vec2 uv;
flat in int kind;
uniform float tint;
uniform bool marked;
out vec4 color;
${noise}
// Perfused tracery is a material pattern on the walls. It is independent
// of the actual tubes at the capillary zoom level.
float network(vec3 x){
 vec3 g=floor(x);
 vec3 d=fract(x);
 float nearest=9., nextD=9.;
 for (int k=-1;k<=1;k++) for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
   vec3 shift=vec3(i,j,k);
   vec3 p=(g+shift)*vec3(.118,.167,.173);
   p=fract(p); p+=dot(p,p.yzx+31.29);
   vec3 delta=shift+.13+.74*fract((p.xxy+p.yzz)*p.zyx)-d;
   float r=dot(delta,delta);
   nextD=min(nextD,max(nearest,r));
   nearest=min(nearest,r);
 }
 return sqrt(nextD)-sqrt(nearest);
}
void main(){
 vec3 n=normalize(dir);
 if(n.z<0.) n=-n;
 vec3 key=normalize(vec3(-.47,.66,.65));
 vec3 eye=vec3(0.,0.,1.);
 float gloss=1.;
 vec3 albedo;
 float cavity=1.;
 float scale=kind==0?4.:kind<3?.4:2.6;
 vec3 q=point*scale;
 float grain=field(q*2.6)-.5;
 float plasma=field(q*.28)-.5;
 vec3 fuzz=vec3(field(q+vec3(.26,1.,0.))-.5,field(q.yzx*1.14)-.5,grain);
 float wet=kind==0?.11:.235;
 n=normalize(n+wet*fuzz);
 if(kind==0){
    // Biconcave cells have a thin center. Pigment and highlights are
    // illustrative. Neither maps a measured saturation.
    albedo=mix(vec3(.59,.054,.126),vec3(.995,.147,.091),tint);
    float hollow=1.-smoothstep(.017,.51,uv.x);
    albedo+=hollow*vec3(.07,.036,.039);
    albedo*=1.+.074*plasma+.095*grain;
    cavity=.74+.26*smoothstep(.02,.33,uv.x);
    gloss=1.17;
 }else if(kind==9){
    float edge=1.-smoothstep(.021,.105,min(uv.y,1.-uv.y));
    albedo=mix(vec3(.74,.095,.12),vec3(1.,.52,.375),edge)*(1.+.12*plasma+.15*grain);
    gloss=.3;
 }else if(kind==1){
    vec3 pt=point*.049;
    pt+=.24*vec3(field(pt),field(pt.yzx+.7),field(pt.zxy+.2));
    float line=1.-smoothstep(.012,.16,network(pt));
    vec3 vessel=mix(vec3(.65,.128,.176),vec3(.43,.213,.34),field(point*.015));
    albedo=mix(vec3(.954,.536,.482),vessel,.46*line);
    albedo*=1.+.18*plasma+.11*grain;
    cavity=mix(.52,1.,smoothstep(.0,.91,uv.x));
    gloss=.67;
 }else if(kind==2){
    albedo=vec3(1.,.618,.51)*(1.+.213*plasma+.17*grain);
    gloss=.86;
 }else if(kind==3 || kind==4){
    vec3 base=kind==4?vec3(.64,.21,.19):
      mix(vec3(.54,.179,.315),vec3(.84,.239,.218),smoothstep(-19.,19.,point.x));
    float fiber=field(point*vec3(.48,2.68,1.3)+plasma*.3);
    albedo=mix(base,vec3(1.,.54,.45),.44*fiber);
    albedo*=1.+.13*grain+.18*plasma;
    gloss=.79;
    if(kind==4)cavity=.69;
 }else if(kind==5){
    albedo=vec3(1.,.683,.49)*(1.+.13*grain);
    gloss=1.;
 }else if(kind==6){
    albedo=vec3(.63,.283,.336)*(1.+.43*plasma+.25*grain);
    gloss=.58;
 }else{
    vec3 light=kind==7?vec3(.09,.92,.99):vec3(1.,.63,.135);
    color=vec4(light*(.68+.41*n.z)+.62*pow(max(0.,dot(n,key)),6.),1.);
    return;
 }
 float facing=max(n.z,0.);
 float back=max(0.,dot(n,normalize(vec3(.84,.32,-.41))));
 float wrap=max(0.,.33+.67*dot(n,key));
 float edge=pow(1.-facing,3.);
 vec3 r=reflect(-eye,n);
 float spec=pow(max(0.,dot(r,key)),24.);
 float hot=pow(max(0.,dot(r,key)),145.);
 float strip=pow(max(0.,dot(r,normalize(vec3(.78,.23,.59)))),12.);
 float soft=pow(max(0.,dot(r,normalize(vec3(-.38,.78,-.5)))),5.);
 float bottom=pow(max(0.,-n.y),2.);
 vec3 diffuse=albedo*(vec3(.417,.31,.39)+wrap*vec3(.731,.7,.63));
 vec3 scatter=back*vec3(.4,.132,.057)+edge*vec3(.34,.157,.09)+bottom*vec3(.16,.057,.054);
 vec3 coat=gloss*(vec3(1.,.88,.81)*(.54*spec+.41*hot)+
    vec3(.46,.72,.97)*(.19*strip+.39*soft)+edge*vec3(.27,.271,.23));
 vec3 lit=(diffuse+scatter+coat)*cavity;
 // The timed cell carries a thin luminous outline. Use the actual surface
 // normal and depth buffer so the near wall can still occlude the mark.
 if(marked){
   float border=pow(1.-clamp(abs(normalize(dir).z),0.,1.),2.2);
   lit+=vec3(.13,.96,.85)*border+vec3(.15,.045,.025);
 }
 color=vec4(lit,1.);
}`;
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
    float f=(float(i)+.5)/12.;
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
  float occlusion=ao/12.;
  c=sum/weights;
  c*=1.-occlusion*vec3(.46,.63,.6);
  float fog=mode==2?0.:smoothstep(.1,.53,(focus-d)/span);
  c=mix(c,vec3(.168,.06,.12),.42*fog);
  float v=1.-smoothstep(.04,.6,vignette)*(mode==2?.18:.5);
  color=vec4(c*v+g*.013,1.);
}`;

  function graphics(gl) {
    const mat = S.Body.material(gl, vertex, fragment),
      post = S.Body.material(gl, quad, finish);
    const fbo = gl.createFramebuffer(),
      color = gl.createTexture(),
      depth = gl.createTexture();
    const meshes = new Map(),
      buffers = [];
    const plane = gl.createVertexArray();
    let width = 0,
      height = 0;
    function allocate(w, h) {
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
        throw Error('Pulmonary depth buffer');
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
    function draw({ w, h, aim, scale, right: r, up: u, front: f, z, span, mode }, draws, motion) {
      gl.viewport(0, 0, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      if (w !== width || h !== height) allocate(w, h);
      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(mat.program);
      gl.uniform3f(mat.scale, (2 * scale) / w, (2 * scale) / h, -1 / z);
      gl.uniform3fv(mat.aim, aim);
      gl.uniform1f(mat.inflate, mode === 'sac' ? motion : 0);
      gl.uniformMatrix3fv(mat.view, false, [r[0], u[0], f[0], r[1], u[1], f[1], r[2], u[2], f[2]]);
      for (const { mesh, pose } of draws) {
        upload(mesh);
        gl.uniform3fv(mat.translate, pose.center);
        gl.uniform1f(mat.radius, pose.scale);
        gl.uniform1f(mat.tint, pose.tint);
        gl.uniform1i(mat.marked, pose.marked ? 1 : 0);
        gl.uniformMatrix3fv(mat.pose, false, [...pose.right, ...pose.up, ...pose.front]);
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
      }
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
      gl.uniform1f(post.focus, mode === 'vessel' ? 1 : 0);
      gl.uniform1f(post.extent, z);
      gl.uniform1f(post.resolution, scale);
      gl.uniform1f(post.span, span);
      gl.uniform1i(post.mode, mode === 'cell' ? 2 : mode === 'sac' ? 0 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    }
    function dispose() {
      for (const vao of meshes.values()) gl.deleteVertexArray(vao);
      for (const b of buffers) gl.deleteBuffer(b);
      gl.deleteVertexArray(plane);
      gl.deleteTexture(color);
      gl.deleteTexture(depth);
      gl.deleteFramebuffer(fbo);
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
    const colors = [
      [245, 39, 31],
      [231, 128, 117],
      [247, 165, 132],
      [183, 68, 78],
      [136, 54, 43],
      [255, 177, 135],
      [132, 62, 73],
      [42, 229, 255],
      [255, 177, 27],
      [209, 57, 59],
    ];
    let frame;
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
          color = colors[type];
        let x = p[o],
          y = p[o + 1],
          z = p[o + 2],
          s = ns[o],
          t = ns[o + 1],
          v = ns[o + 2];
        if (mode === 'sac') {
          const R = M.duct.radius,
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
          (i * s + j * t + k * v < 0 ? -1 : 1) * (mode === 'sac' ? 1 / Math.sqrt(s * s + t * t + v * v) : 1);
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
        q[m + 3] = color[0] * brightness * (type === 0 ? 0.58 + 0.42 * tint : 1) + hot + rim * 115;
        q[m + 4] = color[1] * brightness * (type === 0 ? 0.4 + 0.55 * tint : 1) + hot * 0.91 + rim * 75;
        q[m + 5] = color[2] * brightness + hot * 0.88 + rim * 73;
        if (pose.marked) {
          const border = (1 - clamp(nz, 0, 1)) ** 2.2;
          q[m + 3] += 38 + 33 * border;
          q[m + 4] += 11 + 245 * border;
          q[m + 5] += 6 + 217 * border;
        }
        q[m + 6] = q[m + 7] = 1;
      }
      S.Body.rasterize(data, q, w, h, frame, false);
    }
    function draw(cam, draws, inflation) {
      const { w, h, scale, span, mode } = cam,
        n = w * h;
      if (!frame || frame.w !== w || frame.h !== h) {
        const image = ctx.createImageData(w, h);
        frame = { w, h, image, rgba: image.data, depth: new Float32Array(n), ids: new Uint16Array(n) };
      }
      const { image, ids, depth, rgba } = frame;
      ids.fill(0);
      for (const draw of draws) submit(draw, cam, inflation);
      const step = max(1, Math.round(scale * span * 0.012));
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
          let shade = 1 - v * (mode === 'cell' ? 0.21 : 0.72);
          const d = depth[t];
          if (mode !== 'cell') shade *= 1 - 0.29 * clamp((-d / span) * 2.8, 0, 1);
          if (mode !== 'cell' && i >= step && i + step < w && j >= step && j + step < h) {
            for (const offset of [-step, step, w * step, -w * step]) {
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
        frame = null;
      },
    };
  }
  function create(host, redraw) {
    const scenes = {};
    let canvas,
      engine,
      softwareOnly = false,
      dead = false,
      triangles = 0;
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
            attach(true);
            redraw();
          },
          { once: true },
        );
      } else engine = software(node);
      softwareOnly = !gl;
      host.dataset.backend = gl ? 'gl' : 'cpu';
    }
    function draw(view, clock, moving) {
      if (dead) return;
      if (!canvas) attach(false);
      const w = host.clientWidth,
        h = host.clientHeight;
      if (!w || !h) return;
      const maxPixels = softwareOnly ? (moving ? 185000 : 520000) : moving ? 820000 : 1840000;
      const ratio = min(
        moving || softwareOnly ? 1 : max(window.devicePixelRatio || 1, 1.55),
        2,
        3200 / w,
        3200 / h,
        Math.sqrt(maxPixels / (w * h)),
      );
      const cam = camera(max(1, Math.round(w * ratio)), max(1, Math.round(h * ratio)), view);
      if (canvas.width !== cam.w || canvas.height !== cam.h) {
        canvas.width = cam.w;
        canvas.height = cam.h;
      }
      const mode = view.profile ? 'profile' : view.mode;
      const key = mode + Number(softwareOnly);
      const scene = (scenes[key] ??= M.scene(mode, softwareOnly));
      const draws = M.instances(scene, clock.transit ?? clock.phase, clock.valid, clock.track);
      triangles = draws.reduce((n, q) => n + q.mesh.indices.length / 3, 0);
      engine.draw(cam, draws, clock.inflation);
      return camera(w, h, view);
    }
    return {
      draw,
      info: () => ({ backend: host.dataset.backend || '', triangles, error }),
      dispose() {
        dead = true;
        engine?.dispose();
        canvas?.remove();
        engine = canvas = null;
      },
    };
  }
  S.GasRender = Object.freeze({ create, camera, initial });
})(globalThis.HWMStudio);
