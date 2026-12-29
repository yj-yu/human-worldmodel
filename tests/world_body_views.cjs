'use strict';
const assert = require('node:assert/strict');
for (const name of 'math food_data foods dynamics world_view body_sparks prompt gait_rig muscle_follow sole_support liver_data liver world'.split(' '))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { World: W, ScenarioPrompt: P } = globalThis.HWMStudio;
const camera = W.bodyRequest;
const at = (text, start = 480, now = 45) => W.bodyMinute(camera(text).text, start, now);
for (const [utterance, key, steps] of [
  ['전신으로 돌아가', 'state', []],
  ['전신에서 소화와 흡수 보기', 'digest', []],
  ['심장을 확대해 줘', 'chest', ['chest-heart']],
  ['심장 안쪽을 보여줘', 'chest', ['heart-four']],
  ['왼손목 맥파 보여줘', 'chest', ['pulse-open-22']],
  ['오른손목 맥파 보여줘', 'chest', ['pulse-open-8']],
  ['목동맥 맥파 보기', 'chest', ['pulse-open-15']],
  ['Show the right carotid pulse', 'chest', ['pulse-open-5']],
  ['신동맥 맥파 보여주세요', 'chest', ['pulse-open-36']],
  ['오른쪽 신장 맥파 보여줘', 'chest', ['pulse-open-38']],
  ['몸의 반응 보여줘', 'state', ['rx-open']],
  ['왼발 지면반력 보여줘', 'state', ['mv-open','mv-sole-L']],
  ['오른발 압력중심을 추적해줘', 'state', ['mv-open','mv-sole-R']],
  ['Show left foot load', 'state', ['mv-open','mv-sole-L']],
  ['Foot centre of pressure', 'state', ['mv-open','mv-sole-R']],
  ['오른발 압력중심 예측 보여줘', 'state', ['mv-open','mv-sole-R','mv-pf-lab']],
  ['왼발 경로 예측', 'state', ['mv-open','mv-sole-L','mv-pf-lab']],
  ['Show left foot path prediction', 'state', ['mv-open','mv-sole-L','mv-pf-lab']],
  ['Show body response', 'state', ['rx-open']],
  ['근위세뇨관 보여줘', 'state', ['tu-open']],
  ['포도당 재흡수를 보여주세요', 'state', ['tu-open']],
  ['세뇨관 상피세포', 'state', ['tu-open', 'tu-cell']],
  ['SGLT2를 보여줘', 'state', ['tu-open', 'tu-sglt2']],
  ['SGLT2 결합부 보기', 'state', ['tu-open', 'tu-binding']],
  ['Show the SGLT2 binding site', 'state', ['tu-open', 'tu-binding']],
  ['Show glucose reabsorption', 'state', ['tu-open']],
  ['기체 교환', 'state', ['ga-open']],
  ['가스 교환 보여줘', 'state', ['ga-open']],
  ['숨 한 번 보여줘', 'state', ['ga-open']],
  ['모세혈관 보기', 'state', ['ga-open']],
  ['gas exchange', 'state', ['ga-open']],
  ['Show alveoli', 'state', ['ga-open','ga-sac']],
  ['폐포 단면', 'state', ['ga-open','ga-sac']],
  ['적혈구 보여줘', 'state', ['ga-open','ga-cell']],
  ['적혈구 두께', 'state', ['ga-open','ga-cell','ga-profile']],
  ['View the red cell section', 'state', ['ga-open','ga-cell','ga-profile']],
  ['배뇨 과정을 보여줘', 'state', ['vo-open']],
  ['소변 흐름 보기', 'state', ['vo-open']],
  ['Show urine flow', 'state', ['vo-open']],
  ['Open void replay', 'state', ['vo-open']],
  ['습도 비교해줘', 'state', ['ht-open', 'ht-mode-compare']],
  ['두 환경 비교해줘', 'state', ['ht-open', 'ht-mode-compare']],
  ['Compare climates', 'state', ['ht-open', 'ht-mode-compare']],
  ['Show humidity comparison', 'state', ['ht-open', 'ht-mode-compare']],
  ['피부 온도 보여줘', 'state', ['ht-open']],
  ['Show skin temperature', 'state', ['ht-open']],
  ['땀샘 단면 보여줘', 'state', ['ht-open', 'ht-mode-sweat']],
  ['Show sweat glands', 'state', ['ht-open', 'ht-mode-sweat']],
  ['땀 패치 보여줘', 'state', ['ht-open', 'ht-mode-patch']],
  ['Show sweat patch', 'state', ['ht-open', 'ht-mode-patch']],
  ['목 선풍기 보여줘', 'state', ['ht-open', 'ht-mode-fan']],
  ['Show arterial temperature', 'state', ['ht-open', 'ht-mode-vessels']],
  ['Show heat loss', 'state', ['ht-open', 'ht-mode-exchange']],
  ['피부 온도 실측 보여줘', 'state', ['ht-open', 'ht-mode-records']],
  ['근육 산소 보여줘', 'state', ['oxy-open']],
  ['혈중 젖산을 볼래', 'state', ['oxy-open']],
  ['허벅지 바깥쪽 산소 보여주세요', 'state', ['oxy-open', 'oxy-site-0']],
  ['허벅지 뒤쪽 산소 보기', 'state', ['oxy-open', 'oxy-site-1']],
  ['종아리 안쪽 산소 보여줘', 'state', ['oxy-open', 'oxy-site-2']],
  ['정강이 산소 보여줘', 'state', ['oxy-open', 'oxy-site-3']],
  ['Show leg blood vessels', 'state', ['oxy-open', 'oxy-mode-blood']],
  ['Show calf oxygen', 'state', ['oxy-open', 'oxy-site-2']],
  ['손 보여줘', 'state', ['hand-open']],
  ['전신에서 오른손으로 브이 해줘', 'state', ['hand-open', 'hand-act-B2', 'hand-body']],
  ['전신과 함께 주먹을 쥐어줘', 'state', ['hand-open', 'hand-act-B6', 'hand-body']],
  ['몸에서 손목을 펴줘', 'state', ['hand-open', 'hand-act-B14', 'hand-body']],
  ['Show the hand tendons on the body', 'state', ['hand-open', 'hand-mode-deep', 'hand-body']],
  ['Make a fist on the body', 'state', ['hand-open', 'hand-act-B6', 'hand-body']],
  ['Show me a fist on the body', 'state', ['hand-open', 'hand-act-B6', 'hand-body']],
  ['오른손으로 브이 해줘', 'state', ['hand-open', 'hand-act-B2']],
  ['엄지척 해 줘', 'state', ['hand-open', 'hand-act-B1']],
  ['손의 혈관 보여줘', 'state', ['hand-open', 'hand-mode-blood']],
  ['검지를 구부려 주세요', 'state', ['hand-open', 'hand-act-A1']],
  ['손목을 펴줘', 'state', ['hand-open', 'hand-act-B14']],
  ['물병 잡는 손 보여줘', 'state', ['hand-open', 'hand-act-C1']],
  ['Make a fist', 'state', ['hand-open', 'hand-act-B6']],
  ['show the hand tendons', 'state', ['hand-open', 'hand-mode-deep']],
  ['Please hold a pen', 'state', ['hand-open', 'hand-act-C9']],
  ['걸음 속도 비교 보여줘', 'state', ['pace-open']],
  ['아킬레스건 힘 비교해줘', 'state', ['pace-open']],
  ['아킬레스건 접지 시간 보여줘', 'state', ['pace-open', 'pace-time']],
  ['아킬레스건 탄성 에너지 보여줘', 'state', ['pace-open', 'pace-value-energy']],
  ['아킬레스건 변형률 보여줘', 'state', ['pace-open', 'pace-value-strain']],
  ['Compare Achilles forces at two speeds', 'state', ['pace-open']],
  ['Show Achilles strain', 'state', ['pace-open', 'pace-value-strain']],
  ['종아리 보여줘', 'state', ['achilles-open']],
  ['아킬레스건 최대 힘 보여줘', 'state', ['achilles-open', 'achilles-peak-force']],
  ['가자미근을 보여줘', 'state', ['achilles-open', 'achilles-mode-deep']],
  ['아킬레스건 길이 보여줘', 'state', ['achilles-open', 'achilles-peak-length']],
  ['종아리 근전도 보여줘', 'state', ['achilles-open', 'achilles-peak-emg']],
  ['Show the Achilles tendon', 'state', ['achilles-open']],
  ['Show peak calf EMG', 'state', ['achilles-open', 'achilles-peak-emg']],
  ['전신 혈류 보여줘', 'chest', ['pulse-open-map']],
  ['머리 혈류 보기', 'chest', ['pulse-open-map0']],
  ['양팔 혈류 보여 줘', 'chest', ['pulse-open-map1']],
  ['복부 혈류 보여줘', 'chest', ['pulse-open-map2']],
  ['신장 혈류 보여줘', 'chest', ['pulse-open-map3']],
  ['골반 혈류 보기', 'chest', ['pulse-open-map4']],
  ['양다리 혈류 보여주세요', 'chest', ['pulse-open-map5']],
  ['Show regional blood flow', 'chest', ['pulse-open-map']],
  ['Show the kidney blood flow', 'chest', ['pulse-open-map3']],
  ['Show leg blood flow', 'chest', ['pulse-open-map5']],
  ['복강동맥 맥파 보여줘', 'chest', ['pulse-open-29']],
  ['오른쪽 다리 맥파 보여줘', 'chest', ['pulse-open-50']],
  ['Show the left pelvic pulse', 'chest', ['pulse-open-45']],
  ['심장에서 발목까지 보여줘', 'chest', ['pulse-open-48']],
  ['Show the right ankle pulse', 'chest', ['pulse-open-54']],
  ['심장 단면 보기', 'chest', ['heart-four']],
  ['심실 단축면 보여주세요', 'chest', ['heart-short']],
  ['심장 판막 보여 줘', 'chest', ['heart-valves']],
  ['심방과 심실 보기', 'chest', ['heart-casts']],
  ['관상동맥 보여줘', 'chest', ['heart-surface']],
  ['Show me inside the heart.', 'chest', ['heart-four']],
  ['Open the heart valves', 'chest', ['heart-valves']],
  ['기도를 보여주세요', 'chest', ['chest-airway']],
  ['들숨 끝 보여 줘!', 'chest', ['chest-in']],
  ['위 내벽을 보여줘', 'digest', ['digest-wall', 'digest-open']],
  ['위벽 열어줘', 'digest', ['digest-wall', 'digest-open']],
  ['간문맥 보기', 'digest', ['digest-portal']],
  ['Show the portal vein', 'digest', ['digest-portal']],
  ['문맥 가지 보여줘', 'state', ['hv-open', 'hv-vessels']],
  ['간소엽 문맥 보기', 'state', ['hv-open', 'hv-vessels']],
  ['간 대사 지표 보여줘', 'state', ['readout-hepatic']],
  ['간 연속 확대', 'state', ['hv-open', 'hv-lens']],
  ['뇌 MRI', 'state', ['brain-lab']],
  ['뇌 포도당', 'state', ['brain-lab']],
  ['뇌 단면 보여줘', 'state', ['brain-slice-lab']],
  ['운동 신호 재생 보여줘', 'state', ['brain-time-lab']],
  ['운동 신호 실험', 'state', ['brain-time-edit-lab']],
  ['운동 신호 검증', 'state', ['brain-time-study-lab']],
  ['show motor replay', 'state', ['brain-time-lab']],
  ['open edit motor cues', 'state', ['brain-time-edit-lab']],
  ['운동 지도 보여줘', 'state', ['brain-motor-lab']],
  ['왼손 뇌 반응', 'state', ['brain-motor-0-lab']],
  ['오른발 운동 지도', 'state', ['brain-motor-3-lab']],
  ['운동 지도 검증', 'state', ['brain-motor-study-lab']],
  ['혀 fMRI', 'state', ['brain-motor-4-lab']],
  ['show right hand motor map', 'state', ['brain-motor-1-lab']],
  ['open left foot fMRI', 'state', ['brain-motor-2-lab']],
  ['open motor validation', 'state', ['brain-motor-study-lab']],
  ['뇌 포도당 비교해 줘', 'state', ['brain-study-lab']],
  ['show me brain glucose', 'state', ['brain-lab']],
  ['open brain slices', 'state', ['brain-slice-lab']],
  ['brain glucose study', 'state', ['brain-study-lab']],
  ['혈장 확대', 'state', ['plasma-lab']],
  ['포도당 수송체 보여줘', 'state', ['tu-open', 'tu-sglt2']],
  ['포도당 수송체 GLUT3 보여줘', 'state', ['glut3-lab']],
  ['GLUT3', 'state', ['glut3-lab']],
  ['GLUT3 결합 자리', 'state', ['glut3-site-lab']],
  ['GLUT3 구조 비교해 줘', 'state', ['glut3-pair-lab']],
  ['포도당 수송체 전자밀도', 'state', ['glut3-density-lab']],
  ['show me the glucose transporter', 'state', ['tu-open', 'tu-sglt2']],
  ['show me the GLUT3 glucose transporter', 'state', ['glut3-lab']],
  ['compare GLUT3 structures', 'state', ['glut3-pair-lab']],
  ['open GLUT3 binding site', 'state', ['glut3-site-lab']],
  ['show GLUT3 density', 'state', ['glut3-density-lab']],
  ['혈장 보기', 'state', ['plasma-lab']],
  ['포도당 분자', 'state', ['plasma-lab']],
  ['포도당 유입 검증', 'state', ['appearance-lab']],
  ['show me plasma glucose', 'state', ['plasma-lab']],
  ['glucose appearance study', 'state', ['appearance-lab']],
  ['show me liver zoom', 'state', ['hv-open', 'hv-lens']],
  ['간 글리코겐 저장량 보기', 'state', ['hv-open', 'hv-glycogen']],
  ['글리코겐 사슬', 'state', ['hv-open', 'hv-glycogen', 'hv-branch']],
  ['show me glycogen chains', 'state', ['hv-open', 'hv-glycogen', 'hv-branch']],
  ['췌장 보여줘', 'digest', ['digest-pancreas']],
  ['Please show me the pancreatic duct.', 'digest', ['digest-duct']],
  ['배뇨 전 방광을 보여 줘', 'tract', ['tract-before', 'tract-bladder']],
  ['Zoom in on the kidney', 'tract', ['tract-kidney']],
  ['실시간 전신 보여줘', 'state', ['mv-open']],
  ['두 전신 비교 보여줘', 'state', ['mv-open', 'mv-duo-open']],
  ['전신 비교해줘', 'state', ['mv-open', 'mv-duo-open']],
  ['Compare walking speeds', 'state', ['mv-open', 'mv-duo-open']],
  ['휴식과 비교해줘', 'state', ['mv-open', 'mv-duo-omit']],
  ['Compare with rest', 'state', ['mv-open', 'mv-duo-omit']],
  ['Show body in motion', 'state', ['mv-open']],
  ['심박수 회복 보여줘', 'state', ['rt-open']],
  ['운동 후 회복 비교해줘', 'state', ['rt-open']],
  ['회복 곡선', 'state', ['rt-open']],
  ['Compare post-exercise recovery curves', 'state', ['rt-open']],
  ['Show heart rate recovery', 'state', ['rt-open']],
  ['식사 표식 보여줘', 'state', ['ol-open']],
  ['요당의 출처', 'state', ['ol-open']],
  ['요약 지표 보여줘', 'state', ['readout-overview']],
  ['식후 대사 보여줘', 'state', ['readout-metabolism']],
  ['Show urinary readings', 'state', ['readout-urine']],
  ['Show circulation readings', 'state', ['readout-heart']],
  ['호흡 지표 보여줘', 'state', ['readout-breathing']],
  ['운동 지표 보여줘', 'state', ['readout-activity']],
  ['수분 지표 보여줘', 'state', ['readout-water']],
  ['발한 지표 보여줘', 'state', ['readout-cooling']],
  ['Show sleep readings', 'state', ['readout-sleep']],
  ['심장 깊이 보여줘', 'state', ['dp-open']],
  ['Show me the depth view', 'state', ['dp-open']],
  ['콩팥 깊이 보여줘', 'state', ['dp-site-FJ3147']],
  ['폐 깊이 보여줘', 'state', ['dp-site-lung-right-upper']],
  ['Show bladder depth', 'state', ['dp-site-FJ3149']],
  ['췌장 깊이 보여줘', 'state', ['dp-site-FJ2629']],
  ['위팔 깊이 보여줘', 'state', ['dp-site-FJ1512']],
  ['소장 깊이 보여줘', 'state', ['dp-site-FJ2616']],
  ['종아리 깊이 보여줘', 'state', ['dp-site-FJ1397']],
  ['뇌 깊이 보여줘', 'state', ['dp-site-FJ1833']],
  ['왼쪽 콩팥 깊이 보여줘', 'state', ['dp-site-FJ3145']],
  ['Show right kidney depth', 'state', ['dp-site-FJ3147']],
  ['대동맥 깊이 보여줘', 'state', ['dp-site-FJ3411']],
  ['Show stomach depth', 'state', ['dp-site-FJ2564']],
  ['간 깊이 보여줘', 'state', ['dp-site-FJ2824']],
  ['Show thigh depth', 'state', ['dp-site-FJ1433']],
  ['Show the meal tracer', 'state', ['ol-open']],
  ['Show the bladder after voiding', 'tract', ['tract-after', 'tract-bladder']],
  ['비뇨기 보기', 'tract', []],
  ['방광 단면 보여줄래?', 'tract', ['tract-slice']],
]) {
  const result = camera(utterance);
  assert.deepEqual(result, { text: '', view: { key, steps } }, utterance);
  assert.ok(Object.isFrozen(result.view) && Object.isFrozen(result.view.steps));
  assert.equal(at(utterance), 45);
}
// These belong to other parsers, or contain qualifiers that must never be dropped.
for (const text of [
  '물 400mL 마시고 방광이 200mL 차면 소변',
  '초코파이 한 상자 먹고 한 시간 뒤 소변',
  '다리 혈관 이상 보여줘',
  '심장이 아픈데 회복 보여줘',
  '회복이 느려',
  'show recovery after chest pain',
  'exercise recovered',
  '회복 수치가 80 이상으로 나오게 보여줘',
  '체온 39도인데 피부 온도 보여줘',
  '피로할 때 근육 산소 보여줘',
  '체온이 너무 높아 두 환경 비교해줘',
  'compare humidity with my last symptom',
  'show my blood lactate at 230 W',
  '위장 운동',
  '위염 보여줘',
  '심장이 아픈데 보여줘',
  '심장에 통증이 있을 때 심장 보여줘',
  '췌장 질환 보여줘',
  '왼손목 통증 맥파 보여줘',
  '혈류가 느리면 신장 혈류 보여줘',
  '신장 혈류 이상 보여줘',
  'show leg blood flow after a blood clot',
  'show the right wrist pulse with heart failure',
  '집에서 위 내벽 보여줘',
  '위 내벽 20분 보여줘',
  '방광이 200mL면 보여줘',
  'show lungs with COPD',
  'show the stomach lining 20 min',
  'bladder pain show bladder',
  'walk 12 min and show lungs in 3D 3 min later',
  'show my lungs',
  'study the heart',
  'show the pancreatic duct and delete events',
  '위 내벽 보여줘 그리고 15분 달리기',
  'a'.repeat(P.MAX_LENGTH) + ', 위 내벽 보여줘',
  '',
  null,
])
  assert.equal(camera(text), null, text);
