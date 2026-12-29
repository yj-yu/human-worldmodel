/* The microscope reads the current run or a separately labelled 75 g
 * challenge. A manual or external concentration never replaces body state. */
(function (S) {
  'use strict';
  const P = S.Plasma,
    A = S.Appearance,
    C = S.PlasmaCharts,
    F = S.PlasmaFiles;
  const { min, max, round, abs } = Math,
    { fmt, delta } = C;
  const btn = (id, name, more = '') => `<button type="button" data-pm="${id}" ${more}>${name}</button>`;
  const name = (id, n) => `<label for="pm-${id}">${n}</label>`;
  const hint = (label) => `title="${label}" aria-label="${label}"`;
  const options = (items, labels) => items.map((x) => `<option value="${x}">${labels(x)}</option>`).join('');
  const range = (id, n, lo, hi, step = 1) =>
    `<input type="range" id="pm-${id}" min="${lo}" max="${hi}" step="${step}" aria-label="${n}">`;
  const txt = (el, x) => {
    if (el.textContent !== x) el.textContent = x;
  };
  const pressed = (el, v) => {
    const a = String(!!v);
    if (el.getAttribute('aria-pressed') !== a) el.setAttribute('aria-pressed', a);
  };
  function markup({ t }) {
    const view = t(
      '드래그로 회전 · 휠로 확대 · 포도당을 눌러 원자 보기',
      'Drag to rotate · scroll to zoom · select a molecule to inspect atoms',
    );
    return `<div id="w-plasma">
   <section class="pm-visual" aria-label="${t('3D 표본', '3D sample')}">
    <div class="pm-tools">
     <div class="pm-group">${P.sizes.map((m) => btn('side-' + m, m + ' nm', hint(t('한 변 ', 'Edge ') + m + ' nm'))).join('')}</div>
     <div class="pm-group">${btn('out', '−', hint(t('축소', 'Zoom out')))}${btn('in', '+', hint(t('확대', 'Zoom in')))}${btn('origin', '↺', hint(t('시점 초기화', 'Reset view')))}${btn('png', 'PNG', hint(t('현재 그림 저장', 'Save view')))}</div>
    </div>
    <div class="pm-stat">
      <div><span id="pm-from"></span><b id="pm-c"></b><i> mmol/L</i></div>
      <div><span id="pm-label"></span><b id="pm-count"></b><i id="pm-literal"></i></div>
      <div><span>${t('평균 개수', 'Expected count')}</span><b id="pm-mean"></b></div>
    </div>
    <div class="pm-lens">
      <canvas id="pm-canvas" role="img" tabindex="0" aria-label="${view}. ${t('방향키로 회전, Enter로 분자 보기', 'Arrows rotate, Enter toggles the molecule')}"></canvas>
      <span id="pm-compass"></span><span id="pm-read"></span>
    </div>
    <div class="pm-zoom">${btn('box', t('부피', 'Box'))}${range('zoom', t('분자까지 확대', 'Zoom to molecule'), 0, 1000)}${btn('single', t('분자 하나', 'One molecule'))}${btn('glut3', 'GLUT3 →', hint(t('포도당 수송체 3D', 'Explore transporter in 3D')))}</div>
    <div id="pm-motion" class="pm-actions">${btn('diffuse', t('물속 확산', 'Water diffusion'))}${btn('new', t('처음 배치', 'Restore positions'))}<span id="pm-ns"></span></div>
    <div id="pm-detail" class="pm-actions" hidden>${btn('GLC', t('α형', 'Alpha'))}${btn('BGC', t('β형', 'Beta'))}${btn('space', t('공간 채움', 'Space fill'))}${btn('labels', t('원자명', 'Names'))}</div>
    <p id="pm-caption" class="pm-sub"></p>
   </section>
   <section class="pm-data">
    <div class="pm-tabs" role="group" aria-label="${t('농도 출처', 'Concentration source')}">
     ${btn('day', t('전신 상태', 'Body'))}${btn('study', t('75 g 실험', '75 g drink'))}${btn('scores', t('오차 비교', 'Errors'))}
    </div>
    <div class="pm-scroll">
     ${dayMarkup(t)}
     ${studyMarkup(t)}
     <section id="pm-scores" hidden>
       <div class="pm-select">${name('scope', t('비교 대상', 'Compare'))}<select id="pm-scope">${options(['overall', 'nichol', 'eelderink', ...A.indices], (k) => C.group(t, k))}</select></div>
       <div id="pm-table"></div>
       <p class="pm-notice">${t('추적자를 함께 학습하면 두 연구 모두 혈당 오차가 줄었습니다. 유입 시점은 Eelderink 연구에서만 평균 오차가 줄었습니다.', 'Joint training reduced glucose error in both studies. Average timing error improved only in Eelderink.')}</p>
       <details><summary>${t('오차와 한계', 'Metrics and limits')}</summary>
        <p>${t('유입 D는 두 시간 동안 각 시점이 차지하는 유입량 비중 차이의 절댓값을 더해 반으로 나눈 값입니다. MAE는 시작 때와 비교한 혈당 변화의 평균 절대오차입니다. 두 값 모두 시간 간격을 반영합니다.', 'D is half the sum of absolute differences in two-hour appearance shares. MAE is the mean absolute error in glucose change since baseline. Both account for sampling intervals.')}</p>
        <p>${t('연구 안에서 두 곡선을 같은 비중으로 평균한 뒤 연구별로 절반씩 반영했습니다. 혈장 농도 ±0.1 mmol/L, 유입 속도는 최고값의 ±2%와 더 넓은 판독 범위를 반영했습니다. 표본 오차는 포함하지 않습니다.', 'Average both curves equally within each study and both studies equally. Reading ranges allow ±0.1 mmol/L for glucose and ±2% of maximum for rates, or wider visible ambiguity. They exclude sampling error.')}</p>
       </details>
     </section>
     <div id="pm-paper" hidden>${S.WorldView.research(t, 'appearance')}</div>
     <details id="pm-facts"><summary>${t('분자 수와 자료 출처', 'Counts and sources')}</summary>
       <p id="pm-volume"></p>
       <p>${t('혈장에 포도당이 고르게 분포한다고 가정합니다. 한 장면은 평균 개수를 반올림한 예시입니다. 다른 용질과 혈구는 생략했습니다.', 'Glucose is assumed to be uniformly distributed. The scene rounds the expected count and omits blood cells and other solutes.')}</p>
       <p>${t('wwPDB 성분 사전 GLC와 BGC의 이상 구조입니다. 고리의 첫 탄소 C1과 수산기 O1의 방향이 다릅니다. α형 36%와 β형 64%는 20 °C 용액 예시입니다.', 'Ideal structures from wwPDB CCD GLC and BGC. The C1 hydroxyl points in a different direction. The 36% alpha and 64% beta mixture illustrates a solution at 20 °C.')}</p>
       <p>${t('물속 확산의 기준은 0.67 nm²/ns입니다. 분자 중심은 독립적으로 움직이며 경계 반대편에서 다시 나타납니다. 실제 혈류나 혈장 확산은 측정하지 않았습니다.', 'Free-water reference D is 0.67 nm²/ns. Centres move independently across periodic boundaries. The model does not measure plasma diffusion or flow.')}</p>
       <p>Westbrook 2015 · Vala 2023 · Koyama 2004</p>
     </details>
    </div>
    <div class="pm-foot">${btn('csv', t('표 저장', 'Export') + ' · CSV')}<button type="button" class="pm-primary" id="pm-return" data-w="plasma-time">${t('이 시각 전신 보기', 'View body at time')}</button>${btn('next-tab', '')}</div>
   </section>
  </div>`;
  }

  function dayMarkup(t) {
    return `<section id="pm-day">
     <div class="pm-line"><h3 id="pm-when"></h3><span class="pm-badge" id="pm-source"></span></div>
     <div class="pm-hero"><b id="pm-mg"></b> mg/dL <span id="pm-diff"></span></div>
     <div data-chart="day"></div>
     <div class="pm-key" id="pm-key"></div>
     <div class="pm-time">${btn('minus', '−', hint(t('1분 전', 'Back one minute')))}${range('minute', t('전신 시각', 'Body time'), 0, 120)}${btn('plus', '+', hint(t('1분 후', 'Forward one minute')))}</div>
     <div class="pm-jumps">${btn('start', t('시작', 'Start'))}${btn('peak', t('최고 혈당', 'Peak'))}${btn('void', t('배뇨', 'Void'))}${btn('manual', t('직접 조절', 'Set value'))}</div>
     <div id="pm-input" hidden>
      <div class="pm-select">${name('value', t('가상 농도', 'Trial level') + ' · mg/dL')}<input type="number" min="20" max="600" step="0.01" inputmode="decimal" id="pm-value"></div>
      ${range('dose', t('농도 조절', 'Adjust concentration'), 20, 600, 0.01)}
      <p class="pm-notice">${t('20–600 mg/dL 범위에서 분자 표시만 조절합니다. 시간을 바꾸면 전신 값으로 돌아갑니다.', 'Enter 20–600 mg/dL to change the sample. Move the timeline to restore the simulation.')}</p>
     </div>
     <div id="pm-food"></div>
     <div class="pm-actions" id="pm-brain-link">${btn('brain', t('뇌 MRI · 포도당 변화', 'Brain MRI · glucose change')+' →')}</div>
     <p class="pm-sub">${t('같은 양의 포도당이 들어와도 혈당과 요당은 시간과 몸 상태에 따라 달라집니다. 수치는 모의 결과입니다.', 'Blood and urine glucose depend on timing and body state even at the same intake. These values are simulated.')}</p>
   </section>`;
  }
  function studyMarkup(t) {
    const chart = (k, title) =>
      `<div class="pm-line pm-chart-title"><b>${title} <i id="pm-${k}-unit"></i></b><span id="pm-${k}-mark"></span></div><div data-chart="${k}"></div>`;
    return `<section id="pm-study" hidden>
     <div class="pm-select">${name('arm', t('연구 조건', 'Study arm'))}<select id="pm-arm">${options(A.indices, (k) => (A.data.curves[k].study === 'nichol' ? 'Nichol · ' + C.group(t, k) : 'Eelderink · ' + C.group(t, k)))}</select></div>
     <div class="pm-select">${name('model', t('모형', 'Model'))}<select id="pm-model">${options(A.keys, (k) => C.form(t, k))}</select></div>
     <div class="pm-line"><span id="pm-time"></span><div class="pm-group">${btn('scale', t('변화·비중', 'Δ & share'))}${btn('native', t('원 단위', 'Native'))}</div></div>
     <div class="pm-key"><span class="pm-ob">● ${t('집단 평균', 'Group mean')}</span><span class="pm-est">━ ${t('예측', 'Model')}</span><label><input id="pm-band" type="checkbox"> ${t('판독 범위', 'Reading bounds')}</label></div>
     ${chart('glucose', t('혈장', 'Plasma'))}${chart('rate', t('혈중 유입', 'Appearance'))}
     <div class="pm-time">${btn('prev', '‹', hint(t('이전 표본', 'Previous sample')))}${range('index', t('측정 시점', 'Sample time'), 0, 9)}${btn('next', '›', hint(t('다음 표본', 'Next sample')))}</div>
     <div class="pm-line"><b>${t('3D 농도', '3D sample')}</b><div class="pm-group">${btn('measured', t('집단 평균', 'Observed'))}${btn('estimate', t('모형', 'Predicted'))}</div></div>
     <p class="pm-sub" id="pm-summary"></p>
     <details><summary>${t('75 g 비교 조건', 'About this test')}</summary>
      <p>${t('공복과 안정, 포도당 음료 75 g을 가정한 예측입니다. 전신 화면의 식단과 별개입니다. 학습에는 영국 배스대의 세 방문 조건만 썼습니다.', 'The forecasts assume a fasted 75 g drink at rest and are independent of the simulated meals. Training used three visits at Bath.')}</p>
      <p>${t('혈당 변화 기준은 각 집단의 시작값입니다. 이 시작값에 예측한 변화량을 더해 3D 모형 농도를 구합니다. 유입 비중은 앞뒤 측정 간격을 반영한 2시간 합계 기준입니다.', 'Predicted 3D concentration adds the modelled change to the group baseline. Appearance shares use the time between samples and the two-hour total.')}</p>
      <p>${t('원 단위 모드에서 유입 속도는 논문 단위로만 그립니다. 우측의 모형 수치는 g/min입니다.', 'The native rate chart uses only published units. The model readout remains in g/min.')}</p>
      <p>${t('집단 평균을 그림에서 읽어 변환했습니다. 두 유제품 조건은 같은 참가자의 반복 방문입니다.', 'Digitised, transformed group means. The dairy groups are visits by the same participants.')}</p>
      <p>CC BY 4.0 · Bath 608 · Nichol et al. 2020 · Eelderink et al. 2019</p>
     </details>
    </section>`;
  }

  function create(dialog, { t, at }, st, review, save, onFrame, links = {}) {
    const q = (s) => dialog.querySelector(s),
      el = (k) => q('#pm-' + k),
      act = (k) => q('[data-pm="' + k + '"]'),
      graph = (k) => q('[data-chart="' + k + '"]');
    const root = q('#w-plasma');
    const abort = new AbortController(),
      on = (k, f) => root.addEventListener(k, f, { signal: abort.signal });
    const run = st.result.current,
      base = st.result.base,
      clock = (m) => at(run.start, m),
      ledger = S.Pathway.ledger(run);
    const glucose = run.data.glucose,
      highest = glucose.indexOf(max(...glucose));
    const { samples } = ledger.renal;
    let tab = review ? 'study' : 'day',
      minute = links.brain?.minute ?? st.minute,
      manual = null,
      side = 50,
      scope = 'overall',
      origin = 'day';
    const experiment = {
      arm: 'normal',
      index: 4,
      key: 'joint',
      predicted: false,
      raw: false,
      whiskers: false,
    };
    function controls(v) {
      const { sample: d, progress: f, index, form, atom, diffuse, ns } = v,
        close = f === 1,
        has = d.n > 0;
      for (const x of P.sizes) pressed(act('side-' + x), x === d.side);
      el('zoom').value = round(f * 1000);
      el('zoom').disabled = !has;
      act('single').disabled = !has;
      act('diffuse').disabled = f !== 0 || !has;
      pressed(act('box'), f === 0);
      pressed(act('single'), close);
      pressed(act('diffuse'), diffuse);
      for (const k of ['space', 'labels']) pressed(act(k), v[k]);
      for (const k of ['GLC', 'BGC']) pressed(act(k), form === k);
      el('detail').hidden = !close;
      el('motion').hidden = close;
      txt(el('ns'), fmt(ns, 2) + ' ns');
      txt(el('label'), t('상자 전체', 'Box count'));
      txt(el('c'), fmt(d.mmol, 3));
      txt(el('count'), String(d.n));
      txt(el('literal'), t('개', ''));
      txt(el('mean'), fmt(d.mean, 2));
      const vLabel = fmt(d.volume * 1e21, 2) + ' zL';
      txt(
        el('volume'),
        d.side +
          ' nm × ' +
          d.side +
          ' nm × ' +
          d.side +
          ' nm = ' +
          vLabel +
          '. ' +
          t(
            '농도에 부피와 아보가드로 상수를 곱합니다.',
            'Multiply concentration by volume and the Avogadro constant.',
          ),
      );
      txt(el('compass'), close ? form + ' · C₆H₁₂O₆' : d.side + ' nm   /   ' + vLabel);
      txt(
        el('read'),
        close
          ? P.solids.names[atom] + '  ·  ' + (form === 'GLC' ? 'α' : 'β') + '-D'
          : has
            ? '#' + (index + 1) + ' / ' + d.n
            : '',
      );
      txt(
        el('caption'),
        close
          ? t(
              '금색 C1 · 주황 O1 · 원자를 누르면 이름이 표시됩니다.',
              'Gold C1 · orange O1 · select an atom to see its name.',
            )
          : !has
            ? t(
                '이 부피의 기대 개수가 0.5보다 작습니다. 더 큰 상자를 선택하세요.',
                'Fewer than 0.5 expected. Select a larger box.',
              )
            : diffuse
              ? t(
                  '물속 확산 예시입니다. 전신 시각은 고정됩니다.',
                  'Free diffusion in water. Body time stays fixed.',
                )
              : t(
                  '돌려서 살펴보고 포도당을 누르면 분자까지 확대됩니다.',
                  'Drag to rotate. Select any glucose molecule to zoom in.',
                ),
      );
    }
    const scene = S.PlasmaScene.create(el('canvas'), controls, onFrame);
    const panes = document.createElement('div');
    panes.className = 'pm-panes';
    panes.setAttribute('role', 'group');
    panes.setAttribute('aria-label', t('보기 방식', 'Pane layout'));
    for (const [mode, text, label] of [
      ['model', '3D', t('3D만 크게 보기', 'Enlarge 3D only')],
      ['both', t('함께', 'Both'), t('3D와 수치를 함께 보기', 'See 3D and readings')],
      ['data', t('수치', 'Data'), t('수치만 크게 보기', 'Enlarge readings only')],
    ]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.title = label;
      b.setAttribute('aria-label', label);
      pressed(b, mode === 'both');
      b.addEventListener(
        'click',
        () => {
          root.dataset.layout = mode;
          for (const other of panes.children) pressed(other, other === b);
          if (mode === 'data' && scene.info().diffuse) scene.action('diffuse');
        },
        { signal: abort.signal },
      );
      panes.appendChild(b);
    }
    q('#w-title').after(panes);

    function stamp() {
      if (origin === 'day') return manual != null ? t('직접 설정', 'Manual') : clock(minute);
      return (
        (experiment.predicted ? t('예측', 'Model') : t('관측', 'Observed')) +
        ' · ' +
        A.reading(experiment.arm, experiment.key, experiment.index).minute +
        t('분', ' min')
      );
    }
    function plotDay() {
      const d = C.day(run, base, minute, clock, manual);
      graph('day').innerHTML = d.graph;
      el('key').innerHTML =
        `<span class="pm-ob">━ ${t('모의 혈당', 'Simulation')}</span>${d.paired ? '<span>┅ ' + t('비교 기준', 'Reference') + '</span>' : ''}${manual != null ? '<span class="pm-est">● ' + t('직접 설정', 'Manual') + '</span>' : ''}`;
      const v = manual ?? glucose[minute],
        direct = manual != null,
        ds = v - glucose[direct ? minute : 0];
      el('minute').max = run.n;
      el('minute').value = minute;
      el('minute').setAttribute('aria-valuetext', clock(minute));
      txt(el('when'), clock(minute) + ' · +' + minute + t('분', ' min'));
      txt(el('source'), direct ? t('직접 설정', 'Manual') : t('모의 혈당', 'Simulation'));
      txt(el('mg'), fmt(v, 2));
      txt(
        el('diff'),
        (direct ? t('모의값 대비 ', 'vs simulation ') : t('시작 대비 ', 'From start ')) +
          delta(ds, direct ? 2 : 1),
      );
      act('void').disabled = !samples.length;
      act('minus').disabled = minute === 0 && !direct;
      act('plus').disabled = minute === run.n && !direct;
      el('input').hidden = !direct;
      pressed(act('manual'), direct);
      if (direct) {
        el('dose').value = v;
        if (document.activeElement !== el('value')) el('value').value = fmt(v, 2);
      }
      el('food').hidden = direct;
      el('brain-link').hidden = direct || !links.onBrain;
      const s = samples.find((e) => e.at === minute);
      const item = (n, z, u) => `<div><span>${n}</span><b>${z} <i>${u}</i></b></div>`;
      el('food').innerHTML =
        item(t('누적 흡수', 'Absorbed'), fmt(ledger.mass.absorbed[minute], 2), 'g') +
        item(t('음식 유래 혈중 유입', 'Meal appearance'), fmt(ledger.mass.systemicRate[minute], 3), 'g/min') +
        (s
          ? item(t('배뇨 부피', 'Voided'), fmt(s.ml, 1), 'mL') +
            item(t('검체 속 포도당', 'Urine glucose'), fmt(s.mg, 2), 'mg') +
            item(t('요당 농도', 'Urine concentration'), fmt(s.mgDl, 2), 'mg/dL') +
            item(t('질량/부피', 'Mass by volume'), fmt(s.weightVolumePct, 5), '% w/v')
          : '');
      return v / P.mg;
    }
    function plotStudy() {
      const e = experiment,
        { arm, index, key } = e,
        r = A.reading(arm, key, index);
      const fit = r.predicted != null;
      if (!fit) e.predicted = false;
      const k = A.data.curves[arm],
        n = k.glucose.times.length - 1;
      for (const s of ['arm', 'index', 'model']) el(s).value = s === 'model' ? key : e[s];
      el('index').max = n;
      el('index').value = index;
      el('index').setAttribute('aria-valuetext', r.minute + ' min');
      el('band').checked = e.whiskers;
      act('prev').disabled = index <= 0;
      act('next').disabled = index >= n;
      act('estimate').disabled = !fit;
      pressed(act('measured'), !e.predicted);
      pressed(act('estimate'), e.predicted);
      pressed(act('scale'), !e.raw);
      pressed(act('native'), e.raw);
      txt(el('time'), r.minute + t('분', ' min') + ' / 120');
      for (const kind of ['glucose', 'rate']) {
        const row = C.study(e, kind);
        txt(el(kind + '-unit'), row.unit);
        el(kind + '-mark').innerHTML =
          `<span class="pm-ob">${row.observed}</span> <span class="pm-est">${row.model}</span>`;
        graph(kind).innerHTML = row.graph;
      }
      const source = k.study === 'nichol' ? 'Nichol · Fig. 2 / A5' : 'Eelderink · Fig. 3A / 4B';
      txt(
        el('summary'),
        source +
          ' · n=' +
          k.n.glucose +
          '/' +
          k.n.rate +
          '. ' +
          (fit
            ? t(
                '표본 평균과 모형의 혈장 농도를 각각 3D로 볼 수 있습니다.',
                'Switch between measured and predicted plasma levels.',
              )
            : t(
                '유입만 예측하는 모형입니다. 3D에는 관측 농도를 사용합니다.',
                'Rate only. The 3D view uses observed plasma.',
              )),
      );
      return e.predicted ? r.predicted : r.observed;
    }
    function paint() {
      for (const id of ['day', 'study', 'scores']) {
        el(id).hidden = tab !== id;
        pressed(act(id), tab === id);
      }
      const go = tab === 'day' && manual === null;
      el('paper').hidden = tab === 'day' || !el('paper').firstElementChild;
      el('return').hidden = !go;
      act('next-tab').hidden = go;
      txt(
        act('next-tab'),
        tab === 'day'
          ? t('전신 값 복원', 'Restore simulation')
          : tab === 'study'
            ? t('오차 비교', 'Compare errors')
            : t('곡선 보기', 'View curves'),
      );
      if (tab !== 'scores') {
        origin = tab;
        const c = tab === 'day' ? plotDay() : plotStudy();
        txt(el('from'), stamp());
        scene.set(c, side);
      } else {
        el('scope').value = scope;
        el('table').innerHTML = C.table(t, scope, experiment.key);
      }
    }

    function setDay(m) {
      manual = null;
      minute = min(run.n, max(0, round(m)));
      paint();
    }
    function changeTab(k) {
      tab = k;
      root.querySelector('.pm-scroll').scrollTop = 0;
      paint();
    }
    function setArm(k) {
      const e = experiment;
      const m = A.data.curves[e.arm].glucose.times[e.index];
      e.arm = k;
      e.index = A.nearest(A.data.curves[k].glucose.times, m);
    }
    function selectIndex(k) {
      experiment.index = max(0, min(k, A.data.curves[experiment.arm].glucose.times.length - 1));
      paint();
    }
    function locate(e) {
      const target = e.target.closest('[data-chart]');
      if (!target) return;
      const ratio = C.pointer(e, target);
      if (target.dataset.chart === 'day') setDay(ratio * run.n);
      else selectIndex(A.nearest(A.data.curves[experiment.arm].glucose.times, ratio * 120));
    }
    function exportTable() {
      if (tab === 'scores') return F.summary();
      if (tab === 'day') return F.day(run, ledger, side, manual);
      return F.curves(experiment.arm, experiment.key, side);
    }
    // Preserve the selected molecule, body minute and study options on return.
    // Pause the microscopic diffusion clock while its canvas is not visible.
    let archive = null;
    function transporter() {
      if (archive) return;
      const previous = q('#w-title').textContent;
      const info = scene.info(),
        detail = info.progress >= 0.5;
      const wrap = q('.w-dialog-body');
      scene.suspend(true);
      panes.remove();
      root.hidden = true;
      dialog.classList.replace('pm-dialog', 'g3-dialog');
      q('#w-title').textContent = t('GLUT3 · 포도당 수송체', 'GLUT3 · Glucose transporter');
      wrap.insertAdjacentHTML('beforeend', S.Glut3Lab.markup({ t }));
      const article = q('#w-glut3');
      const restore = () => {
        archive.dispose();
        archive = null;
        article.remove();
        dialog.classList.replace('g3-dialog', 'pm-dialog');
        root.hidden = false;
        q('#w-title').textContent = previous;
        q('#w-title').after(panes);
        scene.suspend(false);
        act('glut3').focus({ preventScroll: true });
      };
      archive = S.Glut3Lab.create(article, { t }, save, restore, {
        mode: detail ? 'pocket' : 'whole',
        form: detail && info.form === 'BGC' ? 1 : 0,
        onFrame,
      });
      article.querySelector('[data-g3="' + article.dataset.mode + '"]').focus({ preventScroll: true });
    }
    function png() {
      const v = scene.info(),
        s = v.sample;
      const source =
        origin === 'day'
          ? manual != null
            ? t('사용자 지정 농도', 'Manual concentration')
            : t('전신 모의 혈당 · 개인 검사 예측 아님', 'Simulated glucose · not a personal forecast')
          : (A.data.curves[experiment.arm].study === 'nichol'
              ? 'Nichol et al. 2020'
              : 'Eelderink et al. 2019') +
            ' · CC BY 4.0 · ' +
            C.group(t, experiment.arm) +
            ' · ' +
            (experiment.predicted ? C.form(t, experiment.key) : t('집단 평균', 'Group mean'));
      const title = t('혈장 포도당', 'Plasma glucose') + ' · ' + stamp();
      const value =
        fmt(s.mmol, 3) +
        ' mmol/L   ·   ' +
        s.side +
        ' nm   ·   ' +
        t('평균 ', 'Expected ') +
        fmt(s.mean, 2) +
        (v.progress === 1 ? '   /   ' + v.form : '');
      F.png(el('canvas'), title, value, source).then(([blob, name]) => {
        if (blob) save(blob, name);
      });
    }
    on('click', (e) => {
      const k = e.target.closest('[data-pm]')?.dataset.pm;
      if (!k) return locate(e);
      if (['day', 'study', 'scores'].includes(k)) return changeTab(k);
      if (k === 'next-tab') {
        if (tab === 'day') return setDay(minute);
        return changeTab(tab === 'study' ? 'scores' : 'study');
      }
      if (k === 'glut3') return transporter();
      if (k === 'brain') return links.onBrain?.(minute);
      if (k === 'png') return png();
      if (k === 'csv') return save(...exportTable());
      if (k.startsWith('side-')) {
        side = Number(k.slice(5));
        return scene.set(scene.info().sample.mmol, side);
      }
      if (k === 'peak') return setDay(highest);
      if (k === 'start') return setDay(0);
      if (k === 'plus' || k === 'minus') return setDay(minute + (k === 'plus' ? 1 : -1));
      if (k === 'void') return setDay((samples.find((s) => s.at > minute) || samples[0])?.at ?? minute);
      if (k === 'next' || k === 'prev') return selectIndex(experiment.index + (k === 'next' ? 1 : -1));
      if (k.startsWith('pick-')) {
        experiment.key = k.slice(5);
        if (A.indices.includes(scope)) setArm(scope);
        else if (scope !== 'overall' && A.data.curves[experiment.arm].study !== scope)
          setArm(scope === 'nichol' ? 'normal' : 'low');
        changeTab('study');
        el('model').focus({ preventScroll: true });
        return;
      }
      if (k === 'manual')
        manual = manual == null ? min(600, max(20, round(glucose[minute] * 100) / 100)) : null;
      else if (k === 'measured' || k === 'estimate') experiment.predicted = k === 'estimate';
      else if (k === 'scale' || k === 'native') experiment.raw = k === 'native';
      else return scene.action(k);
      paint();
    });
    on('input', (e) => {
      const target = e.target,
        id = target.id.slice(3),
        v = target.valueAsNumber;
      if (id === 'zoom') return scene.seek(v / 1000, false);
      if (id === 'minute') return setDay(v);
      if (id === 'index') return selectIndex(v);
      if (id === 'value' || id === 'dose') {
        if (!Number.isFinite(v) || v < 20 || v > 600 || !target.validity.valid) return;
        manual = v;
        paint();
      }
    });
    on('change', (e) => {
      const id = e.target.id.slice(3),
        v = e.target.value;
      if (id === 'value') {
        e.target.value = fmt(manual, 2);
        return;
      }
      if (id === 'scope') scope = v;
      else if (id === 'arm') setArm(v);
      else if (id === 'model') experiment.key = v;
      else if (id === 'band') experiment.whiskers = e.target.checked;
      else return;
      paint();
    });
    paint();
    if (links.transporter) transporter();
    return {
      minute: () => minute,
      dispose() {
        abort.abort();
        archive?.dispose();
        scene.dispose();
      },
    };
  }
  S.PlasmaLab = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
