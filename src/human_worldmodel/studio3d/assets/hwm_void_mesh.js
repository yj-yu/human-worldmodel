/* A coronal window in the registered BodyParts3D bladder. Cut the
 * undeformed mesh once. The wall and lumen share that exact ring because
 * the two affine deformations have the same centre and axial ratios.
 * Positions are metres in the renderer, local material coordinates are mm.
 * Colour, folds and optical flow illustrate the model, not histology. */
(function (S) {
  'use strict';
  const T = S.BodyTract,
    U = S.Urinary;
  const outer = 35,
    inside = 36,
    rim = 37,
    outlet = 38;
  const sat = (x) => Math.max(0, Math.min(1, x));
  const rgb = (a, b, c) =>
    (Math.round(sat(a) * 255) << 16) | (Math.round(sat(b) * 255) << 8) | Math.round(sat(c) * 255);
  // The atlas ureter ends run inside the outer sac. A transparent
  // window must not turn these overlaps into free-floating tubes.
  // The reference is star shaped at its centre (world_urinary.cjs).
  // For a ray in direction p, solve p = a*u + b*v + c*w on each face.
  // The coefficient sum u+v+w is distance as a fraction of outer radius.
  function shellRadius(src) {
    const { faces, xyz, center } = src;
    const tables = Array.from({ length: 8 }, () => []);
    for (let i = 0; i < faces.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => center.map((x, k) => xyz[faces[i + j] * 3 + k] - x));
      const cross = (p, q) => [
        p[1] * q[2] - p[2] * q[1],
        p[2] * q[0] - p[0] * q[2],
        p[0] * q[1] - p[1] * q[0],
      ];
      const normal = cross(b, c),
        volume = a.reduce((sum, x, k) => sum + x * normal[k], 0);
      const basis = [...normal, ...cross(c, a), ...cross(a, b)].map((x) => x / volume);
      for (let octant = 0; octant < 8; octant++) {
        if (
          a.some((_, j) =>
            octant & (1 << j) ? Math.max(a[j], b[j], c[j]) < 0 : Math.min(a[j], b[j], c[j]) > 0,
          )
        )
          continue;
        tables[octant].push(...basis);
      }
    }
    const planes = tables.map((tab) => Float64Array.from(tab));
    return (x, y, z) => {
      const coeffs = planes[+(x >= 0) + 2 * (y >= 0) + 4 * (z >= 0)];
      for (let j = 0; j < coeffs.length; j += 9) {
        const u = x * coeffs[j] + y * coeffs[j + 1] + z * coeffs[j + 2];
        if (u < -1e-9) continue;
        const v = x * coeffs[j + 3] + y * coeffs[j + 4] + z * coeffs[j + 5];
        if (v < -1e-9) continue;
        const w = x * coeffs[j + 6] + y * coeffs[j + 7] + z * coeffs[j + 8];
        if (w >= -1e-9) return u + v + w;
      }
      throw Error('Unclosed bladder ray');
    };
  }

  function geometry() {
    const src = U.reference(),
      { ranges, tissue } = T.build();
    const bladder = ranges.get(T.bladder),
      duct = ranges.get('FJ3148');
    const vertices = [],
      triangles = [],
      contour = [];
    const cache = new Map();
    const n = src.xyz.length / 3;
    const z = (i) => src.xyz[3 * i + 2] - src.center[2];
    function node(a, b = a) {
      const key = Math.min(a, b) * n + Math.max(a, b);
      if (cache.has(key)) return cache.get(key);
      const t = a === b ? 0 : z(a) / (z(a) - z(b));
      const p = [],
        norm = [];
      for (let axis = 0; axis < 3; axis++) {
        p.push(src.xyz[a * 3 + axis] * (1 - t) + src.xyz[b * 3 + axis] * t - src.center[axis]);
        const offset = 12 * bladder.layerVertex + 3 + axis;
        norm.push(tissue.vertices[offset + a * 12] * (1 - t) + tissue.vertices[offset + b * 12] * t);
      }
      if (a !== b) p[2] = 0;
      const id = vertices.length;
      vertices.push({ p, norm });
      cache.set(key, id);
      return id;
    }
    // Keep the posterior polygon of each triangle and its true edge
    // intersections. Cache cuts by undirected atlas edge to avoid cracks.
    for (let j = 0; j < src.faces.length; j += 3) {
      const face = [],
        hits = [];
      for (let q = 0; q < 3; q++) {
        const a = src.faces[j + q],
          b = src.faces[j + ((q + 1) % 3)];
        if (z(a) <= 0) face.push(node(a));
        if (z(a) <= 0 !== z(b) <= 0) {
          const k = node(a, b);
          face.push(k);
          hits.push(k);
        }
      }
      if (hits.length) contour.push(hits);
      for (let k = 2; k < face.length; k++) triangles.push(face[0], face[k - 1], face[k]);
    }
    // Preserve all neighbouring organs (including both ureters) with
    // their native IDs, colours and distal attachment to the moving wall.
    const prefix = [],
      picks = [];
    let d0, d1;
    for (const part of ranges.values()) {
      if (part === bladder) continue;
      const base = picks.length;
      for (let i = 0; i < part.n; i++) picks.push(part.layerVertex + i);
      for (let i = 0; i < part.m * 3; i++)
        prefix.push(tissue.indices[part.layerStart + i] - part.layerVertex + base);
      if (part === duct) {
        d0 = base;
        d1 = base + part.n;
      }
    }
    const points = vertices.length,
      base = picks.length,
      ring = base + 2 * points;
    const indices = [...prefix];
    for (let i = 0; i < triangles.length; i += 3) {
      const a = base + triangles[i],
        b = base + triangles[i + 1],
        c = base + triangles[i + 2];
      indices.push(a, b, c, a + points, c + points, b + points);
    }
    const edge = new Map();
    const add = (id) => {
      if (!edge.has(id)) edge.set(id, ring + edge.size * 2);
      return edge.get(id);
    };
    for (const [a, b] of contour) {
      // Positive projected winding on both triangles of the fresh cut.
      const p = vertices[a].p,
        q = vertices[b].p;
      let i = add(a),
        j = add(b);
      if (p[0] * q[1] - q[0] * p[1] < 0) [i, j] = [j, i];
      indices.push(i, j, i + 1, i + 1, j, j + 1);
    }
    const count = ring + 2 * edge.size;
    const v = new Float32Array(count * 12);
    const layer = { count, vertices: v, indices: Uint32Array.from(indices), triangles: indices.length / 3 };
    // For the software renderer, bake a small material field in the
    // undeformed atlas coordinates so details follow the moving wall.
    function material([x, y, z]) {
      const streak = Math.sin(0.18 * x - 0.23 * y + 0.13 * z);
      const drift = Math.sin(0.34 * y + 0.17 * z + streak);
      const u = 0.28 * x + 1.2 * drift + 0.23 * Math.sin(0.65 * z);
      const w = 0.26 * y + 1.35 * streak + 0.41 * Math.cos(0.43 * x);
      const lines = Math.cos(u) + Math.cos(w) + Math.cos(u - w + 0.41);
      const fold = Math.sin(0.83 * y + 0.51 * z + 1.9 * drift + 0.45 * x);
      const glow = Math.exp(-9 * (lines + 0.29) ** 2);
      const depth = 1 - Math.exp(0.082 * Math.min(0, z));
      const intensity = 0.25 + 0.72 * depth;
      const tissue = 0.92 + 0.07 * fold + 0.06 * streak + 0.12 * drift;
      return {
        wall: rgb(0.88 * tissue, 0.43 * tissue + 0.035 * fold, 0.318 * tissue + 0.022 * fold),
        line: glow,
        base: intensity,
        phase: u - 0.64 * w + 0.21 * x * streak,
        sheen: 0.05 * streak + 0.036 * drift + 0.02 * fold,
      };
    }
    const fields = vertices.map(({ p }) => material(p));
    const slots = [];
    function put(j, k, kind, factor) {
      const { p, norm } = vertices[k];
      const offset = 12 * j;
      slots.push({ offset, p, norm, factor, kind, field: fields[k] });
      if (kind === rim) {
        v[offset + 5] = 1;
        v.set([factor, p[0], p[1]], offset + 6);
      } else v.set(p, offset + 6);
      v[offset + 10] = bladder.id + kind * 4096;
      v[offset + 11] = 1;
    }
    for (let i = 0; i < points; i++) {
      put(base + i, i, outer, 0);
      put(base + points + i, i, inside, 1);
    }
    for (const [k, i] of edge) {
      put(i, k, rim, 0);
      put(i + 1, k, rim, 1);
    }
    const radial = shellRadius(src);
    const ends = [];
    for (let i = 0; i < picks.length; i++) {
      const j = picks[i] * 12;
      const duct = i >= d0 && i < d1;
      if (
        duct ? tissue.vertices[j + 1] < 0.865 : tissue.vertices[j + 7] !== 3 || tissue.vertices[j + 1] > 0.925
      )
        continue;
      ends.push({ i: 12 * i });
    }
    function trim(center, scale, inner) {
      for (const { i } of ends) {
        const x = 1000 * v[i] - center[0],
          y = 1000 * v[i + 1] - center[1],
          z = 1000 * v[i + 2] - center[2];
        const r = radial(x / scale[0], y / scale[1], z / scale[2]);
        // Keep the tip within the wall. Do not move the visible tube
        // outside the outer surface or alter the shared atlas vertices.
        const contact = 1 - 0.28 * (1 - inner);
        if (r >= contact) continue;
        const k = contact / r;
        v[i] = (center[0] + x * k) * 0.001;
        v[i + 1] = (center[1] + y * k) * 0.001;
        v[i + 2] = (center[2] + z * k) * 0.001;
      }
    }
    let last = null,
      revision = 0;
    function update(volume, progress, speed, tracers = true) {
      if (!Number.isFinite(progress) || progress < 0 || progress > 1 || !Number.isFinite(speed) || speed < 0)
        throw RangeError('replay');
      if (
        last &&
        last.volume === volume &&
        last.progress === progress &&
        last.speed === speed &&
        last.tracers === tracers
      )
        return last;
      const state = T.shape(volume),
        bounded = state.shown !== volume;
      const { center, scale, inner } = state;
      const moved = T.build().at(volume).layer.vertices;
      for (let i = 0; i < picks.length; i++) {
        const j = 12 * picks[i];
        for (let k = 0; k < 12; k++) v[12 * i + k] = moved[j + k];
      }
      trim(center, scale, inner);
      const pulse = tracers ? sat(speed / 16) : 0;
      for (let i = 12 * d0; i < 12 * d1; i += 12) {
        v[i + 10] = duct.id + 4096 * outlet;
        const streak = pulse * (0.5 + 0.5 * Math.cos(470 * v[i + 1] + progress * 82));
        v[i + 9] = rgb(0.94 - 0.74 * streak, 0.7 + 0.27 * streak, 0.4 + 0.51 * streak);
      }
      for (const { offset: i, p, norm, factor, kind, field } of slots) {
        const ratio = factor ? inner : 1;
        let length = 0;
        for (let axis = 0; axis < 3; axis++) {
          v[i + axis] = (center[axis] + p[axis] * scale[axis] * ratio) * 0.001;
          if (kind !== rim) {
            const a = norm[axis] / scale[axis];
            v[i + axis + 3] = a;
            length += a * a;
          }
        }
        if (kind === rim) v[i + 9] = factor ? 0xffdeb0 : 0xd56149;
        else {
          const mult = (kind === outer ? 1 : -1) / (Math.sqrt(length) || 1);
          for (let k = i + 3; k < i + 6; k++) v[k] *= mult;
          if (kind === inside) {
            const { line, base, phase, sheen } = field;
            const glint = tracers
              ? sat((Math.cos(phase + progress * 12) - 0.94) * 16) * (1 - base * 0.61)
              : 0;
            const light = 0.117 * line + sheen + 0.28 * glint;
            v[i + 9] = bounded
              ? rgb(0.7 + sheen, 0.434 + sheen, 0.36 + 0.66 * sheen)
              : rgb(
                  0.365 - 0.344 * base + 0.65 * light,
                  0.857 - 0.5 * base + light,
                  0.787 - 0.42 * base + 0.93 * light,
                );
          } else v[i + 9] = field.wall;
        }
      }
      return (last = {
        volume,
        progress,
        speed,
        tracers,
        bounded,
        revision: ++revision,
        layer,
        state,
        motion: [progress, pulse, bounded ? 0 : 1, tracers ? 1 : 0],
        lens: [center[2] * 0.001, scale[0] * inner, scale[1] * inner, scale[2] * inner],
      });
    }
    return { update, layer, edgeCount: edge.size, points, base, ring };
  }
  let mesh;
  const frame = (...args) => (mesh ??= geometry()).update(...args);

  // Compile this material lazily in the cutaway only. The interior surface
  // is the *back* wall. Its real view-space distance to the section drives
  // absorption. No horizontal waterline in a closed, contracting organ.
  const declarations = `
    uniform vec4 uOutlet;
    uniform vec4 uLumen;
  `;
  const finish = `
    if(kind==35.||kind==36.){
      vec3 p=fibre;
      float t=uOutlet.x;
      float velocity=uOutlet.y;
      float ar=rough(p*.073);
      float ridges=rough(p*vec3(.123,.22,.087)+ar*1.5);
      float fibres=rough(p*vec3(.25,1.64,.41)+4.*ridges);
      float pores=rough(2.6*p+ar);
      float fold=sin(.56*p.y+4.3*ridges+1.1*sin(.29*p.x)+ar);
      vec3 walls=mix(vec3(.43,.085,.092),vec3(1.08,.54,.36),
         clamp(.35*ar+.27*fibres+.30*ridges+.1*pores+.11*fold,.0,1.));
      float twine=abs(sin(.22*p.y+.7*sin(p.x*.22+ar*2.)+3.*ar+.15*p.z));
      float fineVessel=(1.-smoothstep(.025,.106,twine))*smoothstep(.34,.71,ridges);
      walls*=1.-vec3(.19,.62,.59)*fineVessel*closeUp;
      walls=walls*(.51+.64*diffuse+.14*max(0.,N.x)+.06*pores)+
            vec3(.96,.47,.34)*(.12*pow(shine,13.)+.33*pow(shine,50.))+
            edge*vec3(.19,.22,.23)+vec3(.30,.11,.075)*flank;
      lit=walls;
      if(kind==36.){
        // Thickness along the actual orthographic ray to the cut plane.
        vec3 ray=transpose(uRot)*V;
        float path=min(140.,max(0.,(uLumen.x-local.z)*1000.)/max(.08,ray.z));
        float line=smoothstep(0.,.004,abs(uLumen.x-local.z));
        float focus=1.-smoothstep(.00016,.00096,footprint);
        float furrow=sin(.8*p.x+1.7*ar+1.7*sin(.24*p.y+.41*p.z)+ridges);
        vec3 inner=mix(vec3(.50,.15,.13),vec3(.99,.66,.43),clamp(.19+.59*ridges+.17*furrow+.13*fibres,.0,1.));
        inner*=.5+.31*N.z+.25*diffuse+.16*fold;
        inner+=vec3(1.,.92,.78)*(.4*pow(shine,43.)+.08*pow(shine,12.))+.07*pores;
        if(uOutlet.z>.5){
          vec3 facing=normalize(vec3(.05,.1,.95));
          vec3 water=vec3(.009,.225,.244)*(.44+.58*dot(N,facing)+.22*ar);
          vec3 transmission=exp(-path*vec3(.085,.043,.045));
          lit=inner*transmission+water*(1.-transmission);
          float lightfield=rough(p*.099+vec3(.75,t*2.6,.1));
          float stripe=sin(.27*p.x+.17*p.z+lightfield*6.4+t*2.)+
                      sin(.22*p.y-.08*p.x+lightfield*4.7+t*4.2);
          float caustic=pow(1.-smoothstep(.015,.62,abs(stripe)),2.);
          lit+=vec3(.097,.29,.262)*(.17*caustic+.39*lightfield+.17*pow(shine,29.))*line;
          // Sample exactly between the posterior surface and the viewing
          // window. Highlights mark motion, never a local glucose assay.
          vec3 stepMm=ray/uLumen.yzw;
          float scatter=0.;
          if(uOutlet.w>.5){
            for(int k=0;k<12;k++){
              float u=(float(k)+.5)/12.;
              vec3 loc=p+u*path*stepMm;
              float neck=1.-smoothstep(-17.,13.,loc.y);
              vec3 drift=vec3(-.5*loc.x*neck, -28.-18.*neck,-.16*loc.z*neck);
              vec3 cloud=(loc-t*drift)*vec3(.144,.111,.144);
              vec3 cell=floor(cloud);
              vec3 off=fract(cloud)-.23-.54*vec3(hash(cell),hash(cell+17.),hash(cell+31.));
              off.y*=1.-.45*velocity;
              float r2=dot(off,off);
              scatter+=max(0.,1.-r2*78.)*smoothstep(.49,.92,hash(cell+63.))*(.17+.83*u);
            }
          }
          lit+=vec3(.66,1.,.89)*scatter*line*(.19+.54*focus)*(.55+.6*velocity);
          // A thin wet highlight at the window edge, with a broad, soft
          // key and reflected light rather than an opaque flat cap.
          float glancing=pow(1.-max(0.,ray.z),3.);
          lit+=vec3(.17,.56,.58)*(.42*glancing+.36*edge+.022);
          lit=mix(lit,vec3(.46,.96,.83),.83*exp(-.72*path));
        }else{
          // Outside the supported size range do not suggest a measurable pool.
          lit=inner*.67+vec3(.065,.012,.015);
        }
      }
    }else if(kind==37.){
      float u=fibre.x;
      float grit=rough(vec3(fibre.yz*.43,u*6.));
      float wave=rough(vec3(fibre.yz*.22,u*3.));
      float fibres=.5+.5*cos(31.*u+2.6*wave+1.3*grit);
      float rim0=1.-smoothstep(.01,.16,u);
      float rim1=smoothstep(.63,.865,u);
      vec3 pink=mix(vec3(.49,.08,.075),vec3(1.,.53,.351),.32*grit+.21*fibres+.47*wave);
      vec3 gold=mix(vec3(.95,.58,.39),vec3(1.,.89,.7),.35+.6*grit);
      lit=mix(pink,gold,rim1+.5*rim0);
      lit*=.97+.08*diffuse+.12*pow(shine,15.);
      lit+=vec3(.31,.31,.21)*exp(-abs(u-.94)*26.);
      if(uOutlet.z>.5)lit=mix(lit,vec3(.56,1.,.86),smoothstep(.93,1.,u));
    }else if(kind==38.){
      float flow=uOutlet.y*(.5+.5*cos(local.y*464.+uOutlet.x*82.));
      lit=mix(lit,vec3(.2,1.,.91),flow);
    }
  `;
  S.VoidMesh = Object.freeze({ frame, geometry, shellRadius, declarations, finish });
})(globalThis.HWMStudio);
