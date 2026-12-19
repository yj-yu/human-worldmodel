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
    SRV --> GL["Pure WebGL2 Studio App<br/>Bundled zero-CDN anatomy atlas"]
    D3 --> GL
    DH --> GL
```

### 2.1 패키징된 정적 프론트엔드 에셋 (`src/human_worldmodel/studio3d/assets/`)

| 파일명 | 역할 |
| :--- | :--- |
| `studio.html` | 5-스케일 줌 바, 레이어 투명도 슬라이더, What-If 시뮬레이션 컨트롤, 데이터 동화 모달, 메쉬 드롭인 HUD 쉘 |
| `studio.css` | 데스크톱 탐색 패널, 모바일 하단 패널, 단면 조절부, 선택과 출처 표시 |
| `hwm_math.js` | 결정론적 벡터/행렬(`vec3`, `mat4`, 쿼터니언), 구면 오빗 카메라, 3차 스무스 카메라 플라이투 보간 |
| `hwm_gl_pbr.js` | GLSL ES 3.00 PBR+SSS 셰이더, 8종 해부 재질 모드, Turbo FEM 컬러맵, GPU 인스턴스드 입자 렌더러 |
| `hwm_mesh_loaders.js` | 100% 브라우저 메모리 기반 Binary/ASCII `.stl`, `.obj`, `.glb` 파서, 버텍스 웰딩, RAS+ 자동 정합 |
| `hwm_anatomy_geom.js` | 절차적 전신 피부 쉘, 두개골·24절 척추·L4–L5 디스크·골반·사지 골격, 횡문근, 심장·폐·간·신장, 뇌구, 세포 소기관 기하학 |
| `hwm_scenes_5scale.js` | 5-스케일 계층 씬 그래프, 9개 카메라 프리셋, 실시간 생리/FEM/신경/세포 텔레메트리 바인딩 |
| `hwm_atlas_data.js` | BodyParts3D 4.0의 정밀·이동용 형상과 FMA 구조 색인 |
| `hwm_atlas_details.js` | 3.0 폐 모형과 피부·심장·뇌의 조명 데이터 |
| `hwm_atlas_artwork.js` | 같은 렌더러로 그린 탐색용 미리보기 |
| `hwm_studio_locale.js` | 한국어와 영어, 화면 항목별 표시명과 설명 |
| `hwm_skin_model.js` | 피부와 모발 단면을 이루는 12가지 교육용 구조 |
| `hwm_atlas_renderer.js` | 압축 해제, 조직별 재질, 그림자, 절단면, 구조 ID 판독 |
| `hwm_anatomy_book.js` | 탐색 목록, 구조별 연관 관계, 검색, URL 해시 |
| `hwm_explorer_controls.js` | 키보드·터치, 화면에서 보이는 구조의 라벨 배치, 현재 시점 저장과 복원 |
| `hwm_explorer.js` | 해부학·세포 탐색, 카메라 위치와 선택 상태, 모델 지표 표시 |
| `hwm_studio_app.js` | 메인 애플리케이션 루프, REST/Standalone 듀얼 런타임, 객체 인스펙터, `window.__HWM_STUDIO_API__` 제어 인터페이스 |

---

### 2.2 참조 아틀라스와 모델을 함께 읽는 방법

**탐색**에서 전신, 피부와 모발, 골격, 근육, 심장과 심장 내부, 혈액 순환 안내, 뇌, 눈, 폐, 기도, 소화계, 간, 신장을 선택한다. 주소 끝에 `#system-integumentary`, `#heart-section`, `#brain-section` 또는 개별 메쉬 ID인 `#FJ2420`을 붙여 바로 열 수도 있다. 모바일에서는 선택한 구조의 이름을 누르면 상세 창이 열린다.

