(function (S) {
  'use strict';
  const M = S.Prior,
    V = S.WorldView,
    { icon } = V;
  const title = (t) => t('검사 기억 · 두 방문의 혈당', 'Visit memory · Two glucose tests');
  const names = (t) => [t('혈당', 'Glucose'), t('인슐린', 'Insulin')];
  const units = ['mg/dL', 'µIU/mL'];
  const fmt = (x) => (Math.abs(x) > 100000 ? x.toExponential(2) : x.toFixed(2));
  const sign = (x) => (Math.abs(x) < 0.005 ? '0.00' : (x > 0 ? '+' : '−') + fmt(Math.abs(x)));
  const when = (t, k) => (k ? k * 30 + t('분', ' min') : t('공복', 'Fasting'));
  const btn = (id, label, body = label, cls = '') =>
    `<button type="button" data-vm="${id}" class="${cls}" title="${label}" aria-label="${label}">${body}</button>`;
  const tool = (k, label, i = k) => btn(k, label, icon(i, 16), 'vm-tool');
  const group = (id, label, items) =>
    `<div class="vm-group" id="vm-${id}" role="group" aria-label="${label}">${items.map((v, i) => btn(id + i, v)).join('')}</div>`;
  const methods = (t) => ({
    prior: t('혈당과 인슐린 반응', 'Both responses'),
    iv_glucose: t('혈당 반응', 'Glucose response'),
    iv_insulin: t('인슐린 반응', 'Insulin response'),
    early: t('2~10분 반응', '2–10 min response'),
    late: t('10~30분 반응', '10–30 min response'),
    average: t('2~30분 평균', '2–30 min mean'),
    fasting: t('두 방문의 공복', 'Both fasting pairs'),
    oral: t('오늘 경구 검사만', 'Oral visit only'),
  });
  const select = (t, id, label, keys) =>
    `<label><span>${label}</span><select id="vm-${id}">${keys.map((k) => `<option value="${k}">${methods(t)[k]}</option>`).join('')}</select></label>`;
  const hint = (t) =>
    t(
      '정맥 5분 인슐린 27, 경구 공복 혈당 98 인슐린 11, 30분 혈당 163 인슐린 62',
      'IV 5 min insulin 27, oral fasting glucose 98 insulin 11, 30 min glucose 163 insulin 62',
    );
  function stage(t) {
    return `<div class="vm-study">
  <div class="vm-strip">${group('view', t('검사 경로', 'Visit'), [t('두 경로', 'Paired'), t('정맥', 'IV'), t('경구', 'Oral')])}
   <span>${btn('flow', t('방향 표식', 'Route guides'), icon('pulse', 15) + t('경로', 'Paths'))}</span></div>
  <div class="vm-window">
   <div id="vm-surface" tabindex="0" role="group" aria-label="${t('두 검사 경로 3D. 드래그 또는 방향키로 회전, 더하기와 빼기로 확대 및 축소', '3D routes. Drag or use arrow keys to turn, plus or minus to zoom')}">
    <div id="vm-canvas"></div><span id="vm-wait">${t('해부 구조 불러오는 중', 'Loading anatomy')}</span>
    <svg id="vm-overlay" aria-hidden="true"></svg>
    <span class="vm-cap vm-iv">${t('이전 · 정맥', 'Earlier · IV')}</span>
    <span class="vm-cap vm-oral">${t('오늘 · 경구', 'Today · Oral')}</span>
   </div>
   <div class="vm-tools">
     ${tool('zoom-out', t('축소', 'Zoom out'), 'remove')}${tool('zoom-in', t('확대', 'Zoom in'), 'add')}
     ${tool('pan', t('화면 이동', 'Pan'), 'hand')}${tool('home', t('시점 복원', 'Home view'), 'reset')}
   </div>
   <div class="vm-pop">${tool('pop', t('두 경로 확대', 'Explore both routes'), 'focus')}</div>
  </div>
  <div class="vm-strip vm-bottom">${group('mode', t('레이어', 'Layers'), [t('복합', 'Layers'), t('혈관', 'Vessels'), t('주변 조직', 'Tissue')])}<small id="vm-picked"></small></div>
 </div>`;
  }
  function forecast(t) {
    const until = t('현재 경구 검사', 'Current oral test');
    return `<div id="vm-forecast">
   <div class="vm-strip vm-topline">
    <div><small id="vm-now"></small><div class="vm-big"><strong id="vm-primary">—</strong><span id="vm-unit"></span></div></div>
    ${group('signal', t('측정 항목', 'Signal'), names(t))}
   </div>
   <div class="vm-strip vm-changes"><span><b id="vm-a"></b><b id="vm-b"></b></span><strong id="vm-change"></strong></div>
   <div id="vm-chart"><svg id="vm-curves" role="img"></svg></div>
   <div class="vm-strip vm-keys"><small>${t('● 관측　◇ 예측', '● Observed　◇ Estimate')}</small>
    <label><input type="checkbox" id="vm-band">${t('A의 80% 모형 구간', '80% model band for A')}</label></div>
   <div class="vm-divider"></div>
   <div class="vm-strip vm-seek">
     <span><small>${until}</small><b id="vm-progress"></b></span>
     <div class="vm-run">${tool('play', t('순서대로 갱신', 'Replay updates'), 'play')}
       ${group(
         'cut',
         t('어디까지 관측했나요', 'Observed through'),
         [0, 1, 2, 3].map((k) => when(t, k)),
       )}</div>
   </div>
   <div class="vm-strip vm-use">
      <span>${t('30분 값 반영', 'Use 30 min')}</span>
      ${names(t)
        .map((v, j) => `<label><input type="checkbox" id="vm-use${j}">${v}</label>`)
        .join('')}
      ${btn('edit-oral', t('경구 검사값 편집', 'Edit oral assays'), icon('edit', 14) + t('편집', 'Edit'))}
   </div>
  </div>`;
  }
  function lens(t) {
    return `<section id="vm-compare">
   <div class="vm-controls">
    ${select(t, 'model', t('A · 이전 정맥 검사에서 추가', 'A · Add from the IV visit'), ['prior', 'iv_insulin', 'iv_glucose', 'early', 'late', 'average'])}
    ${select(t, 'control', t('B · 비교 조건', 'B · Reference'), ['fasting', 'oral'])}
    <p id="vm-interpret"></p>
    ${btn('edit-iv', t('정맥 검사값 편집', 'Edit IV assays'), icon('edit', 14) + t('정맥 기록', 'IV inputs'))}
   </div>
   <div class="vm-strip vm-credit"><p id="vm-credit"></p>${btn('report', t('95명 평가 보기', 'Study of 95'), t('95명 결과', '95 people') + icon('more', 13))}</div>
   <details id="vm-explain"><summary>${t('새 값이 120분 혈당 예측에 미친 영향', 'How each reading changed the 120 min glucose forecast')}</summary>
     <div id="vm-trace"></div>
     <p>${t('두 방문의 공복값, 과거 반응, 오늘 관측을 차례로 더합니다. 한 시점에서는 혈당 다음에 인슐린을 반영합니다. 중간 기여량은 순서에 따라 달라집니다.', 'The two fasting pairs precede prior response and new assays, glucose then insulin at each draw. Contributions depend on this order.')}</p>
   </details>
 </section>`;
  }

  function fields(t, key, k) {
    const iv = key === 'iv',
      time = iv ? M.ivTimes[k] : k * 30;
    const label = iv ? t('정맥', 'IV') : t('경구', 'Oral');
    const name = (time > 0 ? '+' : '') + time + t('분', ' min');
    const row = names(t)
      .map((v, j) => {
        const id = key + '-' + k + '-' + j,
          what = label + ' ' + name + ' ' + v;
        const toggle =
          iv || !k ? '' : `<input type="checkbox" data-enable="${id}" aria-label="${what} ${t('사용', 'use')}">`;
        return `<td><div>${toggle}<input type="number" min="${M.limits[j][0]}" max="${M.limits[j][1]}" step="any" inputmode="decimal" autocomplete="off" id="vm-${id}" data-assay="${id}" aria-label="${what} (${units[j]})"></div></td>`;
      })
      .join('');
    return `<tr data-entry="${key}-${k}"><th scope="row">${iv ? btn('select' + k, name) : when(t, k)}</th>${row}</tr>`;
  }
  function inputTable(t, visit) {
    const list = visit === 'iv' ? M.ivTimes : M.oralTimes;
    return `<table class="vm-data"><thead><tr><th>${t('시점', 'Time')}</th>${names(t)
      .map((v, j) => `<th>${v}<small>${units[j]}</small></th>`)
      .join('')}</tr></thead>
   <tbody>${list.map((_, k) => fields(t, visit, k)).join('')}</tbody></table>`;
  }
  function editor(t) {
    return `<section id="vm-edit" hidden>
   <div class="vm-strip vm-commit"><span id="vm-preview"></span>
     <div class="vm-run">${btn('return', t('예측 보기', 'See forecast'), t('예측 보기', 'See forecast') + icon('more', 14), 'vm-accent')}</div>
   </div>
   <div class="vm-pair">
    <section id="vm-current">
     <h3>${t('오늘 · 경구 포도당 75 g', 'Today · 75 g oral glucose')}</h3>
     <p>${t('체크한 항목 중 관측 시점까지의 값만 반영합니다. 120분은 비교용입니다.', 'Only checked values up to the issue time enter the model. Minute 120 is held for scoring.')}</p>
     ${inputTable(t, 'oral')}
     <div class="vm-strip vm-update">
      <label>${t('관측 시점', 'Observed through')}<select id="vm-clock">${[0, 1, 2, 3].map((i) => `<option value="${i}">${when(t, i)}</option>`).join('')}</select></label>
      ${btn('uncheck', t('공복만 남기기', 'Only fasting'))}</div>
     <p id="vm-outcome"></p>
     <div class="vm-file">
      <h3>${t('두 방문의 검사값 CSV', 'Two-visit CSV')}</h3>
      <p>${t('이전 18쌍과 오늘 공복 한 쌍이 필요합니다. 체크를 끄면 해당 칸을 비워 저장합니다.', 'All 18 earlier pairs and current fasting values are required. Unchecked cells export blank.')}</p>
      <div class="vm-run">${btn('sample', t('예시 파일', 'Example'))}${btn('open', t('가져오기', 'Open CSV'), icon('import', 16) + t('가져오기', 'Open CSV'))}${btn('data', t('입력값 저장', 'Save inputs'))}</div>
      <input type="file" accept=".csv,text/csv" id="vm-file" hidden>
      <small>${t('이름과 날짜는 받지 않습니다. 이 탭에서만 처리합니다.', 'No names or dates. Processing stays in this tab.')}</small>
     </div>
    </section>
    <section id="vm-earlier">
     <div class="vm-strip"><h3>${t('약 일주일 전 · 정맥 검사', 'About a week earlier · IV')}</h3>${group('assay', t('정맥 검사 항목', 'IV signal'), names(t))}</div>
     <p>${t('점을 끌거나 방향키로 바꿉니다. 앞의 세 번은 공복 검사입니다.', 'Drag a point or use arrow keys. The first three draws are fasting values.')}</p>
     <div id="vm-old" tabindex="0" role="group" aria-label="${t('정맥 검사 기록. 좌우로 시점 선택, 위아래로 값 조정', 'IV record. Left and right select time. Up and down change value.')}"><svg id="vm-history" aria-hidden="true"></svg></div>
     <div class="vm-strip"><strong id="vm-cursor"></strong><small>${t('시각을 누르면 해당 점을 선택합니다.', 'Select a draw using its time.')}</small></div>
     <div class="vm-table-frame">${inputTable(t, 'iv')}</div>
     <p id="vm-phases"></p>
    </section>
   </div>
   <p class="vm-assumed">${t('점선 테두리는 시각별 중앙값 예시입니다. 색이 짙은 실선 테두리는 직접 입력하거나 파일에서 연 값입니다.', 'Dashed borders mark marginal medians. Solid accent borders indicate entered or imported values.')}</p>
  </section>`;
  }
  function routes(t) {
    const list = [
      [
        t('팔에서 심장으로', 'Arm to heart'),
        t(
          '오른팔 정맥에서 위대정맥까지의 예시입니다. 이 위치에서 검사를 시행했는지는 알 수 없습니다.',
          'Illustrative route to the superior vena cava. The actual infusion site is unknown.',
        ),
      ],
      [
        t('식도에서 위로', 'Esophagus to stomach'),
        t(
          '경구로 먹은 포도당은 위를 지나 소장으로 갑니다. 중간의 이동 속도는 이 자료로 추정할 수 없습니다.',
          'Oral glucose passes through the stomach to the small intestine. Transit times are unknown here.',
        ),
      ],
      [
        t('소장에서 간으로', 'Gut to liver'),
        t(
          '흡수 뒤 위창자간막정맥과 간문맥으로 이어집니다. 소화관과 정맥 사이에서 흡수되는 양은 측정하지 않았습니다.',
          'The superior mesenteric and hepatic portal veins drain toward the liver. Absorbed quantities were not measured.',
        ),
      ],
    ];
    return `<div id="vm-routes" hidden>
   <h3>${t('같은 사람의 서로 다른 검사', 'Different tests in the same person')}</h3>
   ${list.map(([a, b], i) => `<div class="vm-site">${btn('site' + i, a, `<b>${i + 1}</b>${a}${icon('focus', 16)}`)}<p>${b}</p></div>`).join('')}
   <small>${t('표식은 경로와 방향을 보여 줍니다. 양·속도·혈류량은 표현하지 않습니다. 회전 후 구조를 누르면 이름이 표시됩니다.', 'Guides show direction only. Amounts, speeds and blood flow are unknown. Rotate and select a structure to read its name.')}</small>
   <small>BodyParts3D · DBCLS · CC BY 4.0</small>
  </div>`;
  }

  function evidence(t) {
    const D = S.PriorData,
      R = D.report,
      p = R.primary,
      z = R.interaction;
    const range = (v) => '[' + v.map(sign).join(', ') + ']';
    const rows = [t('공복까지', 'Fasting'), t('혈당', 'Glucose'), t('인슐린', 'Insulin'), t('둘 다', 'Both')];
    const matched = Object.values(R.matched);
    const axis = (v) => ((v + 8) / 11) * 100;
    const dots = matched
      .map(({ paired: q }, j) => {
        const [lo, hi] = q.refit95;
        return `<div class="vm-result"><span>${rows[j]}</span><div aria-hidden="true" class="vm-ci"><i style="left:${axis(lo)}%;width:${axis(hi) - axis(lo)}%"></i><b style="left:${axis(q.mean)}%"></b></div><span>${sign(q.mean)} <small>${range(q.refit95)}</small></span></div>`;
      })
      .join('');
    return `<section id="vm-evidence" hidden>
   <div class="vm-hero">
     <div><small>${t('SUGAR · 95명 · 두 방문씩 제외하고 재학습', 'SUGAR · 95 people · hold out both visits per person')}</small>
      <h3>${t('지난 검사 반응을 알면 오늘 혈당을 더 잘 맞힐까', 'Does the previous response help predict glucose today?')}</h3>
      <p>${t('두 모형 모두 두 방문의 공복 혈당과 인슐린을 압니다. A에는 지난 정맥 검사 반응도 줍니다. 지금 화면에서 입력한 값은 이 평가에 영향을 주지 않습니다.', 'Both models see glucose and insulin at both fasting visits. A also sees the earlier IV response. Your entries cannot change this evaluation.')}</p></div>
     <div><small>${t('공복에서 30·60·90·120분 혈당 평균 절대오차', 'Mean absolute glucose error at 30, 60, 90 and 120 min')}</small>
       <strong>${fmt(p.pair_mae)} → ${fmt(p.prior_mae)} <small>mg/dL</small></strong>
       <p>${sign(p.change)} ${range(p.refit95)} · ${t('59명 개선, 36명 악화', '59 improved, 36 worsened')}</p></div>
   </div>
   <div class="vm-results">
    <div><h3>${t('항상 60·90·120분만 채점', 'Same targets at 60, 90 and 120 min')}</h3>
     <p>${t('첫 결과를 본 뒤 정한 추가 비교입니다. 표의 단위는 mg/dL입니다.', 'We defined this follow-up after seeing the first results. All errors in mg/dL.')}</p>
     <table><thead><tr><th>${t('30분 관측', '30 min')}</th><th>B</th><th>A</th><th>A−B</th><th>${t('개선', 'Better')}</th></tr></thead>
     <tbody>${matched.map(({ mae: m, paired: q }, i) => `<tr><th scope="row">${i ? rows[i] : t('없음', 'None')}</th><td>${fmt(m.fasting)}</td><td>${fmt(m.prior)}</td><td>${sign(q.mean)}</td><td>${q.negative}/95</td></tr>`).join('')}</tbody></table>
    </div>
    <div><h3>${t('과거 반응을 더한 뒤 오차 차이', 'Change in error after adding IV response')}</h3>
      <p>${t('5,000번 다시 학습한 95% 구간입니다. 0보다 작으면 평균 오차가 줄었습니다.', '95% intervals from 5,000 refits. Values below zero favor prior response.')}</p>
      <div class="vm-ci-box">${dots}<div class="vm-result vm-axis"><span></span><div><span>−8</span><i>0</i><span>+3</span></div><span>mg/dL</span></div></div>
    </div>
   </div>
   <div class="vm-notes"><p>${t('30분 두 관측 후 이전 기록이 오차를 줄이는 효과는 평균', 'After both 30 min assays, the mean advantage decreased by')} <b>${fmt(z.mean)} mg/dL ${range(z.refit95)}</b>${t('만큼 작아졌습니다. 이전 기록으로 예측 자체는 평균 6.69 mg/dL 움직였습니다.', ' despite a remaining average forecast shift of 6.69 mg/dL.')}</p>
     <p>${t('같은 연구 안에서 얻은 결과입니다. 독립 검증이 필요합니다. 두 단계 모두를 쓰는 방법이 더 간단한 모형을 모두 이기지는 못했습니다.', 'Internal evaluation. Independent replication is needed. Some simpler summaries had lower errors than the full model.')}</p>
     <small>${t('공개 표의 단위는 추정했습니다. 99개 키 중 95개를 사용했고 논문은 98명을 보고했습니다.', 'Assay units inferred. We used 95 of 99 keys. The papers describe 98 participants.')}</small>
     <div class="vm-links"><span>DOI · ${D.fit.dataset}</span><span>${t('재현 절차','Reproduction')} · tools/evidence/PRIOR.md</span></div>
   </div>
 </section>`;
  }

  function markup({ t }) {
    return `<section id="vm-root" data-tab="0">
  <div class="vm-strip vm-header">
   ${group('tab', title(t), [t('예측 비교', 'Forecast'), t('검사값', 'Inputs'), t('경로 3D', '3D routes'), t('실측 평가', 'Evidence')])}
   <div class="vm-run">${tool('reset', t('예시로 초기화', 'Restore example'))}${btn('save', t('현재 예측 저장', 'Save forecast'), icon('data', 16) + ' CSV')}</div>
  </div>
  <div class="vm-command" id="vm-command"><label><input type="text" id="vm-line" aria-label="${t('검사 기록 입력', 'Enter measurements')}" autocomplete="off" maxlength="2000" placeholder="${hint(t)}"></label>
     ${btn('apply', t('문장 적용', 'Apply text'), t('적용', 'Apply'), 'vm-accent')}
     <small id="vm-status"></small>
  </div>
  <p role="status" id="vm-message" hidden></p>
  <div class="vm-grid" id="vm-grid">
   ${stage(t)}
   ${forecast(t)}
   ${routes(t)}
  </div>
  ${lens(t)}
  ${editor(t)}
  ${evidence(t)}
  <div class="vm-foot">
    <span>${t('연구용 · 75 g 검사 전용 · 식사 효과나 질환을 판단할 수 없습니다.', 'Research only · 75 g test · No claims about meals or diagnosis.')}</span>
    <span>A. Ahmadi · SUGAR · CC BY 4.0</span>
  </div>
 </section>`;
  }
  S.PriorView = Object.freeze({ title, markup, methods, units, names, when, fmt, sign, btn });
})(globalThis.HWMStudio);
