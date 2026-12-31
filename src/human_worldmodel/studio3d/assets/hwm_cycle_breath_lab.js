/* Temporary calibration on the current device. Only a separate explicit
 * comparison action can branch the timeline. It copies the exercise alone. */
(function (S) {
  'use strict';
  const M = S.CycleBreathModel,
    F = S.CycleBreathData,
    V = S.CycleBreathView,
    P = S.CycleBreathPlot;
  const record = ['age', 'mass', 'frequency', 'ventilation', 'oxygen'];
  const picked = (node, on) => node.setAttribute('aria-pressed', String(on));
  const assign = (node, value) => {
    if (node.textContent !== value) node.textContent = value;
  };
  function initial(site) {
    const p = M.example(site);
    for (const k of record) p[k] = Number(p[k].toFixed(k === 'oxygen' ? 3 : 2));
    return p;
  }
  function create(root, l, st, options, save, software) {
    const { t } = l,
      C = V.labels(t),
      q = (k) => root.querySelector('#cb-' + k);
    const set = (k, v) => assign(q(k), v);
    const all = (k) => root.querySelectorAll(k);
    const owner = new AbortController(),
      { signal } = owner;
    const on = (node, type, fn) => node.addEventListener(type, fn, { signal });
    const click = (key, fn) => on(q(key), 'click', fn);
    const run = st.result.current,
      win = S.RunTrial.windowFor(run, st.minute, 'ergometer');
    const current = win.active?.kind === 'ergometer' ? win.active : null;
    const wasMoving = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = S.CycleBreathScene.create(root, l, software, signal, queue, layer);
    let frame = 0,
      delay = 0,
      start = 0,
      seconds = 0.53,
      playing = false,
      fast = false,
      visible = true;
    let config,
      estimate,
      arm = 'personal',
      lower = false,
      mode = 'body',
      skin = 'state',
      pane = 'ride',
      series = null,
      clock = null,
      trial = null;

    const observed = q('observed');
    const tbar = q('time');
    function pause() {
      playing = false;
      start = 0;
      playButton();
      queue();
    }
    function playButton() {
      const btn = q('play');
      const word = playing ? t('정지', 'Pause') : t('재생', 'Play');
      btn.innerHTML = S.WorldView.icon(playing ? 'pause' : 'play', 17);
      btn.title = word;
      btn.setAttribute('aria-label', word);
      picked(btn, playing);
    }
    function toggle() {
      if (!clock) return;
      if (playing) return pause();
      if (seconds >= 30) seconds = 0;
      playing = true;
      start = 0;
      playButton();
      queue();
    }
    function seek(value) {
      seconds = Math.min(30, Math.max(0, value));
      pause();
    }
    function edge(fraction) {
      if (!clock) return;
      const len = 60 / clock.row.frequency;
      let first = (Math.floor(seconds / len) + fraction) * len;
      if (first > 30) first -= len;
      seek(first);
    }
    function queue(coarse = false) {
      if (signal.aborted) return;
      fast = coarse;
      clearTimeout(delay);
      if (coarse && !playing) delay = setTimeout(() => queue(), 180);
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function draw(now) {
      frame = 0;
      if (!clock || signal.aborted || document.hidden) return;
      if (playing && start) {
        seconds += Math.max(0, now - start) * 0.001 * Number(q('speed').value);
        if (seconds >= 30) {
          seconds = 30;
          playing = false;
          playButton();
        }
      }
      start = playing ? now : 0;
      const { row, hr } = clock,
        air = M.sample(row, hr, config.rpm, seconds);
      if (visible || !playing) scene.paint({ ...clock, air, skin }, playing || fast);
      if (series) series(air);
      tbar.value = String(seconds);
      const time = seconds.toFixed(2) + ' s';
      set('sec', time);
      const name = air.rising ? t('들숨', 'In') : t('날숨', 'Out');
      q('motion').dataset.in = String(air.rising);
      set('motion', name);
      set('vol', (air.volume / 1000).toFixed(2) + ' L');
      set('flow', P.signed(air.flow / 1000) + ' L/s');
      tbar.setAttribute('aria-valuetext', time + ' · ' + name + ' · ' + q('vol').textContent);
      if (playing && (visible || pane === 'ride')) queue();
    }
    function layer(next) {
      if (!S.CycleBreathScene.modes.includes(next)) return;
      mode = next;
      scene.reset(mode);
      for (const node of all('.cb-views [data-layer]')) picked(node, node.dataset.layer === mode);
      q('skin-box').hidden = mode !== 'body' && mode !== 'leg';
      for (const item of q('skin').options)
        item.hidden = mode === 'leg' && !['muscle', 'skeleton'].includes(item.value);
      q('skin').value = mode === 'leg' && skin !== 'skeleton' ? 'muscle' : skin;
      hints();
    }
    function hints() {
      if (!clock) return;
      const { bed, row } = clock;
      const small = mode === 'vessel' || mode === 'sac';
      q('note').hidden = !small;
      set(
        'note',
        mode === 'vessel'
          ? t('O₂ 유입 · CO₂ 유출', 'O₂ in · CO₂ out')
          : t('폐포와 모세혈관', 'Air sacs and capillaries'),
      );
      const hint = {
        body: t('표시 선택 · 드래그 회전', 'Select a pin · Drag to rotate'),
        chest:
          row.tidal * 1000 > S.Thorax.LIMIT
            ? t('3D 팽창은 2.50 L까지', '3D motion capped at 2.50 L')
            : t('다섯 폐엽과 횡격막', 'Five lobes and diaphragm'),
        sac: t('흉곽 팽창에 맞춘 예시', 'Illustration synced to chest expansion'),
        vessel: t(
          `폐 혈관층 순환 예시 · ${bed.seconds.toFixed(2)}초`,
          `Illustrative bed turnover · ${bed.seconds.toFixed(2)} s`,
        ),
        leg: t('다리와 페달의 예시 동작', 'Illustrative joint motion'),
      };
      set('hint', hint[mode]);
    }
    function changePane(which) {
      pane = which;
      for (const [k] of Object.entries(C.tabs)) {
        picked(q('tab-' + k), k === which);
        q('pane-' + k).hidden = k !== which;
      }
      if (which === 'test') evidence();
      if (which === 'ride') queue();
    }
    function evidence() {
      const x = V.benchmark(t, C, q('site').value, q('metric').value, arm);
      set('count', x.count);
      q('benchmark').innerHTML = x.body;
    }
    function score() {
      const key = q('measure').value,
        value = observed.valueAsNumber;
      set('unit', C.unit[key]);
      const dest = q('check-table');
      dest.replaceChildren();
      if (!estimate || (!observed.value && !observed.validity.badInput)) return;
      if (!(value > 0 && value <= { oxygen: 10, tidal: 12, frequency: 120, ventilation: 300 }[key])) {
        dest.textContent = t('양수인 기록과 단위를 확인하세요.', 'Check units and enter a positive reading.');
        return;
      }
      dest.innerHTML = V.table(
        [t('계산법', 'Method'), t('예측', 'Predicted'), t('절대오차', 'Abs. error')],
        M.arms.map((k) => {
          const v = estimate.stages[k][key];
          return [C.names[k], v > 0 ? v.toFixed(2) : '—', v > 0 ? Math.abs(v - value).toFixed(2) : '—'];
        }),
      );
    }
    function schedule() {
      trial = null;
      q('apply').disabled = true;
      if (!estimate || !clock || !q('timeline').open) return;
      const duration = q('duration').valueAsNumber;
      if (!win.max)
        return set('where', t('마지막 시점입니다. 시간을 앞당기세요.', 'Move back from the last minute.'));
      if (!Number.isInteger(duration) || duration < 1 || duration > win.max)
        return set(
          'where',
          t(
            `다음 운동 전까지 1~${win.max}분을 입력하세요.`,
            `Choose 1–${win.max} min before the next activity.`,
          ),
        );
      const { watts, rpm } = config;
      try {
        trial = S.PedalTrial.branch(st, watts, rpm, duration);
        const {
          tick,
          preview: { before, after },
        } = trial;
        const action = win.active
          ? l.eventName(win.active.kind) + ' → ' + l.eventName('ergometer')
          : l.eventName('ergometer');
        const range = '+' + st.minute + ' → +' + tick + t('분', ' min');
        const metric = t('호흡수', 'Rate');
        const values = [before, after].map((r) => r.data.breaths[tick].toFixed(1)).join(' → ');
        set(
          'where',
          `${range} · ${action} · ${watts} W · ${rpm} rpm · ${metric} ${values} ${C.unit.frequency}`,
        );
        q('apply').disabled = false;
      } catch (e) {
        trial = null;
        set(
          'where',
          e.message === 'unchanged'
            ? t(
                '이미 같은 운동입니다. 출력을 바꿔 보세요.',
                'This matches the current ride. Try a different power.',
              )
            : t('이 시간에 운동을 적용할 수 없습니다.', 'This interval is unavailable.'),
        );
      }
    }
    function inputs() {
      const item = { site: q('site').value };
      for (const k of Object.keys(M.limits)) {
        const n = q(k);
        const value = n.valueAsNumber;
        const ok = M.valid(k, value);
        n.setAttribute('aria-invalid', String(!ok));
        if (!ok) {
          const name = n.getAttribute('aria-label');
          return {
            problem:
              name +
              ' · ' +
              M.limits[k].join('–') +
              (['watts', 'rpm'].includes(k) ? t(' (정수)', ' (whole numbers)') : ''),
          };
        }
        item[k] = value;
      }
      return item;
    }
    function invalidate(message) {
      clock = null;
      series = null;
      trial = null;
      pause();
      q('shell').dataset.invalid = 'true';
      set('invalid', message);
      q('invalid').hidden = false;
      q('apply').disabled = true;
      for (const k of ['play', 'time', 'peak', 'empty']) q(k).disabled = true;
      for (const k of [
        'plot',
        'cycle',
        'lines',
        'world-info',
        'motion',
        'vol',
        'flow',
        'sec',
        'heart',
        'where',
        'hint',
        'risk',
        'source',
        'load',
      ])
        set(k, '');
    }
    function recalc(coarse = false) {
      const item = inputs();
      estimate = null;
      observed.value = '';
      score();
      if (item.problem) {
        for (const k of V.order) set('val-' + k, '—');
        for (const k of ['compare', 'update', 'domain', 'target', 'example']) set(k, '');
        return invalidate(item.problem);
      }
      config = item;
      estimate = M.predict(config);
      const { watts, site } = config;
      for (const k of ['watts', 'rpm']) q(k + '-s').value = String(item[k]);
      for (const node of all('[data-power]')) picked(node, Number(node.dataset.power) === watts);
      const base = initial(site);
      const modified = record.some((k) => base[k] !== config[k]);
      const low = estimate.earlier + ' W',
        high = watts + ' W';
      set('low', low);
      set('high', high);
      set('anchor', t(`${low}에서의 기록`, `Reading at ${low}`));
      set(
        'target',
        t(
          `앞선 기록과 별도로 ${high}에서 측정한 값이 있다면 입력하세요.`,
          `If available, enter an independent measurement at ${high}.`,
        ),
      );
      const readings = F.model.outputs.map((k, i) => {
        const gap = estimate.gap[i],
          alpha = F.model.alpha[i];
        return [C.metrics[k] + ' · ' + C.unit[k], P.signed(gap), alpha.toFixed(3), P.signed(alpha * gap)];
      });
      q('update').innerHTML =
        `<h4>${t('학습 모델의 보정분', 'Learned adjustment')}</h4><div class="cb-table">${V.table([low, t('기록 − 예측', 'Reading − fit'), t('계수', 'Weight'), t('가산값', 'Offset')], readings)}</div>
     <p>${t('낮은 부하에서의 차이에 지표별 계수를 곱해 다음 단계 예측에 더합니다. 계수는 브르노에서 고정했습니다.', 'Each difference at the lower workload is scaled by a fixed Brno coefficient and added to the next prediction.')}</p>`;
      q('compare').innerHTML = V.table(
        [high, t('회/분', '/min'), 'V̇E', 'V̇O₂', 'L'],
        M.arms.map((k) => [
          C.names[k],
          ...V.order.map((i) => (estimate.stages[k][i] > 0 ? V.fixed(i, estimate.stages[k][i]) : '—')),
        ]),
      );
      const extra = [];
      if (current && !M.valid('watts', current.amount))
        extra.push(
          t(
            `일정의 ${current.amount} W는 목표 출력 범위 밖입니다.`,
            `The current ${current.amount} W is outside the target range.`,
          ),
        );
      if (!estimate.measuredLoad) extra.push(t('이 연구에 없는 출력입니다.', 'No recorded stage here.'));
      if (estimate.extrapolated)
        extra.push(
          t(
            '학습 범위 75–190 W를 벗어난 단계가 있습니다.',
            'At least one stage lies outside the 75–190 W fit.',
          ),
        );
      if (site === 'brno')
        extra.push(t('브르노는 운동 기구가 구분되지 않습니다.', 'Brno exercise equipment is unspecified.'));
      set('domain', extra.join(' '));
      set(
        'example',
        modified
          ? t('수정한 예시 · 집단값 포함 가능', 'Edited example · may mix group values')
          : t('집단 평균을 넣은 예시', 'Example with group means'),
      );
      q('previous').hidden = !(
        estimate.earlier === 50 && M.valid('frequency', run.person.cycleReading?.active)
      );
      set('previous', t('기존 50 W 호흡수 사용', 'Use existing 50 W rate'));
      if (pane === 'test') evidence();
      display(coarse);
      schedule();
    }
    function display(coarse = false) {
      picked(q('low'), lower);
      picked(q('high'), !lower);
      if (!estimate) return;
      const row = lower ? estimate.low : estimate.stages[arm];
      const hr = lower ? estimate.lowHr : estimate.hr,
        flow = lower ? estimate.lowFlow : estimate.flow;
      const watts = lower ? estimate.earlier : config.watts;
      for (const k of V.order) set('val-' + k, row[k] > 0 ? V.fixed(k, row[k]) : '—');
      if (!row.playable)
        return invalidate(
          t(
            '이 입력은 유효한 호흡 예측을 만들지 못합니다. 기록 또는 계산법을 바꿔 보세요.',
            'This combination gives a nonpositive estimate. Try a different reading or estimator.',
          ),
        );
      q('invalid').hidden = true;
      q('shell').dataset.invalid = 'false';
      q('shell').dataset.stage = lower ? 'early' : 'target';
      q('shell').dataset.arm = arm;
      for (const k of ['play', 'time', 'peak', 'empty']) q(k).disabled = false;
      const capped = row.tidal * 1000 > S.Thorax.LIMIT;
      set(
        'risk',
        capped
          ? t('흉곽 표시는 2.50 L까지', 'Chest capped at 2.50 L')
          : lower
            ? t('낮은 부하 기록', 'Earlier reading')
            : t('단계 종료 예측', 'End of stage'),
      );
      set('load', watts + ' W · ' + config.rpm + ' rpm');
      set('source', lower ? t('이전 기록', 'Earlier reading') : C.names[arm]);
      set('heart', String(Math.round(hr)));
      const b = S.GasTransit.frame(flow, 100, hr, null);
      clock = { row, hr, rpm: config.rpm, watts, bed: b };
      const other = lower ? estimate.stages[arm] : estimate.low;
      series = P.chart(q('plot'), t, row, other);
      const compareW = lower ? config.watts : estimate.earlier;
      q('lines').innerHTML =
        `<span>${watts} W · ${(60 / row.frequency).toFixed(2)} s</span>` +
        (other.playable ? `<span>${compareW} W · ${(60 / other.frequency).toFixed(2)} s</span>` : '');
      set(
        'world-info',
        t(
          `전신 모델은 ${estimate.minutes}분간 해당 출력으로 계산합니다. 두 모델 모두 심박과 혈류는 이 전신 계산을 사용합니다. 폐포와 혈구는 예시이며 산소포화도나 국소 혈류 속도를 예측하지 않습니다.`,
          `The world computes ${estimate.minutes} minutes at each workload. This supplies pulse and cardiac output for both methods. Air sacs and cells are illustrations. They do not predict saturation or local flow speed.`,
        ),
      );
      const text =
        t('산소 섭취량', 'O₂ uptake') +
        ' ' +
        Math.round((row.oxygen * 1000) / row.frequency) +
        t(' mL/회', ' mL/breath') +
        ' · ' +
        t('심박출량', 'Cardiac output') +
        ' ' +
        flow.toFixed(1) +
        ' L/min';
      set('cycle', text);
      hints();
      queue(coarse);
    }
    function load(site, preserve = false, includeCurrent = false) {
      const base = initial(site);
      q('site').value = site;
      const request = includeCurrent
        ? options.watts != null
          ? options
          : current
            ? { watts: current.amount, rpm: current.rpm }
            : {}
        : {};
      for (const k of Object.keys(M.limits)) {
        if (preserve && ['rpm', 'watts'].includes(k) && M.valid(k, q(k).valueAsNumber)) continue;
        q(k).value = String(M.valid(k, request[k]) ? request[k] : base[k]);
        q(k).removeAttribute('aria-invalid');
      }
      q('powers').innerHTML = Object.keys(F.sites[site].loads)
        .map((k) => `<button type="button" data-power="${k}">${k} W</button>`)
        .join('');
      lower = false;
      recalc();
    }
    function choose(k) {
      lower = k;
      display();
      schedule();
    }
    on(q('site'), 'change', () => load(q('site').value));
    on(q('arm'), 'change', () => {
      arm = q('arm').value;
      choose(false);
      evidence();
    });
    on(q('metric'), 'change', evidence);
    on(q('measure'), 'change', () => {
      observed.value = '';
      score();
    });
    on(observed, 'input', score);
    on(q('skin'), 'change', () => {
      skin = q('skin').value;
      queue();
    });
    on(q('timeline'), 'toggle', schedule);
    on(q('duration'), 'input', schedule);
    on(q('powers'), 'click', (e) => {
      const node = e.target.closest('[data-power]');
      if (!node) return;
      q('watts').value = node.dataset.power;
      lower = false;
      recalc();
    });
    for (const k of Object.keys(M.limits)) {
      const power = k === 'watts' || k === 'rpm';
      on(q(k), 'input', () => {
        if (power) lower = false;
        recalc();
      });
      if (power)
        on(q(k + '-s'), 'input', (e) => {
          lower = false;
          q(k).value = e.target.value;
          recalc(true);
        });
    }
    for (const node of all('.cb-views [data-layer]')) on(node, 'click', () => layer(node.dataset.layer));
    for (const node of all('[data-pane]')) on(node, 'click', () => changePane(node.dataset.pane));
    on(tbar, 'input', () => seek(tbar.valueAsNumber));
    on(document, 'visibilitychange', () => {
      start = 0;
      queue();
    });
    const observer = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      start = 0;
      queue();
    });
    observer.observe(q('surface'));
    click('play', toggle);
    click('peak', () => edge(0.41));
    click('empty', () => edge(0));
    click('low', () => choose(true));
    click('high', () => choose(false));
    click('clear', () => load(q('site').value, true));
    click('profile', () => {
      for (const k of ['age', 'mass']) q(k).value = String(run.person[k]);
      recalc();
    });
    click('previous', () => {
      if (estimate?.earlier !== 50 || !M.valid('frequency', run.person.cycleReading?.active)) return;
      q('frequency').value = String(run.person.cycleReading.active);
      recalc();
    });
    click('model', () =>
      save(
        new Blob([JSON.stringify(M.bundle(), null, 2) + '\n'], { type: 'application/json' }),
        'hwm-cycle-breath.json',
      ),
    );
    q('speed').value = '0.5';
    q('duration').max = String(win.max || 1);
    q('duration').value = String(win.duration || 1);
    q('metric').value = 'frequency';
    q('measure').value = 'frequency';
    load('bag', false, true);
    playButton();
    if (wasMoving) toggle();
    return {
      trial: () => trial,
      dispose() {
        owner.abort();
        observer.disconnect();
        clearTimeout(delay);
        cancelAnimationFrame(frame);
        trial = clock = series = estimate = config = null;
        for (const key of record) q(key).value = '';
        observed.value = '';
      },
    };
  }
  S.CycleBreathLab = Object.freeze({ markup: V.markup, create });
})(globalThis.HWMStudio);
