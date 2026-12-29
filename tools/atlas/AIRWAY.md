# Conducting-airway paths and illustrated flow

The five lobes, trachea, two bronchial trees, pulmonary arteries and pulmonary veins belong to the [BodyParts3D 3.0 reconstruction](README.md). BodyParts3D, © The Database Center for Life Science, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We decoded the two shipped surface resolutions, derived interior centerlines, labeled endpoints by lobe containment, deformed those coordinates and added a tracer overlay. All geometry is in the atlas frame. The [recorded forced expirations](../evidence/EXPIRATION.md) were collected from different people. They do not contain airway coordinates.

## Where the lines run

1. [Export](airway_export.cjs) the existing parent and subdivided triangles to a temporary directory. Intersect the paired bronchial surfaces with grid lines in millimetres. Pair even surface crossings to fill the solids at 0.5 mm sampling. A small fixed offset avoids ties at triangle vertices. The solids stand in for conduits. This does not segment the inner wall or determine a lumen radius.
2. [Build a 26-neighbor graph](airway_morphology.py) over occupied points. Estimate clearance to the union of surface vertices and intersections on three axes. Edge cost is step length times the mean inverse squared endpoint clearance, with a floor of 0.4 grid units on the clearance. Select two interior roots near the carina. A multi-source shortest path forest follows the wider part of each segment.
3. Visit potential endpoints by decreasing physical path length. Suppress covered neighborhoods and short terminal fragments. Smooth paths, preserve branch junctions and subsample at about 2.2 mm. This generates 91 display ends across the two trees. The count depends on the atlas and pruning rules. It does not count all anatomical branches.
4. [Shorten two terminal paths](airway_validation.py) by five nodes in total so that both resolutions agree on a unique containing lobe. There are 21 right upper, 8 right middle, 22 right lower, 20 left upper and 20 left lower display ends. Form a tracheal line from centers of transverse sections up to just below the superior cavity. The carinal junction is placed at a shared connection between the closed surfaces.
5. Verify the final quantized paths after serialization. For each resolution, parity rays place all 40,200 samples inside the tracheal or bronchial solid. Independently check transverse intersections of all 2,009 line segments against both triangle sets. Each tree enters its main bronchus before leaving the trachea. The first connector design left a 0.02 mm gap in the coarse geometry despite passing the point check. The [new checks](airway_check.json) require positive overlap at both connectors. These are checks on the numerical representation. The 0.01 mm storage step and computed overlaps do not establish anatomical precision.

## What a moving point means

The independent variable of the animation is expired volume. The first second of volume increments and the forecast of the subsequent five seconds define a piecewise linear cumulative trace. Its slope gives a bin-average expiratory flow in L/s. Negative input increments can reverse motion. Each 3D frame is deterministic given the volume, so pausing and seeking leave the same markers in the same locations.

- The neutral [lung deformation](../../src/human_worldmodel/studio3d/assets/hwm_lung_model.js) supplies five geometric expansion shares. Divide each share evenly among the displayed tips in that lobe and sum upstream. This conserves the assumed fractions at each junction. There is no measured regional distribution in the source records.
- Each [tree edge](../../src/human_worldmodel/studio3d/assets/hwm_airway_routes.js) uses a frustum of length d and illustrative end radii a and b in mm. Assign πd(a²+ab+b²) / (3 × 10⁶) litres divided by the edge's flow fraction as a travel coordinate. The tracheal radius uses a fixed 6 mm display value. Other radii are clearance proxies.
- Space successive markers 0.00042 L apart on this display coordinate and assign their routes by a deterministic weighted sequence. Advance the coordinate at 1/50 of the cumulative expired volume. Scaling slows the moving cue. No individual dot represents a measured parcel of gas. The projected glow can be wider than a small branch and remains visible through tissue. The centerline check applies to the 3D coordinates.
- The illustration normalizes cumulative volume by the larger six-second total of the two displayed trials. It drives a geometric excursion of up to 2,100 mL on the template, clipped at its endpoints. This preserves relative motion while the chart and downloads retain actual model units. The scene is neither a computational fluid dynamics solution nor a measure of lung capacity.

