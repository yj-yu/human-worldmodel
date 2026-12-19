# ADR-001: 로컬 우선 개인정보 보호 데이터 레이크 및 Zero-PHI 가드 (Local-First Privacy-Preserving Data Lake)

| 항목 | 내용 |
| :--- | :--- |
| **Status** | Accepted |
| **Date** | 2026-12-18 |
| **Deciders** | human-worldmodel Architecture Team |
| **Related Docs** | [03. SNUH 임상 데이터 프로토콜](../03-snuh-clinical-data-protocol.md), [10. 기여자·연구자 가이드](../10-contributor-researcher-guide.md), [ADR-003](ADR-003-event-sourced-sqlite-twin-store.md) |

---

## 1. 컨텍스트 (Context)

`human-worldmodel`은 서울대병원(SNUH) 건강검진(OMOP CDM / HL7 FHIR), 전신 MRI/DICOM 영상, CGM 연속혈당, 웨어러블, 30x 전장유전체(WGS VCF) 등 극도로 민감한 개인 의료·유전체 데이터를 10년 이상 종단적으로 통합합니다. 이러한 데이터를 클라우드 중앙 DB나 Git 리포지토리에 업로드할 경우 복구 불가능한 개인정보(PHI) 유출 위험과 규제(PIPA/IRB) 위반 위험이 발생합니다.

## 2. 결정 (Decision)

플랫폼 전체에 **Zone A / B / C 3계층 Local-First 격리 아키텍처**와 다중 자동화 Zero-PHI 가드를 채택합니다.

1. **Zone A (로컬 암호화 원본 저장소):** 원본 DICOM, NIfTI, VCF, 개인 SQLite `TwinStore`(`data/private/twin_store/`)는 오직 대상자의 로컬 암호화 스토리지에만 존재합니다.
2. **Zone B (비식별·가명화 추출 계층):**
   - `ingestion/dicom_anonymizer.py`: DICOM PS3.15 기준 `PHI_TAGS_TO_REMOVE` 제거 및 `DATE_TAGS_TO_SHIFT` 날짜 이동, 결정론적 가명(`SUBJ-...`) 생성.
   - `ingestion/omop_adapter.py`: OMOP `person_id`를 영속 저장하지 않고 즉시 폐기.
   - `ingestion/genomics_adapter.py`: 원본 염기서열·유전자형·샘플 ID를 로그/JSON에 절대 기록하지 않고 큐레이션된 PGx/PRS 사전확률만 추출(`audit_genomics_payload_privacy()`).
3. **Zone C (Git 코드 및 합성 픽스처):** Git 리포지토리에는 코드·스키마·문서와 완전 합성 데이터(`data/synthetic/`)만 허용합니다.
4. **자동화 차단 가드:**
   - `.gitignore`로 `*secret*`, `*patient*`, `*phi*`, `*.dcm`, `*.nii*`, `*.vcf*`, `*.bam`, `*.fastq*`, `*.h5ad`, `*.sqlite*` 등을 원천 차단.
   - `hwm audit-repo` (`FORBIDDEN_EXTENSIONS`, `AUDIT_SKIP_DIRS`)가 CI 및 로컬 검증 시 금지 파일 존재 여부를 자동 검사.
   - `hwm studio`는 루프백 호스트(`127.0.0.1`, `localhost`, `::1`)에만 바인딩되며, HTML 대시보드는 안전한 파일 베이스네임(`safe_basename()`)과 SHA-256 해시만 포함합니다.

## 3. 대안 검토 (Alternatives Considered)

| 대안 | 장점 | 기각 사유 |
| :--- | :--- | :--- |
| 클라우드 EHR/FHIR SaaS 중앙 저장 | 멀티 디바이스 동기화 용이 | 30x WGS 및 전신 MRI의 영구적 프라이버시 위험, 병원 외부 반출 및 규제 장벽 |
| 수동 파일 삭제 후 Git 커밋 | 구현 단순 | 인적 실수로 인한 PHI/VCF/DICOM 영구 Git 히스토리 유출 위험 |
| **Zone A/B/C Local-First + 자동 Audit Guard (채택)** | 완전한 데이터 주권, 오프라인 동작, CI 자동 검증 | 로컬 백업 책임은 사용자에게 있으나 암호화 볼륨으로 관리 가능 |

## 4. 결과 및 트레이드오프 (Consequences)

- **긍정적 효과:** 개인 의료 데이터의 외부 유출 표면을 원천 제거하며, 오프라인·병원 내부망 환경에서도 전체 시뮬레이션·3D 스튜디오·대시보드가 100% 동작합니다.
- **부정적 효과 / 주의사항:** `.gitignore`의 `*patient*`, `*phi*`, `*secret*` 전역 규칙 때문에 소스·문서·테스트 파일명 작성 시 해당 부분문자열을 피해야 합니다(`subject`, `privacy`, `deid` 사용).
- **완화 조치:** `hwm plugin validate` 및 테스트 스위트에 `.gitignore` 파일명 트랩 검증과 `hwm audit-repo` 검사를 상시 포함합니다.

## 5. 검증 및 가드레일 (Verification & Guardrails)

- `.venv/bin/hwm audit-repo` 종료 코드 `0` (`PHI/MEDICAL DATA GUARD PASSED`) 필수.
- ALARA 방사선 안전 원칙 및 임상 비진단(Non-Diagnostic) 고지를 모든 출력 경로에 보존.
