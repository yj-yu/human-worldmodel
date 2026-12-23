/* Explore one short typing sample. This cursor owns neither the house
 * clock nor the action controller. Editing the note is local to this view. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    K = S.HomeTyping,
    T = S.HomeTypingText;
  function markup(t, btn) {
    const b = (id, label, body = label, attrs = '') => btn('key-' + id, label, body, '', attrs);
    const label = t('한 키씩', 'Keystrokes');
    const icon = (name) => S.WorldView.icon(name, 15);
    return `<section id="hm-keys" hidden aria-label="${label}">
   <header>
    <strong>${label}</strong><span id="hm-key-count"></span>
    <select id="hm-key-pace" aria-label="${t('캐릭터의 입력 속도', 'Character typing pace')}">
      <option value="slow">${t('천천히', 'Slow')}</option>
      <option value="usual" selected>${t('보통', 'Usual')}</option>
      <option value="fast">${t('빠르게', 'Fast')}</option>
    </select>
    ${b('edit', t('직접 문장 쓰기', 'Edit sample phrase'), t('문장', 'Edit'), 'aria-controls="hm-key-editor" aria-expanded="false"')}
    ${b('csv', t('모의 키 입력 저장', 'Save simulated keystrokes'), 'CSV')}
    ${b('close', t('멈춘 활동으로 돌아가기', 'Back to paused activity'), icon('close'))}
   </header>
   <form id="hm-key-editor" hidden>
     <label for="hm-key-input">${t('두벌식 · 한영 자동 전환 · 숫자와 공백', 'Two-set Korean · automatic language switch · digits and spaces')} , . / ; : ! ?</label>
     <input id="hm-key-input" maxlength="32" autocorrect="off" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="${t('물 250mL 마시기', 'Drink 250 mL water')}" aria-label="${t('캐릭터가 입력할 문장', 'Phrase to simulate')}"/>
     <small id="hm-key-error" role="status"></small>
     <div>
       ${b('clear', t('몸 상태 메모로 돌아가기', 'Restore body note'), t('몸 상태', 'Vitals'))}
       ${b('send', t('집의 입력칸에 복사만 하기', 'Copy to the home prompt without running'), t('다음 행동에 복사', 'Copy to prompt'))}
       <button type="submit">${t('입력해 보기', 'Try phrase')}</button>
     </div>
   </form>
   <div id="hm-key-reading">
    <div class="hm-key-note"><span id="hm-key-typed"></span><small id="hm-key-time"></small></div>
    <div id="hm-key-map" hidden><svg viewBox="0 0 600 200" aria-hidden="true"></svg></div>
    <div class="hm-key-label">
      <b id="hm-key-chord"></b><span id="hm-key-which"></span>
      <span id="hm-key-depth"></span>
    </div>
    <div class="hm-key-timing"><span id="hm-key-interval"></span><span id="hm-key-hold"></span><span id="hm-key-overlap"></span></div>
    <div id="hm-key-track">
      <div><b>${t('왼', 'L')}</b><b>${t('오', 'R')}</b></div>
      <svg id="hm-key-ribbon" viewBox="0 0 640 38" preserveAspectRatio="none" aria-hidden="true"></svg>
      <input type="range" min="0" step="1" value="0" id="hm-key-scrub" aria-label="${t('모의 키 입력 시간', 'Simulated typing time')}"/>
    </div>
    <div class="hm-key-tools">
       ${b('play', t('느리게 재생', 'Slow playback'), icon('play'))}
       ${b('prev', t('이전 키', 'Previous key'), '‹')}
       ${b('next', t('다음 키', 'Next key'), '›')}
       <small id="hm-key-status" role="status">${t('생활 정지', 'Day paused')}</small>
       ${b('angle', t('키보드 시점 바꾸기', 'Switch keyboard view'), t('옆에서', 'Side'))}
    </div>
   </div>
 </section>`;
  }
  function entry(t, btn) {
    return btn(
      'key-open',
      t('한 키씩 보기 (T)', 'Inspect keystrokes (T)'),
      t('한 키씩', 'Keys'),
      '',
      'hidden aria-controls="hm-keys"',
    );
  }
  function create({ scope, t, signal, save, redraw, begin, restore, angle, sound }) {
    const elements = new Map();
    const $ = (id) => {
      if (!elements.has(id)) elements.set(id, scope.querySelector('#hm-key-' + id));
      return elements.get(id);
    };
    const button = (id) => scope.querySelector('[data-hm="key-' + id + '"]');
    const panel = scope.querySelector('#hm-keys'),
      slider = $('scrub'),
      pace = $('pace');
    const on = (el, event, handler) => el.addEventListener(event, handler, { signal });
    const digits = [
      t('엄지', 'thumb'),
      t('검지', 'index'),
      t('중지', 'middle'),
      t('약지', 'ring'),
      t('새끼손가락', 'little'),
    ];
    const name = (s) => (s.key.ch === ' ' ? t('공백', 'Space') : s.key.label);
    const ms = (n) => Math.round(n) + ' ms';
    const side = (s) => (s.finger < 0 ? t('왼손 ', 'L ') : t('오른손 ', 'R '));
    const hand = (s) => side(s) + digits[Math.abs(s.finger) - 1];
    let clip = null,
      original = null,
      reading = null,
      running = false,
      flat = false,
      orientation = 0;
    const active = () => !!clip;
    // All geometry is generated from the fixed layout. The supplied phrase only
    // reaches textContent, an input value or the 3D monitor's canvas.
    function layout() {
      const parts = [];
      if (!flat) return;
      for (const k of K.keys) {
        const x = 300 + ((k.x - K.center) * 40) / K.pitch,
          y = 20 + 40 * k.row;
        const label = k.label;
        const ko = clip.hangul && T.legend(k.ch);
        parts.push(`<g data-cap="${k.index}" transform="translate(${x} ${y})">
        <rect x="${1.5 - k.size * 20}" y="-18.5" width="${k.size * 40 - 3}" height="37" rx="5"/>
        <text x="${ko ? -7 : 0}" y="${ko ? -3 : 5}" font-size="${label.length > 1 ? 12 : 15}">${label}</text>
        ${ko ? `<text x="7" y="11" font-size="14">${ko}</text>` : ''}
      </g>`);
      }
      $('map').firstElementChild.innerHTML = parts.join('');
    }
    function chart() {
      const x = (ms) => (640 * ms) / clip.ms;
      const parts = [];
      for (const s of clip.events) {
        const row = s.finger > 0 ? 21 : 2;
        parts.push(
          `<rect x="${x(s.down)}" y="${row + (s.modifier ? 5 : 0)}" rx="2.2" width="${x(s.up - s.down)}" height="${s.modifier ? 6 : 15}" fill="${row === 2 ? '#87e3ce' : '#ffca85'}"/>`,
        );
      }
      $('ribbon').innerHTML = parts.join('');
      layout();
      slider.max = String(Math.ceil(clip.ms));
    }
    function animate(value) {
      running = value;
      const play = button('play'),
        label = value ? t('일시 정지', 'Pause') : t('4배 느리게 재생', 'Play at quarter speed');
      play.setAttribute('aria-pressed', String(value));
      play.setAttribute('aria-label', label);
      play.title = label;
      play.innerHTML = S.WorldView.icon(value ? 'pause' : 'play', 14) + ' ¼×';
    }
    function set(time) {
      reading = K.state(clip, time / clip.ms);
      const { ms: point, held, typed, count, next } = reading;
      const key = clip.events.findLast((s) => s.down <= point) ?? clip.events[0];
      const before = clip.events[clip.events.indexOf(key) - 1];
      const chord = held.map(name).join(' + ');
      const who = held.length
        ? held.map(hand).join(' · ')
        : next
          ? t('다음 ', 'Next ') + name(next)
          : t('완료', 'Done');
      const depth = Math.max(0, ...reading.moving.map((s) => s.press)) * K.travel;
      const down = before ? ms(key.down - before.down) : '—';
      const overlap = before ? Math.max(0, Math.min(before.up, key.up) - key.down) : 0;
      slider.value = String(point >= clip.ms ? Math.ceil(clip.ms) : Math.round(point));
      $('typed').textContent = typed;
      $('typed').scrollLeft = $('typed').scrollWidth;
      $('count').textContent = count + '/' + clip.strokes.length;
      $('time').textContent = (point / 1000).toFixed(2) + ' / ' + (clip.ms / 1000).toFixed(2) + ' s';
      $('chord').textContent = chord || '—';
      $('which').textContent = who;
      $('depth').textContent = depth.toFixed(1) + ' mm';
      $('interval').textContent = t('간격 ', 'Interval ') + down;
      $('hold').textContent = t('누름 ', 'Hold ') + ms(key.up - key.down);
      $('overlap').textContent = t('겹침 ', 'Overlap ') + ms(overlap);
      slider.setAttribute('aria-valuetext', [ms(point), chord, who, typed].join(' · '));
      button('prev').disabled = !count;
      button('next').disabled = point >= clip.ms;
      Object.assign(panel.dataset, {
        count,
        ms: point.toFixed(3),
        held: held.length,
        depth: depth.toFixed(3),
        pace: clip.pace,
      });
      if (flat) {
        for (const g of $('map').querySelectorAll('[data-on]')) g.removeAttribute('data-on');
        for (const s of held)
          $('map').querySelector('[data-cap="' + s.key.index + '"]').dataset.on = s.finger < 0 ? 'L' : 'R';
      }
    }
    function seek(time) {
      if (!clip) return;
      animate(false);
      set(time);
      redraw();
    }
    function view(i) {
      orientation = i;
      angle(i);
      button('angle').textContent = [t('옆에서', 'Side'), t('화면', 'Screen'), t('위에서', 'Top')][i];
      redraw();
    }
    function editor(show) {
      animate(false);
      $('editor').hidden = !show;
      $('reading').hidden = show;
      button('edit').setAttribute('aria-expanded', String(show));
      $('error').textContent = t(
        '32자 · Shift를 제외한 64타까지',
        '32 characters · 64 strokes excluding Shift',
      );
      if (show) {
        $('input').value = clip.phrase ?? clip.text;
        $('input').select();
      } else slider.focus({ preventScroll: true });
      redraw();
    }
    function load(phrase, at = 0) {
      const value = T.schedule(phrase, pace.value);
      $('status').textContent = t('생활 정지', 'Day paused');
      clip = value;
      chart();
      seek(at);
    }
    function start() {
      if (clip) return;
      const st = begin();
      if (!st) return;
      flat = st.flat;
      original = st.clip;
      scope.dataset.keystrokes = 'true';
      panel.hidden = false;
      button('angle').hidden = flat;
      $('map').hidden = !flat;
      pace.value = original.pace;
      const pos = K.state(original, st.fraction);
      load(original.text, T.snap(pos.last ?? pos.next));
      editor(false);
      if (!flat) view(0);
    }
    function reset(focus = false) {
      if (!clip) return;
      running = false;
      panel.hidden = true;
      delete scope.dataset.keystrokes;
      clip = original = reading = null;
      $('input').value = '';
      $('typed').textContent = '';
      $('map').firstElementChild.replaceChildren();
      slider.removeAttribute('aria-valuetext');
      $('ribbon').replaceChildren();
      restore();
      if (focus) button('open').focus({ preventScroll: true });
      redraw();
    }
    function advance(dt) {
      if (!running) return false;
      const old = reading.ms;
      set(old + Math.min(dt, 0.14) * 250);
      sound(clip, old / clip.ms, reading.ms / clip.ms);
      if (reading.ms >= clip.ms) animate(false);
      return running;
    }
    function toggle() {
      if (!clip || !$('editor').hidden) return;
      if (!running && reading.ms >= clip.ms) set(0);
      animate(!running);
      redraw();
    }
    function step(dir) {
      if (!clip) return;
      const i = reading.count + (dir > 0 ? 0 : -2);
      seek(i < 0 ? 0 : i >= clip.strokes.length ? clip.ms : T.snap(clip.strokes[i]));
    }
    function apply(send) {
      if (!clip) return;
      try {
        load($('input').value);
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        $('error').textContent = t(
          '한글·영문·숫자와 위 기호로 1~32자, 64타 이내로 써 주세요.',
          'Use Korean, English, digits or listed symbols in 1–32 characters, up to 64 strokes.',
        );
        return;
      }
      if (send) scope.querySelector('#hm-input').value = clip.phrase;
      editor(false);
      if (send) $('status').textContent = t('복사됨', 'Copied');
      else toggle();
    }
    on(button('open'), 'click', start);
    on(button('close'), 'click', () => reset(true));
    on(button('angle'), 'click', () => view((orientation + 1) % 3));
    on(button('edit'), 'click', () => editor($('editor').hidden));
    on(button('clear'), 'click', () => {
      load(original.text);
      editor(false);
    });
    on(button('send'), 'click', () => apply(true));
    on($('editor'), 'submit', (e) => {
      e.preventDefault();
      apply(false);
    });
    on(button('play'), 'click', toggle);
    on(button('prev'), 'click', () => step(-1));
    on(button('next'), 'click', () => step(1));
    on(button('csv'), 'click', () => {
      if (clip) save(T.csv(clip), 'simulated-keys.csv');
    });
    on(slider, 'input', () => seek(slider.valueAsNumber));
    on(pace, 'change', () => {
      if (!clip) return;
      const next = T.schedule(clip.phrase, pace.value),
        at = T.retime(clip, next, reading.ms);
      clip = next;
      chart();
      seek(at);
    });
    return {
      active,
      advance,
      start,
      reset,
      toggle,
      step,
      enable(value) {
        button('open').hidden = !value;
        if (!value) reset();
      },
      override() {
        return clip ? { typing: clip, phase: reading.ms / clip.ms } : null;
      },
    };
  }
  S.HomeKeys = Object.freeze({ markup, entry, create });
})(globalThis);