## Small branches inside each lobe

**Fine model** adds hypothetical airways. It starts at 264 points on the reference paths, including all 91 display ends. The [volume-filling generator](airway_distal.py) places targets on a reproducible jittered 7.45 mm lattice inside both resolutions of each lobe. It favors nearby airways pointing toward the targets. It then splits transverse target clouds along a principal axis, advances toward their centers and recursively repeats. A short fan at a fissure can preserve a connection when the initial straight extension leaves the lobe. The code prunes failed paths and checks the serialized coordinates again. For drawing, a distal display radius is 0.225 mm times the cube root of the number of descendant tips. At the proximal end of a fine segment its display radius is limited to 1.5 times the distal radius. Branch timing uses the same assumed lobar shares divided across the new tips.

| Lobe | Attachment points | New segments | New tips | Centerline boundary crossings |
| --- | ---: | ---: | ---: | ---: |
| Right upper | 47 | 2,504 | 1,219 | 0 |
| Right middle | 23 | 910 | 440 | 0 |
| Right lower | 58 | 1,974 | 968 | 0 |
| Left upper | 59 | 2,288 | 1,121 | 0 |
| Left lower | 77 | 2,484 | 1,218 | 0 |

The [geometric checks](airway_distal_check.json) test containment and intersections of the line segments with the two reference lobe surfaces, and forward angles relative to the parent. The counts apply to the reference position. They say nothing about wall clearance, branch-to-branch or vascular collisions, airflow resistance or real terminal counts. Toggle **Fine model** off to return to the 91 display ends. The thin colored segments and the original bronchial surface have different origins.

The following published abstracts informed the choice and the limits of the illustration. Our rule set and the resulting counts are specific to this viewer.

