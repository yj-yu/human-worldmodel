# 03. 서울대병원(SNUH) 협력 임상 데이터 수집·거버넌스 프로토콜

본 문서는 서울대병원(SNUH)과의 협력을 통해 10년간 고품질 종단 생체 데이터를 **안전하고, 윤리적이며, 기계 판독 가능한 국제 표준**으로 수집·관리하기 위한 프로토콜입니다.

---

## 1. 임상 협력 및 윤리·법적 프레임워크

1. **데이터 주체 및 접근 경로:**
   - **개인 자가 수집(본인 의무기록 열람·사본 발급권):** 대한민국 의료법에 따라 본인 진료기록·영상(DICOM)·검사결과를 정당하게 발급받아 개인 로컬 볼트에 통합합니다.
   - **서울대병원 연구 협력 트랙:** 병원 연구진(영상의학과, 재활의학과/정형외과, 내과/순환기내과, 융합의학과/정보의학과 등)과 공동 N=1 종단 디지털 트윈 연구로 확장 시, 반드시 **SNUH IRB(기관생명윤리위원회)** 승인 및 **생명윤리법·개인정보보호법(PIPA)** 기준을 준수합니다.
2. **ALARA 방사선 안전 절대 원칙 (As Low As Reasonably Achievable):**
   - **원칙:** 디지털 트윈의 3D 해상도를 높이기 위해 임상적 적응증이 없는 전신 CT, PET-CT, 반복 X-ray 등 **전리방사선 검사를 절대 추가 촬영하지 않습니다.**
   - **대안:** 기존에 의학적 필요로 촬영된 CT/X-ray는 재활용하되, 전향적(Prospective) 해부학 데이터는 **전적으로 무방사선 모달리티(3T MRI, 비조영 MRA, DTI, 초음파, 3D 광학 스캔, 모션캡처)**를 사용합니다.
   - 예외적으로 DEXA(체성분·골밀도)는 극저선량(일상 자연방사선 수일 수준)이므로 의료진 판단하에 1~2년 간격으로만 고려합니다.

---

## 2. 국제 의료데이터 표준 정합성 (SNUH 호환)

서울대병원은 국내 최고 수준의 임상 데이터 웨어하우스(CDW)와 **OMOP CDM** 및 **HL7 FHIR** 표준 생태계를 운영하고 있습니다. 본 프로젝트는 처음부터 병원 표준과 1:1 매핑되도록 설계합니다.

| 데이터 영역 | 채택 표준 | 코드 체계 / 포맷 |
| :--- | :--- | :--- |
| 의료 영상 | **DICOM** (원본), **NIfTI-1/2** (처리용) | DICOM PS3.15 익명화 프로파일 |
| 임상 검사·바이탈 | **HL7 FHIR R4** (`Observation`) + **OMOP CDM v5.4** | **LOINC** (검사코드), UCUM (단위) |
| 진단·시술·해부학 | FHIR (`Condition`, `Procedure`) | **SNOMED CT**, ICD-10-KM |
| 약물·보충제 | FHIR (`MedicationStatement`) | **RxNorm** / ATC 코드 |
| 유전체·오믹스 | GA4GH 표준 | **CRAM / VCF** (GRCh38/T2T-CHM13), AnnData (`.h5ad`) |
| 웨어러블·센서 | IEEE 1752 / Open mHealth 호환 Parquet | UTC ISO-8601 타임스탬프 |

---

## 3. 10년 종단 데이터 수집 매트릭스 (권장 스케줄)

> 실제 검사 항목과 주기는 반드시 서울대병원 담당 주치의/협력 연구진의 의학적 판단에 따라 조정합니다.

### A. 베이스라인 (Year 0~1: 1회 또는 초기 집중 구축)
- **해부학 (무방사선 우선):**
  - 기존 보유 MRI/CT DICOM 전량 수집
  - 전신 무방사선 MRI (Whole-body Dixon MRI: 지방/근육 정량, 척추·주요 관절 고해상도 시퀀스)
  - 전신 3D 광학 체형 스캔 (LiDAR/포토그래메트리)