| 목적 | 조작 |
| --- | --- |
| 구조 찾기 | `/` 또는 `Ctrl/Cmd + K`로 한국어·영문 명칭, FJ ID, FMA ID를 검색한다. 방향키와 Enter로 항목을 연다. |
| 방향 및 거리 | 드래그로 회전하고 Shift + 드래그로 이동한다. 휠이나 두 손가락으로 확대한다. `0`은 카메라를 초기화한다. |
| 자세히 보기 | 구조를 클릭해 선택하고 `F`로 가까이 보거나 `I`로 따로 본다. Backspace로 이전 시점에 돌아간다. |
| 몸에서 위치 찾기 | 검색한 개별 구조에서 **전신**을 누르면 전신에서의 위치를 볼 수 있다. **주변 구조**는 인접한 형상을 함께 보여주고, **단독**은 선택한 구조를 확대한다. |
| 단면 조절 | 참조 화면에서 `C`로 절단면을 연다. 시상면·가로면·관상면 중 하나를 선택하고 깊이와 남길 방향을 바꾼다. |
| 시점 다시 열기 | 구조 정보 창의 링크 아이콘에서 **보기 코드**를 복사한다. 다른 Studio 검색창에 붙여넣어 열거나 주소의 기존 해시를 코드로 바꾼다. |
| 그림 저장 | `P` 또는 구조 정보 창의 카메라 버튼으로 미리보기를 연다. 해상도, 여백, 투명 배경, 이름 표시를 정하고 PNG로 저장한다. |
| 화면 정리 | `L`로 라벨을 숨기고 `V`로 패널을 접는다. 스페이스바는 움직임을 일시 정지한다. `?`는 도움말이다. |

**이미지 저장**은 참조 모형을 선택한 해상도로 다시 그린다. 긴 변은 출처 표기를 포함해 1,920픽셀 또는 3,840픽셀이다. **빈 여백 줄이기**는 원근과 시점을 그대로 두고 외곽과 이름 주변의 빈 공간을 줄인다. 위치 안내와 혈액 순환 안내에서는 전체 구도를 유지한다. 저장 경로는 브라우저가 정한다. 저장 기능은 네트워크 요청 없이 동작하며 측정값, 화면의 메뉴, 사용자 메쉬는 포함하지 않는다. 피부 확대 모형에는 교육용 표시를, BodyParts3D 기반 그림에는 원자료와 라이선스 표기를 붙인다.

**보기 코드**는 참조 구조의 공개 ID, 레이어와 단면, 관찰 방향, 카메라 거리, 폐 표시 방식, 순환 안내 단계를 담는다. 화면 비율에 따라 거리를 조정한다. 측정값, 파일명, 원본 주소, 시뮬레이션 입력은 코드에 담지 않는다. 특정 구조를 봤다는 정보는 코드에 드러난다. 맞춤 메쉬를 연 상태에서는 이 기능을 끈다. 같은 브라우저에서 그래픽 인터페이스를 자동화할 때는 `window.__HWM_STUDIO_API__.explorer.getViewCode()`와 `openViewCode(code)`를 사용할 수 있다.

**전신 혈관**(`#system-cardiovascular`)에서 **동맥**(`#arteries`) 또는 **정맥**(`#veins`)을 누르면 현재 시점과 단면을 유지한 채 두 계통을 비교할 수 있다. 참조 모형 속 동맥은 639개, 정맥은 395개 요소다. 체순환 동맥과 폐정맥은 빨간색, 체순환 정맥과 폐동맥은 파란색으로 표시한다. 간문맥계는 청록색이다. 혈관을 다 그린 모형이 아니므로 일부 구간은 떨어져 보인다. 색과 굵기에서 개인의 산소포화도나 혈류량을 추정할 수 없다.

**부위별로 보기**에서 가슴, 복부, 아래팔, 손바닥, 무릎, 발을 누르면 해당 부위로 이동한다. 팔다리는 인체의 왼쪽이다. 혈관을 선택하기 전에 **체표 숨기기**(`I`)를 누르면 피부 윤곽을 지운다. 개별 혈관을 선택한 뒤에는 같은 키로 해당 구조만 확대한다. 주소 끝에 `#chest-vessels`, `#abdomen-vessels`, `#forearm-vessels`, `#hand-vessels`, `#knee-vessels`, `#foot-vessels`를 붙여 바로 열 수도 있다. `0`으로 전신에 돌아간다.

