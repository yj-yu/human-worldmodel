/* Scenario workspace. Input, trajectories, comparison and observed samples
 * live only in this page. The optional language pack has a separate cache.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    V = S.WorldView,
    Stage = S.WorldStage;
  const { icon, tool, btn, clock, value, difference, unit, metrics, metricLayer, palette, topics } = V;
  const query = (parent, selector) => parent.querySelector(selector);
  const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const endOf = (events) => Math.max(0, ...events.map((e) => e.at + (e.duration || 0)));
  const demo = () => [D.makeEvent('meal'), D.makeEvent('walk', 30, { amount: 5.5 })];
  const zero = () => ({
    events: [],
    pinned: null,
    referencePerson: null,
    assumed: [],
    example: null,
    shortRun: false,
    horizon: 0,
  });
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function initial(payload) {
    const defaults = D.fromPayload(payload);
    // Keep the same renal dynamics before and after adding a future void.
    defaults.person.renal = D.kidney();
    return {
      ...Stage.initial(),
      ...zero(),
      active: false,
      tab: 'entry',
      expanded: false,
      tall: false,
      minute: 45,
      metric: 'hr',
      defaults,
      person: { ...defaults.person },
      start: 480,
      points: [],
      events: demo(),
      example: 0,
      editing: -1,
      history: [],
      playing: false,
      speed: 1,
      result: null,
      step: 0,
    };
  }
  function errorText(code, l) {
    const { t } = l;
    if (Object.hasOwn(D.events, code)) {
      const spec = D.events[code];
      return l.eventName(code) + ' · ' + spec.min + '–' + spec.max + ' ' + l.eUnit(code);
    }
    const errors = {
      rule: t(
        '조건에는 수치가 필요합니다. 예 · 물 400mL 마시고 방광이 200mL 차면 소변',
        'Use a numeric condition. Try “Drink 400 mL of water, when bladder reaches 200 mL then void”.',
      ),
      ruleAction: t(
        '실행 가능한 행동이나 환경만 지정하세요. 약물·치료는 지원하지 않습니다.',
        'Use an action or exposure. Medication and treatment are unsupported.',
      ),
      ruleCount: t(
        '조건과 행동을 한 쌍씩 세미콜론으로 나눠 최대 네 쌍을 입력하세요.',
        'Separate up to four conditions and actions with semicolons.',
      ),
      ruleTime: t(
        '시작과 종료 분을 확인하고 조건 뒤에는 상대 시간을 사용하세요.',
        'Check the start and end minutes. Use relative times after a match.',
      ),
      ruleBase: t(
        '처음 일정과 조건을 한 문장에 넣을 때는 전신의 입력창을 사용하세요.',
        'Use the main prompt to enter a starting schedule with a condition.',
      ),
      ruleUnit: t(
        '조건과 단위를 확인하세요. 예 · 혈당이 95 mg/dL를 넘으면 식사 중단',
        'Check the condition and unit. Try “When glucose exceeds 95 mg/dL stop eating”.',
      ),
      ruleValue: t(
        '수치와 확인 시간을 확인하세요. 유지 시간은 0~120분입니다.',
        'Check the level and time. Hold for 0–120 minutes.',
      ),
      windSpeed: t(
        '맞바람·뒷바람은 몸 기준 0~12.5 m/s로 입력하세요. 예시 · 초속 6m 맞바람',
        'Give a headwind or tailwind relative to the body, from 0 to 12.5 m/s. Try “6 m/s headwind”.',
      ),
      mealPair: t(
        '식사 조건을 확인하세요. 예시 · 식사 비교 초코파이 2개 vs 바나나 1개',
        'Check the two schedules. Try “Compare meals 50g carbs vs 30g carbs”.',
      ),
      liquid: t(
        '이 실험에는 포도당 음료만 입력하세요. 음식이나 운동은 앞의 ‘위와 소장 학습’을 지우면 전신에서 실행됩니다.',
        'Use only glucose drinks here. Remove “Liquid order” to simulate meals or exercise in the whole-body view.',
      ),
      drinkUpdate: t(
        '0분부터 mg/dL로 입력하세요. 예시 · 혈당 관측 갱신 0분 95, 27분 151, 64분 122',
        'Give readings from minute 0 in mg/dL. Try “update glucose forecast baseline 95, 27 min 151, 64 min 122”.',
      ),
      sensor: t(
        '식사는 한 번만 입력하세요. 예시 · 식전 95, 15분 115, 30분 130 센서 예측 (mg/dL)',
        'Use one meal and readings in mg/dL. Try “CGM forecast baseline 95, 15 min 115, 30 min 130”.',
      ),
      empty: t('실행할 상황을 입력하세요.', 'Enter a scenario first.'),
      unknown: t(
        '입력에서 조건을 찾지 못했습니다. 걷기, 식사 또는 커피처럼 구체적으로 적어 보세요.',
        'No event recognized. Try walking, a meal or coffee.',
      ),
      unsupported: t(
        '이 상황은 계산 범위 밖입니다. 질환·약물·증상은 모의하지 않습니다.',
        'Outside the model scope. Diseases, medication and symptoms are unsupported.',
      ),
      walkingBP: t(
        '수축기압은 걷기만 계산합니다. 이완기압은 공개 데이터에서만 확인할 수 있습니다.',
        'Only walking systolic pressure is modeled. See public data for diastolic readings.',
      ),
      negative: t(
        '제외할 조건은 목록에서 지워 주세요. 문장에는 포함할 조건만 적어 주세요.',
        'Remove unwanted events from the list. Describe only events to include.',
      ),
      alternative: t(
        '한 번에 한 상황을 넣고 기준으로 고정한 뒤 다른 상황을 실행하세요.',
        'Run one scenario, pin it, then run the alternative.',
      ),
      portion: t(
        '예정한 섭취 시간보다 짧은 중단 시각을 입력하세요. 예를 들어 “물 400mL를 20분 동안 마시다가 5분 만에 멈춤”처럼 씁니다.',
        'The stop must fall inside a timed intake. Try “Drink 400 mL over 20 min, stop after 5 min”.',
      ),
      quantity: t(
        '수치와 단위를 확인하세요. 예를 들어 속도는 km/h, 물은 mL로 적습니다.',
        'Check each amount and unit. Use km/h for speed and mL for water.',
      ),
      humidity: t(
        '기온과 함께 상대습도를 0–100%로 입력하세요.',
        'Use a temperature and 0–100% relative humidity.',
      ),
      air: t(
        '기온과 함께 풍속을 0.1–4 m/s로 입력하세요.',
        'Include a temperature and air speed from 0.1 to 4 m/s.',
      ),
      drink: t(
        '탄수화물만 든 음료의 양을 g으로 입력하세요. 마시는 시간은 1~120분, 배출 상한은 1~4 kcal/min입니다.',
        'Enter grams for a pure carbohydrate drink. Use 1–120 min intake and 1–4 kcal/min gastric limit.',
      ),
      eating: t('식사 시간은 0–120분 사이 정수로 입력하세요.', 'Enter a whole eating time of 0–120 min.'),
      waterTime: t(
        '물을 마시는 시간은 0–240분 사이의 정수로 입력하세요.',
        'Use 0–240 whole minutes for water.',
      ),
      sip: t('마시는 시간은 0–120분 사이의 정수로 입력하세요.', 'Enter a whole drinking time of 0–120 min.'),
      direction: t('계단을 오를지, 내려갈지, 왕복할지 고르세요.', 'Choose ascent, descent or a round trip.'),
      rise: t('한 단의 높이는 정수로 90–200 mm입니다.', 'Use a whole riser height of 90–200 mm.'),
      rpm: t('실내 자전거 회전수는 50–110 rpm입니다.', 'Use 50–110 rpm on the cycle ergometer.'),
      wattsRequired: t(
        '페달 회전수와 함께 출력도 입력하세요. 예를 들어 실내 자전거 100W 80rpm입니다.',
        'Include measured power with cadence, for example 100 W at 80 rpm on an exercise bike.',
      ),
      cycleUnits: t(
        '실내 자전거는 출력(W)만, 속도로 타는 자전거는 km/h만 입력하세요.',
        'Use watts for an ergometer or km/h for cycling. Use one measure per event.',
      ),
      carbs: t(
        '음식 무게와 탄수화물 양은 다릅니다. 탄수화물 양을 g 단위로 입력하세요.',
        'Specify grams of carbohydrate. Food weight alone is insufficient.',
      ),
      pedalChannels: t(
        '페달 실험실은 무릎 각도와 외부 모멘트를 다룹니다. 50~261 W와 50~110 rpm을 입력하세요. 전신 일정은 200 W 이하에서만 가능합니다.',
        'Explore knee angle and external moment with 50–261 W and 50–110 rpm. A whole-body schedule requires up to 200 W with explicit cadence.',
      ),
      runChannels: t(
        '평지 달리기의 관절각과 수직·전후 지면 반력을 볼 수 있습니다. 속도 범위는 9~16.2km/h입니다.',
        'Explore joint angles and vertical or fore–aft ground forces for level running at 9–16.2 km/h.',
      ),
      gaitChannels: t(
        '요청한 조건과 측정 위치가 함께 기록된 자료가 없습니다. 보행로의 근전도는 오른쪽만, 트레드밀의 지면반력은 수직 방향만 지원합니다.',
        'This combination was not recorded. Walkway EMG is right-side only. Treadmill force is vertical only.',
      ),
      movement: t(
        '걷기, 달리기, 자전거, 근력 운동 중 하나를 지정하세요.',
        'Specify walking, running, cycling or resistance exercise.',
      ),
      sleepHours: t('전날 수면 시간을 지정하세요.', 'Specify hours slept the previous night.'),
      sleepLog: t(
        '수면 기록은 1~14일, 매일 0~12시간까지 지정할 수 있습니다.',
        'Use 1–14 nights and 0–12 hours per night.',
      ),
      wakeTime: t(
        '기상 후 경과 시간은 0~1439분의 정수로 입력하세요.',
        'Time awake must be a whole number from 0 to 1439 minutes.',
      ),
      sleepOverlap: t(
        '잠자는 시간에 식사·음료·운동·작업·배뇨 또는 다른 수면을 겹칠 수 없습니다.',
        'Sleep cannot overlap another sleep, meal, drink, workout, work or void.',
      ),
      sleepCount: t('전날 수면은 한 번만 지정할 수 있습니다.', 'Enter prior sleep once.'),
      overlap: t(
        '운동끼리 또는 같은 종류의 활동끼리는 시간을 겹칠 수 없습니다.',
        'Exercise bouts or events of the same type cannot overlap.',
      ),
      time: t(
        '시각을 확인하고 모든 조건을 시작 후 24시간 안에 배치하세요.',
        'Check times. All events must fit within 24 hours.',
      ),
      count: t('한 상황에 조건을 16개까지 넣을 수 있습니다.', 'Up to 16 events per scenario.'),
      duration: t(
        '활동 시간은 1–180분, 기온·스트레스는 1–480분입니다.',
        'Use 1–180 minutes for activity or 1–480 for climate, wind and stress.',
      ),
      levelCost: t(
        '평지 산소식은 경사가 0%일 때만 쓸 수 있습니다. 먼저 평지 산소식을 해제하세요.',
        'The level equation requires 0% grade. Turn off Level VO₂ first.',
      ),
      slowGrade: t('시속 2 km 미만은 평지에서만 계산합니다.', 'Walking below 2 km/h requires 0% grade.'),
      stepGoal: t(
        '평지 걷기나 달리기 1~180분에 해당하는 정수 걸음 수를 입력하세요. 시간이나 거리와 함께 지정할 수 없습니다.',
        'Use whole steps for 1–180 minutes of level walking or running. Omit distance and duration.',
      ),
      levelWalk: t('평지 걷기 속도를 시속 1.6~6.5 km로 입력하세요.', 'Use 1.6–6.5 km/h for level walking.'),
      grade: t(
        '걷기나 달리기 경사를 0–15%로 입력하세요. 예를 들어 경사 5%입니다.',
        'Use 0–15% grade for walking or running. For example, 5% incline.',
      ),
      composition: t(
        '단백질 0–120g, 지방 0–90g, 식이섬유 0–50g 범위로 입력하세요.',
        'Use 0–120 g protein, 0–90 g fat and 0–50 g fiber.',
      ),
      food: t(
        '등록된 식품과 다른 제품입니다. 영양성분을 직접 입력하세요.',
        'This food or variant is not listed. Enter its nutrient amounts.',
      ),
      foodUnit: t(
        '먹는 부분의 중량을 1–2,000 g으로 입력하세요. 상자는 포장 수량이 있는 식품에만 적용됩니다.',
        'Use an edible weight of 1–2,000 g. Boxes need a known pack size.',
      ),
      recipe: t(
        '식품 중량과 영양성분 직접 입력은 따로 사용하세요.',
        'Enter food weight or a full nutrient profile separately.',
      ),
      sugars: t(
        '당류와 식이섬유의 합은 총 탄수화물 이하여야 합니다.',
        'Sugar plus fiber cannot exceed total carbohydrate.',
      ),
      fiber: t('식이섬유는 총 탄수화물보다 적게 입력하세요.', 'Fiber must be less than total carbohydrate.'),
      gi: t('혈당지수는 35–100 사이로 설정하세요.', 'Set glycemic index between 35 and 100.'),
      long: t('한 번에 480자까지 입력할 수 있습니다.', 'Use up to 480 characters.'),
    };
    return errors[code] || t('입력을 다시 확인하세요.', 'Check the input.');
  }
  function flags(l, keys) {
    const { t } = l;
    const messages = {
      windLimit: t(
        '냉각에 쓰는 풍속만 0.1~4 m/s로 제한합니다. 운동 부담은 입력한 상대 풍속으로 계산합니다.',
        'Air speed for cooling is limited to 0.1–4 m/s. Workload uses the entered relative flow.',
      ),
      windTransfer: t(
        '바람에 따른 운동 부담 변화는 평지 걷기 5.4 km/h, 달리기 14.4 km/h에서 학습했습니다. 다른 속도와 경사에서는 추정입니다.',
        'Wind effects were fitted at level walking 5.4 km/h and running 14.4 km/h. Other speeds and grades require assumptions.',
      ),
      windRange: t(
        '방향별 산소 섭취량 차이는 외부 시험의 4·6 m/s에서 오차가 줄었고 2 m/s에서는 줄지 않았습니다.',
        'Error in the oxygen contrast fell at 4 and 6 m/s in the external study. It did not fall at 2 m/s.',
      ),
      evaporation: t(
        '일부 구간에서 필요한 냉각량이 이론상 증발 한도를 넘습니다. 심부 체온과 운동 안전성은 판단할 수 없습니다.',
        'Cooling demand exceeds the theoretical evaporation limit during part of this run. Core temperature and safety are unknown.',
      ),
      sweatCap: t(
        '일부 구간에서 모형의 발한율 상한에 도달했습니다. 환경을 바꿔도 두 추정량이 같아질 수 있습니다.',
        'The modeled sweat rate reaches its cap in some intervals. Different conditions can produce identical estimates.',
      ),
      volume: t(
        '1회 호흡량이 3 L 또는 환기량이 150 L/min을 넘었습니다. 이 모형은 큰 호흡량에서 개인의 폐 용량 한계를 반영하지 않습니다.',
        'Tidal volume exceeded 3 L or ventilation exceeded 150 L/min. The model has no individual lung capacity limit.',
      ),
      capacity: t(
        '요구 강도가 설정한 운동 능력보다 커 계산에 상한을 적용했습니다.',
        'Demand exceeded modeled exercise capacity and was capped.',
      ),
      fixedInsulinClock: t(
        '인슐린 작용의 시각 배율을 하루 종일 1로 고정했습니다. 인슐린 농도는 계속 변합니다.',
        'The time multiplier for insulin action stays at 1 all day. Insulin levels can still change.',
      ),
      sleepPulse: t(
        '수면 맥박 실험 중입니다. 잠든 동안 목표 심박수에 집단 평균 −3.48 bpm을 더합니다. 수면 압력 외 다른 생리 과정은 휴식으로 계산합니다.',
        'Sleep pulse experiment. The target shifts by a group mean of −3.48 bpm during sleep. Sleep pressure falls. Other processes assume rest.',
      ),
      timedSleep: t(
        '잠자는 동안 수면 압력만 수면에 맞춰 계산합니다. 다른 수치는 휴식 상태를 가정합니다.',
        'Only sleep pressure responds to scheduled sleep. Other signals assume rest.',
      ),
      sleep: t(
        '수면 시간이 극단적이어서 추정 오차가 큽니다.',
        'Unusual sleep duration increases uncertainty.',
      ),
      glucose: t(
        '혈당이 모형을 검토한 구간을 벗어납니다. 고혈당 실험에서 포도당 배설량은 관측 중앙값의 약 2배로 계산됐습니다.',
        'Glucose exceeds the model’s scope. At high glucose the estimated excretion rate was about twice a clamp study median.',
      ),
      bladderRange: t(
        '방광의 모의 체적이 600 mL를 넘습니다. 배뇨 시점은 자동으로 정해지지 않습니다.',
        'Modeled contents exceed 600 mL. Voids must be specified.',
      ),
      foodWater: t(
        '표시된 식품 수분을 더했습니다. 음식 속 물의 흡수 속도는 가정입니다.',
        'Includes reported food moisture. Its absorption speed is assumed.',
      ),
      mealRange: t(
        '한 끼 탄수화물이 160 g을 넘습니다. 혈당과 요당은 실험 범위 밖의 가상 계산입니다.',
        'More than 160 g carbohydrate in a meal. Glucose and urinary estimates extrapolate beyond the studied meals.',
      ),
      intake: t('누적 섭취량이 검토 범위보다 큽니다.', 'Total intake exceeds the reviewed range.'),
      waterRate: t(
        '30분 섭취량이 실험에서 비교한 범위를 넘었습니다. 계산값으로 마실 양을 결정하지 마세요.',
        'The 30 min amount exceeds the study range. Do not use these estimates to decide how much to drink.',
      ),
      fluid: t(
        '수분 차이가 큽니다. 이 모형은 전체 수분 균형을 계산하지 않습니다.',
        'Large fluid difference. Total hydration is unknown.',
      ),
      tail: t('표시된 시간 이후의 회복은 포함되지 않습니다.', 'Recovery beyond this time window is omitted.'),
      runRange: t(
        '시속 9~16.2 km 밖은 가장 가까운 경계의 달리기 자세와 걸음 빈도를 씁니다. 운동 부담은 입력 속도로 계산합니다.',
        'Outside 9–16.2 km/h, running pose and step rate use the nearer limit. Workload uses the entered speed.',
      ),
      walkRange: t(
        '평지에서 시속 3~6 km 밖은 기본 ACSM 걷기 식의 권장 속도를 벗어납니다.',
        'Outside 3–6 km/h the standard ACSM walking equation is extrapolated.',
      ),
      sustained: t(
        '지속적인 고강도 운동의 피로는 반영하지 않습니다.',
        'Fatigue from sustained high effort is omitted.',
      ),
    };
    return keys
      .map((key) => messages[key])
      .filter(Boolean)
      .join(' ');
  }
  function indicator(k) {
    return `<span class="w-read"><b data-w-read="${k}"></b><small>${unit(k)}</small></span>`;
  }
  function graphScale(st) {
    if (st.result.current.n <= 30) return '';
    const { t } = st.l;
    const button = (k, title, target) =>
      btn('zoomtime-' + k, title, target, '', `aria-pressed="${(st.plotMode || 'auto') === k}"`);
    return `<div class="w-timeview" role="group" aria-label="${t('그래프 표시 구간', 'Chart window')}">
      ${btn('zoomtime-prev', t('이전 구간으로 이동', 'Move to previous window'), icon('left', 14))}
      ${button('auto', t('변화와 측정값, 현재 시각에 맞추기', 'Fit changes, readings and current time'), t('자동', 'Fit'))}
      ${button('30', t('30분 확대', '30-minute window'), t('30분', '30 min'))}
      ${button('120', t('2시간 확대', 'Two-hour window'), t('2시간', '2 h'))}
      ${button('all', t('전체 구간', 'Show full timeline'), t('전체', 'All'))}
      ${btn('zoomtime-next', t('다음 구간으로 이동', 'Move to next window'), icon('right', 14))}
    </div>`;
  }
  function specimen(st, pair) {
    const { t, at } = st.l;
    const prior = pair.at <= st.minute;
    const fmt = (v) => (v === null ? '—' : Number(v.toPrecision(3)));
    const field = (key, v, u) => `<div><small>${key}</small><b>${fmt(v)}</b> ${u}</div>`;
    const tag = prior
      ? pair.at === st.minute
        ? t('현재 배뇨', 'Current void')
        : t('직전 배뇨', 'Last void')
      : t('다음 배뇨', 'Next void');
    if (st.pair) return S.PortionView.compareCups(st, pair, tag);
    const sample = pair.b,
      { mgDl, weightVolumePct } = sample;
    return `<button type="button" data-w="sample-time-${sample.at}" class="w-specimen-row">
      <span>${icon('void', 15)}${tag} · ${at(st.start, sample.at)}<strong>${t('모의 검체', 'Simulated')}</strong></span>
      <div class="w-specimen-grid">${field(t('배출량', 'Voided'), sample.ml, 'mL')}
        ${field(t('남은 양', 'Remaining'), sample.remaining, 'mL')}
        ${field(t('포도당', 'Glucose'), sample.mg, 'mg')}
        ${field(t('요당 농도', 'Concentration'), mgDl, 'mg/dL')}</div>
      <span>${t('배뇨 전', 'Before')} ${fmt(sample.ml + sample.remaining)} mL<strong>${weightVolumePct === null ? t('검체 없음', 'No sample') : fmt(weightVolumePct) + '% w/v'}</strong></span>
    </button>
    ${S.BodySparks.balance(st,sample.at)}
    <button type="button" class="w-trace-launch" data-w="urine-signal" data-sample="${sample.at}" aria-haspopup="dialog">
      ${icon('chart',15)} ${t('검사값과 농도 비교','Compare measured concentration')} ${icon('right',14)}</button>
    <button type="button" class="w-trace-launch" data-w="sample-trace-${sample.at}" aria-haspopup="dialog">
      ${icon('lens', 15)} ${t('검체 추적 · 사구체 3D', 'Trace sample · 3D glomerulus')} ${icon('right', 14)}</button>
    ${st.events.some(e => e.kind === 'meal' && e.at < sample.at) && st.result.current.person.renal ?
      `<div class="w-meal-paths">
        <button type="button" class="w-trace-launch w-meal-origin" data-w="sample-origin-${sample.at}" aria-haspopup="dialog"
          aria-label="${t('한 끼 추적 · 이 검체의 요당', 'Trace meal to this sample')}">
          ${icon('glucose', 14)} ${t('한 끼 추적', 'Trace meal')}</button>
        <button type="button" class="w-trace-launch" data-w="sample-tour-${sample.at}" aria-haspopup="dialog">
          ${icon('play', 14)} ${t('여정 재생', 'Play 3D')}</button>
        <button type="button" class="w-trace-launch" data-w="sample-compare-${sample.at}" aria-haspopup="dialog">
          ${icon('pair', 14)} ${t('식사량 비교', 'Meal sizes')}</button>
      </div>` : ''}`;
  }

  function graphFeature(st, big = false) {
    const { l, result, metric: k, points } = st,
      { t, name } = l;
    const { base, current, effects } = result,
      peak = effects[k].max;
    const level = st.shortRun && st.pinned?.length && st.pinned.every((e) => e.kind === 'walk' && !e.grade);
    const stopped =
      st.shortRun &&
      st.pinned?.length === 3 &&
      st.events.length === 4 &&
      st.events[3].at === 8 &&
      st.pinned.every((e, i) =>
        ['kind', 'at', 'grade', 'amount', 'duration'].every((k) => e[k] === st.events[i][k]),
      );
    const bike =
      st.shortRun && st.pinned?.length === 1 && st.pinned[0].kind === 'ergometer' && !st.pinned[0].rpm;
    const powerOnly =
      bike &&
      st.events[0]?.kind === 'ergometer' &&
      st.events[0].amount === st.pinned[0].amount &&
      st.events[0].rpm;
    const ref = st.referencePerson
      ? t('설정 A', 'Profile A')
      : level && st.pinned.length === 1 && st.events[0]?.levelCost && !st.pinned[0].levelCost
        ? 'ACSM'
        : powerOnly
          ? t('출력만', 'Power only')
          : bike
            ? st.pinned[0].amount + ' W'
            : stopped
              ? t('8분 후 정지', 'Stop at 8 min')
              : level
                ? t('평지 걷기', 'Level walk')
                : st.pinned
                  ? t('고정한 기준', 'Pinned')
                  : t('휴식 기준', 'At rest');
    const measured = points.some((p) => Object.hasOwn(p, k) && p.minute <= current.n);
    const hasWalk = [base, current].some((run) => run.events.some((e) => e.kind === 'walk'));
    const pressureNote = hasWalk
      ? t('걷기만 반영 · 검증 오차와 범위', 'Walk only · Errors and scope')
      : t('걷기가 없어 안정값만 표시합니다.', 'No walk. Showing rest only.');
    const showSample =
      !big &&
      (current.samples.length || base.samples.length) &&
      [
        'voided',
        'bladder',
        'glucoseLoss',
        'glucose',
        'diuresis',
        'water',
        'retained',
        'gut',
        'insulin',
      ].includes(k);
    return `${showSample ? '<div id="w-specimen"></div>' : ''}<div class="w-mainmetric" style="--tone:${palette[k]}">
      <div class="w-row">
        ${big ? '<strong style="color:var(--tone)">' + name(k) + '</strong>' : '<button type="button" class="w-chosen" data-w="metric-menu">' + name(k) + icon('down', 14) + '</button>'}
        ${big ? '' : tool('graph', t('그래프 확대', 'Expand chart'), 'focus')}
      </div>
      <div class="w-row w-kpi">
        ${indicator(k)}<span class="w-change" data-change="${k}"></span>
        <span class="w-base-info">${ref}<b data-base="${k}"></b></span>
      </div>
      ${V.graph(l, result, k, points, big, V.graphRange(st))}
      ${graphScale(st)}
      <div class="w-map-key"><span>${t('모의', 'Scenario')}</span><span>${ref}</span><span>${t('민감도 범위', 'Sensitivity')}</span>${measured ? `<span>${t('측정', 'Observed')}</span>` : ''}</div>
      <div class="w-row w-minmax">
        ${btn('impact', t('기준과 차이가 가장 큰 시점', 'Largest absolute change'), t('최대 차이', 'Max change') + ' <b>' + difference(k, effects[k].delta) + '</b> ' + l.at(current.start, effects[k].impact), 'w-peak')}
        ${btn('peak', t('가장 높은 시점', 'Peak value'), t('최고', 'Peak') + ' <b>' + value(k, current.data[k][peak]) + '</b> ' + l.at(base.start, peak), 'w-peak')}
      </div>
      </div>
      ${big ? '' : S.WorldOutlook.markup(l)}
      ${!big && ['hr', 'oxygen', 'breaths', 'stepRate', 'steps', 'o2Pulse', 'ventilation', 'tidal'].includes(k) ? S.LiveMotionView.trigger(t) + S.WalkReturnView.trigger(t) : ''}
      ${['hr', 'flow', 'stroke', 'ventilation', 'breaths', 'tidal', 'oxygen', 'o2Pulse'].includes(k) ? btn('body-chest', st.preset === 'chest' ? t('전신 복원', 'Reset view') : t('전신 심장과 호흡', 'Heart & breathing'), icon('lungs', 16) + '<span>' + t('호흡·심장', 'Chest') + '</span><b>' + (st.preset === 'chest' ? t('전신 복원', 'Reset view') : t('한 호흡 보기', 'One breath')) + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['hr', 'flow', 'stroke', 'pressure'].includes(k) ? btn('tilt', t('전신 기립 실험', 'Whole-body tilt'), icon('pulse',16) + '<span>' + t('기립 경사','Body tilt') + '</span><b>' + t('심장 보정','Calibrate') + '</b>' + icon('more',14), 'w-lv-open') : ''}
      ${k === 'hr' ? btn('meal-heart', t('아침 식사 후 맥박 보정', 'Breakfast pulse forecast'), icon('pulse',16) + '<span>' + t('식후 맥박', 'Meal pulse') + '</span><b>' + t('측정 보정', 'Update') + '</b>' + icon('more',14), 'w-lv-open') : ''}
      ${['glucose', 'gut', 'hr', 'stroke', 'flow'].includes(k) ? btn('pulse-open-food', t('지금 식사로 혈류 실험 열기', 'Explore blood flow after this meal'), icon('vessels',16) + '<span>' + t('식후 혈류', 'Meal flow') + '</span><b>' + t('장 · 신장', 'Gut · kidneys') + '</b>' + icon('more',14), 'w-lv-open') : ''}
      ${['glucose', 'insulin', 'gut'].includes(k) ? btn('body-digest', st.preset === 'digest' ? t('전신 복원', 'Reset view') : t('전신에서 소화와 흡수 보기', 'Digestion in the body'), icon('meal', 16) + '<span>' + (st.preset === 'digest' ? t('전신', 'Body') : t('소화·흡수', 'Digestion')) + '</span>', 'w-text-button') : ''}
      ${['bladder', 'voided', 'glucoseLoss', 'diuresis', 'retained', 'water'].includes(k) ? btn('body-tract', st.preset === 'tract' ? t('전신 복원', 'Reset view') : t('전신 비뇨기 보기', 'Urinary tract in body'), icon('group', 16) + '<span>' + t('전신 비뇨기', 'Urinary tract') + '</span><b>' + (st.preset === 'tract' ? t('전신 복원', 'Reset view') : t('용량과 배뇨', 'Filling & voiding')) + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['glucose', 'insulin', 'gut', 'bladder', 'voided', 'glucoseLoss'].includes(k) ? btn('ol-open', t('이 식사의 포도당을 전신에서 추적', 'Follow glucose from one meal'), icon('glucose',16) + '<span>' + t('식사 표식', 'Meal tracer') + '</span><b>' + t('혈액 · 소변', 'Blood · urine') + '</b>' + icon('more',14), 'w-lv-open') : ''}
      ${k === 'glucose' ? btn('brain-lab', t('표준 MRI와 뇌 포도당 반응', 'Brain MRI and glucose response'), icon('lens', 16) + '<span>' + t('뇌 MRI', 'Brain MRI') + '</span><b>' + t('포도당 반응', 'Glucose response') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['glucose', 'insulin', 'glucoseLoss'].includes(k) ? btn('plasma-lab', t('혈장 속 포도당 분자', 'Glucose molecules in plasma'), icon('lens', 16) + '<span>' + t('혈장 확대', 'Plasma') + '</span><b>' + t('혈당 · 분자 수', 'Glucose · count') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['glucose', 'insulin', 'gut'].includes(k) ? btn('hv-open', t('간소엽의 단백질 분포와 글리코겐 변화', 'Liver proteins and glycogen changes'), icon('lens', 16) + '<span>' + t('간소엽', 'Liver') + '</span><b>' + t('간세포 · 당 저장', 'Cells · Glycogen') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['glucose', 'bladder', 'voided', 'glucoseLoss'].includes(k) ? btn('tu-open', t('근위세뇨관과 포도당 재흡수', 'Proximal tubule and glucose return'), icon('lens', 16) + '<span>' + t('세뇨관', 'Renal tubule') + '</span><b>' + t('재흡수 · SGLT2', 'SGLT2') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['glucose', 'insulin', 'gut', 'bladder', 'voided', 'glucoseLoss'].includes(k) ? btn('pathway-lab', t('포도당의 이동 (F)', 'Glucose pathways (F)'), icon('pulse', 16) + '<span>' + t('포도당 경로', 'Glucose pathways') + '</span><b>' + t('식사 → 요당', 'Meal → urine') + '</b>' + icon('more', 14), 'w-lv-open w-path-open') : ''}
      ${['flow', 'glucose', 'glucoseLoss'].includes(k) ? btn('exposure',t('약물 분포와 상호작용 실험','Drug distribution and interaction lab'),icon('vessels',16)+'<span>'+t('약물 분포','Drug distribution')+'</span>','w-inline') : ''}
      ${['flow', 'diuresis', 'glucoseLoss'].includes(k) ? btn('renal-mri', t('신동맥 MRI 재촬영 예측', 'Predict a repeat renal MRI'), icon('vessels',16) + '<span>' + t('신동맥 MRI', 'Renal MRI') + '</span>', 'w-inline') : ''}
      ${['water', 'diuresis', 'bladder', 'voided', 'glucoseLoss'].includes(k) ? btn('kidney', t('신동맥의 혈류와 여과 한계', 'Renal flow and filtration limits'), icon('vessels',16) + '<span>' + t('신장 혈류', 'Renal flow') + '</span>', 'w-inline') : ''}
      ${['glucose', 'glucoseLoss', 'bladder', 'voided'].includes(k) ? btn('urine-signal',t('혈당과 4시간 뒤 소변 검사','Plasma glucose and a urine sample four hours later'),icon('void',16)+'<span>'+t('요당 실측','Urine study')+'</span><b>HuMet</b>'+icon('more',14),'w-lv-open') : ''}
      ${['water', 'retained', 'diuresis', 'sweat', 'bladder', 'voided', 'glucoseLoss'].includes(k) ? btn('jets-lab', t('양쪽 요관의 흐름을 추적', 'Trace both ureters'), icon('water', 16) + '<span>' + t('요관과 방광','Ureter jets') + '</span><b>' + t('두 경로', 'Both sides') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['water', 'retained', 'diuresis', 'sweat'].includes(k) ? btn('water-lab', t('신장과 방광 (R)', 'Kidneys and bladder (R)'), icon('water', 16) + '<span>' + t('신장과 방광', 'Urinary tract') + '</span><b>' + t('3D 단면', '3D section') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${k === 'pressure' ? btn('sleep-lab', t('수면과 뇌파 (N)', 'Sleep and EEG (N)'), icon('sleep', 16) + '<span>' + t('수면과 뇌파', 'Sleep and EEG') + '</span><b>' + t('두피 전극', 'Scalp EEG') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['gut', 'glucose', 'insulin'].includes(k) ? btn('gastric-lab', t('위장 운동과 소화 과정 (D)', 'Digestion and gastric motion (D)'), icon('stomach', 16) + '<span>' + t('위와 소화', 'Digestion') + '</span><b>' + t('3D 절개', '3D cutaway') + '</b>' + icon('more', 14), 'w-lv-open w-gastric-link') : ''}
      ${['gut', 'glucose', 'insulin'].includes(k) ? btn('absorption-lab', t('소장 융모와 흡수 (Shift+D)', 'Intestinal villi and uptake (Shift+D)'), icon('lens', 16) + '<span>' + t('소장 융모', 'Intestinal villi') + '</span><b>' + t('흡수 비교', 'Uptake') + '</b>' + icon('more', 14), 'w-lv-open w-gastric-link') : ''}
      ${big && ['glucose', 'hr'].includes(k) ? btn('rollout-lab', t('2시간 예측 · 혈당과 심박 (P)', 'Two-hour glucose and pulse forecast (P)'), icon('fork', 16) + '<span>' + t('2시간 예측', '2 h forecast') + '</span><b>' + t('혈당 · 심박', 'Glucose · HR') + '</b>' + icon('more', 14), 'w-lv-open w-roll-open') : ''}
      ${['glucose', 'gut'].includes(k) ? btn('intake-lab', t('섭취 간격과 혈당 (Shift+F)', 'Meal spacing and glucose (Shift+F)'), icon('meal', 16) + '<span>' + t('섭취 간격', 'Meal spacing') + '</span><b>' + t('나눠 먹기 · CGM', 'Split · CGM') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${k === 'glucose' ? btn('sensor-lab', t('식후 센서 예측 (O)', 'Meal sensor forecast (O)'), icon('chart', 16) + '<span>' + t('센서 예측', 'Sensor forecast') + '</span><b>' + t('60·120분', '60 · 120 min') + '</b>' + icon('more', 14), 'w-lv-open w-meal-sensor') : ''}
      ${['glucose', 'insulin'].includes(k) ? btn('prior-lab', t('검사 기억과 두 방문 비교 (Shift+M)', 'Paired visits (Shift+M)'), icon('clock', 16) + '<span>' + t('검사 기억', 'Visit memory') + '</span><b>' + t('두 방문', 'Paired tests') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['glucose', 'insulin'].includes(k) ? btn('challenge-lab', t('혈당 곡선과 이자섬 (Shift+O)', 'Glucose curve and islet (Shift+O)'), icon('lens', 16) + '<span>' + t('이자섬 3D', '3D islet') + '</span><b>' + t('혈당 곡선', 'Glucose curve') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['glucose', 'insulin'].includes(k) ? btn('humet-lab', t('대사 학습 (Shift+I)', 'Metabolic lab (Shift+I)'), icon('ai', 16) + '<span>' + t('대사 학습', 'Metabolic lab') + '</span><b>HuMet</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${k === 'glucose' ? btn('meal-walk', t('식후 걷기 실험에서 혈당 차이와 오차 보기', 'Compare walking trials and errors'), icon('meal', 16) + '<span>' + t('식후 걷기', 'After breakfast') + '</span><b>' + t('6가지 식사', '6 comparisons') + '</b>' + icon('right', 14), 'w-lv-open w-meal-link') : ''}
      ${['breaths', 'ventilation', 'tidal', 'oxygen', 'stepRate', 'steps'].includes(k) ? btn('rhythm-lab', t('걸음과 호흡 (Shift+B)', 'Walking and breathing (Shift+B)'), icon('walk', 16) + '<span>' + t('걸음과 호흡', 'Walk & breathe') + '</span><b>Shift+B</b>' + icon('more', 14), 'w-lv-open w-lung-open') : ''}
      ${['hr', 'flow', 'stroke', 'ventilation', 'breaths', 'tidal', 'o2Pulse'].includes(k) ? btn('beats-lab', t('호흡에 따른 심박 간격 비교', 'Compare beat intervals across breaths'), icon('pulse', 16) + '<span>' + t('호흡과 박동', 'Breath & beat') + '</span><b>' + t('3D 비교', '3D pair') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['breaths', 'ventilation', 'tidal', 'oxygen'].includes(k) ? btn('tidal-lab', t('이번 호흡에 들어온 공기 추적','Trace the intake in this breath'), icon('lungs', 16) + '<span>' + t('일상 호흡', 'Tidal breath') + '</span><b>' + t('공기 추적', 'Track air') + '</b>' + icon('more', 14), 'w-lv-open w-lung-open') : ''}
      ${['glucose', 'insulin'].includes(k) ? btn('sensor-trend', t('다음 센서값과 예측 오차', 'Next sensor reading and error'), icon('glucose',16) + '<span>' + t('센서 추세', 'Sensor trend') + '</span><b>' + t('15분 뒤', 'Next 15 min') + '</b>' + icon('more',14), 'w-lv-open w-roll-open','data-day="1"') : ''}
      ${['glucose', 'insulin', 'glucoseLoss'].includes(k) ? btn('meal-ride', t('식후 운동 두 조건으로 비교', 'Compare post-meal exercise'), icon('pair', 16) + '<span>' + t('식후 운동', 'After a meal') + '</span><b>' + t('두 조건 비교', 'Compare exercise') + '</b>' + icon('more', 14), 'w-lv-open w-roll-open', 'data-day="1"') : ''}
      ${['hr','breaths','ventilation','oxygen'].includes(k) ? btn('effort', t('근전도와 2분간의 반응 예측', 'EMG and two-minute forecasts'), icon('ai', 16) + '<span>' + t('운동 전환', 'Activity switch') + '</span><b>' + t('근전도', 'EMG') + '</b>' + icon('more', 14), 'w-lv-open w-lung-open', `data-day="1" data-metric="${['oxygen', '', 'ventilation', 'breaths', 'hr'].indexOf(k)}"`) : ''}
      ${['hr', 'sbp'].includes(k) ? btn('cooldown', t('회복 보행 중 맥박과 수축기압', 'Pulse and pressure during active recovery'), icon('pulse', 16) + '<span>' + t('회복 보행', 'Active recovery') + '</span><b>' + t('50초 보정', '50 s update') + '</b>' + icon('more', 14), 'w-lv-open w-lung-open', `data-day="1" data-metric="${k}"`) : ''}
      ${['hr', 'breaths', 'ventilation', 'tidal', 'oxygen'].includes(k) ? btn('exercise-step', t('다음 2분 동안 부하에 따른 신체 변화', 'Two-minute cycling response'), icon('pulse', 16) + '<span>' + t('운동 반응', 'Power response') + '</span><b>' + t('2분 예측', 'Next 2 min') + '</b>' + icon('more', 14), 'w-lv-open w-lung-open', 'data-day="1"') : ''}
      ${['breaths', 'ventilation', 'tidal', 'oxygen'].includes(k) ? btn('cycle-breath', t('운동 호흡 보정과 실측 비교', 'Calibrate cycling breaths'), icon('ergometer', 16) + '<span>' + t('운동 호흡', 'Cycling breaths') + '</span><b>' + t('기록 보정', 'Calibrate') + '</b>' + icon('more', 14), 'w-lv-open w-lung-open') : ''}
      ${['breaths', 'ventilation', 'tidal', 'oxygen'].includes(k) ? btn('lung-lab', t('폐의 호흡 운동을 3D로 보기 (B)', '3D lung movement (B)'), icon('lungs', 16) + '<span>' + t('폐와 호흡', 'Lung movement') + '</span><b>' + t('3D 확대', '3D view') + '</b>' + icon('more', 14), 'w-lv-open w-lung-open') : ''}
      ${['hr', 'stroke', 'flow', 'o2Pulse'].includes(k) ? btn('lv-lab', t('좌심실의 박동을 3D로 보기 (H)', '3D ventricular beat (H)'), icon('pulse', 16) + '<span>' + t('좌심실 박동', 'Ventricular beat') + '</span><b>' + t('3D 단면', '3D section') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['steps', 'stepRate', 'hr', 'sbp'].includes(k) ? btn('breaks-lab', t('보행 비교 · 피부와 심박 (Z)', 'Walking · Skin and pulse (Z)'), icon('walk', 16) + '<span>' + t('보행 비교', 'Walk comparison') + '</span><b>' + t('피부 온도 · 심박', 'Skin · HR') + '</b>' + icon('more', 14), 'w-lv-open w-roll-open') : ''}
      ${k === 'hr' ? btn('wrist-lab', t('손목 3D와 단면 (Shift+J)', '3D wrist and sections (Shift+J)'), icon('hand', 16) + '<span>' + t('손목 3D', '3D wrist') + '</span><b>' + t('시계 · 단면', 'Watch · sections') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['steps', 'stepRate'].includes(k) ? btn('joint-power', t('경사 보행과 관절 파워', 'Walking and joint power'), icon('walk', 16) + '<span>' + t('경사 보행', 'Slope walking') + '</span><b>' + t('관절 파워 · 일', 'Power · work') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['steps', 'stepRate'].includes(k) ? btn('gait-lab', t('보행 주기와 근전도 (G)', 'Gait cycle and EMG (G)'), icon('walk', 16) + '<span>' + t('3D 보행 주기', '3D gait cycle') + '</span><b>' + t('근전도 · 관절각', 'EMG · angles') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['steps', 'stepRate'].includes(k) ? btn('run-lab', t('달리기 관절과 힘 (Q)', 'Running mechanics (Q)'), icon('run', 16) + '<span>' + t('달리기 예측', 'Running') + '</span><b>' + t('관절 · 반력', 'Angles · forces') + '</b>' + icon('more', 14), 'w-lv-open') : ''}
      ${['steps', 'stepRate'].includes(k) ? btn('evidence', t('평지 걷기 실측과 오차', 'Level walking data and errors'), '<span>' + t('걸음 수 실측과 오차', 'Step data & errors') + '</span><b>CADENCE</b>' + icon('more', 14), 'w-bp-note') : ''}
      ${k === 'sbp' ? btn('evidence', pressureNote, '<span>' + pressureNote + '</span><b>MAE 13.2 mmHg</b>' + icon('more', 14), 'w-bp-note') : ''}
      ${!big && ['evap', 'ceiling', 'sweat', 'sweatRate'].includes(k) && !S.ThermalView.active(st) ? btn('ht-open', t('17개 부위 체온 보기', 'See all 17 regions'), icon('heat', 15) + t('체온 3D', 'Body heat in 3D'), 'w-inline') : ''}
      ${['evap', 'ceiling', 'sweat', 'sweatRate'].includes(k) ? (big ? '<div data-thermal="full"></div>' : btn('heat-chart', t('열 균형 보기', 'Show heat balance'), '<div data-thermal="summary"></div>', 'w-thermal')) : ''}`;
  }
  function metricRow(k, st) {
    const { l, result } = st;
    return `<button type="button" class="w-metric" data-w="metric-${k}" style="--tone:${palette[k]}" aria-pressed="${st.metric === k}">
      <span class="w-key"><i></i>${l.name(k)}</span>${V.spark(result.current, k)}${indicator(k)}
      <span class="w-diff" data-change="${k}"></span>
    </button>`;
  }
  function listMarkup(st) {
    const { t } = st.l;
    return (
      `<div class="w-row w-head"><h2>${t('전신 지표', 'All metrics')}<small>${metrics.length}</small></h2>${btn('effects', t('영향 분석', 'Contributions'), icon('sliders', 14) + t('영향 분석', 'Contributions'), 'w-text-button')}</div>` +
      metrics.map((k) => metricRow(k, st)).join('')
    );
  }
  function assumption(keys, kind, l) {
    if (!keys?.length) return '';
    const { t } = l;
    const labels = {
      gi: 'GI',
      rise: t('단 높이', 'riser height'),
      direction: t('방향', 'direction'),
      amount:
        kind === 'void'
          ? t('비울 비율', 'fraction emptied')
          : kind === 'stairs' ? t('걸음 빈도', 'cadence')
          : kind === 'ergometer'
            ? t('출력', 'power')
            : D.events[kind]?.exercise && D.events[kind].unit !== 'MET'
              ? t('속도', 'speed')
              : t('강도', 'intensity'),
      portion: t('섭취량', 'amount'),
      duration: t('시간', 'duration'),
    };
    return t('추정', 'Assumed') + ' · ' + keys.map((k) => labels[k]).join(', ');
  }
  function rangeInput(id, label, spec, v, units = spec.unit) {
    // Studio baselines and parsed amounts retain their original precision.
    // Slider steps are for adjustment, not validity constraints on the number box.
    const step = ['age', 'duration', 'awake', 'gi'].includes(id) ? '1' : 'any';
    const attr = `min="${spec.min}" max="${spec.max}" value="${v}" aria-label="${label} (${units})"`;
    return `<div class="w-field-pair"><label for="w-val-${id}">${label}</label><div><input type="number" id="w-val-${id}" data-value="${id}" step="${step}" ${attr} required><span>${units}</span></div><input type="range" data-value="${id}" step="${spec.step || 1}" ${attr}></div>`;
  }
  function available(e, t) {
    return (
      t('흡수 가능 탄수화물', 'Available carbohydrate') +
      ' ' +
      Number(D.mealKinetics(e).available.toFixed(2)) +
      ' g'
    );
  }
  function recipe(e, l) {
    const { t, name } = l,
      F = S.Foods;
    const food = F.record(e.items?.at(-1)?.id ?? F.labels[0]);
    const summary = e.items ? F.total(e.items) : null;
    const rows = (e.items || [])
      .map(({ id, grams }, idx) => {
        const row = F.record(id);
        return `<div class="w-food-item"><div><b>${t(...row.name)}</b>
        <small>${grams} g · ${row.code}</small></div>
        ${tool('food-minus-' + idx, t('식품 빼기', 'Remove food') + ' · ' + t(...row.name), 'close')}</div>`;
      })
      .join('');
    const source = t('식품의약품안전처 식품영양성분 DB · 국립식량과학원', 'MFDS Food Nutrients DB · NICS');
    return `<details class="w-food" ${summary ? 'open' : ''}>
      <summary>${t('식품으로 입력', 'Choose foods')}<span>${summary ? summary.weight + ' g' : F.labels.length + t('종', ' foods')}</span></summary>
      ${rows}
      ${
        summary
          ? `<p class="w-food-total">${t('성분표 환산', 'Label estimate')} · ${summary.kcal.toLocaleString('en-US')} kcal · ${t('나트륨', 'Na')} ${summary.sodium} mg
      ${summary.missing.length ? ' <br>' + t('미기재 항목 제외', 'Missing values omitted') + ' · ' + summary.missing.map(name).join(', ') : ''}</p>`
          : ''
      }
      <div class="w-food-pick">
        <select aria-label="${t('식품 선택', 'Food')}" id="w-food-select">${F.labels.map((id) => `<option value="${id}" ${F.record(id) === food ? 'selected' : ''}>${t(...F.record(id).name)}</option>`).join('')}</select>
        <label><input type="number" id="w-food-mass" min="1" max="2000" step="0.01" value="${food.grams}" aria-label="${t('먹는 중량', 'Edible weight')} (g)"> g</label>
      </div>
      <div class="w-food-presets">${foodPresets(food, t)}</div>
      <div class="w-food-actions">${btn('food-use', t('선택한 식품으로 교체', 'Replace meal'), t('이 식품으로 교체', 'Replace meal'))}
      ${summary && e.items.length < F.limit ? btn('food-more', t('같은 식사에 식품 추가', 'Add to this meal'), '+ ' + t('함께 먹기', 'Add')) : ''}</div>
      <p>${source}. ${t('간식은 제조사 12개입 기준입니다. 한 개·한 그릇의 중량과 섭취 시간은 바꿀 수 있습니다. 영양성분을 직접 바꾸면 식품명은 해제됩니다.', 'Pack size follows the 12-piece Orion label. Portion weight and duration are editable. Editing individual nutrients detaches the label.')}</p>
    </details>`;
  }
  function foodPresets(food, t) {
    const single = t(...food.unit);
    const one = t('1' + single, '1 ' + single) + ' · ' + food.grams + ' g';
    const pack = food.box ? t('한 상자', 'Box') + ' · ' + food.grams * food.box + ' g' : '';
    return btn('food-single', one, one) + (pack ? btn('food-box', pack, pack) : '');
  }

  function ingredients(e, l) {
    const { t, name } = l;
    const keys = [...Object.keys(D.ingredients), ...Object.keys(D.mealDetails)];
    return `<details class="w-ingredients" ${keys.some((k) => e[k]) ? 'open' : ''}>
       <summary>${t('식사 구성 · 선택', 'Meal composition · optional')}</summary>
       <p>${t('당류와 식이섬유는 총 탄수화물에 포함됩니다. 당류를 더하거나 별도로 흡수시키지 않습니다. 미입력 성분은 계산에서 제외합니다.', 'Sugar and fiber are within total carbohydrate. Sugar is counted once with no separate uptake. Missing values have no effect.')}</p>
       ${keys.map((k) => rangeInput(k, name(k), D.ingredients[k] ?? D.mealDetails[k], e[k] ?? 0)).join('')}
       <output>${available(e, t)}</output>
       <p>${t('성분에 따라 흡수 속도를 달리하는 가설입니다. 공개 데이터에서 식사별로 오차가 줄거나 늘었습니다.', 'Composition changes absorption timing under a working assumption. Errors improved for some meals and worsened for others.')}</p>
     </details>`;
  }
  function mealForm(e, l) {
    const { t } = l;
    const active = !!e.drinkRate;
    return `<div class="w-cadence">
      <label><input type="checkbox" id="w-as-liquid" ${active ? 'checked' : ''}> ${t('탄수화물 음료 · 실험', 'Carb drink · experimental')}</label>
      <p>${active ? t('포도당 기준 GI 100입니다. 배출 상한은 위에서 장으로 이동하는 탄수화물의 열량입니다. 실제 배출 속도와 다를 수 있습니다.', 'GI 100. This limit is the energy passing from stomach to intestine. The actual rate can differ.') : t('선택하면 GI 100으로 바꾸고 식품 정보와 기타 성분을 제외합니다. 실행 취소로 복원할 수 있습니다.', 'Selecting this sets GI to 100 and removes foods and other nutrients. Undo restores them.')}</p>
      ${active ? rangeInput('drinkRate', t('위 배출 상한', 'Gastric limit'), D.drinkRate, e.drinkRate) : rangeInput('gi', t('혈당지수', 'Glycemic index'), { min: 35, max: 100 }, Math.round(e.gi * 100), 'GI') + ingredients(e, l)}
      </div>`;
  }
  function pedaling(e, t) {
    const flag = e.rpm !== undefined;
    return `<div class="w-cadence">
       <label><input type="checkbox" id="w-use-rpm" ${flag ? 'checked' : ''}>${t('페달 회전수 반영', 'Include cadence')}</label>
       ${flag ? rangeInput('rpm', t('회전수', 'Cadence'), D.rpm, e.rpm) : ''}
       <p>${flag ? t('출력·체중·회전수에 따른 산소 요구량입니다. 소규모 실험에 근거한 추정입니다.', 'Uses power, body mass and cadence to estimate oxygen demand. Evidence comes from a small study.') : t('출력과 체중으로 산소 요구량을 추정합니다. 회전수를 켜면 페달 동작도 볼 수 있습니다.', 'Uses the ACSM power and body mass equation. Enter cadence for 3D pedaling.')}</p>
      </div>`;
  }
  function walking(e, person, t) {
    if (e.grade)
      return `<p>${t('경사가 있으면 걸음 수를 집계하지 않습니다. 경사를 0으로 바꾸면 걸음 수로 시간을 설정할 수 있습니다.', 'Step estimates cover level walks and runs. Set grade to zero to set duration from steps.')}</p>`;
    const running = e.kind === 'run';
    const { cadence, oxygen, source, duty } = running
      ? D.levelRun(e.amount)
      : D.levelWalk(e.amount, person.height);
    const detail = running
      ? t(
          `무풍 · 시속 ${source} km 기준 · 한 발 접지 ${((120000 * duty) / cadence).toFixed(0)} ms`,
          `Still air · ${source} km/h reference · ${((120000 * duty) / cadence).toFixed(0)} ms per foot on ground`,
        )
      : t(
          `무풍 · ${person.height} cm · 키와 속도로 계산한 양발 합계`,
          `Still air · ${person.height} cm · both feet, based on height and speed`,
        );
    const gross = D.demand(e, person.mass);
    return `<div class="w-cadence w-walk">
      <div class="w-row"><strong>${Math.round(cadence * e.duration).toLocaleString('en-US')} ${t('걸음', 'steps')}</strong><span>${cadence.toFixed(1)} ${t('걸음/분', 'steps/min')}</span></div>
      <p>${detail}</p>
      <div class="w-fit-steps"><input type="number" id="w-step-goal" aria-label="${t('목표 걸음 수', 'Target steps')}" placeholder="${t('목표 걸음 수', 'Target steps')}" min="1" step="1" inputmode="numeric">${btn('apply-steps', t('걸음 수를 분 단위로 환산', 'Use nearest whole minutes'), t('시간 맞추기', 'Set time'), 'w-inline')}</div>
      ${
        running
          ? `<p>${t('평지에서 뛴 27명의 평균으로 추정합니다. 결과에서 바람을 반영합니다.', 'A group fit from 27 runners on level ground. Results also account for wind.')}</p>`
          : `<label><input type="checkbox" id="w-use-level" ${e.levelCost ? 'checked' : ''}>${t('평지 산소식 · 실험', 'Level VO₂ · experimental')}</label>
      <p>ACSM ${gross.toFixed(1)} · ${t('평지식', 'Level')} ${oxygen.toFixed(1)} mL/kg/min</p>
      <p>${t('안정된 보행의 산소 요구량입니다. 식을 바꾸면 호흡과 심박수 등의 추정치가 달라집니다. 걸음 수와 혈압은 그대로입니다.', 'Steady walking oxygen demand. Switching changes breathing and pulse estimates. Step count and blood pressure stay the same.')}</p>
      ${btn('compare-level', t('모든 평지 걷기에서 산소식 비교', 'Compare oxygen equations for all level walks'), icon('sliders', 14) + t('ACSM ↔ 평지식 비교', 'ACSM ↔ Level VO₂'), 'w-inline')}`
      }
    </div>`;
  }
  function eventFields(e, { l, start, person }) {
    const { t, eventName, eUnit } = l;
    const spec = D.events[e.kind];
    const amountLabel =
      e.kind === 'wind'
        ? t('맞바람 + / 뒷바람 −', 'Head + / Tail −')
        : e.kind === 'stairs' ? t('걸음 빈도', 'Cadence')
        : e.kind === 'ergometer'
          ? t('기계 출력', 'Mechanical power')
          : spec.exercise
            ? spec.unit === 'MET'
              ? t('강도', 'Effort')
              : t('속도', 'Speed')
            : e.kind === 'void'
              ? t('비울 비율', 'Fraction emptied')
              : eventName(e.kind);
    return `<div class="w-fields">
      ${e.kind === 'sleep' ? '' : `<label class="w-row">${t('시작 시각', 'Start time')} <span id="w-next-day">${start + e.at >= 1440 ? t('다음 날', 'Next day') : ''}</span><input type="time" id="w-event-clock" value="${clock(start + e.at)}" required></label>`}
      ${e.kind === 'meal' && !e.drinkRate ? recipe(e, l) : ''}
      ${e.kind === 'cook' ? '<small>' + t('가벼운 조리는 19~59세 기준 2.0 MET입니다. 먹고 마신 양은 따로 입력합니다.', 'Light food preparation uses 2.0 MET for adults aged 19–59. Record food and drink separately.') + '</small>' : ''}
      ${e.kind === 'dishes' ? '<small>' + t('서서 설거지하는 19~59세 성인 기준인 2.0 MET를 사용합니다. 수돗물은 섭취량에 들어가지 않습니다.', 'Standing dishwashing uses the reference 2.0 MET for ages 19–59. Running water does not count as intake.') + '</small>' : e.kind === 'wash' ? '<small>' + t('손 씻기 등 세면 활동의 표준 강도 2.0 MET를 가정합니다. 19~59세 활동 자료의 분류값입니다.', 'Assumes 2.0 MET, the reference value for grooming including hand washing, ages 19–59.') + '</small>' : e.kind === 'asleep' ? '<small>' + t('입력한 시간 동안 잠든 것으로 가정합니다. 수면 압력에 반영됩니다.', 'Assumes sleep throughout the interval and updates sleep pressure.') + '</small>' : rangeInput('amount', amountLabel, spec, Number(e.amount.toFixed(3)), eUnit(e.kind))}
      ${e.kind === 'sleep' ? rangeInput('awake', t('시작 전 깨어 있던 시간', 'Awake before start'), { min: 0, max: 1439, step: 1 }, e.awake ?? 0, t('분', 'min')) : ''}
      ${e.kind === 'sleep' ? btn('sleep-log', t('지난 수면 기록', 'Past nights'), icon('sleep', 14) + t('여러 날 수면 편집', 'Edit more nights') + icon('more', 14), 'w-log-edit') : ''}
      ${'grade' in e ? rangeInput('grade', t('오르막 경사', 'Uphill grade'), D.grade, Number(e.grade.toFixed(2))) : ''}
      ${e.drinkRate ? rangeInput('duration', t('마시는 시간', 'Drinking time'), { min: 1, max: 120, step: 1 }, e.duration, t('분', 'min')) : e.kind === 'meal' ? rangeInput('duration', t('먹는 시간', 'Eating time'), { min: 0, max: 120, step: 1 }, e.duration ?? 0, t('분', 'min')) + `<small>${t('0분은 기본 식사 곡선을 사용합니다. 시간을 정하면 그동안 나누어 먹습니다.', 'Use 0 for the default meal curve. A specified time spreads intake evenly.')}</small>` : ['coffee', 'water'].includes(e.kind) ? rangeInput('duration', t('마시는 시간', 'Drinking time'), { min: 0, max: e.kind === 'water' ? D.maxDuration('water') : 120, step: 1 }, e.duration ?? 0, t('분', 'min')) + `<small>${t('0분이면 한 번에, 나머지는 일정한 속도로 마십니다.', 'Zero models one dose. Otherwise the drink is consumed evenly.')}</small>` : e.duration ? rangeInput('duration', t('지속 시간', 'Duration'), { min: 1, max: D.maxDuration(e.kind) }, e.duration, t('분', 'min')) : ''}
      ${['walk', 'run'].includes(e.kind) ? `<div id="w-walk-fields">${walking(e, person, t)}</div>` : ''}
      ${e.kind === 'ergometer' ? pedaling(e, t) : ''}
      ${e.kind === 'stairs' ? `<label class="w-row">${t('방향', 'Direction')}<select id="w-stair-way" data-value="direction">${D.stairDirections.map((k) => `<option value="${k}" ${k === e.direction ? 'selected' : ''}>${l.stairWay(k)}</option>`).join('')}</select></label>
        ${rangeInput('rise', t('한 단 높이', 'Riser height'), D.stairRise, e.rise)}
        <small>${t('왕복은 같은 시간씩 오르고 내려간 평균입니다. 순서가 중요하면 두 구간으로 입력하세요.', 'A round trip averages equal time in each direction. Enter two bouts to specify the order.')}</small>` : ''}
      ${e.kind === 'wind' ? `<small>${t('몸에 닿는 바람입니다. 양수는 맞바람, 음수는 뒷바람입니다. 걷거나 달릴 때 운동 부담이 달라집니다. 이 시간의 냉각에는 기온 설정의 풍속 대신 이 크기를 0.1~4 m/s로 제한해 씁니다.', 'Enter airflow at the body. Positive means headwind and negative means tailwind. It changes the cost of walking and running. While active, its magnitude overrides air speed for cooling, bounded to 0.1–4 m/s.')}</small>` : ''}
      ${e.kind === 'heat' ? rangeInput('humidity', t('상대습도', 'Relative humidity'), D.climate.humidity, e.humidity ?? D.climate.humidity.value) + rangeInput('air', t('풍속', 'Air speed'), D.climate.air, e.air ?? D.climate.air.value) + `<small>${person.thermalSweat ? t('습도와 풍속을 증발 냉각과 발한량에 반영합니다.', 'Humidity and air speed affect both cooling and sweat.') : t('습도와 풍속은 증발 냉각에 반영합니다. 발한량에도 반영하려면 기준 설정에서 열수지 발한을 켜세요.', 'Humidity and air speed affect cooling. Enable heat-based sweat in Profile to include both in sweat loss.')}</small>` : ''}
      ${e.kind === 'meal' ? mealForm(e, l) : ''}
      <p class="w-invalid" role="status" hidden></p>
    </div>`;
  }
  function sampleText(st, i) {
    const { t } = st.l;
    const sample = st.collection?.samples.find((s) => s.at === st.events[i].at);
    if (!sample || sample.mgDl === null) return t('배출할 소변 없음', 'Empty bladder');
    return (
      t('모의 배출 ', 'Estimated ') +
      Number(sample.ml.toFixed(1)) +
      ' mL · ' +
      t('포도당 ', 'glucose ') +
      Number(sample.mg.toPrecision(3)) +
      ' mg · ' +
      Number(sample.mgDl.toPrecision(3)) +
      ' mg/dL'
    );
  }
  function eventRows(st) {
    const { events, assumed, editing, start, l } = st;
    const { t, eventName, eventLine, at } = l;
    const motion = (e, i) => {
      const shape = S.WorldReach.shapeOf(e);
      if (!shape && e.kind !== 'stairs' && !((['walk', 'run'].includes(e.kind) && !e.grade) || (e.kind === 'ergometer' && e.rpm)))
        return '';
      const label = shape
        ? S.WorldReach.motionName(shape, t) + ' (U)'
        : eventName(e.kind) + t(' 동작 보기 (W)', ' motion (W)');
      return btn(
        (shape ? 'reach-event-' : 'stride-event-') + i,
        at(start, e.at) + ' · ' + label,
        icon('play', 12) + '<span>3D</span>',
        'w-event-reach',
      );
    };
    const recovery = (e, i) => {
      if (!D.events[e.kind].exercise || !e.duration) return '';
      const label = t('운동 후 회복', 'Recovery');
      const live = btn(
        'mv-event-' + i, at(start, e.at) + ' · ' + eventName(e.kind) + ' · ' + t('초 단위로 재생', 'Play in seconds'),
        icon('walk', 14) + '<span>' + t('실시간 전신', 'Body in motion') + '</span>' + icon('right', 13),
        'wrt-event-open wmv-start',
      );
      return '<div class="wmv-events">' + live + btn(
        'rt-event-' + i,
        at(start, e.at) + ' · ' + eventName(e.kind) + ' · ' + label,
        icon('pulse', 14) + '<span>' + label + '</span><small>' + t('3분', '3 min') + '</small>' + icon('right', 13),
        'wrt-event-open',
      ) + '</div>';
    };
    if (!events.length)
      return `<div class="w-blank">${icon('clock', 24)}<b>${t('휴식 상태', 'Resting')}</b><p>${t('위에 상황을 쓰거나 조건을 하나씩 추가해 보세요.', 'Describe a scenario above or add individual events.')}</p></div>`;
    return events
      .map((e, i) => {
        const title = eventName(e.kind),
          defaults = assumption(assumed[i], e.kind, l);
        return `<div class="w-event" data-item="${i}" style="--tone:${palette[topics[e.kind]]}">
        <div class="w-event-summary">
          ${btn('event-time-' + i, t('시작점으로 이동', 'Go to start'), icon(e.kind, 18), 'w-event-type')}
          <button type="button" data-w="edit-${i}" class="w-event-edit" aria-expanded="${editing === i}">
            <span><strong>${title}</strong> <time>${e.kind === 'sleep' ? t('전날', 'Prior') : at(start, e.at)}</time></span>
            <span class="w-event-text">${eventLine(e)}</span>
            ${e.kind === 'void' ? `<small class="w-assumed w-void-sample">${sampleText(st, i)}</small>` : ''}
            ${defaults ? `<small class="w-assumed">${defaults}</small>` : ''}
            ${icon(editing === i ? 'up' : 'edit', 14)}
          </button>${motion(e, i)}${tool('delete-' + i, title + ' ' + t('삭제', 'remove'), 'close')}
        </div>
        ${recovery(e, i)}
        ${editing === i ? eventFields(e, st) + btn('omit-' + i, t('이 조건만 빼고 비교', 'Compare without this event'), icon('sliders', 15) + t('이 조건만 빼고 비교', 'Compare without this event'), 'w-text-button w-omit-event') : ''}</div>`;
      })
      .join('');
  }
  function reference(st) {
    const { t } = st.l;
    if (st.referencePerson)
      return `<div class="w-row"><b>${t('두 설정 · 같은 일정', 'Profiles · same schedule')}</b>${btn('profile', t('설정 B 수정', 'Edit B'), '', 'w-text-button')}</div>
    <p class="w-ab">A → B · ${V.profileChanges(st)}</p>
    <div class="w-row">${btn('swap', t('설정 맞바꾸기', 'Swap profiles'), icon('swap', 15) + t('맞바꾸기', 'Swap'), 'w-inline')}${btn('unpin', t('비교 종료', 'End comparison'), '', 'w-inline')}</div>`;
    const pinned = st.pinned;
    const summary = pinned?.map((e) => st.l.eventName(e.kind) + ' ' + st.l.eventLine(e)).join(' · ');
    return `<div class="w-row"><b>${t('비교 기준', 'Compare with')}</b>${btn('pin', pinned ? t('기준 교체', 'Replace') : t('현재 조건 고정', 'Pin current'), icon('pin', 15) + (pinned ? t('기준 교체', 'Replace') : t('현재 조건 고정', 'Pin current')), 'w-text-button')}</div>
      <p>${summary || t('같은 사람, 같은 시각에 추가 활동이나 섭취 없이 휴식', 'Rest at the same time with no logged activity or intake.')}</p>
      ${pinned ? `<div class="w-row">${btn('swap', t('현재와 기준 맞바꾸기', 'Swap scenarios'), icon('swap', 15) + t('맞바꾸기', 'Swap'), 'w-inline')}${btn('unpin', t('고정 해제', 'Unpin'), '', 'w-inline')}</div>` : ''}`;
  }

  // A view request has no numerical parameters and cannot create an event.
  // Only recognize the whole utterance or its final, explicitly linked clause.
  // Keep the rest verbatim for the same unit, timing and safety checks as Run.
  const bodyViews = [
    ['state', [], '전신|몸전체|전신상태|whole body|full body|body'],
    [
      'state',
      ['rx-open'],
      '몸의반응|몸반응|신체반응|전신반응|조건별기여량|전신변화|body response|body responses|whole body response|input contributions',
    ],
    [
      'state',
      ['ht-open'],
      '체온|전신체온|피부온도|피부와심부|심부온도|체열|열지도|체온분포|피부열지도|열화상|body temperature|skin temperature|heat map|thermal map|body heat|core temperature',
    ],
    [
      'state',
      ['ht-open', 'ht-mode-sweat'],
      '땀샘|땀구멍|땀샘단면|발한|발한량|피부단면|땀증발|땀분비|sweat gland|sweat glands|sweating|sweat map|skin section',
    ],
    [
      'state',
      ['ht-open', 'ht-mode-compare'],
      '두환경|두환경비교|기온비교|습도비교|날씨비교|환경비교|체온비교|발한비교|땀비교|compare humidity|humidity comparison|compare climates|compare environments|compare sweat',
    ],
    ['state', ['ht-open', 'ht-mode-patch'], '발한실험|땀패치|땀샘실험|땀샘실측|sweat patch|sweat study'],
    [
      'state',
      ['ht-open', 'ht-mode-fan'],
      '목선풍기|선풍기효과|목뒤로바람|목에바람|목냉각|neck fan|neck cooling|fan effect',
    ],
    [
      'state',
      ['ht-open', 'ht-mode-vessels'],
      '혈액온도|정맥온도|동맥온도|blood temperature|arterial temperature|venous temperature',
    ],
    [
      'state',
      ['ht-open', 'ht-mode-exchange'],
      '열방출|열교환|피부혈류|열손실|heat loss|skin blood flow|heat exchange',
    ],
    [
      'state',
      ['ht-open', 'ht-mode-records'],
      '피부온도실측|피부온도실험|체온실험|measured skin temperature|fan study',
    ],
    [
      'state',
      ['oxy-open'],
      '근육산소|근육산소포화도|다리근육산소|사이클근육산소|자전거근육산소|자전거젖산|운동중근육산소|운동중젖산|혈중젖산|젖산|muscle oxygen|muscle oxygenation|cycling muscles|blood lactate|leg oxygen',
    ],
    [
      'state',
      ['oxy-open', 'oxy-site-0'],
      '허벅지근육산소|허벅지산소|허벅지바깥쪽산소|외측광근산소|가쪽넓은근|vastus lateralis|thigh oxygen',
    ],
    [
      'state',
      ['oxy-open', 'oxy-site-1'],
      '넙다리두갈래근|대퇴이두근산소|허벅지뒤쪽산소|biceps femoris|hamstring oxygen',
    ],
    [
      'state',
      ['oxy-open', 'oxy-site-2'],
      '장딴지근산소|종아리근육산소|종아리산소|종아리안쪽산소|비복근산소|calf oxygen|medial gastrocnemius',
    ],
    ['state', ['oxy-open', 'oxy-site-3'], '앞정강근|정강이산소|전경골근산소|shin oxygen|tibialis anterior'],
    ['state', ['oxy-open', 'oxy-mode-blood'], '다리혈관|사이클다리혈관|leg vessels|leg blood vessels'],
    [
      'state',
      ['achilles-open'],
      '아킬레스건|오른쪽아킬레스건|종아리|종아리근육|종아리힘줄|achilles|achilles tendon|right achilles tendon|calf muscles|calf',
    ],
    [
      'state',
      ['pace-open'],
      '걷는속도별아킬레스건|보행속도별아킬레스건|아킬레스건속도비교|아킬레스건힘비교|걸음속도비교|두속도의아킬레스건|achilles speed comparison|achilles forces at two speeds|walking speed comparison',
    ],
    ['state', ['pace-open', 'pace-time'], '아킬레스건접지시간|걸음속도별접지시간|achilles contact time'],
    [
      'state',
      ['pace-open', 'pace-value-energy'],
      '아킬레스건에너지|아킬레스건탄성에너지|achilles energy|achilles elastic energy',
    ],
    ['state', ['pace-open', 'pace-value-strain'], '아킬레스건변형률|achilles strain'],
    ['state', ['achilles-open', 'achilles-mode-deep'], '가자미근|넙치근|soleus'],
    [
      'state',
      ['achilles-open', 'achilles-peak-emg'],
      '장딴지근|비복근|종아리근전도|비복근근전도|장딴지근근전도|gastrocnemius|calf emg|peak calf emg',
    ],
    [
      'state',
      ['achilles-open', 'achilles-peak-force'],
      '아킬레스건힘|아킬레스건최대힘|아킬레스건최대장력|achilles force|peak achilles force',
    ],
    [
      'state',
      ['achilles-open', 'achilles-peak-length'],
      '아킬레스건길이|아킬레스건최대길이|아킬레스건변위|achilles length|peak achilles length',
    ],
    ['chest', [], '심폐|흉곽|폐|호흡과심장|lungs|chest|heart and lungs'],
    ['chest', ['chest-heart'], '심장|heart'],
    [
      'chest',
      ['heart-four'],
      '심장단면|심장네방|심장내부|심장안|심장속|심장안쪽|사방단면|심장사방단면|heart section|heart cross section|four chambers|four chamber view|inside the heart',
    ],
    ['chest', ['heart-short'], '심장단축|심장단축면|심실단축면|심장단축단면|short axis|short axis view'],
    ['chest', ['heart-valves'], '심장판막|판막|심장판막과유두근|heart valves|valves'],
    ['chest', ['heart-casts'], '심장내강|심방과심실|heart chambers|chamber casts'],
    [
      'chest',
      ['heart-surface'],
      '심장표면|관상동맥|관상혈관|heart surface|coronary vessels|coronary arteries',
    ],
    [
      'chest',
      ['pulse-open-22'],
      '맥파|맥파전파|동맥맥파|손목맥파|왼손목맥파|왼쪽손목맥파|심장에서손목까지|pulse wave|wrist pulse|left wrist pulse|arterial pulse',
    ],
    [
      'chest',
      ['pulse-open-map'],
      '혈류분배|혈류분포|혈류량|부위별혈류|전신혈류|장기별혈류|blood flow distribution|regional blood flow|blood flow',
    ],
    ['chest', ['pulse-open-food'], '식후혈류|식사후혈류|식후순환|식후장혈류|식후심박출량|meal flow|postprandial flow|post-meal flow|blood flow after eating'],
    ['chest', ['pulse-open-map0'], '머리혈류|머리와목혈류|head blood flow'],
    ['chest', ['pulse-open-map1'], '팔혈류|양팔혈류|arm blood flow'],
    [
      'chest',
      ['pulse-open-map2'],
      '복부혈류|복부장기혈류|흉벽복부혈류|몸통혈류|abdominal blood flow|trunk blood flow',
    ],
    ['chest', ['pulse-open-map3'], '신장혈류|콩팥혈류|renal blood flow|kidney blood flow'],
    ['chest', ['pulse-open-map4'], '골반혈류|pelvic blood flow'],
    ['chest', ['pulse-open-map5'], '다리혈류|양다리혈류|하지혈류|다리혈류량|leg blood flow'],
    ['chest', ['pulse-open-29'], '복부맥파|복강동맥맥파|celiac pulse|abdominal pulse'],
    ['chest', ['pulse-open-45'], '골반맥파|왼쪽골반맥파|왼골반맥파|pelvic pulse|left pelvic pulse'],
    ['chest', ['pulse-open-51'], '오른쪽골반맥파|오른골반맥파|right pelvic pulse'],
    ['chest', ['pulse-open-44'], '다리맥파|왼쪽다리맥파|왼다리맥파|leg pulse|left leg pulse'],
    ['chest', ['pulse-open-50'], '오른쪽다리맥파|오른다리맥파|right leg pulse'],
    ['chest', ['pulse-open-8'], '오른손목맥파|오른쪽손목맥파|right wrist pulse'],
    [
      'chest',
      ['pulse-open-15'],
      '목맥파|목동맥맥파|왼쪽목맥파|왼쪽목동맥맥파|carotid pulse|left carotid pulse',
    ],
    ['chest', ['pulse-open-5'], '오른쪽목맥파|오른쪽목동맥맥파|right carotid pulse'],
    ['chest', ['pulse-open-36'], '신장맥파|신동맥맥파|왼쪽신장맥파|renal pulse|left renal pulse'],
    ['chest', ['pulse-open-38'], '오른쪽신장맥파|right renal pulse'],
    [
      'chest',
      ['pulse-open-48'],
      '발목맥파|왼발목맥파|왼쪽발목맥파|심장에서발목까지|ankle pulse|left ankle pulse',
    ],
    ['chest', ['pulse-open-54'], '오른발목맥파|오른쪽발목맥파|right ankle pulse'],
    ['chest', ['chest-airway'], '기도|기관지|airways|airway|bronchi'],
    ['chest', ['chest-in'], '들숨끝|들숨최대|end inspiration|end of inhalation'],
    ['chest', ['chest-out'], '날숨끝|end expiration|end of exhalation'],
    ['digest', [], '소화|소화기|소화관|소화와흡수|위와소장|digestion|digestive tract|gut'],
    ['digest', ['digest-wall'], '위|위장|위수축|stomach|stomach contractions'],
    [
      'digest',
      ['digest-wall', 'digest-open'],
      '위내벽|위벽|위단면|위안쪽|위점막|위속|stomach lining|inside the stomach|stomach section|stomach wall',
    ],
    ['digest', ['digest-portal'], '간문맥|문맥|portal vein'],
    ['digest', ['digest-pancreas'], '췌장|pancreas'],
    ['digest', ['digest-duct'], '췌관|췌장관|이자관|pancreatic duct'],
    ['tract', [], '비뇨|비뇨계|비뇨기|비뇨기계|요로|urinary tract|urinary system'],
    ['state', ['hand-open'], '손|손동작|손가락|오른손|오른손동작|hand|right hand|hand movement|fingers'],
    ['state', ['hand-open', 'hand-mode-bone'], '손뼈|손가락뼈|손목뼈|hand bones|finger bones'],
    [
      'state',
      ['hand-open', 'hand-mode-blood'],
      '손혈관|손의혈관|손등혈관|손가락혈관|hand vessels|hand blood vessels',
    ],
    ['state', ['hand-open', 'hand-mode-deep'], '손근육|손가락근육|손힘줄|hand muscles|hand tendons'],
    ['state', ['hand-open', 'hand-mode-skin'], '손피부|손바닥|palm|hand skin'],
    [
      'state',
      ['hand-open', 'hand-act-A1'],
      '검지굽히기|검지구부리기|검지굽혀|검지구부려|집게손가락굽혀|bend the index finger|bend my index finger|index flexion',
    ],
    [
      'state',
      ['hand-open', 'hand-act-A3'],
      '중지굽히기|중지굽혀|중지구부려|bend the middle finger|middle flexion',
    ],
    [
      'state',
      ['hand-open', 'hand-act-A5'],
      '약지굽히기|약지굽혀|약지구부려|bend the ring finger|ring flexion',
    ],
    [
      'state',
      ['hand-open', 'hand-act-A7'],
      '새끼손가락굽히기|새끼손가락굽혀|새끼손가락구부려|bend the little finger',
    ],
    ['state', ['hand-open', 'hand-act-A13'], '엄지굽히기|엄지굽혀|엄지구부려|bend the thumb|thumb flexion'],
    ['state', ['hand-open', 'hand-act-B1'], '엄지척|엄지척해|엄지올려|thumbs up|give a thumbs up'],
    [
      'state',
      ['hand-open', 'hand-act-B2'],
      '브이|브이해|브이사인|v sign|peace sign|make a peace sign|make a v sign',
    ],
    [
      'state',
      ['hand-open', 'hand-act-B5'],
      '손펴기|손펼치기|손펴|손펼쳐|손활짝펴|손가락펴|손가락벌려|open the hand|open my hand|spread fingers|spread my fingers|spread the fingers|open hand',
    ],
    [
      'state',
      ['hand-open', 'hand-act-B6'],
      '주먹|주먹쥐기|주먹쥔손|주먹쥐어|주먹쥐|주먹쥔모습|주먹쥐는동작|fist|make a fist|clench the fist|closed fist|clench my fist',
    ],
    [
      'state',
      ['hand-open', 'hand-act-B7'],
      '손가락질|검지로가리켜|point|point with the index finger|pointing',
    ],
    [
      'state',
      ['hand-open', 'hand-act-B13'],
      '손목|손목굽히기|손목굽혀|손목구부려|wrist|wrist flexion|flex the wrist|bend the wrist',
    ],
    [
      'state',
      ['hand-open', 'hand-act-B14'],
      '손목펴기|손목펴|손목젖혀|wrist extension|extend the wrist|extend my wrist',
    ],
    [
      'state',
      ['hand-open', 'hand-act-C1'],
      '물병잡기|물병잡는손|물병잡아|물병쥐어|물병쥐기|bottle grip|grasp a bottle|hold a bottle|grab a bottle',
    ],
    [
      'state',
      ['hand-open', 'hand-act-C9'],
      '펜잡기|펜쥐기|펜잡아|펜쥐어|펜잡는손|연필잡는손|글씨쓰는손|writing grip|hold a pen|pen grip',
    ],
    ['state', ['hand-open', 'hand-act-C10'], '공잡기|공잡는손|공잡아|공쥐어|hold a ball|grab a ball'],
    ['state', ['hand-open', 'hand-act-C15'], '손끝집기|손끝으로집기|손끝으로집어|집기동작|pinch|tip pinch'],
    ['tract', ['tract-kidney'], '신장|콩팥|kidney|kidneys'],
    ['state', ['readout-overview'], '요약지표|전신지표|몸지표|body readings|body overview|overview readings'],
    ['state', ['readout-metabolism'], '식후지표|식후대사|대사지표|혈당지표|소화지표|meal readings|meal signals|metabolic readings'],
    ['state', ['readout-hepatic'], '간대사지표|간저장지표|간글리코겐지표|전신간대사|식후간대사지표|hepatic readings|liver readings|liver response|glycogen readings'],
    ['state', ['readout-urine'], '배뇨지표|소변지표|비뇨지표|요당지표|콩팥지표|urinary readings|urinary signals|kidney readings'],
    ['state', ['readout-heart'], '심장지표|혈액순환지표|혈류지표|순환지표|heart readings|cardiac signals|circulation readings'],
    ['state', ['readout-breathing'], '호흡지표|폐지표|호흡수지표|breathing signals|breathing readings|lung readings'],
    ['state', ['readout-activity'], '활동지표|운동지표|보행지표|걷기지표|exercise readings|activity readings'],
    ['state', ['readout-water'], '수분지표|수분균형지표|수분수지|hydration readings|water balance readings'],
    ['state', ['readout-cooling'], '발한지표|땀지표|열지표|냉각지표|sweat readings|cooling readings'],
    ['state', ['readout-sleep'], '수면지표|커피지표|카페인지표|sleep readings|sleep signals'],
    ['state', ['mv-open','mv-duo-open','mv-split'], '두전신분할|두몸분할|전신분할비교|split both bodies|split two bodies'],
    ['state', ['mv-open','mv-split'], '전신분할|근육과골격비교|골격과근육비교|근육과뼈비교|근육뼈비교|레이어분할|보행레이어비교|split layers|split anatomy|compare muscle and bone|compare muscles and bones'],
    ['state', ['mv-open', 'mv-bp-open'], '한입식도통과|한입위까지|bite transit'],
    ['state', ['mv-open','mv-tm-open'], '먹는시간비교|식사시간비교|식사속도비교|compare meal duration'],
    ['state', ['mv-open','mv-bt-open'], '한입소화|한입몸속경로|trace digestion'],
    ['state', ['mv-open','mv-bite-open'], '한입추적|한입보기|씹는모습|one bite|chewing'],
    ['state', ['mv-open','mv-sip-open-sip'], '한모금비교|sip comparison'],
    ['state', ['mv-open','mv-sip-open-transit'], '식도통과비교|compare esophageal transit'],
    ['state', ['mv-open','mv-duo-day-open','mv-drain-tract'], '두몸의요로|두요로비교|걷기와요로|걷기요로비교|compare urinary tracts|walking and urine'],
    ['state', ['mv-open','mv-duo-day-open','mv-drain-bladder'], '두방광단면|방광단면비교|두방광비교|두몸의방광|compare bladder sections|compare bladders'],
    ['state', ['mv-open','mv-duo-day-open'], '내일정걷기비교|내일정에걷기추가|내하루걷기비교|walks in my day|my day with walking breaks'],
    ['state', ['mv-open','mv-duo-breaks-open'], '식후걷기비교|식후걷기실측비교|식후걷기|식후6시간|30분마다2분걷기|식후30분마다2분걷기|식후30분마다2분걷기실측비교|식후인슐린비교|식후혈당비교|식후걷기와앉기비교|walking breaks|post-meal walking|postmeal walking|meal breaks|compare walking breaks|walking after meals|compare post-meal walking'],
    ['state', ['mv-open','mv-duo-study-open'], '보행실측비교|전신실측비교|실측보행비교|트레드밀실측|걷기실측비교|보행연구비교|실측심박비교|compare with treadmill data|treadmill study|measured walking comparison|compare measured pulse'],
    ['state', ['mv-open','mv-duo-open'], '전신비교|두전신비교|보행비교|보행속도비교|전신속도비교|걷기비교|달리기비교|걸음비교|두몸비교|두전신|body comparison|walking comparison|compare motion|compare walking|compare speeds|compare both bodies|compare two bodies|compare walking speeds'],
    ['state', ['mv-open','mv-duo-omit'], '휴식과비교|걷지않은경우와비교|운동없이비교|쉬었을때와비교|compare with rest|compare against rest|compare to rest|without exercise'],
    ['state', ['mv-open'], '실시간전신|실시간움직임|실시간동작|전신동작|보행동작|운동동작|전신움직임|초단위재생|초단위동작|초단위전신|걷는모습|달리는모습|body in motion|live body|body motion|live motion|walk in real time|real time motion|real-time motion'],
    ['state', ['rt-open'], '회복|운동후회복|심폐회복|회복비교|운동후회복비교|심박회복|심박수회복|회복곡선|recovery|recovery curves|exercise recovery|post exercise recovery|heart rate recovery|compare recovery'],
    ['state', ['dp-open'], '깊이|깊이탐색|몸속깊이|심장깊이|전신깊이|가슴깊이|깊이별구조|body depth|depth view|heart depth|depth explorer'],
    ['state', ['dp-site-FJ3147'], '콩팥깊이|신장깊이|오른쪽콩팥깊이|오른쪽신장깊이|우측콩팥깊이|kidney depth|right kidney depth'],
    ['state', ['dp-site-FJ3149'], '방광깊이|bladder depth'],
    ['state', ['dp-site-lung-right-upper'], '폐깊이|lung depth'],
    ['state', ['dp-site-FJ2629'], '췌장깊이|이자깊이|pancreas depth'],
    ['state', ['dp-site-FJ3145'], '왼쪽콩팥깊이|왼쪽신장깊이|좌측콩팥깊이|left kidney depth'],
    ['state', ['dp-site-FJ3411'], '대동맥깊이|aorta depth|aortic depth'],
    ['state', ['dp-site-FJ1833'], '뇌깊이|뇌속깊이|brain depth'],
    ['state', ['dp-site-FJ2824'], '간깊이|간장깊이|liver depth'],
    ['state', ['dp-site-FJ2564'], '위깊이|위장깊이|stomach depth'],
    ['state', ['dp-site-FJ2616'], '소장깊이|작은창자깊이|intestinal depth|intestine depth|small intestine depth'],
    ['state', ['dp-site-FJ1512'], '위팔깊이|상완깊이|팔깊이|arm depth|upper arm depth'],
    ['state', ['dp-site-FJ1433'], '허벅지깊이|넓적다리깊이|thigh depth'],
    ['state', ['dp-site-FJ1397'], '종아리깊이|calf depth'],
    ['state', ['ol-open'], '식사표식|포도당표식|포도당추적|음식추적|식사추적|식사포도당추적|음식별요당|포도당의출처|요당출처|요당의출처|요당추적|먹은당의이동|음식표식|meal tracer|meal label|glucose tracer|trace glucose|oral tracer|meal glucose|source of urine glucose'],
    ['state', ['hv-open'], '간소엽|간확대|간조직|간미세구조|간단백질분포|간세포분포|liver lobule|liver tissue|hepatic lobule|liver proteins'],
    ['state', ['hv-open','hv-vessels'], '간혈류|간혈관|간소엽혈관|간의혈관|문맥가지|간소엽문맥|hepatic vessels|portal triad|portal branch|liver blood flow'],
    ['state', ['hv-open','hv-sinusoid'], '간굴모세혈관|굴모세혈관|간굴혈관|간미세혈관|간유동혈|sinusoid|liver sinusoid|hepatic sinusoid'],
    ['state', ['hv-open','hv-cell'], '간세포|간세포단면|간세포내부|hepatocyte|liver cell|inside the liver cell'],
    ['state', ['jets-lab'], '요관흐름|요관분출|요관제트|요관연동|양쪽요관|양쪽요관흐름|두요관|요관구|방광속분출|요관과방광|ureter flow|ureteral flow|ureter jets|ureteral jets|ureteric jets|ureter and bladder|bladder jets'],
    ['state', ['jets-tube-lab'], '요관단면|요관안쪽|요관내부|요관추적|요관파동|ureter section|ureter cutaway|inside ureter|inside the ureter|ureter tracking'],
    ['state', ['jets-compare-lab'], '몸비교|몸속비교|두몸비교|식사량비교|식사량조절|body comparison|meal comparison|meal dose comparison|two bodies'],
    ['state', ['jets-tour-lab'], '몸속여정|여정재생|몸속여행재생|한입부터검체까지|body tour|meal tour|guided body journey'],
    ['state', ['jets-body-lab'], '몸속크게|몸속확대|몸속여행|인체크게|인체탐색|식사확대|한끼확대|전신경로|body journey|inside my body|explore my body|immersive meal|explore the body'],
    ['state', ['jets-dwell-lab'], '혈중체류|혈중체류시간|혈액체류시간|체류시간|유입과배출|혈중시간|pool delay|blood residence|blood residence time|glucose residence|residence time|meal delay'],
    ['state', ['jets-journey-lab'], '몸속경로|한끼의여정|식사경로|검체의경로|한입에서검체까지|입에서방광까지|먹은뒤몸속경로|meal journey|food journey|specimen journey|mouth to bladder|from mouth to bladder|journey from mouth to bladder'],
    ['state', ['jets-map-lab'], '유입지도|식사유입지도|요당유입지도|혈중유입지도|entry map|meal entry map|blood entry map|arrival map'],
    ['state', ['jets-meal-lab'], '한끼추적|한끼의경로|분출추적|요당검체추적|검체추적|식사와요관|meal origins|meal in urine|trace meal jets|urinary glucose origin|sample origins'],
    ['state', ['jets-grid-lab'], '요관비교|요관조건비교|요관위상|요관분출비교|compare ureter jets|ureter comparison|jet timing|ureter timing'],
    ['state', ['jets-study-lab'], '검체연구|소변량예측|두번째소변|두번째검체|소변검체비교|urine volume prediction|second collection|second urine sample|collection study'],
    ['state', ['beats-lab'], '호흡과박동|호흡과박동비교|호흡과심박|호흡과심박비교|심박과호흡|숨과심박|박동간격|심박간격|심장과호흡|호흡성심박변이|breath and beat|compare breath and beat|breathing and heartbeat|heart rate and breathing|beat intervals|respiratory heart rate variability'],
    ['state', ['beats-train-lab'], '다음박동예측|다음심박예측|심박간격학습|박동예측학습|train beat model|predict next beat|predict the next beat|fit beat model'],
    ['state', ['beats-study-lab'], '다음박동검증|심박예측결과|호흡과박동연구|beat study|beat validation|breath and beat study'],
    ['state', ['tidal-lab'], '일상호흡|호흡추적|한호흡추적|들숨날숨|공기추적|공기이동|들숨과날숨|tidal breathing|tidal breath|daily breathing|follow air|breath tracking'],
    ['state', ['tidal-inside-lab'], '기도호흡|기도안쪽호흡|기도안쪽에서호흡|기관지호흡|일상호흡안쪽|기도안쪽공기추적|기도안에서공기추적|숨길안쪽|breathing inside airways|inside tidal breath|daily airway|inside tidal breathing'],
    ['state', ['tidal-tag-lab'], '공기표식|들숨표식|들숨추적|들어온공기|air tag|tagged air|tag air|inspired air'],
    ['state', ['expiration-lab'], '강제날숨|날숨실험|날숨예측|날숨과기관지|기관지기류|forced expiration|spirometry|airway flow'],
    ['state', ['expiration-inside-lab'], '기도안쪽|기관지안쪽|기관지내부|기관지내시경|inside airways|airway interior|bronchoscopy'],
    ['state', ['expiration-edit-lab'], '날숨편집|날숨입력|edit expiration'],
    ['state', ['expiration-train-lab'], '날숨학습|날숨훈련|train expiration model'],
    ['state', ['expiration-study-lab'], '날숨검증|날숨논문|expiration study'],
    ['state', ['projection-lab'], '전신투과|투과|투과보기|전신투과보기|인체투과|엑스레이|전신엑스레이|방사선투영|projection|body projection|body xray|body x-ray|xray|x-ray|synthetic xray'],
    ['state', ['projection-head-lab'], '머리투과|두부투과|두개골투과|머리엑스레이|head projection|skull projection|head x-ray'],
    ['state', ['projection-chest-lab'], '흉부투과|가슴투과|폐투과|흉부엑스레이|chest projection|chest x-ray|lung projection'],
    ['state', ['projection-abdomen-lab'], '복부투과|배투과|콩팥투과|abdominal projection|abdomen projection|kidney projection'],
    ['state', ['projection-pelvis-lab'], '골반투과|방광투과|골반엑스레이|pelvic projection|pelvis projection|bladder projection'],
    ['state', ['projection-hand-lab'], '손투과|오른손투과|손엑스레이|hand projection|hand x-ray'],
    ['state', ['projection-knees-lab'], '무릎투과|무릎엑스레이|knee projection|knee x-ray'],
    ['state', ['projection-feet-lab'], '발투과|발엑스레이|foot projection|foot x-ray'],
    ['state', ['brain-lab'], '뇌|뇌확대|뇌mri|뇌영상|뇌포도당|뇌혈당|뇌포도당변화|뇌포도당반응|뇌의포도당|뇌보기|뇌3d|brain|brain glucose|brain mri|brain atlas|occipital glucose'],
    ['state', ['brain-slice-lab'], '뇌단면|뇌mri단면|뇌단면도|뇌조직|뇌조직단면|brain slice|brain slices|brain sections|brain section'],
    ['state', ['brain-motor-lab'], 'motor map|movement map|brain motor|brain motor map|motor fmri|motor cortex|손발운동지도|동작지도|운동과제지도|운동피질|운동피질지도|운동지도|뇌운동지도|뇌동작지도|운동fmri|뇌운동반응'],
    ['state', ['brain-sequence-lab'], '좌우동작|좌우운동|좌우운동실험|손발운동|motor sequences|motor orders|motor sequence|left and right movements'],
    ['state', ['brain-sequence-edit-lab'], '좌우동작편집|좌우운동편집|edit motor sequence|edit motor order'],
    ['state', ['brain-sequence-study-lab'], '좌우운동검증|좌우차이연구|motor sequence study|motor order validation'],
    ['state', ['brain-time-lab'], '운동신호재생|운동뇌신호|운동fmri재생|뇌신호재생|운동시계열|동작별뇌신호|fmri재생|motor replay|movement replay|motor time course|fmri replay|bold replay'],
    ['state', ['brain-time-edit-lab'], '운동신호편집|운동신호실험|동작편집|동작순서실험|운동신호학습|edit motor cues|edit movements|train motor model'],
    ['state', ['brain-time-study-lab'], '운동신호검증|뇌신호검증|시계열검증|motor signal validation|motor prediction study'],
    ['state', ['brain-motor-study-lab'], 'motor validation|movement validation|motor study|운동지도검증|동작지도검증|운동피질연구|운동지도연구|운동지도비교'],
    ['state', ['brain-motor-0-lab'], 'left hand motor map|left hand fmri|left hand brain|왼손운동지도|왼손뇌지도|왼손뇌반응|왼손fmri'],
    ['state', ['brain-motor-1-lab'], 'right hand motor map|right hand fmri|right hand brain|오른손운동지도|오른손뇌지도|오른손뇌반응|오른손fmri'],
    ['state', ['brain-motor-2-lab'], 'left foot motor map|left foot fmri|left foot brain|왼발운동지도|왼발뇌지도|왼발뇌반응|왼발fmri'],
    ['state', ['brain-motor-3-lab'], 'right foot motor map|right foot fmri|right foot brain|오른발운동지도|오른발뇌지도|오른발뇌반응|오른발fmri'],
    ['state', ['brain-motor-4-lab'], 'tongue motor map|tongue fmri|tongue brain|혀운동지도|혀뇌지도|혀뇌반응|혀fmri'],
    ['state', ['brain-study-lab'], '뇌연구|뇌연구비교|뇌포도당연구|뇌포도당비교|뇌포도당연구비교|brain study|brain studies|brain glucose study|brain glucose comparison'],
    ['state', ['glut3-lab'], 'glut3|glut-3|glut3수송체|포도당수송체glut3|포도당운반체|사람glut3|글루트3|glut3확대|glut3구조|human glut3|glut3 transporter|glut3 glucose transporter'],
    ['state', ['glut3-site-lab'], 'glut3결합|glut3결합부|glut3결합자리|glut3포도당|포도당결합자리|포도당수송체결합자리|glut3 binding site|glut3 pocket|glucose binding site'],
    ['state', ['glut3-density-lab'], 'glut3전자밀도|glut3밀도지도|포도당수송체전자밀도|glut3 density|glut3 electron density'],
    ['state', ['glut3-pair-lab'], 'glut3비교|glut3구조비교|포도당수송체비교|포도당수송체구조비교|glut3 comparison|glut3 structures|compare glut3 structures'],
    ['state', ['plasma-lab'], '혈장|혈장확대|혈장포도당|혈장보기|혈장속포도당|포도당분자|혈당분자|혈액속포도당|혈장현미경|포도당개수|plasma glucose|plasma zoom|glucose molecules|glucose molecule|plasma microscope'],
    ['state', ['appearance-lab'], '유입검증|추적자비교|혈당외부검증|포도당유입검증|포도당유입비교|포도당실험비교|glucose appearance study|compare oral appearance|tracer comparison'],
    ['state', ['hv-open','hv-atoms'], '포도당원자|포도당결합|글리코겐원자|포도당전자밀도|당결합구조|글리코겐결합|전자밀도지도|글리코겐분기점|당의원자|glucose atoms|glucose bonds|glycogen atoms|glycogen bonds|electron density|glycosidic link|glycosidic bond|glucan branch|4j3w'],
    ['state', ['hv-open','hv-lens'], '간연속확대|간을연속확대|간소엽연속확대|간세포연속확대|간연속줌|간확대탐색|liver zoom|continuous liver zoom|zoom through the liver'],
    ['state', ['hv-open','hv-glycogen'], '글리코겐|글리코젠|간글리코겐|간의글리코겐|간글리코젠|간세포글리코겐|간저장량|간당저장|글리코겐저장량|간글리코겐변화|간글리코겐저장량|간에저장된당|글리코겐변화|글리코겐과립|glycogen|liver glycogen|hepatic glycogen|glycogen granules|glycogen storage'],
    ['state', ['hv-open','hv-glycogen','hv-branch'], '글리코겐사슬|글리코겐가지|글리코젠사슬|포도당사슬|glycogen chain|glycogen chains|glycogen branches|glucose chain|glucose chains|glycogen branching'],
    ['state', ['hv-open','hv-tab-meal'], '식후간유입|식후유입|간의포도당|간포도당|간대사|간흡수|liver glucose|liver metabolism|meal flux'],
    ['state', ['hv-open','hv-tab-position'], '간세포위치예측|간세포위치추정|간세포위치|liver zonation|hepatocyte position'],
    ...S.Liver.keys.map((key) => ['state', ['hv-open','hv-protein-' + key], key + '|간' + key + '|간' + key + '분포|' + key + '분포|liver ' + key + '|' + key + ' distribution']),
    ['state', ['tu-open'], '근위세뇨관|근위세관|세뇨관|포도당재흡수|세뇨관재흡수|재흡수|요당배설|콩팥의포도당재흡수|proximal tubule|tubule|renal tubule|glucose reabsorption|renal glucose'],
    ['state', ['tu-open','tu-cell'], '근위세뇨관세포|세뇨관상피|세뇨관세포|세뇨관상피세포|솔가장자리|brush border|tubule cell|proximal tubule cell|tubular epithelium'],
    ['state', ['tu-open','tu-sglt2'], 'sglt2|sglt-2|포도당수송체|신장포도당수송체|sglt2수송체|sglt2구조|glucose transporter|sglt2 transporter'],
    ['state', ['tu-open','tu-binding'], 'sglt2결합부|sglt2결합자리|sglt2 binding site|sglt2 pocket'],
    ['state', ['ga-open'], '기체교환|폐기체교환|가스교환|모세혈관|폐모세혈관|산소교환|숨한번|한번의호흡|gas exchange|lung gas exchange|capillary|capillaries|one breath'],
    ['state', ['ga-open', 'ga-transit'], '혈류추적|혈류통과|폐혈류|폐모세혈관통과|모세혈관통과|모세혈관통과시간|적혈구추적|적혈구따라가기|pulmonary transit|capillary transit|blood transit|track a red cell|track blood flow|lung blood flow'],
    ['state', ['ga-open', 'ga-sac'], '폐포|폐포관|폐포단면|폐포구조|alveoli|alveolus|alveolar duct'],
    ['state', ['ga-open', 'ga-cell'], '적혈구|적혈구모양|red blood cell|red blood cells|erythrocyte|erythrocytes'],
    ['state', ['ga-open', 'ga-cell', 'ga-profile'], '적혈구두께|적혈구단면|적혈구의두께|red cell thickness|red blood cell thickness|red cell section'],
    [
      'state',
      ['vo-open'],
      '배뇨과정|소변과정|배뇨재생|소변흐름|방광재생|방광저장과배출|요속곡선|요당구성|배출액분석|void replay|voiding|voiding replay|urine flow|uroflow|urine sample|bladder replay',
    ],
    ['tract', ['tract-bladder'], '방광|bladder'],
    ['tract', ['tract-slice'], '방광단면|방광내부|bladder section|bladder cross section|inside the bladder'],
    ['tract', ['tract-before', 'tract-bladder'], '배뇨전방광|소변보기전방광|bladder before voiding'],
    ['tract', ['tract-after', 'tract-bladder'], '배뇨후방광|소변본후방광|bladder after voiding'],
  ];
  // Hand movements are view requests. Only exact action phrases reach
  // these views. Never turn their direct objects into a food or dose.
  function handClause(clause) {
    const phrase = clause
      .replace(/ /g, '')
      .replace(/^(?:오른손으로는|오른손으로|오른손)(?=.+)/, '')
      .replace(/^(엄지|검지|중지|약지|새끼손가락|손|손목|손가락|펜|물병|공|주먹)[을를]/, '$1')
      .replace(/(?:보여)?(?:주세요|줄래|줘)$/, '');
    const view =
      bodyNames.get(phrase) ??
      bodyNames.get(clause.replace(/^please /, '').replace(/ please$/, '')) ??
      bodyNames.get(clause.replace(/^(?:please )?show(?: me)? (?:a |the )?/, '').replace(/ please$/, ''));
    return view?.steps[0] === 'hand-open' ? view : null;
  }
  const handLink = (hash) => {
    if (hash.endsWith('/body')) hash = hash.slice(0, -5);
    if (hash === '#world/hand') return 'B5';
    const m = hash.match(/^#world\/hand\/([abc]\d{1,2})$/);
    const key = m?.[1].toUpperCase();
    return key && Object.hasOwn(S.HandSignals.gestures, key) ? key : null;
  };
  const bodyNames = new Map();
  for (const [key, steps, names] of bodyViews) {
    const view = Object.freeze({ key, steps: Object.freeze(steps) });
    for (const name of names.split('|')) bodyNames.set(name, view);
  }
  // Preserve established destinations such as the deep Achilles view
  // for “soleus”. An explicit tracking verb can name that same muscle.
  const trackingNames = new Map();
  for (const [key, steps, names] of [...(S.MuscleFollow?.views() ?? []), ...(S.SoleSupport?.views() ?? [])]) {
    const view = Object.freeze({ key, steps: Object.freeze(steps) });
    for (const name of names.split('|')) {
      trackingNames.set(name, view);
      if (!bodyNames.has(name)) bodyNames.set(name, view);
    }
  }
  const knownViews = new Set([...bodyNames.values(), ...trackingNames.values()]);
  // Keep the allowed commands finite. A request for body context adds
  // the same switch to any recognised hand movement.
  const handContext = new Map();
  for (const view of [...knownViews])
    if (view.steps[0] === 'hand-open') {
      const full = Object.freeze({ key: view.key, steps: Object.freeze([...view.steps, 'hand-body']) });
      handContext.set(view, full);
      knownViews.add(full);
    }
  // Only an exact local ID or unambiguous label can add a destination.
  // The resulting steps are composed here and never use prompt text.
  const namedParts = new Map();
  function motionPart(clause) {
    const hit = S.MotionCatalog?.request(clause);
    if (!hit) return null;
    const id = (hit.dual ? 'pair-' : 'single-') + hit.key;
    if (!namedParts.has(id)) {
      const steps = ['mv-open'];
      if (hit.dual) steps.push('mv-duo-open');
      steps.push('mv-split-site-' + hit.key);
      const view = Object.freeze({ key: 'state', steps: Object.freeze(steps) });
      knownViews.add(view);
      namedParts.set(id, view);
    }
    return namedParts.get(id);
  }
  function bodyRequest(input) {
    if (typeof input !== 'string' || input.length > (S.ScenarioPrompt?.MAX_LENGTH ?? 480)) return null;
    const compare = S.JetInput?.comparison?.(input);
    if (compare?.invalid) return null;
    if (compare)
      return { text: compare.text, view: bodyNames.get('몸비교'), detail: { variant: compare.variant } };
    const jets = S.JetInput?.request(input);
    if (jets && !jets.invalid)
      return { text: jets.text, view: bodyNames.get('요관흐름'), detail: { changes: jets.changes } };
    const timing = S.BeatInput?.request(input);
    if (timing && !timing.invalid)
      return { text: timing.text, view: bodyNames.get('호흡과박동'), detail: { gain: timing.gain } };
    const breath = S.TidalInput?.request(input);
    if (breath && !breath.invalid)
      return {
        text: breath.text,
        view: bodyNames.get(breath.inside ? '기도호흡' : '공기표식'),
        detail: { tag: breath.tag },
      };
    const tempo = S.MealTempo?.request(input);
    if (tempo) return { text: tempo.text, view: bodyNames.get('먹는시간비교'), detail: { options: tempo.options } };
    const passage = S.BitePassage?.request(input);
    if (passage)
      return {
        text: passage.text,
        view: bodyNames.get('한입식도통과'),
        detail: { options: passage.options, signal: passage.signal, ordinal: passage.ordinal },
      };
    const digestion = S.BiteTrace?.request(input);
    if (digestion) return { text: digestion.text, view: bodyNames.get('한입소화'), detail: { options: digestion.options, signal: digestion.signal, ordinal: digestion.ordinal } };
    const bite = S.MotionBite?.request(input);
    if (bite) return { text: bite.text, view: bodyNames.get('한입추적'), detail: { options: bite.options, signal: bite.signal } };
    const sip = S.MotionSwallow?.request(input);
    if (sip) return {
      text: sip.text, view: bodyNames.get(sip.mode === 'sip' ? '한모금비교' : '식도통과비교'),
      detail: {options:sip.options, signal:sip.signal},
    };
    const day = S.WalkDay?.request?.(input);
    if (day) return { text: day.text, view: bodyNames.get('내일정걷기비교'), detail: { options: day.options, signal: day.signal } };
    const detail = S.MealBreaks?.request?.(input);
    if (detail) return { text: '', view: bodyNames.get('식후걷기비교'), detail };
    const line = input
      .trim()
      .replace(/[.!?。！？]+$/u, '')
      .trimEnd();
    for (const m of line.matchAll(/(?:^|[\s,，.。;!?])(?=\S)/gu)) {
      const start = m.index + m[0].length;
      if (line.length - start > 78) continue;
      const clause = line.slice(start).toLowerCase().replace(/\s+/gu, ' ');
      const ko = clause
        .replace(/ /g, '')
        .match(
          /^(?:전신에서|몸에서)?([a-z0-9가-힣-]+?)(을|를|으로|로)?(?:보여(?:줘|주세요|줄래)|보기|볼래|열어(?:줘|주세요)|확대(?:해(?:줘|주세요))?|돌아가(?:기|줘)?)$/u,
        );
      const en = clause.match(
        /^(?:please )?(?:show(?: me)?|open|view|zoom (?:in )?on|go back to) (?:(?:the|an?) )?([a-z0-9 -]+?)(?: on the body)?(?: please)?$/u,
      );
      const compare =
        /^(?:보행속도별|걷는속도별)?아킬레스건(?:의)?(?:힘|속도|하중)?(?:을|를)?비교해(?:줘|주세요)$/.test(
          clause.replace(/ /g, ''),
        ) || /^(?:please )?compare (?:the )?achilles (?:forces?|loads?)(?: at two speeds)?$/.test(clause);
      const climates =
        /^(?:전신에서|몸에서)?(?:두환경|기온|습도|날씨|환경|체온|발한|땀)(?:을|를)?비교해(?:줘|주세요)$/.test(
          clause.replace(/ /g, ''),
        ) || /^(?:please )?compare (?:the )?(?:climates|humidity|environments|sweat)(?: please)?$/.test(clause);
      const recovery =
        /^(?:운동후|심폐|심박수?)?회복(?:곡선)?(?:을|를)?비교(?:해(?:줘|주세요))?$/u.test(clause.replace(/ /g, '')) ||
        /^(?:please )?compare (?:the )?(?:(?:post[- ]exercise|exercise|heart rate) )?recovery(?: curves)?(?: please)?$/.test(clause);
      const clean = clause
        .replace(/^(?:전신|몸)(?:에서|으로|과 ?함께|과 ?같이)\s*/u, '')
        .replace(/ on the body(?: please)?$/, '');
      const together = clean !== clause;
      const name = compare ? '아킬레스건힘비교' : climates ? '두환경비교' : recovery ? '회복비교' : (ko?.[1] ?? en?.[1]);
      const short = clean.replace(/ /g, '').replace(/비교해(?:줘|주세요)$/u, '비교');
      const tour = /^(?:(?:몸속|식사|한끼)(?:여행|여정|경로)|여정)(?:을|를)?재생(?:해(?:줘|주세요)?)?$/.test(short) ||
        /^(?:please )?(?:play|start|replay) (?:the |a )?(?:guided )?(?:body|meal) (?:journey|tour)(?: please)?$/.test(clean);
      const pairedMeals = /^(?:몸속?|두몸|식사량)(?:을|를)?비교$/.test(short) ||
        /^(?:please )?compare (?:the )?(?:two bodies|meal (?:doses?|sizes?|amounts?))(?: please)?$/.test(clean);
      const direct = pairedMeals ? bodyNames.get('몸비교') : tour ? bodyNames.get('몸속여정') : bodyNames.get(short) ?? bodyNames.get(clean);
      const bare = ['jets-lab', 'jets-tube-lab', 'jets-grid-lab', 'jets-study-lab', 'jets-meal-lab', 'jets-map-lab', 'jets-journey-lab', 'jets-dwell-lab', 'jets-body-lab', 'jets-tour-lab', 'jets-compare-lab', 'beats-lab', 'beats-study-lab', 'beats-train-lab', 'tidal-lab', 'tidal-inside-lab', 'tidal-tag-lab', 'expiration-lab', 'expiration-inside-lab', 'expiration-edit-lab', 'expiration-train-lab', 'expiration-study-lab',
        'projection-lab', 'projection-head-lab', 'projection-chest-lab', 'projection-abdomen-lab', 'projection-pelvis-lab', 'projection-hand-lab', 'projection-knees-lab', 'projection-feet-lab',
        'brain-sequence-lab', 'brain-sequence-edit-lab', 'brain-sequence-study-lab',
        'brain-time-lab', 'brain-time-study-lab', 'brain-time-edit-lab',
        'brain-motor-lab', 'brain-motor-study-lab', 'brain-motor-0-lab', 'brain-motor-1-lab', 'brain-motor-2-lab', 'brain-motor-3-lab', 'brain-motor-4-lab',
        'brain-lab', 'brain-slice-lab', 'brain-study-lab', 'glut3-lab', 'glut3-site-lab', 'glut3-density-lab', 'glut3-pair-lab', 'plasma-lab', 'appearance-lab', 'ga-open', 'hv-open', 'tu-open', 'ol-open', 'rt-open', 'mv-open'].includes(direct?.steps[0]) ? direct : null;
      const tracking = clean.replace(/ /g, '').match(/^([가-힣]+?)(?:을|를)?(?:추적해|따라가)(?:줘|주세요)?$/u) ||
        clean.match(/^(?:please )?(?:follow|track) (?:the )?([a-z ]+?)(?: please)?$/);
      const follow = trackingNames.get(tracking?.[1]);
      // A terminal 로 may belong to the noun itself (경로). Try
      // the full registered name before treating it as a particle.
      const literal = ko?.[2] ? bodyNames.get(ko[1] + ko[2]) : undefined;
      const named = literal ?? bodyNames.get(name) ?? bare ?? follow ?? handClause(clean) ?? motionPart(clean);
      const view = together && handContext.has(named) ? handContext.get(named) : named;
      if (!view) continue;
      if (!start) return { text: '', view };
      const before = line.slice(0, start);
      const split = before.match(
        /(?:[,，.。;!?\n]\s*(?:(?:그리고|그다음|그 다음|(?:and )?then|and)\s+)?|\s+(?:그리고|그다음|그 다음|(?:and )?then|and)\s+)$/iu,
      );
      if (
        !split &&
        !/(?:먹고|마시고|걷고|뛰고|달리고|하고|자고|쉬고|뒤에?|후에?|시(?:\s*\d+분)?에|\d{1,2}:\d\d에?|\d+분\s*전에?|\blater|\bearlier|\b[ap]m)\s+$/u.test(
          before,
        )
      )
        continue;
      const text = (split ? before.slice(0, split.index) : before).trim();
      if (text) return { text, view };
    }
    return null;
  }
  // A time by itself moves the cursor within the current run. It never
  // becomes a new scenario or inherits a partly parsed quantity.
  function bodyMinute(text, start, minute) {
    if (!text) return minute;
    const P = S.ScenarioPrompt;
    const line = P.normalize(text).replace(/^at\s+/, '');
    const stamp = P.leadingTime(line);
    if (stamp && /^(?:에)?$/.test(line.slice(stamp.length).trim())) return (stamp.at - start + 1440) % 1440;
    const [duration] = P.durations(line);
    if (!duration || duration.start !== 0) return null;
    const tail = line.slice(duration.end).trim();
    if (/^(?:(?:뒤|이?후)에?|later)$/.test(tail)) return minute + duration.value;
    if (/^(?:전(?:에)?|earlier)$/.test(tail)) return minute - duration.value;
    return null;
  }
  function create(shell, config) {
    const st = initial(config.payload);
    const host = document.createElement('div');
    host.id = 'hwm-world';
    host.hidden = true;
    shell.appendChild(host);
    const $ = (id) => query(host, '#w-' + id);
    const action = (k) => query(host, '[data-w="' + k + '"]');
    const compact = root.matchMedia('(max-width: 940px)');
    const t = (ko, en) => st.l.t(ko, en);
    let stage,
      issued,
      outlook,
      panels,
      environment,
      toastTimer = 0,
      playTimer = 0,
      revision = 0,
      lastEdit = '',
      speech = null,
      busy = false;
    let tickAt = 0,
      carry = 0,
      updateTimer = 0;
    const pack = S.LanguagePack.create({
      hosted: !!config.languagePack,
      change: (info) => panels?.packChange(info),
    });
    function toast(text) {
      if (!st.active) return;
      const n = $('toast');
      clearTimeout(toastTimer);
      n.textContent = text;
      n.hidden = !text;
      if (text)
        toastTimer = setTimeout(
          () => {
            n.hidden = true;
          },
          compact.matches ? 2500 : 3800,
        );
    }
    function message(text) {
      $('message').textContent = text;
      $('message').hidden = !text;
    }
    function remember(group = '') {
      if (!group || lastEdit !== group) {
        const {
          events,
          assumed,
          example,
          pinned,
          referencePerson,
          start,
          person,
          minute,
          metric,
          shortRun,
          horizon,
          delta,
          focus,
          pair,
          deltaBeforePair,
        } = st;
        st.history.push(
          clone({
            events,
            assumed,
            example,
            pinned,
            referencePerson,
            start,
            person,
            minute,
            metric,
            shortRun,
            horizon,
            delta,
            focus,
            pair,
            deltaBeforePair: deltaBeforePair ?? delta,
          }),
        );
        if (st.history.length > 24) st.history.shift();
      }
      lastEdit = group;
    }
    function undo() {
      if (!st.history.length) return;
      lastEdit = '';
      const restore = st.history.pop();
      if (restore.pair) st.lens = null;
      Object.assign(st, restore);
      st.part = null;
      st.editing = -1;
      message('');
      compute();
    }
    const compactHeart = () =>
      st.studyMode &&
      compact.matches &&
      root.matchMedia(
        S.HandView.active(st) || S.MuscleOxygenView.active(st) || S.ThermalView.active(st) || S.DepthView.active(st) || S.OralView.active(st) || S.BodyResponseView.active(st) || S.LiveMotionView.active(st) || S.WalkReturnView.active(st) || S.VoidView.active(st) || S.GasView.active(st) || S.LiverView.active(st) || S.TubuleView.active(st)
          ? '(max-width:940px)'
          : '(min-height:541px) and (max-height:732px)',
      ).matches;
    function layout() {
      const mobile = compact.matches;
      host.dataset.mobile = String(mobile);
      host.dataset.tab = st.tab;
      host.dataset.expanded = String(st.expanded);
      host.dataset.tall = String(st.tall);
      for (const n of host.querySelectorAll('.w-tab'))
        n.setAttribute('aria-pressed', String(n.dataset.w === 'tab-' + st.tab));
      $('entry').hidden = st.tab === 'layers' || st.tab === 'environment';
      $('environment').hidden = st.tab !== 'environment';
      $('layers').hidden = st.tab !== 'layers';
      const fold = action('fold');
      fold.setAttribute('aria-expanded', String(st.tall));
      fold.innerHTML = icon(st.tall ? 'down' : 'up');
    }
    function tab(name) {
      st.expanded = false;
      st.tab = name;
      layout();
      if (name === 'environment') {
        play(false);
        environment?.update(true);
      }
      if (name === 'layers') {
        $('layers').innerHTML = Stage.layers(st);
        stage?.drawSection();
        values();
      }
      query(host, name === 'results' ? '.w-right' : '.w-left').scrollTop = 0;
    }
    function fitCharts() {
      const [a, b] = V.graphRange(st);
      const n = st.result.current.n;
      const mode = st.plotMode || 'auto';
      const span = $('track')?.querySelector('.w-aperture');
      if (span) {
        span.hidden = a === 0 && b === n;
        span.style.left = (100 * a) / n + '%';
        span.style.width = (100 * (b - a)) / n + '%';
      }
      for (const plot of host.querySelectorAll('[data-key-plot]')) {
        if (plot.dataset.keyPlot !== st.metric) continue;
        if (+plot.dataset.first === a && +plot.dataset.last === b) continue;
        const refocus = plot.contains(document.activeElement);
        const large = plot.classList.contains('w-large-chart');
        const parent = plot.parentElement;
        plot.outerHTML = V.graph(st.l, st.result, st.metric, st.points, large, [a, b]);
        if (refocus) parent.querySelector('.w-scrub').focus({ preventScroll: true });
      }
      for (const btt of host.querySelectorAll('.w-timeview button')) {
        const key = btt.dataset.w.slice(9);
        if (key === 'prev' || key === 'next') btt.disabled = key === 'prev' ? a <= 0 : b >= n;
        else btt.setAttribute('aria-pressed', String(key === mode));
      }
    }
    function chartAction(key) {
      if (key === 'prev' || key === 'next') {
        const [a, b] = V.graphRange(st),
          n = st.result.current.n;
        const length = b - a;
        const first = clip(a + Math.round(length * 0.8) * (key === 'prev' ? -1 : 1), 0, n - length);
        // The arrows pan by a fixed distance even if Fit initially chose
        // a custom width. Never leave the Fit control pressed after panning.
        if (st.plot.fit) {
          st.plotMode = String(length);
          st.plot.mode = st.plotMode;
          st.plot.fit = null;
        }
        st.plot.bounds = [first, first + length];
        setTime(first + length / 2);
      } else if (['auto', 'all', '30', '120'].includes(key)) {
        st.plotMode = key;
        st.plot = null;
        values();
      }
    }
    function values() {
      if (st.tab === 'environment') environment?.update();
      const { minute: m, result, events } = st;
      const { current, base } = result;
      const sample = $('specimen');
      if (sample) {
        const pair = S.PortionView.collection(st);
        if (sample.dataset.mark !== pair.mark) {
          sample.dataset.mark = pair.mark;
          sample.hidden = pair.at === undefined;
          sample.innerHTML = sample.hidden ? '' : specimen(st, pair);
        }
      }
      // The pair header and selected metric card share the displayed
      // precision and subtraction. Integrals and plots use the raw values.
      const paired = st.pair
        ? V.pairedValues(st.metric, base.data[st.metric][m], current.data[st.metric][m])
        : null;
      if (paired) {
        const k = st.metric,
          { before, after, delta: d } = paired;
        $('pair-current').textContent = st.referencePerson
          ? t('설정 B', 'Profile B')
          : t('현재 조건', 'Scenario');
        $('pair-ref').textContent = st.referencePerson
          ? t('설정 A', 'Profile A')
          : st.pinned?.length
            ? t('고정한 기준', 'Pinned')
            : t('휴식 기준', 'Rest');
        $('pair-name').textContent = st.l.name(k);
        $('pair-head').style.setProperty('--tone', palette[k]);
        $('pair-before').textContent = before;
        $('pair-after').textContent = after;
        for (const u of $('pair-head').querySelectorAll('em')) u.textContent = unit(k);
        $('pair-change').textContent = d + (k === 'pressure' ? ' pp' : '');
        $('pair-change').dataset.sign = d[0] === '+' ? 'up' : d[0] === '−' ? 'down' : 'flat';
      }
      for (const n of host.querySelectorAll('[data-w-read]')) {
        const k = n.dataset.wRead;
        n.textContent = paired && k === st.metric ? paired.after : value(k, current.data[k][m]);
      }
      for (const n of host.querySelectorAll('[data-change]')) {
        const k = n.dataset.change;
        const d =
          paired && k === st.metric
            ? paired.delta
            : V.pairedValues(k, base.data[k][m], current.data[k][m], D.metrics[k][1]).delta;
        n.textContent = d;
        n.dataset.sign = d[0] === '+' ? 'up' : d[0] === '−' ? 'down' : 'flat';
        n.title = t('기준 대비 ', 'Change from reference ') + d + ' ' + (k === 'pressure' ? 'pp' : unit(k));
      }
      for (const n of host.querySelectorAll('[data-base]')) {
        const k = n.dataset.base;
        n.textContent = paired && k === st.metric ? paired.before : value(k, base.data[k][m]);
      }
      // At a hand-off the pose describes the minute that just closed.
      // Keep the ordinary schedule cursor for an unposed timeline.
      const motion =
        (st.stride || host.dataset.posture === 'true') && !st.section && S.WorldStride.motionAt(events, m);
      for (const n of host.querySelectorAll('.w-event[data-item]')) {
        const e = events[Number(n.dataset.item)];
        const active =
          !!e &&
          (motion && D.events[e.kind].exercise ? motion === e : m >= e.at && m < e.at + (e.duration || 1));
        n.classList.toggle('w-occurs', active);
        const control = n.querySelector('[data-w^="stride-event-"]');
        if (control) control.setAttribute('aria-current', motion === e ? 'step' : 'false');
      }
      for (const n of host.querySelectorAll('.w-pin')) {
        n.setAttribute(
          'aria-label',
          n.title + ' ' + n.querySelector('b').textContent + ' ' + n.querySelector('em').textContent,
        );
        n.setAttribute('aria-pressed', String(n.dataset.w === 'metric-' + st.metric));
      }
      for (const container of host.querySelectorAll('[data-thermal]')) {
        const next = V.heatReadout(st, container.dataset.thermal === 'full');
        if (container.hwmHeat !== next) {
          container.hwmHeat = next;
          container.innerHTML = next;
        }
      }
      $('now').textContent = st.l.at(current.start, m);
      $('elapsed').textContent = '+' + m + t('분', ' min');
      fitCharts();
      V.updateCursors(host, st.l, current, m);
      issued?.update();
      outlook?.update();
      panels?.refresh();
    }
    function setTime(m, fromPlay = false) {
      if (!fromPlay) play(false);
      st.minute = clip(Math.round(m), 0, st.result.current.n);
      stage?.liveAt(st.minute);
      stage?.sequence.seek(st.minute);
      values();
      stage?.render();
    }
    function tick() {
      if (!st.playing || !st.active || document.hidden) return play(false);
      const now = performance.now();
      const elapsed = Math.min(700, now - tickAt);
      stage?.dayDelta(elapsed / 1000);
      carry += elapsed * st.speed * (st.shortRun ? 0.001 : 0.005);
      tickAt = now;
      if (carry >= 1) {
        const amount = Math.floor(carry);
        carry -= amount;
        setTime(st.minute + amount, true);
        if (st.minute >= st.result.current.n) return play(false);
      }
      playTimer = setTimeout(tick, stage.info().software ? 190 : 50);
    }
    function play(flag) {
      clearTimeout(playTimer);
      const ctl = action('play');
      delete ctl.dataset.moving;
      const label = flag ? t('시간 정지', 'Pause timeline') : t('시간 재생', 'Play timeline');
      ctl.title = label;
      ctl.setAttribute('aria-label', label);
      if (flag !== st.playing || !ctl.children.length) ctl.innerHTML = icon(flag ? 'pause' : 'play');
      const ended = st.playing && !flag;
      st.playing = flag;
      if (ended) stage?.dayEnd();
      if (st.sequence) {
        action('speed').textContent = st.sequence.rate + '×';
        if (flag) {
          stage.sequence.resume();
          stage.startMotion();
        }
        return;
      }
      action('speed').textContent = (st.shortRun ? 1 : 5) * st.speed + t('분/초', ' min/s');
      if (flag) {
        if (st.reach) {
          stage.command('reach-stop');
          stage.sync();
        }
        if (st.minute >= st.result.current.n) setTime(0, true);
        tickAt = performance.now();
        carry = 0;
        tick();
      }
    }
    function results() {
      $('feature').innerHTML = graphFeature(st);
      $('list').innerHTML = listMarkup(st);
      const warnings = warningsForRuns();
      $('flags').hidden = !warnings;
      $('flags').textContent = warnings;
    }
    function metric(k, focus = true) {
      if (!metrics.includes(k)) return;
      st.metric = k;
      if (focus) {
        st.focus = metricLayer[k];
        st.part = null;
      }
      results();
      if (st.tab === 'layers') $('layers').innerHTML = Stage.layers(st);
      if (compact.matches && focus) tab('results');
      stage?.makePins();
      values();
      if (focus) stage?.sync();
      if (focus) query(host, '.w-right').scrollTop = 0;
    }
    function safety() {
      const prototype = config.payload?.subject?.has_store;
      // Undo and scenario imports reconstruct nested profiles by value.
      const changed =
        JSON.stringify(D.personOf(st.person)) !== JSON.stringify(D.personOf(st.defaults.person));
      const kind = changed
        ? t('직접 설정', 'Edited profile')
        : prototype
          ? t('불러온 기준', 'Loaded baseline')
          : t('가상 성인', 'Synthetic adult');
      const age = st.person.age + t('세', ' yr');
      $('safety').textContent =
        kind +
        ' · ' +
        age +
        ' · ' +
        st.person.mass +
        ' kg · ' +
        (st.person.fixedInsulinClock ? t('인슐린 시각 배율 1× · ', 'Insulin time gain 1× · ') : '') +
        (st.person.sleepPulse ? t('수면 맥박 실험 · ', 'Sleep pulse experiment · ') : '') +
        (st.person.walkGlucose ? t('식후 걷기 실험 · ', 'Meal walk experiment · ') : '') +
        (st.person.thermalSweat ? t('열수지 발한 · ', 'Heat-based sweat · ') : '') +
        (st.person.cycleReading ? t('호흡 보정 · ', 'Breaths adjusted · ') : '') +
        (st.person.walkReading ? t('보행 보정 · ', 'Walk adjusted · ') : '') +
        t(
          '모의 추정값이며 진단·치료에 사용할 수 없습니다.',
          'Simulated estimates. Do not use for diagnosis or treatment.',
        );
    }
    function heading() {
      $('scenario-heading').textContent = st.shortRun
        ? st.events[0]?.kind === 'ergometer'
          ? t('출력 재현', 'Power replay')
          : st.events.length === 1 && st.events[0]?.kind === 'walk' && !st.events[0].grade
            ? t('평지 걷기', 'Level walking')
            : t('단계별 걷기', 'Staged walk')
        : st.example !== null
          ? t('예시 · ', 'Example · ') + st.l.examples[st.example][0]
          : t('입력 조건', 'Events') + ' · ' + st.events.length;
      action('full-time').hidden = !st.shortRun;
      for (const [k, label] of [
        ['previous', st.shortRun ? t('1분 전', 'Back 1 min') : t('10분 전', 'Back 10 min')],
        ['next', st.shortRun ? t('1분 후', 'Forward 1 min') : t('10분 후', 'Forward 10 min')],
      ]) {
        const button = action(k);
        button.title = label;
        button.setAttribute('aria-label', label);
      }
      action('undo').disabled = !st.history.length;
      action('add').disabled = st.events.length >= D.maxEvents;
      action('clear').disabled = !st.events.length;
    }
    function warningsForRuns() {
      const { current, base } = st.result;
      if (!st.referencePerson && !st.pinned) return flags(st.l, current.flags);
      const a = flags(
        st.l,
        base.flags.filter((k) => !current.flags.includes(k)),
      );
      const b = flags(
        st.l,
        current.flags.filter((k) => !base.flags.includes(k)),
      );
      const shared = flags(
        st.l,
        current.flags.filter((k) => base.flags.includes(k)),
      );
      return [
        shared && (a || b ? t('공통', 'Both') + ' · ' : '') + shared,
        a && (st.referencePerson ? t('설정 A', 'Profile A') : t('기준', 'Reference')) + ' · ' + a,
        b && (st.referencePerson ? t('설정 B', 'Profile B') : t('현재 조건', 'Scenario')) + ' · ' + b,
      ]
        .filter(Boolean)
        .join(' ');
    }
    function compute(automatic = false, edit = false) {
      clearTimeout(updateTimer);
      updateTimer = 0;
      if (
        st.shortRun &&
        [...st.events, ...(st.pinned || [])].some(
          (e) => !['walk', 'ergometer'].includes(e.kind) || e.at + e.duration > 10,
        )
      )
        st.shortRun = false;
      stage?.sequence.stop();
      issued?.clear();
      play(false);
      revision++;
      const result = D.compare(
        st.person,
        st.events,
        st.referencePerson ? st.events : st.pinned || [],
        st.start,
        st.shortRun ? 18 : st.horizon ? Math.max(st.horizon, D.span(st.events, st.pinned || [])) : undefined,
        st.referencePerson ?? st.person,
      );
      st.result = result;
      st.collection = result.current.samples.length ? result.current : null;
      if (edit)
        for (const label of host.querySelectorAll('.w-void-sample'))
          label.textContent = sampleText(st, Number(label.closest('[data-item]').dataset.item));
      if (!['all', '30', '120'].includes(st.plotMode)) st.plotMode = 'auto';
      if (st.pair) {
        // Start a new comparison with matched cardiac and respiratory phases.
        st.referenceBeat = st.beat;
        st.referenceBreath = st.breath;
      }
      st.contributions = null;
      if (automatic) {
        st.minute = result.effects[st.metric].impact;
        // A thermal step can peak at the very first instant. Show a point
        // inside that same plateau so slower signals also have time to react.
        if (st.metric === 'evap' || st.metric === 'ceiling') {
          const first = st.minute,
            { current, base } = result;
          let last = first;
          const steady = (i) =>
            [current, base].every((run) =>
              ['evap', 'ceiling'].every((k) => run.data[k][i] === run.data[k][first]),
            );
          while (last < current.n && steady(last + 1)) last++;
          if (result.effects[st.metric].delta !== 0) st.minute = Math.round((first + last) / 2);
        }
      }
      st.minute = clip(st.minute, 0, result.current.n);
      heading();
      safety();
      if (!edit) $('events').innerHTML = eventRows(st);
      $('brief').innerHTML = V.brief(st);
      $('reference').innerHTML = reference(st);
      $('track').innerHTML = V.timeline(st.l, result);
      if (!edit || st.tab === 'layers') $('layers').innerHTML = Stage.layers(st);
      results();
      layout();
      stage?.sync();
      values();
    }
    // A trial supplies a workload, and an explicit sweat comparison can
    // switch the formula. Keep personal inputs and restore the pair on Undo.
    function replay({
      events,
      pinned,
      cooldown = false,
      stairsStart = null,
      signal,
      chamber = false,
      trialMinute = null,
      sweatChoice = null,
      mealTrial = null,
      gastricStart = null,
      waterSpan = null,
    }) {
      const drinking = events[0].kind === 'coffee';
      const cycling = events[0].kind === 'ergometer';
      const meal = events[0].kind === 'meal';
      remember();
      message('');
      Object.assign(st, {
        events,
        pinned,
        referencePerson: sweatChoice === 'compare' ? D.personOf({ ...st.person, thermalSweat: false }) : null,
        start: stairsStart ?? gastricStart ?? (mealTrial ? 540 : st.start),
        person: mealTrial
          ? D.personOf({ ...st.person, walkGlucose: mealTrial.early })
          : sweatChoice
            ? D.personOf({ ...st.person, thermalSweat: true })
            : st.person,
        shortRun:
          trialMinute != null ? waterSpan == null && trialMinute === 5 : !meal && !chamber && !drinking,
        horizon: waterSpan ?? (gastricStart == null ? 0 : Math.ceil(trialMinute / 60) * 60),
        example: null,
        editing: -1,
        assumed: [],
        minute:
          trialMinute ??
          (drinking
            ? 20
            : chamber
              ? signal === 'sweat'
                ? 120
                : 105
              : cycling
                ? 6
                : meal
                  ? 45
                  : cooldown
                    ? 10
                    : 8),
        metric:
          signal === 'sbp' || trialMinute != null || drinking || cycling || chamber
            ? signal
            : meal
              ? 'glucose'
              : 'hr',
        focus: -1,
        part: null,
        tall: false,
        expanded: false,
      });
      if ((signal === 'sbp' || chamber || drinking || trialMinute != null) && !st.pair) stage.command('pair');
      compute();
      tab(compact.matches ? 'results' : 'entry');
      if (gastricStart != null && signal === 'gut' && events.length > 1)
        toast(
          t(
            '08:00 · 두 식사의 위장 탄수화물을 비교합니다. MRI 부피는 적용하지 않습니다.',
            '08:00 · Comparing gut carbohydrate for two meals. MRI volumes stay in the study.',
          ),
        );
      else if (gastricStart != null)
        toast(
          t(
            '기준 식사와 음료를 같은 신체 설정으로 비교합니다. 실행 취소로 복원하세요.',
            'Comparing meal and drink with your profile. Undo restores your scenario.',
          ),
        );
      if (stairsStart != null)
        toast(t('계단 구간만 유무를 달리해 비교합니다. 실행 취소로 복원하세요.', 'Comparing the same day with and without this bout. Undo restores your schedule.'));
      if (waterSpan != null)
        toast(
          t(
            '물만 마신 일정과 휴식을 비교합니다. 실행 취소로 돌아갈 수 있습니다.',
            'Comparing plain water with rest. Undo restores your schedule.',
          ),
        );
      if (mealTrial)
        toast(
          t(
            '09:00 · 같은 아침 식사에 걷기를 추가했습니다. 실행 취소로 복원하세요.',
            '09:00 · Same breakfast, plus walking. Undo restores your settings.',
          ),
        );
    }
    function restoreScenario(data, profiles) {
      const restored = S.ScenarioFile.settings(data, st.person, profiles);
      remember();
      message('');
      Object.assign(st, restored, {
        example: null,
        editing: -1,
        part: null,
        focus: -1,
        tall: false,
        expanded: false,
      });
      if (st.pair) st.lens = null;
      $('append').checked = false;
      compute();
      query(host, '.w-left').scrollTop = 0;
      tab(compact.matches ? 'results' : 'entry');
      toast(
        t(
          '파일의 일정을 적용했습니다. 실행 취소로 이전 상태로 돌아갑니다.',
          'Schedule loaded. Undo restores the previous scenario.',
        ),
      );
    }
    function windView() {
      const defaults = S.Footing.home();
      // Keep a deliberate camera selection. A first head-on shot hides
      // the direction of travel along the anatomical z axis.
      if (
        !st.section &&
        !st.reach &&
        !st.lens &&
        Object.keys(defaults).every((k) => st.view[k] === defaults[k])
      )
        st.view.yaw = -1.09;
    }
    function windMoment() {
      const fields = st.events.filter((e) => e.kind === 'wind' && e.amount);
      const bouts = st.events.filter((e) => ['run', 'walk'].includes(e.kind));
      for (const field of fields) {
        for (const bout of bouts) {
          const from = Math.max(field.at, bout.at),
            until = Math.min(field.at + field.duration, bout.at + bout.duration);
          if (from < until) return Math.floor((from + until) / 2);
        }
      }
      const first = fields[0];
      return first ? first.at + Math.floor(first.duration / 2) : null;
    }
    function showBody(view, detail) {
      // Resolve only names in the closed list. A plan suggested by a local
      // model cannot supply commands to the stage.
      if (!knownViews.has(view)) return;
      if (updateTimer) compute(false, true);
      play(false);
      toast('');
      if (st.sequence) command('sequence-stop');
      if (st.reach) command('reach-stop');
      if (st.stride) command('stride-stop');
      if (st.pair) command('pair');
      st.labels = true;
      command('preset-' + view.key);
      for (const k of view.steps) command(k, undefined, detail);
      if (
        view.steps.some((k) => k === 'tract-before' || k === 'tract-after') &&
        !st.result.current.samples.some((s) => s.at === st.minute)
      )
        message(
          t(
            '이 시각에는 배뇨 기록이 없어 현재 방광을 표시합니다.',
            'No void at this minute. Showing the current bladder.',
          ),
        );
    }
    function comparisonFits(events, at, spec) {
      if (!spec) return true;
      try {
        S.JetBranch.preview(events, at, spec);
        return true;
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        message(
          !events.some(e => e.kind === 'meal')
            ? t('먼저 A의 식사를 입력하세요.', 'Add a meal for A first.')
            : e.message === 'foodUnit'
              ? t('이 식사에 맞는 단위를 쓰세요. 여러 음식은 총 g이나 %로 비교하세요.', 'Check the portion unit. For mixed meals, use total grams or a percentage.')
              : t('B의 양이나 일정이 범위를 벗어납니다. 조건을 줄여 보세요.', 'B exceeds the day or portion limits. Try a smaller change.'),
        );
        return false;
      }
    }
    function applyPlan(plan, example = null) {
      if (!comparisonFits(plan.events, plan.inspect, plan.bodyDetail?.variant)) return;
      remember();
      message('');
      st.editing = -1;
      Object.assign(st, {
        events: plan.events,
        horizon: plan.inspect == null ? 0 : Math.ceil(plan.inspect / 60) * 60,
        shortRun: false,
        assumed: plan.assumptions,
        start: plan.start,
        metric: plan.focus,
        example,
        focus: -1,
        part: null,
      });
      $('prompt').value = '';
      $('append').checked = false;
      st.tall = false;
      const breeze = windMoment();
      if (breeze != null) windView();
      compute(true);
      if (!st.events.length) st.minute = 0;
      if (example === 0) setTime(45);
      else if (plan.inspect != null) setTime(plan.inspect);
      else if (breeze != null) setTime(breeze);
      query(host, '.w-left').scrollTop = 0;
      if (compact.matches) tab('results');
      if (plan.bodyView && !plan.view) return showBody(plan.bodyView, plan.bodyDetail);
      if (plan.view === 'sequence') return command('sequence');
      if (plan.view === 'sensor-lab' || plan.view === 'wrist-lab') return panels.open(plan.view, plan.panel);
      if (plan.view === 'reach') {
        const j = st.events.findLastIndex((e) => S.WorldReach.shapeOf(e));
        if (j >= 0) return command('reach-event-' + j);
      }
      if (
        plan.view === 'run-lab' ||
        plan.view === 'pedal-lab' ||
        plan.view === 'gait-lab' ||
        plan.view === 'water-lab' ||
        plan.view === 'absorption-lab' ||
        plan.view === 'pathway-lab'
      )
        return panels.open(plan.view, plan.panel);
      if (plan.view === 'sleep-lab') return panels.open(plan.view, 'scenario');
      if (['lv-lab', 'lung-lab', 'gastric-lab'].includes(plan.view)) return panels.open(plan.view);
      const amount = st.events.length;
      if (
        !plan.view &&
        !st.stride &&
        !st.section &&
        !st.reach &&
        S.WorldStride.sample(st.result.current, st.minute)?.group.riding &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        command('stride');
      if (plan.roundedSteps)
        return toast(
          t(
            '무풍 기준 걸음 수를 가장 가까운 분으로 환산했습니다. 실제 모의 걸음 수는 바람에 따라 달라집니다.',
            'Step goal rounded to a whole minute in still air. Wind can change the resulting count.',
          ),
        );
      toast(
        t(
          amount + '개 조건 적용 · 각 조건을 눌러 수치를 바꿀 수 있습니다.',
          amount + ' events applied. Tap an event to edit values.',
        ),
      );
    }
    async function interpret(example = null, animate = false) {
      if (busy) return;
      const useDemo = example !== null;
      const text = useDemo ? st.l.examples[example][1] : $('prompt').value;
      const append = !useDemo && $('append').checked;
      if (animate && !text.trim()) {
        message('');
        if (updateTimer) compute(false, true);
        return command(st.sequence ? 'sequence-restart' : 'sequence');
      }
      const compare = useDemo ? null : S.JetInput?.comparison?.(text);
      if (compare?.invalid)
        return message(
          t(
            'B의 조건을 확인하세요. 예) B는 절반만, 물 350mL 추가. 물은 10~1500mL, 콩팥 역치는 135~230mg/dL 범위입니다.',
            'Try “compare with half and 350 mL extra water”. Use 10–1500 mL of water and a threshold of 135–230 mg/dL.',
          ),
        );
      // The B clause has its own grammar. Do not let another lab claim
      // its numbers or pass them to an optional local planner.
      const standalone = !useDemo && !compare;
      // Existing regional flow and pulse commands keep their time and point of view.
      const exposure = standalone && S.ExposureLab.request(text);
      if (exposure?.invalid)
        return message(t('“가상 임상시험 65~79세 여성 200명”, “약물 실험 공복 10mg 2시간 뒤 혈중 농도”, “약물 상호작용 리팜피신”처럼 입력하세요.', 'Try “virtual trial ages 65-79 female 200 adults”, “drug lab fasted 10 mg 2 h plasma” or “drug interaction rifampicin”.'));
      if (exposure) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('exposure', exposure);
      }
      const renalScan = standalone && S.RenalMRI.request(text);
      if (renalScan?.invalid)
        return message(t('“신동맥 MRI 왼쪽 110%”처럼 입력하세요. 예시 첫 측정은 65~135% 범위입니다.', 'Try “renal MRI left 110%”. Use 65–135% for the example first scan.'));
      if (renalScan) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('renal-mri', renalScan);
      }
      const renalRequest = standalone && S.KidneyLab?.request(text);
      const renalTree = renalRequest && !bodyRequest(text) && renalRequest;
      if (renalTree?.invalid === 'linked')
        return message(t('전신 연결에서는 입구 압력을 자동으로 계산합니다. 압력을 빼거나 “신동맥 3번 105 mmHg”처럼 단독 실험을 지정하세요.', 'The body link matches inlet pressure to flow. Omit pressure or use an isolated experiment such as “renal artery #3 105 mmHg”.'));
      if (renalTree?.invalid)
        return message(t('남은 지름 30~130%, 입구 압력 85~135 mmHg를 입력하세요. 예) 신동맥 3번 지름 50% 115 mmHg', 'Enter diameter remaining (30–130%) and inlet pressure (85–135 mmHg). Try “renal artery #3 diameter 50% 115 mmHg”.'));
      if (renalTree) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('kidney', renalTree);
      }
      const power = standalone && S.JointPowerLab?.request(text);
      if (power?.invalid === 'sample')
        return message(t('외부 예시에서는 ±10° 경사와 1.0 m/s 모델을 사용합니다.', 'The external example uses ±10° and the 1.0 m/s model.'));
      if (power?.invalid === 'test')
        return message(t('검증 조건은 트레드밀 ±5° (0.8, 1.0, 1.2 m/s) 또는 경사로 ±10°입니다.', 'Choose treadmill ±5° at 0.8, 1.0 or 1.2 m/s, or a ±10° ramp for validation.'));
      if (power?.invalid)
        return message(t('관절 하나와 경사 −10~+10도, 속도 0.8~1.2 m/s, 체중 25~250 kg 범위에서 입력하세요.', 'Use one joint, slope −10° to +10°, speed 0.8–1.2 m/s and mass 25–250 kg.'));
      if (power) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('joint-power', power);
      }
      const daily = standalone && S.DailyLab?.request(text);
      if (daily) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('daily', daily);
      }
      const effort = standalone && S.EffortLab?.request(text);
      if (effort?.invalid)
        return message(st.l.t('운동 전환과 속도를 확인하세요. 예시로 운동 전환 걷기 1.2 m/s에서 달리기 2.2 m/s를 입력할 수 있습니다.', 'Check both settings. Try “activity switch walk 1.2 m/s to run 2.2 m/s”.'));
      if (effort) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('effort', effort);
      }
      const stairs = standalone && S.StairsLab.request(text, { start: st.start, height: st.person.height });
      if (stairs?.invalid) return message(errorText(stairs.invalid, st.l));
      if (stairs) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('stairs', stairs);
      }
      const recovery = standalone && S.CooldownModel.request(text);
      if (recovery?.invalid)
        return message(t('회복 보행 예시를 참고하세요. 회복 보행 AI 맥박 68 151 132 혈압 162 158', 'Try “Cooldown AI pulse 68 151 132 SBP 162 158”.'));
      if (recovery) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('cooldown', recovery);
      }
      const step = standalone && S.ExerciseStepRun.request(text);
      if (step?.invalid)
        return message(t('운동 반응은 75–190 W, 증가 0–30 W, 50–110 rpm입니다. 예시로 운동 반응 100W에서 130W로 75rpm을 입력하세요.', 'Use 75–190 W, increase 0–30 W, 50–110 rpm. Try “Exercise step 100W to 130W at 75rpm”.'));
      if (step) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('exercise-step', step);
      }
      const trend = standalone && S.SensorTrendModel.request(text);
      if (trend) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('sensor-trend', trend);
      }
      const ride = standalone && S.MealRideModel.request(text);
      if (ride) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('meal-ride', ride);
      }
      const stageBreath = standalone && S.CycleBreathModel.request(text);
      if (stageBreath?.invalid)
        return message(t('운동 호흡 보정은 정수로 100~200 W, 50~110 rpm을 입력하세요.', 'For cycle breathing use whole numbers from 100–200 W and 50–110 rpm.'));
      if (stageBreath) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('cycle-breath', stageBreath);
      }
      const glucoseTest = standalone && S.LoadForecast.request(text);
      if (glucoseTest?.invalid)
        return message(t('부하 예측 뒤에 공복 혈당(50~175), 나이(20~79), BMI(14~55)를 입력하세요. 예시 “부하 예측 90 35 25 60분 210”', 'Enter fasting glucose (50–175), age (20–79) and BMI (14–55). Try “OGTT forecast 90 35 25 60m 210”.'));
      if (glucoseTest) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('urine-signal', glucoseTest);
      }
      const signalStudy = standalone && (S.SparseCollection.request(text) || S.UrineSignal.request(text));
      if (signalStudy?.invalid)
        return message(t('혈당 복원 뒤에 0·120분, 0·60·120분 또는 30분 간격 혈당 5개를 입력하세요. 범위는 40~400 mg/dL입니다.', 'Use 2, 3 or 5 glucose values from 40 to 400 mg/dL at 0/120, 0/60/120 or 30 min intervals.'));
      if (signalStudy) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('urine-signal', signalStudy);
      }
      const tiltStudy = standalone && S.TiltModel.request(text);
      if (tiltStudy?.invalid)
        return message(tiltStudy.talk
          ? t('휴식 간격(ms), 휴식 맥박, 과제 맥박을 입력하세요. 예시는 “면접 심박 보정 110 75 95”입니다.', 'Use pause delay in ms and pulse at rest and during task, e.g. “interview clock 110 75 95”.')
          : t('시작 맥박과 1회 박출량을 넣으세요. “기립 보정 62 90 80 68”의 뒤 두 값은 정지 후 20~30초 측정입니다. 박출 시점은 “심장 박출 시점 136”처럼 입력하세요.', 'Try “tilt up 62 90 80 68” for starting pulse and stroke, then readings 20–30 s after motion. For timing use “ejection clock 136”.'));
      if (tiltStudy) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('tilt', tiltStudy);
      }
      const breakfastPulse = standalone && S.MealHeart.request(text);
      if (breakfastPulse?.invalid)
        return message(t('예시 입력은 “식후 맥박 보정 08:00 448 74 86”입니다. 05:00~10:59, 268·448·608·712 kcal와 30~220 bpm을 사용하세요.', 'Try “meal pulse 08:00 448 74 86”. Use 05:00–10:59, 268, 448, 608 or 712 kcal and 30–220 bpm.'));
      if (breakfastPulse) {
        if (updateTimer) compute(false, true);
        message('');
        $('prompt').value = '';
        return panels.open('meal-heart', breakfastPulse);
      }
      const calibration = standalone &&
        (S.CgmResolutionModel.request(text) || S.MealPairModel.request(text) || S.MealNextModel.request(text) || S.MealPathModel.request(text) || S.MealDayModel.request(text) ||
          S.MealHourModel.request(text) || S.MealUpdateModel.request(text) ||
          S.FruitPrompt.request(text) || S.TissueSignal.request(text) || S.CalibrationSession.request(text));
      if (calibration) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('calibration-lab', calibration);
      }
      const jets = !standalone ? null : S.JetInput?.request(text);
      if (jets?.invalid)
        return message(t('요관 간격은 좌우 각각 12~150초 사이에서 소수점 한 자리까지 입력하세요.', 'Use 12–150 s for each ureter interval, with up to one decimal.'));
      const timing = !standalone ? null : S.BeatInput?.request(text);
      if (timing?.invalid)
        return message(t('호흡에 따른 심박 변동 폭은 0~20% 사이에서 소수점 두 자리까지 입력하세요.', 'Use 0–20% for breath-linked variation, with up to two decimals.'));
      const breath = !standalone ? null : S.TidalInput?.request(text);
      if (breath?.invalid)
        return message(t('들숨 표식은 1~5000 mL 또는 1~100% 범위의 정수로 지정하세요.', 'Use whole mL from 1 to 5000, or whole percentages from 1 to 100.'));
      if (standalone && !jets && !timing && !breath && S.ExpirationInput?.recognizes(text) && !/일상\s*호흡|기도\s*안(?:쪽)?(?:에서)?\s*(?:호흡|공기\s*추적)|tidal\s*breath/i.test(text)) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('expiration-lab', { text: text.trim() });
      }
      const lateral = standalone && text.trim().match(/^(?:(?:좌우\s*(?:운동|동작)(?:\s*실험)?|(?:edit )?motor (?:order|sequence))[\s:：]+)?((?:왼\s*[손발]|오른\s*[손발]|혀|(?:left|right)[\s-]*(?:hand|foot|fingers|toes)|tongue).+)$/is);
      if (lateral && S.MotorSequence?.parse(lateral[1]).blocks) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('brain-sequence-edit-lab', { text: lateral[1].trim() });
      }
      const movement = standalone && text.trim().match(/^(?:운동\s*신호\s*실험|동작\s*순서\s*실험|edit motor cues)[\s:：]+(.+)$/is);
      if (movement && /[0-9０-９]/.test(movement[1])) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('brain-time-edit-lab', { text: movement[1].trim() });
      }
      const climate = !standalone ? null : S.HeatPair.parse(text);
      if (climate) {
        if (updateTimer) compute(false, true);
        const request = { at: st.minute, ...climate };
        try {
          S.HeatPair.windowFor(st.result.current, request);
        } catch {
          return message(
            t(
              '현재 시각부터 일정 안에서 비교하세요. 20–42°C, 습도 0–100%, 풍속 0.1–4m/s, 1–480분',
              'Start at the cursor and stay within this day. 20–42°C, 0–100% RH, 0.1–4 m/s, 1–480 min',
            ),
          );
        }
        $('prompt').value = '';
        message('');
        if (!S.ThermalView.active(st)) showBody(bodyNames.get('체온'));
        return stage.compareHeat(request);
      }
      const body = useDemo ? null : bodyRequest(text);
      if (body) {
        let at;
        try {
          at = bodyMinute(body.text, st.start, st.minute);
        } catch {
          return message(errorText('time', st.l));
        }
        if (at != null) {
          if (updateTimer) compute(false, true);
          if (!Number.isInteger(at) || at < 0 || at > st.result.current.n)
            return message(
              t(
                '현재 일정 범위 안에서 분 단위 시각을 선택하세요.',
                'Choose a whole minute within this timeline.',
              ),
            );
          if (!comparisonFits(st.result.current.events, at, body.detail?.variant)) return;
          $('prompt').value = '';
          message('');
          if (at !== st.minute) setTime(at);
          return showBody(body.view, body.detail);
        }
      }
      const home =
        standalone && (S.HanRoute.request(text) || S.HomeIntent.link(text) || S.HomeSectionView.request(text));
      if (home) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('apartment', home);
      }
      if (standalone && S.ResponseLanguage.matches(text)) {
        if (updateTimer) compute(false, true);
        let request;
        try {
          request = S.ResponseLanguage.prepare(text, st.result.current, {
            history: st.assumed,
            append,
            from: st.minute,
            animate,
          });
        } catch (error) {
          return message(errorText(error.message, st.l));
        }
        message('');
        return panels.open('fork', request);
      }
      const rhythm = !standalone ? null : S.RhythmLanguage.request(text);
      if (rhythm) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('rhythm-lab', rhythm);
      }
      const timeline = !standalone ? null : S.TimelineLanguage.request(text);
      if (timeline) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('timeline-lab', timeline);
      }
      const intake = !standalone ? null : S.IntakeSession.request(text);
      if (intake) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('intake-lab', intake);
      }
      const wrist = !standalone ? null : S.WristWorld.request(text);
      if (wrist?.forecast) {
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('wrist-forecast', wrist);
      }
      if (wrist && !wrist.text) {
        if (wrist.offset !== null && wrist.offset !== S.WristSlice.clamp(wrist.offset))
          return message(
            t('손목 단면은 −150에서 +94 mm 사이입니다.', 'Choose a wrist section from −150 to +94 mm.'),
          );
        if (updateTimer) compute(false, true);
        message('');
        return panels.open('wrist-lab', wrist);
      }
      if (standalone) {
        const prior = S.PriorInput.request(text);
        if (prior) {
          message('');
          return panels.open('prior-lab', prior);
        }
        const challenge = S.BloodPrompt.request(text) || S.ChallengePrompt.request(text);
        if (challenge) {
          message('');
          return panels.open('challenge-lab', challenge);
        }
        const meals = S.Observer.request(text);
        if (meals) return panels.open('observer-lab', meals);
        const metabolic = S.HumetPrompt.request(text);
        if (metabolic) {
          message('');
          return panels.open('humet-lab', metabolic);
        }
        const playback =
          S.ConditionWorld.request(text) || S.DoseWorld.request(text) || S.IssuedForecast.request(text);
        if (playback) {
          if (updateTimer) compute(false, true);
          message('');
          return panels.open('rollout-lab', playback);
        }
        const walking = S.BreaksWorld.request(text);
        if (walking) {
          if (updateTimer) compute(false, true);
          message('');
          return panels.open('breaks-lab', walking);
        }
        const request = S.WorldSession.relative(text);
        if (
          (request.explicit || S.WorldSession.stopRequest(text)) &&
          S.ScenarioPrompt.rolloutRequest(text) === null
        ) {
          if (updateTimer) compute(false, true);
          message('');
          return panels.open('fork', { text: request.text, source: text });
        }
      }
      const token = revision;
      busy = true;
      message('');
      action('animate').disabled = action('apply').disabled = true;
      try {
        const options = { start: st.start, height: st.person.height, after: append ? endOf(st.events) : 0 };
        if (body) options.inspectBody = true;
        const line = wrist ? wrist.text : (body?.text ?? text);
        const plan = useDemo ? S.ScenarioPrompt.parse(text, options) : await pack.analyze(line, options);
        if (!st.active || token !== revision || (!useDemo && text !== $('prompt').value)) return;
        if (!plan.ok) return message(errorText(plan.error, st.l));
        if (body) {
          if (animate || wrist || plan.view || plan.keep)
            return message(
              t(
                '동작이나 실험을 먼저 열고 신체 보기는 따로 요청하세요.',
                'Open the animation or lab first, then request a body view separately.',
              ),
            );
          plan.bodyView = body.view;
          if (body.detail) plan.bodyDetail = body.detail;
        }
        if (wrist) {
          if (plan.keep || !plan.events?.length)
            return message(
              t('손목 시계 뒤에 식사나 행동을 입력하세요.', 'Add a meal or activity after wrist watch.'),
            );
          plan.view = 'wrist-lab';
          plan.panel = {
            scene: wrist.scene,
            metric: plan.events.some((e) => e.kind === 'meal') ? 'glucose' : undefined,
          };
        }
        if (plan.keep && plan.view === 'environment') {
          $('prompt').value = '';
          return tab('environment');
        }
        if (plan.keep && plan.view === 'sequence') {
          $('prompt').value = '';
          return command(st.sequence ? 'sequence-restart' : 'sequence');
        }
        if (plan.keep && plan.view === 'reach') {
          $('prompt').value = '';
          return command('reach');
        }
        if (
          plan.keep &&
          [
            'lv-lab',
            'lung-lab',
            'gastric-lab',
            'absorption-lab',
            'liquid-lab',
            'sleep-lab',
            'gait-lab',
            'run-lab',
            'pedal-lab',
            'reach-lab',
            'sensor-lab',
            'meal-lab',
            'rollout-lab',
            'water-lab',
            'pathway-lab',
            'evidence',
          ].includes(plan.view)
        ) {
          $('prompt').value = '';
          return panels.open(plan.view, plan.panel);
        }
        if (append) {
          if (!plan.events.length || plan.start !== st.start)
            return message(
              t('현재 상황에 추가할 조건과 시각을 확인하세요.', 'Check the events and times to append.'),
            );
          plan.events = D.check([...st.events, ...plan.events]);
          plan.assumptions = st.events.map((_, i) => st.assumed[i] || []).concat(plan.assumptions);
        }
        // Choose playback only after parsing the same events, units and assumptions.
        // Explicit library navigation above stays separate from schedule edits.
        if (animate && plan.events.length) plan.view = 'sequence';
        if (plan.suggested) return panels.open('review', plan);
        applyPlan(plan, example);
      } catch (e) {
        message(
          e instanceof RangeError
            ? errorText(e.message, st.l)
            : t(
                '해석을 마치지 못했습니다. 언어 모델을 끄고 다시 시도하세요.',
                'Could not finish interpretation. Turn off the optional model and try again.',
              ),
        );
      } finally {
        busy = false;
        action('animate').disabled = action('apply').disabled = false;
      }
    }

    function edit(index) {
      const close = st.editing === index;
      lastEdit = '';
      st.editing = close ? -1 : index;
      if (compact.matches) st.tall = !close;
      $('events').innerHTML = eventRows(st);
      layout();
      values();
      if (!close) query(host, '[data-item="' + index + '"]').scrollIntoView({ block: 'nearest' });
    }
    function foodSelect(k) {
      const i = st.editing;
      const old = st.events[i];
      if (old?.kind !== 'meal' || old.drinkRate) return;
      const F = S.Foods;
      const pick = $('food-select'),
        input = $('food-mass');
      const food = F.record(pick.value);
      if (k === 'food-box' || k === 'food-single') {
        input.value = food.grams * (k === 'food-box' ? food.box : 1);
        return;
      }
      const entry = pick.closest('.w-event');
      const invalid = query(entry, '.w-invalid');
      let next,
        reset = false;
      try {
        let items = old.items?.slice() ?? [];
        if (k.startsWith('food-minus-')) {
          items.splice(Number(k.slice(11)), 1);
          reset = !items.length;
        } else {
          const add = F.entry(pick.value, input.valueAsNumber, 'grams');
          items = k === 'food-more' ? [...items, add] : [add];
        }
        // Preserve a manually chosen intake window and GI. The default
        // window may be recomputed as the mass of the meal changes.
        const guessed = st.assumed[i] || [];
        const duration = guessed.includes('duration') ? undefined : old.duration;
        next = reset
          ? D.makeEvent('meal', old.at)
          : D.makeEvent('meal', old.at, F.meal(items, duration, old.gi));
        D.check(st.events.map((e, j) => (i === j ? next : e)));
      } catch (err) {
        invalid.hidden = false;
        invalid.textContent = errorText(err.message, st.l);
        return;
      }
      remember();
      st.example = null;
      st.events[i] = next;
      st.assumed[i] = reset
        ? ['gi', 'portion']
        : [
            ...(st.assumed[i] || []).filter((k) => k === 'gi' || k === 'duration'),
            ...(!old.duration && !st.assumed[i]?.includes('duration') ? ['duration'] : []),
          ];
      st.metric = 'glucose';
      st.minute = next.at + (next.duration || 0) + 30;
      compute();
      $('food-select')?.focus({ preventScroll: true });
    }
    function onEdit(input) {
      if (input.closest('.w-food')) {
        if (input.id === 'w-food-select') {
          const food = S.Foods.record(input.value);
          $('food-mass').value = food.grams;
          query(input.closest('.w-food'), '.w-food-presets').innerHTML = foodPresets(food, t);
        }
        return;
      }
      const entry = input.closest('.w-event');
      if (!entry) return;
      const index = Number(entry.dataset.item);
      const old = st.events[index];
      const next = { ...old };
      if (input.id === 'w-as-liquid') {
        const changed = st.events.slice();
        changed[index] = D.makeEvent('meal', old.at, {
          amount: old.amount,
          duration: old.duration,
          drinkRate: input.checked ? D.drinkRate.value : undefined,
        });
        try {
          D.check(changed);
        } catch (err) {
          input.checked = !!old.drinkRate;
          const problem = query(entry, '.w-invalid');
          problem.hidden = false;
          problem.textContent = errorText(err.message, st.l);
          return;
        }
        remember();
        st.events = changed;
        st.example = null;
        st.assumed[index] = (st.assumed[index] || []).filter((k) => k !== 'gi');
        if (!input.checked) st.assumed[index].push('gi');
        else if (!old.duration) st.assumed[index].push('duration');
        compute();
        $('as-liquid')?.focus({ preventScroll: true });
        return;
      }
      if (input.id === 'w-step-goal') return;
      const changingCost = input.id === 'w-use-level';
      const togglingCadence = input.id === 'w-use-rpm';
      const key = changingCost ? 'levelCost' : togglingCadence ? 'rpm' : input.dataset.value || 'at';
      const error = query(entry, '.w-invalid');
      const report = (text) => {
        error.hidden = !text;
        error.textContent = text;
      };
      if (key !== 'direction' && !changingCost && !togglingCadence && (!input.value || !Number.isFinite(input.valueAsNumber)))
        return report(t('숫자나 시각을 입력하세요.', 'Enter a number or time.'));
      const numeric = input.valueAsNumber;
      if (key === 'direction') next.direction = input.value;
      else if (changingCost) {
        if (input.checked) next.levelCost = true;
        else delete next.levelCost;
      } else if (togglingCadence) {
        if (input.checked) next.rpm = D.rpm.value;
        else delete next.rpm;
      } else if (key === 'awake' && numeric === 0) delete next.awake;
      else if (key === 'at') next.at = (Math.round(numeric / 60000) - st.start + 1440) % 1440;
      else if (
        key === 'duration' &&
        numeric === 0 &&
        !next.drinkRate &&
        ['coffee', 'meal', 'water'].includes(next.kind)
      )
        delete next.duration;
      else next[key] = key === 'gi' ? numeric / 100 : numeric;
      if ((key === 'duration' || S.Foods.fields.includes(key)) && next[key] !== old[key]) delete next.offer;
      if (next.items && S.Foods.fields.includes(key) && next[key] !== old[key]) delete next.items;
      const updated = st.events.slice();
      updated[index] = next;
      try {
        D.check(updated);
      } catch (e) {
        if (changingCost) input.checked = !!old.levelCost;
        if (input.type === 'range') input.value = old[key];
        report(errorText(e.message, st.l));
        return;
      }
      report('');
      if (togglingCadence) {
        query(entry, '.w-cadence').outerHTML = pedaling(next, t);
        $('use-rpm').focus({ preventScroll: true });
      } else if (key !== 'at') {
        for (const n of entry.querySelectorAll('[data-value="' + key + '"]'))
          if (n !== input) n.value = input.value;
      }
      if (old[key] === next[key]) return;
      remember(togglingCadence || changingCost ? '' : index + key);
      st.example = null;
      st.events = updated;
      if (old.items && !next.items) query(entry, '.w-food').outerHTML = recipe(next, st.l);
      if (st.assumed[index]) {
        const field = key === 'amount' && ['water', 'meal', 'coffee'].includes(old.kind) ? 'portion' : key;
        st.assumed[index] = st.assumed[index].filter((k) => k !== field);
        const note = query(entry, '.w-assumed:not(.w-void-sample)');
        if (note) note.textContent = assumption(st.assumed[index], old.kind, st.l);
      }
      const editingSweat =
        next.kind === 'heat' && st.person.thermalSweat && ['sweat', 'sweatRate'].includes(st.metric);
      const metric =
        editingSweat ||
        (next.kind === 'water' && ['diuresis', 'retained'].includes(st.metric)) ||
        (next.kind === 'meal' && ['gut', 'insulin'].includes(st.metric)) ||
        (['walk', 'run', 'stairs'].includes(next.kind) &&
          !changingCost &&
          ((next.kind === 'walk' && st.metric === 'sbp') ||
            (!next.grade && ['stepRate', 'steps', 'oxygen'].includes(st.metric))))
          ? st.metric
          : changingCost
            ? 'oxygen'
            : key === 'humidity' || key === 'air'
              ? 'ceiling'
              : topics[next.kind];
      st.metric = metric;
      const elapsed = st.minute - old.at;
      const heat = next.kind === 'heat' || next.kind === 'wind';
      const eating = next.kind === 'meal';
      const seen = heat
        ? elapsed >= 0 && elapsed < next.duration
        : elapsed > 0 && elapsed <= (eating ? 135 : old.duration || 135);
      const focusAt = eating
        ? Math.max(30, Math.min(90, Math.ceil((next.duration || 10) * 0.5) + 30))
        : next.duration
          ? Math.min(next.duration - Number(heat), Math.max(1, Math.round(next.duration * 0.65)))
          : next.kind === 'meal' || next.kind === 'coffee'
            ? 60
            : next.kind === 'sleep' || next.kind === 'void'
              ? 0
              : 35;
      if (!seen || key === 'at' || (!eating && key === 'duration' && elapsed > next.duration))
        st.minute = next.at + focusAt;
      query(entry, 'time').textContent =
        next.kind === 'sleep' ? t('전날', 'Prior') : st.l.at(st.start, next.at);
      if ($('next-day'))
        $('next-day').textContent = st.start + next.at >= 1440 ? t('다음 날', 'Next day') : '';
      query(entry, '.w-event-text').textContent = st.l.eventLine(next);
      if (['walk', 'run'].includes(next.kind)) {
        const goal = $('step-goal')?.value;
        $('walk-fields').innerHTML = walking(next, st.person, t);
        if (goal && $('step-goal')) $('step-goal').value = goal;
        if (changingCost) $('use-level')?.focus({ preventScroll: true });
        if (metric === 'steps') st.minute = next.at + next.duration;
      }
      if (next.kind === 'meal' && !next.drinkRate)
        query(entry, '.w-ingredients output').textContent = available(next, t);
      clearTimeout(updateTimer);
      updateTimer = setTimeout(() => compute(false, true), 70);
    }
    function addHeat(changes, start = st.minute, replace = false) {
      // A preview can only replace the exact room interval it was built for.
      // Never split, delete or silently extend another scheduled event.
      const index = replace
        ? st.events.findIndex((e) => e.kind === 'heat' && e.at === start && e.duration === changes.duration)
        : st.events.length;
      return applyStageEvent('heat', start, changes, index, 'evap');
    }
    function scheduleVoid(run, start, percent) {
      // A stale preview (e.g. while editing an event) cannot replace a different sample.
      if (updateTimer || run !== st.result.current || start !== st.minute) return null;
      const match = st.events.findIndex((e) => e.kind === 'void' && e.at === start);
      return applyStageEvent('void', start, { amount: percent }, match < 0 ? st.events.length : match, 'voided');
    }
    function applyStageEvent(kind, start, changes, index, metric) {
      if (index < 0) return null;
      const events = st.events.slice(),
        assumed = st.assumed.slice();
      let event;
      try {
        event = D.makeEvent(kind, start, changes);
        events[index] = event;
        assumed[index] = [];
        D.check(events);
      } catch (err) {
        toast(errorText(err.message, st.l));
        return null;
      }
      play(false);
      remember();
      st.example = null;
      st.editing = -1;
      st.events = events;
      st.assumed = assumed;
      st.minute = event.at + (event.duration || 0);
      st.metric = metric;
      compute();
      return { snapshot: st.history.at(-1), events: st.events };
    }
    function addCycling(index) {
      const trial = S.MuscleOxygen.ramp(st, st.minute, index);
      if (trial.error) {
        toast(errorText(trial.error, st.l));
        return null;
      }
      remember();
      st.example = null;
      st.editing = -1;
      st.events = [...st.events, ...trial.steps];
      st.assumed = [...st.assumed, ...trial.steps.map(() => [])];
      st.minute = trial.end;
      st.metric = 'oxygen';
      compute();
      return { start: trial.start, index, snapshot: st.history.at(-1), events: st.events };
    }
    function add(kind) {
      const spec = D.events[kind];
      if (!spec) return;
      const start = kind === 'sleep' ? 0 : Math.min(1439, endOf(st.events));
      const next = D.makeEvent(kind, start);
      const events = [...st.events, next];
      try {
        D.check(events);
      } catch (e) {
        return panels.error(errorText(e.message, st.l));
      }
      remember();
      panels.close();
      st.events = events;
      st.assumed[events.length - 1] = [];
      st.example = null;
      st.metric = topics[kind];
      st.minute =
        next.at +
        (next.duration
          ? Math.ceil(next.duration / 2)
          : next.kind === 'sleep' || next.kind === 'void'
            ? 0
            : 50);
      st.editing = -1;
      compute();
      edit(events.length - 1);
    }
    function reset() {
      remember();
      Object.assign(st, zero(), {
        minute: 0,
        editing: -1,
        metric: 'hr',
        part: null,
        focus: -1,
        pinned: st.pinned,
        referencePerson: st.referencePerson,
      });
      $('prompt').value = '';
      $('append').checked = false;
      message('');
      compute();
    }
    function omit(index) {
      const event = st.events[index];
      if (!event) return;
      panels.close();
      remember();
      message('');
      st.referencePerson = null;
      st.pinned = clone(st.events.filter((_, i) => i !== index));
      st.editing = -1;
      st.metric = topics[event.kind];
      st.focus = metricLayer[st.metric];
      st.part = null;
      st.delta = true;
      st.tall = false;
      st.expanded = false;
      compute(true);
      tab(compact.matches ? 'results' : 'entry');
      query(host, '.w-right').scrollTop = 0;
      toast(st.l.eventName(event.kind) + t('만 뺀 일정과 비교합니다.', ' excluded from the reference.'));
    }
    function compareSleep({ events, minute, pinned = null, metric = 'pressure' }) {
      remember();
      message('');
      st.referencePerson = null;
      st.pinned = pinned ?? clone(st.events);
      if (pinned) Object.assign(st, { start: 540, horizon: 0, shortRun: false });
      Object.assign(st, {
        events,
        minute,
        editing: -1,
        example: null,
        metric,
        part: null,
        focus: -1,
        assumed: [],
        tall: false,
        expanded: false,
      });
      if (!st.pair) stage.command('pair');
      compute();
      tab(compact.matches ? 'results' : 'entry');
      query(host, '.w-right').scrollTop = 0;
      if (pinned)
        return toast(
          t(
            '오전 9시 포도당 음료와 두 수면 일정을 비교합니다. 실행 취소로 복원하세요.',
            'Comparing two sleep schedules with the same 09:00 glucose drink. Undo to restore.',
          ),
        );
      toast(
        t(
          '수면 시간만 변경했습니다. 실행 취소로 복원하세요.',
          'Only sleep duration changed. Use Undo to restore.',
        ),
      );
    }
    function setStepGoal() {
      const index = st.editing,
        e = st.events[index],
        field = $('step-goal');
      if (!field || !['walk', 'run'].includes(e?.kind) || e.grade) return;
      const updated = st.events.slice();
      try {
        const duration = D.stepMinutes(e.kind, field.valueAsNumber, e.amount, st.person.height);
        updated[index] = { ...e, duration };
        D.check(updated);
      } catch (err) {
        const invalid = query(field.closest('.w-event'), '.w-invalid');
        invalid.hidden = false;
        invalid.textContent = errorText(err.message, st.l);
        field.focus({ preventScroll: true });
        return;
      }
      remember();
      st.events = updated;
      st.example = null;
      st.assumed[index] = (st.assumed[index] || []).filter((k) => k !== 'duration');
      st.metric = 'steps';
      st.focus = metricLayer.steps;
      st.part = null;
      st.minute = e.at + updated[index].duration;
      compute();
      $('step-goal')?.focus({ preventScroll: true });
      toast(t('가장 가까운 분 단위로 맞췄습니다.', 'Rounded to the nearest minute.'));
    }
    function compareLevel(signal = 'oxygen') {
      const flat = (e) => e.kind === 'walk' && !e.grade;
      if (!st.events.some(flat)) return;
      remember();
      st.referencePerson = null;
      const create = (levelCost) =>
        st.events.map((e) => (flat(e) ? D.makeEvent('walk', e.at, { ...e, levelCost }) : clone(e)));
      st.pinned = create(false);
      st.events = create(true);
      if (!st.pair) stage.command('pair');
      st.part = null;
      st.tall = st.expanded = st.shortRun = false;
      st.example = null;
      st.metric = ['hr', 'breaths', 'ventilation', 'tidal', 'energy', 'oxygen', 'flow'].includes(signal)
        ? signal
        : 'oxygen';
      st.focus = metricLayer[st.metric];
      compute(true);
      tab(compact.matches ? 'results' : 'entry');
      toast(t('모든 평지 걷기 · A ACSM → B 평지 산소식', 'All level walks · A ACSM → B Level VO₂'));
    }
    function compareSweat() {
      remember();
      message('');
      st.referencePerson = D.personOf({ ...st.person, thermalSweat: false });
      st.person = D.personOf({ ...st.person, thermalSweat: true });
      st.pinned = null;
      if (!st.pair) stage.command('pair');
      st.part = null;
      st.tall = st.expanded = false;
      st.metric = st.metric === 'sweat' ? 'sweat' : 'sweatRate';
      st.focus = metricLayer[st.metric];
      compute();
      tab(compact.matches ? 'results' : 'entry');
      toast(t('같은 일정 · A 기본 발한 → B 열수지 발한', 'Same schedule · A standard → B heat-based sweat'));
    }
    function applyFuture({
      preview,
      tick,
      key,
      source,
      conditional = false,
      basis = false,
      climate = false,
      animateRun = false,
      mealPair = false,
      composition = false,
      sequence = false,
      walking = false,
      issued: forecast = null,
      reissued = null,
      range = null,
    }) {
      remember();
      Object.assign(st, {
        referencePerson: null,
        start: basis ? preview.before.start : st.start,
        pinned: clone(preview.before.events),
        events: clone(preview.after.events),
        assumed: clone(preview.assumptions),
        shortRun: false,
        horizon: Math.min(
          1440,
          Math.ceil(Math.max(preview.after.n, forecast ? forecast.at + 120 : 0) / 60) * 60,
        ),
        example: null,
        minute: tick,
        metric: key,
        focus: metricLayer[key],
        editing: -1,
        part: null,
        tall: false,
        expanded: false,
      });
      if (source && $('prompt').value === source) $('prompt').value = '';
      if (!st.pair) stage.command('pair');
      if (D.windAt(preview.after, tick)?.u || D.windAt(preview.before, tick)?.u) windView();
      compute();
      if (composition || sequence || forecast) {
        command('sequence');
        if (walking || forecast) play(false);
        setTime(tick);
      } else if (
        animateRun &&
        !st.stride &&
        !st.section &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        command('stride');
      if (forecast) issued.show(forecast, reissued, range);
      if (compact.matches && !climate) tab('results');
      toast(
        st.l.at(st.start, preview.at) +
          ' · ' +
          (conditional
            ? t(
                '첫 조건 충족 · A 원래 일정, B 조건에 따라 정한 일정',
                'First match · A original, B resolved actions',
              )
            : forecast
              ? t('발행 당시의 예측선을 고정했습니다.', 'Forecast at the fork pinned.')
              : composition
                ? t(
                    '왼쪽은 선택한 행동, 오른쪽은 전체 일정입니다. 전신 수치는 별도로 계산합니다.',
                    'Selected actions left, full schedule right. Body values are simulated separately.',
                  )
                : walking
                  ? t(
                      '걷기 A와 B를 적용했습니다. 전신 심박은 별도로 계산합니다.',
                      'Walks A and B applied. Body pulse is calculated separately.',
                    )
                  : mealPair
                    ? t(
                        '식사 비교 A와 B를 적용했습니다. 센서 학습 결과는 제외합니다.',
                        'Applied meal schedules A and B. Sensor weights stay local.',
                      )
                    : t(
                        'A 이전 일정 · B 바꾼 일정. 실행 취소로 되돌릴 수 있습니다.',
                        'A original · B edited. Use Undo to restore.',
                      )),
      );
    }
    function applyPathway(patch, compare) {
      if (patch.dirty) {
        remember();
        if (compare) {
          st.referencePerson ??= clone(st.person);
          st.pinned = null;
          if (!st.pair) stage.command('pair');
          st.tall = st.expanded = false;
        }
        st.person = patch.person;
        st.events = patch.events;
        st.assumed = st.events.map((_, i) => st.assumed[i] || []);
        st.editing = -1;
        st.example = null;
        st.minute = patch.minute;
        st.metric = patch.metric;
        st.focus = metricLayer[st.metric];
        st.part = null;
        compute();
        if (compact.matches) tab('results');
        toast(
          compare
            ? t(
                '같은 일정으로 신장 설정 A와 B를 비교합니다.',
                'Comparing kidney profiles on the same schedule.',
              )
            : t(
                '모의 상태에 반영했습니다. 실행 취소로 되돌릴 수 있습니다.',
                'Simulation updated. Use Undo to revert.',
              ),
        );
      } else {
        metric(patch.metric);
        setTime(patch.minute);
      }
    }
    function changeProfile(person, paired) {
      remember();
      if (paired) {
        st.referencePerson ??= clone(st.person);
        st.pinned = null;
        if (!st.pair) stage.command('pair');
        st.tall = st.expanded = false;
      } else {
        if (st.referencePerson && st.pair) stage.command('pair');
        st.referencePerson = null;
      }
      st.person = person;
      compute();
      if (paired) {
        tab(compact.matches ? 'results' : 'entry');
        toast(
          t('같은 일정으로 설정 A와 B를 비교합니다.', 'Comparing profiles A and B with the same events.'),
        );
      }
    }
    function referenceChange(k) {
      remember();
      if (st.referencePerson && k === 'swap') {
        [st.referencePerson, st.person] = [st.person, st.referencePerson];
        compute();
        return;
      }
      if (k === 'unpin' && st.referencePerson && st.pair) stage.command('pair');
      st.referencePerson = null;
      if (k === 'unpin') st.pinned = null;
      else if (k === 'pin') st.pinned = clone(st.events);
      else {
        const tmp = st.pinned;
        st.pinned = st.events;
        st.events = tmp;
        st.assumed = [];
        st.example = null;
        st.editing = -1;
      }
      compute();
      if (k === 'pin')
        toast(
          t(
            '기준을 고정했습니다. 다른 상황을 실행해 비교하세요.',
            'Reference pinned. Run another scenario to compare.',
          ),
        );
    }
    function layer(i) {
      const metric = Stage.signalKeys(st)[i];
      if (metric && metric !== st.metric) {
        st.metric = metric;
        results();
      }
    }
    async function dictate() {
      if (speech) {
        speech.stop();
        return;
      }
      const Recognition = root.SpeechRecognition || root.webkitSpeechRecognition;
      const lang = st.l.ko ? 'ko-KR' : 'en-US';
      const fallback = t(
        '이 기기에서 오프라인 음성 입력을 쓸 수 없습니다. 텍스트로 입력하세요.',
        'Local speech recognition is unavailable. Type a scenario instead.',
      );
      if (!Recognition || typeof Recognition.available !== 'function') return message(fallback);
      try {
        const available = await Recognition.available({ langs: [lang], processLocally: true });
        if (available !== 'available') return message(fallback);
        if (!st.active) return;
        const r = new Recognition();
        if (!('processLocally' in r)) return message(fallback);
        r.processLocally = true;
        if (!r.processLocally) return message(fallback);
        r.lang = lang;
        r.continuous = false;
        r.interimResults = false;
        r.onresult = (e) => {
          $('prompt').value = e.results[0][0].transcript.slice(0, S.ScenarioPrompt.MAX_LENGTH);
          $('prompt').focus();
          message('');
        };
        r.onerror = () => message(fallback);
        r.onend = () => {
          speech = null;
          action('dictate').setAttribute('aria-pressed', 'false');
        };
        speech = r;
        r.start();
        action('dictate').setAttribute('aria-pressed', 'true');
        message(
          t(
            '기기에서 듣는 중입니다. 내용을 확인한 후 실행하세요.',
            'Listening on device. Review the text before running.',
          ),
        );
      } catch {
        speech = null;
        message(fallback);
      }
    }
    function command(k, node, detail) {
      if (S.LiveMotionView.active(st) && (k === 'play' || k === 'speed')) k = 'mv-' + k;
      if (k === 'region-thermal' || k === 'detail-thermal') return command('ht-open');
      if (k === 'ht-wide') return command('expand');
      if (k === 'region-oxygen' || k === 'detail-oxygen') return command('oxy-open');
      if (k === 'oxy-wide') return command('expand');
      if (k === 'region-hand' || k === 'detail-hand') return command('hand-open');
      if (k === 'hand-wide') return command('expand');
      if (k === 'pace-wide') return command('expand');
      if (k === 'pace-single') return command('achilles-open');
      if (k === 'region-achilles' || k === 'detail-achilles') return command('achilles-open');
      if (k === 'detail-heart') return command('heart-four');
      if (k === 'detail-depth') return command('dp-open');
      if (k === 'pulse-open-food' && node?.closest('#w-dialog')) panels.close();
      if (k === 'cohort-lab') return panels.open('exposure', { tab: 'cohort' });
      if (k === 'load-forecast') return panels.open('urine-signal', { tab: 4 });
      if (k === 'urine-signal') return panels.open(k, node?.dataset.sample ? { tab: 2, end: Number(node.dataset.sample) } : {});
      if (k === 'meal-flow-study' || k === 'meal-heart' || k === 'tilt' || k === 'renal-mri' || k === 'exposure') return panels.open(k);
      if (k === 'kidney' && node?.id === 'wpf-kidney') {
        return panels.open(k, { tab: 'body', adapt: stage.info().perfusion?.enabled !== false });
      }
      if (k === 'daily' || k === 'joint-power' || k === 'kidney') return panels.open(k, detail);
      if (k === 'onset-effort') return panels.open('effort', { tab: 'clock', rolling: 'onset', seconds: 15, layer: 'emg', site:6 });
      if (k === 'rolling-effort') return panels.open('effort', { tab: 'clock', seconds: 45 });
      if (k === 'effort' && node?.dataset.day) return panels.open(k, { day: true, metric: Number(node.dataset.metric) });
      if (k === 'cooldown' && node?.dataset.day) return panels.open(k, { day: true, metric: node.dataset.metric });
      if (k === 'cooldown' && node?.dataset.protocol)
        return panels.open(k, { step: 0, id: Number(node.dataset.protocol), metric: node.dataset.metric });
      if (k === 'exercise-step' && node?.dataset.day) return panels.open(k, { day: true });
      if (k === 'sensor-trend' && node?.dataset.day) return panels.open(k, { day: true });
      if (k === 'meal-ride' && node?.dataset.day && S.MealRideModel.meals(st.result.current).length)
        return panels.open(k, { day: true });
      if (k === 'jets-lab' && detail?.changes) return panels.open(k, detail);
      if (k === 'jets-compare-lab' && detail?.variant) return panels.open(k, detail);
      if (k === 'beats-lab' && detail?.gain != null) return panels.open(k, detail);
      if ((k === 'tidal-inside-lab' || k === 'tidal-tag-lab') && detail?.tag)
        return panels.open(k, detail);
      if (k === 'tidal-inside-lab' && node?.id === 'wdp-airway') {
        const lobe = Number(node.dataset.lobe);
        return panels.open(k, { route: lobe >= 0 ? { lobe } : {} });
      }
      if (k === 'detail-oral') return command('ol-open');
      if (k === 'detail-liver') return command('hv-open');
      if (k === 'detail-glycogen' || k === 'detail-arrival') {
        command('hv-open');
        return command(k === 'detail-glycogen' ? 'hv-glycogen' : 'hv-tab-meal');
      }
      if (k === 'detail-hepatic') {
        command('preset-state');
        return command('readout-hepatic');
      }
      if (k === 'detail-tubule') return command('tu-open');
      if (k === 'detail-gas') return command('ga-open');
      if (k === 'detail-pulse') return command('pulse-open-current');
      if (k === 'detail-flow') return command('pulse-open-map');
      if (k === 'heart-clear') return command('deselect');
      if (k === 'chest-inside' || k === 'pulse-heart' || k === 'perfusion-heart')
        return command('heart-four');
      if (k === 'chest-pulse' || k === 'heart-pulse') return command('pulse-open-current');
      if (k === 'tract-slice') {
        if (!st.section) tab('layers');
        return command(st.section ? 'section-off' : 'section-1');
      }
      if (/^region-(state|chest|digest|tract)$/.test(k)) {
        const key = k.slice(7);
        if (st.preset !== key || st.studyMode || st.section || st.part || key === 'state')
          command('preset-' + key);
        return;
      }
      if (k === 'digest-bladder') return command('preset-tract');
      if (k === 'digest-edit') {
        play(false);
        tab('entry');
        const i = S.DigestionView.latest(st.events, st.minute);
        if (i < 0) return add('meal');
        if (st.editing === i) st.editing = -1;
        return edit(i);
      }
      if (k === 'body-tract' || k === 'body-chest' || k === 'body-digest') {
        if (st.pair) command('pair');
        const which = k.slice(5);
        return command(st.preset === which ? 'preset-state' : 'preset-' + which);
      }
      if (updateTimer) compute(false, true);
      if (k === 'pair-organs' || k.startsWith('sample-')) toast('');
      if (k.startsWith('look-')) return outlook.command(k);
      if (k === 'sequence') {
        play(false);
        if (st.sequence) k = 'sequence-stop';
        else st.tall = false;
      }
      if (st.sequence) {
        if (['sequence-earlier', 'sequence-later', 'sequence-restart'].includes(k)) {
          play(false);
          stage.sequence.jump(k === 'sequence-earlier' ? -1 : k === 'sequence-later' ? 1 : 0);
          values();
          if (k === 'sequence-restart') play(true);
          stage.render();
          return;
        }
        if (
          k === 'stride' ||
          k === 'reach' ||
          k.startsWith('stride-event-') ||
          k.startsWith('reach-event-') ||
          k.startsWith('section-')
        ) {
          stage.sequence.stop();
          play(false);
          stage.sync();
        }
      }
      if (st.sequence && k.startsWith('organ-')) {
        const inset = stage.sequence.inset;
        if (k === 'organ-open') return panels.open('pathway-lab', { key: inset.key() });
        if (k.startsWith('organ-read-')) return metric(inset.metric(Number(k.at(-1))));
        if (k === 'organ-before') play(false);
        if (inset.select(k, st.sequence)) stage.render();
        return;
      }
      if (k === 'sequence-detail' && st.sequence) return panels.open('pathway-lab');
      if (k.startsWith('sample-cut-') && st.pair) {
        setTime(Number(k.slice('sample-cut-'.length)));
        if (!st.organs) command('pair-organs');
        return command('duo-concentration');
      }
      const sampleLab = /^sample-(origin|tour|compare)-(\d+)$/.exec(k);
      if (sampleLab) {
        const view = sampleLab[1] === 'origin' ? 'meal' : sampleLab[1];
        return panels.open(`jets-${view}-lab`, { specimen: Number(sampleLab[2]) });
      }
      if (k.startsWith('sample-trace-'))
        return panels.open('pathway-lab', { key: 'bladder', trace: true, end: Number(k.slice(13)) });
      if (k.startsWith('sample-time-')) return setTime(Number(k.slice(12)));
      if (k.startsWith('food-')) return foodSelect(k);
      if (k.startsWith('stride-event-')) {
        const e = st.events[Number(k.slice('stride-event-'.length))];
        if (!e || !e.duration) return;
        if (st.section) stage.command('section-off');
        if (st.reach) stage.command('reach-stop');
        if (st.stride) stage.command('stride-stop');
        st.tall = false;
        setTime(e.at + Math.ceil(e.duration / 2));
        k = 'stride';
      }
      if (k === 'stride' || k === 'reach-play') play(false);
      if (k === 'reach' || k.startsWith('reach-event-')) {
        play(false);
        if (st.reach && k === 'reach') k = 'reach-play';
        else {
          const index = k === 'reach' ? undefined : Number(k.slice('reach-event-'.length));
          const target = S.WorldReach.locate(st, index);
          if (!target) return toast(t('식사나 음료를 먼저 추가하세요.', 'Add a meal or drink first.'));
          if (target.minute !== st.minute) setTime(target.minute);
          st.tall = false;
          k = 'reach-begin-' + (target.index ?? 'auto');
        }
      }
      if (k === 'stride-study' || (k === 'gait-lab' && st.stride)) {
        const stride = stage.info().stride;
        const view = stride?.current || stride?.reference;
        if (view?.riding && k === 'stride-study' && S.PedalLab) return panels.open('pedal-lab', view);
        if (view?.running && k === 'stride-study' && S.RunLab) return panels.open('run-lab', view);
        if (view?.stairs && k === 'stride-study' && S.StairsLab) return panels.open('stairs', view);
        if (view && !view.stairs && !view.running && !view.riding)
          return panels.open('gait-lab', { speed: view.speed, phase: view.phase });
      }
      if (panels?.command(k, node)) return;
      if (k.startsWith('zoomtime-')) chartAction(k.slice(9));
      else if (k.startsWith('omit-')) omit(Number(k.slice(5)));
      else if (k === 'apply-steps') setStepGoal();
      else if (k === 'compare-level') compareLevel();
      else if (k === 'sleep-log') panels.open('sleep-lab', 'history');
      else if (k === 'pair-choose') panels.open('metric-menu');
      else if (k.startsWith('report-go-')) {
        const key = k.slice(10);
        if (!metrics.includes(key)) return;
        panels.close();
        st.delta = true;
        st.tall = st.expanded = false;
        metric(key);
        setTime(st.result.effects[key].impact);
        layout();
      } else if (k === 'atlas') location.hash = 'atlas';
      else if (k === 'locale') {
        const prompt = $('prompt').value,
          append = $('append').checked;
        config.language();
        mount();
        $('prompt').value = prompt;
        $('append').checked = append;
      } else if (/^(?:walk|water|bite|trace|bolus|twopies|piebox)-day-example$/.test(k)) {
        play(false);
        st.tall = !!compact.matches;
        tab('entry');
        const prompt = $('prompt');
        const examples = [
          t('초코파이 한 상자 먹고 한 시간 뒤에 소변, 30분마다 2분씩 걷는 경우와 비교해줘',
            'eat a box of choco pies and pee one hour later, compare with 2 minutes of walking every 30 minutes'),
          t('초코파이 한 상자 먹고 한 시간 뒤에 소변, 시작 20분 후 물 400mL 추가해서 비교해줘',
            'eat a box of choco pies and pee one hour later, compare with 400 mL of water at minute 20'),
        ];
        examples.push(examples[1] + t(', 한입 추적해줘', ', follow a bite'));
        examples.push(examples[1] + t(', 첫 한입 몸속 경로 보여줘', ', trace digestion of the first bite'));
        examples.push(examples[1] + t(', 첫 한입이 위로 내려가는 과정 보여줘', ', follow the first bite to the stomach'));
        examples.push(t('초코파이 두 개 먹고 한 시간 뒤에 소변, 먹는 시간 5분과 20분 비교해줘',
          'eat two choco pies and pee one hour later, compare eating over 5 and 20 minutes'));
        examples.push(t('초코파이 한 상자 먹고 한 시간 뒤에 소변, 먹는 시간 20분과 40분 비교해줘',
          'eat a box of choco pies and pee one hour later, compare eating over 20 and 40 minutes'));
        if (!prompt.value.trim() || examples.includes(prompt.value.trim())) {
          prompt.value = examples[['walk', 'water', 'bite', 'trace', 'bolus', 'twopies', 'piebox'].indexOf(k.split('-')[0])];
          $('append').checked = false;
        }
        prompt.focus();
        prompt.select();
      } else if (k === 'apply' || k === 'animate') interpret(null, k === 'animate');
      else if (k.startsWith('example-')) interpret(+k.slice(8));
      else if (k === 'dictate') dictate();
      else if (k === 'clear') reset();
      else if (k === 'undo') undo();
      else if (k === 'full-time') {
        remember();
        st.shortRun = false;
        compute();
      } else if (k === 'dp-search' && S.DepthView.active(st)) {
        st.tall = !!compactHeart();
        tab('results');
        host.querySelector('#wdp-find').focus({ preventScroll: true });
      } else if (k === 'views') {
        if (st.expanded) st.expanded = false;
        st.tall = !!compactHeart();
        tab(st.tab === 'layers' ? 'entry' : 'layers');
      } else if (k.startsWith('tab-')) {
        const next = k.slice(4);
        if (compact.matches)
          st.tall = compactHeart() ? next !== st.tab || !st.tall : next === st.tab && !st.tall;
        tab(next);
      } else if (k === 'fold') {
        st.tall = !st.tall;
        layout();
      } else if (k.startsWith('edit-')) edit(+k.slice(5));
      else if (k.startsWith('delete-')) {
        const i = +k.slice(7);
        remember();
        st.events.splice(i, 1);
        st.assumed.splice(i, 1);
        st.example = null;
        st.editing = -1;
        compute();
      } else if (['pin', 'unpin', 'swap'].includes(k)) referenceChange(k);
      else if (k.startsWith('metric-') && metrics.includes(k.slice(7))) metric(k.slice(7));
      else if (k.startsWith('tract-jump-')) setTime(Number(k.slice(11)));
      else if (k.startsWith('event-time-')) setTime(st.events[+k.slice(11)].at);
      else if (k === 'previous' || k === 'next')
        setTime(st.minute + (k === 'previous' ? -1 : 1) * (st.shortRun ? 1 : 10));
      else if (k === 'speed') {
        if (st.sequence) st.sequence.rate = st.sequence.rate === 2 ? 0.5 : st.sequence.rate * 2;
        else st.speed = st.speed === 4 ? 1 : st.speed * 2;
        play(st.playing);
      } else if (k === 'play') play(!st.playing);
      else if (k === 'impact' || k === 'peak')
        setTime(st.result.effects[st.metric][k === 'impact' ? 'impact' : 'max']);
      else if (k === 'pancreas-study' && S.Pancreas.keys.includes(st.part?.key))
        panels.open('challenge-lab', { pancreas: true, structure: st.part.key });
      else if (stage.command(k, node?.dataset?.reading, detail)) {
        if (k === 'ht-open' && st.metric !== 'evap') metric('evap', false);
        else if ((k === 'hv-open' || k === 'tu-open' || k === 'ol-open') && st.metric !== 'glucose') metric('glucose', false);
        else if (k === 'ga-open' && st.metric !== 'ventilation') metric('ventilation', false);
        else if (k === 'oxy-open' && st.metric !== 'oxygen') metric('oxygen', false);
        else if ((k === 'achilles-open' || k === 'pace-open') && st.metric !== 'stepRate')
          metric('stepRate', false);
        else if (S.PulseView.active(st) && k.startsWith('pulse-open-') && st.metric !== 'flow')
          metric('flow', false);
        else if (
          st.studyMode &&
          k.startsWith('heart-') &&
          S.BodyHeart.modes.includes(k.slice(6)) &&
          st.metric !== 'hr'
        )
          metric('hr', false);
        else if (k === 'preset-tract' && st.metric !== 'bladder') metric('bladder', false);
        else if (k === 'preset-chest' && st.metric !== 'ventilation') metric('ventilation', false);
        else if (k === 'preset-digest' && !['glucose', 'gut', 'insulin'].includes(st.metric))
          metric('glucose', false);
        else if (k.startsWith('preset-')) results();
        if (compact.matches && !st.expanded && (k.startsWith('mv-event-') || k.startsWith('rt-event-') || k.startsWith('dp-site-') || ['mv-open','mv-here','rt-open','dp-open','dp-here','dp-return','ol-open','hv-open','tu-open','ga-open','ga-transit','ga-track','ga-pass'].includes(k)))
          tab('results');
        layout();
        $('layers').innerHTML = Stage.layers(st);
        stage.sync();
        values();
        if (k.startsWith('reach-begin-')) {
          $('surface').focus({ preventScroll: true });
        }
        if (k.startsWith('section-')) {
          if (compact.matches && /^section-[012]$/.test(k)) {
            const panel = query(host, '.w-left');
            panel.scrollTop +=
              $('section-title').getBoundingClientRect().top - panel.getBoundingClientRect().top - 3;
          }
          if (k === 'section-off' || !node) $('surface').focus({ preventScroll: true });
          else action(k)?.focus({ preventScroll: true });
        }
      } else panels.open(k === 'brain-from-body' ? 'brain-lab' : k);
    }
    host.addEventListener('click', (e) => {
      const link = e.target.closest('a.w-read-depth[data-structure]');
      if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
        e.preventDefault();
        command('dp-site-' + link.dataset.structure, link);
        $('surface').focus({ preventScroll: true });
        return;
      }
      const b = e.target.closest('button[data-w]');
      if (b && !b.disabled) command(b.dataset.w, b);
      const plot = e.target.closest('#w-studies .w-study-chart');
      const range = plot?.nextElementSibling;
      if (range?.matches('#w-meal-tick, #w-pw-tick, #w-level-tick')) {
        const { left, width } = plot.getBoundingClientRect();
        if (width > 0) {
          range.valueAsNumber = Math.round(((e.clientX - left) * Number(range.max)) / width);
          panels.input(range);
          range.focus({ preventScroll: true });
        }
      }
      if (e.target === $('dialog')) {
        const rect = e.target.getBoundingClientRect();
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
          panels.dismiss();
      }
    });
    host.addEventListener('input', (e) => {
      const el = e.target;
      if (el.matches('.w-scrub, [data-w-spark]')) {
        // Preserve the input node, focus, and its pointer-to-time mapping
        // until the user finishes scrubbing a zoomed-in plot.
        st.scrubbingChart = !!el.closest('[data-key-plot]');
        try {
          setTime(Number(el.value));
        } finally {
          st.scrubbingChart = false;
        }
      } else if (el.closest('#w-dialog')) panels.input(el);
      else if (el.closest('#w-outlook')) outlook.input(el);
      else if (el.closest('.w-event')) onEdit(el);
      else if (el === $('prompt')) message('');
      else if (el.hasAttribute('data-meal-quantity')) return;
      else {
        if (['w-stride-position', 'w-reach-position', 'w-sequence-position'].includes(el.id)) play(false);
        stage.slider(el);
      }
    });
    host.addEventListener('change', (e) => {
      const el = e.target;
      if (el.hasAttribute('data-meal-quantity')) return stage.slider(el);
      if (el.type === 'file') panels.file(el);
      if (el.matches('[data-opacity]')) {
        $('layers').innerHTML = Stage.layers(st);
        stage.drawSection();
        values();
      }
    });
    host.addEventListener('keydown', (e) => {
      if (e.isComposing || e.defaultPrevented) return;
      if (e.target?.hasAttribute?.('data-meal-quantity')) {
        if (e.key === 'Enter') e.target.blur();
        return;
      }
      if ($('dialog').open && $('labs') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const lab = S.WorldLabs.shortcut(e.key, e.shiftKey);
        if (lab) {
          e.preventDefault();
          if (!e.repeat) command(lab);
          return;
        }
      }
      if (e.key === 'Enter' && e.target.matches('#w-returnBoard input[type="number"]')) {
        e.preventDefault();
        if (!e.repeat) command(e.target.closest('#wrt-match') ? 'rt-check' : 'rt-apply');
        return;
      }
      if (e.target.closest('.w-fields input') && e.key === 'Enter') {
        e.preventDefault();
        if (
          !e.target.closest('.w-fields') ||
          !e.target.reportValidity() ||
          !e.target.closest('.w-event').querySelector('.w-invalid').hidden
        )
          return;
        edit(st.editing);
        action('edit-' + e.target.closest('.w-event').dataset.item)?.focus({ preventScroll: true });
        return;
      }
      if (e.target === $('prompt') && e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        interpret(null, e.ctrlKey || e.metaKey);
      }
    });
    host.addEventListener('focusin', (e) => {
      if (compact.matches && e.target === $('prompt') && !st.tall) {
        st.tall = true;
        layout();
      }
    });
    function key(e) {
      if (!st.active || e.defaultPrevented || e.isComposing || $('dialog').open) return;
      if (
        st.multi &&
        /^w-system-[0-2]$/.test(e.target.id) &&
        e.key.toLowerCase() === 'l' &&
        e.shiftKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey
      ) {
        e.preventDefault();
        if (!e.repeat) {
          command('multi');
          action('multi').focus({ preventScroll: true });
        }
        return;
      }
      if (e.key === 'Escape' && S.LiveMotionView.active(st)) {
        command('mv-back');
        return;
      }
      if (e.key === 'Escape' && S.WalkReturnView.active(st)) {
        command('rt-back');
        return;
      }
      if (e.key === 'Escape' && S.DepthView.active(st)) {
        command('dp-back');
        $('surface').focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Escape' && S.OralView.active(st)) {
        command('ol-back');
        $('surface').focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Escape' && (S.GasView.active(st) || S.LiverView.active(st) || S.TubuleView.active(st))) {
        command(S.LiverView.active(st) ? 'hv-back' : S.TubuleView.active(st) ? 'tu-back' : 'ga-back');
        $('surface').focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Escape' && (S.VoidView.active(st) || S.BodyResponseView.active(st))) {
        command(S.VoidView.active(st) ? 'vo-back' : 'rx-back');
        $('surface').focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Escape' && S.ThermalView.active(st)) {
        command('ht-back');
        $('surface').focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Escape' && S.MuscleOxygenView.active(st)) {
        command('oxy-back');
        $('surface').focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Escape' && S.HandView.active(st)) {
        command('hand-back');
        $('surface').focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Escape' && S.StancePairView.active(st)) {
        command('pace-back');
        $('surface').focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Escape' && S.AchillesView.active(st)) {
        command('achilles-back');
        $('surface').focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Escape' && e.target.id === 'w-section-depth') {
        command('section-off');
        return;
      }
      // Keep keyboard control after dragging the phase scrubber. Arrow
      // keys still belong to the native range input.
      if (st.sequence && (e.target.id === 'w-sequence-position' || e.target.matches?.('.w-scrub, [data-w-spark]'))) {
        // Home at zero and End at the limit need not produce an input event.
        // Freeze playback even on the first frame of a newly started gesture.
        if (e.target.id === 'w-sequence-position' && ['Home', 'End'].includes(e.key)) play(false);
        if (!['x', 'u', 'w', 'c', 'f', 'l', 'escape', ' '].includes(e.key.toLowerCase())) return;
      } else if (['w-stride-position', 'w-reach-position'].includes(e.target.id)) {
        if (!['x', 'u', 'w', 'g', 'q', 'e', 'c', 's', 'l', 'escape'].includes(e.key.toLowerCase())) return;
      } else if (e.target.closest?.('input,textarea,select,[contenteditable=true]')) return;
      if (e.key === 'Escape') {
        if (st.organs) {
          command('pair-organs');
          return;
        }
        if (st.lens) {
          command('lens-close');
          return;
        }
        if (st.expanded) command('expand');
        else if (st.tall) {
          st.tall = false;
          layout();
        } else if (st.part) command('deselect');
        else if (st.section) command('section-off');
        else if (st.reach) command('reach-stop');
        else if (st.sequence) command('sequence-stop');
        else if (st.view.zoom !== 1 && st.view.zoom !== st.stride?.motionZoom) command('home');
        else if (st.stride) command('stride-stop');
        else if (st.pair) command('pair');
        else if (st.multi) command('multi');
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const lab = e.key.toLowerCase() === 'k' ? 'labs' : S.WorldLabs.shortcut(e.key, e.shiftKey);
      if (lab) {
        e.preventDefault();
        if (!e.repeat) command(lab);
        return;
      }
      if (e.key.toLowerCase() === 'x') {
        e.preventDefault();
        if (!e.repeat) command('sequence');
        return;
      }
      if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        if (!e.repeat) command('tab-environment');
        return;
      }
      if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (!e.repeat) command('rollout-lab');
        return;
      }
      if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        if (!e.repeat) command('meal-lab');
        return;
      }
      if (e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (!e.repeat) command('sensor-lab');
        return;
      }
      if (e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (!e.repeat) command('fork');
        return;
      }
      if (e.key.toLowerCase() === 'u') {
        e.preventDefault();
        if (!e.repeat) command('reach');
        return;
      }
      if (e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (!e.repeat) command('stride');
        return;
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!e.repeat) {
          if (!st.section) tab('layers');
          command(st.section ? 'section-off' : 'section-1');
        }
        return;
      }
      if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        if (!e.repeat) command('pair');
        return;
      }
      if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (!e.repeat) command(e.shiftKey ? 'multi' : st.lens ? 'lens-close' : 'lens');
        return;
      }
      if (e.key === '/' || e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.key === '/') {
          tab('entry');
          $('prompt').focus();
        } else command('atlas');
      }
      if (e.key === ' ' && !e.target.closest?.('button')) {
        e.preventDefault();
        command('play');
      }
    }
    function mount(deferScene = false) {
      const thermal = stage?.thermalState();
      const live = stage?.liveState();
      const recovery = stage?.recoveryState();
      if (stage) {
        play(false);
        stage.dispose();
        speech?.abort();
      }
      revision++;
      st.l = V.strings(document.documentElement.lang === 'ko');
      host.innerHTML = V.markup(st.l);
      host.lang = st.l.ko ? 'ko' : 'en';
      outlook = S.WorldOutlook.create(host, st, {
        setTime,
        preferences: outlook?.preferences(),
        full: (request) => panels.open('rollout-lab', request),
        pair: (pairTime) => panels.open('calibration-lab', { tissue: true, mealUpdate: true, mealPair: true, pairTime }),
      });
      issued = S.IssuedView.create(host, st, {
        play,
        setTime,
        metric,
        focus: () => {
          outlook.update();
          $('surface').focus({ preventScroll: true });
        },
      });
      panels = S.WorldPanels.create(host, st, {
        pack,
        toast,
        remember,
        compute,
        values,
        add,
        restoreScenario,
        applyPlan,
        mealPrompt(text, lab) {
          tab('entry');
          const field = $('prompt');
          if (!text || field.value.trim()) return field.focus();
          $('append').checked = st.events.length > 0;
          const phrase = {
            'jets-compare-lab': t('식사량 비교해 줘', 'compare meal sizes'),
            'jets-tour-lab': t('몸속 여행 재생해줘', 'play the body tour'),
            'jets-body-lab': t('몸속 여행 보여줘', 'show body journey'),
            'jets-dwell-lab': t('혈중 체류 보여줘', 'show blood residence'),
            'jets-journey-lab': t('몸속 경로 보여줘', 'show meal journey'),
            'jets-map-lab': t('유입 지도 보여줘', 'show entry map'),
          };
          field.value = text + ', ' + (phrase[lab] ?? t('한 끼 추적 보여줘', 'show meal origins'));
          interpret();
        },
        applyHome(day, key) {
          remember();
          message('');
          Object.assign(st, zero(), {
            start: day.start,
            person: clone(day.person),
            events: clone(day.events),
            assumed: day.events.map(() => []),
            minute: day.at,
            horizon: day.run.n,
            focus: -1,
            metric: key,
            part: null,
            tall: false,
            expanded: false,
            editing: -1,
          });
          $('prompt').value = '';
          $('append').checked = false;
          compute();
          setTime(day.at);
          if (compact.matches) tab('results');
          toast(
            t(
              '집에서 한 활동을 적용했습니다. 실행 취소로 복원하세요.',
              'Home applied. Undo restores the prior schedule.',
            ),
          );
        },
        applyIntake(plan) {
          applyPlan({ ...plan, view: 'sequence' });
          play(false);
          if (!st.multi) command('multi');
          setTime(plan.inspect);
        },
        changeProfile,
        applyPathway,
        applyFuture,
        assumption,
        compareLevel,
        compareSweat,
        compareSleep,
        warningsForRuns,
        replay,
        metric,
        setTime,
        play,
        graphFeature,
        errorText,
        rangeInput,
        eventFields,
        stageInfo: () => stage.info(),
        resumeMotion: () => stage?.reveal(),
        exitView,
        exportHtml: config.exportHtml,
      });
      panels.packChange(pack.info());
      stage = Stage.stage(host, st, {
        moleculeFrames: panels.moleculeFrames,
        brainFrames: panels.brainFrames,
        covered:
          deferScene ||
          ['#world/jets', '#world/jets/tube', '#world/jets/grid', '#world/jets/study', '#world/jets/meal', '#world/jets/map', '#world/jets/journey', '#world/jets/dwell', '#world/jets/body', '#world/jets/tour', '#world/jets/compare'].includes(location.hash) ||
          ['#world/beats', '#world/beats/train', '#world/beats/study'].includes(location.hash) ||
          !!S.HanRoute.readLink(location.hash) ||
          [
            '#world/plasma',
            '#world/appearance',
            '#world/brain',
            '#world/brain/slices',
            '#world/brain/study',
            '#world/brain/motor',
            '#world/brain/motor/study',
            '#world/brain/motor/sequence',
            '#world/brain/motor/sequence/edit',
            '#world/brain/motor/sequence/study',
            '#world/brain/motor/time',
            '#world/brain/motor/time/edit',
            '#world/brain/motor/time/study',
            '#world/brain/motor/left-hand',
            '#world/brain/motor/right-hand',
            '#world/brain/motor/left-foot',
            '#world/brain/motor/right-foot',
            '#world/brain/motor/tongue',
            '#world/glut3',
            '#world/glut3/site',
            '#world/glut3/density',
            '#world/glut3/compare',
            '#world/home',
            '#world/compose',
            '#world/night',
            '#world/bed',
            '#world/overnight',
            '#world/bite',
            '#world/swallow',
            '#world/food-trace',
            '#world/motility',
            '#world/airflow',
            '#world/air-trace',
            '#world/face-air',
            '#world/breeze',
            '#world/face',
            '#world/pupil',
            '#world/forehead',
            '#world/dew',
            '#world/wipe',
            '#world/walk-timing',
            '#world/stroll',
            '#world/han-river',
            '#world/seonyudo-park',
            '#world/walk-path',
            '#world/home-pancreas',
            '#world/home-duct',
            '#world/home-slice',
            '#world/home-bladder',
            '#world/balcony',
            '#world/balcony-rain',
            '#world/balcony-snow',
            '#world/dinner',
            '#world/meal-time',
            '#world/urine-trace',
          ].includes(location.hash),
        toast,
        values,
        metric,
        layer,
        command,
        play,
        setTime,
        addHeat,
        scheduleVoid,
        addCycling,
        undo,
        layersChanged: () => {
          if (
            st.active &&
            (!location.hash ||
              handLink(location.hash) ||
              S.DepthView.path(location.hash) || S.MotionCatalog?.path(location.hash) || S.MuscleFollow.path(location.hash) || S.SoleSupport.path(location.hash) ||
              [
                '#world',
                '#world/layers',
                '#world/tract',
                '#world/chest',
                '#world/heart',
                '#world/pulse',
                '#world/perfusion',
                '#world/meal-flow',
                '#world/oxygen',
                '#world/response', '#world/label',
                '#world/void', '#world/recovery', '#world/motion', '#world/motion/compare', '#world/motion/compare/evidence',
                '#world/motion/layers', '#world/motion/compare/layers', '#world/motion/compare/evidence/layers', '#world/motion/compare/breaks', '#world/motion/compare/breaks/layers',
                '#world/motion/compare/day', '#world/motion/compare/day/layers', ...S.MotionTract.routes, ...S.MotionSwallow.routes, S.MotionBite.route, S.BiteTrace.route, S.BitePassage.route, S.MealTempo.route,
                ...S.GasView.routes, ...S.LiverView.routes, ...S.TubuleView.routes,
                '#world/thermal',
                '#world/thermal/fan',
                '#world/thermal/records',
                '#world/thermal/sweat',
                '#world/thermal/patch',
                '#world/thermal/compare',
                '#world/achilles',
                '#world/achilles/speeds',
                '#world/digest',
              ].includes(location.hash))
          )
            homeHash();
        },
      });
      environment = S.Environment.create(host, st, {
        play,
        errorText,
        applyFuture,
        undo,
        papers: () => panels.open('evidence', { topic: 'sources', query: t('풍동', 'wind tunnel') }),
      });
      if (thermal) stage.restoreThermal(thermal);
      if (live) stage.restoreLive(live);
      if (recovery) stage.restoreRecovery(recovery);
      compute();
    }
    // These shareable links open a tool only. Never interpret a URL as
    // an assay value, profile, free-text action or a model download.
    const publicViews = new Map([
      ['#world/home', ['apartment']],
      ['#world/compose', ['apartment', { compose: true }]],
      ['#world/night', ['apartment', { night: true }]],
      ['#world/overnight', ['apartment', { overnight: true }]],
      ['#world/meal-time', ['apartment', { mealTime: true }]],
      ['#world/urine-trace', ['apartment', { mealTime: true, urineTrace: true }]],
      ['#world/bite', ['apartment', { bite: true }]],
      ['#world/swallow', ['apartment', { swallow: true }]],
      ['#world/food-trace', ['apartment', { foodTrace: true }]],
      ['#world/airflow', ['apartment', { airflow: true }]],
      ['#world/air-trace', ['apartment', { airTrace: true }]],
      ['#world/face-air', ['apartment', { airTrace: 'face' }]],
      ['#world/breeze', ['apartment', { breeze: true }]],
      ['#world/motility', ['apartment', { foodTrace: true, gastric: true }]],
      ['#world/face', ['apartment', { face: true }]],
      ['#world/pupil', ['apartment', { pupil: true }]],
      ['#world/forehead', ['apartment', { forehead: true }]],
      ['#world/dew', ['apartment', { dew: true }]],
      ['#world/wipe', ['apartment', { wipe: true }]],
      ['#world/walk-timing', ['apartment', { timing: true }]],
      ['#world/stroll', ['apartment', { stroll: true }]],
      ['#world/han-river', ['apartment', { park: 'nodeul' }]],
      ['#world/seonyudo-park', ['apartment', { park: 'seonyudo' }]],
      ['#world/walk-path', ['apartment', { stroll: 'custom' }]],
      ['#world/home-pancreas', ['apartment', { windowPart: 'FJ2629' }]],
      ['#world/home-slice', ['apartment', { windowPart: 'FJ2428', sliceAxis: 1 }]],
      ['#world/home-bladder', ['apartment', { windowPart: 'FJ3149', sliceAxis: 1 }]],
      ['#world/home-duct', ['apartment', { windowPart: 'FJ2630' }]],
      ['#world/balcony', ['apartment', { balcony: true }]],
      ['#world/balcony-rain', ['apartment', { balcony: true, sky: 'rain' }]],
      ['#world/balcony-snow', ['apartment', { balcony: true, sky: 'snow' }]],
      ['#world/dinner', ['apartment', { dinner: true }]],
      ['#world/bed', ['apartment', { bed: true }]],
      ['#world/labs', ['labs']],
      ['#world/rhythm', ['rhythm-lab']],
      ['#world/rhythm-sync', ['rhythm-lab', { record: true }]],
      ['#world/rhythm-evidence', ['rhythm-lab', { evidence: true }]],
      ['#world/timeline', ['timeline-lab']],
      ['#world/dynamics', ['timeline-lab', { training: true }]],
      ['#world/feedback', ['timeline-lab', { feedback: true }]],
      ['#world/timeline-evidence', ['timeline-lab', { evidence: true }]],
      ['#world/local-fit', ['timeline-lab', { local: true }]],
      ['#world/intake', ['intake-lab']],
      ['#world/passage', ['intake-lab', { passage: true }]],
      ['#world/repeats', ['intake-lab', { repeats: true }]],
      ['#world/intake-evidence', ['intake-lab', { evidence: true }]],
      ['#world/wrist', ['wrist-lab']],
      ['#world/wrist-forecast', ['wrist-forecast']],
      ['#world/meal-clock', ['wrist-forecast', { mode: 'clock' }]],
      ['#world/meal-clock-evidence', ['wrist-forecast', { study: 'clock', mode: 'clock', evidence: true }]],
      ['#world/future-log', ['wrist-forecast', { mode: 'future' }]],
      ['#world/wrist-replication', ['wrist-forecast', { study: 'pulse', evidence: true }]],
      ['#world/wrist-evidence', ['wrist-forecast', { evidence: true }]],
      ['#world/wrist-slice', ['wrist-lab', { scene: 'slice' }]],
      ['#world/pancreas', ['challenge-lab', { pancreas: true }]],
      ['#world/pancreas-cut', ['challenge-lab', { pancreas: true, cutaway: true }]],
      ['#world/pancreatic-duct', ['challenge-lab', { pancreas: true, duct: true }]],
      ['#world/islet', ['challenge-lab', { scope: true }]],
      ['#world/islet-sections', ['challenge-lab', { scope: true, sections: true }]],
      ['#world/islet-network', ['challenge-lab', { scope: true, sections: { network: true } }]],
      [
        '#world/islet-trace',
        ['challenge-lab', { scope: true, sections: { trace: { path: 232, percent: 25 } } }],
      ],
      ['#world/islet-depth', ['challenge-lab', { blood: true, depth: true }]],
      ['#world/blood-response', ['challenge-lab', { blood: true }]],
      [
        '#world/blood-partial',
        ['challenge-lab', { blood: true, entered: [Math.log(1.7), null, null, null] }],
      ],
      ['#world/blood-transfer', ['challenge-lab', { blood: true, section: 3 }]],
      ['#world/blood-bands', ['challenge-lab', { blood: true, section: 4, curve: 90, bands: true }]],
      ['#world/blood-curve', ['challenge-lab', { blood: true, section: 4 }]],
      ['#world/blood-training', ['challenge-lab', { blood: true, section: 2 }]],
      ['#world/glucose', ['challenge-lab']],
      ['#world/glucose-evidence', ['challenge-lab', { evaluation: true }]],
      ['#world/visit-memory', ['prior-lab']],
      ['#world/visit-routes', ['prior-lab', { routes: true }]],
      ['#world/visit-evidence', ['prior-lab', { evidence: true }]],
      ['#world/metabolism', ['humet-lab']],
      ['#world/paired-meals', ['observer-lab']],
      ['#world/meal-learning', ['meal-learn']],
      ['#world/forecast', ['rollout-lab']],
      ['#world/meal-flow/study', ['meal-flow-study']],
      ['#world/urine-signal', ['urine-signal']],
      ['#world/urine-signal/chocolate', ['urine-signal', { drink: 1 }]],
      ['#world/urine-signal/fat', ['urine-signal', { drink: 2 }]],
      ['#world/urine-signal/spot', ['urine-signal', { model: 'both' }]],
      ['#world/urine-signal/errors', ['urine-signal', { tab: 1 }]],
      ['#world/urine-signal/day', ['urine-signal', { tab: 2 }]],
      ['#world/urine-signal/forecast', ['urine-signal', { tab: 4 }]],
      ['#world/urine-signal/hour', ['urine-signal', { tab: 4, example: true }]],
      ['#world/urine-signal/accuracy', ['urine-signal', { tab: 4, page: 'accuracy' }]],
      ['#world/urine-signal/load', ['urine-signal', { tab: 3 }]],
      ['#world/urine-signal/study', ['urine-signal', { tab: 3, page: 'study' }]],
      ['#world/tilt', ['tilt']],
      ['#world/tilt/down', ['tilt', { dir: 'down' }]],
      ['#world/tilt/heart', ['tilt', { view: 'heart' }]],
      ['#world/tilt/study', ['tilt', { view: 'study' }]],
      ['#world/tilt/interview', ['tilt', { view: 'interview' }]],
      ['#world/meal-heart', ['meal-heart']],
      ['#world/meal-heart/compare', ['meal-heart', { tab: 2 }]],
      ['#world/meal-heart/record', ['meal-heart', { tab: 1 }]],
      ['#world/meal-heart/neural', ['meal-heart', { model: 'neural' }]],
      ['#world/kidney', ['kidney']],
      ['#world/trial', ['exposure', { tab: 'cohort' }]],
      ['#world/trial/effisaem', ['exposure', { tab: 'cohort', trialPage: 'joint' }]],
      ['#world/trial/age-gap', ['exposure', { tab: 'cohort', trialPage: 'joint', byAge: true }]],
      ['#world/trial/matched', ['exposure', { tab: 'cohort', trialPage: 'matching' }]],
      ['#world/trial/design', ['exposure', { tab: 'cohort', trialPage: 'design' }]],
      ['#world/trial/randomized', ['exposure', { tab: 'cohort', trialPage: 'parallel' }]],
      ['#world/trial/individual', ['exposure', { tab: 'cohort', trialPage: 'individual' }]],
      ['#world/trial/variation', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'variation' }]],
      ['#world/trial/fasting', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'fasting' }]],
      ['#world/trial/visits', ['exposure', { tab: 'cohort', trialPage: 'records', trialSection: 'visits' }]],
      ['#world/trial/linkage', ['exposure', { tab: 'cohort', trialPage: 'records', trialSection: 'linkage' }]],
      ['#world/trial/equity', ['exposure', { tab: 'cohort', trialPage: 'records', trialSection: 'equity' }]],
      ['#world/trial/transport', ['exposure', { tab: 'cohort', trialPage: 'records', trialSection: 'transport' }]],
      ['#world/trial/blood-draw', ['exposure', { tab: 'cohort', trialPage: 'records', trialSection: 'blood-draw' }]],
      ['#world/trial/plasma-check', ['exposure', { tab: 'cohort', trialPage: 'records', trialSection: 'plasma-check' }]],
      ['#world/trial/sampling-check', ['exposure', { tab: 'cohort', trialPage: 'records', trialSection: 'sampling-check' }]],
      ['#world/trial/dapagliflozin', ['exposure', { tab: 'cohort', trialPage: 'records', trialSection: 'oral' }]],
      ['#world/trial/pilot', ['exposure', { tab: 'cohort', trialPage: 'records', trialSection: 'pilot' }]],
      ['#world/trial/replay', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'transfer', trialSection: 'person' }]],
      ['#world/trial/population', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'transfer', trialSection: 'cohort' }]],
      ['#world/trial/transfer', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'transfer', trialSection: 'study' }]],
      ['#world/trial/peaks', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'transfer', trialSection: 'plasma' }]],
      ['#world/trial/pioneer', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'pioneer' }]],
      ['#world/trial/followup', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'followup' }]],
      ['#world/trial/renal', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'kidney' }]],
      ['#world/trial/validation', ['exposure', { tab: 'cohort', trialPage: 'evidence' }]],
      ['#world/trial/screening', ['exposure', { tab: 'cohort', trialPage: 'screening' }]],
      ['#world/trial/intersections', ['exposure', { tab: 'cohort', intersections: true }]],
      ['#world/trial/response', ['exposure', { tab: 'cohort', targets: true }]],
      ['#world/trial/korea', ['exposure', { tab: 'cohort', trialPage: 'evidence', korea: true }]],
      ['#world/trial/response/individual', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'targets' }]],
      ['#world/trial/order', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'levels', order: true }]],
      ['#world/trial/levels', ['exposure', { tab: 'cohort', trialPage: 'individual', trialLens: 'levels' }]],
      ['#world/trial/calibration', ['exposure', { tab: 'cohort', trialPage: 'evidence', calibration: true }]],
      ['#world/trial/paths', ['exposure', { tab: 'cohort', trialPage: 'evidence', paths: true }]],
      ['#world/trial/subgroups', ['exposure', { tab: 'cohort', trialPage: 'evidence', within: true }]],
      ['#world/trial/resampling', ['exposure', { tab: 'cohort', trialPage: 'evidence', resampling: true }]],
      ['#world/exposure/cohort', ['exposure', { tab: 'cohort' }]],
      ['#world/exposure/patients', ['exposure', { tab: 'cohort' }]],
      ['#world/exposure', ['exposure']],
      ['#world/exposure/blood', ['exposure', { tab: 'blood', layer: 'blood' }]],
      ['#world/exposure/target', ['exposure', { tab: 'kidney', layer: 'pocket' }]],
      ['#world/exposure/kidney', ['exposure', { tab: 'kidney', layer: 'abdomen' }]],
      ['#world/exposure/day', ['exposure', { tab: 'kidney', day: true }]],
      ['#world/exposure/tracer', ['exposure', { tab: 'tracer' }]],
      ['#world/exposure/interactions', ['exposure', { tab: 'interactions' }]],
      ['#world/exposure/response', ['exposure', { tab: 'response' }]],
      ...['median', 'external', 'change', 'update', 'ogtt', 'clamp', 'visit'].map((response) => [
        '#world/exposure/response/' + response,
        ['exposure', { tab: 'response', response }],
      ]),
      ...Object.entries({
        reference: 'chen', 'reference/jiang': 'jiang',
        sampling: 'seman25', 'sampling/zhao': 'zhao25', 'sampling/renal': 'jp_normal',
        recovery: 'reg15_25', 'recovery/1245.2': 'reg2_25', 'recovery/1245.4': 'reg4_10',
        carryover: 'daily', 'carryover/triple': 'triple', 'carryover/evogliptin': 'evo',
        early: 'sheng', 'early/rifampicin': 'rif', 'early/gemfibrozil': 'gem',
        'early/probenecid': 'prob', 'early/verapamil': 'vera',
      }).map(([sub, course]) => ['#world/exposure/' + sub, ['exposure', { tab: 'course', course }]]),
      ['#world/exposure/pet', ['exposure', { tab: 'pet' }]],
      ['#world/exposure/pet/blood', ['exposure', { tab: 'pet', given: true }]],
      ['#world/exposure/circulation', ['exposure', { tab: 'circulation' }]],
      ...Object.entries({
        rifampicin: 'rif',
        probenecid: 'prob',
        gemfibrozil: 'gem',
        verapamil: 'vera',
        renal: 'jp_severe',
        japan: 'jp_severe',
        macha: 'ckd_severe',
      }).map(([label, circulation]) => [
        '#world/exposure/circulation/' + label,
        ['exposure', { tab: 'circulation', circulation }],
      ]),
      ['#world/exposure/paired', ['exposure', { tab: 'paired' }]],
      ...['rifampicin', 'gemfibrozil', 'verapamil', 'probenecid'].map((pair) => [
        '#world/exposure/paired/' + pair,
        ['exposure', { tab: 'paired', pair }],
      ]),
      ['#world/exposure/forecast', ['exposure', { tab: 'forecast' }]],
      ['#world/exposure/cases', ['exposure', { tab: 'cases' }]],
      ['#world/exposure/cases/fed', ['exposure', { tab: 'cases', studyGroup: 'li_fed' }]],
      ['#world/exposure/cases/control', ['exposure', { tab: 'cases', studyGroup: 'gem0' }]],
      ['#world/exposure/cases/renal', ['exposure', { tab: 'cases', studyGroup: 'test_severe' }]],
      ['#world/exposure/routes', ['exposure', { tab: 'routes' }]],
      ['#world/exposure/routes/miss', ['exposure', { tab: 'routes', routePreset: 'miss' }]],
      ['#world/exposure/routes/collection', ['exposure', { tab: 'routes', routePreset: 'early' }]],
      ['#world/exposure/routes/day5', ['exposure', { tab: 'routes', routePreset: 'fifth' }]],
      ['#world/exposure/routes/liver', ['exposure', { tab: 'routes', routePreset: 'liver' }]],
      ['#world/exposure/evidence', ['exposure', { tab: 'evidence' }]],
      ['#world/kidney/mri', ['renal-mri']],
      ['#world/kidney/mri/left', ['renal-mri', { side: 1 }]],
      ['#world/kidney/mri/input', ['renal-mri', { view: 'input' }]],
      ['#world/kidney/mri/physics', ['renal-mri', { view: 'physics' }]],
      ['#world/kidney/mri/body', ['renal-mri', { layer: 'trunk' }]],
      ['#world/kidney/mri/study', ['renal-mri', { view: 'study' }]],
      ['#world/kidney/pressure', ['kidney', { mode: 'pressure' }]],
      ['#world/kidney/flow', ['kidney', { mode: 'flow' }]],
      ['#world/kidney/change', ['kidney', { mode: 'change', scale: 0.5 }]],
      ['#world/kidney/section', ['kidney', { cut: 44 }]],
      ['#world/kidney/body', ['kidney', { tab: 'body' }]],
      ['#world/kidney/right', ['kidney', { tab: 'body', side: 1 }]],
      ['#world/kidney/peak', ['kidney', { tab: 'body', peak: true }]],
      ['#world/kidney/split', ['kidney', { tab: 'body', source: 'rest', scale: 0.5, mode: 'change' }]],
      ['#world/kidney/arrival', ['kidney', { tab: 'time' }]],
      ['#world/kidney/supply', ['kidney', { tab: 'supply' }]],
      ['#world/kidney/stress', ['kidney', { tab: 'people' }]],
      ['#world/kidney/doppler', ['kidney', { tab: 'people', study: 'velocity' }]],
      ['#world/kidney/meal', ['kidney', { tab: 'people', study: 'meal' }]],
      ['#world/power', ['joint-power']],
      ['#world/power/down', ['joint-power', { degrees: -10, joint: 1 }]],
      ['#world/power/up', ['joint-power', { degrees: 10, joint: 2 }]],
      ['#world/power/hip', ['joint-power', { degrees: 10, joint: 0, focus: 'joint', layer: 'muscle' }]],
      ['#world/power/level', ['joint-power', { degrees: 0, joint: 2 }]],
      ['#world/power/knee', ['joint-power', { degrees: -10, joint: 1, focus: 'joint', layer: 'skeleton' }]],
      ['#world/power/split', ['joint-power', { degrees: 10, joint: 2, focus: 'legs', layer: 'split' }]],
      ['#world/power/work', ['joint-power', { tab: 'work' }]],
      ['#world/power/transfer', ['joint-power', { example: true }]],
      ['#world/power/overlay', ['joint-power', { example: true, reveal: true }]],
      ['#world/power/file', ['joint-power', { tab: 'file' }]],
      ['#world/power/test', ['joint-power', { tab: 'test' }]],
      ['#world/power/direct', ['joint-power', { tab: 'test', design: 'direct' }]],
      ['#world/daily', ['daily']],
      ['#world/daily/start', ['daily', { key: 'start' }]],
      ['#world/daily/stop', ['daily', { key: 'stop' }]],
      ['#world/daily/return', ['daily', { key: 'return' }]],
      ['#world/daily/walk', ['daily', { key: 'walk' }]],
      ['#world/daily/stand', ['daily', { key: 'stand' }]],
      ['#world/daily/sit', ['daily', { key: 'sit' }]],
      ['#world/daily/lie', ['daily', { key: 'lie' }]],
      ['#world/daily/shuffle', ['daily', { key: 'shuffle' }]],
      ['#world/daily/up', ['daily', { key: 'up' }]],
      ['#world/daily/down', ['daily', { key: 'down' }]],
      ['#world/daily/split', ['daily', { layer: 'split' }]],
      ['#world/daily/forecast', ['daily', { tab: 'forecast' }]],
      ['#world/daily/context', ['daily', { tab: 'forecast', blend: 'context' }]],
      ['#world/daily/online', ['daily', { tab: 'forecast', blend: 'online' }]],
      ['#world/daily/manual', ['daily', { tab: 'forecast', blend: 'manual' }]],
      ['#world/daily/change', ['daily', { tab: 'change', seconds: 45 }]],
      ['#world/daily/file', ['daily', { tab: 'file' }]],
      ['#world/daily/results', ['daily', { tab: 'results' }]],
      ['#world/effort', ['effort']],
      ['#world/effort/emg', ['effort', { layer: 'emg', seconds: 15, input: 'emg', tab: 'sensor' }]],
      ['#world/effort/motion', ['effort', { layer: 'sensors', seconds: 15, input: 'motion', tab: 'sensor' }]],
      ['#world/effort/pulse', ['effort', { layer: 'chest', seconds: 60, update: 'pulse', metric: 4, tab: 'feedback' }]],
      ['#world/effort/network', ['effort', { seconds: 120, initial: 'network' }]],
      ['#world/effort/ride', ['effort', { before: 15, after: 16, seconds: 15, input: 'fusion' }]],
      ['#world/effort/stairs', ['effort', { before: 19, after: 20, seconds: 15, input: 'emg' }]],
      ['#world/effort/blind', ['effort', { layer: 'emg', seconds: 120, blind: true, input: 'emg' }]],
      ['#world/effort/clock', ['effort', { tab: 'clock', seconds: 45 }]],
      ['#world/effort/clock/edit', ['effort', { tab: 'clock', layer: 'emg', seconds: 15, rolling: 'edit' }]],
      ['#world/effort/clock/network', ['effort', { tab: 'clock', layer: 'chest', seconds: 90, initial: 'network' }]],
      ['#world/effort/clock/results', ['effort', { tab: 'clock', layer: 'sensors', seconds: 15, rolling: 'scores' }]],
      ['#world/effort/clock/onset', ['effort', { tab: 'clock', layer: 'emg', site:6, seconds: 15, rolling: 'onset' }]],
      ['#world/effort/clock/onset/later', ['effort', { tab: 'clock', layer: 'sensors', recorder:3, seconds: 30, rolling: 'onset', onsetModel:'network' }]],
      ['#world/effort/clock/onset/file', ['effort', { tab: 'clock', layer: 'sensors', seconds: 15, rolling: 'onset', onsetFile:true }]],
      ['#world/effort/clock/alerts', ['effort', { tab: 'clock', layer: 'sensors', seconds: 15, rolling: 'alerts' }]],
      ['#world/effort/edit', ['effort', { tab: 'edit' }]],
      ['#world/effort/study', ['effort', { tab: 'study', layer: 'single', seconds: 15, input: 'emg', trial: 'sensor' }]],
      ['#world/stairs', ['stairs']],
      ['#world/stairs/down', ['stairs', { directionOverride: 'down' }]],
      ['#world/stairs/knee', ['stairs', { layer: 'knee' }]],
      ['#world/stairs/feet', ['stairs', { layer: 'feet' }]],
      ['#world/stairs/muscle', ['stairs', { layer: 'muscle' }]],
      ['#world/stairs/vessels', ['stairs', { layer: 'vessels' }]],
      ['#world/stairs/chest', ['stairs', { layer: 'chest', tab: 'body' }]],
      ['#world/stairs/response', ['stairs', { tab: 'body' }]],
      ['#world/stairs/meal', ['stairs', { tab: 'meal' }]],
      ['#world/stairs/study', ['stairs', { layer: 'knee', tab: 'study' }]],
      ['#world/cooldown', ['cooldown']],
      ['#world/cooldown/cuff', ['cooldown', { layer: 'cuff', metric: 'sbp' }]],
      ['#world/cooldown/section', ['cooldown', { layer: 'section' }]],
      ['#world/cooldown/pads', ['cooldown', { layer: 'pads' }]],
      ['#world/cooldown/chest', ['cooldown', { layer: 'chest' }]],
      ['#world/cooldown/stride', ['cooldown', { layer: 'stride' }]],
      ['#world/cooldown/replay', ['cooldown', { step: 0 }]],
      ['#world/cooldown/update', ['cooldown', { step: 1, layer: 'cuff' }]],
      ['#world/cooldown/study', ['cooldown', { results: true }]],
      ['#world/exercise-step', ['exercise-step']],
      ['#world/exercise-step/mask', ['exercise-step', { layer: 'mask' }]],
      ['#world/exercise-step/meter', ['exercise-step', { layer: 'meter' }]],
      ['#world/exercise-step/replay', ['exercise-step', { replay: true }]],
      ['#world/exercise-step/update', ['exercise-step', { replay: true, reveal: 2, layer: 'chest' }]],
      ['#world/exercise-step/study', ['exercise-step', { results: true }]],
      ['#world/sensor-trend', ['sensor-trend']],
      ['#world/sensor-trend/device', ['sensor-trend', { layer: 'open' }]],
      ['#world/sensor-trend/study', ['sensor-trend', { results: true }]],
      ['#world/meal-ride', ['meal-ride']],
      ['#world/meal-ride/fiber', ['meal-ride', { layer: 'fiber' }]],
      ['#world/meal-ride/sarcomere', ['meal-ride', { layer: 'unit' }]],
      ['#world/meal-ride/glut4', ['meal-ride', { layer: 'glut' }]],
      ['#world/cycle-breath', ['cycle-breath']],
      ['#world/calibration', ['calibration-lab']],
      ['#world/calibration/tissue', ['calibration-lab', { tissue: true }]],
      ['#world/calibration/devices', ['calibration-lab', { tissue: true, agreement: true }]],
      ['#world/calibration/devices/bath', ['calibration-lab', { tissue: true, agreement: true, external: true }]],
      ['#world/calibration/meals/five', ['calibration-lab', { tissue: true, mealUpdate: true, mealFive: true }]],
      ['#world/calibration/meals/pair', ['calibration-lab', { tissue: true, mealUpdate: true, mealPair: true }]],
      ['#world/calibration/meals/next', ['calibration-lab', { tissue: true, mealUpdate: true, mealHour: true, mealDay: true, mealPath: true, mealNext: true }]],
      ['#world/calibration/meals/path', ['calibration-lab', { tissue: true, mealUpdate: true, mealHour: true, mealDay: true, mealPath: true }]],
      ['#world/calibration/meals/day', ['calibration-lab', { tissue: true, mealUpdate: true, mealHour: true, mealDay: true }]],
      ['#world/calibration/meals/hour', ['calibration-lab', { tissue: true, mealUpdate: true, mealHour: true }]],
      ['#world/calibration/meals/update', ['calibration-lab', { tissue: true, mealUpdate: true }]],
      ['#world/calibration/meals', ['calibration-lab', { tissue: true, foodStudy: true }]],
      ['#world/calibration/meals/single', ['calibration-lab', { tissue: true, foodStudy: true, foodSection: 'meals' }]],
      ['#world/calibration/meals/edit', ['calibration-lab', { tissue: true, foodStudy: true, foodSection: 'edit' }]],
      ['#world/pathway', ['pathway-lab']],
      ['#world/absorption', ['absorption-lab']],
      ['#world/liquid-order', ['liquid-lab']],
      ['#world/jets', ['jets-lab']],
      ['#world/jets/tube', ['jets-tube-lab']],
      ['#world/jets/grid', ['jets-grid-lab']],
      ['#world/jets/meal', ['jets-meal-lab']],
      ['#world/jets/map', ['jets-map-lab']],
      ['#world/jets/journey', ['jets-journey-lab']],
      ['#world/jets/dwell', ['jets-dwell-lab']],
      ['#world/jets/body', ['jets-body-lab']],
      ['#world/jets/tour', ['jets-tour-lab']],
      ['#world/jets/compare', ['jets-compare-lab']],
      ['#world/jets/study', ['jets-study-lab']],
      ['#world/beats', ['beats-lab']],
      ['#world/beats/train', ['beats-train-lab']],
      ['#world/beats/study', ['beats-study-lab']],
      ['#world/tidal', ['tidal-lab']],
      ['#world/tidal/inside', ['tidal-inside-lab']],
      ['#world/tidal/tag', ['tidal-tag-lab']],
      ['#world/expiration', ['expiration-lab']],
      ['#world/expiration/inside', ['expiration-inside-lab']],
      ['#world/expiration/edit', ['expiration-edit-lab']],
      ['#world/expiration/train', ['expiration-train-lab']],
      ['#world/expiration/study', ['expiration-study-lab']],
      ['#world/projection', ['projection-lab']],
      ['#world/projection/head', ['projection-head-lab']],
      ['#world/projection/chest', ['projection-chest-lab']],
      ['#world/projection/abdomen', ['projection-abdomen-lab']],
      ['#world/projection/pelvis', ['projection-pelvis-lab']],
      ['#world/projection/hand', ['projection-hand-lab']],
      ['#world/projection/knees', ['projection-knees-lab']],
      ['#world/projection/feet', ['projection-feet-lab']],
      ['#world/brain', ['brain-lab']],
      ['#world/brain/slices', ['brain-slice-lab']],
      ['#world/brain/study', ['brain-study-lab']],
      ['#world/brain/motor', ['brain-motor-lab']],
      ['#world/brain/motor/study', ['brain-motor-study-lab']],
      ['#world/brain/motor/sequence', ['brain-sequence-lab']],
      ['#world/brain/motor/sequence/edit', ['brain-sequence-edit-lab']],
      ['#world/brain/motor/sequence/study', ['brain-sequence-study-lab']],
      ['#world/brain/motor/time', ['brain-time-lab']],
      ['#world/brain/motor/time/edit', ['brain-time-edit-lab']],
      ['#world/brain/motor/time/study', ['brain-time-study-lab']],
      ['#world/brain/motor/left-hand', ['brain-motor-0-lab']],
      ['#world/brain/motor/right-hand', ['brain-motor-1-lab']],
      ['#world/brain/motor/left-foot', ['brain-motor-2-lab']],
      ['#world/brain/motor/right-foot', ['brain-motor-3-lab']],
      ['#world/brain/motor/tongue', ['brain-motor-4-lab']],
      ['#world/glut3', ['glut3-lab']],
      ['#world/glut3/site', ['glut3-site-lab']],
      ['#world/glut3/density', ['glut3-density-lab']],
      ['#world/glut3/compare', ['glut3-pair-lab']],
      ['#world/plasma', ['plasma-lab']],
      ['#world/appearance', ['appearance-lab']],
      ['#world/specimen', ['pathway-lab', { trace: true }]],
      ['#world/language', ['model']],
    ]);
    function publicDestination(hash) {
      const place = S.HanRoute.readLink(hash);
      return place ? ['apartment', place] : publicViews.get(hash);
    }
    let linkedView = false;
    function exitView() {
      if (!linkedView || !st.active || !publicDestination(location.hash)) return;
      linkedView = false;
      homeHash();
    }
    function homeHash() {
      const motion = stage?.liveState();
      const pin = motion?.split?.pin;
      const intake = motion?.trace
        ? motion.comparison?.breaks?.options?.mode === 'tempo' ? 'tempo' : 'digestion'
        : motion?.bite?.active
          ? motion.bite.passage ? 'bolus' : 'bite'
          : motion?.sip?.active ? (motion.sip.transit ? 'transit' : 'sip') : '';
      const layers = 'layers' + (pin?.named ? '/' + pin.key : '');
      const organ = motion?.layer === 'tract' ? (motion.tract?.cut ? 'bladder' : 'tract') : '';
      const followed = motion?.comparison
        ? (motion.comparison.breaks?.day ? 'compare/day' : motion.comparison.breaks ? 'compare/breaks' : motion.comparison.evidence ? 'compare/evidence' : 'compare') + (motion.split ? '/' + layers : organ ? '/' + organ : intake ? '/' + intake : '')
        : organ || (motion?.split ? layers : motion?.support
        ? 'foot/' + (motion.support.side === 'R' ? 'right' : 'left') + (motion.support.prediction ? '/predict' : '')
        : motion?.following?.key);
      const next = S.DepthView.active(st) ? S.DepthView.link(st) : S.OralView.active(st) ? '#world/label' : S.LiverView.active(st) ? S.LiverView.link(st) : S.TubuleView.active(st) ? S.TubuleView.link(st) : S.GasView.active(st) ? S.GasView.link(st) : S.LiveMotionView.active(st) ? '#world/motion' + (followed ? '/' + followed : '') : S.WalkReturnView.active(st) ? '#world/recovery' : S.VoidView.active(st) ? '#world/void' : S.BodyResponseView.active(st) ? '#world/response' : S.ThermalView.active(st)
        ? '#world/thermal' + (st.thermalRoute || '')
        : S.MuscleOxygenView.active(st)
          ? '#world/oxygen'
          : S.HandView.active(st)
            ? '#world/hand' +
              (st.handAction === 'B5' ? '' : '/' + st.handAction.toLowerCase()) +
              (st.handBody ? '/body' : '')
            : S.StancePairView.active(st)
              ? '#world/achilles/speeds'
              : S.AchillesView.active(st)
                ? '#world/achilles'
                : S.MealFlowView.active(st)
                  ? '#world/meal-flow'
                  : S.PerfusionView.active(st)
                    ? '#world/perfusion'
                    : S.PulseView.active(st)
                      ? '#world/pulse'
                      : st.studyMode
                        ? '#world/heart'
                        : st.multi
                          ? '#world/layers'
                          : ['tract', 'chest', 'digest'].includes(st.preset)
                            ? '#world/' + st.preset
                            : st.preset === 'state' && st.readout === 'hepatic' ? '#world/liver/body' : '#world';
      try {
        root.history.replaceState(root.history.state, '', next);
      } catch {
        // A local HTML export may have an opaque origin.
        location.replace(next);
      }
    }
    function route() {
      const destination = publicDestination(location.hash);
      const layers = location.hash === '#world/layers';
      const gesture = handLink(location.hash),
        withBody = location.hash.endsWith('/body');
      const system = gesture
        ? 'hand'
        : S.DepthView.path(location.hash) || S.MotionCatalog?.path(location.hash) || S.MuscleFollow.path(location.hash) || S.SoleSupport.path(location.hash) ? location.hash.slice(7) : [
              '#world/tract',
              '#world/chest',
              '#world/heart',
              '#world/pulse',
              '#world/perfusion',
              '#world/meal-flow',
              '#world/oxygen',
              '#world/response', '#world/label',
              '#world/void', '#world/recovery', '#world/motion', '#world/motion/compare', '#world/motion/compare/evidence',
              '#world/motion/layers', '#world/motion/compare/layers', '#world/motion/compare/evidence/layers', '#world/motion/compare/breaks', '#world/motion/compare/breaks/layers',
              '#world/motion/compare/day', '#world/motion/compare/day/layers', ...S.MotionTract.routes, ...S.MotionSwallow.routes, S.MotionBite.route, S.BiteTrace.route, S.BitePassage.route, S.MealTempo.route,
              ...S.GasView.routes, ...S.LiverView.routes, ...S.TubuleView.routes,
              '#world/thermal',
              '#world/thermal/fan',
              '#world/thermal/records',
              '#world/thermal/sweat',
              '#world/thermal/patch',
              '#world/thermal/compare',
              '#world/achilles',
              '#world/achilles/speeds',
              '#world/digest',
            ].includes(location.hash)
          ? location.hash.slice(7)
          : null;
      const need =
        layers ||
        !!system ||
        !!destination ||
        location.hash === '#world' ||
        (!location.hash && config.defaultView);
      // A direct body link applies one or more commands synchronously.
      // Build the controls and run first, then paint only the requested view.
      let deferScene = false;
      if (need !== st.active) {
        st.active = need;
        host.hidden = !need;
        shell.toggleAttribute('data-world', need);
        config.setActive(need);
        if (need) {
          if (!stage || st.l.ko !== (document.documentElement.lang === 'ko')) {
            deferScene = !!system || layers;
            mount(deferScene);
          } else {
            layout();
            stage.sync();
            values();
          }
        } else {
          linkedView = false;
          revision++;
          issued?.clear();
          panels.close();
          speech?.abort();
          play(false);
          toast('');
        }
      }
      if (system) {
        linkedView = false;
        if ($('dialog').open) panels.close();
        if (gesture) {
          if (!S.HandView.active(st)) command('hand-open');
          if (st.handAction !== gesture) command('hand-act-' + gesture);
          if (!!st.handBody !== withBody) command('hand-body');
        } else if (system === 'liver/body') {
          command('detail-hepatic');
        } else if (system === 'liver' || system.startsWith('liver/')) {
          if (!S.LiverView.active(st)) command('hv-open');
          if (S.LiverView.link(st) !== '#world/' + system) command('hv-route-' + system);
        } else if (system === 'tubule' || system.startsWith('tubule/')) {
          const mode = system.split('/')[1] || 'tube';
          if (!S.TubuleView.active(st)) command('tu-open');
          if (mode !== st.tubuleMode) command('tu-' + mode);
        } else if (system === 'gas' || system.startsWith('gas/')) {
          const mode = system.split('/')[1] || 'vessel';
          if (!S.GasView.active(st)) command('ga-open');
          if (mode !== st.gasMode) command('ga-' + mode);
        } else if (system === 'motion' || system.startsWith('motion/')) {
          const site = S.MuscleFollow.path('#world/' + system);
          const side = S.SoleSupport.path('#world/' + system);
          if (!S.LiveMotionView.active(st)) command('mv-open');
          const motion = stage.liveState();
          const current = motion?.following?.key;
          const structure = S.MotionCatalog?.path('#world/' + system);
          const base = structure ? system.slice(0, -structure.length - 1) : system;
          const split = base.endsWith('/layers');
          const pass = S.BitePassage.route === '#world/' + base;
          const tempo = S.MealTempo.route === '#world/' + base;
          const digestion = S.BiteTrace.route === '#world/' + base;
          const bite = S.MotionBite.route === '#world/' + base;
          const intake = S.MotionSwallow.routes.includes('#world/' + base) ? base.split('/').at(-1) : '';
          const organ = S.MotionTract.routes.includes('#world/' + base) ? base.split('/').at(-1) : '';
          const mode = organ ? base.slice(0, -organ.length - 1) : split ? base.slice(0, -7) : base;
          if (!split && motion?.split) command('mv-split-off');
          if (!intake && motion?.sip?.active) command('mv-sip-exit');
          if (!pass && !bite && motion?.bite?.active) command('mv-bite-leave');
          if (!tempo && !digestion && motion?.trace) command('mv-bt-leave');
          if (!tempo && motion?.comparison?.breaks?.options?.mode === 'tempo') command('mv-tm-leave');
          if (tempo) command('mv-tm-open');
          else if (digestion) command('mv-bt-open');
          else if (pass) command('mv-bp-open');
          else if (bite) command('mv-bite-open');
          else if (intake) command('mv-sip-open-' + intake);
          else if (mode === 'motion/compare/day') {
            if (!motion?.comparison?.breaks?.day) command('mv-duo-day-open');
          } else if (mode === 'motion/compare/breaks') {
            if (!motion?.comparison?.breaks || motion.comparison.breaks.day) command('mv-duo-breaks-open');
          } else if (mode === 'motion/compare/evidence') {
            if (!motion?.comparison?.evidence) command('mv-duo-study-open');
          } else if (mode === 'motion/compare') {
            if (motion?.comparison?.breaks) command('mv-duo-breaks');
            if (motion?.comparison?.evidence) command('mv-duo-evidence');
            if (!stage.liveState()?.comparison) command('mv-duo-open');
          } else if (side) {
            if (side !== motion?.support?.side) command('mv-sole-' + side);
            const lab = system.endsWith('/predict');
            if (lab !== !!stage.liveState()?.support?.prediction) command(lab ? 'mv-pf-lab' : 'mv-pf-plate');
          } else if (site && site !== current) {
            command('mv-layer-muscle');
            command('mv-pick-' + site);
          } else if (!site && current) command('mv-unfollow');
          else if (!site && motion?.support) command('mv-foot-off');
          else if (!site && motion?.comparison) command('mv-duo-close');
          if (organ) command('mv-drain-' + organ);
          else if (stage.liveState()?.layer === 'tract') command('mv-layer-state');
          if (split) {
            const selected = stage.liveState()?.split;
            if (structure) command('mv-split-site-' + structure);
            else if (!selected) command('mv-split');
            else if (selected.pin?.named) command('mv-split-clear');
          }
        } else if (system === 'recovery') {
          if (!S.WalkReturnView.active(st)) command('rt-open');
        } else if (system === 'void') {
          if (!S.VoidView.active(st)) command('vo-open');
        } else if (system === 'depth' || system.startsWith('depth/')) {
          const key = system.split('/')[1];
          if (!S.DepthView.active(st) || (key && key !== st.depth?.address))
            command(key ? 'dp-site-' + key : 'dp-open');
        } else if (system === 'label') {
          if (!S.OralView.active(st)) command('ol-open');
        } else if (system === 'response') {
          if (!S.BodyResponseView.active(st)) command('rx-open');
        } else if (system === 'thermal' || system.startsWith('thermal/')) {
          const mode = system.split('/')[1] || 'layers';
          if (!S.ThermalView.active(st)) command('ht-open');
          command('ht-mode-' + mode);
        } else if (system === 'oxygen') {
          if (!S.MuscleOxygenView.active(st)) command('oxy-open');
        } else if (system === 'achilles/speeds') {
          if (!S.StancePairView.active(st)) command('pace-open');
        } else if (system === 'achilles') {
          if (!S.AchillesView.active(st)) command('achilles-open');
        } else if (system === 'meal-flow') {
          if (!S.MealFlowView.active(st)) command('pulse-open-food');
        } else if (system === 'perfusion') {
          if (!S.PerfusionView.active(st)) command('pulse-open-map');
        } else if (system === 'pulse') {
          if (st.studyMode !== 'pulse') command('pulse-open-current');
        } else if (system === 'heart') {
          if (!S.BodyHeart.modes.includes(st.studyMode)) command('heart-four');
        } else if (st.preset !== system || st.multi || st.studyMode) command('preset-' + system);
      } else if (layers) {
        linkedView = false;
        if ($('dialog').open) panels.close();
        if (!st.multi) command('multi');
      } else if (destination) {
        linkedView = true;
        panels.open(...destination);
      } else if (linkedView) {
        linkedView = false;
        panels.close();
      } else if (
        st.active &&
        location.hash === '#world' &&
        ['tract', 'chest', 'digest'].includes(st.preset)
      ) {
        command('preset-state');
      }
      if (deferScene) stage.reveal();
    }
    const entry = document.getElementById('open-world');
    if (entry)
      entry.onclick = () => {
        location.hash = 'world';
      };
    root.addEventListener('hashchange', route, true);
    root.addEventListener('keydown', key);
    compact.addEventListener('change', () => {
      if (st.active && compact.matches && (S.LiveMotionView.active(st) || S.WalkReturnView.active(st)) && !st.expanded) tab('results');
      else if (st.active) layout();
    });
    document.addEventListener('visibilitychange', () => {
      if (!st.active) return;
      if (document.hidden) {
        play(false);
        speech?.abort();
      } else stage.startMotion();
    });
    route();
    return {
      active: () => st.active,
      render: () => stage?.render(),
      pause(value) {
        if (!st.active) return;
        st.suspended = !!value;
        if (value) {
          play(false);
          speech?.abort();
        } else stage.startMotion();
      },
      overview() {
        if (!st.active) return;
        location.hash = 'overview';
        route();
      },
      diagnostics: () =>
        stage
          ? {
              ...stage.info(),
              active: st.active,
              minute: st.minute,
              metric: st.metric,
              model: pack.info().state,
              walking: panels?.walking(),
              issued: issued?.info(),
            }
          : null,
    };
  }
  S.World = Object.freeze({ create, bodyRequest, bodyMinute, flags });
})(globalThis);
