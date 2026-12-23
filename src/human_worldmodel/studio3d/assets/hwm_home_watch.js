/* The watch is an observation layer. Its eight-second replay is independent
 * of the simulation clock. It can revisit a completed minute but cannot
 * commit, seek or advance actions in the apartment. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    O = S.HomeOptics;
  const methods = [
    ['맥파', 'Optical'],
    ['동작 보정', 'Discount'],
    ['운동 학습', 'Learned'],
  ];
  // Participant-averaged MAE, source and reproduction in tools/evidence/OPTICAL.md.
  const scores = {
    overall: [15, 64697, 17.96, 16.3, 18.48, 23.47],
    cycling: [15, 3478, 29.4, 23.35, 31.09, 23.11],
    driving: [15, 6846, 12.62, 12.41, 12.76, 22.23],
    lunch: [14, 13550, 12.99, 12.19, 13.07, 23.51],
    sitting: [15, 4573, 2.83, 4.69, 2.83, 42.95],
    stairs: [15, 3242, 37, 33.02, 39.93, 21.51],
    table_soccer: [15, 2316, 29.18, 27.16, 29.24, 20.77],
    transition: [15, 17495, 21.96, 19.34, 22.5, 19.72],
    walking: [14, 4696, 28.95, 24.7, 29.92, 14.89],
    working: [14, 8501, 8.35, 9.5, 8.5, 28.68],
    exercise: [8, 3320, 47.72, 52.16, 49.5, 23.88],
  };
  // Reference-aware lower bound, then weighted percentage of windows in which both miss by >10 bpm.
  const limits = {
    overall: [12.46, 29.91],
    cycling: [19.39, 31.88],
    driving: [8.98, 24.11],
    lunch: [8.96, 24.48],
    sitting: [2.26, 5.39],
    stairs: [26.55, 52.72],
    table_soccer: [23.26, 61.07],
    transition: [14.93, 37.59],
    walking: [19.83, 47.48],
    working: [6.11, 15.6],
    exercise: [35.8, 57.58],
  };
  const activity = {
    overall: ['일상 전체', 'All activities'],
    sitting: ['앉아서 읽기', 'Reading seated'],
    walking: ['걷기', 'Walking'],
    stairs: ['계단', 'Stairs'],
    working: ['책상 작업', 'Working'],
    cycling: ['자전거', 'Cycling'],
    lunch: ['점심시간', 'Lunch'],
    driving: ['운전', 'Driving'],
    table_soccer: ['테이블 축구', 'Table soccer'],
    transition: ['활동 전환', 'Transition'],
    exercise: ['운동 자료 · 내부 평가', 'Exercise · internal'],
  };
  function request(raw) {
    const s = raw
      .trim()
      .replace(/[.?!]+$/u, '')
      .toLowerCase();
    const match =
      /^(?:(?:내\s*)?(?:손목\s*시계|스마트\s*워치|손목\s*맥박)(?:로)?(?:\s*(?:심박수?|맥박))?(?:\s*(?:측정(?:해\s*줘)?|확인|보기|재기|보여\s*줘|재\s*줘|봐))?|(?:(?:open|inspect|check|show(?: me)?)\s+)?(?:(?:the|my)\s+)?(?:wrist\s*watch|pulse watch|smart\s*watch|wrist pulse))(.*)$/u.exec(
        s,
      );
    if (!match) return;
    const rest = match[1].trim();
    if (!rest) return {};
    if (
      /^(?:(?:(?:운동|생활|심박)\s*)?기록(?:\s*(?:보기|보여\s*줘|확인))?|(?:pulse |exercise )?(?:timeline|history))$/u.test(
        rest,
      )
    )
      return { history: true };
    const speed = /(?:분당\s*(\d{1,3})\s*회|(\d{1,3})\s*(?:rpm|cycles?\/min))/iu;
    const noise = /(?:(?:흔들림|잡음|motion|artifact)\s*)?(\d{1,3})\s*%/iu;
    const beat = rest.match(speed),
      relative = rest.match(noise);
    if (
      rest
        .replace(speed, '')
        .replace(noise, '')
        .replace(/[,\s·]/gu, '') ||
      (!beat && !relative)
    )
      return;
    const cadence = beat ? Number(beat[1] ?? beat[2]) : 114,
      artifact = relative ? Number(relative[1]) : 120;
    if (cadence < 40 || cadence > 210 || artifact > 200) throw new RangeError('wristRange');
    return { cadence, artifact };
  }
  function trigger(t, btn) {
    const icon =
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><path d="m8 5 1-3h6l1 3M8 19l1 3h6l1-3M8 12h2l1-2.8 2 5.6 1-2.8h2M21 11v2"/></svg>';
    return btn(
      'wrist',
      t('손목시계로 맥박 보기 (H)', 'Inspect wristwatch pulse (H)'),
      icon + '<span>' + t('시계', 'Watch') + '</span>',
      'hm-glass',
      'id="hm-wrist-start" aria-controls="hm-wrist-panel" aria-expanded="false"',
    );
  }
  function markup(t, btn) {
    const b = (id, name, body = name, extra = '') => btn('wrist-' + id, name, body, '', extra);
    const title = t('손목시계', 'Wristwatch');
    const icon = S.WorldView.icon;
    const line = (id, name, lo, hi) =>
      `<label for="hm-wrist-${id}"><span>${name}</span><input type="range" id="hm-wrist-${id}" min="${lo}" max="${hi}" step="1"/><output id="hm-wrist-${id}-v"></output></label>`;
    return `<button type="button" data-hm="wrist-next" id="hm-wrist-flat" hidden aria-label="${t('시계를 눌러 추정법 바꾸기', 'Tap the watch to change estimator')}"><canvas id="hm-wrist-dial" width="512" height="512"></canvas></button>
   <section id="hm-wrist-panel" hidden class="hm-glass" aria-label="${title}">
    <header><strong>${title}</strong><small id="hm-wrist-time"></small>
     ${b('view', t('손목과 상체 시점 전환', 'Switch wrist and upper body views'), t('상체', 'Pose'), 'aria-pressed="false"')}
     ${b('csv', t('합성 파형 내려받기', 'Save simulated waveforms'), 'CSV')}
     ${b('close', t('손목시계 닫기 (H)', 'Close wristwatch (H)'), icon('close', 15))}</header>
    <div id="hm-wrist-tabs">
      ${b('waves', t('선택한 8초 파형', 'Selected eight seconds'), t('8초 파형', '8s signal'), 'aria-pressed="true"')}
      ${b('history', t('생활 시각별 맥박 비교', 'Explore the day minute by minute'), t('생활 기록', 'History'), 'aria-pressed="false"')}
      ${b('study', t('공개 연구의 심전도 기준 오차 보기', 'See errors against published ECG references'), t('실측 오차', 'Study errors'), 'aria-pressed="false"')}
    </div>
    <div class="hm-wrist-stats">
     <span>${t('가상 신체', 'Body model')}<b id="hm-wrist-hr"></b></span>
     <span>${t('시계 추정', 'Watch estimate')}<b id="hm-wrist-bpm"></b></span>
     <span>${t('차이', 'Difference')}<b id="hm-wrist-gap"></b></span>
    </div>
    <div id="hm-wrist-method">${O.types.map((k, i) => b(k, t(...methods[i]), '', 'aria-pressed="false"')).join('')}</div>
    <section id="hm-wrist-demo">
     <div class="hm-wrist-plot">
       <div><span id="hm-wrist-legend"></span>${b('power', t('파형과 주파수 보기 전환', 'Switch between waves and spectra'), t('주파수', 'Spectra'), 'aria-pressed="false"')}</div>
       <canvas width="696" height="150" id="hm-wrist-chart" role="img"></canvas>
       <div class="hm-wrist-ruler"><span></span><span></span><span></span></div>
     </div>
     <div id="hm-wrist-limits">
      ${line('artifact', t('흔들림', 'Motion'), 0, 200)}
      ${line('cadence', t('진동수', 'Cadence'), 40, 210)}
      ${line('at', t('몸 시각', 'Body time'), 0, 1)}
     </div>
     <div id="hm-wrist-tools">
       ${b('play', t('8초 합성 파형 재생 또는 정지', 'Play or pause eight synthetic seconds'), '', 'aria-pressed="false"')}
       ${b('steady', t('흔들림 끄기', 'No motion'), t('고정', 'Steady'))}
       ${b('shake', t('흔들림 120% 가정', 'Assume motion at 120%'), t('흔들기', 'Shake'))}
       ${b('sync', t('흔들림을 가상 맥박에 맞추기', 'Match the simulated pulse'), t('맥박에 맞춤', 'Match pulse'))}
     </div>
     <p id="hm-wrist-note"></p>
    </section>
    ${S.HomeWatchReview.markup(t, b)}
    <section id="hm-wrist-results" hidden>
     <select id="hm-wrist-study" aria-label="${t('연구 자료와 활동', 'Dataset and activity')}">${Object.entries(
       activity,
     )
       .map(([k, n]) => `<option value="${k}">${t(...n)}</option>`)
       .join('')}</select>
     <p id="hm-wrist-sample"></p>
     <div id="hm-wrist-bars">${[...methods, ['학습군 중앙값', 'Training median']].map((n, i) => `<span>${t(...n)}<i></i><b id="hm-wrist-val-${i}"></b></span>`).join('')}</div>
     <p id="hm-wrist-finding"></p>
     <p id="hm-wrist-limit"></p>
     ${S.WorldView.research(t, 'wrist')}
    </section>
    <div class="hm-wrist-foot">
     <small>${t('모의 신호 · 생활 일시정지', 'Synthetic · day paused')}</small>
     <small id="hm-wrist-csv-note"></small>
    </div>
   </section>`;
  }

  function create({ scope, t, signal, save, redraw, interactive }) {
    const $ = (id) => scope.querySelector('#hm-wrist-' + id),
      b = (k) => scope.querySelector('[data-hm="wrist-' + k + '"]');
    const mark = (k, flag) => b(k).setAttribute('aria-pressed', String(flag));
    const panel = $('panel'),
      dial = $('dial'),
      sheet = $('results');
    let state,
      read,
      index,
      token = 0,
      key = 'optical',
      wide = false,
      power = false;
    let progress = 1,
      elapsed = 8,
      playing = false,
      flat = false,
      lastFrame = -1;
    const minute = () => state.minute - state.at + index;
    const clock = () => S.WorldView.clock(minute());
    const phase = () => Math.min(1, elapsed / 8);
    const review = S.HomeWatchReview.create({
      $,
      b,
      t,
      signal,
      redraw,
      change(i, next) {
        if (panel.hidden) return;
        if (next) {
          read = next;
          index = i;
          $('at').value = String(i);
          $('artifact').value = String(read.artifact);
          $('cadence').value = String(read.cadence);
        }
        values();
        interactive();
      },
    });
    function synth() {
      index = Math.min(state.at, $('at').valueAsNumber);
      read = O.sample({
        hr: state.data.hr[index],
        breaths: state.data.breaths[index],
        cadence: $('cadence').valueAsNumber,
        artifact: $('artifact').valueAsNumber,
      });
      for (const k of ['at', 'cadence', 'artifact']) {
        const value = k === 'at' ? clock() : read[k] + (k === 'artifact' ? '%' : t('회/분', '/min'));
        $(k + '-v').textContent = value;
        $(k).setAttribute('aria-valuetext', value);
      }
      values();
    }
    function paint() {
      S.HomeDial.display(dial, read, key, clock(), phase(), review.dial);
      if (!review.active) S.HomeDial.chart($('chart'), read, phase(), power);
      token++;
    }
    function values() {
      const delta = read[key] - read.hr,
        warning = Math.abs(delta) > 10;
      panel.dataset.warn = String(warning);
      $('time').textContent = clock();
      $('hr').textContent = read.hr.toFixed(1);
      $('bpm').textContent = read[key];
      $('gap').textContent = (delta >= 0.05 ? '+' : '') + (Math.abs(delta) < 0.05 ? '0.0' : delta.toFixed(1));
      $('time').title = t('선택한 생활 시각', 'Selected body time');
      for (const [i, k] of O.types.entries()) {
        mark(k, k === key);
        b(k).textContent = t(...methods[i]) + ' ' + read[k];
      }
      if (review.active) review.update(key);
      const labels = power
        ? [t('심박', 'Body'), t('가속도', 'Accel'), t('맥파', 'Optical')]
        : [t('원맥파', 'Pulse'), t('동작', 'Motion'), t('합성', 'Mixed')];
      $('legend').innerHTML = labels.map((item) => `<span>${item}</span>`).join('');
      $('chart').setAttribute(
        'aria-label',
        labels.join(' · ') + t(' 상대 크기', ' relative amplitude') + ' · ' + (power ? '40–210 bpm' : '8 s'),
      );
      const labelsX = power ? ['40', '125', '210 bpm'] : ['0', '4', '8 s'];
      for (const [i, el] of [...$('demo').querySelectorAll('.hm-wrist-ruler span')].entries())
        el.textContent = labelsX[i];
      b('power').textContent = power ? t('파형', 'Waves') : t('주파수', 'Spectra');
      mark('power', power);
      mark('view', wide);
      b('view').textContent = wide ? t('손목', 'Wrist') : t('상체', 'Pose');
      const mode =
        key === 'learned'
          ? read.change
            ? t('학습 모형은 보정값을 골랐습니다.', 'The selector chose discount.')
            : t('학습 모형은 원래 추정값을 골랐습니다.', 'The selector kept optical.')
          : key === 'discount'
            ? t(
                '가속도와 겹치는 주파수의 비중을 낮춥니다.',
                'Shared movement frequencies receive less weight.',
              )
            : wide
              ? t('손목으로 돌아가면 시계를 직접 누를 수 있습니다.', 'Return to Wrist to tap the dial.')
              : t('시계 화면을 눌러 추정법을 바꿔 보세요.', 'Tap the dial to switch methods.');
      const note =
        read.hr < O.first || read.hr > O.last
          ? t('모형 심박이 추정 범위 40–210 bpm 밖입니다.', 'Body rate outside the 40–210 bpm search band.')
          : mode;
      $('note').textContent =
        note +
        ' ' +
        t('흔들림은 맥파 기본 진폭 대비 비율입니다.', 'Motion is relative to the pulse fundamental.');
      paint();
    }
    function play(value) {
      playing = value;
      if (playing && elapsed >= 8) elapsed = 0;
      mark('play', playing);
      b('play').textContent = playing
        ? t('일시정지', 'Pause')
        : elapsed > 0 && elapsed < 8
          ? t('이어보기', 'Resume')
          : t('8초 재생', 'Play 8s');
      lastFrame = -1;
    }
    function evidence() {
      const name = $('study').value,
        [people, n, ...mae] = scores[name],
        isExercise = name === 'exercise';
      const source = isExercise ? 'PhysioNet' : 'PPG-DaLiA';
      $('sample').textContent =
        source +
        ' · ' +
        people +
        t('명 · ', ' people · ') +
        n.toLocaleString('en-US') +
        t('구간\n평균 절대오차 (bpm)', ' windows\nMean absolute error (bpm)');
      for (const [i, value] of mae.entries()) {
        const el = $('val-' + i);
        el.textContent = value.toFixed(2);
        el.previousElementSibling.style.setProperty('--extent', value * 2 + '%');
      }
      const [best, both] = limits[name];
      $('limit').textContent = t(
        `사후 분석에서 두 후보 모두 10 bpm 넘게 틀린 비율은 ${both.toFixed(2)}%였습니다. 정답에 더 가까운 후보를 매번 골라도 평균 절대오차는 ${best.toFixed(2)} bpm입니다.`,
        `Post hoc, both peaks missed by over 10 bpm in ${both.toFixed(2)}% of windows after weighting. Even the closer peak in each window gave ${best.toFixed(2)} bpm mean absolute error.`,
      );
      $('finding').textContent = isExercise
        ? t(
            '운동 자료에서 한 명씩 뺀 뒤 학습하고 해당 사람을 평가했습니다.',
            'Each person was evaluated with a fit trained on the others.',
          )
        : t(
            '일상 전체에서 학습 방식은 단순 맥파보다 오차가 0.52 bpm 컸습니다. 집단 평균으로 내 시계의 오차를 알 수는 없습니다.',
            'Across all activities the learned method added 0.52 bpm of error versus optical. These group means do not predict your watch error.',
          );
    }
    function tab(mode) {
      const log = mode === 'history',
        results = mode === 'study';
      panel.scrollTop = 0;
      elapsed = 8;
      play(false);
      review.hide();
      sheet.hidden = !results;
      $('demo').hidden = mode !== 'waves';
      for (const name of ['waves', 'history', 'study']) mark(name, mode === name);
      const title = log
        ? t('모의 생활 기록 내려받기', 'Export simulated history')
        : t('합성 파형 내려받기', 'Save simulated waveforms');
      b('csv').setAttribute('aria-label', title);
      b('csv').title = title;
      $('csv-note').textContent = log
        ? t('CSV · 1분 간격', 'CSV · 1 min step')
        : t('CSV · 8초 파형', 'CSV · 8s signal');
      if (results) evidence();
      if (log) review.show(state.shown, index);
      else synth();
      redraw();
    }
    function show(scene, options, reduced, plan) {
      state = scene;
      flat = plan;
      wide = false;
      power = false;
      key = 'optical';
      elapsed = 8;
      progress = reduced || plan ? 1 : 0;
      $('at').max = String(state.at);
      $('at').value = String(state.at);
      $('at').parentElement.hidden = !state.at;
      $('cadence').value = String(options?.cadence ?? 114);
      $('artifact').value = String(options?.artifact ?? 0);
      panel.hidden = false;
      scope.dataset.wrist = 'true';
      $('start').setAttribute('aria-expanded', 'true');
      $('flat').hidden = !plan;
      b('view').hidden = plan;
      $('study').value = 'overall';
      $('force').value = '120';
      index = state.at;
      tab(options?.history ? 'history' : 'waves');
      if (flat) place(null, null, scope.clientWidth, scope.clientHeight, true);
      redraw();
    }
    function hide() {
      if (panel.hidden) return;
      playing = false;
      panel.hidden = true;
      review.hide();
      $('flat').hidden = true;
      $('start').setAttribute('aria-expanded', 'false');
      delete scope.dataset.wrist;
      state = read = null;
    }
    function command(k) {
      if (panel.hidden) return;
      if (k === 'csv') {
        if (review.active) {
          const blob = review.download();
          if (blob) save(blob, 'synthetic-wrist-history.csv');
          return;
        }
        return save(O.csv(read, minute(), key), 'synthetic-wrist-8s.csv');
      }
      if (['history', 'waves', 'study'].includes(k)) return tab(k);
      if (review.command(k)) return;
      if (k === 'view' && !flat) wide = !wide;
      if (k === 'play') play(!playing);
      if (k === 'power') power = !power;
      if (k === 'next') key = O.types[(O.types.indexOf(key) + 1) % 3];
      if (O.types.includes(k)) key = k;
      if (k === 'sync' || k === 'shake' || k === 'steady') {
        $('artifact').value = k === 'steady' ? '0' : '120';
        if (k === 'sync') $('cadence').value = String(Math.round(read.hr));
        synth();
      } else values();
      redraw();
    }
    function advance(dt, reduced, blocked) {
      if (panel.hidden) return false;
      if (blocked) {
        review.play(false);
        play(false);
        return false;
      }
      if (progress < 1) {
        progress = reduced ? 1 : Math.min(1, progress + Math.min(dt, 0.19) / 0.84);
        return progress < 1 || playing || review.active;
      }
      if (review.active) return review.advance(dt, blocked);
      if (!playing) return false;
      elapsed = Math.min(8, elapsed + Math.min(dt, 0.35));
      if (elapsed === 8) play(false);
      const f = Math.floor(elapsed * 20);
      if (f !== lastFrame) {
        paint();
        lastFrame = f;
      }
      return playing;
    }
    function place(scene, portrait, w, h, reduced) {
      const r = scope.getBoundingClientRect(),
        card = panel.getBoundingClientRect();
      const side = card.width <= w * 0.55;
      const top = side ? 30 : 12,
        bottom = side ? 22 : r.bottom - card.top + 10;
      const frame = { top, bottom, left: 10, right: side ? r.right - card.left + 12 : 10 };
      if (flat) {
        const diameter = Math.max(42, Math.min(h - top - bottom - 26, w - frame.right - 45, 469));
        Object.assign($('flat').style, {
          width: diameter + 'px',
          height: diameter + 'px',
          left: (w - frame.right + 10) / 2 + 'px',
          top: (top + h - bottom) / 2 + 'px',
        });
        return;
      }
      const sample = Math.round(phase() * (O.size - 1));
      const wave = reduced || !playing ? 0 : read.arm[sample];
      const limb = S.HomeWatchRig.pose(scene, progress, wave);
      scene.wrist = { dial, token, limb, progress, wide, wave };
      scene.portrait = { ...portrait, frame };
      scene.follow = true;
      scene.plan = false;
    }
    for (const k of ['at', 'cadence', 'artifact'])
      $(k).addEventListener(
        'input',
        () => {
          if (!panel.hidden) {
            synth();
            interactive();
          }
        },
        { signal },
      );
    const reflow = new ResizeObserver(() => {
      if (panel.hidden) return;
      if (flat) place(null, null, scope.clientWidth, scope.clientHeight, true);
      redraw();
    });
    reflow.observe(panel);
    reflow.observe(scope);
    signal.addEventListener('abort', () => reflow.disconnect(), { once: true });
    $('study').addEventListener(
      'change',
      () => {
        evidence();
        redraw();
      },
      { signal },
    );
    return {
      show,
      hide,
      advance,
      place,
      command,
      get active() {
        return !panel.hidden;
      },
      get wide() {
        return wide;
      },
    };
  }
  S.HomeWatch = Object.freeze({ markup, trigger, create, request });
})(globalThis);
