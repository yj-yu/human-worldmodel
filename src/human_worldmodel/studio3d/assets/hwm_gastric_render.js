/* Indexed stomach wall, a cut rim and a quantitative contents surface.
 * The folds, connective fibres and small vessel markings are procedural.
 * The two principal gastric arteries come from the atlas. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    G = S.Gastric,
    F = S.GastricFill;
  function normals(m) {
    const { positions: p, faces: f } = m;
    const out = (m.normals ??= new Float64Array(p.length));
    out.fill(0);
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 3,
        b = f[i + 1] * 3,
        c = f[i + 2] * 3;
      const x = p[b] - p[a],
        y = p[b + 1] - p[a + 1],
        z = p[b + 2] - p[a + 2],
        u = p[c] - p[a],
        v = p[c + 1] - p[a + 1],
        w = p[c + 2] - p[a + 2];
      const nx = y * w - z * v,
        ny = z * u - x * w,
        nz = x * v - y * u;
      out[a] += nx;
      out[a + 1] += ny;
      out[a + 2] += nz;
      out[b] += nx;
      out[b + 1] += ny;
      out[b + 2] += nz;
      out[c] += nx;
      out[c + 1] += ny;
      out[c + 2] += nz;
    }
    for (let i = 0; i < p.length; i += 3) {
      const r = 1 / (Math.sqrt(out[i] ** 2 + out[i + 1] ** 2 + out[i + 2] ** 2) || 1);
      out[i] *= r;
      out[i + 1] *= r;
      out[i + 2] *= r;
    }
    return out;
  }
  // A cut follows material coordinates so it remains on the same portion
  // of the wall throughout the contraction. Interpolate both lips on each
  // triangle edge, and use the exact same vertices for their joining strip.
  function topology(state, mode, cut, arteries = false, inlet = 86) {
    const triangles = [],
      refs = [];
    for (const m of state.meshes) {
      const { id, rest, faces: f } = m;
      const hollow = mode === 'wall' && id === 0;
      if ((id >= 3 && (mode !== 'outer' || !arteries)) || (id && mode === 'volume')) continue;
      const type = id === 0 ? (mode === 'volume' ? 6 : 1) : id === 1 ? 4 : id === 2 ? 5 : 7;
      const offset = type === 1 ? 2.2 : 0;
      const byPoint = new Map(),
        byEdge = new Map();
      function point(a, b = a, r = 0) {
        const outer = refs.push({ m, a, b, r, type, offset }) - 1;
        if (hollow) refs.push({ m, a, b, r, type: 2, offset: 0 });
        return outer;
      }
      function existing(a) {
        if (!byPoint.has(a)) byPoint.set(a, point(a));
        return byPoint.get(a);
      }
      function clipped(a, b, da, db) {
        const key = Math.min(a, b) * rest.length + Math.max(a, b);
        if (!byEdge.has(key)) byEdge.set(key, point(a, b, da / (da - db)));
        return byEdge.get(key);
      }
      const distance = (i) => (hollow ? cut - rest[i + 2] : id === 1 ? inlet - rest[i + 1] : 1);
      function add(a, b, c) {
        triangles.push(a, b, c);
        if (hollow) triangles.push(a + 1, c + 1, b + 1);
      }
      for (let i = 0; i < f.length; i += 3) {
        const a = f[i] * 3,
          b = f[i + 1] * 3,
          c = f[i + 2] * 3;
        const da = distance(a),
          db = distance(b),
          dc = distance(c);
        if (da >= 0 && db >= 0 && dc >= 0) {
          add(existing(a), existing(b), existing(c));
          continue;
        }
        if (da < 0 && db < 0 && dc < 0) continue;
        const polygon = [],
          bridge = [];
        for (let j = 0; j < 3; j++) {
          const u = f[i + j] * 3,
            v = f[i + ((j + 1) % 3)] * 3,
            du = distance(u),
            dv = distance(v);
          if (du >= 0) polygon.push(existing(u));
          if (du >= 0 === dv >= 0) continue;
          const k = clipped(u, v, du, dv);
          polygon.push(k);
          if (hollow) {
            const k2 = refs.push({ ...refs[k], type: 3 }) - 1;
            refs.push({ ...refs[k + 1], type: 3 });
            bridge.push(k2);
          }
        }
        for (let j = 2; j < polygon.length; j++) add(polygon[0], polygon[j - 1], polygon[j]);
        if (hollow) {
          const [a, b] = bridge;
          triangles.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    }
    const vertices = new Float32Array(refs.length * 12);
    for (let i = 0; i < refs.length; i++) {
      const { m, a, b, r, type, offset } = refs[i],
        k = i * 12;
      for (let j = 0; j < 3; j++) vertices[k + j + 6] = m.rest[a + j] * (1 - r) + m.rest[b + j] * r;
      vertices[k + 9] = type;
      vertices[k + 10] = m.id + 1;
      vertices[k + 11] = offset;
    }
    return { indices: new Uint32Array(triangles), vertices, refs, mode, cut, arteries };
  }
  function update(state, mesh) {
    const { vertices: v, refs } = mesh;
    for (const m of state.meshes) normals(m);
    for (let i = 0; i < refs.length; i++) {
      const { m, a, b, r, type, offset } = refs[i],
        k = i * 12,
        p = m.positions,
        n = m.normals;
      for (let j = 0; j < 3; j++) {
        const normal = (1 - r) * n[a + j] + r * n[b + j];
        v[k + j] = (1 - r) * p[a + j] + r * p[b + j] + offset * normal;
        v[k + j + 3] = type === 2 ? -normal : type === 3 ? Number(j === 2) : normal;
      }
    }
    return mesh;
  }
  const vertex = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 point;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec3 rest;
  layout(location=3) in vec3 props;
  uniform mat3 camera;
  uniform vec2 scale;
  uniform vec3 center;
  out vec3 view;
  out vec3 nrm;
  out vec3 p;
  out vec3 world;
  out float depth;
  flat out int tissue;
  void main(){
    tissue=int(props.x+.5);
    nrm=camera*normal;
    view=camera*(point-center);
    world=point;p=rest;depth=props.z;
    gl_Position=vec4(view.xy*scale,-view.z/320.,1.);
  }`;
  const fragment = `#version 300 es
  precision highp float;
  in vec3 view;
  in vec3 nrm;
  in vec3 p;
  in vec3 world;
  in float depth;
  flat in int tissue;
  uniform vec2 signal;
  uniform float section;
  uniform vec3 pool;
  uniform float alternate;
  out vec4 outColor;
  float hash3(vec3 v){
    v=fract(v*vec3(.1031,.11369,.13787));
    v+=dot(v,v.yzx+19.19);
    return fract((v.x+v.y)*v.z);
  }
  float noise(vec3 p0){
    vec3 i=floor(p0),f=fract(p0);
    f=f*f*(3.-2.*f);
    return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),
                   mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),
                   mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
  void main(){
    vec3 n=normalize(nrm);
    if(n.z<0.)n=-n;
    float coarse=noise(p*.078), ridges=noise(p*.19+2.5*coarse);
    float px=max(length(dFdx(view)),length(dFdy(view)));
    float fine=1.-smoothstep(.25,1.45,px);
    float grain=(noise(p*1.3)-.5)*fine;
    float sheen=.43,gloss=64.,relief=.05*grain,ao=1.;
    vec3 color=vec3(.90,.37,.28);
    vec3 warm=vec3(1.,.48,.1);
    float blood=0.;
    vec2 pos=vec2(.86*(p.x-14.),p.y-3.);
    float radius=length(pos);
    float crossFold=radius-.23*p.z+1.65*sin(p.z*.28+coarse*3.1)+4.4*coarse+2.3*ridges;
    float groove=.5-.5*cos(.91*crossFold);
    float muscle=.5+.5*sin(4.4*(radius-.15*p.z)+9.*coarse+4.*ridges);
    float tissueNoise = noise(.33*p+.9*ridges);
    float bloodNoise = noise(p*vec3(.058,.039,.083)+.21*coarse+.12*ridges+.06*tissueNoise);
    float arterioles = (1.-smoothstep(.007,.012+.9*fwidth(bloodNoise),abs(bloodNoise-.53)))
                       *smoothstep(.17,.8,coarse);
    float fineFlow=noise(.165*p+.38*bloodNoise+.065*tissueNoise);
    float capillaries=(1.-smoothstep(.003,.009+.8*fwidth(fineFlow),abs(fineFlow-.42)))
                    *fine*(1.-smoothstep(.05,.25,abs(bloodNoise-.53)));
    if(tissue==2){
      // Mucosal folds curve around the gastric body and become narrower
      // along the antrum. Rest-space detail follows the deforming surface.
      float fold=smoothstep(.05,.84,groove);
      float micro=.5+.5*sin(1.97*crossFold+7.*ridges+3.*coarse);
      float valley=pow(groove,2.2);
      float line=.36+.64*smoothstep(-17.,18.,p.x);
      relief+=line*(1.7*fold+.42*micro)+.24*ridges+.045*muscle*fine;
      color=mix(vec3(.46,.084,.057),vec3(1.,.49,.315),.76*fold+.14*micro+.15*coarse);
      color=mix(color,vec3(.99,.63,.23),signal.x*(.13+.27*ridges));
      color=mix(color,vec3(.58,.05,.075),capillaries*.21);
      color+=vec3(.036,.078,.08)*(tissueNoise-.5);
      relief+=.15*tissueNoise;
      sheen=.26+.23*valley;gloss=57.;
      ao=.58+.32*smoothstep(-40.,18.,p.z)+.1*coarse;
    }else if(tissue==3){
      float layer=smoothstep(.63,.7,depth)-smoothstep(.76,.86,depth);
      color=mix(vec3(1.,.88,.61),vec3(.92,.42,.27),.27+.6*layer+.37*smoothstep(.8,2.25,depth));
      color+=.09*grain;gloss=19.;sheen=.12;
    }else if(tissue==8){
      // Planar volume gauge. Low-amplitude roughness affects light only.
      float light=pow(max(0.,1.-n.z),2.);
      color=mix(vec3(1.,.61,.134),vec3(1.,.87,.40),.26+light*.41+.22*coarse);
      relief=.07*coarse+.03*ridges+.018*grain;
      vec2 s=vec2(world.x,dot(world.yz,vec2(pool.y,-pool.x)));
      vec2 grid=abs(fract(.1*s+.5)-.5)/max(.007*vec2(1.),fwidth(s)*.1);
      float net=1.-smoothstep(.18,.93,min(grid.x,grid.y));
      color+=.27*net*vec3(.4,.7,.83);
      sheen=.61;gloss=113.;
    }else if(tissue==6){
      // A closed equivalent-volume display. Contours in a 10 mm grid
      // expose local deformation without implying measured fluid height.
      float edge=1.-pow(max(0.,n.z),.72);
      float band=abs(fract(.1*world.y+.5)-.5);
      float line=1.-smoothstep(.012,.015+max(fwidth(world.y)*.11,.01),band);
      color=mix(vec3(.45,.16,.02),vec3(1.,.65,.16),.52+.37*edge+.17*coarse);
      color+=.43*vec3(.87,.78,.42)*line;
      sheen=.67;gloss=92.;
    }else if(tissue==7){
      color=vec3(.86,.057,.11)+ridges*vec3(.08,.034,.021);gloss=48.;
    }else{
      float fibre=mix(.5,muscle,fine);
      float vein=arterioles*(tissue==1?1.:.45);
      color=tissue==1?vec3(.93,.50,.451):tissue==5?vec3(.85,.445,.333):vec3(.85,.395,.316);
      if(tissue==5)color=mix(color,warm,.72*signal.y);
      color+=vec3(.12,.23,.18)*(coarse-.56)+.103*(ridges-.45)+.077*(tissueNoise-.5)+.032*(fibre-.5);
      color=mix(color,vec3(.57,.05,.096),.61*vein+.31*capillaries);
      relief+=.29*coarse+.18*ridges+.11*tissueNoise+.022*fibre+.102*vein+.035*capillaries;
      sheen=.36+.10*ridges;gloss=82.;
      if(tissue==1){
        blood=.26*(1.-smoothstep(9.,39.,length(pos)));
        ao=1.-blood;
        color=mix(color,warm,.25*signal.x);
      }
    }
    if(tissue<=3&&pool.z<500.){
      float h=dot(world.yz,pool.xy)-pool.z;
      float width=max(.15,fwidth(h));
      float tint=smoothstep(-width,width,-h);
      float mark=1.-smoothstep(.18,.33+width,abs(h));
      color=mix(color,vec3(.99,.58,.09),tint*(tissue==2?.66:.4));
      color+=vec3(.36,.35,.07)*exp(-1.2*abs(h));
      color=mix(color,vec3(1.,1.,.53),mark);
      sheen+=.16*tint;
    }
    // Height-gradient perturbation in metric coordinates, including for
    // folds seen obliquely near the opening.
    vec3 s1=cross(dFdy(view),n),s2=cross(n,dFdx(view));
    float area=dot(dFdx(view),s1);
    vec3 g=(s1*dFdx(relief)+s2*dFdy(relief))*sign(area)/max(.00001,abs(area));
    n=normalize(n-g/(1.+.44*length(g)));
    vec3 key=normalize(vec3(-.55,.82,.69));
    vec3 fill=normalize(vec3(.82,.14,.51));
    vec3 back=normalize(vec3(-.36,.69,-.52));
    float scatter=clamp((.35+dot(n,key))/1.35,0.,1.);
    vec3 diffuse=color*(vec3(.34,.265,.25)+vec3(.86,.9,.88)*scatter
      +vec3(.19,.22,.25)*max(dot(n,fill),0.));
    diffuse+=vec3(.15,.021,.015)*max(n.z,0.)*(1.-scatter);
    float spec=pow(max(0.,dot(n,normalize(key+vec3(0.,0.,1.)))),gloss);
    float spec2=pow(max(0.,dot(n,normalize(fill+vec3(0.,0.,1.)))),gloss*.48);
    float edge=pow(max(0.,1.-abs(n.z)),3.);
    vec3 lit=ao*diffuse+vec3(1.,.9,.84)*sheen*spec+vec3(.76,.86,1.)*sheen*.6*spec2;
    lit+=vec3(.43,.72,.83)*(.33*edge+.5*pow(max(0.,dot(n,back)),3.));
    if(tissue<=3&&alternate<500.){
      float h=abs(dot(world.yz,pool.xy)-alternate);
      float line=1.-smoothstep(.18,.46+.9*max(.1,fwidth(h)),h);
      lit=mix(lit+vec3(.0,.14,.28)*exp(-h),vec3(.43,.84,1.),line);
    }
    if(tissue<=3&&section<100.){
      float x=abs(p.x-section);
      float mark=1.-smoothstep(.12,.28+max(.02,fwidth(p.x)),x);
      lit=mix(lit+vec3(.01,.25,.31)*exp(-1.04*x),vec3(.56,1.,.92),.95*mark);
    }
    outColor=vec4(lit,1.);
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
    let last;
    return {
      draw(mesh, cam, center, o) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.viewport(0, 0, cam.width, cam.height);
        gl.uniformMatrix3fv(p.camera, false, cam.m);
        gl.uniform2f(p.scale, (2 * cam.scale) / cam.width, (2 * cam.scale) / cam.height);
        gl.uniform3fv(p.center, center);
        gl.uniform2f(p.signal, o.stomach || 0, o.intestine || 0);
        gl.uniform1f(p.section, o.section ?? 999);
        const pool = o.pool;
        gl.uniform3f(p.pool, pool?.y ?? 0, pool?.z ?? 0, pool?.level ?? 999);
        gl.uniform1f(p.alternate, o.alternate ?? 999);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
        if (mesh !== last) {
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
          last = mesh;
        }
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
      },
      dispose() {
        gl.deleteProgram(p.program);
        gl.deleteBuffer(v);
        gl.deleteBuffer(f);
      },
    };
  }
  const palette = [
    null,
    [234, 129, 115],
    [203, 75, 53],
    [255, 202, 138],
    [213, 102, 86],
    [219, 111, 79],
    [253, 165, 48],
    [223, 27, 35],
    [255, 198, 86],
  ];
  function fallback(canvas) {
    const ctx = canvas.getContext('2d');
    let image, depth, ids, buffer;
    return {
      draw(mesh, cam, center, o) {
        const { width: w, height: h, m } = cam;
        if (!image || image.width !== w || image.height !== h) {
          image = ctx.createImageData(w, h);
          depth = new Float32Array(w * h);
          ids = new Uint16Array(w * h);
        }
        image.data.fill(0);
        const v = mesh.vertices;
        if (!buffer || buffer.length < v.length) buffer = new Float32Array(v.length);
        const px = buffer;
        for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
          const [x, y, z] = cam.project(v[i] - center[0], v[i + 1] - center[1], v[i + 2] - center[2]);
          px[j] = x;
          px[j + 1] = y;
          px[j + 2] = z;
          const a = v[i + 3],
            b = v[i + 4],
            c = v[i + 5],
            k = v[i + 9];
          const nz = m[2] * a + m[5] * b + m[8] * c,
            sign = nz < 0 ? -1 : 1;
          const nx = (m[0] * a + m[3] * b + m[6] * c) * sign;
          const ny = (m[1] * a + m[4] * b + m[7] * c) * sign;
          const fold =
            k === 2 ? Math.cos(0.81 * Math.hypot(0.86 * (v[i + 6] - 14), v[i + 7] - 3) - 0.13 * v[i + 8]) : 0;
          const shade = 0.42 + 0.13 * fold + 0.76 * Math.max(0, 0.65 * Math.abs(nz) + 0.6 * ny - 0.46 * nx);
          const spec = Math.pow(Math.max(0, 0.89 * Math.abs(nz) + 0.38 * ny - 0.25 * nx), 28) * 86;
          const tint = k === 5 ? o.intestine : k < 3 ? o.stomach : 0;
          for (let q = 0; q < 3; q++) {
            const col = palette[k][q];
            px[j + 3 + q] = (col + (palette[6][q] - col) * 0.53 * (tint || 0)) * shade + spec;
          }
          px[j + 6] = px[j + 7] = 1;
        }
        S.Body.rasterize(mesh, px, w, h, { depth, ids, rgba: image.data });
        if (o.section != null || o.mode === 'volume' || o.pool) {
          for (let i = 0; i < ids.length; i++) {
            if (ids[i] !== 1) continue;
            if (o.pool && o.mode !== 'volume') {
              const x = ((i % w) - w * 0.5) / cam.scale,
                y = (h * 0.5 - Math.floor(i / w)) / cam.scale;
              const height = (axis) =>
                center[axis / 3] + x * m[axis] + y * m[axis + 1] + depth[i] * m[axis + 2];
              const dist = height(3) * o.pool.y + height(6) * o.pool.z - o.pool.level;
              if (o.alternate != null && Math.abs(dist + o.pool.level - o.alternate) * cam.scale < 1.05)
                image.data.set([107, 214, 255, 255], 4 * i);
              else if (Math.abs(dist) * cam.scale < 1.05) image.data.set([255, 241, 126, 255], 4 * i);
              else if (dist < 0)
                for (let j = 0; j < 3; j++)
                  image.data[4 * i + j] = image.data[4 * i + j] * 0.5 + 0.5 * palette[6][j];
              continue;
            }
            const axis = o.mode === 'volume' ? 3 : 0;
            const s =
              center[axis / 3] +
              (((i % w) - w * 0.5) * m[axis] + (h * 0.5 - Math.floor(i / w)) * m[axis + 1]) / cam.scale +
              depth[i] * m[axis + 2];
            const line = axis === 0 ? o.section : Math.round(s / 10) * 10;
            if (Math.abs(s - line) * cam.scale < 0.8)
              image.data.set(axis ? [254, 205, 104] : [159, 255, 238], 4 * i);
          }
        }
        ctx.putImageData(image, 0, 0);
      },
      dispose() {},
    };
  }
  // Pick the foremost displayed triangle, including the cut rim and
  // inner lining. Store barycentric coordinates so the probe can follow
  // that same bit of tissue while the wave travels.
  function hit(mesh, project, x, y) {
    const { vertices: v, indices: f } = mesh;
    const p = new Float32Array(v.length / 4);
    for (let i = 0; i < v.length; i += 12) p.set(project(v[i], v[i + 1], v[i + 2]), i / 4);
    let best = -Infinity,
      probe = null;
    for (let k = 0; k < f.length; k += 3) {
      const a = 3 * f[k],
        b = 3 * f[k + 1],
        c = 3 * f[k + 2];
      const ex = p[b] - p[a],
        ey = p[b + 1] - p[a + 1],
        fx = p[c] - p[a],
        fy = p[c + 1] - p[a + 1];
      const det = ex * fy - ey * fx;
      if (Math.abs(det) < 1e-9) continue;
      const dx = x - p[a],
        dy = y - p[a + 1];
      const u = (dx * fy - dy * fx) / det;
      if (u < 0 || u > 1) continue;
      const w = (dy * ex - dx * ey) / det;
      if (w < 0 || u + w > 1) continue;
      const z = (1 - u - w) * p[a + 2] + u * p[b + 2] + w * p[c + 2];
      if (z <= best) continue;
      best = z;
      const at = (j) => (1 - u - w) * v[4 * a + j] + u * v[4 * b + j] + w * v[4 * c + j];
      probe = { type: v[4 * a + 9], organ: v[4 * a + 10] - 1, at: () => [at(0), at(1), at(2)] };
    }
    return probe;
  }
  function create(host, redraw) {
    let node,
      engine,
      state,
      mesh,
      cpu,
      disposed = false;
    function attach(force) {
      node = document.createElement('canvas');
      node.setAttribute('aria-hidden', 'true');
      host.replaceChildren(node);
      const gl = !force && node.getContext('webgl2', { alpha: true, antialias: true });
      if (gl) {
        try {
          engine = graphics(gl);
        } catch (err) {
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          console.warn('gastric shader', err);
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
      } else engine = fallback(node);
      cpu = !gl;
      host.dataset.backend = cpu ? 'cpu' : 'gl';
      state = G.create(cpu ? 1 : 2);
      mesh = null;
    }
    attach(false);
    function draw(o, view, moving) {
      const r = host.getBoundingClientRect();
      if (disposed || !r.width || !r.height) return;
      const ratio = Math.min(
        cpu ? 1 : 2.25,
        Math.max(1, window.devicePixelRatio || 1) * (cpu || moving ? 1 : 1.5),
        Math.sqrt(
          (o.inspect && !moving ? (cpu ? 910000 : 2850000) : cpu ? 290000 : moving ? 420000 : 1250000) /
            (r.width * r.height),
        ),
      );
      const w = Math.max(1, Math.round(r.width * ratio)),
        h = Math.max(1, Math.round(r.height * ratio));
      if (node.width !== w || node.height !== h) {
        node.width = w;
        node.height = h;
      }
      const first = state.meshes[0],
        ml = o.ml ?? first.raw,
        cut = o.cut ?? 3;
      const gauge = o.mode === 'volume' || o.ml != null;
      G.update(state, gauge ? F.capacity : ml, o.phase, o.motion);
      const pool = gauge ? F.solve(first, ml, !!o.upright) : null;
      if (o.mode === 'volume') {
        normals(first);
        mesh = F.contents(first, pool);
      } else {
        if (!mesh || mesh.mode !== o.mode || mesh.cut !== cut || !!o.arteries !== mesh.arteries)
          mesh = topology(state, o.mode, cut, !!o.arteries);
        update(state, mesh);
      }
      const center = o.mode === 'volume' ? [39, 0, 0] : [21, 3, 0];
      const cam = S.LVRenderer.camera(
        { ...view, roll: 0 },
        w,
        h,
        o.mode === 'volume' ? 211 : gauge ? 265 : 233,
      );
      // Optional translation in camera-space mm. Project the pan back
      // onto material axes so the cut, shading and picking use one frame.
      if (view.x || view.y)
        for (let k = 0; k < 3; k++)
          center[k] -= (view.x || 0) * cam.m[3 * k] + (view.y || 0) * cam.m[3 * k + 1];
      const alternate = pool && o.comparison != null ? F.solve(first, o.comparison, !!o.upright).level : null;
      engine.draw(mesh, cam, center, { ...o, pool, alternate });
      const project = (x, y, z) => {
        const [u, v, zc] = cam.project(x - center[0], y - center[1], z - center[2]);
        return [(r.width * u) / w, (r.height * v) / h, zc];
      };
      return {
        ppm: (r.width * cam.scale) / w,
        project,
        state,
        pool,
        pick: (x, y) => hit(mesh, project, x, y),
        triangles: mesh.indices.length / 3,
      };
    }
    return {
      draw,
      get software() {
        return cpu;
      },
      dispose() {
        disposed = true;
        engine.dispose();
        node.remove();
      },
    };
  }
  S.GastricRenderer = Object.freeze({ create, topology, update, hit });
})(globalThis);
