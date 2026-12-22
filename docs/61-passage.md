# 식후 센서값이 처음 오르는 시점의 분포

[학습 계획](54-learning.md) · [전신에서 상태에 반응하기](60-response.md) · [검증 결과와 재현 명령](../tools/evidence/PASSAGE.md) · [파이썬 API](../src/human_worldmodel/learning/passage.py)

**같은 몸이 같은 식사를 시작해도 한 가지 미래만 나오지 않는다.** 마지막 식전 센서값보다 20 mg/dL 이상 높은 값이 처음 보이는 구간을 예로 든다. 5분부터 60분까지 12개 구간과 한 시간 안에 오르지 않는 경우를 모두 남긴다. 잠시 올랐다가 내려와도 이미 일어난 사건은 유지한다. 연속 혈당 측정기(CGM)의 5분 구간 중앙값을 대상으로 하므로 구간 안에서 일어난 미세한 변화를 알 수는 없다.

여기서 20은 모델끼리 비교하기 위한 변화량이다. 개인의 경보, 운동, 섭취 또는 치료 기준으로 쓸 수 없다. 모델과 실제 기록의 차이가 크다. 듀크 14명에서는 시작 15분 안에 이만큼 오를 비율을 28.7%로 예측했지만 실제 자료는 2.3%였다. 두 비율은 사람이 한 표씩 갖도록 평균했다.

## 먼저 같은 과거에서 두 미래를 계산한다

저장소 루트에서 `python -m pip install -e '.[forecast]'`를 실행한다. 예제의 100은 2시간 내내 일정했다고 가정한 합성 센서값이다. 첫 식사는 08시에 시작해 40분에 걸쳐 탄수화물 80 g, 지방 15 g, 단백질 12 g을 먹는 가정이다.

```python
from human_worldmodel.learning.passage import MealWorld, Portion

meal = Portion(at=0, minutes=40, carbs=80, fat=15, protein=12)
start = MealWorld(history=[100] * 24, minute=480, plan=[meal])
receipt = start.forecast(rise=20)
print(receipt.by[5], receipt.by[-1], receipt.none)  # +30, +60, +60까지 미도달
assert abs(sum(receipt.first) + receipt.none - 1) < 1e-12

# +5, +10, +15의 값이 차례로 들어왔다고 가정한다.
now = start.observe(5, 102).observe(10, 104).observe(15, 110)
later = now.forecast()
print(later.expected[0])  # +15 시점에 예측한 +20 센서값

# +15까지 먹은 양을 남겨 두고 이후의 섭취를 끊는다.
cut = now.fork([Portion(0, 15, 30, 5.625, 4.5)])
print(later.by[-1], cut.forecast().by[-1])
assert now.observed == cut.observed
assert receipt == start.forecast()
```

`first`는 각 구간에서 처음 도달할 확률, `by`는 그때까지 한 번이라도 도달할 확률이다. 두 목록은 관측 구간을 포함해 길이 12다. `expected`와 `sd`에는 앞으로 남은 구간의 평균과 표준편차만 있다. `observe`는 정확히 다음 5분 눈금을 받으며 과거 객체를 바꾸지 않는다. `fork`는 전체 새 일정을 받고, 지난 구간의 실제 영양소 누적량을 모든 섭취 시작·종료와 현재 시각에서 비교한다. 5분마다 총량이 같아도 그 안에서 다른 속도로 먹었다면 과거를 바꿀 수 없다.

## 모델을 한 단계씩 진행하면서 다음 행동을 정한다

위 예제에 이어 실행한다. 하나의 함수가 지금까지 생성된 값만 읽고 다음 일정을 선택한다. 실험을 쉽게 반복하려고 아래에서는 매 단계의 새로운 변동을 0, +0.4, −0.4로 각각 고정한다. 특정 음식에 대응하는 경로를 미리 저장하지 않는다.

```python
def stop(frame):
    change = frame.generated[-1] - frame.baseline
    if change >= 10 and frame.minute < frame.plan[0].minutes:
        return [Portion(0, frame.minute, *frame.delivered)]
    return None

for shift in (0, 0.4, -0.4):
    innovations = [shift] * 12
    changed = start.rollout(innovations, policy=stop)
    unchanged = start.rollout(innovations)
    print(changed.changed, changed.plan[0].carbs, round(changed.generated[-1], 2))
    end = changed.changed[0] // 5 if changed.changed else 12
    assert changed.generated[:end] == unchanged.generated[:end]
```

