# ADR-003: 이벤트 소싱 SQLite + 하위 호환 JSON 이중 기록 TwinStore v2 (Event-Sourced SQLite TwinStore)

| 항목 | 내용 |
| :--- | :--- |
| **Status** | Accepted |
| **Date** | 2026-12-18 |
| **Deciders** | human-worldmodel Architecture Team |
| **Related Docs** | [01. 아키텍처](../01-architecture.md), [03. SNUH 임상 데이터 프로토콜](../03-snuh-clinical-data-protocol.md), [09. API 레퍼런스](../09-api-reference.md), [ADR-001](ADR-001-local-first-privacy-preserving-data-lake.md) |

---

## 1. 컨텍스트 (Context)

초기 `TwinStore`는 단일 `twin_state.json` 스냅샷만 저장했기 때문에 10년 종단 데이터(수만 건의 CGM/웨어러블/검진 관측치, VVUQ 사전 예측 오차 이력, 3D 해부 메쉬 레지스트리)에 대한 시계열 질의, 전향적 분할(Prospective Split), SHA-256 기반 중복 방지 및 이벤트 리플레이를 효율적으로 지원하기 어려웠습니다. 반면 기존 CLI·테스트·도구가 `twin_state.json`을 직접 참조하는 하위 호환성도 유지해야 합니다.

## 2. 결정 (Decision)

Python 표준 라이브러리 `sqlite3` 기반의 **이벤트 소싱 `twin_store.sqlite`**와 **하위 호환 `twin_state.json`**을 함께 유지하는 **이중 기록(Dual-Write) `TwinStore` v2**를 채택합니다.

1. **6개 정규화 SQLite 테이블 (`twin_store.sqlite`):**
   - `subject_manifest`: 가명, 좌표계(`subject_ras_v1`), 임상 파트너(`SNUH`), 메타데이터.
   - `ingestion_events`: 소스 파일 베이스네임, SHA-256 해시, 어댑터명, 모달리티, 투입 시각(소스 단위 중복 방지 `has_ingested_sha256()`).
   - `observations`: 정규화된 종단 관측치(`metric`, `modality`, `value`, `unit`, `observed_at`, `source_sha256`) — 지표/모달리티/기간 필터 질의 및 `get_prospective_splits()` 지원.
   - `world_state_snapshots`: 시점별 `WorldState` 스냅샷 이력.
   - `vvuq_residuals`: 사전 예측값 vs 실측값, 90%/95% CI, epistemic/aleatoric std 기록(`DriftDetector` 및 VVUQ 대시보드 입력).
   - `anatomical_meshes`: 로컬 TotalSegmentator/3D Slicer `.stl`/`.obj`/`.glb` 메쉬 자산 등록(베이스네임·체적·SHA-256·정밀도).
2. **하위 호환성 & 읽기 전용 보장:**
   - 기존 `TwinStore.data`, `hydrate_registry()`, `snapshot_registry()`, `save()` 계약을 100% 보존합니다.
   - `hwm studio` 및 `hwm dashboard`는 저장소가 존재하지 않을 때 디렉터리나 SQLite 파일을 절대 생성하지 않고 읽기 전용으로 동작합니다.
3. **표준 라이브러리 Draft 2020-12 JSON Schema 검증 (`twin/schema_validator.py`):**
   - 외부 의존성 없이 3개 표준 스키마(`person_manifest`, `biomarker_event`, `world_state`)에 대해 `hwm store validate`를 실행합니다.

## 3. 대안 검토 (Alternatives Considered)

| 대안 | 장점 | 기각 사유 |
| :--- | :--- | :--- |
| PostgreSQL / TimescaleDB 서버 | 대용량 동시성·고급 시계열 쿼리 | 개인 로컬 환경에서 데몬 설치·관리 부담, Zero-dependency 원칙 위배 |
| JSON 파일 단독 유지 | 구조 단순 | 10년 종단 관측치 증가 시 I/O 폭증, 인덱스/범위 쿼리/전향적 분할 비효율 |
| **SQLite + Backward-Compat JSON Dual-Write (채택)** | 제로 설정(stdlib), 트랜잭션·인덱스·리플레이 지원, 100% 하위 호환 | 다중 프로세스 동시 쓰기는 WAL/잠금 관리 필요 (`StudioServerState` 락으로 해결) |

## 4. 결과 및 트레이드오프 (Consequences)

- **긍정적 효과:** 수만 건의 종단 관측치와 VVUQ 오차를 밀리초 단위로 질의할 수 있으며, `replay_events()` / `export_snapshot()` / `export_manifest()`로 완전한 감사 추적성(SHA-256 lineage)을 제공합니다.
- **트레이드오프 및 완화:** `twin_store.sqlite` 파일이 Git에 유출되지 않도록 `.gitignore`에 `*.sqlite*`를 명시하고, 읽기 전용 조회 후 `store.close()`로 파일 디스크립터 누수를 차단합니다.

## 5. 검증 및 가드레일 (Verification & Guardrails)

- `hwm store validate`가 3개 표준 JSON Schema를 오류 0건으로 통과해야 합니다.
- `tests/test_pillar1_datalake_and_ingestion.py` 및 `tests/test_pillar4_dashboard_and_docs.py`에서 읽기 전용 무변경·중복 방지·리플레이를 자동 검증합니다.
