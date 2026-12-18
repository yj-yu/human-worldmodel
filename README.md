# Human World Model (`human-worldmodel`)

> **10-Year Personal Full-Body Digital Twin & Multiscale World Model Platform**  
> 서울대병원(SNUH) 임상 데이터 협력을 기반으로, 한 사람의 전신(뼈·근육·장기·혈관·신경계·세포/유전체)을 단계적으로 디지털 트윈화하고, 개입(운동·식단·수면·치료·노화)에 따른 생체 상태 전이를 예측하는 **개인 멀티스케일 월드모델** 프로젝트입니다.

---

## 1. 핵심 비전 (Vision)

기존의 건강 관리는 단편적 검사 수치의 사후 해석에 머물러 있습니다. `human-worldmodel`은 **단일 개체(N=1)**에 대해 10년에 걸쳐 종단적(Longitudinal)·다중모달(Multimodal) 임상/생체 데이터를 축적하고, 다음의 상태 전이 모델을 점진적으로 완성하는 것을 목표로 합니다.

$$s_{t+1} = f_{\theta}(s_t, a_t, u_t) + \epsilon_t$$

- $s_t$: 시점 $t$에서의 전신 멀티스케일 생체 상태 (해부학·근골격·장기생리·신경·세포/분자)
- $a_t$: 개입(Intervention) — 운동 부하, 식단, 수면, 재활, 약물/보충제 등
- $u_t$: 외생 환경 변수 — 스트레스, 환경 온도/고도, 감염 등
- $\epsilon_t$: 관측 불가능한 생물학적 변동성 및 모델 불확실성 (Uncertainty Quantification)

### 설계 원칙: Top-Down Multiscale Coupling
37조 개 세포를 바닥부터(Bottom-up) 단일 물리 엔진으로 실시간 계산하는 것은 비침습 관측 한계와 계산 복잡도 때문에 불가능합니다. 본 프로젝트는 **검증 가능한 거시 스케일(해부학·근골격·전신생리)에서 시작해, 조직(FEM)·신경계·세포(AI Virtual Cell) 계층을 표준 인터페이스로 결합**하는 하이브리드 아키텍처를 채택합니다.

```mermaid
flowchart TB
    L0["Layer 0: Local-First Personal Bio-Data Lake<br/>DICOM (MRI/CT) | HL7 FHIR / OMOP CDM | Wearables / CGM | MoCap / sEMG | 30x WGS / Multi-omics"]
    L1["Layer 1: 4D Subject Anatomical Atlas & Registry<br/>Common Coordinate Frame | Longitudinal Registration | Full-Body Coverage Matrix (L0-L5)"]
    L2A["Musculoskeletal & FEM<br/>OpenSim / MyoSuite / FEBio"]
    L2B["Organs & Physiology<br/>Pulse / SimVascular / ODE"]
    L2C["Neural Control & Brain<br/>TVB (Macro) / sEMG Reflex"]
    L2D["Cellular & Molecular<br/>WGS + AI Virtual Cell Surrogate"]
    L3["Layer 3: Multi-Rate Coupling & Data Assimilation<br/>Boundary Condition Bus | Bayesian Calibration | VVUQ"]
    L4["Layer 4: Unified Physics-Informed AI World Model<br/>Fast Neural Surrogate | Counterfactual What-If Simulator"]

    L0 --> L1
    L1 --> L2A & L2B & L2C & L2D
    L2A & L2B & L2C & L2D --> L3
    L3 --> L4
    L4 -.->|"Prediction vs. Real Measurement Error"| L3
```

---

## 2. 10년 전신 구축 로드맵 요약

자세한 연차별 마일스톤, 정밀도 단계(L0~L5), 검증 지표는 [10년 마스터 로드맵](docs/02-roadmap-10yr.md)을 참고하세요.

| 단계 | 기간 | 핵심 목표 | 주요 산출물 |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Year 0 (1~3개월) | 데이터 거버넌스, SNUH 협력 프로토콜, Local-First 데이터 레이크 구축 | 익명화 파이프라인, FHIR/OMOP 정규화, 웨어러블 자동 수집 |
| **Phase 1** | Year 0~1 | **전신 3D 해부학 + 근골격 시뮬레이션 MVP** | MRI 기반 3D 세그멘테이션, OpenSim/MyoSuite 개인화, 모션캡처 연동 |
| **Phase 2** | Year 1~2 | **전신 생리·대사·심혈관 디지털 트윈** | 혈당(CGM)·HRV·혈액검사 기반 동적 대사/심혈관 상태공간 모델 |
| **Phase 3** | Year 2~4 | **정밀 조직(FEM) + 주요 장기 트윈 + 말초/거시 신경계** | 주요 관절/척추 FEBio 연동, 혈류 CFD, sEMG 신경구동, TVB 거시 뇌 네트워크 |
| **Phase 4** | Year 4~7 | **유전체·멀티오믹스 + AI Virtual Cell 계층 통합** | 30x WGS + 종단 혈액 오믹스 + 세포 파운데이션 모델 섭동 예측 연동 |
| **Phase 5** | Year 7~10 | **전신 10대 기관계 통합 멀티스케일 AI 월드모델** | 물리·생리·세포 시뮬레이터 증류(Neural Operator), 장기 노화/개입 시뮬레이션 |

