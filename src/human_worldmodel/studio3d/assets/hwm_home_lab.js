/* A private, turn-based apartment. Commit at the end of each visible action.
 * Cancelling discards that preview and the remaining route, never history. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    H = S.HomeDay,
    M = S.HomeMap,
    P = S.HomePlayer,
    B = S.HomeView,
    airPanel = S.HomeAirView,
    V = S.WorldView;
  // The preview describes the entire proposed meal, including earlier
  // portions of a plate that the route will return to.
  function largeMeal(day, jobs) {
    const prior = new Map(H.mealGroups(day).map((g) => [g.at, g.amount]));
    return jobs.some(({ input }) => {
      if (input?.kind !== 'meal') return false;
      const { amount, resumeAt } = input;
      const grams = amount + (prior.get(resumeAt) ?? 0);
      if (resumeAt !== undefined) prior.set(resumeAt, grams);
      return grams > 150 + 1e-9;
    });
  }
  function csv(day, outside = false) {
    const keys = Object.keys(S.Dynamics.metrics);
    const crossing = day.pendingOutdoor || day.log.some((r) => r.outdoorWalk);
    const hob = day.log.some((r) => r.action?.kind === 'cook');
    const resumed = day.log.some((r) => r.resumeAt !== undefined);
    const water = S.HomeFluid.trace(S.Pathway.ledger(day.run));
    const lines = [
      [
        'simulated_minute',
        'local_time',
        'location',
        'kind',
        'amount',
        'duration_min',
        'room_c',
        'room_humidity_pct',
        'room_air_m_per_s',
        'sweat_model',
        'void_ml',
        'void_glucose_mg',
        'void_glucose_mg_dl',
        ...keys.map((k) => k + '_' + V.unit(k).replaceAll('/', '_per_')),
        'void_glucose_percent_w_v',
        ...S.HomeFluid.columns,
        ...S.HomeAir.columns,
        ...(resumed ? ['continued_from_minute'] : []),
        'used_table_plates',
        'dishwashing_left_min',
        ...(hob ? S.HomeHob.columns : []),
        ...S.HomeParticles.columns,
        ...(crossing ? S.HomeParticles.walkColumns : []),
      ].join(','),
    ];
    for (let t = 0; t <= day.at; t++) {
      const e = day.log.find((x) => x.at <= t && t < x.end);
      const room = e ?? (outside && t === day.at ? { ...day, id: 'balcony' } : undefined);
      const load = H.sinkLoad(day, t);
      const sample = day.run.samples.find((x) => x.at === t),
        start = e?.at === t ? e : null;
      lines.push(
        [
          t,
          V.clock(day.start + t),
          e?.id,
          start ? start.action?.kind || 'rest' : '',
          start?.action?.kind === 'asleep' ? '' : start?.action?.amount,
          start ? start.end - t : '',
          e?.temperature,
          e?.humidity,
          e?.air,
          day.person.thermalSweat ? 'heat' : 'standard',
          sample?.ml,
          sample?.mg,
          sample?.mgDl,
          ...keys.map((k) => H.value(day, k, t).toFixed(5)),
          sample?.weightVolumePct,
          ...S.HomeFluid.fields(water[t], sample),
          ...S.HomeAir.fields(day, t, room),
          ...(resumed ? [start?.resumeAt] : []),
          load.count,
          load.minutes,
          ...(hob ? S.HomeHob.fields(day, t, e) : []),
          ...S.HomeParticles.fields(day, t, room),
          ...(crossing ? S.HomeParticles.walkFields(day, t, e) : []),
        ].join(','),
      );
    }
    return new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  function create(dialog, st, options, a) {
    const { l } = st,
      { t } = l;
    const $ = (id) => dialog.querySelector('#hm-' + id);
    const scope = $('root'),
      sheet = $('sheet'),
      content = $('content'),
      abort = new AbortController(),
      { signal } = abort;
    const inside = S.HomeInside.create(scope, l, signal, () => scene?.redraw(), a.save);
    const sound = S.HomeSound.create(signal, () =>
      report(t('이 기기에서는 소리를 재생할 수 없습니다.', 'This device could not play sound.')),
    );
    const cached = a.saved;
    const player = cached?.player || P.initial();
    let day = cached?.day || H.initial({ person: st.person, start: st.start });
    let displayed = day,
      dishes = [],
      pot = null,
      leftover = null;
    let curtains = cached?.curtains ?? 0;
    let lights = cached?.lights || 'auto',
      sky = cached?.sky || (M.skies.includes(options.sky) ? options.sky : 'clear'),
      sun = cached?.sun ?? S.HomeSun.standard,
      sunDraft = null,
      deviceStudy = null,
      deviceFrame = null,
      deviceShot = 'full',
      deviceCurrent = 300,
      scene = null,
      open = '',
      selected = '',
      proposed = [],
      roomDraft = null,
      pendingOpening = null,
      route = [],
      animating = false,
      busy = false;
    let draft = null;
    let composer = null;
    let uro = null;
    let cut = null,
      incoming = null,
      undo = cached?.undo || [],
      revision = 0,
      timer = 0;
    const station = (id) => B.place(id, t);
    const busyNow = () => busy || animating || !!player.target || !!route.length;
    const panelTitle = (id) =>
      ({
        compose: t('일정 만들기', 'Plan my day'),
        timing: t('식후 산책 비교', 'Walk after a meal'),
        stroll: t('산책 경로', 'Plan a walk'),
        places: t('어디로 갈까요?', 'Where to?'),
        time: t('집 설정', 'Home settings'),
        device: t('공기청정기', 'Air purifier'),
        help: t('집에서 생활하기', 'Life at home'),
        journal: t('몸 상태와 활동 기록', 'Body and activity'),
        exposure: t('실내와 발코니 · PM₂.₅', 'Room & balcony · PM₂.₅'),
        uro: t('배뇨 과정', 'Void replay'),
        body: t('전신에서 이어 보기', 'Continue in body view'),
        wait: t('시간 보내기', 'Pass time'),
        overnight: t('밤중 화장실과 기상 알람', 'Overnight alarm'),
        'meal-time': t('식사 시각과 요당', 'Meal time and urine glucose'),
        dinner: t('저녁부터 아침까지', 'Dinner to morning'),
        morning: t('밤사이 기록', 'Overnight log'),
        living: t('스스로 생활', 'Autoplay'),
        tasks: t('집안 목표', 'Home goals'),
        completed: t('목표 달성', 'Goals complete'),
        lived: t('스스로 생활 기록', 'Autoplay log'),
        plan: t('입력한 동선', 'Your route'),
        room: t('환경 미리 보기', 'Room preview'),
        open: t('저장한 집 확인', 'Review saved day'),
      })[id] || station(id);
    function report(msg, delay = 4500) {
      clearTimeout(timer);
      const note = $('feedback');
      note.hidden = !msg;
      if (msg) {
        note.innerHTML = msg;
        timer = setTimeout(() => {
          note.hidden = true;
        }, delay);
      }
    }
    function errorText(e) {
      const messages = {
        rangeDate: t(
          '그 시간의 연속된 관측이 없습니다. “초미세먼지 예측 2021-12-07 09:00”처럼 입력하세요.',
          'No consecutive readings for that hour. Try “PM2.5 challenge 2021-12-07 09:00”.',
        ),
        branchReference: t(
          'A에 앞으로의 배뇨가 하나 있을 때만 “같은 시각에 소변”으로 마칠 수 있습니다. 시각을 직접 적어도 됩니다.',
          'End with “pee at the same time as A” when A has one future void. Or specify a clock time.',
        ),
        branchLate: t(
          'B의 앞선 행동과 이동을 마치면 그 시각이 지납니다. 시각을 더 늦게 정해 보세요.',
          'Earlier actions and travel in B would miss that time. Choose a later time.',
        ),
        homeBranch: t(
          '시간이 걸리는 행동을 한 가지 이상 입력하세요. 예를 들어 “물 250mL 마시고 한 시간 뒤 소변”처럼 적습니다.',
          'Enter a timed action, such as “Drink 250 mL water and pee in one hour”.',
        ),
        branchClock: t(
          '시각으로 시작하면 행동만 지정할 수 있습니다. 실내 조건을 바꾸려면 “실내 26도, 20분 쉬기”처럼 입력하세요.',
          'A later start time can only precede direct actions. For a room change try “room temperature 26°C, rest 20 minutes”.',
        ),
        taskSyntax: t(
          '“55분 안에 라면, 물 250mL, 자전거 10분, 설거지”처럼 각 목표를 한 번씩 적으세요.',
          'List each goal once, e.g. “Ramen, 250 mL water, cycle 10 min and dishes within 55 minutes”.',
        ),
        taskRange: t(
          '제한 시간은 5~180분, 물은 10~500 mL, 자전거는 1~20분, 방광은 50~500 mL 범위로 설정하세요.',
          'Use 5–180 minutes, 10–500 mL water, 1–20 min cycling and 50–500 mL bladder.',
        ),
        foodTraceRange: t(
          '이 식사에서 고를 수 있는 범위를 벗어납니다. “한입 추적”으로 열어 목록에서 골라 주세요.',
          'That portion is out of range. Use “trace a bite” to choose from the list.',
        ),
        airMapSyntax: t(
          '시간이 걸리는 행동 뒤에 공기 지도를 붙여 주세요. 예를 들어 “30분 쉬기, 공기 지도”처럼 입력하세요.',
          'Add an activity with a duration, such as “Rest for 30 minutes, air map”.',
        ),
        foodTraceSyntax: t(
          '탄수화물이 든 식사를 넣어 주세요. 예를 들어 “초코파이 두 개 먹고 1시간 휴식, 한입 추적”이라고 입력해 보세요.',
          'Include a meal with available carbohydrate. Try “Eat two Choco Pies and rest for an hour, trace a bite”.',
        ),
        traceSyntax: t(
          '추적할 행동을 넣어 주세요. 예를 들어 “물 한 잔 마시고 30분 뒤 소변, 요당 추적”이라고 입력해 보세요.',
          'Include an activity. Try “Drink a glass of water, pee after 30 minutes, trace urine glucose”.',
        ),
        taskEmpty: t('목표를 하나 이상 골라 주세요.', 'Choose at least one goal.'),
        taskMiss: t(
          '남은 시간 안에 마칠 수 없어 여기서 멈췄습니다.',
          'Stopped because the remaining goals no longer fit the deadline.',
        ),
        nightShort: t(
          '취침 전 행동과 이동을 마치고 최소 1분 잘 수 있게 알람을 늦추세요.',
          'Allow at least one minute of sleep after evening activities and travel.',
        ),
        nightBefore: t(
          '저녁에는 식사, 물, 실내 자전거, 휴식, 배뇨, 손 씻기를 8개까지 넣을 수 있습니다.',
          'Include up to eight pre-bed actions. Try meals, water, cycling, rest, voiding or washing hands.',
        ),
        nightAmounts: t(
          '물은 0 또는 10~1,000 mL, 깨울 기준은 100~500 mL의 정수로 넣으세요.',
          'Use whole mL. Water is 0 or 10–1,000 and the wake threshold is 100–500.',
        ),
        nightTarget: t(
          '시작 시각에서 5분~12시간 뒤로 알람을 맞추세요.',
          'Set the alarm between 5 minutes and 12 hours from the start.',
        ),
        nightSyntax: t(
          '예시처럼 물, 방광 기준, 알람을 한 번씩만 입력하세요. 물 250mL 마시고 방광이 350mL 차면 깨서 아침 7시까지 다시 자',
          'Try a single drink, threshold and alarm. Drink 250 mL then sleep until 7am, wake at 350 mL.',
        ),
        homeGoal: t('스스로 생활은 5~180분까지 가능합니다.', 'Autoplay runs for 5 to 180 minutes.'),
        homeAirConflict: t(
          '청정기를 직접 설정하거나 들숨 목표에 맞춰 자동 조절하는 방법 중 하나를 고르세요.',
          'Choose either a fixed purifier setting or an inhaled mass target.',
        ),
        homeAirBudget: t(
          '들숨 목표는 게임 전체에서 0.1~999 µg로 정하세요. 예를 들어 “들숨 목표 4µg, 한 시간 알아서 생활해”처럼 입력하세요.',
          'Enter a game target of 0.1–999 µg. Try “inhaled budget 4 µg, autoplay for one hour”.',
        ),
        homeAutoSyntax: t(
          '“한 시간 알아서 생활해”처럼 시간과 모드만 적어 주세요.',
          'Use a duration and mode, such as “autoplay for one hour”.',
        ),
        homeLeftover: t(
          '식탁에 해당하는 음식이 남아 있지 않습니다. 기록에서 남은 음식을 확인하세요.',
          'No matching meal is left. Check the log for available plates.',
        ),
        homeLeftTime: t(
          '남은 시간 안에서 1분 단위로 선택하세요.',
          'Choose whole minutes within the remaining meal.',
        ),
        homeChoice: t(
          '접시가 여러 개입니다. 기록에서 이어 먹을 접시를 고르세요.',
          'Several plates match. Choose one in the log.',
        ),
        homeLeftSyntax: t(
          '기록에서 접시를 고르거나 “남은 음식 마저 먹기”처럼 입력하세요.',
          'Choose a plate in the log or say “Finish the leftovers”.',
        ),
        homeFeeling: t(
          '허기나 갈증, 졸음은 추정하지 않습니다. 시간 버튼에서 방광 부피나 수면 압력처럼 수치가 있는 조건을 골라 주세요.',
          'This model does not estimate sensations such as thirst or hunger. Use Wait to choose a numeric condition like bladder volume or sleep pressure.',
        ),
        homeStop: t(
          '조건 바로 앞에 2분 이상 걸리는 식사, 물, 커피, 설거지, 자전거 또는 스트레스 행동을 적고 같은 행동을 중단하세요.',
          'Specify a timed meal, water, coffee, washing dishes, cycling or stress lasting at least two minutes immediately before the condition. Stop that same action.',
        ),
        homeStopEarly: t(
          '시작할 때 이미 기준을 만족해 행동과 남은 동선을 취소했습니다.',
          'Already met on arrival. The action and remaining route were cancelled.',
        ),
        homeStopMiss: t(
          '도착 후 다시 계산했을 때 행동 중 기준에 닿지 않아 시작하지 않았습니다.',
          'The signal would no longer match during the action after travel. The action did not start.',
        ),
        homeRule: t(
          '몸 상태나 실내 CO₂ 조건 하나를 넣고, 그 뒤에 행동이나 목적지를 적어 주세요.',
          'Use one body or room CO₂ condition followed by an action or destination.',
        ),
        homeMiss: t(
          '이동 후에는 관찰 시간 안에 조건을 만족하지 않아 남은 동선을 멈췄습니다.',
          'After travel the condition was no longer reachable in time. The remaining route was cancelled.',
        ),
        hob: t(
          '600~2,000 W와 250~1,500 mL를 정수로 적으세요. 물이 끓은 뒤 유지 시간은 0~8분입니다.',
          'Use whole numbers from 600 to 2,000 W, 250 to 1,500 mL and 0 to 8 minutes at a boil.',
        ),
        hobEmpty: t(
          '냄비에 완성된 라면이 없습니다. 인덕션에서 먼저 한 그릇을 끓이세요.',
          'There is no finished bowl in the pot. Cook one on the hob first.',
        ),
        hobSyntax: t(
          '“라면 한 그릇 끓여 먹기” 또는 “물 500 mL를 1200 W로 2분 끓이기”처럼 입력해 주세요.',
          'Try “cook and eat one bowl of ramen” or “boil 500 mL water at 1200 W for 2 minutes”.',
        ),
        dishTime: t(
          '설거지는 1~30분 사이로 한 번만 입력해 주세요.',
          'Give the dishwashing time once, from 1 to 30 whole minutes.',
        ),
        washTime: t(
          '손 씻기는 준비와 마무리를 포함해 1~5분으로 입력해 주세요.',
          'Use 1–5 whole minutes for hand washing, including setup and finishing.',
        ),
        sleepLength: t('잠자는 시간은 1~720분으로 입력하세요.', 'Choose a sleep interval of 1–720 whole minutes.'),
        plateLimit: t('한 끼에 여덟 가지까지 담을 수 있습니다.', 'Choose up to eight foods per meal.'),
        plateEmpty: t('먼저 음식을 고르세요.', 'Select at least one food.'),
        platePortion: t(
          '수량은 0.1~20 사이에서 0.1씩 바꿀 수 있습니다.',
          'Use 0.1 to 20 servings in steps of 0.1.',
        ),
        homeFile: t(
          '집을 열 수 없습니다. 여기서 저장한 256 KiB 이하의 .hwm-home.json 파일을 선택하세요.',
          'Choose a valid .hwm-home.json saved here, up to 256 KiB.',
        ),
        courseNear: t(
          '연속된 지점은 65 cm 이상 떨어져야 합니다.',
          'Separate consecutive stops by at least 65 cm.',
        ),
        courseFloor: t(
          '가구와 벽을 피해 이동할 수 있는 바닥을 선택하세요.',
          'Choose open floor clear of walls and furniture.',
        ),
        courseCount: t('경유지를 두 곳에서 여덟 곳까지 정하세요.', 'Choose two to eight waypoints.'),
        courseName: t(
          '식탁 → 소파 → 발코니 2분 걷기처럼 장소 이름과 시간을 입력하세요.',
          'Try “Walk table → sofa → balcony for 2 min”.',
        ),
        distance: t('조금 더 가까이 가세요.', 'Move closer to use this.'),
        location: t('이 위치에서는 할 수 없는 행동입니다.', 'Action unavailable here.'),
        balconyNarrow: t(
          '발코니를 드나들려면 거실 창을 65% 이상 열어 두세요. 안으로 돌아오면 닫을 수 있어요.',
          'Keep the living room window at least 65% open to cross. Come inside before closing it.',
        ),
        window: t(
          '창은 0~100%까지 1% 단위로 열 수 있습니다.',
          'Use a whole percentage from 0 to 100 for the window.',
        ),
        homeDustStart: t(
          '시작 농도는 “초기 실내 PM2.5 10.5”처럼 0~500 µg/m³ 사이에서 0.1 단위로 적으세요.',
          'Use “initial indoor PM2.5 10.5”. Enter 0–500 µg/m³ in steps of 0.1.',
        ),
        homeDustLocked: t(
          '입장 농도는 시간이 흐르기 전에만 바꿀 수 있습니다.',
          'Set the indoor starting level before time advances.',
        ),
        homeDust: t(
          '실외 초미세먼지는 0~500 사이 정수로 적으세요. 서울 자료는 “서울 초미세먼지 2021-12-07”처럼 지정합니다. “초미세먼지”로 가능한 날짜를 볼 수 있습니다.',
          'Use a whole outdoor PM2.5 level from 0 to 500, or try “Seoul PM2.5 2021-12-07”. Enter “PM2.5” to see available dates.',
        ),
        homeCadr: t(
          '청정 공기 공급률은 0~600 m³/h 사이 정수로 적으세요.',
          'Use a whole clean air delivery rate from 0 to 600 m³/h.',
        ),
        roomSyntax: t(
          '시각과 환경을 먼저 적고 행동을 이어 쓰세요. 예) 저녁 8시, 실내 25도, 조명 켜고 커피 한 잔',
          'Put settings first. Try “8 pm, 25°C, lights on, drink coffee”.',
        ),
        roomDuplicate: t('같은 설정은 한 번만 입력해 주세요.', 'Use each setting only once.'),
        eyeTrialRange: t(
          '동공 실험에서 0.5초의 가상 변화는 −10%부터 +4%까지입니다.',
          'Use −10% to +4% as the hypothetical change at 0.5 s.',
        ),
        wristRange: t(
          '손목시계의 진동수는 분당 40~210회, 흔들림은 0~200%로 입력하세요.',
          'Use 40–210 rpm and 0–200% motion for the wristwatch.',
        ),
        dewSyntax: t(
          '“결로 비교 유리 13도 유입 40% 8분 뒤 창 100%”처럼 입력하거나, 생활 문장 뒤에 “, 창문 결로”를 붙이세요.',
          'Try “window condensation study 13°C 40% 8 min 100%” or add “, window condensation” after a plan.',
        ),
        forehead: t(
          '“이마 땀 비교 100W 12분 20분 3m/s”처럼 운동과 회복을 순서대로 적으세요. 50~200W, 운동 0~60분, 회복 1~60분, 바람 0.1~4m/s입니다.',
          'Try “compare forehead sweat 100W 12 min 20 min 3m/s”. Use 50–200 W, 0–60 min riding, 1–60 min resting and 0.1–4 m/s.',
        ),
        eyeRange: t(
          '동공 비교에는 1~10,000 lx의 정수와 20~80세를 쓸 수 있습니다. “35세 동공 800럭스에서 80럭스”처럼 입력하세요.',
          'Try “pupils from 800 to 80 lux”. Use 1–10,000 whole lux and ages 20–80.',
        ),
        stanceSpeed: t(
          '평소 머리 속도는 4~11 mm/s 사이에서 0.1 단위로 입력해 주세요.',
          'Enter baseline head speed from 4 to 11 mm/s in steps of 0.1.',
        ),
        roomStep: t(
          '온도는 0.5°C, 습도는 1%, 풍속은 0.1 m/s 단위로 적어 주세요.',
          'Use steps of 0.5°C, 1% humidity and 0.1 m/s.',
        ),
        roomClock: t(
          '올바른 시각을 적어 주세요. 예) 저녁 8시 반, 20:30',
          'Enter a valid clock time, such as 8:30 pm or 20:30.',
        ),
        walkMeal: t(
          '음식과 양으로 한 끼만 입력하세요. 예시로 ‘초코파이 1개 먹기’를 쓸 수 있습니다.',
          'Enter one meal with its quantity, such as “Eat 1 Choco Pie”.',
        ),
        homeEvent: t(
          '식사, 물, 커피, 휴식, 잠자기, 자전거 출력, 배뇨, 손 씻기, 설거지를 입력하세요. 다른 조건은 전신에서 설정합니다.',
          'Enter food, water, coffee, rest, sleep, bike power, voiding, hand washing or washing dishes. Other conditions are available in Body.',
        ),
        homeTime: t(
          '시각은 맨 앞에, 행동은 겹치지 않게 순서대로 입력하세요.',
          'Put a clock time first, then enter actions in order without overlap.',
        ),
        count: t(
          '조건 16개를 모두 사용했습니다. 되돌리거나 기록을 저장하고 설정에서 새로 시작하세요.',
          '16 events reached. Undo or save the log and start over in Settings.',
        ),
        time: t('이 행동은 24시간 범위를 벗어납니다.', 'This action exceeds 24 hours.'),
        humidity: t('실내 상대습도는 0~100%입니다.', 'Indoor humidity must be 0–100%.'),
        air: t('실내 풍속은 0.1~4 m/s입니다.', 'Indoor air speed must be 0.1–4 m/s.'),
        heat: t('실내 온도는 20~36°C입니다.', 'Room temperature must be 20–36°C.'),
      };
      return messages[e.message] || a.errorText(e.message, l);
    }
    function error(e) {
      const text = errorText(e);
      if (open) {
        $('error').textContent = text;
        $('error').hidden = false;
        if ($('recipe')) {
          const message = document.createElement('span');
          message.className = 'hm-meal-error';
          message.setAttribute('role', 'alert');
          message.textContent = text;
          $('recipe').querySelector('.hm-meal-error')?.remove();
          $('recipe').append(message);
          $('error').hidden = true;
        }
      } else report(text);
    }
    let chain = null;
    const flow = S.HomeClock.create(scope, signal, {
      t,
      rest: (ready, seconds) => scene?.rest(ready, seconds),
      available: () =>
        !!scene &&
        !open &&
        !busyNow() &&
        scene.idle &&
        !player.walking &&
        ($('organs').hidden || $('organs').dataset.side === 'now'),
      commit() {
        const next = S.HomeClock.extend(day, chain, player.p);
        if (next.base === day) save();
        chain = next;
        day = next.end;
        revision++;
        refresh();
        if (day.at === 1440) {
          report(t('이 집에서 하루가 지났습니다.', 'One day has elapsed.'));
          return false;
        }
        return true;
      },
      problem: error,
    });
    function runClock() {
      if (open || busyNow()) return;
      if (day.at === 1440) {
        flow.stop();
        return error(new RangeError('time'));
      }
      flow.toggle();
      const rate = flow.rate;
      report(
        rate
          ? t('서 있을 때 ', 'While idle · ') +
              60 / rate +
              t('초마다 1분 · P로 정지', ' s per minute · P to pause')
          : t('대기 시간 재생을 멈췄습니다.', 'Time at rest paused.'),
        2600,
      );
    }
    function refresh(d = day) {
      displayed = d;
      const plates = H.leftovers(d, d.visit?.at ?? d.at);
      leftover = plates.length ? S.HomeServing.waiting(plates.at(-1)) : null;
      scope.dataset.plates = String(plates.length);
      dishes = H.dishQueue(d);
      pot = S.HomeHob.state(d);
      scope.dataset.pot = pot?.ready ? 'ready' : pot?.phase || 'empty';
      scope.dataset.usedPlates = String(dishes.length);
      scope.dataset.washingLeft = String(dishes.reduce((sum, p) => sum + p.left, 0));
      inside.render(d);
      scene?.shirt.update(d);
      scene?.forehead.update(d);
      scene?.dew.update(d);
      $('vitals').innerHTML = B.vitals(d, l);
      $('clock').textContent = l.at(d.start, d.at);
      const outdoors = M.outside(player.p);
      $('deg').textContent = outdoors ? B.weatherName(sky, t) : d.temperature + '°C';
      const gas = S.HomeAir.read(d);
      const dust = S.HomeParticles.read(d);
      $('gas').textContent = outdoors ? 'PM₂.₅ ' + dust.outdoor + ' µg/m³' : 'CO₂ ' + airPanel.ppm(gas.ppm);
      Object.assign(scope.dataset, {
        minute: String(day.at),
        shown: String(d.at),
        events: String(day.events.length),
        actions: String(day.log.length),
        lights,
        sky,
        date: sun.date,
        facing: String(sun.facing),
        opening: String(d.opening),
        curtains: String(curtains),
        ppm: gas.ppm.toFixed(3),
        pm: dust.indoor.toFixed(4),
        outdoor: String(dust.outdoor),
        cadr: String(d.cadr),
        inspired: dust.inspired.toFixed(6),
        ach: gas.ach.toFixed(3),
        humidity: String(d.humidity),
        air: String(d.air),
        sweat: d.person.thermalSweat ? 'heat' : 'standard',
        fixedInsulinClock: String(!!d.person.fixedInsulinClock),
        sleepPulse: String(!!d.person.sleepPulse),
        busy: String(busyNow()),
      });
      const note = $('live-note');
      note.hidden = !living?.next;
      scope.dataset.living = String(!note.hidden);
      if (!note.hidden)
        note.textContent =
          t('스스로', 'Auto') +
          ' · ' +
          (living.plan.kind === 'tasks'
            ? taskView
            : living.plan.kind === 'overnight'
              ? nightView
              : cards
          ).title(living.next.reason, t) +
          ' · ' +
          l.at(day.start, living.plan.end) +
          t('까지', ' end') +
          (living.next.air ? ' · ' + S.HomeParticleView.air(living.next.best.air.cadr) : '');
      scope.querySelector('[data-hm="undo"]').disabled = !undo.length || busyNow();
      for (const b of $('dock').querySelectorAll('button,input')) b.disabled = busyNow();
      $('flow').disabled = busyNow();
      scene?.redraw();
    }
    function panelMode(active) {
      for (const child of scope.children) {
        if (child !== sheet && child !== $('surface') && child !== $('shelves')) child.inert = active;
      }
      $('surface').tabIndex = active ? -1 : 0;
    }
    function cabinet(show) {
      const pantry = show && !scene.flat;
      if ((scope.dataset.pantry === 'true') === pantry) return;
      scope.dataset.pantry = String(pantry);
      $('shelves').hidden = true;
      scene.redraw();
    }
    function endComposer() {
      if (!composer) return;
      scene.discardPlan();
      composer.dispose();
      composer = null;
      if (root.location.hash === '#world/compose') {
        try {
          root.history.replaceState(root.history.state, '', '#world/home');
        } catch {
          /* Local export. */
        }
      }
    }
    function compareTimelines(aligned, metric, pointer, update) {
      if (journey || busyNow()) return;
      try {
        journey = S.HomePairView.create({
          scope,
          aligned,
          metric,
          pointer,
          update,
          largeMeal,
          l,
          flat: scene.flat,
          redraw: scene.redraw,
          weather: { lights, sky, sun },
          back: endJourney,
        });
        scene.redraw();
      } catch (e) {
        error(e);
      }
    }
    function timing(initial = '') {
      if (busyNow()) return;
      show('timing', S.HomeWalkStudyView.markup(t));
      S.HomeWalkStudyView.mount($('wt'), {
        record: { day, lights, sky },
        player,
        l,
        initial,
        save: a.save,
        compare: compareTimelines,
        review: (jobs) => present({ jobs }),
        largeMeal,
        errorText,
      });
    }
    function compose() {
      if (busyNow()) return;
      show('compose', S.HomeComposerView.markup(t));
      composer = S.HomeComposerView.create($('compose'), {
        l,
        record: { day, lights, sky },
        player,
        initial: $('input').value,
        errorText,
        largeMeal,
        remember: (text) => {
          $('input').value = text;
        },
        save: a.save,
        compare: compareTimelines,
        confirm(text, forecast, inspect) {
          if (!forecast) return read(text);
          try {
            previewJourney(inspect, forecast);
          } catch (e) {
            error(e);
          }
        },
      });
    }
    let parkWalk = null;
    function explorePark({ park, minutes, spot, light, setting, plan }) {
      if (busyNow() || parkWalk) return;
      close(false);
      scene.cancel();
      open = 'park';
      flow.suspend();
      report('');
      panelMode(true);
      try {
        parkWalk = S.HanView.create({
          scope, day, l, park, minutes, spot, light, setting, plan, save: a.save,
          back: close,
          record(next, place, distance) {
            // A partial minute can change metres without changing day.at.
            // Preserve it, the exact mixed-air intervals and a single undo point.
            flow.stop();
            chain = null;
            save();
            day = next;
            revision++;
            close();
            refresh();
            report(place + ' · ' + distance + t(' 산책을 기록했습니다.', ' walk added.'));
          },
        });
      } catch (e) {
        close();
        throw e;
      }
    }
    function close(focus = true) {
      if (parkWalk) {
        parkWalk.dispose();
        parkWalk = null;
        scene.redraw();
      }
      endComposer();
      uro?.dispose();
      uro = null;
      if (journey) endJourney();
      if (overnight) {
        overnight.dispose();
        overnight = null;
        if (
          ['#world/overnight', '#world/dinner', '#world/meal-time', '#world/urine-trace'].includes(
            root.location.hash,
          )
        ) {
          try {
            root.history.replaceState(root.history.state, '', '#world/home');
          } catch {
            /* Opaque local export. */
          }
        }
        scene.redraw();
      }
      if (open === 'fridge') sound.play('latch', 0.128);
      cabinet(false);
      draft = null;
      panelMode(false);
      sheet.hidden = true;
      incoming = null;
      endCourse();
      content.replaceChildren();
      $('error').hidden = true;
      if (open === 'time' || open === 'window' || open === 'device' || roomDraft) {
        deviceStudy = deviceFrame = null;
        roomDraft = sunDraft = null;
        scene.redraw();
      }
      open = '';
      proposed = [];
      proposedGame = null;
      proposedTasks = null;
      if (focus) scene.wake();
      flow.gap();
    }
    function voidReplay(at) {
      if (busyNow()) return;
      show('uro', S.HomeUroView.markup(day, l));
      uro = S.HomeUroView.create(content, day, l, a.save, at);
    }
    function show(page, html) {
      endCourse();
      endComposer();
      uro?.dispose();
      uro = null;
      scene.cancel();
      panelMode(true);
      incoming = null;
      if (page === 'fridge' && open !== 'fridge') sound.play('latch', 0.237);
      sunDraft = null;
      if (open === 'device') {
        deviceStudy = deviceFrame = null;
        scene.redraw();
      }
      open = page;
      cabinet(page === 'fridge');
      flow.suspend();
      report('');
      $('heading').textContent = panelTitle(page);
      content.innerHTML = html;
      if ($('drape')) $('drape').value = curtains;
      $('error').hidden = true;
      sheet.hidden = false;
      sheet.scrollTop = 0;
      sheet.querySelector('[data-hm="back"]')?.focus({ preventScroll: true });
    }
    function save(view = false) {
      const saved = structuredClone(player);
      P.stop(saved);
      undo = [...undo.slice(-23), { player: saved, day, lights, sky, sun, curtains, view }];
    }
    // Playback speed affects travel animation only. The body clock is
    // driven by measured strides at a fixed 4.5 km/h in all views.
    const rates = [1, 4, 12, 24];
    let rateIndex = 0;
    // One visual update per presented frame even at 24x. The walk
    // integrator may have crossed several corners since the last one.
    function strollProgress() {
      const item = route[0];
      if (!item?.trace) return null;
      const end = item.input.duration * H.strideMinute;
      const current = Math.min(end, Math.max(0, day.metres - item.begin));
      // Round the split in the same units as the displayed total.
      const digits = end < 1000 ? 1 : 0;
      const unit = 10 ** digits;
      const travelled = Math.round(current * unit);
      const label = (travelled / unit).toFixed(digits) + ' / ' + end + ' m';
      if ($('going').textContent !== label) $('going').textContent = label;
      $('stroll-fill').style.width = (100 * current) / end + '%';
      const trace = item.trace(current);
      if (trace) {
        const outside = Math.min(travelled, Math.round(trace.outdoor * unit));
        for (const k of ['indoor', 'outdoor']) {
          const label = $('stroll-' + k),
            val = ((k === 'outdoor' ? outside : travelled - outside) / unit).toFixed(digits) + ' m';
          if (label.textContent !== val) label.textContent = val;
        }
      }
      return trace;
    }
    function playbackRate(index) {
      rateIndex = index % rates.length;
      const button = $('stroll-speed');
      button.textContent = rates[rateIndex] + '×';
      button.title = t('산책 재생 속도', 'Walk playback speed') + ' · ' + button.textContent;
      button.setAttribute('aria-label', button.title);
    }
    function halt(paused) {
      const button = $('freeze');
      scope.dataset.paused = String(paused);
      const caption = paused ? t('재생', 'Play') : t('일시 정지', 'Pause');
      button.title = caption + ' (Space)';
      button.setAttribute('aria-label', caption);
      button.innerHTML = V.icon(paused ? 'play' : 'pause', 17);

      if (scope.dataset.stage === 'walking')
        $('during').textContent = paused
          ? t('이동 일시 정지', 'Walk paused')
          : route[0]?.paths
            ? B.walkName(route[0].input.area, t)
            : '';
    }
    let pulsePanel = null;
    function status(text, stage = 'idle') {
      pulsePanel = null;
      $('bp-toggle').hidden = true;
      $('bp').hidden = true;
      cut = null;
      $('part').hidden = true;
      $('serving').hidden = true;
      $('bed-motion').hidden = true;
      scope.dataset.stage = stage;
      delete scope.dataset.transfer;
      delete scope.dataset.voided;
      delete scope.dataset.urineGlucose;
      scope.dataset.paused = 'false';
      $('motion').hidden = !text;
      const stroll = stage === 'walking' && !!route[0]?.paths;
      $('stroll-speed').hidden = $('stroll-bar').hidden = $('stroll-distance').hidden = !stroll;
      if (stroll) scope.dataset.stroll = route[0].input.area;
      else delete scope.dataset.stroll;
      $('going').textContent = text;
      $('slider').hidden = stage === 'idle' || stage === 'walking' || stage === 'opening';
      $('freeze').hidden = stage === 'idle' || stage === 'opening';
      $('during').textContent =
        stage === 'review' ? t('다시 보기', 'Replay') : stage === 'action' ? t('진행 중', 'In progress') : '';
      const label = stage === 'review' ? t('닫기', 'Close') : t('중지', 'Stop');
      $('stop').textContent = label;
      $('cancel').title = label;
      $('cancel').setAttribute('aria-label', label);
      if (stage === 'walking') halt(false);
    }
    function portion(row, elapsed) {
      const { at, end, action: e } = row;
      const time = elapsed + t('분', ' min');
      if (!e || !['meal', 'coffee', 'water'].includes(e.kind)) return time;
      const source = S.Dynamics.offered(e);
      const fraction = elapsed / (source.duration || end - at);
      const round = (v) => Number((v * fraction).toFixed(2));
      if (e.kind === 'meal') {
        const amount = source.items
          ? round(source.items.reduce((s, x) => s + x.grams, 0)) + ' g'
          : t('탄수화물 ', 'Carbs ') + round(source.amount) + ' g';
        return time + ' · ' + amount;
      }
      return time + ' · ' + round(source.amount) + (e.kind === 'water' ? ' mL' : ' mg');
    }
    function plateReadout(plate, fraction, paused) {
      const card = $('serving');
      card.hidden = !paused;
      if (!paused) return;
      const { grams, rest, carbs, sugars } = S.HomeServing.weight(plate, fraction);
      const g = (n) => Number(n.toFixed(2)) + ' g';
      card.dataset.grams = grams.toFixed(4);
      card.dataset.left = rest.toFixed(4);
      card.style.setProperty('--hm-eaten', (100 * grams) / plate.grams + '%');
      $('eaten').textContent =
        (plate.offset ? t('누적 섭취 ', 'Total eaten ') : t('먹은 양 ', 'Eaten ')) + g(grams);
      $('left').textContent = t('남은 양 ', 'Left ') + g(rest);
      $('macros').textContent =
        t('탄수화물 ', 'Carbs ') +
        g(carbs) +
        (sugars === null ? '' : ' · ' + t('당류 ', 'Sugars ') + g(sugars));
      const canStep = !!(plate.bites || plate.portions);
      $('bite').hidden = !canStep;
      if (canStep) {
        $('bite-prev').disabled = fraction < 1e-9;
        $('bite-next').disabled = fraction > 1 - 1e-9;
      }
    }
    function transport(result, row, finish = null, hold = false, gate = null) {
      const { id, at, end, temperature, place, action } = row;
      const dt = end - at,
        kind = action?.kind || 'rest';
      const review = finish === null;
      const config = S.HomeClip.config(result, row, hold);
      // Draw from the actual station for past visits. Nothing is written
      // to the live position, and no future route or pose is inferred.
      if (review) {
        const [yaw, pitch] = P.aim({ p: place }, id);
        config.pose = { p: place, yaw, heading: yaw, pitch };
      }
      const location = id === 'wait' ? panelTitle(id) : station(id);
      const name =
        kind === 'rest'
          ? id === 'desk'
            ? t('타이핑', 'Typing')
            : t('휴식', 'Rest')
          : kind === 'meal'
            ? t('식사', 'Meal')
            : l.eventName(kind);
      close();
      report('');
      animating = true;
      const caption =
        kind === 'ergometer'
          ? action.amount + ' W' + (action.rpm == null ? '' : ' · ' + action.rpm + ' rpm')
          : name;
      status(location + ' · ' + caption, review ? 'review' : 'action');
      const slider = $('seek');
      slider.max = String(dt * 60);
      if (config.transfer) S.HomeBedView.start($, t, kind === 'asleep');
      let tick = -1,
        stopped = null,
        food = null;
      if (config.transfer && kind === 'asleep') {
        pulsePanel = S.HomeBedView.study(
          $,
          t,
          result,
          row,
          review,
          (next) => {
            result = next;
            tick = -1;
            scene.pause(true);
          },
          a.save,
          scene.redraw,
        );
      }
      flow.gap();
      scene.action(
        config,
        (fraction, paused, phase, drain, transfer) => {
          if (transfer) S.HomeBedView.update($, t, phase, transfer);
          if (config.cooking) {
            const s = S.HomeHob.sample(config.cooking, dt * 60 * fraction);
            const stage =
              s.phase === 'heating'
                ? t('가열', 'Heat')
                : s.phase === 'simmer'
                  ? t('끓는 중', 'Boil')
                  : t('꺼짐', 'Off');
            const label =
              stage +
              ' · ' +
              s.temp.toFixed(1) +
              ' °C · ' +
              Math.round(s.power) +
              ' W · ' +
              s.vapour.toFixed(1) +
              ' g ↑';
            if ($('going').textContent !== label) $('going').textContent = label;
          }
          if (config.water) {
            const d = S.HomeKitchen.describe({ ...config, phase });
            const cups = S.HomeCup.cycles(config);
            const count = cups > 1 ? ' ' + (d.index + 1) + '/' + cups : '';
            const left = Number(d.ml.toFixed(1));
            const msg = t('컵', 'Cup') + count + ' · ' + left + ' mL';
            if ($('going').textContent !== msg) $('going').textContent = msg;
          }
          const elapsed = Math.min(dt, Math.floor(dt * fraction + 1e-8));
          const minute = at + elapsed;
          const emptying = drain?.at === minute ? drain : null;
          if (drain) {
            const label =
              {
                turn: t('방향 전환', 'Turning'),
                back: t('자리 잡기', 'Stepping back'),
                lower: t('앉기', 'Sitting down'),
                rest: drain.compressed
                  ? t('배뇨 시간 압축', 'Time scaled')
                  : t('모의 배뇨', 'Simulated void'),
                rise: t('일어서기', 'Standing up'),
                forward: t('앞으로 걷기', 'Stepping forward'),
                return: t('돌아오기', 'Returning'),
              }[drain.stage] +
              ' · ' +
              drain.out.toFixed(1) +
              ' mL';
            if ($('going').textContent !== label) $('going').textContent = label;
            Object.assign(scope.dataset, {
              transfer: drain.stage,
              voided: drain.out.toFixed(5),
              urineGlucose: drain.glucose.toFixed(6),
            });
          }
          slider.value = String(Math.round(dt * 60 * fraction));
          slider.style.setProperty('--hm-progress', (fraction * 100).toFixed(2) + '%');
          if (minute !== tick || stopped !== paused) {
            if (kind === 'dishes') {
              const { minutes } = H.sinkLoad(result, minute);
              $('going').textContent =
                name +
                ' · 2.0 MET' +
                (minutes ? t(' · 접시 ' + minutes + '분 남음', ' · ' + minutes + ' min left on plates') : '');
            }
            const canCut = !review && paused && elapsed > 0 && elapsed < dt;
            $('part').hidden = !canCut;
            cut = null;
            if (canCut) {
              $('taken').textContent = (config.plate ? t('적용 시 ', 'Keep ') : '') + portion(row, elapsed);
              $('remaining').textContent = route.length
                ? t('남은 동선은 취소됩니다.', 'Remaining route will be cancelled.')
                : '';
              cut = () => {
                const earlier = H.until(day, row, elapsed);
                scene.cancel();
                route = [];
                living = null;
                finish(earlier);
                scene.wake();
              };
            }
          }
          const changing = stopped !== paused;
          if (changing) {
            stopped = paused;
            halt(paused);
            if (!review) $('during').textContent = paused ? t('일시 정지', 'Paused') : t('진행 중', 'In progress');
          }
          if (config.plate) plateReadout(config.plate, fraction, paused);
          if (config.foods?.length) {
            const next = S.HomeKitchen.describe({ ...config, phase: phase ?? fraction });
            const count = next.frame
              ? ' · ' + Number(next.frame.left.toFixed(2)) + t('개 남음', ' left')
              : '';
            const label = next.sticks
              ? t('라면 ', 'Ramyeon ') +
                (next.state.i + 1) +
                ' / ' +
                next.plate.portions +
                (next.thermal?.remaining ? ' · ' + next.thermal.temp.toFixed(1) + ' °C' : '')
              : (next.frame ? '' : location + ' · ') + t(...S.Foods.record(next.id).name) + count;
            if (label !== food) {
              food = label;
              $('going').textContent = label;
            }
          }
          if (config.plate || config.cooking || drain || transfer) {
            const second = Math.max(0, Math.min(59, Math.floor(60 * (fraction * dt - elapsed) + 1e-6)));
            const clock = elapsed + ':' + String(second).padStart(2, '0') + ' / ' + dt + ':00';
            if ($('elapsed').textContent !== clock) {
              $('elapsed').textContent = clock;
              slider.setAttribute('aria-valuetext', clock);
            }
          }
          if (gate && id !== 'wait' && (minute !== tick || changing)) {
            const v = V.value(
              gate.metric,
              H.value(result, gate.metric, minute),
              S.HomeResponseView.digits(gate.metric),
            );
            $('during').textContent = S.HomeResponseView.reading(gate, l) + ' · ' + v;
          }
          if (minute !== tick) {
            tick = minute;
            pulsePanel?.update(minute);
            if (gate && id === 'wait') {
              const k = gate.metric;
              const v = V.value(k, H.value(result, k, minute), S.HomeResponseView.digits(k));
              $('going').textContent = S.HomeResponseView.reading(gate, l) + ' · ' + t('현재 ', 'Now ') + v;
            }
            if (!config.plate && !config.cooking && !drain && !transfer) {
              const detail = elapsed + ' / ' + dt + t('분', ' min');
              $('elapsed').textContent = detail;
              slider.setAttribute('aria-valuetext', l.at(result.start, minute) + ' · ' + detail);
            }
            $('earlier').disabled = elapsed === 0;
            $('later').disabled = elapsed === dt;
            slider.dataset.elapsed = String(elapsed);
            refresh({ ...result, at: minute, temperature, visit: row, drain: emptying });
          } else if (emptying && displayed.drain?.fraction !== emptying.fraction) {
            // Interpolate this one withdrawal without re-solving the minute.
            displayed = { ...displayed, drain: emptying };
            $('vitals').innerHTML = B.vitals(displayed, l);
            inside.render(displayed);
          } else if (changing) inside.render(displayed);
        },
        finish,
      );
    }
    // Use a private visit and the same seek/weight mapping as a real
    // meal. Start after the first bite, before cutting into the second.
    function previewBite(swallow = false) {
      if (busyNow()) return;
      const start = H.initial({ person: day.person });
      const meal = S.Foods.meal([S.Foods.entry('pie', 12)], 20);
      const example = H.use(start, M.stations.table[0], 'table', { ...meal, kind: 'meal' });
      const row = example.log[0];
      transport(example, row);
      $('during').textContent = t('가상 식사 · 기록 유지', 'Meal preview · day unchanged');
      scene.seek(S.HomeServing.atIndex(S.HomeServing.plan(row.action), 1));
      if (swallow) scene.inspectSwallow();
      else if (!scene.flat) scene.inspectBite();
    }
    function previewBed() {
      if (busyNow()) return;
      const start = H.initial(H.fresh({ ...day.person, sleepPulse: true }, 1350, 420, 8));
      const example = H.use(start, M.stations.bed[0], 'bed', { kind: 'asleep', duration: 480 });
      transport(example, example.log[0]);
      $('during').textContent = t('가상 8시간 · 기록 유지', '8 h example · day unchanged');
      scene.seek(10 / 480);
      if (scope.clientHeight > 535) pulsePanel.command('toggle');
    }
    function review(index) {
      const row = day.log[index];
      if (row?.place) transport(H.through(day, index), row);
    }
    function stop() {
      if (journey) return endJourney();
      if (
        (pulsePanel && root.location.hash === '#world/bed') ||
        ['#world/bite', '#world/swallow'].includes(root.location.hash)
      ) {
        try {
          root.history.replaceState(root.history.state, '', '#world/home');
        } catch {
          // Offline exports can have opaque origins.
        }
      }
      living = null;
      revision++;
      busy = animating = false;
      pendingOpening = null;
      route = [];
      scene.cancel();
      status('');
      close();
      refresh();
    }
    function still() {
      if (!busyNow()) status('');
    }
    function walk(m, outdoor) {
      flow.gap();
      try {
        const next = H.walk(day, m, outdoor),
          advance = next.at !== day.at;
        const item = route[0];
        if (advance && !item?.paths) save();
        day = next;
        if (advance || scope.dataset.balcony !== String(M.outside(player.p))) refresh();
        return true;
      } catch (e) {
        stop();
        error(e);
        return false;
      }
    }
    function request(id, point) {
      if (animating || busy) return;
      if (id === 'balcony' && !route.length) {
        route = S.HomeIntent.toBalcony(day);
        return followRoute();
      }
      close();
      report('');
      const carrying = !!route[0]?.tray;
      if (!scene.go(id, point, carrying ? S.HomeTray.approach : null)) {
        route = [];
        living = null;
        status('');
        refresh();
        return error(new RangeError('distance'));
      }
      if (id)
        status(
          carrying
            ? t('식탁으로 옮기는 중', 'Carrying the tray')
            : t('목적지', 'Destination') + ' · ' + station(id),
          'walking',
        );
      refresh();
    }
    // Resolve conditions at dispatch time. Only elapsed actions and
    // actual walking up to this point are present in the observer's day.
    function followRoute() {
      if (route[0]?.gate) {
        const { gate, hold } = route.shift();
        try {
          const { delay } = S.HomeResponse.resolve(day, gate, route);
          if (delay) return execute('wait', { kind: 'rest', duration: delay }, hold, gate);
          if (!route.length) {
            status('');
            refresh();
            return report(t('현재 이미 조건을 만족합니다.', 'The condition is met now.'));
          }
        } catch (err) {
          route = [];
          status('');
          refresh();
          return error(err);
        }
      }
      if (route[0].id === 'walk') {
        const item = route[0];
        try {
          if (!item.paths) {
            const plan = M.stroll(
              player.p,
              item.input.area,
              item.input.duration * H.strideMinute,
              day.opening,
              item.input.points,
            );
            // Check clock and event limits before the first footfall.
            H.stage(day, plan, item);
            save();
            Object.assign(item, {
              paths: plan.paths,
              trace: M.walkTrace(player.p, plan.paths),
              index: 0,
              begin: day.metres,
              at: day.at,
            });
          }
          if (item.index === item.paths.length) {
            if (day.at !== item.at + item.input.duration) throw new RangeError('distance');
            // The final substep can finish between two presented frames.
            strollProgress();
            route.shift();
            status('');
            refresh();
            if (route.length) return followRoute();
            return report(
              t('산책 완료', 'Walk complete') +
                t(' · 실내 ', ' · In ') +
                $('stroll-indoor').textContent +
                t(' · 실외 ', ' · Out ') +
                $('stroll-outdoor').textContent,
            );
          }
          if (!scene.go('walk', item.paths[item.index++])) throw new RangeError('distance');
          if (item.index === 1) {
            report('');
            status('0', 'walking');
            playbackRate(rateIndex);
            strollProgress();
            if (item.hold) scene.pause(true);
            refresh();
          }
        } catch (e) {
          stop();
          error(e);
        }
        return;
      }
      if (route[0].id === 'wait') {
        const { input, hold } = route.shift();
        return execute('wait', input, hold);
      }
      return request(route[0].pickup || route[0].id);
    }
    function execute(id, input, hold = false, gate = null) {
      let trial;
      try {
        trial = id === 'wait' ? H.wait(day, input.duration, player.p) : H.use(day, player.p, id, input);
      } catch (e) {
        route = [];
        living = null;
        status('');
        refresh();
        return error(e);
      }
      const pending = day,
        kind = input.kind;
      transport(
        trial,
        trial.log.at(-1),
        (result = trial) => {
          const title =
            (kind === 'water' || kind === 'void'
              ? station(id) + ' · ' + l.eventName(kind)
              : $('going').textContent) +
            ' +' +
            (result.at - day.at) +
            t('분', ' min');
          animating = false;
          save();
          day = result;
          revision++;
          status('');
          refresh();
          if (route.length) return followRoute();
          if (living) return chosen();
          if (gate && result.at < trial.at)
            return report(
              id === 'wait'
                ? t('조건을 충족하기 전에 기다리기를 끝냈습니다.', 'Stopped waiting before the condition was met.')
                : t('기준에 닿기 전에 행동을 끝냈습니다.', 'Stopped the activity before the first match.'),
            );
          if (gate)
            return report(t('조건을 만족했습니다. ', 'Condition met. ') + S.HomeResponseView.reading(gate, l));
          const k = B.keyMetric[kind],
            v = V.pairedValues(k, H.value(pending, k), H.value(day, k));
          const summary =
            id === 'wait' && day.opening
              ? 'CO₂ ' +
                Math.round(S.HomeAir.read(pending).ppm) +
                ' → <b>' +
                airPanel.ppm(S.HomeAir.read(day).ppm) +
                '</b>'
              : kind === 'void'
                ? B.sample(day.run.samples.at(-1), t) + S.HomeUroView.trigger(t, day.run.samples.at(-1).at)
                : `${l.name(k)} ${v.before} → <b>${v.after}</b> ${V.unit(k)}`;
          report(`<strong>${title}</strong>${summary}`, kind === 'void' ? 9500 : 4800);
        },
        hold,
        gate,
      );
    }
    function arrive(id) {
      if (id === 'walk' && route[0]?.paths) return followRoute();
      if (route.length) {
        const item = route.shift();
        // Reconsider if a real stride crossed a minute boundary that the
        // geometric path did not, before committing a timed activity.
        if (living && !item.pickup && living.next.best.end !== day.at + S.HomeResponse.duration(item)) {
          status('');
          return choose();
        }
        if (item.returnInside) return execute('wait', item.input);
        if (item.input?.kind === 'window') {
          pendingOpening = item.input.opening;
          busy = true;
          status(B.actionName(item.input, l), 'opening');
          refresh();
          return;
        }
        if (item.pickup) {
          return carryMeal(item.input, item.hold, item.stopAt);
        }
        if (item.visit) {
          status('');
          refresh();
          return use(item.id);
        }
        if (item.stopAt) {
          try {
            const cut = S.HomeResponse.resolveStop(day, item, route);
            route = cut.remaining;
            return execute(item.id, cut.input, item.hold, item.stopAt);
          } catch (err) {
            route = [];
            status('');
            refresh();
            return error(err);
          }
        }
        execute(item.id, item.input, item.hold);
      } else {
        status('');
        refresh();
        use(id);
      }
    }
    function serve() {
      if (open !== 'fridge' || !$('serve') || !$('use').reportValidity()) return;
      return carryMeal(inputValue(), $('manual').checked);
    }
    function carryMeal(input, hold, stopAt) {
      // The route holds an uncommitted meal. Cancellation drops it
      // without touching the steps already walked or the body profile.
      const tray = input.items.map((x) => x.id);
      route.unshift({ id: 'table', input, hold, stopAt, tray, trayPlate: S.HomeServing.plan(input) });
      request('table');
    }
    function inputValue() {
      const kind = $('use').dataset.kind;
      const number = (id) => $(id).valueAsNumber;
      if (kind === 'cook') return S.HomeHobView.input(day, $);
      if (kind === 'meal') {
        return { kind, ...S.Foods.meal(draft.foods.entries(), number('minutes')) };
      }
      if (kind === 'rest' || kind === 'asleep') return { kind, duration: number('minutes') };
      if (kind === 'wash' || kind === 'dishes')
        return { kind, amount: S.Dynamics.events[kind].value, duration: number('minutes') };
      const data = { kind, amount: number('amount') };
      if (kind !== 'void') data.duration = number('minutes');
      if (kind === 'ergometer') data.rpm = number('rpm');
      return data;
    }
    function roomValues() {
      return airPanel.read(
        $,
        H.climate(day, $('temp').valueAsNumber, $('humidity').valueAsNumber, $('air').valueAsNumber),
      );
    }
    function showSun(dragging = false) {
      if (open !== 'time' || !$('sun-panel')) return;
      sunDraft = S.HomeSunView.update($, day, t, sun);
      sunDraft.dragging = dragging;
      scene.redraw();
    }
    function showHeat() {
      const preview = $('heat-preview');
      if (!preview) return;
      preview.replaceChildren();
      $('error').hidden = true;
      if (!S.HomeParticleView.validPrior($)) airPanel.update($, day, t);
      if (!$('settings').checkValidity()) {
        $('air-label').textContent = '—';
        return;
      }
      try {
        const room = roomValues();
        airPanel.update($, room, t);
        $('air-label').textContent = B.climateText(room);
        const watts = Number($('work').value);
        const effort = watts ? { kind: 'ergometer', amount: watts, rpm: S.Dynamics.rpm.value } : null;
        const heat = H.cooling(room, effort);
        preview.innerHTML = B.balance(heat, t, '', $('thermal').checked);
      } catch (e) {
        error(e);
      }
    }
    // A draft exists only while the table/fridge controls are open. The
    // meal and plain water are separate actions with separate units.
    function previewPlate(changed) {
      const { foods } = draft;
      const meal = !!$('recipe');
      if (meal) {
        const field = $('amount');
        if (changed === 'hm-food') foods.select($('food').value, true);
        if (changed === 'hm-amount') foods.amount(field.valueAsNumber);
        if (changed === 'hm-minutes') draft.minutes = $('minutes').value;
        $('food').value = foods.active;
        if (changed !== 'hm-amount') field.value = Number.isFinite(foods.count) ? foods.count : '';
        field.disabled = !foods.active;
        $('unit').textContent = foods.active ? t(...S.Foods.record(foods.active).unit) : '';
        const serving = field.closest('.hm-portions');
        serving.hidden = !foods.active;
        serving.querySelector('[data-hm="food-less"]').disabled = !(foods.count > 0.1);
        serving.querySelector('[data-hm="food-more"]').disabled = !(foods.count < 20);
        $('plate').innerHTML = B.plate(foods, t);
      }
      const rows = foods.rows;
      for (const b of $('shelves').children) {
        const id = b.dataset.hm.slice(5);
        const chosen = meal ? rows.some((x) => x.id === id) : id === 'water';
        b.setAttribute('aria-pressed', String(chosen));
        b.dataset.focus = String(meal && id === foods.active);
        b.disabled = meal && !chosen && id !== 'water' && foods.size === S.Foods.limit;
      }
      if (!meal) return true;
      const submit = $('use').querySelector('button[type=submit]');
      submit.disabled = true;
      if ($('serve')) $('serve').disabled = true;
      $('recipe').replaceChildren();
      if (!foods.size) {
        $('recipe').textContent =
          scope.dataset.pantry === 'true'
            ? t(
                '선반에서 먹을 음식을 골라 보세요. 한 끼에 여덟 가지까지 담을 수 있습니다.',
                'Pick up to eight foods from the shelves for one meal.',
              )
            : t(
                '먹을 음식을 골라 보세요. 한 끼에 여덟 가지까지 담을 수 있습니다.',
                'Choose up to eight foods for one meal.',
              );
        return false;
      }
      const summary = S.Foods.total(foods.entries());
      $('recipe').innerHTML = B.nutrition(summary, foods.active, t);
      if (changed !== 'hm-minutes') $('minutes').value = draft.minutes ?? summary.duration;
      return true;
    }
    function pick(id) {
      if (!draft) return;
      if (id === 'water') return use('fridge', 'water');
      draft.foods.select(id);
      sound.play('plate', 0.127);
      if (!$('recipe')) return use('fridge', 'meal');
      preview();
      sheet.scrollTop = 0;
    }
    let comparePreference = null;
    function preview(changed = '') {
      const form = $('use');
      if (!form) return;
      $('error').hidden = true;
      if ($('compare')) comparePreference = S.HomeCompare.capture($('preview'));
      $('preview').replaceChildren();
      if (draft) {
        try {
          if (!previewPlate(changed)) return;
        } catch (e) {
          return error(e);
        }
      }
      if (form.dataset.kind === 'cook') S.HomeHobView.sync($, changed, t);
      if (!form.checkValidity()) return;
      try {
        const v = inputValue();
        const next =
          selected === 'wait' ? H.wait(day, v.duration, player.p) : H.use(day, player.p, selected, v);
        if (v.kind === 'meal') {
          form.querySelector('button[type=submit]').disabled = false;
          if ($('serve')) $('serve').disabled = false;
        }
        const key = B.keyMetric[v.kind],
          at = next.at;
        let future = Math.min(next.run.n, at + 60);
        let rested = next;
        if (H.exposed(day) && future > at) {
          // The accepted input may itself fill the event budget.
          try {
            rested = H.wait(next, future - at, player.p);
          } catch (e) {
            if (e.message !== 'count') throw e;
            future = at;
          }
        }
        const first = V.value(key, H.value(day, key), 1),
          last = V.value(key, H.value(next, key), 1);
        $('preview').innerHTML = `<h4>${l.name(key)} · ${V.unit(key)}</h4>
 <div class="hm-forecast"><span>${l.at(day.start, day.at)}<b>${first}</b></span>${V.icon('more', 15)}
 <span>${l.at(day.start, at)}<b>${last}</b></span>${future > at ? V.icon('more', 15) + `<span>${t('휴식', 'Rest')} +${future - at}${t('분', ' min')}<b>${V.value(key, H.value(rested, key, future), 1)}</b></span>` : ''}</div>`;
        if (v.kind === 'cook')
          $('preview').insertAdjacentHTML('afterbegin', S.HomeHobView.preview(day, next, v.pot, t));
        if (v.kind === 'ergometer') {
          const rise = H.value(next, 'sweat') - H.value(day, 'sweat');
          const foot = t('운동 중 추가 발한', 'Extra sweat during ride') + ' · ' + Math.round(rise) + ' mL';
          $('preview').insertAdjacentHTML(
            'beforeend',
            B.balance(H.cooling(day, v), t, foot, !!day.person.thermalSweat),
          );
        }
        if (v.kind === 'ergometer' || H.hasParticles(day))
          $('preview').insertAdjacentHTML('beforeend', S.HomeParticleView.effect(day, next, t));
        if (S.HomeResponse.canStop(v)) {
          const name =
            selected === 'fridge' && v.kind === 'meal'
              ? t('식탁에서 먹다가 멈출 조건', 'Stop during a meal at the table')
              : t('행동 중 멈출 조건', 'Stop on a signal');
          $('preview').insertAdjacentHTML(
            'beforeend',
            B.action('watch-action', name, 'pulse', 'hm-secondary hm-watch'),
          );
        }
        S.HomeCompare.attach($('preview'), day, [{ id: selected, input: v }], l, a.save, comparePreference);
      } catch (e) {
        error(e);
      }
    }
    function use(id, kind) {
      if (busyNow()) return;
      if (!id) return menu('places');
      if (id === 'inside') return request('window');
      if (id === 'balcony') {
        if (!M.outside(player.p)) return request('balcony');
        return report(
          t(
            '발코니 · 원하는 곳을 누르거나 방향키로 걸어보세요.',
            'Balcony · Tap a spot or use the arrow keys to walk.',
          ),
        );
      }
      if ((id === 'sofa' || id === 'toilet') && M.dist(player.p, M.stations[id][0]) > 1e-6)
        return request(id);
      if (id !== 'wait' && !M.reachable(player.p, id)) return request(id);
      if (id === 'window') {
        show('window', airPanel.markup(day, t, true));
        airPanel.update($, day, t);
        return;
      }
      if (id === 'table' || id === 'fridge') {
        if (open === id && draft) {
          if ($('use').dataset.kind === kind) return;
          draft.manual = $('manual').checked;
          if (!$('recipe')) draft.water = [$('amount').value, $('minutes').value];
        } else draft = { foods: S.HomePantry.createPlate(id === 'table' ? 'pie' : '') };
      } else draft = null;
      selected = id;
      comparePreference = null;
      show(id, B.form(id, kind, day, l, scene.flat));
      if (draft) {
        $('manual').checked = !!draft.manual;
        if (kind === 'water' && draft.water) [$('amount').value, $('minutes').value] = draft.water;
      }
      preview();
    }
    let course = null;
    function endCourse() {
      course?.dispose();
      course = null;
    }
    function planStroll() {
      const area = $('stroll').querySelector('input[name="hm-course"]:checked').value;
      const duration = $('course-min').valueAsNumber;
      const length = duration * H.strideMinute;
      $('course-value').textContent = duration + t('분', ' min') + ' · ' + length + ' m';
      const run = content.querySelector('[data-hm="run"]');
      const preview = content.querySelector('[data-hm="task-tour"]');
      const attach = content.querySelector('[data-hm="course-compose"]');
      attach.hidden = area !== 'custom';
      attach.disabled = true;
      proposed = [];
      preview.disabled = run.disabled = true;
      $('error').hidden = true;
      try {
        const points = course.selection(area === 'custom');
        course.path(null);
        $('course-steps').replaceChildren();
        $('course-home').textContent = $('course-deck').textContent = '—';
        $('course-note').textContent = '';
        if (points && points.length < 2) return;
        const throughDoor = points ? points.some(M.passage) : area !== 'home';
        const jobs = throughDoor ? S.HomeIntent.toBalcony(day).slice(0, -1) : [];
        const approach = [];
        let p = player.p,
          d = day,
          note = '';
        if (jobs.length) {
          const paths = [];
          const to = S.HomeLiving.route(p, jobs[0], paths);
          d = H.stage(d, to, jobs[0]);
          approach.push(p, ...paths[0]);
          p = to.position;
          note =
            t('먼저 창가까지 ', 'First walk ') +
            to.legs[0].toFixed(1) +
            t(' m 걸어 창을 엽니다. ', ' m to open the window. ');
        }
        const walk = M.stroll(p, area, length, d.opening, points);
        const job = {
          id: 'walk',
          input: { kind: 'walk', duration, amount: H.speed * 3.6, area, ...(points ? { points } : {}) },
        };
        const { outside, strip } = B.courseSteps(walk, length);
        course.path({ start: p, walk, approach });
        $('course-steps').innerHTML = strip;
        $('course-home').textContent = (length - outside).toFixed(1) + ' m';
        $('course-deck').textContent = outside.toFixed(1) + ' m';
        $('course-note').textContent =
          note +
          t('속도 4.5 km/h · 75 m마다 1분 경과', 'Pace 4.5 km/h · 1 min per 75 m') +
          (scene.flat ? '' : t(' · 12배속부터 집 전체 보기', ' · Overhead at 12× and up'));
        H.stage(d, walk, job);
        proposed = [...jobs, job];
        attach.disabled = preview.disabled = run.disabled = false;
      } catch (e) {
        error(e);
      }
    }
    function locations() {
      show('places', B.places(player, l, day.opening));
      const sheet = $('locations'),
        detail = $('distance');
      const defaultText = detail.textContent;
      const options = sheet.querySelectorAll('[data-place]');
      let active = '';
      function highlight(item) {
        const id = item?.dataset.place || '';
        if (id === active) return;
        active = id;
        let line = '',
          text = defaultText;
        for (const b of options) {
          const match = b.dataset.place === id;
          b.dataset.highlight = String(match);
          if (match) {
            line = b.dataset.line || line;
            text = b.title;
          }
        }
        detail.textContent = text;
        $('track').setAttribute('d', line);
        $('trail').setAttribute('d', line);
      }
      for (const b of options) {
        b.addEventListener('pointerenter', () => highlight(b));
        b.addEventListener('focus', () => highlight(b));
        b.addEventListener('blur', () => highlight(null));
      }
      sheet.addEventListener('pointerleave', () =>
        highlight(sheet.contains(document.activeElement) ? document.activeElement : null),
      );
    }
    function focusDevice(shot) {
      deviceShot = shot;
      for (const button of $('cleaner').querySelectorAll('[data-lens]'))
        button.setAttribute('aria-pressed', String(button.dataset.lens === shot));
      $('filter-tip').textContent = {
        full: t('본체의 표시창이나 윗면을 눌러 확대합니다.', 'Tap the display or the top for a closer view.'),
        face: t('표시창을 눌러 전원을 켜거나 끕니다.', 'Tap the display to switch power on or off.'),
        top: t(
          '가운데를 눌러 켜고, 테두리를 따라 돌려 보세요.',
          'Tap the centre for power. Drag along the rim to adjust flow.',
        ),
      }[shot];
      scene.redraw();
    }
    function operate(value) {
      if (open !== 'device') return;
      if (value === 'face' || value === 'top') return focusDevice(value);
      const input = $('cadr');
      if (value === 'power') value = input.valueAsNumber ? 0 : deviceCurrent;
      if (typeof value !== 'number' || input.valueAsNumber === value) return;
      input.value = value;
      deviceAdjust();
    }
    function deviceAdjust() {
      deviceFrame = deviceStudy.game
        ? S.HomeRangeView.update($, deviceStudy, t)
        : S.HomeParticleView.deviceUpdate($, day, t, deviceStudy);
      if (deviceFrame.cadr > 0) deviceCurrent = deviceFrame.cadr;
      scene.redraw();
    }
    function playRange(study) {
      const lens = deviceStudy?.game ? deviceShot : 'face';
      show('device', S.HomeRangeView.form(study, t, scene.flat));
      $('heading').textContent =
        t('다음 한 시간', 'Next hour') + '　' + (study.game.index + 1) + ' / ' + S.HomeRanges.rounds;
      S.HomeRangeView.connect($);
      deviceStudy = study;
      deviceCurrent = study.room.cadr || 300;
      focusDevice(lens);
      deviceAdjust();
      const answer = $('range-score');
      (answer || $('range-center')).focus({ preventScroll: true });
    }
    function exposurePreview() {
      return S.HomeExposure.update($, day, player.p, l);
    }
    function exposureRun(inside) {
      const { start, minutes } = exposurePreview();
      if (inside) {
        // A return is ordinary walking. Crossing the minute threshold
        // can cost an extra minute or exhaust the remaining day.
        const path = M.directions(player.p, 'window');
        const back = H.walk(start, path.metres, path.outdoor);
        H.wait(back, minutes);
      }
      const input = { kind: 'rest', duration: minutes };
      applyRoom({ day: start, lights, sky });
      close();
      refresh();
      if (!inside) return execute('balcony', input);
      route = [{ id: 'window', returnInside: true, input }];
      followRoute();
    }
    function menu(id) {
      if (busyNow()) return;
      if (id === 'device') {
        const preview = S.HomeParticles.comparison(day);
        show(id, S.HomeParticleView.device(day, t, preview, scene.flat));
        deviceStudy = preview;
        deviceCurrent = day.cadr || 300;
        focusDevice('full');
        return deviceAdjust();
      }
      if (id === 'help') return show(id, B.help(l, scene.flat));
      if (id === 'exposure') {
        if (!M.outside(player.p)) return request('balcony');
        if (day.at >= 1440) throw new RangeError('time');
        show(id, S.HomeExposure.markup(day, l));
        return exposurePreview();
      }
      if (id === 'journal') {
        const summary = hasLog()
          ? B.action(
              'live-log',
              latest.plan.kind === 'overnight'
                ? t('밤사이 기록', 'Overnight log')
                : latest.plan.kind === 'tasks'
                  ? t('집안 목표 기록', 'Home goals log')
                  : t('스스로 생활 기록', 'Autoplay log'),
              'flag',
              'hm-secondary',
            )
          : '';
        show(id, summary + B.journal(day, l, M.outside(player.p)));
      }
      if (id === 'timing') return timing(open === 'plan' ? $('input').value.trim() : '');
      if (id === 'stroll') {
        show(
          id,
          B.stroll(t) +
            B.action('run', t('걷기 시작', 'Start walking'), 'play', 'hm-go') +
            B.action('task-tour', t('몸 상태 미리 보기', 'Preview body'), 'film', 'hm-secondary hm-live') +
            B.action('course-compose', t('동선을 계획에 넣기', 'Add walk to plan'), 'edit', 'hm-secondary') +
            B.action('timing', t('식후 산책 비교', 'Walk after a meal'), 'meal', 'hm-secondary'),
        );
        course = S.HomeCourse.create(scope, t, planStroll, scene.redraw);
        scene.redraw();
        return planStroll();
      }
      if (id === 'places') locations();
      if (id === 'time') {
        show(id, B.setup(day, st, lights, flow.rate, sky, sound, sun, scene.idleMode));
        const panel = $('sun-panel');
        const release = () => {
          if (sunDraft?.dragging && panel === $('sun-panel')) showSun();
        };
        for (const ev of ['change', 'lostpointercapture', 'pointercancel', 'focusout'])
          panel.addEventListener(ev, release);
        panel.addEventListener('toggle', () => {
          if (panel !== $('sun-panel')) return;
          showSun();
          if (panel.open) sheet.scrollTop = panel.offsetTop - sheet.querySelector('.hm-heading').offsetHeight - 8;
        });
        showSun();
        showHeat();
      }
      if (id === 'body') {
        show(
          id,
          `<p>${t('집의 활동과 현재 시각을 전신에 적용합니다. 전신의 이전 일정은 실행 취소로 복원할 수 있습니다.', 'Apply home activities and time to the body. Undo restores the prior schedule.')}</p>
 ${different(day) ? '<p class="hm-spot">' + t('집의 신체 설정과 발한·수면 맥박·인슐린 작용 계산 방식도 전신에 반영됩니다.', 'The home profile and settings for sweat, sleep pulse and insulin action will also apply to the body.') + '</p>' : ''}
 <strong>${l.at(day.start, day.at)} · ${day.events.length}${t('개 조건', ' events')}</strong>
 ${B.action('apply', t('전신에 적용하고 열기', 'Apply and view body'), 'profile', 'hm-go')}
 ${B.btn('leave', t('적용하지 않고 닫기', 'Close without applying'), '', 'hm-secondary')}
 <p>${t('이 탭에서 집으로 돌아올 수 있습니다. 새로고침 후에도 이어 하려면 집 설정에서 파일로 저장하세요.', 'Reopen the home in this tab. To resume after reloading, save your day from Home settings.')}</p>`,
        );
      }
    }
    function applyRoom({ day: next, lights: lamp, sky: outside, sun: solar = sun, spread = curtains }) {
      if (M.passage(player.p) && !M.free(player.p, M.radius, next.opening))
        throw new RangeError('balconyNarrow');
      if (
        next.at === day.at &&
        next.entry === day.entry &&
        next.start === day.start &&
        next.temperature === day.temperature &&
        next.opening === day.opening &&
        next.maxAch === day.maxAch &&
        next.ambient === day.ambient &&
        next.cadr === day.cadr &&
        next.air === day.air &&
        next.humidity === day.humidity &&
        next.person.thermalSweat === day.person.thermalSweat &&
        next.person.sleepPulse === day.person.sleepPulse &&
        next.person.fixedInsulinClock === day.person.fixedInsulinClock &&
        spread === curtains &&
        lamp === lights &&
        outside === sky &&
        S.HomeSun.same(solar, sun)
      )
        return;
      chain = null;
      save();
      if (next.opening !== day.opening) sound.play('latch', 0.121);
      day = next;
      curtains = spread;
      lights = lamp;
      sky = outside;
      sun = solar;
      revision++;
      if (day.at === 1440) flow.stop();
    }
    function changeWeather(next) {
      applyRoom({ day, lights, sky: next });
      refresh();
      scene.wake();
      return report(t('창밖 날씨', 'Weather outside') + ' · ' + B.weatherName(sky, t));
    }
    function commitWindow(next) {
      if (busyNow()) return;
      applyRoom({ day: next, lights, sky, spread: $('drape')?.valueAsNumber ?? curtains });
      close();
      refresh();
      report(
        t('거실 창', 'Window') +
          ' · ' +
          airPanel.pct(day.opening, t) +
          ' · CO₂ ' +
          airPanel.ppm(S.HomeAir.read(day).ppm),
      );
    }
    // A decision owns only a preview. Dispatch one ordinary visit through
    // the same walk, placement, animation, cancellation and undo path.
    const game = S.HomeLiving,
      cards = S.HomeLivingView,
      tasks = S.HomeTasks,
      taskView = S.HomeTasksView,
      nightView = S.HomeOvernightView;
    let living = null,
      latest = cached?.latest ?? null,
      proposedTasks = null,
      overnight = null,
      journey = null,
      proposedGame = null;
    function hasLog() {
      return latest && day.log[latest.day.log.length - 1] === latest.day.log.at(-1);
    }
    function showLog() {
      if (latest.plan.kind === 'overnight') return show('morning', nightView.summary(latest, l));
      if (latest.plan.kind === 'tasks') return show('completed', taskView.summary(latest, latest.day, l));
      show('lived', cards.summary(latest, latest.day, l));
      cards.mountLog(content, latest, l);
    }
    function endJourney() {
      if (!journey) return;
      const paired = !!journey.pair;
      journey.dispose();
      journey = null;
      if (
        [
          '#world/food-trace',
          '#world/motility',
          '#world/airflow',
          '#world/air-trace',
          '#world/face-air',
          '#world/breeze',
        ].includes(root.location.hash)
      ) {
        try {
          root.history.replaceState(root.history.state, '', '#world/home');
        } catch {
          /* Opaque local export. */
        }
      }
      const button = scope.querySelector(
        open === 'timing'
          ? '#wt-pair'
          : composer
            ? paired
              ? '[data-co="pair"]'
              : '[data-co="preview"]'
            : '[data-hm="task-tour"]',
      );
      if (button) button.focus({ preventScroll: true });
      scene.redraw();
    }
    // Commit the shared prefix only after an explicit review. Actual
    // movement, thresholds and decisions still run through the controller.
    function adoptBranch(result, hold) {
      if (!journey || busyNow()) return;
      const { point, steps, plan } = result;
      const start = result.pair[1].track.start;
      const room = result.weather[1];
      flow.stop();
      chain = null;
      save();
      close(false);
      day = start;
      lights = room.lights;
      sky = room.sky;
      revision++;
      P.stop(player);
      Object.assign(player, point.player, { p: point.player.p.slice(), yaw: point.player.heading });
      $('input').value = '';
      if (plan) {
        living = { plan, steps: [], hold, next: null };
        refresh();
        return choose();
      }
      route = steps.map(({ job }) => ({ ...job, hold }));
      refresh();
      return followRoute();
    }
    function previewBreeze(direct = false) {
      if (journey || busyNow()) return;
      if (direct) {
        menu('time');
        $('window-panel').open = true;
      }
      const room = airPanel.read($, day);
      const restore = () => {
        endJourney();
        scope.querySelector('[data-hm="breeze-open"]')?.focus({ preventScroll: true });
      };
      const review = (choice, spread) => {
        endJourney();
        $('drape').value = spread;
        $('max-ach').value = choice.maxAch;
        $('opening').value = choice.opening;
        $('opening').dispatchEvent(new Event('input', { bubbles: true }));
        $('opening').scrollIntoView({ block: 'center' });
        $('opening').focus({ preventScroll: true });
      };
      const auto =
        !scene.flat &&
        S.HomeBreath.idlePace().permitted(
          scene.idleMode,
          root.matchMedia('(prefers-reduced-motion: reduce)').matches,
          scene.diagnostics()?.software,
          root.navigator?.connection?.saveData,
        );
      journey = S.HomeBreezeView.create({
        scope,
        day,
        t,
        flat: scene.flat,
        curtains: direct && !curtains ? 74 : $('drape').valueAsNumber,
        room: direct && !room.opening ? H.vent(room, 100) : room,
        weather: {
          lights: $('lights')?.value || lights,
          sky: $('settings')?.elements.namedItem('hm-sky')?.value || sky,
          sun,
        },
        redraw: scene.redraw,
        back: direct ? () => close() : restore,
        review,
        auto,
      });
      scene.redraw();
    }
    function previewJourney(inspect = false, forecast = null) {
      overnight?.pause();
      const visits =
        open === 'tasks' ? proposedTasks?.forecast.selected?.steps : proposed.map((job) => ({ job }));
      const preview = forecast?.track ?? overnight?.track;
      if ((!preview && !visits?.length) || journey || busyNow()) return;
      const setup = forecast?.result.setup ?? roomDraft;
      const track = preview ?? S.HomeJourney.build(setup?.day ?? day, player, visits);
      journey = S.HomeJourneyView.create({
        inspect,
        scope,
        track,
        l,
        flat: scene.flat,
        redraw: scene.redraw,
        back: endJourney,
        save: (d) => a.save(csv(d), 'home-forecast.csv'),
        choice: { adopt: adoptBranch, save: a.save, analyze: a.analyze, errorText },
        weather: overnight?.weather ?? {
          lights: setup?.lights ?? lights,
          sky: setup?.sky ?? sky,
          sun,
        },
      });
      scene.redraw();
    }
    function reviewOvernight(values = {}, setup = null, example = false) {
      if (busyNow()) return;
      const base = setup?.day ?? day;
      const morning =
        !setup &&
        values.alarm != null &&
        values.alarm < 660 &&
        base.start === 480 &&
        !base.at &&
        !base.events.length;
      const compare = values.compareClock && !setup && base.start === 480;
      const config = nightView.settings(base, values, example || morning || compare);
      if (morning && !example && values.water === undefined) config.water = 0;
      show(
        values.compareClock ? 'meal-time' : values.before ? 'dinner' : 'overnight',
        (setup ? B.roomPreview(setup, { day, lights, sky }, l) : '') + nightView.markup(config, t),
      );
      overnight = nightView.create({
        before: config.before,
        inspect: !!values.urineTrace,
        scope,
        $,
        l,
        base,
        player,
        room: { lights: setup?.lights ?? lights, sky: setup?.sky ?? sky, sun },
        redraw: scene.redraw,
        flat: scene.flat,
        errorText,
        save: (text, name) => a.save(new Blob([text], { type: 'text/csv;charset=utf-8' }), name),
      });
      scene.redraw();
    }
    function startOvernight() {
      if (!overnight?.current || journey || busyNow()) return;
      const { origin, plan } = overnight.current;
      flow.stop();
      applyRoom({ day: origin, ...overnight.weather });
      living = { plan, steps: [], hold: $('manual').checked, next: null };
      $('input').value = '';
      close();
      choose();
    }
    function reviewTasks(values = {}, setup = null) {
      const previewDay = setup?.day ?? day;
      const plan = tasks.start(previewDay, { minutes: Math.min(55, 1440 - previewDay.at), ...values });
      show('tasks', (setup ? B.roomPreview(setup, { day, lights, sky }, l) : '') + taskView.editor(plan, l));
      if (setup) {
        roomDraft = setup;
        scene.redraw();
      }
      previewTasks();
    }
    function previewTasks() {
      const form = $('tasks');
      if (!form) return;
      proposedTasks = null;
      $('error').hidden = true;
      const output = $('task-preview');
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      const fix = $('task-fix');
      $('task-tour').hidden = true;
      fix.replaceChildren();
      button.hidden = false;
      const details = output.querySelector('.hm-task-method')?.open;
      output.replaceChildren();
      try {
        const previewDay = roomDraft?.day ?? day;
        const options = taskView.options($, previewDay);
        if (!form.checkValidity()) {
          output.textContent = t(
            '표시된 범위 안에서 정수를 입력하세요.',
            'Use whole numbers within the displayed ranges.',
          );
          return;
        }
        const plan = tasks.start(previewDay, options);
        const forecast = tasks.search(previewDay, player.p, plan);
        output.innerHTML = taskView.forecast(plan, forecast, previewDay, l);
        if (details) output.querySelector('.hm-task-method')?.setAttribute('open', '');
        const extend = output.querySelector('[data-hm="task-extend"]');
        if (extend) {
          fix.append(extend);
          button.hidden = true;
        }
        proposedTasks = { plan, forecast };
        $('task-tour').hidden = !forecast.selected?.steps.length;
        button.disabled = !forecast.ok || !forecast.selected.steps.length;
      } catch (err) {
        error(err);
      }
    }
    function startTasks() {
      if (open !== 'tasks' || busyNow() || !proposedTasks?.forecast.ok) return;
      const { plan, forecast } = proposedTasks;
      if (!forecast.selected.steps.length) return;
      flow.stop();
      if (roomDraft) applyRoom(roomDraft);
      living = { plan, forecast, steps: [], hold: $('manual').checked, next: null };
      $('input').value = '';
      close();
      choose(tasks.decide(day, player.p, plan, forecast));
    }
    function reviewGame(values = {}, setup = null) {
      const previewDay = setup?.day ?? day;
      const plan = game.start(previewDay, { minutes: Math.min(60, 1440 - previewDay.at), ...values });
      show('living', (setup ? B.roomPreview(setup, { day, lights, sky }, l) : '') + cards.editor(plan, l));
      if (setup) {
        roomDraft = setup;
        scene.redraw();
      }
      previewGame();
    }
    function previewGame() {
      const form = $('living');
      if (!form) return;
      $('weight').hidden = $('goal-mode').value === 'off';
      if ($('goal-filter')) $('air-target').hidden = $('goal-budget').disabled = !$('goal-filter').checked;
      $('duration-toggle').hidden = !$('goal-history').checked;
      $('influence').textContent = $('goal-preference').value + '%';
      proposedGame = null;
      $('error').hidden = true;
      const output = $('pick');
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      const opened = ['.hm-odds', '.hm-return', '.hm-reasons', '.hm-trial-note'].filter(
        (key) => output.querySelector(key)?.open,
      );
      output.replaceChildren();
      if (!form.checkValidity()) {
        output.textContent = t(
          '목표를 표시된 범위로 입력하세요. 들숨 목표는 소수점 한 자리, 나머지는 정수입니다.',
          'Use the target ranges. Enter tenths for inhaled mass and whole numbers elsewhere.',
        );
        return;
      }
      try {
        const previewDay = roomDraft?.day ?? day;
        const plan = game.start(previewDay, cards.options($));
        const decision = game.decide(previewDay, player.p, plan);
        output.innerHTML = cards.forecast(decision, previewDay, l);
        for (const key of opened) output.querySelector(key)?.setAttribute('open', '');
        proposedGame = { plan, decision };
        button.disabled = false;
      } catch (err) {
        error(err);
      }
    }
    function startGame() {
      if (open !== 'living' || busyNow() || !proposedGame) return;
      const { plan, decision } = proposedGame;
      flow.stop();
      if (roomDraft) applyRoom(roomDraft);
      living = { plan, steps: [], hold: $('manual').checked, next: null };
      $('input').value = '';
      close();
      choose(decision);
    }
    function choose(first) {
      const { plan, steps, hold } = living;
      try {
        const decision =
          first ||
          (plan.kind === 'tasks'
            ? tasks.decide(day, player.p, plan)
            : (plan.kind === 'overnight' ? S.HomeOvernight : game).decide(
                day,
                player.p,
                plan,
                steps.at(-1)?.best,
              ));
        if (!decision) {
          if (steps.length) latest = { ...living, day };
          living = null;
          refresh();
          if (steps.length) showLog();
          return;
        }
        if (decision.air) applyRoom({ day: S.HomeAirGoal.apply(day, decision.best.job), lights, sky });
        living.next = decision;
        route = [{ ...decision.best.job, hold }];
        refresh();
        followRoute();
      } catch (e) {
        living = null;
        route = [];
        status('');
        refresh();
        error(e);
      }
    }
    function chosen() {
      living.steps.push(living.next);
      living.next = null;
      choose();
    }
    const previewButton = () =>
      B.action(
        'task-tour',
        t('동선과 몸 상태 미리 보기', 'Preview route and body'),
        'film',
        'hm-secondary hm-live',
      );
    function reviewCondition({ condition, setup, suggested }, choose = false) {
      const G = S.HomeResponseView;
      const portions = [...condition.context.before, ...condition.context.after];
      const large = largeMeal(condition.context.day, portions);
      show(
        'plan',
        [
          setup ? B.roomPreview(setup, { day, lights, sky }, l) : '',
          suggested
            ? `<p>${t('기기 내 모델이 제안한 해석입니다. 수량과 순서를 확인하세요.', 'Local model suggestion. Check quantities and order.')}</p>`
            : '',
          large ? `<p>${t('큰 섭취량은 검증 범위 밖입니다.', 'Large portions are outside validation.')}</p>` : '',
          G.card(condition, l, choose),
          previewButton(),
          B.manual(t, true),
          B.action(
            'run',
            setup ? t('적용하고 움직이기', 'Apply and follow route') : t('이대로 움직이기', 'Follow route'),
            'play',
            'hm-go',
          ),
        ].join(''),
      );
      if (setup) {
        roomDraft = setup;
        scene.redraw();
      }
      G.mount(
        content,
        condition,
        l,
        (jobs) => {
          proposed = jobs;
          content.querySelector('[data-hm="task-tour"]').disabled = !jobs.length;
        },
        error,
        a.save,
      );
    }
    function present(result) {
      const prospective = result.setup?.day ?? day;
      let at = prospective.at;
      proposed = result.jobs;
      const rows = proposed.map((job) => {
        const start = at;
        at += S.HomeResponse.duration(job);
        return { ...job, at: start, end: at };
      });
      show(
        proposed.length ? 'plan' : 'room',
        `${result.setup ? B.roomPreview(result.setup, { day, lights, sky }, l) : ''}
 ${rows.length ? `<p>${t('각 장소로 걸어가서 순서대로 실행합니다. 이동 거리가 75m를 넘을 때마다 1분이 추가됩니다.', 'Walk to each place in sequence. Each 75 m of travel adds one minute.')}</p>` : ''}
 ${result.suggested ? `<p>${t('기기 내 모델이 제안한 해석입니다. 수량과 순서를 확인하세요.', 'Local model suggestion. Check quantities and order.')}</p>` : ''}
 ${largeMeal(prospective, rows) ? `<p>${t('큰 섭취량은 검증 범위 밖입니다.', 'Large portions are outside validation.')}</p>` : ''}
 ${rows.length ? B.steps(rows, prospective, l) : ''}
 ${rows.length ? previewButton() : ''}
 ${!result.setup && rows.length === 1 && rows[0].input?.kind === 'meal' && rows[0].input.resumeAt === undefined && $('input').value.trim() ? B.action('timing', t('식후 산책 비교', 'Walk after a meal'), 'walk', 'hm-secondary') : ''}
 ${rows.some((row) => !row.visit && row.id !== 'window') ? B.manual(t, true) : ''}
 ${B.action('run', result.setup ? (rows.length ? t('적용하고 움직이기', 'Apply and follow route') : t('설정 적용', 'Apply settings')) : t('이대로 움직이기', 'Follow route'), rows.length ? 'play' : 'sliders', 'hm-go')}`,
      );
      if (result.setup) {
        roomDraft = result.setup;
        scene.redraw();
      }
      S.HomeCompare.attach(content, prospective, proposed, l, a.save);
    }
    function resumeMeal(at) {
      const input = H.resume(day, at);
      present({ jobs: [{ id: 'table', input }] });
      $('manual').checked = true;
    }
    function reveal({ windowPart, mode, opening, sliceAxis, sliceGroup }) {
      if (scene.flat && sliceAxis == null) {
        if (S.Pancreas.keys.includes(windowPart)) {
          // Complete the apartment's mount before replacing its viewer.
          queueMicrotask(() => {
            if (!signal.aborted) a.blood({ pancreas: true, structure: windowPart });
          });
        } else {
          if ($('organs').hidden) inside.command('inside');
          inside.command('inside-' + [0, 5, 2, 1, 3][mode]);
          status(
            t(
              '이 기기에서는 해당 계통의 몸속 창을 표시합니다.',
              'Showing this body system in the organ viewer on this device.',
            ),
          );
        }
        return;
      }
      if (!scene.sectionView()) scene.section();
      const overlay = {
        ...S.HomeSectionView.neutral(),
        mode,
        selected: sliceGroup ? 0 : S.Body.anatomy().ranges.get(windowPart).id,
        opening,
        framed: windowPart === 'FJ2630' && sliceAxis == null,
      };
      if (sliceAxis != null) {
        overlay.opening = 0;
        overlay.slice = S.HomeSliceView.start(mode, overlay.selected, sliceAxis, sliceGroup);
        if (windowPart === 'FJ3149') {
          overlay.slice.fit = true;
          overlay.framed = true;
        }
        S.HomeSliceView.aim(overlay);
      }
      scene.resumeSection(overlay);
    }
    async function read(text, gastric = false) {
      if (busyNow()) return;
      close(false);
      const park = S.HanRoute.request(text);
      if (park) return explorePark(park);
      const windowRequest = S.HomeSectionView.request(text);
      if (windowRequest) return reveal(windowRequest);
      const assay = S.BloodPrompt.request(text);
      if (assay) return a.blood(assay);
      const tissue = S.ChallengePrompt.request(text);
      if (tissue?.sections || tissue?.pancreas) return a.blood(tissue);
      const match =
        /^\s*(?:식후\s*(?:산책|걷기)\s*비교|(?:compare\s+)?(?:post[- ]meal\s+walks?|walks?\s+after\s+a\s+meal))(?:\s*[,，:]\s*|\s+|$)(.*)$/iu.exec(
          text,
        );
      if (match) return timing(match[1]);
      scene.cancel();
      flow.gap();
      busy = true;
      report('');
      const token = ++revision;
      refresh();
      status(t('문장 해석 중', 'Reading the action'));
      try {
        const result = await S.HomeCommand.read(text, { day, lights, sky, position: player.p }, a.analyze);
        if (token !== revision || signal.aborted) return;
        status('');
        busy = false;
        refresh();
        if (result.breeze) {
          $('input').value = '';
          return previewBreeze(true);
        }
        if (result.uroflow) {
          $('input').value = '';
          return voidReplay();
        }
        if (result.night) {
          $('input').value = '';
          scene.showNight('', result.night);
          return;
        }
        if (result.wrist) {
          $('input').value = '';
          scene.showWrist('', result.wrist);
          return;
        }
        if (result.dew) {
          const cfg = result.dew;
          const { plan } = cfg;
          const track =
            plan &&
            S.HomeJourney.build(
              plan.setup?.day ?? day,
              player,
              plan.jobs.map((job) => ({ job })),
            );
          if (track && track.day.at <= track.start.at) throw new RangeError('dewSyntax');
          $('input').value = '';
          scene.showDew('', { ...cfg, track, setup: plan?.setup });
          return;
        }
        if (result.forehead) {
          $('input').value = '';
          scene.showForehead('', result.forehead);
          return;
        }
        if (result.pupil) {
          $('input').value = '';
          scene.showPupil('', result.pupil);
          return;
        }
        if (result.stance) {
          $('input').value = '';
          scene.showStance('', result.task, result.baseline);
          scene.wake();
          return;
        }
        if (result.shirt) {
          $('input').value = '';
          scene.showShirt(result.shirt);
          scene.wake();
          return;
        }
        if (result.menu) {
          $('input').value = '';
          if (result.range) return playRange(S.HomeRangeView.start(day, result.range));
          if (result.device) return menu('device');
          menu('time');
          if (result.menu === 'particles') {
            $('window-panel').open = true;
            $('pm').open = true;
            $('pm-trace').focus({ preventScroll: true });
            $('pm').querySelector('summary').scrollIntoView({ block: 'start' });
          }
          if (result.menu === 'window') {
            $('window-panel').open = true;
            $('opening').focus();
          }
          if (result.menu === 'air') {
            $('air-panel').open = true;
            $('temp').focus({ preventScroll: true });
          }
          return;
        }
        if (result.sky) {
          $('input').value = '';
          return changeWeather(result.sky);
        }
        if (result.id) {
          $('input').value = '';
          return request(result.id);
        }
        if (result.overnight) {
          reviewOvernight(result.overnight, result.setup);
          if (result.airMap && overnight?.track) previewJourney({ air: result.airMap });
          else if (result.foodTrace && overnight?.track) previewJourney({ food: result.foodTrace });
          return;
        }
        if (result.tasks) {
          reviewTasks(result.tasks, result.setup);
          if (result.airMap) previewJourney({ air: result.airMap });
          else if (result.foodTrace) previewJourney({ food: result.foodTrace });
          else if (result.urineTrace) previewJourney(true);
          return;
        }
        if (result.living) return reviewGame(result.living, result.setup);
        if (result.condition) reviewCondition(result);
        else present(result);
        if (proposed.length && !result.suggested) {
          if (result.airMap) previewJourney({ air: result.airMap });
          else if (result.foodTrace) previewJourney({ food: result.foodTrace, gastric });
          else if (result.urineTrace) previewJourney(result.urineTrace);
        }
      } catch (e) {
        if (signal.aborted || revision !== token) return;
        busy = false;
        status('');
        refresh();
        error(e);
      }
    }
    const different = (d) => JSON.stringify(d.person) !== JSON.stringify(S.Dynamics.personOf(st.person));
    async function inspect(input) {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      const match = ++revision;
      const valid = () => !signal.aborted && revision === match && input === $('file');
      try {
        if (!file.size || file.size > S.HomeArchive.limit) throw Error();
        const bytes = await file.arrayBuffer();
        if (!valid()) return;
        const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
        const candidate = S.HomeArchive.load(raw);
        const summary = B.preview(candidate, l, different(candidate.day));
        show('open', summary);
        incoming = candidate;
      } catch {
        if (valid()) {
          error(new RangeError('homeFile'));
          $('error').scrollIntoView({ block: 'nearest' });
        }
      }
    }
    function resume() {
      if (!incoming || open !== 'open') return;
      const { day: next, player: pose, lights: lamp, sky: outside, sun: solar } = incoming;
      flow.stop();
      chain = null;
      save(true);
      close();
      revision++;
      day = next;
      lights = lamp;
      sky = outside;
      sun = solar;
      Object.assign(player, pose);
      $('input').value = '';
      scene.restore();
      refresh();
      report(t('저장한 집을 열었습니다.', 'Day restored.'));
    }
    scope.addEventListener(
      'change',
      (e) => {
        if (e.target === $('file') && !busyNow()) inspect(e.target);
      },
      { signal },
    );
    function reset(config) {
      const next = H.initial(config);
      flow.stop();
      chain = null;
      save();
      close();
      day = next;
      revision++;
      lights = 'auto';
      sky = 'clear';
      sun = S.HomeSun.standard;
      curtains = 0;
      Object.assign(player, P.initial(), { plan: player.plan, follow: player.follow });
      refresh();
    }
    scope.addEventListener(
      'input',
      (e) => {
        if (e.target.closest('#hm-stroll')) return planStroll();
        if (e.target.closest('#hm-exposure')) {
          try {
            exposurePreview();
            $('error').hidden = true;
          } catch (ex) {
            $('ep-chart').textContent = '';
            $('ep-note').textContent = '';
            error(ex);
          }
          return;
        }
        if (e.target.closest('#hm-compare')) return;
        if (pulsePanel && e.target === $('bp-seek'))
          return scene.seek((60 * e.target.valueAsNumber) / Number($('seek').max));
        if (e.target === $('bed-phase')) return scene.bed('scrub', e.target.valueAsNumber / 10000);
        if (e.target === $('seek')) return scene.seek(e.target.valueAsNumber / Number(e.target.max));
        if (e.target === $('volume')) {
          const label = B.loudness(t, e.target.valueAsNumber);
          $('volume-label').textContent = label;
          e.target.setAttribute('aria-valuetext', label);
          return;
        }
        if (e.target.closest('#hm-overnight')) return overnight?.input(e.target);
        if (e.target.matches('.hm-prior')) return cards.changeHistory(e.target, l);
        if (e.target.matches('.hm-trial-choice'))
          return S.HomeForecastView.change(e.target, proposedGame?.decision, latest, l);
        if (e.target.id.startsWith('hm-task-')) return previewTasks();
        if (e.target.id.startsWith('hm-goal-')) return previewGame();
        if (open === 'device' && e.target.closest('#hm-cleaner')) return deviceAdjust();
        if (e.target.closest('#hm-vent')) {
          if (open === 'time') showHeat();
          else airPanel.update($, day, t);
          scene.redraw();
          return;
        }
        if (e.target.closest('#hm-sun-panel')) return showSun(e.target.matches('input[type=range]:active'));
        if (e.target.name === 'hm-sky' || e.target === $('lights')) return scene.redraw();
        if (e.target.closest('#hm-settings')) return showHeat();
        if (e.target.id !== 'hm-manual' && e.target.closest('#hm-use')) preview(e.target.id);
      },
      { signal },
    );
    scope.addEventListener(
      'submit',
      (e) => {
        e.preventDefault();
        try {
          if (e.target.id === 'hm-exposure') return exposureRun(e.submitter?.value === 'room');
          if (e.target.id === 'hm-overnight') return startOvernight();
          if (e.target.id === 'hm-tasks') return startTasks();
          if (e.target.id === 'hm-living') return startGame();
          if (e.target.id === 'hm-dock') read($('input').value);
          if (e.target.id === 'hm-use') execute(selected, inputValue(), $('manual').checked);
          if (e.target.id === 'hm-cleaner') {
            const isGame = !!deviceStudy.game;
            const opening = isGame ? deviceStudy.room.opening : day.opening;
            const next = H.vent(day, opening, day.maxAch, day.ambient, $('cadr').valueAsNumber);
            const duration = e.submitter?.value === 'wait' ? deviceStudy.n : 0;
            applyRoom({ day: next, lights, sky });
            close();
            refresh();
            if (duration) execute('wait', { kind: 'rest', duration });
            else
              report(
                (isGame ? t('창문 ', 'Window ') + opening + '% · ' : '') +
                  t('공기청정기', 'Air purifier') +
                  ' · ' +
                  S.HomeParticleView.air(next.cadr),
              );
            return;
          }
          if (e.target.id === 'hm-window-form') {
            const next = airPanel.read($, day);
            if (e.submitter?.value === 'balcony') {
              // The button states that a narrow opening will be widened.
              commitWindow(next.opening >= M.balcony.min ? next : H.vent(next, 100));
              return request('balcony');
            }
            if (e.submitter?.value === 'wait') H.wait(next, 30);
            commitWindow(next);
            if (e.submitter?.value === 'wait') execute('wait', { kind: 'rest', duration: 30 });
          }
          if (e.target.id === 'hm-settings') {
            const n = H.insulinClock(
              H.sleepModel(H.sweatModel(roomValues(), $('thermal').checked), $('sleep-pulse').checked),
              $('fixed-insulin-clock').checked,
            );
            const rate = Number($('rate').value),
              lamp = $('lights').value,
              outside = $('settings').elements.namedItem('hm-sky').value;
            const solar = S.HomeSunView.read($);
            if (!M.skies.includes(outside) || !solar) throw new RangeError('homeEvent');
            if (!S.HomeClock.speeds.includes(rate) || (rate && day.at === 1440)) throw new RangeError('time');
            applyRoom({ day: n, lights: lamp, sky: outside, sun: solar, spread: $('drape').valueAsNumber });
            const volume = $('volume')?.valueAsNumber;
            if (volume !== undefined && volume !== sound.level) {
              sound.set(volume);
              sound.play('key', 0.141);
            }
            scene.setIdle($('idle-mode')?.value);
            close();
            flow.set(rate);
            refresh();
          }
          if (e.target.id === 'hm-new') {
            const minute = (id) => ($(id).value ? $(id).valueAsNumber / 60000 : null);
            reset(
              H.fresh(
                {
                  ...st.person,
                  sleepPulse: $('sleep-pulse').checked,
                  fixedInsulinClock: $('fixed-insulin-clock').checked,
                },
                minute('start'),
                minute('wake'),
                $('prior').valueAsNumber,
              ),
            );
          }
        } catch (err) {
          error(err);
        }
      },
      { signal },
    );
    scope.addEventListener(
      'click',
      (e) => {
        const b = e.target.closest('[data-hm]');
        if (!b || b.disabled) return;
        const k = b.dataset.hm;
        try {
          if (k === 'pancreas-study' && !busyNow())
            return a.blood({ pancreas: true, structure: $('section').dataset.part });
          if (k === 'blood-study' && !busyNow()) return a.blood({ blood: true });
          if (k === 'park-nodeul' || k === 'park-seonyudo') return explorePark({ park: k.slice(5) });
          if (k === 'deck-weather') {
            if (M.outside(player.p) && !busyNow()) changeWeather(B.nextSky(sky));
            return;
          }
          if (k === 'exposure-csv' && !$('exposure').reportValidity()) return;
          if (k === 'exposure-csv')
            return a.save(
              new Blob([S.HomeExposure.csv(exposurePreview())], { type: 'text/csv;charset=utf-8' }),
              'balcony-pm25.csv',
            );
          if (k === 'spell') return cards.changeHistory(b, l);
          if (k === 'section' || k.startsWith('section-')) return scene.section(k);
          if (k === 'inside' || k.startsWith('inside-')) {
            scene.hideSection();
            return inside.command(k);
          }
          if (k === 'compose') return compose();
          if (k === 'dew' || k.startsWith('dew-')) {
            if (!sheet.hidden) close();
            return scene.showDew(k.slice(4));
          }
          if (k === 'breeze-open') return previewBreeze();
          if (k === 'back') return close();
          if (k === 'uro-visit' && open === 'uro') {
            close();
            return request('toilet');
          }
          if (k === 'uro' || /^uro-\d+$/.test(k))
            return voidReplay(k === 'uro' ? undefined : Number(k.slice(4)));
          if (k === 'meal-time') return reviewOvernight(S.HomeOvernight.timing());
          if (k === 'dinner')
            return reviewOvernight(
              S.HomeOvernight.dinner(),
              null,
              day.start === 480 && !day.at && !day.events.length,
            );
          if (k === 'overnight')
            return reviewOvernight({}, null, day.start === 480 && !day.at && !day.events.length);
          if (k.startsWith('on-')) return overnight?.click(k.slice(3));
          if (k === 'bite-preview') return previewBite();
          if (k === 'bed-preview') return previewBed();
          if (k.startsWith('bp-') && pulsePanel) {
            scene.pause(true);
            return pulsePanel.command(k.slice(3));
          }
          if (k.startsWith('move-') && !$('bed-motion').hidden) return scene.bed(k.slice(5));
          if (k === 'stop') return stop();
          if (k === 'earlier' || k === 'later') {
            const slider = $('seek'),
              elapsed = Number(slider.dataset.elapsed);
            return scene.seek((60 * (elapsed + (k === 'earlier' ? -1 : 1))) / Number(slider.max));
          }
          if (k === 'flow') return runClock();
          if (k === 'bite-next' || k === 'bite-prev') return scene.bite(k === 'bite-next' ? 1 : -1);
          if (k === 'freeze') return scene.pause();
          if (k === 'course-compose') {
            const walk = proposed.at(-1)?.input;
            if (!walk?.points) return;
            const text = [
              $('input')
                .value.trim()
                .replace(/[,;]+$/u, ''),
              S.HomeIntent.courseText(walk, t),
            ]
              .filter(Boolean)
              .join(', ');
            if (text.length > S.ScenarioPrompt.MAX_LENGTH) return error(new RangeError('long'));
            $('input').value = text;
            return compose();
          }
          if (k === 'stroll-speed') return playbackRate(rateIndex + 1);
          if (k === 'inspect') return scene.inspect();
          if (k === 'night-start') {
            if (!sheet.hidden) close();
            return scene.showNight();
          }
          if (k.startsWith('night-')) return scene.showNight(k.slice(6));
          if (k === 'wrist' || k.startsWith('wrist-')) return scene.showWrist(k.slice(6));
          if (k === 'forehead' || k.startsWith('forehead-')) {
            if (!sheet.hidden) close();
            return scene.showForehead(k.slice(9));
          }
          if (k === 'eye' || k.startsWith('eye-')) return scene.showPupil(k.slice(4));
          if (k === 'stance' || k.startsWith('stance-')) return scene.showStance(k.slice(7));
          if (k === 'shirt' || k.startsWith('shirt-')) {
            if (!sheet.hidden) close();
            return k === 'shirt' ? scene.showShirt() : scene.shirtAction(k.slice(6));
          }
          if (k === 'portrait') {
            if (!sheet.hidden) close();
            return scene.showFace();
          }
          if (k === 'until') return cut?.();
          if (k === 'glance') return scene.look();
          if (k === 'view' || k === 'camera') return scene.toggle(k === 'camera');
          if (busyNow()) return;
          if (k === 'window-preset') {
            $('opening').value = b.dataset.open;
            $('opening').dispatchEvent(new Event('input', { bubbles: true }));
            return;
          }
          if (k === 'device') return menu('device');
          if (k === 'range-play')
            return playRange(S.HomeRangeView.start(day, 'any', $('cadr')?.valueAsNumber));
          if (k === 'range-check') {
            if (deviceStudy.game.result || !$('cleaner').reportValidity()) return;
            deviceStudy.game.reveal(deviceStudy.band);
            return playRange(deviceStudy);
          }
          if (k === 'range-next') {
            if (deviceStudy.game.next()) playRange(deviceStudy);
            return;
          }
          if (k === 'range-csv')
            return a.save(
              new Blob([S.HomeRanges.csv(deviceStudy.game.log)], { type: 'text/csv;charset=utf-8' }),
              'seoul-pm25.csv',
            );
          if (k === 'filter-lens') return focusDevice(b.dataset.lens);
          if (k === 'filter-preset') {
            $('cadr').value = b.dataset.cadr;
            $('cadr').dispatchEvent(new Event('input', { bubbles: true }));
            return;
          }
          if (k === 'vent-watch') {
            if (!$('window-form').reportValidity()) return;
            const room = airPanel.read($, day);
            const condition = S.HomeResponse.ventPlan(day, room);
            const setup =
              room.entry !== day.entry ||
              room.maxAch !== day.maxAch ||
              room.ambient !== day.ambient ||
              room.cadr !== day.cadr
                ? { day: condition.context.day, lights, sky, minutes: 0, rebased: false }
                : null;
            return reviewCondition({ condition, setup });
          }
          if (k === 'watch-action') {
            if (!$('use')?.reportValidity()) return;
            const input = inputValue();
            const job =
              selected === 'fridge' && input.kind === 'meal'
                ? { id: 'table', input, pickup: 'fridge' }
                : { id: selected, input };
            const condition = S.HomeResponse.stopPlan(day, job);
            const manual = $('manual').checked;
            reviewCondition({ condition }, true);
            $('manual').checked = manual;
            return;
          }
          if (k === 'task-tour') return previewJourney();
          if (k.startsWith('journey-')) return journey?.click(k);
          if (k === 'tasks') return reviewTasks();
          if (k === 'task-other' || k === 'task-extend') {
            taskView.adjust(k, $, proposedTasks);
            previewTasks();
            $('task-preview').scrollIntoView({ block: 'start' });
            $('tasks').querySelector('[type=submit]').focus({ preventScroll: true });
            return;
          }
          if (k === 'live') return reviewGame();
          if (k === 'live-journal') return menu('journal');
          if (k === 'live-log' && hasLog()) return showLog();
          if (k === 'live-save' && hasLog()) {
            if (latest.plan.kind === 'overnight') {
              const r = { ...latest, stats: S.HomeOvernight.summarize(latest) };
              return a.save(
                new Blob([S.HomeOvernight.csv([r])], { type: 'text/csv;charset=utf-8' }),
                'home-overnight.csv',
              );
            }
            if (latest.plan.kind === 'tasks') return a.save(taskView.csv(latest), 'home-goals.csv');
            return a.save(cards.csv(latest), 'home-choices.csv');
          }
          if (k === 'watch') {
            const G = S.HomeResponse;
            const condition = G.evaluate(G.prepare(day, [], []), {
              metric: 'bladder',
              op: 'ge',
              level: S.WorldResponse.channels.bladder,
            });
            return reviewCondition({ condition }, true);
          }
          if (k.startsWith('resume-')) return resumeMeal(Number(k.slice(7)));
          if (k.startsWith('replay-')) return review(Number(k.slice(7)));
          if (k === 'checkpoint') {
            const raw = S.HomeArchive.dump({ day, player, lights, sky, sun });
            return a.save(new Blob([raw], { type: 'application/json' }), 'day.hwm-home.json');
          }
          if (k === 'load') return $('file').click();
          if (k === 'resume') return resume();
          if (k === 'undo') {
            const state = undo.pop();
            if (!state) return;
            flow.stop();
            chain = null;
            stop();
            day = state.day;
            lights = state.lights;
            sky = state.sky;
            sun = state.sun ?? S.HomeSun.standard;
            curtains = state.curtains ?? 0;
            Object.assign(
              player,
              state.player,
              state.view ? {} : { plan: player.plan, follow: player.follow },
            );
            if (state.view) scene.restore();
            refresh();
            return;
          }
          if (k === 'continue')
            return reset({ person: st.person, start: st.start, events: st.events, at: st.minute });
          if (k.startsWith('go-')) return request(k.slice(3));
          if (k.startsWith('pin-')) return request(k.slice(4));
          if (k.startsWith('use-')) return use(k.slice(4));
          if (k.startsWith('mode-')) return use(selected, k.slice(5));
          if (k === 'wait') return use('wait');
          if (k.startsWith('min-')) {
            $('minutes').value = k.slice(4);
            return preview('hm-minutes');
          }
          if (k === 'study' && selected === 'sofa' && !scene.flat) {
            if (!$('use').reportValidity()) return;
            execute(selected, inputValue(), true);
            return scene.study();
          }
          if (k === 'serve') return serve();
          if (k.startsWith('pick-')) return pick(k.slice(5));
          if (k === 'food-add' || k.startsWith('edit-') || k.startsWith('drop-')) {
            if (k.startsWith('drop-')) draft.foods.drop(k.slice(5));
            else draft.foods.select(k === 'food-add' ? '' : k.slice(5));
            preview();
            $(draft.foods.active ? 'amount' : 'food').focus();
            return;
          }
          if (k === 'food-more' || k === 'food-less') {
            const field = $('amount');
            field.value = Math.max(0.1, Math.min(20, field.valueAsNumber + (k === 'food-more' ? 1 : -1))).toFixed(
              1,
            );
            return preview('hm-amount');
          }
          if (k === 'box') {
            $('amount').value = S.Foods.record($('food').value).box;
            return preview('hm-amount');
          }
          if (k === 'cook-serve') {
            if (!$('use').reportValidity()) return;
            const hold = $('manual').checked;
            present({ jobs: S.HomeHob.jobs(day, { pot: inputValue().pot, take: true }) });
            $('manual').checked = hold;
            return;
          }
          if (k === 'serve-hob') {
            const hold = $('manual')?.checked ?? false;
            present({ jobs: [S.HomeHob.serve(day)] });
            $('manual').checked = hold;
            return;
          }
          if (k === 'save') return a.save(csv(day, M.outside(player.p)), 'home-simulation.csv');
          if (k === 'apply') return a.apply(day, B.keyMetric[day.log.at(-1)?.action?.kind] || 'glucose');
          if (k === 'leave') return a.close();
          if (k === 'run') {
            const hold = $('manual')?.checked;
            if (roomDraft) applyRoom(roomDraft);
            route = proposed.map((job) => ({ ...job, hold }));
            $('input').value = '';
            close();
            refresh();
            if (!route.length) return report(t('집 설정을 적용했습니다.', 'Room settings applied.'));
            return followRoute();
          }
          menu(k);
        } catch (ex) {
          error(ex);
        }
      },
      { signal },
    );
    scene = S.HomeScene.create(
      scope,
      player,
      {
        editor: () => composer,
        course: () => (course?.large ? course : null),
        journey: () => journey ?? overnight?.scene,
        curtains: () => curtains,
        save: (blob, name) => a.save(blob, name),
        state: () => {
          const shown = roomDraft?.day ?? displayed;
          return {
            minute: shown.start + shown.at,
            cleaner: deviceFrame ?? S.HomeParticles.read(shown),
            device: deviceFrame ? deviceShot : '',
            sun: sunDraft?.sun ?? sun,
            sunMinute: sunDraft?.sunMinute,
            outlook: sunDraft?.outlook,
            lightDrag: sunDraft?.dragging,
            previewSun: !!sunDraft && $('sun-panel')?.open,
            temperature: shown.temperature,
            humidity: shown.humidity,
            air: shown.air,
            opening: pendingOpening ?? $('opening')?.valueAsNumber ?? shown.opening,
            maxAch: $('max-ach')?.valueAsNumber ?? shown.maxAch,
            curtains: $('drape')?.valueAsNumber ?? curtains,
            adjustWindow: !!$('opening'),
            previewPull: open === 'window' && $('opening')?.valueAsNumber !== shown.opening,
            lights: $('lights')?.value || roomDraft?.lights || lights,
            sky: $('settings')?.elements.namedItem('hm-sky')?.value || roomDraft?.sky || sky,
            at: shown.at,
            shown,
            data: shown.run.data,
            pantry: open === 'fridge',
            leftover,
            dishes,
            pot: player.target === 'table' && route[0]?.input?.fromPot && route[0]?.tray ? null : pot,
            tray: player.target === 'table' ? route[0]?.tray : undefined,
            trayPlate: player.target === 'table' ? route[0]?.trayPlate : undefined,
          };
        },
        passage: () => day.opening,
        window: (percent) => commitWindow(H.vent(day, percent)),
        windowReady() {
          if (pendingOpening === null) return;
          const next = H.vent(day, pendingOpening);
          pendingOpening = null;
          busy = false;
          status('');
          applyRoom({ day: next, lights, sky });
          refresh();
          if (route.length) followRoute();
          else if (living) chosen();
          else
            report(
              t('거실 창', 'Window') +
                ' · ' +
                airPanel.pct(day.opening, t) +
                ' · CO₂ ' +
                airPanel.ppm(S.HomeAir.read(day).ppm),
            );
        },
        purifier: () => menu('device'),
        operate,
        climate: () => {
          menu('time');
          if ($('air-panel')) $('air-panel').open = true;
        },
        inside: (mode) => {
          inside.command('inside');
          if (mode != null && !$('organs').hidden) inside.command('inside-' + mode);
        },
        breathe: inside.pose,
        flow: runClock,
        busy: busyNow,
        halt,
        sound,
        move: walk,
        strollSpeed: () => rates[rateIndex],
        strollProgress,
        interruptedWalk: () => {
          stop();
          error(new RangeError('distance'));
        },
        arrive,
        use,
        request,
        still,
        dismiss: close,
        interrupt: stop,
        flat: () => menu('places'),
      },
      signal,
      t,
    );
    // Only frame a fresh visit. A resumed day keeps its saved camera and facing.
    if (!cached?.player && !scene.flat) Object.assign(player, { follow: true, heading: 0.37 });
    $('seek').addEventListener('pointerdown', () => scene.pause(true), { signal });
    status('');
    refresh();
    scene.wake();
    if (options.park) explorePark(options);
    else if (options.resumeSection) scene.resumeSection(cached?.section);
    else if (options.sliceGroup) reveal(options);
    else if (options.windowPart) {
      reveal({
        ...S.HomeSectionView.windowFor(options.windowPart, options.opening),
        sliceAxis: options.sliceAxis,
      });
    } else if (options.timing) timing();
    else if (options.stroll) {
      menu('stroll');
      if (options.stroll === 'custom') {
        $('stroll').querySelector('input[value="custom"]').checked = true;
        planStroll();
        course.mode(true);
      }
    } else if (options.balcony) {
      if (cached?.player) present({ jobs: S.HomeIntent.toBalcony(day) });
      else request('balcony');
    } else if (options.compose) compose();
    else if (options.mealTime)
      reviewOvernight(
        { ...S.HomeOvernight.timing(), urineTrace: options.urineTrace },
        null,
        !day.at && !day.events.length,
      );
    else if (options.dinner) reviewOvernight(S.HomeOvernight.dinner(), null, !day.at && !day.events.length);
    else if (options.overnight) reviewOvernight({}, null, !day.at && !day.events.length);
    else if (options.swallow) previewBite(true);
    else if (options.bite) previewBite();
    else if (options.dew || options.wipe) scene.showDew('', { mode: 'trial', wipe: options.wipe });
    else if (options.forehead) scene.showForehead('', { compare: true });
    else if (options.face && !scene.flat) scene.showFace();
    else if (options.face || options.pupil) scene.showPupil('');
    else if (options.bed) previewBed();
    else if (options.breeze) previewBreeze(true);
    else if (options.night) scene.showNight('', { epoch: 310 });
    else if (options.foodTrace || options.request || options.airflow || options.airTrace) {
      const text =
        options.airflow || options.airTrace
          ? t(
              '서울 초미세먼지 2021-12-07, 창문 열고 실내 자전거 100W 10분 타고 소파에서 20분 쉬기, ',
              'Seoul PM2.5 2021-12-07, open the window and bike at 100W for 10 minutes then rest for 20 minutes on the sofa, ',
            ) +
            (options.airTrace === 'face'
              ? t('코앞 공기', 'air at my nose')
              : options.airTrace
                ? t('들이마신 미세먼지 추적', 'trace inhaled PM2.5')
                : t('공기 지도', 'air map'))
          : options.foodTrace
            ? t(
                '초코파이 한 상자 먹고 한 시간 뒤 소변, 한입 추적',
                'Eat a box of Choco Pies then pee after an hour, trace a bite',
              )
            : options.request;
      $('input').value = text;
      read(text, !!options.gastric);
    }
    return {
      openParkLink(entry) {
        if (!parkWalk) return false;
        parkWalk.open(entry);
        return true;
      },
      dispose() {
        const section = scene.sectionView();
        parkWalk?.dispose();
        parkWalk = null;
        composer?.dispose();
        if (animating) scene.cancel();
        journey?.dispose();
        journey = null;
        overnight?.dispose();
        uro?.dispose();
        abort.abort();
        clearTimeout(timer);
        P.stop(player);
        revision++;
        incoming = null;
        a.remember({
          section,
          day,
          player,
          undo,
          lights,
          sky,
          sun,
          curtains,
          latest: hasLog() ? latest : null,
          from: JSON.stringify(S.Dynamics.personOf(st.person)),
        });
      },
    };
  }
  S.HomeLab = Object.freeze({ create, csv });
})(globalThis);
