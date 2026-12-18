# Local Bio-Data Directory Policy

이 디렉토리는 **Local-First 개인 바이오 데이터 레이크(Layer 0)**의 표준 경로 구조를 정의합니다.

> **절대 원칙 (Zero-PHI in Git):** `data/raw/`, `data/deid/`, `data/private/`, `data/timeseries/`, `data/geometry/` 및 모든 DICOM/NIfTI/VCF/PDF 파일은 `.gitignore`에 의해 Git 추적에서 원천 차단됩니다. 이 저장소에는 오직 코드, 스키마, 합성 테스트 데이터(`data/synthetic/`)만 포함됩니다.

## 권장 로컬 디렉토리 구조 (암호화 볼륨 마운트)

```text
data/
├── raw/                 # [Zone A] 불변 원본 (암호화 디스크 전용, 절대 수정 금지)
│   ├── dicom/           # 서울대병원 등 원본 MRI/CT DICOM
│   ├── clinical_ehr/    # 건강검진/진료기록 원본 Export
│   └── genomics/        # 30x WGS (CRAM/VCF), 멀티오믹스 원본
├── deid/                # [Zone B] DICOM PS3.15 익명화 및 FHIR/LOINC 정규화 완료
├── geometry/            # 3D 세그멘테이션 메쉬 (.stl/.vtp), NIfTI 마스크, 정합 변환행렬
├── timeseries/          # 웨어러블, CGM, sEMG, 혈액검사 Parquet + DuckDB
└── synthetic/           # [Zone C] CI/단위테스트용 완전 합성 픽스처 (Git 추적 허용)
```
