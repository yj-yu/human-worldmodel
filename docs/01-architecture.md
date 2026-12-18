# 01. 멀티스케일 인체 월드모델 아키텍처 (Architecture)

본 문서는 10년에 걸쳐 한 개인의 전신을 디지털 트윈으로 통합하기 위한 `human-worldmodel`의 시스템 아키텍처를 정의합니다.

---

## 1. 핵심 문제 정의: 왜 단일 엔진이 아니라 멀티스케일 결합인가?

인체는 시공간적으로 **12자리 이상($10^{-9}\text{ m}$ 분자 ~ $10^{0}\text{ m}$ 전신, $10^{-3}\text{ s}$ 신경발화 ~ $10^{8}\text{ s}$ 노화)**의 스케일을 아우르는 비선형 동역학계입니다.

1. **관측 가능성의 제약 (Observability Limit):** 살아있는 인간에게서 모든 장기의 세포 상태나 860억 개 뇌 뉴런의 시냅스 가중치를 비침습적으로 측정할 수 없습니다.
2. **계산 복잡도의 제약 (Compute Limit):** 전신 유한요소해석(FEM)과 유체역학(CFD), 세포 경로 시뮬레이션을 동시에 실시간으로 돌리는 것은 불가능합니다.
3. **해결 전략 — 3중 하이브리드 패턴:**
   - **Mechanics-First Backbone:** 관측 가능하고 물리 법칙이 명확한 해부학·근골격·거시 생리 모델을 뼈대로 구축합니다.
   - **Data Assimilation (자료동화):** 웨어러블·임상검사·모션캡처 실측치로 숨은 내부 파라미터(근력, 강성, 인슐린 민감도 등)를 베이지안 방식으로 지속 추정합니다.
   - **Neural Surrogate & Foundation Plug-ins:** 계산이 무거운 하위 스케일(FEM, CFD)과 관측이 희소한 미세 스케일(세포/분자)은 AI 대리모델 및 Virtual Cell 파운데이션 모델로 결합합니다.

---

## 2. 5계층 시스템 아키텍처

```mermaid
flowchart LR
    subgraph L0["Layer 0: Bio-Data Lake (Local-First)"]
        D1["Imaging Vault<br/>DICOM / NIfTI"]
        D2["Clinical EHR<br/>FHIR R4 / OMOP CDM"]
        D3["Continuous Signals<br/>Wearables / CGM / sEMG"]
        D4["Molecular Vault<br/>WGS / Multi-omics"]
    end

    subgraph L1["Layer 1: 4D Subject Atlas"]
        A1["Subject Coordinate Frame<br/>(RAS+ Anatomical Space)"]
        A2["Longitudinal Mesh &<br/>Organ Registry (L0-L5)"]
    end

    subgraph L2["Layer 2: Scale Engines"]
        E1["Biomechanics<br/>OpenSim / MyoSuite"]
        E2["Continuum Tissue<br/>FEBio (FEM)"]
        E3["Systems Physiology<br/>Pulse / SimVascular"]
        E4["Neural Interface<br/>TVB / Motor Unit"]
        E5["Virtual Cell<br/>Foundation Surrogate"]
    end

    subgraph L3["Layer 3: Co-Simulation & Assimilation"]
        C1["Multi-Rate Scheduler"]
        C2["Boundary Condition Bus"]
        C3["Bayesian Calibrator & VVUQ"]
    end

    subgraph L4["Layer 4: Unified AI World Model"]
        W1["Latent State-Space /<br/>Physics-Informed Neural Operator"]
        W2["Counterfactual What-If<br/>Planning & Risk Engine"]
    end

    L0 --> L1 --> L2 --> L3 --> L4
    C3 -.->|"Posterior Parameter Update"| L2
```

### Layer 0. Local-First 개인 바이오 데이터 레이크 (SSOT)
- **원칙:** 모든 원본 데이터는 로컬 암호화 볼트에 불변(Immutable Raw)으로 저장하고, 표준화된 파생 레이어(Curated Layer)만 모델에 공급합니다.
- **저장소 분리:**
  - `raw/`: 병원 원본 DICOM, 검진 PDF/XML, 유전체 VCF/CRAM (절대 수정 금지, SHA-256 해시 관리)
  - `deid/`: DICOM PS3.15 기준 익명화 및 FHIR/LOINC 정규화가 완료된 분석용 데이터
  - `timeseries/`: 웨어러블, CGM, 운동 로그, 혈액검사 시계열 (Apache Parquet + DuckDB)
  - `geometry/`: 세그멘테이션된 3D 메쉬(`.stl`, `.vtp`), 변형장(Deformation Field), 볼륨 마스크(`.nii.gz`)

### Layer 1. 4D 개인 해부학 아틀라스 (Spatial & Temporal SSOT)
- **공통 좌표계:** 모든 영상(머리, 척추, 복부, 사지 MRI/CT)과 3D 광학 스캔을 단일 **RAS+ (Right-Anterior-Superior)** 개인 해부학 기준 좌표계로 정합(Registration)합니다.
- **시간축(4D) 관리:** 10년 동안 체중 변화, 근비대/위축, 디스크 변성, 혈관 석회화 등이 발생하므로 모든 메쉬와 장기 파라미터는 `valid_from` / `observed_at` 타임스탬프 버전을 갖습니다.
- **정밀도 레지스트리 (Fidelity Ladder L0~L5):** 전신을 한 번에 완성하지 않고 `configs/body_systems_10yr.yaml`에서 기관계/장기별로 현재 정밀도 수준을 추적합니다.

