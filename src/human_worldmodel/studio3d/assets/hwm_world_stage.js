/* Whole-body stage. All pointer and annotation coordinates are CSS pixels. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body;
  const { icon, btn, tool, metricLayer, scales, palette, unit } = S.WorldView;
  const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const order = [0, 1, 2, 3, 5, 6, 7, 4];
  // The main camera and the magnifier look at the same world. Sparse
  // tissues retain a faint landmark so gaps still have spatial context.
  const lensLayers = [
    B.presets.surface,
    [0.07, 1, 0.17, 0, 0, 0, 0, 0],
    [0.1, 0, 1, 0, 0, 0, 0, 0],
    [0.08, 0, 0.1, 1, 0, 0, 0, 0],
    [0.07, 0, 0.08, 0, 1, 0, 0, 0.11],
    [0.07, 0, 0.08, 0, 0, 1, 0.16, 0.09],
    [0.06, 0, 0.04, 0, 0, 0.17, 1, 0.3],
    [0.07, 0, 0.07, 0, 0, 0, 0.45, 1],
  ];
  const landmarks = [
    'FJ2811',
    'FJ1433M',
    'FJ2428',
    'FJ1833',
    'FJ2564',
    'lung-right-upper',
    'FJ2428',
    'FJ2428',
  ];
  function initial() {
    return {
      view: S.Footing.home(),
      ground: true,
      trail: true,
      levels: B.presets.state.slice(),
      preset: 'state',
      reveal: true,
      cut: 0,
      part: null,
      focus: -1,
      delta: false,
      pair: false,
      multi: false,
      systems: S.LayerViews.defaults(),
      organs: false,
      referenceBeat: 0,
      referenceBreath: 0.38,
      pan: false,
      lens: null,
      section: null,
      labels: true,
      readout: 'overview',
      solo: null,
      motion: null,
      beat: 0,
      studyMode: null,
      heartDepth: 0,
      breath: 0.38,
      digestMode: 'route',
      gastricStudy: 4,
      gastricPhase: 0,
      gastricOpen: false,
      gastricSite: 1,
      zoomed: false,
    };
  }
  function signalKeys(st) {
    const keys = [...B.metrics];
    // The skeleton is a stationary anatomical landmark. Neither physical
    // loading nor a change in bone biology is inferred from energy use.
    keys[2] = null;
    keys[metricLayer[st.metric]] = st.metric;
    return keys;
  }
  // Coordinates in the reference mesh, independent of profile height and
  // camera. Positive x = anatomical left, y = superior, z = anterior.
  const sections = [
    { min: -333, max: 332, start: 7, yaw: 1.36, pitch: -0.05, zoom: 3.45 },
    { min: 1, max: 1718, start: 1298, yaw: 0, pitch: -1.22, zoom: 2.76 },
    { min: -134, max: 156, start: 20, yaw: 0.23, pitch: -0.05, zoom: 2.68 },
  ];
  function sectionLabel(t, axis) {
    return t(['시상', '횡단', '관상'], ['Sagittal', 'Axial', 'Coronal'])[axis];
  }
  function sectionPlane(s) {
    if (!s) return [0, 0, 0, 1];
    const side = s.flip ? -1 : 1;
    const plane = [0, 0, 0, (side * s.at) / 1000];
    plane[s.axis] = -side;
    return plane;
  }
  function sectionControls({ l: { t }, section: s, preset }) {
    const axes = [1, 0, 2].map((i) =>
      btn('section-' + i, sectionLabel(t, i), '', 'w-chip', `aria-pressed="${i === s?.axis}"`),
    );
    const head = `<div class="w-row w-head" id="w-section-title"><h2>${t('3D 단면', '3D section')}</h2>${s ? btn('section-off', t('단면 닫기 (S)', 'Exit section (S)'), icon('close', 14) + t('닫기', 'Close'), 'w-text-button') : ''}</div>
      <div class="w-section-axes">${axes.join('')}</div>`;
    if (!s) return head;
    const focus = preset === 'tract';
    const digest = preset === 'digest';
    const { min, max } = digest
      ? [
          { min: -150, max: 150 },
          { min: 880, max: 1340 },
          { min: -80, max: 125 },
        ][s.axis]
      : focus
        ? [
            { min: -110, max: 110 },
            { min: 780, max: 1180 },
            { min: -65, max: 110 },
          ][s.axis]
        : sections[s.axis];
    const [lo, hi] = t(
      [
        ['오른쪽', '왼쪽'],
        ['발', '머리'],
        ['뒤', '앞'],
      ],
      [
        ['Right', 'Left'],
        ['Feet', 'Head'],
        ['Back', 'Front'],
      ],
    )[s.axis];
    const stops = digest
      ? [
          [
            [-46, '우측', 'Right'],
            [4, '유문부', 'Antrum'],
            [50, '좌측', 'Left'],
          ],
          [
            [1218, '간', 'Liver'],
            [1175, '위', 'Stomach'],
            [1120, '췌장', 'Pancreas'],
            [1010, '소장', 'Bowel'],
          ],
          [
            [5, '뒤쪽', 'Back'],
            [33, '췌장', 'Pancreas'],
            [58, '위', 'Stomach'],
          ],
        ][s.axis]
      : focus
        ? [
            [
              [-59, '우측 콩팥', 'Right'],
              [0, '방광', 'Bladder'],
              [62, '좌측 콩팥', 'Left'],
            ],
            [
              [1106, '콩팥', 'Kidneys'],
              [1008, '요관', 'Ureters'],
              [896, '방광', 'Bladder'],
              [829, '요도', 'Urethra'],
            ],
            [
              [-13, '뒤쪽', 'Back'],
              [3, '방광', 'Bladder'],
              [28, '앞쪽', 'Front'],
            ],
          ][s.axis]
        : s.axis === 1
          ? [
              [1618, '머리', 'Head'],
              [1298, '가슴', 'Chest'],
              [1108, '복부', 'Belly'],
              [882, '골반', 'Pelvis'],
            ]
          : s.axis === 0
            ? [
                [-88, '우측', 'Right'],
                [0, '중앙', 'Midline'],
                [88, '좌측', 'Left'],
              ]
            : [
                [-54, '후방', 'Back'],
                [0, '중앙', 'Center'],
                [59, '전방', 'Front'],
              ];
    return (
      head +
      `<div class="w-section-box">
      <label for="w-section-depth"><span>${lo}</span><output id="w-section-pos">${s.at} mm</output><span>${hi}</span></label>
      <input id="w-section-depth" type="range" min="${min}" max="${max}" step="1" value="${s.at}" aria-label="${t('모형 단면 위치 (mm)', 'Model section position (mm)')}" aria-valuetext="${s.at} mm">
      <div class="w-section-stops">${stops.map(([n, ko, en]) => btn('section-to-' + n, t(ko, en), '', 'w-chip', `aria-pressed="${n === s.at}"`)).join('')}</div>
      <div class="w-row">${btn('section-flip', t('반대편 보기', 'Flip side'), icon('rotate', 15) + t('반대편', 'Flip side'), 'w-text-button', `aria-pressed="${s.flip}"`)}
      ${btn('section-fit', t('단면에 맞춰 보기', 'Frame section'), icon('focus', 15) + t('정렬', 'Align'), 'w-text-button')}</div>
      <p>${t('기준 모형의 좌표입니다. 개인의 신체 치수나 의료 영상은 제공하지 않습니다.', 'Reference mesh coordinates only. No individual measurements or medical imaging.')}</p>
    </div>${S.Sections.markup(t)}`
    );
  }
  function layers(st) {
    const { t, name } = st.l;
    const keys = signalKeys(st);
    const preset = (key) =>
      btn(
        'preset-' + key,
        name(key === 'skeleton' ? 'bone' : key),
        '',
        'w-chip',
        `aria-pressed="${key === st.preset}"`,
      );
    const solo = t('이 레이어만 보기', 'Isolate layer'),
      restore = t('조합 복원', 'Restore layers');
    return `<div class="w-row w-head"><h2>${t('보는 방식', 'View presets')}</h2>${btn('preset-state', t('처음으로', 'Reset'), icon('reset', 14) + t('초기화', 'Reset'), 'w-text-button')}</div>
      ${st.multi ? `<p class="w-note">${t('세 화면의 카메라와 시간은 같습니다. 불투명도를 바꾸면 내 조합 화면이 갱신됩니다. 값과 색은 전신 변화를 나타냅니다.', 'The three views share one camera and clock. Opacity edits update My layers. Values and colors refer to whole-body changes.')}</p>` : ''}
      <div class="w-presets">${Object.keys(B.presets).map(preset).join('')}</div>
      <div class="w-detail-links">
        ${[
          ['heart', '심장 내부', 'Heart'],
          ['gas', '폐포와 기체 교환', 'Gas exchange'],
          ['depth', '깊이 탐색', 'Body depth'],
          ['oral', '식사 표식', 'Meal tracer'],
          ['liver', '간소엽', 'Liver lobule'],
          ['tubule', '근위세뇨관', 'Renal tubule'],
          ['pulse', '맥파', 'Pulse'],
          ['flow', '혈류 분배', 'Blood flow'],
          ['achilles', '아킬레스건', 'Achilles'],
          ['hand', '손과 팔', 'Hand & arm'],
          ['oxygen', '근육 산소', 'Muscle oxygen'],
          ['thermal', '피부와 체온', 'Body heat'],
        ]
          .map(([k, ko, en]) => btn('detail-' + k, t(ko, en), '', 'w-chip'))
          .join('')}
      </div>
      <div class="w-ground-toggle">
        ${btn('ground', t('바닥과 발 디딤 표시', 'Show ground and foot contact'), icon('walk', 15) + t('바닥과 접지', 'Ground'), 'w-chip', `aria-pressed="${st.ground !== false}"`)}
        ${btn('trail', t('발목·페달·음식의 이동 궤적', 'Ankle, pedal and food paths'), icon('film', 15) + t('동작 궤적', 'Motion trails'), 'w-chip', `aria-pressed="${st.trail !== false}"`)}
      </div>
      ${sectionControls(st)}
      <div class="w-row w-head"><h2>${t('3D 실험실', '3D labs')}</h2>${btn('labs', t('실험실 한눈에 보기', 'Explore labs'), icon('labs', 14) + t('전체 보기', 'View all'), 'w-text-button')}</div>
      ${S.WorldLabs.links(t, 'layers')}
      <div class="w-row w-head"><h2>${t('레이어 불투명도', 'Layer opacity')}</h2>${st.section ? '' : btn('blend', t('부위별 투시', 'Anatomical reveal'), '', 'w-chip', `aria-pressed="${st.reveal}"`)}</div>
      ${st.reveal && !st.section ? `<label class="w-cut">${t('골격', 'Bone')}<input id="w-cut" type="range" min="-380" max="380" step="5" value="${Math.round(st.cut * 1000)}" aria-label="${t('투시 경계 이동', 'Move reveal boundary')}">${t('근육', 'Muscle')}</label>` : ''}
      <div class="w-tissues">${order
        .map((i) => {
          const label = name(B.keys[i]),
            pct = Math.round(st.levels[i] * 100),
            key = keys[i];
          return `<div class="w-tissue" data-tissue-row="${i}" style="--tone:${B.colors[i]}">
          <div class="w-row">
            ${btn('toggle-' + i, label, icon(pct ? 'show' : 'hide', 17) + label, 'w-layer-label', `aria-pressed="${!!pct}"`)}
            ${tool('inspect-' + i, label + ' · ' + t('렌즈로 보기', 'Open in lens'), 'lens', 'w-inspect')}
            ${btn('solo-' + i, st.solo?.index === i ? restore : solo, st.solo?.index === i ? t('복원', 'Restore') : t('단독', 'Solo'), 'w-only', `aria-pressed="${st.solo?.index === i}"`)}
          </div>
          <div class="w-row">
           <input aria-label="${label + ' ' + t('불투명도', 'opacity')}" type="range" min="0" max="100" step="1" value="${pct}" data-opacity="${i}">
           <output>${pct}%</output>
          </div>
          ${st.delta ? (key ? `<button class="w-correlate" type="button" data-w="metric-${key}">${name(key)} <span data-change="${key}"></span> ${unit(key)}</button>` : `<small>${t('고정 해부 기준', 'Static reference')}</small>`) : ''}
        </div>`;
        })
        .join('')}</div>
      <p class="w-note">${t('투시를 켜면 장기가 보이도록 부위별로 투명도를 조절합니다. 색은 레이어와 연결한 전신 수치입니다. 별도 피부 지도에서 연구 집단의 국소 측정값을 볼 수 있습니다.', 'Reveal adjusts opacity by region to show organs. Colors refer to linked whole-body metrics. The separate skin map shows local measurements from study groups.')}</p>`;
  }
  function stage(host, st, actions) {
    const $ = (id) => host.querySelector('#w-' + id);
    const { t, name, ko } = st.l;
    const el = $('surface');
    const dialog = $('dialog');
    // A full-size dialog can cover the body on first load. Keep the simulation
    // live but leave the body undrawn until the first reveal.
    let covered = actions.covered;
    let firstLayout = !covered && document.readyState === 'interactive';
    const stride = S.WorldStride.create(host, st);
    const sequence = S.WorldSequence.create(host, st, actions);
    const airflow = S.Airflow.create(host, st);
    const ground = S.Footing.create(host, st);
    const multi = S.LayerViews.create(host, st);
    const rig = S.ReachRig,
      reach = S.WorldReach.create(host, st);
    let walkPose = null,
      referencePose = null;
    let selectedLeft = false;
    const tract = () => st.preset === 'tract' && !st.multi;
    const flow = S.TractView.create(host, st, actions);
    const digestion = S.DigestionView.create(host, st, actions);
    const chest = () => st.preset === 'chest' && !st.multi;
    const breath = S.ChestView.create(host, st, actions);
    const heart = S.HeartView.create(host, st, actions);
    const pulse = S.PulseView.create(host, st, actions);
    const pulseMode = () => S.PulseView.active(st);
    const ankle = S.AchillesView.create(host, st, actions);
    const speeds = S.StancePairView.create(host, st, actions);
    const speedMode = () => S.StancePairView.active(st);
    const calfMode = () => S.AchillesView.active(st) || speedMode();
    const hand = S.HandView.create(host, st, actions);
    const handMode = () => S.HandView.active(st);
    const oxygen = S.MuscleOxygenView.create(host, st, actions);
    const oxygenMode = () => S.MuscleOxygenView.active(st);
    const thermal = S.ThermalView.create(host, st, actions);
    const thermalMode = () => S.ThermalView.active(st);
    const depthView = S.DepthView.create(host, st, actions);
    const depthMode = () => S.DepthView.active(st);
    const oral = S.OralView.create(host, st, actions, (key, pose) => center(body.find(key), pose), render);
    const oralMode = () => S.OralView.active(st);
    const response = S.BodyResponseView.create(host, st, actions, (key, pose) => center(body.find(key), pose), render);
    const responseMode = () => S.BodyResponseView.active(st);
    const live = S.LiveMotionView.create(host, st, actions, (key, frame, bladder) => {
      const part = body.find(key);
      if (!part?.bounds) return null;
      const { breath, tidal } = frame.state;
      if (part.key === S.BodyTract.bladder) return S.BodyTract.center(part, bladder, frame.pose, rig);
      const center = S.Thorax.center(part, S.Thorax.frame(breath, tidal));
      return frame.pose ? rig.anchor({ ...part, bounds: { ...part.bounds, center } }, frame.pose) : center;
    });
    const liveMode = () => S.LiveMotionView.active(st);
    const recovery = S.WalkReturnView.create(host, st, actions);
    const recoveryMode = () => S.WalkReturnView.active(st);
    const voidView = S.VoidView.create(host, st, actions, render);
    const voidMode = () => S.VoidView.active(st);
    const gas = S.GasView.create(host, st, actions, render);
    const gasMode = () => S.GasView.active(st);
    const liver = S.LiverView.create(host, st, actions, render);
    const liverMode = () => S.LiverView.active(st);
    const tubule = S.TubuleView.create(host, st, actions, render);
    const tubuleMode = () => S.TubuleView.active(st);
    const microscope = () => liverMode() || tubuleMode() || gas.micro();
    const adjacentMode = () => liveMode() || recoveryMode() || depthMode() || oralMode() || liverMode() || tubuleMode() || gasMode() || voidMode() || responseMode() || thermalMode() || oxygenMode() || handMode();
    const adjacent = () => {
      if (liveMode()) return live;
      if (recoveryMode()) return recovery;
      if (depthMode()) return depthView;
      if (oralMode()) return oral;
      if (liverMode()) return liver;
      if (tubuleMode()) return tubule;
      if (gasMode()) return gas;
      if (voidMode()) return voidView;
      if (responseMode()) return response;
      if (thermalMode()) return thermal;
      if (oxygenMode()) return oxygen;
      return hand;
    };
    const limbMode = () => calfMode() || adjacentMode();
    const study = () => {
      if (adjacentMode()) return adjacent();
      if (speedMode()) return speeds;
      if (calfMode()) return ankle;
      return pulseMode() ? pulse : heart;
    };
    function chestLayers() {
      const on = chest();
      return { diaphragmOnly: on, airwayOnly: on && !!st.airwayOnly };
    }
    function volume(left = false) {
      const run = left ? st.result.base : st.result.current;
      const end = run.data.bladder[st.minute];
      if (st.organs) return organs.volume(left) ?? end;
      if (left) return end;
      if (voidMode()) return voidView.bladder();
      if (oralMode()) return oral.bladder();
      if (responseMode()) return response.bladder();
      if (st.sequence && sequence.inset.beforeVoid()) {
        const sample = run.samples.find((s) => s.at === st.minute);
        if (sample) return sample.ml + sample.remaining;
      }
      return flow.volume() ?? end;
    }
    function center(p, pose = walkPose, left = false) {
      if (!p?.bounds) return null;
      if (
        p.key &&
        p.key !== S.BodyTract.bladder &&
        p.bounds.center[1] >= 0.94 &&
        p.bounds.center[1] <= 1.54
      ) {
        const run = left ? st.result.base : st.result.current;
        const c = S.Thorax.frame(left ? st.referenceBreath : st.breath, run.data.tidal[st.minute]);
        const moved = S.Thorax.center(p, c);
        return pose ? rig.anchor({ ...p, bounds: { ...p.bounds, center: moved } }, pose) : moved;
      }
      return S.BodyTract.center(p, volume(left), pose, rig);
    }
    const body = B.create(el, {
      studio: true,
      tract: true,
      digestive: true,
      thorax: true,
      rig,
      fallback: () => actions.toast(t('기본 3D 보기로 전환했습니다.', 'Switched to software 3D.')),
    });
    const organs = S.PairOrgans.create(host, st, body);
    if (st.motion == null)
      st.motion = !body.info().software && !root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cross = null;
    function drawSection() {
      if (!st.section) {
        cross = null;
        return;
      }
      if (!cross) cross = S.Sections.create(host, st, choosePart);
      cross.render(volume());
    }
    const pointers = new Map();
    let projection,
      pickedRay = null,
      frameId = 0,
      finishTimer = 0,
      coarse = false,
      dragged = false,
      start,
      lastTap = null,
      disposed = false,
      last = 0,
      drawn = 0;
    let pinsKey = '',
      lastYaw = NaN,
      fitted = null;
    const button = (key) => host.querySelector('[data-w="' + key + '"]');
    const set = (key, v) => button(key).setAttribute('aria-pressed', String(v));
    const setLabel = (key, label) => {
      const b = button(key);
      b.title = label;
      b.setAttribute('aria-label', label);
    };
    const scenes = [
      'system-integumentary',
      'system-muscular',
      'system-skeletal',
      'brain',
      'system-digestive',
      'lungs',
      'heart',
      'system-cardiovascular',
    ];
    let loupe,
      ring,
      draggingLens = false,
      lensFrame = 0;
    const rect = $('lens');
    function lensStatus() {
      const l = st.lens;
      host.dataset.pair = String(st.pair);
      $('pair-head').hidden = !st.pair;
      rect.hidden = $('lens-tools').hidden = !l;
      $('camera').hidden = !!l;
      $('surface').setAttribute(
        'aria-label',
        l
          ? t(
              '렌즈 안을 드래그하거나 방향키로 이동합니다. 바깥에서 회전합니다. Esc로 닫습니다.',
              'Drag inside or use arrow keys to move the lens. Drag outside to orbit. Escape closes it.',
            )
          : st.pair
            ? t(
                '왼쪽은 기준, 오른쪽은 현재 조건입니다. 드래그하면 두 몸이 함께 회전합니다. C로 비교를 닫습니다.',
                'Reference on the left, scenario on the right. Drag to orbit both. Press C to exit comparison.',
              )
            : st.multi
              ? t(
                  '같은 몸을 레이어별로 봅니다. 드래그나 방향키로 함께 회전하고 눌러 같은 위치를 표시합니다. Shift+L로 닫습니다.',
                  'Three layers of the same body. Drag or use arrow keys to orbit. Select a part to mark its position across views. Shift+L exits.',
                )
              : t(
                  '3D 전신. 드래그 또는 방향키로 회전, 더블클릭으로 확대, 0으로 초기화',
                  '3D body. Drag or use arrows to rotate, double-click to zoom, press 0 to reset',
                ),
      );
      if (!l) return;
      if (!loupe) {
        loupe = B.create($('loupe'), {
          tract: true,
          digestive: true,
          thorax: true,
          rig,
          pixels: 255000,
          software: body.info().backend === 'Canvas 2D',
        });
      }
      $('lens-layer').value = l.index;
      button('lens-power').textContent = l.power + '×';
      setLabel('lens-power', t('배율 변경 · 현재 ', 'Change magnification · currently ') + l.power + '×');
      button('lens-less').disabled = l.size <= 2;
      button('lens-more').disabled = l.size >= 6;
      rect.style.setProperty('--tone', B.colors[l.index]);
    }
    function lensAt(x, y) {
      if (!st.lens || !projection) return;
      const { width: w, height: h } = projection;
      st.lens.x = clip(x / w, 0, 1);
      st.lens.y = clip(y / h, 0, 1);
    }
    function aimLens(p = body.find(landmarks[st.lens.index]), force = false) {
      if (!projection || !p) return;
      const { width: w, height: h } = projection;
      const [x, y] = projection.project(center(p));
      if (x >= 0 && x <= w && y >= 0 && y <= h) lensAt(x, y);
      else if (force) {
        st.view = S.Footing.home();
        fitted = null;
        lensAt(...B.frame(st.view, w, h).project(center(p)));
      } else lensAt(w / 2, h / 2);
    }
    function openLens(index, fixed) {
      const p = st.part;
      st.lens = { x: 0.5, y: 0.5, index, size: st.lens?.size ?? 3, power: st.lens?.power ?? 2 };
      aimLens(fixed ? undefined : (p ?? undefined), fixed);
      st.part = null;
      st.focus = -1;
      lensStatus();
      el.focus({ preventScroll: true });
    }
    function renderLens(effects, quick) {
      const l = st.lens;
      if (!l || !projection || !loupe) return;
      const { width: w, height: h } = projection;
      const d = Math.round(
        Math.min(Math.min(w, h) * 0.79, Math.max(100, Math.min(w, h) * (0.1 * l.size + 0.04)), l.size * 86),
      );
      // When the centre ray approaches the scalp or the toes, keep the
      // complete rim on screen while the ray continues to the pointer.
      const safeMargin = Math.min(6, (Math.min(w, h) - d) * 0.5);
      const pad = d / 2 + safeMargin;
      const x = clip(w * l.x, pad, w - pad),
        y = clip(h * l.y, pad, h - pad);
      if (ring?.d !== d) rect.style.width = rect.style.height = d + 'px';
      if (ring?.x !== x || ring?.y !== y)
        rect.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
      ring = { x, y, d };
      loupe.draw(
        B.detailView(st.view, w, h, w * l.x, h * l.y, d, l.power),
        {
          levels: lensLayers[l.index],
          ...chestLayers(),
          ...digestion.options(),
          bladder: volume(),
          tractOnly: tract(),
          pose: walkPose,
          effects,
          arterialOnly: st.metric === 'sbp',
          delta: st.delta,
          focus: st.part?.layer ?? -1,
          part: st.part?.id || 0,
          reveal: false,
          plane: sectionPlane(st.section),
          beat: st.beat,
          breath: st.breath,
          tidal: st.result.current.data.tidal[st.minute],
        },
        quick,
      );
    }
    function inLens(x, y) {
      return st.lens && ring && Math.hypot(x - ring.x, y - ring.y) <= ring.d / 2;
    }
    function shiftLens(dx, dy) {
      if (!st.lens || !projection) return;
      lensAt(st.lens.x * projection.width + dx, st.lens.y * projection.height + dy);
      if (!lensFrame)
        lensFrame = requestAnimationFrame(() => {
          lensFrame = 0;
          if (st.active && !disposed) renderLens(signals(), true);
        });
    }
    function finishLens() {
      cancelAnimationFrame(lensFrame);
      lensFrame = 0;
      renderLens(signals(), false);
    }
    let lastMulti = st.multi,
      lastTract = tract(),
      lastDigest = digestion.active(),
      lastHeart = st.studyMode,
      lastChest = chest();
    // A stride or reach can also finish on a clock tick without a
    // command. Update the rail only when the active view changes.
    const nav = $('regions');
    let lastRegion;
    function regions() {
      const current =
        st.multi || st.section || st.pair || st.organs || st.lens || st.stride || st.sequence || st.reach
          ? null
          : depthMode() ? 'depth' : recoveryMode() || gasMode() ? 'chest' : oralMode() || liverMode() ? 'digest' : tubuleMode() || voidMode() ? 'tract' : responseMode() ? 'response' : thermalMode()
            ? 'thermal'
            : oxygenMode()
              ? 'oxygen'
              : handMode()
                ? 'hand'
                : calfMode()
                  ? 'achilles'
                  : st.preset;
      const back = nav.querySelector('[data-w=dp-return]');
      if (!st.depthBookmark || depthMode()) back?.remove();
      else if (!back)
        nav.insertAdjacentHTML(
          'afterbegin',
          btn('dp-return', t('깊이 탐색 위치로 돌아가기', 'Back to the same surface'),
            icon('left', 16) + '<span>' + t('깊이', 'Depth') + '</span>', 'w-region'),
        );
      if (current === lastRegion) return;
      lastRegion = current;
      nav.hidden = current === null;
      if (!nav.hidden)
        for (const button of nav.children)
          button.setAttribute('aria-pressed', String(button.dataset.w === 'region-' + current));
    }
    function status() {
      if (st.pair || st.organs || st.section || st.lens) st.multi = false;
      if (
        lastMulti !== st.multi ||
        lastTract !== tract() ||
        lastChest !== chest() ||
        lastHeart !== st.studyMode ||
        lastDigest !== digestion.active()
      ) {
        lastMulti = st.multi;
        lastTract = tract();
        lastDigest = digestion.active();
        lastChest = chest();
        lastHeart = st.studyMode;
        actions.layersChanged();
      }
      multi.update();
      lensStatus();
      organs.update();
      host.dataset.section = String(!!st.section);
      host.dataset.tract = String(tract());
      host.dataset.chest = String(chest());
      host.dataset.heart = String(!!st.studyMode);
      host.dataset.pulse = String(pulseMode());
      host.dataset.achilles = String(calfMode());
      host.dataset.paces = String(speedMode());
      host.dataset.hand = String(handMode());
      host.dataset.oxygen = String(oxygenMode());
      host.dataset.thermal = String(thermalMode());
      host.dataset.depth = String(depthMode());
      host.dataset.oral = String(oralMode());
      host.dataset.response = String(responseMode());
      host.dataset.movingBody = String(liveMode());
      host.dataset.recovery = String(recoveryMode());
      host.dataset.void = String(voidMode());
      host.dataset.gas = String(gasMode());
      host.dataset.liver = String(liverMode());
      host.dataset.tubule = String(tubuleMode());
      button('pace-open').hidden = !S.AchillesView.active(st);
      button('difference').disabled = pulseMode() || limbMode();
      button('motion').hidden = limbMode();
      host.dataset.digest = String(digestion.active());
      host.dataset.overview = String(!st.studyMode && !st.pair && !st.multi && !st.section &&
        !st.stride && !st.sequence && !st.reach && !st.lens && !st.organs &&
        !chest() && !tract() && !digestion.active());
      regions();
      $('preset-name').textContent = liveMode() ? t('실시간 전신', 'Body in motion') : recoveryMode() ? t('운동 후 회복', 'Recovery') : depthMode() ? t('깊이 탐색', 'Body depth') : oralMode() ? t('식사 표식', 'Meal tracer') : liverMode() ? t('간소엽', 'Liver lobule') : tubuleMode() ? t('근위세뇨관', 'Proximal tubule') : gasMode() ? t('기체 교환', 'Gas exchange') : voidMode() ? t('배뇨 과정', 'Voiding') : responseMode() ? t('몸의 반응', 'Body response') : thermalMode()
        ? t('체온', 'Body heat')
        : oxygenMode()
          ? t('근육 산소', 'Muscle O₂')
          : handMode()
            ? t('손', 'Hand')
            : calfMode()
              ? t('종아리', 'Calf')
              : pulseMode()
                ? S.MealFlowView.active(st)
                  ? t('식후 혈류', 'Meal flow')
                  : S.PerfusionView.active(st)
                    ? t('혈류 분배', 'Distribution')
                    : t('맥파', 'Pulse')
                : st.studyMode
                  ? t('심장', 'Heart')
                  : st.section
                    ? sectionLabel(t, st.section.axis)
                    : name(st.preset === 'skeleton' ? 'bone' : st.preset);
      set('pair', st.pair);
      set('difference', st.delta);
      button('labels').disabled = st.pair || !!st.section;
      set('natural', !st.delta);
      set('pan', st.pan);
      set('labels', st.labels);
      set('motion', st.motion);
      set('expand', st.expanded);
      setLabel('expand', st.expanded ? t('패널 표시', 'Show panels') : t('화면 확장', 'Expand view'));
      el.dataset.pan = String(st.pan);
      host.querySelector('.w-guide').innerHTML = st.delta
        ? `<span class="w-cool">${t('감소', 'Less')}</span><i></i><span class="w-warm">${t('증가', 'More')}</span> · ${t('기준 대비 · 지표별 척도', 'vs reference · per metric')}`
        : st.multi
          ? t(
              '함께 회전 · 선택한 구조의 중심 표시 · 전신 모의값',
              'Orbit together · Select to align a part · Whole-body values',
            )
          : st.lens
            ? t(
                '렌즈 안을 드래그해 이동 · 바깥에서 회전 · 눌러서 구조 선택',
                'Drag inside to move · Drag outside to orbit · Tap to identify',
              )
            : st.section
              ? t('단면을 드래그로 회전 · S로 닫기', 'Orbit the section · S to exit')
              : st.pan
                ? t('드래그로 이동 · 휠이나 두 손가락으로 확대', 'Drag to pan · Scroll or pinch to zoom')
                : t('드래그로 회전 · 두 번 눌러 확대', 'Drag to rotate · Double-tap to zoom');
      selected();
    }
    function selected() {
      const p = st.part;
      $('part').hidden = !p || !!st.studyMode;
      if (!p || st.studyMode) return;
      const heading = ko ? p.ko : p.name;
      $('part').innerHTML = `<div class="w-part-title"><strong></strong><small></small></div>
        ${tool('center-part', t('구조를 화면 중앙에 확대', 'Frame structure'), 'targets')}
        ${btn('dp-here',t('이 구조에서 깊이 탐색','Explore depth at this structure'),icon('group',15)+'<span>'+t('깊이','Depth')+'</span>', 'w-add')}
        ${p.key === 'FJ1833' ? btn('brain-slice-lab', t('뇌 MRI 단면 탐색', 'Explore brain MRI slices'), icon('group',15)+'<span>MRI</span>', 'w-add') : ''}
        ${p.key === 'FJ2824' ? btn('hv-open',t('간소엽과 간세포','Lobule and hepatocyte'),icon('lens',15)+'<span>'+t('간소엽','Lobule')+'</span>', 'w-add') : ''}
        ${S.Pancreas.keys.includes(p.key) ? btn('pancreas-study', t('췌장 3D에서 보기', 'View near the pancreas'), icon('lens', 15) + `<span>${t('췌장 3D', 'Pancreas')}</span>`, 'w-add') : ''}
        ${btn('detail', t('아틀라스에서 열기', 'View in atlas'), icon('cube', 16) + `<span>${t('상세', 'Atlas')}</span>`, 'w-add')}
        ${tool('deselect', t('선택 해제', 'Clear selection'), 'close')}`;
      $('part').querySelector('strong').textContent = heading;
      $('part').querySelector('small').textContent = [name(B.keys[p.layer]), p.fma, p.key].join(' · ');
    }
    function makePins() {
      const keys = signalKeys(st);
      const pts = [
        [5, 'lung-right-upper', 0, -0.043],
        [6, 'FJ2428', 1, -0.006],
        [4, 'FJ2564', 0, 0.094],
        [1, 'FJ1433M', 1, 0.044],
      ];
      if (['bladder', 'voided'].includes(st.metric)) pts[2] = [4, 'FJ3149', 0, 0.05];
      if (st.metric === 'diuresis' || st.metric === 'glucoseLoss') pts[2] = [4, 'FJ3147', 0, 0.065];
      if (st.metric === 'pressure') pts[0] = [3, 'FJ1833', 0, 0.041];
      if (st.metric === 'sbp') pts[3] = [7, 'FJ2219', 1, -0.095];
      else if (metricLayer[st.metric] === 7) pts[3] = [7, 'FJ3427', 1, -0.1];
      if (metricLayer[st.metric] === 0) pts[3] = [0, null, 1, 0.02];
      const coords = S.BodySparks.markers(st, pts, keys);
      const signature = coords.map((row) => row.join(',')).join('|');
      if (signature === pinsKey) return;
      pinsKey = signature;
      const pins = $('pins'),
        leaders = $('leaders');
      pins.innerHTML = '';
      leaders.innerHTML = '';
      for (const [k, p, side, offset] of coords) {
        const derived = S.BodySparks.derived[k];
        const tone = derived?.tone || palette[k];
        const label = derived ? st.l.t(...derived.label) : name(k);
        pins.insertAdjacentHTML(
          'beforeend',
          `<div class="w-marker ${side ? 'w-east' : 'w-west'}" style="--tone:${tone}" data-anchor="${p || ''}" data-offset="${offset}" data-side="${side}">
            ${derived ? S.BodySparks.pin(k,st) : btn('metric-' + k, label,
            `<small>${S.BodySparks.label(k,st.l)}</small><span><b data-w-read="${k}"></b> <em>${unit(k)}</em></span><span class="w-diff" data-change="${k}"></span>`,
            'w-pin')}
            ${S.BodySparks.html(k,st)}
            ${S.BodySparks.detail(k,p,st)}
          </div>`,
        );
        leaders.insertAdjacentHTML(
          'beforeend',
          `<g stroke="${tone}" fill="none"><path opacity=".68"/><circle r="6" opacity=".48"/><circle r="2.6" fill="${tone}" stroke="none"/></g>`,
        );
      }
    }
    // Link to the separate MRI viewer from the BodyParts3D brain. Reserve
    // the top toolbar, face and any visible metric cards before placement.
    function brainLink(w, h, project, boxes) {
      const link = $('brain-link');
      const p = !$('readings').hidden && !st.delta && st.view.zoom <= 1.12 &&
        st.metric !== 'pressure' && center(body.find('FJ1833'));
      if (!p) {
        link.hidden = true;
        return;
      }
      const [x, y] = project(p);
      const row = clip(y + 32, w < 440 ? 61 : 66, 96);
      let edge = null;
      if (y >= 0 && y <= Math.max(68, 0.09 * h) && x > 0 && x < w) {
        for (const width of [99, 51]) {
          for (const side of [1, -1]) {
            let space = side > 0 ? w - x : x;
            for (const [l, r, top, bottom] of boxes) {
              if (top < row + 19 && bottom > row - 19 && side * ((l + r) / 2 - x) > 0)
                space = Math.min(space, side > 0 ? l - x : x - r);
            }
            const offset = Math.min(space - width - 5, clip(h * 0.15, 40, 105));
            if (offset < Math.max(19, h * 0.065)) continue;
            edge = x + side * offset;
            link.dataset.side = side > 0 ? 'right' : 'left';
            link.dataset.compact = String(width === 51);
            break;
          }
          if (edge !== null) break;
        }
      }
      link.hidden = edge === null;
      if (link.hidden) return;
      link.style.left = edge + 'px';
      link.style.top = row + 'px';
      const dx = x - edge;
      const dy = y - row;
      const wire = link.querySelector('i');
      wire.style.width = Math.hypot(dx, dy) + 'px';
      wire.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
    }
    function position() {
      if (!projection) return;
      const { width: w, height: h, project } = projection;
      const invisible =
        limbMode() ||
        !!st.section ||
        tract() ||
        chest() ||
        digestion.active() ||
        st.multi ||
        !!st.reach ||
        sequence.inset.active() ||
        (st.sequence && !!walkPose?.props) ||
        st.pair ||
        !!st.lens ||
        !st.labels ||
        coarse ||
        st.view.zoom > 1.57 ||
        h < 247 ||
        w < 273;
      $('leaders').hidden = invisible;
      $('pins').hidden = invisible;
      const overview = host.dataset.overview === 'true' && st.preset === 'state' && !st.part;
      $('readings').hidden = invisible || !overview;
      // Short screens can fit this control even without the four charts.
      $('projection-link').hidden = !overview || coarse || !st.labels || st.view.zoom > 1.57 || w < 260 || h < 135;
      if ($('readout').value !== st.readout) $('readout').value = st.readout;
      // hidden is not reflected for SVG in some browsers.
      $('leaders').style.display = invisible ? 'none' : 'block';
      const phi = (st.view.yaw * 180) / Math.PI;
      const face = Math.round(((phi % 360) + 360) / 90) % 4;
      const pole = Math.abs(st.view.pitch) > 1.04 ? (st.view.pitch < 0 ? 'top' : 'bottom') : '';
      const compass = pole + phi;
      if (compass !== lastYaw) {
        lastYaw = compass;
        $('axis').innerHTML =
          `<i style="transform:rotate(${-phi}deg)"></i>${pole === 'top' ? t('위에서', 'Top') : pole === 'bottom' ? t('아래에서', 'Bottom') : t(['정면', '좌측', '후면', '우측'], ['Front', 'Left', 'Back', 'Right'])[face]}`;
      }
      if (invisible) {
        $('brain-link').hidden = true;
        return;
      }
      const boxes = [];
      const pins = $('pins').children,
        lines = $('leaders').children;
      // Update every trace before reading layout. Alternating offsets
      // with writes to the SVG connectors forces a reflow per pin.
      for (let j = 0; j < pins.length; j++) S.BodySparks.show(pins[j], st);
      const bounds = Array.from(pins, (pin) => [pin.offsetWidth, pin.offsetHeight, pin.offsetLeft]);
      const lastY = [-100, -100];
      for (let j = 0; j < pins.length; j++) {
        const pin = pins[j],
          group = lines[j],
          side = Number(pin.dataset.side);
        const xyz =
          center(body.find(pin.dataset.anchor)) ||
          (walkPose
            ? rig.point(walkPose.bones.subarray(9 * 8, 10 * 8), [0.111, 0.657, 0.016])
            : [0.181, 0.657, 0.016]);
        const [targetX, targetY] = project(xyz);
        const [W, H, left] = bounds[j];
        const y = clip(
          Math.max(lastY[side] + H + 6, targetY + Number(pin.dataset.offset) * h),
          H / 2 + 50,
          h - H / 2 - (st.delta ? 24 : 2),
        );
        const hide = targetY < 0 || targetY > h || targetX < 0 || targetX > w || y < lastY[side] + H + 4;
        pin.style.visibility = hide ? 'hidden' : 'visible';
        group.style.display = hide ? 'none' : '';
        if (hide) continue;
        boxes.push([left, left + W, y - H / 2, y + H / 2]);
        lastY[side] = y;
        pin.style.top = y - H / 2 + 'px';
        const sx = left + (side ? 0 : W),
          ex = sx + (targetX - sx) * 0.49;
        group.children[0].setAttribute('d', `M${sx} ${y}H${ex}L${targetX} ${targetY}`);
        for (let k = 1; k <= 2; k++) {
          group.children[k].setAttribute('cx', targetX);
          group.children[k].setAttribute('cy', targetY);
        }
      }
      brainLink(w, h, project, boxes);
    }

    function signals() {
      const { current, base } = st.result;
      const effects = signalKeys(st).map((k) =>
        k ? clip((current.data[k][st.minute] - base.data[k][st.minute]) / scales[k], -1, 1) : 0,
      );
      // In the duct view layer 3 carries only the translucent pancreatic shell.
      if (digestion.active() && st.digestMode === 'duct') effects[3] = 0;
      return effects;
    }
    function refreshViews() {
      flow.tick();
      digestion.tick();
      keepDigest();
      breath.tick(fitted?.key === 'FJ2428');
      heart.tick();
      pulse.tick();
      ankle.tick();
      speeds.tick();
      hand.tick();
      oxygen.tick((st.motion || coarse) && body.info().software);
      thermal.tick((st.motion || coarse) && body.info().software);
      depthView.tick();
      oral.tick();
      response.tick();
      live.tick();
      recovery.tick();
      voidView.tick();
      gas.tick(coarse);
      liver.tick(coarse);
      tubule.tick(coarse);
      stride.update();
      const hadReach = !!st.reach;
      reach.update();
      if (hadReach && !st.reach) {
        fitted = null;
        stride.update();
      }
      sequence.update();
      regions();
    }
    function render(clockTick = false) {
      if (covered || !st.active || disposed || !el.clientWidth || !el.clientHeight) return;
      // A clock tick in the two exclusive playback views only changes
      // their own overlays. Commands, resizing and mode changes still
      // reconcile all panels, including the hidden views and pin rail.
      const playback = clockTick === true && (liveMode() || recoveryMode());
      if (playback) study().tick();
      else refreshViews();
      // Set the current movement and schedule controls immediately. During
      // document startup, paint the body at its first observed viewport size.
      if (firstLayout) return;
      const effects = signals();
      walkPose = liveMode() ? live.pose() : st.sequence ? sequence.pose() : reach.pose() || rig.walk(stride.pose());
      referencePose = st.pair
        ? st.sequence
          ? sequence.pose(true)
          : reach.pose(true) || rig.walk(stride.pose(true))
        : null;
      if (
        fitted?.key &&
        (st.stride || st.reach || st.sequence || fitted.key === S.BodyTract.bladder) &&
        !st.section
      )
        framePoint(
          center(fitted, selectedLeft && st.pair ? referencePose : walkPose, selectedLeft && st.pair),
        );
      const quick =
        coarse ||
        (st.motion && (speedMode() || adjacentMode()) && body.info().software) ||
        stride.dayPose.moving() ||
        stride.moving() ||
        reach.moving() ||
        sequence.moving();
      const poses = liveMode() && live.dual() ? [walkPose, live.peerPose()] : [referencePose, walkPose];
      let camera = st.studyMode ? study().camera(panelWidth(), el.clientHeight) : st.view;
      if (st.multi && st.stride && walkPose && !st.sequence && !st.reach && !fitted) {
        // Allow for forward foot travel and handlebars in a narrow pane.
        const span = walkPose.stairs ? 1.52 : walkPose.riding ? 1.58 : walkPose.running ? 1.51 : 1.16;
        const depth = Math.max(
          0.795,
          span * Math.abs(Math.sin(camera.yaw)) + 0.49 * Math.abs(Math.cos(camera.yaw)),
        );
        const w = panelWidth(),
          h = el.clientHeight;
        const fit = Math.min(w / depth, h / 1.825) / Math.min(w / 0.795, h / 1.825);
        if (fit < 1) camera = { ...camera, zoom: camera.zoom * fit };
      }
      // The microscope covers the body viewport. Keep using the shared
      // gestures and the same minute without drawing a second 3D scene.
      if (microscope()) {
        projection = B.frame(B.initialView(), panelWidth(), el.clientHeight);
        position();
        return;
      }
      const mini = st.organs ? organs.prepare(poses) : null;
      if (!st.organs || organs.needsBodies(poses, quick)) {
        projection = body.draw(
          mini?.cameras[1] ?? camera,
          {
            levels: st.levels,
            ...chestLayers(),
            heart: heart.options(),
            arteries: pulse.options(),
            achilles: speedMode() ? speeds.options() : ankle.options(),
            ...digestion.options(),
            bladder: volume(),
            tractOnly: tract(),
            systems: st.multi ? multi.panes() : null,
            pose: walkPose,
            liveMotion: stride.dayPose.active(),
            dayPose: stride.dayPose.active(),
            effects,
            arterialOnly: st.metric === 'sbp',
            delta: st.delta,
            focus: st.focus,
            part: st.part?.id || 0,
            reference: adjacent().dual()
              ? adjacent().reference()
              : speedMode()
                ? speeds.reference()
                : st.pair
                  ? {
                      pose: referencePose,
                      ...digestion.options(true),
                      bladder: volume(true),
                      camera: mini?.cameras[0],
                      beat: st.referenceBeat,
                      breath: st.referenceBreath,
                      tidal: st.result.base.data.tidal[st.minute],
                      effects: [0, 0, 0, 0, 0, 0, 0, 0],
                    }
                  : null,
            cut: st.cut,
            reveal: st.reveal && !st.section,
            plane: sectionPlane(st.section),
            beat: st.beat,
            breath: st.breath,
            tidal: st.result.current.data.tidal[st.minute],
            ...adjacent().options(),
          },
          quick,
        );
      } else if (!mini) {
        // In narrow comparisons the two organs use all available space.
        projection = B.frame(st.view, panelWidth(), el.clientHeight);
      }
      if (st.organs) organs.render(poses, quick);
      if (st.studyMode) study().annotate(projection);
      if (liveMode() && live.inspecting()) live.inspected(body.inspection());
      // A tracked camera may have a different origin for each actor.
      // Keep floor annotations on coordinated whole-body projections.
      const groundFrame = liveMode() && live.tracking() ? null : projection;
      ground.update(groundFrame, poses, quick || st.playing, liveMode() ? live.foot() : null);
      if (playback) return;
      if (st.multi) multi.position(projection, center(st.part));
      flow.aim(projection, center, body.find);
      sequence.annotate(projection, body, walkPose);
      airflow.update(projection, walkPose, referencePose);
      renderLens(effects, quick || draggingLens);
      drawSection();
      position();
    }
    function animating() {
      return st.motion || stride.moving() || reach.moving() || sequence.moving();
    }
    function tick(now) {
      frameId = 0;
      if (!st.active || st.suspended || dialog.open || document.hidden || disposed || !animating() || coarse)
        return;
      const delta = last ? Math.min((now - last) / 1000, 0.35) : 0;
      last = now;
      const following = sequence.moving();
      sequence.tick(delta);
      stride.tick(delta);
      const reaching = reach.moving();
      reach.tick(delta);
      const toeOff = st.motion && limbMode() && study().advance(delta);
      if (st.motion && ((recoveryMode() && recovery.waiting()) || (liveMode() && live.waiting()))) {
        frameId = requestAnimationFrame(tick);
        return;
      }
      if (st.motion && !limbMode()) {
        const seconds = pulseMode()
          ? delta * (st.slowPulse ? 0.125 : 1)
          : chest() && st.slowBreath
            ? delta * 0.25
            : delta;
        digestion.advance(seconds);
        if (st.pair) {
          const { data } = st.result.base;
          st.referenceBeat = (st.referenceBeat + (seconds * data.hr[st.minute]) / 60) % 1;
          st.referenceBreath = (st.referenceBreath + (seconds * data.breaths[st.minute]) / 60) % 1;
        }
        const { data } = st.result.current;
        st.beat = (st.beat + (seconds * (pulse.rate() ?? data.hr[st.minute])) / 60) % 1;
        st.breath = (st.breath + (seconds * data.breaths[st.minute]) / 60) % 1;
      }
      if (
        toeOff ||
        (following && !sequence.moving()) ||
        (reaching && !reach.moving()) ||
        now - drawn >
          (body.info().software
            ? oxygenMode()
              ? 29
              : limbMode() || stride.moving() || stride.dayPose.moving() || reaching || following
                ? 34
                : 220
            : st.stride || stride.dayPose.moving() || st.reach || following || liveMode() || recoveryMode() || oxygenMode() || thermalMode() || depthMode() || oralMode() || responseMode() || voidMode() || gasMode() || liverMode() || tubuleMode()
              ? 16
              : 34)
      ) {
        drawn = now;
        render(true);
      }
      frameId = requestAnimationFrame(tick);
    }
    function reveal() {
      if (!covered) return startMotion();
      covered = false;
      if (st.active) sync();
    }
    function startMotion() {
      if (covered) return;
      airflow.resume();
      if (
        animating() &&
        !st.suspended &&
        !dialog.open &&
        !frameId &&
        st.active &&
        !document.hidden &&
        !disposed
      ) {
        last = 0;
        frameId = requestAnimationFrame(tick);
      }
    }
    function sync() {
      status();
      makePins();
      render();
      startMotion();
    }
    function move(end = false) {
      coarse = !end;
      if (finishTimer) clearTimeout(finishTimer);
      if (!end) finishTimer = setTimeout(() => move(true), 165);
      render();
      if (end) startMotion();
    }
    function reset() {
      if (st.studyMode) preset('state');
      sequence.recenter();
      reach.stop();
      closeSection();
      fitted = null;
      st.view = S.Footing.home();
      st.lens = null;
      st.pan = false;
      st.part = null;
      st.focus = -1;
      sync();
    }
    const panelWidth = () =>
      el.clientWidth / (st.pair || speedMode() || adjacent().dual() ? 2 : st.multi ? 3 : 1);
    function framePoint(target) {
      const w = panelWidth(),
        h = el.clientHeight;
      if (!w || !h) return;
      const v = st.view;
      const point = B.frame({ ...v, x: 0, y: 0 }, w, h);
      const [x, y] = point.project(target);
      v.x = (w / 2 - x) / point.scale;
      v.y = (y - h / 2) / point.scale;
    }
    function aimReach() {
      const upper = st.reach.upper;
      const w = panelWidth(),
        h = el.clientHeight;
      if (!w || !h) return;
      const zoom =
        Math.min(w / (upper ? 0.873 : 1.08), h / (upper ? 0.9 : 1.455)) /
        B.frame(B.initialView(), w, h).scale;
      st.view = { ...B.initialView(), yaw: upper ? 1.12 : -0.8, pitch: upper ? -0.145 : -0.137, zoom };
      framePoint(upper ? [0, 0.953, 0.058] : [0, 0.66, 0.085]);
      fitted = null;
    }
    function aimSection(align) {
      const s = st.section;
      if (!s) return;
      const { axis, at, flip } = s;
      const target = digestion.active()
        ? [0, 1.107, 0.038]
        : tract()
          ? [0, 0.987, 0.007]
          : [0, axis === 0 ? 1.256 : 1.238, axis === 1 ? 0.02 : 0];
      target[axis] = at / 1000;
      if (align) {
        const { yaw, pitch, zoom } = sections[axis];
        Object.assign(st.view, {
          yaw: yaw + (flip && axis !== 1 ? Math.PI : 0),
          pitch: flip && axis === 1 ? -pitch : pitch,
          zoom: digestion.active()
            ? axis === 1
              ? 5.65
              : 3.45
            : tract()
              ? axis === 1
                ? 6.44
                : 3.64
              : axis === 1 && at > 1490
                ? 4.85
                : zoom,
        });
        st.pan = false;
      }
      fitted = { bounds: { center: target } };
      framePoint(target);
    }
    function closeSection() {
      const s = st.section;
      if (!s) return;
      st.view = s.original;
      st.pan = s.pan;
      st.section = null;
      st.part = null;
      st.focus = -1;
      fitted = null;
      st.lens = null;
      lastTap = null;
    }
    function sectionCommand(k) {
      if (k === 'section-off') return closeSection();
      lastTap = null;
      st.part = null;
      st.focus = -1;
      st.lens = null;
      if (/^section-[012]$/.test(k)) {
        const axis = Number(k.slice(-1));
        const s = st.section;
        st.section = {
          axis,
          at:
            s?.axis === axis
              ? s.at
              : digestion.active()
                ? [4, st.digestMode === 'route' ? 1175 : 1120, 45][axis]
                : tract()
                  ? [0, 896, 0][axis]
                  : sections[axis].start,
          flip: s?.axis === axis && s.flip,
          original: s?.original ?? { ...st.view },
          pan: s?.pan ?? st.pan,
        };
      } else if (!st.section) return;
      else if (k === 'section-flip') st.section.flip = !st.section.flip;
      else if (k.startsWith('section-to-')) st.section.at = Number(k.slice(11));
      aimSection(true);
    }
    function zoom(factor, x, y) {
      if (microscope()) return study().zoom(factor, x, y);
      if (st.organs) return organs.zoom(factor, x, y);
      const cy = st.studyMode ? study().centerY(el.clientHeight) : el.clientHeight / 2;
      const cx = pulseMode() || limbMode() ? study().centerX(panelWidth(), x) : panelWidth() / 2;
      x ??= cx + (adjacent().dual() ? panelWidth() : 0);
      y ??= cy;
      if (!projection) return;
      const bodyViewport = adjacent().bodyAt(x);
      const basis = bodyViewport ? adjacent().projection() : projection;
      const v = bodyViewport ? adjacent().orbit() : st.view,
        k = clip(v.zoom * factor, 0.65, 18) / v.zoom;
      const width = panelWidth();
      if ((st.pair || st.multi || speedMode() || adjacent().dual()) && x >= width) x %= width;
      v.x += ((x - cx) / basis.scale) * (1 / k - 1);
      v.y -= ((y - cy) / basis.scale) * (1 / k - 1);
      v.zoom *= k;
      fitted = null;
    }
    function centerPart(p) {
      if (!p || !projection) return;
      if (st.studyMode) {
        const pos = limbMode()
          ? study().center(p)
          : pulseMode()
            ? p.bounds.center
            : S.CardiacMotion.model().point(p.bounds.center, B.wave(st.beat));
        const [x, y] = projection.project(pos);
        zoom(1.6, x + (adjacent().dual() ? panelWidth() : 0), y);
        move(true);
        return;
      }
      if (p.group === 'skin') {
        if (st.section) {
          aimSection(true);
          move(true);
          return;
        }
        return reset();
      }
      const v = st.view;
      const point = B.frame(v, panelWidth(), el.clientHeight);
      framePoint(center(p, selectedLeft && st.pair ? referencePose : walkPose, selectedLeft && st.pair));
      v.zoom = clip(
        (((0.55 * Math.min(panelWidth(), el.clientHeight)) / point.scale) * v.zoom) / p.bounds.maxExtent,
        1.35,
        13,
      );
      fitted = p;
      if (st.lens) Object.assign(st.lens, { x: 0.5, y: 0.5, power: 1 });
      move(true);
    }
    const point = (e) => {
      const box = el.getBoundingClientRect();
      return [e.clientX - box.left, e.clientY - box.top];
    };
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    function pick(x, y) {
      if (depthMode()) {
        const hit = body.pick(x, y);
        depthView.locate(x, y, hit);
        render();
        return hit;
      }
      if (oralMode() && oral.locate(x, y)) {
        render();
        return null;
      }
      if (liverMode() || tubuleMode()) {
        study().locate(x, y);
        render();
        return null;
      }
      if (gas.micro()) return null;
      selectedLeft = st.pair && x < panelWidth();
      if (sequence.moving()) actions.play(false);
      if (stride.moving() || reach.moving()) {
        stride.pause();
        reach.pause();
        render();
      }
      if (coarse) move(true);
      if (st.organs) {
        const item = organs.pick(x, y);
        render();
        return item;
      }
      const p = inLens(x, y) ? loupe.pick(x - ring.x + ring.d / 2, y - ring.y + ring.d / 2) : body.pick(x, y);
      // Preserve the actual tapped ray on the neutral, unsectioned body.
      // A posed or cut surface has no guaranteed counterpart in depth view.
      const sight =
        p && projection && !walkPose && !st.studyMode && !st.section && !st.lens &&
        !st.pair && !st.multi && !st.cut && st.preset !== 'digest'
          ? {
              key: p.key,
              xyz: S.BodyRay.onRay(projection, x, y),
              yaw: st.view.yaw,
              pitch: st.view.pitch,
              beat: st.beat,
              breath: st.breath,
              t: st.minute,
              run: st.result.current,
            }
          : null;
      const result = choosePart(p);
      pickedRay = sight;
      return result;
    }
    function choosePart(p) {
      pickedRay = null;
      if (liveMode() || recoveryMode() || thermalMode() || oralMode() || responseMode() || voidMode() || gasMode() || liverMode() || tubuleMode()) {
        study().pick(p);
        render();
        return p;
      }
      if (oxygenMode()) oxygen.pick(p);
      st.part = p;
      st.focus = p?.layer ?? -1;
      if (p && !st.studyMode) {
        const metric = signalKeys(st)[p.layer];
        if (metric) actions.metric(metric, false);
      }
      selected();
      render();
      return p;
    }
    function turn(dx, dy, at) {
      if (st.organs) return organs.turn(dx, dy);
      const v = adjacent().bodyAt(at) ? adjacent().orbit() : st.view;
      v.yaw = (v.yaw + dx) % (Math.PI * 2);
      v.pitch = clip(v.pitch + dy, -1.38, 1.38);
      if (fitted)
        framePoint(
          center(fitted, selectedLeft && st.pair ? referencePose : walkPose, selectedLeft && st.pair),
        );
    }
    function pan(dx, dy, at) {
      if (microscope()) return study().pan(dx, dy);
      if (st.organs) return organs.pan(dx, dy);
      fitted = null;
      if (!projection) return;
      const left = adjacent().bodyAt(at),
        v = left ? adjacent().orbit() : st.view;
      const scale = (left ? adjacent().projection() : projection).scale;
      v.x = clip(v.x + dx / scale, -1.15, 1.15);
      v.y = clip(v.y - dy / scale, -1.15, 1.15);
    }
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 2) return;
      el.setPointerCapture(e.pointerId);
      start = point(e);
      pointers.set(e.pointerId, start);
      dragged = pointers.size > 1;
      if (dragged && draggingLens) finishLens();
      draggingLens = !dragged && e.button === 0 && !e.shiftKey && !!inLens(...start);
      el.classList.add('w-held');
    });
    el.addEventListener('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev || !projection) return;
      const pos = point(e);
      if (!dragged && distance(pos, start) < 4) return;
      dragged = true;
      const dx = pos[0] - prev[0],
        dy = pos[1] - prev[1];
      if (draggingLens && st.lens && pointers.size === 1) {
        pointers.set(e.pointerId, pos);
        shiftLens(dx, dy);
        return;
      }
      if (pointers.size === 2) {
        const other = Array.from(pointers.values()).find((p) => p !== prev);
        if (!other) return;
        const ratio = Math.max(5, distance(other, pos)) / Math.max(5, distance(other, prev));
        zoom(ratio, (other[0] + prev[0]) / 2, (other[1] + prev[1]) / 2);
        pan(dx / 2, dy / 2, start[0]);
      } else if (st.pan || e.shiftKey || e.buttons & 6) pan(dx, dy, start[0]);
      else turn(-dx * 0.012, -dy * 0.009, start[0]);
      pointers.set(e.pointerId, pos);
      move();
    });
    function release(e) {
      if (!pointers.delete(e.pointerId) || pointers.size) return;
      el.classList.remove('w-held');
      if (draggingLens && dragged) finishLens();
      draggingLens = false;
      if (dragged || e.type !== 'pointerup') {
        lastTap = null;
        if (coarse) move(true);
        return;
      }
      const pos = point(e);
      if (lastTap && performance.now() - lastTap.at < 420 && distance(lastTap.pos, pos) < 22) {
        if (st.organs) {
          organs.detail(...pos);
          move(true);
        } else if (st.studyMode) {
          if (depthMode()) depthView.fit();
          else if (adjacent().bodyAt(pos[0]) && adjacent().orbit().zoom > 1.9) adjacent().resetOrbit();
          else if (adjacent().bodyAt(pos[0])) zoom(2.6, ...pos);
          else if (limbMode() && st.view.zoom > 1.9) study().fit();
          else if (st.view.zoom > 1.9)
            st.view = pulseMode() ? S.PulseView.initial() : S.HeartView.initial(st.studyMode);
          else zoom(2.6, ...pos);
          move(true);
        } else if (st.section && st.view.zoom > 5) {
          aimSection(true);
          move(true);
        } else if (st.view.zoom > 1.9 && !st.section) reset();
        else if (st.part && st.part.group !== 'skin') centerPart(st.part);
        else {
          zoom(2.6, ...pos);
          move(true);
        }
        lastTap = null;
      } else {
        pick(...pos);
        lastTap = { pos, at: performance.now() };
      }
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      el.addEventListener(type, release);
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const speed = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
        zoom(Math.exp(clip(-e.deltaY * speed * (e.ctrlKey ? 0.009 : 0.00155), -0.46, 0.46)), ...point(e));
        move();
      },
      { passive: false },
    );
    el.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === '0') {
        actions.command('home');
        return;
      }
      if (['=', '+', '-'].includes(k)) zoom(k === '-' ? 0.8 : 1.25);
      else if (k.startsWith('Arrow')) {
        const dx = Number(k === 'ArrowRight') - Number(k === 'ArrowLeft');
        const dy = Number(k === 'ArrowDown') - Number(k === 'ArrowUp');
        if (st.lens && !e.shiftKey) {
          e.preventDefault();
          shiftLens(dx * 14, dy * 14);
          return;
        }
        if (e.shiftKey || st.pan) pan(dx * 25, dy * 25);
        else turn(-0.15 * dx, -0.12 * dy);
      } else return;
      e.preventDefault();
      move();
    });
    el.addEventListener('keyup', (e) => {
      if (st.lens && e.key.startsWith('Arrow')) finishLens();
    });
    let framed;
    function fitDigest() {
      const w = panelWidth(),
        h = el.clientHeight;
      const cards = st.labels && !st.pair;
      const view = S.DigestionView.camera(st.digestMode, w, h, cards, S.DigestionView.opened(st));
      framed = { ...view, w, h, cards };
      return view;
    }
    function keepDigest() {
      if (
        !framed ||
        !digestion.active() ||
        st.section ||
        st.multi ||
        st.reach ||
        st.sequence ||
        st.stride ||
        st.lens
      )
        return;
      const v = st.view;
      if (
        v.x !== framed.x ||
        v.y !== framed.y ||
        v.zoom !== framed.zoom ||
        v.yaw !== framed.yaw ||
        v.pitch !== framed.pitch
      ) {
        framed = null;
        return;
      }
      if (
        panelWidth() !== framed.w ||
        el.clientHeight !== framed.h ||
        framed.cards !== (st.labels && !st.pair)
      )
        st.view = fitDigest();
    }
    function digestiveMode(mode) {
      st.digestMode = mode;
      if (mode !== 'wall') st.gastricOpen = false;
      st.levels = B.presets.digest.slice();
      st.part = null;
      st.focus = -1;
      st.pan = false;
      fitted = null;
      const portal = mode === 'portal',
        wall = mode === 'wall',
        route = mode === 'route';
      st.levels[4] = portal ? 0.33 : 1;
      if (mode === 'duct') st.levels[3] = 0.22;
      st.levels[7] = route
        ? 0.34
        : wall
          ? st.gastricOpen
            ? 0.12
            : 0.53
          : mode === 'pancreas'
            ? 0.54
            : mode === 'duct'
              ? 0.45
              : 1;
      if (st.reach || st.sequence) return;
      const view = fitDigest();
      if (st.section) {
        st.section.original = view;
        aimSection(false);
      } else st.view = view;
    }
    function preset(k) {
      if (st.studyMode) {
        if (pulseMode() || limbMode()) st.delta = st.deltaBeforeStudy ?? false;
        if (limbMode()) study().close();
        st.studyMode = null;
        st.view = S.Footing.home();
      }
      st.organs = false;
      closeSection();
      st.lens = null;
      st.levels = B.presets[k].slice();
      st.reveal = k === 'state';
      st.cut = 0;
      st.preset = k;
      st.solo = null;
      if (k === 'digest') return digestiveMode('route');
      st.part = null;
      st.focus = -1;
      if (st.reach || st.sequence) {
        fitted = null;
        return;
      }
      if (k === 'chest') {
        st.view = { ...B.initialView(), yaw: -0.11, pitch: 0, y: -0.362, zoom: 3.01 };
        st.pan = false;
        st.airwayOnly = false;
      } else if (k === 'tract') {
        st.view = { ...B.initialView(), yaw: -0.095, y: -0.126, zoom: 3.45 };
        st.pan = false;
      } else if (['deep', 'circulation'].includes(k) && st.view.zoom < 1.1 && k === 'deep') {
        st.view = { ...B.initialView(), zoom: 1.89, y: -0.369 };
      } else if (fitted || k === 'state' || st.view.zoom > 1.65) {
        st.view = S.Footing.home();
        if (host.dataset.riding === 'true') stride.aim();
      }
      fitted = null;
    }
    function custom() {
      st.solo = null;
      st.preset = 'custom';
      st.part = null;
      st.focus = -1;
    }
    function editLayers() {
      if (st.multi && !st.systems.includes('custom')) st.systems[2] = 'custom';
    }
    function slider(input) {
      if (input.id === 'w-readout') {
        actions.command('readout-' + input.value);
        return true;
      }
      if (st.studyMode && (input.id === 'w-cut' || input.hasAttribute('data-opacity'))) {
        preset(limbMode() ? 'state' : 'chest');
        status();
      }
      if (
        liver.slider(input) ||
        tubule.slider(input) ||
        gas.slider(input) ||
        live.slider(input) ||
        recovery.slider(input) ||
        voidView.slider(input) ||
        depthView.slider(input) ||
        oral.slider(input) ||
        response.slider(input) ||
        thermal.slider(input) ||
        oxygen.slider(input) ||
        hand.slider(input) ||
        speeds.slider(input) ||
        ankle.slider(input) ||
        pulse.slider(input) ||
        heart.slider(input) ||
        digestion.slider(input)
      ) {
        set('motion', false);
        // A pointer can emit dozens of slider events between two detailed
        // frames. Use the normal orbit preview and settle on the last time.
        if (((liveMode() && live.inspecting()) || (liverMode() && input.id === 'whv-zoom')) && input.type === 'range' && input.matches(':active')) move();
        else render();
        return true;
      }
      if (input.id === 'wc-phase') {
        breath.set(input.valueAsNumber / 1000);
        set('motion', false);
        render();
        return true;
      }
      if (input.id === 'wt-progress') {
        flow.choose(input.valueAsNumber);
        render();
        return true;
      }
      if (multi.change(input)) {
        lastTap = null;
        render();
        return true;
      }
      if (input.id === 'wd-progress' && st.organs) {
        actions.play(false);
        organs.empty(input.valueAsNumber);
        render();
        return true;
      }
      if (input.id === 'wd-key' && st.organs) {
        organs.change(input.value);
        render();
        return true;
      }
      if (input.id === 'w-sequence-position') {
        sequence.scrub(input.valueAsNumber);
        actions.values();
        render();
        return true;
      }
      if (input.id === 'w-reach-position') {
        reach.seek(input.valueAsNumber);
        move();
        return true;
      }
      if (input.id === 'w-stride-position') {
        stride.seek(input.valueAsNumber);
        move();
        return true;
      }
      if (input.id === 'w-section-depth' && st.section) {
        st.section.at = Number(input.value);
        $('section-pos').textContent = input.value + ' mm';
        input.setAttribute('aria-valuetext', input.value + ' mm');
        for (const b of $('layers').querySelectorAll('.w-section-stops button'))
          b.setAttribute('aria-pressed', String(b.dataset.w === 'section-to-' + input.value));
        st.part = null;
        st.focus = -1;
        selected();
        if (fitted) aimSection(false);
        move();
        return true;
      }
      if (input.id === 'w-lens-layer' && st.lens) {
        lastTap = null;
        st.lens.index = Number(input.value);
        st.part = null;
        st.focus = -1;
        lensStatus();
        selected();
      } else if (input.id === 'w-cut') {
        editLayers();
        st.cut = Number(input.value) / 1000;
      } else if (input.hasAttribute('data-opacity')) {
        editLayers();
        const i = Number(input.dataset.opacity);
        const row = input.closest('[data-tissue-row]');
        custom();
        st.levels[i] = Number(input.value) / 100;
        row.querySelector('output').textContent = input.value + '%';
        const toggle = row.querySelector('.w-layer-label');
        toggle.setAttribute('aria-pressed', String(st.levels[i] > 0));
        toggle.querySelector('svg').outerHTML = icon(st.levels[i] ? 'show' : 'hide', 17);
        if (!st.section) $('preset-name').textContent = name('custom');
        if (lastTract || lastDigest || lastChest) status();
        for (const b of $('layers').querySelectorAll('.w-presets button,.w-only'))
          b.setAttribute('aria-pressed', 'false');
        makePins();
        selected();
        actions.values();
      } else return false;
      render();
      return true;
    }
    function command(k, reading, detail) {
      if (k.startsWith('readout-')) {
        const name = k.slice(8);
        if (!Object.hasOwn(S.BodySparks.groups, name)) return false;
        const liverLink = name === 'hepatic' || st.readout === 'hepatic';
        st.readout = name;
        st.labels = true;
        const metric = S.BodySparks.groups[name].metric;
        if (metric && metric !== st.metric) actions.metric(metric, false);
        if (liverLink) actions.layersChanged();
        return true;
      }
      const artery = k.match(/^pulse-open-(food|map[0-5]?|current|5|8|15|22|36|38|44|50|48|54|29|45|51)$/);
      const openingHand = k === 'hand-open';
      const openingOxygen = k === 'oxy-open';
      const openingLiver = k === 'hv-open';
      const openingTubule = k === 'tu-open';
      const openingGas = k === 'ga-open';
      const moveEvent = /^mv-event-(\d+)$/.exec(k);
      const here = k === 'mv-here' ? { seconds: 60 * st.minute, layer: st.preset } : null;
      const openingLive = k === 'mv-open' || !!moveEvent || !!here;
      const recoveryEvent = /^rt-event-(\d+)$/.exec(k);
      const openingRecovery = k === 'rt-open' || !!recoveryEvent;
      const openingVoid = k === 'vo-open';
      const openingDepth = k === 'dp-open' || k === 'dp-here' || k === 'dp-return' || k.startsWith('dp-site-');
      const targetDepth = k.startsWith('dp-site-') ? k.slice(8) : st.part?.key;
      const sight =
        (k === 'dp-here' || k === 'dp-open') && pickedRay &&
        pickedRay.key === targetDepth && pickedRay.run === st.result.current &&
        pickedRay.t === st.minute && pickedRay.yaw === st.view.yaw && pickedRay.pitch === st.view.pitch
          ? pickedRay
          : null;
      const openingOral = k === 'ol-open';
      const openingResponse = k === 'rx-open';
      const openingThermal = k === 'ht-open';
      const openingPair = k === 'pace-open';
      const openingCalf = k === 'achilles-open' || openingPair;
      if (S.AchillesView.active(st) && k === 'achilles-body') {
        const gait = ankle.gait();
        preset('state');
        if (gait != null && stride.change()) stride.seek(gait);
        el.focus({ preventScroll: true });
        return true;
      }
      if (
        openingLiver ||
        openingTubule ||
        openingGas ||
        openingLive ||
        openingRecovery ||
        openingVoid ||
        openingDepth ||
        openingOral ||
        openingResponse ||
        openingThermal ||
        openingOxygen ||
        openingHand ||
        openingCalf ||
        artery ||
        (k.startsWith('heart-') && S.BodyHeart.modes.includes(k.slice(6)))
      ) {
        const fromGait = st.stride?.phase;
        const fromCalf = openingCalf && calfMode() ? study().info() : null;
        if (st.pair) command('pair');
        if (st.multi) command('multi');
        if (st.stride) command('stride-stop');
        if (st.reach) command('reach-stop');
        if (st.sequence) command('sequence-stop');
        const route = artery ? pulse.route(artery[1]) : null;
        const openingLimb = openingCalf || openingHand || openingOxygen || openingThermal || openingDepth || openingOral || openingResponse || openingLive || openingRecovery || openingVoid || openingGas || openingLiver || openingTubule;
        if (!st.studyMode || pulseMode() || limbMode() || openingLimb)
          preset(openingLimb ? 'state' : 'chest');
        fitted = null;
        lastTap = null;
        if (artery || openingLimb) {
          st.deltaBeforeStudy = st.delta;
          st.delta = false;
          if (openingLiver) liver.open();
          else if (openingTubule) tubule.open();
          else if (openingGas) gas.open();
          else if (openingLive) live.open(moveEvent ? Number(moveEvent[1]) : undefined, here);
          else if (openingRecovery) recovery.open(recoveryEvent ? Number(recoveryEvent[1]) : null);
          else if (openingVoid) voidView.open();
          else if (openingDepth) {
            depthView.open(targetDepth, k === 'dp-return', sight, reading);
            pickedRay = null;
          }
          else if (openingOral) oral.open(fromGait);
          else if (openingResponse) response.open(fromGait);
          else if (openingThermal) thermal.open(fromGait);
          else if (openingOxygen) oxygen.open(fromGait);
          else if (openingHand) hand.open();
          else if (openingPair) speeds.open(fromCalf);
          else if (openingCalf) ankle.open(fromGait, fromCalf);
          else pulse.open(route);
        } else heart.open(k.slice(6));
        return true;
      }
      if (
        liver.command(k) ||
        tubule.command(k) ||
        gas.command(k) ||
        live.command(k, detail) ||
        recovery.command(k) ||
        voidView.command(k) ||
        depthView.command(k) ||
        oral.command(k) ||
        response.command(k) ||
        thermal.command(k) ||
        oxygen.command(k) ||
        hand.command(k) ||
        speeds.command(k) ||
        ankle.command(k) ||
        pulse.command(k) ||
        heart.command(k)
      )
        return true;
      if (
        st.studyMode &&
        (/^(toggle|solo|inspect|section|chest|reach-begin|digest)-/.test(k) ||
          ['blend', 'sequence', 'stride', 'pair', 'multi', 'lens'].includes(k))
      )
        preset(limbMode() ? 'state' : 'chest');
      if (k === 'digest-open' && digestion.active() && st.digestMode === 'wall' && !st.section) {
        st.gastricOpen = !st.gastricOpen;
        digestiveMode('wall');
        return true;
      }
      if (S.DigestionView.opened(st)) {
        if (/^digest-site-[123]$/.test(k)) {
          st.gastricSite = Number(k.at(-1)) - 1;
          return true;
        }
        if (k === 'digest-peak') {
          actions.play(false);
          st.motion = false;
          st.gastricPhase = S.DigestionView.gauge(S.DigestionView.signal(st)).peak;
          return true;
        }
      }
      if (k === 'digest-play') {
        st.motion = !st.motion;
        return true;
      }
      if (/^digest-(route|wall|portal|pancreas|duct)$/.test(k)) {
        const mode = k.slice(7);
        digestiveMode(mode === st.digestMode ? 'route' : mode);
        return true;
      }
      if (k === 'chest-out' || k === 'chest-in') {
        breath.set(k === 'chest-in' ? 0.41 : 0);
        return true;
      }
      if (k === 'chest-slow' || k === 'chest-play') {
        if (k === 'chest-play') st.motion = !st.motion;
        else st.slowBreath = !st.slowBreath;
        return true;
      }
      if (k === 'chest-airway' || k === 'chest-heart') {
        st.part = null;
        st.focus = -1;
        if (k === 'chest-airway') st.airwayOnly = !st.airwayOnly;
        else if (fitted?.key === 'FJ2428') {
          const airway = st.airwayOnly;
          preset('chest');
          st.airwayOnly = airway;
        } else centerPart(body.find('FJ2428'));
        return true;
      }
      if (k === 'tract-before' || k === 'tract-after') {
        flow.choose(k === 'tract-before' ? 0 : 100);
        return true;
      }
      if (k === 'tract-kidney' || k === 'tract-bladder') {
        const part = body.find(k === 'tract-bladder' ? 'FJ3149' : 'FJ3147');
        st.part = null;
        st.focus = -1;
        if (fitted === part) preset('tract');
        else centerPart(part);
        return true;
      }
      if (k === 'multi') {
        closeSection();
        st.lens = null;
        st.organs = false;
        if (st.pair) {
          st.pair = false;
          st.delta = st.deltaBeforePair ?? st.delta;
        }
        st.multi = !st.multi;
        sequence.recenter();
        lastTap = null;
        selectedLeft = false;
        multi.update();
        if (st.reach) aimReach();
        return true;
      }
      if (st.multi && (k === 'pair' || k === 'lens' || /^(inspect|section|preset|solo)-/.test(k))) {
        st.multi = false;
        multi.update();
        projection = B.frame(st.view, el.clientWidth, el.clientHeight);
        sequence.recenter();
      }
      if (k === 'blend' || k.startsWith('toggle-')) editLayers();
      if (k === 'ground' || k === 'trail') {
        st[k] = st[k] === false;
        set(k, st[k]);
        return true;
      }
      if (st.organs && k === 'duo-sample') actions.play(false);
      if (organs.command(k)) {
        lastTap = null;
        return true;
      }
      if (k.startsWith('lens') || k.startsWith('inspect-') || k.startsWith('section-') || k === 'pair')
        st.organs = false;
      if (k.startsWith('lens') || k.startsWith('inspect-')) lastTap = null;
      if (k === 'sequence') {
        closeSection();
        reach.stop();
        stride.stop();
        fitted = null;
        const start = sequence.begin();
        actions.play(start);
        el.focus({ preventScroll: true });
      } else if (k === 'sequence-stop') {
        sequence.stop();
        fitted = null;
        actions.play(false);
        button('sequence').focus({ preventScroll: true });
      } else if (k.startsWith('reach-begin-')) {
        closeSection();
        stride.stop();
        const index = Number(k.slice('reach-begin-'.length));
        if (!reach.begin(Number.isInteger(index) ? index : undefined)) return false;
        aimReach();
      } else if (k === 'reach-play') reach.toggle();
      else if (k === 'reach-speed') reach.stepRate();
      else if (k === 'reach-camera' && st.reach) {
        st.reach.upper = !st.reach.upper;
        aimReach();
      } else if (k === 'reach-stop') {
        reach.stop();
        fitted = null;
        el.focus({ preventScroll: true });
      } else if (k === 'stride') {
        if (st.section) {
          actions.toast(t('단면을 닫고 동작을 재생하세요.', 'Close the section view to play motion.'));
          return true;
        }
        if (
          st.reach &&
          (S.WorldStride.sample(st.result.current, st.minute) ||
            (st.pair && S.WorldStride.sample(st.result.base, st.minute)))
        ) {
          reach.stop();
          fitted = null;
        }
        if (!stride.change()) {
          actions.toast(
            t(
              '평지 걷기·달리기 또는 회전수를 지정한 실내 자전거 구간을 선택하세요.',
              'Choose a level walk, run or indoor ride with rpm specified.',
            ),
          );
          return true;
        }
        if (st.part && stride.moving()) {
          st.part = null;
          st.focus = -1;
        }
      } else if (k === 'stride-stop') {
        stride.dayPose.stop();
        stride.stop();
        if (fitted?.key) framePoint(fitted.bounds.center);
        el.focus({ preventScroll: true });
      } else if (k.startsWith('section-')) {
        stride.pause();
        if (st.reach) {
          reach.stop();
          fitted = null;
        }
        sectionCommand(k);
      } else if (k === 'pair') {
        lastTap = null;
        st.lens = null;
        st.pair = !st.pair;
        if (st.pair) {
          st.referenceBeat = st.beat;
          st.referenceBreath = st.breath;
          st.deltaBeforePair = st.delta;
          st.delta = true;
        } else st.delta = st.deltaBeforePair ?? st.delta;
      } else if (k === 'lens' || k.startsWith('inspect-')) {
        if (k.startsWith('inspect-')) closeSection();
        if (st.pair) {
          st.pair = false;
          st.delta = st.deltaBeforePair ?? st.delta;
          lensStatus();
          projection = B.frame(st.view, el.clientWidth, el.clientHeight);
        }
        const fixed = k.startsWith('inspect-');
        openLens(fixed ? Number(k.slice(8)) : (st.part?.layer ?? 2), fixed);
        if (st.section && !fixed) lensAt(panelWidth() / 2, el.clientHeight / 2);
      } else if (st.lens && k === 'lens-close') {
        st.lens = null;
        st.part = null;
        st.focus = -1;
        $('camera').hidden = false;
        button('lens').focus({ preventScroll: true });
      } else if (st.lens && k === 'lens-aim') {
        if (st.section) lensAt(panelWidth() / 2, el.clientHeight / 2);
        else aimLens(undefined, true);
      } else if (st.lens && k === 'lens-power') st.lens.power = (st.lens.power % 4) + 1;
      else if (st.lens && (k === 'lens-less' || k === 'lens-more')) {
        st.lens.size = clip(st.lens.size + (k === 'lens-less' ? -1 : 1), 2, 6);
      } else if (k === 'home') reset();
      else if (k === 'zoom-in' || k === 'zoom-out') {
        zoom(k === 'zoom-in' ? 1.37 : 1 / 1.37);
        move(true);
      } else if (k === 'center-part') centerPart(st.part);
      else if (k === 'detail' && st.part) {
        const p = st.part;
        location.hash = p.key.startsWith('lung-') ? 'lungs' : p.group === 'skin' ? scenes[0] : p.key;
      } else if (k === 'deselect') {
        st.part = null;
        st.focus = -1;
        fitted = null;
      } else if (k === 'turn') turn(Math.PI * 0.5, 0);
      else if (k === 'natural' || k === 'difference') {
        st.delta = k === 'difference';
        if (st.pair) st.deltaBeforePair = st.delta;
      } else if (k === 'blend') {
        custom();
        st.reveal = !st.reveal;
      } else if (k === 'motion') {
        st.motion = !st.motion;
        stride.gesture();
      } else if (k === 'labels' || k === 'pan') st[k] = !st[k];
      else if (k === 'expand') st.expanded = !st.expanded;
      else if (k.startsWith('preset-')) preset(k.slice(7));
      else if (k.startsWith('toggle-')) {
        const i = Number(k.slice(7));
        custom();
        st.levels[i] = st.levels[i] ? 0 : 1;
      } else if (k.startsWith('solo-')) {
        const previousView = { ...st.view };
        st.lens = null;
        const i = Number(k.slice(5));
        const before = st.solo || {
          levels: st.levels.slice(),
          preset: st.preset,
          reveal: st.reveal,
          view: { ...st.view },
        };
        if (st.solo?.index === i) {
          Object.assign(st, {
            levels: before.levels,
            preset: before.preset,
            reveal: before.reveal,
            view: before.view,
            solo: null,
            focus: -1,
            part: null,
          });
        } else {
          st.solo = { ...before, index: i };
          st.levels = B.keys.map((_, k) => Number(i === k));
          st.preset = 'custom';
          st.reveal = false;
          st.focus = i;
          st.part = null;
          st.view = S.Footing.home();
          if (i === 6) centerPart(body.find('FJ2428'));
          if (i === 3) st.view = { ...st.view, zoom: 3.5, y: -0.74 };
          if (i === 4) st.view = { ...st.view, zoom: 2.15, y: -0.285 };
          if (i === 5) st.view = { ...st.view, zoom: 3.1, y: -0.485 };
          actions.layer(i);
        }
        if (st.reach || st.sequence) {
          st.view = previousView;
          fitted = null;
        } else if (st.section) {
          st.view = previousView;
          aimSection(false);
        } else fitted = null;
      } else return false;
      return true;
    }
    const resize = new ResizeObserver(() => {
      firstLayout = false;
      if (
        st.active &&
        !disposed &&
        (projection?.width !== panelWidth() || projection?.height !== el.clientHeight)
      )
        render();
    });
    resize.observe(el);
    return {
      sync,
      command,
      slider,
      compareHeat: thermal.compare,
      liveState: live.snapshot,
      liveAt: live.setDay,
      dayDelta(seconds) {
        if (!st.motion) stride.dayPose.tick(seconds);
      },
      dayEnd() {
        if (!st.motion && stride.dayPose.moving()) render();
      },
      restoreLive: live.restore,
      recoveryState: recovery.snapshot,
      restoreRecovery: recovery.restore,
      thermalState: thermal.snapshot,
      restoreThermal: thermal.restore,
      drawSection,
      render,
      startMotion,
      reveal,
      sequence,
      makePins,
      info: () => ({
        ...body.info(),
        frames: body.info().frames + gas.frames() + liver.frames() + tubule.frames() + (actions.moleculeFrames?.() || 0) + (actions.brainFrames?.() || 0),
        bodyFrames: body.info().frames,
        moleculeFrames: actions.moleculeFrames?.() || 0,
        brainFrames: actions.brainFrames?.() || 0,
        paired: st.pair,
        tract: flow.info(),
        digest: digestion.info(),
        chest: breath.info(),
        heart: heart.info(),
        achilles: ankle.info(),
        speeds: speeds.info(),
        hand: hand.info(),
        oxygen: oxygen.info(),
        thermal: thermal.info(),
        depth: depthView.info(),
        oral: oral.info(),
        response: response.info(),
        liveMotion: live.info(),
        recovery: recovery.info(),
        voidReplay: voidView.info(),
        liver: liver.info(),
        tubule: tubule.info(),
        gas: gas.info(),
        pulse: S.PerfusionView.active(st) || S.MealFlowView.active(st) ? null : pulse.info(),
        mealFlow: S.MealFlowView.active(st) ? pulse.info() : null,
        perfusion: S.PerfusionView.active(st) ? pulse.info() : null,
        systems: st.multi ? st.systems.slice() : null,
        organs: organs.info(),
        stride: stride.info(),
        dayPose: stride.dayPose.info(),
        airflow: airflow.info(),
        reach: reach.info(),
        sequence: sequence.info(),
        section: st.section
          ? {
              axis: st.section.axis,
              mm: st.section.at,
              flip: st.section.flip,
              plane: sectionPlane(st.section),
            }
          : null,
        lens: st.lens && loupe ? { ...loupe.info(), ...st.lens } : null,
      }),
      dispose() {
        sequence.stop();
        sequence.inset.dispose();
        reach.stop();
        disposed = true;
        thermal.dispose();
        live.dispose();
        recovery.dispose();
        voidView.dispose();
        liver.dispose();
        tubule.dispose();
        gas.dispose();
        depthView.dispose();
        oral.dispose();
        response.dispose();
        airflow.dispose();
        multi.dispose();
        resize.disconnect();
        cancelAnimationFrame(frameId);
        clearTimeout(finishTimer);
        cancelAnimationFrame(lensFrame);
        loupe?.dispose();
        organs.dispose();
        body.dispose();
      },
    };
  }
  S.WorldStage = Object.freeze({ initial, layers, stage, signalKeys });
})(globalThis);
