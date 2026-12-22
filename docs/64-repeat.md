# 64. 두 날의 반응 차이를 직접 학습하기

[학습 계획](54-learning.md) · [반복 반응을 따로 채점하는 이유](63-transfer.md) · [기존 식사 기록 형식](62-train.md) · [학습 코드](../src/human_worldmodel/learning/repeat_training.py)

같은 사람이 같은 영양소 구성으로 두 번 먹었다고 하자. 두 날 모두 식전 98, 15분 뒤 110 mg/dL였다. 첫날의 10분 값은 102였고 둘째 날에는 이미 110이었다. 두 날의 **이후 변화량 차이**를 직접 예측한 결과와, 두 날의 예측을 따로 구해 뺀 결과를 비교한다.

이 모델은 식사 시작 30분에 예측을 발행한다고 가정한다. 15분까지의 입력만 쓰고 중간 15분은 비운다. 예측 대상은 각 날의 15분 센서값에서 35~60분까지의 변화다. 두 날의 초반 기록이 있어야 비교할 수 있다. 지금 식사하면 내일 어떻게 되는지, 먹지 않았을 때와 어떻게 달라질지 답할 수 있는 검사는 아니다.

## 합성 기록으로 실행

저장소 루트에서 Python 3.11 이상과 NumPy를 사용한다. 계산만 하려면 첫 번째 줄로 설치한 뒤 아래 파이썬 예제를 실행하면 된다. CLI는 새 폴더에 합성 예제와 수치 모델, 검증 요약을 저장한다.

```sh
python -m pip install -e '.[forecast]'
work=$(mktemp -d)
cd "$work"
python -m human_worldmodel.learning.repeat_training sample repeat.hwm-episodes.csv
python -m human_worldmodel.learning.repeat_training fit repeat.hwm-episodes.csv repeat.hwm-model.json --report repeat.hwm-report.json
```

```python
from human_worldmodel.learning.repeat_training import HORIZONS, MealState, sample, train

model, report = train(sample())
a = MealState((60, 14, 12), pre=98, ten=102, fifteen=110)
b = MealState(a.grams, pre=98, ten=110, fifteen=110)
result = model.compare(a, b)

for i, minute in enumerate(HORIZONS):
    print(minute, round(result.subtracted[i], 3), round(result.direct[i], 3))
print(report.repeat["direct"], report.repeat["zero"])
```

합성 예시에서 60분의 변화량은 첫날 +3.903, 둘째 날 +4.668 mg/dL다. 반올림 전 두 예측을 뺀 결과는 +0.766, 차이를 직접 학습한 결과는 −0.385 mg/dL다. 모형마다 방향까지 다를 수 있다. 이 예측을 임상 결정에 사용하지 않는다.

| 합성 자료에서 검증한 항목 | 단순 기준 | 두 회차를 따로 예측해 빼기 | 차이 직접 학습 |
|---|---:|---:|---:|
| 15분부터 35~60분까지 두 날의 변화량 차이 | 8.85 | 9.03 | 9.22 |
| 35분부터 40~60분까지 두 날의 변화량 차이 | 6.45 | 6.49 | 6.60 |

12명의 가상 참여자, 여섯 가지 조성, 두 차례씩 총 144끼를 생성했다. 표는 실제 두 날의 차이가 없다고 보는 기준과 두 방법의 검증 오차다. 단위는 RMSE, mg/dL다. 첫 줄에서 직접 학습이 기준보다 정확한 참여자는 3명이었다. 둘째 줄은 입력과 평가값이 15분 측정을 공유하는 효과를 확인하려고 이후 35분을 공통 기준으로 다시 뺀 값이다. 두 줄은 서로 다른 문제다. [두 공개 연구의 별도 분석](../tools/evidence/REPEAT_CHANGE.md)에서 직접 학습과 개별 예측 차이의 순위는 연구에 따라 달랐다. 두 연구 모두 직접 학습이 차이 0 기준보다 안정적으로 낫다고 할 수 없었다.

## 내 기록을 준비하는 법

