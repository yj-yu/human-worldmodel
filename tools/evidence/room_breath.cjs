/* Public synthetic apartment, no external files or saved user data.
 * Default: print a one-face perturbation table. With --fields: send
 * minute samples and fluxes to the independent time-integrator check. */
'use strict';
const assert = require('node:assert/strict');
for (const part of [
  'math food_data foods dynamics session prompt home_map home_sun home_outdoor home_day home_air home_particles home_hob',
  'response response_language home_intent home_response home_command home_compare home_living home_tasks',
  'breath_data pedal_data pedal_model lung_model home_player home_mesh home_room home_cup home_serving home_noodles home_kitchen home_tray',
  'home_footsteps walkway_motion home_gait home_pedal chair_motion home_chair bed_motion home_bed home_quilt home_sneaker home_jaw home_avatar',
  'home_reach home_wash home_dishes home_hob_render home_typing home_breath home_clip home_journey home_uroflow home_bath home_branch time_use_data prior_duration_data',
  'home_rhythm home_archive home_overnight meal_model pathway specimen home_trace home_intake home_actor home_room_flow home_air_replay home_air_volume home_air_map',
])
  for (const name of part.split(' '))
    require('../../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');

const S = globalThis.HWMStudio,
  H = S.HomeDay,
  J = S.HomeJourney;
const room = { sky: 'clear', lights: 'auto' };
const player = S.HomePlayer.initial();
const analyze = S.ScenarioPrompt.parse;
const read = (s, day = H.initial()) => S.HomeCommand.read(s, { ...room, day }, analyze);
async function trackOf(s, day = H.initial()) {
  const request = await read(s, day);
  return J.build(
    request.setup?.day ?? day,
    player,
    request.jobs.map((job) => ({ job })),
  );
}

const V = S.HomeAirReplay,
  R = S.HomeRoomFlow,
  T = R.mesh();
const A = S.HomeAir,
  P = S.HomeParticles;

const request = '서울 초미세먼지 2021-12-07, 창문 열고 실내 자전거 100W 10분 타고 소파에서 20분 쉬기';
const neighbors = Array.from(T.x, (_, i) => [i]);
for (let e = 0; e < T.from.length; e++) {
  const a = T.from[e],
    b = T.to[e];
  neighbors[a].push(b);
  neighbors[b].push(a);
}
function envelope(s, probe) {
  let lo = 0,
    hi = 0;
  for (let i = 0; i < s.rows.length; i++) {
    // Use only open faces. Each occupied cell may be displaced by at
    // most one neighbour independently in each minute, with no path constraint.
    const v = neighbors[s.rows[i].source].map((x) => s.actual[i + 1].inspired[x] - s.actual[i].inspired[x]);
    lo += Math.min(...v);
    hi += Math.max(...v);
  }
  const last = s.actual.at(-1);
  const fixed = neighbors[probe].map((i) => last.inspired[i]);
  return [
    last.breath.path,
    lo,
    hi,
    last.inspired[probe],
    Math.min(...fixed),
    Math.max(...fixed),
    s.other.at(-1).breath.path,
    last.breath.box,
  ];
}
function dump(obj) {
  console.log(JSON.stringify(obj, (_, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v)));
}
async function main() {
  const full = process.argv[2] === '--fields';
  const day = H.initial({
    person: {
      mass: 71.92,
      height: 175,
      hr: 57.31,
      glucose: 88.9,
      fitness: 44,
      flow: 3.7,
      renal: S.Dynamics.kidney(),
    },
  });
  const route = await trackOf(request, day);
  const station = V.sensor(-0.965, 1.53, -2.876).index;
  assert.equal(route.day.at, 30);
  if (full) {
    const { from, to, g, volume } = T;
    dump({
      from,
      to,
      g,
      volume,
      station,
      initial: P.read(day).indoor,
      ppm: A.read(day).ppm,
      outside: A.outside,
      background: A.background,
      penetration: P.penetration,
      surface: P.surface,
    });
  } else
    console.log(
      'diffusion inlet route route_min route_max fixed fixed_min fixed_max closed one_room face_cell face_blended',
    );
  for (const d of [0.004, 0.012, 0.036])
    for (const reverse of [false, true]) {
      const s = V.create(route, d, reverse);
      s.advance();
      const summary = envelope(s, station);
      if (!full) {
        const { cell, blend } = s.actual.at(-1).breath;
        console.log(d, reverse ? 'upper' : 'lower', ...[...summary, cell, blend].map((v) => v.toFixed(4)));
        continue;
      }
      const { F, inlet, outlet } = s.frame(0).field;
      const rows = s.rows.map((r) => [r.litres0, r.litres1, r.outdoor, r.source]);
      assert(
        s.rows.every(
          (r) =>
            r.room.opening === 100 &&
            r.room.maxAch === 3 &&
            r.room.cadr === 0 &&
            r.outdoor === s.rows[0].outdoor,
        ),
      );
      const { steps } = R.transport(s.rows[0].room, d, reverse);
      const trace = s.actual.map((a) => [a.pm, a.inspired, a.breath.path, a.breath.minute]);
      const probes = s.rows.map(({ face }, i) => {
        const { cell, blend } = s.actual[i + 1].breath;
        return { anchor: face.cell, weights: face.weights, cell, blend };
      });
      const sources = s.rows.map((r) => [r.first, r.last]);
      const gas = s.actual.slice(1).map((a) => a.co2);
      dump({ d, reverse, steps, F, inlet, outlet, rows, trace, summary, probes, sources, gas });
    }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
