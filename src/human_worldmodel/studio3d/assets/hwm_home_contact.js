/* Near-field ambient occlusion for the apartment. A screen-space pass
 * measures the horizon above the visible surface in camera coordinates.
 * Only indirect illumination uses the result. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const captureVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=3) in vec2 aSurface;
uniform mat4 uVP,uView;
uniform float uPantry;
out vec3 viewNormal;
void main(){
  vec3 n=mat3(uView)*aNormal;
  viewNormal=vec3(n.xy,-n.z);
  gl_Position=uVP*vec4(aPosition,1.);
  if(uPantry>.0 && int(aSurface.y+.25)==5)gl_Position=vec4(0.,0.,2.,1.);
}
`;
  // Two bytes of linear depth, with resolution 1/4096 m through the
  // interior. Store octahedral view normals in the remaining two bytes.
  const captureFS = `#version 300 es
precision highp float;
in vec3 viewNormal;
out vec4 surface;
void main(){
  vec3 n=viewNormal;
  n/=max(1.e-7,dot(abs(n),vec3(1.)));
  if(n.z<0.)n.xy=(1.-abs(n.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),n.xy));
  float d=clamp(floor(4096./gl_FragCoord.w+.5),1.,65535.);
  surface=vec4(n.xy*.5+.5,vec2(floor(d/256.),mod(d,256.))/255.);
}
`;
  const screenVS = `#version 300 es
void main(){
  gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
}
`;
  const spatial = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uInput;
uniform vec2 uSlope; // metres per pixel at a camera depth of one metre
out vec4 result;
float depth(vec4 s){return dot(s.ba,vec2(256.,1.)*(255./4096.));}
`;
  const horizons =
    spatial +
    `
vec3 decode(vec2 oct){
  vec2 p=2.*oct-1.;
  vec3 v=vec3(p,1.-abs(p.x)-abs(p.y));
  v.xy-=max(-v.z,0.)*mix(vec2(-1.),vec2(1.),step(vec2(0.),p));
  return normalize(v);
}
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy),size=textureSize(uInput,0);
  vec4 pixel=texelFetch(uInput,at,0);
  float z=depth(pixel);
  result=vec4(0.,0.,pixel.ba);
  if(z>12.)return;
  vec3 view=vec3((gl_FragCoord.xy-vec2(size)*.5)*uSlope,1.);
  vec3 n=decode(pixel.rg);
  if(dot(n,view)>0.)n=-n;
  float metre=uSlope.y*z;
  float radius=min(.152/max(.00001,metre),81.);
  if(radius<1.)return;
  // Rotate a six-spoke aperture within a single sector. Neighbouring
  // pixels sample different angles, reproducibly across still frames.
  float seed=fract(52.982*fract(dot(vec2(at),vec2(.06711056,.00583715))));
  float angle=1.04719755*seed;
  vec2 dir=vec2(cos(angle),sin(angle));
  float sum=0.;
  for(int k=0;k<6;k++){
    float high=0.;
    for(int j=0;j<5;j++){
      float f=(float(j)+.75+.35*seed)*.2;
      vec2 offset=round(dir*(.78+radius*f*f));
      ivec2 q=clamp(at+ivec2(offset),ivec2(0),size-1);
      float d=depth(texelFetch(uInput,q,0));
      vec3 delta=view*(d-z)+vec3(vec2(q-at)*uSlope*d,0.);
      float dd=dot(delta,delta);
      float sinAngle=(dot(n,delta)-(.00039+.072*metre))*inversesqrt(max(dd,.0000001));
      float fade=max(0.,1.-44.*dd);
      high=max(high,(sinAngle-.035)*fade*fade);
    }
    sum+=high;
    dir=mat2(.5,.8660254,-.8660254,.5)*dir;
  }
  result.r=clamp(sum*(1./6.),0.,1.);
}
`;
  const finish =
    spatial +
    `
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy),size=textureSize(uInput,0);
  vec4 p=texelFetch(uInput,at,0);
  float z=depth(p);
  float dz=.0023+2.*z*uSlope.y;
  float total=0.,weight=0.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
    vec4 q=texelFetch(uInput,clamp(at+ivec2(x,y),ivec2(0),size-1),0);
    float d=(depth(q)-z)/dz;
    float w=1./(1.+d*d+.62*float(x*x+y*y));
    total+=q.r*w;
    weight+=w;
  }
  result=vec4(total/weight,0.,p.ba);
}
`;
  function create({ gl, program, texture, release, software }) {
    let capture, horizon, smooth;
    try {
      capture = program(captureVS, captureFS);
      horizon = program(screenVS, horizons);
      smooth = program(screenVS, finish);
    } catch {
      return null;
    }
    // Reuse unit 15 between passes. Motion rebinds its own attachments.
    const unit = 15,
      depth = gl.createRenderbuffer();
    release.push(() => gl.deleteRenderbuffer(depth));
    function target(linear) {
      const tx = texture(unit, true);
      const filter = linear ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer();
      release.push(() => gl.deleteFramebuffer(fb));
      return { tx, fb };
    }
    const a = target(false),
      b = target(false),
      c = target(true);
    const clear = new Float32Array([0.5, 0.5, 1, 1]);
    let w = 0,
      h = 0,
      ok = true,
      frames = 0;
    function allocate(width, height, moving) {
      const cap = software ? 234000 : moving ? 395000 : 780000;
      const scale = Math.min(0.75, Math.sqrt(cap / (width * height)));
      const x = Math.max(1, Math.round(width * scale)),
        y = Math.max(1, Math.round(height * scale));
      if (x === w && y === h) return;
      w = x;
      h = y;
      for (const { fb, tx } of [a, b, c]) {
        gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0);
        if (fb === a.fb) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
        }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          ok = false;
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          return;
        }
      }
    }
    function render(view, scene, width, height, moving, draw) {
      if (!ok || scene.plan || !view.view || (software && moving)) return false;
      gl.activeTexture(gl.TEXTURE0 + unit);
      allocate(width, height, moving);
      if (!ok) return false;
      // Preserve packed depth bytes even on drivers that dither RGBA8.
      gl.disable(gl.DITHER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb);
      gl.viewport(0, 0, w, h);
      gl.clearBufferfv(gl.COLOR, 0, clear);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(capture.p);
      gl.uniformMatrix4fv(capture.u.uVP, false, view.vp);
      gl.uniformMatrix4fv(capture.u.uView, false, view.view);
      gl.uniform1f(capture.u.uPantry, scene.cabinet || 0);
      draw();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindVertexArray(null);
      gl.disable(gl.DEPTH_TEST);
      function screen(shader, input, dest) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dest.fb);
        gl.bindTexture(gl.TEXTURE_2D, input.tx);
        gl.useProgram(shader.p);
        gl.uniform1i(shader.u.uInput, unit);
        gl.uniform2f(shader.u.uSlope, 2 / (w * view.projection[0]), 2 / (h * view.projection[5]));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      screen(horizon, a, b);
      screen(smooth, b, c);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.DITHER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, c.tx);
      gl.viewport(0, 0, width, height);
      frames++;
      return true;
    }
    function bind(unit, depth = false) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, depth ? a.tx : c.tx);
    }
    return {
      render,
      bind,
      surface: (unit) => bind(unit, true),
      info: () => ({ frames, width: w, height: h, ok }),
    };
  }
  S.HomeContact = Object.freeze({ create });
})(globalThis);
