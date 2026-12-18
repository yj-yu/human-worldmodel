# 04. 멀티스케일 연동(Co-Simulation) 및 AI 대리모델 명세

본 문서는 서로 다른 공간·시간 스케일을 가진 시뮬레이션 엔진들(근골격, FEM, 혈류, 전신 생리, 신경계, AI Virtual Cell)이 하나의 `human-worldmodel` 안에서 어떻게 상태를 교환하고 통합되는지를 정의합니다.

---

## 1. 시간 스케일 분리 (Multi-Rate Temporal Hierarchy)

모든 엔진을 동일한 타임스텝으로 돌리는 것은 비효율적입니다. 본 시스템은 4개의 시간 계층으로 오케스트레이션합니다.

| 시간 계층 | 대표 타임스텝 ($\Delta t$) | 소속 엔진 | 상위/하위 계층 전달 방식 |
| :--- | :--- | :--- | :--- |
| **Tier 1: Fast Neural/EMG** | $0.5\text{--}2\text{ ms}$ | 말초 신경구동, 척수 반사, TVB 뇌동역학 | 포락선(Envelope) / 근활성도 $a(t)$ 로 다운샘플링 |
| **Tier 2: Biomechanics & CFD** | $5\text{--}20\text{ ms}$ | OpenSim, MyoSuite, FEBio, SimVascular | 동작 에피소드별 피크/누적 하중, 에너지 소비량 집계 |
| **Tier 3: Systems Physiology** | $1\text{ min}\text{--}24\text{ hr}$ | 혈당-인슐린, 심박/HRV 회복, 수면, 수분 | 일/주간 평균 대사 스트레스, 회복 지수, 바이오마커 추세 |
| **Tier 4: Remodeling & Cellular** | $1\text{ week}\text{--}10\text{ yr}$ | 근비대/위축, 골밀도 변화, 연골 마모, AI Virtual Cell | 하위 계층의 구조 파라미터(단면적, 강성, 인슐린 민감도) 갱신 |

---

## 2. 공간 정합 계약 (Spatial Registration Contract)

서로 다른 검사(전신 MRI, 국소 무릎 MRI, 심초음파, 3D 광학 스캔, 모션캡처)를 통합하기 위해 모든 기하학 자산은 다음 메타데이터를 필수 포함합니다.

- `coordinate_frame`: `"subject_ras_v1"` (단위: mm, 원점: 골반 중심 해부학 랜드마크 기준)
- `transform_to_canonical`: $4\times 4$ 강체/아핀 변환 행렬 또는 비강체 변형장(Displacement Field) 참조
- `anatomical_id`: 표준 해부학 온톨로지(FMA / SNOMED CT) 기반 장기·뼈·근육 식별자
- `valid_from`: 촬영 시점 (종단적 형상 보간 지원)

---

## 3. 엔진 간 경계조건 버스 (Boundary Condition Bus)

엔진끼리 직접 결합(Hard-coupling)하지 않고, `WorldState`와 표준 `BoundaryCondition` 메시지를 통해 느슨하게 결합(Loose-coupling)합니다.

### 대표 연동 시나리오 3가지

1. **근골격 → 국소 조직 FEM (Top-Down Mechanical Coupling):**
   - `OpenSim/MyoSuite`가 스쿼트/러닝 동작에서 슬관절/요추의 3축 관절 반력 $(F_x, F_y, F_z)$ 과 모멘트 $(M_x, M_y, M_z)$ 를 계산
   - 이를 `BoundaryCondition(source="musculoskeletal", target="fem_lumbar_l4_l5")`로 발행
   - `FEBio`가 해당 하중 하에서 L4-L5 추간판의 최대 폰 미제스 응력 및 수분 압력을 계산하고, 누적 피로 지수를 `WorldState`에 기록

2. **근골격 → 전신 생리·대사 (Cross-Domain Energy Coupling):**
   - 운동 세션의 근수축 대사 에너지 소비(kcal)와 근손상/피로 지표가 `PhysiologyEngine`으로 전달
   - `PhysiologyEngine`은 글리코겐 고갈, 운동 후 인슐린 민감도 일시 상승(GLUT4 전위 효과), 야간 HRV 회복 속도를 업데이트

3. **세포/유전체 → 전신 생리·적응 (Bottom-Up Prior & Modulation):**
   - WGS(유전적 대사·염증 소인) + 최신 혈액 멀티오믹스 + AI Virtual Cell 모델이 특정 개입(예: 고지방 식단, 고강도 훈련, 특정 약물)에 대한 세포 경로 반응 점수(예: `inflammation_gain`, `insulin_sensitivity_modifier`, `mps_rate`)를 출력
   - 이 스칼라/벡터 조정 계수가 `PhysiologyEngine` 및 `RemodelingEngine`의 파라미터 사전분포(Prior)로 주입됨

---

## 4. 물리 시뮬레이터에서 AI 월드모델로의 증류 (Surrogate Distillation)

Phase 3~4 이후 FEBio(1회 실행 수십 분)나 SimVascular(수 시간)는 실시간 What-If 탐색에 사용할 수 없습니다.

1. **오프라인 디자인 공간 샘플링:** 개인 해부학 메쉬에 대해 다양한 동작/하중/혈압 조건으로 물리 시뮬레이터를 수백~수천 회 오프라인 실행
2. **대리모델 학습:** Physics-Informed Neural Network (PINN) 또는 Graph Neural Operator (GNO)를 학습하여 **ms 단위로 응력장·혈류장 근사**
3. **신뢰 구간 가드(Out-of-Distribution Guard):** 학습 분포를 벗어난 극단적 입력이 들어오면 AI 대리모델이 즉시 불확실성 경고를 띄우고, 백그라운드에서 실제 물리 시뮬레이터를 호출해 재검증(Active Learning)
