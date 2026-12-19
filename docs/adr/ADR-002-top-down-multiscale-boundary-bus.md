# ADR-002: 탑다운 멀티스케일 경계조건 버스 및 바이오 플러그인 레지스트리 (Top-Down Multiscale Boundary Bus)

| 항목 | 내용 |
| :--- | :--- |
| **Status** | Accepted |
| **Date** | 2026-12-18 |
| **Deciders** | human-worldmodel Architecture Team |
| **Related Docs** | [01. 아키텍처](../01-architecture.md), [04. 멀티스케일 연동 명세](../04-multiscale-coupling-spec.md), [06. 바이오 플러그인 가이드](../06-bio-plugins-and-ai-evolution.md), [07. 플러그인 SDK 가이드](../07-plugin-sdk-guide.md) |

---

## 1. 컨텍스트 (Context)

인체 37조 개 세포를 바닥부터(Bottom-Up) 단일 분자동역학/유한요소 방정식으로 실시간 시뮬레이션하는 것은 비침습 관측 한계와 계산 복잡도 때문에 물리적으로 불가능합니다. 동시에 향후 10년간 세그멘테이션·FEM·심혈관·가상세포 AI 모델이 빠르게 교체될 것이므로, 특정 솔버나 프레임워크에 강결합(Tight Coupling)되지 않는 확장 아키텍처가 필수적입니다.

## 2. 결정 (Decision)

**Top-Down Multiscale Coupling** 원칙 아래 느슨하게 결합된 **`BoundaryCondition` 버스**와 **`BioPluginRegistry`** 아키텍처를 채택합니다.

1. **인과적 실행 순서 (`execution_order` 10 → 99):**
   - `10` 유전체/가상세포(`bio.genomics_virtual_cell`) → `20` 3D 해부학(`bio.imaging_anatomy`) → `30` 뇌/신경(`bio.neural_brain`) → `40` 근골격(`bio.musculoskeletal`) → `50` 국소 조직 FEM(`bio.tissue_fem`) → `60` 심혈관(`bio.cardiovascular`) → `70` 대사/간(`bio.metabolic_hepatic`) → `80` 호흡/신장(`bio.respiratory_renal`) → `99` 전신 AI 대리모델(`bio.ai_worldmodel_surrogate`).
2. **표준 경계조건 버스 (`BoundaryCondition`):** 각 플러그인은 자신의 `WorldState` 스케일 지표를 갱신하고, 하류 플러그인이 소비할 물리적 경계조건(예: `joint_mechanical_load`, `hemodynamic_perfusion`, `tissue_remodeling_feedback`)을 불변 튜플로 발행합니다.
3. **동적 플러그인 핫스왑 (`entry_points` + 7대 AI 진화 슬롯):**
   - Python `entry_points` 그룹 `"human_worldmodel.plugins"`을 통해 서드파티 패키지를 자동 발견합니다.
   - `configs/ai_evolution_slots.yaml`의 7대 진화 슬롯과 `EvolutionArena`(`hwm evolution benchmark`)를 통해 데이터·스키마 변경 없이 모델을 Champion-Challenger 방식으로 교체합니다.

## 3. 대안 검토 (Alternatives Considered)

| 대안 | 장점 | 기각 사유 |
| :--- | :--- | :--- |
| 단일 모놀리식 멀티물리 솔버 | 내부 상태 직접 접근 | 10년간 외부 바이오 툴(OpenSim, FEBio, TVB, Virtual Cell) 교체 불가, 단일 장애점 |
| 분산 마이크로서비스(gRPC/Kafka) | 언어 독립성 | 개인 로컬(N=1) 환경에서 운영 복잡도·지연·메모리 과다 |
| **In-Process `BioPlugin` + `BoundaryCondition` 버스 (채택)** | 제로 인프라, 결정론적 실행, 쉬운 SDK 검증 및 핫스왑 | 극대규모 HPC 솔버는 CLI/Python 브릿지 래퍼로 호출 필요 |

## 4. 결과 및 트레이드오프 (Consequences)

- **긍정적 효과:** 각 기관계 플러그인을 독립적으로 개발·테스트·교체할 수 있으며, `hwm plugin scaffold` / `hwm plugin validate`로 외부 연구자가 수 분 내에 표준 플러그인을 작성할 수 있습니다.
- **부정적 효과 / 완화:** 강결합 연성(Monolithic FSI)에 비해 시간 분할 오차가 발생할 수 있으나, [ADR-004](ADR-004-multi-rate-mechanistic-solvers-and-kalman-assimilation.md)의 4-계층 멀티레이트 서브스텝과 크로스스텝 피드백으로 안정화합니다.

## 5. 검증 및 가드레일 (Verification & Guardrails)

- 내장 9대 플러그인, 7대 AI 진화 슬롯, `ScaleEngine` 레거시 계약 하위 호환성 유지.
- 모든 플러그인은 `hwm plugin validate` 5단계 적합성 검증 및 `EvolutionArena` 생리학적 불변량 검증 통과 필수.
