# ADR-004: 순수 Python 4-계층 멀티레이트 메커니즘 솔버 및 Joseph-Form 칼만 동화 (Multi-Rate Mechanistic Solvers & Kalman Assimilation)

| 항목 | 내용 |
| :--- | :--- |
| **Status** | Accepted |
| **Date** | 2026-12-18 |
| **Deciders** | human-worldmodel Architecture Team |
| **Related Docs** | [04. 멀티스케일 연동 명세](../04-multiscale-coupling-spec.md), [05. VVUQ 및 임상 안전 원칙](../05-validation-and-safety.md), [09. API 레퍼런스](../09-api-reference.md) |

---

## 1. 컨텍스트 (Context)

생체 시스템은 밀리초–초 단위의 신경·근골격 부하(Tier 1–2), 시간 단위의 식후 혈당·인슐린·혈압·수면 항상성(Tier 3), 주–월 단위의 조직 미세손상·골 리모델링·세포 노화(Tier 4)가 서로 다른 시간 척도로 결합합니다. 또한 단일 스칼라 업데이트만으로는 생리 변수 간 상관관계(예: 공복혈당–HbA1c–인슐린 민감도), 인식론적(Epistemic) vs 우연적(Aleatoric) 불확실성 분리, 그리고 ASME V&V 40 기반 드리프트 감지를 정밀하게 수행할 수 없습니다.

## 2. 결정 (Decision)

**순수 Python 표준 라이브러리 기반 수치 코어(`coupling/numerics.py`)** 위에 **9대 메커니즘 솔버**, **4-계층 멀티레이트 `MultiscaleOrchestrator`**, 그리고 **Joseph-Form 다변량 `KalmanBayesianAssimilator` + `DriftDetector`**를 구현합니다(NumPy/SciPy/네이티브 엔진 설치 시 선택적 가속).

1. **수치 코어 (`coupling/numerics.py`):** 4차 Runge-Kutta(`rk4_integrate`), Cholesky 분해, Gauss-Jordan 역행렬, 대칭 양정치 보정(`ensure_spd`)을 순수 Python으로 제공해 제로 추가 의존성으로 어디서나 결정론적으로 실행됩니다.
2. **메커니즘 생리·생체역학·세포 솔버:**
   - **대사/간:** Bergman Minimal Model 일중 서브스텝(식사 $R_a(t)$, 운동 GLUT4, 간 PDFF 인슐린 저항성, TIR/CV%).
   - **심혈관:** 3-요소 Windkessel 동맥 탄성/저항, 심박출량, 압수용체 반사(Baroreflex) HRV 연동.
   - **근골격 & 조직 FEM:** Banister 피트니스-피로 + Hill 근력 스케일링 + Miner/Weibull 누적 미세손상 ODE + Wolff 골 리모델링.
   - **신경:** 6-네트워크 Wilson-Cowan/Kuramoto 동기화 $R$ + Borbély Two-Process 수면 모델(Process S + Process C).
   - **세포/가상세포:** `mTOR`/`AMPK`/`NF-κB`/`NRF2`/`INSR` 부호 있는 교차 신호전달 ODE 그래프 + 미토콘드리아 ATP/ROS 플럭스.
3. **4-계층 멀티레이트 오케스트레이션 (`step_multirate()`):** 일일 매크로 스텝 내부에서 Fast Episode(Tier 1–2) → 24시간 Intra-Day(Tier 3, `IntraDayTelemetry` 24-pt 파형) → 주간 Slow Remodeling 피드백(Tier 4)을 통합합니다.
4. **Joseph-Form 칼만 동화 및 안전 감시 (`coupling/assimilation.py`):**
   - 18개 표준 생체 파라미터(`CANONICAL_PARAMETER_SPECS`)의 상관 공분산 행렬을 수치적으로 안정한 Joseph-Form으로 갱신합니다.
   - `uncertainty_breakdown()`으로 인식론적/우연적 표준편차와 50%/90%/95% 신뢰구간을 산출합니다.
   - `recommend_next_measurements()`는 `FORBIDDEN_IONIZING_MODALITIES`를 원천 차단한 ALARA 무방사선 정보이득(nats) 기반 추천만 수행합니다.
   - `DriftDetector`는 14일 롤링 오차에서 **연속 3회 이상 95% CI 이탈** 시 `RECALIBRATION_REQUIRED` 플래그와 4단계 재보정 프로토콜을 발령하며, `check_clinical_outliers()`는 급성 임상 이상치에 대해 `CLINICAL_ESCALATION_ADVISORY`(SNUH 의료진 우선 상담)를 발령합니다.

## 3. 대안 검토 (Alternatives Considered)

| 대안 | 장점 | 기각 사유 |
| :--- | :--- | :--- |
| SciPy / PyTorch / Jax 필수 의존성화 | 벡터화·자동미분 성능 우수 | 설치 장벽·바이너리 호환성 부담 증가; 코어 경량·재현성 목표 위배 |
| 단순 1일 1스텝 선형 회귀 대리모델 | 계산 매우 단순 | 식후 혈당 스파이크, 수면 항상성, 누적 조직 손상 등 비선형 동역학 포착 불가 |
| **Pure-Python RK4 + Optional Acceleration + Joseph Kalman (채택)** | 제로 의존성 보장, 수치 안정성(SPD), 정직한 UQ 및 24h 파형 | 고차원 FEM 메쉬 전체 계산은 향후 선택적 FEBio 네이티브 백엔드로 위임 |

## 4. 결과 및 트레이드오프 (Consequences)

- **긍정적 효과:** 외부 과학 패키지 미설치 환경에서도 완전한 24시간 생리 파형, 90% CI 리본, 칼만 사후 드로우 가상 임상시험(`hwm trial`), 드리프트 감지가 100% 결정론적으로 동작합니다.
- **트레이드오프:** 순수 Python 루프는 대량 몬테카를로 시뮬레이션 시 C/NumPy보다 느리므로 `budget`/`draws` 기본값을 합리적으로 설정하고 선택적 백엔드 감지 훅을 유지합니다.

## 5. 검증 및 가드레일 (Verification & Guardrails)

- `tests/test_pillar2_mechanistic_and_assimilation.py`에서 RK4 정확도, 공분산 SPD 유지, 3연속 95% CI 이탈 시 `RECALIBRATION_REQUIRED` 발령, ALARA 전리방사선 차단, 급성 이상치 에스컬레이션을 자동 검증합니다.
