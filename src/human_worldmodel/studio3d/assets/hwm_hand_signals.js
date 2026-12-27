/* CeTI-Age. Timed population summaries, independent of the metabolic clock.
 * Units are degrees and elapsed seconds. Data provenance and the held-out
 * prediction test are in tools/evidence/FINGER_GOAL.md.
 */
(function (S) {
  'use strict';
  const D = S.HandData,
    clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const gestures = {
    A1: ['검지 굽히기', 'Index flexion'],
    A2: ['검지 펴기', 'Index extension'],
    A3: ['중지 굽히기', 'Middle flexion'],
    A5: ['약지 굽히기', 'Ring flexion'],
    A7: ['새끼 굽히기', 'Little finger flexion'],
    A8: ['새끼 펴기', 'Little finger extension'],
    A9: ['엄지 펴기', 'Thumb extension'],
    A13: ['엄지 굽히기', 'Thumb flexion'],
    B1: ['엄지척', 'Thumbs up'],
    B2: ['브이', 'V sign'],
    B3: ['엄지까지 세 손가락', 'Three fingers up'],
    B4: ['엄지 접고 네 손가락', 'Four fingers up'],
    B5: ['손 활짝 펴기', 'Spread hand'],
    B6: ['주먹 쥐기', 'Make a fist'],
    B7: ['검지로 가리키기', 'Point'],
    B8: ['손 오므리기', 'Cupped hand'],
    B13: ['손목 굽히기', 'Wrist flexion'],
    B14: ['손목 펴기', 'Wrist extension'],
    B15: ['손목 새끼 쪽으로', 'Ulnar deviation'],
    B16: ['손목 엄지 쪽으로', 'Radial deviation'],
    C1: ['굵은 물병 잡기', 'Large bottle grip'],
    C2: ['가느다란 원통 잡기', 'Small cylinder grip'],
    C5: ['물병 뚜껑 쥐기', 'Mid-diameter grip'],
    C6: ['고리 잡기', 'Ring grasp'],
    C21: ['위에서 세 손가락으로', 'Tripod from above'],
    C4: ['검지 편 채 손잡이 잡기', 'Index extended grip'],
    C7: ['네 손가락 집기', 'Four-finger prism grasp'],
    C8: ['막대 쥐기', 'Stick grip'],
    C9: ['펜 쥐기', 'Writing grip'],
    C15: ['손끝으로 집기', 'Tip pinch'],
    C10: ['공 감싸 쥐기', 'Power sphere grip'],
    C11: ['세 손가락으로 공 잡기', 'Three-finger sphere'],
    C12: ['손끝으로 공 잡기', 'Precision sphere grip'],
    C13: ['세 손가락 집기', 'Tripod grasp'],
    C14: ['각진 물체 집기', 'Prism pinch'],
    C16: ['네 손가락 모아 집기', 'Quadpod grasp'],
    C17: ['옆으로 집기', 'Lateral grasp'],
    C20: ['원반 잡기', 'Disc grasp'],
    C18: ['나란히 펴서 잡기', 'Parallel grip'],
    C19: ['옆으로 펴서 잡기', 'Lateral extension'],
  };
  const fingers = [
    ['엄지', 'Thumb'],
    ['검지', 'Index'],
    ['중지', 'Middle'],
    ['약지', 'Ring'],
    ['새끼', 'Little'],
    ['손목', 'Wrist'],
  ];
  const digitChannels = [
    [0, 1, 2],
    [4, 5, 6],
    [7, 8, 9],
    [11, 12, 13],
    [15, 16, 17],
    [20, 21],
  ];
  // The first inter-finger spread occupies channel 11, after both
  // index and middle triplets. The last two positions are wrist axes.
  const flexion = [
      [-12, 85],
      [-6, 105],
      [-6, 70],
    ],
    spread = [-50, 30];
  const limits = [
    [-35, 90],
    [-10, 55],
    [-8, 70],
    [-12, 35],
    ...flexion,
    ...flexion,
    spread,
    ...flexion,
    spread,
    ...flexion,
    spread,
    [-40, 40],
    [-70, 75],
    [-25, 40],
  ];
  const wrist = (k) => (/^B1[3-6]$/.test(k) ? (/3|4/.test(k) ? 20 : 21) : null);
  function focus(k) {
    if (wrist(k)) return [5, wrist(k) - 20];
    if (['A9', 'A13', 'B1', 'B4', 'C1', 'C5', 'C10'].includes(k)) return [0, 0];
    if (k === 'A3') return [2, 1];
    if (k === 'A5' || k === 'B2' || k === 'B3') return [3, 1];
    if (k === 'A7' || k === 'A8') return [4, 1];
    return [1, k === 'C15' || k === 'B7' ? 0 : 1];
  }
  const cache = new Map();
  function load(key) {
    const k = String(key).toUpperCase();
    if (cache.has(k)) return cache.get(k);
    if (!Object.hasOwn(gestures, k)) throw new RangeError('CeTI-Age action');
    const { frames, count, channels, curve, mae } = D.gestures[k];
    const view = new DataView(Uint8Array.from(atob(curve), (c) => c.charCodeAt(0)).buffer);
    const length = Math.ceil((frames - 1) / D.step) + 1,
      end = (frames - 1) / D.hz,
      axis = wrist(k);
    if (view.byteLength !== length * channels * 6) throw new RangeError('CeTI-Age data');
    const knots = Array.from({ length }, (_, i) => ({
      t: Math.min(i * D.step, frames - 1) / D.hz,
      ...Object.fromEntries(
        ['mean', 'q1', 'q3'].map((key, j) => [
          key,
          Array.from(
            { length: channels },
            (_, m) => view.getInt16(2 * ((i * 3 + j) * channels + m), true) / 100,
          ),
        ]),
      ),
    }));
    function sample(seconds) {
      if (!Number.isFinite(seconds)) throw new RangeError('Invalid time');
      const t = clamp(seconds, 0, end);
      const i = Math.min(length - 2, Math.floor((t * D.hz) / D.step));
      const a = knots[i],
        b = knots[i + 1],
        f = (t - a.t) / (b.t - a.t);
      const lerp = (key) => a[key].map((v, j) => v + (b[key][j] - v) * f);
      return { t, mean: lerp('mean'), q1: lerp('q1'), q3: lerp('q3') };
    }
    // No wrist motion is inferred from finger tasks. In wrist tasks animate
    // the signed offset-only change from the first sample on the cued axis.
    // Quartiles belong to the absolute signals, never to their differences.
    function target(row, overrides = {}, calibrated = false) {
      const a = row.mean.slice(0, 22);
      a[20] = a[21] = 0;
      if (axis) {
        const ch = axis + (calibrated ? 0 : 2);
        a[axis] = row.mean[ch] - knots[0].mean[ch];
      }
      return a.map((v, i) => clamp(overrides[i] ?? v, ...limits[i]));
    }
    // Display a representative frame. This selection is never a feature in
    // the time-causal benchmark and uses only group data.
    const d = (p) =>
      axis
        ? (p.mean[axis + 2] - knots[0].mean[axis + 2]) ** 2
        : p.mean.slice(0, 20).reduce((sum, v, i) => sum + (v - knots[0].mean[i]) ** 2, 0);
    const peak = knots.reduce((a, b) => (d(b) > d(a) ? b : a)).t;
    const model = Object.freeze({
      key: k,
      end,
      count,
      knots,
      axis,
      sample,
      target,
      peak,
      mae: Object.fromEntries(D.methods.map((m, j) => [m, mae[j]])),
    });
    cache.set(k, model);
    return model;
  }
  S.HandSignals = Object.freeze({ gestures, fingers, digitChannels, limits, wrist, focus, load });
})(globalThis.HWMStudio);
