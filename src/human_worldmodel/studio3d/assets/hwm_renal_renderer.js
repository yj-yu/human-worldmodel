/* Shared deferred renderer for tissue surfaces, with renal defaults.
 * World-space texture, screen-space contact shadows, illustrative flow cue.
 * No patient material. The synthetic glomerulus does not determine numerical renal fluxes. */
(function (S) {
  'use strict';
  function project(v, width, height) {
    const ca = Math.cos(v.yaw),
      sa = Math.sin(v.yaw),
      cb = Math.cos(v.pitch),
      sb = Math.sin(v.pitch);
    const rotation = new Float32Array([ca, sa * sb, -sa * cb, 0, cb, sb, sa, -ca * sb, ca * cb]);
    const [spanX, spanY] = v.extent || (v.tract ? [340, 463] : [412, 269]);
    const unit = Math.min(width / spanX, height / spanY) * v.zoom;
    const tx = unit * v.dx + width / 2,
      ty = unit * v.dy + height / 2;
    function point([x, y, z]) {
      return [
        tx + unit * (ca * x + sa * z),
        ty + unit * (sa * sb * x + cb * y - ca * sb * z),
        -sa * cb * x + sb * y + ca * cb * z,
      ];
    }
    return { rotation, unit, tx, ty, point, width, height };
  }
  const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 params;
uniform mat3 rot;
uniform vec4 frame;
out vec3 n;
out vec3 p;
out float depth;
out vec4 aux;
void main(){
  p=pos;
  n=rot*normal;
  aux=params;
  vec3 v=rot*pos;
  depth=v.z;
  gl_Position=vec4(v.xy*frame.xy+frame.zw,-v.z/320.,1.);
}
`;
  const buffers = `#version 300 es
precision highp float;
in vec3 n;
in vec3 p;
in float depth;
in vec4 aux;
uniform float section;
uniform float opening;
layout(location=0) out vec4 g;
layout(location=1) out vec4 field;
void main(){
  float k=floor(aux.x+0.5);
  bool sheet=k==9.;
  float d=section-depth;
  // A mobile window through the front of Bowman's capsule, and a
  // fixed longitudinal opening to show the inside of the tubular neck.
  if(sheet)d=min(d,opening-depth+0.08*p.y-0.15*p.x);
  if(d<0.)discard;
  vec3 norm=normalize(n);
  float face=norm.z<0.?1.:0.;
  g=vec4(norm.xy*(face>.5?-.5:.5)+.5,aux.y,(k+1.)/255.);
  field=vec4(aux.zw,face,1.-smoothstep(0.04,1.2,d));
}
`;
  const screen = `#version 300 es
void main(){
 vec2 xy=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 gl_Position=vec4(xy*2.-1.,0.,1.);
}
`;
  const renalMaterial = `
 if(k<7) {
   float perfusion=smoothstep(.13,.89,f.x);
   color=mix(vec3(.842,.229,.14),vec3(.59,.067,.189),perfusion);
   color=mix(color,vec3(.82,.176,.185),.38*sin(perfusion*3.14));
   color+=vec3(.22,.16,.115)*variation;
   transmission=.46;
   signalStrength=pulse*.84;
   fine=.095;
 } else if(k==7 || k==8){
   color=mix(vec3(.53,.865,.784),vec3(1.,.865,.562),f.y);
   float nucleus=smoothstep(.64,.84,f.x+b.y*.17);
   if(k==7)color=mix(color,vec3(.29,.47,.48)+f.y*vec3(.147,.06,-.082),nucleus*.88);
   if(k==8)color=mix(color,vec3(.98,.85,.64),f.x*.49);
   color+=variation*.21;
   shine=.51;
   fine=.12;
   transmission=.18;
 } else if(k==9) {
   vec2 cell=mosaic(p*.067+.07*a);
   float border=exp(-32.*cell.y);
   float nucleus=exp(-16.*cell.x);
   color=mix(vec3(.178,.417,.522),vec3(.45,.739,.831),a.y*.53+.49);
   color+=border*vec3(.156,.16,.127)-nucleus*vec3(.13,.205,.147);
   color+=.055*exp(-210.*abs(cell.x-.055));
   float fiber=sin(.65*p.x+.32*p.z+4.*a.x+2.*b.y);
   color+=fiber*.022+c*.07;
   fine=.14;
   scatter=.79;
   shine=.5;
 } else if(k==18) {
   float t=f.y;
   float phase=f.x*9.2+.026*b.x+.137*sin(5.*t+26.*f.x)+.15*t;
   float seam=abs(fract(phase)-.5);
   float body=length(vec2(seam,t-.42+.08*sin(f.x*14.)));
   float nucleus=1.-smoothstep(.115,.197,body);
   color=mix(vec3(.97,.674,.383),vec3(.875,.502,.258),t)+variation*.12;
   color+=.093*smoothstep(.423,.5,seam);
   color=mix(color,vec3(.58,.221,.175),.81*nucleus);
   color+=.18*smoothstep(.81,.985,t);
   shine=.28;
   fine=.12;
 } else if(k<12) {
   color=mix(vec3(.88,.53,.25),vec3(.99,.82,.62),.45+a.z+.21*b.x);
   if(k==11){
     color*=vec3(.96,.716,.516);
     color+=.17*tissue(.216*p);
     color+=.082*sin(f.y*tau*8.+f.x*5.+.7*b.y);
   }
   fine=.23;
   shine=.42;
   signalStrength=k==11?wave(.85+f.x*.18)*.8:0.;
 } else if(k==12 || k==15) {
   color=k==12?vec3(.153,.405,.592):vec3(.81,.189,.144);
   transmission=.36;
   shine=.8;
 } else if(k==13){
   color=vec3(.635,.181,.142)+.27*variation;
   color+=vec3(.24,.085,.037)*a.z;
   transmission=.35;
   signalStrength=signal.z*.28;
 } else if(k==14){
   color=vec3(.85,.62,.33)+.14*variation;
   signalStrength=.18+signal.y*.72+pulse*.84;
 } else if(k==16){
   color=mix(vec3(.81,.45,.28),vec3(.157,.73,.716),signal.x)+variation*.20;
   fine=.15;
   signalStrength=signal.x*.32;
 } else color=vec3(.755,.487,.273);
`;
  const material = (style) => `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D shape;
uniform sampler2D field;
uniform highp sampler2D zbuf;
uniform sampler3D grains;
uniform mat3 rot;
uniform vec4 rect;
uniform float scale;
uniform float clock;
uniform vec3 signal;
uniform float uUrine[17];
uniform float selected;
uniform bool macro;
out vec4 result;
const float tau=6.28318530718;
float d(vec2 uv){return (0.5-texture(zbuf,uv).x)*640.;}
vec3 tissue(vec3 p){return texture(grains,p).rgb-.5;}
float shadow(vec3 norm,vec2 pixel,float depth,float radius){
 float sum=0.;
 float noise=fract(52.982*fract(dot(pixel,vec2(.0671,.00583))));
 vec2 dir=vec2(cos(noise*tau),sin(noise*tau));
 float r=radius*scale;
 for(int j=0;j<14;j++){
   float t=(float(j)+noise)*.07142857;
   vec2 stepXY=dir*max(1.45,t*t*r);
   float z=d((pixel+stepXY)/rect.xy);
   vec3 delta=vec3(stepXY/scale,z-depth);
   float dist=max(length(delta),.0001);
   sum+=max(0.,dot(delta,norm)/dist-.065)*(1.-smoothstep(.3*radius,1.5*radius,dist));
   dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
 }
 return max(.31,1.-sum*.164);
}
// Jittered neighbourhood for the thin epithelial mosaic on the capsule.
// The texture is schematic and does not represent counted or imaged cells.
vec2 mosaic(vec3 p) {
 vec3 u=fract(p),base=floor(p);
 float a=3.,b=4.;
 for(int z=-1;z<2;z++)
   for(int y=-1;y<2;y++)
     for(int x=-1;x<2;x++){
       vec3 off=vec3(float(x),float(y),float(z));
       vec3 delta=off+.2+.6*textureLod(grains,(base+off+.5)/32.,0.).xyz-u;
       float g=dot(delta,delta);
       b=min(b,max(a,g));
       a=min(a,g);
     }
 return vec2(a,sqrt(b)-sqrt(a));
}
vec3 background(vec2 pixel){
 vec2 a=pixel/rect.xy-.5;
 float light=exp(-2.8*dot(a,a));
 return vec3(.018,.036,.064)+light*vec3(.052,.108,.132)+a.y*vec3(.018,.022,.041);
}
float wave(float phase){
 if(clock<0.)return 0.;
 float v=fract(phase-clock+.5)-.5;
 return .88*exp(-620.*v*v)+.21*exp(-98.*v*v);
}
void main(){
 vec2 pixel=gl_FragCoord.xy,uv=pixel/rect.xy;
 vec4 g=texture(shape,uv);
 vec3 sky=background(pixel);
 if(g.a<.001){result=vec4(sky,1.);return;}
 vec4 f=texture(field,uv);
 int k=int(round(g.a*255.))-1;
 float z=d(uv);
 vec2 xy=(pixel-rect.zw)/scale;
 vec3 p=transpose(rot)*vec3(xy,z);
 vec2 u=g.xy*2.-1.;
 vec3 N=normalize(vec3(u,sqrt(max(0.,1.-dot(u,u)))));
 vec3 a=tissue(.007*p),b=tissue(p*.045),c=tissue(p*.126);
 float variation=.56*a.x+.24*b.y+.20*c.x;
 vec3 color;
 float transmission=.25,shine=.62,fine=.072,signalStrength=0.;
 float pulse=wave(f.x);
 float scatter=1.;
 ${style?.material ?? renalMaterial}
 // Map a one-minute delay line along the atlas superior-inferior
 // coordinate. This is a tracer display, not a local velocity estimate.
 if(macro && uUrine[0]>=0. && (k==13 || k==14 || k==16)){
   float dye=k==16?uUrine[1]:uUrine[2];
   if(k==14){
     int slot=clamp(int(floor(f.x*uUrine[0])),0,max(0,int(uUrine[0])-1));
     dye=uUrine[0]>0.?uUrine[2+slot]:-1.;
   }
   if(dye>=0.){
     vec3 cold=vec3(.18,.48,.83), mid=vec3(.16,.84,.71), hot=vec3(1.,.51,.18);
     vec3 heat=mix(mix(cold,mid,min(1.,dye*2.)),hot,max(0.,dye*2.-1.));
     color=mix(color,heat,k==13?.56:.93)+.13*variation;
     signalStrength=.07+dye*.14+(k==14?.7*pulse:0.);
   }
 }
 float ao=shadow(N,pixel,z,macro?17.:8.4);
 vec3 n=normalize(N+rot*(a*.08+b*fine+c*(.55*fine)));
 float forward=max(0.,n.z);
 float edge=pow(max(0.,1.-forward),3.);
 float base=.81*pow(g.b,1.39)+.19;
 float cavity=pow(ao,1.06)*base;
 vec3 key=normalize(vec3(-.54,.74,.66));
 vec3 rear=normalize(vec3(.72,.46,-.57));
 vec3 low=normalize(vec3(.42,-.75,.38));
 float diffuse=max(0.,dot(n,key)*.79+.21);
 float rim=max(0.,dot(n,rear));
 float bounce=max(0.,dot(n,low));
 vec3 irradiance=vec3(.152,.173,.183)+diffuse*vec3(.93,.88,.80)+rim*vec3(.36,.56,.77)+bounce*vec3(.32,.24,.24);
 vec3 skin=color*irradiance*mix(cavity,sqrt(cavity),transmission);
 skin+=transmission*vec3(.265,.075,.032)*(1.-diffuse)*(.17+.83*base);
 float gloss=max(0.,dot(n,normalize(key+vec3(0.,0.,1.))));
 float hair=max(0.,dot(n,normalize(rear+vec3(0.,0.,1.))));
 float spec=.47*pow(gloss,79.)+.18*pow(gloss,14.);
 vec3 specular=shine*cavity*(spec*vec3(1.,.975,.88)+pow(hair,35.)*vec3(.365,.55,.68));
 skin=skin*scatter+specular+edge*vec3(.18,.31,.36)*cavity;
 skin+=signalStrength*vec3(.38,.27,.109)*(.4+.6*cavity);
 skin=mix(skin,vec3(.98,.854,.649),f.w*(k==9?.98:.74));
 if(selected>=0. && abs(float(k)-selected)<.5)skin+=vec3(.24,.39,.31)*(.21+edge);
 skin=mix(skin,sky,.134*smoothstep(0.,140.,-z));
 ${style?.finish || ''}
 skin=skin*(1.+max(skin-.83,vec3(0.))*.22)/(1.+max(skin-.83,vec3(0.))*.54);
 result=vec4(skin,1.);
}
`;

  const noUrine = new Float32Array(17).fill(-1);
  function shaderProgram(gl, vs, fs) {
    const handle = gl.createProgram();
    for (const [kind, code] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      gl.attachShader(handle, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const reason = [
        gl.getProgramInfoLog(handle),
        ...gl.getAttachedShaders(handle).map((s) => gl.getShaderInfoLog(s)),
      ];
      gl.deleteProgram(handle);
      throw Error(reason.join(' '));
    }
    const names = new Map();
    return {
      use() {
        gl.useProgram(handle);
      },
      loc(key) {
        if (!names.has(key)) names.set(key, gl.getUniformLocation(handle, key));
        return names.get(key);
      },
      handle,
    };
  }
  function hardware(gl, style) {
    const geometry = shaderProgram(gl, vertex, buffers);
    const shade = shaderProgram(gl, screen, material(style));
    const framebuffer = gl.createFramebuffer(),
      maps = [];
    function texture(slot, type = gl.TEXTURE_2D) {
      const tex = gl.createTexture();
      maps[slot] = tex;
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(type, tex);
      return tex;
    }
    const store = new Map();
    function upload(m) {
      const initial = !store.has(m);
      const record = store.get(m) || { vao: gl.createVertexArray(), buffers: [] };
      gl.bindVertexArray(record.vao);
      function bind(slot, array, size) {
        const target = size ? gl.ARRAY_BUFFER : gl.ELEMENT_ARRAY_BUFFER;
        const b = (record.buffers[slot] ??= gl.createBuffer());
        gl.bindBuffer(target, b);
        if (initial) gl.bufferData(target, array, gl.STATIC_DRAW);
        else gl.bufferSubData(target, 0, array);
        if (size && initial) {
          gl.enableVertexAttribArray(slot);
          gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 0, 0);
        }
      }
      bind(0, m.positions, 3);
      bind(1, m.normals, 3);
      if (initial) {
        bind(2, m.data, 4);
        bind(3, m.indices, 0);
      }
      gl.bindVertexArray(null);
      store.set(m, record);
      cached = '';
    }
    shade.use();
    ['shape', 'field', 'zbuf', 'grains'].forEach((k, i) => gl.uniform1i(shade.loc(k), i));
    // Tiling, band-limited variation. Sampling in object space prevents
    // texture swimming while orbiting. No images or external requests.
    let seed = 98331;
    const noise = Uint8Array.from({ length: 32 * 32 * 32 * 4 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed >>> 24;
    });
    texture(3, gl.TEXTURE_3D);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 32, 32, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_3D);
    let width = 0,
      height = 0,
      cached = '';
    function resize(w, h) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      for (let i = 0; i < 3; i++) {
        if (maps[i]) gl.deleteTexture(maps[i]);
        const t = texture(i);
        const target = gl.TEXTURE_2D;
        for (const k of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER])
          gl.texParameteri(target, k, gl.NEAREST);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, k, gl.CLAMP_TO_EDGE);
        if (i === 2)
          gl.texImage2D(target, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        else gl.texImage2D(target, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          i === 2 ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0 + i,
          target,
          t,
          0,
        );
      }
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Missing renal depth surface');
      width = w;
      height = h;
      gl.viewport(0, 0, w, h);
    }
    function draw(meshes, v, view, key) {
      const { rotation, unit, tx, ty, width: w, height: h } = view;
      if (width !== w || height !== h) {
        resize(w, h);
        cached = '';
      }
      if (cached !== key) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        geometry.use();
        gl.uniformMatrix3fv(geometry.loc('rot'), false, rotation);
        gl.uniform4f(
          geometry.loc('frame'),
          (2 * unit) / w,
          (2 * unit) / h,
          (tx * 2) / w - 1,
          (ty * 2) / h - 1,
        );
        gl.uniform1f(geometry.loc('section'), v.section);
        gl.uniform1f(geometry.loc('opening'), v.opening);
        for (const m of meshes) {
          if (!store.has(m)) upload(m);
          gl.bindVertexArray(store.get(m).vao);
          gl.drawElements(gl.TRIANGLES, m.indices.length, gl.UNSIGNED_INT, 0);
        }
        gl.bindVertexArray(null);
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        cached = key;
      }
      shade.use();
      gl.uniformMatrix3fv(shade.loc('rot'), false, rotation);
      gl.uniform4f(shade.loc('rect'), w, h, tx, ty);
      gl.uniform1f(shade.loc('scale'), unit);
      gl.uniform1f(shade.loc('clock'), v.phase);
      gl.uniform1i(shade.loc('macro'), v.tract ? 1 : 0);
      gl.uniform3fv(shade.loc('signal'), v.signal);
      gl.uniform1fv(shade.loc('uUrine[0]'), v.stain || noUrine);
      gl.uniform1f(shade.loc('selected'), v.selected);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function pick(x, y) {
      const a = new Uint8Array(4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return a[3] - 1;
    }
    // Read a complete ID image on demand for multiple annotations. An
    // occluded or clipped layer has no visible samples and gets no pin.
    function visible() {
      const pixels = new Uint8Array(4 * width * height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const ids = new Int8Array(width * height);
      for (let i = 0; i < ids.length; i++) ids[i] = pixels[4 * i + 3] - 1;
      return ids;
    }
    function release(m) {
      const record = store.get(m);
      if (!record) return;
      for (const b of record.buffers) gl.deleteBuffer(b);
      gl.deleteVertexArray(record.vao);
      store.delete(m);
      cached = '';
    }
    function dispose() {
      gl.deleteProgram(geometry.handle);
      gl.deleteProgram(shade.handle);
      gl.deleteFramebuffer(framebuffer);
      for (const m of maps) gl.deleteTexture(m);
      for (const m of store.keys()) release(m);
    }
    return { draw, upload, pick, dispose, release, visible };
  }

  // 2D canvas fallback uses the exact same vertices, depth ordering, cut
  // planes and picking IDs. Cache the lit surface between pulse frames.
  function raster(ctx, style) {
    let packed,
      kind,
      depth,
      phase,
      rgb,
      cacheKey = '',
      size = 0;
    let xyz = new Float32Array(),
      normal = new Float32Array();
    const shades = [
      [208, 58, 37],
      [211, 58, 45],
      [213, 53, 43],
      [196, 41, 46],
      [173, 32, 49],
      [163, 25, 51],
      [145, 18, 58],
      [187, 209, 160],
      [222, 220, 173],
      [77, 146, 175],
      [245, 191, 121],
      [216, 141, 77],
      [47, 105, 152],
      [165, 51, 43],
      [233, 178, 97],
      [209, 45, 37],
      [209, 122, 75],
      [193, 130, 78],
      [237, 168, 97],
    ];
    function layerTriangle(mesh, v, proj) {
      const { rotation: m, unit, width: w, height: h, tx, ty } = proj;
      const { positions: p, normals: n, indices: t, data: a } = mesh;
      if (xyz.length < p.length) {
        xyz = new Float32Array(p.length);
        normal = new Float32Array(p.length);
      }
      for (let i = 0; i < p.length; i += 3) {
        xyz[i] = tx - 0.5 + unit * (p[i] * m[0] + p[i + 1] * m[3] + p[i + 2] * m[6]);
        xyz[i + 1] = ty - 0.5 + unit * (p[i] * m[1] + p[i + 1] * m[4] + p[i + 2] * m[7]);
        xyz[i + 2] = p[i] * m[2] + p[i + 1] * m[5] + p[i + 2] * m[8];
        for (let j = 0; j < 3; j++) normal[i + j] = n[i] * m[j] + n[i + 1] * m[j + 3] + n[i + 2] * m[j + 6];
      }
      for (let f = 0; f < t.length; f += 3) {
        const i = t[f] * 3,
          j = t[f + 1] * 3,
          l = t[f + 2] * 3;
        const x = xyz[i],
          y = xyz[i + 1],
          x1 = xyz[j],
          y1 = xyz[j + 1],
          x2 = xyz[l],
          y2 = xyz[l + 1];
        const x0 = Math.max(0, Math.ceil(Math.min(x, x1, x2))),
          xEnd = Math.min(w - 1, Math.max(x, x1, x2));
        if (x0 > xEnd) continue;
        const y0 = Math.max(0, Math.ceil(Math.min(y, y1, y2))),
          yEnd = Math.min(h - 1, Math.max(y, y1, y2));
        if (y0 > yEnd) continue;
        const div = (x1 - x) * (y2 - y) - (x2 - x) * (y1 - y);
        if (!div) continue;
        const u = (y2 - y) / div,
          r = (x - x2) / div,
          b = (y - y1) / div,
          c = (x1 - x) / div;
        const A = t[f] * 4,
          B = t[f + 1] * 4,
          C = t[f + 2] * 4;
        const k = Math.round((a[A] + a[B] + a[C]) / 3);
        for (let Y = y0; Y <= yEnd; Y++) {
          let beta = (x0 - x) * u + (Y - y) * r,
            gamma = (x0 - x) * b + (Y - y) * c;
          for (let X = x0; X <= xEnd; X++, beta += u, gamma += b) {
            if (beta < 0 || gamma < 0 || beta + gamma > 1) continue;
            const alpha = 1 - beta - gamma;
            const index = Y * w + X;
            const z = alpha * xyz[i + 2] + beta * xyz[j + 2] + gamma * xyz[l + 2];
            if (z <= depth[index] || z > v.section) continue;
            if (
              k === 9 &&
              z >
                v.opening +
                  0.08 * (alpha * p[i + 1] + beta * p[j + 1] + gamma * p[l + 1]) -
                  0.15 * (alpha * p[i] + beta * p[j] + gamma * p[l])
            )
              continue;
            depth[index] = z;
            kind[index] = k;
            const nx = normal[i] * alpha + normal[j] * beta + normal[l] * gamma;
            const ny = normal[i + 1] * alpha + normal[j + 1] * beta + normal[l + 1] * gamma;
            const nz = normal[i + 2] * alpha + normal[j + 2] * beta + normal[l + 2] * gamma;
            const s = (nz < 0 ? -1 : 1) / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-7);
            const ao = a[A + 1] * alpha + a[B + 1] * beta + a[C + 1] * gamma;
            const path = a[A + 2] * alpha + a[B + 2] * beta + a[C + 2] * gamma;
            const seed = a[A + 3] * alpha + a[B + 3] * beta + a[C + 3] * gamma;
            phase[index] = path;
            const diffuse = Math.max(0, 0.23 + s * (-0.4 * nx + 0.57 * ny + 0.49 * nz));
            const gloss = Math.max(0, s * (-0.259 * nx + 0.358 * ny + 0.897 * nz));
            const q = gloss * gloss * gloss * gloss,
              q4 = q * q * q * q;
            const shine = ao * (38 * q4 + 63 * q4 * q4 * q4 * q4);
            const base =
              (0.29 + 0.75 * ao) *
              (0.22 + 0.87 * diffuse + 0.34 * Math.max(0, (0.74 * nx + 0.38 * ny - 0.55 * nz) * s));
            let [red, green, blue] = style ? style.color(k, path, seed) : shades[k];
            if (k === 7 || k === 8) {
              red += seed * 76 - 39;
              blue += 38 - 67 * seed;
              if (k === 7 && path > 0.73) {
                red *= 0.54;
                green *= 0.76;
                blue *= 0.83;
              }
            } else if (k === 18) {
              const h = ((path * 9.2 + 0.12 * Math.sin(5 * seed + path * 26)) % 1) - 0.5;
              if (h * h + (seed - 0.43) ** 2 < 0.023) {
                green *= 0.49;
                red *= 0.72;
              }
            } else if (k === 3) {
              red += (0.5 - path) * 87;
              green += (0.5 - path) * 45;
            }
            const rim = (1 - nz * s) ** 3 * ao;
            const cut = z > v.section - 0.66 ? 87 : 0;
            rgb[index * 3] = base * red + shine + rim * 38 + cut + 14;
            rgb[index * 3 + 1] = base * green + shine + rim * 63 + cut + 4;
            rgb[index * 3 + 2] = base * blue + shine + rim * 72 + cut * 0.67 + 5;
          }
        }
      }
    }
    function draw(meshes, v, proj, key) {
      const { width: w, height: h } = proj;
      if (size !== w * h || packed?.width !== w) {
        size = w * h;
        packed = ctx.createImageData(w, h);
        kind = new Int8Array(size);
        depth = new Float32Array(size);
        phase = new Float32Array(size);
        rgb = new Float32Array(3 * size);
        cacheKey = '';
      }
      const pixels = packed.data;
      if (key !== cacheKey) {
        kind.fill(-1);
        depth.fill(-Infinity);
        for (const mesh of meshes) layerTriangle(mesh, v, proj);
        const radius = Math.ceil((v.tract ? 4.4 : 1.72) * proj.unit);
        const steps = [
          radius,
          -radius,
          radius * w,
          -radius * w,
          radius * (w + 1),
          radius * (w - 1),
          radius * (1 - w),
          radius * (-w - 1),
        ];
        for (let j = 0; j < size; j++) {
          const x = j % w,
            y = (j - x) / w,
            index = 4 * ((h - y - 1) * w + x);
          pixels[index + 3] = 255;
          if (kind[j] < 0) {
            const light = Math.exp(-2.8 * ((x / w - 0.5) ** 2 + (y / h - 0.5) ** 2));
            pixels[index] = 5 + 13 * light;
            pixels[index + 1] = 9 + 27 * light;
            pixels[index + 2] = 16 + 34 * light;
            continue;
          }
          let factor = 1;
          if (x >= radius && x + radius < w)
            for (const step of steps) {
              const dz = depth[j + step] - depth[j];
              if (dz > 1.1 && dz < 11) factor -= 0.044;
            }
          for (let k = 0; k < 3; k++) rgb[3 * j + k] *= factor;
        }
        cacheKey = key;
      }
      for (let j = 0; j < size; j++) {
        const k = kind[j];
        if (k < 0) continue;
        const x = j % w,
          index = 4 * ((h - 1) * w + 2 * x - j);
        let light = k === v.selected ? 31 : 0;
        if (v.phase >= 0 && (k < 7 || k === 11 || k === 14)) {
          const delta = (k === 11 ? 0.85 + phase[j] * 0.18 : phase[j]) - v.phase;
          light += Math.max(0, 1 - 21 * Math.abs(delta - Math.round(delta))) * 76;
        }
        if (k === 13) light += v.signal[2] * 20;
        if (k === 14) light += v.signal[1] * 60;
        const dye = v.tract && v.stain;
        if (dye && (k === 13 || k === 14 || k === 16)) {
          const level =
            k === 13
              ? dye[2]
              : k === 16
                ? dye[1]
                : dye[0] > 0
                  ? dye[2 + Math.min(dye[0] - 1, Math.max(0, Math.floor(phase[j] * dye[0])))]
                  : -1;
          if (level >= 0) {
            // Preserve the cached material's relief as the scale changes.
            const f = Math.min(1, 2 * level),
              g = Math.max(0, 2 * level - 1);
            const a = rgb[j * 3],
              b = rgb[j * 3 + 1],
              c = rgb[j * 3 + 2];
            const shine = 0.2 + (a * 0.4 + b * 0.35 + c * 0.25) / 207;
            const blend = k === 13 ? 0.56 : 0.93;
            pixels[index] = a * (1 - blend) + blend * shine * (46 - 5 * f + 214 * g) + light;
            pixels[index + 1] = b * (1 - blend) + blend * shine * (122 + 92 * f - 84 * g) + light * 0.8;
            pixels[index + 2] = c * (1 - blend) + blend * shine * (212 - 31 * f - 135 * g) + light * 0.41;
            continue;
          }
        }
        const m = k === 16 ? v.signal[0] : 0;
        pixels[index] = rgb[j * 3] * (1 - 0.72 * m) + light;
        pixels[index + 1] = rgb[j * 3 + 1] * (1 + 0.63 * m) + light * 0.8;
        pixels[index + 2] = rgb[j * 3 + 2] * (1 + 1.18 * m) + light * 0.41;
      }
      ctx.putImageData(packed, 0, 0);
    }
    return {
      draw,
      pick: (x, y) => kind[x + y * packed.width],
      visible: () => kind.slice(),
      release: () => {
        cacheKey = '';
      },
      upload: () => {
        cacheKey = '';
      },
      dispose() {
        cacheKey = '';
        packed = kind = depth = phase = rgb = xyz = normal = null;
      },
    };
  }

  const origin = (tract = false) => ({
    tract,
    yaw: tract ? -0.25 : -0.2,
    pitch: tract ? 0.08 : 0.095,
    zoom: 1,
    dx: 0,
    dy: tract ? 13 : 0,
    section: 320,
    opening: 29,
    phase: -1,
    signal: [0, 0, 0],
    selected: -1,
    hidden: [],
    ml: 150,
  });
  function tissue(canvas, cpu, style) {
    const gl =
      !cpu && canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    const engine = gl ? hardware(gl, style) : raster(canvas.getContext('2d'), style);
    function render(v, width, height, meshes, dataset) {
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const view = project(v, width, height);
      const key = [
        dataset,
        width,
        height,
        v.yaw,
        v.pitch,
        v.dx,
        v.dy,
        v.zoom,
        v.section,
        v.opening,
        ...v.hidden,
      ].join('|');
      engine.draw(
        meshes.filter((m) => !v.hidden.includes(m.layer)),
        v,
        view,
        key,
      );
      return view;
    }
    return {
      render,
      accelerated: !!gl,
      pick: engine.pick,
      visible: engine.visible,
      dispose: engine.dispose,
      upload: engine.upload,
      release: engine.release,
    };
  }
  function create(canvas, cpu = false) {
    const engine = tissue(canvas, cpu);
    const sets = {};
    let last = 150;
    function render(v, width, height) {
      const dataset = v.tract ? 'tract' : 'corpuscle';
      const pair = (sets[dataset] ??= S.RenalSurfaces[dataset]());
      if (v.tract && v.ml !== last) {
        for (const m of pair.fill(v.ml)) engine.upload(m);
        last = v.ml;
      }
      return engine.render(v, width, height, pair.meshes, dataset);
    }
    return { render, accelerated: engine.accelerated, pick: engine.pick, dispose: engine.dispose };
  }
  S.TissueRenderer = Object.freeze({ create: tissue, project });
  S.RenalRenderer = Object.freeze({ create, origin, project });
})(globalThis.HWMStudio);
