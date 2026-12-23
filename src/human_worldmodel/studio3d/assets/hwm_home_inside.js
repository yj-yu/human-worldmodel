/* A local window into the same body minute as the apartment. Build the
 * transport ledger on demand, never from the visible props or player pose. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const names = [
    ['통합', 'All'],
    ['소화', 'Gut'],
    ['순환', 'Blood'],
    ['요로', 'Urinary'],
    ['수분', 'Water'],
    ['호흡', 'Lungs'],
  ];
  const focus = ['glucose', 'stomach', 'glucose', 'bladder'];
  function follow(day) {
    let last = 0,
      at = -1;
    for (const e of day.events) {
      if (e.at > day.at || e.at < at) continue;
      const k = e.kind;
      const mode =
        k === 'asleep'
          ? 0
          : k === 'meal'
            ? 1
            : S.Dynamics.events[k].exercise || k === 'stress' || k === 'coffee'
              ? 2
              : k === 'water'
                ? 4
                : k === 'void'
                  ? 3
                  : null;
      if (mode == null) continue;
      last = mode;
      at = e.at;
    }
    return last;
  }
  // Explicit Before/After views read the minute ledger. During a visit,
  // Now can instead show an intermediate point on the same withdrawal.
  function atTime(day, ledger, mode, side = 'now', zone = null) {
    const current = day.at;
    const row = day.visit ?? day.log.at(-1);
    const sample =
      (mode === 3 || mode === 4) && row?.action?.kind === 'void' && row.at <= current
        ? ledger.renal.samples.find((s) => s.at === row.at)
        : null;
    if (mode === 4) return S.HomeFluid.atTime(ledger, current, zone ?? (sample ? 3 : 0), sample);
    if (mode === 5) return { at: current, measures: S.HomeBreath.measures(day.run.data, current) };
    const at = sample && side !== 'now' ? sample.at : current;
    const before = !!sample && side === 'before';
    const { mass, renal } = ledger;
    const value = (k) => day.run.data[k][at];
    const drain = side === 'now' && day.drain?.at === at && (mode === 0 || mode === 3) ? day.drain : null;
    const volume = drain?.left ?? (before ? renal.beforeVolume[at] : renal.volume[at]);
    const sugar = drain?.mass ?? (before ? renal.beforeMass[at] : renal.mass[at]);
    const concentration = volume > 0 ? (100 * sugar) / volume : null;
    const measures =
      mode === 1
        ? [
            ['stomach', '위에 남음', 'Stomach', mass.stomach[at], 'g', 1],
            ['intestine', '장에 남음', 'Intestine', mass.intestine[at], 'g', 1],
            ['systemic', '흡수 누계', 'Absorbed', mass.absorbed[at], 'g', 1],
          ]
        : mode === 2
          ? [
              ['glucose', '혈당', 'Glucose', value('glucose'), 'mg/dL', 1],
              ['insulin', '인슐린', 'Insulin', value('insulin'), S.Dynamics.metrics.insulin[0], 1],
              ['flow', '심박출량', 'Heart output', value('flow'), 'L/min', 2],
            ]
          : mode === 3
            ? [
                ['volume', '방광 부피', 'Volume', volume, 'mL', 1],
                ['mass', '포도당', 'Glucose', sugar, 'mg', 2],
                ['bladder', '혼합 농도', 'Mixture', concentration, 'mg/dL', 2],
              ]
            : [
                ['stomach', '위장 탄수화물', 'Gut carbs', value('gut'), 'g', 1],
                ['glucose', '혈당', 'Glucose', value('glucose'), 'mg/dL', 1],
                ['bladder', '방광', 'Bladder', volume, 'mL', 1],
              ];
    return { at, before, drain, volume, concentration, sample, measures, consumed: mass.consumed[at] };
  }
  function markup(t) {
    const { icon } = S.WorldView,
      { btn } = S.HomeView;
    const title = t('몸속 보기', 'Inside the body');
    const pose = t(
      '드래그해 회전하고 장기를 누르세요. 방향키와 +, − 키도 사용할 수 있습니다.',
      'Drag to turn. Tap an organ or use the arrow and plus or minus keys.',
    );
    return `<aside id="hm-organs" class="hm-glass" aria-label="${title}" hidden>
    <div class="hm-organ-top"><b>${title}</b><time id="hm-organ-clock"></time>
      ${btn('inside-auto', t('행동에 따라 보기', 'Follow activity'), icon('targets', 15) + t('자동', 'Auto'), '', 'aria-pressed="true"')}
      ${btn('inside', t('몸속 보기 닫기', 'Close organ view'), icon('close', 16))}</div>
    <div class="hm-organ-tabs" role="group" aria-label="${t('보고 싶은 부분', 'Organ systems')}">
    ${names.map((n, i) => btn('inside-' + i, t(...n))).join('')}</div>
    <div class="hm-posture">
    ${btn('section', t('인물에 겹쳐 보기 (X)', 'Overlay on character (X)'), icon('focus', 15) + t('겹쳐 보기', 'Overlay'), '', 'id="hm-section-from" aria-controls="hm-section"')}
    ${btn('stance', t('서 있는 자세 (Q)', 'Quiet standing (Q)'), icon('profile', 15) + t('자세', 'Sway'), '', 'id="hm-stance-from" aria-controls="hm-stance"')}
    ${btn('eye', t('빛과 동공 (I)', 'Light and pupil (I)'), icon('show', 15) + t('동공', 'Pupils'), '', 'id="hm-eye-from" aria-controls="hm-eye"')}</div>
    ${S.HomeFluid.controls(t, btn)}
    ${S.HomeDigest.markup(t, btn)}
    <div class="hm-organ-grid">
      <div id="hm-organ-stage" class="pf-space">
        <div id="hm-organ-model" class="pf-geometry" tabindex="0" role="img" aria-label="${pose}" title="${pose}"></div>
        <canvas class="pf-glass" aria-hidden="true"></canvas>
        <div id="hm-breath-model" class="pf-geometry" tabindex="0" role="img" aria-label="${pose}" title="${pose}" hidden></div>
        <span id="hm-organ-pick"></span>
        ${btn('inside-reset', t('가운데로', 'Reset view'), icon('reset', 14))}
      </div>
      <div class="hm-organ-numbers">
        <div id="hm-organ-title"></div>
        <div id="hm-organ-strip" hidden></div>
        <div id="hm-organ-values"></div>
        <div id="hm-organ-note"></div>
        <div id="hm-fluid-note" hidden></div>
        ${S.HomeBreath.controls(t, btn)}
        <div id="hm-organ-cooling" hidden></div>
        <div id="hm-sample" hidden>
          <span id="hm-sample-text"></span>
          ${S.HomeUroView?.trigger(t, '', 'hm-mix-link hm-uro-link') ?? ''}
          ${btn('inside-fluid-3', t('검체의 수분 구성', 'Sample breakdown'), '', 'hm-mix-link')}
          <div>${['before', 'after', 'now'].map((k, i) => btn('inside-' + k, t(['직전', '직후', '현재'][i], ['Before', 'After', 'Now'][i]))).join('')}</div>
        </div>
      </div>
    </div>
    <div id="hm-digest-history" hidden></div>
    </aside>`;
  }
  function create(scope, l, signal, redraw, save) {
    const { t } = l,
      $ = (id) => scope.querySelector('#hm-' + id);
    const box = $('organs'),
      toggle = scope.querySelector('[data-hm="inside"]');
    const press = (key, active) =>
      scope.querySelector('[data-hm="inside-' + key + '"]').setAttribute('aria-pressed', String(active));
    const guide = t('돌려 보기', 'Rotate');
    const breath = S.HomeBreath.create(scope, t, signal, redraw);
    let source = null,
      ledger = null,
      day = null,
      scene = null;
    let fixed = null,
      mode = -1,
      zone = null,
      part = null,
      key = null,
      side = 'now';
    const digest = S.HomeDigest.create(
      $,
      l,
      signal,
      () => {
        fixed = 1;
        part = key = null;
        render(day);
        redraw();
      },
      save,
    );
    const reduced = root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Always leave room for the controls. The meal readout can gain a
    // full row when pausing, resuming, changing language or zooming text.
    const motion = $('motion');
    let frame = 0;
    function fit() {
      frame = 0;
      if (box.hidden) return;
      const a = box.getBoundingClientRect(),
        b = motion.getBoundingClientRect();
      const overlaps = b.width > 0 && a.left < b.right && b.left < a.right;
      const limit = overlaps ? Math.max(64, Math.floor(b.top - a.top - 9)) + 'px' : '';
      if (box.style.maxHeight !== limit) box.style.maxHeight = limit;
    }
    const size = new ResizeObserver(() => {
      if (!frame) frame = requestAnimationFrame(fit);
    });
    for (const node of [scope, box, motion]) size.observe(node);
    signal.addEventListener(
      'abort',
      () => {
        size.disconnect();
        cancelAnimationFrame(frame);
      },
      { once: true },
    );
    function pick(next, item) {
      part = item;
      key = next;
      render(day);
    }
    function updateReadings(row) {
      const { at, measures, consumed, volume, sample, drain } = row;
      const instant = l.at(day.start, at);
      const before = t('배뇨 직전', 'Before void'),
        after = t('배뇨 직후', 'After void');
      const liquid = row.fluid ? S.HomeFluid.readings(row, t) : null;
      const title =
        mode === 5
          ? t('호흡 모형', 'Simulated breathing')
          : liquid
            ? liquid.summary
            : mode === 1
              ? t('소화 가능 탄수화물', 'Available carbs') + ' · ' + consumed.toFixed(1) + ' g'
              : mode === 2
                ? t('혈액 순환', 'Circulation')
                : mode === 3
                  ? side === 'before'
                    ? before
                    : side === 'after'
                      ? after
                      : drain
                        ? t('방광 잔량', 'In bladder') +
                          ' · ' +
                          Math.round(drain.fraction * 100) +
                          t('% 배출', '% voided')
                        : t('방광 속 소변', 'In the bladder')
                  : t('장기와 혈관', 'Organs and vessels');
      $('organ-title').textContent = title;
      $('organ-clock').textContent = instant;
      $('organ-values').innerHTML = measures
        .map(
          ([id, ko, en, value, unit, digits]) =>
            `<div data-value="${id}"><span>${t(ko, en)}</span><b>${value === null ? '—' : value.toFixed(digits)}</b><small>${unit}</small></div>`,
        )
        .join('');
      const strip = $('organ-strip');
      const total = row.fluid?.qty ?? consumed;
      strip.hidden = !(row.fluid?.split ?? mode === 1) || total <= 0;
      if (!strip.hidden)
        strip.innerHTML = measures
          .map(([, ko, en, v]) => `<i style="width:${(100 * v) / total}%" title="${t(ko, en)}"></i>`)
          .join('');
      const clipped = mode === 3 && (volume < 40 || volume > 550);
      const extrapolated = S.HomeDay.mealGroups(day, at).some((group) => group.amount > 160 + 1e-9);
      box.dataset.extrapolated = String(extrapolated);
      $('fluid').hidden = !liquid;
      $('fluid-note').hidden = !liquid;
      if (liquid) {
        box.dataset.fluid = String(row.fluid.zone);
        for (const [i, btn] of Array.from($('fluid').children).entries()) {
          btn.hidden = i === 3 && !row.fluid.sample;
          btn.setAttribute('aria-pressed', String(i === row.fluid.zone));
        }
        $('fluid-note').textContent = [
          t('모의 수분 이동', 'Simulated water flow'),
          liquid.warning,
          ...(extrapolated ? [t('과량 섭취', 'Large meal')] : []),
        ]
          .filter(Boolean)
          .join(' · ');
      } else delete box.dataset.fluid;
      $('organ-note').textContent =
        mode === 5
          ? (day.run.data.tidal[at] > S.Lung.LIMIT ? t('그림만 3 L까지 · ', 'Shape capped at 3 L · ') : '') +
            t('팽창량은 날숨 끝을 기준으로 합니다.', 'Expansion from end exhalation.')
          : liquid
            ? liquid.note
            : mode === 3
              ? (clipped ? t('그림 크기만 ', 'Shell only ') + (volume < 40 ? 40 : 550) + ' mL · ' : '') +
                (extrapolated
                  ? t('모의 요당 · 과량 섭취', 'Simulated · large meal')
                  : t('모의 요당', 'Simulated urine glucose'))
              : extrapolated
                ? t('한 끼 탄수화물 160 g 초과 · 검증 범위 밖', 'Meal >160 g carbs · out of range')
                : mode === 1
                  ? t('위·장 잔량과 흡수량의 합', 'Stomach + gut + uptake')
                  : mode === 2
                    ? t('흐름은 방향만 표시합니다.', 'Tracers show direction only.')
                    : t('가상 신체 수치', 'Simulated readings');
      const air = $('organ-cooling');
      const visit = day.visit ?? day.log.at(-1);
      air.hidden = mode !== 2 || !visit || (!S.HomeDay.exposed(visit) && visit.action?.kind !== 'ergometer');
      if (!air.hidden) {
        // At the endpoint use the final *completed* minute of this visit.
        // Reading the next interval would silently show rest at default air.
        const minute = Math.min(at, visit.end - 1);
        const heat = S.Dynamics.thermalAt(day.run, minute);
        const label =
          l.at(day.start, minute) + ' · ' + visit.temperature + '°C · ' + S.HomeView.climateText(visit);
        air.innerHTML = S.HomeView.balance(heat, t, label, !!day.person.thermalSweat);
      }
      $('sample').hidden = !sample;
      if (sample) {
        $('sample-text').textContent = drain
          ? t('배출 누계 ', 'Collected ') +
            drain.out.toFixed(1) +
            ' mL\n' +
            drain.glucose.toFixed(2) +
            ' mg' +
            (drain.cup == null ? '' : ' · ' + drain.cup.toFixed(2) + ' mg/dL')
          : l.at(day.start, sample.at) +
            ' · ' +
            t('검체', 'Sample') +
            ' ' +
            sample.ml.toFixed(1) +
            ' mL' +
            (sample.mgDl == null
              ? ''
              : ' · ' + sample.mgDl.toFixed(2) + ' mg/dL · ' + sample.weightVolumePct.toFixed(5) + '% w/v');
        for (const s of ['before', 'after', 'now']) press(s, side === s);
      }
      box.dataset.mode = String(mode);
      box.dataset.at = String(at);
      box.dataset.side = side;
    }
    function render(next) {
      day = next;
      if (box.hidden) return;
      if (source !== day.run) {
        ledger = S.Pathway.ledger(day.run);
        source = day.run;
        side = 'now';
      }
      const current = fixed ?? follow(day);
      if (mode !== current) {
        mode = current;
        part = key = null;
        side = 'now';
      }
      const view = digest.update(day, ledger, mode === 1);
      const tracking = view !== ledger;
      box.dataset.tracing = String(tracking);
      if (tracking) digest.history(view, day);
      const row = atTime(day, view, mode, side, zone);
      if (!row.sample) side = 'now';
      updateReadings(row);
      press('auto', fixed === null);
      names.forEach((_, i) => press(i, mode === i));
      breath.active(mode === 5, day);
      if (mode === 5) return;
      const label = part ? (l.ko ? part.ko || part.name : part.name) : guide;
      $('organ-pick').textContent = label;
      $('organ-pick').title = label;
      scene ??= S.PathwayStage.create($('organ-stage'), pick);
      scene.render({
        ledger: view,
        base: view,
        tracking,
        t: row.at,
        mode: row.fluid?.mode ?? mode,
        liquid: row.fluid?.frame.ticks,
        key: key || row.fluid?.focus || focus[mode],
        selected: part?.id,
        before: row.before,
        volume: row.drain?.left,
        delta: false,
        pan: false,
        labels: false,
        tracers: !row.drain,
        motion:
          !reduced && scope.dataset.paused !== 'true' && scope.dataset.stage === 'action' && side === 'now',
      });
    }
    function command(k) {
      if (k === 'inside') {
        box.hidden = !box.hidden;
        toggle.setAttribute('aria-expanded', String(!box.hidden));
        if (box.hidden) {
          source = ledger = null;
          digest.release();
          if (mode === 5) {
            breath.stop();
            redraw();
          }
          if (box.contains(document.activeElement)) toggle.focus({ preventScroll: true });
          side = 'now';
          return;
        }
      } else if (k === 'inside-digest-csv') {
        digest.download(day.at);
        return true;
      } else if (k === 'inside-reset') {
        part = key = null;
        if (mode === 5) breath.reset();
        else scene?.action('reset');
      } else if (mode === 5 && breath.command(k)) return true;
      else if (k === 'inside-auto') {
        fixed = fixed === null ? mode : null;
        if (fixed === null) zone = null;
      } else if (/^inside-fluid-[0-3]$/.test(k)) {
        fixed = 4;
        zone = Number(k.at(-1));
        part = key = null;
      } else if (/^inside-[0-5]$/.test(k)) {
        zone = null;
        fixed = Number(k.at(-1));
        part = key = null;
      } else if (['inside-before', 'inside-after', 'inside-now'].includes(k)) side = k.slice(7);
      else return false;
      render(day);
      redraw();
      return true;
    }
    signal.addEventListener(
      'abort',
      () => {
        scene?.dispose();
        scene = day = ledger = source = null;
      },
      { once: true },
    );
    function pose(motion, data, at, elapsed, locked) {
      if (box.hidden || mode !== 5) return motion;
      if (!$('sheet').hidden) {
        breath.stop();
        return motion;
      }
      return breath.sample(motion, data, at, elapsed, locked);
    }
    return { render, command, pose };
  }
  S.HomeInside = Object.freeze({ markup, create, follow, atTime });
})(globalThis);
