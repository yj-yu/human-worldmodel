/* Optical stack rendering in physical coordinates. Display transfer functions
 * are illustrative. No plasma prediction, clock or subject data enter here. */
(function (S) {
  'use strict';
  const I = S.Islet,
    D = S.IsletData;
  const vertex = `#version 300 es
 out vec2 uv;
 void main(){
  vec2 a=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(a*2.-1.,0.,1.);
  uv=vec2(a.x,1.-a.y)-.5;
 }`;
  const fragment = `#version 300 es
 precision highp float;
 precision highp sampler3D;
 in vec2 uv;
 out vec4 color;
 uniform sampler3D image3;
 uniform sampler3D tube3;
 uniform vec3 focus,axisX,axisY,ray,extent;
 uniform vec4 channels;
 uniform vec2 slab;
 uniform int region;
 uniform float gain,stepLength;
 uniform bool solid,refined;
 uniform vec2 lamp;
 uniform vec2 fine;
 // Apply the inverse of spatial binning after the physical ray transform.
 vec3 texcoord(vec3 x){
    vec2 mid=clamp(x.xy-fine.x,vec2(0.),vec2(fine.y-fine.x));
    return vec3((x.xy+mid)/(1.+fine.y-fine.x),x.z);
 }
 float peak(vec4 q){
    return max(max(q.x,1.63*q.y),max(1.31*q.z,.67*q.w));
 }
 float signalAt(vec3 p){
    if(refined && (p.z*extent.z<slab.x || p.z*extent.z>slab.y ||
      any(lessThan(p.xy,vec2(0.))) || any(greaterThan(p.xy,vec2(1.))))) return 0.;
    vec3 s=texcoord(p);
    vec4 q=textureLod(image3,s,0.);
    if(refined && region==2 && q.a<.5)return 0.;
    return peak(vec4(q.rgb,channels.w>0.?textureLod(tube3,s,0.).r:0.)*channels);
 }
 vec3 surfaceLight(vec3 p,vec3 pigment,float t){
    float lateral=refined?.61:.93;
    vec3 hx=vec3(lateral/extent.x,0.,0.),hy=hx.yxz,hz=vec3(0.,0.,.93/extent.z);
    vec3 normal=vec3(
      signalAt(p-hx)-signalAt(p+hx),
      signalAt(p-hy)-signalAt(p+hy),
      signalAt(p-hz)-signalAt(p+hz)
    );
    vec3 V=-ray;
    normal=normalize(normal+V*.016);
    if(dot(normal,V)<0.)normal=-normal;
    vec3 L=normalize(.94*V+lamp.x*normalize(axisX)+lamp.y*normalize(axisY));
    vec3 H=normalize(V+L);
    float soft=clamp(.47+.53*dot(L,normal),0.,1.);
    float shine=pow(max(0.,dot(normal,H)),19.);
    float rim=pow(1.-clamp(dot(normal,V),0.,1.),2.2);
    float shade=signalAt(p+4.3*L/extent)+.5*signalAt(p+8.1*L/extent);
    float occ=clamp(1.06-.88*shade,.37,1.);
    float lightZ=mix(1.15,.34,smoothstep(-54.,86.,t));
    if(refined){
      // Sample towards the key and the local normal in micrometres.
      // This is threshold lighting of the display field, not an assay.
      float contact=signalAt(p+1.65*normal/extent);
      float blockerDensity=signalAt(p+2.1*L/extent)+shade+.45*signalAt(p+14.9*L/extent);
      float visibility=exp(-1.68*blockerDensity);
      float bounce=.085+.13*max(0.,dot(normal,normalize(axisY)));
      float ambient=bounce*exp(-1.45*contact);
      float diffuse=.18+.98*soft*soft;
      vec3 cool=vec3(.53,.79,1.);
      vec3 fill=mix(cool,vec3(1.),.32);
      vec3 lit=pigment*(fill*ambient+diffuse*(.23+1.1*visibility));
      lit+=cool*(.43*shine*(.2+.8*visibility)+.10*rim);
      return lit*lightZ;
    }
    vec3 dye=pigment*(.18+1.14*soft*soft)+vec3(.47,.78,.9)*(.38*shine+.125*rim);
    return dye*lightZ*occ;
 }
 vec3 background(){
    float r=length(uv*vec2(1.45,1.));
    return vec3(.010,.026,.055)+vec3(.010,.039,.067)*(1.-smoothstep(.08,.95,r));
 }
 void main(){
  vec3 center=focus+axisX*uv.x+axisY*uv.y;
  vec3 invd=1./mix(ray,vec3(1.e-6),lessThan(abs(ray),vec3(1.e-6)));
  vec3 a=(vec3(0.,0.,slab.x)-center)*invd;
  vec3 b=(vec3(extent.xy,slab.y)-center)*invd;
  vec3 lo=min(a,b),hi=max(a,b);
  float left=max(max(lo.x,lo.y),lo.z);
  float right=min(min(hi.x,hi.y),hi.z);
  vec3 base=background();
  if(left>=right){color=vec4(base,1.);return;}
  float steps=clamp(ceil((right-left)/stepLength),1.,840.);
  float ds=(right-left)/steps;
  vec3 dir=ray*ds/extent;
  vec3 probe=(center+ray*(left+ds*.5))/extent;
  vec3 lightStep=normalize(-ray+.49*(lamp.y*normalize(axisY)+lamp.x*normalize(axisX)))*2.75/extent;
  float trans=1.;float prev=0.;
  vec3 light=vec3(0.);
  vec3 edgeColor=vec3(.16,.59,.84);
  bool traces=channels.w>0.;
  float slabGain=slab.y-slab.x<=3.?2.15:1.;
  for(int i=0;i<840;i++){
    if(float(i)>=steps||trans<.011)break;
    vec3 physical=probe+dir*float(i);
    vec3 p=texcoord(physical);
    vec4 x=textureLod(image3,p,0.);
    if(region==2 && x.a<.5){prev=0.; continue;}
    vec4 sig=vec4(x.rgb,traces?textureLod(tube3,p,0.).r:0.)*channels;
    vec4 f=sig*(sig*.72+.28)*vec4(1.,2.9,1.68,.73);
    float alpha=dot(f,vec4(1.));
    float hull=region==1 ? smoothstep(.0,1.,1.-abs(x.a-.5)*7.) : 0.;
    float strength=peak(sig);
    float last=prev;
    prev=strength;
    float iso=.285;
    bool crossing=solid&&last<iso&&strength>=iso;
    if(alpha<.0009 && hull<.001) continue;
    float edge=region==1?mix(.27,1.,smoothstep(.16,.68,x.a)):1.;
    float t=left+(float(i)+.5)*ds;
    vec3 dye=f.x*vec3(.025,.64,.61)+f.y*vec3(1.,.43,.052)
            +f.z*vec3(.9,.074,.38)+f.w*vec3(.128,.416,.94);
    if(crossing){
      float q=(strength-iso)/(strength-last);
      vec3 hit=physical-dir*min(q,float(i));
      float weight=min(.98,(.055+.90*edge)*gain);
      vec3 diffuse=surfaceLight(hit,dye/alpha,t-ds*q);
      light+=trans*weight*diffuse;
      trans*=1.-weight;
    }
    float opacity=(alpha*edge*(solid?.116:.49)*slabGain*gain+.024*hull)*ds;
    float opacityStep=1.-exp(-opacity);
    // A directional intensity difference enhances local structure. No
    // projection of the displayed colors back to physical concentrations.
    vec4 shadow=textureLod(image3,texcoord(physical+lightStep),0.);
    float d=dot((sig.xyz-shadow.xyz*channels.xyz),vec3(.53,.68,.56));
    if(traces)d+=.36*(sig.w-textureLod(tube3,texcoord(physical+lightStep),0.).r);
    float depth=1.-.43*smoothstep(-45.,75.,t);
    vec3 hue=(dye+edgeColor*.048*hull)/(alpha+.048*hull+.0001);
    float shine=clamp(.74+d*1.6,.36,1.32);
    float white=smoothstep(.34,.98,max(max(sig.x,sig.y),sig.z))*.39;
    vec3 lit=mix(hue,vec3(1.),white)*shine*depth;
    light+=trans*opacityStep*lit;
    trans*=1.-opacityStep;
  }
  light=1.-exp(-1.84*light);
  color=vec4(base+pow(max(light,vec3(0.)),vec3(.79)),1.);
 }`;
  function webgl(canvas, crop) {
    const shape = crop?.shape ?? D.size;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
    if (!gl) return null;
    const shaders = [],
      maps = [];
    const handle = gl.createProgram();
    const dispose = () => {
      for (const map of maps) gl.deleteTexture(map);
      for (const sh of shaders) gl.deleteShader(sh);
      gl.deleteProgram(handle);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
    try {
      if (gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) < Math.max(...shape)) throw new Error('No volume texture');
      for (const [type, src] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ]) {
        const sh = gl.createShader(type);
        shaders.push(sh);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(handle, sh);
      }
      gl.linkProgram(handle);
      if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(handle));
      gl.useProgram(handle);
      const loc = (k) => gl.getUniformLocation(handle, k);
      function texture(name, slot, bytes, rgba) {
        const tex = gl.createTexture();
        maps.push(tex);
        gl.activeTexture(gl.TEXTURE0 + slot);
        gl.bindTexture(gl.TEXTURE_3D, tex);
        for (const k of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER])
          gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
          gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
        gl.texImage3D(
          gl.TEXTURE_3D,
          0,
          rgba ? gl.RGBA8 : gl.R8,
          ...shape,
          0,
          rgba ? gl.RGBA : gl.RED,
          gl.UNSIGNED_BYTE,
          bytes,
        );
        gl.uniform1i(loc(name), slot);
      }
      const { rgba, vessel } = crop ?? I.field();
      texture('image3', 0, rgba, true);
      texture('tube3', 1, vessel, false);
      gl.uniform3fv(loc('extent'), crop?.span ?? I.span);
      gl.uniform2fv(loc('fine'), crop ? [0, 0] : D.fine.map((x) => x / D.shape[0]));
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Texture allocation');
      function draw(f, v, rapid) {
        if (gl.isContextLost()) return false;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform3fv(loc('focus'), crop ? f.focus.map((x, i) => x - crop.origin[i]) : f.focus);
        gl.uniform3fv(
          loc('axisX'),
          f.right.map((x) => (x * f.width) / f.unit),
        );
        gl.uniform3fv(
          loc('axisY'),
          f.down.map((x) => (x * f.height) / f.unit),
        );
        gl.uniform3fv(loc('ray'), f.front);
        gl.uniform4fv(loc('channels'), v.channels);
        gl.uniform2f(loc('slab'), f.near, f.far);
        gl.uniform1f(loc('gain'), v.exposure);
        gl.uniform1i(loc('region'), v.region);
        gl.uniform1i(loc('solid'), +v.solid);
        gl.uniform1i(loc('refined'), +(!!crop && !rapid));
        const angle = ((v.lighting ?? 0) * Math.PI) / 180;
        gl.uniform2f(
          loc('lamp'),
          -0.83 * Math.cos(angle) + 1.08 * Math.sin(angle),
          -1.08 * Math.cos(angle) - 0.83 * Math.sin(angle),
        );
        gl.uniform1f(loc('stepLength'), crop ? (rapid ? 1.1 : 0.36) : rapid ? 1.95 : 0.78);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        return true;
      }
      return { draw, dispose };
    } catch (error) {
      dispose();
      throw error;
    }
  }

  // Sparse forward projection for software-only devices. The same physical
  // samples and plane cutoffs are used, with additive rather than ray optics.
  function software(canvas, crop) {
    const { rgba, vessel } = crop ?? I.field(),
      [nx, ny, nz] = crop?.shape ?? D.size;
    const stride = nx * ny,
      xs = crop?.xs ?? I.centers,
      ys = crop?.ys ?? I.centers,
      widths = crop?.widths ?? I.widths;
    const ctx = canvas.getContext('2d', { alpha: false });
    let buf = null,
      pixels = null;
    const planes = Array.from({ length: nz }, (_, k) => {
      const visible = [];
      for (let i = k * stride; i < (k + 1) * stride; i++) {
        const m = rgba[4 * i + 3];
        if (rgba[4 * i] || rgba[4 * i + 1] || rgba[4 * i + 2] || vessel[i] || (m > 90 && m < 165)) visible.push(i);
      }
      return new Uint32Array(visible);
    });
    function draw(view, v) {
      const { width: w, height: h } = canvas,
        { right: r, down: d, front: f, focus, near, far, unit } = view;
      if (!pixels || w !== pixels.width || h !== pixels.height) {
        pixels = ctx.createImageData(w, h);
        buf = new Float32Array(3 * w * h);
      }
      buf.fill(0);
      const [c0, c1, c2, c3] = v.channels;
      const area = unit * unit;
      const gain = area * 0.64 * v.exposure * (far - near <= 3 ? 2.4 : 1);
      const sum = (q, amount, red, green, blue) => {
        buf[q] += amount * red;
        buf[q + 1] += amount * green;
        buf[q + 2] += amount * blue;
      };
      for (let k = near; k < far; k++) {
        const z = k + 0.5 - focus[2];
        const samples = planes[k];
        for (let n = 0; n < samples.length; n++) {
          const i = samples[n],
            a = 4 * i,
            mask = rgba[a + 3];
          if (v.region === 2 && mask < 128) continue;
          const col = i % nx,
            row = Math.floor((i % stride) / nx);
          const x = xs[col] - focus[0],
            y = ys[row] - focus[1];
          const u = w * 0.5 - 0.5 + unit * (x * r[0] + y * r[1] + z * r[2]);
          const s = h * 0.5 - 0.5 + unit * (x * d[0] + y * d[1] + z * d[2]);
          const j = Math.floor(u),
            l = Math.floor(s);
          if (j < 0 || l < 0 || j >= w - 1 || l >= h - 1) continue;
          const t = x * f[0] + y * f[1] + z * f[2];
          const light = Math.max(0.4, Math.min(1.06, 0.8 - 0.004 * t));
          const shell = v.region === 1 ? (1 - Math.min(1, Math.abs(mask - 127) / 38)) * 0.052 : 0;
          const scale = v.region === 1 && mask < 128 ? 0.31 : 1;
          const p = (rgba[a] * c0) / 255,
            q = (rgba[a + 1] * c1) / 255,
            m = (rgba[a + 2] * c2) / 255,
            b = (vessel[i] * c3) / 255;
          const A = (0.28 + 0.72 * p) * p * scale,
            B = (0.28 + 0.72 * q) * q * 2.9 * scale,
            C = (0.28 + 0.72 * m) * m * 1.68 * scale,
            E = (0.28 + 0.72 * b) * b * 0.73 * scale + shell;
          const red = 0.045 * A + B + 0.9 * C + 0.31 * E,
            green = 0.64 * A + 0.43 * B + 0.074 * C + 0.62 * E,
            blue = 0.61 * A + 0.052 * B + 0.38 * C + E;
          const weight = gain * light * widths[col] * widths[row],
            pu = u - j,
            pv = s - l,
            index = 3 * (l * w + j);
          sum(index, weight * (1 - pu) * (1 - pv), red, green, blue);
          sum(index + 3, weight * pu * (1 - pv), red, green, blue);
          sum(index + 3 * w, weight * (1 - pu) * pv, red, green, blue);
          sum(index + 3 * w + 3, weight * pu * pv, red, green, blue);
        }
      }
      const data = pixels.data;
      for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
        data[i] = 4 + 239 * (1 - Math.exp(-buf[j])) ** 0.8;
        data[i + 1] = 11 + 237 * (1 - Math.exp(-buf[j + 1])) ** 0.8;
        data[i + 2] = 22 + 229 * (1 - Math.exp(-buf[j + 2])) ** 0.8;
        data[i + 3] = 255;
      }
      ctx.putImageData(pixels, 0, 0);
      return true;
    }
    return {
      draw,
      dispose() {
        buf = pixels = null;
      },
    };
  }
  function create(canvas, cpu = false, crop = null) {
    const ctx = canvas.getContext('2d', { alpha: false });
    let source = document.createElement('canvas'),
      engine = null,
      accelerated = false;
    if (!cpu) {
      try {
        engine = webgl(source, crop);
        accelerated = !!engine;
      } catch (e) {
        canvas.dataset.fallback = String(e.message).slice(0, 110);
      }
    }
    function fallback() {
      engine?.dispose();
      source = document.createElement('canvas');
      engine = software(source, crop);
      accelerated = false;
    }
    if (!engine) fallback();
    function render(v, rapid = false) {
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height || !engine) return null;
      const view = I.frame(width, height, v);
      const ratio = Math.min(globalThis.devicePixelRatio || 1, 2, Math.sqrt(960000 / (width * height)));
      const dims = (e, k) => {
        const w = Math.max(2, Math.round(width * k)),
          h = Math.max(2, Math.round(height * k));
        if (e.width !== w) e.width = w;
        if (e.height !== h) e.height = h;
      };
      dims(canvas, ratio);
      const target = accelerated ? (rapid ? 65000 : 560000) : rapid ? 70000 : 270000;
      const rasterLimit = (crop ? 1.95 : 0.91) / view.unit;
      const scale = Math.min(ratio, Math.sqrt(target / (width * height)), accelerated ? 2 : rasterLimit);
      dims(source, scale);
      const draw = () => engine.draw(I.frame(source.width, source.height, v), v, rapid);
      if (!draw()) {
        fallback();
        dims(source, Math.min(scale, rasterLimit));
        draw();
      }
      const w = canvas.width,
        h = canvas.height;
      ctx.drawImage(source, 0, 0, w, h);
      if (!rapid && 'filter' in ctx) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.21;
        ctx.filter = 'blur(' + Math.max(2, Math.round(ratio * 4)) + 'px)';
        ctx.drawImage(source, 0, 0, w, h);
        ctx.restore();
      }
      canvas.dataset.sampling = crop ? 'native' : 'binned';
      canvas.dataset.quality = rapid ? 'preview' : 'full';
      canvas.dataset.lighting = String(v.lighting || 0);
      canvas.dataset.renderer = accelerated ? 'volume' : 'projection';
      canvas.dataset.slab = view.near + '-' + view.far;
      return view;
    }
    function dispose() {
      engine?.dispose();
      engine = null;
      source.width = source.height = 1;
    }
    return { render, dispose };
  }
  S.IsletRender = Object.freeze({ create });
})(globalThis.HWMStudio);
