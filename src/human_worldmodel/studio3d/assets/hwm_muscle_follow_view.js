/* Link the atlas selection, a group EMG band and gait phase without
 * introducing an independent time base. */
(function (S) {
  'use strict';
  const F = S.MuscleFollow;
  function overlay(t, btn, ic) {
    return `<div id="wmt-tools" hidden>
  <select id="wmv-site" aria-label="${t('따라갈 근육', 'Muscle to follow')}"></select>
  ${btn('isolate', t('나머지 근육 숨기기', 'Hide other muscles'), t('하나만', 'Isolate'))}
  ${btn('unfollow', t('근육 추적 종료', 'Stop following a muscle'), ic('close', 15))}
 </div>
 <div class="wmv-cell wmt-emg">
  <span>${t('표면 근전도', 'Surface EMG')}</span>
  <strong id="wmv-amplitude"></strong>
  <small id="wmt-voltage"></small>
 </div>
 <div class="wmv-cell wmt-joint">
  <span>${t('무릎 굽힘', 'Knee bend')}</span>
  <strong id="wmv-knee"></strong>
  <small id="wmt-contact"></small>
 </div>`;
  }
  function board(t, btn) {
    return `<section id="wmt-card" hidden>
 <div class="wmv-row"><b id="wmt-name"></b><small id="wmt-source"></small></div>
 <div id="wmt-data">
  <div class="wmv-row wmt-measure"><strong id="wmt-value"></strong><small id="wmt-band"></small></div>
  <div class="wmt-track">
    <div id="wmt-curve"></div>
    <input id="wmv-stride" type="range" min="0" max="99.9" step=".1" aria-label="${t('오른발 한 주기 안에서 이동', 'Seek within a right stride')}">
  </div>
  <div class="wmv-row wmt-key"><span>${t('중앙값', 'Median')}</span><span>${t('중간 50%', 'Middle 50%')}</span><span>${t('접지', 'Stance')}</span></div>
  <div class="wmv-row"><span id="wmt-phase"></span>${btn('peak', t('가장 높은 중앙값 시점으로 이동', 'Seek to the largest median'), t('최대 지점', 'Go to peak'))}</div>
  <details id="wmt-method"><summary id="wmt-shift"></summary><p id="wmt-window"></p></details>
  <p id="wmt-note"></p>
 </div>
 <p id="wmt-missing"></p>
 ${btn('steady', t('선택한 걷기의 종료 6초 전으로 이동', 'Seek to six seconds before this walk ends'), t('걷는 중으로 · −6s', 'During walk · −6s'))}
 </section>`;
  }
  function chart(el, p, t) {
    const top = Math.ceil(Math.max(100, ...p.high, ...p.values) / 25) * 25;
    const x = (phase) => 4 + 3 * phase,
      y = (value) => 97 - (89 * value) / top;
    const points = (arr) =>
      Array.from({ length: 101 }, (_, a) => x(a) + ',' + y(S.GaitRig.at(arr, a)).toFixed(2));
    const fill = points(p.high).concat(points(p.low).reverse()).join('L');
    const axis = p.bands
      .map(
        ([a, b]) =>
          `<rect x="${x(a)}" y="4" width="${3 * (b - a)}" height="93" fill="#25485f" opacity=".6"/>`,
      )
      .join('');
    el.innerHTML = `<svg viewBox="0 0 308 118" role="img" aria-label="${t('근전도 중앙값과 중간 50% 범위', 'EMG median and interquartile range')}">
  ${axis}
  <path d="M4 97H304 M4 ${y(100)}H304" stroke="#6587a6" stroke-opacity=".54" stroke-dasharray="4 3"/>
  <path d="M${fill}Z" fill="#52dbce" fill-opacity=".25"/>
  <path d="M${points(p.values).join('L')}" fill="none" stroke="#6df7da" stroke-width="2.2" stroke-linejoin="round"/>
  <g font-size="11" fill="#acc4d7"><text x="4" y="113">0%</text><text x="154" text-anchor="middle" y="113">50%</text><text x="304" text-anchor="end" y="113">100%</text>
   <text x="7" y="${Math.max(12, y(100) - 3)}" paint-order="stroke" stroke="#122434" stroke-width="3">100</text>
  </g>
  <path data-cursor d="M0 4V97" stroke="#efffff" stroke-width="1.3"/>
  <circle r="4.5" fill="#ffca7a" stroke="#091726" stroke-width="1.8"/>
 </svg>`;
    const cursor = el.querySelector('[data-cursor]'),
      dot = el.querySelector('circle');
    return (r) => {
      const a = x(r.phase).toFixed(2);
      cursor.setAttribute('transform', 'translate(' + a + ' 0)');
      dot.setAttribute('cx', a);
      dot.setAttribute('cy', y(r.value).toFixed(2));
    };
  }
  function create(host, t) {
    const at = (id) => host.querySelector('#wmt-' + id);
    const ctl = (id) => host.querySelector('[data-w="mv-' + id + '"]');
    const ui = (id) => host.querySelector('#wmv-' + id);
    const el = host.querySelector('#w-move');
    const put = (node, text) => {
      if (node.textContent !== text) node.textContent = text;
    };
    const label = (id, value) => put(at(id), value);
    const name = (p) => t(p.ko, p.name);
    let selected = null,
      isolated = true,
      p = null,
      metric = null,
      joint = null,
      cursor = null,
      signature = null;
    function set(key, solo = true) {
      selected = F.site(key);
      p = metric = joint = cursor = signature = null;
      isolated = solo;
      el.dataset.following = String(!!selected);
      at('tools').hidden = !selected;
      if (at('card')) at('card').hidden = !selected;
      if (!selected) return;
      const chooser = ui('site');
      if (!chooser.options.length) {
        for (const part of S.GaitRig.channels(S.GaitRig.sites)) chooser.add(new Option(name(part), part.key));
      }
      chooser.value = selected.key;
      ctl('isolate').setAttribute('aria-pressed', String(isolated));
    }
    const only = (layer) => !!selected && isolated && layer === 'muscle';
    function setup(row) {
      p = row.channels.length ? F.profile(row.item.group, selected) : null;
      label('name', name(selected.part));
      label('source', p ? p.speed + ' km/h · n=' + p.n : '');
      at('data').hidden = !p;
      at('missing').hidden = !!p;
      if (!p) {
        const reason = row.transition
          ? t('전환 동작에는 기준 근전도가 없습니다.', 'No EMG was recorded for this transition.')
          : row.channels.length
            ? t(
                '이 보행 자료에는 선택한 부위가 없습니다. 다른 부위의 파형을 복사하지 않습니다.',
                'This site was not recorded at this pace. No signal has been copied from another muscle.',
              )
            : t('이 구간에는 기준 근전도가 없습니다.', 'No reference EMG is available for this interval.');
        label('missing', reason);
        cursor = null;
        return;
      }
      label(
        'note',
        (p.walkway
          ? p.group.condition === 'C3'
            ? t('박자 보행 · 오른쪽. ', 'Paced walkway · right. ')
            : t('지면 보행 · 오른쪽. ', 'Overground · right. ')
          : t('트레드밀 · 양쪽. ', 'Treadmill · bilateral. ')) +
          t(
            '오른발에서 시작하는 한 주기입니다. 각 부위 전압의 95백분위수가 100%입니다. 근력이나 개인 측정값은 알 수 없습니다.',
            'One stride from right contact. Each site’s 95th percentile voltage is 100%. This cannot tell us personal muscle force.',
          ),
      );
      label('shift', t('최대 시점 차이 ', 'Peak timing shift ') + p.sensitivity + t('%p', ' pp'));
      at('shift').dataset.uncertain = String(p.sensitivity > 5);
      label(
        'window',
        (p.walkway
          ? t(
              '평균 절대 전압 계산 구간을 50ms에서 약 25ms와 100ms로 바꿨을 때 ',
              'With a 25 or 100 ms window instead of 50 ms, ',
            )
          : t('전압 기록 시각을 앞뒤로 31.15ms 옮겼을 때 ', 'With a timing shift of ±31.15 ms, ')) +
          t(
            '최대 지점이 주기에서 가장 많이 이동한 폭입니다. 위치가 불확실할 수 있습니다.',
            'this is the largest displacement of the peak in percentage points of a stride.',
          ),
      );
      cursor = chart(at('curve'), p, t);
    }
    function update(row, layer, range) {
      const toggle = ctl('follow');
      if (toggle) toggle.hidden = !!selected || layer !== 'muscle';
      if (!selected) return;
      ctl('isolate').hidden = layer !== 'muscle';
      ctl('steady').hidden =
        range.bout?.kind !== 'walk' || row.channels.length > 0 || range.zero - 6 < range.from;
      const sig = [row.transition, row.item?.group.speed, row.channels.length, row.bout?.kind].join('/');
      if (sig !== signature) {
        signature = sig;
        setup(row);
      }
      joint = F.knee(row.pose, selected.side);
      metric = F.reading(p, row.phase);
      put(ui('knee'), joint.degrees == null ? '—' : joint.degrees.toFixed(1) + '°');
      const foot = selected.side ? t('왼발', 'Left') : t('오른발', 'Right');
      label(
        'contact',
        joint.stance === null
          ? t('기준 자세', 'At rest')
          : foot + ' · ' + (joint.stance ? t('착지', 'Stance') : t('공중', 'Swing')),
      );
      put(ui('amplitude'), metric ? metric.value.toFixed(1) + '%' : '—');
      label('voltage', metric ? metric.microvolts.toFixed(1) + ' µV' : t('자료 없음', 'No data'));
      if (!metric) return;
      cursor(metric);
      label('value', metric.value.toFixed(1) + '%');
      label(
        'band',
        t('중간 50% ', 'Middle 50% ') + metric.low.toFixed(1) + '–' + metric.high.toFixed(1) + '%',
      );
      const progress = Math.min(99.9, row.phase).toFixed(1) + '%';
      label('phase', t('주기 ', 'Phase ') + progress);
      ui('stride').value = String(Math.min(99.9, row.phase));
      ui('stride').setAttribute('aria-valuetext', progress + ' · ' + metric.value.toFixed(1) + '%');
      put(ctl('peak'), t('최대 시점 ', 'Peak at ') + metric.peak.toFixed(0) + '% ↗');
    }
    function seek(session, row, range, value) {
      return metric ? F.timeAt(session, row, range, value === 'peak' ? metric.peak : value) : null;
    }
    const center = (pose) => (selected ? S.ReachRig.anchor(selected.part, pose) : null);
    function info() {
      if (!selected) return null;
      return {
        key: selected.key,
        id: selected.part.id,
        isolated,
        knee: joint?.degrees ?? null,
        stance: joint?.stance ?? null,
        emg: metric ? { ...metric } : null,
      };
    }
    return {
      set,
      update,
      seek,
      center,
      info,
      selected: () => selected,
      points: (pose) => [center(pose), joint.point],
      toggle() {
        isolated = !isolated;
        ctl('isolate').setAttribute('aria-pressed', String(isolated));
      },
      only,
    };
  }
  S.MuscleFollowView = Object.freeze({ overlay, board, create });
})(globalThis.HWMStudio);
