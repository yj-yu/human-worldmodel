/* A scratchpad for the ordinary apartment command. All user text stays in
 * input values or text nodes. No saved state is read or written here. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    C = S.HomeComposer,
    V = S.WorldView;
  function fmt(n, d = 1) {
    if (!Number.isFinite(n)) return '—';
    const fixed = n.toFixed(d);
    return Number(fixed) === 0 ? (0).toFixed(d) : fixed;
  }
  function difference(v, metric, digits, t, unit = '') {
    if (v == null) return 'Δ —';
    const s = fmt(v, digits);
    const label = metric === 'urinePct' ? t('%p', 'pp') : unit;
    return 'Δ ' + (Number(s) > 0 ? '+' : '') + s + (label ? ' ' + label : '');
  }
  const volume = (n) => (n > 0 && n < 0.05 ? '<0.05 mL' : String(+n.toFixed(1)) + ' mL');
  function contents(q, metric, t) {
    if (q.mgDl === null) return t('빈 방광 · 농도 없음', 'Empty bladder · no concentration');
    const n = metric === 'urinePct' ? fmt(q.mg, 2) + ' mg' : fmt(q.urinePct, 5) + '% w/v';
    return [n, volume(q.ml), fmt(q.mgDl, 2) + ' mg/dL'].join(' · ');
  }
  function drawSeries(parent, path, id) {
    const make = (tag, attrs) => {
      const node = document.createElementNS(parent.namespaceURI, tag);
      for (const [key, v] of Object.entries(attrs)) node.setAttribute(key, v);
      node.setAttribute('class', id);
      parent.append(node);
    };
    make('path', { d: path.line });
    for (const [cx, cy, i] of path.marks) make('circle', { cx, cy, r: 4, 'data-at': i });
  }
  function point(dot, x, y, v) {
    dot.style.display = v === null ? 'none' : '';
    dot.setAttribute('cx', x);
    if (v !== null) dot.setAttribute('cy', y(v));
  }
  const ranges = C.ranges;
  function button(key, name, icon = '', extra = '') {
    return `<button type="button" data-co="${key}" ${extra}>${icon ? V.icon(icon, 15) : ''}<span>${name}</span></button>`;
  }
  const lanes = [
    ['map', '동선과 몸', 'Route', 'film'],
    ['intake', '한입 추적', 'Bites', 'meal'],
    ['sample', '요당 추적', 'Urine glucose', 'void'],
    ['air', '공기 지도', 'Room air', 'wind'],
    ['face', '코앞 공기', 'At the nose', 'portrait'],
  ];
  function markup(t) {
    const [first, ...others] = S.Foods.labels;
    const meal = (id) => `<option value="${id}">${t(...S.Foods.record(id).name)}</option>`;
    const action = ([key, ko, en]) => button('add-' + key, t(ko, en), key);
    return `<div id="hm-compose" data-state="empty">
     <div class="hc-intro"><label for="hc-words">${t('하고 싶은 일', 'What to do')}</label>
       ${button('undo', t('되돌리기', 'Undo'), 'undo', 'disabled')}
       ${button('clear', t('지우기', 'Clear'), 'close', 'disabled')}
     </div>
     <textarea rows="2" maxlength="480" id="hc-words" autocomplete="off" spellcheck="false" placeholder="${t('아래에서 행동을 더하거나 직접 적어 보세요', 'Add actions below or write a plan')}"></textarea>
     <details id="hc-catalog" open><summary>${t('음식과 행동 추가', 'Add food and activities')}</summary>
     <div class="hc-food">
       <select id="hc-dish" aria-label="${t('음식 선택', 'Choose food')}">${meal(first) + others.map(meal).join('')}</select>
       ${button('dish', t('음식 추가', 'Add food'), 'meal')}
     </div>
     <div class="hc-actions">
       ${C.actions.slice(0, 6).map(action).join('')}
     </div>
     <details class="hc-more">
       <summary>${t('다른 행동과 환경', 'More actions and settings')}</summary>
       <div class="hc-actions">${C.actions.slice(6).map(action).join('')}</div>
     </details>
     </details>
     <div id="hc-slots" hidden></div>
     <div id="hc-hold" hidden>
       <span class="hc-a">A</span><span id="hc-saved"></span>
       ${button('restore', t('불러오기', 'Recall'), 'back')}${button('release', t('해제', 'Unpin'), 'close')}
     </div>
     <p id="hc-note" role="status"></p>
     <section id="hc-result" hidden aria-label="${t('가상 예측', 'Simulated forecast')}">
       <div class="hc-title"><b id="hc-time"></b>${button('pin', t('A로 고정', 'Pin as A'), 'pin')}${button('csv', 'CSV', 'data', 'hidden')}${button('pair', t('나란히 보기', 'Side by side'), 'pair', 'hidden')}</div>
       <div class="hc-route"><div id="hc-path"></div>${button('sweep', t('변화 지도', 'Explore'), 'chart', 'hidden')}</div>
       <div class="hc-keys" role="group" aria-label="${t('바꿔 볼 지표', 'Compare a measurement')}">
        ${C.metrics.map(([key, label, en]) => button('key-' + key, t(label, en))).join('')}
       </div>
       <div class="hc-signal">
        <div id="hc-values"></div>
        <div class="hc-graph">
          <svg viewBox="0 0 360 86" aria-hidden="true" preserveAspectRatio="none">
           <path stroke="#c7e1ff19" d="M3 8H357M3 43H357M3 78H357"/>
           <path id="hc-area"></path>
           <g id="hc-lines"></g>
           <path id="hc-cursor" stroke-width="1" stroke="#f6fcffb8"></path>
           <circle id="hc-ref" fill="#ffd694" r="3.6"/><circle id="hc-dot" fill="#9bffe0" r="3.6"/>
          </svg>
          <input id="hc-seek" type="range" min="0" step="1" aria-label="${t('계획 시작 후 경과 시간', 'Minutes since plan start')}">
        </div>
        <div class="hc-legend"><span id="hc-elapsed"></span><span id="hc-high"></span></div>
         <div id="hc-mix" hidden></div>
       </div>
       <p id="hc-adjust" hidden></p>
       <div id="hc-sample" hidden></div>
       <p id="hc-warning" hidden></p>
     </section>
     <div id="hc-footer">
       ${button('review', t('계획 확인', 'Review'), 'check', 'disabled')}
       <select id="hc-layer" aria-label="${t('미리 볼 화면', 'Preview layer')}" hidden>
         ${lanes.map(([id, k, e]) => `<option value="${id}">${t(k, e)}</option>`).join('')}
       </select>
       ${button('preview', t('미리 보기', 'Preview'), 'play', 'hidden')}
     </div>
   </div>`;
  }
  function create(
    host,
    { l, record, player, initial, errorText, confirm, remember, largeMeal, save, compare },
  ) {
    const { t } = l;
    const el = (k) => host.querySelector('#hc-' + k);
    const btn = (k) => host.querySelector('[data-co="' + k + '"]');
    const say = (k, v) => {
      if (el(k).textContent !== v) el(k).textContent = v;
    };
    const raw = el('words');
    const history = [];
    let current = null,
      held = null,
      aligned = null,
      metric = 'glucose',
      view = 'map',
      pointer = Infinity;
    let edits = [],
      generation = 0,
      timer = 0,
      closed = false,
      focus = null,
      sweep = null;
    const clock = (p, min) => l.at(p.start.start, p.start.at + min);
    const minutes = (x) => x + t('분', ' min');
    function mark(label) {
      const tag = document.createElement('b');
      tag.textContent = label;
      tag.className = label === 'A' ? 'hc-a' : 'hc-b';
      return tag;
    }
    function badge(k, msg, parent) {
      const line = document.createElement('div');
      const title = document.createElement('span');
      title.textContent = msg;
      if (k) line.append(mark(k));
      line.append(title);
      parent.append(line);
      return line;
    }
    function samples() {
      const box = el('sample');
      box.replaceChildren();
      const metrics = held ? [held, current] : [current];
      box.hidden = !metrics.some((p) => p.samples.length);
      if (box.hidden) return;
      for (const [i, p] of metrics.entries()) {
        const last = p.samples.at(-1);
        const label = held ? (i ? 'B' : 'A') : '';
        if (!last) {
          badge(label, t('배뇨 없음', 'No void'), box);
          continue;
        }
        const stamp = l.at(p.start.start, last.at);
        const n = p.samples.length;
        const info = n > 1 ? t(n + '번째 배뇨', 'Void ' + n) : t('배뇨', 'Void');
        const row = badge(label, stamp + ' · ' + info + ' ' + volume(last.ml), box);
        const text = document.createElement('strong');
        text.textContent =
          last.ml > 0
            ? t('요당 ', 'Glucose ') +
              last.mgDl.toFixed(2) +
              ' mg/dL · ' +
              last.weightVolumePct.toFixed(5) +
              '% w/v'
            : '–';
        row.append(text);
      }
    }

    let drawPoint = () => {};
    function graph() {
      const values = C.values(aligned, metric);
      const { length } = aligned;
      const [, , , unit, digits] = C.metrics.find((r) => r[0] === metric);
      for (const [key] of C.metrics) btn('key-' + key).setAttribute('aria-pressed', key === metric);
      const read = (v) => fmt(v, digits);
      const scale = C.scale(values, metric);
      const x = (i) => 5 + (350 * i) / Math.max(1, length);
      const y = (v) => 43 - 70 * scale(v);
      const lines = el('lines');
      lines.replaceChildren();
      for (const [i, row] of values.entries()) {
        const b = i === values.length - 1;
        const path = C.path(row, x, y, 86);
        drawSeries(lines, path, b ? 'hc-b' : 'hc-a');
        if (b) el('area').setAttribute('d', path.area);
      }
      const mix = el('mix');
      mix.hidden = !C.urinary(metric);
      const seek = el('seek');
      seek.max = length;
      seek.disabled = !length;
      el('ref').style.display = held ? '' : 'none';
      say('high', t('최고 ', 'Peak ') + values.map((v) => read(v.peak)).join(' / ') + ' ' + unit);
      drawPoint = () => {
        const at = Math.min(pointer, length);
        seek.value = at;
        const px = x(at);
        el('cursor').setAttribute('d', 'M' + px + ' 0V86');
        const labels = el('values');
        labels.replaceChildren();
        mix.replaceChildren();
        for (const [i, v] of values.entries()) {
          const b = i === values.length - 1;
          const dot = el(b ? 'dot' : 'ref');
          point(dot, px, y, v.series[at]);
          const label = held ? (b ? 'B' : 'A') : '';
          badge(label, read(v.series[at]) + (v.series[at] === null ? '' : ' ' + unit), labels);
          if (v.mix) {
            const q = v.mix[at];
            const row = badge(label, contents(q, metric, t), mix);
            if (q.voided > 0) {
              row.dataset.before = 'true';
              const small = document.createElement('small');
              small.textContent =
                t('○ 배뇨 직전', '○ Before void') + ' · ' + t('배뇨 후 ', 'After ') + volume(q.after);
              row.append(small);
            }
          }
        }
        if (held) {
          const delta = document.createElement('strong');
          delta.textContent = difference(C.gap(...values.map((v) => v.series[at])), metric, digits, t);
          labels.append(delta);
        } else {
          const start = document.createElement('strong');
          start.textContent = t('시작 ', 'Start ') + read(values[0].first);
          labels.append(start);
        }
        if (!mix.hidden && lines.querySelector('circle')) {
          const small = document.createElement('small');
          small.textContent = t(
            '○ 배뇨 직전 · 빈 방광은 농도 없음',
            '○ Before void · no concentration when empty',
          );
          mix.append(small);
        }
        const different = held && clock(held, at) !== clock(current, at);
        say(
          'elapsed',
          (different ? 'A ' + clock(held, at) + ' · B ' : '') + clock(current, at) + ' · +' + minutes(at),
        );
        seek.setAttribute(
          'aria-valuetext',
          el('elapsed').textContent +
            ' · ' +
            Array.from([...labels.children, ...mix.children], (child) => child.textContent).join(' · '),
        );
        Object.assign(host.dataset, {
          elapsed: at,
          metric,
          value: values.at(-1).series[at] ?? '',
          peak: values.at(-1).peak ?? '',
          reference: held ? (values[0].series[at] ?? '') : '',
        });
      };
      drawPoint();
    }
    function measures() {
      aligned = C.align(current, held);
      const { items, length } = aligned;
      const { track } = current;
      const start = clock(current, 0);
      say(
        'time',
        (held ? 'B  ' : '') +
          start +
          ' – ' +
          clock(current, current.length) +
          '  ·  ' +
          track.metres.toFixed(1) +
          ' m',
      );
      const places = track.stops.map((s) =>
        s.step.job.id === 'walk'
          ? S.HomeView.walkName(s.step.job.input.area, t)
          : S.HomeMap.station(s.step.job.id)
            ? S.HomeView.place(s.step.job.id, t)
            : t('시간 보내기', 'Wait'),
      );
      say('path', places.join('  →  '));
      btn('sweep').hidden = !edits.length;
      btn('sweep').disabled = false;
      btn('pin').hidden = !!held;
      btn('pair').hidden = btn('csv').hidden = !held;
      const warning = [held, current].some((p) => p && largeMeal(p.start, p.result.jobs));
      el('warning').hidden = !warning;
      if (warning)
        say('warning', t('큰 섭취량은 검증 범위 밖입니다.', 'Large meals exceed the validation range.'));
      const pad = items.findIndex((x) => x.rest > 0);
      el('adjust').hidden = !held;
      if (held) {
        const tag = pad === 0 ? 'A' : 'B';
        const note =
          pad >= 0
            ? t(
                '그래프에서 ' + tag + '에 휴식 ' + items[pad].rest + '분을 더했습니다.',
                'Graph adds ' + items[pad].rest + ' min of rest to ' + tag + '.',
              )
            : t('A와 B의 길이가 같습니다.', 'A and B have equal duration.');
        say('adjust', t('Δ는 같은 경과 시간의 B−A입니다. ', 'Δ is B−A at the same elapsed minute. ') + note);
      }
      host.dataset.duration = current.length;
      host.dataset.horizon = length;
      host.dataset.void = current.samples.at(-1)?.weightVolumePct ?? '';
      samples();
      graph();
      const layer = el('layer');
      const food = current.length > 0 && S.HomeIntake.choices(track).length > 0;
      const choices = {
        map: true,
        intake: food,
        sample: !!current.samples.length,
        air: !!current.length,
        face: !!current.length,
      };
      for (const opt of layer.options) opt.hidden = opt.disabled = !choices[opt.value];
      layer.value = choices[view] ? view : 'map';
      el('result').hidden = !current.length;
      layer.hidden = btn('preview').hidden = false;
    }
    function controls() {
      const box = el('slots');
      box.replaceChildren();
      edits = C.slots(raw.value);
      box.hidden = !edits.length;
      for (const [i, slot] of edits.entries()) {
        const [min, max, step, ko, en] = ranges[slot.kind];
        const line = document.createElement('div');
        const label = document.createElement('label');
        const range = document.createElement('input');
        range.type = 'range';
        range.id = 'hc-slot-' + i;
        label.htmlFor = range.id;
        label.textContent = slot.raw;
        const note = document.createElement('output');
        note.setAttribute('for', range.id);
        const low = Math.min(min, slot.value);
        range.min = low;
        range.max = Math.max(max, slot.value);
        range.step = Number.isInteger(slot.value) ? ((slot.value - low) % step === 0 ? step : 1) : 0.01;
        range.value = slot.value;
        const display = () => {
          const s = edits[i];
          label.textContent = s.raw;
          const description = raw.value.slice(Math.max(0, s.start - 14), s.end + 14);
          label.title = description;
          range.setAttribute('aria-label', description);
          note.textContent = s.value + ' ' + t(ko, s.kind === 'pieces' && s.value === 1 ? 'piece' : en);
          range.setAttribute('aria-valuetext', note.textContent);
        };
        display();
        const less = document.createElement('button'),
          more = document.createElement('button');
        for (const [btn, sign] of [
          [less, -1],
          [more, 1],
        ]) {
          btn.type = 'button';
          btn.textContent = sign < 0 ? '−' : '+';
          btn.setAttribute(
            'aria-label',
            t(ko, en) + t(sign < 0 ? ' 줄이기' : ' 늘리기', sign < 0 ? ' less' : ' more'),
          );
          btn.addEventListener('click', () => {
            const before = range.value;
            if (sign < 0) range.stepDown();
            else range.stepUp();
            if (before === range.value) return;
            changeSlot(true);
          });
        }
        function changeSlot(newEdit) {
          const next = C.change(raw.value, edits[i], range.valueAsNumber);
          if (next.length > raw.maxLength) {
            range.value = edits[i].value;
            return;
          }
          if (newEdit || focus !== range) rememberStep();
          focus = range;
          raw.value = next;
          edits = C.slots(next);
          display();
          schedule(false);
        }
        range.addEventListener('input', () => changeSlot(false));
        range.addEventListener('change', () => {
          focus = null;
        });
        line.append(label, less, range, more, note);
        box.append(line);
      }
    }
    let prior = initial;
    function rememberStep(value = raw.value) {
      if (history.at(-1) !== value) history.push(value);
      if (history.length > 40) history.shift();
    }
    function clearResult() {
      el('result').hidden = el('layer').hidden = btn('preview').hidden = true;
      for (const name of ['duration', 'horizon', 'elapsed', 'value', 'peak', 'void', 'reference', 'metric'])
        delete host.dataset[name];
      current = aligned = null;
      drawPoint = () => {};
    }
    function hold() {
      el('hold').hidden = !held;
      say('saved', held?.text || '');
    }
    function blank() {
      host.dataset.state = 'empty';
      say(
        'note',
        t(
          '행동을 더하면 예상 몸 상태가 표시됩니다. 계획 확인 전에는 시간이 흐르지 않습니다.',
          'Add an action for a forecast. The apartment clock stays paused here.',
        ),
      );
    }
    async function evaluate(id, text) {
      try {
        const plan = await C.project(text, record, player);
        if (id !== generation || closed) return;
        current = plan;
        if (plan.track) measures();
        host.dataset.state = plan.track ? 'ready' : 'review';
        say(
          'note',
          plan?.length
            ? t(
                '가상 예측 · 아래 그래프를 끌어 시간을 이동하세요.',
                'Simulation · Drag the graph to inspect a minute.',
              )
            : t('계획 확인에서 설정과 조건을 검토하세요.', 'Review the settings and conditions.'),
        );
      } catch (e) {
        if (id !== generation || closed) return;
        clearResult();
        host.dataset.state = 'error';
        say('note', errorText(e));
      }
    }
    function schedule(rebuild = true) {
      sweep?.dispose();
      sweep = null;
      btn('sweep').disabled = true;
      const id = ++generation;
      clearTimeout(timer);
      const text = raw.value.trim();
      prior = raw.value;
      remember(prior);
      btn('clear').disabled = !raw.value;
      btn('undo').disabled = !history.length;
      btn('review').disabled = !text;
      pointer = Infinity;
      if (rebuild) {
        focus = null;
        controls();
      }
      if (!text) {
        clearResult();
        return blank();
      }
      // Avoid flashing an empty chart during a drag, but stale results
      // cannot be pinned or opened for preview.
      host.dataset.state = 'reading';
      btn('pin').disabled = btn('preview').disabled = btn('pair').disabled = btn('csv').disabled = true;
      say('note', t('계산 중…', 'Calculating…'));
      timer = setTimeout(
        () => {
          clearResult();
          evaluate(id, text).then(() => {
            if (id === generation && !closed) {
              btn('pin').disabled =
                btn('preview').disabled =
                btn('pair').disabled =
                btn('csv').disabled =
                  !current?.track;
            }
          });
        },
        rebuild ? 164 : 65,
      );
    }
    function write(value, push = true) {
      if (value.length > raw.maxLength) {
        say('note', t('문장이 너무 깁니다. 행동을 줄여 주세요.', 'This plan is too long. Remove an action.'));
        return;
      }
      if (push) rememberStep();
      raw.value = value;
      schedule();
      raw.scrollTop = raw.scrollHeight;
    }
    raw.addEventListener('input', () => {
      if (focus !== raw) rememberStep(prior);
      focus = raw;
      schedule();
      focus = raw;
    });
    raw.addEventListener('blur', () => {
      focus = null;
    });
    raw.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        if (!btn('review').disabled) confirm(raw.value.trim());
      }
    });
    el('seek').addEventListener('input', () => {
      pointer = el('seek').valueAsNumber;
      drawPoint();
    });
    el('layer').addEventListener('change', () => {
      view = el('layer').value;
    });
    host.addEventListener('click', (e) => {
      const b = e.target.closest('[data-co]');
      if (!b || b.disabled || closed) return;
      const k = b.dataset.co;
      if (k === 'undo' && history.length) return write(history.pop(), false);
      if (k === 'clear') {
        el('catalog').open = true;
        return write('');
      }
      if (k === 'dish' || k.startsWith('add-')) {
        const key = k === 'dish' ? 'food-' + el('dish').value : k.slice(4);
        return write(C.append(raw.value, key, t));
      }
      if (k === 'review') return confirm(raw.value.trim());
      if (k === 'restore' && held) return write(held.text);
      if (k === 'release') {
        el('catalog').open = true;
        held = null;
        hold();
        if (current?.track && current.text === raw.value.trim()) measures();
        else schedule();
        return;
      }
      if (!current?.track || current.text !== raw.value.trim()) return;
      if (k === 'sweep' && !sweep) {
        const project = (text) => {
          if (text.length > raw.maxLength) throw new RangeError('homeEvent');
          return C.project(text, record, player);
        };
        sweep = S.HomeSweepView.open(host, {
          l,
          original: current,
          project,
          largeMeal,
          errorText,
          compare,
          apply: write,
          save,
          initial: metric,
          leave: () => {
            sweep = null;
            btn('sweep').focus({ preventScroll: true });
          },
        });
      } else if (k === 'pin') {
        held = current;
        el('catalog').open = false;
        hold();
        measures();
      } else if (k === 'pair' && held) {
        compare(aligned, metric, pointer, (key, minute) => {
          metric = key;
          pointer = minute;
          graph();
        });
      } else if (k === 'csv' && held) {
        save(new Blob([C.csv(aligned)], { type: 'text/csv;charset=utf-8' }), 'home-comparison.csv');
      } else if (k.startsWith('key-')) {
        metric = k.slice(4);
        graph();
      } else if (k === 'preview') {
        const inspect = {
          map: false,
          intake: { food: 1 },
          sample: 'sample',
          air: { air: 'pm' },
          face: { air: 'face' },
        };
        confirm(current.text, current, inspect[el('layer').value]);
      }
    });
    write(initial, false);
    return {
      dispose() {
        closed = true;
        sweep?.dispose();
        generation++;
        clearTimeout(timer);
      },
    };
  }
  S.HomeComposerView = Object.freeze({
    markup,
    create,
    contents,
    difference,
    point,
    drawSeries,
    volume,
    fmt,
  });
})(globalThis);
