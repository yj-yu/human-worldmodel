/* Local next-interval experiment. The measured quantities in the score
 * are intervals between annotations. Ventricular motion is synthetic. */
(function (S) {
  'use strict';
  const F = S.BeatFit,
    P = S.BeatPlot;
  const methods = (t) => ({
    persistence: t('직전 간격 반복', 'Repeat last'),
    history: t('박동 이력 8개', '8 intervals'),
    fresh: t('이력 4개 + 호흡', '4 intervals + RESP'),
    matched: t('박동 이력 4개', '4 intervals'),
    delayed: t('이력 4개 + 10초 전 호흡', '4 intervals + delayed RESP'),
  });
  function markup({ t }) {
    const b = (k, label) => `<button type="button" data-btf="${k}">${label}</button>`;
    const metric = (k, label) => `<div><span>${label}</span><strong id="btf-${k}"></strong></div>`;
    const knob = (k, label, max) =>
      `<label class="btl-knob"><span>${label}<output id="btf-${k}-out" for="btf-${k}"></output></span><input type="range" id="btf-${k}" min="0" max="${max}" step="${max === 2500 ? 50 : 1}"></label>`;
    return `<div class="btf-layout">
    <aside class="btf-controls">
     <section class="btl-section">
      <h3>${t('신호 선택', 'Choose a signal')}</h3>
      <div class="btl-pair">${b('synthetic', t('가상 신호', 'Simulate'))}${b('local', t('내 CSV', 'Local CSV'))}</div>
      <div id="btf-demo">
        <p id="btf-origin"></p>
        ${b('sync', t('현재 3D 설정으로 다시 학습', 'Refit from current 3D settings'))}
        ${knob('noise', t('간격에 더한 잡음', 'Interval noise'), 70)}
        ${knob('lag', t('120초 후 센서 지연', 'Sensor lag after 120 s'), 2500)}
        <small>${t('지연은 가상 호흡 센서에만 적용합니다. 같은 모의 박동으로 시차의 영향을 볼 수 있습니다.', 'Delay affects the virtual respiratory sensor alone. The underlying beat train is identical.')}</small>
        ${b('example', t('가상 예제 CSV 저장', 'Save example CSV'))}
      </div>
      <div id="btf-own" hidden>
        <label>${t('초당 표본 수 (Hz)', 'Sample rate (Hz)')}<input type="number" id="btf-rate" step="1" min="4" max="5000" value="250" required></label>
        <label>${t('호흡과 박동 CSV', 'Respiration and beats CSV')}<input type="file" id="btf-input" accept=".csv,text/csv"></label>
        <small>${t('첫 줄은 resp,beat입니다. 0초부터 표본당 한 줄씩 입력하세요. 첫 열은 호흡 신호로 빈칸은 결측입니다. 둘째 열은 한 채널에서 박동이 시작되는 표본만 1, 나머지는 0입니다.', 'Use the header resp,beat and one row per sample from time zero. Supply the respiratory signal in column one and leave gaps blank. Use 1 at each beat annotation from one lead and 0 elsewhere in column two.')}</small>
        <small>${t('최대 300초 · 48 MiB · 4~5,000 Hz · 이름과 날짜는 넣지 마세요.', 'Up to 300 s · 48 MiB · 4–5,000 Hz. Omit names and dates.')}</small>
      </div>
      ${b('fit', t('처음 2분으로 학습하고 비교', 'Fit first 2 min & compare'))}
      <p id="btf-notice" role="status"></p>
     </section>
     <section class="btl-section">
       <h3>${t('저장한 계수로 평가', 'Evaluate a saved model')}</h3>
       <label>${t('박동 모델 JSON', 'Beat model JSON')}<input type="file" id="btf-json" accept=".json,application/json"></label>
       ${b('frozen', t('다시 학습하지 않고 평가', 'Evaluate without refitting'))}
       <small>${t('같은 사람과 센서의 별도 기록을 넣으세요. 표본 주파수와 신호 눈금, 방향이 같아야 합니다.', 'Use another recording from the same person and sensor. Match the sampling rate, signal scale and polarity.')}</small>
     </section>
     <section class="btl-section">
       <h3>${t('이 기기에서만 계산', 'Computed on this device')}</h3>
       <small>${t('앱은 파일을 전송하거나 브라우저 저장소에 기록하지 않습니다. 내려받은 계수와 박동별 수치도 개인의 건강 정보를 담을 수 있습니다.', 'The app neither sends files nor writes them to browser storage. Downloaded coefficients and interval tables can contain sensitive health information.')}</small>
       ${b('clear', t('파일 선택과 계산 지우기', 'Clear files and results'))}
     </section>
    </aside>
    <div id="btf-no-result" hidden></div>
    <div id="btf-results" tabindex="-1">
     <div class="btl-row btf-heading"><h3 id="btf-name"></h3><span id="btf-count"></span>${b('settings', t('신호와 파일 ↓', 'Signal & files ↓'))}</div>
     <div class="btf-metrics">
      ${metric('mae-a', t('박동 이력만', 'History only'))}
      ${metric('mae-b', t('호흡 포함', 'With respiration'))}
      ${metric('delta', t('오차 차이', 'MAE difference'))}
     </div>
     <small>${t('평균 절대오차 · 차이가 음수이면 호흡을 더했을 때 오차가 작습니다.', 'Mean absolute error. A negative difference favors adding respiration.')}</small>
     <div class="btl-row btf-pick">
       <label>${t('예측 방법', 'Forecast')}
        <select id="btf-method">${Object.entries(methods(t))
          .map(([k, label]) => `<option value="${k}">${label}</option>`)
          .join('')}</select>
       </label>
       ${b('worst', t('오차가 가장 큰 박동', 'Largest error'))}
     </div>
     <div class="btf-legend"><b>${t('기록된 간격', 'Annotated interval')}</b><b>${t('다음 간격 예측', 'Prediction')}</b><span id="btf-current"></span></div>
     <canvas id="btf-plot" role="img" aria-label="${t('120초 이후 주석 간격과 다음 박동 예측', 'Recorded and forecast intervals from 120 s')}"></canvas>
     <input id="btf-row" type="range" min="0" step="1" aria-label="${t('평가할 박동', 'Test beat')}">
     <div class="btf-clocks">
       <div><b id="btf-observed"></b><b id="btf-predicted"></b></div>
       <div id="btf-ventricle" tabindex="0" role="group" aria-label="${t('기록과 예측을 함께 회전. 방향키와 더하기, 빼기, 0을 사용하세요.', 'Rotate both hearts. Use arrow keys, plus, minus and zero.')}">
         <div data-beat-body></div><div data-beat-lv hidden></div>
         <div class="btf-end" aria-hidden="true"><i hidden>${t('완료', 'End')}</i><i hidden>${t('완료', 'End')}</i></div>
       </div>
       <div class="btl-row btf-scrub">
         ${b('play', t('한 박동 재생', 'Play beat'))}
         <input type="range" id="btf-time" min="0" max="1000" step="1" aria-label="${t('박동 경과 시간', 'Elapsed in beat')}">
         <output id="btf-elapsed" for="btf-time"></output>
       </div>
       <div class="btl-row btf-anatomy" id="btf-tools">
        <select id="btf-layer" aria-label="${t('비교할 심장 구조', 'Compare anatomy')}">${['four', 'short', 'surface', 'valves', 'casts', 'wall'].map((k) => `<option value="${k}">${S.BeatMarkup.labels(t)[k]}</option>`).join('')}</select>
        <span id="btf-structure"></span>
        ${b('front', t('시점 초기화', 'Reset view'))}
       </div>
     </div>
     <small id="btf-why"></small>
     <div class="btf-details">
       <div>
         <h3>${t('방법별 오차', 'Error by method')}</h3>
         <div id="btf-table"></div>
       </div>
       <div>
         <h3>${t('계산에 쓴 표본', 'Coverage')}</h3>
         <p id="btf-coverage"></p>
         <p>${t('개인별로 표준화한 뒤 릿지 회귀를 적용합니다. 벌점은 0.1입니다. 다음 박동이 확인된 뒤에만 채점합니다.', 'Standardize within calibration and fit ridge regression with penalty 0.1. Scoring waits for the next annotation.')}</p>
         <div class="btl-pair">${b('weights', t('모델 JSON', 'Model JSON'))}${b('export', t('예측 CSV', 'Forecast CSV'))}</div>
       </div>
     </div>
     <small>${t('예측은 최근의 실제 박동 정보를 계속 사용합니다. 이 기록 한 개로 다른 사람에게 적용할 수 있는지 판단할 수 없습니다.', 'Each forecast uses the latest observed beats. One recording cannot establish performance in other people.')}</small>
     <small>${t('가상 좌심실 · 평균 형상과 회전, 용적 곡선을 조합한 예시', 'Synthetic LV · mean shape, twist and example volume curve')} · Cho Kim, Hofrichter, Yan et al. · CC BY 4.0</small>
    </div>
   </div>`;
  }
  // Keep the horizontal coordinate in seconds. A gap in common coverage
  // breaks the stroke rather than inserting unobserved beats.
  function chart(canvas, observed, rate, key, index) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(3, Math.max(1.65, window.devicePixelRatio || 1));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const ctx = canvas.getContext('2d');
    ctx.scale(canvas.width / w, canvas.height / h);
    const values = observed.flatMap((r) => [r.target, r.predictions[key]]);
    const span = Math.max(40, Math.max(...values) - Math.min(...values));
    const y0 = Math.min(...values) - span * 0.08;
    const Y = (y) => h - 20 - ((y - y0) / (1.16 * span)) * (h - 31);
    const X = (k) => 49 + ((k - 120) * (w - 65)) / 140;
    const row = observed[index];
    ctx.lineWidth = 1;
    ctx.textBaseline = 'middle';
    ctx.font = '11px system-ui, sans-serif';
    const line = (x, y, a, b, color) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(a, b);
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    for (let i = 0; i <= 4; i++) {
      const y = y0 + (1.16 * span * i) / 4;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#abc3d7';
      ctx.fillText(Math.round(y), 43, Y(y), 39);
      line(49, Y(y), w - 16, Y(y), '#284156');
    }
    const ticks = w < 450 ? [120, 190, 260] : [120, 140, 160, 180, 200, 220, 240, 260];
    for (const t of ticks) {
      const x = X(t);
      ctx.fillStyle = '#a5bcd0';
      ctx.textAlign = t === 260 ? 'right' : 'center';
      ctx.fillText(t + ' s', x, h - 7);
    }
    ctx.textAlign = 'left';
    ctx.fillText('ms', 0, 11);
    const dot = (x, y, color) => {
      ctx.beginPath();
      ctx.arc(x, y, 3.3, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#091727';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };
    line(X(row.sample / rate), 5, X(row.sample / rate), h - 20, '#d7edfa');
    for (const [access, color] of [
      [(v) => v.target, P.fixed],
      [(v) => v.predictions[key], P.coupled],
    ]) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.45;
      ctx.lineJoin = 'round';
      let last = null;
      for (const v of observed) {
        const x = X(v.sample / rate),
          y = Y(access(v));
        if (!last || Math.abs(((v.sample - last.sample) * 1000) / rate - last.target) > 0.01)
          ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        last = v;
      }
      ctx.stroke();
      dot(X(row.sample / rate), Y(access(row)), color);
    }
  }
  function pick(times, rate, x, width) {
    const k = (120 + ((x - 49) * 140) / Math.max(1, width - 65)) * rate;
    return times.reduce(
      (best, v, i) => (Math.abs(v.sample - k) < Math.abs(times[best].sample - k) ? i : best),
      0,
    );
  }
  function createPreview(host, { t, ko }, { software, initial }) {
    const el = (k) => host.querySelector('#btf-' + k);
    const play = host.querySelector('[data-btf=play]');
    const L = S.Ventricle;
    const state = L.beat(75, L.sample.stroke);
    const stage = el('ventricle');
    let periods = null,
      running = false,
      task = 0,
      last = 0,
      engine,
      disposed = false;
    const span = () => Math.max(...periods);
    const seek = el('time');
    const endLabels = stage.querySelectorAll('.btf-end i');
    const layer = el('layer');
    if ([...layer.options].some((o) => o.value === initial)) layer.value = initial;
    const touch = (moving = false) => {
      if (render || disposed || !periods || host.hidden) return;
      render = requestAnimationFrame(() => {
        render = 0;
        draw(moving);
      });
    };
    let render = 0;
    function pause() {
      running = false;
      last = 0;
      cancelAnimationFrame(task);
      task = 0;
      play.textContent = t('한 박동 재생', 'Play beat');
    }
    function draw(moving = false) {
      if (!periods || disposed || host.hidden || stage.hidden || !stage.clientWidth) return;
      if (!engine) {
        engine = S.BeatScene.create(stage, {
          software,
          change: touch,
          selected(part) {
            el('structure').textContent = part ? (ko ? part.ko : part.name) || part.key : '';
          },
        });
      }
      engine.layer(layer.value);
      const elapsed = (span() * seek.valueAsNumber) / 1000;
      const [baseBeat, beat] = periods.map((period, i) => {
        endLabels[i].hidden = elapsed + 1e-7 < period;
        // This stretches a single reference cycle in time. Both shapes
        // use the same geometry, independent of all imported values.
        return Math.min(1, elapsed / period);
      });
      const info = engine.draw(
        { heart: state },
        { baseBeat, beat, phase: 0 },
        !!moving || (running && seek.valueAsNumber < 1000),
      );
      if (info) {
        stage.dataset.mode = layer.value;
        stage.dataset.backend = info.backend;
        stage.dataset.observed = String(baseBeat);
        stage.dataset.prediction = String(beat);
      }
      el('elapsed').textContent = elapsed.toFixed(1) + ' ms';
      seek.setAttribute('aria-valuetext', el('elapsed').textContent);
    }
    function tick(now) {
      if (!running || disposed) return;
      const step = last ? (now - last) / 4 : 0;
      last = now;
      seek.value = Math.min(1000, seek.valueAsNumber + (1000 * step) / span());
      draw();
      if (seek.valueAsNumber === 1000) pause();
      else task = requestAnimationFrame(tick);
    }
    function start() {
      if (running || !periods) {
        pause();
        return;
      }
      running = true;
      seek.value = 0;
      play.textContent = t('일시 정지', 'Pause');
      task = requestAnimationFrame(tick);
    }
    function show(actual, prediction) {
      pause();
      const valid = [actual, prediction].every((v) => Number.isFinite(v) && v >= 125 && v <= 4000);
      stage.hidden = el('tools').hidden = play.parentElement.hidden = !valid;
      el('observed').textContent = t('기록 ', 'Observed ') + actual.toFixed(1) + ' ms';
      el('predicted').textContent = t('예측 ', 'Predicted ') + prediction.toFixed(1) + ' ms';
      el('why').textContent = valid
        ? t(
            '가상 심장의 한 주기를 각 간격에 맞춰 ¼배속으로 재생합니다. 먼저 끝난 쪽은 멈춥니다. 실제 수축 시점과 심장 모양은 알 수 없습니다.',
            'One virtual heartbeat per interval at ¼ speed. The shorter cycle waits at its endpoint. Heart geometry and contraction were not measured.',
          )
        : t(
            '그림은 125~4,000 ms 구간만 표시합니다. 채점에는 원래 예측값을 사용합니다.',
            'Only intervals of 125–4,000 ms are animated. Scoring uses the original prediction.',
          );
      if (!valid) {
        periods = null;
        return;
      }
      periods = [actual, prediction];
      seek.value = (1000 * Math.min(...periods) * 0.22) / span();
      draw();
    }
    return {
      start,
      pause,
      show,
      front() {
        engine?.action('reset');
      },
      clear() {
        pause();
        cancelAnimationFrame(render);
        render = 0;
        for (const key of ['observed', 'prediction', 'backend', 'mode']) delete stage.dataset[key];
        periods = null;
        seek.value = 0;
        seek.removeAttribute('aria-valuetext');
        stage.hidden = true;
        el('why').textContent = '';
      },
      draw,
      dispose() {
        disposed = true;
        pause();
        cancelAnimationFrame(render);
        periods = null;
        engine?.dispose();
      },
    };
  }
  S.BeatFitView = Object.freeze({ markup, methods, chart, pick, createPreview });
})(globalThis.HWMStudio);
