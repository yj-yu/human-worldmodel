/* Original low-poly people for the two parks. One indexed mesh per pose,
 * with positions and clothing colours supplied per instance. Every origin
 * is a physical support point (shoe sole, plank or picnic mat). */
(function (S) {
  'use strict';
  const H = S.HanGeo;
  const { M, pi, random, rgb } = H;
  const wardrobe = [
    0xeee6d3, 0x28393c, 0x966658, 0x425665, 0x526857, 0xf0eee9, 0x8f4939, 0x292834, 0xe5ae69, 0x556e93,
    0xe5dfdc, 0x889196, 0x91aba2, 0xcf9391, 0xafa3cb,
  ];
  function body(pose, player = null, step = null) {
    const m = H.writer(),
      { rod, box } = m,
      arms = [];
    const seated = pose.startsWith('seat'),
      picnic = pose.startsWith('mat'),
      wave = pose.startsWith('wave');
    const watching = pose.startsWith('crowd') || wave;
    const conductor = pose === 'lead',
      crew = pose === 'mixer';
    const sample = Number(pose.slice(-1)) || 0;
    const low = seated || picnic;
    const slim = sample % 2 === 1 || conductor;
    const elbowOut = wave ? (sample % 2 === 1 ? 1 : -1) : 0;
    const coat = 0xffffff,
      skin = [0xe4b092, 0xc7835d, 0xd89b74, 0x996652][sample % 4],
      hair = [0x241f21, 0x503022, 0x332521, 0x292124][sample],
      denim = sample % 3 === 0 ? 0x283540 : slim ? 0x3a4965 : 0x49474a,
      shoe = sample % 2 ? 0xe7e3d7 : 0xa49583;
    const thin = slim ? 0.91 : 1;
    const hip = step ? step.frame.y : (low ? 0.12 : slim ? 0.865 : 0.924) - (player?.lower || 0);
    const lean = step
      ? 0.48 * step.frame.root.lean
      : player
        ? player.lean
        : crew
          ? 0.181
          : picnic
            ? 0.106
            : low && sample % 2 === 0
              ? 0.09
              : 0.013;
    const collar = hip + (slim ? 0.472 : 0.501);
    const cross = (a, b, r, c, t = r, k = 0, n = 6) =>
      step ? step.segment(m, a, b, r, c, t, k, n) : rod(a, b, r, c, k, n, t, true);
    // Closed contours in the sagittal and transverse planes. Change
    // depth independently from width through pelvis, waist and shoulders.
    function shape(rings, c, mat = 0, n = 8) {
      const color = rgb(c),
        start = m.count();
      for (let j = 0; j < rings.length; j++) {
        const [x, y, z, rx, rz] = rings[j];
        const lo = rings[Math.max(0, j - 1)],
          hi = rings[Math.min(rings.length - 1, j + 1)];
        for (let i = 0; i < n; i++) {
          const a = (2 * pi * i) / n,
            dx = Math.cos(a),
            dz = Math.sin(a);
          const tx = dx / rx,
            tz = dz / rz;
          const ty =
            -((hi[0] - lo[0] + (hi[3] - lo[3]) * dx) * tx + (hi[2] - lo[2] + (hi[4] - lo[4]) * dz) * tz) /
            (hi[1] - lo[1]);
          m.vertex([x + rx * dx, y, z + rz * dz], H.unit([tx, ty, tz]), color, mat, i / n, y);
          if (j) {
            const k = start + j * n,
              a = k + i,
              b = k + ((i + 1) % n);
            m.tri(a - n, a, b);
            m.tri(a - n, b, b - n);
          }
        }
      }
      const end = m.count() - n;
      for (let k = 1; k < n - 1; k++) {
        m.tri(start, start + k, start + k + 1);
        m.tri(end, end + k + 1, end + k);
      }
    }
    shape(
      [
        [0, hip - 0.041, 0, step ? 0.143 : 0.127, (step ? 0.206 : 0.177) * thin],
        ...(step
          ? [
              [0, hip - 0.011, 0, 0.142, 0.205 * thin],
              [0, hip + 0.009, 0, 0.139, 0.201 * thin],
            ]
          : []),
        [lean * 0.31, hip + 0.107, 0, step ? 0.118 : 0.111, (step ? 0.178 : 0.162) * thin],
        [lean * 0.66, collar - 0.189, 0, 0.119, 0.176 * thin],
        [lean, collar - 0.061, 0, 0.11, 0.202 * thin],
        [lean, collar + 0.011, 0, 0.079, 0.08],
      ],
      coat,
      M.paint,
    );
    shape(
      [
        [0, hip - 0.096, 0, 0.091, 0.13],
        [0, hip - 0.035, 0, 0.111, 0.16 * thin],
        [0, hip + 0.039, 0, 0.108, 0.142 * thin],
      ],
      denim,
    );
    cross([lean, collar - 0.006, 0], [lean + 0.025, collar + 0.101, 0], 0.052, skin, 0.063);
    if (step) {
      const rim = sample === 1 ? 0.097 : 0.084;
      shape(
        [
          [lean, collar - 0.024, 0, rim + 0.031, rim + 0.029],
          [lean, collar + 0.011, 0, rim, rim],
          [lean + 0.004, collar + 0.022, 0, 0.07, 0.073],
        ],
        0xd6d3c9,
        M.paint,
        12,
      );
      shape(
        [
          [lean + 0.009, collar + 0.014, 0, 0.069, 0.062],
          [lean + 0.011, collar + 0.026, 0, 0.062, 0.059],
        ],
        skin,
        0,
        10,
      );
    }
    const cx = lean + 0.034,
      cy = collar + 0.154;
    shape(
      [
        [cx + 0.04, cy - 0.089, 0, 0.045, 0.042],
        [cx + 0.026, cy - 0.045, 0, 0.078, 0.069],
        [cx, cy + 0.024, 0, 0.101, 0.082],
        [cx, cy + 0.082, 0, 0.089, 0.078],
      ],
      skin,
      0,
      10,
    );
    shape(
      [
        [cx - 0.053, cy - 0.038, 0, 0.052, 0.069],
        [cx - 0.038, cy + 0.017, 0, 0.077, 0.088],
        [cx - 0.007, cy + 0.056, 0, 0.118, 0.096],
        [cx - 0.007, cy + 0.107, 0, 0.092, 0.081],
        [cx - 0.01, cy + 0.139, 0, 0.044, 0.041],
      ],
      hair,
      0,
      10,
    );
    if (sample === 3) {
      // Short bob, tapered round the neck.
      shape(
        [
          [cx - 0.057, cy - 0.129, 0, 0.066, 0.088],
          [cx - 0.046, cy - 0.073, 0, 0.08, 0.108],
          [cx - 0.033, cy + 0.018, 0, 0.085, 0.103],
          [cx - 0.011, cy + 0.086, 0, 0.068, 0.083],
        ],
        hair,
        0,
        9,
      );
    } else if (slim) {
      cross([cx - 0.082, cy + 0.06, 0], [cx - 0.135, cy - 0.045, 0], 0.054, hair, 0.038);
      cross([cx - 0.135, cy - 0.04, 0], [cx - 0.129, cy - 0.189, 0], 0.043, hair, 0.031);
    } else if (sample === 2) {
      cross([cx, cy + 0.047, 0], [cx, cy + 0.155, 0], 0.133, coat, 0.076, M.paint, 9);
      cross([cx, cy + 0.047, 0], [cx, cy + 0.061, 0], 0.134, 0x3d3835, 0.13, 0, 9);
      box([cx + 0.109, cy + 0.057, 0], 0.127, 0.019, 0.165, coat, M.paint);
    }
    if (step) S.HanWalkers.face(m, cx, cy, sample, skin, hair, shape);
    else if (!watching) {
      const shade = 0x332822;
      for (const side of [-1, 1]) {
        box([cx + 0.095, cy + 0.001, side * 0.031], 0.008, 0.009, 0.017, shade);
        cross(
          [cx - 0.008, cy - 0.023, side * 0.078],
          [cx - 0.008, cy + 0.013, side * 0.078],
          0.014,
          skin,
          0.018,
          0,
          5,
        );
      }
      cross([cx + 0.092, cy - 0.024, 0], [cx + 0.112, cy - 0.024, 0], 0.021, skin, 0.012, 0, 5);
      box([cx + 0.101, cy - 0.047, 0], 0.009, 0.005, 0.036, 0x8e5449);
    }
    if (!crew && !conductor && sample === 0 && pose !== 'seat-driver') {
      // A folded hood and drawstrings share the coat's instance tint.
      shape(
        [
          [lean - 0.126, collar - 0.163, 0, 0.03, 0.061],
          [lean - 0.119, collar - 0.078, 0, 0.047, 0.136],
          [lean - 0.073, collar + 0.011, 0, 0.086, 0.126],
          [lean - 0.052, collar + 0.037, 0, 0.057, 0.093],
        ],
        0xd1cecc,
        M.paint,
      );
      for (const s of [-1, 1])
        cross(
          [lean + 0.081, collar - 0.006, 0.051 * s],
          [lean + 0.124, collar - 0.132, 0.053 * s],
          0.005,
          0xd4cfba,
          0.004,
          0,
          3,
        );
    } else if ((watching || picnic || step) && sample === 2) {
      // Soft daypack and the two straps around the shoulders.
      shape(
        [
          [lean - 0.128, hip + 0.055, 0, 0.055, 0.103],
          [lean - 0.157, hip + 0.084, 0, 0.097, 0.152],
          [lean - 0.163, collar - 0.168, 0, 0.093, 0.15],
          [lean - 0.143, collar - 0.091, 0, 0.082, 0.127],
          [lean - 0.112, collar - 0.072, 0, 0.053, 0.081],
        ],
        0x816345,
        0,
        7,
      );
      for (const side of [-1, 1]) {
        const mid = [lean, collar - 0.004, side * 0.11],
          front = [lean + 0.108, collar - 0.093, side * 0.126];
        cross([lean - 0.131, collar - 0.132, side * 0.108], mid, 0.021, 0x4b4038, 0.021, 0, 4);
        cross(mid, front, 0.023, 0x58473a, 0.019, 0, 4);
        cross(front, [lean + 0.047, hip + 0.124, side * 0.157], 0.019, 0x6a4c37, 0.016, 0, 4);
      }
    }
    const upperEnd = m.count();
    // Each shin reaches its own support. A picnic pose folds both feet
    // back inside the blanket. The tank tiers are shallower than the Stand.
    const drop = pose.startsWith('seat-low') ? 0.384 : pose.startsWith('seat-bench') ? 0.474 : 0.599;
    for (const side of [-1, 1]) {
      const pelvis = [0, hip, side * 0.087];
      const leg = player?.legs(pelvis, side);
      const knee = leg
        ? leg.knee
        : picnic
          ? [0.23, 0.197, 0.318 * side]
          : seated
            ? [0.391, 0.478 - drop, side * 0.115]
            : [0.042 * side, 0.464, 0.112 * side];
      const foot = leg
        ? leg.foot
        : picnic
          ? [0.405, 0.085, 0.074 * side]
          : seated
            ? [0.467, 0.086 - drop, side * 0.132]
            : [-0.081 * side, 0.085, side * 0.139];
      if (step) S.HanWalkers.leg(m, step.step(side), denim, shoe, thin, shape);
      else if (player) {
        cross(pelvis, S.HanParks.mix(pelvis, knee, 0.68), 0.108 * thin, denim, 0.086 * thin, 0, 6);
        cross(S.HanParks.mix(pelvis, knee, 0.67), knee, 0.071 * thin, skin, 0.058 * thin);
        cross(knee, foot, 0.066 * thin, skin, 0.031 * thin);
        cross(S.HanParks.mix(knee, foot, 0.16), foot, 0.07 * thin, coat, 0.039 * thin, M.paint);
        cross(S.HanParks.mix(knee, foot, 0.147), S.HanParks.mix(knee, foot, 0.191), 0.071 * thin, 0xeedec1);
        // Rounded patella and calf meet both moving segments even
        // when the knee is folded back during the kick.
        const [x, y, z] = knee;
        shape(
          [
            [x, y - 0.066, z, 0.027, 0.03],
            [x, y - 0.025, z, 0.065 * thin, 0.06 * thin],
            [x + 0.004, y + 0.016, z, 0.068 * thin, 0.063 * thin],
            [x, y + 0.065, z, 0.029, 0.03],
          ],
          skin,
          0,
          7,
        );
        const [a, b, f] = foot;
        // The last ring on the instep overlaps the ankle. The toe is
        // 17 cm in front of the ankle, level with the ball at contact.
        const sole = [
          [a + 0.048, b - 0.081, f, 0.12, 0.054],
          [a + 0.048, b - 0.063, f, 0.127, 0.06],
        ];
        shape(sole, 0x1f2834);
        shape(
          [
            sole[1],
            [a + 0.048, b - 0.027, f, 0.122, 0.062],
            [a + 0.024, b - 0.003, f, 0.083, 0.056],
            [a - 0.003, b + 0.024, f, 0.055, 0.049],
          ],
          slim ? 0xffb940 : 0xf8e8cd,
        );
        for (const i of [0, 0.027, 0.054]) {
          const high = b + 0.026 - i * 0.447;
          cross([a + i, high, f - 0.034], [a + i, high, f + 0.034], 0.0047, 0x443b34, 0.0047, 0, 4);
        }
      } else {
        cross(pelvis, knee, 0.101 * thin, denim, 0.078 * thin, 0, 5);
        cross(knee, foot, 0.079 * thin, denim, 0.048 * thin, 0, 5);
        box(
          [foot[0] + 0.051, foot[1] - 0.078, foot[2]],
          0.224,
          0.087,
          0.119,
          shoe,
          0,
          picnic ? side * 1.52 : side * 0.104,
        );
      }
      let shoulder = [lean, collar - 0.054, side * 0.171 * thin];
      let elbow, hand;
      if (step) {
        shoulder = step.point(shoulder);
        [elbow, hand] = step.arm(shoulder, side);
      } else if (side === elbowOut || (conductor && side > 0)) {
        elbow = [lean + 0.105, collar + 0.16, side * 0.287];
        hand = [lean + 0.078, collar + 0.466, side * (conductor ? 0.429 : 0.238)];
      } else if (player) {
        const a = player.swing * side;
        const raised = player.kick ? 0.207 : 0.076;
        elbow = [lean - 0.064 - 0.496 * a, collar - 0.298 + raised * 0.31, side * (0.218 + raised)];
        hand = [elbow[0] + 0.242 - 0.173 * a, elbow[1] - 0.084 - a * 0.331, elbow[2] - 0.04 * side];
      } else if (pose === 'seat-driver') {
        elbow = [0.276, 0.368, side * 0.231];
        hand = [0.543, 0.405, side * 0.164];
      } else if (crew || conductor) {
        elbow = [lean + 0.043, collar - 0.299, side * 0.235];
        hand = [lean + 0.334, collar - (crew ? 0.375 : 0.096), side * 0.12];
      } else if (low) {
        elbow = [lean + 0.052, hip + 0.165, side * 0.218];
        hand = picnic ? [0.34, 0.241, side * 0.171] : [0.376, knee[1] + 0.108, side * 0.094];
      } else {
        elbow = [lean - 0.035, collar - 0.312, side * 0.207];
        hand = [lean + 0.139, collar - 0.527, side * 0.189];
      }
      if (step) {
        S.HanWalkers.sleeve(m, shoulder, elbow, hand, side, sample, skin, thin, shape);
        continue;
      }
      const arm = m.count();
      cross(
        shoulder,
        player ? S.HanParks.mix(shoulder, elbow, 0.604) : elbow,
        0.073 * thin,
        coat,
        0.058 * thin,
        M.paint,
        5,
      );
      if (player) {
        const wrist = S.HanParks.mix(shoulder, elbow, 0.632);
        cross(S.HanParks.mix(shoulder, elbow, 0.538), wrist, 0.071 * thin, 0xefebd9, 0.068 * thin);
        cross(S.HanParks.mix(shoulder, elbow, 0.633), elbow, 0.06 * thin, skin, 0.054 * thin);
      }
      if (crew || sample === 3 || conductor) {
        cross(elbow, H.add(elbow, H.sub(hand, elbow), 0.79), 0.062 * thin, coat, 0.049 * thin, M.paint, 6);
      }
      cross(elbow, hand, 0.058 * thin, skin, 0.036 * thin, 0, 5);
      cross(hand, H.add(hand, H.unit(H.sub(hand, elbow)), 0.077), 0.043, skin, 0.03, 0, 5);
      if (side === elbowOut && sample === 1) {
        box([hand[0] - 0.018, hand[1] - 0.012, hand[2]], 0.031, 0.177, 0.096, 0x14171d);
        box([hand[0] - 0.036, hand[1], hand[2]], 0.008, 0.124, 0.071, 0x78afd7, M.beacon);
      }
      if (side === 1 && conductor) {
        cross(
          [hand[0] - 0.034, hand[1], hand[2]],
          [hand[0] + 0.145, hand[1] + 0.073, hand[2]],
          0.017,
          0x393336,
          0.026,
          M.steel,
        );
        cross(
          [hand[0] + 0.141, hand[1] + 0.071, hand[2]],
          [hand[0] + 0.18, hand[1] + 0.091, hand[2]],
          0.041,
          0x2e3033,
          0.035,
          M.steel,
        );
      }
      if (side === elbowOut || conductor || crew) {
        // U.x isn't needed for fabric, the handset or the microphone.
        // Pack side, role and shoulder height into it for both render passes.
        const role = crew ? 4 : conductor ? 2 : 0;
        arms.push([arm, m.count(), -9 - role - (side > 0 ? 1 : 0) - shoulder[1]]);
      }
    }
    const mesh = m.finish();
    step?.fit(mesh, upperEnd);
    for (let k = 0; k < mesh.vertices.length; k += 12) {
      const v = mesh.vertices;
      if (v[k + 9] === 0 || v[k + 9] === M.paint) {
        v[k + 9] = v[k + 9] === 0 ? M.person : M.jersey;
        v[k + 11] = Math.max(0, (v[k + 1] + (low ? 0 : 0.01)) / (cy + 0.15));
      }
    }
    for (const [start, end, tag] of arms) for (let i = start; i < end; i++) mesh.vertices[12 * i + 10] = tag;
    return mesh;
  }

  // Park activity is repeatable for a given setting. Adding a person here
  // never inserts a walk edge or changes the avatar's physiological state.
  function population(g, setting) {
    const next = random(g.nodeul ? 8179 : 774),
      persons = [];
    function add(pose, p, yaw, c, animate = false) {
      const tone = c ?? wardrobe[Math.floor(next() * wardrobe.length)];
      persons.push({ pose, p, yaw, color: rgb(tone), phase: next() * 2 * pi, animate });
    }
    if (setting === 'quiet') return { persons, add };
    const party = setting === 'festival';
    if (g.nodeul) {
      const f = S.HanParks.nodeulFrame;
      for (const { x, a, b, run, top, i } of S.HanPavilions.seatRows(g.ground)) {
        if (next() > (party ? 0.85 : 0.39)) continue;
        const count = party ? 3 + Math.floor(next() * 6) : 1 + Math.floor(next() * 3);
        const line = a + 0.86 + next() * (b - a - 1.72 - (count - 1) * 0.81);
        for (let j = 0; j < count; j++) {
          const z = line + j * 0.81;
          // A standing visitor at the camera should keep a clear view.
          if (i >= 10 && z > 8.5 && z < 13.44) continue;
          const p = f.point(x - run / 2 + 0.191, z, top + 0.168);
          add('seat' + Math.floor(next() * 4), p, f.yaw + pi + (next() - 0.5) * 0.32);
        }
      }
      if (party) {
        // Use loose banks with a central aisle. Stay inside the lawn,
        // clear of the stage and of both pairs of shade trees.
        for (let row = 0; row < 19; row++) {
          for (const side of [-1, 1])
            for (let column = 0; column < 13; column++) {
              if (next() > 0.86 - row * 0.021) continue;
              const u = -85.82 + row * 1.257 + next() * 0.33,
                v = -6.6 + side * (1.06 + column * 0.99 + next() * 0.21);
              const facing = f.yaw + pi + Math.atan2(v + 6.6, u + 93.3) + (next() - 0.5) * 0.26;
              const cheered = next() < 0.32;
              add(
                (cheered ? 'wave' : 'crowd') + Math.floor(next() * 4),
                f.point(u, v, g.ground + 0.037),
                facing,
                undefined,
                true,
              );
            }
        }
      }
    } else {
      const f = S.HanParks.seonyuFrame;
      const theatre = tank(g),
        heading = theatre.yaw;
      for (const { r, h } of S.HanGarden.tiers(5)) {
        const spaces = Math.floor((2 * pi * r) / 0.96);
        for (let j = 0; j < spaces; j++) {
          const angle = (2 * pi * j) / spaces;
          const x = (r + 0.21) * Math.cos(angle);
          // Keep the entrances and the overhead walking deck free.
          if (Math.abs(x) < 2.12 || next() > (party ? (x > 0 ? 0.61 : 0.12) : 0.046)) continue;
          const p = theatre.point(x, (r + 0.21) * Math.sin(angle), h);
          add('seat-low' + Math.floor(next() * 4), p, pi + angle + heading);
        }
      }
      // Paired seats beneath the slatted shades at the river lookout.
      for (const v of [1, 16, 44, 60, 76]) {
        const u = -235.3 - (v + 22) * 0.0417;
        for (const step of [-0.92, 0.03, 0.98]) {
          if (next() < 0.51) continue;
          add('seat-bench' + Math.floor(next() * 3), f.point(u - 0.008, v + step, 14.574), f.yaw + pi);
        }
      }
      for (const [j, [u, v]] of S.HanGarden.benches.entries()) {
        if (j === 4 || next() < 0.22) continue;
        add('seat-bench' + (j % 3), f.point(u - 0.43, v, 10.404), f.yaw + pi * 0.5);
      }
      for (const [j, [p, heading]] of (S.HanYanghwa?.seats() || []).entries()) {
        add('seat-bench' + (j % 3), p, heading);
      }
    }
    return { persons, add };
  }
  function tank(g) {
    const [x, z, a, b] = S.HanGarden.pits[5];
    const center = S.HanParks.seonyuFrame.point((x + a) * 0.5, (z + b) * 0.5, 7.25);
    const [u, v] = g.byId.get(304321886).points;
    return H.frame(center[0], center[2], Math.atan2(v[2] - u[2], v[0] - u[0]) + pi * 0.5);
  }
  function picnic(m, add, y) {
    const frame = S.HanParks.nodeulFrame;
    const next = random(122);
    const colors = [0xb56258, 0x758ca5, 0xeee5cc, 0x77928b, 0xe2b37f];
    const sites = [
      [-88.2, -18.4],
      [-90.7, -8.2],
      [-94.5, 2.5],
      [-82.2, 3.2],
      [-77, -28.5],
      [-73.4, 16.8],
      [-71.1, -4.1],
      [-67, 7],
      [-64, -15.9],
      [-62, 17.6],
      [-67.2, -26.5],
      [-78.6, -12.7],
      [-75.9, 8.95],
      [-61.8, -4.0],
      [-84.1, -5.2],
      [-84.35, -27.6],
      [-79.5, 15.6],
      [-63.4, -33.6],
      [-70.5, -19.3],
    ];
    for (const [i, [u, v]] of sites.entries()) {
      const yaw = frame.yaw + next() * pi;
      const pt = H.transform(frame.point(u, v, y + 0.037), yaw);
      m.box(pt(0, 0, 0), 2.31, 0.027, 2.24, colors[i % colors.length], M.fabric, yaw);
      const count = 1 + Math.floor(next() * 3.63),
        start = next() * pi;
      for (let j = 0; j < count; j++) {
        const a = start + (2 * pi * j) / count;
        add('mat' + Math.floor(next() * 4), pt(0.74 * Math.cos(a), 0.027, 0.74 * Math.sin(a)), yaw + pi + a);
      }
      // A folded bag, paper cup and lid rest on each blanket.
      m.box(pt(0, 0.028, -0.098), 0.236, 0.092, 0.177, 0xc6a57e, M.wood, yaw);
      m.rod(pt(0.054, 0.03, 0.128), pt(0.054, 0.202, 0.128), 0.053, 0xf1dfc3, 0, 7, 0.065, true);
      m.rod(pt(0.054, 0.199, 0.128), pt(0.054, 0.214, 0.128), 0.069, 0xf5f2e7, 0, 7, 0.067, true);
    }
  }
  S.HanVisitors = Object.freeze({ body, population, picnic, tank });
})(globalThis.HWMStudio);
