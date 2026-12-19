# Local Bio-Data Directory Policy

이 디렉토리는 **Local-First 개인 바이오 데이터 레이크(Layer 0)**의 표준 경로 구조를 정의합니다.

> **절대 원칙 (Zero-PHI in Git):** `data/raw/`, `data/deid/`, `data/private/`, `data/timeseries/`, `data/geometry/` 및 모든 DICOM/NIfTI/VCF/PDF 파일은 `.gitignore`에 의해 Git 추적에서 원천 차단됩니다. 이 저장소에는 오직 코드, 스키마, 합성 테스트 데이터(`data/synthetic/`)만 포함됩니다.
>
> **참조 해부학 캐시 구분:** `data/atlas/`는 개인 의료정보(PHI)가 없는 공개 **CC BY 4.0** 참조 해부학 팩(~33 MB) 로컬 캐시이며, 대용량 바이너리 제외 목적으로만 `.gitignore`에 등록되어 있습니다(`Zone A`/`Zone B` PHI 구역과 엄격히 구분됩니다).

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
├── atlas/               # [Gitignored 캐시] 공개 참조 해부학 팩 (Zero-PHI)
│   └── bodyparts3d/     # CC BY 4.0 BodyParts3D 4.0 (2,234 메쉬, ~33 MB; hwm atlas fetch)
└── synthetic/           # [Zone C] CI/단위테스트용 완전 합성 픽스처 (Git 추적 허용)
```

## Reference 3D Anatomy Cache (`data/atlas/bodyparts3d/`)

실해부 2,234-메쉬 BodyParts3D 4.0 팩은 필요 시 로컬에서 다운로드·검증할 수 있습니다.

```bash
hwm atlas fetch    # atlas.json + body-0..14.bin.gz (~33 MB) + checksums.sha256.json 다운로드
hwm atlas status   # 로컬 아틀라스 캐시 상태 확인
hwm atlas verify   # 4바이트 정렬, gzip/raw 크기, SHA-256 및 Zero-PHI 무결성 검증
```

- **Zero-PHI 보안 스캔 유지:** `.gitignore`는 `data/atlas/`의 대용량 바이너리를 Git 커밋에서 제외하지만, `hwm audit-repo`는 여전히 `data/` 전체를 스캔하여 금지된 의료/유전체 확장자(`.dcm`, `.nii`, `.vcf` 등) 유입을 차단합니다.
- **무오류 자동 폴백:** `data/atlas/bodyparts3d/`가 아직 존재하지 않더라도 `hwm studio`는 `GET /api/atlas/manifest`에서 HTTP `200 {"available": false}`를 반환하고 내장 41-노드 절차적 WebGL2 해부학으로 콘솔 오류 없이 자동 전환됩니다.
- **라이선스 및 출처 표기:** DBCLS BodyParts3D 4.0 (CC BY 4.0), FMA 온톨로지 및 `ashemag/human-atlas` (MIT) 상세 표기는 [ATTRIBUTION.md](../ATTRIBUTION.md)를 참고하세요.
