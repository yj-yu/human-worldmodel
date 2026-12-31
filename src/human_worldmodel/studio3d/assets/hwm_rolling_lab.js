/* Work with an earlier prediction while the timeline keeps moving. */
(function (S) {
  'use strict';
  const M = S.RollingEffort,
    K = S.RollingRun,
    P = S.EffortPlot,
    L = S.RollingPlot;
  const { clock, num, fold, signed } = P;
  const views = (t) => ({
    timeline: t('연속 예측', 'Timeline'),
    edit: t('센서 수정', 'Edit sensors'),
    onset: t('5초 신호', '5 s bins'),
    scores: t('검증 결과', 'Validation'),
    alerts: t('전환 감지', 'Detection'),
  });
  function markup(t, c, { btn, menu, slider, buttons, choose }) {
    const names = L.labels(t),
      labels = c.muscles.concat(c.sites);
    return `<section class="ys-section rc-section" data-ef-page="clock" hidden>
    <div class="ys-between"><h3>${t('15초마다 다시 예측', 'Updates every 15 seconds')}</h3>
       <span id="ys-rc-time" class="ys-kicker"></span>
    </div>
    <div class="rc-sub" role="group" aria-label="${t('연속 예측 도구', 'Rolling forecast tools')}">${buttons('rc', views(t))}</div>
    <div id="ys-rc-fields" class="ef-pair">
       ${menu('rc-rule', t('연속 예측 방식', 'Rolling model'), choose(M.methods, names))}
       ${menu('rc-metric', t('연속 예측 지표', 'Rolling signal'), c.metrics)}
    </div>
    <div data-rc-panel="timeline edit" class="rc-stack">
      <div class="rc-pick">
       ${btn('rc-prev', t('이전 예측', 'Previous forecast'), '‹')}${menu('rc-origin', t('예측한 시각', 'Time issued'))}${btn('rc-next', t('다음 예측', 'Next forecast'), '›')}
       ${btn('rc-auto', t('최신 예측 따라가기', 'Follow the newest issue'), t('최신', 'Follow'))}
       ${btn('rc-check', t('선택한 예측의 관측 완료 시점으로', 'Jump to the end of the selected targets'), t('결과 보기', 'Check result'))}
      </div>
      <div id="ys-rc-chart"></div>
      <div id="ys-rc-summary" class="rc-stack" data-rc-panel="timeline"></div>
      <div id="ys-rc-branch" class="rc-stack" data-rc-panel="edit">
       <div class="ys-between"><h3>${t('센서 입력을 바꾸면', 'What if a reading changes?')}</h3>${btn('rc-undo', t('수정 취소', 'Reset edit'))}</div>
       <p id="ys-rc-assume" class="ys-small"></p>
       <div id="ys-rc-edit" class="rc-stack">
        <div class="ys-between">${menu('rc-site', t('수정할 센서', 'Sensor to edit'), labels)}${btn('rc-show', t('3D에서 위치 보기', 'Locate in 3D'))}</div>
        <div class="rc-scale">
         ${slider('rc-ratio', t('이전 1분에 대한 신호의 로그 배율', 'Log ratio to previous minute'), -3, 3, 0.01)}
         <label><input id="ys-rc-number" type="number" required min=".125" max="8" step="any" inputmode="decimal" autocomplete="off" aria-label="${t('신호 배율', 'Signal multiplier')}">×</label>
        </div>
        <div class="ys-between"><span class="ys-small" id="ys-rc-original"></span>
         <div class="ys-row">${[0.5, 1, 2].map((x) => `<button type="button" data-rc-factor="${x}">${x}×</button>`).join('')}</div>
        </div>
        <div id="ys-rc-comparison" class="rc-stack"></div>
        <div class="ys-row">
          ${btn('rc-near', t('첫 30초의 몸 보기', 'Show first 30 s in 3D'))}
          ${btn('rc-far', t('다음 30초 보기', 'Next 30 s'))}
        </div>
       </div>
       <p class="ys-small">${t('같은 과거 기록으로 전체 학습 모델을 두 번 계산합니다. 수정 전후 예측만 비교하세요. 센서를 바꿨을 때 실제 몸이 그렇게 변한다는 뜻은 아닙니다.', 'Both estimates use the population model and the same history. This measures sensitivity to the readings. It cannot establish a causal change in the body.')}</p>
      </div>
      <div id="ys-rc-missing" class="rc-stack" hidden>
        <p>${t('이 시점에는 일부 센서가 없습니다. 입력에서 실측 배율을 추가하거나 실험용으로 빈 센서를 1×로 둘 수 있습니다.', 'Some sensors are missing. Supply readings via Inputs or try 1× for missing channels in a local experiment.')}</p>
        ${btn('rc-fill', t('비어 있는 신호만 1×로 가정', 'Assume 1× for missing sensors'))}
      </div>
      <p id="ys-rc-note" class="ef-caution" role="status" hidden></p>
      <div class="ys-between"><h3>${t('15초 동안의 신호', 'Signals over 15 seconds')}</h3>
      <small class="ys-kicker">${t('직전 1분 대비', 'vs previous minute')}</small></div>
      <div id="ys-rc-sites" class="rc-sites">${labels.map((x, i) => `<button type="button" data-rc-probe="${i}"><span>${x}</span><b>—</b><i></i></button>`).join('')}</div>
      <p class="ys-small">${t('각 근육의 좌우 근전도와 네 곳의 가속도 변화입니다. 버튼을 누르면 선택한 측정 시각의 3D 위치를 볼 수 있습니다.', 'Bilateral EMG changes and acceleration at four sites. Select a signal to locate the measurement in 3D at its issue time.')}</p>
    </div>
    ${S.OnsetView.markup(t, c, { btn, menu })}
    <div data-rc-panel="alerts scores" class="rc-stack" hidden>
       ${menu('rc-grid', t('측정 시간축', 'Sampling grid'), { base: t('원래 시간축', 'Original clock'), shifted: t('7.5초 옮긴 시간축', 'Clock shifted by 7.5 s') })}
       <div data-rc-panel="alerts" hidden>${menu('rc-decision', t('전환 감지 시점', 'Timing of detection'), { original: t('기존 방식 · 15초 평균', 'Previous · 15 s summary'), now: t('5초 신호 · 즉시 판정', '5 s bins · immediate'), later: t('5초 신호 · 15초 더 관측', '5 s bins · 15 s later') })}</div>
       <div class="ef-pair" data-rc-panel="alerts" hidden>
        ${menu('rc-detector', t('전환 감지 센서', 'Sensors for detection'), { ...choose(['fusion', 'emg', 'motion'], names), waist: t('허리 가속도', 'Waist only'), network: names.network })}
        ${menu('rc-threshold', t('전환 판단 기준', 'Alert threshold'), { 0.5: t('기준 50%', 'Cutoff 50%'), 0.1: t('기준 10%', 'Cutoff 10%') })}
       </div>
       <div id="ys-rc-tables" class="rc-stack"></div>
       <p class="ys-small">${t('다음 2분간 실험 운동이 계속되는 구간을 골랐습니다. 구간이 겹칩니다. 휴식이나 질환, 다른 기기에서의 정확도는 확인되지 않았습니다.', 'Eligibility requires exercise to continue through the target. Windows overlap. Performance at rest, with illness or other devices remains unknown.')}</p>
       <p class="ys-small">Ingraham, Ferris &amp; Remy · CC0 · 10.6084/m9.figshare.7473191.v4</p>
    </div>
    </section>`;
  }
  function create({ root, t, c, signal, q, options, save, get, refresh, selectMetric, draw, stop }) {
    let track,
      source,
      view = options.rolling ?? 'timeline',
      pin = null,
      trial = null,
      site = options.site ?? 2;
    let method = options.initial === 'network' ? 'network' : 'fusion';
    let stamp = '',
      dataset = '',
      scale = '';
    const names = L.labels(t);
    const el = (id) => q('rc-' + id);
    const put = (id, value) => {
      if (el(id).value !== String(value)) el(id).value = String(value);
    };
    const txt = (id, value) => {
      if (el(id).textContent !== value) el(id).textContent = value;
    };
    const on = (node, kind, fn) => node.addEventListener(kind, fn, { signal });
    const click = (id, fn) => on(el(id), 'click', fn);
    const change = (id, fn) => on(el(id), 'change', () => fn(el(id).value));
    const elements = (sel) => root.querySelectorAll(sel);
    const list = [...elements('[data-rc-probe]')];
    const btns = [...elements('[data-ef-rc]')];
    const sections = [...elements('[data-rc-panel]')];
    const oldTicks = q('ticks').innerHTML;
    const oldLabel = q('time').getAttribute('aria-label');
    function trackOf(run) {
      if (source !== run) {
        track = K.from(run);
        source = run;
        trial = pin = null;
        stamp = '';
      }
      return track;
    }
    let measured = false;
    const onset = S.OnsetLab.create({
      root,
      q,
      t,
      c,
      options,
      get,
      signal,
      refresh,
      stop,
      save,
      current: () => current() && view === 'onset',
      compare: (k, later) => {
        view = 'alerts';
        put('decision', later ? 'later' : 'now');
        put('detector', k === 'both' ? 'fusion' : k);
        put('grid', 'base');
        refresh(get().time, 'clock', true);
      },
    });
    const frame = () => {
      const v = K.snapshot(trackOf(get().run), get().time, { method, pin, trial, measured });
      return view === 'onset' ? onset.add(v) : v;
    };
    const current = () => get().tab === 'clock';
    function limits() {
      const st = get();
      return current() ? trackOf(st.run) : S.EffortRun;
    }
    function ruler() {
      const live = current(),
        { start, end } = limits();
      const key = live + '/' + start + '/' + end;
      if (key === scale) return;
      scale = key;
      root.classList.toggle('rc-dialog', live);
      const slider = q('time');
      slider.min = start;
      slider.max = end;
      slider.setAttribute(
        'aria-label',
        live ? t('연속 예측 시각, 초', 'Rolling forecast time, seconds') : oldLabel,
      );
      q('jumps').hidden = live;
      el('drive').hidden = !live;
      q('action').hidden = live;
      q('ticks').classList.toggle('rc-ticks', live);
      el('jumps').hidden = !live;
      el('file').hidden = !live;
      for (const id of ['model-file', 'early-file']) q(id).hidden = live;
      if (!live) {
        q('ticks').innerHTML = oldTicks;
        return;
      }
      const marks = start < 0 ? [start, -30, 60, 150, end] : [0, 30, 60, 90, 120];
      q('ticks').innerHTML = marks
        .map((n) => `<i style="left:${(100 * (n - start)) / (end - start)}%">${signed(n, 0)}</i>`)
        .join('');
      const places =
        start < 0
          ? [
              [start, t('처음', 'Start')],
              [15, t('전환', 'Switch')],
              [120, t('끝 예측', 'Last')],
              [end, t('결과', 'Score')],
            ]
          : [
              [0, t('처음', 'Start')],
              [15, t('예측', 'Issue')],
              [60, t('반응', 'Body')],
              [end, t('결과', 'End')],
            ];
      el('jumps').innerHTML = places
        .map(([n, label]) => `<button type="button" data-rc-at="${n}"><small>${n} s</small>${label}</button>`)
        .join('');
    }
    function sync() {
      ruler();
      stamp = '';
      if (!current()) return;
      const { metric } = get();

      put('rule', method);
      put('metric', metric);
      put('site', site);
      btns.forEach((b) => b.setAttribute('aria-pressed', String(view === b.dataset.efRc)));
      sections.forEach((n) => (n.hidden = !n.dataset.rcPanel.split(' ').includes(view)));
      el('fields').hidden = view === 'alerts' || view === 'onset';
      el('rule').hidden = view === 'scores';
      el('fields').classList.toggle('rc-only', view === 'scores');
      q('cohort').textContent =
        track.source === 'held'
          ? t(
              `${track.n}명 평균 · 전환은 0~15초 사이입니다. 모델에는 운동 종류와 전환 시각을 주지 않습니다.`,
              `Means for ${track.n} people. The switch falls in 0–15 s. Models see neither the activity nor the switch time.`,
            )
          : t(
              '직접 입력한 기록으로 15초에 한 번 예측합니다. 운동 명령은 3D 동작에만 쓰입니다.',
              'Your inputs supply one forecast at 15 s. Commands drive only the 3D motion.',
            );
      if (view === 'onset') onset.sync();
      if (view === 'alerts' || view === 'scores') showStudy();
      else dataset = '';
    }
    function showStudy() {
      const { metric } = get(),
        grid = el('grid').value;
      const decision = el('decision').value;
      for (const option of el('detector').options)
        option.disabled = decision === 'original' && ['network', 'waist'].includes(option.value);
      if (el('detector').selectedOptions[0]?.disabled) put('detector', 'fusion');
      const sensor = el('detector').value,
        cut = Number(el('threshold').value);
      const key = [view, grid, metric, sensor, cut, decision].join('/');
      if (dataset === key) return;
      dataset = key;
      el('tables').innerHTML =
        view === 'scores' ? L.results(t, c, metric, grid) : L.alerts(t, grid, sensor, cut, decision);
    }
    function state(v) {
      const active = !!v.focus;
      const options = v.list
        .map((f) => `<option value="${f.issued}">${clock(f.issued)} · ${t('예측', 'issue')}</option>`)
        .join('');
      if (el('origin').childElementCount !== v.list.length) el('origin').innerHTML = options;
      put('origin', v.focus?.issued ?? '');
      el('origin').disabled = !active;
      el('prev').disabled = !active || v.focus.issued <= v.start + 15;
      el('next').disabled = active && v.focus.issued >= v.end - 105;
      el('auto').setAttribute('aria-pressed', String(pin == null));
      el('check').disabled = !active;
      for (const opt of el('rule').options)
        opt.disabled = active && !v.focus.paths[opt.value] && !v.trial?.paths[opt.value];
      put('rule', active && !v.focus.paths[method] && !v.trial?.paths[method] ? v.method : method);
    }
    function readings(f) {
      return (f.emg ?? Array(8).fill(null)).concat(f.motion ?? Array(4).fill(null));
    }
    function paintEdit(v, j, values) {
      const f = v.focus;
      const full = values.every((x) => x != null);
      el('missing').hidden = view !== 'edit' || !f || full;
      el('edit').hidden = !f || !full;
      el('undo').disabled = !trial;
      const assumed = !!v.trial && (!f.emg || !f.motion);
      txt(
        'assume',
        !f
          ? t('먼저 15초를 채우세요.', 'First complete a 15 s interval.')
          : assumed
            ? t('측정하지 않은 채널은 1×에서 시작했습니다.', 'Missing channels start at 1× for this edit.')
            : t(
                '원래 예측은 유지됩니다. 한 시점의 신호를 선택해 0.125배부터 8배까지 조정하세요.',
                'The original is preserved. Set a multiplier from 0.125× to 8× at one issue time.',
              ),
      );
      if (!f || !full) return;
      const original = readings(f)[site];
      txt('original', clock(f.issued) + ' · ' + t('원래 값 ', 'Original ') + fold(original));
      put('site', site);
      put('ratio', values[site]);
      if (root.ownerDocument.activeElement !== el('number')) put('number', +(2 ** values[site]).toFixed(4));
      const change = v.trial;
      el('near').disabled = el('far').disabled = !change;
      const body = el('comparison');
      if (!change) {
        body.innerHTML = '';
        return;
      }
      const channel = change.paths[method] ? method : 'fusion';
      const compare = change.typical.paths[channel];
      const rows = change.paths[channel].map((row, i) => {
        const x = compare?.[i][j],
          y = row[j],
          d = c.digits[j] + 1;
        return [
          i ? t('다음 30초', 'Next 30 s') : t('첫 30초', 'First 30 s'),
          num(x, d),
          num(y, d),
          x == null ? '—' : signed(y - x, d),
        ];
      });
      const h = [c.symbols[j], t('원래 입력', 'Original'), t('바꾼 입력', 'Edited'), 'Δ'];
      const note = ['last', 'mean', 'history'].includes(channel)
        ? t('선택한 방법에는 센서 입력이 없습니다.', 'This method uses no sensors.')
        : !compare
          ? t(
              '원래 기록에 이 모델에 필요한 센서가 없습니다.',
              'The original lacks some inputs for this model.',
            )
          : (channel === 'emg' && site >= 8) || (channel === 'motion' && site < 8)
            ? t('이 모델은 선택한 센서를 사용하지 않습니다.', 'The selected sensor is unused by this method.')
            : '';
      body.innerHTML = `<h3>${names[channel]} · ${c.units[j]}</h3>${L.table(h, rows, 'rc-trial')}${note ? `<p class="ys-small">${note}</p>` : ''}`;
    }
    function render(v, j) {
      if (view === 'onset') {
        txt(
          'time',
          v.onset?.source === 'local' ? t('기기 안에서 계산', 'On device') : t('신호 비교', 'Comparison'),
        );
        onset.paint(v);
        return;
      }
      txt(
        'time',
        view === 'alerts' || view === 'scores'
          ? t('전체 10명', 'All 10 people')
          : `${v.list.length} / ${track.frames.length} · ${t('예측', 'issued')}`,
      );
      if (view === 'scores' || view === 'alerts') return;
      const key = [
        v.list.length,
        v.focus?.issued,
        Math.floor(v.seconds / 15),
        j,
        method,
        pin,
        site,
        view,
      ].join('/');
      if (stamp === key) {
        el('now')?.setAttribute('transform', `translate(${L.x(v, v.seconds)},0)`);
        return;
      }
      stamp = key;
      state(v);
      const f = v.focus;
      el('chart').innerHTML = L.plot(t, c, v, j);
      el('summary').innerHTML = L.summary(t, c, v, j);
      const values = f ? readings(v.trial ?? f) : Array(12).fill(null);
      const edited = v.edited;
      const notes = [];
      if (edited && !measured)
        notes.push(
          clock(edited.issued) +
            ' · ' +
            t('수정한 입력은 ', 'Edited readings affect ') +
            clock(edited.issued + 45) +
            ' – ' +
            clock(edited.issued + 105) +
            t('의 3D 예측에 반영됩니다.', ' in 3D.'),
        );
      if (v.trial?.flags[method] || f?.flags[method])
        notes.push(t('일부 예측에 하한 1을 적용했습니다.', 'Some estimates were floored at 1.'));
      if (v.source === 'local' && v.focus && !v.focus.target.length && v.seconds >= v.end)
        notes.push(t('비교할 두 번째 1분 관측값이 없습니다.', 'No second-minute measurements to score.'));
      el('note').hidden = !notes.length;
      txt('note', notes.join(' '));
      list.forEach((b, i) => {
        const value = values[i],
          present = value != null;
        b.disabled = !f;
        b.setAttribute('aria-pressed', String(site === i));
        b.querySelector('b').textContent = fold(value);
        const bar = b.querySelector('i');
        bar.style.setProperty('--signal', present ? (value > 0 ? '#efba82' : '#80cff2') : '#688399');
        bar.style.setProperty(
          '--bias',
          present ? Math.max(-50, Math.min(50, (value * 100) / 6)) + '%' : '0%',
        );
      });
      if (view === 'edit') paintEdit(v, j, values);
      else el('missing').hidden = true;
    }
    function paint(v, j) {
      el('estimate').setAttribute('aria-pressed', String(!measured));
      el('measured').setAttribute('aria-pressed', String(measured));
      const change = v.branch ? t('가정', 'Edited') : names[v.rule];
      q('method').textContent = change + (v.from == null ? '' : ' · ' + clock(v.from));
      q('badge').textContent = v.n
        ? t('연속 예측', 'Rolling') + ' · n = ' + v.n
        : t('새 예측', 'Local forecast');
      const points = [...el('jumps').querySelectorAll('button')];
      const pos = points.filter((b) => +b.dataset.rcAt <= v.seconds).at(-1);
      for (const b of points) b.setAttribute('aria-pressed', String(b === pos));
      render(v, j);
    }
    function choose(at) {
      const v = frame();
      pin = Math.min(v.end - 105, Math.max(v.start + 15, at));
      refresh(Math.max(v.seconds, pin));
    }
    function locate(i, editing = false) {
      const f = frame().focus;
      if (!f) return;
      site = i;
      pin = f.issued;
      if (editing) view = 'edit';
      refresh(f.issued, 'clock', false, i < 8 ? 'site' + i : 'pod' + (i - 8));
    }
    function modify(x, quick = false) {
      const v = frame(),
        f = v.focus;
      if (!f) return;
      const values = readings(v.trial ?? f).map((z) => z ?? 0);
      if (x != null) values[site] = x;
      measured = false;
      pin = f.issued;
      trial = K.experiment(f, values.slice(0, 8), values.slice(8));
      if (!f.paths[method]) method = 'fusion';
      if (x == null) method = 'fusion';
      if (quick) {
        stop(false);
        stamp = '';
        draw(true);
        return;
      }
      refresh();
    }
    function preview(k) {
      const v = frame();
      if (!v.trial) return;
      measured = false;
      pin = v.focus.issued;
      refresh(pin + 45 + 30 * k, 'clock', false, 'chest');
    }
    change('rule', (k) => {
      method = k;
      refresh();
    });
    change('metric', selectMetric);
    change('origin', (k) => choose(+k));
    click('auto', () => {
      pin = null;
      refresh();
    });
    click('prev', () => choose(frame().focus.issued - 15));
    click('next', () => choose((frame().focus?.issued ?? track.start) + 15));
    click('check', () => {
      pin = frame().focus.issued;
      refresh(pin + 105);
    });
    change('site', (k) => locate(+k, true));
    click('show', () => locate(site, true));
    on(el('ratio'), 'input', () => modify(el('ratio').valueAsNumber, true));
    change('ratio', (value) => modify(+value));
    change('number', () => {
      if (el('number').reportValidity()) modify(Math.log2(el('number').valueAsNumber));
    });
    on(el('number'), 'blur', () => {
      if (!el('number').validity.valid && current() && frame().focus) {
        const v = frame();
        const value = readings(v.trial ?? v.focus)[site];
        put('number', +(2 ** value).toFixed(4));
      }
    });
    click('fill', () => modify(null));
    click('near', () => preview(0));
    click('far', () => preview(1));
    click('undo', () => {
      trial = null;
      refresh();
    });
    for (const id of ['grid', 'detector', 'threshold', 'decision']) change(id, showStudy);
    on(el('chart'), 'click', (e) => {
      const v = frame(),
        svg = el('plot'),
        ctm = svg?.getScreenCTM();
      if (!ctm || !svg.contains(e.target)) return;
      const loc = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
      const at = L.elapsed(v, loc.x);
      if (at != null) refresh(at);
    });
    on(root, 'click', (e) => {
      if (!current()) return;
      const b = e.target.closest('button')?.dataset;
      if (!b) return;
      if (b.efRc) {
        view = b.efRc;
        if (view === 'onset') refresh(15, 'clock', true, onset.camera());
        else refresh();
      } else if (b.rcProbe != null) locate(Number(b.rcProbe), true);
      else if (b.rcAt != null) {
        pin = null;
        refresh(+b.rcAt);
      } else if (b.rcFactor != null) modify(Math.log2(+b.rcFactor));
    });
    click('estimate', () => {
      measured = false;
      refresh();
    });
    click('measured', () => {
      measured = true;
      refresh();
    });
    click('file', () => save(new Blob([M.save()], { type: 'application/json' }), 'hwm-effort-clock.json'));
    function csv() {
      stop();
      const v = frame();
      save(
        new Blob([K.csv(v)], { type: 'text/csv;charset=utf-8' }),
        'hwm-effort-clock-' + v.seconds.toFixed(2) + 's.csv',
      );
    }
    return { limits, sync, frame, paint, csv, current };
  }
  S.RollingLab = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
