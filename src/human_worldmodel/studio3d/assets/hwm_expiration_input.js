/* Synthetic edits are local to an experiment. Never modify the aggregate
 * templates or the person's daily timeline. All model inputs are litres. */
(function (S) {
  'use strict';
  const M = S.ExpirationModel,
    D = S.ExpirationData;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function copy({ x, priorX, priorY }) {
    return { x: x.slice(), priorX: priorX.slice(), priorY: priorY.slice() };
  }
  function start(i = 3) {
    const p = D.profiles[i];
    if (!p) throw RangeError('Invalid profile');
    return { inputs: copy(p), base: p.x.slice(), tilt: 0, source: 'group', profile: i, step: 2 };
  }
  // Keep the ten bin shares responsive to changes in overall volume.
  function resize(x, total) {
    if (!Number.isFinite(total) || total < 0.5 || total > 6.3) throw RangeError('volume');
    const k = total / M.sum(x);
    return x.map((v) => v * k);
  }
  function mix(total, field) {
    const profiles = D.profiles,
      high = profiles.findIndex((p) => M.sum(p[field]) >= total);
    const i = clamp(high === -1 ? profiles.length - 1 : high, 1, profiles.length - 1);
    const a = profiles[i - 1],
      b = profiles[i];
    const use = clamp((total - M.sum(a[field])) / (M.sum(b[field]) - M.sum(a[field])), 0, 1);
    const blend = (k) => a[k].map((v, j) => v + (b[k][j] - v) * use);
    return { early: resize(blend(field), total), late: blend('priorY') };
  }
  function current(state, total) {
    const x = mix(total, 'x').early;
    const next = { ...state, base: x, tilt: 0, inputs: { ...state.inputs, x } };
    M.check(next.inputs);
    return next;
  }
  function earlier(state, total) {
    const { early, late } = mix(total, 'priorX');
    const inputs = { ...state.inputs, priorX: early, priorY: late };
    M.check(inputs);
    return { ...state, inputs, source: 'mixed', step: 2 };
  }
  function shape(state, value) {
    if (!Number.isFinite(value) || value < -1 || value > 1) throw RangeError('shape');
    const a = state.base,
      sum = M.sum(a);
    // A volume-preserving tilt of bins 2–10. Do not move the first bin.
    const y = a.map((v, i) => (i > 0 ? v * Math.exp(value * 0.073 * (i - 1)) : 0));
    const rest = M.sum(y);
    const x = y.map((v, i) => (i === 0 ? a[0] : rest > 0 ? (v * (sum - a[0])) / rest : a[i]));
    const inputs = { ...state.inputs, x };
    M.check(inputs);
    return { ...state, inputs, tilt: value };
  }
  function edit(state, k, ml) {
    if (!Number.isInteger(k) || k < 0 || k > 9 || !Number.isFinite(ml) || ml < 0 || ml > 2200)
      throw RangeError('bin');
    const x = state.inputs.x.slice();
    x[k] = ml / 1000;
    const inputs = { ...state.inputs, x };
    M.check(inputs);
    return { ...state, inputs, base: x.slice(), tilt: 0 };
  }
  function advance(state, series) {
    const inputs = {
      priorX: state.inputs.x.slice(),
      priorY: series.estimate.slice(),
      x: state.inputs.x.slice(),
    };
    M.check(inputs);
    return { ...state, inputs, base: inputs.x.slice(), tilt: 0, source: 'forecast', step: state.step + 1 };
  }
  const inside =
    /(?:기관지|기도|기관)\s*(?:의\s*)?(?:안쪽|안으로|내부|속으로|내시경|속\s*(?:보기|탐색))|(?:inside|into)\s+(?:the\s+)?(?:airways?|bronchi(?:al\s+tubes?)?|trachea|bronchus)\b|bronchoscopy|airway\s+(?:scope|interior)/i;
  const lobes = [
    /우상엽|오른쪽\s*(?:폐\s*)?상엽|right\s+upper(?:\s+lobe)?/,
    /우중엽|오른쪽\s*(?:폐\s*)?중엽|right\s+middle(?:\s+lobe)?/,
    /우하엽|오른쪽\s*(?:폐\s*)?하엽|right\s+lower(?:\s+lobe)?/,
    /좌상엽|왼쪽\s*(?:폐\s*)?상엽|left\s+upper(?:\s+lobe)?/,
    /좌하엽|왼쪽\s*(?:폐\s*)?하엽|left\s+lower(?:\s+lobe)?/,
  ];
  const command =
    /(?:강제\s*(?:날숨|호기)|날숨\s*(?:모델|실험|비교|곡선|시뮬레이션|예측)|폐(?:활량|기능)\s*(?:곡선|모형|실험|검사)|세기관지\s*(?:보기|확대|모형)|기관지\s*기류|(?:세게|힘껏|최대한\s*세게|강하게|한껏)\s*(?:숨\s*을?\s*)?(?:내쉬|내뱉|불어)|(?:forced|forceful)\s+(?:exhalation|expiration|breath)|spirometry|exhale\s+(?:hard|forcefully)|blow\s+out\s+(?:hard|forcefully)|expiratory\s+(?:flow|curve)|airway\s+(?:flow|tracers?))/i;
  function recognizes(raw) {
    const s = raw.normalize('NFKC').replace(/들이\s*마시/g, '');
    if (!command.test(s) && !inside.test(s)) return false;
    // Combined meals, activity or delays should stay with the day parser.
    return !/(?:먹|마시|운동|산책|걷기|달리|커피|소변|분\s*뒤|시간\s*(?:뒤|후)|\b(?:meal|drink|walk|coffee|run|after|minutes|hours)\b)/i.test(
      s,
    );
  }
  function parse(raw) {
    const s = raw
      .normalize('NFKC')
      .toLowerCase()
      .replace(/(\d),(\d{3})(?=\s*(?:ml|밀리리터))/g, '$1$2');
    const request = {};
    let last = 0;
    for (const hit of s.matchAll(
      /([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(ml|밀리리터|리터|lit(?:er|re)s?|l)(?![a-z])/gi,
    )) {
      const prefix = s.slice(last, hit.index);
      const labels = Array.from(
        prefix.matchAll(
          /이전|직전|지난|첫\s*시도|앞선|1\s*회차|현재|이번|두\s*번째|2\s*회차|previous|prior|last|current|second attempt|this time|now/g,
        ),
      );
      const old =
        labels.length && /이전|직전|지난|첫\s*시도|앞선|1\s*회차|previous|prior|last/.test(labels.at(-1)[0]);
      const v = Number(hit[1]) / (/^(?:ml|밀리)/.test(hit[2]) ? 1000 : 1);
      if (v < 0.5 || v > 6.3 || /^(\s*\/|\s*퍼\s*초)/.test(s.slice(hit.index + hit[0].length)))
        return { error: 'volume' };
      const name = old ? 'previous' : 'current';
      if (request[name] != null) return { error: 'labels' };
      request[name] = v;
      last = hit.index + hit[0].length;
    }
    if (/초반.{0,6}(강|세|크|빠)|앞쪽.{0,4}(크|세)|faster start|front.loaded/.test(s)) request.tilt = -0.78;
    if (/후반.{0,6}(강|세|크|빠)|끝.{0,4}(크|세)|stronger finish|back.loaded/.test(s)) request.tilt = 0.78;
    if (/세기관지|기관지\s*기류|airway/.test(s)) request.layer = 'tree';
    if (/혈관|vessel/.test(s)) request.layer = 'vessels';
    if (/폐엽|lobes/.test(s)) request.layer = 'lobes';
    if (inside.test(s)) {
      request.layer = 'inside';
      const lobe = lobes.findIndex((re) => re.test(s));
      if (lobe >= 0) request.lobe = lobe;
      if (/좌중엽|왼쪽\s*(?:폐\s*)?중엽|left\s+middle/.test(s)) return { error: 'target' };
      const d = s.match(/([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(?:mm(?![a-z])|밀리미터)/);
      if (d) {
        request.distance = Number(d[1]);
        if (!Number.isFinite(request.distance) || request.distance < 0) return { error: 'distance' };
      }
      if (/거리\s*(?:띠|지도)|깊이|depth|range\s+map/.test(s)) request.mode = 2;
      if (/연결부|보완\s*(?:면|구역)|junction|connector/.test(s)) request.mode = 1;
    }
    if (/검증|논문|study|result/.test(s)) request.tab = 'study';
    if (/학습|훈련|train|fit model/.test(s)) request.tab = 'train';
    if (!Object.keys(request).length && (!command.test(s) || /\d/.test(s))) return { error: 'units' };
    return request;
  }
  function apply(state, request) {
    let next = state;
    if (request.error) throw RangeError(request.error);
    if (request.previous != null) next = earlier(next, request.previous);
    if (request.current != null) next = current(next, request.current);
    if (request.tilt != null) next = shape(next, request.tilt);
    return next;
  }
  S.ExpirationInput = Object.freeze({
    start,
    copy,
    shape,
    edit,
    current,
    earlier,
    advance,
    recognizes,
    parse,
    apply,
  });
})(globalThis.HWMStudio);
