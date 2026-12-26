# 한강의 두 섬 · Two islands in Seoul

## 지도와 범위

- 노들섬은 한강대교 양쪽 차로, 보행자용 다리, 잔디마당, 공연장, 숲, 물가 둘레길을 서로 다른 높이로 연결한다. [노들섬 공식 공간 안내](https://nodeul.org/floor-guide/)와 [조성 사업 개요](https://nodeul.org/nodeul-global-intro/)를 참고했다. 기존 공간을 그렸다. 조성 예정인 하늘예술정원, 공사 가림막과 개별 통제 상황은 재현하지 않는다.
- 선유도공원에서는 양화한강공원 쪽 선유교와 양화대교 쪽 입구, 전망대, 옛 정수장 수조, 수생식물원, 소극장, 이야기관을 구분했다. [서울시 공원 소개와 사진](https://english.seoul.go.kr/seonyudo-park/)은 구조와 식재를 해석하는 데 참고했다.
- 지도의 두 좌표가 교차해도 높이가 다르면 걸어서 갈아탈 수 없다. 위치와 경로 확인용 가상 공간이다. 운영 시간이나 현장 접근 가능성은 공원 안내를 확인한다.

## Data and attribution

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [downloadable database](../../src/human_worldmodel/studio3d/assets/hwm_han_data.js) is a derivative database shared under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The coordinate arrays are in the JSON value assigned to `globalThis.HWMStudio.HanData`. The two exports are centred near 37.5166° N, 126.9594° E and 37.5433° N, 126.9006° E. Both are pinned to **2026-12-26 14:27:55 UTC**. Only geometry, selected geometric attributes, and public way identifiers enter the data asset. The application makes no tile requests and needs no site key or location permission.

| Site | Island outline | Local ways | Surrounding buildings | Main road lines |
|---|---|---:|---:|---:|
| Nodeul | [270343281](https://www.openstreetmap.org/way/270343281) | 59 | 973 | 277 |
| Seonyudo | [270316591](https://www.openstreetmap.org/way/270316591) | 59 | 1,394 | 439 |

The [Han River outer ring](https://www.openstreetmap.org/relation/152336) is merged, repaired and subtracted from a 4.4 × 3.46 km frame. Nearby islands are retained as separate rings. Each origin uses local WGS84 east and south scales. `ways`, `banks` and `islets` contain alternating east and south offsets in decimetres. `city` and `roads` store the OSM way ID, then a height or width field, then offsets **in metres**. Positive building heights are mapped, negative ones are estimated at 3 m per mapped level, and zero marks an unknown height. Negative road widths flag raised spans. Distant outlines are simplified. These data do not constitute a complete building survey.

The path graph uses shared XYZ points. Heights above the river, widths, vegetation and building details are scene estimates. The bends of a bridge follow the plan, with vertical profiles created for this model. Three short connections compensate for gaps at the Nodeul plaza, the western stair and the Seonyudo entry. They carry descriptive IDs in the CSV. A signed link to the main road stops at the sidewalk. Routes and distances are for the simulation and cannot certify a street crossing, wheelchair access, a particular view or a current opening. No official drawings, web photographs or commercial map tiles ship with this model.

## Relief and constructed details

[Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) supplies the distant ridgeline. Distant terrain produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

The separate [terrain builder](build_han_relief.py) checks SHA-256 on the N37 E126 and E127 source tiles from the [public AWS distribution](https://registry.opendata.aws/copernicus-dem/). It combines the mean and maximum within each 8 by 8 sample cell and rounds to 4 m. The coarse 214 by 172 sample grid feathers into the scene beyond the mapped banks. A surface model can include buildings and vegetation. We use it only for a distant profile. The level and shape of each footpath, arch, landing, garden tank and river wall are model assumptions. The geometry neither samples a live water level nor establishes a surveyed street elevation.

The bridge sidewalks are separately surveyed in OpenStreetMap. In the simulation the two carriageways follow those margins with a setback. This keeps long simplified roadway chords, traffic and kerbs from cutting across the avatar's path. Three short segments extending into the Hangang Bridge vehicle lanes are omitted. Stair approaches have a modelled level landing at junctions.

## Reproduce

Run with Python 3.12 and Shapely 2.2 in a separate environment. A cold cache issues two read-only queries to the public Overpass service. Reuse the cache to limit requests. Omit `--check` to write the asset.

```bash
python tools/atlas/build_han_parks.py /tmp/han-osm --check
# Optional skyline rebuild needs NumPy and gdal_translate
python tools/atlas/build_han_relief.py /tmp/han-dem --check
python -m pytest -q tests/test_han_parks.py
node tests/han_parks.cjs
node tests/han_scene.cjs
node tests/han_walk.cjs
```

The pinned query was independently repeated using a second cache. Both builds emitted the same file (SHA-256 `c097ddde16855324500e992977a73526a462006258b3614183826645294f6afa`). An all-pairs reference tests shortest paths between **fractional** positions on the graph. An independent sequence of 13.25 m increments checks the shared walking solver after an unfinished mixed indoor and outdoor minute.

## Surface checks

The CPU tests triangulate every mapped ring and compare summed triangle area with the shoelace formula. A second test subtracts the seven vessel footprints in the former waterworks from the island cap and checks the actual packed mesh area. Along every footway a vertical ray sampled at most 38 cm apart checks the highest solid surface intersecting the two-metre walking space. The centre of the path must be supported within 7 to 21 cm above the reference edge, including the bridge approaches. Foliage is excluded from this check. It is a geometric regression check and does not establish accessibility or clinical gait accuracy.

The web view adds synchronous reference shadows, a lower-cost mesh for reflections, and approximate footprints of the lights around each path. Cars, trains, visitors, dawn and night are simulated. The scene uses no published timetable or observations of actual visitors.

## Distances and body state

A sample route from the lawn via the Nodeul perimeter and back measures 1,804.4 m. The walk from the southern bank across Seonyugyo, through the park to its eastern entry and back measures 1,893.5 m. Neither is an official trail length. Both depend on the chosen stops, inclusive of the access legs.

Walks use the same 1.25 m/s model and 75 m per completed minute as the apartment. Any distance left in the current minute carries over. Each complete minute references the outdoor segment in the shared log. The particle model uses the selected boundary setting, which may be a fixed concentration or the available historical Seoul average. There are no live sensors at the parks. Grade, stairs, shade and views do not modify metabolic rates. The projection assumes the current environment settings and excludes travel from home to the park.
