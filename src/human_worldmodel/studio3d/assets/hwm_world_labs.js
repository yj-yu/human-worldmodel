/* Use the active clock only for experiments driven by this scenario.
 * Group observations keep their own time axis and units. The preview
 * images are local reference renders from tools/pages/render_labs.py. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView;
  const items = [
    {
      id: 'lv-lab',
      shortcut: 'H',
      title: ['좌심실', 'Left ventricle'],
      name: ['좌심실', 'Ventricle'],
      detail: ['박동과 단면', 'Beat and section'],
      metric: 'stroke',
      color: '#ff9d96',
    },
    {
      id: 'lung-lab',
      shortcut: 'B',
      title: ['폐와 기관지', 'Lungs and bronchi'],
      name: ['폐', 'Lungs'],
      detail: ['폐엽별 팽창', 'Volume by lobe'],
      metric: 'tidal',
      color: '#78e5d8',
    },
    {
      id: 'gastric-lab',
      shortcut: 'D',
      title: ['위와 소화', 'Stomach and digestion'],
      name: ['소화', 'Digestion'],
      detail: ['위 수축과 흡수', 'Contractions and uptake'],
      metric: 'gut',
      color: '#ffbe7e',
    },
    {
      id: 'sleep-lab',
      shortcut: 'N',
      title: ['수면과 뇌파', 'Sleep and EEG'],
      name: ['수면', 'Sleep'],
      detail: ['수면 압력과 뇌파', 'Pressure and scalp EEG'],
      metric: 'pressure',
      color: '#a5baff',
    },
    {
      id: 'water-lab',
      shortcut: 'R',
      title: ['신장과 방광', 'Kidneys and bladder'],
      name: ['요로', 'Urinary tract'],
      detail: ['수분 변화와 단면', 'Water and sections'],
      metric: 'retained',
      color: '#80dcea',
    },
    {
      id: 'pathway-lab',
      shortcut: 'F',
      title: ['포도당의 이동', 'Glucose pathways'],
      name: ['포도당 경로', 'Glucose'],
      detail: ['식사부터 요당까지', 'From meal to urine'],
      metric: 'glucose',
      color: '#ffd092',
    },
    {
      id: 'reach-lab',
      shortcut: 'J',
      title: ['손목 경로 예측', 'Wrist forecast'],
      name: ['손동작', 'Reach'],
      detail: ['동작과 다음 위치', 'Action and next position'],
      study: ['팔 동작 · 160회', 'Motion · 160 trials'],
      color: '#8eead3',
    },
    {
      id: 'gait-lab',
      shortcut: 'G',
      title: ['보행 주기', 'Gait cycle'],
      name: ['보행', 'Gait'],
      detail: ['근전도와 지면반력', 'EMG and ground forces'],
      study: ['걷기 · 다섯 속도', 'Walking · 5 speeds'],
      color: '#6ee5d4',
    },
    {
      id: 'run-lab',
      shortcut: 'Q',
      title: ['달리기 예측', 'Running'],
      name: ['달리기', 'Run'],
      detail: ['관절각과 지면 반력', 'Angles and forces'],
      study: ['달리기 · 27명', '27 runners'],
      color: '#ffa66f',
    },
    {
      id: 'pedal-lab',
      shortcut: 'E',
      title: ['페달과 무릎', 'Pedaling'],
      name: ['페달', 'Pedal'],
      detail: ['관절각과 모멘트', 'Knee moment'],
      study: ['관측 보정 · 56명', '56 riders'],
      color: '#7be2cd',
    },
    {
      id: 'arch-lab',
      shortcut: 'A',
      title: ['대동맥궁', 'Aortic arch'],
      name: ['대동맥궁', 'Aortic arch'],
      detail: ['맥파와 혈류', 'Pulse and flow'],
      study: ['MRI · 성인 71명', 'MRI · 71 adults'],
      color: '#ff8985',
    },
    {
      id: 'trial-lab',
      shortcut: 'T',
      title: ['심폐와 근육', 'Exercise response'],
      name: ['운동 실험', 'Exercise'],
      detail: ['근육 산소포화도', 'Muscle oxygenation'],
      study: ['자전거 · 50/100 W', 'Cycling · 50/100 W'],
      color: '#c4b3ff',
    },
    {
      id: 'regions',
      shortcut: 'M',
      title: ['피부 지도', 'Skin map'],
      name: ['피부 지도', 'Skin map'],
      detail: ['발한율과 온도', 'Sweat and temperature'],
      study: ['발한 · 28개 부위', 'Sweat · 28 sites'],
      color: '#8ce4c6',
    },
  ];
  const lab = (id) => /^jets(?:-tube|-grid|-study|-meal|-map|-journey|-dwell|-body|-tour|-compare)?-lab$/.test(id) || /^beats(?:-train|-study)?-lab$/.test(id) || /^tidal(?:-inside|-tag)?-lab$/.test(id) || /^expiration(?:-edit|-train|-study)?-lab$/.test(id) || /^projection(?:-\w+)?-lab$/.test(id) || /^brain-(?:time|sequence)(?:-edit|-study)?-lab$/.test(id) || /^brain-motor(?:-[0-4]|-study)?-lab$/.test(id) || ['brain-lab', 'brain-slice-lab', 'brain-study-lab'].includes(id) || id === 'glut3-lab' || id === 'plasma-lab' || id === 'liquid-lab' || id === 'absorption-lab' || id === 'rhythm-lab' || id === 'timeline-lab' || id === 'intake-lab' || id === 'wrist-forecast' || id === 'wrist-lab' || id === 'prior-lab' || id === 'challenge-lab' || id === 'observer-lab' || id === 'humet-lab' || id === 'breaks-lab' || items.some((entry) => entry.id === id);
  const image = ({ id }) => `<img alt="" draggable="false" src="${S.LabArt[id]}" />`;
  function links(t, at) {
    return `<div class="w-lab-links wl-${at}">${items
      .map((item) => {
        const text = t(...item.name);
        return V.btn(
          item.id,
          t(...item.title) + ' · ' + t(...item.detail) + ' (' + item.shortcut + ')',
          image(item) + '<span>' + text + '</span>',
          'wl-link',
          `aria-keyshortcuts="${item.shortcut}"`,
        );
      })
      .join('')}</div>`;
  }
  function card(item, st) {
    const { t, name } = st.l;
    const title = t(...item.title),
      detail = t(...item.detail);
    const m = item.metric;
    const body = m
      ? `<span class="wl-signal">${name(m)}</span>
    <span class="wl-value"><b data-lab-value="${m}"></b> ${V.unit(m)}</span>
    <span class="wl-delta" data-lab-delta="${m}"></span>`
      : `<span class="wl-source">${t(...item.study)}</span>`;
    return `<button data-w="${item.id}" type="button" class="wl-card" aria-keyshortcuts="${item.shortcut}" style="--tint:${item.color}">
     <span class="wl-visual">${image(item)}</span>
     <span class="wl-title">${title}${V.icon('more', 15)}</span>
     <span class="wl-detail">${detail}</span>${body}
     <kbd aria-hidden="true">${item.shortcut}</kbd>
   </button>`;
  }
  function hub(st) {
    const { t, at } = st.l;
    const { current } = st.result;
    const reference = st.referencePerson
      ? t('설정 A 대비', 'vs profile A')
      : st.pinned
        ? t('고정 기준 대비', 'vs pinned')
        : t('휴식 기준 대비', 'vs rest');
    const grid = (live) =>
      `<div class="wl-grid">${items
        .filter((v) => !!v.metric === live)
        .map((v) => card(v, st))
        .join('')}</div>`;
    const switchLabel = t('전신 시각 이동', 'Set body time');
    return `<section id="w-labs">
     <div class="wl-line"><h3>${t('지금의 몸', 'Current simulation')}</h3><span>${reference}</span></div>
     <div class="wl-clock">
       <label for="w-labs-time">${V.icon('clock', 17)}<output id="w-labs-now"></output></label>
       <span>${at(st.start, 0)}</span>
       <input type="range" id="w-labs-time" min="0" max="${current.n}" value="${st.minute}" step="1" aria-label="${switchLabel}" />
       <span>${at(st.start, current.n)}</span>
     </div>
     ${grid(true)}
     <div class="wl-line"><h3>${t('공개 측정으로 탐색', 'Explore public measurements')}</h3><span>${t('연구별 조건', 'Study conditions')}</span></div>
     ${grid(false)}
     <div class="wl-end"><span>${t('전신 시각에 맞춰 모의값이 바뀝니다. 그림은 기준 모형입니다.', 'The simulated values follow the body clock. Images show the reference models.')}</span>
     ${V.btn('rhythm-lab', t('걸음과 호흡 (Shift+B)', 'Walking and breathing (Shift+B)'), V.icon('lungs',15)+t('걸음과 호흡','Walk & breathe')+V.icon('more',13),'w-inline','aria-keyshortcuts="Shift+B"')}
     ${V.btn('timeline-lab', t('상태 갱신과 두 시간 예측 (Shift+P)', 'State updates and forecasts (Shift+P)'), V.icon('pulse',15)+t('상태 갱신','State updates')+V.icon('more',13),'w-inline','aria-keyshortcuts="Shift+P"')}
     ${V.btn('liquid-lab',t('두 속도의 순서와 혈당 예측','Compare two orders of transport'),V.icon('stomach',15)+t('위와 소장 학습','Fit liquid rates')+V.icon('more',13),'w-inline')}
     ${V.btn('jets-journey-lab',t('검체에 남은 식사 표식의 몸속 경로','Trace the retained meal mark through the body'),V.icon('play',15)+t('몸속 경로','Meal journey')+V.icon('more',13),'w-inline')}
     ${V.btn('tilt',t('전신 기립 경사와 심장 보정','Body tilt and cardiac calibration'),V.icon('pulse',15)+t('기립 경사','Body tilt')+V.icon('more',13),'w-inline')}
     ${V.btn('meal-heart',t('측정값을 반영한 식후 맥박 예측','Predict post-meal pulse with readings'),V.icon('pulse',15)+t('식후 맥박','Meal pulse')+V.icon('more',13),'w-inline')}
     ${V.btn('pulse-open-food',t('식후 혈류 실험','Post-meal circulation experiment'),V.icon('vessels',15)+t('식후 혈류','Meal flow')+V.icon('more',13),'w-inline')}
     ${V.btn('cohort-lab',t('가상 환자 모집과 임상시험 비교','Recruit virtual patients and compare trials'),V.icon('pulse',15)+t('가상 임상시험','Virtual trial')+V.icon('more',13),'w-inline')}
     ${V.btn('exposure',t('혈중 약물의 이동, 결합과 관측 오차','Explore drug distribution, binding and forecast errors'),V.icon('vessels',15)+t('약물 분포','Drug distribution')+V.icon('more',13),'w-inline')}
     ${V.btn('renal-mri',t('신동맥 MRI 파형 예측과 혈관망 비교','Predict renal MRI waves and compare the network'),V.icon('lens',15)+t('신동맥 MRI','Renal MRI')+V.icon('more',13),'w-inline')}
     ${V.btn('kidney',t('신장 동맥과 압력, 유량, 도착 시간','Renal arteries, pressure, flow and transit time'),V.icon('vessels',15)+t('신장 혈류','Kidney flow')+V.icon('more',13),'w-inline')}
     ${V.btn('load-forecast',t('공복과 중간 채혈로 120분 혈당 예측','Forecast glucose from fasting and intermediate draws'),V.icon('pulse',15)+t('부하 예측','75 g forecast')+V.icon('more',13),'w-inline')}
     ${V.btn('urine-signal',t('혈당과 4시간 뒤 소변 검사','Measured plasma glucose and a four-hour urine signal'),V.icon('void',15)+t('요당 실측','Urine study')+V.icon('more',13),'w-inline')}
     ${V.btn('jets-lab',t('양쪽 요관과 방광 속 분출','Trace both ureters and jets into the bladder'),V.icon('water',15)+t('요관과 방광','Ureter jets')+V.icon('more',13),'w-inline')}
     ${V.btn('beats-lab',t('호흡에 따라 달라지는 심박 간격','Compare beat timing through a breath'),V.icon('pulse',15)+t('호흡과 박동','Breath & beat')+V.icon('more',13),'w-inline')}
     ${V.btn('tidal-lab',t('한 호흡에 들어온 공기 추적','Follow air in a single breath'),V.icon('lungs',15)+t('일상 호흡','Tidal breath')+V.icon('more',13),'w-inline')}
     ${V.btn('expiration-lab',t('강제 날숨과 기관지 안의 공기 흐름','Forced expiration and airflow'),V.icon('lungs',15)+t('날숨과 기관지','Airway flow')+V.icon('more',13),'w-inline')}
     ${V.btn('projection-lab',t('인체를 통과하는 광선과 단면','Transmission and sections'),V.icon('pair',15)+t('전신 투과','Body projection')+V.icon('more',13),'w-inline')}
     ${V.btn('brain-sequence-lab',t('손과 발의 좌우 동작과 신호','Hand and foot laterality'),V.icon('play',15)+t('좌우 운동','Movement lab'))}
     ${V.btn('brain-time-lab',t('운동 지시와 뇌 신호 재생','Replay motor cues and BOLD'),V.icon('play',15)+t('운동 신호','Motor signals')+V.icon('more',13),'w-inline')}
     ${V.btn('brain-motor-lab',t('손과 발, 혀의 움직임과 fMRI 지도','Hand, foot and tongue fMRI maps'),V.icon('targets',15)+t('운동 지도','Motor maps')+V.icon('more',13),'w-inline')}
     ${V.btn('brain-lab', t('뇌의 조직과 포도당 변화', 'Brain anatomy and glucose change'), V.icon('lens',15)+t('뇌 MRI','Brain MRI')+V.icon('more',13),'w-inline')}
     ${V.btn('plasma-lab', t('혈장 속 포도당과 농도', 'Glucose in plasma'), V.icon('lens',15)+t('혈장 포도당','Plasma glucose')+V.icon('more',13),'w-inline')}
     ${V.btn('glut3-lab', t('포도당 수송체와 결합 자리', 'Glucose transporter and binding site'), V.icon('lens',15)+t('GLUT3 수송체','GLUT3')+V.icon('more',13),'w-inline')}
     ${V.btn('absorption-lab',t('소장 융모와 흡수 (Shift+D)','Intestinal villi and uptake (Shift+D)'),V.icon('lens',15)+t('소장 융모','Intestinal villi')+V.icon('more',13),'w-inline','aria-keyshortcuts="Shift+D"')}
     ${V.btn('intake-lab', t('섭취 간격과 혈당 (Shift+F)', 'Meal spacing and glucose (Shift+F)'), V.icon('meal',15)+t('섭취 간격','Meal spacing')+V.icon('more',13),'w-inline','aria-keyshortcuts="Shift+F"')}
     ${V.btn('wrist-lab', t('손목 3D와 단면 (Shift+J)', '3D wrist and sections (Shift+J)'), V.icon('hand',15)+t('손목 3D','3D wrist')+V.icon('more',13),'w-inline','aria-keyshortcuts="Shift+J"')}
     ${V.btn('wrist-forecast', t('손목 센서 예측과 외부 시험', 'Wrist forecasts and external test'), V.icon('pulse',15)+t('손목 예측','Wrist forecasts')+V.icon('more',13),'w-inline')}
     ${V.btn('challenge-lab', t('혈당 곡선과 이자섬 (Shift+O)', 'Glucose curve and islet (Shift+O)'), V.icon('lens',15)+t('혈당 곡선과 이자섬','Glucose and islet')+V.icon('more',13),'w-inline','aria-keyshortcuts="Shift+O"')}
     ${V.btn('prior-lab', t('검사 기억과 두 방문 비교 (Shift+M)', 'Paired visits (Shift+M)'), V.icon('clock',15)+t('검사 기억','Visit memory')+V.icon('more',13),'w-inline','aria-keyshortcuts="Shift+M"')}
     ${V.btn('joint-power', t('경사와 속도에 따른 고관절, 무릎, 발목의 생성과 흡수', 'Power generation and absorption at the hip, knee and ankle'), V.icon('walk',15)+t('관절 파워','Joint power')+V.icon('more',13),'w-inline')}
     ${V.btn('daily', t('허리와 허벅지 센서로 동작을 인식하고 15초 뒤 예측', 'Recognize activity from back and thigh sensors and predict 15 seconds ahead'), V.icon('ai',15)+t('일상 동작과 예측','Daily activity')+V.icon('more',13),'w-inline')}
     ${V.btn('effort', t('운동 전환과 근전도로 신체 반응 예측', 'Forecast physiology after an activity switch'), V.icon('ai',15)+t('운동 전환과 근전도','Activity switch and EMG')+V.icon('more',13),'w-inline')}
     ${V.btn('onset-effort', t('근전도와 가속도를 5초씩 비교해 전환 감지', 'Detect changes using five-second EMG and motion bins'), V.icon('pulse',15)+t('5초 센서 비교','5 s sensors')+V.icon('more',13),'w-inline')}
     ${V.btn('rolling-effort', t('운동 중 15초마다 예측과 관측 비교', 'Compare forecasts and measurements every 15 seconds'), V.icon('pulse',15)+t('운동 중 연속 예측','Rolling forecasts')+V.icon('more',13),'w-inline')}
     ${V.btn('stairs', t('계단 오르내리기와 식후 변화', 'Stair motion and post-meal response'), V.icon('stairs',15)+t('계단과 무릎','Stair lab')+V.icon('more',13),'w-inline')}
     ${V.btn('cooldown', t('회복 보행 중 맥박과 수축기압 보정', 'Update pulse and pressure while walking'), V.icon('pulse',15)+t('회복 보행','Active recovery')+V.icon('more',13),'w-inline')}
     ${V.btn('exercise-step', t('자전거 부하와 5가지 신호의 예측', 'Forecast five signals on the bike'), V.icon('pulse',15)+t('운동 반응','Exercise response')+V.icon('more',13),'w-inline')}
     ${V.btn('sensor-trend', t('15분 뒤 센서값과 신경망 오차','Next sensor reading and neural error'), V.icon('glucose',15)+t('다음 센서값','Next sensor reading')+V.icon('more',13),'w-inline')}
     ${V.btn('meal-ride', t('식후 운동 비교와 근육 단면', 'Compare post-meal exercise'), V.icon('pair',15)+t('식후 운동 비교','Exercise after a meal')+V.icon('more',13),'w-inline')}
     ${V.btn('cycle-breath', t('운동 호흡 보정과 실측 비교', 'Calibrate cycling breaths'), V.icon('ergometer',15)+t('운동 호흡 보정','Cycling breaths')+V.icon('more',13),'w-inline')}
     ${V.btn('calibration-lab', t('AI 센서 보정', 'AI sensor calibration'), V.icon('ai',15)+t('AI 센서 보정', 'AI sensor calibration'))}
     ${V.btn('observer-lab', t('두 끼 비교 · 검사값 보정', 'Two meals · Lab updates'), V.icon('data',15)+t('두 끼 비교','Two meals')+V.icon('more',13),'w-inline')}
     ${V.btn('humet-lab', t('대사 학습 (Shift+I)', 'Metabolic lab (Shift+I)'), V.icon('ai',15)+t('대사 학습','Metabolic lab')+V.icon('more',13),'w-inline','aria-keyshortcuts="Shift+I"')}
     ${V.btn('breaks-lab', t('보행 비교 · 피부와 심박 (Z)', 'Walking · Skin and pulse (Z)'), V.icon('walk',15)+t('보행 비교','Compare walks')+V.icon('more',13),'w-inline','aria-keyshortcuts="Z"')}
     ${V.btn('evidence', t('공개 데이터와 모형의 한계', 'Public data and model limits'), V.icon('data', 15) + t('실측과 비교', 'Study results') + V.icon('more', 13), 'w-inline')}</div>
   </section>`;
  }
  function refresh(dialog, st) {
    const {
      minute: m,
      result: { current, base },
      l: { at, t },
    } = st;
    const time = at(st.start, m);
    const slider = dialog.querySelector('#w-labs-time');
    slider.value = m;
    slider.setAttribute('aria-valuetext', time + ' · +' + m + t('분', ' min'));
    dialog.querySelector('#w-labs-now').textContent = time;
    for (const item of items) {
      const k = item.metric;
      if (!k) continue;
      const { after, delta } = V.pairedValues(k, base.data[k][m], current.data[k][m], S.Dynamics.metrics[k][1]);
      dialog.querySelector('[data-lab-value="' + k + '"]').textContent = after;
      const label = dialog.querySelector('[data-lab-delta="' + k + '"]');
      label.textContent = delta;
      label.dataset.sign = delta.startsWith('−') ? 'down' : delta.startsWith('+') ? 'up' : 'flat';
    }
  }
  S.WorldLabs = Object.freeze({
    lab,
    links,
    hub,
    refresh,
    shortcut: (key, shift = false) => shift && key.toUpperCase() === 'D' ? 'absorption-lab' : shift && key.toUpperCase() === 'B' ? 'rhythm-lab' : shift && key.toUpperCase() === 'P' ? 'timeline-lab' : shift && key.toUpperCase() === 'F' ? 'intake-lab' : shift && key.toUpperCase() === 'J' ? 'wrist-lab' : shift && key.toUpperCase() === 'M' ? 'prior-lab' : shift && key.toUpperCase() === 'O' ? 'challenge-lab' : shift && key.toUpperCase() === 'I' ? 'humet-lab' : key.toUpperCase() === 'Z' ? 'breaks-lab' : items.find((x) => x.shortcut === key.toUpperCase())?.id,
  });
})(globalThis);
