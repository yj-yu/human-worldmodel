/* Inspect the formation times in one mixed sample. The probe has its
 * own time control and never adds a void or advances the body clock. */
(function (S) {
  'use strict';
  const O = S.OralLumen,
    { btn, icon } = S.WorldView;
  const field = (t) => `<div id="wol-particles" hidden>
    <div id="wol-counts"><b></b>
      <span>${t('식사 표식', 'Meal')}<em></em></span>
      <span>${t('시작 전', 'Opening')}<em></em></span>
      <span>${t('그 외', 'Other')}<em></em></span>
    </div>
    <div id="wol-guide">${t('점을 눌러 형성 시각 보기', 'Tap a dot for its origin')}</div>
    <span id="wol-status"></span>
    </div>`;
  const dock = (
    t,
  ) => `<section id="wol-history" aria-label="${t('시료의 형성 시각', 'Origins of sample glucose')}" hidden>
    <div class="wol-row"><strong id="wol-origin"></strong><span id="wol-shareMass"></span>
      ${btn('ol-source-full', t('시료 확대 닫기', 'Leave sample zoom'), icon('focus', 14) + t('전신', 'Body'))}</div>
    <div id="wol-hist"><canvas id="wol-bars" aria-hidden="true"></canvas>
      <input id="wol-bin" type="range" min="0" step="1" aria-label="${t('시료의 원래 형성 시각', 'Formation time in this sample')}">
    </div>
    <div class="wol-row"><time id="wol-chosen"></time>
     ${btn('ol-source-before', t('시작 전', 'Opening'))}
     ${btn('ol-source-max', t('최대 기여', 'Largest'))}
     ${btn('ol-source-go', t('형성 시각의 세뇨관 보기', 'View tubule at formation'), icon('lens', 14) + t('재흡수', 'Tubule'))}
    </div>
  </section>`;
  function create(ui, st, actions, context, mg) {
    const { t, at } = st.l;
    const before = ui.history.querySelector('[data-w=ol-source-before]');
    const most = ui.history.querySelector('[data-w=ol-source-max]');
    const visit = ui.history.querySelector('[data-w=ol-source-go]');
    // Carry a manually selected minute across a language remount, never into a new sample.
    let resume = st.oral?.cursor,
      manual = false,
      on = false,
      record = null,
      ledger = null,
      volume = 0,
      model = null,
      origin = 0,
      top = 0,
      slot = null,
      stamp = '',
      book = null;
    const clock = (m) => at(book.source.start, m);
    function show() {
      const whole = ledger.total[origin],
        tag = ledger.marked[origin];
      const label =
        origin === 0
          ? t('시작 전부터 있던 양', 'Opening stock')
          : clock(origin) + ' → ' + clock(origin + ledger.delay);
      ui.origin.textContent = label;
      ui.shareMass.textContent = mg(tag) + ' / ' + mg(whole);
      ui.bin.value = origin;
      ui.bin.setAttribute(
        'aria-valuetext',
        label + ' · ' + t('표식 ', 'marked ') + mg(tag) + ' / ' + mg(whole),
      );
      ui.chosen.textContent = t('시료 ', 'Sample ') + clock(record.t);
      ui.status.textContent =
        slot == null
          ? t('형성 → 도착 · 표식 / 전체', 'Formation → arrival · marked / total')
          : [
              t('선택한 식사 표식', 'Marked meal'),
              t('시작 전 재고', 'Opening inventory'),
              t('그 외 포도당', 'Other glucose'),
            ][slot] +
            ' · ' +
            label;
      visit.disabled = !origin;
      most.disabled = !ledger.primary;
      before.setAttribute('aria-pressed', String(!origin));
      most.setAttribute('aria-pressed', String(!!origin && origin === ledger.primary));
      stamp = '';
    }
    function update(active, next, frame) {
      on = active;
      ui.history.hidden = ui.particles.hidden = !active;
      model = null;
      if (!on) {
        book = record = ledger = resume = null;
        manual = false;
        slot = null;
        return;
      }
      const same = record?.t === frame.t && book?.source.run === next.source.run;
      book = next;
      record = frame;
      ledger = O.composition(next.v, frame);
      volume = next.source.renal.beforeVolume[frame.t];
      if (resume?.minute === frame.t && resume.origin <= ledger.last) {
        manual = true;
        origin = resume.origin;
        slot = resume.slot;
      } else if (!same || !manual) {
        manual = false;
        slot = null;
        origin = ledger.primary;
      }
      resume = null;
      if (slot !== null && !ledger.assignments.some((dot) => dot.kind === slot && dot.origin === origin))
        slot = null;
      ui.bin.max = Math.max(1, ledger.last);
      ui.bin.disabled = !ledger.last;
      const bounded = volume < S.Urinary.low || volume > S.Urinary.high;
      const count = ui.counts;
      count.firstElementChild.textContent = bounded
        ? t('형상 범위 40–550 mL', 'Shape range 40–550 mL')
        : ledger.assignments.length
          ? t('점 하나 ≈ 0.5%', 'One dot ≈ 0.5%')
          : t('시료에 포도당 없음', 'No sample glucose');
      const spans = count.querySelectorAll('span');
      for (let i = 0; i < 3; i++) {
        spans[i].hidden = bounded || !ledger.assignments.length;
        spans[i].lastElementChild.textContent = String(ledger.counts[i]);
      }
      ui.guide.hidden = bounded || !ledger.assignments.length;
      show();
    }
    function plot() {
      const key = [origin, ui.bars.clientWidth, ui.bars.clientHeight, devicePixelRatio].join('/');
      if (stamp === key) return;
      const canvas = context(ui.bars);
      if (!canvas) return;
      stamp = key;
      const { w, h, g } = canvas;
      const { marked, total, peak, last } = ledger;
      const gap = (w - 6) / Math.max(1, last);
      const pos = (i) => 3 + i * gap;
      const height = (x) => (x * (h - 7)) / (peak || 1);
      g.fillStyle = '#a5dcff25';
      g.fillRect(0, h - 2, w, 1);
      for (let i = 1; i <= last; i++) {
        const bw = Math.max(1, Math.min(32, gap * 0.88)),
          x = pos(i) - bw / 2;
        g.fillStyle = '#4987b7';
        g.fillRect(x, h - 1 - height(total[i]), bw, height(total[i]));
        g.fillStyle = '#fac164';
        g.fillRect(x, h - 1 - height(marked[i]), bw, height(marked[i]));
      }
      const x = pos(origin);
      g.fillStyle = '#e5ffff';
      g.fillRect(x - 0.75, 0, 1.5, h);
      g.beginPath();
      g.arc(x, origin ? h - 1 - height(marked[origin]) : h * 0.5, 3, 0, Math.PI * 2);
      g.fill();
    }
    function paint(g, projection, pose, head, level) {
      if (!on) return;
      plot();
      if (level < 1.8 || volume < S.Urinary.low || volume > S.Urinary.high || !ledger.assignments.length) {
        model = null;
        return;
      }
      top = head;
      model = O.project(projection, S.BodyTract.shape(volume), pose, top);
      O.draw(g, model, ledger, origin);
    }
    function choose(n, group = null, pin = true) {
      manual = pin;
      origin = Math.min(ledger.last, Math.max(0, n));
      slot = group;
      show();
    }
    function locate(x, y) {
      if (!on || !model) return false;
      const hit = O.pick(model, ledger, x, y - top);
      if (!hit) return false;
      choose(hit.origin, hit.kind);
      return true;
    }
    function command(key) {
      if (!on) return false;
      if (key === 'source-max') choose(ledger.primary, null, false);
      else if (key === 'source-before') choose(0);
      else if (key === 'source-go' && origin) {
        actions.setTime(origin);
        actions.command('tu-open');
      } else return false;
      return true;
    }
    return {
      update,
      paint,
      locate,
      command,
      select: (n) => {
        if (on) choose(n);
      },
      cursor: () => (on && manual ? { minute: record.t, origin, slot } : null),
      info: () =>
        on
          ? {
              origin,
              kind: slot,
              arrival: origin ? origin + ledger.delay : null,
              counts: ledger.counts,
              last: ledger.last,
              marked: ledger.marked[origin],
              total: ledger.total[origin],
              visible: !!model,
            }
          : null,
    };
  }
  S.OralProbe = Object.freeze({ field, dock, create });
})(globalThis.HWMStudio);
