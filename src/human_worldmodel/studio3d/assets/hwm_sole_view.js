/* Foot support is a camera and measurement overlay on the day clock.
 * Switching sides never changes the active physiological sample. */
(function (S) {
  'use strict';
  const M = S.SoleSupport,
    A = S.SoleGlyph,
    Lab = S.SolePredictView;
  const name = (t, side) => (side === 'L' ? t('왼발', 'Left foot') : t('오른발', 'Right foot'));
  const labels = (t) => ({
    vertical: t('수직력', 'Vertical'),
    propulsion: t('전후 힘', 'Forward'),
    inward: t('안팎 힘', 'Inward'),
    forward: t('앞쪽 위치', 'Position'),
    medial: t('안팎 위치', 'Medial'),
  });
  function switcher(t, btn, ic) {
    return btn(
      'sole',
      t('발바닥의 압력중심과 지면반력', 'Foot centre of pressure and ground reaction'),
      ic('targets', 15) + '<span>' + t('발 하중', 'Foot') + '</span>',
    );
  }
  function overlay(t, btn, ic) {
    return `<div id="wfs-scene" hidden>
    ${A.layer()}${S.SolePredictPlot.overlay()}
    <div id="wfs-tools">
    ${btn('foot-R', name(t, 'R'), t('오른발', 'Right'))}${btn('foot-L', name(t, 'L'), t('왼발', 'Left'))}
    ${btn('foot-top', t('위에서 보기 또는 옆에서 보기', 'Toggle top and side views'), ic('cube', 14) + '<span>' + t('위에서', 'Top') + '</span>')}
    ${btn('foot-bottom', t('발바닥 쪽 또는 옆에서 보기', 'Toggle plantar and side views'), t('발바닥', 'Sole'))}
    ${btn('foot-off', t('전신으로 돌아가기', 'Return to full body'), ic('close', 14))}
    </div>
    <aside id="wfs-force">
      <span>${t('수직력', 'Vertical')}</span><strong id="wfs-vertical"></strong><small id="wfs-scale"></small>
    </aside>
    <aside id="wfs-place">
      <span>${t('앞쪽 위치', 'Position')}</span><strong id="wfs-forward"></strong><small id="wfs-medial"></small>
    </aside>
    <aside id="wfp-in">
      <span>${t('평소 입력', 'Input')}</span><strong id="wfp-input-pos"></strong><small id="wfp-input-side"></small>
    </aside>
    <aside id="wfp-out">
      <span id="wfp-out-name"></span><strong id="wfp-output-pos"></strong><small id="wfp-output-side"></small>
    </aside>
    <div id="wfs-transport">
     <div><b id="wfs-progress"></b><small id="wfs-caption"></small></div>
     <div id="wfs-control">
      ${btn('load-10', t('지지기 10%', '10% of stance'), '10%')}
      <input id="wmv-foot" aria-label="${t('발이 바닥에 닿은 구간의 시점', 'Time through stance')}" type="range" min="10" max="90" step=".1">
      ${btn('load-90', t('지지기 90%', '90% of stance'), '90%')}
      ${btn('load-peak', t('표시 구간에서 수직력이 가장 클 때', 'Peak vertical force'), t('최대', 'Peak'))}
     </div>
    </div>
  </div>`;
  }
  function board(t, btn) {
    const tags = labels(t);
    return `<section id="wfs-board" hidden>
    <div class="wmv-row"><b id="wfs-name"></b><small id="wfs-ref"></small></div>
    ${Lab.tabs(t, btn)}
    <p id="wfs-gap"></p>
    <div id="wfs-details">
      ${Lab.markup(t, btn)}
      <div id="wfs-plate">
      <div id="wfs-map" aria-hidden="true"><canvas></canvas><svg viewBox="0 0 320 136"></svg></div>
      <div class="wmv-row"><small>${t('아래에서 본 참조 발', 'Reference sole from below')}</small><small id="wfs-count"></small></div>
      <div id="wfs-buttons">${['vertical', 'propulsion', 'inward', 'forward', 'medial'].map((k) => btn('load-axis-' + k, tags[k], `<small>${tags[k]}</small><b id="wfs-num-${k}"></b>`)).join('')}</div>
      <div id="wfs-plot">
       <svg viewBox="0 0 320 92" preserveAspectRatio="none" aria-hidden="true"></svg>
       <input id="wmv-load" aria-label="${t('발 하중의 곡선에서 시각 선택', 'Seek along the stance curve')}" type="range" min="10" max="90" step=".1">
      </div>
      <div class="wmv-row"><small id="wfs-unit"></small><small id="wfs-band"></small></div>
      <div id="wfs-jumps">${[10, 30, 50, 70, 90].map((v) => btn('load-step-' + v, t('지지기 ', 'Stance ') + v + '%', v + '%')).join('')}</div>
      <p>${t(
        '점은 바닥에서 힘이 모이는 위치입니다. 화살표는 바닥이 발을 미는 힘입니다. 주황색 길이 16cm가 체중만큼의 힘을 뜻합니다.',
        'The dot locates the resultant on the floor. The arrow points in the direction the floor pushes the foot. A 16 cm arrow represents one body weight on this model.',
      )}</p>
      <details><summary>${t('눈금과 힘판 자료 읽기', 'Scale and plate records')}</summary>
       <p>${t(
         '위와 아래에서 볼 때는 발목 위를 잘라 냅니다. 발바닥 보기에서 발가락은 오른쪽을 향합니다. 뒤꿈치를 0%, 첫째와 다섯째 발허리뼈 머리의 중간을 100%로 둡니다. 앞쪽 위치는 발가락으로 가면 100%를 넘습니다. 안팎 위치도 같은 거리로 나눕니다. 양수는 안쪽입니다.',
         'The top and sole views clip above the ankle. The sole view points the toes right. The scale runs from the heel (0%) to the midpoint between the first and fifth metatarsal heads (100%). A point toward the toes can pass 100%. Medial position has the same denominator. Positive means inward.',
       )}</p>
       <p>${t(
         '힘은 몸무게에 중력가속도를 곱한 값이 100%입니다. 앞쪽과 안쪽이 양수입니다. 수직력은 현재 몸무게로 N 단위로도 환산합니다. 전후 힘은 발의 긴 축을 기준으로 합니다.',
         'Forces are percentages of body weight, positive upward, forward along the foot and inward. Vertical newtons use the selected body mass and standard gravity.',
       )}</p>
       <p id="wfs-method"></p>
       <p>${t(
         '실제 착지 시간의 10~90%만 씁니다. 한 점으로 발바닥 전체의 압력 분포를 알 수 없습니다. 공개 자료에서 속도가 가까운 걸음의 집단 평균과 각 시점의 중간 50%입니다. 3D 발과 근전도, 힘판의 포함 대상은 다릅니다. 개인 측정이나 부상 예측에 쓸 수 없습니다.',
         'Only 10–90% of contact is sampled. The curve and band give the group mean and middle 50% at each instant in the matched condition. CoP does not imply a pressure distribution. Pose, EMG and force samples differ. This cannot measure you or predict injury.',
       )}</p>
       <p>Schreiber &amp; Moissenet · 10.6084/m9.figshare.7734767.v8 · CC BY 4.0</p>
      </details>
      </div>
      ${S.WorldView.research(t, 'pressure')}
    </div>
    ${btn('foot-resume', t('걷는 구간에서 다시 보기', 'Return to steady walking'))}
  </section>`;
  }
  function create(host, t) {
    const root = host.querySelector('#w-move');
    const query = (k) => host.querySelector('#wfs-' + k);
    const ctl = (k) => host.querySelector('[data-w="mv-' + k + '"]');
    const keys = labels(t);
    const text = (key, value) => {
      const node = query(key);
      if (node.textContent !== value) node.textContent = value;
    };
    const enable = (k, v) => {
      const el = ctl(k);
      if (el.getAttribute('aria-pressed') !== String(v)) el.setAttribute('aria-pressed', String(v));
    };
    const fmt = (x, d = 1) => (x == null ? '—' : x.toFixed(d) + '%');
    const fields = ['foot', 'load'];
    const lab = Lab.create(host, t);
    let side = null,
      axis = 'vertical',
      upper = false,
      lower = false,
      reading = null,
      last = null,
      curve = null,
      dot = null;
    function set(next, signal = 'vertical', top = false, bottom = false, prediction = null) {
      side = next === 'L' || next === 'R' ? next : null;
      axis = Object.hasOwn(keys, signal) ? signal : 'vertical';
      upper = !!top;
      lower = !upper && !!bottom;
      last = curve = dot = reading = null;
      root.dataset.foot = String(!!side);
      enable('sole', !!side);
      query('scene').hidden = !side;
      const board = query('board');
      if (board) board.hidden = !side;
      lab.set(side, prediction);
      if (!side) return;
      for (const k of ['R', 'L']) enable('foot-' + k, k === side);
      enable('foot-top', upper);
      enable('foot-bottom', lower);
      text('name', name(t, side) + t(' · 압력중심', ' · CoP'));
      text('forward', '—');
      text('vertical', '—');
    }
    function pick(key) {
      if (!Object.hasOwn(keys, key)) return false;
      axis = key;
      curve = null;
      return true;
    }
    function build(p) {
      last = p;
      curve = dot = null;
      if (!p) return;
      dot = A.plan(query('map'), p);
      const v = p.series;
      const paced = p.group.condition === 'C3';
      text('ref', v.speed.toFixed(2) + ' km/h · n=' + v.people);
      text('count', t(v.passes + '회 접촉', v.passes + ' contacts'));
      text(
        'method',
        t(
          (paced ? '메트로놈에 맞춘 지면 보행 ' : '지면 보행 ') +
            v.people +
            '명의 ' +
            v.passes +
            '회 접촉을 사람마다 평균했습니다. 기준 지지 시간은 ' +
            v.seconds.toFixed(3) +
            '초입니다. 자세용 ' +
            p.group.speed.toFixed(2) +
            ' km/h 자료의 해당 발이 바닥에 닿은 구간에 맞춥니다.',
          (paced ? 'Metronome-paced walk. Average of ' : 'Average of ') +
            v.passes +
            ' overground contacts over ' +
            v.people +
            ' people, weighted equally per person. Reference stance lasts ' +
            v.seconds.toFixed(3) +
            ' s. Times are aligned to that foot’s support interval in the ' +
            p.group.speed.toFixed(2) +
            ' km/h pose.',
        ),
      );
    }
    function update(row, mass, range) {
      if (!side) return;
      reading = M.frame(row, side, mass);
      const { p, value, bounds, newtons, reason, percent } = reading;
      const phases = {
        edge: t('표시 구간 밖', 'Outside window'),
        swing: t('발이 공중에 있음', 'Swing'),
        transition: t('자세 전환', 'Transition'),
        unsupported: t('일치하는 힘판 자료 없음', 'No matching force plates'),
        idle: t('걷기 전후', 'At rest'),
      };
      if (p !== last) build(p);
      lab.update(reading);
      const predicting = lab.enabled();
      text(
        'name',
        name(t, side) + (predicting ? t(' · 경로 예측', ' · Predict') : t(' · 압력중심', ' · CoP')),
      );
      if (p)
        text(
          'ref',
          predicting
            ? t('자세 ', 'Pose ') + p.group.speed.toFixed(2) + ' km/h'
            : p.series.speed.toFixed(2) + ' km/h · n=' + p.series.people,
        );
      query('details').hidden = query('control').hidden = !p;
      ctl('foot-resume').hidden = !!p || range.bout?.kind !== 'walk' || reason === 'unsupported';
      const phase = percent != null ? t('지지기 ', 'Stance ') + fmt(percent) : phases[reason];
      text('progress', phase);
      query('gap').hidden = !!value;
      query('scene').dataset.loaded = String(!!value);
      text(
        'caption',
        value
          ? predicting
            ? t('경로 비교', 'Path comparison')
            : (p.group.condition === 'C3'
                ? t('박자 보행 · ', 'Paced · ')
                : t('집단 평균 · ', 'Group mean · ')) +
              p.series.speed.toFixed(2) +
              ' km/h'
          : p
            ? t('10~90% 선택', 'Select 10–90%')
            : t('지면 보행에서 활성화', 'Overground walks only'),
      );
      text(
        'gap',
        p
          ? t(
              '압력중심과 힘은 발이 땅에 닿은 구간의 10~90%에서 표시합니다. 아래 시점을 고르세요.',
              'The centre and force are shown during 10–90% of stance. Choose a point below.',
            )
          : phases[reason] +
              t(
                ' · 평지 걷기의 지면 보행 자료에만 압력중심이 있습니다. 예를 들어 시속 5km로 걸어 보세요.',
                ' · Only level walks matched to the overground data have pressure centres. Try 5 km/h.',
              ),
      );
      if (!p) {
        text('ref', '');
        return;
      }
      if (!curve) {
        curve = A.plot(query('plot').querySelector('svg'), p, axis);
        for (const k of M.axes) enable('load-axis-' + k, k === axis);
        text(
          'unit',
          keys[axis] +
            ' · ' +
            (axis === 'forward' || axis === 'medial' ? t('거리 비', '% span') : t('체중 비', '% BW')),
        );
      }
      curve(reading);
      dot(reading);
      text('vertical', fmt(value?.vertical));
      text('scale', newtons === null || !value ? '—' : t('체중 비 · ', 'BW · ') + Math.round(newtons) + ' N');
      text('forward', fmt(value?.forward));
      text(
        'medial',
        value
          ? (value.medial < 0 ? t('바깥 ', 'Out ') : t('안쪽 ', 'In ')) + fmt(Math.abs(value.medial))
          : '—',
      );
      for (const k of M.axes) text('num-' + k, fmt(value?.[k]));
      text(
        'band',
        bounds ? t('중간 50% ', 'IQR ') + bounds[axis].map((x) => x.toFixed(1)).join(' ~ ') + '%' : '—',
      );
      for (const k of fields) {
        const el = host.querySelector('#wmv-' + k);
        el.value = value ? String(percent) : '50';
        el.dataset.live = String(!!value);
        el.setAttribute(
          'aria-valuetext',
          value
            ? predicting
              ? phase
              : phase + ' · ' + keys[axis] + ' ' + fmt(value[axis])
            : phases[reason] + t(' · 50% 선택 가능', ' · 50% available'),
        );
      }
    }
    function seek(session, row, range, value) {
      if (!side || !row) return null;
      const p = M.profile(row.item?.group, side);
      const target = value === 'peak' ? (lab.enabled() ? 50 : p?.peak) : value;
      return M.seek(session, row, range, side, target);
    }
    function annotate(frame, head) {
      A.paint(query('load'), lab.enabled() ? null : reading, frame, head);
      lab.paint(frame, head);
    }
    function snapshot() {
      return side ? { side, axis, upper, lower, prediction: lab.snapshot() } : null;
    }
    function info() {
      if (!side || !reading) return null;
      const { p, reason, percent, value, bounds, newtons, point, tip, vector } = reading;
      return {
        ...snapshot(),
        prediction: lab.info(),
        reason,
        percent,
        value,
        bounds,
        newtons: newtons ?? null,
        point: point ?? null,
        tip: tip ?? null,
        vector: vector ?? null,
        reference: p
          ? {
              people: p.series.people,
              contacts: p.series.passes,
              speed: p.series.speed,
              peak: p.peak,
              condition: p.group.condition,
            }
          : null,
      };
    }
    return {
      side: () => side,
      command: lab.command,
      slider: lab.slider,
      set,
      update,
      pick,
      seek,
      annotate,
      snapshot,
      info,
      center: (actor) => M.center(actor, side),
      mask: () => (side ? (side === 'R' ? -1 : 1) * (upper || lower ? 0.118 : 0.65) : 0),
      home: () => ({
        yaw: lower ? -Math.PI / 2 : (side === 'R' ? -1 : 1) * (upper ? 1.42 : 1.16),
        pitch: lower ? 1.36 : upper ? -1.36 : -0.46,
      }),
      toggle(top) {
        upper = top && !upper;
        lower = !top && !lower;
        enable('foot-top', upper);
        enable('foot-bottom', lower);
      },
    };
  }
  S.SoleView = Object.freeze({ switcher, overlay, board, create });
})(globalThis.HWMStudio);
