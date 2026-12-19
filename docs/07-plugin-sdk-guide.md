# 07. 바이오 플러그인 SDK & 서드파티 확장 가이드 (Bio-Plugin SDK Guide)

본 문서는 외부 연구자·임상의(서울대병원 SNUH 및 협력 기관)·생체역학/생리학/AI 모델 개발자가 코어 플랫폼 코드를 수정하지 않고도 새로운 **바이오 플러그인(`BioPlugin`)**을 제작·검증·배포·승격하는 전체 SDK 워크플로우를 설명합니다.

> **관련 문서:** [06. 바이오 플러그인 아키텍처 & 장기 AI 진화 가이드](06-bio-plugins-and-ai-evolution.md) · [09. API 레퍼런스](09-api-reference.md) · [ADR-002: Top-Down Multiscale Boundary Bus](adr/ADR-002-top-down-multiscale-boundary-bus.md) · [ADR-006: Honest L0–L5 Fidelity Contract](adr/ADR-006-honest-l0-l5-fidelity-and-abstract-surrogate-contract.md)

---

## 1. 개요 및 확장 철학 (Overview & Plugin Ecosystem)

`human-worldmodel`은 **10년 장기 확장성**을 위해 모든 생물학적·물리적·AI 시뮬레이션 모듈을 `BioPlugin` 인터페이스로 분리했습니다. 현재 내장된 **9대 바이오 플러그인**(`execution_order` 10 → 99)과 동일한 계약으로 서드파티 패키지를 연결할 수 있으며, `pyproject.toml`의 표준 Python `entry_points`(`human_worldmodel.plugins`)만 선언하면 런타임에 자동 발견·등록됩니다.

- **코어 무수정 확장:** `core/`, `coupling/`, `twin/` 코드를 건드리지 않고 새로운 기관계 솔버·오믹스 모델·AI 대리모델을 추가할 수 있습니다.
- **인과적 경계조건 버스(`BoundaryCondition`):** 상류(Upstream) 스케일에서 산출한 물리/생리량(예: `joint_mechanical_load`, `hemodynamic_perfusion`, `tissue_remodeling_feedback`)을 표준 버스로 하류 플러그인에 전달합니다.
- **정직한 정밀도 공개:** 모든 플러그인은 `L0`–`L5` 정밀도 등급(`FidelityLevel`)과 `Subject-Calibrated` vs `Abstract / Surrogate` 구분을 반드시 투명하게 보고합니다.

---

## 2. 플러그인 생명주기 및 계약 (`BioPlugin` & `BioPluginMetadata`)

모든 플러그인은 [`BioPlugin`](../src/human_worldmodel/plugins/base.py) 추상 클래스를 상속하고 [`BioPluginMetadata`](../src/human_worldmodel/plugins/base.py)를 선언합니다.

### 2.1 `BioPluginMetadata` 필수 필드

| 필드 | 타입 | 설명 |
| :--- | :--- | :--- |
| `plugin_id` | `str` | 전역 고유 ID (예: `bio.gut_microbiome`) |
| `name` | `str` | 사람이 읽을 수 있는 플러그인 이름 |
| `version` | `str` | SemVer 버전 (예: `0.1.0`) |
| `body_system_ids` | `tuple[str, ...]` | `configs/body_systems_10yr.yaml`에 정의된 기관계 ID 튜플 |
| `scale` | `ScaleLevel` | `musculoskeletal` · `tissue_fem` · `physiology` · `neural` · `cellular` |
| `execution_order` | `int` | 인과적 실행 순서 (내장 플러그인은 `10, 20, 30, 40, 50, 60, 70, 80, 99`) |
| `supported_modalities` | `tuple[str, ...]` | 수용 가능한 관측 모달리티 (예: `("blood_lab", "microbiome", "cgm")`) |
| `native_python_packages` | `tuple[str, ...]` | 설치 시 자동 감지할 선택적 Python 백엔드 (예: `("scipy", "torch")`) |
| `native_cli_tools` | `tuple[str, ...]` | 설치 시 자동 감지할 선택적 CLI 툴 (예: `("febio4", "opensim-cmd")`) |
| `temporal_tier` | `int` | 멀티레이트 시간 계층 (`1`: Fast ms–s, `2`: Episode, `3`: Intra-day, `4`: Slow Days–Weeks) |
| `substep_dt_seconds` | `float` | 내부 서브스텝 시간 간격(초) |
| `fidelity_basis` | `str` | 기본 근거 유형: `"calibrated_biophysical"` 또는 `"abstract_surrogate"` |

### 2.2 핵심 메서드 계약

