/* Two independent positions are exposed during one bed visit. The main
 * slider is in world seconds. The short film slider seeks the pose even
 * when a whole hour fits in a few pixels. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const labels = {
    walk: ['침대 옆 걷기', 'Walking'],
    turn: ['방향 전환', 'Turning'],
    lower: ['걸터앉기', 'Sit down'],
    slip: ['신발 벗기', 'Shoes off'],
    lie: ['눕기', 'Lie down'],
    cover: ['이불 덮기', 'Covers'],
    rest: ['수면', 'Sleep'],
    open: ['이불 걷기', 'Uncover'],
    sit: ['일어나 앉기', 'Sit up'],
    dress: ['신발 신기', 'Shoes on'],
    rise: ['일어서기', 'Stand up'],
  };
  const cues = ['lower', 'slip', 'lie', 'cover', 'rest', 'sit', 'rise'];
  const signals = ['hr', 'stroke', 'o2Pulse'];
  function credit(t) {
    return (
      t('손목 맥박 자료 사용', 'Contains information from') +
      ' Walch · Motion and heart rate from a wrist-worn wearable and labeled sleep from polysomnography · PhysioNet 1.0.0 · doi.org/10.13026/hmhs-py35 · ODC-By 1.0 · opendatacommons.org/licenses/by/1-0/'
    );
  }
  function notes(t) {
    return t(
      '수면 중 맥박 목표를 3.48 bpm 낮춥니다. 같은 밤의 깨어 있던 구간과 비교한 21명 평균입니다. 검증한 다른 10명 중 3명은 잠든 동안 맥박이 더 낮지 않았습니다.',
      'The sleep target drops 3.48 bpm, the mean contrast to wake on the same night for 21 people. Mean pulse stayed level or rose during sleep for three of ten other people.',
    );
  }
  function pulseMarkup(t, btn) {
    const tabs = [t('심박수', 'Pulse'), t('1회 박출량', 'Stroke vol.'), t('산소맥', 'O₂ pulse')];
    const pick = [t('기본', 'Default'), t('수면 효과', 'Sleep effect')];
    const action = (key, title, text = '', attrs = '') =>
      btn('bp-' + key, title, text, '', 'id="hm-bp-' + key + '" ' + attrs);
    return `<section id="hm-bp" hidden aria-label="${t('수면 맥박 비교', 'Compare sleep pulse')}">
      <div class="hm-bp-tabs">${signals.map((name, i) => action(name, tabs[i], tabs[i] + ' <b></b>', 'aria-pressed="false"')).join('')}</div>
      <div id="hm-bp-charts">
        ${pick.map((title, i) => action(i, title, title + ' <b></b>', 'aria-pressed="false"')).join('')}
        <label id="hm-bp-plot">
        <svg viewBox="0 0 140 38" preserveAspectRatio="none" aria-hidden="true">
         <path d="M1 19 H139" stroke="#71879055" stroke-dasharray="2 4"/>
         <path id="hm-bp-base" fill="none" stroke="#ffc990" stroke-width="1.7" vector-effect="non-scaling-stroke"/>
         <path id="hm-bp-sleep" fill="none" stroke="#84f7cf" stroke-width="1.7" vector-effect="non-scaling-stroke"/>
         <path id="hm-bp-tick" d="M0 0V38" stroke="#eedfd0" stroke-width="1.2"/>
        </svg>
        <span id="hm-bp-scale"></span>
        <input type="range" id="hm-bp-seek" min="0" max="15" step="1" aria-label="${t('잠든 직후의 분 선택', 'Seek a minute just after bedtime')}"/>
        </label>
      </div>
      <div class="hm-bp-controls">
        <span id="hm-bp-adjust">${t('안정 시', 'Rest')}
          ${action('down', t('안정 시 심박수 1 낮추기', 'Reduce resting pulse by 1'), '−')}
          <output id="hm-bp-rest"></output>
          ${action('up', t('안정 시 심박수 1 높이기', 'Raise resting pulse by 1'), '+')}
        </span>
        <span id="hm-bp-mode"></span>
        ${action('csv', t('두 조건 CSV 저장', 'Save both conditions as CSV'), 'CSV')}
        ${action('help', t('수면 맥박 근거와 가정', 'Sleep pulse evidence and assumptions'), '?', 'aria-expanded="false" aria-controls="hm-bp-note"')}
      </div>
      <div id="hm-bp-note" hidden>
       <p>${notes(t)} ${t(
         '두 조건 모두 잠든 것으로 계산합니다. 차이는 목표 맥박의 변화와 그에 따른 박동당 혈액량과 산소량입니다. 혈류량과 산소 소비율은 고정한 계산입니다.',
         'Both conditions assume sleep. Only the pulse target changes. Volume and oxygen per beat use the same blood flow and oxygen consumption.',
       )}</p>
       <p>${t(
         '다시 보기의 조절은 저장되지 않습니다. 실제 일정은 시계 → 수면 맥박 실험에서 하루 전체에 적용합니다. 개인 예측이 아닙니다.',
         'Replay changes are temporary. Use Time → Sleep pulse experiment to recalculate your day. This is not a personal forecast.',
       )}</p>
       ${S.WorldView?.research?.(t, 'nocturnal') || ''}
       ${S.WorldView?.research?.(t, 'turn') || ''}
       <p>${credit(t)}</p>
      </div>
    </section>`;
  }
  // Both arms contain the *same sleep event*. Re-solve the same day
  // changing only the optional pulse offset. Numeric controls belong
  // exclusively to replay, which has no commit callback.
  function study($, t, original, row, review, choose, save, redraw) {
    const panel = $('bp'),
      trigger = $('bp-toggle'),
      H = S.HomeDay;
    const { at, end } = row;
    const span = Math.min(end - at, 15);
    const initial = original.person.sleepPulse ? 1 : 0;
    let index = initial,
      key = 'hr',
      minute = at,
      ref = original.person.hr,
      pair = null;
    trigger.hidden = false;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    const el = (s) => $('bp-' + s);
    const value = (i, name = key, time = minute) => pair[i].run.data[name][time];
    const number = (x, k) => x.toFixed(k === 'o2Pulse' ? 2 : 1);
    const label = (x, k) => number(x, k) + (k === 'hr' ? ' bpm' : ' mL');
    const selected = (b, on) => b.setAttribute('aria-pressed', String(on));
    function update(tick) {
      minute = tick;
      if (panel.hidden) return;
      panel.dataset.minute = String(minute);
      panel.dataset.signal = key;
      panel.dataset.effect = String(index);
      for (const name of signals) {
        const b = el(name);
        b.querySelector('b').textContent = label(value(index, name), name);
        selected(b, name === key);
        const title = b.title + ' ' + b.querySelector('b').textContent;
        b.setAttribute('aria-label', title);
      }
      for (let i = 0; i < 2; i++) {
        const b = el(i);
        b.querySelector('b').textContent = number(value(i), key);
        b.setAttribute('aria-label', b.title + ' ' + label(value(i), key));
        selected(b, index === i);
      }
      const x = minute - at;
      el('tick').setAttribute('visibility', x <= span ? 'visible' : 'hidden');
      el('tick').setAttribute('transform', 'translate(' + (1 + (138 * Math.min(x, span)) / span) + ',0)');
      const slider = el('seek');
      slider.value = String(Math.min(x, span));
      slider.setAttribute(
        'aria-valuetext',
        slider.value + t('분', ' min') + ' · ' + label(value(index, key, at + Number(slider.value)), key),
      );
    }
    function plot() {
      const lines = pair.map((d) => d.run.data[key].slice(at, at + span + 1));
      const lo = Math.min(...lines[0], ...lines[1]);
      const hi = Math.max(...lines[0], ...lines[1]);
      const spread = Math.max(hi - lo, key === 'o2Pulse' ? 0.15 : 2);
      lines.forEach((line, i) => {
        const path = Array.from(
          line,
          (v, j) =>
            (j ? 'L' : 'M') +
            (1 + (138 * j) / span).toFixed(2) +
            ' ' +
            (19 - (29 * (v - (hi + lo) / 2)) / spread).toFixed(2),
        );
        el(i ? 'sleep' : 'base').setAttribute('d', path.join(''));
      });
      update(minute);
    }
    function prepare() {
      pair = [false, true].map((on) => H.sleepModel(original, on, ref));
      el('rest').textContent = Number(ref.toFixed(1)) + ' bpm';
      el('down').disabled = ref <= S.Dynamics.profile.hr.min;
      el('up').disabled = ref >= S.Dynamics.profile.hr.max;
      el('seek').max = String(span);
      el('scale').textContent = '0 – ' + span + t('분', ' min');
      el('adjust').hidden = !review;
      el('mode').textContent = review
        ? t('미리 보기', 'Preview')
        : t('기록은 선택한 설정 유지', 'Follows day settings');
      for (let i = 0; i < 2; i++) el(i).disabled = !review;
      plot();
    }
    function csv() {
      const lines = [
        'elapsed_min,minute_of_day,resting_bpm,base_bpm,sleep_bpm,base_stroke_ml,sleep_stroke_ml,base_o2_ml_per_beat,sleep_o2_ml_per_beat',
      ];
      for (let i = at; i <= end; i++) {
        lines.push(
          [
            i - at,
            (original.start + i) % 1440,
            ref,
            ...signals.flatMap((name) => [0, 1].map((j) => value(j, name, i).toFixed(6))),
          ].join(','),
        );
      }
      return new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    }
    function command(k) {
      if (k === 'toggle') {
        panel.hidden = !panel.hidden;
        trigger.setAttribute('aria-expanded', String(!panel.hidden));
        el('note').hidden = true;
        el('help').setAttribute('aria-expanded', 'false');
        if (!panel.hidden) prepare();
        else if (review) {
          ref = original.person.hr;
          index = initial;
          pair = null;
          choose(original);
        }
      } else if (panel.hidden) return;
      else if (k === 'help') {
        el('note').hidden = !el('note').hidden;
        el('help').setAttribute('aria-expanded', String(!el('note').hidden));
      } else if (k === 'csv') save(csv(), 'sleep-pulse.csv');
      else if (signals.includes(k)) {
        key = k;
        plot();
      } else if (review && ['0', '1', 'up', 'down'].includes(k)) {
        if (k === 'up' || k === 'down') {
          const { min, max } = S.Dynamics.profile.hr;
          ref = Math.min(max, Math.max(min, Number((ref + (k === 'up' ? 1 : -1)).toFixed(1))));
          prepare();
        } else index = Number(k);
        choose(pair[index]);
        update(minute);
      }
      redraw();
    }
    return { update, command };
  }
  function markup(t, btn) {
    return `<div id="hm-bed-motion" hidden>
       <div class="hm-bed-stops">${cues.map((k) => btn('move-' + k, t(...labels[k]), '', '', 'id="hm-move-' + k + '" aria-pressed="false"')).join('')}
         ${btn('move-speed', t('침대 동작 재생 속도', 'Bed playback speed'), '1×', '', 'id="hm-move-speed"')}
       </div>
       <label for="hm-bed-phase">${t('동작', 'Motion')}</label>
       <input type="range" id="hm-bed-phase" min="0" max="10000" step="1" value="0" aria-label="${t('침대 동작 탐색', 'Seek bed motion')}"/>
       <output for="hm-bed-phase" id="hm-bed-film"></output>
        ${pulseMarkup(t, btn)}
      </div>`;
  }
  function start($, t, sleep) {
    $('bed-motion').hidden = false;
    $('move-slip').hidden = sleep;
    for (const id of ['lie', 'cover', 'sit']) $('move-' + id).hidden = !sleep;
    $('move-rise').hidden = sleep;
    const label = sleep ? t(...labels.rest) : t('휴식', 'Rest');
    const rest = $('move-rest');
    rest.textContent = label;
    rest.title = label;
    rest.setAttribute('aria-label', label);
  }
  function update($, t, phase, { times, rate }) {
    const { stage, u } = S.HomeBed.progress(times, phase);
    const film = $('bed-phase');
    const title = stage === 'rest' ? $('move-rest').textContent : t(...labels[stage]);
    const rotation = ['lie', 'sit'].includes(stage)
      ? ' · ' + t('허리 회전 ', 'Waist rotation ') + Math.round(100 * S.HomeBed.amount(stage, u)) + '%'
      : '';
    const text = title + rotation;
    const speed = $('move-speed');
    if (speed.textContent !== rate + '×') {
      speed.textContent = rate + '×';
      speed.setAttribute('aria-label', t('침대 동작 재생 속도 ', 'Bed playback speed ') + speed.textContent);
    }
    if ($('going').textContent !== text) $('going').textContent = text;
    if (film.dataset.stage !== stage) {
      film.dataset.stage = stage;
      for (const id of cues) $('move-' + id).setAttribute('aria-pressed', String(id === stage));
    }
    const at = (phase * times.length).toFixed(2) + t('초', ' s');
    $('bed-film').textContent = at;
    film.value = String(Math.round(phase * 10000));
    film.setAttribute('aria-valuetext', text + ' · ' + at);
  }
  S.HomeBedView = Object.freeze({ markup, start, update, study, credit, notes });
})(globalThis);
