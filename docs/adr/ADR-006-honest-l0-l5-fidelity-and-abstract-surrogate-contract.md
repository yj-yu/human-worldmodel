# ADR-006: 정직한 L0–L5 정밀도 계층 및 추상 대리모델 공개 계약 (Honest L0–L5 Fidelity & Abstract Surrogate Contract)

| 항목 | 내용 |
| :--- | :--- |
| **Status** | Accepted |
| **Date** | 2026-12-18 |
| **Deciders** | human-worldmodel Architecture Team |
| **Related Docs** | [02. 10년 마스터 로드맵](../02-roadmap-10yr.md), [05. VVUQ 및 임상 안전 원칙](../05-validation-and-safety.md), [08. 3D 멀티스케일 스튜디오 명세](../08-3d-multiscale-studio-spec.md) |

---

## 1. 컨텍스트 (Context)

고해상도 3D 렌더링(PBR/SSS)과 다중 스케일 대시보드가 정교해질수록, 사용자가 **인구 평균 기반의 추상 모델(L0)**이나 **아직 비침습 측정이 불가능한 미시 도메인(단일 시냅스 커넥톰, 세포 내 분자동역학)**을 마치 실측 완료된 임상 진단 결과처럼 오해할 위험이 커집니다. 진정한 과학적 디지털 트윈은 "지금 무엇이 개인 실측으로 보정되었고, 무엇이 아직 추상적 대리모델인가"를 매 순간 투명하게 공개해야 합니다.

## 2. 결정 (Decision)

모든 데이터 스키마, 플러그인, 3D 스튜디오 객체, 대시보드 패널에 **정직한 정밀도 공개 계약(Honest L0–L5 Fidelity & Abstract Surrogate Contract)**을 강제합니다.

1. **6단계 정밀도 사다리 (`FidelityLevel` `L0`–`L5`):**
   - `L0`: 문헌/인구 사전분포 기반 추상·대리 모델
   - `L1`: 개인 임상 혈액/웨어러블/CGM 파라미터 보정
   - `L2`: 대상자 개인 MRI/DEXA 3D 해부학 메쉬 및 체적 반영
   - `L3`: 다중 모달(영상 + 동적 모션캡처/CGM/심혈관) 연성 보정
   - `L4`: 국소 조직 FEM / 혈류 CFD 연성 검증 모델
   - `L5`: 종단 전향적(Prospective) VVUQ 검증 완료 모델
2. **명시적 이원 보정 상태 배지 (`calibration_status`):**
   - `Subject-Calibrated`: 대상자의 실제 관측 모달리티가 동화된 구성요소.
   - `Abstract / Surrogate`: 관측 근거가 없는 사전분포 또는 추상 신호전달 대리모델(앰버 점선 시각 규칙).
3. **미측정 미시 도메인 명시 (`abstract_subdomains`):**
   - L4 신경계(`individual_synaptic_connectome`, `microcircuit_spiking_dynamics`)와 L5 세포 대사(`intracellular_molecular_dynamics`, `single_cell_spatial_proteomics`)는 과학적 한계를 숨기지 않고 명시적 추상 계층으로 표기하며, 향후 10년간 새로운 측정 기술과 AI 파운데이션 모델이 등장할 때 기존 아키텍처 변경 없이 점진적으로 업그레이드합니다.
4. **불확실성·외삽·임상 안전 상시 노출:**
   - 모든 궤적은 90% 신뢰구간(CI90)을 함께 표시하고, 외삽 구간에서는 OOD 경고(`extrapolation_warnings`)를, 드리프트 발생 시 `RECALIBRATION_REQUIRED` 배너를, 그리고 모든 CLI·REST·3D Studio·HTML 대시보드에 **Zero-PHI 데이터 보호 원칙**, **ALARA 무방사선 원칙**, 그리고 **비진단(Non-Diagnostic) 임상 고지**를 상시 포함합니다.

## 3. 대안 검토 (Alternatives Considered)

| 대안 | 장점 | 기각 사유 |
| :--- | :--- | :--- |
| 미시 세포·신경계를 아예 시각화에서 제외 | 오해 가능성 감소 | 10년 멀티스케일 통합 비전과 세포 대사 경로 탐색 요구사항 미충족 |
| 모든 3D 장기를 구분 없이 동일하게 표시 | UI 단순화 | 실측 MRI 메쉬와 추상 대리모델을 구분할 수 없어 과학적 정직성 및 임상 안전 저해 |
| **L0–L5 + `Subject-Calibrated` / `Abstract / Surrogate` 의무 표기 (채택)** | 현재 가능한 영역은 실측 정밀도로, 미래 영역은 정직한 추상 계층으로 투명하게 공존 | UI/페이로드에 정밀도 메타데이터 필수 포함(장기적 신뢰성 확보에 필수) |

## 4. 결과 및 트레이드오프 (Consequences)

- **긍정적 효과:** 임상의·연구자·사용자 모두가 각 기관계와 3D 객체의 과학적 근거 수준을 즉시 판별하고, 어떤 무방사선(ALARA) 측정을 추가하면 정밀도가 `L0 → L2 → L4`로 올라가는지 명확히 파악할 수 있습니다.
- **트레이드오프:** 모든 신규 플러그인과 3D 뷰는 `fidelity_tier`, `calibration_status`, `upgrade_hint`를 필수적으로 관리해야 합니다.

## 5. 검증 및 가드레일 (Verification & Guardrails)

- `StudioStatePayload` v1.0.0 및 `tests/test_pillar5_studio3d.py`, `tests/test_pillar4_dashboard_and_docs.py`에서 빈 저장소(`L0` / `Abstract / Surrogate`)와 데이터 동화 후(`Subject-Calibrated`) 배지 전환, ALARA 및 비진단 고지 존재를 자동 검증합니다.
