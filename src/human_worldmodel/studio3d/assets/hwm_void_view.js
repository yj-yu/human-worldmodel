/* Two clocks on a single urinary inventory. Replay controls are transient.
 * The scenario editor and the day timeline retain ownership of all events. */
(function (S) {
  'use strict';
  const { icon, btn } = S.WorldView;
  const C = S.VoidClock;
  const active = (st) => st.studyMode === 'void';
  const button = (key, tip, body = '', css = '') => btn('vo-' + key, tip, body, css);
  const tool = (key, tip, kind) => button(key, tip, icon(kind, 15), 'wvo-tool');
  const title = (el, s) => {
    el.title = s;
    el.setAttribute('aria-label', s);
  };
  function text(el, s) {
    if (el.textContent !== s) el.textContent = s;
  }
  const fmt = (v, d = 1) =>
    v === null ? '—' : v > 0 && v < 0.5 * 10 ** -d ? '<' + (10 ** -d).toFixed(d) : v.toFixed(d);
  const clocks = {
    game: ['기본 유량', 'Default rate'],
    root: ['논문 · 제곱근', 'Fig 5 · √V'],
    median: ['논문 · 중앙값', 'Fig 5 · median'],
    firstTime: ['보정 · 같은 시간', 'Fixed time'],
    firstRate: ['보정 · 같은 유량', 'Fixed rate'],
    firstRoot: ['보정 · 제곱근', 'Calibrated √V'],
  };
  const sources = {
    initial: ['시작 시 방광', 'Initial bladder'],
    transit: ['시작 시 이동 중', 'Already in transit'],
    earlier: ['그 전에 생성', 'Formed earlier'],
    window: ['선택 구간에 생성', 'Selected interval'],
    later: ['그 뒤에 생성', 'Formed later'],
  };
  const opts = (items, fn) => items.map((k) => `<option value="${k}">${fn(k)}</option>`).join('');
  function markup(t) {
    return `<section id="w-void" hidden aria-label="${t('방광과 배뇨 과정', 'Bladder and voiding')}">
    <div id="wvo-top">
      <strong>${icon('water', 17)}<span>${t('방광', 'Bladder')}</span></strong>
      <select id="wvo-event" aria-label="${t('배뇨 시각 선택', 'Choose a void')}"></select>
      <div class="wvo-tabs">
       ${button('cut', t('방광 단면', 'Bladder cutaway'), t('단면', 'Cut'))}
       ${button('shell', t('바깥 표면', 'Outer shell'), t('겉면', 'Shell'))}
       ${button('tract', t('콩팥부터 방광까지', 'Kidneys to bladder'), t('경로', 'Tract'))}
      </div>
      ${tool('lights', t('흐름 표시 전환', 'Toggle flow markers'), 'water')}
      ${tool('close', t('전신으로 돌아가기', 'Return to body'), 'close')}
    </div>
    <div id="wvo-field">
      <svg id="wvo-lines" aria-hidden="true"><g><path/><circle r="2.6"/></g><g><path/><circle r="2.6"/></g></svg>
      <div id="wvo-left" class="wvo-pin"><small></small><strong></strong><span></span></div>
      <div id="wvo-right" class="wvo-pin"><small></small><strong></strong><span></span></div>
      <div id="wvo-foot"><span id="wvo-badge"></span><span id="wvo-limit" hidden></span><span id="wvo-caution" hidden></span><small id="wvo-chem"></small></div>
    </div>
    <div id="wvo-dock">
     <div id="wvo-head">
       <div class="wvo-tabs">
        ${button('fill', t('선택 시각까지 차오른 과정', 'Replay filling until the selected minute'), t('저장', 'Filling'))}
        ${button('out', t('선택한 시각의 배출 과정', 'Replay this withdrawal'), t('배출', 'Flow'))}
       </div>
       <span id="wvo-time"></span>
       <span id="wvo-velocity"></span>
       ${tool('peak', t('최대 유량으로 이동', 'Go to peak rate'), 'targets')}
     </div>
     <div id="wvo-plot">
       <svg id="wvo-chart" aria-hidden="true" viewBox="0 0 600 78" preserveAspectRatio="none"></svg>
       <input id="wvo-seek" type="range" min="0" max="10000" step="1" value="0" aria-label="${t('재생 위치', 'Playback position')}">
     </div>
     <div id="wvo-controls">
       ${tool('restart', t('처음으로', 'Rewind'), 'back')}
       ${tool('play', t('재생', 'Play'), 'play')}
       ${tool('end', t('마지막으로', 'Go to end'), 'forward')}
       ${button('speed', t('재생 속도 변경', 'Change playback speed'), '1×')}
       <select id="wvo-clock" aria-label="${t('배뇨 시간 가정', 'Duration model')}">${opts(C.timing, (k) => t(...clocks[k]))}</select>
       <select id="wvo-shape" aria-label="${t('배뇨 유량 파형', 'Rate curve')}">
         <option value="cosine">${t('기본 파형', 'Cosine')}</option>
         <option value="pooled">${t('9회 평균', '9-void mean')}</option>
       </select>
       <span id="wvo-fillKey" hidden>${t('방광량', 'Volume')} · <i>${t('포도당', 'Glucose')}</i></span>
     </div>
    </div>
   </section>`;
  }
  function boardMarkup(t) {
    return `<header><strong>${t('배출액 분석', 'Sample analysis')}</strong>
     <time></time>${button('csv', t('초 단위 유량 CSV', 'Flow CSV in seconds'), 'CSV')}</header>
     <article><small id="wvo-note"></small><h2><b></b> mg/dL</h2>
       <span id="wvo-wv"></span>
       <div id="wvo-sample"></div>
       <div id="wvo-warning" hidden></div>
     </article>
     <div class="wvo-group">
       <label for="wvo-percent">${t('배출 비율', 'Withdrawal')}<b id="wvo-share"></b></label>
       <div class="wvo-row"><input id="wvo-percent" type="range" min="1" max="100" step="1">
       ${button('reset', t('이 시각의 기록과 기본 곡선으로 초기화', 'Reset withdrawal and model'), icon('reset', 13) + t('복원', 'Reset'))}</div>
       <p id="wvo-status"></p>
       <div class="wvo-row wvo-schedule">
       ${button('apply', t('이 시각과 배출 비율만 일정에 반영', 'Schedule just this time and percentage'), t('일정에 넣기', 'Add to day'))}
       ${button('undo', t('일정 변경 취소', 'Undo change to day'), icon('reset', 13) + t('일정 취소', 'Undo edit'))}
       </div>
     </div>
     <div id="wvo-calibration" class="wvo-group" hidden>
       <strong>${t('첫 관측 가정', 'Assume one prior observation')}</strong>
       <label for="wvo-v0">${t('처음 배출한 양', 'Prior volume')}<b></b></label>
       <input id="wvo-v0" type="range" min="10" max="1000" step="5" value="250">
       <label for="wvo-q0">${t('처음 평균 유량', 'Prior mean rate')}<b></b></label>
       <input id="wvo-q0" type="range" min="1" max="60" step=".5" value="12">
       <p>${t('이 화면에서만 쓰는 가정값입니다.', 'Used only in this view.')}</p>
     </div>
     <div id="wvo-summary" class="wvo-group">
       <div class="wvo-row"><strong>${t('재생 시간', 'Timing')}</strong><span id="wvo-total"></span></div>
       <div class="wvo-row"><span>${t('5%에서 95%까지', '5% to 95%')}</span><b id="wvo-central"></b></div>
       <div class="wvo-row"><span>${t('최대 유량', 'Peak rate')}</span><b id="wvo-max"></b></div>
       <p id="wvo-ref"></p>
       ${S.WorldView.research(t,'void')}
     </div>
     <div class="wvo-group">
       <div class="wvo-row"><strong>${t('언제 만들어졌나', 'When was it formed?')}</strong>
        ${button('rows', t('분 단위 구성 내역 CSV', 'Inventory CSV by minute'), 'CSV')}</div>
       <p id="wvo-range"></p>
       <div class="wvo-row wvo-window">
        ${[0, 15, 30, 60].map((k) => button('window-' + k, k ? k + t('분 이내 생성', ' min before this void') : t('전체 구간', 'All minutes'), k ? k + t('분', ' min') : t('전체', 'All'))).join('')}
       </div>
       <div id="wvo-bars"></div>
       <div id="wvo-rows"></div>
       <p id="wvo-transit"></p>
       ${btn('tu-open', t('이 시각의 근위세뇨관과 요당 수지', 'Proximal tubule and urine glucose at this minute'), icon('lens',14) + t('포도당 재흡수', 'Glucose reabsorption'))}
     </div>
     <div class="wvo-row wvo-nav">
       ${button('whole', t('전체 조건별 기여량 보기', 'Explore input contributions'), icon('pulse', 14) + t('몸의 반응', 'Body response'))}
       ${button('anatomy', t('다른 방향으로 자르기', 'Inspect other cutting planes'), icon('group', 14) + t('비뇨계', 'Urinary tract'))}
     </div>
     <details>
      <summary>${t('모형과 자료의 한계', 'Model and evidence')}</summary>
      <p>${t('이 하루는 가상 성인에 대한 계산입니다. 현재 방광이 균일하게 섞인다고 가정해 배출 중 농도는 일정합니다. 매 분 도착분과 이전에 남은 분량을 시간대별로 추적합니다. 음식에서 비롯된 분자의 실제 이동은 알 수 없습니다.', 'A simulated adult with a well-mixed bladder. Concentration stays constant during a withdrawal. We trace the surviving share of each minute’s arrivals. This cannot identify molecules from specific foods.')}</p>
      <p>${t('분 단위 계산에서 배뇨는 한 시점에 반영됩니다. 초 단위 화면은 그 양만 재생합니다. 입자와 주름은 시각적 설명이며 농도나 압력을 측정하지 않습니다. 모형의 크기 범위는 40~550 mL입니다.', 'Voids are instantaneous in the minute solver. Playback distributes the same amounts over seconds. Folds and moving lights are illustrations independent of concentration and pressure. The shell covers 40–550 mL.')}</p>
      <p>${t('기본 평균 유량은 11.47 mL/s입니다. 논문의 1명 9회 그림에서 추정한 것은 5~95% 시간과 구간 평균 파형입니다. 시간 중앙값은 15.57초입니다. 양끝 5%의 곡선은 보간으로 만든 것입니다.', 'The default uses 11.47 mL/s. Figure 5 illustrates nine voids from one person. It supplies the middle 90% duration and mean aligned shape. Median duration was 15.57 s. Quadratic ramps supply the two tails.')}</p>
      <p>${t('첫 관측 보정은 배출량을 평균 유량으로 나눈 시간을 가정합니다. 보조 그림에서 개선 방향이 일정하지 않았습니다. 진료용 모델이 아닙니다.', 'First-reading rules use time implied by volume divided by mean flow. Findings on the supplementary figure were inconsistent. Not for clinical use.')}</p>
      <p>Almas, Dasdelen et al. 2024 · Fig 5 &amp; S2 · CC BY 4.0 · DOI 10.3390/jcm13102857</p>
     </details>`;
  }

  function create(host, st, actions, repaint) {
    const { t, at } = st.l;
    const root = host.querySelector('#w-void'),
      board = host.querySelector('#w-voidBoard');
    board.innerHTML = boardMarkup(t);
    const ui = Object.fromEntries(
      [...root.querySelectorAll('[id]'), ...board.querySelectorAll('[id]')].map((el) => [el.id.slice(4), el]),
    );
    const tools = Object.fromEntries(
      [...root.querySelectorAll('[data-w]'), ...board.querySelectorAll('[data-w]')].map((el) => [
        el.dataset.w.slice(3),
        el,
      ]),
    );
    let prior = st.voidPlayback,
      applied = null;
    const reversible = () =>
      !!applied && applied.snapshot === st.history.at(-1) && applied.events === st.events;
    let run,
      r,
      state,
      p,
      f,
      minute,
      original = prior?.original ?? false;
    let mode = prior?.mode ?? 'out',
      view = prior?.view ?? 'cut',
      lights = prior?.lights ?? true;
    let cursor = prior?.cursor ?? 0,
      speed = prior?.speed ?? 1,
      windowSize = prior?.windowSize ?? 30;
    let saved = prior?.percent ?? null,
      model = { ...C.defaults, ...prior?.model };
    let head = 0,
      foot = 0,
      animation = 0,
      settle = 0,
      box = null;
    let clockState, chart, peak, markers, buttonState, cacheFill;
    const time = (m) => at(run.start, m);
    const pressed = (key, on) => tools[key].setAttribute('aria-pressed', String(on));
    const label = (s, v) => text(board.querySelector('label[for=wvo-' + s + '] b'), v);
    const place = () => (mode === 'fill' ? Math.min(minute, Math.floor(cursor)) : minute);
    const duration = () => (mode === 'fill' ? minute : p.total);
    const selected = () => C.frame(p, mode === 'fill' ? 0 : cursor);
    const stateOfView = () => ({
      original,
      mode,
      view,
      cursor,
      speed,
      windowSize,
      percent: saved,
      lights,
      model: { ...model },
    });
    function distribution() {
      const m = state.sample.at;
      const start = windowSize ? Math.max(0, m - windowSize) : 0;
      const end = Math.max(0, m - r.settings.delay);
      const buckets = C.split(state, start, m).filter((item) => item.ml > 0 || item.mg > 0);
      for (const k of [0, 15, 30, 60]) pressed('window-' + k, k === windowSize);
      text(
        ui.range,
        end <= start
          ? t('이 구간에 생성되어 도착한 양이 없습니다.', 'Nothing formed in this interval has arrived.')
          : time(start) +
              ' – ' +
              time(end) +
              t(' 생성분 중 배출액에 남은 양', ' formed and retained in the sample'),
      );
      const bar = (key, name, v) =>
        `<div class="wvo-row"><span>${name}</span><b>${v}</b></div><div class="wvo-parts">${buckets.map((b) => `<i data-source="${b.kind}" style="width:${100 * (b[key] ?? 0)}%"></i>`).join('')}</div>`;
      ui.bars.innerHTML =
        bar('volumeShare', t('부피', 'Volume'), fmt(state.sample.ml) + ' mL') +
        bar('massShare', t('포도당', 'Glucose'), fmt(state.sample.mg, 2) + ' mg');
      const pct = (x) => (x == null ? '—' : fmt(x * 100) + '%');
      ui.rows.innerHTML =
        `<div><span></span><small>${t('부피', 'Volume')}</small><small>${t('포도당', 'Glucose')}</small></div>` +
        buckets
          .map(
            (b) =>
              `<div data-source="${b.kind}"><span>${t(...sources[b.kind])}</span><b title="${fmt(b.out, 2)} mL">${pct(b.volumeShare)}</b><b title="${fmt(b.released, 3)} mg">${pct(b.massShare)}</b></div>`,
          )
          .join('');
      const transit = t('이동 지연 ', 'Transit ') + state.delay + t('분', ' min');
      text(
        ui.transit,
        transit +
          ' · ' +
          t('아직 도착 전 ', 'Still on the way ') +
          fmt(state.transit) +
          ' mL / ' +
          fmt(state.travelling, 2) +
          ' mg',
      );
    }
    function describe() {
      const s = state.sample;
      text(board.querySelector('time'), time(minute));
      text(
        ui.note,
        t('배출 전 농도', 'Before release') +
          ' · ' +
          (s.preview ? t('가상 배출', 'Preview') : t('모의 일정', 'Scheduled')),
      );
      text(board.querySelector('h2 b'), fmt(s.mgDl, 3));
      text(ui.wv, fmt(s.weightVolumePct, 5) + '% w/v');
      text(ui.sample, fmt(s.ml) + ' mL · ' + t('포도당 ', 'Glucose ') + fmt(s.mg, 2) + ' mg');
      ui.percent.value = String(s.percent);
      label('percent', s.percent + '%');
      ui.calibration.hidden = !p.calibrated;
      for (const k of ['v0', 'q0']) {
        ui[k].value = String(model[k]);
        label(k, model[k] + (k === 'v0' ? ' mL' : ' mL/s'));
      }
      const note = s.preview
        ? t(
            '미리보기 중입니다. 적용하면 일정의 배출 비율만 바뀝니다.',
            'Preview only. Apply to set this withdrawal on your day.',
          )
        : t('선택한 시각의 모의 배뇨입니다.', 'A simulated event on your day.');
      text(ui.status, t('종료 후 ', 'Afterward ') + fmt(s.remaining) + ' mL · ' + note);
      tools.apply.hidden = !s.preview;
      const replacing = run.samples.some((item) => item.at === minute);
      text(
        tools.apply,
        (replacing ? t('배출 비율 변경', 'Update withdrawal') : t('일정에 넣기', 'Add to day')) +
          ' · ' +
          time(minute),
      );
      const seconds = t('초', ' s');
      text(ui.total, fmt(p.total, 2) + seconds);
      text(ui.central, fmt(p.central, 2) + seconds);
      text(ui.max, fmt(C.frame(p, p.peak).rate, 2) + ' mL/s');
      const extrapolated = S.TractView.beyondMeals(run, minute);
      const warnings = [];
      if (extrapolated)
        warnings.push(
          t(
            '한 끼 탄수화물 160 g 초과 · 요당은 실험 범위 밖의 추정입니다.',
            'Over 160 g carbohydrate in one meal. Glucose is extrapolated.',
          ),
        );
      if (p.outside)
        warnings.push(
          t(
            '논문의 그림에서 읽은 배출량 범위 42~490 mL 밖입니다.',
            'Outside the plotted range of 42–490 mL.',
          ),
        );
      ui.warning.hidden = !warnings.length;
      text(ui.warning, warnings.join(' '));
      ui.caution.hidden = !warnings.length;
      text(ui.caution, extrapolated ? t('식사 범위 밖', 'Meal extrap.') : t('양 범위 밖', 'Vol. extrap.'));
      ui.caution.title = ui.warning.textContent;
      const compare = custom()
        ? t('점선은 기본값 ', 'Dashes show default ') + fmt(p.game.total, 2) + seconds + ' · '
        : '';
      const fig5 = p.shape === 'pooled' || p.clock === 'root' || p.clock === 'median';
      text(
        ui.ref,
        compare +
          (fig5
            ? t('1명 9회 · 가운데 90% 구간의 추정', '9 sessions in one person · middle 90%')
            : p.calibrated
              ? t('첫 유량과 부피에서 환산한 시간', 'Time implied by one volume and rate')
              : t('평균 11.47 mL/s를 사용합니다.', 'Mean set to 11.47 mL/s.')),
      );
      clockState = { extrapolated, custom: custom(), calibrated: p.calibrated, outside: p.outside };
      distribution();
    }
    const custom = () => p.clock !== 'game' || p.shape !== 'cosine';
    function reprofile(preserve = true) {
      const old = preserve && mode === 'out' ? selected().fraction : 0;
      state = C.inventory(r, minute, saved);
      p = C.profile(state.sample, model);
      if (mode === 'out' && preserve) cursor = C.atFraction(p, old);
      cursor = Math.min(duration(), cursor);
      ui.clock.value = p.clock;
      ui.shape.value = p.shape;
      chart = null;
      describe();
    }
    function init() {
      const next = st.result.current;
      const restoring = !run && !!prior && active(st);
      if (restoring) settle = view === 'tract' ? 1 : 0;
      prior = null;
      if (!restoring) {
        cursor = 0;
        saved = null;
        mode = 'out';
        st.motion = false;
      }
      if (run !== next) {
        run = next;
        r = S.TractView.metabolism(run).renal;
        board.parentElement.scrollTop = 0;
      }
      minute = st.minute;
      if (!minute && mode === 'fill') mode = 'out';
      const current = run.samples.find((s) => s.at === minute);
      const list = run.samples.slice();
      if (!current) list.unshift({ at: minute, preview: true });
      ui.event.innerHTML = list
        .map(
          (s) =>
            `<option value="${s.at}">${time(s.at)} · ${s.preview ? t('미리보기', 'Preview') : fmt(s.ml, 0) + ' mL'}</option>`,
        )
        .join('');
      ui.event.value = String(minute);
      tools.fill.disabled = !minute;
      cacheFill = null;
      reprofile(false);
    }
    // Hold the release minute fixed. The upper trace follows storage after
    // earlier boundaries, ending immediately *before* the selected release.
    function filling() {
      if (cacheFill) return cacheFill;
      const data = [];
      let top = 0;
      for (let i = 0; i <= minute; i++) {
        if (r.formed[i] > r.formed[top]) top = i;
        const before = i === minute;
        data.push({ t: i, v: before ? state.ml : r.volume[i], g: before ? state.mg : r.mass[i] });
      }
      return (cacheFill = { top, data });
    }

    function plot() {
      const fill = mode === 'fill',
        hasRef = !fill && custom();
      const old = hasRef ? C.profile(state.sample) : null;
      const main = fill ? filling().data : C.trace(p);
      // The full plot is interactive, even if the default trail would extend
      // well beyond the selected duration. Clip the reference at the right edge.
      const total = duration() || 1;
      const x = (t) => (600 * t) / total;
      const scale = fill
        ? Math.max(0.001, ...main.map((q) => q.v))
        : Math.max(0.001, C.frame(p, p.peak).rate, old ? C.frame(old, old.peak).rate : 0);
      const y = (v) => 74 - (66 * v) / scale;
      const value = (key) => (key === 'g' ? Math.max(0.00001, ...main.map((q) => q.g)) : scale);
      function line(data, key) {
        const max = value(key);
        return (
          'M' + data.map((q) => x(q.t).toFixed(3) + ',' + (74 - (66 * q[key]) / max).toFixed(3)).join(' L')
        );
      }
      const base = line(main, fill ? 'v' : 'rate');
      const overlay = fill
        ? `<path d="${line(main, 'g')}" stroke="#ffc485"/>`
        : old
          ? `<path d="${line(C.trace(old), 'rate')}" stroke="#9aafbf" stroke-dasharray="4 5"/>`
          : '';
      const shade = fill
        ? ''
        : `<rect x="${x(p.start)}" y="0" width="${x(p.central)}" height="74" fill="#539cb5" opacity=".094"/>
      <path d="M${x(p.start)},2v72M${x(p.end)},2v72" stroke="#568296" stroke-dasharray="2 5"/>`;
      ui.chart.innerHTML = `<defs><linearGradient id="wvo-mint" x1="0" x2="0" y1="0" y2="1">
       <stop stop-color="#45e2bf" stop-opacity=".34"/><stop offset="1" stop-color="#458ebe" stop-opacity=".04"/></linearGradient></defs>
       <path d="M0,8H600M0,41H600M0,74H600" stroke="#2a485d" stroke-width=".8"/>
       ${shade}
       <path fill="url(#wvo-mint)" d="${base} L${x(duration())},74 H0 Z"/>
       <g fill="none" stroke-width="1.9">${overlay}<path d="${base}" stroke="#78edd4"/></g>
       <path id="wvo-mark" d="M0 0V77" stroke="#c3f9ff" stroke-width="1.5"/>
       <circle cx="0" cy="0" r="4.5" stroke="#132c3e" stroke-width="2" fill="#efffff"/>`;
      markers = [ui.chart.querySelector('#wvo-mark'), ui.chart.querySelector('circle')];
      ui.seek.disabled = !duration();
      peak = fill ? filling().top : p.peak;
      chart = { x, y };
      title(
        tools.peak,
        fill ? t('소변을 가장 많이 만든 분', 'Peak formation minute') : t('최대 유량으로 이동', 'Peak flow'),
      );
      tools.play.disabled =
        tools.peak.disabled =
        tools.end.disabled =
        tools.restart.disabled =
        ui.seek.disabled =
          !duration();
      pressed('fill', fill);
      pressed('out', !fill);
      ui.fillKey.hidden = !fill;
      ui.clock.hidden = ui.shape.hidden = fill;
    }
    function pin(el, name, a, b) {
      text(el.firstElementChild, name);
      text(el.children[1], a);
      text(el.lastElementChild, b);
    }
    function readout() {
      const fill = mode === 'fill',
        m = place();
      const { sample } = state;
      if (!chart) plot();
      f = selected();
      if (fill) {
        const q = filling().data[m];
        f = { ...f, left: q.v, mass: q.g, bladder: q.v ? (100 * q.g) / q.v : null };
      }
      const rate = fill ? r.formed[m] : f.rate;
      const stamp = fill
        ? time(m) + ' / ' + time(minute)
        : fmt(cursor, 1) + ' / ' + fmt(p.total, 1) + t('초', ' s');
      text(ui.time, stamp);
      text(ui.velocity, fmt(rate, 2) + (fill ? ' mL/min' : ' mL/s'));
      text(ui.chem, t('요당 ', 'Glucose ') + fmt(fill ? f.bladder : sample.mgDl, 3) + ' mg/dL');
      if (fill) {
        pin(ui.left, t('방광에 저장', 'Stored'), fmt(f.left) + ' mL', fmt(f.mass, 2) + ' mg');
        pin(
          ui.right,
          t('이동 중', 'In transit'),
          fmt(r.transitVolume[m]) + ' mL',
          fmt(r.transitMass[m], 2) + ' mg',
        );
      } else {
        pin(ui.left, t('방광에 남음', 'Remaining'), fmt(f.left) + ' mL', fmt(f.mass, 2) + ' mg');
        pin(ui.right, t('배출됨', 'Released'), fmt(f.out) + ' mL', fmt(f.glucose, 2) + ' mg');
      }
      const badge = fill
        ? t('분 단위 기록', 'Minute replay')
        : sample.preview
          ? t('가상 배출', 'Preview')
          : t('일정의 배뇨', 'Scheduled');
      text(ui.badge, badge);
      ui.badge.dataset.warn = String(!fill && sample.preview);
      ui.limit.hidden = f.left >= U.low && f.left <= U.high;
      text(ui.limit, t('형상 한계 ', 'Shell limit ') + (f.left < U.low ? U.low : U.high) + ' mL');
      const pct = duration() ? cursor / duration() : 0;
      ui.seek.value = String(Math.round(pct * 10000));
      ui.seek.setAttribute('aria-valuetext', stamp);
      const x = chart.x(fill ? m : cursor);
      markers[0].setAttribute('d', 'M' + x + ' 0V77');
      markers[1].setAttribute('cx', x);
      markers[1].setAttribute('cy', chart.y(fill ? f.left : f.rate));
      if (buttonState !== st.motion) {
        tools.play.innerHTML = icon(st.motion ? 'pause' : 'play', 15);
        title(tools.play, st.motion ? t('일시 정지', 'Pause') : t('재생', 'Play'));
        buttonState = st.motion;
      }
      for (const key of ['cut', 'shell', 'tract']) pressed(key, key === view);
      pressed('lights', lights);
      tools.lights.hidden = view !== 'cut' || fill;
      text(tools.speed, fill ? speed * 6 + t('분/초', ' min/s') : speed + '×');
      // s on the main clock is a second. min/s here means replay minutes
      // per wall-clock second, spelled out for assistive technology.
      title(
        tools.speed,
        fill
          ? t('1초에 ' + speed * 6 + '분 재생', speed * 6 + ' minutes per second')
          : t('재생 속도 변경', 'Playback speed'),
      );
    }
    function tick() {
      const visible = active(st);
      root.hidden = board.hidden = !visible;
      if (!visible) return;
      if (run !== st.result.current || minute !== st.minute) init();
      tools.undo.hidden = !reversible();
      tools.undo.parentElement.hidden = tools.undo.hidden && tools.apply.hidden;
      readout();
      st.voidPlayback = stateOfView();
      root.dataset.view = view;
      root.dataset.compact = String(root.clientHeight < 325);
      head = ui.field.offsetTop;
      foot = root.clientHeight - head - ui.field.clientHeight;
      box = { head, foot, width: root.clientWidth, height: root.clientHeight };
    }

    const U = S.Urinary;
    const closeAnchor = () => S.BodyTract.shape(Math.max(state.ml, 128));
    const centerY = (h) => (h + head - foot) / 2;
    function camera(w, h) {
      const v = st.view;
      const target = closeAnchor();
      const near = target.center.map((x) => x * 0.001);
      near[1] -= target.size[1] * 0.00016;
      const far = [0, 1.035, -0.007];
      const center = near.map((x, k) => x + (far[k] - x) * settle);
      const available = Math.max(48, h - head - foot);
      const span = target.size[0] * 0.001;
      const close = Math.min((w - 12) / (span * 1.65), available / (span * 1.47));
      const wide = Math.min((w - 18) / 0.44, available / 0.536);
      const scale = v.zoom * close * Math.pow(wide / close, settle);
      const b = S.Body.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
      const [x, y] = b.project(center);
      return {
        ...v,
        x: v.x + 0.795 / 2 - x,
        y: v.y + y - 1.825 / 2 + (foot - head) / (2 * scale),
        zoom: scale / Math.min(w / 0.795, h / 1.825),
      };
    }
    function fit() {
      stop();
      settle = view === 'tract' ? 1 : 0;
      st.view = { ...S.Body.initialView(), yaw: settle ? -0.12 : 0.36, pitch: settle ? -0.02 : -0.135 };
      st.focus = -1;
      st.part = null;
      st.pan = false;
    }
    function changeView(key) {
      if (key === view) {
        fit();
        return;
      }
      const before = settle,
        previous = st.view;
      view = key;
      fit();
      if (before === settle || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const goal = settle,
        end = st.view;
      const start = performance.now();
      const delta = Math.atan2(Math.sin(end.yaw - previous.yaw), Math.cos(end.yaw - previous.yaw));
      function step() {
        animation = 0;
        if (!active(st)) return;
        const x = Math.min(1, (performance.now() - start) / 560),
          a = x * x * (3 - 2 * x);
        settle = before + (goal - before) * a;
        st.view = {
          x: previous.x * (1 - a),
          y: previous.y * (1 - a),
          zoom: previous.zoom + (1 - previous.zoom) * a,
          yaw: previous.yaw + delta * a,
          pitch: previous.pitch + (end.pitch - previous.pitch) * a,
        };
        repaint();
        if (x < 1) animation = requestAnimationFrame(step);
      }
      step();
    }
    function options() {
      if (!active(st)) return {};
      const layer =
        view === 'cut' ? S.VoidMesh.frame(f.left, f.fraction, f.rate, lights && mode === 'out') : null;
      return {
        voidFrame: layer,
        pose: null,
        levels: view === 'tract' ? [0.038, 0.1, 0, 0, 1, 0, 0, 0.072] : [0, 0, 0, 0, 1, 0, 0, 0],
        tractOnly: true,
        bladder: f.left,
        focus: -1,
        part: 0,
        reveal: false,
        delta: false,
        plane: [0, 0, 0, 1],
        effects: [0, 0, 0, 0, 0, 0, 0, 0],
        beat: 0,
        breath: 0,
        tidal: 0,
      };
    }
    function annotate(projection) {
      if (root.hidden || !f) return;
      const { width: w, height: h, project } = projection;
      const state = S.BodyTract.shape(f.left);
      const a = state.center.map((x) => x / 1000);
      const width = state.size[0] * 0.00043;
      const box = root.getBoundingClientRect();
      const layer = ui.lines;
      layer.style.top = -head + 'px';
      layer.style.height = h + 'px';
      layer.setAttribute('viewBox', `0 0 ${w} ${h}`);
      for (const [i, el] of [ui.left, ui.right].entries()) {
        const group = layer.children[i],
          r = el.getBoundingClientRect();
        const x0 = (i ? r.left : r.right) - box.left,
          y0 = r.top - box.top + r.height * 0.6;
        const q =
          i === 0
            ? [a[0] - width, a[1], a[2]]
            : mode === 'out'
              ? [0, 0.856, -0.005]
              : view === 'tract'
                ? [0.062, 1.056, -0.03]
                : [a[0] + width * 0.86, a[1] + 0.024, a[2] - 0.02];
        const [x, y] = project(q);
        const on =
          w > 530 &&
          x > 8 &&
          x < w - 8 &&
          y > head + 6 &&
          y < h - foot - 22 &&
          (i ? x < x0 - 22 : x > x0 + 22);
        group.style.display = on ? '' : 'none';
        if (!on) continue;
        group.children[0].setAttribute('d', `M${x0},${y0} H${x0 * 0.7 + x * 0.3} L${x},${y}`);
        group.children[1].setAttribute('cx', x);
        group.children[1].setAttribute('cy', y);
      }
    }
    function advance(dt) {
      if (st.playing) {
        st.motion = false;
        return true;
      }
      const fill = mode === 'fill',
        max = duration();
      cursor = Math.min(max, cursor + dt * speed * (fill ? 6 : 1));
      if (cursor >= max) {
        if (fill && p.total > 0) {
          // The last fill frame and the first release frame share one
          // before-volume. No fluid arrives during the seconds replay.
          cursor = 0;
          mode = 'out';
          chart = null;
          if (view === 'tract') changeView('cut');
        } else st.motion = false;
        return true;
      }
      return false;
    }
    function seek(value) {
      actions.play(false);
      st.motion = false;
      cursor = Math.max(0, Math.min(duration(), value));
    }
    function save(sources) {
      const link = document.createElement('a');
      const data = sources ? C.inventoryCsv(state) : C.csv(p);
      link.download = (sources ? 'void-inventory' : 'void-flow') + '-' + minute + '.csv';
      link.href = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
    function command(key) {
      if (!active(st)) return false;
      if (key === 'motion') key = 'vo-play';
      if (key === 'home') {
        fit();
        return true;
      }
      if (!key.startsWith('vo-')) return false;
      const k = key.slice(3);
      if (k === 'play') {
        actions.play(false);
        if (cursor >= duration()) cursor = 0;
        st.motion = duration() > 0 && !st.motion;
      } else if (k === 'restart') seek(0);
      else if (k === 'peak') seek(peak);
      else if (k === 'end') seek(duration());
      else if (k === 'speed') speed = speed === 2 ? 0.5 : speed * 2;
      else if (k === 'fill' || k === 'out') {
        if (k === 'fill' && !minute) return true;
        mode = k;
        chart = null;
        seek(0);
        changeView(k === 'fill' ? 'tract' : 'cut');
      } else if (k === 'cut' || k === 'shell' || k === 'tract') changeView(k);
      else if (k === 'reset') {
        model = { ...C.defaults };
        saved = null;
        seek(0);
        speed = 1;
        reprofile(false);
      } else if (k === 'apply') {
        if (state.sample.preview) {
          const result = actions.scheduleVoid(run, minute, state.sample.percent);
          if (result) applied = result;
        }
      } else if (k === 'undo') {
        if (reversible()) actions.undo();
        applied = null;
      } else if (k === 'lights') lights = !lights;
      else if (k.startsWith('window-')) {
        windowSize = Number(k.slice(7));
        distribution();
      } else if (k === 'whole') actions.command('rx-open');
      else if (k === 'anatomy') actions.command('preset-tract');
      else if (k === 'csv' || k === 'rows') save(k === 'rows');
      else if (k === 'close') actions.command('preset-state');
      else if (k === 'back') {
        if (view !== 'cut' || st.view.zoom !== 1) changeView('cut');
        else actions.command('preset-state');
      } else return false;
      return true;
    }
    function slider(el) {
      if (!active(st)) return false;
      if (el === ui.seek) seek((duration() * el.valueAsNumber) / 10000);
      else if (el === ui.event) actions.setTime(Number(el.value));
      else if ([ui.percent, ui.clock, ui.shape, ui.v0, ui.q0].includes(el)) {
        seek(cursor);
        if (el === ui.percent) saved = el.valueAsNumber;
        else if (el === ui.clock || el === ui.shape) model[el.id.slice(4)] = el.value;
        else model[el.id.slice(4)] = el.valueAsNumber;
        reprofile();
      } else return false;
      return true;
    }
    function open() {
      actions.play(false);
      original = st.motion;
      st.motion = false;
      st.studyMode = 'void';
      st.labels = true;
      st.tall = false;
      prior = null;
      mode = 'out';
      view = 'cut';
      cursor = 0;
      speed = 1;
      model = { ...C.defaults };
      lights = true;
      windowSize = 30;
      saved = null;
      run = null;
      fit();
    }
    function stop() {
      cancelAnimationFrame(animation);
      animation = 0;
    }
    function close() {
      stop();
      root.hidden = board.hidden = true;
      st.motion = original;
      st.voidPlayback = null;
      run = r = state = p = f = cacheFill = applied = null;
    }
    function info() {
      if (!active(st) || !state || !f) return null;
      return {
        minute,
        mode,
        view,
        lights,
        playing: st.motion,
        speed,
        playingAt: place(),
        cursor,
        windowSize,
        total: p.total,
        central: p.central,
        peak: p.peak,
        peakRate: C.frame(p, p.peak).rate,
        shape: p.shape,
        clock: p.clock,
        defaultSeconds: p.game.total,
        sample: { ...state.sample },
        frame: { ...f },
        ...clockState,
        box,
        geometry: Math.max(U.low, Math.min(U.high, f.left)),
        before: state.ml,
        mass: state.mg,
        transit: state.transit,
        delay: state.delay,
        sources: C.split(state, windowSize ? Math.max(0, minute - windowSize) : 0, minute),
      };
    }
    return {
      open,
      close,
      fit,
      tick,
      annotate,
      advance,
      slider,
      command,
      options,
      camera,
      info,
      dispose: stop,
      centerY,
      centerX: (w) => w / 2,
      dual: () => false,
      bodyAt: () => false,
      bladder: () => f?.left ?? st.result.current.data.bladder[st.minute],
      center: (p) => S.BodyTract.center(p, f.left),
      pick: (part) => {
        if (!part) return;
        if (part.key === S.BodyTract.bladder) changeView(view === 'cut' ? 'shell' : 'cut');
        else if (part.group === 'kidney') changeView('tract');
      },
    };
  }
  S.VoidView = Object.freeze({ active, markup, create });
})(globalThis.HWMStudio);
