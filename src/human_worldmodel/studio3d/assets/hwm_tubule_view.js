/* One minute of the existing whole-body run at three physical scales.
 * Tissue specimens, experimental structures and the optional comparison
 * stay local to this view. Only the timeline changes the selected minute.
 * Evidence and units in tools/evidence/TUBULE_GEOMETRY.md and TUBULE.md. */
(function (S) {
  'use strict';
  const { icon, btn } = S.WorldView;
  const T = S.Tubule,
    R = S.TubuleRender,
    M = S.TubuleMesh,
    G = S.Sglt2Mesh;
  const { clamp } = S.Math;
  const names = {
    tube: ['세뇨관', 'Tubule'],
    cell: ['상피세포', 'Cell'],
    sglt2: ['SGLT2', 'SGLT2'],
    binding: ['결합부', 'Pocket'],
  };
  const modes = Object.keys(names);
  const model = { tube: 'tubule', cell: 'epithelium', sglt2: 'sglt2', binding: 'binding' };
  const routes = modes.map((k) => '#world/tubule' + (k === 'tube' ? '' : '/' + k));
  const link = (st) => routes[modes.indexOf(st.tubuleMode)];
  const active = (st) => st.studyMode === 'tubule';
  const depths = [
    ['표층', 'Outer'],
    ['중간층', 'Middle'],
    ['심층', 'Deep'],
  ];
  const records = {
    '9KKQ': ['닫힘 · 4FDG + Na⁺', 'Occluded · 4FDG + Na⁺'],
    '9KMN': ['안쪽 열림 · 4FDG', 'Inward · 4FDG'],
    '9KKW': ['기질 없음 · Na⁺ 조건', 'Apo · Na⁺ medium'],
    '9KL0': ['기질 없음 · K⁺ 조건', 'Apo · K⁺ medium'],
  };
  const settings = {
    threshold: ['포화 시작 혈당', 'Onset glucose'],
    filtration: ['두 콩팥 여과율', 'Both kidneys · GFR'],
    trace: ['미량 배설 비율', 'Trace escape'],
  };
  const terms = {
    filtered: ['여과', 'Filtered'],
    reabsorbed: ['재흡수', 'Reabsorbed'],
    excreted: ['요당 배설', 'Urine glucose'],
    trace: ['미량 배설', 'Trace'],
    overflow: ['포화로 인한 배설', 'Overflow'],
  };
  const fmt = (v, n = 1) => (Number.isFinite(v) ? v.toFixed(n) : '—');
  const qty = (v, n = 3) => (v > 0 && v < 10 ** -n ? '< ' + (10 ** -n).toFixed(n) : fmt(v, n));
  const button = (k, tip, body = '', css = '') => btn('tu-' + k, tip, body, css);
  const tool = (k, tip, symbol) => button(k, tip, icon(symbol, 16), 'wtu-tool');
  function put(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }
  function title(node, tip) {
    node.title = tip;
    node.setAttribute('aria-label', tip);
  }
  function pressed(node, on) {
    if (node.getAttribute('aria-pressed') !== String(on)) node.setAttribute('aria-pressed', String(on));
  }
  function markup(t) {
    return `<section id="w-tubule" hidden aria-label="${t('세뇨관에서 단백질까지', 'Tubule to transporter')}">
  <div id="wtu-top">
    <strong>${icon('glucose', 18)}${t('포도당 재흡수', 'Glucose return')}</strong>
    <div role="group" aria-label="${t('관찰 위치', 'Anatomical scale')}">${modes.map((k) => button(k, t(...names[k]))).join('')}</div>
    ${tool('home', t('시점 초기화', 'Reset camera'), 'focus')}
    ${tool('close', t('전신으로', 'Return to the body'), 'close')}
  </div>
  <div id="wtu-field">
    <div id="wtu-scene"></div>
    <div id="wtu-strip">
     <select id="wtu-depth" aria-label="${t('콩팥 겉질의 깊이와 바깥지름', 'Cortical depth and outer diameter')}">
      ${depths.map((d, i) => `<option value="${i}">${t(...d)} · ${M.diameters[i]} µm</option>`).join('')}
     </select>
     <span id="wtu-brush">${t('솔가장자리', 'Brush border')}</span>
     <select id="wtu-pdb" aria-label="${t('전자현미경 구조 선택', 'Cryo-EM structure')}">
       ${G.ids.map((id) => `<option value="${id}">${id} · ${t(...records[id])}</option>`).join('')}
     </select>
     ${button('section', t('같은 구조를 끝에서 보기', 'Look down the same tube'), t('가로 단면', 'End view'))}
     ${button('vessels', t('모세혈관과 적혈구', 'Capillaries and red cells'), t('혈관', 'Blood'))}
     ${button('dots', t('이동 표식', 'Direction markers'), t('표식', 'Markers'))}
     ${button('tint', t('9KKQ와의 위치 차이로 색칠', 'Color by displacement from 9KKQ'), t('위치 차이', 'Shift'))}
    </div>
    <svg id="wtu-mark" width="100%" height="100%" aria-hidden="true"><path/><circle/><circle/></svg>
    ${button('next', t('표시한 구조 확대', 'Open marked structure'), '<span></span>' + icon('right', 12))}
    <span id="wtu-point"></span>
    <div id="wtu-bottom">
      <span id="wtu-description"></span>
      <span id="wtu-shift">0<i></i>≥4 Å</span>
      <span id="wtu-bar"></span>
    </div>
  </div>
  <div id="wtu-dock">
    <div class="wtu-row wtu-reading">
      <strong id="wtu-now"></strong><span id="wtu-concentration"></span>
      <span id="wtu-status"></span>
      <b id="wtu-sugar"></b>
    </div>
    <div id="wtu-chart">
      <svg viewBox="0 0 600 58" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
        <defs><linearGradient id="wtu-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffcc68" stop-opacity=".3"/><stop offset="100%" stop-color="#ffbd58" stop-opacity=".03"/></linearGradient></defs>
        <path id="wtu-area" fill="url(#wtu-fill)"/>
        <path id="wtu-curve" fill="none" stroke="#ffdc87" stroke-width="1.65"/>
        <path id="wtu-limit" stroke="#ff907a" stroke-width="1.2" stroke-dasharray="3 4"/>
        <path id="wtu-spill" stroke="#ff8c7c" stroke-width="4"/>
        <path id="wtu-voids" stroke="#77e0f1" stroke-width="1.5"/>
        <path id="wtu-cursor" stroke="#e7faf7" stroke-width="1.3"/>
      </svg>
      <input id="wtu-seek" type="range" step="1" min="0" aria-label="${t('전신 시간과 혈당 곡선', 'Whole-body minute and glucose profile')}">
    </div>
    <div id="wtu-jump" class="wtu-row">
      ${button('play', t('이동 경로 재생', 'Animate paths'), icon('play', 16))}
      ${button('first', t('처음 포화가 일어난 분', 'First minute with overflow'), t('첫 포화', 'Onset'))}
      ${button('peak', t('여과된 포도당이 가장 많은 분', 'Peak filtered glucose'), t('여과 최대', 'Peak load'))}
      ${button('sample', t('일정의 배뇨 시각으로 이동', 'Jump to a scheduled void'), '<span>' + t('배뇨', 'Void') + '</span><time></time>')}
      <span id="wtu-warning"><span id="wtu-prefix"></span><span id="wtu-guard"></span></span>
      ${tool('csv', t('선택한 시각까지 요당의 구성 CSV', 'Urine glucose sources through this minute · CSV'), 'chart')}
    </div>
  </div>
 </section>`;
  }

  function boardMarkup(t) {
    const row = (label, id) => `<div class="wtu-row"><span>${label}</span><b id="wtu-${id}"></b></div>`;
    const pair = (label, id) => `<div><span>${label}</span><b id="wtu-${id}"></b></div>`;
    const limit = (label, k) => {
      const f = S.Dynamics.renalLimits[k];
      return `<label for="wtu-set-${k}">${t(...label)}<b id="wtu-value-${k}"></b></label>
     <input id="wtu-set-${k}" type="range" min="${f.min}" max="${f.max}" step="${f.step}">`;
    };
    return `<header class="wtu-row"><strong>${t('두 콩팥의 포도당', 'Renal glucose')}</strong><time id="wtu-time"></time>
    ${btn('vo-open', t('현재 일정에서 배뇨 과정 보기', 'Replay void on the original day'), icon('void', 13) + t('배뇨', 'Void'))}</header>
    <article>
      <div class="wtu-row"><span id="wtu-range"></span><span id="wtu-units"></span></div>
      <div class="wtu-pair">${pair(t(...terms.filtered), 'filtered')}${pair(t(...terms.reabsorbed), 'reabsorbed')}</div>
      <div class="wtu-row"><strong>${t(...terms.excreted)}</strong><b id="wtu-excreted"></b></div>
      ${row(t(...terms.trace), 'trace')}${row(t(...terms.overflow), 'overflow')}
    </article>
    <p id="wtu-warn" hidden></p>
    <div id="wtu-coordinate" class="wtu-group">
      <div class="wtu-row"><strong id="wtu-record"></strong><span id="wtu-resolution"></span></div>
      <p id="wtu-chemistry"></p>
      ${row(t('공통 Cα 502개 · RMSD', '502 shared Cα · RMSD'), 'rmsd')}
      <label for="wtu-position"><span id="wtu-index"></span><b id="wtu-offset"></b></label>
      <input id="wtu-position" type="range" min="0" max="${G.common - 1}" step="1">
      <div class="wtu-row">${button('maximum', t('가장 크게 이동한 공통 알파탄소', 'Largest shared Cα displacement'), t('가장 큰 차이', 'Largest shift'))}
       ${button('clear', t('위치 표식 숨기기', 'Hide landmark'), t('표식 끄기', 'Clear'))}</div>
      <p>${t('리본을 누르면 가까운 공통 Cα가 선택됩니다. 수치는 9KKQ에 맞춘 뒤의 거리입니다. 회색은 비교에서 제외한 구간입니다.', 'Tap a ribbon to select a nearby shared Cα. Distances use a rigid fit to 9KKQ. Gray regions are excluded in shift mode.')}</p>
    </div>
    <div class="wtu-group" id="wtu-sample">
      <div class="wtu-row"><strong id="wtu-target"></strong><span id="wtu-amount"></span></div>
      <div class="wtu-row"><b id="wtu-ratio"></b><span id="wtu-percent"></span></div>
      <div id="wtu-parts" aria-hidden="true"><i></i><i></i><i></i></div>
      ${row(t('처음부터 있던 양', 'Opening stock'), 'initial')}
      ${row(t('미량 배설에서', 'From trace'), 'mixedTrace')}
      ${row(t('포화 배설에서', 'From overflow'), 'mixedOverflow')}
      <p id="wtu-delay"></p>
      ${btn('ol-open', t('원래 일정에서 식사 표식 보기', 'Trace a meal on the original day'), icon('glucose', 13) + t('식사 표식', 'Meal tracer'))}
      <div class="wtu-row">${button('source', t('이 시료에 포도당을 가장 많이 보탠 분', 'Minute contributing most glucose to this sample'))}
      ${button('return', t('선택했던 시료로 돌아가기', 'Back to selected sample'), icon('undo', 13) + t('시료로', 'Back'))}
      ${button('download', t('시료에 들어온 양을 분별로 저장', 'Save contributions by minute'), 'CSV')}</div>
    </div>
    <div class="wtu-group">
      <div class="wtu-row"><strong>${t('같은 일정으로 비교', 'Same-day comparison')}</strong>
       ${button('reset', t('원래의 콩팥 조건으로 복원', 'Restore original kidney settings'), icon('reset', 13) + t('복원', 'Reset'))}</div>
      ${Object.entries(settings)
        .map(([k, label]) => limit(label, k))
        .join('')}
      <div id="wtu-test" hidden>
        <div><span>${t('같은 시각', 'Same time')}</span><b>${t('원래', 'Day')}</b><b>${t('가정', 'Preview')}</b></div>
        ${['혈당', '요당', '배설량'].map((label, i) => `<div><span>${t(label, ['Blood', 'Urine', 'Excreted'][i])}</span><b></b><b></b></div>`).join('')}
      </div>
      <p id="wtu-local"></p>
      ${S.WorldView.research(t, 'clamp')}
    </div>
    <details class="wtu-group" id="wtu-groups">
     <summary>${t('포화가 시작되는 혈당 분포', 'Saturation onset distribution')}</summary>
     <div id="wtu-hist" role="group" aria-label="${t('모의 포화 구간', 'Modeled saturation bands')}">
       ${Array.from({ length: 12 }, (_, i) => button('band-' + i, String(i + 1), '<i></i><span>' + (i + 1) + '</span>')).join('')}
     </div>
     ${row(t('구간', 'Range'), 'band')}${row(t('포화 비율', 'Saturated'), 'part')}${row(t(...terms.overflow), 'lost')}
     <p>${t('같은 여과량을 가진 12개 계산 구간입니다. 막대는 각 구간에서 포화된 몫입니다. 실제 네프론의 수나 위치를 나타내지 않습니다.', 'Twelve equal shares of filtration. Each bar shows the saturated fraction in that range. These are model intervals, independent of anatomy.')}</p>
    </details>
    <details class="wtu-group"><summary>${t('축척과 자료의 한계', 'Scale and evidence')}</summary>
     <p>${t('점선은 포화 시작 혈당이고 산호색 띠는 포화 배설이 생긴 분입니다. 하늘색 선은 예정된 배뇨입니다. 이 시각에 배뇨가 없으면 방광 안의 혼합액을 표시합니다.', 'Dashes mark the onset glucose, coral marks overflow minutes, blue lines mark scheduled voids. Other minutes show the current bladder mixture.')}</p>
     <p>${t('외경은 콩팥 절제술을 받은 1,367명의 조직 연구에 보고된 겉질 깊이별 평균입니다. 나머지 조직과 세포, 이동 속도는 예시입니다. 표식 수는 분자 수와 무관합니다.', 'Outer diameters are means by depth from a study of 1,367 nephrectomy patients. Other geometry and motion are illustrative. Marker counts carry no quantities.')} Denic et al.</p>
     <p>${t('초기 근위세뇨관의 SGLT2와 기저외측 GLUT2를 표시합니다. 뒤쪽의 SGLT1도 재흡수에 관여합니다. 개별 단백질별 양은 추정하지 않습니다.', 'The cell shows early apical SGLT2 and basolateral GLUT2. Later SGLT1 also contributes. The model cannot apportion flux by protein.')} Vallon.</p>
     <p>${t('주황색은 MAP17입니다. 실험마다 준비 조건이 다릅니다. 단백질 구조와 겉질 깊이는 수치를 바꾸지 않습니다.', 'Orange is MAP17. Each structure is a separate experimental preparation. Neither cortical depth nor protein selection changes the ledger.')} Cui et al. · wwPDB CC0 · UniProt P31639 CC BY 4.0</p>
     ${S.WorldView.research(t, 'renal')}
    </details>`;
  }

  function create(host, st, actions, redraw) {
    const { t, at } = st.l;
    const root = host.querySelector('#w-tubule'),
      board = host.querySelector('#w-tubuleBoard');
    board.innerHTML = boardMarkup(t);
    const collect = (sel) => [...root.querySelectorAll(sel), ...board.querySelectorAll(sel)];
    const ui = Object.fromEntries(collect('[id^="wtu-"]').map((node) => [node.id.slice(4), node]));
    const keys = Object.fromEntries(
      collect('[data-w^="tu-"]').map((node) => [node.dataset.w.slice(3), node]),
    );
    const chosen = () => st.tubuleMode;
    const protein = () => ['sglt2', 'binding'].includes(chosen());
    const time = (m) => at(base.start, m);
    const originalSettings = () =>
      Object.fromEntries(Object.keys(settings).map((k) => [k, base.renal.settings[k]]));
    const defaults = () => ({
      phase: 0.11,
      depth: 0,
      vessels: true,
      markers: true,
      section: false,
      pdb: '9KKQ',
      difference: false,
      site: null,
      band: 0,
      previous: null,
      change: null,
      original: false,
    });
    let controls = st.tubulePlayback || defaults(),
      base,
      book,
      current,
      view,
      film,
      run,
      frameCount = 0,
      head = 0,
      foot = 0;
    let lastScene = '',
      lastOverlay = '',
      lastPlay;
    function invalidate() {
      lastScene = lastOverlay = '';
    }
    function chart() {
      const { data, n, minutes, renal, run } = book;
      const start = renal.settings.threshold,
        values = data.glucose;
      const low = Math.max(0, Math.min(...values, start) - 9),
        high = Math.max(...values, start) + 9;
      const x = (i) => ((600 * i) / n).toFixed(2),
        y = (g) => (52 - (48 * (g - low)) / (high - low)).toFixed(2);
      let path = '',
        spill = '';
      for (let m = 0; m <= n; m++) {
        path += (m ? 'L' : 'M') + x(m) + ' ' + y(values[m]);
        if (m && minutes[m].overflow > 0) spill += 'M' + x(m - 1) + ' 56H' + x(m);
      }
      ui.curve.setAttribute('d', path);
      ui.area.setAttribute('d', path + 'L600 58H0Z');
      ui.limit.setAttribute('d', 'M0 ' + y(start) + 'H600');
      ui.spill.setAttribute('d', spill);
      ui.voids.setAttribute('d', run.samples.map((s) => 'M' + x(s.at) + ' 1V53').join(''));
      ui.seek.max = n;
      ui.chart.title = t(
        '혈당 · 점선은 포화 시작 혈당 · 산호색은 포화 배설 · 파란색은 배뇨',
        'Glucose · dashed onset · coral overflow · blue voids',
      );
    }
    function recalculate() {
      const change = controls.change;
      const preview = change && Object.keys(settings).some((k) => change[k] !== base.renal.settings[k]);
      book = preview ? T.compare(base, change) : base;
      current = null;
      ui.test.hidden = !preview;
      keys.reset.disabled = !preview;
      root.dataset.preview = board.dataset.preview = String(!!preview);
      for (const k of Object.keys(settings)) {
        const v = book.renal.settings[k],
          spec = S.Dynamics.renalLimits[k];
        ui['set-' + k].value = v;
        put(ui['value-' + k], v + ' ' + spec.unit);
        ui['set-' + k].setAttribute('aria-valuetext', v + ' ' + spec.unit);
      }
      put(
        ui.local,
        preview
          ? t(
              '가정값으로 같은 일정을 처음부터 다시 계산했습니다. 전신 시간표와 원래 설정은 유지됩니다. 농도 단위는 mg/dL입니다.',
              'This preview reruns the full day without changing the original settings. Concentrations in mg/dL.',
            )
          : t(
              '슬라이더로 이 화면에서만 조건을 바꿔 보세요.',
              'Move a slider to rerun the same events locally.',
            ),
      );
      chart();
    }
    function bands() {
      const selected = controls.band,
        b = current.bands[selected];
      put(ui.band, fmt(b.low) + ' – ' + fmt(b.high) + ' mg/dL');
      put(ui.part, fmt(b.saturated * 100, 2) + '%');
      put(ui.lost, qty(b.overflow, 4) + ' ' + (current.minute ? 'mg' : 'mg/min'));
      current.bands.forEach((row, i) => {
        const node = keys['band-' + i];
        pressed(node, selected === i);
        node.firstElementChild.style.height = 100 * row.saturated + '%';
        title(node, fmt(row.low) + ' – ' + fmt(row.high) + ' mg/dL · ' + fmt(row.saturated * 100, 2) + '%');
      });
    }
    const nextVoid = () => book.run.samples.find((s) => s.at > st.minute) ?? book.run.samples[0];
    function describe() {
      const q = current,
        b = q.minute || q.instant,
        m = q.t,
        s = q.sample,
        a = s.value,
        p = q.settings;
      const unit = q.minute ? 'mg' : 'mg/min';
      const subject = s.scheduled ? t('배뇨 시료', 'Voided sample') : t('방광 혼합액', 'Bladder mix');
      const alt = book !== base;
      const out = S.TractView.beyondMeals(run, m);
      const over = book.renal.beforeVolume[m] > 600;
      const warning = out
        ? t('실험 범위 초과', 'Extrapolated')
        : over
          ? t('600 mL 초과', 'Over 600 mL')
          : t('모의값', 'Simulated');
      put(ui.prefix, alt ? t('가정', 'Preview') : '');
      put(ui.guard, warning);
      ui.warning.dataset.outside = String(out || over);
      const warnings = [];
      if (out)
        warnings.push(
          t(
            '한 끼 탄수화물이 160 g을 넘어 혈당과 요당은 실험 범위 밖의 추정치입니다.',
            'Intake above 160 g of carbohydrate in one meal. Both glucose estimates are extrapolations.',
          ),
        );
      if (over)
        warnings.push(t('모의 방광 용량이 600 mL를 넘었습니다.', 'Modeled bladder contents exceed 600 mL.'));
      if (!base.renal.coupled)
        warnings.push(
          t(
            '기존 일정은 혈당에 이전 배설식을 적용합니다. 조건을 바꾸면 연동 모형을 사용합니다.',
            'The original day uses the older glucose sink. A local edit enables renal coupling.',
          ),
        );
      ui.warn.hidden = !warnings.length;
      put(ui.warn, warnings.join(' '));
      put(
        ui.range,
        (alt ? t('가정 · ', 'Preview · ') : '') +
          (q.minute ? time(m - 1) + ' – ' + time(m) : t('시작 시점의 속도', 'Opening rate')),
      );
      put(ui.units, unit);
      put(ui.time, time(m));
      put(ui.now, time(m));
      put(ui.concentration, t('혈당 ', 'Glucose ') + fmt(q.g) + ' mg/dL');
      put(ui.status, t('요당 배설', 'Excreted'));
      put(ui.sugar, qty(b.excreted) + ' ' + unit);
      ui.seek.value = m;
      ui.seek.setAttribute('aria-valuetext', time(m) + ' · ' + fmt(q.g) + ' mg/dL');
      ui.cursor.setAttribute('d', 'M' + (600 * m) / book.n + ' 0V58');
      for (const k of Object.keys(terms)) put(ui[k], qty(b[k]));
      put(ui.target, subject);
      put(ui.amount, fmt(a.ml) + ' mL · ' + qty(a.mg, 2) + ' mg');
      put(ui.ratio, a.ml ? qty(a.mgDl) + ' mg/dL' : t('비어 있음', 'Empty'));
      put(ui.percent, a.ml ? qty(a.pct, 5) + '% w/v' : '');
      ui.parts.hidden = !(a.mg > 0);
      for (const [i, val] of [s.opening, s.trace, s.overflow].entries()) {
        ui.parts.children[i].style.width = (a.mg > 0 ? (val * 100) / a.mg : 0) + '%';
        put(ui[['initial', 'mixedTrace', 'mixedOverflow'][i]], qty(val) + ' mg');
      }
      put(
        ui.delay,
        q.minute
          ? t(
              '이 분에 만들어진 소변은 ' +
                time(q.arrival) +
                '에 방광에 도착합니다. 현재 이동 중인 포도당은 ' +
                qty(q.moving) +
                ' mg입니다.',
              'Urine made this minute arrives at ' +
                time(q.arrival) +
                '. Glucose in transit now is ' +
                qty(q.moving) +
                ' mg.',
            )
          : t('시작 시점에는 이전 1분의 배설량이 없습니다.', 'There is no preceding minute at the start.'),
      );
      keys.first.disabled = book.first === null;
      title(
        keys.first,
        book.first === null
          ? t('이 일정에는 포화 배설이 없습니다.', 'No overflow in this run.')
          : t('첫 포화 ', 'First overflow ') + time(book.first),
      );
      keys.peak.disabled = !book.peak;
      title(keys.peak, t('여과량 최대 ', 'Peak filtered load ') + time(book.peak));
      const item = nextVoid();
      keys.sample.hidden = !item;
      if (item) {
        put(keys.sample.lastElementChild, time(item.at));
        title(keys.sample, t('배뇨 시각으로 이동 ', 'Jump to void at ') + time(item.at));
      }
      keys.source.hidden = s.largest === null || s.largest === m;
      if (s.largest !== null) put(keys.source, t('최대 기여 ', 'Top source ') + time(s.largest));
      keys.return.hidden = controls.previous === null || controls.previous === m;
      if (alt) {
        const ref = T.frame(base, m);
        const cols = (v) => [fmt(v.g), qty(v.sample.value.mgDl), qty((v.minute || v.instant).excreted)];
        for (const [i, values] of [cols(ref), cols(q)].entries())
          values.forEach((value, j) => put(ui.test.children[j + 1].children[i + 1], value));
      }
      bands();
    }
    function update() {
      if (run !== st.result.current) {
        if (run) controls.change = controls.previous = null;
        run = st.result.current;
        base = T.build(run, S.TractView.metabolism(run));
        recalculate();
      }
      if (current?.t !== st.minute) {
        current = T.frame(book, st.minute);
        describe();
      }
    }

    function fit() {
      const v = R.initial(model[chosen()]);
      if (controls.section && chosen() === 'tube')
        Object.assign(v, { yaw: Math.PI / 2, pitch: 0, zoom: 1.19, y: -5.5 });
      if (chosen() === 'binding') Object.assign(v, { zoom: 1.32, yaw: -0.1, pitch: 0.12 });
      st.view = { ...S.Body.initialView(), ...v };
      st.pan = false;
      st.focus = -1;
      st.part = null;
      invalidate();
    }
    function go(k) {
      if (!modes.includes(k)) return;
      st.motion = false;
      st.tubuleMode = k;
      controls.section = false;
      controls.site = null;
      fit();
      actions.layersChanged();
    }
    function pan(dx, dy) {
      if (!view) return;
      const v = st.view,
        limit = 0.64 * view.span;
      v.x = clamp(v.x + dx / view.scale, -limit, limit);
      v.y = clamp(v.y - dy / view.scale, -limit, limit);
    }
    function zoom(factor, x, y) {
      if (!view) return;
      const v = st.view,
        k = clamp(v.zoom * factor, 0.54, 4.3) / v.zoom;
      const cx = view.w / 2,
        cy = head + view.h / 2;
      pan(((x ?? cx) - cx) * (1 / k - 1), ((y ?? cy) - cy) * (1 / k - 1));
      v.zoom *= k;
    }
    // Each control position refers to the same residue in all four poses.
    const common = () => [...G.structure(controls.pdb).resolved.values()].filter((r) => r.shift !== null);
    function record() {
      const id = controls.pdb,
        structure = G.structure(id);
      const points = common(),
        pos = points.findIndex((p) => p.index === controls.site);
      put(ui.record, id + ' · SGLT2');
      put(ui.resolution, fmt(structure.resolution, 2) + ' Å');
      put(
        ui.chemistry,
        t(...records[id]) +
          '. ' +
          (structure.atoms.C1
            ? t('4FDG는 포도당 유사체입니다.', '4FDG is a glucose analogue.')
            : t('모형에 기질이나 이온 좌표가 없습니다.', 'No substrate or ion coordinates in this model.')),
      );
      put(ui.rmsd, fmt(structure.rmsd, 2) + ' Å');
      ui.position.value = Math.max(pos, 0);
      put(ui.index, pos < 0 ? t('공통 알파탄소 선택', 'Select shared Cα') : 'Cα · A ' + points[pos].index);
      put(ui.offset, pos < 0 ? '—' : fmt(points[pos].shift * 10, 2) + ' Å');
      ui.position.setAttribute('aria-valuetext', ui.index.textContent + ' · ' + ui.offset.textContent);
      keys.maximum.disabled = id === '9KKQ';
      keys.clear.disabled = pos < 0;
    }
    function locate(x, y) {
      if (!view || !protein()) return;
      y -= head;
      let best = null,
        score = Infinity;
      for (const row of common()) {
        if (chosen() === 'binding' && row.pos[2] > G.cleavage) continue;
        const [u, v, z] = view.project(row.pos);
        const d = Math.hypot(x - u, y - v) / view.scale;
        if (d > Math.max(0.19, 9 / view.scale)) continue;
        // Favour nearer ribbons at an overlap. This is a screen-space
        // landmark picker, not an atom contact or bond detector.
        const rank = d - 0.055 * z;
        if (rank < score) {
          best = row.index;
          score = rank;
        }
      }
      controls.site = best;
      st.motion = false;
      invalidate();
    }
    function clock() {
      const a = current.minute || current.instant,
        c = controls;
      return {
        phase: c.phase,
        returned: a.reabsorbed > 0,
        trace: a.trace > 0,
        spill: a.overflow > 0,
        depth: c.depth,
        pdb: c.pdb,
        difference: c.difference,
        markers: c.markers && !c.section,
        vessels: c.vessels && !c.section,
      };
    }
    function overlay(q) {
      const mode = chosen(),
        tube = mode === 'tube',
        cell = mode === 'cell',
        molecule = protein();
      const c = controls;
      root.dataset.mode = mode;
      for (const k of modes) pressed(keys[k], mode === k);
      ui.depth.hidden = !tube;
      ui.depth.value = c.depth;
      ui.brush.hidden = !cell || !st.labels;
      ui.pdb.hidden = !molecule;
      ui.pdb.value = c.pdb;
      keys.section.hidden = !tube;
      pressed(keys.section, c.section);
      keys.dots.hidden = keys.vessels.hidden = molecule || c.section;
      pressed(keys.dots, q.markers);
      pressed(keys.vessels, q.vessels);
      keys.tint.hidden = !molecule;
      pressed(keys.tint, c.difference);
      ui.shift.hidden = !molecule || !c.difference;
      ui.coordinate.hidden = !molecule;
      if (molecule) record();
      put(
        ui.description,
        molecule
          ? c.difference
            ? t('9KKQ 기준', 'vs 9KKQ')
            : t('실험 구조 · 주황 MAP17', 'Cryo-EM · orange MAP17')
          : c.section
            ? t('끝에서 본 단면', 'End-on view')
            : !q.markers
              ? t('조직 모형', 'Tissue model')
              : cell
                ? t('노랑 포도당 · 파랑 Na⁺', 'Gold glucose · blue Na⁺')
                : (q.returned ? t('노랑 재흡수', 'Gold return') : '') +
                  (q.trace ? t(' · 청록 미량', ' · cyan trace') : '') +
                  (q.spill ? t(' · 산호 포화', ' · coral overflow') : ''),
      );
      ui.description.hidden = !st.labels;
      put(keys.next.firstElementChild, tube ? t('세포', 'Cell') : cell ? 'SGLT2' : '4FDG');
      title(
        keys.next,
        tube
          ? t('상피세포를 확대', 'Inspect epithelial cell')
          : cell
            ? t('SGLT2 수송체 안으로', 'Open SGLT2 transporter')
            : t('결합부 단면 보기', 'See binding pocket'),
      );
    }
    function anchor() {
      const mode = chosen(),
        c = controls;
      let point, caption;
      if (st.labels) {
        if (mode === 'tube')
          point = c.section ? M.chart(7, 8.5, 0.52, c.depth).p : M.chart(1.5, 10, 0.52, c.depth).p;
        else if (mode === 'cell' && c.markers) point = M.gate;
        else if (protein()) {
          const z = G.structure(c.pdb),
            site = z.resolved.get(c.site);
          if (site) {
            point = site.pos;
            if (mode === 'binding' && point[2] > G.cleavage) point = null;
            caption = 'A ' + site.index + ' · ' + fmt(site.shift * 10, 2) + ' Å';
          } else if (mode === 'sglt2') point = z.atoms.C1;
        }
      }
      const [path, a, b] = ui.mark.children;
      const [x, y] = point ? view.project(point) : [-100, -100];
      const shown =
        point && x > 4 && x < view.w - 4 && y > 5 && y < view.h - 5 && view.h > 154 && view.w >= 248;
      ui.mark.toggleAttribute('hidden', !shown);
      ui.point.hidden = !shown || !caption;
      keys.next.hidden = !shown || !!caption;
      if (!shown) return;
      const node = caption ? ui.point : keys.next;
      if (caption) put(node, caption);
      const w = node.offsetWidth,
        h = node.offsetHeight;
      const right = mode === 'tube' && !c.section ? x < w + 40 : x < view.w * 0.58;
      const left = clamp(x + (right ? 46 : -46 - w), 6, view.w - w - 6);
      const preferBelow = y < view.h * 0.4 || c.section;
      const top = clamp(y + (preferBelow ? 40 : -40 - h), 44, view.h - h - 37);
      node.style.left = (100 * left) / view.w + '%';
      node.style.top = (100 * top) / view.h + '%';
      path.setAttribute('d', `M${x} ${y}L${left + w * 0.5} ${top + h * 0.5}`);
      for (const [i, n] of [a, b].entries()) {
        n.setAttribute('cx', x);
        n.setAttribute('cy', y);
        n.setAttribute('r', i ? 2 : 7);
      }
    }
    // Plot controls can wrap or collapse without resizing the body canvas.
    const resize = new ResizeObserver(() => {
      if (active(st) && view && (ui.scene.clientWidth !== view.w || ui.scene.clientHeight !== view.h))
        redraw();
    });
    function tick(coarse) {
      const visible = active(st);
      root.hidden = board.hidden = !visible;
      if (!visible) return;
      st.tubulePlayback = controls;
      update();
      if (!film) {
        resize.observe(ui.scene);
        film = R.create(ui.scene, () => {
          invalidate();
          redraw();
        });
      }
      const w = ui.scene.clientWidth,
        h = ui.scene.clientHeight;
      head = ui.field.offsetTop;
      foot = root.clientHeight - head - h;
      const q = clock(),
        v = st.view,
        molecule = protein(),
        moving = !!(coarse || st.motion);
      const overlayKey = [
        chosen(),
        st.labels,
        controls.site,
        controls.section,
        q.depth,
        q.markers,
        q.vessels,
        q.pdb,
        q.difference,
        q.trace,
        q.returned,
        q.spill,
      ].join('/');
      const change = overlayKey !== lastOverlay;
      if (change) {
        overlay(q);
        lastOverlay = overlayKey;
      }
      if (lastPlay !== st.motion) {
        const tip = st.motion
          ? t('정지', 'Pause')
          : molecule
            ? t('구조 회전', 'Turn structure')
            : t('이동 경로 재생', 'Animate paths');
        keys.play.innerHTML =
          icon(st.motion ? 'pause' : 'play', 16) +
          '<span>' +
          (st.motion ? t('정지', 'Pause') : molecule ? t('회전', 'Turn') : t('경로', 'Flow')) +
          '</span>';
        title(keys.play, tip);
        pressed(keys.play, st.motion);
        lastPlay = st.motion;
      }
      const scene = [
        chosen(),
        v.zoom,
        v.x,
        v.y,
        v.yaw,
        v.pitch,
        w,
        h,
        window.devicePixelRatio,
        moving,
        molecule ? q.pdb : q.depth,
        molecule ? q.difference : q.vessels,
        molecule ? 0 : q.markers,
        !molecule && q.markers && q.trace,
        !molecule && q.markers && q.returned,
        !molecule && q.markers && q.spill,
        molecule || (!q.markers && !q.vessels) ? 0 : q.phase,
      ].join('/');
      if (scene !== lastScene) {
        // Keep the ruler and labels outside the fitted tissue. Adjust
        // the same physical projection for drawing, picking and dragging.
        let camera = v;
        if (h > 135 && w > 0 && chosen() !== 'binding') {
          const space = Math.min(chosen() === 'tube' ? 33 : 54, h * 0.19);
          const fit = R.camera(w, h - space, v).scale;
          const zoom = (v.zoom * fit) / R.camera(w, h, v).scale;
          const bias = Math.min(6, space * 0.14);
          camera = { ...v, zoom, y: v.y - bias / fit };
        }
        view = film.draw(camera, q, moving);
        if (!view) return;
        lastScene = scene;
        frameCount++;
        const max = Math.min(86, view.w * 0.215) / view.scale,
          base = 10 ** Math.floor(Math.log10(max));
        const unit = base * (max >= 5 * base ? 5 : max >= 2 * base ? 2 : 1);
        put(ui.bar, Number(unit.toPrecision(3)) + (molecule ? ' nm' : ' µm'));
        ui.bar.style.width = unit * view.scale + 'px';
        anchor();
      } else if (change) anchor();
    }

    function advance(dt) {
      if (protein()) st.view.yaw = (st.view.yaw + 0.34 * dt) % (2 * Math.PI);
      else controls.phase = (controls.phase + 0.145 * dt) % 1;
      return false;
    }
    function slider(el) {
      if (!active(st)) return false;
      const c = controls;
      if (el === ui.seek) actions.setTime(el.valueAsNumber);
      else if (el === ui.depth) c.depth = Number(el.value);
      else if (el === ui.pdb) c.pdb = el.value;
      else if (el === ui.position) c.site = common()[el.valueAsNumber].index;
      else if (el.id.startsWith('wtu-set-')) {
        const k = el.id.slice(8);
        if (!Object.hasOwn(settings, k)) return false;
        actions.play(false);
        c.change = { ...(c.change || originalSettings()), [k]: el.valueAsNumber };
        recalculate();
      } else return false;
      st.motion = false;
      return true;
    }
    function save() {
      const a = document.createElement('a');
      a.download = 'tubule-' + (book === base ? 'day-' : 'comparison-') + st.minute + '.csv';
      a.href = URL.createObjectURL(new Blob([T.csv(book, st.minute)], { type: 'text/csv;charset=utf-8' }));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    function command(key) {
      if (!active(st)) return false;
      if (key === 'home') key = 'tu-home';
      if (key === 'motion') key = 'tu-play';
      if (!key.startsWith('tu-')) return false;
      const k = key.slice(3),
        c = controls;
      if (modes.includes(k)) go(k);
      else if (k === 'next' && chosen() !== 'binding') go(modes[modes.indexOf(chosen()) + 1]);
      else if (k === 'home') {
        c.section = false;
        c.site = null;
        st.motion = false;
        fit();
      } else if (k === 'section' && chosen() === 'tube') {
        c.section = !c.section;
        st.motion = false;
        fit();
      } else if (k === 'dots') c.markers = !c.markers;
      else if (k === 'vessels') c.vessels = !c.vessels;
      else if (k === 'tint') c.difference = !c.difference;
      else if (k === 'play') {
        actions.play(false);
        if (!protein() && (c.section || (!c.markers && !c.vessels))) {
          if (c.section) {
            c.section = false;
            fit();
          }
          c.markers = c.vessels = true;
        }
        st.motion = !st.motion;
      } else if (k === 'maximum') {
        st.motion = false;
        c.site = common().reduce((a, b) => (a.shift >= b.shift ? a : b)).index;
        if (chosen() === 'binding') {
          const site = c.site;
          go('sglt2');
          c.site = site;
        }
      } else if (k === 'clear') c.site = null;
      else if (k === 'reset') {
        c.change = null;
        recalculate();
      } else if (k === 'close') actions.command('preset-state');
      else if (k === 'back') {
        if (c.site !== null) c.site = null;
        else if (c.section || st.view.zoom !== (chosen() === 'binding' ? 1.32 : 1)) {
          c.section = false;
          fit();
        } else if (chosen() === 'tube') actions.command('preset-state');
        else go(modes[modes.indexOf(chosen()) - 1]);
      } else if (k === 'csv' || k === 'download') save();
      else if (k === 'first' && book.first !== null) actions.setTime(book.first);
      else if (k === 'peak') actions.setTime(book.peak);
      else if (k === 'sample' && nextVoid()) actions.setTime(nextVoid().at);
      else if (k === 'source' && current.sample.largest !== null) {
        c.previous = st.minute;
        actions.setTime(current.sample.largest);
      } else if (k === 'return' && c.previous !== null) {
        const prev = c.previous;
        c.previous = null;
        actions.setTime(prev);
      } else if (/^band-([0-9]|1[01])$/.test(k)) {
        c.band = Number(k.slice(5));
        bands();
      } else return false;
      return true;
    }
    function open() {
      actions.play(false);
      controls = defaults();
      controls.original = st.motion;
      st.studyMode = 'tubule';
      st.labels = true;
      st.levels = S.Body.presets.tract.slice();
      st.reveal = false;
      st.tall = false;
      run = book = base = current = view = null;
      lastPlay = undefined;
      go('tube');
    }
    function dispose() {
      resize.disconnect();
      film?.dispose();
      film = null;
      invalidate();
    }
    function close() {
      root.hidden = board.hidden = true;
      st.motion = controls.original;
      st.tubulePlayback = st.tubuleMode = null;
      run = book = base = current = view = null;
      dispose();
    }
    function info() {
      if (!active(st) || !current) return null;
      const { t, g, minute, instant, sample, first, peak, settings, arrival } = current;
      const { value, opening, trace, overflow, largest, scheduled } = sample;
      return {
        mode: chosen(),
        minute: t,
        glucose: g,
        flux: { ...(minute || instant) },
        sample: { ...value, opening, trace, overflow, largest, scheduled },
        first,
        peak,
        arrival,
        settings: { ...settings },
        preview: book !== base,
        ...clock(),
        section: controls.section,
        site: controls.site,
        band: controls.band,
        playing: st.motion,
        head,
        foot,
        view: { ...st.view },
        scale: view?.scale,
        render: film?.info(),
      };
    }
    return {
      open,
      close,
      fit,
      pan,
      zoom,
      advance,
      tick,
      command,
      slider,
      locate,
      dispose,
      info,
      frames: () => frameCount,
      camera: () => st.view,
      centerX: (w) => w / 2,
      centerY: (h) => (h + head - foot) / 2,
      dual: () => false,
      bodyAt: () => false,
      center: (p) => p?.bounds?.center,
      pick: () => {},
    };
  }
  S.TubuleView = Object.freeze({ active, routes, link, markup, create });
})(globalThis.HWMStudio);
