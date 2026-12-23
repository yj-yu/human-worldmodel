/* Follow the visit around the narrow aisle. Project the pose into the
 * free viewport between the readout and the transport. Never modify the
 * player to make room for a lens. Both directions use the same rig. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh;
  const clip = (x, a, b) => Math.min(b, Math.max(a, x));
  const mix = (a, b, u) => a + (b - a) * u;
  const smooth = (x) => {
    const u = clip(x, 0, 1);
    return u * u * (3 - 2 * u);
  };
  function camera(scene, aspect, h, sweep) {
    const p = S.HomeBed.frame(scene.action, scene.heading);
    const [x, z] = p.center;
    const { fold, recline: q, quilt } = p;
    const turn = smooth((q - 0.21) / 0.73);
    const near = smooth(quilt);
    const orbit = scene.orbit;
    // From the foot of the bed see both heels. Move up to the shoulders
    // only once the blanket is in hand. On a small screen retain the lamp
    // but keep the sleeper near the centre of the free space.
    const focus = [x - 0.109 * fold * (1 - turn), mix(1.007, 0.946, fold), z - 0.348 * near];
    const pivot = focus.slice();
    const eye = [
      mix(2.146, 2.295, near),
      1.518 + 0.152 * fold + 0.669 * turn - 0.31 * near,
      Math.min(0.534, z + 1.974 - 0.47 * turn - 0.836 * near),
    ];
    let boom = M.sub(eye, pivot);
    const zoom = orbit?.zoom ?? scene.zoom ?? 1;
    if (orbit) {
      const yaw = Math.atan2(-boom[0], boom[2]) + orbit.azimuth;
      const angle = Math.atan2(boom[1], Math.hypot(boom[0], boom[2]));
      const pitch = clip(angle + orbit.tilt, mix(-0.223, 0.133, q), 1.354);
      const len = 1.721 - 0.451 * near,
        side = len * Math.cos(pitch);
      const desired = (a, b) => [
        -side * Math.sin(a),
        clip(len * Math.sin(b), 0.755 - pivot[1], 2.556 - pivot[1]),
        side * Math.cos(a),
      ];
      boom = desired(yaw, pitch);
      if (sweep(pivot, boom, 0.049) * Math.hypot(...boom) < 0.626) {
        // Walk along the open arc instead of passing through the wall.
        let best = 0;
        search: for (let i = 0; i < 15; i++)
          for (const sign of [1, -1]) {
            const ray = desired(yaw + (sign * i * Math.PI) / 14, pitch);
            const d = sweep(pivot, ray, 0.049) * Math.hypot(...ray);
            if (d > best) {
              best = d;
              boom = ray;
            }
            if (d > 0.832) break search;
          }
      }
    }
    const clearance = sweep(pivot, boom, 0.049);
    const offset = M.scale(boom, clearance);
    const distance = Math.hypot(...offset);
    const camera = M.add(pivot, offset);
    const view = S.Math.Mat4.lookAt(camera, pivot, [0, 1, 0]);
    const { top, bottom, side } =
      scene.followFrame ??
      (scene.actorFrame
        ? { top: 0, bottom: 0, side: 0 }
        : { top: Math.min(0.185, 86 / h), bottom: Math.min(0.31, 143 / h), side: 0 });
    const lane = side ?? 0;
    const room = clip(1 - top - bottom, 0.187, 1);
    const across = scene.actorFrame
      ? scene.actorFrame.width / (aspect * h)
      : clip(1 - Math.abs(lane), 0.33, 1);
    let loX = Infinity,
      hiX = -Infinity,
      loY = Infinity,
      hiY = -Infinity;
    function point(v, r = 0) {
      const a = S.Math.Vec3.transformMat4(v, view);
      const z = Math.max(0.155, -a[2]);
      loX = Math.min(loX, (a[0] - r) / z);
      hiX = Math.max(hiX, (a[0] + r) / z);
      loY = Math.min(loY, (a[1] - r) / z);
      hiY = Math.max(hiY, (a[1] + r) / z);
    }
    const posed = (v) => M.add([x, 0, z], M.apply(v, M.basis(-p.angle, 0, 0)));
    const { root, y } = p.gait;
    const torso = (v) => posed(M.add([root.x, y, 0], M.apply(v, M.basis(root.chest, root.bend, -root.lean))));
    point(torso(p.skull || [0, 0.684, -0.022]), 0.168);
    for (const f of p.gait.feet) {
      point(torso([0.198 * f.side, 0.413, 0]), 0.142);
      point(posed([0.317 * f.side, y + 0.101, 0.014]), 0.088);
      // On a phone an elbow can extend beyond both the head and soles
      // as the arm reaches behind. Frame the actual forearm and heel.
      const shoulder = M.add(
        [root.x, y, 0],
        M.apply([0.168 * f.side, 0.45, 0], M.basis(root.chest, root.bend, -root.lean)),
      );
      const arm = S.HomeBed.arm(p, f, shoulder);
      point(posed(arm.elbow), 0.099);
      point(posed(arm.wrist), 0.069);
      point(posed(arm.tip), 0.048);
      // A stable floor reference during the first contact prevents head
      // bob from pumping the lens as support transfers from heel to toe.
      const fixed = [x + 0.186 * f.side, 0, z + 0.232];
      const foot = posed([f.ankle[0], f.ankle[1] - 0.081, f.ankle[2] - 0.116]);
      const stable = foot.map((v, i) => mix(fixed[i], v, fold));
      const frame = (v) =>
        point(
          v.map((a, i) => mix(a, pivot[i], near)),
          0.092 * (1 - near),
        );
      frame(stable);
      frame(posed(f.knee));
    }
    point(pivot, 0.326);
    const width = Math.max(((hiX - loX) * 0.57) / (across * aspect), ((hiY - loY) * 0.539) / room);
    const ratio = orbit ? 1.274 : 1;
    const tangent = Math.max(0.247 / distance, width) / (clip(zoom, 0.52, 2.6) * ratio);
    const shift = [
      ((hiX + loX) * 0.5) / (aspect * tangent) + lane,
      ((hiY + loY) * 0.5) / tangent + top - bottom,
    ];
    return {
      eye: camera,
      target: pivot,
      pivot,
      body: true,
      detail: !!orbit || near > 0.64,
      distance,
      settling: false,
      fit: true,
      shift,
      fov: 2 * Math.atan(tangent),
    };
  }
  S.HomeBedLens = Object.freeze({ camera });
})(globalThis);