for (const [utterance, text] of [
  ['시속 5km로 5분 걷고 회복 비교', '시속 5km로 5분 걷고'],
  ['5분 달리고, 운동 후 회복 비교해줘', '5분 달리고'],
  ['30분 걷고 회복 보여줘', '30분 걷고'],
  ['walk 5 minutes, show recovery', 'walk 5 minutes'],
]) assert.deepEqual(camera(utterance), {text, view:{key:'state',steps:['rt-open']}});
for (const [utterance, text] of [
  ['시속 5km로 5분 걷고 실시간 전신 보여줘', '시속 5km로 5분 걷고'],
  ['5분 걷고 10분 뒤 3분 달리고 전신 움직임 보여줘', '5분 걷고 10분 뒤 3분 달리고'],
  ['walk 5 minutes and then show live motion', 'walk 5 minutes'],
]) assert.deepEqual(camera(utterance), {text, view:{key:'state',steps:['mv-open']}});
for (const [phrase, text, step] of [
  ['시속 5km로 5분 걷고 두 전신 비교', '시속 5km로 5분 걷고', 'mv-duo-open'],
  ['walk 5 minutes and then compare with rest', 'walk 5 minutes', 'mv-duo-omit'],
]) assert.deepEqual(camera(phrase), {text, view:{key:'state',steps:['mv-open',step]}});
for (const [phrase, text, id] of [
  ['시속 5km로 5분 걷고 오른쪽 가자미근을 추적해줘', '시속 5km로 5분 걷고', 'FJ1437'],
  ['walk 5 minutes then follow the right soleus', 'walk 5 minutes', 'FJ1437'],
  ['왼쪽 앞정강근 따라가줘', '', 'FJ1439M'],
  ['오른쪽 대둔근 근전도 보여줘', '', 'FJ1418'],
  ['show left tibialis anterior', '', 'FJ1439M'],
  ['track the soleus', '', 'FJ1437'],
]) assert.deepEqual(camera(phrase), {text, view:{key:'state',steps:['mv-open','mv-layer-muscle','mv-pick-'+id]}});
for (const phrase of ['track the left soleus', '왼쪽 가자미근 추적해줘', 'track the glucose'])
  assert.equal(camera(phrase),null);
