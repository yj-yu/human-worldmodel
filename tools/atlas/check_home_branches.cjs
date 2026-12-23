/* Run with node tools/atlas/check_home_branches.cjs from a checkout.
 * Compare the projected minute ledger against the scene used at the
 * same clock time, backwards and on both sides. No clinical inference. */
'use strict';
const path = require('node:path');
const assert = require('node:assert/strict');
for (const part of [
  'food_data foods dynamics session prompt home_map home_sun home_outdoor home_day home_air home_particles home_hob home_tray',
  'response response_language home_intent home_response home_command home_compare home_living home_tasks',
  'breath_data pedal_data pedal_model lung_model home_player home_footsteps home_mesh home_hob_render',
  'home_pedal home_serving home_cup home_dishes home_wash home_breath home_typing home_clip home_journey home_reach',
  'walkway_motion home_gait chair_motion home_chair home_uroflow home_bath home_branch time_use_data prior_duration_data',
  'home_rhythm home_archive bed_motion home_bed',
])
  for (const name of part.split(' '))
    require(path.resolve(__dirname, '../../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js'));

const S = globalThis.HWMStudio,
  H = S.HomeDay,
  J = S.HomeJourney,
  U = S.HomeBranch;
const room = { sky: 'clear', lights: 'auto' };
const player = S.HomePlayer.initial();
const analyze = S.ScenarioPrompt.parse;
const original = [
  '초코파이 한 상자 먹고 한 시간 뒤 쉬를 할 때 소변 당분 비율도 보여줘',
  '수면 1시간',
  '창문 80% 열고 물 250mL 마시고 10분 쉬기',
  '라면 끓이고 12분 뒤 먹기',
  '냉장고에서 사과 두 개 꺼내서 식탁에서 먹고 10분 설거지',
  '물 250mL 마시고 30분 뒤 소변 보고 40분 뒤 소변',
  '커피 100mg 마시고 40분 쉬기',
  '초코파이 한 상자를 먹다가 혈당이 95를 넘으면 그만 먹고 한 시간 뒤 소변',
  '물 300ml 마시고 방광이 180ml가 넘으면 소변',
  '실내 자전거 100W 10분 타기',
];
const changes = [
  '물 250mL 마시고 한 시간 뒤 소변',
  '20분 쉬기',
  '실내 32도, 자전거 100W로 20분 타고 10분 쉬기',
  '오전 아홉 시에 소변',
  '창문 열고 45분 쉬기',
  '사과 한 개 먹고 10분 설거지',
  '20분 알아서 생활해',
  '평일처럼 30분 알아서 생활해',
  '라면 한 그릇 끓여 먹고 10분 뒤 소변',
  '물 250mL 마시고 소변',
];
let seed = 428245;
function uniform() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const stats = { attempted: 0, accepted: 0, clockLimit: 0, values: 0, walking: 0, archives: 0 };
function archive(day, pose) {
  const store = (d) => S.HomeArchive.dump({ day: d, player: { ...player, ...pose }, ...room });
  const raw = store(day);
  assert.equal(store(S.HomeArchive.load(raw).day), raw);
  stats.archives++;
}
async function check(track, seconds, text) {
  const point = U.checkpoint(J.sceneAt(track, seconds));
  const snapshot = () =>
    JSON.stringify([point.day.log, point.day.events, track.day.log, track.day.run.samples, point.player]);
  const before = snapshot();
  archive(point.day, point.player);
  stats.attempted++;
  let result;
  try {
    result = await U.project(track, point, text, { analyze, weather: room });
  } catch (err) {
    // If 09:00 has passed, tomorrow's 09:00 exceeds the 08:00 start + 24 h.
    assert.equal(text, '오전 아홉 시에 소변');
    assert(point.day.at > 60);
    assert.equal(err.message, 'time');
    stats.clockLimit++;
    assert.equal(snapshot(), before);
    return;
  }
  const next = result.pair[1].track;
  archive(next.day, J.sceneAt(next, next.seconds).scene);
  stats.accepted++;
  for (const side of result.pair)
    for (let at = result.end; at >= result.start; at--) {
      const { frame } = U.sample(side, at);
      assert.equal(frame.at, at);
      if (frame.clip.kind === 'walk') stats.walking++;
      for (const key of Object.keys(U.metrics)) {
        const v = H.value(frame.scene.shown, key);
        const expected = H.value(side.day, key, at);
        assert(Math.abs(v - expected) < 1e-7, 'minute ' + at + ' · ' + key + ' · ' + v + ' vs ' + expected);
        stats.values++;
      }
    }
  assert.equal(snapshot(), before);
}
async function main() {
  for (const raw of original)
    for (const m of [0, 72.9, 74.999]) {
      const day = H.walk(H.initial(), m);
      const { jobs } = await S.HomeCommand.read(raw, { day, ...room }, analyze);
      const track = J.build(
        day,
        player,
        jobs.map((job) => ({ job })),
      );
      for (let i = 0; i < 8; i++) {
        const time = i === 0 ? 0 : i === 1 ? track.seconds : track.seconds * uniform();
        const edit = changes[Math.floor(uniform() * changes.length)];
        try {
          await check(track, time, edit);
        } catch (err) {
          console.error({ raw, m, time, edit });
          throw err;
        }
      }
    }
  assert(stats.walking > 0 && stats.accepted > 200 && stats.clockLimit > 0);
  console.log(stats);
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
