/* Inspect a representative bite or sip without seeking the forecast clock. */
(function (S) {
  'use strict';
  const G = S.MealGesture;
  const { icon } = S.WorldView;
  const prep = (t) => `<div id="mb-head" hidden>
    <div class="tg-tabs" role="group" aria-label="${t('섭취 동작', 'Intake phase')}">
      <button type="button" data-mb-phase="hand" aria-pressed="true">${t('손과 입', 'Reach')}</button>
      <button type="button" data-mb-phase="mouth" aria-pressed="false">${t('씹기', 'Chew')}</button>
      <button type="button" data-mb-phase="transit" aria-pressed="false">${t('식도', 'Transit')}</button>
    </div>
    <button type="button" id="mb-close">${icon('human', 15)}${t('돌아가기', 'Return')}</button>
  </div>
  <div id="mb-caption" hidden>
    <select id="mb-pick" aria-label="${t('한입 순서와 식사 시작 후 경과 시간', 'Bite number and elapsed time from meal onset')}"></select>
    <span id="mb-title"></span>
  </div>`;
  const open = (t) =>
    `<button type="button" id="mb-open" aria-controls="mb-panel" hidden>${icon('meal', 16)}<span>${t('섭취 동작', 'Intake')}</span></button>`;
  const controls = (
    t,
  ) => `<section id="mb-panel" aria-label="${t('섭취 동작 따로 재생', 'Independent intake replay')}" hidden>
     <div class="mb-scrub">
      <input type="range" id="mb-time" min="0" step="any" max="1" value="0" aria-label="${t('동작 시간, 초', 'Motion time in seconds')}">
      <span id="mb-clock"></span>
     </div>
     <div class="mb-tools">
       <div class="tg-tabs" role="group" aria-label="${t('동작 시점 선택', 'Select moment')}">
        <button type="button" id="mb-first">${t('처음', 'Start')}</button>
        <button type="button" id="mb-mark"></button>
        <button type="button" id="mb-last"></button>
       </div>
       <select id="mb-reference" hidden aria-label="${t('위에 90% 도달하는 참고 시간', 'Reference time for 90% entry')}"></select>
       <span id="mb-amount"></span>
     </div>
     <div id="mb-flow" hidden>
       <div id="mb-strip" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<i class="mb-region-${i}"></i>`).join('')}</div>
       <div id="mb-regions">${[t('식도 상부', 'Upper'), t('중부', 'Middle'), t('하부', 'Lower'), t('위 도달', 'Stomach')].map((k, i) => `<span class="mb-region-${i}">${k}<b></b></span>`).join('')}</div>
     </div>
     <p id="mb-note"></p>
  </section>`;

  function create(root, l, signal, { pause, paint, interrupt }) {
    const { t } = l;
    const q = (k) => root.querySelector('#mb-' + k);
    const phases = Array.from(root.querySelectorAll('[data-mb-phase]'));
    const top = root.querySelector('#mu-visual');
    const mesh = root.querySelector('#mu-mesh');
    const normal = top.querySelectorAll('.mu-level,#mu-scene-time,.mu-fine,.mu-mass,#mu-pins');
    const on = (el, event, fn) => el.addEventListener(event, fn, { signal });
    const click = (k, fn) => on(q(k), 'click', fn);
    const set = (k, v) => (q(k).textContent = v);
    const title = mesh.getAttribute('aria-label');
    let plan = null,
      session = null,
      phase = null,
      quartile = 1,
      seconds = 0,
      view = null;
    let owner = null,
      recipe = null;
    const transit = () => phase === 'transit';
    const solid = () => session?.type === 'solid';
    const stage = () => session.stage(phase, quartile);
    const name = () => (solid() ? t('한입', 'One bite') : t('한 모금', 'One sip'));
    const regionBars = Array.from(q('strip').children);
    const regionValues = Array.from(q('regions').querySelectorAll('b'));
    function show(flag) {
      for (const el of normal) el.hidden = flag;
      for (const k of ['head', 'caption', 'panel']) q(k).hidden = !flag;
      q('open').hidden = flag || !plan;
      top.classList.toggle('mb-active', flag);
      mesh.setAttribute(
        'aria-label',
        flag ? name() + ' · ' + t('독립 재생', 'Separate replay') + ' · ' + title : title,
      );
    }
    function close() {
      if (!session) return;
      session = view = phase = null;
      seconds = 0;
      show(false);
      pause();
      paint();
    }
    function configure() {
      const path = transit();
      for (const el of phases) {
        el.hidden = el.dataset.mbPhase === 'mouth' && !solid();
        el.setAttribute('aria-pressed', String(el.dataset.mbPhase === phase));
      }
      q('reference').hidden = q('flow').hidden = !path;
      q('amount').hidden = path;
      q('pick').hidden = path || plan.slots.length < 2;
      set('mark', path ? '50%' : phase === 'hand' ? t('입술 접촉', 'Contact') : t('씹기', 'Chew'));
      set('last', path ? '90%' : phase === 'hand' ? t('마침', 'End') : t('삼킴', 'Swallow'));
      const material = solid()
        ? t('젤리 약 2 g · 31명', '~2 g jelly · 31 people')
        : t('물 15 mL · 29명', '15 mL water · 29 people');
      const caution = t(
        '동작 예시입니다. 식후 시계와 예측은 그대로 유지됩니다.',
        'Illustrative motion. The meal clock and predictions stay fixed.',
      );
      const info =
        material +
        t(
          ' · 90% 통과 시간 · Sood 등(2020). 선택한 음식의 실측값이 아닙니다.',
          ' · Time to 90% entry · Sood et al. (2020). This food was not measured.',
        );
      const dose = session.bite?.dose;
      const estimate = dose
        ? t('한입당 탄수화물 ', 'Carbs per bite ') +
          dose.carbs.toFixed(1) +
          ' g' +
          (dose.sugars == null ? '' : t(' (당류 ', ' (sugars ') + dose.sugars.toFixed(1) + ' g)') +
          '. '
        : '';
      set('note', path ? info : estimate + caution);
      set(
        'amount',
        dose
          ? dose.grams.toFixed(1) + t(' g 한입', ' g bite')
          : solid()
            ? t('대표 한입', 'Example bite')
            : t('동작 예시', 'Example sip'),
      );
    }
    function seek(value, quick = false) {
      seconds = Math.max(0, Math.min(value, stage().end));
      pause();
      paint(quick);
    }
    function choose(next) {
      phase = next;
      view = G.home(phase);
      configure();
      seek(stage().mark);
    }
    function update(lap, k) {
      if (lap === owner && k === recipe) return;
      close();
      owner = lap;
      recipe = k;
      plan = G.forMeal(lap, k);
      q('open').hidden = !plan;
      q('open').querySelector('span').textContent =
        plan?.type === 'solid' ? t('한입 보기', 'One bite') : t('한 모금 보기', 'One sip');
    }
    function enter() {
      if (!plan || session) return;
      session = plan.select();
      if (!session) {
        q('open').hidden = true;
        return;
      }
      interrupt();
      quartile = 1;
      q('pick').replaceChildren(
        ...plan.slots.map(({ number, count, after }, i) => {
          const s = Math.round(after);
          const time = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
          return new Option(number + '/' + count + ' · +' + time, String(i));
        }),
      );
      q('reference').replaceChildren(
        ...session.clocks.map(
          (v, i) =>
            new Option(
              ['Q1', t('중앙값', 'Median'), 'Q3'][i] + ' · ' + v.toFixed(1) + t('초', ' s'),
              String(i),
            ),
        ),
      );
      q('reference').value = '1';
      show(true);
      choose('hand');
      phases[0].focus({ preventScroll: true });
    }
    click('open', enter);
    on(q('pick'), 'change', () => {
      const next = plan.select(q('pick').selectedIndex);
      if (!next) return close();
      session = next;
      configure();
      seek(stage().mark);
    });
    click('close', () => {
      close();
      q('open').focus({ preventScroll: true });
    });
    for (const el of phases) on(el, 'click', () => choose(el.dataset.mbPhase));
    click('first', () => seek(0));
    click('mark', () => seek(stage().mark));
    click('last', () => seek(phase === 'mouth' ? stage().swallow + 0.48 : stage().end));
    on(q('reference'), 'change', () => {
      quartile = Number(q('reference').value);
      seek(seconds);
    });
    on(q('time'), 'input', () => seek(q('time').valueAsNumber, true));
    on(q('time'), 'keydown', (ev) => {
      const step = ev.shiftKey ? 0.5 : 0.05;
      const target = {
        Home: 0,
        End: stage().end,
        ArrowRight: seconds + step,
        ArrowUp: seconds + step,
        ArrowLeft: seconds - step,
        ArrowDown: seconds - step,
      }[ev.key];
      if (typeof target === 'number') {
        ev.preventDefault();
        seek(target, true);
      }
    });

    function report(row, frame) {
      const duration = row.end.toFixed(2);
      const time = seconds.toFixed(2) + ' / ' + duration + t('초', ' s');
      set('clock', time);
      const input = q('time');
      input.max = String(row.end);
      input.value = String(seconds);
      input.setAttribute('aria-valuetext', time);
      input.style.setProperty('--tg-value', (seconds * 100) / row.end + '%');
      let status;
      if (row.packet) {
        row.packet.regions.forEach((v, i) => {
          regionBars[i].style.width = 100 * v + '%';
          regionValues[i].textContent = (100 * v).toFixed(1) + '%';
        });
        status = t('식도에서 위까지 · 참고 시계', 'Esophagus to stomach · reference');
      } else if (phase === 'mouth') {
        status = t('턱 벌어짐 ', 'Jaw opening ') + row.chew.gap.toFixed(1) + ' mm';
      } else if (solid()) {
        const g = row.chew.held;
        status =
          g === null
            ? t('손에서 입까지', 'Hand to mouth')
            : t('손에 남은 양 ', 'Still held ') + g.toFixed(1) + ' g';
      } else status = t('컵 기울기 ', 'Glass tilt ') + frame.pose.drink.tilt.toFixed(1) + '°';
      set('title', (q('pick').hidden ? name() + ' · ' : '') + status);
    }
    function draw(renderer, w, h, quick) {
      const row = session.read(phase, seconds, quartile);
      const shot = session.scene(row);
      const camera = G.camera(phase, view, w, h, shot.pose);
      renderer.draw(camera, { ...shot, highDetail: !quick }, quick);
      report(row, shot);
      mesh.dataset.layer = phase;
      mesh.dataset.activity = session.type;
      mesh.dataset.phase = seconds.toFixed(3);
      mesh.dataset.backend = renderer.info().backend;
      mesh.dataset.triangles = String(renderer.info().triangleCount);
    }
    function advance(dt) {
      const end = stage().end;
      seconds = Math.min(seconds + dt, end);
      return seconds < end;
    }
    function begin() {
      // Begin with the approach if the panel is on its initial contact pose.
      if (seconds >= stage().end - 1e-8 || (phase === 'hand' && Math.abs(seconds - stage().mark) < 1e-8))
        seconds = 0;
    }
    return {
      update,
      draw,
      advance,
      begin,
      close,
      active: () => !!session,
      view: () => view,
      reset: () => {
        view = G.home(phase);
      },
    };
  }
  S.MealGesturePanel = Object.freeze({ prep, open, controls, create });
})(globalThis.HWMStudio);
