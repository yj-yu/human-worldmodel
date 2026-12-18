# 06. 바이오 플러그인 아키텍처 & 장기 AI 진화 가이드

본 문서는 `human-worldmodel`이 **어떤 새 의료·생체 데이터가 들어와도 즉시 개인 트윈을 갱신하고**, 향후 10년간 **새로운 바이오 시뮬레이터와 AI 파운데이션 모델을 무중단으로 교체·진화**시키는 방법을 설명합니다.

---

## 1. 내장 9대 바이오 플러그인 생태계

모든 플러그인은 `src/human_worldmodel/plugins/base.py`의 `BioPlugin` 인터페이스를 구현하며, 인과적 생물학 순서(`execution_order`)에 따라 경계조건(Boundary Condition)을 주고받습니다.

| 실행 순서 | Plugin ID | 담당 기관계 | 연동 외부 바이오 툴 (설치 시 자동 감지) |
| :---: | :--- | :--- | :--- |
| 10 | `bio.genomics_virtual_cell` | 세포·유전체, 면역·혈액 | PyTorch, AnnData, cyvcf2, bcftools (Arc *State* / Evo 2 / Biohub 브릿지) |
| 20 | `bio.imaging_anatomy` | 피부·외피(3D), 근골격, 간 | TotalSegmentator, 3D Slicer, MONAI, pydicom, nibabel, SimpleITK |
| 30 | `bio.neural_brain` | 신경계 (거시 뇌·말초 sEMG) | The Virtual Brain (TVB), MNE-Python, Brian2 |
| 40 | `bio.musculoskeletal` | 근골격계 | OpenSim, MyoSuite (MuJoCo), OpenCap |
| 50 | `bio.tissue_fem` | 근골격 국소 조직 (디스크/연골/뼈) | FEBio (`febio4` / `febio3`) |
| 60 | `bio.cardiovascular` | 심혈관계 | Pulse Physiology Engine, SimVascular (`svsolver`), OpenFOAM |
| 70 | `bio.metabolic_hepatic` | 내분비·대사계, 소화기·간·장내미생물 | SciPy, CGM Minimal Model, OpenCOR/CellML |
| 80 | `bio.respiratory_renal` | 호흡기계, 신장·비뇨기계 | Pulse Physiology Engine |
| 99 | `bio.ai_worldmodel_surrogate` | 전신 통합 (회복력·부하·노화속도) | PyTorch, JAX, ONNX Runtime (Unified AI World Model Slot) |

---

## 2. 언제든 새 데이터가 들어오면 자동 업데이트 (`hwm ingest`)

향후 서울대병원 건강검진 결과, MRI 체적 분석 결과, 웨어러블/CGM 시계열, 유전체 VCF 파일이 생길 때마다 아래 한 줄로 트윈을 갱신합니다.

```bash
# 1) 한국어/영어 건강검진 CSV 또는 HL7 FHIR JSON 투입
hwm ingest data/synthetic/snuh_checkup_sample.csv

# 2) MRI/DEXA 세그멘테이션 측정치 JSON 투입
hwm ingest data/synthetic/mri_anatomy_sample.json

# 3) 보정된 내 트윈으로 14일 반사실적 시뮬레이션 실행
hwm simulate --days 14
```

### 내부 자동 업데이트 루프
1. **UniversalDataNormalizer:** 파일 확장자 및 한국어/영어 검사명(`공복혈당`, `당화혈색소`, `골격근량`, `간지방`, `디스크높이`, LOINC 코드 등)을 자동 인식해 표준 `NormalizedObservation`으로 변환합니다.
2. **VVUQ 사전 예측 오차 기록:** 직전 `WorldState`에 해당 지표의 예측값이 있었다면, 실측값과의 절대 오차(`abs_error`)를 `vvuq_residuals`에 자동 기록합니다.
3. **베이지안 사후 업데이트(Bayesian Data Assimilation):** 각 플러그인이 사전분포(Prior)와 새 관측치의 정밀도($1/\sigma^2$)를 결합해 개인 파라미터를 갱신하고, **불확실성(90% 신뢰구간 폭)을 자동으로 축소**합니다.
4. **정밀도 등급 자동 승격:** 실제 관측 모달리티가 쌓일수록 해당 기관계의 등급이 `L0 → L1 → L2 → L3 → L4`로 자동 상승합니다.
5. **Local-First 영속 저장:** 갱신된 파라미터와 최신 `WorldState`는 `.gitignore`로 보호되는 로컬 `data/private/twin_store/twin_state.json`에만 저장됩니다.

---

## 3. 향후 10년 AI 발전에 따른 모델 핫스왑 (Evolution Slots)

`configs/ai_evolution_slots.yaml`에는 7개의 AI 진화 슬롯이 정의되어 있습니다.

- 외부 파이썬 패키지에서 `pyproject.toml`의 `[project.entry-points."human_worldmodel.plugins"]`로 새 플러그인을 등록하면 `BioPluginRegistry.with_builtin_pack()`이 자동으로 로드합니다.
- 2027~2036년에 더 뛰어난 3D 의료 세그멘테이션 모델, Physics-Informed Neural Operator, 또는 차세대 Virtual Cell 파운데이션 모델이 출시되면, 기존 데이터와 스키마를 건드리지 않고 해당 슬롯 플러그인만 교체한 뒤 본인 종단 VVUQ 데이터로 성능 우위를 검증해 승격(Champion-Challenger)할 수 있습니다.
