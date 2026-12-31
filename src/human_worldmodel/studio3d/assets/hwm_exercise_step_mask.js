/* Original illustrative open-flow respirometer in atlas millimetres.
 * Contact geometry is sampled from the scan. Turbine angle and assembly
 * spacing illustrate signed breath flow, not a measured instrument.
 * Only the extra pivots move. Each detail level uploads one surface. */
(function (S) {
  'use strict';
  const G = S.GaitRig,
    H = S.ReachRig;
  const { add, sub, mul, mix, unit, cross, smooth, turn, qx, qz, qmul, point, transform } = G.skeleton;
  const { sin, cos, PI } = Math,
    tau = 2 * PI,
    mm = (p) => mul(p, 0.001),
    zero = [0, 0, 0];
  const skull = 2,
    socket = H.joints,
    barrel = socket + 1,
    wheel = barrel + 1,
    gate = wheel + 1,
    count = gate + 1;
  const navy = 0x152a41,
    charcoal = 0x0f1c2d,
    ink = 0x071421,
    strap = 0x273f58,
    aqua = 0x67e4d8,
    teal = 0x128e9b,
    cyan = 0x2ec6d2,
    blue = 0x226795,
    pale = 0xb7e5ed,
    fog = 0xbad0df,
    white = 0xe4f0f5,
    steel = 0x7796a9,
    gold = 0xf7b353;
  const origin = [-0.6, 1538, 136];
  const tilt = qx(0.19);
  const axis = turn(tilt, [0, 0, 1]);
  const local = (x, y, z) => add(origin, turn(tilt, [x, y, z]));
  const disk = (u, r, z) => local(r * cos(u * tau), r * sin(u * tau), z);
  const cyclic = (x) => x - Math.floor(x);

  // Index triangles by height, then intersect horizontal rays with their
  // horizontal edges at the chosen level. The outermost intersection wins.
  function envelope(minimumHeight = 1.46, maxDepth = 135, maximumHeight = Infinity, minDepth = 25) {
    const { vertices: a, indices: f } = S.Body.anatomy().layers[0],
      map = new Map();
    const vertex = (i) => [a[i * 12] * 1000, a[i * 12 + 1] * 1000, a[i * 12 + 2] * 1000];
    for (let i = 0; i < f.length; i += 3) {
      const y = a[f[i] * 12 + 1];
      if (y < minimumHeight || y > maximumHeight) continue;
      const p = [vertex(f[i]), vertex(f[i + 1]), vertex(f[i + 2])];
      const bins = p.map((v) => Math.floor(v[1] / 4));
      for (let j = Math.min(...bins); j <= Math.max(...bins); j++) {
        if (!map.has(j)) map.set(j, []);
        map.get(j).push(p);
      }
    }
    return (x, y, t = 0) => {
      const dx = sin(t),
        dz = cos(t);
      let depth = -Infinity;
      const row = map.get(Math.floor(y / 4));
      let candidates = row ?? [];
      if (row && (t === 0 || t === Math.PI)) {
        // Index both front and back samples of a contact pad once per
        // 8 mm column. Oblique headset rays still use the full row.
        const key = Math.floor(x / 8);
        const grid = (row.columns ??= new Map());
        if (!grid.has(key)) {
          grid.set(
            key,
            row.filter(
              ([a, b, c]) =>
                Math.min(a[0], b[0], c[0]) <= key * 8 + 8 && Math.max(a[0], b[0], c[0]) >= key * 8,
            ),
          );
        }
        candidates = grid.get(key);
      }
      for (const tri of candidates) {
        let u0, v0;
        for (let j = 0; j < 3; j++) {
          const a = tri[j],
            b = tri[(j + 1) % 3];
          if (a[1] > y === b[1] > y) continue;
          const r = (y - a[1]) / (b[1] - a[1]),
            px = a[0] + (b[0] - a[0]) * r - x,
            pz = a[2] + (b[2] - a[2]) * r;
          const u = px * dz - pz * dx,
            v = px * dx + pz * dz;
          if (u0 === undefined) {
            u0 = u;
            v0 = v;
            continue;
          }
          if (u0 * u <= 0 && u !== u0) depth = Math.max(depth, v0 + ((v - v0) * u0) / (u0 - u));
        }
      }
      if (!Number.isFinite(depth) || depth < minDepth || depth > maxDepth) throw new RangeError('skin surface');
      return depth;
    };
  }

  function seal(u) {
    const h = sin(tau * u);
    return [-0.6 + (39 - 14.8 * h) * cos(tau * u), 1550 + 45 * h];
  }
  function contour(values, v, closed = false) {
    const n = values.length;
    const x = closed ? cyclic(v) * n : Math.min(1, Math.max(0, v)) * (n - 1);
    const at = (i) => values[closed ? (i + n) % n : Math.max(0, Math.min(i, n - 1))];
    const k = Math.floor(x),
      t = x - k;
    const a = at(k),
      b = at(k + 1),
      rise = (b - at(k - 1)) / 2,
      fall = (at(k + 2) - a) / 2;
    return a + (3 - 2 * t) * t * t * (b - a) + t * (1 - t) * (rise * (1 - t) - fall * t);
  }
  function build(detail) {
    const at = envelope();
    const { patch, pack } = S.ReachProps.surface();
    const n = detail ? 96 : 48;
    const shape = (j, cols, rows, coord, color, material = 11, ao = 0.98) => {
      patch(zero, j, cols, rows, (u, v) => mm(coord(u, v)), color, material, ao);
    };
    function tube(j, center, r, color, m = 24, ref = [0, 1, 0], material = 11, sides = 10) {
      shape(
        j,
        detail ? sides : 6,
        detail ? m : Math.max(2, Math.ceil(m / 2)),
        (u, v) => {
          const d = unit(sub(center(v + 0.0003), center(v - 0.0003)));
          const normal = unit(cross(d, ref)),
            binormal = cross(d, normal);
          const radius = typeof r === 'function' ? r(v) : r;
          return add(
            center(v),
            add(mul(normal, radius * cos(tau * u)), mul(binormal, radius * sin(tau * u))),
          );
        },
        color,
        material,
      );
    }
    function flange(j, profile, material = 11, m = n) {
      for (let i = 1; i < profile.length; i++) {
        const [r0, z0] = profile[i - 1],
          [r, z, color] = profile[i];
        shape(j, m, 1, (u, v) => disk(u, r0 + (r - r0) * v, z0 + (z - z0) * v), color, material);
      }
    }

    const skin = Array.from({ length: 128 }, (_, i) => at(...seal(i / 128)));
    const rim = (u) => [...seal(u), contour(skin, u, true) + 2.55];
    const face = (u, v) => {
      const p = rim(u),
        q = disk(u, 21, 0);
      const bulge = sin(PI * v);
      const edge = mix(p, q, 1 - cos((v * PI) / 2));
      edge[2] = p[2] + (q[2] - p[2]) * sin((v * PI) / 2) + bulge * 1.25;
      return edge;
    };
    // Independent gasket, moulded cup, ribs and snap ring.
    tube(skull, rim, 4.4, navy, 128, [0, 0, 1], 15, 14);
    tube(skull, (v) => face(v, 0.075), 2.5, pale, 112, [0, 0, 1], 11, 12);
    shape(skull, n, detail ? 25 : 12, face, (u, v) => (v < 0.2 ? teal : v > 0.82 ? blue : 0x237faf), 11);
    shape(skull, n, 4, (u, v) => face(u, 0.145 + 0.033 * v), aqua, 11);
    for (const u of [0.024, 0.13, 0.37, 0.476, 0.55, 0.66, 0.84, 0.95]) {
      tube(skull, (t) => face(u, 0.22 + 0.65 * t), 0.78, 0x67c7de, 18, [0, 1, 0]);
    }
    flange(skull, [
      [21, -3],
      [23, -2, blue],
      [22, 1, pale],
      [19, 2, teal],
      [14.5, 2, navy],
      [14.5, -6, charcoal],
      [0.1, -6, ink],
    ]);

    // Follow two different sections of the scan, above and below the
    // pinna. The ribbed closures sit on the lateral curves, clear of the eye.
    for (const high of [true, false]) {
      const start = high ? 0.29 : 0.41;
      const longitude = (v) => start + (tau - 2 * start) * v;
      const y = (t) => {
        const a = t < PI ? t : tau - t;
        return high
          ? 1569 + 52 * smooth(0.31, 1.39, a) + 7 * smooth(2.1, PI, a)
          : 1527 - 10 * smooth(0.55, 1.42, a) + 32 * smooth(1.53, 2.85, a);
      };
      const height = high ? 7.25 : 6.7;
      const radius = Array.from({ length: 181 }, (_, i) => {
        const a = longitude(i / 180),
          h = y(a);
        return Math.max(at(0, h, a), at(0, h - height, a), at(0, h + height, a));
      });
      const clear = radius.map((r, i) => {
        let reach = r;
        for (let j = 0; j < radius.length; j++) reach = Math.max(reach, radius[j] - 0.31 * (i - j) ** 2);
        return reach + 1.7;
      });
      const band = (v, bump, h) => {
        const a = longitude(v),
          radius = contour(clear, v) + bump + Math.max(0, 5 - 185 * Math.min(v, 1 - v));
        return [radius * sin(a), y(a) + h, radius * cos(a)];
      };
      const round = (v) => Math.sign(v) * Math.abs(v) ** 0.46;
      shape(
        skull,
        detail ? 18 : 10,
        detail ? 172 : 78,
        (u, v) => band(v, 1.46 * round(cos(tau * u)), height * round(sin(tau * u))),
        (u, v) => {
          if (Math.abs(sin(tau * u)) > 0.92) return charcoal;
          if (Math.min(v, 1 - v) < 0.055) return navy;
          return strap;
        },
        15,
      );
      for (const s of [-1, 1]) {
        tube(skull, (v) => band(v, 1.12, s * (height - 1)), 0.56, high ? steel : teal, 128, [0, 1, 0], 15, 6);
        const a = s > 0 ? 0.08 : 0.92;
        for (const x of [-1, 1])
          tube(skull, (v) => band(a + 0.013 * x, 2.8, (v - 0.5) * 20), 1.45, steel, 4, [0, 0, 1], 14);
        for (const sign of [-1, 1])
          tube(skull, (v) => band(a + 0.026 * (v - 0.5), 2.8, sign * 9.3), 1.42, fog, 8, [0, 1, 0], 14);
        if (detail)
          for (let j = -2; j <= 2; j++)
            tube(
              skull,
              (v) => band(a + j * 0.0036, 1.9, (v - 0.5) * 12.6),
              0.72,
              j === 0 ? aqua : steel,
              4,
              [0, 0, 1],
              15,
              6,
            );
        const ear = high ? (s > 0 ? 0.07 : 0.43) : s > 0 ? 0.94 : 0.56;
        const anchor = (v) => mix(face(ear, 0.39), band(s > 0 ? 0.045 : 0.955, 2, 0), v);
        tube(skull, anchor, 5.2, teal, 6, [0, 1, 0], 15);
        // A flared snap and coloured rivet close the end of each strap.
        const clipAt = anchor(0.01);
        const lip = add(clipAt, [s * 1.2, 0, 2.2]);
        const stud = (r, z, o, v) =>
          add(lip, [r * cos(tau * o), r * sin(tau * o), z + v - s * 0.24 * r * cos(tau * o)]);
        shape(skull, n / 2, 5, (u, v) => stud(7.15 - v, 0, u, v * 3.25), navy, 15);
        shape(skull, n / 2, 3, (u, v) => stud(6.15 * (1 - v) + 0.01, 3.25, u, v * 0.64), steel, 14);
        shape(skull, n / 2, 3, (u, v) => stud(3.52 * (1 - v) + 0.01, 4.1, u, v * 0.49), teal, 11);
        shape(skull, n / 2, 3, (u, v) => stud(1.54 * (1 - v) + 0.01, 4.8, u, v * 0.4), pale, 14);

        tube(skull, (v) => add(anchor(v), [1.5 * s, 0, 4.65]), 1.02, white, 6, [0, 1, 0], 11);
      }
    }

    // Collar with a sampling barb, perforated sleeve, helical blades and
    // screen. All distances here describe the assembled state.
    flange(socket, [
      [14, -1],
      [18, -1, navy],
      [19, 1, teal],
      [19, 3, aqua],
      [20, 4, white],
      [20, 9, fog],
      [19, 10, steel],
      [19, 12, navy],
      [16, 13, teal],
      [14, 13, white],
      [14, -1, navy],
    ]);
    if (detail)
      for (let j = 0; j < 30; j++) {
        tube(socket, (v) => disk(j / 30, 20, 4.3 + 4.2 * v), 0.48, white, 3, [0, 1, 0], 11, 6);
      }
    flange(barrel, [
      [14, 11],
      [17, 11, teal],
      [18, 13, fog],
      [18, 15, white],
      [18.4, 15.5, gold],
      [18.4, 17.6, gold],
      [18, 18, steel],
      [17.5, 19, navy],
      [14, 19, teal],
      [14, 11, ink],
    ]);
    for (let j = 0; j < 8; j++) {
      const f = j / 8;
      shape(
        barrel,
        detail ? 12 : 6,
        4,
        (u, v) => disk(f + 0.009 * sin(u * tau), 16.1 + 1.4 * cos(u * tau), 18.4 + 12 * v),
        j % 2 === 0 ? fog : steel,
        14,
      );
    }
    flange(barrel, [
      [14, 29],
      [17.4, 29, steel],
      [18, 30, fog],
      [18, 33, white],
      [17, 34, steel],
      [14, 34, teal],
      [14, 29, ink],
    ]);
    flange(
      wheel,
      [
        [0.02, 19],
        [2.5, 19, steel],
        [3.25, 21, white],
        [3.25, 27, cyan],
        [2.5, 28.7, teal],
        [0.02, 28.7, white],
      ],
      14,
      24,
    );
    for (let j = 0; j < 7; j++) {
      const color = j === 0 ? gold : j % 2 ? aqua : cyan;
      shape(
        wheel,
        detail ? 16 : 8,
        detail ? 9 : 5,
        (u, v) => {
          const chord = sin(tau * u);
          return disk(
            j / 7 + 0.034 * chord + 0.045 * v,
            2.8 + 10.45 * v,
            24 + 2.65 * chord + 0.46 * cos(tau * u),
          );
        },
        color,
        14,
      );
    }
    flange(gate, [
      [14, 33],
      [17, 33, navy],
      [18, 34, teal],
      [18, 36, cyan],
      [17.3, 37, pale],
      [14.6, 37, white],
      [14, 36, steel],
      [14, 33, navy],
    ]);
    for (let j = 0; j < 5; j++)
      tube(gate, (v) => disk(j / 5, 1 + 13.5 * v, 35 + 1.4 * (1 - v)), 0.65, fog, 3, [0, 0, 1], 14, 7);
    for (const r of [4.25, 10.25])
      tube(gate, (v) => disk(v, r, 36.5 - r * 0.11), 0.49, steel, 36, [0, 0, 1], 14, 6);
    flange(
      gate,
      [
        [0.02, 30],
        [1.25, 31, steel],
        [1.25, 36, steel],
        [2.25, 36, navy],
        [2.1, 37.3, teal],
        [0.02, 37.5, gold],
      ],
      11,
      24,
    );

    // Two short flexible sample lines into the cheek-mounted pickup.
    for (const s of [-1, 1]) {
      const t = s === 1 ? -0.05 : 0.55;
      const start = disk(t, 20, 6.5);
      const end = face(s === 1 ? 0.93 : 0.57, 0.38);
      const a = add(start, [s * 23, -3, 6]),
        b = add(end, [s * 19, -7, 18]);
      const line = (v) =>
        mix(mix(mix(start, a, v), mix(a, b, v), v), mix(mix(a, b, v), mix(b, end, v), v), v);
      // Terminals rotate out with the socket. The two end connectors
      // cap the hoses so no stretched tube bridges a cutaway gap.
      tube(socket, line, 1.95, pale, 30, [0, 1, 0], 11, 12);
      for (const k of [0, 0.79]) {
        tube(socket, (v) => line(k + v * 0.2), 3.45, k ? navy : teal, 9, [0, 1, 0], 15);
        tube(socket, (v) => line(k + 0.14 + v * 0.029), 3.7, gold, 2, [0, 1, 0], 14);
      }
    }
    // Short curved strokes above the scan's two orbital rims. Anchor
    // samples on the actual surface on each side to retain asymmetry.
    for (const side of [-1, 1]) {
      const curve = (t) => {
        const x = side * (12 + 43 * t) - 0.6;
        const y = 1611.9 + 4.7 * sin(PI * t) - 4.2 * t * t + 0.9 * side;
        return [x, y];
      };
      const lift = Array.from({ length: 49 }, (_, i) => at(...curve(i / 48)));
      const brow = (t) => {
        const [x, y] = curve(t);
        return [x, y, contour(lift, t) + 0.48];
      };
      const width = (t) => 0.47 + 2.85 * Math.max(0, sin(PI * Math.pow(Math.max(0.0001, t), 0.72))) ** 0.57;
      shape(
        skull,
        detail ? 16 : 8,
        detail ? 54 : 24,
        (u, v) => {
          const [x, y, z] = brow(v),
            h = width(v) * sin(tau * u);
          return [x, y + h, z + 0.55 * cos(tau * u) + 0.29 * h];
        },
        0x4c352d,
        15,
      );
      if (detail)
        for (let i = 0; i < 112; i++) {
          const t = 0.015 + 0.91 * cyclic(i * 0.6180339);
          const len = 0.037 + 0.048 * cyclic(i * 0.41158);
          const color = [0x362621, 0x674e40, 0x31231e, 0x513930][i % 4];
          tube(
            skull,
            (v) => {
              const [x, y, z] = brow(t + v * len);
              const h = (cyclic(0.3714 * i) * 1.72 - 1.06) * width(t) + v * (1.89 - 1.48 * t);
              return [x, y + h, z + 0.29 * h + 0.84 + sin(PI * v) * 0.28];
            },
            (x) => 0.177 - 0.099 * x,
            color,
            4,
            [0, 1, 0],
            15,
            5,
          );
        }
    }
    const mesh = pack();
    mesh.contact = skin.slice();
    return mesh;
  }

  const surfaces = new Map(),
    fitted = new WeakMap();
  function mesh(detail = true) {
    if (!surfaces.has(detail)) surfaces.set(detail, build(detail));
    return surfaces.get(detail);
  }
  function join(a, b) {
    const packed = new a.constructor(a.length + b.length);
    packed.set(a);
    packed.set(b, a.length);
    return packed;
  }
  function props(other, detail) {
    const mask = mesh(detail);
    if (!other) return mask;
    if (!fitted.has(other)) fitted.set(other, new Map());
    const pair = fitted.get(other);
    if (!pair.has(detail))
      pair.set(detail, {
        count: mask.count + other.count,
        vertices: join(mask.vertices, other.vertices),
        weights: join(mask.weights, other.weights),
        indices: join(
          mask.indices,
          other.indices.map((i) => i + mask.count),
        ),
        liquid: 0,
      });
    return pair.get(detail);
  }
  // The head transform and four extra local joints share one packed pose.
  // Slide along the tilted housing axis before rotating with the head.
  function wear(pose, air, gap = 0, detail = true) {
    if (!Number.isFinite(gap) || gap < 0 || gap > 1 || !Number.isFinite(air.volume) || air.volume < 0)
      throw new RangeError('respirometer');
    const bones = new Float32Array(count * 8);
    bones.set(pose.bones);
    const head = bones.subarray(skull * 8, skull * 8 + 8);
    const phi = (-tau * air.volume) / 1250;
    const angle = qmul(qmul(tilt, qz(phi)), qx(-0.19));
    const shifts = [22, 55, 91, 117];
    const pivot = mm(origin);
    for (let j = socket; j <= gate; j++) {
      const dest = point(head, add(pivot, mul(axis, gap * shifts[j - socket] * 0.001)));
      const q = j === wheel ? qmul(head, angle) : head.subarray(0, 4);
      bones.set(transform([...q], pivot, dest), 8 * j);
    }
    return { ...pose, bones, props: props(pose.props, detail), phi };
  }
  function anchors(pose) {
    const at = (j, z) => point(pose.bones.subarray(8 * j, 8 * j + 8), mm(local(0, 0, z)));
    return {
      face: at(skull, -48),
      seal: at(skull, -4),
      sample: at(socket, 7),
      housing: at(barrel, 24),
      wheel: at(wheel, 24),
      screen: at(gate, 36),
    };
  }
  const study = { bounds: { center: [-0.0006, 1.571, 0.056] }, normal: [0, 0, 1] };
  const skinStudy = Object.freeze({
    relief: `
     if(uSkinCentre.w>.5) {
       relief+=closeUp*.00009*(rough(2200.*local+.6*micro)-.5);
     }`,
    finish: `
     if(uSkinCentre.w>.5){
       vec3 delta=local-uSkinCentre.xyz;
       float cheek=length(vec2(abs(mm.x)-45.,mm.y-1563.));
       float flush=(1.-smoothstep(4.,40.,cheek))*frontal;
       float grain2=rough(2150.*local+.29*micro)-.5;
       vec3 skin=vec3(.797,.548,.416)+vec3(.059,-.015,-.004)*flush+
          vec3(.068,.051,.047)*(micro-.5)+.066*grain2*closeUp;
       float lashes=1.-smoothstep(.065,.27,abs(length(socket)-.67));
       skin*=1.-.34*orbit*(.22+lashes);
       float hairline=mm.y-(1611.+4.2*cos(u*2.6));
       float browNoise=rough(vec3(mm.x*.62,mm.y*.25+mm.x*.28,4.1));
       skin*=1.-.77*ridge*(1.-smoothstep(1.,4.9,abs(hairline+browNoise*1.7)))*(.57+.43*browNoise);
       vec3 warm=skin*(.29+vec3(.92,.86,.84)*diffuse+.59*bounce);
       warm+=vec3(.093,.038,.016)*(1.-diffuse);
       warm+=vec3(.99,.86,.72)*(.094*pow(shine,23.)+.145*pow(shine,114.));
       warm+=vec3(.31,.28,.23)*edge+vec3(.132,.151,.181)*flank;
       float contact=smoothstep(.012,.025,dot(delta,uSkinAxis))*(1.-smoothstep(1.,1.25,length(vec2(mm.x/41.,(mm.y-1548.)/49.))));
       warm*=mix(.39,1.,ao)*(1.-.34*contact);
       // A short crop follows undeformed scalp coordinates. Break up
       // the hairline at submillimetre scale, taper around the ears.
       float temple=smoothstep(35.,74.,abs(mm.x));
       float border=1607.+52.*smoothstep(3.,78.,mm.z)-58.*smoothstep(14.,93.,-mm.z)+
         5.*cos(mm.x*.131)*frontal+9.*temple*smoothstep(18.,34.,mm.z);
       float slope=mm.y-border;
       float earBox=1.-smoothstep(1.,1.16,length(vec2((mm.z-1.)/24.,(mm.y-1586.)/34.)));
       float shortHair=smoothstep(-6.,5.,slope+6.*(micro-.5)+3.*grain2)*(1.-temple*earBox);
       float fade=smoothstep(-11.,28.,slope);
       float fiber=rough(vec3(.84*mm.x+mm.z*.19,.22*mm.y+mm.x*.09,mm.z*.34));
       vec3 cut=mix(vec3(.181,.121,.103),vec3(.064,.048,.047),fade);
       cut+=vec3(.069,.048,.034)*(fiber-.45)+vec3(.12,.105,.085)*grain2;
       cut=cut*(.56+1.14*diffuse+1.4*bounce)+(.052+.32*fiber)*pow(shine,16.)+.14*edge;
       warm=mix(warm,cut,shortHair*(.68+.32*fade));
       // Sports collar and textured knit in the face close-up.
       float seam=mm.y-(1459.+.16*abs(mm.x)-.5*max(0.,mm.z));
       vec3 cloth=mix(vec3(.052,.107,.179),vec3(.081,.172,.237),smoothstep(72.,90.,abs(mm.x)));
       cloth+=.018*(sin(mm.y*5.)+grain2);
       if(seam> -14. && seam< -11.)cloth=vec3(.14,.66,.65);
       if(seam> -2.)cloth=vec3(.29,.48,.53);
       cloth*=.46+.89*diffuse+bounce;
       warm=mix(warm,cloth+.078*edge,1.-smoothstep(-.4,.4,seam));
       lit=warm;
     }`,
  });
  // Canvas uses the same scalp boundary and collar in bind space. The
  // global skinning cache is shared with every activity, so give this
  // optional material its own output and never recolour a cached person.
  const coats = new WeakMap();
  function fabric(v) {
    const codes = [],
      colors = [];
    for (let j = 0; j < v.length; j += 12) {
      const x = 1000 * v[j],
        y = 1000 * v[j + 1],
        z = 1000 * v[j + 2];
      if (y < 1230) continue;
      const temple = smooth(35, 74, Math.abs(x));
      const cut =
        1607 +
        52 * smooth(3, 78, z) -
        58 * smooth(14, 93, -z) +
        5 * cos(0.131 * x) * smooth(66, 82, z) +
        9 * temple * smooth(18, 34, z);
      const delta = y - cut,
        close = 1 - smooth(1, 1.16, Math.hypot((z - 1) / 24, (y - 1586) / 34));
      const fuzz = cyclic(sin(x * 713 + y * 377 + z * 317) * 187.3);
      const scalp = smooth(-6, 5, delta + 5 * (fuzz - 0.5)) * (1 - temple * close);
      const collar = y - (1459 + 0.16 * Math.abs(x) - 0.5 * Math.max(0, z));
      let tone;
      if (collar < 0) tone = 0x152a41;
      else {
        const a = scalp * (0.68 + 0.32 * smooth(-11, 28, delta));
        const skin = mix([209, 146, 112], [12 + 19 * fuzz, 8 + 16 * fuzz, 7 + 15 * fuzz], a);
        const brow = smooth(7, 15, Math.abs(x)) * (1 - smooth(46, 55, Math.abs(x))) * smooth(48, 70, z);
        const factor = 1 - 0.22 * brow * (1 - smooth(0, 12, Math.abs(y - 1611)));
        tone =
          (Math.round(skin[0] * factor) << 16) |
          (Math.round(skin[1] * factor) << 8) |
          Math.round(skin[2] * factor);
      }
      codes.push(j);
      colors.push(tone);
    }
    return { codes, colors };
  }
  // Split the few faces crossed by a seam. A vertex-only colour on
  // the coarse shoulder puts a 3 mm stripe on an entire triangle. Cache
  // barycentric positions, then follow the actual posed skin each frame.
  function neckline(layer, tones, pattern = null) {
    const { vertices: v, indices: f } = layer;
    const limits = [-14, -11, -2, 0],
      extra = [],
      triangles = [];
    const field = Float64Array.from({ length: v.length / 12 }, (_, i) => {
      const j = i * 12;
      const collar = 1000 * (v[j + 1] - 0.16 * Math.abs(v[j]) + 0.5 * Math.max(v[j + 2], 0)) - 1459;
      return pattern ? pattern.distance(j, collar) : collar;
    });
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i],
        b = f[i + 1],
        c = f[i + 2];
      const lo = Math.min(field[a], field[b], field[c]),
        hi = Math.max(field[a], field[b], field[c]);
      if (lo >= 0 || hi <= -14) {
        triangles.push(a, b, c);
        continue;
      }
      let polygon = [
        { d: field[a], u: 1, v: 0 },
        { d: field[b], u: 0, v: 1 },
        { d: field[c], u: 0, v: 0 },
      ];
      // Emit distinct vertices along both sides of each colour boundary.
      const emit = (points, band) => {
        if (points.length < 3) return;
        const j = v.length / 12 + extra.length;
        const dyes = pattern?.dyes(a * 12) ?? [navy, 0x22bcb4, 0x182f46, 0x57788c, 0xcc8c6a];
        const color = dyes[band];
        for (const p of points) extra.push({ a: a * 12, b: b * 12, c: c * 12, u: p.u, v: p.v, color });
        for (let k = 2; k < points.length; k++) triangles.push(j, j + k - 1, j + k);
      };
      for (let k = 0; k < limits.length && polygon.length; k++) {
        const line = limits[k],
          lower = [],
          upper = [];
        let old = polygon.at(-1);
        for (const p of polygon) {
          if (old.d < line !== p.d < line) {
            const t = (line - old.d) / (p.d - old.d);
            const mid = { d: line, u: old.u + t * (p.u - old.u), v: old.v + t * (p.v - old.v) };
            lower.push(mid);
            upper.push(mid);
          }
          (p.d < line ? lower : upper).push(p);
          old = p;
        }
        emit(lower, k);
        polygon = upper;
      }
      emit(polygon, 4);
    }
    const out = new Float32Array(v.length + 12 * extra.length),
      indices = Uint32Array.from(triangles);
    const { codes, colors } = tones;
    return function apply(item) {
      const p = item.vertices;
      out.set(p);
      for (let i = 0; i < codes.length; i++) {
        const j = codes[i];
        out[j + 9] = colors[i];
        out[j + 10] = (out[j + 10] & 4095) + 15 * 4096;
      }
      let i = p.length;
      for (const { a, b, c, u, v: w, color } of extra) {
        for (let j = 0; j < 12; j++) out[i + j] = u * p[a + j] + w * p[b + j] + (1 - u - w) * p[c + j];
        out[i + 9] = color;
        out[i + 10] = (p[a + 10] & 4095) + 15 * 4096;
        i += 12;
      }
      return { ...item, vertices: out, indices, count: out.length / 12, triangles: indices.length / 3 };
    };
  }
  // Bake rim shadow and radial fibres onto the actual eye meshes.
  // Keep the iris aperture open and the neighbouring nerves unchanged.
  const eyeCoats = new WeakMap();
  function eyeSurface(v) {
    const codes = [],
      colors = [];
    for (let j = 0; j < v.length; j += 12) {
      if (v[j + 10] >> 12 !== 9) continue;
      const x = v[j] * 1000 - (v[j] > 0 ? 29.78 : -31.1);
      const y = v[j + 1] * 1000 - 1595.88;
      const r = Math.hypot(x, y),
        t = Math.atan2(y, x);
      const gain = (1 - 0.54 * smooth(-1.2, 4.6, y)) * (1 - 0.36 * smooth(8, 14, Math.abs(x)));
      const color = v[j + 9] | 0;
      let c;
      if (color >> 16 > 130) c = [187, 189, 179];
      else if (((color >> 8) & 255) > 63) {
        const thread = 0.66 + 0.22 * sin(t * 42 + 3 * sin(5 * r)) + 0.12 * sin(t * 89 + r * 0.8);
        const band = smooth(1.3, 3.8, r) * (1 - 0.9 * smooth(4.87, 6.0, r));
        c = mix([11, 22, 25], [73, 108, 93], thread * band);
      } else c = [5, 13, 16];
      const glint = 178 * Math.exp(-1.83 * ((x + 2.5) ** 2 + (y - 1.36) ** 2));
      const shade = (n) => Math.round(Math.min(255, n * gain + glint));
      codes.push(j + 9);
      colors.push((shade(c[0]) << 16) | (shade(c[1]) << 8) | shade(c[2]));
    }
    if (!codes.length) return (item) => item;
    const out = new Float32Array(v.length);
    return (item) => {
      out.set(item.vertices);
      for (let i = 0; i < codes.length; i++) out[codes[i]] = colors[i];
      return { ...item, vertices: out };
    };
  }
  function deform(layer, pose, pump, air) {
    const item = H.deform(layer, pose, pump, air);
    const v = layer.vertices;
    if (!pose.closeMask) return item;
    const kind = v[10] >> 12;
    if (kind !== 1) {
      if (kind !== 4 && kind !== 9) return item;
      if (!eyeCoats.has(v)) eyeCoats.set(v, eyeSurface(v));
      return eyeCoats.get(v)(item);
    }
    if (!coats.has(layer.indices)) coats.set(layer.indices, neckline(layer, fabric(v)));
    return coats.get(layer.indices)(item);
  }
  const rig = { ...H, deform, joints: count, vertex: G.shader(count), uniforms: G.uniforms, skinStudy };
  S.ExerciseStepMask = Object.freeze({ rig, study, mesh, wear, anchors, envelope, fabric, neckline });
})(globalThis.HWMStudio);
