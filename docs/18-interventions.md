# 18. 한 시점에서 두 미래 계산하기

[데모](https://yj-yu.github.io/human-worldmodel/#world) · [연구 계획](17-action-world-model.md) · [구현](../src/human_worldmodel/studio3d/assets/hwm_session.js) · [재현 시험](../tests/world_session.cjs)

**이미 일어난 일을 그대로 두고 새 행동 하나가 다음 몇 분, 몇 시간에 미치는 영향을 계산한다.**
같은 행동도 위에 남은 음식, 운동 강도, 직전 밤의 수면, 실내 온도, 방광에 모인 양이 다르면 다른 결과를 낸다. 이 시뮬레이터에서 가능한 행동, 상태와 단위에는 [명시적인 범위](14-world-state.md)가 있다.
실제 개인의 반응을 식별한 임상 모델이나 치료 결정 도구로 사용할 수 없다.

## 재현 가능한 실험

저장소 루트에서 Node.js 22 이상으로 아래 코드를 실행할 수 있다. 입력의 `at`과 `advance`는 시뮬레이션 시작 이후의 분이다. 자정이 지나도 경과 시간은 돌아가지 않는다.

```js
const dir = './src/human_worldmodel/studio3d/assets/'
for (const name of ['food_data', 'foods', 'dynamics', 'session'])
  require(dir + 'hwm_' + name + '.js')
const { WorldSession: W } = globalThis.HWMStudio
const A = W.reset({ start: 8 * 60, n: 240, person: { renal: {} } })
A.apply('meal-1', { kind: 'meal', amount: 60, fat: 14, protein: 10, duration: 20 })
A.apply('walk-1', { kind: 'walk', at: 30, duration: 45, amount: 5 })
A.apply('void-1', { kind: 'void', at: 80, amount: 85 })
A.advance(45)
const B = A.branch(45, { stop: ['exercise'] })
B.apply('water-1', { kind: 'water', amount: 300 })
for (const world of [A, B]) {
  const { values, urinary } = world.advance(80)
  console.log(values.hr, values.glucose, values.bladder, urinary.sample)
}
```

A와 B는 45분 직전까지 같은 기록에서 출발한다. B는 걷기를 끝내고 물 300 mL를 마신다. 80분에 방광의 85%를 비우는 일정은 양쪽에 남긴다. `bladder`는 배뇨 **후** 남은 부피(mL)이며 `urinary.sample`에는 그때 나온 양과 포도당 농도가 있다. 질량/부피 백분율(% w/v)은 소변 100 mL에 들어 있는 포도당 g이다. 몸에 들어간 당분 중 배설된 비율과는 다르다.

위 설정에서 80분의 모의 검체는 다음과 같다. B는 수분량이 증가해 포도당이 조금 더 배출돼도 농도는 낮다. 숫자는 구현 확인용이며 실제 검체 측정값이 아니다.

| 일정 | 부피(mL) | 포도당(mg) | 농도(mg/dL) | % w/v |
|---|---:|---:|---:|---:|
| A 계속 걷기 | 139.40 | 6.030 | 4.326 | 0.00433 |
| B 걷기 중단 후 음수 | 144.91 | 6.055 | 4.178 | 0.00418 |

이 예는 두 가지를 함께 바꾼 비교다. 각각의 효과를 분리하려면 A에서 운동만 멈춘 분기와 물만 마신 분기를 추가로 만든다. 전체 조합과 단일 변경의 차이로 모델 내 상호작용을 조사할 수 있다. 모델에서 나온 차이를 실제 인과 효과로 해석할 수는 없다.

## 경계 시각과 상태

- `reset({ person, events, start, n, at, assumptions })`이 일정과 단위를 확인한다. `start` 기본값은 08시, `at`은 0분, 최대 범위는 24시간이다. `n`은 최소 계산 길이다. 사건을 추가할 때 회복 시간을 확보하려고 늘어날 수 있다. `renal: {}`는 기본 신장 설정으로 혈당 계산에도 배설량을 반영한다. 오래된 일정의 설정 생략과 차이가 있다.
- `apply(id, action, guesses)`는 유효성 검사를 통과해야만 기록을 바꾼다. `at`을 생략하면 현재 시점이다. 같은 ID와 같은 사건의 재전송은 `false`를 반환하고, 해당 ID로 내용을 바꾸면 오류다. `sleep`은 직전 밤의 이력이라 초기 조건에서만 정한다.
- `advance(t)`로 앞으로 진행하고 `view(t)`로 그동안의 상태를 읽는다. `forecast(t)`는 시계를 옮기지 않고 알려진 일정에 조건부로 예측한다. 심박과 누적 이동량은 적분된 값이며 현재 순간의 기온, 열 요구량과 배뇨는 해당 분부터 달라질 수 있다. 동작은 그 시점에 실제로 진행 중인 활동과 경과 시간을 받는다.
- `branch(t)`는 예정된 일까지 유지한다. `stop: ['exercise']`, `['heat']`, `['stress']`는 지정한 종류의 진행 중 사건만 끝낸다. `replace: true`는 진행 중인 운동·기온·스트레스를 끝내고 그 시점부터의 예정표를 지운다. 시작된 음식과 음료는 이전의 속도로 마무리한다. 이미 들어온 양을 바꾸지 않기 위해 섭취 중단은 아직 지원하지 않는다.
- `intervene(run, t, { mode, events, stop })`는 기존 브라우저 일정에 `add`, `replace`, `stop` 중 하나를 적용한다. 양쪽의 시작 시각, 길이와 인체 매개변수를 일치시킨 뒤 **분기 전 27개 지표의 모든 분 값이 하나라도 다르면 비교를 중단한다**. `first`는 차이가 처음 나타난 분이고, `differences[key].max`는 절댓값이 가장 큰 B−A의 부호 있는 차이다.
- `schedule()`은 복제된 인체 설정·일정·시각을 돌려준다. 새 세션에 전송 ID나 관측값은 복원하지 않는다. 실측을 담은 상태는 메모리에서만 유지한다.

계산기는 현재 1분 단위 사건 기록을 처음부터 결정론적으로 재생한다. 앞부분을 자르거나 혈당만 복제하지 않는다. 이 방식으로 식사별 위·소장 잔량, 진행 중인 흡수, 회복, 수분·포도당의 이동 지연과 이전 배뇨 잔량을 재구성한다. 검사는 `node tests/world_session.cjs`로 실행한다.

## 학습할 상태와 관측의 구분

`observe({ method: 'CGM', unit: 'mg/dL', minute: 45, value: 109 })`는 현재 시각의 연속혈당센서 값만 받는다. 위 예제의 A가 45분일 때 호출하면 `forecast(80).sensor.value`에는 새 예측이 나온다. 센서와 모델의 차이를 45분 시간 상수로 감쇠시킨다. 이 방식은 [식후 연구의 보조 분석](../tools/evidence/MEAL_LEARNING.md)에서 출발한 후보이며 연속 행동에서 검증되지 않았다. 20–600 mg/dL는 입력 형식 검사 범위다.

관측은 `sensor`에만 반영한다. 혈장·인슐린·여과·소변 양을 한 점으로 덮어쓰지 않는다. 관측 이전에 만든 분기는 이후 센서 값을 알 수 없다. 새 분기에서는 해당 시점까지의 관측만 복사한다. 같은 분에 다른 값을 보내면 오류다.

다음 단계는 같은 시점까지 같은 관측을 허용한 여러 모델을 독립된 사람·기간에서 비교하는 것이다. 센서 잔차만 줄었는지, 물질수지와 독립적인 내부 관측의 오차도 줄었는지 따로 보고한다. [학습과 논문 계획](17-action-world-model.md)을 따른다.
