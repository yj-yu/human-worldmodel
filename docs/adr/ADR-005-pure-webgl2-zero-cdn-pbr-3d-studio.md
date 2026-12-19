# ADR-005: 순수 WebGL2 Zero-CDN PBR/SSS 3D 스튜디오 및 클라이언트 사이드 메쉬 로더 (Pure WebGL2 Zero-CDN PBR 3D Studio)

| 항목 | 내용 |
| :--- | :--- |
| **Status** | Accepted |
| **Date** | 2026-12-18 |
| **Deciders** | human-worldmodel Architecture Team |
| **Related Docs** | [08. 3D 멀티스케일 스튜디오 명세](../08-3d-multiscale-studio-spec.md), [09. API 레퍼런스](../09-api-reference.md), [ADR-001](ADR-001-local-first-privacy-preserving-data-lake.md), [ADR-006](ADR-006-honest-l0-l5-fidelity-and-abstract-surrogate-contract.md) |

---

## 1. 컨텍스트 (Context)

Pillar 5(최우선 3D 멀티스케일 엔진)는 피부·근골격·장기/FEM·뇌·세포 대사까지 5개 생물학 스케일을 사실적인 PBR/SSS 그래픽으로 시각화하면서, 동시에 **Zero-PHI 에어갭 환경**, **오프라인 단일 HTML 리포트(`file://`)**, **향후 SNUH MRI 3D 메쉬(`.stl`/`.obj`/`.glb`) 드롭인**, 그리고 **자동화된 헤드리스 Chrome/Playwright 품질 검증**을 모두 충족해야 합니다.

## 2. 결정 (Decision)

외부 CDN이나 거대한 npm 빌드 파이프라인 없이, **Pure WebGL2 + GLSL ES 3.00 기반 커스텀 PBR/SSS 엔진**(`src/human_worldmodel/studio3d/assets/`)과 **Zero-CDN 단일 파일 HTML 번들러**(`studio3d/bundle.py`)를 채택합니다.

1. **커스텀 GLSL ES 3.00 PBR + SSS 파이프라인 (`hwm_gl_pbr.js`):**
   - Cook-Torrance GGX 미세면 BRDF, 피부 표면하 산란(SSS), 3점 + 림 스튜디오 HDR IBL, ACES Filmic 톤매핑, Turbo FEM 응력 컬러맵, 8종 해부 재질 모드(`0`–`7`), GPU 인스턴스드 대사/혈류 입자 시스템.
2. **100% 브라우저 메모리 기반 드롭인 메쉬 로더 (`hwm_mesh_loaders.js`):**
   - Binary/ASCII `.stl`, Wavefront `.obj`, 비압축 glTF 2.0 `.glb`를 순수 JavaScript로 파싱하여 15개 해부학 슬롯(`dermal_shell` ~ `custom_micro_mesh`)에 즉시 적재합니다. 실제 MRI 메쉬 바이트가 서버나 외부로 절대 전송되지 않습니다.
3. **Zero-CDN & `file://` 단일 파일 번들 (`verify_zero_cdn_html()`):**
   - 6개 클래식 IIFE JS 파일과 CSS를 HTML 내부에 안전하게 인라인하고, `window.__HWM_STUDIO_CONFIG__` / `window.__HWM_INITIAL_STATE__`만 RFC 8259 엄격 JSON(`serialize_embedded_json()`)으로 주입합니다.
   - `hwm dashboard --mode 3d`는 `build_studio_html(standalone=True)`를 직접 재사용하고, `--mode hybrid`는 `config.studio3dHtml`을 Tab 2 활성화 시 지연(Lazy) `iframe.srcdoc`으로 마운트하여 CSS/DOM 충돌과 `0x0` WebGL 뷰포트 초기화 오류를 원천 차단합니다.

## 3. 대안 검토 (Alternatives Considered)

| 대안 | 장점 | 기각 사유 |
| :--- | :--- | :--- |
| CDN 로드 Three.js / Babylon.js | 빠른 프로토타이핑 | 외부 네트워크 요청 발생 → 에어갭/병원망/Zero-PHI 및 `verify_zero_cdn_html()` 원칙 위반 |
| Node/Webpack/Vite 번들링 + 벤더 라이브러리 | 생태계 풍부 | Python 패키지에 수 MB JS 번들·Node 빌드 체인 종속성 유입, 유지보수·감사 표면 확대 |
| **Pure WebGL2 + GLSL ES 3.00 Zero-CDN (채택)** | ~420 KB 단일 HTML, 외부 요청 0건, 100% 감사 가능, `file://`·헤드리스 Chrome 완전 동작 | 복잡한 셰이더·로더를 직접 구현해야 하나 모듈 분해(`hwm_math`, `hwm_gl_pbr`, `hwm_mesh_loaders`, `hwm_anatomy_geom`, `hwm_scenes_5scale`)로 관리 가능 |

## 4. 결과 및 트레이드오프 (Consequences)

- **긍정적 효과:** 단일 Python `pip install`만으로 5-스케일 포토리얼리스틱 3D 스튜디오(`hwm studio`)와 오프라인 공유 가능한 단일 HTML 리포트(`hwm dashboard --mode 3d|hybrid`)가 즉시 실행됩니다.
- **트레이드오프:** Draco 압축 `.glb` 등 고급 확장 포맷은 현재 비압축 glTF 2.0에 집중하며, 필요 시 향후 순수 JS 디코더를 추가할 수 있습니다.

## 5. 검증 및 가드레일 (Verification & Guardrails)

- `verify_zero_cdn_html(html) == []`를 `2d`, `3d`, `hybrid` 모든 모드에서 강제합니다.
- 모든 JS 에셋은 `node --check`를 통과하고, 헤드리스 Chrome SwiftShader WebGL2(Playwright)에서 `0 pageerror`, `0 console.error`, `0 external_requests`, `webgl2 === true`, `shaderErrors.length === 0`을 자동 검증합니다.
