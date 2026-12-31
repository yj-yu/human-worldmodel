/* Dual-quaternion rig for the reference anatomy. Units are metres. +X
 * is anatomical left, +Y superior, +Z anterior. The scan geometry is
 * immutable. Each binding is cached independently for both resolutions. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const deg = Math.PI / 180;
  const lengths = Object.freeze({
    hip: [0.087, 0.889, -0.0115],
    knee: [0.073, 0.452, -0.01],
    ankle: [0.071, 0.077, -0.015],
    ball: [0.118, 0.026, 0.082],
    shoulder: [0.165, 1.393, -0.013],
    elbow: [0.207, 1.12, -0.023],
    wrist: [0.251, 0.88, 0.023],
  });
  const pelvis = [0, 0.889, -0.0115],
    spine = [0, 1.105, -0.032],
    neck = [0, 1.488, -0.033];
  const parts = ['FJ1439', 'FJ1442', 'FJ1433', 'FJ1397', 'FJ1436', 'FJ1394'].flatMap((k) => [k, k + 'M']);
  // The walkway recorded only the right leg, including four extra sites.
  const sites = parts.concat(['FJ1437', 'FJ1443', 'FJ1418', 'FJ1419']);
  const channels = (keys = parts) => keys.map((k) => S.Body.anatomy().ranges.get(k));
  const sidePoint = (key, side) => {
    const [x, y, z] = lengths[key];
    return [side * x, y, z];
  };
  const signs = [-1, 1],
    sideName = (s) => (s < 0 ? 'R' : 'L');
  // 0 pelvis, 1 thorax, 2 head. Six limb segments on each side,
  // followed by the two patellae (15 and 16).
  const jointCount = 17,
    first = (s) => (s < 0 ? 3 : 9),
    kneecap = (s) => (s < 0 ? 15 : 16);
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, t) => [a[0] * t, a[1] * t, a[2] * t];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => Math.sqrt(dot(a, a));
  const unit = (a) => mul(a, 1 / (norm(a) || 1));
  const mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
  const clip = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (lo, hi, x) => {
    const t = clip((x - lo) / (hi - lo), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const qmul = ([x, y, z, w], [a, b, c, d]) => [
    w * a + x * d + y * c - z * b,
    w * b + y * d + z * a - x * c,
    w * c + z * d + x * b - y * a,
    w * d - x * a - y * b - z * c,
  ];
  const qnorm = (q) => {
    const d = Math.hypot(...q) || 1;
    return q.map((x) => x / d);
  };
  const qx = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
  const qy = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
  const qz = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
  const turn = (q, p) => add(p, mul(cross(q, add(cross(q, p), mul(p, q[3]))), 2));
  const swing = (a, b) => qnorm([...cross(a, b), norm(a) * norm(b) + dot(a, b)]);
  const orient = (yaw, pitch, roll) => qmul(qy(yaw * deg), qmul(qx(pitch * deg), qz(roll * deg)));
  // Unit dual quaternion rotating a bind-space pivot into a new position.
  function transform(q, from, to) {
    const t = sub(to, turn(q, from));
    return [...q, ...qmul([...mul(t, 0.5), 0], q)];
  }
  function blend(a, b, t) {
    let q = a.map((v, i) => v * (1 - t) + t * b[i]);
    const inv = 1 / Math.hypot(q[0], q[1], q[2], q[3]);
    q = q.map((x) => x * inv);
    return q;
  }
  function point(q, p) {
    const [x, y, z, w, u, v, b, d] = q;
    const t = mul(add(sub(mul([u, v, b], w), mul([x, y, z], d)), cross(q, [u, v, b])), 2);
    return add(turn(q, p), t);
  }
  function loop(n, count = 100) {
    return ((n % count) + count) % count;
  }
  function at(series, percent) {
    const p = (loop(percent) * series.length) / 100;
    const i = Math.floor(p),
      a = series[i],
      b = series[(i + 1) % series.length];
    return a + (b - a) * (p - i);
  }
  function channelInfo() {
    const byId = new Int8Array(4096).fill(-1);
    channels(sites).forEach((part, i) => {
      byId[part.id] = i;
    });
    return byId;
  }

  // Bones use a rigid transform. Soft tissues spanning a joint can
  // interpolate between adjacent transforms. The upper extremities hang
  // beside the trunk in this scan, just outside the iliac crest.
  function rigid(part) {
    // The bladder and outlet travel with the pelvic frame. A mobile
    // dome must never borrow the thigh's rotation during a stride.
    if (part.key === 'FJ3149' || part.key === 'FJ3148') return 0;
    if (part.layer !== 2) return -1;
    const name = part.name.toLowerCase(),
      [x, y] = part.bounds.center;
    const side = x < 0 ? -1 : 1,
      id = first(side);
    if (/tendon|ligament|tract|membrane|retinaculum|aponeurosis|linea|arch of/.test(name)) return -1;
    if (/patella/.test(name)) return kneecap(side);
    if (/ femur$/.test(name)) return id;
    if (/ (tibia|fibula)$/.test(name)) return id + 1;
    if (y < 0.13) return /phalanx/.test(name) ? id + 3 : id + 2;
    if (/ humerus$/.test(name)) return id + 4;
    if (Math.abs(x) > 0.176 && y < 1.15) return id + 5;
    if (/hip bone|sacrum|coccyx/.test(name)) return 0;
    if (/lumbar|disk/.test(name)) return -1;
    if (y >= 1.485) return 2;
    return y < 1.075 ? 0 : 1;
  }
  // Nearby chest-wall vessels must not swing with the arm. Where
  // anatomical names disambiguate the inner arm from the thorax, use
  // those labels. Only the continuous skin needs the spatial transition.
  function armRegion(part) {
    if (!part || part.layer === 0) return 0;
    if (part.layer >= 4 && part.layer <= 6) return -1;
    const name = part.name;
    if (
      /intercostal|thorac|phrenic|serratus|abdom|(?:internal|external) oblique|segmental|trapezius|pectoralis minor/i.test(
        name,
      )
    )
      return -1;
    if (/brachi|basilic|cephalic vein|ulnar|radial|anconeus|pronator|supinator|median cubital/i.test(name))
      return 1;
    return 0;
  }
  // In the reference scan the medial elbow lies as close to the
  // midline as the ribs. Below the axilla the two skin surfaces of
  // each arm form disconnected components. Use mesh connectivity
  // at both resolutions before blending into the shoulder.
  function skinArms(layer) {
    const { vertices: v, indices: ids } = layer;
    const n = v.length / 12;
    const labels = Int32Array.from({ length: n }, (_, i) => i);
    function component(i) {
      while (labels[i] !== i) {
        labels[i] = labels[labels[i]];
        i = labels[i];
      }
      return i;
    }
    for (let k = 0; k < ids.length; k += 3) {
      for (let j = 0; j < 3; j++) {
        const a = ids[k + j],
          b = ids[k + ((j + 1) % 3)];
        if (v[12 * a + 1] < 1.195 && v[12 * b + 1] < 1.195) labels[component(a)] = component(b);
      }
    }
    const marked = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (v[12 * i + 1] < 0.93 && Math.abs(v[12 * i]) > 0.245) marked[component(i)] = 1;
    }
    return labels.map((_, i) => marked[component(i)]);
  }
  // Bound changes in upper-arm influence per surface edge. During a
  // run the humerus rotates over a much wider arc than during walking.
  // The elbow and chest can nearly touch. Propagate weights through
  // topology only, keeping disconnected surfaces separate.
  function shoulderBlend(layer, w) {
    const { vertices: v, indices: ids } = layer;
    const values = new Float32Array(v.length / 12),
      active = [];
    for (let i = 0; i < values.length; i++) {
      const y = v[i * 12 + 1],
        k = i * 8;
      if (y < 0.92 || y > 1.439) continue;
      if (w[k + 1] === 7 || w[k + 1] === 13) values[i] = (w[k + 5] + w[k + 6]) / 255;
      if (y > 1.005 && y < 1.419) active.push(i);
    }
    const fixed = values.slice();
    const links = [];
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i],
        b = ids[i % 3 === 2 ? i - 2 : i + 1];
      if (a > b) continue;
      const j = 12 * a,
        k = 12 * b,
        y = v[j + 1];
      if (y < 1.02 || y > 1.398) continue;
      const d = Math.hypot(v[j] - v[k], v[j + 1] - v[k + 1], v[j + 2] - v[k + 2]);
      const lever = Math.max(0.105, 1.455 - y);
      links.push(a, b, (d + 0.0015) / lever);
    }
    for (let pass = 0; pass < 65; pass++) {
      for (let j = 0; j < links.length; j += 3) {
        const a = links[j],
          b = links[j + 1],
          limit = links[j + 2];
        const change = values[a] - values[b];
        const excess = 0.5 * (change - clip(change, -limit, limit));
        values[a] -= excess;
        values[b] += excess;
      }
    }
    for (const i of active) {
      const k = i * 8,
        y = v[12 * i + 1],
        x = v[12 * i],
        joint = x < 0 ? 7 : 13;
      const arm = Math.round(255 * (fixed[i] + (values[i] - fixed[i]) * smooth(1.035, 1.17, y)));
      if (!arm && w[k + 1] !== joint) continue;
      if (y < 1.269 && w[k + 1] !== joint) {
        const core = Math.round((255 - arm) * (1 - smooth(0.953, 1.269, y)));
        w[k] = 0;
        w[k + 1] = 1;
        w[k + 2] = joint;
        w[k + 4] = core;
        w[k + 5] = 255 - arm - core;
        w[k + 6] = arm;
      } else {
        const fore = Math.round(arm * (1 - smooth(1.018, 1.196, y)));
        w[k] = 1;
        w[k + 1] = joint;
        w[k + 2] = joint + 1;
        w[k + 4] = 255 - arm;
        w[k + 5] = arm - fore;
        w[k + 6] = fore;
      }
    }
  }
  const standard = new WeakMap(),
    sprint = new WeakMap();
  function bind(layer, running = false) {
    if (layer.bindSource) return bind(layer.bindSource, running);
    const bound = running ? sprint : standard;
    if (bound.has(layer)) return bound.get(layer);
    const { byId } = S.Body.anatomy(),
      v = layer.vertices;
    // Three joint indices and three quantized weights. Component 3
    // carries the muscle channel plus one. Always conserve exactly 255.
    const out = new Uint8Array((v.length / 12) * 8),
      ids = channelInfo();
    let arms = null;
    let prev = -1,
      locked = -1,
      armPart = 0,
      limbSide = 0;
    for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
      const id = v[i + 10] & 4095;
      if (id !== prev) {
        prev = id;
        const p = byId[id];
        // Preview meshes can begin with an ID absent from the full atlas.
        if (!arms && p?.layer === 0 && layer.indices) arms = skinArms(layer);
        locked = p ? rigid(p) : -1;
        armPart = armRegion(p);
        limbSide =
          p && p.layer !== 0 && p.bounds.size[0] < 0.22 && Math.abs(p.bounds.center[0]) > 0.022
            ? Math.sign(p.bounds.center[0])
            : 0;
      }
      out[j + 3] = ids[id] + 1;
      if (locked >= 0) {
        out[j] = locked;
        out[j + 4] = 255;
        continue;
      }
      const x = v[i],
        y = v[i + 1],
        z = v[i + 2],
        X = Math.abs(x);
      const side = limbSide || (x < 0 ? -1 : 1),
        part = first(side);
      let a = 0,
        b = 0,
        c = 0,
        r = 0,
        s = 0;
      if (y > 1.435) {
        a = 1;
        b = 2;
        r = smooth(1.436, 1.531, y);
      } else if (y > 0.68 && armPart >= 0 && (X > 0.176 || y > 0.945 || arms?.[i / 12])) {
        // A narrow gap below the axilla distinguishes the arms and torso.
        const edge = 0.196 - 0.035 * smooth(0.895, 1.095, y) - 0.013 * smooth(1.17, 1.33, y);
        const feather = 0.008 + 0.049 * smooth(1.075, 1.26, y);
        let arm =
          (armPart === 1 ? smooth(0.088, 0.143, X) : smooth(edge - feather, edge + feather, X)) *
          (1 - smooth(1.339, 1.425, y));
        if (arms && y < 1.195) {
          const t = smooth(1.157, 1.195, y);
          arm = t * arm + (1 - t) * arms[i / 12];
        }
        const fore = 1 - (running && arms ? smooth(1.018, 1.196, y) : smooth(1.072, 1.157, y));
        if (arm > 0.0001) {
          a = y < 1.04 ? 0 : 1;
          b = part + 4;
          c = part + 5;
          r = arm * (1 - fore);
          s = arm * fore;
        } else {
          a = 0;
          b = 1;
          r = smooth(0.953, 1.269, y);
        }
      } else if (y >= 0.945) {
        a = 0;
        b = 1;
        r = smooth(0.953, 1.269, y);
      } else if (y > 0.629) {
        a = 0;
        b = part;
        // Keep the skin fixed where it first crosses the midline.
        // The fold widens between the inner thighs and the hip sockets.
        const inner = 1 - smooth(0.014, 0.075, X);
        if (limbSide) r = 1 - smooth(0.77 - 0.042 * inner, 0.933 - 0.087 * inner, y);
        else {
          const seam = Math.max(0, 1 - X / 0.118);
          r =
            1 -
            smooth(
              0.752 - (running && arms ? 0.128 : 0.11) * seam,
              0.952 - (running && arms ? 0.168 : 0.191) * seam,
              y,
            );
        }
      } else if (y > 0.162) {
        a = part;
        b = part + 1;
        const front = smooth(-0.023, 0.045, z);
        const span = (running && arms ? 0.042 : 0.035) + 0.031 * front;
        r = 1 - smooth(0.45 - span, 0.45 + span, y);
      } else {
        a = part + 1;
        b = part + 2;
        c = part + 3;
        const ankle = 1 - smooth(0.046, 0.118, y) * (1 - smooth(0.018, 0.055, z));
        const toe = smooth(-0.019, 0.021, 0.422 * (X - 0.118) + 0.907 * (z - 0.082));
        r = ankle * (1 - toe);
        s = ankle * toe;
      }
      out[j] = a;
      out[j + 1] = b;
      out[j + 2] = c;
      const w1 = Math.round(255 * r),
        w2 = Math.min(255 - w1, Math.round(255 * s));
      out[j + 4] = 255 - w1 - w2;
      out[j + 5] = w1;
      out[j + 6] = w2;
    }
    if (running && arms) shoulderBlend(layer, out);
    bound.set(layer, out);
    if (!arms) {
      sprint.set(layer, out);
      standard.set(layer, out);
    }
    return out;
  }

  // One actual mesh vertex on each muscle belly. The callouts share
  // the render weights, avoiding a second, drifting projection model.
  const anchors = [];
  function landmark(index, pose) {
    const layer = S.Body.anatomy().layers[1];
    const w = bind(layer),
      v = layer.vertices;
    if (anchors[index] == null) {
      const info = channels(sites)[index],
        { center, size } = info.bounds;
      const side = index < parts.length && index % 2 ? 1 : -1;
      const [lateral, vertical, anterior] = [
        [0.2, 0.65, 1],
        [1, 0.5, 0.45],
        [0, 0.5, 1],
        [-0.27, 0.45, -1],
        [-0.23, 0.52, -1],
        [0.37, 0.47, -1],
        [0.7, 0.45, -0.6],
        [-0.9, 0.35, 0.7],
        [0.25, 0.6, -1],
        [1, 0.6, -0.2],
      ][index < parts.length ? index >> 1 : index - parts.length / 2];
      const target = add(center, [
        side * lateral * size[0] * 0.51,
        (vertical - 0.5) * size[1],
        anterior * size[2] * 0.51,
      ]);
      let score = Infinity;
      for (let k = info.layerVertex; k < info.layerVertex + info.n; k++) {
        const i = k * 12;
        const cost = (v[i] - target[0]) ** 2 + (v[i + 1] - target[1]) ** 2 + (v[i + 2] - target[2]) ** 2;
        if (cost < score) {
          anchors[index] = k;
          score = cost;
        }
      }
    }
    const id = anchors[index];
    return attach(id, w, pose, v.subarray(id * 12, id * 12 + 3));
  }
  function attach(id, w, pose, target) {
    const j = id * 8;
    const raw = Array.from({ length: 8 }, (_, i) =>
      [0, 1, 2].reduce((s, k) => s + w[j + k + 4] * pose.bones[w[j + k] * 8 + i], 0),
    );
    const scale = 1 / Math.hypot(...raw.slice(0, 4));
    return point(
      raw.map((x) => x * scale),
      target,
    );
  }

  // Attach annotations to the same joint weights as the nearest
  // surface vertex. Keep the actual target (often inside the organ).
  const closest = new WeakMap();
  function anchor(part, pose, binding = bind, position = part.bounds.center) {
    // Cache weights at the bind centre even when respiration has already
    // displaced the target. The same weights move the visible surface.
    const target = part.bounds.center;
    if (!pose) return position;
    const layer = S.Body.anatomy().layers[part.layer];
    const v = layer.vertices;
    if (!closest.has(part)) {
      let best = Infinity;
      for (let i = part.layerVertex; i < part.layerVertex + part.n; i++) {
        const j = 12 * i;
        const d = (v[j] - target[0]) ** 2 + (v[j + 1] - target[1]) ** 2 + (v[j + 2] - target[2]) ** 2;
        if (d < best) {
          closest.set(part, i);
          best = d;
        }
      }
    }
    return attach(closest.get(part), binding(layer), pose, position);
  }
  // The reveal mask is evaluated after depth compositing. Transform
  // the head and torso back to bind space for eyelids and the chest.
  function coordinates(bones) {
    const rows = [];
    for (const i of [2, 1]) {
      const q = bones.subarray(i * 8, i * 8 + 8);
      const t = point(q, [0, 0, 0]);
      for (const dir of i === 2
        ? [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ]
        : [[0, 1, 0]]) {
        const axis = turn(q, dir);
        rows.push(...axis, -dot(axis, t));
      }
    }
    return new Float32Array(rows);
  }

  const feet = new Map();
  function soleSamples(side, quick = false) {
    const id = quick ? side * 2 : side;
    if (feet.has(id)) return feet.get(id);
    const layer = S.Body.anatomy(quick).layers[0],
      v = layer.vertices,
      w = bind(layer);
    const out = soleHull(side, v, w);
    feet.set(id, out);
    return out;
  }
  function soleHull(side, v, w, tread = false) {
    // With a fixed blend weight, pitch changes height by a linear
    // functional of depth and height. Keep its lower convex hull. This
    // retains extreme toe vertices even at steep heel rise without
    // scanning the entire foot at each candidate rotation.
    const angle = side * 0.4363,
      si = Math.sin(angle),
      co = Math.cos(angle);
    const buckets = new Map();
    for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
      const x = v[i],
        y = v[i + 1],
        z = v[i + 2];
      if (x * side <= 0 || y > (tread ? 0.045 : 0.047) || (tread && w[j + 4] !== 0)) continue;
      const key = w[j + 6];
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push({ p: [x, y, z], toe: key / 255, depth: z * co + x * si });
    }
    const out = [];
    for (const items of buckets.values()) {
      items.sort((a, b) => a.depth - b.depth || a.p[1] - b.p[1]);
      const hull = [];
      for (const item of items) {
        if (hull.length && hull[hull.length - 1].depth === item.depth) continue;
        while (hull.length >= 2) {
          const a = hull[hull.length - 2],
            b = hull[hull.length - 1];
          if ((b.depth - a.depth) * (item.p[1] - b.p[1]) > (b.p[1] - a.p[1]) * (item.depth - b.depth)) break;
          hull.pop();
        }
        hull.push(item);
      }
      out.push(...hull);
    }
    return out;
  }
  function solePoint(leg, sample) {
    const { anklePose, toePose } = leg,
      { p, toe } = sample;
    return point(toe === 0 ? anklePose : toe === 1 ? toePose : blend(anklePose, toePose, toe), p);
  }
  function foot(leg, angles, s, outsole) {
    const { ankle, ball } = leg,
      tag = sideName(s);
    const pitch = angles[tag + 'foot'],
      tip = angles[tag + 'toe'];
    const align = (a) => qmul(qy(s * 9 * deg), qmul(qx(-a * deg), qy(-s * 0.4363)));
    leg.ankleRot = align(pitch);
    leg.toeRot = align(tip);
    leg.anklePose = transform(leg.ankleRot, ankle, [0, 0, 0]);
    leg.toePose = transform(leg.toeRot, ball, point(leg.anklePose, ball));
    leg.floor = -Infinity;
    // Fit the same support plane at both levels of detail. The
    // simplified heel can extend slightly beyond the scanned hull.
    const hull = outsole?.[s] ?? (angles.running ? soleSamples(s).concat(soleSamples(s, true)) : soleSamples(s));
    for (const sample of hull) {
      const u = solePoint(leg, sample);
      if (-u[1] > leg.floor) {
        leg.floor = -u[1];
        leg.contact = sample;
        leg.support = u;
      }
    }
  }
  function smoothSamples(v) {
    return v.map(
      (_, i) => [1, 4, 6, 4, 1].reduce((sum, k, j) => sum + k * v[loop(i - 2 + j, v.length)], 0) / 16,
    );
  }
  const limbDirection = (pitch, lateral) => unit([Math.tan(lateral * deg), -1, Math.tan(pitch * deg)]);
  // During the recovery phase the heel may rise above the knee.
  // Preserve the pitch quadrant across a horizontal shank.
  const runDirection = (pitch, lateral) =>
    unit([Math.tan(lateral * deg), -Math.cos(pitch * deg), Math.sin(pitch * deg)]);
  function rawFrame(a, outsole) {
    const origin = add(pelvis, [a.lateral * 0.001, a.vertical * 0.001, a.advance * 0.001]);
    const base = transform(orient(a.pelvis, 0, -a.roll), pelvis, origin);
    const legs = signs.map((side) => {
      const tag = sideName(side);
      const { hip, knee, ankle, ball } = Object.fromEntries(
        ['hip', 'knee', 'ankle', 'ball'].map((k) => [k, sidePoint(k, side)]),
      );
      const h = point(base, hip),
        upper = norm(sub(knee, hip)),
        lower = norm(sub(ankle, knee));
      const direction = a.running ? runDirection : limbDirection;
      const d = direction(a[tag + 'thigh'], a[tag + 'spread']);
      const u = direction(a[tag + 'shank'], a[tag + 'lower']);
      const k = add(h, mul(d, upper)),
        p = add(k, mul(u, lower));
      const leg = { hip, knee, ankle, ball, h, k, p, upper, lower, side };
      foot(leg, a, side, outsole);
      return leg;
    });
    return { a, origin, legs };
  }

  // A material point in contact travels with the treadmill belt. Integrate
  // the measured foot and toe pitch around the current support point.
  // During swing, return to the direction obtained from the measured limbs.
  function rollFoot(track, side, stance, travel) {
    const seq = track.map((_, j) => track[loop(j + side * 50)].legs[side]);
    const n = Math.round(stance);
    let path = [0, 0, 0];
    for (let j = 0; j <= n; j++) {
      const leg = seq[j];
      leg.path = path;
      const other = seq[j + 1];
      const next = solePoint(other, leg.contact);
      const prev = solePoint(leg, other.contact);
      const dp = mix(sub(next, leg.support), sub(other.support, prev), 0.5);
      path = sub(path, [dp[0], 0, dp[2] + travel]);
    }
    let origin = [0, 0, 0];
    for (let j = 0; j <= n; j++) origin = add(origin, sub(seq[j].p, seq[j].path));
    origin = mul(origin, 1 / (n + 1));
    const shift = (j) => sub(add(origin, seq[j].path), seq[j].p);
    const landing = shift(0),
      release = shift(n);
    for (let j = 0; j < 100; j++) {
      const u = seq[j],
        swing = j > n;
      const since = j - n,
        until = 100 - j;
      const off = swing ? Math.max(0, Math.min(since, until)) : 0;
      const correction = swing
        ? add(mul(release, 1 - smooth(0, 12, since)), mul(landing, 1 - smooth(0, 12, until)))
        : shift(j);
      const x = u.p[0] + correction[0],
        z = u.p[2] + correction[2];
      const lift = 0.008 * smooth(0, 11, off);
      u.weight = swing ? 0 : smooth(-2, 11, Math.min(j, n - j));
      u.swing = swing;
      u.goal = [x, u.floor + lift, z];
    }
  }

  function arm(bones, thorax, a, s) {
    const shoulder = sidePoint('shoulder', s),
      elbow = sidePoint('elbow', s);
    const tag = sideName(s),
      h = point(thorax, shoulder);
    const phi = a[tag + 'arm'],
      theta = Math.max(phi + 2, a[tag + 'elbow']);
    const rotation = (tilt, rest) => qx(-tilt * deg + Math.atan2(rest[2], -rest[1]));
    const upperPitch = rotation(phi, sub(elbow, shoulder));
    const armRot = a.running ? qmul(qz(s * 0.08), upperPitch) : upperPitch;
    const upper = transform(armRot, shoulder, h);
    bones[first(s) + 4] = upper;
    const rest = sub(sidePoint('wrist', s), elbow);
    const lowerPitch = rotation(theta, rest);
    const twist = a.running ? [...mul(unit(rest), Math.sin(s * 0.28)), Math.cos(0.28)] : null;
    bones[first(s) + 5] = transform(
      a.running ? qmul(qy(-s * (0.24 + 0.26 * smooth(-50, 12, phi))), qmul(lowerPitch, twist)) : lowerPitch,
      elbow,
      point(upper, elbow),
    );
  }
  function joints(frame, adjustment, advance) {
    const { a, origin, legs } = frame,
      displacement = [0, adjustment, advance],
      root = add(origin, displacement);
    const bones = Array(jointCount),
      markers = [];
    bones[0] = transform(orient(a.pelvis, 0, -a.roll), pelvis, root);
    const qChest = orient(a.chest, a.lean, -a.bend);
    const mid = add(root, turn(orient(0.5 * (a.pelvis + a.chest), a.lean, -a.sway), sub(spine, pelvis)));
    bones[1] = transform(qChest, spine, mid);
    bones[2] = transform(orient(0.18 * a.chest, 0.25 * a.lean, -0.25 * a.bend), neck, point(bones[1], neck));
    for (const leg of legs) {
      const { hip, knee, ankle, ball, upper, lower, side: s, ankleRot, toeRot } = leg;
      const h = add(leg.h, displacement),
        p = [...(leg.guide || leg.goal)];
      if (leg.swing && !leg.guide) {
        const target = norm(sub(leg.p, leg.h)),
          dx = p[0] - h[0],
          dz = p[2] - h[2];
        const needed = h[1] - Math.sqrt(target * target - dx * dx - dz * dz);
        if (needed < p[1] && Math.abs(dz) > 0.12) {
          const requiredZ = Math.sqrt(Math.max(0, target * target - dx * dx - (p[1] - h[1]) ** 2));
          const extension = Math.min(0.011, Math.max(0, requiredZ - Math.abs(dz)));
          p[2] += Math.sign(dz) * extension * smooth(0.12, 0.2, Math.abs(dz));
        }
        p[1] = Math.max(p[1], needed);
      }
      const reach = Math.max(0, (upper + lower - 0.0002) ** 2 - (p[0] - h[0]) ** 2 - (p[2] - h[2]) ** 2);
      p[1] = Math.max(p[1], h[1] - Math.sqrt(reach));
      // Analytic two-link IK holds the shaft lengths fixed. The knee
      // faces anteriorly and the pole remains clear of full extension.
      const vector = sub(p, h),
        len = norm(vector),
        dir = unit(vector);
      const along = (len * len + upper * upper - lower * lower) / (2 * len);
      const arch = Math.sqrt(Math.max(0, upper * upper - along * along));
      let front = [s * 0.1, 0, 1];
      if (a.running) {
        const sourceDir = unit(sub(leg.p, leg.h)),
          upperAxis = sub(leg.k, leg.h);
        front = sub(upperAxis, mul(sourceDir, dot(sourceDir, upperAxis)));
      }
      const pole = unit(sub(front, mul(dir, dot(dir, front))));
      const k = add(h, add(mul(dir, along), mul(pole, arch)));
      const thigh = swing(sub(knee, hip), sub(k, h)),
        shin = swing(sub(ankle, knee), sub(p, k));
      const start = first(s);
      bones[start] = transform(thigh, hip, h);
      bones[start + 1] = transform(shin, knee, k);
      bones[start + 2] = transform(ankleRot, ankle, p);
      bones[start + 3] = transform(toeRot, ball, point(bones[start + 2], ball));
      bones[kneecap(s)] = blend(bones[start], bones[start + 1], 0.45);
      arm(bones, bones[1], a, s);
      markers.push({
        hip: h,
        knee: k,
        ankle: p,
        ball: point(bones[start + 2], ball),
        contact: add(p, leg.support),
        stance: !leg.swing,
      });
    }
    return { bones, markers, feet: legs.map((l) => l.contact) };
  }
  // In double support the two desired knee bends constrain both the
  // height and the forward position of the pelvis. Fit these two shifts
  // jointly so that neither foot snaps down on initial contact.
  function drop(leg, z) {
    const dx = leg.goal[0] - leg.h[0],
      dz = leg.goal[2] - leg.h[2] - z;
    return (
      leg.floor +
      Math.sqrt(Math.max(0, dot(sub(leg.p, leg.h), sub(leg.p, leg.h)) - dx * dx - dz * dz)) -
      leg.h[1]
    );
  }
  function balance(f) {
    const [a, b] = f.legs;
    if (a.swing || b.swing) return null;
    const limit = f.a.Rrise == null ? 0.04 : 0.12;
    let lo = -limit,
      hi = limit;
    const firstIsAhead = a.goal[2] > b.goal[2];
    for (let i = 0; i < 15; i++) {
      const t = (lo + hi) / 2;
      if (drop(a, t) < drop(b, t) === firstIsAhead) lo = t;
      else hi = t;
    }
    return (lo + hi) / 2;
  }
  // Fit heel rise to the reference sole. The optical trial includes
  // malleoli, heel and metatarsal heads. The distal toe angle is unknown.
  // Build a monotone height-to-rotation table on this particular mesh,
  // with flat toes early and progressive roll onto the tip late in stance.
  const arcs = new Map();
  function soleArc(s) {
    if (arcs.has(s)) return arcs.get(s);
    const table = [],
      tag = sideName(s);
    const leg = { ankle: sidePoint('ankle', s), ball: sidePoint('ball', s) };
    for (let degrees = 0; degrees <= 80; degrees += 2) {
      const pitch = -degrees;
      const tip = pitch * smooth(37, 90, degrees);
      foot(leg, { [tag + 'foot']: pitch, [tag + 'toe']: tip }, s);
      if (!table.length || table[table.length - 1].height < leg.floor)
        table.push({ pitch, tip, height: leg.floor });
    }
    arcs.set(s, table);
    return table;
  }
  function rollToHeight(table, rise) {
    const height = table[0].height + rise;
    let i = 1;
    while (i < table.length - 1 && table[i].height < height) i++;
    const a = table[i - 1],
      b = table[i],
      r = clip((height - a.height) / (b.height - a.height), 0, 1);
    return [a.pitch + (b.pitch - a.pitch) * r, a.tip + (b.tip - a.tip) * r];
  }

  // Visual fit constants for the standing scan (see OVERGROUND.md).
  // The 0.74 m effective length scales both travel and ankle excursion.
  // The trochanter markers sit lateral to the hip joint. Copying their
  // coronal angle change to the narrower sockets crosses the two feet.
  const displayLength = 0.74;
  function adaptMarkers(pose) {
    for (const s of signs) {
      const tag = sideName(s),
        arc = soleArc(s);
      for (const key of ['spread', 'lower']) pose[tag + key] = pose[tag + key].map((x) => 0.55 * x);
      for (const key of ['thigh', 'shank']) pose[tag + key] = pose[tag + key].map((x) => x - 3);
      const targets = pose[tag + 'foot'].map((pitch, i) => {
        const tip = pose[tag + 'toe'][i];
        if (pitch >= 0) return [pitch, tip];
        const [heel, toe] = rollToHeight(arc, displayLength * pose[tag + 'rise'][i]);
        const r = smooth(0, 8, -pitch) * (1 - smooth(0.25, 0.88, tip / pitch));
        return [pitch + r * (heel - pitch), tip + r * (toe - tip)];
      });
      pose[tag + 'foot'] = smoothSamples(smoothSamples(targets.map((p) => p[0])));
      pose[tag + 'toe'] = smoothSamples(smoothSamples(targets.map((p) => p[1])));
    }
  }

  // The optical records have a measured pelvis trajectory. Estimate
  // one shared horizontal offset, then allow a smooth local correction
  // around each transfer of weight. Preserve the initial contact pose.
  function markerOffsets(values) {
    const center = (values[0] + values[50]) * 0.5;
    let z = values.map((v, i) => (v == null ? center : center + (v - center) * (1 - smooth(8, 14, i % 50))));
    for (let pass = 0; pass < 4; pass++) z = smoothSamples(z);
    for (const i of [0, 50]) {
      const slope = ((values[i + 1] - values[i]) * 2) / 3;
      const offset = values[i] - z[i];
      for (let d = -9; d <= 9; d++) {
        const j = loop(i + d);
        z[j] += offset * (1 - smooth(0, 10, Math.abs(d)));
        z[j] += (values[i] + slope * d - z[j]) * (1 - smooth(0, 5, Math.abs(d)));
      }
    }
    return z;
  }
  // A small length error is most visible near extension. During double
  // support weight the two height estimates by inverse squared projected
  // triangle area, then smoothly release the trailing knee.
  function markerHeight(a, b, z, i) {
    if (a.swing) return drop(b, z);
    if (b.swing) return drop(a, z);
    const weight = (l) => {
      const [x, y] = [sub(l.h, l.k), sub(l.k, l.p)];
      return 1 / (0.0001 + (x[1] * y[2] - x[2] * y[1]) ** 2);
    };
    const u = drop(a, z),
      v = drop(b, z),
      wa = weight(a),
      wb = weight(b);
    const mean = (u * wa + v * wb) / (wa + wb);
    return mean + ((i < 50 ? u : v) - mean) * smooth(4, 10, i % 50);
  }
  // Smooth the free ankle without moving any grounded frame. Near full
  // extension allow a small forward correction so that filtering does
  // not introduce a spurious knee bend. Match velocity across toe-off
  // with a short cubic Hermite segment above the ground.
  function guideSwing(track, frames, side) {
    const seq = track.map((f) => f.legs[side]);
    let points = frames.map((f) => f.markers[side].ankle);
    for (let pass = 0; pass < 5; pass++) {
      const filtered = [0, 1, 2].map((axis) => smoothSamples(points.map((p) => p[axis])));
      points = points.map((p, i) => {
        const leg = seq[i];
        if (!leg.swing) return p;
        const { hip } = frames[i].markers[side];
        const x = filtered[0][i],
          y = Math.max(leg.goal[1], filtered[1][i]),
          z = filtered[2][i];
        const target = norm(sub(leg.p, leg.h));
        const [dx, dy, dz] = sub([x, y, z], hip);
        const depth = Math.sqrt(Math.max(0, target * target - dx * dx - dy * dy));
        const err = Math.sign(dz) * depth - dz;
        const r = smooth(0.74, 0.81, target) * smooth(0.11, 0.25, Math.abs(dz));
        return [x, y, z + clip(err, -0.005, 0.005) * r];
      });
    }
    const off = seq.findIndex((l, i) => l.swing && !seq[loop(i - 1)].swing);
    const n = 6;
    const a = points[loop(off - 1)],
      da = sub(a, points[loop(off - 2)]);
    const b = points[loop(off - 1 + n)],
      db = sub(points[loop(off + n)], b);
    for (let k = 1; k < n; k++) {
      const i = loop(off - 1 + k),
        t = k / n;
      const p = add(mix(a, b, smooth(0, 1, t)), add(mul(da, k * (1 - t) ** 2), mul(db, (k - n) * t * t)));
      p[1] = Math.max(p[1], seq[i].goal[1]);
      points[i] = p;
    }
    seq.forEach((leg, i) => {
      if (leg.swing) leg.guide = points[i];
    });
  }

  function beltOffsets(values) {
    const n = values.length;
    let z = values.map((v, i) => {
      if (v != null) return v;
      let after = 1,
        before = 1;
      while (values[loop(i - after, n)] === null) after++;
      while (values[loop(i + before, n)] === null) before++;
      const leave = values[loop(i - after, n)],
        landing = values[loop(i + before, n)];
      const d1 = leave - values[loop(i - after - 1, n)],
        d2 = landing - values[loop(i + before + 1, n)];
      return (
        (leave + d1 * after * (1 - smooth(0, 7, after))) * (1 - smooth(0, 15, after)) +
        (landing + d2 * before * (1 - smooth(0, 7, before))) * (1 - smooth(0, 15, before))
      );
    });
    z = smoothSamples(z);
    return z.map((v, i) => values[i] ?? v);
  }
  function settle(track, walkway) {
    const values = track.map(balance);
    const z = walkway ? markerOffsets(values) : beltOffsets(values);
    const shifts = track.map(({ legs: [a, b] }, i) =>
      walkway
        ? markerHeight(a, b, z[i], i)
        : (drop(a, z[i]) * a.weight + drop(b, z[i]) * b.weight) / (a.weight + b.weight),
    );
    const offsets = track.map((f, i) => {
      const limit = Math.min(
        ...f.legs.map((l) => {
          if (l.swing) return Infinity;
          const dx = l.goal[0] - l.h[0],
            dz = l.goal[2] - l.h[2] - z[i];
          return l.floor + Math.sqrt((l.upper + l.lower - 0.0002) ** 2 - dx * dx - dz * dz) - l.h[1];
        }),
      );
      return Math.min(shifts[i], limit);
    });
    const render = () => track.map((f, i) => joints(f, offsets[i], z[i]));
    if (walkway) {
      const initial = render();
      for (const side of [0, 1]) guideSwing(track, initial, side);
    }
    return render();
  }
  const motions = new WeakMap();
  function displayStride(group) {
    if (group.running) return group.motion.stride;
    const { cadence, markerLength } = group.motion;
    const scale = markerLength ? (1000 * displayLength) / markerLength : 1;
    return ((120 / cadence) * group.speed * scale) / 3.6;
  }
  function compile(group) {
    if (motions.has(group)) return motions.get(group);
    if (group.running) {
      const frames = S.RunRig.compile(group, { rawFrame, rollFoot, joints, drop, smoothSamples });
      motions.set(group, frames);
      return frames;
    }
    const pose = Object.fromEntries(Object.entries(group.motion.pose).map(([k, v]) => [k, smoothSamples(v)]));
    const walkway = !!group.motion.markerLength;
    if (walkway) adaptMarkers(pose);
    const track = Array.from({ length: 100 }, (_, i) =>
      rawFrame(Object.fromEntries(Object.entries(pose).map(([k, v]) => [k, v[i]])), group.outsole),
    );
    const travel = displayStride(group) / 100;
    for (let side = 0; side < 2; side++)
      rollFoot(
        track,
        side,
        side ? (group.motion.leftStance ?? group.motion.stance) : group.motion.stance,
        travel,
      );
    const frames = settle(track, walkway);
    motions.set(group, frames);
    return frames;
  }
  // Interpolating rigid poses can cut a curved toe path slightly
  // below the floor. Lift the complete skeleton at subframes, preserving
  // bone lengths. Use both endpoints' real supporting skin vertices.
  function clearGround(bones, markers, a, b) {
    let lift = 0;
    for (const side of [0, 1]) {
      const j = 8 * (first(signs[side]) + 2);
      const anklePose = bones.subarray(j, j + 8),
        toePose = bones.subarray(j + 8, j + 16);
      for (const sample of [a.feet[side], b.feet[side]]) {
        const y = solePoint({ anklePose, toePose }, sample)[1];
        lift = Math.max(lift, -y);
      }
    }
    if (lift <= 0) return;
    const t = 0.5 * lift;
    for (let j = 0; j < bones.length; j += 8) {
      bones[j + 4] += t * bones[j + 2];
      bones[j + 5] += t * bones[j + 3];
      bones[j + 6] -= t * bones[j];
      bones[j + 7] -= t * bones[j + 1];
    }
    for (const m of markers) for (const key of ['hip', 'knee', 'ankle', 'ball', 'contact']) m[key][1] += lift;
  }
  function frame(group, percent) {
    const frames = compile(group),
      q = loop(percent),
      i = Math.floor(q),
      a = frames[i],
      b = frames[(i + 1) % 100],
      t = q - i;
    const bones = new Float32Array(jointCount * 8);
    for (let j = 0; j < jointCount; j++) bones.set(blend(a.bones[j], b.bones[j], t), 8 * j);
    const stance = (j) =>
      j === 0
        ? q < group.motion.stance
        : loop(q - (group.motion.leftOn ?? 50)) < (group.motion.leftStance ?? group.motion.stance);
    const markers = a.markers.map((p, j) =>
      Object.fromEntries(
        Object.entries(p).map(([k, v]) => [k, k === 'stance' ? stance(j) : mix(v, b.markers[j][k], t)]),
      ),
    );
    if (t) clearGround(bones, markers, a, b);
    const signal = new Float32Array(sites.length).fill(-1);
    const names = group.emg.sites || parts;
    group.emg.amplitude.center.forEach((v, i) => {
      signal[sites.indexOf(names[i])] = at(v, q) * 0.01;
    });
    return { bones, markers, signal, coordinates: coordinates(bones), running: !!group.running };
  }

  const shader = (count, declarations = '', prepare = '') => String.raw`
    layout(location=4) in vec4 aJoints;
    layout(location=5) in vec3 aWeights;
    uniform vec4 uBones[${count * 2}];
    uniform float uEmg[16];
    uniform bool uActivity;
    ${declarations}
    vec3 qturn(vec4 q, vec3 p) {
      return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);
    }
    void articulate(inout vec3 p,inout vec3 normal,inout vec3 tint,float kind) {
      ${prepare}
      ivec3 j=ivec3(aJoints.xyz)*2;
      vec4 q=aWeights.x*uBones[j.x]+aWeights.y*uBones[j.y]+aWeights.z*uBones[j.z];
      vec4 d=aWeights.x*uBones[j.x+1]+aWeights.y*uBones[j.y+1]+aWeights.z*uBones[j.z+1];
      float inv=inversesqrt(dot(q,q));
      q*=inv; d*=inv;
      p=qturn(q,p)+2.*(q.w*d.xyz-d.w*q.xyz+cross(q.xyz,d.xyz));
      normal=qturn(q,normal);
      if(kind==2.&&uActivity) {
        int index=int(aJoints.w)-1;
        if(index>=0 && uEmg[index]>=0.) {
          float m=clamp(uEmg[index],0.,1.);
          vec3 color=mix(vec3(.105,.243,.365),vec3(.09,.86,.80),smoothstep(.05,.6,m));
          tint=mix(color,vec3(1.,.7,.23),smoothstep(.56,.95,m));
        } else tint=mix(vec3(.245,.315,.38),tint,.22);
      }
    }
  `;
  function attributes(gl, layer, buffers, weights = bind(layer)) {
    const vbo = gl.createBuffer();
    buffers.push(vbo);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, weights, gl.STATIC_DRAW);
    const attach = () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, false, 8, 0);
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 3, gl.UNSIGNED_BYTE, true, 8, 4);
    };
    attach();
    return attach;
  }
  function uniforms(gl, program, pose) {
    gl.uniform4fv(program.uBones, pose.bones);
    gl.uniform1fv(program.uEmg, pose.signal);
    gl.uniform1i(program.uActivity, pose.activity !== false);
  }
  const cool = [0.105, 0.243, 0.365],
    aqua = [0.09, 0.86, 0.8],
    amber = [1, 0.7, 0.23];
  const rgb = (r, g, b) => (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
  function tint(value) {
    return mix(mix(cool, aqua, smooth(0.05, 0.6, value)), amber, smooth(0.56, 0.95, value));
  }
  // Same dual-quaternion blend as the GPU. Cache only the output buffer,
  // never the underlying reference coordinates. Recompute each transform
  // when the joint/weight tuple changes.
  const skinned = new WeakMap();
  const palette = (signal) => Array.from(signal, (x) => rgb(...tint(x)));
  function deform(layer, pose, pump = 0, air = 0, weights = bind(layer, pose.running)) {
    return skin(layer, pose, pump, air, weights, skinned, S.Body?.pose, palette(pose.signal), rgb);
  }
  // The preview workers use the same dual-quaternion and muscle colour
  // path, each with a private output cache. Do not depend on the DOM here.
  function skin(layer, pose, pump, air, weights, skinned, bodyPose, colors, rgb) {
    const neutral = [0.245, 0.315, 0.38];
    const local = new Float64Array(5);
    const breathe = !!(air || pump);
    const v = layer.vertices;
    let target = skinned.get(weights);
    if (!target) {
      target = { ...layer, vertices: v.slice(), tuples: new Uint32Array(weights.buffer) };
      skinned.set(weights, target);
    }
    // An isolated layer may select a new subset of the same weighted surface.
    target.indices = layer.indices;
    target.triangles = layer.triangles;
    const { vertices: out, tuples } = target,
      bones = pose.bones;
    let a,
      b,
      c,
      d,
      e,
      f,
      g,
      h,
      k,
      X,
      Y,
      Z,
      last = -1,
      prior = -1;
    for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
      if (tuples[j >> 2] !== last || tuples[(j >> 2) + 1] !== prior) {
        last = tuples[j >> 2];
        prior = tuples[(j >> 2) + 1];
        const u = weights[j] * 8,
          l = weights[j + 1] * 8,
          r = weights[j + 2] * 8;
        const A = weights[j + 4],
          B = weights[j + 5],
          C = weights[j + 6];
        const x = A * bones[u] + B * bones[l] + C * bones[r];
        const y = A * bones[u + 1] + B * bones[l + 1] + C * bones[r + 1];
        const z = A * bones[u + 2] + B * bones[l + 2] + C * bones[r + 2];
        const w = A * bones[u + 3] + B * bones[l + 3] + C * bones[r + 3];
        const m = A * bones[u + 4] + B * bones[l + 4] + C * bones[r + 4];
        const n = A * bones[u + 5] + B * bones[l + 5] + C * bones[r + 5];
        const o = A * bones[u + 6] + B * bones[l + 6] + C * bones[r + 6];
        const t = A * bones[u + 7] + B * bones[l + 7] + C * bones[r + 7];
        const s = 2 / (x * x + y * y + z * z + w * w);
        a = 1 - s * (y * y + z * z);
        b = s * (x * y - z * w);
        c = s * (x * z + y * w);
        d = s * (x * y + z * w);
        e = 1 - s * (x * x + z * z);
        f = s * (y * z - x * w);
        g = s * (x * z - y * w);
        h = s * (y * z + x * w);
        k = 1 - s * (x * x + y * y);
        X = s * (w * m - t * x + y * o - z * n);
        Y = s * (w * n - t * y + z * m - x * o);
        Z = s * (w * o - t * z + x * n - y * m);
      }
      let x = v[i],
        y = v[i + 1],
        z = v[i + 2],
        nx = v[i + 3],
        nz = v[i + 5];
      const ny = v[i + 4];
      const kind = v[i + 10] >> 12;
      // As in the GPU vertex shader, local cardiac and respiratory
      // motion happens before the torso is moved in world space.
      if (breathe && (kind === 6 || kind === 7)) {
        bodyPose(x, y, z, kind, pump, air, local);
        x = local[0];
        y = local[1];
        z = local[2];
        const before = nx;
        nx = before * local[3] - nz * local[4];
        nz = before * local[4] + nz * local[3];
      }
      out[i] = a * x + b * y + c * z + X;
      out[i + 1] = d * x + e * y + f * z + Y;
      out[i + 2] = g * x + h * y + k * z + Z;
      out[i + 3] = a * nx + b * ny + c * nz;
      out[i + 4] = d * nx + e * ny + f * nz;
      out[i + 5] = g * nx + h * ny + k * nz;
      const code = v[i + 9] | 0,
        ch = weights[j + 3];
      out[i + 9] =
        pose.activity === false || v[i + 10] >> 12 !== 2
          ? code
          : ch && pose.signal[ch - 1] >= 0
            ? colors[ch - 1]
            : rgb(
                0.78 * neutral[0] + (0.22 * (code >> 16)) / 255,
                0.78 * neutral[1] + (0.22 * ((code >> 8) & 255)) / 255,
                0.78 * neutral[2] + (0.22 * (code & 255)) / 255,
              );
    }
    return target;
  }
  S.GaitRig = Object.freeze({
    parts,
    sites,
    channels,
    landmark,
    bind,
    frame,
    compile,
    displayStride,
    soleHull,
    anchor,
    attach,
    at,
    loop,
    point,
    blend,
    turn,
    lengths,
    tint,
    vertex: shader(jointCount),
    shader,
    // Common bind-space primitives for the seated upper-limb rig.
    skinArms,
    skeleton: Object.freeze({
      arm,
      sidePoint,
      spine,
      pelvis,
      neck,
      jointCount,
      first,
      kneecap,
      coordinates,
      transform,
      turn,
      qx,
      qy,
      qz,
      qmul,
      qnorm,
      orient,
      add,
      sub,
      mul,
      dot,
      norm,
      unit,
      mix,
      clip,
      smooth,
      cross,
      swing,
      point,
      blend,
    }),
    attributes,
    uniforms,
    deform,
    preview: Object.freeze({ skin, palette, rgb }),
  });
})(globalThis);
