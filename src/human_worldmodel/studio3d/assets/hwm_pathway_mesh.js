/* Register the digestive and urinary study surfaces with the body atlas.
 * Picking always returns the original atlas ID. Distances are in metres
 * except for the urinary model and its pivot, which use millimetres.
 * BodyParts3D v4.0, DBCLS. See the atlas credits in the viewer. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    U = S.Urinary,
    B = S.Body;
  const vesselGroups = [
    'renal arteries',
    'renal veins',
    'hepatic veins',
    'hepatic arteries',
    'aortic',
    'heart',
    'coronary',
    'cardiac vein',
    'caval',
  ];
  const upper = ['FJ2563', 'FJ2564'];
  function bucket(p) {
    const { group, key, name } = p;
    if (['thorax', 'pelvis', 'spine'].includes(group)) return 0;
    if (upper.includes(key)) return 1;
    if (group === 'digestive' && /ileum|jejunum|duodenum/i.test(name)) return 2;
    if (group === 'liver') return 3;
    if (key === 'FJ2629') return 4;
    if (group === 'kidney') return 5;
    if (group === 'urinary') return key === 'FJ3148' ? -1 : 6;
    if (key === 'FJ3082') return -1; // duplicate portal trunk
    if (
      group === 'portal' ||
      [
        'FJ3647',
        'FJ3443',
        'FJ3659',
        'FJ3421',
        'FJ3427',
        'FJ3644',
        'FJ3464',
        'FJ3565',
        'FJ3465',
        'FJ3566',
      ].includes(key) ||
      vesselGroups.includes(group)
    )
      return 7;
    return -1;
  }
  function signal(p) {
    const layer = bucket(p);
    if (layer === 6) return p.key === 'FJ3149' ? 'bladder' : 'transit';
    if (layer === 7) {
      if (p.group === 'portal' || ['FJ3647', 'FJ3443'].includes(p.key)) return 'systemic';
      if (p.group.startsWith('renal')) return 'kidney';
      return 'glucose';
    }
    return [null, 'stomach', 'intestine', 'systemic', 'insulin', 'kidney'][layer];
  }
  function palette(p) {
    if (p.group === 'kidney') return 0xd34544;
    if (p.group === 'liver') return 0x8e3542;
    if (['FJ3647', 'FJ3443'].includes(p.key) || p.group === 'portal') return 0x52d2c2;
    if (p.key === 'FJ2629') return 0xf4b45d;
    if (p.key === 'FJ3149') return 0xf8aa70;
    if (p.group === 'urinary') return 0xffd282;
    if (p.key === 'FJ2564') return 0xf08e81;
    if (bucket(p) === 2) return p.name.includes('ileum') ? 0xcc795d : 0xde9471;
    if (bucket(p) === 0) return 0x5f8296;
    return null;
  }
  // Recover world coordinates from the longitudinal frame of the existing
  // gastric study. Only the resting shape is used. Tract grams cannot tell
  // us the volume of a meal, secretions or fractional gastric distension.
  function stomachRows() {
    return S.Gastric.create(2)
      .geo.meshes.slice(0, 3)
      .map(({ key, rest, faces }) => {
        const xyz = rest.slice();
        for (let i = 0; i < xyz.length; i += 3) {
          xyz[i + 1] = 1175 + (rest[i + 1] + rest[i + 2]) * Math.SQRT1_2;
          xyz[i + 2] = 50 + (rest[i + 2] - rest[i + 1]) * Math.SQRT1_2;
        }
        return { part: { key }, xyz, faces };
      });
  }
  function assemble(data, items, detail) {
    const count = items.reduce((v, p) => v + (detail.get(p.key)?.xyz.length / 3 || p.n), 0);
    const triangles = items.reduce((v, p) => v + (detail.get(p.key)?.faces.length / 3 || p.m), 0);
    const vertices = new Float32Array(12 * count),
      indices = new Uint32Array(3 * triangles);
    const spans = [];
    let head = 0,
      face = 0;
    for (const p of items) {
      const original = data.layers[p.layer],
        offset = 12 * p.layerVertex;
      const row = detail.get(p.key);
      const n = row ? row.xyz.length / 3 : p.n;
      const normals = row ? (row.normals ?? S.Math.computeSmoothNormals(row.xyz, row.faces)) : null;
      const tint = palette(p);
      const branch =
        bucket(p) === 7 &&
        (p.group.startsWith('hepatic') ||
          p.group === 'portal' ||
          ['FJ3644', 'FJ3647', 'FJ3443', 'FJ3421'].includes(p.key));
      const code = branch ? 4 : p.key === 'FJ3149' ? 2 : p.group === 'urinary' && p.key !== 'FJ3148' ? 3 : 1;
      if (code !== 1) spans.push({ code, start: head, end: head + n });
      for (let i = 0; i < n; i++) {
        const j = 12 * (i + head);
        if (row) {
          for (let a = 0; a < 3; a++) {
            vertices[j + a] = row.xyz[3 * i + a] * 0.001;
            vertices[j + a + 3] = normals[3 * i + a];
          }
          vertices[j + 6] = original.vertices[offset + 6];
          vertices[j + 9] = original.vertices[offset + 9];
          vertices[j + 10] = original.vertices[offset + 10];
          vertices[j + 11] = row.light?.[i] ?? 0.92;
        } else {
          const start = offset + i * 12;
          vertices.set(original.vertices.subarray(start, start + 12), j);
        }
        vertices[j + 7] = code;
        if (p.key === 'FJ2629') vertices[j + 11] = 0.52 + 0.48 * vertices[j + 11];
        if (tint !== null) vertices[j + 9] = tint;
      }
      if (row) for (let j = 0; j < row.faces.length; j++) indices[face++] = head + row.faces[j];
      else
        for (let j = p.layerStart; j < p.layerStart + 3 * p.m; j++)
          indices[face++] = head + original.indices[j] - p.layerVertex;
      head += n;
    }
    return { vertices, indices, count, triangles, spans };
  }
  // Centroids of transverse shell intersections locate a thin flow cue.
  // Include cut segments in proportion to length, independent of local
  // triangle density. The cue encodes direction, never actual tracer paths.
  function sections(data, p, axis, a, b, count) {
    const { vertices: v, indices: f } = data.layers[p.layer];
    const out = [];
    for (let s = 0; s < count; s++) {
      const target = (a + ((b - a) * s) / (count - 1)) * 0.001;
      const centroid = [0, 0, 0];
      let total = 0;
      for (let j = p.layerStart; j < p.layerStart + 3 * p.m; j += 3) {
        const pairs = [];
        for (let i = 0; i < 3; i++) {
          const x = f[j + i] * 12,
            y = f[j + ((i + 1) % 3)] * 12;
          if (v[x + axis] < target === v[y + axis] < target) continue;
          const t = (target - v[x + axis]) / (v[y + axis] - v[x + axis]);
          pairs.push([0, 1, 2].map((k) => v[x + k] * (1 - t) + t * v[y + k]));
        }
        if (pairs.length !== 2) continue;
        const [u, w] = pairs;
        const d = Math.hypot(u[0] - w[0], u[1] - w[1], u[2] - w[2]);
        for (let k = 0; k < 3; k++) centroid[k] += 0.5 * d * (u[k] + w[k]);
        total += d;
      }
      if (total > 0) out.push(centroid.map((x) => x / total));
    }
    return out;
  }
  function routes(data) {
    const line = (id, start, end, n = 18, axis = 1) =>
      sections(data, data.ranges.get('FJ' + id), axis, start, end, n);
    return {
      aorta: line(3427, 1353, 1125, 45),
      right: line(3576, 10, -39, 12, 0),
      left: line(3476, 13, 30, 8, 0),
      portal: line(3647, 1001, 1142, 28).concat(line(1853, 1144, 1182, 10)),
      downLeft: line(3144, 1073, 912, 45),
      downRight: line(3146, 1055, 906, 45),
      intake: line(2563, 1360, 1219, 24),
    };
  }
  // The paired section uses a complete lumen and an annulus between the
  // two actual triangle cuts. Keep rest coordinates on the outer surface
  // and store the contraction weight in aFiber.z. The two cameras then
  // share one vertex buffer across all volumes (including empty states).
  let paired;
  function comparisonLayers() {
    if (paired) return paired;
    const { studyLayers, bladder } = build();
    const source = studyLayers[6];
    const { start, end } = source.spans.find((s) => s.code === 2);
    const inner = source.count,
      rim = inner + end - start;
    const edges = U.contour(bladder, 2);
    const count = rim + 4 * edges.length;
    const triangles = source.triangles + bladder.faces.length / 3 + 2 * edges.length;
    const vertices = new Float32Array(12 * count);
    const indices = new Uint32Array(3 * triangles);
    vertices.set(source.vertices);
    indices.set(source.indices);
    vertices.set(source.vertices.subarray(start * 12, end * 12), inner * 12);
    // The inner normals point into the cavity. The CPU and GPU paths
    // both use the atlas bladder ID for picking through the open face.
    for (let j = inner * 12; j < rim * 12; j += 12) {
      for (let k = 3; k < 6; k++) vertices[j + k] *= -1;
      vertices[j + 7] = 5;
      vertices[j + 8] = 1;
      vertices[j + 9] = 0xb84e4c;
      vertices[j + 11] *= 0.9;
    }
    let face = source.indices.length;
    for (let i = 0; i < bladder.faces.length; i += 3) {
      indices[face++] = inner + bladder.faces[i];
      indices[face++] = inner + bladder.faces[i + 2];
      indices[face++] = inner + bladder.faces[i + 1];
    }
    for (const [i, edge] of edges.entries()) {
      const v = rim + i * 4;
      for (let k = 0; k < 4; k++) {
        const offset = (v + k) * 12;
        for (let a = 0; a < 3; a++) vertices[offset + a] = (bladder.center[a] + edge[k % 2][a]) / 1000;
        vertices[offset + 5] = 1;
        vertices[offset + 7] = 6;
        vertices[offset + 8] = +(k >= 2);
        vertices[offset + 9] = k >= 2 ? 0xf49c76 : 0xffdc9f;
        vertices[offset + 10] = source.vertices[start * 12 + 10];
        vertices[offset + 11] = 1;
      }
      indices.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], face);
      face += 6;
    }
    const spans = [...source.spans, { start: inner, end: rim, code: 5 }, { start: rim, end: count, code: 6 }];
    paired = studyLayers.slice();
    paired[6] = { count, triangles, vertices, indices, spans };
    return paired;
  }
  // No invented lumen at the size limits of the template. A negative
  // value keeps only a bounded shell. Zero restores the full tract.
  const hollow = (s) => (s.section ? (s.volume === s.shown ? s.inner : -1) : 0);
  let cache;
  function build() {
    if (cache) return cache;
    const data = B.anatomy(),
      bladder = U.reference();
    const detail = new Map([...U.anatomy(), bladder, ...stomachRows()].map((r) => [r.part.key, r]));
    const bins = Array.from({ length: 8 }, () => []);
    for (const p of data.parts) bins[bucket(p)]?.push(p);
    const studyLayers = bins.map((items) => assemble(data, items, detail));
    cache = { studyLayers, bladder, routes: routes(data), bins };
    return cache;
  }

  // Use the same transition and range as the detailed urinary lab. Normal
  // vectors on the shell follow the inverse transpose of its affine map.
  const pivot = U.pivot.map((v) => v * 0.001);
  const coordinates = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0]);
  function pose(volume, renalOnly = false) {
    return { ...U.shape(build().bladder, volume), coordinates, renalOnly };
  }
  const rig = {
    nativeHeart: true,
    attributes() {},
    vertex: `
    uniform vec3 uBladder,uPivot;
    uniform bool uIsolate;
    uniform vec4 uCavity;
    void articulate(inout vec3 p,inout vec3 n,inout vec3 rgb,float k) {
      if((aFiber.y==4.&&uIsolate)||(aFiber.y==3.&&uCavity.w!=0.)||(aFiber.y>=5.&&uCavity.w<=0.)){
        p=vec3(10.);
      }else if(aFiber.y==2.||aFiber.y>=5.){
        p=(p-uPivot)*uBladder+uPivot;
        if(aFiber.y>=5.)p=mix(p,uCavity.xyz,aFiber.z*(1.-uCavity.w));
        n=normalize(n/uBladder);
      }else if(aFiber.y==3.){
        float f=1.-smoothstep(.902,1.027,p.y);
        p+=(vec3(p.x,min(p.y,.902),p.z)-uPivot)*(uBladder-1.)*f;
      }
    }
  `,
    uniforms(gl, program, state) {
      gl.uniform3fv(program.uBladder, state.scale);
      gl.uniform3fv(program.uPivot, pivot);
      gl.uniform1i(program.uIsolate, +state.renalOnly);
      gl.uniform4f(
        program.uCavity,
        state.center[0] / 1000,
        state.center[1] / 1000,
        state.center[2] / 1000,
        hollow(state),
      );
    },
    deform(layer, state) {
      if (!layer.spans.length) return layer;
      const vertices = layer.vertices.slice(),
        out = [0, 0, 0];
      const inner = hollow(state);
      for (const { start, end, code } of layer.spans) {
        if ((code === 3 && inner !== 0) || (code >= 5 && inner <= 0)) {
          for (let i = start * 12; i < end * 12; i += 12) vertices.fill(10, i, i + 3);
          continue;
        }
        for (let i = start * 12; i < end * 12; i += 12) {
          if (code === 4) {
            if (state.renalOnly) vertices.fill(10, i, i + 3);
          } else if (code === 2 || code >= 5) {
            for (let a = 0; a < 3; a++) {
              vertices[i + a] = pivot[a] + (vertices[i + a] - pivot[a]) * state.scale[a];
              if (code >= 5)
                vertices[i + a] += (state.center[a] / 1000 - vertices[i + a]) * vertices[i + 8] * (1 - inner);
              vertices[i + 3 + a] /= state.scale[a];
            }
            const r = Math.hypot(vertices[i + 3], vertices[i + 4], vertices[i + 5]) || 1;
            for (let a = 0; a < 3; a++) vertices[i + 3 + a] /= r;
          } else {
            U.distal(vertices[i] * 1000, vertices[i + 1] * 1000, vertices[i + 2] * 1000, state, out);
            for (let a = 0; a < 3; a++) vertices[i + a] = out[a] * 0.001;
          }
        }
      }
      return { ...layer, vertices };
    },
  };
  function shifted(path, state) {
    return path.map((p) => U.distal(p[0] * 1000, p[1] * 1000, p[2] * 1000, state, []).map((x) => x * 0.001));
  }
  // Reuse the same atlas coordinates for routes that enter above the diaphragm.
  function surface(parts, detail = new Map()) {
    return assemble(B.anatomy(), parts, detail);
  }
  S.PathwayMesh = Object.freeze({ build, comparisonLayers, rig, pose, signal, shifted, sections, routes, surface });
})(globalThis);
