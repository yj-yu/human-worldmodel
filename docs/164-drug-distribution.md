# 164 · 혈중 약물이 어디에 남는지 확인하는 방법

[전신](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure) · [혈관](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/blood) · [결합부](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/target) · [요당](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/day) · [가상 물질](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/tracer) · [상호작용](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/interactions) · [초기 관측](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/forecast) · [오차 분석](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/evidence) · [English](https://yj-yu.github.io/human-worldmodel/?lang=en#world/exposure)

엠파글리플로진에 관한 **공개 연구의 집단 평균**으로 모델링했습니다. 복용이나 병용 판단에는 쓸 수 없습니다. 실험은 전신 일정과 분리됩니다. 3D 실험실 목록에서 **약물 분포**를 열거나 다음 문장으로 시작하세요.

| 입력 | 확인할 내용 |
|---|---|
| `약물 분포` | 장기를 눌러 평균 농도와 질량을 바꿔 봅니다. 시간은 마지막 투입 직후부터 셉니다. |
| `약물 실험 공복 10mg 2시간 뒤 혈중 농도` | 혈장과 전혈, 혈구, 비결합분이 각각 얼마나 되는지 비교합니다. |
| `엠파글리플로진 결합부` | 극저온 전자현미경으로 얻은 7VSI 구조의 단면을 회전합니다. |
| `약물 상호작용 리팜피신` | 전체 노출량을 알아도 초기 피크를 놓치는 사례를 봅니다. |
| `약물 실험 보정` | 1·2·4시간의 집단 평균을 차례로 공개합니다. 검증에는 남은 시점만 씁니다. |
| `약물 실험 사례` | 연구군별 최대 오차와 마지막 채혈을 비교하고 잔차를 CSV로 내려받습니다. |
| `약물 실험 가상 물질` | 입력 질량, 흡수, 혈장 결합, 조직 분배, 저장, 제거 계수를 바꿉니다. |

## 같은 혈액 수치로 두 분포가 가능합니다

정맥 혈장 농도는 공복 10 mg 단회 기준 2시간에 107.0 ng/mL입니다. 혈장 단백질에 결합한 92.2와 비결합 14.8의 합입니다. 전혈은 혈장과 혈구의 농도를 각 부피 비율로 가중해 78.5 ng/mL가 됩니다. 이 네 값을 더하면 중복입니다. `혈액 성분`에서 혈구용적률과 혈구 분배 가정을 바꾸고 혈장과 전혈을 비교해 보세요. 혈구 질량 비율, 방사능 분포, 원물질 농도비는 서로 다른 측정입니다. [검체와 노출의 단위](../tools/evidence/EXPOSURE_BALANCE.md)

혈액만으로 어떤 조직에 약물이 오래 남는지 판별할 수 있는지 시험했습니다. 24개 상태의 양의 선형 순환계에서 같은 혈류를 받는 근육 일부와 지방의 역할을 바꾸고 느린 저장 위치도 옮겼습니다. 안정 시에는 두 모형의 혈장 농도와 소변 미변화체는 모두 같습니다. 24시간의 지방 잔류량은 약 0.068과 0.510 mg으로 다릅니다. 근육 혈류를 두 배로 바꾸면 구분이 가능해지지만 2시간 혈장 차이는 약 0.89 ng/mL에 그칩니다. 실제 운동에서는 다른 혈관도 반응합니다. [모델 구성과 보존식](../tools/evidence/EXPOSURE_REGIONAL.md)

- 유량과 부피는 70 kg 성인의 기준치입니다. 3D 표면은 BodyParts3D의 해부학적 위치입니다. 색은 선택한 구획의 가정한 평균 농도를 `log(1 + 농도/10)`으로 바꾸어 200 ng/mL에서 포화시킵니다. 지방과 기타 조직은 수치로만 볼 수 있습니다. 혈관 옆 수치는 혈장 농도이고 질량표의 혈액 농도는 전혈입니다.
- [적혈구 형상](88-gas.md)은 반지름 3.91 µm의 양면이 오목한 근사 곡면입니다. 21 µm 내경의 혈관과 이동 속도는 설명용이고 혈장 단백질 및 약물 표식은 확대했습니다. 표식 개수로 실제 분자 수를 추정할 수 없습니다. 혈구용적률의 변화는 농도와 수지에 반영합니다. 화면의 적혈구 수는 고정입니다.
- [결합 구조](../tools/evidence/EXPOSURE_POSE.md)는 사람 SGLT2–MAP17과 결합한 약물의 7VSI 좌표입니다. 31개 비수소 원자와 34개 연결을 보입니다. 점유율, 친화도, 결합 속도는 계산하지 않습니다.
- 가상 물질은 물성을 가정하는 선형 추적자입니다. 혈류와 혈구 분배는 기존 설정을 사용합니다. 저장 위치를 바꾸거나 새로운 계수를 넣을 수 있습니다. 물질의 분자량은 몰 농도 환산에만 사용합니다. 입력 계수로 분자 구조나 약효, 독성, 임상 성공률을 추측하지 않습니다.

## 시계와 분모 확인하기

한 번 투입하면 24시간 또는 72시간을 볼 수 있습니다. 5일째는 24시간 간격으로 5회 투입한 직후를 0으로 놓습니다. 앞의 네 번에서 남은 양이 있습니다. AUC는 마지막 투입부터 정맥 혈장 농도를 적분한 값입니다. 질량표에는 첫 투입부터 누적한 제거량이 포함됩니다. 기준 모형의 5일째 24시간에서 미변화 약물은 마지막 구간에 2.27 mg, 처음부터 누적 10.98 mg입니다. 신장 외 제거를 간의 대체 경로로 두었고 대사산물별 농도는 알 수 없습니다.

신장 화면에서 **현재 전신의 24시간 혈당**을 선택할 수 있습니다. 전신 일정 시작과 약물 실험의 마지막 투입을 맞춥니다. 짧은 일정은 같은 인물과 사건으로 24시간을 다시 계산합니다. 약물 화면의 식후 조건은 흡수와 도달률에 관한 가정입니다. 전신 식단으로부터 자동 판정하지 않습니다. 고정 혈당 또는 전신의 1분별 혈당을 절대 여과율과 곱해 여과되는 포도당을 계산하고 집단 반응 곡선을 적용합니다. 혈당 되먹임과 삼투성 이뇨는 생략했습니다. 체표면적 보정 eGFR은 약물 청소율 가정에만 쓰며 절대 여과율과 독립입니다. [요당 모형과 오차](../tools/evidence/EXPOSURE_DEVELOPMENT.md)

## 어떤 결과를 믿을 수 있나

1. [상호작용](../tools/evidence/EXPOSURE_CURATED.md) 화면은 임상시험에서 보고한 병용/단독 AUC 비를 입력으로 씁니다. **청소율만 달라진다**는 가설로 시간별 비를 얼마나 재현할 수 있는지 시험합니다. 리팜피신 단회 병용에서 0.3시간 비는 관측 2.38, 모형 1.00입니다. 24시간에는 0.99와 1.87로 오차의 방향이 바뀝니다. 이 자료만으로 분자 기전을 결정할 수 없습니다.
2. [관측값 보정](../tools/evidence/EXPOSURE_REWEIGHT.md)은 공복 243개, 식후 162개의 질량을 보존하는 모형에 가중치를 줍니다. 세 논문의 평균 곡선은 개발 중 이미 본 자료입니다. 범위는 모형 간 차이를 반영하며 개인의 예측 구간으로 검증된 적이 없습니다. 직접 값을 바꾸면 기존 연구와의 비교 점수를 숨깁니다.
3. **이후 논문 비교**에서는 모형을 고정한 뒤 별도 연구팀이 정리한 자료를 열었습니다. 1·2시간만 알려주고 24시간까지 검증했습니다. 절대 오차를 해당 곡선의 최대 관측 평균으로 나누어 연구별로 같은 비중을 줬습니다. 건강인 4편의 55개 평균에서 12.61% → 6.41%, 당뇨·신기능 연구 2편의 52개 평균에서 7.90% → 9.84%였습니다. 전향적 임상 검증은 남아 있습니다.
4. [신장 청소율의 재검증](../tools/evidence/EXPOSURE_RENAL.md)에서 전체 청소율에 신기능의 세제곱근을 반영해 일부 후기 값은 개선됐습니다. 다른 연구의 세 신기능 저하군 평균 오차는 6.52%에서 7.08%로 증가해 기본값은 유지했습니다.

## 같은 시점끼리 오차를 비교하기

[사례 비교](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/cases)에서 7편의 17개 연구군을 선택할 수 있습니다. **4시간 이후 고정**을 누르면 입력값이 늘어나도 같은 후기 표본으로 채점합니다. **입력 이후**로 바꾸면 보정한 시점 이후의 모든 채혈값으로 점수를 냅니다. 입력 개수에 따라 채점에 쓰는 표본 개수가 달라집니다. 아래 두 사례는 같은 후기 시점만 사용했습니다.

| 식후 25 mg 단독 연구군 | 1·2시간으로 예측 | 여기에 4시간 추가 | 6시간 관측 평균과 두 예측값 (ng/mL) |
|---|---:|---:|---|
| [Li 등](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/cases/fed) | 9.64% | 13.27% | 관측 209.6, 예측 249.2 → 266.4 |
| [Macha 등, 겜피브로질 연구의 대조군](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/cases/control) | 19.93% | 5.45% | 관측 143.0, 예측 213.9 → 156.2 |

Li 연구에서 4~6시간의 관측 평균은 25.5% 줄었습니다. 처음 두 시점을 쓴 예측은 3.8%만 줄었습니다. 4시간 관측값을 추가하면 이후 곡선도 올라가 과대 추정이 더 심해집니다. 이 차이만으로 식사나 약물의 작용 기전을 결정할 수 없습니다. Macha 연구의 마지막 채혈은 23시간입니다.

[신기능 사례](https://yj-yu.github.io/human-worldmodel/?lang=ko#world/exposure/cases/renal)에서는 청소율 가정 세 가지를 바꿔 볼 수 있습니다. **마지막 채혈**이 잘 맞아도 그 전의 채혈을 놓칠 수 있습니다. 표의 FDA 비교치는 심사 자료에 기재된 모형의 대표값으로 계산했습니다. 이 연구에 사용된 50 mg은 원 연구의 과거 시험 조건입니다. 직접 입력하는 약물 분포 실험과 분리했습니다.

[재현 프로그램](../tools/evidence/exposure_cases.py)은 [Alejandro 등의 정리 자료와 이용 조건](../tools/evidence/EXPOSURE_CURATED.md#attribution-and-files)에 따라 단위를 통일한 관측 평균과 새로 계산한 예측값을 대조합니다. 연구별 유효 표본과 시점은 [사전 계획](../tools/evidence/EXPOSURE_CIRCUITS_PLAN.md)을 따릅니다. 사례 화면의 그래프는 1시간부터 시작하며 결과 CSV에는 선택한 채점 구간만 들어갑니다. 아래 명령은 Python, NumPy, SciPy와 새 임시 폴더가 필요합니다.

```sh
python -m tools.evidence.exposure_strata /tmp/renal-inputs --fetch --out /tmp/strata.json
python -m tools.evidence.exposure_cases /tmp/renal-inputs --check
```

## 재현과 출처

실험실의 ⓘ 버튼은 브라우저 안에 있는 [참고문헌](15-source-index.md)을 사용합니다. 공개 자료의 저작권과 재현 절차는 위 문서에 연결했습니다. 프로그램은 원본 연구 파일이나 환자 자료를 불러오지 않습니다. 내려받는 CSV는 이 실험실의 시간과 단위를 따릅니다. 혈중 모형은 1분, 관측 보정은 마지막 공개 시점부터 15분 간격에 일부 연구 시점을 추가합니다.

```sh
python -m tools.evidence.exposure_browser --check
python -m pytest tests/test_exposure*.py tests/test_kinetic_flow.py
python -m pytest tests/test_pages_demo.py -k drug_distribution
```

[DBCLS BodyParts3D](https://lifesciencedb.jp/bp3d/) · [Zake 등, 2021, S2](https://doi.org/10.1371/journal.pone.0249594.s002) · [Niu 등, 2022](https://doi.org/10.1038/s41586-021-04212-9) · [7VSI](https://doi.org/10.2210/pdb7vsi/pdb) · [Alejandro, Elias, Babaeva, König, 2026](https://doi.org/10.5281/zenodo.18480677)
