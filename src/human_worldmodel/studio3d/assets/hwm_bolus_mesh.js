/* Continuous positional marker through the esophagogastric junction.
 * Retain the atlas axis and cutaway. The landing curve is an illustrative
 * path inside this mesh. Cross section is a visual cue, not mL or pressure.
 * Grams and carbohydrate fractions come exclusively from BitePassage. */
(function (S) {
  'use strict';
  const tau = 2 * Math.PI,
    steps = 72,
    sides = 36;
  const saturate = (x) => Math.min(1, Math.max(0, x));
  function smooth(u) {
    const x = saturate(u);
    return x * x * (3 - 2 * x);
  }
  function create(t, wall, nextRevision) {
    const first = t.water;
    const per = (steps + 1) * sides;
    const cut = t.ref.indices.findIndex((i) => i >= first);
    const faces = [...t.ref.indices.subarray(0, cut - (cut % 3))];
    const count = first + 2 * per;
    const raw = new Float32Array(count * 12);
    raw.set(t.ref.vertices.subarray(0, 12 * first));
    const weights = new Uint8Array(count * 8);
    weights.set(t.weights.subarray(0, 8 * first));
    const atlas = S.Body.anatomy().ranges;
    for (const branch of [0, 1]) {
      const id = atlas.get(branch ? 'FJ2564' : 'FJ2563').id;
      for (let i = 0; i <= steps; i++) {
        const row = first + branch * per + i * sides;
        for (let j = 0; j < sides; j++) {
          const a = row + j,
            b = row + ((j + 1) % sides);
          // Same chest bone for every point on both sides of the seam.
          weights[8 * a] = 1;
          weights[8 * a + 4] = 255;
          raw.set([8, 0xf7aa3e, 5 * 4096 + id, 1], 12 * a + 8);
          if (i < steps) faces.push(a, a + sides, b, a + sides, b + sides, b);
        }
      }
    }
    const indices = Uint32Array.from(faces);
    const ref = { vertices: raw, indices, count, triangles: indices.length / 3, weights };
    // GaitRig may bind by reference for CPU picking or a worker. Never infer
    // limb weights from the unpopulated dynamic vertices at the origin.
    S.GaitRig.bind(ref).set(weights);
    const layer = { ...ref, vertices: raw.slice(), bindSource: ref };
    // The distal continuation belongs to the reference stomach. It starts
    // exactly at the last FJ2563 cross section. At T90 the front reaches
    // the dependent bend. The camera may orbit without changing the path.
    const origin = t.point(1);
    const guide = [
      [0.044, 1.184, 0.046],
      [0.064, 1.157, 0.055],
      [0.049, 1.134, 0.078],
    ];
    const extent = S.HomeSwallow.sample('jelly', Number.MAX_VALUE).front - 1;
    const beyond = (u) => saturate((u - 1) / extent);
    function point(u) {
      if (u <= 1) return t.point(u);
      const f = beyond(u),
        a = 1 - f;
      return origin.map(
        (x, i) =>
          a * a * a * x + 3 * a * a * f * guide[0][i] + 3 * a * f * f * guide[1][i] + f * f * f * guide[2][i],
      );
    }
    const ring = Array.from({ length: sides }, (_, i) => [
      Math.sin((tau * i) / sides),
      Math.cos((tau * i) / sides),
    ]);
    const nodes = Array.from({ length: 2 * steps + 1 }, () => new Float64Array(6));
    const axis = Array.from({ length: steps + 1 }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / steps));
    const snapshot = { layer, level: 0, point, first, per, steps, sides };
    let last = '';
    function update(s) {
      const key = s.tail + '/' + s.width;
      if (last === key) return snapshot;
      const v = layer.vertices;
      // A fixed graphic scale independent of food mass. The narrowest
      // reference clearance at the junction is ~1.39 mm in this atlas.
      const scale = 0.0042 * Math.sqrt(0.17 / s.width);
      wall(t, v, s, scale);
      for (let i = 0; i < nodes.length; i++) {
        const inTube = i <= steps;
        const u = inTube
          ? s.tail + axis[i] * (Math.min(1, s.front) - s.tail)
          : 1 + axis[i - steps] * Math.max(0, s.front - 1);
        const f = saturate((u - s.tail) / s.width);
        const r = scale * Math.sqrt(6 * f * (1 - f));
        const aperture =
          u <= 1 ? 0.00105 + 0.006 * smooth((1 - u) / 0.074) : 0.00105 + 0.006 * smooth(beyond(u) / 0.126);
        const radius = i === 0 || i === 2 * steps || (i >= steps && s.front <= 1) ? 0 : Math.min(r, aperture);
        const n = nodes[i];
        n.set(point(u));
        n[3] = radius;
        n[4] = f;
        n[5] = u;
      }
      for (let branch = 0; branch < 2; branch++)
        for (let j = 0; j <= steps; j++) {
          const i = j + branch * steps;
          const [x, y, z, r, f, u] = nodes[i];
          const a = nodes[Math.max(0, i - 1)],
            b = nodes[Math.min(s.front <= 1 ? steps : 2 * steps, i + 1)];
          const dy = Math.max(1e-12, a[1] - b[1]);
          for (let theta = 0; theta < sides; theta++) {
            const [sn, cs] = ring[theta],
              k = 12 * (first + per * branch + j * sides + theta);
            const slope = ((b[0] - a[0]) * sn + (b[2] - a[2]) * cs + b[3] - a[3]) / dy;
            const length = 1 / Math.hypot(1, slope);
            v[k] = x + r * sn;
            v[k + 1] = y;
            v[k + 2] = z + r * cs;
            v[k + 3] = sn * length;
            v[k + 4] = slope * length;
            v[k + 5] = cs * length;
            v[k + 6] = f;
            v[k + 7] = u;
          }
        }
      snapshot.revision = nextRevision();
      last = key;
      return snapshot;
    }
    return update;
  }
  S.BolusMesh = Object.freeze({ create });
})(globalThis.HWMStudio);
