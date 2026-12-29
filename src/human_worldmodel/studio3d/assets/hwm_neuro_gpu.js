/* Native volume slices with anatomical coordinates and single-sample
 * position picking. Never read a colour from the shaded image as an ID. */
(function (S) {
  'use strict';
  const C = S.NeuroCast,
    M = S.NeuroMRI;
  const pre = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 origin, extent;
`;
  const projection = `
uniform vec3 focus,R,U,E;
uniform vec2 gain,offset;
vec4 project(vec3 p){
 vec3 s=p-focus;
 return vec4(offset+gain*vec2(dot(R,s),dot(U,s)),-dot(E,s)/256.,1.);
}`;
  const vertex =
    pre +
    projection +
    `
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 material;
out vec3 pos,norm;
out vec2 ao;
out float range;
void main(){
 gl_Position=project(point);
 pos=point;
 norm=vec3(dot(normal,R),dot(normal,U),dot(normal,E));
 range=dot(point-focus,E);
 ao=material;
}`;
  const picker = `
uniform bool picking;
in vec3 pos;
out vec4 outputColor;
vec4 encodePos(){return vec4(floor(pos-origin+.5),255.)/255.;}
`;
  const fragment =
    pre +
    picker +
    `
uniform vec4 plane;
uniform vec3 tint;
uniform bool ghost;
in vec3 norm;
in float range;
in vec2 ao;
void main(){
 if(dot(plane.xyz,pos)>plane.w)discard;
 if(picking){outputColor=encodePos();return;}
 vec3 n=normalize(norm+vec3(0.,0.,1.e-7));
 float r=n.x,u=n.y,d=max(0.,n.z);
 float rim=(1.-d)*(1.-d)*(.42+.58*max(0.,u+r*.36));
 if(ghost){
  outputColor=vec4(56.+70.*rim,94.+rim*94.,129.+rim*88.,28.+110.*rim)/255.;
  return;
 }
 float shadow=ao.x,ambient=1.-shadow*.76,contrast=ao.y;
 float key=max(0.,-.49*r+.69*u+.53*d);
 float fill=max(0.,.77*r+.43*u+.25*d);
 float sheen=max(0.,-.268*r+.394*u+.878*d);
 float p=sheen*sheen,p4=p*p,p8=p4*p4,p16=p8*p8;
 float soft=(.41+.48*key+.13*d)*(.96+.0012*range)*ambient;
 float spec=(p16*p16*29.+p8*9.+rim*40.)*ambient;
 vec3 diffuse=soft*(vec3(234.,163.,147.)-contrast*vec3(12.,22.,12.));
 diffuse+=vec3(shadow*18.,0.,0.)+fill*ambient*vec3(13.,33.,55.);
 outputColor=vec4((diffuse*tint+spec+rim*ambient*vec3(0.,28.,63.))/255.,1.);
}`;
  const quad =
    pre +
    projection +
    `
uniform int axis;
uniform float level;
out vec3 pos;
void main(){
 vec2 p=vec2(gl_VertexID&1,(gl_VertexID>>1)&1);
 pos=origin+(extent-1.)*(axis==0?vec3(0.,p):axis==1?vec3(p.x,0.,p.y):vec3(p,0.));
 pos[axis]=level;
 gl_Position=project(pos);
}`;
  const section =
    pre +
    picker +
    `
uniform highp sampler3D t1,atlas;
uniform vec3 label;
uniform bool mapped;
void main(){
 vec3 uvw=(pos-origin+.5)/extent;
 float v=255.*texture(t1,uvw).r;
 if(v<12.)discard;
 if(picking){outputColor=encodePos();return;}
 float light=clamp((v-33.)*1.14,4.,245.);
 vec3 rgb=light*vec3(.935,.98,.99)+vec3(0.,5.,12.);
 if(mapped) rgb=mix(rgb,label,.6*texture(atlas,uvw).r);
 outputColor=vec4(rgb/255.,1.);
}`;

  function program(gl, vert, frag) {
    const p = gl.createProgram();
    try {
      for (const [type, text] of [
        [gl.VERTEX_SHADER, vert],
        [gl.FRAGMENT_SHADER, frag],
      ]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, text);
        gl.compileShader(s);
        gl.attachShader(p, s);
        gl.deleteShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) || 'MRI shader');
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || 'MRI program');
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const name = gl.getActiveUniform(p, i).name;
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    } catch (err) {
      gl.deleteProgram(p);
      throw err;
    }
  }

  function create(canvas, allowSoftware = false) {
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const software =
      ext && /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    if (software && !allowSoftware) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
    const solid = program(gl, vertex, fragment),
      slice = program(gl, quad, section);
    gl.disable(gl.BLEND);
    gl.disable(gl.DITHER);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0, 0, 0, 0);
    const textures = [],
      models = [],
      pickTarget = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, pickTarget);
    const pixel = gl.createRenderbuffer(),
      depth = gl.createRenderbuffer();
    for (const [target, format, buffer] of [
      [gl.COLOR_ATTACHMENT0, gl.RGBA8, pixel],
      [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24, depth],
    ]) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorage(gl.RENDERBUFFER, format, 1, 1);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, target, gl.RENDERBUFFER, buffer);
    }
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('MRI coordinate target');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    function texture(slot, source) {
      gl.activeTexture(gl.TEXTURE0 + slot);
      const t = (textures[slot] ??= { ref: null, name: gl.createTexture() });
      gl.bindTexture(gl.TEXTURE_3D, t.name);
      if (t.ref === source) return;
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, ...M.size, 0, gl.RED, gl.UNSIGNED_BYTE, source);
      for (const key of [gl.TEXTURE_WRAP_R, gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_3D, key, gl.CLAMP_TO_EDGE);
      for (const key of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER])
        gl.texParameteri(gl.TEXTURE_3D, key, gl.LINEAR);
      t.ref = source;
    }
    function mesh(slot, m) {
      const data = (models[slot] ??= {
        array: gl.createVertexArray(),
        vertex: gl.createBuffer(),
        faces: gl.createBuffer(),
      });
      gl.bindVertexArray(data.array);
      if (data.ref !== m) {
        gl.bindBuffer(gl.ARRAY_BUFFER, data.vertex);
        gl.bufferData(gl.ARRAY_BUFFER, m.vertices, gl.STATIC_DRAW);
        for (let i = 0; i < 3; i++) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 32, 12 * i);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, data.faces);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
        data.ref = m;
      }
      gl.drawElements(gl.TRIANGLES, m.indices.length, gl.UNSIGNED_INT, 0);
    }
    let last = null;
    function paint(scene, pick = null) {
      if (gl.isContextLost()) throw Error('MRI context lost');
      const { a, m, f, field, ghost } = scene;
      const W = f.width,
        H = f.height;
      if (!pick) {
        if (canvas.width !== W) canvas.width = W;
        if (canvas.height !== H) canvas.height = H;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, pick ? pickTarget : null);
      gl.viewport(pick ? -Math.floor(pick[0]) : 0, pick ? Math.floor(pick[1]) + 1 - H : 0, W, H);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      function bind({ p, u }) {
        gl.useProgram(p);
        gl.uniform3fv(u.focus, f.center);
        gl.uniform3fv(u.R, f.right);
        gl.uniform3fv(u.U, f.up);
        gl.uniform3fv(u.E, f.eye);
        gl.uniform2f(u.gain, (2 * f.scale) / W, (2 * f.scale) / H);
        gl.uniform2f(u.offset, (2 * f.x) / W - 1, 1 - (2 * f.y) / H);
        gl.uniform3fv(u.origin, M.origin);
        gl.uniform1i(u.picking, !!pick);
      }
      bind(solid);
      const info = C.palette[f.layer],
        clip = [0, 0, 0, 1];
      if (f.cut) {
        clip[f.axis] = f.side;
        clip[3] = f.slice * f.side;
      }
      gl.uniform4fv(solid.u.plane, clip);
      gl.uniform3fv(solid.u.tint, info.tint);
      if (ghost && !pick) {
        gl.uniform1i(solid.u.ghost, 1);
        mesh(2, ghost);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      gl.uniform1i(solid.u.ghost, 0);
      mesh(m.step === 1 ? 0 : 1, m);
      gl.bindVertexArray(null);
      if (f.cut && Math.abs(f.eye[f.axis]) >= 1e-4) {
        bind(slice);
        const u = slice.u;
        gl.uniform1i(u.axis, f.axis);
        gl.uniform1f(u.level, f.slice);
        gl.uniform3fv(u.extent, M.size);
        gl.uniform1i(u.mapped, !!field);
        gl.uniform3fv(u.label, info.slice);
        texture(0, a);
        gl.uniform1i(u.t1, 0);
        if (field) texture(1, field);
        gl.uniform1i(u.atlas, field ? 1 : 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    function draw(a, m, f, field, ghost) {
      last = { a, m, f, field, ghost };
      paint(last);
    }
    function pick(x, y) {
      if (!last || x < 0 || x >= canvas.width || y < 0 || y >= canvas.height) return null;
      const sample = new Uint8Array(4);
      try {
        paint(last, [x, y]);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      return sample[3] ? M.origin.map((v, i) => v + sample[i]) : null;
    }
    function destroy() {
      gl.deleteProgram(solid.p);
      gl.deleteProgram(slice.p);
      for (const m of models)
        if (m) {
          gl.deleteBuffer(m.vertex);
          gl.deleteBuffer(m.faces);
          gl.deleteVertexArray(m.array);
        }
      for (const tex of textures) if (tex) gl.deleteTexture(tex.name);
      gl.deleteFramebuffer(pickTarget);
      gl.deleteRenderbuffer(pixel);
      gl.deleteRenderbuffer(depth);
      last = null;
      models.length = 0;
      textures.length = 0;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return { draw, pick, destroy, software };
  }
  S.NeuroGPU = Object.freeze({ create });
})(globalThis.HWMStudio);
