/* A single display cursor for the hand, jaw and pharyngeal section.
 * Select a meal in the paired day without changing either schedule. */
(function (S) {
  'use strict';
  const M = S.MotionBite;
  const b = (k, label, content = label) => S.WorldView.btn('mv-bite-' + k, label, content);
  function panel(t) {
    return `<section id="wbite-card" hidden>
   <div class="wbite-top"><label for="wmv-bite-at">${t('한입 추적', 'One bite')}</label><select id="wmv-bite-at"></select></div>
   <div class="wbite-top">${b('enter', t('한입을 손에서 입안까지 따라가기', 'Follow food from the hand into the mouth'), t('한입 보기', 'Follow bite'))}
   ${b('later', t('식사를 마친 30분 뒤의 모의 혈당', 'Simulated glucose 30 minutes after finishing'), t('식후 30분', '+30 min'))}</div>
   <div id="wbite-editor" hidden>
     <div class="wbite-top">${b('prev', t('앞 한입', 'Previous bite'), '‹')}<select id="wmv-bite-index" aria-label="${t('한입 순서', 'Bite number')}"></select>${b('next', t('다음 한입', 'Next bite'), '›')}</div>
     <div class="wbite-top" id="wbite-chewing"><label for="wmv-bite-pace">${t('씹는 박자', 'Chewing')}</label><select id="wmv-bite-pace">
     ${S.MealTiming.cycle.map((n, i) => `<option value="${i}">${[t('빠름', 'Fast'), t('중앙', 'Median'), t('느림', 'Slow')][i]} · ${n.toFixed(3)} s</option>`).join('')}</select></div>
     <p id="wbite-dose"></p><p id="wbite-mass"></p>
     <div id="wbite-ledger" aria-hidden="true"><i></i><i></i><i></i></div>
     <p id="wbite-caution"></p>
     ${S.BitePassageView.panel(t)}
     ${S.WorldView.btn('bolus-day-example', t('첫 한입이 위까지 내려가는 예문 넣기', 'Insert a first bite example'), t('한 상자 예문 넣기', 'Insert box example'))}
   </div>
   ${S.WorldView.btn('mv-bt-open', t('소화 가능한 탄수화물을 두 전신에서 추적', 'Follow digestible carbohydrate through both bodies'), t('몸속 경로 보기', 'Trace digestion'))}
   <p id="wbite-horizon"></p>
   ${S.WorldView.btn('bite-day-example', t('한 상자와 식후 물 400mL 비교 예문 넣기', 'Insert the example comparing a box of Choco Pie with or without 400 mL of water'), t('한 상자 예문 넣기', 'Insert box example'))}
   <details><summary>${t('측정값과 가정', 'Measurements and assumptions')}</summary>
    <p>${t('손과 입안은 같은 식사 시각을 보여 줍니다. 금색 표시는 음식의 위치를 뜻합니다. 씹는 동작을 바꿔도 하루 계산에는 입력한 식사량과 시간만 한 번 반영됩니다.', 'Both views share the same meal time. Gold marks position only. The day solver counts the scheduled meal once regardless of gestures or chewing tempo.')}</p>
    <p>${t('씹는 박자는 아침 식사를 한 65~89세 88명의 입안 노출 시간과 씹기 횟수로 구했습니다. 빠름과 느림은 25·75 백분위수입니다. 턱 운동 폭은 껌을 씹은 연구의 참고치입니다. 음식별 실측 궤적은 없습니다.', 'Chewing intervals divide oral exposure by chew count in 88 adults aged 65–89 eating a fixed breakfast. Fast and slow use the 25th and 75th percentiles. Jaw excursion uses gum-chewing references. Food-specific trajectories were not recorded.')}</p>
    <p>${t('손목은 U-Limb의 먹기 동작을 바탕으로 추정합니다. 입술·혀·목의 움직임과 한입당 한 번의 삼킴은 예시입니다. 삼킴 기능이나 흡인 위험을 평가할 수 없습니다.', 'The wrist follows a retargeted U-Limb gesture. Lip, tongue and throat motion and a single swallow per bite are illustrative. This cannot assess swallowing function or aspiration risk.')}</p>
    <p>${t('가상 인물의 혈당은 하루 모델의 모의값입니다. 공개 자료의 고정 아침 식사와 다른 음식에 대한 예측 정확도는 확인되지 않았습니다.', 'Glucose is simulated for the synthetic day. Predictions have not been validated on other foods using the fixed-breakfast study.')}</p>
    ${S.WorldView.research(t, 'bite')}
    ${S.WorldView.research(t, 'breakfast')}
   </details>
  </section>`;
  }
  function overlay(t) {
    return `<section id="wbite" hidden>
    <div class="wbite-line"><span id="wbite-which"></span><span id="wbite-gap"></span></div>
    <div class="wbite-track" aria-hidden="true"><i id="wbite-progress"></i></div>
    ${S.BitePassageView.controls(t)}
    <div class="wbite-actions" id="wbite-hand">
    ${b('replay', t('처음부터 한입 재생', 'Replay this bite from the start'), S.WorldView.icon('reset', 14))}
    ${b('touch', t('입술에 닿는 순간', 'At lip contact'), t('물기', 'Bite'))}
    ${b('chew', t('씹는 동작', 'Chewing cycle'), t('씹기', 'Chew'))}
    ${b('swallow', t('삼키는 동작', 'Swallowing'), t('삼킴', 'Swallow'))}
    ${S.WorldView.btn('mv-bp-open', t('식도를 통해 위까지 따라가기', 'Follow this bite to the stomach'), t('식도', 'Tube'))}
    ${b('dental', t('치아 확대와 입안 단면 전환', 'Toggle dental and section views'), t('치아', 'Teeth'))}
    ${b('leave', t('같은 시각의 전신으로', 'Return to both bodies at this time'), t('전신', 'Body'))}
    </div>
  </section>`;
  }
  function create(host, root, t) {
    const passage = S.BitePassageView.create(host, root, t);
    const el = (k) => host.querySelector('#wbite' + (k ? '-' + k : ''));
    const ctl = (k) => host.querySelector('#wmv-bite' + (k ? '-' + k : ''));
    const btn = (k) => host.querySelector('[data-w="mv-bite-' + k + '"]');
    const text = (e, v) => {
      if (e && e.textContent !== v) e.textContent = v;
    };
    const stages = {
      reach: t('손 뻗기', 'Reach'),
      bite: t('물기', 'Bite'),
      chew: t('씹기', 'Chew'),
      swallow: t('삼킴', 'Swallow'),
      rest: t('멈춤', 'Rest'),
    };
    let meals = [],
      meal,
      choice,
      focus,
      trial,
      q = 1,
      rate = 1,
      dental = false,
      primary,
      inside,
      last;
    function release() {
      passage.release();
      if (el('card')) el('card').dataset.passing = 'false';
      focus = null;
      primary = inside = last = null;
      root.dataset.biting = root.dataset.dental = 'false';
      el('').hidden = true;
      if (el('editor')) el('editor').hidden = true;
      dental = false;
    }
    function at(minutes) {
      return S.LiveMotionPlot.time(trial.a, minutes * 60).slice(0, 5);
    }
    function horizon() {
      if (!meal) return null;
      const { at, minutes } = meal.plan;
      const i = at + minutes + 30;
      if (!minutes || i > Math.min(trial.a.n, trial.b.n)) return null;
      return { minute: i, a: trial.a.data.glucose[i], b: trial.b.data.glucose[i] };
    }
    function select(index, i = 0) {
      meal = meals.find((v) => v.index === index) ?? meals[0];
      if (!meal) return;
      choice = meal.list.find((s) => s.i === i) ?? meal.list[0];
      ctl('at').value = String(meal.index);
      const menu = ctl('index');
      menu.replaceChildren(
        ...meal.list.map(
          (item) => new Option(t('한입 ', 'Bite ') + (item.i + 1) + ' / ' + meal.plan.count, String(item.i)),
        ),
      );
      menu.value = String(choice.i);
      const h = horizon();
      btn('later').disabled = !h;
      text(
        el('horizon'),
        h
          ? t('모의 혈당 ', 'Simulated ') +
              at(h.minute) +
              ' · A ' +
              h.a.toFixed(1) +
              ' / B ' +
              h.b.toFixed(1) +
              ' mg/dL'
          : t(
              '섭취 시간이 있는 식사를 선택하면 식후 30분 값을 볼 수 있습니다.',
              'Choose a timed meal for the +30 min value.',
            ),
      );
    }
    function setup(first, pair) {
      release();
      trial = pair?.trial;
      meals = trial?.day ? M.clips(trial, first, pair.peer) : [];
      meal = choice = null;
      if (!el('card')) return;
      el('card').hidden = !meals.length;
      if (!meals.length) return;
      ctl('at').replaceChildren(
        ...meals.map(({ plan: p, index }) => {
          const title = p.single ? t(...S.Foods.record(p.single).name) : t('식사', 'Meal');
          return new Option(at(p.at) + ' · ' + title, String(index));
        }),
      );
      select();
    }
    function describe() {
      const { plan, dose } = focus;
      const grams = dose ? dose.grams.toFixed(1) + ' g' : '';
      const n = meal.list.indexOf(choice);
      btn('prev').disabled = n === 0;
      btn('next').disabled = n === meal.list.length - 1;
      ctl('index').value = String(choice.i);
      ctl('pace').value = String(q);
      ctl('index').disabled = meal.list.length === 1;
      el('ledger').hidden = !dose;
      el('mass').hidden = !dose;
      text(
        el('dose'),
        dose
          ? [
              dose.piece ? t('조각 ', 'Piece ') + dose.piece + '/' + dose.pieces : null,
              grams,
              t('탄수화물 ', 'Carb ') + dose.carbs.toFixed(2) + ' g',
              dose.sugars == null ? null : t('당류 ', 'Sugars ') + dose.sugars.toFixed(2) + ' g',
            ]
              .filter(Boolean)
              .join(' · ')
          : t(
              '대표 동작 한 번 · 모형 음식, 한입의 양 미지정',
              'Demo prop · one gesture with no bite mass assigned',
            ),
      );
      const estimate = dose
        ? plan.pie
          ? t(
              '온전한 한 개를 세 입으로 나눈 예시입니다.',
              'Each whole pie is split into three illustrative bites.',
            )
          : t(
              '식사량을 비슷한 크기로 나눈 예시입니다.',
              'The meal is split into similar illustrative portions.',
            )
        : '';
      const blocked =
        meal.list.length !== plan.count
          ? t('다른 동작과 겹친 구간은 건너뜁니다.', 'Unavailable gestures are skipped.')
          : '';
      const warning =
        plan.carbs > 160
          ? t('탄수화물 160 g 초과 · 모형 범위 밖', 'Over 160 g carbohydrate · extrapolation')
          : '';
      text(el('caution'), [estimate, blocked, warning].filter(Boolean).join(' '));
      el('caution').dataset.warning = String(!!warning);
    }
    function begin(action, seconds = 0, value = null) {
      if (!meal) return null;
      const previous = focus;
      const transit =
        action === 'passage' || (passage.active() && ['at', 'index', 'prev', 'next'].includes(action));
      if (!transit) passage.release();
      if (action === 'at') select(value);
      if (action === 'index') choice = meal.list.find((s) => s.i === value) ?? choice;
      if (action === 'prev' || action === 'next') {
        const i = meal.list.indexOf(choice) + (action === 'next' ? 1 : -1);
        choice = meal.list[i] ?? choice;
      }
      if (action === 'pace' && [0, 1, 2].includes(value)) q = value;
      if (action === 'dental') dental = !dental;
      if (action === 'swallow' || transit) dental = false;
      if (!previous || action === 'replay') rate = 1;
      focus = M.program(choice, q);
      el('').hidden = el('editor').hidden = false;
      root.dataset.biting = 'true';
      root.dataset.dental = String(dental);
      describe();
      if (transit) return passage.start(focus);
      if (action === 'replay') return focus.start;
      if (action === 'swallow') return focus.swallow + 0.56;
      if (action === 'chew') return focus.chew;
      if (action === 'dental' || action === 'pace')
        return Math.max(focus.start, Math.min(seconds, focus.end));
      return focus.touch;
    }
    function snapshot() {
      return meal
        ? { index: meal.index, i: choice.i, active: !!focus, q, dental, rate, passage: passage.snap() }
        : null;
    }
    function restore(s) {
      if (!s || !meals.length) return;
      select(s.index, s.i);
      q = s.q;
      dental = s.dental;
      if (s.active) begin('open');
      if (s.active && s.passage) passage.start(focus, s.passage);
      rate = s.rate;
    }
    function show(first, other, seconds) {
      if (!focus) return;
      if (!first?.pose?.seated || !other?.pose?.seated) {
        release();
        return;
      }
      primary = M.pose(first.pose, focus, seconds);
      inside = { ...primary, props: null };
      const f = focus.read(seconds);
      last = f;
      if (passage.active()) return passage.show(trial);
      const { plan, dose } = focus;
      const title = (key, v) => text(host.querySelector('#wcmp-' + key + '-title'), v);
      title('a', t('손과 입', 'Hand & mouth'));
      title('b', dental ? t('치아', 'Teeth') : t('입안 단면', 'Oral section'));
      const progress = (f.progress / f.count) * 100;
      const secondsHere =
        (seconds - focus.start).toFixed(2) + ' / ' + (focus.end - focus.start).toFixed(2) + ' s';
      const state = stages[f.stage];
      text(host.querySelector('#wmv-time'), secondsHere);
      text(host.querySelector('#wmv-phase'), state);
      text(host.querySelector('#wmv-delta'), f.cycle.toFixed(3) + ' s');
      text(el('gap'), t('앞니 이동 ', 'Incisor ') + f.gap.toFixed(1) + ' mm');
      text(
        el('which'),
        (dose ? t('한입 ', 'Bite ') + (focus.i + 1) + '/' + plan.count + ' · ' : t('예시 · ', 'Demo · ')) +
          t('씹기 ', 'Chew ') +
          (f.progress > 0 ? f.ordinal : 0) +
          '/' +
          f.count,
      );
      el('progress').style.width = progress + '%';
      const track = ctl('');
      track.max = String(focus.end - focus.start);
      track.value = String(f.elapsed);
      track.setAttribute('aria-valuetext', state + ' · ' + secondsHere);
      for (const k of ['touch', 'chew', 'swallow'])
        btn(k).setAttribute('aria-pressed', String((k === 'touch' ? 'bite' : k) === f.stage));
      const lens = btn('dental');
      text(lens, dental ? t('단면', 'Section') : t('치아', 'Teeth'));
      lens.setAttribute('aria-pressed', String(dental));
      if (dose) {
        text(
          el('mass'),
          [
            t('손 ', 'Hand ') + f.held.toFixed(1),
            t('입안 ', 'Mouth ') + f.mouth.toFixed(1),
            t('삼킴 ', 'Down ') + f.taken.toFixed(1) + ' g',
          ].join(' · '),
        );
        const bars = el('ledger').children;
        [f.held, f.mouth, f.taken].forEach((v, i) => (bars[i].style.width = (100 * v) / dose.grams + '%'));
      }
    }
    function info() {
      const s = snapshot();
      if (!s) return null;
      const { at, count, mass, mapped } = meal.plan;
      return {
        ...s,
        passage: passage.info(),
        at,
        count,
        mass,
        mapped,
        available: meal.list.length,
        post: horizon(),
        ...(focus
          ? {
              start: focus.start,
              end: focus.end,
              touch: focus.touch,
              chew: focus.chew,
              swallow: focus.swallow,
              dose: focus.dose,
              state: last ? { ...last } : null,
            }
          : {}),
      };
    }
    function geometry(left) {
      if (passage.active()) return passage.geometry(left);
      if (!focus || left) return { swallowFrame: null };
      return {
        swallowFrame: S.MouthMesh.frame(last, dental),
        levels: [0, 0, 0, 0, 1, 0, 0, 0],
        reveal: false,
      };
    }
    function framing(left, v) {
      if (!focus) return null;
      if (passage.active()) return passage.framing(left, v, inside);
      const center = left
        ? [0, 1.147, -0.304]
        : S.GaitRig.point(inside.bones.subarray(16, 24), [0, 1.54, dental ? 0.046 : 0.052]);
      const view = left
        ? v
        : { ...v, yaw: v.yaw - (dental ? 0.66 : 0.32), pitch: v.pitch - (dental ? 0.11 : 0.16) };
      return {
        view,
        center,
        span: left ? 0.378 : dental ? 0.155 : 0.165,
        height: left ? 0.431 : 0.171,
        bottom: 67,
        gap: 35,
      };
    }
    return {
      release,
      passage,
      setup,
      select,
      selection: () => choice,
      options: () => meals,
      begin,
      show,
      geometry,
      framing,
      info,
      horizon,
      snapshot,
      restore,
      active: () => focus,
      pose: (left) => (left && !passage.active() ? primary : inside),
      speed: () => rate,
      cycle: () => {
        rate = { 1: 2, 2: 4, 4: 0.25, 0.25: 0.5, 0.5: 1 }[rate] ?? 1;
      },
    };
  }
  S.MotionBiteView = Object.freeze({ panel, overlay, create });
})(globalThis.HWMStudio);
