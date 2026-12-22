# 57. 걸음과 호흡을 같은 시계에서 바꾸기

[학습 계획](54-learning.md) · [호흡수와 환기량](../tools/evidence/RHYTHM.md) · [가슴 움직임](../tools/evidence/RHYTHM_PHASE.md) · [공통 계수](../src/human_worldmodel/learning/rhythm_weights.json) · [파이썬 코드](../src/human_worldmodel/learning/rhythm.py)

같은 사람이 걸을 때 한 번 숨 쉬는 동안 몇 걸음을 옮기는지 바꿔 보자. 직전까지 내디딘 발, 가슴이 부푼 정도와 움직이던 방향을 기억한다. 어떤 지시를 내릴지 미리 정해 둘 필요가 없다. 이전 상태의 복사본에 새 지시를 주면 다음 상태가 나온다.

## 세 가지 시계

| 양 | 어디서 오는가 | 해석 |
|---|---|---|
| 목표 리듬 | 1분에 걷는 걸음 수를 한 호흡당 걸음 수로 나눈다. | 사용자가 정한 속도로 신호를 생성한다. 연구의 한 보행 주기는 두 걸음이다. |
| 가슴 움직임 | 가슴 벨트와 소리 신호로 학습한 회전 상태 두 쌍을 진행한다. | 처음에는 호흡 신호에 맞춰 걷는다고 둔다. 리듬을 바꾸면 현재 위치에서 새 신호를 따라간다. |
| 계속 유지할 때의 평균 | 자유 보행과 새 지시로 호흡수, 분당 환기량, 산소 섭취량, 심박수를 추정한다. | 일정한 지시를 받은 뒤 120–240초 구간의 평균이다. 방금 일어난 변화로 읽으면 안 된다. |

**깊이는 별도로 해석한다.** 환기량을 추정 호흡수로 나누면 평균 유효 호흡량이다. 화면에서는 신호에 맞춰 움직이므로 환기량을 **목표** 호흡수로 나눠 한 주기의 표시 폭을 정한다. 전환할 때 3초의 시정수로 이 폭을 바꾼다. 현재 용적은 날숨 끝에서부터 늘어난 양이고 표시 유량은 그 시간 미분이다. 벨트 크기는 용적으로 변환하지 않는다. 한 호흡의 실제 유량, 운동 중 산소 부족, 개인의 건강이나 안전을 판단할 수 없다.

## 같은 상태에서 두 가지 선택

프로젝트를 `pip install -e .`로 설치한 뒤 실행할 수 있다. 다음 수치는 계산 방법을 보여 주기 위해 만든 입력이다.

```python
from human_worldmodel.learning.rhythm import Averages, WalkingRhythm

# 자유 보행의 호흡수, 환기량, 체중당 산소 섭취량, 심박수와 분당 걸음 수
walker = WalkingRhythm(Averages(19.35, 22.51, 12.26, 92.3), cadence=99.7)
start = walker.initial(steps=4)
here = walker.advance(start, steps=4, seconds=8.35)

# 이후 지시를 바꿔도 here는 그대로 남는다.
keep = walker.advance(here, steps=4, seconds=2)
switch = walker.advance(here, steps=6.5, seconds=2)
print(keep.step_count, switch.step_count)
print(keep.phase, switch.phase, keep.volume_ml, switch.volume_ml)
print(walker.forecast(steps=6.5), walker.outside(6.5))
```

원 자료에는 3, 4, 5, 6, 7, 8걸음 조건이 있다. 사이 값은 보간이다. `outside`는 입력이 각 변수의 관찰 범위 밖인지 알려 준다. 범위 안의 조합도 검증됐다는 보장은 없다. `Averages`에서 심박수를 생략하면 심박 예측도 결측으로 남는다.

- `forecast(steps, method="context")`는 지시를 가린 비교 모형이다.
- `forecast(steps, method="update", early=...)`의 `early`에는 같은 지시에서 60–120초에 **실제로 관측한** 평균을 넣는다. 이 연구에서는 이 측정값을 유지하는 방법의 오차가 갱신 회귀식보다 작았다.
- `Averages(...).transfer(steps)`는 앞서 별도의 4걸음 실험에서 **측정한** 값으로 나중의 5–8걸음 조건을 추정한다. `previous=...`를 지정하면 바로 이전 실험에서 다음 실험으로의 관계를 쓴다. 생성한 예측을 다시 측정값으로 입력하면 평가 조건이 깨진다.

