/* Frozen Brno fits. Last-only and masked accept the same inputs. The latter
 * reuses the original network unchanged and is a stress test only. */
(function (S) {
  'use strict';
  const models = S.HistoryData.models;
  const { last, spaced, recent } = models;
  const masked = S.SensorGRU.build({
    ...S.RolloutData.model,
    baseline_sha256: S.RolloutData.model.source_fit_sha256,
    version: 'hwm-paired-gru-masked/1',
    glucose_bins: last.glucose_bins,
  });
  const engines = Object.freeze({
    last: S.SensorGRU.build(last),
    spaced: S.SensorGRU.build(spaced),
    recent: S.SensorGRU.build(recent),
    masked,
  });
  function bins(name) {
    if (name === 'masked') return last.glucose_bins;
    return models[name]?.glucose_bins || null;
  }
  S.CgmHistory = Object.freeze({ engines, bins });
})(globalThis.HWMStudio);
