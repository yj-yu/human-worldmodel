/* Dynamic charts share a target clock. The side panel always reports
 * independent reference cohorts, never an estimate of the user's accuracy. */
(function (S) {
  'use strict';
  const U = S.Revision;
  const { num } = S.StreamChart;
  const modes = ['length', 'recovery', 'personal'];
  const method = (key, t) =>
    ({
      stream: t('상태 유지', 'Continuous'),
      summary: t('요약 10개', '10 summaries'),
      window: t('최근 2시간', 'Last 2 h'),
      fixed: t('기본 모델', 'Original'),
      archive: t('이전 예측', 'Archived'),
      prior_stream: t('이전 예측', 'Archived'),
      restart: t('다시 시작', 'Restart'),
      continue: t('이어서 갱신', 'Continue'),
      linear: t('개인 보정', 'Personalized'),
      offset: t('평균 보정', 'Offset'),
      raw: t('보정 전', 'Unadjusted'),
    })[key];
  const pair = (name, t) => {
    const [left, right] = name.split('-');
    const text = method(left, t) + ' − ' + method(right, t);
    if (name === 'stream-prior_stream') return t('상태 유지 · 갱신 전후', 'Continuous · after vs before');
    if (name === 'stream-archive') return t('상태 유지 − 이전 2시간 모델', 'Continuous − archived short model');
    return text;
  };
  const purpose = (t) =>
    `<div id="mx-purpose" class="pp-pills" role="group" aria-label="${t('비교할 내용', 'Comparison')}">${modes.map((key, i) => `<button type="button" data-mx-purpose="${key}">${[t('기억 길이', 'Memory'), t('예측 갱신', 'Reissue'), t('개인 학습', 'Adaptation')][i]}</button>`).join('')}</div>`;
  function controls(t) {
    const select = (id, label, keys, title) =>
      `<label class="pp-row" for="mx-${id}">${label}<select id="mx-${id}">${keys.map((k) => `<option value="${k}">${title(k, t)}</option>`).join('')}</select></label>`;
    return `<div id="mx-length-options" class="pp-box">
         ${select('reference', t('상태 유지와 비교', 'Compare against'), ['window', 'summary'], method)}
         <small id="mx-compare-note"></small>
       </div>
       <div id="mx-recovery-options" class="pp-box" hidden>
         ${select('method', t('두 예측', 'Forecast pair'), ['restart-archive', 'continue-archive', 'stream-prior_stream', 'stream-archive'], pair)}
         <small id="mx-archive-note"></small>
         <div id="mx-policies"></div>
       </div>
       <div id="mx-personal-options" class="pp-box" hidden>
         ${select('base', t('시작 모델', 'Starting model'), ['summary', 'stream', 'window', 'fixed'], method)}
         <div class="pp-pills" id="mx-rules">${['linear', 'offset'].map((k) => `<button type="button" data-mx-rule="${k}">${k === 'linear' ? t('상황별 보정', 'Contextual') : method(k, t)}</button>`).join('')}</div>
         <small id="mx-learn-note"></small>
         <div id="mx-observed"></div>
       </div>`;
  }
  const channels = (t) =>
    `<div id="mx-channel" class="pp-pills" hidden>${['both', 'glucose', 'pulse'].map((key, i) => `<button type="button" data-mx-channel="${key}">${[t('두 센서', 'Both'), t('혈당만', 'Glucose only'), t('심박만', 'Pulse only')][i]}</button>`).join('')}</div>`;
  const extra = (t) => `<details id="mx-explain-methods">
       <summary>${t('세 실험은 어떻게 다른가요?', 'How the three tests differ')}</summary>
       <p>${t('기억 길이에서는 전체 이력을 유지하거나, 마지막 두 시간만 보거나, 앞부분의 값 10개만 넘깁니다. 요약은 센서별 최근 값과 경과 시간, 가중합, 제곱합, 관측 수입니다. 각 방식은 따로 훈련했습니다.', 'Memory compares carrying a learned state, reading two hours, and starting those two hours with ten statistics. Per signal these are the last level and age, weighted sum, squared sum and count. Each fit was trained separately.')}</p>
       <p>${t('예측 갱신은 한 시간 전 A에서 낸 예측을 고정합니다. 지금 T부터 30분 뒤는 A에서 90분 뒤입니다. 다시 시작은 가장 오래된 한 시간을 버립니다. 이어서 갱신은 같은 모델로 그 시간을 보존합니다. 상태 유지는 기록의 처음부터 읽도록 훈련한 별도 모델입니다.', 'Reissue saves the forecast made one hour ago at A. Now T + 30 min is A + 90 min. Restart drops the oldest hour. Continue keeps it in the short model. Continuous uses a separate fit trained to carry the state from the start.')}</p>
       <p>${t('측정 시각이 A 이전이고 A 뒤에 도착한 값은 새 예측에서만 과거를 다시 계산합니다. 한 센서만 복구하면 다른 센서의 마지막 한 시간은 전부 가립니다. 실제 결측이 있으면 원본만 봅니다. 충분한 관측 없이 낸 예측은 실험용입니다.', 'Readings from at or before A that arrived later only update new forecasts. Single-sensor recovery hides the other channel for the hour. Incomplete records are shown as received. Predicting with sparse observations is a stress test.')}</p>
       <p>${t('개인 학습은 30분마다 두 센서 각각 18/24개 이상과 마지막 한 쌍이 있으면 예측합니다. 결과가 도착하면 그때 발행한 원래 예측과의 차이로 센서별·시차별 보정을 학습합니다. 신경망 가중치는 고정됩니다.', 'Adaptation issues every half hour with at least 18/24 readings per signal and a final pair. On arrival, learn from errors of the original predictions separately for each signal and lead. Neural weights stay fixed.')}</p>
       <p>${t('상황별 보정은 상수, 2시간 평균, 최근 값과 평균의 차이, 예상 변화량, 시각의 사인과 코사인을 씁니다. 표준화한 입력과 오차는 ±2, 보정은 ±1로 제한합니다. 릿지 벌점은 32입니다. 평균 보정은 상수만 씁니다.', 'Context uses a constant, the two-hour mean, latest minus mean, predicted change, sine and cosine of clock time. Standardized inputs and errors are capped at ±2, corrections at ±1. Ridge penalty 32. Offset uses only the constant.')}</p>
       <p>${t('공개 기록 비교는 둘째 날부터가 기본입니다. 논문의 평균은 시차와 센서별로 오차를 구하고 혈당은 20, 심박은 15로 나눈 뒤 사람별로 평균합니다. 95% 구간은 사람을 다시 뽑은 결과입니다. Glucdict는 현지 시각과 기록 폴더를 사용합니다. 폴더 13개가 사람 13명을 뜻하지는 않습니다.', 'Public comparisons start after day one unless labeled otherwise. Absolute errors by sensor and lead are divided by 20 for glucose and 15 for pulse, then averaged equally by person. 95% intervals resample people. Glucdict uses local time and folders as units. Thirteen folders need not be thirteen people.')}</p>
       <small>Sean Pikulin · Glucdict v1 · doi:10.6084/m9.figshare.25939312.v1 · CC BY 4.0 · ${t('센서 정렬 후 예측 오차 집계', 'Aligned sensor bins and aggregate forecast errors')} · docs/38-memory-study.md</small>
     </details>`;
  function study({ purpose, record, site, base, rule, comparison, restore, t, diff }) {
    const group = S.RevisionData.study[site],
      day = record.time - record.start >= 1440;
    let chosen, left, right, all, note, code;
    if (purpose === 'personal') {
      chosen = group.personal[day ? 'ordinary' : 'first_day'];
      left = rule;
      right = 'raw';
      all = [rule, 'raw', rule === 'linear' ? 'offset' : 'linear'];
      code = (k) => base + '_' + k;
      note = method(base, t) + ' · ' + (day ? t('첫날 이후', 'After day one') : t('첫 24시간', 'First 24 h'));
    } else if (purpose === 'recovery') {
      const natural = !record.facts.eligible;
      const incomplete = !record.facts.restorable;
      const selected = natural ? 'natural' : record.condition;
      chosen = group.recovery[selected];
      [left, right] = comparison.split('-');
      all = [left, right, left === 'restart' ? 'continue' : 'restart'];
      code = (k) => k;
      note = natural
        ? t('재발행 조건 미달', 'Ineligible at reissue')
        : incomplete
          ? t('별도 참조 · 모두 관측', 'Reference · complete')
          : selected === 'glucose'
            ? t('혈당만 복구', 'Only glucose')
            : selected === 'pulse'
              ? t('심박만 복구', 'Only pulse')
              : selected === 'all'
                ? t('모두 관측', 'All pairs')
                : t('마지막 ' + restore * 5 + '분 복구', 'Restored final ' + restore * 5 + ' min');
      note += t(' · 첫날 이후', ' · After day one');
    } else {
      chosen = group.state[restore === 12 ? 'ordinary' : String(restore)];
      left = 'stream';
      right = 'summary';
      all = ['stream', 'summary', 'window'];
      code = (k) => k;
      note = restore === 12 ? t('첫날 이후', 'After day one') : t('인위적 결측', 'Artificial gaps');
    }
    const unit = site === 'local' ? t('개 폴더', ' folders') : t('명', ' people');
    const a = chosen.changes[code(left) + '_minus_' + code(right)];
    const cell = (k) => `<div><span>${method(k, t)}</span><b>${num(chosen.mae[code(k)], 4)}</b></div>`;
    const sites = { brno: t('브르노', 'Brno'), duke: t('듀크', 'Duke'), local: 'Glucdict' };
    return `<div class="pp-row"><b>${t('공개 기록의 종합 오차', 'Public reference error')}</b>
     <div class="pp-pills">${Object.keys(sites)
       .map((k) => `<button type="button" data-mx-site="${k}" aria-pressed="${k === site}">${sites[k]}</button>`)
       .join('')}</div></div>
     <small>${note} · ${chosen.n + unit} · ${chosen.issued.toLocaleString('en-US') + t('개 시점', ' issues')}</small>
     <div class="mx-stats">${all.map(cell).join('')}</div>
     <small>${method(left, t)} − ${method(right, t)} ${diff(a.change, 4)}<br>95% [${a.limits.map((v) => diff(v, 4)).join(', ')}] · ${t('오차 감소 ', 'Lower in ') + a.improved + '/' + chosen.n}</small>
     <small>${t('일정 숨김 · 작을수록 좋음 · ', 'Plans hidden · lower is better · ')}${purpose === 'recovery' ? '30 · 60' : '30 · 60 · 120'}${t('분 평균', ' min mean')}</small>
     ${site === 'local' ? `<small>${t('Glucdict 현지 시각 · 폴더 수는 인원과 다를 수 있습니다.', 'Glucdict local clock · folders may not be distinct people.')}</small>` : ''}`;
  }
  function columns(caption, rows, t) {
    return `<table><caption>${caption}</caption><thead><tr><th scope="col">${t('모델', 'Model')}</th><th scope="col">mg/dL</th><th scope="col">bpm</th></tr></thead><tbody>${rows
      .map(
        ([name, g, h, tone]) =>
          `<tr${tone ? ' class="mx-' + tone + '"' : ''}><th scope="row">${name}</th><td>${num(g, 2)}</td><td>${num(h, 2)}</td></tr>`,
      )
      .join('')}</tbody></table>`;
  }
  function recovery(data, time, comparison, t) {
    const [left, right] = comparison.split('-');
    const rows = ['archive', 'restart', 'continue', 'prior_stream', 'stream'].map((k) => {
      const name =
        { archive: t('이전 · 2시간', 'Saved · short'), prior_stream: t('이전 · 상태 유지', 'Saved · long') }[k] ||
        method(k, t);
      return [name, ...data.paths[k][time / 5 - 1], k === left ? 'primary' : k === right ? 'secondary' : ''];
    });
    return columns(t('같은 시각의 예측 · +', 'Same target · +') + time + t('분', ' min'), rows, t);
  }
  function personal(log, frame, time, rule, t) {
    const cells = [0, 1].map((k) => U.scores(log, time, k, frame.at));
    const others = ['raw', 'linear', 'offset'].map((key) => [
      method(key, t),
      ...cells.map((z) => z[key]),
      key === rule ? 'primary' : key === 'raw' ? 'secondary' : '',
    ]);
    const count = cells.map((z) => z.n);
    return (
      columns(t('이때까지 확인한 평균 절대오차', 'Mean absolute error so far'), others, t) +
      `<small>+${time}${t('분', ' min')} · ${t('확인한 혈당 ', 'Glucose ') + count[0] + t('건, 심박 ', ' · pulse ') + count[1] + t('건', '')}${count.includes(0) ? t(' · 결과 대기 중', ' · awaiting outcomes') : ''}</small>`
    );
  }
  const csv = (header, rows) => [header, ...rows].map((r) => r.join(',')).join('\r\n') + '\r\n';
  const sensors = (keys) => keys.flatMap((k) => [k + '_glucose_mg_dl', k + '_pulse_bpm']);
  function download({ purpose, base, paths, record, frame }) {
    const sha = (k) => U.weights[k].source_fit_sha256;
    if (purpose === 'recovery') {
      const keys = ['archive', 'prior_stream', 'restart', 'continue', 'stream'];
      return csv(
        [
          'window_sha256',
          'stream_sha256',
          'archive_min',
          'reissue_min',
          'target_min',
          'archive_lead_min',
          'reissue_lead_min',
          'visibility',
          ...sensors(keys),
        ],
        paths.archive.map((_, i) => {
          const lead = (i + 1) * 5;
          return [
            sha('window'),
            sha('stream'),
            record.anchor.time,
            record.time,
            record.time + lead,
            lead + 60,
            lead,
            record.condition,
            ...keys.flatMap((k) => paths[k][i]),
          ];
        }),
      );
    }
    return csv(
      ['model_sha256', 'base', 'issue_min', 'target_min', 'horizon_min', ...sensors(['raw', 'offset', 'linear'])],
      frame.fixed.map((v, i) => [
        sha(base),
        base,
        record.time,
        record.time + (i + 1) * 5,
        (i + 1) * 5,
        ...v,
        ...frame.offset[i],
        ...frame.linear[i],
      ]),
    );
  }
  S.RevisionView = Object.freeze({
    purpose,
    method,
    pair,
    controls,
    channels,
    extra,
    study,
    recovery,
    personal,
    download,
  });
})(globalThis.HWMStudio);
