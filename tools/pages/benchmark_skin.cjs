// Compare a trusted local skin builder with the current one. See docs/119-first-frame.md.
'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const dir = path.resolve(__dirname, '../../src/human_worldmodel/studio3d/assets');
const current = path.join(dir, 'hwm_skin_model.js');

function load(filename) {
  require(path.join(dir, 'hwm_math.js'));
  require(path.join(dir, 'hwm_atlas_data.js'));
  require(filename);
  return globalThis.HWMStudio.Skin;
}

function measure(filename) {
  const skin = load(filename);
  const start = performance.now(),
    cpu = process.cpuUsage();
  const layers = skin.buildSkinModel(2678);
  const usage = process.cpuUsage(cpu);
  const elapsed = performance.now() - start;
  assert.equal(layers.size, 12);
  return {
    wallMs: elapsed,
    cpuMs: (usage.user + usage.system) / 1000,
    peakMiB: process.resourceUsage().maxRSS / 1024,
  };
}

function check(before, after, eccrine, coarse) {
  const build = (model) => (eccrine ? model.buildEccrineBlock(coarse) : model.buildSkinModel(2678, coarse));
  const a = build(before),
    b = build(after);
  assert.deepEqual([...a.keys()], [...b.keys()]);
  let vertices = 0,
    triangles = 0;
  const bytes = (v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
  for (const [key, { geometry: x, ...prev }] of a) {
    const { geometry: y, ...next } = b.get(key);
    assert.deepEqual(prev, next, key);
    assert.deepEqual(Object.keys(x), Object.keys(y), key);
    for (const field of Object.keys(x)) {
      const label = key + '.' + field;
      assert.equal(x[field].constructor, y[field].constructor, label);
      assert.ok(bytes(x[field]).equals(bytes(y[field])), label);
    }
    vertices += next.n;
    triangles += next.m;
  }
  return { eccrine, coarse, vertices, triangles };
}

function trial(filename) {
  return JSON.parse(execFileSync(process.execPath, [__filename, '--one', filename], { encoding: 'utf8' }));
}

function median(values) {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

function compare(baseline, rounds) {
  assert.ok(
    Number.isInteger(rounds) && rounds >= 0,
    'Pass an integer pair count (0 for geometry checks only)',
  );
  const before = load(baseline),
    after = load(current);
  const meshes = [];
  for (const eccrine of [false, true])
    for (const coarse of [false, true]) meshes.push(check(before, after, eccrine, coarse));
  const pairs = [];
  for (let i = 0; i < rounds; i++) {
    const pair =
      i % 2
        ? { after: trial(current), before: trial(baseline) }
        : { before: trial(baseline), after: trial(current) };
    pairs.push(pair);
  }
  const stats = {};
  if (rounds)
    for (const key of Object.keys(pairs[0].before)) {
      stats[key] = {
        before: median(pairs.map((r) => r.before[key])),
        after: median(pairs.map((r) => r.after[key])),
        lower: pairs.filter((r) => r.after[key] < r.before[key]).length,
      };
    }
  return { node: process.version, meshes, pairs, stats };
}

if (process.argv[2] === '--one') {
  console.log(JSON.stringify(measure(process.argv[3])));
} else {
  assert.ok(process.argv[2], 'Usage: node tools/pages/benchmark_skin.cjs <baseline.js> [pairs]');
  console.log(JSON.stringify(compare(path.resolve(process.argv[2]), Number(process.argv[3] ?? 8)), null, 2));
}
