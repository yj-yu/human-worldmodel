(function (root) {
  'use strict';
  const studio = (root.HWMStudio = root.HWMStudio || {});

  const MathLib = studio.Math,
    Scenes5 = studio.Scenes5Scale;
  const { referenceRenderer, refGroups, partFinish, corticalAreas } = studio.AtlasRenderer;
  const { language, t } = studio.Language;
  const { chapterImages } = studio.AtlasData;
  const {
    icon,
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
    ABOUT,
    GUIDE,
    nodeOf,
    makeCatalog,
    studioChapters,
    createCirculation,
    vascularView,
    vascularRegions,
  } = studio.AnatomyBook;
  const { studioControls, studioLabels, writeStudioSnapshot, applyStudioView, readStudioView, atlasViewCodes } =
    studio.ExplorerControls;
  // Some thin sets are best read from above or below, not edge-on.
  function conceptOrientation(key) {
    if (key === 'FMA50454') return { yaw: 0.025, pitch: -1.23 };
    if (['FMA55244', 'FMA7234', 'FMA7235', 'FMA7236', 'FMA7241', 'FMA7246'].includes(key))
      return { yaw: 0.11, pitch: 1.24 };
    if (key === 'FMA50801') return { yaw: -0.82, pitch: 0.21 };
    if (key === 'FMA46565') return { yaw: 0.48, pitch: 0.09 };
    if (key === 'FMA11343' || key === 'FMA11344') return { yaw: key === 'FMA11343' ? -1.11 : 1.11, pitch: 0.73 };
    if (key === 'FMA54449' || key === 'FMA54450') return { yaw: key === 'FMA54449' ? -0.48 : 0.48, pitch: 0.075 };
    if (key === 'FMA13478') return { yaw: 1.2, pitch: 0.05 };
    return { yaw: 0.225, pitch: 0.075 };
  }
  // Fit actual vertices to four frustum planes. Each pair of opposite
  // planes gives both the required distance and an offset to center the
  // silhouette. Using a rotated world AABB leaves excessive empty space
  // for oblique views, e.g. an eye socket or the arch of a foot.
  function conceptFrame(ref, group, aspect) {
    const pose = conceptOrientation(group.key);
    const center = group.bounds.center;
    const v = new MathLib.OrbitCamera(pose).getViewMatrix();
    const slope = Math.tan((17.5 * Math.PI) / 180);
    const ax = 1 / (slope * aspect * (aspect < 0.94 ? 0.846 : 0.681)),
      ay = 1 / (slope * 0.825);
    let left = -Infinity,
      right = -Infinity,
      bottom = -Infinity,
      top = -Infinity,
      near = -Infinity;
    for (const p of group.parts) {
      const xyz = ref.groups.get(p.group).geometry.positions;
      for (let j = p.vertex * 3, end = j + p.n * 3; j < end; j += 3) {
        const x = xyz[j] - center[0],
          y = xyz[j + 1] - center[1],
          z = xyz[j + 2] - center[2];
        const X = (x * v[0] + y * v[4] + z * v[8]) * ax,
          Y = (x * v[1] + y * v[5] + z * v[9]) * ay,
          Z = x * v[2] + y * v[6] + z * v[10];
        left = Math.max(left, Z - X);
        right = Math.max(right, Z + X);
        bottom = Math.max(bottom, Z - Y);
        top = Math.max(top, Z + Y);
        near = Math.max(near, Z);
      }
    }
    const dx = (right - left) / 2 / ax,
      dy = (top - bottom) / 2 / ay;
    const target = Array.from(center, (pos, i) => pos + dx * v[i * 4] + dy * v[i * 4 + 1]);
    const radius = Math.max((left + right) / 2, (bottom + top) / 2, near * 1.17, 0.0035);
    return { ...pose, target, radius, fovDeg: 35 };
  }
  const countParts = (n) => n.toLocaleString('en') + (language.ko ? '개 요소' : n === 1 ? ' part' : ' parts');
  function conceptDescription(group) {
    if (group.key === 'FMA50454')
      return language.ko
        ? '이 분류에는 교통동맥 등 다섯 부분이 속합니다. 주변 뇌동맥을 함께 보면 혈관이 고리로 이어지는 위치를 확인할 수 있습니다.'
        : 'This group covers five segments. Include the surrounding cerebral arteries to see where the segments join the ring.';
    if (group.lowBranches)
      return language.ko
        ? '원자료 분류에 오른쪽 신장 부근의 혈관도 포함됩니다. 흉부만 보려면 폐혈관 보기를 이용하세요.'
        : 'This source group also includes vessels near the right kidney. Use the pulmonary view to examine the chest alone.';
    return language.ko
      ? '원자료의 분류에 속한 요소입니다. 하나를 선택하면 주변이 흐려지고 선택한 구조의 위치가 드러납니다.'
      : 'This group follows the source classification. Pick a part to reveal its position within the group.';
  }
  function resetConcept(ctx, group) {
    const { $, ui, fit, refresh } = ctx;
    ui.part = null;
    ui.hover = null;
    $('mobile-selection').hidden = true;
    if (ui.focus !== group.key) fit(group.key);
    refresh();
  }
  function syncConcept(ctx, group) {
    const { $, ui, shell, small } = ctx;
    const button = $('concept-mode');
    shell.classList.toggle('concept-study', !!group);
    button.hidden = !group;
    if (!group) return;
    const title = language.primary(group);
    const action = ui.part ? (language.ko ? '전체 보기' : 'Show all') : countParts(group.parts.length);
    button.firstElementChild.textContent = title;
    button.lastElementChild.textContent = action;
    button.title = title + ' · ' + group.key + ' · ' + action;
    button.onclick = () => {
      if (ui.part) {
        resetConcept(ctx, group);
        return;
      }
      ui.hideRight = false;
      shell.classList.remove('hide-right');
      $('reopen').hidden = true;
      if (small.matches) ctx.setSheet('inspect');
      const target = $('concept-filter') || $('related').querySelector('button');
      if (target) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest' });
      }
    };
    $('reference-type').textContent = 'BodyParts3D 4.0 · ' + group.key;
    $('stage-note').textContent = ui.cut ? t('Section') : countParts(group.parts.length);
  }
  // Paginate in place. A large parent can include all 2,234 parts.
  function conceptList(ctx, group, section, make) {
    const { ui, catalog, press } = ctx;
    const selected = ui.part;
    if (!selected && group.key === 'FMA50454') {
      const ring = make(
        'button',
        language.ko ? '주변 뇌동맥과 함께 보기' : 'See surrounding arteries',
        'open-study',
      );
      ring.onclick = () => ctx.openChapter('brain') && ctx.changeBrain('circle', false);
      ring.insertAdjacentHTML('beforeend', icon('arrow'));
      section.append(ring);
    }
    if (selected || group.lowBranches) {
      const link = make(
        'button',
        selected
          ? (language.ko ? '전체 보기' : 'Show all') + ' · ' + countParts(group.parts.length)
          : t('Pulmonary vessels'),
        'open-related',
      );
      if (!selected)
        link.onclick = () => ctx.openChapter('respiratory') && ctx.lung.airwayChange('pulmonary_vessels', false);
      else link.onclick = () => resetConcept(ctx, group);
      link.insertAdjacentHTML('beforeend', icon('arrow'));
      section.append(link);
    }
    const parts = group.parts,
      pageSize = 9;
    const box = make('div', '', 'concept-parts');
    const bar = make('div', '', 'concept-paging');
    const status = make('span', '');
    status.setAttribute('aria-live', 'polite');
    const rows = make('div', '', 'concept-rows');
    const previous = make('button', ''),
      next = make('button', '');
    previous.innerHTML = next.innerHTML = icon('arrow');
    previous.setAttribute('aria-label', language.ko ? '이전 요소' : 'Previous parts');
    next.setAttribute('aria-label', language.ko ? '다음 요소' : 'Next parts');
    let list = parts;
    let index = Math.max(0, Math.floor(parts.indexOf(selected) / pageSize) * pageSize);
    if (parts.length > pageSize) {
      const filter = make('input', '');
      filter.id = 'concept-filter';
      filter.type = 'search';
      filter.placeholder = language.ko ? '이 분류에서 검색' : 'Find in this group';
      filter.setAttribute('aria-label', filter.placeholder);
      filter.oninput = () => {
        const tokens = filter.value.toLowerCase().trim().split(/\s+/);
        list = parts.filter((p) => tokens.every((token) => catalog.book.get(p.key).words.includes(token)));
        index = 0;
        page();
      };
      previous.onclick = () => {
        index -= pageSize;
        page();
      };
      next.onclick = () => {
        index += pageSize;
        page();
      };
      box.append(filter);
      bar.append(status, previous, next);
    } else bar.append(status);
    box.append(bar, rows);
    section.append(box);
    function page() {
      previous.disabled = index <= 0;
      next.disabled = index + pageSize >= list.length;
      status.textContent = !list.length
        ? t('No matching structures')
        : list.length <= pageSize
          ? countParts(list.length)
          : index + 1 + '–' + Math.min(index + pageSize, list.length) + ' / ' + list.length;
      rows.replaceChildren();
      for (const part of list.slice(index, index + pageSize)) {
        const item = catalog.book.get(part.key);
        const row = make('button', '');
        row.dataset.conceptPart = part.key;
        row.title = language.subtitle(item);
        const finish = part.group === 'liver' || part.group === 'cerebral arteries' ? null : partFinish(part);
        row.style.setProperty(
          '--swatch',
          finish ? 'rgb(' + finish.slice(0, 3).join(',') + ')' : refGroups[part.group][1],
        );
        row.append(make('span', language.primary(item)), make('small', item.key));
        press(row, part === selected);
        row.onclick = () => {
          ctx.setSheet(null);
          if (part === selected) resetConcept(ctx, group);
          else ctx.tap(part.key);
        };
        rows.append(row);
      }
    }
    page();
    const note = make(
      'p',
      language.ko
        ? 'BodyParts3D 4.0의 ISA·part-of 소속을 합쳤습니다. 일부 구조만 포함될 수 있습니다.'
        : 'Groups combine the BodyParts3D 4.0 IS-A and part-of tables. Coverage may be partial.',
      'concept-note',
    );
    box.append(note);
  }
  function parentList(ctx, part, section, make) {
    const parents = ctx.catalog.containing(part.key);
    if (!parents.length) return;
    const links = make('details', '', 'nearby concept-parents');
    links.append(make('summary', (language.ko ? 'FMA 분류' : 'FMA groups') + ' · ' + parents.length));
    links.ontoggle = () => {
      if (!links.open || links.childElementCount > 1) return;
      for (const group of parents) {
        const row = make('button', '');
        row.dataset.concept = group.key;
        row.append(
          make('span', language.primary(group)),
          make('small', group.key + ' · ' + countParts(group.offsets.length)),
        );
        row.onclick = () => {
          ctx.visit(group.key);
          ctx.$('hwm-right-dock').scrollTop = 0;
        };
        links.append(row);
      }
    };
    section.append(links);
  }
  function vesselExplorer(ctx) {
    const {
      ui,
      ref,
      scene,
      state,
      shell,
      all,
      $,
      press,
      selectComponent,
      canUseMesh,
      saveView,
      setSheet,
      refresh,
      fly,
      canvas,
      frameArea,
    } = ctx;
    const filters = { both: null, arteries: 'arterial_tree', veins: 'venous_tree' };
    function mode() {
      if (!canUseMesh() || ui.where || ui.study || ui.flow || state.activeScale !== 1 || state.subFocus)
        return null;
      const tree = vesselStudy(ui.only);
      if (tree) return tree.mode;
      const l = scene.targetLayerOpacities;
      return !ui.only && l.vasculature > 0.7 && !l.organs && !l.muscles && !l.nervous && !l.skeleton
        ? 'both'
        : null;
    }
    // Recover the original bookmark after a view code is opened or restored.
    // Panning away releases the bookmark. Orbit and zoom keep the same target.
    function region(point = ctx.camera._fly?.dstTarget || ctx.camera.target) {
      return Object.keys(vascularRegions).find((key) =>
        vascularRegions[key][2].every((v, i) => Math.abs(v - point[i]) < 1e-6),
      );
    }
    function frameLimit(point) {
      const key = region(point);
      return key ? vascularRegions[key][6] : 0.47;
    }
    function mark() {
      const active = region();
      for (const b of all('.vascular-regions [data-region]')) {
        if (b.dataset.region === active) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      }
    }
    const guides = {
      chest: [
        'Chest',
        '가슴',
        'Follow the arch of the aorta above the heart. Blue pulmonary arteries branch toward the lungs. Red pulmonary veins return to the left atrium.',
        '심장 위로 굽은 대동맥궁을 찾으세요. 파란색 폐동맥은 양쪽 폐로 갈라지고, 빨간색 폐정맥은 좌심방으로 돌아옵니다.',
      ],
      abdomen: [
        'Abdomen',
        '복부',
        'Find the abdominal aorta and the inferior vena cava. The left renal vein crosses in front of the aorta.',
        '복부 대동맥과 하대정맥을 찾으세요. 왼쪽 신장정맥은 대동맥 앞을 가로질러 하대정맥으로 이어집니다.',
      ],
      forearm: [
        'Left forearm',
        '왼쪽 아래팔',
        'The radial artery runs toward the thumb and the ulnar artery toward the little finger. Switch to veins to follow the superficial network.',
        '요골동맥은 엄지 쪽, 척골동맥은 새끼손가락 쪽을 지납니다. 정맥으로 바꿔 피부에 가까운 혈관을 따라가 보세요.',
      ],
      hand: [
        'Left palm',
        '왼쪽 손바닥',
        'Find the two palmar arterial arches. Trace the branches toward the fingers, then turn the hand over to see the dorsal venous network.',
        '손바닥의 얕은동맥활과 깊은동맥활에서 손가락으로 향하는 가지를 따라가 보세요. 손을 뒤집으면 손등의 정맥그물을 볼 수 있습니다.',
      ],
      knee: [
        'Left knee',
        '왼쪽 무릎',
        'Look behind the knee at the popliteal artery and vein. Rotate to compare the smaller branches around the joint.',
        '무릎 뒤쪽 오금동맥과 오금정맥을 찾아보세요. 옆으로 돌리면 관절 둘레를 지나는 가는 가지들이 보입니다.',
      ],
      foot: [
        'Left foot',
        '왼발',
        'Find the dorsalis pedis artery on top of the foot. Rotate to the sole to see the plantar arch and branches to the toes.',
        '발등동맥을 찾은 뒤 발바닥 쪽으로 돌려 보세요. 발바닥동맥활과 발가락으로 향하는 가지를 살펴볼 수 있습니다.',
      ],
    };
    const overview = () =>
      !ui.part && !!mode() && (!!vesselStudy(ui.only) || scene.selectedComponentId === 'dermal_shell');
    function toggleSkin() {
      saveView();
      const next = scene.targetLayerOpacities.skin > 0.01 ? 0 : layersAt[1].skin;
      scene.setLayerOpacity('skin', next);
      scene.layerOpacities.skin = next;
      ctx.syncLayerSlidersUI();
      refresh();
    }
    function change(name) {
      if (!ref || scene.customMeshes.size || !Object.hasOwn(filters, name)) return false;
      const prev = mode();
      if (prev === name) return true;
      saveView();
      ctx.closeSearch();
      setSheet(null);
      if (!prev) ctx.setScale(1, true);
      const keep = ui.part && (name === 'both' || vesselStudy(filters[name]).include(ui.part));
      Object.assign(ui, {
        only: filters[name],
        part: keep ? ui.part : null,
        hover: null,
        where: null,
        focus: null,
        free: true,
        hideRight: false,
      });
      $('mobile-selection').hidden = true;
      if (keep) refresh();
      else selectComponent(name === 'both' ? 'dermal_shell' : 'vasculature_aorta_vc');
      return true;
    }
    function frame(key) {
      if (!Object.hasOwn(vascularRegions, key) || !mode()) return false;
      saveView();
      setSheet(null);
      Object.assign(ui, { part: null, hover: null, focus: null, cut: false, rotate: false, free: true });
      $('mobile-selection').hidden = true;
      press($('rotate'), false);
      selectComponent(ui.only ? 'vasculature_aorta_vc' : 'dermal_shell');
      const aspect = canvas.clientWidth / Math.max(1, frameArea.clientHeight);
      const pose = vascularView(key, aspect);
      ui.restoredBasis = Math.min(aspect, frameLimit(pose.target));
      fly(pose);
      refresh();
      return true;
    }
    function sync() {
      const selected = mode();
      const group = overview();
      const skinHidden = scene.targetLayerOpacities.skin <= 0.01;
      const focus = group ? 'Whole body' : 'Focus';
      const isolate = group ? (skinHidden ? 'Show skin' : 'Hide skin') : 'Isolate';
      for (const [id, label, shortcut] of [
        ['focus', focus, 'F'],
        ['isolate', isolate, 'I'],
      ]) {
        const button = $(id);
        button.lastChild.nodeValue = t(label);
        button.title = t(label) + ' (' + shortcut + ')';
      }
      if (group) {
        $('isolate').disabled = false;
        press($('isolate'), skinHidden);
      }
      shell.classList.toggle('vascular-study', !!selected);
      $('vascular-mode').hidden = !selected;
      if (!selected) return;
      mark();
      for (const b of all('[data-vessel]')) press(b, b.dataset.vessel === selected);
      if (vesselStudy(ui.only) && !ui.cut) $('stage-note').textContent = language.primary(vesselStudy(ui.only));
    }
    function gallery(section, make) {
      const nav = make('div', '', 'vascular-regions');
      nav.setAttribute('role', 'group');
      nav.setAttribute('aria-label', t('Explore by region'));
      for (const [key, [en, ko]] of Object.entries(vascularRegions)) {
        const button = make('button', '');
        button.dataset.region = key;
        const image = new Image(54, 54);
        image.alt = '';
        image.decoding = 'async';
        image.src = chapterImages['vessels-' + key];
        button.append(image, make('span', language.ko ? ko : en));
        button.onclick = () => frame(key);
        nav.append(button);
      }
      section.append(make('h3', t('Explore by region'), 'region-heading'), nav);
    }
    function bind() {
      for (const b of all('[data-vessel]')) {
        b.onclick = () => change(b.dataset.vessel);
      }
    }
    return {
      change,
      frame,
      sync,
      mode,
      bind,
      gallery,
      mark,
      region,
      frameLimit,
      overview,
      toggleSkin,
      guide: () => guides[region()],
    };
  }

  // Every rendered pass and the focus camera must share the same rigid offset.
  const boneStudy = (key) => skullStudy(key) || spineStudy(key);
  function rigidBounds(part, key) {
    const layout = boneStudy(key) || brainStudy(key) || renalStudy(key);
    const delta = layout?.offset?.(part);
    if (!delta) return part.bounds;
    const move = (v) => v.map((x, i) => x + delta[i]);
    return MathLib.computeBounds([...move(part.bounds.min), ...move(part.bounds.max)]);
  }
  function boneTransition(ctx) {
    const { camera, ui } = ctx;
    let current = null;
    function begin(previous, study, returnTo) {
      const flight = camera._fly;
      const closing = previous && previous === returnTo && previous.offset;
      const expanding = previous && study !== previous && study.offset;
      current = flight && (closing || expanding) ? { flight, study, closing } : null;
    }
    function layout(study) {
      if (!study) return {};
      const flight = camera._fly;
      let factor = 1,
        offset = study.offset;
      if (flight && flight === current?.flight && current.study === study) {
        const t = MathLib.Easing.cubicInOut(flight.elapsed / flight.duration);
        if (current.closing) {
          offset = current.closing;
          factor = 1 - t;
        } else factor = t;
      }
      return { boneSpread: factor, boneOffset: offset, exposeBone: !!study.dental || !!offset || ui.cut };
    }
    return { begin, layout };
  }

  function skullExplorer(ctx) {
    const { ui, ref, scene, state, $, all, press, shell, catalog, setSheet, saveView, fit, canUseMesh } = ctx;
    const modes = {
      surface: 'skull_surface',
      base: 'skull_surface',
      split: 'skull_exploded',
      teeth: 'dental_arches',
      upper: 'dental_upper',
      lower: 'dental_lower',
    };
    function mode() {
      const study = skullStudy(ui.only);
      if (!study || !canUseMesh()) return null;
      return study.mode === 'surface' && ui.cut && ui.axis === 1 && !ui.flip ? 'base' : study.mode;
    }
    function view(key, aspect) {
      return skullView(key, aspect, key === 'skull_surface' && mode() === 'base');
    }
    function change(name, code) {
      if (!ref || scene.customMeshes.size || !Object.hasOwn(modes, name)) return false;
      const key = modes[name],
        section = name === 'base';
      const study = skullStudy(key);
      const focus = ref.byKey.get(toothKey(code));
      if (code != null && (!focus || !study.include(focus))) return false;
      const before = mode(),
        previous = skullStudy(ui.only);
      const keep = ui.part && study.dental && skullStudy(ui.only)?.dental && study.include(ui.part);
      saveView();
      ctx.closeSearch();
      setSheet(null);
      if (!canUseMesh() || state.activeScale !== 2 || !before) ctx.setScale(2, true);
      Object.assign(ui, {
        only: key,
        focus: key,
        part: focus || (keep ? ui.part : null),
        hover: null,
        where: null,
        free: false,
        hideRight: false,
        cut: section,
        depth: section ? 0.6 : 0.5,
        axis: section ? 1 : 2,
        flip: false,
        rotate: false,
        restoredBasis: 0,
      });
      press($('rotate'), false);
      $('slice-depth').value = String(Math.round(ui.depth * 100));
      $('mobile-selection').hidden = true;
      ctx.selectComponent('skeleton_cranium');
      fit(key);
      ctx.bones.begin(previous, study, key === 'skull_surface' ? skullStudy('skull_exploded') : null);
      return true;
    }
    function teethChart(holder, make) {
      const study = skullStudy(ui.only);
      const group = make('div', '', 'dental-chart');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', t('FDI tooth numbers'));
      const lang = language.ko;
      group.append(make('h3', t('FDI tooth numbers')));
      for (const [q, en, ko] of [
        [1, 'Upper right', '오른쪽 위턱'],
        [2, 'Upper left', '왼쪽 위턱'],
        [4, 'Lower right', '오른쪽 아래턱'],
        [3, 'Lower left', '왼쪽 아래턱'],
      ]) {
        const title = make('span', lang ? ko : en);
        if (!study.include(ref.byKey.get(toothKey(q * 10 + 1)))) continue;
        group.append(title);
        const row = make('div', '', 'dental-quadrant');
        for (let i = 1; i <= 7; i++) {
          const code = q * 10 + i,
            key = toothKey(code);
          const button = make('button', String(code));
          const info = catalog.book.get(key);
          button.title = language.primary(info);
          button.setAttribute('aria-label', 'FDI ' + code + ' · ' + button.title);
          button.dataset.tooth = code;
          press(button, ui.part?.key === key);
          button.onclick = () => {
            // Clear a zoom on the previous tooth before switching quadrants.
            if (ui.focus !== ui.only || ui.cut) {
              ui.cut = false;
              fit(ui.only);
            }
            setSheet(null);
            ctx.tap(key);
          };
          row.append(button);
        }
        group.append(row);
      }
      const note = lang
        ? '사랑니를 제외한 영구치 28개가 원자료에 있습니다. 각 줄은 앞니에서 어금니 순서입니다.'
        : 'The source has 28 permanent teeth, without third molars. Each row runs from the midline to the back.';
      group.append(make('p', note));
      holder.append(group);
    }
    function list(holder, make) {
      const study = skullStudy(ui.only);
      if (study.dental) {
        teethChart(holder, make);
        return;
      }
      const grouping = make('details', '', 'nearby path-pieces skull-list');
      const parts = ref.groups.get('skull').parts.filter((p) => study.include(p) && !toothCode(p.key));
      grouping.append(make('summary', t('Skull bones') + ' · ' + parts.length));
      grouping.open = !ui.part || !toothCode(ui.part.key);
      for (const p of parts) {
        const text = language.primary(catalog.book.get(p.key));
        const row = make('button', text);
        row.dataset.bone = p.key;
        row.append(make('small', p.key));
        press(row, p === ui.part);
        row.onclick = () => {
          setSheet(null);
          if (ui.focus !== ui.only) fit(ui.only);
          ctx.tap(p.key);
        };
        grouping.append(row);
      }
      holder.append(grouping);
    }
    function sync() {
      const current = mode();
      shell.classList.toggle('skull-study', !!current);
      $('skull-mode').hidden = !current;
      if (!current) return;
      const study = skullStudy(ui.only);
      for (const b of all('[data-skull]')) {
        const name = b.dataset.skull;
        b.hidden = name !== 'surface' && name !== 'teeth' && !!study.dental !== ['upper', 'lower'].includes(name);
        press(b, name === current);
      }
      $('reference-type').textContent = t('BodyParts3D 4.0 · Skull');
      $('stage-note').textContent = ui.cut
        ? t('Section')
        : study.offset
          ? t('Exploded diagram')
          : language.primary(study);
    }
    function bind() {
      for (const b of all('[data-skull]')) b.onclick = () => change(b.dataset.skull);
    }
    return { mode, change, view, list, sync, bind };
  }
  function spinalExplorer(ctx) {
    const { ui, ref, scene, state, $, all, press, shell, catalog, setSheet, saveView, fit, canUseMesh } = ctx;
    const levels = spinalColumn.slice(0, -1);
    function mode() {
      const study = spineStudy(ui.only);
      if (!study || !canUseMesh()) return null;
      return study.split ? 'split' : ui.cut ? 'section' : 'surface';
    }
    function view(key, aspect) {
      return spineView(ref, key, aspect, ui.cut && ui.axis === 0 && !ui.flip, ctx.canvas.clientWidth || Infinity);
    }
    function change(area, name = 'surface', selected = null) {
      if (
        !ref ||
        scene.customMeshes.size ||
        typeof area !== 'string' ||
        !['surface', 'section', 'split'].includes(name)
      )
        return false;
      const study = spineStudy(spineKey(area, name === 'split'));
      if (study?.area !== area) return false;
      const requested = selected && ref.byKey.get(selected);
      if (selected && (!requested || !study.include(requested))) return false;
      const before = spineStudy(ui.only);
      const part = requested || (before && ui.part && study.include(ui.part) ? ui.part : null);
      saveView();
      ctx.closeSearch();
      setSheet(null);
      if (!before || state.activeScale !== 2 || state.subFocus) ctx.setScale(2, true);
      Object.assign(ui, {
        only: study.key,
        focus: study.key,
        part,
        hover: null,
        where: null,
        free: false,
        hideRight: false,
        cut: name === 'section',
        depth: 0.5,
        axis: 0,
        flip: false,
        rotate: false,
        restoredBasis: 0,
      });
      press($('rotate'), false);
      $('slice-depth').value = '50';
      $('mobile-selection').hidden = true;
      // Moving the camera along the now hidden spine would leave the
      // viewport empty between two distant, non-overlapping intervals.
      fit(study.key, !!before && (before.end < study.start || before.start > study.end));
      ctx.bones.begin(before?.area === area ? before : null, study, spineStudy(spineKey(area, true)));
      ctx.selectComponent('skeleton_spine');
      return true;
    }
    function describe(study) {
      if (study.area === 'C1')
        return language.ko
          ? '고리뼈(C1)는 머리를 받칩니다. 중쇠뼈(C2)의 치아돌기를 축으로 고리뼈가 회전하며, 두 뼈 사이에는 추간판이 없습니다.'
          : 'The atlas (C1) supports the head and pivots around the dens of the axis (C2). There is no intervertebral disc at this level.';
      if (ui.cut)
        return language.ko
          ? '절단면을 움직여 속질뼈와 추간판을 비교해 보세요. 뼈의 그물 구조와 수핵을 감싸는 섬유륜 무늬는 설명을 위해 표현했습니다.'
          : 'Move the plane through the bone and disc. The trabeculae and the rings around the blue disc nucleus are illustrative.';
      if (study.area === 'L5' || study.area === 'lumbar')
        return language.ko
          ? '요추가 천골과 만나는 경사를 살펴보세요. L5–S1에서 S1은 천골의 첫 마디입니다. 원자료는 천골을 하나의 뼈로 표현합니다.'
          : 'Notice the slope at the base of the lumbar spine. S1 marks the top of the sacrum, represented here as a single bone.';
      if (study.pair)
        return language.ko
          ? '두 척추뼈 사이에 추간판이 놓여 있습니다. 분해도에서 척추체와 뒤쪽의 척추구멍을 비교해 보세요.'
          : 'The disc sits between two vertebral bodies. Explode the view to find the opening behind each body that forms the spinal canal.';
      if (study.area === 'cervical')
        return language.ko
          ? '머리를 받치는 경추 일곱 개를 비교해 보세요. 맨 위의 두 뼈 사이에는 추간판이 없습니다.'
          : 'Compare the seven vertebrae that support the head. The first disc lies below the second vertebra.';
      if (study.area === 'thoracic')
        return language.ko
          ? '흉추는 갈비뼈와 관절을 이룹니다. 모형을 돌려 뒤쪽으로 길게 뻗은 가시돌기를 따라가 보세요.'
          : 'The ribs articulate with thoracic vertebrae. Rotate the model to trace the long spinous processes down the back.';
      return language.ko
        ? '경추에서 천골까지 척추의 굽이를 따라가 보세요. 아래 그림이나 상단 메뉴에서 한 구간을 선택하면 관절을 확대할 수 있습니다.'
        : 'Trace the curves from the neck to the sacrum. Choose a level on the side view or in the top menu to inspect a joint.';
    }
    function link(holder, make, p) {
      const level = spinePart(p?.key)?.row;
      const area = level ? (level.interval ? level.code : 'L5') : 'all';
      const label = level ? spineStudy(spineKey(area)).name + ' · ' + t('Explore the spine') : 'Explore the spine';
      const button = make('button', label, 'open-related');
      button.insertAdjacentHTML('beforeend', icon('arrow'));
      button.onclick = () => change(area, 'surface', level ? p.key : null);
      holder.append(button);
    }
    // The thumbnail is drawn with spineMap, looking down the X axis.
    // Project the real centers to avoid assuming regularly spaced discs.
    function project(key, edge = 'center') {
      const p = ref.byKey.get(key).bounds;
      const depth = spineMap.radius + spineMap.target[0] - p.center[0];
      return 0.5 - (p[edge][1] - spineMap.target[1]) / (2 * depth * Math.tan((spineMap.fovDeg * Math.PI) / 360));
    }
    function navigator(study, make) {
      const map = make('button', '', 'spine-map');
      const image = new Image(184, 640);
      image.src = chapterImages['spine-map'];
      image.alt = '';
      const band = make('i');
      const top = project(spinalColumn[study.start].bone, 'max');
      const bottom = project(spinalColumn[study.end].bone, 'min');
      band.style.top = 100 * top + '%';
      band.style.height = 100 * (bottom - top) + '%';
      const hint = make('span');
      hint.hidden = true;
      const nearest = (e) => {
        const box = map.getBoundingClientRect();
        const h = (e.clientY - box.top) / box.height;
        let best = null,
          distance = Infinity;
        for (const row of levels) {
          const center = row.disc ? project(row.disc) : 0.5 * (project(row.bone) + project(spinalColumn[1].bone));
          const d = Math.abs(h - center);
          if (d < distance) {
            distance = d;
            best = row;
          }
        }
        return best;
      };
      const focus = levels[study.pair ? study.start : Math.floor((study.start + study.end - 1) / 2)];
      map.setAttribute('aria-label', t('Spinal level') + ' · ' + focus.interval);
      map.onpointermove = (e) => {
        const row = nearest(e);
        hint.textContent = row.interval;
        hint.hidden = false;
        hint.style.top = 100 * (row.disc ? project(row.disc) : project(row.bone)) + '%';
      };
      map.onpointerleave = () => {
        hint.hidden = true;
      };
      map.onclick = (e) => change((e.detail ? nearest(e) : focus).code, mode());
      map.append(image, band, hint);
      return map;
    }
    function list(holder, make) {
      const study = spineStudy(ui.only);
      const nav = make('div', '', 'spine-nav');
      const shortcuts = make('div', '', 'spine-shortcuts');
      for (const id of ['all', ...spineAreas.map((a) => a[0])]) {
        const region = spineStudy(spineKey(id));
        const button = make('button', language.primary(region));
        button.append(
          make(
            'small',
            id === 'all' ? 'C1–S1' : spinalColumn[region.start].code + '–' + spinalColumn[region.end].code,
          ),
        );
        button.dataset.spineArea = id;
        press(button, id === study.area);
        button.onclick = () => change(id, mode());
        shortcuts.append(button);
      }
      nav.append(navigator(study, make), shortcuts);
      holder.append(make('h3', t('Spinal levels'), 'region-heading'), nav);
      const more = make('div', '', 'spine-steps');
      const index = study.pair ? study.start : null;
      if (study.pair) {
        for (const step of [-1, 1]) {
          const next = levels[index + step];
          const title = t(step < 0 ? 'Previous level' : 'Next level');
          const b = make('button', next?.interval || title);
          b.setAttribute('aria-label', title + (next ? ' · ' + next.interval : ''));
          b.disabled = !next;
          b.dataset.step = step;
          b.insertAdjacentHTML(step < 0 ? 'afterbegin' : 'beforeend', icon('arrow'));
          b.onclick = () => change(next.code, mode());
          more.append(b);
        }
      } else {
        const row = levels[{ all: 22, cervical: 0, thoracic: 11, lumbar: 22 }[study.area]];
        const b = make('button', row.interval + ' · ' + t('Spinal level'));
        b.insertAdjacentHTML('beforeend', icon('arrow'));
        b.onclick = () => change(row.code, mode());
        more.append(b);
      }
      holder.append(more);
      const group = make('details', '', 'nearby path-pieces spine-list');
      group.open = study.pair;
      group.append(make('summary', t('Structures') + ' · ' + study.ids.length));
      for (const key of study.ids) {
        const row = make('button', language.primary(catalog.book.get(key)));
        const level = spinePart(key);
        row.dataset.spinePart = key;
        row.append(make('small', t(level.label)));
        press(row, ui.part?.key === key);
        row.onclick = () => {
          setSheet(null);
          if (ui.focus !== ui.only) fit(ui.only);
          ctx.tap(key);
        };
        group.append(row);
      }
      holder.append(group);
    }
    function sync() {
      const current = mode();
      shell.classList.toggle('spine-study', !!current);
      $('spine-mode').hidden = !current;
      if (!current) return;
      const study = spineStudy(ui.only);
      const select = $('spine-select');
      if (select.lang !== document.documentElement.lang || !select.options.length) {
        select.lang = document.documentElement.lang;
        const title = (id) => language.primary(spineStudy(spineKey(id)));
        select.replaceChildren(new Option(title('all'), 'all'));
        for (const [id, en, ko, start, end] of spineAreas) {
          const region = document.createElement('optgroup');
          region.label = language.ko ? ko : en;
          region.append(new Option(title(id), id));
          for (const row of levels.slice(start, end + 1)) region.append(new Option(row.interval, row.code));
          select.append(region);
        }
      }
      select.value = study.area;
      const labels = language.ko ? ['전체', '경추', '흉추', '요추'] : ['Spine', 'Neck', 'Chest', 'Lumbar'];
      $('spine-mode').querySelector('span').textContent = study.pair
        ? study.name
        : labels[spineAreas.findIndex((r) => r[0] === study.area) + 1];
      for (const button of all('[data-spine]')) press(button, button.dataset.spine === current);
      $('reference-type').textContent = t('BodyParts3D 4.0 · Spine');
      $('stage-note').textContent = study.split
        ? t('Exploded diagram')
        : ui.cut
          ? t('Section')
          : language.primary(study);
    }
    function bind() {
      for (const b of all('[data-spine]')) b.onclick = () => change(spineStudy(ui.only).area, b.dataset.spine);
      $('spine-select').onchange = (e) => change(e.target.value, mode());
    }
    return { view, mode, change, sync, list, link, bind, describe };
  }

  function muscleExplorer(ctx) {
    const { ui, ref, scene, state, $, all, press, shell, catalog, saveView, fit, canUseMesh, camera } = ctx;
    const names = {
      surface: ['Surface', '표층'],
      deep: ['Deep', '심층'],
      vessels: ['Vessels', '혈관'],
      section: ['Section', '단면'],
    };
    const regions = {
      chest: [
        'Trace the fan of the pectoralis major from chest to arm. In Deep, find the serratus anterior along the ribs.',
        '가슴에서 위팔로 부채처럼 모이는 큰가슴근을 따라가 보세요. 심층에서는 갈비뼈를 감싼 앞톱니근을 찾을 수 있습니다.',
      ],
      scapula: [
        'Look beneath the trapezius to see how the two rhomboids connect the inner edge of the shoulder blade to the spine.',
        '등세모근 아래를 살펴보세요. 큰마름근과 작은마름근이 어깨뼈의 안쪽 가장자리를 척추와 잇습니다.',
      ],
      shoulder: [
        'The four rotator cuff muscles stabilize the head of the humerus. In Deep, rotate the shoulder to see the subscapularis on the front of the shoulder blade.',
        '회전근개를 이루는 네 근육이 위팔뼈 머리를 안정시킵니다. 심층에서 어깨를 돌려 어깨뼈 앞면의 어깨밑근을 찾아보세요.',
      ],
      upper: [
        'Compare the two heads of the biceps in front with the triceps behind the humerus. Deep reveals the brachialis beneath the biceps.',
        '위팔뼈 앞의 위팔두갈래근과 뒤의 위팔세갈래근을 비교해 보세요. 심층에서 두갈래근 아래의 위팔근이 보입니다.',
      ],
      elbow: [
        'Follow the triceps to the tip of the elbow. Turn to the front and compare where the biceps and brachialis attach to the forearm.',
        '팔꿈치 끝까지 위팔세갈래근을 따라가 보세요. 앞쪽으로 돌려 위팔두갈래근과 위팔근이 아래팔에 붙는 자리를 비교할 수 있습니다.',
      ],
      forearm: [
        'Turn the forearm to compare the flexors on the palm side with the extensors on the back. Trace the tendons past the wrist.',
        '아래팔을 돌려 손바닥 쪽 굽힘근과 손등 쪽 폄근을 비교하고 힘줄이 손목을 지나는 길을 따라가 보세요.',
      ],
      hand: [
        'Find the muscles at the base of the thumb. In Deep, look between the metacarpals for the interosseous muscles.',
        '엄지손가락 뿌리의 근육을 살펴보세요. 심층에서는 손허리뼈 사이의 뼈사이근을 찾을 수 있습니다.',
      ],
      hip: [
        'Look beneath the gluteus maximus for the short rotators of the hip. Follow the piriformis from the sacrum toward the femur.',
        '큰볼기근 아래에서 엉덩관절을 돌리는 짧은 근육을 찾아보세요. 궁둥구멍근은 엉치뼈에서 넙다리뼈 쪽으로 뻗습니다.',
      ],
      thigh: [
        'Follow the diagonal course of the sartorius. Look beneath the rectus femoris for the vastus intermedius against the femur.',
        '허벅지를 비스듬히 가로지르는 넙다리빗근을 따라가 보세요. 넙다리곧은근 밑에는 중간넓은근이 넙다리뼈에 붙어 있습니다.',
      ],
      knee: [
        'Locate the patella in front of the joint. In Deep, turn to the back to find the popliteus crossing the joint obliquely.',
        '관절 앞의 무릎뼈를 찾아보세요. 심층에서 뒤쪽으로 돌리면 관절을 비스듬히 가로지르는 오금근이 보입니다.',
      ],
      calf: [
        'Compare the two heads of the gastrocnemius. Look beneath them for the broad soleus and trace the Achilles tendon to the heel.',
        '장딴지근의 두 갈래를 비교해 보세요. 그 아래 넓은 가자미근을 찾고 아킬레스힘줄을 따라 발꿈치까지 내려가 보세요.',
      ],
      ankle: [
        'Find the bony prominences of the tibia and fibula. Follow the tendons that turn behind them on their way into the foot.',
        '정강뼈와 종아리뼈 끝이 튀어나온 복사뼈를 찾아보세요. 그 뒤에서 방향을 바꿔 발로 이어지는 힘줄을 따라가 보세요.',
      ],
      foot: [
        'Start on the sole and follow the flexors to the toes. Deep exposes the small muscles between the metatarsals.',
        '발바닥에서 발가락으로 이어지는 굽힘근을 따라가 보세요. 심층에서 발허리뼈 사이의 작은 근육을 살펴볼 수 있습니다.',
      ],
    };
    function whole() {
      const layers = scene.targetLayerOpacities;
      return (
        canUseMesh() &&
        state.activeScale === 2 &&
        !ui.only &&
        !state.subFocus &&
        layers.muscles > 0.95 &&
        layers.skeleton < 0.4
      );
    }
    function mode() {
      const study = muscleStudy(ui.only);
      return study && canUseMesh() ? (ui.cut ? 'section' : study.mode) : null;
    }
    function thickness() {
      const study = muscleStudy(ui.only);
      return ui.cut && study ? muscleThickness(study.area) : 0;
    }
    function view(key, aspect) {
      return muscleView(key, aspect, ui.cut, ui.depth, ui.flip, ui.axis);
    }
    function change(area, name = 'surface', left = false) {
      if (
        !ref ||
        scene.customMeshes.size ||
        typeof area !== 'string' ||
        typeof left !== 'boolean' ||
        !Object.hasOwn(names, name)
      )
        return false;
      const study = muscleStudy(muscleKey(area, left, name === 'section' ? 'surface' : name));
      if (!study || study.area !== area) return false;
      const before = muscleStudy(ui.only);
      const same = before?.area === area;
      const compare = same && ui.cut === (name === 'section') && (!ui.focus || ui.focus === ui.only);
      const flipSide = compare && before.left !== left;
      const part = ui.part && study.include(ui.part) ? ui.part : null;
      saveView();
      ctx.closeSearch();
      ctx.setSheet(null);
      if (!before || state.activeScale !== 2 || state.subFocus) ctx.setScale(2, true);
      Object.assign(ui, {
        only: study.key,
        focus: study.key,
        part,
        hover: null,
        where: null,
        hideRight: false,
        rotate: false,
        cut: name === 'section',
        cutOrigin: null,
      });
      press($('rotate'), false);
      $('mobile-selection').hidden = true;
      if (!compare) {
        Object.assign(ui, {
          free: false,
          restoredBasis: 0,
          depth: 0.5,
          flip: false,
          axis: muscleAreas[area].cut[4],
        });
        fit(study.key, !!before);
      } else if (flipSide) {
        // Preserve a manually chosen angle and magnification across sides.
        // The camera crosses the midline. The mesh comes from the opposite ID.
        const [x, y, z] = camera.target;
        if (ui.axis === 0) {
          ui.flip = !ui.flip;
          ui.depth = 1 - ui.depth;
        }
        ctx.fly({ target: [-x, y, z], yaw: -camera.azimuth }, true);
      }
      $('slice-depth').value = String(100 * ui.depth);
      const component =
        {
          chest: 'pectorals',
          scapula: 'erector_spinae',
          shoulder: 'deltoids',
          hip: 'glutes',
          thigh: 'quadriceps',
          knee: 'quadriceps',
          calf: 'gastrocnemius',
          ankle: 'gastrocnemius',
          foot: 'gastrocnemius',
        }[area] || 'biceps_triceps';
      ctx.selectComponent('muscle_' + component);
      return true;
    }
    function caption(study) {
      const label = names[ui.cut ? 'section' : study.mode][language.ko ? 1 : 0];
      return ui.cut
        ? label + ' · ' + Math.round(1000 * thickness()) + ' mm'
        : label + ' · ' + t('Reference anatomy');
    }
    function describe(study) {
      if (ui.cut)
        return language.ko
          ? '깊이를 움직여 뼈와 근육의 단면을 비교하고, 절편을 돌려 뒷면을 살펴보세요. 단면은 모형을 따르며 조직 무늬와 색은 설명용입니다.'
          : 'Slide the section along the model, then rotate the slice to see its other face. The cut follows the meshes. Tissue patterns and colors are illustrative.';
      if (study.mode === 'vessels')
        return language.ko
          ? '뼈를 기준으로 빨간 동맥과 파란 정맥의 경로를 비교해 보세요. 원자료의 일부 가지만 표시하며 중간에 끊어진 곳이 있습니다.'
          : 'Use the bones as landmarks to compare arteries in red and veins in blue. The source includes only some branches and has gaps along their course.';
      return (
        regions[study.area][language.ko ? 1 : 0] +
        (language.ko
          ? ' 섬유의 방향과 힘줄로 이어지는 색 변화는 설명용입니다.'
          : ' Fiber direction and the pale transitions to tendon are illustrative.')
      );
    }
    function gallery(holder, make) {
      const nav = make('div', '', 'vascular-regions');
      for (const [area, region] of Object.entries(muscleAreas)) {
        const button = make('button', '');
        button.dataset.muscleRegion = area;
        const src = chapterImages['muscles-' + area];
        if (src) {
          const image = new Image(54, 54);
          image.alt = '';
          image.decoding = 'async';
          image.src = src;
          button.append(image);
        }
        button.append(make('span', language.ko ? region.ko : region.name));
        button.onclick = () => change(area);
        nav.append(button);
      }
      holder.append(make('h3', t('Explore by region'), 'region-heading'), nav);
    }
    function list(holder, make) {
      const study = muscleStudy(ui.only);
      if (!study) return gallery(holder, make);
      const group = make('details', '', 'nearby path-pieces spine-list');
      group.open = true;
      const ids = [...new Set(study.labels.concat(study.ids))];
      group.append(make('summary', t('Structures') + ' · ' + ids.length));
      for (const key of ids) {
        const row = make('button', language.primary(catalog.book.get(key)));
        row.dataset.musclePart = key;
        row.append(make('small', key));
        press(row, ui.part?.key === key);
        row.onclick = () => {
          ctx.setSheet(null);
          if (ui.focus !== ui.only) fit(ui.only);
          ctx.tap(key);
        };
        group.append(row);
      }
      holder.append(group);
    }
    function sync() {
      const study = muscleStudy(ui.only);
      const active = mode(),
        visible = !!active || whole();
      shell.classList.toggle('muscle-study', visible);
      $('muscle-mode').hidden = !visible;
      if (!visible) return;
      const select = $('muscle-select');
      if (select.lang !== document.documentElement.lang || !select.options.length) {
        select.lang = document.documentElement.lang;
        select.replaceChildren(new Option(t('Whole body'), 'all'));
        for (const [id, r] of Object.entries(muscleAreas))
          select.append(new Option(language.ko ? r.ko : r.name, id));
      }
      select.value = study?.area || 'all';
      const label = $('muscle-mode').querySelector('span');
      const short = { hand: 'Hand', scapula: 'Scapula', chest: 'Chest' };
      label.textContent = study
        ? language.ko
          ? muscleAreas[study.area].ko
          : short[study.area] || muscleAreas[study.area].name
        : t('Explore by region');
      const side = $('muscle-side');
      side.hidden = !active;
      for (const b of all('[data-muscle]')) {
        b.hidden = !active;
        b.textContent = names[b.dataset.muscle][language.ko ? 1 : 0];
        press(b, b.dataset.muscle === active);
      }
      if (!study) return;
      side.textContent = language.ko ? (study.left ? '좌' : '우') : study.left ? 'L' : 'R';
      side.title = language.ko
        ? study.left
          ? '오른쪽 보기'
          : '왼쪽 보기'
        : study.left
          ? 'Show right side'
          : 'Show left side';
      side.setAttribute('aria-label', language.primary(study) + ' · ' + side.title);
      $('reference-type').textContent = 'BodyParts3D 4.0 · ' + t('Muscles');
      $('stage-note').textContent =
        language.primary(study) +
        ' · ' +
        names[active][language.ko ? 1 : 0] +
        (ui.cut ? ' ' + Math.round(thickness() * 1000) + ' mm' : '');
    }
    function bind() {
      const current = () => muscleStudy(ui.only);
      for (const b of all('[data-muscle]'))
        b.onclick = () => change(current().area, b.dataset.muscle, current().left);
      $('muscle-side').onclick = () => change(current().area, mode(), !current().left);
      $('muscle-select').onchange = (e) =>
        e.target.value === 'all'
          ? ctx.openChapter('muscles')
          : change(e.target.value, mode() || 'surface', current()?.left);
    }
    return { mode, whole, change, view, thickness, caption, describe, list, bind, sync };
  }
  function skinExplorer(ctx) {
    const { $, ui, press, all, showSkin, shell } = ctx;
    const name = (v) => (language.ko ? v.ko : v.name);
    const caption = (v) => (language.ko ? v.short : v.caption);
    const current = () => (ui.study && !ui.only && !ui.splitSkin ? skinDetail(ui.focus) : null);
    function gallery(holder, make) {
      const detail = current();
      const nav = make('div', '', 'vascular-regions skin-regions');
      for (const view of skinDetails.values()) {
        const button = make('button', '');
        button.dataset.skinView = view.key;
        button.title = name(view);
        button.setAttribute('aria-label', name(view));
        if (view === detail) button.setAttribute('aria-current', 'true');
        const src = chapterImages[view.key];
        if (src) {
          const image = new Image(67, 67);
          image.alt = '';
          image.decoding = 'async';
          image.src = src;
          button.append(image);
        }
        // These shorthands label the close-up, not a new anatomical part.
        const label = document.createElement('span');
        label.textContent = caption(view);
        button.append(label);
        button.onclick = () => showSkin(view.key);
        nav.append(button);
      }
      holder.append(make('h3', t('Skin close-ups'), 'region-heading'), nav);
    }
    function sync() {
      const detail = current();
      const active = ui.study && !ui.only;
      shell.classList.toggle('skin-volume', active);
      shell.classList.toggle('skin-detail', !!detail);
      $('skin-mode').hidden = !active;
      if (!active) return;
      const select = $('skin-select');
      const label = $('skin-mode').querySelector('span');
      if (select.lang !== document.documentElement.lang || !select.options.length) {
        select.lang = document.documentElement.lang;
        select.replaceChildren(new Option(t('Skin & hair'), 'all'));
        for (const view of skinDetails.values()) select.append(new Option(name(view), view.key));
      }
      select.value = detail?.key || 'all';
      label.textContent = detail ? caption(detail) : t('Close-ups');
      for (const b of all('[data-skin-mode]'))
        press(b, b.dataset.skinMode === (ui.inside ? 'inside' : ui.splitSkin ? 'split' : 'solid'));
      if (detail) $('stage-note').textContent = caption(detail) + (ui.cut ? ' · ' + t('Section') : '');
    }
    function bind() {
      $('skin-select').onchange = (e) => (e.target.value === 'all' ? showSkin() : showSkin(e.target.value));
    }
    return { sync, bind, current, gallery };
  }
  function digestiveExplorer(ctx) {
    const {
      ui,
      ref,
      shell,
      scene,
      state,
      camera,
      $,
      all,
      press,
      catalog,
      setSheet,
      saveView,
      refresh,
      fit,
      canUseMesh,
    } = ctx;
    const navigation = [
      [
        ['tract', 'Tract', '소화관'],
        ['abdomen', 'Abdomen', '복부'],
        ['upper', 'Upper GI', '상부'],
      ],
      [
        ['oral', 'Mouth', '구강'],
        ['mouth', 'Gums', '잇몸'],
        ['tongue', 'Tongue', '혀'],
      ],
      [
        ['stomach', 'Stomach', '위'],
        ['section', 'Section', '단면'],
        ['gastric', 'Vessels', '혈관'],
      ],
      [
        ['small', 'Small bowel', '소장'],
        ['jejunum', 'Jejunum', '공장'],
        ['ileum', 'Ileum', '회장'],
      ],
      [
        ['colon', 'Colon', '대장'],
        ['bands', 'Bands', '결장띠'],
      ],
      [
        ['mesentery', 'Mesentery', '장간막'],
        ['mesenteric', 'Vessels', '혈관'],
      ],
      [
        ['pancreas', 'Pancreas', '췌장'],
        ['ducts', 'Ducts', '췌관'],
        ['pancreatic', 'Vessels', '혈관'],
      ],
    ];
    const categories = navigation.flatMap((group) => group.map(([mode]) => [mode, group]));
    const family = new Map(categories);
    const title = (name) =>
      name === 'section' ? (language.ko ? '위 단면' : 'Stomach section') : language.primary(gutModes[name]);
    function mode() {
      const study = gutStudy(ui.only);
      if (!study || !canUseMesh()) return null;
      return study.mode === 'stomach' && ui.cut ? 'section' : study.mode;
    }
    function change(name, selected = null) {
      if (!ref || scene.customMeshes.size || !family.has(name)) return false;
      const stomach = name === 'section',
        oral = name === 'oral';
      const next = gutModes[stomach ? 'stomach' : name];
      const requested = selected && ref.byKey.get(selected);
      if (selected && (!requested || !next.include(requested))) return false;
      const before = mode();
      const match = before !== name && family.get(before) === family.get(name);
      const keep = match && ui.part && next.include(ui.part);
      const compare =
        match &&
        ['tract', 'abdomen', 'stomach', 'section', 'pancreas', 'ducts', 'pancreatic'].includes(name) &&
        !['upper', 'gastric'].includes(before) &&
        !camera._fly &&
        (!ui.focus || ui.focus === ui.only);
      saveView();
      ctx.closeSearch();
      setSheet(null);
      if (!before || state.activeScale !== 3 || state.subFocus) ctx.setScale(3, true);
      Object.assign(ui, {
        only: next.key,
        focus: next.key,
        part: requested || (keep ? ui.part : null),
        hover: null,
        where: null,
        free: false,
        hideRight: false,
        cut: stomach || oral,
        depth: stomach ? 0.64 : oral ? 0.48 : 0.5,
        axis: oral ? 0 : 2,
        flip: false,
        rotate: false,
        restoredBasis: 0,
      });
      press($('rotate'), false);
      $('slice-depth').value = String(Math.round(ui.depth * 100));
      $('mobile-selection').hidden = true;
      if (!compare) fit(next.key);
      refresh();
      return true;
    }
    function gallery(holder, make) {
      const current = mode();
      const nav = make('div', '', 'vascular-regions gut-regions');
      const views = ['oral', 'upper', 'stomach', 'small', 'colon', 'mesentery', 'pancreas', 'tract', 'abdomen'];
      for (const name of views) {
        const label =
          name === 'upper'
            ? language.ko
              ? '상부 소화관'
              : 'Upper GI'
            : name === 'pancreas'
              ? t('Pancreas')
              : name === 'tract'
                ? t('Tract')
                : name === 'abdomen'
                  ? t('Abdomen')
                  : name === 'small'
                    ? t('Small bowel')
                    : name === 'colon'
                      ? t('Colon')
                      : name === 'mesentery'
                        ? t('Mesentery')
                        : title(name);
        const button = make('button', '');
        button.dataset.gutView = name;
        button.title = title(name);
        const exact = views.includes(current) ? name === current : family.get(current) === family.get(name);
        if (exact) button.setAttribute('aria-current', 'true');
        const image = new Image(54, 54);
        image.alt = '';
        image.decoding = 'async';
        image.src = chapterImages['gut-' + name] || chapterImages.digestion;
        button.append(image, make('span', label));
        button.onclick = () => change(name);
        nav.append(button);
      }
      holder.append(make('h3', t('Digestive anatomy'), 'region-heading'), nav);
    }
    function list(holder, make) {
      const study = gutStudy(ui.only);
      if (!study) return;
      gallery(holder, make);
      const group = make('details', '', 'nearby path-pieces gut-list');
      const items = ref.parts.filter(study.include);
      group.append(make('summary', t('Structures') + ' · ' + items.length));
      group.open = !ui.part && items.length <= 10;
      for (const p of items) {
        const row = make('button', language.primary(catalog.book.get(p.key)));
        row.dataset.gutPart = p.key;
        row.append(make('small', toothCode(p.key) ? 'FDI ' + toothCode(p.key) : p.key));
        press(row, p === ui.part);
        row.onclick = () => {
          setSheet(null);
          if (ui.focus !== ui.only) fit(ui.only);
          ctx.tap(p.key);
        };
        group.append(row);
      }
      holder.append(group);
    }
    function openFrom(p, holder, make) {
      const target = !p
        ? 'mouth'
        : ['mouth', 'tongue', 'oral', 'stomach', 'upper', 'colon', 'small', 'pancreas', 'ducts', 'mesentery'].find(
            (k) => gutModes[k].include(p),
          );
      const link = make('button', target === 'mouth' ? 'Teeth & gums' : 'Explore digestion', 'open-related');
      link.insertAdjacentHTML('beforeend', icon('arrow'));
      link.onclick = () => change(target || 'tract', target && p ? p.key : null);
      holder.append(link);
    }
    let locale = null;
    function sync() {
      const current = mode();
      shell.classList.toggle('gut-study', !!current);
      $('gut-mode').hidden = !current;
      if (!current) return;
      const picker = $('gut-select');
      if (locale !== language.ko) {
        locale = language.ko;
        picker.replaceChildren();
        for (const entries of navigation) {
          const row = document.createElement('optgroup');
          row.label = title(entries[0][0]);
          for (const [key] of entries) row.append(new Option(title(key), key));
          picker.append(row);
        }
      }
      picker.value = current;
      const tabs = family.get(current);
      all('#gut-mode button').forEach((button, i) => {
        button.hidden = i >= tabs.length;
        if (button.hidden) return;
        const [key, en, ko] = tabs[i];
        button.dataset.gut = key;
        button.textContent = language.ko ? ko : en;
        button.title = title(key);
        press(button, current === key);
      });
      $('reference-type').textContent = t('BodyParts3D 4.0 · Digestion');
      $('stage-note').textContent = ui.cut ? t('Section') : title(current);
    }
    function bind() {
      $('gut-select').onchange = (e) => change(e.target.value);
      for (const b of all('#gut-mode button')) b.onclick = () => change(b.dataset.gut);
    }
    return { mode, change, sync, bind, list, openFrom };
  }

  // The stage selector and inspector gallery share a single ordering.
  // Keep the native select for keyboard and mobile navigation.
  function studyGallery(
    ctx,
    {
      prefix,
      label,
      className,
      views,
      mode,
      change,
      getStudy,
      imageOf,
      legend,
      parts = (ref) => ref.parts,
      credit = 'BodyParts3D · Reference',
    },
  ) {
    const { ui, ref, shell, $, press, catalog, setSheet, fit } = ctx;
    const get = (id) => $(prefix + '-' + id);
    function list(holder, make) {
      const current = mode();
      if (!current) return;
      const nav = make('div', '', 'vascular-regions study-regions');
      const title = t(label);
      nav.setAttribute('role', 'group');
      nav.setAttribute('aria-label', title);
      for (const study of views) {
        const label = language.ko ? study.small : study.thumb;
        const button = make('button', '');
        button.dataset[prefix + 'View'] = study.key;
        button.title = language.primary(study);
        button.setAttribute('aria-label', button.title);
        if (study.key === current) button.setAttribute('aria-current', 'true');
        const image = new Image(54, 54);
        image.alt = '';
        image.decoding = 'async';
        image.src = imageOf(study.key);
        button.append(image, make('span', label));
        button.onclick = () => change(study.key);
        nav.append(button);
      }
      const study = getStudy(current);
      if (study && legend) legend(study, holder, make);
      if (study) {
        const group = make('details', '', 'nearby path-pieces study-list');
        const items = parts(ref).filter(study.include);
        group.append(make('summary', t('Structures') + ' · ' + items.length));
        for (const p of items) {
          const row = make('button', language.primary(catalog.book.get(p.key)));
          row.dataset[prefix + 'Part'] = p.key;
          const finish = study.colors && partFinish(p);
          if (finish) row.style.setProperty('--swatch', 'rgb(' + finish.slice(0, 3).join(',') + ')');
          row.append(make('small', p.key));
          press(row, p === ui.part);
          row.onclick = () => {
            setSheet(null);
            if (ui.focus !== ui.only) fit(ui.only);
            ctx.tap(p.key);
          };
          group.append(row);
        }
        holder.append(group);
      }
      holder.append(make('h3', title, 'region-heading'), nav);
    }
    let locale = null;
    function sync() {
      const current = mode();
      shell.classList.toggle(className, !!current);
      const bar = get('mode');
      bar.hidden = !current;
      if (!current) return;
      const picker = get('select');
      if (locale !== language.ko) {
        locale = language.ko;
        picker.replaceChildren(...views.map((entry) => new Option(language.primary(entry), entry.key)));
      }
      const index = views.findIndex((entry) => entry.key === current);
      picker.value = current;
      const prev = views[(index - 1 + views.length) % views.length];
      const next = views[(index + 1) % views.length];
      for (const [button, item] of [
        [get('back'), prev],
        [get('next'), next],
      ]) {
        button.title = language.primary(item);
        button.setAttribute('aria-label', button.title);
        button.onclick = () => change(item.key);
      }
      get('preview').src = imageOf(current);
      get('title').textContent = language.primary(views[index]);
      get('count').textContent = index + 1 + ' / ' + views.length;
      if (getStudy(current)) {
        $('reference-type').textContent = t(credit);
        $('stage-note').textContent = ui.cut ? t('Section') : t(label);
      }
    }
    function bind() {
      get('select').onchange = (e) => change(e.target.value);
    }
    return { mode, change, list, sync, bind };
  }
  function cardiacExplorer(ctx) {
    const { ui, ref, state, scene, $, press, setSheet, saveView, refresh, fit, canUseMesh } = ctx;
    const views = [
      { key: 'heart', caption: 'Heart exterior', ko: '심장 겉면', thumb: 'Exterior', small: '겉면' },
      { key: 'heart-section', caption: 'Inside the heart', ko: '심장 내부', thumb: 'Inside', small: '내부' },
      ...cardiacViews.values(),
    ];
    const imageOf = (key) => chapterImages[key === 'heart-section' ? 'valve' : key];
    function mode() {
      if (state.subFocus !== 'heart' || !canUseMesh() || ui.flow || ui.where) return null;
      if (cardiacStudy(ui.only)) return ui.only;
      return ui.only && ui.only !== 'organ_heart' ? null : ui.cut ? 'heart-section' : 'heart';
    }
    function change(key) {
      if (!ref || scene.customMeshes.size) return false;
      if (key === 'heart' || key === 'heart-section') {
        if (!ctx.visit('organ_heart')) return false;
        if (key === 'heart-section') {
          ctx.framePreset(ctx.activeCamera(), true);
          ctx.changeCut(true);
          refresh();
        }
        return true;
      }
      const study = cardiacStudy(key);
      if (!study) return false;
      saveView();
      ctx.closeSearch();
      setSheet(null);
      // A shared pose makes the two vessel overlays directly comparable
      // after orbiting, but each has its own reproducible opening angle.
      const sameFamily = study.outline && cardiacStudy(ui.only)?.outline;
      const preserve = sameFamily && ui.free && !ui.cut && !ctx.camera._fly;
      if (!mode()) ctx.setSubFocus('heart', true);
      Object.assign(ui, {
        only: key,
        focus: key,
        part: null,
        hover: null,
        where: null,
        free: !!preserve,
        hideRight: false,
        cut: !!study.normal,
        cutOrigin: null,
        depth: 0.5,
        axis: study.normal ? 3 : 2,
        flip: false,
        rotate: false,
        restoredBasis: 0,
      });
      press($('rotate'), false);
      $('slice-depth').value = '50';
      $('mobile-selection').hidden = true;
      if (!preserve) fit(key);
      refresh();
      return true;
    }
    return studyGallery(ctx, {
      prefix: 'heart',
      label: 'Heart views',
      className: 'cardiac-study',
      views,
      mode,
      change,
      getStudy: cardiacStudy,
      imageOf,
    });
  }
  function neuralExplorer(ctx, brainMode, change) {
    const quick = [
      {
        key: 'surface',
        image: 'brain',
        caption: 'Cortical surface',
        ko: '대뇌 겉면',
        thumb: 'Cortex',
        small: '겉면',
      },
      {
        key: 'midline',
        image: 'brain-section',
        caption: 'Midsagittal section',
        ko: '정중 단면',
        thumb: 'Midline',
        small: '정중 단면',
      },
      {
        key: 'arteries',
        image: 'brain-arteries',
        caption: 'Cerebral arteries',
        ko: '뇌동맥',
        thumb: 'Arteries',
        small: '뇌동맥',
      },
      {
        key: 'circle',
        image: 'brain-circle',
        caption: 'Circle of Willis',
        ko: '윌리스동맥고리',
        thumb: 'Circle',
        small: '동맥고리',
      },
    ];
    const views = [...quick, ...brainViews.values()];
    const imageOf = (key) => chapterImages[quick.find((v) => v.key === key)?.image || key];
    function mode() {
      const current = brainMode();
      return current === 'section' ? 'midline' : current;
    }
    function legend(study, holder, make) {
      if (study.key !== 'brain-lobes') return;
      const key = make('ul', '', 'cortex-legend');
      for (const [en, ko, color] of corticalAreas) {
        const name = make('li', language.ko ? ko : en);
        name.style.setProperty('--swatch', 'rgb(' + color.join(',') + ')');
        key.append(name);
      }
      holder.append(key);
    }
    return studyGallery(ctx, {
      prefix: 'brain',
      label: 'Brain views',
      className: 'brain-study',
      views,
      mode,
      change,
      getStudy: brainStudy,
      imageOf,
      legend,
    });
  }
  function eyeExplorer(ctx) {
    const {
      ui,
      ref,
      shell,
      scene,
      state,
      camera,
      $,
      all,
      press,
      catalog,
      setSheet,
      saveView,
      refresh,
      fit,
      canUseMesh,
    } = ctx;
    const modes = {
      globe: 'eye_globe',
      section: 'eye_globe',
      retina: 'eye_retina',
      layers: 'eye_optics',
      muscles: 'eye_muscles',
    };
    function mode() {
      if (!canUseMesh()) return null;
      if (ui.only === 'eye_globe') return ui.cut ? 'section' : 'globe';
      return Object.keys(modes).find((k) => modes[k] === ui.only) || null;
    }
    function view(key, w) {
      if (key === 'eye_optics') {
        // Steepen the optical axis in portrait so all four planes remain in frame.
        const t = MathLib.clamp((1.26 - w) / 0.63, 0, 1);
        return {
          target: [0.0296, 1.596, 0.073],
          radius: (0.092 + 0.004 * t) / Math.min(1, w / (1.13 - 0.102 * t)),
          yaw: 0.798 - 0.146 * t,
          pitch: 0.35 + 0.38 * t,
          fovDeg: 33,
        };
      }
      const scale = Math.min(1, w);
      if (key === 'eye_muscles')
        return { target: [0.0258, 1.6, 0.052], radius: 0.104 / scale, yaw: 1.004, pitch: 0.219, fovDeg: 35 };
      if (key === 'eye_retina')
        return { target: [0.0292, 1.5962, 0.059], radius: 0.049 / scale, yaw: 0, pitch: 0.016, fovDeg: 35 };
      if (ui.cut && ui.axis === 0)
        return {
          target: [0.0291, 1.596, 0.062],
          radius: 0.05 / scale,
          yaw: (ui.flip ? -1 : 1) * 1.28,
          pitch: 0.15,
          fovDeg: 35,
        };
      return { target: [0.0294, 1.596, 0.062], radius: 0.051 / scale, yaw: 0.2, pitch: 0.075, fovDeg: 35 };
    }
    let opening = null;
    function spread() {
      if (ui.only !== 'eye_optics') return null;
      if (!camera._fly || camera._fly !== opening) return 1;
      return MathLib.Easing.cubicInOut(opening.elapsed / opening.duration);
    }
    function change(name) {
      if (!ref || scene.customMeshes.size || !Object.hasOwn(modes, name)) return false;
      const key = modes[name];
      const section = name === 'section',
        retina = name === 'retina';
      const separate = name === 'layers' && ui.only === 'eye_globe';
      saveView();
      ctx.closeSearch();
      setSheet(null);
      if (!canUseMesh() || state.activeScale !== 4 || !eyeStudy(ui.only)) ctx.setScale(4, true);
      Object.assign(ui, {
        only: key,
        focus: key,
        part: null,
        hover: null,
        where: null,
        hideRight: false,
        free: false,
        cut: section || retina,
        axis: section ? 0 : 2,
        depth: section ? 0.52 : retina ? 0.48 : 0.5,
        flip: false,
        rotate: false,
        restoredBasis: 0,
      });
      press($('rotate'), false);
      $('slice-depth').value = String(Math.round(ui.depth * 100));
      $('mobile-selection').hidden = true;
      refresh();
      fit(key);
      opening = separate ? camera._fly : null;
      return true;
    }
    function list(holder, make) {
      const landmarks = eyeLandmarks(ui.only, ui.cut);
      const pieces = make('details', '', 'nearby path-pieces eye-pieces');
      pieces.open = true;
      pieces.append(make('summary', t('Eye landmarks') + ' · ' + landmarks.length));
      for (const key of landmarks) {
        const item = catalog.book.get(key);
        const row = make('button', language.primary(item));
        row.dataset.eyePart = key;
        const finish = partFinish(item.part);
        const color = finish ? 'rgb(' + finish.slice(0, 3).join(',') + ')' : refGroups[item.part.group][1];
        row.style.setProperty('--swatch', color);
        row.append(make('small', key));
        press(row, ui.part?.key === key);
        row.onclick = () => {
          if (key === 'FJ1289' && !ui.cut && ui.only !== 'eye_optics') {
            ctx.visit(key);
            return;
          }
          setSheet(null);
          ctx.tap(key);
        };
        pieces.append(row);
      }
      holder.append(pieces);
    }
    function sync() {
      const current = mode();
      shell.classList.toggle('eye-study', !!current);
      $('eye-mode').hidden = !current;
      if (!current) return;
      for (const b of all('[data-eye]')) press(b, b.dataset.eye === current);
      $('reference-type').textContent = t('BodyParts3D 4.0 · Eye');
      $('stage-note').textContent = t(
        current === 'layers' ? 'Exploded diagram' : current === 'section' ? 'Section' : eyeStudy(ui.only).name,
      );
    }
    function bind() {
      for (const b of all('[data-eye]')) b.onclick = () => change(b.dataset.eye);
    }
    return { mode, change, view, spread, list, sync, bind };
  }
  function studioCell(ctx) {
    const { $, all, press, ui, state, scene, catalog, choose, setSheet, refreshFrame, framePreset, activeCamera } =
      ctx;
    let lastItems = [];
    const enabled = () => state.activeScale === 5;
    const component = (key) => enabled() && scene.nodeById.get(key)?.scale_level === 5;
    const visible = (key) =>
      component(key) && (!ui.only || ui.only === key) && (!ui.structure || key.startsWith('cell_'));
    function setMode(structure) {
      ui.structure = structure;
      ui.only = null;
      ui.focus = null;
      ui.free = false;
      framePreset(activeCamera());
      choose(structure ? 'cell_nucleus_chromatin' : 'pathway_mtor');
      setSheet(null);
      refreshFrame();
    }
    function draw(items, particles, render) {
      lastItems = items.filter((item) => visible(item.componentId));
      render(lastItems, ui.only || ui.structure ? [] : particles);
    }
    function sync() {
      $('cell-mode').hidden = !enabled();
      $('cell-rows').hidden = !enabled();
      if (!enabled()) return;
      $('anatomy-layers').hidden = true;
      $('layer-title').textContent = t(ui.structure ? 'Organelles' : 'Cellular signals');
      $('hwm-l5-pathway-legend').hidden = ui.structure || ui.read !== 'metrics';
      for (const b of all('[data-cell]')) press(b, (b.dataset.cell === 'structure') === ui.structure);
      for (const b of all('[data-cell-node]')) {
        const key = b.dataset.cellNode;
        b.hidden = ui.structure && key.startsWith('pathway_');
        press(b, key === scene.selectedComponentId);
      }
    }
    function bind() {
      for (const b of all('[data-cell]')) b.onclick = () => setMode(b.dataset.cell === 'structure');
      const holder = $('cell-rows');
      for (const { key, caption } of catalog.entries) {
        const n = scene.nodeById.get(key);
        if (n?.scale_level !== 5) continue;
        const btn = document.createElement('button');
        btn.dataset.cellNode = key;
        btn.textContent = caption;
        btn.style.setProperty('--tint', 'rgb(' + n.base_color.map((c) => Math.round(c * 255)).join(',') + ')');
        btn.onclick = () => {
          if (ui.only || ui.focus) {
            ui.only = ui.focus = null;
            framePreset(activeCamera());
          }
          choose(key);
          setSheet(null);
        };
        holder.append(btn);
      }
    }
    return { draw, sync, bind, visible, component, setMode, items: () => lastItems };
  }
  function lungExplorer(ctx) {
    const {
      $,
      all,
      ui,
      ref,
      camera,
      state,
      press,
      shell,
      canUseMesh,
      selectComponent,
      saveView,
      setSheet,
      refresh,
      plane,
      framePreset,
      activeCamera,
      catalog,
    } = ctx;
    const active = () => canUseMesh() && (ui.only === 'organ_lungs' || !!ref.byKey.get(ui.only)?.lungStudy);
    const whole = () => active() && ui.only === 'organ_lungs';
    const separated = () => whole() && ui.lungMode === 'split';
    let transition = null;
    function distance() {
      const end = Number(separated());
      const flight = camera._fly;
      if (!flight || transition?.flight !== flight) return end;
      return MathLib.lerp(transition.start, end, MathLib.Easing.cubicInOut(flight.elapsed / flight.duration));
    }
    function draw(motion) {
      const only = ref.byKey.get(ui.only);
      const mask = only ? { [only.group]: 1 } : lungMask(mode(), ref.lungs.parts);
      ref.render(camera, {
        lung: true,
        spread: distance(),
        layers: { organs: 1 },
        mask,
        only,
        selected: ui.part,
        hover: ui.hover,
        plane: plane(),
        level: 3,
        motion,
        quality: state.isSoftwareRenderer ? 0.72 : 1.18,
      });
      if (!camera._fly) transition = null;
    }
    function airwayView(key, w) {
      switch (key) {
        case 'larynx':
          return {
            target: [-0.00066, 1.491, 0.016],
            radius: 0.106 / Math.min(1, w * 1.12),
            yaw: 0.64,
            pitch: 0.26,
            fovDeg: 37,
          };
        case 'vocal_folds':
          return {
            target: [-0.00068, 1.484, 0.0154],
            radius: 0.045 / Math.min(1, w * 1.21),
            yaw: 0,
            pitch: 1.455,
            fovDeg: 36,
          };
        case 'pulmonary_arteries':
        case 'pulmonary_veins':
          return {
            target: [0.001, 1.318, 0.008],
            radius: 0.449 / Math.min(1, w * 0.927),
            yaw: -0.324,
            pitch: 0.116,
            fovDeg: 37,
          };
        case 'pulmonary_vessels':
          return {
            target: [0, 1.33, 0.012],
            radius: 0.526 / Math.min(1, w * 0.99),
            yaw: -0.324,
            pitch: 0.116,
            fovDeg: 37,
          };
        default:
          return {
            target: [0, 1.351, 0.01],
            radius: 0.576 / Math.min(1, w * 1.08),
            yaw: -0.21,
            pitch: 0.06,
            fovDeg: 37,
          };
      }
    }
    const circulation = (key) => !!airwayStudy(key) && key.startsWith('pulmonary_');
    function airwayChange(key, record = true) {
      if (!canUseMesh() || !airwayStudy(ui.only) || !airwayStudy(key)) return false;
      if (record && key === ui.only && !ui.part && !ui.cut && !ui.free) return true;
      if (record) saveView();
      const compare = circulation(key) && circulation(ui.only) && !ui.cut && (!ui.focus || ui.focus === ui.only);
      Object.assign(ui, {
        only: key,
        focus: key,
        part: null,
        where: null,
        hover: null,
        cut: false,
        axis: 2,
        depth: 0.5,
        flip: false,
        free: compare && ui.free,
        restoredBasis: 0,
        hideRight: false,
        rotate: false,
      });
      $('slice-depth').value = '50';
      $('mobile-selection').hidden = true;
      press($('rotate'), false);
      setSheet(null);
      selectComponent('organ_lungs');
      refresh();
      // Hold the pose when comparing arterial and venous paths.
      if (!compare) framePreset(activeCamera());
      return true;
    }
    function airwayList(holder, make) {
      const { landmarks } = airwayStudy(ui.only);
      const pieces = make('details', '', 'nearby path-pieces airway-pieces');
      pieces.open = true;
      pieces.append(make('summary', t('Airway landmarks') + ' · ' + landmarks.length));
      for (const key of landmarks) {
        const item = catalog.book.get(key);
        const row = make('button', language.primary(item));
        row.dataset.airwayPart = key;
        const finish = partFinish(item.part);
        const color = finish ? 'rgb(' + finish.slice(0, 3).join(',') + ')' : refGroups[item.part.group][1];
        row.style.setProperty('--swatch', color);
        row.append(make('small', key));
        press(row, ui.part?.key === key);
        row.onclick = () => {
          setSheet(null);
          ctx.tap(key);
        };
        pieces.append(row);
      }
      holder.append(pieces);
    }
    function mode() {
      return whole() ? (ui.cut && ui.lungMode === 'surface' ? 'section' : ui.lungMode) : null;
    }
    function change(key, reset = false, record = true) {
      const study = lungStudy(key);
      if (!active() || !study) return false;
      const before = lungStudy(mode());
      const section = study.axis !== undefined;
      const compare = before && before.pose === study.pose && !ui.cut && (!ui.focus || ui.focus === 'organ_lungs');
      if (!reset && key === mode() && !section && !ui.cut && !ui.part && !ui.free) return true;
      const start = distance();
      if (record) saveView();
      const depth = study.depth ?? 50;
      Object.assign(ui, {
        lungMode: key === 'section' ? 'surface' : key,
        only: 'organ_lungs',
        focus: 'organ_lungs',
        where: null,
        hover: null,
        part: null,
        cut: section,
        axis: study.axis ?? 2,
        depth: depth / 100,
        flip: false,
        cutOrigin: null,
        rotate: false,
        free: !!compare && ui.free,
        restoredBasis: 0,
        hideRight: false,
      });
      $('mobile-selection').hidden = true;
      $('slice-depth').value = String(depth);
      press($('rotate'), false);
      selectComponent('organ_lungs');
      setSheet(null);
      refresh();
      if (!compare) {
        framePreset(activeCamera());
        if (camera._fly) transition = { flight: camera._fly, start };
      }
      return true;
    }
    const gallery = studyGallery(ctx, {
      prefix: 'lung',
      label: 'Lung views',
      className: 'lobar-study',
      views: [...lungViews.values()],
      mode: () => (active() ? mode() || 'surface' : null),
      change,
      getStudy: () => null,
      imageOf: (key) => chapterImages[lungStudy(key).image],
    });
    function list(holder, make) {
      const current = lungStudy(mode());
      if (current?.blood) {
        const key = make('ul', '', 'cortex-legend lung-key');
        for (const p of ref.lungs.parts) {
          if (!p.pulmonaryVessel || !lungOpacity(current, p)) continue;
          const name = make('li', t(p.key === 'lung-artery' ? 'Pulmonary arteries' : 'Pulmonary veins'));
          name.style.setProperty('--swatch', refGroups[p.group][1]);
          key.append(name);
        }
        holder.append(key);
      }
      gallery.list(holder, make);
    }
    function bind() {
      gallery.bind();
      for (const b of all('[data-vessels]')) b.onclick = () => airwayChange(b.dataset.vessels);
      for (const b of all('[data-airway]')) b.onclick = () => airwayChange(b.dataset.airway);
      for (const b of all('[data-lung-mode]')) b.onclick = () => change(b.dataset.lungMode);
      if (!ref) return;
      for (const part of ref.lungs.parts) {
        const b = document.createElement('button');
        b.dataset.lungPart = part.key;
        b.style.setProperty('--tint', refGroups[part.group][1]);
        b.onclick = () => {
          if (!active()) return;
          if (lungOpacity(lungStudy(mode()), part) < 0.13) change(part.pulmonaryVessel ? 'tree' : 'surface');
          ctx.tap(part.key);
          setSheet(null);
        };
        $('lung-rows').append(b);
      }
    }
    function sync() {
      const visible = active();
      const airway = canUseMesh() && airwayStudy(ui.only);
      shell.classList.toggle('lung-study', !!(visible || airway));
      $('airway-mode').hidden = !airway;
      const vessels = airway && circulation(ui.only);
      $('pulmonary-key').hidden = !vessels || ui.cut;
      for (const b of all('[data-vessels]')) press(b, b.dataset.vessels === ui.only);
      for (const b of all('[data-airway]'))
        press(b, b.dataset.airway === (vessels ? 'pulmonary_vessels' : ui.only));
      if (airway) {
        $('reference-type').textContent = t('BodyParts3D 4.0 · Airways');
        $('stage-note').textContent = t(ui.cut ? 'Section' : airway.name);
      }
      gallery.sync();
      $('lung-rows').hidden = !visible;
      if (!visible) return;
      for (const b of all('[data-lung-mode]')) press(b, b.dataset.lungMode === mode());
      for (const b of all('[data-lung-part]')) {
        b.textContent = language.primary(catalog.book.get(b.dataset.lungPart));
        press(b, ui.part?.key === b.dataset.lungPart);
      }
      $('geometry-note').textContent = t('BodyParts3D 3.0 · separate lung atlas');
      $('anatomy-layers').hidden = true;
      $('layer-title').textContent = t('Lobes, airways and vessels');
      $('reference-type').textContent = t('BodyParts3D 3.0 · Lungs');
      $('stage-note').textContent = t(
        separated() ? 'Exploded diagram' : ui.cut ? 'Section' : !whole() ? 'Isolated' : '',
      );
    }
    function hasPlane() {
      return whole() && ui.cut && lungStudy(ui.lungMode)?.axis !== undefined;
    }
    function view(w) {
      const pose = lungView(mode() || 'surface', w);
      if (hasPlane()) {
        // Track the actual cut so sliding towards the camera doesn't
        // magnify the anatomy. Preserve the close-up at the right root.
        const section = plane();
        pose.target[ui.axis] = -section[3] / section[ui.axis];
        if (ui.flip) {
          if (ui.axis !== 1) pose.yaw += Math.PI;
          pose.pitch = -pose.pitch;
        }
      }
      return pose;
    }
    function orient(w) {
      if (lungStudy(ui.lungMode).axis !== ui.axis) {
        ui.lungMode = ['sagittal', 'axial', 'coronal'][ui.axis];
        refresh();
      }
      const pose = view(w);
      if (ui.free) {
        const target = [...camera.target];
        target[ui.axis] = pose.target[ui.axis];
        return { yaw: pose.yaw, pitch: pose.pitch, target };
      }
      return pose;
    }
    return {
      active,
      whole,
      separated,
      hasPlane,
      orient,
      view,
      draw,
      sync,
      bind,
      change,
      mode,
      list,
      airwayView,
      airwayChange,
      airwayList,
    };
  }

  function renalExplorer(ctx) {
    const {
      ref,
      state,
      ui,
      scene,
      $,
      camera,
      fit,
      press,
      saveView,
      refresh,
      canUseMesh,
      setSheet,
      selectComponent,
    } = ctx;
    const mode = () =>
      !state.subFocus && state.activeScale === 3 && canUseMesh() ? renalStudy(ui.only)?.key : null;
    const active = () => !!mode() || !!(canUseMesh() && ref.byKey.get(ui.only)?.renalStudy);
    const sources = (ref) => ref.renal.parts;
    const gallery = studyGallery(ctx, {
      prefix: 'renal',
      label: 'Renal anatomy',
      className: 'renal-study',
      views: [...renalViews.values()],
      mode,
      change,
      getStudy: renalStudy,
      imageOf: (key) => chapterImages[key],
      parts: sources,
      credit: 'HRA · Reference',
    });
    const text = {
      capsule: [
        'The fibrous capsule wraps the kidney. It is separated from the underlying cortex in the layer view.',
        '섬유성 피막은 신장 바깥을 둘러쌉니다. 층별 분리에서 안쪽 겉질과 비교해 보세요.',
      ],
      cortex: [
        'The outer cortex lies beneath the capsule. It extends inward as columns between the medullary pyramids.',
        '신장 겉질은 피막 안쪽에 있습니다. 피라미드 사이로 들어가는 겉질이 신장기둥입니다.',
      ],
      column: [
        'The renal columns are extensions of cortical tissue between the medullary pyramids.',
        '신장기둥은 겉질이 속질의 피라미드 사이로 뻗어 들어간 부분입니다.',
      ],
      hilum: [
        'Renal vessels and the collecting system pass through this medial opening. This study shows its surface.',
        '혈관과 소변이 나가는 길이 지나는 신장 안쪽의 입구입니다. 이 모형에서는 입구의 표면이 보입니다.',
      ],
      pyramid: [
        'The base of a renal pyramid faces the cortex. Its narrower end forms the papilla. The streaks illustrate that direction.',
        '신장피라미드의 밑면은 겉질을 향합니다. 좁아지는 끝은 유두를 이룹니다. 조직 결은 이 방향을 설명하기 위한 표현입니다.',
      ],
      papilla: [
        'Collecting ducts open at the papilla, the tip of a pyramid. The microscopic openings are not resolved in this model.',
        '신장피라미드의 끝인 유두로 집합관이 열립니다. 미세한 구멍은 이 모형에서 구분할 수 없습니다.',
      ],
    };
    function change(key) {
      const study = renalStudy(key);
      if (!study || !ref || scene.customMeshes.size) return false;
      const previous = renalStudy(ui.only);
      saveView();
      ctx.closeSearch();
      setSheet(null);
      if (!active()) ctx.setScale(3, true);
      const preserve =
        previous &&
        previous.side === study.side &&
        !ui.cut &&
        !study.normal &&
        ui.free &&
        !previous.offset &&
        !study.offset &&
        !camera._fly &&
        previous.frame[3] > 170 &&
        study.frame[3] > 170;
      Object.assign(ui, {
        only: key,
        focus: key,
        part: null,
        hover: null,
        where: null,
        free: !!preserve,
        hideRight: false,
        cut: !!study.normal,
        cutOrigin: null,
        depth: 0.5,
        axis: study.normal ? 3 : 2,
        flip: false,
        rotate: false,
        restoredBasis: 0,
        flow: 0,
      });
      selectComponent('organ_kidneys');
      press($('rotate'), false);
      $('slice-depth').value = '50';
      $('mobile-selection').hidden = true;
      if (!preserve) fit(key, !previous);
      refresh();
      return true;
    }
    function description(part) {
      return text[part.role][language.ko ? 1 : 0];
    }
    function draw(motion) {
      const study = renalStudy(ui.only);
      ref.render(camera, {
        renal: true,
        layers: { organs: 1 },
        only: ref.byKey.get(ui.only),
        selected: ui.part,
        hover: ui.hover,
        include: study?.include,
        guide: study?.outline,
        boneOffset: study?.offset,
        boneSpread: 1,
        beat: 0,
        plane: ctx.plane(),
        level: 3,
        motion,
        unlit: motion,
        quality: state.isSoftwareRenderer ? 0.72 : 1.18,
      });
    }
    function link(parent, make, title, go) {
      const button = make('button', title, 'open-related');
      button.insertAdjacentHTML('beforeend', icon('arrow'));
      button.onclick = go;
      parent.append(button);
      return button;
    }
    function preview(parent, make) {
      const open = link(parent, make, 'Inside the kidney', () => change('kidney-interior'));
      open.className = 'open-study renal-entry';
      const image = new Image(50, 50);
      image.alt = '';
      image.src = chapterImages['kidney-interior'];
      open.prepend(image);
    }
    function inspect(parent, make) {
      const p = ui.part;
      if (p?.peer) {
        const labels = ctx.catalog.book.get(p.peer);
        const mate = link(parent, make, language.primary(labels), () => {
          if (!mode()) {
            const view =
              p.role === 'pyramid' || p.role === 'papilla'
                ? p.side === 'l'
                  ? 'kidney-left-pyramids'
                  : 'kidney-right-pyramids'
                : p.side === 'l'
                  ? 'kidney-columns'
                  : 'kidney-hilum';
            change(view);
          }
          setSheet(null);
          ctx.tap(p.peer);
          fit(p.peer);
        });
        mate.dataset.renalPeer = p.peer;
        mate.title = t('Show paired surface');
      }
      if (!mode())
        link(parent, make, 'Open kidney section', () =>
          change(p?.side === 'r' ? 'kidney-right' : 'kidney-interior'),
        );
      gallery.list(parent, make);
      link(parent, make, 'Return to renal vessels', () => {
        ctx.visit('organ_kidneys');
        ctx.abdomen.change('vessels', false);
      });
      const attribution = make('details', '', 'nearby renal-credit');
      attribution.append(
        make('summary', 'Human Reference Atlas · CC BY 4.0'),
        make(
          'p',
          'Kristen Browne & Heidi Schlehlein (2024). 3D Reference Organ for Kidney, Male, Left and Right v1.3. HuBMAP CCF. NLM Visible Human Male.',
        ),
        make('p', 'DOI 10.48539/HBM759.JKKF.434 · 10.48539/HBM364.QTSC.334'),
        make(
          'p',
          'The kidney study uses a separate reference specimen. Adaptations include seam repairs, surface interpolation, colour and illustrative tissue shading.',
        ),
      );
      parent.append(attribution);
    }
    function sync() {
      gallery.sync();
      if (!active()) return;
      $('reference-type').textContent = t('HRA · Reference');
      if (renalStudy(ui.only)?.offset && !ui.cut) $('stage-note').textContent = t('Exploded diagram');
    }
    function bind() {
      gallery.bind();
      $('renal-open').onclick = () => change('kidney-interior');
    }
    return { mode, active, change, draw, sync, bind, description, inspect, preview };
  }

  function abdominalExplorer(ctx) {
    const {
      $,
      all,
      ui,
      ref,
      catalog,
      camera,
      state,
      shell,
      canUseMesh,
      press,
      saveView,
      setSheet,
      selectComponent,
      fit,
      refresh,
      tap,
    } = ctx;
    let flight = null;
    function organ() {
      if (!canUseMesh() || state.activeScale !== 3) return null;
      if (
        state.subFocus === 'liver' &&
        (!ui.only || ui.only === 'organ_liver' || abdominalStudy(ui.only)?.type <= 3)
      )
        return 'liver';
      if (!state.subFocus && (ui.only === 'organ_kidneys' || abdominalStudy(ui.only)?.type >= 4)) return 'kidneys';
      return null;
    }
    function mode() {
      const which = organ();
      if (!which) return null;
      if (which === 'kidneys' && ui.only === 'organ_kidneys' && ui.cut) return 'section';
      return abdominalStudy(ui.only)?.mode || 'surface';
    }
    function view(key, w) {
      switch (key) {
        case 'liver_segments':
          return {
            target: [-0.011, 1.184, 0.033],
            radius: 0.654 / Math.min(1, w * 0.775),
            yaw: -0.102,
            pitch: 0.113,
            fovDeg: 37,
          };
        case 'hepatic_vessels':
          return {
            target: [-0.011, 1.184, 0.033],
            radius: 0.374 / Math.min(1, w * 0.825),
            yaw: -0.15,
            pitch: 0.28,
            fovDeg: 37,
          };
        case 'biliary_tree':
          return {
            target: [-0.011, 1.184, 0.044],
            radius: 0.364 / Math.min(1, w * 0.855),
            yaw: -0.513,
            pitch: -0.36,
            fovDeg: 37,
          };
        case 'renal_vessels':
          return {
            target: [-0.006, 1.108, -0.005],
            radius: 0.293 / Math.min(1, w * 0.818),
            yaw: -0.248,
            pitch: 0.108,
            fovDeg: 36,
          };
        case 'urinary_tract':
          return {
            target: [0, 0.978, 0.009],
            radius: 0.757 / Math.min(1, w * 1.77),
            yaw: 0.18,
            pitch: -0.07,
            fovDeg: 36,
          };
        case 'organ_kidneys':
          return {
            target: [0, 1.107, -0.004],
            radius: 0.272 / Math.min(1, w * 0.8),
            yaw: ui.cut ? 0 : Math.PI,
            pitch: ui.cut ? 0 : 0.08,
            fovDeg: 38,
          };
        case 'organ_liver':
          return {
            target: [-0.011, 1.184, 0.033],
            radius: 0.393 / Math.min(1, w * 0.912),
            yaw: -0.23,
            pitch: 0.08,
            fovDeg: 37,
          };
      }
    }
    function change(next, record = true) {
      const which = organ();
      if (!which) return false;
      const liver = which === 'liver';
      const choices = liver
        ? { surface: null, segments: 'liver_segments', vessels: 'hepatic_vessels', ducts: 'biliary_tree' }
        : {
            surface: 'organ_kidneys',
            section: 'organ_kidneys',
            vessels: 'renal_vessels',
            urinary: 'urinary_tract',
          };
      if (!Object.hasOwn(choices, next)) return false;
      if (record) saveView();
      const start = spread();
      const only = choices[next],
        component = 'organ_' + which;
      Object.assign(ui, {
        only,
        focus: only,
        cut: next === 'section',
        hover: null,
        part: null,
        flip: false,
        axis: 2,
        depth: 0.5,
        where: null,
        free: false,
        restoredBasis: 0,
        hideRight: false,
        rotate: false,
      });
      press($('rotate'), false);
      $('slice-depth').value = '50';
      setSheet(null);
      selectComponent(component);
      refresh();
      if (only) fit(only);
      else ctx.framePreset(ctx.activeCamera());
      // The individual liver meshes keep the full-body coordinate system.
      // Only the camera flight into the segment plate moves them apart.
      flight = camera._fly && next === 'segments' ? { start, camera: camera._fly } : null;
      return true;
    }
    function spread() {
      if (ui.only !== 'liver_segments') return 0;
      if (!camera._fly || flight?.camera !== camera._fly) return 1;
      return MathLib.lerp(flight.start, 1, MathLib.Easing.cubicInOut(camera._fly.elapsed / camera._fly.duration));
    }
    function bind() {
      for (const b of all('[data-abdomen]')) b.onclick = () => change(b.dataset.abdomen);
    }
    function sync() {
      const which = organ(),
        active = mode();
      shell.classList.toggle('abdomen-study', !!which);
      shell.classList.toggle('segment-plate', ui.only === 'liver_segments');
      $('liver-mode').hidden = which !== 'liver';
      $('kidney-mode').hidden = which !== 'kidneys';
      if (!which) return;
      for (const b of all('[data-abdomen]')) press(b, b.dataset.abdomen === active);
      if (!ui.cut && abdominalStudy(ui.only)) $('stage-note').textContent = t(abdominalStudy(ui.only).name);
    }
    function inspect(section, make) {
      const study = abdominalStudy(ui.only);
      const liver = organ() === 'liver';
      const actions = liver
        ? [
            ['segments', 'Show liver segments'],
            ['vessels', 'Show hepatic vessels'],
            ['ducts', 'Show the bile ducts'],
          ]
        : [
            ['section', 'Kidney section'],
            ['vessels', 'Show renal vessels'],
            ['urinary', 'Explore the urinary tract'],
          ];
      const current = mode();
      if (!ui.part) {
        const next = actions.findIndex(([key]) => key === current) + 1;
        const [target, title] =
          current === 'surface'
            ? actions[0]
            : next && next < actions.length
              ? actions[next]
              : ['surface', 'View exterior'];
        const link = make('button', title, 'open-related');
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () => change(target);
        section.append(link);
      }
      if (!study) return;
      const plate = study.type === 1;
      const keys = plate
        ? [...ref.groups.get('liver').parts].sort((a, b) => a.segmentOrder - b.segmentOrder).map((p) => p.key)
        : study.keys;
      const pieces = make('details', '', 'nearby path-pieces abdominal-pieces');
      pieces.open = true;
      pieces.append(make('summary', t(plate ? 'Segment list' : 'Related structures') + ' · ' + keys.length));
      for (const key of keys) {
        const item = catalog.book.get(key);
        const row = make('button', language.primary(item));
        row.dataset.abdominalPart = key;
        row.style.setProperty('--swatch', plate ? item.part.segmentTint : refGroups[item.part.group][1]);
        row.append(make('small', key));
        press(row, ui.part?.key === key);
        row.onclick = () => {
          setSheet(null);
          tap(key);
        };
        pieces.append(row);
      }
      section.append(pieces);
    }
    return { organ, mode, view, change, spread, bind, sync, inspect };
  }

  function createExplorer(ctx) {
    const {
      state,
      scene,
      camera,
      canvas,
      renderer,
      setScale,
      setSubFocus,
      selectComponent,
      setAnimationPaused,
      animate,
      syncLayerSlidersUI,
      renderFrameNow,
      showToast,
    } = ctx;
    const $ = (id) => document.getElementById(id);
    const all = (s) => [...document.querySelectorAll(s)];
    const on = (id, fn) => $(id).addEventListener('click', fn);
    const press = (el, active) => el.setAttribute('aria-pressed', String(!!active));
    const shell = $('hwm-studio-root');
    const rootTemplate = ctx.isStandalone ? shell.cloneNode(true) : null;
    language.bind(shell);
    const small = window.matchMedia('(max-width: 980px), (max-height: 560px) and (orientation: landscape)');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const ref = renderer.webgl2 || renderer.ctx2d?.putImageData ? referenceRenderer(renderer) : null;
    const catalog = makeCatalog(scene, ref);
    const beforeRestore = renderer.onContextRestored;
    // Keep the dashboard usable when the GPU is unavailable.
    function renderStatus() {
      const lost = renderer.contextLost,
        offline = lost || (!renderer.webgl2 && !canUseMesh());
      $('show-code').hidden = lost || !canUseMesh();
      $('save-image').hidden = $('show-code').hidden;
      shell.classList.toggle('software-view', !renderer.webgl2 && !offline);
      $('rotate').disabled = $('freeze').disabled = !renderer.webgl2;
      const status = $('render-status');
      status.hidden = !offline;
      shell.classList.toggle('without-graphics', offline);
      shell.classList.toggle('lost-context', lost);
      canvas.tabIndex = offline ? -1 : 0;
      if (!offline) return;
      const image = status.querySelector('img');
      const art =
        !lost &&
        chapterImages[state.subFocus || [null, 'vascular', 'muscles', 'heart', 'brain'][state.activeScale]];
      if (art && image.getAttribute('src') !== art) image.src = art;
      image.hidden = !art;
      status.querySelector('strong').textContent = t(lost ? '3D view interrupted' : 'WebGL2 unavailable');
      status.querySelector('p').textContent = t(
        lost
          ? 'Your view will return when the graphics context recovers.'
          : ref
            ? 'This model needs WebGL2. You can still view the reference anatomy and explore readings.'
            : 'You can still search components and explore the readings. Use a browser with WebGL2 for 3D.',
      );
    }
    canvas.addEventListener('webglcontextlost', () => {
      resetVisibility();
      renderStatus();
    });
    renderer.onContextRestored = () => {
      ref?.prepare();
      renderStatus();
      beforeRestore();
      state.lastTs = 0;
      refreshFrame();
    };
    const ui = {
      structure: false,
      hover: null,
      part: null,
      study: false,
      inside: false,
      splitSkin: false,
      lungMode: 'surface',
      flow: 0,
      hiddenTissues: new Set(),
      only: null,
      where: null,
      cut: false,
      axis: 2,
      flip: false,
      depth: 0.5,
      rotate: false,
      focus: null,
      context: true,
      history: [],
      panel: 'index',
      read: 'metrics',
      sheet: null,
      free: false,
      hideRight: false,
      functional: false,
      initialized: false,
      queued: null,
      angle: 0,
      lastTime: 0,
      finishedFlight: false,
      lastPick: null,
      custom: false,
    };
    const entry = () =>
      ui.part
        ? catalog.book.get(ui.part.key)
        : partStudy(ui.only) ||
          eyeStudy(ui.only) ||
          catalog.concepts.get(ui.only) ||
          catalog.book.get(scene.selectedComponentId);
    const selectedKey = () => entry()?.key || '';
    const canUseMesh = () =>
      !!ref &&
      !scene.customMeshes.size &&
      state.activeScale !== 5 &&
      !state.subFocus?.endsWith('_fem') &&
      !ui.functional;
    const activeCamera = () =>
      Scenes5.CAMERA_PRESETS['L' + state.activeScale + (state.subFocus ? '_' + state.subFocus : '')] ||
      Scenes5.CAMERA_PRESETS.L1;
    const frameArea = shell.querySelector('.blueprint');
    const vf = () => Math.max(0.05, canvas.clientWidth / Math.max(1, frameArea.clientHeight));
    const clamp = MathLib.clamp;
    function inMotion() {
      return !!(camera._fly || ui.rotate || ui.motion);
    }
    function needsAnimation() {
      if (state.onWorld || document.hidden || renderer.contextLost || !renderer.webgl2 || pendingMesh()) return false;
      if (camera._fly || ui.rotate) return true;
      // Drag events and the settle timer already request their own frames.
      // Repeating an unchanged preview backs up the software GPU queue.
      if (ui.motion) return !state.isSoftwareRenderer;
      if (state.activeScale === 5 && (ui.structure || ui.only)) return false;
      if (!canUseMesh()) return true;
      if (ui.study || ui.where || ui.flow) return false;
      if (
        Object.entries(scene.targetLayerOpacities).some(
          ([k, v]) => Math.abs(v - (scene.layerOpacities[k] || 0)) > 0.003,
        )
      )
        return true;
      const isolated = ui.only || state.subFocus;
      if (vesselStudy(ui.only)) return false;
      if (isolated)
        return (
          isolated === 'heart' ||
          isolated === 'organ_heart' ||
          HEART_GROUPS.includes(ref.byKey.get(isolated)?.group)
        );
      if (state.isSoftwareRenderer && camera.radius > 0.98) return false;
      if (Math.abs(camera.target[1] - 1.31) > camera.radius * 0.4 + 0.145) return false;
      return scene.layerOpacities.organs > 0.12 || scene.layerOpacities.vasculature > 0.12;
    }
    function refreshFrame() {
      if (state.onWorld || !ui.initialized || ui.queued !== null || renderer.contextLost) return;
      if (state.animationPaused) {
        ui.queued = requestAnimationFrame(() => {
          ui.queued = null;
          if (!renderer.contextLost) renderFrameNow();
        });
      } else if (state.rafId === null) {
        if (state.paceTimer !== null) {
          clearTimeout(state.paceTimer);
          state.paceTimer = null;
        }
        state.rafId = requestAnimationFrame(animate);
      }
    }
    function fly(view, now) {
      const duration =
        now || reduce.matches || state.animationPaused || !renderer.webgl2
          ? 0
          : state.isSoftwareRenderer
            ? 0.32
            : 0.62;
      if (duration > 0) state.lastTs = 0;
      camera.flyTo(view, duration);
      refreshFrame();
    }
    function wholeBodyView() {
      return { target: [0, 0.86, 0.01], yaw: 0, pitch: 0, radius: 2.64 / Math.min(1, vf() * 2.16), fovDeg: 40 };
    }
    function baseView(v) {
      if (!canUseMesh())
        return { ...v, radius: (state.activeScale === 5 ? 1.28 : v.radius) / Math.min(1, vf() * 1.08) };
      const w = vf();
      if (ui.flow) return circulation.view(w);
      if (lung.whole()) return lung.view(w);
      if (renalStudy(ui.only)) return renalView(ui.only, w, ui.axis === 3 && ui.flip);
      if (cardiacStudy(ui.only)) return heartView(ui.only, w, ui.axis === 3 && ui.flip);
      if (gutStudy(ui.only)) return gutView(ui.only, w);
      if (skullStudy(ui.only)) return skull.view(ui.only, w);
      if (muscleStudy(ui.only)) return muscles.view(ui.only, w);
      if (spineStudy(ui.only) && !pendingMesh()) return spine.view(ui.only, w);
      if (eyeStudy(ui.only)) return eye.view(ui.only, w);
      if (brainMode()) return brainView(ui.only, w);
      if (abdomen.organ()) return abdomen.view(ui.only || 'organ_liver', w);
      if (ui.study && skinDetail(ui.focus)) return skinView(ui.focus, w);
      if (skinSeparated())
        return {
          target: [0, 0.00002, -0.00038],
          radius: 0.00976 / Math.min(1, w / (w < 0.94 ? 1.135 : 1.27)),
          yaw: 0.37,
          pitch: 0.26,
          fovDeg: 33,
        };
      if (ui.study)
        return {
          target: [0, 0.00023, -0.00038],
          radius: 0.00855 / Math.min(1, w / (w < 0.94 ? 1.205 : 1.39)),
          yaw: 0.37,
          pitch: 0.28,
          fovDeg: 33,
        };
      const model = wholeBodyView();
      if (state.subFocus === 'heart')
        return {
          target: [0.01, 1.342, 0.019],
          yaw: 0.26,
          pitch: 0.045,
          radius: 0.381 / Math.min(1, w * 1.13),
          fovDeg: 36,
        };
      if (state.subFocus === 'liver')
        return {
          target: [-0.011, 1.184, 0.033],
          yaw: -0.23,
          pitch: 0.08,
          radius: 0.422 / Math.min(1, w * 0.96),
          fovDeg: 37,
        };
      if (airwayStudy(ui.only)) return lung.airwayView(ui.only, w);
      if (ui.only === 'tract_digestive')
        return {
          target: [0, 1.04, 0.02],
          radius: 0.813 / Math.min(1, w * 1.23),
          yaw: -0.1,
          pitch: 0.12,
          fovDeg: 39,
        };
      if (state.activeScale === 3)
        return { target: [0, 1.23, 0.018], yaw: 0, pitch: 0, radius: 0.93 / Math.min(1, w * 1.45), fovDeg: 38 };
      if (state.activeScale === 4)
        return {
          target: [0, 1.6, 0.004],
          yaw: -0.89,
          pitch: 0.2,
          radius: 0.433 / Math.min(1, w * 1.1),
          fovDeg: 38,
        };
      return model;
    }
    function framePreset(preset, immediate) {
      camera.minRadius = ui.study ? 0.00014 : canUseMesh() ? 0.003 : 0.08;
      fly(baseView(preset), immediate);
    }
    function defaults(immediate) {
      if (!canUseMesh()) return;
      const target = state.subFocus
        ? { skin: 0, skeleton: 0, muscles: 0, organs: 1, vasculature: 0, nervous: 0 }
        : layersAt[state.activeScale];
      if (!target) return;
      scene.targetLayerOpacities = { ...target };
      if (immediate || state.isSoftwareRenderer || reduce.matches || state.animationPaused)
        scene.layerOpacities = { ...target };
    }
    // The procedural simulation and the atlas use different coordinate
    // systems. Switch their camera and visibility defaults together.
    function canSwitchGeometry() {
      return (
        !!ref &&
        !scene.customMeshes.size &&
        !ui.study &&
        state.activeScale < 5 &&
        !state.subFocus?.endsWith('_fem')
      );
    }
    function changeGeometry(functional) {
      if (!canSwitchGeometry() || functional === ui.functional) return;
      const previous = ui.history.at(-1);
      if (
        !functional &&
        previous &&
        !previous.functional &&
        !previous.study &&
        previous.scale === state.activeScale &&
        previous.sub === state.subFocus
      ) {
        restoreView();
        switchTab('layers');
      } else {
        saveView();
        resetScope();
        ui.functional = functional;
        scene.setScale(state.activeScale, state.subFocus, true);
        defaults(true);
        framePreset(activeCamera(), true);
        syncLayerSlidersUI();
        refresh();
      }
      setSheet(null);
    }
    function resetScope() {
      Object.assign(ui, {
        cutOrigin: null,
        structure: false,
        restoredBasis: 0,
        hover: null,
        part: null,
        study: false,
        inside: false,
        splitSkin: false,
        lungMode: 'surface',
        flow: 0,
        hiddenTissues: new Set(),
        only: null,
        where: null,
        focus: null,
        cut: false,
        depth: 0.5,
        axis: 2,
        flip: false,
        rotate: false,
        free: false,
        functional: false,
      });
      $('slice-depth').value = '50';
      $('slice-value').value = '50%';
      $('view-menu').hidden = true;
      $('mobile-selection').hidden = true;
      press($('rotate'), false);
      syncSection();
    }
    function cameraPose() {
      return {
        target: [...camera.target],
        radius: camera.radius,
        yaw: camera.azimuth,
        pitch: camera.elevation,
        fovY: camera.fovY,
      };
    }
    function saveView() {
      const value = cameraPose();
      const snap = {
        scale: state.activeScale,
        sub: state.subFocus,
        component: scene.selectedComponentId,
        layers: { ...scene.targetLayerOpacities },
        value,
      };
      for (const k of [
        'panel',
        'context',
        'structure',
        'part',
        'study',
        'inside',
        'splitSkin',
        'lungMode',
        'flow',
        'only',
        'where',
        'focus',
        'cut',
        'cutOrigin',
        'axis',
        'flip',
        'depth',
        'functional',
        'free',
        'restoredBasis',
      ])
        snap[k] = ui[k];
      snap.hiddenTissues = new Set(ui.hiddenTissues);
      ui.history.push(snap);
      if (ui.history.length > 25) ui.history.shift();
    }
    function restoreView() {
      const back = ui.history.pop();
      if (!back) {
        setScale(state.activeScale, true);
        return;
      }
      const { scale, sub, component, layers, value, ...saved } = back;
      if (sub) setSubFocus(sub, true);
      else setScale(scale, true);
      Object.assign(ui, saved);
      switchTab(ui.panel);
      camera.minRadius = ui.study ? 0.00014 : canUseMesh() ? 0.003 : 0.08;
      for (const [k, v] of Object.entries(layers)) scene.setLayerOpacity(k, v);
      syncLayerSlidersUI();
      selectComponent(component);
      $('slice-depth').value = String(Math.round(ui.depth * 100));
      syncSection();
      fly(value);
      refresh();
    }
    function selectedBounds(key) {
      if (ref && key === 'organ_lungs') return lung.separated() ? ref.lungs.splitBounds : ref.lungs.bounds;
      if (ref?.byKey.has(key)) {
        const part = ref.byKey.get(key);
        if (boneStudy(ui.only) || brainStudy(ui.only)?.offset || renalStudy(ui.only)?.offset)
          return rigidBounds(part, ui.only);
        if (part.frontBounds && ui.only === 'eye_optics') return part.frontBounds;
        if (
          (part.lungStudy && lung.separated()) ||
          (part.skinStudy && skinSeparated()) ||
          (part.segmentNumber && ui.only === 'liver_segments')
        )
          return part.splitBounds;
        if (ui.study && !ui.only && !ui.inside && !ui.cut && part.detailBounds) return part.detailBounds;
        return part.bounds;
      }
      const concept = catalog.study(key);
      if (concept) {
        if (!concept.bounds) {
          const vertices = [];
          for (const p of concept.parts) vertices.push(...p.bounds.min, ...p.bounds.max);
          concept.bounds = MathLib.computeBounds(vertices);
        }
        return concept.bounds;
      }
      const list = GROUPS[key];
      if (list && ref) {
        const vertices = [];
        const bone = boneStudy(key);
        const neural = brainStudy(key);
        const kidney = renalStudy(key);
        const groups = kidney ? ref.renal.groups : ref.groups;
        for (const name of list)
          for (const p of groups.get(name)?.parts || []) {
            if (kidney && !kidney.include(p) && !kidney.outline?.(p)) continue;
            if (cardiacStudy(key) && !cardiacStudy(key).include(p) && !cardiacStudy(key).outline?.(p)) continue;
            if (gutStudy(key) && !gutStudy(key).include(p) && !gutStudy(key).guide?.(p)) continue;
            if (bone && !bone.include(p)) continue;
            if (neural && !neural.include(p) && !neural.outline?.(p)) continue;
            if (muscleStudy(key) && !muscleStudy(key).include(p)) continue;
            if (eyeStudy(key) && !eyeStudy(key).include(p)) continue;
            if (airwayStudy(key) && !airwayStudy(key).include(p)) continue;
            if (key === 'cerebral_circle' && !ref.inCircle(p.key)) continue;
            const box =
              bone || neural?.offset || kidney?.offset
                ? rigidBounds(p, key)
                : key === 'liver_segments'
                  ? p.splitBounds
                  : key === 'eye_optics'
                    ? p.frontBounds
                    : p.bounds;
            vertices.push(...box.min, ...box.max);
          }
        return MathLib.computeBounds(vertices);
      }
      return null;
    }
    // Fit the oriented bounds within both sides of the perspective frustum.
    function frameBounds(bounds, orientation) {
      const { center, size } = bounds;
      const matrix = (orientation ? new MathLib.OrbitCamera(orientation) : camera).getViewMatrix();
      const half = [0, 1, 2].map((axis) =>
        size.reduce((sum, length, i) => sum + Math.abs(matrix[axis + 4 * i]) * length * 0.5, 0),
      );
      const span = Math.max(half[1], half[0] / vf());
      const radius = half[2] + (span * 1.25) / Math.tan(Math.PI / 9);
      return { target: center, radius: Math.max(ui.study ? 0.00017 : 0.0035, radius), fovDeg: 40 };
    }
    function fit(key, now) {
      if (canUseMesh()) {
        if (ui.study && skinDetail(key)) {
          ui.focus = key;
          ui.free = false;
          fly(skinView(key, vf()), now);
          return;
        }
        const bounds = selectedBounds(key);
        if (bounds) {
          let view = frameBounds(bounds);
          if (ui.where && ui.part?.key === key) {
            ui.focus = key;
            ui.free = false;
            if (ui.where === 'body') fly(wholeBodyView(), now);
            else {
              const { group, name } = ui.part;
              const back =
                ['kidney', 'spine', 'erector spinae', 'calf', 'hamstrings', 'gluteals'].includes(group) ||
                /soleus|sural nerve/i.test(name);
              const brain = ['white matter', 'deep brain', 'ventricles', 'brainstem', 'cerebellum'].includes(
                group,
              );
              const pose = { pitch: brain ? 0.12 : 0.05, yaw: brain ? Math.PI / 2 : back ? Math.PI - 0.18 : 0.2 };
              const local = frameBounds(bounds, pose);
              const radius = Math.max(
                0.265 / Math.min(1, vf()),
                Math.min(wholeBodyView().radius, local.radius * 1.98),
              );
              fly({ ...local, ...pose, radius }, now);
            }
            return;
          }
          if (catalog.concepts.has(key) && !pendingMesh()) {
            view = conceptFrame(ref, catalog.study(key), vf());
          }
          if (vesselStudy(key) || key === 'dermal_shell' || key === 'vasculature_aorta_vc' || key === 'FJ2810')
            view = baseView(Scenes5.CAMERA_PRESETS.L1);
          if (key === 'organ_lungs') view = lung.view(vf());
          if (renalStudy(key)) view = renalView(key, vf(), ui.axis === 3 && ui.flip);
          if (cardiacStudy(key)) view = heartView(key, vf(), ui.axis === 3 && ui.flip);
          if (gutStudy(key)) view = gutView(key, vf());
          if (skullStudy(key)) view = skull.view(key, vf());
          if (spineStudy(key) && !pendingMesh()) view = spine.view(key, vf());
          if (muscleStudy(key)) view = muscles.view(key, vf());
          if (eyeStudy(key)) view = eye.view(key, vf());
          if (airwayStudy(key)) view = lung.airwayView(key, vf());
          if (ui.cut && isolatedSection()?.key === key) view = sectionView(isolatedSection());
          if (key === 'organ_heart')
            view = { target: [0.01, 1.342, 0.019], radius: 0.381 / Math.min(1, vf() * 1.13), fovDeg: 36 };
          if (key === 'organ_liver' || key === 'organ_kidneys' || abdominalStudy(key))
            view = abdomen.view(key, vf());
          if (key === 'brain_cortex' || arteryScope(key) || brainStudy(key)) view = brainView(key, vf());
          ui.focus = key;
          ui.free = false;
          fly(view, now);
          return;
        }
      }
      const n = scene.nodeById.get(key);
      if (cell.component(key) && n.geometry?.bounds) {
        const view = frameBounds(n.geometry.bounds);
        if (n.pathway_id) {
          view.target = n.calloutAnchor;
          view.radius = 0.19 / Math.min(1, vf());
        }
        ui.focus = key;
        ui.free = false;
        fly(view, now);
        return;
      }
      if (n?.calloutAnchor) {
        const [x, y, z] = n.calloutAnchor;
        const target = [x, y * (n.scale_level === 5 ? 1 : scene.lastHeightScale || 1), z];
        ui.focus = key;
        fly({ target, radius: Math.max(0.12, activeCamera().radius * 0.66) }, now);
      }
    }
    function originBounds() {
      const key =
        ui.only ||
        ui.focus ||
        { heart: 'organ_heart', liver: 'organ_liver' }[state.subFocus] ||
        (state.activeScale === 4 ? 'brain_cortex' : state.activeScale === 3 ? 'torso' : 'dermal_shell');
      if (ui.study && skinDetail(key)) return skinDetail(key).bounds;
      if (muscleStudy(ui.only)) return muscleBounds(ui.only);
      if (vesselStudy(ui.only)) return selectedBounds('dermal_shell');
      if (ui.only === 'tract_digestive' && !ui.focus)
        return { min: [-0.18, 0.816, -0.08], max: [0.18, 1.28, 0.15] };
      if (skinSeparated() && !ui.focus) {
        const corners = [];
        for (const p of ref.tissue.values()) corners.push(...p.splitBounds.min, ...p.splitBounds.max);
        return MathLib.computeBounds(corners);
      }
      if (ui.study && !ui.only && !ui.focus)
        return { min: [-0.00244, -0.00147, -0.00138], max: [0.00244, 0.0013, 0.0007] };
      return selectedBounds(key) || { min: [-0.27, 0.94, -0.14], max: [0.27, 1.49, 0.16] };
    }
    function plane() {
      if (!ui.cut) return null;
      if (ui.axis === 3)
        return renalStudy(ui.only)
          ? studyPlane(renalStudy(ui.only), ui.depth, ui.flip)
          : heartPlane(ui.only, ui.depth, ui.flip);
      const { min, max } = originBounds();
      const d = ui.axis;
      const p = [0, 0, 0, 0];
      p[d] = ui.flip ? 1 : -1;
      let distance = min[d] + (max[d] - min[d]) * ui.depth;
      const neural = brainStudy(ui.only);
      if (neural?.axis === d && neural.middle != null) {
        const middle = neural.middle;
        distance =
          ui.depth < 0.5
            ? MathLib.lerp(min[d], middle, 2 * ui.depth)
            : MathLib.lerp(middle, max[d], 2 * ui.depth - 1);
      }
      // The aortic arch extends almost a full heart height above the wall.
      // Center the transverse slider on the wall and still allow travel
      // through the entire arch. Isolated vessels keep their own range.
      if (d === 1 && state.subFocus === 'heart' && !ui.only && !ui.focus) {
        const parts = ref.groups.get('heart').parts;
        const bottom = Math.min(...parts.map((part) => part.bounds.min[1]));
        const top = Math.max(...parts.map((part) => part.bounds.max[1]));
        const center = 0.5 * (bottom + top);
        distance =
          ui.depth < 0.5
            ? MathLib.lerp(min[d], center, 2 * ui.depth)
            : MathLib.lerp(center, max[d], 2 * ui.depth - 1);
      }
      p[3] = -p[d] * distance;
      return p;
    }
    function syncSection() {
      const available = canUseMesh();
      if (!available) ui.cut = false;
      $('cut').disabled = !available;
      $('ctx').hidden =
        !available || !!ui.flow || !['heart', 'liver'].includes(state.subFocus) || !!ui.only || ui.cut;
      press($('ctx'), ui.context);
      press($('cut'), ui.cut);
      const mode = brainMode();
      shell.classList.toggle('brain-study', !!mode);
      $('brain-mode').hidden = !mode;
      for (const b of all('[data-brain-mode]')) press(b, b.dataset.brainMode === mode);
      $('section-tools').hidden = !ui.cut;
      const tilted = !!(cardiacStudy(ui.only) || renalStudy(ui.only))?.normal;
      $('heart-oblique').hidden = !tilted;
      if (!tilted && ui.axis === 3) ui.axis = 2;
      all('[data-axis]').forEach((b) => press(b, Number(b.dataset.axis) === ui.axis));
      press($('flip'), ui.flip);
      $('slice-value').textContent = Math.round(ui.depth * 100) + '%';
      refreshFrame();
    }
    function brainMode() {
      if (!canUseMesh() || state.activeScale !== 4 || ui.where) return null;
      if (brainStudy(ui.only)) return ui.only;
      if (ui.only === 'brain_cortex')
        return ui.cut ? (ui.axis === 0 && ui.depth === 0.5 ? 'midline' : 'section') : 'surface';
      if (arteryScope(ui.only)) return ui.only === 'cerebral_circle' ? 'circle' : 'arteries';
      return null;
    }
    function brainView(key, w) {
      if (brainStudy(key)) return neuralView(key, w, ui.cut && ui.flip && ui.axis === brainStudy(key).axis);
      if (key === 'cerebral_arteries')
        return {
          target: [0, 1.594, -0.007],
          radius: 0.423 / Math.min(1, w * 1.21),
          yaw: -0.679,
          pitch: 0.126,
          fovDeg: 39,
        };
      if (key === 'cerebral_circle')
        return {
          target: [-0.00068, 1.613, 0.014],
          radius: 0.115 / Math.min(1, w * 1.18),
          yaw: 0.066,
          pitch: -1.08,
          fovDeg: 36,
        };
      if (ui.cut && ui.axis === 0)
        return {
          target: [0, 1.626, -0.01],
          radius: 0.343 / Math.min(1, w * 0.98),
          yaw: ((ui.flip ? -1 : 1) * Math.PI) / 2,
          pitch: 0,
          fovDeg: 38,
        };
      return { target: [0, 1.624, 0], radius: 0.352 / Math.min(1, w * 1.04), yaw: -1.05, pitch: 0.22, fovDeg: 38 };
    }
    function changeBrain(mode, record = true) {
      const study = brainStudy(mode);
      if (!ref || scene.customMeshes.size) return false;
      if (
        !study &&
        (!canUseMesh() || state.activeScale !== 4 || !['surface', 'midline', 'arteries', 'circle'].includes(mode))
      )
        return false;
      if (record) saveView();
      controls.closeSearch();
      setSheet(null);
      const before = brainStudy(ui.only);
      if (study && !brainMode()) setScale(4, true);
      const key =
        study?.key ||
        (mode === 'arteries' ? 'cerebral_arteries' : mode === 'circle' ? 'cerebral_circle' : 'brain_cortex');
      const axis = mode === 'midline' ? 0 : study?.axis;
      Object.assign(ui, {
        only: key,
        focus: key,
        part: null,
        hover: null,
        where: null,
        free: false,
        restoredBasis: 0,
        hideRight: false,
        cut: axis !== undefined,
        axis: axis ?? 2,
        depth: 0.5,
        flip: false,
        rotate: false,
        cutOrigin: null,
      });
      press($('rotate'), false);
      $('slice-depth').value = '50';
      $('mobile-selection').hidden = true;
      selectComponent('brain_cortex');
      refresh();
      fit(key);
      if (study?.offset) bones.begin(before || {}, study);
      return true;
    }
    function isolatedSection() {
      const p = ui.only && ref?.byKey.get(ui.only);
      if (!p || ui.where || ui.study) return null;
      const kind = refGroups[p.group]?.[2];
      return kind === 3 ||
        kind === -1 ||
        p.group === 'arm bones' ||
        p.group === 'leg bones' ||
        p.group === 'nerves'
        ? p
        : null;
    }
    function sectionView(part) {
      const side = ui.flip ? -1 : 1;
      const yaw = ui.axis === 0 ? (side * Math.PI) / 2 : ui.axis === 2 && ui.flip ? Math.PI : 0;
      const pose = { yaw, pitch: ui.axis === 1 ? (side * Math.PI) / 2 : 0 };
      if (!part) return pose;
      // A long thigh or tendon can project to just a few pixels end-on.
      // Fit the projection, with the target on the actual plane. Keep the
      // same scale as depth changes so tapering is visible during a sweep.
      const size = part.bounds.size.slice(),
        center = part.bounds.center.slice();
      size[ui.axis] = 0;
      const slice = plane();
      center[ui.axis] = -slice[3] / slice[ui.axis];
      return { ...frameBounds({ size, center }, pose), ...pose };
    }
    function faceCut() {
      ui.rotate = false;
      press($('rotate'), false);
      if (ui.axis === 3 && (cardiacStudy(ui.only) || renalStudy(ui.only))?.normal) {
        ui.focus = ui.only;
        ui.free = false;
        fly(renalStudy(ui.only) ? renalView(ui.only, vf(), ui.flip) : heartView(ui.only, vf(), ui.flip));
        return;
      }
      if (muscleStudy(ui.only)) {
        ui.free = false;
        ui.focus = ui.only;
        fly(muscles.view(ui.only, vf()));
        return;
      }
      if (lung.hasPlane()) {
        fly(lung.orient(vf()));
        return;
      }
      const part = isolatedSection();
      if (part) ui.free = false;
      fly(sectionView(part));
    }
    function moveCut(depth) {
      const old = ui.depth;
      ui.depth = depth;
      const part = isolatedSection();
      const region = muscleStudy(ui.only);
      const lungs = lung.hasPlane();
      if (!part && !region && !lungs) return;
      if (!ui.free) fly(lungs ? lung.view(vf()) : region ? muscles.view(ui.only, vf()) : sectionView(part), true);
      else {
        // If the user zoomed into the section, advance along the same
        // normal without resetting the chosen zoom, pan or orientation.
        const target = [...camera.target];
        const bounds = lungs ? ref.lungs.bounds : region ? muscleBounds(ui.only) : part.bounds;
        target[ui.axis] += (depth - old) * (bounds.max[ui.axis] - bounds.min[ui.axis]);
        fly({ target }, true);
      }
    }
    function changeCut(value) {
      if (!canUseMesh()) return;
      if (value && ui.flow) {
        saveView();
        setSubFocus('heart', true);
      }
      if (value && ui.where) {
        saveView();
        ui.where = null;
        fit(ui.part.key, true);
      }
      const region = muscleStudy(ui.only);
      const part = region || isolatedSection();
      if (value && !ui.cut) {
        ui.cutOrigin = part ? { key: part.key, pose: cameraPose(), free: ui.free } : null;
      }
      ui.cut = value;
      if (!value && lung.whole() && lungStudy(ui.lungMode)?.axis !== undefined) ui.lungMode = 'tree';
      if (ui.cut && ui.axis === 2 && state.subFocus === 'heart' && !cardiacStudy(ui.only)) {
        ui.depth = 0.6;
        $('slice-depth').value = '60';
      }
      if (value) faceCut();
      else if (part) {
        // Restored share links can begin on a section without a prior pose.
        if (ui.cutOrigin?.key === part.key) {
          ui.free = ui.cutOrigin.free;
          fly(ui.cutOrigin.pose);
        } else if (region) {
          fit(ui.only);
        } else {
          ui.free = false;
          const pose = { yaw: 0, pitch: 0 };
          fly({ ...frameBounds(part.bounds, pose), ...pose });
        }
        ui.cutOrigin = null;
      }
      syncSection();
    }
    // Share the exact group mask between the draw pass and the hosted
    // loader. Faint anatomical guides also need their source triangles.
    function bodyLayers(L = renderer.webgl2 ? scene.layerOpacities : scene.targetLayerOpacities) {
      // The separately modeled hair cap intersects the translucent
      // scalp. Reserve hair meshes for their named study and selection.
      const mask = {};
      if (ui.part?.group !== 'hair') mask.hair = 0;
      for (const k of HEART_GROUPS) mask[k] = Math.max(L.organs, L.vasculature);
      if (state.activeScale === 4) {
        mask.meninges = L.nervous * 0.19;
        mask.sensory = L.nervous * 0.12;
        mask.eyeball = mask.cornea = mask.aqueous = mask['ocular attachments'] = mask.sensory;
        mask.hair = 0;
      }
      if (state.activeScale === 2 && L.muscles > 0.98 && L.skeleton < 0.1) mask.skull = 0.46;
      const only = ref.byKey.get(ui.only);
      const concept = catalog.study(ui.only);
      const scope = ui.only
        ? concept?.groups || GROUPS[ui.only]
        : state.subFocus
          ? GROUPS['organ_' + state.subFocus]
          : null;
      if (only) mask[only.group] = 1;
      else if (scope) {
        for (const g of ref.groups.keys()) mask[g] = scope.includes(g) ? 1 : 0;
      }
      const tree = vesselStudy(ui.only);
      if (tree) mask.skin = L.skin;
      const abdominalView = abdominalStudy(ui.only)?.type || 0;
      if (abdominalView === 2 || abdominalView === 3) mask.liver = 0.109;
      if (abdominalView === 4) mask.kidney = 0.113;
      const arterialView = ui.only === 'cerebral_circle' ? 2 : ui.only === 'cerebral_arteries' ? 1 : 0;
      if (arterialView === 1) Object.assign(mask, { brain: 0.09, brainstem: 0.108, cerebellum: 0.11 });
      return { mask, L, only, scope, concept, tree, abdominalView, arterialView };
    }
    // Navigation uses the always-resident bounds. Picking, drawing and
    // vertex-based camera fits must wait for the active anatomy only.
    function pendingMesh() {
      if (!ref || !canUseMesh() || ui.study) return null;
      if (lung.active()) return ref.lungStream?.pending();
      if (renal.active()) return ref.renalStream?.pending();
      const stream = ref.bodyStream;
      if (!stream || stream.complete) return null;
      const { mask, only, scope, L } = bodyLayers();
      if (ui.flow)
        return stream.pending([
          ...HEART_GROUPS,
          ...circulation.current().keys.map((key) => ref.byKey.get(key).group),
        ]);
      if (only && !ui.where) return stream.pending([only.group]);
      // For a layer fade reserve both the visible and destination sets.
      // Locating a part also draws the skeleton and its neighbouring layer.
      const target = !scope && L !== scene.targetLayerOpacities ? bodyLayers(scene.targetLayerOpacities) : null;
      const visible = [];
      for (const [group, batch] of ref.groups) {
        const layer = batch.layer;
        if (only && ui.where) {
          if (group === 'skin' || layer === 'skeleton' || layer === refGroups[only.group][0]) visible.push(group);
        } else if ((mask[group] ?? L[layer]) > 0 || (target && (target.mask[group] ?? target.L[layer]) > 0))
          visible.push(group);
      }
      return visible.length ? stream.pending(visible) : null;
    }
    function meshReady() {
      resetVisibility();
      // These two fits use vertices, in addition to the packed bounds.
      if (!ui.free && (catalog.concepts.has(ui.focus) || spineStudy(ui.focus))) fit(ui.focus, true);
      refreshFrame();
    }
    let lastScale = null,
      waitingFor = null;
    function draw(items, particles, frame) {
      if (renderer.contextLost) return;
      const pending = pendingMesh();
      if (pending) {
        if (waitingFor !== pending) pending.wait(meshReady);
        waitingFor = pending;
        return;
      }
      // Hash navigation can return to a ready view during a slow download.
      if (waitingFor) {
        waitingFor.dismiss();
        waitingFor = null;
      }
      controls.fitLayout?.();
      // A synchronous render already includes any pending HUD or camera edits.
      // Do not enqueue the same expensive image twice on paused displays.
      if (ui.queued !== null) {
        cancelAnimationFrame(ui.queued);
        ui.queued = null;
      }
      if (ui.rotate && !camera._fly && !state.animationPaused) {
        camera.orbit(Math.max(0, Math.min(0.25, frame.time - ui.lastTime)) * 0.28, 0);
      }
      ui.lastTime = frame.time;
      camera.near = Math.min(0.02, Math.max(0.000015, camera.radius * 0.025));
      if (!canvas.clientWidth || !canvas.clientHeight) return;
      const top = frameArea.offsetTop;
      camera.setFrameInsets(top, canvas.clientHeight - top - frameArea.clientHeight, canvas.clientHeight);
      const active = canUseMesh();
      // Share the interaction preview during camera moves and switches
      // from the body. Direct atlas links still open at full detail.
      if (
        lastScale !== null &&
        (lastScale !== state.activeScale || camera._fly) &&
        active &&
        renderer.webgl2 &&
        state.isSoftwareRenderer &&
        !state.subFocus &&
        !ui.only &&
        !ui.study &&
        !ui.cut &&
        !ui.flow &&
        !ui.where
      )
        moving();
      lastScale = state.activeScale;
      if (ui.custom !== !!scene.customMeshes.size) {
        ui.custom = !!scene.customMeshes.size;
        if (ui.custom) {
          ui.study = false;
          ui.only = null;
          ui.where = null;
          ui.part = null;
          ui.focus = null;
          ui.cut = false;
        }
        refresh();
      }
      if (state.activeScale === 5)
        cell.draw(items, particles, (visible, motion) => renderer.renderFrame(camera, visible, motion, frame));
      else if (!active) renderer.renderFrame(camera, items, particles, frame);
      else if (lung.active()) lung.draw(inMotion());
      else if (renal.active()) renal.draw(inMotion());
      else if (ui.study) {
        const mask = {};
        for (const [k, p] of ref.tissue) {
          const hidden = ui.hiddenTissues.has(k) && k !== ui.only;
          const ghost = ui.inside && !ui.only && p.layer === 'tissue';
          mask[k] = hidden ? 0 : ghost ? 0.105 : 1;
        }
        ref.render(camera, {
          study: true,
          inside: ui.inside,
          spread: skinSpread(),
          layers: {},
          mask,
          only: ref.tissue.get(ui.only),
          selected: ui.part,
          hover: ui.hover,
          beat: 0,
          plane: plane(),
          level: 1,
          motion: inMotion(),
          quality: state.isSoftwareRenderer ? 0.72 : 1.18,
        });
      } else {
        const { mask, L, only, concept, tree, abdominalView, arterialView } = bodyLayers();
        const hr = Number(state.payload?.scale_views?.L3_organs_fem?.heart_rate_bpm);
        const phase = ((frame.time * clamp(Number.isFinite(hr) ? hr : 60, 25, 220)) / 60) % 1;
        const beat = phase > 0.4 ? 0 : Math.pow(Math.sin((phase * Math.PI) / 0.4), 2);
        const airway = airwayStudy(ui.only);
        const digestive = gutStudy(ui.only);
        const heart = cardiacStudy(ui.only);
        const neural = brainStudy(ui.only);
        const bone = boneStudy(ui.only);
        const optics = eyeStudy(ui.only);
        const region = muscleStudy(ui.only);
        ui.beat =
          ui.where ||
          ui.flow ||
          region ||
          tree ||
          digestive ||
          heart ||
          neural ||
          optics ||
          airway ||
          concept ||
          !renderer.webgl2
            ? 0
            : beat;
        const motion = inMotion() && (!renderer.webgl2 || state.isSoftwareRenderer || !state.subFocus);
        ref.render(camera, {
          arterialView,
          abdominalView,
          tissueStudy: !!(digestive || bone),
          guide: digestive?.guide || heart?.outline || neural?.outline,
          neuralColors: neural?.colors,
          chamberCasts: ui.only === 'heart-chambers',
          slab: muscles.thickness(),
          include:
            concept?.include ||
            region?.include ||
            digestive?.include ||
            heart?.include ||
            neural?.include ||
            bone?.include ||
            optics?.include ||
            airway?.include,
          ...bones.layout(bone || (neural?.offset && neural)),
          eyeSpread: eye.spread(),
          uncoveredEye: concept && !concept.hasIris,
          trace: concept && ui.part,
          keepDetail:
            neural?.triangles <= 480000 ||
            !!region ||
            !!heart ||
            !!digestive ||
            !!bone ||
            !!optics ||
            !!airway ||
            concept?.triangles <= 235000 ||
            !!(concept && ui.part),
          spread: abdomen.spread(),
          flow: circulation.current(),
          where: ui.where,
          layers: L,
          mask,
          only,
          selected: ui.part,
          hover: ui.hover,
          beat: ui.beat,
          plane: plane(),
          level: state.activeScale,
          context: ui.context && !ui.flow && !ui.only && !ui.cut && state.subFocus,
          motion,
          unlit: inMotion(),
          quality: state.isSoftwareRenderer ? 0.72 : Math.min(1.25, window.devicePixelRatio || 1),
        });
      }
      const deg = Math.round(((((camera.azimuth * 180) / Math.PI) % 360) + 360) % 360);
      const pole = Math.abs(camera.elevation) > 1.51;
      const name = t(
        pole
          ? camera.elevation > 0
            ? 'Superior'
            : 'Inferior'
          : Math.abs(camera.elevation) > 0.18
            ? 'Oblique'
            : deg < 2 || deg > 358
              ? 'Anterior'
              : Math.abs(deg - 180) < 2
                ? 'Posterior'
                : Math.abs(deg - 90) < 2
                  ? 'Left lateral'
                  : Math.abs(deg - 270) < 2
                    ? 'Right lateral'
                    : 'Oblique',
      );
      if ($('angle').querySelector('span').textContent !== name)
        $('angle').querySelector('span').textContent = name;
      const meter = $('hwm-scale-bar-text');
      meter.parentElement.hidden = ui.study || lung.separated() || !!renalStudy(ui.only)?.offset;
      if (active && !ui.study) {
        const span = (2 * camera.radius * Math.tan(camera.fovY / 2)) / Math.max(1, frameArea.clientHeight);
        const meters = span * Math.min(75, canvas.clientWidth * 0.13);
        const k = Math.pow(10, Math.floor(Math.log10(meters)));
        const units = (meters / k >= 5 ? 5 : meters / k >= 2 ? 2 : 1) * k;
        const mm = units < 0.01,
          cm = units >= 0.01 && units < 1;
        meter.textContent =
          Number((units * (mm ? 1000 : cm ? 100 : 1)).toPrecision(2)) + (mm ? ' mm' : cm ? ' cm' : ' m');
        meter.parentElement.style.setProperty('--size', units / span + 'px');
        meter.parentElement.title = 'Approximate length on the reference model at the orbit center';
      } else {
        meter.parentElement.style.removeProperty('--size');
        meter.textContent = activeCamera().scaleBar;
        meter.parentElement.title = 'Illustrative model scale';
      }
    }
    function visit(key, auto = true) {
      if (renalStudy(key)) return renal.change(key);
      if (cardiacStudy(key)) return cardiac.change(key);
      if (brainStudy(key)) return changeBrain(key);
      const lobar = lungRoute(key);
      if (lobar) {
        if (!ref || scene.customMeshes.size) return false;
        if (lung.active()) {
          closeSearch();
          return lung.change(lobar.key, true);
        }
        return visit('organ_lungs') && lung.change(lobar.key, true, false);
      }
      if (skinDetail(key)) return showSkin(key);
      const region = muscleStudy(key);
      if (region) return muscles.change(region.area, region.mode, region.left);
      const column = spineStudy(key);
      if (column) return spine.change(column.area, column.split ? 'split' : 'surface');
      const item = catalog.book.get(key);
      if (!item) return false;
      const { part } = item;
      if (item.offsets && scene.customMeshes.size) {
        showToast('Revert the custom mesh to explore reference parts.');
        return false;
      }
      saveView();
      closeSearch();
      setSheet(null);
      if (part?.skinStudy) {
        ui.history.pop();
        return showSkin(part.key, auto);
      }
      if (item.offsets) {
        setScale(1, true);
        ui.only = key;
        ui.hideRight = false;
        refresh();
        fit(key);
        return true;
      }
      if (ui.study) setScale(1, true);
      if (part) {
        if (scene.customMeshes.size) {
          ui.history.pop();
          showToast('Revert the custom mesh to explore reference parts.');
          return false;
        }
        const layer = refGroups[part.group][0];
        const scale =
          part.lungStudy || HEART_GROUPS.includes(part.group)
            ? 3
            : { skeleton: 2, muscles: 2, skin: 1, vasculature: 1, organs: 3, nervous: 4 }[layer] || 1;
        if (!canUseMesh() || state.activeScale !== scale || state.subFocus) setScale(scale, true);
        ui.part = part;
        ui.where = null;
        ui.only = auto || part.renalStudy ? part.key : part.lungStudy ? 'organ_lungs' : null;
        ui.lungMode = !auto && part.pulmonaryVessel ? 'tree' : 'surface';
        ui.cut = false;
        ui.hover = null;
        const parent = nodeOf(part);
        if (parent) selectComponent(parent);
        if (auto || part.renalStudy) fit(part.key, !!part.renalStudy);
        else if (part.lungStudy) fit('organ_lungs');
      } else {
        const node = scene.nodeById.get(key);
        if (!node) {
          ui.history.pop();
          return false;
        }
        const sub = {
          organ_heart: 'heart',
          organ_liver: 'liver',
          fem_l4_l5_disc: 'l4_l5_fem',
          fem_knee_cartilage: 'knee_fem',
        }[key];
        if (sub) setSubFocus(sub);
        else {
          setScale(node.scale_level || 1);
          if (cell.component(key)) ui.structure = key.startsWith('cell_');
          if ((auto || key === 'organ_lungs') && canUseMesh() && GROUPS[key] && key !== 'dermal_shell') {
            ui.only = key;
            fit(key);
          } else if (auto && canUseMesh() && !GROUPS[key]) {
            ui.functional = true;
            scene.setScale(state.activeScale, state.subFocus, true);
            syncLayerSlidersUI();
            framePreset(activeCamera());
            fit(key);
          }
          selectComponent(key);
        }
      }
      ui.hideRight = false;
      refresh();
      return true;
    }
    const skinSeparated = () => ui.study && !ui.only && ui.splitSkin;
    let layerFlight = null;
    function skinSpread() {
      const target = Number(skinSeparated());
      const flight = camera._fly;
      if (!flight || flight !== layerFlight?.flight) return target;
      return MathLib.lerp(layerFlight.start, target, MathLib.Easing.cubicInOut(flight.elapsed / flight.duration));
    }
    function showSkin(key = null, zoom = false, mode = 'solid') {
      if (!ref || scene.customMeshes.size) {
        showToast('Open the reference atlas to explore the skin model.');
        return false;
      }
      saveView();
      closeSearch();
      setSheet(null);
      const detail = skinDetail(key);
      const cut = detail?.axis != null;
      const jump = !ui.study || ui.splitSkin || ui.cut || cut || !!ui.only;
      if (!ui.study) setScale(1, true);
      Object.assign(ui, {
        study: true,
        inside: mode === 'inside',
        splitSkin: !detail && mode === 'split',
        part: ref.tissue.get(key) || null,
        only: null,
        where: null,
        cut,
        focus: detail?.key || null,
        axis: detail?.axis ?? 2,
        depth: 0.5,
        flip: false,
        rotate: false,
        hover: null,
        cutOrigin: null,
        restoredBasis: 0,
        free: false,
        hideRight: false,
        hiddenTissues: new Set(),
      });
      $('slice-depth').value = '50';
      $('mobile-selection').hidden = true;
      press($('rotate'), false);
      camera.minRadius = 0.00014;
      // Change coordinate frames and active cut planes atomically.
      // Software WebGL can queue several expensive frames while switching
      // close-ups and scrubbing a section. Share the drag preview and its
      // settle timer so only the last pose needs full lighting and labels.
      if (state.isSoftwareRenderer && renderer.webgl2 && (!key || (detail && ui.initialized))) moving();
      framePreset(activeCamera(), jump || zoom);
      if (zoom && ui.part) fit(key);
      switchTab('layers');
      selectComponent('dermal_shell');
      refresh();
      return true;
    }
    function setSkinMode(mode) {
      const split = mode === 'split',
        inside = mode === 'inside';
      if (!ui.study || ui.only || (ui.inside === inside && ui.splitSkin === split)) return;
      const refit = ui.splitSkin !== split,
        start = skinSpread();
      const closeUp = skin.current();
      saveView();
      Object.assign(ui, { inside, splitSkin: split, hover: null });
      if (state.isSoftwareRenderer && renderer.webgl2 && !ui.cut && !closeUp) moving();
      $('mobile-selection').hidden = true;
      if (refit) {
        if (closeUp) {
          ui.cut = false;
          ui.depth = 0.5;
          ui.flip = false;
          ui.axis = 2;
          $('slice-depth').value = '50';
        }
        ui.focus = null;
        ui.free = false;
        framePreset(activeCamera());
        if (camera._fly) layerFlight = { flight: camera._fly, start };
      }
      refresh();
    }
    function choose(key) {
      const item = catalog.book.get(key);
      if (!item) return;
      ui.part = item.part || null;
      const id = ui.part ? nodeOf(ui.part) : key;
      if (id) selectComponent(id);
      ui.hideRight = false;
      refresh();
    }
    function tap(key) {
      if (key === 'dermal_shell' && vessels.mode() === 'both') key = 'FJ2810';
      if (ui.flow) {
        visit(key);
        return;
      }
      ui.read = 'metrics';
      choose(key);
      if (small.matches) {
        $('tap-label').firstElementChild.textContent = entry() ? language.primary(entry()) : t('Selection');
        $('tap-isolate').hidden = $('isolate').disabled;
        $('mobile-selection').hidden = false;
      }
    }
    function canLocate(part) {
      return (
        !!part &&
        canUseMesh() &&
        !part.lungStudy &&
        !part.renalStudy &&
        !ui.study &&
        !ui.flow &&
        part.group !== 'skin'
      );
    }
    function switchLocation(mode) {
      if (!canLocate(ui.part) || !['part', 'near', 'body'].includes(mode)) return false;
      const key = ui.part.key,
        where = mode === 'part' ? null : mode;
      if (ui.only === key && ui.where === where && !ui.cut) return true;
      saveView();
      ui.where = where;
      ui.only = key;
      ui.cut = false;
      ui.rotate = false;
      press($('rotate'), false);
      ui.free = false;
      setSheet(null);
      $('mobile-selection').hidden = true;
      refresh();
      fit(key);
      return true;
    }
    function focus() {
      if (vessels.overview()) {
        saveView();
        ui.focus = null;
        ui.free = false;
        framePreset(activeCamera());
        setSheet(null);
        refresh();
        return;
      }
      if (ui.flow) {
        visit(ui.part.key);
        return;
      }
      if (ui.where) {
        switchLocation('part');
        return;
      }
      const key =
        (arteryScope(ui.only) || abdominalStudy(ui.only) || airwayStudy(ui.only)) && !ui.part
          ? ui.only
          : selectedKey();
      if (!key) return;
      if (ui.study && !ui.part) {
        ui.free = false;
        framePreset(activeCamera());
        setSheet(null);
        return;
      }
      if (key === 'organ_lungs' && !lung.active()) {
        visit(key);
        return;
      }
      if (!ui.part && !GROUPS[key] && !catalog.concepts.has(key) && canUseMesh()) {
        visit(key);
        return;
      }
      saveView();
      fit(key);
      setSheet(null);
      refresh();
    }
    function isolate() {
      if (vessels.overview()) return vessels.toggleSkin();
      if (ui.flow) {
        visit(ui.part.key);
        return;
      }
      if (ui.where) {
        switchLocation('part');
        return;
      }
      const key =
        (arteryScope(ui.only) || abdominalStudy(ui.only) || airwayStudy(ui.only)) && !ui.part
          ? ui.only
          : selectedKey();
      if (
        !cell.component(key) &&
        (!key ||
          !canUseMesh() ||
          (ui.study && !ui.part) ||
          (!ui.part && !GROUPS[key] && !catalog.concepts.has(key)))
      )
        return;
      if (ui.only === key) {
        restoreView();
        return;
      }
      saveView();
      ui.only = key;
      ui.cut = false;
      if (ui.part?.lungStudy) ui.lungMode = 'surface';
      fit(key);
      setSheet(null);
      refresh();
    }
    function pick(x, y) {
      if (pendingMesh()) return;
      const rect = canvas.getBoundingClientRect();
      if (ref && state.activeScale === 5)
        return ref.pickCell(camera, (x - rect.left) / rect.width, (y - rect.top) / rect.height, cell.items());
      if (!canUseMesh()) {
        const ray = camera.pickRay(x, y, rect);
        const hit = scene.pickNode(ray.origin, ray.direction);
        return hit?.node?.component_id;
      }
      const part = ref.pick(camera, (x - rect.left) / rect.width, (y - rect.top) / rect.height);
      return part?.key;
    }
    function setSheet(id) {
      const previous = ui.sheet;
      ui.sheet = id;
      $('mobile-selection').hidden = true;
      shell.dataset.sheet = id || '';
      $('shade').hidden = !small.matches || !id;
      const obscured = small.matches && !!id;
      $('hwm-topbar').inert = obscured;
      shell.querySelector('.stage').inert = obscured;
      for (const b of all('button[data-sheet]')) {
        press(b, b.dataset.sheet === id);
        b.setAttribute('aria-expanded', String(b.dataset.sheet === id));
        b.setAttribute('aria-controls', b.dataset.sheet === 'inspect' ? 'hwm-right-dock' : 'hwm-left-dock');
        if (!id && small.matches && b.dataset.sheet === previous) b.focus({ preventScroll: true });
      }
      if (id === 'index' || id === 'layers' || id === 'simulate') switchTab(id);
    }
    const tabOffsets = new Map();
    function switchTab(panel) {
      const pages = $('dock-pages');
      if (pages.clientHeight) tabOffsets.set(ui.panel, pages.scrollTop);
      ui.panel = panel;
      all('.tab-content').forEach((p) => (p.hidden = p.id !== panel));
      all('[data-panel]').forEach((b) => press(b, b.dataset.panel === panel));
      pages.scrollTop = tabOffsets.get(panel) || 0;
      if (panel === 'index') bookNav.reveal();
    }
    function readings(key) {
      ui.read = key;
      $('hwm-inspector-panel').hidden = key !== 'metrics';
      $('hwm-l5-pathway-legend').hidden = key !== 'metrics' || ui.structure;
      $('sparkline-glucose').closest('.panel-section').hidden = key !== 'waves';
      $('hwm-system-ladder').closest('.panel-section').hidden = key !== 'fidelity';
      all('[data-read]').forEach((b) => press(b, b.dataset.read === key));
    }
    function syncLayers() {
      for (const [k] of STUDIO_LAYERS) {
        const v = scene.targetLayerOpacities[k] || 0;
        const eye = $('eye-' + k);
        if (!eye) continue;
        eye.innerHTML = icon(v > 0.005 ? 'eye' : 'eyeOff');
        press(eye, v > 0.005);
        $('layer-' + k).style.setProperty('--value', v * 100 + '%');
        eye.closest('.layer').classList.toggle('muted', v <= 0.005);
      }
    }
    // Nearby candidates come from the same atlas region. Prefer structures
    // on this side of the body and avoid repeating lateral variants.
    function nearby(part) {
      const origin = part.bounds.center;
      const family = (p) => p.name.replace(/\b(left|right)\s+/gi, '').toLowerCase();
      const seen = new Set([family(part)]),
        keys = [];
      const rank = (p) => {
        const c = p.bounds.center;
        const opposite = c[0] * origin[0] < 0 && Math.abs(c[0] - origin[0]) > 0.025;
        return Math.hypot(c[0] - origin[0], c[1] - origin[1], c[2] - origin[2]) + (opposite ? 0.2 : 0);
      };
      const candidates = ref.groups
        .get(part.group)
        .parts.map((p) => [p, rank(p)])
        .sort((a, b) => a[1] - b[1]);
      for (const [p] of candidates) {
        const name = family(p);
        if (seen.has(name)) continue;
        seen.add(name);
        keys.push(p.key);
        if (keys.length === 3) break;
      }
      return keys;
    }
    let labelScope = '';
    function refresh() {
      // A shared landmark can still be visible at its previous position
      // until the new camera and ID pass are ready.
      const scope = [
        state.activeScale,
        state.subFocus,
        ui.only,
        ui.cut,
        ui.flow,
        ui.where,
        ui.study,
        ui.lungMode,
        skin.current()?.key,
        ui.functional,
      ].join('/');
      if (labelScope !== scope) {
        labelScope = scope;
        resetVisibility();
      }
      const info = entry();
      if (!info) return;
      const p = info.part;
      const step = circulation.current();
      circulation.sync();
      const mapped = p ? nodeOf(p) : info.key;
      const locator = canLocate(p) && ui.only === p.key;
      if (!locator || ui.cut) ui.where = null;
      shell.classList.toggle('model-locator', locator);
      $('location-tools').hidden = !locator;
      for (const b of all('[data-location]')) press(b, b.dataset.location === (ui.where || 'part'));
      const related = renal.active()
        ? []
        : ui.study
          ? ['skin-epidermis', 'skin-follicle', 'skin-sweat', 'skin-receptor']
          : GUIDE[info.key] || GUIDE[mapped] || (p ? nearby(p) : []);
      const arterial = !p && arteryScope(ui.only);
      const circle = ui.only === 'cerebral_circle';
      const concept = catalog.study(ui.only);
      const kidney = renalStudy(ui.only);
      const organStudy = abdominalStudy(ui.only);
      const airway = airwayStudy(ui.only);
      const optics = eyeStudy(ui.only);
      const cranium = skullStudy(ui.only);
      const region = muscleStudy(ui.only);
      const column = spineStudy(ui.only);
      const tree = vesselStudy(ui.only);
      const digestive = gutStudy(ui.only);
      const heart = cardiacStudy(ui.only);
      const neural = brainStudy(ui.only);
      const overview = vessels.overview() && !tree;
      const regionGuide = (overview || (tree && !p)) && vessels.guide();
      const alt =
        !p &&
        (kidney ||
          organStudy ||
          airway ||
          optics ||
          tree ||
          cranium ||
          column ||
          region ||
          digestive ||
          heart ||
          neural);
      const renalCut = !p && abdomen.organ() === 'kidneys' && abdomen.mode() === 'section';
      const detail = skin.current();
      let heading = language.primary(info),
        sub = language.secondary(info);
      let tag = '',
        desc = language.about(info.key, ABOUT[info.key]);
      function bilingual(name, ko) {
        heading = language.ko ? ko : name;
        sub = language.ko ? name : ko;
      }
      if (step) {
        bilingual(step.en, step.ko);
        desc = circulation.explain(step);
        tag = t('Guide only · no flow measurements');
      } else if (ui.study) {
        if (!p) bilingual('Skin & hair', '피부와 모발');
        const guide =
          'Explore the three tissue layers and the structures embedded in them. Select a gland, nerve or follicle to see its role.';
        desc = language.about(p ? info.key : 'skin', p?.about || guide);
        if (detail && !p) {
          bilingual(detail.name, detail.ko);
          desc = language.ko ? detail.guide : detail.notes;
        }
      } else if (p) {
        if (p.key === 'FJ1735' || p.key === 'FJ1736') {
          desc = language.ko
            ? '이 구조는 원본의 좌우 명칭과 모형 속 위치가 일치하지 않습니다. 원본 ID와 이름은 그대로 표시합니다.'
            : 'The atlas side label disagrees with the mesh position. The original name and ID are preserved.';
        }
        if (p.group === 'discs') {
          const text = language.ko
            ? '추간판은 척추뼈 사이에서 하중을 분산합니다. 단면의 푸른 수핵과 이를 둘러싼 섬유륜은 구조를 설명하기 위한 표현입니다.'
            : 'The disc distributes loads between vertebrae. The blue nucleus pulposus and surrounding layers of the annulus fibrosus in section are illustrative.';
          desc = [desc, text].filter(Boolean).join(' ');
        }
        if (ui.cut && [3, -1].includes(refGroups[p.group]?.[2])) {
          const note = language.ko
            ? '단면 윤곽은 3D 모형을 따릅니다. 섬유 다발과 결합 조직의 무늬는 설명용입니다.'
            : 'The cut follows the 3D mesh. Fiber bundles and connective tissue patterns are illustrative.';
          desc = [desc, note].filter(Boolean).join(' ');
        }
        if (ui.cut && p.group === 'digestive') {
          const note = language.ko
            ? '벽의 두께와 안쪽 주름, 표면의 미세 혈관은 설명을 위해 표현했습니다.'
            : 'Wall thickness, folds and fine surface vessels are illustrative.';
          desc = [desc, note].filter(Boolean).join(' ');
        }
        const code = toothCode(p.key);
        tag = [code ? 'FDI ' + code : language.region(p.lungStudy ? 'Lung study' : p.group), p.fma, p.key]
          .filter(Boolean)
          .join(' · ');
        if (p.renalStudy) {
          tag = 'HRA v1.3 · ' + p.fma;
          desc = renal.description(p);
        }
      } else if (kidney) {
        bilingual(kidney.name, kidney.ko);
        desc = language.ko ? kidney.guide : kidney.notes;
        tag =
          'HRA v1.3 · ' +
          t(
            kidney.offset
              ? 'Separate pieces · same scale'
              : ui.cut
                ? 'Illustrative tissue pattern'
                : 'Reference anatomy',
          );
      } else if (concept) {
        tag = 'BodyParts3D 4.0 · ' + concept.key;
        desc = conceptDescription(concept);
      } else if (neural) {
        bilingual(neural.name, neural.ko);
        desc = language.ko ? neural.guide : neural.notes;
        tag = t(
          neural.offset
            ? 'Separate pieces · same scale'
            : neural.outline
              ? 'Translucent outline for orientation'
              : ui.cut
                ? 'Illustrative section'
                : neural.colors
                  ? 'Colour key · reference anatomy'
                  : 'Reference anatomy',
        );
      } else if (heart) {
        bilingual(heart.name, heart.ko);
        desc = language.ko ? heart.guide : heart.notes;
        tag = t(
          heart.outline
            ? 'Translucent outline for orientation'
            : ui.cut
              ? 'Illustrative section'
              : 'Reference anatomy',
        );
      } else if (digestive) {
        if (gut.mode() === 'section') bilingual('Stomach section', '위 단면');
        tag = t(
          digestive.guide
            ? 'Translucent outline for orientation'
            : ui.cut
              ? 'Illustrative section'
              : 'Reference anatomy',
        );
        if (gut.mode() === 'section') desc = language.about('gut_section', ABOUT.gut_section);
      } else if (region) {
        tag = muscles.caption(region);
        desc = muscles.describe(region);
      } else if (column) {
        tag = t(
          column.split ? 'Separate pieces · same scale' : ui.cut ? 'Illustrative section' : 'Reference anatomy',
        );
        desc = spine.describe(column);
      } else if (cranium) {
        const base = skull.mode() === 'base';
        if (base) bilingual('Cranial base', '두개저');
        tag = t(
          cranium.offset
            ? 'Separate pieces · same scale'
            : cranium.dental
              ? 'FDI tooth numbers'
              : 'Reference anatomy',
        );
        if (base) desc = language.about('skull_base', ABOUT.skull_base);
      } else if (optics) {
        const section = ui.only === 'eye_globe' && ui.cut;
        if (section) bilingual('Eye section', '안구 단면');
        tag = t(ui.only === 'eye_optics' ? 'Separate pieces · same scale' : 'Illustrative color and vessels');
        if (section) desc = language.about('eye_section', ABOUT.eye_section);
      } else if (regionGuide) {
        const [en, ko, enText, koText] = regionGuide;
        bilingual(en, ko);
        tag = tree ? language.primary(tree) : t('All vessels');
        desc = language.ko ? koText : enText;
      } else if (overview) {
        bilingual('Circulation', '혈액 순환');
        tag = t('1,034 vessel meshes');
        desc = language.about('vascular', ABOUT.vascular);
      } else if (alt) {
        bilingual(alt.name, alt.ko);
        tag = t(alt.type === 1 ? 'Separate pieces · same scale' : 'Reference anatomy');
        desc = language.about(ui.only, ABOUT[ui.only]);
      } else if (lung.mode() && lung.mode() !== 'surface') {
        const study = lungStudy(lung.mode());
        bilingual(study.name, study.ko);
        tag = t(
          ui.cut
            ? 'Illustrative tissue pattern'
            : study.blood
              ? 'Pulmonary circulation'
              : lung.separated()
                ? 'Exploded diagram'
                : 'Lung study',
        );
        desc = language.ko ? study.guide : study.notes;
      } else if (renalCut) {
        bilingual('Kidney section', '신장 단면');
        tag = t('Illustrative tissue pattern');
        desc = language.about('kidney_section', ABOUT.kidney_section);
      } else if (brainMode()) {
        if (arterial) {
          if (circle) bilingual('Circle of Willis', '윌리스동맥고리');
          else bilingual('Cerebral arteries', '뇌동맥');
          desc = language.about(ui.only, ABOUT[ui.only]);
        }
        tag = t(circle ? 'Highlighted segments · FMA50454' : 'Illustrative shading · no flow data');
      }
      const make = (el, text, cls) => {
        const n = document.createElement(el);
        n.textContent = el === 'button' || el === 'summary' ? t(text) : text;
        if (cls) n.className = cls;
        return n;
      };
      const header = $('anatomy-heading');
      header.replaceChildren(make('h1', heading));
      $('tissue-tag').hidden = !ui.study;
      $('tissue-rows').hidden = !ui.study;
      $('geometry-choices').hidden = !canSwitchGeometry();
      for (const button of all('[data-geometry]'))
        press(button, (button.dataset.geometry === 'model') === ui.functional);
      const signals = [
        '',
        'Body shape and movement',
        'Muscle activity and joint loads',
        'Modeled flow and organ signals',
        'Neural activity and pathways',
      ];
      $('geometry-note').textContent = ui.functional
        ? t(signals[state.activeScale])
        : t('Reference anatomy · independent of personal measurements');
      $('anatomy-layers').hidden = ui.study;
      $('layer-title').textContent = t(ui.study ? 'Skin structures' : 'Anatomical layers');
      shell.classList.toggle('skin-study', ui.study);
      for (const b of all('[data-tissue]')) {
        const key = b.dataset.tissue;
        const hidden = ui.hiddenTissues.has(key) || (!!ui.only && key !== ui.only);
        b.classList.toggle('muted', hidden);
        b.classList.toggle('current', key === info.key);
        b.lastElementChild.innerHTML = icon(hidden ? 'eyeOff' : 'eye');
        press(b.lastElementChild, !hidden);
      }
      const anatomyOnly =
        ui.study ||
        renal.active() ||
        !!tree ||
        !!digestive ||
        !!cranium ||
        !!region ||
        !!column ||
        arteryScope(ui.only) ||
        !!organStudy ||
        !!optics ||
        !!airway ||
        !!concept;
      for (const el of all('[data-read]')) el.closest('nav').hidden = anatomyOnly;
      if (anatomyOnly) {
        $('hwm-inspector-panel').hidden = true;
        $('sparkline-glucose').closest('.panel-section').hidden = true;
        $('hwm-system-ladder').closest('.panel-section').hidden = true;
      } else readings(ui.read);
      if (sub && sub !== heading) header.append(make('span', sub, 'ko'));
      if (tag) header.append(make('span', tag, 'part-code'));
      if (desc) header.append(make('p', desc));
      const section = $('related');
      section.replaceChildren();
      if (ui.study) {
        const link = make(
          'button',
          p || detail ? 'See all skin structures' : 'Return to whole body',
          'open-related',
        );
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () => {
          if (p || detail) showSkin();
          else {
            ui.history.length = 0;
            setScale(1);
            setSheet(null);
          }
        };
        section.append(link);
        skin.gallery(section, make);
      } else if (step) {
        if (step.keys.length === 1) {
          const link = make('button', 'Inspect highlighted part', 'open-related');
          link.insertAdjacentHTML('beforeend', icon('arrow'));
          link.onclick = () => visit(p.key);
          section.append(link);
        } else {
          const pieces = make('details', '', 'nearby path-pieces');
          pieces.open = step.keys.length <= 3;
          pieces.append(make('summary', t('Highlighted structures') + ' · ' + step.keys.length));
          for (const key of step.keys) {
            const row = make('button', language.primary(catalog.book.get(key)));
            row.dataset.flowPart = key;
            row.append(make('small', key));
            row.onclick = () => visit(key);
            pieces.append(row);
          }
          section.append(pieces);
        }
      } else if (renal.active()) {
        renal.inspect(section, make);
      } else if (lung.active()) {
        const link = make(
          'button',
          lung.whole() ? 'Inspect airway branches' : 'See all lung lobes',
          'open-related',
        );
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () => {
          if (lung.whole()) bookNav.open('respiratory');
          else lung.change('surface');
        };
        section.append(link);
        if (lung.whole()) lung.list(section, make);
      } else if (concept) {
        conceptList(controls, concept, section, make);
      } else if (canLocate(p) && !locator) {
        const link = make('button', 'Locate in body', 'open-related');
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () => switchLocation('body');
        section.append(link);
      } else if (abdomen.organ() && !p) {
        abdomen.inspect(section, make);
      } else if (mapped === 'organ_heart' && !p && canUseMesh()) {
        const link = make(
          'button',
          state.subFocus === 'heart' ? (ui.cut ? 'View exterior' : 'See inside the heart') : 'Explore the heart',
          'open-related',
        );
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () => {
          if (state.subFocus === 'heart') {
            changeCut(!ui.cut);
            refresh();
            setSheet(null);
          } else visit('organ_heart');
        };
        section.append(link);
        if (state.subFocus === 'heart') {
          const path = make('button', 'Trace blood flow', 'open-study');
          path.id = 'trace-blood';
          path.insertAdjacentHTML('beforeend', icon('arrow'));
          path.onclick = () => circulation.show(1);
          section.append(path);
        }
      } else if (mapped === 'brain_cortex' && !neural && !p && canUseMesh() && state.activeScale === 4) {
        const title = arterial
          ? circle
            ? 'Show all cerebral arteries'
            : 'View the circle of Willis'
          : ui.cut
            ? 'Show the surface'
            : 'Explore the midline';
        const link = make('button', title, 'open-related');
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () =>
          changeBrain(arterial ? (circle ? 'arteries' : 'circle') : ui.cut ? 'surface' : 'midline');
        section.append(link);
        const other = make('button', arterial ? 'Show the surface' : 'Explore the arteries', 'open-study');
        other.insertAdjacentHTML('beforeend', icon('arrow'));
        other.onclick = () => changeBrain(arterial ? 'surface' : 'arteries');
        section.append(other);
      } else if ((tree && !p) || (overview && regionGuide)) {
        vessels.gallery(section, make);
      } else if (mapped === 'dermal_shell' && canUseMesh()) {
        const study = make('button', 'Explore skin & hair', 'open-study');
        study.insertAdjacentHTML('beforeend', icon('arrow'));
        study.onclick = () => showSkin();
        section.append(study);
        const link = make('button', 'Explore the heart', 'open-related');
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () => visit('organ_heart');
        section.append(link);
      }
      if (overview && !regionGuide) vessels.gallery(section, make);
      if ((mapped === 'organ_lungs' || airway) && canUseMesh() && !lung.active()) {
        const link = make('button', 'Explore lung lobes', 'open-study');
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () => visit('organ_lungs');
        section.append(link);
      }
      if (organStudy && p) abdomen.inspect(section, make);
      if (!renal.active() && canUseMesh() && (abdomen.organ() === 'kidneys' || mapped === 'organ_kidneys'))
        renal.preview(section, make);
      if (airway) lung.airwayList(section, make);
      cardiac.list(section, make);
      brainGallery.list(section, make);
      if (digestive) gut.list(section, make);
      else if (canUseMesh() && (p?.group === 'digestive' || toothCode(p?.key) || cranium?.dental)) {
        gut.openFrom(p, section, make);
      }
      if (region || muscles.whole()) muscles.list(section, make);
      else if (column) spine.list(section, make);
      else if (canUseMesh() && (mapped === 'skeleton_spine' || spinePart(p?.key))) spine.link(section, make, p);
      if (cranium) skull.list(section, make);
      else if (
        canUseMesh() &&
        (info.key === 'FMA46565' || mapped === 'skeleton_cranium' || (p && skullStudy('skull_surface').include(p)))
      ) {
        const code = toothCode(p?.key);
        const link = make('button', code ? 'See this tooth in the arch' : 'Explore the skull', 'open-related');
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () => skull.change(code ? 'teeth' : 'surface', code);
        section.append(link);
      }
      if (optics) eye.list(section, make);
      else if (canUseMesh() && (info.key === 'FMA54450' || (p && eyeStudy('eye_muscles').include(p)))) {
        const link = make('button', 'Explore the left eye', 'open-related');
        link.insertAdjacentHTML('beforeend', icon('arrow'));
        link.onclick = () => eye.change('globe');
        section.append(link);
      }
      if (arteryScope(ui.only)) {
        const pieces = make('details', '', 'nearby path-pieces cerebral-pieces');
        pieces.open = true;
        const keys = circle
          ? ref.groups
              .get('cerebral arteries')
              .parts.filter((part) => ref.inCircle(part.key))
              .map((part) => part.key)
          : ['FJ1682', 'FJ1682M', 'FJ1725', 'FJ1725M', 'FJ1672', 'FJ1655', 'FJ1692', 'FJ1692M'];
        pieces.append(
          make('summary', t(circle ? 'Highlighted structures' : 'Arterial landmarks') + ' · ' + keys.length),
        );
        for (const key of keys) {
          const row = make('button', language.primary(catalog.book.get(key)));
          row.dataset.artery = key;
          row.append(make('small', key));
          press(row, p?.key === key);
          row.onclick = () => {
            setSheet(null);
            tap(key);
          };
          pieces.append(row);
        }
        section.append(pieces);
      }
      const targets =
        renal.active() || tree || region || cranium || column || organStudy || airway || optics || concept
          ? []
          : [...(p && mapped ? [mapped] : []), ...(arterial ? [] : related)]
              .filter((k) => !step?.keys.includes(k))
              .filter(
                (k) =>
                  k !== info.key && catalog.book.has(k) && !(mapped === 'dermal_shell' && k === 'organ_heart'),
              );
      if (targets.length) {
        const links = make('details', '', 'nearby');
        links.append(make('summary', 'Related structures'));
        targets.slice(0, lung.active() ? 7 : 4).forEach((k) => {
          const row = make('button', language.primary(catalog.book.get(k)));
          row.onclick = () => visit(k);
          links.append(row);
        });
        section.append(links);
      }
      if (p && !concept && !ui.study && !lung.active() && !renal.active() && !ui.flow && canUseMesh())
        parentList(controls, p, section, make);
      const panel = $('hwm-inspector-panel');
      let note = $('part-note');
      if (!note) {
        note = make('p', '', 'part-note');
        note.id = 'part-note';
        panel.prepend(note);
      }
      note.hidden = !p && !overview;
      note.textContent = overview
        ? t('Model readings for the skin')
        : !p
          ? ''
          : mapped
            ? language.ko
              ? language.primary(catalog.book.get(mapped)) + ' 전체에 대한 지표입니다.'
              : 'Readings for ' + catalog.book.get(mapped)?.caption.toLowerCase() + ' · whole component'
            : t('Reference geometry only. No subject measurements are linked to this part.');
      panel.classList.toggle('unlinked', !!p && !mapped);
      const isolated = canUseMesh() && (p || concept || (!ui.study && GROUPS[info.key]));
      $('isolate').disabled = !isolated && !cell.component(info.key);
      press($('isolate'), (ui.only === info.key || arterial || !!alt) && !ui.where);
      $('restore').hidden = ui.history.length === 0;
      $('reopen').hidden = !ui.hideRight;
      shell.classList.toggle('hide-right', ui.hideRight);
      shell.classList.toggle('model-cell', state.activeScale === 5);
      const modelTitle = ui.study
        ? 'Teaching model'
        : canUseMesh()
          ? 'BodyParts3D · Reference'
          : scene.customMeshes.size
            ? 'Custom mesh · Model'
            : 'Illustrative model';
      $('reference-type').textContent = t(modelTitle);
      $('stage-note').textContent = t(
        step
          ? 'Illustrated route'
          : ui.where
            ? 'Location'
            : ui.cut
              ? 'Section'
              : skinSeparated()
                ? 'Exploded diagram'
                : ui.only
                  ? 'Isolated'
                  : state.activeScale === 5
                    ? ui.structure
                      ? 'Organelles'
                      : 'Cellular pathways'
                    : '',
      );
      all('.scale-btn').forEach((b) => press(b, Number(b.dataset.scale) === state.activeScale));
      cell.sync();
      lung.sync();
      abdomen.sync();
      gut.sync();
      cardiac.sync();
      renal.sync();
      skull.sync();
      spine.sync();
      muscles.sync();
      skin.sync();
      eye.sync();
      vessels.sync();
      brainGallery.sync();
      if (brainMode() && !neural && !ui.cut)
        $('stage-note').textContent = t(
          circle ? 'Circle of Willis' : arterial || arteryScope(ui.only) ? 'Cerebral arteries' : 'Cortex',
        );
      syncConcept(controls, concept);
      bookNav.sync();
      renderStatus();
      syncSection();
      syncLayers();
      refreshFrame();
    }
    const controls = {
      $,
      all,
      on,
      press,
      renderFrameNow,
      frameArea,
      ui,
      ref,
      catalog,
      shell,
      small,
      reduce,
      scene,
      state,
      camera,
      canvas,
      refresh,
      syncSection,
      syncLayers,
      refreshFrame,
      setSheet,
      switchTab,
      readings,
      choose,
      tap,
      visit,
      pick,
      fit,
      fly,
      restoreView,
      framePreset,
      activeCamera,
      focus,
      isolate,
      defaults,
      setScale,
      setSubFocus,
      changeCut,
      faceCut,
      moveCut,
      changeBrain,
      showToast,
      setAnimationPaused,
      canUseMesh,
      pendingMesh,
      selectedKey,
      entry,
      syncLayerSlidersUI,
      draw,
      plane,
      showSkin,
      selectComponent,
      saveView,
      renderer,
    };
    const vessels = vesselExplorer(controls);
    controls.vessels = vessels;
    const cardiac = cardiacExplorer(controls);
    controls.cardiac = cardiac;
    const renal = renalExplorer(controls);
    controls.renal = renal;
    const brainGallery = neuralExplorer(controls, brainMode, changeBrain);
    const gut = digestiveExplorer(controls);
    controls.gut = gut;
    const bones = boneTransition(controls);
    controls.bones = bones;
    const spine = spinalExplorer(controls);
    controls.spine = spine;
    const skin = skinExplorer(controls);
    const muscles = muscleExplorer(controls);
    controls.muscles = muscles;
    const skull = skullExplorer(controls);
    controls.skull = skull;
    const eye = eyeExplorer(controls);
    controls.eye = eye;
    const lung = lungExplorer(controls);
    controls.lung = lung;
    const abdomen = abdominalExplorer(controls);
    controls.abdomen = abdomen;
    const cell = studioCell(controls);
    controls.cell = cell;
    const { closeSearch, bind, pause, moving } = studioControls(controls);
    controls.closeSearch = closeSearch;
    const { arrangeLabels, resetVisibility, labelsReady } = studioLabels(controls);
    controls.labelsReady = labelsReady;
    const circulation = createCirculation({ ...controls, closeSearch });
    controls.circulation = circulation;
    const codes = atlasViewCodes({ ...controls, closeSearch });
    controls.codes = codes;
    const bookNav = studioChapters({ ...controls, closeSearch });
    controls.openChapter = bookNav.open;
    function localize(code) {
      language.set(code);
      closeSearch();
      for (const row of all('[data-tissue]')) {
        const item = catalog.book.get(row.dataset.tissue);
        const name = language.primary(item);
        row.firstElementChild.textContent = name;
        row.lastElementChild.setAttribute('aria-label', language.ko ? name + ' 표시 전환' : 'Toggle ' + name);
      }
      for (const row of all('[data-cell-node]'))
        row.textContent = language.primary(catalog.book.get(row.dataset.cellNode));
      // The permanent catalogue contains structures. Transient results also
      // contain camera presets and are rebuilt when search opens again.
      for (const row of all('#structure-list .catalog-row')) {
        const item = catalog.book.get(row.dataset.key);
        row.firstElementChild.textContent = language.primary(item);
        row.querySelector('small').textContent = language.subtitle(item);
      }
      for (const node of all('[data-region]')) node.textContent = language.region(node.dataset.region);
      for (const [key, name] of STUDIO_LAYERS) {
        const row = $('layer-' + key).closest('.layer');
        row.querySelector('label').textContent = t(name);
        const solo = row.querySelector('[data-solo]');
        solo.title = language.ko ? t(name) + '만 보기' : 'Only ' + name;
        solo.setAttribute('aria-label', solo.title);
        const eye = $('eye-' + key);
        eye.title = language.ko ? t(name) + ' 표시 전환' : 'Toggle ' + name;
        eye.setAttribute('aria-label', eye.title);
      }
      const count = $('structure-list').querySelector('.results-note');
      if (ref)
        count.textContent = language.ko
          ? '참조 메쉬 ' + ref.parts.length.toLocaleString('ko') + '개 · 이름이나 ID로 검색'
          : ref.parts.length.toLocaleString('en') + ' reference meshes · Search by name or ID';
      else count.textContent = t('Explore model components');
      ctx.updateModeBadges();
      ctx.updatePreviewLabels();
      ctx.refreshAllHUD();
      refresh();
      if (!$('mobile-selection').hidden) $('tap-label').firstElementChild.textContent = language.primary(entry());
      refreshFrame();
    }
    function init() {
      bind();
      circulation.bind();
      gut.bind();
      cardiac.bind();
      renal.bind();
      brainGallery.bind();
      skull.bind();
      spine.bind();
      muscles.bind();
      skin.bind();
      eye.bind();
      vessels.bind();
      lung.bind();
      abdomen.bind();
      for (const b of all('[data-brain-mode]')) b.onclick = () => changeBrain(b.dataset.brainMode);
      codes.bind();
      bookNav.mount();
      for (const b of all('[data-skin-mode]')) b.onclick = () => setSkinMode(b.dataset.skinMode);
      for (const b of all('[data-location]')) b.onclick = () => switchLocation(b.dataset.location);
      for (const button of all('[data-geometry]'))
        button.onclick = () => changeGeometry(button.dataset.geometry === 'model');
      cell.bind();
      language.bind($('chapters'));
      on('language', () => localize(language.ko ? 'en' : 'ko'));
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          state.lastTs = 0;
          refreshFrame();
        }
      });
      syncLayerSlidersUI();
      ui.initialized = true;
      const saved = ctx.isStandalone ? window.__HWM_STUDIO_CONFIG__?.studioView : null;
      localize(saved?.language || (navigator.language.startsWith('ko') ? 'ko' : 'en'));
      const restored = applyStudioView(controls, saved);
      if (!renderer.webgl2 || reduce.matches || saved?.paused) pause(true);
      refresh();
      bookNav.route();
      return restored && Number.isFinite(saved.time) ? saved.time : 0.5;
    }
    function changeMesh(node, loaded) {
      ui.history.splice(0);
      if (!node) return;
      const sub = {
        organ_heart: 'heart',
        organ_liver: 'liver',
        fem_l4_l5_disc: 'l4_l5_fem',
        fem_knee_cartilage: 'knee_fem',
      }[node.component_id];
      if (sub) setSubFocus(sub, true);
      else setScale(node.scale_level, true);
      if (loaded && Object.hasOwn(scene.targetLayerOpacities, node.layer_group)) {
        scene.setLayerOpacity(node.layer_group, 1);
        syncLayerSlidersUI();
      }
      if (!ui.custom && loaded) showToast('Loaded a local mesh for this session. Exports omit local files.');
      ui.hideRight = false;
      selectComponent(node.component_id);
      refreshFrame();
    }
    function snapshotHtml() {
      if (!rootTemplate) return null;
      const view = state.onWorld
        ? { world: true, language: language.ko ? 'ko' : 'en', scale: 1 }
        : readStudioView(controls);
      return writeStudioSnapshot(rootTemplate, ctx.loadedPayload, view);
    }
    const api = {
      getViewCode: codes.create,
      openViewCode: codes.open,
      getFlowStep: () => ui.flow,
      showFlowStep: circulation.show,
      getAbdominalMode: abdomen.mode,
      setAbdominalMode: abdomen.change,
      getHeartMode: cardiac.mode,
      setHeartMode: cardiac.change,
      getRenalMode: renal.mode,
      setRenalMode: renal.change,
      getRenalPartCount: () => ref?.renal.parts.length || 0,
      getDigestiveMode: gut.mode,
      setDigestiveMode: gut.change,
      getSkullMode: skull.mode,
      setSkullMode: skull.change,
      getSpineMode: spine.mode,
      setSpineView: spine.change,
      getMuscleMode: muscles.mode,
      setMuscleView: muscles.change,
      getSectionThickness: muscles.thickness,
      getEyeMode: eye.mode,
      setEyeMode: eye.change,
      getVesselMode: vessels.mode,
      setVesselMode: vessels.change,
      showVesselRegion: vessels.frame,
      getBrainMode: brainMode,
      setBrainMode: changeBrain,
      getLungPartCount: () => ref?.lungs.parts.length || 0,
      getLungMode: lung.mode,
      setLungMode: lung.change,
      setAirwayMode: lung.airwayChange,
      getSelection: () => selectedKey(),
      getPartCount: () => ref?.parts.length || 0,
      search: (q) => catalog.search(q).map((e) => e.key),
      visit,
      showSkin,
      getSkinView: () => skin.current()?.key || null,
      isSkinStudy: () => ui.study,
      isInsideSkin: () => ui.study && !ui.only && ui.inside,
      isSkinSeparated: skinSeparated,
      getCamera: () => ({
        target: [...camera.target],
        radius: camera.radius,
        yaw: camera.azimuth,
        pitch: camera.elevation,
      }),
      getSlice: () => plane(),
      getLayers: () => ({ ...scene.targetLayerOpacities }),
      pick,
      getIsolated: () => ui.only,
      getLocation: () => ui.where,
      locate: switchLocation,
      isReference: canUseMesh,
      back: restoreView,
      openChapter: bookNav.open,
      getMotion: () => !!renderer.stats.moving,
    };
    return {
      pause,
      setWorldVisible(visible) {
        state.onWorld = visible;
        if (visible) {
          lastScale = 0;
          waitingFor?.dismiss();
          waitingFor = null;
        } else {
          state.lastTs = 0;
          refreshFrame();
        }
      },
      arrangeLabels,
      resetScope,
      framePreset,
      refresh,
      draw,
      init,
      api,
      defaults,
      needsAnimation,
      inMotion,
      snapshotHtml,
      changeMesh,
    };
  }

  studio.Explorer = Object.freeze({ createExplorer });
})(typeof window !== 'undefined' ? window : globalThis);
