/* Named entry points are camera targets. The actual stack always comes
 * from a ray through the deformed production surfaces, including on search. */
(function (S) {
  'use strict';
  const sites = [
    ['FJ2428', '심장', 'Heart', 0.21, 190],
    ['lung-right-upper', '폐', 'Lung', -0.19, 208],
    ['FJ3411', '대동맥', 'Aorta', 0.36, 154],
    ['FJ1833', '뇌', 'Brain', 0.57, 140],
    ['FJ2824', '간', 'Liver', -0.34, 230],
    ['FJ2564', '위', 'Stomach', 0.15, 214],
    ['FJ2629', '췌장', 'Pancreas', 0.19, 160],
    ['FJ2616', '소장', 'Intestine', 0.08, 205],
    ['FJ3147', '오른쪽 콩팥', 'Right kidney', 2.97, 159],
    ['FJ3145', '왼쪽 콩팥', 'Left kidney', -2.97, 159],
    ['FJ3149', '방광', 'Bladder', -0.09, 147],
    ['FJ1512', '위팔', 'Arm', -0.45, 124],
    ['FJ1433', '허벅지', 'Thigh', -0.15, 162],
    ['FJ1397', '종아리', 'Calf', 3.04, 142],
  ];
  function preset(part) {
    const record = sites.find((row) => row[0] === part.key);
    const diameter = Math.min(222, Math.max(70, Math.round(part.bounds.maxExtent * 1420)));
    return { key: part.key, yaw: record?.[3] ?? 0.15, diameter: record?.[4] ?? diameter };
  }
  function inspect(p, t) {
    if (p.layer === 6) return ['heart-four', t('심장 내부', 'Heart chambers')];
    if (p.layer === 5) return ['ga-open', t('기체 교환', 'Gas exchange')];
    if (p.group === 'kidney' || p.group === 'renal arteries' || p.group === 'renal veins')
      return ['tu-open', t('재흡수', 'Reabsorption')];
    if (p.group === 'urinary') return ['vo-open', t('배뇨 과정', 'Voiding')];
    if (p.key === 'FJ2824') return ['hv-open', t('간소엽', 'Liver lobule')];
    if (p.key === 'FJ2564') return ['digest-wall', t('위 수축', 'Gastric waves')];
    if (p.key === 'FJ2629' || p.key === 'FJ2630') return ['digest-pancreas', t('췌장과 췌관', 'Pancreas')];
    if (p.group === 'digestive' && /jejunum|duodenum|ileum|duodenal|small intestine/i.test(p.name))
      return ['absorption-lab', t('융모·흡수', 'Villi')];
    if (p.layer === 4) return ['ol-open', t('식사 표식', 'Meal tracer')];
    if (p.layer === 7) return ['pulse-open-map', t('혈류 분배', 'Blood flow')];
    if (p.group === 'calf') return ['achilles-open', t('아킬레스건', 'Achilles')];
    if (p.group === 'quadriceps') return ['oxy-open', t('근육 산소', 'Muscle O₂')];
    if (p.layer === 0) return ['ht-open', t('체온', 'Temperature')];
    return ['rx-open', t('몸의 반응', 'Body response')];
  }
  const clean = (v) =>
    String(v)
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^a-z0-9가-힣]/gu, '');
  const terms = new Map([
    ['콩팥', '신장'],
    ['이자', '췌장'],
    ['지라', '비장'],
    ['넙다리뼈', '대퇴골'],
    ['허벅지', '대퇴'],
    ['심장', 'heart'],
    ['동맥혈관', '동맥'],
  ]);
  let index;
  function search(query) {
    const q = clean(query);
    if (!q) return [];
    index ??= S.Body.anatomy().parts.map((p) => {
      const site = sites.find((row) => row[0] === p.key);
      const values = [p.ko, p.name, p.key, p.fma, site?.[1] || '', site?.[2] || ''].map(clean);
      return { p, values, group: clean(p.group) };
    });
    const alt = terms.get(q);
    const scores = [];
    for (const { p, values, group } of index) {
      let score = 99;
      for (const [i, value] of values.entries()) {
        const k = i < 4 ? 0 : 1;
        if (value === q) score = Math.min(score, k);
        else if (value.startsWith(q)) score = Math.min(score, k + 2);
        else if (value.includes(q)) score = Math.min(score, k + 4);
        else if (alt && value.includes(alt)) score = Math.min(score, 6);
      }
      if (group.includes(q) || (alt && group.includes(alt))) score = Math.min(score, 7);
      if (score < 99) scores.push({ p, score });
    }
    return scores.sort((a, b) => a.score - b.score || b.p.m - a.p.m || a.p.id - b.p.id).map((row) => row.p);
  }
  S.DepthCatalog = Object.freeze({ sites, preset, inspect, search });
})(globalThis.HWMStudio);
