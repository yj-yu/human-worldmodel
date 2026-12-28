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
    ${btn('transit', t('한 모금이 식도에서 위로 이동하는 모습', 'See one sip pass into the stomach'), t('식도 통과', 'Transit'))}
   </div>
   <details><summary>${t('한 모금과 섭취량의 관계', 'How intake is counted')}</summary>
   <p>${t('공개 U-Limb 자료로 학습한 손목·팔꿈치 궤적을 이 몸에 맞춰 한 모금만 보여 줍니다. 손가락과 컵 위치는 추정한 자세입니다. 컵의 크기나 수면 높이로 섭취량을 계산하지 않습니다.', 'This sip adapts wrist and elbow paths learned from U-Limb data. Finger and glass positions are estimates. Glass size and liquid level do not set the dose.')}</p>
   <p>${t('하루 계산에는 일정에 적힌 물을 한 번만 반영합니다. 한 모금을 반복해도 총량은 늘어나지 않습니다.', 'The day uses the scheduled water once. Replaying the sip does not add more water.')}</p>
   <p>${t('한 모금은 15 mL 또는 입력한 더 적은 양입니다. 연구 참여자 33명 중 물을 삼킨 29명의 앉은 자세에서 식도를 90% 통과한 시간은 8.0, 9.3, 13.3초였습니다(사분위수와 중앙값). 실험의 시작점은 식도 상부 신호의 정점입니다. 여기서는 보기 쉽게 입술 접촉에 맞췄습니다.', 'One sip represents 15 mL or a smaller scheduled amount. Among the 29 water participants of 33 healthy adults, seated liquid T90 was 8.0, 9.3 and 13.3 s (quartiles and median). The study clock starts at peak upper esophageal activity. We align it to lip contact for navigation.')}</p>
   <p>${t('식도 벽, 중간 분포, 위의 수위는 모형입니다. 수위는 이 한 모금의 양만 기준 형태에 환산합니다. 혈당과 흡수에는 하루 일정을 사용합니다. 출처는 Sood 등(2020)입니다.', 'Wall motion, intermediate amounts and fill height are illustrative. The gauge uses just this sip in a fixed stomach shape. Glucose and absorption use the day schedule. Sood et al. (2020) reported the reference times.')}</p></details>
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
     ${btn('through', t('식도에서 위로 이동 보기', 'Follow the sip into the stomach'), t('식도', 'Transit'))}
     ${btn('exit', t('같은 시각 전신 보기', 'Show full bodies at this instant'), t('전신', 'Whole'))}
    </div>
    <div id="wsip-transit">
      <div class="wsip-traces">
        ${['A', 'B'].map((id) => `<div id="wsip-${id}"><span></span><i><b></b></i></div>`).join('')}
      </div>
      <div class="wsip-actions">
        ${btn('vessel', t('컵과 입술로 돌아가기', 'Back to lip contact'), t('컵', 'Glass'))}
        ${btn('stomach', t('위 입구와 수위 확대 전환', 'Toggle stomach close-up'), t('위 확대', 'Zoom'))}
        ${btn('reference', t('액체 90% 통과 시간 변경', 'Change the liquid T90 reference'), t('중앙 9.3초', 'Median 9.3s'))}
        ${btn('half', t('위로 절반이 들어간 때', 'Half entered'), '50%')}
        ${btn('t90', t('위로 90%가 들어간 때', '90% entered'), '90%')}
        ${btn('leave', t('같은 시각에 전신 보기', 'Show both bodies at this instant'), t('전신', 'Whole'))}
      </div>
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
      rate = 1,
      q = 1,
      stomach = false;
    const steps = phases(t);
    function select(at) {
      chosen = clips.find((x) => x.at === at) ?? clips[0] ?? null;
    }
    function release() {
      focus = null;
      detail = false;
      stomach = false;
      root.dataset.sipping = 'false';
      root.dataset.transit = 'false';
      get('overlay').hidden = true;
    }
    function setup(left, pair) {
      release();
      clips = pair?.trial?.day ? M.paired(left.drinks, pair.peer.drinks) : [];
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
    function begin(action, seconds = 0) {
      if (!chosen) return null;
      const change = action === 'reference';
      const transit = change || ['transit', 'through', 't90', 'half'].includes(action);
      if (change) q = (q + 1) % 3;
      if (!transit) stomach = false;
      focus = transit ? S.MotionSwallow.program(chosen, q) : chosen;
      root.dataset.transit = String(transit);
      root.dataset.sipping = 'true';
      get('overlay').hidden = false;
      if (action === 'replay' || action === 'restore' || action === 'transit' || action === 'through')
        rate = 1;
      if (transit) {
        if (change) return Math.min(focus.end, Math.max(seconds, focus.start));
        return focus.fraction(action === 't90' ? 0.9 : action === 'half' ? 0.5 : 0);
      }
      const at = M.moment(action === 'vessel' ? 'contact' : action);
      return at ? focus.peak - M.peak() + at : focus.start;
    }
    function snapshot() {
      return chosen
        ? { at: chosen.at, rate, active: !!focus, detail, transit: !!focus?.read, q, stomach }
        : null;
    }
    function restore(saved) {
      if (!saved) return;
      select(saved.at);
      if (!chosen) return;
      ctl('sip-at').value = String(chosen.at);
      q = saved.q ?? 1;
      if (saved.active) begin(saved.transit ? 'transit' : 'restore');
      rate = saved.rate;
      detail = !!saved.detail;
      stomach = !!saved.stomach && !!focus?.read;
    }
    function times() {
      return S.HomeSwallow.reference.seated.liquid;
    }
    function clock(elapsed, total, title) {
      const past = elapsed.toFixed(2) + ' / ' + total.toFixed(2) + ' s';
      label(ctl('time'), past);
      label(ctl('phase'), title);
      label(ctl('delta'), focus.side);
      const scrub = ctl('sip');
      scrub.max = String(total);
      scrub.value = String(elapsed);
      scrub.setAttribute('aria-valuetext', title + ' ' + past);
    }
    function showTransit(seconds) {
      const ref = ['Q1', t('중앙', 'Median'), 'Q3'][q] + ' ' + times()[q].toFixed(1) + t('초', 's');
      label(get('transit').querySelector('[data-w=mv-sip-reference]'), ref);
      const zoom = get('transit').querySelector('[data-w=mv-sip-stomach]');
      zoom.setAttribute('aria-pressed', String(stomach));
      label(zoom, stomach ? t('식도', 'Path') : t('위 확대', 'Zoom'));
      const state = focus.read(seconds);
      const stage = t('식도 통과 · 모형', 'Transit · model');
      clock(state.elapsed, focus.end - focus.start, stage);
      for (const [side, portion] of [
        ['A', state.left],
        ['B', state.right],
      ]) {
        const box = get(side);
        const f = portion ? portion.entered / portion.volume : 0;
        const caption = host.querySelector('#wcmp-' + side.toLowerCase() + '-title');
        label(
          caption,
          portion ? t('위로 ', 'In stomach ') + (f * 100).toFixed(0) + '%' : t('섭취 없음', 'No sip'),
        );
        const msg = portion
          ? t('식도 ', 'Esoph. ') +
            portion.remaining.toFixed(1) +
            t('  ·  위 ', '  ·  Stomach ') +
            portion.entered.toFixed(1) +
            ' mL'
          : t('이 시각에 마신 물 없음', 'No sip at this time');
        label(box.firstElementChild, msg);
        box.dataset.dry = String(!portion);
        const line = box.lastElementChild;
        line.firstElementChild.style.width = f * 100 + '%';
        line.title = t('위로 넘어간 비율 ', 'Share entering the stomach ') + (f * 100).toFixed(1) + '%';
      }
    }
    function geometry(primary, seconds) {
      if (!focus?.read) return {};
      const part = focus.read(seconds)[primary ? 'left' : 'right'];
      return {
        swallowFrame: S.SwallowMesh.frame(primary ? 0 : 1, part),
        levels: [0.049, 0, 0.078, 0, 1, 0, 0, 0],
        reveal: false,
      };
    }
    function show(first, second, seconds) {
      if (!focus) return;
      if (focus.read) return showTransit(seconds);
      const drink =
        focus.A?.peak === focus.peak
          ? (first?.pose?.drink ?? second?.pose?.drink)
          : (second?.pose?.drink ?? first?.pose?.drink);
      if (!drink) return;
      const elapsed = seconds - focus.start;
      const zoom = get('overlay').querySelector('[data-w=mv-sip-zoom]');
      zoom.setAttribute('aria-pressed', String(detail));
      label(zoom, detail ? t('상체', 'Torso') : t('확대', 'Zoom'));
      clock(elapsed, focus.end - focus.start, steps[drink.stage]);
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
      transit: () => !!focus?.read,
      geometry,
      detail: () => detail,
      stomach: () => stomach,
      zoom: () => {
        if (focus?.read) stomach = !stomach;
        else if (focus) detail = !detail;
      },
      speed: () => rate,
      cycle: () => {
        rate = rates[(rates.indexOf(rate) + 1) % rates.length];
      },
      info: (first, second, seconds) => {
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
          ? {
              ...snapshot(),
              duration: focus ? focus.end - focus.start : chosen.end - chosen.start,
              bolus: focus?.read?.(seconds) ?? null,
              left: state(first),
              right: state(second),
            }
          : null;
      },
    };
  }
  S.MotionSipView = Object.freeze({ panel, overlay, create, phases });
})(globalThis.HWMStudio);
