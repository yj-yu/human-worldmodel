/* The blood inset uses micrometres. Symbols for bound/free drug are
 * deliberately enlarged. Separate static 7VSI views are in nanometres.
 * See tools/evidence/EXPOSURE_POSE.md and docs/88-gas.md. */
(function (S) {
  'use strict';
  const { Vec3: V, clamp } = S.Math;
  const { abs, sin, cos, floor, min, max, sqrt, PI } = Math;
  const { builder, ball, line, identity, point } = S.MicroMesh;
  const C = [0.317, 0.662, 0.388];
  const views = {
    blood: [[0, 0, 1.2], 31, 33, 80, -0.27, 0.095],
    complex: [[0.31, 0.17, 0.2], 9.45, 8.65, 18, -0.15, -0.055],
    pocket: [C, 3.32, 3.18, 16, -0.29, -0.065],
    drug: [C, 1.91, 1.85, 8, -0.9, -0.27],
  };
  const K = {
    wall: 11,
    cut: 12,
    lining: 13,
    junction: 14,
    nucleus: 15,
    protein: 16,
    free: 7,
    bound: 8,
    carbon: 32,
    oxygen: 33,
    chlorine: 35,
    bond: 36,
  };
  const rgb = {
    0: [217, 35, 44],
    7: [40, 239, 230],
    8: [255, 184, 32],
    11: [129, 56, 69],
    12: [239, 134, 92],
    13: [133, 54, 92],
    14: [198, 96, 107],
    15: [106, 45, 88],
    16: [92, 117, 173],
    30: [53, 160, 181],
    31: [146, 119, 201],
    32: [255, 182, 67],
    33: [245, 61, 62],
    35: [104, 231, 111],
    36: [238, 215, 164],
  };
  function color(id, u) {
    if (id === 30) return [40 + 60 * u, 125 + 77 * u, 178 + 36 * u];
    if (id === 13) return [126 + 22 * u, 52 + 11 * u, 83 + 14 * u];
    return rgb[id];
  }
  function structure(low) {
    const raw = S.ExposurePose;
    const { paths, atoms } = S.Sglt2Mesh.read(raw);
    const b = builder(),
      ligand = builder();
    for (const p of paths) S.Sglt2Mesh.ribbon(b, p, low);
    for (const [name, c] of Object.entries(atoms)) {
      const el = raw.elements[name],
        type = el === 'C' ? K.carbon : el === 'O' ? K.oxygen : K.chlorine;
      ball(ligand, type, c, el === 'CL' ? 0.092 : el === 'O' ? 0.062 : 0.055, low ? 14 : 32, low ? 10 : 22);
    }
    // Each heavy-atom edge is depicted once regardless of bond order.
    for (const [a, d] of raw.bonds) line(ligand, K.bond, [atoms[a], atoms[d]], 0.023, low ? 9 : 18);
    return { protein: b.finish(), drug: ligand.finish() };
  }
  // A curved open vessel, 21 micrometres across. Local arc length and
  // rotation are shared by the endothelial mosaic, wall and blood cells.
  const radius = 10.5,
    length = 104;
  const axis = (s) => [s, 0.24 * s + 1.13 * sin(s * 0.132), 0.53 * sin(0.146 * s)];
  function section(s) {
    const a = V.normalize([1, 0.24 + 0.14916 * cos(s * 0.132), 0.07738 * cos(0.146 * s)]);
    const up = V.normalize([-a[1], 1, 0]);
    return { center: axis(s), right: a, up, front: V.cross(a, up) };
  }
  function surface(s, theta, r) {
    return point(section(s), 0, r * sin(theta), -r * cos(theta));
  }
  const aperture = 1.7;
  function vessel(low) {
    const b = builder(),
      n = low ? 52 : 146,
      m = low ? 32 : 78;
    const rough = (s, t) =>
      0.053 * sin(1.8 * s - 2 * t) + 0.092 * sin(0.64 * s + 4 * t) + 0.056 * cos(2.1 * s + 7 * t);
    for (const shell of [0, 1]) {
      b.patch(n, m, (u, v) => {
        const s = length * (u - 0.5),
          t = (2 * v - 1) * aperture;
        return [
          surface(s, t, radius + (shell ? 1.52 : 0.31) + rough(s, t)),
          shell ? K.wall : K.lining,
          0.03,
          t,
        ];
      });
    }
    for (const side of [-1, 1]) {
      const t = side * aperture;
      b.patch(n, 10, (u, v) => {
        const s = length * (u - 0.5);
        return [surface(s, t, radius + 1.52 * v + rough(s, t)), K.cut, s, v];
      });
      for (const a of [0, 0.2, 0.71, 1]) {
        const strip = Array.from({ length: n + 1 }, (_, i) => {
          const s = length * (i / n - 0.5);
          return surface(s, t, radius + 1.52 * a + rough(s, t));
        });
        line(b, a === 1 ? K.wall : K.junction, strip, a === 0 ? 0.152 : 0.078, low ? 5 : 10);
      }
    }
    // Tessellate staggered endothelial tiles on the inside wall.
    for (let j = 0; j < 7; j++) {
      const dt = (2 * aperture) / 7,
        theta = (j + 0.5) * dt - aperture;
      for (let i = -4; i <= 4; i++) {
        const x = (i + (j % 2) * 0.5) * 13.8;
        const tone = 0.6 + 0.38 * sin(3.6 * i + 4.7 * j);
        b.patch(low ? 9 : 21, low ? 6 : 11, (u, v) => {
          const a = abs(2 * u - 1),
            d = abs(2 * v - 1);
          const s = x + (u - 0.5) * (13.8 - 2.4 * d ** 2) + 0.55 * sin((v + 0.12) * PI);
          const t = theta + (v - 0.5) * dt + 0.027 * sin(x * 0.5 + u * PI);
          const r =
            radius +
            0.1 +
            0.2 * (d ** 6 + a ** 6) -
            0.36 * (1 - d * d) * (1 - a * a) +
            0.026 * cos(4 * s + 8 * t);
          return [surface(s, t, r), K.lining, tone, v];
        });
        const s = x + 1.4 * sin(2.42 * j - i * 6.9);
        const f = section(s);
        const up = V.add(V.scale(f.up, cos(theta)), V.scale(f.front, sin(theta)));
        ball(
          b,
          K.nucleus,
          surface(s, theta, radius - 0.13),
          [2.61, 1.21, 0.59],
          low ? 10 : 19,
          low ? 6 : 12,
          tone,
          { right: f.right, up, front: V.cross(f.right, up) },
        );
      }
    }
    return b.finish();
  }
  const fract = (x) => x - floor(x);
  const seed = (x) => fract(sin(x * 41.863 + 3.521) * 4174.295);
  function symbol(bound, low) {
    const b = builder();
    if (bound) {
      // Schematic plasma protein, with a single golden marker. Never
      // place both the free and bound marker at one sampling location.
      for (let i = 0; i < 9; i++) {
        const a = i * 2.39996;
        ball(
          b,
          K.protein,
          [0.39 * cos(a), 0.28 * sin(a), 0.41 * (seed(i) - 0.5)],
          0.25 + 0.098 * seed(i * 0.7),
          low ? 6 : 12,
          low ? 4 : 8,
        );
      }
    }
    ball(
      b,
      bound ? K.bound : K.free,
      [0, 0, bound ? 0.46 : 0],
      bound ? 0.273 : 0.245,
      low ? 10 : 19,
      low ? 7 : 12,
    );
    return b.finish();
  }
  function pose(origin, t, p, scale = 1) {
    const front = [sin(t) * cos(p), sin(p), cos(t) * cos(p)],
      right = [cos(t), 0, -sin(t)];
    return { center: origin, front, right, up: V.cross(front, right), scale, tint: 1 };
  }
  const wrap = (s, span) => span * (fract(s / span + 0.5) - 0.5);
  function layers(scenes, v, clock, low) {
    const { mode } = v;
    if (mode !== 'blood') {
      const m = (scenes.structure ??= structure(low));
      const draws = [{ mesh: m.drug, pose: identity, fixed: true }];
      // This cut is in the archive display frame, not camera space.
      if (mode !== 'drug')
        draws.unshift({
          mesh: m.protein,
          pose: mode === 'pocket' || v.cut ? { ...identity, clipAt: -0.05 } : identity,
          fixed: true,
        });
      return draws;
    }
    const m = (scenes.blood ??= {
      wall: vessel(low),
      cell: S.GasMesh.erythrocyte(low),
      free: symbol(false, low),
      bound: symbol(true, low),
    });
    const draws = [{ mesh: m.wall, pose: identity, fixed: true }];
    const { seconds = 0, sample = {}, filter = 'all' } = clock;
    // Three separated paths. Constant speed and density are illustrative.
    // No drug markers are counted to estimate concentration.
    for (let track = 0; track < 3; track++) {
      for (let i = 0; i < 10; i++) {
        const a = track * 2.094395 + 0.55,
          id = i + track * 10;
        const s = wrap(-1.2 + 9.83 * i + 3.13 * track + seconds * (5.1 + 0.28 * track), 98.3);
        const t = a + 0.084 * cos(s * 0.21);
        const y = 5.36 * sin(t),
          z = 5.36 * cos(t);
        const center = point(section(s), 0, y, z);
        const p = pose(
          center,
          (seed(id) - 0.5) * 2.71 + 0.28 * sin(1.17 * seconds + id),
          0.77 * cos(2.21 * id + 0.67 * seconds),
        );
        p.tint = 0.67 + 0.33 * seed(id + 22);
        draws.push({ mesh: m.cell, pose: p });
      }
    }
    for (const [k, limit] of [
      ['free', 36],
      ['bound', 60],
    ]) {
      if (filter !== 'all' && filter !== k) continue;
      const value = sample[k] ?? 0;
      const count = (limit * value) / (value + (k === 'free' ? 11 : 37));
      for (let i = 0; i < count; i++) {
        const id = i + (k === 'bound' ? 300 : 65);
        const x = wrap(82 * seed(id) + seconds * (4.68 + 0.69 * seed(id + 8)), 82);
        const t = PI * (seed(id + 51) - 0.5) * 0.91;
        const r = 9.07 + 0.16 * sin(id * 1.64 + seconds * 0.7);
        const size = (0.7 + 0.35 * seed(id - 6)) * sqrt(min(1, count - i));
        const center = point(section(x), 0, r * sin(t), r * cos(t));
        draws.push({
          mesh: m[k],
          pose: pose(center, 0.75 * sin(id + seconds), 0.5 * cos(id + seconds), size),
        });
      }
    }
    return draws;
  }
  const fragment = (noise) => `#version 300 es
precision highp float;
precision highp int;
in vec3 dir;
in vec3 point;
in vec2 uv;
flat in int kind;
uniform float clipAt;
uniform float tint;
uniform bool marked;
out vec4 color;
${noise}
void main(){
  if(point.z>clipAt)discard;
  vec3 n=normalize(dir);
  if(n.z<0.)n=-n;
  vec3 L=normalize(vec3(-.5,.64,.65)),R=normalize(vec3(.83,.49,-.18));
  float nl=dot(n,L);
  float d=.5+.5*nl;
  float side=max(0.,dot(n,R));
  float rim=pow(1.-max(n.z,0.),2.8);
  float key=max(dot(n,normalize(L+vec3(0,0,1))),0.);
  float crown=max(dot(n,normalize(R+vec3(0,0,1))),0.);
  vec3 albedo=vec3(.8,.3,.3);
  float shine=.51;
  if(kind==0){
    float pores=field(8.3*point);
    d+=.08*(pores-.44);
    float pit=1.-smoothstep(.0,.47,uv.x);
    albedo=mix(vec3(.55,.022,.053),vec3(1.,.21,.12),.36*d+.57*tint);
    albedo*=mix(vec3(1),vec3(.69,.52,.64),pit);
    albedo+=vec3(.16,.012,.04)*pow(max(0.,1.-d),1.6);
    shine=.4;
  }else if(kind==7||kind==8){
    albedo=kind==7?vec3(.05,1.,.93):vec3(1.,.61,.08);
    d=.77+.25*n.z;
    shine=1.1;
  }else if(kind<=16){
    float fleck=field(3.*point);
    float folds=sin(point.x*2.+sin(point.z*7.)+point.y*.73);
    float ridge=field(vec3(.57,2.,2.)*point);
    if(kind==11)albedo=vec3(.41,.13,.20);
    if(kind==12)albedo=mix(vec3(.91,.54,.34),vec3(.56,.23,.24),.5+.5*sin(uv.y*37.+2.*ridge));
    if(kind==13)albedo=mix(vec3(.34,.093,.18),vec3(.57,.22,.30),.52*ridge+.48*clamp(uv.x,0.,1.));
    if(kind==14)albedo=vec3(.82,.42,.34);
    if(kind==15)albedo=vec3(.33,.085,.22);
    if(kind==16)albedo=vec3(.28,.45,.69);
    albedo*=.78+.21*fleck+.22*ridge+.046*folds;
    shine=.28;
  }else{
    if(kind==30)albedo=mix(vec3(.087,.43,.60),vec3(.32,.83,.84),uv.x);
    if(kind==31)albedo=vec3(.66,.48,.91);
    if(kind==32)albedo=vec3(1.,.69,.18);
    if(kind==33)albedo=vec3(.97,.12,.15);
    if(kind==35)albedo=vec3(.35,.91,.35);
    if(kind==36)albedo=vec3(.95,.87,.65);
    shine=kind>31?.85:.39;
  }
  vec3 c=albedo*(vec3(.32,.24,.30)+vec3(.84,.87,.91)*d*d);
  c+=side*side*vec3(.081,.134,.192)+rim*(kind==0?vec3(.59,.19,.146):vec3(.28,.36,.44));
  c+=shine*(vec3(1.,.95,.89)*(.87*pow(key,58.)+.23*pow(key,14.))+pow(crown,32.)*vec3(.52,.77,.98));
  if(marked)c+=vec3(.04,.09,.07);
  color=vec4(c,1.);
}`;
  const renderer = S.MicroRender.configure({
    views,
    layers,
    fragment,
    color,
    cacheStatic: true,
    sharp: ['drug', 'complex', 'pocket'],
    focusDepth: { blood: 4.8 },
  });
  S.ExposureMicro = Object.freeze({ ...renderer, structure, layers });
})(globalThis.HWMStudio);
