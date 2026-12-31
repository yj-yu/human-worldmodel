/* Meal experiment in the live body. It reads the shared schedule clock.
 * The regular chart remains the unmodified simulation. */
(function (S) {
  'use strict';
  const { icon, btn } = S.WorldView;
  const M = S.MealFlow;
  const sites = [34, 31, 32, 33, 40, 36, 38];
  const active = (st) => st.studyMode === 'meal-flow';
  const status = (t, kind) =>
    ({
      empty: t('일정에 식사를 추가하세요', 'Add a meal to the day'),
      before: t('식사 전 · 시작으로 이동', 'Before meal · seek to start'),
      late: t('식후 120분 경과 · 식사로 이동', 'Past 120 min · return to meal'),
      duration: t('섭취 15분 초과 · 기준만 표시', 'Intake over 15 min · baseline only'),
      size: t('1–3 MJ 밖 · 기준만 표시', 'Outside 1–3 MJ · baseline only'),
    })[kind];
  function markup(t) {
    const card = (name, head, content, hint) =>
      `<button type="button" id="wmf-${name}" class="wmf-card wmf-${name}" data-w="mf-${name}" title="${hint}" aria-label="${hint}"><span>${head}</span><strong></strong><small></small>${content}</button>`;
    return `<section hidden id="w-meal-flow" aria-label="${t('식후 혈류 실험', 'Post-meal flow experiment')}">
     <svg id="wmf-lines" aria-hidden="true">${['heart', 'gut', 'renal', 'probe'].map((k) => `<g class="wmf-${k}"><path/><circle r="2.6"/><circle r="6"/></g>`).join('')}</svg>
     <div id="wmf-cards">
     ${card('heart', t('심박출량', 'Cardiac output'), ' ', t('심장과 복부 함께 보기', 'See heart and abdomen'))}
     ${card('gut', t('상장간막동맥', 'Gut · SMA'), '', t('장으로 가는 동맥 확대', 'Zoom to the artery feeding the gut'))}
     ${card('renal', t('두 신장', 'Both kidneys'), '', t('신장 혈류 가정 전환', 'Change kidney flow assumption'))}
     ${card('probe', t('동맥 선택', 'Probe'), '<svg viewBox="0 0 112 21" aria-hidden="true" preserveAspectRatio="none"><path id="wmf-beat"/><circle id="wmf-sample" r="2.7"/></svg>', t('다음 동맥 보기', 'Inspect next artery'))}
     </div>
     <div id="wmf-dock">
      <div class="wmf-banner"><span>${t('식후 실험', 'Meal test')}</span><span>${t('상태 그래프는 기존 계산', 'State charts unchanged')}</span>${btn('mf-play', t('맥파 재생 또는 정지', 'Play or pause pulse'), icon('play', 12))}${btn('mf-slow', t('맥파 8배 느리게', 'Pulse at eighth speed'), '⅛×')}</div>
      <div class="wmf-line">
       <button type="button" data-w="mf-next" id="wmf-next" title="${t('선택한 식사 시작으로 이동', 'Go to the selected meal')}"></button>
       <strong id="wmf-when"></strong>
       <span id="wmf-flag"></span>
       ${btn('meal-flow-study', t('식후 실측과 오차 비교', 'Compare study data and errors'), icon('chart', 13) + ' ' + t('실측', 'Studies'))}
      </div>
      <div id="wmf-reason" hidden></div>
      <div class="wmf-trend" id="wmf-trend">
        <svg viewBox="0 0 400 37" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="wmf-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/></linearGradient></defs>
          <path id="wmf-grid" d="M0 35H400"/>
          <path id="wmf-area"/><path id="wmf-clock"/><path id="wmf-dose"/>
          <path id="wmf-needle" d="M0 0V37"/><circle id="wmf-dot" r="3.6"/>
        </svg>
        <input id="wmf-minute" data-w-spark="meal-flow" type="range" min="0" max="120" value="0" step="1" aria-label="${t('식후 시간 조절', 'Scrub time from the meal')}">
      </div>
      <div id="wmf-ticks"><span></span><b>Δ ${t('장 동맥', 'SMA')} · mL/min</b><span></span></div>
      <div id="wmf-options">
       ${btn('mf-off', t('기준 계산 유지', 'Leave the original prediction unchanged'), t('기준', 'Base'))}
       ${btn('mf-clock', t('섭취 시간과 경과 시간에 따른 반응', 'Intake duration and elapsed time'), t('시간', 'Time'))}
       ${btn('mf-dose', t('같은 시간에 섭취 열량까지 반영', 'Also use meal energy'), t('열량 포함', '+ kcal'))}
       ${btn('mf-keep', t('두 신장 혈류를 각각 기준에 유지', 'Keep each kidney at its baseline flow'), t('신장 고정', 'Fix kidneys'))}
       ${btn('mf-focus', t('복부와 전신 전환', 'Toggle full body and abdomen'), icon('targets', 13) + t('확대', 'Zoom'))}
      </div>
      <div class="wmf-line wmf-end">
        <span id="wmf-account"></span>
        <button type="button" id="wmf-part" data-w="mf-clear" hidden></button>
        ${btn('pulse-open-map2', t('원래 전신 분배로 복귀', 'Return to the original whole-body split'), t('분배', 'Regions') + icon('more', 11))}
      </div>
     </div>
   </section>`;
  }

  const signed = (x, digits = 0) => {
    const n = Number(x.toFixed(digits));
    return (n > 0 ? '+' : '') + n.toFixed(digits);
  };
  const path = (values, w, y) =>
    values
      .map((v, i) => (i ? 'L' : 'M') + ((i * w) / (values.length - 1)).toFixed(2) + ' ' + y(v).toFixed(2))
      .join('');
  function create(host, st, fit, actions) {
    const { t, ko, at } = st.l;
    const root = host.querySelector('#w-meal-flow');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((e) => [e.id.slice(4), e]));
    const btn = (k) => root.querySelector('[data-w="mf-' + k + '"]');
    const press = (k, v) => btn(k).setAttribute('aria-pressed', String(!!v));
    let mode = 'clock',
      hold = false,
      pick = null,
      focus = '',
      site = M.id;
    let day = null,
      cache = '',
      last = null,
      stamp = '',
      tissues,
      trace,
      point;
    const location = (id) => S.PulseMesh.mesh().locations.get(id);
    function open() {
      st.studyMode = 'meal-flow';
      pick = null;
      focus = '';
      site = M.id;
      fit();
    }
    function aim(which) {
      focus = focus === which ? '' : which;
      fit();
      if (focus === 'gut') st.view.yaw = -0.39;
    }
    function command(k) {
      if (!active(st) || !k.startsWith('mf-')) return false;
      const key = k.slice(3);
      if (M.modes.includes(key)) mode = key;
      else if (key === 'keep' || key === 'renal') hold = !hold;
      else if (key === 'probe') {
        site = sites[(sites.indexOf(site) + 1) % sites.length];
        st.part = null;
        if (focus === 'gut') fit();
      } else if (key === 'gut') {
        site = M.id;
        aim('gut');
      } else if (key === 'focus') aim(focus || 'gut');
      else if (key === 'heart') aim('heart');
      else if (key === 'play') st.motion = !st.motion;
      else if (key === 'slow') st.slowPulse = !st.slowPulse;
      else if (key === 'clear') {
        st.part = null;
        st.focus = -1;
      } else if (key === 'next') {
        const a = last.info.meal;
        if (!a) actions.command('add');
        else {
          pick = (a.index + 1) % a.count;
          const b = M.select(day, st.minute, pick);
          actions.setTime(b.at + (a.count === 1 ? 0 : b.duration + 30));
        }
      } else return false;
      return true;
    }
    // Pin the selected meal during a gesture, even if a second meal starts.
    ui.minute.addEventListener('input', () => {
      if (last?.info.meal) pick = last.info.meal.index;
    });
    function card(node, headline, extra) {
      node.children[1].textContent = headline;
      node.children[2].textContent = extra;
      node.setAttribute(
        'aria-label',
        [node.firstElementChild.textContent, headline, extra, node.title].join(' · '),
      );
    }
    function chart(state) {
      const a = state.meal;
      const supported = a && M.supported(a.kcal, a.duration) === 'ok';
      const span = supported ? Math.min(day.n - a.at, a.duration + 120) : 0;
      const reason = status(t, state.status);
      ui.reason.hidden = !reason;
      ui.reason.textContent = reason ?? '';
      ui.trend.hidden = ui.ticks.hidden = !(span > 0);
      if (!(span > 0)) return;
      const x = Array.from({ length: span + 1 }, (_, i) => M.scheduled(a.kcal, i, a.duration, 'clock')[2]);
      const y = Array.from({ length: span + 1 }, (_, i) => M.scheduled(a.kcal, i, a.duration, 'dose')[2]);
      const top = Math.max(...x, ...y);
      const ordinate = (v) => 35 - (31 * v) / top;
      const active = mode === 'clock' ? x : mode === 'dose' ? y : null;
      ui.clock.setAttribute('d', path(x, 400, ordinate));
      ui.dose.setAttribute('d', path(y, 400, ordinate));
      ui.area.setAttribute('d', active ? path(active, 400, ordinate) + ' L400 35H0Z' : '');
      const offset = Math.max(0, Math.min(span, a.time));
      const screen = (400 * offset) / span;
      ui.needle.setAttribute('transform', 'translate(' + screen + ' 0)');
      ui.dot.setAttribute('cx', screen);
      ui.dot.setAttribute('cy', ordinate(active?.[offset] ?? 0));
      ui.needle.style.display = ui.dot.style.display = a.time === offset ? '' : 'none';
      ui.minute.min = a.at;
      ui.minute.max = a.at + span;
      ui.minute.value = a.at + offset;
      ui.minute.setAttribute(
        'aria-valuetext',
        at(day.start, a.at + offset) +
          ' · ' +
          t('시간', 'Time') +
          ' ' +
          signed(x[offset]) +
          ' · ' +
          t('열량 포함', 'With energy') +
          ' ' +
          signed(y[offset]) +
          ' mL/min',
      );
      ui.minute.title =
        t('기준 대비 상장간막동맥 혈류 변화', 'SMA flow change from baseline') +
        ' · ' +
        ui.minute.getAttribute('aria-valuetext');
      ui.ticks.children[0].textContent = at(day.start, a.at);
      ui.ticks.children[1].textContent = 'Δ ' + t('장 동맥', 'SMA') + ' · 0–' + Math.ceil(top) + ' mL/min';
      ui.ticks.children[2].textContent = at(day.start, a.at + span);
    }
    function controls(state, run) {
      const { after, before, meal: a } = state;
      root.dataset.mode = mode;
      root.dataset.zoom = focus;
      ui.cards.hidden = !st.labels;
      ui.lines.style.display = st.labels ? '' : 'none';
      const n = a
        ? (a.count > 1 ? a.index + 1 + '/' + a.count + ' · ' : '') + Math.round(a.kcal) + ' kcal'
        : '＋ ' + t('식사', 'Meal');
      ui.next.textContent = n + (a?.count > 1 ? ' ›' : '');
      ui.next.title = a
        ? (a.count > 1 ? t('다음 식사', 'Next meal') : t('식사 시작으로', 'Go to meal start')) +
          ' · ' +
          at(day.start, a.at) +
          ' · ' +
          t('입력된 영양소로 추정한 열량', 'Energy from recorded nutrients')
        : t('일정 추가', 'Add an event');
      ui.next.setAttribute('aria-label', n + ' · ' + ui.next.title);
      ui.when.textContent = a ? signed(a.time) + t('분', ' min') : '';
      const flags = [];
      if (a?.overlap) flags.push(t('한 끼만', 'One meal'));
      if (state.high) flags.push(t('고유량', 'High flow'));
      if (state.exercise) flags.push(t('운동 겹침', 'Exercise'));
      ui.flag.textContent =
        flags.join(' · ') || (hold ? t('신장 유지', 'Kidneys fixed') : t('저항 유지', 'Loads fixed'));
      ui.flag.title = [
        a?.overlap
          ? t(
              '여러 끼가 겹쳐 선택한 한 끼 효과만 더합니다.',
              'Only the selected meal is added when meals overlap.',
            )
          : '',
        state.exercise
          ? t('운동과 식사를 함께 검증한 자료가 없습니다.', 'Combined activity and food are untested.')
          : '',
        t('신장 혈류 또는 신장 혈관 저항을 일정하게 둡니다.', 'Hold renal flow or renal loads fixed.'),
      ]
        .filter(Boolean)
        .join(' ');
      for (const k of M.modes) press(k, mode === k);
      press('keep', hold);
      press('renal', hold);
      press('focus', focus);
      press('gut', focus === 'gut');
      press('heart', focus === 'heart');
      press('play', st.motion);
      press('slow', st.slowPulse);
      btn('play').innerHTML = icon(st.motion ? 'pause' : 'play', 13);
      btn('focus').innerHTML = icon('targets', 13) + (focus ? t('전신', 'Body') : t('확대', 'Zoom'));
      card(
        ui.heart,
        state.output.toFixed(2) + ' L/min',
        Math.round(state.hr) + ' bpm · ' + signed(state.hr - state.baseline, 1),
      );
      const delta = (k) => signed(after[k] - before[k]) + ' mL/min';
      card(ui.gut, Math.round(after.sma) + ' mL/min', 'Δ ' + delta('sma'));
      card(ui.renal, Math.round(after.kidneys) + ' mL/min', 'Δ ' + delta('kidneys'));
      point = location(site);
      const name = ko ? point.ko : site === 34 ? 'SMA' : site === 40 ? 'IMA' : point.en;
      ui.probe.firstElementChild.textContent = name + ' ›';
      ui.probe.title =
        t('다음 동맥', 'Next artery') +
        ' · ' +
        (ko ? point.ko : point.en) +
        ' · ' +
        (sites.indexOf(site) + 1) +
        '/7';
      const z = Array.from({ length: 97 }, (_, i) => run.at(site, point.u, i / 96).flow);
      const lo = Math.min(0, ...z),
        hi = Math.max(...z);
      trace = (v) => 18 - (15 * (v - lo)) / (hi - lo);
      ui.beat.setAttribute('d', path(z, 112, trace));
      ui.part.hidden = !st.part;
      ui.account.hidden = !!st.part;
      if (st.part) ui.part.textContent = (ko ? st.part.ko : st.part.name) + ' · ' + st.part.key + ' ×';
      const whole = Math.round(after.output - before.output),
        gut = Math.round(after.sma - before.sma);
      ui.account.textContent = state.active
        ? t('총 ', 'Total ') +
          signed(whole) +
          ' = ' +
          t('장 ', 'SMA ') +
          signed(gut) +
          ' · ' +
          t('그 외 ', 'rest ') +
          signed(whole - gut) +
          ' mL/min'
        : t('기준 · 식후 효과 미적용', 'Base · no meal effect');
      ui.account.title = t(
        '심박출량 변화 = 상장간막동맥 변화 + 그 외 변화',
        'Change in cardiac output = SMA change + change elsewhere',
      );
      chart(state);
      tissues = S.Perfusion.tints(run, 2);
      tissues.levels = focus
        ? [0.054, 0.014, 0.076, 0.024, 0.023, 0, 0.53, 1]
        : [0.14, 0.03, 0.15, 0.026, 0.031, 0, 0.68, 1];
      for (let i = 0; i < 6; i++)
        tissues.rgba[4 * i + 3] = i === 2 ? (focus ? 0.16 : 0.38) : i === 3 ? (focus ? 0.32 : 0.62) : 0.11;
    }
    function tick(q, speed) {
      root.hidden = false;
      if (day !== st.result.current) {
        day = st.result.current;
        pick = null;
        cache = stamp = '';
      }
      const selected = st.part && S.PulseMesh.mesh().byKey.get(st.part.key);
      if (selected && sites.includes(selected.id)) site = selected.id;
      const key = [st.minute, mode, pick, speed, hold].join('/');
      if (cache !== key) {
        last = M.solve(day, st.minute, mode, pick, speed, hold);
        cache = key;
      }
      const { run, info } = last;
      const next = [cache, focus, site, st.part?.id, st.labels, st.motion, st.slowPulse].join('/');
      if (next !== stamp) {
        controls(info, run);
        stamp = next;
      }
      const m = run.at(site, point.u, st.beat);
      const fast = m.flow.toFixed(1) + ' mL/s';
      if (
        ui.probe.children[1].textContent !== fast ||
        ui.probe.children[2].textContent !== t('평균 ', 'Mean ') + m.mean.toFixed(1)
      )
        card(ui.probe, fast, t('평균 ', 'Mean ') + m.mean.toFixed(1));
      ui.sample.setAttribute('cx', 112 * st.beat);
      ui.sample.setAttribute('cy', trace(m.flow));
      const wide = getComputedStyle(ui.dock).getPropertyValue('--alongside').trim() === '1';
      const side = wide ? ui.dock.offsetWidth + 6 : 0;
      const dock = wide ? 0 : ui.dock.offsetHeight + 3;
      const state = {
        ...info,
        phase: st.beat,
        breath: q.phase,
        site,
        key: point.key,
        flow: m.flow,
        mean: m.mean,
        scale: speed,
        slow: st.slowPulse,
        playing: st.motion,
        focus,
        part: st.part?.key ?? null,
      };
      return { state, run, side, dock };
    }
    function annotate({ project, width, height }, dock, side) {
      if (!st.labels) return;
      const w = width - side;
      const top = height < 160 ? 18 : height < 320 ? 34 : 47;
      const h = height - top - dock;
      const coords = [location(1).point, location(M.id).point, location(36).point, point.point];
      const four = h >= 138 && w >= 266;
      root.dataset.tight = String(!four);
      for (let i = 0; i < 4; i++) {
        const node = ui.cards.children[i],
          line = ui.lines.children[i];
        const left = i < 2;
        const hidden = h < 40 || w < 188 || (!four && (i === 0 || i === 3));
        node.hidden = hidden;
        const edge = node.offsetWidth;
        const x = left ? edge : w - edge;
        const y = top + h * (four ? (i % 2 ? 0.727 : 0.25) : 0.5);
        node.style.left = left ? '0' : 'auto';
        node.style.right = left ? 'auto' : side + 'px';
        node.style.top = y + 'px';
        const [a, b] = project(coords[i]);
        const visible =
          !hidden &&
          a > edge &&
          a < w - edge &&
          b >= top - 8 &&
          b < height - dock &&
          !(i === 3 && site === M.id);
        line.style.display = visible ? '' : 'none';
        if (!visible) continue;
        line.firstElementChild.setAttribute(
          'd',
          'M' + x + ' ' + y + 'H' + (x + 0.32 * (a - x)) + 'L' + a + ' ' + b,
        );
        for (let j = 1; j <= 2; j++) {
          line.children[j].setAttribute('cx', a);
          line.children[j].setAttribute('cy', b);
        }
        const sample = last.run.at([1, M.id, 36, site][i], 0.4, st.beat);
        line.lastElementChild.setAttribute('r', 5 + Math.min(5, Math.max(0, sample.flow / sample.mean)));
      }
    }
    function target() {
      if (focus === 'heart') return [[0, 1.22, 0.02], 0.36, 0.56];
      if (focus === 'gut') return [[0, 1.099, 0.029], 0.36, 0.27];
      return [];
    }
    return {
      open,
      command,
      tick,
      annotate,
      target,
      volume: () => tissues,
      site: () => site,
      hide: () => {
        root.hidden = true;
        stamp = '';
      },
    };
  }
  S.MealFlowView = Object.freeze({ active, markup, create });
})(globalThis.HWMStudio);
