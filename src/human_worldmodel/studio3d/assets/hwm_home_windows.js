/* Transparent window panes use the same metre coordinates as HomeRoom.
 * Reflect the room before drawing the real lens. Only the paths through
 * visible glass receive precipitation. No particles enter the simulation. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  // Wall axis, position along the axis, and rectangles (across, height).
  // The window above the sink faces west. The other two face north.
  const banks = [
    {
      axis: 2,
      at: -3.791,
      panes: [
        [-4.51, 0.082, 1.55, 2.45],
        [2.36, 1.18, 4.67, 2.45],
      ],
    },
    { axis: 0, at: -4.84, panes: [[-0.12, 1.09, 1.17, 2.01]] },
  ];
  const offset = (percent) => (S.HomeMap.sash.travel * percent) / 100;
  // A second pair of rails in front of the fixed mullions, with a recessed
  // reveal, a brushed pull, end caps and two countersunk fasteners.
  function sash(percent) {
    const { origin, end, y, track, pull } = S.HomeMap.sash;
    const m = S.HomeMesh.create();
    const { box, rod } = m,
      { metal, chrome } = S.HomeMesh.Mat;
    const width = end - origin,
      ink = 0x353637,
      gun = 0x686762,
      edge = 0xbab6ab;
    const x = origin + offset(percent);
    m.part(4, () =>
      m.group(x, 0, track, 0, () => {
        for (const side of [0, width]) {
          box(side, 1.264, 0, 0.05, 2.258, 0.054, ink, metal, 0.003, 1);
          box(side + 0.002, 1.264, 0.028, 0.037, 2.253, 0.007, gun, metal, 0.002, 1);
          box(side - 0.014, 1.264, 0.032, 0.004, 2.249, 0.002, edge, chrome);
        }
        for (const level of [0.169, 2.363]) {
          box(width * 0.5, level, 0, width - 0.05, 0.047, 0.048, ink, metal);
          box(width * 0.5, level + 0.011, 0.024, width - 0.05, 0.005, 0.004, edge, metal);
        }
        box(0, y, 0.037, 0.044, 0.365, 0.014, 0x211f1d, metal, 0.006);
        box(0, y, 0.046, 0.04, 0.359, 0.01, 0xa18b67, metal, 0.004);
        for (const k of [-1, 1]) {
          const a = y + k * 0.126;
          rod([0, a, 0.047], [0, a, 0.116], 0.014, 0x8e7858, metal, 16, 0.011);
          rod([0, a, 0.05], [0, a, 0.058], 0.017, 0x4b4135, metal, 16);
          rod([0, a, 0.105], [0, a, 0.114], 0.012, 0xe3c490, metal, 16);
          const b = y + k * 0.16;
          rod([0, b, 0.051], [0, b, 0.053], 0.0041, 0x514b42, metal, 12);
          box(0, b, 0.053, 0.0049, 0.001, 0.001, 0x211e1b, metal);
        }
        const c = 0xd6b787;
        m.post(0, y - 0.156, pull, 0.014, 0.312, c, metal, 20);
        for (const k of [-1, 1]) {
          m.ball(0, y + k * 0.156, pull, 0.014, 0.008, 0.014, c, metal, 16);
          m.post(0, y + k * 0.145 - 0.0015, pull, 0.0146, 0.003, ink, metal, 20);
        }
      }),
    );
    return m.patches;
  }
  // Compare the sight line at the fixed plane and the inner track.
  // Keep blowing rain visible through the gap, without wetting the air.
  const tracks = `uniform vec4 uTrack; // fixed left, right, inner depth and travel
float panelX(vec2 glassXZ){
 return uEye.x+(glassXZ.x-uEye.x)*(uTrack.z-uEye.z)/min(-.001,glassXZ.y-uEye.z);
}
`;
  function visible({ eye, vp }) {
    const list = [];
    for (const bank of banks) {
      if (eye[bank.axis] <= bank.at + 0.02) continue;
      const region = S.HomeVisibility.aperture({ eye, vp }, bank);
      if (region) list.push({ ...bank, region });
    }
    return list;
  }
  function reflect(view, { axis, at }) {
    const { Mat4 } = S.Math;
    const transform = Mat4.identity(),
      eye = view.eye.slice();
    transform[axis * 5] = -1;
    transform[12 + axis] = at * 2;
    eye[axis] = at * 2 - eye[axis];
    const vp = Mat4.multiply(view.vp, transform);
    return { eye, vp, inv: Mat4.invert(vp) };
  }
  const vertex = `#version 300 es
precision highp float;
uniform mat4 uVP;
uniform vec4 uRect;
uniform vec2 uWall;
out vec3 pos;
void main(){
 vec2 uv=vec2(gl_VertexID%2,gl_VertexID/2);
 vec2 p=mix(uRect.xy,uRect.zw,uv);
 pos=uWall.x>.5?vec3(p,uWall.y):vec3(uWall.y,p.y,p.x);
 gl_Position=uVP*vec4(pos,1.);
}
`;
  const glass = `#version 300 es
precision highp float;
in vec3 pos;
uniform sampler2D uReflected;
uniform vec3 uEye,uLight;
uniform vec2 uWall,uSize;
uniform float uMask,uEnabled;
${tracks}
out vec4 colour;
void main(){
 bool north=uWall.x>.5;
 float rail=panelX(pos.xz);
 bool gap=north && uTrack.w>0. && pos.x>uTrack.x && pos.x<uTrack.y && rail<uTrack.x+uTrack.w;
 if(uMask>.5){colour=north?vec4(1,0,gap?1:0,1):vec4(0,1,0,1);return;}
 if(gap)discard;
 vec3 dir=normalize(uEye-pos);
 float grazing=1.-abs(uWall.x>.5?dir.z:dir.x);
 float fresnel=grazing*grazing*grazing*grazing;
 vec2 uv=gl_FragCoord.xy/uSize;
 vec3 inside=texture(uReflected,uv).rgb;
 // At night a lit interior dominates the darker view outside. A second
 // faint offset image models the far interface of a double-glazed pane.
 vec2 off=(uWall.x>.5?dir.xy:dir.zy)*vec2(.002,.003);
 inside=mix(inside,texture(uReflected,uv+off).rgb,.19);
 float night=(1.-uLight.x)*(.21+.79*uLight.z);
 float k=.068+.343*night+.49*fresnel;
 if(north && uTrack.w>0. && pos.x>uTrack.y && rail<uTrack.y+uTrack.w)k=1.-(1.-k)*(1.-.77*k);
 vec3 tint=vec3(.56,.73,.815)*(.185+.84*uLight.x);
 colour=vec4(mix(tint,inside,.91*uEnabled),min(.82,k)*(.42+.58*uEnabled));
}
`;
  const shower = `#version 300 es
precision highp float;
in vec3 ray;
uniform vec3 uEye,uLight;
uniform sampler2D uBase,uVisible;
uniform vec2 uSize;
uniform float uSeconds,uSnow;
${tracks}
out vec4 colour;
float rand(vec2 id){
 vec3 p=fract(id.xyx*vec3(.1031,.1030,.0973));
 p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
// Parallel sheets measured outside the glass. The offset ray maintains
// depth parallax when walking past the window. Each column drifts through
// cells at a different speed so the paths never wrap in synchrony.
float fall(vec2 p, float layer, float pixel, float time){
 float snow=uSnow;
 float cell=mix(.298,.364,snow)+layer*.073;
 p.x+=p.y*mix(.18,.32,snow);
 if(snow>.5) p.x+=.06*sin(p.y*2.4+time*1.6+layer);
 vec2 q=p/cell;
 float column=rand(vec2(floor(q.x),layer+51.3));
 q.y+=mix(4.7,.87,snow)*time*(.82+.39*column)/cell;
 vec2 id=floor(q)+vec2(79.*layer,9.);
 vec2 f=fract(q)-.5;
 float size=rand(id+19.1);
 f.x-=(rand(id)-.5)*.8;
 f.y-=(rand(id+.75)-.5)*.61;
 f*=cell;
 float r=mix(.0018,.0089,snow)*(.51+.91*size);
 float h=mix(.037+.03*size,.001,snow);
 float aa=max(pixel*.61,.0009);
 float d=length(vec2(f.x,max(0.,abs(f.y)-h)));
 float a=1.-smoothstep(max(.0,r-aa),r+aa,d);
 return a*min(1.,r/aa)*(.5+.5*size);
}
// A pressed bead bends the city and the room behind it. Near the bottom
// the air/glass boundary creates a dark rim and a small catchlight.
vec4 drops(vec2 p,float cell,float seed,float px,float sec,float moving){
 float strip=floor(p.x/cell);
 float fall=rand(vec2(strip,seed+15.));
 float motion=moving*(sec*(.025+.058*fall)+fall*2.31);
 p.y+=motion+.008*moving*sin(sec*2.+fall*9.);
 vec2 q=p/vec2(cell,cell*(1.+1.9*moving));
 vec2 id=floor(q)+seed;
 float a=rand(id),b=rand(id+.432);
 vec2 f=(fract(q)-.5)*vec2(1.,1.+1.9*moving);
 f.x-=(a-.5)*.79;
 f.y-=moving<.5?(b-.5)*.76:-.58;
 f.x+=.018*sin(p.y*83.+strip*6.)*moving;
 float r=.016+.062*pow(rand(id+4.786),2.);
 r+=.016*moving;
 vec2 n=f/r;
 n.y*=1.-moving*.4;
 float d=length(n);
 float aa=clamp(px/cell/r,.095,2.6);
 float body=1.-smoothstep(max(.0,1.-aa*.6),1.+aa*.6,d);
 float light=1.-smoothstep(.02,.31+aa*.43,length(n-vec2(-.14,.5)));
 float edge=smoothstep(.55,1.,d);
 float gain=(light*.62-.17*edge-.17*n.y)*body;
 if(moving>.5){
   float trail=1.-smoothstep(.002,.016+px/cell,abs(f.x));
   gain+=.084*trail*smoothstep(.03,.12,f.y)*(1.-smoothstep(.12,1.34,f.y));
 }
 float coverage=min(1.,1.43/aa);
 return vec4(n*body,gain,body)*coverage;
}
void main(){
 vec2 uv=gl_FragCoord.xy/uSize;
 vec3 base=texture(uBase,uv).rgb;
 vec3 mask=texture(uVisible,uv).rgb;
 float alpha=max(mask.x,mask.y);
 if(alpha<.002){colour=vec4(base,1.);return;}
 bool north=mask.x>mask.y;
 vec3 d=north?ray:ray.zyx;
 vec3 eye=north?uEye:uEye.zyx;
 float distance=eye.z+(north?3.791:4.84);
 vec2 stepRay=d.xy/max(-d.z,.01);
 vec2 p=eye.xy+stepRay*distance;
 float pixel=clamp(length(d)/max(-d.z,.01)*distance*1.21/uSize.y,.00015,.042);
 float time=uSeconds;
 float flakes=.0;
 for(int i=0;i<5;i++) {
   float z=.21+float(i)*(.71+.37*float(i));
   flakes+=fall(p+stepRay*z,float(i),pixel*(1.+z/distance),time);
 }
 float daylight=uLight.x;
 vec3 snow=vec3(.936,.972,1.)*(.72+.28*daylight);
 vec3 outside=mix(base,snow,min(1.,flakes*mix(.75,.986,uSnow)));
 if(mask.z>.5*alpha){colour=vec4(mix(base,outside,alpha),1.);return;}
 if(north && uTrack.w>0.){
    float rail=panelX(vec2(p.x,-3.791));
    if(rail>=uTrack.x+uTrack.w && rail<=uTrack.y+uTrack.w)p.x=rail-uTrack.w;
 }
 if(uSnow<.5) {
    vec4 bead=drops(p,.079,2.,pixel,time,0.);
    bead+=drops(p,.039,7.5,pixel,time,0.)*.68;
    bead+=drops(p,.136,12.5,pixel,time,1.);
    vec2 offset=bead.xy*vec2(.023,.033)/(.46+distance*.21);
    vec3 bent=texture(uBase,uv-offset).rgb;
    vec3 edge=texture(uVisible,uv-offset).rgb;
    float onGlass=north?max(0.,edge.r-edge.b):edge.g;
    outside=mix(outside,bent,min(.92,bead.w*onGlass));
    outside+=bead.z*vec3(.88,.95,1.);
 }else{
   // Soft frost gathers at the sill and the sash.
   vec2 extent=north?(p.x<1.96?vec2(-4.51,.082):vec2(2.36,1.18)):vec2(-.12,1.09);
   float width=north?(p.x<1.96?1.515:1.155):.645;
   float border=min(p.y-extent.y,(.5-abs(fract((p.x-extent.x)/width)-.5))*width);
   float grain=rand(floor(p*390.));
   float frost=1.-smoothstep(.027,.134,border+.045*grain+.016*sin(13.*p.x));
   outside=mix(outside,snow,.25*frost);
 }
 colour=vec4(mix(base,outside,alpha),1.);
}
`;
  function create({ gl, program, texture, target, software }) {
    const panes = program(vertex, glass);
    const reflected = [target(8), target(9)];
    let rain = null,
      backdrop = null,
      mask = null,
      frame = null,
      cache = null;
    let reflectedViews = 0,
      showers = 0;
    const visibility = gl.createQuery();
    let fence = null;
    function release() {
      if (fence) gl.deleteSync(fence);
      fence = null;
    }
    function layer(unit) {
      const tx = texture(unit, true);
      for (const edge of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, edge, gl.CLAMP_TO_EDGE);
      let w = 0,
        h = 0;
      return (width, height) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tx);
        if (w !== width || h !== height) {
          // The antialiased canvas is opaque RGB. Accept both it and
          // the RGBA motion buffer as copy sources.
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, width, height, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
          w = width;
          h = height;
        }
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
      };
    }
    function prepare(view, scene, day, w, h, moving, draw) {
      cache = null;
      release();
      const list = scene.plan || scene.cabinet ? [] : visible(view);
      const wet = scene.sky === 'rain' || scene.sky === 'snow';
      const { origin, end, track } = S.HomeMap.sash;
      frame = {
        view,
        list,
        day,
        w,
        h,
        wet,
        snow: scene.sky === 'snow',
        moving,
        track: [origin, end, track, offset(scene.opening || 0)],
      };
      // The small eye-level mirror and the north and west banks of windows
      // have separate targets. Never sample a texture still being rendered.
      for (const bank of list) {
        const [l, b, r, t] = bank.region;
        const area = (r - l) * (t - b);
        if (area < 0.0001 || (software && moving)) continue;
        const i = bank.axis === 2 ? 0 : 1;
        const scale = Math.min(software ? 0.51 : 0.72, Math.sqrt((software ? 204800 : 506880) / (w * h)));
        const x = Math.max(1, Math.round(w * scale)),
          y = Math.max(1, Math.round(h * scale));
        if (!reflected[i](x, y)) continue;
        const { scissor, frame: clip } = S.HomeRender.mirrorRect(bank.region, x, y);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(...scissor);
        draw(reflect(view, bank), x, y, clip, bank);
        gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        bank.unit = 8 + i;
        reflectedViews++;
      }
    }
    function drawPanes(maskOnly) {
      const { list, view, w, h, day } = frame;
      const { p, u } = panes;
      gl.useProgram(p);
      gl.bindVertexArray(null);
      gl.uniformMatrix4fv(u.uVP, false, view.vp);
      gl.uniform1f(u.uMask, maskOnly ? 1 : 0);
      gl.uniform4fv(u.uTrack, frame.track);
      gl.uniform3fv(u.uEye, view.eye);
      gl.uniform3fv(u.uLight, day);
      gl.uniform2f(u.uSize, w, h);
      for (const bank of list) {
        gl.uniform2f(u.uWall, bank.axis, bank.at);
        // Unit 9 doubles as the moving curtain depth map during the
        // room pass. Restore this window reflection before sampling it.
        if (bank.unit === 9) reflected[1].attach();
        gl.uniform1i(u.uReflected, bank.unit || 8);
        gl.uniform1f(u.uEnabled, bank.unit ? 1 : 0);
        for (const bounds of bank.panes) {
          gl.uniform4fv(u.uRect, bounds);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
    }
    function finish(seconds) {
      if (!frame.list.length) return;
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawPanes(false);
      gl.disable(gl.BLEND);
      if (frame.wet) {
        // Resolve the finished, antialiased scene once. Keep its depth
        // attachment to mark just the glass pixels, with the mullions,
        // curtains, hands and furnishings still occluding precipitation.
        if (!rain) {
          rain = program(S.HomeMaterials.background, shower);
          backdrop = layer(10);
          mask = layer(11);
        }
        const { w, h } = frame;
        backdrop(w, h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        // A view can face the window through an opaque partition.
        // Check coverage asynchronously before animating the next frame.
        if (visibility && !frame.moving) gl.beginQuery(gl.ANY_SAMPLES_PASSED, visibility);
        drawPanes(true);
        if (visibility && !frame.moving) gl.endQuery(gl.ANY_SAMPLES_PASSED);
        mask(w, h);
        cache = frame;
        compose(seconds);
        if (frame.moving) cache = null;
      }
      gl.depthMask(true);
    }
    function animate(seconds) {
      if (!cache) return false;
      if (
        visibility &&
        gl.getQueryParameter(visibility, gl.QUERY_RESULT_AVAILABLE) &&
        !gl.getQueryParameter(visibility, gl.QUERY_RESULT)
      ) {
        release();
        cache = null;
        return false;
      }
      // Never queue a backlog of full-screen copies on a slow driver.
      if (fence && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return true;
      release();
      compose(seconds);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      return true;
    }
    function compose(seconds) {
      const { p, u } = rain;
      const { view, w, h, day, snow } = cache;
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uInv, false, view.inv);
      gl.uniform3fv(u.uEye, view.eye);
      gl.uniform3fv(u.uLight, day);
      gl.uniform2f(u.uSize, w, h);
      gl.uniform1i(u.uBase, 10);
      gl.uniform1i(u.uVisible, 11);
      gl.uniform1f(u.uSeconds, seconds);
      gl.uniform4fv(u.uTrack, cache.track);
      gl.uniform1f(u.uSnow, snow ? 1 : 0);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      showers++;
    }
    return {
      prepare,
      finish,
      dispose() {
        release();
        if (visibility) gl.deleteQuery(visibility);
        cache = null;
      },
      animate,
      info: () => ({ windows: frame?.list.length || 0, reflectedViews, showers, weatherMotion: !!cache }),
    };
  }
  S.HomeWindows = Object.freeze({ visible, reflect, create, sash });
})(globalThis);