**피부와 모발**을 열면 표피·진피·피하조직과 부속 구조를 볼 수 있다. **확대 보기** 메뉴와 오른쪽의 그림에서 12개 지점 중 하나를 고른다. 모유두, 큐티클, 땀샘 단면처럼 원하는 이름을 검색해도 된다. 모근과 땀샘 단면에서는 해당 부위의 중심에 절단면을 놓는다. 깊이 조절 범위는 부위마다 다르다. 보기 코드에는 부위와 단면 방향, 깊이, 시점이 함께 저장된다.

피부 전체에서 **내부 투시**를 누르면 세 층이 반투명해져 모낭, 땀샘, 혈관, 신경을 직접 선택할 수 있다. 옆이나 뒤로 돌려 구조의 깊이를 확인하거나 단면 방향과 깊이를 바꿔 본다. 레이어 목록에서 눈 아이콘으로 개별 구조를 숨기거나 다시 표시할 수 있다. 화면을 돌릴 때는 가벼운 형상을 사용하며 멈추면 정밀 형상으로 복구한다.

**근육**(`#system-muscular`)에서 **부위별로 보기**를 열면 가슴벽, 견갑부, 어깨, 위팔, 팔꿈치, 아래팔, 손과 손목, 엉덩관절, 허벅지, 무릎, 종아리, 발목, 발로 이동한다. **표층**에서 모형을 돌린 다음 **심층**이나 **혈관**을 누르면 같은 각도와 배율로 비교할 수 있다. **우** 또는 **좌**를 누르면 반대쪽의 원본 구조를 불러온다. **단면**에서는 앞뒤가 잘린 절편을 돌려 보거나 깊이를 옮길 수 있다.

예를 들어 `#rotator-cuff`는 오른쪽 어깨의 회전근개 네 근육, `#left-thigh-section`은 왼쪽 허벅지 절편, `#right-hand-vessels`는 오른손 뼈와 주요 혈관을 보여 준다. `#hand-vessels`는 기존 전신 혈관 화면에서 손 부위로 이동한다. 색과 조직 무늬, 근육과 힘줄이 만나는 높이는 이해를 돕기 위한 표현이다. 부위별 화면은 해당 위치에 있는 구조 중 일부를 선별한다.

**척추와 디스크**(`#spine`)는 척추뼈 24개, 천골, 추간판 23개를 보여 준다. 경추(`#cervical-spine`), 흉추(`#thoracic-spine`), 요추와 천골(`#lumbar-spine`) 중 한 영역이나 C1–C2부터 L5–S1까지 한 구간을 선택한다. 옆모습에서 원하는 높이를 누르거나 검색창에 `L4-L5`를 입력해도 된다. 단면(`#l4-l5-section`)에서 분해도(`#l4-l5-split`)로 바꾸면 선택한 뼈나 추간판이 그대로 강조된다. C1–C2에는 추간판이 없다. L5–S1의 S1은 한 덩어리로 모델링한 천골의 맨 위 마디다. 뼈의 그물 구조와 추간판의 수핵·섬유륜은 교육용 무늬다. L4–L5 하중을 계산하는 별도의 유한요소 모델은 기존 시뮬레이션에서 사용한다.

**두개골과 치아**(`#skull`)는 두개골을 이루는 뼈 22개와 영구치 28개를 보여 준다. **두개저**(`#skull-base`)는 위에서 본 가로 단면이다. **분해도**(`#skull-split`)는 일부 뼈를 묶어 이동하며, 턱뼈와 치아가 함께 움직인다. 뼈를 선택하고 `F`로 확대하거나 `I`로 따로 본다. 원자료의 소속 관계를 확인하려면 별도로 `#FMA46565`를 연다.

