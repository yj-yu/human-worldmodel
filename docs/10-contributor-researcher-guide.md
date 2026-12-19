# 10. 기여자 및 임상·바이오 연구자 가이드 (Contributor & Researcher Guide)

본 문서는 `human-worldmodel`을 단일 개체(N=1) 개인 디지털 트윈에서 **글로벌 오픈사이언스 멀티스케일 휴먼 월드모델 표준**으로 함께 발전시키고자 하는 임상의(서울대병원 SNUH 및 협력 병원), 생체역학/FEM 연구자, 계산생물학자, 소프트웨어 엔지니어를 위한 공식 협업·보안·테스트 가이드입니다.

> **관련 문서:** [03. SNUH 임상 데이터 프로토콜](03-snuh-clinical-data-protocol.md) · [05. VVUQ 및 임상 안전 원칙](05-validation-and-safety.md) · [07. 플러그인 SDK 가이드](07-plugin-sdk-guide.md) · [ADR-001: Local-First Data Lake](adr/ADR-001-local-first-privacy-preserving-data-lake.md)

---

## 1. 글로벌 오픈사이언스 협업 비전 (From N=1 to Global Open-Science)

인체 전신 멀티스케일 디지털 트윈은 단일 연구실이나 단일 소프트웨어만으로 완성할 수 없습니다. 본 프로젝트는 **데이터는 철저히 개인 로컬(Zero-PHI)에 가두되, 모델·솔버·스키마·검증 하네스(VVUQ)는 전 세계 연구자가 공유하고 개선하는 개방형 아키텍처**를 지향합니다.

- **임상의(Clinicians):** OMOP CDM/FHIR 매핑 확장, 임상 이상치 에스컬레이션 기준 고도화, ALARA 검사 가이드 검증.
- **생체역학·생리학 연구자:** `BioPlugin` 메커니즘 ODE/FEM 솔버(OpenSim, FEBio, Windkessel, Bergman, Borbély) 정밀도 향상.
- **AI·유전체 연구자:** 7대 AI 진화 슬롯의 Champion-Challenger 도전자 모델 개발 및 Virtual Cell 경로 그래프 확장.
- **3D 그래픽스·프론트엔드 엔지니어:** Pure WebGL2 PBR/SSS 셰이더, 절차적 해부 기하학, 드롭인 메쉬 슬롯 및 Zero-CDN 대시보드 확장.

---

## 2. 로컬 개발 환경 설정 (Local Setup & Optional Backends)

