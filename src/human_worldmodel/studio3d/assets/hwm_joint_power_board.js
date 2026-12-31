/* Localized readouts. The aggregate validation panel never consumes a
 * user's trial and never feeds an outcome back to the predictor. */
(function (S) {
  'use strict';
  const D = S.JointPowerData,
    P = S.JointPower,
    A = S.JointPowerPlot,
    { fixed, sign, amber, blue, tone } = A;
  const { icon } = S.WorldView;
  const powerUnit = (m) => (m === 1 ? ' W/kg' : ' W'),
    workUnit = (m) => (m === 1 ? ' J/kg' : ' J');
  const slope = (d) => sign(d, Number.isInteger(d) ? 0 : 1) + '°';
  function create(shell, t, c) {
    const q = (id) => shell.querySelector('#ys-' + id),
      all = (key) => [...shell.querySelectorAll('[data-jp-' + key + ']')];
    const txt = (id, value) => {
      const el = typeof id === 'string' ? q(id) : id;
      if (el.textContent !== value) el.textContent = value;
    };
    const press = (node, b) => node.setAttribute('aria-pressed', String(b));
    const selected = (key, value) =>
      all(key).forEach((el) => press(el, el.getAttribute('data-jp-' + key) === String(value)));
    const between = (id, v) => {
      if (q(id).value !== String(v)) q(id).value = String(v);
    };
    const pairs = all('joint');
    let activePlot = null,
      plot = null,
      study = null,
      peakScale = 1;
    function player(playing) {
      const el = q('play'),
        label = playing ? t('일시 정지', 'Pause') : t('재생', 'Play');
      el.title = label;
      el.setAttribute('aria-label', label);
      el.innerHTML = icon(playing ? 'pause' : 'play', 19);
    }
    function panel(id, model, state, run, key) {
      activePlot = q(id);
      plot = A.draw(activePlot, model, run, state.phase);
      q(key).innerHTML = A.legend(model, t);
    }
    function controls(u) {
      const { run, trial, absolute, tab, layer, joint, split, method, playing } = u;
      selected('tab', tab);
      selected('view', S.JointPowerRig.centers.includes(u.mode) ? 'joint' : u.mode);
      selected('joint', joint);
      selected('scale', absolute ? 'absolute' : 'norm');
      selected('method', method);
      selected('curve', u.curve);
      selected('slope', run.degrees);
      for (const name of Object.keys(c.tabs)) q(name).hidden = tab !== name;
      q('tune').hidden = !['power', 'work'].includes(tab);
      q('divider').hidden = layer !== 'split';
      between('layer', layer);
      between('split', Math.round(100 * split));
      between('pace', u.pace);
      press(q('trail'), u.trail);
      q('trail').disabled = !['body', 'legs'].includes(u.mode);
      q('mass-row').hidden = !absolute;
      between('mass', u.mass);
      txt('mass-value', fixed(u.mass, 1) + ' kg');
      q('walk-inputs').hidden = !!trial;
      q('apply').hidden = !trial;
      q('presets').classList.toggle('jp-two', !!trial);
      all('slope').forEach((el) => {
        const a = Math.sign(Number(el.dataset.jpSlope)) * (trial && !run.over ? 5 : 10);
        el.hidden = !!trial && a === 0;
        el.dataset.jpSlope = a;
        press(el, a === run.degrees);
        const word = a > 0 ? c.up : a < 0 ? c.down : c.level;
        el.lastChild.textContent = word + (a ? ' ' + slope(a) : '');
      });
      const name = trial
        ? trial.example
          ? t('다른 연구의 평지 평균', 'Second lab level mean')
          : t('내 평지 기록', 'My level trial')
        : run.grid
          ? t('10명 평균', '10-person mean')
          : t('평균 파형 사이 보간', 'Interpolated profiles');
      txt('cohort', name + (trial ? ' · ' + fixed(run.speed, 1) + ' m/s' : ''));
      if (trial) {
        txt(
          'coeff',
          c.joints[joint] + ' · ' + t('반영 비율 ', 'Retention ') + fixed(100 * run.b[joint], 1) + '%',
        );
      }
      between('slope', run.degrees);
      txt('slope-value', slope(run.degrees));
      between('speed', run.speed);
      txt('speed-value', fixed(run.speed, 2) + ' m/s');
      txt('badge', run.over ? t('속도 가정 · 1.0 m/s', 'Assumed · 1.0 m/s') : fixed(run.speed, 2) + ' m/s');
      txt(
        'headline',
        (run.degrees > 0 ? c.up : run.degrees < 0 ? c.down : c.level) + ' ' + slope(run.degrees),
      );
      txt('rate', Math.round(120 / run.seconds) + t(' 걸음/분', ' steps/min'));
      txt(
        'stride',
        fixed(run.seconds, 2) +
          ' s · ' +
          fixed(run.seconds * run.speed, 2) +
          ' m' +
          (run.b ? t(' 추정', ' est.') : ''),
      );
      peakScale = Math.max(0.001, ...run.power.flat().map(Math.abs));
      player(playing);
    }
    function power(u) {
      const { run, joint, curve, band, observed, m } = u;
      const peaks = all('peak');
      for (let i = 0; i < 2; i++) {
        const meta = run.work[joint][i ? 'low' : 'high'],
          el = peaks[i];
        txt(el.querySelector('small'), fixed(meta.phase, 1) + '%');
        txt(
          el.querySelector('strong'),
          sign(meta.magnitude * m * (i ? -1 : 1), m === 1 ? 2 : 1) + powerUnit(m),
        );
        el.disabled = meta.magnitude === 0;
      }
      const primary = curve === 'power';
      const config = A.trace(run, joint, curve, m, band, observed, t);
      q('band').hidden = !!run.b || !primary;
      press(q('band'), band);
      q('observed').hidden = !run.actual || !primary;
      press(q('observed'), observed);
      txt('units', config.unit);
      panel('chart', config, u, run, 'legend');
      const text =
        curve === 'angle'
          ? t(
              '굽힘과 발등 쪽 굽힘이 양수입니다. 각도는 같은 조건의 집단 평균입니다.',
              'Flexion and dorsiflexion are positive. Angles show condition means.',
            )
          : curve === 'moment'
            ? t(
                '관절 내부 모멘트의 평균입니다. 굽힘과 발등 쪽 굽힘이 양수입니다.',
                'Mean internal moment. Flexion and dorsiflexion are positive.',
              )
            : run.b
              ? t(
                  '파워만 평지 기록으로 예측합니다. 자세와 호흡은 개인별로 추정하지 않습니다.',
                  'Only power uses the level measurement. Pose and breathing remain illustrative.',
                )
              : band
                ? t(
                    '띠는 10명의 개인별 중간 파형에서 구한 10~90백분위입니다. 개인 예측의 신뢰구간과 다릅니다.',
                    'The band spans the 10th to 90th percentiles across ten people’s median profiles. It describes the sample only.',
                  )
                : t(
                    '0보다 크면 관절에서 기계적 에너지를 내고, 작으면 흡수합니다.',
                    'A positive value indicates mechanical power generation at the joint. A negative value indicates absorption.',
                  );
      txt(
        'meaning',
        text +
          (m !== 1 && curve !== 'angle'
            ? t(' 절대값은 체중으로 환산했습니다.', ' Values are scaled by the selected mass.')
            : ''),
      );
      const compare = !!run.actual && observed && primary;
      q('observed-mean').hidden = !compare;
      if (compare) {
        const err = (key) =>
          fixed(A.avg(run[key][joint].map((x, i) => Math.abs(x - run.actual[joint][i]))), 3);
        txt(
          'observed-mean',
          t('집단 평균 곡선 간 차이 · ', 'Gap between mean curves · ') +
            err('base') +
            ' → ' +
            err('power') +
            t(
              ' W/kg. 개인별 평균 오차는 검증 탭에 있습니다.',
              ' W/kg. See Validation for person-level errors.',
            ),
        );
      }
    }
    function work(u) {
      const { run, m } = u;
      txt('work-units', workUnit(m));
      const max = Math.max(0.01, ...run.work.flatMap((w) => [w.positive, w.negative]));
      selected('work', u.joint);
      all('work').forEach((el, j) => {
        const w = run.work[j];
        [...el.querySelectorAll('span')].forEach((elem, k) => {
          const x = k ? w.positive : w.negative;
          elem.querySelector('i').style.width = (100 * x) / max + '%';
          txt(elem.querySelector('em'), fixed(x * m, m === 1 ? 3 : 1));
        });
        const strong = el.querySelector('strong');
        strong.style.color = tone(w.net);
        txt(strong, sign(w.net * m, m === 1 ? 3 : 1));
      });
      panel('work-plot', A.trace(run, u.joint, 'work', m, null, null, t), u, run, 'work-key');
      const timing = run.over
        ? t('트레드밀에서 가정한 주기', 'Assumed treadmill duration')
        : run.b
          ? t('두 경사 끝점에서 예측한 주기', 'Estimated duration from endpoints')
          : t('집단 평균 주기', 'Mean duration');
      txt('work-time', timing + ' · ' + fixed(run.seconds, 3) + ' s');
    }
    function file(u) {
      const over = u.protocol === 'ramp';
      between('protocol', u.protocol);
      q('erase').disabled = !u.trial && !u.pending;
      q('choose').disabled = !!u.pending;
      txt(
        'require',
        (over
          ? t('100행 · ±10° 예측 · 1.0 m/s 기준', '100 rows · ±10° · assumes 1.0 m/s')
          : t('150행 · ±5° 예측', '150 rows · ±5°')) +
          t(' · 0~100% 등간격 · W/kg · 최대 64 KiB', ' · equal steps 0–100% · W/kg · max 64 KiB'),
      );
      const status = u.pending
        ? t('검사 중…', 'Checking…')
        : !u.trial
          ? t('불러온 기록 없음', 'No trial loaded')
          : (u.trial.example ? t('연구 평균', 'Study mean') : t('로컬 파일', 'Local file')) +
            ' · ' +
            u.trial.samples[0].length +
            t('행 · ', ' rows · ') +
            fixed(u.trial.speed, 1) +
            ' m/s' +
            (u.run.over ? t(' 가정', ' assumed') : '');
      txt('record', status);
      q('failure').hidden = !u.error;
      if (u.error) {
        txt(
          'failure',
          {
            size: t('64 KiB 이하의 파일을 선택하세요.', 'Use a file no larger than 64 KiB.'),
            header: t('아래 열 이름과 순서를 확인하세요.', 'Use the column names and order below.'),
            rows: t(
              '선택한 측정 조건과 행 수가 맞지 않습니다.',
              'The row count must match the selected condition.',
            ),
            phase: t('0부터 100까지 같은 간격으로 입력하세요.', 'Use equal increments from 0 to 100.'),
            number: t('모든 칸에 유한한 숫자가 필요합니다.', 'Enter a finite number in every cell.'),
            reference: t(
              '0으로만 채운 관절이나 ±20 W/kg 범위를 벗어난 값은 읽지 않습니다.',
              'Each joint needs nonzero data and values within ±20 W/kg.',
            ),
            speed: t('측정 조건과 행 수를 확인하세요.', 'Check the measurement and row count.'),
          }[u.error] || t('파일을 읽지 못했습니다.', 'Could not read file.'),
        );
      }
    }
    function validation(u) {
      const { test, testDown, testJoint, testSpeed } = u;
      const local = test === 'local',
        belt = test === 'treadmill';
      const comp = D.validation[test],
        before = comp[belt ? 'midpoint' : 'group'],
        after = comp[belt ? 'learned' : 'frozen'],
        full = comp[belt ? 'transfer' : 'full'],
        vs = comp.vsGroup;
      between('study', test);
      between('test-angle', testDown ? 'down' : 'up');
      between('test-joint', testJoint);
      between('test-speed', 's' + testSpeed);
      q('test-speed').hidden = !belt;
      txt('before', fixed(before.mae, 3));
      txt('after', fixed(after.mae, 3));
      txt('count', vs.improved + ' / ' + vs.people);
      txt(
        'delta',
        t('전체 평균 절대오차 변화 ', 'Overall MAE change ') +
          sign(vs.delta, 4) +
          ' W/kg · ' +
          t('사람별 재표집 95% 구간 ', 'Person bootstrap 95% interval ') +
          sign(vs.low, 4) +
          ' ~ ' +
          sign(vs.high, 4),
      );
      txt(
        'design',
        belt
          ? t(
              '10명을 한 명씩 제외했습니다. 다른 9명의 0°와 ±10°로 학습하고, 제외한 사람의 평지 기록으로 ±5°를 예측했습니다.',
              'One of ten people was held out at a time. Train on the other nine at 0° and ±10°, then predict ±5° using the held-out level trial.',
            )
          : local
            ? t(
                '새 실험실의 19명 중 18명의 경사로 평균과 훈련된 여섯 계수를 사용했습니다. 평가 대상자의 평지 기록만 더해 ±10°를 예측했습니다.',
                'For each of 19 new participants, use the other 18 participants’ reference curves and six frozen coefficients. Only the held-out level trial enters their ±10° correction.',
              )
            : t(
                '다른 연구의 19명에게 기존 트레드밀 1.0 m/s 모델과 본인의 평지 기록만 사용했습니다. 현지 경사로 자료는 평가에만 썼습니다.',
                'Use the original 1.0 m/s treadmill model and each of 19 new participants’ level trials. Local ramp data were reserved for scoring.',
              ),
      );
      const pair = (v) => v.peaks.map((x) => fixed(x, 3)).join(' / ');
      txt(
        'further',
        t('평지 차이를 그대로 더하면 ', 'Full transfer MAE ') +
          fixed(full.mae, 3) +
          t(
            ' W/kg. 최대 생성 / 흡수 오차는 단순 보정 ',
            ' W/kg. Peak generation / absorption errors with full transfer ',
          ) +
          pair(full) +
          t(', 학습 보정 ', ', with learned transfer ') +
          pair(after) +
          ' W/kg. ' +
          (belt
            ? t(
                '이 연구에서는 학습 비율의 추가 이득이 불확실합니다.',
                'The extra gain from learning the fraction was uncertain.',
              )
            : local
              ? t(
                  '오르막의 시작점을 맞추지 않으면 전체 오차가 0.253 W/kg까지 커졌습니다.',
                  'Omitting ascent alignment raised the overall error to 0.253 W/kg.',
                )
              : t(
                  '순간 최대값은 단순 보정이 더 잘 맞았습니다.',
                  'Full transfer did better for both peak errors.',
                )),
      );
      const a = (testDown ? -1 : 1) * (belt ? 5 : 10);
      const lines = P.errors(test, belt ? D.speeds[testSpeed] : 1, a, testJoint);
      const labels = [t('보정 전', 'Group'), t('학습 보정', 'Learned')];
      panel(
        'test-plot',
        { lines, positive: true, labels, colors: ['#acbdd4', A.green] },
        u,
        null,
        'test-key',
      );
      study = { lines, name: c.joints[testJoint] + ' · ' + slope(a) };
    }
    function staticView(u) {
      plot = activePlot = null;
      controls(u);
      ({ power, work, file, test: validation })[u.tab](u);
    }
    function tick(u) {
      const { joint, phase, values, run, m, tab, curve } = u;
      const x = values[joint],
        jointName = c.joints[joint],
        pct = fixed(phase, 1) + '%';
      between('time', Math.round(phase * 10) / 10);
      txt('seconds', pct);
      txt(
        'support',
        phase % 100 < run.support ? t('오른발 지지', 'Right stance') : t('오른발 이동', 'Right swing'),
      );
      pairs.forEach((el, j) => {
        const p = values[j].power;
        const ink = tone(p / m);
        el.style.setProperty('--ink', ink);
        txt(el.querySelector('strong'), sign(p, m === 1 ? 2 : 1) + powerUnit(m));
        const bar = el.querySelector('i');
        bar.style.width = Math.abs(p / m / peakScale) * 50 + '%';
        bar.style.left = 50 + Math.min(0, (p / m / peakScale) * 50) + '%';
      });
      if (activePlot) {
        activePlot.setAttribute('aria-valuenow', fixed(phase, 1));
        plot.move(phase);
      }
      if (tab === 'power') {
        const main = curve === 'power',
          angle = curve === 'angle';
        const size = main || !angle ? (m === 1 ? 2 : 1) : 1;
        const key = main ? x.power : angle ? x.angle : x.moment;
        const hue = main ? tone(key / m) : A.green;
        const unit = main ? powerUnit(m) : angle ? '°' : m === 1 ? ' N·m/kg' : ' N·m';
        const label = main
          ? Math.abs(x.power / m) < 0.005
            ? t('중립', 'Near zero')
            : x.power > 0
              ? c.gain
              : c.loss
          : angle
            ? t('평균 굽힘각', 'Mean angle')
            : t('평균 모멘트', 'Mean moment');
        txt('kind', jointName + ' · ' + label);
        txt('current', sign(key, size) + unit);
        q('current').style.color = hue;
        txt(
          'relative',
          main
            ? run.b
              ? t('보정 전 대비', 'Change vs group')
              : t('평지 대비', 'Change vs level')
            : t('관절 파워', 'Joint power'),
        );
        txt('diff', sign(main ? x.change : x.power, m === 1 ? 2 : 1) + powerUnit(m));
      } else if (tab === 'work') {
        txt('cumulative', jointName + ' · ' + pct);
        txt('balance', sign(x.gain - x.loss, m === 1 ? 3 : 1) + workUnit(m));
      } else if (tab === 'test') {
        txt(
          'test-status',
          study.name +
            ' · ' +
            pct +
            ' / ' +
            study.lines.map((row) => fixed(P.at(row, phase), 3)).join(' → ') +
            ' W/kg',
        );
      }
    }
    return { staticView, tick, player, phase: (x) => plot?.phase(x), node: () => activePlot };
  }
  S.JointPowerBoard = Object.freeze({ create });
})(globalThis.HWMStudio);
