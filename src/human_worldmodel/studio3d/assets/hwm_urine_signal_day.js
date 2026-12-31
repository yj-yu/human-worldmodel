/* The original simulated day stays separate from the HuMet protocol.
 * Selecting a specimen never inserts a void into the world. */
(function (S) {
  'use strict';
  const B = S.Specimen,
    R = S.RenalStage,
    M = S.UrineSignal,
    { icon, btn } = S.WorldView;
  const fmt = (v, p = 2) => (v == null ? '—' : v > 0 && v < 10 ** -p ? v.toPrecision(3) : v.toFixed(p));
  const signed = (v) => (Number(v.toFixed(3)) > 0 ? '+' : '') + Number(v.toFixed(3)).toFixed(3);
  function markup(t) {
    const input = (k, name, unit) =>
      `<label><span>${name} · ${unit}</span><input type="number" id="u4h-${k}" inputmode="decimal" autocomplete="off" step="any" min="0" placeholder="${unit}"></label>`;
    return `<div class="u4h-pair" id="u4h-day" hidden>
     <div class="u4h-panel u4h-space">
       <div class="u4h-row"><h3>${t('내 일정의 모의 검체', 'A simulated sample from this day')}</h3><b class="u4h-orange" id="u4h-stamp"></b></div>
       <div id="u4h-3d">${R.markup(t)}</div>
       <div class="u4h-row"><button type="button" id="u4h-play"></button><output for="u4h-seek" id="u4h-at"></output></div>
       <input id="u4h-seek" type="range" step="1" min="0" aria-label="${t('검체 추적 시각', 'Track at time')}">
       <div class="u4h-fill"><i></i><i></i><i></i></div>
       <div id="u4h-shares"></div>
     </div>
     <section class="u4h-panel">
       <div class="u4h-row"><h3>${t('어느 검체를 볼까요?', 'Choose a sample')}</h3><select id="u4h-pick" aria-label="${t('일정에서 시간 고르기', 'Select a time from this day')}"></select></div>
       <label class="u4h-row"><span>${t('검체 시각', 'Sample time')}</span><output for="u4h-end" id="u4h-cut"></output></label>
       <input id="u4h-end" type="range" step="1" min="0" aria-label="${t('검체 시각', 'Sample time')}">
       <p class="u4h-dim" id="u4h-event"></p>
       <div id="u4h-portions"></div>
       <div id="u4h-mix"></div>
       <div class="u4h-row"><span id="u4h-trace"></span><button type="button" id="u4h-sample-csv">${t('모의 검체 CSV', 'Sample CSV')}</button></div>
       <div class="u4h-divider"></div>
       <h3>${t('같은 배뇨의 검사값과 비교', 'Compare one matched void')}</h3>
       <p>${t('같은 시간에 받은 검체의 전체 부피와 정량 검사 농도를 함께 입력하세요. 이 창에서만 계산합니다.', 'Use total voided volume and quantitative glucose concentration from the same collection. Kept only in this panel.')}</p>
       <div class="u4h-inputs">${input('ml', t('소변량', 'Volume'), 'mL')}${input('mgdl', t('포도당', 'Glucose'), 'mg/dL')}</div>
       <div id="u4h-error" aria-live="polite"></div>
       <p class="u4h-dim">${t('HuMet 상대 신호나 시험지의 +, ++ 표시는 입력할 수 없습니다. 검체 시각을 바꾸면 검사값이 지워집니다.', 'HuMet signal ratios and dipstick grades cannot be used here. Changing sample time clears this comparison.')}</p>
     </section>
    </div>`;
  }
  // Meal offsets start when intake finishes. Offer only in-day times.
  function targets(ledger, minute) {
    const targets = new Map();
    const add = (at, kind, extra) => {
      if (Number.isInteger(at) && at >= 0 && at <= ledger.n) {
        if (!targets.has(at)) targets.set(at, []);
        targets.get(at).push({ kind, extra });
      }
    };
    for (const s of ledger.renal.samples) add(s.at, 'void', s.percent);
    add(minute, 'now');
    for (const e of ledger.events) {
      if (e.kind !== 'meal') continue;
      const finish = e.at + (e.duration ?? 0);
      for (const mins of [60, 240]) add(finish + mins, 'after', mins);
    }
    add(ledger.n, 'last');
    return [...targets].sort(([a], [b]) => a - b);
  }
  function create(panel, { t, at }, st, config, save) {
    const abort = new AbortController();
    const q = (id) => panel.querySelector('#u4h-' + id);
    const ledger = S.Pathway.ledger(st.result.current);
    const clock = (i) => at(ledger.start, i);
    const stage = R.create(q('3d'), t, { tract: true });
    const slots = targets(ledger, st.minute);
    const label = ({ kind, extra }) =>
      kind === 'void'
        ? t('배뇨 ', 'Void ') + extra + '%'
        : kind === 'after'
          ? t('식사 후 ', 'Meal +') + extra + t('분', ' min')
          : kind === 'now'
            ? t('현재', 'Now')
            : t('끝', 'End');
    const selected = ledger.renal.samples.find((s) => s.at >= st.minute) ?? ledger.renal.samples.at(-1);
    const hour = slots.find(([, types]) => types.some((s) => s.kind === 'after' && s.extra === 60));
    let end = config.end ?? selected?.at ?? hour?.[0] ?? st.minute,
      trace;
    const on = (id, type, fn) => q(id).addEventListener(type, fn, { signal: abort.signal });
    q('pick').innerHTML =
      `<option disabled value="">${t('직접 선택', 'Custom')}</option>` +
      slots
        .map(([time, types]) => `<option value="${time}">${clock(time)} · ${label(types[0])}</option>`)
        .join('');
    q('end').max = ledger.n;
    const portions = (name, value, unit) =>
      `<div><span>${name}</span><b>${value}</b> <small>${unit}</small></div>`;
    function compare() {
      const a = q('ml'),
        b = q('mgdl');
      const sum = trace.sample;
      if (!a.value && !b.value && !a.validity.badInput && !b.validity.badInput) {
        q('error').textContent = '';
        return;
      }
      if (!sum.ml) {
        q('error').textContent = t('이 시각엔 모의 검체가 없습니다.', 'No simulated sample at this time.');
        return;
      }
      let cmp;
      try {
        cmp = M.difference(sum, a.valueAsNumber, b.valueAsNumber);
      } catch {
        q('error').textContent = t(
          '0보다 큰 부피와 0 이상인 농도를 모두 입력하세요.',
          'Enter positive volume and nonnegative concentration.',
        );
        return;
      }
      const line = (name, value) =>
        `<div class="u4h-row"><span>${name}</span><b>${signed(value)} mg/dL</b></div>`;
      q('error').innerHTML =
        `<div class="u4h-row"><span>${t('입력 검체', 'Entered sample')}</span><b>${fmt(cmp.mg, 3)} mg · ${fmt(cmp.pct, 5)}% w/v</b></div>
        ${line(t('모의 농도 − 입력 농도', 'Simulated − entered'), cmp.delta)}
        ${line(t('포도당량 차이의 몫', 'Glucose mass term'), cmp.fromMass)}
        ${line(t('소변량 차이의 몫', 'Volume term'), cmp.fromVolume)}
        <p class="u4h-dim">${t('양과 부피를 하나씩 바꿔 본 두 순서의 평균입니다. 원인이나 섭취한 음식의 출처는 알 수 없습니다.', 'Average across the two orders of replacing mass and volume. This arithmetic cannot identify a cause or the source of glucose.')}</p>`;
    }

    let playback = 0;
    function pause() {
      cancelAnimationFrame(playback);
      playback = 0;
      q('play').setAttribute('aria-pressed', 'false');
      q('play').textContent = t('과정 재생', 'Replay');
    }
    function play() {
      if (playback) {
        pause();
        show();
        return;
      }
      if (end === 0) return;
      const first = q('seek').valueAsNumber < end ? q('seek').valueAsNumber : 0;
      const duration = Math.max(1500, Math.min(14500, 110 * (end - first)));
      const start = performance.now();
      q('play').setAttribute('aria-pressed', 'true');
      q('play').textContent = t('정지', 'Pause');
      let last = -1;
      function run(now) {
        if (document.hidden || q('day').hidden) {
          pause();
          return;
        }
        const elapsed = now - start;
        if (elapsed >= duration) {
          q('seek').value = end;
          pause();
          show();
          return;
        }
        if (last < 0 || now - last > 73) {
          const tick = first + Math.floor(((end - first) * Math.max(0, elapsed)) / duration);
          if (tick !== q('seek').valueAsNumber) {
            q('seek').value = tick;
            show(true);
          }
          last = now;
        }
        playback = requestAnimationFrame(run);
      }
      playback = requestAnimationFrame(run);
    }
    on('play', 'click', play);
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) pause();
      },
      { signal: abort.signal },
    );
    function show(fast = false) {
      const i = q('seek').valueAsNumber;
      const here = B.location(trace, i);
      stage.update(here, trace, fast);
      q('stamp').textContent =
        i === end
          ? clock(end) +
            (trace.scheduled ? t(' · 배뇨 직전', ' · before void') : t(' · 모의', ' · simulated'))
          : clock(i) + ' → ' + clock(end);
      q('at').textContent =
        t('혈당 ', 'Plasma ') +
        fmt(ledger.series.glucose[i], 1) +
        ' mg/dL · ' +
        t('방광 ', 'Bladder ') +
        fmt(here.stock.ml, 1) +
        ' mL';
      const parts = ['inBladder', 'enRoute', 'later'];
      const titles = [t('방광 안', 'In bladder'), t('이동 중', 'In transit'), t('생성 전', 'Not formed')];
      const bars = panel.querySelectorAll('.u4h-fill i');
      q('shares').innerHTML = parts
        .map((name, j) => {
          const v = here[name];
          bars[j].style.width = (!trace.sample.ml ? 0 : (100 * v.ml) / trace.sample.ml) + '%';
          return portions(titles[j], fmt(v.ml, 1) + ' mL', fmt(v.mg, 3) + ' mg');
        })
        .join('');
    }
    function update(i, fast = false) {
      if (i !== end) for (const k of ['ml', 'mgdl']) q(k).value = '';
      end = i;
      trace = B.build(ledger, end);
      pause();
      q('play').disabled = !end;
      q('pick').value = slots.some(([m]) => m === i) ? String(i) : '';
      q('seek').max = i;
      q('seek').value = i;
      q('seek').disabled = !i;
      q('end').value = i;
      q('cut').textContent = clock(end) + ' · +' + end + t('분', ' min');
      q('event').textContent = trace.scheduled
        ? t(
            '일정에 있는 배뇨입니다. 직전 방광 내용물의 ' + Math.round(trace.take * 100) + '%가 나옵니다.',
            'Scheduled void of ' + Math.round(trace.take * 100) + '% of pre-void contents.',
          )
        : t(
            '이 시각에는 배뇨가 없어 방광 내용물 전체를 가상으로 살펴봅니다. 일정은 그대로입니다.',
            'No scheduled void here. Inspect the bladder contents without emptying it.',
          );
      const lastMeal = ledger.events.findLast((e) => e.kind === 'meal' && e.at <= end);
      if (lastMeal) {
        const elapsed = end - lastMeal.at - (lastMeal.duration ?? 0);
        q('event').textContent +=
          ' ' +
          (elapsed < 0
            ? t('아직 식사 중입니다.', 'Meal still in progress.')
            : t(
                '직전 식사가 끝난 지 ' + elapsed + '분입니다.',
                elapsed + ' min since the most recent meal ended.',
              ));
      }
      const a = trace.sample;
      q('portions').innerHTML =
        portions(t('부피', 'Volume'), fmt(a.ml, 1), 'mL') +
        portions(t('포도당', 'Glucose'), fmt(a.mg, 3), 'mg') +
        portions(t('농도', 'Concentration'), fmt(a.mgDl, 3), 'mg/dL') +
        portions(t('질량/부피', 'Mass/volume'), fmt(a.pct, 5), '% w/v');
      const source = (label, amount) =>
        `<div class="u4h-row"><span>${label}</span><b>${fmt(amount, 3)} mg</b></div>`;
      q('mix').innerHTML =
        source(t('시작 때 방광에 있던 양', 'Already in bladder'), trace.bladder.mg) +
        source(t('시작 때 요로에서 이동 중', 'Already in transit'), trace.transit.mg) +
        source(t('시작 이후 신장에서 나온 양', 'Formed during this day'), trace.mass[end]) +
        `<p class="u4h-dim">${t('선택한 검체에 담긴 포도당의 구성입니다. 어느 음식에서 왔는지는 알 수 없습니다.', 'Only glucose reaching this sample is counted. Its food source is unknown.')}</p>`;
      q('trace').innerHTML = btn(
        'sample-trace-' + end,
        t('이 검체 자세히 보기', 'Trace this sample'),
        icon('lens', 14) + t('검체 추적', 'Trace sample') + icon('more', 11),
      );
      compare();
      show(fast);
    }
    on('pick', 'change', () => update(Number(q('pick').value)));
    on('end', 'input', () => update(q('end').valueAsNumber, true));
    on('seek', 'input', () => {
      pause();
      show(true);
    });
    for (const field of ['end', 'seek']) on(field, 'change', () => show());
    for (const field of ['ml', 'mgdl']) on(field, 'input', compare);
    on('sample-csv', 'click', () =>
      save(
        new Blob([B.csv(trace)], { type: 'text/csv;charset=utf-8' }),
        'hwm-simulated-sample-' + end + 'min.csv',
      ),
    );
    update(end);
    return {
      pause,
      dispose() {
        pause();
        abort.abort();
        stage.dispose();
        q('ml').value = '';
        q('mgdl').value = '';
        q('error').textContent = '';
      },
    };
  }
  S.UrineSignalDay = Object.freeze({ create, markup, targets });
})(globalThis.HWMStudio);
