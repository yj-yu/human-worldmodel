/* Analytic spheres and smooth peptide surfaces share one depth attachment.
 * The second target records atom IDs before contact shading and contour lines.
 * A draw never reads pixels back. Only an explicit selection reads an ID. */
(function (S) {
  'use strict';
  const { K, colors } = S.Glut3Mesh;
  const pre = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 size;
uniform float scale;
uniform mat3 axes;
uniform vec3 aim;
uniform float span;
uniform float reach;
uniform vec4 aperture;
uniform float bound;
uniform vec2 keep;
vec4 project(vec3 p){
  return vec4(2.*scale*p.xy/size, -p.z/reach,1.);
}
`;
  const vert = `
layout(location=0) in vec3 pos;
#ifdef BALL
layout(location=1) in float rad;
out vec2 xy;
flat out float radius;
#else
layout(location=1) in vec3 normal;
out vec3 nor;
#endif
layout(location=2) in float indexIn;
layout(location=3) in float atom;
flat out float kind;
flat out float pickId;
out float z;
void main(){
  vec3 p=axes*(pos-aim);
  z=p.z;
  kind=indexIn;
  pickId=atom;
#ifdef BALL
  xy=vec2((gl_VertexID&1)*2-1,(gl_VertexID&2)-1);
  radius=rad;
  p.xy+=xy*rad;
#else
  nor=axes*normal;
#endif
  gl_Position=project(p);
}`;
  const frag = `
#ifdef BALL
in vec2 xy;
flat in float radius;
#else
in vec3 nor;
#endif
flat in float kind;
flat in float pickId;
in float z;
uniform vec3 hues[${colors.length}];
layout(location=0) out vec4 col;
layout(location=1) out vec4 id;
float lit(vec3 n, vec3 l){return max(0.,dot(n,l));}
void main(){
#ifdef BALL
 float r=1.-dot(xy,xy);
 if(r<0.) discard;
 vec3 n=vec3(xy,sqrt(r));
 float d=z+n.z*radius;
 gl_FragDepth=.5-.5*d/reach;
#else
 vec3 n=normalize(nor);
 if(n.z<0.)n=-n;
 float d=z;
#endif
 float gap=d-aperture.z;
 if(aperture.w>0.&&pickId<=bound&&(pickId<keep.x||pickId>keep.y)&&kind!=${K.match}.&&gap>1.7&&
    distance(gl_FragCoord.xy,aperture.xy)<aperture.w+.14*scale*gap)discard;
 float key=lit(n,vec3(-.5,.58,.644));
 float side=lit(n,vec3(.63,.53,-.4));
 float diffuse=.34+.65*key+.19*n.z+.36*side;
 float spec=.36*pow(lit(n,vec3(-.279,.315,.907)),38.)+.3*pow(lit(n,vec3(.54,.74,.4)),22.);
 float fresnel=.082*pow(max(0.,1.-n.z),2.)+.28*pow(lit(n,vec3(.8,.49,.24)),3.);
 vec3 tint=hues[int(kind)];
 col=vec4(diffuse*tint+spec+fresnel*vec3(.53,.82,1.)+vec3(0.,.004,.046),1.);
 id=vec4(mod(pickId,256.)/255.,floor(pickId/256.)/255.,0.,1.);
}`;
  const line = `
 layout(location=0) in vec3 pos;
 void main(){gl_Position=project(axes*(pos-aim));}`;
  const stroke = `
 layout(location=0) out vec4 col;
 void main(){col=vec4(.4,.84,1.,.79);}`;
  const screen = `
 void main(){
  vec2 p=vec2((gl_VertexID&1)*4-1,(gl_VertexID&2)*2-1);
  gl_Position=vec4(p,0.,1.);
 }`;
  const finish = `
uniform highp sampler2D colorMap;
uniform highp sampler2D depthMap;
uniform int samples;
layout(location=0) out vec4 col;
void main(){
 vec2 p=gl_FragCoord.xy;
 ivec2 q=ivec2(p);
 float d=texelFetch(depthMap,q,0).r;
 if(d>=1.){
    vec2 uv=(p-size*vec2(.46,.61))/max(size.x,size.y);
    float glow=1./(1.+8.*dot(uv,uv));
    // The density mesh is blended on top without affecting atom depth or picking.
    vec4 layer=texelFetch(colorMap,q,0);
    vec3 bg=(vec3(3.,13.,25.)+vec3(14.,38.,42.)*glow)/255.;
    col=vec4(layer.rgb+bg*max(0.,1.-sqrt(layer.a)),1.);
    return;
 }
 vec3 rgb=texelFetch(colorMap,q,0).rgb;
 float z=(1.-2.*d)*reach;
 float shade=0.;
 vec2 ray=vec2(1.,0.);
 // A golden angle spiral with bias proportional to the sample radius.
 for(int i=0;i<32;i++){
    if(i>=samples)break;
    float r=1.+min(30.,scale*1.35)*pow((float(i)+.45)/float(samples),1.3);
    float nearD=texture(depthMap,(p+ray*r)/size).r;
    float delta=(d-nearD)*reach*2.;
    if(delta*scale>.21*r)shade+=1./(1.+delta/3.4);
    ray=mat2(-.737369,.67549,-.67549,-.737369)*ray;
 }
 float ao=max(.49,1.-.71*shade/float(samples));
 float fog=clamp(.1-.49*z/span,0.,.69);
 col=vec4(rgb*ao*(1.-.91*fog)+fog*vec3(.027,.11,.2),1.);
}`;
  function renderer(canvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      preserveDrawingBuffer: true,
    });
    if (!gl || gl.isContextLost()) throw Error('WebGL2');
    const g = gl,
      cleanup = [];
    function allocate(o, release) {
      if (!o) throw Error('GL allocation');
      cleanup.push(() => release.call(g, o));
      return o;
    }
    let disposed = false;
    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const f of cleanup.reverse()) f();
      g.getExtension('WEBGL_lose_context')?.loseContext();
    }
    function program(v, f, flags = '') {
      const p = allocate(g.createProgram(), g.deleteProgram);
      for (const [k, s] of [
        [g.VERTEX_SHADER, v],
        [g.FRAGMENT_SHADER, f],
      ]) {
        const sh = g.createShader(k);
        try {
          g.shaderSource(sh, pre + flags + s);
          g.compileShader(sh);
          if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(sh));
          g.attachShader(p, sh);
        } finally {
          g.deleteShader(sh);
        }
      }
      g.linkProgram(p);
      if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p));
      const obj = { p };
      for (const name of [
        'size',
        'scale',
        'axes',
        'aim',
        'span',
        'reach',
        'aperture',
        'bound',
        'keep',
        'colorMap',
        'depthMap',
        'samples',
        'hues[0]',
      ])
        obj[name] = g.getUniformLocation(p, name);
      g.useProgram(p);
      if (obj['hues[0]'])
        g.uniform3fv(
          obj['hues[0]'],
          colors.flat().map((x) => x / 255),
        );
      return obj;
    }
    function use(p, c) {
      g.useProgram(p.p);
      const { w, h, aim, r, u, f, scale, clip } = c;
      g.uniform2f(p.size, w, h);
      g.uniform1f(p.scale, scale);
      g.uniform1f(p.span, c.span);
      g.uniform1f(p.reach, c.range / scale);
      g.uniformMatrix3fv(p.axes, false, [r[0], u[0], f[0], r[1], u[1], f[1], r[2], u[2], f[2]]);
      g.uniform3fv(p.aim, aim);
      g.uniform4f(p.aperture, clip[0], h - clip[1], clip[2] / scale, c.radius);
      g.uniform1f(p.bound, c.maxId);
      g.uniform2fv(p.keep, c.keep);
    }
    function geometry(widths, stride, instanced = false, elements = false) {
      const vao = allocate(g.createVertexArray(), g.deleteVertexArray);
      const buf = allocate(g.createBuffer(), g.deleteBuffer);
      g.bindVertexArray(vao);
      g.bindBuffer(g.ARRAY_BUFFER, buf);
      let off = 0;
      for (const [j, n] of widths.entries()) {
        g.enableVertexAttribArray(j);
        g.vertexAttribPointer(j, n, g.FLOAT, false, stride * 4, off * 4);
        if (instanced) g.vertexAttribDivisor(j, 1);
        off += n;
      }
      if (elements) g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, allocate(g.createBuffer(), g.deleteBuffer));
      g.bindVertexArray(null);
      function load(v, idx) {
        g.bindVertexArray(vao);
        g.bindBuffer(g.ARRAY_BUFFER, buf);
        g.bufferData(g.ARRAY_BUFFER, v, g.STATIC_DRAW);
        if (idx) g.bufferData(g.ELEMENT_ARRAY_BUFFER, idx, g.STATIC_DRAW);
      }
      return { vao, load };
    }
    try {
      const tri = program(vert, frag),
        ball = program(vert, frag, '#define BALL\n'),
        wires = program(line, stroke),
        finishPass = program(screen, finish);
      const mesh = geometry([3, 3, 1, 1], 8, false, true),
        spheres = geometry([3, 1, 1, 1], 6, true),
        lines = geometry([3], 4);
      const a = g.COLOR_ATTACHMENT0,
        b = g.COLOR_ATTACHMENT1,
        F = g.FRAMEBUFFER,
        T = g.TEXTURE_2D;
      const fb = allocate(g.createFramebuffer(), g.deleteFramebuffer);
      const textures = [a, b, g.DEPTH_ATTACHMENT].map(() => allocate(g.createTexture(), g.deleteTexture));
      let w = 0,
        h = 0,
        last;
      function resize(c) {
        if (w === c.w && h === c.h) return;
        w = canvas.width = c.w;
        h = canvas.height = c.h;
        g.activeTexture(g.TEXTURE0);
        for (const [j, key] of [a, b, g.DEPTH_ATTACHMENT].entries()) {
          const d = j === 2;
          g.bindTexture(T, textures[j]);
          g.texParameteri(T, g.TEXTURE_MIN_FILTER, g.NEAREST);
          g.texParameteri(T, g.TEXTURE_MAG_FILTER, g.NEAREST);
          g.texParameteri(T, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
          g.texParameteri(T, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
          g.texImage2D(
            T,
            0,
            d ? g.DEPTH_COMPONENT24 : g.RGBA8,
            w,
            h,
            0,
            d ? g.DEPTH_COMPONENT : g.RGBA,
            d ? g.UNSIGNED_INT : g.UNSIGNED_BYTE,
            null,
          );
          g.framebufferTexture2D(F, key, T, textures[j], 0);
        }
        if (g.checkFramebufferStatus(F) !== g.FRAMEBUFFER_COMPLETE) throw Error('Framebuffer');
      }
      function draw(c, m, fast = false) {
        if (disposed || g.isContextLost()) throw Error('GL lost');
        g.bindFramebuffer(F, fb);
        resize(c);
        g.viewport(0, 0, w, h);
        if (last !== m) {
          mesh.load(m.vertices, m.indices);
          spheres.load(m.spheres);
          lines.load(m.wires);
          last = m;
        }
        g.disable(g.DITHER);
        g.drawBuffers([a, b]);
        g.enable(g.DEPTH_TEST);
        g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
        if (m.indices.length) {
          use(tri, c);
          g.bindVertexArray(mesh.vao);
          g.drawElements(g.TRIANGLES, m.indices.length, g.UNSIGNED_INT, 0);
        }
        if (m.spheres.length) {
          use(ball, c);
          g.bindVertexArray(spheres.vao);
          g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, m.spheres.length / 6);
        }
        if (m.wires.length) {
          g.drawBuffers([a]);
          g.depthMask(false);
          g.enable(g.BLEND);
          g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
          use(wires, c);
          g.bindVertexArray(lines.vao);
          g.drawArrays(g.LINES, 0, m.wires.length / 4);
          g.disable(g.BLEND);
          g.depthMask(true);
        }
        g.disable(g.DEPTH_TEST);
        g.bindVertexArray(null);
        g.bindFramebuffer(F, null);
        use(finishPass, c);
        g.activeTexture(g.TEXTURE0);
        g.bindTexture(T, textures[0]);
        g.uniform1i(finishPass.colorMap, 0);
        g.activeTexture(g.TEXTURE1);
        g.bindTexture(T, textures[2]);
        g.uniform1i(finishPass.depthMap, 1);
        g.uniform1i(finishPass.samples, fast ? 9 : 30);
        g.drawArrays(g.TRIANGLES, 0, 3);
      }
      function pick(x, y) {
        if (!(x >= 0 && y >= 0 && x < w && y < h) || disposed || g.isContextLost()) return 0;
        const pix = new Uint8Array(4);
        g.bindFramebuffer(F, fb);
        g.readBuffer(b);
        g.readPixels(Math.floor(x), h - 1 - Math.floor(y), 1, 1, g.RGBA, g.UNSIGNED_BYTE, pix);
        g.readBuffer(a);
        g.bindFramebuffer(F, null);
        return pix[0] + 256 * pix[1];
      }
      return { draw, pick, gpu: true, dispose };
    } catch (e) {
      dispose();
      throw e;
    }
  }
  S.Glut3Gpu = Object.freeze({ renderer });
})(globalThis.HWMStudio);
