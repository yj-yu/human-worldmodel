/* Native right lower limb, BodyParts3D 4.0 (DBCLS, CC BY 4.0).
 * The calf view already carries 67 of these parts. Read its records
 * before any stance warp. Tissue colour follows the selected time window.
 */
(function (S) {
  'use strict';
  const R = S.GaitRig,
    O = S.MuscleOxygen;
  const cyclingIds =
    '1395 1401 1402 1403 1404 1418 1421 1422 1423 1425 1426 1427 1432 1433 1434 1435 1436 1438 1441 1442 1443 1444 3152 2055 2057 2058 2061 2062 2127 2129 2130 2131 2132 2133 2135 2136 2137 2138 2141 2143 2144 2145 2150 2151 2152 2153 2158 2159 2160 2162 2163 2164 2165 2166 2167 2169 2170 2171 2172 2173 2174 2175 2176 2179 2181 2182 2192 2193 2194 2195 2196 2197 2198 2199 2200 2201 2202 2203 2204 2205 2206 2207';
  const cyclingRecords = '';
  // Near the stated probe sites on this reference atlas, in metres.
  // Snap each marker to the corresponding native muscle, then project it
  // with the *same* three-joint binding used by both rendering paths.
  const probes = [
    [-0.155, 0.597, 0.025],
    [-0.106, 0.623, -0.072],
    [-0.047, 0.356, -0.079],
    [-0.105, 0.307, 0.053],
  ];
  const keys = cyclingIds.split(' ').map((n) => 'FJ' + n);
  const pack = (c) => c.reduce((n, x) => 256 * n + Math.round(255 * x), 0);
  function native(shared = null) {
    const bytes = cyclingRecords ? Uint8Array.from(atob(cyclingRecords), (c) => c.charCodeAt(0)) : null;
    return S.AchillesMesh.native(shared).concat(S.AtlasRenderer.studySurfaces(keys, bytes, shared));
  }
  // During software playback keep every part, including the native
  // triangles at all four measured sites. Use the overview resolution
  // elsewhere. Pausing restores the untouched full-resolution records.
  function lean(keys, measured) {
    const { ranges, layers } = S.Body.anatomy();
    return keys.map((key) => {
      if (measured.has(key)) return measured.get(key);
      const p = ranges.get(key),
        layer = layers[p.layer];
      const { layerVertex: base, layerStart: start, n } = p;
      const positions = new Float32Array(n * 3),
        normals = new Float32Array(n * 3),
        uvs = new Float32Array(n * 2);
      for (let j = 0; j < n; j++) {
        const i = (base + j) * 12;
        for (let k = 0; k < 3; k++) {
          positions[j * 3 + k] = layer.vertices[i + k];
          normals[j * 3 + k] = layer.vertices[i + k + 3];
        }
        uvs[j * 2 + 1] = layer.vertices[i + 11];
      }
      const indices = layer.indices.slice(start, start + p.m * 3);
      for (let i = 0; i < indices.length; i++) indices[i] -= base;
      return { key, n, id: p.id, geometry: { positions, normals, uvs, indices } };
    });
  }
  // Only isolated leg views use these three spare transforms per side. The
  // hands and torso keep the original full-body pose in the other pane.
  // Each local frame moves its origin with the pelvis. Its orientation
  // follows the rotating femur, partially for the broad gluteal surface.
  const { first, blend, transform, point, kneecap, smooth } = R.skeleton;
  const origins = [
    [-0.05, 0.837, -0.049], // ischial tuberosity
    [-0.047, 0.923, -0.075], // posterior ilium
    [-0.025, 0.86, 0.025], // pubic region
  ];
  function detail(pose, both = false) {
    if (pose.legOnly && (!both || pose.bilateral)) return pose;
    const bones = both ? pose.bones.slice(0, S.ReachRig.joints * 8) : pose.bones.slice(),
      pelvis = bones.subarray(0, 8);
    for (const side of both ? [-1, 1] : [-1]) {
      const j = first(side);
      const femur = bones.subarray(8 * j, 8 * j + 8);
      origins.forEach(([x, y, z], i) => {
        const origin = [-side * x, y, z];
        const q = i === 1 ? blend(pelvis, femur, 0.67) : femur;
        bones.set(transform(q.slice(0, 4), origin, point(pelvis, origin)), 8 * (38 + (side > 0 ? 3 : 0) + i));
      });
    }
    return { ...pose, bones, props: null, legOnly: true, bilateral: both };
  }
  // Blend across attachment regions on this atlas (metres). A single
  // hip-height threshold can pull adductors across the medial seam and
  // rotate the upper quadriceps away from the femur near top dead centre.
  const adductors = new Set(['FJ1401', 'FJ1402', 'FJ1403', 'FJ1404', 'FJ1421', 'FJ1427']);
  const hamstrings = new Set(['FJ1395', 'FJ1435', 'FJ1436']);
  const vasti = new Set(['FJ1441', 'FJ1442', 'FJ1443']);
  function bind(layer, ranges) {
    const w = R.bind(layer).slice(),
      v = layer.vertices;
    for (const [name, { first: start, n, layer: group }] of ranges) {
      if (group !== 1) continue;
      const left = name.endsWith('M'),
        key = left ? name.slice(0, -1) : name;
      const side = left ? 1 : -1,
        thigh = first(side),
        shin = thigh + 1,
        patella = kneecap(side);
      const ischium = left ? 41 : 38,
        ilium = ischium + 1,
        pubis = ischium + 2;
      const adductor = adductors.has(key),
        posterior = hamstrings.has(key),
        vastus = vasti.has(key);
      for (let i = start; i < start + n; i++) {
        const x = Math.abs(v[12 * i]),
          y = v[12 * i + 1],
          j = i * 8;
        let a = thigh,
          b = 0,
          c = 0,
          r = 0,
          s = 0;
        if (key === 'FJ1418') {
          const d = 0.94 - y + 0.82 * (x - 0.047);
          b = ilium;
          s = 1 - smooth(-0.058, 0.055, d);
          r = Math.max(0, 1 - smooth(-0.004, 0.206, d) - s);
        } else if (adductor && y > 0.55) {
          b = pubis;
          r = 1 - smooth(0, 0.24, 0.871 - y + 1.04 * (x - 0.025));
        } else if (posterior && y > 0.56) {
          b = ischium;
          r = Math.max(0, Math.min(1, (y - 0.625) / 0.209));
        } else if (vastus) {
          b = patella;
          c = shin;
          s = 1 - smooth(0.362, 0.462, y);
          r = Math.max(0, 1 - smooth(0.433, 0.591, y) - s);
        } else if (key === 'FJ1439' && y > 0.155) a = shin;
        else if (key !== 'FJ1444' || y <= 0.56) continue;
        w[j] = a;
        w[j + 1] = b;
        w[j + 2] = c;
        w[j + 5] = Math.round(255 * r);
        w[j + 6] = Math.min(255 - w[j + 5], Math.round(255 * s));
        w[j + 4] = 255 - w[j + 5] - w[j + 6];
      }
    }
    return w;
  }
  function build(parts) {
    const { byId } = S.Body.anatomy(),
      ranges = new Map();
    const count = parts.reduce((n, p) => n + p.n, 0),
      vertices = new Float32Array(count * 12);
    const buckets = Object.fromEntries(O.modes.map((k) => [k, []]));
    const codes = new Uint8Array(4096),
      words = new Uint32Array(512);
    let first = 0;
    for (const p of parts) {
      const ref = byId[p.id],
        site = O.sites.indexOf(p.key);
      if (ref?.key !== p.key || ranges.has(p.key)) throw Error('Cycling atlas IDs');
      const { positions, normals, indices, uvs } = p.geometry;
      const muscle = ref.layer === 1,
        blood = ref.layer === 7,
        bone = ref.layer === 2;
      const connective = bone && ref.group === 'tendon';
      const type = muscle ? 29 : connective ? 28 : ref.finish.type;
      const code = muscle ? 0x974c45 : connective ? 0xb6bfae : pack(ref.finish.rgb);
      const artery = blood && ref.group.includes('arteries');
      if (site >= 0) {
        codes[p.id] = site + 1;
        words[p.id >> 3] |= (site + 1) << ((p.id & 7) * 4);
      }
      let near = Infinity,
        pin = 0;
      for (let j = 0; j < p.n; j++) {
        const i = 12 * (j + first),
          start = 3 * j;
        let score = 0;
        for (let k = 0; k < 3; k++) {
          const x = positions[start + k];
          vertices[i + k] = x;
          vertices[i + 3 + k] = normals[start + k];
          vertices[i + 6 + k] = blood ? Number(k === 0 ? artery : k === 1) : x;
          if (site >= 0) score += (x - probes[site][k]) ** 2;
          else score += (x - ref.bounds.center[k]) ** 2;
        }
        if (score < near) {
          near = score;
          pin = first + j;
        }
        vertices[i + 9] = code;
        vertices[i + 10] = p.id + 4096 * type;
        vertices[i + 11] = 0.2 + 0.8 * uvs[2 * j + 1];
      }
      ranges.set(p.key, { id: p.id, first, n: p.n, pin, layer: ref.layer, site });
      const faces = Uint32Array.from(indices, (i) => first + i);
      if ((bone && !connective) || site >= 0) buckets.sites.push(faces);
      if (!blood && p.key !== 'FJ1423') buckets.muscle.push(faces);
      if (blood || (bone && !connective)) buckets.blood.push(faces);
      if (bone) buckets.bone.push(faces);
      first += p.n;
    }
    const topology = {};
    for (let mode of O.modes) {
      const list = buckets[mode],
        index = new Uint32Array(list.reduce((s, f) => s + f.length, 0));
      let j = 0;
      for (let a of list) {
        index.set(a, j);
        j += a.length;
      }
      topology[mode] = index;
    }
    const layer = { vertices, count, indices: topology.sites, triangles: topology.sites.length / 3 };
    layer.weights = bind(layer, ranges);
    function anchor(key, pose) {
      const { pin } = ranges.get(key);
      return R.attach(pin, layer.weights, detail(pose), vertices.subarray(pin * 12, pin * 12 + 3));
    }
    let last,
      revision = 0,
      tissues;
    function frame(pose, signal, site, mode) {
      if (!O.modes.includes(mode) || !O.sites[site]) throw RangeError('Cycling detail');
      const signature = [mode, site, ...signal.delta.map((row) => row[1])].join('/');
      if (signature !== last) {
        last = signature;
        revision++;
        layer.indices = topology[mode];
        layer.triangles = layer.indices.length / 3;
        const rgba = new Float32Array(24);
        for (let j = 0; j < 4; j++) {
          const c = O.color(signal.delta[j][1]);
          const { first, n } = ranges.get(O.sites[j]),
            selected = j === site;
          const rgb = pack(c.map((v) => v * (selected ? 1 : 0.81)));
          for (let i = first; i < first + n; i++) vertices[i * 12 + 9] = rgb;
          rgba.set([...c, selected ? 1 : 0.9], 4 * j);
        }
        tissues = { codes, words, rgba };
      }
      const leg = detail(pose);
      const pins = O.sites.map((key) => anchor(key, leg));
      return { pose: leg, layer, revision, mode, pins, tissues };
    }
    return { ranges, layer, anchor, frame };
  }
  let model, preview, measured;
  function mesh(fast = false) {
    if (!model) {
      const parts = native();
      measured = new Map(parts.filter((p) => O.sites.includes(p.key)).map((p) => [p.key, p]));
      model = build(parts);
    }
    if (fast) return (preview ??= build(lean([...model.ranges.keys()], measured)));
    return model;
  }
  S.OxygenMesh = Object.freeze({ mesh, native, detail, bind });
})(globalThis.HWMStudio);