assert.equal(at('10분 뒤에 심장 확대해줘'), 55);
assert.equal(at('오전 9시 20분에 위 내벽 보여줘'), 80);
assert.equal(at('1시간 반 뒤에 소화관 보기'), 135);
assert.equal(at('20 minutes later, show the pancreatic duct'), 65);
assert.equal(at('15분 전 방광 보기'), 30);
assert.equal(at('at 12:30 am, show me the heart', 23 * 60, 0), 90);
assert.equal(at('1분 전 방광 보기', 480, 0), -1);
assert.throws(() => at('25시에 심폐 보기'), RangeError);
for (const [text, minute, events] of [
  [
    '초코파이 한 상자 먹고 한 시간 뒤에 소변, 위 내벽 보여줘',
    80,
    [
      ['meal', 0],
      ['void', 80],
    ],
  ],
  [
    '초코파이 한 상자 먹고 한 시간 뒤에 소변, 몸의 반응 보여줘',
    80,
    [
      ['meal', 0],
      ['void', 80],
    ],
  ],
  ['초코파이 한 상자 먹고 한 시간 뒤 위 내벽 보여줘', 80, [['meal', 0]]],
  [
    '초코파이 한 상자 먹고 한 시간 뒤에 소변, 혈장 확대',
    80,
    [
      ['meal', 0],
      ['void', 80],
    ],
  ],
  ['초코파이 한 상자 먹고 한 시간 뒤에 소변, 뇌 포도당', 80, [['meal', 0], ['void', 80]]],
  ['물 400mL 마시고 1시간 뒤에 방광 단면 보여줘', 60, [['water', 0]]],
  ['물 400mL 마시고 9시에 방광 단면 보기', 60, [['water', 0]]],
  ['20분 걷고 10분 뒤 심장 보여줘', 30, [['walk', 0]]],
  ['20분 걷고 10분 뒤 발목 맥파 보여줘', 30, [['walk', 0]]],
  ['20분 걷고 1분 뒤에 주먹 쥐어줘', 21, [['walk', 0]]],
  ['기온 32도 습도 60% 30분, 두 환경 비교해줘', 30, [['heat', 0]]],
  ['기온 32도 습도 60% 30분, 피부 온도 보여줘', 30, [['heat', 0]]],
  ['15분 걷고 혈액 온도 보여줘', 15, [['walk', 0]]],
  ['시속 5km로 5분 걷고 회복 비교', 5, [['walk', 0]]],
  ['walk 5 minutes, show recovery', 5, [['walk', 0]]],
  ['5분 걷고 10분 뒤 3분 달리고, 회복 비교해줘', 18, [['walk', 0], ['run', 15]]],
  ['20분 걷고 심폐 보기', 20, [['walk', 0]]],
  ['walk 15 min, then show the lungs', 15, [['walk', 0]]],
  ['drink 250 ml of water, 20 min later, show bladder', 20, [['water', 0]]],
  ['Eat a box of Choco Pies then pee after one hour, show void replay', 80, [['meal', 0], ['void', 80]]],
  ['Eat a box of Choco Pies and pee one hour later, show urine flow', 80, [['meal', 0], ['void', 80]]],
  ['Eat a box of Choco Pies, wait for one hour, pee, show urine flow', 80, [['meal', 0], ['void', 80]]],
  ['초코파이 한 상자 먹고 한 시간 기다렸다가 소변, 배뇨 과정 보여줘', 80, [['meal', 0], ['void', 80]]],
  ['초코파이 한 상자 먹고 한 시간 뒤에 소변, 재흡수 보여줘', 80, [['meal', 0], ['void', 80]]],
  ['초코파이 한 상자 먹고 한 시간 뒤에 소변, 포도당 추적 보여줘', 80, [['meal', 0], ['void', 80]]],
  ['초코파이 한 상자 먹고 한 시간 뒤에 소변, 방광 깊이 보여줘', 80, [['meal', 0], ['void', 80]]],
  ['Eat a box of Choco Pies then pee after one hour, show meal tracer', 80, [['meal', 0], ['void', 80]]],
  ['Eat a box of Choco Pies then pee after one hour, show SGLT2', 80, [['meal', 0], ['void', 80]]],
  ['소변 보고 30분 뒤 방광 보여줘', 30, [['void', 0]]],
  ['Pee, then 30 min later, show bladder', 30, [['void', 0]]],
  ['Pee then wait 1 hour, show bladder', 60, [['void', 0]]],
  ['Drink 200 ml of water and void 50% after 30 minutes, show urine flow', 30, [['water', 0], ['void', 30]]],
]) {
  const request = camera(text);
  assert.equal(at(text), null);
  const plan = P.parse(request.text, { start: 480, inspectBody: true });
  assert.ok(plan.ok, text + ' ' + plan.error);
  assert.equal(plan.inspect, minute, text);
  assert.deepEqual(
    plan.events.map((e) => [e.kind, e.at]),
    events,
    text,
  );
  assert.equal(plan.view, undefined);
  assert.ok(!JSON.stringify(plan).includes(request.text));
}
const appended = P.parse(camera('walk 15 min and show the heart').text, {
  start: 480,
  after: 71,
  inspectBody: true,
});
assert.equal(appended.events[0].at, 71);
assert.equal(appended.inspect, 86);
for (const text of [
  '물 400000mL 마시고 방광 보기',
  '물 300mL 마시고 25시간 뒤에 방광 보기',
  'walk -600 min, show heart',
]) {
  const request = camera(text);
  assert.equal(W.bodyMinute(request.text, 480, 45), null);
  assert.equal(P.parse(request.text, { start: 480, inspectBody: true }).ok, false, text);
}

