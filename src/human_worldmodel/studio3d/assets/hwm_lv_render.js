/* Cavity, wall and long-axis dissections. Both backends use the same
 * triangles. Procedural relief represents materials, not patient anatomy.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    L = S.Ventricle,
    { spokes } = L;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function topology(g, opening, blood) {
    const { len: n, rows, side, sign, xyz } = g;
    const faces = [],
      sources = [],
      kinds = [],
      depth = [];
    // Materials: epicardium, endocardium, section, rim, blood, basal cap.
    function add(i, kind, t) {
      sources.push(i);
      kinds.push(kind);
      depth.push(t);
      return sources.length - 1;
    }
    function quad(a, b, c, d) {
      faces.push(a, b, c, a, c, d);
    }
    const layer = blood ? 1 : 2;
    for (let k = 0; k < layer; k++) for (let j = 0; j < n; j++) add(k * n + j, blood ? 5 : k ? 1 : 2, k);
    const span = blood ? 0 : clamp(2 * Math.round(opening / 2), 0, 32);
    // Order columns by angle as seen from the apex. The two VTK sets
    // wind in opposite directions. Centre the opening on the camera at yaw 0.
    const keep = (j) => {
      const angle = sign < 0 ? j : spokes - j - 1;
      return Math.abs(angle + 0.5 - spokes / 4) >= span / 2;
    };
    const faceSize = side.length / spokes;
    const cap = blood ? add(-1, 6, 0) : 0;
    for (let j = 0; j < spokes; j++) {
      if (!keep(j)) continue;
      for (let i = j * faceSize; i < (j + 1) * faceSize; i += 3) {
        const a = side[i],
          b = side[i + 1],
          c = side[i + 2];
        faces.push(a, b, c);
        if (!blood) faces.push(a + n, b + n, c + n);
      }
      const j1 = (j + 1) % spokes;
      const a = n - spokes + j,
        b = n - spokes + j1;
      if (blood) faces.push(add(a, 6, 0), add(b, 6, 0), cap);
      else quad(add(a, 4, 0), add(b, 4, 0), add(b + n, 4, 1), add(a + n, 4, 1));
      for (const cut of [keep((j + spokes - 1) % spokes) ? -1 : j, keep(j1) ? -1 : j1]) {
        if (cut < 0 || blood) continue;
        let lastIn = add(0, 3, 0),
          lastOut = add(n, 3, 1);
        for (let r = 0; r < rows; r++) {
          const i = 1 + r * spokes + cut;
          const a = add(i, 3, 0),
            b = add(i + n, 3, 1);
          quad(lastIn, a, b, lastOut);
          lastIn = a;
          lastOut = b;
        }
      }
    }
    const vertices = new Float32Array(sources.length * 12);
    for (let j = 0; j < sources.length; j++) {
      const d = j * 12,
        k = sources[j] * 3;
      if (k >= 0) {
        vertices[d + 6] = xyz[k];
        vertices[d + 7] = xyz[k + 1];
        vertices[d + 8] = xyz[k + 2];
      }
      vertices[d + 9] = kinds[j];
      vertices[d + 10] = kinds[j];
      vertices[d + 11] = depth[j];
    }
    return { sources: new Int32Array(sources), vertices, indices: new Uint16Array(faces), blood, opening };
  }

  function update(mesh, g) {
    const { sources, vertices: v, indices: f } = mesh;
    const p = g.points;
    for (let i = 0; i < sources.length; i++) {
      const k = sources[i] * 3,
        o = i * 12;
      if (k >= 0) {
        v[o] = p[k];
        v[o + 1] = p[k + 1];
        v[o + 2] = p[k + 2];
      } else {
        for (let j = 0; j < 3; j++) {
          let center = 0;
          for (let u = g.len - spokes; u < g.len; u++) center += p[u * 3 + j];
          v[o + j] = center / spokes;
        }
      }
      v[o + 3] = v[o + 4] = v[o + 5] = 0;
    }
    // Area-weighted normals. The wall, cut faces and basal chamfer keep
    // separate vertices so normal interpolation stops at the cut edge.
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 12,
        b = f[i + 1] * 12,
        c = f[i + 2] * 12;
      const u = v[b] - v[a],
        q = v[b + 1] - v[a + 1],
        r = v[b + 2] - v[a + 2];
      const x = v[c] - v[a],
        y = v[c + 1] - v[a + 1],
        z = v[c + 2] - v[a + 2];
      const nx = q * z - r * y,
        ny = r * x - u * z,
        nz = u * y - q * x;
      for (let j = i; j < i + 3; j++) {
        const k = f[j] * 12;
        v[k + 3] += nx;
        v[k + 4] += ny;
        v[k + 5] += nz;
      }
    }
    for (let a = 0; a < v.length; a += 12) {
      const size = Math.hypot(v[a + 3], v[a + 4], v[a + 5]) || 1;
      v[a + 3] /= size;
      v[a + 4] /= size;
      v[a + 5] /= size;
    }
    return mesh;
  }
  function camera({ yaw, pitch, roll, zoom }, width, height, extent) {
    const cs = Math.cos(yaw),
      sn = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      cr = Math.cos(roll),
      sr = Math.sin(roll);
    const m = new Float32Array([
      cs * cr + sr * sp * sn,
      cs * sr - cr * sp * sn,
      cp * sn,
      -sr * cp,
      cr * cp,
      sp,
      -sn * cr + sr * sp * cs,
      -sn * sr - cr * sp * cs,
      cp * cs,
    ]);
    const scale = (Math.min(width, height) * zoom) / extent;
    function project(x, y, z) {
      return [
        width * 0.5 + scale * (x * m[0] + y * m[3] + z * m[6]),
        height * 0.5 - scale * (x * m[1] + y * m[4] + z * m[7]),
        x * m[2] + y * m[5] + z * m[8],
      ];
    }
    return { m, scale, project, width, height };
  }
  const vertex = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 point;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec3 rest;
  layout(location=3) in vec3 material;
  uniform mat3 camera;
  uniform vec2 scale;
  uniform float center;
  out vec3 direction;
  out vec3 tissue;
  out vec3 view;
  out float wall;
  out float height;
  flat out float part;
  void main(){
    tissue=rest;wall=material.z;part=material.x;
    height=point.y;
    view=camera*(point-vec3(0.,center,0.));
    direction=camera*normal;
    gl_Position=vec4(view.xy*scale,-view.z/250.,1.);
  }`;
  const fragment = `#version 300 es
  precision highp float;
  in vec3 direction;
  in vec3 tissue;
  in vec3 view;
  in float wall;
  in float height;
  flat in float part;
  uniform float cut;
  uniform float pump;
  uniform float lengthY;
  out vec4 outColor;
  float hash3(vec3 x){
    x=fract(x*.1031);x+=dot(x,x.zyx+33.33);return fract((x.x+x.y)*x.z);
  }
  float noise3(vec3 p){
    vec3 a=floor(p),b=fract(p);
    b=b*b*(3.-2.*b);
    return mix(mix(mix(hash3(a),hash3(a+vec3(1,0,0)),b.x),
                   mix(hash3(a+vec3(0,1,0)),hash3(a+vec3(1,1,0)),b.x),b.y),
               mix(mix(hash3(a+vec3(0,0,1)),hash3(a+vec3(1,0,1)),b.x),
                   mix(hash3(a+vec3(0,1,1)),hash3(a+vec3(1)),b.x),b.y),b.z);
  }
  void main(){
    vec3 n=normalize(direction);
    n=n.z<0.?-n:n;
    vec3 p=tissue;
    float foot=max(length(dFdx(p)),length(dFdy(p)));
    float detail=1.-smoothstep(.16,.65,foot);
    float dist=clamp(-p.y/lengthY,0.,1.);
    float speckle=noise3(.74*p);
    float tissueBand=noise3(.14*p);
    float cells=noise3(p*2.85);
    // Circumferential fibres with continuously varying slope through the wall.
    vec3 tangent=normalize(vec3(-p.z,.12,p.x));
    float slope=mix(.64,-.72,wall);
    vec3 strand=normalize(tangent+vec3(0,slope,0));
    vec3 crossFiber=p-0.76*dot(p,strand)*strand;
    vec3 grain=vec3(dot(p,tangent)*.7,p.y+.6*p.x+.15*p.z,p.z-.32*p.x);
    float weave=noise3(crossFiber*vec3(.5,1.7,.51)+tissueBand*2.);
    float groove=noise3(grain*vec3(.38,1.52,.61)+speckle*.38);
    float relief=0.;
    float sheen=.31;
    float gloss=49.;
    float occlusion=1.;
    vec3 color;
    if(part==1.){
      float fat=smoothstep(.56,.79,tissueBand*.8+speckle*.2);
      color=mix(vec3(.64,.185,.14),vec3(.96,.66,.34),fat*.69);
      color+=vec3(.11,.078,.055)*(weave-.5);
      relief=.21*speckle+.09*weave+.038*detail*cells;
      sheen=.45;gloss=81.;
    }else if(part==2.){
      float ridges=noise3(p*vec3(.48,.17,.55)+tissueBand*1.54);
      float net=abs(ridges-.48);
      float veins=1.-smoothstep(.045,.19,net);
      float bands=noise3(p*vec3(.27,.116,.23)+speckle*.22);
      color=mix(vec3(.42,.071,.075),vec3(.87,.37,.27),.24+bands*.65);
      color+=vec3(.09,.065,.047)*(veins-.25);
      relief=.39*veins+.72*bands+.062*speckle+.028*detail*cells;
      occlusion=(.80+.20*bands)*(1.-.29*smoothstep(.42,1.,dist));
      sheen=.40;gloss=45.;
    }else if(part<5.){
      float fibre=weave*.56+groove*.44;
      color=mix(vec3(.56,.126,.12),vec3(.98,.49,.28),.2+.62*tissueBand);
      color*=.82+fibre*.40;
      float trim=min(wall,1.-wall);
      color=mix(color,vec3(1.,.71,.45),.8*(1.-smoothstep(.008,.065,trim)));
      relief=.092*speckle+.056*weave+.087*detail*fibre+.025*detail*cells;
      sheen=.14;gloss=21.;
    }else{
      color=mix(vec3(.37,.029,.088),vec3(.93,.098,.18),.37+.35*n.z+.18*pump);
      color+=.037*tissueBand;
      relief=.018*speckle;
      sheen=.7;gloss=106.;
    }
    // Differential bump mapping in view space keeps texture scale in mm.
    vec3 pu=dFdx(view),pv=dFdy(view);
    vec3 r1=cross(pv,n),r2=cross(n,pu);
    float d=dot(pu,r1);
    vec3 bump=(dFdx(relief)*r1+dFdy(relief)*r2)*sign(d)/max(.0001,abs(d));
    n=normalize(n-bump/(1.+1.15*length(bump)));
    vec3 key=normalize(vec3(-.47,.71,.63));
    vec3 fill=normalize(vec3(.84,.24,.4));
    vec3 rim=normalize(vec3(-.82,.5,-.31));
    float facing=max(n.z,0.);
    float wrap=clamp((dot(n,key)+.36)/1.36,0.,1.);
    float edge=pow(1.-facing,2.9);
    float spec=pow(max(dot(n,normalize(key+vec3(0,0,1))),0.),gloss);
    float second=pow(max(dot(n,normalize(fill+vec3(0,0,1))),0.),gloss*.43);
    vec3 diffuse=color*(vec3(.41,.31,.36)+vec3(.80,.85,.75)*wrap
                 +vec3(.17,.23,.30)*max(dot(n,fill),0.));
    diffuse+=vec3(.125,.023,.012)*(1.-wrap)*facing;
    vec3 lit=diffuse*occlusion+vec3(1.,.84,.69)*spec*sheen
             +vec3(.66,.83,1.)*second*.54*sheen;
    lit+=vec3(.46,.68,.76)*(.38*edge+.63*pow(max(dot(n,rim),0.),3.));
    float px=max(fwidth(height),.036);
    float line=1.-smoothstep(.08,.13+px,abs(height-cut));
    float glow=exp(-abs(height-cut)*1.46);
    lit=mix(lit+glow*vec3(0.,.23,.24),vec3(.59,1.,.93),line*.92);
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
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, 12 * i);
    }
    gl.enable(gl.DEPTH_TEST);
    return {
      clear() {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      },
      draw(model, mesh, cam, cut, center, x) {
        gl.viewport(x, 0, cam.width, cam.height);
        gl.uniformMatrix3fv(p.camera, false, cam.m);
        gl.uniform2f(p.scale, (2 * cam.scale) / cam.width, (2 * cam.scale) / cam.height);
        gl.uniform1f(p.center, center);
        gl.uniform1f(p.lengthY, -model.xyz[1]);
        gl.uniform1f(p.pump, model.pump);
        gl.uniform1f(p.cut, cut);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      },
      dispose() {
        gl.deleteBuffer(v);
        gl.deleteBuffer(f);
        gl.deleteProgram(p.program);
      },
    };
  }
  const colors = [
    [0, 0, 0],
    [185, 66, 45],
    [157, 53, 47],
    [230, 107, 71],
    [206, 96, 60],
    [210, 36, 60],
    [207, 47, 56],
  ];
  function software(canvas) {
    const ctx = canvas.getContext('2d');
    let image, depth, ids, projected;
    function draw(model, mesh, cam, cut, center, xOffset) {
      const { width: w, height: h, m } = cam;
      if (!image || image.width !== w || image.height !== h) {
        image = ctx.createImageData(w, h);
        depth = new Float32Array(w * h);
        ids = new Uint16Array(w * h);
      }
      image.data.fill(0);
      const v = mesh.vertices;
      if (!projected || projected.length < v.length) projected = new Float32Array(v.length);
      const p = projected;
      for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
        const [x, y, z] = cam.project(v[i], v[i + 1] - center, v[i + 2]);
        p[j] = x;
        p[j + 1] = y;
        p[j + 2] = z;
        const a = v[i + 3],
          b = v[i + 4],
          c = v[i + 5];
        const nz = m[2] * a + m[5] * b + m[8] * c;
        const sign = nz < 0 ? -1 : 1;
        const nx = (m[0] * a + m[3] * b + m[6] * c) * sign;
        const ny = (m[1] * a + m[4] * b + m[7] * c) * sign;
        const kind = v[i + 9];
        const shade = 0.46 + 0.73 * Math.max(0, 0.65 * Math.abs(nz) + 0.6 * ny - 0.46 * nx);
        const spec = Math.pow(Math.max(0, 0.89 * Math.abs(nz) + 0.38 * ny - 0.25 * nx), 26) * 90;
        for (let k = 0; k < 3; k++) p[j + 3 + k] = colors[kind][k] * shade + spec;
        p[j + 6] = 1;
        p[j + 7] = 1;
      }
      S.Body.rasterize(mesh, p, w, h, { depth, ids, rgba: image.data });
      // Recover model height at each visible pixel for the exact same slice.
      if (cut !== 999) {
        for (let k = 0; k < ids.length; k++) {
          if (!ids[k]) continue;
          const y =
            center +
            (((k % w) - w * 0.5) * m[3] + (h * 0.5 - Math.floor(k / w)) * m[4]) / cam.scale +
            depth[k] * m[5];
          if (Math.abs(y - cut) < 0.9 / cam.scale) {
            image.data[k * 4] = 150;
            image.data[k * 4 + 1] = 255;
            image.data[k * 4 + 2] = 232;
          }
        }
      }
      ctx.putImageData(image, xOffset, 0);
    }
    return {
      draw,
      clear() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      },
      dispose() {},
    };
  }
  function create(host, redraw) {
    let canvas,
      engine,
      fallback = false,
      disposed = false;
    function attach(force) {
      const node = document.createElement('canvas');
      node.setAttribute('aria-hidden', 'true');
      host.replaceChildren(node);
      const gl =
        !force && node.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: false });
      if (gl) {
        try {
          engine = graphics(gl);
        } catch (error) {
          console.warn('LV renderer', error);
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
      } else engine = software(node);
      fallback = !gl;
      canvas = node;
      host.dataset.lvRender = gl ? 'gl' : 'cpu';
    }
    attach(false);
    function draw(list, view, extent) {
      const r = host.getBoundingClientRect();
      if (!r.width || !r.height || disposed) return;
      const ratio = Math.min(
        fallback ? 1 : 2.2,
        Math.max(1, window.devicePixelRatio || 1) * (fallback ? 1 : 1.4),
        Math.sqrt((fallback ? 350000 : 1600000) / (r.width * r.height)),
      );
      const w = Math.max(1, Math.round((r.width * ratio) / list.length)),
        h = Math.max(1, Math.round(r.height * ratio));
      if (canvas.width !== w * list.length || canvas.height !== h) {
        canvas.width = w * list.length;
        canvas.height = h;
      }
      const cam = camera(view, w, h, extent);
      engine.clear();
      for (let i = 0; i < list.length; i++) {
        const { model, blood, opening, cut } = list[i];
        if (!model.mesh || model.mesh.opening !== opening || model.mesh.blood !== blood)
          model.mesh = topology(model, opening, blood);
        const mesh = update(model.mesh, model);
        const center = model.xyz[1] * 0.51;
        engine.draw(model, mesh, cam, cut ?? 999, center, i * w);
      }
      return (cam.scale * r.width) / (list.length * w);
    }
    return {
      draw,
      get software() {
        return fallback;
      },
      dispose() {
        disposed = true;
        engine.dispose();
        canvas.remove();
      },
    };
  }
  S.LVRenderer = Object.freeze({ create, topology, update, camera });
})(globalThis);
