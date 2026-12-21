# 55. 입력을 수정하면서 같은 상태에서 미래를 비교하기

[학습 개요와 평가](54-learning.md) · [모델 코드](../src/human_worldmodel/learning/observer.py) · [일정과 기록](../src/human_worldmodel/learning/timeline.py) · [원자료부터 다시 학습](../tools/evidence/ARRIVAL.md#reproduction-and-credits) · [끼니별 정보에 대한 검증](../tools/evidence/ARRIVAL_SHIFT.md)

`Timeline` 하나가 한 사람의 기록과 예측을 가진다. `post`로 과거의 식사를 알려 주거나 미래 계획을 고치고, `fork`로 현재 상태를 복사하고, `observe`로 측정값을 준다. 각 단계에서 계산하는 값은 5분 구간의 센서 혈당(mg/dL)과 심박(bpm)이다. 다음 예제는 브르노 공개 자료로 훈련한 가중치를 사용하며 가상의 측정값을 넣는다.

## 실행

저장소 루트에서 `python -m pip install '.[forecast]'`로 설치한다. 학습된 공통 가중치는 패키지 안에 있고 예측은 NumPy로 로컬에서 계산한다. 학습에 필요한 PyTorch는 이 예제에서 쓰지 않는다.

```python
from human_worldmodel.learning.timeline import Activity, Meal, Timeline

# 가상의 센서 이력. 시작은 06:00, 120분은 08:00이다.
body = Timeline(6 * 60)
for end in range(5, 151, 5):
    body.advance(end)
    body.observe(end, glucose=98 + max(0, end - 130) * 0.6, pulse=66)

# 08:30에 아무 식사 기록 없이 09:00 센서값을 예측한다.
initial = body.issue(30)

# 그 직후 08:00부터 먹었던 식사를 입력한다.
body.post("food", Meal(start=120, duration=15, carbs=50, fat=14, protein=4))
revised = body.issue(30)

# 같은 상태에서 08:35에 걷기 시작한다는 가정을 별도로 비교한다.
quiet = body.fork().issue(30, with_plan=True)
walk = body.fork()
walk.post("movement", Activity(start=155, duration=20, kind="walk"))
planned = walk.issue(30, with_plan=True)
for label, pred in [("기록 전", initial), ("기록 후", revised), ("빈 계획", quiet), ("걷기 계획", planned)]:
    target = pred.points[-1]
    print(label, round(target.glucose, 2), round(target.pulse, 2))

# 본래 경로에서 09:00의 측정값을 09:10에 받는다.
body.advance(190)
for row in body.observe(180, glucose=130):
    print(row.serial, row.end, row.received, round(row.error, 2))

# 같은 코드와 모델로 재구성할 수 있다. 이 문자열에는 측정값도 들어 있다.
checkpoint = body.dump()
assert Timeline.load(checkpoint).forecasts == body.forecasts
assert not walk.scores
```

| 08:30에 09:00을 예측할 때 쓴 정보 | 혈당 | 심박 |
|---|---:|---:|
| 식사 기록을 아직 받지 못함 | 102.25 | 68.87 |
| 과거의 식사만 추가 | 107.98 | 71.41 |
| 앞으로 일정이 비었다고 명시 | 108.42 | 71.62 |
| 앞으로 걸을 일정이 있다고 명시 | 104.79 | 81.38 |

첫 두 행은 미래 일정을 숨겼다. 걷기 기록을 바꿨을 때의 차이를 보려면 미래 일지의 제공 여부까지 맞춘 **마지막 두 행**을 비교한다. 두 경로의 09:00 심박 예측이 9.76 bpm 다르다. 실제 운동의 효과로 볼 수 없다.

본래 경로의 두 예측은 09:10이 되어야 채점할 수 있다. 예측에서 관측 130을 뺀 오차는 −27.75와 −22.02 mg/dL다. 걷기 경로의 입력과 결과에는 이 값이 추가되지 않는다.

## 시간과 수정 규칙

- `start_minute`는 자정부터의 분이다. `advance`, `observe`, `issue`는 5분 경계를 사용한다. `end=180`은 경과 175분부터 180분 직전까지의 측정을 뜻한다. 도착 시각이 190이면 190분 이후의 새 예측에만 이 정보가 들어간다.
- 반복해서 같은 이름에 `post`하면 그 행동 전체가 교체된다. `walk.post("movement", Activity(155, 10, "walk"))`로 끝을 10분 앞당기거나 `walk.post("movement", None)`으로 없앤다. 이름은 기록을 찾는 데만 쓴다. 두 사건이 겹치면 같은 활동의 5분 점유율은 1에서 멈춘다. 활동은 `walk`, `run`, `cycle`, `strength`, `other`, `sleep`을 받는다.
- `Meal`의 단위는 분과 g이다. 반개방 구간의 겹치는 길이에 따라 각 영양소를 나눈다. 학습용 일지는 5분 칸에서 시작해 15분에 걸쳐 먹는다고 가정했다. 실제 시작 분과 기간도 지정할 수 있으며 다른 조건이면 예측의 `notes`에 표시한다.
- 기본 예측은 새 일정을 가리고 이미 시작한 식사의 남은 양을 전달한다. 진행 중인 운동은 미래 점유율을 가린다. `with_plan=True`는 현재까지 받은 일정 전체를 반영한다. `Timeline(360, diary=(True, False))`는 식사 기록만 제공하고 활동·수면을 가린다. 사용할 수 없는 종류의 행동을 추가하면 오류를 낸다.
- 혈당과 심박이 서로 다른 시각에 도착해도 된다. 같은 구간에 같은 센서의 값을 두 번 전달하면 최초 기록을 보존하고 오류를 낸다. `scores`에는 실제 도착한 신호와 목표 시각이 일치하는 예측만 남는다. `Timeline.load(checkpoint, through=145)`는 경과 145분까지 도착한 기록만 복구한다. 최대 31일 이력과 5~120분 예측을 다룬다.

## 신뢰 범위

한 시작 칸에서 합계가 탄수화물 150 g, 지방 60 g, 단백질 75 g을 넘으면 입력을 거절한다. 큰 식사를 억지로 여러 시각으로 쪼개 한도를 넘기지 않는다. 관측은 연구와 같은 40~400 mg/dL 및 35~220 bpm 범위를 사용한다. 이는 자료 필터이며 건강 기준이 아니다. 직전 두 시간에 센서별 18칸 미만이거나 마지막 구간의 값이 빠지면 경고가 붙는다.

`glucose_radius`와 `pulse_radius`는 중앙 90%를 목표로 한 구간의 반폭이다. 이력 부족과 새로운 조건, 기기나 기관이 다른 경우에는 실제 포함률이 달라진다. [실측 비교](../tools/evidence/ARRIVAL.md#nominal-90-sensor-intervals)에서 듀크의 일부 조건은 64.6%까지 내려갔다. 예측을 진단이나 치료에 사용하지 않는다.

**저장 파일에는 측정값과 행동 기록이 들어간다.** 예제의 `dump`는 사용자가 직접 보관하는 문자열을 만든다. 개인 기록이나 파일을 Git에 추가하거나 공용 데모에 게시하지 않는다. 새 정보가 들어오면 내부 상태가 갱신된다. 공통 가중치는 그대로이며, 과거 예측의 오차로 추가 계수를 학습하는 기존 기능은 [개인 학습](39-personal-replay.md)에 있다.
