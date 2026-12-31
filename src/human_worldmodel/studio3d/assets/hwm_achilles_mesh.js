/* Right lower limb study. Native BodyParts3D 4.0 records, DBCLS, CC BY 4.0.
 * The four distal surfaces share one constrained longitudinal displacement.
 * The anchors are landmarks in this specific mesh, not anatomical universal
 * coordinates. Read tools/evidence/ACHILLES.md for registration and limits.
 */
(function (S) {
  'use strict';
  const R = S.GaitRig;
  const achillesIds =
    '1383 1384 1385 1386 1387 1388 1389 1390 1391 1392 1393 1394 1396 1397 1398 1399 1400 1405 1406 1407 1408 1409 1410 1411 1412 1413 1414 1415 1424 1429 1430 1437 1439 1440 1445 3189 3190 3191 3192 3195 3300 3301 3302 3305 3308 3310 3319 3320 3321 3324 3351 3353 3355 3357 3359 3360 3364 3365 3366 3370 3372 3373 3376 3377 3381 3385 3387';
  const achillesRecords = '';
  const keys = achillesIds.split(' ').map((id) => 'FJ' + id);
  const modes = Object.freeze(['calf', 'deep', 'chain', 'bone']);
  const warp = ['FJ1397', 'FJ1394', 'FJ1405', 'FJ1437'];
  const fibers = new Set(warp);
  const clamp = (t) => Math.max(0, Math.min(1, t));
  function point(v, index) {
    const i = index * 12;
    return [v[i], v[i + 1], v[i + 2]];
  }
  function distance(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }
  function groupOf(p) {
    if (p.key === 'FJ1405') return 28;
    if (p.layer === 2) return 3;
    return 29;
  }
  function packed(c) {
    return Math.round(c[0] * 255) * 65536 + Math.round(c[1] * 255) * 256 + Math.round(c[2] * 255);
  }
  function code(p, type) {
    if (type === 28) return 0x8fc8bc;
    if (type === 3) return p.key === 'FJ3360' ? 0xf8dfb9 : 0xd1c0a4;
    if (p.key === 'FJ1397') return 0xd15745;
    if (p.key === 'FJ1437') return 0xbe5446;
    if (p.key === 'FJ1394') return 0xa43a37;
    return packed(p.finish.rgb);
  }
  function selection(p, mode) {
    if (mode === 'calf') return true;
    if (mode === 'bone') return p.layer === 2;
    if (mode === 'chain') return p.key === 'FJ3360' || fibers.has(p.key);
    return !['FJ1394', 'FJ1397', 'FJ1429'].includes(p.key);
  }
  // The atlas contains long narrow triangles spanning the ankle. Split
  // the longest edge until all edges of the four moving surfaces fit in
  // the same spatial tolerance. Adjacent faces share the same midpoint.
  // All new vertices lie on the original reference faces.
  function refine(p, step = 0.005) {
    if (!fibers.has(p.key)) return p;
    const g = p.geometry;
    const v = Array.from(g.positions),
      n = Array.from(g.normals),
      uv = Array.from(g.uvs);
    const faces = [],
      seen = new Map(),
      d2 = step * step;
    function squared(i, j) {
      const a = i * 3,
        b = j * 3;
      return (v[a] - v[b]) ** 2 + (v[a + 1] - v[b + 1]) ** 2 + (v[a + 2] - v[b + 2]) ** 2;
    }
    function middle(i, j) {
      const tag = Math.min(i, j) * 1e6 + Math.max(i, j);
      if (seen.has(tag)) return seen.get(tag);
      const id = v.length / 3;
      seen.set(tag, id);
      for (let k = 0; k < 3; k++) {
        v.push(0.5 * (v[3 * i + k] + v[3 * j + k]));
        n.push(0.5 * (n[3 * i + k] + n[3 * j + k]));
        if (k < 2) uv.push(0.5 * (uv[2 * i + k] + uv[2 * j + k]));
      }
      return id;
    }
    function face(i, j, k) {
      const a = squared(i, j),
        b = squared(j, k),
        c = squared(k, i);
      if (Math.max(a, b, c) <= d2) {
        faces.push(i, j, k);
        return;
      }
      if (b >= a && b >= c) [i, j, k] = [j, k, i];
      else if (c >= a) [i, j, k] = [k, i, j];
      const h = middle(i, j);
      face(i, h, k);
      face(h, j, k);
    }
    for (let i = 0; i < g.indices.length; i += 3) face(g.indices[i], g.indices[i + 1], g.indices[i + 2]);
    return { ...p, n: v.length / 3, geometry: { positions: v, normals: n, indices: faces, uvs: uv } };
  }
  function basis(pose, joint) {
    const q = pose.bones.subarray(joint * 8, joint * 8 + 8);
    return [
      ...R.turn(q, [1, 0, 0]),
      ...R.turn(q, [0, 1, 0]),
      ...R.turn(q, [0, 0, 1]),
      ...R.point(q, [0, 0, 0]),
    ];
  }
  function transform(m, v) {
    return [0, 1, 2].map((k) => m[k] * v[0] + m[k + 3] * v[1] + m[k + 6] * v[2] + m[k + 9]);
  }
  function native(shared = null) {
    const bytes = achillesRecords ? Uint8Array.from(atob(achillesRecords), (c) => c.charCodeAt(0)) : null;
    return S.AtlasRenderer.studySurfaces(keys, bytes, shared);
  }
  function build() {
    const parts = native().map((p) => refine(p));
    const { byId } = S.Body.anatomy();
    const count = parts.reduce((n, p) => n + p.n, 0);
    const vertices = new Float32Array(12 * count);
    const indices = new Uint32Array(parts.reduce((n, p) => n + p.geometry.indices.length, 0));
    const ranges = new Map();
    let first = 0,
      offset = 0;
    for (const p of parts) {
      const q = byId[p.id];
      if (q?.key !== p.key) throw Error('Calf atlas IDs');
      const { positions: v, normals, indices: faces, uvs } = p.geometry;
      const type = groupOf(q),
        color = code(q, type);
      for (let j = 0; j < p.n; j++) {
        const dst = 12 * (first + j),
          src = j * 3;
        for (let k = 0; k < 3; k++) {
          vertices[dst + k] = vertices[dst + 6 + k] = v[src + k];
          vertices[dst + 3 + k] = normals[src + k];
        }
        vertices[dst + 9] = color;
        vertices[dst + 10] = p.id + 4096 * type;
        vertices[dst + 11] = 0.2 + 0.8 * uvs[2 * j + 1];
      }
      for (let j = 0; j < faces.length; j++) indices[offset + j] = first + faces[j];
      ranges.set(p.key, { id: p.id, first, n: p.n, offset, end: offset + faces.length, type });
      offset += faces.length;
      first += p.n;
    }
    const source = { vertices, indices, count, triangles: indices.length / 3 };
    const weights = R.bind(source);
    const original = new Float32Array(vertices);
    const layers = Object.fromEntries(
      modes.map((mode) => {
        let v = indices;
        if (mode !== 'calf') {
          const runs = [...ranges.values()].filter((r) => selection(byId[r.id], mode));
          v = new Uint32Array(runs.reduce((n, r) => n + r.end - r.offset, 0));
          let i = 0;
          for (const r of runs) {
            v.set(indices.subarray(r.offset, r.end), i);
            i += r.end - r.offset;
          }
        }
        return [mode, { vertices: original, indices: v, count, triangles: v.length / 3 }];
      }),
    );
    const heel = ranges.get('FJ1405').first + 44;
    const junction = ranges.get('FJ1405').first + 1622;
    const free = distance(point(vertices, heel), point(vertices, junction));
    if (Math.abs(free - 0.191345) > 0.000004) throw Error('Achilles mesh landmarks');
    let revision = 0;
    const banks = [{ layers }];
    function second() {
      // A second pose needs its own vertices. Both poses and every
      // material preset use the same unmodified face lists and weights.
      const buffer = new Float32Array(vertices.length);
      return { layers: Object.fromEntries(modes.map((k) => [k, { ...layers[k], vertices: buffer }])) };
    }
    // Blend the foot, shank and thigh transforms continuously. Registration
    // vanishes at the calcaneus and proximal attachments. Apply the same
    // displacement to the three muscle surfaces and the tendon. Preserve
    // surface normals with the cofactor of the full spatial derivative.
    function adjust(dest, pose, goal, emg) {
      const leg = R.skeleton.first(-1);
      const thigh = basis(pose, leg),
        shank = basis(pose, leg + 1),
        foot = basis(pose, leg + 2);
      const A = transform(foot, point(vertices, heel)),
        B = transform(shank, point(vertices, junction));
      const length = distance(A, B);
      const extra = goal - length;
      const [dx, dy, dz] = B.map((x, k) => (extra * (x - A[k])) / length);
      const active = clamp((emg ?? 0) / 65);
      const tint = packed([0.73 + 0.27 * active, 0.22 + 0.38 * active, 0.2 + 0.04 * active]);
      const v = vertices;
      let minDet = Infinity;
      for (const key of warp) {
        const { first, n } = ranges.get(key);
        for (let i = 12 * first, end = i + n * 12; i < end; i += 12) {
          const x = v[i],
            y = v[i + 1],
            z = v[i + 2];
          const upper = y >= 0.4,
            a = upper ? shank : foot,
            b = upper ? thigh : shank;
          const width = upper ? 0.103 : 0.155;
          const t = clamp((y - (upper ? 0.4 : 0.05)) / width);
          const w = t * t * (3 - 2 * t),
            u = 1 - w,
            slope = (6 * t * (1 - t)) / width;
          const release = clamp((0.4 - y) / 0.16);
          const taper = y <= 0.24 ? w : release * release * (3 - 2 * release);
          const change = y <= 0.24 ? slope : (-6 * release * (1 - release)) / 0.16;
          const ax = a[0] * x + a[3] * y + a[6] * z + a[9],
            bx = b[0] * x + b[3] * y + b[6] * z + b[9];
          const ay = a[1] * x + a[4] * y + a[7] * z + a[10],
            by = b[1] * x + b[4] * y + b[7] * z + b[10];
          const az = a[2] * x + a[5] * y + a[8] * z + a[11],
            bz = b[2] * x + b[5] * y + b[8] * z + b[11];
          dest[i] = ax * u + bx * w + dx * taper;
          dest[i + 1] = ay * u + by * w + dy * taper;
          dest[i + 2] = az * u + bz * w + dz * taper;
          const X = a[0] * u + b[0] * w,
            Y = a[1] * u + b[1] * w,
            Z = a[2] * u + b[2] * w;
          const U = a[3] * u + b[3] * w + (bx - ax) * slope + dx * change;
          const V = a[4] * u + b[4] * w + (by - ay) * slope + dy * change;
          const W = a[5] * u + b[5] * w + (bz - az) * slope + dz * change;
          const I = a[6] * u + b[6] * w,
            J = a[7] * u + b[7] * w,
            K = a[8] * u + b[8] * w;
          const nx = V * K - W * J,
            ny = W * I - U * K,
            nz = U * J - V * I;
          const det = X * nx + Y * ny + Z * nz;
          if (det < minDet) minDet = det;
          const l = v[i + 3],
            m = v[i + 4],
            o = v[i + 5];
          const rx = l * nx + m * (J * Z - K * Y) + o * (Y * W - Z * V);
          const ry = l * ny + m * (K * X - I * Z) + o * (Z * U - X * W);
          const rz = l * nz + m * (I * Y - J * X) + o * (X * V - Y * U);
          const scale = 1 / (Math.sqrt(rx * rx + ry * ry + rz * rz) || 1);
          dest[i + 3] = rx * scale;
          dest[i + 4] = ry * scale;
          dest[i + 5] = rz * scale;
          if (key === 'FJ1397' && emg != null) dest[i + 9] = tint;
        }
      }
      if (!(minDet > 0.25)) throw Error('Calf registration outside scope');
      return { heel: point(dest, heel), junction: point(dest, junction), minDet, correction: extra * 1e3 };
    }
    function compose(group, data, mode, index) {
      if (!modes.includes(mode)) throw RangeError('Calf layer');
      const { phase } = data;
      const bank = (banks[index] ??= second()),
        layer = bank.layers[mode],
        dest = layer.vertices;
      let { cache } = bank;
      if (
        !cache ||
        cache.phase !== phase ||
        cache.group !== group ||
        cache.distance !== data.distance ||
        cache.emg !== data.emg
      ) {
        const gait = (phase * group.motion.stance) / 100;
        const pose = R.frame(group, gait);
        pose.activity = false;
        const v = R.deform(source, pose, 0, 0, weights).vertices;
        dest.set(v);
        const anchors = adjust(dest, pose, data.distance * 0.001, data.emg);
        const span = distance(anchors.heel, anchors.junction) * 1000;
        const landmarks = {};
        // Report the centroid of the upper half of the medial head and
        // the centre of the calcaneus for stable label leader lines.
        for (const key of ['FJ1397', 'FJ1437', 'FJ3360']) {
          const { first, n } = ranges.get(key);
          const p = [0, 0, 0];
          let used = 0;
          for (let i = 12 * first; i < (first + n) * 12; i += 12) {
            if (key === 'FJ1397' && vertices[i + 1] < 0.34) continue;
            used++;
            for (let k = 0; k < 3; k++) p[k] += dest[i + k];
          }
          landmarks[key] = p.map((x) => x / used);
        }
        cache = bank.cache = {
          distance: data.distance,
          emg: data.emg,
          phase,
          gait,
          group,
          pose,
          anchors: { ...anchors, ...landmarks },
          span,
          revision: ++revision,
        };
      }
      return { ...cache, data, layer };
    }
    function frame(group, phase, mode = 'calf') {
      return compose(group, S.Achilles.read(phase), mode, 0);
    }
    const pair = (state, mode = 'calf') =>
      S.StancePair.poseGroups().map((group, i) => compose(group, state.records[i], mode, i));
    return { frame, pair, source, ranges, layers, heel, junction, weights };
  }
  // Small-scale appearance only. Store rest-space coordinates in the
  // three material channels so the fibre pattern stays on the tissue.
  const material = String.raw`
      if(kind==28.||kind==29.){
        bool tendon=kind==28.;
        vec3 p=fibre;
        float seed=fract(part*.073);
        // A curved longitudinal basis in the native rest pose. Follow
        // the posterior bend at the calcaneus, then fan toward both heads.
        float ang=.21*(2.*seed-1.);
        vec3 uvw=vec3(p.x+ang*p.y,p.z+.009*sin(13.*p.y+seed),p.y);
        if(tendon){
          float s=smoothstep(.025,.13,p.y);
          float fan=smoothstep(.12,.23,p.y);
          vec2 centre=vec2(-.057-.004*s,-.061+.015*s-.006*fan);
          vec2 offset=p.xz-centre;
          float angle=.54*s+.27*fan;
          uvw.xy=(mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*offset)/(1.+.86*fan);
        }
        float radial=rough(uvw*vec3(91.,110.,17.)+seed*33.);
        float warp=rough(uvw*vec3(290.,230.,28.)+radial*.48);
        vec3 axis=vec3(uvw.xy+vec2(.0008*warp,.0017*radial),p.y);
        float strand=rough(axis*vec3(815.,750.,45.))-.5;
        float microstrand=rough(axis*vec3(2500.,2000.,81.))-.5;
        float weave=(radial-.5)*.20+(warp-.5)*.23+strand*fine*.32+microstrand*closeUp*.43;
        // Project the rest-space height gradient into the posed tangent plane.
        // This keeps the anisotropic sheen attached during orbit and motion.
        vec3 along=dFdx(p.y)*cross(dy,N)+dFdy(p.y)*cross(N,dx);
        float lined=pow(max(0.,1.-pow(abs(dot(normalize(along+vec3(1e-13)),H)),2.)),15.);
        if(tendon){
          float band=smoothstep(.38,.86,warp+.18*strand);
          color=mix(color,vec3(.79,.81,.72),.52*band);
          color*=.88;
          grain=weave*1.10;
          relief=.00038*weave+.00014*strand*fine;
          spec=.21;power=90.;scatter=.067;
          glint=lined*shine*shine*(.032+.095*band);
        }else{
          float fascia=smoothstep(.60,.93,warp+.26*strand*fine);
          color=mix(color,vec3(.97,.72,.59),.35*fascia);
          grain=weave;
          spec=.155;power=46.;scatter=.245;
          glint=lined*shine*shine*(.021+.125*fascia);
          relief=.00054*weave+.00014*(warp-.5);
        }
      }
    `;
  let mesh;
  S.AchillesMesh = Object.freeze({ modes, material, native, mesh: () => (mesh ??= build()) });
})(globalThis.HWMStudio);
