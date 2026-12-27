# 한강의 두 섬 · Two islands in Seoul

## 지도와 범위

- 노들섬은 한강대교 양쪽 차로, 보행자용 다리, 잔디마당, 공연장, 숲, 물가 둘레길을 서로 다른 높이로 연결한다. [노들섬 공식 공간 안내](https://nodeul.org/floor-guide/)와 [조성 사업 개요](https://nodeul.org/nodeul-global-intro/)를 참고했다. 기존 공간을 그렸다. 조성 예정인 하늘예술정원, 공사 가림막과 개별 통제 상황은 재현하지 않는다.
- 선유도공원에서는 양화한강공원 쪽 선유교와 양화대교 쪽 입구, 전망대, 옛 정수장 수조, 수생식물원, 소극장, 이야기관을 구분했다. [서울시 공원 소개와 사진](https://english.seoul.go.kr/seonyudo-park-2/)은 구조와 식재를 해석하는 데 참고했다.
- 지도의 두 좌표가 교차해도 높이가 다르면 걸어서 갈아탈 수 없다. 위치와 경로 확인용 가상 공간이다. 운영 시간이나 현장 접근 가능성은 공원 안내를 확인한다.

## Place links

`#world/{nodeul|seonyudo}/{place}/{morning|noon|sunset|night}` opens a named destination or river view. Omit the last segment for light from the local simulation. Omit both optional segments for the island overview or use `all` as the place to set its light. The reserved `view-` prefix disambiguates `view-ichon` and `view-white` from the walking destinations `ichon` and `white`. Keep published codes stable when adding stops. Unknown valid slugs fall back to the island. The scene uses its default camera and shares no query string, local measurements or route history.

An optional final `quiet` or `festival` selects a scene. The light can be omitted independently. For example, [the empty Stand](https://yj-yu.github.io/human-worldmodel/#world/nodeul/terrace/quiet) uses the local clock. Changing the setting keeps the computed path, progress and body results. Ambient animation starts only on request, never advances the simulated day and is omitted from links.

### Seats and temporary installations

In the everyday scene people sit on the modeled supports. The frame of each blanket is shared by the mat, cups, bag and occupants. The Nodeul rows, Seonyudo steps and benches supply their own seating coordinates. The quiet setting hides decorative visitors and temporary equipment. Traffic and the user's walker remain separate.

The [Nodeul lawn](https://www.openstreetmap.org/way/989393021) faces the Stand on the [venue plan](https://nodeul.org/floor-guide/). The [outdoor show](https://yj-yu.github.io/human-worldmodel/#world/nodeul/terrace/night/festival) places a temporary canopy and three panels within that lawn. The [Seonyudo show](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/stage/night/festival) fits one side of the [old tank](https://www.openstreetmap.org/way/304321896) beneath the level of its [overhead walk](https://www.openstreetmap.org/way/304321886). The two sites have independent footprints on the plan. The layouts, people, lights and silent river animation are original illustrations. They carry no information about current programming, attendance, accessibility or capacity.

The geometry test clips every solid triangle of either temporary installation against the full width of each nearby walk. It also checks the clearance of each spectator's seat or stance, seating heights in the tank and separation of neighboring visitors. Crowd counts are deterministic for rendering and have no role in the physiological model.

## Data and attribution

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [downloadable database](../../src/human_worldmodel/studio3d/assets/hwm_han_data.js) is a derivative database shared under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). After decoding, `globalThis.HWMStudio.HanData` holds the coordinate arrays. The two exports are centred near 37.5166° N, 126.9594° E and 37.5433° N, 126.9006° E. Both are pinned to **2026-12-26 14:27:55 UTC**. Only geometry, selected geometric attributes, and public way identifiers enter the data asset. The application makes no tile requests and needs no site key or location permission.

| Site | Island outline | Local ways | Buildings | Road lines | Ground rail lines | Bank paths | Grounds | Piers | Distant towers |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Nodeul | [270343281](https://www.openstreetmap.org/way/270343281) | 75 | 2,117 | 743 | 109 | 244 | 105 | 12 | 242 |
| Seonyudo | [270316591](https://www.openstreetmap.org/way/270316591) | 78 | 5,669 | 1,154 | 0 | 309 | 112 | 5 | 236 |

Counts describe the records after filtering. The two windows overlap. A clipped line can produce several records. The ground rail column excludes subway bridges. The [Han River outer ring](https://www.openstreetmap.org/relation/152336) is merged, repaired and subtracted from a 4.4 × 3.46 km frame. The lower-resolution `far` rings carry the banks toward the horizon in a 15.7 × 15.7 km window. Nearby islands are retained as separate rings.

Each origin uses local WGS84 east and south scales. `ways`, `banks` and `islets` contain alternating east and south offsets in decimetres. All other coordinate arrays use **metres**. `city` and `roads` store the OSM way ID, then a height or width field, then offsets. Negative road widths flag raised spans. `rails` starts with the way ID alone. The building filter keeps closed footprints of at least 85 m² with a centroid on land. Positive heights are mapped, negative ones are estimated at 3 m per mapped level. Zero marks an unknown height. At Nodeul 1,309 buildings lack height information, at Seonyudo 4,794. Their illustrative heights vary with footprint area and identifier. These extracts are incomplete.

The `district` object contains additional detail for the 3D scene and the plan.

- `paths` stores the way ID and signed nominal width. Negative widths indicate a cycleway or a designated cycling route. Only lines near the river remain. This context layer adds no walkable edges.
- `grounds` stores the way ID and a class from 1 to 9 for park, grass, woody cover, generic sports ground, football, tennis, basketball, baseball or a swimming pool. Markings and goals are drawn on roughly rectangular fields. `jetties` starts with a way ID, then the footprint.
- `crossings` maps way IDs to the approaches and spans of Dongjak Bridge, Wonhyo Bridge, Dangsan Railway Bridge and World Cup Bridge. Train animation shares the offset track with its deck. Colours, pier spacing, trusses and heights are approximations.
- `skyline` uses the same convention as `city` and a common regional sample of selected buildings. Qualifying outer footprints lie within 7.6 km of the scene origin and have a mapped or estimated height of at least 95 m. The two red Parc1 frames and the IFC silhouette stay at the same geographic coordinates as the viewer switches parks. There is a separate tapered model for the 63 Building at Nodeul.

The path graph uses shared XYZ points. Heights above the river, widths, vegetation and building details are scene estimates. The bends of a bridge follow the plan, with vertical profiles created for this model. The Nodeul plaza, stairs and landings and the Seonyudo entry include authored connections with descriptive IDs in the CSV. The [Nodeul floor guide](https://nodeul.org/floor-guide/) and views of the original venue on [Nodeul Island](https://nodeul.org/) informed the seating, courtyard, storefronts and bridge. The geometry represents the site before redevelopment. These details are interpretive, including the heights, doors, glazing and signs.

The lawn and open court share a model height of 5.2 m above the water. Two aisles cross the seating to 12.4 m. The [venue's second floor plan and yard photographs](https://nodeul.org/floor-guide/) place Nodeul Stand facing the lawn. The sixteen levels, split into three blocks, approximate that aspect. The 3D tiers, map lines and walkable aisles come from the same local metre coordinates. The model avoids a former diagonal shortcut through the tiers. A separate stair in the open court returns to the lower level. A stair near the book gallery reaches the 19.4 m upper deck and the truss walkway over the traffic lanes. Waypoints share one local frame with the models. A walk from the lawn to the sunken court covers 193.7 m, including both flights. The visible treads sit on a continuous graded route so that changing playback speed cannot skip a riser in the distance calculation.

The [third-floor diagram](https://nodeul.org/floor-guide/) places Forest Rooftop at the east end of the pedestrian bridge. The surface spans the last chord of [816969707](https://www.openstreetmap.org/way/816969707) and [1185468008](https://www.openstreetmap.org/way/1185468008) at 19.4 m. The two points join through the modelled `forest-roof` path. The walk reaches the lower [drive](https://www.openstreetmap.org/way/1279933073) via [the staircase](https://www.openstreetmap.org/way/1185468007) and the sidewalk. The drive is a service road in the map. Access on foot is a simulation assumption. The lower public scene includes [Forest Hall](https://www.openstreetmap.org/way/813097037) and [the east lot](https://www.openstreetmap.org/way/1279933074). Bay layout, parked vehicles, railings, floor heights, roof furniture and planted areas are illustrative.

**Protected habitat.** The venue describes restricted entry to the eastern woods. The `wood` stop is on the terrace facing [Nodeul Forest](https://www.openstreetmap.org/way/989393020). The low timber structure, suggested by the woodland photograph in the floor guide, contributes no walking edge. The ground is interpolated from the raised terrace down to the perimeter. Tests check the passage under the truss, the footprint of each displayed car and the view from the terrace. A model walk from the lawn to the rooftop is 348.154 m. Continuing to the forest edge adds 197.358 m.

A signed link to the main road stops at the sidewalk. Routes and distances are for the simulation and cannot certify a street crossing, wheelchair access, a particular view or a current opening. No official drawings, web photographs or commercial map tiles ship with this model.

## River crossings and Bamseom

The [bridge extract](../../src/human_worldmodel/studio3d/assets/hwm_han_spans.js) is © OpenStreetMap contributors under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The in-app database download includes it under `spans`. The [builder](build_han_spans.py) reuses the Nodeul snapshot and makes two further historical Overpass requests. It takes the widest continuous chord of each mapped surface at intervals of about 21 m, suppresses short ramp flares and simplifies the centreline within 0.63 m. The 14 records include separate upper and lower decks for Banpo and Jamsu. The distant Hangang road and rail envelopes each combine multiple outlines. The local walkable decks retain their own paths.

- `axis` records east and south offsets in decimetres from Nodeul. Both parks reproject these to their own metre scales. `width` is the median chord in metres. `channel` is the interval in metres along the axis inside the outer banks, ignoring islands. The 88 m extension on the north end of the World Cup outline is a modelled approach.
- [Seongsan Bridge](https://www.openstreetmap.org/way/972539091) follows [Seobuganseon-ro](https://www.openstreetmap.org/way/333733073). [World Cup Bridge](https://www.openstreetmap.org/relation/19843816) follows [Gonghang-daero](https://www.openstreetmap.org/way/867638577). The latter's tower leans south at 78° from horizontal with [eleven stays each side](https://www.joongang.co.kr/article/25002448). The [reported 100 m tower and 225 m main span](https://ko.wikipedia.org/wiki/월드컵대교) inform its proportions. These positions, cross sections, lighting and vehicle flows are illustrative. The simulation does not have engineering plans, live traffic or river stage measurements.
- The two `bamseom` rings ([west](https://www.openstreetmap.org/way/270302160) and [east](https://www.openstreetmap.org/way/270302161)) use a common 1.14 m simplification. The [150 m tied arch](https://ko.wikipedia.org/wiki/서강대교) crosses the western islet. Both directions share the same seeded canopy, with lower vegetation at the river edge and beneath the deck. No walking path is added to the protected islets.
- Eight camera stops on each side include the new bridge views. They share coordinates with the plan and do not change recorded distance, route, daily time or the current avatar position.

## Relief and constructed details

[Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) supplies the distant ridgeline. Distant terrain produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

The separate [terrain builder](build_han_relief.py) checks SHA-256 on the N37 E126 and E127 source tiles from the [public AWS distribution](https://registry.opendata.aws/copernicus-dem/). It combines the mean and maximum within each 8 by 8 sample cell and rounds to 4 m. The coarse 214 by 172 sample grid feathers into the scene beyond the mapped banks. A surface model can include buildings and vegetation. We use it only for a distant profile. The level and shape of each footpath, arch, landing, garden tank and river wall are model assumptions. The geometry neither samples a live water level nor establishes a surveyed street elevation.

The bridge sidewalks are separately surveyed in OpenStreetMap. In the simulation the two carriageways follow those margins with a setback. This keeps long simplified roadway chords, traffic and kerbs from cutting across the avatar's path. Three short segments extending into the Hangang Bridge vehicle lanes are omitted. Stair approaches have a modelled level landing at junctions.

### 물가와 경사면

노들섬은 잔디마당 앞의 넓은 돌붙임 경사와 낮은 돌턱을, 선유도는 옛 정수장 부근의 높고 불규칙한 사면을 표현했다. 지도상의 섬 경계를 위쪽 선으로 삼는다. 아래쪽 돌과 갈대, 물빛, 반사, 교각 받침은 화면을 위한 모델이다. 등고선, 수심 측량, 현재 수위, 호안 공사나 통행 가능 여부를 나타내지 않는다.

The [bank geometry](../../src/human_worldmodel/studio3d/assets/hwm_han_shore.js) preserves the original ring vertices at the crest, inserts sections at most 4.5 m apart and averages facing direction over 20 m. There are 377 sections on Nodeul and 433 at Seonyudo. Each has a sill, a stone slope, a ledge and a submerged toe. Intersecting the last interval with the model water plane yields the line used for rocks, planting and the 16 m distance band in the ground texture. This is a colour falloff. It does not encode depth. The CPU geometry tests check for folds in every band, the preserved crest, rim clearance and agreement between the waterline and that texture.

## 건물과 토지피복

양쪽 강변과 역 주변에서는 기존 시내 지도를 먼저 그리고, 비어 있는 지역에는 [Overture Maps](https://docs.overturemaps.org/guides/buildings/)의 건물 윤곽을 단순화해 더한다. 같은 건물은 한 좌표에서 양쪽으로 투영한다. 화면에 들어오는 건물만 묶어서 그린다. [ESA WorldCover](https://esa-worldcover.org/en/data-access)는 강 건너 지면과 산의 색, 숲과 가로수의 밀도를 정하는 데 쓴다. 자료별 시점이 다르며 실제 건물의 형태·용도·높이·조망을 보장하지 않는다.

### Buildings

[Overture Maps Foundation](https://overturemaps.org/), release 2026-12-16.0, accessed 2026-12-26. The separate [building database](../../src/human_worldmodel/studio3d/assets/hwm_han_blocks.js) is available under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The same object is included in the map JSON download under `blocks`. [Attribution and licensing](https://docs.overturemaps.org/attribution/) for the two selected sources follows.

- [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Qian Shi et al. (2023). [A first high-quality vector data of buildings in East Asian countries based on a comprehensive large-scale mapping framework](https://doi.org/10.5281/zenodo.8174931), Zenodo. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified by filtering, projecting and simplifying the Overture distribution.

| View | Additional envelopes | From Shi et al. | Height field | From levels | Unreported height |
|---|---:|---:|---:|---:|---:|
| Nodeul | 20,254 | 2,747 | 5,779 | 1,675 | 12,800 |
| Seonyudo | 23,085 | 2,999 | 6,687 | 2,667 | 13,731 |

The sites share 5,183 envelopes. The database holds 38,156 in total. These counts describe rendering input. They cannot be used as a census. A listed height can come from a community estimate. Where only levels are supplied we use 3 m per level. Otherwise a size-dependent illustrative value is used at draw time. No height is inferred from the viewer or the body model.

[The builder](build_han_blocks.py) reads 102 tiles by byte range at zoom level 14 of the [pinned archive](https://tiles.overturemaps.org/2026-12-16.0/buildings.pmtiles). It verifies their concatenated SHA-256 before decoding, in Hilbert order. It excludes underground features, raised parts and complex geometries with courtyards. Duplicate IDs keep the largest available shape, which may still be clipped. It inverts Web Mercator and makes a minimum-area oriented rectangle, reduced towards the footprint area. This is a visual approximation. A distance filter favours larger or taller shapes out to 7.55 km. Quantized shapes must be covered by land and miss the local outlines, selected parks, railway and road buffers. Small gaps, omission of recent buildings and disagreements between releases remain possible.

The map's database download includes `blocks.records` as before. This `rect8` field is a Base64 string of eight-byte records. Bytes 0–1 and 2–3 are little-endian unsigned integers. Their high bits select Nodeul and Seonyudo respectively. Subtract 16,384 from the lower 15 bits to get x east and z south in the shared frame. Recover degrees as `longitude = origin[1] + x / units[0]` and `latitude = origin[0] - z / units[1]`. Byte 4 is the long side and the lower seven bits of byte 5 the short side in metres. The high bit of byte 5 flags a height based on levels. The lower seven bits of byte 6 give the long-axis angle from east towards south in units of π/128. Its high bit marks the East Asian source. Byte 7 gives height in metres, or zero when missing.

### Land cover

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.

Zanaga et al. (2022). [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [The land cover builder](build_han_cover.py) checks the N36E126 source tile and aggregates an independent 3,072 × 2,304 pixel window. The [result](../../src/human_worldmodel/studio3d/assets/hwm_han_cover.js) starts at 126.800° E, 37.624° N. Each byte stores fractions of an 8 × 8 source block classified as tree cover (10, upper nibble) and built-up land (50, lower nibble), in fifteenths. North is at the top. These approximate fractions modulate the landscape shading. The tree fraction also modulates the density of groves and street trees. Individual tree positions, species and heights are procedural. The source cannot measure the amount of vegetation today.

## Reproduce

Run with Python 3.12 and Shapely 2.2 in a separate environment. A cold cache issues six read-only queries for the parks and two for the bridge layer. Reuse the cache to limit requests. Omit `--check` to write the asset.

```bash
python tools/atlas/build_han_parks.py /tmp/han-osm --check
python tools/atlas/build_han_spans.py /tmp/han-osm --check
# Optional skyline rebuild needs NumPy and gdal_translate
python tools/atlas/build_han_relief.py /tmp/han-dem --check
# WorldCover uses NumPy and gdal_translate
python tools/atlas/build_han_cover.py /tmp/han-cover --check
# Overture uses NumPy, Shapely 2.2, pmtiles 3.7 and mapbox-vector-tile 2.2
python tools/atlas/build_han_blocks.py /tmp/han-buildings --check
python -m pytest -q tests/test_han_parks.py
node tests/han_parks.cjs
node tests/han_scene.cjs
node tests/han_walk.cjs
node tests/han_transit.cjs
```

The six pinned Overpass queries were independently repeated using a second cache. Both builds emitted the same uncompressed file (SHA-256 `84c3bb4c6d3a4207bf2bbbe83ed25a361b497759675983ba4a1d2b9739d4485e`). The `xy1` build below has SHA-256 `c56c595753824397feb84c77aa0ce670061cabbf50e54df49b9bf183ea07b882`. An all-pairs reference tests shortest paths between **fractional** positions on the graph. An independent sequence of 13.25 m increments checks the shared walking solver after an unfinished mixed indoor and outdoor minute.

### Distribution encoding

The building and WorldCover modules use `rans12` for transport. The
[Python codec](han_raster.py) and the [browser reader](../../src/human_worldmodel/studio3d/assets/hwm_han_metro.js)
recover the same bytes. Pass `layer["stream"]`, `layer["count"]` and
a stride of 8 (buildings) or 1 (cover) to `han_raster.decode`. The last
field of the downloaded ODbL building table is the original `records`
string, so external tools can continue to use the published layout.

The encoder first differences the unsigned 16-bit building southings,
keeping the high bit and wrapping at 65,536. It uses one byte-oriented
range asymmetric numeral system (rANS) state, with a histogram of 4,096
slots per byte column. The stream contains the 32-bit initial state,
256 unsigned 16-bit counts per column (all little-endian), then refill
bytes. Decode rows in order, from the first column to the last.
The reader checks the header, row count, final state and exhaustion of
the bytes. Tests compare the original building records and every land
cover byte by digest, including the JavaScript export and GPU input.


The `xy1` representation keeps the individual `ways`, crossing records, origins and units as JSON. The large tables use one Base64 string each. Read signed integers as zigzag values in unsigned, little-endian groups of seven bits, with the high bit indicating continuation. Each row starts with the number of coordinate pairs. The optional header depends on the table.

| Table | Header |
|---|---|
| `banks`, `far`, `islets` | none |
| `rails`, `district.jetties` | change in way ID |
| `city`, `roads`, `district.grounds`, `district.paths`, `district.skyline` | change in way ID and one original attribute |

The way ID starts at zero for each table. Each row resets the coordinate pair to zero, then lists successive east and south deltas. No sorting, simplification or rounding takes place in this step. The Python decoder in [han_codec.py](han_codec.py) and the in-page decoder in [hwm_han_parks.js](../../src/human_worldmodel/studio3d/assets/hwm_han_parks.js) restore the same integer arrays. The **Both islands · JSON** download in the credits contains ordinary lists.

This change originally reduced the JavaScript extract from 753,195 bytes to 255,962 bytes. The Yanghwa and Noryangjin extensions bring it to 259,267 bytes. The geometry test compares the full decoded value in Python and JavaScript to the canonical digest of the current arrays. The building tool also reproduced all 38,156 distant records with the same hash.

### Yanghwa, the south bank of Seonyugyo

The extract now retains the [park](https://www.openstreetmap.org/way/299177417), [boatyard](https://www.openstreetmap.org/way/828792406) and seventeen connected paths at 0.1 m coordinate precision. Those paths and the park leave the simplified backdrop to avoid duplicate surfaces. Precision describes storage, not positional accuracy. The shoreline follows the Han River polygon. Both the 2D plan and the WebGL scene use the same bridge lift positions on [the west side](https://www.openstreetmap.org/node/6161122287) and [the east side](https://www.openstreetmap.org/node/6161122310). A path under the bridge does not connect to a point overhead.

The [store](https://www.openstreetmap.org/node/12473073313) and [east café](https://www.openstreetmap.org/node/3456979496) use mapped point locations. The pavilions, glass, shelves, light fittings, moored craft, ramps, planting along [the lawn walk](https://www.openstreetmap.org/way/64973839), picnic furniture and heights are illustrative. The models imply no public access to the boatyard, interiors or lift shafts. The [pier view](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/pier/sunset) looks out from the bank.

### Bridge cafés and window seats

The [city's opening notice](https://english.seoul.go.kr/enjoy-brunch-at-han-river-scenic-cafes-remodeled-and-now-open/) and [observation guide](https://english.seoul.go.kr/service/amusement/hangang/observation-facilities/) identify a tea house east of the roadway and a coffee house to the west. The two address rows in the English guide both say east. We use the east/west designation in the descriptions and the [mapped tea house](https://www.openstreetmap.org/node/3456979496) at 314 Seonyu-ro. The opposite room is positioned along the [western sidewalk](https://www.openstreetmap.org/way/657857607) near its stop. The two bus flags are projected to the kerbs from the [east](https://www.openstreetmap.org/node/11715052048) and [west](https://www.openstreetmap.org/node/3408347393) points. They do not represent current service.

The narrow cafés, screened street façades, round river-facing windows, tableware, seating, light distribution and views are original interpretations of the guide photographs. They do not specify measured dimensions or exact sight lines. The east and west rooms use separate local frames so the floor, cupboards and counters share continuous wood grain. Double-sided glazing sits inside real openings in the walls. There are no photo textures from the reference pages.

The [tea window](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/window/sunset) and [tea house](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/tea/noon) use outdoor walking stops on the lower bank. The [coffee house](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/coffee/night) and [stop](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/bus/noon) use the western sidewalk. These camera views never advance the walking clock. With no lift transport modeled, the current route between the two café stops is 1,833.98 m via the island. This measures the available path graph and is not a real-world travel estimate.

### Paths through the old waterworks

The aquatic garden (OSM way 304321893) and purification garden (304321885)
occupy different parts of Seonyudo. The [city guide](https://english.seoul.go.kr/seonyudo-park-2/)
shows the [birch-lined bank and cable guard](https://english.seoul.go.kr/wp-content/uploads/2019/02/seonyudo_6.jpg)
and [open square vats beside the baffles](https://english.seoul.go.kr/wp-content/uploads/2019/02/seonyudo_7.jpg).
Images served as visual references only. The JS builds the objects and plants locally.
No photos, tiles, device location or live access reports are requested on a walk.

* The aquatic garden keeps the skew of way 304310856. A parked close view
  beside the water lilies leaves the simulated walker on that deck.
* The east rim splits the last straight segment of way 270320109 in two places.
  Between these junctions, staying on the mapped walk takes 19.56 m.
  Going via **Filter walk** and **Reed channel** takes 73.51 m on the
  modelled lower boardwalk, including two 0.33 m changes in height.
  A channel or a service plank never connects two route nodes.
* The public names describe the two gardens. The shorter stops are
  descriptive names for camera positions. Water levels, boardwalk alignment,
  planting season, handrails, bay count and individual dimensions are
  interpretations. For actual openings, works and closures follow park notices.

The detailed map shares baffle and vat coordinates with the 3D model.
The 1,893.507 m default walk keeps its distance. The optional command
`수련 → 정화원 데크 → 갈대 수로 → 자작나무길` from the initial Yanghwa
stop yields 979.873 m. At 1.25 m/s the trial covers 13 whole minutes and
a remaining 4.873 m. Only applying the trial updates the day.

### Reflections at three levels

The river stays at the local height datum. The two tanks use separate
planes, 9.42 m and 9.26 m in this model. These are graphical levels.
The camera reflection maps height `y` to `2 * level - y`. The mirrored
pass clips geometry just below the surface and uses the same sun and
local geometry as the main view. Only a visible tank within 41 m of the
camera can request the extra texture. Both tanks share one lazy target.

Two triangles redraw visible water over the opaque scene, after depth
restoration on the software renderer. The depth test keeps petals,
walkways and people in front of their reflections. Small crossing waves
distort the sample as the scene clock advances. Static reflections cover
landscape and nearby structures. The moving crowd and real water flow
are outside this effect. The camera tests project the four corners of
each tank through both views and check rejection from behind the rim.

### Close grass and woodland

The level beds come from the grass triangles in each island mesh. A
56 cm grid follows the upper bed where sheets overlap. We exclude nearby
paving, pool floors and other surfaces, leave the edges clear and skip
the picnic blankets while they are in use. The grid does not change path
lengths, terrain or camera clearance. It describes an illustration, not
an inventory of species, planting density or maintenance.

A seeded, repeating texture of curved leaves covers each bed. Within
21 m, a single instanced draw adds tapered blades that move with the
scene clock. The tips disappear into the texture at the edge of the
visible range. Tree bases use the park soil level, including the 21 cm
difference between Seonyudo's base sheet and its path datum. The scene
test checks each walking corridor against the grid, inspects the trunk
bases and verifies that returning to the same lens reuses the buffer
and gives the same plants.

### Simulated cruises on the main river

[Nodeul](https://yj-yu.github.io/human-worldmodel/#world/nodeul/cruise/noon)
and [Seonyudo](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/bow/sunset)
have a two-deck sightseeing boat. The river traffic in [Seoul's Seonyudo
Park gallery](https://english.seoul.go.kr/seonyudo-park-2/) informed the
scale and silhouette. The hull, wheelhouse, furniture, passengers and
lights are original illustrations. Both courses are fictional. They do
not establish navigation, water levels, operating services or pier access.

The boat normally advances with park animation at 4.83 model m/s.
Open River views and choose River cruise, At the bow or Stern deck.
The upper play button, a tap on the view or Space starts the cruise.
Switching cameras keeps the position and playback state. Use the upper
slider to stop at any metre, or select 1×, 4× or 8× playback. The map
shows the same line and heading offline, even without WebGL. The
walking controls below the scene still operate the private trip. Sailing
does not add walking distance, load the avatar or advance a body clock.
A link shares the view and sky. It omits the cursor and trip record.

`hwm_han_cruise.js` parameterises each closed course by arc length.
The channel follows two parallel runs and tangent semicircles, about
2.42 km at Nodeul and 3.24 km at Seonyudo. The camera settles along the
boat's axis under the bridges. The hull, navigation arrow, bow wave and
propeller wash use the same station. A small, separate reflection pass
lets the boat move without rendering the city a second time at every
tick. `tests/han_scene.cjs` measures the swept hull envelope against the
rendered piers at 20 cm intervals. It also checks the land polygons,
samples bridge height across the beam and traces camera rays on both
circuits for desktop and portrait screens.

### Visitors on the footpaths

Each park draws 46 fictional passers-by on two offset lanes. We round the turns,
including the reversal across the start of the tour, then measure each lane
independently. Model speeds and appearance are seeded. They are not observed
counts, identified people, accessibility advice or a pedestrian flow model.

The same [CC BY 4.0 overground motion](../evidence/OVERGROUND.md) used at home
drives the hips, knees, shoe flexion, shoulders and elbows. The C4 markers
were measured on level ground. A 1.32 m stride is an animation choice.
Both colour and shadow passes interpolate neighbouring poses by distance.
Close views add the flexed tread, fingers, collars, cuffs and bags. Far views
use the same stride with a simpler silhouette. A lower-leg adjustment
approximates a slope. This does not validate stair gait or exercise estimates.
The light menu can play the scene with the walker and body clock stationary.
Water garden close-ups also have a direct playback button.

Use **River views → Follow a visitor** for six starting views in each park.
The camera and renderer share the same seeded walkers and distance clock.
A public link like `#world/nodeul/stroll-west/sunset` or
`#world/seonyudo/stroll-garden/noon` opens a paused scene. The upper play
control, a tap on the scene or Space on the scene advances the scenery.
The lower control resumes the user's route. Neither following a visitor
nor switching back to the map commits any activity to the shared day.
The map shows the visitor's current position. Links store the selected
entry, lighting preset and park activity, with no playback time.

The tracking camera tests a ray against static park structures and reserves
space for the actual controls on a phone. Nearby visitors or leaves may
briefly pass through the frame. The seeded paths are an illustration,
not a live feed or a record of anyone's movements.

### Stairs at Nodeul Stand and Seonyugyo

Choose `stroll-rise` or `stroll-down` on either island. At Nodeul, two
additional visitors circulate from the lawn to the terrace and back on
opposite sides of the stand. At Seonyudo, two of the existing visitors
start on the Yanghwa and island sides of the footbridge. The visitor
clock stretches travel time on the steep runs by a factor of 1.74.
Route positions and camera targets use the same distance along the lane.

The 13 sloping flights share one layout between geometry and movement.
Step count, rise, depth and cadence are estimates from the modelled run
and elevation change. The character and nearby visitors lift a shoe
before crossing the next riser, keep the supporting foot still through
weight transfer and reverse that sequence on descent. A two-segment
leg solver fits the pelvis and knees to those targets. The stair motion
is procedural. The level-ground C4 study cannot validate it. These
visuals leave the distance clock, body readings and activity ledger
unchanged. The scene test checks both directions for toe clearance,
stance drift and leg lengths, with separate tests for camera clearance
and the landings where paths meet.

### Multi-stop walks

A named walk begins in the home or world text input with the island name.
Within **Places & route**, a search may also be a sequence of destinations
such as `매점 → 양화선착장` or `from Nodeul Yard via Nodeul Stand to Hangang Bridge`.
Commands use a local Korean and English grammar. All names must resolve to
unique stops in the active park. Ambiguous café names, other actions and
unrecognised parts cannot produce partial itineraries. The search list
still accepts partial terms. A single command allows up to ten destinations.

The route is calculated from the mapped paths between consecutive stops.
The starting point can be changed before a walk. Otherwise edits keep the
walked prefix or append to the previous destination. Round trips end at
the start of the new leg. A preview has no side effects. Applying a group
creates one undo entry. The time budget is three hours or the remainder
of the simulated day. Stops outside a truncated walk stay disabled.

Screen numbers, the list and the body readout all seek by cumulative path
distance. The last two use the same elapsed model minute including any
previously carried partial distance. Walking at 75 m/min can reach two
nearby locations in the same model minute. The displayed pulse and glucose
are simulated responses to activity, with no individual medical validation.
Selecting a numbered stop changes the preview only. To commit, use
**Add this walk** and confirm. Public view links exclude the text, route
and health data.

### Bridge details

The three **Bridge details** views at each island share the simulation clock with traffic. The upper play control leaves the walk paused. The two sets of camera positions support landscape and portrait. Their links contain a location and lighting preset.

Hangang Bridge uses the ends of [way 880047957](https://www.openstreetmap.org/way/880047957) projected onto both carriageways to align six arch bays. The [south entrance](https://commons.wikimedia.org/wiki/File:Han_River,_Seoul_(49531227633)_(2).jpg) informed the granite posts, steel seams and name plates. Yanghwa Bridge has a pair of open spans on the north channel. The [2012 account](https://v.daum.net/v/20121014194004426) describes replacing intermediate piers to widen the opening to 112 m. The rendered footings are about 112 m apart edge to edge. [The east view](https://commons.wikimedia.org/wiki/File:Bridges_over_the_river_Han_(South_Korea).jpeg) and [floor beams](https://commons.wikimedia.org/wiki/File:Yanghwa_Bridge2.jpg) informed the original geometry. Rise, cross members, surface colours, navigation lights and pier stations are estimates. The models cannot establish engineering dimensions or navigation clearances.

### Bridge lanes and bus stops

The carriageways follow the separately mapped sidewalks across the river. They continue on the road polylines in HanData towards Noryangjin, Ichon, Yangpyeong and Hapjeong. The city layer omits the same approach ways to avoid overlapping asphalt. Deck heights, eased grades, lane widths and vehicle dimensions are illustrative. The ways carry no pedestrian graph edges.

| Stop | Southbound | Northbound |
| --- | --- | --- |
| Hangang Bridge Sky Suite | [03338](https://www.openstreetmap.org/node/9796331098) | [03339](https://www.openstreetmap.org/node/9796362773) |
| Nodeul Island | [03340](https://www.openstreetmap.org/node/5549259936) | [03341](https://www.openstreetmap.org/node/5549718800) |
| Seonyudo Park | [West](https://www.openstreetmap.org/node/357915387) | [East](https://www.openstreetmap.org/node/357915294) |
| Yanghwa Bridge observation cafés | [West](https://www.openstreetmap.org/node/3408347393) | [East](https://www.openstreetmap.org/node/11715052048) |

Coordinates from the same OpenStreetMap extract are projected onto the corresponding pavement in **HanTransit**. The two Nodeul nodes record a bench, shelter and tactile paving. Structures, seating and livery are original approximations. The walking graph reaches all four stops on Hangang Bridge and the west pair at Yanghwa. The other pair can be seen across the road. At Nodeul, **bus** and **northbus** are 238.951 m and 381.102 m from the yard. At Seonyudo, **parkbus** and **bus** are 910.688 m and 1,200.179 m from the park start. These are path lengths in the model.

**Simulated service** uses half-cosine speed changes over 6.75 s of braking and 7.35 s of acceleration with a 7.3 s dwell. Following cars use the same integrated distance curve with a time lag and minimum queue spacing. Each preview jumps within this cycle. The vehicle clock is independent of the body clock. This is scenery, with no passenger transport, live timetable or traffic prediction. Choosing a bus scene does not count as walking. Only the walk to the pavement contributes to a day.

### Ichon, the north end of Hangang Bridge

The city's [observation guide](https://english.seoul.go.kr/service/amusement/hangang/observation-facilities/)
and [opening notice](https://english.seoul.go.kr/enjoy-brunch-at-han-river-scenic-cafes-remodeled-and-now-open/)
describe the indoor garden, the view of Nodeul and Ichon, and the hotel
across the road. The street façade, rising soffit, inclined roof and
window seats are informed by the Hangangdaegyo photographs. The entry,
upper room, planted beds, parapets, appliances, lights and furnishings
are original reconstructions. The real building plan was unavailable.
No photographs, menus, logos or business hours are embedded.

The eastern building uses the tangent at the projection of the
[03339 stop](https://www.openstreetmap.org/node/9796362773) on
[way 946008042](https://www.openstreetmap.org/way/946008042). The inserted
knot is collinear with the original pavement. The street entry, interior
stair and window walk are modelled in this frame. No turn crosses live
lanes, no route uses the lift, and the low towpath stays separate.
The turn at the western lift puts the projected 03338 pole just before a
bend. The simulated boarding point is 2 m farther north along the same
pavement to keep both doors parallel to the kerb.

| Walk from Nodeul Yard | Model distance |
| --- | ---: |
| [03338](https://yj-yu.github.io/human-worldmodel/#world/nodeul/skybus/night) | 654.342 m |
| [03339](https://yj-yu.github.io/human-worldmodel/#world/nodeul/plantbus/noon) | 819.438 m |
| [Urban Plant entrance](https://yj-yu.github.io/human-worldmodel/#world/nodeul/urban/noon) | 821.458 m |
| [Indoor garden](https://yj-yu.github.io/human-worldmodel/#world/nodeul/atrium/noon) | 834.456 m |
| [Window](https://yj-yu.github.io/human-worldmodel/#world/nodeul/gardenview/sunset) | 848.693 m |

The gallery rises 3.62 m above the sidewalk. The two bus stops are
1,293.110 m apart on the current walk graph because the connection uses
the elevated pedestrian crossing back on the island. These are simulated
distances, not advice about current public access. The north-bank lawn
uses smaller trees near the mapped cycle path and separate pedestrian
path. Their sizes and the locations of benches and lamps are illustrative.
The glass is shaded on its outer faces. The meal is a visual prop and
does not add a food event to the body model.

### Across Hangang Bridge to Noryangjin

From the lawn the west sidewalk runs to the [ramp](https://www.openstreetmap.org/way/537813369), the [crossing](https://www.openstreetmap.org/way/538351845) and the [southern sidewalk](https://www.openstreetmap.org/way/946008034) at [Nodeulnaru Park](https://www.openstreetmap.org/way/285364014). A new vertex on an existing chord keeps its geometry while providing a stop at [Nodeul Station Exit 2](https://www.openstreetmap.org/node/3396422899). The [river stairs](https://www.openstreetmap.org/way/630100248) end below street level. The embankment height, transition to grade and levels of the parallel roads are approximations for the scene. The other sidewalk leads to [way 531884543](https://www.openstreetmap.org/way/531884543), a string of five crossing segments at the median islands, and the first part of [way 946008045](https://www.openstreetmap.org/way/946008045).

The [pitch](https://www.openstreetmap.org/way/278144934), the two park buildings and [Yongyangbongjeojeong](https://www.openstreetmap.org/way/1037319493) move out of the simplified scenery. Two authored paths, `naru-lawn` and `naru-field`, pass the [drinking fountain](https://www.openstreetmap.org/node/11179679354) and stay outside those footprints. The close view of the passing drill is a camera position. The walking point remains beside the fence. Both drills use the scene clock and are hidden in the quiet setting. They contribute no exercise to the walking trial.

The National Heritage Service [description](https://www.khs.go.kr/cha/SearchKindOpenapiDt.do?ccbaKdcd=21&ccbaAsno=0000060000000&ccbaCtcd=11) and [exterior photograph](https://www.khs.go.kr/unisearch/images/tangible_cult_prop/1636050.jpg) informed the building's six-by-two bay proportions, roof and doors. The [station entrance photo](https://commons.wikimedia.org/wiki/File:Q60049_Nodeul_A01.jpg) informed the Line 9 wayfinding. On the Ichon side, [Seoul's account of the Sky Suite](https://english.seoul.go.kr/seoul-unveils-sky-suite-a-hotel-with-a-view-on-the-hangang-bridge/) and the [mapped building](https://www.openstreetmap.org/way/1103628060) informed the volume projecting over the walkway by the [lift](https://www.openstreetmap.org/node/8757692583). These are original, illustrative exterior models. No reference photos are bundled. The route does not enter the buildings, descend into the subway, use the lift or follow bicycle-only paths. It does not establish current access, signal timing or safe real-world directions.

## Surface checks

The CPU tests triangulate every mapped ring and compare summed triangle area with the shoelace formula. A second test subtracts the seven vessel footprints in the former waterworks from the island cap and checks the actual packed mesh area. The centreline, two parallel traces 36 cm to either side and both ends of each footway segment are sampled at intervals of at most 38 cm. Each ray finds the highest solid surface within 2.03 m of headroom. The base must be supported 7 to 21 cm above the reference edge, including at the bridge approaches. The tests include both mesh levels and the surrounding city geometry, so furniture, stair treads, railings, road decks and nearby buildings can fail the check. In addition, each solid triangle is clipped against a continuous 72 cm wide corridor on each inclined segment. This catches vertical walls, narrow rails and overhanging branches that the rays could miss, including an old crossing at the west end of the sky bridge. Both checks exclude foliage cards, moving objects and distant scenery. These geometric tests do not establish accessibility or clinical gait accuracy.

The follow view traces the line between the avatar and the lens against nearby surfaces. It can draw closer, look over a low rail or temporarily show the eye view in confined spaces. Small fittings and foliage cards are filtered to limit jitter. A distance-weighted average of the signed turns and inclines controls the camera through stairs and reversals. This changes the view without changing the distance travelled, the walking speed or the physiological model.

The entrance and colonnade are informed by [Seonyudo Park in the Seoul city guide](https://english.seoul.go.kr/seonyudo-park-2/). The fence and bollards sit on the approach beyond the junction with the perimeter path. The photographs are references only. The ivy leaves, gravel, concrete, glazing and pipework are generated locally.

Choose **Colonnade** for the view over the parapet and **Ivy walk** for the lower level. Its route attaches to one vertex of way 38611959. Two flights share a landing and descend a modelled 3.775 m into a gravel court with 35 columns. The branch measures 125.417 m from the colonnade stop or 883.922 m from the Yanghwa start. The stair position, column spacing, paving, geometry of the lower facade and access are interpretations. Use local signs to check public access. The route is excluded from the island loop.

The web view adds synchronous reference shadows, a lower-cost mesh for reflections, and approximate footprints of the lights around each path. Cars, trains, visitors, dawn and night are simulated. The scene uses no published timetable or observations of actual visitors.

[Garden of Time](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/time/noon), [Bamboo walk](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/bamboo/noon) and [Inner garden](https://yj-yu.github.io/human-worldmodel/#world/seonyudo/brick/morning) follow a second branch. Jeon Han's 5 August 2014 photographs for Korea.net show the [lower approach](https://commons.wikimedia.org/wiki/File:Korea_Seonyudo_Summer_20140805_12_%2814839915464%29.jpg), [concrete crossing and drain](https://commons.wikimedia.org/wiki/File:Korea_Seonyudo_Summer_20140805_13_%2814839916134%29.jpg) and [bamboo path](https://commons.wikimedia.org/wiki/File:Korea_Seonyudo_Summer_20140805_20_%2814655637199%29.jpg). The purple border planting draws on [travel oriented's photograph](https://commons.wikimedia.org/wiki/File:Seonyudo_Park.jpg). No photograph is bundled.

The route splits one chord of way [304310854](https://www.openstreetmap.org/way/304310854) at its midpoint. The existing stop retains the same coordinates. The modelled stair descends 3.56 m in two flights and leads to a basket-weave path through the filter cells. The bamboo stop is 48.093 m from the rim and the inner stop is 80.103 m from the rim, or 581.606 m from Yanghwa. The paving plan, 27.34 m bamboo bed, three overhead structures, access and heights are illustrative. The lower walk passes below the beams without creating a graph junction. To fit the camera between the foot of the stair and the lintel, its distance eases down to at most 6.1 m. Tests trace both directions in portrait and landscape.

## Drawing the visible area

Both the full and lower-detail static meshes use ranges of consecutive indices. Each range retains a bounding box in metres, including space for the full sweep of any leaf cards. A camera, a reflected view and each sun map reject ranges independently against their six clip planes. Retained triangles stay in their original order. When WebGL multi-draw is unavailable, the renderer joins nearby ranges to cap individual draw calls. Vehicle and pedestrian instances have separate bounds for each pass. A train can still be visible after its centre leaves the picture.

The CPU scene test independently expands the actual foliage corners and calculates a clip code per vertex. All three vertices of every omitted triangle must fail the same clip inequality. The test also exercises both index offsets, narrow views, multi-draw and individual draw calls.

During development, Chromium with SwiftShader rendered a 991 × 616 CSS-pixel view at 08:00. The camera set comprised the two island overviews, two follow cameras, two first-person cameras and two Yeouido panoramas. Each view supplied one settled frame and five moving frames. Across those 48 frames, including reflections and shadows, the renderer submitted 6,620,089 triangles with range and instance rejection, down from 16,545,270. All 16 PNG comparisons at the same poses were byte-identical. These numbers describe the culling change relative to `2cf3d2c` under that workload. They measure submitted geometry. Frame times depend on the hardware, resolution and shader load.

During **Animate scene only** with a fixed camera, software WebGL can reuse one offscreen RGBA8 and 24-bit depth pair for opaque scenery. The render size is capped at 318,000 pixels in this mode. The next frame still computes the live sky and water, restores samples with depth below the far plane and depth-tests vehicles, people and transparent surfaces. A change of view, light, render size, activity or walker position requires a new background. Walking, dragging, full quality stills, hardware rendering and the animated light show bypass this cache. The render targets are local to the active WebGL context and released with it.

On a software WebGL device, dragging or playing the walk uses a shorter lighting calculation. It samples fewer shadows, reprojects the last reflection at the river surface and restores nearby detail within 45 m of the lens. It draws the coarse mesh and nearby parts of its complement, so an ivy sleeve, a railing or a vine never needs to be submitted twice. Stopping restores the detailed materials and reflections. The CPU tests merge the two streams to reconstruct every original triangle and check the actual ranges selected inside the radius.

## Distances and body state

A sample route from the lawn via the Nodeul perimeter and back measures 1,804.4 m. The walk from the southern bank across Seonyugyo, through the park to its eastern entry and back measures 1,893.5 m. The alternative Yanghwa riverbank circuit measures 2,120.568 m. All three lengths depend on the chosen stops, including access legs. They are simulation distances.

Walks use the same 1.25 m/s model and 75 m per completed minute as the apartment. Any distance left in the current minute carries over. Each complete minute references the outdoor segment in the shared log. The particle model uses the selected boundary setting, which may be a fixed concentration or the available historical Seoul average. There are no live sensors at the parks. Grade, stairs, shade and views do not modify metabolic rates. The projection assumes the current environment settings and excludes travel from home to the park.
