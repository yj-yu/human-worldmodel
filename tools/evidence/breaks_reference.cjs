// Frozen reference paths for BREAKS_PROTOCOL.md. No observations are passed in.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const origin = path.join(__dirname, '../../src/human_worldmodel/studio3d/assets');
const files = {
  dynamics: '90796ff79d5a3be589510899f87f8ce850c9b24a38ffbe56573a630ecd21a0e4',
  rollout_data: '24d5090bf089b06610087a5c8e33a0d8d2aeaccb641add6892ff04760b746e83',
  rollout: '6d8bedd9c81278a24dcb008e8d5fbec217a451bfa1b36f350743eadbc1518b35',
  rollout_world: '4df004e6fd6caaed9a136df909669121c4bff8fc1bb71eb0d4b8974c3c702dd0',
};
for (const [key, expected] of Object.entries(files)) {
  const dir = ['dynamics', 'rollout', 'rollout_world'].includes(key) ? path.join(__dirname, 'frozen') : origin;
  const file = path.join(dir, 'hwm_' + key + '.js');
  assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'), expected);
  require(file);
}
const { Dynamics: D, WorldRollout: R } = globalThis.HWMStudio;
const fork = 120;
const times = [60, 120, 180];
const sessions = [0, 3.2, 6].map((speed) => {
  const walk = (t, amount) => D.makeEvent('walk', fork + t, { amount, grade: 0, duration: 5 });
  const actions = [walk(-5, 3.2)];
  if (speed) for (const t of [50, 100, 150]) actions.push(walk(t, speed));
  const run = D.plan({ age: 27, mass: 73.3 }, actions, fork + 185, 480 - fork);
  return { run, prediction: R.fromRun(run, fork) };
});
const [rest, light, moderate] = sessions.map((s) => s.prediction);
for (const other of [light, moderate]) {
  assert.deepEqual(rest.history, other.history);
  assert.deepEqual(rest.state, other.state);
}
assert.deepEqual(light.log.future, moderate.log.future);
assert.deepEqual(light.values, moderate.values);
assert.notDeepEqual(light.log.future, rest.log.future);
assert.deepEqual(
  light.log.future.flatMap((bin, i) => (bin.walk ? [i * 5] : [])),
  [50, 100],
);
const group = (field, offsets) =>
  sessions.map(({ run }) =>
    times.map((t) => offsets.reduce((a, d) => a + run.data[field][fork + t + d], 0) / offsets.length),
  );
console.log(
  JSON.stringify({
    sha256: files,
    equal_gru_steps: light.values.length,
    gru: sessions.map(({ prediction }) => times.slice(0, 2).map((t) => prediction.values[t / 5 - 1][1])),
    fixed: {
      sbp: group('sbp', [0]),
      hr: {
        closing: group('hr', [-4, -3, -2, -1, 0]),
        point: group('hr', [0]),
        following: group('hr', [1, 2, 3, 4, 5]),
      },
    },
  }),
);
