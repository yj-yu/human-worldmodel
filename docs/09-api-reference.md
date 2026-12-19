# 09. CLI · Python API · REST API 레퍼런스 (API Reference)

본 문서는 `human-worldmodel` v0.1.0의 전체 **13개 CLI 서브커맨드(`hwm`)**, **9개 Python 패키지 공개 API**, **로컬 3D Studio REST API**, 그리고 **`StudioStatePayload` v1.0.0 및 JSON Schema 계약**에 대한 공식 레퍼런스입니다.

> **관련 문서:** [01. 아키텍처](01-architecture.md) · [07. 플러그인 SDK 가이드](07-plugin-sdk-guide.md) · [08. 3D 멀티스케일 스튜디오 명세](08-3d-multiscale-studio-spec.md) · [10. 기여자·연구자 가이드](10-contributor-researcher-guide.md)

---

## 1. CLI 레퍼런스 (`hwm` — 13개 서브커맨드)

모든 CLI 명령은 성공 시 종료 코드 `0`, 유효성 오류·보안 가드 실패 시 `stderr`에 `Error: ...`를 출력하고 종료 코드 `1`을 반환합니다.

| # | 명령 | 서브액션 | 주요 옵션 및 기본값 | 기능 요약 |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `hwm status` | — | `--config` (`configs/body_systems_10yr.yaml`), `--store` (`data/private/twin_store`) | 전신 10대 기관계 현황 및 `TwinStore` 기반 실시간 정밀도(`L0`–`L5`) 출력 |
| 2 | `hwm plugins` | — | `--store` (`None`) | 인과 순서(`execution_order`) 기준 9대 내장(+외부 `entry_points`) 플러그인 및 네이티브 백엔드 감지 출력 |
| 3 | `hwm plugin` | `scaffold` | `name` (필수), `--out`, `--scale` (`physiology`), `--body-system` (`endocrine_metabolic`), `--order` (`85`), `--temporal-tier` (`3`), `--overwrite` | 서드파티 `BioPlugin` 패키지·`pyproject.toml`·테스트 스캐폴딩 |
| 3b | `hwm plugin` | `validate` | `target` (필수: `.py`/디렉터리/`module:Class`/`plugin_id`), `--json`, `--config` | 5단계 계약 적합성 + Zero-PHI 정적 보안 검증 |
| 4 | `hwm ingest` | — | `file` (필수), `--store`, `--subject` (`SUBJ-LOCAL000001`), `--force` | CSV / JSON(FHIR·OMOP·MRI·Wearables·MoCap) / NIfTI / C3D / sEMG / VCF 자동 정규화 및 베이지안·칼만 동화(SHA-256 중복 방지) |
| 5 | `hwm simulate-demo` | — | `--days` (`7`), `--store` (`None`) | 9-플러그인 반사실적 시나리오 비교(`sedentary_short_sleep` vs `structured_training_recovery`) |
| 6 | `hwm simulate` | — | `--days` (`14`), `--store` (`None`) | `simulate-demo`의 14일 기본 별칭 |
| 7 | `hwm evolution` | *(단독)* | `--config` (`configs/ai_evolution_slots.yaml`) | 7대 AI 파운데이션 모델 진화 슬롯 목록 출력 |
| 7b | `hwm evolution` | `benchmark` | `--slot` (`all`), `--store`, `--config`, `--challenger` (`module:Class`), `--seed` (`42`), `--out`, `--json` | Champion-Challenger 전향적 VVUQ 아레나 벤치마크 및 결정론적 승격 리포트 생성 |
| 8 | `hwm optimize` | — | `--days` (`28`), `--budget` (`48`), `--store`, `--max-injury-risk` (`0.45`), `--max-postprandial` (`165.0`), `--max-sbp` (`145.0`), `--min-glucose-nadir` (`70.0`), `--seed` (`42`), `--out`, `--json` | FEM 손상 위험·혈당·혈압 안전 제약을 강제하는 다목적 Pareto 개입 최적화 |
| 9 | `hwm trial` | — | `--arms` (`baseline,structured_hypertrophy,metabolic_zone2` 또는 `.json`), `--days` (`28`), `--draws` (`25`), `--design` (`parallel`\|`abab`), `--store`, `--seed` (`42`), `--out`, `--json` | Kalman 사후 분포 몬테카를로 드로우 기반 가상 N-of-1 임상시험(ATE, 90% CI, $P(\text{superiority})$) |
| 10 | `hwm audit-repo` | — | `--root` (`None`) | 리포지토리 내 금지 의료/유전체 확장자 스캔(`.git`, `.venv`, `.agents` 제외). Zero-PHI 게이트 |
| 11 | `hwm store` | `inspect` | `--store`, `--metric`, `--modality`, `--limit` (`10`), `--json` | JSON+SQLite `TwinStore` 요약, SHA-256 계보, 관측치 필터 조회 |
| 11b | `hwm store` | `export` | `--store`, `--out`, `--kind` (`snapshot`\|`manifest`) | 전체 스냅샷 또는 JSON Schema 준수 매니페스트 내보내기 |
| 11c | `hwm store` | `validate` | `--store`, `--json` | 3개 표준 Draft 2020-12 JSON Schema 검증 |
| 12 | `hwm studio` | — | `--store`, `--host` (`127.0.0.1`), `--port` (`8765`), `--no-browser` | 루프백 전용 5-스케일 포토리얼리스틱 WebGL2 3D 스튜디오 서버 실행 |
| 13 | `hwm dashboard` | — | `--store`, `--out` (**필수** HTML 경로), `--days` (`14`), `--mode` (`2d`\|`3d`\|`hybrid`, 기본 `hybrid`), `--optimize`, `--scenarios-json`, `--pareto-json`, `--benchmark-json` | Zero-CDN 단독 인터랙티브 HTML 디지털 트윈 대시보드 생성(`verify_zero_cdn_html()` 검증) |

