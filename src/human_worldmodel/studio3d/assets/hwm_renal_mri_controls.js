/* Crop the observation window in R-wave time even when the simulated
 * heart rate is edited. No time warping to match the fitted peaks. */
(function (S) {
  'use strict';
  const M = S.RenalMRI,
    V = S.RenalMRIView;
  function create({ t, on, q, text, click, st, at, change }) {
    let net = M.network(),
      custom = M.defaults();
    const day = st.result.current.data;
    const rate = day.hr[st.minute],
      volume = day.stroke[st.minute];
    const valid = (k, v) => Number.isFinite(v) && v >= M.limits[k][0] && v <= M.limits[k][1];
    const can = valid('rate', rate) && valid('volume', volume);
    text(
      'current',
      at(st.start, st.minute) +
        ' · ' +
        rate.toFixed(1) +
        ' bpm · ' +
        volume.toFixed(1) +
        ' mL · ' +
        (can
          ? t('심박과 1회 박출량만 가져옵니다.', 'Only pulse and stroke volume transfer.')
          : t(
              '범위 밖입니다. 45~160 bpm, 30~140 mL에서 지원합니다.',
              'Outside the supported 45–160 bpm or 30–140 mL.',
            )),
    );
    q('world').disabled = !can;
    const names = V.networks(t);
    const entries = Object.keys(M.limits);
    const originals = new Map();
    const set = (k, v) => {
      const display = Number(v.toFixed(3));
      q(k).value = display;
      originals.set(k, { display, v });
    };
    function describe() {
      const { name, beat, params, volumes, total } = net;
      q('net').value = name;
      text('net-title', names[name]);
      const [open, peak, close, power] = params.events ?? S.RenalInlet.fixed.reference;
      const share = (100 * (volumes[0] + volumes[1])) / total;
      const width = net.run.at(0, 50).diameter;
      const values = {
        rate: beat.hr,
        volume: beat.stroke,
        width,
        fraction: share,
        speed: beat.model.speed,
        open,
        peak,
        close,
        power,
      };
      entries.forEach((k) => set(k, values[k]));
      text(
        'description',
        t('양쪽 평균 합계 ', 'Combined mean ') +
          (volumes[0] + volumes[1]).toFixed(1) +
          ' mL/min (' +
          share.toFixed(2) +
          '%) · ' +
          t('입구에서 15 mm 지점입니다.', 'At 15 mm from the origins.') +
          (name === 'custom' ? t(' 임의 조건의 실험값입니다.', ' Exploratory settings.') : '') +
          (net.period < 650 ? t(' 다음 R파 ', ' Next R at ') + Math.round(net.period) + ' ms.' : ''),
      );
      text(
        'times',
        name === 'cmr'
          ? t(
              '기본 파형은 심실 MRI에서 가져옵니다. 직접 계산하면 아래쪽 네 값으로 박출 파형을 새로 만듭니다.',
              'The original uses a ventricular MRI trace. Recalculation substitutes the four ejection settings.',
            )
          : t(
              '심전도 R파 기준입니다. 시작부터 정점까지 35 ms 이상, 정점부터 종료까지 90 ms 이상이 필요합니다.',
              'Relative to ECG R. Allow at least 35 ms from opening to peak and 90 ms from peak to closure.',
            ),
      );
      text('err', '');
      text('supply-note', 'mL/min');
      text('instant-note', 'mL/s');
      text('output', (total / 1000).toFixed(2));
      text('output-note', 'L/min');
    }
    function swap(name, x = custom) {
      try {
        const next = M.network(name, x);
        if (name === 'custom') custom = { ...x };
        net = next;
      } catch (e) {
        q('net').value = net.name;
        text(
          'err',
          e.message === 'period'
            ? t('박출 종료가 다음 R파보다 빨라야 합니다.', 'Closure must precede the next R-wave.')
            : e.message === 'timing'
              ? t(
                  '시작→정점 35 ms 이상, 정점→종료 90 ms 이상으로 맞추세요.',
                  'Allow 35 ms to peak and 90 ms from peak to closure.',
                )
              : t(
                  '이 조합을 풀 수 없습니다. 이전 계산을 유지합니다.',
                  'Could not solve this combination. Previous result retained.',
                ),
        );
        return;
      }
      describe();
      change();
    }
    function update() {
      const x = {};
      for (const k of entries) {
        const v = q(k).valueAsNumber;
        if (!valid(k, v)) {
          text(
            'err',
            q(k).parentNode.parentNode.firstElementChild.textContent +
              ' · ' +
              q(k).title +
              t(' 범위의 숫자를 넣으세요. 이전 계산은 그대로입니다.', ' required. Previous result retained.'),
          );
          q(k).focus();
          return;
        }
        const saved = originals.get(k);
        x[k] = v === saved?.display ? saved.v : v;
      }
      swap('custom', x);
    }
    on(q('net'), 'change', (e) => swap(e.target.value));
    on(q('fields'), 'input', () =>
      text(
        'err',
        t('아직 적용 전입니다. 다시 계산을 누르세요.', 'Pending changes. Press Recalculate to apply.'),
      ),
    );
    on(q('fields'), 'keydown', (e) => {
      if (e.key === 'Enter') {
        e.stopPropagation();
        e.preventDefault();
        update();
      }
    });
    click('world', () => {
      if (can) {
        set('rate', rate);
        set('volume', volume);
        update();
      }
    });
    click('apply', update);
    click('revert', describe);
    describe();
    return { read: () => net };
  }
  S.RenalMRIControls = Object.freeze({ create });
})(globalThis.HWMStudio);
