(function (S) {
  'use strict';
  const M = S.MotorMaps;
  function image(save, data, shape, state, { t }) {
    const filename = 'ibc-' + M.g.tasks[state.task].id + '-map.png';
    const ref = state.background === 'reference';
    const dest = document.createElement('canvas');
    dest.width = 2520;
    dest.height = 1980;
    const ctx = dest.getContext('2d'),
      names = S.MotorMarkup.names(t),
      titles = S.MotorMarkup.titles(t);
    ctx.scale(1.5, 1.5);
    const row = (str, x, y, size, fill = '#dfedf7') => {
      ctx.font = '550 ' + size + 'px system-ui,sans-serif';
      ctx.fillStyle = fill;
      ctx.fillText(str, x, y);
    };
    ctx.fillStyle = '#06111d';
    ctx.fillRect(0, 0, dest.width, dest.height);
    row(t('움직임과 뇌', 'Movement and the brain') + '   /   IBC  2138', 48, 66, 31);
    row('RAS+   ' + M.mm(state.point).join('   ') + '  mm', 1167, 62, 21);
    let x = 48;
    for (const j of M.active(state)) {
      row('●  ' + names[j], x, 124, 25, M.colors[j]);
      x += 211;
    }
    row(
      t('중앙값 Z ≥ ', 'Median Z ≥ ') + (state.threshold / 100).toFixed(2) + '   ·   1.5 mm   ·   n = 12',
      905,
      123,
      24,
    );
    function panel(i, x, y, w, h) {
      // Render from the source fields at a fixed size even on a small phone.
      const p = document.createElement('canvas').getContext('2d');
      const print = { width: (w - 16) / 1.6, height: (h - 52) / 1.6, ratio: 2.4 };
      if (i === 3) S.MotorRender.scene().paint(p, data, state, shape, false, print);
      else S.MotorRender.section(p, data, state, i, print);
      ctx.fillStyle = '#0b1a2b';
      ctx.fillRect(x, y, w, h);
      row(titles[i], x + 18, y + 32, 23, '#bdd4e4');
      ctx.drawImage(p.canvas, x + 8, y + 42, w - 16, h - 52);
    }
    panel(3, 46, 156, 1080, 960);
    for (let i = 0; i < 3; i++) panel(i, 1149, 156 + i * 325, 485, 310);
    row(
      t(
        '다섯 과제 평균과 비교한 개인별 Z의 중앙값 · 3D는 겹친 지점의 최댓값',
        'Median of individual Z scores relative to the five-task average. 3D shows the maximum along each ray.',
      ),
      46,
      1174,
      22,
    );
    row(
      ref
        ? t(
            'MNI 2009c 표준 MRI는 위치 참고용입니다. 두 발의 최고점은 표준 영상의 뇌 경계 밖에 있습니다.',
            'MNI 2009c T1 for orientation only. Both foot peaks lie outside its mask.',
          )
        : state.background === 'shell'
          ? t(
              '파란색은 12명의 자료가 겹치는 범위입니다.',
              'Blue shows data coverage shared across all 12 participants.',
            )
          : t('배경을 껐습니다.', 'No background selected.'),
      46,
      1210,
      21,
      '#aacbdd',
    );
    row(
      'Pinho et al., Scientific Data (2018)   ·   NeuroVault 2138   ·   CC0   ·   Human Worldmodel',
      46,
      1250,
      20,
      '#90b1cc',
    );
    if (ref)
      row(
        'Copyright (C) 1993-2004 Louis Collins, McConnell Brain Imaging Centre, Montreal Neurological Institute, McGill University.',
        46,
        1284,
        18,
        '#90b1cc',
      );
    dest.toBlob((blob) => {
      if (blob) save(blob, filename);
    });
  }
  function scores(save) {
    const model = {
      collection: 'NeuroVault 2138',
      repeat: 'OpenNeuro ds000114 1.0.2',
      units: 'Participant-level task statistics. Confusion rows are true labels. Last column counts ties.',
      development: S.MotorData.test,
      transfer: S.MotorRepeat,
    };
    save(
      new Blob([JSON.stringify(model, null, 2) + '\n'], { type: 'application/json' }),
      'ibc-spatial-validation.json',
    );
  }
  S.MotorExport = Object.freeze({ image, scores });
})(globalThis.HWMStudio);