- **`assimilate(observations: Sequence[NormalizedObservation]) -> dict[str, Any]`**:
  - `bayesian_scalar_update(prior_mean, prior_std, obs_value, obs_std)`를 활용해 사후 평균과 표준편차를 갱신하고, 실제 관측 모달리티가 축적될수록 `self._fidelity`를 단조 증가(`L0 → L1 → L2 → L3 → L4`)시킵니다.
  - 알 수 없는 지표나 빈 관측 시퀀스에도 예외 없이 안전하게 동작해야 합니다.
- **`step(state: WorldState, intervention: Intervention, dt_seconds: float, boundaries: Sequence[BoundaryCondition]) -> EngineStepResult`**:
  - 유한한 실수(`math.isfinite`)만 `updated_metrics`와 `UncertaintyBounds`에 기록하며, `NaN`/`Inf`를 절대 방출하지 않습니다.
  - 필요 시 `self.last_step_telemetry` 딕셔너리에 3D Studio·Dashboard 시각화를 위한 부가 텔레메트리를 기록합니다.
- **`export_state() -> dict[str, Any]` / `load_state(saved: dict[str, Any]) -> None`**:
  - `TwinStore` 영속화를 위한 무손실 JSON 직렬화 라운드트립을 보장해야 합니다.
- **`effective_fidelity_basis()` / `calibration_status()`**:
  - 관측 증거가 축적되면 `"Subject-Calibrated"`, 인구 사전분포 또는 추상 대리모델 단계이면 `"Abstract / Surrogate"`를 반환합니다.

### 2.3 런타임 데이터 흐름

```mermaid
sequenceDiagram
    participant U as TwinUpdater / CLI
    participant P as Custom BioPlugin
    participant O as MultiscaleOrchestrator
    participant S as StudioStatePayload & Dashboard

    U->>P: assimilate(observations)
    P-->>U: posterior params, upgraded FidelityLevel (L0..L4)
    U->>O: step_multirate(state, intervention)
    O->>P: step(state, intervention, dt_seconds, boundaries)
    P-->>O: EngineStepResult (metrics, UncertaintyBounds, BoundaryConditions)
    O-->>S: WorldState + IntraDayTelemetry + plugin_telemetry
    S-->>S: Honest Badge (Subject-Calibrated vs Abstract / Surrogate)
```

---

## 3. 빠른 시작: 5분 만에 새 플러그인 생성 (`hwm plugin scaffold`)

SDK 스캐폴드 명령은 표준 패키지 구조, `entry_points` 설정, 기본 `pytest` 테스트까지 한 번에 생성합니다.

```bash
hwm plugin scaffold gut_microbiome \
  --out ./hwm_plugin_gut_microbiome \
  --scale physiology \
  --body-system digestive_hepatic,endocrine_metabolic \
  --order 75 \
  --temporal-tier 3
```

### 3.1 CLI 인자 및 슬러그 규칙

| 옵션 | 기본값 | 설명 |
| :--- | :--- | :--- |
| `name` (위치 인자) | *(필수)* | 정규식 `^[a-z][a-z0-9_-]{1,62}$` 준수. `.gitignore` 보호 문자열(`patient`, `phi`, `secret`) 금지 |
| `--out` | `./hwm_plugin_<slug>` | 생성할 출력 디렉터리 경로 |
| `--scale` | `physiology` | `musculoskeletal`, `tissue_fem`, `physiology`, `neural`, `cellular` 중 택1 |
| `--body-system` | `endocrine_metabolic` | 쉼표 구분 기관계 ID (`configs/body_systems_10yr.yaml` 기준) |
| `--order` | `85` | 인과적 실행 순서 (정수 `>= 0`) |
| `--temporal-tier` | `3` | 멀티레이트 시간 계층 (`1`~`4`) |
| `--overwrite` | `False` | 기존 스캐폴드 파일 덮어쓰기 허용 |

생성되는 3개 표준 파일 구조:

```text
hwm_plugin_gut_microbiome/
├── pyproject.toml                       # [project.entry-points."human_worldmodel.plugins"] 포함
├── gut_microbiome_plugin.py             # BioPlugin 서브클래스 템플릿
└── tests/
    └── test_gut_microbiome_plugin.py    # 기본 계약 및 라운드트립 pytest 스위트
```

---

## 4. 5단계 적합성 및 Zero-PHI 검증 (`hwm plugin validate`)

작성한 플러그인은 배포 전 `hwm plugin validate`로 5가지 자동 계약 검증을 통과해야 합니다.

```bash
# 1) 파일 경로, 스캐폴드 디렉터리, dotted import, 또는 등록된 plugin_id 모두 지원
hwm plugin validate ./hwm_plugin_gut_microbiome
hwm plugin validate bio.metabolic_hepatic --json
hwm plugin validate my_pkg.microbiome:GutMicrobiomePlugin --config configs/body_systems_10yr.yaml
```

