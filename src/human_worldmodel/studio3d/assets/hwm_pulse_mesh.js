/* BodyParts3D v4.0, DBCLS, CC BY 4.0. Project the wave calculation
 * onto the native artery meshes. The model supplies the transport
 * lengths. Atlas coordinates are used only to place and draw the result.
 */
(function (S) {
  'use strict';
  const pulseIds =
    '3413 3411 3417 3479 3483 3564 3579 3427 3464 3466 3468 3565 3567 3569 2065 2074 2086 2087 2130 2143 2170 2172 2216 2219 2242 2258 2268 2271 2294 2310 2038 2046 1846 3078 3081 3499 3640 3644 3442';
  const pulseRecords = '';
  const keys = pulseIds.split(' ').map((k) => 'FJ' + k);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const arch = (x, y, z) =>
    (Math.atan2(Math.max(0, y - 1360), (-18 * (x - 15) + 63 * (z - 3)) / Math.hypot(18, 63)) * 180) / Math.PI;
  const up = (x, y) => y,
    down = (x, y) => -y,
    out = (x) => Math.abs(x);
  // Map monotone local anatomical stations to (table segment, fraction).
  // Breaks mark the arch origins, abdominal ostia and visible bifurcations.
  const aorta = [
    [-47, 1],
    [51, 2],
    [78, 14],
    [102, 18],
    [203, 27],
    [376, 28],
    [409, 35],
    [418, 37],
    [422, 39],
    [480, 41],
    [508],
  ];
  function aortic(x) {
    let j = 0;
    while (j < aorta.length - 2 && x > aorta[j + 1][0]) j++;
    const [start, id] = aorta[j];
    return [id, clamp((x - start) / (aorta[j + 1][0] - start))];
  }
  const map = new Map();
  function bind(k, id, axis, from = 0, to = 1) {
    map.set('FJ' + k, { id, axis, from, to });
  }
  bind(1846, 29, (x, y, z) => z);
  bind(3413, 1, (x, y) => y - 1360);
  bind(3411, 2, arch);
  bind(3427, 27, (x, y) => 1540 - y);
  bind(3417, 3, (x, y) => y - x * 0.47);
  for (const [k, id] of [
    [3483, 15],
    [3564, 5],
  ])
    bind(k, id, up);
  for (const [k, id] of [
    [3479, 19],
    [3579, 4],
  ])
    bind(k, id, (x, y) => out(x) + 0.56 * (y - 1400));
  for (const [k, id] of [
    [2216, 21],
    [2268, 7],
  ])
    bind(k, id, (x, y) => out(x) - 0.5 * (y - 1400), 0, 0.277);
  for (const [k, id] of [
    [2219, 21],
    [2271, 7],
  ])
    bind(k, id, down, 0.277, 1);
  for (const [k, id] of [
    [2242, 22],
    [2294, 8],
    [2258, 23],
    [2310, 9],
  ])
    bind(k, id, down);
  for (const [k, id] of [
    [2046, 36],
    [2038, 38],
  ])
    bind(k, id, out);
  for (const [k, id] of [
    [3464, 42],
    [3565, 43],
    [3466, 44],
    [3567, 50],
  ])
    bind(k, id, down);
  for (const [k, id] of [
    [3468, 45],
    [3569, 51],
  ])
    bind(k, id, (x, y, z) => -y - z);
  for (const [k, id] of [
    [2074, 46],
    [2143, 52],
  ])
    bind(k, id, down, 0, 0.7);
  for (const [k, id] of [
    [2086, 46],
    [2170, 52],
  ])
    bind(k, id, down, 0.7, 1);
  for (const [k, id] of [
    [2087, 48],
    [2172, 54],
    [2065, 49],
    [2130, 55],
  ])
    bind(k, id, down);

  // BodyParts3D millimetres, near each takeoff from its parent. The
  // two hepatic surfaces span one terminal path (roughly 26 + 33 mm
  // along their edges). The secondary celiac segment has no own surface.
  const takeoffs = new Map([
    ['FJ3078', [31, [2.9, 1161.5, 39.7], 0, 0.44]],
    ['FJ3081', [31, [-14.8, 1160.4, 51.4], 0.44, 1]],
    ['FJ3499', [32, [8.9, 1160.5, 40.4], 0, 1]],
    ['FJ3640', [33, [10.6, 1160.2, 39.7], 0, 1]],
    ['FJ3644', [34, [7.5, 1131, 33.9], 0, 1]],
    ['FJ3442', [40, [6.9, 1058.8, 40.6], 0, 1]],
  ]);
  for (const [key, [id, origin, from, to]] of takeoffs) map.set(key, { id, origin, from, to });

  // A relative coordinate along a curved surface, not a measurement of
  // vessel length. Half the difference of distances to opposite ends
  // reduces circumferential offsets at a given axial station.
  function surfacePath(part) {
    const { positions: v, indices: f } = part.geometry;
    const { id, origin, from, to } = map.get(part.key);
    const graph = Array.from({ length: part.n }, () => new Map());
    const point = (i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]];
    const distance = (i, [x, y, z]) => Math.hypot(v[3 * i] - x, v[3 * i + 1] - y, v[3 * i + 2] - z);
    for (let i = 0; i < f.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const a = f[i + k],
          b = f[i + ((k + 1) % 3)];
        const length = distance(a, point(b));
        graph[a].set(b, length);
        graph[b].set(a, length);
      }
    }
    function path(start) {
      const d = new Float64Array(part.n).fill(Infinity);
      const queue = [start];
      d[start] = 0;
      for (let k = 0; k < queue.length; k++) {
        const i = queue[k];
        for (const [j, length] of graph[i]) {
          const next = d[i] + length;
          if (next < d[j]) {
            d[j] = next;
            queue.push(j);
          }
        }
      }
      return d;
    }
    const root = origin.map((x) => x / 1000);
    const near = graph.map((_, i) => distance(i, root));
    const head = near.indexOf(Math.min(...near));
    const start = path(head),
      length = Math.max(...start);
    if (!Number.isFinite(length) || length <= 0) throw Error('Disconnected arterial surface');
    const end = path(start.indexOf(length));
    return Array.from(start, (a, j) => [id, from + (to - from) * clamp(0.5 + (a - end[j]) / (2 * length))]);
  }

  function location(id, value, progress) {
    if (id === 1 || id === 2 || id === 27) return aortic(value);
    // Segment A carries the first 7.7 cm of the ulnar route.
    if (id === 23 || id === 9) {
      const f = 7.7 / 27.4;
      return progress < f ? [id, progress / f] : [id + 2, (progress - f) / (1 - f)];
    }
    return [id, progress];
  }
  function stations(part) {
    if (takeoffs.has(part.key)) return surfacePath(part);
    const { id, axis, from, to } = map.get(part.key);
    const v = part.geometry.positions;
    const raw = new Float64Array(part.n);
    let low = Infinity,
      high = -Infinity;
    for (let j = 0, k = 0; j < part.n; j++, k += 3) {
      const s = (raw[j] = axis(1000 * v[k], 1000 * v[k + 1], 1000 * v[k + 2]));
      low = Math.min(s, low);
      high = Math.max(s, high);
    }
    if (!(high > low)) throw Error('Degenerate artery');
    const result = [];
    for (const x of raw) result.push(location(id, x, from + (to - from) * clamp((x - low) / (high - low))));
    return result;
  }
  // Averaging a short distal band places a label on the same mesh in
  // every camera. No measured propagation distance is inferred here.
  function anchor(p, stations, id, u) {
    const v = p.geometry.positions,
      center = [0, 0, 0];
    let weight = 0;
    for (let k = 0; k < p.n; k++) {
      if (stations[k][0] !== id) continue;
      const d = (stations[k][1] - u) / 0.037;
      if (Math.abs(d) > 3) continue;
      const w = Math.exp(-0.5 * d * d);
      for (let i = 0; i < 3; i++) center[i] += w * v[k * 3 + i];
      weight += w;
    }
    return weight ? center.map((x) => x / weight) : null;
  }
  // Probes on the subject's left and right are distinct model branches.
  const sites = [
    [3413, 1, 0, '대동맥', 'Aorta'],
    [3483, 15, 1, '왼쪽 목', 'L neck'],
    [3564, 5, 1, '오른쪽 목', 'R neck'],
    [2242, 22, 1, '왼손목', 'L wrist'],
    [2294, 8, 1, '오른손목', 'R wrist'],
    [2046, 36, 1, '왼쪽 신장', 'L renal'],
    [2038, 38, 1, '오른쪽 신장', 'R renal'],
    [1846, 29, 1, '복강동맥', 'Celiac'],
    [3081, 31, 0.8, '간동맥', 'Hepatic'],
    [3499, 32, 0.56, '왼위동맥', 'L gastric'],
    [3640, 33, 0.64, '비장동맥', 'Splenic'],
    [3644, 34, 0.26, '상장간막동맥', 'Superior mesenteric'],
    [3442, 40, 0.5, '하장간막동맥', 'Inferior mesenteric'],
    [3468, 45, 1, '왼쪽 골반', 'L pelvis'],
    [3569, 51, 1, '오른쪽 골반', 'R pelvis'],
    [3466, 44, 1, '왼쪽 다리', 'L leg'],
    [3567, 50, 1, '오른쪽 다리', 'R leg'],
    [2087, 48, 1, '왼발목', 'L ankle'],
    [2172, 54, 1, '오른발목', 'R ankle'],
  ];
  function build() {
    const bytes = pulseRecords ? Uint8Array.from(atob(pulseRecords), (c) => c.charCodeAt(0)) : null;
    const parts = S.AtlasRenderer.studySurfaces(keys, bytes);
    if (parts.length !== keys.length) throw Error('Incomplete arterial surfaces');
    const arterial = parts.reduce((s, p) => s + p.n, 0);
    const { layers, ranges } = S.Body.anatomy(),
      ordinary = layers[7];
    const used = new Set(parts.map((p) => p.id));
    // Suppress coincident lower-resolution SMA and celiac/splenic
    // representations in this view. They remain in the source atlas.
    for (const id of ['FJ1928', 'FJ2011', 'FJ2013', 'FJ2562']) {
      const overlap = ranges.get(id);
      if (overlap) used.add(overlap.id);
    }
    const count = arterial + ordinary.count,
      vertices = new Float32Array(count * 12);
    const indices = new Uint32Array(
      ordinary.indices.length + parts.reduce((s, p) => s + p.geometry.indices.length, 0),
    );
    const original = new Float32Array(arterial * 3);
    const row = new Uint8Array(arterial),
      frac = new Float32Array(arterial);
    const diameter = new Float32Array(arterial),
      index = new Uint16Array(arterial),
      weight = new Float32Array(arterial),
      arrival = new Float32Array(arterial);
    const locations = new Map(),
      byKey = new Map();
    let offset = 0,
      head = 0,
      solution = null,
      values,
      stamp = '',
      revision = 0;
    for (const p of parts) {
      const pos = stations(p);
      const { positions: v, indices: f, normals: n, uvs: uv } = p.geometry;
      if (ranges.get(p.key)?.id !== p.id) throw Error('Artery ID mismatch');
      const station = map.get(p.key);
      byKey.set(p.key, station);
      for (const [k, id, u, ko, en] of sites) {
        if ('FJ' + k !== p.key) continue;
        const point = anchor(p, pos, id, u);
        if (!point) throw Error('Missing arterial landmark');
        locations.set(id, { key: p.key, id, u, ko, en, point });
      }
      original.set(v, offset * 3);
      for (let j = 0; j < p.n; j++) {
        const t = offset + j,
          i = t * 12;
        for (let k = 0; k < 3; k++) {
          vertices[i + k] = v[3 * j + k];
          vertices[i + 3 + k] = n[3 * j + k];
        }
        row[t] = pos[j][0];
        frac[t] = pos[j][1];
        vertices[i + 10] = 26 * 4096 + p.id;
        vertices[i + 11] = 0.55 + 0.45 * uv[2 * j + 1];
      }
      for (let k = 0; k < f.length; k++) indices[head++] = offset + f[k];
      offset += p.n;
    }
    // Unmodelled branches and venous landmarks use a muted material
    // without the simultaneous overview pulse.
    const arterialIndices = head;
    const src = ordinary.vertices,
      faces = ordinary.indices;
    vertices.set(src, arterial * 12);
    for (let j = 0; j < ordinary.count; j++) {
      const i = (j + arterial) * 12;
      const red = vertices[i + 6] > 0.5;
      vertices[i + 9] = red ? 0x984240 : 0x235880;
      vertices[i + 10] = 27 * 4096 + (vertices[i + 10] & 4095);
    }
    for (let k = 0; k < faces.length; k += 3) {
      if (used.has(src[12 * faces[k] + 10] & 4095)) continue;
      for (let a = k; a < k + 3; a++) indices[head++] = faces[a] + arterial;
    }
    function layer(size) {
      return { vertices, indices: indices.subarray(0, size), count, triangles: size / 3 };
    }
    const full = layer(head),
      isolated = layer(arterialIndices);
    // The anterior/posterior divisions align with the kidney surfaces.
    // Other segmental parts can extend beyond them (FJ2045 by 24 mm).
    // These landmarks carry no fabricated branch flows.
    let renal;
    function renalLayer() {
      if (renal) return renal;
      const group = new Int8Array(4096).fill(-1);
      for (const part of parts) group[part.id] = 0;
      const divisions = [
        3458, 3459, 3460, 3461, 3462, 3463, 3473, 3474, 3475,
        3558, 3559, 3560, 3561, 3562, 3563, 3573, 3574, 3575,
      ];
      for (const id of divisions) {
        const part = ranges.get('FJ' + id);
        if (part) group[part.id] = 0;
      }
      const { indices } = S.Body.groupFaces(full, group, 1);
      return (renal = { vertices, count, indices, triangles: indices.length / 3 });
    }
    let amplitude;
    function parameterize(next) {
      const { model } = next;
      if (solution?.model !== model) {
        for (let j = 0; j < arterial; j++) {
          const seg = model.rows[row[j]],
            u = frac[j],
            x = u * seg.n,
            lo = Math.min(seg.n - 1, Math.floor(x));
          index[j] = seg.first + lo;
          weight[j] = x - lo;
          arrival[j] = seg.start + S.PulseWave.transit(seg, u);
          diameter[j] = seg.d0 + (seg.d1 - seg.d0) * u;
        }
      }
      solution = next;
      values = new Float64Array(model.total);
      amplitude = 0.01;
      for (let i = 0; i < 128; i++) amplitude = Math.max(amplitude, next.sample(0, i / 128).delta);
      stamp = '';
    }
    function frame({ run, phase, emphasis, branches, hot = 0, onset = 0 }, scale) {
      if (run !== solution) parameterize(run);
      const radius = emphasis ? Math.min(0.005, 1.41 / scale) : 0;
      const key = phase + '/' + radius + '/' + hot + '/' + onset;
      if (stamp !== key) {
        const ms = (phase * 60000) / run.hr - onset;
        solution.field(phase, values);
        for (let j = 0, i = 0; j < arterial; j++, i += 12) {
          const k = index[j];
          const pressure = values[k] + (values[k + 1] - values[k]) * weight[j];
          const strength = clamp(pressure / amplitude);
          const lead = Math.max(0, 1 - Math.abs(ms - arrival[j]) * 0.075);
          const peak = lead * lead;
          const selected = row[j] === hot;
          const expand = Math.max(0, radius * (selected ? 1.33 : 1) - 0.47 * diameter[j]);
          for (let l = 0; l < 3; l++) vertices[i + l] = original[3 * j + l] + expand * vertices[i + 3 + l];
          vertices[i + 6] = strength;
          vertices[i + 7] = peak;
          vertices[i + 8] = 0;
          const red = selected ? 255 : 159 + 91 * strength + 82 * peak;
          const green = selected ? 159 + 65 * strength + 96 * peak : 32 + 72 * strength + 200 * peak;
          const blue = selected ? 47 + 41 * strength + 208 * peak : 48 + 19 * strength + 144 * peak;
          vertices[i + 9] = (Math.min(255, red) << 16) | (Math.min(255, green) << 8) | Math.min(255, blue);
        }
        revision++;
        stamp = key;
      }
      return { layer: branches === 'renal' ? renalLayer() : branches ? full : isolated, revision };
    }
    return { frame, byKey, locations, arterial, original, index, weight, arrival, row, frac, full, isolated };
  }
  let cache;
  function mesh() {
    return (cache ??= build());
  }
  const material = String.raw`
    if(kind==26.){
      spec=.39;power=46.;scatter=.225;
      grain*=.37;
      glint+=.16*fibre.x+.24*fibre.y;
    }else if(kind==27.){
      spec=.16;power=51.;scatter=.11;
      grain*=.18;
    }`;
  const levels = Object.freeze([0.15, 0.024, 0.19, 0, 0, 0, 0.66, 1]);
  S.PulseMesh = Object.freeze({ mesh, keys: Object.freeze(keys), material, levels });
})(globalThis.HWMStudio);
