/* A paired night runs on a copy of the starting pressure. No replay input
 * or sampled label changes the player's position, clock or action history. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    N = S.HomeNight;
  const last = N.size - 1;
  const limit = (x, l, h) => Math.min(h, Math.max(l, x));
  const order = [0, 4, 1, 2, 3];
  const names = (t) => [
    t('깨어 있음', 'Awake'),
    t('1단계', 'Stage 1'),
    t('2단계', 'Stage 2'),
    t('서파 수면', 'Slow wave'),
    'REM',
  ];
  const pad = (n) => String(n).padStart(2, '0');
  const time = (m) => pad(Math.floor(m / 60) % 24) + ':' + pad(Math.floor(m) % 60);
  const timestamp = (m) => time(m) + (m % 1 ? ':30' : ':00');
  function request(raw) {
    const text = raw
      .normalize('NFKC')
      .trim()
      .replace(/[.!?]+$/u, '')
      .trim()
      .replace(/\s+/gu, ' ')
      .toLowerCase();
    const prefix = /^(?:수면\s*실험(?:실)?|(?:open )?sleep lab)(?: |$)/u.exec(text);
    if (!prefix) return;
    let args = text.slice(prefix[0].length);
    const opts = {};
    const age = /^(?:age (\d{1,2})|(\d{1,2})\s*(?:세|살))(?: |$)/u.exec(args);
    if (age) {
      const years = Number(age[1] || age[2]);
      if (years < 25 || years > 95) return;
      opts.age = N.bucket(years);
      args = args.slice(age[0].length);
    }
    const pulse = /^(단계별\s*맥박|맥박|stage pulse|pulse)(?: |$)/u.exec(args);
    if (pulse) {
      opts.pulse = /^(?:단계별|stage)/u.test(pulse[1]) ? 'stages' : 'sleep';
      args = args.slice(pulse[0].length);
    }
    if (!args) return opts;
    // A full match is essential. Ordinary plans containing sleep or wake
    // must still reach the action parser with their durations intact.
    const wake =
      /^(?:(\d)\s*시간\s*)?(?:(\d{1,3})\s*분\s*)?(?:뒤|후|후에|뒤에)\s*(\d{1,2})\s*분(?:간)?\s*깨(?:우기|워(?:\s*줘)?)$/u.exec(
        args,
      ) ||
      /^wake (?:me )?after (?:(\d)\s*(?:h|hours?)\s*)?(?:(\d{1,3})\s*(?:m|min|minutes?)\s*)?for (\d{1,2})\s*(?:m|min|minutes?)$/u.exec(
        args,
      );
    if (!wake || (!wake[1] && !wake[2])) return;
    const at = 60 * Number(wake[1] || 0) + Number(wake[2] || 0);
    const length = Number(wake[3]);
    if (at >= 360 || length < 1 || length > 30) return;
    return { ...opts, force: { at: at * 2, length: length * 2 } };
  }
  function pulsePanel(t, act) {
    const { min, max, step } = S.Dynamics.profile.hr;
    return `<div id="hn-pulse" hidden>
      <div id="hn-sample" class="hn-row"><strong id="hn-window"></strong><span>bpm</span>
        ${act('zoom', t('10분 확대', 'Zoom to 10 min'), t('10분', '10 min'), 'aria-pressed="false"')}
      </div>
      <div class="hn-row hn-rates">
      ${['a', 'b']
        .map((k) =>
          act(
            'rate-' + k,
            t(k.toUpperCase() + ' 맥박 보기', 'Show pulse ' + k.toUpperCase()),
            `<i>${k.toUpperCase()}</i><span id="hn-rate-${k}"></span>`,
            'aria-pressed="false"',
          ),
        )
        .join('')}
      </div>
      <div id="hn-grid">
      <div><span id="hn-high"></span><span id="hn-low"></span></div>
      <div id="hn-curve">
        <svg viewBox="0 0 720 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 6H720M0 50H720M0 94H720M180 0V100M360 0V100M540 0V100" stroke="#425666" stroke-width=".65" vector-effect="non-scaling-stroke"/>
          <rect id="hn-waking" height="100" fill="#ffa46552"/>
          <path id="hn-line-a" vector-effect="non-scaling-stroke"/>
          <path id="hn-line-b" vector-effect="non-scaling-stroke"/>
        </svg>
        <i id="hn-mark"></i><i id="hn-point-a"></i><i id="hn-point-b"></i>
        <input type="range" id="hn-bpm-seek" min="0" max="719" step="1" aria-label="${t('수면 맥박 시점', 'Time on pulse chart')}">
        <div id="hn-horizontal" aria-hidden="true"></div>
      </div></div>
      <div class="hn-row hn-peak">
      ${act('earlier', t('30초 전', 'Back 30 s'), '−30 s')}
      ${act('peak', t('가장 큰 맥박 차이로 이동', 'Jump to largest pulse gap'), '<span id="hn-largest"></span>')}
      ${act('later', t('30초 뒤', 'Forward 30 s'), '+30 s')}
      </div>
      <div class="hn-settings">
        <label>${t('수면에 따른 변화', 'Pulse response')}
        <select id="hn-response">
          <option value="sleep">${t('수면 중 동일', 'One sleep offset')}</option>
          <option value="stages">${t('단계별', 'By stage')}</option>
          <option value="none">${t('변화 없음', 'No change')}</option>
        </select></label>
        <label>${t('깨어 있을 때 (bpm)', 'Awake (bpm)')}
        <span class="hn-row"><input id="hn-baseline" type="number" inputmode="decimal" required min="${min}" max="${max}" step="${step}">
        ${act('reset-rate', t('안정 시 맥박으로 되돌리기', 'Reset to resting pulse'), S.WorldView.icon('reset', 15))}</span></label>
      </div>
      <p id="hn-response-info"></p>
      <details id="hn-caution">
        <summary>${t('맥박 추정의 한계', 'How to read this estimate')}</summary>
        <p>${t(
          '탁상시계의 숫자는 30초 구간 시작의 모의 맥박입니다. 재생 중 하트는 이 값에 맞춰 실제 시간으로 뜁니다. 그래프의 점선은 B, 주황색 띠는 강제로 깨운 시간입니다.',
          'The clock shows simulated pulse at the start of each 30 s interval. During playback the heart follows that rate in real time. The dashed line is B. The amber band marks a forced wake.',
        )}</p>
        <p>${t(
          '같은 밤의 깨어 있던 구간을 기준으로 손목 자료 21명(REM 20명)에서 평균 차이를 구했습니다. 집에서는 안정 시 맥박을 그 자리에 넣습니다. 개인별 맥박이나 깨우기의 효과를 예측하지 못합니다. 새로 만든 수면 단계로 실제 맥박을 더 잘 맞히지는 못했습니다.',
          'Offsets use 21 wrist records (20 for REM), relative to wake during the same night. We substitute resting pulse. Generated stages did not improve forecasts of measured pulse. The comparison cannot predict your rate or the effect of waking you.',
        )}</p>
        <small>${S.HomeBedView?.credit(t) || ''}</small>
        ${S.WorldView.research(t, 'nocturnal')}
      </details>
    </div>`;
  }
  function pulsePlot({ $, b, text, attr, t }) {
    let source, readings, minute, force, lo, hi, zoomed, reference;
    const y = (value) => 6 + (readings.rest - value) * 17.6;
    const clock = (i) => timestamp(minute + i / 2);
    const rate = (v) => v.toFixed(1);
    const diff = (i) => {
      const delta = readings.b[i] - readings.a[i];
      return (delta >= 0.05 ? '+' : '') + rate(Math.abs(delta) < 0.05 ? 0 : delta);
    };
    function setup(shown, model) {
      reference = Number((shown.person?.hr ?? S.Dynamics.profile.hr.value).toFixed(1));
      $('baseline').value = String(reference);
      $('response').value = model || 'sleep';
      $('caution').open = false;
      lo = undefined;
      zoomed = false;
      b('zoom').setAttribute('aria-pressed', 'false');
    }
    function update(pair, start, hold) {
      source = pair;
      minute = start;
      force = hold;
      recalc();
    }
    function recalc(reset = false) {
      const field = $('baseline');
      if (reset) field.value = String(reference);
      else if (!field.validity.valid) field.value = String(readings?.rest ?? reference);
      const model = $('response').value;
      readings = N.pulse(source, field.valueAsNumber, model);
      b('reset-rate').disabled = readings.rest === reference;
      const peak = readings.peak;
      b('peak').disabled = !peak;
      text(
        'largest',
        peak
          ? t('최대 차이 ', 'Peak gap ') + diff(peak) + ' · ' + clock(peak)
          : t('두 맥박이 같습니다', 'Matching pulse'),
      );
      const offsets = S.Dynamics.sleepOffsets;
      text(
        'response-info',
        model === 'none'
          ? t('깨어 있을 때의 값으로 고정합니다.', 'Holds pulse at the wake reference.')
          : model === 'sleep'
            ? t('자는 동안 목표 맥박 ', 'Target while asleep ') + offsets[0].toFixed(2) + ' bpm'
            : t('목표 변화량 ', 'Targets ') +
              ['1', '2', '3+4', 'REM'].map((s, i) => s + ' (' + offsets[i + 1].toFixed(2) + ')').join(' · ') +
              ' bpm',
      );
      // Keep both axes aligned when comparing different responses at the same time.
      if (lo !== undefined) frame((lo + hi) / 2);
    }
    function frame(i) {
      const width = zoomed ? 20 : N.size;
      lo = limit(i - width / 2, 0, N.size - width);
      hi = lo + width;
      const scale = 720 / width;
      const at = (j) => (j - lo) * scale;
      for (const k of ['a', 'b']) {
        const line = readings[k]
          .slice(lo, hi + 1)
          .map((v, j) => (j ? 'L' : 'M') + j * scale + ' ' + y(v).toFixed(2))
          .join('');
        attr('line-' + k, 'd', line);
      }
      const left = force ? limit(force.at, lo, hi) : lo;
      const right = force ? limit(force.at + force.length, lo, hi) : lo;
      attr('waking', 'x', at(left));
      attr('waking', 'width', at(right) - at(left));
      text('high', rate(readings.rest));
      text('low', rate(readings.rest - 5));
      $('horizontal').innerHTML = [lo, lo + width / 2, hi]
        .map((j) => '<span>' + clock(j) + '</span>')
        .join('');
      // The chart has one more boundary than selectable epoch starts.
      $('bpm-seek').style.width = 'calc(' + (100 * (width - 1)) / width + '% + 16px)';
      $('bpm-seek').min = String(lo);
      $('bpm-seek').max = String(hi - 1);
    }
    function sync(i, pick) {
      if (lo === undefined || i < lo || i >= hi) frame(i);
      const x = (100 * (i - lo)) / (hi - lo) + '%';
      $('mark').style.left = x;
      $('bpm-seek').value = String(i);
      b('earlier').disabled = !i;
      b('later').disabled = i === last;
      const span = clock(i) + ' → ' + clock(i + 1);
      text('window', span);
      const desc = [span];
      for (const k of ['a', 'b']) {
        const value = readings[k][i];
        const label = rate(value) + ' → ' + rate(readings[k][i + 1]);
        const dot = $('point-' + k);
        dot.style.left = x;
        dot.style.top = y(value) + '%';
        text('rate-' + k, label);
        const path = k.toUpperCase() + ' ' + label + ' bpm';
        b('rate-' + k).setAttribute('aria-label', path);
        b('rate-' + k).setAttribute('aria-pressed', String(k === pick));
        desc.push(path);
      }
      attr('bpm-seek', 'aria-valuetext', desc.join(' · '));
    }
    function zoom() {
      zoomed = !zoomed;
      b('zoom').setAttribute('aria-pressed', String(zoomed));
      lo = undefined;
    }
    return {
      setup,
      update,
      recalc,
      zoom,
      sync,
      get data() {
        return readings;
      },
    };
  }
  function markup(t, btn) {
    const { icon } = S.WorldView;
    const act = (k, label, body = '', attrs = '') => btn('night-' + k, label, body, '', attrs);
    const opt = [
      t('기억 모형 · A와 같음', 'Memory · same as A'),
      t('기억 + 나이', 'Memory + age'),
      'GRU',
      t('유지 시간', 'Duration'),
      t('직전 단계', 'Last stage'),
      t('경과 시간', 'Time elapsed'),
    ];
    const panelLabel = t('수면 실험', 'Sleep lab');
    const seek = t('잠자리에 든 뒤 경과 시간', 'Time since lights out');
    return `<div id="hm-night" hidden>
 <div id="hn-flat" aria-hidden="true" hidden>${S.HomeBedside.diagram()}</div>
 <div id="hn-hud">
 <div id="hn-now" class="hn-overlay"><strong id="hn-at"></strong><span id="hn-stage"></span>
 ${act('meter', t('수면 맥박 열고 닫기', 'Toggle pulse chart'), '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 21 3 12C-3 5 6-1 12 5 18-1 27 5 21 12Z"/></svg><b id="hn-read"></b> bpm', 'aria-expanded="false" aria-controls="hn-pulse"')}
 </div>
 <div id="hn-tools" class="hn-overlay">
 ${act('wide', t('침대 전체 보기', 'Bed view'), icon('cube', 17), 'aria-pressed="false"')}
 ${act('face', t('얼굴 확대', 'Face close-up'), icon('portrait', 17), 'aria-pressed="false"')}
 ${act('clock', t('탁상시계 확대', 'Clock close-up'), icon('clock', 17), 'aria-pressed="false"')}
 ${act('view', t('시점 초기화', 'Reset view'), icon('reset', 17))}
 </div>
 </div>
 <section id="hn-panel" aria-label="${panelLabel}">
 <header class="hn-row">
 <div>
 <div id="hn-main"><b>${icon('sleep', 19)} ${panelLabel}</b><small>${t('가상 6시간 · 생활 기록 유지', '6 h simulation · day unchanged')}</small></div>
 <div id="hn-review" hidden>${act('return', t('원래 밤과 128쌍으로 돌아가기', 'Return to original night and 128 pairs'), icon('back', 15) + t('128쌍으로', '128 pairs'))}<small id="hn-suffix"></small></div></div>
 ${act('csv', t('두 경로 내려받기', 'Download both paths'), icon('cloud', 15) + ' CSV')}
 ${act('close', t('실험 닫기 (Esc)', 'Exit lab (Esc)'), icon('close', 18))}
 </header>
 <div id="hn-body">
 <div class="hn-row hn-paths">
 ${['a', 'b'].map((k, i) => act(k, t('침실에서 경로 ' + k.toUpperCase() + ' 보기', 'Show ' + k.toUpperCase() + ' in the room'), `<span>${i ? 'B' : 'A'} <b id="hn-stage-${k}"></b></span><small id="hn-odds-${k}"></small>`, 'aria-pressed="false"')).join('')}
 </div>
 <div id="hn-plot">
 <div class="hn-label" aria-hidden="true"><span>W</span><span>REM</span><span>1</span><span>2</span><span>3+4</span></div>
 <div id="hn-traces">
 <svg viewBox="0 0 720 100" preserveAspectRatio="none" aria-hidden="true">
 <path d="M0 10H720M0 30H720M0 50H720M0 70H720M0 90H720M120 0V100M240 0V100M360 0V100M480 0V100M600 0V100" stroke="#425666" stroke-width=".65" vector-effect="non-scaling-stroke"/>
 <path id="hn-diff" fill="#ffa27e1e"/>
 <rect id="hn-hold" height="100" fill="#ffa46569" stroke="#f3be87" vector-effect="non-scaling-stroke"/>
 <path id="hn-trace-a" vector-effect="non-scaling-stroke"/>
 <path id="hn-trace-b" vector-effect="non-scaling-stroke"/>
 </svg>
 <div id="hn-ticks" aria-hidden="true"></div>
 <i id="hn-needle"></i><i id="hn-dot-a"></i><i id="hn-dot-b"></i>
 <input type="range" id="hn-seek" min="0" max="719" step="1" aria-label="${seek}">
 </div></div>
 <div class="hn-row hn-transport">
 ${act('prev', t('30초 전', 'Back 30 s'), icon('back', 15))}
 ${act('play', t('재생', 'Play'), icon('play', 15), 'aria-pressed="false"')}
 ${act('next', t('30초 뒤', 'Forward 30 s'), icon('forward', 15))}
 ${act('goto', t('경과 시간 입력', 'Enter time since lights out'), '<b id="hn-elapsed"></b>', 'aria-expanded="false" aria-controls="hn-jump"')}
 <select id="hn-speed" aria-label="${t('재생 속도', 'Replay speed')}">
 ${[2, 12, 24, 60].map((v) => `<option value="${v}"${v === 24 ? ' selected' : ''}>${v / 2} ${t('분/초', 'min/s')}</option>`).join('')}
 </select>
 </div>
 <div id="hn-jump" class="hn-row" hidden>
 <label for="hn-minute">${t('경과 시간(분)', 'Elapsed min')}</label>
 <input id="hn-minute" type="number" inputmode="decimal" required min="0" max="359.5" step="0.5" aria-describedby="hn-span">
 <small id="hn-span">0–359.5</small>
 ${act('jump', t('이동', 'Go'))}
 </div>
 <div id="hn-nav" class="hn-row hn-nav">
 ${act('edit', t('밤 바꾸기', 'Edit night'))}
 ${act('totals', t('두 밤 비교', 'Compare'))}
 ${act('pulse', t('맥박', 'Pulse'))}
 ${act('trials', t('128쌍', '128 pairs'))}
 ${act('study', t('근거', 'Evidence'))}
 </div>
 <div id="hn-edit">
 <div class="hn-row hn-fork">
 <label><span>${t('각성 시간', 'Wake for')}</span><span class="hn-field"><input id="hn-length" type="number" min="1" max="30" step="1" required value="5"> ${t('분', 'min')}</span></label>
 ${act('wake', t('여기서 B 깨우기', 'Wake B here'), icon('clock', 16) + t('여기서 B 깨우기', 'Wake B here'))}
 </div>
 <div class="hn-row" id="hn-branch" hidden><span id="hn-range"></span> ${act('clear', t('각성 해제', 'Clear wake'))}</div>
 <p id="hn-desc"></p>
 <div class="hn-settings">
 <label>${t('잠자리 시각', 'Lights out')}<select id="hn-origin"></select></label>
 <label>${t('B의 예측 모형', 'Model for B')}<select id="hn-model">${N.models.map((m, i) => `<option value="${m}">${opt[i]}</option>`).join('')}</select></label>
 </div>
 <label id="hn-age-row" hidden><span>${t('가상 나이', 'Simulated age')} <b id="hn-years"></b></span><input type="range" id="hn-age" min="25" max="95" step="5"></label>
 <div class="hn-row hn-random"><label>${t('난수 번호', 'Seed')}<input id="hn-seed" type="number" min="1" max="999999" step="1" required></label>
 ${act('roll', t('다른 밤', 'Another night'), icon('swap', 15) + t('다른 밤', 'Another night'))}</div>
 <p id="hn-hint"></p>
 </div>
 <div id="hn-totals" hidden>
 <p id="hn-gap"></p>
 <table><caption>${t('6시간 동안 각 단계에 머문 시간(분)', 'Time in each stage over 6 h (min)')}</caption>
 <thead><tr><th>${t('단계', 'Stage')}</th><th>A</th><th>B</th><th>B − A</th></tr></thead>
 <tbody id="hn-sum"></tbody></table>
 <table><caption id="hn-prob"></caption><thead><tr><th>${t('단계', 'Stage')}</th><th>A</th><th>B</th></tr></thead><tbody id="hn-odds">${order.map((i) => `<tr><th>${names(t)[i]}</th><td id="hn-a-${i}"></td><td id="hn-b-${i}"></td></tr>`).join('')}</tbody></table>
 <p>${t('각성 구간에도 개입 전 확률을 표시합니다. CSV의 압력 값은 0~1입니다.', 'Probabilities precede a forced wake. Pressure in CSV ranges from 0 to 1.')}</p>
 </div>
 ${pulsePanel(t, act)}
 ${S.HomeNightTrials.markup(t, btn)}
 <div id="hn-study" hidden>
 ${evidence(t)}
 </div>
 </div>
 </section></div>`;
  }
  function evidence(t) {
    const p = (ko, en) => `<p>${t(ko, en)}</p>`;
    return (
      `<h4>${t('30초마다 다시 계산', 'A new draw every 30 seconds')}</h4>` +
      p(
        'A는 바로 전 단계와 유지 시간, 잠자리에 든 뒤 흐른 시간, 최근 2·15·60분에 가중치를 둔 단계 이력으로 다음 단계를 뽑습니다. A와 B는 매번 같은 난수를 씁니다.',
        'A uses the last stage, run length, time since lights out and three fading memories (2, 15 and 60 min). A and B share the same random draw at each step.',
      ) +
      p(
        'B를 깨우면 그 구간만 W로 고정하고 이후에는 새 이력으로 다시 예측합니다. 깨우기의 실제 효과는 검증되지 않았습니다. 모형의 각성 확률과 강제 상태를 구분하세요.',
        'A forced interval fixes B to awake (W). Subsequent stages use that altered history. The displayed probabilities come before forcing. Effects of real awakenings have not been tested.',
      ) +
      p(
        '수면 압력은 W일 때 오르고 다른 단계에서 내려가는 별도 계산입니다. 단계 생성에는 시계 시각이나 수면 압력, 카페인, 조명, 소음이 들어가지 않습니다. 이불 움직임은 연출입니다.',
        'Pressure rises in W and falls in all other stages. Neither pressure, clock time, caffeine, light nor sound drives the sampled stages. Blanket motion is illustrative.',
      ) +
      `<h4>Sleep-EDF Expanded · R&K</h4>` +
      p(
        'Kemp 등, PhysioNet 1.0.0 · ODC-By 1.0. 40명의 77박으로 학습하고 가정 38명, 병원 22명으로 평가했습니다. R은 REM, 3+4는 서파 수면입니다.',
        'Kemp et al., PhysioNet 1.0.0 · ODC-By 1.0. Trained on 77 nights from 40 people. Tested on 38 at home and 22 in hospital. R means REM, 3+4 slow-wave sleep.',
      ) +
      p(
        '병원에서 관측한 평균 서파 수면은 65.6분, A는 32.6분, 나이를 추가한 모형은 41.0분이었습니다. 나이는 같은 자료에서 사후에 시험했습니다. 개인 수면을 측정하거나 진단할 수 없습니다.',
        'Mean slow-wave sleep in hospital was 65.6 min observed, 32.6 for A and 41.0 with age. We tested age after inspecting these samples. This cannot measure or diagnose personal sleep.',
      ) +
      '<p>DOI 10.13026/C2X676</p>' +
      S.WorldView.research(t, 'night')
    );
  }
  function y(i, k) {
    return 10 + 20 * order.indexOf(i) + (k === 'a' ? -2 : 2);
  }
  function path(labels, k) {
    let d = 'M0 ' + y(labels[0], k);
    for (let i = 1; i < labels.length; i++)
      if (labels[i] !== labels[i - 1]) d += 'H' + i + 'V' + y(labels[i], k);
    return d + 'H' + labels.length;
  }
  function bands(a, b) {
    let d = '';
    for (let i = 0; i < a.length; ) {
      if (a[i] === b[i]) {
        i++;
        continue;
      }
      const left = i++;
      while (i < a.length && a[i] !== b[i]) i++;
      d += 'M' + left + ' 0H' + i + 'V100H' + left + 'Z';
    }
    return d;
  }
  function create({ scope, t, signal, redraw, interactive, save }) {
    const $ = (id) => scope.querySelector('#hn-' + id),
      wrap = scope.querySelector('#hm-night'),
      panel = $('panel');
    const trials = S.HomeNightTrials.create({ wrap, t, signal, save });
    const modes = ['edit', 'totals', 'pulse', 'trials', 'study'];
    const b = (k) => wrap.querySelector('[data-hm="night-' + k + '"]');
    const text = (id, label) => {
      if ($(id).textContent !== label) $(id).textContent = label;
    };
    const attr = (id, attr, value) => $(id).setAttribute(attr, String(value));
    const pulse = pulsePlot({ $, b, text, attr, t });
    const mark = (k, v) => b(k).setAttribute('aria-pressed', String(v));
    const stage = names(t),
      min = t('분', ' min');
    const prop = (p) => (100 * p).toFixed(1) + '%';
    const amount = (n) => Number(n.toFixed(1)).toString();
    let origins,
      origin,
      result,
      original,
      config,
      force,
      pick = 'b',
      flat,
      sun,
      seed,
      view = '',
      mode = 'edit',
      previousTab = 'edit',
      beat = 0;
    let pos,
      epoch,
      playing = false,
      breath = 0;
    function play(on) {
      playing = on;
      if (!on) wrap.style.removeProperty('--hn-beat');
      const word = on ? t('멈춤', 'Pause') : t('재생', 'Play');
      mark('play', on);
      b('play').innerHTML = S.WorldView.icon(on ? 'pause' : 'play', 15);
      b('play').setAttribute('aria-label', word);
      b('play').title = word;
    }
    function tab(key) {
      if (key === 'pulse' && mode !== 'pulse') previousTab = mode;
      mode = key;
      wrap.dataset.pulse = String(key === 'pulse');
      b('meter').setAttribute('aria-expanded', String(key === 'pulse'));
      for (const k of modes) {
        $(k).hidden = key !== k;
        mark(k, key === k);
      }
      if (key === 'totals') odds();
      if (result) meter();
    }
    function odds() {
      text('prob', timestamp(origin.minute + epoch / 2) + t(' · 단계별 예측 확률', ' · Stage probabilities'));
      for (const k of ['a', 'b']) {
        const p = result[k];
        for (const i of order) {
          text(k + '-' + i, prop(p.predicted[epoch][i]));
          $(k + '-' + i).classList.toggle('hn-chosen', p.labels[epoch] === i);
        }
      }
    }
    function meter() {
      const rate = pulse.data[pick][epoch].toFixed(1);
      text('read', rate);
      b('meter').setAttribute('aria-label', t('맥박 그래프 ', 'Pulse chart ') + rate + ' bpm');
      if (mode === 'pulse') pulse.sync(epoch, pick);
      if (flat)
        S.HomeBedside.stamp(
          wrap,
          mode === 'pulse' ? '♥' + rate : time(origin.minute + epoch / 2),
          !result[pick].labels[epoch],
          S.HomeSun.position(origin.minute + epoch / 2, sun).altitude > -6,
        );
    }
    function sample(at) {
      pos = at;
      epoch = Math.floor(pos);
      const x = ((epoch + 0.5) * 100) / N.size + '%';
      const m = origin.minute + epoch / 2;
      const label = timestamp(m);
      const p = result[pick],
        current = stage[p.labels[epoch]];
      text('at', label);
      text('stage', pick.toUpperCase() + ' · ' + current + (p.fixed[epoch] ? t(' (고정)', ' (held)') : ''));
      text('elapsed', '+' + timestamp(epoch / 2));
      b('goto').setAttribute(
        'aria-label',
        t('경과 시간 입력 ', 'Enter elapsed time ') + timestamp(epoch / 2),
      );
      $('seek').value = String(epoch);
      $('needle').style.left = x;
      b('prev').disabled = !epoch;
      b('next').disabled = epoch === last;
      const descriptions = [];
      for (const k of ['a', 'b']) {
        const q = result[k],
          id = q.labels[epoch];
        const str = stage[id] + (q.fixed[epoch] ? t(' (고정)', ' (held)') : '');
        const probability = prop(q.predicted[epoch][id]);
        descriptions.push(k.toUpperCase() + ' ' + str + ' ' + probability);
        text('stage-' + k, str);
        text(
          'odds-' + k,
          t('예측 ', 'P ') + probability + t(' · 압력 ', ' · Pressure ') + prop(q.pressure[epoch]),
        );
        const dot = $('dot-' + k);
        dot.style.left = x;
        dot.style.top = y(id, k) + '%';
      }
      attr('seek', 'aria-valuetext', timestamp(epoch / 2) + ' · ' + label + ' · ' + descriptions.join(' · '));
      if (mode === 'totals') odds();
      meter();
    }
    function select(k) {
      pick = k;
      wrap.dataset.path = pick;
      mark('a', pick === 'a');
      mark('b', pick === 'b');
    }
    function row(name, a, b, unit = '') {
      const d = b - a;
      return `<tr><th>${name}</th><td>${amount(a)}${unit}</td><td>${amount(b)}${unit}</td><td>${d > 0 ? '+' : ''}${amount(d)}${unit ? t('%p', ' pp') : ''}</td></tr>`;
    }
    function summarize() {
      const { a, b, difference } = result;
      text(
        'gap',
        t('단계가 달랐던 시간 ', 'Stages differed for ') +
          difference +
          min +
          ' · ' +
          t('처음 수면 압력 ', 'Initial pressure ') +
          prop(origin.drive),
      );
      $('sum').innerHTML =
        order.map((i) => row(stage[i], a.minutes[i], b.minutes[i])).join('') +
        row(t('수면 합계', 'Total sleep'), 360 - a.minutes[0], 360 - b.minutes[0]) +
        row(t('전환 횟수', 'Switches'), a.changes, b.changes) +
        row(t('마지막 압력', 'Final pressure'), 100 * a.pressure.at(-1), 100 * b.pressure.at(-1), '%');
    }
    function solve() {
      play(false);
      origin = origins[$('origin').value];
      const model = $('model').value,
        age = $('age').valueAsNumber;
      $('age-row').hidden = model !== 'age';
      text('years', age + t('세', ' y'));
      config = { drive: origin.drive, seed, model, age, force };
      result = N.compare(config);
      trials.reset();
      const { difference } = result;
      $('ticks').innerHTML = [0, 120, 240, 360]
        .map((i) => `<span>${time(origin.minute + i)}</span>`)
        .join('');
      const width = force ? Math.min(force.length, N.size - force.at) : 0;
      attr('hold', 'x', force?.at || 0);
      attr('hold', 'width', width);
      $('branch').hidden = !force;
      if (force) {
        const m = origin.minute + force.at / 2;
        text('range', 'B · ' + timestamp(m) + ' – ' + timestamp(m + width / 2) + ' · ' + width / 2 + min);
      }
      text(
        'desc',
        !force && model === 'memory'
          ? t(
              '그래프에서 시점을 고르고 B를 깨워 보세요. 두 경로는 지금 같습니다.',
              'Choose a point on the chart and wake B. The two paths currently match.',
            )
          : t('단계가 달랐던 시간 ', 'Time in different stages ') +
              difference +
              min +
              t(' · 주황색 띠가 다른 구간입니다.', ' · Shaded where the paths differ.'),
      );
      const link =
        origin === origins.evening
          ? t('지금부터 22시 30분까지 깨어 있다고 가정합니다.', 'Assumes waking until 22:30.')
          : origin === origins.now
            ? t('지금부터 잠을 청합니다.', 'Starts at the current time.')
            : t(
                '최근 수면 시작 시각과 압력을 불러왔습니다.',
                'Starts from the last sleep entry and its starting pressure.',
              );
      text(
        'hint',
        link +
          ' ' +
          t('시작 압력 ', 'Starting pressure ') +
          prop(origin.drive) +
          t(
            '. 압력은 단계 예측에 쓰이지 않습니다. 실제 수면은 다를 수 있습니다.',
            '. Pressure does not drive stage prediction. Actual sleep can differ.',
          ),
      );
      display();
    }
    function display() {
      const { a, b } = result;
      pulse.update(result, origin.minute, force);
      $('main').hidden = $('nav').hidden = !!original;
      $('review').hidden = !original;
      attr('trace-a', 'd', path(a.labels, 'a'));
      attr('trace-b', 'd', path(b.labels, 'b'));
      attr('diff', 'd', bands(a.labels, b.labels));
      summarize();
      sample(epoch);
      redraw();
    }
    function preview() {
      const row = trials.selected();
      if (!row || original) return;
      play(false);
      original = { result, epoch, pick, scroll: panel.scrollTop };
      result = N.branch(config, row.seed, row.keep);
      const split = result.a.labels.findIndex((v, i) => i >= row.keep && v !== result.b.labels[i]);
      epoch = split < 0 ? row.keep : split;
      select('b');
      tab('totals');
      text('suffix', timestamp(origin.minute + row.keep / 2) + ' · ' + t('난수 ', 'Seed ') + row.seed);
      display();
      panel.scrollTop = 0;
      b('return').focus({ preventScroll: true });
    }
    function restore() {
      if (!original) return;
      play(false);
      const scroll = original.scroll;
      result = original.result;
      epoch = original.epoch;
      select(original.pick);
      original = null;
      tab('trials');
      display();
      panel.scrollTop = scroll;
      b('replay').focus({ preventScroll: true });
    }
    function lens(k) {
      view = k;
      for (const id of ['wide', 'face', 'clock']) mark(id, view === id);
      redraw();
    }
    function show({ shown, sun: sky }, options = {}, _reduced, plan) {
      sun = sky;
      origins = N.origins(shown);
      const labels = { now: t('지금', 'Now'), evening: t('저녁', 'Evening'), recent: t('최근', 'Latest') };
      $('origin').replaceChildren(
        ...Object.entries(origins).map(([k, v]) => new Option(labels[k] + ' · ' + time(v.minute), k)),
      );
      $('age').value = String(options.age ?? N.bucket(shown.person?.age ?? 40));
      $('model').value = options.age ? 'age' : 'memory';
      force = options.force || null;
      $('length').value = String(force ? force.length / 2 : 5);
      seed = 1;
      $('seed').value = String(seed);
      epoch = force?.at ?? options.epoch ?? 180;
      breath = beat = 0;
      pulse.setup(shown, options.pulse);
      scope.dataset.night = 'true';
      wrap.hidden = false;
      flat = plan;
      $('flat').hidden = !flat;
      $('tools').hidden = flat;
      select('b');
      lens('');
      tab('edit');
      solve();
      panel.scrollTop = 0;
      if (options.pulse) command('pulse');
    }
    function hide() {
      if (wrap.hidden) return;
      wrap.hidden = true;
      playing = false;
      trials.reset();
      config = result = original = origin = origins = null;
      toggleJump(false);
      delete scope.dataset.night;
      if (root.location.hash === '#world/night') {
        try {
          root.history.replaceState(root.history.state, '', '#world/home');
        } catch {
          /* An offline export can have an opaque origin. */
        }
      }
    }
    function seek(at) {
      play(false);
      sample(limit(at, 0, last));
      interactive();
    }
    function toggleJump(on) {
      $('jump').hidden = !on;
      b('goto').setAttribute('aria-expanded', String(on));
      if (on) {
        play(false);
        $('minute').value = String(epoch / 2);
        $('minute').focus();
        $('minute').select();
      }
    }
    $('minute').addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          if (e.key === 'Enter') command('jump');
          else {
            toggleJump(false);
            b('goto').focus();
          }
        }
      },
      { signal },
    );
    function command(k) {
      if (wrap.hidden) return;
      if (k === 'goto') return toggleJump($('jump').hidden);
      if (k === 'jump') {
        const input = $('minute');
        if (!input.reportValidity()) return;
        const at = input.valueAsNumber * 2;
        toggleJump(false);
        b('goto').focus({ preventScroll: true });
        return seek(at);
      }
      if (!$('jump').hidden) toggleJump(false);
      if (k === 'meter') k = mode === 'pulse' ? previousTab : 'pulse';
      if (k === 'rate-a' || k === 'rate-b') k = k.slice(-1);
      if (k === 'earlier') k = 'prev';
      if (k === 'later') k = 'next';
      if (k === 'peak') return seek(pulse.data.peak);
      if (k === 'zoom' || k === 'reset-rate') {
        if (k === 'zoom') pulse.zoom();
        else pulse.recalc(true);
        meter();
        return redraw();
      }
      if (k === 'csv') return save(N.csv(result, origin.minute, pulse.data), 'synthetic-night-6h.csv');
      if (k === 'return') return restore();
      if (k === 'replay') return preview();
      if (k === 'min' || k === 'max') return trials.extreme(k);
      if (k === 'repeat' || k === 'resume') {
        play(false);
        const keep = k === 'repeat' ? 0 : epoch;
        return trials.start(config, origin, keep, timestamp(origin.minute + keep / 2));
      }
      if (k === 'pairs') return trials.download();
      if (modes.includes(k)) {
        tab(k);
        const nav = panel.querySelector('.hn-nav');
        if (k === 'pulse' || (original && k === 'totals')) {
          const showNav = !original && panel.clientHeight >= 288;
          const top = (showNav ? nav : $(k)).offsetTop - panel.querySelector('header').offsetHeight - 8;
          panel.scrollTop = panel.clientHeight < 660 ? Math.max(0, top) : 0;
        } else if (k === 'trials' || panel.clientHeight < 550)
          panel.scrollTop = Math.max(0, nav.offsetTop - panel.querySelector('header').offsetHeight - 8);
        return redraw();
      }
      if (['face', 'wide', 'clock', 'view'].includes(k)) return lens(view === k || k === 'view' ? '' : k);
      if (k === 'a' || k === 'b') {
        select(k);
        sample(epoch);
        return redraw();
      }
      if (k === 'play') {
        if (!playing && epoch === last) sample(0);
        play(!playing);
        return redraw();
      }
      if (k === 'prev' || k === 'next') return seek(epoch + (k === 'prev' ? -1 : 1));
      if (k === 'wake') {
        if (!$('length').reportValidity()) return;
        select('b');
        force = { at: epoch, length: 2 * $('length').valueAsNumber };
      } else if (k === 'clear') force = null;
      else if (k === 'roll') {
        seed = seed === 999999 ? 1 : seed + 1;
        $('seed').value = String(seed);
      } else return;
      solve();
    }
    function advance(dt, reduced, blocked) {
      if (!playing) return false;
      if (blocked) {
        play(false);
        return false;
      }
      const step = Math.min(0.25, dt);
      const to = Math.min(last, pos + step * Number($('speed').value));
      if (!reduced) {
        breath += step;
        beat = (beat + (dt * pulse.data[pick][epoch]) / 60) % 1;
        if (mode === 'pulse') wrap.style.setProperty('--hn-beat', String(flash()));
      }
      if (Math.floor(to) !== epoch) sample(to);
      else pos = to;
      if (epoch === last) play(false);
      return playing;
    }
    function flash() {
      return Math.exp(-65 * (beat - 0.18) ** 2);
    }
    function place(scene, portrait, w, h, reduced) {
      if (flat) return;
      const rect = panel.getBoundingClientRect(),
        outer = scope.getBoundingClientRect();
      const side = rect.width < 0.6 * w;
      const width = side ? rect.left - outer.left : w,
        height = side ? h : rect.top - outer.top;
      const minute = origin.minute + Math.floor(epoch / 2);
      const awake = result[pick].labels[epoch] === 0;
      // One illustrative breathing cycle in real time. The replay advances
      // many minutes per second and carries no measured breathing signal.
      const volume = reduced ? 250 : 260 * (1 - Math.cos(breath * 1.51));
      Object.assign(scene, {
        p: [3.075, -3.09],
        action: { id: 'bed', kind: 'asleep', phase: epoch / N.size, awake },
        minute,
        sunMinute: minute,
        follow: true,
        plan: false,
        sway: null,
        resting: false,
        motion: { ...scene.motion, volume, lid: 0, look: [0, -0.09] },
        night: {
          ...portrait,
          view,
          width,
          height,
          pulse: mode === 'pulse' ? Number(pulse.data[pick][epoch].toFixed(1)) : 0,
          flash: playing && !reduced ? flash() : 0,
        },
      });
    }
    panel.addEventListener(
      'input',
      (e) => {
        if (wrap.hidden) return;
        if (e.target === $('bpm-seek')) return seek(e.target.valueAsNumber);
        if (e.target === $('seek')) {
          toggleJump(false);
          seek(e.target.valueAsNumber);
        }
        if (e.target === $('age')) {
          solve();
          interactive();
        }
      },
      { signal },
    );
    panel.addEventListener(
      'change',
      (e) => {
        if (wrap.hidden) return;
        if (e.target === $('baseline') || e.target === $('response')) {
          pulse.recalc();
          meter();
          return redraw();
        }
        if (e.target === $('seed')) {
          if (e.target.validity.valid) {
            seed = e.target.valueAsNumber;
            solve();
          } else e.target.value = String(seed);
        }
        if (e.target === $('origin') || e.target === $('model')) solve();
      },
      { signal },
    );
    return {
      show,
      hide,
      command,
      advance,
      place,
      get active() {
        return !wrap.hidden;
      },
    };
  }
  S.HomeNightView = Object.freeze({ markup, create, request });
})(globalThis);
