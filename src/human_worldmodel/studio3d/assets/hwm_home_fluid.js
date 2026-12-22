/* Minute-by-minute water accounting for the apartment. Derived from the
 * same absorption and renal ledgers as the body. No new fitted parameters.
 * The component split is a mixing calculation, not a molecular tracer. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics;
  const cache = new WeakMap();
  const near = (a, b) => {
    if (!(Math.abs(a - b) < 1e-6)) throw new RangeError('waterBalance');
  };
  const sum = (v) => v.reduce((s, n) => s + n, 0);
  const delta = (v, t) => (t ? v[t] - v[t - 1] : 0);
  function trace(ledger) {
    if (cache.has(ledger)) return cache.get(ledger);
    const { events, n, data, renal } = ledger;
    const { intake, absorbed } = D.drinking(events, n);
    const plain = D.drinking(
      events.filter((e) => e.kind === 'water'),
      n,
    ).intake;
    const { initial, background, delay } = renal.settings;
    const parts = [initial, 0, 0],
      released = [0, 0, 0];
    const records = [];
    let extraIn = 0;
    for (let t = 0; t <= n; t++) {
      // Transit starts full of background urine. The additional flux
      // cannot reach the bladder until after the configured delay.
      if (t) {
        parts[1] += background;
        const excess = Math.max(0, renal.incoming[t] - background);
        parts[2] += excess;
        extraIn += excess;
      }
      const before = parts.slice();
      near(sum(before), renal.beforeVolume[t]);
      const take = renal.beforeVolume[t] === 0 ? 0 : renal.voided[t] / renal.beforeVolume[t];
      const sample = parts.map((v, i) => {
        const out = v * take;
        parts[i] = v - out;
        released[i] += out;
        return out;
      });
      near(sum(sample), renal.voided[t]);
      near(sum(parts), renal.volume[t]);
      near(parts[0] + released[0], initial);
      near(parts[1] + released[1], t * background);
      near(parts[2] + released[2], extraIn);
      const inTransit = data.diuresis[t] - extraIn;
      near(renal.transitVolume[t], delay * background + inTransit);
      const change = data.retained[t];
      const pending = intake[t] - absorbed[t];
      near(intake[t], pending + change + data.sweat[t] + data.diuresis[t]);
      const row = {
        plain: plain[t],
        food: Math.max(0, intake[t] - plain[t]),
        total: intake[t],
        pending: Math.max(0, pending),
        absorbed: absorbed[t],
        sweat: data.sweat[t],
        extra: data.diuresis[t],
        change,
        transit: Math.max(0, inTransit),
        before,
        contents: parts.slice(),
        sample,
        ticks: {
          intake: delta(intake, t),
          absorption: delta(absorbed, t),
          formation: renal.formed[t],
          arrival: renal.incoming[t],
        },
        rapid: intake[t] - intake[Math.max(0, t - 30)] > 1000.000001,
      };
      records.push(row);
    }
    cache.set(ledger, records);
    return records;
  }
  // These columns extend home-simulation.csv. On a voiding tick
  // the stock columns are post-void, the sample columns are the flux.
  const columns = [
    'plain_intake',
    'food_moisture',
    'unabsorbed_water',
    'absorbed_water',
    'extra_urine_in_transit',
    'bladder_initial',
    'bladder_background',
    'bladder_extra',
    'void_initial',
    'void_background',
    'void_extra',
  ].map((key) => key + '_ml');
  const fields = (x, sample) =>
    [x.plain, x.food, x.pending, x.absorbed, x.transit, ...x.contents, ...(sample ? x.sample : ['', '', ''])].map(
      (v) => (typeof v === 'number' ? v.toFixed(5) : v),
    );
  const labels = [
    ['흡수', 'Uptake'],
    ['수지', 'Balance'],
    ['방광', 'Bladder'],
    ['검체', 'Sample'],
  ];
  const modes = [1, 0, 3, 3],
    focus = ['stomach', 'systemic', 'bladder', 'bladder'];
  function controls(t, btn) {
    return `<div id="hm-fluid" role="group" aria-label="${t('수분 이동', 'Water pathway')}" hidden>
      ${labels.map(([ko, en], i) => btn('inside-fluid-' + i, t(ko, en))).join('')}
    </div>`;
  }
  // A sample can only be selected on the visit that created it. The
  // reservoir picture for a sample is just before the recorded void.
  function atTime(ledger, now, wanted, sample) {
    const zone = wanted === 3 && !sample ? 2 : wanted;
    const before = zone === 3;
    const at = before ? sample.at : now;
    const frame = trace(ledger)[at];
    const volume = before ? ledger.renal.beforeVolume[at] : ledger.renal.volume[at];
    let qty,
      measures,
      split = true;
    const row = (key, ko, en, x) => [key, ko, en, x, 'mL', 1];
    if (zone === 0) {
      qty = frame.total;
      measures = [
        row('pending', '흡수 전', 'Awaiting uptake', frame.pending),
        row('absorbed', '누적 흡수', 'Absorbed', frame.absorbed),
      ];
    } else if (zone === 1) {
      qty = frame.change;
      split = false;
      measures = [
        row('absorbed', '흡수', 'Uptake', frame.absorbed),
        row('sweat', '땀', 'Sweat', frame.sweat),
        row('extra', '추가 소변 생성', 'Extra urine', frame.extra),
      ];
    } else {
      const values = before ? frame.sample : frame.contents;
      qty = before ? sample.ml : volume;
      measures = [
        row('initial', '시작 시', 'Initial', values[0]),
        row('background', '기본 유입', 'Baseline', values[1]),
        row('extra', '추가 유입', 'Additional', values[2]),
      ];
    }
    const fluid = { zone, frame, qty, split, mode: modes[zone], focus: focus[zone], sample };
    return { at, before, volume, measures, fluid };
  }
  function readings(row, t) {
    const {
      volume,
      fluid: { zone, frame, qty, sample },
    } = row;
    const format = (v) => v.toFixed(1);
    const title = [
      t('섭취 수분', 'Water intake'),
      t('기준 대비 변화', 'Net change'),
      t('방광에 남음', 'In bladder'),
      t('배출한 양', 'Voided'),
    ][zone];
    const summary =
      title + ' · ' + (zone === 1 && qty >= 0.05 ? '+' : '') + format(Math.abs(qty) < 0.05 ? 0 : qty) + ' mL';
    let note;
    if (zone === 0) {
      note =
        t('물 ', 'Water ') +
        format(frame.plain) +
        t(' · 음식 속 수분 ', ' · Food ') +
        format(frame.food) +
        ' mL. ' +
        t(
          '기록된 수분만 합칩니다. 커피는 카페인만 계산합니다.',
          'Known water only. Coffee entries track caffeine only.',
        );
    } else if (zone === 1) {
      note = t(
        '흡수량에서 땀과 추가 소변을 뺀 값입니다. 체내 총수분은 알 수 없습니다.',
        'Uptake less sweat and extra urine. Total body water is unknown.',
      );
    } else if (zone === 2) {
      note =
        t('추가 소변 중 아직 이동 중인 양 ', 'Extra urine still in transit ') +
        format(frame.transit) +
        ' mL. ' +
        t(
          '기본량은 섭취와 무관합니다. 마신 물 자체를 추적할 수는 없습니다.',
          'Baseline inflow is independent of intake. Individual drinks cannot be traced.',
        );
    } else {
      note =
        (sample.mgDl == null
          ? t('빈 검체', 'No sample volume')
          : t('포도당 ', 'Glucose ') +
            sample.mgDl.toFixed(2) +
            ' mg/dL · ' +
            sample.weightVolumePct.toFixed(5) +
            '% w/v') +
        t('. 배뇨 직전 모형입니다. 균일하게 섞였다고 가정합니다.', '. Pre-void model. Assumes uniform mixing.');
    }
    const warns = [];
    if (frame.rapid) warns.push(t('30분간 1 L 초과 · 불확실', 'Over 1 L in 30 min · uncertain'));
    if (zone >= 2 && (volume < 40 || volume > 550))
      warns.push(t('그림 크기만 ', 'Shell only ') + (volume < 40 ? 40 : 550) + ' mL');
    return { summary, note, warning: warns.join(' · ') };
  }
  S.HomeFluid = Object.freeze({ trace, columns, fields, controls, atTime, readings });
})(globalThis);