### Layer 2. 도메인별 시뮬레이션 엔진 (Plug-in Scale Engines)
모든 엔진은 `src/human_worldmodel/engines/base.py`의 `ScaleEngine` 계약을 구현합니다.

| 도메인 | 대표 오픈소스/표준 엔진 | 입력 | 출력 (경계조건/상태) |
| :--- | :--- | :--- | :--- |
| **전신 근골격** | OpenSim, MyoSuite (MuJoCo) | 모션캡처, 뼈/근육 기하학, 외력 | 관절 각도/토크, 근활성도, 관절 반력 |
| **국소 조직/연골** | FEBio (Finite Element) | MRI 세그멘테이션 메쉬 + 관절 반력 | 연골/디스크/인대 응력(Von Mises Stress), 변형률 |
| **심혈관/혈류** | SimVascular, OpenFOAM | MRA/CTA 혈관 메쉬, 심초음파 혈류 | 벽전단응력(WSS), 압력강하, 관류량 |
| **전신 생리/대사** | Pulse Physiology, Custom ODE | 심박/혈압/호흡/혈액/CGM/식단 | 혈당, 인슐린, 자율신경 회복, VO2max 추이 |
| **거시/말초 신경** | The Virtual Brain (TVB), sEMG 모델 | 뇌 구조 MRI + DTI, sEMG/EEG | 뇌 네트워크 기능연결성, 운동단위 피로도 |
| **세포/분자** | AI Virtual Cell (Arc *State* 등), WGS | 유전체 변이(VCF), 혈액 오믹스, 섭동 조건 | 경로 활성 점수(염증, 대사, 회복 민감도) |

### Layer 3. 멀티레이트 연동 및 자료동화 (Coupling & Data Assimilation)
- **Multi-Rate Orchestrator:** 빠른 루프(ms~s: 근골격·신경)의 요약 통계(예: 누적 관절 하중, 운동 에너지 소비)를 느린 루프(시간~일~월: 대사·조직 리모델링)의 입력으로 전달합니다.
- **Bayesian Parameter Estimation:** 시뮬레이션 예측치 $\hat{y}_t$ 와 실측치 $y_t$ (CGM, 혈액검사, DEXA, 모션캡처)의 잔차를 이용해 개인 고유 숨은 파라미터 $\phi$ (예: 근최대등척성힘, 인슐린 감수성, 염증 회복 상수)의 사후 분포를 갱신합니다.

### Layer 4. 통합 AI 월드모델 (Unified World Model)
- 물리·생리 시뮬레이터는 해석 가능성과 외삽(Extrapolation) 능력이 강하지만 느립니다.
- 장기적으로 시뮬레이터에서 생성한 물리 제약 합성 데이터 + 10년 치 실측 시계열을 결합해 **Physics-Informed Neural Operator / Latent State-Space World Model**을 학습합니다.
- 이 계층은 다음의 **반사실적(Counterfactual) 질의**를 초 단위로 수행합니다:
  - *"향후 12주간 주 4회 근력운동 + 탄수화물 타이밍 조정 시, 내장지방·HbA1c·L4-L5 디스크 누적 응력은 어떻게 변하는가?"*
  - *"수면 부족이 2주 지속될 때 내 HRV, 코르티솔, 공복혈당 및 부상 위험도의 결합 변화는?"*

---

## 3. 정밀도 등급 체계 (Fidelity Ladder: L0 ~ L5)

전신 10대 기관계의 모든 하위 모듈은 아래 6단계 등급으로 성숙도를 관리합니다.

| 등급 | 명칭 | 정의 |
| :--- | :--- | :--- |
| **L0** | Population Prior | 연령·성별·인종 기반 일반 인구 표준 파라미터만 존재 |
| **L1** | Anthropometric / Lab Scaled | 개인 신장·체중·DEXA·기본 혈액검사로 선형 스케일링됨 |
| **L2** | Geometry-Specific 3D | 본인 MRI/CT/초음파/3D 스캔 기반 고유 해부학 형상 반영 |
| **L3** | Dynamic Calibrated | 모션캡처·CGM·웨어러블·sEMG 등 동적 실측 데이터로 역문제 보정 완료 |
| **L4** | Multiscale Coupled | 인접 스케일(예: 근골격↔FEM, 대사↔세포/오믹스)과 양방향 경계조건 연동 |
| **L5** | Validated World Model | 사전 예측(Prospective Prediction)이 정해진 VVUQ 오차 기준을 반복 통과 |

---

## 4. 기술 스택 선정 원칙

- **핵심 오케스트레이션 & ML:** Python 3.11+, PyTorch, JAX (미분가능 물리/ODE), Pydantic v2, DuckDB/Parquet
- **의료영상 처리:** `pydicom`, SimpleITK, MONAI, TotalSegmentator, 3D Slicer
- **물리·생리 시뮬레이션:** OpenSim, MyoSuite (MuJoCo), FEBio, SimVascular, Pulse Physiology Engine, TVB
- **임상 표준:** DICOM PS3.15, HL7 FHIR R4, OMOP CDM v5.4, LOINC, SNOMED CT
- **재현성 & 인프라:** Docker/Apptainer 컨테이너 기반 엔진 격리, DVC/Git-LFS는 사용하지 않고 로컬 암호화 데이터 볼트 + 해시 매니페스트로 데이터 버전 추적
