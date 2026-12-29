/* Real lobes, trachea, bronchial tree and pulmonary vessels. Depth compositing
 * keeps thin branches visible through a translucent parenchyma. Coordinates
 * and texture fields are in millimetres in the original reference frame. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    L = S.Lung,
    clip = (v, a, b) => Math.max(a, Math.min(b, v));
  const natural = [
    [208, 113, 111],
    [211, 130, 116],
    [177, 88, 96],
    [207, 115, 113],
    [183, 94, 98],
    [249, 215, 159],
    [245, 204, 140],
    [61, 150, 222],
    [239, 74, 65],
  ];
  const labeled = [
    [82, 187, 189],
    [225, 157, 62],
    [60, 137, 213],
    [226, 110, 116],
    [147, 127, 218],
  ];
  const gaps = [
    [-30, 35, 0],
    [-43, 0, 6],
    [-32, -33, -4],
    [37, 28, 2],
    [40, -27, -5],
  ];
  const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 relief;
layout(location=3) in vec4 field;
uniform mat3 turn;
uniform vec2 scale;
uniform vec3 offset;
uniform vec3 origin;
uniform vec2 stretch;
out vec3 dir;
out vec3 xyz;
out vec4 tissue;
out float change;
void main(){
 float a=stretch.x, h=stretch.y;
 vec3 p=vec3(a*position.x,position.y-h*field.x,(position.z+39.)*a-39.);
 float sy=1.+h*field.z;
 // Inverse transpose of the common spatial derivative.
 float ny=normal.y/sy;
 vec3 n=vec3((normal.x+h*field.y*ny)/a,ny,(normal.z+h*field.w*ny)/a);
 dir=turn*normalize(n);
 change=a*a*sy-1.;
 xyz=position; tissue=relief;
 vec3 v=turn*(p-origin+offset);
 gl_Position=vec4(v.xy*scale,-v.z/500.,1.);
}`;
  const fragment = `#version 300 es
precision highp float;
in vec3 dir;
in vec3 xyz;
in vec4 tissue;
in float change;
uniform float index;
uniform vec3 pigment;
uniform float map;
uniform float mapLimit;
uniform float chosen;
uniform float ghost;
uniform vec2 breathPulse;
out vec4 pixel;
vec3 hash(vec3 p) {
 p=fract(p*vec3(.1031,.1030,.0973));
 p+=dot(p,p.yxz+33.33);
 return fract((p.xxy+p.yxx)*p.zyx);
}
float noise(vec3 p){
 vec3 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 vec3 o=vec3(1.,0.,0.);
 return mix(
  mix(mix(hash(cell).x,hash(cell+o).x,f.x),mix(hash(cell+o.yxz).x,hash(cell+o.xxy).x,f.x),f.y),
  mix(mix(hash(cell+o.zyx).x,hash(cell+o.xyx).x,f.x),mix(hash(cell+o.yxx).x,hash(cell+1.).x,f.x),f.y),f.z);
}
// Small irregular septal markings, fixed to the tissue under deformation.
// A surface material. These cells do not resolve microscopic anatomy.
vec2 cells(vec3 p){
 vec3 id=floor(p),f=fract(p);float u=5.,v=5.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){
   vec3 h=vec3(i,j,k);
   vec3 r=h+0.18+.64*hash(h+id)-f;
   float a=dot(r,r);
   v=min(v,max(a,u));u=min(u,a);
 }
 return vec2(sqrt(v)-sqrt(u),sqrt(u));
}
void main(){
 vec3 N=normalize(dir);
 if(N.z<0.)N=-N;
 vec3 sun=normalize(vec3(-.48,.64,.63)),edge=normalize(vec3(.77,.22,-.52));
 float rim=pow(1.-max(0.,N.z),2.7);
 vec3 base=pigment;
 float highlight=.15;
 if(index<5.5){
  float grain=noise(xyz*1.18);
  float haze=noise(xyz*.079);
  vec2 cell=cells(xyz*.139+(haze-.5)*.31);
  float aa=clamp(fwidth(cell.x),.008,.23);
  float wall=1.-smoothstep(.0,.016+aa*.85,cell.x);
  float fine=1.-smoothstep(.23,.68,fwidth(grain));
  base*=.965+.19*(haze-.5)+.19*(grain-.5)*fine-.075*cell.y;
  base=mix(base,vec3(.31,.135,.174),wall*(.13+.37*noise(xyz*.045))*(1.-aa*2.8));
  float relief=(.25*grain-.2*wall)*fine;
  N=normalize(N+vec3(dFdx(relief),dFdy(relief),0.));
  float pores=noise(xyz*2.23);
  base+=vec3(.05,.024,.02)*(pores-.5)*fine;
  highlight=.22+.12*haze;
  if(map>1.5){
    float w=clamp(change/mapLimit,0.,1.);
    vec3 t=w<.5?mix(vec3(.09,.17,.29),vec3(.08,.77,.79),w*2.):mix(vec3(.08,.77,.79),vec3(1.,.79,.33),w*2.-1.);
    base=mix(base,t,.88);
  }
 }else if(index<7.5){
  float cartilage=index<6.5 ? tissue.x : .5+.4*cos(tissue.z*1.57)*tissue.w;
  base*=mix(.75,1.16,cartilage);
  base+=.04*vec3(1.,.6,.3)*(noise(xyz*1.3)-.5);
  highlight=.18;
 }else highlight=.32;
 float wrap=clamp((dot(N,sun)+.35)/1.35,0.,1.);
 vec3 H=normalize(sun+vec3(0.,0.,1.));
 float spec=pow(max(dot(N,H),0.),26.)*.56+pow(max(dot(N,H),0.),98.)*.77;
 float side=max(0.,dot(N,edge));
 float back=pow(side,2.);
 vec3 rgb=base*(vec3(.39,.32,.35)+vec3(.69,.72,.71)*wrap+vec3(.06,.10,.16)*side);
 rgb+=vec3(1.,.91,.79)*spec*highlight;
 rgb+=vec3(.36,.64,.83)*(back*.65+rim*.24);
 rgb+=vec3(.07,.18,.21)*chosen*(.45+1.8*rim);
 // Optional inhalation timing cue on the actual conducting airway.
 // The phase is driven by inspired volume, not measured particle paths.
 if (index>5.5 && index<7.5 && breathPulse.y>0. && tissue.y>=0.) {
   float d=breathPulse.x-tissue.y;
   float a=clamp(d*.04+.5,0.,1.);
   float ring=.5+.5*cos(d*.089);
   float wave=a*(.43+.57*ring*ring*ring)*breathPulse.y;
   rgb=mix(rgb,vec3(.06,.985,.94)*(.78+.36*wrap+rim*.15),wave);
 }
 rgb*=mix(1.,.60,ghost);
 pixel=vec4(rgb,index/255.);
}`;
  const quad = `#version 300 es
out vec2 uv;
void main(){
 uv=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
  const compositeSource = `#version 300 es
precision highp float;
in vec2 uv;
uniform highp sampler2D shellColor;
uniform highp sampler2D treeColor;
uniform highp sampler2D shellZ;
uniform highp sampler2D treeZ;
uniform float opacity;
uniform float selector;
uniform vec2 size;
out vec4 pixel;
float valley(highp sampler2D d,float z){
 // Opposite taps cancel a planar surface's slope. Recesses get darker
 // near a branch or neighbouring lobe, without an orbiting screen texture.
 vec2 v=vec2(.87,.5);
 float ao=0.;
 for(int k=0;k<8;k++){
  float r=1.35+float(k)*1.6;
  vec2 off=v*size*r;
  vec2 a=(z-vec2(texture(d,uv+off).r,texture(d,uv-off).r))*1000.;
  vec2 q=clamp(a,-3.,18.)*exp(-abs(a)*.037);
  ao+=clamp((q.x+q.y-.55)/(r*.5+4.),0.,1.);
  v=mat2(.342,.94,-.94,.342)*v;
 }
 return 1.-.48*ao/8.;
}
void main(){
 vec4 a=texture(shellColor,uv),b=texture(treeColor,uv);
 float va=texture(shellZ,uv).r, vb=texture(treeZ,uv).r;
 if(a.a+b.a==0.){pixel=vec4(0.);return;}
 // Prefer the outer shell within 2 mm at nearly coincident tips.
 if(b.a!=0.&&(a.a==0.||vb+.002<=va||opacity==0.)){
  pixel=vec4(b.rgb*valley(treeZ,vb),1.);return;
 }
 a.rgb*=valley(shellZ,va);
 float alpha=opacity;
 if(selector>0. && abs(selector-255.*a.a)<.5)alpha=max(alpha,.81);
 if(b.a!=0.){
   b.rgb*=valley(treeZ,vb)*(.84+.16*exp(-max(0.,vb-va)*8.));
   pixel=vec4(mix(b.rgb,a.rgb,alpha),1.);
 }else pixel=vec4(a.rgb*alpha,alpha);
}`;

  function material(m, o) {
    const { id } = m;
    if (id < 5) {
      if (o.opacity <= 0) return null;
      return o.map === 1 ? labeled[id] : o.palette?.[id] ?? natural[id];
    }
    if (id < 7 ? !o.airway : !o.vessels) return null;
    return o.palette?.[id] ?? natural[id];
  }
  function offset(id, o) {
    return o.split && id < 5 ? gaps[id] : [0, 0, 0];
  }
  function attributes(mesh, cal) {
    const { positions: v } = mesh.batch.geometry;
    const f = new Float32Array((v.length * 4) / 3);
    for (let i = 0, j = 0; i < v.length; i += 3, j += 4)
      L.field(cal.a, v[i] * 1000, v[i + 1] * 1000, v[i + 2] * 1000, f, j);
    return f;
  }
  function relief(m, pulses) {
    if (m.id !== 5 && m.id !== 6) return null;
    const rings = S.AtlasRenderer.airwayRelief(m.batch);
    if (pulses) {
      const route = L.airwayPath(m);
      for (let i = 0; i < route.length; i++) rings[4 * i + 1] = route[i];
    }
    return rings;
  }
  function origin(o) {
    if (o.origin) return o.origin;
    const center = 1347 - o.maxDepth * 0.015;
    return [0, center, 10];
  }
  function graphics(gl, pulses) {
    const p = S.Body.material(gl, vertex, fragment),
      mix = S.Body.material(gl, quad, compositeSource);
    const meshes = new Map();
    const quadVao = gl.createVertexArray();
    const views = [0, 1].map(() => ({
      fbo: gl.createFramebuffer(),
      color: gl.createTexture(),
      depth: gl.createTexture(),
    }));
    const names = ['shellColor', 'shellZ', 'treeColor', 'treeZ'];
    let w = 0,
      h = 0;
    function allocate() {
      for (const layer of views) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.fbo);
        for (const [depth, tex] of [
          [false, layer.color],
          [true, layer.depth],
        ]) {
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            depth ? gl.DEPTH_COMPONENT24 : gl.RGBA8,
            w,
            h,
            0,
            depth ? gl.DEPTH_COMPONENT : gl.RGBA,
            depth ? gl.UNSIGNED_INT : gl.UNSIGNED_BYTE,
            null,
          );
          gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            depth ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            tex,
            0,
          );
        }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
          throw Error('Incomplete lung framebuffer');
      }
    }
    function upload(key, array) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(key, buffer);
      gl.bufferData(key, array, gl.STATIC_DRAW);
      return buffer;
    }
    function setup(mesh, cal) {
      if (!meshes.has(mesh)) {
        const { positions: v, indices: f, normals: n } = mesh.batch.geometry;
        const entry = { vao: gl.createVertexArray(), buffers: [], modes: new Map(), count: f.length };
        gl.bindVertexArray(entry.vao);
        function bind(k, array, n) {
          const b = upload(gl.ARRAY_BUFFER, array);
          entry.buffers.push(b);
          gl.enableVertexAttribArray(k);
          gl.vertexAttribPointer(k, n, gl.FLOAT, false, 0, 0);
        }
        const mm = new Float32Array(v.length);
        for (let i = 0; i < v.length; i++) mm[i] = v[i] * 1000;
        bind(0, mm, 3);
        bind(1, n, 3);
        const pattern = relief(mesh, pulses);
        if (pattern) bind(2, pattern, 4);
        gl.enableVertexAttribArray(3);
        entry.buffers.push(upload(gl.ELEMENT_ARRAY_BUFFER, f instanceof Uint32Array ? f : new Uint32Array(f)));
        meshes.set(mesh, entry);
      }
      const e = meshes.get(mesh);
      gl.bindVertexArray(e.vao);
      if (!e.modes.has(cal.mode)) e.modes.set(cal.mode, upload(gl.ARRAY_BUFFER, attributes(mesh, cal)));
      gl.bindBuffer(gl.ARRAY_BUFFER, e.modes.get(cal.mode));
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
      return e;
    }
    function render(model, o, cam, x) {
      const cal = model.setup(o.mode);
      const { radius, shift } = L.frame(cal, o.volume);
      gl.viewport(x, 0, cam.width, cam.height);
      gl.useProgram(p.program);
      gl.uniformMatrix3fv(p.turn, false, cam.m);
      gl.uniform2f(p.scale, (2 * cam.scale) / cam.width, (2 * cam.scale) / cam.height);
      gl.uniform2f(p.stretch, radius, shift);
      gl.uniform3fv(p.origin, origin(o));
      gl.uniform1f(p.map, o.map);
      gl.uniform1f(p.mapLimit, o.mapLimit);
      gl.uniform2f(p.breathPulse, o.inlet?.front ?? 0, o.inlet?.glow ?? 0);
      for (let layer = 0; layer < 2; layer++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, views[layer].fbo);
        for (const m of model.meshes) {
          if (m.id >= 5 !== Boolean(layer)) continue;
          const rgb = material(m, o);
          if (!rgb) continue;
          const batch = setup(m, cal);
          gl.uniform1f(p.index, m.id + 1);
          gl.uniform3fv(
            p.pigment,
            rgb.map((c) => c / 255),
          );
          gl.uniform1f(p.chosen, Number(m.id === o.selected));
          gl.uniform1f(p.ghost, Number(o.selected >= 0 && m.id !== o.selected && m.id < 5));
          gl.uniform3fv(p.offset, offset(m.id, o));
          gl.drawElements(gl.TRIANGLES, batch.count, gl.UNSIGNED_INT, 0);
        }
      }
    }
    function clear(width, height) {
      if (w !== width || h !== height) {
        w = width;
        h = height;
        allocate();
      }
      gl.clearColor(0, 0, 0, 0);
      gl.enable(gl.DEPTH_TEST);
      for (const { fbo } of views) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      }
    }
    function composite(o) {
      gl.bindVertexArray(quadVao);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(mix.program);
      gl.uniform2f(mix.size, 1 / w, 1 / h);
      gl.uniform1f(mix.opacity, o.opacity);
      gl.uniform1f(mix.selector, o.selected + 1);
      for (const [i, tex] of views.flatMap((v) => [v.color, v.depth]).entries()) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(mix[names[i]], i);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function pick(x, y) {
      const a = new Uint8Array(4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, views[0].fbo);
      gl.readPixels(x, h - y - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return a[3] - 1;
    }
    return {
      clear,
      render,
      composite,
      pick,
      dispose() {
        for (const { buffers, modes, vao } of meshes.values()) {
          gl.deleteVertexArray(vao);
          for (const b of [...buffers, ...modes.values()]) gl.deleteBuffer(b);
        }
        for (const layer of views) {
          gl.deleteFramebuffer(layer.fbo);
          gl.deleteTexture(layer.color);
          gl.deleteTexture(layer.depth);
        }
        gl.deleteVertexArray(quadVao);
        gl.deleteProgram(p.program);
        gl.deleteProgram(mix.program);
      },
    };
  }

  function software(canvas, pulses) {
    const ctx = canvas.getContext('2d');
    const attr = new Map(),
      cartilage = new Map();
    let w, h, output, ids;
    const layers = [{}, {}];
    function clear(width, height) {
      if (w !== width || h !== height) {
        w = width;
        h = height;
        ids = new Uint8Array(w * h);
        output = ctx.createImageData(w, h);
        for (const m of layers) {
          m.depth = new Float32Array(w * h);
          m.rgba = new Uint8ClampedArray(4 * w * h);
          m.ids = new Uint16Array(w * h);
        }
      }
    }
    function render(model, o, cam, off) {
      const { m, scale, width, height } = cam;
      const [cx, cy, cz] = origin(o);
      const cal = model.setup(o.mode);
      const f = L.frame(cal, o.volume);
      const { radius, shift } = f;
      for (let i = 0; i < 2; i++) {
        const group = layers[i];
        const enabled = model.meshes.filter((p) => Number(p.id >= 5) === i && material(p, o));
        const key = enabled.map((p) => p.id).join(',');
        if (key !== group.key) {
          group.key = key;
          const n = enabled.reduce((a, p) => a + p.batch.count, 0);
          const size = enabled.reduce((a, p) => a + p.batch.geometry.indices.length, 0);
          group.vertices = new Uint16Array(12 * n);
          group.points = new Float32Array(8 * n);
          group.indices = new Uint32Array(size);
          let base = 0,
            at = 0;
          for (const mesh of enabled) {
            const index = mesh.batch.geometry.indices;
            for (let j = 0; j < index.length; j++) group.indices[at++] = base + index[j];
            for (let j = 0; j < mesh.batch.count; j++) group.vertices[12 * (base + j) + 10] = mesh.id + 1;
            base += mesh.batch.count;
          }
        }
        const p = group.points;
        let pt = 0;
        const point = [0, 0, 0];
        for (const mesh of enabled) {
          const { positions: v, normals: n } = mesh.batch.geometry;
          const ink = material(mesh, o);
          const [dx, dy, dz] = offset(mesh.id, o);
          const k = mesh.id + cal.mode;
          if (!attr.has(k)) attr.set(k, attributes(mesh, cal));
          const field = attr.get(k);
          const ghost = o.selected >= 0 && mesh.id < 5 && mesh.id !== o.selected;
          if (!cartilage.has(mesh.id)) cartilage.set(mesh.id, relief(mesh, pulses));
          const rings = cartilage.get(mesh.id);
          for (let r = 0, j = 0; r < v.length; r += 3, j += 4) {
            L.point(v[r] * 1000, v[r + 1] * 1000, v[r + 2] * 1000, field, j, f, point);
            const x = point[0] - cx + dx,
              y = point[1] - cy + dy,
              z = point[2] - cz + dz;
            p[pt] = width / 2 + scale * (x * m[0] + y * m[3] + z * m[6]);
            p[pt + 1] = height / 2 - scale * (x * m[1] + y * m[4] + z * m[7]);
            p[pt + 2] = x * m[2] + y * m[5] + z * m[8];
            const sy = 1 + shift * field[j + 2];
            const b = n[r + 1] / sy,
              a = (n[r] + shift * field[j + 1] * b) / radius,
              c = (n[r + 2] + shift * field[j + 3] * b) / radius;
            const inv = 1 / Math.sqrt(a * a + b * b + c * c + 1e-12);
            const nz = (a * m[2] + b * m[5] + c * m[8]) * inv;
            const flip = nz < 0 ? -inv : inv,
              nx = (a * m[0] + b * m[3] + c * m[6]) * flip,
              ny = (a * m[1] + b * m[4] + c * m[7]) * flip;
            let diffuse =
              (0.385 + 0.72 * clip((0.65 * Math.abs(nz) + 0.6 * ny - 0.46 * nx + 0.35) / 1.35, 0, 1)) *
              (ghost ? 0.55 : 1);
            if (rings) {
              const ring = mesh.id === 5 ? rings[j] : 0.5 + 0.4 * Math.cos(rings[j + 2] * 1.57) * rings[j + 3];
              diffuse *= 0.75 + 0.41 * ring;
            }
            const spec = 60 * Math.pow(Math.max(0, 0.89 * Math.abs(nz) + 0.38 * ny - 0.25 * nx), 25);
            if (o.map === 2 && mesh.id < 5) {
              const value = clip(((radius * radius * sy - 1) * 2) / o.mapLimit, 0, 2);
              const x = value > 1 ? value - 1 : value;
              const s = value > 1 ? [20, 196, 201] : [23, 43, 74],
                t = value > 1 ? [255, 202, 84] : [20, 196, 201];
              for (let u = 0; u < 3; u++) p[pt + 3 + u] = ((1 - x) * s[u] + x * t[u]) * diffuse + spec;
            } else for (let u = 0; u < 3; u++) p[pt + 3 + u] = ink[u] * diffuse + spec;
            if (rings && o.inlet?.glow > 0 && rings[j + 1] >= 0) {
              const u = o.inlet.front - rings[j + 1];
              if (u > -12.5) {
                const wave = 0.5 + 0.5 * Math.cos(u * 0.089);
                const a = o.inlet.glow * clip(u * 0.04 + 0.5, 0, 1) * (0.43 + 0.57 * wave * wave * wave);
                const light = a * (0.78 + 0.36 * diffuse);
                p[pt + 3] = p[pt + 3] * (1 - a) + 15 * light;
                p[pt + 4] = p[pt + 4] * (1 - a) + 251 * light;
                p[pt + 5] = p[pt + 5] * (1 - a) + 240 * light;
              }
            }
            p[pt + 6] = 1;
            p[pt + 7] = 1;
            pt += 8;
          }
        }
        S.Body.rasterize(group, p, width, height, group);
      }
      const [a, b] = layers;
      const tone = o.map === 2 ? null : S.LungSurface.shade(cam, [cx, cy, cz], o.split ? gaps : null, cal, f);
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const j = y * width + x,
            t = y * w + x + off,
            da = a.ids[j],
            db = b.ids[j];
          ids[t] = da;
          if (!da && !db) {
            output.data[4 * t + 3] = 0;
            continue;
          }
          const alpha =
            !da || (db && b.depth[j] >= a.depth[j] + 2)
              ? 0
              : db
                ? da === o.selected + 1
                  ? Math.max(0.8, o.opacity)
                  : o.opacity
                : 1;
          let light = 1;
          if (da && alpha) {
            const z = a.depth[j];
            if (tone) light = tone(x, y, z, da - 1);
            // Paired samples remove a planar slope, leaving creases dark.
            if (x > 3 && x + 4 < width && y > 3 && y + 4 < height) {
              const ix = 4 * width;
              const a0 = a.ids[j - 4] && a.ids[j + 4] ? a.depth[j - 4] + a.depth[j + 4] - 2 * z : 0;
              const a1 = a.ids[j - ix] && a.ids[j + ix] ? a.depth[j - ix] + a.depth[j + ix] - 2 * z : 0;
              light *= 1 - 0.019 * (clip(a0, 0, 9) + clip(a1, 0, 9));
            }
          }
          for (let c = 0; c < 3; c++)
            output.data[4 * t + c] = a.rgba[4 * j + c] * alpha * light + (1 - alpha) * b.rgba[4 * j + c];
          output.data[4 * t + 3] = db ? 255 : o.opacity * 255;
        }
    }
    return {
      clear,
      render,
      pick: (x, y) => ids[y * w + x] - 1,
      composite: () => ctx.putImageData(output, 0, 0),
      dispose() {},
    };
  }

  function create(host, redraw, options = {}) {
    let canvas,
      engine,
      cpu = false,
      disposed = false;
    let source = S.AtlasRenderer.pulmonaryStudy(true);
    const models = [];
    let motion, small, active, target, softwareMotion;
    const geometry = (low) => (models[Number(low)] ??= L.model(low, source));
    function attach(force) {
      motion = small = null;
      const node = document.createElement('canvas');
      node.setAttribute('aria-hidden', 'true');
      host.replaceChildren(node);
      const gl =
        !force &&
        node.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
      if (gl) {
        try {
          engine = graphics(gl, options.pulses);
        } catch (err) {
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          console.warn('lung', err);
          return attach(true);
        }
        node.addEventListener(
          'webglcontextlost',
          (e) => {
            e.preventDefault();
            if (!disposed) {
              attach(true);
              redraw();
            }
          },
          { once: true },
        );
      } else engine = software(node, options.pulses);
      cpu = !gl;
      softwareMotion = options.softwareMotion;
      if (gl && softwareMotion === 'auto') {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        softwareMotion = !!ext && /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      }
      active = engine;
      target = canvas = node;
      host.dataset.backend = cpu ? 'cpu' : 'gl';
    }
    attach(false);
    function draw(list, view, extent, moving) {
      const r = host.getBoundingClientRect();
      if (disposed || !r.width || !r.height) return;
      const low = cpu || moving || !!source.refine;
      host.dataset.quality = low ? 'motion' : 'full';
      const model = geometry(low);
      const preview = moving && !cpu && softwareMotion;
      if (preview && !small) {
        small = canvas.cloneNode(false);
        motion = software(small, options.pulses);
        host.appendChild(small);
      }
      if (small) {
        small.style.display = preview ? 'block' : 'none';
        canvas.style.display = preview ? 'none' : 'block';
      }
      active = preview ? motion : engine;
      target = preview ? small : canvas;
      const maxPixels = cpu ? 310000 : 1400000;
      // Linked views may share software rendering with a second moving mesh.
      // Retain full still quality for pause, picking and inspection.
      const budget = moving && options.motionPixels ? Math.min(maxPixels, options.motionPixels) : maxPixels;
      const ratio = Math.min(
        cpu ? 1 : 2.3,
        (window.devicePixelRatio || 1) * (cpu ? 1 : 1.5),
        Math.sqrt(budget / (r.width * r.height)),
      );
      const w = Math.max(1, Math.round((r.width * ratio) / list.length)),
        h = Math.max(1, Math.round(r.height * ratio));
      if (target.width !== list.length * w || target.height !== h) {
        target.width = list.length * w;
        target.height = h;
      }
      const cam = S.LVRenderer.camera({ ...view, roll: 0 }, w, h, extent);
      active.clear(target.width, target.height);
      for (const [i, o] of list.entries()) active.render(model, o, cam, i * w);
      active.composite(list[0]);
      // Registered overlays must use this resolution's calibration.
      return {
        cam,
        software: cpu || active === motion,
        ppm: (cam.scale * r.height) / h,
        extent,
        calibration: model.setup(list[0].mode),
        origin: origin(list[0]),
      };
    }
    return {
      draw,
      part: (id) => source.parts[id],
      calibration: (mode) => geometry(true).setup(mode),
      template: (low) => geometry(low || !!source.refine),
      software: () => cpu || softwareMotion === true,
      canRefine: (interior = false) => (!cpu || interior) && !!source?.refine,
      async refine(interior = false) {
        if (disposed || (cpu && !interior) || !source.refine) return false;
        const previous = source;
        if (!(await source.refine()) || disposed || source !== previous || (cpu && !interior)) return false;
        source = S.AtlasRenderer.pulmonaryStudy();
        redraw();
        return true;
      },
      pick(e) {
        const r = target.getBoundingClientRect();
        return active.pick(
          clip(Math.floor(((e.clientX - r.left) * target.width) / r.width), 0, target.width - 1),
          clip(Math.floor(((e.clientY - r.top) * target.height) / r.height), 0, target.height - 1),
        );
      },
      dispose() {
        disposed = true;
        engine.dispose();
        motion?.dispose();
        small?.remove();
        canvas.remove();
        source = null;
        models.length = 0;
      },
    };
  }
  S.LungRender = Object.freeze({ create, natural, labeled });
})(globalThis);