동의와 이용 권한이 있는 비식별 기록만 사용한다. 기기와 시간 단위를 통일하고 각 끼니에 대해 다음 열을 빠짐없이 넣는다. UTF-8, 쉼표 구분, 숫자에 단위와 천 단위 구분자를 넣지 않는다. 원시 날짜, 이름, 자유문은 필요 없다.

```csv
source,person,start_min,carbs_g,fat_g,protein_g,pre,at_10,at_15,at_35,at_40,at_45,at_50,at_55,at_60
```

- `source`는 `local` 또는 `synthetic` 중 하나로 파일 전체가 같다. `person`은 파일 안에서만 쓰는 임의의 정수 코드다. `start_min`은 참여자별로 고정한 시작점부터 지난 분이다. 둘 다 0~2,147,483,647 사이 정수다. 한 사람의 시작 시각끼리는 65분 이상 떨어져야 한다.
- 탄수화물 10~150 g, 지방 0~60 g, 단백질 0~75 g을 쓴다. `pre`는 직전 5분의 연속혈당측정기(CGM) 중앙값, 나머지는 표시된 분에 끝나는 5분 구간의 중앙값이다. 각 구간에 40~400 mg/dL의 값이 있어야 한다. 예측 이후 자료로 앞 구간을 채우지 않는다.
- 한 사람 안에서 세 성분이 수치상 같은 기록을 시간순으로 묶어 1·2번, 3·4번처럼 겹치지 않게 짝짓는다. 남는 한 번은 개별 식사 평가에만 쓰인다. 식품의 종류·조리법·섭취 속도·시각까지 같다는 보장은 없다. 필요한 조건을 맞춘 뒤 비교한다.
- 평가 대상자의 기록을 전부 제외하고 해당 조성을 다른 사람이 먹은 기록도 전부 제외한다. 짝을 평가할 때는 그렇게 제외한 뒤에도 훈련용 짝이 있어야 한다. 한 사람의 연속 기록만 있다면 [시간순 보정](56-local-fit.md)을 사용한다.

기존 [2시간 식사 CSV](62-train.md)는 다음 방법으로 필요한 열만 골라 학습한다. 필수 측정이 빠진 행이 있으면 중지한다. 결측을 0으로 바꾸거나 조용히 관측 대상을 바꾸지 않는다.

```python
from human_worldmodel.learning.meal_training import read_csv
from human_worldmodel.learning.repeat_training import Visit, train

with open("visits.hwm-episodes.csv", encoding="utf-8-sig", newline="") as f:
    model, report = train(Visit.from_meal(row) for row in read_csv(f))
```

## 무엇이 학습되는가

시점마다 두 개의 선형 회귀를 독립적으로 학습한다. 첫째는 절편과 영양소 세 개, 센서 상태 세 개로 그날의 이후 변화를 맞힌다. 둘째는 두 날의 센서 상태 차이 세 개로 두 반응의 차이를 직접 맞힌다. 이 식에 절편은 없다. 같은 상태를 넣으면 0이고 두 날을 바꾸면 부호가 바뀐다. 같은 양을 두 번 먹어도 개인의 평균 반응과 그날만의 차이를 구분하는 실험이다. 조성과 상태의 상호작용은 두 식에 들어 있지 않다.

훈련은 사람마다 같은 비중으로 제곱오차를 줄이는 릿지 회귀다. 세 상태는 `(15분 값 − 110) / 25`, `(15분 값 − 식전) / 20`, `(15분 값 − 10분 값) / 10`이다. 영양소는 각각 50, 20, 25로 나눈다. 학습 목표는 25로 나누고 절편을 제외한 계수 제곱합에 0.01을 곱해 더한다. 검증은 원래 단위에서 하고 마지막에 모든 기록으로 다시 맞춘다.

`model.dumps()`로 얻는 `hwm.cgm-repeat.v1`은 수치 계수 60개와 형식·출처만 저장한다. `RepeatModel.loads(text)`로 다시 사용할 수 있다. 개별 원자료가 빠져도 소수의 기록에서 나온 계수와 검증 요약이 민감할 수 있다. 기록과 결과는 저장소·동기화 폴더 밖에 두고 공개 링크로 공유하지 않는다.
