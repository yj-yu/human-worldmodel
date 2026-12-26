/* Controls and readings for the garment cutaway. This is a second lens
 * on the active minute, including an uncommitted preview or a replay.
 * It has no write path to HomeDay, the player or the simulation. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const names = [
    ['통합', 'All'],
    ['심폐', 'Chest'],
    ['혈관', 'Vessels'],
    ['소화', 'Gut'],
    ['비뇨', 'Urinary'],
    ['골격', 'Bones'],
    ['팔', 'Arms'],
    ['다리', 'Legs'],
  ];
  const notes = [
    ['심장과 폐는 지금의 심박수와 호흡수로 움직입니다.', 'Heart and lungs move at the displayed rates.'],
    ['폐 움직임은 들숨의 진행을 나타냅니다.', 'Lobe motion illustrates the progress of a breath.'],
    ['심장의 수축은 기준 파형을 따릅니다.', 'The heart follows a reference contraction curve.'],
    [
      '섭취한 가용 탄수화물 중 위와 장에 남은 비율이 클수록 노란빛이 강해집니다.',
      'Gold tracks the share of consumed available carbs remaining in each compartment.',
    ],
    ['방광 윤곽은 모델의 소변량을 따릅니다.', 'The bladder outline follows simulated volume.'],
    [
      '갈비뼈와 척추, 골반은 몸통에 고정한 참조 형상입니다.',
      'Ribs, spine and pelvis form a fixed trunk reference.',
    ],
  ];
  const neutral = () => ({
    extended: true,
    muscle: true,
    side: 0,
    selected: 0,
    slice: null,
    opening: 0,
    framed: false,
    native: true,
    refined: false,
    solo: false,
    azimuth: 0,
    tilt: 0,
    zoom: 1,
    peel: 0,
    ribs: true,
    contrast: 1,
  });
  // Resolve explicit viewing requests only. No action, medication, meal
  // or dose silently becomes a change to a displayed part.
  function windowFor(key, size = 100) {
    const atlas = S.Body.anatomy();
    const part = atlas.ranges.get(key);
    if (!part) return null;
    for (const mode of [3, 4, 1, 2, 0]) {
      if (S.HomeSection.catalog(mode).some(([, rows]) => rows.includes(part)))
        return { windowPart: key, mode, opening: size };
    }
    return null;
  }
  function request(text) {
    if (typeof text !== 'string' || text.length > 144) return null;
    const line = text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
    const section =
      /^(?:몸속|인체) (.+?) (가로|축상|정면|관상|옆면|시상)\s*단면(?: 열어\s*줘)?[.!]?$/u.exec(line) ||
      /^slice (.+?) (axial|sagittal|coronal)[.!]?$/u.exec(line);
    if (section) {
      const name = section[1];
      const axis = ['가로', '축상', 'axial'].includes(section[2])
        ? 1
        : ['정면', '관상', 'coronal'].includes(section[2])
          ? 2
          : 0;
      // A multi-part organ opens unselected. Never report a lobe or
      // segment as the area of the entire organ.
      const group = new Map([
        ['간', 3],
        ['liver', 3],
        ['폐', 8],
        ['허파', 8],
        ['lungs', 8],
        ['lung', 8],
        ['신장', 5],
        ['콩팥', 5],
        ['kidneys', 5],
        ['kidney', 5],
      ]);
      if (group.has(name)) {
        const layer = group.get(name);
        return {
          mode: layer === 3 ? 3 : layer === 8 ? 1 : 4,
          opening: 0,
          sliceAxis: axis,
          sliceGroup: layer,
        };
      }
      const alias = { 심장: 'fj2428', heart: 'fj2428', '오른쪽 콩팥': 'fj3147', '왼쪽 콩팥': 'fj3145' };
      const found = request('reveal ' + (Object.hasOwn(alias, name) ? alias[name] : name));
      return found ? { ...found, opening: 0, sliceAxis: axis } : null;
    }
    const match =
      /^몸속 (.+?) 투시창(?: (\d{1,3})\s*%)?(?: 열어\s*줘)?[.!]?$/u.exec(line) ||
      /^reveal (.+?)(?: (\d{1,3})\s*%)?[.!]?$/u.exec(line);
    if (!match) return null;
    const size = Number(match[2] ?? 100);
    if (size > 100) return null;
    const name = match[1];
    const aliases = new Map([
      ['췌장', 'FJ2629'],
      ['pancreas', 'FJ2629'],
      ['췌관', 'FJ2630'],
      ['pancreatic duct', 'FJ2630'],
    ]);
    if (aliases.has(name)) return windowFor(aliases.get(name), size);
    const rows = S.Body.anatomy().parts.filter((p) =>
      [p.key, p.ko, p.name].some((n) => n?.toLowerCase() === name),
    );
    return rows.length === 1 ? windowFor(rows[0].key, size) : null;
  }
  function markup(t) {
    const { btn } = S.HomeView,
      { icon } = S.WorldView;
    const phrase = t('인물에 겹쳐 보기', 'Anatomy overlay');
    return `<aside id="hm-section" class="hm-glass" aria-label="${phrase}" hidden>
  <div class="hm-section-head"><b>${icon('focus', 17)}${phrase}</b><time id="hm-section-time"></time>
   ${btn('section-reset', t('정면으로 초기화', 'Reset cutaway'), icon('reset', 16))}
   ${btn('section', t('겹쳐 보기 닫기 (X)', 'Close overlay (X)'), icon('close', 17))}</div>
  <div class="hm-section-tabs" role="group" aria-label="${t('표시할 구조', 'Structures')}">
   ${names.map((label, i) => btn('section-' + i, t(...label), '', '', 'aria-pressed="' + (i === 0) + '"')).join('')}</div>
  <div class="hm-scope-part"><select id="hm-structure" aria-label="${t('강조할 구조', 'Structure to highlight')}"></select>
   ${btn('section-solo', t('선택한 구조만 보기', 'Isolate selected structure'), t('단독', 'Solo'), '', 'aria-pressed="false" disabled')}
   ${btn('section-cycle', t('한 호흡 재생', 'Play one breath'), icon('pulse', 14) + t('한 호흡', 'Breath'), '', 'hidden')}</div>
  <div id="hm-section-nums"></div>
  ${S.HomeCycle.markup(t)}
  <div id="hm-section-cut">
  <label class="hm-section-peel"><span>${t('단면 깊이', 'Slice depth')}</span>
  <input type="range" id="hm-peel" min="0" max="100" value="0">
  <output for="hm-peel" id="hm-peel-value">0%</output></label>
  ${btn('section-lock', t('몸에 고정한 단면 켜기와 끄기', 'Toggle a body-fixed plane'), t('고정 단면', 'Fixed plane'), '', 'data-sl="toggle" aria-pressed="false"')}
  </div>
  ${S.HomeSliceView.markup(t)}
  <div class="hm-section-peel" id="hm-aperture-row" hidden>
    ${btn('section-window', t('선택한 구조 앞의 조직 가리기', 'Hide tissue in front of this structure'), t('투시창', 'Reveal'), '', 'aria-pressed="false"')}
    <input type="range" id="hm-aperture" min="0" max="100" step="1" value="0" aria-label="${t('투시창 크기', 'Window size')}">
    <output id="hm-aperture-value" for="hm-aperture"></output>
    ${btn('section-frame', t('선택한 구조 중심으로 확대', 'Frame the selected structure'), t('확대', 'Focus'), '', 'aria-pressed="false"')}
  </div>
  <div class="hm-section-more">
   ${btn('section-ribs', t('뼈 윤곽', 'Bone guide'), '', '', 'aria-pressed="true"')}
   ${btn('section-faint', t('옅게 보기', 'Fade'), '', '', 'aria-pressed="false"')}
   ${btn('section-side', t('표시할 쪽 바꾸기', 'Switch side'), t('양쪽', 'Both sides'), '', 'hidden')}
   ${btn('section-detail', t('몸속 창', 'Details'), t('몸속 창', 'Details') + icon('more', 13))}
  </div>
  <div class="hm-detail-links" hidden>
  ${btn('section-native', t('췌장과 췌관 원본 표면', 'Full pancreas and duct surfaces'), t('원본', 'Full'), '', 'hidden aria-pressed="false"')}
  ${btn('pancreas-study', t('췌장과 췌관 3D 열기', 'Open pancreas and duct in 3D'), icon('focus', 14) + t('췌장 3D · 단면 열기', 'Pancreas in 3D · Sections'))}
  </div>
  <div id="hm-section-note"></div>
  </aside>`;
  }
  function readings(shown, ledger, mode) {
    const {
      at,
      run: { data },
    } = shown;
    const pulse = ['hr', '심박수', 'Heart rate', data.hr[at], 'bpm', 1];
    const breath = S.HomeBreath.measures(data, at);
    const row = S.HomeInside.atTime(shown, ledger, mode === 3 ? 1 : mode === 4 ? 3 : mode === 2 ? 2 : 0);
    if (mode === 1) return [pulse, breath[0], breath[1]];
    if (mode === 2)
      return [pulse, row.measures[2], ['stroke', '일회 박출량', 'Stroke volume', data.stroke[at], 'mL', 1]];
    if (mode === 3 || mode === 4) return row.measures;
    if (mode === 5)
      return [pulse, breath[0], ['energy', '활동 에너지', 'Active energy', data.energy[at], 'kcal', 1]];
    return [pulse, breath[0], row.measures[1]];
  }
  function create(scope, t, signal, redraw, interactive, save) {
    const $ = (id) => scope.querySelector('#hm-' + id);
    const button = (k) => scope.querySelector('[data-hm="section-' + k + '"]');
    const panel = $('section'),
      slider = $('peel'),
      opener = $('section-start');
    const press = (k, on) => button(k).setAttribute('aria-pressed', String(on));
    const state = { ...neutral(), mode: 0 };
    const cycle = S.HomeCycle.create(scope, t, signal, redraw, interactive);
    let source = null,
      ledger = null,
      previous = null;
    const parts = $('structure');
    const categories = [
      ['뼈', 'Bones'],
      ['식도와 위', 'Esophagus & stomach'],
      ['소장', 'Small intestine'],
      ['간', 'Liver'],
      ['췌장', 'Pancreas'],
      ['콩팥', 'Kidneys'],
      ['요관과 방광', 'Ureters & bladder'],
      ['심장과 혈관', 'Heart & vessels'],
      ['폐', 'Lungs'],
      ['대장', 'Large intestine'],
      ['폐문과 기관', 'Lung roots & trachea'],
      ['기관지와 폐혈관', 'Bronchi & pulmonary vessels'],
      ['팔 뼈', 'Arm bones'],
      ['다리뼈', 'Leg bones'],
      ['팔 근육', 'Arm muscles'],
      ['다리 근육', 'Leg muscles'],
    ];
    let listMode = -1,
      serial = 0,
      pending = null;
    const lockedPlane = S.HomeSliceView.create({
      panel,
      t,
      signal,
      state,
      choose,
      redraw,
      interactive,
      save,
    });
    const aperture = $('aperture');
    function windowSize() {
      const available = state.selected && state.mode < 5 && !state.solo && !state.slice;
      $('aperture-row').hidden = !available;
      press('frame', state.framed);
      button('frame').textContent = state.framed ? t('복귀', 'Back') : t('확대', 'Focus');
      aperture.value = state.opening;
      const label = state.opening ? state.opening + '%' : t('닫힘', 'Off');
      $('aperture-value').textContent = label;
      aperture.setAttribute('aria-valuetext', label);
      press('window', !!state.opening);
      panel.dataset.window = String(available ? state.opening : 0);
    }
    // Preserve the user's resolution preference across the lab round-trip.
    // A late download must never replace a new selection or a closed day.
    const resolution = button('native');
    let requestId = 0;
    function quality(name) {
      state.refined = name === 'full';
      panel.dataset.resolution = name;
      resolution.hidden = !name;
      resolution.disabled = name === 'loading';
      press('native', state.refined);
      const label =
        name === 'fallback'
          ? t('다시 받기', 'Retry')
          : name === 'loading'
            ? t('받는 중…', 'Loading…')
            : name === 'full'
              ? t('원본', 'Full')
              : t('간략', 'Basic');
      resolution.textContent = label;
      const title =
        name === 'fallback'
          ? t(
              '원본을 열지 못해 간략 모델로 표시 중입니다. 다시 받기',
              'Showing basic mesh. Retry full download',
            )
          : t('췌장과 췌관 원본 표면', 'Full pancreas and duct surfaces');
      resolution.title = title;
      resolution.setAttribute('aria-label', title);
    }
    function selectMesh(key) {
      const token = ++requestId;
      if (key !== 'FJ2629' && key !== 'FJ2630') return quality('');
      if (!state.native) return quality('overview');
      if (S.HomeSection.detailed()) return quality('full');
      quality('loading');
      function finish(name) {
        if (signal.aborted || requestId !== token) return;
        quality(name);
        if (!panel.hidden) {
          lockedPlane.sync();
          redraw();
        }
      }
      S.HomeSection.refine().then(
        () => finish('full'),
        () => finish('fallback'),
      );
    }
    function choose(id) {
      pending = null;
      serial++;
      if (!id && state.solo) {
        state.solo = false;
        state.zoom = 1;
      }
      if (!id) {
        state.opening = 0;
        state.framed = false;
      }
      state.selected = id;
      windowSize();
      const part = id ? S.Body.anatomy().byId[id] : null;
      parts.value = String(id);
      parts.title = part
        ? t(part.ko, part.name) + ' · ' + part.key
        : t('구조를 직접 누르거나 목록에서 고르세요', 'Tap a structure or choose from the list');
      panel.dataset.part = part?.key || '';
      panel.querySelector('.hm-detail-links').hidden = !S.Pancreas.keys.includes(part?.key);
      selectMesh(part?.key);
      button('solo').disabled = !id;
      press('solo', state.solo);
      lockedPlane.sync();
    }
    let covered = false;
    const live = () => (covered ? { ...state, extended: false } : state);
    function populate() {
      const key = [state.mode, state.side, state.muscle, state.extended, covered].join('/');
      if (listMode === key) return;
      listMode = key;
      parts.replaceChildren(new Option(t('구조 누르기 · 목록 선택', 'Tap or choose a part'), '0'));
      for (const [i, items] of S.HomeLimbs.catalog(live())) {
        const group = document.createElement('optgroup');
        group.label = t(...categories[i]);
        for (const part of items) {
          const option = new Option(t(part.ko, part.name) + ' · ' + part.key, String(part.id));
          group.append(option);
        }
        parts.append(group);
      }
      choose(0);
    }
    parts.addEventListener(
      'change',
      () => {
        choose(Number(parts.value));
        if (state.selected && state.slice) S.HomeSliceView.center(state);
        if (state.selected && state.mode < 5 && !state.solo && !state.slice) state.opening = 100;
        state.peel = 0;
        update();
        redraw();
      },
      { signal },
    );
    function pick(x, y) {
      const token = ++serial;
      pending = {
        x,
        y,
        serial: token,
        finish(id) {
          if (signal.aborted || panel.hidden || token !== serial) return;
          choose(id === state.selected ? 0 : id);
          redraw();
        },
      };
      redraw();
    }
    const update = () => {
      for (let i = 0; i < names.length; i++) press(i, state.mode === i);
      const limb = state.mode >= 6;
      const toggle = button('ribs');
      press('ribs', limb ? state.muscle : state.mode === 5 ? !covered && state.extended : state.ribs);
      toggle.disabled = state.mode === 5 && covered;
      const label = limb
        ? t('근육', 'Muscles')
        : state.mode === 5
          ? t('팔다리', 'Limbs')
          : t('뼈 윤곽', 'Bone guide');
      toggle.textContent = label;
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
      button('detail').hidden = limb;
      const side = button('side');
      side.hidden = !limb;
      side.textContent = t(
        ...[
          ['양쪽', 'Both sides'],
          ['왼쪽', 'Left'],
          ['오른쪽', 'Right'],
        ][state.side],
      );
      side.setAttribute('aria-label', side.textContent + ' · ' + t('표시할 쪽 바꾸기', 'Switch side'));
      button(6).disabled = button(7).disabled = covered;
      panel.dataset.side = String(state.side);
      panel.dataset.muscle = String(limb && state.muscle);
      panel.dataset.extended = String(state.mode === 5 && !covered && state.extended);
      press('faint', state.contrast < 1);
      windowSize();
      lockedPlane.sync();
      slider.value = state.peel;
      $('peel-value').textContent = state.peel + '%';
      slider.setAttribute('aria-valuetext', state.peel + '%');
    };
    aperture.addEventListener(
      'input',
      () => {
        state.opening = aperture.valueAsNumber;
        windowSize();
        interactive();
      },
      { signal },
    );
    slider.addEventListener(
      'input',
      () => {
        state.peel = slider.valueAsNumber;
        update();
        interactive();
      },
      { signal },
    );
    let diagram = false;
    function planView() {
      diagram = true;
      const name = t('몸통 단면', 'Trunk section');
      const hint = name + ' (X)';
      panel.setAttribute('aria-label', name);
      panel.querySelector('.hm-section-head b').textContent = name;
      opener.querySelector('span').textContent = name;
      const from = $('section-from');
      if (from) from.textContent = name;
      for (const entry of [opener, from]) {
        if (!entry) continue;
        entry.setAttribute('aria-label', hint);
        entry.title = hint;
      }
      for (const i of [5, 6, 7]) button(i).hidden = true;
      if (!state.slice || state.mode > 4) {
        Object.assign(state, neutral(), { mode: 1 });
        listMode = -1;
      }
    }
    function planSlice() {
      if (!diagram || state.slice) return;
      if (!state.selected && state.mode === 1) choose(S.Body.anatomy().ranges.get('FJ2428').id);
      state.peel = state.opening = 0;
      state.slice = S.HomeSliceView.start(state.mode, state.selected);
    }
    function show(visible) {
      panel.hidden = !visible;
      if (!visible) {
        cycle.stop();
        source = ledger = previous = null;
        lockedPlane.clear();
        pending = null;
        serial++;
        if (panel.contains(document.activeElement)) {
          const target = opener.offsetWidth ? opener : scope.querySelector('.hm-tools [data-hm="inside"]');
          target.focus({ preventScroll: true });
        }
      } else {
        populate();
        planSlice();
        update();
      }
      opener.setAttribute('aria-pressed', String(visible));
      scope.dataset.section = visible ? 'true' : 'false';
      redraw();
    }
    function command(k) {
      if (k === 'section') return show(panel.hidden);
      if (diagram && /^section-(?:[567]|lock|window|frame)$/.test(k)) return;
      if (cycle.command(k)) return;
      if (k === 'section-lock' && state.mode < 5) {
        lockedPlane.toggle();
      } else if (k === 'section-reset') {
        cycle.stop();
        Object.assign(state, neutral());
        populate();
        choose(0);
        planSlice();
      } else if (k === 'section-native' && !resolution.hidden && !resolution.disabled) {
        state.native = !state.refined;
        selectMesh(panel.dataset.part);
      } else if (k === 'section-frame' && state.selected && state.mode < 5 && !state.solo) {
        state.framed = !state.framed;
        state.zoom = 1;
      } else if (k === 'section-window' && state.selected && state.mode < 5 && !state.solo) {
        state.opening = state.opening ? 0 : 100;
      } else if (k === 'section-solo' && state.selected) {
        state.solo = !state.solo;
        state.zoom = state.solo ? 1.59 : 1;
        state.peel = 0;
        press('solo', state.solo);
      } else if (k === 'section-side' && state.mode >= 6) {
        state.side = (state.side + 1) % 3;
        state.peel = 0;
        state.zoom = 1;
        state.azimuth = 0;
        populate();
      } else if (k === 'section-ribs' && state.mode >= 5 && !covered) {
        if (state.mode === 5) state.extended = !state.extended;
        else state.muscle = !state.muscle;
        state.peel = 0;
        state.zoom = 1;
        populate();
      } else if (k === 'section-ribs') state.ribs = !state.ribs;
      else if (k === 'section-faint') state.contrast = state.contrast < 1 ? 1 : 0.58;
      else if (/^section-[0-7]$/.test(k)) {
        state.mode = Number(k.at(-1));
        if (state.mode >= 5) state.slice = null;
        if (covered && state.mode >= 6) state.mode = 5;
        state.side = 0;
        if ([3, 4, 6].includes(state.mode)) cycle.stop();
        populate();
        choose(0);
        if (state.slice) {
          state.slice = S.HomeSliceView.start(state.mode, 0, state.slice.axis);
          S.HomeSliceView.aim(state);
        }
        state.zoom = 1;
        state.peel = 0;
      } else return;
      update();
      redraw();
    }
    function frame(w, h) {
      const box = panel.getBoundingClientRect(),
        scopeBox = scope.getBoundingClientRect();
      const right = box.width < w * 0.48 ? box.width + Math.max(0, scopeBox.right - box.right) : 0;
      const top = right ? (h < 555 ? 48 : 78) : box.bottom - scopeBox.top + 4;
      const motion = $('motion').getBoundingClientRect();
      const compactWalk =
        panel.dataset.trace === 'stride' &&
        panel.dataset.cycle === 'held' &&
        !scope.querySelector('.hm-bottom').offsetWidth;
      const bottom = motion.height
        ? Math.max(0, scopeBox.bottom - motion.top)
        : compactWalk
          ? 18
          : Math.min(112, h * 0.169);
      const left = right && scope.querySelector('.hm-readout').offsetWidth ? Math.min(right, w * 0.375) : 0;
      return { top, bottom, left, right };
    }
    const captions = [
      ['왼쪽 팔꿈치', 'Left elbow'],
      ['오른쪽 팔꿈치', 'Right elbow'],
      ['왼쪽 무릎', 'Left knee'],
      ['오른쪽 무릎', 'Right knee'],
    ];
    function joints(s, rig) {
      if (!S.HomeLimbs.active(s)) return;
      if (!rig) throw new RangeError('pose');
      s.rig = rig;
      const box = $('section-nums');
      for (const node of box.children) {
        const v = node.querySelector('b'),
          f = rig.bends[Number(node.dataset.joint)].toFixed(1);
        if (v.textContent !== f) v.textContent = f;
      }
    }
    function snapshot(shown, motion, beats, w, h, asleep = false) {
      if (panel.hidden) return null;
      if (covered !== asleep) {
        covered = asleep;
        if (covered && state.mode >= 6) {
          state.mode = 5;
          state.side = 0;
          state.peel = 0;
          state.zoom = 1;
        }
        if (state.mode >= 5) populate();
        update();
      }
      const { run, at } = shown;
      if (source !== run) {
        source = run;
        ledger = S.Pathway.ledger(run);
        previous = null;
      }
      const { mode } = state;
      const volume = shown.drain?.left ?? ledger.renal.volume[at],
        mass = ledger.mass;
      const total = mass.consumed[at];
      const transit = total > 0 ? [mass.stomach[at] / total, mass.intestine[at] / total] : [0, 0];
      const linked = S.HomeLimbs.active(live());
      const trace = panel.dataset.trace;
      const id = [mode, at, linked, covered, trace, mode === 4 ? volume : 0].join('/');
      if (previous !== id) {
        $('section-time').textContent = S.WorldView.clock(shown.start + at);
        if (linked) {
          $('section-nums').innerHTML = captions
            .map((pair, i) =>
              (mode === 6 && i > 1) || (mode === 7 && i < 2)
                ? ''
                : `<div data-joint="${i}"><span>${t(...pair)}</span><b>—</b><small>°</small></div>`,
            )
            .join('');
        } else {
          const measures = readings(shown, ledger, mode);
          $('section-nums').innerHTML = measures
            .map(
              ([key, ko, en, v, unit, d]) =>
                `<div data-measure="${key}"><span>${t(ko, en)}</span><b>${v == null ? '—' : v.toFixed(d)}</b><small>${unit}</small></div>`,
            )
            .join('');
        }
        const clamped = mode === 4 && S.PathwayMesh.pose(volume).shown !== volume;
        $('section-note').textContent =
          (clamped
            ? t(
                '모양의 표시 범위를 넘었습니다. 수치를 확인하세요.',
                'Volume outside the shape range. Use the numeric value.',
              )
            : trace === 'stride'
              ? t(
                  '두 곡선은 무릎 굽힘, 아래 두 줄은 접지 시간입니다. 발이 뜨면 밑창과 바닥 사이 거리를 표시합니다. 걷기 미리 보기는 기록에 남지 않습니다.',
                  'Curves show knee flexion. The bars show ground contact. Swing height is sole clearance. Previewing a walk leaves the log unchanged.',
                )
              : trace === 'pedal'
                ? t(
                    '왼쪽 페달이 맨 위일 때 0°입니다. 두 선은 양쪽 무릎의 굽힘입니다. 토크는 크랭크의 평균값입니다.',
                    'Left pedal at the top is 0°. Lines show knee flexion. Torque is the crank average.',
                  )
                : linked
                  ? t(
                      '인물 자세에서 계산한 굽힘 각도입니다. 곧게 펴면 0°입니다.',
                      'Flexion in the avatar pose. A straight joint reads 0°.',
                    )
                  : covered && mode === 5
                    ? t('이불 아래 팔과 다리 자세는 생략합니다.', 'Limb poses under the covers are omitted.')
                    : t(...notes[mode])) +
          ' ' +
          t('가상 인체 · 설명용 모형', 'Simulation · illustrative');
        panel.dataset.at = String(at);
        panel.dataset.mode = String(mode);
        previous = id;
      }
      const hit = pending;
      pending = null;
      const current = {
        ...live(),
        hit,
        ...S.HomeSection.sample(run.data, at, motion, beats),
        volume,
        urineMass: shown.drain?.mass ?? ledger.renal.mass[at],
        transit,
      };
      lockedPlane.snapshot(current, at);
      current.frame = frame(w, h);
      return current;
    }
    function inspect(shown, elapsed, motion, beats, locked, action, player) {
      const riding =
        action?.kind === 'ergometer' && (state.mode === 7 || (state.mode === 5 && state.extended));
      const walker = !action && player && (state.mode === 7 || (state.mode === 5 && state.extended));
      return cycle.frame(
        shown.run.data,
        shown.at,
        elapsed,
        motion,
        beats,
        !!(locked && (state.mode <= 2 || riding || walker)),
        riding ? action : null,
        walker ? player : null,
      );
    }
    return {
      snapshot,
      inspect,
      joints,
      detail() {
        const bin = S.HomeSection.catalog(state.mode).find(([, list]) =>
          list.some((p) => p.id === state.selected),
        );
        return bin ? [0, 1, 1, 1, 1, 3, 3, 2, 5, 1, 5, 5][bin[0]] : [0, 5, 2, 1, 3, 0][state.mode];
      },
      pick,
      command,
      show,
      planView,
      restore(saved) {
        // In-memory view only, never supplied by the day import.
        state.mode = saved.mode;
        state.muscle = saved.muscle;
        state.side = saved.side;
        state.extended = saved.extended;
        populate();
        Object.assign(state, saved, { slice: saved.slice ? { ...saved.slice } : null });
        choose(saved.selected);
        show(true);
      },
      settings: () => ({ ...state, slice: state.slice ? { ...state.slice } : null }),
      state,
      get active() {
        return !panel.hidden;
      },
    };
  }
  S.HomeSectionView = Object.freeze({ create, markup, readings, neutral, request, windowFor });
})(globalThis);
