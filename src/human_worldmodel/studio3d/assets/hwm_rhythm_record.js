/* Only sequential, local numeric CSV. The plotting and score functions
 * get the optional aligned belt after producing the control forecast. */
(function (S) {
  'use strict';
  const G = S.RhythmSync,
    V = S.RhythmView,
    { b } = V,
    { drift } = S.RhythmData.study;
  const keys = ['current', 'trailing', 'fitted', 'arbitrary', 'rate', 'fresh'];
  const pct = (v) => (100 * v).toFixed(2) + '%';
  const labels = (t) => ({
    current: t('최근 3초', 'Last 3 s'),
    trailing: t('직전 30초', 'Last 30 s'),
    fitted: t('학습한 걸음 수', 'Learned cadence'),
    arbitrary: t('임의 시작', 'Synthetic start'),
    rate: t('걸음 수 갱신', 'Refresh cadence'),
    fresh: t('신호까지 갱신', 'Refresh both'),
  });
  function description(t) {
    return {
      arbitrary: t(
        '그래픽 기본값처럼 가슴이 가장 내려간 시점에서 출발합니다.',
        'Begin at minimum chest expansion, as in the default animation.',
      ),
      current: t(
        '현재 신호에서 출발해 최근 3초의 걸음 수 중앙값을 유지합니다.',
        'From the current cue, hold median cadence over the last 3 seconds.',
      ),
      trailing: t(
        '현재 신호에서 출발해 직전 30초의 평균 걸음 수를 유지합니다.',
        'From the current cue, hold mean cadence over the last 30 seconds.',
      ),
      fitted: t(
        '이전 자유 보행과 최근 걸음 수를 함께 써서 24초간의 걸음 수를 예측합니다.',
        'Forecast cadence for 24 seconds from unpaced and recent walking.',
      ),
      rate: t(
        '처음 위상은 유지하고 2초마다 직전 3초의 걸음 수만 다시 읽습니다.',
        'Keep the projected phase. Read recent cadence every 2 seconds.',
      ),
      fresh: t(
        '2초마다 걸음 수와 안내 신호의 위상을 모두 다시 읽습니다.',
        'Measure cadence and cue phase again every 2 seconds.',
      ),
    };
  }
  function matrix(t, methods, spans, get) {
    const view = (
      columns,
    ) => `<div class="rh-table"><table><thead><tr><th scope="col">${t('경과', 'Time')}</th>${columns.map((k) => `<th scope="col">${labels(t)[k]}</th>`).join('')}</tr></thead>
      <tbody>${spans.map(([a, z]) => `<tr><td>${a}–${z} s</td>${columns.map((k) => `<td>${pct(get(k, a, z))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    if (methods.length <= 3) return view(methods);
    return `<div class="rh-matrix">${view(methods)}<div>${view(methods.slice(0, 3))}${view(methods.slice(3))}</div></div>`;
  }
  function study(t) {
    const { blocks, last, n } = drift;
    const display = ['arbitrary', 'current', 'trailing', 'fitted', 'rate', 'fresh'];
    return `<div class="rh-study">
    <div class="rh-line"><h3>${t('시작 위치를 알면 얼마나 달라질까', 'How much does the starting phase matter?')}</h3>
    ${b('check-local', t('내 신호 비교', 'Check local cues'), 'pulse')}</div>
    <p>${t('14명에게서 얻은 24초 구간', '24-second sequences in 14 people')} · ${n} · ${t('가슴 벨트의 0.5초 변화 방향 일치율', 'Agreement with the direction of each half-second belt change')}</p>
    ${matrix(
      t,
      display,
      blocks.map((r) => r.span.split('-')),
      (k, a, z) => blocks.find((r) => r.span === a + '-' + z).direction[k],
    )}
    <p>${t('‘갱신’은 2초마다 다시 예측합니다. 나머지는 처음 한 번만 예측합니다. 뒤쪽 20–24초에서 위상과 걸음 수를 모두 갱신하면 최근 3초 값으로 시작해 그대로 둔 경우보다', 'Only the refresh methods renew every 2 s. For seconds 20–24, updating both signals improved agreement over the initial three-second estimate by')}
     <b>+${(100 * last.change).toFixed(3)}%p</b> (95% ${last.ci.map((v) => (100 * v).toFixed(2)).join('–')}%p)${t(' 높았습니다.', '.')}</p>
    <p>${t('매번 해당 사람과 지시를 학습에서 제외했습니다. 같은 보행 중에 지시를 바꾼 경우는 실험하지 않았습니다.', 'The person and cue condition were withheld together. Changes within a walk were not tested.')}</p></div>`;
  }
  function intro(t) {
    const result = drift.blocks.at(-1).direction;
    return `<div class="rh-text">
    <div class="rh-line"><h3>${t('안내 신호에서 24초 앞까지', 'Look 24 seconds ahead')}</h3>${b('forget', t('기록 지우기', 'Clear records'), 'remove', 'disabled')}</div>
    <p>${t('걸음에 맞춰 호흡을 안내하는 장치의 기록으로 시작합니다. 가슴 벨트는 채점할 때만 씁니다.', 'Start from a breathing cue device synced to walking. An optional chest belt is used only for scoring.')}</p>
    <form id="rh-sync" autocomplete="off">
    <label class="rh-consent"><input id="rh-consent" type="checkbox"> ${t('식별 정보가 없고 같은 시각부터 기록한 자료입니다.', 'My files are de-identified and start at the same instant.')}</label>
    <div class="rh-csv-row">
     <label>${t('안내 신호', 'Cue signal')} · 100 Hz<input id="rh-control" type="file" accept=".csv,text/csv" disabled><small id="rh-hz"></small></label>
     <label>${t('가슴 벨트', 'Chest belt')} · 400 Hz · ${t('선택', 'Optional')}<input id="rh-belt" type="file" accept=".csv,text/csv" disabled><small id="rh-trace"></small></label>
    </div>
    <details><summary>${t('CSV 형식과 보관 방식', 'CSV format and privacy')}</summary>
     <p>${t('0초부터 매 표본을 순서대로 기록합니다. 30–600초, 파일당 24 MB 미만입니다.', 'Use consecutive samples from 0 s, 30–600 seconds and under 24 MB each.')}</p>
     <code>${G.headers.control[0]}</code><code>${G.headers.belt[0]}</code>
     <p>${t('양발을 합한 초당 걸음 수와 소리 장치가 낸 부호 있는 제어 파형을 넣으세요. AGH 원본 열도 지원합니다. 두 파일에 절대 시각, 이름, 메모를 넣지 마세요. 이 창에서만 계산합니다.', 'Use steps per second for both feet together and a signed cue waveform from the controller. Original AGH columns also work. Omit dates, names and notes. Calculations stay in this dialog.')}</p>
     <p>${t('안내 파일은 예측 시각까지만 있어도 됩니다. 벨트를 채점하려면 24초 뒤까지 필요합니다.', 'Guidance can end at issue time. Scoring requires belt samples through 24 seconds later.')}</p>
    </details>
    <div class="rh-csv-row rh-inputs">
     <label>${t('예측 시작', 'Issue time')} · s<input id="rh-issue" type="number" value="120" min="30" step="0.1" max="600" required></label>
     <label>${t('한 호흡당 걸음 수', 'Steps per breath')}<input id="rh-assigned" type="number" value="5" min="3" max="8" step="0.1" required></label>
     <label>${t('자유 보행', 'Unpaced')} · ${V.units(t).cadence}<input id="rh-unpaced" type="number" min="60" max="150" step="any" placeholder="${t('선택', 'Optional')}"></label>
    </div>
    <div class="rh-line"><small id="rh-stat" role="status">${t('시작하려면 안내 파일을 선택하세요.', 'Choose a cue file to begin.')}</small><button type="submit" class="rh-primary" id="rh-run" disabled>${t('24초 예측', 'Forecast 24 s')}</button></div>
    </form>
    <div id="rh-forecasts" hidden></div>
    <div id="rh-motivation">
     <div class="rh-line"><h3>${t('공개 보행 기록에서', 'In the public walking study')}</h3>${b('see-study', t('연구 결과', 'Evidence'), 'chart')}</div>
     <p>${t('가슴 벨트의 변화 방향이 0.5초마다 얼마나 일치했는지 비교했습니다.', 'We compared the direction of chest belt changes every half second.')}</p>
     <div class="rh-scores">${['arbitrary', 'current', 'rate'].map((k) => `<div>${labels(t)[k]}<b>${pct(result[k])}</b></div>`).join('')}</div>
     <p>${t('14명 · 420개 구간 · 각 사람과 같은 보행 조건을 함께 제외한 평가. 개인의 폐활량이나 공기 흐름을 측정한 결과가 아닙니다.', '14 people · 420 sequences · both participant and cue held out. Lung capacity and airflow are unmeasured.')}</p>
    </div>
   </div>`;
  }

  function chart(t, p, y, boundary) {
    const span = Math.ceil(Math.max(1.5, ...[...p.trace.flat(), ...(y ?? [])].map(Math.abs)) * 1.08 * 5) / 5;
    const xx = (j) => j * 12 + 7,
      yy = (v) => +(83 - (v * 74) / span).toFixed(3);
    // Keep the path in signal coordinates, even when fitting a larger measured excursion.
    const val = (i, v) => xx(i) + ',' + v;
    const convert = `transform="translate(0 83) scale(1 ${-74 / span})" vector-effect="non-scaling-stroke"`;
    const pred = p.trace.map(([a, b], i) => 'M' + val(i, a) + 'L' + val(i + 1, b)).join(' ');
    const obs = y ? y.map((v, i) => (i ? 'L' : 'M') + val(i, v)).join(' ') : '';
    const scale = Array.from({ length: 7 }, (_, j) => j * 4);
    const label = !y
      ? t('예측한 가슴 벨트 상대 위치', 'Forecast relative belt position')
      : t(
          '가슴 벨트의 상대 위치. 푸른 실선은 예측, 주황 점선은 측정입니다.',
          'Relative chest position. Solid forecast, dashed observation.',
        );
    return `<div class="rh-line rh-legend"><span>${t('예측', 'Forecast')}</span>${y ? `<span>${t('가슴 벨트', 'Belt')}</span>` : ''}<small>±${span.toFixed(2)} · ${t('표준편차', 'SD')}</small></div>
  <svg class="rh-forecast" viewBox="0 0 590 166" role="img" aria-label="${label}">
  <path d="M7 83H583 ${scale.map((k) => 'M' + xx(k * 2) + ' 4V162').join(' ')}" stroke="#304d5d"/>
  <path d="${pred}" ${convert} fill="none" stroke="var(--rh-mint)" stroke-width="2.3" stroke-linecap="round"/>
  ${obs ? `<path d="${obs}" ${convert} fill="none" stroke="var(--rh-peach)" stroke-width="2.1" stroke-dasharray="4 4"/>` : ''}
  ${boundary ? p.trace.map(([a], j) => (j % 4 ? '' : `<circle cx="${xx(j)}" cy="${yy(a)}" r="3" fill="var(--rh-mint)"/>`)).join('') : ''}
  </svg><div class="rh-line rh-x">${scale.map((k) => `<span>+${k} s</span>`).join('')}</div>`;
  }
  function formatOutputs(t, predictions, y, at, selected) {
    const p = predictions[selected];
    const name = labels(t);
    const rolling = (k) => k === 'fresh' || k === 'rate';
    const available = !rolling(selected) && p.cadence >= 60 && p.cadence <= 150;
    const methods = keys.filter((k) => predictions[k]);
    const windows = drift.blocks.map((r) => r.span.split('-').map(Number));
    const score = (k, a = 0, z = 24) => G.compare(predictions[k], y, a, z);
    return `<div class="rh-line"><h3 tabindex="-1" id="rh-start">${at}–${+(at + 24).toFixed(1)} s · ${name[selected]}</h3>
    ${available ? b('follow', t('이 시점에서 3D 시작', 'Start 3D here'), 'walk', '', 'rh-primary') : ''}</div>
    <p>${description(t)[selected]} ${available ? t('폐의 움직임만 안내 리듬과 맞춥니다. 실제 발의 위치나 공기량은 알 수 없습니다.', 'Align lung motion to the cue. Foot position and air volume are unknown.') : rolling(selected) ? t('점은 2초마다 새로운 예측을 발행한 시점입니다.', 'Dots mark predictions issued every 2 seconds.') : t('3D 표시는 분당 60–150걸음에서 지원합니다.', '3D supports 60–150 steps per minute.')}</p>
    ${chart(t, p, y, rolling(selected))}
    <div class="rh-methods"><div class="rh-columns"><span>${t('입력 조건', 'Method')}</span><span>${V.units(t).cadence}</span>${y ? `<span>${t('방향 일치', 'Direction')}</span><span>${t('평균 오차', 'MAE')} · SD</span>` : ''}</div>
     ${methods.map((k) => `<button type="button" class="rh-columns" data-path="${k}" aria-pressed="${k === selected}"><span>${name[k]}</span><span>${rolling(k) ? t('2초마다', 'Every 2 s') : predictions[k].cadence.toFixed(2)}</span>${y ? `<span>${pct(score(k).agreement)}</span><span>${score(k).mae.toFixed(3)}</span>` : ''}</button>`).join('')}
    </div>
    ${
      y
        ? `<p>${t('0.5초 간격 48개 변화 중 방향이 같은 비율과 위치의 평균 절대 오차입니다. 표준편차는 시작 직전 30초 기준입니다.', 'Agreement over 48 half-second changes and mean absolute error in SD of the previous 30 seconds.')}</p>
    <details><summary>${t('구간별 비교와 수치', 'Scores by interval and numeric samples')}</summary>
    ${matrix(t, methods, windows, (k, a, z) => score(k, a, z).agreement)}
    <div class="rh-table" tabindex="0"><table><thead><tr><th>s</th><th>${name[selected]}</th><th>${t('측정', 'Belt')}</th></tr></thead>
    <tbody>${p.trace.map(([a, z], j) => `<tr><td>${j / 2}–${(j + 1) / 2}</td><td>${a.toFixed(3)} → ${z.toFixed(3)}</td><td>${y[j].toFixed(3)} → ${y[j + 1].toFixed(3)}</td></tr>`).join('')}</tbody></table></div></details>`
        : `<p>${t('채점 가능한 가슴 벨트 기록이 없습니다.', 'No aligned belt available to score.')}</p>`
    }
    <p>${t('14명 전체로 맞춘 공통 계수입니다. 원래 학습에 사용한 파일의 결과를 독립적인 검증에 쓸 수 없습니다.', 'The shared model was fit to all 14 participants. Their original files are unsuitable for independent validation.')}</p>`;
  }

  function create(parent, t, signal, apply, reset) {
    parent.innerHTML = intro(t);
    const el = (k) => parent.querySelector('#rh-' + k);
    const on = (e, k, fn) => e.addEventListener(k, fn, { signal });
    const form = el('sync'),
      area = el('forecasts'),
      status = el('stat'),
      forget = parent.querySelector('[data-rh="forget"]');
    let log,
      belt,
      paths,
      outcomes,
      at,
      steps,
      selected,
      ticket = 0;
    const advice = {
      header: t('첫 줄의 열 이름과 각 행의 열 수를 확인하세요.', 'Check column names.'),
      time: t('기록 시작, 표본 간격과 예측 시각을 확인하세요.', 'Check sample rate, start time and issue time.'),
      number: t('숫자와 상태 열의 값을 확인하세요.', 'Check numbers and status flags.'),
      file: t(
        '파일을 읽지 못했습니다. 압축을 풀고 24 MB 미만인지 확인하세요.',
        'Use an uncompressed numeric CSV under 24 MB.',
      ),
      size: t('30–600초 분량을 선택하세요.', 'Select 30 to 600 seconds.'),
      belt: t(
        '가슴 벨트가 일정하거나 24초가 부족해 채점을 생략합니다.',
        'The belt is flat or too short for scoring.',
      ),
      steps: t('호흡당 3–8걸음을 입력하세요.', 'Use 3–8 steps per breath.'),
      missing: t(
        '직전 걸음 수나 안내가 불완전합니다. 다른 시각을 선택하세요.',
        'Insufficient active guidance or step rate. Try a different issue time.',
      ),
      phase: t('안내 신호의 위상을 읽을 수 없습니다.', 'The cue phase is unavailable.'),
      fitted: t(
        '걸음 수 학습식은 120·144·168·192·216초에서만 지원합니다.',
        'The learned option requires 120, 144, 168, 192 or 216 s.',
      ),
      free: t('자유 보행은 분당 60–150걸음입니다.', 'Use 60–150 steps per minute for unpaced walking.'),
    };
    function tell(value, warning = false) {
      status.textContent = value;
      status.classList.toggle('rh-warn', warning);
    }
    function invalidate() {
      paths = outcomes = null;
      area.replaceChildren();
      area.hidden = true;
      el('motivation').hidden = false;
      reset();
    }
    function permit() {
      const yes = el('consent').checked;
      el('control').disabled = el('belt').disabled = forget.disabled = !yes;
      el('run').disabled = !yes || !log;
    }
    function clear() {
      ticket++;
      form.reset();
      log = belt = null;
      el('hz').textContent = el('trace').textContent = '';
      el('issue').max = G.maxSeconds;
      invalidate();
      permit();
      tell(t('기록을 지웠습니다.', 'Records cleared.'));
    }
    function draw() {
      area.innerHTML = formatOutputs(t, paths, outcomes, at, selected);
      area.hidden = false;
      el('motivation').hidden = true;
    }
    function run(e) {
      e.preventDefault();
      if (!log || !el('consent').checked) return;
      invalidate();
      at = el('issue').valueAsNumber;
      steps = el('assigned').valueAsNumber;
      const free = el('unpaced').value === '' ? null : el('unpaced').valueAsNumber;
      const notes = [];
      try {
        paths = G.predict(log, steps, at, free);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        tell(advice[error.message], true);
        return;
      }
      try {
        Object.assign(paths, G.updates(log, steps, at));
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
      }
      if (!paths.fresh)
        notes.push(t('안내 기록이 충분한 구간만 비교합니다.', 'Showing only methods with complete inputs.'));
      if (belt) {
        try {
          outcomes = G.observed(belt, at);
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
          notes.push(advice.belt);
        }
      }
      selected = 'current';
      tell(notes.join(' ') || t('계산을 마쳤습니다. 비교할 행을 선택하세요.', 'Select a row to compare.'));
      draw();
      el('start').focus({ preventScroll: true });
      area.scrollIntoView({ block: 'nearest' });
    }
    async function read(kind) {
      const input = el(kind),
        file = input.files[0];
      if (!el('consent').checked || !file) return;
      const id = ++ticket;
      const first = kind === 'control';
      const info = el(first ? 'hz' : 'trace');
      info.textContent = '';
      if (first) log = null;
      else belt = null;
      invalidate();
      permit();
      el('control').disabled = el('belt').disabled = el('run').disabled = true;
      tell(t('이 기기에서 읽는 중…', 'Reading on this device…'));
      try {
        if (file.size >= G.maxFile) throw new RangeError('file');
        const raw = await file.text();
        if (signal.aborted || id !== ticket) return;
        const parsed = G.decode(raw, kind);
        if (first) {
          log = parsed;
          const end = Math.floor((log.hz.length - 1) / 10) / 10;
          el('issue').max = end;
          if (el('issue').valueAsNumber > end) el('issue').value = end;
        } else belt = parsed;
        info.textContent = '0–' + (first ? (log.hz.length - 1) / 100 : (belt.length - 1) / 10) + ' s';
        tell(
          log
            ? t('지시와 시각을 확인하고 예측하세요.', 'Check the command and issue time.')
            : t('안내 파일을 선택하세요.', 'Select a cue file.'),
        );
      } catch (error) {
        if (!signal.aborted && id === ticket) {
          input.value = '';
          tell(advice[error.message] ?? advice.file, true);
        }
      } finally {
        if (!signal.aborted && id === ticket) permit();
      }
    }
    on(el('consent'), 'change', () => (el('consent').checked ? permit() : clear()));
    for (const k of ['control', 'belt']) on(el(k), 'change', () => read(k));
    for (const k of ['issue', 'assigned', 'unpaced'])
      on(el(k), 'input', () => {
        invalidate();
        tell(t('입력값을 바꿨습니다. 다시 예측하세요.', 'Inputs changed. Run a new forecast.'));
      });
    on(forget, 'click', clear);
    on(form, 'submit', run);
    on(area, 'click', (e) => {
      if (!paths) return;
      const key = e.target.closest('[data-path]')?.dataset.path;
      if (key && Object.hasOwn(paths, key)) {
        selected = key;
        draw();
        area.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      } else if (e.target.closest('[data-rh="follow"]')) {
        const p = paths[selected];
        apply({ origin: p.anchor, cadence: p.cadence, at, steps, key: selected, label: labels(t)[selected] });
      }
    });
    signal.addEventListener(
      'abort',
      () => {
        ticket++;
        log = belt = paths = outcomes = null;
        form.reset();
        area.replaceChildren();
        parent.replaceChildren();
      },
      { once: true },
    );
  }
  S.RhythmRecord = Object.freeze({ study, create });
})(globalThis.HWMStudio);
