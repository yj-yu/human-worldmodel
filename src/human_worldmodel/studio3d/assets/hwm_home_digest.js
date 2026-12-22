/* Source-resolved digestion in the apartment. These are rows of the
 * existing coupled solver. Never refit the body to a meal in isolation. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const fields = ['consumed', 'solid', 'liquid', 'stomach', 'intestine', 'absorbed', 'systemicRate'];
  const round = (v) => Number(v.toFixed(6));
  function choices(day, ledger, t) {
    const list = [];
    for (const g of S.HomeDay.mealGroups(day)) {
      const { indices, at } = g;
      const items = S.Dynamics.offered(ledger.rows[indices[0]].event).items;
      const name = items?.length
        ? items.map((x) => t(...S.Foods.record(x.id).name)).join(' + ')
        : t('탄수화물', 'Carbohydrate');
      const key = 'plate-' + indices[0] + '-' + at;
      const count = indices.length;
      const plate = indices[0] + 1,
        foods = items?.map((item) => item.id).join('+') ?? '';
      list.push({ key, indices, at, name, count, type: 'plate', plate, foods });
      if (count > 1)
        for (const [n, i] of indices.entries()) {
          list.push({
            key: 'part-' + i + '-' + at,
            indices: [i],
            at: ledger.rows[i].event.at,
            name: n === 0 ? t('첫 섭취', 'First portion') : t('이어 먹기 ', 'Resumed ') + n,
            count: 1,
            type: 'part',
            parent: at,
            plate,
            foods,
            visit: n + 1,
          });
        }
    }
    return list;
  }
  // Each food has its own solid, liquid and intestinal pools. Intestinal
  // removal is linear with the same instantaneous coefficient for all
  // pools, so each contributes in proportion to its intestinal mass.
  function project(ledger, selection) {
    if (!selection) return ledger;
    const rows = selection.indices.map((i) => ledger.rows[i]);
    const mass = Object.fromEntries(fields.map((k) => [k, new Float64Array(ledger.n + 1)]));
    for (let minute = selection.at; minute <= ledger.n; minute++) {
      for (const row of rows)
        for (const key of fields) {
          if (key !== 'systemicRate') mass[key][minute] += row[key][minute];
        }
      const pool = ledger.mass.intestine[minute];
      mass.systemicRate[minute] =
        pool > 0 ? (ledger.mass.systemicRate[minute] * mass.intestine[minute]) / pool : 0;
    }
    mass.systemic = Float64Array.from(mass.absorbed, (v, t) =>
      ledger.mass.absorbed[t] > 0 ? (ledger.mass.systemic[t] * v) / ledger.mass.absorbed[t] : 0,
    );
    const change = (v, i, a) => (i ? v - a[i - 1] : 0);
    const emptied = Float64Array.from(mass.consumed, (v, i) => v - mass.stomach[i]);
    const series = {
      ...ledger.series,
      emptying: emptied.map(change),
      uptake: mass.absorbed.map(change),
      stomach: mass.stomach,
      intestine: mass.intestine,
      systemic: mass.systemicRate,
      consumed: mass.consumed,
      absorbed: mass.absorbed,
    };
    return { ...ledger, rows, mass, series };
  }
  function text(option, l, start) {
    const { name, at, count, type } = option;
    const suffix = count > 1 ? ' · ' + count + l.t('회', ' portions') : '';
    return (type === 'part' ? option.visit + '. ' : '') + l.at(start, at) + ' · ' + name + suffix;
  }
  function csv(ledger, options, selected, at) {
    if (!Number.isInteger(at) || at < 0 || at > ledger.n) throw new RangeError('time');
    const groups = selected ? [selected] : options.filter((g) => g.type === 'plate');
    const output = [
      'scope,plate_start_minute,first_intake_minute,simulated_minute,local_time,consumed_available_g,stomach_solid_g,stomach_liquid_g,stomach_total_g,intestine_g,absorbed_cumulative_g,systemic_rate_g_min,plate_id,visit,food_ids',
    ];
    for (const group of groups) {
      const { mass } = project(ledger, group);
      for (let m = group.at; m <= at; m++)
        output.push(
          [
            group.type,
            group.parent ?? group.at,
            group.at,
            m,
            S.WorldView.clock(ledger.start + m),
            ...fields.map((k) => round(mass[k][m])),
            group.plate,
            group.visit ?? '',
            group.foods,
          ].join(','),
        );
    }
    return output.join('\r\n') + '\r\n';
  }
  // Stacked history, clipped to the currently displayed minute. An
  // increase in the upper boundary is additional intake of this plate.
  function chart(ledger, selection, at, l) {
    const { mass: m, start } = ledger;
    const from = selection.at;
    if (at <= from || !m.consumed[at]) return '';
    const x = (t) => 2 + (256 * (t - from)) / (at - from);
    const y = (g) => 52 - (48 * g) / m.consumed[at];
    const base = [],
      a = [],
      b = [],
      c = [];
    for (let t = from; t <= at; t++) {
      const px = x(t).toFixed(2);
      const point = (g) => px + ',' + y(g).toFixed(2);
      base.push(point(0));
      a.push(point(m.stomach[t]));
      b.push(point(m.stomach[t] + m.intestine[t]));
      c.push(point(m.consumed[t]));
    }
    const path = (lo, hi, i) =>
      `<polygon fill="var(--hm-mass-${i})" points="${[...lo, ...hi.slice().reverse()].join(' ')}"/>`;
    const markers = ledger.rows
      .slice(1)
      .filter((r) => r.event.at <= at)
      .map((r) => {
        const px = x(r.event.at).toFixed(2);
        return `<path d="M${px} 4V52" stroke="white" stroke-width="1" stroke-dasharray="2 1"/>`;
      })
      .join('');
    const title = l.t('위와 장에 남은 양, 흡수 누계', 'Stomach, intestinal content and cumulative absorption');
    return `<svg viewBox="0 0 260 69" role="img" aria-label="${title}">
      <path d="M2 52H258M2 28H258M2 4H258" stroke="#badfde2c" stroke-dasharray="2 3"/>
      ${path(base, a, 1)}${path(a, b, 2)}${path(b, c, 3)}${markers}
      <text x="2" y="66">${l.at(start, from)}</text>
      <text x="258" y="66" text-anchor="end">${l.at(start, at)}</text>
    </svg>`;
  }
  function markup(t, btn) {
    const title = t('접시별 소화 보기', 'Track a plate');
    return `<div id="hm-meals" hidden>
      <select id="hm-origin" aria-label="${title}" title="${title}"></select>
      ${btn('inside-digest-csv', t('소화 기록 CSV', 'Digestion CSV'), 'CSV')}
    </div>`;
  }
  function create($, l, signal, refresh, save) {
    const { t } = l,
      menu = $('origin');
    let options = [],
      signature = '',
      selected = null,
      key = '',
      base = null,
      projection = null;
    menu.addEventListener(
      'change',
      () => {
        key = menu.value;
        refresh();
      },
      { signal },
    );
    function update(day, ledger, open) {
      $('meals').hidden = !open;
      $('digest-history').hidden = true;
      if (!open) return ledger;
      const visible = choices(day, ledger, t);
      $('meals').hidden = !visible.length;
      if (!visible.length) {
        key = '';
        menu.value = '';
        return ledger;
      }
      const labels = visible.map((opt) => text(opt, l, day.start));
      const stamp = JSON.stringify(visible.map((opt, i) => [opt.key, labels[i]]));
      if (stamp !== signature) {
        options = visible;
        signature = stamp;
        menu.replaceChildren(
          new Option(t('전체 식사 · 접시 선택', 'All meals · Select plate'), ''),
          ...options.map((opt, i) => new Option(labels[i], opt.key)),
        );
      }
      const match = options.find((item) => item.key === key);
      if (!match) key = '';
      menu.value = key;
      if (base !== ledger || selected !== match) {
        selected = match;
        base = ledger;
        projection = project(ledger, match);
      }
      return projection;
    }
    function history(view, day) {
      const element = $('digest-history');
      element.hidden = false;
      const rate = view.mass.systemicRate[day.at];
      const unit = t('모형 내 혈중 유입 ', 'Modelled appearance ');
      element.innerHTML =
        chart(view, selected, day.at, l) +
        `<div>${unit}<b>${rate.toFixed(3)} g/min</b></div><small>${t('색은 섭취량 중 각 부위에 남은 비율입니다.', 'Colour shows the fraction of intake still in each organ.')}</small>`;
    }
    function download(at) {
      const content = csv(base, options, selected, at);
      save(new Blob([content], { type: 'text/csv;charset=utf-8' }), 'home-digestion.csv');
    }
    function release() {
      projection = base = null;
    }
    return { update, history, download, release };
  }
  S.HomeDigest = Object.freeze({ choices, project, csv, markup, create });
})(globalThis);
