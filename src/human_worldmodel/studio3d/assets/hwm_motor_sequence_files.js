/* Export only signals that belong to the selected mode. A held-out
 * estimate is never a new measurement for a constructed instruction. */
(function (S) {
  'use strict';
  const M = S.MotorSequence;
  const regions = ['left_hand_pct', 'right_hand_pct', 'left_foot_pct', 'right_foot_pct'];
  const endpoints = ['hand_minus_foot_pp', 'left_minus_right_hand_pp', 'left_minus_right_foot_pp'];
  const fields = [...regions, ...endpoints];
  const names = (kind, columns = fields) => columns.map((x) => kind + '_' + x);
  const values = (v, length = 7) => (v ? v.map((n) => n.toFixed(8)) : Array(length).fill(''));
  function rows(state) {
    const { blocks, edit, index, at, observed, alpha, method } = state;
    const cues = M.commands(blocks),
      counts = M.support(cues);
    const rows = [
      [
        'frame',
        'start_s',
        'selected',
        'source',
        'schedule',
        'cue',
        'observed_people',
        ...names('observed'),
        ...names('observed_q1', endpoints),
        ...names('observed_q3', endpoints),
        ...names('heldout_learned'),
        ...names('heldout_fixed'),
        'all_training_history_matches',
        'local_method',
        'local_penalty',
        ...names('local'),
        ...names('local_reference'),
        ...names('edit_minus_reference', endpoints),
        'local_symmetric_left_minus_right_hand_pp',
      ],
    ];
    const beta = M.train(alpha),
      local = edit ? M.run(blocks, method, beta) : null,
      original = edit ? M.run(M.preset(index), method, beta) : null,
      symmetric = edit ? M.signed(blocks, M.handFilter(alpha)) : null;
    for (let i = 0; i < M.N; i++) {
      const o = edit ? null : observed[i],
        a = local?.[i],
        b = original?.[i];
      rows.push([
        i,
        ((M.step * i) / 10).toFixed(1),
        Number(i === at),
        edit ? 'simulation' : 'aggregate',
        index + 1,
        M.codes[cues[i]],
        o?.n ?? '',
        ...values(o?.observed),
        ...values(o?.q1, 3),
        ...values(o?.q3, 3),
        ...values(o?.learned),
        ...values(o?.fixed),
        counts[i],
        edit ? method : '',
        edit && method === 'learned' ? alpha : '',
        ...values(a),
        ...values(b),
        ...values(a && b ? [4, 5, 6].map((j) => a[j] - b[j]) : null, 3),
        edit ? symmetric[i].toFixed(8) : '',
      ]);
    }
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }
  function model({ blocks, index, method, alpha, edit }) {
    const training = M.T;
    return {
      format: 'HWM MSC motor filters 1',
      source: M.g.doi,
      plan: M.g.plan,
      inputManifest: M.g.sourceSha256,
      intendedUse:
        'Exploratory population simulation. Not an individual recording, assessment or prediction of ability.',
      training:
        'All 199 covered MSC motor scans in ten participants. Validation folds exclude person and order. The coefficients in this file use every eligible frame.',
      time: {
        unit: 'tenths of a second',
        frames: M.N,
        step: M.step,
        prehistory: 0,
        interval: 'start inclusive, end exclusive',
      },
      labels: M.codes,
      output: fields,
      regionOrder: M.g.cueOrder.slice(0, 4),
      blocks: blocks.map(([start, duration, code]) => ({ start, duration, code })),
      reference: {
        schedule: index + 1,
        blocks: M.preset(index).map(([start, duration, code]) => ({ start, duration, code })),
      },
      edited: edit,
      selected: method,
      penalty: alpha,
      intercept: 'first row, unpenalized',
      design:
        'One hot channels in labels[1:] order. Each lag lists all cues before the next lag, starting at lag 0. Rest contributes zeros.',
      window: training.window,
      learned: M.train(alpha),
      symmetric: {
        input: 'LHand 1, RHand -1, all other cues 0',
        output: endpoints[1],
        weights: M.handFilter(alpha),
      },
      current: training.weights.current,
      fixed: { kernel: training.kernel, weights: training.weights.fixed },
      pooled: {
        labels: ['Hand', 'Foot', 'Tongue'],
        weights: training.weights.pooled,
        penalty: training.lambda,
      },
      frozen: {
        source: 'OpenNeuro ds000114',
        step: 25,
        labels: ['Hand', 'Foot', 'Lips'],
        omitTongueAndTail: 350,
        weights: S.MotorTime.D.weights.learned,
      },
      sufficientStatistics: {
        gramLowerTriangleByRow: training.gram,
        cross: training.cross,
        histories: '[key, retained rows], base-6 codes, oldest first, padded with zeros',
        counts: training.histories,
      },
    };
  }
  function saveFile(save, s, key) {
    const csv = key === 'csv',
      name = csv ? (s.edit ? 'simulation' : 'schedule-' + (s.index + 1)) : key;
    const data = csv
      ? rows(s)
      : JSON.stringify(key === 'model' ? model(s) : { ...M.g, responseShape: M.D.shape }, null, 2) + '\n';
    save(
      new Blob([data], { type: csv ? 'text/csv;charset=utf-8' : 'application/json' }),
      'motor-msc-' + name + (csv ? '.csv' : '.json'),
    );
  }
  S.MotorSequenceFiles = Object.freeze({ rows, model, saveFile });
})(globalThis.HWMStudio);
