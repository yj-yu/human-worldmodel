/* Follow the effect of a meal, drink or activity across the whole body.
 * Camera motion, cardiac phase and the simulation clock are independent.
 * This is a viewer: only explicit day controls edit the schedule.
 */
(function (S) {
  'use strict';
  const R = S.BodyResponse,
    M = S.BodyResponseMesh,
    V = S.WorldView,
    { btn, icon } = V;
  const active = (st) => st.studyMode === 'response';
  const fields = {
    hr: ['심박수', 'Heart rate', 'bpm', 1],
    flow: ['심박출량', 'Cardiac output', 'L/min', 2],
    breaths: ['호흡수', 'Respiratory rate', '/min', 1],
    ventilation: ['분당 환기', 'Ventilation', 'L/min', 1],
    oxygen: ['산소 섭취', 'O₂ uptake', 'mL/kg/min', 1],
    glucose: ['혈당', 'Blood glucose', 'mg/dL', 2],
    insulin: ['인슐린', 'Insulin', 'µU/mL', 2],
    stomach: ['위 탄수화물', 'Carbs in stomach', 'g', 2],
    intestine: ['소장 탄수화물', 'Carbs in bowel', 'g', 2],
    absorbed: ['누적 흡수', 'Carbs absorbed', 'g', 2],
    sweatRate: ['추가 발한', 'Extra sweat', 'mL/h', 1],
    evap: ['증발 냉각 요구', 'Evap. required', 'W', 1],
    energy: ['활동 에너지', 'Active energy', 'kcal', 1],
    retained: ['수분 순변화', 'Net fluid', 'mL', 1],
    formed: ['소변 생성', 'Urine formed', 'mL/min', 2],
    excreted: ['요당 생성', 'Glucose excreted', 'mg/min', 3],
    transit: ['요관 내 소변', 'In ureters', 'mL', 2],
    bladder: ['방광 내 소변', 'Bladder', 'mL', 1],
    storedGlucose: ['방광 내 포도당', 'Bladder glucose', 'mg', 2],
    concentration: ['요당 농도', 'Urine glucose', 'mg/dL', 3],
    released: ['배출 포도당', 'Glucose voided', 'mg', 2],
    voided: ['배뇨량', 'Void volume', 'mL', 1],
  };
  const family = {
    activity: ['활동', 'Activity'],
    food: ['식사', 'Meals'],
    drink: ['음료', 'Drinks'],
    weather: ['환경', 'Climate'],
    urinary: ['배뇨', 'Voids'],
    recovery: ['수면·긴장', 'Sleep & stress'],
  };
  const colors = ['#54e3bf', '#ffba73', '#96b8ff', '#f99fc0', '#c7acff', '#e7d97c'];
  const signed = (x) => (x > 0 ? '#ffb27b' : x < 0 ? '#76cdff' : '#b6c6d7');
  const short = (x, n = 1, sign = false) => {
    if (!Number.isFinite(x)) return '—';
    const num = Math.abs(x).toFixed(n);
    return (+num === 0 ? '' : x < 0 ? '−' : sign ? '+' : '') + num;
  };
  const fmt = (x, k, sign = false) => short(x, fields[k][3], sign);
  const unit = (k) => fields[k][2];
  const population = (t, g) => t(...family[g.type]);
  const heading = (t) => t('몸의 반응', 'Body response');
  const button = (id, label, body = '', css = '') => btn('rx-' + id, label, body, css);
  const lerp = (x, y, d) => x + (y - x) * d;
  const slots = (k) =>
    [2, 9, 10].includes(M.tissue[k])
      ? 0
      : [1, 11].includes(M.tissue[k])
        ? M.tissue[k] === 1
          ? 3
          : 1
        : [3, 4, 5].includes(M.tissue[k])
          ? 4
          : [6, 8].includes(M.tissue[k])
            ? 2
            : 5;
  const tool = (id, label, kind) => button(id, label, icon(kind, 16), 'wrx-tool');
  function trigger(t) {
    return button(
      'open',
      t('상황별 전신 반응 보기', 'Explore whole-body responses'),
      icon('pulse', 16) + '<span>' + heading(t) + '</span>',
      'wrx-entry',
    );
  }
  function markup(t) {
    const panel = t('지표 선택', 'Select an indicator'),
      input = t('효과를 볼 조건', 'Select an input');
    return `<section id="w-rx" hidden aria-label="${heading(t)}">
     <div id="wrx-top">
       <strong>${icon('pulse', 17)}<span>${heading(t)}</span></strong>
       <select id="wrx-factor" aria-label="${input}"></select>
       <div id="wrx-colors" role="group" aria-label="${t('인체 색상', 'Body palette')}">
        ${button('signals', t('반응색으로 보기', 'Show responses'), t('반응색', 'Effects'))}
        ${button('anatomy', t('해부색으로 보기', 'Anatomical colors'), t('해부색', 'Anatomy'))}
       </div>
       ${tool('motion', t('동작 재생', 'Play motion'), 'play')}
       ${tool('focus', t('선택 부위 확대', 'Focus on selected site'), 'focus')}
       ${tool('close', t('전신으로 돌아가기', 'Back to whole body'), 'close')}
     </div>
     <div id="wrx-field">
       <div id="wrx-aura"></div>
       <svg id="wrx-lines" aria-hidden="true">${Array.from({ length: 6 }, () => '<g fill="none"><path/><circle r="6"/><circle r="2.5"/></g>').join('')}</svg>
       <div id="wrx-pins">${Array.from({ length: 6 }, (_, idx) =>
         button(
           'pin-' + idx,
           panel,
           '<small></small><span><b></b><em></em></span><div><i></i><svg aria-hidden="true" viewBox="0 0 58 18" preserveAspectRatio="none"><path/><circle r="2"/></svg></div>',
           'wrx-pin',
         ),
       ).join('')}</div>
       <div id="wrx-label"><b></b><span></span></div>
       <div id="wrx-scale"><span>${t('감소', 'Lower')}</span><i></i>${t('증가', 'Higher')}</div>
       <div id="wrx-note">${S.TractView.caution(t, 'wrx-warning')}<span></span></div>
     </div>
     <div id="wrx-dock">
       <div id="wrx-head">
         <select id="wrx-key" aria-label="${panel}">${R.fields.map((k) => `<option value="${k}">${t(...fields[k])}</option>`).join('')}</select>
         <strong id="wrx-value"></strong><small id="wrx-unit"></small>
         <span class="wrx-space"></span><small id="wrx-by"></small><b id="wrx-number"></b>
         ${button('peak', t('이 조건의 절대 변화가 가장 큰 시각', 'Time of largest absolute change'), icon('targets', 14) + '<span>' + t('최대', 'Peak') + '</span>')}
         ${button('detail', t('관련 레이어 열기', 'Open related anatomy'), '<span></span>' + icon('arrow', 13))}
       </div>
       <div id="wrx-trend">
        <svg id="wrx-graph" viewBox="0 0 600 72" preserveAspectRatio="none" aria-hidden="true"></svg>
        <input id="wrx-seek" aria-label="${t('일정 시각', 'Day time')}" type="range" min="0" max="360" step="1">
       </div>
       <div id="wrx-times"><span></span><b></b><span></span></div>
       <div id="wrx-chips"></div>
     </div>
   </section>`;
  }
  // A missing input breaks the trace. In particular a void from an empty
  // bladder must not draw a zero concentration or bridge a missing sample.
  function line(values, a, b, X, Y) {
    let path = '',
      move = true;
    for (let t = a; t <= b; t++) {
      if (!Number.isFinite(values[t])) {
        move = true;
        continue;
      }
      path += (move ? 'M' : 'L') + X(t).toFixed(2) + ' ' + Y(values[t]).toFixed(2);
      move = false;
    }
    return path;
  }
  function peak(values) {
    let m = 0;
    if (values) for (const v of values) if (Number.isFinite(v)) m = Math.max(m, Math.abs(v));
    return m;
  }
  function boardMarkup(t) {
    return `<header><strong>${heading(t)}</strong><time></time>${button('csv', t('현재 지표의 분 단위 기여량 저장', 'Export minute contributions'), 'CSV')}</header>
   <article><small></small><h2></h2><div class="wrx-result"></div><p></p></article>
   <div class="wrx-cap"><b>${t('조건별 기여량', 'Input contributions')}</b><small></small></div>
   <div class="wrx-list"></div>
   <div class="wrx-identity"></div>
   <div class="wrx-sample"></div>
   <div class="wrx-related"></div>
   <details><summary>${t('계산 방법과 한계', 'Model and limits')}</summary>
      <p>${t('시각과 용량을 고정하고 조건의 모든 조합으로 같은 하루를 계산합니다. 각 조건을 추가했을 때의 차이를 가능한 모든 순서에 걸쳐 평균합니다. 반올림 전에 합하면 전체 변화량이 됩니다.', 'Holding doses and times fixed, the same model replays every subset. Each contribution is the average change from adding that input across all possible orders. They sum to the overall change before rounding.')}</p>
      <p>${t('7개 이상은 종류별로 묶습니다. 색의 세기는 지표마다 하루 중 최대 절댓값에 맞춥니다. 하루 전체를 쓰는 모의 분석이며 개인별 인과나 안전 기준을 알려주지 않습니다.', 'Days with seven or more events use input groups. Each metric has its own daily color scale. This retrospective simulation cannot identify personal causes or safety limits.')}</p>
   </details>`;
  }
  function create(host, st, actions, point, repaint) {
    const { t, at, eventName, eventLine } = st.l;
    const root = host.querySelector('#w-rx'),
      board = host.querySelector('#w-responseBoard');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((el) => [el.id.slice(4), el]));
    board.innerHTML = boardMarkup(t);
    const q = (s) => board.querySelector(s);
    const tools = Object.fromEntries(
      [...root.querySelectorAll('[data-w]')].map((b) => [b.dataset.w.slice(3), b]),
    );
    const pins = [...ui.pins.children],
      lines = [...ui.lines.children];
    const prior = st.response;
    const state = () => ({ key, index, focus, phase, original, natural });
    let key = prior?.key ?? 'glucose',
      index = prior?.index ?? -1,
      focus = prior?.focus ?? false,
      natural = prior?.natural ?? false;
    let run = null,
      engine = null,
      table = null,
      track = null,
      pose = null,
      poseKey = '',
      phase = prior?.phase ?? 16;
    let original = prior?.original ?? false,
      disposed = false,
      pending = 0,
      animation = 0;
    let scales = {},
      amplitudes = {},
      pinKeys = [],
      stamp = '',
      labelStamp = '',
      scheduled = '',
      fitted = +focus;
    let head = 0,
      foot = 0,
      windowAt = null,
      rect = null,
      scene = null,
      record = null;
    const label = (k) => t(...fields[k]);
    const clock = (m) => at(run.start, m);
    const set = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    const title = (node, text) => {
      node.title = text;
      node.setAttribute('aria-label', text);
    };
    const pressed = (el, on) => el.setAttribute('aria-pressed', String(on));
    const parts = () => engine.groups;
    // Sample readouts use the fully mixed contents immediately before a
    // void. Inventory always follows the state after the minute boundary.
    function bladder() {
      const day = st.result.current;
      if (key === 'concentration' || key === 'voided' || key === 'released') {
        const sample = day.samples.find((x) => x.at === st.minute);
        if (sample) return sample.ml + sample.remaining;
      }
      return day.data.bladder[st.minute];
    }
    const name = (i) => {
      if (i < 0) return t('전체 변화', 'All inputs');
      const g = parts()[i];
      if (g.members.length > 1) return population(t, g) + ' ×' + g.members.length;
      return eventName(g.kind);
    };
    const description = (i) =>
      parts()
        [i].members.map((k) => {
          const e = run.events[k];
          return clock(e.at) + ' · ' + eventName(e.kind) + ' ' + eventLine(e);
        })
        .join(' / ');
    const section = (k) => {
      if (M.renal(k)) return ['preset-tract', t('비뇨', 'Urinary')];
      if (['breaths', 'ventilation', 'oxygen'].includes(k)) return ['preset-chest', t('심폐', 'Chest')];
      if (k === 'hr') return ['heart-four', t('심장', 'Heart')];
      if (k === 'flow' || k === 'energy') return ['pulse-open-map', t('혈류', 'Flow')];
      if (['evap', 'sweatRate', 'retained'].includes(k)) return ['ht-open', t('체온', 'Heat')];
      return ['preset-digest', t('소화', 'Digestion')];
    };
    function hint() {
      if (key === 'concentration')
        return t('배뇨 시각에는 배출 직전의 혼합 농도', 'At a void, the pre-void mixture');
      if (key === 'bladder' || key === 'storedGlucose')
        return t('배뇨한 분에는 배출 후 잔량', 'After any scheduled void');
      if (key === 'voided' || key === 'released') return t('해당 분의 배출량', 'Released at this minute');
      if (key === 'formed' || key === 'excreted')
        return t('직전 1분 · 두 콩팥 합계', 'Last minute, both kidneys');
      if (key === 'stomach' || key === 'intestine' || key === 'absorbed')
        return t('소화 가능한 탄수화물', 'Available carbohydrate');
      if (key === 'sweatRate' || key === 'evap')
        return t('하루 일정의 열수지 · 전신', 'Daily heat model, whole body');
      if (key === 'retained') return t('흡수 − 추가 땀 − 추가 소변', 'Absorbed − extra sweat − extra urine');
      if (key === 'transit') return t('방광에 도착하기 전의 소변', 'In transit to the bladder');
      if (key === 'glucose' || key === 'insulin')
        return t('혈중 농도 · 전신 모의값', 'Systemic blood concentration');
      return t('전신 모의값', 'Whole-body estimate');
    }
    function buildRows() {
      ui.factor.replaceChildren(new Option(name(-1), '-1'));
      ui.chips.innerHTML = '';
      q('.wrx-list').innerHTML = '';
      const count = parts().length;
      for (let i = -1; i < count; i++) {
        const g = parts()[i],
          n = name(i),
          color = i < 0 ? '#e4f6ff' : colors[i];
        if (g) {
          const option = new Option(n + (g.members.length === 1 ? ' · ' + clock(g.at) : ''), String(i));
          ui.factor.add(option);
          q('.wrx-list').insertAdjacentHTML(
            'beforeend',
            btn(
              'rx-part-' + i,
              n,
              `<span><i></i>${n}</span><b></b><small></small><em><i></i></em>`,
              'wrx-row',
              `style="--rx:${color}"`,
            ),
          );
          const row = q('.wrx-list').lastElementChild;
          set(row.querySelector('small'), description(i));
          row.title = description(i);
        }
        ui.chips.insertAdjacentHTML(
          'beforeend',
          btn(
            'rx-part-' + i,
            n,
            `<i></i><span>${i < 0 ? t('전체', 'All') : n}</span><b></b>`,
            'wrx-chip',
            `style="--rx:${color}"`,
          ),
        );
      }
      if (!count)
        set(
          q('.wrx-list'),
          t('상황을 입력하면 각 조건의 영향을 볼 수 있습니다.', 'Enter a scenario to see the contributions.'),
        );
      ui.chips.dataset.count = count;
      board.parentElement.scrollTop = 0;
    }
    function detail(tick) {
      const { actual, base, delta, parts: items } = record;
      const count = parts().length,
        sign = fmt(delta, key, true);
      const done = engine.progress();
      set(q('time'), clock(tick));
      set(q('article small'), label(key) + ' · ' + unit(key));
      q('h2').innerHTML = `<b>${fmt(actual, key)}</b> <em style="color:${signed(delta)}">${sign}</em>`;
      set(
        q('.wrx-result'),
        t('빈 일정', 'No events') + ' ' + fmt(base, key) + ' → ' + t('현재', 'Day') + ' ' + fmt(actual, key),
      );
      set(q('article p'), hint());
      set(
        q('.wrx-cap small'),
        done.ready ? done.total + t('회 계산', ' runs') : done.done + ' / ' + done.total,
      );
      q('[data-w="rx-csv"]').disabled = !done.ready;
      const limit = Math.max(1e-12, ...(items || []).map((p) => Math.abs(p.share ?? 0)));
      [...q('.wrx-list').children].forEach((b, j) => {
        const value = items?.[j].share;
        pressed(b, index === j);
        set(b.querySelector('b'), fmt(value, key, true));
        const bar = b.querySelector('em i');
        const length = (50 * (value ?? 0)) / limit;
        bar.style.width = Math.abs(length) + '%';
        bar.style.left = Math.min(50, 50 + length) + '%';
        b.disabled = !done.ready;
        b.setAttribute('aria-label', description(j) + ' · ' + fmt(value, key, true) + ' ' + unit(key));
      });
      const identity = q('.wrx-identity');
      if (!done.ready) set(identity, t('조건 조합 계산 중…', 'Calculating subsets…'));
      else if (items.some((p) => p.share == null)) {
        set(
          identity,
          key === 'concentration'
            ? t(
                '일부 조합에서 방광이 비어 농도 기여량을 계산할 수 없습니다.',
                'An empty bladder in a subset prevents concentration attribution.',
              )
            : t('첫 1분이 지나면 표시됩니다.', 'Available after one minute.'),
        );
      } else if (index < 0) {
        set(
          identity,
          (run.events.length > 6 ? t('유형별 묶음 · ', 'Grouped · ') : '') +
            t('기여량 합계', 'Sum of contributions') +
            '  ' +
            sign +
            ' ' +
            unit(key),
        );
      } else {
        const row = items[index];
        identity.innerHTML = `<strong>${name(index)} · ${t('조건 비교', 'Contrasts')}</strong>
         <span>${t('이 조건만 적용한 변화', 'Alone vs empty')}<b>${fmt(row.alone, key, true)}</b></span>
         <span>${t('현재 − 이 조건 제외', 'Day − without')}<b>${fmt(row.removal, key, true)}</b></span>
         <span>${t('전체 순서 평균 기여', 'Mean contribution')}<b>${fmt(row.share, key, true)}</b></span>
         <small>${t('다른 조건에 따라 같은 입력의 효과가 달라질 수 있습니다.', 'An input can have different effects in different contexts.')}</small>`;
      }
      const sample = q('.wrx-sample'),
        s = run.samples.find((x) => x.at === tick);
      sample.hidden = !s;
      if (s)
        sample.innerHTML = `<strong>${t('이 시각의 배출액', 'Void at this time')}</strong>
       <span>${t('부피', 'Volume')}<b>${short(s.ml)} mL</b></span>
       <span>${t('포도당', 'Glucose')}<b>${short(s.mg, 2)} mg</b></span>
       <span>${t('요당 농도', 'Glucose concentration')}<b>${fmt(s.mgDl, 'concentration')} mg/dL</b></span>
       <span>${t('질량/부피', 'Mass/volume')}<b>${short(s.weightVolumePct, 5)}% w/v</b></span>
       ${btn('vo-open', t('저장과 배출 과정 보기', 'Replay filling and flow'), icon('play', 14) + t('배뇨 과정', 'Void replay'))}`;
      const related = q('.wrx-related');
      const show = [
        'glucose',
        'insulin',
        'hr',
        'ventilation',
        'stomach',
        'intestine',
        'excreted',
        'bladder',
        'concentration',
      ];
      if (!related.children.length)
        related.innerHTML = show
          .map((k) =>
            button(
              'key-' + k,
              label(k),
              '<span>' + label(k) + '</span><b></b><small>' + unit(k) + '</small>',
            ),
          )
          .join('');
      [...related.children].forEach((row, i) => {
        const k = show[i];
        const x = engine.series(k).actual[tick];
        set(row.children[1], fmt(x, k));
        pressed(row, k === key);
      });
    }
    function plot() {
      const minute = st.minute;
      const sets = table.parts ?? [];
      const count = sets.length;
      const span = Math.min(run.n, 180);
      const a =
        windowAt !== null && minute >= windowAt && minute <= windowAt + span
          ? windowAt
          : Math.max(0, Math.min(run.n - span, minute - Math.floor(span * 0.4)));
      const b = a + span;
      const X = (t) => 6 + ((t - a) * 588) / span;
      const overall = engine.trace(key);
      const layers = Array.from({ length: count }, () => ({ top: [], bottom: [] }));
      let lo = 0,
        hi = 0;
      for (let i = a; i <= b; i++) {
        let pos = 0,
          neg = 0;
        for (let j = 0; j < count; j++) {
          const x = sets[j].share[i];
          if (x == null) continue;
          const band = layers[j];
          if (x >= 0) {
            band.bottom[i] = pos;
            pos += x;
            band.top[i] = pos;
          } else {
            band.top[i] = neg;
            neg += x;
            band.bottom[i] = neg;
          }
        }
        hi = Math.max(hi, pos, overall[i] ?? 0);
        lo = Math.min(lo, neg, overall[i] ?? 0);
      }
      const spread = Math.max(1e-9, hi - lo);
      const Y = (v) => (hi === lo ? 36 : 64 - (55 * (v - lo)) / spread);
      let svg = `<path d="M6 8H594M6 36H594M6 64H594" stroke="#5b7e94" opacity=".27" stroke-dasharray="3 5"/>`;
      for (let j = 0; j < count; j++) {
        // Each column represents a full integration minute. Do not connect
        // disconnected signs, especially across a missing concentration.
        const d = [],
          h = 588 / span;
        const band = layers[j];
        for (let i = a; i <= b; i++) {
          const y = band.top[i],
            z = band.bottom[i];
          if (y === z) continue;
          d.push('M' + X(i).toFixed(1) + ' ' + Y(y).toFixed(1) + 'V' + Y(z).toFixed(1));
        }
        svg += `<path d="${d.join('')}" stroke="${colors[j]}" stroke-width="${h + 0.25}" opacity="${index === j ? 0.87 : index < 0 ? 0.63 : 0.15}"/>`;
      }
      const marker = (v, c, w, strength) => {
        const value = v[minute];
        return `<g stroke="${c}" opacity="${strength}">
           <path fill="none" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" d="${line(v, a, b, X, Y)}"/>
           ${Number.isFinite(value) ? `<circle cx="${X(minute)}" cy="${Y(value)}" r="3.5" fill="${c}" stroke="#10202a"/>` : ''}</g>`;
      };
      svg += `<path stroke="#94b1c4" d="M6 ${Y(0)}H594" opacity=".55"/>
        <path stroke="#bcd2df" d="M${X(minute)} 2V68"/>`;
      svg += marker(overall, '#f6fbfe', 1.55, index < 0 ? 1 : 0.54);
      if (index >= 0 && table.parts) svg += marker(sets[index].share, colors[index], 1.9, 1);
      ui.graph.innerHTML = svg;
      ui.seek.min = a;
      ui.seek.max = b;
      ui.seek.value = minute;
      ui.seek.setAttribute(
        'aria-valuetext',
        clock(minute) + ' · ' + fmt(record.change, key, true) + ' ' + unit(key),
      );
      for (const [j, n] of [a, minute, b].entries()) set(ui.times.children[j], clock(n));
      const pct = ((minute - a) * 100) / span;
      ui.times.children[0].style.opacity = pct < 15 ? '0' : '1';
      ui.times.children[2].style.opacity = pct > 85 ? '0' : '1';
      ui.times.children[1].style.left = Math.max(7, Math.min(93, pct)) + '%';
    }
    function update() {
      const t0 = st.minute;
      table = engine.series(key);
      record = engine.read(key, t0, index);
      pinKeys = ['ventilation', 'glucose', 'excreted', 'hr', 'stomach', 'concentration'];
      if (!pinKeys.includes(key)) pinKeys[slots(key)] = key;
      const mode = engine.progress();
      const signature = [key, index, mode.ready].join('/');
      if (scheduled !== signature) {
        scheduled = signature;
        amplitudes = Object.fromEntries(R.fields.map((k) => [k, peak(engine.trace(k, index))]));
      }
      scales = {};
      for (const k of R.fields) {
        const v = engine.trace(k, index)?.[t0];
        scales[k] = !Number.isFinite(v) ? null : amplitudes[k] < 1e-8 ? 0 : v / amplitudes[k];
      }
      for (const [idx, pin] of pins.entries()) {
        const k = pinKeys[idx],
          metric = engine.series(k),
          changes = engine.trace(k, index);
        const v = metric.actual[t0],
          change = changes?.[t0];
        const compactName = {
          stomach: 'Stomach carbs',
          excreted: 'Glucose loss',
          intestine: 'Bowel carbs',
          breaths: 'Breath rate',
          concentration: 'Urine glucose',
        };
        set(pin.firstChild, compactName[k] ? t(fields[k][0], compactName[k]) : label(k));
        set(pin.querySelector('b'), fmt(v, k));
        set(pin.querySelector('em'), unit(k));
        set(pin.querySelector('i'), fmt(change, k, true));
        title(
          pin,
          label(k) + ' ' + fmt(v, k) + ' ' + unit(k) + ' · ' + name(index) + ' ' + fmt(change, k, true),
        );
        pressed(pin, k === key);
        pin.style.setProperty('--sign', signed(change));
        const X = (i) => 2 + (i * 54) / run.n,
          Y = (x) => 9 - (7 * x) / Math.max(1e-8, amplitudes[k]);
        const spark = pin.querySelector('svg'),
          dot = spark.lastChild;
        if (labelStamp !== signature)
          spark.firstChild.setAttribute('d', changes ? line(changes, 0, run.n, X, Y) : '');
        dot.setAttribute('cx', X(t0));
        dot.setAttribute('cy', Y(change ?? 0));
        dot.style.display = Number.isFinite(change) ? '' : 'none';
      }
      labelStamp = signature;
      detail(t0);
      ui.factor.value = index;
      ui.factor.disabled = !mode.ready || !parts().length;
      ui.key.value = key;
      set(ui.value, fmt(record.actual, key));
      set(ui.unit, unit(key));
      set(ui.number, fmt(record.change, key, true));
      ui.number.style.color = signed(record.change);
      set(ui.by, index < 0 ? t('전체 변화', 'Difference') : t('기여량', 'Share'));
      ui.warning.hidden = !S.TractView.beyondMeals(run, t0);
      const note = ui.note.lastElementChild;
      const sample = run.samples.find((x) => x.at === t0);
      const pct = sample?.weightVolumePct;
      set(
        note,
        sample
          ? t('배출액 ', 'Void ') + short(sample.ml) + ' mL · ' + short(pct, 5) + '% w/v'
          : key === 'concentration'
            ? short(record.actual == null ? null : record.actual / 1000, 5) + '% w/v'
            : t('모의값 · 지표별 눈금', 'Simulation · per-metric scale'),
      );
      set(ui.label.firstChild, label(key) + ' ' + fmt(record.actual, key) + ' ' + unit(key));
      const ml = bladder();
      const bounded = M.tissue[key] === 7 && (ml < S.Urinary.low || ml > S.Urinary.high);
      const shapeNote = bounded
        ? t(' · 형상 한계 ', ' · Shape limit ') +
          (ml < S.Urinary.low ? S.Urinary.low : S.Urinary.high) +
          ' mL'
        : '';
      set(ui.label.lastChild, hint() + shapeNote);
      tools.peak.disabled = engine.peak(key, index) == null;
      const [, dest] = section(key);
      set(tools.detail.firstChild, dest);
      title(tools.detail, t('연결된 부위로 이동', 'Open related view') + ' · ' + dest);
      tools.focus.disabled = !M.tissue[key];
      tools.focus.innerHTML = icon(focus ? 'human' : 'focus', 16);
      title(
        tools.focus,
        focus ? t('전신 보기', 'Whole body') : t('선택 부위 확대', 'Focus on selected site'),
      );
      pressed(tools.focus, focus);
      pressed(tools.signals, !natural);
      pressed(tools.anatomy, natural);
      ui.scale.hidden = natural;
      tools.motion.innerHTML = icon(st.motion ? 'pause' : 'play', 15);
      title(tools.motion, st.motion ? t('동작 멈춤', 'Pause motion') : t('동작 재생', 'Play motion'));
      pressed(tools.motion, st.motion);
      [...ui.chips.children].forEach((b, j) => {
        b.disabled = !mode.ready && j > 0;
        set(b.lastChild, fmt(j === 0 ? record.delta : record.parts?.[j - 1]?.share, key, true));
        pressed(b, j - 1 === index);
        title(b, (j ? description(j - 1) : name(-1)) + ' · ' + b.lastChild.textContent + ' ' + unit(key));
      });
      plot();
    }
    function schedule() {
      if (pending || engine.progress().ready) return;
      // Do not let work scheduled for a discarded run draw over a new day.
      const source = engine;
      const next = () => {
        pending = 0;
        if (disposed || !active(st) || engine !== source || st.result.current !== run) return;
        if (!source.advance(12)) {
          const { done, total } = engine.progress();
          set(q('.wrx-cap small'), done + ' / ' + total);
          pending = requestAnimationFrame(next);
          return;
        }
        stamp = '';
        repaint();
      };
      pending = requestAnimationFrame(next);
    }
    const anchor = (k) => point(M.sites[M.tissue[k]][1], pose);
    const centerY = (h) => (h + head - foot) / 2;
    function fit() {
      const turn = M.renal(key) && M.tissue[key] === 6;
      st.view = {
        ...S.Body.initialView(),
        yaw: focus
          ? turn
            ? Math.PI + 0.16
            : M.tissue[key] === 5
              ? -0.28
              : -0.19
          : track?.group.riding
            ? -1.1
            : track?.group.running
              ? -0.61
              : -0.12,
        pitch: -0.02,
      };
      st.pan = false;
      st.focus = -1;
      st.part = null;
    }
    function glide() {
      cancelAnimationFrame(animation);
      const from = fitted,
        target = +focus;
      const current = st.view;
      fit();
      const to = st.view;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        fitted = target;
        return;
      }
      st.view = current;
      const distance = Math.atan2(Math.sin(to.yaw - current.yaw), Math.cos(to.yaw - current.yaw));
      const start = performance.now();
      const step = (time) => {
        animation = 0;
        if (!active(st) || disposed) return;
        const x = Math.min(1, Math.max(0, (time - start) / 540)),
          v = x * x * (3 - 2 * x);
        fitted = lerp(from, target, v);
        st.view = {
          x: current.x * (1 - v),
          y: current.y * (1 - v),
          yaw: current.yaw + distance * v,
          zoom: lerp(current.zoom, 1, v),
          pitch: lerp(current.pitch, to.pitch, v),
        };
        repaint();
        if (x < 1) animation = requestAnimationFrame(step);
      };
      animation = requestAnimationFrame(step);
    }
    function camera(w, h) {
      const v = st.view,
        site = M.tissue[key];
      const p = anchor(key),
        focusTarget = site ? fitted : 0;
      const center = [0, track?.group.riding ? 0.83 : 0.86, 0].map((x, i) => lerp(x, p[i], focusTarget));
      const available = Math.max(48, h - head - foot);
      const front = Math.abs(Math.sin(v.yaw));
      const width = track
        ? 0.76 + front * (track.group.riding ? 0.98 : track.group.running ? 0.82 : 0.42)
        : 0.75;
      const normal = Math.min((w - 12) / width, available / 1.83);
      const span = M.sites[site][2];
      const close = Math.min((w - 14) / span, available / span);
      const scale = v.zoom * normal * Math.pow(Math.max(0.1, close / normal), focusTarget);
      const basis = S.Body.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
      const [x, y] = basis.project(center);
      return {
        ...v,
        x: v.x + 0.795 / 2 - x,
        y: v.y + y - 1.825 / 2 + (foot - head) / (2 * scale),
        zoom: scale / Math.min(w / 0.795, h / 1.825),
      };
    }
    function annotate(f) {
      const reserve = Math.max(ui.note.offsetHeight, ui.scale.offsetHeight);
      const hidden =
        !st.labels ||
        focus ||
        st.view.zoom > 1.63 ||
        ui.field.clientHeight < 157 + reserve ||
        root.dataset.compact === 'true';
      ui.pins.hidden = hidden;
      ui.lines.style.display = hidden ? 'none' : '';
      ui.label.hidden = !focus;
      if (hidden) return;
      const width = ui.field.clientWidth,
        height = ui.field.clientHeight;
      for (const [i, pin] of pins.entries()) {
        const k = pinKeys[i],
          g = lines[i];
        const right = i >= 3,
          pos = i % 3;
        const [x, y0] = f.project(anchor(k)),
          y = y0 - head;
        const start = right ? width - pin.offsetWidth - 5 : pin.offsetWidth + 5;
        const h = pin.offsetHeight;
        const y1 = 3 + h / 2 + ((height - reserve - h - 6) * pos) / 2;
        const hinge = lerp(start, x, 0.43);
        pin.style.top = (y1 - h / 2).toFixed(1) + 'px';
        const chosen = k === key;
        g.style.display = x >= 0 && x <= width && y >= 0 && y <= height ? '' : 'none';
        g.setAttribute('stroke', signed(scales[k]));
        g.setAttribute('opacity', chosen ? '1' : '.63');
        g.firstChild.setAttribute('d', `M${start} ${y1}H${hinge}L${x} ${y}`);
        for (const c of g.querySelectorAll('circle')) {
          c.setAttribute('cx', x);
          c.setAttribute('cy', y);
        }
        g.children[1].style.display = chosen ? '' : 'none';
        g.lastChild.setAttribute('fill', signed(scales[k]));
      }
    }
    function choose(k) {
      if (!R.fields.includes(k)) return;
      key = k;
      if (focus) {
        if (!M.tissue[key]) focus = false;
        glide();
      }
      stamp = '';
    }
    function change(n) {
      if (!Number.isInteger(n) || n < -1 || n >= parts().length || !engine.progress().ready) return;
      index = n;
      stamp = '';
    }
    function save() {
      if (!engine.progress().ready) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([engine.csv(key)], { type: 'text/csv;charset=utf-8' }));
      link.download = 'body-response-' + key + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
    function command(k) {
      if (!active(st)) return false;
      if (k === 'motion') k = 'rx-motion';
      if (k === 'home') {
        focus = false;
        glide();
        return true;
      }
      if (!k.startsWith('rx-')) return false;
      k = k.slice(3);
      if (k.startsWith('pin-')) {
        const next = pinKeys[Number(k.slice(4))];
        if (key === next && M.tissue[key]) {
          focus = true;
          glide();
        } else choose(next);
      } else if (k.startsWith('key-')) choose(k.slice(4));
      else if (k.startsWith('part-')) {
        const n = Number(k.slice(5));
        change(index === n ? -1 : n);
      } else if (k === 'focus' && M.tissue[key]) {
        focus = !focus;
        glide();
      } else if (k === 'motion') st.motion = !st.motion;
      else if (k === 'signals' || k === 'anatomy') natural = k === 'anatomy';
      else if (k === 'peak') {
        const peak = engine.peak(key, index);
        if (peak != null) actions.setTime(peak);
      } else if (k === 'csv') save();
      else if (k === 'detail') actions.command(section(key)[0]);
      else if (k === 'close') actions.command('preset-state');
      else if (k === 'back') {
        if (focus || st.view.zoom !== 1) {
          focus = false;
          glide();
        } else if (index >= 0) change(-1);
        else actions.command('preset-state');
      } else return false;
      return true;
    }
    ui.seek.addEventListener('pointerdown', () => {
      windowAt = Number(ui.seek.min);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      ui.seek.addEventListener(event, () => {
        windowAt = null;
      });
    function slider(el) {
      if (!active(st)) return false;
      if (el === ui.seek) actions.setTime(el.valueAsNumber);
      else if (el === ui.key) choose(el.value);
      else if (el === ui.factor) change(Number(el.value));
      else return false;
      return true;
    }
    function tick() {
      const on = active(st);
      root.hidden = board.hidden = !on;
      if (!on) return;
      if (run !== st.result.current) {
        cancelAnimationFrame(pending);
        pending = 0;
        const editing = !!run;
        run = st.result.current;
        engine = R.create(run);
        // Finish small comparisons synchronously. Large days can still
        // show the actual and no-event traces while subsets are pending.
        if (engine.all <= 7) engine.advance();
        if (editing || index >= parts().length) index = -1;
        stamp = labelStamp = scheduled = '';
        windowAt = null;
        poseKey = '';
        buildRows();
      }
      schedule();
      const mark = [st.minute, index, key, focus, natural, st.motion, engine.progress().ready].join('/');
      if (stamp !== mark) {
        const next = S.WorldStride.sample(run, st.minute);
        const before = track;
        track = next;
        if (
          !focus &&
          stamp &&
          st.view.zoom === 1 &&
          (!!track?.group.riding !== !!before?.group.riding ||
            !!track?.group.running !== !!before?.group.running)
        )
          fit();
        update();
        stamp = mark;
      }
      st.response = state();
      const stance = [
        phase,
        st.minute,
        track?.group.riding,
        track?.group.running,
        track?.speed,
        track?.cadence,
      ].join('/');
      if (stance !== poseKey) {
        pose = track ? S.ReachRig.walk(S.WorldStride.makePose(track, phase)) : null;
        poseKey = stance;
      }
      scene = M.options(key, scales, fitted, pose);
      if (natural) scene.response = null;
      root.dataset.compact = String(root.clientHeight < 328);
      const w = root.clientWidth,
        h = root.clientHeight;
      head = ui.field.offsetTop;
      foot = h - head - ui.field.clientHeight;
      rect = { width: w, height: h, head, foot };
    }
    function advance(dt) {
      const data = run.data;
      st.beat = (st.beat + (dt * data.hr[st.minute]) / 60) % 1;
      st.breath = (st.breath + (dt * data.breaths[st.minute]) / 60) % 1;
      if (track) phase = S.WorldStride.advance(phase, track, dt * 0.62);
      return false;
    }
    function open(fromGait) {
      actions.play(false);
      original = st.motion;
      st.motion = false;
      st.studyMode = 'response';
      st.labels = true;
      st.tall = false;
      phase = fromGait ?? 16;
      run = null;
      index = -1;
      key = st.result.current.samples.some((x) => x.at === st.minute) ? 'concentration' : 'glucose';
      focus = false;
      fitted = 0;
      track = S.WorldStride.sample(st.result.current, st.minute);
      fit();
    }
    function stop() {
      cancelAnimationFrame(pending);
      cancelAnimationFrame(animation);
      pending = animation = 0;
    }
    function close() {
      stop();
      root.hidden = board.hidden = true;
      st.motion = original;
      st.response = null;
      engine = run = table = scene = null;
    }
    return {
      open,
      close,
      tick,
      annotate,
      advance,
      command,
      slider,
      camera,
      fit: () => {
        focus = false;
        glide();
      },
      centerY,
      bladder,
      centerX: (w) => w / 2,
      center: () => anchor(key),
      dual: () => false,
      bodyAt: () => false,
      options: () => (active(st) ? scene : {}),
      pick: (p) => {
        const id = M.code(p);
        if (!id) return;
        choose(M.sites[id][0]);
      },
      dispose: () => {
        disposed = true;
        stop();
      },
      info: () =>
        active(st) && record && engine
          ? {
              key,
              index,
              minute: st.minute,
              focus,
              natural,
              phase,
              playing: st.motion,
              count: parts().length,
              grouped: run.events.length > 6,
              track: !!track,
              marker: anchor(key),
              bladder: bladder(),
              yaw: st.view.yaw,
              zoom: st.view.zoom,
              frame: rect,
              progress: engine.progress(),
              values: record,
              peak: engine.peak(key, index),
              extrapolated: !ui.warning.hidden,
            }
          : null,
    };
  }
  S.BodyResponseView = Object.freeze({ active, markup, trigger, create });
})(globalThis.HWMStudio);
