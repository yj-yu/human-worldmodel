/* Two heat trials on the same people. All observations are group means.
 * The model trace is an average of the separate chamber runs. The calibration
 * control forecasts for a new, hypothetical subject and never alters the day.
 */
(function (S) {
  'use strict';
  const { btn, icon } = S.WorldView;
  const record = S.ScapulaData;
  const mint = '#7eeed6',
    peach = '#ffb078',
    ice = '#bfccff';
  const fields = [
    [0.079, 1.268, 0.05, 0.055],
    [-0.079, 1.268, 0.09, 0.09],
  ];
  const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');
  function markup(t) {
    const mass = record.mass.map((v) => fmt(v, 1)).join(' → ');
    const key = (k, title, body) => btn('ht-lab-' + k, title, body);
    return `<div id="wht-patchView" hidden>
     <div id="wht-papers">
       <svg width="100%" height="100%" id="wht-sheets" aria-hidden="true">${[mint, peach]
         .map(
           (
             color,
             j,
           ) => `<path id="wht-perimeter${j}" stroke="${color}" fill="${color}" fill-opacity=".59" stroke-width="1.7"/>
          <path id="wht-lead${j}" stroke="${color}" stroke-dasharray="2 3" fill="none"/>`,
         )
         .join('')}</svg>
       <div id="wht-absorb"><small>${t('왼쪽 견갑부 · 패치', 'Left scapula · patch')}</small><strong></strong><span>mg/cm²/min</span></div>
       <div id="wht-iodine"><small>${t('오른쪽 견갑부 · 요오드', 'Right scapula · iodine')}</small><strong></strong><span></span></div>
       <div id="wht-turn">${key('reset', t('등으로 돌아가기', 'Return to back'), icon('rotate', 14) + t('등', 'Back'))}</div>
     </div>
     <section id="wht-lab" aria-label="${t('발한 실험 비교', 'Chamber comparison')}">
       <div class="wht-labrow">
         <strong>${t('패치 실험', 'Patch study')}<small>${record.n}${t('명 · 4일 간격', ' adults · 4 days apart')}</small></strong>
         ${key('close', t('땀샘 단면으로 돌아가기', 'Return to gland'), t('단면으로', 'Gland') + icon('arrow', 12))}
       </div>
       <div class="wht-labrow wht-picker">
         ${key('compare', t('두 시험의 측정값', 'Compare trials'), t('두 시험 비교', 'Two trials'))}
         ${key('fit', t('첫 시험의 한 단계로 보정', 'Use one observation'), t('한 번 보정', 'Calibrate'))}
       </div>
       <div id="wht-observations">
        <div class="wht-labrow"><span>${t('패치 발한량', 'Patch rate')} · mg/cm²/min</span>
         <div class="wht-dots"><i>${t('1차', 'T1')}</i><i>${t('2차', 'T2')}</i><i>${t('모형', 'Model')}</i></div></div>
        <svg id="wht-patchPlot" viewBox="0 0 320 97" width="100%" role="img"></svg>
        <div id="wht-patchIndex">
          ${[t('휴식', 'Rest'), '200', '250', '300'].map((s, i) => key('stage' + i, i ? s + ' W/m²' : s, s)).join('')}
        </div>
        <p>${t('목표 열 생산량 (W/m²) · 단계별 30분, 운동 사이 10분 휴식', 'Heat target (W/m²) · 30 min each, 10 min between rides')}</p>
        <div id="wht-patchStats">${Array.from({ length: 6 }, (_, i) => `<div id="wht-stat${i}"><small></small><strong></strong></div>`).join('')}</div>
        <p id="wht-methods"></p>
        <p>${t('왼쪽 패치와 오른쪽 요오드 자국은 다른 측정입니다. 등 전체의 모형은 18회 평균입니다.', 'Left patch and right iodine spots measure different things. The back model averages 18 visits.')}</p>
       </div>
       <div id="wht-calibrate" hidden>
        <label for="wht-low" class="wht-labrow">${t('가상 1차 패치 · 200 W/m²', 'Trial 1 input · 200 W/m²')} <b id="wht-amount"></b></label>
        <input id="wht-low" type="range" min="0" max="3" step=".05" value="1.1">
        <small id="wht-grams"></small>
        <div class="wht-labrow wht-picker">
         ${key('offset', t('저강도에서의 차이를 더하기', 'Carry the offset'), t('차이 더하기', 'Offset'))}
         ${key('slope', t('강도별 기울기 학습 · 보조 분석', 'Fit separate slopes · secondary analysis'), t('학습한 기울기', 'Fit slopes'))}
        </div>
        <div id="wht-future" role="status"></div>
        <p id="wht-rule"></p>
        <div id="wht-modelScore">
          <span>${t('참가자별 제외 검증 · 평균 절대오차', 'Held-out people · mean absolute error')}</span>
          <strong><span id="wht-offsetError"></span> <small>mg/cm²/min</small></strong>
          <small id="wht-labN"></small>
        </div>
        <p>${t('전신 질량 감소를 자체 측정으로 보정한 오차는 ' + mass + ' g입니다. 두 시험만으로 개인의 수분 손실을 판단할 수 없습니다.', 'For whole-body mass loss, using its own low-stage measurement gave errors of ' + mass + ' g. Two trials cannot establish individual hydration.')}</p>
       </div>
       <small>Peel et al. 2022 · S1 Data · CC BY 4.0</small>
     </section>
   </div>`;
  }

  // Sample the posterior surface on the native atlas. These squares locate
  // the two collection methods approximately, with no reconstructed pores.
  let outlines;
  function locations() {
    if (outlines) return outlines;
    const { vertices: p, indices: idx } = S.Body.anatomy().layers[0];
    const triangles = [];
    for (let i = 0; i < idx.length; i += 3) {
      const a = 12 * idx[i],
        b = 12 * idx[i + 1],
        c = 12 * idx[i + 2];
      if (p[a + 2] > 0 || Math.abs(p[a]) > 0.18 || p[a + 1] < 1.17 || p[a + 1] > 1.37) continue;
      triangles.push([a, b, c]);
    }
    function point(x, y) {
      let z = Infinity;
      for (const [a, b, c] of triangles) {
        const dx = p[b] - p[a],
          dy = p[b + 1] - p[a + 1],
          ex = p[c] - p[a],
          ey = p[c + 1] - p[a + 1];
        const det = dx * ey - dy * ex;
        if (Math.abs(det) < 1e-13) continue;
        const u = ((x - p[a]) * ey - (y - p[a + 1]) * ex) / det,
          v = ((y - p[a + 1]) * dx - (x - p[a]) * dy) / det;
        if (u >= 0 && v >= 0 && u + v <= 1)
          z = Math.min(z, p[a + 2] * (1 - u - v) + p[b + 2] * u + p[c + 2] * v);
      }
      return [x, y, Number.isFinite(z) ? z : -0.12];
    }
    outlines = fields.map(([x, y, w, h]) => {
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      const rim = Array.from({ length: 32 }, (_, i) => {
        const j = Math.floor(i / 8),
          a = corners[j],
          b = corners[(j + 1) % 4],
          t = i / 8 - j;
        return point(x + (w * (a[0] * (1 - t) + b[0] * t)) / 2, y + (h * (a[1] * (1 - t) + b[1] * t)) / 2);
      });
      return { rim, center: point(x, y) };
    });
    return outlines;
  }

  function create(ui, buttons, t) {
    let stage = 3,
      fit = false,
      ready = false,
      learned = false;
    const estimate = () =>
      S.SweatBudget.estimate(
        ui.low.valueAsNumber,
        record.visits.patch[0],
        learned ? record.slopes : undefined,
      );
    const key = (k) => buttons['lab-' + k];
    const press = (k, on) => key(k).setAttribute('aria-pressed', String(on));
    const avg = (k) => 0.5 * (record.visits[k][0][stage] + record.visits[k][1][stage]);
    function plot() {
      const [a, b] = record.visits.patch;
      const row = record.model.demand;
      const Y = (v) => 90 - v * 31.8;
      let svg = '';
      for (let j = 0; j < 3; j++) svg += `<path d="M0 ${Y(j)}H320" stroke="#34485a" stroke-dasharray="3 3"/>`;
      for (let i = 0; i < 4; i++) {
        const x = 40 + 80 * i;
        if (stage === i)
          svg += `<rect x="${x - 39}" width="78" height="95" rx="6" fill="#6eead8" opacity=".078"/>`;
        for (let j = 0; j < 2; j++) {
          const v = (j ? b : a)[i],
            color = j ? peach : mint,
            cx = x + (j ? 16 : -16);
          svg += `<rect x="${cx - 10}" y="${Y(v)}" width="20" height="${v * 31.8}" rx="2" fill="${color}" opacity="${i === stage ? 0.95 : 0.62}"/>
             <text x="${cx}" y="${Y(v) - 3}" text-anchor="middle" fill="${color}" font-size="10">${fmt(v)}</text>`;
        }
        svg += `<path d="M${x - 4} ${Y(row[i])}l4 -4 4 4 -4 4Z" fill="${ice}"/>`;
        press('stage' + i, i === stage);
      }
      ui.patchPlot.innerHTML = svg;
      ui.patchPlot.setAttribute(
        'aria-label',
        t('운동 단계별 패치 발한량과 모형', 'Patch rates and back estimates by stage') +
          ' · ' +
          [a, b, row].map((r) => r.map((v) => fmt(v)).join(', ')).join(' / '),
      );
    }
    function calibration() {
      const value = ui.low.valueAsNumber;
      const estimates = estimate();
      press('slope', learned);
      press('offset', !learned);
      const slopes = record.slopes.map((v) => fmt(v)).join(' / ');
      ui.rule.textContent =
        (learned
          ? t(
              '1차 저강도에서 평균과의 차이에 ' +
                slopes +
                '를 곱해 각 평균에 더합니다. 9명 학습 · 보조 분석.',
              'Multiply the low-stage difference by ' +
                slopes +
                ' and add to the respective means. Nine training subjects · exploratory.',
            )
          : t(
              '1차 저강도에서 평균과의 차이를 두 강도의 평균에 각각 더합니다.',
              'Add the low-stage difference to each higher trial 1 mean.',
            )) + t(' 일정은 유지됩니다.', ' The day stays unchanged.');
      const error = learned ? record.secondary.error : record.personal;
      const improved = learned ? record.secondary.better : record.better;
      ui.offsetError.textContent = fmt(record.population, 3) + ' → ' + fmt(error, 3);
      ui.labN.textContent =
        t('개선 ', 'Improved in ') +
        improved +
        '/' +
        record.n +
        (learned
          ? t(' · 별도 자료에서 재검증 필요', ' · Needs external validation')
          : ' · Δ ' +
            fmt(record.difference, 3) +
            ' · 95% [' +
            record.interval.map((x) => fmt(x, 3)).join(', ') +
            ']');
      const unit = ' mg/cm²/min';
      ui.absorb.querySelector('strong').textContent = fmt(value, 2);
      ui.perimeter0.style.fillOpacity = fmt(0.18 + 0.23 * value);
      ui.amount.textContent = fmt(value) + unit;
      ui.low.setAttribute('aria-valuetext', ui.amount.textContent);
      ui.grams.textContent =
        t('패치 27.5 cm² × 5분 → ', '27.5 cm² × 5 min → ') + fmt(0.1375 * value, 3) + ' g';
      ui.future.innerHTML = [250, 300]
        .map(
          (stage, i) => `<div>
       <small>${t('2차 예측', 'Trial 2')} · ${stage} W/m²</small>
       <strong>${fmt(estimates[i])}</strong>${unit}
       <small>${t('보정 전', 'Before')} ${fmt(record.visits.patch[0][2 + i])}</small>
       </div>`,
        )
        .join('');
    }
    function render() {
      ui.observations.hidden = fit;
      ui.calibrate.hidden = !fit;
      press('compare', !fit);
      press('fit', fit);
      if (fit) calibration();
      plot();
      const stat = (i, label, value) => {
        ui['stat' + i].firstElementChild.textContent = label;
        ui['stat' + i].lastElementChild.textContent = value;
      };
      stat(0, t('패치 평균', 'Mean patch'), fmt(avg('patch'), 3));
      stat(1, t('등 모형', 'Back model'), fmt(record.model.demand[stage], 3));
      stat(2, t('질량 감소', 'Mass loss'), fmt(avg('loss'), 0) + ' g');
      const power = record.visits.power;
      stat(
        3,
        t('기계 출력', 'Cycle power'),
        stage ? fmt(0.5 * (power[0][stage - 1] + power[1][stage - 1]), 1) + ' W' : '—',
      );
      stat(4, t('피부 4곳', 'Skin · 4 sites'), fmt(avg('skin'), 1) + ' °C');
      stat(5, t('실내', 'Room'), fmt(avg('temperature'), 1) + '° · ' + fmt(avg('humidity'), 0) + '%');
      ui.absorb.querySelector('strong').textContent = fmt(avg('patch'), 3);
      ui.iodine.querySelector('strong').textContent = fmt(avg('count'), 0) + t('개', ' spots');
      ui.iodine.lastElementChild.textContent = fmt(avg('area')) + t('% 면적', '% coverage');
      ui.methods.textContent =
        (stage
          ? t('왼쪽 5 × 5.5 cm · 운동 마지막 5분', 'Left 5 × 5.5 cm · last 5 min of exercise')
          : t('휴식 패치 채취 시점 불명확', 'Rest patch timing unclear')) +
        t(' / 오른쪽 9 × 9 cm · 종료 시 5초', ' / Right 9 × 9 cm · final 5 s');
      if (fit) {
        ui.absorb.querySelector('strong').textContent = fmt(ui.low.valueAsNumber, 2);
        ui.absorb.firstElementChild.textContent = t('가상 패치 · 200', 'Input · 200');
        ui.iodine.hidden = true;
      } else {
        ui.absorb.firstElementChild.textContent = t('왼쪽 견갑부 · 패치', 'Left scapula · patch');
        ui.perimeter0.style.fillOpacity = '';
        ui.iodine.hidden = false;
      }
    }
    function annotate(frame) {
      const facing = frame.m[8] < -0.42;
      const y0 = ui.patchView.offsetTop;
      ui.sheets.style.visibility = facing ? 'visible' : 'hidden';
      if (!facing) return;
      for (const [i, a] of locations().entries()) {
        const poly = ui['perimeter' + i],
          line = ui['lead' + i];
        const badge = i ? ui.iodine : ui.absorb;
        const [x, y] = frame.project(a.center);
        const visible =
          !(fit && i) && x >= 0 && x < ui.papers.clientWidth && y > y0 && y < ui.patchView.clientHeight + y0;
        poly.style.display = line.style.display = visible ? '' : 'none';
        if (!visible) continue;
        const points = a.rim.map((p) => {
          const [x, y] = frame.project(p);
          return fmt(x, 1) + ' ' + fmt(y - y0, 1);
        });
        poly.setAttribute('d', 'M' + points.join('L') + 'Z');
        const bx = badge.offsetLeft + badge.offsetWidth / 2,
          by = badge.offsetTop + (i ? 0 : badge.offsetHeight);
        line.setAttribute('d', `M${bx} ${by}L${x} ${y - y0}`);
      }
    }
    function toggle(open) {
      ui.patchView.hidden = !open;
      if (open && !ready) {
        fit = false;
        stage = 3;
        render();
        ui.lab.scrollTop = 0;
      }
      ready = open;
    }
    function command(k) {
      if (k === 'offset' || k === 'slope') {
        learned = k === 'slope';
        calibration();
        return;
      }
      if (k === 'fit' || k === 'compare') {
        fit = k === 'fit';
        ui.lab.scrollTop = 0;
      }
      if (k.startsWith('stage')) stage = +k.at(-1);
      render();
    }
    function slider(el) {
      if (el !== ui.low) return false;
      calibration();
      return true;
    }
    function info() {
      return !ready
        ? null
        : {
            stage,
            fit,
            mean: avg('patch'),
            spots: avg('count'),
            input: ui.low.valueAsNumber,
            estimates: estimate(),
            learned,
            people: record.n,
          };
    }
    return {
      toggle,
      command,
      slider,
      info,
      annotate,
      restore(state) {
        ui.low.value = state.input;
        ({ fit, stage, learned } = state);
        ready = true;
        render();
      },
      width: () => ui.patchView.clientWidth - ui.papers.clientWidth,
    };
  }
  S.PatchStudy = Object.freeze({ markup, create, locations });
})(globalThis.HWMStudio);
