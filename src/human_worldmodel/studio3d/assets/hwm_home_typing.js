/* Compact staggered desk keyboard. Simulated strokes only. Times are
 * milliseconds in a short visual sample, distances are mm in the
 * seated actor frame (+x right, -z toward the screen). */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const pitch = 19.05,
    center = pitch * 0.75,
    front = -312,
    top = 798,
    travel = 3;
  const keys = [],
    lookup = new Map();
  const letter = (ch, finger, label = ch.toUpperCase(), size = 1) => ({ ch, finger, label, size });
  const mod = (label, size) => letter('', 0, label, size);
  const row = (i, list) => {
    let left = center - 7.5 * pitch;
    for (const item of list) {
      const { size, ch } = item,
        width = pitch * size;
      const key = {
        ...item,
        row: i,
        index: keys.length,
        x: left + width / 2,
        z: front - (4 - i) * pitch,
        width: width - 1.4,
      };
      keys.push(key);
      if (ch) lookup.set(ch, key);
      left += width;
    }
  };
  const letters = (text, codes) => Array.from(text, (ch, i) => letter(ch, codes[i]));
  const fingers = [-5, -4, -3, -2, -2, 2, 2, 3, 4, 5];
  row(0, [mod('~', 1), ...letters('1234567890', fingers), mod('−', 1), mod('+', 1), mod('⌫', 2)]);
  row(1, [mod('Tab', 1.5), ...letters('qwertyuiop', fingers), mod('[', 1), mod(']', 1), mod('|', 1.5)]);
  row(2, [mod('Caps', 1.75), ...letters('asdfghjkl;', fingers), mod("'", 1), mod('Enter', 2.25)]);
  row(3, [mod('Shift', 2.25), ...letters('zxcvbnm,./', fingers), mod('Shift', 2.75)]);
  row(4, [
    mod('Ctrl', 1.25),
    mod('Fn', 1.25),
    mod('Alt', 1.25),
    letter(' ', 1, '', 6.25),
    mod('Alt', 1.25),
    mod('◆', 1.25),
    mod('Fn', 1.25),
    mod('Ctrl', 1.25),
  ]);
  // Aggregate IKI and key-down duration from Table 3 of Dhakal et al.
  // (CHI 2018). Relative weights refer to common letter pairs. The exact
  // spacing, handedness and within-hand reach constraints are synthetic.
  const speeds = {
    slow: [481.03, 128.99, 385.18, 379.81, 408.77, 230.76],
    usual: [238.66, 116.25, 215.23, 203.6, 198.26, 176.36],
    fast: [121.7, 104.49, 124.37, 117.24, 108.62, 144.79],
  };
  const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
  function smooth(t) {
    const u = clamp(t);
    return u * u * u * (10 + u * (-15 + u * 6));
  }
  function target(key, finger) {
    const side = Math.sign(finger),
      slot = Math.abs(finger) - 1;
    if (!slot) return [17 * side, front];
    return [key.x + ({ b: -3.7, 6: 3.1, y: 3.8 }[key.ch] || 0), key.z + (key.ch === 'b' ? 4.0 : 0)];
  }
  function shift(key, finger) {
    if (Math.abs(finger) === 1) return [0, 0];
    const s = Math.sign(finger),
      slot = Math.abs(finger) - 1;
    const x = key.x - s * ((slot + 0.5) * pitch + (slot - 1) * 1.5);
    const z = key.z - front + 2 * pitch;
    return [
      s * clamp(s * x, slot === 1 ? -10 : -17.4, 16),
      Math.min(0, z + (slot === 4 ? 1 : 4)) + Math.max(0, z * 0.6),
    ];
  }
  const modifiers = keys.filter((k) => k.label === 'Shift');
  function reachTime(previous, finger, x, z, move) {
    if (!previous) return 0;
    const delta = Math.hypot(move[0] - previous.move[0], move[1] - previous.move[1]);
    const reach = previous.finger === finger ? Math.hypot(x - previous.x, z - previous.z) : 0;
    return previous.up + Math.max(52 + 1.81 * delta, 54 + 1.69 * reach);
  }
  function schedule(text, pace = 'usual', shifted = []) {
    const profile = speeds[pace];
    if (
      !Object.hasOwn(speeds, pace) ||
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 64 ||
      [...text].some((ch) => !lookup.has(ch))
    )
      throw new RangeError('homeTyping');
    const strokes = [],
      events = [],
      hands = [[], []];
    const [mean, hold, left, right, alternate, repeat] = profile;
    let last;
    for (const ch of text) {
      const key = lookup.get(ch);
      const finger = ch === ' ' ? (last?.key === key ? last.finger : last?.finger > 0 ? -1 : 1) : key.finger;
      const hand = hands[Number(finger > 0)];
      const previous = hand.at(-1);
      const [x, z] = target(key, finger);
      const move = shift(key, finger);
      let down = 250;
      if (last) {
        const ref =
          last.key === key ? repeat : last.finger * finger < 0 ? alternate : finger < 0 ? left : right;
        // Preserve pair differences without treating common bigrams as a
        // population mean. A word boundary leaves room to read the display.
        const cadence = 1 + 0.17 * Math.sin((strokes.length + 0.55) * 2.34);
        down =
          last.down +
          cadence * (ch === ' ' || last.key.ch === ' ' ? mean * 1.16 : ref + (mean - alternate) * 0.61);
      }
      down = Math.max(down, reachTime(previous, finger, x, z, move));
      const duration = hold * (ch === ' ' ? 1.06 : 1);
      const ordinal = strokes.length;
      if (shifted[ordinal]) {
        // The other little finger closes Shift before the writing hand.
        // Each hand releases independently before preparing its next key.
        if (ch === ' ') throw new RangeError('homeTyping');
        const side = -Math.sign(finger),
          aux = Number(side > 0);
        const shiftKey = modifiers[aux];
        const xm = side > 0 ? 117 : -103,
          zm = shiftKey.z,
          fm = 5 * side;
        const mm = shift(shiftKey, fm);
        down = Math.max(down, reachTime(hands[aux].at(-1), fm, xm, zm, mm) + 48);
        const chord = {
          key: shiftKey,
          finger: fm,
          down: down - 48,
          up: down + duration + 24,
          x: xm,
          z: zm,
          move: mm,
          ordinal,
          modifier: true,
        };
        hands[aux].push(chord);
        events.push(chord);
      }
      last = { key, finger, down, up: down + duration, x, z, move, ordinal };
      events.push(last);
      strokes.push(last);
      hand.push(last);
    }
    return { text, pace, strokes, events, hands, ms: Math.max(...events.map((s) => s.up)) + 280 };
  }
  function note(data, at) {
    const pulse = Math.round(data.hr[at]);
    const sugar = Math.round(data.glucose[at]);
    return schedule('pulse ' + pulse + ' glucose ' + sugar);
  }
  // A press crosses the switch at down/up. The cap bottoms out after
  // the switch closes, and accelerates back with the lifting fingertip.
  function weight(stroke, ms) {
    const { down, up } = stroke;
    const approach = smooth((ms - down + 106) / 94) * smooth((up + 106 - ms) / 94);
    const press = smooth((ms - down + 13) / 26) * smooth((up + 13 - ms) / 26);
    return { approach, press };
  }
  function state(clip, phase) {
    const ms = clamp(phase) * clip.ms;
    const count = clip.strokes.filter((s) => s.down <= ms).length;
    const held = clip.events.filter((s) => s.down <= ms && s.up > ms);
    const moving = [];
    for (const key of clip.events) {
      const w = weight(key, ms);
      if (w.press) moving.push({ ...key, ...w });
    }
    const next = clip.strokes[count],
      last = clip.strokes[count - 1];
    return {
      clip,
      ms,
      count,
      held,
      moving,
      typed: clip.frames?.[count] ?? clip.text.slice(0, count),
      next,
      last,
    };
  }
  function hits(clip, from, to) {
    return clip.events.filter((s) => s.down > clip.ms * from && s.down <= clip.ms * to);
  }
  // Shape the transition from one held chord to another. A long rest
  // releases the hand back to the home row. During a short gap the next
  // target is approached as the earlier finger lifts, not after a reset.
  function anchors(list, t) {
    let before = null,
      after = null;
    for (const s of list) {
      if (t < s.down - 13) {
        after = s;
        break;
      }
      if (t <= s.up + 13) return [[s, 1]];
      before = s;
    }
    const a = before ? before.up + 13 : -Infinity,
      b = after ? after.down - 13 : Infinity;
    const duration = 244;
    if (b - a <= duration * 1.6) {
      const q = smooth((t - a) / (b - a));
      return [
        [before, 1 - q],
        [after, q],
      ];
    }
    if (t - a < duration * 0.65) return [[before, 1 - smooth((t - a) / (duration * 0.65))]];
    if (b - t < duration) return [[after, smooth(1 - (b - t) / duration)]];
    return [];
  }
  const phalanges = [
    [33, 26, 19],
    [39, 23, 16],
    [43, 26, 17],
    [40, 24, 16],
    [33, 20, 14],
  ];
  const pad = [9.1, 7.8, 8.2, 7.75, 6.65];
  // Three rigid segments. Couple the last two flexions to close the chain,
  // then rotate the solved arc into the plane through the target pad.
  function arc(base, tip, slot, up) {
    const { sub, add, unit, scale } = S.HomeMesh;
    const [a, b, c] = phalanges[slot],
      ratio = slot ? 0.68 : 0.6;
    const delta = sub(tip, base),
      distance = Math.hypot(...delta);
    const axis = unit(delta);
    const projection = axis.reduce((v, k, i) => v + k * up[i], 0);
    const normal = unit(sub(up, scale(axis, projection)));
    let low = 0,
      high = 1.98,
      alpha = 0,
      gamma = 0;
    for (let i = 0; i < 24; i++) {
      gamma = (low + high) / 2;
      const x = a + b * Math.cos(gamma) + c * Math.cos(gamma * (1 + ratio));
      const y = b * Math.sin(gamma) + c * Math.sin(gamma * (1 + ratio));
      if (x * x + y * y > distance * distance) low = gamma;
      else high = gamma;
      alpha = Math.atan2(y, x);
    }
    function advance(p, length, angle) {
      return add(p, add(scale(axis, length * Math.cos(angle)), scale(normal, length * Math.sin(angle))));
    }
    const pip = advance(base, a, alpha),
      dip = advance(pip, b, alpha - gamma);
    return { points: [base, pip, dip, tip], gap: a + b + c - distance, flexion: gamma };
  }
  function hand(state, side) {
    const weights = anchors(state.clip.hands[Number(side > 0)], state.ms);
    let sx = 0,
      sz = 0;
    for (const [s, q] of weights) {
      sx += q * s.move[0];
      sz += q * s.move[1];
    }
    const wrist = [side * 86 + sx, 833, -205 + sz];
    const digits = [];
    for (let slot = 0; slot <= 4; slot++) {
      const finger = (slot + 1) * side;
      const r = pad[slot];
      let approach = 0,
        press = 0,
        lift = 0;
      const neutral = slot
        ? [side * ((slot + 0.5) * pitch + (slot - 1) * 1.5) + sx, front - 2 * pitch + sz]
        : [side * 26 + sx * 0.18, -295 + sz * 0.63];
      let [x, z] = neutral;
      for (const [s, q] of weights) {
        if (s.finger !== finger) continue;
        const w = weight(s, state.ms);
        x +=
          q *
          (s.x -
            (slot
              ? side * ((slot + 0.5) * pitch + (slot - 1) * 1.5) + s.move[0]
              : side * 26 + s.move[0] * 0.18));
        z += q * (s.z - (slot ? front - 2 * pitch + s.move[1] : -295 + s.move[1] * 0.63));
        approach += q * w.approach;
        press += q * w.press;
        lift += Math.sin(Math.PI * q) * (slot ? 4 : 1);
      }
      const base = slot
        ? [
            side * [0, 32, 53, 74, 94][slot] + sx,
            [0, 841, 843, 840, 835][slot],
            [0, -292, -283, -290, -295][slot] + sz,
          ]
        : [side * 53 + sx * 0.68, 819, -248 + sz * 0.82];
      const hover = [7, 10, 11, 11, 10][slot];
      const tip = [x, top + r + (1 - approach) * hover + lift - press * (travel + 0.4), z];
      const v = arc(base, tip, slot, slot ? [0, 1, 0] : [-side, 0.47, 0.24]);
      digits.push({ ...v, finger, r, press, approach });
    }
    return { wrist, sx, sz, digits, side };
  }
  function pose(clip, phase) {
    const p = state(clip, phase);
    return { ...p, hands: [hand(p, -1), hand(p, 1)] };
  }
  S.HomeTyping = Object.freeze({
    pitch,
    center,
    front,
    top,
    travel,
    keys,
    speeds,
    phalanges,
    schedule,
    note,
    state,
    pose,
    hits,
  });
})(globalThis);
