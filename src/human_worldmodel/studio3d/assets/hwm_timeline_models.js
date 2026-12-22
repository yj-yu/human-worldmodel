/* Optional on-device comparison. Local tensors and journal previews stay
 * in this dialog and are never encoded in a fragment or the history file. */
(function (S) {
  'use strict';
  const C = S.TimelineCompare,
    Step = S.SensorStep;
  const button = (key, text, icon = '') =>
    `<button type="button" data-dx="${key}">${icon ? S.WorldView.icon(icon, 14) : ''}${text}</button>`;
  const issue = (t, k) =>
    ({
      models: t('모델 바꾸기', 'Change model'),
      delay10: t('활동 10분 지연', 'Delay by 10 min'),
      reverse: t('활동 순서 반전', 'Reverse motion'),
      withheld: t('활동 기록 숨김', 'Hide motion log'),
    })[k];
  const modelLabel = (t, m) =>
    !m ? t('공개', 'Public') : m.source === 'synthetic' ? t('합성 예제', 'Synthetic') : t('내 모델', 'Local');
  function markup(t) {
    return `<section id="dx-setup" hidden aria-label="${t('예측 비교 설정', 'Forecast comparison settings')}">
      <div class="dx-controls">
        <label>${t('비교 조건', 'Compare')}<select id="dx-mode">${C.choices.map((key) => `<option value="${key}">${issue(t, key)}</option>`).join('')}</select></label>
        <label id="dx-weight-label">${t('센서 모델', 'Sensor model')}<select id="dx-weight"><option value="public">${t('공개', 'Public')}</option><option value="local">${t('합성 예제', 'Synthetic')}</option></select></label>
        <label id="dx-span-label">${t('예측 길이', 'Horizon')}<select id="dx-span"><option value="60">${t('60분', '60 min')}</option><option value="120">${t('120분', '120 min')}</option></select></label>
        <label id="dx-input-label" hidden>${t('이력', 'History')}<select id="dx-input"><option value="scene">${t('전신', 'Body')}</option><option value="journal">${t('기록', 'Journal')}</option></select></label>
        ${button('load', t('모델 열기', 'Load model'), 'cloud')}
        <input id="dx-file" type="file" hidden accept=".json,application/json" aria-label="${t('학습한 모델 파일', 'Trained JSON model')}">
      </div>
      <div id="dx-intro"><span id="dx-policy"></span>${button('guide', t('직접 학습', 'Train locally'), 'edit')}</div>
      <div id="dx-training" hidden>
        <p>${t('저장소에서 아래 명령으로 예제를 학습하세요. 내 기록을 쓸 때는 fit 다음에 CSV 경로를 바꿉니다.', 'Run from the repository. For your own records replace the input CSV after fit.')}</p>
        <pre tabindex="0">python -m pip install -e '.[dynamics]'
python -m human_worldmodel.learning.dynamics_training sample demo.hwm-streams.csv
python -m human_worldmodel.learning.dynamics_training fit demo.hwm-streams.csv demo.hwm-dynamics.json --report demo.hwm-report.json</pre>
        <p>${t('학습한 .hwm-dynamics.json을 엽니다. 내 파일은 이 창의 메모리에서만 사용합니다. 가중치와 비교 CSV도 비공개로 관리하세요.', 'Open the .hwm-dynamics.json result. Imported weights stay in memory in this dialog. Keep weights and forecast CSV private.')}</p>
        <div class="dx-tools">${button('example', t('합성 모델 받기', 'Get example model'), 'cloud')}${button('restore', t('내 파일 해제', 'Clear local file'), 'reset')}${button('data', t('합성 CSV 받기', 'Get example CSV'), 'cloud')}</div>
        <details><summary>${t('학습 CSV 형식', 'Training CSV format')}</summary>
        <p>${t('5분 간격입니다. 첫 두 열은 숫자로 바꾼 사람과 세션 번호, minute은 각 구간의 시작 분(0~1435)입니다. 센서값은 구간 끝에 관측합니다. 식사 시작 때 총 g을 한 번만 씁니다. 운동은 각 구간에서 차지하는 비율(0~1)입니다. 빈칸과 0은 다릅니다.', 'Use one row per 5 min. Start with numeric participant and session codes, then minute at the left edge (0–1435). Measure sensors by bin end. Enter total grams only at meal onset and motion fractions between 0 and 1. Blanks mean unknown.')}</p>
        <pre tabindex="0">${S.DynamicsExample.csv.split('\n').slice(0, 2).join('\n')}</pre>
        <p>${t('합성 CSV를 받았다면 sample 줄은 생략하고 fit 출력은 새 이름으로 저장하세요. 자세한 형식은 저장소 docs/67-dynamics.md에 있습니다.', 'Skip the sample command if you downloaded the CSV. Use a new filename for fit. See docs/67-dynamics.md in the repository.')}</p></details>
        <output id="dx-hash"></output>
      </div>
      <div id="dx-notice" role="status" hidden></div>
    </section>`;
  }
  function detail(t) {
    return `<section id="dx-detail" hidden>
      <div class="dx-head"><b>${t('활동 입력', 'Activity inputs')}</b><span id="dx-totals"></span>${button('save', 'CSV', 'cloud')}</div>
      <div id="dx-strips"></div>
      <p id="dx-now"></p>
      <p id="dx-peak"></p>
      <details id="dx-study"><summary>${t('입력 시각이 틀리면 얼마나 달라질까?', 'What if the timing is wrong?')}</summary>
      <p>${t('브르노 56명 978시간과 스페인 25명 2,766시간에서, 맥박 예측에 활동 시차 보정을 더한 실험입니다. 이 보정은 이 화면의 예측에는 적용하지 않습니다.', 'Experimental pulse correction across 978 hours in 56 people in Brno and 2,766 hours in 25 in Spain. Neither forecast here uses this correction.')}</p>
      <div class="dx-study-grid">
       <span>${t('보정 전 → 후', 'Before → after')}</span><b>${t('기록된 시각', 'As recorded')}</b><b>${t('10분 오차', '10 min late')}</b>
       <span>${t('브르노', 'Brno')}</span><span>19.14 → 18.08</span><span>20.40 → 20.25</span>
       <span>HUPA</span><span>10.17 → 10.01</span><span>11.17 → 11.53</span>
      </div>
      <p>${t('단위는 평균 절대오차(bpm)입니다. 스페인에서는 입력을 10분 미루자 25명 중 23명에게 보정이 불리해졌습니다. 브르노의 추가 452시간에서는 시각이 맞아도 보정 후 평균 오차가 커졌습니다. 실제 운동 시각을 바꾼 시험은 아닙니다.', 'Pulse MAE in bpm. With a 10-minute input error, correction hurt 23 of 25 in Spain. Even with correct times it raised mean error in the 452 additional Brno hours. These retrospective tests kept observed pulse fixed.')}</p>
      <p>BUT CGM · 10.13026/hv8f-3w60<br>HUPA-UCM · 10.17632/3hbcscwz44.1<br>tools/evidence/MOTION_ADAPTER.md</p>
      </details>
    </section>`;
  }
  function create(root, l, session, ui, signal) {
    const { t, eventName } = l;
    const $ = (k) => root.querySelector('#dx-' + k),
      btn = (k) => root.querySelector('[data-dx="' + k + '"]');
    const set = (k, value) => {
      if ($(k).textContent !== value) $(k).textContent = value;
    };
    const opt = (k, v) => ($(k).value = v);
    const unit = t('분', ' min');
    let current = null,
      provided = null,
      cached = null,
      physical = null,
      ticket = 0,
      last = null,
      enabled = false;
    const active = () => !!provided;
    const isJournal = () => $('input').value === 'journal' && !!session.review();
    const source = () => (session.review() && isJournal() ? session.review() : session.view());
    const showing = () => enabled;
    opt('mode', 'delay10');
    btn('guide').setAttribute('aria-expanded', 'false');
    btn('guide').setAttribute('aria-controls', 'dx-training');
    const host = root.querySelector('#ic-body');
    host
      .querySelector('.ic-scene')
      .insertAdjacentHTML(
        'beforeend',
        `<div id="dx-twins" hidden>${['a', 'b'].map((k) => `<div><b>${k.toUpperCase()}</b><span id="dx-pose-${k}"></span></div>`).join('')}</div>`,
      );
    host.querySelector('.ic-stats').insertAdjacentHTML(
      'beforeend',
      `<div id="dx-physical" hidden>
      <div class="dx-sensors"><span>${t('센서 예측', 'Sensor forecast')}</span><b>A</b><b>B</b>
      <span>CGM · mg/dL</span><strong id="dx-glucose-a"></strong><strong id="dx-glucose-b"></strong>
      <span>${t('맥박', 'Pulse')} · bpm</span><strong id="dx-pulse-a"></strong><strong id="dx-pulse-b"></strong></div>
      <button type="button" data-dx="physical" aria-expanded="false" aria-controls="dx-more">${t('전신 수치와 계산 근거', 'Body values and source')}</button>
      <div id="dx-more"><div class="dx-sensors"><span>${t('전신 모의', 'Body simulation')}</span><b>A</b><b>B</b>
      <span>${t('심박', 'Heart rate')} · bpm</span><strong id="dx-heart-a"></strong><strong id="dx-heart-b"></strong>
      <span>${t('위 잔량', 'Stomach')} · g</span><strong id="dx-food-a"></strong><strong id="dx-food-b"></strong>
      <span>${t('방광', 'Bladder')} · mL</span><strong id="dx-bladder-a"></strong><strong id="dx-bladder-b"></strong>
      <span>${t('방광 내 요당', 'Urine glucose')} · mg/dL</span><strong id="dx-sugar-a"></strong><strong id="dx-sugar-b"></strong></div>
      <p>${t('장기와 자세는 행동 일정으로 모의합니다. 센서 예측값은 장기에 다시 입력하지 않습니다.', 'Organ and pose simulations use the schedule. Sensor forecasts do not feed back into organs.')}</p></div></div>`,
    );
    root
      .querySelector('#tl-journal')
      .insertAdjacentHTML(
        'afterend',
        `<aside id="dx-history" hidden><h4>${t('현재 기록', 'Current journal')}</h4><p id="dx-scope"></p><div id="dx-recent"></div><p>${t('입력한 센서 기록만 사용합니다. 기록 탭에서 측정과 행동을 수정할 수 있습니다. 이 비교는 채점 목록에 추가되지 않습니다.', 'Uses your existing journal. Edit its measurements and actions on the Journal tab. These projections are never scored as issued forecasts.')}</p></aside>`,
      );
    function note(message = '') {
      $('notice').hidden = !message;
      set('notice', message);
    }
    function show(on) {
      enabled = on;
      root.classList.toggle('dx-open', on);
      $('setup').hidden = !on;
      $('history').hidden = !on || !isJournal();
      $('detail').hidden = !on;
      if (!on) {
        $('twins').hidden = $('physical').hidden = true;
        current = null;
        ++ticket;
      }
    }
    function summary(stream) {
      const rows = [];
      for (let d = stream.time; d > 0 && rows.length < 8; d -= 5) {
        const pair = stream.readings(d);
        if (pair)
          rows.push(
            `<div><time>${l.at(stream.start, d)}</time><span>${pair[0]?.toFixed(1) ?? '—'}</span><span>${pair[1]?.toFixed(1) ?? '—'}</span></div>`,
          );
      }
      set(
        'scope',
        stream.simulatedThrough
          ? t('이력에 가상 값 포함', 'Includes simulated readings')
          : t('출처 미검증 · 로컬', 'Local · source unverified'),
      );
      $('recent').innerHTML =
        `<div><span>${t('시각', 'Time')}</span><span>CGM</span><span>bpm</span></div>` + rows.join('');
    }
    function makePair(s, minutes, policy) {
      if (
        physical &&
        physical.run === s.run &&
        physical.policy === policy &&
        physical.minutes === minutes &&
        physical.at === s.at
      )
        return physical.partner;
      const twin = C.shifted(s.run, s.at, minutes, policy);
      const ledgers = [s.run, twin].map((r) => S.Pathway.ledger(r).series);
      const partner = {
        run: twin,
        frame(j, a, b) {
          for (const [k, state, run, i] of [
            ['a', a, s.run, 0],
            ['b', b, twin, 1],
          ]) {
            const { exercise, feed, seated } = state.row;
            const name = exercise
              ? eventName(exercise.kind)
              : feed
                ? eventName(feed.event.kind)
                : seated
                  ? t('앉기', 'Seated')
                  : t('휴식', 'Rest');
            const series = ledgers[i];
            const glucose = series.bladder[j];
            set('pose-' + k, name);
            $('pose-' + k).dataset.kind = exercise?.kind || feed?.event.kind || 'rest';
            set('heart-' + k, run.data.hr[j].toFixed(1));
            set('food-' + k, series.stomach[j].toFixed(1));
            set('bladder-' + k, series.volume[j].toFixed(0));
            set('sugar-' + k, series.volume[j] <= 0 || glucose == null ? '—' : glucose.toFixed(2));
          }
        },
      };
      physical = { run: s.run, policy, minutes, at: s.at, partner };
      return partner;
    }
    function selectOrigin(journal) {
      opt('input', journal && session.review() ? 'journal' : 'scene');
    }
    function info() {
      const local = active();
      const label = modelLabel(t, provided);
      $('weight').options[1].textContent = local ? label : t('합성 예제', 'Synthetic');
      btn('restore').hidden = !local;
      btn('load').textContent = local ? t('파일 교체', 'Replace file') : t('모델 열기', 'Load model');
      set('hash', 'SHA-256 · ' + (provided?.pin || S.DynamicsExample.pin));
    }
    function notices() {
      if (provided)
        return provided.source === 'synthetic'
          ? t('가상 학습 파일', 'Synthetic training file')
          : t('로컬 가중치 · 출처 미검증', 'Local weights · unverified');
      return t('가상 12명 중 9명 학습 · 3명 평가', 'Trained on 9 synthetic people · 3 held out');
    }
    function explain(policy, local) {
      if (policy === 'models') return t('같은 식사와 동작 · ', 'Same meals and motion · ') + notices();
      const body = {
        delay10: t(
          'B는 이후 운동만 10분 늦춥니다. 끝을 넘어간 분량은 자릅니다.',
          'B delays future motion by 10 min and trims the end.',
        ),
        reverse: t(
          'B는 이후 활동의 5분 구간 순서만 뒤집습니다.',
          'B reverses the order of the future five-minute activity bins.',
        ),
        withheld: t(
          '동작은 같습니다. B의 센서 모델에만 미래 활동 기록을 숨깁니다.',
          'Motion stays the same. Only B’s sensor model loses the activity log.',
        ),
      }[policy];
      return local ? body + ' ' + notices() : body;
    }
    const names = [
      t('걷기', 'Walk'),
      t('달리기', 'Run'),
      t('자전거', 'Cycle'),
      t('근력', 'Strength'),
      t('기타', 'Other'),
      t('수면', 'Sleep'),
    ];
    const caption = (row) =>
      row == null
        ? t('기록 없음', 'No log')
        : row
            .map((v, i) => (v ? names[i] + ' ' + Number((v * 5).toFixed(2)) + unit : ''))
            .filter(Boolean)
            .join(' + ') || t('휴식', 'Rest');
    function strips(v, key) {
      const { a, b, policy, minutes } = v.pair;
      const rows = C.motionRows(v.stream, policy, minutes);
      const total = (r) =>
        r[0] == null
          ? '—'
          : Number((r.reduce((acc, bin) => acc + bin.slice(0, 5).reduce((x, y) => x + y, 0), 0) * 5).toFixed(2)) +
            unit;
      set('totals', `A ${total(rows[0])}  ·  B ${total(rows[1])}`);
      $('strips').innerHTML = rows
        .map(
          (r, k) =>
            `<div><b>${k ? 'B' : 'A'}</b>${r
              .map((bin, j) => {
                const amount = bin ? Math.max(...bin) : 0;
                const title = (k ? 'B' : 'A') + ' +' + (j + 1) * 5 + unit + ' · ' + caption(bin);
                return `<button type="button" class="${bin == null ? 'missing' : amount ? 'active' : ''}" aria-label="${title}" title="${title}" data-dx-seek="${5 * (j + 1)}" style="--fill:${(amount * 100).toFixed(2)}%"></button>`;
              })
              .join('')}</div>`,
        )
        .join('');
      const delta = a.points.map((z, i) => Math.abs(z[key] - b.points[i][key]));
      const largest = Math.max(...delta),
        at = (delta.indexOf(largest) + 1) * 5;
      const same = rows[0].every((z, i) => z?.every((v, j) => v === rows[1][i]?.[j]));
      set(
        'peak',
        largest < 0.005
          ? t('표시 정밀도에서 차이가 없습니다.', 'No difference at the displayed precision.')
          : t('최대 절대 차이 ', 'Largest gap ') +
              largest.toFixed(2) +
              (key === 'pulse' ? ' bpm' : ' mg/dL') +
              ' · +' +
              at +
              unit,
      );
      if (same && policy !== 'models')
        set(
          'peak',
          $('peak').textContent +
            ' ' +
            t(
              '현재·운동 시각을 바꾸면 다른 활동 입력을 만들 수 있습니다.',
              'Change the issue or activity time to get different inputs.',
            ),
        );
      return rows;
    }
    function draw(s, key) {
      const v = source();
      info();
      const stream = v.stream;
      $('input-label').hidden = !session.review();
      const policy = $('mode').value,
        useLocal = $('weight').value === 'local';
      $('weight-label').hidden = policy === 'models';
      $('twins').hidden = $('physical').hidden = true;
      $('detail').hidden = btn('save').disabled = true;
      current = null;
      set('policy', explain(policy, useLocal));
      if (isJournal()) summary(stream);
      if (!stream || !v.a) return v;
      const minutes = Math.min(Number($('span').value), S.Timeline.limit - stream.time);
      if ((policy === 'models' || useLocal) && !provided && !example) {
        prepare();
        return { ...v, a: null, b: null };
      }
      const model = provided || example;
      if (
        !cached ||
        cached.stream !== stream ||
        cached.policy !== policy ||
        cached.minutes !== minutes ||
        cached.model !== model ||
        cached.useLocal !== useLocal
      ) {
        const pair = C.compare(stream, model, policy, minutes, useLocal);
        cached = { stream, model, policy, useLocal, minutes, pair };
      }
      const pair = cached.pair;
      let partner = null;
      if (!isJournal() && s.at + minutes <= s.run.n) {
        try {
          partner = makePair(s, minutes, policy);
        } catch (e) {
          if (!(e instanceof RangeError)) throw e;
        }
      }
      if (!isJournal() && !partner)
        set(
          'policy',
          $('policy').textContent +
            ' ' +
            t(
              '일정 수 또는 하루 범위를 넘어 전신은 A만 표시합니다.',
              'Body A only. Comparison exceeds event or day limits.',
            ),
        );
      $('twins').hidden = $('physical').hidden = !partner;
      $('detail').hidden = btn('save').disabled = false;
      const labels =
        policy === 'models'
          ? [t('공개', 'Public'), modelLabel(t, model)]
          : [
              t('계획', 'Plan'),
              {
                delay10: t('10분 지연', '10 min late'),
                reverse: t('반전', 'Reversed'),
                withheld: t('기록 숨김', 'No log'),
              }[policy],
            ];
      const result = {
        ...v,
        selected: null,
        a: pair.a,
        b: pair.b,
        pair,
        partner,
        labels,
        span: minutes <= 60 ? 60 : 120,
      };
      current = result;
      result.bins = strips(result, key);
      last = null;
      return result;
    }
    function cursor(offset) {
      if (!enabled || !current || last === offset) return;
      last = offset;
      const when = offset / 5 - 1;
      for (const [index, k] of ['a', 'b'].entries()) {
        const p = current[k].points[when];
        for (const name of ['glucose', 'pulse']) {
          const value = p?.[name] ?? (offset <= 0 ? S.TimelinePlot.history(current, offset, name) : null);
          set(name + '-' + k, value == null ? '—' : value.toFixed(1));
        }
        const row = $('strips').children[index];
        row.querySelector('[aria-current]')?.removeAttribute('aria-current');
        if (when >= 0) row.children[when + 1]?.setAttribute('aria-current', 'true');
      }
      if (offset > 0) {
        const [a, b] = current.bins;
        set('now', `+${offset - 5}–${offset}${unit}   ·   A ${caption(a[when])}   ·   B ${caption(b[when])}`);
      } else set('now', t('지금까지의 이력은 같습니다.', 'Shared history up to now.'));
    }
    let example = null;
    async function readModel(file) {
      const id = ++ticket;
      note(t('가중치 검사 중…', 'Checking weights…'));
      try {
        if (file && file.size > Step.limit) throw new RangeError('dynamics_model');
        const text = file
          ? new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
          : S.DynamicsExample.weights;
        const model = await Step.load(text);
        if (id !== ticket || signal.aborted || !enabled) return;
        if (file) {
          provided = model;
          opt('mode', 'models');
          opt('weight', 'local');
          note(notices() + ' · ' + model.pin.slice(0, 12));
        } else {
          if (model.pin !== S.DynamicsExample.pin) throw new RangeError('dynamics_model');
          example = model;
          note();
        }
        ui.redraw();
      } catch (err) {
        if (id !== ticket || signal.aborted || !enabled) return;
        if (!file) {
          opt('mode', 'delay10');
          opt('weight', 'public');
          ui.redraw();
        }
        note(
          err.message === 'dynamics_context'
            ? t(
                '모델을 확인하려면 HTTPS나 localhost에서 여세요.',
                'Open with HTTPS or localhost to check a model.',
              )
            : t(
                '모델을 열지 못했습니다. 학습 도구가 만든 1 MiB 이하의 .hwm-dynamics.json 파일을 선택하세요.',
                'Cannot open model. Choose a .hwm-dynamics.json file up to 1 MiB from the trainer.',
              ),
        );
      }
    }
    function prepare() {
      readModel(null);
    }
    function command(k) {
      if (k === 'physical') {
        const b = btn('physical');
        b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'));
      } else if (k === 'guide') {
        $('training').hidden = !$('training').hidden;
        btn(k).setAttribute('aria-expanded', String(!$('training').hidden));
      } else if (k === 'load') $('file').click();
      else if (k === 'data')
        ui.save(new Blob([S.DynamicsExample.csv], { type: 'text/csv;charset=utf-8' }), 'demo.hwm-streams.csv');
      else if (k === 'example')
        ui.save(new Blob([S.DynamicsExample.weights], { type: 'application/json' }), 'demo.hwm-dynamics.json');
      else if (k === 'save' && current)
        ui.save(new Blob([C.csv(current)], { type: 'text/csv;charset=utf-8' }), 'local.hwm-comparison.csv');
      else if (k === 'restore') {
        ++ticket;
        provided = cached = current = null;
        note();
        ui.redraw();
      }
    }
    root.addEventListener(
      'click',
      (e) => {
        if (!enabled) return;
        const el = e.target.closest('[data-dx],[data-dx-seek]');
        if (!el || el.disabled) return;
        ui.stop();
        if (el.dataset.dxSeek) ui.seek(Number(el.dataset.dxSeek));
        else command(el.dataset.dx);
      },
      { signal },
    );
    root.addEventListener(
      'change',
      (e) => {
        if (!enabled || !e.target.id.startsWith('dx-')) return;
        ui.stop();
        if (e.target === $('file')) {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) readModel(file);
          return;
        }
        ++ticket;
        note();
        ui.redraw();
      },
      { signal },
    );
    signal.addEventListener(
      'abort',
      () => {
        ++ticket;
        provided = example = physical = cached = current = null;
      },
      { once: true },
    );
    return Object.freeze({ show, draw, cursor, selectOrigin, isJournal, showing });
  }
  S.TimelineModels = Object.freeze({ create, markup, detail });
})(globalThis.HWMStudio);
