/* Paired lower limbs. Original BodyParts3D 4.0 geometry (DBCLS,
 * CC BY 4.0). Paired atlas records include distinct left-side offsets. */
(function (S) {
  'use strict';
  const effortIds =
    '1394M 1397M 1418M 1395M 1435M 1436M 1444M 3179 3180 3181 3182 3185 3241 3244 3247 3250 3253 3256 3258 3259 3260 3264 3266 3267 3270 3271 3275 3280 3282 3293 3294 3295 3298 3307 3311 3312 3315 3328 3329 1383M 1384M 1385M 1386M 1387M 1388M 1389M 1390M 1391M 1393M 1396M 1398M 1399M 1400M 1401M 1402M 1403M 1404M 1406M 1407M 1408M 1409M 1410M 1411M 1412M 1413M 1414M 1415M 1421M 1422M 1425M 1426M 1427M 1429M 1430M 1432M 1434M 1437M 1438M 1439M 1440M 1445M 3288 1433M 1441M 1442M 1443M 3393 1392M 1405M 1423M 1424M';
  const effortRecords = '';
  const keys = effortIds.split(' ').map((v) => 'FJ' + v);
  function native() {
    const records = new Map();
    const right = S.OxygenMesh.native(records);
    const stream = effortRecords ? Uint8Array.from(atob(effortRecords), (c) => c.charCodeAt(0)) : null;
    const left = S.AtlasRenderer.studySurfaces(keys, stream, records);
    return right.filter((p) => S.Body.anatomy().byId[p.id].layer !== 7).concat(left);
  }
  const G = S.GaitRig,
    O = S.OxygenMesh;
  const { smooth, first, kneecap } = G.skeleton;
  // Archive order, bilateral. The electrodes cannot separate the
  // long and short biceps heads. They share a single channel.
  const ids = Object.freeze([1418, 1433, 1442, 1436, 1395, 1397, 1437, 1439]);
  const names = (t) => [
    t('큰볼기근', 'Gluteus maximus'),
    t('넙다리곧은근', 'Rectus femoris'),
    t('가쪽넓은근', 'Vastus lateralis'),
    t('반힘줄근', 'Semitendinosus'),
    t('넙다리두갈래근', 'Biceps femoris'),
    t('장딴지근 안쪽갈래', 'Medial gastrocnemius'),
    t('가자미근', 'Soleus'),
    t('앞정강근', 'Tibialis anterior'),
  ];
  const sites = (t) => [
    t('허리', 'Waist'),
    t('가슴', 'Chest'),
    t('왼쪽 발목', 'Left ankle'),
    t('오른쪽 발목', 'Right ankle'),
  ];
  // Targets in mm on this atlas. Snap to the original surface, not
  // the centre of a bounding box or an assumed electrode position.
  const pins = [
    [-113, 852, -121],
    [-100, 629, 71],
    [-156, 598, 22],
    [-54, 630, -74],
    [-103, 601, -74],
    [-47, 355, -83],
    [-115, 293, -59],
    [-98, 268, 48],
  ];
  function channel(code) {
    return code === 1444 ? 4 : ids.indexOf(code);
  }
  function key(index, side = -1) {
    if (!Number.isInteger(index) || !ids[index] || ![1, -1].includes(side)) throw new RangeError('limb-site');
    return 'FJ' + ids[index] + (side > 0 ? 'M' : '');
  }
  // Signal is a log2 ratio. 1× is turquoise, values at or beyond
  // 1/4× and 4× use the end colours. Preserve all numbers for labels.
  const tone = (z) => (z < 0 ? 0.56 + 0.51 * Math.max(-1, z / 2) : 0.56 + 0.39 * Math.min(1, z / 2));
  const color = (z) =>
    z == null
      ? '#78909d'
      : '#' +
        G.tint(tone(z))
          .map((v) =>
            Math.round(v * 255)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('');
  function layer(items, anchors, bySite) {
    const anatomy = S.Body.anatomy();
    const count = items.reduce((n, p) => n + p.n, 0);
    const vertices = new Float32Array(12 * count),
      indices = new Uint32Array(items.reduce((n, p) => n + 3 * p.m, 0));
    const ranges = new Map();
    let vertex = 0,
      offset = 0;
    for (const p of items) {
      const ref = anatomy.byId[p.id],
        left = p.key.endsWith('M');
      const side = left ? 1 : -1;
      const code = parseInt(p.key.slice(2), 10);
      const ch = channel(code);
      const aim = pins[ch];
      const { positions, normals, indices: f, uvs } = p.geometry;
      const base = anatomy.layers[ref.layer].vertices.subarray(
        ref.layerVertex * 12 + 6,
        ref.layerVertex * 12 + 9,
      );
      const packed = ref.finish.rgb.reduce((a, v) => 256 * a + Math.round(v * 255), 0);
      let best = Infinity,
        pin = 0;
      for (let j = 0; j < p.n; j++) {
        const i = 12 * (vertex + j);
        let d = 0;
        for (let k = 0; k < 3; k++) {
          vertices[i + k] = positions[3 * j + k];
          vertices[i + 3 + k] = normals[3 * j + k];
          vertices[i + 6 + k] = base[k];
          if (aim) d += (positions[3 * j + k] * 1000 - (k === 0 ? -side : 1) * aim[k]) ** 2;
        }
        if (d < best) {
          pin = vertex + j;
          best = d;
        }
        vertices[i + 9] = packed;
        vertices[i + 10] = ref.finish.type * 4096 + p.id;
        vertices[i + 11] = 0.15 + 0.85 * uvs[2 * j + 1];
      }
      for (let j = 0; j < f.length; j++) indices[offset + j] = vertex + f[j];
      if (ch >= 0) bySite[ch].push(indices.subarray(offset, offset + f.length));
      ranges.set(p.key, { first: vertex, n: p.n, pin, side, ch, code, layer: ref.layer });
      offset += f.length;
      vertex += p.n;
    }
    const batch = { count, vertices, indices, triangles: indices.length / 3 };
    if (!count) return batch;
    const w = O.bind(batch, ranges);
    for (const [name, { first: start, n, pin, ch, code, side }] of ranges) {
      const femur = first(side),
        cap = kneecap(side);
      const anterior = [1433, 1441, 1442, 1443].includes(code);
      for (let j = start; j < start + n; j++) {
        const k = 8 * j,
          y = vertices[12 * j + 1];
        if (anterior && y >= 0.223 && y <= 0.591) {
          const a = Math.round(255 * smooth(0.455, 0.588, y));
          const b = Math.round(255 * (1 - smooth(0.389, 0.445, y)));
          w.set([femur, femur + 1, cap, 0, a, b, 255 - a - b, 0], k);
        }
        w[k + 3] = ch + 1;
      }
      if (ch >= 0) {
        const point = vertices.subarray(pin * 12, pin * 12 + 3);
        anchors.set(name, (pose) => G.attach(pin, w, pose, point));
      }
    }
    batch.weights = w;
    return batch;
  }
  function build() {
    const { byId } = S.Body.anatomy();
    const buckets = Array.from({ length: 8 }, () => []),
      bySite = ids.map(() => []);
    const anchors = new Map(),
      idsByPart = new Map();
    const parts = native();
    for (const p of parts) {
      const ref = byId[p.id],
        ch = channel(parseInt(p.key.slice(2), 10));
      if (ref.key !== p.key || ![1, 2].includes(ref.layer)) throw Error('Limb atlas');
      if (ch >= 0) {
        idsByPart.set(p.id, ch);
        if (ref.finish.type !== 2) throw Error('Signal material');
      }
      const k = ch >= 0 ? 1 : ref.layer === 1 ? 7 : p.group === 'tendon' ? 4 : 2;
      buckets[k].push(p);
    }
    if (idsByPart.size !== 18 || parts.length !== 181) throw Error('Limb coverage');
    const layers = buckets.map((items) => layer(items, anchors, bySite));
    const all = layers[1];
    // Only the 18 measured surfaces need a change of index buffer when
    // isolating one pair. Keep the same vertex and joint buffers.
    const singles = bySite.map((arr) => {
      const indices = new Uint32Array(arr.reduce((s, x) => s + x.length, 0));
      let start = 0;
      for (const row of arr) {
        indices.set(row, start);
        start += row.length;
      }
      return { ...all, indices, triangles: indices.length / 3 };
    });
    layers[1] = layers[0];
    function frame(pose, heat, index = 0, solo = false, bones = 0.43, other = 0.2) {
      if (!singles[index] || ![bones, other].every((v) => v >= 0 && v <= 1))
        throw new RangeError('leg context');
      if (
        heat != null &&
        (heat.length !== 8 || !Array.from(heat).every((v) => Number.isFinite(v) && Math.abs(v) <= 3))
      )
        throw new RangeError('leg signal');
      const signal = new Float32Array(16).fill(-1);
      if (heat) for (let i = 0; i < 8; i++) signal[i] = tone(heat[i]);
      const leg = { ...O.detail(pose, true), signal, activity: !!heat };
      const levels = [0, 1, bones, 0, solo ? 0 : other, 0, 0, solo ? 0 : other];
      const layer = solo ? singles[index] : all;
      const triangles = layers.reduce((n, x, i) => n + (levels[i] > 0 ? x.triangles : 0), layer.triangles);
      return {
        pose: leg,
        levels,
        layer,
        revision: solo ? index + 1 : 0,
        triangles,
        site: index,
        anchors: [-1, 1].map((side) => anchors.get(key(index, side))(leg)),
      };
    }
    return { layers, all, singles, frame, idsByPart, parts: parts.length, anchors };
  }
  let data;
  S.EffortLimb = Object.freeze({
    native,
    ids,
    names,
    sites,
    key,
    color,
    tone,
    mesh: () => (data ??= build()),
    rig: S.StairsKnee.rig,
  });
})(globalThis.HWMStudio);
