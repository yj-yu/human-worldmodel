/* Native BodyParts3D cardiac detail in the body renderer. All 3D positions
 * stay in atlas metres. Section caps are rebuilt from the current triangles,
 * including the cusps, rather than dragged along from the reference pose. */
(function (S) {
  'use strict';
  const A = S.AtlasRenderer;
  // The two measurement planes follow the corresponding AnatomyBook views.
  const planes = {
    four: [[0.254, 0.915, 0.312], [12.12, 1303.19, 26.22], 3.5],
    short: [[-0.63, 0.499, -0.595], [36, 1295, 47], 0],
  };
  const modes = ['four', 'short', 'valves', 'casts', 'surface'];
  const wallKeys = ['FJ2428', 'FJ2438', 'FJ2439'];
  const casts = { FJ2422: 0xda3950, FJ2423: 0x247fb8, FJ2424: 0x5ca6d8, FJ2425: 0xfa785e };
  const selected = (p, mode) => {
    if (mode === 'casts') return p.group === 'chamber';
    if (mode === 'valves') return p.group === 'valves' || (p.group === 'heart' && !wallKeys.includes(p.key));
    if (mode === 'surface') return p.group !== 'chamber' && p.group !== 'valves';
    return p.group !== 'chamber';
  };
  function plane(mode, mm = 0) {
    if (!modes.includes(mode) || !Number.isFinite(mm) || Math.abs(mm) > 24)
      throw RangeError('Cardiac section');
    if (!planes[mode]) return [0, 0, 0, 1];
    const [d, p, base] = planes[mode],
      length = Math.hypot(...d);
    const normal = d.map((x) => x / length);
    return [...normal.map((x) => -x), (base + mm + normal.reduce((sum, x, i) => sum + x * p[i], 0)) / 1000];
  }
  function color(p) {
    if (p.group === 'chamber') return [24, casts[p.key]];
    if (p.group === 'valves') return [22, 0xffd69f];
    if (p.group === 'coronary') return [25, 0xfa7652];
    if (p.group === 'cardiac vein') return [25, 0x718ede];
    return [21, wallKeys.includes(p.key) ? 0xb53943 : 0xd25c51];
  }
  function decorate(m) {
    let offset = 0;
    const weights = A.wallWeights({
      count: m.parts.reduce((n, p) => n + (p.group === 'heart' ? p.n : 0), 0),
    });
    for (const p of m.parts) {
      if (p.group === 'heart') {
        p.grain = weights.subarray(offset, offset + 4 * p.n);
        offset += 4 * p.n;
      } else if (p.group === 'valves') {
        p.grain = A.valveCoordinates({ count: p.n, geometry: p.geometry, parts: [p] });
      }
      p.material = color(p);
    }
  }
  let prepared = false;
  function layout(mode) {
    const m = S.CardiacMotion.model();
    if (!prepared) {
      decorate(m);
      prepared = true;
    }
    const records = m.parts.filter((p) => selected(p, mode));
    const count = records.reduce((s, p) => s + p.n, 0);
    const vertices = new Float32Array(12 * count);
    const bind = new Float32Array(3 * count);
    const indices = new Uint32Array(records.reduce((s, p) => s + 3 * p.m, 0));
    let first = 0,
      head = 0;
    for (const p of records) {
      const { indices: f, uvs: uv } = p.geometry;
      const [kind, rgb] = p.material;
      bind.set(p.geometry.positions, first * 3);
      for (let i = 0; i < p.n; i++) {
        const j = 12 * (first + i),
          z = i * 4;
        const a = (vertices[j + 6] = p.grain?.[z] ?? 0),
          b = (vertices[j + 7] = p.grain?.[z + 1] ?? 0);
        if (kind === 21) {
          const xyz = p.geometry.positions,
            k = i * 3;
          vertices[j + 8] =
            1450 * (xyz[k + 1] - 1.3 + 0.55 * xyz[k] + 0.27 * xyz[k + 2] + 6 * xyz[k] * xyz[k + 2]);
        } else vertices[j + 8] = p.grain?.[z + 2] ?? 0;
        // Bake the epicardial accent into the software base colour too.
        let shade = rgb;
        if (kind === 21)
          shade =
            (Math.round(179 + 47 * a + 23 * b) << 16) |
            (Math.round(57 + 89 * a + 12 * b) << 8) |
            Math.round(64 + 39 * a + 15 * b);
        vertices[j + 9] = shade;
        vertices[j + 10] = p.id + 4096 * kind;
        vertices[j + 11] = 0.21 + 0.79 * uv[i * 2 + 1];
      }
      for (let i = 0; i < f.length; i++) indices[head++] = f[i] + first;
      first += p.n;
    }
    return { mode, records, vertices, bind, indices, count, triangles: head / 3, pump: -1 };
  }
  // Accumulate area-weighted normals after deformation. Shared vertex
  // indexing preserves the valve edges and fine trabeculae.
  function deform(batch, pump, m) {
    const v = batch.vertices,
      faces = batch.indices;
    let j = 0;
    for (const p of batch.records) {
      const points = m.pose(p, pump);
      for (let i = 0; i < points.length; i += 3, j += 12) {
        v[j] = points[i];
        v[j + 1] = points[i + 1];
        v[j + 2] = points[i + 2];
        v[j + 3] = v[j + 4] = v[j + 5] = 0;
      }
    }
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i] * 12,
        b = faces[i + 1] * 12,
        c = faces[i + 2] * 12;
      const x = v[b] - v[a],
        y = v[b + 1] - v[a + 1],
        z = v[b + 2] - v[a + 2];
      const u = v[c] - v[a],
        l = v[c + 1] - v[a + 1],
        w = v[c + 2] - v[a + 2];
      const nx = y * w - z * l,
        ny = z * u - x * w,
        nz = x * l - y * u;
      v[a + 3] += nx;
      v[a + 4] += ny;
      v[a + 5] += nz;
      v[b + 3] += nx;
      v[b + 4] += ny;
      v[b + 5] += nz;
      v[c + 3] += nx;
      v[c + 4] += ny;
      v[c + 5] += nz;
    }
    for (let j = 3; j < v.length; j += 12) {
      const x = v[j],
        y = v[j + 1],
        z = v[j + 2],
        sq = x * x + y * y + z * z;
      if (sq > 0) {
        const h = 1 / Math.sqrt(sq);
        v[j] = x * h;
        v[j + 1] = y * h;
        v[j + 2] = z * h;
      } else v[j + 2] = 1;
    }
    batch.pump = pump;
  }

  function slice(part, m, pump, clip) {
    // obliqueSection uses the atlas animation only for a non-zero
    // fourth argument. These points have already undergone contraction.
    const positions = m.pose(part, pump);
    return A.obliqueSection({ positions, indices: part.geometry.indices }, [part], clip, 0, [0, 0, 0]);
  }
  function cm2(flat) {
    let area = 0;
    for (let i = 0; i < flat.length; i += 12) {
      const u = flat[i + 4] - flat[i],
        v = flat[i + 5] - flat[i + 1];
      const a = flat[i + 8] - flat[i],
        b = flat[i + 9] - flat[i + 1];
      area += Math.abs(u * b - v * a);
    }
    return area * 5000;
  }
  // Put each leader on an actual triangle of the chamber section. A
  // plain centre of mass can fall in the septum of a crescent-shaped cut.
  function marker(vertices, planar) {
    let sum = 0;
    const center = [0, 0, 0];
    for (let i = 0; i < vertices.length; i += 12) {
      const u = planar[i + 4] - planar[i],
        v = planar[i + 5] - planar[i + 1];
      const x = planar[i + 8] - planar[i],
        y = planar[i + 9] - planar[i + 1];
      const w = Math.abs(u * y - v * x);
      for (let k = i; k < i + 3; k++) center[k - i] += w * (vertices[k] + vertices[k + 4] + vertices[k + 8]);
      sum += 3 * w;
    }
    if (!sum) return null;
    let best = Infinity,
      index = -1;
    for (let i = 0; i < vertices.length; i += 12) {
      let d = 0;
      for (let k = i; k < i + 3; k++)
        d += ((vertices[k] + vertices[k + 4] + vertices[k + 8]) / 3 - center[k - i] / sum) ** 2;
      if (d < best) {
        best = d;
        index = i;
      }
    }
    return center.map((_, j) => {
      const k = index + j;
      return (vertices[k] + vertices[k + 4] + vertices[k + 8]) / 3;
    });
  }
  function cut(batch, m, clip) {
    const { pump } = batch;
    const sections = [];
    let count = 0;
    const markers = [];
    const areas = S.CardiacMotion.keys.map((key) => {
      const { vertices, planar } = slice(m.byKey.get(key), m, pump, clip);
      markers.push(marker(vertices, planar));
      return cm2(planar);
    });
    for (const part of batch.records) {
      const { vertices: v } = slice(part, m, pump, clip);
      if (!v.length) continue;
      sections.push([part, v]);
      count += v.length / 4;
    }
    const indices = new Uint32Array(count);
    const vertices = new Float32Array(12 * count);
    let n = 0;
    for (const [part, v] of sections) {
      const [kind, color] = part.material;
      for (let j = 0; j < v.length; j += 4) {
        const i = 12 * n;
        vertices[i] = v[j];
        vertices[i + 1] = v[j + 1];
        vertices[i + 2] = v[j + 2];
        vertices[i + 3] = -clip[0];
        vertices[i + 4] = -clip[1];
        vertices[i + 5] = -clip[2];
        vertices[i + 6] = kind === 21 ? 1 : 0;
        vertices[i + 9] = kind === 21 ? 0xeb886b : color;
        vertices[i + 10] = 23 * 4096 + part.id;
        vertices[i + 11] = 1;
        indices[n] = n;
        n++;
      }
    }
    return { vertices, count, indices, areas, markers };
  }
  // The two columns are prepared before either is drawn. Keep their
  // deformable positions and normals independent. Identical topology
  // can share an index buffer, even across subsequent animation frames.
  const frames = [null, null];
  function scene(mode, pump, depth = 0, reference = false) {
    const slot = reference ? 1 : 0;
    const last = frames[slot];
    if (!Number.isFinite(pump) || pump < 0 || pump > 1) throw RangeError('Cardiac contraction');
    if (last && last.mode === mode && last.pump === pump && last.depth === depth) return last;
    const clip = plane(mode, depth);
    const m = S.CardiacMotion.model();
    let batch = last?.layer;
    if (batch?.mode !== mode) {
      const peer = frames[1 - slot]?.layer;
      batch = peer?.mode === mode ? { ...peer, vertices: peer.vertices.slice() } : layout(mode);
    }
    if (batch.pump !== pump) deform(batch, pump, m);
    const cap = planes[mode] ? cut(batch, m, clip) : null;
    frames[slot] = { mode, pump, depth, clip, layer: batch, cap, read: m.read(pump) };
    return frames[slot];
  }
  // Appearance only. Never modify depth, part ID or the underlying
  // surfaces. Match cut tissue in atlas coordinates and attach the
  // finer patterns on the inner and outer walls to their material points.
  function finish(buffer, layer, hits, f) {
    const { depth, ids, rgba } = buffer;
    const { indices, vertices: v, bind } = layer;
    const { width: w, height: h, m, scale } = f;
    const { grain, noise, shadows } = S.BodyFinish;
    grain();
    const shadow = shadows(f);
    const fine = Math.max(0, Math.min(1, (scale - 480) / 1220));
    const detail = Math.max(0, Math.min(1, (scale - 1400) / 1950));
    for (let y = 0, i = 0; y < h; y++) {
      const up = (h * 0.5 - y - 0.5) / scale - f.y;
      for (let x = 0; x < w; x++, i++) {
        if (!ids[i]) continue;
        const j = 4 * i,
          z = depth[i];
        let r = rgba[j],
          g = rgba[j + 1],
          b = rgba[j + 2];
        const onPlane = rgba[j + 3] > 253;
        const shade = shadow(buffer, i, x, y);
        if (onPlane) {
          // One continuous face across every strip in the section cap.
          // The pigmentation cues are illustrative, not tissue labels.
          const u = (x + 0.5 - w * 0.5) / scale - f.x;
          const X = m[0] * u + m[1] * up + m[2] * z;
          const Y = m[4] * up + m[5] * z - 0.443;
          const Z = m[6] * u + m[7] * up + m[8] * z;
          const a = 0.74 * X + 0.67 * Z,
            d = 0.5 * X - 0.63 * Y - 0.55 * Z;
          const clouds = noise(X * 114, Y * 114, Z * 114);
          const strands = noise(a * 631 + 1.1 * clouds, d * 104, Y * 437);
          const pores = noise(X * 1460, Y * 1230, Z * 1420);
          const lines = Math.sin(1670 * (a - 0.17 * d) + clouds * 6 + strands * 2);
          const texture = 0.21 * clouds + fine * (0.34 * strands + 0.042 * lines) + detail * 0.29 * pores;
          const band = Math.max(0, strands + 0.18 * pores - 0.13) * fine;
          const light = 0.9 + texture;
          if (rgba[j + 3] === 255) {
            r = (r * 0.59 + 61) * light + 55 * band;
            g = (g * 0.58 + 12) * light + 74 * band;
            b = (b * 0.61 + 13) * light + 60 * band;
          } else {
            r *= light;
            g *= light;
            b *= light;
          }
        } else {
          const face = hits[2 * i],
            uv = hits[2 * i + 1];
          const a = indices[face],
            c = indices[face + 1],
            d = indices[face + 2];
          const U = (uv & 65535) / 65535,
            V = (uv >>> 16) / 65535,
            W = 1 - U - V;
          const X = W * bind[a * 3] + U * bind[c * 3] + V * bind[d * 3];
          const Y = W * bind[a * 3 + 1] + U * bind[c * 3 + 1] + V * bind[d * 3 + 1];
          const Z = W * bind[a * 3 + 2] + U * bind[c * 3 + 2] + V * bind[d * 3 + 2];
          const kind = v[a * 12 + 10] >> 12;
          const coarse = noise(X * 209, Y * 209, Z * 209);
          const micro = noise(X * 836, Y * 836, Z * 836);
          let texture = coarse * 0.17 + micro * 0.24 * fine;
          let sheen = 0;
          if (kind === 21) {
            const bundle = W * v[a * 12 + 8] + U * v[c * 12 + 8] + V * v[d * 12 + 8] + coarse * 3.7 + micro;
            const grain = Math.sin(bundle) * 0.057 + Math.cos(bundle * 1.97) * 0.031;
            const relief = noise((X + 0.45 * Z) * 603, Y * 215, (Z - 0.31 * X) * 548);
            texture += grain * detail + 0.19 * relief * fine;
            sheen = Math.max(0, relief + 0.26 * micro - 0.22) * fine * 73;
          } else if (kind === 22) {
            texture += 0.14 * noise(1350 * X, 270 * Y, 745 * Z) * fine;
            sheen = 34 * Math.max(0, micro);
          }
          r = r * (0.98 + texture) + sheen;
          g = g * (0.94 + texture) + sheen;
          b = b * (0.96 + texture) + sheen;
        }
        // Occlusion is computed from the final geometry, including the
        // leaflet tips and trabeculae, with two physical sampling radii.
        rgba[j] = r * (1 - 0.6 * shade);
        rgba[j + 1] = g * (1 - 0.76 * shade);
        rgba[j + 2] = b * (1 - 0.78 * shade);
      }
    }
  }
  // Fibre phase and leaflet coordinates are defined in the undeformed
  // atlas so the fine features stay attached as the ventricle twists.
  const material = String.raw`
   if(kind==21.){
     float lining=fibre.y;
     float clusters=rough(local*266.);
     float coat=fibre.x*(.54+.46*smoothstep(.29,.75,clusters));
     float bundle=fibre.z+3.2*textureValue+.72*micro;
     float streak=.55*sin(bundle)+.28*sin(2.09*bundle+clusters)+.17*sin(4.7*bundle+textureValue);
     float ridge=pow(.5+.5*cos(.47*bundle+clusters*6.5),4.);
     color=mix(base,vec3(.99,.71,.37),coat*.7);
     color=mix(color,vec3(.74,.245,.25),lining*.38);
     grain+=(1.-coat)*(.099*streak*closeUp+.17*lining*ridge*fine);
     relief=(.000114*streak*closeUp+.00058*lining*ridge*fine)*(1.-.69*coat)+.00015*coat*(clusters-.5);
     spec=.43;power=73.;scatter=.25;
     glint=.06*pow(shine,14.)*(.6+.6*micro);
   }else if(kind==22.){
     float flex=fibre.y+.033*fibre.x*fibre.x+.23*fibre.z;
     float line=sin(flex*8.3+2.2*textureValue)*.5+.25*sin(flex*16.+micro);
     color=mix(vec3(.91,.56,.39),vec3(.995,.927,.744),.38+.48*textureValue);
     relief=.000072*line*closeUp;
     grain+=.086*line*closeUp;
     spec=.58;power=93.;scatter=.17;
   }else if(kind==23.){
     float ring=sin(1754.*(local.x+.41*local.y-.21*local.z)+textureValue*8.);
     float thread=rough(local*vec3(943.,318.,753.));
     float pores=rough(local*vec3(1460.,1230.,1420.))-.5;
     float fleck=smoothstep(.67,.96,thread+.18*pores)*fine;
     color=mix(base,vec3(.87,.435,.358),.75*fibre.x)+fleck*vec3(.067,.096,.088);
     grain+=(.31*(thread-.5)+.048*ring)*fine+.235*pores*closeUp;
     relief=.000135*(thread-.5)*fine+.000046*(ring+pores)*closeUp;
     spec=.12;power=32.;scatter=.19;
   }else if(kind==24.||kind==25.){
     color=mix(color,color*vec3(1.23,1.25,1.17),.5+.42*textureValue);
     spec=.47;power=88.;scatter=.15;
     grain*=.3;
     glint=.095*pow(shine,9.);
   }`;
  const levels = Object.freeze([0, 0, 0, 0, 0, 0, 1, 0]);
  S.BodyHeart = Object.freeze({ material, finish, modes: Object.freeze(modes), plane, scene, levels, cm2 });
})(globalThis.HWMStudio);