## 배운 점과 남은 검증

[크라쿠프 AGH 공개 자료](https://doi.org/10.58032/AGH/D5WLM0)의 14명이 6가지 신호를 따라 걸었다. 12명은 **별도의 보행 실험들을 같은 순서로** 수행했다. 순서·피로·적응의 영향과 신호의 효과를 분리하지 못한다. 평가할 때는 그 사람 전체와 해당 지시를 받은 다른 사람들의 기록을 학습에서 뺐다.

- 신호의 목표 호흡수 오차는 분당 0.93회, 지시를 넣은 회귀식은 2.71회였다. 반면 자유 보행의 깊이를 고정하면 환기량 오차가 8.10 L/min에 달했다.
- 지시를 넣은 회귀식의 환기량 오차는 5.63 L/min이었다. 지시를 가렸을 때와의 차이는 −0.20 L/min이고 사람 단위 95% 구간은 −0.75에서 +0.33이다. 개선은 불확실하다.
- 5걸음과 8걸음을 모두 가리고 두 조건의 차이를 추정했다. 평균 환기량 차이는 관찰 −3.44 L/min, 4걸음 측정에서 옮긴 예측 −0.36 L/min이었다. 호흡수를 잘 맞혀도 환기량 변화를 놓칠 수 있다.
- 일정한 리듬에서 과거 3초의 걸음 속도와 현재 신호 위상만으로 1.5–2초 뒤 벨트 신호가 오를지 내릴지 79.30% 맞혔다. 최근 가슴 신호까지 쓰면 83.09%였다. 이는 14명의 반복 관측 4,956개를 사람별로 같은 비중을 주어 평가한 결과다. 공기가 흐르는 방향을 측정한 결과와 구별해야 한다.

다음 연구에서는 신호를 바꾸는 시각과 순서를 무작위로 배정한 자료가 필요하다. 보행, 벨트와 호흡 유량을 독립적으로 동기화하고 전환 전 상태만으로 전환 후 첫 1·2·4회 호흡을 예측한다. 순서만 아는 비교군, 직전 리듬 유지, 즉시 새 리듬에 맞추기를 함께 채점한다. 이 검증은 아직 수행하지 않았다.

## 다시 학습하고 대조하기

[자료 취득과 버전](../tools/evidence/RHYTHM.md) 및 [벨트 자료](../tools/evidence/RHYTHM_PHASE.md) 절차로 같은 폴더에 파일을 준비한다. 아래 `AGH`는 그 폴더 경로다. 검증 보고서와 전체 학습 계수는 서로 다른 용도로 보관한다. 브라우저 계산은 관찰 결과표를 참조하지 않는다.

```bash
export OPENBLAS_NUM_THREADS=1
python tools/evidence/rhythm_assets.py "$AGH" --check
python tools/evidence/rhythm_browser.py "$AGH"
python -m pytest -q tests/test_rhythm*.py
```

`--check`를 빼면 전체 14명으로 계수를 다시 학습해 배포 파일을 만든다. 입력 자료, 결과 보고서, 배포 계수의 SHA-256을 확인한다. 의도적인 변경 후에는 공개 버전과 검증 기록도 갱신해야 한다. 84회 보행의 세 회귀식, 126개 실험 쌍, 4,956개 시점의 4개 예측 시차를 대조했다. 파이썬의 전체 학습 계산과 자바스크립트 간 최대 절대 차이는 2.1 × 10⁻¹³ 미만이었다. 이는 구현을 비교한 결과다.

Ludwin Molina Arias, Patryk Ciężarek, Magdalena Smoleń, Anna Broniec-Wójcik, Joanna Zyznawska. *Treadmill walking at prescribed strides per breath, kinematics, respiration, and gas exchange*. AGH University of Krakow, RODBUK v1 (2026). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 이 프로젝트에서 시계열을 가공하고 집단 계수를 학습했으며 원본 개인 기록은 배포하지 않는다.
