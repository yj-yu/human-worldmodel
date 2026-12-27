/* Regional heat transfer. Browser implementation of the default JOS-3 equations
 * from pythermalcomfort 4.9.1, including the coefficient tables. The solver uses
 * a single sparse elimination of the implicit heat balance in W/K per step.
 * See tools/evidence/REGIONAL_HEAT.md for references and scope.
 *
 * MIT License
 *
 * Copyright (c) 2019 Federico Tartarini
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice (including the next paragraph) shall be included in all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
(function (S) {
  'use strict';

  // Order in the published model. Shoulder and arm represent upper and lower arms.
  const names = [
    'head',
    'neck',
    'chest',
    'back',
    'pelvis',
    'leftShoulder',
    'leftArm',
    'leftHand',
    'rightShoulder',
    'rightArm',
    'rightHand',
    'leftThigh',
    'leftLeg',
    'leftFoot',
    'rightThigh',
    'rightLeg',
    'rightFoot',
  ];
  const standardArea = [
    0.11, 0.029, 0.175, 0.161, 0.221, 0.096, 0.063, 0.05, 0.096, 0.063, 0.05, 0.209, 0.112, 0.056, 0.209,
    0.112, 0.056,
  ];

  // Baseline conductances (W/K), first five rows by increasing fat class.
  const lean10 = [
    1.341, 0.93, 1.879, 1.729, 2.37, 1.557, 1.018, 2.21, 1.557, 1.018, 2.21, 2.565, 1.378, 3.404, 2.565,
    1.378, 3.404,
  ];
  const lean15 = [
    1.311, 0.909, 1.785, 1.643, 2.251, 1.501, 0.982, 2.183, 1.501, 0.982, 2.183, 2.468, 1.326, 3.37, 2.468,
    1.326, 3.37,
  ];
  const lean20 = [
    1.282, 0.889, 1.698, 1.563, 2.142, 1.448, 0.947, 2.156, 1.448, 0.947, 2.156, 2.375, 1.276, 3.337, 2.375,
    1.276, 3.337,
  ];
  const lean25 = [
    1.255, 0.87, 1.618, 1.488, 2.04, 1.396, 0.913, 2.13, 1.396, 0.913, 2.13, 2.285, 1.227, 3.304, 2.285,
    1.227, 3.304,
  ];
  const lean30 = [
    1.227, 0.852, 1.542, 1.419, 1.945, 1.346, 0.88, 1.945, 1.346, 0.88, 1.945, 2.198, 1.181, 3.271, 2.198,
    1.181, 3.271,
  ];
  const vesselCore = [
    0, 0, 0, 0, 0, 0.586, 0.383, 1.534, 0.586, 0.383, 1.534, 0.81, 0.435, 1.816, 0.81, 0.435, 1.816,
  ];
  const surfaceSkin = [
    0, 0, 0, 0, 0, 57.735, 37.768, 16.634, 57.735, 37.768, 16.634, 102.012, 54.784, 24.277, 102.012, 54.784,
    24.277,
  ];
  const arteryVein = [
    0, 0, 0, 0, 0, 0.537, 0.351, 0.762, 0.537, 0.351, 0.762, 0.826, 0.444, 0.992, 0.826, 0.444, 0.992,
  ];
  // Wh/K for standard blood and tissue volumes, converted to J/K below.
  const capArtery = [
    0.096, 0.025, 0.12, 0.111, 0.265, 0.0186, 0.0091, 0.0044, 0.0186, 0.0091, 0.0044, 0.0813, 0.04, 0.0103,
    0.0813, 0.04, 0.0103,
  ];
  const capVein = [
    0.321, 0.085, 0.424, 0.39, 0.832, 0.046, 0.024, 0.01, 0.046, 0.024, 0.01, 0.207, 0.1, 0.024, 0.207, 0.1,
    0.024,
  ];
  const capSurface = [
    0, 0, 0, 0, 0, 0.025, 0.015, 0.011, 0.025, 0.015, 0.011, 0.074, 0.05, 0.021, 0.074, 0.05, 0.021,
  ];
  const capCore = [
    1.7229, 0.564, 10.2975, 9.3935, 4.488, 1.6994, 1.1209, 0.1536, 1.6994, 1.1209, 0.1536, 5.3117, 2.867,
    0.2097, 5.3117, 2.867, 0.2097,
  ];
  const capMuscle = [0.305, 0, 0, 0, 7.409, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const capFat = [0.203, 0, 0, 0, 1.947, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const capSkin = [
    0.1885, 0.058, 0.441, 0.406, 0.556, 0.126, 0.084, 0.088, 0.126, 0.084, 0.088, 0.334, 0.169, 0.107, 0.334,
    0.169, 0.107,
  ];

  // Convective and radiative heat transfer coefficients.
  const upright = [
    4.48, 4.48, 2.97, 2.91, 2.85, 3.61, 3.55, 3.67, 3.61, 3.55, 3.67, 2.8, 2.04, 2.04, 2.8, 2.04, 2.04,
  ];
  const seated = [
    4.75, 4.75, 3.12, 2.48, 1.84, 3.76, 3.62, 2.06, 3.76, 3.62, 2.06, 2.98, 2.98, 2.62, 2.98, 2.98, 2.62,
  ];
  const supineA = [
    1.105, 1.105, 1.211, 1.211, 1.211, 0.913, 2.081, 2.178, 0.913, 2.081, 2.178, 0.945, 0.385, 0.2, 0.945,
    0.385, 0.2,
  ];
  const supineB = [
    0.345, 0.345, 0.046, 0.046, 0.046, 0.373, 0.85, 0.297, 0.373, 0.85, 0.297, 0.447, 0.58, 0.966, 0.447,
    0.58, 0.966,
  ];
  const forcedA = [15, 15, 11, 17, 13, 17, 17, 20, 17, 17, 20, 14, 15.8, 15.1, 14, 15.8, 15.1];
  const forcedB = [
    0.62, 0.62, 0.67, 0.49, 0.6, 0.59, 0.61, 0.6, 0.59, 0.61, 0.6, 0.61, 0.74, 0.62, 0.61, 0.74, 0.62,
  ];
  const radiantStand = [
    4.89, 4.89, 4.32, 4.09, 4.32, 4.55, 4.43, 4.21, 4.55, 4.43, 4.21, 4.77, 5.34, 6.14, 4.77, 5.34, 6.14,
  ];
  const radiantSit = [
    4.96, 4.96, 3.99, 4.64, 4.21, 4.96, 4.21, 4.74, 4.96, 4.21, 4.74, 4.1, 4.74, 6.36, 4.1, 4.74, 6.36,
  ];
  const radiantLie = [
    5.475, 5.475, 3.463, 3.463, 3.463, 4.249, 4.835, 4.119, 4.249, 4.835, 4.119, 4.44, 5.547, 6.085, 4.44,
    5.547, 6.085,
  ];

  // Feedback distribution, regional heat generation and perfusion.
  const receptor = [
    0.0549, 0.0146, 0.1492, 0.1321, 0.2122, 0.0227, 0.0117, 0.0923, 0.0227, 0.0117, 0.0923, 0.0501, 0.0251,
    0.0167, 0.0501, 0.0251, 0.0167,
  ];
  const sweat = [
    0.064, 0.017, 0.146, 0.129, 0.206, 0.051, 0.026, 0.0155, 0.051, 0.026, 0.0155, 0.073, 0.036, 0.0175,
    0.073, 0.036, 0.0175,
  ];
  const sweatAge = [
    0.69, 0.69, 0.59, 0.52, 0.4, 0.75, 0.75, 0.75, 0.75, 0.75, 0.75, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4,
  ];
  const baseSkin = [
    1.754, 0.325, 1.967, 1.475, 2.272, 0.91, 0.508, 1.114, 0.91, 0.508, 1.114, 1.456, 0.651, 0.934, 1.456,
    0.651, 0.934,
  ];
  const dilate = [
    0.0692, 0.0992, 0.058, 0.0679, 0.0707, 0.04, 0.0373, 0.0632, 0.04, 0.0373, 0.0632, 0.0736, 0.0411, 0.0623,
    0.0736, 0.0411, 0.0623,
  ];
  const constrict = [
    0.0213, 0.0213, 0.0638, 0.0638, 0.0638, 0.0213, 0.0213, 0.1489, 0.0213, 0.0213, 0.1489, 0.0213, 0.0213,
    0.1489, 0.0213, 0.0213, 0.1489,
  ];
  const dilateAge = [
    0.91, 0.91, 0.47, 0.47, 0.31, 0.47, 0.47, 0.47, 0.47, 0.47, 0.47, 0.31, 0.31, 0.31, 0.31, 0.31, 0.31,
  ];
  const basalCore = [
    0.19551, 0.00324, 0.28689, 0.25677, 0.09509, 0.01435, 0.00409, 0.00106, 0.01435, 0.00409, 0.00106,
    0.01557, 0.00422, 0.0025, 0.01557, 0.00422, 0.0025,
  ];
  const basalMuscle = [0.00252, 0, 0, 0, 0.04804, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const basalFat = [0.00127, 0, 0, 0, 0.0095, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const basalSkin = [
    0.00152, 0.00033, 0.00211, 0.00187, 0.003, 0.00059, 0.00031, 0.00059, 0.00059, 0.00031, 0.00059, 0.00144,
    0.00027, 0.00118, 0.00144, 0.00027, 0.00118,
  ];
  const exercise = [
    0, 0, 0.091, 0.08, 0.129, 0.0262, 0.0139, 0.005, 0.0262, 0.0139, 0.005, 0.201, 0.099, 0.005, 0.201, 0.099,
    0.005,
  ];
  const tremor = [
    0.0339, 0.0436, 0.27394, 0.24102, 0.38754, 0.00243, 0.00137, 0.0002, 0.00243, 0.00137, 0.0002, 0.0039,
    0.00175, 0.00035, 0.0039, 0.00175, 0.00035,
  ];
  const thermogenic = [0, 0.19, 0, 0.19, 0.19, 0.215, 0, 0, 0.215, 0, 0, 0, 0, 0, 0, 0, 0];
  const baseCore = [
    35.251, 15.24, 89.214, 87.663, 18.686, 1.808, 0.94, 0.217, 1.808, 0.94, 0.217, 1.406, 0.164, 0.08, 1.406,
    0.164, 0.08,
  ];
  const baseMuscle = [0.682, 0, 0, 0, 12.614, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const baseFat = [0.265, 0, 0, 0, 2.219, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  const N = 85;
  const vector = (n = 17) => new Float64Array(n);
  const bound = (x) => Math.max(0, Math.min(1, x));
  const sum = (values) => {
    let total = 0;
    for (let i = 0; i < values.length; i++) total += values[i];
    return total;
  };
  const standard = sum(standardArea);
  function weighted(values) {
    let total = 0;
    for (let i = 0; i < 17; i++) total += values[i] * standardArea[i];
    return total / standard;
  }
  const basalShare = sum(basalCore) + sum(basalMuscle) + sum(basalFat) + sum(basalSkin);
  const saturation = (t) => Math.exp(16.6536 - 4030.183 / (t + 235)); // kPa
  function check(x, lo, hi) {
    if (!Number.isFinite(x) || x < lo || x > hi) throw new RangeError('Out of range thermal input');
    return x;
  }
  function field(x, lo, hi) {
    if (typeof x === 'number') return vector().fill(check(x, lo, hi));
    if (x?.length !== 17) throw new RangeError('Expected 17 regional values');
    for (let i = 0; i < 17; i++) check(x[i], lo, hi);
    return x;
  }

  // PMV neutral set point for the fixed 0 clo, 50% RH, 0.1 m/s reset.
  // The reference feeds PMV rounded to 0.01 back into this loop.
  function neutralTemperature(m) {
    let t = 28;
    const x = (308.7 - 0.028 * m) / 100;
    for (let iteration = 0; iteration < 100; iteration++) {
      const a = t + 273;
      let next = (a + (35.5 - t) / 0.35) / 100,
        guess = 2 * next,
        h = 0;
      while (Math.abs(next - guess) > 0.00015) {
        guess = 0.5 * (guess + next);
        h = Math.max(2.38 * Math.abs(100 * guess - a) ** 0.25, 12.1 * Math.sqrt(0.1));
        next = x;
      }
      const pa = 500 * saturation(t);
      const loss =
        0.00305 * (5733 - 6.99 * m - pa) +
        0.42 * Math.max(m - 58.15, 0) +
        0.000017 * m * (5867 - pa) +
        0.0014 * m * (34 - t) +
        3.96 * (x ** 4 - (a / 100) ** 4) +
        h * (100 * x - a);
      const pmv = Math.round(100 * (0.303 * Math.exp(-0.036 * m) + 0.028) * (m - loss)) / 100;
      if (pmv === 0) break;
      t -= pmv / 3;
    }
    return t;
  }

  // Central blood is node 0. Head and pelvis have separate muscle and fat
  // nodes. Each limb segment has an additional superficial venous return.
  const artery = [1, 7, 11, 15, 19, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80];
  const core = artery.map((n, i) => n + (i < 5 ? 2 : 3));
  const skin = core.map((n, i) => n + (i === 0 || i === 4 ? 3 : 1));
  const parent = [1, -1, -1, -1, -1, -1, 5, 6, -1, 8, 9, 4, 11, 12, 4, 14, 15];
  const inward = [7, 6, 5, 10, 9, 8, 13, 12, 11, 16, 15, 14, 0, 1, 2, 3, 4];
  const order = [];
  for (const i of inward) {
    for (let j = skin[i]; j >= artery[i]; j--) order.push(j);
  }
  order.push(0);

  // Row diagonals exceed the sum of off-diagonal magnitudes by at least
  // C/dt. Eliminate distal segments first, leaving the central pool last.
  function solve(A, b, columns) {
    for (let k = 0; k < N; k++) {
      const j = order[k],
        row = N * j,
        pivot = A[row + j];
      if (!(pivot > 0)) throw new RangeError('Invalid thermal conductance');
      let n = 0;
      for (let t = k + 1; t < N; t++) {
        const q = order[t];
        if (A[row + q] !== 0) columns[n++] = q;
      }
      for (let t = k + 1; t < N; t++) {
        const i = order[t],
          r = N * i;
        if (A[r + j] === 0) continue;
        const scale = A[r + j] / pivot;
        b[i] -= scale * b[j];
        for (let z = 0; z < n; z++) {
          const q = columns[z];
          A[r + q] -= scale * A[row + q];
        }
      }
    }
    for (let k = N - 1; k >= 0; k--) {
      const i = order[k],
        r = N * i;
      let v = b[i];
      for (let t = k + 1; t < N; t++) v -= A[r + order[t]] * b[order[t]];
      b[i] = v / A[r + i];
    }
  }

  function create({ height = 1.72, weight = 74.43, age = 20, fat = 15, sex = 'male' } = {}) {
    check(height, 0.5, 3);
    check(weight, 20, 200);
    check(age, 5, 100);
    check(fat, 1, 90);
    if (sex !== 'male' && sex !== 'female') throw new RangeError('Unknown BMR equation');
    const bsa = 0.202 * weight ** 0.425 * height ** 0.725;
    const ar = bsa / standard,
      wr = weight / 74.43;
    const area = standardArea.map((x) => x * ar);
    const flowScale = ((2.59 * 60 * bsa) / 290) * (age < 50 ? 1 : age < 60 ? 0.85 : age < 70 ? 0.75 : 0.7);
    const basal = Math.max(
      68,
      0.048 *
        (sex === 'male'
          ? 88.362 + 13.397 * weight + 500.3 * height - 5.677 * age
          : 447.593 + 9.247 * weight + 479.9 * height - 4.33 * age),
    );
    const neutral = neutralTemperature((1.25 * basal) / bsa);
    const bat =
      10 ** ((-0.10502 * weight) / (height * height) + 2.7708) *
      (age < 30 ? 1.61 : age < 40 ? 1 : 0.8) *
      (age < 30 ? 44 / 83 : age < 40 ? 15 / 38 : age < 50 ? 7 / 26 : age < 60 ? 1 / 8 : 0);
    const tremorScale = [1, 0.97514, 0.95028, 0.92818, 0.90055, 0.86188, 0.82597][
      Math.min(6, Math.max(0, Math.floor(age / 10) - 2))
    ];
    const coreSkin =
      fat < 12.5 ? lean10 : fat < 17.5 ? lean15 : fat < 22.5 ? lean20 : fat < 27.5 ? lean25 : lean30;
    const capacity = vector(N),
      tissue = vector(N * N),
      A = vector(N * N),
      columns = new Uint8Array(N);
    function conduct(a, b, k) {
      tissue[N * a + a] += k;
      tissue[N * b + b] += k;
      tissue[N * a + b] -= k;
      tissue[N * b + a] -= k;
    }
    const vc = 3600 * flowScale,
      tc = 3600 * wr;
    capacity[0] = 1.999 * vc;
    for (let i = 0; i < 17; i++) {
      const f = i < 2 ? wr / ar : (ar * ar) / wr;
      const a = artery[i],
        c = core[i],
        s = skin[i];
      capacity[a] = capArtery[i] * vc;
      capacity[a + 1] = capVein[i] * vc;
      capacity[c] = capCore[i] * tc;
      capacity[s] = capSkin[i] * tc;
      if (i >= 5) {
        capacity[a + 2] = capSurface[i] * vc;
        conduct(a + 2, s, surfaceSkin[i] * f);
        conduct(a, c, vesselCore[i] * f);
        conduct(a + 1, c, vesselCore[i] * f);
        conduct(a, a + 1, arteryVein[i] * f);
      }
      if (i === 0 || i === 4) {
        capacity[c + 1] = capMuscle[i] * tc;
        capacity[c + 2] = capFat[i] * tc;
        conduct(c, c + 1, (i ? 3.0813 : 1.601) * f);
        conduct(c + 1, c + 2, (i ? 10.3738 : 13.222) * f);
        conduct(c + 2, s, (i ? 41.4954 : 16.008) * f);
      } else conduct(c, s, coreSkin[i] * f);
    }

    let state = vector(N).fill(36),
      setpoint = null,
      last;
    const err = vector(),
      hc = vector(),
      dry = vector(),
      to = vector();
    const branch = vector();
    // Blood enters the destination at the upstream temperature.
    function supply(a, b, rate) {
      A[b * N + a] -= 1.067 * rate;
      A[b * N + b] += 1.067 * rate;
    }
    function bed(a, node, rate) {
      supply(a, node, rate);
      supply(node, a + 1, rate);
    }
    function step(
      { tdb = 26, tr = tdb, rh = 50, v = 0.1, clo = 0.6, par = 1.25, posture = 'standing' } = {},
      seconds = 60,
    ) {
      check(seconds, 1, setpoint ? 600 : 60000);
      check(par, 1, 35);
      const ta = field(tdb, -50, 65),
        radiant = field(tr, -60, 95);
      const humidity = field(rh, 0, 100),
        speed = field(v, 0, 40),
        clothing = field(clo, 0, 5);
      const seatedNow = posture === 'sitting',
        lying = posture === 'lying';
      if (!seatedNow && !lying && posture !== 'standing') throw new RangeError('Unknown posture');
      const hr = lying ? radiantLie : seatedNow ? radiantSit : radiantStand;
      const set = setpoint || state;
      let warm = 0,
        cold = 0;
      for (let i = 0; i < 17; i++) {
        const t = state[skin[i]];
        err[i] = t - set[skin[i]];
        warm += receptor[i] * Math.max(0, err[i]);
        cold -= receptor[i] * Math.min(0, err[i]);
        hc[i] =
          speed[i] >= 0.2
            ? forcedA[i] * speed[i] ** forcedB[i]
            : lying
              ? supineA[i] * Math.abs(ta[i] - t) ** supineB[i]
              : seatedNow
                ? seated[i]
                : upright[i];
      }
      const average = weighted(hc);
      if (!(average > 0)) throw new RangeError('Convective transfer undefined');
      const convection = Math.max(3, 8.600001 * weighted(speed) ** 0.53) / average;
      const radiation = 4.7 / weighted(hr);
      const head = state[core[0]] - set[core[0]],
        signal = warm - cold;
      const sweatDrive = ar * Math.max(0, 371.2 * head + 33.64 * signal);
      const dilation = Math.max(0, 100.5 * head + 6.4 * signal);
      const constriction = Math.max(0, -10.8 * (head + signal));
      const shiver = ar * tremorScale * Math.max(0, -24.36 * cold * head);
      const nonshiver = ar * Math.min(2.8 * cold, 1.8 * bat + 8.05);
      let trunk = 0;
      for (let i = 2; i <= 4; i++) trunk += capCore[i] * (state[core[i]] - set[core[i]]);
      trunk /= capCore[2] + capCore[3] + capCore[4];
      const meanError = weighted(err);
      const hands = setpoint
        ? 1.71 * flowScale * bound(0.265 * (meanError + 0.43) + 0.953 * (trunk + 0.1905) + 0.9126)
        : 0;
      const feet = setpoint
        ? 2.16 * flowScale * bound(0.265 * (meanError - 0.997) + 0.953 * (trunk + 0.0095) + 0.9126)
        : 0;

      A.set(tissue);
      const next = vector(N),
        evaporation = vector(),
        sweatDemand = vector(),
        sweatCapacity = vector(),
        wet = vector(),
        skinFlow = vector();
      const heat = vector(),
        sensible = vector(),
        loss = vector(),
        activity = (par - 1) * basal * basalShare;
      let condensation = false;
      for (let i = 0; i < N; i++) {
        const k = capacity[i] / seconds;
        A[i * N + i] += k;
        next[i] = state[i] * k;
      }
      for (let i = 0; i < 17; i++) {
        const a = artery[i],
          c = core[i],
          s = skin[i],
          extra = i === 0 || i === 4;
        const conv = hc[i] * convection,
          rad = hr[i] * radiation;
        const cl = clothing[i],
          f = cl < 0.5 ? 1 + 0.2 * cl : 1.05 + 0.1 * cl;
        to[i] = (conv * ta[i] + rad * radiant[i]) / (conv + rad);
        dry[i] = area[i] / (1 / ((conv + rad) * f) + 0.155 * cl);
        const resistance = 1 / (16.5 * conv * f) + (0.155 * cl) / (16.5 * 0.45);
        const vapor = (saturation(ta[i]) * humidity[i]) / 100;
        const capacityW = ((saturation(state[s]) - vapor) * area[i]) / resistance;
        // Retain the reference's signed vapor gradient for interoperability.
        // Suppress interpretations of wettedness outside its physical domain.
        if (capacityW <= 0) condensation = true;
        const maximum = capacityW === 0 ? 0.001 : capacityW;
        const demand = sweat[i] * sweatDrive * (age < 60 ? 1 : sweatAge[i]) * 2 ** (err[i] / 10);
        wet[i] = Math.min(1, 0.06 + (0.94 * demand) / maximum);
        evaporation[i] = wet[i] * maximum;
        // Keep the drive *before* the wetness cap and the maximum vapor
        // flux. Neither is a direct observation of secreted liquid.
        sweatDemand[i] = demand;
        sweatCapacity[i] = capacityW;
        A[s * N + s] += dry[i];
        next[s] += dry[i] * to[i] - evaporation[i];

        const work = exercise[i] * activity + tremor[i] * shiver;
        const coreW = basalCore[i] * basal + thermogenic[i] * nonshiver;
        const skinW = basalSkin[i] * basal;
        next[c] += coreW + (extra ? 0 : work);
        next[s] += skinW;
        heat[i] = coreW + skinW + work + (basalMuscle[i] + basalFat[i]) * basal;
        if (extra) {
          next[c + 1] += basalMuscle[i] * basal + work;
          next[c + 2] += basalFat[i] * basal;
        }

        skinFlow[i] =
          (flowScale *
            baseSkin[i] *
            2 ** (err[i] / 6) *
            (1 + dilate[i] * (age < 60 ? 1 : dilateAge[i]) * dilation)) /
          (1 + constrict[i] * constriction);
        const deep = baseCore[i] * flowScale + (extra ? 0 : work / 1.163);
        const muscle = baseMuscle[i] * flowScale + (extra ? work / 1.163 : 0);
        const adipose = baseFat[i] * flowScale;
        bed(a, s, skinFlow[i]);
        bed(a, c, deep);
        if (extra) {
          bed(a, c + 1, muscle);
          bed(a, c + 2, adipose);
        }
        branch[i] = deep + muscle + adipose + skinFlow[i];
      }

      let cardiac = 0;
      for (const i of inward) {
        const a = artery[i],
          p = parent[i];
        const pa = p < 0 ? 0 : artery[p],
          pv = p < 0 ? 0 : pa + 1;
        const shunt = i < 5 ? 0 : i < 11 ? hands : feet;
        supply(pa, a, branch[i] + shunt);
        supply(a + 1, pv, branch[i]);
        if (i >= 5) {
          if ((i - 5) % 3 === 2) supply(a, a + 2, shunt);
          supply(a + 2, p >= 5 ? pa + 2 : pv, shunt);
        }
        if (p < 0) cardiac += branch[i] + shunt;
        else branch[p] += branch[i] + (p === 4 ? shunt : 0);
      }
      const generation = sum(heat);
      const respiration =
        generation * (0.0014 * (34 - ta[0]) + 0.0173 * (5.87 - (saturation(ta[0]) * humidity[0]) / 100));
      next[core[2]] -= respiration;
      solve(A, next, columns);

      // Convection and radiation are implicit in the solve. Use the final
      // surface temperature to close the heat budget over this time step.
      let storage = 0;
      for (let j = 0; j < N; j++) storage += (capacity[j] * (next[j] - state[j])) / seconds;
      const surface = vector(),
        deep = vector(),
        arterial = vector(),
        venous = vector();
      for (let i = 0; i < 17; i++) {
        surface[i] = next[skin[i]];
        deep[i] = next[core[i]];
        arterial[i] = next[artery[i]];
        venous[i] = next[artery[i] + 1];
        sensible[i] = dry[i] * (surface[i] - to[i]);
        loss[i] = sensible[i] + evaporation[i];
      }
      const residual = storage + respiration + sum(loss) - generation;
      if (!Number.isFinite(residual) || Math.abs(residual) > 1e-5)
        throw new RangeError('Thermal balance failed');
      state = next;
      last = {
        nodes: state.slice(),
        skin: surface,
        core: deep,
        artery: arterial,
        vein: venous,
        skinFlow,
        central: state[0],
        mean: weighted(surface),
        cardiac,
        condensation,
        wet,
        heat,
        evaporation,
        sweatDemand,
        sweatCapacity,
        respiratoryVapor: generation * 0.0173 * (5.87 - (saturation(ta[0]) * humidity[0]) / 100),
        sensible,
        loss,
        shivering: shiver * sum(tremor),
        nonshivering: nonshiver * sum(thermogenic),
        generation,
        respiration,
        storage,
        residual,
      };
      return last;
    }

    for (let k = 0; k < 10; k++) step({ tdb: neutral, clo: 0 }, 60000);
    setpoint = state.slice();
    return { step, initial: last, area, bsa, basal, bmr: basal / bsa, neutral };
  }

  S.ThermalNetwork = { create, names, weighted };
})(globalThis.HWMStudio);
