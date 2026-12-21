/* Two routes in the same BodyParts3D coordinates. The IV entry is an
 * illustrative right elbow. No catheter position was recorded in the data.
 * Separate GI and portal spans deliberately leave a gap at absorption. */
(function (S) {
  'use strict';
  const B = S.Body,
    P = S.PathwayMesh;
  const arm = [3349, 3362, 3368, 3384, 3391],
    veins = [2287, 2270, 2269, 3587, 3583, 3645, 2272, 2286, 2341, 2312];
  const color = { iv: '#74d6ff', gut: '#ffb579', portal: '#57ffcf' };
  const courses = [
    [
      [2287, 0, -222, -185, 17],
      [2270, 1, 1141, 1313, 34],
      [2269, 1, 1314, 1397, 21],
      [2269, 0, -124, -83, 17],
      [3587, 0, -82, -24, 20],
      [3583, 1, 1423, 1383, 15],
      [3645, 1, 1383, 1355, 13],
    ],
    [[2563, 1, 1450, 1198, 48]],
    [
      [3647, 1, 1021, 1142, 40],
      [1853, 1, 1144, 1182, 14],
    ],
  ];
  let cache;
  function build() {
    if (cache) return cache;
    const data = B.anatomy();
    const parts = (test) => data.parts.filter((p) => test(p, Number(p.key.slice(2))));
    const bone = parts((p) => p.group === 'thorax' || p.group === 'spine');
    const sleeve = parts(
      (p, id) =>
        (['upper arm', 'pectorals', 'deltoids'].includes(p.group) && /right/i.test(p.name)) ||
        arm.includes(id) ||
        [1456, 1486, 1487].includes(id),
    );
    const iv = parts((p, id) => veins.includes(id));
    const trunk = parts((p) =>
      [
        'heart',
        'cardiac vein',
        'coronary',
        'aortic',
        'pulmonary arteries',
        'pulmonary veins',
        'pulmonary vein',
        'hepatic arteries',
        'hepatic veins',
      ].includes(p.group),
    );
    const gut = parts((p, id) => (p.group === 'portal' && id !== 3082) || [3647, 3443, 3644].includes(id));
    const { studyLayers: base, bins } = P.build();
    const studyLayers = [
      P.surface(bone),
      base[1],
      base[2],
      base[3],
      P.surface(sleeve),
      P.surface(iv),
      P.surface(trunk),
      P.surface(gut),
    ];
    const groups = [bone, bins[1], bins[2], bins[3], sleeve, iv, trunk, gut];
    const lines = courses.map((spans) =>
      spans.map(([id, axis, start, stop, n]) => {
        const p = data.ranges.get('FJ' + id);
        const points = P.sections(data, p, axis, start, stop, n);
        if (points.length < 2) throw new RangeError('Empty route ' + id);
        return { key: p.key, name: p.name, points };
      }),
    );
    const traces = lines.map((group, i) => ({
      name: ['iv', 'gut', 'portal'][i],
      points: group.flatMap((r) => r.points),
    }));
    cache = {
      groups,
      studyLayers,
      lines,
      traces,
      parts: groups.flat().length,
      triangles: studyLayers.reduce((n, v) => n + v.triangles, 0),
    };
    return cache;
  }
  const anchor = [
    [-0.062, 1.262, 0.011],
    [0, 1.188, 0.031],
  ];
  const home = () => ({ yaw: 0, pitch: 0, zoom: 1, dx: 0, dy: 0, site: null });
  function camera(view, index, w, h) {
    const center = view.site || anchor[index];
    const v = { ...B.initialView(), yaw: view.yaw + (index ? -0.19 : 0.16), pitch: view.pitch + 0.044 };
    const f = B.frame(v, w, h),
      [x, y] = f.project(center);
    const scale = view.zoom * Math.min(w / (index ? 0.355 : 0.44), h / (index ? 0.652 : 0.534));
    v.zoom = scale / f.scale;
    v.x = (w / 2 - x) / f.scale + view.dx / scale;
    v.y = (y - h / 2) / f.scale - view.dy / scale;
    return v;
  }
  function opacity(index, mode) {
    if (mode === 1) return index ? [0.06, 0.12, 0.13, 0.23, 0, 0, 0.38, 1] : [0.085, 0, 0, 0, 0.066, 1, 0.63, 0];
    if (mode === 2)
      return index ? [0.065, 0.93, 0.9, 0.69, 0, 0, 0.16, 0.22] : [0.47, 0, 0, 0, 0.92, 0.47, 0.86, 0];
    return index ? [0.16, 0.78, 0.74, 0.59, 0, 0, 0.77, 1] : [0.38, 0, 0, 0, 0.55, 1, 0.97, 0];
  }
  S.PriorAnatomy = Object.freeze({ build, home, camera, opacity, color });
})(globalThis.HWMStudio);
