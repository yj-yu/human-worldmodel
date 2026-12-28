/* One annotated sip follows the shared day clock. The two panes
 * are aligned even if only one schedule includes water at this time. */
(function (S) {
  'use strict';
  const M = S.MotionSip;
  const btn = (k, tip, title = tip) => S.WorldView.btn('mv-sip-' + k, tip, title);
  const phases = (t) => ({
    prepare: t('손 올리기', 'Prepare'),
    reach: t('컵 잡기', 'Reach'),
    carry: t('들어 올리기', 'Lift'),
    sip: t('한 모금', 'Sip'),
    place: t('내려놓기', 'Set down'),
    return: t('손 거두기', 'Return'),
    rest: t('제자리', 'Rest'),
  });
  function panel(t) {
    return `<section id="wsip-card" hidden>
   <div class="wsip-line"><label for="wmv-sip-at">${t('물 마시기', 'Drinking')}</label><select id="wmv-sip-at"></select></div>
   <div class="wsip-line">
    ${btn('replay', t('선택한 시각에 한 모금 재생', 'Play one sip at the selected time'), t('한 모금 재생', 'Play sip'))}
    ${btn('contact', t('컵이 입술에 닿는 시각', 'Jump to lip contact'), t('입술 접촉', 'At lips'))}
   </div>
   <details><summary>${t('한 모금과 섭취량의 관계', 'How intake is counted')}</summary>
   <p>${t('공개 U-Limb 자료로 학습한 손목·팔꿈치 궤적을 이 몸에 맞춰 한 모금만 보여 줍니다. 손가락과 컵 위치는 추정한 자세입니다. 컵의 크기나 수면 높이로 섭취량을 계산하지 않습니다.', 'This sip adapts wrist and elbow paths learned from U-Limb data. Finger and glass positions are estimates. Glass size and liquid level do not set the dose.')}</p>
   <p>${t('하루 계산에는 일정에 적힌 물을 한 번만 반영합니다. 한 모금을 반복해도 총량은 늘어나지 않습니다.', 'The day uses the scheduled water once. Replaying the sip does not add more water.')}</p></details>
  </section>`;
  }
  function overlay(t) {
    return `<section id="wsip-overlay" hidden>
    <div class="wsip-line"><span id="wsip-measure"></span><span id="wsip-tilt"></span></div>
    <div class="wsip-actions">
     ${btn('zoom', t('컵과 입술 확대 전환', 'Toggle close-up of glass and lips'), t('확대', 'Zoom'))}
     ${btn('grasp', t('컵을 쥐는 순간', 'At grasp'), t('잡기', 'Grasp'))}
     ${btn('contact', t('컵이 입술에 닿는 순간', 'At lip contact'), t('마시기', 'Sip'))}
     ${btn('release', t('컵을 놓는 순간', 'At release'), t('놓기', 'Place'))}
     ${btn('exit', t('같은 시각 전신 보기', 'Show full bodies at this instant'), t('전신', 'Whole'))}
    </div>
   </section>`;
  }
  function create(host, root, t) {
    const get = (k) => host.querySelector('#wsip-' + k);
    const ctl = (k) => host.querySelector('#wmv-' + k);
    const label = (el, s) => {
      if (el.textContent !== s) el.textContent = s;
    };
    let clips = [],
      chosen = null,
      focus = null,
      detail = false,
      rate = 1;
    const steps = phases(t);
    function select(at) {
      chosen = clips.find((x) => x.at === at) ?? clips[0] ?? null;
    }
    function release() {
      focus = null;
      detail = false;
      root.dataset.sipping = 'false';
      get('overlay').hidden = true;
    }
    function setup(left, pair) {
      release();
      clips = [];
      const day = pair?.trial?.day;
      if (day) {
        for (const [side, clock] of [
          ['A', left],
          ['B', pair.peer],
        ]) {
          for (const e of clock.drinks) {
            const old = clips.find((x) => x.at === e.at);
            if (old) old.side = 'A+B';
            else clips.push({ ...e, side });
          }
        }
        clips.sort((a, b) => a.at - b.at);
      }
      const box = get('card');
      if (box) box.hidden = !clips.length;
      select(pair?.trial?.drink?.at);
      if (!box) return;
      const menu = ctl('sip-at');
      menu.replaceChildren(
        ...clips.map(
          (e) =>
            new Option(
              S.LiveMotionPlot.time(pair.trial.a, e.at * 60).slice(0, 5) + ' · ' + e.side,
              String(e.at),
            ),
        ),
      );
      if (chosen) menu.value = String(chosen.at);
    }
    function begin(action) {
      if (!chosen) return null;
      focus = chosen;
      root.dataset.sipping = 'true';
      get('overlay').hidden = false;
      if (action === 'replay' || action === 'restore') rate = 1;
      return focus.start + M.moment(action);
    }
    function snapshot() {
      return chosen ? { at: chosen.at, rate, active: !!focus, detail } : null;
    }
    function restore(saved) {
      if (!saved) return;
      select(saved.at);
      if (!chosen) return;
      ctl('sip-at').value = String(chosen.at);
      if (saved.active) begin('restore');
      rate = saved.rate;
      detail = !!saved.detail;
    }
    function show(first, second, seconds) {
      if (!focus) return;
      const drink = second?.pose?.drink ?? first?.pose?.drink;
      if (!drink) return;
      const elapsed = seconds - focus.start;
      const zoom = get('overlay').querySelector('[data-w=mv-sip-zoom]');
      zoom.setAttribute('aria-pressed', String(detail));
      label(zoom, detail ? t('상체', 'Torso') : t('확대', 'Zoom'));
      const past = elapsed.toFixed(2) + ' / ' + M.total().toFixed(2) + ' s';
      label(ctl('time'), past);
      label(ctl('phase'), steps[drink.stage]);
      label(ctl('delta'), focus.side);
      const scrub = ctl('sip');
      scrub.max = String(M.total());
      scrub.value = String(elapsed);
      scrub.setAttribute('aria-valuetext', steps[drink.stage] + ' ' + past);
      label(get('measure'), t('대표 동작 · 한 모금', 'One example sip'));
      label(get('tilt'), t('컵 기울기 ', 'Glass tilt ') + drink.tilt.toFixed(1) + '°');
    }
    const rates = [0.25, 0.5, 1, 2];
    return {
      setup,
      select,
      release,
      begin,
      snapshot,
      restore,
      show,
      active: () => focus,
      detail: () => detail,
      zoom: () => {
        if (focus) detail = !detail;
      },
      speed: () => rate,
      cycle: () => {
        rate = rates[(rates.indexOf(rate) + 1) % rates.length];
      },
      info: (first, second) => {
        const state = (r) => {
          const d = r?.pose?.drink;
          return d
            ? {
                at: r.serving.at,
                phase: d.phase,
                stage: d.stage,
                elapsed: d.elapsed,
                tilt: d.tilt,
                grip: d.grip,
                contact: d.contact,
              }
            : null;
        };
        return chosen
          ? { ...snapshot(), duration: M.total(), left: state(first), right: state(second) }
          : null;
      },
    };
  }
  S.MotionSipView = Object.freeze({ panel, overlay, create, phases });
})(globalThis.HWMStudio);