- [Kitaoka, Takaki & Suki, 1999](https://doi.org/10.1152/jappl.1999.87.6.2207) describe 3D branching in terms of the volume supplied.
- [Tawhai et al., 2004](https://doi.org/10.1152/japplphysiol.00520.2004) extend observed conducting-airway geometry with a volume-filling method.
- [Abadi et al., 2018](https://doi.org/10.1109/tmi.2017.2769640) address airways and arterial and venous structures together. Their results do not establish vascular clearance for this overlay.

## Looking inside the reference branches

The interior viewer turns the **outside** of two closed atlas parts into a navigable cavity. Both surfaces, the centerlines and the [added connector](airway_joint.json) are derivatives of BodyParts3D 3.0, © The Database Center for Life Science, CC BY 4.0. Atlas caps remain at the ends of the illustrated branches. The pink finish, small surface markings, specular reflections and illumination are procedural. They convey depth and have no diagnostic interpretation. NHANES supplies no patient mesh, endoscopic imagery, flow field or local tissue properties.

### Geometry and movement

- The [connector builder](airway_passage.py) removes small disconnected specks and inserts two convex bridges at the overlapping caps of the trachea and main bronchi. The meshes otherwise meet at narrow slits and pinholes. Only changed triangles and new coordinates are packaged. The junction view identifies replacement faces in cyan and fades across the adjacent faces. The outside view retains the originals.
- The rebuild checks one connected component, positive triangle areas, opposite half-edges and Euler characteristic two after serialization. There are 53,096 triangles at the base resolution and 208,034 at the subdivided resolution. The audit also checks every reference segment for intersections and 20,100 positions for containment on each mesh. These are geometric tests in the reference frame. They do not establish clinical patency or absence of self-intersections.
- Each centerline segment is covered by ten equal balls centered on consecutive subinterval midpoints. Distance to a triangle is 1-Lipschitz. Subtracting the cover radius from the smallest point-to-triangle distance at a midpoint gives a lower bound for that interval. The search starts at a truncated nearest-vertex distance and excludes triangles by their bounding spheres. The minimum bound across the 2,009 segments was 0.590 and 0.601 mm respectively. These are computational margins in the proxy.
- Take the smaller bound on every incident edge in both meshes, truncate at 6.375 mm and round down to a multiple of 0.025 mm. This gives one safe reference radius for each of 2,010 points. The interior tracer centers use at most 72% of those radii. Both endpoints of every interpolated offset obey the same edge bound. The marker positions use the 91-tip route clock above. Their apparent sizes and the trail length are illustrative. Depth testing hides marks behind walls.
- The eye follows straight segments. The viewing frame uses parallel transport along smoothed tangents, which avoids changing the eye position when looking around a bend. Route distance is arc length on the **rest** polyline. The 10,160 added fine segments have no corresponding triangle wall and cannot carry an interior camera.
- During a glide, each segment has an optical turning rate derived from the angle between its endpoints’ normalized tangents. The speed envelope takes the stricter of that limit and the width-dependent speed, then propagates a 26 mm/s² acceleration and braking allowance in both directions. These are camera controls. A 24 Hz check across all paths at the maximum display excursion tests for turns below 45 degrees/s between consecutive frames with a fixed forward gaze. Explicit selections and changes of view are separate.
- The optical frame follows the same free deformation as the exterior. Distance bands use the Euclidean distance from the current eye along each ray. The interval is 5 mm on the moving model. An anchored surface point reuses its barycentric motion across the breath, including at the vertical anchor plane. The straight span of two points can cross air or tissue. None of these distances estimates a person's airway caliber, tissue thickness or pathology.

### Reproducing the checks

Use the environment for the route generator below with `manifold3d==3.2.1` added to rebuild the connector. The application requires no Python geometry packages. The standalone renderer check uses Playwright and Chromium with SwiftShader.

```sh
python -m tools.atlas.airway_passage --check
python -m pytest -q tests/test_airway_interior.py
python -m tools.atlas.airway_compare
```

The [JavaScript test](../../tests/airway_interior.cjs) independently decodes both surfaces, checks camera and tracer geometry and compares the CPU depth buffer with rays intersecting individual triangles. The [browser comparison](airway_compare.py) exercises three materials, both resolutions, camera turns, expiration and the tracer overlay. It reports the per-channel mean absolute difference in 8-bit units and counts pixels with any difference above 16. Silhouettes and narrow seams can differ at rasterization boundaries. Its fail thresholds are engineering checks. The optional `--output DIRECTORY` writes 16 WebGL2 views.

## Regenerating the route and distal layers

Python 3.12, NumPy, SciPy and Node are sufficient. The builder does not download any clinical material. Use the same SciPy release when reproducing shortest-path ties. The checked asset used SciPy 1.18.1. Runtime drawing uses JavaScript. The [offline predictor](../evidence/expiration_predict.py) requires only the Python standard library.

```sh
python -m tools.atlas.airway_routes --check
python -m tools.atlas.airway_distal --check
python -m tools.evidence.expiration_browser "$HWM_SPX" --check
python -m pytest -q tests/test_expiration.py tests/test_expiration_browser.py
node tests/airway_routes.cjs
```

The packaged learning material is a set of centered standardized moment matrices, target offsets and mean profiles. Seven disjoint training groups contain 129 to 770 people each. Group selection uses the preceding early total, in half-litre bins between 2 and 4.5 L with open tails. A profile includes the previous mean trace and the next early mean only. No second-effort outcome is part of a browser input. The warning bands are weighted marginal first and 99th percentiles in the 3,527 development pairs. They describe individual coordinates separately. Absence of a warning does not validate a joint combination or an individual forecast.

The browser and standard-library predictor solve the regularized normal equations by Cholesky factorization. The [test](../../tests/test_expiration_browser.py) independently reconstructs both symmetric systems and compares with NumPy at all six regularization values. The holdout estimates remain those from the frozen analysis. Editing curves or retraining from aggregate moments does not re-evaluate edited settings on NHANES.
