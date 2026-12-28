/* One elapsed time, two separate meal finishes. The sensor curve is an
 * independent readout. A difference is always B minus A. */
(function (S) {
  'use strict';
  const H = S.MealTempo;
  const button = (key, help, label = help) => S.WorldView.btn('mv-tm-' + key, help, label);
  const signed = (x) =>
    x == null ? '—' : (x >= 0.05 ? '+' : '') + x.toFixed(1).replace('-', '−').replace('−0.0', '0.0');
  const fmt = (x) => (x == null ? '—' : x.toFixed(1));
  function panel(t) {
    return `<div id="wtm-entry" hidden>${button('open', t('같은 음식을 다른 시간에 걸쳐 먹기', 'Compare the same meal over two durations'), t('먹는 시간 비교', 'Compare meal duration'))}</div>
   <section id="wtm-box" hidden>
   <div class="wtm-row"><strong>${t('먹는 시간', 'Meal duration')}</strong>
   ${button('csv', t('두 시계와 소화, 모의 혈당과 학습 센서 결과 저장', 'Save clocks, digestion and both model outputs'), 'CSV')}
   ${button('leave', t('원래 일정 비교로 돌아가기', 'Restore the original comparison'), t('복귀', 'Exit'))}</div>
   <label class="wtm-row" for="wmv-tm-meal">${t('같은 식사', 'Meal')}<select id="wmv-tm-meal"></select></label>
   <div class="wtm-inputs">${['A', 'B'].map((k, i) => `<label>${k}<input type="number" min="1" max="120" step="1" inputmode="numeric" data-meal-quantity id="wmv-tm-${i ? 'second' : 'first'}" aria-label="${k + t(' 먹는 시간(분)', ' meal duration in minutes')}">${t('분', 'min')}</label>`).join('')}</div>
   <p id="wtm-range"></p>
   <div class="wtm-buttons">${button('match', t('B의 시간을 A와 같게 설정', 'Make B match A'), t('같게', 'Match'))}${button('swap', t('A와 B 시간 바꾸기', 'Swap A and B durations'), t('맞바꾸기', 'Swap'))}${button('reset', t('식사 시간 초기화', 'Reset durations'), t('초기화', 'Reset'))}</div>
   <div class="wtm-head"><b>${t('같은 시각', 'Same time')}</b><span id="wtm-at"></span></div>
   <table id="wtm-values"><thead><tr><th>mg/dL</th><th>A</th><th>B</th><th>B − A</th></tr></thead>
   <tbody>${[t('모의 혈당', 'Blood'), t('학습 센서', 'CGM model')].map((label) => `<tr><th>${label}</th><td></td><td></td><td></td></tr>`).join('')}</tbody></table>
   <div id="wtm-plot"></div>
   <input type="range" min="0" step="1" id="wmv-tm-minute" aria-label="${t('식사 시작 후 경과 시간(분)', 'Minutes after starting the meal')}">
   <div class="wtm-buttons">${button('30', t('식사 시작 30분 뒤', '30 minutes from start'), '+30')}${button('60', t('식사 시작 60분 뒤', '60 minutes from start'), '+60')}${button('change', t('두 모의 혈당의 순서가 바뀐 구간', 'First reversal of the model difference'), t('교차', 'Cross'))}</div>
   <p id="wtm-cross"></p>
   <div class="wtm-head"><b>${t('각자 식후 30분', '30 min after each finish')}</b><span>mg/dL</span></div>
   <div class="wtm-buttons">${button('post-a', t('A가 먹기를 마치고 30분 뒤', '30 minutes after A finishes'), 'A')}${button('post-b', t('B가 먹기를 마치고 30분 뒤', '30 minutes after B finishes'), 'B')}</div>
   <div id="wtm-specimen" hidden><div class="wtm-head"><b>${t('모의 요당 · 검체 전체', 'Total urine glucose')}</b>${button('sample', t('이 배뇨 시각으로', 'View this sample'))}</div>
    <div id="wtm-percent"></div><small id="wtm-mass"></small></div>
   <p id="wtm-status"></p>
   <div class="wtm-buttons">
   ${S.WorldView.btn('twopies-day-example', t('초코파이 두 개를 먹는 예문 넣기', 'Insert a two-pie example'), t('두 개 예문', 'Two pies'))}
   ${S.WorldView.btn('piebox-day-example', t('초코파이 한 상자를 먹는 예문 넣기', 'Insert a box example'), t('한 상자 예문', 'A box'))}</div>
   <details><summary>${t('두 모형과 연구 범위', 'Two models and study limits')}</summary>
   <p>${t('시작 시각, 영양량, 운동과 배뇨 시각을 고정합니다. 한 끼를 입력한 시간에 고르게 나눕니다. 첫 120분 그래프의 선은 B에서 A를 뺀 값입니다. 식후 30분은 서로 다른 시각일 수 있습니다.', 'The same meal starts at the same time. We spread intake evenly. Activity and void times stay fixed. The plot covers the first two hours. The two +30 min values can occur at different times.')}</p>
   <p>${t('학습 센서는 식사 전 2시간의 모의 이력과 예정된 식사를 사용해 5분 구간의 센서 혈당을 추정합니다. 브르노 56명의 831개 기록으로 학습할 때는 한 번의 섭취를 15분으로 가정했습니다. 식사 시간 변경의 인과 효과를 검증한 자료는 없습니다.', 'The CGM model uses two hours of synthetic history and planned meals to estimate five-minute sensor bins. Training used 831 single starts from 56 people in Brno, assuming 15 min per intake. Duration effects are unvalidated.')}</p>
   <p>${t('건강한 성인 24명의 교차시험에서 같은 아침 식사를 5분과 12분에 걸쳐 먹었을 때 혈당 차이는 유의하지 않았습니다. 개인의 식사 속도를 권장하는 기능이 아닙니다.', 'A crossover in 24 healthy adults found no significant glucose difference for 5 versus 12 min breakfasts. These estimates do not establish a recommended eating speed.')}</p>
   </details>
   </section>`;
  }

  function chart(model, t) {
    const { curve, at, limit } = model;
    const span = limit - at;
    const peak = Math.max(
      1,
      Math.ceil(Math.max(...curve.flatMap((r) => [Math.abs(r.delta), Math.abs(r.sensorDelta ?? 0)]))),
    );
    const x = (minute) => 34 + (230 * (minute - at)) / span;
    const y = (v) => 48 - (34 * v) / peak;
    const path = (list, key) =>
      list.map((d, i) => (i ? 'L' : 'M') + x(d.minute).toFixed(2) + ' ' + y(d[key]).toFixed(2)).join('');
    const bins = curve.filter((r) => r.sensorDelta != null);
    const clock = span > 20 ? [0, Math.round(span / 2), span] : [0, span];
    const max = peak.toFixed(0);
    const label = t(
      '시작 후 분별 B와 A 차이, 위쪽은 B가 높음',
      'Difference by minute from start. Upper half indicates B is higher.',
    );
    return {
      x,
      y,
      html: `<svg viewBox="0 0 276 110" aria-label="${label}" role="img">
    <path d="M34 14H264M34 82H264" stroke="#29455a" fill="none" />
    <path d="M34 48H264" stroke="#638095" fill="none" stroke-dasharray="2 2" />
    <g text-anchor="end" fill="#b0c8d9" font-size="10">
      <text x="29" y="17">+${max}</text><text x="29" y="51">0</text><text x="29" y="85">−${max}</text>
      ${clock.map((minute, i) => `<text text-anchor="${!i ? 'start' : minute === span ? 'end' : 'middle'}" x="${x(at + minute)}" y="101">+${minute}${minute === span ? t('분', ' min') : ''}</text>`).join('')}
    </g>
    <path d="${path(curve, 'delta')}" stroke="#61ddce" fill="none" stroke-linecap="round" stroke-width="2"/>
    ${
      bins.length
        ? `<path d="${path(bins, 'sensorDelta')}" stroke="#cca5ff" fill="none" stroke-dasharray="3 3" stroke-width="1.3"/>
    <g fill="#dabfff">${bins.map((b) => `<circle r="1.55" cx="${x(b.minute)}" cy="${y(b.sensorDelta)}"/>`).join('')}</g>`
        : ''
    }
    <g id="wtm-cursor"><path d="M0 4V88" stroke="#d8eafa" opacity=".75"/>
     <circle id="wtm-dot" fill="#61ddce" r="3.2" stroke="#092233"/>
     <circle id="wtm-cgm" fill="#dabfff" r="3.2" stroke="#092233"/></g>
   </svg>`,
    };
  }
  function create(host, root, t) {
    const el = (k) => host.querySelector('#wtm-' + k);
    const ctl = (k) => host.querySelector('#wmv-tm-' + k);
    const btn = (k) => host.querySelector('[data-w="mv-tm-' + k + '"]');
    let pair = null,
      model = null,
      current = null,
      graph = null;
    const clock = (m) => S.LiveMotionPlot.time(pair.trial.a, 60 * m).slice(0, 5);
    const mins = (n) => n + t('분', ' min');
    const bracket = (x) => '+' + (x[0] - model.at) + '–' + mins(x[1] - model.at);
    function setup(trial) {
      const active = !!trial?.tempo;
      current = graph = pair = model = null;
      root.dataset.tempo = String(active);
      for (const id of ['header', 'dock', 'board']) {
        const node = host.querySelector('#wmb-' + id);
        if (node) node.dataset.tempo = String(active);
      }
      if (!el('box')) return;
      el('entry').hidden = active || !trial?.day || !trial.a.person.renal || !H.candidates(trial.a).length;
      el('box').hidden = !active;
      if (!active) return;
      pair = S.BiteTrace.compare(trial, null);
      model = H.compute(trial);
      const { index, at, first, second, max, inferred, choices } = trial.tempo;
      const { after, limit, change, sensorChange, reason } = model;
      const pick = ctl('meal');
      pick.replaceChildren(
        ...choices.map((c) => {
          const item = trial.a.events[c.index];
          const single = S.MotionBite.layout(item)?.single;
          const name = single
            ? t(...S.Foods.record(single).name)
            : t('식사', 'Meal') + ' · ' + Number(item.amount.toFixed(1)) + ' g';
          return new Option(clock(c.at) + ' · ' + name, String(c.index));
        }),
      );
      pick.value = String(index);
      pick.disabled = choices.length === 1;
      for (const k of ['first', 'second']) {
        ctl(k).max = String(max);
        ctl(k).value = String(k === 'first' ? first : second);
      }
      el('range').textContent =
        clock(at) +
        t(' 시작 · 1–', ' start · 1–') +
        mins(max) +
        (inferred ? t(' · 원래 시간 미상', ' · original unknown') : '');
      btn('match').disabled = btn('swap').disabled = first === second;
      graph = chart(model, t);
      el('plot').innerHTML = graph.html;
      ctl('minute').max = String(limit - at);
      for (const m of [30, 60]) btn(m).disabled = at + m > limit;
      btn('change').disabled = !change;
      el('cross').textContent =
        (change
          ? t('혈당 교차 ', 'Blood reversal ') + bracket(change)
          : t('표시 구간에서 혈당 역전 없음', 'No blood reversal in view')) +
        (sensorChange ? t(' · 센서 ', ' · CGM ') + bracket(sensorChange) : '');
      for (let i = 0; i < 2; i++) {
        const a = after[i],
          b = btn(i ? 'post-b' : 'post-a');
        b.disabled = !a;
        b.textContent = (i ? 'B ' : 'A ') + (a ? clock(a.minute) + ' · ' + fmt(a.value) : '—');
      }
      el('status').textContent =
        reason === 'limit'
          ? t(
              '학습 식사량 범위 밖 · 센서 추정 제외. 모의 혈당도 외삽에 주의하세요.',
              'Intake outside training range. CGM omitted. Treat blood estimates with caution.',
            )
          : reason
            ? t(
                '식전 이력이나 관찰 시간이 부족해 센서 추정 제외.',
                'No CGM estimate for this history or time window.',
              )
            : t(
                '센서는 5분 구간 끝에만 표시됩니다. 식사 속도 효과는 검증 전입니다.',
                'CGM appears at 5 min endpoints. Speed effects are unvalidated.',
              );
    }

    function show(seconds) {
      if (!model) return;
      const minute = Math.floor(seconds / 60);
      if (current?.minute === minute) return;
      const { at, limit } = model;
      current = model.read(minute);
      const atVoid = pair.voids.find((t) => t >= minute) ?? pair.voids.at(-1);
      el('specimen').hidden = atVoid == null;
      if (atVoid != null) {
        current.sample = {
          minute: atVoid,
          values: [pair.a, pair.b].map((book) => S.BiteTrace.at(book, atVoid, false).urine),
        };
        const { values } = current.sample;
        btn('sample').textContent = clock(atVoid) + ' ' + t('배뇨', 'void');
        el('percent').textContent = values
          .map((u, i) => (i ? 'B ' : 'A ') + (u.pct == null ? '—' : u.pct.toFixed(5) + '%'))
          .join('  ·  ');
        el('mass').textContent =
          t('질량/부피 · ', 'w/v · ') +
          values.map((u, i) => (i ? 'B ' : 'A ') + u.mg.toFixed(2) + ' mg').join(' · ');
      }
      const { blood, delta, cgm, sensorDelta, elapsed } = current;
      el('at').textContent = clock(minute) + ' · ' + (elapsed >= 0 ? '+' : '') + mins(elapsed);
      const values = [
        ...blood.map(fmt),
        signed(delta),
        ...[0, 1].map((i) => fmt(cgm?.[i])),
        signed(sensorDelta),
      ];
      el('values')
        .querySelectorAll('td')
        .forEach((v, i) => (v.textContent = values[i]));
      const inView = minute >= at && minute <= limit;
      const slider = ctl('minute');
      slider.value = String(Math.max(0, Math.min(elapsed, limit - at)));
      slider.setAttribute('aria-valuetext', clock(at + Number(slider.value)) + ' · +' + mins(slider.value));
      el('cursor').setAttribute('visibility', inView ? 'visible' : 'hidden');
      if (inView) {
        el('cursor').setAttribute('transform', 'translate(' + graph.x(minute) + ' 0)');
        el('dot').setAttribute('cy', graph.y(delta));
        el('cgm').setAttribute('visibility', cgm ? 'visible' : 'hidden');
        if (cgm) el('cgm').setAttribute('cy', graph.y(sensorDelta));
      } else el('cgm').setAttribute('visibility', 'hidden');
    }
    function csv() {
      if (!model) return;
      const { at, first, second } = pair.trial.tempo;
      const a = document.createElement('a');
      a.download = `meal-tempo-${at}-${first}-${second}.csv`;
      a.href = URL.createObjectURL(H.csv(pair, model));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    function info() {
      if (!model) return null;
      const { after, reason, origin, change, sensorChange, limit } = model;
      return { ...pair.trial.tempo, after, reason, origin, change, sensorChange, limit, now: current };
    }
    return { setup, show, info, csv };
  }
  S.MealTempoView = Object.freeze({ panel, create });
})(globalThis.HWMStudio);
