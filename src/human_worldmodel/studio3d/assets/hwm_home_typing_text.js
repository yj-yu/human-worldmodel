/* A short, deliberately supplied phrase, not a stream of keyboard events.
 * Decompose modern Hangul into two-set key positions, preserving the
 * intermediate syllable shown after each printable stroke. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    K = S.HomeTyping;
  const initials = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const vowels = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  const finals = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
  const consonants = 'ㄱㄲㄳㄴㄵㄶㄷㄸㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅃㅄㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const base =
    'r R rt s sw sg e E f fr fa fq ft fx fv fg a q Q qt t T d w W c z x v g k o i O j p u P h hk ho hl y n nj np nl b m ml l'.split(
      ' ',
    );
  const jamo = consonants + vowels;
  const code = (c) => base[jamo.indexOf(c)];
  const syllable = (l, v, t = 0) => String.fromCharCode(0xac00 + (l * 21 + v) * 28 + t);
  const isSyllable = (n) => n >= 0 && n < 11172;
  const special = { '?': '/', '!': '1', ':': ';' };
  // If the previous syllable can still take a final, the initial of the
  // next syllable appears there until the vowel pulls it forward.
  function carry(prefix, initial) {
    const prev = prefix.at(-1);
    const n = (prev?.charCodeAt(0) ?? 0) - 0xac00;
    if (!isSyllable(n)) return prefix + initial;
    const tail = n % 28;
    const combined = (tail ? code(finals[tail]) : '') + code(initial);
    const slot = finals.indexOf(jamo[base.indexOf(combined)]);
    if (slot <= 0) return prefix + initial;
    return prefix.slice(0, -1) + String.fromCharCode(0xac00 + n - tail + slot);
  }
  function schedule(raw, pace = 'usual') {
    if (typeof raw !== 'string' || raw.length > 128) throw new RangeError('homeTyping');
    const phrase = raw.normalize('NFC');
    if (phrase.length > 32 || !phrase.trim()) throw new RangeError('homeTyping');
    let prefix = '',
      text = '';
    const flags = [],
      frames = [''];
    function add(key, frame, force = false) {
      text += key.toLowerCase();
      frames.push(frame);
      flags.push(force || key !== key.toLowerCase());
    }
    for (const ch of phrase) {
      const n = ch.charCodeAt(0) - 0xac00;
      if (isSyllable(n)) {
        const l = Math.floor(n / 588),
          v = Math.floor(n / 28) % 21,
          t = n % 28;
        const initial = initials[l];
        add(code(initial), carry(prefix, initial));
        const middle = code(vowels[v]);
        if (middle.length === 2)
          add(middle[0], prefix + syllable(l, vowels.indexOf(jamo[base.indexOf(middle[0])])));
        add(middle.at(-1), prefix + syllable(l, v));
        if (t) {
          const ending = code(finals[t]);
          if (ending.length === 2)
            add(ending[0], prefix + syllable(l, v, finals.indexOf(jamo[base.indexOf(ending[0])])));
          add(ending.at(-1), prefix + ch);
        }
      } else if (jamo.includes(ch)) {
        const part = code(ch);
        if (part.length === 2) add(part[0], prefix + jamo[base.indexOf(part[0])]);
        add(part.at(-1), prefix + ch);
      } else if (/^[a-zA-Z0-9,./; ]$/.test(ch)) add(ch, prefix + ch);
      else if (Object.hasOwn(special, ch)) add(special[ch], prefix + ch, true);
      else throw new RangeError('homeTyping');
      prefix += ch;
    }
    return { ...K.schedule(text, pace, flags), frames, phrase, hangul: /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(phrase) };
  }
  // Preserve a point in a stroke when changing pace, even when rollover
  // starts or stops. Time carrying the old prefix stays in that interval.
  function retime(from, to, ms) {
    const i = from.strokes.findIndex((s) => s.down > ms);
    function span(clip) {
      const next = i < 0 ? clip.strokes.length : i;
      const start = clip.strokes[next - 1]?.down ?? 0;
      const end = clip.strokes[next]?.down ?? clip.ms;
      const release = Math.min(end, clip.strokes[next - 1]?.up ?? end);
      return [start, release, end];
    }
    const [a, b, c] = span(from),
      [d, e, f] = span(to);
    if (ms >= c) return f;
    if (ms <= a) return d;
    if (ms < b) return Math.min(f - 0.00001, d + ((ms - a) / (b - a)) * (e - d));
    return Math.min(f - 0.00001, e + ((ms - b) / (c - b)) * (f - e));
  }
  const snap = (s) => s.down + 32;
  function csv(clip) {
    let previous;
    const rows = [
      'simulated_event,printable_ordinal,key,side,digit,down_ms,up_ms,hold_ms,since_previous_down_ms,rollover_ms,key_travel_mm,target_x_mm,target_z_mm,pace',
    ];
    const digits = ['', 'thumb', 'index', 'middle', 'ring', 'little'];
    const round = (x) => +x.toFixed(4);
    for (const [i, s] of clip.events.entries()) {
      const key = s.modifier
        ? 'Shift'
        : s.key.ch === ' '
          ? 'Space'
          : s.key.ch === ','
            ? 'Comma'
            : s.key.label;
      rows.push(
        [
          i + 1,
          s.ordinal + 1,
          key,
          s.finger > 0 ? 'R' : 'L',
          digits[Math.abs(s.finger)],
          round(s.down),
          round(s.up),
          round(s.up - s.down),
          previous ? round(s.down - previous.down) : '',
          previous ? round(Math.max(0, Math.min(previous.up, s.up) - s.down)) : 0,
          K.travel,
          round(s.x),
          round(s.z),
          clip.pace,
        ].join(','),
      );
      previous = s;
    }
    return new Blob([rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  S.HomeTypingText = Object.freeze({
    schedule,
    retime,
    snap,
    csv,
    legend: (ch) => jamo[base.indexOf(ch)] || '',
  });
})(globalThis);
