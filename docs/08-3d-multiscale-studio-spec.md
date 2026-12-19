# 08. 5-스케일 포토리얼리스틱 3D 멀티스케일 스튜디오 명세 (3D Multiscale Studio Spec)

본 문서는 `human-worldmodel`의 최우선 시각·해부·세포 엔진인 **Pillar 5: 5-Scale Photorealistic 3D Multiscale Human World Model Studio**(`src/human_worldmodel/studio3d/`)의 아키텍처, Pure WebGL2 PBR/SSS 렌더링 파이프라인, 클라이언트 사이드 3D MRI 메쉬 드롭인 로더, 정직한 정밀도(Honest L0–L5) 계약 및 `hwm studio` / `hwm dashboard --mode 3d|hybrid` 통합 명세를 정의합니다.

> **관련 문서:** [01. 멀티스케일 월드모델 아키텍처](01-architecture.md) · [09. API 레퍼런스](09-api-reference.md) · [ADR-005: Pure WebGL2 Zero-CDN PBR 3D Studio](adr/ADR-005-pure-webgl2-zero-cdn-pbr-3d-studio.md) · [ADR-006: Honest L0–L5 Fidelity Contract](adr/ADR-006-honest-l0-l5-fidelity-and-abstract-surrogate-contract.md)

---

## 1. 비전 및 설계 원칙 (Vision & Zero-CDN Pure WebGL2)

한 사람의 전신 디지털 트윈을 **거시 피부·체형(1 m) → 상세 근골격계(0.5 m) → 장기·혈류·조직 FEM(2–10 cm) → 뇌·신경 커넥톰(5 cm) → 세포 대사 마이크로월드(10 µm)**까지 끊김 없이(Seamless) 줌인·탐색할 수 있어야 합니다. 동시에 본 플랫폼은 의료 데이터 프라이버시와 장기 오프라인 재현성을 위해 다음 3대 원칙을 강제합니다.

1. **Zero-CDN Pure WebGL2 + GLSL ES 3.00:** 외부 CDN 스크립트·폰트·텍스처 요청을 0건으로 차단합니다(`verify_zero_cdn_html()` 통과). 로컬 서버(`hwm studio`)뿐만 아니라 단일 HTML 파일(`hwm dashboard --mode 3d|hybrid`)을 오프라인 `file://`로 열어도 동일하게 동작합니다.
2. **포토리얼리스틱 물리 기반 렌더링(PBR + SSS):** Cook-Torrance GGX 미세면 반사, 피부 표면하 산란(Subsurface Scattering), 3점 스튜디오 + 림 HDR IBL 조명, ACES Filmic 톤매핑, GPU 인스턴스드 혈류·대사 입자 시스템을 순수 GLSL ES 3.00으로 구현했습니다.
3. **정직한 추상화(Honest Abstraction):** 시각적 사실감이 과학적 불확실성을 과장해서는 안 됩니다. 모든 해부·세포 객체는 실시간 `FidelityLevel`(`L0`–`L5`)과 `Subject-Calibrated` vs `Abstract / Surrogate` 배지를 명시합니다.

---

## 2. 시스템 아키텍처 (Python Backend ↔ WebGL2 Frontend Bridge)

```mermaid
flowchart LR
    TS["TwinStore v2 (Read-Only)<br/>SQLite + twin_state.json"] --> PB["build_studio_payload()<br/>StudioStatePayload v1.0.0"]
    MO["MultiscaleOrchestrator<br/>9 BioPlugins + 24h Multi-Rate"] --> PB
    PB --> SRV["hwm studio<br/>Loopback ThreadingHTTPServer (127.0.0.1)"]
    PB --> BND["build_studio_html(standalone=True)<br/>Zero-CDN Single-File Bundle"]
    BND --> D3["hwm dashboard --mode 3d"]
    BND --> DH["hwm dashboard --mode hybrid<br/>Tab 1 (2D) + Lazy Tab 2 (3D iframe)"]
    SRV --> GL["Pure WebGL2 Studio App<br/>8 Packaged Zero-CDN Assets"]
    D3 --> GL
    DH --> GL
```

### 2.1 패키징된 8개 정적 프론트엔드 에셋 (`src/human_worldmodel/studio3d/assets/`)

