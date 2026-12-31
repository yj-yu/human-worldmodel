# 한 걸음에서 식후 30분까지

[전신에서 시작](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs) ·
[계단 내려가기](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs/down) ·
[무릎 확대](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs/knee) ·
[식후 실험](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs/meal) ·
[실측과 비교하는 연구 노트](https://yj-yu.github.io/human-worldmodel/research/stairs.html)

## 내 하루에서 계단만 빼면 어떻게 달라질까?

전신 화면에 `초코파이 두 개 먹고 30분 뒤 계단 3분 3D`를 입력합니다. 식사에 5분을 쓰고 30분 뒤인 35분에 계단을 시작하는 일정이 열립니다. `계단 3D`는 계단을 바로 엽니다. 맨 끝에 `3D` 없이 일상을 입력하면 일반 일정으로 실행됩니다.

1. **움직임**에서 단 높이, 걸음 빈도, 길이와 방향을 바꿉니다. 90–200 mm, 분당 20–150걸음, 1–180분을 입력할 수 있습니다. 설정 범위는 운동 권장량과 무관합니다.
2. **몸의 반응**에서 혈당, 산소 섭취량, 맥박, 에너지 또는 걸음 수를 고릅니다. 같은 조건에서 해당 계단 구간 하나만 빠진 하루를 다시 계산합니다. 기존 일정에 계단이 여러 번 있다면 움직임에서 편집할 구간을 먼저 선택합니다.
3. 그래프에서 분을 고르면 운동 구간 안에서 3D가 그 시점으로 이동합니다. 재생할 때 그래프는 가장 가까운 1분을 가리키고, 맥박과 호흡은 3D 쪽에서 더 자주 갱신됩니다. 운동 뒤를 가리키면 자세와 그 아래 수치는 마지막으로 본 운동 시점에 멈춥니다.
4. **하루에서 비교**를 눌러야 전신 일정이 교체됩니다. 실행 취소하면 직전 설정으로 돌아갑니다. 입력을 잘못했을 때는 마지막 유효한 계산이 남고 적용과 저장이 잠깁니다.

## 무릎을 기준으로 여섯 화면 맞춰 보기

**네 단 보기**는 네 단과 착지까지 다섯 디딤을 보여 줍니다. 실선은 3D의 두 무릎, 점선은 오른쪽 실측 집단 기준입니다. 그래프를 누르거나 이전·다음으로 한 번에 한 디딤씩 옮깁니다. 장면을 선택한 뒤 스페이스로 재생하고 `[`와 `]`로 이동할 수 있습니다. **전체 운동**에서는 한 주기를 반복해 운동이 끝날 때까지 살펴봅니다. 왕복은 중간에 내리기로 전환합니다. 방향을 돌리는 동작은 측정하지 않았습니다.

| 화면 | 볼 수 있는 것 |
| --- | --- |
| [전신](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs) | 운동복, 투시, 골격, 근육과 혈관으로 바꾸고 난간을 숨길 수 있습니다. |
| [발 디딤](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs/feet) | 발이 계단에 닿는 구간에 맞춰 신발과 디딤판을 봅니다. |
| [무릎](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs/knee) | 오른쪽 무릎 굽힘과 넙다리뼈에 대한 무릎뼈의 회전을 따로 봅니다. |
| [근육](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs/muscle) | 근육층을 투명하게 조절하며 넙다리곧은근과 장딴지근을 살핍니다. |
| [혈관](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs/vessels) | 뒤쪽에서 오금동맥과 오금정맥, 뼈의 상대 위치를 봅니다. |
| [심폐](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/stairs/chest) | 심박 표지는 심실 벽을, 호흡 표지는 오른허파 위엽을 따라갑니다. |

**무엇을 측정했나.** 실험실 계단의 높이와 깊이는 각각 97 × 315, 120 × 305, 146 × 295, 162 × 285 mm입니다. 다른 단 높이에서는 운동 부하에 입력한 높이와 깊이 300 mm를, 자세에는 가장 가까운 실측 계단을 씁니다. 평균 운동 부하는 오르기와 내리기를 따로 계산하고 왕복에는 둘의 평균을 적용합니다. 내려갈 때 중력이 하는 일을 제어하려면 에너지가 듭니다. 몸이 외부에 하는 일은 음수가 될 수 있습니다. 요구량이 설정한 유산소 범위를 넘으면 산소 목표와 일률을 제한하고 표시합니다.

**어디까지 검증했나.** [운동학 검증](../tools/evidence/STAIRS.md)은 한 사람과 중간 높이 두 개를 함께 제외했습니다. 내리기 각도를 보간했을 때의 무릎 평균 절대 오차는 6.01°, 오르기를 뒤집고 시간을 맞추었을 때는 8.44°입니다. 3D 표시는 이후 열 명과 네 높이를 모두 사용했습니다. [무릎뼈 회전과 뼈 표면](../tools/evidence/PATELLA.md)을 별도로 검사했습니다. 접촉은 이산 시점에서 확인했습니다. 근육 힘, 혈류량, 관절 압력이나 낙상 위험은 이 검증으로 알 수 없습니다.

## 식후 실험을 읽는 법

`식후 계단 연구`를 입력해 [Moore 연구 대조](../tools/evidence/MEAL_STAIRS.md)를 엽니다. 31명이 참여한 연구의 집단 평균과 결과를 읽기 전에 고정한 예측을 비교합니다. 이 탭을 닫고 다른 탭으로 가면 직접 편집하던 실험이 돌아옵니다. 실험에서 **하루에서 비교**를 누르면 09시의 650 kcal 아침과 계단 일정을 현재 몸 설정으로 다시 계산합니다. 원 논문의 식사는 초코파이 사례와 구성이 다릅니다.

- **앉기 대비**에서 10분 운동의 혈당 차이는 논문 −10.0, 모델 −10.17 mg/dL입니다.
- **공복 대비**로 바꾸면 같은 조건에서 논문 약 −5.0, 모델 +36.87 mg/dL입니다. 두 조건에서 생긴 큰 오차가 서로 상쇄됐습니다. 3분 때도 약 −13.5와 +42.70 mg/dL로 부호가 다릅니다.
- 운동 시간 세 가지에 같은 비중을 주면 앉기 대비 혈당 오차는 8.70 mg/dL로, 효과를 0으로 둔 경우 14.13보다 작았습니다. 인슐린 오차는 2.74 μIU/mL로 같은 기준 1.90보다 컸습니다. 공복과 식후 한 번씩의 채혈로 개인의 연속 혈당이나 소변 속 당을 검증할 수 없습니다.

관절각 CSV에는 양쪽 201개 시점씩의 기준과 표시 각도, 하루 비교 CSV에는 계단 유무에 따른 분별 수치가 들어갑니다. 식후 실험에는 논문과 예측을 함께 저장하는 CSV가 있습니다. 그림 판독 범위는 판독 해상도에 따른 오차입니다. 참여자 간 변동을 나타내는 신뢰구간과 구분하세요. 다운로드는 브라우저에서 처리합니다.

## 재현

[운동 자료와 설치 방법](../tools/evidence/STAIRS.md)의 `Normalized.mat`를 저장소 밖에 둡니다. 아래 첫 두 명령은 원자료와 함께 실행합니다. 나머지 검사는 저장소의 집계값과 테스트 입력만 사용합니다.

```sh
python tools/evidence/stairs_motion.py "$work/Normalized.mat" --check
python tools/evidence/stairs_traces.py "$work/Normalized.mat" --check
node tools/evidence/meal_stairs_prior.cjs --check --live
python tools/evidence/meal_stairs.py --check
python tools/evidence/stairs_paper.py --check
python -m pytest -q tests/test_stairs.py tests/test_meal_stairs.py
```

각도 그림은 사람마다 같은 조건의 중앙값을 먼저 계산하고 예측과 실측을 비교한 뒤 열 명의 평균만 공개합니다. [재계산 코드](../tools/evidence/stairs_traces.py)와 [한·영 보고서 생성 코드](../tools/evidence/stairs_paper.py)는 150개 위상별로 개인 오차를 먼저 계산합니다. 공유 자료에는 개인별 원시 신호가 없습니다.
