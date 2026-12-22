/* Controls and readings for the garment cutaway. This is a second lens
 * on the active minute, including an uncommitted preview or a replay.
 * It has no write path to HomeDay, the player or the simulation. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const names = [
    ['통합', 'All'],
    ['심폐', 'Chest'],
    ['혈관', 'Vessels'],
    ['소화', 'Gut'],
    ['비뇨', 'Urinary'],
    ['골격', 'Bones'],
  ];
  const notes = [
    ['심장과 폐는 지금의 심박수와 호흡수로 움직입니다.', 'Heart and lungs move at the displayed rates.'],
    ['폐 움직임은 들숨의 진행을 나타냅니다.', 'Lobe motion illustrates the progress of a breath.'],
    ['심장의 수축은 기준 파형을 따릅니다.', 'The heart follows a reference contraction curve.'],
    [
      '섭취한 가용 탄수화물 중 위와 장에 남은 비율이 클수록 노란빛이 강해집니다.',
      'Gold tracks the share of consumed available carbs remaining in each compartment.',
    ],
    ['방광 윤곽은 모델의 소변량을 따릅니다.', 'The bladder outline follows simulated volume.'],
    [
      '갈비뼈와 척추, 골반은 몸통에 고정한 참조 형상입니다.',
      'Ribs, spine and pelvis form a fixed trunk reference.',
    ],
  ];
  const neutral = () => ({
    selected: 0,
    solo: false,
    azimuth: 0,
    tilt: 0,
    zoom: 1,
    peel: 0,
    ribs: true,
    contrast: 1,
  });
  function markup(t) {
    const { btn } = S.HomeView,
      { icon } = S.WorldView;
    const phrase = t('인물에 겹쳐 보기', 'Anatomy overlay');
    return `<aside id="hm-section" class="hm-glass" aria-label="${phrase}" hidden>
  <div class="hm-section-head"><b>${icon('focus', 17)}${phrase}</b><time id="hm-section-time"></time>
   ${btn('section-reset', t('정면으로 초기화', 'Reset cutaway'), icon('reset', 16))}
   ${btn('section', t('겹쳐 보기 닫기 (X)', 'Close overlay (X)'), icon('close', 17))}</div>
  <div class="hm-section-tabs" role="group" aria-label="${t('표시할 구조', 'Structures')}">
   ${names.map((label, i) => btn('section-' + i, t(...label), '', '', 'aria-pressed="' + (i === 0) + '"')).join('')}</div>
  <div class="hm-scope-part"><select id="hm-structure" aria-label="${t('강조할 구조', 'Structure to highlight')}"></select>
   ${btn('section-solo', t('선택한 구조만 보기', 'Isolate selected structure'), t('단독', 'Solo'), '', 'aria-pressed="false" disabled')}
   ${btn('section-cycle', t('한 호흡 재생', 'Play one breath'), icon('pulse', 14) + t('한 호흡', 'Breath'), '', 'hidden')}</div>
  <div id="hm-section-nums"></div>
  ${S.HomeCycle.markup(t)}
  <label class="hm-section-peel"><span>${t('단면 깊이', 'Slice depth')}</span>
  <input type="range" id="hm-peel" min="0" max="100" value="0">
  <output for="hm-peel" id="hm-peel-value">0%</output></label>
  <div class="hm-section-more">
   ${btn('section-ribs', t('뼈 윤곽', 'Bone guide'), '', '', 'aria-pressed="true"')}
   ${btn('section-faint', t('옅게 보기', 'Fade'), '', '', 'aria-pressed="false"')}
   ${btn('section-detail', t('몸속 창', 'Details'), t('몸속 창', 'Details') + icon('more', 13))}
  </div>
  <div id="hm-section-note"></div>
  </aside>`;
  }
  function readings(shown, ledger, mode) {
    const {
      at,
      run: { data },
    } = shown;
    const pulse = ['hr', '심박수', 'Heart rate', data.hr[at], 'bpm', 1];
    const breath = S.HomeBreath.measures(data, at);
    const row = S.HomeInside.atTime(shown, ledger, mode === 3 ? 1 : mode === 4 ? 3 : mode === 2 ? 2 : 0);
    if (mode === 1) return [pulse, breath[0], breath[1]];
    if (mode === 2)
      return [pulse, row.measures[2], ['stroke', '일회 박출량', 'Stroke volume', data.stroke[at], 'mL', 1]];
    if (mode === 3 || mode === 4) return row.measures;
    if (mode === 5)
      return [pulse, breath[0], ['energy', '활동 에너지', 'Active energy', data.energy[at], 'kcal', 1]];
    return [pulse, breath[0], row.measures[1]];
  }
  function create(scope, t, signal, redraw, interactive) {
    const $ = (id) => scope.querySelector('#hm-' + id);
    const button = (k) => scope.querySelector('[data-hm="section-' + k + '"]');
    const panel = $('section'),
      slider = $('peel'),
      opener = $('section-start');
    const press = (k, on) => button(k).setAttribute('aria-pressed', String(on));
    const state = { ...neutral(), mode: 0 };
    const cycle = S.HomeCycle.create(scope, t, signal, redraw, interactive);
    let source = null,
      ledger = null,
      previous = null;
    const parts = $('structure');
    const categories = [
      ['뼈', 'Bones'],
      ['식도와 위', 'Esophagus & stomach'],
      ['소장', 'Small intestine'],
      ['간', 'Liver'],
      ['췌장', 'Pancreas'],
      ['콩팥', 'Kidneys'],
      ['요관과 방광', 'Ureters & bladder'],
      ['심장과 혈관', 'Heart & vessels'],
      ['폐', 'Lungs'],
      ['대장', 'Large intestine'],
      ['폐문과 기관', 'Lung roots & trachea'],
      ['기관지와 폐혈관', 'Bronchi & pulmonary vessels'],
    ];
    let listMode = -1,
      serial = 0,
      pending = null;
    function choose(id) {
      pending = null;
      serial++;
      if (!id && state.solo) {
        state.solo = false;
        state.zoom = 1;
      }
      state.selected = id;
      const part = id ? S.Body.anatomy().byId[id] : null;
      parts.value = String(id);
      parts.title = part
        ? t(part.ko, part.name) + ' · ' + part.key
        : t('장기를 직접 누르거나 목록에서 고르세요', 'Tap a structure or choose from the list');
      panel.dataset.part = part?.key || '';
      button('solo').disabled = !id;
      press('solo', state.solo);
    }
    function populate() {
      if (listMode === state.mode) return;
      listMode = state.mode;
      parts.replaceChildren(new Option(t('장기 누르기 · 목록 선택', 'Tap or choose a part'), '0'));
      for (const [i, items] of S.HomeSection.catalog(state.mode)) {
        const group = document.createElement('optgroup');
        group.label = t(...categories[i]);
        for (const part of items) {
          const option = new Option(t(part.ko, part.name) + ' · ' + part.key, String(part.id));
          group.append(option);
        }
        parts.append(group);
      }
      choose(0);
    }
    parts.addEventListener(
      'change',
      () => {
        choose(Number(parts.value));
        state.peel = 0;
        update();
        redraw();
      },
      { signal },
    );
    function pick(x, y) {
      const token = ++serial;
      pending = {
        x,
        y,
        serial: token,
        finish(id) {
          if (signal.aborted || panel.hidden || token !== serial) return;
          choose(id === state.selected ? 0 : id);
          redraw();
        },
      };
      redraw();
    }
    const update = () => {
      for (let i = 0; i < names.length; i++) press(i, state.mode === i);
      press('ribs', state.ribs);
      button('ribs').disabled = state.mode === 5;
      press('faint', state.contrast < 1);
      slider.value = state.peel;
      $('peel-value').textContent = state.peel + '%';
      slider.setAttribute('aria-valuetext', state.peel + '%');
    };
    slider.addEventListener(
      'input',
      () => {
        state.peel = slider.valueAsNumber;
        update();
        interactive();
      },
      { signal },
    );
    function show(visible) {
      panel.hidden = !visible;
      if (!visible) {
        cycle.stop();
        source = ledger = previous = null;
        pending = null;
        serial++;
        if (panel.contains(document.activeElement)) {
          const target = opener.offsetWidth ? opener : scope.querySelector('.hm-tools [data-hm="inside"]');
          target.focus({ preventScroll: true });
        }
      } else {
        populate();
        update();
      }
      opener.setAttribute('aria-pressed', String(visible));
      scope.dataset.section = visible ? 'true' : 'false';
      redraw();
    }
    function command(k) {
      if (k === 'section') return show(panel.hidden);
      if (cycle.command(k)) return;
      if (k === 'section-reset') {
        cycle.stop();
        Object.assign(state, neutral());
        choose(0);
      } else if (k === 'section-solo' && state.selected) {
        state.solo = !state.solo;
        state.zoom = state.solo ? 1.59 : 1;
        state.peel = 0;
        press('solo', state.solo);
      } else if (k === 'section-ribs') state.ribs = !state.ribs;
      else if (k === 'section-faint') state.contrast = state.contrast < 1 ? 1 : 0.58;
      else if (/^section-[0-5]$/.test(k)) {
        state.mode = Number(k.at(-1));
        if (state.mode > 2) cycle.stop();
        populate();
        choose(0);
        state.zoom = 1;
        state.peel = 0;
      } else return;
      update();
      redraw();
    }
    function frame(w, h) {
      const box = panel.getBoundingClientRect(),
        scopeBox = scope.getBoundingClientRect();
      const right = box.width < w * 0.48 ? box.width + Math.max(0, scopeBox.right - box.right) : 0;
      const top = right ? (h < 555 ? 48 : 78) : box.bottom - scopeBox.top + 4;
      const motion = $('motion').getBoundingClientRect();
      const bottom = motion.height ? Math.max(0, scopeBox.bottom - motion.top) : Math.min(112, h * 0.169);
      const left = right && scope.querySelector('.hm-readout').offsetWidth ? Math.min(right, w * 0.375) : 0;
      return { top, bottom, left, right };
    }
    function snapshot(shown, motion, beats, w, h) {
      if (panel.hidden) return null;
      const { run, at } = shown;
      if (source !== run) {
        source = run;
        ledger = S.Pathway.ledger(run);
        previous = null;
      }
      const { mode } = state;
      const volume = ledger.renal.volume[at],
        mass = ledger.mass;
      const total = mass.consumed[at];
      const transit = total > 0 ? [mass.stomach[at] / total, mass.intestine[at] / total] : [0, 0];
      const id = mode + '/' + at;
      if (previous !== id) {
        $('section-time').textContent = S.WorldView.clock(shown.start + at);
        const measures = readings(shown, ledger, mode);
        $('section-nums').innerHTML = measures
          .map(
            ([key, ko, en, v, unit, d]) =>
              `<div data-measure="${key}"><span>${t(ko, en)}</span><b>${v == null ? '—' : v.toFixed(d)}</b><small>${unit}</small></div>`,
          )
          .join('');
        const clamped = mode === 4 && S.PathwayMesh.pose(volume).shown !== volume;
        $('section-note').textContent =
          (clamped
            ? t(
                '모양의 표시 범위를 넘었습니다. 수치를 확인하세요.',
                'Volume outside the shape range. Use the numeric value.',
              )
            : t(...notes[mode])) +
          ' ' +
          t('가상 인체 · 설명용 모형', 'Simulation · illustrative');
        panel.dataset.at = String(at);
        panel.dataset.mode = String(mode);
        previous = id;
      }
      const hit = pending;
      pending = null;
      return {
        ...state,
        hit,
        ...S.HomeSection.sample(run.data, at, motion, beats),
        volume,
        transit,
        frame: frame(w, h),
      };
    }
    function inspect(shown, elapsed, motion, beats, locked) {
      return cycle.frame(shown.run.data, shown.at, elapsed, motion, beats, locked && state.mode <= 2);
    }
    return {
      snapshot,
      inspect,
      detail() {
        const bin = S.HomeSection.catalog(state.mode).find(([, list]) =>
          list.some((p) => p.id === state.selected),
        );
        return bin ? [0, 1, 1, 1, 1, 3, 3, 2, 5, 1, 5, 5][bin[0]] : [0, 5, 2, 1, 3, 0][state.mode];
      },
      pick,
      command,
      show,
      state,
      get active() {
        return !panel.hidden;
      },
    };
  }
  S.HomeSectionView = Object.freeze({ create, markup, readings });
})(globalThis);