| # | 검증 항목 (`name`) | 검증 내용 |
| :---: | :--- | :--- |
| 1 | `metadata_and_contract` | `BioPluginMetadata` 필수 속성, `ScaleLevel`, `body_system_ids`(YAML 교차 검증), 유효 `fidelity_basis` 확인 |
| 2 | `assimilate_contract` | 빈 관측·미지 지표 안전 처리, 유한한 사후 파라미터 갱신, 정밀도 등급 단조성 확인 |
| 3 | `step_contract` | 결정론적 유한 `EngineStepResult`, `UncertaintyBounds` 유효성(`ci90_low <= ci90_high`), `BoundaryCondition` 버스 무결성 확인 |
| 4 | `state_roundtrip` | `export_state()` → JSON 직렬화 → `load_state()` 복원 후 파라미터·정밀도·스텝 출력 동등성 확인 |
| 5 | `zero_phi_static` | 소스 트리 내 `SDK_FORBIDDEN_SUBSTRINGS`(`patient`, `phi`, `secret`), 금지 확장자(`.dcm`, `.nii`, `.vcf` 등), 주민등록번호/SSN/VCF 헤더 정적 스캔 |

---

## 5. 패키징 및 동적 등록 (`entry_points`)

스캐폴드된 `pyproject.toml`은 아래와 같이 `human_worldmodel.plugins` 엔트리포인트를 등록합니다.

```toml
[project]
name = "hwm-plugin-gut-microbiome"
version = "0.1.0"
requires-python = ">=3.11"
dependencies = ["human-worldmodel>=0.1.0"]

[project.entry-points."human_worldmodel.plugins"]
gut_microbiome = "gut_microbiome_plugin:GutMicrobiomePlugin"
```

설치(`pip install -e ./hwm_plugin_gut_microbiome`) 후 `BioPluginRegistry.with_builtin_pack(discover_external=True)` 또는 `hwm plugins`를 실행하면 새 플러그인이 `execution_order`에 맞게 자동 편입됩니다.

---

## 6. AI 진화 슬롯 승격 워크플로우 (Champion-Challenger Arena)

기존 7대 AI 진화 슬롯(`configs/ai_evolution_slots.yaml`)의 현역(Champion) 모델을 대체하는 도전자(Challenger) 플러그인을 개발했다면, **Champion-Challenger Arena**로 종단 전향적(Prospective) VVUQ 벤치마크를 수행합니다.

```bash
hwm evolution benchmark \
  --slot metabolic_timeseries \
  --challenger my_pkg.metabolic:NextGenMetabolicPlugin \
  --store data/private/twin_store \
  --seed 42 \
  --out arena_report.json
```

- **승격 조건:** 도전자 모델이 전향적 분할에서 주 지표(MAE/RMSE/MARD 등)를 개선하고, 90% CI 커버리지 및 생리학적 불변량(`PHYSIOLOGICAL_BOUNDS`) 안전 검증을 모두 통과해야 합니다.
- **자동 안전 거부권(Safety Veto):** 생리학적으로 불가능한 수치(음수 혈당, `NaN`, 비물리적 응력 등)나 안전 범위 이탈이 1건이라도 발견되면 정확도와 무관하게 `safety_veto=True`로 승격이 자동 차단됩니다.
- **대시보드 통합:** 생성된 `arena_report.json`은 `hwm dashboard --benchmark-json arena_report.json`으로 전달해 시각화할 수 있습니다.

---

## 7. 안전·보안 및 정직한 정밀도 계약 체크리스트

1. **Zero-PHI:** 플러그인 소스·테스트·문서에 실제 임상·영상·유전체 파일이나 개인 식별자를 절대 포함하지 마십시오. 파일명에 `patient`, `phi`, `secret` 문자열을 사용하지 마십시오.
2. **ALARA 준수:** 불확실성 저감을 위해 CT/PET/X-ray 등 전리방사선 검사를 추천하는 로직을 절대 추가하지 마십시오.
3. **비진단(Non-Diagnostic) 원칙:** 모든 출력은 연구·탐색·가설 생성 목적이며 서울대병원(SNUH) 의료진의 임상 진단을 대체하지 않습니다.
4. **정직한 정밀도(Honest Fidelity):** 아직 관측되지 않았거나 생물학적으로 추상화된 경로는 반드시 `L0` 및 `Abstract / Surrogate`로 명시하십시오([ADR-006](adr/ADR-006-honest-l0-l5-fidelity-and-abstract-surrogate-contract.md)).
