/* Inspect an illustrative meal swallow while the hand and day are
 * parked at their shared handoff. Keep the local clock reversible. */
(function (S) {
  'use strict';
  const P = S.BitePassage;
  const b = (key, label, text = label) => S.WorldView.btn('mv-bp-' + key, label, text);
  function panel(t) {
    return `<div id="wbp-card" hidden>
    <div class="wbite-top"><strong>${t('식도 통과', 'Esophageal transit')}</strong>${b('csv', t('한입의 식도 통과 기록 저장', 'Save transit fractions'), 'CSV')}</div>
    <p id="wbp-day"></p>
    <div class="wbite-top">
      <label for="wmv-bp-q">${t('90% 통과', '90% cleared')}</label>
      <select id="wmv-bp-q">${S.HomeSwallow.reference.seated.jelly.map((v, i) => `<option value="${i}">${[t('빠름 · Q1', 'Q1'), t('중앙', 'Median'), t('느림 · Q3', 'Q3')][i]} · ${v.toFixed(1)} s</option>`).join('')}</select>
    </div>
    <div id="wbp-split" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <table><thead><tr><th scope="col">${t('위치', 'Location')}</th><th scope="col">%</th><th scope="col">${t('식품 g', 'Food g')}</th></tr></thead><tbody>${[t('식도 상부', 'Upper third'), t('중부', 'Middle'), t('하부', 'Lower'), t('위로 이동', 'To stomach')].map((n) => `<tr><th scope="row">${n}</th><td></td><td></td></tr>`).join('')}</tbody></table>
    <p id="wbp-sum"></p>
    <p id="wbp-ref">${t('앉아서 젤리 약 2 g을 삼킨 31명의 90% 통과 시간을 사용합니다. 식도 상부 신호 정점에서 시작합니다. 중간 분포와 음식의 이동은 예시입니다.', 'Seated T90 from 31 people swallowing about 2 g of jelly. Time starts at peak upper esophageal signal. Intermediate fractions and the food path are illustrative.')}</p>
    <details><summary>${t('기준 시각과 한입의 양', 'Time origin and portion size')}</summary>
    <p>${t('식도에 남은 신호가 10%일 때 멈춥니다. 50% 시각은 모형이 보간합니다. 표의 g은 선택한 한입에 같은 비율을 적용한 추정량입니다. 표식의 굵기는 부피를 뜻하지 않습니다.', 'The clock stops with 10% left in the esophagus. The model interpolates 50%. We apply these fractions to the selected bite. Marker width does not represent volume.')}</p>
    <p>${t('삼키는 동작의 끝에 일정을 정지했습니다. 통과 시간을 바꿔도 씹는 박자나 하루의 혈당, 총섭취량이 바뀌지 않습니다.', 'The day is paused at the end of the gesture. Selecting another transit time leaves chew rate, day glucose and the scheduled dose unchanged.')}</p>
    <p>Sood et al. · 2020<br>DOI ${S.HomeSwallow.reference.doi}</p>
    </details>
  </div>`;
  }
  function controls(t) {
    return `<div class="wbite-actions" id="wbp-actions" hidden>
    ${b('restart', t('식도 상부에서 다시 재생', 'Replay from the proximal peak'), S.WorldView.icon('reset', 14))}
    ${b('back', t('삼키는 순간의 입안으로', 'Back to the oral section'), t('입안', 'Bite'))}
    ${b('half', t('절반이 위로 넘어간 모의 시각', 'Interpolated halfway point'), '50%')}
    ${b('end', t('90% 통과 기준 시각', '90% reference endpoint'), '90%')}
    ${b('zoom', t('위 확대와 이동 표식 추적 전환', 'Switch stomach and tracking camera'), t('위 확대', 'Stomach'))}
    ${b('leave', t('전신으로 돌아가기', 'Back to both bodies'), S.WorldView.icon('close', 14))}
  </div>`;
  }
  function create(host, root, t) {
    const name = (k) => host.querySelector('#wbp-' + k);
    const btn = (k) => host.querySelector('[data-w=mv-bp-' + k + ']');
    const ctl = (k) => host.querySelector('#wmv-' + k);
    const label = (node, v) => {
      if (node.textContent !== v) node.textContent = v;
    };
    const press = (k, v) => btn(k).setAttribute('aria-pressed', String(v));
    let program = null,
      slot = null,
      clock = 0,
      zoom = false,
      percentile = 1,
      last = null,
      frame = null;
    function set(on) {
      root.dataset.passing = String(on);
      name('card').hidden = name('actions').hidden = !on;
      host.querySelector('#wbite-hand').hidden = on;
      const card = host.querySelector('#wbite-card');
      if (card) card.dataset.passing = String(on);
      ctl('bite').setAttribute(
        'aria-label',
        on
          ? t('식도 상부 신호 정점 이후 시간', 'Seconds from upper esophageal peak')
          : t('한입 동작 시간', 'Bite motion time'),
      );
    }
    function release() {
      if (program) set(false);
      program = slot = frame = last = null;
      clock = 0;
    }
    function start(focus, saved = null) {
      zoom = saved?.zoom ?? false;
      percentile = saved?.q ?? percentile;
      slot = focus;
      program = P.program(focus, percentile);
      clock = saved?.clock ?? 0;
      set(true);
      ctl('bp-q').value = String(percentile);
      return program.at;
    }
    function save() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(program.csv());
      a.download =
        'bolus-' +
        slot.plan.at +
        '-' +
        (slot.dose ? slot.i + 1 : 'sample') +
        '-q' +
        (1 + percentile) +
        '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    function action(k, value) {
      if (!program) return;
      if (k === 'q') {
        const phase = clock / program.end;
        percentile = value;
        program = P.program(slot, value);
        clock = phase * program.end;
        ctl('bp-q').value = String(value);
      } else if (k === 'seek') clock = Math.min(program.end, Math.max(0, value));
      else if (k === 'restart') clock = 0;
      else if (k === 'half') clock = program.half;
      else if (k === 'end') clock = program.end;
      else if (k === 'play' && clock >= program.end) clock = 0;
      else if (k === 'zoom') zoom = !zoom;
      else if (k === 'csv') save();
    }
    function advance(dt) {
      clock = Math.min(program.end, clock + dt);
      return clock >= program.end;
    }
    const percent = (v) => (100 * v).toFixed(1) + '%';
    const grams = (v) => (v == null ? '—' : v > 0 && v < 0.005 ? '<0.01' : v.toFixed(2));
    const snap = () => (program ? { q: percentile, clock, zoom } : null);
    const info = () =>
      !program
        ? null
        : {
            ...snap(),
            end: program.end,
            at: program.at,
            half: program.half,
            sample: program.read(clock),
          };
    function show(trial) {
      const s = program.read(clock);
      last = s;
      frame = S.SwallowMesh.solid(s);
      const title = (k, v) => label(host.querySelector('#wcmp-' + k + '-title'), v);
      const part = (k) => host.querySelector('#wbite-' + k);
      const where =
        s.center < 1 / 3
          ? t('상부', 'Upper')
          : s.center < 2 / 3
            ? t('중부', 'Middle')
            : s.center < 1
              ? t('하부', 'Lower')
              : t('위', 'Stomach');
      title('a', t('식도와 위', 'Transit'));
      title('b', zoom ? t('위 입구', 'Stomach') : t('표식 추적', 'Follow'));
      const amount = (g) => (g == null ? '' : ' · ' + grams(g) + ' g');
      label(part('which'), t('식도 ', 'Tube ') + percent(s.left) + amount(s.inTube));
      label(part('gap'), t('위 ', 'Stomach ') + percent(s.entered) + amount(s.inStomach));
      part('progress').style.width = (100 * clock) / program.end + '%';
      label(ctl('time'), clock.toFixed(2) + ' / ' + s.end.toFixed(1) + ' s');
      label(ctl('phase'), where);
      label(ctl('delta'), t('별도 시계', 'Study'));
      const track = ctl('bite');
      track.max = String(s.end);
      track.value = String(clock);
      track.setAttribute('aria-valuetext', where + ' · ' + clock.toFixed(2) + ' s');
      label(btn('zoom'), zoom ? t('추적', 'Follow') : t('위 확대', 'Stomach'));
      press('half', Math.abs(0.5 - s.entered) < 1e-6);
      press('end', clock === s.end);
      const date = S.LiveMotionPlot.time(trial.a, program.at);
      label(name('day'), t('일정 정지 · ', 'Day paused · ') + date);
      const rows = name('card').querySelector('tbody').rows;
      s.regions.forEach((x, i) => {
        const cells = rows[i].cells;
        label(cells[1], (x * 100).toFixed(1));
        label(cells[2], grams(s.portions?.[i]));
        name('split').children[i].style.width = 100 * x + '%';
      });
      label(
        name('sum'),
        slot.dose
          ? t('표시한 한입 ', 'Selected ') +
              grams(s.grams) +
              ' g · ' +
              t('위로 ', 'to stomach ') +
              grams(s.inStomach) +
              ' g'
          : t('한입의 무게 미상 · 비율만 표시', 'Unknown bite mass · fractions only'),
      );
    }
    function geometry(left) {
      return {
        swallowFrame: frame,
        levels: left ? [0.135, 0, 0.21, 0, 1, 0.12, 0.15, 0.25] : [0, 0, 0, 0, 1, 0, 0, 0],
        reveal: false,
        tractOnly: false,
      };
    }
    function framing(left, v, pose) {
      const bone = pose.bones.subarray(8, 16);
      const target = left ? [0.027, 1.292, 0.014] : zoom ? [0.042, 1.175, 0.043] : frame.point(last.center);
      const center = S.GaitRig.point(bone, target);
      return {
        view: v,
        center,
        span: left ? 0.238 : zoom ? 0.164 : 0.11,
        height: left ? 0.397 : zoom ? 0.174 : 0.149,
        bottom: 65,
        gap: 35,
      };
    }
    return {
      release,
      start,
      action,
      advance,
      show,
      geometry,
      framing,
      snap,
      info,
      active: () => !!program,
      stamp: () => (program ? clock : 'off'),
    };
  }
  S.BitePassageView = Object.freeze({ panel, controls, create });
})(globalThis.HWMStudio);