**치열**(`#dentition`)은 위아래 치아의 간격을 벌린 화면이다. **위턱**(`#upper-teeth`)과 **아래턱**(`#lower-teeth`)은 각각 치아 14개의 씹는 면을 보여 준다. FDI 번호의 첫 자리는 사람의 오른쪽 위턱부터 왼쪽 위턱, 왼쪽 아래턱, 오른쪽 아래턱 순으로 1~4다. 둘째 자리는 가운데앞니에서 바깥쪽으로 센다. 예를 들어 `#tooth-11`은 오른쪽 위턱 가운데앞니를 선택한다. 원자료에는 사랑니가 없으며, 치관과 뿌리의 색은 이해를 돕기 위한 표현이다.

**뇌**(`#brain`)에서 **겉면**과 **정중단면**(`#brain-section`)을 전환하면 뇌량, 뇌실, 뇌줄기, 소뇌를 함께 관찰할 수 있다. **뇌동맥**(`#brain-arteries`)에서는 혈관을 따라가도록 대뇌와 소뇌를 반투명하게 표시한다. **동맥고리**(`#brain-circle`)는 뇌바닥을 아래에서 확대한다. 금색은 BodyParts3D 4.0의 FMA50454에 속한 다섯 요소다. **강조한 구조**에서 각 요소를 선택하고 `I`를 누르면 따로 볼 수 있다. 조직의 결, 혈관에 가까운 피질의 색, 단면의 음영은 교육용 표현이다. 시각화로 혈류량이나 신경 섬유 경로를 측정할 수 없다.

**눈**(`#eye`)은 왼쪽 안구를 보여준다. 각막 너머의 홍채를 클릭하거나 **눈의 주요 구조** 목록에서 각막을 따로 본다. **단면 보기**(`#eye-section`)에서는 투명한 조직에 구분색을 입힌다. **망막**(`#eye-retina`)은 유리체를 숨겨 망막과 맥락막, 공막을 드러낸다. **분리**(`#eye-layers`)에서는 각막, 홍채, 수정체, 섬모체관과 수정체걸이인대를 같은 축척으로 펼쳐 보인다. **근육**(`#eye-muscles`)에서는 뒤로 돌려 시신경과 눈 근육을 찾을 수 있다. 홍채의 색과 섬유, 망막의 황반과 시신경유두, 미세 혈관 무늬는 교육용이다. 개별 환자의 안저나 광학 측정값은 포함하지 않는다.

**폐**(`#lungs`)에서는 오른쪽 폐엽 세 개와 왼쪽 폐엽 두 개를 비교한다. **기관지 투시**를 누르면 기관과 기관지가 드러난다. **단면 보기**(`#lungs-section`)에서 관상면의 깊이를 움직이면 기관지 가지가 폐엽 안에서 잘리는 위치가 바뀐다. 벽 두께, 안쪽 음영과 조직 무늬는 설명을 위한 표현이다. **펼쳐 보기**는 일곱 구조를 한눈에 볼 수 있도록 각 엽의 위치를 옮긴 분리도다. 이때의 거리는 교육용 배치에 따른 값이므로 축척을 숨긴다. **레이어**에서 구조를 찾거나 `우중엽`처럼 검색할 수 있다. 폐엽을 선택해도 개인 지표는 폐 전체에 대한 값이다.

폐의 시점 목록에는 15가지 보기가 있다. **기관 갈림부**(`#lungs-carina`)에서 양쪽 주기관지의 각도를 비교하고 **기관지와 폐혈관**(`#lungs-tree`)에서 폐동맥과 폐정맥을 따로 표시할 수 있다. **폐동맥**(`#lungs-arteries`), **폐정맥**(`#lungs-veins`), **폐혈관**(`#lungs-vessels`)으로 전환할 때는 시점을 유지한다. 폐동맥은 파란색, 폐정맥은 붉은색이다. **관상면**(`#lungs-coronal`), **가로면**(`#lungs-axial`), **시상면**(`#lungs-sagittal`)에서는 기도와 혈관을 함께 자른다. **오른쪽 폐문 단면**(`#lungs-right-hilum`)은 폐동맥과 주기관지가 만나는 부근을 확대한다. 혈관 안쪽의 음영과 기관지 연골 무늬는 조직을 구별하기 위한 교육용 표현이다.

