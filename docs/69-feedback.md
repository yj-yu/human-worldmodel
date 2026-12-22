# 69. 새 관측이 오면 한 시간 뒤 예측이 나아질까?

[기록 재생 열기](https://yj-yu.github.io/human-worldmodel/#world/feedback) · [학습과 CSV 형식](67-dynamics.md) · [전체 분석과 재현](../tools/evidence/FEEDBACK.md)

**처음 열리는 61번 구간에서 목표 시각은 14시로 고정된다.** 11시부터 두 시간 동안의 이력으로 13시에 첫 예측을 냈다. 그래프를 눌러 13시로 되감고, 재생으로 5분씩 기록을 더 받는다. 매번 같은 14시를 다시 예측한다. 훈련에 쓰인 가중치는 그대로 두고 두 신호의 측정을 반영하는 내부 상태를 갱신한다.

- **최초 예측, CGM만, 맥박만, 둘 다**를 누르면 선택한 경우를 그린다. 흰 점은 공개한 관측, 주황 점선은 최초 예측이다. 측정값이 없으면 점 사이를 잇지 않는다. 맨 아랫줄은 가장 최근에 도착한 해당 센서값을 그대로 유지한 예측이다.
- **13시 30분**까지 공개하면 14시 CGM 예측은 최초 124.46, CGM만 125.13, 맥박만 113.37, 둘 다 125.70 mg/dL다. **목표 시각의 값 보기**를 누르면 합성 정답 123.56이 나온다. 이때는 두 센서를 받았을 때보다 처음 예측이 더 가깝다. 다른 구간, 맥박, 120분 시점에서도 비교해 본다.
- **이후 일지 포함**은 실제로는 나중에 알게 될 식사·활동도 사용한다. **이후 일지 가리기**에서는 이미 시작한 식사를 마저 반영한다. **모든 일지 가리기**에서는 과거까지 가린다. 그래프 밑의 식사·활동 줄은 공개한 일지의 입력 시각이다. 연한 회색은 없거나 가린 기록이다.
- 매 5분의 예측을 먼저 내고 그때의 관측을 반영한다. 새 측정은 다음 칸부터 영향을 준다. 목표 시각을 공개해도 그 시각의 예측은 바뀌지 않는다. 120분에서 60분으로 바꾸면 입력 시각이 최대 55분으로 돌아간다.
- **CSV**에는 5분마다 네 경우와 최근 값 유지가 한 줄씩 나온다. 미공개 시점의 관측과 오차는 비어 있다. 목표를 공개하면 그 시각의 두 측정과 오차도 저장된다. 전신, 집, 다른 저널의 기록은 바뀌지 않는다.

## 학습에 쓰지 않은 구간을 만들기

저장소 루트의 가상 환경에서 실행한다. 동일한 파일이 있으면 덮어쓰지 않는다. 예제에는 합성 12명 중 9명으로 학습한 모델과 나머지 3명의 320개 평가 구간이 포함돼 있다. 직접 학습할 때만 CPU용 PyTorch가 필요하다.

```bash
python -m pip install -e '.[dynamics]'
python -m human_worldmodel.learning.dynamics_training sample demo.hwm-streams.csv
python -m human_worldmodel.learning.dynamics_training fit demo.hwm-streams.csv demo.hwm-dynamics.json --report demo.hwm-report.json
python -m human_worldmodel.learning.dynamics_training window demo.hwm-streams.csv demo.hwm-window.json --index 61
```

**기록과 모델 → 기록 열기**로 `.hwm-window.json`을, **가중치 열기**로 `.hwm-dynamics.json`을 불러온다. 내 CSV를 사용하려면 `sample`을 생략하고 동일한 원본과 행 순서를 두 명령에 전달한다. 평가 구간 번호는 1부터 시작하므로 작은 자료는 `--index 1`부터 시도한다. 한 사람의 자료는 앞뒤 시각을 분리한다. 여러 사람의 자료는 [분할 규칙](67-dynamics.md)에 따라 분리한다. 임의로 짝지은 두 파일의 독립성을 브라우저가 보장할 수 없다.

```python
from pathlib import Path
from human_worldmodel.learning import feedback
from human_worldmodel.learning.dynamics import Dynamics

engine = Dynamics.load(Path("demo.hwm-dynamics.json")).observer
w = feedback.load(Path("demo.hwm-window.json"))
for mode in ("none", "glucose", "pulse", "both"):
    result = feedback.replay(w, 30, engine=engine, mask=mode, policy="plan")
    print(mode, result.mean[0, 11].round(2))
print("observed", w["outcomes"][11])
```

`result.mean[0, 11]`은 하나의 배치에서 12번째, 곧 60분 시점의 CGM과 맥박이다. `result.radius`의 같은 위치는 명목 90% 구간의 반폭이다. `policy`에는 `plan`, `unplanned`, `blind`를 쓸 수 있다. 5분 배수의 공개 시각과 목표 시각을 구분한다.

구간 파일은 최대 64 KiB다. `hwm.window/1` 형식에 첫 칸의 현지 분, 24칸의 이력과 이후 24칸의 측정, 전체 48칸의 행동이 포함된다. 사람 식별자나 원문이 없어도 **파일 전체에 미래 측정과 민감한 생활 기록이 들어 있다**. 가리기는 평가 순서를 지키는 기능이다. 원본과 구간, 모델, CSV를 비공개로 보관한다. 파일은 이 대화창의 메모리에서 읽으며 창을 닫거나 **가져온 파일 모두 해제**를 누르면 참조를 해제한다.

## 실제 기록에서 따로 확인한 결과

브르노 44명으로 학습한 뒤, 학습에 없는 브르노 12명과 듀크 15명에서 CGM만 갱신한 경우와 두 센서를 갱신한 경우의 한 시간 뒤 CGM 평균절대오차를 비교했다. 실제 일지를 알려 주면 맥박을 추가했을 때 브르노에서 0.092 mg/dL 줄고 듀크에서 0.250 늘었다. 듀크에서는 최근 혈당 유지가 둘 다 갱신한 모델보다 오차가 작았다. 일지를 모두 가린 Glucdict에서는 시계 정렬에 따라 추정치와 불확실성이 달라졌다. 실제 식사를 바꿨을 때의 효과나 개인의 치료 판단으로 해석할 수 없다.

![CGM만 갱신한 경우에 비해 맥박을 더할 때 한 시간 뒤 CGM 평균절대오차가 변한 양과 95% 구간](../tools/evidence/feedback.svg)