| 파일명 | 역할 |
| :--- | :--- |
| `studio.html` | 5-스케일 줌 바, 레이어 투명도 슬라이더, What-If 시뮬레이션 컨트롤, 데이터 동화 모달, 메쉬 드롭인 HUD 쉘 |
| `studio.css` | 다크 옵시디언 글래스모피즘 UI, `Subject-Calibrated` / `Abstract / Surrogate` / `MRI Mesh` 배지 스타일 |
| `hwm_math.js` | 결정론적 벡터/행렬(`vec3`, `mat4`, 쿼터니언), 구면 오빗 카메라, 3차 스무스 카메라 플라이투 보간 |
| `hwm_gl_pbr.js` | GLSL ES 3.00 PBR+SSS 셰이더, 8종 해부 재질 모드, Turbo FEM 컬러맵, GPU 인스턴스드 입자 렌더러 |
| `hwm_mesh_loaders.js` | 100% 브라우저 메모리 기반 Binary/ASCII `.stl`, `.obj`, `.glb` 파서, 버텍스 웰딩, RAS+ 자동 정합 |
| `hwm_anatomy_geom.js` | 절차적 전신 피부 쉘, 두개골·24절 척추·L4–L5 디스크·골반·사지 골격, 횡문근, 심장·폐·간·신장, 뇌구, 세포 소기관 기하학 |
| `hwm_scenes_5scale.js` | 5-스케일 계층 씬 그래프, 9개 카메라 프리셋, 실시간 생리/FEM/신경/세포 텔레메트리 바인딩 |
| `hwm_studio_app.js` | 메인 애플리케이션 루프, REST/Standalone 듀얼 런타임, 객체 인스펙터, `window.__HWM_STUDIO_API__` 제어 인터페이스 |

---

## 3. 5-스케일 Seamless 3D 줌 아키텍처 & 9개 카메라 프리셋

| 프리셋 ID | 스케일 | 공간 척도 | 주요 3D 해부·세포 구조 및 실시간 텔레메트리 바인딩 |
| :--- | :---: | :---: | :--- |
| `L1` | Scale 1 | `1.0 m` | 반투명 피부 쉘(SSS PBR), 6개 해부 레이어 투명도 토글(`skin`, `skeleton`, `muscles`, `organs`, `vasculature`, `nervous`) |
| `L2` | Scale 2 | `0.5 m` | 두개골·경추/흉추/요추(L4–L5 디스크)·흉곽·골반·대퇴/경골/상완골 + 횡문근(대퇴사두근·햄스트링·둔근·척추기립근·대흉근·삼각근·상완이두/삼두·코어) 수축·피로 히트맵, 3D Knee JRF & Lumbar 하중 벡터 |
| `L3` | Scale 3 | `10 cm` | 장기·혈관·국소 조직 FEM 통합 뷰 |
| `L3_heart` | Scale 3 | `5 cm` | 4심방 박동 심장(`heart_rate_bpm` 동기 수축/이완) + 대동맥 박동성 혈류 입자(`cardiac_output_l_min`) |
| `L3_liver` | Scale 3 | `5 cm` | 간 실질 조직 지방증 셰이딩(`liver_fat_pdff_pct`) 및 양측 신장(`egfr_ml_min_173m2`) |
| `L3_l4_l5_fem` | Scale 3 | `2 cm` | L4–L5 추간판 FEM von Mises 응력 히트맵(`l4_l5_disc_von_mises_mpa`) + 포아송비($\nu=0.42$) 실시간 반경 팽창 변형 |
| `L3_knee_fem` | Scale 3 | `2 cm` | 슬관절 연골 FEM 변형률 히트맵(`knee_cartilage_peak_strain_pct`) 및 접촉 응력 분포 |
| `L4` | Scale 4 | `5 cm` | 대뇌 피질 뇌회(Gyri) + 발광 DTI 백질 신경섬유로(Tractography) + 척수/말초 운동단위 발화 펄스(`brain_network_synchrony_r`, `cns_fatigue_index`, `sleep_pressure_process_s`) |
| `L5` | Scale 5 | `10 µm` | 3D 세포 단면: 반투명 인지질 이중층, 3D 미토콘드리아(ATP 합성·GLUT4 포도당 유입·ROS 대사 입자 플럭스), 핵·염색질 헤일로, 그리고 **명시적 추상 신호전달 노드**(`INSR`, `GLUT4`, `AMPK`, `mTORC1`, `NF-κB`, `NRF2`) |

---

## 4. 포토리얼리스틱 PBR + SSS 렌더링 파이프라인 (`hwm_gl_pbr.js`)

GLSL ES 3.00 프래그먼트 셰이더는 다음 물리 기반 렌더링 요소를 조합합니다.

