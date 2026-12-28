/* Group profiles. Treadmill belt force is phase-aligned separately.
 * Walkway markers, EMG and plates use the supplied event clock. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    R = S.GaitRig,
    F = S.GaitScene,
    D = S.Dynamics;
  const walkway = S.WalkwayMotion.speeds;
  const speeds = S.GaitData.speeds.concat(walkway);
  const pace = (t, g) => {
    if (g.condition === 'C3') return t('박자 보행', 'Paced');
    if (g.condition === 'C4') return t('보통', 'Comfortable');
    if (g.condition === 'C5') return t('빠르게', 'Fast');
    return t('트레드밀', 'Treadmill');
  };
  const referencePace = (group) =>
    walkway.find((g) => g.condition === (group.condition === 'C4' ? 'C5' : 'C4'));
  const speedLabel = (g) => (g.condition ? g.speed.toFixed(2) : String(g.speed));
  const components = ['force', 'anterior', 'lateral'];
  const directions = (t) => [t('수직', 'Vertical'), t('앞뒤', 'Fore–aft'), t('좌우', 'Lateral')];
  const muscleRow = (s, i) => (s.group.condition ? i : 2 * i + s.side);
  const meanSpeed = (t, g) =>
    g.condition
      ? t(
          `보행로 · ${pace(t, g)} · 평균 ${speedLabel(g)} km/h`,
          `Walkway · ${pace(t, g)} · mean ${speedLabel(g)} km/h`,
        )
      : t(`트레드밀 · ${g.speed} km/h`, `Treadmill · ${g.speed} km/h`);
  const clip = (x, l, h) => Math.max(l, Math.min(h, x));
  const f = (x, n = 1) =>
    Number(x)
      .toFixed(n)
      .replace(/^-0\.0$/, '0.0')
      .replace('-', '−');
  const button = (id, content, title = '', args = '') =>
    `<button type="button" data-gt="${id}" ${title ? `title="${title}" aria-label="${title}"` : ''} ${args}>${content}</button>`;
  const tool = (id, symbol, title) => button(id, V.icon(symbol, 16), title);
  const group = (key, labels) => labels.map((name, i) => button(key + i, name)).join('');
  const sideNames = (t) => [t('오른쪽', 'Right'), t('왼쪽', 'Left')];
  const muscles = (t, g) =>
    g.condition
      ? [
          t('전경골근', 'Tibialis anterior'),
          t('가자미근', 'Soleus'),
          t('비복근 내측두', 'Medial gastrocnemius'),
          t('내측광근', 'Vastus medialis'),
          t('대퇴직근', 'Rectus femoris'),
          t('반건양근', 'Semitendinosus'),
          t('대둔근', 'Gluteus maximus'),
          t('중둔근', 'Gluteus medius'),
        ]
      : [
          t('전경골근', 'Tibialis anterior'),
          t('외측광근', 'Vastus lateralis'),
          t('대퇴직근', 'Rectus femoris'),
          t('비복근 내측두', 'Medial gastrocnemius'),
          t('반건양근', 'Semitendinosus'),
          t('비복근 외측두', 'Lateral gastrocnemius'),
        ];
  const joints = (t) => [
    t('고관절 굽힘', 'Hip flexion'),
    t('무릎 굽힘', 'Knee flexion'),
    t('발목 발등굽힘', 'Ankle dorsiflexion'),
  ];
  const mods = (t) => [
    t('근전도', 'EMG'),
    t('표면', 'Surface'),
    t('근육', 'Muscle'),
    t('골격', 'Bones'),
    t('투시', 'X-ray'),
  ];
  const tabs = (t) => [
    t('근전도', 'EMG'),
    t('관절각', 'Angles'),
    t('지면반력', 'Ground force'),
    t('검증', 'Checks'),
  ];
  const controls = (t) =>
    [
      [t('앞', 'Front'), 'front'],
      [t('옆', 'Side'), 'side'],
      [t('뒤', 'Back'), 'back'],
      [t('하체', 'Legs'), 'legs'],
    ]
      .map(([name, k]) => button(k, name))
      .join('');
  function markup({ t }) {
    return `<section id="w-gait">
    <div class="gt-top">
      <div class="gt-speeds">
       <div class="gt-cohort"><small>${t('트레드밀', 'Treadmill')}</small>
        <div class="gt-switch">${S.GaitData.speeds.map((g, i) => button('speed' + i, speedLabel(g), meanSpeed(t, g))).join('')}</div>
       </div>
       <div class="gt-cohort"><small>${t('보행로 평균', 'Walkway mean')}</small>
        <div class="gt-switch">${[...walkway]
          .sort((a, b) => a.speed - b.speed)
          .map((g) => button('speed' + speeds.indexOf(g), speedLabel(g), meanSpeed(t, g)))
          .join('')}</div>
       </div><span>km/h</span>
      </div>
      <div id="gt-cadence"></div>
      <div class="gt-switch gt-layers">${group('mode', mods(t))}</div>
    </div>
    <div class="gt-stage">
     <canvas id="gt-belt" aria-hidden="true"></canvas>
     <div id="gt-model" role="img" tabindex="0" aria-label="${t('보행 중인 기준 인체. 드래그 또는 화살표로 회전, 더하기와 빼기로 확대·축소, 0으로 복원합니다. 신호를 표시한 근육을 선택할 수 있습니다.', 'Walking reference body. Drag or use arrows to rotate. Plus and minus zoom. Press 0 to reset. Select a coloured muscle to follow its signal.')}"></div>
     <canvas id="gt-guide" aria-hidden="true"></canvas>
     <div class="gt-clock">
       <span id="gt-mode"></span><b id="gt-percent"></b>
       <div class="gt-steps"><span id="gt-right"></span><span id="gt-left"></span></div>
     </div>
     <div class="gt-tools">
      ${tool('home', 'reset', t('전신 보기', 'Full body'))}${tool('in', 'add', t('확대', 'Zoom in'))}${tool('out', 'remove', t('축소', 'Zoom out'))}
      ${tool('guide', 'tag', t('표시선', 'Guides'))}
     </div>
     <div class="gt-bottom">
       <div class="gt-switch gt-views">${controls(t)}</div>
       <label class="gt-opacity">${V.icon('group', 14)}<input type="range" min="0" max="100" id="gt-opacity" value="100" aria-label="${t('선택한 레이어 불투명도', 'Layer opacity')}"><span id="gt-opacity-label"></span></label>
     </div>
    </div>
    <div class="gt-player">
      <div class="gt-player-line">
        <div>${tool('prev', 'back', t('1% 뒤로', 'Back 1%'))}${tool('play', 'play', t('재생', 'Play'))}${tool('next', 'forward', t('1% 앞으로', 'Forward 1%'))}</div>
        <span id="gt-time"></span>
        <div class="gt-switch">${group('rate', ['¼×', '½×', '1×'])}</div>
      </div>
      <div class="gt-track">
       <div class="gt-parts" aria-hidden="true"></div>
       <input id="gt-phase" type="range" min="0" max="100" step=".1" value="3" aria-label="${t('오른발 착지부터 다음 착지까지의 비율', 'Percentage of the right stride')}">
      </div>
      <div id="gt-phases"></div>
    </div>
    <div class="gt-read">
      <div class="gt-switch gt-tabs">${group('tab', tabs(t))}</div>
      <div class="gt-scroll">
        <div id="gt-mismatch" hidden></div>
        <div id="gt-data">
         <div id="gt-axes" class="gt-switch" hidden>${group('axis', directions(t))}</div>
         <div class="gt-title">
          <div><div class="gt-kicker" id="gt-count"></div><h3 id="gt-title"></h3></div>
          <span id="gt-unilateral" hidden>${t('오른쪽만 측정', 'Right only')}</span>
          <div class="gt-switch gt-sides">${group('limb', sideNames(t))}</div>
         </div>
         <div class="gt-values">
          <span><b id="gt-number"></b> <small id="gt-unit"></small></span>
          <span id="gt-range"></span>
         </div>
         <div class="gt-independent">${t('힘판은 동작과 별도 주기로 정렬했습니다.', 'Force uses a separately aligned stride.')}</div>
         <div id="gt-plot" role="img"></div>
         <div id="gt-key"></div>
         <div id="gt-choices"></div>
         <div id="gt-details"></div>
        </div>
        <div id="gt-proof" hidden></div>
      </div>
      <div class="gt-replay">
        <div id="gt-again"></div>
        ${V.btn('gait-replay', t('내 조건으로 5분 걷기', 'Simulate a 5-min walk'), V.icon('walk', 17) + t('5분 걷기', 'Walk 5 min') + V.icon('right', 13), 'w-primary')}
      </div>
    </div>
   </section>`;
  }

  const track = (s, g = s.group, side = s.side) => {
    const { emg, motion, belt } = g;
    const spec = [
      [emg, emg.amplitude, g.condition ? s.muscle : 2 * s.muscle + side],
      [motion, motion.angles, 3 * side + s.joint],
      [belt, belt[components[s.axis]], side],
    ][s.tab];
    if (!spec) return null;
    const [data, band, index] = spec;
    return { v: band.center[index], low: band.q1[index], high: band.q3[index], n: data.n, strides: data.strides };
  };
  const nth = (arr, i) => arr[i % 100];
  const trace = (values, x, y, reverse = false) =>
    Array.from({ length: 101 }, (_, i) => {
      const j = reverse ? 100 - i : i;
      return x(j).toFixed(2) + ',' + y(nth(values, j)).toFixed(2);
    }).join(' ');
  const plotWidth = 388,
    start = 33,
    end = 378,
    top = 10,
    bottom = 130;
  const X = (n) => start + (n * (end - start)) / 100;
  function chart(node, s, t) {
    const { low, high, v } = s.series;
    const other = s.comparePace ? track(s, referencePace(s.group), 0).v : track(s, s.group, 1 - s.side).v;
    const min = Math.min(0, ...low, ...v, ...other),
      max = Math.max(...high, ...v, ...other);
    const step = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50].find((n) => (max - min) / n <= 4.9) || 60;
    const hi = Math.ceil(max / step) * step,
      lo = min >= 0 ? 0 : min > -step / 4 ? -step / 4 : Math.floor(min / step) * step;
    const y = (n) => bottom - ((bottom - top) * (n - lo)) / (hi - lo);
    const axis = (x1, y1, x2, y2, line) => `<path d="M${x1},${y1}L${x2},${y2}" stroke="${line}" fill="none"/>`;
    const accent = F.hues[s.side],
      alt = F.hues[1 - s.side];
    const tick = (x, y, text, align) =>
      `<text x="${x}" y="${y}" font-size="11" fill="#9eb6c8" text-anchor="${align}">${text}</text>`;
    const timing = s.tab === 2 && !s.group.condition ? s.group.belt : s.group.motion;
    let marks = `<rect x="${start}" y="${top}" width="${X(timing.stance) - start}" height="${bottom - top}" fill="#304858" opacity=".2"/>`;
    for (let m = hi; m >= lo; m -= step) {
      marks += axis(start, y(m), end, y(m), m ? '#233848' : '#435867') + tick(start - 6, y(m) + 3, f(m, 0), 'end');
    }
    for (const m of [0, 25, 50, 75, 100]) {
      marks +=
        axis(X(m), top, X(m), bottom, '#243949') +
        tick(X(m), 147, m + (m === 100 ? '%' : ''), m === 100 ? 'end' : 'middle');
    }
    node.innerHTML = `<svg viewBox="0 0 ${plotWidth} 154" preserveAspectRatio="none" aria-hidden="true">
     <defs><linearGradient id="gt-fill" x1="0" x2="0" y1="0" y2="1">
       <stop offset="0%" stop-color="${accent}" stop-opacity=".34"/>
       <stop offset="100%" stop-color="${accent}" stop-opacity=".07"/>
     </linearGradient></defs>
     ${marks}
     <polygon points="${trace(high, X, y)} ${trace(low, X, y, true)}" fill="url(#gt-fill)"/>
     <polyline points="${trace(other, X, y)}" fill="none" stroke="${alt}" stroke-width="1.55" stroke-dasharray="4 3" opacity=".74"/>
     <polyline points="${trace(v, X, y)}" fill="none" stroke="${accent}" stroke-width="2.25" stroke-linejoin="round"/>
     <g id="gt-line"><path d="M0,3V${bottom + 2}" stroke="#d2e6ee" stroke-width="1.25"/>
       <circle r="3.2" fill="${alt}" stroke="#0a161f" stroke-width="1.5"/>
       <circle r="4.25" fill="${accent}" stroke="#081621" stroke-width="2"/>
     </g>
    </svg>`;
    const cursor = node.querySelector('#gt-line');
    const [a, b] = cursor.querySelectorAll('circle');
    node.setAttribute(
      'aria-label',
      t(
        `${s.caption}의 오른발 기준 주기별 변화. 그래프를 누르거나 재생 막대를 움직여 시점을 바꿉니다.`,
        `${s.caption} across one right stride. Tap the chart or scrub with the playback slider.`,
      ),
    );
    return (phase) => {
      cursor.setAttribute('transform', `translate(${X(phase)} 0)`);
      a.setAttribute('cy', y(R.at(other, phase)));
      b.setAttribute('cy', y(R.at(v, phase)));
    };
  }
  function spark(v, base, ceiling) {
    const y = (n) => 17 - (14 * (n - base)) / (ceiling - base);
    return `<svg viewBox="0 0 77 20" aria-hidden="true">
     <polyline points="${trace(v, (p) => 2 + 0.73 * p, y)}" fill="none" stroke="currentColor" stroke-width="1.2"/>
     <circle r="2.1" fill="currentColor"/>
   </svg>`;
  }
  function selectors(s, t) {
    if (s.tab === 2) {
      return `<div class="gt-both">${sideNames(t)
        .map((name, i) =>
          button(
            'foot' + i,
            `<span>${name}</span><strong></strong><span class="gt-bar" style="--tone:${F.hues[i]}"><i></i></span>`,
          ),
        )
        .join('')}</div>`;
    }
    const labels = s.tab === 0 ? muscles(t, s.group) : joints(t);
    const base = s.tab === 0 ? s.group.emg.amplitude : s.group.motion.angles;
    return labels
      .map((name, i) => {
        const v = base.center[s.tab === 0 ? muscleRow(s, i) : i + 3 * s.side];
        const lo = Math.min(0, ...v),
          hi = Math.max(s.tab === 0 ? 100 : 1, ...v);
        const active = (s.tab === 0 ? s.muscle : s.joint) === i;
        return button(
          'trace' + i,
          `<i></i><span>${name}</span>${spark(v, lo, hi)}<b></b>`,
          '',
          `aria-pressed="${active}"`,
        );
      })
      .join('');
  }
  function updateRows(holder, s) {
    const buttons = [...holder.querySelectorAll('button')];
    if (s.tab === 2)
      return (p) => {
        for (const [i, btn] of buttons.entries()) {
          const n = R.at(s.group.belt[components[s.axis]].center[i], p);
          btn.querySelector('strong').textContent = f(n) + '%';
          const bar = btn.querySelector('i');
          const extent = clip((100 * n) / [120, 60, 16][s.axis], s.axis ? -50 : 0, s.axis ? 50 : 100);
          bar.style.width = Math.abs(extent) + '%';
          bar.style.marginLeft = (s.axis ? 50 + Math.min(0, extent) : 0) + '%';
        }
      };
    const base = s.tab === 0 ? s.group.emg.amplitude : s.group.motion.angles;
    const render = buttons.map((b, i) => {
      const label = b.querySelector('b'),
        marker = b.querySelector('circle');
      const v = base.center[s.tab === 0 ? muscleRow(s, i) : i + 3 * s.side];
      const lo = Math.min(0, ...v),
        hi = Math.max(s.tab === 0 ? 100 : 1, ...v);
      return (p) => {
        const n = R.at(v, p);
        label.textContent = f(n, 0) + (s.tab === 0 ? '%' : '°');
        b.style.setProperty('--tone', s.tab === 0 ? F.rateColor(n / 100) : F.hues[s.side]);
        marker.setAttribute('cx', 2 + 0.73 * p);
        marker.setAttribute('cy', 17 - (14 * (n - lo)) / (hi - lo));
      };
    });
    return (p) => render.forEach((fn) => fn(p));
  }

  const line = (a, b) => `<div class="gt-pair"><span>${a}</span><b>${b}</b></div>`;
  function walkwayNote(s, t) {
    const g = s.group;
    const study = `<p class="gt-source">Schreiber &amp; Moissenet (2019) · Figshare v8 · CC BY 4.0<br>10.6084/m9.figshare.7734767.v8</p>`;
    if (s.tab === 0) {
      const peak = g.emg.peak[s.index],
        delta = g.emg.sensitivity[s.index];
      return `<div class="gt-scale"><span>0</span><i></i><span>100%</span><span>${t('회색은 신호 없음', 'Grey · unmeasured')}</span></div>
        <p>${t('오른쪽 근육 8곳에서만 측정했습니다. 실선과 점선은 서로 다른 속도에서 같은 근육의 신호가 커지는 시점을 보여 줍니다. 두 집단의 참여자는 일부 겹칩니다.', 'Eight right-side channels. Solid and dashed curves compare the timing of the same muscle at two paces. Participant groups overlap.')}</p>
        ${line(t('평균 절대 전압의 중앙값', 'Median mean absolute voltage'), '<span id="gt-mav"></span> µV')}
        ${line(t('분석 구간을 바꾼 최대점 이동', 'Peak shift across window lengths'), delta + '%p')}
        <p>${t('1,500 Hz 근전도의 절대값을 50 ms 동안 평균했습니다. 주기마다 각 근육의 95백분위수가 100%입니다. 근력 비교에는 쓸 수 없습니다.', 'Mean absolute voltage over 50 ms from 1,500 Hz EMG. Each muscle uses its own stride’s 95th percentile as 100%. Amplitudes cannot establish strength.')}</p>
        ${delta > 5 ? `<p class="gt-warning">${t('약 25 ms 또는 100 ms로 구간을 바꾸면 봉우리 위치가 달라집니다. 정확한 최대 시점을 단정하기 어렵습니다.', 'The peak shifts with windows of about 25 or 100 ms. Its exact timing is uncertain.')}</p>` : ''}
        ${button('peak', V.icon('targets', 14) + t(`봉우리로 이동 · ${peak}%`, `Go to peak · ${peak}%`))}${study}`;
    }
    if (s.tab === 1)
      return `${line(t('주기 중 평균각 범위', 'Range of the mean angle'), `${f(Math.min(...s.series.v))}° – ${f(Math.max(...s.series.v))}°`)}
      <p>${t('초당 100회 측정한 표지를 옆면에 투영하고 각 참가자가 서 있을 때의 각도를 뺐습니다. 음수는 폄 또는 발바닥 쪽 굽힘입니다.', 'Sagittal marker angles at 100 Hz relative to each person standing. Negative values indicate extension or ankle plantar flexion.')}</p>
      <p>${t('점선은 기준 몸의 발목 궤적입니다. 3D 자세는 다리 길이와 바닥 접촉에 맞춰 조정했고 발가락 각도는 추정했습니다. 그래프는 조정 전 관측값입니다.', 'The dotted path follows the rendered ankle. The pose fits leg length and ground contact and estimates toe bend. The graph uses the original marker profiles.')}</p>${study}`;
    const v = s.series.v;
    const signs = [
      t('위쪽을 양수로 표시합니다.', 'Upward is positive.'),
      t('제동은 음수, 추진은 양수입니다.', 'Braking is negative and propulsion is positive.'),
      t(
        '걷는 사람의 왼쪽이 양수, 오른쪽이 음수입니다.',
        "Positive points to the walker's left. Negative points right.",
      ),
    ];
    return `<p>${signs[s.axis]} ${t('화살표는 세 방향 힘의 합입니다. 시작점은 발의 접촉 위치를 이용한 근사치입니다.', 'Arrows show the three-axis resultant. Their origins approximate foot contact.')}</p>
      ${line(t('한 주기 중 최솟값 · 최댓값', 'Minimum and maximum'), `${f(Math.min(...v))} · ${f(Math.max(...v))}%`)}
      <div class="gt-extrema">${s.axis ? button('valley', V.icon('targets', 14) + t('최솟값', 'Minimum')) : ''}${button('crest', V.icon('targets', 14) + t('최댓값', 'Maximum'))}</div>
      <p>${t('양발이 서로 다른 힘판에 닿은 주기만 포함했습니다. 1,500 Hz로 측정한 힘을 체중으로 나누고 오른발 착지를 기준으로 정렬했습니다. 동작, 근전도와 표본 수가 다릅니다.', 'Only strides on two distinct plates. Forces sampled at 1,500 Hz were divided by body weight and aligned to right contact. Motion and EMG use a larger sample.')}</p>
      <p>${t('집단 평균으로 개인의 관절 하중이나 압력중심을 구할 수 없습니다.', 'Group averages cannot identify joint loads or a personal centre of pressure.')}</p>${study}`;
  }

  function signalNote(s, t) {
    if (s.group.condition) return walkwayNote(s, t);
    const g = s.group;
    if (s.tab === 0) {
      const shift = g.emg.sensitivity[s.channel];
      const peak = g.emg.peak[s.channel];
      return `<div class="gt-scale"><span>0</span><i></i><span>100%</span><span>${t('회색은 신호 없음', 'Grey · unmeasured')}</span></div>
       <p>${t('근육마다 해당 실험의 전압 95백분위수를 100%로 둡니다. 근력이나 근육 간 크기를 비교할 수 없습니다.', 'Each channel uses its own trial’s 95th percentile voltage as 100%. Values cannot compare strength or magnitude across muscles.')}</p>
       ${line(t('평균 절대 전압의 중앙값', 'Median mean absolute voltage'), '<span id="gt-mav"></span> µV')}
       ${line(t('기록 시각을 ±31 ms 옮긴 최대점 변화', 'Peak shift with a ±31 ms timing offset'), shift + '%p')}
       ${shift > 5 ? `<p class="gt-warning">${t('비슷한 봉우리가 두 곳입니다. 이 속도에서 왼쪽 전경골근의 최대 시점은 불확실합니다.', 'Two peaks compete. Left tibialis anterior peak timing is uncertain at this speed.')}</p>` : ''}
       <p>${t('동작과 근전도는 함께 기록을 시작했지만 장치 지연은 알 수 없습니다. 약 62 ms마다 기록한 신호를 보간했습니다.', 'EMG and movement shared a start trigger. Device lag is unknown. Samples about 62 ms apart are interpolated.')}</p>
       ${button('peak', V.icon('targets', 14) + t(`봉우리로 이동 · ${peak}%`, `Go to peak · ${peak}%`))}`;
    }
    if (s.tab === 1) {
      return `${line(t('한 주기 중 평균각 범위', 'Range of the mean angle'), `${f(Math.min(...s.series.v))}° – ${f(Math.max(...s.series.v))}°`)}
       <p>${t('60 Hz 관성 센서에서 산출한 관절각입니다. 음수는 고관절·무릎 폄이나 발바닥 쪽 굽힘을 뜻합니다.', 'Joint angles derived from 60 Hz inertial recordings. Negative values indicate extension or ankle plantar flexion.')}</p>
       <p>${t('점선은 3D 발목 궤적입니다. 평균 관절각과 별도로 분절 기울기를 기준 몸에 맞추고 발이 지면에 닿도록 보정했습니다.', 'The dotted path follows the rendered ankle. The pose uses segment inclinations adapted to the reference body and adjusted for floor contact.')}</p>`;
    }
    const { belt } = g;
    return `<p class="gt-warning">${t('힘판은 별도로 시작했습니다. 그래프는 오른발 수직력이 올라온 시점에 맞춘 별도 주기입니다. 3D 동작과 같은 비율에서 비교하며 신호 사이의 시간차는 알 수 없습니다.', 'The force belts started separately. The graph has its own right-contact origin. It shares a stride percentage with the pose. Signal delays cannot be inferred.')}</p>
     ${line(t('힘판의 분당 걸음 수', 'Force belt cadence'), f(belt.cadence, 2))}
     ${line(t('오른발 지지기', 'Right stance'), f(belt.stance, 2) + '%')}
     <p>${t('1,000 Hz로 측정한 수직력을 참가자 체중으로 나눈 값입니다. 작은 음수는 필터의 영향입니다. 이 값으로 관절 하중이나 근력을 추정할 수 없습니다.', 'Vertical force sampled at 1,000 Hz and divided by body weight. Filtering can produce small negatives. The data cannot establish joint loading or muscle force.')}</p>`;
  }
  function walkwayChecks(s, t) {
    const { motion, belt, emg } = s.group;
    const paced = s.group.condition === 'C3';
    const { right: r, timing: m } = S.Walkway.checks[paced ? 'C3' : 'natural'];
    const err = (d, u) => `${f(d.reference, 2)} → ${f(d.mae, 2)} ${u}`;
    const size = (d) => t(`${d.n}명 · ${d.strides}주기`, `${d.n} people · ${d.strides} strides`);
    return `<h3>${t('트레드밀 보정을 보행로에 적용하면', 'Does the treadmill correction transfer?')}</h3>
      <p>${paced ? t('50명이 메트로놈에 맞춰 0.8~1.2 m/s로 걷는 조건입니다. 이 조건의 힘판 기록으로 시점 보정을 확인했습니다.', '50 adults walked to a metronome at a target of 0.8–1.2 m/s. We tested the timing correction against the plates in this condition.') : t('평지 10m를 자신의 속도로 걸은 성인 50명의 자료입니다. 다른 연구에서 정한 보행 시점 보정을 힘판과 대조했습니다.', '50 adults chose their pace on a level 10 m walkway. We checked a timing correction from another study against the force plates.')}</p>
      <h4>${t('평균 절대오차 · 보정 전 → 후', 'Mean absolute error · before → after')}</h4>
      <div class="gt-check">
      ${line(t(`착지 · ${m.onPlate.count}회`, `Contact · ${m.onPlate.count} passes`), err(m.onPlate, 'ms'))}
      ${line(t(`발 떼기 · ${m.offPlate.count}회`, `Toe-off · ${m.offPlate.count} passes`), err(m.offPlate, 'ms'))}
      </div>
      <p class="gt-warning">${t('발을 떼는 시점의 오차가 커졌습니다. 보행로에서는 원자료의 착지와 발 떼기 시점을 유지했습니다.', 'Toe-off error increased. The walkway view keeps the event times supplied by the study.')}</p>
      <p>${t('연구팀 표시와 힘판 시점이 30 ms 이내인 기록을 비교했습니다. 연속 지지와 양발이 모두 확인되는 조건을 더해 3D 힘 화살표를 그렸습니다.', 'The plate check requires event agreement within 30 ms. Arrows additionally require continuous loading and separate plates for both feet.')}</p>
      <h4>${t('분당 걸음 수 · 속도만 사용 → 키 반영', 'Steps/min · speed only → with height')}</h4>
      ${line(t(`${r.n}명 · ${r.count}주기`, `${r.n} adults · ${r.count} strides`), err(r, t('걸음/분', 'steps/min')))}
      ${line(t('키 반영 후 편향', 'Bias with height'), f(r.bias, 2) + ' ' + t('걸음/분', 'steps/min'))}
      <p>${t('다른 연구에서 만든 평지식을 검증했습니다. 평균 오차는 줄었지만 실제보다 걸음 수가 적게 나오는 경향이 남았습니다.', 'The equation was developed on different participants. Error fell on average. It still tended to undercount steps.')}</p>
      <h4>${meanSpeed(t, s.group)}</h4>
      ${line(t('동작', 'Motion'), size(motion))}${line(t('오른쪽 근전도', 'Right EMG'), size(emg))}${line(t('양발 지면반력', 'Paired force'), size(belt))}
      ${line(t('왼발 착지 · 오른발 주기 기준', 'Left contact · right stride'), f(motion.leftOn, 2) + '%')}
      <p>${t('사람마다 먼저 평균이나 중앙값을 구했습니다. 이 자료로 개인의 보행 이상을 판정할 수 없습니다. 기준 인체의 보폭은 발과 바닥이 맞닿도록 조정했습니다.', 'Each person contributes one mean or median. These records cannot assess individual gait. Step length is adjusted for foot contact on the reference body.')}</p>
      <h4>${t('원자료와 재분석', 'Data and methods')}</h4>
      <p>Schreiber &amp; Moissenet (2019) · Scientific Data<br>10.1038/s41597-019-0124-4<br>Figshare 10.6084/m9.figshare.7734767.v8<br>CC BY 4.0 · tools/evidence/OVERGROUND.md</p>`;
  }

  function checks(s, t) {
    if (s.group.condition) return walkwayChecks(s, t);
    const check = S.GaitTiming,
      match = S.GaitData.comparison,
      { motion, emg, belt } = s.group;
    const cohorts = [
      ['young', t('젊은 성인', 'Younger')],
      ['older', t('고령 성인', 'Older')],
    ];
    const samples = (data) =>
      t(
        `${data.n}명 · ${data.strides.toLocaleString('en-US')}주기`,
        `${data.n} people · ${data.strides.toLocaleString('en-US')} strides`,
      );
    const errors = (item, unit) => `${f(item.reference, 2)} → ${f(item.mae, 2)} ${unit}`;
    return `<h3>${t('발이 닿는 시점을 어떻게 맞췄나요?', 'How was contact timed?')}</h3>
      <p>${t('브라질 트레드밀 실험의 12명, 723주기에서 발목과 앞발의 움직임을 지면반력과 대조했습니다. 착지 추정 시점을 한 주기의 2.65% 늦추고 발이 떨어지는 시점을 3.66% 앞당겼습니다.', 'We compared ankle and forefoot motion against force recordings for 723 strides in 12 walkers in Brazil. The correction delays initial contact by 2.65% of a stride and advances toe-off by 3.66%.')}</p>
      <h4>${t('별도 참가자의 평균 절대오차 · 보정 전 → 후', 'Held-out mean absolute error · before → after')}</h4>
      ${cohorts
        .map(([key, name]) => {
          const a = check[key];
          return `<div class="gt-check"><strong>${name}</strong> · ${samples(a)}
          ${line(t('착지', 'Initial contact'), errors(a.initial, 'ms'))}
          ${line(t('발 떼기', 'Toe-off'), errors(a.final, 'ms'))}
          ${line(t('지지기 비율', 'Stance fraction'), errors(a.stance, '%p'))}
          ${line(t('보정 후 착지 편향', 'Adjusted contact bias'), f(a.initial.bias, 2) + ' ms')}
        </div>`;
        })
        .join('')}
      <h4>${t('다른 장비에서 확인한 지지기 비율', 'Stance fraction on a second system')}</h4>
      <p>${t(`아랍에미리트 자료에서 ${match.n}명의 관성 센서와 힘판 기록 ${match.trials}쌍을 비교했습니다. ${match.improved}명의 오차가 줄었습니다.`, `In the UAE dataset, ${match.trials} paired inertial and belt trials covered ${match.n} people. Error fell in ${match.improved}.`)}</p>
      ${line(t('평균 절대오차', 'Mean absolute error'), errors(match, '%p'))}
      ${line(t('오차 변화의 95% 구간', '95% interval for error change'), match.ci.map((n) => f(n, 2)).join(' – ') + ' %p')}
      <p>${t('참가자 단위로 1만 회 재표집한 탐색적 결과입니다. 장치 시작 시점이 달라서 한 발씩 시각을 대조할 수는 없습니다.', 'Exploratory interval from 10,000 participant resamples. Different device starts prevent a check of individual contact times.')}</p>
      <h4>${t('표시 중인 자료', 'Recordings shown')} · ${s.group.speed} km/h</h4>
      ${line(t('동작', 'Motion'), samples(motion))}${line(t('근전도', 'EMG'), samples(emg))}${line(t('수직력', 'Force'), samples(belt))}
      <p>${t('각 사람의 여러 걸음을 먼저 요약했습니다. 3D는 기준 몸에 옮긴 동작이며 왼발의 착지는 반 주기 뒤로 가정합니다. 왼쪽 실측 곡선의 시점은 그대로 유지합니다. 개인의 보행을 평가할 수 없습니다.', 'Profiles summarise strides first within each person. The reference pose places left contact half a stride later. The measured left curves keep their timing. These data cannot assess individual gait.')}</p>
      <h4>${t('원자료와 재분석', 'Sources and reanalysis')}</h4>
      <p>Fukuchi, Fukuchi &amp; Duarte (2018) · Figshare v6<br>10.6084/m9.figshare.5722711.v6<br>Katmah et al. (2026) · PhysioNet 1.0.0<br>10.13026/r0ea-7161</p>
      <p>CC BY 4.0 · ${t('시점 보정과 집단별 요약은 이 프로젝트에서 계산했습니다.', 'Timing corrections and group summaries computed in this project.')} tools/evidence/GAIT.md</p>`;
  }

  function records(g) {
    const rows = [
      [
        'km_h',
        'right_stride_percent',
        'phase_origin',
        'side',
        'series',
        'unit',
        'summary',
        'centre',
        'p25',
        'p75',
        'median_mav_uV',
        'participants',
        'strides',
        'source',
        'license',
        'derivation',
      ],
    ];
    const names = g.condition
      ? [
          'tibialis_anterior',
          'soleus',
          'gastrocnemius_medial',
          'vastus_medialis',
          'rectus_femoris',
          'semitendinosus',
          'gluteus_maximus',
          'gluteus_medius',
        ]
      : [
          'tibialis_anterior',
          'vastus_lateralis',
          'rectus_femoris',
          'gastrocnemius_medial',
          'semitendinosus',
          'gastrocnemius_lateral',
        ];
    const angle = ['hip_flexion', 'knee_flexion', 'ankle_dorsiflexion'];
    function add(set, band, j, label, side, unit) {
      const emg = set === g.emg;
      for (let p = 0; p < 100; p++) {
        rows.push([
          g.speed,
          p,
          g.condition ? 'annotated_right_contact' : set === g.belt ? 'belt_contact' : 'adjusted_imu_contact',
          side ? 'L' : 'R',
          label,
          unit,
          emg ? 'median' : 'mean',
          band.center[j][p],
          band.q1[j][p],
          band.q3[j][p],
          emg ? set.mav[j][p] : '',
          set.n,
          set.strides,
          g.condition
            ? 'Schreiber & Moissenet 2019 DOI 10.6084/m9.figshare.7734767.v8'
            : 'Katmah et al 2026 DOI 10.13026/r0ea-7161',
          'CC BY 4.0',
          g.condition ? 'Human World Model walkway_motion.py ' + g.condition : 'Human World Model gait_cycle.py',
        ]);
      }
    }
    for (const side of [0, 1]) {
      if (!g.condition)
        names.forEach((name, i) => add(g.emg, g.emg.amplitude, 2 * i + side, name, side, 'pct_channel_p95'));
      else if (!side) names.forEach((name, i) => add(g.emg, g.emg.amplitude, i, name, 0, 'pct_channel_p95'));
      angle.forEach((name, i) => add(g.motion, g.motion.angles, 3 * side + i, name, side, 'degree'));
      add(g.belt, g.belt.force, side, 'vertical_grf', side, 'pct_body_weight');
      if (g.condition) {
        add(g.belt, g.belt.anterior, side, 'forward_positive_grf', side, 'pct_body_weight');
        add(g.belt, g.belt.lateral, side, 'leftward_positive_grf', side, 'pct_body_weight');
      }
    }
    return new Blob([rows.map((r) => r.join(',')).join('\r\n'), '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  const exportLink = (t) =>
    V.btn(
      'gait-export',
      t('현재 속도 집단 통계 CSV', 'Group curves for this speed as CSV'),
      V.icon('cloud', 14) + t('집단 곡선 CSV', 'Group curves CSV'),
      'w-inline gt-export',
    );

  function create(dialog, { t }, body, arg) {
    const el = dialog.querySelector('#w-gait');
    const $ = (id) => el.querySelector('#gt-' + id);
    const abort = new AbortController(),
      signal = abort.signal;
    const on = (n, k, fn) => n.addEventListener(k, fn, { signal });
    const ui = (id) => el.querySelector(`[data-gt="${id}"]`);
    const pressed = (prefix, i, n) => {
      for (let k = 0; k < n; k++) ui(prefix + k).setAttribute('aria-pressed', String(k === i));
    };
    const walk =
      body.events.find(
        (e) => e.kind === 'walk' && !e.grade && body.minute >= e.at && body.minute <= e.at + e.duration,
      ) || body.events.find((e) => e.kind === 'walk' && !e.grade);
    const firstTab = arg?.tab ?? 0;
    const chosen = arg?.speed ?? (arg?.pace ? null : walk?.amount);
    // Never interpolate recordings or synthesize an unobserved side.
    const candidates = speeds.filter((g) => {
      if (arg?.source === 'belt' && g.condition) return false;
      if (arg?.source === 'walkway' && !g.condition) return false;
      if (arg?.pace && arg.pace !== g.condition) return false;
      return !(g.condition && firstTab === 0 && arg?.side === 1);
    });
    const initial =
      chosen == null
        ? candidates.includes(speeds[2])
          ? speeds[2]
          : candidates[0]
        : candidates.reduce((a, b) => (Math.abs(a.speed - chosen) <= Math.abs(b.speed - chosen) ? a : b));
    const muscleIndex = (g, key) => {
      if (g.condition) {
        const found = g.emg.sites.indexOf(key);
        return found < 0 ? 3 : found;
      }
      const found = R.parts.indexOf(key);
      return found < 0 ? 1 : found >> 1;
    };
    const initialKey = arg?.site || R.parts[2 * (arg?.muscle ?? 1)];
    const targetSpeed = (g) => Math.round(g.speed * 10) / 10;
    const s = {
      group: initial,
      phase: arg?.phase ?? 3,
      mode: [0, 3, 4][firstTab],
      guide: true,
      side: arg?.side ?? 0,
      muscle: muscleIndex(initial, initialKey),
      joint: arg?.joint ?? 1,
      axis: arg?.axis ?? 0,
      tab: firstTab,
      get index() {
        return muscleRow(this, this.muscle);
      },
      get channel() {
        return this.group.condition ? R.sites.indexOf(this.group.emg.sites[this.muscle]) : this.index;
      },
      get comparePace() {
        return this.tab === 0 && !!this.group.condition;
      },
      opacity: 1,
      rate: 1,
      play: false,
    };
    const duration = () => 120 / s.group.motion.cadence;
    let moveRows,
      moveCursor,
      readVoltage,
      frame = 0,
      timer = 0,
      last = 0,
      coarse = false;
    const scene = F.create(
      el,
      s,
      request,
      (index) => {
        const side = s.group.condition ? 0 : index % 2;
        const muscle = s.group.condition ? index : index >> 1;
        Object.assign(s, { side, muscle, tab: 0, guide: true, mode: 0, opacity: 1 });
        panel();
      },
      signal,
    );
    const live = {
      percent: $('percent'),
      time: $('time'),
      input: $('phase'),
      right: $('right'),
      left: $('left'),
      range: $('range'),
      number: $('number'),
    };
    function paint() {
      const p = s.phase,
        current = p === 100 ? 0 : p;
      live.percent.textContent = f(p) + '%';
      live.time.textContent = f((duration() * p) / 100, 2) + ' / ' + f(duration(), 2) + ' s';
      live.input.value = p;
      const stance = s.group.motion.stance;
      const right = current < stance,
        left = R.loop(current - (s.group.motion.leftOn ?? 50)) < (s.group.motion.leftStance ?? stance);
      for (const [n, support] of [
        [live.right, right],
        [live.left, left],
      ]) {
        if (n.dataset.on !== String(support)) n.dataset.on = support;
      }
      if (s.tab !== 3) {
        const a = R.at(s.series.low, p),
          b = R.at(s.series.high, p);
        live.number.textContent = f(R.at(s.series.v, p));
        live.range.textContent = `${f(a)} – ${f(b)}`;
        if (readVoltage) readVoltage.textContent = f(R.at(s.group.emg.mav[s.index], p), 2);
        moveRows(p);
        moveCursor(p);
      }
      scene.draw(coarse || s.play);
    }
    function tick(now) {
      frame = 0;
      if (signal.aborted) return;
      if (s.play && last)
        s.phase = R.loop(
          s.phase + (Math.max(0, Math.min(now - last, 180)) * [0.25, 0.5, 1][s.rate]) / (duration() * 10),
        );
      last = s.play ? now : 0;
      paint();
      if (s.play) frame = requestAnimationFrame(tick);
    }
    function request(moving = false) {
      if (signal.aborted) return;
      if (moving) {
        coarse = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          coarse = false;
          request();
        }, 155);
      }
      if (!frame) frame = requestAnimationFrame(tick);
    }
    function playback(playing) {
      s.play = playing;
      dialog.classList.toggle('gt-playing', playing);
      last = 0;
      const b = ui('play');
      const label = playing ? t('일시 정지', 'Pause') : t('재생', 'Play');
      b.innerHTML = V.icon(playing ? 'pause' : 'play', 17);
      b.setAttribute('title', label);
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', String(s.play));
      request();
    }
    function seek(phase, moving = false) {
      if (s.play) playback(false);
      s.phase = clip(phase, 0, 100);
      request(moving);
    }
    function material() {
      pressed('mode', s.mode, 5);
      $('opacity').value = s.opacity * 100;
      $('opacity-label').textContent = Math.round(s.opacity * 100) + '%';
      ui('guide').setAttribute('aria-pressed', s.guide);
      request();
    }
    function panel() {
      const { group: g, tab } = s,
        mu = tab === 0,
        grf = tab === 2;
      const { motion } = g;
      const og = !!g.condition;
      if (s.comparePace) s.side = 0;
      el.classList.toggle('gt-walkway', og);
      el.classList.toggle('gt-single', s.comparePace);
      el.classList.toggle('gt-signed', grf && !!s.axis);
      $('axes').hidden = !(grf && og);
      $('unilateral').hidden = !s.comparePace;
      el.querySelector('.gt-sides').hidden = s.comparePace;
      const mismatch = $('mismatch');
      mismatch.hidden = chosen == null || Math.abs(chosen - g.speed) < (og ? 0.005 : 0.001);
      if (!mismatch.hidden)
        mismatch.textContent =
          g.condition === 'C3'
            ? t(
                `입력은 시속 ${chosen}km입니다. 메트로놈에 맞춰 평균 시속 ${speedLabel(g)}km로 걸은 자료입니다.`,
                `Input ${chosen} km/h · metronome-paced walks averaged ${speedLabel(g)} km/h.`,
              )
            : og
              ? t(
                  `입력은 시속 ${chosen}km입니다. ${g.condition === 'C5' ? '빠르게' : '편한 속도로'} 걸은 집단의 평균 시속은 ${speedLabel(g)}km입니다.`,
                  `Input ${chosen} km/h · walkers chose their own pace, averaging ${speedLabel(g)} km/h.`,
                )
              : t(
                  `입력은 시속 ${chosen}km입니다. 이 실험실은 시속 ${g.speed}km에서 측정한 집단 자료를 보여줍니다.`,
                  `Input speed is ${chosen} km/h. The lab shows group data recorded at ${g.speed} km/h.`,
                );
      pressed('speed', speeds.indexOf(g), speeds.length);
      pressed('axis', s.axis, 3);
      pressed('limb', s.side, 2);
      pressed('tab', tab, 4);
      pressed('rate', s.rate, 3);
      $('cadence').innerHTML =
        `<b>${f(motion.cadence)}</b> ${t('걸음/분', 'steps/min')}<span> · ${f(duration(), 2)} ${t('초/주기', 's/stride')}</span>`;
      $('mode').textContent = og
        ? t(`${pace(t, g)} · 오른발 기준`, `${pace(t, g)} · R stride`)
        : t('트레드밀 · 오른발 기준', 'Treadmill · R stride');
      live.right.textContent = t('오른발 지지', 'R stance');
      live.left.textContent = t('왼발 지지', 'L stance');
      const pct = f(motion.stance);
      el.style.setProperty('--stance', pct + '%');
      el.style.setProperty('--tone', F.hues[s.side]);
      el.style.setProperty('--other', F.hues[1 - s.side]);
      $('phases').innerHTML =
        `<span>${t('오른발 지지', 'Right stance')} ${pct}%</span><span>${t('스윙', 'Swing')} ${f(100 - Number(pct))}%</span>`;
      const { cadence } = D.levelWalk(targetSpeed(g), body.person.height);
      $('again').innerHTML =
        `<b>${t('내 조건', 'My profile')} · ${f(cadence)} ${t('걸음/분', 'steps/min')}</b><small>${t(`일정을 ${targetSpeed(g)} km/h 걷기로 교체`, `Replace plan with a ${targetSpeed(g)} km/h walk`)}</small>`;
      $('proof').hidden = tab !== 3;
      $('data').hidden = tab === 3;
      if (tab === 3) {
        $('proof').innerHTML = checks(s, t) + exportLink(t);
      } else {
        s.series = track(s);
        s.caption = mu
          ? muscles(t, g)[s.muscle]
          : grf
            ? [
                t('수직 지면반력', 'Vertical ground force'),
                t('제동과 추진', 'Braking & propulsion'),
                t('좌우 지면반력', 'Lateral ground force'),
              ][s.axis]
            : joints(t)[s.joint];
        const n = s.series.n,
          strides = s.series.strides.toLocaleString('en-US');
        $('count').textContent = t(`실측 · ${n}명 · ${strides}주기`, `Study · ${n} people · ${strides} strides`);
        $('title').textContent = s.caption;
        $('unit').textContent = mu ? t('% · 채널 기준', '% of P95') : grf ? t('% · 체중', '% of weight') : '°';
        $('data').classList.toggle('gt-force', grf);
        const primary = s.comparePace
          ? t(`오른쪽 · ${speedLabel(g)} km/h`, `Right · ${speedLabel(g)} km/h`)
          : sideNames(t)[s.side];
        const secondary = s.comparePace ? speedLabel(referencePace(g)) + ' km/h' : sideNames(t)[1 - s.side];
        $('key').innerHTML = `<span>${mu ? t('중앙값', 'Median') : t('평균', 'Mean')} · ${primary}</span>
            <span>${secondary}</span><span>25–75%</span>`;
        $('choices').innerHTML = selectors(s, t);
        $('details').innerHTML = signalNote(s, t) + exportLink(t);
        readVoltage = $('mav');
        moveCursor = chart($('plot'), s, t);
        moveRows = updateRows($('choices'), s);
      }
      material();
      request();
    }
    on(el, 'click', (e) => {
      const btn = e.target.closest('[data-gt]');
      if (!btn) return;
      const cmd = btn.dataset.gt;
      const [, k, v] = /^([a-z]+)(\d*)$/.exec(cmd);
      const id = Number(v);
      switch (k) {
        case 'play':
          return playback(!s.play);
        case 'prev':
          return seek(s.phase < 1 ? s.phase + 99 : s.phase - 1);
        case 'next':
          return seek(s.phase > 99 ? s.phase - 99 : s.phase + 1);
        case 'peak':
          return seek(s.group.emg.peak[s.index]);
        case 'crest':
        case 'valley': {
          const q = s.series.v;
          return seek(q.indexOf(k === 'crest' ? Math.max(...q) : Math.min(...q)));
        }
        case 'axis':
          s.axis = id;
          s.guide = true;
          scene.adjust('vector');
          break;
        case 'rate':
          s.rate = id;
          return pressed('rate', s.rate, 3);
        case 'speed': {
          const key = s.group.condition ? s.group.emg.sites[s.muscle] : R.parts[2 * s.muscle];
          const prev = s.group;
          s.group = speeds[id];
          s.muscle = muscleIndex(s.group, key);
          if (!s.group.condition) s.axis = 0;
          if (s.comparePace) s.side = 0;
          if (s.tab === 0 && !!s.group.condition !== !!prev.condition) scene.adjust('face');
          if (s.tab === 2 && s.group.condition) scene.adjust('vector');
          break;
        }
        case 'guide':
          s.guide = !s.guide;
          return material();
        case 'mode':
          s.mode = id;
          s.opacity = 1;
          return material();
        case 'trace':
          if (s.tab === 0) {
            s.muscle = id;
            s.mode = 0;
            scene.adjust('face');
          } else s.joint = id;
          s.guide = true;
          break;
        case 'foot':
        case 'limb':
          s.side = id;
          scene.adjust('face');
          break;
        case 'tab':
          if (s.tab === id) return;
          s.tab = id;
          s.guide = true;
          if (id === 0) {
            s.mode = 0;
            s.opacity = 1;
            if (s.comparePace) s.side = 0;
            scene.adjust('face');
          }
          if (id === 1) {
            s.mode = 3;
            s.opacity = 1;
            scene.adjust('side');
          }
          if (id === 2) {
            s.mode = 4;
            s.opacity = 1;
            if (s.group.condition) scene.adjust('vector');
          }
          if (id === 3) playback(false);
          el.querySelector('.gt-scroll').scrollTop = 0;
          break;
        default:
          return scene.adjust(cmd);
      }
      panel();
      if (!btn.isConnected) ui(cmd)?.focus({ preventScroll: true });
    });
    on($('opacity'), 'input', (e) => {
      s.opacity = e.target.valueAsNumber / 100;
      material();
      request(true);
    });
    on(live.input, 'input', () => seek(live.input.valueAsNumber, true));
    const plot = $('plot');
    const scrub = (e) => {
      const box = plot.getBoundingClientRect();
      const x = (plotWidth * (e.clientX - box.left)) / box.width;
      seek((100 * (x - start)) / (end - start), true);
    };
    on(plot, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      plot.setPointerCapture(e.pointerId);
      scrub(e);
    });
    on(plot, 'pointermove', (e) => {
      if (plot.hasPointerCapture(e.pointerId)) scrub(e);
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden && s.play) playback(false);
    });
    on(dialog, 'keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('button,input')) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) playback(!s.play);
      }
    });
    if (firstTab === 2 && initial.condition) scene.adjust('vector');
    if (firstTab === 1) scene.adjust('side');
    const resize = new ResizeObserver(() => request(true));
    resize.observe($('model'));
    panel();
    playback(false);
    return {
      records: () => ({ blob: records(s.group), name: `gait-${s.group.speed}-kmh.csv` }),
      replay: () => ({
        events: [D.makeEvent('walk', 0, { amount: targetSpeed(s.group), duration: 5, grade: 0 })],
        pinned: null,
        signal: 'steps',
        trialMinute: 5,
      }),
      dispose() {
        abort.abort();
        resize.disconnect();
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        scene.dispose();
      },
    };
  }
  S.GaitLab = Object.freeze({ create, markup, records });
})(globalThis);
