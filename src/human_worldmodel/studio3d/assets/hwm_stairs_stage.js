/* A flight with four measured risers or a moving two-step cycle.
 * The surface used by the shoe solver is the upper face of each tread.
 * Dimensions in this builder are millimetres. +Z is always forward. */
(function (S) {
  'use strict';
  const G = S.GaitRig,
    H = S.CooldownGear,
    K = S.CooldownKit;
  const { sub, transform, point, smooth } = G.skeleton;
  const deck = H.deck,
    joints = deck + 1,
    eye = [0, 0, 0, 1],
    zero = [0, 0, 0];
  const half = 394,
    width = 2 * half;
  const blue = 0x20384c,
    graphite = 0x122132,
    rim = 0x577586,
    aluminium = 0xa8bdc1;
  const wood = 40,
    tread = 41,
    rubber = 42;
  const top = (x, y, z) => (a, b, h) => [x + a, y + h, z - b];
  const side = (x, y, z, s) => (a, b, h) => [x + s * h, y + b, z - s * a];
  const span = (a, b, u) => a + (b - a) * u;
  const scale = (rgb, r) =>
    (Math.round(r * (rgb >> 16)) << 16) |
    (Math.round(r * ((rgb >> 8) & 255)) << 8) |
    Math.round(r * (rgb & 255));
  function schedule(g) {
    const { depth: d, rise: h, sign: s, loop } = g;
    const list = [];
    for (let n = loop ? -6 : 0; n <= (loop ? 11 : 4); n++) {
      const z0 = !loop && n === 0 ? -(s > 0 ? 1510 : 1080) : (n - 1) * d;
      const z1 = !loop && n === 4 ? 3 * d + (s > 0 ? 1160 : 1380) : n * d;
      list.push({
        n,
        z0,
        z1,
        y: s * n * h,
        nose: loop || (s > 0 ? n > 0 : n < 4),
        wall: loop || (s > 0 ? n < 4 : n > 0),
      });
    }
    return list;
  }
  function board(gear, g, b) {
    const { surface, detail, block, radial } = gear;
    const { y, n, z0, z1, nose, wall } = b;
    const s = g.sign,
      a = s > 0 ? z0 : z1,
      len = z1 - z0,
      mid = (z0 + z1) * 0.5;
    const dist = (v) => a + s * v;
    const normal = (u, v, h) => [s * width * (u - 0.5), y + h, dist(v)];
    const maple = n % 2 ? 0xc89160 : 0xd5a16d;
    const topN = detail ? 38 : 22;
    const cutoffs = nose ? [0, 12, 16, 20, 23, 27, 30, 34, 38, len] : [0, len];
    for (let i = 1; i < cutoffs.length; i++) {
      const k = cutoffs[i - 1],
        e = cutoffs[i];
      const lip = nose && i < cutoffs.length - 1;
      const grip = lip && i % 2 === 0;
      const c = grip ? 0x243642 : lip ? (i === 1 ? 0xf1c981 : 0xd9ae78) : maple;
      const lines = lip ? 1 : Math.ceil((e - k) / (detail ? 16 : 29));
      // x and z both increase with u and v on the way up. Invert v
      // to face the surface outwards on both flights.
      surface(
        deck,
        topN,
        lines,
        (u, v) => normal(u, span(e, k, v), 0),
        (u, v) => {
          const t = span(e, k, v);
          const ao = wall ? 0.3 * Math.exp(-0.021 * (len - t)) : 0;
          const rail = 0.115 * Math.exp(-0.029 * Math.min(u, 1 - u) * width);
          return scale(c, 1 - ao - rail);
        },
        grip ? rubber : tread,
      );
    }
    // Laminated edges. The hardwood face sits flush with the riser,
    // including the stripe. None of the trim sits above the tread.
    const dark = 0x714735;
    for (const sign of [-1, 1]) {
      const z = sign > 0 ? z1 : z0;
      for (const [lo, hi, col] of [
        [-3, 0, 0xebb782],
        [-18, -3, 0xaa6e43],
        [-21, -18, dark],
        [-26, -21, 0xba8052],
      ]) {
        surface(deck, 6, 1, (u, v) => [sign * width * (u - 0.5), y + span(lo, hi, v), z], col, wood);
      }
      surface(
        deck,
        Math.ceil(len / 64),
        3,
        (u, v) => [half * sign, y - 26 * (1 - v), mid - sign * (u - 0.5) * len],
        (_, v) => scale(0xbd865b, 0.65 + 0.35 * v),
        wood,
      );
      if (nose) {
        const plate = side(sign * half, y - 12, dist(47), sign);
        block(deck, plate, 62, 17, 4, 0, 1.6, graphite, blue, 15, false);
        block(deck, plate, 31, 4, 1, 1.58, 0.8, n % 2 ? 0xebbd77 : 0x5ddbd0, rim, 11, false);
      }
    }
    block(deck, top(0, y, mid), width - 9, len - 3, 3, -43, 17, blue, graphite, 14, false);
    if (nose) {
      const low = y - g.rise,
        gap = g.rise - 26;
      surface(
        deck,
        10,
        6,
        (u, v) => [s * (width - 16) * (0.5 - u), low + gap * v, a],
        (_, v) => scale(0x345065, 0.42 + 0.58 * Math.sin(Math.PI * v) ** 0.6),
        14,
      );
      // Recessed trim and a low light on each side of the riser.
      for (const sign of [-1, 1]) {
        const lamp = (u, v, h) => [sign * 323 - s * u, low + gap * 0.48 + v, a - s * h];
        block(deck, lamp, 54, 19, 5, -4, 5.3, graphite, blue, 15, false);
        block(deck, lamp, 34, 4.8, 1, 1.2, 0.6, 0x9ef7e7, rim, 11, false);
        if (detail) {
          for (const x of [-23, 23])
            radial(
              deck,
              (u, v, h) => lamp(u + x, v, h),
              [
                [0, -2],
                [2.8, -2, aluminium],
                [2.8, 1.55, blue],
                [0, 1.55, rim],
              ],
              8,
              14,
            );
        }
      }
      // A solid end cap closes each side. Keep trim behind the front plane.
      for (const sign of [-1, 1]) {
        const flank = side(sign * (half - 9), y - 0.5 * g.rise - 26, dist(len * 0.5), sign);
        block(deck, flank, len - 2, g.rise, 3, -17, 18, 0x293d53, graphite, 14, false);
        const fixture = (p) => side(sign * (half - 7), y - 58, dist(p), sign);
        for (const x of [42, len - 42]) {
          radial(
            deck,
            fixture(x),
            [
              [0, -2],
              [10, -2, blue],
              [10, 0.9, graphite],
              [8, 1.2, rim],
              [8, 3, aluminium],
              [0, 3, 0x87a1ae],
            ],
            detail ? 16 : 6,
            14,
          );
          if (detail)
            radial(
              deck,
              fixture(x),
              [
                [3, 3],
                [3, 3.1, blue],
                [0, 3.1, graphite],
              ],
              6,
              15,
            );
        }
      }
    }
  }
  function stringer(gear, g, rows) {
    const { surface, block, detail } = gear;
    const { sign: s, rise: h, depth: d } = g;
    const start = rows[0].z0,
      end = rows[rows.length - 1].z1;
    const a = g.loop ? start : 0,
      b = g.loop ? end : 3 * d;
    const corner = (z) => s * h * (z / d + (s > 0 ? 0 : 1)) - 48;
    for (const sign of [-1, 1]) {
      const x = sign * (half - 31);
      // Inclined load carriers behind the side fascias.
      const line = (u, v, t) => [x + sign * t, corner(u) + v, u];
      for (const f of [-1, 1]) {
        surface(
          deck,
          8,
          1,
          (u, v) => line(span(a, b, 0.5 - sign * f * (u - 0.5)), span(-81, 0, v), f * 19),
          f > 0 ? 0x395368 : blue,
          14,
        );
        surface(
          deck,
          8,
          1,
          (u, v) => line(span(a, b, 0.5 + sign * f * (u - 0.5)), f > 0 ? 0 : -81, span(-19, 19, v)),
          f > 0 ? rim : blue,
          14,
        );
      }
      if (!g.loop)
        for (const [lo, hi, y] of [
          [start, a, 0],
          [b, end, s * 4 * h],
        ]) {
          block(deck, top(x, y, (lo + hi) * 0.5), 42, hi - lo, 3, -128, 85, blue, blue, 14, false);
        }
      if (detail && !g.loop)
        for (const z of [start + 66, end - 66]) {
          const y = z < 0 ? 0 : s * 4 * h;
          block(deck, top(x, y, z), 61, 92, 9, -144, 16, graphite, graphite, 15);
        }
    }
  }
  function railing(gear, g, rows) {
    const { wire, block, radial, detail } = gear;
    const { sign: s, rise: h, depth: d } = g;
    const x = half - 28;
    const height = (z) => s * h * (z / d + 0.5) + 904;
    const z0 = g.loop ? rows[0].z0 : -0.62 * d,
      z1 = g.loop ? rows.at(-1).z1 : 3.62 * d;
    for (const b of rows) {
      if (b.n % 2 !== 0) continue;
      const z = (b.n - 0.5) * d,
        y = b.y,
        to = height(z);
      block(deck, top(x, y, z), 54, 88, 9, 0, 9, rim, blue, 14, detail);
      radial(
        deck,
        top(x, y, z),
        [
          [17, 8],
          [17, 27, graphite],
          [13, 29, aluminium],
          [13, to - y - 14, rim],
          [16, to - y - 14, blue],
          [16, to - y, blue],
        ],
        detail ? 16 : 8,
        14,
      );
      if (detail)
        for (const e of [-1, 1]) {
          radial(
            deck,
            top(x, y, z + 32 * e),
            [
              [5, 9],
              [5, 12, aluminium],
              [0, 12, graphite],
            ],
            6,
            14,
          );
        }
    }
    const rail = (dy, r, c, mat) =>
      wire(
        deck,
        (t) => {
          const z = span(z0, z1, t);
          return [x, height(z) + dy, z];
        },
        r,
        c,
        12,
        [1, 0, 0],
        mat,
        18,
      );
    rail(-395, 7, rim, 14);
    rail(-24, 9, blue, 14);
    rail(0, 22, 0xbf8957, wood);
    if (!g.loop)
      for (const z of [z0, z1]) {
        const direction = z === z0 ? -1 : 1;
        const ny = (s * h) / d,
          cos = direction / Math.hypot(1, ny),
          sin = ny * cos;
        radial(
          deck,
          (a, b, c) => [
            x + direction * a,
            height(z) + direction * cos * b + sin * c,
            z - direction * sin * b + cos * c,
          ],
          [
            [22, -3],
            [22, 3, blue],
            [19, 6, aluminium],
            [0, 6, 0x253848],
          ],
          detail ? 28 : 12,
          14,
        );
      }
  }

  // The grain stays attached to each board as the belt moves. The spare
  // fibre field stores the local depth into the step, including landings.
  const material = `
 if(kind==40.||kind==41.){
    vec3 p=vec3(local.x,fibre.y,fibre.x);
    float knot=rough(p*vec3(3.1,7.,12.));
    float band=rough(p*vec3(6.,34.,81.)+knot*1.28);
    float thread=rough(p*vec3(18.,89.,421.)+.76*band);
    float ring=sin(p.z*290.+5.*knot+band*1.7);
    float dash=rough(p*vec3(140.,870.,1103.));
    float late=clamp(.5+.5*ring,0.,1.);
    float seam=abs(fract(p.z*11.)-.5);
    float line=kind==41.?1.-smoothstep(.004,.018,seam):0.;
    color*=1.+.12*(knot-.5)+.15*(band-.5)-.076*late*late-.27*line;
    grain=.083*(thread-.5)*fine+.125*(dash-.5)*closeUp+.064*(band-.5);
    relief=.000135*(thread-.5)*fine+.000083*(dash-.5)*closeUp-.00024*line;
    spec=.165;power=58.;scatter=.043;
 }else if(kind==42.){
    float grit=rough(local*1120.);
    relief=.00031*(grit-.5)*fine;
    grain=.108*(grit-.5);
    spec=.12;power=22.;scatter=.012;
 }
 `;
  const shadow = `
 uniform vec3 uContact[6];
 uniform vec3 uTorso;
 float stepShade(vec3 q, vec3 a, vec3 b){
    vec2 d=b.xz-a.xz;
    float t=clamp(dot(q.xz-a.xz,d)/max(1.e-5,dot(d,d)),0.,1.);
    vec3 p=mix(a,b,t);
    float h=p.y-q.y;
    vec2 offset=q.xz-p.xz-h*vec2(.18,-.22);
    float dist=dot(offset,offset);
    float edge=clamp(h/.37,0.,1.);
    float core=1.-smoothstep(.0008,.0056+.006*edge,dist);
    float pen=1.-smoothstep(.0008,.019+.058*edge,dist);
    return (.62*core+.38*pen)*(1.-smoothstep(-.024,.32,h))*smoothstep(-.055,-.014,h);
 }
 `;
  const prepare = `
 if(kind==41.||kind==42.){
   float occ=0.;
   for(int j=0;j<6;j+=3){
      occ=max(occ,max(stepShade(p,uContact[j],uContact[j+1]),
               stepShade(p,uContact[j+1],uContact[j+2])));
   }
   float height=clamp(uTorso.y-p.y,0.,1.72);
   vec2 shift=(p.xz-uTorso.xz-vec2(.19,-.21)*height)*vec2(1.37,1.);
   float fill=(1.-smoothstep(.016,.25,dot(shift,shift)))*.32;
   tint*= (1.-.81*occ)*(1.-fill);
 }
 `;
  const idle = new Float32Array(18);
  function uniforms(gl, program, pose) {
    G.uniforms(gl, program, pose);
    gl.uniform3fv(program.uContact, pose.contacts ?? idle);
    gl.uniform3fv(program.uTorso, pose.torso ?? zero);
  }
  // Match the footprint in the CPU preview. Contact coordinates and the
  // vertex bank are in the same unshifted frame before deck articulation.
  function shade(layer, item, pose) {
    const v = layer.vertices,
      out = item.vertices,
      pts = pose.contacts;
    for (const k of layer.treads) {
      const x = v[k],
        y = v[k + 1],
        z = v[k + 2];
      let occ = 0;
      for (let i = 0; i < 15; i += 3) {
        if (i === 6) continue;
        const dx = pts[i + 3] - pts[i],
          dz = pts[i + 5] - pts[i + 2];
        const t = Math.max(
          0,
          Math.min(1, ((x - pts[i]) * dx + (z - pts[i + 2]) * dz) / Math.max(1e-5, dx * dx + dz * dz)),
        );
        const h = pts[i + 1] + t * (pts[i + 4] - pts[i + 1]) - y;
        if (h > 0.32 || h < -0.055) continue;
        const d = (x - pts[i] - t * dx - 0.18 * h) ** 2 + (z - pts[i + 2] - t * dz + 0.22 * h) ** 2;
        const e = Math.max(h / 0.37, 0);
        const core = 1 - smooth(0.0008, 0.0056 + 0.006 * e, d),
          pen = 1 - smooth(0.0008, 0.019 + 0.058 * e, d);
        occ = Math.max(
          occ,
          (0.62 * core + 0.38 * pen) * (1 - smooth(-0.024, 0.32, h)) * smooth(-0.055, -0.014, h),
        );
      }
      const h = Math.max(0, Math.min(1.72, pose.torso[1] - y));
      const d = ((x - pose.torso[0] - 0.19 * h) * 1.37) ** 2 + (z - pose.torso[2] + 0.21 * h) ** 2;
      out[k + 9] = scale(v[k + 9], (1 - 0.81 * occ) * (1 - 0.32 * (1 - smooth(0.016, 0.25, d))));
    }
  }
  function deform(layer, pose, pump, air) {
    const item = H.rig.deform(layer, pose, pump, air);
    if (layer.treads && pose.contacts) shade(layer, item, pose);
    return item;
  }
  // Resolve only visible stair fragments from the same face and
  // barycentric coordinates as the software pick buffer. Use rest
  // coordinates so that grain cannot slide while the deck moves.
  function finishProps({ ids, rgba }, layer, hit, frame) {
    const { vertices: v, indices } = layer;
    const { grain, noise } = S.BodyFinish;
    grain();
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] !== 4095) continue;
      const j = hit[2 * i],
        a = 12 * indices[j],
        kind = v[a + 10] >> 12;
      const shoe = a >= 12 * layer.shoe && kind === 15;
      if (!shoe && kind !== wood && kind !== tread && kind !== rubber) continue;
      const uv = hit[2 * i + 1],
        u = (uv & 65535) / 65535,
        q = (uv >>> 16) / 65535,
        w = 1 - u - q;
      const b = 12 * indices[j + 1],
        c = 12 * indices[j + 2];
      const x = w * v[a] + u * v[b] + q * v[c];
      let factor;
      if (shoe || kind === rubber) {
        const y = w * v[a + 1] + u * v[b + 1] + q * v[c + 1],
          z = w * v[a + 2] + u * v[b + 2] + q * v[c + 2];
        const fine = smooth(184, 955, frame.scale);
        factor = 1 + 0.127 * fine * noise(x * 657, y * 725, z * 563);
      } else {
        const y = w * v[a + 7] + u * v[b + 7] + q * v[c + 7],
          z = w * v[a + 6] + u * v[b + 6] + q * v[c + 6];
        const knot = noise(x * 3.1, y * 7, z * 12);
        const line = noise(x * 6, y * 34, z * 81 + knot * 1.21);
        const stripe = Math.sin(z * 239 + knot * 4 + line * 1.7);
        const fine = smooth(165, 703, frame.scale);
        const seam =
          kind === tread ? 1 - smooth(0.004, 0.025, Math.abs(z * 11 - Math.floor(z * 11) - 0.5)) : 0;
        const thread = noise(x * 18, y * 89, z * 342 + line * 0.76);
        factor = 1 + 0.138 * knot + 0.18 * line - 0.038 * stripe - 0.29 * seam + 0.126 * thread * fine;
      }
      for (let k = i * 4; k < i * 4 + 3; k++) rgba[k] *= factor;
    }
  }
  const rig = {
    finishProps,
    ...H.rig,
    joints,
    vertex: G.shader(joints, shadow, prepare),
    uniforms,
    maxProps: 4,
    skinStudy: { ...H.plain, material },
    deform,
  };
  const memo = new Map();
  function mesh(g, detail = true, kit = true, rail = true) {
    const key = [g.direction, g.rise, g.loop, detail, kit, rail].join('.');
    if (memo.has(key)) return memo.get(key);
    const gear = H.builder(detail);
    const rows = schedule(g),
      cuts = [];
    for (const row of rows) {
      const first = gear.size();
      board(gear, g, row);
      cuts.push([first, gear.size(), row]);
    }
    stringer(gear, g, rows);
    if (rail) railing(gear, g, rows);
    const shoe = gear.size();
    if (kit) K.append({ ...gear, grip: true });
    else for (const side of [-1, 1]) K.buildShoe(side, { ...gear, grip: true, soleOnly: true });
    const item = gear.finish();
    const { vertices: v } = item;
    item.treads = [];
    for (const [a, b, row] of cuts) {
      for (let i = a; i < b; i++) {
        const k = i * 12,
          kind = v[k + 10] >> 12;
        if (kind === tread || kind === rubber) item.treads.push(k);
        if (kind === wood || kind === tread) {
          v[k + 6] = v[k + 2] - 0.001 * row.z0;
          v[k + 7] = v[k + 1] - 0.001 * row.y + (row.n % 2 === 0 ? 0 : 0.48);
        }
      }
    }
    for (let i = cuts.at(-1)[1]; i < shoe; i++) {
      const k = i * 12;
      if (v[k + 10] >> 12 === wood) {
        v[k + 6] = v[k + 2];
        v[k + 7] = v[k + 1];
      }
    }
    item.treads = Uint32Array.from(item.treads);
    item.shoe = shoe;
    item.triangles = item.indices.length / 3;
    if (memo.size >= 4) memo.delete(memo.keys().next().value);
    memo.set(key, item);
    return item;
  }
  function wear(g, pose, detail = true, kit = true, rail = true) {
    const bones = new Float32Array(joints * 8);
    bones.set(pose.bones);
    bones.set(transform(eye, zero, pose.offset), deck * 8);
    const contacts = K.contacts(bones, eye);
    for (let j = 0; j < 18; j++) contacts[j] -= pose.offset[j % 3];
    const torso = sub(point(bones.subarray(8, 16), [0, 1.16, 0]), pose.offset);
    const props = mesh(g, detail, kit, rail);
    return { ...pose, bones, props, contacts, torso, closeMask: kit, plainKit: true };
  }
  // The daily stage uses the 58-joint reach palette. During locomotion
  // the table pivot is free. Bind the moving treads to it and retain
  // both shoe bindings. Keep this mesh separate from the laboratory
  // shader, where joint 58 and the texture channels have other roles.
  const daily = new Map();
  function dayMesh(g) {
    const id = g.direction + g.rise;
    if (daily.has(id)) return daily.get(id);
    const gear = H.builder(false);
    for (const row of schedule(g)) if (row.n >= -2 && row.n <= 7) board(gear, g, row);
    for (const side of [-1, 1]) K.buildShoe(side, { ...gear, grip: true, soleOnly: true });
    const props = gear.finish();
    for (let i = 0; i < props.count; i++) {
      const k = 12 * i;
      props.vertices[k + 10] = 11 * 4096 + 4095;
      for (let j = i * 8; j < i * 8 + 4; j++) {
        if (props.weights[j] === deck) props.weights[j] = S.ReachProps.still;
      }
    }
    props.triangles = props.indices.length / 3;
    daily.set(id, props);
    return props;
  }
  function dayPose(g, phase) {
    if (!g.loop) throw new RangeError('loop');
    const p = S.StairsRig.pose(g, phase / 50);
    p.bones.set(transform(eye, zero, p.offset), 8 * S.ReachProps.still);
    return { ...p, stairs: true, props: dayMesh(g) };
  }
  S.StairsStage = Object.freeze({ deck, rig, mesh, wear, schedule, dayPose });
})(globalThis.HWMStudio);
