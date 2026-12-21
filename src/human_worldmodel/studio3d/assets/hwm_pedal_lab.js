/* Phase-resolved pedaling, observation transfer and explicit intervention.
 * Loading a local curve affects only this viewer's moment forecast. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    { icon } = V,
    M = S.PedalModel,
    F = S.PedalTrial;
  const rad = Math.PI / 180,
    soft = '#7be8d6',
    warm = '#ffc07e';
  function choices(tag, names, label) {
    return `<div class="pd-options" role="group" aria-label="${label}">${names.map((name, i) => `<button type="button" data-pd="${tag}" data-i="${i}" aria-pressed="false">${name}</button>`).join('')}</div>`;
  }
  function control(tag, label, unit, min, max) {
    return `<div class="pd-control"><label for="pd-${tag}">${label}</label><input type="range" id="pd-${tag}" min="${min}" max="${max}" step="1"/>
      <label class="pd-number"><input type="number" inputmode="decimal" aria-label="${label} (${unit})" id="pd-${tag}-n" min="${min}" max="${max}" step="any" required><span>${unit}</span></label></div>`;
  }
  function markup({ t }) {
    const tool = (k, i, label) =>
      `<button type="button" data-pd="${k}" aria-label="${label}" title="${label}">${icon(i, 17)}</button>`;
    return `<section id="pd-lab">
     <div class="pd-left">
       <div class="pd-scene">
        <canvas id="pd-belt" aria-hidden="true"></canvas>
        <div id="pd-model" role="group" tabindex="0" aria-label="${t('드래그나 방향키로 회전, 휠 또는 더하기로 확대, 0으로 복귀', 'Drag or use arrows to rotate, wheel or plus to zoom, 0 to reset')}"></div>
        <canvas id="pd-guide" aria-hidden="true"></canvas>
        <div class="pd-top">${choices('layer', t(['투시', '표면', '근육', '골격'], ['X-ray', 'Surface', 'Muscle', 'Bones']), t('신체 레이어', 'Body layers'))}
         ${tool('trace', 'targets', t('다리 궤적 표시', 'Leg trajectories'))}</div>
        <div class="pd-label"><span id="pd-joint-label"></span><b id="pd-joint"></b>
         ${choices('side', t(['오른쪽', '왼쪽'], ['Right', 'Left']), t('다리 선택', 'Select leg'))}</div>
        <div class="pd-camera">${tool('home', 'focus', t('전신', 'Full body'))}${tool('legs', 'lens', t('다리 확대', 'Legs'))}${tool('side-on', 'rotate', t('측면', 'Side view'))}${tool('in', 'add', t('확대', 'Zoom in'))}${tool('out', 'remove', t('축소', 'Zoom out'))}</div>
        <div class="pd-key"><i></i>${t('무릎', 'Knee')}<i></i>${t('발목', 'Ankle')}<i></i>${t('페달', 'Pedal')}</div>
        <div class="pd-clock"><strong id="pd-phase-label"></strong><span id="pd-elapsed"></span></div>
       </div>
       <div class="pd-dock">
        <div class="pd-row"><b id="pd-quantity"></b><output id="pd-value"></output></div>
        <div id="pd-plot">
          <svg id="pd-chart" aria-hidden="true" viewBox="0 0 600 106" preserveAspectRatio="none"></svg>
          <div id="pd-ticks" aria-hidden="true"></div><div id="pd-track"><span id="pd-cursor"></span>
            <input type="range" id="pd-phase" min="0" max="360" value="55" step=".1" aria-label="${t('왼쪽 페달 회전각', 'Left crank phase')}"></div>
        </div>
        <div id="pd-legend"></div>
        <div class="pd-row pd-player">
          <div>${tool('prev', 'back', t('5도 전', 'Back 5°'))}${tool('play', 'play', t('재생', 'Play'))}${tool('next', 'forward', t('5도 후', 'Forward 5°'))}</div>
          ${choices('rate', ['¼×', '½×', '1×'], t('재생 속도', 'Playback speed'))}
          <button type="button" data-pd="peak">${t('최댓값', 'Peak')} ${icon('forward', 13)}</button>
        </div>
        <p class="pd-fine">${t('왼발이 맨 위일 때 0°. 다른 연구의 모멘트 곡선 시작점을 여기에 맞춘 가정입니다.', '0° at the top of the left stroke. Alignment to the other study’s moment curve is assumed.')}</p>
       </div>
     </div>
     <div class="pd-right">
       <div class="pd-tabs">${choices('page', t(['운동 조건', '관측 학습', '검증'], ['Controls', 'Learn', 'Study']), t('실험실 보기', 'Lab view'))}</div>
       <div class="pd-scroll">
        <div id="pd-settings">
         ${control('watts', t('출력', 'Power'), 'W', 50, 261)}
         ${control('rpm', t('회전수', 'Cadence'), 'rpm', 50, 110)}
         <div class="pd-row pd-status"><span id="pd-region"></span><button type="button" data-w="pedal-export">${icon('cloud', 14)} CSV</button></div>
         <div class="pd-grid"><div><small>${t('크랭크 토크', 'Crank torque')}</small><b id="pd-torque"></b></div>
            <div><small>${t('한 바퀴', 'One revolution')}</small><b id="pd-time"></b></div><div><small>${t('최대 |모멘트|', 'Peak |moment|')}</small><b id="pd-amp"></b></div></div>
         <p id="pd-limit" role="status"></p>
        </div>
        <section id="pd-control">
         <div class="pd-row"><h3>${t('다른 조건과 비교', 'Compare settings')}</h3>
          <button data-pd="pin" type="button"></button></div>
         <p id="pd-pin"></p>
         <div class="pd-rule"></div>
         <h3>${t('지금부터 전신에 반영', 'Try on the whole body')}</h3>
         ${control('duration', t('지속 시간', 'Duration'), t('분', 'min'), 1, 180)}
         <div id="pd-preview"></div>
         <button type="button" data-w="pedal-apply" disabled>${icon('fork', 17)} ${t('전신에서 비교', 'Compare bodies')}</button>
         <p class="pd-fine">${t('출력·회전수·시간만 일정에 반영됩니다. 무릎 모멘트는 팔·다리의 각도나 전신 대사에 반영하지 않습니다.', 'Only power, cadence and duration enter the schedule. Knee moment does not drive pose or metabolism.')}</p>
        </section>
        <section id="pd-learn" hidden>
         <h3>${t('기준 동작으로 예측 갱신', 'Update with reference curves')}</h3>
         <p>${t('같은 사람의 다른 조건에서 측정한 외부 무릎 모멘트를 넣고 출력을 바꿔 보세요. 집단 예상과 개인 보정 곡선이 함께 보입니다.', 'Use the same rider’s external knee moment at other settings. Change the controls to compare population and adapted forecasts.')}</p>
         <div class="pd-files">
           <button type="button" data-pd="example">${t('합성 예시로 학습', 'Try synthetic data')}</button>
           <button type="button" data-pd="import">${icon('folder', 15)} ${t('CSV 열기', 'Open CSV')}</button>
           <input id="pd-file" type="file" accept=".csv,text/csv" hidden>
           <button type="button" data-w="pedal-template">${t('예시 파일', 'Template')}</button>
         </div>
         <div id="pd-reference" hidden><div class="pd-row"><b id="pd-origin"></b><button type="button" data-pd="clear">${t('지우기', 'Clear')}</button></div><div id="pd-refs"></div><p id="pd-distance"></p></div>
         <p id="pd-status" role="status"></p>
         <details><summary>${t('측정 형식과 가정', 'Measurement format')}</summary>
           <code>${F.header}</code>
           <p>${t('조건마다 0~359°를 한 번씩 입력합니다. 360행 또는 720행, 최대 96 KiB입니다. 157~261 W, 60~100 rpm에서 유효한 서로 다른 조건 한두 개를 사용합니다.', 'Supply each degree 0–359 once per setting. Use 360 or 720 rows, up to 96 KiB, with one or two distinct settings in 157–261 W and 60–100 rpm.')}</p>
           <p>${t('OSF 연구의 시상면 부호·위상과 동일한 평균 곡선이 필요합니다. 기기와 기준점이 다르면 결과가 달라집니다. 실제 측정 순서와 다음 방문에서의 예측은 검증하지 않았습니다.', 'Use averaged sagittal curves with the OSF sign and phase conventions. Device and phase differences affect predictions. Real acquisition order and later visits remain untested.')}</p>
         </details>
         <p class="pd-fine">${t('이 창 안에서만 계산하며 닫으면 기록이 사라집니다. 내려받는 예측 CSV에는 보정 효과가 담깁니다.', 'Processed locally until this panel closes. A downloaded forecast CSV reflects the learned adjustments.')}</p>
        </section>
        <section id="pd-study" hidden>${evidence(t)}</section>
       </div>
     </div>
   </section>`;
  }

  function evidence(t) {
    const tasks = S.PedalTransferData.tasks;
    const values = (k) =>
      ['population', 'carry', 'adaptive'].map((key) => `<td>${tasks[k].mae[key].toFixed(3)}</td>`).join('');
    return `<h3>${t('다른 조건을 예측할 수 있을까', 'Can a rider transfer to a new setting?')}</h3>
    <p>${t('56명의 서로 다른 492회 평균 궤적입니다. 한 사람과 목표 운동 조건 전체를 빼고 학습한 후 그 사람의 다른 조건을 한 개 또는 두 개 알려 줬습니다.', '492 averaged curves from 56 riders. We excluded the test rider and target setting from training and revealed one or two of that rider’s other settings.')}</p>
    <table><caption>${t('사람별 평균 절대 오차 · N·m', 'Mean absolute error by rider · N·m')}</caption>
       <thead><tr>${t(['기준 수', '집단', '차이 유지', '보정'], ['Curves', 'Mean', 'Carry', 'Adapt'])
         .map((x) => `<th>${x}</th>`)
         .join('')}</tr></thead>
       <tbody><tr><th>1</th>${values('one')}</tr><tr><th>2</th>${values('two')}</tr></tbody></table>
    <p>${t('차이 유지는 관측한 개인과 집단의 차이를 그대로 옮깁니다. 보정 모델은 기준 관측을 바탕으로 토크와 회전수에 따른 파형 변화도 추정합니다. 그래프에는 전체 자료로 학습한 모델을 씁니다.', 'Carry adds the reference residual to the population estimate. Adapt also learns how the waveform varies with torque and cadence. The interactive model uses all available training data.')}</p>
    <p>${t('기준 하나로 56명 중 48명에서 차이 유지보다 좋아졌습니다. 평균 차이는 −0.289 N·m이고 사람 단위 95% 부트스트랩 구간은 −0.383~−0.188입니다. 261 W, 60 rpm을 기준으로 쓰면 평균 오차가 5.401에서 5.436으로 커졌습니다.', 'One reference improved over carry for 48 of 56 riders. The mean difference was −0.289 N·m with a rider bootstrap 95% interval of −0.383 to −0.188. Using 261 W at 60 rpm as the reference increased error from 5.401 to 5.436.')}</p>
    <div class="pd-rule"></div>
    <h3>${t('자세와 힘의 한계', 'Limits of the reconstruction')}</h3>
    <p>${t('별도 13명의 왼쪽 다리 자료로 170 mm 크랭크와 관절을 맞췄습니다. 최종 표시 자세의 무릎 각도 오차는 평균 10.51°입니다. 오른쪽은 반 바퀴 뒤의 대칭 동작이며 상체는 기하학으로 구성했습니다. 출력은 표시 자세를 바꾸지 않습니다.', 'We fitted the 170 mm linkage to left-leg data from 13 other people. The displayed pose has a post hoc knee angle MAE of 10.51°. The right leg is mirrored half a turn later. Upper-body pose is geometric. Changing power does not change the joint geometry.')}</p>
    <p>${t('외부 무릎 모멘트의 부호는 원자료를 따릅니다. 크랭크 토크는 한 바퀴 평균입니다. 통증·부상 위험과 관절 내부 힘은 추정하지 않습니다.', 'External knee moment uses the source sign. Crank torque is a revolution average. Joint contact force, pain and injury risk are outside the model.')}</p>
    ${S.PedalData.credit.map((x) => `<p class="pd-fine">${x}</p>`).join('')}`;
  }
  const turns = Array.from({ length: 360 }, (_, i) => M.leg(1, i * rad).flex);
  const violet = '#a6b9ff';
  const pair = (a, b) => `${a} W · ${b} rpm`;
  function plot(el, t, data, reference) {
    const main = data ? data.trace : turns;
    const curves = [main];
    const labels = [
      data
        ? data.conditioned
          ? t('개인 보정', 'Adapted')
          : t('집단', 'Population')
        : t('왼쪽 무릎 굽힘', 'Left knee flexion'),
    ];
    if (data) {
      curves.push(data.other);
      labels.push(data.conditioned ? t('집단', 'Population') : t('토크만', 'Torque only'));
      if (reference) {
        curves.push(reference.trace);
        labels.push(pair(reference.watts, reference.rpm));
      }
    }
    const lo = Math.min(0, ...curves.flat()),
      hi = Math.max(0, ...curves.flat());
    let step = Math.max(5, 5 * Math.ceil((hi - lo) / 20));
    while (Math.ceil(hi / step) - Math.floor(lo / step) > 4) step += 5;
    const y0 = Math.floor(lo / step) * step,
      y1 = Math.ceil(hi / step) * step;
    const x = (d) => 40 + (552 * d) / 360,
      y = (v) => 9 + (72 * (y1 - v)) / (y1 - y0 || 1);
    const grid = [],
      ticks = [];
    for (let v = y0; v <= y1; v += step) {
      grid.push(`<path d="M40 ${y(v)}H592" stroke="${v ? '#284152' : '#536b7d'}"/>`);
      ticks.push(`<span style="top:${(100 * y(v)) / 106}%">${v}</span>`);
    }
    for (let d = 0; d <= 360; d += 90) {
      grid.push(`<path d="M${x(d)} 9V82" stroke="#254050"/>`);
      ticks.push(`<span class="pd-angle" style="left:${x(d) / 6}%">${d}°</span>`);
    }
    const colors = [soft, warm, violet];
    el('legend').innerHTML = labels
      .map((name, i) => `<span style="--pd-line:${colors[i]}">${name}</span>`)
      .join('');
    const lines = curves
      .map((curve, i) => {
        const path = [...curve, curve[0]].map((v, d) => x(d).toFixed(2) + ' ' + y(v).toFixed(2)).join('L');
        return `<path d="M${path}" stroke="${colors[i]}" fill="none" stroke-width="${i ? 1.55 : 2.25}" stroke-dasharray="${['none', '5 4', '2 4'][i]}" vector-effect="non-scaling-stroke"/>`;
      })
      .reverse();
    el('ticks').innerHTML = ticks.join('');
    el('chart').innerHTML = `${grid.join('')}${lines.join('')}`;
    return {
      at: (i) => (100 * y(S.GaitRig.at(main, i))) / 106,
      peak: data ? data.peak : turns.indexOf(Math.max(...turns)),
    };
  }
  function create(dialog, l, st, options = {}) {
    const { t } = l;
    const el = (id) => dialog.querySelector('#pd-' + id);
    const btn = (name) => dialog.querySelector('[data-pd="' + name + '"]');
    const mark = (k, i) =>
      dialog
        .querySelectorAll('[data-pd="' + k + '"]')
        .forEach((node) => node.setAttribute('aria-pressed', String(+node.dataset.i === i)));
    const owner = new AbortController(),
      { signal } = owner;
    const on = (n, k, fn) => n.addEventListener(k, fn, { signal });
    const win = S.RunTrial.windowFor(st.result.current, st.minute, 'ergometer');
    const active = win.active?.kind === 'ergometer' ? win.active : null;
    let watts = options.watts ?? active?.amount ?? 180,
      rpm = options.rpm ?? active?.rpm ?? 80;
    let rate = 0,
      playing = false,
      paint = 0,
      anim = 0,
      stamp = 0,
      high = 0,
      delay = 0;
    let refs = [],
      synthetic = false,
      learner = S.PedalLearning.learn(),
      pending = 0;
    let preview = null,
      pinned = null,
      data,
      chart;
    const apply = dialog.querySelector('[data-w="pedal-apply"]'),
      download = dialog.querySelector('[data-w="pedal-export"]');
    const s = {
      group: { riding: true },
      phase: options.phase ?? 15,
      mode: 4,
      opacity: 1,
      side: options.side ?? 1,
      trace: true,
    };
    const render = S.GaitScene.create(dialog, s, request, (_, side) => selectSide(side), signal);
    function draw(quick) {
      if (signal.aborted) return;
      const deg = s.phase * 3.6;
      const angle = M.leg(s.side ? 1 : -1, (deg + (s.side ? 0 : 180)) * rad).flex;
      el('joint').textContent = angle.toFixed(1) + '°';
      el('phase-label').textContent = deg.toFixed(1) + '°';
      el('elapsed').textContent = ((600 * s.phase) / rpm).toFixed(0) + ' ms';
      el('phase').value = deg;
      el('cursor').style.left = s.phase + '%';
      el('cursor').style.setProperty('--pd-height', chart.at(s.phase) + '%');
      const value = data
        ? S.GaitRig.at(data.trace, s.phase).toFixed(2) + ' N·m'
        : M.leg(1, deg * rad).flex.toFixed(1) + '°';
      el('value').textContent = value;
      el('phase').setAttribute('aria-valuetext', deg.toFixed(1) + '° · ' + value);
      render.draw(quick);
    }
    function request() {
      if (signal.aborted || paint || playing) return;
      paint = requestAnimationFrame(() => {
        paint = 0;
        if (playing) return;
        draw(true);
        clearTimeout(high);
        high = setTimeout(() => {
          if (!playing) draw(false);
        }, 145);
      });
    }
    function tick(now) {
      if (signal.aborted || !playing) return;
      const dt = stamp ? now - stamp : 0;
      if (!stamp || dt >= (render.info().software ? 34 : 15)) {
        stamp = now;
        s.phase = S.GaitRig.loop(s.phase + (Math.min(180, dt) * rpm * [0.25, 0.5, 1][rate]) / 600);
        draw(true);
      }
      anim = requestAnimationFrame(tick);
    }
    function play(flag) {
      cancelAnimationFrame(anim);
      clearTimeout(high);
      playing = flag;
      stamp = 0;
      const b = btn('play');
      b.innerHTML = icon(flag ? 'pause' : 'play', 18);
      b.setAttribute('aria-pressed', String(flag));
      b.title = b.ariaLabel = flag ? t('일시 정지', 'Pause') : t('재생', 'Play');
      if (flag) anim = requestAnimationFrame(tick);
      else request();
    }
    function seek(phase) {
      s.phase = phase;
      play(false);
    }
    function selectSide(side) {
      s.side = side;
      mark('side', side);
      el('joint-label').textContent = side ? t('왼쪽 무릎', 'Left knee') : t('오른쪽 · 대칭', 'Right · mirrored');
      request();
    }

    const validControls = () => ['watts', 'rpm'].every((id) => el(id + '-n').validity.valid);
    function branch() {
      preview = null;
      apply.disabled = true;
      const box = el('preview');
      if (!validControls() || watts > 200) {
        box.textContent = t(
          '전신은 50~200 W와 50~110 rpm에서만 비교합니다.',
          'Whole-body comparison requires 50–200 W and 50–110 rpm.',
        );
        return;
      }
      if (!win.max || !el('duration-n').validity.valid) {
        box.textContent = win.max
          ? t(`다음 운동 전까지 1~${win.max}분을 선택하세요.`, `Choose 1–${win.max} min before the next activity.`)
          : t('시뮬레이션의 마지막 시점입니다.', 'The simulation has ended.');
        return;
      }
      try {
        preview = F.branch(st, watts, rpm, el('duration-n').valueAsNumber);
        const {
          tick,
          preview: { before, after },
        } = preview;
        const row = (key, label, precision) =>
          `<div class="pd-row">${label}<b>${before.data[key][tick].toFixed(precision)} <span>→</span> ${after.data[key][tick].toFixed(precision)}</b></div>`;
        const action = win.active
          ? l.eventName(win.active.kind) + ' → ' + l.eventName('ergometer')
          : t('실내 자전거 추가', 'Add stationary cycling');
        box.innerHTML = `<div>${l.at(st.start, st.minute)}–${l.at(st.start, tick)} · ${action}</div>
             ${row('oxygen', t('종료 시 산소 섭취량', 'End V̇O₂') + ' · mL/kg/min', 1)}
             ${row('hr', t('종료 심박수', 'End pulse') + ' · bpm', 0)}
             <small>${t('기존 환경과 구간 밖의 일정은 유지합니다.', 'Keeps weather and other intervals.')}</small>`;
        apply.disabled = false;
      } catch (e) {
        preview = null;
        box.textContent =
          e.message === 'unchanged'
            ? t(
                '같은 조건의 운동입니다. 출력이나 회전수를 바꿔 보세요.',
                'Already riding at these settings. Change power or cadence.',
              )
            : t(
                '현재 일정에서 이 구간을 바꿀 수 없습니다.',
                'This interval cannot be changed in the current schedule.',
              );
      }
    }
    function queueBranch() {
      clearTimeout(delay);
      preview = null;
      apply.disabled = true;
      el('preview').textContent = t('계산 중…', 'Calculating…');
      delay = setTimeout(branch, 90);
    }
    function refresh() {
      data = F.forecast(watts, rpm, learner);
      const ref = pinned ? F.forecast(pinned.watts, pinned.rpm, learner) : null;
      chart = plot(el, t, data, ref);
      el('quantity').textContent = data
        ? t('외부 무릎 모멘트', 'External knee moment')
        : t('왼쪽 무릎 굽힘', 'Left knee flexion');
      const region = data
        ? data.grid
          ? t('실험한 조건', 'Study setting')
          : t('조건 사이 추정', 'Between settings')
        : t('각도만 표시', 'Angle only');
      el('region').textContent = region;
      el('torque').textContent = M.torque(watts, rpm).toFixed(2) + ' N·m';
      el('time').textContent = (60 / rpm).toFixed(3) + ' s';
      el('amp').textContent = data ? Math.abs(data.trace[data.peak]).toFixed(2) + ' N·m' : '—';
      const kind = synthetic ? t('합성', 'Synthetic') : t('내 파일', 'Local CSV');
      const label = learner.count
        ? t(`${kind} 기준 ${learner.count}개 적용. `, `${kind} · ${learner.count} reference(s). `)
        : '';
      const different = data?.conditioned
        ? t('집단과 보정의', 'Adapted vs population')
        : t('집단과 토크 모형의', 'Population vs torque');
      const summary = data
        ? t(
            `${different} 평균 절대 차이 ${data.delta.toFixed(2)} N·m`,
            `${different} · mean absolute difference ${data.delta.toFixed(2)} N·m`,
          )
        : t('모멘트는 157~261 W와 60~100 rpm에서만 추정합니다.', 'Moment requires 157–261 W and 60–100 rpm.');
      const observed = t(
        '이미 학습에 쓴 조건입니다. 새 조건으로 바꿔 보세요.',
        'This setting was used for adaptation. Choose an unseen setting.',
      );
      const limit = el('limit');
      limit.dataset.warn = String(!data || !!data.used || !validControls());
      limit.textContent = validControls()
        ? label + (data?.used ? observed : summary)
        : t(
            '50~261 W와 50~110 rpm을 입력하세요. 그래프에는 마지막 유효 값을 표시합니다.',
            'Enter 50–261 W and 50–110 rpm. Showing last valid settings.',
          );
      el('distance').textContent = data?.used
        ? summary
        : learner.count
          ? t('곡선 간 차이는 측정 오차가 아닙니다.', 'Curve differences do not estimate prediction error.')
          : t('집단 모델만 표시 중입니다.', 'Population only.');
      btn('pin').innerHTML = icon('pin', 14) + (pinned ? t('해제', 'Unpin') : t('현재 고정', 'Pin current'));
      btn('pin').setAttribute('aria-pressed', String(!!pinned));
      btn('pin').disabled = !pinned && (!data || !validControls());
      download.disabled = !validControls();
      el('pin').textContent = !pinned
        ? t(
            '현재 곡선을 고정한 뒤 출력이나 회전수를 바꿔 보세요.',
            'Pin these settings and change power or cadence.',
          )
        : pair(pinned.watts, pinned.rpm) +
          ' · ' +
          (data
            ? t(
                `최대 크기 차이 ${(Math.abs(data.trace[data.peak]) - Math.abs(ref.trace[ref.peak])).toFixed(2)} N·m`,
                `Δ peak magnitude ${(Math.abs(data.trace[data.peak]) - Math.abs(ref.trace[ref.peak])).toFixed(2)} N·m`,
              )
            : t('표시 보류', 'Hidden')) +
          t(' · 같은 보정 적용', ' · same adaptation');
      request();
    }
    function train() {
      const chosen = refs.filter((_, i) => el('ref-' + i).checked);
      learner = S.PedalLearning.learn(chosen);
      refresh();
    }
    function install(rows, isExample) {
      ++pending;
      refs = rows;
      synthetic = isExample;
      el('reference').hidden = !rows.length;
      el('origin').textContent = isExample ? t('합성 기준 곡선', 'Synthetic curves') : t('로컬 파일', 'Local CSV');
      el('refs').innerHTML = rows
        .map((r, i) => `<label><input type="checkbox" id="pd-ref-${i}" checked>${pair(r.watts, r.rpm)}</label>`)
        .join('');
      el('status').textContent = '';
      train();
    }
    function page(i) {
      mark('page', i);
      el('settings').hidden = i === 2;
      ['control', 'learn', 'study'].forEach((k, j) => (el(k).hidden = i !== j));
      dialog.querySelector('.pd-scroll').scrollTop = 0;
    }
    on(el('lab'), 'click', (e) => {
      const b = e.target.closest('button[data-pd]');
      if (!b || b.disabled) return;
      const k = b.dataset.pd,
        i = +b.dataset.i;
      if (k === 'layer') {
        s.mode = [4, 1, 2, 3][i];
        mark(k, i);
        request();
      } else if (k === 'page') page(i);
      else if (k === 'rate') {
        rate = i;
        mark(k, i);
      } else if (k === 'side') selectSide(i);
      else if (k === 'trace') {
        s.trace = !s.trace;
        b.setAttribute('aria-pressed', String(s.trace));
        dialog.querySelector('.pd-key').hidden = !s.trace;
        request();
      } else if (k === 'play') play(!playing);
      else if (k === 'peak') seek(chart.peak / 3.6);
      else if (k === 'prev' || k === 'next') seek(S.GaitRig.loop(s.phase + (k === 'prev' ? -5 : 5) / 3.6));
      else if (k === 'pin') {
        pinned = pinned ? null : { watts, rpm };
        refresh();
      } else if (k === 'example') install(F.read(F.example()), true);
      else if (k === 'import') el('file').click();
      else if (k === 'clear') install([], false);
      else render.adjust(k === 'side-on' ? 'side' : k);
    });
    on(el('phase'), 'input', (e) => seek(e.target.valueAsNumber / 3.6));
    on(el('refs'), 'change', train);
    on(el('file'), 'change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = '';
      const task = ++pending;
      try {
        if (file.size > F.maxSize) throw new RangeError('file');
        const body = await file.text();
        if (task !== pending || signal.aborted) return;
        const rows = F.read(body);
        install(
          rows,
          body
            .replace(/^\uFEFF/, '')
            .replace(/\r\n/g, '\n')
            .trim() === F.example().trim(),
        );
      } catch (e) {
        if (task !== pending || signal.aborted) return;
        el('status').textContent =
          e.message === 'setting'
            ? t('기준 조건은 157~261 W, 60~100 rpm입니다.', 'Reference range is 157–261 W and 60–100 rpm.')
            : t(
                '파일을 열지 못했습니다. 열 이름과 각도 360개, 용량을 확인하세요. 기존 상태는 유지됩니다.',
                'Check the header, 360 angles and file size. Current state unchanged.',
              );
      }
    });
    const duration = el('duration-n');
    duration.max = el('duration').max = Math.max(1, win.max);
    duration.disabled = el('duration').disabled = !win.max;
    duration.step = '1';
    for (const [id, value] of Object.entries({ watts, rpm, duration: win.duration || 1 })) {
      const slider = el(id),
        field = el(id + '-n');
      field.value = slider.value = value;
      const change = () => {
        if (id !== 'duration') {
          if (validControls()) {
            watts = el('watts-n').valueAsNumber;
            rpm = el('rpm-n').valueAsNumber;
          }
          refresh();
        }
        queueBranch();
      };
      on(slider, 'input', () => {
        field.value = slider.value;
        change();
      });
      on(field, 'input', () => {
        if (field.validity.valid) slider.value = field.value;
        change();
      });
    }
    const observer = new ResizeObserver(request);
    observer.observe(el('model'));
    page(0);
    mark('layer', 0);
    mark('rate', rate);
    btn('trace').setAttribute('aria-pressed', 'true');
    selectSide(s.side);
    refresh();
    branch();
    play(false);
    return {
      trial: () => preview,
      records(template) {
        const body = template ? F.example() : F.records(watts, rpm, learner, synthetic);
        const name = template ? 'hwm-synthetic-references.csv' : `hwm-pedal-${watts}W-${rpm}rpm.csv`;
        return { name, blob: new Blob([body], { type: 'text/csv;charset=utf-8' }) };
      },
      dispose() {
        owner.abort();
        observer.disconnect();
        cancelAnimationFrame(anim);
        cancelAnimationFrame(paint);
        clearTimeout(high);
        clearTimeout(delay);
        refs = [];
        learner = null;
        preview = null;
        render.dispose();
      },
    };
  }
  S.PedalLab = Object.freeze({ markup, create });
})(globalThis);