---

## 2. Python 패키지 레퍼런스 (`human_worldmodel.*`)

### 2.1 `human_worldmodel.core`
- **상태 & 개입 (`core/state.py`):** `WorldState`, `Intervention`, `ScaleLevel`(`musculoskeletal`, `tissue_fem`, `physiology`, `neural`, `cellular`), `FidelityLevel`(`L0`–`L5`), `UncertaintyBounds` (`ci50`, `ci90`, `ci95`, `epistemic_std`, `aleatoric_std`, `from_mean_std()`), `BoundaryCondition`.
- **기관계 레지스트리 (`core/registry.py`):** `BodySystemSpec`, `BodySystemRegistry.from_yaml()`.

### 2.2 `human_worldmodel.twin`
- **영속 저장소 (`twin/store.py`):** `TwinStore(store_dir, subject_pseudonym="SUBJ-LOCAL000001")` — `twin_store.sqlite`(6개 테이블: `subject_manifest`, `ingestion_events`, `observations`, `world_state_snapshots`, `vvuq_residuals`, `anatomical_meshes`) + `twin_state.json` 이중 기록.
  - 주요 메서드: `hydrate_registry()`, `snapshot_registry()`, `save()`, `close()`, `has_ingested_sha256()`, `append_observations()`, `query_observations()`, `record_vvuq_residual()`, `query_vvuq_residuals()`, `append_world_state()`, `query_state_history()`, `register_mesh_asset()`, `list_mesh_assets()`, `get_prospective_splits()`, `list_ingested_sources()`, `export_manifest()`, `export_snapshot()`, `validate()`, `replay_events()`, `replay_state()`.
- **정규화 및 자동 동화 (`twin/normalizer.py`, `twin/updater.py`):** `UniversalDataNormalizer` (`normalize_file`, `normalize_json_payload`), `resolve_metric_alias`, `TwinUpdater` (`ingest_file`, `ingest_dict`, `assimilate_observations`), `TwinUpdateReport`.
- **스키마 검증 (`twin/schema_validator.py`):** `load_schema`, `validate_instance`, `validate_against_schema`.

