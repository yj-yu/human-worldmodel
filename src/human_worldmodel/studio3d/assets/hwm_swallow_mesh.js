/* One representative water bolus. The axial reference is FJ2563, the
 * stomach and duodenum keep the atlas cutaway. Wall thickness, folds,
 * expansion and colour are illustrative. The circular fluid sections
 * conserve the assigned volume before skinning, including at the outlet. */
(function (S) {
  'use strict';
  const slices = 36,
    rows = 64,
    levels = 112,
    arc = 38,
    tau = 2 * Math.PI;
  const offset = 0.88;
  const polygon = 0.5 * slices * Math.sin(tau / slices);
  const density = (r) => 6 * r * (1 - r);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  let shared;
  function template() {
    if (shared) return shared;
    const { top, height, id, rings } = S.HomeSection.esophagus();
    const signal = S.HomeGastric.signal(0, 0);
    const { vertices, indices } = S.BodyDigestive.build().cutaway(signal);
    // No changes to the cutaway used elsewhere, including its MRI clock.
    const stomach = S.Gastric.create(2);
    S.Gastric.update(stomach, stomach.geo.base, signal.angle, signal.motion);
    const map = new Int32Array(vertices.length / 12);
    map.fill(-1);
    const bank = [],
      faces = [];
    for (const i of indices) {
      if ((vertices[12 * i + 10] & 4095) === id) continue;
      if (map[i] < 0) {
        map[i] = bank.length / 12;
        bank.push(...vertices.subarray(i * 12, i * 12 + 12));
      }
      faces.push(map[i]);
    }
    const wallStart = bank.length / 12;
    function patch(width, n, wrap, flip, color, style) {
      const start = bank.length / 12;
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j < width; j++) {
          bank.push(0, 0, 0, 0, 0, 1, 0, 0, style, color, 4096 * 5 + id, 1);
          if (i === n || (!wrap && j === width - 1)) continue;
          const a = start + i * width + j,
            b = start + i * width + ((j + 1) % width);
          const c = a + width,
            d = b + width;
          if (flip) faces.push(a, b, c, c, b, d);
          else faces.push(a, c, b, c, d, b);
        }
      }
      return start;
    }
    const outside = patch(arc + 1, levels, false, false, 0xdf7463, 6);
    const inside = patch(arc + 1, levels, false, true, 0xdc6d5b, 6);
    const seam = patch(3, levels, false, true, 0xffbb88, 7);
    const far = patch(3, levels, false, false, 0xffbb88, 7);
    const water = patch(slices, rows, true, false, 0x38dcea, 5);
    const cap = bank.length / 12;
    bank.push(0, 0, 0, 0, -1, 0, 0, 0, 5, 0x41c4cd, 4096 * 5 + id, 1);
    for (let j = 0; j < slices; j++) {
      const a = water + rows * slices;
      faces.push(cap, a + ((j + 1) % slices), a + j);
    }
    const count = bank.length / 12;
    const ref = {
      vertices: new Float32Array(bank),
      indices: new Uint32Array(faces),
      count,
      triangles: faces.length / 3,
    };
    function point(t) {
      const x = clamp(t) * (rings.length - 1),
        i = Math.min(rings.length - 2, Math.floor(x)),
        f = x - i;
      const [ax, az] = rings[i],
        [bx, bz] = rings[i + 1];
      return [ax + (bx - ax) * f, top - height * t, az + (bz - az) * f];
    }
    const stem = Array.from({ length: levels + 1 }, (_, i) => point(i / levels));
    const angles = (n, delta) =>
      Array.from({ length: n + 1 }, (_, j) => {
        const a = delta + ((tau - 2 * delta) * j) / n;
        return [Math.sin(a), Math.cos(a), Math.sin(11 * a), Math.cos(11 * a), Math.sin(5 * a)];
      });
    const path = angles(arc, offset),
      circle = angles(slices, 0);
    // Use one rigid chest transform on both wall and water. Moving
    // the water along the axis therefore preserves volume when posed.
    const weights = S.GaitRig.bind(ref);
    for (let i = 0; i < count; i++) {
      const k = i * 8;
      weights[k] = 1;
      weights[k + 1] = weights[k + 2] = weights[k + 3] = 0;
      weights[k + 4] = 255;
      weights[k + 5] = weights[k + 6] = 0;
    }
    return (shared = {
      height,
      point,
      stem,
      path,
      circle,
      ref,
      weights,
      wallStart,
      outside,
      inside,
      seam,
      far,
      water,
      cap,
      chamber: stomach.meshes[0],
    });
  }
  function fluid(t, v, s) {
    const { height, point, circle, water, cap } = t;
    const available = s?.remaining || 0;
    const limit = s ? clamp((1 - s.tail) / s.width) : 0;
    const r = new Float64Array(rows + 1);
    const us = new Float64Array(rows + 1);
    let estimate = 0;
    for (let i = 0; i <= rows; i++) {
      const f = limit * (0.5 - 0.5 * Math.cos((Math.PI * i) / rows));
      const u = s ? s.tail + f * s.width : 0;
      us[i] = u;
      r[i] = Math.sqrt(Math.max(0, density(f)));
      if (i)
        estimate +=
          (polygon * height * (us[i] - us[i - 1]) * (r[i] ** 2 + r[i] * r[i - 1] + r[i - 1] ** 2)) / 3;
    }
    const scale = estimate > 0 ? Math.sqrt((available * 1e-6) / estimate) : 0;
    let bottom;
    for (let i = 0; i <= rows; i++) {
      const u = us[i],
        radius = r[i] * scale;
      const [x, y, z] = (bottom = point(u));
      const a = Math.max(0, i - 1),
        b = Math.min(i + 1, rows);
      const slope = ((r[b] - r[a]) * scale) / Math.max(1e-12, height * (us[b] - us[a]));
      const normal = 1 / Math.hypot(1, slope);
      for (let j = 0; j < slices; j++) {
        const [sn, cs] = circle[j];
        const k = 12 * (water + i * slices + j);
        v[k] = x + sn * radius;
        v[k + 1] = y;
        v[k + 2] = z + cs * radius;
        v[k + 3] = sn * normal;
        v[k + 4] = slope * normal;
        v[k + 5] = cs * normal;
        v[k + 6] = u;
        v[k + 7] = radius;
      }
    }
    v.set(bottom, 12 * cap);
    return scale;
  }
  function wall(t, v, s, scale) {
    const { stem, path, outside, inside, seam, far } = t;
    for (let i = 0; i <= levels; i++) {
      const u = i / levels;
      const [x, y, z] = stem[i];
      const f = s ? clamp((u - s.tail) / s.width) : 0;
      const liquid = scale * Math.sqrt(density(f));
      const belt = s ? Math.exp(-(((u - s.tail + 0.027) / 0.046) ** 2)) : 0;
      const open = 0.0039 + 0.0015 * u + 0.0008 * Math.cos(15 * u) - 0.002 * belt;
      const spread = 0.00044 + 0.00043 * Math.max(0, 1 - liquid / 0.006);
      const a = 0.0021 + 0.00046 * belt;
      const angle = 0.83 * Math.sin(9 * u) + 1.7 * u;
      const ca = Math.cos(angle),
        sa = Math.sin(angle);
      const base = Math.max(liquid + 0.00065 + spread, open);
      function place(index, r, sn, cs, nx, nz, occlusion) {
        const k = 12 * index;
        v[k] = x + sn * r;
        v[k + 1] = y;
        v[k + 2] = z + cs * r;
        v[k + 3] = nx;
        v[k + 4] = 0;
        v[k + 5] = nz;
        v[k + 6] = u;
        v[k + 7] = belt;
        v[k + 11] = occlusion;
      }
      for (let j = 0; j <= arc; j++) {
        const [sn, cs, p, q, h] = path[j];
        const fold = 0.86 * (p * ca + q * sa) + 0.14 * h;
        const r = base + spread * fold;
        const k = i * (arc + 1) + j;
        place(outside + k, r + a, sn, cs, sn, cs, 1);
        const lean = (q * ca - p * sa) * 0.52;
        place(inside + k, r, sn, cs, -sn + cs * lean, -cs - sn * lean, 0.87 - 0.1 * fold);
        if (j === 0 || j === arc) {
          const side = j === 0 ? -1 : 1;
          for (let m = 0; m <= 2; m++) {
            const width = m === 1 ? 0.00045 : 0;
            place(
              (j === 0 ? seam : far) + 3 * i + m,
              r + a * m * 0.5,
              sn + (side * width * cs) / r,
              cs - (side * width * sn) / r,
              side * cs + 0.6 * (m - 1) * sn,
              -side * sn + 0.6 * (m - 1) * cs,
              m === 1 ? 1 : 0.93,
            );
          }
        }
      }
    }
  }
  let revision = 0;
  const actors = [];
  function frame(slot, s) {
    const t = template();
    const cached = (actors[slot] ??= {
      layer: { ...t.ref, vertices: t.ref.vertices.slice(), weights: t.weights, bindSource: t.ref },
    });
    const key = s ? [s.tail, s.width, s.volume, s.entered].join('/') : 'empty';
    if (cached.key === key) return cached;
    const v = cached.layer.vertices;
    const scale = fluid(t, v, s);
    wall(t, v, s, scale);
    // The lower gauge marks the equivalent volume in one fixed upright
    // reference lumen. It does not model mixing or a meal already present.
    const fill = s?.entered > 1e-6 ? S.GastricFill.solve(t.chamber, s.entered, true) : null;
    const level = fill ? 1.175 + 0.001 * fill.level : 0;
    for (let j = 0; j < 12 * t.wallStart; j += 12) {
      const kind = v[j + 10] >> 12;
      if (kind < 18) continue;
      v[j + 9] = v[j + 1] < level ? 0x29bdd0 : t.ref.vertices[j + 9];
    }
    cached.revision = ++revision;
    cached.key = key;
    cached.level = level;
    cached.ml = fill?.ml ?? 0;
    return cached;
  }
  let marker;
  function solid(s) {
    marker ??= S.BolusMesh.create(template(), wall, () => ++revision);
    return marker(s);
  }
  const material = `
   if(kind==18. && uSipLevel!=0.) {
     vec3 p=1000.*vec3(local.x-.006,1.168-local.y,local.z-.043);
     float mm=max(length(dFdx(p)),length(dFdy(p)));
     float domain=1.-smoothstep(.86,3.1,mm);
     float fineRidge=1.-smoothstep(.25,1.52,mm);
     float coarse=rough(p*vec3(.036,.032,.04))-.5;
     float wrinkle=rough(p*vec3(.09,.066,.043))-.5;
     float side=39.*atan(p.y,p.x);
     float across=length(p.xy*vec2(.83,1.))-.14*p.z+9.4*coarse+3.5*wrinkle;
     float branch=rough(vec3(.159*across,side*.051,p.z*.012+2.56));
     float curl=rough(vec3(.175*across+1.2,side*.046+8.4,p.z*.012));
     float spread=.82+.37*rough(vec3(p.xy*vec2(.05,.02),.56));
     float band=.58*sin(.68*across+.06*side+5.3*branch+2.1*curl)+.56*(curl-.5)+.44*(branch-.5);
     float h=smoothstep(0.,1.,.55+spread*band);
     float crest=(.84*h+.31*branch+.27*coarse+.11*wrinkle)*(.55+.45*clamp((p.x+30.)/54.,0.,1.));
     float spots=(rough(.84*p)-.5)*fineRidge;
     float variation=rough(p*vec3(.21,.27,.24))-.5;
     float bed=rough(p*vec3(.057,.043,.058))-.5;
     float capillary=abs(rough(p*vec3(.23,.13,.065)+vec3(bed,.7*variation,0.))-.52);
     float vein=clamp(1.-11.5*capillary,0.,1.)*clamp(variation*2.1+.32,0.,1.)*domain;
     color=mix(vec3(.55,.125,.089),vec3(.908,.477,.356),.25+.52*crest+.27*variation);
     color+=.15*bed+vec3(.057,.054,.05)*spots-vec3(.075,.13,.11)*vein;
     relief=.001*(.87*crest*domain+.18*variation+.067*spots);
     ao=.8+.15*crest;spec=.39+.16*crest;power=51.;grain=.065*spots;scatter=.21;
     glint=.068*pow(shine,15.);
   }
  `;
  const finish = `
    if (kind==5. && fibre.z==5.) {
       float rim=pow(1.-clamp(abs(N.z),0.,1.),1.28);
       float band=rough(local*202.);
       float streak=pow(shine,55.);
       lit=mix(vec3(.013,.37,.51),vec3(.12,.84,.91),.35*diffuse+.38*rim+.19*band);
       lit+=vec3(.35,.61,.58)*rim+vec3(.5,.69,.68)*streak;
    }
    if (kind==5. && fibre.z==8.) {
       float edge=pow(1.-clamp(abs(N.z),0.,1.),1.5);
       float fibreNoise=rough(vec3(local.x*630.,fibre.x*36.,local.z*540.));
       float grain=rough(vec3(local.x*1430.,fibre.x*104.,local.z*1430.));
       lit=mix(vec3(.62,.23,.05),vec3(1.,.84,.42),.16+.28*diffuse+.54*fibreNoise);
       lit+=vec3(.19,.145,.05)*(grain-.46)+vec3(.15,.24,.18)*edge;
       lit+=vec3(.34,.31,.20)*pow(shine,42.);
    }
    if (kind==5. && fibre.z==6.) lit*=1.-.32*fibre.y;
    if (uSipLevel>0. && kind>=18. && kind<=20.) {
       float h=local.y-uSipLevel;
       float aa=max(fwidth(h),.00025);
       float pool=1.-smoothstep(-aa,aa,h);
       float edge=1.-smoothstep(.00025,.00078+aa,abs(h));
       lit=mix(lit,vec3(.04,.70,.81)*(.69+.27*diffuse)+.26*lit,pool*.94);
       lit+=vec3(.28,.66,.59)*edge;
    }
 `;
  const sample = (x, y, z) => S.BodyFinish.noise(x, y, z) + 0.5;
  // Long folds follow the curved body and taper near the antrum.
  // Warped coordinates split the ridges instead of repeating a ring.
  function rug(x, y, z) {
    const n = sample;
    const u = x - 6,
      v = y - 7,
      w = z + 7;
    const coarse = n(0.036 * u, 0.032 * v, 0.04 * w) - 0.5;
    const fold = n(0.09 * u, 0.066 * v, 0.043 * w) - 0.5;
    const side = Math.atan2(v, u) * 39;
    const path = Math.hypot(u * 0.83, v) - w * 0.14;
    const cross = path + 9.4 * coarse + 3.5 * fold;
    const b = n(0.159 * cross, side * 0.051, w * 0.012 + 2.56);
    const c = n(0.175 * cross + 1.2, side * 0.046 + 8.4, w * 0.012);
    const width = 0.82 + 0.37 * n(u * 0.05, v * 0.02, 0.56);
    const band =
      0.58 * Math.sin(0.68 * cross + 0.06 * side + 5.3 * b + 2.1 * c) + 0.56 * (c - 0.5) + 0.44 * (b - 0.5);
    const form = clamp(0.55 + width * band);
    const h = form * form * (3 - 2 * form);
    return (0.84 * h + 0.31 * b + 0.27 * coarse + 0.11 * fold) * (0.55 + 0.45 * clamp((u + 30) / 54));
  }
  function mucosa(c, q, x, y, z, facing, scale) {
    const n = sample;
    const p = x * 1000,
      r = (1.175 - y) * 1000,
      s = (z - 0.05) * 1000;
    const d = Math.max(0.23, 650 / scale);
    const h = rug(p, r, s);
    const dx = (0.93 * (rug(p + d, r, s) - h)) / d;
    const dy = (0.93 * (rug(p, r + d, s) - h)) / d;
    const micro = n(0.8 * p, 0.8 * r, 0.8 * s) - 0.5;
    const tone = n(0.21 * p, 0.27 * r, 0.24 * s) - 0.5;
    const variation = n(0.057 * p, 0.043 * r, 0.058 * s) - 0.5;
    const grain = micro + 0.35 * tone;
    const rim = clamp(0.68 + 0.28 * h + 0.23 * facing);
    const shadow = 0.35 + 0.65 * facing;
    const shine = clamp(1 - 6.2 * ((dx + 0.18 + grain * 0.24) ** 2 + (dy + 0.22 + tone * 0.15) ** 2));
    const wet = (79 * shine ** 9 + 23 * shine ** 2) * rim;
    const ridges = clamp(0.3 + 0.37 * h + 0.62 * dx + 0.65 * dy + grain * 0.125 + 0.21 * tone);
    const veining = Math.abs(n(0.23 * p + variation, 0.13 * r + 0.7 * tone, 0.065 * s) - 0.52);
    const vein = clamp(1 - 11.5 * veining) * clamp(tone * 2.1 + 0.32);
    const reflect = clamp(0.826 + 0.12 * variation + 0.24 * (shadow - 0.5) + 0.12 * grain - 0.24 * vein);
    c[q] = (143 + 101 * ridges + 26 * variation) * reflect + wet + 0.069 * c[q];
    c[q + 1] = (38 + 92 * ridges + 26 * variation) * reflect + wet + 0.065 * c[q + 1];
    c[q + 2] = (32 + 75 * ridges + 16 * tone) * reflect + 0.92 * wet + 0.077 * c[q + 2];
  }
  // Software WebGL would evaluate the complete material for every
  // overlapping triangle. Reconstruct it only at the nearest surface.
  function shade(c, q, kind, style, x, y, z, facing, scale, level) {
    const noise = S.BodyFinish.noise;
    const u = noise(x * 96, y * 96, z * 96);
    const v = noise(x * 286, y * 286, z * 286);
    const fine = clamp((scale - 700) / 1200);
    const film = 1 - clamp(facing);
    if (kind === 5 && style === 8) {
      const grain = noise(x * 630, y * 376, z * 560);
      const shine = film * film + 0.12 * u + fine * 0.12 * v;
      c[q] = 237 + 41 * grain + 28 * shine;
      c[q + 1] = 147 + 82 * grain + 74 * shine;
      c[q + 2] = 46 + 51 * grain + 77 * shine;
      return;
    }
    if (kind === 5 && style === 5) {
      const sparkle = clamp((film - 0.3) * 1.8);
      c[q] = 11 + 53 * film + 18 * film * film;
      c[q + 1] = 152 + 45 * film + 36 * sparkle + 43 * u;
      c[q + 2] = 185 + 40 * film + 15 * sparkle + 28 * u;
      return;
    }
    const base = 1 + 0.095 * u + fine * 0.052 * v;
    if (kind === 18) {
      mucosa(c, q, x, y, z, facing, scale);
    } else {
      c[q] *= base;
      c[q + 1] *= base;
      c[q + 2] *= base;
    }
    if (level > 0 && kind >= 18 && kind <= 20) {
      const h = (y - level) * Math.min(2000, scale);
      const a = clamp(0.5 - h);
      const edge = clamp(1.4 - Math.abs(h));
      c[q] = c[q] * (1 - 0.87 * a) + 11 * a + 76 * edge;
      c[q + 1] = c[q + 1] * (1 - 0.78 * a) + a * (143 + 25 * u) + 81 * edge;
      c[q + 2] = c[q + 2] * (1 - 0.75 * a) + a * (173 + 24 * v) + 82 * edge;
    }
  }
  S.SwallowMesh = Object.freeze({ frame, solid, material, finish, shade });
})(globalThis.HWMStudio);
