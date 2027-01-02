// SPDX-License-Identifier: MIT
// An intraday example from the host simulator, separate from the cohort study.
'use strict';

const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { createHash } = require('node:crypto');
const { strict: assert } = require('node:assert');

const output = process.argv[2];
if (!output) throw Error('Usage: node context.cjs EMPTY_OUTPUT_DIRECTORY');
const assets = resolve(__dirname, '../../../src/human_worldmodel/studio3d/assets');
function load(...names) {
  const files = {};
  for (const name of names) {
    const file = 'hwm_' + name + '.js';
    const source = join(assets, file);
    files[file] = createHash('sha256').update(readFileSync(source)).digest('hex');
    require(source);
  }
  return files;
}

function save(name, content) {
  writeFileSync(join(output, name), content, { flag: 'wx' });
}

function timeline() {
  const files = load('dynamics', 'tissue_signal');
  const { Dynamics: D, TissueSignal: T } = globalThis.HWMStudio;
  const meal = D.makeEvent('meal', 0, { amount: 60, gi: 0.65 });
  const ride = D.makeEvent('ergometer', 30, { amount: 100, duration: 30 });
  const minutes = 120;
  const start = 480;
  const tau = 9.7;
  function simulate(events) {
    const run = D.plan({}, events, minutes, start);
    const { blood, fluid } = T.trace(run, tau).path;
    const series = { bpm: [...run.data.hr], blood: [...blood], fluid: [...fluid] };
    for (const values of Object.values(series)) {
      assert.equal(values.length, minutes + 1);
      assert(values.every(Number.isFinite));
    }
    return series;
  }
  const rest = simulate([meal]);
  const cycling = simulate([meal, ride]);
  for (const key of Object.keys(rest)) {
    assert.deepEqual(rest[key].slice(0, ride.at), cycling[key].slice(0, ride.at));
  }
  const run = { synthetic: true, start, minutes, tau, meal, ride, rest, cycling, files };
  save('trajectory.json', JSON.stringify(run) + '\n');
}

function apartment() {
  const files = load('home_map', 'home_mesh', 'home_room');
  const { HomeMap, HomeMesh, HomeRoom } = globalThis.HWMStudio;
  const patches = HomeRoom.build({ outside: false });
  // Cut the internal partitions down to waist height for a readable section.
  const cut = HomeMesh.create();
  const [west, north, east, south] = HomeMap.extent;
  const partition = (a, b, x, z, h) => {
    cut.box((a + x) / 2, h / 2, (b + z) / 2, x - a, h, z - b, 0xf3eee1, 0, 0.012);
    cut.box((a + x) / 2, h + 0.015, (b + z) / 2, x - a, 0.03, z - b, 0x658293, 0, 0.006);
  };
  for (const wall of HomeMap.walls) partition(...wall, 1.03);
  partition(west, north - 0.11, east, north, 0.76);
  partition(east, north - 0.11, east + 0.11, south + 0.11, 1.29);
  partition(west - 0.11, north - 0.11, west, south + 0.11, 0.23);
  partition(west, south, east, south + 0.11, 0.23);
  patches.push(...cut.patches);
  HomeMesh.layout(patches, 2048, 13);
  // Plan view, with furniture and closed fridge, no ceiling or city.
  const room = patches.filter((p) => p.layer === 0 || p.layer === 5);
  const { vertices, indices } = HomeMesh.arrays(room);
  assert.equal(vertices.length % 13, 0);
  assert.equal(indices.length % 3, 0);
  assert(indices.every((i) => i < vertices.length / 13));
  const info = {
    files,
    anchors: { table: HomeMap.stations.table[1], bike: HomeMap.stations.bike[1] },
    sha256: createHash('sha256').update(vertices).update(indices).digest('hex'),
    byteOrder: require('node:os').endianness(),
    vertices: vertices.length / 13,
    triangles: indices.length / 3,
  };
  save('room.bin', Buffer.concat([Buffer.from(vertices.buffer), Buffer.from(indices.buffer)]));
  save('room.json', JSON.stringify(info) + '\n');
}

mkdirSync(output, { recursive: true });
timeline();
apartment();
