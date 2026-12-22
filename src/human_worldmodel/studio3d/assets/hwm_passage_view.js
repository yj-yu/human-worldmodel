/* Inspect a first-visit distribution without feeding hypothetical
 * sensor samples into the body. The optional branch changes food only. */
(function (S) {
  'use strict';
  const P = S.Passage,
    V = S.PassagePlot,
    { pct } = V;
  const f = (x) => Number(x.toFixed(1));

  const names = (t) => ({
    full: t('전체 이력', 'Full history'),
    adjacent: t('직전 오차', 'Last error'),
    independent: t('시점별 독립', 'Independent'),
  });
  function evidence(t) {
    const sites = S.PassageData.study;
    const label = (k) => (k === 'duke' ? t('듀크', 'Duke') : t('브르노', 'Brno'));
    return `<details id="fp-evidence"><summary>${t('공개 모델은 두 자료에서 얼마나 맞았나', 'How well did the public model do?')}</summary>
   <p>${t('식전 센서값에서 20 mg/dL 오른 첫 구간을 예측했습니다. 각 참여자의 비중은 같습니다. 도중에 입력한 가정은 아래 검증에 영향을 주지 않습니다.', 'The event is a rise of 20 mg/dL from baseline. Participants have equal weight. Your edits do not change this evaluation.')}</p>
    ${Object.entries(sites)
      .map(([k, s]) => {
        const column = (xs) => xs.map((v) => '<span>' + pct(v) + '</span>').join('');
        return `<div class="fp-table"><strong>${label(k)} · ${s.people}${t('명', ' people')} · ${s.starts}${t('건', ' meals')}</strong>
        <b>${t('경과 분', 'Minute')}</b><span>15</span><span>30</span><span>45</span><span>60</span>
        <b>${t('관측', 'Observed')}</b>${column(s.observed)}
        <b>${t('전체 이력', 'Full')}</b>${column(s.predicted)}</div>`;
      })
      .join('')}
    <p>${t('누적확률 제곱 오차는 낮을수록 좋습니다. 브르노에서 긴 이력의 이득은 불확실했고, 듀크로 옮겼을 때는 학습 집단의 빈도만 쓴 쪽이 더 좋았습니다.', 'Lower mean Brier scores are better. Full memory had no clear advantage at Brno. Training frequencies alone performed better at Duke.')}</p>
    <div class="fp-table fp-scores"><b>${t('시작 시', 'At issue')}</b><span>${label('brno')}</span><span>${label('duke')}</span>
    ${Object.entries({ ...names(t), frequency: t('학습 빈도', 'Frequency') })
      .map(
        ([k, name]) =>
          `<b>${name}</b><span>${sites.brno.scores[k].toFixed(4)}</span><span>${sites.duke.scores[k].toFixed(4)}</span>`,
      )
      .join('')}</div>
    <p>${t('학습 시 한 끼를 15분으로 가정했습니다. 첫 섭취부터 여러 식사를 미리 알려 주거나 동작을 중단하는 경우는 탐색용입니다. 운동과 날씨의 센서 효과는 학습하지 않았습니다.', 'Training assumed one 15-minute intake. Multiple intakes and responding to a simulated path are exploratory. This sensor model has no activity or weather input.')}</p>
    <p>${t('옅은 선은 가상 경로 32개, 아래 초록 띠는 A의 섭취 시간입니다. 각 점을 이은 선은 보기용입니다. 극단적인 표본은 실제 센서 범위를 벗어날 수 있습니다.', 'Faint lines show 32 model paths. The green strip marks A intake. Lines between points are guides. Extreme samples can fall outside the sensor range.')}</p>
    ${S.PassageGaps.evidence(t, sites, label)}
    <p>BUT CGM 1.0.0 · Šaclová et al. · CC BY 4.0<br>BIG IDEAs Lab 1.1.3 · Cho et al. · ODC-By 1.0</p></details>`;
  }
  function markup(t) {
    return `<section id="ic-passage" hidden>
   <div class="fp-options"><label>${t('식전 대비', 'Rise by')} <span>+ <input id="fp-rise" type="number" min="1" max="100" step="1" required value="20"> mg/dL</span></label>
   <select id="fp-mode" aria-label="${t('시간에 따른 센서 오차', 'Temporal dependence')}">${Object.entries(
     names(t),
   )
     .map(([k, v]) => `<option value="${k}">${v}</option>`)
     .join('')}</select>${S.PassageTrainingView.toggle(t)}</div>${S.PassageTrainingView.markup(t)}
   <div class="fp-entry-row"><div id="fp-from"></div><button type="button" id="fp-to-input" aria-controls="fp-sensors"></button></div>
   <div class="fp-summary" id="fp-numbers" aria-live="polite"></div>
   <div class="fp-key"><span>${t('선택 경로 A', 'Selected path A')}</span><span id="fp-trace-b" hidden>${t('중단 B', 'Stop B')}</span><span>${t('A 평균', 'A mean')}</span><span>${t('기준', 'Level')}</span><span id="fp-seen" hidden>${t('입력', 'Given')}</span><span id="fp-missing" hidden>${t('누락 · 추정', 'Gap estimate')}</span><small>CGM · mg/dL</small></div>
   <div id="fp-graph"></div>
   <div id="fp-legend"><span>${t('첫 도달 · 5분 간격', 'First visit · 5 min bins')}</span><span id="fp-detail"></span></div>
   <div id="fp-bars"></div>
  </section>`;
  }
  function controls(t) {
    const button = (id, text, cls = '') => `<button type="button" id="fp-${id}" class="${cls}">${text}</button>`;
    return `<section id="ic-passage-tools" hidden>
   <div class="fp-choices"><label>${t('가상 경로', 'Sample')} <input id="fp-index" type="number" min="1" max="4096" step="1" required value="1"> / 4,096</label>
   ${button('next', t('다음', 'Next'))} ${button('example', t('식사 중 도달한 예', 'Visit during a meal'))}</div>
   <div class="fp-response">${button('hit', t('첫 도달', 'First visit'))}
   <label><input id="fp-stop" type="checkbox"> <span id="fp-stop-label"></span></label></div>
   <p id="fp-action" aria-live="polite"></p>
   ${S.PassageGaps.controls(t)}
   <p id="fp-warning">${t('실험용입니다. 공개 모델로 듀크에서 +20 mg/dL에 15분 내 도달할 비율은 전체 이력 모형이 28.7%, 실제는 2.3%였습니다. 행동 기준으로 쓰지 마세요.', 'Research only. At Duke the public full model forecast a +20 mg/dL rise by +15 in 28.7% versus 2.3% observed. Do not use to guide actions.')}</p>
   ${evidence(t)}</section>`;
  }

  function readings(s) {
    const text = s.normalize('NFKC').trim();
    const list = text.split(/(?:\s*[,;]\s*|\s+)/u);
    if (
      list.length > 12 ||
      !list.length ||
      !list.every((q) => q === P.gap || (/^\d+(?:\.\d+)?$/.test(q) && Number(q) >= 40 && Number(q) <= 400))
    )
      throw RangeError('reading');
    return list.map((v) => (v === P.gap ? P.gap : Number(v)));
  }

  function extract(text) {
    const m = /(?:^|[\s,;|])(?:센서\s*(?:기록|값|가정)|(?:sensor|cgm)\s+readings?)\s*[:：]?\s*(.*)$/iu.exec(text);
    if (!m) return { text };
    try {
      return {
        text: text
          .slice(0, m.index)
          .trim()
          .replace(/[,;|]+$/u, '')
          .trim(),
        prefix: readings(m[1]),
      };
    } catch {
      throw RangeError('sensorList');
    }
  }

  function create(root, l, signal, { seek, session, redraw, save }) {
    const { t, at } = l;
    const $ = (k) => root.querySelector('#fp-' + k);
    const on = (k, event, fn) => $(k).addEventListener(event, fn, { signal });
    const training = S.PassageTrainingView.create(root, t, signal, { save, redraw });
    const gaps = S.PassageGaps.create(root, t, signal, seek);
    let comparison, receipt, queued;
    let state,
      view,
      enabled,
      key = '',
      observed = [],
      memory = 'full',
      rise = 20,
      index = 0;
    let forecast,
      initial,
      stats,
      graph,
      choice,
      hit,
      pathHit,
      minute = 0,
      stale = false;
    const min = t('분', ' min');
    const clock = (m) => at(state.start, state.origin + m);
    // The graph includes the hidden past. The controller cannot read it.
    function first(i, includeGaps = false) {
      const j = forecast
        .path(i)
        .findIndex((v, q) => q > 0 && (includeGaps || observed[q - 1] !== P.gap) && v >= stats.target);
      return j < 0 ? null : j * 5;
    }
    function during(m) {
      return (
        m !== null &&
        m >= observed.length * 5 &&
        state.origin + m < 1440 &&
        view.local.some((e) => e.at <= m && m < e.at + e.minutes)
      );
    }
    function reset() {
      $('sensors').value = '';
      $('sensors').setCustomValidity('');
      observed = [];
      receipt = null;
      stale = false;
    }
    function setup(s, v, active) {
      const stamp = JSON.stringify([s.start, s.origin, s.history, v.local]);
      if (stamp !== key) {
        reset();
        index = 0;
        $('index').value = '1';
        $('stop').checked = false;
        key = stamp;
      }
      if (queued) {
        receipt = S.PassageGaps.recovery(queued, observed, stats, training.model, memory, rise);
        $('sensors').setCustomValidity('');
        stale = false;
        observed = queued;
        queued = null;
        $('sensors').value = observed.join(', ');
      }
      state = s;
      view = v;
      enabled = active && !!v.a;
      choice = graph = forecast = initial = stats = null;
      if (!enabled) return;
      const levels = Array.from({ length: 13 }, (_, i) => v.a[5 * i].value);
      const reference = P.paths(levels, observed, memory);
      comparison = reference.visit(rise);
      const predict = (prefix) =>
        P.compute(s.history, s.start + s.origin, v.local, prefix, memory, training.model);
      try {
        forecast = training.model ? predict(observed) : reference;
        stats = training.model ? forecast.visit(rise) : comparison;
        initial = observed.length
          ? (training.model ? predict([]) : P.paths(levels, [], memory)).visit(rise)
          : stats;
      } catch (err) {
        if (!training.model || !(err instanceof RangeError)) throw err;
        training.warn();
        forecast = reference;
        stats = comparison;
        initial = observed.length ? P.paths(levels, [], memory).visit(rise) : stats;
      }
      training.compare(stats.by[11], comparison.by[11], forecast.mu);
      if (receipt && (memory !== receipt.memory || training.model !== receipt.model || rise !== receipt.rise))
        receipt = null;
      gaps.show(forecast, stats, receipt, stale);
      hit = first(index);
      pathHit = first(index, true);
      const stop = $('stop').checked;
      let info = '';
      if (stop) {
        if (hit !== null && hit < observed.length * 5) {
          info = t(
            '입력한 센서 이력에 이미 도달 기록이 있어 지난 식사를 바꿀 수 없습니다.',
            'This visit is in the observed past. Earlier intakes are locked.',
          );
        } else if (hit === null) {
          info =
            pathHit === null
              ? t(
                  '이 경로는 60분 안에 도달하지 않아 식사를 바꾸지 않았습니다.',
                  'No visit through +60. The intake stays as planned.',
                )
              : t(
                  '60분 안에 기준을 넘은 구간은 모두 누락된 시점입니다. 원래 식사를 유지합니다.',
                  'All visits through +60 occurred in gaps. The intake stays as planned.',
                );
        } else if (!view.events || state.origin + hit >= 1440) {
          info = t('전신 일정과 하루 범위를 확인하세요.', 'Check the body plan and day boundary.');
        } else if (!during(hit)) {
          info = t(
            '도달 시점에는 먹는 중이 아닙니다. 원래 일정을 유지합니다.',
            'No active intake then. Keeping the original plan.',
          );
        } else {
          try {
            choice = P.cut(state, view, session.body(), hit, observed, memory, training.model);
            const g = choice.removed.map(f);
            const diff = f(choice.forecast.path(index)[12] - forecast.path(index)[12]);
            info =
              t('B · ', 'B · ') +
              clock(hit) +
              t(' 중단. 줄어든 양 · 탄수화물 ', ' stop. Removed · carbs ') +
              g[0] +
              t(' g · 지방 ', ' g · fat ') +
              g[1] +
              t(' g · 단백질 ', ' g · protein ') +
              g[2] +
              ' g. ' +
              t('같은 변동을 준 +60분 차이 ', 'At +60 with the same innovations ') +
              (diff > 0 ? '+' : '') +
              diff +
              ' mg/dL.';
          } catch (error) {
            if (!(error instanceof RangeError)) throw error;
            info = t(
              '이 구간에서 식사를 중단할 수 없습니다. 일정을 확인하세요.',
              'Cannot interrupt this intake. Check the schedule.',
            );
          }
        }
      } else
        info = t(
          '3D에는 바꾼 섭취량만 반영하고 센서값은 별도로 계산합니다.',
          'Only meal edits affect the body and specimen.',
        );
      if (observed.includes(P.gap))
        info += t(' 누락 시점의 추정값으로 식사를 중단하지 않습니다.', ' Gap estimates never trigger a stop.');
      $('action').textContent = info;
      $('trace-b').hidden = !choice;

      $('hit').disabled = pathHit === null;
      $('hit').textContent =
        pathHit === null
          ? t('60분 내 미도달', 'No visit by +60')
          : (pathHit !== hit ? t('추정 첫 도달 ', 'Gap visit ') : t('첫 도달 ', 'First visit ')) +
            clock(pathHit) +
            ' · +' +
            pathHit +
            min;
      $('from').textContent =
        'A · ' +
        clock(0) +
        ' · ' +
        t('식전 ', 'Baseline ') +
        f(levels[0]) +
        ' → ' +
        t('기준 ', 'Level ') +
        f(stats.target) +
        ' mg/dL · ' +
        t('탄수화물 ', 'Carbs ') +
        f(view.total[0]) +
        ' g';
      const card = (label, value) => `<div><span>${label}</span><b>${pct(value)}</b></div>`;
      $('numbers').innerHTML =
        card(t('30분 안에 도달', 'Visit by +30'), stats.by[5]) +
        card(t('60분 안에 도달', 'Visit by +60'), stats.by[11]) +
        card(t('60분 내 미도달', 'No visit by +60'), stats.none);
      $('bars').innerHTML = V.bars(t, stats);
      $('example').disabled = !view.events || !view.local.length;
      message();
    }
    function message() {
      const base = observed.length
        ? '+' +
          5 * observed.length +
          min +
          t('까지 반영. +60 누적확률 · 입력 전 ', ' entered. Visit by +60 · before ') +
          pct(initial.by[11]) +
          ' → ' +
          pct(stats.by[11])
        : t('식사나 식전 이력을 바꾸면 입력값을 지웁니다.', 'Meal or history changes clear these entries.');
      gaps.pending(stale);
      $('prefix').textContent = stale
        ? t('새 입력을 반영하기 전입니다.', 'Pending changes. Update to use them.')
        : base;
    }
    function resize() {
      if (!enabled) return;
      graph = V.chart($('graph'), l, forecast, index, stats, choice, view.local);
      move(minute);
    }
    function move(m) {
      minute = m;
      if (!enabled || !graph) return;
      graph.move(m);
      const j = Math.floor(m / 5),
        p = j ? stats.first[j - 1] : 0;
      const arr = graph.b ? ' · B ' + f(graph.b[j]) : '';
      const visit = j ? ' · ' + pct(p) : '';
      const name = observed[j - 1] === P.gap ? t('추정', 'Gap') : 'A';
      $('detail').textContent = '+' + 5 * j + min + ' · ' + name + ' ' + f(graph.a[j]) + arr + visit;
      for (const b of $('bars').children) b.setAttribute('aria-pressed', String(+b.dataset.bin === j - 1));
    }
    function select(i) {
      index = i;
      $('index').value = index + 1;
      redraw(() => (choice ? hit : (pathHit ?? 60)));
    }
    function number(k, apply) {
      on(k, 'change', () => {
        const el = $(k);
        if (!el.reportValidity()) {
          el.value = k === 'rise' ? rise : index + 1;
          return;
        }
        apply(el.valueAsNumber);
      });
      on(k, 'keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          e.target.blur();
        }
      });
    }
    number('rise', (v) => {
      rise = v;
      redraw();
    });
    number('index', (v) => select(v - 1));
    on('next', 'click', () => select((index + 1) % P.count));
    on('hit', 'click', () => {
      if (pathHit !== null) seek(pathHit);
    });
    on('stop', 'change', () => {
      redraw(() => (choice ? Math.min(60, hit + 15) : undefined));
    });
    on('example', 'click', () => {
      for (let n = 1; n <= P.count; n++) {
        const i = (n + index) % P.count;
        if (during(first(i))) return select(i);
      }
      $('action').textContent = t(
        '현재 입력에서 식사 중 새로 도달한 경로가 없습니다.',
        'No paths with a new visit during an intake under these inputs.',
      );
    });
    on('mode', 'change', () => {
      memory = $('mode').value;
      redraw();
    });
    on('graph', 'click', (event) => {
      if (graph) seek(graph.minute(event));
    });
    on('bars', 'click', (e) => {
      const b = e.target.closest('[data-bin]');
      if (!b || !enabled) return;
      const i = Number(b.dataset.bin);
      seek(Math.min(60, 5 * (i + 1)));
      if (i === 12) {
        $('detail').textContent = t('60분까지 미도달 ', 'No visit by +60 ') + pct(stats.none);
        for (const q of $('bars').children) q.setAttribute('aria-pressed', String(q === b));
      }
    });
    on('sensors', 'input', () => {
      stale = true;
      $('sensors').setCustomValidity('');
      message();
    });
    on('sensors', 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        $('update').click();
      }
    });
    on('update', 'click', () => {
      try {
        const next = readings($('sensors').value);
        receipt = S.PassageGaps.recovery(next, observed, stats, training.model, memory, rise);
        observed = next;
      } catch {
        $('sensors').setCustomValidity(
          t(
            '센서값 40~400 또는 ?를 시간 순서대로 1~12개 입력하세요.',
            'Enter 1–12 readings (40–400) or ? in order.',
          ),
        );
        $('sensors').reportValidity();
        return;
      }
      stale = false;
      redraw(() => observed.length * 5);
    });
    on('reset', 'click', () => {
      reset();
      redraw();
    });
    function csv() {
      const cols = [
        'minute',
        'memory',
        'rise_mg_dl',
        'level_mg_dl',
        'path_id',
        'given_cgm',
        'mean_a',
        'sd_a',
        'path_a',
        'first_probability',
        'by_probability',
        'no_visit_by_60',
        'original_by_probability',
        'stop_minute',
        'path_b',
        'model_source',
        'public_by_probability',
        'issued_minute',
        'bin_source',
        'previous_by_probability',
        'if_no_visit_by_probability',
      ];
      const lines = [cols];
      for (let i = 0; i <= 12; i++)
        lines.push([
          i * 5,
          memory,
          rise,
          stats.target,
          index + 1,
          i ? (Number.isFinite(observed[i - 1]) ? observed[i - 1] : '') : forecast.start,
          forecast.mu[i],
          forecast.sd[i],
          graph.a[i],
          i ? stats.first[i - 1] : 0,
          i ? stats.by[i - 1] : 0,
          stats.none,
          i ? initial.by[i - 1] : 0,
          choice?.minute ?? '',
          graph.b?.[i] ?? '',
          training.model?.source ?? 'brno',
          i ? comparison.by[i - 1] : 0,
          5 * observed.length,
          !i ? 'baseline' : i > observed.length ? 'future' : observed[i - 1] === P.gap ? 'gap' : 'given',
          i ? (receipt?.previous.by[i - 1] ?? '') : '',
          i > observed.length ? (stats.ifNoVisit?.[i - observed.length - 1] ?? '') : '',
        ]);
      return lines.map((row) => row.join(',')).join('\r\n') + '\r\n';
    }
    function plan(original) {
      return choice
        ? { ...original, events: choice.trial.after.events, assumptions: choice.trial.assumptions }
        : original;
    }
    return {
      setup,
      stage(prefix) {
        queued = prefix;
      },
      resize,
      move,
      csv,
      plan,
      get current() {
        return choice;
      },
      get ready() {
        return enabled;
      },
    };
  }
  S.PassageView = Object.freeze({ markup, controls, readings, create, extract });
})(globalThis.HWMStudio);
