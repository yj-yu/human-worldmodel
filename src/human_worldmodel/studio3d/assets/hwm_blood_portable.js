/* Legacy v1 exports contain no input percentiles or out-of-fold scores.
 * Restore only numeric parameters. Never render labels supplied in a file. */
(function (S) {
  'use strict';
  const B = S.BloodResponse,
    T = S.BloodTrain,
    D = S.BloodData;
  const bytes = 32 * 1024,
    L = Math.log(1e4),
    eps = 1e-8;
  const valid = (value) => {
    if (!value) throw new RangeError('model');
  };
  const fields = ['center', 'scale', 'own', 'common', 'weights'];
  function vector(raw) {
    valid(Array.isArray(raw) && raw.length === 4 && raw.every(Number.isFinite));
    return raw.slice();
  }
  function restore(text) {
    if (typeof text !== 'string' || text.length > bytes) throw new RangeError('modelSize');
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      throw new RangeError('model');
    }
    const published = B.reference(),
      spec = B.weights(published);
    valid(value && typeof value === 'object' && Object.keys(value).every((k) => Object.hasOwn(spec, k)));
    for (const key of ['format', 'protocol', 'penalty', 'equation']) valid(value[key] === spec[key]);
    valid(
      Array.isArray(value.markers) &&
        value.markers.length === 4 &&
        D.markers.every((k, i) => value.markers[i] === k),
    );
    valid(['synthetic', 'local', 'imported', spec.source].includes(value.source));
    valid(value.credit === undefined || value.credit === spec.credit);
    const { n } = value;
    valid(Number.isInteger(n) && n >= 3 && n <= T.limit);
    valid(Array.isArray(value.weights) && value.weights.length === 4);
    const model = {
      n,
      center: vector(value.center),
      common: vector(value.common),
      scale: vector(value.scale),
      own: vector(value.own),
      weights: value.weights.map(vector),
    };
    for (const j of B.ids) {
      const scale = model.scale[j];
      // Input and target logs are bounded by the CSV parser. For standardized
      // ridge, the maximum singular gain is 1 / (2 sqrt(penalty)).
      valid(scale >= 0 && Math.hypot(model.center[j], scale) <= L + eps);
      valid(Math.abs(model.common[j]) <= L + eps);
      valid(Math.abs(model.own[j]) <= L / (1 + D.penalty) + eps);
      valid(Math.hypot(...model.weights.map((row) => row[j])) <= L / (2 * Math.sqrt(D.penalty)) + eps);
      if (scale <= 1e-12) valid(model.own[j] === 0 && model.weights[j].every((w) => w === 0));
    }
    // Only the exact built-in parameters can restore the public study.
    // Its validation scores are always taken from the local application.
    if (value.source === spec.source) {
      valid(n === spec.n && fields.every((k) => JSON.stringify(model[k]) === JSON.stringify(spec[k])));
      return published;
    }
    // No source records, percentiles or residual distribution in a v1 file.
    const cuts = [-2, -0.5, 0, 0.5, 2].map((z) =>
      B.ids.map((i) =>
        Math.max(-L, Math.min(L, model.center[i] + z * (model.scale[i] > 1e-12 ? model.scale[i] : 0))),
      ),
    );
    return { kind: 'imported', model, cuts, errors: null, scores: {} };
  }
  S.BloodPortable = Object.freeze({ restore, bytes });
})(globalThis.HWMStudio);