- **미세면 BRDF:** GGX 법선 분포 함수(NDF), Smith-GGX 기하 감쇠, Fresnel-Schlick 반사율.
- **스튜디오 조명 리그:** 3점 스튜디오 라이트(Key / Fill / Back Rim) + 절차적 HDR IBL 환경 반사 + ACES Filmic 톤매핑 + 감마 보정.
- **정확한 8종 해부 재질 모드 (`MATERIAL_MODES`):**

| 코드 | 재질 모드 상수 | 물리/시각 특성 |
| :---: | :--- | :--- |
| `0` | `PBR_STANDARD` | 표준 Cook-Torrance GGX 메탈릭-러프니스 재질 |
| `1` | `DERMAL_SSS` | 반투명 피부 표면하 산란(Warm Wrap + View-Dependent Backscatter) |
| `2` | `MUSCLE_STRIATED` | 이방성 횡문근 근섬유 패턴 + 실시간 피로도(`muscle_fatigue`) 발색 블렌딩 |
| `3` | `BONE_CORTICAL` | 피질골 미세 다공성 러프니스 및 골밀도(`bone_density_t_score`) 톤 |
| `4` | `ORGAN_PARENCHYMA` | 습윤 장기 실질 스페큘러 + 간 PDFF 지방 침착 색상 전이 |
| `5` | `FEM_VON_MISES` | Turbo 과학용 컬러맵 기반 실시간 FEM von Mises 응력/변형률 히트맵 |
| `6` | `NEURAL_CONNECTOME` | 피질 반투명 림 + 발광 백질 신경로 및 동기화 위상 펄스 |
| `7` | `CELL_MEMBRANE_GLASS` | Fresnel 유리질 인지질 이중층 및 세포 소기관 내부 투과 셰이딩 |

---

## 5. Zero-PHI 클라이언트 사이드 3D MRI 메쉬 드롭인 로더 (`hwm_mesh_loaders.js`)

향후 서울대병원(SNUH) MRI 영상에서 **TotalSegmentator** 또는 **3D Slicer**로 추출한 개인 맞춤형 3D 장기/골격 메쉬를 브라우저에 드래그-앤-드롭하면 절차적 기본 메쉬가 즉시 개인 해부 메쉬(`L2 Subject-Calibrated`)로 교체됩니다.

- **지원 포맷:** Binary/ASCII `.stl`, Wavefront `.obj`, 비압축 glTF 2.0 `.glb`.
- **100% 로컬 메모리 파싱 (Zero-PHI):** 메쉬 파일 바이트는 브라우저 메모리(`ArrayBuffer`)에서만 파싱되며 외부 서버나 네트워크로 전송되지 않습니다.
- **자동 정합:** `subject_ras_v1` 좌표계 정규화, 버텍스 웰딩 및 슬롯별 중심·크기 자동 맞춤(Auto-Fit).

### 5.1 공식 15개 해부학 메쉬 드롭인 슬롯 (`MESH_SLOT_SPECS`)

| # | Slot ID | 스케일 | 해부학 구조 | 기본 중심 (m, Y-up) | 표준 크기 (m) |
| :---: | :--- | :---: | :--- | :---: | :---: |
| 1 | `dermal_shell` | L1 | 전신 피부 표면 쉘 (Full-Body Dermal Shell) | `[0.0, 0.875, 0.0]` | `1.75` |
| 2 | `skeleton_spine` | L2 | 척추 분절 (Articulated Spine C1–L5) | `[0.0, 1.27, -0.04]` | `0.60` |
| 3 | `skeleton_pelvis` | L2 | 골반 및 천골 (Pelvis & Sacrum) | `[0.0, 0.92, -0.01]` | `0.29` |
| 4 | `skeleton_femur_knee` | L2 | 대퇴골 및 슬관절 (Femur & Knee) | `[0.095, 0.69, 0.0]` | `0.48` |
| 5 | `muscles_lower_limb` | L2 | 하지 횡문근 (Lower-Limb Striated Muscles) | `[0.0, 0.55, 0.0]` | `0.72` |
| 6 | `muscles_trunk` | L2 | 체간 횡문근 (Trunk Striated Muscles) | `[0.0, 1.22, 0.01]` | `0.55` |
| 7 | `organ_heart` | L3 | 4심방 심장 (4-Chamber Beating Heart) | `[0.024, 1.30, 0.042]` | `0.115` |
| 8 | `organ_lungs` | L3 | 양측 폐 (Bilateral Lungs) | `[0.0, 1.33, 0.005]` | `0.26` |
| 9 | `organ_liver` | L3 | 간 (Liver with PDFF Shading) | `[-0.055, 1.185, 0.025]` | `0.17` |
| 10 | `organ_kidneys` | L3 | 양측 신장 (Bilateral Kidneys) | `[0.0, 1.115, -0.045]` | `0.19` |
| 11 | `fem_l4_l5_disc` | L3 | L4–L5 추간판 FEM (Intervertebral Disc) | `[0.0, 1.03, -0.035]` | `0.055` |
| 12 | `fem_knee_cartilage` | L3 | 슬관절 연골 FEM (Knee Articular Cartilage) | `[0.095, 0.478, 0.01]` | `0.085` |
| 13 | `brain_cortex` | L4 | 대뇌 피질 (Cerebral Cortex) | `[0.0, 1.635, 0.005]` | `0.175` |
| 14 | `dti_tracts` | L4 | DTI 백질 신경로 (White-Matter Tractography) | `[0.0, 1.62, 0.002]` | `0.15` |
| 15 | `custom_micro_mesh` | L5 | 세포 마이크로 메쉬 (Cellular Micro-Mesh) | `[0.0, 0.0, 0.0]` | `0.24` |

