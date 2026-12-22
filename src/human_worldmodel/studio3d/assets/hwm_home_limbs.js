/* Connect real atlas surfaces to the clothed avatar's joint centres.
 * Frames come from the same capsules that cast contact shadows in the room.
 * The lengths and transverse fit are for display, never a subject measurement. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh;
  const { add, sub, scale, unit, cross } = M;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const length = (a) => Math.hypot(...a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, w) => add(scale(a, 1 - w), scale(b, w));
  function smooth(a, b, x) {
    const u = clamp((x - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u);
  }
  // Each pair is (anatomical left, anatomical right). Even links always go
  // on the actor's -X side, the reference atlas's +X side.
  const capsule = [6, 7, 8, 9, 2, 3, 10, 11];
  const sites = [
    ['shoulder', 'elbow'],
    ['elbow', 'wrist'],
    ['hip', 'knee'],
    ['knee', 'ankle'],
  ];
  function reference(link) {
    const side = link % 2 ? -1 : 1;
    return sites[link >> 1].map((name) => {
      const [x, y, z] = S.GaitRig.lengths[name];
      return [side * x, y, z];
    });
  }
  function angle(a, b) {
    // Flexion is zero for a straight pair of segments.
    return (Math.atan2(length(cross(a, b)), dot(a, b)) * 180) / Math.PI;
  }
  // Parallel transport the mediolateral axis from the dependent position.
  // Avoid the sign flip of a hinge estimated from two almost straight links.
  function frame(v, right, down) {
    const dir = unit(v);
    const k = cross(down, dir);
    const cosine = dot(down, dir);
    const transported =
      cosine < -0.9999
        ? right
        : add(add(right, cross(k, right)), scale(cross(k, cross(k, right)), 1 / (1 + cosine)));
    const z = unit(cross(transported, dir));
    return [unit(cross(dir, z)), dir, z];
  }
  function align(source, dest, span, a, b) {
    // Column-major affine map from atlas coordinates directly into the room.
    const col = (i) =>
      add(
        add(scale(dest[0], source[0][i] * span[0]), scale(dest[1], source[1][i] * span[1])),
        scale(dest[2], source[2][i] * span[2]),
      );
    const x = col(0),
      y = col(1),
      z = col(2);
    const o = sub(b, add(scale(x, a[0]), add(scale(y, a[1]), scale(z, a[2]))));
    return [...x, 0, ...y, 0, ...z, 0, ...o, 1];
  }
  const axis = (m, j) => [m[j * 4], m[j * 4 + 1], m[j * 4 + 2]];
  const atlasRight = [-1, 0, 0],
    atlasDown = [0, -1, 0];
  function solve(occlusion, torso, heading) {
    const links = [];
    for (const n of capsule) {
      const k = n * 8;
      if (!occlusion[k + 3] || !occlusion[k + 7]) return null;
      const a = Array.from(occlusion.subarray(k, k + 3));
      const b = Array.from(occlusion.subarray(k + 4, k + 7));
      const v = sub(b, a);
      if (length(v) < 0.001) return null;
      links.push({ a, b, v });
    }
    const matrices = new Float32Array(11 * 16);
    const right = [Math.cos(heading), 0, Math.sin(heading)];
    for (let i = 0; i < links.length; i++) {
      const { a, v } = links[i];
      const [u, w] = reference(i),
        r = sub(w, u);
      const src = frame(r, atlasRight, atlasDown);
      const dst = i < 4 ? frame(v, axis(torso, 0), scale(axis(torso, 1), -1)) : frame(v, right, atlasDown);
      const scaleAcross = i < 4 ? 0.94 : 0.96;
      matrices.set(align(src, dst, [scaleAcross, length(v) / length(r), scaleAcross], u, a), 16 * i);
    }
    const bends = [];
    for (const i of [0, 1, 4, 5]) bends.push(angle(links[i].v, links[i + 2].v));
    // Follow the flexion bisector. Keep the patella close to the joint
    // as the femur turns away from the reference standing position.
    for (const i of [4, 5]) {
      const k = reference(i)[1];
      const straight = add(unit(sub(k, reference(i)[0])), unit(sub(reference(i + 2)[1], k)));
      const bisect = add(unit(links[i].v), unit(links[i + 2].v));
      const dst = frame(bisect, right, atlasDown);
      const centre = add(links[i].b, scale(dst[2], -0.013 * Math.sin((bends[i - 2] * Math.PI) / 360)));
      matrices.set(
        align(frame(straight, atlasRight, atlasDown), dst, [0.96, 1, 0.96], k, centre),
        16 * (i + 4),
      );
    }
    // Align shoulder and hip centres together. The reference torso is
    // longer than the avatar's, so translating it at the waist alone
    // leaves visible gaps between the sockets and the long bones.
    const hip = mix(links[4].a, links[5].a, 0.5);
    const shoulder = mix(links[0].a, links[1].a, 0.5);
    const origin = mix(reference(4)[0], reference(5)[0], 0.5);
    const top = mix(reference(0)[0], reference(1)[0], 0.5);
    const upright = (x, y) => {
      const up = unit(y),
        back = unit(cross(x, up));
      return [cross(up, back), up, back];
    };
    const source = upright(atlasRight, sub(top, origin));
    const dest = upright(sub(links[1].a, links[0].a), sub(shoulder, hip));
    const width = length(sub(links[1].a, links[0].a)) / (2 * S.GaitRig.lengths.shoulder[0]);
    const height = length(sub(shoulder, hip)) / length(sub(top, origin));
    matrices.set(align(source, dest, [width, height, 1], origin, hip), 160);
    return { matrices, links, bends };
  }
  // Layer 12 is arm bone, 13 leg bone, 14 arm muscle, 15 leg muscle.
  // Keep the original Body IDs and never modify a shared atlas buffer.
  function classify(p) {
    const name = p.name.toLowerCase();
    if (p.group === 'arm bones' && /humerus|radius|ulna|scapula|clavicle/.test(name)) return 12;
    if (p.group === 'leg bones' && /femur|fibula|patella|tibia/.test(name)) return 13;
    if (['deltoids', 'upper arm'].includes(p.group)) return 14;
    if (['calf', 'quadriceps', 'hamstrings'].includes(p.group)) return 15;
    if (p.group !== 'muscle') return null;
    if (
      /carpi|brachiali|anconeus|brachioradialis|coracobrachialis|digitorum (superficialis|profundus)|pollicis longus|palmaris longus|pronator|supinator|extensor (indicis|digiti minimi|digitorum$)/.test(
        name,
      )
    )
      return 14;
    if (
      /adductor (magnus|brevis|longus)|tibialis|hallucis longus|fibularis|digitorum longus|gracilis|plantaris|popliteus|sartorius|soleus/.test(
        name,
      )
    )
      return 15;
    return null;
  }
  const sideOf = (p) => (p.bounds.center[0] > 0 ? 0 : 1);
  // Shaft surfaces stay rigid along the joint line. A thin blend region on
  // the soft surfaces lets insertions follow a bending elbow or knee.
  function binding(p, layer, x, y) {
    const side = sideOf(p);
    if (layer === 12) {
      const i = /scapula|clavicle/i.test(p.name) ? 10 : side + (/humerus/i.test(p.name) ? 0 : 2);
      return [i, i, 0];
    }
    if (layer === 13) {
      const i = side + (/femur/i.test(p.name) ? 4 : /patella/i.test(p.name) ? 8 : 6);
      return [i, i, 0];
    }
    if (layer === 14 && y > 1.24) {
      const w = smooth(1.253, 1.413, y) * (1 - smooth(0.12, 0.205, Math.abs(x)));
      return [side, 10, w];
    }
    if (layer === 14) return [side, side + 2, 1 - smooth(1.078, 1.17, y)];
    // Wrap the distal quadriceps around the kneecap. A direct femur
    // to tibia blend takes a shortcut behind it at deep flexion.
    if (p.group === 'quadriceps') {
      const knee = S.GaitRig.lengths.knee[1];
      if (y >= knee) return [side + 8, side + 4, smooth(knee + 0.018, knee + 0.125, y)];
      return [side + 6, side + 8, smooth(knee - 0.064, knee - 0.012, y)];
    }
    return [side + 4, side + 6, 1 - smooth(0.389, 0.511, y)];
  }
  const pools = new Map();
  function entries(layer) {
    if (!pools.has(layer)) {
      const groups = S.Body.anatomy()
        .parts.filter((p) => classify(p) === layer)
        .sort((a, b) => sideOf(a) - sideOf(b));
      const mesh = S.PathwayMesh.surface(groups),
        v = mesh.vertices;
      const split = groups.filter((p) => sideOf(p) === 0).reduce((n, p) => n + 3 * p.m, 0);
      const ranges = new Map();
      let i = 0;
      for (const p of groups) {
        ranges.set(p.id, [i, i + 12 * p.n]);
        for (let j = 0; j < p.n; j++, i += 12) {
          v.set(binding(p, layer, v[i], v[i + 1]), i + 6);
        }
      }
      pools.set(layer, { groups, mesh, split, ranges });
    }
    return pools.get(layer);
  }
  function indices(layer, side) {
    const { mesh, split } = entries(layer);
    return side === 1
      ? [0, split]
      : side === 2
        ? [split, mesh.indices.length - split]
        : [0, mesh.indices.length];
  }
  function active(s) {
    return s.mode === 5 ? s.extended : s.mode >= 6;
  }
  function layers(s) {
    if (s.mode === 5) return s.extended ? [0, 12, 13] : [0];
    const k = s.mode === 6 ? 12 : 13;
    return s.muscle ? [k, k + 2] : [k];
  }
  function catalog(s) {
    if (!active(s)) return S.HomeSection.catalog(s.mode);
    return layers(s).map((i) =>
      i === 0
        ? S.HomeSection.catalog(5)[0]
        : [i, entries(i).groups.filter((p) => !s.side || s.mode === 5 || sideOf(p) === s.side - 1)],
    );
  }
  function receiver(patches) {
    // Torso, full body, both upper limbs, left and right upper limb, etc.
    return [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) =>
      S.HomeSection.indices(patches, (p) => {
        if (k === 0) return p.section;
        if (k === 8) return p.section && !p.limb;
        if (k === 1) return p.section || p.limb;
        const arm = k < 5,
          side = (k - 2) % 3;
        const index = p.limb - (arm ? 0 : 2);
        return side ? index === side : index === 1 || index === 2;
      }),
    );
  }
  function blocks(geometry, s) {
    if (!geometry.rig || !active(s)) return geometry.blocks;
    return geometry.parts[s.mode === 5 ? 1 : (s.mode === 6 ? 2 : 5) + s.side];
  }
  function transform(pose, i, v) {
    const m = pose.matrices,
      j = 16 * i;
    return [0, 1, 2].map((k) => m[j + 12 + k] + m[j + k] * v[0] + m[j + 4 + k] * v[1] + m[j + 8 + k] * v[2]);
  }
  function vertex(pose, v, j) {
    const p = [v[j], v[j + 1], v[j + 2]];
    const a = transform(pose, v[j + 6], p);
    return v[j + 8] ? mix(a, transform(pose, v[j + 7], p), v[j + 8]) : a;
  }
  function pivot(s) {
    const { rig, mode, side, solo, selected } = s;
    if (solo && selected) {
      const p = S.Body.anatomy().byId[selected],
        k = classify(p);
      if (k === null) return transform(rig, 10, p.bounds.center);
      const { mesh, ranges } = entries(k),
        v = mesh.vertices;
      const [start, end] = ranges.get(selected);
      let sum = [0, 0, 0];
      for (let i = start; i < end; i += 12) sum = add(sum, vertex(rig, v, i));
      return scale(sum, 12 / (end - start));
    }
    const points = [];
    for (const [i, row] of rig.links.entries()) {
      if ((mode === 6 && i >= 4) || (mode === 7 && i < 4)) continue;
      if (mode !== 5 && side && side !== (i % 2) + 1) continue;
      points.push(row.a, row.b);
    }
    return [0, 1, 2].map((k) => {
      const a = points.map((p) => p[k]);
      return (Math.min(...a) + Math.max(...a)) / 2;
    });
  }
  function plane(s, eye) {
    const f = pivot(s);
    if (!s.peel) return [...f, 2];
    const dir = unit(sub(eye, f));
    const m = s.rig.matrices;
    // Project each affine link to one scalar depth row. Evaluate the same
    // blend weights as the vertex shader without allocating posed meshes.
    const rows = Array.from({ length: 11 }, (_, i) => [0, 1, 2, 3].map((j) => dot(dir, axis(m, 4 * i + j))));
    const off = dot(dir, f);
    let near = -Infinity,
      far = Infinity;
    for (const k of layers(s)) {
      const v = (k === 0 ? S.HomeSection.anatomy().layers[0] : entries(k).mesh).vertices;
      const depth = (row, j) => row[0] * v[j] + row[1] * v[j + 1] + row[2] * v[j + 2] + row[3] - off;
      for (let i = 0; i < v.length; i += 12) {
        if (s.solo && s.selected !== v[i + 10] % 4096) continue;
        let z;
        if (k === 0) {
          const y = v[i + 1] - S.HomeSection.anchor;
          if (y < -0.129 || y > 0.557) continue;
          z = depth(rows[10], i);
        } else {
          if (s.mode !== 5 && s.side && s.side !== (v[i] > 0 ? 1 : 2)) continue;
          const a = depth(rows[v[i + 6]], i),
            b = depth(rows[v[i + 7]], i);
          z = a + v[i + 8] * (b - a);
        }
        near = Math.max(near, z);
        far = Math.min(far, z);
      }
    }
    return [...f, near > far ? near - (near - far) * 0.0097 * s.peel : 2];
  }
  S.HomeLimbs = Object.freeze({
    reference,
    angle,
    solve,
    classify,
    binding,
    entries,
    indices,
    active,
    layers,
    catalog,
    receiver,
    blocks,
    transform,
    vertex,
    pivot,
    plane,
  });
})(globalThis);
