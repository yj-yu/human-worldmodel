# 58. 현재 들리는 신호에서 24초 뒤까지

[내 기록에서 시작](https://yj-yu.github.io/human-worldmodel/#world/rhythm-sync) · [공개 자료 검증](https://yj-yu.github.io/human-worldmodel/#world/rhythm-evidence) · [보행과 폐](57-rhythm.md) · [학습 계획](54-learning.md) · [검증 계획](../tools/evidence/RHYTHM_DRIFT_PROTOCOL.md) · [결과표](../tools/evidence/RHYTHM_DRIFT.md) · [걸음 수 예측 계수](../src/human_worldmodel/learning/rhythm_cadence.json)

화면을 같은 걸음 속도로 움직여도 호흡의 **시작 위치**가 다르면 같은 시각에 가슴이 오르는지 내리는지 맞히기 어렵다. 현재의 보행 안내음 제어 신호를 관찰하면, 이전까지의 걸음 수와 소리의 리듬만으로 가슴 벨트의 다음 움직임을 어디까지 예측할 수 있을까?

AGH 공개 보행 자료 14명, 84회, 서로 겹치지 않는 미래 구간 420개를 사용했다. 훈련에서 평가할 사람 전체와 같은 지시를 받은 모든 사람의 보행을 제외했다. 각 24초 구간의 0.5초마다 벨트 신호의 변화 방향을 비교하고 사람 단위로 평균을 냈다.

| 예측에 사용한 정보 | 0–24초 방향 일치율 |
|---|---:|
| 가슴이 가장 내려간 위치에서 임의로 시작 | 48.73% |
| 현재 안내 신호 위상과 최근 3초의 걸음 수 | 77.98% |
| 현재 위상과 직전 30초의 걸음 수 | 78.11% |
| 현재 위상과 과거 정보로 학습한 다음 24초의 걸음 수 | 78.45% |
| 2초마다 걸음 수 갱신 | 79.08% |
| 2초마다 걸음 수와 위상 갱신 | 79.14% |

위 네 줄은 한 번 발행한 예측을 유지한다. 마지막 두 줄은 짧은 예측을 12번 새로 발행한다. 각 갱신의 첫 0.5초 변화량은 새 예측의 시작값을 기준으로 계산한다. 갱신 순간의 점프는 점수에 포함하지 않는다. 20–24초 구간에서 신호와 걸음 수를 모두 갱신한 경우 처음 값만 유지한 경우보다 일치율이 3.13%p 높았다. 사람 단위 95% 구간은 +1.90에서 +4.32%p였다. **운동 중 호흡 벨트의 값**은 몸통의 움직임과 센서 위치에도 영향을 받는다. 들숨·날숨의 유량이나 개인의 질환에 관한 성능을 뜻하지 않는다.

## 브라우저에서 탐색

1. **걸음과 호흡 → 신호 동기화**에서 식별 정보를 지운 자료이고 시작 시각이 일치하는지 확인한다. 이 화면은 서버로 자료를 보내거나 브라우저 저장소에 남기지 않는다. 창을 닫거나 **기록 지우기**를 누르면 파일과 연결된 예측을 버린다.
2. 안내 파일과 선택적으로 벨트를 연다. 지시한 걸음 수와 예측 시작 시각을 입력하고 **24초 예측**을 누른다. 제어 기록이 예측 시각에서 끝나면 한 번 발행한 예측들만 나온다. 추가 신호가 있으면 갱신식도 비교할 수 있다.
3. 표에서 행을 골라 예측 곡선과 측정 곡선을 겹쳐 본다. **구간별 비교와 수치**를 열면 4초 단위 일치율과 0.5초 간격의 예측·측정 쌍이 보인다. 벨트가 부족한 경우 점수를 생략한다.
4. 처음 한 번 발행하는 예측에서 **이 시점에서 3D 시작**을 누른다. 분당 60–150걸음인 경우에 활성화된다. 0초는 방금 선택한 시각이다. 0초 이후에 멈추고 `지금부터 6걸음에 한 번 호흡`처럼 지시하면 그전까지의 동작은 보존된다. 첫 지시를 직접 바꾸거나 문장으로 처음부터 새로 시작하면 안내 기록과의 연결은 풀린다. 표시한 보행 속도는 전신 모의의 배경 조건이다.

## 같은 시계에서 기록한 입력

제어 기록은 양발을 합친 초당 걸음 수와 장치가 낸 부호 있는 호흡 안내 파형이다. 음성 녹음이나 가슴 벨트 신호를 대신 넣지 않는다. 개인이 드러나는 정보나 시각은 넣지 말고 0초부터 시작하는 상대 시각만 사용한다. 한 걸음은 한 발이고 같은 발이 다시 닿을 때까지 두 걸음이다. 원자료의 `strides_per_breath` 값에는 2를 곱한다.

| 기록 | 표본 주파수 | 첫 행 | 용도 |
|---|---:|---|---|
| 안내 | 100 Hz | `time_s,step_frequency_hz,respiratory_signal` | 시작 상태와 속도 |
| 가슴 벨트 | 400 Hz | `time_s,resp` | 선택 사항. 채점 전용 |

- AGH 원본 열 순서의 압축 해제된 CSV도 지원한다. 각 파일은 24 MB 미만, 30–600초, 쉼표로 구분한 수치와 헤더 한 줄이어야 한다. 시작과 표본 간격이 정확해야 한다. 제어 신호는 발행 시각까지만 있어도 된다. 벨트로 채점하려면 발행 뒤 24초까지 있어야 한다. 벨트가 같은 시간축인지, 증가하는 방향이 맞는지 사전에 확인한다.
- 단순 형식에는 안내 신호가 유효할 때의 값만 넣는다. 원본 형식에서는 활성 상태, 출력, 관성 주행, 음소거 열을 함께 읽는다. 발행 시각을 포함한 직전 3초와 30초 중 각각 90% 이상이 유효해야 한다. 걸음 수 중앙값은 원 연구와 동일하게 3초 창 전체에서 구하고 평균은 30초 창의 유효 표본만 사용한다.
- 직전 0.5초의 제어 신호를 사인·코사인에 투영해 위상을 얻는다. 진폭이 0.1보다 작거나 주파수가 0.1–1 Hz 밖이면 중단한다. 벨트는 직전 0.1초씩 40개 표본을 평균한다. 발행 직전 30초의 벨트 평균과 표준편차를 사용해 채점 단위를 정한다. 동률은 0.5점이다.
- 훈련한 걸음 수 예측식을 쓰려면 별도의 자유 보행에서 120–240초의 분당 걸음 수 중앙값을 알아야 한다. 120, 144, 168, 192, 216초에서만 적용한다. 현재 구간의 미래나 화면에 나온 모의값으로 채우지 않는다.
- 3D를 움직이는 걸음 수는 자유 보행 때의 기준값과 분리한다. 자유 보행의 분당 호흡수와 환기량은 별도 모델의 입력이다. 벨트 측정값으로 폐의 mL, 심장 박동이나 발을 디딘 시각을 맞추지 않는다.

## 파이썬에서 관측한 상태를 복제하기

```python
from human_worldmodel.learning.guidance import Guidance
from human_worldmodel.learning.rhythm import Averages, WalkingRhythm

def branch(hz, signal, free_averages, free_cadence, steps, next_steps):
    # 같은 시각에 끝나는 100 Hz 기록 3,000개씩. 마지막 표본은 발행 시각.
    observation = Guidance.observe(steps, hz, signal)
    base = WalkingRhythm(Averages(*free_averages), free_cadence)
    guided, origin = observation.start(base)
    now = guided.advance(origin, steps, 6.7)
    original = guided.advance(now, steps, 17.3)
    changed = guided.advance(now, next_steps, 17.3)
    return original, changed
```

이 함수는 지시를 바꾸지 않았을 때와 6.7초에 바꿨을 때를 같은 관측 상태에서 출발시킨다. `observation.fitted(issue_s, unpaced)`의 반환값을 `start`의 `cadence=`로 넘기면 걸음 수 예측식도 비교할 수 있다. 개발용 공통 계수는 14명을 모두 포함한다. 공개 자료를 그대로 입력하면 **재현성 점검**이 된다. 중간 지시 변경은 자료에서 검증하지 못했다.

## 다시 학습하고 대조하기

[검증된 원자료 준비](../tools/evidence/RHYTHM_PHASE.md) 후 저장소 루트에서 실행한다. 첫 두 줄은 사전에 고정한 보고서 및 전체 학습 계수와 대조한다. `--check`를 빼면 각각 다시 생성한다. 세 번째는 원본 열과 연구 코드의 표준화 결과를 로컬 Node 프로세스와만 대조한다.

```sh
export OPENBLAS_NUM_THREADS=1
python tools/evidence/rhythm_drift.py "$AGH" --check
python tools/evidence/rhythm_assets.py "$AGH" --check
python tools/evidence/rhythm_sync_browser.py "$AGH"
python -m pytest -q tests/test_rhythm_browser.py tests/test_rhythm_drift.py
```

원자료로 발행한 420개 구간을 대상으로 계산값 348,600개를 대조했다. 벨트 표준화, 모델 여섯 개의 0.5초 간격 위치와 변화량, 점수, 3D 계산의 가슴 좌표를 포함해 최대 절대 차이는 2.9×10⁻¹² 이하였다. 개인별 기록은 배포하지 않는다.

Ludwin Molina Arias, Patryk Ciężarek, Magdalena Smoleń, Anna Broniec-Wójcik, Joanna Zyznawska. [AGH University of Krakow, RODBUK v1, 2026](https://doi.org/10.58032/AGH/D5WLM0), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 신호의 재표본화, 예측식과 그룹별 평가 결과를 추가했다.
