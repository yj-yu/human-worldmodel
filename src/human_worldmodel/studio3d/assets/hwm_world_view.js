/* Presentation for the paired whole-body simulator.
 * Strings inserted as markup come from the packaged labels or finite values.
 * Free text and file contents never enter this module.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const D = S.Dynamics;
  const paths = {
    home: 'M3 11 12 3l9 8v10h-6v-7H9v7H3z',
    fork: 'M7 20v-9q0-4 4-4h8m-4-4 4 4-4 4M7 12V3M3 7l4-4 4 4',
    search: 'M20 20l-5.5-5.5m2.5-5A7.5 7.5 0 1 1 2 9.5a7.5 7.5 0 1 1 15 0',
    copy: 'M8 8h12v13H8zM4 16H3V3h12v1',
    alert: 'M12 3 2 20h20L12 3zM12 9v5m0 3v.2',
    glucose: 'M12 3 4 8v9l8 4 8-4V8zM8 12h8m-4-4v8',
    pulse: 'M2 12h5l3-9 4 18 3-9h5',
    globe: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18',
    cube: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10m-4-17 9 5',
    profile: 'M19 21v-2a5 5 0 0 0-5-5h-4a5 5 0 0 0-5 5v2M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
    edit: 'm15 5 4 4m-15 11 5-1L21 7l-4-4L5 15z',
    add: 'M5 12h14M12 5v14',
    remove: 'M5 12h14',
    close: 'M5 5l14 14M5 19 19 5',
    up: 'M12 20V4m-7 7 7-7 7 7',
    right: 'M4 12h16m-7-7 7 7-7 7',
    left: 'M20 12H4m7-7-7 7 7 7',
    arrow: 'M6 6h12v12M6 18 18 6',
    more: 'm8 4 8 8-8 8',
    down: 'm5 9 7 7 7-7',
    send: 'M4 4l17 8-17 8 3-8-3-8m3 8h14',
    undo: 'M8 3 3 8l5 5M3 8h11a6 6 0 0 1 0 12H9',
    reset: 'M4 4v6h6M4.5 9a8 8 0 1 1 0 6',
    pin: 'm9 3 12 12M8 5l-2 5-3 2 9 9 2-3 5-2M9 15l-6 6',
    swap: 'M3 7h17m-4-4 4 4-4 4M21 17H4l4-4m-4 4 4 4',
    group: 'm3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
    pair: 'M3 4h7v16H3zM14 4h7v16h-7z',
    sliders: 'M4 6h3m4 0h9M4 12h8m4 0h4M4 18h3m4 0h9M7 4h4v4H7zM12 10h4v4h-4zM7 16h4v4H7z',
    targets:
      'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M1 12h5m12 0h5M12 1v5m0 12v5M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    show: 'M2 12q10-15 20 0-10 15-20 0ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    hide: 'M3 3l18 18M7 7q-3 1-5 5 6 9 14 6m4-4 2-2Q17 4 11 5',
    portrait: 'M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M8 9v1m8-1v1M8 14q4 5 8 0',
    focus: 'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',
    lens: 'M3 10a7.5 7.5 0 1 0 15 0 7.5 7.5 0 1 0-15 0M16 15.5l6 6M6.5 11c1-3.5 3-5 6.5-5',
    chart: 'M3 3v17h18M6 15l4-6 4 3 6-8',
    data: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0m0 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
    info: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 11v5m0-9v.7',
    cloud: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    folder: 'M3 19V5q0-1 1-1h6l2 3h8q1 0 1 1v10q0 2-2 2H5q-2 0-2-1zM3 10h18',
    import: 'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
    ai: 'm10 4 1.3 5.3q.3 1.1 1.5 1.4L18 12l-5.2 1.3q-1.2.3-1.5 1.4L10 20l-1.3-5.3q-.3-1.1-1.5-1.4L2 12l5.2-1.3q1.2-.3 1.5-1.4ZM19 3v5m-2.5-2.5h5',
    check: 'M4 12l5 5L20 6',
    film: 'M2 4h20v16H2zM6 4v16M18 4v16M2 9h4m-4 6h4m12-6h4m-4 6h4M10 9l5 3-5 3z',
    play: 'M6 4v16l13-8z',
    pause: 'M7 5v14M17 5v14',
    clock: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l3 2',
    back: 'M11 5v14L2 12zM21 5v14l-10-7z',
    forward: 'M3 5v14l10-7ZM13 5v14l9-7z',
    microphone: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v4',
    labs: 'M4 3h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1V4q0-1 1-1Zm11 0h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1V4q0-1 1-1ZM4 14h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1v-5q0-1 1-1Zm13.5 0v7m-3.5-3.5h7',
    stomach:
      'M9 2v5c0 2 1 3 3 3 1-4 3-5 5-5 3.7 0 5 3.3 5 6.4 0 5.3-3.7 10.2-9 10.2-4.3 0-5.4-4.7-8.2-4-1 .3-1.3 1.4-1.3 3H1.8c0-3.3.7-6.2 3.7-6.2 2.1 0 3.6 1.5 4.7-.1.7-1 0-2.3-1.4-3.3C7.8 10 6.5 9 6.5 6V2',
    meal: 'M4 3v5a3 3 0 0 0 6 0V3M7 3v18m12 0V3q-5 2-5 10h5',
    walk: 'M12 4a1.8 1.8 0 1 0 3.6 0A1.8 1.8 0 1 0 12 4M5 13l2-4 5-2-2 7 5 3 2 5M10 14l-1 4-5 3m8-14 3 4 4 1',
    run: 'M15 4a1.7 1.7 0 1 0 3.4 0A1.7 1.7 0 1 0 15 4M3 11l4-4 6 1-4 6-3 2H2m7-2 6 2-1 6M13 8l4 4 5-2',
    cycle:
      'M1 16a4 4 0 1 0 8 0 4 4 0 1 0-8 0m14 0a4 4 0 1 0 8 0 4 4 0 1 0-8 0M5 16l4-8 5 8H5l4-8h7m3 8L15 5h-4M6 6h4',
    stairs: 'M2 20h4v-4h5v-4h5V8h6M2 13l10-10m-6 0h6v6',
    ergometer: 'M1 21h22M5 21l4-10 5 10M4 8h6m-3 0 2 3h7l3-7h-5M13 16a4 4 0 1 0 8 0 4 4 0 1 0-8 0m4 0-5 2',
    cook: 'M4 11h16v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM2 13h2m16 0h2M3 8h18M9 8V6h6v2M8 2l1 1m6-1 1 1',
    dishes: 'M2 13h20c-2 5-5 6-10 6s-8-1-10-6ZM7 21h10M4 10l2-3 6 1 1 2M17 3v6M14 6h6M9 3v2M8 4h2',
    wash: 'M2 10h3V8q0-3 3-3h4V3H9h6-3v2h4q5 0 5 5v1h-4v-1q0-1-1-1h-6q-2 0-2 2v2H2Zm17 4q-5 7 0 7t0-7ZM2 17l4 2h5M3 20l4 2h5',
    lift: 'M2 9v6m3-9v12m14-12v12m3-9v6M5 12h14',
    human: 'M10 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M5 8l5-1h4l5 1 1 6m-16 0 1-6m4 2v4l-1 8m7-12v4l1 8m-4-7v7',
    biceps: 'M3 17 6 5l4-2 4 3-3 3-2-1-1 5c4-5 13-4 13 3q-2 6-13 4l-5-3Zm5-4-1 2m6 0q3-2 5 0',
    bone: 'M5 14a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 5 0l9-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 1 0-5 0z',
    vessels: 'M9 22v-7Q9 8 4 4M15 22v-8q0-6 6-10M7 2l5 7 5-7M4 10l5 6m6 1 6-6',
    lungs:
      'M12 2v8m-5 3 5-4 5 4M9 6C6 5 2 13 2 18q0 4 5 2l2-1q1-1 1-4V7zM15 6c3-1 7 7 7 12q0 4-5 2l-2-1q-1-1-1-4V7z',
    water: 'M12 2Q5 11 5 15a7 7 0 0 0 14 0q0-4-7-13z',
    void: 'M8 2v4M16 2v4M8 6C0 7 2 18 10 18h4C22 18 24 7 16 6M5 11q3-2 7 0t7 0M12 18v4',
    coffee: 'M4 8h13v5q0 6-6.5 6T4 13zM17 9h1a3 3 0 0 1 0 6h-1M5 22h12M8 2v3m5-3v3',
    asleep: 'M21 15A9 9 0 0 1 9 3a9 9 0 1 0 12 12M14 4h5l-5 5h5',
    sleep: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
    stress: 'M4 13a8 8 0 1 1 16 0M12 13l4-6M6 18h12',
    wind: 'M3 8h10a3 3 0 1 0-3-3 M2 12h17a2.8 2.8 0 1 0-2.8-2.8 M4 16h10a3 3 0 1 1-3 3',
    change: 'M7 20V4M3 8l4-4 4 4m6-4v16m-4-4 4 4 4-4',
    heat: 'M13 14a4 4 0 1 1-4 0V5a2 2 0 0 1 4 0zM11 10v7M17 6h3m-3 4h2m-2 4h3',
    rotate: 'M7 8 3 11l4 4M3 11c7-5 18-3 18 1 0 3-5 5-10 4M12 4v16',
    hand: 'M8 11V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7c0 8-10 8-13 4l-5-7q0-3 3-1l3 3z',
    tag: 'M3 5h18v11h-8l-5 4v-4H3zM8 10h8',
    flag: 'M5 21V4q4-3 8 0t7 0v10q-4 3-8 0t-7 0',
  };
  function icon(name, size = 18) {
    return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
  }
  const btn = (action, label, html = '', cls = '', attr = '') =>
    `<button type="button" data-w="${action}" title="${label}" aria-label="${label}" class="${cls}" ${attr}>${html || label}</button>`;
  const tool = (key, label, symbol = key, cls = '') => btn(key, label, icon(symbol), 'w-icon ' + cls);
  // Changing only the view must not replace a schedule, restart the
  // timeline or require loading any optional study bundle.
  function regions(t) {
    const links = [
      ['state', 'human', t('전신', 'Body'), t('전신 상태', 'Full body')],
      ['chest', 'lungs', t('심폐', 'Chest'), t('호흡과 심장', 'Breath and heartbeat')],
      ['digest', 'stomach', t('소화', 'Digestion'), t('소화와 흡수', 'Digestion and absorption')],
      ['tract', 'void', t('비뇨', 'Urinary'), t('비뇨기', 'Urinary tract')],
      [
        'achilles',
        'walk',
        t('종아리', 'Calf'),
        t('한 걸음의 아킬레스건과 종아리', 'Achilles tendon and calf during stance'),
      ],
      ['hand', 'hand', t('손', 'Hand'), t('손가락과 손목 움직임', 'Finger and wrist motion')],
      [
        'oxygen',
        'ergometer',
        t('근육', 'Muscle'),
        t('자전거 운동 중의 근육 산소와 혈중 젖산', 'Muscle oxygen and blood lactate while cycling'),
      ],
      [
        'thermal',
        'heat',
        t('체온', 'Heat'),
        t('피부와 심부 온도, 바람과 열 교환', 'Skin and deep temperatures, air and heat exchange'),
      ],
    ];
    return `<div id="w-regions" role="group" aria-label="${t('같은 시각에 신체 구조 바꾸기', 'Explore the body at this time')}">
      ${links.map(([key, symbol, short, label]) => btn('region-' + key, label, icon(symbol, 17) + '<span>' + short + '</span>', 'w-region')).join('')}
    </div>`;
  }
  const pair = (ko, en) => [ko, en];
  const names = {
    hr: pair('심박수', 'Heart rate'),
    glucose: pair('혈당', 'Glucose'),
    breaths: pair('호흡수', 'Breathing rate'),
    tidal: pair('1회 호흡량', 'Tidal volume'),
    ventilation: pair('분당 환기량', 'Ventilation'),
    flow: pair('심박출량', 'Cardiac output'),
    sbp: pair('걷기 수축기압', 'Walking SBP'),
    stroke: pair('1회 박출량', 'Stroke volume'),
    o2Pulse: pair('산소맥', 'Oxygen pulse'),
    flowGain: pair('산소 섭취에 따른 심박출량 기울기', 'Cardiac output vs oxygen slope'),
    oxygen: pair('산소 섭취량', 'Oxygen uptake'),
    water: pair('흡수−추가 땀', 'Absorbed − sweat'),
    diuresis: pair('추가 소변량', 'Extra urine'),
    bladder: pair('방광에 남은 양', 'Bladder volume'),
    voided: pair('누적 배뇨량', 'Total voided'),
    glucoseLoss: pair('요당 생성량', 'Glucose loss'),
    retained: pair('수분 순변화', 'Net water change'),
    energy: pair('활동 에너지', 'Active energy'),
    insulin: pair('인슐린', 'Insulin'),
    gut: pair('위·장 탄수화물', 'Gut carbohydrate'),
    caffeine: pair('카페인 농도', 'Caffeine level'),
    caffeineHalf: pair('카페인 반감기', 'Caffeine half-life'),
    caffeineRate: pair('카페인 흡수 속도 상수', 'Caffeine absorption rate'),
    pressure: pair('수면 압력', 'Sleep pressure'),
    stepRate: pair('분당 걸음 수', 'Step rate'),
    steps: pair('걸음 수', 'Steps'),
    sweatRate: pair('발한율', 'Sweat rate'),
    sweat: pair('추가 발한량', 'Extra sweat'),
    evap: pair('증발 냉각 필요량', 'Cooling demand'),
    ceiling: pair('증발 냉각 한도', 'Cooling limit'),
    meal: pair('탄수화물', 'Carbohydrate'),
    void: pair('배뇨', 'Void'),
    protein: pair('단백질', 'Protein'),
    fat: pair('지방', 'Fat'),
    fiber: pair('식이섬유', 'Fiber'),
    sugars: pair('당류', 'Sugars'),
    moisture: pair('식품 수분', 'Food water'),
    walk: pair('걷기', 'Walking'),
    run: pair('달리기', 'Running'),
    cycle: pair('자전거', 'Cycling'),
    ergometer: pair('실내 자전거', 'Cycle ergometer'),
    stairs: pair('계단', 'Stairs'),
    lift: pair('근력 운동', 'Resistance'),
    wash: pair('손 씻기', 'Wash hands'),
    dishes: pair('설거지', 'Wash dishes'),
    cook: pair('조리', 'Cook'),
    coffee: pair('카페인', 'Caffeine'),
    sleep: pair('전날 수면', 'Prior sleep'),
    asleep: pair('잠자기', 'Sleep interval'),
    stress: pair('스트레스', 'Stress'),
    heat: pair('기온', 'Temperature'),
    wind: pair('상대 풍속', 'Relative wind'),
    age: pair('나이', 'Age'),
    mass: pair('체중', 'Body mass'),
    height: pair('키', 'Height'),
    fitness: pair('최대 산소 섭취량', 'Peak oxygen uptake'),
    skin: pair('피부', 'Skin'),
    muscles: pair('근육', 'Muscles'),
    skeleton: pair('뼈와 힘줄', 'Bones & tendons'),
    nervous: pair('뇌와 신경', 'Brain & nerves'),
    organs: pair('내장', 'Viscera'),
    lungs: pair('폐와 기도', 'Lungs & airways'),
    heart: pair('심장', 'Heart'),
    blood: pair('혈관', 'Vessels'),
    state: pair('복합 투시', 'Layered'),
    surface: pair('표면', 'Surface'),
    deep: pair('장기', 'Organs'),
    circulation: pair('순환', 'Circulation'),
    digest: pair('소화·흡수', 'Digestion'),
    chest: pair('호흡·심장', 'Chest'),
    tract: pair('비뇨기', 'Urinary tract'),
    bone: pair('골격', 'Skeleton'),
    muscle: pair('근육', 'Muscle'),
    custom: pair('사용자 설정', 'Custom'),
  };
  const notes = {
    hr: pair(
      '활동량과 심박 예비량으로 추정합니다. 같은 속도에서도 개인차가 큽니다.',
      'Estimated from activity and heart rate reserve. Response varies at the same speed.',
    ),
    glucose: pair(
      '탄수화물 흡수와 인슐린 작용을 단순화했습니다. 센서와 혈액 사이의 지연은 반영하지 않습니다.',
      'Simplified carbohydrate absorption and insulin action. Blood-to-sensor delay is omitted.',
    ),
    tidal: pair(
      '분당 환기량을 호흡수로 나눈 한 호흡의 공기량입니다. 호흡수가 낮게 계산되면 깊이가 과대 추정될 수 있습니다.',
      'Air per breath equals minute ventilation divided by breathing rate. Underestimating the rate can overstate depth.',
    ),
    ventilation: pair(
      '안정 시 환기량에 추가 산소 섭취량에 따른 공기량을 더합니다. 폐포 환기량이나 산소포화도는 알 수 없습니다.',
      'Air moved per minute from resting ventilation and extra oxygen uptake. Alveolar ventilation and oxygen saturation are unknown.',
    ),
    breaths: pair(
      '활동 강도와 열, 긴장에 따른 호흡 빈도입니다. 가스 교환은 계산하지 않습니다.',
      'Breath frequency responds to workload, heat and stress. No gas exchange model.',
    ),
    flow: pair(
      '심장이 1분 동안 내보내는 혈액량의 근사값입니다. 국소 혈류는 추정하지 않습니다.',
      'Approximate blood volume pumped per minute. Regional flow is unknown.',
    ),
    sbp: pair(
      '안정 시 수축기압에 걷기의 영향만 더합니다. 다른 운동·커피·온도·스트레스의 혈압 효과는 제외됩니다. 18–49세의 8분 걷기와 2분 능동 회복 밖은 외삽입니다.',
      'Seated systolic pressure plus the walking response only. Excludes effects of other exercise, caffeine, temperature and stress. Extrapolated beyond ages 18–49, eight minutes of walking and two of active recovery.',
    ),
    stroke: pair(
      '심박출량을 심박수로 나눈 1회당 혈액량입니다. 심장 초음파 측정과 오차가 다를 수 있습니다.',
      'Blood per beat derived from cardiac output and heart rate. It can differ from echocardiography.',
    ),
    o2Pulse: pair(
      '분당 전신 산소 섭취량을 심박수로 나눈 값입니다. 혈액량과 말초 산소 추출의 영향을 함께 받습니다.',
      'Whole-body oxygen uptake per heartbeat. It depends on both stroke volume and oxygen extraction.',
    ),
    oxygen: pair(
      '속도·경사 또는 대사당량에서 추정한 전신 산소 소비입니다. 산소포화도와 구분하세요.',
      'Whole-body oxygen use estimated from speed and grade or metabolic equivalents. It does not measure oxygen saturation.',
    ),
    bladder: pair(
      '시작 시 방광량과 지연 도착한 소변에서 배뇨량을 뺀 값입니다. 지정한 배뇨 직후의 양입니다. 배뇨 시점이나 방광 용량은 예측하지 않습니다.',
      'Initial volume plus delayed arrivals minus voids. At a void this is the volume left afterward. Timing and capacity are not predicted.',
    ),
    voided: pair(
      '시작 이후 사용자가 지정한 각 배뇨량의 합입니다. 방광에 처음 있던 소변이 섞여 있습니다.',
      'Cumulative volume of the scheduled voids, which may include pre-existing urine.',
    ),
    glucoseLoss: pair(
      '시작 후 콩팥에서 재흡수되지 않은 포도당의 누적 질량입니다. 방광에 도착하기 전 시간과 초기 소변에 따라 실제 배출량과 다릅니다.',
      'Cumulative glucose mass escaping renal reabsorption. Delay and pre-existing urine can make the mass in a void different.',
    ),
    diuresis: pair(
      '마신 물의 흡수량이 추가 발한과 이전 배출을 넘을 때 모의한 추가 소변 생성량입니다. 평상시 소변과 화장실에 간 시각은 포함하지 않습니다. 휴식 중 집단 연구에 맞춘 실험값입니다.',
      'Modelled extra urine when water absorbed exceeds extra sweat and prior release. This experimental estimate from seated groups excludes baseline production and timing of voids.',
    ),
    retained: pair(
      '기록된 물과 식품 수분의 흡수량에서 추가 땀과 모의 추가 소변량을 뺀 값입니다. 평소 손실은 제외합니다. 체수분량이나 수분 섭취 권장량으로 사용할 수 없습니다.',
      'Water absorbed from drinks and recorded food moisture minus extra sweat and modelled extra urine. Excludes basal losses. This experimental change cannot quantify total body water or drinking needs.',
    ),
    water: pair(
      '기록한 물과 식품 수분의 흡수량에서 추가 땀을 뺀 값입니다. 소변·기본 손실을 제외하므로 탈수 정도를 뜻하지 않습니다.',
      'Water absorbed from drinks and recorded food moisture minus extra sweat. Excludes urine and basal losses. It cannot indicate dehydration.',
    ),
    energy: pair(
      '휴식 시 소비를 제외한 누적 활동 에너지입니다. 산소 1 L당 4.9 kcal를 가정합니다.',
      'Accumulated activity above rest, assuming 4.9 kcal per litre of oxygen.',
    ),
    insulin: pair(
      '모의 혈당으로 추정한 혈장 인슐린입니다. 투약량을 정하는 데 쓸 수 없습니다.',
      'Estimated plasma insulin from model glucose. Never use for dosing.',
    ),
    gut: pair(
      '위와 장에 남은 흡수 가능 탄수화물의 양입니다. 입력한 식이섬유는 제외합니다.',
      'Available carbohydrate remaining in the stomach and intestine. Declared fiber is excluded.',
    ),
    caffeine: pair(
      '가정한 반감기와 흡수 속도로 계산한 혈장 농도입니다. 상호작용과 개인의 실제 대사 속도는 알 수 없습니다.',
      'Estimated plasma concentration for the chosen half-life and absorption rate. No interactions or individual metabolism inferred.',
    ),
    pressure: pair(
      '깨어 있을 때 쌓이고 잠든 시간에 줄어드는 모의 수면 압력입니다. 집중력이나 피로도를 측정할 수 없습니다.',
      'A relative drive that rises while awake and falls during scheduled sleep. It cannot establish attention or fatigue.',
    ),
    evap: pair(
      '현재 운동을 유지할 때 대사열에서 건조 열교환과 호흡 손실을 뺀 값입니다. 심부 체온을 예측하지 않습니다.',
      'Steady metabolic heat less dry and respiratory losses at this workload. Core temperature is unknown.',
    ),
    ceiling: pair(
      '피부 34°C, 얇은 운동복과 전신이 젖은 조건에서의 이론상 최대 증발 냉각입니다. 이보다 낮은 강도도 안전을 보장하지 않습니다.',
      'Maximum evaporative cooling with 34°C skin, light sportswear and fully wet skin. This theoretical limit does not establish safety.',
    ),
    stepRate: pair(
      '직전 1분 동안 양발의 걸음 수입니다. 계단은 입력한 속도를 씁니다. 평지 걷기는 속도와 키, 달리기는 속도에 따른 집단 평균으로 계산하고 바람 효과를 더합니다.',
      'Both feet in the last minute. Uses the entered stair cadence, speed and height for level walking, a group speed model for level running and a wind correction for both level activities.',
    ),
    steps: pair(
      '평지 걷기와 달리기, 계단의 걸음 수를 더해 반올림합니다. 경사로는 제외합니다. 보폭과 피로에 따라 달라질 수 있습니다.',
      'Estimated steps on level walks, runs and stairs since the start. Slopes are excluded. Only the total is rounded. Step length and fatigue vary between people.',
    ),
    sweatRate: pair(
      '직전 1분의 추가 땀을 시간당 단위로 환산했습니다. 0분은 0으로 시작합니다. 한 시간 예측값이나 음수 권장량과 다릅니다.',
      'Extra sweat in the preceding minute, expressed per hour. Starts at zero. This is neither a one-hour forecast nor a drinking target.',
    ),
    sweat: pair(
      '운동과 기온으로 증가한 누적 발한량 추정입니다. 열수지 발한을 켜면 습도와 풍속도 사용합니다. 열 적응은 반영하지 않습니다.',
      'Accumulated extra sweat from activity and heat. Heat-based mode includes humidity and air speed. Neither mode accounts for acclimation.',
    ),
  };

  const palette = {
    hr: '#ff8294',
    glucose: '#fab878',
    flow: '#ad9af9',
    sbp: '#ffad83',
    stroke: '#fc90a9',
    o2Pulse: '#74cde7',
    breaths: '#5cd9ce',
    tidal: '#8fe5d1',
    ventilation: '#68d4ec',
    oxygen: '#82c6ff',
    energy: '#f5d274',
    insulin: '#dbc083',
    water: '#73c9ec',
    diuresis: '#f6c369',
    retained: '#71dce3',
    bladder: '#83c7ed',
    voided: '#69d7cb',
    glucoseLoss: '#eeae6a',
    sweat: '#70b3df',
    steps: '#83e1c0',
    stepRate: '#8ecdf6',
    sweatRate: '#62dadd',
    evap: '#f6a773',
    ceiling: '#64cfdd',
    caffeine: '#d4b18c',
    gut: '#eaa364',
    pressure: '#c0a6fa',
  };
  const metrics = [
    'hr',
    'glucose',
    'breaths',
    'flow',
    'oxygen',
    'tidal',
    'ventilation',
    'stroke',
    'o2Pulse',
    'sbp',
    'energy',
    'steps',
    'stepRate',
    'water',
    'retained',
    'diuresis',
    'bladder',
    'voided',
    'glucoseLoss',
    'insulin',
    'caffeine',
    'pressure',
    'sweat',
    'sweatRate',
    'gut',
    'evap',
    'ceiling',
  ];
  const scales = {
    hr: 52,
    glucose: 40,
    breaths: 14,
    tidal: 900,
    ventilation: 36,
    flow: 8,
    stroke: 35,
    o2Pulse: 12,
    sbp: 50,
    oxygen: 22,
    energy: 280,
    water: 430,
    diuresis: 350,
    bladder: 350,
    voided: 350,
    glucoseLoss: 60,
    retained: 430,
    insulin: 22,
    caffeine: 2,
    gut: 15,
    pressure: 12,
    sweat: 400,
    steps: 3000,
    stepRate: 120,
    sweatRate: 800,
    evap: 350,
    ceiling: 350,
  };
  const metricLayer = {
    hr: 6,
    glucose: 4,
    breaths: 5,
    tidal: 5,
    ventilation: 5,
    flow: 7,
    stroke: 6,
    o2Pulse: 7,
    sbp: 7,
    oxygen: 1,
    energy: 1,
    water: 0,
    diuresis: 4,
    bladder: 4,
    voided: 4,
    glucoseLoss: 4,
    retained: 0,
    insulin: 4,
    caffeine: 7,
    gut: 4,
    pressure: 3,
    sweat: 0,
    steps: 1,
    stepRate: 1,
    sweatRate: 0,
    evap: 0,
    ceiling: 0,
  };
  const topics = {
    meal: 'glucose',
    run: 'hr',
    walk: 'hr',
    cycle: 'hr',
    ergometer: 'oxygen',
    stairs: 'oxygen',
    lift: 'hr',
    wash: 'energy',
    dishes: 'energy',
    cook: 'energy',
    water: 'water',
    coffee: 'caffeine',
    void: 'voided',
    sleep: 'pressure',
    asleep: 'pressure',
    heat: 'evap',
    wind: 'oxygen',
    stress: 'hr',
  };
  const mini = (n) => String(n).padStart(2, '0');
  function clock(n) {
    n = (n + 1440) % 1440;
    return mini(Math.floor(n / 60)) + ':' + mini(n % 60);
  }
  function value(key, v, digits = D.metrics[key][1]) {
    const rounded = Number(v.toFixed(digits));
    return rounded.toFixed(digits).replace('-', '−');
  }
  function difference(key, v, digits = D.metrics[key][1]) {
    const r = Number(v.toFixed(digits));
    return (r > 0 ? '+' : '') + value(key, v, digits);
  }
  // The side-by-side readout must add up at the precision shown. Keep
  // tenths for vitals, and count accumulated steps in whole units.
  function pairedValues(key, before, after, digits = key === 'steps' ? 0 : Math.max(1, D.metrics[key][1])) {
    const a = Number(before.toFixed(digits)),
      b = Number(after.toFixed(digits));
    return {
      before: value(key, a, digits),
      after: value(key, b, digits),
      delta: difference(key, b - a, digits),
    };
  }
  const unit = (key) => D.metrics[key][0];
  function strings(ko) {
    const t = (k, e) => (ko ? k : e);
    const name = (key) => t(...names[key]);
    const eventName = (k) => (k === 'water' ? t('물', 'Water') : name(k));
    const stairWay = (k) =>
      k === 'both'
        ? t('왕복', 'Round trip')
        : k === 'down'
          ? t('내려가기', 'Descent')
          : t('오르기', 'Ascent');
    const eUnit = (k) =>
      k === 'sleep' ? t('시간', 'h') : k === 'stairs' ? t('걸음/분', 'steps/min') : D.events[k].unit;
    const info = (key) => t(...notes[key]);
    const at = (start, n) =>
      clock(start + n) + (start + n >= 1440 ? ' +' + Math.floor((start + n) / 1440) : '');
    const portionValue = (e, v) => (e.offer ? Number(v.toPrecision(5)) : v);
    const eventLine = (e) =>
      e.kind === 'asleep'
        ? e.duration + t('분 · 수면 압력', ' min · sleep pressure')
        : (e.items ? root.HWMStudio.Foods.describe(e.items, t) + ' · ' + t('탄수화물 ', 'carbs ') : '') +
          (e.kind === 'wind'
            ? (e.amount > 0
                ? t('맞바람 ', 'Headwind ')
                : e.amount < 0
                  ? t('뒷바람 ', 'Tailwind ')
                  : t('무풍 ', 'Still ')) + Math.abs(e.amount)
            : e.kind === 'walk'
              ? Number(e.amount.toFixed(3))
              : portionValue(e, e.amount)) +
          ' ' +
          eUnit(e.kind) +
          (e.offer
            ? ' · ' + t('섭취 ', 'Taken ') + Number(((100 * e.duration) / e.offer.duration).toFixed(1)) + '%'
            : '') +
          (e.earlier
            ? ' · ' + t('최근 ' + (e.earlier.length + 1) + '일', e.earlier.length + 1 + ' nights')
            : '') +
          (e.awake ? ' · ' + t('기상 후 ' + e.awake + '분', e.awake + ' min since waking') : '') +
          (e.rpm ? ' · ' + e.rpm + ' rpm' : '') +
          (e.kind === 'stairs' ? ' · ' + stairWay(e.direction) + ' · ' + e.rise + ' mm' : '') +
          (e.kind === 'heat'
            ? ' · ' +
              (e.humidity ?? D.climate.humidity.value) +
              '% RH · ' +
              (e.air ?? D.climate.air.value) +
              ' m/s'
            : '') +
          (e.levelCost ? ' · ' + t('평지 산소식', 'Level VO₂') : '') +
          (e.grade ? ' · ↗ ' + e.grade + '%' : '') +
          (e.duration ? ' · ' + e.duration + t('분', ' min') : '') +
          (e.drinkRate ? ' · ' + t('음료', 'Drink') + ' ' + e.drinkRate + ' kcal/min' : '') +
          (e.kind === 'meal'
            ? ' · GI ' +
              Math.round(e.gi * 100) +
              [...Object.keys(D.ingredients), ...Object.keys(D.mealDetails)]
                .filter((k) => e[k])
                .map((k) => ' · ' + name(k) + ' ' + portionValue(e, e[k]) + ' g')
                .join('')
            : '');
    const examples = [
      [
        t('식후 산책', 'Post-meal walk'),
        t(
          '탄수화물 60g 먹고 30분 뒤 시속 5.5km로 30분 걷기',
          '60g carbs, 30 min later walk at 5.5 km/h for 30 min',
        ),
        'walk',
      ],
      [
        t('러닝과 수분', 'Run & water'),
        t('30분 달리고 물 500mL', 'run for 30 min and drink 500 mL water'),
        'run',
      ],
      [
        t('짧은 수면', 'Short sleep'),
        t('5시간 수면, 카페인 120mg', 'sleep 5 hours, 120 mg caffeine'),
        'sleep',
      ],
      [
        t('더운 날 라이딩', 'Hot ride'),
        t('32도에서 40분 자전거, 물 500mL', 'cycle for 40 min in 32 °C, drink 500 mL water'),
        'cycle',
      ],
    ];
    return { ko, t, name, eventName, eUnit, stairWay, at, info, eventLine, examples };
  }
  function markup(l) {
    const { ko, t, name, examples } = l;
    const tab = (key, label, symbol) => btn('tab-' + key, label, icon(symbol, 17) + label, 'w-tab');
    const inputTab = tab('entry', t('상황', 'Scenario'), 'sliders');
    const layersTab = tab('layers', t('레이어', 'Layers'), 'group');
    const environmentTab = tab('environment', t('환경', 'Climate'), 'wind');
    const resultsTab = tab('results', t('상태', 'Vitals'), 'pulse');
    const link = (action, symbol, label) =>
      btn(action, label, icon(symbol, 17) + `<span>${label}</span>`, 'w-nav-button');
    const prompt = t('상황을 문장으로 입력', 'Describe a scenario');
    const play = t('시간 재생', 'Play timeline');
    return `
      <header class="w-bar">
        <div class="w-brand">
        <svg viewBox="0 0 32 32" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><ellipse cx="16" cy="16" rx="6.5" ry="14.4" transform="rotate(37 16 16)"/><ellipse cx="16" cy="16" rx="6.5" ry="14.4" transform="rotate(-37 16 16)"/><circle cx="16" cy="16" r="2" fill="currentColor"/></svg>
        <span><span>Human </span><b>Worldmodel</b></span>
        </div>
        <nav class="w-modes" aria-label="${t('화면 전환', 'Workspace')}">
          <span>${icon('pulse')}${t('신체 상태', 'Body state')}</span>
          ${btn('apartment', t('집에서 생활하기', 'Life at home'), icon('home', 17) + '<span>' + t('집', 'Home') + '</span>', 'w-nav-button', 'aria-haspopup="dialog"')}
          ${btn('labs', t('3D 실험실 열기 (K)', 'Open 3D labs (K)'), icon('labs', 17) + '<span>' + t('3D 실험실', '3D labs') + '</span>', 'w-nav-button', 'aria-keyshortcuts="K"')}
          ${link('atlas', 'cube', t('3D 아틀라스', '3D atlas'))}
        </nav>
        <div class="w-actions">
          ${link('profile', 'profile', t('기준 설정', 'Baseline'))}
          ${link('evidence', 'data', t('공개 데이터', 'Public data'))}
          ${link('export', 'folder', t('저장·열기', 'Files'))}
          ${btn('locale', t('English', '한국어'), ko ? 'EN' : '한', 'w-language')}
        </div>
      </header>
      <div class="w-work">
        <aside class="w-left w-panel" aria-label="${t('상황 및 레이어', 'Scenario and layers')}">
          <nav class="w-side-tabs">${inputTab}${environmentTab}${layersTab}</nav>
          <section id="w-entry">
            <div class="w-prompt-block">
              <div class="w-ask"><label for="w-prompt">${prompt}</label>
                ${btn('model', t('기기 내 언어 모델', 'On-device language model'), icon('ai', 15) + `<span id="w-model-chip"></span>`, 'w-text-button')}
              </div>
              <div class="w-composer">
                <textarea id="w-prompt" autocomplete="off" spellcheck="false" rows="3" maxlength="${S.ScenarioPrompt.MAX_LENGTH}" placeholder="${t('물 400mL 마시고 방광이 200mL 차면 소변', 'Drink 400 mL of water. When bladder reaches 200 mL, void.')}"></textarea>
                <div class="w-compose-row">
                  ${tool('dictate', t('기기에서 음성으로 입력', 'On-device dictation'), 'microphone')}
                  <label class="w-append"><input type="checkbox" id="w-append">${t('이어서 추가', 'Append')}</label>
                  ${btn('animate', t('문장을 동작으로 재생 · 빈칸이면 현재 일정 (Ctrl + Enter)', 'Animate input or replay this schedule if blank (Ctrl + Enter)'), icon('play', 14) + '<span>' + t('동작', 'Animate') + '</span>', 'w-animate', 'aria-keyshortcuts="Control+Enter Meta+Enter"')}
                  ${btn('apply', t('시뮬레이션 실행', 'Run scenario'), t('실행', 'Run') + icon('right', 16), 'w-primary')}
                </div>
              </div>
              <div id="w-message" role="status" hidden></div>
              <div class="w-examples">${examples.map(([label, text, symbol], i) => btn('example-' + i, text, icon(symbol, 15) + label, 'w-chip')).join('')}</div>
              <div class="mw-entry">
                ${btn('meal-lab', t('식사 비교 (I)', 'Compare meals (I)'), icon('meal', 16) + t('식사 비교', 'Compare meals'), '', 'aria-keyshortcuts="I" aria-haspopup="dialog"')}
                ${btn('meal-learn', t('기록으로 학습', 'Train from logs'), icon('chart', 16) + t('기록으로 학습', 'Train from logs'), '', 'aria-haspopup="dialog"')}
              </div>
            </div>
            ${S.MealBreaksView?.dock(t)??''}
            <div class="w-row w-head"><h2 id="w-scenario-heading"></h2><div>${tool('undo', t('이전 상황으로', 'Undo last change'))}${btn('add', t('조건 추가', 'Add event'), icon('add', 15) + t('추가', 'Add'), 'w-add')}</div></div>
            ${btn('full-time', t('18분 구간 · 전체 시간 보기', '18 min · Show full time range'), '', 'w-text-button', 'hidden')}
            <div id="w-events"></div>
            <div class="w-row w-manage">${btn('clear', t('모두 비우기', 'Clear all'), '', 'w-text-button')}${btn('example-0', t('처음 예시', 'Load example'), icon('reset', 14) + t('처음 예시', 'Example'), 'w-text-button')}</div>
            <div id="w-brief"></div>
            <div id="w-reference"></div>
          </section>
          <section id="w-layers" hidden></section>
          <section id="w-environment" hidden></section>
        </aside>
        <main class="w-stage" aria-label="${t('전신 3D 보기', '3D body view')}">
          <div class="w-field" aria-hidden="true"></div>
          <div class="w-stage-top">
            ${S.PairOrgans.toggle(t)}
            <span id="wd-scale" hidden>${t('감소', 'Less')}<i></i>${t('증가', 'More')} · ${t('지표별 척도', 'per metric')}</span>
            <div class="w-layer-actions">
            ${btn('views', t('레이어 조합 선택', 'Choose layers'), icon('group', 16) + '<span id="w-preset-name"></span>' + icon('down', 13), 'w-preset')}
            ${S.LayerViews.toggle(t)}
            ${S.BodyResponseView.trigger(t)}
            ${S.DepthView.trigger(t)}
            </div>
            ${btn('mv-here', t('이 시각부터 전신 동작과 심폐 변화 재생', 'Play body motion from this time'), icon('walk', 16) + '<span>' + t('실시간', 'Motion') + '</span>', 'wmv-here')}
            <div class="w-switch">
              ${btn('pace-open', t('두 속도의 아킬레스건 비교', 'Compare Achilles at two speeds'), icon('pair', 15) + t('속도 비교', 'Speeds'), '', 'hidden')}
              ${btn('natural', t('해부색', 'Anatomy'), icon('human', 16) + '<b>' + t('해부색', 'Anatomy') + '</b>', 'w-shade')}
              ${btn('difference', t('변화량', 'Changes'), icon('change', 16) + '<b>' + t('변화량', 'Changes') + '</b>', 'w-shade')}
              ${btn('pair', t('기준과 현재 조건 나란히 보기 (C)', 'Compare both bodies side by side (C)'), icon('pair', 16) + '<span>' + t('비교', 'Compare') + '</span>')}
            </div>
          </div>
          ${S.LayerViews.markup(l)}
          <div id="w-pair-head" hidden>
            <div><small id="w-pair-ref"></small><span><b id="w-pair-before"></b> <em></em></span></div>
            <div><small id="w-pair-current">${t('현재 조건', 'Scenario')}</small><span><b id="w-pair-after"></b> <em></em></span></div>
            <button type="button" class="w-pair-choose" data-w="pair-choose" title="${t('비교할 지표 선택', 'Choose a comparison metric')}">
              <span><span id="w-pair-name"></span>${icon('down', 12)}</span><strong id="w-pair-change"></strong>
            </button>
          </div>
          <div class="w-frame" id="w-frame">
            <div class="w-platforms" aria-hidden="true"><i></i><i></i></div>
            <canvas id="w-ground" hidden aria-hidden="true"></canvas>
            <div id="w-surface" role="application" tabindex="0" aria-label="${t('3D 전신. 드래그 또는 방향키로 회전, 더블클릭으로 확대, 0으로 초기화', '3D body. Drag or use arrows to rotate, double-click to zoom, press 0 to reset')}"></div>
            <svg id="w-leaders" aria-hidden="true"></svg>
            <div id="w-pins"></div>
            ${btn('brain-from-body', t('표준 뇌 MRI와 이 시각의 포도당 반응 보기', 'Brain MRI and glucose response at this minute'),
              '<i aria-hidden="true"></i>' + '<span>' + t('뇌', 'Brain') + '</span>MRI' + icon('arrow', 13),
              '', 'id="w-brain-link" hidden aria-haspopup="dialog"')}
            ${S.DigestionView.markup(t)}
            ${S.TractView.markup(t)}
            ${S.ChestView.markup(t)}
            ${S.HeartView.markup(t)}
            ${S.PulseView.markup(t)}
            ${S.PerfusionView.markup(t)}
            ${S.MealFlowView.markup(t)}
            ${S.AchillesView.markup(t)}
            ${S.StancePairView.markup(t)}
            ${S.HandView.markup(t)}
            ${S.MuscleOxygenView.markup(t)}
            ${S.ThermalView.markup(t)}
            ${S.BodyResponseView.markup(t)}
            ${S.OralView.markup(t)}
            ${S.DepthView.markup(t)}
            ${S.VoidView.markup(t)}
            ${S.LiveMotionView.markup(t)}
            ${S.WalkReturnView.markup(t)}
            ${S.GasView.markup(t)}
            ${S.LiverView.markup(t)}
            ${S.TubuleView.markup(t)}
            ${S.LayerViews.guides()}
            ${S.ActionInset.markup(t)}
            ${S.PairOrgans.markup(t)}
            <div id="w-axis" aria-hidden="true"></div>
            ${S.BodySparks.menu(t)}
            ${btn('projection-lab', t('전신 투과와 가로 단면', 'Body projection and cross section'),
              icon('pair', 15) + '<b>' + t('전신 투과', 'Projection') + '</b>' + icon('arrow', 13),
              '', 'id="w-projection-link" hidden aria-haspopup="dialog"')}
            <div id="w-lens" hidden aria-hidden="true"><div id="w-loupe"></div><i></i></div>
          </div>
          <div class="w-stage-bottom">
            <div class="w-guide"></div>
            ${regions(t)}
            <div class="w-camera" id="w-camera">
              ${tool('home', t('전신으로 돌아가기 (0)', 'Fit body (0)'), 'focus')}
              ${tool('zoom-in', t('확대 (+)', 'Zoom in (+)'), 'add')}
              ${tool('zoom-out', t('축소 (−)', 'Zoom out (−)'), 'remove')}
              <i></i>
              ${tool('pan', t('드래그로 위치 이동', 'Drag to pan'), 'hand')}
              ${tool('turn', t('90° 회전', 'Turn 90°'), 'rotate')}
              ${btn('lens', t('투시 렌즈 (L)', 'Layer lens (L)'), icon('lens') + '<span>' + t('렌즈', 'Lens') + '</span>', 'w-icon w-open-lens')}
              ${btn('duo-focus', t('지표에 연결된 장기로 확대', 'Frame organs for the selected measurement'), icon('lens') + '<span>' + t('집중', 'Focus') + '</span>', 'w-icon', 'hidden aria-pressed="false"')}
              ${btn('duo-cut', t('두 방광의 중앙 관상 단면', 'Coronal sections through both bladders'), icon('group') + '<span>' + t('단면', 'Cut') + '</span>', 'w-icon', 'hidden aria-pressed="false"')}
              ${tool('labels', t('수치 표시', 'Show values'), 'tag')}
              ${tool('motion', t('심장·호흡과 이 시각의 전신 동작', 'Heartbeat, breathing and activity at this time'), 'pulse')}
              ${tool('expand', t('화면 확장', 'Expand view'), 'arrow')}
            </div>
            <div class="w-camera" id="w-lens-tools" hidden role="group" aria-label="${t('투시 렌즈', 'Layer lens')}">
              <label>${icon('lens', 16)}<select id="w-lens-layer" aria-label="${t('렌즈로 볼 구조', 'Lens layer')}">
                ${S.Body.keys.map((key, i) => `<option value="${i}">${name(key)}</option>`).join('')}
              </select>${icon('down', 13)}</label>
              ${tool('lens-aim', t('대표 부위로 렌즈 이동', 'Aim at a landmark'), 'targets')}
              <i></i>
              ${tool('lens-less', t('렌즈 크기 줄이기', 'Smaller lens'), 'remove')}
              ${tool('lens-more', t('렌즈 크기 키우기', 'Larger lens'), 'add')}
              ${btn('lens-power', t('렌즈 배율 변경', 'Change magnification'), '2×', 'w-icon')}
              <i></i>
              ${tool('lens-close', t('렌즈 닫기 (Esc)', 'Close lens (Esc)'), 'close')}
            </div>
          </div>
          ${S.WorldStride.markup({ t })}
          ${S.WorldReach.markup({ t })}
          ${S.WorldSequence.markup(t)}
          <div id="w-part" hidden></div>
        </main>
        <aside class="w-right w-panel" aria-label="${t('시뮬레이션 결과', 'Simulation results')}">
          <section id="w-liverBoard" hidden aria-label="${t('간소엽과 식후 유입', 'Liver lobule and meal flux')}"></section>
          <section id="w-tubuleBoard" hidden aria-label="${t('콩팥 포도당 수지', 'Renal glucose balance')}"></section>
          <section id="w-gasBoard" hidden aria-label="${t('호흡 기체 수지', 'Breath gas balance')}"></section>
          <section id="w-moveBoard" hidden aria-label="${t('실시간 전신 상태','Live body signals')}"></section>
          <section id="w-returnBoard" hidden aria-label="${t('운동 후 회복 비교','Post-exercise recovery')}"></section>
          <section id="w-voidBoard" hidden aria-label="${t('배출액 분석', 'Sample analysis')}"></section>
          <section id="w-depthBoard" hidden aria-label="${t('깊이별 구조 탐색', 'Explore by depth')}"></section>
          <section id="w-oralBoard" hidden aria-label="${t('식사 표식과 시료', 'Meal tracer and sample')}"></section>
          <section id="w-responseBoard" hidden aria-label="${t('몸의 반응과 기여량', 'Body response and contributions')}"></section>
          <section id="w-abBoard" hidden aria-label="${t('두 환경 비교 결과', 'Climate comparison results')}"></section>
          <div class="w-row w-head w-vitals-heading"><h2>${t('신체 상태', 'Body state')}</h2>
          ${btn('report', t('변화 요약', 'Change summary'), icon('pulse', 16) + t('요약', 'Summary'), 'w-text-button')}
          ${btn('measure', t('측정값 비교', 'Compare readings'), icon('chart', 16) + t('측정값 비교', 'Readings'), 'w-text-button')}</div>
          <section id="w-issued" hidden aria-label="${t('발행한 센서 예측', 'Issued sensor forecast')}"></section>
          <article id="w-feature"></article>
          <div id="w-flags" hidden></div>
          <div id="w-list"></div>
          <div class="w-row w-list-end">${btn('effects', t('조건별 영향 분석', 'Event contributions'), icon('sliders', 16) + t('조건별 영향 분석', 'Event contributions') + icon('right', 16), 'w-inline')}</div>
        </aside>
      </div>
      <section class="w-time" aria-label="${t('시뮬레이션 시간', 'Simulation time')}">
        <div class="w-transport">
          ${tool('play', play, 'play', 'w-primary')}
          ${btn('now', t('현재 시각 이동', 'Jump to a minute'), '<b id="w-now"></b><span id="w-elapsed"></span>', 'w-now')}
          ${S.WorldSequence.transport(t)}
        </div>
        <div class="w-track" id="w-track"></div>
        <div class="w-jump">${btn('rollout-lab', t('2시간 예측 · 혈당과 심박 (P)', 'Two-hour glucose and pulse forecast (P)'), icon('chart', 17) + '<span>' + t('2시간 예측', '2 h forecast') + '</span>', 'wf-open w-roll-open', 'aria-keyshortcuts="P" aria-haspopup="dialog"')}${btn('fork', t('여기서 비교 · 상태 조건 설정 (Y)', 'Branch here · Set an action condition (Y)'), icon('fork', 17) + '<span>' + t('여기서 비교', 'Branch here') + '</span>', 'wf-open', 'aria-keyshortcuts="Y" aria-haspopup="dialog"')}${tool('previous', t('10분 전', 'Back 10 min'), 'back')}${tool('next', t('10분 후', 'Forward 10 min'), 'forward')}${tool('time', t('시작 시각 설정', 'Start time'), 'clock')}</div>
      </section>
      <nav class="w-mobile-tabs" aria-label="${t('작업 도구', 'Controls')}">${inputTab}${environmentTab}${layersTab}${resultsTab}${tool('fold', t('패널 크기 전환', 'Resize panel'), 'up')}</nav>
      <footer class="w-foot">
        <span id="w-safety"></span>
        <span>BodyParts3D · © The Database Center for Life Science · CC BY 4.0</span>
      </footer>
      <dialog id="w-dialog" aria-labelledby="w-title"></dialog>
      <div id="w-toast" role="status" hidden></div>
    `;
  }

  function series(points, x, y, backward = false, step = false) {
    const segments = [];
    let a, b, c;
    for (let j = 0; j < points.length; j++) {
      const k = backward ? points.length - 1 - j : j;
      c = +y(points[k]).toFixed(2);
      if (j > 1 && a === b && b === c) segments.pop();
      if (step && j > 0 && b !== c) {
        // Workload changes at the start of a minute. Cadence is the
        // average of the minute that has just ended.
        const previous = backward !== (step === 'ending');
        segments.push(+x(previous ? k + (backward ? 1 : -1) : k).toFixed(2) + ',' + (previous ? c : b));
      }
      segments.push(+x(k).toFixed(2) + ',' + c);
      a = b;
      b = c;
    }
    return segments.join(' ');
  }
  function extent(values, minimum = 1) {
    let lo = Math.min(...values),
      hi = Math.max(...values);
    const gap = Math.max(hi - lo, minimum);
    const mid = (hi + lo) / 2;
    return [mid - gap * 0.61, mid + gap * 0.61];
  }
  function spark(run, key) {
    const vals = run.data[key],
      [low, high] = extent(vals, scales[key] * 0.12);
    const count = 62,
      pts = [];
    // Preserve narrow peaks even in a full-day thumbnail.
    for (let i = 0; i < count; i++) {
      let lo = Math.floor((i * vals.length) / count),
        hi = lo;
      for (let j = lo; j < ((i + 1) * vals.length) / count && j < vals.length; j++) {
        if (vals[j] > vals[hi]) hi = j;
        if (vals[j] < vals[lo]) lo = j;
      }
      for (const k of [Math.min(lo, hi), Math.max(lo, hi)])
        pts.push(
          +((k / run.n) * 62).toFixed(2) + ',' + (22 - ((vals[k] - low) / (high - low)) * 20).toFixed(2),
        );
    }
    return `<svg class="w-spark" aria-hidden="true" viewBox="0 0 62 24"><polyline fill="none" points="${pts.join(' ')}" stroke-width="1.65" stroke="currentColor" stroke-linejoin="round"/></svg>`;
  }
  // Order changes by time, never by comparing unrelated units. Only
  // include differences that survive the displayed metric's precision.
  function impacts(st) {
    const { effects } = st.result;
    return metrics
      .filter((k) => Number(effects[k].delta.toFixed(D.metrics[k][1])) !== 0)
      .sort((a, b) => effects[a].impact - effects[b].impact);
  }
  function deltaUnit(k) {
    return k === 'pressure' ? 'pp' : unit(k);
  }
  function brief(st) {
    const { t, name, at } = st.l,
      { effects } = st.result;
    const rows = impacts(st);
    if (!rows.length) return '';
    const primary = new Set([...st.events, ...(st.pinned || [])].map((e) => topics[e.kind]));
    const list = [...rows.filter((k) => primary.has(k)), ...rows.filter((k) => !primary.has(k))].slice(0, 2);
    list.sort((a, b) => effects[a].impact - effects[b].impact);
    return btn(
      'report',
      t('모든 변화 요약', 'View change summary'),
      `<b>${t('시간별 최대 차이', 'Largest changes')} ${icon('right', 15)}</b>` +
        list
          .map(
            (k) =>
              `<span><time>${at(st.start, effects[k].impact)}</time>${name(k)}<strong style="color:${palette[k]}">${difference(k, effects[k].delta)} ${deltaUnit(k)}</strong></span>`,
          )
          .join(''),
      'w-brief-button',
    );
  }
  function deltaCurve(result, k) {
    const { current, base, effects } = result,
      { impact, delta } = effects[k];
    const points = current.data[k].map((v, i) => v - base.data[k][i]);
    const x = (t) => 2 + (196 * t) / current.n,
      y = (v) => 19 - (14 * v) / Math.abs(delta);
    const line = series(points, x, y);
    return `<svg class="w-delta-curve" viewBox="0 0 200 38" aria-hidden="true" preserveAspectRatio="none">
       <path d="M0 19h200" stroke="#84a2ba" opacity=".45" stroke-dasharray="3 4"/>
       <polygon points="2,19 ${line} 198,19" fill="currentColor" opacity=".14"/>
       <polyline fill="none" points="${line}" stroke="currentColor" stroke-width="1.8" vector-effect="non-scaling-stroke"/>
       <path d="M${x(impact)} 1v36" stroke="currentColor" opacity=".45"/>
       <circle cx="${x(impact)}" cy="${y(delta)}" r="3.4" fill="currentColor"/>
    </svg>`;
  }
  const renalLabels = {
    filtration: ['분당 여과량', 'Filtration rate'],
    threshold: ['포도당 역치', 'Threshold'],
    trace: ['미량 배설률', 'Trace fraction'],
    background: ['기본 소변 생성', 'Basal urine flow'],
    delay: ['요관 이동 시간', 'Transit delay'],
    initial: ['초기 소변량', 'Initial volume'],
    concentration: ['초기 요당', 'Initial glucose'],
  };
  function profileChanges(st, from = st.referencePerson, to = st.person) {
    const { t, name } = st.l;
    const labels = {
      hr: t('안정 심박수', 'Resting HR'),
      glucose: t('공복 혈당', 'Fasting glucose'),
      breaths: t('안정 호흡수', 'Resting breathing rate'),
      tidal: t('안정 시 1회 호흡량', 'Resting tidal volume'),
      fitness: 'VO₂max',
    };
    const different = Object.keys(D.profile)
      .filter((k) => from[k] !== to[k])
      .map((k) => {
        const spec = D.profile[k];
        const precision = Math.abs(from[k] - to[k]) < 0.01 ? 4 : 2;
        return `${labels[k] || name(k)} ${+from[k].toFixed(precision)} → ${+to[k].toFixed(precision)} ${spec.unit}`;
      });
    if (Boolean(from.renal) !== Boolean(to.renal)) {
      const mode = (p) => (p.renal ? t('연동', 'coupled') : t('이전 방식', 'legacy'));
      different.push(t('요당 배설 ', 'Urinary loss ') + mode(from) + ' → ' + mode(to));
    }
    if (from.renal || to.renal) {
      const baseline = D.kidney(from.renal),
        current = D.kidney(to.renal);
      const amount = (n, k) => (n === undefined ? t('자동', 'auto') : n + ' ' + D.renalLimits[k].unit);
      for (const [k, label] of Object.entries(renalLabels)) {
        if (baseline[k] !== current[k])
          different.push(t(...label) + ' ' + amount(baseline[k], k) + ' → ' + amount(current[k], k));
      }
    }
    if (!!from.walkGlucose !== !!to.walkGlucose) {
      const label = (p) => (p.walkGlucose ? t('초반 반응', 'early response') : t('기본', 'standard'));
      different.push(t('식후 걷기 ', 'Meal walk ') + label(from) + ' → ' + label(to));
    }
    if (!!from.thermalSweat !== !!to.thermalSweat) {
      const label = (p) => (p.thermalSweat ? t('열수지', 'heat balance') : t('기본', 'standard'));
      different.push(t('발한량 ', 'Sweat ') + label(from) + ' → ' + label(to));
    }
    if (from.walkReading || to.walkReading) {
      const before = D.walkingOffset(from),
        after = D.walkingOffset(to);
      if (before !== after || JSON.stringify(from.walkReading) !== JSON.stringify(to.walkReading)) {
        different.push(
          t('보행 보정', 'Walk adjustment') + ' ' + before.toFixed(1) + ' → ' + after.toFixed(1) + ' bpm',
        );
      }
    }
    if (from.cycleReading || to.cycleReading) {
      const before = D.cycleOffset(from),
        after = D.cycleOffset(to);
      if (before !== after || JSON.stringify(from.cycleReading) !== JSON.stringify(to.cycleReading))
        different.push(
          t('자전거 호흡 보정', 'Cycling breaths') +
            ' ' +
            before.toFixed(1) +
            ' → ' +
            after.toFixed(1) +
            ' /min',
        );
    }
    return different.join(' · ') || t('두 설정이 같습니다.', 'Identical profile inputs.');
  }
  function report(st) {
    const { t, name, at, eventName } = st.l,
      { current, base, effects } = st.result;
    const rows = impacts(st);
    const period = at(st.start, 0) + ' – ' + at(st.start, current.n);
    const ref = st.referencePerson
      ? t('같은 일정 · A → B', 'Matched events · A → B')
      : st.pinned?.length
        ? t('고정한 기준', 'Pinned reference')
        : t('휴식 기준', 'Resting reference');
    const list = rows
      .map((k) => {
        const { impact, delta } = effects[k];
        const stamp = at(st.start, impact),
          change = difference(k, delta) + ' ' + deltaUnit(k);
        const label = stamp + ' · ' + name(k) + ' · ' + change;
        return btn(
          'report-go-' + k,
          label,
          `<time>${stamp}</time><span class="w-impact-name">${name(k)}<small>${name(S.Body.keys[metricLayer[k]])}</small></span>
        ${deltaCurve(st.result, k)}
        <span class="w-impact-value"><b>${change}</b><small>${value(k, base.data[k][impact])} → ${value(k, current.data[k][impact])}</small></span>${icon('right', 15)}`,
          'w-impact',
          `style="--tone:${palette[k]}"`,
        );
      })
      .join('');
    const matches = metrics.filter((k) => !rows.includes(k)).map(name);
    const eventAt = (e) => (e.kind === 'sleep' ? t('전날', 'Prior') : at(st.start, e.at));
    const omit = st.events
      .map((e, i) =>
        btn(
          'omit-' + i,
          eventName(e.kind) + ' · ' + eventAt(e) + ' · ' + t('제외하고 비교', 'Compare without'),
          icon(e.kind, 19) +
            `<span>${eventName(e.kind)} · ${eventAt(e)}<small>${st.l.eventLine(e)}</small></span><b>${t('제외 비교', 'Without')}</b>`,
          'w-without',
        ),
      )
      .join('');
    return `<div class="w-report-title"><b>${period}</b><span>${ref} · ${rows.length}/${metrics.length}</span></div>
      ${st.referencePerson ? `<p class="w-ab">${profileChanges(st)}</p>` : ''}
      <p>${t('각 지표가 기준과 가장 크게 달라진 시각입니다. 행을 누르면 해당 시각의 3D 변화량을 봅니다.', 'Each row shows when a metric differs most from the reference. Select it to see that moment in 3D.')}</p>
      ${
        rows.length
          ? `<div class="w-report-compare"><small>${t('시각 · 지표', 'Time · signal')}</small><small>${t('기준 → 모의', 'Reference → scenario')}</small></div>
      <div class="w-impact-list">${list}</div>`
          : ''
      }
      ${matches.length ? `<p>${t('표시 정밀도에서 동일한 지표', 'Equal at display precision')} · ${matches.join(', ')}</p>` : ''}
      ${rows.length ? `<small class="w-impact-note">${t('가로는 시간, 점선은 차이 0입니다. 각 행의 세로축은 개별 척도입니다. 색은 지표를 구별하며 위험도를 의미하지 않습니다.', 'All rows share a time axis. The dashed line is zero difference. Vertical scales are independent. Color distinguishes signals and does not indicate risk.')}</small>` : ''}
      ${
        omit
          ? `<section class="w-what-if"><h3>${t('한 조건이 없다면', 'What if you omit one event?')}</h3>
        <p>${t('현재 조건은 유지합니다. 선택한 항목만 뺀 일정을 새 비교 기준으로 사용합니다. 실행 취소로 되돌릴 수 있습니다.', 'Keep the current schedule. Replace the reference with the same schedule minus one event. Undo restores the previous comparison.')}</p>
        <div>${omit}</div></section>`
          : ''
      }`;
  }
  function heatReadout(st, full) {
    const { t } = st.l;
    const lastInterval = st.minute > 0 && ['sweat', 'sweatRate'].includes(st.metric);
    const at = st.minute - Number(lastInterval);
    const a = D.thermalAt(st.result.base, at),
      b = D.thermalAt(st.result.current, at);
    const scale = Math.max(1, a.required, a.capacity, b.required, b.capacity);
    const bar = (v, cls, label) =>
      `<div class="w-cool-bar ${cls}"><span>${label}</span><i><i style="width:${(v / scale) * 100}%"></i></i><b>${Math.round(v)} W</b></div>`;
    const pair = (r, label) => `<div class="w-heat-side">
      <div class="w-thermal-top"><b>${label}</b><span>${r.temperature}°C · ${r.humidity}% RH · ${r.wind ? t('냉각 ', 'Cooling ') : ''}${r.air} m/s</span></div>
      ${bar(r.required, 'w-demand', t('필요량', 'Needed'))}
      ${bar(r.capacity, 'w-limit', t('이론 한도', 'Limit'))}
      ${r.required > r.capacity ? `<b class="w-heat-warning">${t('한도 초과', 'Above limit')} · ${+(r.required - r.capacity).toFixed(1)} W</b>` : ''}
      </div>`;
    const runs = [st.result.base, st.result.current],
      past = (k) => runs.map((r) => Math.round(r.data[k][st.minute]));
    const mode = (r) => (r.person.thermalSweat ? t('열수지', 'Heat balance') : t('기본', 'Standard'));
    const rates = past('sweatRate'),
      amounts = past('sweat');
    if (!full)
      return (
        pair(b, lastInterval ? t('직전 1분', 'Last minute') : t('증발 냉각', 'Evaporation')) +
        `<div class="w-sweat-now"><b>${mode(runs[1])}</b><span>${rates[1]} mL/h · ${amounts[1]} mL</span></div>`
      );
    const row = (key, ko, en, unit = 'W') =>
      `<div><span>${t(ko, en)}</span>${[a, b].map((r) => `<b>${r[key].toFixed(unit === 'm²' ? 2 : 1)} ${unit}</b>`).join('')}</div>`;
    return `${lastInterval ? `<p>${t('직전 1분의 환경과 부하', 'Exposure and workload in the preceding minute')} · ${st.l.at(st.start, at)} – ${st.l.at(st.start, st.minute)}</p>` : ''}<div class="w-heat-duo">${pair(a, st.referencePerson ? t('설정 A', 'Profile A') : t('기준', 'Reference'))}${pair(b, st.referencePerson ? t('설정 B', 'Profile B') : t('현재 조건', 'Scenario'))}</div>
      <div class="w-heat-flow">
        <div><b>${t('열 교환', 'Heat exchange')}</b><span>${t('기준', 'Reference')}</span><span>${t('현재 조건', 'Scenario')}</span></div>
        ${row('area', '체표면적', 'Body surface area', 'm²')}
        ${row('metabolic', '대사율', 'Metabolic rate')}
        ${row('work', '외부 일률', 'External power')}
        ${row('generated', '열 발생량', 'Heat production')}
        ${row('dry', '건조 열 손실', 'Dry loss')}
        ${row('respiratory', '호흡 열 손실', 'Respiratory loss')}
        ${row('evaporation', '필요 증발량', 'Evaporation needed', 'g/h')}
        <div><span>${t('발한 방식', 'Sweat method')}</span>${runs.map((r) => `<b>${mode(r)}</b>`).join('')}</div>
        <div><span>${t('직전 1분 발한율', 'Last minute')}</span>${rates.map((r) => `<b>${r} mL/h</b>`).join('')}</div>
        <div><span>${t('누적 발한량', 'Total extra sweat')}</span>${amounts.map((m) => `<b>${m} mL</b>`).join('')}</div>
      </div>
      <p>${t('표시한 부하를 유지할 때의 열수지입니다. 손실이 음수면 몸이 열을 얻습니다. 피부 34°C, 얇은 운동복과 그늘을 가정합니다. 기온 입력이 없는 구간은 22°C · 50% RH · 1 m/s입니다.', 'Steady heat balance at this workload. Negative losses add heat. Assumes 34°C skin, light sportswear and shade. Without an exposure, air is 22°C at 50% RH and 1 m/s.')}</p>
      <p>${t('필요 증발량은 냉각에 필요한 물의 양입니다. 땀의 분비량이나 마셔야 할 물의 양과 다릅니다. 전신이 젖었다고 가정한 이론 한도보다 실제 증발은 더 낮을 수 있습니다.', 'Water needed for evaporation differs from sweat secreted or water to drink. Real evaporation can fall below the theoretical ceiling for fully wet skin.')}</p>`;
  }
  // Auto fits the part where the selected signal changes. Keep the
  // clinical readings on screen and the full scenario clock untouched.
  function fitMinutes(pair, key, points) {
    const { current, base } = pair;
    const { n } = current;
    if (n <= 30) return [0, n];
    let low = n,
      high = 0;
    const include = (m) => {
      low = Math.min(low, m);
      high = Math.max(high, m);
    };
    for (const data of [current.data[key], base.data[key]]) {
      let excursion = 0;
      for (const value of data) excursion = Math.max(excursion, Math.abs(value - data[0]));
      const threshold = Math.max(0.5 * 10 ** -D.metrics[key][1], 0.03 * excursion);
      for (let i = 1; i <= n; i++) if (Math.abs(data[i] - data[0]) >= threshold) include(i);
    }
    for (const p of D.readings(current, points, key)) include(p.minute);
    if (low > high) return [0, n];
    const span = high - low;
    const padding = Math.max(4, Math.ceil(span * 0.1));
    const wanted = Math.min(n, Math.max(30, Math.ceil((span + 2 * padding) / 15) * 15));
    if (wanted >= n * 0.84) return [0, n];
    const first = Math.max(0, Math.min(n - wanted, Math.floor((low + high - wanted) / 2)));
    return [first, first + wanted];
  }
  function graphRange(st) {
    const { metric: key, points, result, minute: now } = st;
    const { n } = result.current;
    const mode = st.plotMode || 'auto';
    let range = st.plot;
    if (
      !range ||
      range.key !== key ||
      range.mode !== mode ||
      range.result !== result ||
      range.points !== points
    ) {
      range = { key, mode, points, result, fit: mode === 'auto' ? fitMinutes(result, key, points) : null };
      st.plot = range;
    }
    if (st.scrubbingChart && range.bounds && now >= range.bounds[0] && now <= range.bounds[1])
      return range.bounds;
    if (range.fit) {
      // Expand to include a cursor moved from elsewhere (the global scrubber,
      // a time-specific prompt, or playback). Returning to the signal refits.
      const [a, b] = range.fit;
      range.bounds = [
        now < a ? Math.floor(now / 30) * 30 : a,
        now > b ? Math.min(n, Math.ceil(now / 30) * 30) : b,
      ];
    } else if (!range.bounds || now < range.bounds[0] || now > range.bounds[1]) {
      const width = mode === 'all' ? n : Math.min(n, Number(mode));
      const first = Math.min(n - width, Math.max(0, Math.floor(now - width / 2)));
      range.bounds = [first, first + width];
    }
    return range.bounds;
  }
  function graph(l, pair, key, points, large = false, range = [0, pair.current.n]) {
    const { t, name } = l;
    const { current, base, bands } = pair,
      { start } = current;
    const [first, last] = range,
      n = last - first;
    const segment = (arr) => arr.subarray(first, last + 1);
    const values = segment(current.data[key]),
      before = segment(base.data[key]);
    const band = { low: segment(bands[key].low), high: segment(bands[key].high) };
    const measured = D.readings(current, points, key).filter((p) => p.minute >= first && p.minute <= last);
    const [minimum, maximum] = extent(
      [...before, ...band.low, ...band.high, ...measured.map((p) => p[key])],
      scales[key] * 0.15,
    );
    const lo = key === 'water' || key === 'retained' ? minimum : Math.max(0, minimum),
      hi = maximum;
    const width = large ? 580 : 290,
      height = large ? 205 : 115;
    const x = (i) => (i / n) * width,
      y = (v) => height - ((v - lo) / (hi - lo)) * height;
    const step = key === 'stepRate' ? 'ending' : ['evap', 'ceiling', 'voided', 'bladder'].includes(key);
    const path = series(values, x, y, false, step),
      ref = series(before, x, y, false, step);
    const area = series(band.high, x, y, false, step) + ' ' + series(band.low, x, y, true, step);
    const id = large ? 'w-big-fill' : 'w-fill';
    return `<div class="w-chart ${large ? 'w-large-chart' : ''}" style="--tone:${palette[key]}" data-domain="${lo},${hi},${height}" data-key-plot="${key}" data-first="${first}" data-last="${last}">
      <div class="w-plot">
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="currentColor" stop-opacity=".22"/><stop offset="100%" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
      ${[0, 0.5, 1].map((k) => `<path d="M0 ${height * k}h${width}" stroke="#84a2ba" opacity=".22" stroke-dasharray="2 4"/>`).join('')}
      <polygon fill="url(#${id})" points="0,${height} ${path} ${width},${height}"/>
      <polygon fill="currentColor" fill-opacity=".135" points="${area}"/>
      ${large && measured.length ? `<path d="${measured.map((p) => 'M' + x(p.minute - first) + ' ' + y(p[key]) + 'V' + y(values[p.minute - first])).join(' ')}" fill="none" stroke="#badfee" opacity=".55" stroke-dasharray="2 3" vector-effect="non-scaling-stroke" />` : ''}
      <polyline stroke="#adbfcb" stroke-width="1.3" stroke-dasharray="4 4" fill="none" points="${ref}"/>
      <polyline stroke="currentColor" stroke-width="2.1" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke" points="${path}"/>
      </svg>
      ${measured.map((p) => `<i class="w-sample" title="${l.at(start, p.minute)} · ${value(key, p[key])}" style="left:${(100 * (p.minute - first)) / n}%;top:${(100 * y(p[key])) / height}%"></i>`).join('')}
      <div class="w-cross"><i></i></div>
      ${[0, 0.5, 1].map((k) => `<small class="w-tick" style="top:${100 * k}%">${value(key, hi - k * (hi - lo))}</small>`).join('')}
      <div class="w-ticks">${Array.from({ length: large ? 5 : 3 }, (_, i) => `<small>${clock(start + first + Math.round((n * i) / (large ? 4 : 2)))}</small>`).join('')}</div>
      <input type="range" class="w-scrub" min="${first}" max="${last}" step="1" aria-label="${name(key) + ' · ' + t('시간 이동', 'Time cursor')}">
      </div>
      </div>`;
  }
  function timeline(l, pair) {
    const { current } = pair,
      { n, start } = current;
    const labels = n > 720 ? 6 : n > 360 ? 4 : 6;
    const list = current.events.map((e, i) => ({ e, i })).sort((a, b) => a.e.at - b.e.at);
    const lines = [-100, -100],
      parts = [];
    for (const { e, i } of list) {
      const pos = (e.at * 100) / n;
      const row = lines[0] <= pos ? 0 : lines[1] <= pos ? 1 : 0;
      const tone = palette[topics[e.kind]];
      const label = l.at(start, e.at) + ' · ' + l.eventName(e.kind) + ' ' + l.eventLine(e);
      const size = ((e.duration || 0) * 100) / n;
      const fit = pos < 90 && lines[row] <= pos;
      if (fit) lines[row] = pos + 15;
      parts.push(
        `<button type="button" data-w="event-time-${i}" title="${label}" aria-label="${label}" style="--tone:${tone};left:${pos}%;width:${size}%;--row:${row}" class="w-event-pin"><i></i>${fit ? `<span>${l.eventName(e.kind)}</span>` : ''}</button>`,
      );
    }
    return `<div class="w-route">${parts.join('')}</div>
      <div class="w-rail"><div class="w-aperture" hidden></div><i></i></div>
      <input type="range" id="w-position" class="w-scrub" min="0" max="${n}" step="1" aria-label="${l.t('경과 시간', 'Elapsed time')}">
      <div class="w-time-labels">${Array.from({ length: labels + 1 }, (_, i) => `<span>${clock(start + Math.round((n * i) / labels))}</span>`).join('')}</div>`;
  }

  function updateCursors(scope, l, run, time) {
    scope.style.setProperty('--now', (100 * time) / run.n + '%');
    const label = l.at(run.start, time) + ' · ' + time + l.t('분', ' min');
    for (const el of scope.querySelectorAll('.w-scrub')) {
      el.value = String(time);
      el.setAttribute('aria-valuetext', label);
    }
    for (const el of scope.querySelectorAll('[data-key-plot]')) {
      const { first, last } = el.dataset;
      el.style.setProperty('--now', (100 * (time - first)) / (last - first) + '%');
      const [lo, hi] = el.dataset.domain.split(',').map(Number);
      el.style.setProperty('--cy', (100 * (hi - run.data[el.dataset.keyPlot][time])) / (hi - lo) + '%');
    }
  }
  // Published articles live beside the Pages demo. Local exports keep the
  // evidence text without offering a link that would leave the offline app.
  function research(t, topic = '') {
    if (!root.__HWM_STUDIO_CONFIG__?.publicDemo || !/^https?:$/.test(root.location?.protocol)) return '';
    const pages = {
      resolution: ['cgm-resolution.html', t('5분 보정 검증', '5-min study')],
      mealPair: ['meal-pair.html', t('혈액과 센서 검증', 'Paired study')],
      mealNext: ['meal-next.html', t('15분 보정 검증', '15-min study')],
      mealPath: ['meal-path.html', t('식후 네 시점 예측 연구', 'Second-hour study')],
      mealDay: ['meal-day.html', t('식전 하루 기록 연구','Prior-day glucose study')],
      mealHour: ['meal-hour.html', t('한 시간 뒤 재예측 연구', 'One-hour forecast study')],
      mealUpdate: ['meal-update.html', t('식후 30분 보정 연구', 'Early CGM update study')],
      fruit: ['fruit.html', t('식후 예측과 조건 비교 연구', 'Meal transfer study')],
      sensorGap: ['sensor-gap.html', t('두 기기의 차이와 시간차 연구', 'Device agreement and timing study')],
      calibration: ['calibration.html', t('센서 검증 결과와 한계', 'Sensor results and limits')],
      pace: ['pace.html', t('속도와 심박 연구', 'Pace and pulse study')],
      brain: ['brain.html', t('뇌 포도당 반응 연구', 'Brain glucose study')],
      expiration: ['expiration.html', t('날숨 연구 초안', 'Expiration paper')],
      sequence: ['sequence.html', t('좌우 운동 연구', 'Motor sequence study')],
      motor: ['motor.html', t('운동 지도와 시계열 연구', 'Movement and BOLD study')],
      appearance: ['appearance.html', t('혈당과 유입 시점 연구', 'Study of glucose and timing')],
      glycogen: ['glycogen.html', t('간 글리코겐 연구', 'Liver glycogen study')],
      liver: ['liver.html', t('간세포 위치 연구', 'Hepatocyte position study')],
      bite: ['bite.html', t('섭취 속도 연구', 'Eating rate study')],
      breakfast: ['breakfast.html', t('식후 혈당 연구', 'Glucose forecast study')],
      sitting: ['sitting.html', t('식후 걷기 연구', 'Walking breaks study')],
      pressure: ['pressure.html', t('걸음 속도와 압력중심 연구', 'Pressure path study')],
      recovery: ['recovery.html', t('보행 후 회복 연구', 'Recovery study')],
      tracer: ['tracer.html', t('혈장 표식 연구', 'Plasma tracer study')],
      visits: ['visits.html', t('실측 자료로 개인별 예측 비교', 'Compare predictions on measured visits')],
      clamp: ['clamp.html', t('요당 보정 연구', 'Excretion study')],
      trialPlasma: ['trial-plasma.html', t('개인별 혈장 농도 예측 연구', 'Forecasting individual plasma concentrations')],
      trialRecords: ['trial-records.html', t('개인 검사와 예측 오차 연구', 'Follow-up and forecast errors')],
      trialTransfer: ['trial-transfer.html', t('혈장·혈당 연구 초안', 'Plasma and glucose study')],
      trialContrast: ['trial-contrast.html', t('집단 오차 연구 초안', 'Group contrast study')],
      trialPioneer: ['trial-pioneer.html', t('52주 예측 연구 초안', '52-week study report')],
      trialFollowup: ['trial-followup.html', t('추적 검사 연구 초안', 'Follow-up report')],
      trialResponse: ['trial-response.html', t('도달률 연구 초안', 'Response rate report')],
      virtualTrials: ['virtual-trials.html', t('가상 임상 연구 초안', 'Virtual trial report')],
      plasmaRecovery: ['plasma-recovery.html', t('혈장과 배출량 연구 초안', 'Plasma and recovery report')],
      tracerPet: ['tracer-pet.html', t('PET 오차 분석 초안', 'PET error report')],
      glucoseUpdate: ['glucose-update.html', t('혈당 예측 검증 초안', 'Glucose forecast report')],
      jointPower: ['joint-power.html', t('관절 파워 연구', 'Joint power study')],
      motionForecast: ['motion-forecast.html', t('15초 예측 연구', 'Forecast study')],
      change: ['activity-change.html', t('전환 감지 연구', 'Change study')],
      rollingEffort: ['rolling-effort.html', t('연속 예측 연구', 'Rolling study')],
      effort: ['effort.html', t('근전도 예측 연구', 'EMG study')],
      stairs: ['stairs.html', t('계단 동작과 식후 실험', 'Stair study')],
      cooldown: ['cooldown.html', t('회복 보행 연구', 'Cooldown study')],
      'exercise-step': ['exercise-step.html', t('운동 반응 연구', 'Exercise study')],
      'sensor-trend': ['sensor-trend.html', t('예측 검증 연구', 'Transfer study')],
      'meal-ride': ['meal-ride.html', t('식후 운동 연구', 'Exercise after meals')],
      'cycle-breath': ['cycle-breath.html', t('운동 호흡 연구', 'Exercise study')],
      gas: ['gas.html', t('호흡교환율 연구', 'Exchange ratio study')],
      void: ['void.html', t('배출량과 시간 연구', 'Volume and duration study')],
      scapula: ['scapula.html', t('패치 연구', 'Study')],
      thermal: ['thermal.html', t('연구와 한계', 'Study')],
      oxygen: ['oxygen.html', t('연구와 한계', 'Study')],
      hand: ['hand.html', t('연구와 한계', 'Study')],
      achilles: ['achilles.html', t('연구와 한계', 'Study')],
      renal: ['renal.html', t('요당 배설률 분석 · 영문', 'Urinary glucose analysis')],
      turn: ['turn.html', t('침대 동작 연구', 'Bed movement study')],
      daytime: ['daytime.html', t('식사 시각과 혈당·인슐린 연구', 'Meal timing, glucose and insulin')],
      nocturnal: ['nocturnal.html', t('수면 맥박 연구', 'Sleep pulse study')],
      night: ['night.html', t('수면 연구와 한계', 'Sleep study and limits')],
      flow: ['flow.html', t('요속과 시간 연구', 'Flow and time study')],
      wrist: ['wrist.html', t('맥박 연구와 한계', 'Wrist study and limits')],
      outdoor: ['outdoor.html', t('예측 범위 연구', 'Forecast study')],
      pupil: ['pupil.html', t('연구', 'Study')],
      standing: ['standing.html', t('연구', 'Study')],
      duration: ['duration.html', t('직전 활동 길이 연구', 'Previous duration study')],
      destination: ['destination.html', t('직전 활동 연구 · 영문', 'Previous activity study')],
      '': ['', t('연구 초안과 한계', 'Research drafts and limits')],
    };
    const [file, title] = pages[topic];
    return `<a class="w-research-link" href="./research/${file}" target="_blank" rel="noopener noreferrer" aria-label="${title} · ${t('새 탭', 'New tab')}">${title} ${icon('arrow', 12)}</a>`;
  }
  function urineEvidence(t) {
    return `    <p>${t('소변 100 mL당 포도당 g 수가 % w/v입니다. 특정 음식의 당을 식별하거나 한 시간 뒤 개인의 요당을 예측할 수 없습니다.', '% w/v is grams of glucose per 100 mL of urine. The model cannot attribute glucose to a particular food or predict someone’s urine glucose one hour later.')}</p>
    <p>${t('정맥 포도당을 받은 입원 환자 5명의 공개 그림을 읽어 별도로 비교했습니다. 한 명씩 제외한 요당 배설률 평균 절대 오차는 두 구획 8.44, 즉시 이동 8.35, 항상 0으로 두면 5.90 mg/min이었습니다. 식후 검체 농도를 검증한 자료가 아닙니다.', 'In a separate check on published figures from 5 inpatients given IV glucose, leave-one-person-out mean absolute error for glucose excretion was 8.44 for two pools, 8.35 for instant transfer and 5.90 mg/min for zero. This cannot validate post-meal urine concentrations.')}</p>
    ${btn('urine-signal',t('섭취 4시간 뒤 소변 검사','Four-hour urine study'),icon('chart',15)+' '+t('4시간 뒤 실측과 비교','Four-hour study')+' '+icon('more',13),'w-inline')}
    ${research(t, 'renal')}`;
  }
  S.WorldView = Object.freeze({
    research,
    urineEvidence,
    icon,
    btn,
    tool,
    strings,
    clock,
    value,
    difference,
    pairedValues,
    profileChanges,
    renalLabels,
    heatReadout,
    unit,
    graph,
    graphRange,
    spark,
    brief,
    report,
    timeline,
    updateCursors,
    markup,
    metrics,
    metricLayer,
    palette,
    scales,
    topics,
  });
})(globalThis);
