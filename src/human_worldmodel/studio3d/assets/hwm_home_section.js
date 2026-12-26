/* Anatomy in the apartment. Sides are anatomical: the atlas's +X is
 * subject left, +Z anterior. The actor faces -Z and uses +X on the right.
 * All layers therefore share one proper half-turn and a fixed hip height.
 * Display-only reference alignment. No image registration to an individual. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh;
  const clamp = (v, l, h) => Math.max(l, Math.min(h, v));
  const anchor = 0.921;
  const local = ([x, y, z]) => [-x, y - anchor, -z];
  function point(mat, xyz) {
    const [x, y, z] = local(xyz);
    return [0, 1, 2].map((i) => mat[12 + i] + x * mat[i] + y * mat[4 + i] + z * mat[8 + i]);
  }
  // Disjoint surfaces are shared with the flow explorer. Extend those
  // meshes with the colon, lungs and pulmonary tree of the overview atlas.
  let cache, fine;
  function anatomy(refined = false) {
    if (refined && fine) return fine;
    if (cache) return cache;
    const P = S.PathwayMesh;
    const groups = P.build().bins.slice();
    const atlas = S.Body.anatomy();
    const layers = P.build().studyLayers.slice();
    // Only the cutaway needs the duct. Do not add another insulin signal
    // or change the part ownership in the metabolic pathway explorer.
    groups[4] = [...groups[4], atlas.ranges.get('FJ2630')];
    layers[4] = P.surface(groups[4]);
    const add = (test) => {
      const parts = atlas.parts.filter(test);
      groups.push(parts);
      layers.push(P.surface(parts));
    };
    add((p) => p.group.startsWith('lung-'));
    add((p) => p.group === 'digestive' && /colon|rectum|appendix|ileocecal/i.test(p.name));
    // Peripheral branches belong to a different surface study from
    // the lobes. Show them in isolation so their endpoints cannot stick
    // out through a fitted, breathing lung.
    add(
      (p) => p.group === 'pulmonary' || p.group === 'pulmonary vein' || /trachea|main bronchus/i.test(p.name),
    );
    add((p) => ['pulmonary veins', 'pulmonary arteries', 'bronchi'].includes(p.group));
    cache = { groups, layers, bounds: layers.map(indexLayer) };
    return cache;
  }
  // Borrow only the two registered surfaces from the optional pancreas
  // study. PathwayMesh handles the same ID, pigment and AO conventions for
  // both resolutions. The atlas and the pathway keep their original data.
  async function refine() {
    if (fine) return fine;
    const P = S.Pancreas;
    const { byKey } = await P.native();
    if (fine) return fine;
    const { groups, layers, bounds } = anatomy();
    const detail = new Map();
    for (const { key } of groups[4]) {
      const { n, v, faces } = byKey.get(key);
      const xyz = new Float64Array(n * 3),
        normals = new Float32Array(n * 3),
        light = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        for (let a = 0; a < 3; a++) {
          xyz[3 * k + a] = v[8 * k + a] + P.center[a];
          normals[3 * k + a] = v[8 * k + a + 3];
        }
        light[k] = v[8 * k + 6];
      }
      detail.set(key, { xyz, normals, faces, light });
    }
    const mesh = S.PathwayMesh.surface(groups[4], detail);
    const data = { groups, layers: layers.slice(), bounds: bounds.slice() };
    data.layers[4] = mesh;
    data.bounds[4] = indexLayer(mesh);
    fine = data;
    return fine;
  }
  // Reconstruct a centre for each horizontal slice of FJ2563 from the
  // actual triangle intersections. Vertex averages would bias the axis
  // towards the many short edges at the cardia. The two spare channels
  // of the private upload store radial offsets in x and z. Leave the
  // shared pathway and stomach buffers unchanged.
  let lumen;
  function esophagus() {
    if (lumen) return lumen;
    const { bounds, layers } = anatomy();
    const id = S.Body.anatomy().ranges.get('FJ2563').id;
    const { lo, hi } = bounds[1].get(id);
    const top = hi[1],
      height = top - lo[1];
    const mesh = layers[1],
      { indices } = mesh;
    const v = mesh.vertices.slice();
    const count = 64;
    const extents = Array.from({ length: count + 1 }, () => [Infinity, -Infinity, Infinity, -Infinity]);
    for (let i = 0; i < indices.length; i += 3) {
      if (v[indices[i] * 12 + 10] % 4096 !== id) continue;
      for (let k = 0; k < 3; k++) {
        const a = indices[i + k] * 12,
          b = indices[i + ((k + 1) % 3)] * 12;
        const from = ((top - v[a + 1]) * count) / height,
          to = ((top - v[b + 1]) * count) / height;
        if (from === to) continue;
        for (
          let j = Math.max(0, Math.ceil(Math.min(from, to) - 1e-8));
          j <= Math.min(count, Math.max(from, to) + 1e-8);
          j++
        ) {
          const f = (j - from) / (to - from);
          const x = v[a] + f * (v[b] - v[a]),
            z = v[a + 2] + f * (v[b + 2] - v[a + 2]);
          const e = extents[j];
          e[0] = Math.min(e[0], x);
          e[1] = Math.max(e[1], x);
          e[2] = Math.min(e[2], z);
          e[3] = Math.max(e[3], z);
        }
      }
    }
    const rings = extents.map(([a, b, c, d]) => [(a + b) * 0.5, (c + d) * 0.5]);
    for (let i = 0; i < v.length; i += 12) {
      if (v[i + 10] % 4096 !== id) continue;
      const u = clamp(((top - v[i + 1]) * count) / height, 0, count);
      const j = Math.min(count - 1, Math.floor(u)),
        f = u - j;
      for (let k = 0; k < 2; k++) {
        v[i + 6 + 2 * k] = v[i + 2 * k] - ((1 - f) * rings[j][k] + f * rings[j + 1][k]);
      }
    }
    lumen = { ...mesh, vertices: v, rings, id, top, height };
    return lumen;
  }
  // Focus by depth and anatomy, with a muted scaffold for context.
  // In the urinary view the renal tree remains and portal branches recede.
  const sets = [
    [[0], [7, 1, 2, 3, 4, 5, 6, 8, 9, 10]],
    [[0], [7, 8, 10]],
    [[0], [7, 10, 11]],
    [[0], [1, 2, 3, 4, 9]],
    [[0], [7, 5, 6]],
    [[], [0]],
  ];
  // The heartbeat deforms kind 7, respiration moves kind 6. Split
  // contiguous runs by vertex kind, preserving every original index and
  // ID. The heart and static vasculature share one upload.
  function motionRanges({ vertices, indices }) {
    const fixed = [],
      mobile = [];
    let prev = -1;
    for (let k = 0; k < indices.length; k += 3) {
      const kind = Math.floor(vertices[indices[k] * 12 + 10] / 4096);
      const active = kind === 6 || kind === 7;
      const to = active ? mobile : fixed;
      if (prev !== active) to.push([k, 0]);
      to[to.length - 1][1] += 3;
      prev = active;
    }
    return [fixed, mobile];
  }
  // Keep the atlas IDs, including when PathwayMesh substitutes a denser
  // gastric or urinary surface. Only list parts with visible trunk vertices.
  function indexLayer(mesh) {
    const v = mesh.vertices,
      out = new Map();
    for (let i = 0; i < v.length; i += 12) {
      const id = v[i + 10] % 4096;
      let part = out.get(id);
      if (!part) {
        part = { id, code: v[i + 7], lo: [10, 10, 10], hi: [-10, -10, -10] };
        out.set(id, part);
      }
      for (let a = 0; a < 3; a++) {
        part.lo[a] = Math.min(part.lo[a], v[i + a]);
        part.hi[a] = Math.max(part.hi[a], v[i + a]);
      }
    }
    return out;
  }
  // Keep the hepatic and portal branches in All and Vessels. They sit
  // just under the lobes and otherwise appear detached in a chest cut.
  const omitPortal = (mode) => mode === 1 || mode === 4;
  function visible(mode, i, part) {
    if (!part) return false;
    if (i === 7 && omitPortal(mode) && part.code === 4) return false;
    const min = anchor + (i === 7 && mode === 1 ? 0.279 : -0.129);
    const max = anchor + (i === 7 && mode === 4 ? 0.28 : 0.557);
    return part.lo[1] <= max && part.hi[1] >= min;
  }
  const choices = new Map();
  function catalog(mode) {
    if (choices.has(mode)) return choices.get(mode);
    const { groups, bounds } = anatomy();
    const parts = sets[mode][1].map((i) => [
      i,
      groups[i].filter((p) => visible(mode, i, bounds[i].get(p.id))),
    ]);
    choices.set(mode, parts);
    return parts;
  }
  function center(mode, id, refined = false) {
    if (!id) return null;
    const { bounds } = anatomy(refined);
    for (const i of sets[mode][1]) {
      const span = bounds[i].get(id);
      if (visible(mode, i, span)) return local(span.lo.map((v, j) => (v + span.hi[j]) / 2));
    }
    return null;
  }
  // Normalize the cut against the visible system's reference extent in
  // the current camera direction. Leave a thin far edge at full depth.
  // The slider is dimensionless and does not assert a measured depth.
  const midY = anchor + 0.219;
  function plane(matrix, eye, mode, percent, only = 0, refined = false) {
    const focus = point(matrix, [0, midY, 0]);
    if (percent <= 0) return [...focus, 1];
    const normal = M.unit(M.sub(eye, focus));
    const component = (i) => matrix[i] * normal[0] + matrix[i + 1] * normal[1] + matrix[i + 2] * normal[2];
    const x = -component(0),
      y = component(4),
      z = -component(8);
    let near = -Infinity,
      far = Infinity;
    const { layers } = anatomy(refined);
    for (const i of sets[mode][1]) {
      const v = layers[i].vertices;
      const lo = anchor + (i === 7 && mode === 1 ? 0.279 : -0.129);
      const hi = anchor + (i === 7 && mode === 4 ? 0.28 : 0.557);
      for (let j = 0; j < v.length; j += 12) {
        if (
          v[j + 1] < lo ||
          v[j + 1] > hi ||
          (only && v[j + 10] % 4096 !== only) ||
          (i === 7 && omitPortal(mode) && v[j + 7] === 4)
        )
          continue;
        const d = v[j] * x + (v[j + 1] - midY) * y + v[j + 2] * z;
        near = Math.max(near, d);
        far = Math.min(far, d);
      }
    }
    return [...focus, near > far ? near - ((near - far) * 0.97 * percent) / 100 : 1];
  }
  // A camera-space opening removes only anatomy between the viewer and
  // the back of a selected torso structure. Coordinates are bottom-up UVs
  // like the atlas target. This is a viewing aid, not a physical section.
  const offsets = new WeakMap();
  function selectedOffsets(layer, id) {
    if (!offsets.has(layer)) offsets.set(layer, new Map());
    const table = offsets.get(layer);
    let a = table.get(id);
    if (!a) {
      const v = layer.vertices;
      const starts = [];
      for (let j = 0; j < v.length; j += 12) if (v[j + 10] % 4096 === id) starts.push(j);
      a = new Uint32Array(starts);
      table.set(id, a);
    }
    return a;
  }
  function aperture(matrix, view, section, width, height) {
    const { mode, selected, solo, opening, volume, pump, air } = section;
    if (!selected || solo || !(opening > 0) || mode >= 5 || section.gastric || section.swallow) return null;
    const { layers, bounds } = anatomy(section.refined);
    const i = sets[mode][1].find((k) => visible(mode, k, bounds[k].get(selected)));
    if (i === undefined) return null;
    const starts = selectedOffsets(layers[i], selected);
    // Use the same deformers as the rasterizers. Read only the selected
    // structure and ignore hidden shell vertices in the bladder model.
    const P = S.PathwayMesh;
    const v =
      i === 6 ? P.rig.deform(layers[i], P.pose(volume, omitPortal(mode))).vertices : layers[i].vertices;
    const at = point(matrix, [0, midY, 0]);
    const f = M.unit(M.sub(view.eye, at));
    const vp = S.Math.Mat4.multiply(view.vp, matrix);
    const lo = i === 7 && mode === 1 ? 0.279 : -0.129;
    const hi = i === 7 && mode === 4 ? 0.28 : 0.557;
    const points = new Float64Array(starts.length * 2);
    const p = [];
    const axis = (k) => matrix[k] * f[0] + matrix[k + 1] * f[1] + matrix[k + 2] * f[2];
    const dx = axis(0),
      dy = axis(4),
      dz = axis(8);
    let n = 0,
      rear = Infinity;
    for (const j of starts) {
      S.Body.pose(v[j], v[j + 1], v[j + 2], Math.floor(v[j + 10] / 4096), pump, air, p);
      const x = -p[0],
        y = p[1] - anchor,
        z = -p[2];
      if (y < lo || y > hi) continue;
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (!(w > 1e-6)) continue;
      points[n++] = 0.5 * width * (1 + (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w);
      points[n++] = 0.5 * height * (1 + (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w);
      rear = Math.min(rear, x * dx + (y + anchor - midY) * dy + z * dz);
    }
    if (!n) return null;
    return ellipse(points, n, width, height, rear, opening);
  }
  // Fit the axes to the screen projection, then expand to contain every
  // projected vertex. Boundaries remain stable for nearly circular parts
  // and usable for very narrow ducts, regardless of render resolution.
  function ellipse(points, n, width, height, rear, opening) {
    let mx = 0,
      my = 0;
    for (let k = 0; k < n; k += 2) {
      mx += points[k];
      my += points[k + 1];
    }
    mx *= 2 / n;
    my *= 2 / n;
    let xx = 0,
      xy = 0,
      yy = 0;
    for (let k = 0; k < n; k += 2) {
      const x = points[k] - mx,
        y = points[k + 1] - my;
      xx += x * x;
      xy += x * y;
      yy += y * y;
    }
    const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    let left = Infinity,
      right = -Infinity,
      bottom = Infinity,
      top = -Infinity;
    for (let k = 0; k < n; k += 2) {
      const x = points[k],
        y = points[k + 1],
        u = c * x + s * y,
        v = c * y - s * x;
      left = Math.min(left, u);
      right = Math.max(right, u);
      bottom = Math.min(bottom, v);
      top = Math.max(top, v);
    }
    const u = 0.5 * (left + right),
      v = 0.5 * (bottom + top);
    const gutter = 0.015 * Math.min(width, height);
    let a = 0.5 * (right - left) + gutter,
      b = 0.5 * (top - bottom) + gutter;
    let r2 = 1;
    for (let k = 0; k < n; k += 2) {
      const x = points[k],
        y = points[k + 1];
      const du = (c * x + s * y - u) / a,
        dv = (c * y - s * x - v) / b;
      r2 = Math.max(r2, du * du + dv * dv);
    }
    const size = 1.075 * Math.sqrt(r2) * clamp(opening, 1, 100) * 0.01;
    a *= size;
    b *= size;
    return {
      frame: [(c * u - s * v) / width, (s * u + c * v) / height, rear - 0.002, 1],
      axes: [(c * width) / a, (s * height) / a, (-s * width) / b, (c * height) / b],
    };
  }
  function indices(patches, accept = (p) => p.section) {
    return M.ranges(patches, accept);
  }
  function focus(s) {
    const mode = s.section.mode;
    const posed = S.HomeActor.floorPose(s);
    const {
      center: [x, z],
      angle,
    } = posed;
    if (s.section.rig && S.HomeLimbs.active(s.section)) {
      const pivot = S.HomeLimbs.pivot(s.section);
      // Keep both feet in a stable frame around the crank. The midpoint
      // of a pair of knees can be inside the bike's stationary frame.
      if (!s.section.solo && s.strideStudy) {
        // Follow the pelvis along the route. Centring the camera on the
        // swinging knee makes the room lurch back at every step.
        pivot.splice(0, 3, x, mode === 7 ? 0.544 : 0.978, z);
      } else if (!s.section.solo && s.action?.id === 'bike' && mode !== 6) {
        pivot.splice(
          0,
          3,
          x + (s.section.side === 2 ? 0.153 : -0.153),
          mode === 7 ? 0.754 : 1.032,
          z - 0.213,
        );
      } else if (!s.section.solo && mode === 5 && (s.action?.id === 'sink' || s.action?.id === 'basin')) {
        pivot.splice(0, 3, x, 0.837, z);
      }
      return { pivot, angle, bed: false };
    }
    const y =
      mode === 3 && s.action?.id === 'table' ? 0.256 : [0.328, 0.398, 0.275, 0.156, 0.101, 0.235][mode];
    const aim = s.section.gastric
      ? [-0.044, 0.249, -0.05]
      : s.section.intake
        ? [0, 0.183, 0]
        : s.section.swallow
          ? [-0.021, 0.365, -0.028]
          : ((s.section.solo || s.section.framed) && center(mode, s.section.selected, s.section.refined)) || [
              0,
              y,
              0,
            ];
    if (s.action?.kind === 'asleep' && !s.action.transfer)
      return { pivot: [x - aim[0], 0.85 - aim[2], z - aim[1]], angle: 0, bed: true };
    const { torso, turn, bend, lean } = S.HomeActor.trunk(s, posed);
    const local = M.add(torso, M.apply(aim, M.basis(turn, bend, -lean)));
    return { pivot: M.add([x, 0, z], M.apply(local, M.basis(-angle, 0, 0))), angle, bed: false };
  }
  // Follow the skull as the torso bends, without rotating the horizon
  // with each nod. In bed the face points up, toward the head of the bed.
  function face(s) {
    const posed = S.HomeActor.floorPose(s);
    const {
      center: [x, z],
      angle,
    } = posed;
    if (s.action?.kind === 'asleep' && !s.action.transfer) {
      const rise = S.HomeAvatar.shirt(false).height(s.motion?.volume || 0) * 0.00076;
      return { pivot: [x, 0.951 + rise, z - (s.portrait.shirt ? 0.32 : 0.643)], angle: 0, bed: true };
    }
    if (s.portrait.snack) {
      const dish = S.HomeKitchen.describe(s.action);
      if (dish?.frame) {
        const { hips, lean } = S.HomeActor.trunk(s, posed, dish);
        const { grip } = S.HomeActor.mealPose(dish, lean);
        // The axis retracts as the bite crosses the lips. Keep the
        // middle of the remaining disk in frame through every tilt.
        const zc = (dish.cut.contact.hi - 1) * 0.01825;
        const aim = M.apply([-0.6 * zc, 0, 0.8 * zc], dish.axes);
        const local = M.add(M.add(grip, [0, hips, 0]), aim);
        return { pivot: M.add([x, 0, z], M.apply(local, M.basis(-angle, 0, 0))), angle, bed: false };
      }
    }
    const { core, torso, turn, bend, lean } = S.HomeActor.trunk(s, posed);
    const skull = posed.chair?.skull || core?.neck?.tip || [0, 0.684, -0.022];
    const target = s.wrist
      ? [-0.023, 0.382, -0.086]
      : s.portrait.shirt
        ? [0, 0.317, 0]
        : M.add(
            skull,
            s.portrait.forehead
              ? [0, 0.018, -0.086]
              : s.portrait.eye
                ? [0.0313 * clamp((s.portrait.zoom - 1.08) / 0.72, 0, 1), -0.0015, -0.089]
                : [0, -0.02, -0.052],
          );
    const local = M.add(torso, M.apply(target, M.basis(turn, bend, -lean)));
    return { pivot: M.add([x, 0, z], M.apply(local, M.basis(-angle, 0, 0))), angle, bed: false };
  }
  function framing(s) {
    if (s.stance) return { bearing: 0.555, preferred: 0.134, span: 2.18, width: 1.086, radius: 2.82 };
    const id = s.action?.id;
    if (s.wrist) return { bearing: -0.72, preferred: 0.17, span: 1.052, width: 0.788, radius: 1.34 };
    if (s.portrait?.snack)
      return { bearing: -1.979, preferred: 0.378, span: 0.101, width: 0.118, radius: 0.59 };
    if (s.portrait?.air)
      return {
        bearing: { sink: 1.12, basin: -1.12, desk: -0.96, table: 0.91 }[id] ?? 1.035,
        preferred: id === 'bike' ? -0.209 : 0.065,
        span: 0.552,
        width: 0.508,
        radius: 0.998,
      };
    if (s.portrait?.forehead)
      return { bearing: 0.2, preferred: 0.09, span: 0.134, width: 0.179, radius: 0.54 };
    if (s.portrait?.eye) return { bearing: 0, preferred: 0, span: 0.071, width: 0.121, radius: 0.493 };
    if (s.portrait?.shirt) {
      return {
        bearing: 0.168,
        preferred: id === 'bike' ? 0.106 - 0.285 * Math.cos(s.portrait.azimuth) : 0.132,
        span: 0.913,
        width: 0.72,
        radius: 1.48,
      };
    }
    if (s.portrait) {
      return {
        bearing: { sink: 1.12, basin: -1.12, desk: -0.846, table: 0.633 }[id] ?? 0.469,
        preferred: id === 'bike' ? -0.219 : 0.043,
        span: 0.427,
        width: 0.312,
        radius: 0.881,
      };
    }
    const { mode, side, solo, selected, zoom, rig } = s.section;
    const low = id === 'table' || id === 'desk';
    const sink = id === 'sink' || id === 'basin';
    const radius = clamp(1.62 / Math.sqrt(zoom), 1.14, 2.08);
    if (s.section.swallow) return { bearing: -0.409, preferred: 0.312, span: 0.433, width: 0.294, radius };
    if (s.section.gastric)
      return {
        bearing: 0.077,
        preferred: s.section.gastric.wall ? 0.694 : 0.391,
        span: 0.211,
        width: 0.202,
        radius,
      };
    if (s.section.intake)
      return {
        bearing: low ? -0.41 : 0.137,
        preferred: low ? 0.324 : 0.205,
        span: 0.68,
        width: 0.49,
        radius,
      };
    const preferred = low ? 0.34 : 0.142;
    if (s.section.framed && selected && mode < 5 && !solo) {
      const { bounds } = anatomy(s.section.refined);
      const i = sets[mode][1].find((k) => visible(mode, k, bounds[k].get(selected)));
      if (i !== undefined) {
        // Fit the reference diagonal and an apron of nearby anatomy.
        // The room camera still tests every ray against walls and props.
        const { lo, hi } = bounds[i].get(selected);
        const size = clamp(Math.hypot(...M.sub(hi, lo)) * 1.48, 0.133, 0.55);
        return {
          bearing: sink && mode === 4 ? Math.PI + 0.19 : 0.126,
          preferred,
          span: size,
          width: size,
          radius: Math.min(radius, 1.04),
        };
      }
    }
    if (!rig || !S.HomeLimbs.active(s.section)) {
      if (mode === 4 && id === 'sofa') {
        // Sight between the resting forearms. In the oblique trunk view
        // one palm can cover the filling surface on the same minute.
        return { bearing: 0, preferred: 0.31, span: 0.531, width: 0.517, radius };
      }
      // At the sink the working hand and counter cover the pelvis.
      // Start the renal study from the back and keep orbit free.
      return {
        bearing: sink && mode === 4 ? Math.PI + 0.19 : 0.126,
        preferred,
        span: mode === 3 && low ? 0.782 : [1.074, 0.544, 0.763, 0.573, 0.531, 0.772][mode],
        width: 0.517,
        radius,
      };
    }
    let bearing = low ? 0.44 : 0.194;
    if (sink && mode === 5) bearing = 1.986;
    if (side) bearing = side === 1 ? -1.079 : 1.079;
    if (s.strideStudy) bearing = [-1.184, -1.321, 1.321][side];
    if (id === 'bike') bearing = [-1.047, -1.285, 1.285][side];
    let span = [1.943, 0.813, 1.12][mode - 5];
    let width = side ? 0.51 : mode === 7 ? 0.634 : 0.881;
    if (s.strideStudy && mode === 7) {
      span = 1.229;
      width = 1.17;
    }
    if (solo) {
      const part = S.Body.anatomy().byId[selected];
      span = clamp(part.bounds.maxExtent * 2.1 + 0.111, 0.304, 1.2);
      width = 0.307;
    }
    return {
      bearing,
      preferred: mode === 6 && low ? 0.57 : preferred,
      span,
      width,
      radius: mode === 5 && !solo ? 2.16 : radius,
    };
  }
  // Never move the controller to get a better angle. Move the inspection
  // camera along its ray toward the actor; if blocked, test nearby rays.
  function camera(s, aspect, h, sweep, routeCamera) {
    if (s.wrist && !s.wrist.wide) return S.HomeWatchRig.camera(s, aspect, h);
    const faceView = !!s.portrait;
    const { pivot, angle, bed } = s.stance
      ? { pivot: [s.p[0], 0.934, s.p[1]], angle: s.heading, bed: false }
      : faceView
        ? face(s)
        : focus(s);
    const { azimuth, tilt, zoom, frame } = s.stance || s.portrait || s.section;
    const { bearing, preferred, span, width, radius } = framing(s);
    const path = s.strideStudy && !s.section?.solo && routeCamera?.(s.guide, pivot[1], bearing);
    const reach = path ? Math.hypot(...path) : radius;
    const lying = s.action?.transfer ? S.HomeBed.frame(s.action, s.heading).recline : 0;
    const yaw =
      azimuth +
      (path
        ? Math.atan2(path[0], -path[2])
        : angle + (bed ? Math.PI + 0.21 : bearing + (0.21 - bearing) * lying));
    const elevation = path
      ? Math.atan2(path[1], Math.hypot(path[0], path[2]))
      : bed
        ? 1.28
        : preferred + (1.28 - preferred) * lying;
    const test = (a, t) => {
      const el = clamp(elevation + tilt + t, bed ? 0.54 : -0.609, 1.484);
      const len = Math.cos(el) * reach;
      const ray = [
        len * Math.sin(yaw + a),
        clamp(reach * Math.sin(el), 0.368 - pivot[1], 2.58 - pivot[1]),
        -len * Math.cos(yaw + a),
      ];
      const u = sweep(pivot, ray, 0.036);
      return { eye: M.add(pivot, M.scale(ray, u)), distance: u * Math.hypot(...ray) };
    };
    let best = test(0, 0);
    const target = s.stance
      ? 2.32
      : path
        ? Math.min(reach * 0.6, 0.52)
        : faceView && !s.portrait.shirt
          ? 0.483
          : Math.min(1.22, Math.max(0.71, span / zoom));
    if (best.distance < target) {
      let score = best.distance;
      search: for (let i = 1; i <= 15; i++) {
        const step = (i * Math.PI) / 15;
        for (const [yawOffset, rise] of [
          [step, 0],
          [-step, 0],
          [0, step],
          [step, 0.314],
          [-step, 0.314],
        ]) {
          const shot = test(yawOffset, rise);
          const merit = shot.distance - step * 0.042;
          if (merit > score) {
            best = shot;
            score = merit;
            if (score >= target) break search;
          }
        }
      }
    }
    // A padded sofa or desktop bound can contain the pivot. A shorter
    // elevated view can still see the seated figure inside that bound.
    if (best.distance < (faceView && !s.portrait.shirt ? 0.306 : 0.448)) {
      const ray = [0.26 * Math.sin(yaw), 0.592, -0.26 * Math.cos(yaw)];
      best = { eye: M.add(pivot, ray), distance: Math.hypot(...ray) };
    }
    const { top = 0, bottom = 0, left = 0, right = 0 } = frame || {};
    const w = h * aspect;
    const high = Math.max(h * 0.28, h - top - bottom),
      wide = Math.max(w * 0.37, w - left - right);
    const extent = (Math.max(span / high, width / wide) * h) / zoom;
    const fov = clamp(
      2 * Math.atan(extent / (2 * best.distance)),
      s.portrait?.eye || s.portrait?.snack || s.section?.framed ? 0.068 : 0.174,
      1.883,
    );
    const shift = [(right - left) / w, (top - bottom) / h];
    if (path) {
      const fit = S.HomeRouteCamera.aperture(
        pivot,
        best.eye,
        s.heading,
        high,
        wide,
        h,
        zoom,
        s.section.mode === 5,
      );
      shift[1] += fit.vertical;
      return {
        ...best,
        target: pivot,
        pivot,
        body: true,
        settling: false,
        detail: true,
        fov: fit.fov,
        shift,
      };
    }
    return { ...best, target: pivot, pivot, body: true, settling: false, detail: true, fov, shift };
  }
  function sample(data, at, breath, beats) {
    // Use the actual progress of this breath, including a manually held
    // phase. The overview lobes have a limited visual excursion.
    const air = 1 - Math.sqrt(clamp(data.tidal[at] / 2500, 0, 1)) * clamp(breath.fraction, 0, 1);
    return { air, pump: S.Body.wave(beats) };
  }
  S.HomeSection = Object.freeze({
    anchor,
    point,
    local,
    anatomy,
    refine,
    detailed: () => !!fine,
    esophagus,
    sets,
    plane,
    aperture,
    catalog,
    center,
    indices,
    focus,
    camera,
    sample,
    omitPortal,
    motionRanges,
  });
})(globalThis);