- **심폐·기능 베이스라인:**
  - 12유도 심전도(ECG), 심초음파(Echocardiography), 경동맥 초음파
  - 폐기능검사(PFT), 심폐운동부하검사(CPET: VO2max, 젖산역치)
  - DEXA (부위별 제지방량·체지방량·골밀도)
- **유전체 (1회):**
  - 30x 전장 유전체 분석 (WGS, GRCh38 정렬, VCF + CRAM 원본 확보)

### B. 고빈도/연속 데이터 (일상 자동 수집)
- **웨어러블 (매일 24/7):** 심박수, HRV, 수면 단계, 피부온도, SpO2, 활동량, 운동 GPS/파워
- **대사 프로브 (분기별 2주):** 연속혈당측정기(CGM) + 정밀 식단/운동/수면 이벤트 태깅
- **근골격 프로브 (분기별 1회):** 표준 동작 배터리(보행, 스쿼트, 런지, 점프, 관절가동범위) 멀티뷰 모션캡처 + (Phase 3부터) 표면 근전도(sEMG)

### C. 정기 임상·분자 체크포인트 (반기 / 연간 / 2~3년)
- **반기~연간 혈액·소변 패널:**
  - 대사: 공복혈당, 인슐린(HOMA-IR), HbA1c, 지질 4종 + ApoB, Lp(a)
  - 장기 기능: CBC, 간기능(AST/ALT/GGT), 신기능(Cr, eGFR, Cystatin-C), 요산, 전해질
  - 염증·내분비: hs-CRP, 갑상선(TSH, Free T4), 코르티솔, 성호르몬, 비타민D/B12, 페리틴
- **연간~격년 멀티오믹스 (Phase 4+):**
  - 혈액 대사체(Metabolomics) / 단백질체(Proteomics), 후성유전 메틸화 시계, 장내 마이크로바이옴(Shotgun Metagenomics)
- **2~3년 간격 심화 무방사선 영상 (Phase 3+):**
  - 뇌 구조 MRI + 확산텐서영상(DTI) + 휴지기 fMRI (TVB 거시 뇌 모델 갱신)
  - 주요 관심 관절/척추 추적 MRI 및 비조영 MRA (조직 리모델링·혈관 변화 추적)

---

## 4. 개인정보 보호 및 익명화 파이프라인 (Security & De-Identification)

의료 데이터와 유전체 데이터는 평생 변경할 수 없는 최고 등급의 민감정보입니다.

1. **물리적·논리적 분리:**
   - **Zone A (Raw Encrypted Vault):** 오프라인/로컬 암호화 볼륨(LUKS/FileVault + 외부 암호화 백업). 병원 원본 DICOM, PDF, WGS 원본 보관. 네트워크/Git과 완전 격리.
   - **Zone B (De-identified Research Workspace):** `src/human_worldmodel/ingestion/dicom_anonymizer.py`를 통과해 모든 PHI 태그가 제거되고 결정적 가명 ID(`SUBJECT_001`)로 치환된 데이터만 배치.
   - **Zone C (Git Repository — `human-worldmodel`):** 코드, 아키텍처, 스키마, **합성(Synthetic) 테스트 데이터**만 저장. 실제 개인 데이터 0바이트 원칙.
2. **DICOM 익명화 필수 규칙 (DICOM PS3.15 Basic Profile 준수):**
   - `PatientName`, `PatientID`, `PatientBirthDate`, `InstitutionName`, `ReferringPhysicianName`, `AccessionNumber`, `StudyDate`(날짜 시프트 적용), Private Tags 전량 제거/치환
   - Pixel Data 내 Burned-in Text(초음파/스크린샷 상단 이름) 자동 마스킹 검증
   - 뇌/안면 MRI 외부 공유 필요 시 **Defacing** 처리(안면 윤곽 제거) 필수
3. **LLM / 외부 클라우드 전송 금지:**
   - 원본 의료 영상, 실명 검진표, 유전체 파일은 외부 AI API에 직접 업로드하지 않으며, 분석이 필요한 경우 로컬 오픈소스 모델 또는 완전 비식별화된 집계 수치만 사용합니다.