**소화관**(`#system-digestive`) 화면의 **목록**에서 19개 보기 중 하나를 선택한다. **복부**(`#abdominal-organs`)를 누르면 현재 각도에서 간과 담낭, 비장이 함께 보인다. 구조 정보 창에 있는 미리보기로도 부위를 옮길 수 있다.

| 부위 | 바로가기 | 관찰 방법 |
| --- | --- | --- |
| 입 | `#oral-cavity` · `#teeth-gums` · `#tongue` | 시상 단면을 움직여 치근과 혀의 위치를 확인하고 혀 아래에서 양쪽 침샘을 비교한다. |
| 상부 소화관 | `#upper-digestive` · `#stomach` · `#stomach-section` · `#gastric-vessels` | 식도에서 십이지장까지 따라가고 위의 안쪽 주름과 바깥쪽 곡선을 따라가는 혈관을 관찰한다. 주름과 벽 두께는 교육용 표현이다. |
| 소장 | `#small-bowel` · `#jejunum` · `#ileum` | 공장 23개, 회장 31개 조각은 원자료의 분할 단위다. 조각을 선택하면 근위부, 중간부, 원위부 분류를 볼 수 있다. |
| 대장 | `#colon` · `#taeniae` | 결장 표면의 세 띠를 각각 선택해 주행을 비교한다. |
| 장간막 | `#mesentery` · `#mesenteric-vessels` | 장간막의 윤곽을 배경으로 동맥과 정맥을 따라간다. |
| 췌장 | `#pancreas` · `#pancreas-ducts` · `#pancreas-vessels` | 같은 각도에서 췌장 머리를 감싼 십이지장과 췌관, 주변 혈관을 번갈아 살펴본다. |

혈관과 관을 볼 때 흐리게 표시한 주변 장기는 위치를 알려 주는 역할만 한다. 화면에서 선택할 수 있는 구조는 정보 창의 **구조 목록**에서도 고를 수 있다. 원자료에서 빠진 혈관의 연결은 추정해 그리지 않는다.

**간**(`#liver`)에서 **분절**(`#liver-segments`)을 누르면 원자료에 있는 10개 메쉬를 같은 축척으로 펼친다. 각 조각을 누르면 영문명과 원본 ID가 나온다. 겹치는 요소는 제자리에 합치면 구분하기 어려워 이 화면에서 위치만 옮긴다. 두 개의 VIII 표시는 같은 FMA15746을 가리킨다. 원자료의 분절 명칭과 배치는 수술 계획에 쓸 수 없다. **혈관**(`#liver-vessels`)은 간문맥을 청록색, 간동맥을 빨간색, 간정맥을 파란색으로 표시한다. **담도**(`#liver-ducts`)에서 간관, 담낭, 담낭관을 선택할 수 있다.

**신장**(`#kidneys`)에서 **단면 보기**(`#kidney-section`)로 양쪽 신장을 비교하고, **혈관**(`#renal-vessels`)으로 동맥과 정맥의 분지를 살펴본다. **비뇨계**(`#system-urinary`)는 양쪽 신장, 두 요관, 방광, 요도를 보여 준다. 신장 내부 색과 무늬는 교육용 표현이다. 신장 피질의 두께나 신장 기능을 측정하지 않는다.

**기도**(`#system-respiratory`)에서는 전신 모델에 속하는 기관지의 가지들을 개별적으로 선택하고 전신과의 관계를 본다. **혈관**(`#pulmonary-vessels`)에서는 파란색 폐동맥과 빨간색 폐정맥을 기관지와 함께 확인한다. 화면 아래의 **폐동맥**(`#pulmonary-arteries`)과 **폐정맥**(`#pulmonary-veins`)을 누르면 회전 각도와 배율을 유지한 채 98개 동맥 요소와 92개 정맥 요소를 번갈아 볼 수 있다. 색상은 혈액의 이동 경로를 구분하는 데 쓴다. **후두**(`#larynx`)에서 갑상연골과 윤상연골을 찾고, **성대**(`#vocal-folds`)에서 양쪽 성대인대와 성대근을 위에서 비교한다. 전신과 기도는 BodyParts3D 4.0을, 폐는 3.0을 사용한다. 두 버전의 형상이 일치하지 않아 폐 모형에는 전신 위치 보기를 적용하지 않는다.

