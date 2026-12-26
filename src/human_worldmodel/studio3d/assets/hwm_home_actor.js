/* Articulated, clothed figure for the apartment cutaway. The pose describes
 * visible activity only. Physiology is advanced solely by HomeDay. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    T = S.HomeMesh.Mat;
  const pi = Math.PI,
    skin = 0xc98760,
    shirt = 0x327272,
    trim = 0x194a4d,
    denim = 0x374761;
  function seat(id, kind) {
    if (id === 'hob') return { p: [-3.118, 2.923], height: 1.523, yaw: pi + 0.137, pitch: -0.987 };
    if (id === 'sink' && kind === 'dishes')
      return { p: [-4.176, 0.387], height: 1.53, yaw: -pi / 2, pitch: -1.146 };
    if (id === 'sink' && kind === 'water')
      return { p: S.HomeCup.sink.eye, height: 1.539, yaw: -pi / 2, pitch: -0.727 };
    if (id === 'bed' && kind === 'asleep')
      return { p: [3.075, -3.09], height: 1.08, yaw: pi - 0.126, pitch: 0.171 };
    return {
      basin: { p: [4.292, 2.952], height: 1.521, yaw: pi / 2, pitch: -0.762 },
      table: { p: [-2.51, -0.284], height: 1.251, yaw: 0, pitch: -0.583 },
      bed: { p: [3.51, -1.6], height: 1.386, yaw: pi, pitch: -0.22 },
      desk: { p: [4.198, -0.31], height: 1.258, yaw: pi / 2, pitch: -0.66 },
      toilet: { p: [3.14, 2.964], height: 1.146, yaw: 0, pitch: -0.41 },
      sofa: { p: [1.079, -1.82], height: 1.172, yaw: -pi / 2, pitch: -0.298 },
      bike: { p: [0.421, 2.925], height: 1.711, yaw: 0, pitch: -0.824 },
    }[id];
  }
  // The foot and crank share a contact point. Cadence drives the short
  // animation in real seconds, not the accelerated simulation clock.
  function pedal(action, side) {
    return S.HomePedal.position(action, side);
  }
  function crank(action) {
    const m = S.HomeMesh.create(),
      P = S.HomePedal;
    const [cx, cy, cz] = P.axle;
    const dark = 0x383639,
      steel = 0x9c9a98;
    m.part(4, () => {
      m.rod([cx - 0.092, cy, cz], [cx + 0.092, cy, cz], 0.051, dark, T.metal, 24);
      for (const side of [-1, 1]) {
        const {
          centre: [x, y, z],
          pitch,
        } = P.platform(action, side);
        const sx = cx + 0.074 * side,
          out = cx + 0.09 * side;
        m.rod([sx, cy, cz], [sx, y, z], 0.019, steel, T.metal, 12, 0.013);
        m.rod([sx, cy, cz], [out, cy, cz], 0.032, 0x666669, T.metal, 18);
        m.rod([out, cy, cz], [out + 0.006 * side, cy, cz], 0.013, steel, T.metal, 6);
        m.rod([cx + 0.06 * side, y, z], [x, y, z], 0.011, 0x68676b, T.metal, 12);
        m.group(
          x,
          y,
          z,
          0,
          () => {
            const h = P.halfThickness;
            m.box(0.014 * side, 0, 0, 0.119, h * 2, 0.089, dark, T.metal, 0.007);
            for (const sign of [-1, 1]) {
              m.box(0.014 * side, 0, 0.0445 * sign, 0.076, 0.012, 0.0037, 0xe99736, T.metal, 0.0018);
              m.rod(
                [0.071 * side, 0, 0.031 * sign],
                [0.076 * side, 0, 0.031 * sign],
                0.005,
                steel,
                T.metal,
                8,
              );
            }
            m.rod([0.066 * side, 0, 0], [0.077 * side, 0, 0], 0.009, steel, T.metal, 12);
          },
          0,
          pitch,
        );
      }
    });
    return m.patches;
  }
  const { stride } = S.HomeGait;
  function foot(phase, side, walking) {
    return walking ? S.HomeGait.frame(phase).feet[side > 0 ? 1 : 0].ankle : [0.089 * side, 0.097, side * 0.026];
  }
  function floorPose({
    p,
    heading,
    phase,
    walking,
    support,
    action,
    guide,
    direction,
    pivot,
    sway,
    reach,
    tray,
    opening,
  }) {
    if (action?.kind === 'asleep' && !action.transfer)
      return {
        center: [3.076, -2.48],
        angle: pi,
        legs: [],
        contact: [
          [2.971, -1.689, 0.776],
          [3.18, -1.689, 0.776],
        ],
      };
    const bike = action?.kind === 'ergometer',
      table = action?.id === 'table';
    const chair = action?.transfer
        ? S.HomeBed.frame(action, heading)
        : action?.id === 'sofa'
          ? S.HomeChair.frame(action, heading)
          : action?.id === 'toilet'
            ? S.HomeBath.frame(action, heading)
            : null,
      bed = action?.id === 'bed',
      desk = action?.id === 'desk';
    const basin = action?.kind === 'wash';
    const filling = action?.id === 'sink' && ['water', 'dishes'].includes(action.kind);
    const cooking = action?.id === 'hob';
    const center = cooking
      ? S.HomeMap.stations.hob[0]
      : filling
        ? S.HomeCup.sink.feet
        : basin
          ? S.HomeMap.stations.basin[0]
          : table
            ? seat('table').p
            : bike
              ? S.HomePedal.centre
              : chair
                ? chair.center
                : bed
                  ? [3.51, -1.6]
                  : desk
                    ? [4.21, -0.324]
                    : p;
    const angle = cooking
      ? pi
      : filling
        ? -pi / 2
        : bike || table
          ? 0
          : chair
            ? chair.angle
            : bed
              ? pi
              : desk || basin
                ? pi / 2
                : heading;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const freeStep =
      !action &&
      !guide &&
      !pivot &&
      !reach &&
      !tray?.length &&
      S.HomeMap?.free(p, S.HomeMap.radius, opening) &&
      !S.HomeMap.free(p, 0.85);
    const gait = action
      ? (chair?.gait ?? null)
      : (support ??
        (walking
          ? S.HomeGait.frame(phase, { guide, p, heading, direction, freeStep, opening })
          : S.HomeGait.stand(pivot, { p, heading, freeStep, opening, sway: !reach && !tray?.length && sway })));
    const feet = bike ? S.HomePedal.pose(action) : gait?.feet;
    const legs = feet
      ? feet.map((f) => f.ankle)
      : [-1, 1].map((side) => {
          if (bed) return [0.09 * side, 0.19, -0.441];
          const ankle = desk || table ? [0.09 * side, 0.097, -0.441] : foot(phase, side, false);
          ankle[1] += S.HomeGait.floorLevel(
            { p: center, heading: angle },
            ankle[0],
            ankle[2],
            -side * 0.055,
            side,
          );
          return ankle;
        });
    const contact = legs.map(([x, y, z], i) => {
      const [dx, dz, h] = gait ? gait.feet[i].anchor : [x, z - 0.043, y - 0.097];
      return [center[0] + dx * c - dz * s, center[1] + dx * s + dz * c, h];
    });
    return { center, angle, legs, contact, gait, chair, feet };
  }
  // Four samples under each sole. Use the posed heel, arch, ball and
  // toe for contact shading while the sound system keeps the stationary
  // footprint. Transform from the shoe to the apartment floor.
  const flat = S.HomeGait.shoe();
  function soles({ center, angle, legs, feet }) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const samples = new Float32Array(24);
    if (!legs.length) return samples.fill(10);
    let offset = 0;
    for (const [i, [x, y, z]] of legs.entries()) {
      const f = feet?.[i];
      const boot = f?.boot || flat;
      const turn = f?.toeOut ?? (i ? -0.055 : 0.055);
      const a = Math.cos(turn),
        b = Math.sin(turn);
      for (const [u, h, shift] of S.HomeSneaker.pads) {
        const [dy, dz] = boot.below(u, h);
        const inset = i ? -shift : shift;
        const dx = x + dz * b + inset * a;
        const d = z + dz * a - inset * b;
        samples[offset++] = center[0] + dx * c - d * s;
        samples[offset++] = center[1] + dx * s + d * c;
        samples[offset++] = Math.max(0, y + dy);
      }
    }
    return samples;
  }
  // All targets are in body coordinates, relative to the hips. Account
  // for the rotations of the torso, neck and utensil in that order.
  function mealPose(dish, lean) {
    const { drink, spoon, reach } = dish;
    const pitch = dishPitch(dish);
    const angle = pitch - lean;
    const [x, y, z] = S.HomeAvatar.lipTarget;
    const lips = [
      x,
      0.684 * Math.cos(lean) - 0.022 * Math.sin(lean) + y * Math.cos(angle) - z * Math.sin(angle),
      -0.684 * Math.sin(lean) - 0.022 * Math.cos(lean) + y * Math.sin(angle) + z * Math.cos(angle),
    ];
    if (dish.sticks) {
      const hold = S.HomeNoodles.pose(dish, 0.617, lips);
      return { ...hold, pitch, wrist: S.HomeMesh.add(hold.grip, palm(dish)) };
    }
    const tip = S.HomeKitchen.contact(dish);
    const rest = [spoon ? 0.079 : 0.12, 0.33, -0.421];
    const start = dish.frame
      ? S.HomeServing.position(dish, 0.617, rest)
      : S.HomeCup.start(dish, S.HomeCup.sink.feet, 0.932, rest);
    const grip = start.map((v, i) => v + reach * (lips[i] - tip[i] - v));
    // Let the rim clear the chin before lowering the arm. The arc
    // vanishes both at the tap and at lip contact.
    if (drink) grip[2] -= 0.152 * reach * (1 - reach);
    const wrist = S.HomeMesh.add(grip, palm(dish));
    return { pitch, lips, grip, wrist };
  }
  function palm({ width, tilt, wrist, axes }) {
    if (wrist) return S.HomeMesh.apply(wrist, axes);
    const c = Math.cos(tilt),
      s = Math.sin(tilt);
    return [width + 0.063, -0.043 * c - 0.046 * s, -0.043 * s + 0.046 * c];
  }
  function leanAtTap(d) {
    return 0.035 + 0.322 * (1 - d.depart);
  }
  // The inspection camera and the actor share this pose. The organ pass
  // takes its axes from the nested, posed mesh itself, including supine rest.
  function trunk({ action, reach: pull }, { gait }, dish = S.HomeKitchen.describe(action), wash) {
    const table = action?.id === 'table',
      bed = action?.id === 'bed',
      cycling = action?.kind === 'ergometer';
    const sits = table || bed || action?.id === 'desk' || action?.id === 'sofa';
    if (!wash && action?.kind === 'wash') wash = S.HomeWash.pose(action.phase);
    if (!wash && action?.kind === 'dishes') wash = S.HomeDishes.pose(action.phase);
    if (!wash && action?.kind === 'cook') wash = S.HomeHobRender?.pose(action.heating, action.phase);
    const hips = gait
      ? gait.y
      : cycling
        ? S.HomePedal.height
        : sits
          ? bed
            ? 0.784
            : table
              ? 0.617
              : 0.596
          : 0.932;
    const core = pull ? { ...gait.root, lean: pull.lean, bend: pull.bend } : gait?.root;
    const lean = core
      ? core.lean
      : dish?.sticks
        ? 0.16 + 0.118 * dish.reach
        : dish?.frame
          ? (table ? 0.13 : 0.048) + 0.096 * (dish.reach ?? 0)
          : dish?.filling
            ? leanAtTap(dish)
            : wash
              ? wash.lean
              : cycling
                ? 0.378
                : sits
                  ? 0.081
                  : 0.035;
    const torso = [core?.x || 0, hips, core?.z || 0];
    const turn = core?.chest || 0,
      bend = core?.bend || 0;

    return { core, hips, lean, turn, bend, torso };
  }
  // Two unloaded 60 mm foam blocks. Their central compliance is a
  // drawing convention. No pressure estimate is inferred from the markers.
  const pads = new Map();
  function balancePad(side) {
    if (pads.has(side)) return pads.get(side);
    const { create, add, sub, unit, scale } = S.HomeMesh;
    const mesh = create();
    const dims = [0.262, 0.06, 0.424],
      steps = [21, 5, 31];
    const r = 0.012;
    for (let k = 0; k < 3; k++)
      for (const sign of [-1, 1]) {
        const a = (k + 1) % 3,
          b = (k + 2) % 3;
        mesh.patch(steps[a], steps[b], dims[a], dims[b], 0x358e92, T.rug, (u, v) => {
          const p = [0, 0, 0];
          p[k] = (sign * dims[k]) / 2;
          p[a] = (u - 0.5) * dims[a];
          p[b] = sign * (v - 0.5) * dims[b];
          const core = p.map((c, i) => Math.sign(c) * Math.min(Math.abs(c), dims[i] / 2 - r));
          const [nx, ny, nz] = unit(sub(p, core));
          const [x, y, z] = add(add(core, scale([nx, ny, nz], r)), [side * 0.134, 0.03, -0.054]);
          // Smoothly transition from the level shoe bed to the free rim.
          // Normals are transformed by the inverse transpose of this strain.
          const dx = x - side * 0.087,
            dz = z - Math.max(-0.158, Math.min(0.04, z));
          const d = Math.hypot(dx, dz);
          const f = Math.min(1, Math.max(0, (d - 0.066) / 0.041));
          const h = 0.85 + 0.15 * f * f * (3 - 2 * f);
          const slope = (ny * y * 0.9 * f * (1 - f)) / (0.041 * h * Math.max(d, 1e-6));
          return [[x, h * y, z], unit([nx - slope * dx, ny / h, nz - slope * dz])];
        });
      }
    pads.set(side, mesh.patches);
    return mesh.patches;
  }
  // A folded, pinched header and a continuous quilt share a material
  // coordinate system, even along the overhang. Cache the two respiratory
  // endpoints so movement only needs the same interpolation as the shirt.
  let covers;
  function bedding(rise) {
    const cloth = S.HomeMesh.create();
    const { sub, cross, unit } = S.HomeMesh,
      wave = Math.sin;
    const gaussian = (v) => Math.exp(-v * v);
    function sheet(u, v) {
      const dx = (u - 0.5) * 1.074;
      const side = dx + 0.022 * wave(v * 7.33);
      const turn = 1 / (1 + Math.exp((0.42 - v) * 13));
      const chest = (0.048 + rise) * gaussian((v - 0.097) / 0.224) * gaussian(dx / 0.241);
      const trunk = 0.239 * Math.exp(-((side / 0.348) ** 4)) * (1 - 0.666 * turn);
      const knee = gaussian((dx - 0.108) / 0.108) + gaussian((dx + 0.092) / 0.11);
      const leg = 0.086 * knee * (0.72 + 0.34 * Math.cos(v * 12.47)) * turn;
      const crown = 0.017 * gaussian((v - 0.023) * 48);
      const pleats =
        0.023 * wave((dx + v * 0.33) * 34) * gaussian((dx - 0.19) / 0.29) +
        0.018 * Math.cos((dx - v * 0.19) * 24) * gaussian((dx + 0.173) / 0.24);
      // Gathered fabric beside the shoulders and knees. Individual darts
      // start and fade inside the cloth instead of running edge to edge.
      const pull = dx + 0.088 * wave(v * 8.6 + 0.5);
      const darts =
        0.016 *
          wave(59 * pull + 0.52 * wave(112 * pull)) *
          gaussian((v - 0.34) / 0.255) *
          gaussian((Math.abs(dx) - 0.255) / 0.14) +
        0.009 * wave(59 * v - 22 * dx + wave(36 * dx)) * gaussian((v - 0.7) / 0.208);
      const fold = 0.018 * gaussian((v - 0.133) * 45) - 0.013 * gaussian((v - 0.152) * 54);
      const cell = (v - 0.14) * 6.2;
      const channels =
        (0.5 + 0.5 * Math.cos(2 * pi * cell)) ** 6 + (0.5 + 0.5 * Math.cos(2 * pi * 5 * u)) ** 6;
      const quilt = v > 0.145 ? 0.008 * (1 - channels) : 0;
      const hang = Math.max(0, v - 0.885) / 0.115;
      const hem = Math.abs(dx) / 0.605;
      const y =
        0.737 +
        trunk +
        leg +
        chest +
        crown +
        fold +
        pleats * (0.455 + 0.54 * turn) +
        darts +
        quilt -
        0.208 * hang * hang -
        0.362 * hem ** 9 +
        0.012 * wave(13 * v + 1.47) * hem ** 3;
      return [
        3.075 + dx + 0.014 * wave(16 * v) * hem ** 5,
        y,
        -2.869 + v * 1.466 + 0.018 * Math.cos(18 * dx) + 0.007 * wave(7 * v + 23 * dx),
      ];
    }
    const nx = 80;
    function strip(low, high, n, col) {
      cloth.patch(nx, n, 1.074, 1.466 * (high - low), col, T.linen, (u, t) => {
        const v = low + (high - low) * t,
          d = 0.0002;
        const vertical = sub(sheet(u, v + d), sheet(u, v - d));
        const along = sub(sheet(u + d, v), sheet(u - d, v));
        return [sheet(u, v), unit(cross(vertical, along))];
      });
      Object.assign(cloth.patches.at(-1), { region: 13, margin: [low, high - low] });
    }
    strip(0, 0.042, 5, 0xe8e1cd);
    strip(0.042, 0.048, 1, 0x546e65);
    strip(0.048, 0.056, 1, 0xeae4dc);
    strip(0.056, 0.067, 1, 0x57796f);
    strip(0.067, 0.14, 10, 0xe8e1cd);
    strip(0.14, 1, 100, 0xddd9ca);
    // Curve the header down behind the chest. Use the local normal of
    // the upper surface to avoid a sharp change around the shoulders.
    cloth.patch(nx, 9, 1.074, 0.15, 0xc4b79d, T.linen, (u, v) => {
      const p = sheet(u, 0),
        a = v * pi * 0.5;
      const side = sub(sheet(u + 0.0001, 0), sheet(u - 0.0001, 0));
      const normal = unit(cross([0, 0.205 * Math.sin(a), 0.041 * Math.cos(a)], side));
      return [[p[0], p[1] - 0.238 * (1 - Math.cos(a)), p[2] - 0.041 * Math.sin(a)], normal];
    });
    return cloth.patches;
  }
  // These transforms are used both when drawing a head and locating
  // the air immediately in front of it. Never rebuild the avatar mesh
  // to inspect a route. Keep dish contact and the head pitch identical.
  function headTurn(group, head, { core, turn, bend, lean }, chair, pull, wash, watch, pitch) {
    group(
      ...(chair?.skull || core?.neck?.tip || [0, 0.684, -0.022]),
      chair?.yaw ?? pull?.look ?? -turn * 0.83 - 0.19 * (chair?.relax || 0),
      head,
      chair?.roll ?? -bend * 0.79,
      chair?.pitch ??
        (chair
          ? -0.0189 + 0.47 * (lean - 0.035) - 0.151 * (chair.relax || 0)
          : pull
            ? (lean - 0.035) * 0.74 - 0.0189
            : wash
              ? -0.326
              : watch
                ? -0.021 - watch.limb.t * 0.54
                : (pitch ?? -lean * 0.54)),
    );
  }
  function cookingOrWashing(action, pot) {
    const kind = action?.kind,
      t = action?.phase || 0;
    const dishes = kind === 'dishes' ? S.HomeDishes.pose(t) : null;
    const cooking = kind === 'cook' ? S.HomeHobRender?.pose(pot, t) : null;
    const wash = kind === 'wash' ? S.HomeWash.pose(t) : dishes || cooking;

    return { cooking, dishes, wash };
  }
  function dishPitch({ drink, reach, tilt }) {
    // Extend the neck as the remaining volume shrinks and the mug
    // tilts. Keep the high side of the rim clear of the nose.
    return -0.23 + (drink ? 0.343 : 0.16) * reach + (drink ? 0.76 * Math.max(0, tilt - 0.665) : 0);
  }
  function bedRise(motion, coarse, t) {
    return motion
      ? S.HomeAvatar.shirt(coarse).height(motion.volume) * 0.00076
      : 0.0045 * Math.sin(2 * pi * t);
  }
  function bedTurn(group, rise, draw) {
    group(3.075, 0.848 + rise, -2.484, pi, draw, 0, pi / 2);
  }
  function bedHead(group, head, action) {
    group(0, 0.657, -0.054, action.awake ? 0.061 : -0.13, head, -0.084, action.awake ? -0.16 : -0.105);
  }
  // Head-local coordinates, metres. A sampling point a few centimetres
  // in front of the nose is a geometric convention, with no airway flux.
  const nose = Object.freeze([0, -0.038, -0.14]);
  function airway(scene, axes = null) {
    const { action, reach, wrist, motion, coarse, pot } = scene;
    const { group, world } = S.HomeMesh.create();
    let point;
    const read = () => {
      point = world(nose);
      if (axes) {
        const o = world([0, 0, 0]);
        const axis = (v) => S.HomeMesh.sub(world(v), o);
        axes.forward = axis([0, 0, -1]);
        axes.right = axis([1, 0, 0]);
        axes.up = axis([0, 1, 0]);
      }
    };
    if (action?.kind === 'asleep' && !action.transfer) {
      const rise = bedRise(motion, coarse, action.phase || 0);
      bedTurn(group, rise, () => bedHead(group, read, action));
    } else {
      const placement = floorPose(scene);
      const {
        center: [x, z],
        angle,
        chair,
      } = placement;
      const dish = S.HomeKitchen.describe(action);
      const { wash } = cookingOrWashing(action, pot);
      const body = trunk(scene, placement, dish, wash);
      group(x, 0, z, -angle, () =>
        group(
          ...body.torso,
          body.turn,
          () => headTurn(group, read, body, chair, reach, wash, wrist, dish ? dishPitch(dish) : null),
          body.bend,
          -body.lean,
        ),
      );
    }
    return point;
  }
  function build({
    p,
    opening,
    heading,
    phase,
    walking,
    support = null,
    guide,
    direction,
    pivot,
    sway,
    plan,
    action,
    reach: pull = null,
    tray,
    trayPlate,
    leftover,
    dishes: queue = [],
    pot = null,
    height = 1.54,
    yaw,
    coarse = false,
    motion = null,
    detail = false,
    occlusion = null,
    headFrame = null,
    shades = null,
    section = null,
    wrist: watch = null,
  }) {
    const m = S.HomeMesh.create(undefined, coarse);
    const { group, part, rod, ball, lathe, arc } = m;
    const kind = action?.kind;
    const t = action?.phase || 0;
    const placement = action?.transfer
      ? floorPose({
          p,
          heading,
          phase,
          walking,
          action,
          guide,
          direction,
          pivot,
          sway,
          reach: pull,
          tray,
          opening,
        })
      : null;
    const bedPose = placement?.chair;
    const typing = action?.typing ? S.HomeTyping.pose(action.typing, t) : null;
    // Soft indirect shadows use twelve tapered capsules in the posed
    // figure. The first six cover the torso, head, thighs and hands.
    if (occlusion) occlusion.fill(0);
    if (shades) shades.fill(0);
    function capsule(index, a, b, ra, rb) {
      if (occlusion) occlusion.set([...m.world(a), ra, ...m.world(b), rb], index * 8);
    }
    const { cooking, dishes, wash } = cookingOrWashing(action, pot);
    const dish = S.HomeKitchen.describe(action);
    const board = tray?.length && !action ? S.HomeTray.pose(phase, walking) : null;
    const reach = dish?.reach || 0;
    function limbs(a, b, r, r2, c) {
      rod(a, b, r, c, T.linen, 10, r2, false);
      ball(...b, r2, r2, r2, c, T.linen, 10);
    }
    // Rounded fabric folds follow the segment rather than the world axes.
    const along = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    function cuff(a, b, start, end, r1, r2, color) {
      rod(along(a, b, start), along(a, b, end), r1, color, T.linen, 16, r2, false);
    }
    // Only these ranges can receive the cutaway. Hands, food, furniture
    // and the head still occlude it via the ordinary room depth buffer.
    function register() {
      if (!section) return;
      const o = m.world([0, 0, 0]);
      const axis = (p) => S.HomeMesh.sub(m.world(p), o);
      section.matrix = new Float32Array([
        ...axis([1, 0, 0]),
        0,
        ...axis([0, 1, 0]),
        0,
        ...axis([0, 0, 1]),
        0,
        ...o,
        1,
      ]);
    }
    function cover(from) {
      if (section) for (let i = from; i < m.patches.length; i++) m.patches[i].section = true;
    }
    // Receiving ranges for the joint study stop at the wrist and ankle.
    // Keep the palm, watch, shoe and anything in the hand as real occluders.
    function limb(from, side, leg = false) {
      if (section)
        for (let i = from; i < m.patches.length; i++) m.patches[i].limb = (side < 0 ? 1 : 2) + (leg ? 2 : 0);
    }
    function sweatshirt() {
      // A wider ribbed hem covers the trouser waist through hip rotation.
      S.HomeAvatar.shirt(coarse).pose(m, motion?.volume ?? 0);
      lathe(
        0,
        0,
        0,
        [
          [0.179, -0.061],
          [0.189, -0.056],
          [0.19, -0.012],
          [0.185, -0.008],
        ],
        trim,
        T.linen,
        28,
        0.745,
      );
      for (const h of [-0.05, -0.034, -0.018])
        arc(0, h, 0, 0.189, 0.141, 0.0018, 0x326964, T.linen, 0, 2 * pi, 24);
      S.HomeAvatar.collar(m);
    }
    // Convert the shared world point to head coordinates after the
    // pelvis, torso, neck and head have all been posed.
    let focus = null,
      focusWeight = 1;
    function head() {
      const jaw = dish ? S.HomeJaw.pose(dish) : null;
      const eye = m.world([0, 0, 0]);
      let target = [0, -0.061, -2.6];
      // The cornea and lid charts need the posed head axes even
      // when there is no object to fix on. No scale in this frame.
      if (headFrame) {
        headFrame.set(eye, 12);
        headFrame[15] = 1;
      }
      if (focus || headFrame) {
        const gaze = focus && S.HomeMesh.sub(focus, eye);
        for (let i = 0; i < 3; i++) {
          const axis = [0, 0, 0];
          axis[i] = 1;
          const p = S.HomeMesh.sub(m.world(axis), eye);
          if (headFrame) headFrame.set(p, 4 * i);
          if (gaze) {
            const point = p[0] * gaze[0] + p[1] * gaze[1] + p[2] * gaze[2];
            target[i] = target[i] * (1 - focusWeight) + point * focusWeight;
          }
        }
      }
      if (motion?.look) {
        // Keep the point of regard close to a held object.
        const near = focus && !walking && kind !== 'ergometer' && action?.id !== 'desk';
        const forward = Math.max(0.17, -target[2] - 0.083) * (near ? 1 - 0.78 * focusWeight : 1);
        target[0] += motion.look[0] * forward;
        target[1] += motion.look[1] * forward;
      }
      capsule(1, [0, -0.057, -0.019], [0, 0.047, 0.013], 0.069, 0.093);
      S.HomeAvatar.head(
        m,
        kind === 'asleep' && !action.awake && (!bedPose || bedPose.lids >= 0.999),
        jaw?.parted,
        bedPose ? Math.max(bedPose.lids, motion?.lid || 0) : motion?.lid,
        target,
        !detail,
        jaw,
      );
    }
    function lyingDown() {
      // The mattress, pillows and folded cover are fixed in HomeRoom.
      // Build the clothed shoulders and face above the left pillow, then
      // displace a single cloth surface over the torso, knees and feet.
      const rise = bedRise(motion, coarse, t);
      if (plan)
        bedTurn(group, rise, () => {
          register();
          capsule(0, [0, 0.086, 0], [0, 0.456, 0], 0.155, 0.159);
          for (const k of [-1, 1]) {
            capsule(k < 0 ? 2 : 3, [k * 0.1, 0.08, 0], [k * 0.09, -0.78, 0], 0.098, 0.073);
            capsule(k < 0 ? 4 : 5, [k * 0.165, 0.42, 0], [k * 0.224, 0.28, 0], 0.088, 0.067);
          }
          // Covered limbs are culled underneath the moving fabric.
          const start = m.patches.length;
          ball(0, 0.431, 0.004, 0.213, 0.122, 0.138, shirt, T.linen, 26);
          cover(start);
          rod([0, 0.484, 0], [0, 0.646, -0.036], 0.06, skin, T.skin, 22, 0.051);
          ball(0, 0.629, -0.032, 0.055, 0.062, 0.053, skin, T.skin, 18);
          group(0, 0.546, 0, 0, () => arc(0, 0, 0, 0.084, 0.062, 0.013, trim, T.linen, 0, pi * 2, 22));
          bedHead(group, head, action);
          for (const side of [-1, 1]) {
            const shoulder = [0.171 * side, 0.446, -0.008];
            ball(...shoulder, 0.08, 0.082, 0.072, shirt, T.linen, 14);
            limbs(shoulder, [0.224 * side, 0.303, 0.018], 0.074, 0.059, shirt);
          }
        });
      covers ??= [bedding(-0.006), bedding(0.027)];
      const start = m.patches.length;
      m.blend(covers[0], covers[1], Math.max(0, Math.min(1, (rise + 0.006) / 0.033)));
      cover(start);
    }
    // Place the elbow on the circle where two fixed-length links meet.
    // A downward and outward pole keeps it clear of the torso and plate.
    function bendElbow(shoulder, elbow, wrist, side, spread = 0.45, extension = 1) {
      const { sub, unit, add, scale } = S.HomeMesh;
      const chord = sub(wrist, shoulder),
        axis = unit(chord),
        d = Math.hypot(...chord);
      const pole = [spread * side, -1, 0.19];
      // Start on the exact circle radius from the resting elbow. A
      // fixed pole would jump across the circle on the first frame.
      if (extension < 1)
        for (let i = 0; i < 3; i++) {
          const rest = (elbow[i] - shoulder[i]) / 0.28;
          pole[i] = rest + (pole[i] - rest) * extension;
        }
      const dot = axis.reduce((s, a, i) => s + a * pole[i], 0);
      const out = unit(sub(pole, scale(axis, dot)));
      const ratio = (0.28 ** 2 - 0.261 ** 2 + d * d) / (2 * d);
      const bend = Math.sqrt(Math.max(0, 0.28 ** 2 - ratio ** 2));
      const joint = add(add(shoulder, scale(axis, ratio)), scale(out, bend));
      elbow.splice(0, 3, ...joint);
    }
    function figure() {
      const cycling = kind === 'ergometer';
      const couch = action?.id === 'sofa',
        bed = action?.id === 'bed',
        desk = action?.id === 'desk';
      const table = action?.id === 'table';
      const sits = couch || bed || desk || table;
      const {
        center: [x, z],
        angle,
        legs,
        feet,
        gait,
        chair,
      } = placement ??
      floorPose({
        p,
        heading,
        phase,
        walking,
        support,
        action,
        guide,
        direction,
        pivot,
        sway,
        reach: pull,
        tray,
        opening,
      });
      const theta = -angle;
      group(x, 0, z, theta, () => {
        if (gait?.root.pad) {
          for (const f of feet)
            group(0, f.floor - gait.root.pad, 0, 0, () => m.instance(balancePad(f.side), true));
        }
        const body = trunk({ action, reach: pull }, { gait }, dish, wash);
        const { core, hips, lean, turn, bend, torso } = body;
        const carry = dish ? mealPose(dish, lean) : null;
        if (plan) {
          if (carry) {
            const [x, y, z] = dish.sticks
              ? along(carry.tip, [0, 0.25, -0.464], 0.27 + 0.66 * dish.reach)
              : carry.grip;
            focus = m.world([x, hips + y + 0.017, z]);
          } else if (watch) focus = m.world(watch.limb.wrist);
          else if (cooking) focus = m.world(cooking.target);
          else if (dishes) focus = m.world(dishes.center);
          else if (wash) focus = m.world(along(wash.hands[0].wrist, wash.hands[1].wrist, 0.5));
          else if (pull) focus = m.world(S.HomeReach.position(pull.opening, 0));
          else if (board) focus = m.world(along(board.base, [0, 1.35, -1.4], walking ? 0.76 : 0.25));
          else if (desk) focus = m.world(typing ? S.HomeTypingRig.aim(typing) : [0.018, 1.157, -0.524]);
          else if (cycling) focus = m.world([0, 1.339, -1.088]);
          else if (chair?.focus) {
            focus = chair.focus;
            focusWeight = chair.relax;
          } else if (walking) focus = m.world([0, 1.431, -3.2]);
        }
        if (board) S.HomeTray.carry(m, tray, board, false, shades, trayPlate);
        const axes = core ? S.HomeMesh.basis(turn, bend, -lean) : null;
        if (plan) {
          const start = m.patches.length;
          group(
            ...torso,
            core?.yaw || 0,
            () => ball(0, 0, 0, 0.17, 0.109, 0.127, denim, T.linen, 22),
            core?.roll || 0,
          );
          group(
            ...torso,
            turn,
            () => {
              capsule(0, [0, 0.034, 0], [0, 0.423, 0], 0.148, 0.166);
              register();
              sweatshirt();
              if (chair?.bed && chair.fold > 0.1) S.HomeBed.tuck(m.patches, start);
              cover(start);
              const neckStart = m.patches.length;
              const neck = core?.neck;
              if (neck) {
                // Pivot below the collar. The head follows the upper end
                // while its orientation stays nearly level with the room.
                group(
                  0,
                  neck.base,
                  0,
                  0,
                  () => {
                    group(0, -neck.base, 0, 0, () => S.HomeAvatar.neck(m, !detail));
                  },
                  neck.roll,
                  neck.pitch,
                );
              } else S.HomeAvatar.neck(m, !detail);
              headTurn(group, head, body, chair, pull, wash, watch, carry?.pitch);
              // Keep these triangles in both mirrors and the sun shadow.
              // Only the character's own camera sits inside the head.
              for (let i = neckStart; i < m.patches.length; i++) m.patches[i].headOnly = true;
            },
            bend,
            -lean,
          );
        }
        for (const side of [-1, 1]) {
          const slot = side > 0 ? 1 : 0;
          const step = gait?.feet[slot];
          const leg = feet?.[slot];
          const swing = step ? Math.min(1, Math.max(-1, (0.449 - step.elbow) / 0.493)) : 0;
          const dx = 0.088 * side,
            hip = leg?.hip || [dx, hips, 0],
            ankle = legs[slot];
          // Fixed seats without a transfer clip have static knees.
          const y = ankle[1] - hips,
            zz = ankle[2],
            d = Math.hypot(y, zz);
          const h = 0.045;
          const knee = leg?.knee || [dx, hips + y / 2 - (h * zz) / d, zz / 2 + (h * y) / d];
          if (sits && !chair) {
            knee[1] = hips - 0.035;
            knee[2] = -0.397;
          }
          capsule(2 + slot, hip, knee, 0.09, 0.068);
          capsule(10 + slot, knee, ankle, 0.066, 0.047);
          const waist = m.patches.length;
          // Keep the same surface beneath the hands when switching
          // between a moving view and a still during seated contact.
          S.HomeAvatar.trousers(
            m,
            hip,
            knee,
            ankle,
            coarse && !couch && !chair?.bath,
            axes
              ? {
                  torso,
                  axes,
                  seatHeight: chair?.seatHeight,
                  cushion:
                    chair && !chair.bath && !chair.bed && chair.stage !== 'turn' ? chair.center[0] : null,
                }
              : null,
          );
          cover(waist);
          cuff(knee, ankle, 0.835, 0.895, 0.058, 0.056, 0x28344b);
          cuff(knee, ankle, 0.895, 0.952, 0.056, 0.054, 0x475473);
          rod(along(knee, ankle, 0.935), ankle, 0.043, 0xc1b7a4, T.linen, 14, 0.041);
          limb(waist, side, true);
          if (chair?.shoes) S.HomeQuilt.foot(m, leg);
          else
            group(...ankle, leg?.toeOut ?? -0.055 * side, () =>
              S.HomeSneaker.draw(m, side, leg?.boot, coarse),
            );
          if (wash) continue;
          const shoulder = axes
            ? S.HomeMesh.add(torso, S.HomeMesh.apply([0.168 * side, 0.45, 0], axes))
            : [0.168 * side, hips + 0.45 * Math.cos(lean), -0.49 * Math.sin(lean)];
          const [, sy, sz] = shoulder;
          // Give the fingers room when the leading leg opens sideways.
          // Split the outward reach between the upper and lower arm.
          // Draw elbows in at the jamb and reduce arm swing before the
          // shoulders reach the pull. Solve the same two segment lengths.
          const sash = S.HomeMap?.sash;
          const margin =
            opening >= S.HomeMap?.balcony?.min &&
            sash &&
            !action &&
            !pull &&
            Math.abs(x - sash.origin - 0.5) < 0.8
              ? Math.abs(z - sash.track)
              : Infinity;
          const clearance = Math.min(1, Math.max(0, (0.68 - margin) / 0.36));
          const tuck = clearance * clearance * (3 - 2 * clearance);
          const spread =
            walking && direction ? Math.abs(direction.right) * direction.length * 0.16 * (1 - tuck) : 0;
          const arm = step ? torso[0] + (0.231 + spread * 0.6 - 0.038 * tuck) * side : 0.213 * side;
          const elbow = [arm, sy - 0.272, sz + 0.04];
          const wrist = [arm, sy - 0.506, sz - 0.072];
          const transfer = chair?.bed
            ? S.HomeBed.arm(chair, step, shoulder)
            : chair
              ? S.HomeChair.arm(chair, step, shoulder)
              : null;
          const reading = side < 0 && watch?.limb;
          if (reading) {
            elbow.splice(0, 3, ...reading.elbow);
            wrist.splice(0, 3, ...reading.wrist);
          } else if (transfer) {
            elbow.splice(0, 3, ...transfer.elbow);
            wrist.splice(0, 3, ...transfer.wrist);
          } else if (cycling) {
            wrist.splice(0, 3, ...S.HomeAvatar.handle(side));
            bendElbow(shoulder, elbow, wrist, side, 0.79);
          } else if (board) {
            wrist.splice(0, 3, ...board.wrist(side));
            bendElbow(shoulder, elbow, wrist, side);
          } else if (carry && side > 0) {
            wrist.splice(0, 3, ...carry.wrist);
            wrist[1] += hips;
            // The low reach starts over the edge of the tabletop. Swing
            // the elbow out to clear it, then tuck in on the way up.
            const pole =
              (dish.frame || dish.sticks) && table
                ? (dish.sticks ? 1.93 : 2.84) - (dish.sticks ? 1.46 : 2.3) * reach
                : 0.45;
            bendElbow(shoulder, elbow, wrist, side, pole);
          } else if (dish?.filling) {
            // The free hand hangs on the near side of the worktop.
            wrist[2] = -0.079;
            bendElbow(shoulder, elbow, wrist, side);
          } else if (desk) {
            const target = typing
              ? S.HomeTypingRig.unit(typing.hands[slot].wrist)
              : [0.096 * side, 0.831, -0.217];
            wrist.splice(0, 3, ...target);
            bendElbow(shoulder, elbow, wrist, side);
          } else if (sits) {
            // Rest the free wrist behind the thick table edge.
            wrist.splice(0, 3, 0.125 * side, hips + 0.073, table ? -0.136 : -0.23);
            bendElbow(shoulder, elbow, wrist, side);
          } else {
            // Swing about each joint with invariant segment lengths.
            const a = step ? -step.arm * (1 - 0.67 * tuck) : 0.15,
              b = step ? -step.elbow * (1 - 0.67 * tuck) - 0.25 * tuck : -0.449;
            const plane = Math.sqrt(0.28 ** 2 - (arm - shoulder[0]) ** 2);
            elbow.splice(0, 3, arm, sy - plane * Math.cos(a), sz + plane * Math.sin(a));
            const dx = side * spread * 0.4,
              radius = Math.sqrt(0.261 ** 2 - dx * dx);
            wrist.splice(0, 3, arm + dx, elbow[1] - radius * Math.cos(b), elbow[2] + radius * Math.sin(b));
          }
          const grip = pull && S.HomeReach.arm(pull, shoulder, wrist, side);
          if (grip) {
            wrist.splice(0, 3, ...grip.wrist);
            bendElbow(shoulder, elbow, wrist, side, 0.488, grip.reach);
          } else if (!plan && pull) continue;
          capsule(6 + slot, shoulder, elbow, 0.077, 0.064);
          capsule(8 + slot, elbow, wrist, 0.063, 0.04);
          if (reading) {
            capsule(
              4 + slot,
              wrist,
              S.HomeMesh.add(wrist, S.HomeMesh.scale(reading.axes[0], 0.147)),
              0.031,
              0.023,
            );
          } else if (grip) {
            const axis = S.HomeMesh.basis(grip.turn, 0, grip.pitch);
            capsule(4 + slot, wrist, S.HomeMesh.add(wrist, S.HomeMesh.apply([0, 0, -0.108], axis)), 0.032, 0.042);
          } else if (dish && side > 0) {
            capsule(
              4 + slot,
              wrist,
              along(wrist, [carry.grip[0], hips + carry.grip[1], carry.grip[2]], 0.68),
              0.035,
              0.052,
            );
          } else if (typing) {
            const fingers = typing.hands[slot].digits;
            const centre = along(fingers[1].points[1], fingers[4].points[1], 0.5);
            capsule(4 + slot, wrist, S.HomeTypingRig.unit(centre), 0.032, 0.026);
          } else if (board) {
            capsule(4 + slot, wrist, board.finger(side), 0.034, 0.022);
          } else if (cycling) {
            capsule(4 + slot, wrist, [side * 0.25, 1.26, -0.689], 0.035, 0.046);
          } else {
            const tip =
              transfer?.tip ??
              (sits
                ? [side * (desk ? 0.09 : 0.101), wrist[1] - 0.009, wrist[2] - 0.138]
                : [wrist[0] - 0.007 * side, wrist[1] - 0.144, wrist[2] - 0.018 + 0.034 * swing]);
            capsule(4 + slot, wrist, tip, 0.032, 0.022);
          }
          const armStart = m.patches.length;
          if (reading) {
            S.HomeAvatar.sleeve(m, shoulder, elbow, along(elbow, wrist, 0.724), coarse);
            S.HomeWatchRig.draw(m, reading, coarse);
            continue;
          }
          S.HomeAvatar.sleeve(m, shoulder, elbow, side < 0 ? along(elbow, wrist, 0.724) : wrist, coarse);
          const sleeve = along(elbow, wrist, 0.81);
          // Offset the skin cap into the palm to avoid a coplanar cuff seam.
          if (side > 0 && dish?.frame) {
            // The pinching hand rolls up to the lips. Round the joint
            // into the palm in every orientation, inside the knit cuff.
            const [x, y, z] = S.HomeMesh.sub(elbow, wrist);
            group(
              ...wrist,
              Math.atan2(x, z),
              () => {
                ball(0, 0, 0.009, 0.0334, 0.0322, 0.031, skin, T.skin, coarse ? 14 : 36);
              },
              0,
              -Math.atan2(y, Math.hypot(x, z)),
            );
          } else if (!typing && (grip || cycling || board || (side > 0 && dish))) {
            // The watch already includes the exposed forearm. Close
            // the left grip locally so a long cuff tube cannot protrude
            // through the band on the bike or the window pull.
            if (side < 0) ball(...wrist, 0.0304, 0.0304, 0.0304, skin, T.skin, 14);
            else rod(sleeve, along(elbow, wrist, 1.04), 0.035, skin, T.skin, 14, 0.031);
          }
          limb(armStart, side);
          if (typing) S.HomeTypingSkin.draw(m, typing.hands[slot], coarse, elbow);
          else if (grip) S.HomeAvatar.pull(m, side, grip);
          else if (side > 0 && dish)
            group(carry.grip[0], hips + carry.grip[1], carry.grip[2], 0, () => grasp(carry));
          else if (transfer) {
            const handStart = m.patches.length;
            group(
              ...wrist,
              transfer.yaw ?? 0,
              () => S.HomeAvatar.hand(m, [0, 0, 0], side, 'transfer', chair.reach),
              0,
              transfer.pitch,
            );
            if (!chair.bed)
              S.HomeAvatar.supportHand(
                m,
                handStart,
                m.patches[waist],
                wrist,
                transfer.yaw ?? 0,
                chair.fold,
                occlusion,
                slot,
              );
          } else if (!board)
            S.HomeAvatar.hand(
              m,
              wrist,
              side,
              cycling ? 'bar' : desk ? 'desk' : sits ? 'seat' : 'free',
              swing,
              // Spend the meal's vertex budget on the hand carrying
              // the food. The other hand stays behind the table edge.
              side < 0 && !!dish && !coarse,
            );
          if (side < 0) {
            const roll = transfer ? chair.reach : desk || sits ? 1 : cycling ? 0.68 : 0;
            S.HomeAvatar.wear(m, elbow, wrist, roll, coarse || !!dish);
          }
        }
      });
    }
    // Both camera rigs use this grip. Anchor the palm and all four
    // knuckles to the same wrist, then curl the tips around the object.
    function grasp(carry) {
      if (dish.sticks) {
        group(
          0,
          0,
          0,
          dish.turn,
          () => {
            S.HomeKitchen.held(m, dish);
            S.HomeAvatar.foodGrip(m, dish);
          },
          dish.roll,
          dish.tilt,
        );
        S.HomeNoodles.lifted(m, dish, carry, coarse);
        return;
      }
      if (dish.frame)
        return group(
          0,
          0,
          0,
          dish.turn,
          () => {
            S.HomeKitchen.held(m, dish);
            S.HomeServing.hand(m, dish);
          },
          dish.roll,
          dish.tilt,
        );
      group(
        0,
        0,
        0,
        0,
        () => {
          S.HomeKitchen.held(m, dish);
          S.HomeAvatar.foodGrip(m, dish);
        },
        0,
        dish.tilt,
      );
    }
    function hold() {
      // Keep the bowl on its plate. The spoon travels back to the same
      // seat in both views; a mug can tilt while the liquid stays level.
      const { width: x, spoon } = dish;
      const rest = [spoon ? 0.07 : 0.122, spoon ? -0.295 : -0.246, -0.418];
      const start = dish.frame
        ? S.HomeServing.position(dish, height, rest)
        : S.HomeCup.start(dish, p, height, rest);
      const target = dish.frame
        ? [0.02, -0.136, -0.169]
        : [spoon ? 0.039 : dish.drink ? 0.012 : 0.027, spoon ? -0.106 : -0.102, -0.196];
      const serve = dish.sticks ? S.HomeNoodles.pose(dish, height, S.HomeNoodles.firstLips) : null;
      const [sx, sy, sz] = serve?.grip ?? along(start, target, reach);
      group(
        p[0],
        height,
        p[1],
        -yaw,
        () => {
          group(sx, sy, sz, 0, () => {
            grasp(serve);
            const a = palm(dish);
            // Continue past the right edge even with a steep downward view
            // on small screens. A capped wrist keeps the cuff closed.
            const b = dish.frame || dish.sticks ? [x + 0.379, -0.274, 0.552] : [x + 0.261, -0.239, 0.234];
            if (dish.filling) {
              // Keep the elbow above the countertop while filling the mug.
              b[1] += 0.373 * (1 - dish.depart);
              b[2] += 0.173 * (1 - dish.depart);
            }
            S.HomeAvatar.forearm(m, a, b);
          });
        },
        0,
        0,
      );
    }
    part(4, () => {
      const stack = dishes && queue.length && queue[0].at === action.washingAt ? queue.slice(1) : queue;
      if (pot) S.HomeHobRender.setting(m, pot, coarse);
      if (stack.length) S.HomeDishes.waiting(m, stack);
      if (leftover && !action?.served) S.HomeTray.waiting(m, leftover, board ? null : shades);
      if (bedPose) {
        if (bedPose.shoes) S.HomeQuilt.shoes(m, coarse);
        if (plan || bedPose.fold > 0.35) figure();
        const rise = bedRise(motion, coarse, t);
        const start = m.patches.length;
        S.HomeQuilt.draw(m, bedPose.quilt, rise);
        cover(start);
        return;
      }
      if (kind === 'asleep') return lyingDown();
      if (dish?.filling) S.HomeCup.pour(m, dish);
      if (dish?.frame) S.HomeServing.setting(m, dish, shades);
      else {
        S.HomeKitchen.setting(m, dish);
        if (action?.served && action.foods?.length) S.HomeTray.table(m, action, shades);
      }
      if (cooking) {
        const [x, z] = S.HomeMap.stations.hob[0];
        group(x, 0, z, -pi, () => S.HomeHobRender.draw(m, cooking, plan, capsule, bendElbow, coarse, limb));
      } else if (dishes) {
        const [x, z] = S.HomeCup.sink.feet;
        group(x, 0, z, pi / 2, () =>
          S.HomeDishes.draw(m, dishes, plan, capsule, bendElbow, coarse, action.plateFood, limb),
        );
      } else if (wash) {
        const [x, z] = S.HomeMap.stations.basin[0];
        group(x, 0, z, -pi / 2, () => S.HomeWash.draw(m, wash, plan, capsule, bendElbow, coarse, limb));
      }
      if (plan || pull || typing) figure();
      else if (board)
        group(p[0], 0, p[1], -yaw, () => S.HomeTray.carry(m, tray, board, true, null, trayPlate));
      else if (dish) hold();
      else if (kind === 'ergometer' && (action.hold || (t > 0.15 && t < 0.85))) figure();
    });
    return m.patches;
  }
  S.HomeActor = Object.freeze({
    build,
    crank,
    seat,
    pedal,
    stride,
    foot,
    floorPose,
    trunk,
    airway,
    nose,
    soles,
    mealPose,
    leanAtTap,
  });
})(globalThis);
