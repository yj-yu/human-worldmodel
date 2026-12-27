/* In-place digestion and splanchnic anatomy. BodyParts3D 4.0, DBCLS.
 * Atlas IDs survive every material, section and movement. Grams in the
 * simulation never set stomach volume or distension. The wave is a
 * separately labelled fixed-volume MRI reference (see docs/75-digestion.md). */
(function (S) {
  'use strict';
  const B = S.Body;
  const stomach = 'FJ2564',
    duct = 'FJ2630',
    pancreas = 'FJ2629';
  const upper = new Set([stomach, 'FJ2563', 'FJ2573']);
  const small = (p) => p.group === 'digestive' && /ileum|jejunum/i.test(p.name);
  const incoming = new Set(['FJ3443', 'FJ3545', 'FJ3641', 'FJ3646', 'FJ3647', 'FJ3655']);
  const gastrics = new Set(['FJ3499', 'FJ3594']);
  const portal = (p) => (p.group === 'portal' && p.key !== 'FJ3082') || incoming.has(p.key);
  function bin(p) {
    if (p.layer === 7) return portal(p) ? 0 : gastrics.has(p.key) ? 1 : 2;
    if (upper.has(p.key)) return 0;
    if (small(p)) return 1;
    if (p.key === pancreas) return 2;
    if (p.key === duct) return 3;
    if (p.group === 'liver') return 4;
    return 5;
  }
  // Half-open windows of sorted triangles, not ranges of part IDs.
  const gates = {
    route: [
      [0, 4],
      [0, 2],
    ],
    wall: [
      [0, 1],
      [1, 2],
    ],
    portal: [
      [2, 5],
      [0, 1],
    ],
    pancreas: [
      [2, 4],
      [0, 1],
    ],
    duct: [
      [3, 4],
      [0, 1],
    ],
    shell: [
      [2, 3],
      [0, 1],
    ],
  };
  const visible = (p, mode) => {
    if (mode === 'duct' && p.layer === 3) return false;
    if (mode === 'duct' && p.key === pancreas) return true;
    if (!mode || !(p.layer === 4 || p.layer === 7)) return true;
    const [a, b] = gates[mode][+(p.layer === 7)],
      k = bin(p);
    return k >= a && k < b;
  };
  function unroll(v, xyz) {
    for (let i = 0; i < v.length; i += 3) {
      xyz[i] = v[i];
      xyz[i + 1] = 1175 + (v[i + 1] + v[i + 2]) * Math.SQRT1_2;
      xyz[i + 2] = 50 + (v[i + 2] - v[i + 1]) * Math.SQRT1_2;
    }
    return xyz;
  }
  // Build the cut only on demand. The counter-facing inner wall and the
  // bevel share the same interpolation at every clipped edge. 2.2 mm is
  // a display offset outside the measured lumen (GastricRenderer), so
  // closing the window restores the exact reference surface.
  function lining(state, parts) {
    const mesh = S.GastricRenderer.topology(state, 'wall', 0, false, Infinity);
    const { vertices: src, indices } = mesh;
    const vertices = new Float32Array(src.length),
      count = src.length / 12;
    const rgb = [0, 0xee8573, 0xea7958, 0xffbc89, 0xe58b72, 0xe78d69];
    // Store a reference position for the breathing field. Both ends of
    // the lip move with the same point on the unsplit lumen at rest.
    const scale = Math.SQRT1_2;
    function write(v, i, x, y, z) {
      v[i] = x * 0.001;
      v[i + 1] = (1175 + (y + z) * scale) * 0.001;
      v[i + 2] = (50 + (z - y) * scale) * 0.001;
    }
    for (let j = 0; j < src.length; j += 12) {
      const a = src[j + 6],
        b = src[j + 7],
        c = src[j + 8];
      const type = src[j + 9];
      const key = state.meshes[src[j + 10] - 1].key;
      const kind = type === 2 ? 18 : type === 3 ? 19 : type === 1 ? 20 : 5;
      write(vertices, j, a, b, c);
      if (type <= 3) {
        vertices[j + 6] = a;
        vertices[j + 7] = b;
        vertices[j + 8] = type === 3 ? src[j + 11] : c;
      } else if (type === 5) vertices[j + 8] = 2;
      vertices[j + 9] = rgb[type];
      vertices[j + 10] = kind * 4096 + parts.get(key).id;
      vertices[j + 11] = type === 2 ? 0.93 : 1;
    }
    const layer = S.Thorax.softTissue({ vertices, indices, count, triangles: indices.length / 3 });
    let index, angle;
    layer.revision = 0;
    return function update(signal) {
      if (index === signal.index && angle === signal.angle) return layer;
      index = signal.index;
      angle = signal.angle;
      S.GastricRenderer.update(state, mesh);
      for (let j = 0; j < src.length; j += 12) {
        write(vertices, j, src[j], src[j + 1], src[j + 2]);
        vertices[j + 3] = src[j + 3];
        vertices[j + 4] = (src[j + 4] + src[j + 5]) * scale;
        vertices[j + 5] = (src[j + 5] - src[j + 4]) * scale;
      }
      layer.revision++;
      return layer;
    };
  }
  let records;
  function build() {
    if (records) return records;
    const parts = B.anatomy().ranges;
    const state = S.Gastric.create(2);
    const rows = new Map();
    function register(key, xyz, faces, light) {
      const part = parts.get(key);
      const layer = S.PathwayMesh.surface([part], new Map([[key, { xyz, faces, light }]]));
      // The all-organ views retain their natural organ palette. Only
      // the dedicated portal windows reveal vessels hidden behind liver.
      if (key === duct || key === pancreas || portal(part)) {
        const rgb = key === duct ? 0xffecaa : key === pancreas ? 0xebaa66 : 0x31acac;
        for (let j = 9; j < layer.vertices.length; j += 12) {
          layer.vertices[j] = rgb;
          if (key === duct) layer.vertices[j + 2] = 0.94 + 0.06 * layer.vertices[j + 2];
        }
      }
      const n = layer.count,
        m = layer.triangles;
      rows.set(key, { layer, part: { ...part, n, m, layerStart: 0, layerVertex: 0 } });
    }
    for (const { key, geometry: g, n, id } of S.DigestiveData.parts()) {
      if (parts.get(key)?.id !== id) throw Error('Digestive atlas mismatch');
      register(
        key,
        Float64Array.from(g.positions, (x) => 1000 * x),
        g.indices,
        Float32Array.from({ length: n }, (_, i) => g.uvs[2 * i + 1]),
      );
    }
    for (const { key, rest, faces } of state.meshes.slice(0, 3)) {
      register(key, unroll(rest, new Float64Array(rest.length)), faces);
    }
    const original = rows.get(stomach).layer,
      rest = original.vertices;
    for (let j = 8; j < rest.length; j += 12) rest[j] = 1;
    const wall = { ...original, vertices: rest.slice() };
    const xyz = new Float64Array(3 * wall.count);
    let frameIndex, frameAngle, open;
    function frame(signal) {
      if (frameIndex === signal.index && frameAngle === signal.angle) return;
      frameIndex = signal.index;
      frameAngle = signal.angle;
      S.Gastric.update(state, state.geo.base, frameAngle, signal.motion);
    }
    function cutaway(signal) {
      frame(signal);
      open ??= lining(state, parts);
      return open(signal);
    }
    let index, angle;
    function surface(signal) {
      if (!signal) return original;
      if (index === signal.index && angle === signal.angle) return wall;
      index = signal.index;
      angle = signal.angle;
      frame(signal);
      unroll(state.meshes[0].positions, xyz);
      const normals = S.Math.computeSmoothNormals(xyz, wall.indices);
      const v = wall.vertices;
      for (let i = 0, j = 0; i < xyz.length; i += 3, j += 12) {
        for (let a = 0; a < 3; a++) {
          v[j + a] = xyz[i + a] * 0.001;
          v[j + a + 3] = normals[i + a];
        }
      }
      return wall;
    }
    return (records = { rows, surface, cutaway, volume: state.geo.base });
  }

  const cache = new WeakMap();
  function attach(layer, id) {
    if (cache.has(layer)) return cache.get(layer);
    const { byId } = B.anatomy();
    const { rows, surface } = build();
    const { vertices: v, indices: f } = layer;
    const lists = Array.from({ length: id === 4 ? 6 : 3 }, () => []);
    const parts = Array.from(rows.values()).filter((r) => r.part.layer === id);
    const count = parts.reduce((s, r) => s + r.part.n, layer.count);
    const vertices = new Float32Array(12 * count);
    vertices.set(v);
    // Keep stable base vertex ranges, also on the reduced pose renderer.
    // The discarded faces of a replaced part are never referenced.
    for (let i = 0; i < f.length; i += 3) {
      const p = byId[v[12 * f[i] + 10] & 4095];
      if (rows.has(p.key)) continue;
      lists[bin(p)].push(f[i], f[i + 1], f[i + 2]);
    }
    let off = layer.count,
      wallStart;
    for (const r of parts) {
      if (r.part.key === stomach) wallStart = 12 * off;
      vertices.set(r.layer.vertices, 12 * off);
      const list = lists[bin(r.part)];
      for (const i of r.layer.indices) list.push(off + i);
      off += r.part.n;
    }
    // Material codes are kept separate from atlas IDs and the oxygen
    // flags on the vascular layer. They also drive per-organ change maps.
    if (id === 4)
      for (let j = 0; j < vertices.length; j += 12) {
        const part = byId[vertices[j + 10] & 4095];
        if (!part) continue;
        vertices[j + 8] =
          part.key === stomach
            ? 1
            : part.key === 'FJ2573' || small(part)
              ? 2
              : part.key === pancreas
                ? 3
                : part.key === duct
                  ? 4
                  : 0;
      }
    const limits = [0];
    for (const list of lists) limits.push(limits.at(-1) + list.length);
    const indices = new Uint32Array(limits.at(-1));
    lists.forEach((v, i) => indices.set(v, limits[i]));
    function range(mode, prefix) {
      const [a, b] = gates[mode][+(id === 7)];
      return [prefix + limits[a], limits[b] - limits[a]];
    }
    // Draw each subrange with the same fixed index & binding buffers.
    // Only the stomach vertices need to change as the wave travels.
    const variants = new WeakMap();
    function project(source, mode, signal, prefix) {
      if (!mode) return source;
      let modes = variants.get(source);
      if (!modes) {
        modes = new Map();
        variants.set(source, modes);
      }
      let row = modes.get(mode);
      if (!row) {
        const [a, n] = range(mode, prefix);
        const animated = id === 4 && mode === 'wall';
        row = {
          ...source,
          indices: source.indices.subarray(a, a + n),
          triangles: n / 3,
          bindSource: source.bindSource || source,
          vertices: animated ? source.vertices.slice() : source.vertices,
        };
        modes.set(mode, row);
      }
      if (id === 4 && mode === 'wall') row.vertices.set(surface(signal).vertices, wallStart);
      return row;
    }
    const gut = { range, project, wallStart, surface };
    const added = { vertices, indices, count, triangles: indices.length / 3, gut };
    cache.set(layer, added);
    return added;
  }
  function layers(original) {
    const rows = original.slice();
    for (const i of [4, 7]) rows[i] = attach(rows[i], i);
    return rows;
  }
  function cross(contours, p, axis, d, signal, c) {
    const data = build(),
      record = data.rows.get(p.key);
    if (!record) return;
    const { part, layer } = record;
    const src = p.key === stomach ? data.surface(signal) : layer;
    const points = new Float32Array(3 * src.count),
      shift = new Float32Array(6);
    if (c) {
      const v = layer.vertices;
      for (let j = 0, i = 0; j < v.length; j += 12, i += 3) {
        S.Thorax.field(p, v[j], v[j + 1], v[j + 2], shift);
        for (let k = 0; k < 3; k++) points[i + k] = src.vertices[j + k] + shift[k] + c.t * shift[k + 3];
      }
    }
    const shape = contours(src, part, axis, d, c ? points : null);
    return shape ? { ...shape, part: p } : null;
  }
  // Material coordinates in mm stay attached to the wall as it shortens.
  // These rugae and tiny vessels perturb the lighting only. Raising the
  // measured lumen itself would invalidate its section and volume readouts.
  const wallMaterial = String.raw`
    if(kind==18.||kind==19.||kind==20.){
      vec3 p=fibre;
      float field=rough(.079*p), ridge=rough(.20*p+2.45*field);
      float mm=max(length(dFdx(p)),length(dFdy(p)));
      float grooves=1.-smoothstep(.82,3.1,mm);
      float detail=1.-smoothstep(.2,1.3,mm);
      float pores=(rough(p*1.24)-.5)*detail;
      float tissue=rough(p*.36+.9*ridge);
      float blood=rough(p*vec3(.058,.039,.083)+.21*field+.12*ridge+.06*tissue);
      float width=max(.003,.84*fwidth(blood));
      float veins=(1.-smoothstep(.005,.012+width,abs(blood-.53)))*smoothstep(.12,.75,field);
      if(kind==18.){
        // Broad oblique folds turn into shorter waves near the pylorus.
        float radius=length(vec2(.86*(p.x-14.),p.y-3.));
        float bend=radius-.23*p.z+1.65*sin(p.z*.28+field*3.1)+4.4*field+2.3*ridge;
        float branch=rough(.032*p+.36*field+.11*ridge);
        float ripple=sin(.16*p.x+.21*p.y+.10*p.z+3.9*ridge);
        // Vary spacing and break the parallel ridges toward the fundus.
        float skew=smoothstep(-7.,49.,p.x);
        bend+=(branch-.47)*(3.1+7.2*skew)+.85*ripple;
        float fold=.5-.5*cos(.91*bend);
        float peak=smoothstep(.025+.11*tissue,.78+.14*ridge,fold);
        float muscle=.5+.5*sin(2.*bend+7.*ridge+3.*field);
        float bevel=mix(.5,peak,grooves);
        float strength=(.32+.68*smoothstep(-17.,18.,p.x))*(.70+.55*branch);
        relief=.001*(strength*(1.46*bevel+.32*muscle*grooves)+.24*ridge+.12*tissue+.05*pores);
        color=mix(vec3(.50,.109,.080),vec3(1.,.51,.358),
                  .76*bevel+.14*muscle*grooves+.18*field);
        color+=vec3(.06,.086,.088)*(tissue-.5)+vec3(.032,.13,.105)*(branch-.42);
        color=mix(color,vec3(.45,.064,.059),.21*veins*detail);
        grain=.042*pores;
        spec=.22+.28*fold*grooves;power=56.;scatter=.20;
        // Indirect warm light at the back of the opened stomach.
        ao=.71+.22*smoothstep(-40.,6.,p.z)+.07*field;
        glint=(.035+.06*bevel)*pow(shine,16.);
      }else if(kind==19.){
        // The lip carries depth (mm) in the third coordinate.
        float seam=smoothstep(.55,.78,p.z)-smoothstep(.90,1.21,p.z);
        color=mix(vec3(1.,.87,.63),vec3(.95,.41,.28),.16+.61*seam+.43*smoothstep(.83,2.2,p.z));
        relief=.000075*(ridge+pores);
        spec=.14;power=24.;grain=.08*pores;scatter=.21;
      }else{
        color=vec3(.93,.5,.45)+vec3(.12,.23,.18)*(field-.56)+.11*(ridge-.45)+.06*(tissue-.5);
        color=mix(color,vec3(.57,.05,.096),.58*veins*grooves);
        relief=.00020*(tissue-.5)+.00006*pores;
        spec=.44;power=83.;scatter=.20;grain=.049*pores;
      }
    }
  `;
  const wallMark = String.raw`
    if(kind==18.||kind==19.||kind==20.){
      float dx=abs(fibre.x-uAntrum);
      float aa=clamp(fwidth(fibre.x),.08,2.);
      float band=1.-smoothstep(.24,.30+.95*aa,dx);
      float glow=1.-smoothstep(.42,1.45+aa,dx);
      float mark=1.-smoothstep(-.7,0.,fibre.y);
      lit+=vec3(.065,.019,.01)*smoothstep(.3,1.,light);
      lit=mix(lit,vec3(.09,.72,.71),.28*glow*mark);
      lit=mix(lit,vec3(.64,1.,.93),.95*band*mark);
    }
  `;
  S.BodyDigestive = Object.freeze({
    wallMaterial,
    wallMark,
    stomach,
    pancreas,
    duct,
    small,
    portal,
    build,
    layers,
    visible,
    cross,
  });
})(globalThis.HWMStudio);
