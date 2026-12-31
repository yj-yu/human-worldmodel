/* Native right knee, BodyParts3D 4.0, DBCLS (CC BY 4.0). Shared
 * records keep this view available offline. No per-frame mesh downloads.
 * All four bones use the exact rigid frames audited by stairs_bones.py.
 * Soft tissue attachment regions are illustrative. */
(function (S) {
  'use strict';
  const G = S.GaitRig,
    O = S.OxygenMesh;
  const { first, kneecap, turn, add, smooth } = G.skeleton;
  const femur = first(-1),
    shin = femur + 1,
    cap = kneecap(-1);
  const bony = new Map([
    [3365, femur],
    [3387, shin],
    [3366, shin],
    [3381, cap],
  ]);
  const tiles = [
    ...bony.keys(),
    1394,
    1395,
    1397,
    1406,
    1410,
    1414,
    1421,
    1429,
    1430,
    1433,
    1434,
    1435,
    1436,
    1437,
    1439,
    1440,
    1441,
    1442,
    1443,
    1444,
    2130,
    2131,
    2137,
    2143,
    2150,
    2152,
    2162,
    2166,
    2167,
    2170,
    2172,
    2132,
    2144,
    2151,
    2153,
    2171,
    2173,
    2181,
    2182,
    2193,
  ];
  const pins = {
    3381: [-83, 460, 33],
    3387: [-105, 430, -9],
    3366: [-116, 420, -23],
    3365: [-99, 512, -9],
    2170: [-82, 463, -31],
    2171: [-81, 491, -33],
    1442: [-138, 542, 10],
    1433: [-99, 601, 59],
    1394: [-108, 366, -76],
    1395: [-115, 551, -53],
  };
  const kind = (id, m) => (bony.has(id) ? 2 : m.layer);
  const shell = [0, 0, 1, 0, 0, 0, 0, 0];
  function levels(mode, opacity) {
    const a = shell.slice();
    if (mode === 'muscle') {
      a[1] = opacity;
    } else if (mode === 'vessels') {
      a[2] = opacity;
      a[7] = 1;
    } else if (mode !== 'knee') throw new RangeError('knee layer');
    return a;
  }
  // A warm surface on the patella distinguishes it from the femoral groove.
  const finish = `
 if(kind==3.){
    float pore=rough(local*968.+vec3(textureValue));
    float field=rough(local*148.);
    float seed=rough(local*335.+field*.85);
    float pit=1.-smoothstep(.06,.26,pore);
    float bone=(seed-.5)*.085+(field-.5)*.074;
    color*=.91+.31*bone-.055*pit*closeUp;
    grain=bone-.046*pit*closeUp+(pore-.5)*.083*fine;
    relief=(seed-.5)*.000092*fine-pit*.000053*closeUp;
    spec=.124;power=39.;scatter=.062;
 }
 `;
  const rig = { ...S.ReachRig, skinStudy: { material: finish } };
  function layer(parts, group, anchors) {
    const count = parts.reduce((n, p) => n + p.n, 0);
    const vertices = new Float32Array(12 * count);
    const indices = new Uint32Array(parts.reduce((n, p) => n + p.geometry.indices.length, 0));
    let first = 0,
      offset = 0;
    const ranges = new Map();
    for (const p of parts) {
      const { positions: v, normals, indices: f, uvs } = p.geometry;
      const { id, key, n, code, reference: m } = p;
      const a = S.Body.anatomy().layers[group].vertices.subarray(
        m.layerVertex * 12 + 6,
        m.layerVertex * 12 + 9,
      );
      const c =
        code === 3381
          ? 0xffbf72
          : code === 3366
            ? 0xc9b797
            : code === 3387
              ? 0xe7d9c2
              : code === 3365
                ? 0xf4e2c2
                : code === 1442
                  ? 0xce5546
                  : code === 1433
                    ? 0xcc4e41
                    : m.finish.rgb.reduce((x, v) => 256 * x + Math.round(v * 255), 0);
      const target = pins[code] ?? m.bounds.center.map((x) => x * 1000);
      let near = Infinity,
        pin = 0;
      for (let j = 0; j < n; j++) {
        const base = 12 * (first + j);
        let d = 0;
        for (let k = 0; k < 3; k++) {
          const xyz = v[j * 3 + k];
          d += (xyz * 1000 - target[k]) ** 2;
          vertices[base + k] = xyz;
          vertices[base + k + 3] = normals[j * 3 + k];
          vertices[base + k + 6] = a[k];
        }
        if (d < near) {
          near = d;
          pin = first + j;
        }
        vertices[base + 9] = c;
        vertices[base + 10] = 4096 * m.finish.type + id;
        vertices[base + 11] = 0.15 + 0.85 * uvs[2 * j + 1];
      }
      ranges.set(key, { id, n, first, pin, layer: group, code });
      for (let j = 0; j < f.length; j++) indices[offset + j] = first + f[j];
      offset += f.length;
      first += n;
    }
    const batch = { count, vertices, indices, triangles: indices.length / 3 };
    const w = group === 2 ? new Uint8Array(8 * count) : O.bind(batch, ranges);
    for (const { first, n, pin, code } of ranges.values()) {
      for (let j = first; j < first + n; j++) {
        const k = 8 * j;
        if (group === 2) {
          w[k] = bony.get(code);
          w[k + 4] = 255;
          continue;
        }
        const y = vertices[12 * j + 1];
        if (y < 0.223 || y > 0.591) continue;
        const anterior = [1433, 1441, 1442, 1443].includes(code);
        // The extensor tendon follows the patella between the lower
        // quadriceps and the tibial insertion. No tendon force is inferred.
        if (anterior) {
          const a = Math.round(255 * smooth(0.455, 0.588, y));
          const b = Math.round(255 * (1 - smooth(0.389, 0.445, y)));
          w.set([femur, shin, cap, 0, a, b, 255 - a - b, 0], k);
        } else if (group === 7) {
          // Use the same broad transition on branches and trunks.
          const a = Math.round(255 * smooth(0.391, 0.548, y));
          w.set([femur, shin, 0, 0, a, 255 - a, 0, 0], k);
        }
      }
      const p = vertices.subarray(pin * 12, pin * 12 + 3);
      anchors.set(code, (pose) => G.attach(pin, w, pose, p));
    }
    batch.weights = w;
    return batch;
  }
  function build() {
    const { byId } = S.Body.anatomy(),
      bins = Array.from({ length: 8 }, () => []),
      anchors = new Map();
    const seen = new Set(),
      names = {};
    for (const p of O.native()) {
      const code = Number(p.key.slice(2));
      if (!tiles.includes(code)) continue;
      const reference = byId[p.id],
        group = kind(code, reference);
      if (![1, 2, 7].includes(group) || reference.key !== p.key || seen.has(code))
        throw Error('Knee atlas IDs');
      seen.add(code);
      names[p.id] = code;
      bins[group].push({ ...p, reference, code });
    }
    if (seen.size !== tiles.length) throw Error('Incomplete knee atlas');
    const layers = bins.map((p, i) => layer(p, i, anchors));
    const anchor = (code, pose) => anchors.get(code)(pose);
    return { layers, anchor, names };
  }
  function prepare(pose) {
    // Joint slots 38–40 are used only in this isolated lower-limb view.
    return O.detail(pose);
  }
  function arc(pose) {
    const leg = pose.markers[0],
      q = pose.bones.subarray(8 * femur, 8 * femur + 8);
    const pivot = add(leg.knee, turn(q, [-0.058, 0, 0]));
    const at = (t, r) => add(pivot, turn(q, [0, -r * Math.cos(t), -r * Math.sin(t)]));
    const theta = (pose.legs[0].flex * Math.PI) / 180;
    return {
      pivot,
      from: at(0, 0.083),
      to: at(theta, 0.083),
      curve: Array.from({ length: 29 }, (_, i) => at((theta * i) / 28, 0.067)),
    };
  }
  let geo;
  S.StairsKnee = Object.freeze({ rig, levels, prepare, arc, mesh: () => (geo ??= build()) });
})(globalThis.HWMStudio);
