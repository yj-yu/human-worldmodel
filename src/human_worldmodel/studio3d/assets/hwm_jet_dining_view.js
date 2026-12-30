/* A short wall-time window onto both days. Its clocks and poses are
 * illustrative. The meal trace, dose, and collection time stay fixed. */
(function (S) {
  'use strict';
  const arms = ['a', 'b'],
    camera = ['state', 'bite', 'mouth'],
    portions = ['grams', 'held', 'mouth', 'taken'];
  const colors = ['#7be6d3', '#ffce86'];
  function markup({ t }, b) {
    const label = [t('한입', 'Bite'), t('손', 'Hand'), t('입안', 'In mouth'), t('삼킨 양', 'Swallowed')];
    const lens = (k, name) => b('food-' + k, name, 'aria-pressed="false"');
    const step = (k, name, sign) => b('food-' + k, sign, 'aria-label="' + name + '" title="' + name + '"');
    return {
      button: b('dine', t('한입', 'Bites'), 'hidden'),
      nav: `<div class="jb-layers jb-lenses">
    ${b('food-exit', t('← 하루', '← Day'))}
    ${lens('state', t('자세', 'Pose'))}
    ${lens('bite', t('한입', 'Bite'))}
    ${lens('mouth', t('입안', 'Mouth'))}
    <span class="jb-spacer"></span>
    ${step('prev', t('앞 동작', 'Previous action'), '‹')}
    <span id="jt-b-food-index"></span>
    ${step('next', t('다음 동작', 'Next action'), '›')}
   </div>`,
      caption: `<div class="jb-phases"><span id="jt-b-food-a-phase"></span><span id="jt-b-food-b-phase"></span></div>`,
      cue: `<div class="jb-cues">
     ${b('food-touch', t('닿기', 'Touch'))}
     ${b('food-chew', t('씹기', 'Chew'))}
     ${b('food-swallow', t('삼킴', 'Swallow'))}
   </div>`,
      speed: `<select id="jt-b-food-speed" aria-label="${t('한입 재생 속도', 'Bite speed')}">
    ${[0.25, 0.5, 1, 2].map((r) => S.JetMarkup.opt(r, r + '×')).join('')}
   </select>`,
      rows: `<div class="jb-measures">
     <div class="jb-line"><b class="jb-sub">${t('현재 한입 · 모의 동작', 'Current bite · illustrative')}</b>
     <span class="jb-spacer"></span>${b('motion-save', t('동작 CSV', 'Bite CSV'))}</div>
     ${portions.map((k, i) => `<div class="jb-row"><span>${label[i]} <i>g</i></span>${['a', 'b', 'd'].map((a) => `<span id="jt-b-food-${a}-${k}"></span>`).join('')}</div>`).join('')}
     <p>${t('위 숫자와 곡선은 앞니 사이 거리(mm)입니다. 동작을 바꿔도 분 단위 섭취 계산은 유지됩니다.', 'Numbers over the bodies and curves show incisor gap (mm). Poses do not change the minute-by-minute intake model.')}</p>
    </div>`,
      note: `<p>${t('한입 동작은 각 식사의 시간과 양으로 구성한 예시입니다. 두 몸을 같은 시각에 관찰하며 다른 동작과 겹치는 한입은 건너뜁니다. 한입량을 배정할 수 없으면 —로 표시합니다. 입안 모형에서 음식의 크기는 무게를 의미하지 않습니다.', 'Bites illustrate each meal at the same wall time. A conflict with another activity can hide a bite. A dash means no assigned amount. Food marker size does not encode weight.')}</p>`,
    };
  }
  function plot(canvas, window, at) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 100 || h < 32) return;
    const c = S.JetDraw.init(canvas, w, h);
    if (canvas.parentElement.style.getPropertyValue('--jb-gutter') !== '23px')
      canvas.parentElement.style.setProperty('--jb-gutter', '23px');
    const { start, end, lines } = window;
    const length = w - 35,
      span = end - start,
      axis = h > 56 ? 19 : 3;
    const X = (t) => 23 + (length * (t - start)) / span,
      unit = (h - axis) / 2;
    for (let i = 0; i < 2; i++) {
      const floor = unit * (i + 1) - 3;
      const color = colors[i],
        line = lines[i];
      c.fillStyle = color;
      c.textAlign = 'left';
      c.fillText(i ? 'B' : 'A', 3, floor - unit * 0.4);
      c.fillStyle = '#203e51';
      c.fillRect(23, floor, length, 1);
      c.lineWidth = 1.5;
      c.strokeStyle = color;
      c.beginPath();
      let open = false;
      for (let j = 0; j < line.length; j++) {
        const gap = line[j];
        if (gap == null) {
          open = false;
          continue;
        }
        const x = 23 + (length * j) / (line.length - 1),
          y = floor - (unit - 6) * Math.min(1, gap / 17);
        if (!open) c.moveTo(x, y);
        else c.lineTo(x, y);
        open = true;
      }
      c.stroke();
    }
    if (axis > 3) {
      c.font = '11px system-ui,sans-serif';
      c.fillStyle = '#aac5d8';
      c.fillText('+0 s', 23, h - 8);
      c.textAlign = 'center';
      c.fillText('+' + (span / 2).toFixed(1) + ' s', 23 + length / 2, h - 8);
      c.textAlign = 'right';
      c.fillText('+' + span.toFixed(1) + ' s', w - 11, h - 8);
    }
    c.fillStyle = '#eefaff';
    c.fillRect(X(at) - 0.7, 0, 1.4, h - axis);
  }
  function interval(clock, slot) {
    const { start, end } = slot;
    const n = Math.ceil((end - start) * 42);
    const lines = arms.map((k) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const t = start + (i / n) * (end - start);
        const p = clock[k].clock.at(t);
        return p?.read(t).gap;
      }),
    );
    return { ...slot, lines };
  }
  function create({ t, panel, get, put, press, slide, seek, tab, time, refresh, pause }) {
    let clock,
      slot,
      idx,
      range,
      end,
      lens = 'bite';
    const active = () => (slot ? lens : null);
    const point = (value) => range.start + (value / 1000) * (range.end - range.start);
    const clamp = (value) => (slot ? S.JetDraw.clip(value, slot.start, slot.end) : value);
    const stage = {
      reach: t('가져오기', 'Reach'),
      bite: t('앞니 접촉', 'Bite'),
      chew: t('씹기', 'Chew'),
      swallow: t('삼킴', 'Swallow'),
      rest: t('휴식', 'Rest'),
      seated: t('대기', 'Rest'),
      drink: t('물 마시기', 'Drink'),
      neutral: t('대기', 'Rest'),
    };
    const speed = get('food-speed');
    function setLens(k) {
      lens = k;
      panel.dataset.dining = k;
      for (const q of camera) press('food-' + q, q === k);
    }
    function choose(next) {
      idx = clock.slots.indexOf(next);
      slot = next;
      range = interval(clock, slot);
      put('food-index', idx + 1 + '/' + clock.slots.length);
      get('food-prev').disabled = idx === 0;
      get('food-next').disabled = idx === clock.slots.length - 1;
      slide.max = 1000;
    }
    function exit() {
      if (!slot) return;
      pause();
      range = slot = null;
      delete panel.dataset.dining;
      for (const k of arms) {
        for (const suffix of ['Stage', 'Bite', 'Gap', 'Dose']) delete panel.dataset[k + suffix];
      }
      slide.max = end;
      put('start', t('식사 시작', 'Meal start'));
    }
    function update(pair, at) {
      end = pair.a.plan.end;
      // Build the short clock only for meals with an available hand motion.
      clock = S.JetDining.create(pair, clock);
      get('dine').hidden = !clock;
      if (!clock) exit();
      if (!slot) return;
      const closest =
        clock.slots.find((s) => Math.abs(s.touch - slot.touch) < 1e-6 && at >= s.start && at <= s.end) ??
        clock.choose(at);
      if (closest) choose(closest);
      else exit(); // An edit removed the only action at this time.
    }
    function command(k, at) {
      if (k === 'dine' && clock) {
        pause();
        setLens('bite');
        speed.value = '1';
        choose(clock.choose(at) ?? clock.initial);
        put('start', t('처음', 'Start'));
        tab('chart');
        seek(slot.touch);
        get('food-bite').focus({ preventScroll: true });
        return true;
      }
      if (!slot) return false;
      if (k === 'pin') {
        exit();
        return false;
      }
      if (k === 'start') {
        seek(slot.start);
        return true;
      }
      if (!k.startsWith('food-')) return false;
      k = k.slice(5);
      if (k === 'exit') {
        exit();
        refresh();
        get('dine').focus({ preventScroll: true });
      } else if (camera.includes(k)) {
        setLens(k);
        refresh();
      } else if (k === 'next' || k === 'prev') {
        const next = clock.slots[idx + (k === 'next' ? 1 : -1)];
        if (next) {
          choose(next);
          seek(next.touch);
        }
      } else if (['touch', 'chew', 'swallow'].includes(k)) {
        const target = clock.jump(slot, k);
        if (target != null) seek(target);
      }
      return true;
    }
    function draw(at) {
      const frame = clock.at(at);
      const describe = ({ phase: q, clip, body }) => {
        if (!q) return stage[body.posture] ?? stage.neutral;
        const title = stage[q.stage] + (q.stage === 'chew' ? ' ' + q.ordinal + '/' + q.count : '');
        return (clip.dose ? clip.i + 1 + '/' + clip.plan.count : t('예시', 'Example')) + ' · ' + title;
      };
      for (const k of arms) {
        const f = frame[k],
          q = f.phase;
        panel.dataset[k + 'Stage'] = q?.stage ?? f.body.posture;
        panel.dataset[k + 'Bite'] = f.clip ? f.clip.i + 1 : '';
        panel.dataset[k + 'Gap'] = q?.gap ?? '';
        panel.dataset[k + 'Dose'] = f.clip?.dose?.grams ?? '';
        put(k + '-score', q ? q.gap.toFixed(1) : '—');
        put(k + '-unit', q ? t('mm · 앞니', 'mm gap') : '');
        put('food-' + k + '-phase', describe(f));
      }
      for (const k of portions) {
        const [a, b] = arms.map((id) => (k === 'grams' ? frame[id].clip?.dose?.grams : frame[id].phase?.[k]));
        put('food-a-' + k, S.JetBranchScene.number(a ?? null, 2));
        put('food-b-' + k, S.JetBranchScene.number(b ?? null, 2));
        put('food-d-' + k, S.JetBranchScene.number(a == null || b == null ? null : b - a, 2, true));
      }
      put('kind', slot.a && slot.b ? 'A + B' : slot.a ? 'A' : 'B');
      put('now', time(at));
      get('start').disabled = at <= slot.start;
      slide.value = ((at - slot.start) / (slot.end - slot.start)) * 1000;
      slide.setAttribute(
        'aria-valuetext',
        time(at) + ' · A ' + describe(frame.a) + ' · B ' + describe(frame.b),
      );
      plot(get('plot'), range, at);
      return clock.poses(frame, lens);
    }
    function limits() {
      return slot ? { start: slot.start, end: slot.end, speed: Number(speed.value) } : null;
    }
    const csv = (at) => S.JetDining.csv(clock, slot, at);
    return { command, draw, active, limits, update, exit, point, clamp, csv };
  }
  S.JetDiningView = Object.freeze({ markup, create });
})(globalThis.HWMStudio);
