/* Observe a portion at the resolution of the day solver. The hand uses
 * seconds, the glucose and specimen ledgers use completed minutes. */
(function (S) {
  'use strict';
  const F = S.BiteTrace,
    M = S.OralMap,
    V = S.WorldView,
    B = S.BodyResponseMesh;
  const btn = (k, label, content = label) => V.btn('mv-bt-' + k, label, content);
  const names = (t) => [
    t('위', 'Stomach'),
    t('소장', 'Bowel'),
    t('혈중', 'Blood'),
    t('콩팥', 'Renal'),
    t('요관', 'Transit'),
    t('방광', 'Bladder'),
  ];
  const body = ['a', 'b'];
  const hue = ['#69efd3', '#ffbf7c'];
  function tools(t) {
    return `<nav id="wbt-tools" hidden aria-label="${t('표식 경로', 'Marker pathway')}">
    ${names(t)
      .map((v, i) => btn('site-' + i, t(...M.sites[i].name), v))
      .join('')}
   </nav>`;
  }
  function overlay(t) {
    return `<div id="wbt-overlay" hidden>
   <canvas aria-hidden="true"></canvas>
   <div id="wbt-dock">
    <div id="wbt-summary">${body.map((k) => `<div><span id="wbt-${k}-amount"></span><small id="wbt-${k}-part"></small></div>`).join('')}</div>
    <div id="wbt-actions">
    ${btn('mouth', t('선택한 A 한입의 입안 단면으로', 'Show the selected A bite'), t('입안', 'Bite'))}
    ${btn('peak-a', t('A 표식이 가장 많은 시각', 'Peak marker in A'), t('A 최대', 'Peak A'))}
    ${btn('peak-b', t('B 표식이 가장 많은 시각', 'Peak marker in B'), t('B 최대', 'Peak B'))}
    ${btn('void', t('식사 후 배뇨 시각', 'Next void after this meal'), t('소변', 'Void'))}
    ${btn('zoom', t('전신, 몸통과 장기를 번갈아 보기', 'Cycle through body, trunk and organ views'), t('확대', 'Zoom'))}
    ${btn('leave', t('전신 비교로 돌아가기', 'Return to the paired day'), V.icon('close', 14))}
    </div>
   </div>
   </div>`;
  }
  function panel(t) {
    return `<section id="wbt-card" hidden>
     <div class="wbt-title"><b>${t('몸속 경로', 'Digestion')}</b><span id="wbt-clock"></span>${btn('csv', t('두 일정의 분별 표식 기록 저장', 'Save both minute ledgers'), 'CSV')}</div>
     <div class="wbt-row"><label for="wmv-bt-meal">${t('식사', 'Meal')}</label><select id="wmv-bt-meal"></select></div>
     <div class="wbt-row" id="wbt-select">${body.map((k) => `<label for="wmv-bt-${k}">${k.toUpperCase()}</label><select id="wmv-bt-${k}" aria-label="${k.toUpperCase()} · ${t('한입 번호', 'Bite number')}"></select>`).join('')}</div>
     <p id="wbt-dose"></p>
     ${V.btn('trace-day-example', t('초코파이 한 상자와 물 비교 예문 넣기', 'Insert a box and water comparison'), t('한 상자 예문 넣기', 'Insert box example'))}
     <div class="wbt-row">${btn('first-last', t('A 첫입과 B 마지막 입 비교', 'First bite of A vs last of B'), t('첫입과 끝입', 'First vs last'))}
      ${btn('link', t('B에서도 A와 같은 한입 표시', 'Use the A bite in both conditions'), t('같은 한입', 'Same bite'))}</div>
     <div class="wbt-row">${btn('start', t('먹기 시작', 'Meal start'))}${btn('later', t('식사 종료 후 30분', '30 minutes after the meal ends'), t('식후 30분', '+30 min'))}${btn('natural', t('표식색과 원래 색 전환', 'Switch between marker and natural colors'), t('원래 색', 'Natural'))}</div>
     <h4 id="wbt-plot-title"></h4>
     <div id="wbt-chart"><svg viewBox="0 0 276 66" preserveAspectRatio="none" aria-hidden="true"></svg>
       <input id="wmv-bt-minute" type="range" min="0" max="360" step="1" aria-label="${t('분 단위로 경로 탐색', 'Trace by minute')}">
     </div>
     <div id="wbt-labels"></div>
     <h4>${t('소화 가능 탄수화물 · g', 'Digestible carbohydrate · g')}</h4>
     <div id="wbt-bars" aria-hidden="true">${body.map(() => '<div><i></i><i></i><i></i><i></i></div>').join('')}</div>
     <table id="wbt-table"><thead><tr><th scope="col" id="wbt-unit"></th><th scope="col">A</th><th scope="col">B</th></tr></thead>
     <tbody>${[t('먹기 전', 'Pending'), t('위', 'Stomach'), t('소장', 'Small bowel'), t('흡수 누계', 'Absorbed'), t('혈중 유입 누계', 'To blood, total'), t('현재 혈중', 'Blood pool'), t('모의 혈당 · mg/dL', 'Glucose · mg/dL')].map((n) => `<tr><th scope="row">${n}</th><td></td><td></td></tr>`).join('')}</tbody></table>
     <div id="wbt-urine">
      <h4></h4><p></p><p></p>
      <small>${t('% w/v는 100 mL당 포도당 g입니다. 표식은 완전 혼합을 가정한 모의값입니다. 대괄호는 같은 분별 수지에서 가능한 범위입니다.', '% w/v means grams of glucose per 100 mL. Passive tag under uniform mixing. Brackets give feasible bounds with the same minute balances.')}</small>
     </div>
     <p id="wbt-notice"></p>
     <details><summary>${t('숫자와 색을 읽는 법', 'Reading quantities and colors')}</summary>
      <p>${t('A는 입력한 하루이고 B에는 선택한 변화가 있습니다. 두 조건이 다른 상태에서 한입도 다르게 선택하면 차이에 두 요인이 함께 작용할 수 있습니다.', 'A follows your day and B includes the displayed change. Choosing different bites in different conditions can combine both effects.')}</p>
      <p>${t('일정한 섭취율로 계산한 분 단위 표식입니다. 씹고 삼키는 예시 동작의 초 단위 이동과 다릅니다. 매분 마친 시각의 값을 표시합니다.', 'The tag follows uniform intake on a minute grid. The gesture has a separate seconds clock. Each value refers to a completed minute.')}</p>
      <p>${t('핀은 위·소장·요관에서는 직전 1분의 표식 증감을 보여 줍니다. 혈당, 요당 생성량과 방광·검체 농도는 전체 포도당 기준입니다.', 'Pins show one-minute marker changes in the stomach, bowel and ureters. Blood glucose, renal output and urine concentration refer to total glucose.')}</p>
      <p>${t('위·소장·혈중 색은 해당 장소의 전체량 중 표식 비율입니다. 파랑에서 금색으로 갈수록 비율이 큽니다. 선은 흐름 방향을 표시합니다.', 'Blue to gold shows the marker share of each local pool or flow. Lines indicate direction.')}</p>
      <p>${t('먹기 전, 위, 소장과 흡수 누계의 합이 표식 총량입니다. 혈중 유입 누계와 현재 혈중은 흡수 이후를 설명하므로 다시 더하지 않습니다.', 'Pending, stomach, small bowel and absorbed sum to the selected amount. Input to blood and the current glucose pool describe what happens after absorption and are excluded from that sum.')}</p>
      <p>${t('요당은 출처를 관측할 수 없습니다. 가능한 범위는 신뢰구간이 아닙니다. 배뇨 시각에는 배출된 검체를, 나머지 시각에는 방광 전체를 봅니다.', 'Urine cannot identify a food source. Feasible bounds do not quantify sampling uncertainty. At a void, amounts refer to the withdrawn sample. Otherwise they describe the full bladder.')}</p>
      ${V.research(t, 'bite')} ${V.research(t, 'breakfast')}
     </details>
    </section>`;
  }

  const fmt = (x, dp = 2) =>
    x == null ? '—' : x > 0 && x < 10 ** -dp ? '<' + (10 ** -dp).toFixed(dp) : x.toFixed(dp);
  function create(host, root, t, bite, position) {
    const el = (k) => host.querySelector('#wbt-' + k),
      ctl = (k) => host.querySelector('#wmv-bt-' + k);
    const button = (k) => host.querySelector('[data-w=mv-bt-' + k + ']');
    const tag = (node, v) => {
      if (node.textContent !== v) node.textContent = v;
    };
    const press = (node, on) => node.setAttribute('aria-pressed', String(on));
    const title = (k, v) => tag(host.querySelector('#wcmp-' + k + '-title'), v);
    const clock = (m) => S.LiveMotionPlot.time(pair.trial.a, m * 60).slice(0, 5);
    const unit = () => M.sites[site].unit;
    const name = () => t(...M.sites[site].name);
    const amount = (x, dp = 3) => fmt(x, dp) + ' ' + unit();
    let pair = null,
      minute = null,
      rows = null,
      site = 0,
      depth = 1,
      natural = false,
      peer = null,
      savedRate = 1;
    const tools = el('tools'),
      field = el('overlay');
    const graph = () => el('chart').querySelector('svg');
    const side = (k) => (k === 'a' ? 0 : 1);
    function available(trial) {
      const trigger = button('open');
      if (trigger) trigger.hidden = !F.available(trial, bite.selection());
    }
    function visible(on) {
      root.dataset.tracing = String(on);
      tools.hidden = field.hidden = !on;
      if (el('card')) el('card').hidden = !on;
      const header = host.querySelector('#wmb-header');
      if (header) header.dataset.tracing = String(on);
    }
    function release() {
      if (pair) visible(false);
      pair = rows = minute = null;
      return savedRate;
    }
    function plot() {
      const n = pair.trial.a.n;
      const high = Math.max(...body.map((k) => pair[k].days[pair[k].series[site].peak][site].tag), 1e-9);
      const traces = body.map((k, i) => {
        const d = pair[k].days
          .map(
            (row, t) =>
              (t ? 'L' : 'M') +
              ((t / n) * 276).toFixed(3) +
              ' ' +
              (60 - (53 * row[site].tag) / high).toFixed(3),
          )
          .join('');
        return `<path d="${d}" fill="none" stroke="${hue[i]}" stroke-width="${i ? 2 : 2.4}" ${i ? 'stroke-dasharray="5 4"' : ''}/>`;
      });
      const ticks = pair.voids.map(
        (m) => `<path stroke="#586987" stroke-dasharray="2 2" d="M${(276 * m) / n} 4V63"/>`,
      );
      graph().innerHTML = `<path d="M0 7H276M0 34H276M0 60H276" stroke="#274254"/>${ticks.join('')}${traces.join('')}<path id="wbt-cursor" d="M0 0V66" stroke="#f5f9ff" stroke-width="1.3"/>`;
      tag(el('plot-title'), name() + t(' 표식 · 최고 ', ' marker · max ') + amount(high > 1e-9 ? high : 0));
      ctl('minute').max = String(n);
      tag(el('labels'), clock(0) + '  ── A   ┄┄ B  ' + clock(n));
      for (const k of body) {
        const pk = F.peak(pair[k], site);
        const b = button('peak-' + k);
        b.disabled = pk === null;
        b.title = pk == null ? t('표식 없음', 'No marker') : clock(pk);
      }
    }
    function describe() {
      const { plan } = pair;
      const portion = plan.mapped;
      el('select').hidden = !portion;
      host.querySelector('[data-w=trace-day-example]').hidden = portion || !!pair.trial.tempo;
      button('mouth').disabled = !bite.options().some((slot) => slot.index === pair.index);
      button('first-last').hidden = button('link').hidden = !portion || plan.count <= 1;
      const linked = peer === null;
      press(button('link'), linked);
      press(button('first-last'), !linked && pair.a.i === 0 && peer === plan.count - 1);
      if (portion) {
        const count = (v) => t('한입 ', 'Bite ') + (v + 1) + ' / ' + plan.count;
        for (const k of body) {
          const list = ctl(k);
          const choices =
            k === 'a'
              ? bite
                  .options()
                  .find((s) => s.index === pair.index)
                  .list.map((v) => v.i)
              : Array.from({ length: plan.count }, (_, i) => i);
          list.replaceChildren(...choices.map((i) => new Option(count(i), String(i))));
          list.value = String(pair[k].i);
          list.disabled = choices.length < 2;
        }
      }
      const label = pair.trial.tempo
        ? t('한 끼 전체', 'Whole meal')
        : portion
          ? t('선택한 한입', 'Selected bite')
          : t('식사 전체 · 한입 크기 미상', 'Whole meal · no bite size');
      const weight =
        Math.abs(pair.a.amount - pair.b.amount) < 1e-7
          ? fmt(pair.a.amount)
          : 'A ' + fmt(pair.a.amount) + ' / B ' + fmt(pair.b.amount);
      tag(el('dose'), label + t(' · 소화 가능 ', ' · digestible ') + weight + ' g');
      button('later').disabled = pair.post === null;
      button('void').disabled = !pair.voids.length;
      button('first-last').disabled = !bite
        .options()
        .find((s) => s.index === pair.index)
        ?.list.some((x) => x.i === 0);
      for (let i = 0; i < 6; i++) press(button('site-' + i), site === i);
      press(button('natural'), natural);
      tag(button('zoom'), [t('몸통', 'Trunk'), t('장기', 'Organ'), t('전신', 'Body')][depth]);
      tag(
        el('notice'),
        plan.carbs > 160
          ? t('모의값 · 탄수화물 160 g 초과, 비교 범위 밖', 'Model · above 160 g carbohydrate, extrapolation')
          : t('모의값 · 표식과 전체량을 구분해 보세요.', 'Model · compare the marker with its total.'),
      );
      el('notice').dataset.warning = String(plan.carbs > 160);
      plot();
      minute = null;
    }
    function open(trial, ordinal, speed, saved = null) {
      if (!F.available(trial, bite.selection())) return false;
      let selection = trial.tempo ? S.MealTempo.selection(trial) : bite.selection();
      if (trial.tempo && bite.selection()?.index !== selection.index) bite.select(selection.index);
      if (ordinal != null) {
        const i = ordinal === -1 ? selection.plan.count - 1 : ordinal - 1;
        if (
          !selection.plan.mapped ||
          !bite
            .options()
            .find((o) => o.index === selection.index)
            .list.some((x) => x.i === i)
        )
          return false;
        bite.select(selection.index, i);
        selection = bite.selection();
      }
      site = saved?.site ?? 0;
      depth = saved?.depth ?? 1;
      natural = saved?.natural ?? false;
      peer = saved?.peer ?? null;
      savedRate = saved?.rate ?? speed;
      pair = F.compare(trial, selection, peer);
      const meals = ctl('meal');
      meals.replaceChildren(
        ...bite
          .options()
          .map(
            ({ index, plan: p }) =>
              new Option(
                clock(p.at) + ' · ' + (p.single ? t(...S.Foods.record(p.single).name) : t('식사', 'Meal')),
                String(index),
              ),
          ),
      );
      meals.value = String(selection.index);
      visible(true);
      describe();
      return true;
    }
    function change(key, value) {
      if (key === 'site') site = value;
      else if (key === 'natural') natural = !natural;
      else if (key === 'zoom') depth = (depth + 1) % 3;
      else {
        if (key === 'meal') {
          bite.select(value);
          peer = null;
        }
        if (key === 'a') bite.select(pair.index, value);
        if (key === 'b') peer = value;
        if (key === 'link') peer = null;
        if (key === 'first-last') {
          bite.select(pair.index, 0);
          peer = pair.plan.count - 1;
        }
        pair = F.compare(pair.trial, bite.selection(), peer, pair);
      }
      describe();
    }
    function jump(k, m) {
      if (k === 'start') return pair.plan.at;
      if (k === 'later') return pair.post;
      if (k === 'void') {
        if (!pair.voids.length) return null;
        site = 5;
        describe();
        return pair.voids.find((t) => t > m) ?? pair.voids[0];
      }
      if (k === 'peak-a' || k === 'peak-b') return F.peak(pair[k.at(-1)], site);
      return null;
    }

    function writeBoard() {
      tag(el('clock'), clock(minute));
      ctl('minute').value = String(minute);
      ctl('minute').setAttribute('aria-valuetext', clock(minute));
      el('cursor').setAttribute('transform', 'translate(' + (276 * minute) / pair.trial.a.n + ' 0)');
      const table = el('table').tBodies[0].rows;
      tag(el('unit'), t('구분', 'Location'));
      const sample = rows[0].scheduled;
      const urine = el('urine');
      tag(
        urine.querySelector('h4'),
        sample
          ? t('배뇨 검체 · 전체와 표식', 'Void sample · total and marker')
          : t('방광 · 전체와 표식', 'Bladder · total and marker'),
      );
      for (let i = 0; i < 2; i++) {
        const r = rows[i],
          k = body[i];
        const display = [...r.portions, r.systemic, r.blood, r.glucose];
        display.forEach((value, j) => tag(table[j].cells[i + 1], fmt(value, j === 6 ? 1 : 3)));
        r.portions.forEach(
          (v, j) =>
            (el('bars').children[i].children[j].style.width =
              (r.amount > 0 ? (100 * v) / r.amount : 0) + '%'),
        );
        const { ml, mg, mgDl, pct } = r.urine;
        const [lo, hi] = r.limits;
        tag(
          urine.querySelectorAll('p')[i],
          k.toUpperCase() +
            ' · ' +
            fmt(ml, 1) +
            ' mL · ' +
            fmt(mg, 3) +
            ' mg\n' +
            fmt(mgDl, 2) +
            ' mg/dL · ' +
            fmt(pct, 5) +
            ' % w/v\n' +
            t('표식 ', 'Tag ') +
            fmt(r.current[5].tag, 3) +
            ' [' +
            fmt(lo < 1e-8 ? 0 : lo, 3) +
            ', ' +
            fmt(hi < 1e-8 ? 0 : hi, 3) +
            '] mg',
        );
        const { tag: x, total, fraction } = r.current[site];
        tag(el(k + '-amount'), amount(x));
        tag(
          el(k + '-part'),
          (fraction == null ? '—' : fmt(100 * fraction, 2) + '%') +
            ' · ' +
            t('전체 ', 'of ') +
            amount(total, total < 10 ? 3 : 1),
        );
      }
    }
    function show(sec) {
      if (!pair) return;
      const m = Math.floor(sec / 60);
      if (m !== minute) {
        rows = body.map((k) => F.at(pair[k], m));
        minute = m;
        writeBoard();
      }
      for (const k of body) {
        title(
          k,
          pair.trial.tempo
            ? (k === 'a' ? pair.trial.tempo.first : pair.trial.tempo.second) + t('분 식사', ' min meal')
            : pair.plan.mapped
              ? t('한입 ', 'Bite ') + (pair[k].i + 1) + '/' + pair.plan.count
              : t('식사 전체', 'Whole meal'),
        );
      }
      tag(
        host.querySelector('#wmv-phase'),
        site === 5 && rows[0].scheduled ? t('배뇨 검체', 'Void sample') : name(),
      );
      tag(host.querySelector('#wmv-delta'), t('모의 표식', 'Model tag'));
    }
    function geometry(left, pose) {
      if (!pair || !rows) return {};
      const r = rows[+!left];
      const opt = M.options(r.current, site, depth, pose, natural);
      // Use the bladder immediately before removal when viewing a sample.
      return { ...opt, bladder: pair[left ? 'a' : 'b'].source.renal.beforeVolume[r.minute] };
    }
    function framing(frame, view, left) {
      if (!pair || !frame) return null;
      const bladder = pair[left ? 'a' : 'b'].source.renal.beforeVolume[frame.state.minute];
      const pose = frame?.pose;
      const trunk = pose ? S.GaitRig.point(pose.bones.subarray(0, 8), [0, 1.079, 0]) : [0, 1.079, 0];
      const [, , size] = B.sites[M.sites[site].area];
      const close = depth === 2;
      const center = close
        ? (position(B.sites[M.sites[site].area][1], frame, bladder) ?? trunk)
        : depth
          ? trunk
          : [0, 0.866, 0];
      return {
        center,
        view,
        span: close ? size : depth ? 0.51 : 0.85,
        height: close ? size : depth ? 0.68 : 1.88,
        bottom: 82,
        gap: 34,
      };
    }
    // A small leader ties a measurement to the posed atlas, including on
    // a seated or moving frame. Its endpoints use local CSS pixels.
    function labelAt(k) {
      const r = rows[side(k)];
      if (site === 5) {
        const specimen = r.scheduled ? t('검체', 'Sample') : t('방광', 'Bladder');
        return [specimen + ' · ' + fmt(r.urine.ml, 0) + ' mL', fmt(r.urine.mgDl, 2) + ' mg/dL'];
      }
      if (site === 2) return [t('모의 혈당', 'Model glucose'), fmt(r.glucose, 1) + ' mg/dL'];
      if (site === 3) return [t('총 요당 생성', 'Total excretion'), amount(r.current[site].total)];
      const prev = pair[k].days[minute - 1]?.[site].tag;
      const diff = r.current[site].tag - prev;
      const sign = diff > 1e-9 ? '+' : diff < -1e-9 ? '−' : '';
      return [
        t('표식 · 지난 1분', 'Tag · last min'),
        prev == null ? '—' : sign + amount(sign ? Math.abs(diff) : 0),
      ];
    }
    function pin(ctx, projection, frame, k, w, h, top) {
      if (w < 153 || h < 272) return;
      const focus = position(
        B.sites[M.sites[site].area][1],
        frame,
        pair[k].source.renal.beforeVolume[minute],
      );
      if (!focus) return;
      const [x, py] = projection.project(focus),
        y = py - top;
      if (x < 4 || x > w - 4 || y < 32 || y > h - 69) return;
      const [heading, value] = labelAt(k);
      const font = 'system-ui, sans-serif',
        small = w < 241;
      const title = '500 ' + (small ? 10.5 : 11.5) + 'px ' + font;
      const number = '680 ' + (small ? 12 : 14) + 'px ' + font;
      ctx.font = title;
      const measure = ctx.measureText(heading).width;
      ctx.font = number;
      const width = Math.ceil(Math.max(measure, ctx.measureText(value).width)) + (small ? 14 : 20);
      if (width > w - 24) return;
      const dir = x < w / 2 - 7 ? 1 : -1;
      const left = dir > 0 ? w - width - 10 : 10;
      const above = y > Math.min(172, h * 0.45);
      const line = Math.min(126, Math.max(74, h * 0.18));
      const ty = Math.min(h - 131, Math.max(39, y + (above ? -line : line) - 21));
      if (Math.abs(ty + 21 - y) < 52) return;
      const color = hue[side(k)];
      const edge = above ? ty + 42 : ty,
        tip = left + width * 0.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tip, y + (edge - y) * 0.68);
      ctx.lineTo(tip, edge);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#03112099';
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = color + 'c4';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, small ? 5 : 7, 0, Math.PI * 2);
      ctx.fillStyle = '#102839ee';
      ctx.fill();
      ctx.lineWidth = 1.35;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(left, ty, width, 42, 8);
      ctx.fillStyle = '#071b2cf0';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = color + '89';
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = title;
      ctx.fillStyle = color;
      ctx.fillText(heading, tip, ty + 12);
      ctx.font = number;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(value, tip, ty + 29);
    }
    function annotate(left, right, first, second, seconds, top) {
      if (!pair || !rows) return;
      const canvas = field.querySelector('canvas');
      const w = field.clientWidth,
        h = field.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
      const W = Math.round(w * ratio),
        H = Math.round(h * ratio);
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(W / w, 0, 0, H / h, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (natural) return;
      for (const [k, projection, f] of [
        ['a', left, first],
        ['b', right, second],
      ]) {
        const i = side(k);
        ctx.save();
        ctx.translate((w * i) / 2, 0);
        ctx.beginPath();
        ctx.rect(0, 0, w / 2, h);
        ctx.clip();
        M.draw(ctx, projection, pair[k].v, minute, site, depth, f.pose, (seconds / 360) % 1, top);
        pin(ctx, projection, f, k, w / 2, h, top);
        ctx.restore();
      }
    }
    function save() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([F.csv(pair)], { type: 'text/csv;charset=utf-8' }));
      a.download =
        'meal-path-' +
        pair.plan.at +
        '-' +
        (pair.plan.mapped ? [pair.a.i + 1, pair.b.i + 1].join('-') : 'all') +
        '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    const snapshot = () => (pair ? { site, depth, natural, peer, rate: savedRate } : null);
    function info() {
      return pair
        ? {
            ...snapshot(),
            minute,
            index: pair.index,
            mapped: pair.plan.mapped,
            a: pair.a.i,
            b: pair.b.i,
            post: pair.post,
            voids: pair.voids.slice(),
            peaks: body.map((k) => F.peak(pair[k], site)),
            rows:
              rows?.map((r) => ({
                ...r,
                portions: [...r.portions],
                current: r.current.map((q) => ({ ...q })),
                urine: { ...r.urine },
                limits: [...r.limits],
              })) ?? null,
          }
        : null;
    }
    return {
      open,
      available,
      release,
      change,
      jump,
      show,
      geometry,
      framing,
      annotate,
      save,
      snapshot,
      info,
      active: () => pair,
      home: () => ({
        yaw: depth === 2 && site === 3 ? Math.PI + 0.12 : site >= 3 ? 0.19 : -0.22,
        pitch: 0.04,
      }),
    };
  }
  S.BiteTraceView = Object.freeze({ tools, overlay, panel, create });
})(globalThis.HWMStudio);
