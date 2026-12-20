/* Published exercise endpoints. The optical patch is a locator on one
 * muscle. No local tissue oxygen estimator or individual traces are inferred.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body,
    D = S.Dynamics;
  const { circulation: lab, upright, respiration } = S.Studies;
  const { icon } = S.WorldView;
  const site = [-0.14575, 0.6021875, 0.033125]; // ~14 cm superior to right patella
  const clip = (x, a, b) => Math.min(b, Math.max(a, x));
  function dye(change) {
    const n = clip(-change / 32, 0, 1);
    return [0.065 + 0.225 * n, 0.905 - 0.56 * n, 0.78 + 0.22 * n];
  }
  function condition(group, key) {
    if (group < 0)
      return upright.stages.map(({ power, values }) => ({
        value: values[key].mean,
        sd: values[key].sd,
        predicted: values[key].predicted,
        mae: values[key].mae,
        label: power + ' W',
      }));
    const cohort = lab.groups[group];
    return cohort.observed.map((d, i) => ({
      value: d[key][0],
      sd: d[key][1],
      predicted: cohort.predicted[i][key],
      label: lab.rooms[i].temperature + ' °C',
    }));
  }
  function replay(group, key) {
    if (group < 0) {
      const at = (power) => [D.makeEvent('ergometer', 0, { amount: power, duration: 5 })];
      return { events: at(100), pinned: at(50), signal: key === 'muscle' ? 'oxygen' : key, trialMinute: 5 };
    }
    const at = ({ temperature, humidity, air }) => [
      D.makeEvent('heat', 0, { amount: temperature, humidity, air, duration: 34 }),
      D.makeEvent('ergometer', 2, { amount: 90, duration: 2 }),
      D.makeEvent('ergometer', 4, { amount: lab.groups[group].power, duration: 30 }),
    ];
    return { events: at(lab.rooms[1]), pinned: at(lab.rooms[0]), signal: key, trialMinute: 32 };
  }
  function markup(l) {
    const { t } = l;
    return `<section id="w-exercise">
     <div class="w-rg-tools">
       <div><button type="button" data-lab-group="-1">${t('50·100 W', '50 vs 100 W')}</button>
         <button type="button" data-lab-group="0">145.6 W</button>
         <button type="button" data-lab-group="1">123.6 W</button></div>
       <button type="button" data-lab="motion"></button>
     </div>
     <div class="w-rg-stage">
       <div class="w-lab-numbers" aria-live="polite"></div>
       <div id="w-lab-canvas" tabindex="0" role="img" aria-label="${t('측정 부위. 드래그로 회전, 두 손가락이나 휠로 확대. 키보드 방향키와 더하기, 빼기, 0으로 조작합니다.', 'Study sites. Drag or use arrows to orbit. Pinch, scroll, or use plus and minus for zoom and 0 for reset.')}"></div>
       <div class="w-lab-legend"></div>
       <div class="w-rg-nav">
        <button type="button" data-lab="fit">${icon('focus', 15)}${t('전신', 'Full body')}</button>
        <button type="button" data-lab="reset">${t('부위 확대', 'Focus')}</button>
        <button type="button" data-lab="out" aria-label="${t('축소', 'Zoom out')}">−</button>
        <button type="button" data-lab="in" aria-label="${t('확대', 'Zoom in')}">+</button>
       </div>
     </div>
     <div class="w-rg-rail">
       <div class="w-lab-heading"></div>
       <div class="w-lab-options"></div>
       <div class="w-lab-values"></div>
       <div class="w-lab-notes"></div>
     </div>
     <div class="w-lab-foot"><span></span><button type="button" class="w-primary" data-w="lab-replay"></button></div>
    </section>`;
  }

  function create(dialog, l, initialKey) {
    const { t, name } = l;
    const rootEl = dialog.querySelector('#w-exercise');
    const find = (sel) => rootEl.querySelector(sel);
    const button = (k) => find(`[data-lab="${k}"]`);
    const canvas = find('#w-lab-canvas'),
      rail = find('.w-rg-rail');
    const bd = B.create(canvas);
    const thigh = B.anatomy().ranges.get('FJ1442').id;
    const labels = {
      muscle: t('근육 산소포화도', 'Muscle oxygen saturation'),
      oxygen: t('산소 섭취량', 'Oxygen uptake'),
      flow: name('flow'),
      stroke: name('stroke'),
      breaths: name('breaths'),
      hr: name('hr'),
    };
    const units = {
      muscle: '%p',
      oxygen: 'L/min',
      flow: 'L/min',
      stroke: t('mL/회', 'mL/beat'),
      breaths: t('회/분', '/min'),
      hr: 'bpm',
    };
    const choices = ['muscle', 'breaths', 'oxygen', 'flow', 'stroke'];
    const heart = ['hr', 'flow', 'stroke', 'oxygen'];
    const abbrev = {
      muscle: 'SmO₂',
      breaths: name('breaths'),
      oxygen: 'VO₂',
      flow: t('심박출량', 'Cardiac output'),
      stroke: t('1회 박출량', 'Stroke vol.'),
      hr: name('hr'),
    };
    let group = initialKey === 'flow' || initialKey === 'stroke' ? 0 : -1;
    let key = group === 0 ? initialKey : initialKey === 'breaths' ? 'breaths' : 'muscle';
    let view,
      target,
      pairs,
      anim = null,
      raf = 0,
      ready = 0,
      disposed = false;
    const leg = () => key === 'muscle',
      card = () => key === 'hr' || key === 'stroke' || key === 'flow';
    const pulse = () => group >= 0 && card();
    const motionText = () =>
      pulse() ? t('심박', 'Beats') : key === 'breaths' ? t('호흡', 'Breathe') : t('회전', 'Orbit');
    const precision = () => (key === 'oxygen' || key === 'flow' ? 2 : 1);
    const number = (v, signed = false, digits = precision()) =>
      (v < 0 ? '−' : signed && v > 0 ? '+' : '') + Math.abs(v).toFixed(digits);
    function syncMotion() {
      button('motion').innerHTML = icon(anim ? 'pause' : 'play', 13) + (anim ? t('정지', 'Stop') : motionText());
      button('motion').setAttribute('aria-pressed', String(!!anim));
    }
    function rate(i) {
      if (pulse()) return lab.groups[group].observed[i].hr[0];
      if (key === 'breaths') return upright.breathingRest + pairs[i].value;
      return null;
    }
    function label() {
      const n = group < 0 ? upright.n : lab.groups[group].n;
      const cohort =
        group < 0
          ? t('토론토 · 직립 자전거', 'Toronto · Upright cycling')
          : t('류블랴나 · 온도 비교', 'Ljubljana · Heat exposure');
      find('.w-lab-heading').innerHTML = `<span>${cohort} · n = ${n}</span>
        <h3>${labels[key]}</h3>
        <small>${group < 0 ? t('앉아서 쉴 때 대비 · 각 5분', 'Change from seated rest · 5 min each') : t('30분 일정 부하 · 운동 중 수치', '30 min at fixed power · absolute')}</small>`;
      find('.w-lab-numbers').innerHTML = pairs
        .map(
          ({ label, value, sd }) =>
            `<div><span>${label}</span><div><b>${number(value, group < 0)}</b><small>${units[key]}</small></div><small>${t('표준편차', 'SD')} ${number(sd)}</small></div>`,
        )
        .join('');
      const tags = [...rootEl.querySelectorAll('[data-lab-group]')];
      for (const b of tags) b.setAttribute('aria-pressed', String(+b.dataset.labGroup === group));
      const controls = find('.w-lab-options'),
        menu = group < 0 ? choices : heart;
      if (controls.childElementCount !== menu.length)
        controls.innerHTML = menu
          .map((m) => `<button type="button" data-lab-key="${m}" aria-label="${labels[m]}">${abbrev[m]}</button>`)
          .join('');
      for (const b of controls.children) b.setAttribute('aria-pressed', String(b.dataset.labKey === key));
      syncMotion();
      const desc = leg()
        ? t('오른쪽 외측광근 · 측정 지점', 'Right vastus lateralis · sensor site')
        : card()
          ? t('심장 · 혈관', 'Heart · vessels')
          : t('폐 · 심장', 'Lungs · heart');
      const roll =
        rate(0) != null
          ? `<em>${number(rate(0))} · ${number(rate(1))} ${pulse() ? 'bpm' : t('회/분', '/min')}</em>`
          : '';
      find('.w-lab-legend').innerHTML = `<span>${desc}</span>${leg() ? '<em>0 <i></i> −32 %p</em>' : roll}`;
      const caption = find('.w-lab-foot span');
      caption.textContent = leg()
        ? t('내 설정에서 전신 산소 섭취량 비교', 'Compare whole-body VO₂ with my profile')
        : t('내 설정으로 두 조건 비교', 'Compare both with my profile');
      find('[data-w="lab-replay"]').innerHTML =
        (group < 0 ? '50 ↔ 100 W' : '23.2 ↔ 34.1 °C') + icon('arrow', 16);
    }

    // Each pair shares a signed axis. These are sample standard deviations,
    // not confidence intervals or prediction bands.
    function spread() {
      const ends = pairs.flatMap((p) => [p.value - p.sd, p.value + p.sd, p.predicted ?? p.value]);
      const step = key === 'oxygen' ? 0.25 : key === 'flow' ? 1 : key === 'hr' ? 10 : 5;
      const lo = Math.floor(Math.min(...ends) / step) * step,
        hi = Math.ceil(Math.max(...ends) / step) * step;
      const at = (n) => 6 + ((n - lo) / (hi - lo)) * 88;
      const bar = ({ value, sd, predicted, label }) => `<div class="w-lab-row"><span>${label}</span><div>
        <i style="left:${at(value - sd)}%;right:${100 - at(value + sd)}%"></i>
        <b style="left:${at(value)}%"></b>
        ${leg() ? '' : `<em style="left:${at(predicted)}%"></em>`}</div></div>`;
      return `<figure class="w-lab-spread" aria-hidden="true">
         <figcaption>● ${t('연구 평균 ± 표준편차', 'Study mean ± SD')}
           ${leg() ? '' : `<span>◆ ${t('모델', 'Model')}</span>`}</figcaption>
         ${pairs.map(bar).join('')}
         <div class="w-lab-ticks"><span>${units[key]}</span><div>
         ${[lo, lo < 0 && hi > 0 ? 0 : (lo + hi) / 2, hi].map((x) => `<span style="left:${at(x)}%">${Number(x.toFixed(3))}</span>`).join('')}</div></div></figure>`;
    }
    function compare() {
      const delta = pairs[1].value - pairs[0].value;
      const gap = pairs[1].predicted - pairs[0].predicted;
      const per = (p) => number(p, group < 0);
      const unit = units[key];
      const errors =
        group < 0
          ? t('개인별 평균 절대오차', 'Individual MAE')
          : t('집단 평균 간 절대 차이', 'Absolute gap in means');
      const rows = [
        [t('연구 평균', 'Study mean'), ...pairs.map((p) => per(p.value))],
        [t('표준편차', 'Study SD'), ...pairs.map((p) => number(p.sd))],
      ];
      if (!leg())
        rows.push(
          [t('모델값', 'Model'), ...pairs.map((p) => per(p.predicted))],
          [errors, ...pairs.map((p) => number(group < 0 ? p.mae : Math.abs(p.predicted - p.value)))],
        );
      const diff = t('오른쪽 − 왼쪽', 'Right − left');
      find('.w-lab-values').innerHTML = `<div class="w-lab-change">
        <span>${diff}</span>
        <b>${number(delta, true)} ${unit}</b>
        ${leg() ? '' : `<small>${t('모델', 'Model')} ${number(gap, true)} ${unit}</small>`}</div>
        ${spread()}<table><thead><tr><th>${unit}</th>${pairs.map((p) => `<th scope="col">${p.label}</th>`).join('')}</tr></thead>
          <tbody>${rows.map(([title, a, b]) => `<tr><th scope="row">${title}</th><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>`;
    }
    function methods() {
      let lead,
        detail,
        extra = '',
        credit;
      if (group < 0) {
        lead = leg()
          ? t(
              '오른쪽 무릎뼈에서 약 14 cm 위에 부착한 근적외선 센서의 측정값입니다. 원은 센서의 대략적인 위치입니다. 모델은 근육 산소포화도를 예측하지 않습니다.',
              'Near-infrared readings about 14 cm above the right kneecap. The disc marks an approximate sensor site. Muscle oxygen saturation is not modeled.',
            )
          : t(
              '두 부하에서 각각 측정한 변화량입니다. 모델도 매번 휴식에서 시작해 5분 후를 비교합니다. 평균 절대오차는 20명의 개인별 차이로 계산했습니다.',
              'Both workloads are changes from sitting. Each simulation starts from rest and ends at 5 min. Mean absolute errors use the 20 individual differences.',
            );
        if (key === 'breaths') {
          const benefits = [respiration.toronto, respiration.knoxville[0]];
          extra = `<h4>${t('50 W 기록으로 보정한 100 W 호흡수', '100 W breathing after 50 W calibration')}</h4>
          <p>${t('보정 전후의 평균 절대오차(회/분)와 오차가 줄어든 인원입니다.', 'Mean absolute errors (/min) and number with smaller errors.')}</p>
          ${benefits.map((v, i) => `<div>${i ? t('녹스빌', 'Knoxville') : t('토론토', 'Toronto')} <strong>${number(v.baseline.mae, false, 2)} → ${number(v.adjusted.mae, false, 2)}</strong> · ${v.improved}/${v.n}</div>`).join('')}
          <p>${t('녹스빌에서는 오차 차이의 95% 구간에 0이 포함됩니다. 내 기록은 기준 설정에서 따로 입력합니다.', 'The 95% interval for the change includes zero in Knoxville. Add your own prior readings in Profile.')}</p>`;
        }
        detail = t(
          '활동적인 성인 20명(여성 10명)이 기울인 자세와 직립 자세로 운동했습니다. 여기서는 직립 구간만 비교합니다. 호흡은 안정 시 평균 15.6회/분을 더한 속도로 움직입니다. 심박출량과 1회 박출량은 Modelflow 추정치입니다. 심박수는 원자료와 논문 표의 불일치로 제외했습니다.',
          '20 active adults (10 women) exercised upright and semi-upright. Only upright trials are shown. Breathing motion adds the seated mean of 15.6/min. Cardiac output and stroke volume were estimated by Modelflow. Heart rate was excluded because workbook values conflict with the paper.',
        );
        credit =
          'Bentley et al. (2025) · 10.1113/EP092256' +
          (key === 'breaths' ? '<br>Crouter et al. · 10.1371/journal.pone.0226290' : '');
      } else {
        const { age, mass, fitness } = lab.groups[group].person;
        lead = t(
          `평균 ${age}세, ${mass} kg, VO₂peak ${fitness} mL/kg/min인 남성 10명이 두 기온에서 운동했습니다. 결과는 집단 평균끼리 비교합니다.`,
          `10 men, mean age ${age}, mass ${mass} kg, VO₂peak ${fitness} mL/kg/min. The same group cycled at both temperatures. Comparisons use group means.`,
        );
        const mean = number(lab.mae[key]);
        extra = `<p>${t(`두 집단과 두 기온, 총 네 조건의 평균 절대 차이는 ${mean} ${units[key]}입니다.`, `Mean absolute gap across both groups and both temperatures (4 conditions) is ${mean} ${units[key]}.`)} ${t('모델은 더위에 따른 심박수와 심박출량 증가를 두 집단 모두에서 낮게 추정했습니다.', 'The model underestimated heat-related rises in heart rate and cardiac output in both groups.')}</p>`;
        detail = t(
          '훈련 전 일반 공기에서 휴식 2분, 90 W 2분, 최대 출력의 40%로 30분. 상대습도는 각각 47.2%, 48.1%입니다. 풍속은 0.3 m/s로 가정했습니다. 심박수는 심전도, 심박출량과 1회 박출량은 흉부 전기 임피던스로 측정한 마지막 5분 평균입니다. 모델은 30~34분 평균입니다.',
          'Before training, in normal air. Rest 2 min, 90 W for 2 min and 40% of peak power for 30 min. Relative humidity 47.2% and 48.1%. Assumed air speed 0.3 m/s. ECG and impedance measures cover the last 5 min. Model values average minutes 30–34.',
        );
        credit = 'Sotiridis et al. (2020) · 10.14814/phy2.14355';
      }
      const notes = t(
        '움직임은 평균 빈도를 표현한 예시입니다. 연구 조건을 내 설정에 적용해도 집단 측정값은 가져오지 않습니다.',
        'Motion illustrates mean rates. Replay transfers workloads alone to your profile.',
      );
      find('.w-lab-notes').innerHTML = `<p>${lead}</p>${extra}
        <details><summary>${t('측정 방법과 출처', 'Methods and sources')}</summary><p>${detail}</p><p>${notes}</p><small>${credit}<br>CC BY 4.0 · ${t('원자료 재분석', 'Adapted study data')}</small></details>`;
    }

    function draw(coarse = false, elapsed = 0) {
      if (disposed || !view) return;
      const f = B.frame({ ...view, x: 0, y: 0, zoom: 1 }, 1, 2);
      const [x, y] = f.project(target);
      const weight = clip((view.zoom - 1) / 1.25, 0, 1);
      view.x = ((0.5 - x) / f.scale) * weight;
      view.y = ((y - 1) / f.scale) * weight;
      const levels = leg()
        ? [0.06, 1, 0.21, 0.02, 0, 0, 0, 0.1]
        : card()
          ? [0.04, 0.015, 0.09, 0.02, 0.06, 0.24, 1, 0.52]
          : [0.07, 0.045, 0.12, 0.02, 0.08, 0.83, 1, 0.54];
      const focus = leg() ? 1 : card() ? 6 : 5;
      const snap = (i) => {
        const phase = ((rate(i) * elapsed) / 60000) % 1;
        return {
          levels,
          focus,
          part: 0,
          reveal: false,
          beat: pulse() ? phase : 0,
          breath: key === 'breaths' ? phase : 0.38,
          spot: leg() ? { position: site, radius: 0.026, target: thigh, color: dye(pairs[i].value) } : null,
        };
      };
      bd.draw(view, { ...snap(1), reference: snap(0) }, coarse);
    }
    function stop() {
      if (anim) {
        anim = null;
        syncMotion();
      }
      root.cancelAnimationFrame(raf);
      raf = 0;
      root.clearTimeout(ready);
    }
    function run(now) {
      if (!anim || disposed) return;
      const elapsed = now - anim.start;
      if (!rate(0)) view.yaw = anim.yaw + Math.sin(elapsed * 0.00066) * (leg() ? 0.56 : 1.05);
      if (now - anim.last > 29) {
        draw(true, elapsed);
        anim.last = now;
      }
      raf = root.requestAnimationFrame(run);
    }
    function move() {
      stop();
      draw(true);
      ready = root.setTimeout(() => draw(), 125);
    }
    function home() {
      stop();
      target = leg() ? site : card() ? [0.02, 1.28, 0.033] : [0, 1.28, 0];
      view = {
        ...B.initialView(),
        zoom: leg() ? 4.05 : card() ? 5.75 : 4.1,
        yaw: leg() ? -1.08 : card() ? -0.28 : -0.16,
      };
      draw();
    }
    function zoom(m) {
      view.zoom = clip(view.zoom * m, 1, 9);
      move();
    }
    function refresh() {
      pairs = condition(group, key);
      label();
      compare();
      methods();
      home();
      rail.scrollTop = 0;
    }
    rootEl.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.labKey) {
        key = b.dataset.labKey;
        refresh();
      } else if (b.dataset.labGroup) {
        group = +b.dataset.labGroup;
        if (!(group < 0 ? choices : heart).includes(key)) key = group < 0 ? 'muscle' : 'hr';
        refresh();
      } else if (b.dataset.lab === 'motion') {
        if (anim) {
          stop();
          draw();
          return;
        }
        stop();
        anim = { start: performance.now(), yaw: view.yaw, last: 0 };
        syncMotion();
        raf = root.requestAnimationFrame(run);
      } else if (b.dataset.lab === 'fit') {
        stop();
        view = B.initialView();
        draw();
      } else if (b.dataset.lab === 'reset') home();
      else if (b.dataset.lab === 'in') zoom(1.28);
      else if (b.dataset.lab === 'out') zoom(1 / 1.28);
    });
    const plots = new Map();
    let hit;
    const dist = () => {
      const [a, b] = plots.values();
      return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || plots.size >= 2) return;
      stop();
      canvas.setPointerCapture(e.pointerId);
      plots.set(e.pointerId, { x: e.clientX, y: e.clientY });
      hit = plots.size === 1 ? { x: e.clientX, y: e.clientY } : null;
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = plots.get(e.pointerId);
      if (!p) return;
      const before = plots.size === 2 ? dist() : 0;
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      if (hit && Math.hypot(e.clientX - hit.x, e.clientY - hit.y) < 4) return;
      hit = null;
      p.x = e.clientX;
      p.y = e.clientY;
      if (before) zoom(dist() / before);
      else {
        view.yaw += dx * 0.009;
        view.pitch = clip(view.pitch + dy * 0.007, -1.3, 1.3);
        move();
      }
    });
    const end = (e) => {
      if (!plots.delete(e.pointerId) || plots.size) return;
      stop();
      draw();
      if (hit && e.type === 'pointerup') {
        const rect = canvas.getBoundingClientRect();
        const part = bd.pick(e.clientX - rect.left, e.clientY - rect.top);
        if (part) {
          const desc = find('.w-lab-legend span');
          desc.title = desc.textContent = (l.ko ? part.ko : part.name) + ' · ' + part.key;
        }
      }
      hit = null;
    };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, end);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(Math.exp(-clip(e.deltaY * 0.002, -0.45, 0.45)));
      },
      { passive: false },
    );
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') view.yaw += e.key === 'ArrowRight' ? 0.17 : -0.17;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        view.pitch = clip(view.pitch + (e.key === 'ArrowUp' ? -0.1 : 0.1), -1.3, 1.3);
      else if (e.key === '0') home();
      else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 1 / 1.25 : 1.25);
      else return;
      e.preventDefault();
      move();
    });
    const observer = new ResizeObserver(() => draw());
    observer.observe(canvas);
    refresh();
    return {
      replay: () => replay(group, key),
      dispose() {
        disposed = true;
        stop();
        observer.disconnect();
        bd.dispose();
      },
    };
  }
  S.TrialMap = Object.freeze({ create, markup, condition, replay, dye });
})(globalThis);
