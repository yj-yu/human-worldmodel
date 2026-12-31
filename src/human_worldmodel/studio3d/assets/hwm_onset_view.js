/* The probability of a protocol switch and the sensor changes that surround it. */
(function (S) {
  'use strict';
  const P = S.EffortPlot,
    L = S.RollingPlot,
    T = S.OnsetTrack;
  const { fold, num, clock } = P;
  const pct = (p) => (p == null ? '—' : num(100 * p, 1) + '%');
  const sensors = (t) => ({
    both: t('근전도 + 가속도', 'EMG + motion'),
    network: t('신경망 3개 평균', 'Three networks'),
    motion: t('가속도 4개', 'Four motion sites'),
    waist: t('허리 가속도', 'Waist only'),
    emg: t('근전도 8개', 'Eight muscles'),
  });
  const methods = (t, kind) =>
    Object.fromEntries(
      Object.entries(sensors(t)).filter(
        ([k]) => kind === 'both' || k === kind || (kind === 'motion' && k === 'waist'),
      ),
    );
  function markup(t, c, { btn, menu, buttons }) {
    const kinds = sensors(t);
    return `<section data-rc-panel="onset" class="rc-stack os-section" hidden>
 <div class="ys-between">
  <h3>${t('어느 순간에 운동이 바뀌었을까?', 'When did activity change?')}</h3>
  ${btn('os-open', t('5초 센서 CSV 열기', 'Open a five-second sensor CSV'), t('내 CSV', 'My CSV'), 'aria-expanded="false" aria-controls="ys-os-user"')}
 </div>
 <div class="rc-stack os-load" id="ys-os-user" hidden>
  <p>${t('측정한 5초 평균을 시간순으로 넣으세요. 첫 30초는 기준입니다. 45초부터 1시간까지 읽습니다.', 'Use consecutive five-second summaries. The first 30 s set the baseline. Files can span 45 s to one hour.')}</p>
  <div class="os-format">
    ${menu('os-kind', t('양식의 센서', 'Template sensors'), { waist: kinds.waist, motion: kinds.motion, emg: kinds.emg, both: kinds.both })}
    ${btn('os-form', t('가상 측정 CSV 양식 받기', 'Download synthetic CSV template'), t('양식 받기', 'Template'))}
    ${btn('os-example', t('가상 측정값으로 시험', 'Try synthetic readings'), t('예시 실행', 'Try example'))}
  </div>
  <p id="ys-os-format" class="ys-small"></p>
  <div class="os-load-row">
   <input id="ys-os-file" type="file" accept=".csv,text/csv" aria-label="${t('기기에서 CSV 선택', 'Select CSV on device')}">
   ${btn('os-forget', t('불러온 기록 지우기', 'Forget loaded readings'), t('지우기', 'Clear'))}
  </div>
  <p id="ys-os-error" class="ef-caution" role="alert" hidden></p>
  <p class="ys-small">${t('이름, 날짜, 기기 ID 없이 숫자만 사용하세요. 파일은 이 창 안에서 처리합니다. 내보내는 CSV에는 입력한 기록의 배율이 포함됩니다.', 'Use numbers only. Omit dates, names and IDs. Files stay in this view. Exported CSVs include ratios from your inputs.')}</p>
 </div>
 <p id="ys-os-source" class="ys-small" role="status"></p>
 <div id="ys-os-main" class="rc-stack">
  <div class="os-pick">
    ${menu('os-model', t('전환 감지 방식', 'Change detector'), kinds)}
    <div class="os-range">${btn('os-prev', t('앞 15초', 'Previous 15 s'), '‹')}${menu('os-span', t('판정할 구간', 'Interval to classify'))}${btn('os-next', t('뒤 15초', 'Next 15 s'), '›')}</div>
  </div>
  <div class="os-cards" id="ys-os-cards">
   ${['old', 'now', 'later']
     .map(
       (key, i) => `<button type="button" id="ys-os-${key}" data-os-score="${key}">
   <span>${[t('기존 방식', 'Previous'), t('즉시 감지', 'Immediate'), t('15초 더', '15 s later')][i]}</span>
   <strong>—</strong><i></i></button>`,
     )
     .join('')}
  </div>
  <div class="os-status"><span id="ys-os-stamp"></span><span id="ys-os-later-at"></span></div>
  <div id="ys-os-chart"></div>
  <div class="ys-between"><h3>${t('5초마다 읽은 신호', 'Signals every 5 seconds')}</h3>
   <span class="ys-kicker" id="ys-os-at"></span></div>
  <div id="ys-os-matrix"></div>
  <div id="ys-os-steps" class="os-steps"></div>
  <div class="os-legend"><span>≤ 0.25×</span><i></i><span>1×</span><i></i><span>≥ 4×</span></div>
  <p class="ys-small">${t('각 칸은 한 센서의 5초 구간입니다. 직전 30초의 기하평균을 1배로 봅니다. 근육과 센서 이름을 누르면 3D에서 해당 위치를 볼 수 있습니다.', 'Each cell covers five seconds. The geometric mean over the preceding 30 s is 1×. Select a muscle or sensor name to find it in 3D.')}</p>
  <div class="ys-row">${btn('os-latest', t('현재 시각의 마지막 판정으로', 'Last available decision'), t('최신 판정', 'Latest'))}
  ${btn('os-compare', t('모델별 오경보와 오차 보기', 'Compare errors and false alerts'), t('검증 결과', 'Validation'))}
  ${btn('os-export', t('이 시점의 감지 CSV', 'Detection CSV up to this time'), t('감지 CSV', 'Scores CSV'))}</div>
  <p class="ys-small">${t('즉시 감지는 선택한 15초가 끝날 때 판정합니다. 15초를 더 본 뒤 같은 구간을 다시 판정합니다. 감지 확률은 운동 종류나 안전성을 뜻하지 않습니다.', 'The first reading arrives at the end of the selected interval. The next one revisits the same interval 15 seconds later. Neither identifies the activity or establishes its safety.')}</p>
 </div>
 <div class="ys-row">${btn('os-weights', t('전환 감지 모델 JSON', 'Detector weights JSON'))}</div>
</section>`;
  }
  const stamp = (time, offset) => (offset ? num(time + offset, 0) + ' s' : clock(time));
  const span = (a, b, off) => [a + off, b + off].map((n) => String(n).replace('-', '−')).join(' ~ ') + ' s';
  function signalPlot(t, v, c, probe) {
    const indices = T.indices[v.kind];
    const j = Math.max(0, indices.indexOf(probe));
    const name = c.muscles.concat(c.sites)[indices[j]];
    const values = v.focus.series.map((r) => r[j]);
    if (!values.length)
      return `<p class="ys-small">${t('직전 30초를 모두 읽은 뒤 배율을 표시합니다.', 'Ratios appear when the preceding 30 seconds have been read.')}</p>`;
    const extent = Math.max(1, Math.ceil(Math.max(...values.map(Math.abs))));
    const y = (z) => 47 - (z / extent) * 35;
    const x = (i) => 49 + i * (418 / 11);
    const guides = [extent, 0, -extent]
      .map(
        (z) =>
          `<path d="M41 ${y(z)}H486" stroke="#304757" stroke-dasharray="3 3"/><text x="38" y="${y(z) + 4}" text-anchor="end">${2 ** z}×</text>`,
      )
      .join('');
    const columns = values
      .map(
        (z, i) =>
          `<rect x="${x(i) - 8}" y="${Math.min(y(z), 47)}" width="16" height="${Math.max(1, Math.abs(y(z) - 47))}" rx="2" fill="${z < 0 ? '#84befe' : '#ffbe82'}"><title>${fold(z)}</title></rect>`,
      )
      .join('');
    const marks = [0, 5, 8, 11]
      .map(
        (i) =>
          `<text x="${x(i)}" y="103" text-anchor="middle">${String(v.anchor - 25 + i * 5 + v.offset).replace('-', '−')}</text>`,
      )
      .join('');
    return `<div class="os-plot"><div class="os-key"><span>${name} · ×</span><span>${t('5초 배율 · 초', '5 s ratios · s')}</span></div>
   <svg viewBox="0 0 500 111" role="img" aria-label="${name}"><rect x="258" y="3" width="114" height="85" rx="5" fill="#14313b"/>${guides}${columns}${marks}</svg></div>`;
  }
  function chart(t, v, key, c, probe) {
    const all = v.list;
    if (all.length < 3) return signalPlot(t, v, c, probe);
    if (!all.length)
      return `<p class="ys-small">${t('첫 15초가 끝나면 확률이 나타납니다.', 'Scores appear after the first 15 seconds.')}</p>`;
    const start = Math.max(0, Math.min(v.selection - 7, all.length - 16)),
      rows = all.slice(start, start + 16);
    const gap = 420 / Math.max(3, rows.length - 1);
    const x = (i) => 48 + gap * i;
    const y = (p) => 83 - 73 * p;
    const traces = [
      ['now', '#64e4d1'],
      ['later', '#ffbe82'],
    ];
    const label = t('판정 구간의 끝 · 초', 'Interval end · s');
    const lines = traces
      .map(([tag, color]) => {
        const points = rows.filter((f) => f[tag]);
        const dots = points.map((f, i) => [x(i), y(f[tag][key]), f]);
        const path = dots.map(([a, b]) => a + ',' + b.toFixed(2)).join(' ');
        return dots.length
          ? `<g stroke="${color}" fill="${color}"><polyline points="${path}" stroke-width="2.4" fill="none" ${tag === 'later' ? 'stroke-dasharray="6 3"' : ''}/>
  ${dots.map(([a, b, f], i) => `<circle cx="${a}" cy="${b}" r="${v.selection === i + start ? 5 : 3}" stroke="#0a1825" stroke-width="1.3"><title>${stamp(f.issued, v.offset)} · ${pct(f[tag][key])}</title></circle>`).join('')}</g>`
          : '';
      })
      .join('');
    const grid = [0, 0.5, 1]
      .map(
        (p) =>
          `<path d="M40 ${y(p)}H488" stroke="#304757" stroke-dasharray="3 4"/><text x="34" y="${y(p) + 4}" text-anchor="end">${p * 100}</text>`,
      )
      .join('');
    const ticks = rows
      .map((r, i) =>
        i === 0 ||
        i === rows.length - 1 ||
        (i % Math.ceil((rows.length - 1) / 4) === 0 &&
          i <= rows.length - 1 - Math.ceil((rows.length - 1) / 8))
          ? `<text x="${x(i)}" y="103" text-anchor="middle">${String(r.issued + v.offset).replace('-', '−')}</text>`
          : '',
      )
      .join('');
    const selected = v.selection - start;
    return `<div class="os-plot"><div class="os-key"><span>${t('전환 확률', 'Switch probability')} · %</span><div><b></b>${t('즉시', 'Now')} <b></b>${t('15초 후', 'Later')}</div><span>${label}</span></div>
 <svg id="ys-os-plot" viewBox="0 0 500 111" role="img" aria-label="${t('전환 확률. 실선은 즉시, 점선은 15초 후입니다.', 'Switch probabilities. Solid line for immediate, dashed for later.')}" data-start="${start}" data-gap="${gap}" data-length="${rows.length}">
 ${selected >= 0 && selected < rows.length ? `<rect fill="#1b3b47" x="${x(selected) - 12}" width="24" y="3" height="85" rx="6"/>` : ''}
 ${grid}${ticks}${lines}</svg></div>`;
  }
  function shade(z) {
    if (z == null) return '#1b2c39';
    const v = Math.min(1, Math.abs(z) / 2);
    const base = [48, 67, 79],
      color = z < 0 ? [92, 171, 255] : [255, 156, 86];
    return 'rgb(' + base.map((x, j) => Math.round(x + (color[j] - x) * Math.sqrt(v))).join(',') + ')';
  }
  function matrix(t, c, v, site) {
    const fields = c.muscles.concat(c.sites),
      index = T.indices[v.kind];
    const data = v.focus.series;
    const selected = data.length - 1;
    const row = (number, j) => {
      const name = fields[number];
      const cells = Array.from({ length: 12 }, (_, k) => {
        const z = data[k]?.[j],
          value = fold(z);
        const label = span(v.anchor - 30 + 5 * k, v.anchor - 25 + 5 * k, v.offset) + ' · ' + value;
        return `<i style="--cell:${shade(z)}" data-os-cell="${k}" title="${label}" class="${k === selected ? 'os-hit' : ''}"></i>`;
      }).join('');
      return `<button type="button" data-os-probe="${number}" aria-pressed="${site === number}" title="${name}">
   <span>${name}</span><span class="os-bars" aria-hidden="true">${cells}</span><b>${fold(data[selected]?.[j])}</b></button>`;
    };
    return `<div class="os-map">
 <div class="os-stripe"><span>${t('위치', 'Location')}</span><div><span>${t('기준 30초', 'Prior 30 s')}</span><span>${t('판정', 'Test')}</span><span>${t('추가', 'Later')}</span></div><span>×</span></div>
 ${index.map(row).join('')}</div>`;
  }
  function comparison(t, grid, kind, cut) {
    const data = S.OnsetData.scores[grid];
    const item = (k) => data[k].calls.find((q) => q.cut === cut);
    const short = sensors(t);
    const row = (key, label) => {
      const q = item(key);
      return [label, q.tp, q.fp, num(q.fpPerHour, 2), num(data[key].brier, 5)];
    };
    const list = [row('original', t('기존', 'Previous'))];
    for (const k of ['now', 'later'])
      list.push(row(k + '_' + kind, k === 'now' ? t('즉시', 'Now') : t('15초 후', 'Later')));
    return `<h3>${short[kind]} · ${t('같은 구간을 언제 판정할까?', 'When to decide?')}</h3>
 ${L.table([t('시점', 'Readout'), t('적중', 'Hits'), t('오경보', 'False'), t('오경보/h', 'False/h'), t('브라이어', 'Brier')], list)}
 <p class="ys-small">${t('기존 방식은 여덟 근육과 네 곳의 가속도를 15초로 요약했습니다. 새 방식은 5초 구간을 비교합니다. 15초 후에는 같은 구간을 판정할 때 15초의 기록을 더 씁니다.', 'The previous model used 15 s summaries from eight muscles and four motion sites. The new models compare five-second bins. Delayed readings use an extra 15 s to classify the same interval.')}</p>`;
  }
  S.OnsetView = Object.freeze({ markup, sensors, methods, pct, stamp, span, chart, matrix, comparison });
})(globalThis.HWMStudio);