---

## 6. 정직한 추상화 및 정밀도 계약 (Honest L0–L5 Fidelity Contract)

`human-worldmodel`은 현재 의공학적으로 직접 비침습 측정이 불가능한 미시 도메인을 과장하지 않고 **명시적 추상 계층**으로 표기합니다([ADR-006](adr/ADR-006-honest-l0-l5-fidelity-and-abstract-surrogate-contract.md)).

- **이원 배지 규칙:**
  - `Subject-Calibrated` (에메랄드 실선 배지): 대상자의 실제 MRI/혈액/CGM/웨어러블/MoCap 관측으로 파라미터나 기하학이 보정된 구성요소 (`L1`–`L5`).
  - `Abstract / Surrogate` (앰버 점선 배지): 인구 사전분포(`L0`) 또는 메커니즘 기반 추상 대리모델.
- **명시적 추상 하위 도메인 (`abstract_subdomains`):**
  - `L4_neural`: `individual_synaptic_connectome`, `microcircuit_spiking_dynamics`
  - `L5_cellular`: `intracellular_molecular_dynamics`, `single_cell_spatial_proteomics`
- **객체 인스펙터 업그레이드 가이드:** 3D 씬에서 임의의 장기·근육·신호전달 노드를 클릭하면 현재 `L0`–`L5` 등급, 근거 모달리티, 그리고 **ALARA 무방사선 업그레이드 경로**(예: MRI TotalSegmentator, CGM, 혈액 오믹스)가 표시됩니다.
- **임상 안전 고지:** 상단바에 `Non-Diagnostic Research Tool` 및 `ALARA Zero-Ionizing Priority` 원칙이 항상 고정 표시됩니다.

---

## 7. 로컬 REST API, 스탠드얼론 내보내기 및 하이브리드 대시보드

- **로컬 3D 스튜디오 실행:** `hwm studio --store data/private/twin_store --host 127.0.0.1 --port 8765`
  - 루프백(`127.0.0.1`, `localhost`, `::1`) 바인딩 강제, 최대 요청 본문 `2 MiB` 제한, 에셋 경로 순회(`..`) 차단.
  - 엔드포인트 상세는 [09. API 레퍼런스](09-api-reference.md)의 REST API 절을 참고하세요(`/api/health`, `/api/state`, `/api/snapshot`, `/api/simulate`, `/api/assimilate`, `/api/optimize`, `/api/export/html`).
- **단독 3D HTML 및 하이브리드 2D+3D 대시보드 내보내기:**
  ```bash
  # 3D 스튜디오 단독 Zero-CDN HTML
  hwm dashboard --store data/private/twin_store --out twin_3d.html --mode 3d

  # 2D 분석 리포트(Tab 1) + 5-스케일 3D 스튜디오(Tab 2 Lazy WebGL2) 통합 하이브리드 HTML
  hwm dashboard --store data/private/twin_store --out twin_hybrid.html --mode hybrid --optimize
  ```
- **브라우저 자동화/검증 API (`window.__HWM_STUDIO_API__`):** `setScale()`, `getDiagnostics()`, `setAnimationPaused()`, `renderFrameNow()`, `setLayerOpacity()` 등을 제공하여 헤드리스 Chrome SwiftShader WebGL2 환경에서도 프레임·드로우콜·삼각형 수·셰이더 무오류를 자동 검증할 수 있습니다.
