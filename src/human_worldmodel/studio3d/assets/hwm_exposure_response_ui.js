/* Group studies on a common interactive time axis. The 3D atlas shows
 * only the modeled parent after a single event in the acute clamp. */
(function (S) {
  'use strict';
  const D = S.ExposureResponseData,
    R = S.ExposureResponse,
    V = S.ExposureView,
    G = S.ExposureGraph;
  const { abs, round, min, max } = Math,
    { row, legend, table, link } = V;
  const { number: f, compact: num } = G;
  const signed = (v, d = 1) =>
    v == null ? '—' : (abs(v) < 0.5 * 10 ** -d ? '' : v < 0 ? '−' : '+') + f(abs(v), d);
  const fmt = (v, d = 1) => (v == null ? '—' : f(v, d));
  const btn = (k, s, attrs) => V.btn('y-' + k, s, attrs);
  const group = (k, names) => V.group('y-' + k, names);
  const pick = (k, label) => V.select('y-' + k, label, {});
  const modes = (t) => ({
    median: t('4시간 혈당', '4 h glucose'),
    external: t('다른 연구', 'Second trial'),
    change: t('전후 변화', 'Visit changes'),
    update: t('150분 갱신', '150 min update'),
    ogtt: t('병용 효과', 'Combination'),
    clamp: t('신장 여과 3D', '3D filtration'),
    visit: t('14일째', 'Day 14'),
  });
  const studies = {
    median: ['Liu · 2026', 'DELAY'],
    external: ['Chen · 2023', 'MIXTURE'],
    change: [3, 'RETURN'],
    update: [5, 'UPDATE'],
    ogtt: ['Liu · 2026', 'OGTT'],
    clamp: ['2025 · HNF1A', 'CLAMP'],
    visit: ['Al-Jobori · 2017', 'SHAPE'],
  };
  const slider = (k, label, a, b, step) =>
    `<label class="xp-y-adjust">${label}<input type="range" id="xp-y-${k}" min="${a}" max="${b}" step="${step}"><output id="xp-y-${k}-val" for="xp-y-${k}"></output></label>`;
  function markup(t) {
    return `<div id="xp-response" hidden>
   <div class="xp-row" id="xp-y-modes">${group('mode', modes(t))}<div class="xp-tools"><span id="xp-y-study"></span>${btn('save', t('표 저장 · CSV', 'Export CSV'))}</div></div>
   <div id="xp-y-bar">
     <div id="xp-y-intro"><h3 id="xp-y-title"></h3><small id="xp-y-sub"></small></div>
     <div class="xp-tools">${pick('arm', t('연구 집단 또는 조건', 'Group or study period'))}${pick('method', t('비교할 모형 또는 가설', 'Model or hypothesis'))}</div>
   </div>
   <p id="xp-y-warning" hidden></p>
   <div id="xp-y-layout">
    <div class="xp-y-col">
     <section class="xp-card" id="xp-y-main">
      <div id="xp-y-visual" hidden>
        <div class="xp-row xp-header">
         ${group('layer', { body: t('전신', 'Body'), abdomen: t('복부', 'Abdomen'), blood: t('혈액', 'Blood') })}
         <div class="xp-tools">${btn('out', '−', `aria-label="${t('축소', 'Zoom out')}"`)}${btn('in', '+', `aria-label="${t('확대', 'Zoom in')}"`)}${btn('home', S.WorldView.icon('undo', 15), `aria-label="${t('시점 복원', 'Reset camera')}"`)}</div>
        </div>
        <div id="xp-y-canvas"></div>
      </div>
      <div class="xp-inset">
       <div class="xp-row"><strong id="xp-y-time"></strong><span id="xp-y-role"></span><div id="xp-y-metric" hidden>${group('metric', { glucose: t('혈당', 'Glucose'), plasma: t('혈장 약물', 'Plasma drug') })}</div></div>
       <div id="xp-y-read" class="xp-stats"></div>
       ${V.graph('y-plot', t('관측과 모형 곡선. 방향키로 이동', 'Study and model curves. Use arrow keys to move'))}
       <div id="xp-y-legend"></div>
       <div id="xp-y-compare" hidden>${group('depict', { both: t('두 조건 함께', 'Both visits'), gap: t('차이만', 'Difference') })}</div>
       <div id="xp-y-shift" hidden>
          <div class="xp-row"><strong>${t('150분 보정 실험', '150 min experiment')}</strong>${btn('original', t('초기화', 'Reset'))}</div>
          ${slider('gain', t('반영 비율', 'Weight'), 0, 150, 1)}
          <small id="xp-y-gain-help"></small>
       </div>
       <div class="xp-row xp-y-nav">${btn('play', t('재생', 'Play'), 'class="xp-fill"')}<input id="xp-y-scrub" type="range" min="0" max="240" step="1" aria-label="${t('시점 또는 실험 단계', 'Time or study step')}">${btn('prev', '‹', `aria-label="${t('이전 관측', 'Previous reading')}"`)}${btn('next', '›', `aria-label="${t('다음 관측', 'Next reading')}"`)}</div>
       <div id="xp-y-jumps"></div>
       <div id="xp-y-caption"></div>
      </div>
     </section>
     <section class="xp-card xp-inset" id="xp-y-adjustments" hidden>
       <div class="xp-row"><h3>${t('가정 바꾸기', 'Change assumptions')}</h3>${btn('restore', t('연구 조건 복원', 'Study settings'))}</div>
       <div id="xp-y-oral-fields">
       ${slider('k', t('순 제거율', 'Net rate'), 0, 3, 0.001)}
       ${slider('fraction', t('유입 비율', 'Appearance'), 30, 100, 0.1)}
       </div>
       <div id="xp-y-renal-fields">${slider('gfr', t('절대 여과율', 'Absolute GFR'), 30, 160, 1)}
       ${[0, 1, 2].map((i) => slider('g' + i, t('목표 혈당 ', 'Target ') + (i + 1), 5, 22, 0.1)).join('')}</div>
       <small id="xp-y-assume"></small>
     </section>
    </div>
    <div class="xp-y-col" id="xp-y-side">
     <section class="xp-card xp-inset" id="xp-y-diagnostic">
      <div class="xp-row"><h3 id="xp-y-heading"></h3>${btn('worst', t('최대 오차', 'Largest miss'))}</div>
      <div id="xp-y-detail"></div>
      <div id="xp-y-result"></div>
      <p id="xp-y-message"></p>
     </section>
     <section class="xp-card xp-inset">
      <div class="xp-row"><h3 id="xp-y-review"></h3><small id="xp-y-unit"></small></div>
      <div id="xp-y-matrix"></div><p id="xp-y-notes"></p>
     </section>
     <section class="xp-card xp-inset">
      <details id="xp-y-more"><summary>${t('계산 근거와 한계', 'Methods and limits')}</summary>
       <div id="xp-y-methods"></div>
      </details>
      <div class="xp-links-row" id="xp-y-sources"></div>
     </section>
    </div>
   </div>
   </div>`;
  }
  function create(api, scene, initial) {
    const { t, q, group: buttons, press, signal, download, on, click, text } = api;
    const node = (k) => q('y-' + k),
      write = (k, v) => text('y-' + k, v),
      bind = (k, fn) => click('y-' + k, fn);
    const html = (k, v) => {
      node(k).innerHTML = v;
    };
    const hide = (k, cond) => {
      node(k).hidden = !!cond;
    };
    const stage = q('stage'),
      origin = stage.parentNode,
      next = stage.nextElementSibling;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const observed = t('관측', 'Observed'),
      model = t('모형', 'Model'),
      error = t('모형 − 관측', 'Model − data');
    const minute = t('분', ' min'),
      levels = 'mg/dL',
      unit = 'mg·h/dL';
    const label = {
      gamma: t('감마 유입', 'Gamma'),
      gamma_delay: t('감마 + 지연', 'Gamma + delay'),
      sustained: t('지속 유입', 'Sustained'),
      sustained_delay: t('지속 + 지연', 'Sustained + delay'),
      mixture: t('학습 혼합', 'Learned blend'),
      equal: t('반반 혼합', '50:50 blend'),
      hold: t('120분 유지', 'Hold at 120 min'),
      single: t('단독 기준', 'Single reference'),
      signal: t('노출량만 변경', 'Exposure only'),
      clearance: t('청소율만 변경', 'Clearance only'),
      insulin: t('인슐린 반영', 'Insulin proxy'),
      action: t('감수성도 반영', 'With sensitivity'),
      sink: t('제거율 역산', 'Solve removal'),
      appearance: t('유입량 역산', 'Solve appearance'),
      graded: t('완만한 변화', 'Gradual change'),
      fraction: t('고정 분율', 'Fractional'),
      capacity: t('역치 이동', 'Threshold shift'),
      updated: t('재흡수 보정', 'Recovery update'),
      constant: t('평균 변화 이식', 'Mean shift'),
      matched: t('단계별 변화 이식', 'Stage shifts'),
      base: t('기존 모형', 'Original'),
      lower: t('낮은 역치', 'Lower threshold'),
      borrowed: t('다른 집단의 역치', 'Borrowed threshold'),
    };
    const names = {
      median: {
        single: t('엠파글리플로진', 'Empagliflozin'),
        combined: t('두 약 병용', 'Combination'),
        partner: t('도르자글리아틴', 'Dorzagliatin'),
      },
      external: {
        triangle: t('△ 삼각형', '△ Triangle'),
        circle: t('○ 병용', '○ Combination'),
        square: t('□ 사각형', '□ Square'),
      },
      clamp: { MODY: 'HNF1A-MODY', T2D: t('제2형 당뇨', 'Type 2 diabetes') },
      visit: { no_diabetes: t('당뇨 없음', 'No diabetes'), T2D: t('제2형 당뇨', 'Type 2 diabetes') },
      ogtt: {},
    };
    const defaults = {
      median: ['combined', 'sustained_delay', 180],
      external: ['square', 'mixture', 180],
      change: ['met', 'damped', 7],
      update: ['carrier', 'offset', 4],
      ogtt: ['', 'sink', 47],
      clamp: ['MODY', 'base', 256],
      visit: ['T2D', 'graded', 1],
    };
    const info = Object.hasOwn(defaults, initial.response) ? initial.response : 'median';
    let mode = info,
      arm,
      method,
      i,
      record,
      list,
      choices,
      bands,
      clock,
      targets,
      baseOverride = null;
    let layer = 'abdomen',
      focus = 'kidney',
      metric = 'glucose';
    let active = false,
      visible = true,
      playing = false,
      elapsed = 0,
      frame,
      stamp,
      position;
    const graph = G.graph(node('plot'), signal, seek);
    const options = (k, all, val) => {
      const el = node(k);
      el.replaceChildren(...Object.entries(all).map(([key, s]) => new Option(s, key)));
      el.value = val;
      el.hidden = !el.options.length;
    };
    const isTrial = () => mode === 'median' || mode === 'external';
    const methodLabel = (k) => {
      if (mode === 'visit' && k === 'hold') return t('48시간 유지', 'Carry 48 h');
      if (mode === 'update' && k === 'hold') return t('150분 유지', 'Hold at 150 min');
      return label[k];
    };
    const stat = (key, name, value, u, color = '') =>
      `<div class="xp-stat ${color}"><span>${name}</span><strong id="xp-y-${key}">${value}</strong><small>${u}</small></div>`;
    const triple = (a, b, c, units, labels = [observed, model, error]) =>
      html(
        'read',
        stat('first', labels[0], a, units[0], 'xp-gold') +
          stat('second', labels[1], b, units[1], 'xp-mint') +
          stat('third', labels[2], c, units[2]),
      );
    const line = (v, k, lab, dash = false) => ({ y: v, c: k, label: lab, dash });
    const choice = (n, s, sel = false) =>
      `<button type="button" data-jump="${n}" aria-pressed="${sel}">${s}</button>`;
    const mark = (time, y, known = false) => ({ t: time, y, known, color: known ? 2 : 1 });
    const axis = {
      ticks: [0, 30, 60, 90, 120, 150, 180, 210, 240],
      small: [0, 60, 120, 180, 240],
      suffix: '',
      unit: 'min',
    };
    const marks = (y, learn = false) => D.times.map((v, j) => mark(v, y[j], learn && j <= 4));
    const descriptions = (...a) => html('methods', a.map((s) => `<p>${s}</p>`).join(''));
    function title(s, d) {
      write('title', s);
      write('sub', d);
    }
    function headings(a, b, c) {
      write('heading', a);
      write('review', b);
      write('unit', c);
    }
    function bars(entries, headers, highlight = method) {
      const bound = max(...entries.flatMap((z) => z[1].map(abs)), 0.01);
      const head = `<div class="xp-y-rank">${['', ...headers].map((s) => `<span>${s}</span>`).join('')}</div>`;
      html(
        'matrix',
        head +
          entries
            .map(
              ([key, values]) =>
                `<button type="button" class="xp-y-rank" data-choose="${key}" aria-pressed="${key === highlight}"><span>${methodLabel(key)}</span>${values.map((v, j) => `<span style="--amt:${(100 * abs(v)) / bound}%;--color:${G.palette[j === 0 ? 0 : 2]}">${fmt(v, 2)}</span>`).join('')}</button>`,
            )
            .join(''),
      );
    }
    function scoreBars() {
      const entries = Object.keys(record.scores).map((k) => [
        k,
        [record.scores[k].mae, R.mean(list.map((b) => b.scores[k].mae))],
      ]);
      bars(entries, [t('선택 집단', 'Selected'), t('전체', 'Pooled')]);
    }
    function timeline(labels) {
      node('scrub').max = clock.length - 1;
      targets = Object.keys(labels).map(Number);
      html('jumps', targets.map((m) => choice(m, labels[m])).join(''));
      bands = Array.from(node('jumps').querySelectorAll('[data-jump]'));
      hide('play', mode === 'visit');
    }
    const times = D.times;
    const audit = S.ExposureAuditUI.create({
      t,
      write,
      html,
      node,
      title,
      headings,
      triple,
      bars,
      graph,
      timeline,
      choice,
      descriptions,
      signed,
      fmt,
      press,
    });
    Object.assign(names, audit.names);
    Object.assign(label, audit.labels);
    let collection,
      depict = 'both';
    const isAudit = () => mode === 'change' || mode === 'update';
    const glucoseTitle = t('혈당', 'Glucose');
    function trial() {
      const other = mode === 'external';
      const { y, models, scores } = record;
      const z = scores[method];
      const first = method === 'gamma' ? (other ? 'mixture' : 'sustained_delay') : 'gamma';
      const second = other && method === 'mixture' ? 'equal' : first;
      const lines = [method, second].map((k, j) =>
        line(
          models[k].map((v) => v.glucose),
          j ? 3 : 0,
          label[k],
          j,
        ),
      );
      graph.set(
        {
          hours: clock,
          lines,
          marks: marks(y, true),
          axis,
          ref: y[0],
          origin: 120,
          snap: true,
          residuals: true,
        },
        i,
      );
      html(
        'legend',
        legend([
          [0, label[method]],
          [3, label[second]],
          [2, t('초기값 ◆', 'Early ◆')],
          [1, t('후기값 ○', 'Later ○')],
        ]) +
          `<small>${t('포도당 75 g 섭취 후 경과 시간(분) · 음영은 모형에 넣은 구간 · 수평선은 시작 혈당', 'Minutes from 75 g glucose · shaded through last input · horizontal line at baseline')}</small>`,
      );
      title(
        other
          ? t('다른 연구에서도 오차가 줄었을까', 'Transfer to another trial')
          : t('처음 2시간으로 이후 혈당 예측', 'Forecast from the first two hours'),
        other
          ? t('논문 그림의 평균 · 시타글립틴과 도르자글리아틴', 'Figure means · sitagliptin and dorzagliatin')
          : t(
              '공개 표의 중앙값 · 엠파글리플로진과 도르자글리아틴',
              'Source medians · empagliflozin and dorzagliatin',
            ),
      );
      if (other)
        write(
          'warning',
          t(
            '그림 S3a의 범례와 설명문이 두 단독약의 기호를 반대로 표기해 △와 □는 약물명을 보류했습니다.',
            'Figure S3a and its caption reverse the two monotherapies. The triangle and square retain only their symbols.',
          ),
        );
      timeline(Object.fromEntries(times.map((m) => [m, m])));
      headings(
        t('예측 후 대조한 세 시점', 'Three later readings'),
        t('모형별 후기 평균 절대오차', 'Late mean absolute error'),
        levels,
      );
      html(
        'result',
        table(
          [t('분', 'min'), observed, model, t('오차', 'Error')],
          times
            .slice(5)
            .map((v, j) => [
              choice(v, v),
              fmt(y[j + 5]),
              f(models[method][v].glucose),
              signed(z.errors[j + 5]),
            ]),
        ) +
          `<div class="xp-y-bias">${row(t('후기 평균 오차', 'Late bias'), signed(z.bias, 2) + ' ' + levels)}${row(t('후기 평균 절대오차', 'Late MAE'), f(z.mae, 2) + ' ' + levels, 'xp-mint')}</div>`,
      );
      const change = models[method][240].glucose - y[0],
        observedEnd = y[7] - y[0];
      const direction = z.errors.slice(5).every((v) => v < 0)
        ? t('세 시점 모두 낮게 예측했습니다.', 'All three estimates are low.')
        : z.errors.slice(5).every((v) => v > 0)
          ? t('세 시점 모두 높게 예측했습니다.', 'All three estimates are high.')
          : '';
      write(
        'message',
        t(
          `4시간 뒤 시작 혈당 대비 변화는 관측 ${signed(observedEnd)}, 모형 ${signed(change)} mg/dL입니다. ${direction}`,
          `Four-hour change from baseline · observed ${signed(observedEnd)}, modeled ${signed(change)} mg/dL. ${direction}`,
        ),
      );
      scoreBars();
      write(
        'notes',
        other
          ? t(
              '학습 혼합은 사각형에서 기본 모형보다 오차가 컸습니다. 전체 오차도 반반 혼합보다 컸습니다. 세 기호에 같은 가중치를 줬습니다.',
              'The learned blend missed the square by more than gamma. It also trailed the 50:50 blend overall. All three markers have equal weight.',
            )
          : t(
              '지속 유입과 지연을 함께 쓰니 전체 오차는 줄었지만 도르자글리아틴 단독에서는 29.89에서 32.35로 커졌습니다. 모든 기간에서 개선해야 한다는 기준은 충족하지 못했습니다.',
              'Sustained input with delay improved the pooled result. On dorzagliatin alone MAE rose from 29.89 to 32.35, failing the requirement for improvement in every period.',
            ),
      );
      const fit = record.fit[method];
      const info = fit
        ? t(
            `초기 네 값에 맞춘 유입 속도 λ ${f(fit[0], 3)}/h, 제거 계수 k ${f(fit[1], 3)}/h.${fit[0] > 5.999 ? ' 유입 속도가 허용 상한에 닿았습니다.' : ''}`,
            `Early fit · appearance λ ${f(fit[0], 3)}/h, removal k ${f(fit[1], 3)}/h.${fit[0] > 5.999 ? ' Appearance reached its upper bound.' : ''}`,
          )
        : method === 'hold'
          ? t('120분 실측값을 그대로 유지합니다.', 'Carry the 120-minute reading forward.')
          : t(
              `감마 + 지연과 지속 + 지연을 혼합합니다. 지속 유입의 비중은 ${method === 'equal' ? '50' : f(D.weight * 100, 2)}%입니다.`,
              `Average both delayed predictions, placing ${method === 'equal' ? '50' : f(D.weight * 100, 2)}% on sustained input.`,
            );
      descriptions(
        info,
        t(
          '처음 혈당을 고정하고 30·60·90·120분에 맞춘 모형입니다. 감마 유입과 2시간에 걸친 유입을 비교합니다. 지연은 혈당이 오른 뒤에도 제거 작용이 유지되는 가설입니다. 실제 인슐린 수치를 측정한 값은 아닙니다.',
          'Hold the starting glucose fixed. Use 30, 60, 90 and 120 min to fit gamma or two-hour sustained appearance. Delayed removal can persist after glucose falls. The delay is hypothetical and has no measured insulin equivalent.',
        ),
        other
          ? t(
              '2026년 연구의 후기 중앙값 9개로 혼합 비율을 학습했습니다. 다른 연구에서 초기 기호를 ±3픽셀 옮겨 한 번에 하나씩 30회 재계산해도 반반 혼합의 전체 우위는 유지됐습니다. 후기 기호의 위치만 바꾸면 학습 혼합의 추가 오차는 1.70~3.16 mg/dL입니다.',
              'Nine late medians from the 2026 study set the weight. The equal blend stayed ahead in all 30 single-marker ±3 pixel refits. Varying only late centers gave 1.70–3.16 mg/dL higher MAE for the learned blend.',
            )
          : t(
              '앞 두 기간의 전체 곡선을 이미 본 뒤 만든 모형입니다. 세 번째 기간의 정확한 후기 중앙값을 읽기 전에 예측을 저장했습니다. 같은 사람들의 반복 측정입니다.',
              'The first two full curves informed model development. Predictions were archived before reading exact late medians for the third period. These are repeated group measurements.',
            ),
        t(
          '오차는 모형에서 관측을 뺀 값입니다. 연구 기간마다 시작 혈당과 초기 측정값이 필요합니다. 약물 이름만으로 개인의 반응을 알 수 없습니다.',
          'Errors subtract the observation from the prediction. Every period requires measured early glucose. Drug names cannot determine an individual response.',
        ),
      );
    }
    function readTrial() {
      const j = times.indexOf(i),
        observedAt = j < 0 ? null : record.y[j],
        r = record.models[method][i];
      const u = r.glucose;
      write('time', i + minute + ' · ' + glucoseTitle);
      write(
        'role',
        i === 0
          ? t('시작 혈당', 'Baseline')
          : i <= 120
            ? t('초기 구간', 'Conditioning')
            : t('예측 구간', 'Forecast'),
      );
      triple(fmt(observedAt), fmt(u), signed(j < 0 ? null : record.scores[method].errors[j]), [
        levels,
        levels,
        levels,
      ]);
      html(
        'detail',
        u == null
          ? ''
          : row(t('시작 대비 모형 변화', 'Modeled change'), signed(u - record.y[0]) + ' ' + levels),
      );
      html(
        'caption',
        `<small>${j < 0 ? t('이 시점은 채혈 기록이 없습니다. 숫자를 누르면 실제 채혈 시점으로 이동합니다.', 'No sample here. Choose a numbered time to inspect a reading.') : i > 120 ? t('후기 3개 관측점은 이 집단의 계수 추정에서 제외했습니다.', 'The three late readings were excluded from this period’s fit.') : t('0~120분의 측정값을 모형에 사용했습니다.', 'Values through 120 min inform the model.')}</small>` +
          (r.renal == null
            ? ''
            : `<div class="xp-y-mini">${row(t('누적 유입', 'Appeared'), f(r.source, 2) + ' g')}${row(t('체내 증감', 'Net retained'), signed(r.mass, 2) + ' g')}${row(t('추가 요당', 'Extra urine'), signed(r.renal, 2) + ' g')}${row(t('기타 순 제거', 'Other net loss'), signed(r.other, 2) + ' g')}</div>`),
      );
    }
    function oral() {
      title(
        t('혈중 약물 노출과 혈당 반응', 'Drug exposure and glucose response'),
        t('엠파글리플로진 단독 → 도르자글리아틴 병용', 'Empagliflozin alone → with dorzagliatin'),
      );
      headings(
        t('4시간 혈당 증가분 면적', '4 h incremental area'),
        t('가설별 4시간 면적', 'Area by hypothesis'),
        unit,
      );
      const compare =
        method === 'sink'
          ? 'appearance'
          : method === 'appearance'
            ? 'sink'
            : method === 'single'
              ? 'signal'
              : 'single';
      const b = list.find((r) => r.key === compare);
      const c = metric === 'plasma',
        y = D.study.median[method === 'single' ? 'single' : 'combined'].y;
      const lines = [
        line(
          record.rows.map((r) => r[metric]),
          0,
          methodLabel(method),
        ),
        line(
          b.rows.map((r) => r[metric]),
          3,
          label[compare],
          true,
        ),
      ];
      graph.set(
        {
          hours: clock,
          lines,
          axis,
          marks: c ? [] : marks(y),
          snap: !c,
          ref: c ? null : D.oral.settings.fasting,
        },
        i,
      );
      const a = methodLabel(method) + (record.custom ? ' *' : '');
      html(
        'legend',
        legend([[0, a], [3, label[compare]], ...(c ? [] : [[1, t('관측 중앙값', 'Observed median')]])]) +
          `<small>${c ? t('모의 정맥 혈장 농도 · 포도당 섭취 후 시간(분)', 'Modeled venous plasma · minutes from glucose drink') : t('점은 중앙값, 선은 평균 면적 분석용 모형입니다. 경과 시간은 분 단위입니다.', 'Dots show medians. Curves are for the mean area study. Time is in minutes.')}</small>`,
      );
      timeline({ 0: '0', 47: '47', 90: '90', 110: '110', 192: '192', 240: '240' });
      const areaLabel = record.custom
        ? t('직접 설정한 가정', 'Adjusted assumptions')
        : ['appearance', 'sink'].includes(method)
          ? t('결괏값을 사용한 역산', 'Uses measured outcome')
          : ['action', 'insulin'].includes(method)
            ? t('동일 시간대의 자료 사용', 'Uses concurrent data')
            : method === 'single'
              ? t('기준값에 맞춤', 'Reference calibration')
              : t('약물 노출 변화만 반영', 'PK change alone');
      const endpoint = D.oral.observed;
      html(
        'result',
        row(t('보고된 평균', 'Reported mean'), f(record.observed, 2) + ' ' + unit, 'xp-gold') +
          row(areaLabel, f(record.area, 2) + ' ' + unit, 'xp-mint') +
          row(t('평균과 차이', 'Difference'), signed(record.error, 2) + ' ' + unit),
      );
      const tableEntries = Object.keys(D.oral.fit).map((k) => [k, [list.find((x) => x.key === k).area]]);
      bars(tableEntries, [t('설정 변경 전', 'Original inputs')]);
      write(
        'notes',
        t(
          '두 역산은 병용 평균 290.30에 모두 맞습니다. 47분에는 두 곡선이 34.60 mg/dL 벌어지고 110분에는 순서가 바뀝니다. 면적만으로는 원인을 가릴 수 없습니다.',
          'Both inverse solutions match the combination mean of 290.30. They differ by 34.60 mg/dL at 47 min and reverse order by 110 min. Area alone cannot resolve the cause.',
        ),
      );
      const pk = endpoint.pk.empagliflozin,
        pd = endpoint.pd;
      write(
        'message',
        t(
          `병용 시 엠파글리플로진의 혈장 노출비는 ${f(pk.area_ratio[0], 4)}였지만, 4시간 혈당 면적 평균은 37.6% 작았습니다. 노출비만 반영하면 465.16으로 거의 변하지 않습니다.`,
          `The plasma AUC ratio was ${f(pk.area_ratio[0], 4)}. Mean glucose area fell 37.6%. Scaling exposure alone gave 465.16, barely changed.`,
        ),
      );
      write(
        'assume',
        t(
          '혈당 증가분에 대한 1시간당 순 제거율과 포도당 75 g 중 유효 유입 비율입니다. *는 설정을 바꾼 곡선입니다. 원래 가설별 수치는 유지합니다.',
          'Adjust hourly net removal of the increment and the fraction of 75 g appearing. An asterisk marks a changed curve. The comparison table keeps the original hypotheses.',
        ),
      );
      descriptions(
        t(
          '단일 순서로 진행한 16명 연구입니다. 약을 복용하고 30분 후 포도당을 섭취한 것으로 두었습니다. 약물 24시간 노출량은 기하평균, 네 시간의 혈당 면적은 산술평균입니다.',
          'Sequential study of 16. Assume glucose 30 min after dosing. Plasma AUC over a day uses geometric means. Glucose areas use arithmetic means.',
        ),
        t(
          '단독 혈장 면적은 2497에서 관측값 3102 ng·h/mL로 맞췄습니다. 실측 최고 농도 393 ng/mL에 비해 모형은 360입니다. 요당은 이 논문에서 보고하지 않았습니다.',
          'Single plasma area scaled from 2497 to the reported 3102 ng·h/mL. Simulated peak 360 versus observed 393 ng/mL. The paper deferred urinary glucose results.',
        ),
        table(
          [t('면적', 'Area'), t('단독', 'Alone'), t('병용', 'With partner')],
          [
            ['AUC · ng·h/mL', ...pk.area],
            ...['glucose', 'insulin', 'cpeptide'].map((k, n) => [
              [glucoseTitle, t('인슐린', 'Insulin'), 'C-peptide'][n] + ' · ' + pd[k].unit,
              ...pd[k].mean.slice(0, 2).map((v, j) => f(v, 2) + ' (' + pd[k].n[j] + ')'),
            ]),
          ],
        ),
        t(
          '괄호는 분석 인원입니다. 인슐린과 추정 감수성은 같은 검사에서 온 자료입니다. 실제 흡수율이나 작용 기전을 확정할 수 없습니다.',
          'Parentheses give analysis counts. Insulin and estimated sensitivity come from the same challenge. Absorption and mechanism remain uncertain.',
        ),
      );
    }
    function readOral() {
      const r = record.rows[i];
      write('time', i + minute);
      write('role', record.custom ? t('가정 변경 *', 'Adjusted *') : label[method]);
      triple(
        f(r.glucose),
        f(r.plasma),
        f(r.area),
        [levels, 'ng/mL', unit],
        [glucoseTitle, t('엠파글리플로진', 'Empagliflozin'), t('누적 면적', 'iAUC so far')],
      );
      const b = list.find((x) => x.key === 'sink').rows[i],
        a = list.find((x) => x.key === 'appearance').rows[i];
      html(
        'detail',
        row(
          t('원래 두 역산 곡선의 차이', 'Original removal − appearance'),
          signed(b.glucose - a.glucose, 2) + ' ' + levels,
        ),
      );
      html(
        'caption',
        `<div class="xp-y-mini">${row(t('누적 유입', 'Appeared'), f(r.source, 2) + ' g')}${row(t('체내 증감', 'Net retained'), signed(r.mass, 2) + ' g')}${row(t('추가 요당', 'Extra urine'), f(r.renal, 2) + ' g')}${row(t('기타 순 제거', 'Other net loss'), f(r.other, 2) + ' g')}</div>`,
      );
    }
    function visit() {
      title(
        t('48시간 자료로 14일째 추정', 'From 48 hours to day 14'),
        t(
          '여과된 포도당 중 소변으로 나온 비율 · 집단별 15명',
          'Urinary share of filtered glucose · 15 per group',
        ),
      );
      const { y, pred, scores } = record;
      const s = scores[method],
        other = method === 'hold' ? 'graded' : 'hold';
      const axis = { ticks: clock, small: clock.filter((v, j) => j % 2 === 0), suffix: '', unit: levels };
      const lines = [
        { ...line(pred[method], 0, methodLabel(method)), points: true },
        line(pred[other], 3, methodLabel(other), true),
        line(y.baseline, 2, t('시작', 'Baseline'), true),
      ];
      graph.set(
        {
          hours: clock,
          lines,
          axis,
          snap: true,
          marks: clock.map((g, n) => mark(g, y.day14[n])),
          residuals: true,
        },
        i,
      );
      html(
        'legend',
        legend([
          [0, methodLabel(method)],
          [3, methodLabel(other)],
          [2, t('시작', 'Baseline')],
          [1, t('14일째 ○', 'Day 14 ○')],
        ]) +
          `<small>${t('가로축은 단계별 목표 혈당(mg/dL), 세로축은 배출 비율(%)입니다.', 'Horizontal · glucose target (mg/dL). Vertical · excreted fraction (%).')}</small>`,
      );
      timeline(Object.fromEntries(clock.map((g, n) => [n, g])));
      headings(
        t('같은 단계의 세 방문', 'Three visits at this target'),
        t('14일째 평균 절대오차', 'Day 14 mean absolute error'),
        'pp',
      );
      html(
        'result',
        row(t('9단계 평균 오차', 'Bias over 9 steps'), signed(s.bias, 2) + ' pp') +
          row(t('평균 절대오차', 'MAE'), f(s.mae, 2) + ' pp', 'xp-mint'),
      );
      const donor = ['updated', 'constant', 'matched'].includes(method);
      write(
        'message',
        donor
          ? t(
              '다른 집단의 14일째 변화를 가져온 사후 분석입니다. 대상 집단의 14일째 자료는 보정에 쓰지 않았습니다.',
              'Post hoc update using the other group’s day 14 change. The target’s day 14 results stay out of calibration.',
            )
          : t(
              '첫 방문과 48시간에 맞춘 모형입니다. 제2형 당뇨 집단에서 완만한 변화 모형은 14일째 9단계를 모두 낮게 예측했습니다.',
              'Baseline and 48 hours inform the fits. The gradual model underestimated all nine day 14 steps in type 2 diabetes.',
            ),
      );
      scoreBars();
      write(
        'notes',
        t(
          '두 집단 전체에서 48시간 값을 유지한 오차는 12.14%p, 완만한 변화 모형은 12.70%p였습니다. 다른 집단의 평균 변화만 더하니 9.52%p였지만 별도 검증이 필요합니다.',
          'Pooled MAE was 12.14 pp carrying forward the observations and 12.70 pp for gradual change. Adding the other group’s average change gave 9.52 pp in a post hoc test.',
        ),
      );
      descriptions(
        t(
          '엠파글리플로진 25 mg을 매일 투여한 연구입니다. 40분마다 40 mg/dL씩 높인 목표값을 사용합니다. 실제 도달한 혈당과 다를 수 있습니다.',
          'Study of 25 mg empagliflozin daily. Target glucose rose 40 mg/dL per 40-minute step. Achieved glucose could differ.',
        ),
        t(
          '그래프에서 읽은 집단 평균입니다. 두 패널의 눈금이 다르고, 48시간 수치 중 일부는 본문과 차이가 있습니다. 이 자료는 같은 참여자의 반복 방문이어서 18개 독립 시험처럼 해석할 수 없습니다.',
          'Figure means use different axis scales in the two panels. Some 48 h summaries differ from the text. These are repeated visits in two groups, with correlated observations.',
        ),
        t(
          '평균 변화 이식은 다른 집단의 평균 변화를, 단계별 변화 이식은 같은 목표 혈당에서의 변화를 더합니다. 재흡수 보정은 다른 집단이 재흡수하는 포도당 비율의 변화를 적용합니다.',
          'Mean and stage shifts add the other group’s mean or target-specific change. The recovery update transfers a change in remaining reabsorption.',
        ),
      );
    }
    function readVisit() {
      const { y, pred, scores } = record;
      write('time', clock[i] + ' mg/dL');
      write('role', t('목표 혈당', 'Glucose target'));
      triple(
        f(y.day14[i], 2),
        f(pred[method][i], 2),
        signed(scores[method].errors[i], 2),
        ['%', '%', 'pp'],
        [t('14일째', 'Day 14'), model, error],
      );
      html(
        'detail',
        [
          [t('시작', 'Baseline'), y.baseline[i], 2],
          [t('48시간', '48 hours'), y.hours48[i], 3],
          [t('14일째', 'Day 14'), y.day14[i], 1],
        ]
          .map(
            ([k, v, c]) =>
              `<div class="xp-y-track"><span>${k}</span><i><b style="width:${v}%;background:${G.palette[c]}"></b></i><strong>${f(v, 2)}%</strong></div>`,
          )
          .join(''),
      );
      html(
        'caption',
        row(
          t('48시간 → 14일째 관측 변화', 'Observed change since 48 h'),
          signed(y.day14[i] - y.hours48[i], 2) + ' pp',
        ),
      );
    }
    function filtration() {
      title(
        t('약물 분포와 신장 여과', 'Distribution and glucose filtration'),
        t(
          '엠파글리플로진 25 mg 1회 · 2시간 뒤부터 세 단계 혈당 조절',
          'Single 25 mg empagliflozin · glucose stepped up after two hours',
        ),
      );
      const custom = record.custom,
        g = D.kidney.groups[arm].table;
      headings(
        t('포도당의 이동', 'Where filtered glucose goes'),
        t('187분 누적 요당', 'Glucose over 187 minutes'),
        'g',
      );
      if (custom)
        write(
          'warning',
          t(
            '연구와 다른 조건입니다. 관측값과 오차를 숨겼습니다. 여과율을 바꿔도 혈장 약물 곡선은 고정됩니다.',
            'Modified conditions. Observations and scoring are hidden. Changing GFR leaves the plasma drug curve fixed.',
          ),
        );
      const labels = [t('위약', 'Placebo'), t('투약', 'Active'), t('차이', 'Difference')];
      const heads = [t('조건', 'Arm'), model, ...(custom ? [] : [observed, t('오차', 'Error')])];
      html(
        'matrix',
        table(
          heads,
          labels.map((s, j) => [
            s,
            f(record.sums[j], 2),
            ...(custom ? [] : [f(record.observed[j], 1), signed(record.sums[j] - record.observed[j], 2)]),
          ]),
        ),
      );
      const diff = record.observed;
      let note = '';
      if (diff) {
        const a = record.sums[0] - diff[0],
          b = record.sums[1] - diff[1];
        const explanation =
          a * b > 0
            ? t(
                '두 오차가 같은 방향이라 차이를 구할 때 일부 상쇄됩니다.',
                'Both errors have the same sign and partially cancel in the contrast.',
              )
            : t(
                '양쪽 오차의 방향이 달라 차이를 구할 때 오차가 커집니다.',
                'Opposite signs amplify the contrast error.',
              );
        note = t(
          `${explanation} 보고된 차이의 95% 신뢰구간은 ${diff[3]}~${diff[4]} g입니다. 단계별 ${g.steps_n}명, 합계 ${g.total_n}명입니다.`,
          `${explanation} Reported contrast 95% CI ${diff[3]}–${diff[4]} g. Step n = ${g.steps_n}, total n = ${g.total_n}.`,
        );
      }
      write(
        'notes',
        note ||
          t(
            '채취 구간은 혈당 조절 시작 15분 전부터 172분 뒤까지입니다.',
            'This collection runs from 15 min before the first step through minute 172.',
          ),
      );
      timeline({ 0: '0', 105: '105', 120: '120', 180: '180', 240: '240', 292: '292', 300: '300' });
      write(
        'assume',
        t(
          '투약 후 120·180·240분에 혈당 목표를 바꿉니다. 여과율은 체표면적으로 보정하지 않은 절대값입니다.',
          'Targets change 120, 180 and 240 min after the tablet. Filtration is absolute, without body surface indexing.',
        ),
      );
      descriptions(
        t(
          '신장의 포도당 처리만 바꿉니다. 약물은 공복 24상태 모형의 추정치입니다. 혈당은 시험에서 정한 목표값을 고정해 사용합니다. 소변 속 약물과 포도당의 단위가 다릅니다.',
          'Only renal glucose handling changes. Drug estimates come from the fasted 24-state model. The experiment imposes nominal glucose targets. Urinary drug and glucose use different units.',
        ),
        t(
          '위약과 투약 조건의 평균 요당 배출 속도를 논문 그림에서 읽었습니다. 제2형 당뇨 집단의 첫 위약값은 분리해 읽을 수 없어 비웠습니다. 합계는 본문의 별도 추정치입니다.',
          'Stage means were read from the figure. The first placebo marker for type 2 diabetes could not be resolved. Totals use separately reported estimates.',
        ),
        t(
          '기존 모형은 배경 요당을 일정하게 둡니다. 역치 이동은 혈당에 따라 달라지는 배출량에 약물 작용을 반영합니다. 여섯 구간의 위약·투약 개별 평균 절대오차는 37.34에서 25.78 mg/min으로 줄었지만 차이의 오차는 10.60에서 36.79로 커졌습니다.',
          'The original model assumes constant background loss. A moving threshold makes it glucose dependent. Across six steps, separate-arm MAE fell from 37.34 to 25.78 mg/min, but contrast MAE rose from 10.60 to 36.79.',
        ),
        t(
          '낮은 역치는 181 mg/dL입니다. 고정 분율과 완만한 변화 모형은 재흡수 감소를 다르게 가정합니다. 마지막 가설은 다른 연구의 역치를 쓰며 MODY에 당뇨가 없는 집단을 대신 적용합니다.',
          'The lower threshold is 181 mg/dL. Fractional and gradual curves use different rules for remaining recovery. Borrowed thresholds use another study, mapping its group without diabetes to MODY as a proxy.',
        ),
      );
    }
    function layerKey() {
      text('stamp', layer === 'blood' ? 'Ø 21 µm' : 'BodyParts3D');
      html(
        'legend',
        layer === 'blood'
          ? legend([
              [0, t('비결합', 'Free')],
              [1, t('단백질 결합', 'Bound')],
            ]) + `<small>${t('크기와 속도는 설명용입니다.', 'Size and motion are illustrative.')}</small>`
          : `<div class="xp-scene-key"><span class="xp-range">0 <i></i> ≥200</span><span>${t('모의 약물 농도 · ng/mL · 로그 눈금', 'Modeled drug · ng/mL · log scale')}</span></div>`,
      );
    }
    function readFilter() {
      const r = record.rows[i],
        x = record.model.rows[i],
        w = record.windows[r.period];
      const site = layer === 'blood' ? 'vein' : focus,
        p = S.Exposure.point(record.model, x, site);
      write('time', t(`투약 후 ${i}분`, `${i} min after tablet`));
      write('role', r.t < 0 ? t('공복', 'Fasting') : t(`혈당 조절 +${r.t}분`, `Clamp +${r.t} min`));
      triple(
        num(r.plasma),
        num(p.sample?.plasma ?? p.mean),
        num(x.mass.urine),
        ['ng/mL', 'ng/mL', 'mg'],
        [t('정맥 혈장', 'Venous plasma'), V.organs(t)[site], t('누적 소변 약물', 'Urinary drug')],
      );
      html(
        'caption',
        row(t('설정 혈당', 'Imposed glucose'), f(r.glucose) + ' mg/dL') +
          row(t('187분 구간 누적 요당', 'Glucose in collection so far'), f(r.total, 2) + ' g', 'xp-gold'),
      );
      const weight = r.active / r.filtered,
        split = 9 + weight * 66,
        spot = (y, z) => `M5 ${y}H182 C244 ${y},244 ${z},306 ${z}H475`;
      const flow = (a, b, c, d, color) =>
        `<path d="${spot(a, c)} V${d} H306 C244 ${d},244 ${b},182 ${b}H5Z" fill="${color}" fill-opacity=".23"/><path d="${spot((a + b) / 2, (c + d) / 2)}" fill="none" stroke="${color}" stroke-width="1.6" stroke-dasharray="4 9" stroke-linecap="round"/>`;
      const pct = f(100 * weight, 1) + '%';
      html(
        'detail',
        `<div class="xp-row xp-y-in"><span>${t('여과', 'Filtered')} <b>${f(r.filtered)}</b> mg/min</span><span>${t('배출 비율', 'Excreted share')} <b>${pct}</b></span></div>
      <svg class="xp-y-flow" aria-hidden="true" viewBox="0 -9 480 103">${flow(9, split, -5, split - 14, G.palette[1])}${flow(split, 75, split + 12, 87, G.palette[0])}</svg>
      <div class="xp-row xp-y-out"><span class="xp-gold">${t('소변', 'Urine')} <b>${f(r.active)}</b> mg/min</span><span class="xp-mint">${t('재흡수', 'Reabsorbed')} <b>${f(r.recovered)}</b> mg/min</span></div>`,
      );
      if (w) {
        const labels = [t('위약', 'Placebo'), t('투약', 'Active'), t('차이', 'Difference')];
        const times = `${w.start + 120}–${w.stop + 120} min`;
        html(
          'result',
          `<div class="xp-row xp-y-at"><strong>${t('채취 구간 평균', 'Collection mean')}</strong><small>${times} · mg/min</small></div>` +
            table(
              ['', model, ...(w.obs ? [observed, t('오차', 'Error')] : [])],
              ['placebo', 'active', 'difference'].map((k, n) => [
                labels[n],
                f(w[k], 1),
                ...(w.obs ? [fmt(w.obs[k]), signed(w.obs[k] == null ? null : w[k] - w.obs[k])] : []),
              ]),
            ),
        );
      } else
        html(
          'result',
          `<p>${t('마지막 채취가 292분에 끝났습니다.', 'The final collection ended at 292 minutes.')}</p>`,
        );
      write(
        'message',
        w && !r.period
          ? t(
              '첫 공복 채취분은 187분 합계에서 제외합니다.',
              'The initial fasting collection is excluded from the 187-minute total.',
            )
          : t(
              '위 흐름은 해당 순간의 속도입니다. 채취 구간은 혈당 단계를 바꾸는 시간과 다릅니다.',
              'Flow shows the current rate. Collection boundaries differ from the glucose step changes.',
            ),
      );
      if (visible)
        scene.set({
          model: record.model,
          row: x,
          seconds: reduced.matches ? 0 : elapsed,
          sample: x.sample,
          focus,
          filter: 'all',
          moving: playing && !reduced.matches,
        });
    }
    function chooseLayer(k) {
      layer = k;
      press('y-layer', k);
      scene.switchMode(k);
      layerKey();
      paint();
    }
    function paint() {
      if (!active || !record) return;
      node('scrub').value = i;
      if (isAudit()) node('scrub').setAttribute('aria-valuetext', clock[i] + minute);
      else node('scrub').removeAttribute('aria-valuetext');
      if (mode === 'clamp') readFilter();
      else {
        graph.cursor(i);
        if (isAudit()) audit.read(collection, record, method, i);
        else if (mode === 'visit') readVisit();
        else if (mode === 'ogtt') readOral();
        else readTrial();
      }
      for (const el of bands) el.setAttribute('aria-pressed', String(Number(el.dataset.jump) === i));
      for (const el of node('result').querySelectorAll('[data-jump]'))
        el.setAttribute('aria-pressed', String(Number(el.dataset.jump) === i));
    }
    function stop() {
      cancelAnimationFrame(frame);
      stamp = 0;
      playing = false;
      write('play', t('재생', 'Play'));
      node('main').dataset.playing = 'false';
    }
    function seek(n) {
      stop();
      i = max(0, min(clock.length - 1, round(n)));
      paint();
    }
    function tick(now) {
      if (!playing || !active || document.hidden) {
        stop();
        return;
      }
      const dt = stamp ? min(0.18, (now - stamp) / 1000) : 0;
      stamp = now;
      elapsed += dt;
      position += dt * (isAudit() ? 1.05 : 15);
      const old = i;
      i = min(clock.length - 1, Math.floor(position));
      if (i === clock.length - 1) stop();
      if (old !== i || (mode === 'clamp' && !reduced.matches)) paint();
      if (playing) frame = requestAnimationFrame(tick);
    }
    function controls() {
      const update = (k, n, v) => {
        node(k).value = n;
        write(k + '-val', v);
      };
      if (mode === 'clamp') {
        update('gfr', record.gfr, record.gfr + ' mL/min');
        record.load.forEach((g, j) => update('g' + j, g, f(g, 1) + ' mmol/L'));
      } else if (mode === 'ogtt') {
        update('k', record.k, f(record.k, 3) + '/h');
        update('fraction', 100 * record.fraction, f(100 * record.fraction, 1) + '%');
      }
    }
    function setup() {
      stop();
      const kidney = mode === 'clamp',
        oralTest = mode === 'ogtt';
      hide('adjustments', !kidney && !oralTest);
      hide('renal-fields', !kidney);
      hide('oral-fields', !oralTest);
      hide('warning', mode !== 'external');
      hide('metric', !oralTest);
      hide('compare', mode !== 'change');
      hide('shift', mode !== 'update');
      hide('worst', kidney || oralTest);
      hide('visual', !kidney);
      hide('plot', kidney);
      press('y-mode', mode);
      press('y-metric', metric);
      node('layout').dataset.mode = mode;
      const [study, id] = studies[mode];
      html('study', link(id, isAudit() ? t('연구 ' + study + '편', study + ' studies') : study));
      html(
        'sources',
        (isAudit() || isTrial() ? S.WorldView.research(t, 'glucoseUpdate') : '') +
        link(id, t('연구와 계산', 'Study and methods')) +
          (isTrial() ? link('OGTT', t('측정과 면적', 'Measurements and area')) : '') +
          (kidney ? link('SHAPE', t('재흡수 모형', 'Recovery model')) : '') +
          (mode === 'external' ? link('DELAY', t('개발 자료', 'Development data')) : '') +
          (mode === 'update' ? link('RETURN', t('앞선 검증', 'Previous test')) : '') +
          `<small>${t('연구용 집단 모형', 'Group research model')}</small>`,
      );
      clock = Array.from({ length: kidney ? 301 : 241 }, (_, n) => n);
      if (isAudit()) {
        collection = audit.bank(mode, baseOverride?.gain ?? null);
        clock = collection.times;
        record = S.ExposureAudit.choose(collection, arm);
        choices = audit.setup(collection, record, method, i, depict, methodLabel);
      } else if (isTrial() || mode === 'visit') {
        if (mode === 'visit') clock = D.targets;
        list = Object.keys(names[mode]).map((k) => (mode === 'visit' ? R.visits(k) : R.forecast(mode, k)));
        record = list.find((r) => r.key === arm);
        choices = Object.keys(record.scores);
        if (mode === 'visit') visit();
        else trial();
      } else if (oralTest) {
        choices = Object.keys(D.oral.fit);
        list = choices.map((k) => R.challenge(k));
        record = baseOverride ? R.challenge(method, baseOverride) : list.find((r) => r.key === method);
        oral();
      } else {
        choices = R.rules;
        record = R.clamp(arm, method, baseOverride);
        hide('warning', !record.custom);
        filtration();
      }
      options('arm', names[mode], arm);
      options('method', Object.fromEntries(choices.map((k) => [k, methodLabel(k)])), method);
      controls();
      paint();
    }
    function detach() {
      if (stage.parentElement === node('canvas')) {
        scene.set({}, false);
        origin.insertBefore(stage, next);
      }
    }
    function open(k, reset) {
      if (k !== 'clamp') detach();
      if (reset) {
        [arm, method, i] = defaults[k];
        depict = 'both';
        baseOverride = null;
        metric = 'glucose';
      }
      mode = k;
      if (mode === 'clamp') {
        node('canvas').append(stage);
        visible = true;
      }
      setup();
      if (mode === 'clamp') chooseLayer(layer);
    }
    buttons('y-mode', (k) => {
      if (k !== mode) open(k, true);
    });
    buttons('y-layer', chooseLayer);
    buttons('y-metric', (k) => {
      metric = k;
      setup();
    });
    bind('home', scene.reset);
    bind('in', () => scene.zoom(1.19));
    bind('out', () => scene.zoom(1 / 1.19));
    buttons('y-depict', (k) => {
      depict = k;
      setup();
    });
    bind('save', () => {
      if (isAudit()) download(S.ExposureAudit.exportCsv(collection), `hwm-glucose-${mode}-all.csv`);
      else download(R.exportCsv(record), `hwm-glucose-${mode}-${arm || method}.csv`);
    });
    bind('play', () => {
      if (playing) {
        stop();
        paint();
        return;
      }
      if (i === clock.length - 1) i = 0;
      position = i;
      playing = true;
      node('main').dataset.playing = 'true';
      write('play', t('정지', 'Pause'));
      frame = requestAnimationFrame(tick);
    });
    bind('prev', () => seek(targets.findLast((n) => n < i) ?? 0));
    bind('next', () => seek(targets.find((n) => n > i) ?? clock.length - 1));
    bind('worst', () => {
      const idx = isAudit()
          ? clock.map((_, j) => j).slice(collection.cut + 1)
          : mode === 'visit'
            ? clock.map((_, j) => j)
            : [5, 6, 7],
        e = record.scores[method].errors;
      const j = idx.reduce((a, b) => (abs(e[a]) >= abs(e[b]) ? a : b));
      seek(mode === 'visit' || isAudit() ? j : times[j]);
    });
    for (const k of ['jumps', 'result'])
      on(node(k), 'click', (e) => {
        const target = e.target.closest('[data-jump]');
        if (target) seek(Number(target.dataset.jump));
      });
    const select = (k) => {
      method = k;
      if (k !== 'custom') baseOverride = null;
      setup();
    };
    on(node('matrix'), 'click', (e) => {
      const hit = e.target.closest('[data-choose]');
      if (!hit) return;
      select(hit.dataset.choose);
      node('matrix').querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    });
    on(node('arm'), 'change', () => {
      arm = node('arm').value;
      if (method !== 'custom') baseOverride = null;
      setup();
    });
    on(node('method'), 'change', () => select(node('method').value));
    on(node('scrub'), 'input', () => seek(node('scrub').valueAsNumber));
    const value = (k) => node(k).valueAsNumber;
    bind('original', () => select('offset'));
    on(node('gain'), 'input', () => {
      baseOverride = { gain: value('gain') / 100 };
      method = 'custom';
      if (i <= collection.cut) i = clock.length - 1;
      setup();
    });
    for (const k of ['gfr', 'g0', 'g1', 'g2', 'k', 'fraction'])
      on(node(k), 'input', () => {
        baseOverride =
          mode === 'clamp'
            ? { gfr: value('gfr'), load: [0, 1, 2].map((n) => value('g' + n)) }
            : {
                k: k === 'k' ? value('k') : record.k,
                fraction: k === 'fraction' ? value('fraction') / 100 : record.fraction,
              };
        setup();
      });
    bind('restore', () => {
      baseOverride = null;
      setup();
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) stop();
    });
    on(reduced, 'change', stop);
    return {
      set(show) {
        if (active === show) return;
        active = show;
        if (active) open(mode, !record);
        else {
          stop();
          detach();
        }
      },
      visible(show) {
        visible = show;
        if (!active || mode !== 'clamp') return;
        if (show) paint();
        else scene.set({}, false);
      },
      focus(k) {
        focus = k;
        paint();
      },
      dispose() {
        stop();
        graph.dispose();
      },
    };
  }
  S.ExposureResponseUI = Object.freeze({ create, markup });
})(globalThis.HWMStudio);