// On-body charts keep the pointwise extrema of BOTH schedules. The
// cursor uses elapsed minutes, even across a midnight or a flat line.
{
  const { BodySparks: C, Dynamics: D, WorldView: V } = globalThis.HWMStudio;
  for (const n of [1, 2, 207, 208, 209, 360, 788, 1439, 1440]) {
    const current = Float64Array.from({ length: n + 1 }, (_, t) => Math.sin(t * 0.03)),
      before = Float64Array.from({ length: n + 1 }, (_, t) => Math.cos(t * 0.07) * 2);
    const j = Math.floor(n / 3);
    current[j] = 117;
    before[j + 1] = -75;
    for (const row of [current, before]) {
      const points = C.retained(row);
      assert.ok(points.includes(j + (row === before ? 1 : 0)));
      assert.equal(points[0], 0);
      assert.equal(points.at(-1), n);
      assert.ok(points.length <= 417);
      assert.ok(points.every((t, i) => !i || t > points[i - 1]));
      if (n > 208)
        for (let c = 0; c < 104; c++) {
          const a = Math.floor((c * n) / 104),
            b = Math.floor(((c + 1) * n) / 104);
          const kept = points.filter((t) => t >= a && t < b).map((t) => row[t]);
          assert.equal(Math.min(...kept), Math.min(...row.slice(a, b)));
          assert.equal(Math.max(...kept), Math.max(...row.slice(a, b)));
        }
    }
    const profile = C.traces(current, before, 1);
    assert.equal(profile.x(0), 0);
    assert.equal(profile.x(n), 1);
    assert.equal(profile.x(j), j / n);
    assert.equal(profile.y(-75), 1);
    assert.equal(profile.y(117), 0);
    assert.ok(!/NaN|Infinity/.test(profile.now + profile.base));
  }
  assert.equal(C.traces([3, 3], [3, 3], 2).y(3), 0.5);
  assert.throws(() => C.traces([1], [1, 2], 0), RangeError);
  assert.throws(() => C.traces([1, NaN], [1, 2], 0), RangeError);
  const all = new Set();
  const extra = new Set();
  for (const [mode, config] of Object.entries(C.groups)) {
    if (!config.items) continue;
    const rows = C.markers({ readout: mode, preset: 'state' });
    assert.equal(rows.length, 4);
    const keys = rows.map((r) => r[0]);
    assert.ok(keys.includes(config.metric));
    assert.equal(new Set(keys).size, 4);
    for (const key of keys) {
      if (Object.hasOwn(C.derived, key)) {
        assert.equal(mode, 'hepatic');
        extra.add(key);
        for (const ko of [true, false]) {
          const l = V.strings(ko);
          assert.ok(C.pin(key, { l }).includes('detail-' + key));
          assert.ok(C.html(key, { l }).includes(l.t(...C.derived[key].label)));
          assert.ok(C.detail(key, null, { l }).includes('#world/liver/'));
        }
        continue;
      }
      all.add(key);
      assert.ok(V.palette[key] && D.metrics[key], key);
      for (const ko of [true, false]) {
        const l = V.strings(ko);
        assert.ok(C.label(key, l));
        assert.ok(C.html(key, { l }).includes(l.name(key)));
      }
    }
  }
  assert.deepEqual([...all].sort(), Object.keys(D.metrics).sort());
  assert.deepEqual([...extra].sort(), ['arrival', 'glycogen']);
}
