/* Display aggregate studies or a separately loaded journal. Visible text
 * comes from bundled labels, bounded numbers and study summaries only.
 */
(function (S) {
  'use strict';
  const methods = (t) => ({
    fixed: t('공용 모델', 'Fixed'),
    offset: t('평균 보정', 'Offset'),
    context: t('센서와 시각', 'Context'),
    action: t('행동까지 반영', 'Add actions'),
  });
  const select = (id, label, items, initial) =>
    `<label>${label}<select id="lc-${id}">${Object.entries(items)
      .map(([k, text]) => `<option value="${k}" ${String(initial) === k ? 'selected' : ''}>${text}</option>`)
      .join('')}</select></label>`;
  const button = (id, label, cls = '') => `<button type="button" data-lc="${id}" class="${cls}">${label}</button>`;
  const n = (x, p = 2) => (x == null ? '—' : x.toFixed(p));
  const percent = (x) => (x == null ? '—' : (100 * x).toFixed(1) + '%');
  const sign = (x) => (x >= 0.0005 ? '+' : '') + n(Math.abs(x) < 0.0005 ? 0 : x, 3);
  const interval = ([v, a, b]) => `<strong>${sign(v)}</strong> <small>[${sign(a)}, ${sign(b)}]</small>`;
  const cols = (cells, tag = '') =>
    `<div class="lc-cells ${tag}">${cells.map((x) => `<span>${x}</span>`).join('')}</div>`;
  const menu = (t) => ({
    meal: t('최근 탄수화물 10 g 이상', 'Recent intake ≥10 g carbs'),
    other: t('최근 탄수화물 10 g 미만', 'Recent intake <10 g carbs'),
    active: t('최근 활동 10분 이상', 'Recent activity ≥10 min'),
    later: t('24시간 경과 후 전체', 'All after 24 hours'),
    first: t('첫 24시간', 'First 24 hours'),
    all: t('전 기간', 'All times'),
  });
  function markup(t) {
    return `<section id="tl-personal" hidden>
      <div class="lc-head">
        <div><span class="ic-sub">${t('센서 예측 · 기록별 학습', 'Sensor forecasts · Local learning')}</span>
        <h3>${t('지난 오차로 다음 예측을 고치면?', 'Can earlier errors improve the next forecast?')}</h3></div>
        <div class="tl-room">${button('study', t('연구 결과', 'Study results'))}${button('private', t('내 기록으로 학습', 'Use my readings'))}</div>
      </div>
      <div class="lc-controls">
        ${select('channel', t('신호', 'Signal'), { glucose: t('센서 혈당', 'CGM'), pulse: t('맥박', 'Pulse') }, 'glucose')}
        ${select('lead', t('예측 거리', 'Lead'), Object.fromEntries(S.PersonalReadout.leads.map((v) => [v, v + t('분 뒤', ' min ahead')])), 30)}
        <div id="lc-which">${select('sample', t('채점할 시점', 'Test issues'), menu(t), 'meal')}</div>
        <span id="lc-unit"></span>
      </div>
      <div id="lc-study">
       <p id="lc-criteria"></p>
       <div id="lc-sites" class="lc-grid" aria-live="polite"></div>
       <p>${t('모든 보정은 같은 공용 예측에서 출발합니다. 평균 보정은 지금까지의 오차만, 센서와 시각은 현재 값과 최근 평균·예상 변화·시각도 봅니다. 마지막 방법은 직전 30분의 영양소·활동·수면을 더 봅니다. 듀크에는 활동과 수면 기록이 없습니다.', 'All corrections start with the same frozen forecast. Offset learns a mean error. Context adds current and recent levels, predicted change and time of day. The final fit also sees nutrients, movement and sleep in the preceding half hour. Duke has no activity or sleep logs.')}</p>
       <details><summary>${t('목표 90% 구간의 실제 포함률과 폭', 'Coverage and width at a 90% target')}</summary>
        <div id="lc-intervals" class="lc-grid"></div>
        <p>${t('폭은 구간의 전체 길이입니다. WIS는 중심 오차와 폭, 구간 밖으로 벗어난 거리를 더해 매깁니다. 낮을수록 좋습니다. 구간 조절은 이전 실제 오차와 원래 반폭의 비율을 학습한 실험입니다.', 'Width is the full interval. The weighted interval score (WIS) penalizes point error, wide bands and misses. Lower is better. Rescaling learns from previous absolute errors relative to the original half-width.')}</p>
       </details>
       <details><summary>${t('내 계수가 더 좋은가? 오래된 기록도 도움이 되는가?', 'Whose correction helps? Does older history add value?')}</summary>
         <p>${t('아래 두 추가 분석은 첫날 이후, 최근 탄수화물 10 g 이상, 30분 뒤 센서 혈당으로 고정했습니다. 위의 선택과 별개입니다.', 'Both follow-ups below use 30-minute CGM after day one with ≥10 g of recent carbohydrate, regardless of the selectors above.')}</p>
         <div id="lc-follow" class="lc-grid"></div>
         <p>${t('음수는 앞 방법의 오차가 더 작다는 뜻입니다. 계수 교환은 같은 공용 가중치를 쓴 사람끼리만 했습니다. 이 결과로 개인의 음식 섭취 효과를 알 수 없습니다.', 'Negative favors the first method. Exchanges used only people with the same underlying network. The results cannot establish an individual treatment effect.')}</p>
       </details>
       <p class="lc-source">${t('사람별로 오차를 평균한 뒤 같은 비중을 줬습니다. 대괄호는 참가자 10,000회 복원 추출의 95% 구간입니다. 공개 자료의 탐색 분석으로 임상에 쓸 수 없습니다.', 'Equal person weights after averaging their errors. Brackets show 95% intervals from 10,000 participant resamples. Exploratory secondary analyses. No clinical use.')}<br>
       BUT CGM · Šaclová et al. · 10.13026/hv8f-3w60 · CC BY 4.0 &nbsp; / &nbsp; BIG IDEAs · Cho et al. · 10.13026/aw6y-fc44 · ODC-By 1.0 &nbsp; / &nbsp; tools/evidence/LOCAL.md</p>
      </div>
      <div id="lc-private" hidden>
        <aside class="lc-panel">
          <h4>${t('실측 기록 한 명분', 'One measured record')}</h4>
          <p>${t('파일과 보정값은 이 창 안에만 있습니다. 공용 모델과 3D 수치는 바뀌지 않습니다.', 'Files and updates stay in this dialog. Shared weights and the 3D simulation stay unchanged.')}</p>
          ${select('source', t('기록 선택', 'Input'), { journal: t('기록 이어가기 탭', 'Journal tab'), csv: t('센서와 행동 CSV', 'Sensor and action CSV') }, 'journal')}
          <div id="lc-current"><p id="lc-state"></p>${button('journal', t('기록 열기 또는 새로 시작', 'Open or start a journal'))}</div>
          <div id="lc-files" hidden>
            <label>${t('센서 기록', 'Sensor history')}<input id="lc-sensor" type="file" accept=".csv,text/csv"></label>
            <label>${t('행동 기록 · 선택', 'Action log · optional')}<input id="lc-diary" type="file" accept=".csv,text/csv"></label>
            <label>${t('CSV의 0분에 해당하는 시각', 'Local time at minute zero')}<input id="lc-clock" type="time" value="08:00" step="300"></label>
            <details><summary>${t('양식과 입력 규칙', 'Formats and rules')}</summary>
            <p>${t('기준 0분까지를 음수 분으로 씁니다. 센서는 5분 칸의 종료 분과 받은 분, CGM과 맥박입니다. 비어 있는 신호는 빈칸으로 둡니다.', 'Use nonpositive minutes up to zero. Sensors need the 5-minute bin end, receipt minute, CGM and pulse. Leave missing channels blank.')}</p>
            <p>${t('행동은 받은 분, 시작 분, 종류, 길이(분), 탄수화물·지방·단백질(g)입니다. 음식 외에는 영양소를 비웁니다. 두 파일은 같은 0분을 씁니다.', 'Actions list receipt, start, kind, duration in minutes, and grams of carbohydrate, fat and protein. Leave grams blank for non-meals. Files share minute zero.')}</p>
            <code>meal · walk · run · cycle · strength · other · sleep</code>
            <div class="tl-room">${button('sensor-template', t('센서 양식', 'Sensor CSV'))}${button('diary-template', t('행동 양식', 'Action CSV'))}</div>
            </details>
          </div>
          <label class="tl-toggle"><input id="lc-confirm" type="checkbox"><span>${t('가상 값이 섞이지 않은 실측 이력입니다.', 'This record contains measurements with no simulated readings.')}</span></label>
          <div class="tl-room">
           ${button('fit', t('이 기기에서 학습', 'Fit locally'), 'ic-action')}
           ${button('clear', t('보정 지우기', 'Clear fit'))}
          </div>
          <p id="lc-message" role="status"></p>
        </aside>
        <div>
         <div id="lc-empty" class="lc-panel">
          <h4>${t('결과가 도착할 때마다 한 번만', 'One update when each result arrives')}</h4>
          <ol>
            <li>${t('센서 혈당과 맥박의 5분 이력이 필요합니다. 직전 두 시간에 각각 18칸 이상, 마지막 칸에는 두 값이 있어야 합니다.', 'Use 5-minute CGM and pulse readings. Each needs 18 of the past 24 bins, with both in the last bin.')}</li>
            <li>${t('이후 계획을 가리고 예측을 발행하세요. CSV는 매시 정각과 30분에 자동으로 발행합니다. 같은 시각과 예측 거리는 첫 예측만 씁니다.', 'Hide future plans when issuing. CSV replay issues on the hour and half hour. Only the first eligible issue per time and lead counts.')}</li>
            <li>${t('측정이 도착하면 과거 예측의 오차로 다음 보정값을 배웁니다. 첫 결과를 받기 전까지는 공용 모델과 같습니다.', 'When a reading arrives the error on its earlier forecast trains the next correction. Before the first outcome the estimate equals the fixed forecast.')}</li>
          </ol>
          <p>${t('개인 결과는 연구용입니다. 진단, 치료 또는 섭취·운동량 결정에 사용할 수 없습니다.', 'For research only. Do not use for diagnosis, treatment, or food and exercise decisions.')}</p>
         </div>
         <div id="lc-person" class="lc-panel" hidden>
           <div id="lc-about"></div>
           <div id="lc-now" aria-live="polite"></div>
           <div id="lc-plot"></div>
           <div class="lc-slider">${button('back', '−1')}<input type="range" id="lc-slide" min="0" step="1" aria-label="${t('당시 예측으로 이동', 'Inspect original issue')}">${button('next', '+1')}${button('end', t('최신', 'Latest'))}</div>
           <p id="lc-selected"></p>
           <div class="tl-room">${button('outcome', t('이 예측의 이후 결과 확인', 'Check the later outcome'))}</div>
           <p id="lc-outcome" role="status"></p>
           <div id="lc-errors"></div>
           <p>${t('당시에 받은 값만 채점합니다. 구간은 공용 모델의 반폭을 유지합니다. 목표 포함률 90%는 보장되지 않습니다. 이후에 받은 값은 다음 예측부터 학습에 쓰며 전신 모형에는 전달하지 않습니다. 연구용으로만 사용하세요.', 'Only results received by this point count. Bands use the original half-width. Target coverage of 90% is not guaranteed. Later results train subsequent forecasts only. Organ models stay separate. Research use only.')}</p>
           <div class="tl-room">${button('download', t('개인 기록 JSON 저장', 'Save private journal'))}${button('open', t('이 기록 이어가기', 'Continue in Journal'))}</div>
           <p>${t('저장 파일에는 측정값과 행동이 포함됩니다. 다시 열면 이전 예측에서 보정을 재계산할 수 있습니다.', 'Files contain measurements and actions. Reopen to rebuild the fit from its original forecasts.')}</p>
         </div>
        </div>
      </div>
    </section>`;
  }

  const siteName = (k, t) => (k === 'brno' ? t('브르노', 'Brno') : t('듀크', 'Duke'));
  function population(t, get, key) {
    const brief = (a, b) => `${a}${t('명', ' people')} · ${b.toLocaleString('en-US')}${t('건', ' scored')}`;
    const sample = key.split('/')[2];
    get('criteria').textContent =
      (['first', 'all'].includes(sample) ? '' : t('첫 24시간 이후 · ', 'After 24 h · ')) +
      t(
        '직전 30분에 기록된 양과 활동 기준입니다. 선택한 조건은 채점에만 적용합니다.',
        'Intakes and activity refer to the preceding half hour. Filters affect scoring only.',
      );
    const sites = ['brno', 'duke'];
    const table = sites.map((k) => S.PersonalData[k].rows[key]);
    const maximum = Math.max(0.1, ...table.flatMap((row) => (row.mae ? [row.hold, ...row.mae] : [])));
    const labels = [t('직전 값', 'Last value'), ...Object.values(methods(t))];
    get('sites').innerHTML = table
      .map((r, i) => {
        if (sites[i] === 'duke' && sample === 'active')
          return `<article class="lc-panel"><h4>${siteName(sites[i], t)}</h4><p>${t('활동 일지가 없어 이 조건을 평가할 수 없습니다.', 'No activity diary is available for this test.')}</p></article>`;
        const head = `<div class="lc-title"><h4>${siteName(sites[i], t)}</h4><span>${brief(r.people, r.scored)}</span></div>`;
        if (!r.mae)
          return `<article class="lc-panel">${head}<p>${t('10명 미만으로 표시하지 않습니다.', 'Suppressed below ten people.')}</p></article>`;
        const bars = [r.hold, ...r.mae]
          .map(
            (value, j) =>
              `<div class="lc-bar"><span>${labels[j]}</span><i><b style="width:${(100 * value) / maximum}%"></b></i><strong>${n(value, 3)}</strong></div>`,
          )
          .join('');
        const delta = (label, a) => `<div class="lc-delta"><span>${label}</span><span>${interval(a)}</span></div>`;
        return `<article class="lc-panel">${head}
          <p>${t('평균 절대오차 · 낮을수록 좋음', 'Mean absolute error · lower is better')}</p>
          ${bars}
          <div class="lc-diffs">
            ${delta(t('행동 − 센서와 시각', 'Actions − context'), r.vs_context)}
            ${delta(t('행동 − 공용', 'Actions − fixed'), r.vs_fixed)}
          </div>
          <p>${t('행동 입력으로 개선된 사람', 'Improved vs context')} <b>${r.vs_context[3]} / ${r.people}</b> &nbsp; · &nbsp; ${t('평균 학습 건수', 'Mean prior count')} ${n(r.prior, 1)}</p>
          </article>`;
      })
      .join('');
    const bands = [t('공용', 'Fixed'), t('행동', 'Actions'), t('행동 + 폭 조절', 'Actions + scale')];
    get('intervals').innerHTML = table
      .map((r, i) =>
        !r.bands
          ? ''
          : `<article class="lc-panel">
        <h4>${siteName(sites[i], t)}</h4>
        ${cols([t('보정', 'Model'), t('포함률', 'Covered'), t('폭', 'Width'), 'WIS'], 'lc-labels')}
        ${r.bands.map(([p, w, z], j) => cols([bands[j], percent(p), n(w), n(z)])).join('')}
      </article>`,
      )
      .join('');
    get('follow').innerHTML = sites
      .map((site) => {
        const { matched: m, length: h } = S.PersonalData[site];
        const change = (text, d) =>
          `<div class="lc-note"><b>${text}</b><span>${brief(d[0], d[1])}</span><div>${interval(d.slice(2))} mg/dL</div></div>`;
        return `<article class="lc-panel">
          <h4>${siteName(site, t)}</h4>
          ${change(t('96건 학습 후 본인 − 다른 사람의 행동 보정', '96 outcomes · own − borrowed action update'), m)}
          ${change(t('첫 192건 모두 − 그중 최근 96건', 'First 192 outcomes − last 96 of those'), h)}
        </article>`;
      })
      .join('');
  }
  function graph(host, l, state, origin) {
    if (!state || host.clientWidth < 20) return;
    const { t, at } = l;
    const rows = state.data.slice(-24);
    const w = host.clientWidth,
      h = 188,
      left = 40,
      right = w - 14,
      bottom = h - 26,
      top = 14;
    const vals = rows.flatMap((r) => [r.fixed.point, r.action.point, r.measured]).filter(Number.isFinite);
    const lo = Math.floor(Math.min(...vals) / 5) * 5 - 5,
      hi = Math.ceil(Math.max(...vals) / 5) * 5 + 5;
    const x = (i) => left + (right - left) * (rows.length > 1 ? i / (rows.length - 1) : 0.5);
    const y = (v) => bottom - ((bottom - top) * (v - lo)) / (hi - lo);
    const text = (x, y, label, anchor) =>
      `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="11" fill="#a5bdce">${label}</text>`;
    const dot = (i, v, r, color) => `<circle cx="${x(i)}" cy="${y(v)}" r="${r}" fill="${color}"/>`;
    const grid = Array.from({ length: 5 }, (_, i) => {
      const v = lo + (i * (hi - lo)) / 4;
      return (
        `<path d="M${left} ${y(v)}H${right}" stroke="#2c4355"/>` +
        text(left - 6, y(v) + 4, n(v, Number.isInteger(v) ? 0 : 1), 'end')
      );
    }).join('');
    const trace = (k, col, dashed) =>
      `<polyline fill="none" stroke="${col}" stroke-width="1.8" stroke-linejoin="round" stroke-dasharray="${dashed ? '4 3' : 'none'}" points="${rows.map((r, i) => x(i) + ',' + y(r[k].point)).join(' ')}"/>` +
      rows.map((r, i) => dot(i, r[k].point, 2.4, col)).join('');
    const first = rows[0],
      last = rows.at(-1);
    const dates =
      first === last
        ? text(x(0), h - 6, at(origin, last.end), 'middle')
        : text(left, h - 6, at(origin, first.end), 'start') + text(right, h - 6, at(origin, last.end), 'end');
    const unit = t('수신한 결과', 'Received');
    host.innerHTML = `<div class="lc-legend"><span>${t('공용', 'Fixed')}</span><span>${t('행동', 'Actions')}</span><span>${unit}</span></div>
     <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${t('최근 예측 순서로 본 공용·행동 보정과 도착한 측정값', 'Fixed and corrected forecasts and available outcomes, by issue order')}">${grid}${dates}
     ${trace('fixed', '#ffbc83', true)}${trace('action', '#70efd0', false)}
     ${rows.map((r, i) => (r.measured == null ? '' : dot(i, r.measured, 3.2, '#edf8ff'))).join('')}</svg>`;
  }
  function individual(t, state, unit) {
    const z = state.focus,
      summary = (label, value) => `<div>${label}<b>${n(value)}</b></div>`;
    const names = methods(t);
    const view = `<div class="lc-numbers">${summary(t('공용 모델', 'Fixed'), z.fixed.point)}${summary(t('행동 보정', 'Actions'), z.action.point)}${summary(t('구간 반폭', 'Half-width'), z.action.radius)}</div>`;
    const table =
      cols([t('보정', 'Model'), t('절대오차', 'MAE'), t('포함률', 'Covered'), 'WIS'], 'lc-labels') +
      state.values
        .map((v) =>
          cols([names[v.name], n(v.mae), percent(v.covered), n(v.wis)], v.name === 'action' ? 'lc-em' : ''),
        )
        .join('');
    const title = `<div class="lc-title"><h4>${t('그때까지 채점한 결과', 'Results available by then')}</h4><span>${state.values[0].n}${t('건', ' scored')} &nbsp;·&nbsp; ${unit}</span></div>`;
    return { view, table: title + table };
  }
  S.PersonalView = Object.freeze({ markup, individual, graph, population });
})(globalThis.HWMStudio);
