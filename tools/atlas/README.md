# Studio의 참조 해부학 데이터

BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

[BodyParts3D 4.0 다운로드와 데이터 설명](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) · [제공 기관의 이용 조건](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

전신 참조 모델과 이를 렌더링한 탐색 이미지는 BodyParts3D를 가공해 만들었다. 원자료의 해부학 명칭과 개념 ID를 유지했다. 여기서 선택한 색, 재질, 경계 처리, 장기 운동, 구조 묶음은 이 프로젝트의 시각화 방식이다. 피부 확대 단면은 별도 교육용 도식이다. 개인의 영상이나 임상 판독 소견을 담지 않는다.

### 별도 폐 모형

BodyParts3D, Copyright© The Database Center for Life Science, licensed under CC BY 4.0

[BodyParts3D 3.0 자료와 이용 조건](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20110915/README_e.html#Sec3) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

폐엽은 4.0 전신 참조 형상과 같은 좌표에 겹치지 않는다. 3.0에서 오른쪽 상엽·중엽·하엽, 왼쪽 상엽·하엽, 기관과 기관지를 함께 읽어 별도 장면을 구성한다. 두 버전은 형상이 달라 같은 위치에 놓으면 폐 표면이 갈비뼈와 심장의 일부를 가로지른다. 3.0의 일곱 메쉬는 원래의 삼각형 92,680개를 유지하고 좌표의 방향과 단위를 변환했다. 색과 조명을 더했으며 **펼쳐 보기**에서는 각 엽을 평행 이동한다. 기도와 폐엽의 위치는 **폐엽**이나 **기관지 투시**에서 확인한다.

## 로컬에서 다시 만들기

배포한 Studio와 일반 테스트는 저장소에 포함된 `hwm_atlas_data.js`를 바로 사용한다. 아래 과정은 **에셋을 다시 만들 때만** 필요하다. Python 3.12, Node.js 24, Chromium 156과 Linux x86-64에서 확인했다. 대용량 원본 파일과 빌드 환경은 저장소 밖에 둔다.

1. [4.0 OBJ 압축 파일](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip)과 [ISA 소속 표](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_element_parts.txt), [part-of 소속 표](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/partof_element_parts.txt), [3.0 OBJ 압축 파일](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20110915/BodyParts3D_3.0_obj_99.zip)을 한 디렉터리에 저장한다. 파일 이름과 압축 형식을 유지한다. `geometry.py`에서 네 입력의 SHA-256을 대조한다.
2. 저장소 루트에서 아래처럼 별도 빌드 환경을 만든다. 예시의 `$HOME/bp3d4`는 위 네 파일을 둔 경로다. 시스템에 Chromium이 없으면 이 환경에서 `python -m playwright install chromium`을 한 번 실행한다.

```bash
python3.12 -m venv "$HOME/.venvs/hwm-atlas"
source "$HOME/.venvs/hwm-atlas/bin/activate"
python -m pip install -r tools/atlas/requirements.txt
python tools/atlas/build_atlas.py "$HOME/bp3d4"
node tests/studio_geometry.cjs
```

3. 앱 개발 환경에서 `python -m pytest -q tests/test_studio_explorer.py`를 실행해 단면, 클릭, 복구, 단독 HTML을 확인한다. Playwright나 Chromium이 없으면 브라우저 검사는 건너뛴다.

빌더는 네 입력을 로컬에서 읽는다. 브라우저에서도 네트워크 요청을 차단한 상태로 미리보기를 그린다. 결과를 비교하려면 `--output /tmp/hwm_atlas_data.js`를 붙인다. 기본 출력은 `src/human_worldmodel/studio3d/assets/hwm_atlas_data.js`다. 빌드가 성공하면 완성된 파일로 한 번에 교체한다. 프리뷰의 WebP 바이트는 Chromium 버전과 그래픽 구현에 따라 달라질 수 있다.

## 선택 단위와 변환

- `parts.tsv`는 2,234개 OBJ의 `id`, `fma`, `name`, `surface`, `region`, `ko`를 담는다. `ko`는 이 프로젝트가 탐색 편의를 위해 작성한 한국어 표시명이다. 정확한 범위와 좌우는 제공 기관의 영문명과 FMA ID를 함께 확인한다. ISA 소속과 [part-of 소속 표](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/partof_element_parts.txt), 영문 해부학 명칭을 바탕으로 그룹을 정했다. `surface`는 단순화와 조명 처리 단위이고 `region`은 레이어 및 선택 단위다. 한 개념이 여러 OBJ에 걸칠 수 있어 선택 키는 `FJ…`다.
- 영문 헤더가 비어 있는 17개 요소는 짝을 이루는 `M` 파일에서 좌우를 구분하지 않는 명칭과 FMA ID를 읽고 해당 원본 ID의 ISA 소속과 대조한다. 예를 들어 `FJ1858`은 원자료 명칭에 따라 간 실질의 `Hepatovenous segment IX`로 표시한다.
- `geometry.py`는 같은 꼭짓점을 합치고 좌표축을 Studio에 맞춘 뒤 재질별로 삼각형 수를 조절한다. 양의 X는 인체의 왼쪽, Y는 머리 쪽, Z는 앞쪽이다. 좌표 양자화 간격은 1/32 mm다. 이 수치는 형상의 의학적 정확도를 뜻하지 않는다.
- 대흉근·삼각근·위팔·둔근·넙다리네갈래근·햄스트링·종아리 근육 그룹은 원본 삼각형을 유지한다. 가장 긴 축이 70 mm 이상인 근육은 정점의 이동을 형상 길이의 0.8%와 1.5 mm 중 작은 값으로 제한해 모서리를 다듬었다. 양자화 후 면의 방향과 넓이를 대조해 얇은 면이 뒤집히거나 무너질 경우 해당 정점의 보정량을 줄인다.
- 근육과 인대의 결은 각 구조의 중심선과 두께를 따라 그린다. 부채 모양 근육 등에는 별도 방향을 지정했다. 정지와 이동 중에 같은 좌표계를 사용한다. 결의 방향과 색은 설명을 위한 표현이며 실제 근섬유의 측정값이 아니다.
- 큰 혈관과 신장은 삼각형을 분할하고 표면을 완화했다. 상행대동맥과 대동맥궁이 맞닿은 단면은 각 경계를 최대 0.92 mm 연장했다. 간 분절과 대동맥의 접합부에서는 표면 조명을 보간한다. 원본부터 개방된 혈관 `FJ3553`에는 절단면 덮개를 만들지 않는다.
- 뇌, 심장 벽·심장 안의 공간·판막·관상혈관, 간 분절·담도, 비장, 기관지의 정밀 모형은 제공된 삼각형을 모두 유지한다. 심근의 결은 심장 장축을 따라 비틀어 그린다. 심장 벽에서 관상혈관까지의 거리는 주변 색조에만 반영하며 지방량이나 병변을 추정하지 않는다. 심장 전체의 단면에서는 상행대동맥과 대동맥궁이 만나는 두 절단면을 가려 안쪽을 볼 수 있게 하고, 각각을 단독으로 선택하면 원본 경계를 그대로 그린다.
- 치아, 코·후두·늑연골, 추간판, 일반 뼈의 표면과 단면에 재질별 색과 광택을 적용한다. 안구 주변 힘줄과 인대 9개는 시각기관과 함께 표시한다. 저장하거나 공유하는 뷰는 렌더링용 정수 ID와 무관하게 원본 키로 복원한다.
- 뼈를 절단할 때 현재 평면과 삼각형의 교선마다 거리를 계산한다. 뼈별로 분리된 2차원 텍스처에 이 거리를 저장하고 외곽 및 구멍을 따라 치밀골과 해면골을 그린다. 내부 무늬, 색, 피질의 두께는 교육용으로 합성한 표현이다. 해면골의 실제 미세구조나 골밀도는 담고 있지 않다.
- `lighting.py`는 같은 그룹 안에서 광선 추적으로 정점별 차폐를 계산한다. 피부 도식은 `hwm_skin_model.js`를 Node에서 실행해 정점을 얻고 별도로 계산한다.
- WebGL에서는 단면 위치에 따라 조명 방향의 깊이 지도를 다시 그려 그림자를 계산한다. 광원과 표면 사이의 가림 정도에 따라 그림자 경계를 부드럽게 하고, 얇은 조직은 가장자리로 빛이 퍼지는 효과를 준다. 이는 빛의 전달이나 조직의 광학적 성질을 측정한 결과가 아니다.
- `build_atlas.py`는 양자화한 좌표 차이, 정점별 차폐, 인접한 삼각형의 역방향 공통 변을 부호화한다. 4.0 전신 정지 화면은 2,558,362개 삼각형을 사용한다. 이동용 144,694개 삼각형 모형은 작은 구조 일부를 생략한다. 선택과 단면 확인에는 정밀 모형을 사용한다.
- 뇌동맥 장면은 149개 요소의 원래 삼각형 177,838개를 회전 중에도 유지한다. 대뇌피질의 붉은 음영에는 표면 정점과 주변 동맥 사이의 거리를 사용한다. 뇌 단면의 음영은 각 교선에서 떨어진 거리를 기준으로 그린다. 소뇌 주름의 미세한 결과 색은 설명을 위한 표현이다. 동맥고리의 다섯 강조 구간은 part-of 표의 FMA50454와 대조한다. 이 분류는 해부학 교과서에서 정의하는 고리의 전체 범위와 다를 수 있다.
- 피부 도식은 정지 시 삼각형 524,278개, 회전 시 79,120개로 구성된다. 표피와 진피가 같은 경계면을 공유하고 진피의 국소 돌기를 따라 모세혈관이 올라온다. 모발과 두 겹의 모근초는 하나의 곡선을 따라 그린다. 세포 무늬, 진피 섬유, 피하조직 소엽, 신경과 땀샘은 합성한 설명용 형상이다. 조직 검사 결과나 실제 세포 수, 크기, 밀도를 나타내지 않는다.
- 피부 절단 시 표피 격자의 윗면과 아랫면 높이를 읽어 각 층의 무늬를 맞춘다. 소엽처럼 겹치는 모양은 각 입체의 닫힌 단면을 따로 채운다. **내부 투시**에서는 피부층이 반투명해지고 안쪽 구조만 선택할 수 있다. **펼쳐 보기**에서는 표피·진피·피하조직을 서로 다른 방향으로 옮긴다. 이때 표시되는 층 간격은 설명을 위해 정했다.
- `artwork.py`는 같은 렌더러와 데이터를 사용해 탐색 목록에 표시할 미리보기를 만든다. 외부 사이트 이미지나 개인 데이터를 사용하지 않는다.

표면과 절단면은 구조의 상대 위치를 이해하는 연구용 시각화다. 환자의 진단, 계측, 시술 계획 또는 병변 판정에 사용할 수 없다.
