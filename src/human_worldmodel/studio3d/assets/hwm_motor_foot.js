/* Articulated illustration in the standing BodyParts3D coordinate system.
 * The digit axes approximate MTP and interphalangeal centres in the left
 * foot. Positive flexion curls toward the sole. Neither force nor joint
 * angles were measured during the scanner task. */
(function (S) {
  'use strict';
  const rays = [
    [
      [95, 20, 96],
      [111, 15, 124],
      [120, 12, 148],
    ],
    [
      [116, 20, 95],
      [130, 16, 120],
      [135, 12, 132],
      [140, 11, 145],
    ],
    [
      [124, 19, 88],
      [139, 15, 110],
      [147, 12, 123],
      [152, 11, 135],
    ],
    [
      [136, 18, 75],
      [149, 14, 97],
      [157, 12, 107],
      [162, 11, 119],
    ],
    [
      [145, 17, 59],
      [158, 14, 80],
      [164, 11, 88],
      [169, 10, 98],
    ],
  ];
  const phalanges = [
    [3329, 3182],
    [3328, 3293, 3179],
    [3311, 3294, 3180],
    [3312, 3295, 3181],
    [3315, 3298, 3185],
  ];
  const rigid = new Map();
  const chains = rays.map((row, d) => {
    const [x, , z] = row[0],
      last = row.at(-1),
      length = Math.hypot(last[0] - x, last[2] - z);
    const u = (last[0] - x) / length,
      w = (last[2] - z) / length;
    const joints = row.slice(0, -1).map(([x, y, z], i) => {
      rigid.set('FJ' + phalanges[d][i], [d, i + 1]);
      return {
        x: x / 1000,
        y: y / 1000,
        z: z / 1000,
        bend: (Math.PI / 180) * (d === 0 ? [21, 19] : [20, 23, 12])[i],
      };
    });
    return { u, w, joints };
  });
  const clamp = (t) => Math.max(0, Math.min(1, t));
  const smooth = (t) => t * t * (3 - 2 * t);
  function bind(x, z, key, bone) {
    const part = rigid.get(key);
    if (bone && !part) return null;
    let selected,
      rank = Infinity;
    if (part) selected = chains[part[0]];
    else {
      for (const c of chains) {
        const start = c.joints[0],
          dx = x - start.x,
          dz = z - start.z;
        const along = dx * c.u + dz * c.w;
        const dist = Math.hypot(dx * c.w - dz * c.u, Math.max(-along, 0));
        if (dist < rank) {
          selected = c;
          rank = dist;
        }
      }
    }
    const { u, w, joints } = selected;
    const limits = joints.map((p, i) => {
      const local = (x - p.x) * u + (z - p.z) * w;
      return part ? Number(i < part[1]) : smooth(clamp(0.5 + local / (i ? 0.014 : 0.026)));
    });
    return limits[0] ? { u, w, joints, limits } : null;
  }
  function bend(a, b, index, link, amount) {
    let x = a[index],
      y = a[index + 1],
      z = a[index + 2];
    let nx = a[index + 3],
      ny = a[index + 4],
      nz = a[index + 5];
    const { joints, u, w, limits } = link;
    // Rotate at distal joints first so each child is carried by its parent.
    for (let j = joints.length - 1; j >= 0; j--) {
      if (!limits[j]) continue;
      const p = joints[j],
        t = amount * p.bend * limits[j],
        c = Math.cos(t),
        s = Math.sin(t);
      const along = (x - p.x) * u + (z - p.z) * w,
        high = y - p.y;
      const delta = (c - 1) * along + s * high;
      x += delta * u;
      z += delta * w;
      y = p.y + c * high - s * along;
      const normal = nx * u + nz * w,
        offset = (c - 1) * normal + s * ny;
      nx += offset * u;
      nz += offset * w;
      ny = c * ny - s * normal;
    }
    b[index] = x;
    b[index + 1] = y;
    b[index + 2] = z;
    b[index + 3] = nx;
    b[index + 4] = ny;
    b[index + 5] = nz;
  }
  function model() {
    const body = S.Body.anatomy(),
      temp = [],
      attachments = [],
      faces = { skin: [], bone: [], deep: [], blood: [] };
    const found = new Set();
    for (const layer of [0, 1, 2, 3, 7]) {
      const { vertices: v, indices: f } = body.layers[layer],
        map = new Map();
      function copy(vi) {
        if (map.has(vi)) return map.get(vi);
        const i = vi * 12,
          n = temp.length / 12;
        const id = v[i + 10] & 4095,
          p = body.byId[id],
          group = p.group;
        const type =
          layer === 0
            ? 30
            : layer === 1
              ? group === 'tendon'
                ? 28
                : 29
              : layer === 2
                ? 3
                : layer === 3
                  ? 4
                  : 8;
        const colors = {
          30: 0xe4a383,
          28: 0xd1be9a,
          29: 0xb53b31,
          3: 0xf0dbb5,
          4: 0xe3b469,
          8: group === 'arteries' ? 0xef5640 : 0x4f8fda,
        };
        const x = v[i],
          y = v[i + 1],
          z = v[i + 2];
        temp.push(
          x,
          y,
          z,
          v[i + 3],
          v[i + 4],
          v[i + 5],
          layer === 7 ? Number(group === 'arteries') : x,
          y,
          z,
          colors[type],
          type * 4096 + id,
          0.25 + 0.75 * v[i + 11],
        );
        const link = bind(x, z, p.key, layer === 2);
        if (link) attachments.push([n * 12, link]);
        if (rigid.has(p.key)) found.add(p.key);
        map.set(vi, n);
        return n;
      }
      for (let j = 0; j < f.length; j += 3) {
        const i = f[j] * 12;
        if (v[i] < 0 || Math.min(v[i + 1], v[f[j + 1] * 12 + 1], v[f[j + 2] * 12 + 1]) > 0.165) continue;
        const a = copy(f[j]),
          b = copy(f[j + 1]),
          c = copy(f[j + 2]);
        if (layer === 0) faces.skin.push(a, b, c);
        else {
          faces.deep.push(a, b, c);
          if (layer === 2 || layer === 7) faces.blood.push(a, b, c);
          if (layer === 2) faces.bone.push(a, b, c);
        }
      }
    }
    if (found.size !== rigid.size) throw Error('Incomplete toe skeleton');
    const original = new Float32Array(temp),
      vertices = original.slice();
    const modes = {};
    for (const [k, list] of Object.entries(faces)) {
      modes[k] = {
        vertices,
        indices: new Uint32Array(list),
        triangles: list.length / 3,
        count: vertices.length / 12,
      };
    }
    return {
      frame(amount, key) {
        if (!Number.isFinite(amount) || !modes[key]) throw Error('Invalid foot state');
        for (const [index, link] of attachments) bend(original, vertices, index, link, clamp(amount));
        return { layer: modes[key], proximal: 0.147, plane: [0, 0, 0, 1] };
      },
      parts: found.size,
    };
  }
  S.MotorFoot = Object.freeze({ model, chains });
})(globalThis.HWMStudio);