코어 플랫폼은 **Python 3.11/3.12 표준 라이브러리 + `pyyaml>=6.0`**만으로 완전히 동작하며, 추가 외부 의존성을 강제하지 않습니다.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# 선택적 과학 백엔드 (필요 시 설치; 미설치 시 순수 Python 메커니즘 솔버 자동 폴백)
# pip install -e ".[imaging]"       # pydicom, nibabel, SimpleITK 등
# pip install -e ".[biomechanics]"  # numpy, scipy 등
# pip install -e ".[ml]"            # torch, pydantic 등
```

---

## 3. 절대 준수 보안·윤리·안전 가드레일 (Non-Negotiable Guardrails)

모든 PR과 기여는 아래 4가지 원칙을 100% 준수해야 합니다.

### 3.1 Zero-PHI & `.gitignore` 파일명 가드
1. **실제 의료·영상·유전체 파일 커밋 절대 금지:** `.dcm`, `.nii`, `.nii.gz`, `.vcf`, `.bam`, `.fastq`, `.h5ad`, `.hl7`, `.sqlite*` 등 금지 확장자는 `.gitignore`와 `hwm audit-repo`에 의해 원천 차단됩니다.
2. **`.gitignore` 파일명 트랩 주의:** `.gitignore`는 전역적으로 `*secret*`, `*patient*`, `*phi*`, `*.hdr`, `*.raw`, `*.img` 패턴을 차단합니다. **소스 코드, 테스트, 웹 에셋, 문서, ADR 파일명 어디에도 `patient`, `phi`, `secret` 문자열을 넣지 마십시오.** 대신 `subject`, `privacy`, `deid`, `audit`, `guard` 용어를 사용합니다.
3. **합성 픽스처 원칙:** 모든 테스트용 NIfTI/VCF/OMOP/CGM 파일은 `data/synthetic/`의 완전 합성 데이터 또는 pytest `tmp_path`에서 런타임에 동적 생성합니다.

### 3.2 ALARA 방사선 안전 원칙 (As Low As Reasonably Achievable)
- 디지털 트윈의 정밀도(`L0`–`L5`)나 모델 불확실성을 줄이기 위해 임상적 필요가 없는 CT, PET, X-ray, 형광투시 등 전리방사선 촬영을 절대 추천하거나 요구하지 않습니다.
- 능동 측정 추천(`KalmanBayesianAssimilator.recommend_next_measurements()`)은 `FORBIDDEN_IONIZING_MODALITIES` 차단 목록을 영구 강제합니다.

### 3.3 임상 비진단 원칙 및 윤리 (Non-Diagnostic & IRB/PIPA)
- 본 소프트웨어는 연구·탐색·가설 생성 도구이며 의료 진단·처방·응급 처치를 대체하지 않습니다.
- 병원 협력 데이터 활용 시 서울대병원(SNUH) IRB 및 개인정보보호법(PIPA) 익명화·가명화 기준([03. SNUH 임상 데이터 프로토콜](03-snuh-clinical-data-protocol.md))을 준수합니다.

### 3.4 정직한 정밀도 공개 (Honest Fidelity)
- 관측 근거가 없는 추상 모델은 반드시 `L0` 및 `Abstract / Surrogate`로 표기하며, 외삽 구간에서는 OOD 경고(`extrapolation_warnings`)를 숨기지 않습니다([ADR-006](adr/ADR-006-honest-l0-l5-fidelity-and-abstract-surrogate-contract.md)).

---

## 4. 코드 품질, 테스트 및 CI 게이트 (Testing & CI Verification)

PR 제출 전 아래 검증 명령이 모두 경고 0건·실패 0건으로 통과해야 합니다(`.github/workflows/ci.yml`과 동일).

```bash
# 1) 전체 단위·통합·플러그인·3D·대시보드 테스트 (0 failures, 0 skips, 0 warnings)
.venv/bin/pytest -v -W default

# 2) Zero-PHI 리포지토리 보안 감사 (종료 코드 0 필수)
.venv/bin/hwm audit-repo

# 3) Zero-CDN JS 문법 검사 (3D Studio & Dashboard)
node --check src/human_worldmodel/studio3d/assets/hwm_studio_app.js
node --check src/human_worldmodel/dashboard/assets/dashboard.js

# 4) 신규 문서/소스 파일이 .gitignore에 의해 무시되지 않는지 확인
git status --short
```

---

## 5. 기여 트랙별 워크플로우 (Contribution Tracks)

| 트랙 | 대상 디렉터리 | 권장 워크플로우 |
| :--- | :--- | :--- |
| **Track A: 임상/센서 어댑터** | `src/human_worldmodel/ingestion/` | 새 포맷 파서 작성 → `UniversalDataNormalizer` 연결 → Zero-PHI 비식별화 감사 테스트 추가 |
| **Track B: 바이오 플러그인/솔버** | 외부 패키지 또는 `plugins/` | `hwm plugin scaffold` → 구현 → `hwm plugin validate` → `hwm evolution benchmark` |
| **Track C: 3D Studio & Dashboard** | `studio3d/assets/`, `dashboard/assets/` | Pure WebGL2 / Zero-CDN(`verify_zero_cdn_html()` 통과) / Zero-`innerHTML` 준수 + 헤드리스 Chrome 검증 |
| **Track D: 아키텍처 결정(ADR)** | `docs/adr/ADR-XXX-*.md` | 컨텍스트·결정·대안·트레이드오프·검증 기준 작성 (파일명에 금지 문자열 미포함 확인) |

---

## 6. PR 체크리스트 및 하위 호환성 정책

- [ ] 기존 3개 표준 JSON Schema 파일(`schemas/*.schema.json`) 개수 및 호환성 유지
- [ ] 내장 9대 바이오 플러그인, 7대 AI 진화 슬롯, 13개 `hwm` CLI 서브커맨드 하위 호환성 유지
- [ ] `hwm audit-repo` 통과 및 `.gitignore` 파일명 트랩(`patient`, `phi`, `secret`) 미위반
- [ ] HTML/JS 변경 시 `verify_zero_cdn_html(html) == []` 및 `node --check` 통과
- [ ] 신규 문서의 모든 상대 Markdown 링크가 유효한 파일을 가리킴