### 2.3 `human_worldmodel.ingestion`
8개 Zero-PHI 임상/센서/영상/유전체 어댑터 모듈:
- **DICOM (`dicom_anonymizer.py`):** `PHI_TAGS_TO_REMOVE`, `DATE_TAGS_TO_SHIFT`, `make_pseudonym`, `anonymize_metadata_dict`, `audit_metadata_for_phi`, `anonymize_dicom_file`.
- **HL7 FHIR (`fhir_loader.py`):** `BiomarkerEvent`, `load_fhir_observations`.
- **SNUH OMOP CDM v5.4 (`omop_adapter.py`):** `OMOP_CONCEPT_MAP`, `OMOP_UNIT_CONCEPT_MAP`, `OMOP_PHI_FIELDS`, `is_omop_measurement_csv`, `is_omop_measurement_payload`, `parse_omop_measurement_rows`, `parse_omop_measurement_csv`, `parse_omop_measurement_json`, `load_omop_measurements`.
- **CGM (`cgm_adapter.py`):** `CGMReading`, `CGMSummary`, `MMOL_L_TO_MG_DL`, `is_cgm_csv`, `summarize_cgm_readings`, `load_cgm_csv`.
- **Wearables (`wearables_adapter.py`):** `is_wearables_csv`, `is_wearables_json_payload`, `normalize_sleep_efficiency`, `normalize_spo2_pct`, `load_wearables_csv`, `load_wearables_json`.
- **Imaging / NIfTI / TotalSegmentator (`imaging_adapter.py`):** `NiftiHeader`, `NiftiVolumeSummary`, `TotalSegmentatorRunResult`, `is_totalsegmentator_available`, `build_totalsegmentator_command`, `run_totalsegmentator`, `parse_nifti1_header`, `read_nifti_label_volumes`, `normalize_nifti_file`, `normalize_totalsegmentator_json`, `discover_anatomical_meshes`, `register_discovered_meshes`.
- **MoCap / C3D / sEMG (`mocap_adapter.py`):** `C3DData`, `parse_c3d_file`, `normalize_c3d_file`, `normalize_opencap_mot`, `normalize_opencap_trc`, `normalize_opencap_csv`, `normalize_opencap_json`, `normalize_semg_csv`.
- **Genomics PGx/PRS (`genomics_adapter.py`):** `CURATED_TRAIT_PRIORS`, `CURATED_PGX_LOCI`, `CURATED_PRS_DOMAINS`, `audit_genomics_payload_privacy`, `normalize_vcf_file`.

### 2.4 `human_worldmodel.coupling`
- **멀티레이트 오케스트레이터 (`coupling/orchestrator.py`):** `MultiscaleOrchestrator` (`step`, `step_multirate`, `run_trajectory`, `run_multirate_trajectory`, `compare_scenarios`), `MultiRateConfig`, `IntraDayTelemetry` (24-pt 10종 파형 배열), `SimulationStepRecord`, `DetailedStepRecord`.
- **칼만 동화 및 안전 (`coupling/assimilation.py`):** `KalmanBayesianAssimilator` (`from_registry`, `predict`, `update`, `uncertainty_breakdown`, `recommend_next_measurements`, `sample_posterior_params`, `export_state`, `load_state`), `DriftDetector`, `DriftAlert`, `check_clinical_outliers`, `CANONICAL_PARAMETER_SPECS`, `FORBIDDEN_IONIZING_MODALITIES`, `RECALIBRATION_CHECKLIST`, `NON_DIAGNOSTIC_DISCLAIMER`, `SNUH_CLINICIAN_REFERRAL`.
- **순수 Python 수치 코어 (`coupling/numerics.py`):** `rk4_step`, `rk4_integrate`, `cholesky`, `mat_inv`, `ensure_spd`, `is_psd`, `normal_ci_bounds`, `Z50`, `Z90`, `Z95`, `has_numpy`, `has_scipy`.

### 2.5 `human_worldmodel.plugins`
- **기반 및 레지스트리:** `BioPlugin`, `BioPluginMetadata`, `NormalizedObservation`, `bayesian_scalar_update`, `BioPluginRegistry` (`ENTRY_POINT_GROUP = "human_worldmodel.plugins"`, `with_builtin_pack`, `register`, `discover_entry_points`, `get`, `ordered_plugins`, `build_orchestrator`).
- **9대 내장 플러그인:** `GenomicsVirtualCellPlugin`, `ImagingAnatomyPlugin`, `NeuralBrainPlugin`, `MusculoskeletalBiomechanicsPlugin`, `TissueFEMPlugin`, `CardiovascularHemodynamicsPlugin`, `MetabolicHepaticPlugin`, `RespiratoryRenalPlugin`, `AIWorldModelSurrogatePlugin`.
- **플러그인 SDK (`plugins/sdk.py`):** `ScaffoldResult`, `ConformanceCheckResult`, `PluginValidationReport`, `SDK_FORBIDDEN_SUBSTRINGS`, `SDK_FORBIDDEN_EXTENSIONS`, `validate_plugin_slug`, `scaffold_plugin`, `validate_plugin`.

