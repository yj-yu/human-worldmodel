/* Interactive running cycle. A sensor prefix can change the predicted
 * angles. Only a deliberate intervention changes the world schedule. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    V = S.WorldView,
    { icon } = V,
    T = S.RunRig,
    R = S.GaitRig,
    F = S.RunTrial;
  const prefix = S.RunModel.prefix;
  const clip = (x, a, b) => Math.min(b, Math.max(a, x));
  const keys = (t) => t(['고관절', '무릎', '발목'], ['Hip', 'Knee', 'Ankle']);
  function choices(key, labels, title) {
    return `<div class="rn-switch" role="group" aria-label="${title}">${labels.map((label, i) => `<button type="button" data-rn="${key}" data-i="${i}" aria-pressed="false">${label}</button>`).join('')}</div>`;
  }
  function markup({ t }) {
    const tool = (key, name, title) =>
      `<button type="button" data-rn="${key}" aria-label="${title}" title="${title}">${icon(name, 17)}</button>`;
    const heads = keys(t);
    return `<section id="rn-lab">
   <div class="rn-left">
    <div class="rn-head">
      ${choices('layer', t(['투시', '외형', '근육', '골격'], ['X-ray', 'Surface', 'Muscle', 'Bones']), t('신체 레이어', 'Body layers'))}
      <div class="rn-tools">${tool('trace', 'targets', t('관절과 발목 궤적', 'Joints and ankle path'))}${tool('vector', 'up', t('지면 반력 벡터', 'Ground force vector'))}</div>
    </div>
    <div class="rn-field">
      <canvas id="rn-belt" aria-hidden="true"></canvas>
      <div id="rn-model" tabindex="0" role="group" aria-label="${t('회전은 드래그나 방향키, 확대는 휠이나 더하기, 초기화는 0', 'Drag or use arrows to orbit, wheel or plus to zoom, 0 to reset')}"></div>
      <canvas id="rn-guide" aria-hidden="true"></canvas>
      <div class="rn-read"><strong id="rn-contact"></strong><span id="rn-ms"></span></div>
      <div class="rn-orbit">${tool('home', 'focus', t('전신으로 복귀', 'Reset camera'))}${tool('legs', 'lens', t('다리 확대', 'Legs'))}${tool('side', 'rotate', t('측면 보기', 'Side view'))}${tool('in', 'add', t('확대', 'Zoom in'))}${tool('out', 'remove', t('축소', 'Zoom out'))}</div>
      <div class="rn-load"><small>${t('수직 지면 반력', 'Vertical force')}</small><b id="rn-load"></b><span id="rn-ap"></span></div>
    </div>
    <div class="rn-dock">
      <div class="rn-between rn-row"><b>${t('지면 반력', 'Ground force')} <small>× BW</small></b><div class="rn-legend"><span>${t('오른발', 'Right')}</span><span>${t('왼발', 'Left')}</span></div><output id="rn-phase-pct"></output></div>
      <div id="rn-time">
       <svg id="rn-force" preserveAspectRatio="none" viewBox="0 0 500 64" aria-hidden="true"></svg>
       <span id="rn-now"></span>
       <input type="range" id="rn-phase" min="0" max="100" value="12" step="0.1" aria-label="${t('오른발 한 주기 위치', 'Right stride position')}">
      </div>
      <div class="rn-between rn-row rn-player">
        <div class="rn-tools">${tool('prev', 'back', t('한 칸 이전', 'Previous bin'))}${tool('play', 'play', t('재생', 'Play'))}${tool('next', 'forward', t('한 칸 다음', 'Next bin'))}</div>
        ${choices('rate', ['¼×', '½×', '1×'], t('재생 속도', 'Playback speed'))}
        <span id="rn-tempo"></span>
      </div>
    </div>
   </div>
   <div class="rn-right">
    <div class="rn-speed">
      <div class="rn-between"><label for="rn-speed">${icon('run', 18)}${t('달리기 속도', 'Running speed')}</label><div><output id="rn-kmh"></output> km/h</div></div>
      <input type="range" id="rn-speed" min="9" max="16.2" step=".1">
      <div class="rn-between" id="rn-limits"><span>9.0</span><span id="rn-pace"></span><span>16.2</span></div>
      <div id="rn-source"></div>
    </div>
    <div class="rn-tabs">${choices('tab', t(['움직임', '관절각 입력', '연구 결과'], ['Motion', 'Observations', 'Study']), t('실험실 보기', 'Lab sections'))}</div>
    <div class="rn-scroll">
    <div id="rn-prediction">
      <div class="rn-between rn-row">
      ${choices('joint', heads, t('관절 선택', 'Select joint'))}
      <b id="rn-angle"></b></div>
      <div id="rn-plot"><svg id="rn-chart" viewBox="0 0 380 128" role="img"></svg><span id="rn-cursor"></span></div>
      <div class="rn-between" id="rn-key"><button type="button" data-rn="flip" title="${t('좌우 바꾸기', 'Switch side')}">${icon('swap', 13)}<span></span></button><span></span></div>
      <div id="rn-diff" hidden></div>
    </div>
    <section id="rn-motion">
     <div class="rn-stats">${t(
       ['걸음 수 / 분', '접지 시간', '한 걸음 거리', '공중 시간'],
       ['Steps / min', 'Ground contact', 'Step length', 'Flight'],
     )
       .map((k, i) => `<div><small>${k}</small><b id="rn-stat${i}"></b></div>`)
       .join('')}</div>
     <p class="rn-sub">${t('평지 달리기의 평균 패턴입니다. 상체와 손은 합성 동작이며 발의 접지를 위해 자세를 보정했습니다.', 'Mean level-running pattern. Torso and hands are illustrative. The pose is adjusted for foot contact.')}</p>
     <div class="rn-box"><div class="rn-between"><b>${t('여기서 달리면', 'What if I run now?')}</b><label><input id="rn-duration" type="number" step="1" min="1" required aria-label="${t('달리기 시간(분)', 'Running duration (min)')}"> ${t('분', 'min')}</label></div>
     <div id="rn-branch"></div>
     <button type="button" data-w="run-apply" id="rn-apply">${icon('fork', 15)}${t('전신에서 비교', 'Compare bodies')}</button></div>
    </section>
    <section id="rn-observations" hidden>
     <div class="rn-between"><b>${t('처음 25%의 각도', 'Angles through 25%')} <small>°</small></b><button type="button" data-rn="clear">${icon('reset', 14)}${t('초기화', 'Reset')}</button></div>
     <p class="rn-sub">${t('초깃값은 속도별 추정치입니다. 같은 쪽 착지부터 시작하는 평균 주기를 사용하세요.', 'Fields start at the speed estimate. Use a mean cycle starting at same-side contact.')}</p>
     <table><thead><tr><th>%</th>${heads.map((k) => `<th>${k}</th>`).join('')}</tr></thead>
       <tbody>${prefix.map((p, i) => `<tr><th>${p}</th>${heads.map((name, j) => `<td><input type="number" min="-180" max="180" required step="any" id="rn-in-${j}-${i}" aria-label="${name} ${p}%"></td>`).join('')}</tr>`).join('')}</tbody>
     </table>
     <div class="rn-files"><button type="button" data-rn="fit">${t('예측 갱신', 'Update forecast')}</button><button type="button" data-rn="load">${icon('import', 15)} CSV</button><button type="button" data-w="run-template">${t('양식 받기', 'Template')}</button></div>
     <input type="file" id="rn-file" accept=".csv,text/csv" hidden>
     <div role="status" id="rn-status"></div>
     <p class="rn-sub">${t('고관절과 무릎은 굽힘, 발목은 발등굽힘이 양수입니다. 이 창을 닫으면 입력이 사라집니다. 각도는 전신의 운동량이나 혈당을 바꾸지 않습니다.', 'Positive means hip and knee flexion or ankle dorsiflexion. Inputs stay here until closing. They do not change the workload or glucose model.')}</p>
    </section>
    <section id="rn-study" hidden>${evidence(t)}</section>
    </div>
    <div class="rn-bottom"><div id="rn-basis"></div><button type="button" data-w="run-export">${icon('cloud', 14)}${t('예측 CSV', 'Forecast CSV')}</button></div>
   </div>
   </section>`;
  }

  function evidence(t) {
    const row = (name, ...nums) => `<tr><th>${name}</th>${nums.map((n) => `<td>${n}°</td>`).join('')}</tr>`;
    return `<h3>${t('처음 25%를 알면 이후 자세를 더 잘 맞힐까?', 'Can the first 25% improve the rest of the cycle?')}</h3>
    <p>${t('같은 발이 다시 닿을 때까지를 한 주기로 봅니다. 0~25%에서 세 관절을 여섯 번 관찰하고 26~99% 구간만 채점했습니다. 표는 세 관절의 평균 절대 오차입니다.', 'One cycle runs between contacts of the same foot. Six samples of three joints cover 0–25%. We scored only 26–99%. Values show mean absolute error across joints.')}</p>
    <table><thead><tr>${t(['평가', '속도만', '편차 보정', '관측 모델'], ['Test', 'Speed', 'Offset', 'Conditioned'])
      .map((k) => `<th>${k}</th>`)
      .join('')}</tr></thead><tbody>
    ${row(t('사람·속도 제외', 'Held out both'), '5.29', '4.91', '3.95')}
    ${row(t('추가 자료', 'Additional'), '6.05', '5.07', '4.43')}
    </tbody></table>
    <p>${t('27명 중 26명은 사람과 속도를 모두 학습에서 뺐을 때 속도만 쓴 경우보다 오차가 작았습니다. 같은 아카이브의 추가 11명 중 10명도 개선됐지만, 단순 편차 보정보다 나은지는 불확실합니다.', '26 of 27 runners improved over speed alone with both subject and speed held out. So did 10 of 11 additional records in the same archive. Improvement over a simple offset in the latter group remains uncertain.')}</p>
    <h3>${t('입력과 화면의 차이', 'Interpreting the display')}</h3>
    <p>${t('각도는 여러 걸음과 좌우를 평균한 주기를 맞춥니다. 진행률을 이미 아는 조건의 재구성입니다. 실시간 자세나 미래 부상을 예측할 수 없습니다. 3D는 피부 마커와 해부학 모형을 연결해 그리며 표시된 각도와 다를 수 있습니다.', 'The reconstruction assumes known phase and a bilateral mean of multiple strides. It does not predict a live step or injury. The retargeted anatomy uses marker paths and can differ from the chart.')}</p>
    <p>${t('6,916회 접지에서 힘의 형태를 추정했습니다. BW는 체중에 해당하는 힘입니다. 화살표의 시작점은 발바닥의 지지점입니다. 개인별 압력 분포나 관절 하중을 알 수 없습니다.', '6,916 contacts inform the force shape. BW is body weight. The arrow starts at the supporting sole. Individual foot pressure and joint loads are unknown.')}</p>
    <p>${t('일부 추가 자료의 힘 파일이 중복되어 원본 C3D로 대조했습니다. 추가 자료의 걸음 빈도 오차는 분당 6.34보였고, 가장 빠른 속도에서는 단순 평균이 더 정확했습니다. 바람은 별도 연구에서 접지 비율과 빈도만 보정합니다.', 'We checked repeated force exports against native C3D files. Cadence error was 6.34 steps/min in the additional records. A constant mean did better at the highest speed. Wind changes cadence and contact fraction using a separate study.')}</p>
    <p class="rn-credit">Fukuchi, Fukuchi &amp; Duarte · 2017 · CC BY 4.0<br>DOI 10.7717/peerj.3298<br>DOI 10.6084/m9.figshare.4543435.v5<br>Luciano et al. · DOI 10.6084/m9.figshare.30627491.v2</p>`;
  }
  const path = (points) => points.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)).join('');
  function forcePlot(m) {
    const d = m.duty * 500;
    const line = path(
      Array.from({ length: 101 }, (_, i) => [(i * d) / 100, 61 - 19 * m.force(i * m.duty).vertical]),
    );
    return `<path d="M0 23H500M0 42H500M0 61H500" stroke="#2b4659" fill="none" stroke-width="1"/>
      ${['#60e7ce', '#ffb777']
        .map(
          (c, i) => `<g transform="translate(${250 * i} 0)">
        <path d="${line}Z" fill="${c}" fill-opacity=".19"/>
        <path d="${line}" stroke="${c}" stroke-width="1.75" fill="none" vector-effect="non-scaling-stroke"/>
        <path d="M${d} 3V62" stroke="${c}" stroke-opacity=".45" stroke-dasharray="3 3"/>
      </g>`,
        )
        .join('')}`;
  }
  function plot(m, head, j, t) {
    const base = m.prior[j],
      current = m.conditional[j],
      values = head?.[j] || [];
    const lo = Math.floor((Math.min(...base, ...current, ...values, 0) - 2) / 10) * 10;
    const hi = Math.ceil((Math.max(...base, ...current, ...values) + 3) / 10) * 10;
    const x = (p) => 36 + p * 3.34,
      y = (v) => 12 + (91 * (hi - v)) / (hi - lo);
    const curve = (arr) => path([...arr, arr[0]].map((v, i) => [x(i), y(v)]));
    const obs = values
      .map((v, i) => `<circle cx="${x(prefix[i])}" cy="${y(v)}" r="3.1" fill="#ffc18d" stroke="#543c29"/>`)
      .join('');
    const grid = [lo, (lo + hi) / 2, hi]
      .map(
        (v) =>
          `<text x="28" y="${y(v) + 4}" text-anchor="end">${v}°</text><path d="M36 ${y(v)}H370" stroke="#314758" />`,
      )
      .join('');
    return `<g fill="#a6bbc9" font-size="11">
       ${grid}
       ${[0, 25, 50, 75, 100].map((p) => `<text x="${x(p)}" y="122" text-anchor="middle">${p}${p === 100 ? '%' : ''}</text>`).join('')}
       ${head ? `<rect x="36" y="6" width="83.5" height="98" fill="#fcb765" opacity=".07"/><path d="M119.5 6V104" stroke="#efb57a" stroke-dasharray="3 4" opacity=".8"/>` : ''}
       <path d="${curve(current)}L370 103H36Z" fill="#63ddce" opacity=".07"/>
       ${head ? `<path d="${curve(base)}" stroke="#cad5ed" stroke-width="1.4" fill="none" stroke-dasharray="4 3"/>` : ''}
       <path d="${curve(current)}" stroke="#64e1d0" stroke-width="2.3" fill="none"/>${obs}
       <title>${keys(t)[j]}</title></g>`;
  }

  function create(dialog, l, st, options = {}) {
    const { t } = l,
      root = dialog.querySelector('#rn-lab');
    const el = (k) => root.querySelector('#rn-' + k);
    const btn = (k) => root.querySelector('[data-rn="' + k + '"]');
    const controls = new AbortController(),
      signal = controls.signal;
    const on = (target, event, cb) => target.addEventListener(event, cb, { signal });
    const active = st.result.current;
    const incoming = options?.speed != null ? options : S.WorldStride.sample(active, st.minute)?.group.model;
    const v = incoming?.speed ?? 12.6;
    const wind = incoming?.wind ?? S.Dynamics.windAt(active, st.minute)?.u ?? 0;
    const win = F.windowFor(active, st.minute);
    const pace = el('speed'),
      position = el('phase'),
      duration = el('duration');
    pace.value = clip(v, 9, 16.2).toFixed(1);
    duration.max = win.max;
    duration.value = win.duration;
    const group = T.group(pace.valueAsNumber, wind);
    const s = {
      group,
      baseline: group,
      mode: 4,
      opacity: 1,
      side: options?.side === 1 ? 1 : 0,
      joint: 1,
      phase: clip(options?.phase ?? 14, 0, 100),
      vector: true,
      trace: true,
      rate: 0,
    };
    const fields = keys(t).map((_, j) => prefix.map((_, i) => el('in-' + j + '-' + i)));
    let head = null,
      preview = null,
      playing = false,
      dirty = false,
      anim = 0,
      tab = 0,
      paint = 0,
      stamp = 0,
      high = 0,
      branchTimer = 0,
      revision = 0;
    const mark = (k, idx) =>
      root
        .querySelectorAll('[data-rn="' + k + '"]')
        .forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.i === idx)));
    const toggle = (k) => btn(k).setAttribute('aria-pressed', String(s[k]));
    const text = (k, str) => {
      const node = el(k);
      if (node.textContent !== str) node.textContent = str;
    };
    const render = S.GaitScene.create(
      root,
      s,
      request,
      (joint, side) => {
        s.side = side;
        s.trace = true;
        toggle('trace');
        pick(joint);
        if (tab === 2) page(0);
      },
      signal,
    );
    function page(i) {
      mark('tab', i);
      tab = i;
      ['motion', 'observations', 'study'].forEach((k, j) => (el(k).hidden = i !== j));
      el('prediction').hidden = i === 2;
      root.querySelector('.rn-scroll').scrollTop = 0;
    }
    function draw(quick = false) {
      if (signal.aborted) return;
      const { group, phase } = s,
        m = group.model,
        f = m.force(phase);
      const p = R.loop(phase - 50 * s.side);
      const flex = R.at(m.conditional[s.joint], p);
      text(
        'contact',
        f.side === 'R'
          ? t('오른발 접지', 'Right stance')
          : f.side === 'L'
            ? t('왼발 접지', 'Left stance')
            : t('공중', 'Flight'),
      );
      el('contact').dataset.side = f.side || '';
      text('ms', Math.round((phase * 1200) / m.cadence) + ' ms');
      text('load', f.vertical.toFixed(2) + ' × BW');
      const ap =
        f.forward < -0.005
          ? t('제동', 'Braking')
          : f.forward > 0.005
            ? t('추진', 'Propulsion')
            : t('앞뒤', 'Fore–aft');
      text('ap', ap + ' ' + Math.abs(f.forward).toFixed(2) + ' × BW');
      text('phase-pct', phase.toFixed(1) + '%');
      text('angle', flex.toFixed(1) + '°');
      position.value = phase;
      el('now').style.left = phase + '%';
      el('cursor').style.left = (36 + 3.34 * (phase === 100 && s.side === 0 ? 100 : p)) / 3.8 + '%';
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
        }, 165);
      });
    }
    function tick(now) {
      if (!playing || signal.aborted) return;
      const delta = stamp ? now - stamp : 0;
      if (!stamp || delta >= (render.info().software ? 34 : 15)) {
        stamp = now;
        s.phase = R.loop(s.phase + (Math.min(delta, 140) * [0.25, 0.5, 1][s.rate] * s.group.model.cadence) / 1200);
        draw(true);
      }
      anim = requestAnimationFrame(tick);
    }
    function play(flag) {
      cancelAnimationFrame(anim);
      clearTimeout(high);
      const node = btn('play');
      playing = flag;
      stamp = 0;
      node.innerHTML = icon(playing ? 'pause' : 'play', 17);
      node.setAttribute('aria-pressed', String(flag));
      node.title = node.ariaLabel = playing ? t('멈춤', 'Pause') : t('재생', 'Play');
      if (flag) anim = requestAnimationFrame(tick);
      else request();
    }
    function pick(j) {
      s.joint = j;
      mark('joint', j);
      const m = s.group.model;
      el('chart').innerHTML = plot(m, head, j, t);
      el('chart').setAttribute('aria-label', keys(t)[j] + t('의 한 주기 각도', ' angle for one cycle'));
      const [a, b] = el('key').children;
      a.dataset.side = s.side ? 'L' : 'R';
      a.querySelector('span').textContent =
        (s.side ? t('왼발', 'Left') : t('오른발', 'Right')) +
        ' · ' +
        (j === 2 ? t('발등굽힘', 'Dorsiflexion') : t('굽힘', 'Flexion'));
      b.textContent = head
        ? t('● 입력   ┄ 속도만  ━ 갱신', '● Input  ┄ Speed  ━ Updated')
        : t('착지부터 다음 착지까지', 'Strike to next strike');
      el('diff').hidden = !head;
      if (head) {
        const diff = m.conditional[j].map((v, k) => v - m.prior[j][k]);
        let i = 26;
        for (let k = 27; k < 100; k++) if (Math.abs(diff[k]) > Math.abs(diff[i])) i = k;
        text(
          'diff',
          t(
            `26~99%에서 가장 큰 차이 · ${i}% 지점 ${diff[i] > 0 ? '+' : ''}${diff[i].toFixed(1)}°`,
            `Largest difference in 26–99% · ${diff[i] > 0 ? '+' : ''}${diff[i].toFixed(1)}° at ${i}%`,
          ),
        );
      }
      request();
    }
    function branch() {
      preview = null;
      const box = el('branch');
      el('apply').disabled = true;
      if (!win.max || !duration.validity.valid) {
        box.textContent = win.max
          ? t(`다음 운동 전까지 1~${win.max}분을 선택하세요.`, `Choose 1–${win.max} min before the next activity.`)
          : t('시뮬레이션의 마지막 시점입니다.', 'The simulation has ended.');
        return;
      }
      const mins = duration.valueAsNumber;
      try {
        preview = F.branch(st, pace.valueAsNumber, mins);
        const { before, after } = preview.preview;
        const start = st.minute,
          end = start + mins;
        const compare = (key) => {
          const val = (r) => Math.round(r.data[key][end] - (key === 'steps' ? r.data[key][start] : 0));
          return `<strong>${val(before)} <span>→</span> ${val(after)}</strong>`;
        };
        const action = win.active
          ? l.eventName(win.active.kind) + ' → ' + l.eventName('run')
          : t('달리기 추가', 'Add run');
        box.innerHTML = `<p>${l.at(st.start, start)}–${l.at(st.start, end)} · ${action}</p>
       <div class="rn-between"><span>${t('구간 걸음 수', 'Steps in interval')}</span>${compare('steps')}</div>
       <div class="rn-between"><span>${t('종료 심박수', 'End pulse')} · bpm</span>${compare('hr')}</div>
       <small>${t('기존 환경과 구간 밖의 일정은 유지합니다.', 'Keeps weather and activities outside this interval.')}</small>`;
        el('apply').disabled = false;
      } catch (e) {
        preview = null;
        box.textContent =
          e.message === 'unchanged'
            ? t(
                '같은 속도로 달리는 구간입니다. 속도를 바꿔 비교하세요.',
                'Already running at this speed. Try a different speed.',
              )
            : t(
                '현재 일정에서 이 구간을 바꿀 수 없습니다.',
                'This interval cannot be changed in the current schedule.',
              );
      }
    }

    function fill(source) {
      // Keep full precision for every untouched field, including CSV values.
      fields.forEach((row, j) =>
        row.forEach((node, k) => {
          node.dataset.value = String(source[j][k]);
          node.value = Number(source[j][k].toFixed(2));
          node.dataset.display = node.value;
        }),
      );
      dirty = false;
    }
    function rebuild() {
      const speed = pace.valueAsNumber;
      s.baseline = T.group(speed, wind);
      s.group = head ? T.group(speed, wind, head) : s.baseline;
      const m = s.group.model;
      if (!head && !dirty) fill(m.baseline);
      text('kmh', speed.toFixed(1));
      const seconds = Math.round(3600 / speed);
      text('pace', Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' / km');
      const limited = (v < 9 || v > 16.2) && speed === clip(v, 9, 16.2);
      text(
        'source',
        (limited
          ? t(`입력 ${v} km/h · 경계값 사용`, `${v} km/h input · nearest limit`)
          : t('평지 · 27명 집단 추정', 'Level · 27-runner fit')) +
          ' · ' +
          (wind
            ? (wind > 0 ? t('맞바람 ', 'Headwind ') : t('뒷바람 ', 'Tailwind ')) + Math.abs(wind) + ' m/s'
            : t('무풍', 'Still air')),
      );
      el('force').innerHTML = forcePlot(m);
      text('tempo', Math.round(120000 / m.cadence) + ' ms ' + t('/ 주기', '/ cycle'));
      const step = 60000 / m.cadence;
      text('stat0', m.cadence.toFixed(1));
      text('stat1', Math.round(2 * m.duty * step) + ' ms');
      text('stat2', (((speed / 3.6) * step) / 1000).toFixed(2) + ' m');
      text('stat3', Math.round((1 - 2 * m.duty) * step) + ' ms');
      text('basis', head ? t('각도 입력 반영', 'Angle-conditioned') : t('속도 기반 예측', 'Speed estimate'));
      if (!dirty)
        text(
          'status',
          head
            ? m.rms > 12
              ? t(
                  '기준과 차이가 큽니다. 자세 보정 범위를 벗어날 수 있습니다.',
                  'Large deviation from the speed model. The pose may hit display limits.',
                )
              : t(
                  '입력과 수정하지 않은 초깃값을 함께 반영했습니다.',
                  'Applied the entries, including any unchanged defaults.',
                )
            : t('관절각을 바꾸거나 CSV를 여세요.', 'Edit angles or load a CSV.'),
        );
      pick(s.joint);
      clearTimeout(branchTimer);
      el('apply').disabled = true;
      preview = null;
      branchTimer = setTimeout(branch, 90);
    }
    function observe(rows) {
      const invalid = fields.flat().find((e) => !e.validity.valid);
      if (invalid && !rows) {
        invalid.reportValidity();
        text(
          'status',
          t('18개 각도를 모두 −180~180°로 입력하세요.', 'Enter 18 angles in the range −180 to 180°.'),
        );
        return;
      }
      const angles =
        rows ||
        fields.map((row) =>
          row.map((input) =>
            input.value === input.dataset.display ? Number(input.dataset.value) : input.valueAsNumber,
          ),
        );
      revision++;
      const baseline = s.group.model.baseline;
      if (angles.every((row, j) => row.every((v, k) => Math.abs(v - baseline[j][k]) < 1e-6))) {
        head = null;
        dirty = false;
        rebuild();
        text(
          'status',
          t(
            '입력과 속도별 기본값이 같아 기존 예측을 유지합니다.',
            'Inputs match the speed estimate. The forecast is unchanged.',
          ),
        );
        return;
      }
      head = angles;
      fill(head);
      play(false);
      if (R.loop(s.phase - 50 * s.side) <= 25) s.phase = R.loop(60 + 50 * s.side);
      rebuild();
    }
    function seek(phase) {
      play(false);
      s.phase = phase;
      request();
    }
    on(root, 'click', (e) => {
      const b = e.target.closest('button[data-rn]');
      if (!b) return;
      const k = b.dataset.rn,
        i = Number(b.dataset.i);
      if (k === 'tab') page(i);
      else if (k === 'layer') {
        s.mode = [4, 1, 2, 3][i];
        mark(k, i);
        request();
      } else if (k === 'joint') pick(i);
      else if (k === 'flip') {
        s.side = 1 - s.side;
        pick(s.joint);
      } else if (k === 'vector' || k === 'trace') {
        s[k] = !s[k];
        toggle(k);
        request();
      } else if (k === 'play') play(!playing);
      else if (k === 'prev' || k === 'next') seek(R.loop(s.phase + (k === 'prev' ? -1 : 1)));
      else if (k === 'rate') {
        s.rate = i;
        mark('rate', i);
      } else if (k === 'fit') observe();
      else if (k === 'load') el('file').click();
      else if (k === 'clear') {
        revision++;
        head = null;
        dirty = false;
        rebuild();
      } else render.adjust(k);
    });
    on(root, 'input', (e) => {
      const input = e.target;
      if (input === position) seek(input.valueAsNumber);
      else if (input === pace) rebuild();
      else if (input === duration) {
        clearTimeout(branchTimer);
        branch();
      } else if (input.id.startsWith('rn-in-')) {
        dirty = true;
        revision++;
        text(
          'status',
          t('변경한 각도는 예측 갱신을 누르면 반영됩니다.', 'Press Update forecast to apply these edits.'),
        );
      }
    });
    on(el('chart'), 'click', (e) => {
      const r = el('chart').getBoundingClientRect();
      const p = clip((((e.clientX - r.left) * 380) / r.width - 36) / 3.34, 0, 100);
      seek(s.side ? R.loop(p + 50) : p);
    });
    on(el('file'), 'change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = '';
      const token = ++revision;
      try {
        if (file.size > 16384) throw new Error('size');
        const rows = F.read(await file.text());
        if (!signal.aborted && token === revision) observe(rows);
      } catch {
        if (!signal.aborted && token === revision)
          text(
            'status',
            t(
              '양식과 같은 6개 행을 사용하세요. 최대 16 KiB입니다.',
              'Use the six rows in the template, up to 16 KiB.',
            ),
          );
      }
    });
    const observer = new ResizeObserver(request);
    observer.observe(el('model'));
    mark('layer', 0);
    mark('rate', s.rate);
    toggle('vector');
    toggle('trace');
    s.joint = options?.joint ?? 1;
    page(options?.tab ?? 0);
    rebuild();
    play(false);
    return {
      trial: () => preview,
      records(example = false) {
        const content = example ? F.template(head || s.group.model.baseline) : F.csv(s.group, head);
        const name = example ? 'run-angle-input.csv' : 'run-cycle.csv';
        return { name, blob: new Blob([content], { type: 'text/csv;charset=utf-8' }) };
      },
      dispose() {
        controls.abort();
        observer.disconnect();
        cancelAnimationFrame(anim);
        cancelAnimationFrame(paint);
        clearTimeout(high);
        clearTimeout(branchTimer);
        render.dispose();
      },
    };
  }
  S.RunLab = Object.freeze({ markup, create });
})(globalThis);
