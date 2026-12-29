/* Renal tract and a volume-controlled, cuttable bladder. Both renderers
 * consume the same triangulation, material IDs and anatomical cut plane. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    U = S.Urinary;
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const palette = [
    [55, 116, 189],
    [173, 65, 60],
    [250, 201, 120],
    [226, 57, 48],
    [198, 95, 87],
    [232, 150, 95],
    [183, 81, 77],
    [255, 195, 120],
  ];
  function wallRim(row, s, axis, id) {
    const pairs = U.contour(row, axis);
    const count = pairs.length * 4;
    const xyz = new Float64Array(count * 3),
      faces = new Uint32Array(pairs.length * 6);
    const normals = new Float32Array(count * 3);
    const light = new Float32Array(count).fill(1);
    for (let j = 0; j < pairs.length; j++) {
      const edge = pairs[j],
        i = j * 4;
      for (let k = 0; k < 4; k++) {
        const p = edge[k % 2];
        const h = (i + k) * 3;
        for (let a = 0; a < 3; a++) xyz[h + a] = s.center[a] + p[a] * s.scale[a] * (k >= 2 ? s.inner : 1);
        normals[h + axis] = axis === 2 ? 1 : -1;
      }
      faces.set([i, i + 1, i + 2, i + 2, i + 1, i + 3], j * 6);
    }
    return { type: 7, light, xyz, faces, normals, part: { id } };
  }
  const normalsByGeometry = new WeakMap();
  function normals(row) {
    if (!normalsByGeometry.has(row.xyz))
      normalsByGeometry.set(row.xyz, S.Math.computeSmoothNormals(row.xyz, row.faces));
    return normalsByGeometry.get(row.xyz);
  }
  function tissue(row, s) {
    if (row.type !== 2) return row;
    const xyz = row.xyz.slice();
    const tmp = [0, 0, 0];
    for (let j = 0; j < xyz.length; j += 3) {
      U.distal(xyz[j], xyz[j + 1], xyz[j + 2], s, tmp);
      xyz.set(tmp, j);
    }
    return { ...row, xyz, rest: row.xyz };
  }
  // Mode 0 tract, 1 renal vessels, 2 frontal wall, 3 sagittal callipers.
  function build(row, s, o) {
    const axis = o.mode === 3 ? 0 : 2;
    const shell = { ...row, xyz: U.shell(row, s), rest: row.xyz };
    const visible = U.anatomy()
      .filter((r) => {
        if (o.mode >= 2) return false;
        if (o.mode === 1 && r.type >= 4) return false;
        if (!o.vessels && (r.type === 3 || r.type === 0)) return false;
        return r.type !== 4;
      })
      .map((r) => tissue(r, s));
    if (o.mode !== 1) visible.push(shell);
    if (o.mode >= 2) {
      visible.push({ ...row, xyz: U.shell(row, s, true), rest: row.xyz, type: 6 });
      visible.push(wallRim(row, s, axis, row.part.id));
    }
    const transparent = o.reveal && o.mode < 2;
    if (transparent) visible.sort((a, b) => Number(a.type === 1) - Number(b.type === 1));
    const vertices = new Float32Array(visible.reduce((n, r) => n + r.xyz.length * 4, 0));
    const indices = new Uint32Array(visible.reduce((n, r) => n + r.faces.length, 0));
    const info = new Map();
    let head = 0,
      next = 0,
      cutAt = indices.length;
    for (const r of visible) {
      const { xyz, part, type, light, faces, rest = xyz } = r;
      if (transparent && type === 1) cutAt = Math.min(cutAt, head);
      const normal = r.normals || normals(r);
      const sign = type === 6 ? -1 : 1;
      for (let i = 0, j = 12 * next; i < xyz.length; i += 3, j += 12) {
        for (let k = 0; k < 3; k++) {
          vertices[j + k] = xyz[i + k];
          vertices[j + k + 3] = sign * normal[i + k];
          vertices[j + k + 6] = rest[i + k];
        }
        vertices[j + 9] = type;
        vertices[j + 10] = part.id;
        vertices[j + 11] = light[i / 3];
      }
      for (let j = 0; j < faces.length; j++) indices[head + j] = next + faces[j];
      head += faces.length;
      next += xyz.length / 3;
      if (type < 6) info.set(part.id, part);
    }
    const plane =
      o.mode === 3
        ? [1, 0, 0, -s.center[0]]
        : o.mode === 2
          ? [0, 0, -1, s.center[2]]
          : o.mode === 1
            ? [0, 1, 0, -1025]
            : [0, 0, 0, 1];
    return { vertices, indices, plane, info, cutAt, s };
  }
  function hit(mesh, project, x, y) {
    const { vertices: v, indices: f, plane } = mesh;
    const xy = new Float32Array(v.length / 3);
    for (let i = 0, j = 0; i < v.length; i += 12, j += 4) {
      xy.set(project(v[i], v[i + 1], v[i + 2]), j);
      xy[j + 3] = v[i + 9] === 7 ? 1 : v[i] * plane[0] + v[i + 1] * plane[1] + v[i + 2] * plane[2] + plane[3];
    }
    let id = 0,
      z = -Infinity;
    for (let i = 0; i < f.length; i += 3) {
      // Pick through the capsule in the vascular view.
      if (i === mesh.cutAt && id) break;
      const a = f[i] * 4,
        b = f[i + 1] * 4,
        c = f[i + 2] * 4;
      const rx = x - xy[a],
        ry = y - xy[a + 1];
      const u = xy[b] - xy[a],
        v0 = xy[b + 1] - xy[a + 1],
        w = xy[c] - xy[a],
        h = xy[c + 1] - xy[a + 1];
      const den = u * h - w * v0;
      if (Math.abs(den) < 1e-8) continue;
      const s = (rx * h - ry * w) / den,
        t = (u * ry - v0 * rx) / den,
        q = 1 - s - t;
      if (s < 0 || t < 0 || q < 0 || q * xy[a + 3] + s * xy[b + 3] + t * xy[c + 3] < 0) continue;
      const depth = q * xy[a + 2] + s * xy[b + 2] + t * xy[c + 2];
      if (depth > z) {
        z = depth;
        id = v[12 * f[i] + 10];
      }
    }
    return mesh.info.get(id) || null;
  }

  const vertex = `#version 300 es
 precision highp float;
 layout(location=0) in vec3 point;
 layout(location=1) in vec3 normal;
 layout(location=2) in vec3 rest;
 layout(location=3) in vec3 material;
 uniform mat3 camera;
 uniform vec3 center;
 uniform vec2 scale;
 uniform vec4 plane;
 out vec3 nrm;
 out vec3 p;
 out vec3 world;
 out float ao;
 out float distanceToCut;
 flat out int tissue;
 flat out int part;
 void main(){
   tissue=int(material.x+.5);part=int(material.y+.5);
   nrm=camera*normal;
   world=point;p=rest;ao=material.z;
   distanceToCut=tissue==7?1.:dot(vec4(point,1.),plane);
   vec3 v=camera*(point-center);
   gl_Position=vec4(v.xy*scale,-v.z/460.,1.);
 }`;
  const fragment = `#version 300 es
 precision highp float;
 in vec3 nrm;
 in vec3 p;
 in vec3 world;
 in float ao;
 in float distanceToCut;
 flat in int tissue;
 flat in int part;
 uniform bool veil;
 uniform int selected;
 uniform float expansion;
 uniform vec3 origin;
 uniform vec3 axes;
 out vec4 result;
 float hash(vec3 q){
   q=fract(q*vec3(.1031,.11369,.13787));
   q+=dot(q,q.yzx+19.19);
   return fract((q.x+q.y)*q.z);
 }
 float noise(vec3 v){
   vec3 a=floor(v),r=fract(v);r=r*r*(3.-2.*r);
   const vec2 p0=vec2(0,1);
   return mix(
      mix(mix(hash(a),hash(a+p0.yxx),r.x),
          mix(hash(a+p0.xyx),hash(a+p0.yyx),r.x),r.y),
      mix(mix(hash(a+p0.xxy),hash(a+p0.yxy),r.x),
          mix(hash(a+p0.xyy),hash(a+1.),r.x),r.y),r.z);
 }
 float wave(float s){
   return sin(s)*clamp(1.-fwidth(s)/3.14,0.,1.);
 }
 float thread(float u,float w){
   float feather=max(.002,.6*fwidth(u));
   return 1.-smoothstep(w-feather,w+feather,abs(u));
 }
 void main(){
   if(distanceToCut<0.)discard;
   vec3 n=normalize(nrm);
   if(n.z<0.)n=-n;
   float edge=1.-clamp(n.z,0.,1.);
   float grain=noise(p*2.4)-.5;
   float fleck=noise(p*.63)-.5;
   float fold=noise(p*.134)-.5;
   float ground=noise(p*.061)-.5;
   float micro=grain+.68*fleck;
   float rough=.009;
   float gloss=.27;
   vec3 base=vec3(.88,.34,.28);
   float a=1.;
   if(tissue==1){
     if(veil){
       a=.105+.42*smoothstep(.18,1.,edge);
       base=mix(vec3(.60,.24,.27),vec3(.91,.67,.57),edge);
       gloss=.07;
     }else{
       vec3 rind=vec3(.714,.239,.204);
       float strata=wave((.4*p.z+p.y)*1.6+fold*2.4);
       float marbling=thread(fold+ground*.75+.125*fleck,.025)*(.46+ground);
       base=rind+vec3(.23,.096,.086)*(ground+.6*fold)+
         vec3(.18,.13,.11)*micro+.018*strata;
       base=mix(base,vec3(.42,.077,.091),marbling*.36);
       float hilum=1.-smoothstep(33.,55.,abs(p.x));
       base=mix(base,vec3(.92,.665,.405)+.21*fleck,hilum*clamp(.6+1.7*ground+fold,0.,1.));
       rough=.021;gloss=.34;
     }
   }else if(tissue==2||tissue==5){
     // Source ureter records include the collecting space at the kidney.
     float pelvis=smoothstep(1054.,1090.,p.y);
     float strand=wave(4.5*p.z+1.35*p.x+.1*p.y+fold);
     base=mix(vec3(.946,.719,.394),vec3(.98,.865,.634),pelvis);
     base+=vec3(.11,.083,.065)*micro+.019*strand+.09*fold;
     if(tissue==5)base*=vec3(.96,.82,.80);
   }else if(tissue==3||tissue==0){
     base=tissue==3?vec3(.865,.174,.126):vec3(.141,.407,.715);
     base+=.09*micro+.05*ground;gloss=.36;
   }else if(tissue==7){
     base=vec3(1.,.74,.48)+.12*micro;
     gloss=.1;
   }else{
     vec3 q=(world-origin)*2./axes;
     float u=atan(q.x,tissue==6 ? -q.z : q.z),h=q.y;
     float f1=wave(11.*u+1.3*h+fold*3.6+ground*2.8);
     float f2=wave(33.*h-6.*u+f1+2.*fleck+3.*ground);
     float detail=wave(p.y*3.2+p.x*.47+fleck*.65+3.7*fold);
     float bundle=wave(41.*u+6.*h+1.1*f2+5.*fold);
     if(tissue==4){
       float vessels=thread(fold+ground+.018*f2+.045*fleck,.013);
       base=vec3(.755,.315,.261)+.023*detail+.039*f1+.025*bundle+.15*ground+.095*micro;
       base=mix(base,vec3(.435,.105,.134),vessels*.46);
       rough=.028;
     }else{
       float waviness=(1.-smoothstep(.1,1.,expansion))*.6+.4;
       float groove=thread(fold+.7*ground+.14*f1+.024*detail,.037);
       float crease=waviness*(f1*.18+f2*.14+.38*fleck+.088*bundle-.52*groove);
       base=mix(vec3(.59,.202,.19),vec3(.93,.57,.404),clamp(.54+crease+fold*.66,0.,1.));
       base+=.118*micro+.12*ground;
       float wall=1.-smoothstep(0.,15.,distanceToCut);
       base*=1.-.26*wall;
       base*=.9+.1*smoothstep(.05,.6,abs(q.z)+abs(q.x));
       rough=.03;gloss=.2;
     }
   }
   n=normalize(n+rough*vec3(grain,fold+fleck,0));
   float wrap=clamp(dot(n,normalize(vec3(-.52,.74,.45)))*.51+.49,0.,1.);
   float key=pow(wrap,1.65);
   float bounce=max(0.,dot(n,normalize(vec3(.48,-.49,.6))));
   float back=max(0.,dot(n,normalize(vec3(.86,.36,-.18))));
   float rim=max(0.,dot(n,normalize(vec3(-.85,.05,-.28))));
   float spec=pow(max(0.,dot(n,normalize(vec3(-.39,.445,.89)))),48.);
   float soft=pow(max(0.,dot(n,normalize(vec3(.25,.34,.83)))),18.);
   float light=.37+.63*ao;
   vec3 col=base*light*(vec3(.266,.19,.196)+
      vec3(1.12,1.065,.986)*key+vec3(.24,.22,.24)*bounce);
   col+=vec3(.88,.95,1.)*light*gloss*(spec+.39*soft);
   col+=light*(vec3(.40,.63,.757)*back*back*.87+vec3(.684,.338,.18)*rim*rim*.74);
   col+=vec3(.35,.19,.145)*edge*edge*light;
   vec3 hot=max(vec3(0.),col-.78);
   col-=hot*hot/(.22+hot);
   if(part==selected){
     col=mix(col,vec3(.82,.99,.868),.16+.5*edge);
     a=max(a,.5);
   }
   result=vec4(clamp(col,0.,1.)*a,a);
 }`;

  function graphics(gl) {
    const p = S.Body.material(gl, vertex, fragment);
    const v = gl.createBuffer(),
      f = gl.createBuffer();
    gl.useProgram(p.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, v);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let last;
    return {
      draw(mesh, cam, center, selected) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.viewport(0, 0, cam.width, cam.height);
        gl.uniformMatrix3fv(p.camera, false, cam.m);
        gl.uniform2f(p.scale, (2 * cam.scale) / cam.width, (2 * cam.scale) / cam.height);
        gl.uniform3fv(p.center, center);
        gl.uniform3fv(p.axes, mesh.s.size);
        gl.uniform3fv(p.origin, mesh.s.center);
        gl.uniform1f(p.expansion, mesh.s.shown / U.high);
        gl.uniform4fv(p.plane, mesh.plane);
        gl.uniform1i(p.selected, selected || 0);
        if (last !== mesh) {
          gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
          last = mesh;
        }
        const count = mesh.cutAt;
        gl.uniform1i(p.veil, 0);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
        if (count < mesh.indices.length) {
          gl.enable(gl.BLEND);
          gl.enable(gl.CULL_FACE);
          gl.uniform1i(p.veil, 1);
          gl.drawElements(gl.TRIANGLES, mesh.indices.length - count, gl.UNSIGNED_INT, count * 4);
          gl.disable(gl.CULL_FACE);
          gl.disable(gl.BLEND);
        }
      },
      dispose() {
        gl.deleteBuffer(v);
        gl.deleteBuffer(f);
        gl.deleteProgram(p.program);
      },
    };
  }
  function fallback(canvas) {
    const ctx = canvas.getContext('2d');
    let px, data, layer, last;
    const target = (w, h) => ({
      depth: new Float32Array(w * h),
      ids: new Uint16Array(w * h),
      rgba: new Uint8ClampedArray(4 * w * h),
    });
    return {
      draw(mesh, cam, center, selected) {
        const { width: w, height: h, m, scale } = cam;
        const { vertices: v, indices, plane, cutAt } = mesh;
        const ghost = cutAt < indices.length;
        if (!data || data.width !== w || data.height !== h) {
          layer = target(w, h);
          last = target(w, h);
          data = new ImageData(layer.rgba, w, h);
        }
        layer.rgba.fill(0);
        if (!px || px.length < v.length) px = new Float32Array(v.length);
        for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
          const x = v[i] - center[0],
            y = v[i + 1] - center[1],
            z = v[i + 2] - center[2];
          px[j] = 0.5 * w + scale * (m[0] * x + m[3] * y + m[6] * z);
          px[j + 1] = 0.5 * h - scale * (m[1] * x + m[4] * y + m[7] * z);
          px[j + 2] = m[2] * x + m[5] * y + m[8] * z;
          const a = v[i + 3],
            b = v[i + 4],
            c = v[i + 5],
            kind = v[i + 9];
          const signed = m[2] * a + m[5] * b + m[8] * c;
          const side = signed < 0 ? -1 : 1;
          const u = (m[0] * a + m[3] * b + m[6] * c) * side;
          const t = (m[1] * a + m[4] * b + m[7] * c) * side;
          const g = Math.abs(signed),
            edge = (1 - g) ** 2;
          const light = 0.4 + 0.6 * v[i + 11];
          const spec = 72 * Math.max(0, -0.31 * u + 0.42 * t + 0.854 * g) ** 27;
          const accent = Math.max(0.88 * u + 0.3 * t - 0.22 * g, 0) ** 2;
          const color = palette[kind];
          const power = light * (0.32 + 1.16 * clamp(0.51 + 0.5 * (-u * 0.53 + t * 0.71 + g * 0.45)) ** 1.52);
          const highlight = v[i + 10] === selected;
          for (let k = 0; k < 3; k++) {
            const shade = power * color[k] + spec + accent * (58 + 33 * k) + (63 - k * 16) * edge;
            px[j + 3 + k] = highlight ? 0.68 * shade + 72 : shade;
          }
          px[j + 6] = ghost && kind === 1 ? 0.14 + 0.48 * edge : 1;
          px[j + 7] = kind === 7 ? 1 : v[i] * plane[0] + v[i + 1] * plane[1] + v[i + 2] * plane[2] + plane[3];
        }
        S.Body.rasterize({ vertices: v, indices: indices.subarray(0, cutAt) }, px, w, h, layer);
        if (ghost) {
          S.Body.rasterize({ vertices: v, indices: indices.subarray(cutAt) }, px, w, h, last);
          const src = last.rgba,
            dst = layer.rgba;
          for (let i = 0, j = 0; i < w * h; i++, j += 4) {
            if (!last.ids[i] || (layer.ids[i] && layer.depth[i] > last.depth[i])) continue;
            const a = src[j + 3] / 255;
            if (layer.ids[i]) for (let k = j; k < j + 3; k++) dst[k] = src[k] * a + dst[k] * (1 - a);
            else for (let k = j; k < j + 4; k++) dst[k] = src[k];
          }
        }
        ctx.putImageData(data, 0, 0);
      },
      dispose() {
        px = data = layer = last = null;
      },
    };
  }

  function create(host, redraw) {
    const row = U.template(3);
    let engine,
      node,
      mesh,
      software,
      emulated = false,
      painted = '',
      destroyed = false,
      signature = '';
    function attach(force = false) {
      node = document.createElement('canvas');
      node.setAttribute('aria-hidden', 'true');
      host.replaceChildren(node);
      const gl = !force && node.getContext('webgl2', { alpha: true, antialias: true });
      if (gl) {
        try {
          engine = graphics(gl);
        } catch (error) {
          console.warn('Renal view', error);
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          return attach(true);
        }
        node.addEventListener(
          'webglcontextlost',
          (e) => {
            e.preventDefault();
            if (!destroyed) {
              attach(true);
              redraw();
            }
          },
          { once: true },
        );
      } else engine = fallback(node);
      software = !gl;
      painted = '';
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      emulated = ext && /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      host.dataset.backend = software ? 'cpu' : 'gl';
    }
    attach();
    function draw(o, view, moving = false) {
      const r = host.getBoundingClientRect();
      if (destroyed || !r.width || !r.height) return;
      const s = U.shape(row, o.ml);
      // The renal crop ends superior to the displaced ureters.
      const key = [o.mode, o.mode === 1 ? 0 : s.shown, o.vessels, o.reveal].join('/');
      if (signature !== key) {
        mesh = build(row, s, o);
        signature = key;
      }
      const pixels = moving
        ? software
          ? 184000
          : emulated
            ? 140000
            : 475000
        : software
          ? 525000
          : emulated
            ? 870000
            : 1750000;
      const ratio = Math.min(
        moving ? 1.1 : software ? 1.4 : Math.max(2, window.devicePixelRatio || 1),
        Math.sqrt(pixels / r.width / r.height),
      );
      const w = Math.max(1, Math.round(r.width * ratio)),
        h = Math.max(1, Math.round(r.height * ratio));
      if (node.width !== w || node.height !== h) {
        node.width = w;
        node.height = h;
      }
      let center = o.mode >= 2 ? s.center : o.mode === 1 ? [0, 1111, 3] : [0, 995, 6];
      const [spanW, spanH] = o.mode === 0 ? [256, 456] : o.mode === 1 ? [222, 228] : [157, 147];
      const extent = Math.max(spanW / w, spanH / h) * Math.min(w, h);
      const cam = S.LVRenderer.camera({ ...view, roll: 0 }, w, h, extent);
      // Pan in the camera plane, keeping picking, cuts and calipers registered.
      if (view.x || view.y)
        center = center.map((c, i) => c - cam.m[3 * i] * (view.x || 0) + cam.m[3 * i + 1] * (view.y || 0));
      const next = [signature, w, h, o.selected, view.yaw, view.pitch, view.x, view.y, view.zoom].join('/');
      if (painted !== next) {
        engine.draw(mesh, cam, center, o.selected);
        painted = next;
      }
      function project(x, y, z) {
        const [u, v, d] = cam.project(x - center[0], y - center[1], z - center[2]);
        return [(r.width * u) / w, (r.height * v) / h, d];
      }
      return {
        s,
        project,
        ppm: (cam.scale * r.width) / w,
        hit: (x, y) => hit(mesh, project, x, y),
        triangles: mesh.indices.length / 3,
        origin: o.mode === 2 ? U.jetOrigin(row, s) : null,
        calipers: o.mode >= 2 ? U.calipers(row, s) : null,
      };
    }
    return {
      draw,
      dispose() {
        destroyed = true;
        engine.dispose();
        node.remove();
      },
    };
  }
  S.UrinaryRenderer = Object.freeze({ create, build, hit, wallRim });
})(globalThis);
