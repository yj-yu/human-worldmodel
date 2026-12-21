/* Two trained encoders at the same observation cutoff. Past records stay
 * inside this panel. Only a new schedule can be sent to the simulated world. */
(function (S) {
  'use strict';
  const V = S.WorldView,
    R = S.Stream,
    Tape = S.StreamRecord,
    Plot = S.StreamChart;
  const { icon, btn } = V;
  const axes = ['glucose', 'hr'];
  const { num, colors } = Plot;
  const outputs = ['stream', 'window', 'reset', 'hold'];
  const title = (k, t) =>
    ({
      stream: t('상태 유지', 'Continuous'),
      window: t('최근 2시간', 'Last 2 h'),
      past: t('관측', 'History'),
      reset: t('같은 모델 초기화', 'Reset at test'),
      actual: t('이후 관측', 'Later readings'),
    })[k];
  const tag = (k, t) =>
    `<span class="mx-tag mx-${k}" style="--mx-color:${colors[k]}"><i></i>${title(k, t)}</span>`;
  const down = (k, label) => btn('roll-mx-' + k, label, icon('cloud', 14) + label);
  function stage(l) {
    const { t } = l;
    return `<div id="mx-desk" hidden>
    <div class="mx-top pp-row">
      <div><small id="mx-span"></small><h3>${t('얼마나 오래 기억할까', 'How much history matters?')}</h3></div>
      <div class="pp-pills" role="group" aria-label="${t('예측 시점', 'Forecast horizon')}">
       ${[30, 60, 120].map((h) => `<button type="button" data-mx-min="${h}">${h}${t('분', ' min')}</button>`).join('')}
      </div>
    </div>
    <section id="mx-readings" class="mx-block">
     <div class="pp-row"><b id="mx-stamp"></b><small id="mx-duration"></small></div>
     <div id="mx-seek" hidden>
       <button id="mx-prev" type="button" aria-label="${t('이전 예측', 'Previous issue')}">${icon('left', 15)}</button>
       <input type="range" id="mx-cut" min="0" max="1" value="0" step="1" aria-label="${t('예측을 시작할 시각', 'Issue time')}">
       <button id="mx-next" type="button" aria-label="${t('다음 예측', 'Next issue')}">${icon('right', 15)}</button>
       <button id="mx-latest" type="button">${t('끝으로', 'Latest')}</button>
     </div>
     <div id="mx-state"></div>
     <small id="mx-ready"></small>
    </section>
    <div id="mx-legend"></div>
    ${axes
      .map(
        (key, j) => `<div class="mx-block mx-panel">
      <div class="pp-row mx-result"><b>${icon(j ? 'pulse' : 'water', 17)}${l.name(key)} <small>${V.unit(key)}</small></b><div id="mx-value-${j}"></div></div>
      <div class="mx-plot" id="mx-plot-${j}"></div>
      <small id="mx-about-${j}"></small>
    </div>`,
      )
      .join('')}
    <div class="mx-horizon">
      <label for="mx-minute"><span id="mx-policy"></span><output id="mx-clock" for="mx-minute"></output></label>
      <input type="range" id="mx-minute" min="5" max="120" step="5" value="60" aria-label="${t('예측 시점', 'Forecast horizon')}">
    </div>
    <div class="pp-row mx-options">
      <label><input type="checkbox" id="mx-reset">${t('앞선 기억을 지운 예측도 보기', 'Show a reset of the continuous model')}</label>
      <label id="mx-truth-label" hidden><input type="checkbox" id="mx-truth">${t('이후 관측 펼치기', 'Reveal later readings')}</label>
    </div>
    <div id="mx-status" role="status" hidden></div>
    </div>`;
  }
  function controls(l) {
    const { t } = l;
    return `<section id="pp-memory" hidden>
      <div id="mx-input" class="pp-box">
       <div class="pp-row"><b id="mx-origin"></b><button type="button" id="mx-default">${icon('reset', 14)}${t('이력 초기화', 'Reset history')}</button></div>
       <div id="mx-practice">
        <label class="pp-row" for="mx-hours">${t('전체 이력', 'History length')}<select id="mx-hours">${[2, 6, 12, 24, 48].map((n) => `<option value="${n}" ${n === 48 ? 'selected' : ''}>${n}${t('시간', ' h')}</option>`).join('')}</select></label>
        ${axes
          .map(
            (
              key,
              i,
            ) => `<label class="pp-row" for="mx-level-${i}">${t('이전 ', 'Earlier ') + l.name(key)}<output id="mx-prior-${i}"></output></label>
            <input type="range" id="mx-level-${i}" min="${i ? 40 : 50}" max="${i ? 130 : 180}" step="1">`,
          )
          .join('')}
        <small id="mx-explain"></small>
       </div>
       <div class="pp-row mx-files">
         <input type="file" id="mx-file" hidden accept=".csv,text/csv">
         <button type="button" id="mx-open">${icon('folder', 14)}${t('긴 기록 열기', 'Load CSV')}</button>
         ${down('template', t('양식', 'Template'))}
       </div>
       <div id="mx-message" hidden role="alert"></div>
       <details><summary>${t('측정·도착 시각과 CSV', 'CSV and arrival times')}</summary>
         <p>${t('지금이 0분입니다. 지난 31일 이내의 5분 구간 종료, 실제 도착 시각, 혈당과 심박을 적습니다. 지난 2시간에 각 18건 이상, 마지막에는 두 값 모두가 필요합니다.', 'Now is minute 0. Provide up to 31 days of bin ends, arrivals, glucose and pulse. Issue requires 18 of 24 readings for each sensor and a complete final pair.')}</p>
         <code>-60,-60,106,<br>-60,-40,,72</code>
         <p>${t('먼저 도착한 혈당만 보입니다. 20분 뒤 심박이 도착하면 그때부터 함께 계산합니다. 파일은 이 창에서만 쓰고 닫으면 지웁니다.', 'Here the pulse is available 20 minutes after glucose. Earlier forecasts keep their inputs. The file stays local and is released when the dialog closes.')}</p>
         <small>40–400 mg/dL · 35–220 bpm · UTF-8 ≤ 512 KiB</small>
       </details>
      </div>
      <div class="pp-box" id="mx-conditions">
        <b>${t('마지막 한 시간의 센서', 'Sensors in the final hour')}</b>
        <div id="mx-restore" class="pp-pills">${Tape.allowed.map((n) => `<button type="button" data-mx-restore="${n}">${n === 0 ? t('가림', 'Hide') : n === 12 ? t('전체', 'All') : n * 5 + t('분', ' min')}</button>`).join('')}</div>
        <small id="mx-gap"></small>
        <label id="mx-track"><input type="checkbox" id="mx-basic" checked>${t('12시간 반감기의 센서 통계 포함', 'Include 12 h half-life statistics')}</label>
        <small>${t('체크를 풀면 통계 없이 따로 훈련한 두 모델을 비교합니다.', 'Uncheck to compare two models trained without the extra statistics.')}</small>
      </div>
      <div class="pp-box" id="mx-schedule">
        <div class="pp-row"><b>${t('다음 2시간', 'Next two hours')}</b>
          <button id="mx-edit" type="button">${icon('edit', 14)}${t('일정 편집', 'Edit plan')}</button></div>
        <select id="mx-plans" aria-label="${t('예고한 일정', 'Plan disclosure')}">
          <option value="H">${t('일정 숨김', 'Plans hidden')}</option>
          <option value="A">${t('현재 일정', 'Current plan')}</option>
          <option value="B">${t('새 일정', 'Edited plan')}</option>
        </select>
        <div id="mx-events"></div>
        <small id="mx-caps"></small>
        ${btn('roll-mx-pair', t('두 일정을 전신으로', 'Compare schedules in 3D'), icon('pair', 15) + t('두 일정을 전신으로', 'Compare schedules in 3D'), 'w-primary')}
        <small id="mx-transfer"></small>
      </div>
      <div id="mx-public"></div>
      <details><summary>${t('기억의 계산과 검증 한계', 'What the model remembers')}</summary>
        <p>${t('5분마다 새로 온 값과 측정 후 경과 시간으로 상태를 갱신합니다. 장기 통계는 12시간마다 가중치가 절반으로 줄어듭니다. 화면에는 표준화한 값을 ±3으로 제한한 다음 단위를 되돌린 평균을 표시합니다.', 'Update the model every five minutes using new values and measurement age. Long-term weights halve every 12 hours. The displayed average clips standardized readings at ±3 before restoring units.')}</p>
        <p>${t('예측 시점 직전에 두 시간을 다시 읽는 모델도 별도로 훈련했습니다. 같은 모델 초기화는 긴 이력에 맞춰 훈련한 모델에서 앞부분만 지우는 실험입니다.', 'The two-hour model trained from short histories. Reset at test erases earlier state from the model trained on long histories.')}</p>
        <p>${t('모든 과거 행동은 숨깁니다. 미래 일정을 선택해도 물, 날씨, 운동 속도와 배뇨는 센서 입력에서 빠집니다. 약물, 검사나 치료 판단에 쓰지 마세요.', 'Past actions are hidden. Future schedules exclude water, weather, pace and voids from sensor inputs. No medical or causal use.')}</p>
        <small>Šaclová et al. · BUT CGM 1.0.0 · CC BY 4.0 · doi:10.13026/hv8f-3w60. Cho et al. · BIG IDEAs 1.1.3 · ODC-By · doi:10.13026/aw6y-fc44. tools/evidence/STREAM.md</small>
      </details>
      <div class="pp-row mx-files">${down('csv', t('예측 CSV', 'Forecast CSV'))}${down('model', t('두 모델 저장', 'Save models'))}</div>
      <small>${t('CSV에는 이 시점의 추정값이 포함됩니다. 과거 측정과 개인 상태는 저장하지 않습니다.', 'CSV contains estimates at this issue. Readings and local state are excluded.')}</small>
    </section>`;
  }

  function create(el, l, on, signal, context, openEdit, move) {
    const { t } = l,
      $ = (id) => el.querySelector('#mx-' + id);
    const text = (id, value) => {
      $(id).textContent = value;
    };
    const visible = () => !$('desk').hidden;
    const button = (k) => el.querySelector('[data-w="roll-mx-' + k + '"]');
    const plots = axes.map((_, j) => $('plot-' + j));
    const { models, evidence } = S.StreamData;
    const run = Tape.create();
    const min = t('분', ' min'),
      hr = t('시간', ' h');
    const step = (i) => V.unit(axes[i]);
    const stamp = (value) => {
      const day = Math.floor(value / 1440);
      return (
        (day ? 'D' + (day < 0 ? '−' : '+') + Math.abs(day) + ' · ' : '') + V.clock(((value % 1440) + 1440) % 1440)
      );
    };
    const diff = (v, n = 1) => (Number(Math.abs(v).toFixed(n)) ? (v > 0 ? '+' : '−') : '') + num(Math.abs(v), n);
    let ctx = null,
      tape = null,
      record = null,
      snapshot = null,
      paths = null,
      fromFile = false,
      cursor = 0,
      restore = 12,
      minute = 60,
      revision = 0,
      request = 0,
      pending = false,
      reading = false,
      mode = 'H',
      site = 'brno',
      fixed = false;
    const basic = () => !$('basic').checked;
    const available = () => !reading && !pending && record && snapshot && paths;
    const toggle = (id, s, error = false) => {
      text(id, s);
      $(id).hidden = !s;
      $(id).classList.toggle('mx-warn', !!error);
    };
    function gate() {
      const off = !available();
      for (const k of ['csv', 'model']) button(k).disabled = off;
      $('open').disabled = reading;
      for (const k of ['reset', 'truth', 'minute']) $(k).disabled = off;
      for (const b of el.querySelectorAll('[data-mx-min]')) b.disabled = off;
      $('default').disabled = !fromFile && !fixed && !reading;
      $('desk').setAttribute('aria-busy', String(pending || reading));
      const paired = ctx?.edited && mode === 'B' && record?.time === 0 && ctx.forecast.at + minute <= 1440;
      button('pair').disabled = off || !paired;
      button('pair').hidden = !ctx?.edited;
      text(
        'transfer',
        !ctx?.edited
          ? t(
              '편집한 일정을 예측 비교로 적용하면 두 전신에 보낼 수 있습니다.',
              'Forecast an edited plan to send two schedules to the bodies.',
            )
          : !paired
            ? t(
                '마지막 시점에서 새 일정을 선택하세요. 전신 시계는 최대 24시간입니다.',
                'Select the edited plan at the current issue within the 24-hour body clock.',
              )
            : t(
                '왼쪽에 현재 일정, 오른쪽에 새 일정만 옮깁니다. 몸 상태는 별도로 계산합니다.',
                'Current plan on the left, edited plan on the right. Body values are computed separately.',
              ),
      );
    }
    function labels() {
      const { forecast, edited } = ctx;
      const local = fromFile;
      $('practice').hidden = local;
      text(
        'origin',
        local
          ? t('센서 CSV · 기기 내 처리', 'Sensor CSV · local only')
          : t('직전 2시간 고정', 'Last two hours fixed'),
      );
      if (!local) {
        text(
          'explain',
          t(
            (+$('hours').value > 2 ? '앞 ' + (+$('hours').value - 2) + '시간은 가정한 값으로 고정합니다. ' : '') +
              '마지막 2시간은 ',
            (+$('hours').value > 2 ? 'First ' + (+$('hours').value - 2) + ' h held constant. ' : '') +
              'Last two hours use ',
          ) +
            (forecast.external
              ? t('입력한 기록을 사용합니다.', 'your readings.')
              : t('전신 모의값을 사용합니다.', 'simulated readings.')) +
            (forecast.held
              ? t(
                  ' 이 중 ' + forecast.held + '분은 기초값입니다.',
                  ' Baseline used for ' + forecast.held + ' min.',
                )
              : ''),
        );
        for (const i of [0, 1]) {
          const node = $('level-' + i);
          node.disabled = $('hours').value === '2';
          const value = node.value + ' ' + step(i);
          node.setAttribute('aria-valuetext', value);
          text('prior-' + i, node.disabled ? '—' : value);
        }
      }
      $('seek').hidden = !local;
      $('cut').max = Math.max(0, tape.slots.length - 1);
      $('cut').value = cursor;
      $('cut').disabled = tape.slots.length < 2;
      $('prev').disabled = cursor <= 0;
      $('next').disabled = $('latest').disabled = cursor === tape.slots.length - 1;
      const end = record.time,
        now = stamp(tape.now + end),
        elapsed = end - tape.start;
      $('cut').setAttribute('aria-valuetext', now);
      text(
        'span',
        (local
          ? t('입력한 기록', 'Local CSV')
          : forecast.external
            ? t('최근 CSV와 설정한 이력', 'Recent CSV and selected history')
            : t('모의 이력', 'Synthetic history')) +
          ' · ' +
          stamp(tape.now + tape.start) +
          ' → ' +
          now,
      );
      text('stamp', t('예측 시작 ', 'Issued at ') + now);
      text(
        'duration',
        (local ? cursor + 1 + ' / ' + tape.slots.length + ' · ' : '') +
          Math.floor(elapsed / 60) +
          hr +
          (elapsed % 60 ? ' ' + (elapsed % 60) + min : ''),
      );
      const late = end !== 0;
      $('plans').disabled = late;
      $('plans').querySelector('[value="B"]').disabled = !edited;
      if (late || (!edited && mode === 'B')) mode = 'H';
      $('plans').value = mode;
      $('truth-label').hidden = !late;
      if (!late) $('truth').checked = false;
      for (const b of el.querySelectorAll('[data-mx-restore]')) {
        b.disabled = !record.facts.restorable && b.dataset.mxRestore !== '12';
        b.setAttribute('aria-pressed', String(+b.dataset.mxRestore === restore));
      }
      toggle(
        'gap',
        !record.facts.restorable
          ? t(
              '마지막 65분의 두 기록이 모두 있어야 가려 볼 수 있습니다.',
              'The last 13 pairs must be complete for the gap test.',
            )
          : restore === 12
            ? t(
                '표시한 마지막 몇 분만 남깁니다. 전체는 원래 기록입니다.',
                'Keep only the final minutes shown. All uses the original record.',
              )
            : t(
                '관측을 ' + (60 - restore * 5) + '분 가린 강제 예측입니다.',
                'Forced forecast after hiding ' + (60 - restore * 5) + ' min.',
              ),
        restore !== 12,
      );
    }
    function actions() {
      const { forecast } = ctx;
      const reveal = mode !== 'H';
      const desc =
        mode === 'B'
          ? t('새 일정', 'Edited plan')
          : mode === 'A'
            ? t('현재 일정', 'Current plan')
            : t('일정 숨김', 'Plans hidden');
      text('policy', desc);
      if (!reveal) {
        text(
          'events',
          record.time === 0
            ? t('시계와 도착한 센서값만 사용합니다.', 'Use clock and available readings only.')
            : t('과거 시점에는 미래 일정을 알려 주지 않습니다.', 'Earlier issues have no future plan.'),
        );
        toggle('caps', '');
        return null;
      }
      const edited = mode === 'B';
      const log = S.WorldRollout.futureOnly(
        edited ? forecast.right : forecast.log,
        (edited ? ctx.run : ctx.source).events,
        forecast.at,
      );
      const summary = S.Composition.describe(log.future);
      const notes = [];
      text(
        'events',
        summary.meals +
          t('개 식사 구간', ' meal bins') +
          ' · ' +
          num(summary.sums[0]) +
          t(' g 탄수화물', ' g carbs') +
          ' · ' +
          t('활동 ', 'Activity ') +
          num(summary.activity, 0) +
          min,
      );
      const group = [t('탄수화물', 'Carbs'), t('지방', 'Fat'), t('단백질', 'Protein')];
      for (const item of summary.clipped)
        notes.push(
          group[['carb', 'fat', 'protein'].indexOf(item.key)] + ' ' + num(item.grams) + ' → ' + item.limit + ' g',
        );
      if (log.zeros) notes.push(t('빠진 지방·단백질은 0 g 가정', 'Missing fat or protein set to 0 g'));
      if (log.ignored.length)
        notes.push(t('직접 입력 제외 ', 'Excluded ') + log.ignored.map((k) => l.eventName(k)).join(', '));
      toggle('caps', notes.join(' · '), summary.clipped.length > 0);
      return log.future;
    }

    function study() {
      const siteData = evidence[site],
        stress = restore !== 12;
      const row = stress ? siteData.restore[restore] : siteData.primary;
      const x = row.change.scaled;
      const places = ['brno', 'duke'];
      const fit = stress || !basic() ? ['stream', 'window'] : ['stream_basic', 'window_basic'];
      const cell = (key, label) => `<div><span>${label}</span><b>${num(row.mae[key].scaled, 4)}</b></div>`;
      $('public').innerHTML = `<div class="pp-row"><b>${t('공개 기록의 종합 오차', 'Held-out error')}</b>
          <div class="pp-pills">${places.map((p, i) => `<button type="button" data-mx-site="${p}" aria-pressed="${p === site}">${i ? t('듀크', 'Duke') : t('브르노', 'Brno')}</button>`).join('')}</div></div>
         <small>${row.people + t('명', ' people') + ' · ' + row.issued.toLocaleString('en-US') + t('개 시점', ' issues') + ' · ' + (stress ? t('인위적 결측', 'Artificial gaps') : t('첫날 이후', 'After day one'))}</small>
         <div class="mx-stats">${cell(fit[0], title('stream', t))}${cell(fit[1], title('window', t))}${stress ? cell('hold', t('마지막 값', 'Last pair')) : cell('linear', t('기존 개인 보정', 'Prior correction'))}</div>
         ${!basic() || stress ? `<small>${t('상태 유지 − 최근 2시간', 'Continuous − last 2 h')} ${diff(x.change, 4)}<br>95% [${x.limits.map((v) => diff(v, 4)).join(', ')}]</small>` : ''}
         <small>${t('모든 일정은 숨겼습니다. 혈당과 심박의 평균 절대오차를 각각 20과 15로 나누고 30·60·120분을 평균했습니다. 작을수록 좋습니다.', 'All logs hidden. Mean absolute errors at 30, 60 and 120 min scaled by 20 for glucose and 15 for pulse. Lower is better.')}</small>
         ${stress ? `<small>${t('마지막 한 시간의 관측을 가린 실험입니다. 장기 통계가 있는 모델만 평가했습니다.', 'The artificial gap experiment evaluated only the fits with slow statistics.')}</small>` : ''}`;
    }
    function draw() {
      if (!visible() || !available() || !ctx) return;
      const actual = $('truth').checked ? tape.outcomes(record.time, 0) : null;
      const reset = $('reset').checked;
      const i = minute / 5 - 1;
      const mark = stamp(tape.now + record.time + minute);
      const age = snapshot.state.age;
      const stats = R.levels(snapshot.state);
      const clock = mark + ' · +' + minute + min;
      text('clock', clock);
      $('minute').value = minute;
      $('minute').setAttribute('aria-valuetext', clock);
      for (const b of el.querySelectorAll('[data-mx-min]'))
        b.setAttribute('aria-pressed', String(+b.dataset.mxMin === minute));
      $('state').innerHTML = axes
        .map((key, k) => {
          const z = stats?.[k],
            v = S.RolloutData.model.center[k] + snapshot.state.level[k] * S.RolloutData.model.scale[k];
          return `<div><span>${l.name(key)}</span><b>${num(v)} <small>${step(k)}</small></b><small>${z ? t('가중 평균 ', 'Weighted mean ') + num(z.mean) : t('요약 통계 제외', 'No slow summary')}</small></div>`;
        })
        .join('');
      const complete = age[0] === 0 && age[1] === 0;
      const past = record.series.slice(-24);
      const availablePairs = past.filter((a) => a.every(Number.isFinite)).length;
      const note = complete
        ? t('마지막 구간 사용', 'Current pair')
        : t('마지막 관측 ' + 5 * Math.max(...age) + '분 전', 'Last pair ' + 5 * Math.max(...age) + ' min ago');
      text(
        'ready',
        note +
          ' · ' +
          t(
            '최근 2시간에 두 값 모두 있는 구간 ' + availablePairs + '/24',
            'Paired bins in last 2 h · ' + availablePairs + '/24',
          ),
      );
      const deltaLabel = t('상태 유지 − 최근 2시간', 'Continuous − last 2 h');
      $('legend').innerHTML =
        ['past', 'stream', 'window', ...(reset ? ['reset'] : []), ...(actual ? ['actual'] : [])]
          .map((k) => tag(k, t))
          .join('') + `<span class="mx-key">Δ = ${deltaLabel}</span>`;
      for (const [k, node] of plots.entries()) {
        const row = (key) => paths[key][i][k];
        const gap = row('stream') - row('window');
        $('value-' + k).innerHTML =
          `<strong aria-label="${title('stream', t)} ${num(row('stream'), 2)}">${num(row('stream'), 2)}</strong><strong aria-label="${title('window', t)} ${num(row('window'), 2)}">${num(row('window'), 2)}</strong><b title="${deltaLabel}">Δ ${diff(gap, 2)}</b>`;
        const outcomes = [];
        if (reset) outcomes.push(t('앞선 기억 삭제 ', 'Reset ') + num(row('reset'), 2));
        if (actual) outcomes.push(t('이후 관측 ', 'Later reading ') + num(actual[i][k]));
        if (!outcomes.length)
          outcomes.push(
            t('상태 유지 · 최근 값 대비 ', 'Continuous vs last reading ') +
              diff(row('stream') - row('hold'), 2) +
              ' ' +
              step(k),
          );
        text('about-' + k, outcomes.join(' · '));
        node.innerHTML = Plot.chart(
          { record, predictions: paths, actual, reset },
          k,
          minute,
          node.clientWidth,
          node.clientHeight,
        );
      }
      // Align the first and last thumb positions to the five-minute and
      // two-hour forecast locations. Both charts have the same time axis.
      const range = $('minute').parentElement;
      const svg = plots[1].querySelector('svg');
      const rect = svg.getBoundingClientRect();
      const frame = range.getBoundingClientRect();
      const scale = rect.width / svg.viewBox.baseVal.width;
      const start = scale * +svg.dataset.start;
      const end = scale * +svg.dataset.end;
      range.style.setProperty('--mx-start', rect.left - frame.left + start + (end - start) / 24 - 7.5 + 'px');
      range.style.setProperty('--mx-edge', frame.right - rect.left - end - 7.5 + 'px');
      gate();
    }

    const forget = () => {
      paths = snapshot = null;
      for (const k of [
        'value-0',
        'value-1',
        'plot-0',
        'plot-1',
        'about-0',
        'about-1',
        'ready',
        'state',
        'legend',
        'clock',
      ])
        $(k).replaceChildren();
    };
    function forecast() {
      if (!snapshot || !visible() || pending || reading) return;
      const bins = actions();
      paths = Tape.compare(snapshot, bins);
      const unsafe = S.WorldRollout.outsideChannels(
        paths.stream,
        paths.window,
        ...($('reset').checked ? [paths.reset] : []),
      );
      toggle(
        'status',
        unsafe.length
          ? t(
              '일부 예측이 학습 자료의 센서 범위를 벗어났습니다.',
              'Some estimates are outside the sensor range in training.',
            )
          : '',
        true,
      );
      study();
      draw();
    }
    async function refresh() {
      if (!ctx || !tape || !visible() || reading) return;
      const token = ++revision;
      const stop = () => token !== revision || signal.aborted;
      const at = tape.slots[cursor];
      pending = true;
      if (!tape.history(at).facts.restorable) restore = 12;
      record = tape.history(at, restore);
      labels();
      gate();
      try {
        const pass = await run.loadAsync(record, basic(), {
          stop,
          progress: (q) => {
            forget();
            toggle('status', t('이력 계산 중 ', 'Processing history ') + num(100 * q, 0) + '%');
          },
        });
        if (stop()) return;
        snapshot = pass;
        pending = false;
        forecast();
      } catch {
        if (stop()) return;
        pending = false;
        forget();
        toggle('status', t('시각과 측정 범위를 확인하세요.', 'Check time alignment and readings.'), true);
        gate();
      }
    }
    function bind(next, local) {
      tape = next;
      fromFile = local;
      cursor = tape.slots.length - 1;
      run.clear();
      restore = 12;
      $('truth').checked = false;
      toggle('message', '');
      if (local) mode = 'H';
      refresh();
    }
    const starter = () => {
      $('hours').value = '48';
      axes.forEach((key, k) => {
        const input = $('level-' + k);
        input.value = String(Math.round(ctx.run.person[key]));
      });
      fixed = false;
    };
    function synth() {
      reading = false;
      request++;
      try {
        const levels = axes.map((_, i) => $('level-' + i).valueAsNumber);
        const dataset = Tape.practice(ctx.forecast.history, levels, +$('hours').value);
        bind(Tape.open(dataset, ctx.forecast.clock), false);
      } catch {
        revision++;
        forget();
        pending = false;
        fromFile = false;
        tape = record = null;
        run.clear();
        $('practice').hidden = false;
        $('truth-label').hidden = true;
        for (const b of el.querySelectorAll('[data-mx-restore]')) b.disabled = true;
        $('seek').hidden = true;
        for (const k of [
          'stamp',
          'duration',
          'span',
          'events',
          'ready',
          'public',
          'policy',
          'caps',
          'gap',
          'origin',
          'explain',
          'prior-0',
          'prior-1',
        ])
          text(k, '');
        $('plans').disabled = true;
        toggle(
          'message',
          t(
            '현재 이력이 센서 범위를 벗어났습니다. 유효한 CSV로 열 수 있습니다.',
            'Current history is outside the allowed range. Try a valid CSV.',
          ),
          true,
        );
        toggle('status', t('사용 가능한 센서 기록이 없습니다.', 'No eligible sensor history.'), true);
        gate();
      }
    }
    async function upload(file) {
      const token = ++request;
      const stop = () => token !== request || signal.aborted;
      reading = true;
      revision++;
      pending = false;
      gate();
      toggle('message', t('이력을 확인합니다.', 'Checking history.'));
      try {
        if (file.size > S.SensorReplay.MAX_BYTES) throw new RangeError('size');
        const contents = await file.text();
        if (stop()) return;
        const next = Tape.open(S.SensorReplay.parse(contents), ctx.forecast.clock);
        reading = false;
        bind(next, true);
      } catch (err) {
        if (stop()) return;
        reading = false;
        const failed =
          err.message === 'coverage'
            ? t('예측 가능한 시점이 없습니다.', 'No eligible issue.')
            : err.message === 'duplicate'
              ? t('같은 시각과 센서의 기록이 중복됐습니다.', 'Duplicate sensor and time.')
              : t('양식, 시간과 수치 범위를 확인하세요.', 'Check format, time and value limits.');
        toggle('message', failed + (tape ? t(' 이전 이력은 유지합니다.', ' Previous history kept.') : ''), true);
        if (tape) refresh();
        gate();
      }
    }
    // The parent may replace or release its CSV while the tab is hidden.
    // Keep a separately opened long record independent of the parent.
    function invalidate() {
      if (!ctx) return;
      revision++;
      request++;
      if (reading) toggle('message', '');
      reading = pending = false;
      ctx = null;
      forget();
      if (!fromFile) {
        run.clear();
        tape = record = null;
        for (const k of ['span', 'explain', 'stamp', 'duration']) text(k, '');
      }
    }
    function show(live, h) {
      $('desk').hidden = !live;
      if (!live) {
        revision++;
        request++;
        if (reading) toggle('message', '');
        reading = pending = false;
        return;
      }
      const next = context();
      minute = h;
      const updated = ctx?.forecast !== next.forecast;
      ctx = next;
      if (updated) {
        mode = ctx.edited ? 'B' : 'H';
        if (!fromFile || !tape || tape.now !== ctx.forecast.clock) {
          starter();
          synth();
          return;
        }
      }
      if (tape) refresh();
      else synth();
    }
    function position(m) {
      minute = Math.max(5, Math.min(120, Math.round(m / 5) * 5));
      move(minute);
      draw();
    }
    function seek(pos) {
      if (!tape || !fromFile || reading) return;
      cursor = Math.max(0, Math.min(tape.slots.length - 1, pos));
      restore = 12;
      mode = 'H';
      refresh();
    }
    function records(key) {
      if (!visible() || !ctx) return null;
      const blob = (ext, src, label = 'forecast') => ({
        name: 'hwm-memory-' + label + '.' + ext,
        blob: new Blob([src], { type: ext === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }),
      });
      if (key === 'roll-mx-template') return blob('csv', S.SensorReplay.template(), 'input');
      if (!available()) return null;
      if (key === 'roll-mx-model')
        return blob('json', JSON.stringify([models[snapshot.name], models[snapshot.window]]), 'models');
      if (key === 'roll-mx-csv') {
        const keys = outputs.filter((k) => k !== 'hold' && (k !== 'reset' || $('reset').checked));
        const header = [
          'stream_sha256',
          'window_sha256',
          'issue_min',
          'history_min',
          'restored_min',
          'schedule',
          'horizon_min',
          ...keys.flatMap((k) => [k + '_glucose_mg_dl', k + '_pulse_bpm']),
        ];
        const rows = paths.stream.map((_, i) => [
          models[snapshot.name].source_fit_sha256,
          models[snapshot.window].source_fit_sha256,
          record.time,
          record.time - record.start,
          restore * 5,
          mode,
          (i + 1) * 5,
          ...keys.flatMap((k) => paths[k][i]),
        ]);
        return blob('csv', [header, ...rows].map((z) => z.join(',')).join('\r\n') + '\r\n');
      }
      return null;
    }

    on($('edit'), 'click', openEdit);
    on($('open'), 'click', () => $('file').click());
    on($('file'), 'change', () => {
      const file = $('file').files[0];
      $('file').value = '';
      if (file) upload(file);
    });
    on($('default'), 'click', () => {
      starter();
      mode = ctx.edited ? 'B' : 'H';
      synth();
    });
    for (const id of ['hours', 'level-0', 'level-1'])
      on($(id), id === 'hours' ? 'change' : 'input', () => {
        fixed = true;
        synth();
      });
    on($('cut'), 'input', () => seek($('cut').valueAsNumber));
    on($('prev'), 'click', () => seek(cursor - 1));
    on($('next'), 'click', () => seek(cursor + 1));
    on($('latest'), 'click', () => tape && seek(tape.slots.length - 1));
    on($('reset'), 'change', forecast);
    on($('truth'), 'change', draw);
    on($('basic'), 'change', refresh);
    on($('minute'), 'input', () => position($('minute').valueAsNumber));
    on($('plans'), 'change', () => {
      mode = $('plans').value;
      forecast();
    });
    on($('public'), 'click', (event) => {
      const b = event.target.closest('[data-mx-site]');
      if (b) {
        site = b.dataset.mxSite;
        study();
        $('public').querySelector('[aria-pressed=true]').focus({ preventScroll: true });
      }
    });
    for (const b of el.querySelectorAll('[data-mx-restore]'))
      on(b, 'click', () => {
        restore = +b.dataset.mxRestore;
        refresh();
      });
    for (const b of el.querySelectorAll('[data-mx-min]')) on(b, 'click', () => position(+b.dataset.mxMin));
    const resize = new ResizeObserver(draw);
    for (const plot of plots) {
      resize.observe(plot);
      const locate = (e) => {
        const svg = plot.querySelector('svg');
        if (!svg || !available()) return;
        const { left, width } = svg.getBoundingClientRect();
        const p = ((e.clientX - left) * svg.viewBox.baseVal.width) / width;
        position((120 * (p - Number(svg.dataset.start))) / (Number(svg.dataset.end) - Number(svg.dataset.start)));
      };
      on(plot, 'pointerdown', (e) => {
        if (e.isPrimary && e.button === 0) {
          plot.setPointerCapture(e.pointerId);
          locate(e);
        }
      });
      on(plot, 'pointermove', (e) => {
        if (plot.hasPointerCapture(e.pointerId)) locate(e);
      });
    }
    return {
      show,
      invalidate,
      records,
      active: visible,
      canCompare: () => visible() && available() && !button('pair').disabled,
      dispose() {
        revision++;
        request++;
        resize.disconnect();
        run.clear();
        tape = ctx = paths = snapshot = record = null;
        $('file').value = '';
        forget();
      },
    };
  }
  S.StreamLab = Object.freeze({ stage, controls, create });
})(globalThis.HWMStudio);
