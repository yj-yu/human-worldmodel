(function (S) {
  'use strict';
  const T = S.MotorTime,
    { D, g, N, dt } = T;
  const f = (v) => (v == null ? '' : v.toFixed(5));
  function rows(s) {
    const visit = D.visits[s.visit];
    const history = s.history || S.MotorHistory.analyze(s.sequence, s.method, s.beta);
    const regions = ['left_hand', 'right_hand', 'left_foot', 'right_foot', 'hand', 'foot', 'hand_minus_foot'];
    const lines = [
      [
        'frame',
        'elapsed_s',
        'cue',
        'source',
        'model',
        'penalty',
        'selected',
        'n_observed',
        ...regions.map((k, i) => 'observed_median_' + k + (i === 6 ? '_pp' : '_pct')),
        'observed_q1_hand_minus_foot_pp',
        'observed_q3_hand_minus_foot_pp',
        ...regions.map((k, i) => 'model_' + k + (i === 6 ? '_pp' : '_pct')),
        ...(s.edit ? ['model_rest_hand_minus_foot_pp', 'edit_minus_rest_pp'] : []),
        'cue_history_frames',
        'first_visit_matching_frames',
        'first_visit_all_rest_matching_frames',
        ...Array.from({ length: history.span }, (_, i) => 'lag_' + i + '_hand_minus_foot_pp'),
      ].join(','),
    ];
    for (let i = 0; i < N; i++) {
      const obs = s.edit ? Array(7).fill(null) : visit.median[i];
      lines.push(
        [
          i,
          i * dt,
          g.cues[s.sequence[i] - 1] || 'Rest',
          s.edit ? 'simulation' : g.visits[s.visit],
          s.method,
          s.method === 'learned' ? s.alpha : '',
          Number(i === s.at),
          s.edit ? '' : visit.people[i],
          ...obs.map(f),
          ...(s.edit ? ['', ''] : [f(visit.q1[i]), f(visit.q3[i])]),
          ...s.output[i].map(f),
          ...(s.edit ? [f(s.rest), f(s.output[i][6] - s.rest)] : []),
          history.span,
          history.rows[i].count,
          history.restCount,
          ...history.rows[i].terms.map((x) => x.toFixed(8)),
        ].join(','),
      );
    }
    return lines.join('\r\n') + '\r\n';
  }
  function model(s) {
    return {
      schema: 'human-worldmodel.motor-time.v1',
      study: g.dataset,
      derivative: g.derivative,
      sourceDOI: g.sourceDOI,
      eventsSHA256: g.eventsSHA256,
      training:
        'Pooled first visits only, n = 10. No individual signal or model input other than movement cues.',
      target:
        'Adjusted percent change from scan mean. Outputs are regional time series. No performance claims for other schedules.',
      frameSeconds: dt,
      cues: g.cues,
      outputs: g.regions,
      input:
        'Use 0 for rest and 1 to 3 in cue order. One-hot at lags 0 through 9, ordered by lag then cue. Zero before frame 0. Row 0 is the unpenalized intercept.',
      procedure:
        'For learned weights add lambda to gram diagonal except the first entry. Solve against cross. For fixed weights convolve each indicator with kernel first. For current weights use each indicator immediately.',
      selected: s.method,
      lambda: s.alpha,
      weights: { ...D.weights, learned: s.beta },
      kernel: D.kernel,
      trainingMatrices: D.training,
      trainingCoverage: {
        description:
          'Visit-one frame counts after censoring, pooled over participants. Exact matches on ordered cue codes including zero padding. Repeated scans are not independent.',
        sequence: T.cues,
        framesRetained: D.visits[0].people,
        windowFrames: T.memory(s.method),
      },
      sequence: s.sequence,
      edited: s.edit,
      allRestHandMinusFootPP: s.rest,
    };
  }
  function download(save, s, key) {
    if (key === 'csv')
      return save(
        new Blob([rows(s)], { type: 'text/csv;charset=utf-8' }),
        'motor-' + (s.edit ? 'simulation' : g.visits[s.visit]) + '.csv',
      );
    const file = key === 'weights' ? 'filter' : 'validation';
    const text = JSON.stringify(key === 'weights' ? model(s) : g, null, 2) + '\n';
    save(new Blob([text], { type: 'application/json' }), 'motor-' + file + '.json');
  }
  S.MotorTimeFiles = Object.freeze({ rows, model, download });
})(globalThis.HWMStudio);
