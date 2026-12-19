(function (root) {
  'use strict';
  const studio = (root.HWMStudio = root.HWMStudio || {});
  const { corticalAreas } = studio.AtlasRenderer;
  const { chapterImages, FMA_INDEX, REF_INDEX } = studio.AtlasData;
  const { t, language } = studio.Language;
  const lineIcons = {
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0Zm-1.7 4.6L21 21',
    layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
    skin: 'M3 6q3-3 6-1t6 0q3-2 6 0v13q-3-2-6 0t-6 0q-3-2-6 1zM3 10q3-3 6-1t6 0q3-2 6 0M7 14v.2M11 13v.2M16 13.5v.2',
    skeleton: 'M4.7 14.1 14 4.8C13 1 19 1 19 5c4 0 4 6 0 5l-9.4 9.4c1 3.6-5 3.8-5-.1-4 0-3.8-5.8.1-5.2Z',
    muscles: 'M4 20l1-4C7 7 11 7 15 6l4-3 2 2-3 4c-1 4-1 8-10 10l-3 2zM8 16q2-5 7-7M10 16q4-2 6-6',
    organs: 'M11 5Q5 2 5 9c-5 6 3 11 9 12s7-6 5-10q-2-4-5-4l2-4h-4l-1 2Zm-6 7q8-7 11 3M8 10l2-4m5 5 4-3',
    vasculature: 'M9 22V12Q9 8 4 7V4q5 0 7 3V2h3v8q3-3 6-3v3q-6 1-7 6v6M4 16l5 2m9-3-5 4',
    nervous:
      'M12 5C9 1 6 4 6 6 2 6 2 11 4 12c-3 3-1 6 2 6 0 4 6 4 6 0V5c3-4 6-1 6 1 4 0 4 5 2 6 3 3 1 6-2 6 0 4-6 4-6 0M6 6l2 2M4 12q4-1 4 3m10-9-2 3m4 3q-4-1-4 3',
    cellular: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-7-1a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 16l2 1m6-4 1-2',
    eye: 'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    eyeOff: 'M3 3l18 18M2 12q1-2 4-5m4-2q6-2 12 7l-3 4m-4 2q-6 3-13-6',
    cut: 'M3 6l9-4 9 4v11l-9 5-9-5zM3 6l9 5 9-5M12 11v11M7.5 4l9 5v10.5',
    plus: 'M5 12h14M12 5v14',
    minus: 'M5 12h14',
    close: 'M6 6l12 12M6 18 18 6',
    down: 'M6 9l6 6 6-6',
    arrow: 'M9 6l6 6-6 6',
    cube: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
    reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
    undo: 'M8 4l-5 5 5 5M4 9h10a5 5 0 0 1 0 10H9',
    tag: 'M3 12V3h9l10 10-9 9zM9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
    link: 'M9 15l6-6m-5-3 2.2-2.2a5.7 5.7 0 0 1 8 8L18 14M6 10l-2.2 2.2a5.7 5.7 0 0 0 8 8L14 18',
    expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
    rotate: 'M8 9c-9 2-7 8 4 8S25 11 16 9M8 6l3 3-3 3M12 3v2m0 8v8',
    inspect: 'M4 4h16v16H4zM14 4v16m3-12v1m0 3v1',
    pulse: 'M2 12h5l4-9 3 18 3-9h5',
    help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9q0-2 3-2c3 0 4 3 1 5l-1 1v1m0 3v.1',
    camera:
      'M3 6h4l2-3h6l2 3h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    flip: 'M3 8h18l-4-4M21 16H3l4 4',
    focus: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    isolate: 'M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4',
    pause: 'M8 5v14m8-14v14',
    play: 'M7 4l12 8-12 8z',
  };
  function icon(id) {
    return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + lineIcons[id] + '"/></svg>';
  }
  function shortName(node) {
    const brief = {
      cell_reticulum: 'Rough ER',
      cell_golgi: 'Golgi apparatus',
      pathway_mtor: 'mTORC1',
      pathway_ampk: 'AMPK',
      pathway_nfkb: 'NF-κB',
      pathway_nrf2: 'NRF2',
      pathway_glut4: 'GLUT4',
      pathway_insulin_receptor: 'Insulin receptor',
      dermal_shell: 'Skin',
      skeleton_spine: 'Spine',
      skeleton_cranium: 'Skull',
      skeleton_ribcage: 'Rib cage',
      skeleton_upper_limbs: 'Arm bones',
      skeleton_femur_knee: 'Leg bones',
      organ_lungs: 'Lungs',
      organ_kidneys: 'Kidneys',
      vasculature_aorta_vc: 'Aorta & vena cava',
      brain_cortex: 'Brain',
      spinal_peripheral_nerves: 'Spinal cord & nerves',
      fem_l4_l5_disc: 'L4–L5 disc',
      fem_knee_cartilage: 'Knee cartilage',
      cell_plasma_membrane: 'Cell membrane',
      cell_nucleus_chromatin: 'Nucleus',
      cell_mitochondria: 'Mitochondria',
      dti_tracts: 'White matter',
    };
    return brief[node.component_id] || node.label_en.split(' (')[0].split(' [')[0];
  }
  // Labels for sets whose English concept is broader than any one member.
  // Reuse translated FJ labels only if the concept and part are identical.
  const conceptKo = {
    FMA11343: '오른발',
    FMA11344: '왼발',
    FMA12516: '치아',
    FMA13303: '상완골',
    FMA13478: '척주',
    FMA13894: '요추 추간판',
    FMA13895: '경추 추간판',
    FMA10455: '흉추 추간판',
    FMA14334: '신장정맥',
    FMA14337: '간정맥',
    FMA14751: '신장동맥',
    FMA14752: '오른쪽 신장동맥',
    FMA14753: '왼쪽 신장동맥',
    FMA14769: '간동맥',
    FMA14771: '총간동맥',
    FMA14778: '오른쪽 간동맥',
    FMA14779: '왼쪽 간동맥',
    FMA15414: '오른쪽 간문맥',
    FMA15415: '왼쪽 간문맥',
    FMA15746: '간 8분절',
    FMA20394: '인체',
    FMA228642: '전신 혈관',
    FMA23881: '골격계',
    FMA23889: '손목뼈',
    FMA24728: '얼굴',
    FMA265130: '호흡기',
    FMA26661: '오른쪽 기관지 나무',
    FMA26662: '왼쪽 기관지 나무',
    FMA3734: '대동맥',
    FMA3784: '내림대동맥',
    FMA45621: '폐혈관계',
    FMA45623: '체동맥계',
    FMA45662: '하부 호흡기',
    FMA45842: '폐동맥 분지',
    FMA46565: '두개골',
    FMA49893: '관상동맥',
    FMA50039: '우관상동맥',
    FMA50040: '좌관상동맥',
    FMA49911: '오른쪽 하폐정맥',
    FMA49913: '왼쪽 하폐정맥',
    FMA49914: '오른쪽 상폐정맥',
    FMA49916: '왼쪽 상폐정맥',
    FMA50028: '전대뇌동맥',
    FMA50031: '전대뇌동맥 가지',
    FMA50081: '중대뇌동맥 가지',
    FMA50586: '후대뇌동맥 가지',
    FMA5018: '뼈',
    FMA5022: '근육',
    FMA50454: '윌리스동맥고리',
    FMA50720: '동맥',
    FMA50723: '정맥',
    FMA50735: '간문맥',
    FMA50801: '뇌',
    FMA50863: '시신경',
    FMA50872: '우폐동맥',
    FMA50873: '좌폐동맥',
    FMA50875: '오른쪽 시신경',
    FMA50878: '왼쪽 시신경',
    FMA52570: '뇌신경 가지',
    FMA54449: '오른쪽 눈',
    FMA54450: '왼쪽 눈',
    FMA55244: '성대인대',
    FMA5865: '뇌신경',
    FMA61819: '왼쪽 대뇌반구',
    FMA65132: '신경',
    FMA66326: '폐동맥',
    FMA66643: '폐정맥',
    FMA66645: '문맥',
    FMA67292: '오른쪽 대뇌반구',
    FMA67498: '장기',
    FMA67944: '소뇌',
    FMA7088: '심장',
    FMA71132: '위장관',
    FMA7152: '소화계',
    FMA7154: '머리',
    FMA7158: '호흡계',
    FMA7161: '심혈관계',
    FMA7181: '몸통',
    FMA7184: '하지',
    FMA7185: '오른쪽 상지',
    FMA7186: '왼쪽 상지',
    FMA7187: '오른쪽 하지',
    FMA7188: '왼쪽 하지',
    FMA7197: '간',
    FMA7200: '소장',
    FMA7201: '대장',
    FMA7203: '신장',
    FMA7234: '삼첨판',
    FMA7235: '승모판',
    FMA7236: '대동맥판',
    FMA7237: '삼첨판 판막엽',
    FMA7241: '승모판 판막엽',
    FMA7246: '폐동맥판',
    FMA7309: '오른쪽 폐',
    FMA7310: '왼쪽 폐',
    FMA7333: '오른쪽 폐 상엽',
    FMA7371: '왼쪽 폐 하엽',
    FMA7482: '근골격계',
    FMA7574: '늑골',
    FMA9139: '흉추',
    FMA9576: '흉부',
    FMA9578: '골반',
    FMA9611: '대퇴골',
    FMA9713: '오른손',
    FMA9714: '왼손',
    FMA9826: '종격',
    FMA9915: '경추',
    FMA9921: '요추',
  };
  function addConcepts(book, entries, ref) {
    const concepts = new Map(),
      parents = new Map(),
      searchable = entries.slice();
    if (ref)
      for (const detail of [...cardiacViews.values(), ...brainViews.values(), ...renalViews.values()]) {
        const { key, name, ko, small } = detail;
        const fields = [key, name, ko, small];
        if (key === 'kidney-interior')
          fields.push('Kidney interior', '신장 내부', '콩팥 내부', '신장 속', 'Renal section');
        if (key === 'kidney-pyramids') fields.push('신장피라미드', '신추체', 'renal medulla', '신장 속질', '수질');
        if (key === 'kidney-papilla') fields.push('신장유두', '신유두', 'renal papilla');
        searchable.push({
          key,
          caption: name,
          ko,
          scope: renalStudy(key) ? 'Kidney views' : brainStudy(key) ? 'Brain views' : 'Heart views',
          names: fields.map(canonical),
          words: fields.join(' ').toLowerCase(),
        });
      }
    if (ref)
      for (const detail of lungViews.values()) {
        if (detail.key === 'surface') continue;
        const { image: key, name, ko, small } = detail;
        const fields = [key, name, ko, small];
        if (detail.key === 'carina') fields.push('Carina', '기관분기부');
        if (detail.key === 'hilum') fields.push('Pulmonary hilum', '폐문');
        searchable.push({
          key,
          caption: name,
          ko,
          scope: 'Lung views',
          names: fields.map(canonical),
          words: fields.join(' ').toLowerCase(),
        });
      }
    if (ref)
      for (const detail of skinDetails.values()) {
        const { key, name, ko, short, caption } = detail;
        const fields = [key, name, ko, short, caption];
        searchable.push({
          key,
          caption: name,
          ko,
          scope: 'Skin close-ups',
          names: fields.map(canonical),
          words: fields.join(' ').toLowerCase(),
        });
      }
    if (ref)
      for (const [key, title, offsets] of FMA_INDEX) {
        const single = offsets.length === 1 ? ref.parts[offsets[0]] : null;
        const direct = single?.fma === key;
        const ko = conceptKo[key] || (direct ? single.ko : '');
        const fields = [key, title, ko];
        if (key === 'FMA50454') fields.push('Circle of Willis', '대뇌동맥고리', '윌리스환');
        const caption = title.charAt(0).toUpperCase() + title.slice(1);
        const names = fields.filter(Boolean).map(canonical);
        const concept = { key, caption, ko, offsets, scope: 'FMA', names, words: fields.join(' ').toLowerCase() };
        concepts.set(key, concept);
        book.set(key, concept);
        if (!direct) searchable.push(concept);
        if (offsets.length > 1)
          for (const i of offsets) {
            const part = ref.parts[i];
            if (!parents.has(part.key)) parents.set(part.key, []);
            parents.get(part.key).push(concept);
          }
      }
    // Decoded motion parts have different array offsets. Membership is by
    // stable FJ key in all visibility, picking, and rendering passes.
    let cached = null;
    function study(key) {
      const concept = concepts.get(key);
      if (!concept) return null;
      if (cached?.key === key) return cached;
      const parts = concept.offsets.map((i) => ref.parts[i]);
      const ids = new Set(parts.map((p) => p.key));
      const groups = [...new Set(parts.map((p) => p.group))];
      const triangles = parts.reduce((total, p) => total + p.m, 0);
      const lowBranches = parts.length < 300 && (ids.has('FJ2041') || ids.has('FJ2044'));
      cached = {
        ...concept,
        parts,
        groups,
        triangles,
        lowBranches,
        hasIris: ids.has('FJ1297') || ids.has('FJ1348'),
        include: (p) => ids.has(p.key),
      };
      return cached;
    }
    function search(query) {
      const q = canonical(query);
      const code = concepts.get(q.toUpperCase());
      if (!code) {
        const results = findEntries(searchable, query);
        const level = ref && (spineMatch(query) || muscleMatch(query));
        if (level) results.unshift(level);
        return results;
      }
      // A separate 3.0 lung lobe can share the FMA code with 4.0 vessels.
      const lobes = entries.filter((e) => e.part?.lungStudy && e.part.fma === code.key);
      const members = code.offsets.map((i) => book.get(ref.parts[i].key));
      return members.length === 1 && members[0].part.fma === code.key
        ? [...lobes, ...members]
        : [...lobes, code, ...members];
    }
    function containing(key) {
      return (parents.get(key) || []).slice().sort((a, b) => a.offsets.length - b.offsets.length);
    }
    return { book, entries, concepts, study, containing, search };
  }
  // The original component identifiers are the only source of subject-specific readings.
  const OVERVIEW = { skin: 0.9, skeleton: 0, muscles: 0, organs: 0, vasculature: 1, nervous: 0 };
  const STUDIO_LAYERS = [
    ['skin', 'Surface', '#77d5ce'],
    ['skeleton', 'Skeleton', '#e6ceaa'],
    ['muscles', 'Muscles', '#e78167'],
    ['organs', 'Organs', '#df9397'],
    ['vasculature', 'Circulation', '#78aeee'],
    ['nervous', 'Neural', '#efbe65'],
  ];
  const layersAt = {
    1: OVERVIEW,
    2: { skin: 0.22, skeleton: 1, muscles: 0.38, organs: 0, vasculature: 0, nervous: 0 },
    3: { skin: 0.2, skeleton: 0, muscles: 0, organs: 1, vasculature: 0.78, nervous: 0 },
    4: { skin: 0.38, skeleton: 0, muscles: 0, organs: 0, vasculature: 0.34, nervous: 1 },
  };
  const HEART_GROUPS = [
    'heart',
    'valves',
    'coronary',
    'cardiac vein',
    'chamber',
    'aortic',
    'caval',
    'pulmonary',
    'pulmonary vein',
  ];
  const GROUPS = {
    skeleton_cranium: ['skull'],
    skeleton_spine: ['spine', 'discs'],
    skeleton_pelvis: ['pelvis'],
    skeleton_ribcage: ['thorax'],
    skeleton_upper_limbs: ['arm bones'],
    skeleton_femur_knee: ['leg bones'],
    muscle_pectorals: ['pectorals'],
    muscle_deltoids: ['deltoids'],
    muscle_biceps_triceps: ['upper arm'],
    muscle_erector_spinae: ['erector spinae'],
    muscle_glutes: ['gluteals'],
    muscle_hamstrings: ['hamstrings'],
    muscle_quadriceps: ['quadriceps'],
    muscle_gastrocnemius: ['calf'],
    dermal_shell: ['skin'],
    tract_digestive: ['digestive', 'liver', 'bile', 'spleen'],
    organ_heart: HEART_GROUPS,
    organ_lungs: [
      'lung-right-upper',
      'lung-right-middle',
      'lung-right-lower',
      'lung-left-upper',
      'lung-left-lower',
      'lung-trachea',
      'lung-bronchi',
      'lung-artery',
      'lung-vein',
    ],
    organ_liver: ['liver', 'bile'],
    organ_kidneys: ['kidney'],
    liver_segments: ['liver'],
    hepatic_vessels: ['hepatic arteries', 'portal', 'hepatic veins'],
    biliary_tree: ['bile'],
    renal_vessels: ['renal arteries', 'renal veins'],
    urinary_tract: ['kidney', 'urinary'],
    vasculature_aorta_vc: [
      'arteries',
      'cerebral arteries',
      'veins',
      'caval',
      'aortic',
      'renal arteries',
      'renal veins',
      'pulmonary arteries',
      'pulmonary veins',
      'hepatic arteries',
      'hepatic veins',
      'portal',
    ],
    cerebral_arteries: ['cerebral arteries'],
    cerebral_circle: ['cerebral arteries'],
    brain_cortex: ['brain', 'white matter', 'deep brain', 'brainstem', 'cerebellum', 'ventricles'],
  };
  // Select the 4.0 larynx from its original muscle, ligament, hyoid
  // and cartilage batches. The independent 3.0 lobes stay in their study.
  const support = ['airway', 'muscle', 'tendon', 'bone', 'skull'];
  const laryngeal = new Set(Array.from({ length: 41 }, (_, i) => 'FJ' + (2769 + i)));
  const vocal = new Set([
    'FJ2775',
    'FJ2776',
    'FJ2777',
    'FJ2784',
    'FJ2787',
    'FJ2788',
    'FJ2792',
    'FJ2793',
    'FJ2794',
    'FJ2802',
    'FJ2805',
    'FJ2806',
    'FJ2809',
  ]);
  const lungArteries = ['pulmonary', 'pulmonary arteries'];
  const lungVeins = ['pulmonary vein', 'pulmonary veins'];
  const RESPIRATORY = Object.freeze({
    airways: {
      name: 'Airways',
      ko: '기도',
      groups: [...support, 'bronchi'],
      include: (p) => laryngeal.has(p.key) || p.group === 'airway' || p.group === 'bronchi',
      landmarks: ['FJ2541', 'FJ2539', 'FJ2450', 'FJ2808', 'FJ2770'],
    },
    pulmonary_vessels: {
      name: 'Pulmonary vessels',
      ko: '폐혈관',
      groups: ['airway', 'bronchi', ...lungArteries, ...lungVeins],
      include: (p) =>
        p.group === 'bronchi' ||
        lungArteries.includes(p.group) ||
        lungVeins.includes(p.group) ||
        ['FJ2450', 'FJ2539', 'FJ2541'].includes(p.key),
      landmarks: ['FJ2966', 'FJ3019', 'FJ2924', 'FJ3020', 'FJ2925', 'FJ3040', 'FJ2950'],
    },
    pulmonary_arteries: {
      name: 'Pulmonary arteries',
      ko: '폐동맥',
      groups: lungArteries,
      include: (p) => lungArteries.includes(p.group),
      landmarks: ['FJ2966', 'FJ3019', 'FJ2924', 'FJ2881', 'FJ2978', 'FJ2900'],
    },
    pulmonary_veins: {
      name: 'Pulmonary veins',
      ko: '폐정맥',
      groups: lungVeins,
      include: (p) => lungVeins.includes(p.group),
      landmarks: ['FJ3020', 'FJ2925', 'FJ3040', 'FJ2950', 'FJ3063', 'FJ2926'],
    },
    larynx: {
      name: 'Larynx',
      ko: '후두',
      groups: support,
      include: (p) => laryngeal.has(p.key),
      landmarks: ['FJ2808', 'FJ2769', 'FJ2772', 'FJ2770', 'FJ2786', 'FJ2789', 'FJ2809'],
    },
    vocal_folds: {
      name: 'Vocal folds',
      ko: '성대',
      groups: ['airway', 'bone', 'muscle', 'tendon'],
      include: (p) => vocal.has(p.key),
      landmarks: ['FJ2787', 'FJ2805', 'FJ2788', 'FJ2806', 'FJ2775', 'FJ2792'],
    },
  });
  for (const [key, study] of Object.entries(RESPIRATORY)) GROUPS[key] = study.groups;
  const airwayStudy = (key) => (Object.hasOwn(RESPIRATORY, key) ? RESPIRATORY[key] : null);
  const ABDOMEN = Object.freeze({
    liver_segments: { name: 'Liver segments', ko: '간 분절', mode: 'segments', type: 1 },
    hepatic_vessels: {
      name: 'Hepatic vessels',
      ko: '간 혈관',
      mode: 'vessels',
      type: 2,
      keys: ['FJ1853', 'FJ2404', 'FJ2405', 'FJ3078', 'FJ3081', 'FJ2414', 'FJ2415', 'FJ2416'],
    },
    biliary_tree: {
      name: 'Biliary tree',
      ko: '담도와 담낭',
      mode: 'ducts',
      type: 3,
      keys: ['FJ2817', 'FJ3080', 'FJ3079', 'FJ3096', 'FJ3123'],
    },
    renal_vessels: {
      name: 'Renal vessels',
      ko: '신장 혈관',
      mode: 'vessels',
      type: 4,
      keys: ['FJ2038', 'FJ2046', 'FJ3477', 'FJ3577'],
    },
    urinary_tract: {
      name: 'Urinary tract',
      ko: '비뇨계',
      mode: 'urinary',
      type: 5,
      keys: ['FJ3145', 'FJ3147', 'FJ3144', 'FJ3146', 'FJ3149', 'FJ3148'],
    },
  });
  const arteryScope = (key) => key === 'cerebral_arteries' || key === 'cerebral_circle';
  const abdominalStudy = (key) => (Object.hasOwn(ABDOMEN, key) ? ABDOMEN[key] : null);
  const partStudy = (key) =>
    renalStudy(key) ||
    brainStudy(key) ||
    cardiacStudy(key) ||
    vesselStudy(key) ||
    gutStudy(key) ||
    skullStudy(key) ||
    spineStudy(key) ||
    muscleStudy(key);
  function validStudy(key, scale, sub) {
    if (renalStudy(key)) return scale === 3 && !sub;
    if (cardiacStudy(key)) return scale === 3 && sub === 'heart';
    if (gutStudy(key)) return scale === 3 && !sub;
    if (skullStudy(key) || spineStudy(key) || muscleStudy(key)) return scale === 2 && !sub;
    if (vesselStudy(key)) return scale === 1 && !sub;
    if (eyeStudy(key) || brainStudy(key)) return scale === 4 && !sub;
    if (arteryScope(key)) return scale === 4;
    if (airwayStudy(key)) return scale === 3 && !sub;
    const study = abdominalStudy(key);
    if (study) return scale === 3 && (study.type <= 3 ? sub === 'liver' : !sub);
    return true;
  }
  const regionParent = new Map();
  for (const [key, groups] of Object.entries(GROUPS)) {
    if (key.startsWith('skeleton_') || key.startsWith('muscle_'))
      for (const group of groups) regionParent.set(group, key);
  }
  const ABOUT = {
    gut_tract:
      'Follow the stomach into the small intestine. The colon frames its loops. Switch to Abdomen to see how the liver covers part of the stomach.',
    gut_abdomen:
      'Turn the model to locate the stomach behind the left lobe of the liver. Switch to Tract to keep this angle and see the bowel more clearly.',
    gut_upper:
      'Turn to the side to follow the esophagus into the stomach and the curve of the duodenum at its outlet. The atlas divides the tract into separate closed surfaces.',
    gut_oral:
      'Move the sagittal cut across the incisors to compare the tongue, palate and tooth roots. The shading on cut surfaces is illustrative.',
    gut_mouth:
      'Rotate the jaws to compare the gum line with the exposed crowns of the 28 permanent teeth. Select a tooth for its FDI number.',
    gut_tongue:
      'Look under the tongue for the paired sublingual and submandibular glands. The texture on the upper surface illustrates papillae.',
    gut_stomach:
      'Trace the shorter inner curve and the longer outer curve. Open Section to see the lining, or Vessels to trace the branches along both curves.',
    gut_section:
      'Slide the cut to expose the far wall. Thickness and mucosal folds illustrate the interior of the solid source model.',
    gut_gastric:
      'Compare the gastric vessels at the lesser curvature with the gastroepiploic vessels at the greater curvature. The faint stomach outline is a guide.',
    gut_small:
      'The duodenum, jejunum and ileum form the small intestine. The source splits the jejunum into 23 pieces and the ileum into 31. Their seams mark mesh boundaries.',
    gut_jejunum:
      'The jejunum follows the duodenum. Select any of its 23 pieces to see the proximal, middle or distal region assigned in the atlas.',
    gut_ileum:
      'The ileum approaches the large intestine at the ileocecal junction. Each of the 31 source pieces has its own ID.',
    gut_colon:
      'Follow the ascending, transverse and descending colon. Switch to Bands to see the three longitudinal strips of muscle on the colon.',
    gut_bands: 'Rotate the colon to compare the three taeniae. Each band follows a different path on the surface.',
    gut_mesentery:
      'The mesentery supports the intestinal loops and carries their vessels. Identify the transverse mesocolon, small bowel mesentery and mesoappendix.',
    gut_mesenteric:
      'Trace the superior and inferior mesenteric vessels against the outline of the mesenteries. The source shows selected branches.',
    gut_pancreas:
      'The duodenum curves around the head of the pancreas. Compare the ducts and vessels from this angle.',
    gut_ducts:
      'Follow the turquoise pancreatic duct tree toward the duodenum. The green structures are the common hepatic duct and cystic duct.',
    gut_pancreatic:
      'The splenic vessels follow the body of the pancreas. Rotate to find the vessels around the pancreatic head and duodenum.',
    skeleton_cranium:
      'The skull protects the brain and gives the face its shape. Rotate to trace the jaw and the bones around the eye sockets.',
    skeleton_ribcage:
      'The rib cage surrounds the heart and lungs. Costal cartilage connects the upper ribs to the sternum.',
    skeleton_pelvis:
      'The two hip bones transfer load from the spine to the legs. Each hip socket meets the head of a femur.',
    skeleton_femur_knee:
      'The femur joins the pelvis to the knee. The tibia bears most of the load between the knee and ankle.',
    skeleton_upper_limbs:
      'The humerus runs from shoulder to elbow. The radius and ulna carry movement through the forearm to the hand.',
    muscle_deltoids:
      'The three parts of the deltoid meet on the upper arm. Together they help lift the arm away from the body.',
    muscle_quadriceps:
      'Four muscles at the front of the thigh straighten the knee. The rectus femoris also helps flex the hip.',
    muscle_gastrocnemius: 'The gastrocnemius crosses the knee and ankle. It helps raise the heel during walking.',
    muscle_hamstrings: 'The muscles behind the thigh bend the knee. Most of them also help extend the hip.',
    muscle_glutes: 'The gluteal muscles move the hip and help keep the pelvis level as you walk.',
    muscle_erector_spinae: 'These paired muscles run alongside the spine and help extend and stabilize the back.',
    muscle_biceps_triceps:
      'The biceps flexes the elbow and turns the forearm palm up. The triceps straightens the elbow.',
    vascular:
      'Compare arteries and veins from the same angle. In the lungs, blue arteries carry blood from the heart and red veins bring it back. Some branches are missing in the source.',
    arterial_tree:
      'Arteries carry blood away from the heart. Systemic arteries appear red. The blue pulmonary arteries carry blood to the lungs. The source model contains gaps between some segments.',
    venous_tree:
      'Veins return blood toward the heart. The pulmonary veins are shown in red, and the hepatic portal system in teal. The source model contains selected branches.',
    dermal_shell:
      'The skin forms a protective barrier. The translucent outer surface lets you trace vessels from the heart to the limbs.',
    skeleton_spine:
      'The vertebral column supports the trunk and surrounds the spinal canal. Switch to the L4–L5 view to explore the modeled load.',
    muscle_pectorals:
      'The pectoralis major moves the upper arm toward the trunk and turns it inward. Rotate to see where it lies relative to the deltoid.',
    FJ1742:
      'The corpus callosum is a broad bundle of fibers linking the two cerebral hemispheres. In a midline section it curves above the ventricles.',
    FJ1781: 'The cerebellum helps coordinate movement and balance. Its folded surface lies behind the brainstem.',
    FJ1830: 'The cerebellum helps coordinate movement and balance. Its folded surface lies behind the brainstem.',
    FJ2541:
      'The trachea divides into the left and right main bronchi. This view follows their branches through the chest.',
    FJ2564:
      'The stomach mixes food with digestive secretions. Rotate to find the pancreas behind it and the duodenum at its outlet.',
    lung_section:
      'Follow the cut bronchi through each lobe. The darker centers mark the paths of the airways. The wall thickness and spongy texture are illustrative.',
    skull_surface:
      'See 22 bones and 28 permanent teeth in their original positions. Trace the coronal suture between the frontal and parietal bones.',
    skull_base:
      'Look down through a horizontal section at the floor of the skull. The brainstem continues into the spinal cord through the large opening in the occipital bone.',
    skull_exploded:
      'The bones move apart to reveal their inner surfaces. Some bones move together. Each jaw carries its own teeth.',
    dental_arches:
      'The arches are separated to show crowns and roots. Color and gloss illustrate the surfaces. Tissue boundaries are approximate.',
    dental_upper:
      'Look up at the biting surfaces of the upper teeth. Compare the narrow edges of the incisors with the broad cusps of the molars.',
    dental_lower:
      'Look down on the lower teeth. Follow each side from the incisors past the canine to the premolars and molars.',
    eye_globe:
      'Look through the clear cornea at the iris of the left eye. Light passes through its central opening, the pupil. Iris color and fine vessels are illustrative.',
    eye_section:
      'Follow the path of light through the cornea, pupil, lens and vitreous body to the retina. The clear structures are tinted to distinguish their boundaries.',
    eye_retina:
      'The retina lines the back of the eye. The dark spot represents the macula. The optic disc and branching vessels are drawn for teaching.',
    eye_optics:
      'Compare the cornea, iris, lens and ciliary region. The pieces keep their relative size. The gaps have been widened to reveal the structures.',
    eye_muscles:
      'Six muscles move the eyeball. Rotate to see how they attach to the sclera. Follow the optic nerve from the back of the eye.',
    airways:
      'Trace the trachea from the larynx down to its fork. The right main bronchus descends more steeply than the left.',
    pulmonary_arteries:
      'The pulmonary trunk divides into two arteries. Trace their branches to the right and left lungs. Blue marks blood on its way to collect oxygen.',
    pulmonary_veins:
      'Branches converge into the superior and inferior pulmonary veins on each side. These veins carry oxygenated blood toward the left atrium.',
    pulmonary_vessels:
      'The pulmonary arteries in blue carry blood from the heart toward the lungs. Pulmonary veins in red return oxygenated blood to the heart. The model shows selected branches.',
    larynx:
      'The thyroid cartilage shields the vocal folds. The cricoid cartilage forms a supporting ring below it. Rotate to view the epiglottis from behind.',
    vocal_folds:
      'Viewed from above, the two vocal ligaments border the opening called the glottis. The red vocalis muscles run alongside them. The thyroid cartilage and some outer muscles are hidden for clarity.',
    organ_lungs:
      'The right lung has three lobes and the left has two. Look through the lobes to trace the airways, or separate them to compare their shapes.',
    'lung-right-upper':
      'The right upper lobe reaches the apex of the lung. The horizontal fissure separates it from the middle lobe.',
    'lung-right-middle':
      'Only the right lung has a middle lobe. It lies between the horizontal and oblique fissures, toward the front of the chest.',
    'lung-right-lower':
      'The right lower lobe sits behind the other two lobes and rests on the diaphragm. Rotate to see its broad posterior surface.',
    'lung-left-upper':
      'The indentation on its inner front edge makes room for the heart. The projection below this cardiac notch is the lingula.',
    'lung-left-lower':
      'The oblique fissure separates the two left lobes. The lower lobe rests on the diaphragm and occupies much of the back of the lung.',
    'lung-artery':
      'Blue branches carry blood from the right ventricle to the lungs. Follow the pulmonary arterial tree beside the bronchi. Smaller branches and capillaries are outside the scope of this surface model.',
    'lung-vein':
      'The four red vessel groups drain blood toward the left atrium. They are separate in the source and share a single selection in this study.',
    'lung-trachea':
      'The trachea carries air from the larynx and divides into two main bronchi. The ridge at the fork is the carina.',
    'lung-bronchi':
      'The two main bronchi branch into lobar and segmental bronchi. This reconstruction shows the larger branches. The gas-exchanging air sacs are microscopic.',
    organ_heart:
      'Four chambers drive blood through the lungs and the rest of the body. Open a section to see the valves inside.',
    organ_liver:
      'The liver processes nutrients and produces bile. Its segments sit just below the diaphragm, mostly on the right.',
    organ_kidneys:
      'Blood enters each kidney through a renal artery. Rotate to a posterior view to see their position behind the abdominal organs.',
    vasculature_aorta_vc:
      'The aorta carries blood away from the left ventricle. The venae cavae return blood from the body to the right atrium.',
    liver_segments:
      'Compare ten meshes at the same scale. Some overlap in the source. Their positions are separated for inspection. Both pieces labeled VIII share a concept ID.',
    hepatic_vessels:
      'The hepatic artery (red) and portal vein (teal) enter the liver. The hepatic veins (blue) carry blood away. Use the transparent surface to follow their course.',
    biliary_tree:
      'Trace the branches of the bile ducts toward the common hepatic duct. The cystic duct connects the gallbladder to the biliary tree.',
    renal_vessels:
      'The renal arteries enter each kidney at its hilum. Follow their branches in red and compare them with the renal veins in blue.',
    urinary_tract:
      'A ureter leads from each kidney to the bladder. The urethra carries urine from the bladder to the outside.',
    kidney_section:
      'Compare the cut surfaces of the two kidneys. The darker rays illustrate the medulla. Their count and spacing are schematic.',
    cerebral_arteries:
      'Follow the internal carotid and vertebral arteries to the base of the brain. A translucent surface shows their position relative to the cortex.',
    cerebral_circle:
      'View the ring from below. Gold marks the five arterial segments assigned to FMA50454 in this atlas. The other vessels remain red so you can follow their connections.',
    brain_cortex:
      'The cerebral hemispheres sit above the brainstem and cerebellum. Explore the corpus callosum that connects them.',
    cell_reticulum:
      'Flattened membranes studded with ribosomes surround part of the nucleus. The rough ER helps make and fold proteins.',
    cell_golgi:
      'Stacks of flattened sacs modify and sort cellular cargo. Small vesicles transport it between compartments.',
    cell_mitochondria:
      'Folds in the inner membrane are called cristae. They increase the area available for making ATP.',
    cell_plasma_membrane:
      'Two layers of lipids form a flexible barrier. The enlarged beads show the hydrophilic heads at the edge of this cutaway.',
    cell_nucleus_chromatin:
      'The nucleus encloses DNA and its associated proteins. The cutaway illustrates the envelope, chromatin and nucleolus.',
    pathway_ampk:
      'AMPK coordinates the cellular response to energy availability. This network represents modeled activity.',
    pathway_insulin_receptor:
      'Insulin binding to its receptor starts a signaling cascade. The symbol marks a modeled pathway in this view.',
    pathway_glut4:
      'GLUT4 is a transporter that helps glucose enter muscle and fat cells. The node shows a simplified uptake pathway.',
    pathway_nfkb:
      'NF-κB regulates gene expression in immune and stress responses. The node represents the modeled inflammatory pathway.',
    pathway_nrf2:
      'NRF2 controls genes involved in defenses against oxidative stress. The symbol shows a modeled activity level.',
    pathway_mtor:
      'mTOR integrates signals about nutrients and energy. This schematic places signaling pathways within a model cell.',
    fem_knee_cartilage: 'This model estimates how joint loading changes stress and deformation in knee cartilage.',
    fem_l4_l5_disc:
      'A model of the disc between the fourth and fifth lumbar vertebrae shows the effect of loading.',
  };
  const GUIDE = {
    dermal_shell: ['organ_heart', 'vasculature_aorta_vc', 'FJ2813'],
    FJ2541: ['FJ2450', 'FJ2539', 'FJ2443'],
    FJ2564: ['FJ2563', 'FJ2573', 'FJ1895', 'organ_liver'],
    muscle_pectorals: ['FJ1464', 'FJ1467M', 'FJ1478M'],
    organ_lungs: [
      'lung-right-upper',
      'lung-right-middle',
      'lung-right-lower',
      'lung-left-upper',
      'lung-left-lower',
      'lung-bronchi',
      'lung-trachea',
    ],
    organ_heart: ['FJ2428', 'FJ2420', 'FJ2723'],
    organ_liver: ['FJ2816', 'FJ2822', 'FJ2817'],
    organ_kidneys: ['FJ3145', 'FJ3147', 'FJ2038'],
    skeleton_spine: ['FJ3176', 'FJ3165', 'fem_l4_l5_disc'],
    vasculature_aorta_vc: ['FJ3413', 'FJ1932', 'FJ3645'],
    brain_cortex: ['FJ1742', 'FJ1758', 'FJ1830', 'FJ1807'],
    FJ1742: ['FJ1758', 'FJ1806', 'FJ1739'],
    FJ1781: ['FJ1775', 'FJ1769', 'FJ1742'],
    FJ1830: ['FJ1822', 'FJ1831', 'FJ1742'],
    cell_nucleus_chromatin: ['cell_reticulum', 'cell_golgi', 'cell_mitochondria'],
    cell_reticulum: ['cell_golgi', 'cell_nucleus_chromatin'],
    cell_golgi: ['cell_reticulum', 'cell_plasma_membrane'],
    cell_mitochondria: ['pathway_ampk', 'cell_nucleus_chromatin'],
    pathway_mtor: ['pathway_ampk', 'cell_mitochondria', 'cell_nucleus_chromatin'],
  };
  const terms = [
    ['심장|심근', 'heart|cardiac|aortic valve|mitral valve|tricuspid valve|pulmonary valve|coronary|atrium'],
    ['심방', 'atrium|atrial'],
    ['심실', 'ventric'],
    ['판막', 'valve'],
    ['승모판', 'mitral valve'],
    ['삼첨판', 'tricuspid valve'],
    ['동맥', 'artery|arteries|arterial'],
    ['대동맥', 'aorta|aortic'],
    ['정맥', 'vein|venous|venae'],
    ['관상', 'coronary'],
    ['혈관', 'artery|vein'],
    ['피부', 'skin'],
    ['신장|콩팥', 'kidney|\\brenal'],
    ['간|간장', 'liver|hepatic'],
    ['폐|허파', 'lung|pulmonary|bronch'],
    ['위장', 'stomach'],
    ['장', 'intestine|bowel|colon'],
    ['췌장|이자', 'pancreas'],
    ['비장|지라', 'spleen'],
    ['담낭|쓸개', 'gallbladder'],
    ['측뇌실', 'lateral ventricle'],
    ['뇌실', 'ventricle'],
    ['대뇌피질', 'gyrus|cerebral cortex'],
    ['뇌간|뇌줄기', 'brainstem|medulla oblongata|midbrain|pons'],
    ['교뇌|뇌교|다리뇌', 'pons'],
    ['해마', 'hippocampus'],
    ['이마엽|전두엽', 'frontal gyrus'],
    ['측두엽|관자엽', 'temporal gyrus'],
    ['좌측|왼쪽|좌', 'left'],
    ['우측|오른쪽|우', 'right'],
    ['뇌', 'brain|cerebr|cerebell'],
    ['대뇌', 'cerebr'],
    ['소뇌', 'cerebell'],
    ['신경', 'nerve'],
    ['척추', 'spine|vertebra'],
    ['뼈|골격', 'bone|skeleton'],
    ['두개골', 'cranium|skull'],
    ['대퇴골|넙다리뼈', 'femur'],
    ['늑골|갈비뼈', 'rib'],
    ['무릎', 'knee|patella'],
    ['근육', 'muscle'],
    ['목', 'cervical'],
    ['허리|요추', 'lumbar'],
    ['눈', 'eye|retina|optic'],
    ['세포', 'cell'],
    ['미토콘드리아', 'mitochondri'],
  ].map(([ko, en]) => [ko.split('|'), new RegExp(en, 'i')]);
  function nodeOf(part) {
    if (!part) return null;
    if (part.lungStudy) return 'organ_lungs';
    if (part.renalStudy) return 'organ_kidneys';
    if (regionParent.has(part.group)) return regionParent.get(part.group);
    if (GROUPS.brain_cortex.includes(part.group)) return 'brain_cortex';
    if (HEART_GROUPS.includes(part.group)) return 'organ_heart';
    return (
      {
        skin: 'dermal_shell',
        kidney: 'organ_kidneys',
        liver: 'organ_liver',
        'pulmonary arteries': 'organ_lungs',
        'pulmonary veins': 'organ_lungs',
        bile: 'organ_liver',
        bronchi: 'organ_lungs',
        airway: 'organ_lungs',
      }[part.group] ||
      (/vertebra/i.test(part.name)
        ? 'skeleton_spine'
        : /aorta|vena cava/i.test(part.name)
          ? 'vasculature_aorta_vc'
          : null)
    );
  }
  // Keep literal identity lookups stable across language changes. A query
  // such as "간" (liver) should not match the middle of 늑간근 (intercostal).
  function canonical(text) {
    return String(text ?? '')
      .normalize('NFKC')
      .toLowerCase()
      .trim()
      .replace(/[\s_.:/·–—-]+/g, '');
  }
  const synonyms = [
    ['왼편', '왼쪽'],
    ['오른편', '오른쪽'],
    ['좌측', '왼쪽'],
    ['우측', '오른쪽'],
    ['콩팥', '신장'],
    ['허파', '폐'],
    ['머리뼈', '두개골'],
    ['넙다리뼈', '대퇴골'],
    ['어깨뼈', '견갑골'],
    ['위팔뼈', '상완골'],
    ['갈비뼈', '늑골'],
    ['목뼈', '경추'],
    ['등뼈', '흉추'],
    ['허리뼈', '요추'],
    ['목빗근', '흉쇄유돌근'],
    ['넓은등근', '광배근'],
    ['등세모근', '승모근'],
    ['큰가슴근', '대흉근'],
    ['작은가슴근', '소흉근'],
    ['뒤꿈치힘줄', '아킬레스건'],
    ['종아리뼈', '비골'],
    ['정강뼈', '경골'],
    ['장딴지근', '비복근'],
    ['어깨세모근', '삼각근'],
    ['넙다리곧은근', '대퇴직근'],
    ['큰볼기근', '대둔근'],
    ['두힘살근', '이복근'],
    ['위팔두갈래근', '상완이두근'],
    ['위팔세갈래근', '상완삼두근'],
    ['빗장뼈', '쇄골'],
    ['무릎뼈', '슬개골'],
    ['자뼈', '척골'],
    ['노뼈', '요골'],
    ['가로막', '횡격막'],
    ['심장판막', '판막'],
    ['좌전하행지', '좌관상동맥전실간지'],
    ['아킬레스힘줄', '아킬레스건'],
  ];
  const organQuery = new Map([
    ['간', /hepat|liver|portal vein|bile/],
    ['위', /\b(?:stomach|gastric)\b/],
    ['장', /intestin|ileum|jejunum|colon|bowel|rectum|duodenum/],
    ['폐', /lung|pulmonary|bronch/],
    ['목', /cervical|neck/],
    ['눈', /eye|retina|optic|orbit|ciliar|lacrimal|iris|cornea/],
    ['뇌', /brain|cerebr|cerebell|nervous|ventricles|meninges|white matter/],
    ['심실', /^(?!.*(?:brain|ventricles|cerebr|lateral ventricle|third ventricle|fourth ventricle)).*ventric/],
  ]);
  function findEntries(entries, query) {
    const text = query.normalize('NFKC').trim().toLowerCase();
    if (!text) return entries.slice(0, 10);
    const q = canonical(text);
    if (!q) return [];
    const topic = organQuery.get(q);
    const variants = /[가-힣]/.test(q)
      ? synonyms.filter(([from]) => q.includes(from)).map(([from, to]) => q.replace(from, to))
      : [];
    const tokens = text
      .split(/\s+/)
      .map((t) => [t, terms.filter(([keys]) => keys.includes(t)).map(([, pattern]) => pattern)]);
    function score(row) {
      if (row.names.includes(q)) return topic && row.offsets ? 1 : 0;
      if (topic) {
        if (!topic.test(row.words)) return -1;
        if (
          (q === '간' && row.scope === 'liver') ||
          (q === '뇌' && row.scope === 'brain') ||
          (q === '폐' && row.scope === 'bronchi')
        )
          return 1;
        return 3;
      }
      if (row.names.some((name) => name.startsWith(q))) return 1;
      if (row.words.includes(text) || row.names.some((name) => name.includes(q))) return 2;
      if (variants.some((v) => row.names.some((name) => name.includes(v)))) return 3;
      if (tokens.every(([t, rs]) => row.words.includes(t) || rs.some((r) => r.test(row.words)))) return 4;
      return -1;
    }
    return entries
      .map((e) => [e, score(e)])
      .filter(([, s]) => s >= 0)
      .sort(
        ([a, i], [b, j]) =>
          i - j ||
          Number(!!a.offsets) - Number(!!b.offsets) ||
          Number(!!a.part) - Number(!!b.part) ||
          a.caption.length - b.caption.length,
      )
      .map(([e]) => e);
  }

  function makeCatalog(scene, ref) {
    const entries = [],
      book = new Map();
    function register(key, name, ko, scope, part) {
      const caption = part ? name : shortName(scene.nodeById.get(key));
      const fields = [key, name, ko, caption, part?.fma, language.korean({ key, ko })].filter(Boolean);
      const code = toothCode(key);
      if (code) fields.push('FDI ' + code, 'tooth ' + code, code + '번 치아');
      if (key === 'organ_lungs') fields.push('lung', 'lungs', '허파', '폐엽');
      if (part?.lungStudy && part.isLobe) {
        const side = key.includes('right') ? '우' : '좌',
          lobe = ko.slice(-2);
        fields.push(side + lobe, side + '폐' + lobe, ko.replace('쪽 ', ' '), name.replace(' lobe', ' lung lobe'));
      }
      const words = [...fields, scope, language.region(scope, true)].join(' ').toLowerCase();
      const names = [...new Set(fields.map(canonical))];
      const entry = { key, caption, ko, scope, part, words, names };
      entries.push(entry);
      book.set(key, entry);
    }
    for (const n of scene.nodes) {
      if (
        !n.label_en ||
        n.component_id === 'studio_floor' ||
        n.component_id === 'pathway_edges' ||
        n.component_id.startsWith('vec_')
      )
        continue;
      register(n.component_id, n.label_en, n.label_ko, 'L' + n.scale_level);
    }
    if (ref) {
      for (const p of ref.tissue.values()) register(p.key, p.name, p.ko, 'Skin section', p);
    }
    for (const p of ref?.parts || []) register(p.key, p.name, p.ko, p.group, p);
    for (const p of ref?.lungs?.parts || []) register(p.key, p.name, p.ko, 'Lung study', p);
    for (const p of ref?.renal?.parts || []) register(p.key, p.name, p.ko, 'Kidney study', p);
    return addConcepts(book, entries, ref);
  }
  // Each preset uses the coordinates of the nine-piece 3.0 reconstruction.
  // Keep 4.0 airway landmarks and the whole-body vascular atlas independent.
  const lungViews = new Map();
  const lungStudy = (key) => lungViews.get(key);
  function lungRoute(id) {
    return typeof id === 'string' && id.startsWith('lungs-') ? lungStudy(id.slice(6)) : null;
  }
  function lungPreset(key, name, ko, thumb, small, notes, guide, pose, options = {}) {
    lungViews.set(key, {
      key,
      name,
      caption: name,
      ko,
      thumb,
      small,
      notes,
      guide,
      pose,
      image: key === 'surface' ? 'lungs' : 'lungs-' + key,
      lobes: 1,
      airway: true,
      ...options,
    });
  }
  const pleura = [0, 1.344, 0.013, 0.566, -0.146, 0.072, 37, 1.056];
  const aligned = [0.001, 1.343, 0.01, 0.533, -0.357, 0.082, 37, 1.026];
  lungPreset(
    'surface',
    'Lung lobes',
    '폐엽',
    'Lobes',
    '폐엽',
    'The right lung has three lobes. On the left, a single oblique fissure separates the two lobes. Turn the lungs to see how far the lower lobes extend up the back.',
    '오른폐는 세 엽으로, 왼폐는 두 엽으로 나뉩니다. 모형을 뒤로 돌려 하엽이 등 쪽에서 얼마나 높이 올라오는지 살펴보세요.',
    pleura,
  );
  lungPreset(
    'split',
    'Separated lobes',
    '폐엽 분리도',
    'Separate',
    '분리도',
    'The five lobes move apart to reveal the branching airways. The gaps are added for illustration.',
    '기관지의 갈래가 드러나도록 다섯 엽을 벌렸습니다. 엽 사이의 간격은 구조를 구분하기 위한 연출입니다.',
    [0, 1.314, 0.012, 1.012, -0.047, 0.105, 37, 0.94],
  );
  lungPreset(
    'inside',
    'Bronchial tree',
    '기관지 투시',
    'Airways',
    '기관지',
    'The trachea divides into two main bronchi. Their branches enter each lobe. The translucent surfaces show the outline of the lungs.',
    '기관에서 갈라진 두 주기관지가 다시 가지를 내어 각 폐엽으로 들어갑니다. 반투명한 폐엽 안에서 기도의 경로를 따라가 보세요.',
    pleura,
    { lobes: 0.105 },
  );
  lungPreset(
    'carina',
    'Tracheal bifurcation',
    '기관 갈림부',
    'Bifurcation',
    '갈림부',
    'Follow the cartilage rings down to the fork. The right main bronchus generally follows a steeper path than the left. Rotate to compare their angles.',
    '기관의 연골 고리를 따라 아래로 내려가면 양쪽 주기관지로 갈라집니다. 일반적으로 오른 주기관지는 왼쪽보다 더 수직에 가깝습니다.',
    [0.002, 1.379, 0.006, 0.102, -0.014, 0.03, 37, 1.18],
    { lobes: 0 },
  );
  lungPreset(
    'tree',
    'Airways and vessels',
    '기관지와 폐혈관',
    'All branches',
    '기도와 혈관',
    'Arteries run beside the bronchi. Veins take a separate path back toward the heart. Switch between arteries and veins to compare them from the same angle.',
    '기관지 옆을 따라가는 폐동맥과 별도의 경로로 심장에 돌아가는 폐정맥을 살펴보세요. 동맥과 정맥 보기를 전환해도 시점이 유지됩니다.',
    aligned,
    { blood: 'both', lobes: 0.105 },
  );
  lungPreset(
    'arteries',
    'Pulmonary artery branches',
    '기관지와 폐동맥',
    'Arteries',
    '폐동맥',
    'The pulmonary arteries carry oxygen-poor blood from the right ventricle. Compare the blue branches with the neighboring airways.',
    '폐동맥은 우심실에서 나온 산소가 적은 혈액을 폐로 보냅니다. 파란 가지와 그 옆을 달리는 기관지를 비교해 보세요.',
    aligned,
    { blood: 'artery', lobes: 0.105 },
  );
  lungPreset(
    'veins',
    'Pulmonary vein branches',
    '기관지와 폐정맥',
    'Veins',
    '폐정맥',
    'Oxygenated blood returns to the left atrium through pulmonary veins. This reconstruction preserves four separate groups of veins.',
    '폐에서 산소를 받은 혈액은 폐정맥을 거쳐 좌심방으로 돌아갑니다. 이 모형에서는 원자료에 있는 네 무리의 정맥을 각각 따라갈 수 있습니다.',
    aligned,
    { blood: 'vein', lobes: 0.105 },
  );
  lungPreset(
    'vessels',
    'Pulmonary vessels',
    '폐혈관 분포',
    'Vessels',
    '혈관 분포',
    'Trace the two vessel trees without the airways. Their colors show the usual direction of oxygen transport. The smallest vessels are outside the resolution of this model.',
    '기도를 숨긴 상태에서 폐동맥과 폐정맥의 갈래를 비교해 보세요. 색은 일반적인 산소 운반 경로를 구분합니다. 미세혈관은 이 모형에 포함되지 않습니다.',
    aligned,
    { blood: 'both', lobes: 0, airway: false },
  );
  lungPreset(
    'posterior',
    'Posterior lung roots',
    '뒤에서 본 폐뿌리',
    'Posterior',
    '뒤쪽',
    'From behind, the main bronchi lie toward the viewer. Look below the fork to see the separate venous branches approaching the heart.',
    '등 쪽에서 바라보면 두 주기관지가 앞에 드러납니다. 그 아래로 폐정맥 가지들이 심장 쪽으로 모이는 모습을 볼 수 있습니다.',
    [0.001, 1.343, 0.01, 0.544, 3.29, 0.15, 37, 1.026],
    { blood: 'both', lobes: 0 },
  );
  lungPreset(
    'hilum',
    'Lung root close-up',
    '폐뿌리 확대',
    'Lung root',
    '폐뿌리',
    'At each hilum a main bronchus, pulmonary artery and pulmonary veins pass between the lung and the mediastinum. Rotate to compare their positions.',
    '폐문은 기관지와 폐동맥, 폐정맥 등이 드나드는 자리입니다. 모형을 돌려 세 구조가 서로의 앞뒤로 어떻게 지나가는지 비교하세요.',
    [0.001, 1.36, 0.018, 0.194, -0.42, 0.115, 37, 1.17],
    { blood: 'both', lobes: 0 },
  );
  lungPreset(
    'section',
    'Lung section',
    '폐 단면',
    'Section',
    '폐 단면',
    'Move the cutting plane through the five lobes and follow the bronchial branches. The fine pattern on the cut surface illustrates the tissue.',
    '절단면을 앞뒤로 옮기며 다섯 폐엽 안으로 이어지는 기관지를 살펴보세요. 절단면의 미세한 무늬는 폐 조직을 설명하기 위한 표현입니다.',
    [0, 1.338, 0.013, 0.515, 0, 0, 37, 1.051],
    { axis: 2, depth: 45 },
  );
  lungPreset(
    'coronal',
    'Coronal lung section',
    '폐 관상 단면',
    'Coronal',
    '관상면',
    'Compare the open airway with the colored vessel profiles in the same plane. The vessel meshes are solid casts. Their cut rims illustrate the boundaries.',
    '같은 단면에서 기도의 빈 공간과 폐혈관의 단면을 비교하세요. 혈관은 속이 채워진 주형이며 가장자리 선은 경계를 알아보기 쉽게 그렸습니다.',
    [0, 1.336, 0.005, 0.539, 0, 0, 36, 1.046],
    { axis: 2, depth: 43, blood: 'both' },
  );
  lungPreset(
    'axial',
    'Axial lung section',
    '폐 가로 단면',
    'Axial',
    '가로면',
    'Look down from above. Move the plane toward the apex or base to see the vessels and airways change shape. The tissue texture is illustrative.',
    '머리 쪽에서 발 쪽을 바라본 단면입니다. 위아래로 움직이며 혈관과 기관지의 모양을 비교하세요. 표면의 무늬는 조직을 설명하기 위한 표현입니다.',
    [0, 1.353, 0.012, 0.398, 0, 1.561, 36, 0.884],
    { axis: 1, depth: 53, blood: 'both' },
  );
  lungPreset(
    'sagittal',
    'Sagittal lung section',
    '폐 시상 단면',
    'Sagittal',
    '시상면',
    'The first cut passes through the right lung. Move the plane sideways and trace the branches between lobes. Dark profiles with pale rims indicate airways.',
    '처음에는 오른폐를 옆에서 자른 단면이 보입니다. 절단면을 좌우로 옮겨 폐엽 안에서 갈라지는 기도와 혈관을 찾아보세요. 밝은 테두리를 두른 어두운 단면이 기도입니다.',
    [-0.05457, 1.34, 0.012, 0.497, 1.570796, 0, 36, 1.045],
    { axis: 0, depth: 29, blood: 'both' },
  );
  lungPreset(
    'right-hilum',
    'Right hilar section',
    '오른쪽 폐문 단면',
    'Right hilum',
    '오른쪽 폐문',
    'At the right lung root the pulmonary artery runs in front of the bronchus. Move the plane backward to uncover the airway. The cut vessel profiles show the source mesh boundaries.',
    '오른쪽 폐뿌리에서 폐동맥은 주기관지 앞을 지납니다. 절단면을 뒤로 옮기며 기관지를 찾아보세요. 색이 칠해진 혈관 단면은 원본 모형의 경계를 따릅니다.',
    [-0.043, 1.345, 0.013, 0.213, -0.19, 0.076, 37, 1.16],
    { axis: 2, depth: 52, blood: 'both' },
  );
  function lungView(key, w = 1) {
    const [x, y, z, radius, yaw, pitch, fovDeg, fit] = lungStudy(key).pose;
    return { target: [x, y, z], radius: radius / Math.min(1, w * fit), yaw, pitch, fovDeg };
  }
  function lungOpacity(study, part) {
    if (!study || !part?.lungStudy) return 0;
    if (part.pulmonaryVessel) return Number(study.blood === 'both' || part.key === 'lung-' + study.blood);
    return part.isLobe ? study.lobes : Number(study.airway);
  }
  function lungMask(key, parts) {
    const study = lungStudy(key);
    return Object.fromEntries(parts.map((part) => [part.group, lungOpacity(study, part)]));
  }

  const brainViews = new Map();
  const brainStudy = (key) => brainViews.get(key);
  const cortex = corticalAreas.flatMap((area) => area[3]);
  const cerebralWhite = [1758, 1806];
  const opticTracts = [1771, 1772, 1773, 1818, 1819, 1820];
  const ventricularSpaces = [1730, 1731, 1738, 1752, 1767, 1814];
  const stem = [1769, 1831, 1770, 1817, 1774, 1821, 1775, 1822];
  const cerebellum = [1781, 1830];
  const colliculi = [1762, 1810, 1779, 1826];
  const entireBrain = REF_INDEX.filter((row) => GROUPS.brain_cortex.includes(row[3]) && row[3] !== 'meninges').map(
    (row) => row[0].slice(2),
  );
  // Use the same anatomical reference as the whole-brain sagittal
  // section. The two cerebellar halves meet just off that plane.
  function cortexMidline() {
    const rows = REF_INDEX.filter((r) => r[3] === 'brain');
    const edge = (r, i) => Math.fround(r[9][i] / (1000 * r[7]));
    return 0.5 * (Math.min(...rows.map((r) => edge(r, 0))) + Math.max(...rows.map((r) => edge(r, 3))));
  }
  const neuralKeys = (numbers) => numbers.map((n) => 'FJ' + n);

  // Move only the paired cortical surfaces and hemispheric white matter.
  // The central commissures, ventricular spaces, nuclei and hindbrain
  // stay at their native coordinates throughout the inspection layout.
  const openedCortex = new Set(neuralKeys([...cortex, ...cerebralWhite]));
  const hemiSteps = [
    [-0.062, 0, 0],
    [0, 0, 0],
    [0.062, 0, 0],
  ];
  const hemisphereOffset = (p) => hemiSteps[openedCortex.has(p.key) ? (p.bounds.center[0] > 0 ? 2 : 0) : 1];

  function addBrainView(mode, name, ko, thumb, small, frame, parts, marks, notes, guide, options = {}) {
    const key = 'brain-' + mode,
      ids = neuralKeys(parts);
    const chosen = new Set(ids),
      outline = new Set(neuralKeys(options.shell || []));
    const rows = REF_INDEX.filter((r) => chosen.has(r[0]) || outline.has(r[0]));
    const groups = [...new Set(rows.map((row) => row[3]))];
    const triangles = rows.reduce((sum, r) => sum + r[5], 0);
    const study = {
      key,
      name,
      caption: name,
      ko,
      thumb,
      small,
      frame,
      groups,
      ids,
      notes,
      guide,
      labels: neuralKeys(marks),
      include: (p) => chosen.has(p.key),
      outline: outline.size ? (p) => outline.has(p.key) && !chosen.has(p.key) : null,
      colors: options.colors !== false,
      offset: options.offset,
      axis: options.axis,
      middle: options.middle,
      triangles,
    };
    brainViews.set(key, study);
    GROUPS[key] = groups;
  }
  // Each frame gives a target in model mm, distance, width fit ratio and
  // two viewing angles. Named sections use the selected meshes' own midpoint.
  addBrainView(
    'lobes',
    'Cortical regions',
    '대뇌피질 구역',
    'Regions',
    '피질 구역',
    [-1, 1650, -10, 303, 0.858, -1.852, 0.298],
    cortex,
    [1788, 1792, 1836, 1790, 1801, 1798, 1838, 1733, 1842, 1834, 1747, 1745],
    'Compare the frontal and parietal lobes across the central sulcus. Rotate underneath to see the temporal and occipital surfaces.',
    '중심고랑을 사이에 두고 전두엽과 두정엽을 비교하세요. 아래로 돌려 측두엽과 후두엽의 밑면도 살펴볼 수 있습니다.',
  );
  addBrainView(
    'central',
    'Central sulcus',
    '중심고랑 주변',
    'Central',
    '중심고랑',
    [-1, 1657, -18, 278, 0.887, -0.522, 1.036],
    [1800, 1801, 1797, 1798],
    [1801, 1798, 1800, 1797],
    'The precentral gyrus lies in front of the central sulcus and contains primary motor cortex. The postcentral gyrus behind it contains primary somatosensory cortex.',
    '중심고랑 앞의 중심앞이랑에는 일차운동피질이, 뒤의 중심뒤이랑에는 일차몸감각피질이 있습니다.',
    { shell: cortex },
  );
  addBrainView(
    'insula',
    'Insular cortex',
    '섬엽',
    'Insula',
    '섬엽',
    [-1, 1641, 1, 217, 0.923, -0.674, 0.21],
    [1748, 1749],
    [1749, 1748],
    'The insula lies deep in the lateral sulcus. Turn the translucent cerebral surface to see how the two insulae face away from each other.',
    '섬엽은 가쪽고랑 깊은 곳에 있습니다. 반투명한 대뇌 표면을 돌리며 양쪽 섬엽이 바깥을 향하는 모습을 확인하세요.',
    { shell: cortex },
  );
  addBrainView(
    'hemispheres',
    'Separated hemispheres',
    '대뇌반구 분리',
    'Separated',
    '반구 분리',
    [-1, 1634, -10, 401, 0.805, -0.167, 0.503],
    entireBrain,
    [1742, 1781, 1787, 1788, 1775, 1822, 1745, 1744, 1769, 1831, 1793, 1794],
    'The cortex and hemispheric white matter have each moved 62 mm outward. The central structures stay in place. Rotate above them to find the corpus callosum.',
    '피질과 각 반구의 백질만 좌우로 62 mm씩 벌렸습니다. 중앙 구조는 제자리에 두었습니다. 위에서 내려다보며 뇌량을 찾아보세요.',
    { offset: hemisphereOffset, colors: false },
  );
  addBrainView(
    'coronal',
    'Coronal section',
    '뇌 관상 단면',
    'Coronal',
    '관상 단면',
    [-1, 1627, -10, 303, 1.06, 0, 0],
    entireBrain,
    [1758, 1806, 1742, 1767, 1814, 1782, 1827, 1730, 1775, 1759, 1807],
    'Move the plane from the frontal toward the occipital lobes. The blue casts show ventricular spaces between the surrounding nuclei and white matter.',
    '절단면을 전두엽에서 후두엽 쪽으로 옮기며 심부 핵과 백질 사이에서 푸르게 표시한 뇌실 공간의 모양을 살펴보세요.',
    { axis: 2 },
  );
  addBrainView(
    'white-matter',
    'Cerebral commissures',
    '대뇌교련과 뇌궁',
    'Commissures',
    '교련·뇌궁',
    [-1, 1633, -5, 169, 0.87, 1.144, 0.255],
    [1734, 1741, 1742, 1756, 1804, 1799],
    [1742, 1734, 1799, 1756, 1804, 1741],
    'Find the arched corpus callosum above the fornix. Rotate below it to compare the smaller anterior and posterior commissures.',
    '뇌궁 위에서 활처럼 휘어진 뇌량을 찾으세요. 아래쪽에서 앞교련과 뒤교련의 위치를 비교할 수 있습니다.',
  );
  addBrainView(
    'ventricles',
    'Ventricular system',
    '뇌실계',
    'Ventricles',
    '뇌실',
    [-1, 1618, -16, 187, 0.915, -0.838, 0.085],
    ventricularSpaces,
    [1767, 1814, 1730, 1738, 1731, 1752],
    'Trace the two lateral ventricles to the third ventricle, then follow the cerebral aqueduct to the fourth. The coloured casts show spaces occupied by cerebrospinal fluid.',
    '양쪽 가쪽뇌실에서 제3뇌실을 거쳐 중뇌수도관을 따라 제4뇌실로 내려가 보세요. 색으로 채운 부분은 뇌척수액이 차는 공간입니다.',
  );
  addBrainView(
    'plexus',
    'Choroid plexus',
    '맥락얼기',
    'Plexus',
    '맥락얼기',
    [-1, 1624, -12, 138, 0.956, -0.514, 0.574],
    [1755, 1803],
    [1755, 1803],
    'Compare the paired choroid plexuses with the faint outlines of the lateral ventricles. The choroid plexus produces most of the cerebrospinal fluid.',
    '양쪽 맥락얼기를 반투명하게 표시한 가쪽뇌실과 비교하세요. 맥락얼기는 뇌척수액의 대부분을 만듭니다.',
    { shell: [1767, 1814] },
  );
  addBrainView(
    'basal',
    'Basal nuclei and thalamus',
    '기저핵과 시상',
    'Nuclei',
    '기저핵',
    [-1, 1635, -3, 148, 0.915, -2.747, 0.992],
    [1754, 1802, 1776, 1823, 1757, 1805, 1782, 1827, 1750, 1751],
    [1754, 1802, 1776, 1823, 1782, 1827, 1757, 1805, 1750, 1751],
    'Trace the curved caudate nuclei around the thalami. The internal capsule runs between the putamen and globus pallidus on one side and the caudate and thalamus on the other.',
    '시상 주변에서 휘어진 꼬리핵을 따라가 보세요. 속섬유막은 가쪽의 조가비핵·창백핵과 안쪽의 꼬리핵·시상 사이를 지납니다.',
  );
  addBrainView(
    'limbic',
    'Hippocampus and fornix',
    '해마와 뇌궁',
    'Hippocampus',
    '해마·뇌궁',
    [-1, 1620, -8, 137, 0.885, -0.675, 0.347],
    [1759, 1807, 1753, 1829, 1756, 1804, 1741, 1768, 1815],
    [1759, 1807, 1753, 1829, 1756, 1804, 1768, 1815, 1741],
    'Locate the amygdala at the front of each hippocampus. Follow the arch of the fornix toward the mammillary bodies at the base of the brain.',
    '해마 앞쪽의 편도체를 찾고 아치 모양의 뇌궁을 따라 뇌 바닥에 있는 유두체 쪽으로 이동해 보세요.',
  );
  addBrainView(
    'diencephalon',
    'Diencephalon',
    '사이뇌',
    'Diencephalon',
    '사이뇌',
    [3, 1626, -9, 101, 0.97, -2.479, -0.426],
    [1782, 1827, 1760, 1808, 1766, 1813, 1816, '1816M', 1743, 1795, 1768, 1815, 1777, 1824, 1780, 1828],
    [1782, 1827, 1795, 1760, 1808, 1766, 1813, 1816, '1816M', 1743, 1768, 1815],
    'From behind, find the pineal body near the midline. Rotate below the thalamus to compare the medial and lateral geniculate bodies.',
    '뒤에서 정중선 가까이에 있는 송과체를 찾으세요. 시상 아래쪽으로 돌려 안쪽무릎체와 가쪽무릎체를 비교할 수 있습니다.',
  );
  addBrainView(
    'optic',
    'Optic nerves and tracts',
    '시신경과 시각로',
    'Optic pathway',
    '시각로',
    [-1, 1611, 23, 166, 1.02, 0.052, -1.168],
    [...opticTracts, 1766, 1813],
    [1772, 1819, 1771, 1818, 1773, 1820, 1766, 1813],
    'Follow each optic nerve into the chiasm. The two optic tracts run back toward the lateral geniculate bodies. The colours identify the three parts of the pathway.',
    '시신경에서 시신경교차를 지나 가쪽무릎체 쪽으로 향하는 시각로를 따라가 보세요. 색상은 구조를 구분하기 위한 표시입니다.',
  );
  addBrainView(
    'stem',
    'Brainstem',
    '뇌줄기',
    'Brainstem',
    '뇌줄기',
    [-1, 1588, -13, 159, 1.14, -0.564, 0.108],
    [...stem, ...colliculi, 1763, 1811],
    [1775, 1769, 1774, 1770, 1779, 1762, 1763, 1826, 1810, 1817],
    'Find the bulge of the pons between the midbrain and medulla. Turn to the back to see the paired colliculi of the midbrain.',
    '중뇌와 연수 사이에서 앞으로 볼록한 교뇌를 찾으세요. 뒤로 돌리면 중뇌 뒤쪽의 위둔덕과 아래둔덕이 보입니다.',
  );
  addBrainView(
    'tectum',
    'Midbrain tectum',
    '중뇌 덮개',
    'Tectum',
    '중뇌 덮개',
    [-1, 1617, -17, 78, 0.83, 3.058, 0.345],
    [...colliculi, 1761, 1809, 1766, 1813, 1816, '1816M', 1735, 1736, 1799],
    [1779, 1826, 1762, 1810, 1766, 1813, 1816, '1816M'],
    'The superior colliculi sit above the inferior pair. The atlas names for the two superior brachia (FJ1735 and FJ1736) disagree with their positions. Use the model for their shape only.',
    '위둔덕과 아래둔덕이 두 쌍으로 나뉩니다. 위둔덕팔 FJ1735·FJ1736은 원본 명칭의 좌우가 모형 위치와 달라 모양만 참고하세요.',
  );
  addBrainView(
    'cerebellum',
    'Cerebellum',
    '소뇌',
    'Cerebellum',
    '소뇌',
    [-1, 1582, -47, 183, 0.785, 2.85, -0.173],
    [...cerebellum, ...stem],
    [1781, 1830, 1769, 1831, 1775, 1822],
    'Turn the model to see how the folded cerebellar surface wraps around the back of the brainstem. The fine pattern of the folia is illustrative.',
    '주름진 소뇌가 뇌줄기 뒤를 감싸는 모습을 살펴보세요. 소뇌이랑의 미세한 무늬는 설명을 위해 그렸습니다.',
    { colors: false },
  );
  addBrainView(
    'arbor',
    'Cerebellar section',
    '소뇌 시상 단면',
    'Sagittal',
    '소뇌 단면',
    [-1, 1584, -35, 159, 0.94, Math.PI / 2, 0],
    [...cerebellum, ...stem, 1731, 1738],
    [1781, 1830, 1731, 1738, 1775, 1822, 1769, 1831],
    'Look behind the fourth ventricle. The section follows the atlas contours. The pale branching pattern illustrates the distinction between grey and white matter.',
    '제4뇌실 뒤쪽을 살펴보세요. 단면의 윤곽은 모형에서 계산합니다. 밝은 가지 무늬는 속질과 겉질을 구분하기 위한 설명용 표현입니다.',
    { axis: 0, middle: cortexMidline(), colors: false },
  );
  addBrainView(
    'tentorium',
    'Tentorium and cerebellum',
    '소뇌천막과 소뇌',
    'Tentorium',
    '소뇌천막',
    [-5, 1594, -43, 197, 0.871, -2.693, 0.571],
    [1843, ...cerebellum, ...stem, 1731],
    [1843, 1781, 1830, 1769, 1831, 1770, 1817],
    'The tentorium is a fold of dura above the cerebellum. This atlas contains only the portion on the anatomical right. Rotate below its edge to see the brainstem.',
    '소뇌천막은 소뇌 위에서 경막이 접혀 생긴 구조입니다. 이 자료에는 인체 오른쪽 부분만 들어 있습니다. 아래로 돌려 뇌줄기를 살펴보세요.',
    { colors: false },
  );
  function neuralView(key, w = 1, flip = false) {
    const { frame, axis } = brainStudy(key);
    const [x, y, z, d, fit, yaw, pitch] = frame;
    return {
      target: [x * 0.001, y * 0.001, z * 0.001],
      radius: (d * 0.001) / Math.min(1, w * fit),
      yaw: flip && axis !== undefined ? yaw + Math.PI : yaw,
      pitch,
      fovDeg: 38,
    };
  }
  // Axes are fitted to the chamber casts, valve rings and apex of this
  // BodyParts3D release. Keep the eye separate from the cutting plane so
  // that camera controls never rotate the section through the specimen.
  const cardiacViews = new Map();
  const cardiacWalls = ['heart', 'valves', 'coronary', 'cardiac vein'];
  const coronaryArteries = new Set(
    [74912, 3872, 3860, 3876, 3868, 3874, 3895, 3818, 3807, 3815, 3840, 3837, 3802, 3892, 3847, 3848, 3855].map(
      (n) => 'FMA' + n,
    ),
  );
  const coronaryVeins = new Set([4706, 4707, 66403, 4713, 4712, 4708, 4714, 76767, 4716].map((n) => 'FMA' + n));
  function addCardiacView(mode, name, ko, thumb, small, frame, labels, notes, guide, options = {}) {
    const key = 'heart-' + mode;
    const groups = options.groups || cardiacWalls;
    const parts = options.ids && new Set(options.ids.map((n) => 'FJ' + n));
    const include = options.include || (parts ? (p) => parts.has(p.key) : (p) => groups.includes(p.group));
    const study = {
      key,
      name,
      ko,
      caption: name,
      thumb,
      small,
      frame,
      groups,
      include,
      notes,
      guide,
      labels: labels.map((n) => 'FJ' + n),
      outline: options.outline ? (p) => p.group === 'heart' : null,
    };
    if (options.cut) {
      const [x, y, z, delta, travel, tilt] = options.cut;
      const d = Math.hypot(x, y, z);
      study.normal = [x / d, y / d, z / d];
      study.distance = delta + study.normal.reduce((a, b, i) => a + b * options.pivot[i], 0);
      study.travel = travel;
      study.tilt = tilt;
    }
    cardiacViews.set(key, study);
    GROUPS[key] = groups;
  }
  // Target, camera distance and width fit ratio in model millimetres.
  // The direction vector points toward the observer. A cut also includes
  // the centre offset, half travel and an optional camera tilt (radians).
  addCardiacView(
    'four-chamber',
    'Four-chamber section',
    '네 방 단면',
    '4 chambers',
    '네 방',
    [22, 1297, 37, 239, 0.93],
    [2439, 2438, 2421, 2420, 2428, 2433, 2432],
    'Follow the septum from the apex toward the atria. Compare the two atrioventricular valves and the cords below them.',
    '심장 끝에서 심방 쪽으로 중격을 따라가 보세요. 양쪽 방실판과 그 아래에 연결된 힘줄끈을 비교할 수 있습니다.',
    { cut: [0.254, 0.915, 0.312, 3.5, 49, -0.075], pivot: [12.12, 1303.19, 26.22] },
  );
  addCardiacView(
    'short-axis',
    'Ventricular short axis',
    '심실 단축 단면',
    'Short axis',
    '단축',
    [35, 1293, 46, 193, 0.97],
    [2428, 2429, 2430, 2418, 2419, 2437],
    'Slide from the apex toward the base to compare the shapes of the two cavities. Look for papillary muscles projecting into them.',
    '절단면을 심장 끝에서 기저부로 옮겨 두 심실의 모양을 비교하세요. 벽에서 안으로 솟은 유두근이 보입니다.',
    { cut: [-0.63, 0.499, -0.595, 0, 51, -0.06], pivot: [36, 1295, 47] },
  );
  addCardiacView(
    'left-outflow',
    'Left ventricular outflow',
    '좌심실 유출로',
    'LV outflow',
    '좌심실',
    [30, 1310, 30, 239, 0.99],
    [2426, 2420, 2438, 2428, 2431, 2435, 2432],
    'Find the anterior mitral leaflet between the inflow and outflow paths. Follow the left ventricle toward the aortic valve.',
    '들어오는 길과 나가는 길 사이의 승모판 앞판을 찾으세요. 좌심실에서 대동맥판으로 이어지는 방향을 확인할 수 있습니다.',
    { cut: [0.788, 0.513, -0.34, 2.2, 53, 0.029], pivot: [25.49, 1308.55, 16.78] },
  );
  addCardiacView(
    'right-outflow',
    'Right ventricular outflow',
    '우심실 유출로',
    'RV outflow',
    '우심실',
    [11, 1309, 47, 219, 0.99],
    [2417, 2421, 2439, 2428, 2427, 2434, 2436],
    'Follow the right ventricle toward the pulmonary valve. Adjust the depth to compare this outlet with the tricuspid valve.',
    '우심실에서 폐동맥판 쪽으로 따라가 보세요. 깊이를 조절해 유출로와 삼첨판의 위치를 비교할 수 있습니다.',
    { cut: [-0.606, 0.244, 0.757, 2, 55, -0.041], pivot: [4.63, 1309.89, 43.56] },
  );
  addCardiacView(
    'chambers',
    'Chamber casts',
    '심장 내강 모형',
    'Cavities',
    '내강',
    [16, 1301, 29, 231, 0.96, 0.78, 1.2],
    [2422, 2423, 2425, 2424],
    'These shapes fill the spaces inside the heart. Blue marks the right side and red the left. Rotate to find the atria behind the ventricles.',
    '심장 안의 빈 공간을 채운 모형입니다. 오른쪽은 파란색, 왼쪽은 붉은색입니다. 모형을 돌려 심실 뒤쪽의 심방을 찾아보세요.',
    { groups: ['chamber'] },
  );
  addCardiacView(
    'valves',
    'Valve plane',
    '판막 배열',
    '4 valves',
    '판막',
    [15, 1311, 30, 155, 1.04, -0.689, 0.483, -0.519],
    [2420, 2421, 2435, 2427, 2432, 2436, 2426, 2434],
    'Compare the four openings from above the ventricles. The atlas represents the four valves with eleven leaflets and cusps.',
    '심실 위에서 네 판막의 배열을 살펴보세요. 이 모형은 판막 네 개를 이루는 판막엽과 판막첨 열한 개를 구분합니다.',
    { groups: ['valves'] },
  );
  addCardiacView(
    'mitral',
    'Mitral apparatus',
    '승모판과 유두근',
    'Mitral',
    '승모판',
    [44, 1286, 30, 145, 1.1, -0.22, 0.849, 0.48],
    [2420, 2432, 2429, 2418],
    'Trace the cords from the two leaflets toward the left ventricular papillary muscle. These attachments help the valve resist inversion during contraction.',
    '두 판막엽에서 좌심실 유두근으로 이어지는 힘줄끈을 살펴보세요. 심실이 수축할 때 판막이 뒤집히지 않도록 지지합니다.',
    { groups: ['valves', 'heart'], ids: [2420, 2432, 2429, 2418] },
  );
  addCardiacView(
    'tricuspid',
    'Tricuspid apparatus',
    '삼첨판과 유두근',
    'Tricuspid',
    '삼첨판',
    [16, 1286, 49, 145, 1.1, -0.188, 0.757, 0.625],
    [2421, 2433, 2436, 2419, 2430, 2437],
    'Turn the model to separate the anterior, posterior and septal leaflets. Follow the cords to their papillary muscles in the right ventricle.',
    '회전하면서 앞판, 뒤판, 중격판을 구별해 보세요. 힘줄끈이 우심실의 유두근으로 이어집니다.',
    { groups: ['valves', 'heart'], ids: [2421, 2433, 2436, 2419, 2430, 2437] },
  );
  addCardiacView(
    'aortic-valve',
    'Aortic valve cusps',
    '대동맥판의 세 판막첨',
    'Aortic',
    '대동맥판',
    [19, 1322, 29, 57, 1.04, -0.461, 0.887, 0.031],
    [2426, 2431, 2435],
    'Look into each pocket, then rotate to the side to see the curved edges. The three cusps prevent backflow into the left ventricle.',
    '각 판막첨의 주머니 안을 보고 옆으로 돌려 휘어진 가장자리를 살펴보세요. 세 판막첨은 좌심실로 피가 되돌아가는 것을 막습니다.',
    { groups: ['valves'], ids: [2426, 2431, 2435] },
  );
  addCardiacView(
    'pulmonary-valve',
    'Pulmonary valve cusps',
    '폐동맥판의 세 판막첨',
    'Pulmonary',
    '폐동맥판',
    [24, 1333, 53, 68, 1.04, 0.303, 0.953, 0.013],
    [2417, 2427, 2434],
    'The three pockets sit at the outlet of the right ventricle. Compare their free edges with the cusps of the aortic valve.',
    '우심실 출구의 세 주머니를 살펴보세요. 판막첨의 자유 가장자리를 대동맥판과 비교할 수 있습니다.',
    { groups: ['valves'], ids: [2417, 2427, 2434] },
  );
  // Some septal branches and cardiac veins belong to the atlas's general
  // vessel groups. Match by FMA membership, including every split segment.
  const cardiacArtery = (p) => coronaryArteries.has(p.fma);
  const cardiacVein = (p) => coronaryVeins.has(p.fma);
  addCardiacView(
    'coronary',
    'Coronary circulation',
    '관상 순환',
    'Vessels',
    '관상 순환',
    [25, 1297, 36, 226, 1, -0.18, 0.08],
    [2631, 2723, 2656, 2655, 2649, 2667, 2737, 2692, 2678],
    'Follow the red arteries and blue veins on the outline of the heart. Rotate toward the back to find the coronary sinus.',
    '희미하게 보이는 심장 표면을 따라 붉은 동맥과 푸른 정맥을 살펴보세요. 뒤쪽으로 돌리면 관상정맥동이 보입니다.',
    {
      groups: ['heart', 'coronary', 'arteries', 'cardiac vein', 'veins'],
      include: (p) => cardiacArtery(p) || cardiacVein(p),
      outline: true,
    },
  );
  addCardiacView(
    'arteries',
    'Coronary artery branches',
    '관상동맥 가지',
    'Arteries',
    '동맥',
    [22, 1295, 34, 227, 1, 0.31, 0.14],
    [2631, 2723, 2737, 2649, 2667, 2692, 2635, 2653, 2674, 2697],
    'Locate the short left main trunk. Its anterior interventricular branch descends toward the apex while the circumflex branch curves around the heart.',
    '짧은 왼쪽 관상동맥 주간부에서 나오는 두 가지를 찾으세요. 앞심실사이가지가 심장 끝으로 내려가고 회선가지는 옆으로 휘어집니다.',
    { groups: ['heart', 'coronary', 'arteries'], include: cardiacArtery, outline: true },
  );
  addCardiacView(
    'veins',
    'Cardiac venous drainage',
    '심장정맥과 관상정맥동',
    'Veins',
    '정맥',
    [26, 1296, 36, 222, 1, 2.88, 0.05],
    [2655, 2656, 2684, 2709, 2724, 2704, 2660, 2691, 2701, 2731],
    'Find the coronary sinus in the groove on the back of the heart. Trace the great and middle cardiac veins toward it.',
    '심장 뒷면의 고랑에서 관상정맥동을 찾으세요. 큰심장정맥과 중간심장정맥이 합류하는 경로를 따라가 보세요.',
    { groups: ['heart', 'cardiac vein', 'veins'], include: cardiacVein, outline: true },
  );
  const cardiacStudy = (key) => cardiacViews.get(key);
  function heartView(key, aspect = 1, flip = false) {
    return studyPose(cardiacStudy(key), aspect, flip);
  }
  function studyPose(study, aspect, flip) {
    const [x, y, z, r, fit, a, b, c] = study.frame;
    const direction = study.normal || (c == null ? null : [a, b, c]);
    const yaw = direction ? Math.atan2(direction[0], direction[2]) : a;
    const pitch = direction ? Math.asin(direction[1] / Math.hypot(...direction)) + (study.tilt || 0) : b;
    return {
      target: [x * 0.001, y * 0.001, z * 0.001],
      radius: (r * 0.001) / Math.min(1, aspect / fit),
      yaw: flip ? yaw + Math.PI : yaw,
      pitch: flip ? -pitch : pitch,
      fovDeg: 36,
    };
  }
  function heartPlane(key, depth = 0.5, flip = false) {
    return studyPlane(cardiacStudy(key), depth, flip);
  }
  function studyPlane(study, depth = 0.5, flip = false) {
    if (!study?.normal) return null;
    const side = flip ? 1 : -1;
    return [
      ...study.normal.map((v) => side * v),
      -0.001 * side * (study.distance + study.travel * (2 * depth - 1)),
    ];
  }
  // HRA v1.3. Keys under kidney-* address the independent specimen.
  // Long-axis planes follow the papillae of each kidney, in millimetres.
  const renalViews = new Map();
  const renalStudy = (key) => renalViews.get(key);
  const renalGroups = ['renal-capsule', 'renal-cortex', 'renal-columns', 'renal-medulla'];
  const renalRows = { capsule: [-1, 1], cortex: [1, 1], columns: [-1, -1], medulla: [1, -1] };
  const renalOffsets = new Map();
  for (const [region, [col, row]] of Object.entries(renalRows)) {
    const a = 0.052 * col,
      b = 0.063 * row;
    const yaw = 0.312,
      pitch = 0.493;
    renalOffsets.set('renal-' + region, [
      a * Math.cos(yaw) - b * Math.sin(yaw) * Math.sin(pitch),
      b * Math.cos(pitch),
      -a * Math.sin(yaw) - b * Math.cos(yaw) * Math.sin(pitch),
    ]);
  }
  function renalView(key, aspect = 1, flip = false) {
    return studyPose(renalStudy(key), aspect, flip);
  }
  function addRenalView(mode, name, ko, thumb, small, side, frame, notes, guide, options = {}) {
    const key = 'kidney-' + mode;
    const match = (p) => p.renalStudy && (!side || p.side === side);
    const include = (p) =>
      match(p) &&
      (!options.roles || options.roles.includes(p.role)) &&
      (!options.pairs || (p.letter && options.pairs.includes(p.letter)));
    const study = {
      name,
      ko,
      thumb,
      small,
      key,
      caption: name,
      frame,
      notes,
      guide,
      side,
      include,
      colors: true,
      groups: renalGroups,
      labels: options.labels,
      offset: options.layers ? (p) => renalOffsets.get(p.group) : null,
      outline: options.outline ? (p) => match(p) && p.role === 'cortex' : null,
    };
    if (options.plane) {
      const [x, y, z, position, travel, tilt] = options.plane;
      const length = Math.hypot(x, y, z);
      study.normal = [x / length, y / length, z / length];
      study.distance = position / length;
      study.travel = travel;
      study.tilt = tilt;
    }
    GROUPS[key] = renalGroups;
    renalViews.set(key, study);
  }
  const medulla = ['pyramid', 'papilla'];
  const innerRenal = ['column', 'hilum', ...medulla];
  addRenalView(
    'interior',
    'Left kidney section',
    '왼쪽 신장 단면',
    'Left section',
    '왼쪽 단면',
    'l',
    [71, 303, -26, 223, 0.76],
    'Trace the outer cortex into the columns between the pyramids. Move the plane to follow each pyramid toward its papilla.',
    '겉질이 피라미드 사이에서 신장기둥으로 이어집니다. 절단면을 움직여 피라미드가 좁아지며 유두로 이어지는 부분을 찾아보세요.',
    { plane: [0.259, 0.5476, 0.7957, 165.46, 25, -0.101] },
  );
  addRenalView(
    'right',
    'Right kidney section',
    '오른쪽 신장 단면',
    'Right section',
    '오른쪽 단면',
    'r',
    [-64, 285, -13, 219, 0.77],
    'Follow the medial indentation into the hilum. Glimpses of the papillae appear as the section crosses the sinus.',
    '안쪽으로 파인 신장문을 따라가 보세요. 절단면이 신장굴을 지날 때 안으로 돌출된 신장유두가 보입니다.',
    { plane: [-0.4588, 0.4566, 0.7622, 155.65, 26, -0.105] },
  );
  addRenalView(
    'compare',
    'Both kidneys in section',
    '양쪽 신장 단면',
    'Compare',
    '좌우 비교',
    null,
    [4, 294, -19, 295, 1.565],
    'One oblique plane runs near the papillae on both sides. The right kidney appears on the left of this anterior view.',
    '하나의 비스듬한 절단면이 양쪽 신장유두 부근을 지납니다. 앞에서 보면 화면 왼쪽에 오른쪽 신장이 있습니다.',
    { plane: [0.04705, 0.53144, 0.84579, 144.42, 28, -0.137] },
  );
  addRenalView(
    'layers',
    'Kidney layers',
    '신장 층별 분리',
    'Layers',
    '층별 분리',
    'l',
    [71, 303, -26, 449, 0.876, 0.312, 0.493],
    'Compare the capsule and outer cortex above with the column and the pyramids below. All four groups keep the same scale.',
    '위쪽의 피막과 겉질, 아래쪽의 신장기둥과 피라미드를 비교해 보세요. 왼쪽 신장의 네 묶음을 같은 축척으로 펼쳤습니다.',
    { layers: true },
  );
  addRenalView(
    'capsule',
    'Renal capsule',
    '신장피막',
    'Capsule',
    '피막',
    'l',
    [71, 303, -25, 221, 0.775, 0.79, 0.34],
    'Rotate the left kidney to see the fibrous capsule around the outside and the indentation on the medial border.',
    '왼쪽 신장을 돌려 바깥을 둘러싼 섬유성 피막과 안쪽 모서리가 움푹 들어간 곳을 살펴보세요.',
    { roles: ['capsule'] },
  );
  addRenalView(
    'columns',
    'Renal columns',
    '신장기둥',
    'Columns',
    '신장기둥',
    'l',
    [75, 302, -25, 202, 0.841, -0.14, 0.483],
    'With the outer cortex hidden, the columns stand out between adjacent renal pyramids.',
    '바깥 겉질을 숨긴 모습입니다. 이웃한 신장피라미드 사이로 들어가는 신장기둥을 살펴보세요.',
    { roles: innerRenal },
  );
  addRenalView(
    'hilum',
    'Renal hilum',
    '신장문',
    'Hilum',
    '신장문',
    'r',
    [-63, 286, -13, 201, 0.785, 0.367, 0.464],
    'Look into the medial opening of the right kidney. The paler papillae point toward its interior.',
    '오른쪽 신장의 안쪽이 오목하게 들어간 부분을 보세요. 옅은 색의 유두가 안으로 돌출되어 있습니다.',
    { roles: innerRenal },
  );
  addRenalView(
    'pyramids',
    'Renal pyramids',
    '양쪽 신장피라미드',
    'Pyramids',
    '피라미드',
    null,
    [4, 294, -19, 292, 1.56, 0.07, 0.472],
    'The translucent outlines show the position of the 19 pyramids in this reference specimen. The number and shape vary between people.',
    '반투명한 겉질 안에 이 표본의 피라미드 19개가 보입니다. 피라미드의 수와 모양은 사람마다 다릅니다.',
    { roles: medulla, outline: true },
  );
  addRenalView(
    'left-pyramids',
    'Left renal medulla',
    '왼쪽 신장 속질',
    'Left medulla',
    '왼쪽 속질',
    'l',
    [75, 304, -25, 211, 0.761, -0.14, 0.483],
    'This left kidney has nine separately labelled pyramids. The light tips are the renal papillae.',
    '이 왼쪽 신장의 피라미드 9개와 밝은 색의 끝부분인 신장유두를 하나씩 선택해 보세요.',
    { roles: medulla, outline: true },
  );
  addRenalView(
    'right-pyramids',
    'Right renal medulla',
    '오른쪽 신장 속질',
    'Right medulla',
    '오른쪽 속질',
    'r',
    [-63, 287, -13, 211, 0.751, 0.179, 0.49],
    'Follow the ten pyramids of the right kidney toward their papillae. Select a tip to locate its pyramid.',
    '이 오른쪽 신장의 피라미드 10개와 유두를 살펴보세요. 끝부분을 선택하면 짝을 이루는 피라미드를 찾을 수 있습니다.',
    { roles: medulla, outline: true },
  );

  addRenalView(
    'pyramid',
    'Pyramid and papilla',
    '피라미드와 유두',
    'One pyramid',
    '한 쌍',
    'l',
    [77, 302, -29, 58, 1.26, -0.917, 0.397],
    'Follow the striations to the apex of pyramid F. Its papilla has a separate selection ID.',
    '왼쪽 F 피라미드의 결이 모이는 곳을 따라가 보세요. 끝의 신장유두를 따로 선택할 수 있습니다.',
    { roles: medulla, pairs: 'f' },
  );
  addRenalView(
    'papilla',
    'Tip of a renal pyramid',
    '신장유두 확대',
    'Papilla',
    '유두 확대',
    'r',
    [-70, 299.1, -6.79, 31, 1.242, 0.392, 0.631],
    'This close view shows the tip of pyramid E on the right. The colour boundary follows the edge shared by the two source surfaces.',
    '오른쪽 E 피라미드의 끝을 확대했습니다. 색이 달라지는 경계는 원본에서 두 표면이 만나는 선입니다.',
    { roles: medulla, pairs: 'e' },
  );
  addRenalView(
    'lower',
    'Lower pole of the right kidney',
    '오른쪽 신장 아래극',
    'Lower pole',
    '아래극',
    'r',
    [-64, 261, 4, 89, 0.953, 0.343, 0.631],
    'Compare the four neighbouring pyramids near the lower pole. Rotate the group to inspect the spacing between their papillae.',
    '오른쪽 신장 아래극 부근의 피라미드 네 개를 비교합니다. 돌려서 유두 사이의 간격을 살펴보세요.',
    { roles: medulla, pairs: 'ghij' },
  );
  addRenalView(
    'upper',
    'Upper pole of the left kidney',
    '왼쪽 신장 위쪽 단면',
    'Upper pole',
    '위쪽 단면',
    'l',
    [65.036, 326.156, -40.588, 136, 1.092],
    'This transverse section passes through the upper part of the left kidney. Move toward the pole and watch the number of intersected pyramids change.',
    '왼쪽 신장의 위쪽을 가로로 잘랐습니다. 위쪽 끝으로 절단면을 옮기면 피라미드가 몇 개씩 보이는지 살펴보세요.',
    { plane: [-0.213, 0.827, -0.521, 277.28, 29, -0.14] },
  );
  addRenalView(
    'short-axis',
    'Short axis of the left kidney',
    '왼쪽 신장 단축 단면',
    'Short axis',
    '단축 단면',
    'l',
    [71, 303, -26, 137, 1.079],
    'This plane crosses the long axis of the left kidney. Slide toward either pole and compare the width of the cortex.',
    '왼쪽 신장의 긴 축을 가로질러 자릅니다. 위쪽과 아래쪽으로 절단면을 옮겨 겉질의 폭을 비교하세요.',
    { plane: [-0.213, 0.827, -0.521, 249.28, 57, -0.093] },
  );
  // Direction relative to the heart determines membership. The pulmonary
  // arteries and veins retain the opposite color convention from the limbs.
  const vesselTrees = {
    arterial_tree: {
      name: 'Arterial tree',
      ko: '동맥계',
      mode: 'arteries',
      groups: [
        'arteries',
        'aortic',
        'coronary',
        'cerebral arteries',
        'renal arteries',
        'hepatic arteries',
        ...lungArteries,
      ],
    },
    venous_tree: {
      name: 'Venous system',
      ko: '정맥계',
      mode: 'veins',
      groups: ['veins', 'caval', 'cardiac vein', 'portal', 'renal veins', 'hepatic veins', ...lungVeins],
    },
  };
  for (const [key, tree] of Object.entries(vesselTrees)) {
    tree.key = key;
    tree.caption = tree.name;
    tree.include = (p) => tree.groups.includes(p.group);
    GROUPS[key] = tree.groups;
  }
  const vesselStudy = (key) => (Object.hasOwn(vesselTrees, key) ? vesselTrees[key] : null);

  // Use the same cameras for the navigation artwork and live views.
  // Coordinates refer to the 4.0 reconstruction, in meters.
  const vascularRegions = Object.freeze({
    chest: ['Chest', '가슴', [0.002, 1.319, 0.019], 0.606, -0.26, 0.064, 0.92],
    abdomen: ['Abdomen', '배', [0.002, 1.098, 0.012], 0.579, 0.253, 0.124, 0.84],
    forearm: ['Forearm', '아래팔', [0.234, 1.002, 0.018], 0.442, 0.073, 0.102, 0.58],
    hand: ['Palm', '손바닥', [0.273, 0.817, 0.055], 0.393, -0.164, 0.032, 0.756],
    knee: ['Knee', '무릎', [0.081, 0.461, -0.014], 0.387, 3.395, -0.053, 0.62],
    foot: ['Foot', '발', [0.089, 0.054, 0.055], 0.465, 0.462, 1.067, 0.78],
  });
  function vascularView(key, aspect = 1) {
    const [, , target, radius, yaw, pitch, fit] = vascularRegions[key];
    return { target: [...target], radius: radius / Math.min(1, aspect / fit), yaw, pitch, fovDeg: 36 };
  }

  // Adult FDI notation, from the midline outward on the subject's side.
  // The source has no third molars. Never infer an FDI code from OBJ order.
  const toothRows = [
    [1, 1279, 1280, 1281, 1277, 1278, 1276, 1275],
    [2, 1265, 1266, 1267, 1262, 1264, 1261, 1263],
    [3, 1258, 1259, 1260, 1255, 1257, 1254, 1256],
    [4, 1272, 1273, 1274, 1269, 1271, 1268, 1270],
  ];
  const dentalCodes = new Map(),
    toothKeys = new Map();
  for (const [quadrant, ...teeth] of toothRows)
    teeth.forEach((n, i) => {
      const code = quadrant * 10 + i + 1,
        key = 'FJ' + n;
      dentalCodes.set(key, code);
      toothKeys.set(code, key);
    });
  const toothCode = (key) => dentalCodes.get(key);
  const toothKey = (code) => toothKeys.get(code);

  // Rigid translations only. Each arch moves with its supporting bones.
  // Cartilage and the separately listed hyoids remain in the full skeleton.
  const skullOffsets = new Map();
  function cluster(x, y, z, ...ids) {
    const shift = [x * 0.001, y * 0.001, z * 0.001];
    for (const id of ids) skullOffsets.set('FJ' + id, shift);
  }
  cluster(0, 45, 55, 3200);
  cluster(0, 6, -85, 3309);
  cluster(0, 0, 0, 3394);
  cluster(0, 2, 28, 3199, 3395, 3265, 3371, 3263, 3369, 3272, 3378);
  cluster(0, -97, 7, 3289, ...toothRows[2].slice(1), ...toothRows[3].slice(1));
  cluster(60, 33, -20, 3274);
  cluster(-60, 33, -20, 3380);
  cluster(88, -19, -34, 3281);
  cluster(-88, -19, -34, 3386);
  cluster(66, -18, 54, 3287);
  cluster(-66, -18, 54, 3392);
  cluster(19, -44, 65, 3269, 3273, ...toothRows[1].slice(1));
  cluster(-19, -44, 65, 3375, 3379, ...toothRows[0].slice(1));
  const upperShift = [0, 0.01, 0],
    lowerShift = [0, -0.01, 0];
  const skullViews = {
    skull_surface: { name: 'Skull', ko: '두개골', mode: 'surface' },
    skull_exploded: {
      name: 'Exploded skull',
      ko: '두개골 분해도',
      mode: 'split',
      offset: (p) => skullOffsets.get(p.key),
    },
    dental_arches: {
      name: 'Dentition',
      ko: '영구치',
      mode: 'teeth',
      dental: true,
      offset: (p) => (toothCode(p.key) < 30 ? upperShift : lowerShift),
    },
    dental_upper: { name: 'Upper arch', ko: '위턱 치열', mode: 'upper', dental: true },
    dental_lower: { name: 'Lower arch', ko: '아래턱 치열', mode: 'lower', dental: true },
  };
  for (const [key, study] of Object.entries(skullViews)) {
    study.key = key;
    study.caption = study.name;
    study.groups = ['skull'];
    study.include = (p) => {
      const code = toothCode(p.key);
      if (!study.dental) return skullOffsets.has(p.key);
      if (!code) return false;
      return study.mode === 'teeth' || (study.mode === 'upper' ? code < 30 : code > 30);
    };
    GROUPS[key] = study.groups;
  }
  const skullStudy = (key) => (Object.hasOwn(skullViews, key) ? skullViews[key] : null);
  function skullView(key, aspect = 1, base = false) {
    const pose = (target, radius, yaw, pitch, fit = 1) => ({
      target,
      radius: radius / Math.min(1, aspect / fit),
      yaw,
      pitch,
      fovDeg: 35,
    });
    if (key === 'skull_exploded') return pose([-0.00065, 1.574, 0.018], 0.724, -0.368, 0.174, 1.03);
    if (key === 'dental_arches') return pose([-0.00065, 1.534, 0.067], 0.159, -0.422, 0.072, 1.05);
    if (key === 'dental_upper' || key === 'dental_lower') {
      const upper = key === 'dental_upper';
      return pose([-0.00065, upper ? 1.542 : 1.528, 0.065], 0.128, 0, upper ? -1.36 : 1.36, 1.05);
    }
    if (base) return pose([-0.00065, 1.598, -0.006], 0.387, 0, 1.42, 0.91);
    return pose([-0.00065, 1.599, 0.004], 0.428, -0.52, 0.123, 0.92);
  }
  // In anatomical order. The disc ID belongs to the interval below
  // the named vertebra. Atlas and axis articulate without a disc.
  // FJ3211 has a generic source name, retained in the inspector. Its
  // position between T12 and L1 is checked against the source geometry.
  const spinalColumn = [
    ['C1', 3176],
    ['C2', 3177, 3202],
    ['C3', 3161, 3213],
    ['C4', 3164, 3218],
    ['C5', 3167, 3219],
    ['C6', 3170, 3220],
    ['C7', 3172, 3221],
    ['T1', 3158, 3222],
    ['T2', 3160, 3223],
    ['T3', 3163, 3224],
    ['T4', 3166, 3203],
    ['T5', 3169, 3204],
    ['T6', 3171, 3205],
    ['T7', 3173, 3206],
    ['T8', 3174, 3207],
    ['T9', 3175, 3208],
    ['T10', 3154, 3209],
    ['T11', 3155, 3210],
    ['T12', 3156, 3211],
    ['L1', 3157, 3212],
    ['L2', 3159, 3214],
    ['L3', 3162, 3215],
    ['L4', 3165, 3216],
    ['L5', 3168, 3217],
    ['S1', 3393],
  ].map(([code, bone, disc], index) => ({ code, bone: 'FJ' + bone, disc: disc ? 'FJ' + disc : null, index }));
  const spineAreas = [
    ['cervical', 'Cervical spine', '경추', 0, 6],
    ['thoracic', 'Thoracic spine', '흉추', 7, 18],
    ['lumbar', 'Lumbar spine & sacrum', '요추와 천골', 19, 24],
  ];
  const spineLevels = new Map(),
    spineViews = new Map(),
    spineRoutes = new Map();
  const spineStudy = (key) => spineViews.get(key);
  const spinePart = (key) => spineLevels.get(key);
  const spineKey = (area, split = false) => 'column_' + area + (split ? '_split' : '');
  function registerSpine(area, name, ko, start, end, path) {
    const pair = end === start + 1;
    const members = spinalColumn.slice(start, end + 1);
    const byId = new Map();
    for (const { bone, disc, index } of members) {
      byId.set(bone, index);
      if (disc && index < end) byId.set(disc, index + 0.5);
    }
    const labels = pair
      ? [...byId.keys()]
      : members
          .filter((item, i) => i === 0 || item.index === end || i % Math.ceil((end - start) / 6) === 0)
          .map((item) => item.bone);
    for (const split of [false, true]) {
      const key = spineKey(area, split);
      const layout = new Map();
      if (split) {
        const gap = pair
          ? start < 7
            ? 0.019
            : 0.03
          : area === 'all'
            ? 0.016
            : area === 'cervical'
              ? 0.022
              : 0.029;
        for (const [id, i] of byId) layout.set(id, [0, ((start + end) * 0.5 - i) * gap, 0]);
      }
      const groups = byId.size === 2 ? ['spine'] : ['spine', 'discs'];
      const study = {
        key,
        area,
        name,
        caption: name,
        ko,
        start,
        end,
        pair,
        split,
        groups,
        labels,
        path,
        ids: [...byId.keys()],
        include: (p) => byId.has(p.key),
        offset: split ? (p) => layout.get(p.key) : null,
      };
      spineViews.set(key, study);
      GROUPS[key] = groups;
    }
    spineRoutes.set(path, area);
  }
  registerSpine('all', 'Spine', '척추', 0, 24, 'spine');
  for (const [area, en, ko, a, b] of spineAreas) registerSpine(area, en, ko, a, b, area + '-spine');
  for (const row of spinalColumn) {
    const next = spinalColumn[row.index + 1];
    spineLevels.set(row.bone, { row, label: row.code === 'S1' ? 'Sacrum' : row.code });
    if (!next) continue;
    const name = row.code + '–' + next.code;
    row.interval = name;
    if (row.disc) spineLevels.set(row.disc, { row, label: name });
    registerSpine(row.code, name, name, row.index, next.index, (row.code + '-' + next.code).toLowerCase());
  }
  // A dedicated side view for the interactive level index and its thumbnail.
  const spineMap = { target: [-0.0007, 1.212, -0.034], radius: 1.18, yaw: Math.PI / 2, pitch: 0, fovDeg: 36 };
  function spineMatch(query) {
    const text = query.trim().toLowerCase().replace(/[–—/]/g, '-').replace(/\s+/g, '');
    const area = spineRoutes.get(text);
    if (area) return spineStudy(spineKey(area));
    if (text === '척추') return spineStudy(spineKey('all'));
    const region = spineAreas.find(
      ([key, en, ko]) => text === key || text === ko || text === en.toLowerCase().replaceAll(' ', ''),
    );
    return region ? spineStudy(spineKey(region[0])) : null;
  }
  // Full-model directions for an oblique view and a left sagittal cut.
  // Fit the perspective frustum to the actual vertices, with rigid offsets.
  // Each vertex (x,d) demands |x-targetX| <= hx * (eyeDepth-d). The
  // extrema of x +/- hx*d give the center and the minimum eye depth in
  // that direction. Use the stricter of the horizontal and vertical fits.
  const spineFrames = new WeakMap();
  function spineView(ref, key, aspect = 1, section = false, frameWidth = Infinity) {
    const study = spineStudy(key);
    if (!spineFrames.has(ref)) spineFrames.set(ref, new Map());
    const cache = spineFrames.get(ref),
      cacheKey = key + (section ? '_section' : '');
    const hfov = Math.tan(Math.PI / 10);
    const hx = hfov * aspect * (study.pair ? Math.min(0.84, Math.max(0.6, 1 - 100 / frameWidth)) : 0.84);
    const hy = hfov * 0.84;
    // Keep only the last aspect ratio for each pose, including on resize.
    if (cache.get(cacheKey)?.hx !== hx) {
      const yaw = section ? 1.48 : study.pair ? 0.872 : study.area === 'all' ? 1.254 : 1.059;
      const pitch = section ? 0.071 : study.pair ? (study.split ? 0.392 : 0.204) : 0.09;
      const sy = Math.sin(yaw),
        cy = Math.cos(yaw),
        sp = Math.sin(pitch),
        cp = Math.cos(pitch);
      const right = [cy, 0, -sy],
        up = [-sy * sp, cp, -cy * sp],
        front = [sy * cp, sp, cy * cp];
      const points = study.ids.map((id) => ref.byKey.get(id));
      const mid =
        (Math.min(...points.map((p) => p.bounds.min[0])) + Math.max(...points.map((p) => p.bounds.max[0]))) * 0.5;
      let left = Infinity,
        bottom = Infinity,
        back = Infinity,
        rightmost = -Infinity,
        top = -Infinity,
        near = -Infinity;
      for (const p of points) {
        const v = ref.groups.get(p.group).geometry.positions;
        const dy = study.offset?.(p)?.[1] || 0;
        for (let i = p.vertex * 3; i < (p.vertex + p.n) * 3; i += 3) {
          const x = v[i],
            y = v[i + 1] + dy,
            z = v[i + 2];
          if (section && x > mid + 0.001) continue;
          const a = cy * x - sy * z,
            f = sy * x + cy * z,
            b = cp * y - sp * f,
            d = cp * f + sp * y;
          left = Math.min(left, a - hx * d);
          rightmost = Math.max(rightmost, a + hx * d);
          bottom = Math.min(bottom, b - hy * d);
          top = Math.max(top, b + hy * d);
          back = Math.min(back, d);
          near = Math.max(near, d);
        }
      }
      const target = right.map(
        (x, i) => (x * (left + rightmost) + up[i] * (bottom + top) + front[i] * (back + near)) * 0.5,
      );
      const radius = Math.max((rightmost - left) / hx, (top - bottom) / hy) * 0.5 - (back + near) * 0.5;
      cache.set(cacheKey, { hx, view: { target, radius, yaw, pitch, fovDeg: 36 } });
    }
    return cache.get(cacheKey).view;
  }

  // The source has separate IDs for each side, including hand and foot
  // bones. Use the recorded part on that side. No geometry is reflected.
  const oppositeSide = {
    1937: 1972,
    1938: 1976,
    2055: 2073,
    2057: 2063,
    2129: 2128,
    2130: 2065,
    2131: 2066,
    2132: 2097,
    2135: 2099,
    2136: 2068,
    2137: 2069,
    2143: 2074,
    2144: 2102,
    2145: 2103,
    2150: 2076,
    2151: 2107,
    2152: 2077,
    2153: 2108,
    2158: 2078,
    2159: 2079,
    2162: 2080,
    2164: 2082,
    2166: 2083,
    2167: 2084,
    2169: 2085,
    2170: 2086,
    2171: 2117,
    2172: 2087,
    2173: 2118,
    2176: 2121,
    2179: 2089,
    2181: 2124,
    2182: 2125,
    2193: 2183,
    2194: 2184,
    2200: 2187,
    2201: 2188,
    2202: 2189,
    2262: 2261,
    2264: 2212,
    2265: 2213,
    2266: 2214,
    2267: 2215,
    2268: 2216,
    2269: 2217,
    2270: 2218,
    2271: 2219,
    2272: 2220,
    2273: 2221,
    2274: 2222,
    2275: 2223,
    2277: 2225,
    2279: 2227,
    2281: 2229,
    2283: 2231,
    2284: 2232,
    2285: 2233,
    2286: 2234,
    2287: 2235,
    2288: 2236,
    2289: 2237,
    2290: 2238,
    2291: 2239,
    2292: 2240,
    2293: 2241,
    2294: 2242,
    2295: 2243,
    2296: 2244,
    2297: 2245,
    2298: 2246,
    2299: 2247,
    2300: 2248,
    2301: 2249,
    2302: 2250,
    2303: 2251,
    2310: 2258,
    2311: 2259,
    2312: 2260,
    2341: 2313,
    2342: 2314,
    2343: 2315,
    2344: 2316,
    2345: 2317,
    2349: 2319,
    2350: 2320,
    2351: 2321,
    2353: 2323,
    2354: 2324,
    2355: 2325,
    2356: 2326,
    2357: 2340,
    2358: 2327,
    2359: 2328,
    2360: 2329,
    2362: 2331,
    2363: 2332,
    2364: 2333,
    2365: 2334,
    2366: 2335,
    2368: 2336,
    2370: 2337,
    2373: 2374,
    3152: 3288,
    3189: 3179,
    3190: 3180,
    3191: 3181,
    3192: 3182,
    3193: 3183,
    3194: 3184,
    3195: 3185,
    3196: 3186,
    3197: 3187,
    3198: 3188,
    3292: 3291,
    3300: 3293,
    3301: 3294,
    3302: 3295,
    3303: 3296,
    3304: 3297,
    3305: 3298,
    3306: 3299,
    3308: 3307,
    3310: 3329,
    3319: 3328,
    3320: 3311,
    3321: 3312,
    3322: 3313,
    3323: 3314,
    3324: 3315,
    3325: 3316,
    3326: 3317,
    3327: 3318,
    3330: 3225,
    3331: 3226,
    3332: 3227,
    3333: 3239,
    3334: 3228,
    3335: 3242,
    3336: 3229,
    3337: 3245,
    3338: 3230,
    3339: 3248,
    3340: 3231,
    3341: 3251,
    3342: 3232,
    3343: 3254,
    3344: 3233,
    3345: 3255,
    3346: 3234,
    3347: 3235,
    3348: 3236,
    3349: 3277,
    3350: 3240,
    3351: 3241,
    3352: 3243,
    3353: 3244,
    3354: 3246,
    3355: 3247,
    3356: 3249,
    3357: 3250,
    3358: 3252,
    3359: 3253,
    3360: 3256,
    3361: 3257,
    3362: 3237,
    3364: 3258,
    3365: 3259,
    3366: 3260,
    3367: 3261,
    3368: 3262,
    3370: 3264,
    3372: 3266,
    3373: 3267,
    3374: 3268,
    3376: 3270,
    3377: 3271,
    3381: 3275,
    3382: 3276,
    3383: 3278,
    3384: 3279,
    3385: 3280,
    3387: 3282,
    3388: 3283,
    3389: 3284,
    3390: 3285,
    3391: 3286,
    3606: 3513,
    3616: 3531,
  };
  const muscleBeds = {
    hand: [
      3193, 3194, 3196, 3197, 3198, 3292, 3303, 3304, 3306, 3322, 3323, 3325, 3326, 3327, 3350, 3352, 3354, 3356,
      3358, 3361, 3367, 3374, 3382, 3383, 3388, 3389, 3390,
    ],
    foot: [
      3189, 3190, 3191, 3192, 3195, 3300, 3301, 3302, 3305, 3308, 3310, 3319, 3320, 3321, 3324, 3351, 3353, 3355,
      3357, 3359, 3360, 3364, 3370, 3372, 3373, 3376, 3377, 3385,
    ],
    ribs: [
      3153, 3178, 3290, 3330, 3331, 3332, 3333, 3334, 3335, 3336, 3337, 3338, 3339, 3340, 3341, 3342, 3343, 3344,
      3345, 3346, 3347, 3348,
    ],
  };
  const muscleAreas = {
    chest: {
      name: 'Chest wall',
      ko: '가슴벽',
      pose: [-92, 1300, 42, 487, -0.62, 0.068, 1.08],
      cut: [-91, 1275, -8, 444, 1, 136],
      bones: ['ribs', 3362, 3384, 3368],
      outer: [1446, 1447, 1464],
      deep: [1451, 1454, 1455, 1456, 1459, 1460, 1461],
      vessels: [1937, 1938, 1993, 2268, 2269, 2285, 2298, 2299],
      labels: {
        surface: [1447, 1464, 1446, 1459, 3362, 1451],
        deep: [1456, 1459, 1451, 1460, 1455, 3362],
        vessels: [1937, 1938, 2268, 2269, 2285, 2298],
      },
    },
    scapula: {
      name: 'Scapular region',
      ko: '견갑부',
      pose: [-91, 1330, -55, 490, -2.81, 0.095, 1.1],
      cut: [-93, 1350, -14, 434, 1, 126],
      bones: ['ribs', 3384, 3368, 3362],
      outer: [1520, 1521, 1554, 1513],
      deep: [1532, 1536, 1537, 1459, 1500, 1504, 1506, 1507, 1508, 1462, 1463],
      vessels: [2273, 2274, 2284, 2298, 2299, 2302, 2303, 2268, 2269],
      labels: {
        surface: [1520, 1521, 1554, 1513, 1500, 1532],
        deep: [1532, 1536, 1537, 1500, 1506, 1508, 1507],
        vessels: [2284, 2273, 2274, 2303, 2302, 2298],
      },
    },
    shoulder: {
      name: 'Shoulder',
      ko: '어깨',
      pose: [-132, 1351, -47, 367, -2.49, 0.21, 1.07],
      cut: [-161, 1379, -17, 295, 1, 76],
      bones: [3362, 3384, 3368],
      outer: [1467, 1468, 1513, 1507, 1488, 1478, 1479, 1512],
      deep: [1500, 1504, 1506, 1508],
      vessels: [2264, 2265, 2268, 2269, 2271, 2272, 2273, 2274, 2291, 2292, 2298, 2299, 2302, 2303, 2341],
      labels: {
        surface: [1467, 1513, 1468, 1500, 1507, 1479, 3384],
        deep: [1506, 1500, 1508, 1504, 3368, 3384, 3362],
        vessels: [2268, 2269, 2291, 2273, 2298, 2264],
      },
    },
    upper: {
      name: 'Upper arm',
      ko: '위팔',
      pose: [-191, 1261, -15, 613, -0.26, 0.035, 0.59],
      cut: [-198, 1236, -15, 248, 1, 125],
      bones: [3368, 3384, 3349, 3391, 3362],
      outer: [1477, 1478, 1479, 1512, 1467, 1468, 1513],
      deep: [1486, 1488, 1480, 1485, 1487],
      vessels: [2262, 2264, 2265, 2267, 2268, 2269, 2270, 2271, 2272, 2277, 2291, 2292, 2341, 2362, 2373],
      labels: {
        surface: [1478, 1512, 1479, 1477, 1487, 1468],
        deep: [1486, 1488, 1480, 3368, 1487],
        vessels: [2271, 2270, 2272, 2277, 2341, 2268],
      },
    },
    elbow: {
      name: 'Elbow',
      ko: '팔꿈치',
      pose: [-216, 1122, -24, 342, -0.64, 0.016, 0.94],
      cut: [-216, 1120, -26, 238, 1, 74],
      bones: [3368, 3349, 3391],
      outer: [1477, 1478, 1479, 1512, 1487, 1490, 1473, 1474, 1475, 1492, 1496, 1499, 1502],
      deep: [1480, 1485, 1486, 1489, 1497, 1505, 1516, 1518, 1476],
      vessels: [
        2262, 2267, 2270, 2271, 2272, 2275, 2277, 2286, 2287, 2293, 2294, 2295, 2296, 2297, 2310, 2311, 2312, 2341,
        2362, 2373,
      ],
      labels: {
        surface: [1478, 1487, 1474, 1486, 1490, 1473, 1485],
        deep: [1485, 1486, 1489, 1505, 3391, 3349, 3368],
        vessels: [2271, 2287, 2294, 2310, 2272, 2270],
      },
    },
    forearm: {
      name: 'Forearm',
      ko: '아래팔',
      pose: [-237, 999, 6, 510, -0.3, 0.085, 0.625],
      cut: [-236, 1004, 1, 216, 1, 104],
      bones: [3349, 3391, 1476, 3368, 'hand'],
      outer: [1472, 1473, 1474, 1475, 1487, 1489, 1490, 1491, 1492, 1496, 1499, 1502, 1517],
      deep: [1484, 1493, 1494, 1495, 1497, 1498, 1503, 1505, 1516, 1518],
      vessels: [
        2266, 2270, 2271, 2272, 2275, 2283, 2286, 2287, 2288, 2293, 2294, 2295, 2296, 2297, 2310, 2311, 2312, 2341,
      ],
      labels: {
        surface: [1487, 1496, 1473, 1474, 1475, 1492, 1502],
        deep: [1497, 1498, 1503, 1505, 3349, 3391],
        vessels: [2294, 2310, 2272, 2270, 2286, 2266, 2296],
      },
    },
    hand: {
      name: 'Hand & wrist',
      ko: '손과 손목',
      pose: [-273, 811, 53, 352, -0.17, -0.024, 0.74],
      cut: [-268, 837, 49, 212, 1, 70],
      bones: ['hand', 3349, 3391],
      outer: [1466, 1470, 1471, 1473, 1475, 1483, 1491, 1492, 1496, 1497, 1498, 1499, 1502, 1514],
      deep: [1481, 1482, 1484, 1493, 1494, 1495, 1501, 1509, 1510, 1511, 1515],
      vessels: [
        2279, 2281, 2283, 2288, 2289, 2290, 2294, 2296, 2300, 2301, 2310, 2312, 2342, 2343, 2344, 2345, 2349, 2350,
        2351, 2353, 2354, 2355, 2356, 2357, 2358, 2359, 2360, 2363, 2364, 2365, 2366, 2367, 2368, 2369, 2370,
      ],
      labels: {
        surface: [1483, 1466, 1471, 1497, 1498, 1510, 1470],
        deep: [1481, 1482, 1501, 1509, 1510, 1511, 1515],
        vessels: [2300, 2279, 2294, 2310, 2344, 2281, 2301],
      },
    },
    hip: {
      name: 'Hip',
      ko: '엉덩관절',
      pose: [-103, 874, -16, 520, -2.45, 0.139, 0.96],
      cut: [-98, 884, -33, 452, 1, 110],
      bones: [3152, 3365, 3393],
      outer: [1418, 1419, 1423, 1434, 1438, 1395, 1435, 1436],
      deep: [1416, 1417, 1420, 1422, 1425, 1426, 1428, 1432, 1427],
      vessels: [2057, 2135, 2143, 2144, 2145, 2158, 2201, 2202, 3606, 3616],
      labels: {
        surface: [1418, 1419, 1438, 1423, 1395, 1436],
        deep: [1420, 1428, 1417, 1416, 1432, 3365, 3152],
        vessels: [3616, 3606, 2143, 2144, 2158],
      },
    },
    thigh: {
      name: 'Thigh',
      ko: '허벅지',
      pose: [-96, 689, 2, 819, -0.29, 0.039, 0.58],
      cut: [-94, 667, 10, 330, 1, 186],
      bones: [3365, 3381, 3152, 3387, 3366],
      outer: [1395, 1402, 1421, 1423, 1433, 1434, 1436, 1438, 1442, 1443],
      deep: [1401, 1403, 1404, 1427, 1435, 1441, 1444],
      vessels: [2057, 2135, 2137, 2143, 2144, 2145, 2158, 2170, 2171, 2201, 2202],
      labels: {
        surface: [1433, 1442, 1443, 1434, 1402, 1395, 1436],
        deep: [1441, 1401, 1403, 1435, 1444, 3365],
        vessels: [2143, 2144, 2145, 2135, 2158, 2057],
      },
    },
    knee: {
      name: 'Knee',
      ko: '무릎',
      pose: [-79, 464, -13, 387, -0.51, 0.091, 0.796],
      cut: [-80, 471, -15, 278, 1, 80],
      bones: [3365, 3366, 3381, 3387],
      outer: [1394, 1395, 1397, 1421, 1423, 1429, 1433, 1434, 1436, 1442, 1443],
      deep: [1430, 1435, 1437, 1439, 1441, 1444],
      vessels: [
        2130, 2131, 2132, 2137, 2143, 2144, 2145, 2150, 2151, 2152, 2153, 2162, 2166, 2167, 2170, 2171, 2172, 2173,
        2176, 2181, 2182, 2200,
      ],
      labels: {
        surface: [3381, 1442, 1443, 1423, 1433, 3387, 1397],
        deep: [3365, 3381, 3387, 3366, 1430, 1435],
        vessels: [2170, 2171, 2162, 2166, 2150, 2152, 2172],
      },
    },
    calf: {
      name: 'Lower leg',
      ko: '종아리',
      pose: [-82, 265, -11, 674, -2.75, 0.032, 0.55],
      cut: [-81, 268, -13, 242, 1, 141],
      bones: [3366, 3387, 1392, 3365, 3381, 'foot'],
      outer: [1394, 1397, 1410, 1406, 1439],
      deep: [1405, 1408, 1409, 1411, 1414, 1415, 1429, 1430, 1437, 1440],
      vessels: [2130, 2132, 2145, 2170, 2171, 2172, 2173, 2176, 2193, 2194, 2200],
      labels: {
        surface: [1394, 1397, 1437, 1405, 1410, 1439],
        deep: [1437, 1405, 1409, 1414, 1415, 1440, 1429],
        vessels: [2172, 2130, 2173, 2145, 2176, 2170, 2200],
      },
    },
    ankle: {
      name: 'Ankle',
      ko: '발목',
      pose: [-87, 86, -10, 336, -1.27, 0.16, 0.978],
      cut: [-82, 87, -13, 229, 1, 63],
      bones: [3366, 3387, 1392, 'foot'],
      outer: [1406, 1408, 1410, 1411, 1437, 1439],
      deep: [1405, 1409, 1414, 1415, 1424, 1440],
      vessels: [2055, 2129, 2130, 2132, 2136, 2145, 2159, 2164, 2169, 2172, 2173, 2176, 2179, 2193, 2194, 2200],
      labels: {
        surface: [1405, 1439, 1406, 1410, 3366, 3385, 3360],
        deep: [1405, 1409, 1440, 1415, 3385, 3360],
        vessels: [2130, 2172, 2173, 2145, 2055, 2176],
      },
    },
    foot: {
      name: 'Foot',
      ko: '발',
      pose: [-90, 37, 52, 436, -0.38, -1.19, 0.702],
      cut: [-89, 38, 62, 245, 2, 78],
      bones: ['foot'],
      outer: [1390, 1400, 1406, 1407, 1408, 1409, 1410, 1411, 1413, 1414, 1415, 1424, 1439, 1440],
      deep: [1383, 1384, 1385, 1386, 1387, 1388, 1389, 1391, 1393, 1396, 1398, 1399, 1412, 1445],
      vessels: [2055, 2129, 2130, 2132, 2136, 2159, 2164, 2169, 2172, 2173, 2179],
      labels: {
        surface: [1400, 1390, 1413, 1414, 1415, 3360],
        deep: [1398, 1445, 1412, 1393, 1385, 1386, 1391],
        vessels: [2159, 2164, 2169, 2055, 2136, 2129],
      },
    },
  };
  const muscleViews = new Map();
  const muscleStudy = (key) => muscleViews.get(key);
  const muscleKey = (area, left, mode) => 'limb_' + area + '_' + (left ? 'l' : 'r') + '_' + mode;
  function muscleId(n, left) {
    if (!left || [3153, 3178, 3290, 3393].includes(n)) return 'FJ' + n;
    if (n < 1600) return 'FJ' + n + 'M';
    return oppositeSide[n] ? 'FJ' + oppositeSide[n] : null;
  }
  function registerMuscleStudies() {
    const groupsById = new Map(REF_INDEX.map((row) => [row[0], row[3]]));
    for (const [area, region] of Object.entries(muscleAreas)) {
      const bones = region.bones.flatMap((n) => muscleBeds[n] || n);
      for (const left of [false, true]) {
        const idsFor = (numbers) => numbers.map((n) => muscleId(n, left)).filter(Boolean);
        const name = (left ? 'Left ' : 'Right ') + region.name.toLowerCase(),
          ko = (left ? '왼쪽 ' : '오른쪽 ') + region.ko;
        for (const mode of ['surface', 'deep', 'vessels']) {
          const tissue =
            mode === 'vessels' ? region.vessels : mode === 'deep' ? region.deep : region.deep.concat(region.outer);
          const ids = idsFor(bones.concat(tissue));
          const labels = idsFor(region.labels[mode]);
          const set = new Set(ids),
            groups = [...new Set(ids.map((id) => groupsById.get(id)))];
          const key = muscleKey(area, left, mode);
          const study = {
            key,
            area,
            name,
            caption: name,
            ko,
            left,
            mode,
            groups,
            ids,
            labels,
            include: (p) => set.has(p.key),
          };
          muscleViews.set(key, study);
          GROUPS[key] = groups;
        }
      }
    }
  }
  registerMuscleStudies();
  // Each region is a window on the full-length bones, muscles and vessels.
  // Sweeps are local to the joint, including when an entire femur is visible.
  function muscleThickness(area) {
    return ['foot', 'ankle', 'hand'].includes(area)
      ? 0.01
      : ['chest', 'hip', 'scapula', 'thigh'].includes(area)
        ? 0.024
        : 0.016;
  }
  function muscleBounds(key) {
    const study = muscleStudy(key);
    const [x, y, z, radius, axis, span] = muscleAreas[study.area].cut;
    const center = [(study.left ? -x : x) / 1000, y / 1000, z / 1000];
    const half = center.map((_, i) => (i === axis ? span : radius * 0.241) / 1000);
    return { center, min: center.map((v, i) => v - half[i]), max: center.map((v, i) => v + half[i]) };
  }
  function muscleView(key, aspect = 1, section = false, depth = 0.5, flip = false, axis) {
    const study = muscleStudy(key);
    const { pose, cut } = muscleAreas[study.area];
    const side = study.left ? -1 : 1;
    const [x, y, z, radius, yaw, pitch, fit] = pose;
    if (section) {
      const { min, max, center } = muscleBounds(key);
      const d = axis ?? cut[4],
        q = flip ? -1 : 1;
      center[d] = min[d] + depth * (max[d] - min[d]);
      const framed =
        d === cut[4] ? cut[3] / 1000 / Math.min(1, aspect / 1.13) : radius / 1000 / Math.min(1, aspect / 0.88);
      return {
        target: center,
        radius: framed,
        yaw: d === 0 ? (q * Math.PI) / 2 : d === 2 && flip ? Math.PI : 0,
        pitch: d === 1 ? (q * Math.PI) / 2 : 0,
        fovDeg: 36,
      };
    }
    return {
      target: [(side * x) / 1000, y / 1000, z / 1000],
      radius: radius / 1000 / Math.min(1, aspect / fit),
      yaw: side * yaw,
      pitch,
      fovDeg: 36,
    };
  }
  function muscleRoute(id) {
    const match =
      /^(?:(left|right)-)?(rotator-cuff|upper-arm|lower-leg|chest-wall|[a-z]+)(?:-(deep|vessels|section))?$/.exec(
        id,
      );
    if (!match) return null;
    const [, side, name, mode] = match;
    const area =
      { 'rotator-cuff': 'shoulder', 'upper-arm': 'upper', 'lower-leg': 'calf', 'chest-wall': 'chest' }[name] ||
      name;
    if (!Object.hasOwn(muscleAreas, area)) return null;
    return { area, left: side === 'left', mode: mode || (name === 'rotator-cuff' ? 'deep' : 'surface') };
  }
  function muscleMatch(query) {
    const q = query.trim().toLowerCase().replace(/\s+/g, '-');
    const route = muscleRoute(q);
    if (route && route.mode !== 'section') return muscleStudy(muscleKey(route.area, route.left, route.mode));
    const left = /^(왼쪽|좌측|left)-?/.test(q);
    const bare = q.replace(/^(왼쪽|좌측|오른쪽|우측|right|left)-?/, '').replaceAll('-', '');
    if (bare === '회전근개' || bare === '돌림근띠' || bare === 'rotatorcuff')
      return muscleStudy(muscleKey('shoulder', left, 'deep'));
    const aliases = {
      견관절: 'shoulder',
      어깨관절: 'shoulder',
      견갑골주위: 'scapula',
      상완: 'upper',
      전완: 'forearm',
      손: 'hand',
      손목: 'hand',
      고관절: 'hip',
      대퇴: 'thigh',
      발: 'foot',
      하퇴: 'calf',
      wrist: 'hand',
      palm: 'hand',
    };
    const area = Object.hasOwn(aliases, bare)
      ? aliases[bare]
      : Object.keys(muscleAreas).find((k) => {
          const row = muscleAreas[k];
          return row.ko.replaceAll(' ', '') === bare || row.name.toLowerCase().replaceAll(' ', '') === bare;
        });
    return area && muscleStudy(muscleKey(area, left, 'surface'));
  }

  // These camera targets and label anchors refer to the illustrated tissue
  // block, in micrometers. They never refer to the whole-body skin surface.
  const skinDetails = new Map();
  function registerSkinView(id, en, ko, caption, short, notes, guide, view, span, points, axis = null) {
    const [x, y, z, distance, yaw, pitch] = view;
    const meters = (v) => v / 1e6;
    const target = [x, y, z].map(meters);
    const key = 'skin-' + id;
    const pose = { target, radius: meters(distance), yaw, pitch, fovDeg: 35 };
    const bounds = {
      min: target.map((v, i) => v - meters(span[i])),
      max: target.map((v, i) => v + meters(span[i])),
    };
    const labels = points.map(([part, side, ...position]) => [
      'skin-' + part,
      'skin-' + part,
      side,
      position.map(meters),
    ]);
    skinDetails.set(key, { key, name: en, ko, caption, short, notes, guide, pose, bounds, labels, axis });
  }
  registerSkinView(
    'barrier',
    'Epidermal layers',
    '표피의 세포층',
    'Barrier',
    '표피층',
    'Follow the wavy lower edge of the epidermis. Cells flatten as they approach the outer barrier. The capillary loops stay below the epidermis.',
    '표피 아래쪽의 굴곡을 따라 기저층이 이어집니다. 표면에 가까울수록 세포가 납작해지고, 모세혈관 고리는 표피 아래에 머무릅니다.',
    [1519, 1156, 390, 869, 0.012, 0.066],
    [247, 167, 116],
    [
      ['epidermis', -1, 1410, 1182, 400],
      ['ending', 1, 1581, 1180, 410],
      ['arteriole', -1, 1390, 1075, 411],
    ],
  );
  registerSkinView(
    'capillaries',
    'Dermal papillae',
    '진피유두와 모세혈관',
    'Capillaries',
    '진피유두',
    'Red and blue trace the two sides of each capillary loop. Fine yellow sensory fibers extend up through the dermis.',
    '진피유두를 따라 올라갔다 내려오는 모세혈관 고리의 양쪽을 빨강과 파랑으로 구분했습니다. 노란 가닥은 감각 신경입니다.',
    [1510, 855, 375, 2160, -0.08, 0.1],
    [616, 459, 200],
    [
      ['arteriole', -1, 1210, 952, 408],
      ['venule', 1, 1751, 651, 425],
      ['ending', 1, 1598, 993, 408],
      ['dermis', -1, 1327, 443, 375],
    ],
  );
  registerSkinView(
    'sebum',
    'Sebaceous gland & arrector pili',
    '피지샘과 입모근',
    'Oil gland',
    '피지샘',
    'The lobules beside the follicle release sebum into it. The red band is the small muscle that pulls the hair upright when it contracts.',
    '모낭 옆에 모여 있는 피지샘 소엽은 모낭으로 피지를 내보냅니다. 비스듬한 붉은 띠는 수축하면 털을 세우는 입모근입니다.',
    [-933, 738, 378, 2400, 0.33, 0.125],
    [500, 466, 290],
    [
      ['sebaceous', 1, -781, 787, 568],
      ['pili', -1, -1350, 693, 470],
      ['follicle', -1, -921, 336, 492],
      ['shaft', 1, -1123, 1096, 453],
    ],
  );
  registerSkinView(
    'root',
    'Hair root in section',
    '모근 가로 단면',
    'Hair root',
    '모근 단면',
    'The shaft sits inside two root sheaths. The cut illustrates a medulla, a surrounding cortex and a thin outer cuticle. Some hairs lack a medulla.',
    '안팎 두 겹의 모근초가 모발을 감쌉니다. 모발 단면에는 중심의 수질과 이를 둘러싼 피질, 가장 바깥의 얇은 큐티클을 표시했습니다. 수질이 없는 모발도 있습니다.',
    [-914, 419, 455, 773, 0.099, 1.205],
    [148, 174, 122],
    [
      ['follicle', -1, -1022, 419, 440],
      ['shaft', 1, -890, 419, 454],
    ],
    1,
  );
  registerSkinView(
    'bulb',
    'Hair bulb & dermal papilla',
    '모구와 모유두',
    'Hair bulb',
    '모유두',
    'At the base of the follicle, small vessels enter the dermal papilla. The surrounding matrix produces cells that form the hair.',
    '모낭 아래쪽의 모구 안으로 모유두가 돌출되어 있습니다. 작은 혈관이 모유두에 분포하고 주변의 모모세포가 모발을 만듭니다.',
    [-634, -899, 489, 1012, -0.09, 0.03],
    [225, 246, 132],
    [
      ['follicle', -1, -780, -856, 524],
      ['arteriole', 1, -584, -931, 550],
      ['venule', -1, -673, -980, 559],
      ['shaft', 1, -625, -757, 516],
    ],
  );
  registerSkinView(
    'cuticle',
    'Hair cuticle',
    '모발의 큐티클',
    'Cuticle',
    '큐티클',
    'The outermost layer of the shaft is made of overlapping cells. The raised edges illustrate their shingle-like arrangement.',
    '모발의 가장 바깥층은 납작한 세포가 기와처럼 겹친 구조입니다. 겹치는 방향이 보이도록 세포 가장자리의 높이 차를 강조했습니다.',
    [-1326, 1622, 408, 897, -0.21, 0.041],
    [118, 230, 97],
    [
      ['shaft', -1, -1340, 1677, 447],
      ['epidermis', 1, -1177, 1298, 214],
    ],
  );
  registerSkinView(
    'duct',
    'Eccrine sweat duct',
    '에크린 땀샘의 도관',
    'Sweat duct',
    '땀샘 도관',
    'Trace the pale duct from the coiled gland up to the pore. The last stretch spirals through the epidermis.',
    '아래쪽에 감겨 있는 분비부에서 피부 표면의 땀구멍까지 밝은 도관을 따라가 보세요. 표피에 이르면 나선 모양으로 휘어집니다.',
    [767, 480, 424, 3515, 0.146, 0.154],
    [448, 809, 268],
    [
      ['sweat', -1, 502, 1034, 440],
      ['epidermis', 1, 1047, 1176, 365],
      ['arteriole', 1, 1221, 22, 424],
      ['dermis', -1, 508, 211, 370],
    ],
  );
  registerSkinView(
    'coil',
    'Secretory coil',
    '땀샘의 분비부',
    'Sweat coil',
    '분비부',
    'The secretory part of an eccrine gland is a single tightly coiled tube. Rotate the model to follow it into the paler duct.',
    '에크린 땀샘의 분비부는 하나의 관이 여러 번 감긴 구조입니다. 모형을 돌리며 색이 연한 도관으로 이어지는 지점을 찾아보세요.',
    [952, -43, 603, 1380, -0.16, 0.15],
    [257, 258, 157],
    [
      ['sweat', 1, 1112, 106, 615],
      ['arteriole', -1, 719, -289, 445],
      ['venule', 1, 1156, -372, 438],
    ],
  );
  registerSkinView(
    'coil-section',
    'Sweat gland in section',
    '땀샘의 관벽과 내강',
    'Coil section',
    '땀샘 단면',
    'The openings are cross sections of one winding tube. Move the cutting plane to see how neighboring profiles merge and separate.',
    '하나의 관이 절단면을 여러 번 지나서 구멍이 여럿 보입니다. 단면 깊이를 바꾸며 이웃한 고리가 이어졌다 나뉘는 모습을 살펴보세요.',
    [961, -48, 579, 1310, 0.021, 0.079],
    [264, 245, 155],
    [
      ['sweat', -1, 779, 82, 579],
      ['arteriole', 1, 1152, -266, 430],
    ],
    2,
  );
  registerSkinView(
    'vessels',
    'Deep dermal vessels',
    '진피 깊은 곳의 혈관',
    'Vessels',
    '혈관벽',
    'Compare the two exposed vessel ends. The arteriole has a thicker muscular wall than the nearby venule. The colors indicate the type of vessel.',
    '노출된 두 혈관의 끝을 비교해 보세요. 빨간 세동맥의 근육층은 이웃한 파란 세정맥보다 두껍습니다. 색은 혈관의 종류를 구분합니다.',
    [2406, -416, 442, 991, 1.18, 0.129],
    [338, 153, 130],
    [
      ['arteriole', -1, 2439, -324, 459],
      ['venule', 1, 2439, -467, 471],
    ],
  );
  registerSkinView(
    'pressure',
    'Lamellar corpuscle',
    '파치니소체의 겹막',
    'Pressure',
    '파치니소체',
    'The yellow sensory fiber enters a capsule of concentric layers. This receptor responds to vibration and rapid changes in pressure.',
    '여러 겹의 막이 노란 감각 신경의 끝을 감쌉니다. 이 층판소체는 진동과 빠르게 변하는 압력에 반응합니다.',
    [1875, -879, 478, 1718, 0.22, 0.04],
    [270, 331, 154],
    [
      ['receptor', 1, 1980, -823, 531],
      ['ending', -1, 1614, -906, 573],
      ['subcutis', 1, 2158, -1045, 417],
    ],
  );
  registerSkinView(
    'lobules',
    'Subcutaneous fat',
    '피하조직의 지방 소엽',
    'Fat lobules',
    '지방 소엽',
    'Below the dermis, small groups of fat cells form lobules. Connective tissue separates them and provides routes for nerves and blood vessels.',
    '진피 아래에 모여 있는 지방세포가 소엽을 이룹니다. 소엽 사이를 나누는 결합 조직을 따라 신경과 혈관이 지나갑니다.',
    [46, -926, 386, 2026, 0.11, 0.232],
    [597, 456, 273],
    [
      ['subcutis', 1, 423, -966, 414],
      ['ending', -1, -172, -589, 499],
      ['venule', 1, 318, -444, 458],
    ],
  );

  function skinDetail(key) {
    return skinDetails.get(key);
  }
  function skinView(key, w = 1) {
    const { pose } = skinDetail(key);
    return { ...pose, target: pose.target.slice(), radius: pose.radius / Math.max(0.1, Math.min(1, w)) };
  }
  // The release divides the folded bowel into individual closed pieces.
  // Use the six FMA memberships, never their OBJ order, for regional views.
  const jejunum = new Set(['FMA16981', 'FMA16982', 'FMA16983']);
  const ileum = new Set(['FMA14964', 'FMA14965', 'FMA14966']);
  const loops = (p) => jejunum.has(p.fma) || ileum.has(p.fma);
  const colonKeys = [2565, 2566, 2567, 2571, 2572, 2599];
  const bands = [2568, 2569, 2570];
  const jaws = [3269, 3273, 3375, 3379, 3289];
  const glands = [2765, 2766, 2767, 2768];
  const upper = [2563, 2564, 2573];
  const gastricBranches = [3499, 3500, 3501, 3502, 3594, 3595, 3596, 3597];
  const splanchnic = [3421, 3078, 3432, 3544, 3641, 3082];
  const pancreaticBranches = [3401, 3409, 3419, 3430, 3433, 3444, 3446, 3545, 3546, 3557, 3646, 3655];
  const mesentericBranches = [
    3399, 3400, 3410, 3414, 3415, 3428, 3429, 3437, 3438, 3439, 3440, 3442, 3443, 3494, 3495, 3542, 3543, 3590,
    3591, 3638, 3639, 3644, 3647, 3656, 3657,
  ];
  const gutModes = {};
  const gutViews = new Map();
  function addGutView(mode, name, ko, frame, ids, labels, options = {}) {
    const key = 'gut_' + mode;
    const members = new Set(ids.map((n) => 'FJ' + n));
    const context = new Set((options.guide || []).map((n) => 'FJ' + n));
    const include = (p) => members.has(p.key) || !!options.extra?.(p);
    const groups = ['digestive', ...(options.groups || [])];
    const study = {
      key,
      mode,
      name,
      caption: name,
      ko,
      frame,
      include,
      groups,
      labels: labels.map((n) => 'FJ' + n),
      guide: context.size ? (p) => context.has(p.key) : null,
    };
    gutViews.set(key, study);
    gutModes[mode] = study;
    GROUPS[key] = groups;
  }
  // Camera targets and distances are authored in millimetres. The last
  // number is the width-to-height ratio at which horizontal fitting starts.
  addGutView(
    'tract',
    'Digestive tract',
    '소화관',
    [0, 1043, 24, 733, -0.192, 0.115, 0.74],
    [...upper, ...colonKeys, ...bands, 2629],
    [2564, 2566, 2567, 2572, 2565, 2571, 2573, 2563, 2606, 2599],
    { extra: loops },
  );
  addGutView(
    'abdomen',
    'Abdominal organs',
    '복부 장기',
    [0, 1053, 24, 756, -0.192, 0.115, 0.784],
    [...upper, ...colonKeys, ...bands, 2629, 2817],
    [2564, 2817, 2566, 2567, 2572, 2819, 2822, 2561, 2573],
    { extra: (p) => loops(p) || p.group === 'liver' || p.group === 'spleen', groups: ['liver', 'bile', 'spleen'] },
  );
  addGutView(
    'mouth',
    'Teeth & gums',
    '치아와 잇몸',
    [-1, 1544, 59, 184, 0.498, 0.084, 1.075],
    [1252, 1253, 2761, ...jaws],
    [1252, 1253, 1281, 1266, 1259, 1271, 1275, 1254],
    { extra: (p) => !!toothCode(p.key), groups: ['skull'] },
  );
  addGutView(
    'tongue',
    'Tongue & salivary glands',
    '혀와 침샘',
    [0, 1523, 51, 126, 0.425, 1.074, 0.95],
    [2761, ...glands],
    [2761, 2765, 2767, 2766, 2768],
  );
  addGutView(
    'oral',
    'Oral cavity',
    '구강',
    [0, 1548, 54, 202, 1.39, 0.054, 0.967],
    [1252, 1253, 2761, 2814, ...glands, ...jaws],
    [2814, 2761, 3289, 3375, 1252, 1253, 2767, 2765],
    { extra: (p) => !!toothCode(p.key), groups: ['skull'] },
  );
  addGutView('stomach', 'Stomach', '위', [32, 1173, 51, 268, -0.225, 0.149, 1.06], [2564], [2564]);
  addGutView(
    'upper',
    'Esophagus to duodenum',
    '식도에서 십이지장까지',
    [19, 1264, 27, 741, -0.226, 0.097, 0.6],
    upper,
    [2563, 2564, 2573],
  );
  addGutView(
    'gastric',
    'Gastric vessels',
    '위 혈관',
    [35, 1170, 45, 279, -0.289, 0.235, 1.08],
    [...gastricBranches, ...splanchnic],
    [3499, 3596, 3501, 3500, 3595, 3502, 3594, 3597, 3421, 3544, 3641],
    { groups: ['arteries', 'veins', 'hepatic arteries', 'portal'], guide: [2564] },
  );
  addGutView(
    'small',
    'Small intestine',
    '소장',
    [7, 1023, 54, 499, -0.206, 0.102, 0.84],
    [2573, 2599],
    [2573, 2599, 2606, 2627, 2611, 2576, 2590, 2594, 2628],
    { extra: loops },
  );
  addGutView(
    'jejunum',
    'Jejunum',
    '공장',
    [10, 1043, 60, 271, -0.116, 0.288, 1.34],
    [],
    [2606, 2627, 2628, 2611, 2616, 2620],
    { extra: (p) => jejunum.has(p.fma) },
  );
  addGutView(
    'ileum',
    'Ileum',
    '회장',
    [10, 959, 55, 321, 0.186, 0.15, 1.09],
    [],
    [2574, 2585, 2578, 2584, 2594, 2598],
    { extra: (p) => ileum.has(p.fma) },
  );
  addGutView(
    'colon',
    'Large intestine',
    '대장',
    [1, 995, 25, 568, 0.285, 0.078, 0.82],
    [...colonKeys, ...bands],
    [2566, 2567, 2572, 2571, 2565, 2599, 2568, 2569, 2570],
  );
  addGutView(
    'bands',
    'Taeniae coli',
    '결장띠',
    [3, 1030, 42, 439, -0.313, 0.232, 1.02],
    bands,
    [2568, 2570, 2569],
    { guide: [2566, 2567, 2572] },
  );
  addGutView(
    'mesentery',
    'Mesenteries',
    '장간막',
    [1, 1021, 40, 453, 0.267, 0.23, 0.91],
    [3396, 3397, 3398, 2565],
    [3396, 3397, 3398, 2565],
  );
  addGutView(
    'mesenteric',
    'Mesenteric vessels',
    '장간막 혈관',
    [1, 1023, 15, 478, -0.13, 0.132, 0.84],
    mesentericBranches,
    [3644, 3647, 3442, 3443, 3437, 3438, 3494, 3590, 3410, 3543, 3656],
    { groups: ['arteries', 'veins'], guide: [3396, 3397, 3398] },
  );
  addGutView(
    'pancreas',
    'Pancreas & duodenum',
    '췌장과 십이지장',
    [1, 1118, 37, 243, -0.233, 0.363, 1.19],
    [2629, 2573],
    [2629, 2573],
  );
  addGutView(
    'ducts',
    'Pancreatic ducts',
    '췌관',
    [4, 1125, 34, 228, -0.096, 0.187, 1.222],
    [2630, 3079, 3080],
    [2630, 3079, 3080],
    { groups: ['bile'], guide: [2629, 2573] },
  );
  addGutView(
    'pancreatic',
    'Pancreatic vessels',
    '췌장 혈관',
    [1, 1126, 32, 244, -0.169, 0.281, 1.172],
    [...splanchnic, ...pancreaticBranches],
    [3544, 3641, 3419, 3401, 3409, 3433, 3545, 3557, 3646],
    { groups: ['arteries', 'veins', 'hepatic arteries', 'portal'], guide: [2629, 2573] },
  );
  const gutStudy = (key) => gutViews.get(key) || null;
  function gutView(key, aspect = 1) {
    const [x, y, z, r, yaw, pitch, fit] = gutStudy(key).frame;
    return {
      target: [x * 0.001, y * 0.001, z * 0.001],
      radius: (r * 0.001) / Math.min(1, aspect / fit),
      yaw,
      pitch,
      fovDeg: 36,
    };
  }

  // BodyParts3D 4.0 left eye. Keep the selected element, the iris aperture
  // and the visible cut at the same scale across views.
  const globeKeys = [1282, 1285, 1286, 1287, 1289, 1297, 1305, 1316, 1317, 1320, 1331];
  const globeGroups = ['eyeball', 'cornea', 'aqueous', 'ocular attachments'];
  const ocularViews = {
    eye_globe: {
      name: 'Left eye',
      ko: '왼쪽 눈',
      groups: globeGroups,
      keys: globeKeys,
      landmarks: ['FJ1297', 'FJ1317', 'FJ1289', 'FJ1305'],
    },
    eye_retina: {
      name: 'Retina',
      ko: '망막',
      groups: ['eyeball'],
      keys: [1285, 1316, 1317],
      landmarks: ['FJ1316', 'FJ1285', 'FJ1317'],
    },
    eye_optics: {
      name: 'Front of the eye',
      ko: '눈의 앞쪽 구조',
      groups: ['cornea', 'eyeball', 'ocular attachments'],
      keys: [1289, 1297, 1305, 1320, 1287],
      landmarks: ['FJ1289', 'FJ1297', 'FJ1305', 'FJ1320', 'FJ1287'],
    },
    eye_muscles: {
      name: 'Eye muscles',
      ko: '눈 근육',
      groups: [...globeGroups, 'muscle', 'nerves'],
      keys: [...globeKeys, 1284, 1291, 1292, 1294, 1295, 1304, 1306, 1308, 1313, 1322, 1323, 1329],
      landmarks: ['FJ1313', 'FJ1304', 'FJ1323', 'FJ1295', 'FJ1308', 'FJ1294', 'FJ1322', 'FJ1306', 'FJ1297'],
    },
  };
  const sectionLandmarks = ['FJ1289', 'FJ1305', 'FJ1316', 'FJ1331', 'FJ1297', 'FJ1285', 'FJ1317', 'FJ1282'];
  for (const [key, study] of Object.entries(ocularViews)) {
    const keys = new Set(study.keys.map((n) => 'FJ' + n));
    study.key = key;
    study.caption = study.name;
    study.include = (part) => keys.has(part.key);
    GROUPS[key] = study.groups;
  }
  const eyeStudy = (key) => (Object.hasOwn(ocularViews, key) ? ocularViews[key] : null);
  const eyeLandmarks = (key, cut) => (cut && key === 'eye_globe' ? sectionLandmarks : eyeStudy(key).landmarks);

  // One representative route through the upper body return and the heart.
  // Every stop highlights original surface or cavity IDs, never inferred flow,
  // chamber pressures or oxygen saturations. The learner sets the pace.
  const heartPath = [
    [
      [3645],
      'Superior vena cava',
      '상대정맥',
      'Blood from the upper body enters the right atrium through this large vein.',
      '상반신에서 돌아온 혈액이 상대정맥을 통해 우심방으로 들어갑니다.',
      -0.26,
      0.075,
    ],
    [
      [2424],
      'Right atrium',
      '우심방',
      'The right atrium receives blood from the body. The highlight shows the space inside the chamber.',
      '온몸에서 돌아온 혈액이 우심방에 모입니다. 색으로 표시한 곳은 심방 안의 공간입니다.',
      -0.65,
      0.03,
    ],
    [
      [2421, 2433, 2436],
      'Tricuspid valve',
      '삼첨판',
      'As the right ventricle fills, blood passes between three leaflets. They close when it contracts.',
      '우심실이 이완하면 세 판막엽 사이로 혈액이 들어갑니다. 우심실이 수축할 때 삼첨판이 닫힙니다.',
      -1.78,
      0.24,
    ],
    [
      [2423],
      'Right ventricle',
      '우심실',
      'The right ventricle contracts to pump blood toward the lungs.',
      '우심실이 수축하면서 혈액을 폐 쪽으로 밀어냅니다.',
      -0.21,
      -0.1,
    ],
    [
      [2417, 2427, 2434],
      'Pulmonary valve',
      '폐동맥판',
      'Blood leaves the right ventricle through the pulmonary valve. The valve then prevents backflow.',
      '혈액이 폐동맥판을 지나 우심실에서 나갑니다. 이후 판막이 닫혀 역류를 막습니다.',
      1.03,
      1.23,
    ],
    [
      [2966, 2924, 3019],
      'Pulmonary arteries',
      '폐동맥',
      'The pulmonary trunk divides into left and right arteries. Blood travels to the lungs, where it takes up oxygen.',
      '폐동맥줄기가 좌우로 나뉩니다. 양쪽 폐로 간 혈액은 폐포 주변의 모세혈관에서 산소를 받습니다.',
      0.31,
      0.24,
    ],
    [
      [2925, 2933, 2944, 2950, 2955, 3020, 3040],
      'Pulmonary veins',
      '폐정맥',
      'After gas exchange in the lungs, oxygen-rich blood returns through the pulmonary veins at the back of the heart.',
      '폐에서 산소를 받은 혈액이 심장 뒤쪽의 폐정맥을 통해 좌심방으로 돌아옵니다.',
      2.9,
      0.17,
    ],
    [
      [2425],
      'Left atrium',
      '좌심방',
      'Blood collects in the left atrium before flowing into the left ventricle.',
      '폐정맥에서 돌아온 혈액이 좌심방에 모인 뒤 좌심실로 흘러갑니다.',
      2.61,
      0.35,
    ],
    [
      [2420, 2432],
      'Mitral valve',
      '승모판',
      'Two leaflets let blood enter the left ventricle. They meet to prevent backflow into the atrium.',
      '두 판막엽 사이로 혈액이 좌심실에 들어갑니다. 판막엽이 맞닿으면 좌심방으로의 역류를 막습니다.',
      -2.29,
      0.28,
    ],
    [
      [2422],
      'Left ventricle',
      '좌심실',
      'The muscular left ventricle contracts and sends blood toward the aorta. The highlight marks its cavity.',
      '두꺼운 근육벽을 가진 좌심실이 수축해 혈액을 대동맥 쪽으로 보냅니다. 색으로 표시한 곳은 심실 안의 공간입니다.',
      2.27,
      -0.15,
    ],
    [
      [2426, 2431, 2435],
      'Aortic valve',
      '대동맥판',
      'The aortic valve opens as the left ventricle ejects blood. It closes as the ventricle relaxes.',
      '좌심실에서 혈액이 나올 때 대동맥판이 열립니다. 좌심실이 이완하면 판막이 닫힙니다.',
      -1.26,
      0.99,
    ],
    [
      [3413, 3411],
      'Aorta',
      '대동맥',
      'Blood enters the ascending aorta and arch. The systemic arteries distribute it around the body.',
      '혈액이 상행대동맥과 대동맥궁으로 들어갑니다. 여기에서 갈라지는 동맥을 따라 온몸에 공급됩니다.',
      0.24,
      0.16,
    ],
  ].map(([keys, en, ko, detail, explanation, yaw, pitch], i) => ({
    keys: keys.map((k) => 'FJ' + k),
    en,
    ko,
    detail,
    explanation,
    yaw,
    pitch,
    oxygenated: i >= 6,
  }));
  function createCirculation(ctx) {
    const {
      $,
      ui,
      scene,
      ref,
      shell,
      state,
      saveView,
      setSubFocus,
      setSheet,
      refresh,
      selectComponent,
      framePreset,
      activeCamera,
    } = ctx;
    const bar = $('heart-guide'),
      menu = $('path-list'),
      progress = $('path-progress');
    const current = () => heartPath[ui.flow - 1];
    const name = (step) => (language.ko ? step.ko : step.en);
    const explain = (step) => (language.ko ? step.explanation : step.detail);
    const applicable = () => !!ref && !scene.customMeshes.size;
    function show(index) {
      if (!applicable() || !Number.isInteger(index) || index < 1 || index > heartPath.length) return false;
      if (!current()) {
        saveView();
        setSubFocus('heart', true);
      }
      ctx.closeSearch();
      setSheet(null);
      $('mobile-selection').hidden = true;
      ui.flow = index;
      ui.part = ref.byKey.get(current().keys[0]);
      ui.only = null;
      ui.focus = null;
      ui.where = null;
      ui.hover = null;
      ui.cut = false;
      ui.free = false;
      ui.hideRight = false;
      ui.rotate = false;
      ctx.press($('rotate'), false);
      selectComponent('organ_heart');
      refresh();
      framePreset(activeCamera());
      return true;
    }
    function view(aspect) {
      const { keys, yaw, pitch } = current();
      const bounds = keys.map((key) => ref.byKey.get(key).bounds);
      const isValve = ref.byKey.get(keys[0]).group === 'valves';
      const center = [0.014, 1.329, 0.022];
      const target = center.map((origin, k) => {
        const a = Math.min(...bounds.map((b) => b.min[k]));
        const b = Math.max(...bounds.map((b) => b.max[k]));
        return origin + ((a + b) * 0.5 - origin) * (isValve ? 0.99 : 0.61);
      });
      // Frame the individual cusps in close-up. Wider views show where
      // vessels enter and leave the heart.
      const distance = [0.287, 0.26, 0.146, 0.263, 0.115, 0.347, 0.334, 0.24, 0.145, 0.25, 0.105, 0.3][
        ui.flow - 1
      ];
      return { yaw, pitch, target, radius: distance / Math.min(1, aspect * 1.1), fovDeg: 38 };
    }
    function sync() {
      const step = current();
      bar.hidden = !step;
      shell.classList.toggle('flow-guide', !!step);
      if (!step) return;
      const phase = t(step.oxygenated ? 'Higher oxygen' : 'Lower oxygen');
      const description = explain(step);
      $('path-phase').textContent = phase;
      $('path-number').textContent = ui.flow + ' / ' + heartPath.length;
      $('path-text').textContent = description;
      $('path-back').disabled = ui.flow === 1;
      $('path-forward').disabled = ui.flow === heartPath.length;
      bar.classList.toggle('oxygenated', step.oxygenated);
      for (const [i, record] of heartPath.entries()) {
        const option = menu.options[i];
        option.textContent = name(record);
        const mark = progress.children[i];
        mark.classList.toggle('done', i + 1 <= ui.flow);
        mark.classList.toggle('current', i + 1 === ui.flow);
      }
      menu.value = String(ui.flow);
      $('path-status').textContent =
        ui.flow + ' / ' + heartPath.length + ' · ' + name(step) + ' · ' + phase + '. ' + description;
    }
    function bind() {
      for (const [i, record] of heartPath.entries()) {
        const option = document.createElement('option');
        option.value = String(i + 1);
        option.textContent = name(record);
        menu.append(option);
        const mark = document.createElement('i');
        if (record.oxygenated) mark.className = 'oxygenated';
        progress.append(mark);
      }
      menu.onchange = () => show(Number(menu.value));
      $('path-back').onclick = () => show(ui.flow - 1);
      $('path-forward').onclick = () => show(ui.flow + 1);
      $('path-close').onclick = () => ctx.restoreView();
    }
    function restore(index) {
      if (!applicable() || state.subFocus !== 'heart' || ui.study || ui.cut || ui.only || ui.functional) return;
      if (!Number.isInteger(index) || !heartPath[index - 1] || heartPath[index - 1].keys[0] !== ui.part?.key)
        return;
      ui.flow = index;
    }
    return { show, view, bind, sync, current, restore, name, explain };
  }
  // Thumbnails come from the same bundled geometry as their interactive views.
  const chapters = [
    ['vascular', 'Whole body', 'system-cardiovascular'],
    ['skin', 'Skin & hair', 'system-integumentary'],
    ['skeleton', 'Skeleton', 'system-skeletal'],
    ['skull', 'Skull & teeth', 'skull'],
    ['spine', 'Spine & discs', 'spine'],
    ['muscles', 'Muscles', 'system-muscular'],
    ['heart', 'Heart', 'heart'],
    ['valve', 'Inside the heart', 'heart-section'],
    ['heart-flow', 'Blood flow guide', 'heart-flow'],
    ['brain', 'Brain', 'brain'],
    ['eye', 'Eye', 'eye'],
    ['lungs', 'Lungs', 'lungs'],
    ['respiratory', 'Airways', 'system-respiratory'],
    ['digestion', 'Digestion', 'system-digestive'],
    ['liver', 'Liver', 'liver'],
    ['kidneys', 'Kidneys', 'kidneys'],
    ['kidney-interior', 'Inside the kidney', 'kidney-interior'],
  ];
  function studioChapters(ctx) {
    const {
      $,
      state,
      scene,
      ui,
      ref,
      visit,
      showSkin,
      setScale,
      setSheet,
      saveView,
      selectComponent,
      activeCamera,
      framePreset,
      changeCut,
      refresh,
      syncLayerSlidersUI,
      closeSearch,
      showToast,
      catalog,
    } = ctx;
    const buttons = new Map();
    const gallery = illustratedAtlas(ctx, navigate);
    function current() {
      if (!ref || ui.functional || scene.customMeshes.size) return '';
      if (ui.study) return 'skin';
      if (vesselStudy(ui.only)) return 'vascular';
      if (ui.flow) return 'heart-flow';
      if (state.subFocus === 'heart') return ui.cut ? 'valve' : 'heart';
      if (state.subFocus === 'liver') return 'liver';
      if (renalStudy(ui.only) || ref.byKey.get(ui.only)?.renalStudy) return 'kidney-interior';
      if (abdominalStudy(ui.only)) return 'kidneys';
      if (ui.only === 'organ_lungs' || ref.byKey.get(ui.only)?.lungStudy) return 'lungs';
      if (airwayStudy(ui.only)) return 'respiratory';
      if (gutStudy(ui.only)) return 'digestion';
      if (skullStudy(ui.only)) return 'skull';
      if (spineStudy(ui.only)) return 'spine';
      if (muscleStudy(ui.only)) return 'muscles';
      if (eyeStudy(ui.only)) return 'eye';
      if (brainStudy(ui.only)) return 'brain';
      if (ui.only)
        return (
          {
            tract_digestive: 'digestion',
            organ_kidneys: 'kidneys',
            brain_cortex: 'brain',
            cerebral_arteries: 'brain',
            cerebral_circle: 'brain',
          }[ui.only] || ''
        );
      const layers = scene.targetLayerOpacities;
      if (state.activeScale === 1 && layers.vasculature > 0.7 && !layers.organs) return 'vascular';
      if (state.activeScale === 2) {
        if (layers.muscles === 1 && layers.skeleton < 0.4) return 'muscles';
        if (layers.skeleton === 1 && !layers.muscles) return 'skeleton';
      }
      return '';
    }
    let lastChapter = '';
    function reveal() {
      const b = buttons.get(current());
      const pages = $('dock-pages');
      if (ui.panel !== 'index' || !b || !pages.clientHeight) return;
      const rect = b.getBoundingClientRect(),
        area = pages.getBoundingClientRect();
      if (rect.bottom > area.bottom) pages.scrollTop += rect.bottom - area.bottom + 6;
      else if (rect.top < area.top) pages.scrollTop += rect.top - area.top - 6;
    }
    function sync() {
      const key = current();
      for (const [id, b] of buttons) {
        if (id === key) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
        b.disabled = !!scene.customMeshes.size;
      }
      $('chapters').hidden = !ref || !!scene.customMeshes.size;
      gallery.sync();
      if (key !== lastChapter) {
        reveal();
        lastChapter = key;
      }
    }
    function open(id) {
      if (!ref || scene.customMeshes.size) {
        showToast('Open the reference atlas to explore the illustrated views.');
        return false;
      }
      if (lungRoute(id) || renalStudy(id)) return visit(id);
      if (id === 'digestion') return ctx.gut.change('tract');
      if (id === 'skin') return showSkin();
      if (id === 'skull') return ctx.skull.change('surface');
      if (id === 'spine') return ctx.spine.change('all');
      if (id === 'eye') return ctx.eye.change('globe');
      if (id === 'heart-flow') return ctx.circulation.show(1);
      if (id === 'valve') {
        if (!visit('organ_heart')) return false;
        framePreset(activeCamera(), true);
        changeCut(true);
        refresh();
        return true;
      }
      if (id === 'heart' || id === 'liver' || id === 'brain' || id === 'kidneys' || id === 'lungs') {
        return visit(id === 'brain' ? 'brain_cortex' : 'organ_' + id);
      }
      if (!['vascular', 'skeleton', 'muscles', 'respiratory'].includes(id)) return false;
      saveView();
      closeSearch();
      setSheet(null);
      ui.hideRight = false;
      if (id === 'vascular') {
        setScale(1);
      } else if (id === 'skeleton' || id === 'muscles') {
        setScale(2);
        for (const [k] of STUDIO_LAYERS) scene.setLayerOpacity(k, k === id ? 1 : 0);
        selectComponent(id === 'skeleton' ? 'skeleton_spine' : 'muscle_pectorals');
        syncLayerSlidersUI();
      } else {
        setScale(3, true);
        ui.only = 'airways';
        ui.part = null;
        selectComponent('organ_lungs');
        framePreset(activeCamera());
      }
      refresh();
      return true;
    }
    function route() {
      if (location.hash === '#atlas') return gallery.show();
      gallery.dismiss();
      if (location.hash.startsWith('#atlas/')) return ctx.codes.open(location.hash);
      return navigate(location.hash.slice(1));
    }
    function navigate(id) {
      if (id === 'arteries' || id === 'veins') return open('vascular') && ctx.vessels.change(id);
      if (id.endsWith('-vessels') && Object.hasOwn(vascularRegions, id.slice(0, -8))) {
        if (!open('vascular')) return false;
        return ctx.vessels.frame(id.slice(0, -8));
      }
      const region = muscleRoute(id);
      if (region) return ctx.muscles.change(region.area, region.mode, region.left);
      if (cardiacStudy(id)) return ctx.cardiac.change(id);
      if (brainStudy(id)) return ctx.changeBrain(id);
      if (skinDetail(id)) return showSkin(id);
      if (id === 'skin-section') return showSkin();
      if (id === 'skin-split' || id === 'skin-inside') return showSkin(null, false, id.slice(5));
      if (lungRoute(id) || renalStudy(id)) return visit(id);
      const digestive = {
        'oral-cavity': 'oral',
        'teeth-gums': 'mouth',
        tongue: 'tongue',
        'abdominal-organs': 'abdomen',
        'upper-digestive': 'upper',
        stomach: 'stomach',
        'stomach-section': 'section',
        'gastric-vessels': 'gastric',
        'small-bowel': 'small',
        jejunum: 'jejunum',
        ileum: 'ileum',
        colon: 'colon',
        taeniae: 'bands',
        mesentery: 'mesentery',
        'mesenteric-vessels': 'mesenteric',
        pancreas: 'pancreas',
        'pancreas-ducts': 'ducts',
        'pancreas-vessels': 'pancreatic',
      };
      if (Object.hasOwn(digestive, id)) return ctx.gut.change(digestive[id]);
      const path = id.replace(/-(section|split)$/, '');
      if (spineRoutes.has(path))
        return ctx.spine.change(spineRoutes.get(path), id === path ? 'surface' : id.slice(path.length + 1));
      const skullRoutes = {
        'skull-base': 'base',
        'skull-split': 'split',
        dentition: 'teeth',
        'upper-teeth': 'upper',
        'lower-teeth': 'lower',
      };
      if (Object.hasOwn(skullRoutes, id)) return ctx.skull.change(skullRoutes[id]);
      if (/^tooth-[1-4][1-7]$/.test(id)) return ctx.skull.change('teeth', Number(id.slice(6)));
      if (id.startsWith('eye-')) return ctx.eye.change(id.slice(4));
      const airway = {
        'pulmonary-vessels': 'pulmonary_vessels',
        'pulmonary-arteries': 'pulmonary_arteries',
        'pulmonary-veins': 'pulmonary_veins',
        larynx: 'larynx',
        'vocal-folds': 'vocal_folds',
      };
      if (Object.hasOwn(airway, id)) return open('respiratory') && ctx.lung.airwayChange(airway[id], false);
      const abdomen = {
        'liver-segments': ['liver', 'segments'],
        'liver-vessels': ['liver', 'vessels'],
        'liver-ducts': ['liver', 'ducts'],
        'kidney-section': ['kidneys', 'section'],
        'renal-vessels': ['kidneys', 'vessels'],
        'system-urinary': ['kidneys', 'urinary'],
      };
      if (Object.hasOwn(abdomen, id)) {
        const [key, mode] = abdomen[id];
        return open(key) && ctx.abdomen.change(mode, false);
      }
      if (id === 'brain-section' || id === 'brain-arteries' || id === 'brain-circle') {
        return open('brain') && ctx.changeBrain(id === 'brain-section' ? 'midline' : id.slice(6), false);
      }
      const chapter = chapters.find((row) => row[2] === id);
      if (chapter) return open(chapter[0]);
      if (catalog.book.has(id)) return visit(id);
      return false;
    }
    function mount() {
      const holder = $('chapters');
      for (const [id, name] of chapters) {
        if (!ref) break;
        const btn = document.createElement('button');
        btn.dataset.chapter = id;
        const image = new Image(48, 48);
        image.alt = '';
        image.decoding = 'async';
        image.src = chapterImages[id];
        const caption = document.createElement('span');
        caption.textContent = t(name);
        btn.append(image, caption);
        btn.insertAdjacentHTML('beforeend', icon('arrow'));
        btn.onclick = () => open(id);
        holder.append(btn);
        buttons.set(id, btn);
      }
      gallery.bind();
      window.addEventListener('hashchange', route);
      sync();
    }
    return { mount, sync, route, open, reveal };
  }

  // Resolve the bundled illustrations to the same routes used by incoming
  // links. The three brain shortcuts, spinal map and stomach have their
  // own camera or section distinct from the chapter overview.
  const atlasSections = {
    all: ['All', '전체'],
    skin: ['Skin', '피부'],
    movement: ['Bones & muscles', '골격·근육'],
    heart: ['Heart', '심장'],
    vessels: ['Vessels', '혈관'],
    brain: ['Brain & eye', '뇌·눈'],
    lungs: ['Lungs & airways', '폐·기도'],
    gut: ['Digestion', '소화계'],
    kidney: ['Kidneys', '신장'],
  };
  const digestivePlates = {
    oral: 'oral-cavity',
    upper: 'upper-digestive',
    stomach: 'stomach-section',
    small: 'small-bowel',
    colon: 'colon',
    mesentery: 'mesentery',
    pancreas: 'pancreas',
    abdomen: 'abdominal-organs',
  };
  function atlasPlate(image) {
    const [prefix, part] = image.split('-');
    const group =
      {
        skeleton: 'movement',
        spine: 'movement',
        skull: 'movement',
        muscles: 'movement',
        valve: 'heart',
        vascular: 'vessels',
        eye: 'brain',
        respiratory: 'lungs',
        digestion: 'gut',
        liver: 'gut',
        kidneys: 'kidney',
      }[prefix] || prefix;
    let route = image,
      study =
        skinDetail(image) || renalStudy(image) || lungRoute(image) || cardiacStudy(image) || brainStudy(image);
    if (prefix === 'muscles' && part) {
      route = 'right-' + part;
      study = muscleAreas[part];
    } else if (prefix === 'vessels') {
      route = part + '-vessels';
      const [en, ko] = vascularRegions[part];
      study = { name: en + ' vessels', ko: ko + ' 혈관' };
    } else if (prefix === 'gut') {
      route = digestivePlates[part];
      study = part === 'stomach' ? { name: 'Stomach in section', ko: '위 단면' } : gutModes[part];
    } else if (image === 'spine') {
      route = 'l4-l5';
      study = { name: 'L4–L5 disc', ko: '제4·5요추와 추간판' };
    } else if (image === 'brain-section') {
      study = { name: 'Midsagittal section', ko: '뇌 정중단면' };
    } else if (!study) {
      const chapter = chapters.find(([key]) => key === (image === 'spine-map' ? 'spine' : image));
      const name =
        chapter?.[1] || { 'brain-arteries': 'Cerebral arteries', 'brain-circle': 'Circle of Willis' }[image];
      if (!name) return null;
      if (chapter) route = chapter[2];
      study = { name, ko: language.koreanLabel(name) };
    }
    if (!route || !study || !atlasSections[group]) return null;
    // Combined tabs (e.g. Brain & eye) are broader than a free-text query.
    const subjects = {
      eye: 'Eye 눈 안구',
      brain: 'Brain 뇌',
      muscles: 'Muscles 근육',
      skeleton: 'Bones 골격 뼈',
      skull: 'Bones 골격 뼈 두개골',
      spine: 'Bones 골격 뼈 척추',
      kidney: 'Kidney 신장 콩팥',
      kidneys: 'Kidneys 신장 콩팥',
      respiratory: 'Airways 기도',
    };
    const terms = [
      image,
      route,
      study.name,
      study.ko,
      study.caption,
      study.short,
      study.thumb,
      study.small,
      subjects[prefix] || atlasSections[group].join(' '),
    ];
    return {
      image,
      route,
      group,
      en: study.name,
      ko: study.ko,
      terms: terms.filter(Boolean).map(atlasText).join(' '),
    };
  }
  function atlasText(text) {
    return text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '');
  }
  function illustratedAtlas(ctx, navigate) {
    const { $, scene, ref, closeSearch, setSheet } = ctx;
    const dialog = $('atlas-dialog'),
      groups = $('atlas-groups'),
      grid = $('atlas-grid'),
      query = $('atlas-query');
    const launch = $('open-atlas'),
      index = $('all-views');
    const enabled = () => !!ref && !scene.customMeshes.size;
    const featured = [
      'heart-four-chamber',
      'brain-lobes',
      'lungs-tree',
      'kidney-interior',
      'skin-root',
      'eye',
      'brain-arbor',
      'gut-stomach',
      'kidney-layers',
      'muscles-forearm',
      'spine',
      'heart-valves',
    ];
    const plates = [...new Set([...featured, ...Object.keys(chapterImages)])]
      .filter((key) => Object.hasOwn(chapterImages, key))
      .map(atlasPlate)
      .filter(Boolean);
    let section = 'all',
      lastLanguage = null;
    const label = (key) => atlasSections[key][language.ko ? 1 : 0];
    function dismiss() {
      if (dialog.open) dialog.close();
    }
    function select(route) {
      if (!enabled()) return;
      dismiss();
      closeSearch();
      setSheet(null);
      navigate(route);
      ctx.canvas.focus({ preventScroll: true });
      if (window.__HWM_STUDIO_CONFIG__?.publicDemo && /^https?:$/.test(location.protocol)) {
        history.replaceState(history.state, '', '#' + route);
      }
    }
    function filter() {
      const words = query.value.split(/\s+/).map(atlasText).filter(Boolean);
      let count = 0;
      for (const item of plates) {
        const show =
          (section === 'all' || section === item.group) && words.every((word) => item.terms.includes(word));
        item.tile.hidden = !show;
        if (show) count++;
      }
      for (const btn of groups.children) {
        const on = btn.dataset.group === section;
        btn.setAttribute('aria-pressed', String(on));
        btn.tabIndex = on ? 0 : -1;
      }
      $('atlas-total').textContent = language.ko ? count + '개 장면' : count + (count === 1 ? ' view' : ' views');
      $('atlas-empty').hidden = !!count;
      grid.hidden = !count;
      grid.scrollTop = 0;
    }
    function changeSection(btn) {
      section = btn.dataset.group;
      filter();
      btn.focus({ preventScroll: true });
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    function build() {
      groups.replaceChildren();
      for (const key of Object.keys(atlasSections)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.group = key;
        btn.textContent = label(key);
        btn.onclick = () => changeSection(btn);
        groups.append(btn);
      }
      const content = document.createDocumentFragment();
      for (const plate of plates) {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.dataset.plate = plate.route;
        const image = new Image(184, 184);
        image.alt = '';
        image.draggable = false;
        image.decoding = 'async';
        image.src = chapterImages[plate.image];
        const text = document.createElement('span');
        text.textContent = language.ko ? plate.ko : plate.en;
        const category = document.createElement('small');
        category.textContent = label(plate.group);
        tile.append(image, category, text);
        tile.onclick = () => select(plate.route);
        plate.tile = tile;
        content.append(tile);
      }
      grid.replaceChildren(content);
      lastLanguage = language.ko;
      filter();
    }
    function show() {
      if (!enabled()) return false;
      if (dialog.open) return true;
      closeSearch();
      if (lastLanguage !== language.ko) build();
      // Avoid covering the grid with a software keyboard on small touchscreens.
      const useSearch = matchMedia('(pointer:fine) and (min-width: 760px)').matches;
      query.autofocus = useSearch;
      $('close-atlas').autofocus = !useSearch;
      dialog.showModal();
      if (useSearch) query.select();
      groups.querySelector('[aria-pressed=true]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return true;
    }
    function bind() {
      launch.onclick = index.onclick = show;
      index.querySelector('b').textContent = plates.length;
      $('close-atlas').onclick = dismiss;
      $('reset-atlas').onclick = () => {
        query.value = '';
        changeSection(groups.firstElementChild);
      };
      query.oninput = filter;
      query.onkeydown = (e) => {
        if (e.isComposing) return;
        const first = grid.querySelector('button:not([hidden])');
        if (e.key === 'Enter' && first) {
          e.preventDefault();
          first.click();
        } else if (e.key === 'ArrowDown' && first) {
          e.preventDefault();
          first.focus();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          dismiss();
        }
      };
      grid.onkeydown = (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
        const tiles = [...grid.querySelectorAll('button:not([hidden])')],
          at = tiles.indexOf(e.target);
        if (at < 0) return;
        const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        e.preventDefault();
        const next = {
          ArrowLeft: at - 1,
          ArrowRight: at + 1,
          ArrowUp: at - cols,
          ArrowDown: at + cols,
          Home: 0,
          End: tiles.length - 1,
        };
        if (next[e.key] < 0 && e.key === 'ArrowUp') query.focus();
        else tiles[next[e.key]]?.focus();
      };
      groups.onkeydown = (e) => {
        const buttons = [...groups.children],
          n = buttons.length,
          at = buttons.indexOf(e.target);
        const next = { ArrowLeft: (at + n - 1) % n, ArrowRight: (at + 1) % n, Home: 0, End: n - 1 };
        if (!Object.hasOwn(next, e.key)) return;
        e.preventDefault();
        changeSection(buttons[next[e.key]]);
      };
      dialog.onclick = (e) => {
        if (e.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss();
      };
    }
    function sync() {
      index.hidden = launch.disabled = !enabled();
      if (launch.disabled) dismiss();
    }
    return { bind, show, dismiss, sync };
  }

  studio.AnatomyBook = Object.freeze({
    icon,
    shortName,
    OVERVIEW,
    STUDIO_LAYERS,
    layersAt,
    HEART_GROUPS,
    GROUPS,
    vesselStudy,
    gutModes,
    gutStudy,
    gutView,
    cardiacViews,
    cardiacStudy,
    heartView,
    heartPlane,
    renalViews,
    renalStudy,
    renalView,
    studyPlane,
    brainViews,
    brainStudy,
    neuralView,
    lungViews,
    lungStudy,
    lungRoute,
    lungView,
    lungMask,
    lungOpacity,
    skullStudy,
    skullView,
    muscleStudy,
    muscleAreas,
    muscleKey,
    muscleView,
    muscleBounds,
    muscleThickness,
    skinDetails,
    skinDetail,
    skinView,
    spinalColumn,
    spineAreas,
    spineStudy,
    spinePart,
    spineKey,
    spineView,
    spineMap,
    partStudy,
    toothCode,
    toothKey,
    eyeStudy,
    eyeLandmarks,
    airwayStudy,
    arteryScope,
    abdominalStudy,
    validStudy,
    ABOUT,
    GUIDE,
    nodeOf,
    makeCatalog,
    studioChapters,
    createCirculation,
    heartPath,
    vascularRegions,
    vascularView,
  });
})(typeof window !== 'undefined' ? window : globalThis);