### 2.6 `human_worldmodel.evolution`
- **레지스트리 (`evolution/registry.py`):** `AIEvolutionSlot`, `ModelEvolutionRegistry`.
- **Champion-Challenger Arena (`evolution/arena.py`):** `EvolutionArena`, `AdaptiveCalibrationChallenger`, `ArenaBenchmarkReport`, `BenchmarkDataset`, `CandidateEvalResult`, `PromotionDecision`, `SlotBenchmarkSpec`, `VVUQMetrics`, `PHYSIOLOGICAL_BOUNDS`, `SLOT_BENCHMARK_SPECS`, `audit_physiological_invariants`, `compute_vvuq_metrics`, `compute_reproducibility_hash`, `decide_promotion`, `load_challenger_plugin`.
- **Pareto 최적화 (`evolution/optimizer.py`):** `CounterfactualParetoOptimizer`, `OptimizationBounds`, `SafetyConstraints`, `ParetoSolution`, `ParetoOptimizationReport`, `ALARA_SAFETY_NOTE`.
- **가상 N-of-1 임상시험 (`evolution/trial.py`):** `VirtualNof1TrialEngine`, `TrialArmSpec`, `TrialEndpointSummary`, `ArmComparison`, `VirtualTrialReport`, `BUILTIN_TRIAL_ARMS`, `TRIAL_ENDPOINTS`, `get_builtin_trial_arm`, `load_custom_arms_json`.

### 2.7 `human_worldmodel.studio3d`
- **텔레메트리 빌더 (`studio3d/payload.py`):** `STUDIO_PAYLOAD_SCHEMA_VERSION` (`"1.0.0"`), `HONEST_CALIBRATION_ABSTRACT`, `HONEST_CALIBRATION_SUBJECT`, `ALARA_NOTICE`, `build_studio_payload`, `dumps_strict_json`, `safe_basename`, `sanitize_json_value`.
- **Zero-CDN HTML 번들러 (`studio3d/bundle.py`):** `STUDIO_ASSET_FILES`, `STUDIO_HTML_ASSET`, `STUDIO_CSS_ASSET`, `STUDIO_JS_ASSETS`, `build_studio_html`, `write_studio_html`, `get_studio_inline_assets`, `read_studio_asset`, `read_studio_asset_bytes`, `serialize_embedded_json`, `verify_zero_cdn_html`.
- **로컬호스트 서버 (`studio3d/server.py`):** `LOOPBACK_HOSTS`, `MAX_REQUEST_BODY_BYTES` (`2097152`), `StudioServerConfig`, `StudioServerState`, `StudioThreadingHTTPServer`, `create_studio_server`, `serve_studio`, `validate_loopback_host`.

### 2.8 `human_worldmodel.dashboard`
- **상수:** `DASHBOARD_ASSET_PACKAGE`, `DASHBOARD_ASSET_SUBDIR`, `DASHBOARD_HTML_ASSET`, `DASHBOARD_CSS_ASSET`, `DASHBOARD_JS_ASSET`, `DASHBOARD_ASSET_FILES`, `VALID_DASHBOARD_MODES` (`frozenset({"2d", "3d", "hybrid"})`), `DEFAULT_DASHBOARD_TITLE`.
- **공개 함수 (`dashboard/generator.py`):**
  - `read_dashboard_asset(filename: str) -> str`
  - `load_scenarios_json(path, *, days: int) -> tuple[dict[str, list[Intervention]], dict[str, list[dict[str, Any]]]]`
  - `load_pareto_json(path) -> dict[str, Any]`
  - `load_benchmark_json(path) -> dict[str, Any]`
  - `build_dashboard_payload(store_dir=None, *, mode="hybrid", days=14, optimize=False, optimize_budget=24, optimize_seed=42, scenarios_json=None, pareto_json=None, benchmark_json=None, store=None, body_systems_config=None, evolution_config=None) -> dict[str, Any]`
  - `build_dashboard_html(payload, *, mode=None, title=DEFAULT_DASHBOARD_TITLE) -> str`
  - `write_dashboard_html(out_path, *, store_dir=None, mode="hybrid", days=14, optimize=False, optimize_budget=24, optimize_seed=42, scenarios_json=None, pareto_json=None, benchmark_json=None, payload=None, title=DEFAULT_DASHBOARD_TITLE) -> tuple[Path, dict[str, Any]]`

