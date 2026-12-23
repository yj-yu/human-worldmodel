/* Two independent positions are exposed during one bed visit. The main
 * slider is in world seconds. The short film slider seeks the pose even
 * when a whole hour fits in a few pixels. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const labels = {
    walk: ['침대 옆 걷기', 'Walking'],
    turn: ['방향 전환', 'Turning'],
    lower: ['걸터앉기', 'Sit down'],
    slip: ['신발 벗기', 'Shoes off'],
    lie: ['눕기', 'Lie down'],
    cover: ['이불 덮기', 'Covers'],
    rest: ['수면', 'Sleep'],
    open: ['이불 걷기', 'Uncover'],
    sit: ['일어나 앉기', 'Sit up'],
    dress: ['신발 신기', 'Shoes on'],
    rise: ['일어서기', 'Stand up'],
  };
  const cues = ['lower', 'slip', 'lie', 'cover', 'rest', 'sit', 'rise'];
  function markup(t, btn) {
    return `<div id="hm-bed-motion" hidden>
       <div class="hm-bed-stops">${cues.map((k) => btn('move-' + k, t(...labels[k]), '', '', 'id="hm-move-' + k + '" aria-pressed="false"')).join('')}
         ${btn('move-speed', t('침대 동작 재생 속도', 'Bed playback speed'), '1×', '', 'id="hm-move-speed"')}
       </div>
       <label for="hm-bed-phase">${t('동작', 'Motion')}</label>
       <input type="range" id="hm-bed-phase" min="0" max="10000" step="1" value="0" aria-label="${t('침대 동작 탐색', 'Seek bed motion')}"/>
       <output for="hm-bed-phase" id="hm-bed-film"></output>
      </div>`;
  }
  function start($, t, sleep) {
    $('bed-motion').hidden = false;
    $('move-slip').hidden = sleep;
    for (const id of ['lie', 'cover', 'sit']) $('move-' + id).hidden = !sleep;
    $('move-rise').hidden = sleep;
    const label = sleep ? t(...labels.rest) : t('휴식', 'Rest');
    const rest = $('move-rest');
    rest.textContent = label;
    rest.title = label;
    rest.setAttribute('aria-label', label);
  }
  function update($, t, phase, { times, rate }) {
    const { stage, u } = S.HomeBed.progress(times, phase);
    const film = $('bed-phase');
    const title = stage === 'rest' ? $('move-rest').textContent : t(...labels[stage]);
    const rotation = ['lie', 'sit'].includes(stage)
      ? ' · ' + t('허리 회전 ', 'Waist rotation ') + Math.round(100 * S.HomeBed.amount(stage, u)) + '%'
      : '';
    const text = title + rotation;
    const speed = $('move-speed');
    if (speed.textContent !== rate + '×') {
      speed.textContent = rate + '×';
      speed.setAttribute('aria-label', t('침대 동작 재생 속도 ', 'Bed playback speed ') + speed.textContent);
    }
    if ($('going').textContent !== text) $('going').textContent = text;
    if (film.dataset.stage !== stage) {
      film.dataset.stage = stage;
      for (const id of cues) $('move-' + id).setAttribute('aria-pressed', String(id === stage));
    }
    const at = (phase * times.length).toFixed(2) + t('초', ' s');
    $('bed-film').textContent = at;
    film.value = String(Math.round(phase * 10000));
    film.setAttribute('aria-valuetext', text + ' · ' + at);
  }
  S.HomeBedView = Object.freeze({ markup, start, update });
})(globalThis);