**혈액 순환 안내**(`#heart-flow`)에서는 상대정맥에서 우심방·우심실로 들어온 혈액이 폐로 이동하고 좌심방·좌심실을 거쳐 대동맥으로 나가는 경로를 12단계로 살펴본다. 화살표나 단계 목록으로 이동한다. 판막 단계에서 색을 입힌 판막엽을 누르면 해당 구조만 확대한다. **뒤로**를 누르면 보던 단계로 돌아간다. 푸른색과 주황색은 폐에서 가스 교환을 거치기 전후를 구분하는 교육용 표시다. 혈류 속도나 산소포화도를 측정하거나 계산하지 않는다. 폐포와 모세혈관의 가스 교환은 글로 설명한다.

**FMA 분류**는 BodyParts3D 4.0의 원자료 묶음이다. 예를 들어 검색창에서 `FMA46565`를 열고 **이 분류에서 검색**에 `FJ3200`을 입력한다. 이마뼈를 선택하면 같은 분류의 나머지 요소가 반투명해진다. **전체 보기**는 묶음을 다시 보여 준다. 개별 구조의 정보 창에서 **FMA 분류**를 펼치면 같은 구조가 속한 다른 묶음으로 이동할 수 있다. 분류마다 자료에 들어 있는 요소가 다르다. `#FMA50454`는 윌리스동맥고리에 배정된 다섯 부분을 보여 주며, **주변 뇌동맥과 함께 보기**에서는 다른 혈관과의 관계를 확인할 수 있다.

FMA ID 3,432개와 원문 영문명은 단독 HTML에 포함된다. 대표 분류와 개별 요소는 한국어로 검색할 수 있다. 개별 메쉬 하나에만 해당하는 ID는 해당 구조로 바로 연결한다. 같은 ID가 3.0의 폐엽과 4.0의 다른 요소를 가리키면 두 결과를 구분한다. 예를 들어 `FMA7371`로 검색하면 3.0의 왼쪽 폐 하엽이 먼저 나오고 4.0에 속한 56개 요소는 별도로 열린다. 원자료의 소속 관계는 인체 기관을 구성하는 모든 구조를 빠짐없이 설명하지는 않는다.

**위치 보기**에서는 선택한 형상을 맨 앞에 그리고 주변은 청회색으로 표시한다. 예를 들어 `왼쪽가자미근`, `Left soleus`, `FMA22559`와 `FJ1437M`은 같은 항목을 연다. **주변 구조**를 누르면 종아리 뒤쪽에서 시작한다. 푸른 배경은 위치를 알려 주는 용도라 클릭해도 선택이 바뀌지 않는다. 단면을 열면 선택한 구조만 남긴다. **뒤로**를 누르면 보던 위치로 돌아간다.

2,234개 항목의 한국어 표시명은 탐색을 돕기 위해 붙였다. 오른쪽 정보 창에는 원자료 영문명과 식별자도 함께 표시한다.

**레이어**에서 참조 형상과 시뮬레이션 모델을 전환한다. 참조 아틀라스는 공개 해부학 데이터에 기반한 일반 형상이다. 시뮬레이션 모델에는 기존 조직 변형, 생리 입자와 신호 시각화가 있다. FEM과 세포, 사용자 메쉬를 불러온 화면에서는 해당 모델을 사용한다. 기도 챕터는 기관과 기관지를 보여준다.

**선택한 구조와 지표의 범위**를 구분한다. 예를 들어 승모판 앞판을 선택해도 모델에서 산출한 심장 지표는 심장 전체에 대한 값이다. 2,234개 메쉬 각각의 상태를 따로 측정하지 않는다. 피부 확대 단면의 크기·조직 배치와 심장의 수축 모션은 설명용이다. 색이나 그림자로 병변이나 혈류량을 해석하면 안 된다.