### 2.9 `human_worldmodel.engines` (하위 호환 레거시 계약)
- `ScaleEngine`, `EngineStepResult`, `MusculoskeletalEngine`, `PhysiologyEngine`.

---

## 3. Localhost 3D Studio REST API 레퍼런스 (`hwm studio`)

- **보안 정책:** 루프백 호스트(`127.0.0.1`, `localhost`, `::1`) 전용 바인딩, 최대 요청 본문 `2 MiB` (`413 payload_too_large`), `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`.
- **표준 오류 JSON 형식:** `{"error": "<code>", "message": "<msg>", "status": <int>}`.

| 메서드 | 경로 | 쿼리 / 본문 | 정상 응답 | 주요 오류 코드 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` / `HEAD` | `/`, `/index.html` | — | `200 text/html; charset=utf-8` (라이브 3D Studio HTML) | `405` |
| `GET` / `HEAD` | `/favicon.ico` | — | `204 No Content` | — |
| `GET` / `HEAD` | `/assets/<file>` | 허용 목록(`STUDIO_ASSET_FILES`) | `200 text/css` 또는 `application/javascript` | `403`, `404` |
| `GET` / `HEAD` | `/api/health` | — | `200 JSON`: `{status, service, version, schema_version, store_dir, has_store, subject_pseudonym, loopback_only}` | — |
| `GET` / `HEAD` | `/api/state`, `/api/snapshot` | `?days=1..90&optimize=true\|false` | `200 JSON`: `StudioStatePayload` v1.0.0 (비변경 읽기 전용) | `400` |
| `GET` / `HEAD` | `/api/export/html` | `?days=1..90&optimize=true\|false` | `200 text/html` (`Content-Disposition: attachment; filename="hwm_studio_snapshot.html"`) | `400` |
| `POST` | `/api/simulate` | `{days, intervention, include_baseline}` | `200 JSON`: `{status, days, intervention, payload, trajectory, intraday_waveforms, baseline_trajectory}` (비변경) | `400`, `413` |
| `POST` | `/api/assimilate` | `{source_name?, force?, payload? \| metrics? \| csv?}` | `200 JSON`: `{status, report, payload}` (잠금 하에 `TwinStore` 갱신) | `400`, `413` |
| `POST` | `/api/optimize` | `{days, budget, seed, max_injury_risk, max_postprandial, max_sbp, min_glucose_nadir}` | `200 JSON`: `ParetoOptimizationReport` + `safety_margins` (비변경) | `400`, `413` |

---

## 4. `StudioStatePayload` v1.0.0 및 JSON Schema 명세

### 4.1 `StudioStatePayload` v1.0.0 최상위 18개 키 (+ Dashboard 확장 키)
- **기본 18개 키:** `schema_version` (`"1.0.0"`), `generated_at`, `mode`, `subject`, `safety`, `intervention`, `world_state`, `intraday_waveforms`, `scale_views` (`L1_surface`, `L2_musculoskeletal`, `L3_organs_fem`, `L4_neural`, `L5_cellular`), `body_systems`, `plugins`, `trajectories`, `vvuq`, `evolution_slots`, `pareto_frontier`, `pareto_report`, `lineage`, `anatomical_meshes`.
- **`build_dashboard_payload()` 추가 확장 키:** `posterior_parameters` (18개 Kalman 사후 파라미터), `kalman_summary`, `evolution_benchmark`, `dashboard_meta`, 그리고 `vvuq.residuals` / `vvuq.by_metric` / `vvuq.recalibration_checklist`.

### 4.2 3개 공식 Draft 2020-12 JSON Schema (`schemas/`)
- [`schemas/person_manifest.schema.json`](../schemas/person_manifest.schema.json) — `Subject Digital Twin Manifest`
- [`schemas/biomarker_event.schema.json`](../schemas/biomarker_event.schema.json) — `Canonical Biomarker Event`
- [`schemas/world_state.schema.json`](../schemas/world_state.schema.json) — `Multiscale Human World State`