---

## 3. 문서 구성 (Documentation)

- [01. 멀티스케일 월드모델 아키텍처](docs/01-architecture.md)
- [02. 10년 전신 디지털 트윈 마스터 로드맵](docs/02-roadmap-10yr.md)
- [03. 서울대병원(SNUH) 협력 임상 데이터 수집·거버넌스 프로토콜](docs/03-snuh-clinical-data-protocol.md)
- [04. 멀티스케일 연동(Co-Simulation) 및 대리모델 명세](docs/04-multiscale-coupling-spec.md)
- [05. 검증·불확실성 정량화(VVUQ) 및 임상 안전 원칙](docs/05-validation-and-safety.md)
- [06. 바이오 플러그인 아키텍처 & 장기 AI 진화 가이드](docs/06-bio-plugins-and-ai-evolution.md)

---

## 4. 리포지토리 구조

```text
human-worldmodel/
├── configs/
│   ├── body_systems_10yr.yaml        # 전신 10대 기관계 & 10년 목표 정밀도(L0-L5) 레지스트리
│   └── ai_evolution_slots.yaml       # 7대 AI 파운데이션 모델 진화·교체 슬롯 (2026–2036)
├── data/
│   ├── synthetic/                    # CI·데모용 완전 합성 검진/MRI 픽스처
│   └── README.md                     # 로컬 전용 데이터 디렉토리 규칙 (실제 PHI/DICOM Git 커밋 금지)
├── docs/                             # 아키텍처, 10년 로드맵, SNUH 임상 프로토콜, 연동/검증/플러그인 명세
├── schemas/                          # JSON Schema (매니페스트, 바이오마커 이벤트, 통합 월드 상태)
├── src/human_worldmodel/
│   ├── core/                         # WorldState, Intervention, 전신 커버리지 레지스트리
│   ├── ingestion/                    # DICOM PHI 익명화(PS3.15), FHIR/LOINC 임상 데이터 로더
│   ├── plugins/                      # 9대 도메인 바이오 플러그인 & 동적 Entry-Point 레지스트리
│   ├── twin/                         # UniversalDataNormalizer, TwinStore, 베이지안 TwinUpdater
│   ├── evolution/                    # AI 모델 진화 슬롯 & Champion-Challenger 레지스트리
│   ├── engines/                      # ScaleEngine 기본 계약
│   ├── coupling/                     # Multi-rate Co-Simulation 오케스트레이터
│   └── cli.py                        # CLI (`hwm status`, `hwm plugins`, `hwm ingest`, `hwm simulate`, `hwm evolution`)
├── tests/                            # 단위·통합·플러그인·자동동화·보안 가드 테스트
└── pyproject.toml
```

---

## 5. 빠른 시작 (Quickstart)

Python 3.11+ 환경에서 개발 모드로 설치하고 9대 바이오 플러그인, 자동 데이터 동화(`hwm ingest`), 멀티스케일 시뮬레이션을 바로 실행할 수 있습니다.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# 등록된 9대 바이오 플러그인 및 네이티브 백엔드 감지 상태 확인
hwm plugins

# 합성 검진 CSV / MRI 체적 JSON을 투입해 베이지안 자동 동화 테스트
hwm ingest data/synthetic/snuh_checkup_sample.csv
hwm ingest data/synthetic/mri_anatomy_sample.json

# 보정된 전신 9-플러그인 멀티스케일 월드모델 14일 시뮬레이션
hwm simulate --days 14

# 전신 10대 기관계 커버리지 및 10년 AI 진화 슬롯 조회
hwm status
hwm evolution

# 테스트 실행
pytest
```

---

## 6. 데이터 보안 및 안전 절대 원칙

1. **Zero-PHI in Git:** 실제 의료 영상(`.dcm`, `.nii`), 유전체(`.vcf`, `.bam`, `.fastq`), 개인 식별 가능한 검진 기록은 `.gitignore` 및 CI 가드로 원천 차단되며, 로컬 암호화 스토리지에만 보관합니다.
2. **ALARA 방사선 안전 원칙:** 시뮬레이션 해상도를 높이기 위해 임상적 필요가 없는 CT 등 전리방사선 촬영을 절대 수행하지 않습니다. 무방사선 모달리티(MRI, 초음파, 3D 광학 스캔, 모션캡처, 웨어러블, 혈액)를 최우선으로 사용합니다.
3. **임상 비진단 원칙:** 본 월드모델은 연구·탐색·가설 생성 도구이며 의료 진단이나 처방을 대체하지 않습니다. 모든 임상적 해석과 의사결정은 서울대병원 담당 의료진의 판단을 따릅니다.