[원자료·라이선스·변환 과정](../tools/atlas/README.md)에서 출처, 누락된 이름 처리, 삼각형 단순화와 접합부 보정을 확인할 수 있다. 좌표 정밀도와 관측의 근거 수준은 별개다.

## 3. 5-스케일 Seamless 3D 줌 아키텍처 & 9개 카메라 프리셋

아래 표의 조직 변형과 생리·신호 효과는 시뮬레이션 모델 기준이다. 참조 형상에서도 심박수에 맞춘 설명용 심장 움직임을 볼 수 있다.

| 프리셋 ID | 스케일 | 공간 척도 | 주요 3D 해부·세포 구조 및 실시간 텔레메트리 바인딩 |
| :--- | :---: | :---: | :--- |
| `L1` | Scale 1 | `1.0 m` | 반투명 피부 쉘(SSS PBR), 6개 해부 레이어 투명도 토글(`skin`, `skeleton`, `muscles`, `organs`, `vasculature`, `nervous`) |
| `L2` | Scale 2 | `0.5 m` | 두개골·경추/흉추/요추(L4–L5 디스크)·흉곽·골반·대퇴/경골/상완골 + 횡문근(대퇴사두근·햄스트링·둔근·척추기립근·대흉근·삼각근·상완이두/삼두·코어) 수축·피로 히트맵, 3D Knee JRF & Lumbar 하중 벡터 |
| `L3` | Scale 3 | `10 cm` | 장기·혈관·국소 조직 FEM 통합 뷰 |
| `L3_heart` | Scale 3 | `5 cm` | 두 심방과 두 심실을 가진 심장(`heart_rate_bpm` 동기 수축/이완) + 대동맥 박동성 혈류 입자(`cardiac_output_l_min`) |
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
- 이 도구는 연구용이며 비진단(Non-Diagnostic) 목적과 ALARA 원칙을 따른다.

---

## 7. 로컬 REST API, 스탠드얼론 내보내기 및 하이브리드 대시보드

**그림 저장**은 현재 시점에서 참조 모형을 다시 그려 긴 변이 1,920 또는 3,840픽셀인 PNG를 만든다. 이름 표시를 켜면 화면의 줄바꿈과 간 분절 식별 번호가 그림에도 표시된다. 저장이 끝나면 원래 해상도와 구조 선택 상태로 돌아온다.

브라우저의 **내보내기**는 현재 시점과 선택, 단면, 레이어, 언어를 담은 단독 HTML을 만든다. 사용자 메쉬를 적용한 상태에서는 해당 파일의 내용·이름과 그 뷰를 저장하지 않는다. 내보낸 HTML에는 현재 모델의 지표와 입력이 포함될 수 있다. 개인 데이터가 있는 파일은 원본 저장소와 같은 수준으로 보호한다.

WebGL2를 사용할 수 없으면 Canvas2D로 동일한 참조 메쉬를 직접 그린다. 소프트웨어 3D에서는 이름·ID 검색, 수동 회전, 확대, 구조 선택, 피부 단면, 혈액 순환 안내와 절단면을 사용할 수 있다. 피부 확대 화면에서는 정지한 뒤 눈에 보이는 표면에만 세포층, 모근초, 모발 단면과 땀샘 관벽을 그린다. 단면의 조직 색과 구조를 선택할 때 쓰는 ID는 같은 삼각형에서 읽는다. 소프트웨어 3D에서는 성능을 위해 해상도와 조명을 단순화하고 자동 회전 및 장기 운동을 끈다. 시뮬레이션 형상, FEM, 세포 및 가져온 메쉬의 3D 표시는 WebGL2가 필요하다. 두 그래픽 방식 모두 쓸 수 없을 때에도 모델 구성요소 검색과 지표 조회는 가능하다. 그래픽 컨텍스트가 복원되면 기존 시점에서 렌더링을 재개한다. 브라우저 정책으로 로컬 파일이 차단되면 루프백 서버에서 실행한다.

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