| 각 단계 입력 | 중단 시각 | 전달한 탄수화물 | +60 생성값 |
|---|---|---:|---:|
| 0 | 08:20 | 40 g | 111.75 mg/dL |
| +0.4 | 08:10 | 20 g | 133.82 mg/dL |
| −0.4 | 중단 없음 | 80 g | 94.68 mg/dL |

두 번째 행에서 더 적게 먹었는데도 한 시간 뒤 더 높다. 같은 변동이 중단 시각과 결과에 모두 관여했다. **세 행을 서로 빼면 중단의 효과를 알 수 없다.** 한 행 안에서 같은 변동을 고정한 두 경로를 비교하는 것은 모델 내부의 질문이다. 실제 행동의 인과효과는 그 행동을 바꾸는 별도의 검증이 필요하다.

확률적으로 한 경로를 생성할 때는 독립 표준정규 입력을 쓴다. `now.rollout(np.random.default_rng(7).normal(size=9))`처럼 남은 구간 수만큼 준다. `import numpy as np`가 필요하다. `observed`는 이미 관측됐다고 입력한 값, `generated`는 생성한 가상 값이다. 모델의 분포에는 비현실적인 꼬리도 있다. 생성값을 실측으로 자동 등록하거나 범위를 벗어난 값을 조용히 잘라내지 않는다.

## 무엇을 학습했나

브르노의 56명, 831개 식사에서 [섭취 간격 모델](53-intake.md)의 평균 변화를 학습했다. 그중 첫 1시간이 완전한 783건에서 평균 예측과 실제 센서값이 시점마다 함께 어긋나는 양상을 학습했다. 같은 사람과 시각에 예상한 12개 값의 오차를 한 벡터로 놓고, 이 벡터의 2차 모멘트를 사람별로 계산한 다음 동등하게 평균했다. 이 오차에는 사람 차이, 입력 오차, 센서 오차와 모델 오차가 함께 들어 있다.

- `memory="full"`은 이 행렬을 시간 순서의 삼각행렬로 분해한다. 매 단계에서 지금까지의 변동과 이번에 새로 들어온 변동만 사용한다.
- `memory="adjacent"`는 직전 오차 하나만 쓴다. 각 시각의 분포와 연속한 두 시각의 결합분포가 full과 일치한다.
- `memory="independent"`는 시점마다 독립적으로 변동한다. 각 시각의 평균과 분산은 같다.

**시작할 때의 예상과 도중에 고친 예상을 따로 채점했다.** 기준은 경과 시간별 누적확률과 실제 도달 여부의 제곱 오차다. 낮을수록 낫다. 브르노는 예측 대상자의 모든 방문을 학습에서 뺐다. 듀크에서는 브르노 전체로 학습한 값을 고정했다.

| 비교 | 브르노 | 듀크 |
|---|---:|---:|
| 식사 시작 시 독립 모형 | 0.2556 | 0.3410 |
| 식사 시작 시 직전 오차 | 0.1856 | 0.2044 |
| 식사 시작 시 긴 이력 | 0.1864 | 0.2154 |
| 학습 집단의 시간별 도달 빈도만 사용 | 0.1901 | 0.1809 |
| +15까지 미도달한 경우 그 사실만 반영 | 0.2065 | 0.2164 |
| 같은 경우에 +5, +10, +15 센서값 모두 반영 | 0.1799 | 0.1756 |

주된 질문에 대해 긴 이력이 더 좋다는 결론은 지지되지 않았다. 별도의 갱신 비교에서 15분까지 도달하지 않은 670건과 166건을 보면 세 번의 측정이 도움이 됐다. 갱신 시점에는 대상과 예측 길이가 모두 달라지므로 표 위아래의 점수를 직접 빼면 안 된다. [실험 계획](../tools/evidence/PASSAGE_PROTOCOL.md)과 [누락·수치 오차·신뢰구간](../tools/evidence/PASSAGE.md)을 함께 확인한다.

## 적용 범위

시작 전 24개 구간 중 마지막을 포함해 18개 이상이 필요하다. 누락은 `None`으로 쓴다. 관측값은 40–400 mg/dL, 총량은 탄수화물 150 g·지방 60 g·단백질 75 g 이하다. 첫 섭취가 한 번인 자료, 기록상 직전 두 시간에 음식이 없는 경우, 먹는 데 15분이 걸렸다는 가정에서 훈련했다. 다른 섭취 속도와 중단 정책은 실험적 확장이다. 기본 예시의 초코파이 한 상자 300 g 탄수화물은 이 범위를 벗어나 [전신 모의 계산](59-portion.md)에만 쓴다. 이 모델에서 생성한 센서값은 신장, 방광, 소변 포도당의 근거로 사용하지 않는다.
