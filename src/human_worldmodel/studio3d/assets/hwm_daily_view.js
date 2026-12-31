/* Shared, bilingual labels. No input text or file names enter the DOM. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView,
    R = S.DailyRig,
    T = S.DailyTrack,
    M = S.DailyModel;
  const options = (names) =>
    Object.entries(names)
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join('');
  const menu = (k, label, names = {}) =>
    `<select id="ys-${k}" title="${label}" aria-label="${label}">${options(names)}</select>`;
  const bar = (role, names) =>
    Object.entries(names)
      .map(([k, label]) => `<button type="button" data-dy-${role}="${k}">${label}</button>`)
      .join('');
  const button = (k, label, attrs = '', caption = label) =>
    `<button id="ys-${k}" type="button" aria-label="${label}" title="${label}" ${attrs}>${caption}</button>`;
  const glyph = (k, label, symbol, attrs = '') => button(k, label, attrs, icon(symbol, 17));
  const range = (k, label, min, max, step) =>
    `<input id="ys-${k}" type="range" min="${min}" max="${max}" step="${step}" aria-label="${label}">`;
  const pct = (v, n = 1) => (v == null ? '—' : (100 * v).toFixed(n) + '%');
  const num = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  function words(t) {
    const actions = {
      walk: t('걷기', 'Walking'),
      run: t('달리기', 'Running'),
      shuffle: t('짧은 보폭', 'Shuffling'),
      up: t('계단 오르기', 'Upstairs'),
      down: t('계단 내려가기', 'Downstairs'),
      stand: t('서기', 'Standing'),
      sit: t('앉기', 'Sitting'),
      lie: t('눕기', 'Lying'),
      cycle: t('자전거', 'Cycling'),
    };
    const cases = {
      stop: t('걷다가 멈춤', 'Walk to stand'),
      start: t('서 있다 걷기', 'Stand to walk'),
      return: t('다시 걷기', 'Return to walking'),
    };
    for (const k of ['walk', 'stand', 'sit', 'lie', 'shuffle', 'up', 'down'])
      cases[k] = t('시작 자세 · ', 'Start · ') + actions[k];
    return {
      actions,
      cases,
      sites: { back: t('허리 뒤', 'Low back'), thigh: t('허벅지', 'Thigh') },
      layers: {
        kit: t('운동복', 'Sportswear'),
        muscle: t('근육', 'Muscle'),
        skeleton: t('골격', 'Skeleton'),
        split: t('근육 ↔ 골격', 'Muscle ↔ bone'),
        state: t('전신 투시', 'Organs'),
        circulation: t('순환계', 'Circulation'),
        chest: t('흉곽', 'Thorax'),
        digest: t('소화계', 'Digestion'),
      },
      tabs: {
        now: t('현재', 'Now'),
        forecast: t('15초 뒤', '+15 s'),
        change: t('전환', 'Change'),
        file: 'CSV',
        results: t('검증', 'Results'),
      },
      models: {
        pair: t('두 센서', 'Both'),
        back: t('허리만', 'Back'),
        carry: t('현재 유지', 'Carry'),
        transition: t('전이표', 'Table'),
        future: t('신경망', 'Neural'),
        blend: t('조합', 'Blend'),
        observed: t('관찰', 'Video'),
      },
      detectors: {
        frozen: t('운동 모델', 'Exercise'),
        back: t('허리 재학습', 'Back refit'),
        pair: t('두 센서 선형', 'Both · logistic'),
        network: t('두 센서 신경망', 'Both · neural'),
      },
      help: t(
        '드래그 또는 방향키로 회전, 휠이나 + − 키로 확대와 축소, 0으로 복원',
        'Drag or use arrows to rotate, wheel or + − to zoom, 0 to reset',
      ),
    };
  }
  function stage(t, c) {
    const site = { body: t('전신', 'Body'), ...c.sites };
    return `<section class="ys-view">
      <nav class="ys-views" aria-label="${t('시점과 레이어', 'View and layers')}">${bar('focus', site)}${menu('layer', t('신체 레이어', 'Body layer'), c.layers)}</nav>
      <div id="ys-stage" tabindex="0" role="group" aria-label="${c.help}">
        <svg id="ys-floor" aria-hidden="true"></svg>
        <div id="ys-mesh" aria-hidden="true"></div>
        <span id="ys-split-line" aria-hidden="true" hidden></span>
        <svg id="ys-guide" aria-hidden="true" fill="none"></svg>
        <div id="ys-read"><span id="ys-badge"></span><strong id="ys-headline"></strong></div>
        <div id="ys-tools">${glyph('labels', t('센서 표지', 'Sensor labels'), 'pin', 'aria-pressed="true"')}${glyph('out', t('축소', 'Zoom out'), 'remove')}${glyph('in', t('확대', 'Zoom in'), 'add')}${glyph('reset', t('시점 복원', 'Reset view'), 'reset')}</div>
        ${[1, 2].map((i) => `<button type="button" class="ys-pin" id="ys-pin${i}" hidden><span></span><b></b></button>`).join('')}
        <span id="ys-pose-note"></span>
      </div>
      <div class="ys-bottom">
        <label id="ys-split-bar" class="ys-row" hidden>${c.layers.muscle}${range('split', t('근육과 골격 경계', 'Muscle and bone divider'), 5, 95, 1)}${c.layers.skeleton}</label>
        <div class="ys-between dy-signal"><div class="ys-row">${Object.values(c.sites)
          .map((n, i) => `<span><i></i>${n} <b id="ys-rms-${i}"></b></span>`)
          .join('')}</div><span>RMS · 0–<span id="ys-ceiling"></span></span></div>
        <svg id="ys-activity" role="img" aria-label="${t('지금까지 두 센서의 움직임 크기', 'Dynamic acceleration so far')}" preserveAspectRatio="none" viewBox="0 0 600 56"></svg>
        <div class="ys-player">
        ${glyph('play', t('재생', 'Play'), 'play')}
        <div class="ys-clock">${range('time', t('센서 기록의 시각, 초', 'Sensor clock, seconds'), 3, 60, 0.1)}<span id="ys-ticks"></span></div>
        <output id="ys-seconds" for="ys-time"></output>
        ${menu('speed', t('재생 속도', 'Playback speed'), { 0.5: '½×', '1.0': '1×', '2.0': '2×', '5.0': '5×' })}
        </div>
        <div class="dy-jumps">
        ${button('prev', t('3초 전', 'Back 3 seconds'), '', '−3 s')}${button('anchor', t('예측 시점', 'Forecast time'))}
        ${button('outcome', t('15초 뒤 확인', 'Reveal +15 s'))}${button('next', t('3초 뒤', 'Forward 3 seconds'), '', '+3 s')}
        </div>
        <p class="ys-small">${t('동작은 현재 추정에 맞춘 예시입니다. 관절 각도와 호흡, 심박은 측정값이 아닙니다.', 'Motion illustrates the current estimate. Joint angles, breathing and heartbeats are illustrative.')}</p>
      </div>
    </section>`;
  }
  function examples(t, c) {
    return `<section id="ys-source" class="ys-section">
    <div class="ys-between"><b id="ys-origin"></b><span class="dy-note" id="ys-counts"></span></div>
    <div class="ys-row dy-grow">${menu('case', t('공개 기록 집단', 'Public recording group'), c.cases)}${button('load', t('내 CSV', 'My CSV'))}</div>
    <p id="ys-cohort" class="ys-small"></p>
    </section>`;
  }
  function activity(t, c, forecast) {
    const k = forecast ? 'forecast' : 'now';
    const choices = forecast ? ['carry', 'transition', 'future', 'blend'] : ['back', 'pair'];
    const head = forecast
      ? t('15초 뒤에는 무엇을 할까?', 'What happens 15 seconds later?')
      : t('지금 무슨 동작일까?', 'What is happening now?');
    const label = forecast ? t('예측 모델', 'Forecast model') : t('사용할 센서', 'Active sensors');
    return `<section class="ys-section" data-dy-page="${k}" hidden>
      <div class="ys-between"><h3>${head}</h3><span class="dy-note" id="ys-${k}-time"></span></div>
      ${forecast ? `<div class="ys-row dy-anchor"><label for="ys-pick">${t('기준 시각', 'Issued at')}</label>${menu('pick', t('예측 시작 시각', 'Choose issue time'))}${button('here', t('지금 예측', 'Use now'))}${button('see', t('결과 보기', 'Reveal'))}</div>` : ''}
      <div role="group" aria-label="${label}" class="dy-method">${bar(k, Object.fromEntries(choices.map((o) => [o, c.models[o]])))}</div>
      ${forecast ? S.DailyBlend.controls(t, c) : ''}
      <div id="ys-${k}-summary" class="dy-summary"></div>
      <div id="ys-${k}-matrix"></div>
      <p id="ys-${k}-hint" class="ys-small"></p>
      ${forecast ? `<p class="ys-small dy-risk">${t('동작이 바뀐 구간 중 전이표가 80% 이상 확신한 241개에서 맞힌 수는 0개였습니다. 변경 여부는 나중에 알 수 있습니다.', 'In 241 changed windows where Table assigned at least 80% to a single activity, every call was wrong. Changes are known only in hindsight.')}</p>` : ''}
      <p class="ys-small">${forecast ? t('전이표는 현재 아홉 동작의 확률에 학습한 전이율을 적용합니다. 신경망은 같은 3초 신호에서 15초 뒤 동작을 직접 예측합니다.', 'The table applies learned transition rates to the nine current probabilities. The neural forecast reads the same three seconds directly.') : t('3초마다 가장 높은 확률의 동작을 표시합니다. 집단에서는 각 참여자의 평균을 다시 평균냅니다. 영상 열은 해당 동작으로 분류된 구간의 비율입니다.', 'The leading activity updates every three seconds. Group means weight each person equally. Video gives the share of intervals assigned each label.')}</p>
      ${
        forecast
          ? ''
          : `<details class="dy-info"><summary>${t('센서 방향과 움직임 크기', 'Axis means and movement')}</summary>
      <div id="ys-axes"></div>
      <p class="ys-small">${t('축별 평균을 뺀 3축 가속도의 벡터 크기를 제곱평균제곱근(RMS)으로 표시합니다. 1 g은 약 9.81 m/s²입니다.', 'We subtract each axis mean, then take the root mean square of the acceleration vector length. 1 g is about 9.81 m/s².')}</p></details>`
      }
      <div class="ys-row dy-grow">${forecast ? button('show-change', t('중간에 동작이 바뀌었나?', 'Did the activity change?')) : button('show-forecast', t('15초 뒤 예측 비교', 'Compare +15 s forecasts'), 'class="dy-primary"')}${button(k + '-study', t('실제 정확도', 'Accuracy'))}</div>
    </section>`;
  }
  function change(t) {
    return `<section class="ys-section" data-dy-page="change" hidden>
      <h3>${t('중간에 동작이 바뀌었나?', 'Did the activity change?')}</h3>
      <p class="ys-small">${t('15초 안에 동작이 한 번이라도 바뀔 확률입니다. 일어났다가 다시 앉아도 전환으로 셉니다.', 'Probability of at least one change within 15 seconds. Standing up and sitting down again still counts.')}</p>
      <div class="ys-row dy-grow">${button('now-call', t('즉시 판정', 'Immediate'))}${button('later-call', t('15초 더 관찰', 'Wait 15 s'))}</div>
      <div id="ys-detect"></div>
      <p class="ys-small">${t('즉시는 앞선 30초와 판정 대상 15초를 씁니다. 지연 판정에는 추가 15초가 필요합니다. 3초마다 추정한 동작과 별도로 계산합니다.', 'Immediate uses 30 seconds of context and the 15 seconds under review. Delayed adds 15 more seconds. This detector runs separately from the three-second activity model.')}</p>
      ${button('change-study', t('놓친 전환과 오경보 확인', 'Inspect misses and false alarms'))}
    </section>`;
  }
  function files(t) {
    return `<section class="ys-section" data-dy-page="file" hidden>
      <div class="ys-between"><h3>${t('내 가속도 기록', 'My accelerometers')}</h3><span class="dy-note">${t('기기에서만 계산', 'On this device')}</span></div>
      <p>${t('허리 뒤와 오른쪽 허벅지 앞에 부착한 두 센서의 가속도를 g 단위로 읽습니다.', 'Use acceleration in g from the low back and the front of the right thigh.')}</p>
      <div class="dy-import">
        <label>${t('쉼표로 구분한 파일 하나', 'One comma-separated file')}<input id="ys-file" type="file" accept=".csv,text/csv" autocomplete="off"></label>
        <p id="ys-status" role="status"></p>
        <div class="ys-row dy-grow">${button('example', t('형식 예시 받기', 'CSV template'))}${button('forget', t('기록 지우기', 'Clear data'))}</div>
      </div>
      <code>${T.header}</code>
      <p class="ys-small">${t('시간은 0초부터 50 또는 100 Hz, 간격 오차 ±1 ms 이내, 축마다 ±16 g. 3초~15분, 최대 12 MiB입니다. 동작에는 3초, 전환에는 45초, 지연 판정에는 60초 이상이 필요합니다.', 'Start at 0 s, 50 or 100 Hz within ±1 ms per interval and ±16 g per axis. Use 3 s to 15 min, up to 12 MiB. Allow 3 s for activity, 45 s for changes and 60 s for delayed results.')}</p>
      <p class="ys-small">${t('HARTH와 같은 축 방향과 장착 위치를 사용하세요. 방향을 바꾸거나 휴대폰을 주머니에 넣으면 결과가 달라집니다. 예시 파일은 정지 상태의 형식 확인용입니다.', 'Match the HARTH axis convention and placement. Rotated sensors and phones in pockets can give different results. The template is static synthetic data for format checks.')}</p>
      <h3>${t('내보내기', 'Export')}</h3>
      <div class="ys-row dy-grow">${button('export', t('현재 시각까지 CSV', 'CSV up to now'))}${button('fit', t('모델 가중치 JSON', 'Model weights JSON'))}</div>
      ${button('blend-fit', t('조합 모델 가중치 JSON', 'Blend weights JSON'))}
      <p class="ys-small">${t('입력한 파일은 서버에 전송하거나 저장하지 않습니다. CSV는 현재까지 계산한 확률과 조합별 비율을 담습니다. 조합 모델을 쓰려면 두 JSON 파일이 모두 필요합니다. 창을 닫거나 공개 집단을 선택하면 입력 기록을 해제합니다.', 'The file is never uploaded or saved. CSV includes probabilities and blend weights available so far. Both JSON files are needed for the blends. Closing the dialog or selecting a public group releases the input data.')}</p>
    </section>`;
  }
  const table = (head, rows, cls = '') =>
    `<table class="dy-table ${cls}"><thead><tr>${head.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows
      .map(
        (r) =>
          `<tr><th scope="row">${r[0]}</th>${r
            .slice(1)
            .map((x) => `<td>${x}</td>`)
            .join('')}</tr>`,
      )
      .join('')}</tbody></table>`;
  function results(t, c) {
    const a = S.DailyData.stats,
      ch = a.change;
    const key = {
      now: t('현재', 'Now'),
      next: t('15초 뒤', '+15 s'),
      changed: t('동작 바뀜', 'Changed'),
      same: t('유지', 'Same'),
    };
    const metrics = (id, keys) => {
      const d = a[id];
      return `<h4>${key[id]} · ${num(d.n)} ${t('구간', 'windows')}</h4>${table(
        [t('모델', 'Model'), t('정확도', 'Accuracy'), 'Brier'],
        keys.map((k) => [c.models[k], pct(d[k].accuracy, 2), d[k].brier.toFixed(4)]),
      )}`;
    };
    const row = (mode, k) => {
      const d = ch[mode + '_' + k],
        p = d.call;
      return [
        c.detectors[k],
        d.brier.toFixed(4),
        p.tp,
        p.fn,
        p.fpPerHour.toFixed(2),
        p.latency.quartiles[1].toFixed(1),
      ];
    };
    const fore = ['carry', 'transition', 'future'];
    const labels = [
      t('모델', 'Model'),
      'Brier',
      t('감지', 'Hit'),
      t('누락', 'Miss'),
      t('오경보/h', 'FP/h'),
      t('지연 s', 'Lag s'),
    ];
    return `<section class="ys-section" data-dy-page="results" hidden>
      <h3>${t('처음 보는 사람에게도 맞을까?', 'Does it work for new people?')}</h3>
      <p>${t('HARTH 22명으로 학습을 마치고, HAR70+의 70~95세 18명에게 적용했습니다. 아래 정확도와 Brier 점수는 각 사람에게 같은 비중을 둡니다.', 'We trained on 22 HARTH participants and tested on 18 HAR70+ participants aged 70–95. Accuracy and Brier scores give each person equal weight.')}</p>
      <p class="ys-small">${t('Brier 점수는 예측 확률과 관찰값 사이의 제곱오차를 합한 값입니다. 같은 과제에서 낮을수록 좋습니다.', 'Brier sums squared probability errors. Lower is better within a task.')}</p>
      ${metrics('now', ['back', 'pair'])}
      <details class="dy-info" id="ys-current-report"><summary>${t('어떤 동작을 놓쳤나?', 'Which activities were missed?')}</summary>
      <p>${t('계단을 내려간 34구간 중 두 센서가 3구간만 맞혔습니다. 표는 전체 구간을 합산한 재현율입니다. 달리기와 자전거는 이 자료에서 평가하지 못했습니다.', 'Both sensors caught just 3 of 34 descents. Recall pools all intervals. This dataset could not test running or cycling.')}</p>
      ${table(
        [t('동작', 'Activity'), t('구간', 'Windows'), c.models.back, c.models.pair],
        M.actions.flatMap((k, i) => {
          const x = a.now.pair.classes[i],
            b = a.now.back.classes[i];
          return x && b ? [[c.actions[k], num(x.n), pct(b.recall), pct(x.recall)]] : [];
        }),
      )}
      ${button('try-down', t('계단 내려가기 열기', 'Inspect a descent'))}
      </details>
      ${metrics('next', fore)}
      <p>${t('15초 뒤 실제 동작이 달라진 구간에서 가장 좋은 모델도 5번 중 1번 미만으로 맞혔습니다.', 'When the reference activity changed, even the best model was right less than one time in five.')}</p>
      <details class="dy-info" id="ys-next-report"><summary>${t('유지와 전환을 나눠 보기', 'Compare same and changed labels')}</summary>
        ${metrics('same', fore)}${metrics('changed', fore)}
        <p class="ys-small">${t('두 끝의 영상 판정이 같은지로 나눴습니다. 중간에 다른 동작을 했는지는 구분하지 않습니다.', 'This split compares the two endpoint labels. An intervening activity can be missed.')}</p>
      </details>
      ${S.DailyBlend.report(t, c)}
      <details class="dy-info" id="ys-change-report"><summary>${t('15초 안의 전환 감지', 'Changes within 15 seconds')} · ${num(ch.n)}</summary>
        <p>${t('715구간에 전환이 있었습니다. 판정 기준은 50%입니다. 감지와 누락은 구간 수, 오경보는 시간당 횟수, 지연은 첫 변화부터 감지까지의 중앙값입니다.', '715 windows contained a change. At a 50% threshold we show counts, false alarms per hour and median time from first change to detection.')}</p>
        ${['now', 'later']
          .map(
            (mode, i) =>
              `<h4>${i ? t('15초 더 관찰', '15 s delay') : t('즉시', 'Immediate')}</h4>${table(
                labels,
                Object.keys(c.detectors).map((k) => row(mode, k)),
                'dy-dense',
              )}`,
          )
          .join('')}
        <p>${t('첫 10분의 판정을 사용한 개인 보정은 신경망에서 18명 중 7명에게만 도움이 됐습니다. 여기서는 공개 모델 그대로 계산합니다.', 'A personal update using the first ten minutes of labels helped only 7 of 18 people with the neural detector. This viewer uses the fixed models.')}</p>
      </details>
      <p class="ys-small">${t('출처와 가공', 'Data and adaptations')} · HARTH, Logacjov et al. (10.24432/C5NC90) · HAR70+, Logacjov &amp; Ustad (10.24432/C5CW3D) · UCI, CC BY 4.0. ${t('특징 추출, 모델 학습, 집단 요약.', 'Features, models and aggregates derived for this study.')}</p>
    </section>`;
  }
  function markup({ t }) {
    const c = words(t);
    return `<div id="ys-shell" class="dy-lab">
      ${stage(t, c)}
      <section class="ys-side">
      <nav aria-label="${t('분석 선택', 'Analysis')}" class="ys-nav">${bar('tab', c.tabs)}</nav>
      <div class="ys-board">
        ${examples(t, c)}${activity(t, c, false)}${activity(t, c, true)}${change(t)}${files(t)}${results(t, c)}
        <div class="ys-foot"><div class="ys-row">${S.WorldView.research(t, 'motionForecast')}${S.WorldView.research(t, 'change')}</div><p>${t('연구용 실험입니다. 개인의 건강이나 낙상 위험을 판단하는 용도로 사용할 수 없습니다.', 'Experimental research. Unsuitable for medical decisions or fall-risk assessment.')}</p></div>
      </div>
      </section>
    </div>`;
  }
  S.DailyView = Object.freeze({ markup, words, options, pct, num, table });
})(globalThis.HWMStudio);
