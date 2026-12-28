/* One clock, one camera and a single editable exercise. Only derived
 * quantities and the two posed surfaces are needed to draw this view. */
(function (S) {
  'use strict';
  const M = S.MotionCompare,
    T = S.PacePair,
    E = S.PacePairView,
    X = S.MealBreaksView,
    P = S.LiveMotionPlot,
    V = S.WorldView;
  const button = (key, label, html = label) => V.btn('mv-duo-' + key, label, html);
  const kinds = (t) => ({ rest: t('휴식', 'Rest'), walk: t('걷기', 'Walk'), run: t('달리기', 'Run') });
  const metrics = (t) => ({
    ...P.metrics(t),
    glucose: [t('혈당', 'Glucose'), 'mg/dL', 1],
    insulin: [t('인슐린', 'Insulin'), 'µU/mL', 2],
    sweat: [t('누적 발한', 'Total sweat'), 'mL', 1],
    energy: [t('추가 소비', 'Extra energy'), 'kcal', 1],
    bladder: [t('방광', 'Bladder'), 'mL', 1],
    glucoseLoss: [t('소변으로 잃은 당', 'Urinary glucose loss'), 'mg', 2],
    steps: [t('걸음 수', 'Steps'), t('걸음', 'steps'), 0],
    beats: [t('심장 박동', 'Heartbeats'), t('회', 'beats'), 0],
    breathCount: [t('호흡 횟수', 'Breath count'), t('회', 'breaths'), 1],
    oxygenL: [t('산소 사용', 'Oxygen used'), 'L', 2],
    airL: [t('환기 부피', 'Air moved'), 'L', 2],
  });
  const fmt = (v, d) => (Number(v.toFixed(d)) === 0 ? (0).toFixed(d) : v.toFixed(d));
  const signed = (v, d) => (+v.toFixed(d) > 0 ? '+' : '') + fmt(v, d).replace('-', '−');
  const rows = ['hr', 'breaths', 'oxygen', 'cadence', 'steps', 'glucose', 'energy', 'sweat'];
  const steps = (t) => [
    ['rest', t('휴식', 'Rest')],
    ['slow', '3.5'],
    ['brisk', '5.5'],
    ['run', '9.0'],
  ];
  function overlay(t) {
    return `<div id="wcmp-panels" hidden>
   <div class="wcmp-divide"></div>
   ${['a', 'b']
     .map(
       (k) => `<div class="wcmp-lane wcmp-${k}">
     <div class="wcmp-caption"><b>${k.toUpperCase()}</b><strong id="wcmp-${k}-title"></strong></div>
     <div class="wcmp-number"><strong id="wcmp-${k}-value"></strong><small id="wcmp-${k}-unit"></small></div>
     <span class="wcmp-marker" id="wcmp-${k}-marker" aria-hidden="true"></span>
   </div>`,
     )
     .join('')}
   <div class="wcmp-gap"><small id="wcmp-quantity"></small><strong id="wcmp-offset"></strong></div>
   <div class="wcmp-quick">
    <select id="wmv-duo-fast" aria-label="${t('비교 지표', 'Comparison signal')}">${Object.entries(metrics(t))
      .map(([k, m]) => `<option value="${k}">${m[0]}</option>`)
      .join('')}</select>
    <b>B</b>${steps(t)
      .map(([k, label]) =>
        button(
          'at-' + k,
          k === 'rest' ? t('B에서 운동 빼기', 'Remove this effort from B') : 'B · ' + label + ' km/h',
          label,
        ),
      )
      .join('')}${E.choices(t)}${X.quick(t)}<small>km/h</small>
   </div>
  </div>`;
  }
  function board(t) {
    const clear = t('한 몸으로 돌아가기', 'Back to one body');
    const speed = t('B의 속도', 'Speed in B');
    return `<div id="wcmp-board" hidden>
   <header><b>${t('두 전신 비교', 'Compare motion')}</b>${button('breaks', t('식후 걷기와 앉아 있기 비교', 'Compare walking breaks after breakfast'), t('식후 걷기', 'Meals'))}${button('evidence', t('공개 실측 집단과 비교', 'Compare with public observations'), t('실측 비교', 'Study'))}${button('close', clear, V.icon('close'))}</header>
   ${E.header(t)}${X.header(t)}<div class="wcmp-personal">
   <div class="wcmp-summary"><span>A</span><strong id="wcmp-a-info"></strong><small>${t('원래 일정', 'Original')}</small></div>
   <div class="wcmp-summary"><span>B</span><strong id="wcmp-b-info"></strong><small>${t('변경한 조건', 'Alternative')}</small></div>
   <div id="wcmp-method">${Object.entries(kinds(t))
     .map(([k, label]) => button(k, label))
     .join('')}</div>
   <div id="wcmp-pace"><label for="wmv-duo-speed">${speed}</label><strong id="wcmp-speed"></strong><input type="range" id="wmv-duo-speed" step=".1" aria-label="${speed}"></div>
   <div id="wcmp-bout"></div></div>
   <div class="wcmp-choice"><select id="wmv-duo-signal" aria-label="${t('그래프 항목', 'Graph signal')}">${Object.entries(
     metrics(t),
   )
     .map(([k, m]) => `<option value="${k}">${m[0]}</option>`)
     .join('')}</select><b id="wcmp-at"></b></div>
   <div class="wcmp-readout">${['a', 'b', 'delta'].map((k, i) => `<div><small>${['A', 'B', 'B − A'][i]}</small><b id="wcmp-${k}-now"></b></div>`).join('')}</div>
   <div class="wcmp-graph"><div id="wcmp-plot"></div><input type="range" id="wmv-duo-seek" step=".1" aria-label="${t('두 곡선의 시각', 'Time on both curves')}"></div>
   <div class="wcmp-endpoints"><span id="wcmp-from"></span><small id="wcmp-unit"></small><span id="wcmp-to"></span></div>
   ${E.board(t)}${X.board(t)}<div class="wcmp-personal"><div id="wcmp-jump">${button('zero', t('종료', 'Stop'))}${button('half', '+30' + t('분', 'm'))}${button('hour', '+1h')}${button('two', '+2h')}</div>
   <div class="wcmp-window"><p id="wcmp-interval"></p>${button('range', t('그래프 시간 범위 전환', 'Change chart time range'), '<span id="wcmp-window"></span>')}</div>
   <div class="wcmp-table" role="group" aria-label="${t('비교할 수치', 'Quantities')}">
     <div><small>${t('지표 선택', 'Select')}</small><b>A</b><b>B</b><b>B − A</b></div>
     ${rows.map((k) => button('key-' + k, metrics(t)[k][0], `<span>${metrics(t)[k][0]}<small>${metrics(t)[k][1]}</small></span><b></b><b></b><b></b>`)).join('')}
   </div>
   <p id="wcmp-warning" data-warning="true"></p>
   <details><summary>${t('두 조건의 계산과 범위', 'Assumptions and limits')}</summary>
   <p>${t('B에서는 선택한 운동의 종류와 속도를 바꾸거나 그 운동만 뺍니다. 다른 운동·식사·환경·시작 상태는 유지합니다. 휴식은 그 구간의 운동을 뺀 상태입니다. 원래 일정은 바뀌지 않습니다.', 'B changes the type and speed of one effort or removes it. Other activities, meals, environment and initial state are held fixed. Rest removes this effort only. Your original day stays intact.')}</p>
   <p id="wcmp-poses"></p>
   <p>${t('자세는 가까운 속도의 공개 보행 자료에서 가져옵니다. 자세 사이 전환과 걸음 수는 추정합니다. 달리기에는 근전도가 없습니다. 모의값은 개인의 측정치나 치료 근거로 사용할 수 없습니다.', 'Poses use the nearest available public gait recordings. Transitions and step counts are estimated. Running has no EMG here. These simulations cannot establish individual effects or guide treatment.')}</p>
   </details>
   </div>${button('csv', t('선택한 두 곡선 CSV', 'Export both curves'))}
  </div>`;
  }
  function graph(el, m, key, span, study) {
    const minute = M.minute.includes(key) || key === 'cadence';
    const values = m.series(key, span.from, span.to);
    const all = values.flatMap((r) => r.slice(1));
    const bottom = Math.min(...all),
      top = Math.max(...all);
    const pad = Math.max((top - bottom) * 0.14, 0.015 * Math.abs(top), 0.06);
    const lo = bottom - pad,
      hi = top + pad;
    const x = (s) => 5 + (310 * (s - span.from)) / (span.to - span.from);
    const y = (v) => 101 - (96 * (v - lo)) / (hi - lo);
    function path(i) {
      return values
        .map(([s, ...v], j) => {
          const a = x(s).toFixed(3),
            b = y(v[i]).toFixed(3);
          return j && minute ? 'H' + a + 'V' + b : (j ? 'L' : 'M') + a + ' ' + b;
        })
        .join('');
    }
    const a = x(m.start),
      b = x(m.stop);
    el.innerHTML = `<svg viewBox="0 0 320 108" preserveAspectRatio="none" aria-hidden="true">
     <rect x="${a}" y="3" width="${b - a}" height="100" fill="#8eafcd" opacity=".096"/>
     ${m.trial ? X.bands(m.trial, x, span) : ''}
     ${study ? `<rect x="${x(T.span[0])}" width="${x(T.span[1]) - x(T.span[0])}" y="3" height="100" fill="#be9bff" opacity=".17"/><path d="M${x(T.span[0])} 3V103 M${x(T.span[1])} 3V103" stroke="#cfbaff" stroke-dasharray="2 3"/>` : ''}
     <path d="M0 24H320M0 54H320M0 84H320" stroke="#345268" opacity=".51" stroke-dasharray="2 4"/>
     <path d="M${b} 3V104" stroke="#6c879d" stroke-dasharray="3 3"/>
     <path d="${path(0)}" stroke="var(--cmp-a)" fill="none" stroke-width="2"/>
     <path d="${path(1)}" stroke="var(--cmp-b)" stroke-dasharray="6 3" fill="none" stroke-width="2"/>
     <g><path d="M0 0V108" stroke="#f4faff" opacity=".64"/><circle r="4.7" stroke="#0b1825" fill="var(--cmp-a)"/><circle r="3.4" stroke="#0b1825" fill="var(--cmp-b)"/></g>
    </svg>`;
    const cursor = el.querySelector('g');
    return (row) => {
      cursor.setAttribute('transform', 'translate(' + x(row.seconds) + ' 0)');
      cursor.children[1].setAttribute('cy', y(row.left[key]));
      cursor.children[2].setAttribute('cy', y(row.right[key]));
    };
  }
  function create(host, st) {
    const { t } = st.l,
      names = kinds(t),
      meta = metrics(t);
    const root = host.querySelector('#w-move'),
      panel = host.querySelector('#w-moveBoard');
    const q = (k) => host.querySelector('#wcmp-' + k),
      control = (k) => host.querySelector('#wmv-duo-' + k);
    const btn = (k) => host.querySelector('[data-w="mv-duo-' + k + '"]');
    const say = (el, v) => {
      if (el.textContent !== v) el.textContent = v;
    };
    const tag = (k, v) => say(q(k), v);
    const press = (el, v) => {
      if (el.getAttribute('aria-pressed') !== String(v)) el.setAttribute('aria-pressed', String(v));
    };
    const display = (e) =>
      names[e.kind] + (e.kind === 'rest' ? '' : ' · ' + Number(e.amount.toFixed(2)) + ' km/h');
    let model = null,
      key = 'hr',
      row = null,
      cursor = null,
      day = null,
      session = null,
      span = null,
      wide = null,
      handle = null,
      study = null,
      means = null,
      table = [];
    const active = () => !!model;
    const toggler = host.querySelector('[data-w="mv-duo"]');
    function show(on) {
      q('panels').hidden = !on;
      if (q('board')) q('board').hidden = !on;
      root.dataset.duo = panel.dataset.duo = String(on);
      press(toggler, on);
    }
    function clear() {
      show(false);
      model = row = cursor = day = session = span = handle = study = means = null;
      setStudy(false);
      table = [];
      wide = null;
      key = 'hr';
    }
    function setStudy(on) {
      const meal = !!model?.trial;
      root.dataset.meal = panel.dataset.meal = String(meal);
      root.dataset.walkDay = panel.dataset.walkDay = String(!!model?.trial?.day);
      root.dataset.study = panel.dataset.study = String(on);
      if (!q('board')) return;
      press(btn('breaks'), meal);
      say(btn('breaks'), meal ? t('내 일정', 'My day') : t('식후 걷기', 'Meals'));
      btn('breaks').setAttribute(
        'aria-label',
        meal
          ? t('내 일정으로 돌아가기', 'Return to my day')
          : t('식후 걷기와 앉아 있기 비교', 'Compare walks after a meal'),
      );
      const label = on ? t('내 일정', 'My day') : t('실측 비교', 'Study');
      say(btn('evidence'), label);
      const help = on
        ? t('내 일정 비교로 돌아가기', 'Return to my schedule')
        : t('공개 실측 집단과 비교', 'Compare with public observations');
      btn('evidence').setAttribute('aria-label', help);
      btn('evidence').title = help;
      press(btn('evidence'), on);
      for (const el of [control('fast'), control('signal')]) {
        for (const opt of el.options)
          opt.disabled = opt.hidden =
            (on && !T.labels.includes(opt.value)) || (meal && ['steps', 'cadence'].includes(opt.value));
      }
    }
    function report() {
      if (study) E.render(host, t, study, key, means, meta);
      if (model?.trial) X.render(host, t, model, key);
    }
    function clockLabel(s) {
      const value = P.time(day, s);
      return study ? value.slice(3, 8) : value.slice(0, 5);
    }
    function plot() {
      const [name, unit] = meta[key];
      const full = !!model.trial || (wide ?? M.minute.includes(key)) || row?.seconds > model.stop + 180;
      span.to = full ? model.to : Math.min(model.to, model.stop + 180);
      handle.max = String(span.to);
      tag('to', clockLabel(span.to));
      tag('window', full ? t('운동 구간', 'Exercise') : t('2시간', '2 hours'));
      btn('range').hidden = model.to <= model.stop + 180;
      control('fast').value = control('signal').value = key;
      for (const [k, el] of table) press(el, k === key);
      for (const k of ['a', 'b']) tag(k + '-unit', unit);
      tag('quantity', name);
      tag('unit', unit);
      const sampling = M.minute.includes(key)
        ? t('분마다 갱신', 'Minute samples')
        : t('초 단위 계산', 'Continuous clock');
      const since = M.totals.includes(key)
        ? t('선택한 운동 시작부터 누적', 'Since this effort began')
        : ['energy', 'sweat', 'glucoseLoss'].includes(key)
          ? t('하루 시작부터 누적', 'Since day start')
          : t('현재 모의값', 'Simulated value');
      tag('interval', sampling + ' · ' + since);
      cursor = graph(q('plot'), model, key, span, study);
      report();
    }
    function configure(run, clock, index, option, signal, evidence, trial = null) {
      day = run;
      session = clock;
      model = trial ? M.breaks(trial, clock) : M.compile(run, clock, index, option);
      row = null;
      study = evidence ? { ...evidence } : null;
      means = study ? T.means(model) : null;
      setStudy(!!study);
      if (Object.hasOwn(meta, signal)) key = signal;
      if (study && !T.labels.includes(key)) key = 'hr';
      if (trial && ['steps', 'cadence'].includes(key)) key = 'insulin';
      span = { from: model.from, to: model.to };
      show(true);
      const { event, option: mode, start, stop } = model;
      const time = clockLabel;
      for (const [side, effort] of [
        ['a', event],
        ['b', mode],
      ]) {
        tag(side + '-title', display(effort));
        tag(side + '-info', display(effort));
      }
      if (trial) tag('a-title', t('앉기', 'Sitting'));
      for (const k of Object.keys(names)) press(btn(k), mode.kind === k);
      for (const [k] of steps(t))
        press(
          btn('at-' + k),
          k === 'rest'
            ? mode.kind === 'rest'
            : mode.kind === (k === 'run' ? 'run' : 'walk') &&
                mode.amount === { slow: 3.5, brisk: 5.5, run: 9 }[k],
        );
      q('pace').hidden = mode.kind === 'rest';
      if (!trial && mode.kind !== 'rest') {
        const input = control('speed');
        Object.assign(input, M.limits(event, mode.kind));
        input.value = String(mode.amount);
        tag('speed', mode.amount.toFixed(1) + ' km/h');
        input.setAttribute('aria-valuetext', mode.amount.toFixed(1) + ' km/h');
      }
      tag(
        'bout',
        time(start) +
          ' – ' +
          time(stop) +
          ' · ' +
          event.duration +
          t('분', ' min') +
          (event.grade ? ' · ' + t('경사 ', 'grade ') + event.grade + '%' : ''),
      );
      tag('from', time(span.from));
      tag('to', time(span.to));
      handle = control('seek');
      handle.min = String(span.from);
      handle.max = String(span.to);
      for (const [k, offset] of [
        ['zero', 0],
        ['half', 1800],
        ['hour', 3600],
        ['two', 7200],
      ])
        btn(k).disabled = stop + offset > span.to;
      const caution = S.World.flags(st.l, model.other.flags);
      tag('warning', caution ? 'B · ' + caution : '');
      q('warning').hidden = !caution;
      table = rows.map((k) => [k, btn('key-' + k)]);
      plot();
    }
    function update(first, activity) {
      if (!model) return;
      row = model.sample(first.state.seconds, activity, first);
      if (row.seconds > span.to) {
        wide = true;
        plot();
      }
      const time = P.time(day, row.seconds, true).slice(study ? 3 : 0);
      if (handle.value !== String(row.seconds)) handle.value = String(row.seconds);
      handle.setAttribute('aria-valuetext', time);
      tag('at', time);
      const d = meta[key][2];
      const delta = signed(row.delta[key], d);
      tag('delta-now', delta);
      tag('offset', delta);
      for (const [k, v] of [
        ['a', row.left],
        ['b', row.right],
      ]) {
        const value = fmt(v[key], d);
        tag(k + '-value', value);
        tag(k + '-now', value);
      }
      for (const [k, el] of table) {
        const digits = meta[k][2];
        say(el.children[1], fmt(row.left[k], digits));
        say(el.children[2], fmt(row.right[k], digits));
        say(el.children[3], signed(row.delta[k], digits));
      }
      const p = (r) =>
        r.item ? r.item.group.speed + ' km/h' : r.bout ? t('기준 자세', 'Reference pose') : names.rest;
      tag('poses', t('자세 기준', 'Pose reference') + ' · A ' + p(row.first) + ' · B ' + p(row.second));
      if (model.trial) X.update(host, model, row, t);
      cursor(row);
    }
    function channel(next) {
      if (
        !Object.hasOwn(meta, next) ||
        (study && !T.labels.includes(next)) ||
        (model?.trial && ['steps', 'cadence'].includes(next))
      )
        return false;
      key = next;
      wide = null;
      plot();
      return true;
    }
    function adjust(kind, amount) {
      if (!model) return;
      if (amount === undefined && kind !== 'rest')
        amount = kind === model.option.kind ? model.option.amount : kind === 'run' ? 9 : 3.5;
      configure(day, session, model.index, { kind, amount });
    }
    function command(k, seek) {
      if (!model) return false;
      if (model.trial && k !== 'csv') {
        if (model.trial.day && k.startsWith('day-'))
          return S.WalkDayView.command(host, model.trial, k.slice(4), seek);
        if (k.startsWith('break-metric-')) return channel(k.slice('break-metric-'.length));
        const time = k.startsWith('break-') ? X.jump(model.trial, row.seconds, k.slice(6)) : undefined;
        if (!Number.isFinite(time)) return false;
        seek(time);
        return true;
      }
      if (study) {
        if (k === 'study-middle' || k === 'study-older') {
          study.band = k.slice(6);
          report();
          return true;
        }
        if (k === 'study-165' || k === 'study-285') {
          seek(Number(k.slice(6)));
          return true;
        }
        if (k !== 'csv') return false;
      }
      const offsets = { zero: 0, half: 1800, hour: 3600, two: 7200 };
      if (k === 'range') {
        wide = span.to < model.to;
        if (!wide && row.seconds > model.stop + 180) {
          seek(model.stop);
          row = null;
        }
        plot();
        return true;
      }
      if (k.startsWith('key-')) return channel(k.slice(4));
      if (Object.hasOwn(offsets, k)) {
        seek(model.stop + offsets[k]);
        return true;
      }
      if (k === 'csv') {
        const csv = model.exportCsv(key, span.from, span.to);
        S.WorldPanels.save(
          new Blob([csv], { type: 'text/csv;charset=utf-8' }),
          (model.trial?.day
            ? 'walk-day-'
            : model.trial
              ? 'meal-breaks-'
              : study
                ? 'treadmill-' + study.pair + '-'
                : 'motion-') +
            key +
            '.csv',
        );
        return true;
      }
      if (Object.hasOwn(names, k)) adjust(k);
      else if (k === 'at-rest') adjust('rest');
      else if (k === 'at-run') adjust('run', 9);
      else if (k === 'at-slow' || k === 'at-brisk') adjust('walk', k === 'at-slow' ? 3.5 : 5.5);
      else return false;
      return true;
    }
    function slider(el, seek) {
      if (!model) return false;
      if (el === handle) seek(el.valueAsNumber);
      else if (el === control('speed')) {
        if (
          !study &&
          !model.trial &&
          model.option.kind !== 'rest' &&
          el.valueAsNumber !== model.option.amount
        )
          adjust(model.option.kind, el.valueAsNumber);
      } else if (el === control('signal') || el === control('fast')) return channel(el.value);
      else return false;
      return true;
    }
    function annotate(frameA, frameB, head, layer) {
      if (!model || !row) return;
      const pulse = ['hr', 'stroke', 'flow', 'o2Pulse', 'beats'].includes(key);
      const lung = ['breaths', 'ventilation', 'oxygen', 'tidal', 'airL', 'breathCount', 'oxygenL'].includes(
        key,
      );
      for (const [k, r, f] of [
        ['a', row.first, frameA],
        ['b', row.second, frameB],
      ]) {
        const a = q(k + '-marker');
        if ((!pulse && !lung) || layer === 'skeleton' || layer === 'muscle') {
          a.hidden = true;
          continue;
        }
        const anchor = lung ? [-0.084, 1.25, 0.023] : [0.017, 1.29, 0.052];
        const target = r.pose ? S.GaitRig.point(r.pose.bones.subarray(8, 16), anchor) : anchor;
        const [x, y] = f.project(target);
        const strength = pulse
          ? S.Body.wave(r.state.beat)
          : 1 - S.Body.expiration(r.state.breath, r.state.tidal);
        a.hidden = x < 14 || x > f.width - 14 || y - head < 42 || y - head > f.height - head - 65;
        if (!a.hidden) {
          a.style.left = x + 'px';
          a.style.top = y - head + 'px';
          a.style.transform = 'translate(-50%,-50%) scale(' + (0.83 + 0.53 * strength) + ')';
          a.style.opacity = String(0.52 + 0.44 * strength);
        }
      }
    }
    function info() {
      if (!model || !row) return null;
      return {
        ...snapshot(),
        ...(model.trial ? { breaks: X.info(model, row) } : {}),
        ...(means ? { windowMean: { ...means[key] } } : {}),
        left: { ...row.left },
        right: { ...row.right },
        delta: { ...row.delta },
        seconds: row.seconds,
        minute: row.minute,
        flags: model.other.flags.slice(),
        activity: row.second.bout?.kind ?? null,
        posed: !!row.second.pose,
        phase: row.second.phase,
        state: { ...row.second.state },
        reference: row.second.item?.group.speed ?? null,
      };
    }
    function snapshot() {
      return model
        ? {
            option: { ...model.option },
            key,
            index: model.index,
            ...(study ? { evidence: { ...study } } : {}),
            ...(model.trial
              ? { breaks: { options: { ...model.trial.options }, ...(model.trial.day ? { day: true } : {}) } }
              : {}),
          }
        : null;
    }
    return {
      active,
      show,
      clear,
      configure,
      update,
      slider,
      command,
      annotate,
      info,
      snapshot,
      model: () => model,
      other: () => row?.second ?? null,
    };
  }
  S.MotionCompareView = Object.freeze({ overlay, board, create });
})(globalThis.HWMStudio);
