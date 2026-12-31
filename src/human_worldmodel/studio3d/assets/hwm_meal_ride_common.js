/* Numeric edits apply to both arms. Relink food-sheet nutrients from
 * the original recipe every time, with no cumulative rounding. Preserve
 * meal times, other drinks, later samples and partial meal records. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    M = S.MealRideModel,
    F = S.Foods;
  function check(pass, reason) {
    if (!pass) throw new RangeError(reason);
  }
  function defaults(setup) {
    const { meal, start, end, before } = setup;
    const first = before.events
      .filter((e) => e.kind === 'void' && e.at >= start && e.at <= end)
      .sort((a, b) => a.at - b.at)[0];
    return {
      portion: meal.items ? F.total(meal.items).weight : meal.amount,
      gi: meal.gi * 100,
      water: 0,
      void: !!first,
      at: first ? first.at - start : 60,
      percent: first ? first.amount : 100,
    };
  }
  function resize(meal, prior, params) {
    if (params.gi === prior.gi && params.portion === prior.portion) return meal;
    check(!meal.offer && params.portion > 0 && Number.isFinite(params.portion), 'portion');
    check(params.gi >= 35 && params.gi <= 100 && Number.isFinite(params.gi), 'gi');
    const gi = params.gi === prior.gi ? meal.gi : params.gi / 100;
    const factor = params.portion / prior.portion;
    let changes = { ...meal, gi };
    if (meal.items) {
      const items = meal.items.map((v) => F.entry(v.id, v.grams * factor, 'grams'));
      const recipe = F.total(items);
      changes = { ...recipe.numeric, items: recipe.items, duration: meal.duration, gi };
    } else if (params.portion !== prior.portion) {
      changes.amount = params.portion;
      for (const k of [...Object.keys(D.ingredients), ...Object.keys(D.mealDetails)]) {
        if (meal[k] != null) changes[k] = meal[k] * factor;
      }
    }
    check(changes.amount >= D.events.meal.min && changes.amount <= D.events.meal.max, 'mealAmount');
    return D.makeEvent('meal', meal.at, changes);
  }
  function configure(setup, values) {
    const prior = defaults(setup),
      params = { ...prior, ...values };
    const { start, end, index, before: run } = setup;
    const resized = resize(setup.meal, prior, params);
    check(
      params.water === 0 || (Number.isFinite(params.water) && params.water >= 10 && params.water <= 1500),
      'water',
    );
    check(typeof params.void === 'boolean', 'sample');
    if (params.void)
      check(
        Number.isInteger(params.at) &&
          params.at >= 0 &&
          params.at <= 120 &&
          start + params.at < 1440 &&
          Number.isFinite(params.percent) &&
          params.percent >= 1 &&
          params.percent <= 100,
        'sample',
      );
    const sampleEdit =
      params.void !== prior.void ||
      (params.void && (params.at !== prior.at || params.percent !== prior.percent));
    if (resized === setup.meal && !params.water && !sampleEdit) return setup;
    const target = M.meals(run)[index];
    const dose = resized !== setup.meal;
    const events = [],
      history = [];
    run.events.forEach((e, i) => {
      if (prior.void && sampleEdit && e.kind === 'void' && e.at === start + prior.at) return;
      events.push(e === target && dose ? resized : e);
      const original = setup.history[i] || [];
      history.push(
        e === target
          ? original.filter(
              (k) =>
                !(k === 'portion' && prior.portion !== params.portion) &&
                !(k === 'gi' && prior.gi !== params.gi),
            )
          : [...original],
      );
    });
    if (params.water) {
      events.push(D.makeEvent('water', start, { amount: params.water }));
      history.push([]);
    }
    if (params.void && sampleEdit) {
      const at = start + params.at;
      check(!events.some((e) => e.kind === 'void' && e.at === at), 'sample');
      events.push(D.makeEvent('void', at, { amount: params.percent }));
      history.push([]);
    }
    const before = D.plan(run.person, events, run.n, run.start),
      meal = M.meals(before)[index];
    const context = before.events.filter((e) => e !== meal && e.at < end && e.at + (e.duration || 1) > start);
    return { ...setup, before, history, meal, context };
  }
  function markup(t, field) {
    return `<details id="mr-shared"><summary>${t('A·B 공통 식사와 배뇨 조정', 'Adjust meal and void in both arms')}</summary>
    <div class="mr-grid">
      ${field('portion', t('식사량 (g)', 'Portion (g)'))}${field('gi', t('혈당지수', 'GI'))}
      <p id="mr-recipe"></p>
      ${field('water', t('추가 물 (mL)', 'Water (mL)'))}
      <div class="mr-between"><label><input type="checkbox" id="mr-void"> ${t('첫 배뇨 포함', 'Include first void')}</label>
       <button type="button" id="mr-revert">${t('공통값 복원', 'Restore shared values')}</button></div>
      ${field('at', t('배뇨 (분 후)', 'Void (+min)'))}
      ${field('percent', t('배출 비율 (%)', 'Empty (%)'))}
      <p>${t('식사 끝에 물을 추가합니다. 0 또는 10~1,500 mL를 입력하세요. 첫 배뇨만 바꾸며 방광 속 소변에서 해당 비율을 비웁니다.', 'Extra water at meal end, 0 or 10–1,500 mL. Edits only the original first void. The percentage is the fraction of bladder volume emptied.')}</p>
    </div>
   </details>`;
  }
  function create(root, t, signal, change) {
    const q = (k) => root.querySelector('#mr-' + k);
    const on = (el, event, fn) => el.addEventListener(event, fn, { signal });
    const fields = ['portion', 'gi', 'water', 'at', 'percent'];
    let raw,
      params,
      dirty = false,
      latest;
    function load(setup) {
      raw = latest = setup;
      params = defaults(raw);
      dirty = false;
      const meal = raw.meal;
      const grams = !!meal.items;
      const specs = {
        portion: [grams ? 1 : 0.1, grams ? Math.max(2 * params.portion, 500) : 360, grams ? 1 : 0.5],
        gi: [35, 100, 1],
        water: [0, 1500, 10],
        at: [0, Math.min(120, 1439 - raw.start), 1],
        percent: [1, 100, 1],
      };
      q('field-portion').querySelector('label').textContent = grams
        ? t('음식 무게 (g)', 'Food (g)')
        : t('탄수화물 (g)', 'Carbs (g)');
      q('field-portion').hidden = !!meal.offer;
      q('field-gi').hidden = !!(meal.offer || meal.drinkRate);
      q('recipe').textContent = meal.offer
        ? t(
            '일부만 먹은 식사의 제공량과 섭취 시간은 유지합니다.',
            'Partial meals keep their original serving and duration.',
          )
        : t(
            '섭취 시간을 고정하고 같은 조성으로 양을 조절합니다.',
            'Portion scales at fixed composition and eating time.',
          );
      q('void').checked = params.void;
      for (const k of fields) {
        const [min, max, step] = specs[k];
        const el = q(k),
          slider = q(k + '-s');
        const label = q('field-' + k).querySelector('label').textContent;
        slider.setAttribute('aria-label', label);
        slider.min = el.min = min;
        slider.max = max;
        el.max = k === 'portion' && grams ? F.limit * 2000 : max;
        slider.step = step;
        el.step = k === 'at' ? '1' : 'any';
        el.required = true;
        el.value = slider.value = params[k];
        el.removeAttribute('aria-invalid');
      }
      visible();
    }
    function visible() {
      q('field-at').hidden = q('field-percent').hidden = !params.void;
    }
    function read() {
      if (!dirty) return latest;
      latest = configure(raw, params);
      dirty = false;
      return latest;
    }
    for (const k of fields) {
      const el = q(k),
        slider = q(k + '-s');
      for (const node of [el, slider])
        on(node, 'input', () => {
          if (node === slider) el.value = slider.value;
          else if (Number.isFinite(el.valueAsNumber)) slider.value = el.value;
          params[k] = el.valueAsNumber;
          dirty = true;
          el.setAttribute(
            'aria-invalid',
            String(!el.validity.valid || (k === 'water' && params.water > 0 && params.water < 10)),
          );
          change(node === slider);
        });
    }
    on(q('void'), 'change', () => {
      params.void = q('void').checked;
      dirty = true;
      visible();
      change(false);
    });
    on(q('revert'), 'click', () => {
      load(raw);
      change(false);
    });
    return { load, read };
  }
  S.MealRideCommon = Object.freeze({ configure, defaults, markup, create });
})(globalThis.HWMStudio);
