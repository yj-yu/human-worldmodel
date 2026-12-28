/* Map signed model changes to the relevant structures of the same atlas.
 * The colors are per-indicator, not local concentration or perfusion maps.
 * The material uses the normal depth and picking buffers, including in gait.
 */
(function (S) {
  'use strict';
  const sites = [
    // default indicator, stable anchor id, focus span in metres
    ['glucose', 'FJ3411', 0.44],
    ['hr', 'FJ2428', 0.27],
    ['ventilation', 'lung-right-upper', 0.43],
    ['stomach', 'FJ2564', 0.32],
    ['intestine', 'FJ2616', 0.38],
    ['insulin', 'FJ2629', 0.22],
    ['excreted', 'FJ3147', 0.34],
    ['bladder', 'FJ3149', 0.19],
    ['transit', 'FJ3146', 0.42],
    ['oxygen', 'FJ1433', 0.65],
    ['sweatRate', 'FJ2810', 1.24],
    ['glucose', 'FJ3411', 0.51],
  ];
  const tissue = {
    hr: 1,
    flow: 1,
    breaths: 2,
    ventilation: 2,
    stomach: 3,
    intestine: 4,
    absorbed: 4,
    insulin: 5,
    formed: 6,
    excreted: 6,
    bladder: 7,
    storedGlucose: 7,
    concentration: 7,
    voided: 7,
    released: 7,
    transit: 8,
    oxygen: 9,
    energy: 9,
    evap: 10,
    sweatRate: 10,
    glucose: 11,
    retained: 0,
  };
  const renal = (k) => [6, 7, 8].includes(tissue[k]);
  function code(p) {
    if (!p) return 0;
    if (p.layer === 6) return 1;
    if (p.layer === 5) return 2;
    if (p.key === 'FJ2564') return 3;
    if (p.group === 'digestive' && /jejunum|ileum|duodenum/i.test(p.name)) return 4;
    if (p.key === 'FJ2629') return 5;
    if (p.group === 'kidney') return 6;
    if (p.key === 'FJ3149') return 7;
    if (['FJ3144', 'FJ3146'].includes(p.key)) return 8;
    if (p.layer === 1) return 9;
    if (p.group === 'skin') return 10;
    if (p.layer === 7) return 11;
    return 0;
  }
  let mapping;
  function ids() {
    if (mapping) return mapping;
    const words = new Uint32Array(512),
      codes = new Uint8Array(4096);
    for (const part of S.Body.anatomy().parts) {
      const i = part.id;
      codes[i] = code(part);
      words[i >> 3] |= codes[i] << ((i & 7) * 4);
    }
    mapping = { words, codes };
    return mapping;
  }
  function options(selected, scales, focus, pose) {
    const site = tissue[selected];
    const levels = [0.5, 0.69, 0.61, 0.39, 0.96, 0.88, 1, 0.76];
    const close = focus > 0.6;
    // At organ scale remove overlying anatomy to expose the queried mesh.
    if (close)
      for (let j = 0; j < 8; j++) {
        const target =
          site === 1 ? 6 : site === 2 ? 5 : site === 9 ? 1 : site === 10 ? 0 : site === 11 ? 7 : 4;
        if (j === target) levels[j] = 1;
        // Preserve a silhouette and the vascular landmarks while keeping
        // fine vessels visible through the overlying tissue.
        else if (j === 7) levels[j] *= 0.42;
        else if (j === 0 || j === 2 || (j === 6 && target === 5) || (j === 5 && target === 6))
          levels[j] *= 0.19;
        else levels[j] = 0;
      }
    const signals = new Float32Array(12 * 4);
    for (let i = 0; i < sites.length; i++) {
      const here = i === site && i > 0;
      const value = i === 0 ? null : scales[here ? selected : sites[i][0]];
      signals.set([value ?? 0, +here, Number.isFinite(value) ? 1 : 0, focus], 4 * i);
    }
    return {
      pose,
      immutablePose: true,
      levels,
      delta: false,
      focus: -1,
      part: 0,
      reveal: !close,
      cut: 0,
      plane: [0, 0, 0, 1],
      effects: [0, 0, 0, 0, 0, 0, 0, 0],
      tractOnly: close && renal(selected),
      gutMode: !close ? null : site === 5 ? 'pancreas' : site === 3 || site === 4 ? 'route' : null,
      response: { ...ids(), signals },
    };
  }
  S.BodyResponseMesh = Object.freeze({ sites, tissue, code, ids, renal, options });
})(globalThis.HWMStudio);
