/* Values here are outputs of the current simulation or identified public
 * aggregates. SVG paths join simulated portions without inventing samples. */
(function (S) {
  'use strict';
  const N = S.DoseData;
  const colors = Object.freeze({
    first: '#8acafa',
    clock: '#c2a7ff',
    new: '#72e5c6',
    hold_new: '#d4dfe8',
    body: '#ffb477',
    ml: '#85c6f6',
    mg: '#ffcd8f',
    mgDl: '#eeb8e4',
    weightVolumePct: '#85efde',
  });
  const samples = ['ml', 'mg', 'mgDl', 'weightVolumePct'];
  const digits = (k) => (k === 'weightVolumePct' ? 5 : k === 'ml' ? 1 : 2);
  const units = { ml: 'mL', mg: 'mg', mgDl: 'mg/dL', weightVolumePct: '% w/v' };
  const name = (k, t) =>
    ({
      first: t('첫 예측', 'First forecast'),
      clock: t('새 기록 가림', 'New data masked'),
      new: t('30분 갱신', '30 min update'),
      hold_new: t('직전 값 유지', 'Last value'),
      body: t('전신 계산', 'Body'),
      ml: t('검체 부피', 'Volume'),
      mg: t('포도당 질량', 'Glucose'),
      mgDl: t('포도당 농도', 'Conc.'),
      weightVolumePct: t('요당 비율', 'Glucose'),
    })[k];
  const format = (n, dp = 2, sign = false) => {
    if (!Number.isFinite(n)) return '—';
    const v = Number(n.toFixed(dp));
    return (v < 0 ? '−' : sign && v > 0 ? '+' : '') + Math.abs(v).toFixed(dp);
  };
  const num = (v) => v.toLocaleString('en-US');
  const band = (i) =>
    ['0 – <25', '25 – <50', '50 – <75', '75 – <100', '100 – <125', '125 – 150', '>150 – <300', '≥300'][i] + ' g';
  const value = (r, k, h, i) => (i === 2 ? r.sample?.[k] : r.targets[h]?.[k]?.[i]);
  function table(t, base, now, h, i, selected) {
    const fields = i === 2 ? samples : S.DoseWorld.keys;
    const heading = i === 2 ? t('첫 배뇨', 'First void') : i ? 'bpm' : 'mg/dL';
    return (
      `<div class="ds-th"><span>${heading}</span><span>A</span><span>B</span><span>B − A</span></div>` +
      fields
        .map((k) => {
          const a = value(base, k, h, i),
            b = value(now, k, h, i);
          const delta = Number.isFinite(a) && Number.isFinite(b) ? b - a : null;
          const label = name(k, t) + (i === 2 ? ' · ' + units[k].replace(' ', '\u00a0') : '');
          const active = selected.includes(k);
          const line = `<span><i></i>${label}</span><span>${format(a, digits(k))}</span><b>${format(b, digits(k))}</b><span>${format(delta, digits(k), true)}</span>`;
          return `<button type="button" data-ds-curve="${k}" style="--ds:${colors[k]}" aria-pressed="${active}" title="${label}">${line}</button>`;
        })
        .join('')
    );
  }
  function bounds(data, dp) {
    if (!data.length) return [0, 1, 1];
    const floor = Math.min(...data),
      ceil = Math.max(...data);
    const minimum = 10 ** -dp;
    const third = Math.max(minimum, (ceil - floor) / 3);
    const power = 10 ** Math.floor(Math.log10(third));
    const step = [1, 2, 2.5, 5, 10].map((s) => s * power).find((s) => s >= third) ?? 10 * power;
    const a = Math.floor((floor - 0.1 * step) / step) * step;
    const b = Math.ceil((ceil + 0.1 * step) / step) * step;
    return [a, b, step];
  }
  function chart(rows, base, now, h, i, selected, t) {
    const dp = i === 2 ? digits(selected[0]) : 1;
    const read = (r, k) => value(r, k, h, i);
    const vals = rows.flatMap((r) => selected.map((k) => read(r, k))).filter(Number.isFinite);
    const [low, high, step] = bounds(vals, dp);
    const left = rows[0].g,
      right = rows.at(-1).g;
    const x = (v) => (right === left ? 50 : (100 * (v - left)) / (right - left));
    const y = (v) => (100 * (high - v)) / (high - low);
    const typed = Number.isInteger(step) ? 0 : Number.isInteger(step * 10) ? 1 : Math.max(dp, 2);
    const ticks = [];
    for (let n = 0; n <= Math.round((high - low) / step); n++) {
      const v = low + n * step;
      ticks.push(`<span style="top:${y(v)}%">${format(v, typed)}</span>`);
    }
    const f = (v) => Number(v.toFixed(5));
    const vertical = (v, k) => `<path d="M${f(x(v))} 0V100" class="${k}"/>`;
    const offset = now.bin.raw[0] - now.g;
    const relevant = i !== 2 && selected.some((k) => ['first', 'new', 'clock'].includes(k));
    const limit = relevant ? 150 - offset : right;
    const cap = x(limit);
    const capLine = limit > left && limit < right;
    const a = base.g >= left && base.g <= right ? base.g : null;
    const stripe =
      right > limit
        ? `<rect x="${Math.max(0, cap)}" y="0" width="${100 - Math.max(0, cap)}" height="100" fill="#ef9c52" fill-opacity=".083"/>`
        : '';
    const grid = ticks.map((_, j) => `<path d="M0 ${f(y(low + j * step))}h100" class="ds-grid"/>`).join('');
    const path = (k) => {
      let continuing = false;
      return rows
        .map((r) => {
          const v = read(r, k);
          if (!Number.isFinite(v)) {
            continuing = false;
            return '';
          }
          const p = (continuing ? 'L' : 'M') + f(x(r.g)) + ' ' + f(y(v));
          continuing = true;
          return p;
        })
        .join('');
    };
    const series = selected.map((k) => `<path class="ds-line" stroke="${colors[k]}" d="${path(k)}"/>`).join('');
    const anchors = selected
      .map((k) => {
        const v = read(now, k);
        if (!Number.isFinite(v)) return '';
        return `<b style="left:${x(now.g)}%;top:${y(v)}%;--ds:${colors[k]}"></b>`;
      })
      .join('');
    const horizontal = [
      left,
      ...[25, 50, 75, 100, 125, 150, 175, 200, 250, 300].filter((v) => x(v) > 18 && x(v) < 82),
      right,
    ];
    const steps = [left];
    for (const n of horizontal.slice(1, -1)) if (x(n) - x(steps.at(-1)) > 18) steps.push(n);
    if (left !== right) steps.push(right);
    const html = `<div class="ds-y">${ticks.join('')}</div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${stripe}${grid}
        ${capLine ? vertical(limit, 'ds-cap') : ''}${a ? vertical(a, 'ds-original') : ''}
        ${series}${vertical(now.g, 'ds-now')}
      </svg>${anchors}
      <div class="ds-x">${steps.map((n) => `<span style="left:${x(n)}%">${n}</span>`).join('')}</div>`;
    const unit = i === 2 ? units[selected[0]] : i ? 'bpm' : 'mg/dL';
    return {
      html,
      unit,
      ceiling: right > limit,
      desc:
        t('탄수화물 양에 따른 모의 경로', 'Simulated output by carbohydrate amount') +
        ' · ' +
        unit +
        ' · ' +
        selected.map((k) => name(k, t) + ' ' + format(read(now, k), digits(k))).join(', '),
    };
  }
  function training(bin, t) {
    const { bands, rows, limits } = N.training;
    const primary = t('명', ' people');
    const cases = (r) => num(r.bins) + t('건', ' bins') + ' · ' + r.people + primary;
    const key = bin.category;
    const bars = bands
      .map((b, i) => {
        const label = band(i) + ' · ' + cases(b);
        return `<button type="button" data-ds-band="${i}" title="${label}" aria-label="${label}" aria-pressed="${i === key}">
        <span>${num(b.bins)}</span><b style="height:${Math.max(0.7, (100 * b.bins) / bands[0].bins)}%"></b>
        <small>${['0', '25', '50', '75', '100', '125', '>150', '300+'][i]}</small></button>`;
      })
      .join('');
    let detail = bin.both
      ? t(
          '탄수화물 300 g과 지방 84 g 이상은 한 명의 한 건입니다.',
          'Only one bin met both ≥300 g carbs and ≥84 g fat.',
        )
      : '';
    if (bin.changed)
      detail +=
        ' ' +
        t('상한을 넘은 구간', 'Above caps') +
        ' · ' +
        ['carb', 'fat', 'protein']
          .map((k, j) =>
            bin.raw[j] > bin.used[j]
              ? t(
                  ...[
                    ['탄수화물', 'Carbs'],
                    ['지방', 'Fat'],
                    ['단백질', 'Protein'],
                  ][j],
                ) +
                ' ' +
                cases(limits[k].over)
              : '',
          )
          .filter(Boolean)
          .join(' / ');
    return { bars, count: cases(rows), band: band(key), summary: cases(bin.training), detail: detail.trim() };
  }
  S.DoseChart = Object.freeze({ chart, training, name, format, table, band, num });
})(globalThis.HWMStudio);
