/* Six cuts of the pulse network, expressed as mean flow per
 * minute. Colored landmarks identify regions, not tissue doses. */
(function (S) {
  'use strict';
  const { btn, icon } = S.WorldView;
  const names = [
    ['머리·목', 'Head & neck'],
    ['양팔', 'Arms'],
    ['흉벽·복부', 'Trunk'],
    ['양쪽 신장', 'Kidneys'],
    ['골반', 'Pelvis'],
    ['양다리', 'Legs'],
  ];
  // Model-space landmarks in metres and focused camera extents.
  const views = [
    [[0, 1.596, -0.014], 0.35, 0.34],
    [[0.242, 1.119, 0.01], 0.36, 0.68],
    [[0, 1.077, 0], 0.415, 0.475],
    [[0, 1.11, -0.01], 0.381, 0.289],
    [[0, 0.861, -0.03], 0.45, 0.37],
    [[0, 0.445, 0.012], 0.49, 0.97],
  ];
  const labels = [
    [-0.037, 1.65, -0.018],
    [0.216, 1.2, 0.028],
    [-0.078, 1.153, 0.08],
    [0.062, 1.116, -0.01],
    [-0.058, 0.865, -0.07],
    [0.074, 0.623, 0.024],
  ];
  const active = (st) => st.studyMode === 'perfusion';
  function markup(t) {
    const ink = (i) => 'style="--tissue:' + S.Perfusion.colors[i] + '"';
    const title = t('부위별 평균 혈류 · 색은 영역 구분', 'Regional mean flow · colors identify regions');
    return `<section id="w-perfusion" aria-label="${title}" hidden>
     <svg id="wpf-lines" aria-hidden="true">${names.map((_, i) => `<g ${ink(i)}><path/><circle r="3.1"/></g>`).join('')}</svg>
     <div id="wpf-pins">${names
       .map(
         (name, i) => `<button data-w="perfusion-pick-${i}" type="button" ${ink(i)}>
       <span>${t(...name)}</span><strong></strong><small></small>
     </button>`,
       )
       .join('')}</div>
     <div id="wpf-dock">
      <div id="wpf-heading">
        <button type="button" data-w="perfusion-heart" title="${t('같은 박자의 심장 단면', 'Heart at this instant')}">${icon('pulse', 15)}<span>${t('심박출량', 'Output')}</span> <b id="wpf-total"></b> L/min</button>
        <button type="button" id="wpf-kidney" data-w="kidney" hidden title="${t('한쪽 신장 혈관망으로 이동', 'Open the single-kidney arterial network')}">${t('신장 3D', 'Kidney 3D')} ${icon('more',12)}</button>
        <button type="button" id="wpf-food" data-w="pulse-open-food" title="${t('일정의 식사로 복부 혈류 비교', 'Compare abdominal blood flow after a meal')}">${t('식후 혈류', 'Meal flow')} ${icon('more',12)}</button>
        <span class="wpf-key">${t('색은 부위 구분', 'Region colors')}</span><span id="wpf-origin"></span>
      </div>
      <div id="wpf-bar" aria-hidden="true" title="${title}">${names.map((_, i) => `<i ${ink(i)}></i>`).join('')}</div>
      <div id="wpf-diff"><strong></strong><span><b></b> · <b></b> L/min</span></div>
      <button type="button" id="wpf-part" data-w="perfusion-clear" hidden></button>
      <div id="wpf-actions">
        ${btn('perfusion-auto', t('운동 부하에 따른 혈류 분배', 'Estimate exercise redistribution'), t('운동 반영', 'Exercise'))}
        ${btn('perfusion-fixed', t('현 심박출량에서 저항 고정', 'Fixed loads at the same cardiac output'), t('저항 고정', 'Fixed'))}
        ${btn('perfusion-focus', t('선택 부위 확대', 'Focus on this region'), t('확대', 'Focus'))}
        ${btn('pulse-open-current', t('동맥에서 한 박자 비교', 'Compare one beat in the arteries'), icon('pulse', 13) + t('맥파', 'Pulse'))}
      </div>
     </div>
    </section>`;
  }
  function create(host, st, fit) {
    const { ko, t } = st.l;
    const root = host.querySelector('#w-perfusion');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((e) => [e.id.slice(4), e]));
    const button = (k) => root.querySelector('[data-w="perfusion-' + k + '"]');
    const pressed = (k, b) => button(k).setAttribute('aria-pressed', String(b));
    let selected = 5,
      focus = false,
      enabled = true,
      oldRun,
      signature = '',
      tissues = null,
      state = null;
    function aim() {
      fit();
      // Posterior view exposes the kidneys behind the abdominal viscera.
      if (selected === 3 || selected === 4) st.view.yaw = Math.PI + 0.045;
    }
    function open(index) {
      if (index !== undefined) selected = index;
      focus = false;
      st.studyMode = 'perfusion';
      aim();
    }
    function command(k) {
      if (!active(st)) return false;
      if (/^perfusion-pick-[0-5]$/.test(k)) {
        selected = Number(k.at(-1));
        aim();
      } else if (k === 'perfusion-focus') {
        focus = !focus;
        aim();
      } else if (k === 'perfusion-clear') {
        st.part = null;
        st.focus = -1;
      } else if (k === 'perfusion-auto' || k === 'perfusion-fixed') enabled = k === 'perfusion-auto';
      else return false;
      return true;
    }
    function setRange(d) {
      if (d.high) return t('연구 최대치 초과', 'Above study max');
      if (!enabled) return t('저항 고정 · 동일 심박출량', 'Fixed loads · same output');
      if (d.activity === 'rest') return t('기준 분배', 'Baseline split');
      if (d.recovering) return t('운동 후 회복 추정', 'Recovery estimate');
      if (d.activity === 'gait') return t('보행·달리기 외삽', 'Gait extrapolation');
      if (d.reserve < 0.3) return t('저강도 외삽', 'Low-load estimate');
      return t('사이클 연구 평균', 'Cycling study mean');
    }
    function tick(q, run, d) {
      const list = S.Perfusion.distribution(run);
      root.hidden = false;
      const screen = [
        selected,
        focus,
        enabled,
        st.labels,
        d.activity,
        d.recovering,
        d.reserve,
        st.part?.id,
      ].join('/');
      if (run !== oldRun || signature !== screen) {
        oldRun = run;
        signature = screen;
        tissues = S.Perfusion.tints(run, selected);
        const sel = list[selected];
        ui.origin.textContent = setRange(d);
        ui.origin.dataset.high = String(d.high);
        ui.kidney.hidden = selected !== 3;
        ui.food.hidden = selected !== 2;
        ui.origin.title = t(
          '색은 합산한 영역을 구분합니다. 조직별 관류량은 추정하지 않습니다.',
          'Colors identify regions. Local tissue perfusion is not resolved.',
        );
        ui.total.textContent = q.output.toFixed(2);
        ui.pins.hidden = !st.labels;
        ui.lines.style.display = st.labels ? '' : 'none';
        for (let i = 0; i < list.length; i++) {
          const { litres, share } = list[i],
            b = ui.pins.children[i];
          b.children[1].textContent = litres.toFixed(2);
          b.children[2].textContent = (share * 100).toFixed(1) + '%';
          b.title =
            (i === 2 ? t('흉벽과 복부 내장', 'Chest wall and abdominal organs') : t(...names[i])) +
            ' · ' +
            litres.toFixed(2) +
            ' L/min · ' +
            b.children[2].textContent;
          b.setAttribute('aria-label', b.title);
          b.setAttribute('aria-pressed', String(i === selected));
          ui.bar.children[i].style.width = 100 * share + '%';
          ui.bar.children[i].classList.toggle('wpf-current', i === selected);
        }
        ui.diff.style.setProperty('--tissue', S.Perfusion.colors[selected]);
        ui.diff.firstElementChild.textContent = t(...names[selected]);
        const before = q.output * S.Perfusion.fixed()[selected];
        const after = enabled ? sel.litres : S.Perfusion.alternative(d)[selected] * q.output;
        const [baseline, adapted] = ui.diff.lastElementChild.children;
        baseline.textContent = t('저항 고정 ', 'Fixed ') + before.toFixed(2);
        adapted.textContent = t('운동 반영 ', 'Exercise ') + after.toFixed(2);
        baseline.classList.toggle('wpf-current', !enabled);
        adapted.classList.toggle('wpf-current', enabled);
        ui.diff.hidden = !!st.part;
        ui.part.hidden = !st.part;
        if (st.part) ui.part.textContent = (ko ? st.part.ko : st.part.name) + ' · ' + st.part.key + '  ×';
        pressed('auto', enabled);
        pressed('fixed', !enabled);
        pressed('focus', focus);
        button('focus').textContent = focus ? t('전신', 'Body') : t('확대', 'Focus');
        button('focus').setAttribute(
          'aria-label',
          focus ? t('전신 보기', 'Show full body') : t('선택 부위 확대', 'Focus on this region'),
        );
        state = { selected, focus, regions: list, before, after };
      }
      const wide = getComputedStyle(ui.dock).getPropertyValue('--alongside').trim() === '1';
      const dock = wide ? 0 : ui.dock.offsetHeight,
        side = wide ? ui.dock.offsetWidth + 6 : 0;
      root.style.setProperty('--pf-dock', dock + 'px');
      return {
        dock,
        side,
        state: {
          ...state,
          minute: q.minute,
          phase: st.beat,
          breath: q.phase,
          hr: q.hr,
          stroke: q.stroke,
          playing: st.motion,
          part: st.part?.key ?? null,
          ...d,
        },
      };
    }
    function annotate({ project, width: w, height: h }, dock, side) {
      if (!st.labels) return;
      ui.lines.style.display = side ? 'none' : '';
      if (side) return;
      const clip = ui.pins.getBoundingClientRect();
      for (let i = 0; i < labels.length; i++) {
        // Use the nearer side of each paired landmark as the user turns
        // the body. Never draw a line through both kidneys in back view.
        const [lx, ly, lz] = labels[i];
        const [px, py] = project([Math.cos(st.view.yaw) < 0 ? -lx : lx, ly, lz]);
        const line = ui.lines.children[i];
        const left = i % 2 === 0;
        const b = ui.pins.children[i].getBoundingClientRect();
        const x = left ? b.right - clip.left : b.left - clip.left;
        const y = b.top - clip.top + ui.pins.offsetTop + b.height / 2;
        const hidden =
          px < 3 ||
          px >= w - 3 ||
          py < ui.pins.offsetTop - 5 ||
          py >= h - dock - 1 ||
          (focus && selected !== i) ||
          (left ? px <= x : px >= x);
        line.style.display = hidden ? 'none' : '';
        if (!hidden) {
          line.firstElementChild.setAttribute(
            'd',
            'M' + x + ' ' + y + ' H' + (x + (px - x) * 0.34) + ' L' + px + ' ' + py,
          );
          line.lastElementChild.setAttribute('cx', px);
          line.lastElementChild.setAttribute('cy', py);
        }
      }
    }
    return {
      open,
      command,
      tick,
      annotate,
      hide() {
        root.hidden = true;
      },
      volume: () => tissues,
      target: () => (focus ? views[selected] : null),
      enabled: () => enabled,
      selected: () => selected,
    };
  }
  S.PerfusionView = Object.freeze({ active, create, markup });
})(globalThis.HWMStudio);
