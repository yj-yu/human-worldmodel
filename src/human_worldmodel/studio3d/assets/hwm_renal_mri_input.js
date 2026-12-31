/* First and repeat scans stay local to this dialog. Changing the file or
 * the target side invalidates an outstanding file read. */
(function (S) {
  'use strict';
  const M = S.RenalMRI,
    V = S.RenalMRIView;
  function create({ t, on, q, click, text, save, initial, refresh }) {
    let token = 0,
      pending = false,
      side = initial.side || 0;
    const current = () => records[side];
    const example = (gain = 115) => ({ gain, bump: 0, message: '', first: null, repeat: null });
    const records = [example(), example()];
    records[side] = example(initial.gain);
    const error = (key) => {
      switch (key) {
        case 'header':
          return t('대상 쪽과 열 이름·단위를 확인하세요.', 'Check the target side, column names and units.');
        case 'gap':
          return t('50~650 ms 구간에 50 ms를 넘는 간격이 있습니다.', 'A gap exceeds 50 ms within 50–650 ms.');
        case 'window':
          return t('50~650 ms 전체가 필요합니다.', 'Include the entire interval from 50 to 650 ms.');
        case 'speed':
          return t(
            '시간은 0~3000 ms, 유속은 −1500~3000 mm/s로 입력하세요.',
            'Use 0–3000 ms and −1500 to 3000 mm/s.',
          );
        case 'number':
          return t('숫자 열과 빈 칸을 확인하세요.', 'Check numeric columns and empty fields.');
        case 'order':
          return t('시간은 중복 없이 증가해야 합니다.', 'Use strictly increasing timestamps.');
        default:
          return t(
            '헤더와 숫자 13~4096행이 있는 256 KiB 이하의 CSV를 사용하세요.',
            'Use up to 256 KiB with one header and 13–4096 numeric rows.',
          );
      }
    };
    function cancel() {
      token++;
      pending = false;
      q('file').value = '';
    }
    function choose(s) {
      cancel();
      side = s;
    }
    function infer(method) {
      const r = current();
      return M.infer(side, r.first ?? M.example(side, r.gain, r.bump), method);
    }
    function describe(fit) {
      const r = current(),
        first = r.first,
        repeat = r.repeat;
      const from = side ? t('오른쪽', 'Right') : t('왼쪽', 'Left');
      const to = side ? t('왼쪽', 'Left') : t('오른쪽', 'Right');
      const kind = first ? t('CSV', 'CSV') : t('합성 예시', 'Synthetic');
      text('origin', kind + ' · ' + from + ' → ' + to);
      text('source', from + t(' 첫 촬영 → ', ' first → ') + to + t(' 재촬영', ' repeat'));
      text(
        'which',
        first
          ? t(
              '현재 쪽에 불러온 첫 측정으로 계산합니다. 창을 닫으면 입력이 지워집니다.',
              'Using the imported first scan. Closing the window clears both sides.',
            )
          : t(
              '좌우는 본인 기준입니다. 예시나 CSV의 입력 쪽은 예측할 쪽과 반대입니다.',
              'Left and right follow the subject. Provide the artery opposite the target.',
            ),
      );
      q('gain').value = r.gain;
      q('bump').value = r.bump;
      text('gain-v', r.gain + '%');
      text('bump-v', r.bump);
      q('example').hidden = !!first;
      text('column', M.columns(side).join(','));
      text('message', pending ? t('읽는 중…', 'Reading…') : r.message);
      q('message').classList.toggle('rm-bad', !pending && !!r.message && !first);
      q('results').hidden = !repeat;
      q('repeat').hidden = !repeat;
      q('truth').hidden = !repeat;
      text(
        'summary',
        kind + ' · ' + t('예측 정점 ', 'Forecast peak ') + Math.round(fit.predicted.peak) + ' mm/s',
      );
      if (repeat) {
        const names = V.methods(t);
        const rows = Object.keys(names).map((k) => {
          const m = M.score(infer(k).predicted, repeat);
          return [names[k], { mae: m.mae, peakTimeMAE: Math.abs(m.peakGap) }, k === fit.method];
        });
        q('results').innerHTML =
          `<small>${t('입력한 재촬영 1건과의 절대 오차', 'Absolute errors for one imported repeat')}</small>` +
          V.scoreTable(t, rows);
        const m = M.score(fit.predicted, repeat);
        text(
          'truth',
          t('CSV 재촬영과 비교한 유속 평균 절대 오차 ', 'MAE vs the imported repeat ') +
            m.mae.toFixed(1) +
            ' mm/s · ' +
            t('정점 시각 차이 ', 'Peak offset ') +
            (m.peakGap > 0 ? '+' : '') +
            m.peakGap +
            ' ms',
        );
      } else {
        q('results').replaceChildren();
        text('truth', '');
        text('repeat', '');
      }
    }
    click('clear', () => {
      cancel();
      records[side] = example();
      refresh();
    });
    for (const k of ['gain', 'bump'])
      on(q(k), 'input', () => {
        cancel();
        current()[k] = q(k).valueAsNumber;
        current().message = '';
        refresh();
      });
    click('template', () =>
      save(
        new Blob([M.template(side)], { type: 'text/csv;charset=utf-8' }),
        'hwm-example-' + S.RenalMRIData.order[1 - side] + '.csv',
      ),
    );
    click('load', () => q('file').click());
    on(q('file'), 'change', async () => {
      const file = q('file').files[0];
      if (!file) return;
      cancel();
      const id = token;
      pending = true;
      records[side] = example();
      refresh();
      try {
        if (file.size > 262144) throw Error('format');
        const input = await file.text();
        if (id !== token) return;
        Object.assign(current(), M.read(input, side));
        current().message = current().repeat
          ? t('첫 촬영과 채점용 재촬영을 읽었습니다.', 'Read first and scoring scans.')
          : t('첫 촬영을 읽었습니다.', 'Read the first scan.');
      } catch (e) {
        if (id !== token) return;
        current().message =
          error(e.message) + t(' 합성 예시로 돌아갑니다.', ' Showing the synthetic example.');
      }
      pending = false;
      refresh();
    });
    return { current, cancel, choose, infer, describe };
  }
  S.RenalMRIInput = Object.freeze({ create });
})(globalThis.HWMStudio);
