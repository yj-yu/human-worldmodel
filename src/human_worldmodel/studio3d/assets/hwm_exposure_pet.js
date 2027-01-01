/* Group comparison of two 0–30 minute scans. The meshes are anatomical
 * landmarks. There is no patient volume, dynamic interpolation or dosing. */
(function (S) {
  'use strict';
  const D = S.ExposurePetData;
  const sites = Object.keys(D.observed);
  const methods = Object.keys(D.scores);
  const modes = {
    baseline: methods.filter((k) => 'blood' in D.scores[k]),
    given: methods.filter((k) => !('blood' in D.scores[k])),
  };
  const signed = (v, n = 1) =>
    (Math.abs(v) < 0.5 * 10 ** -n ? '' : v < 0 ? '−' : '+') + Math.abs(v).toFixed(n);
  const labels = (t) => ({
    blood: t('혈액', 'Blood'),
    liver: t('간', 'Liver'),
    kidney: t('신장', 'Kidneys'),
    spleen: t('비장', 'Spleen'),
    myocardium: t('심근', 'Heart wall'),
    pancreas: t('췌장', 'Pancreas'),
    brain: t('뇌', 'Brain'),
    muscle: t('골격근', 'Muscle'),
  });
  const parts = {
    body: [
      ['brain', 'blood', 'liver', 'muscle'],
      ['myocardium', 'spleen', 'pancreas', 'kidney'],
    ],
    trunk: [
      ['blood', 'liver', 'pancreas'],
      ['myocardium', 'spleen', 'kidney'],
    ],
    abdomen: [
      ['liver', 'pancreas'],
      ['spleen', 'kidney'],
    ],
  };
  const points = {
    blood: [0.014, 1.37759, 0.00353],
    myocardium: [0.02806, 1.29816, 0.03986],
    spleen: [0.08478, 1.16484, 0.00372],
    pancreas: [0.01241, 1.11947, 0.03081],
    muscle: [-0.12191, 0.63119, 0.00712],
  };
  // Use just the ascending aorta and arch as a blood landmark to avoid
  // suggesting that every vessel was segmented and separately measured.
  function region(p) {
    if (['FJ3411', 'FJ3413'].includes(p.key)) return 'blood';
    if (p.key === 'FJ2428') return 'myocardium';
    if (p.key === 'FJ2629') return 'pancreas';
    if (['FJ1442', 'FJ1442M'].includes(p.key)) return 'muscle';
    if (['liver', 'kidney', 'spleen'].includes(p.group)) return p.group;
    if (['brain', 'cerebellum'].includes(p.group)) return 'brain';
    return '';
  }
  let geometry;
  function atlas() {
    if (geometry) return geometry;
    const { codes, words } = S.ExposureScene.mapSites(sites, region);
    const surfaces = [];
    for (const p of S.Body.anatomy().ranges.values()) if (codes[p.id]) (surfaces[p.layer] ??= []).push(p.id);
    geometry = { codes, words, surfaces };
    return geometry;
  }
  function tint(v, limit = 50) {
    if (v == null) return [0.57, 0.62, 0.65];
    const a = [0.87, 0.89, 0.81],
      b = v < 0 ? [0.13, 0.65, 1.13] : [1.21, 0.36, 0.15],
      weight = Math.min(1, Math.abs(v) / limit) ** 0.67;
    return a.map((x, i) => x + (b[i] - x) * weight);
  }
  function read(method, site, quantity) {
    const reference = D.observed[site],
      predicted = D.scores[method][site];
    if (quantity === 'observed') return reference.change_pct;
    if (!predicted) return null;
    return quantity === 'estimate' ? predicted.change_pct : predicted.change_pct - reference.change_pct;
  }
  function overlay(t, method, quantity, only) {
    const value = (k) => read(method, k, quantity),
      limit = quantity === 'gap' ? 75 : 50;
    return {
      key: only ? 'pet-solo' : 'pet',
      only,
      points,
      parts,
      names: labels(t),
      label(k) {
        const v = value(k);
        return v == null ? t('입력값', 'Input') : signed(v) + (quantity === 'gap' ? ' pp' : '%');
      },
      tints(focus, mode) {
        const { codes, words, surfaces } = atlas(),
          rgba = new Float32Array(sites.length * 4);
        sites.forEach((k, i) => {
          const bright = k === focus ? 1.15 : 1;
          const rgb = tint(value(k), limit).map((x) => x * bright);
          rgba.set([...rgb, k === focus ? 1 : only ? 0.09 : 0.86], 4 * i);
        });
        // Kidney, splenic and pancreatic tissue share layer 4 with
        // anterior organs. Isolate within the layer before depth sorting.
        const code = sites.indexOf(focus) + 1;
        const shown = only
          ? surfaces.map((list) =>
              list.some((i) => codes[i] === code) ? list.filter((i) => codes[i] === code) : list,
            )
          : surfaces;
        const levels =
          mode === 'body'
            ? [0.22, 0.1, 0.17, 0.15, 0.42, 0.16, 0.4, 0.48]
            : [0.084, 0.05, 0.085, 0.12, 0.42, 0.12, 0.4, 0.48];
        return { codes, words, rgba, levels, surfaces: shown };
      },
    };
  }
  function csv(method) {
    const scores = D.scores[method];
    const rows = [
      [
        'doi',
        'window_min',
        'tracer',
        'held_out_by',
        'followup_blood',
        'model',
        'site',
        'n_pairs',
        'baseline_mean_suv_min',
        'followup_mean_suv_min',
        'observed_mean_change_pct',
        'observed_change_sd_pp',
        'estimated_mean_suv_min',
        'estimated_mean_change_pct',
        'estimated_minus_observed_pp',
        'mae_suv_min',
        'error_factor',
        'directions_correct',
        'seven_tissue_error_factor',
      ],
    ];
    for (const site of sites) {
      const q = D.observed[site],
        y = scores[site];
      rows.push([
        D.doi,
        30,
        '11C_glyburide',
        'volunteer',
        scores.blood ? 'withheld' : 'input',
        method,
        site,
        q.n,
        q.baseline,
        q.followup,
        q.change_pct,
        q.sd_pct,
        y?.mean,
        y?.change_pct,
        y ? +read(method, site, 'gap').toFixed(6) : '',
        y?.mae,
        y?.factor,
        y?.correct,
        scores.tissues.factor,
      ]);
    }
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  S.ExposurePet = Object.freeze({
    sites,
    modes,
    parts,
    signed,
    labels,
    region,
    atlas,
    tint,
    read,
    overlay,
    csv,
  });
})(globalThis.HWMStudio);
