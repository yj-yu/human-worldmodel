# A confocal volume of a human pancreatic islet

[Campbell-Thompson M, Butterworth E, Carty K, Nasif L and Peñaloza J. Human islet microvasculature analysis. SPARC dataset 43, version 5, 2021.](https://doi.org/10.26275/fcrd-lbid) [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The source credits MBF Bioscience for conversion to OME-TIFF and segmentation. This project selects the single field with deposited XML tracing, reduces spatial resolution, windows fluorescence, interpolates between contours and assigns new display colors. These changes are ours. No endorsement by the contributors is implied.

This is one fixed human tissue field. It contains **no insulin stain**. The glucagon signal does not measure plasma glucose or circulating glucagon. The image and the blood assays come from independent archives. Model predictions cannot change this specimen. There are no measured flow directions, secretion rates, per-person anatomy, intervention responses or repeat images in this display.

## Coordinates and signal

The uncompressed 16-bit image uses XYCZT axes, 1,024 × 1,024 pixels, three channels, 68 planes and a single time. Lateral pitch is 0.415133 µm and axial spacing is 1 µm. All three channels and all planes are retained. On each lateral axis use 2-pixel bins between native edges 224 and 768 and 4-pixel bins elsewhere. Average disjoint rectangles in each plane, giving 392 × 392 × 68 voxels. Pitch is 0.830266 µm over the islet and 1.660532 µm in each outer band. The sampler maps physical coordinates into this nonuniform grid. All contours fall inside the finer area. The full field spans 425.096192 × 425.096192 × 68 µm at its outer boundaries. OME channel names determine the order. We selected floors for visual separation in this field, based on the marginal brightness distributions. They are unsuitable for stain quantification or cell counts.

| Signal | Display floor | Nonzero display voxels |
|---|---:|---:|
| Collagen IV | 4,000 | 1,151,397 |
| Glucagon | 5,000 | 136,131 |
| Smooth muscle actin | 3,800 | 184,799 |

For channel floor b and mean intensity x the display byte is `round(255 × sqrt(max(x−b,0)/(65535−b)))`. Below-floor information is lost. Sparse channels use runs of one to 128 zeros or literal bytes. The fourth grid is the interpolated annotation. Its bytes are differenced across each row before packing. Each decoded channel carries an SHA-256 check. The browser expands the volume only on demand.

The MBF coordinate origin is (109.048676, −32.282173, 0) µm. Reverse Y and Z, subtract the corresponding origin before reversal and add half a native voxel along each axis to express positions relative to the field edge. At the 3,765 trace vertices, trilinear readings in the original collagen IV channel averaged 19,895.2 digital units. Offsetting by −6 or +6 planes gave 4,669.9 and 5,244.1. This is a registration sanity check. Tracing and intensity come from the same field and are not independent evidence.

## Annotations

The 20 closed contours span 11 annotated planes at four-plane intervals, from index 3 to 43. Fill the polygons on each plane, then interpolate the signed in-plane distance to the outlines. The mask is empty outside those planes. It is a guide to a region of interest. Some annotated vessels lie beyond it. A soft display edge preserves the interpolated boundary.

We retain all 285 collagen IV trace polylines from XML. Tube coverage interpolates the local diameter along each line segment with a 1.25 µm display margin. Collagen IV also labels other basement membranes. Neither the fluorescence nor this visualization identifies a vessel lumen with certainty. The 19 groups and their XML edge order supply no hemodynamics.

The accompanying workbook lists **284** lengths. They agree with the first 284 XML lengths to within 0.006 µm each. Both include a zero-length entry. The last XML edge, about 11.053 µm, has no corresponding row. The XML total is 9,751.54 µm, compared with 9,740.53 in the sheet. Rounding also contributes. The renderer uses all positive-length XML segments, including the extra edge. Coordinates and diameters are stored in hundredths of a micrometre with a 1 µm bias on position to preserve a slightly outlying sample. The packed traces reconstruct the same total length.

## Rendering

WebGL 2 casts rays through two 3D textures. Fluorescence mode accumulates attenuated signal. Surface mode adds shading on entering a display isosurface. The display value is the maximum of the four normalized channel bytes after weighting by 1, 1.63, 1.31 and 0.67 respectively. The fourth signal here is rasterized coverage of the XML tracings. The selected 0.285 threshold, gradients, lighting, opacity, glow and color mixing serve visual contrast. An apparent surface is a brightness threshold, not a measured cell boundary. Hardware without the required texture size uses additive projection with the same channel values, focus, masks, clipping planes and physical voxel areas. The fallback does not simulate lit surfaces.

A selected point is the strongest enabled display byte along a sampled ray, using nearest voxel centers. Overlaps can therefore select a deeper plane than the visible front surface. Coordinates are relative to the upper left front corner in µm. The scale bar follows the orthographic camera. The optional thin section selects three consecutive optical planes, two at the stack limits.

## Displayed area by optical plane

[Inspect the stack](https://yj-yu.github.io/human-worldmodel/#world/islet-depth). For each optical plane and stain, sum the physical areas of all bins whose **packed display byte** is nonzero and divide by the entire field area. A central bin covers four native pixels. A bin at the outer corner covers sixteen. Summing native pixel counts gives the same fraction as summing areas in square micrometres, verified independently for every plane and stain in [the asset tests](../../tests/test_islet_assets.py).

The percentage uses the single plane marked by the cursor. The 3D viewport includes its immediate neighbours, clipped at the two stack boundaries. On plane 33 (one-based) the coverage is 14.47% collagen IV, 1.64% glucagon and 3.11% smooth muscle actin. Each sparkline spans all 68 planes and is normalized to its own peak. The denominator includes the entire field, even when zoomed or when the outline is highlighted. Subject, assay and acquisition are independent of [the blood-marker experiment](../evidence/BLOOD_RESPONSE.md).

The display floor, within-bin averaging, optical attenuation, depth and label overlap all affect coverage. This summary cannot estimate a cell fraction or a secretion rate. The last planes have little central signal. The section control initially fits the perimeter and shows fluorescence there as well.

## Linked orthogonal sections

[Open the linked probe](https://yj-yu.github.io/human-worldmodel/#world/islet-sections). The front XY, right ZY and bottom XZ panels each show a single grid slice at the same physical scale. The 3D locator beside them is a separate full-depth projection. Each orthogonal view maps its physical coordinates back to a bin, respecting the pitch transition at both edges of the central field. The center of the selected bin determines the shared crosshair and the export. A drag changes two coordinates and leaves the third fixed. Independent zoom and gain controls change only the section display.

With the default 24th optical plane, the initial probe is at (198.848707, 191.376313, 23.5) µm. Its displayed stain values are 98, 128 and 41 before gain or visibility. Violet diamonds indicate a projection of the nearest point on an annotated centerline. The amber rings show the optional ruler anchor. Either can lie beyond a displayed slice. The orthogonal viewer reports the Euclidean distance in **three dimensions**. A projected line alone is insufficient to measure it.

For each pair of consecutive, distinct vertices a and b, take the dot product of p − a and b − a, divide by the squared segment length and clip the result t to [0, 1]. Minimize the distance from p to a + t(b − a) across 3,450 positive-length segments. The default nearest point lies 4.755 µm away on trace 232, segment 3. IDs are one-based in XML order, with segment numbers counting consecutive pairs including repeated vertices. These are distances to the **annotations**. The closest vessel wall, blood flow or completeness of the tracing cannot be inferred.

The CSV includes the source DOI, optional anchor and current point, bin widths, one-based optical plane, displayed stain bytes, trace and segment indices, fraction along the chosen segment, nearest xyz and the two 3D distances. Spatial units are µm. Decimal places preserve coordinates for reconstruction. They express no claim about localization uncertainty. Changing exposure, visible layers or camera leaves the readings unchanged.

[The source check](check_islet_sections.py) samples the default point, two opposite corners and 509 reproducible random sites. It reconstructs each stain value from the exact native rectangle and calculates distances on unrounded XML segments using unit vectors. The binned display bytes matched at all 512 sites. Maximum absolute distance discrepancy was 0.004735 µm, within the coordinate encoding bound of 0.005 × √3 µm. This checks the transformation of the same field, without testing the accuracy of the tracing itself.

## Optional full sampling grid

The **Fine · 1,024** button fetches one same-origin [display pack](https://yj-yu.github.io/human-worldmodel/assets/islet-5ca8c40541ca3638.pack) on the hosted demo. Local HTML exports open [the matching file](islet_native.pack) from disk. No upload occurs. It is independent of the general atlas and the language model. The compressed pack adds 10,167,821 bytes only on request. Its SHA-256 is checked before decompression. The base volume and planes keep working on a cancelled or failed transfer.

Each of the three stains has 1,024 × 1,024 × 68 samples. XY spacing is 0.415133 µm. Z spacing is 1 µm. The same per-stain display function is evaluated directly at the **original** XY sites without averaging neighbouring pixels. This is still an 8-bit, windowed representation. The 16-bit acquisition is available from the original SPARC deposit. Neither this increase in sampling density nor the section zoom improves the microscope's optical resolution. The overview, vessel coverage and section coverage chart retain their original binned grids.

The probe snaps to the center of the new bin containing its previous position. When a tile boundary is exact, choose the positive axis side. The reference anchor keeps its original physical coordinates. The CSV records the grid per row as `binned` or `native`. A change of the grid alone can therefore produce a small nonzero ruler reading. The nearest-centerline projection always uses the same XML segments.

[Pack generator](build_islet_native.py) · [Metadata and checksums](../../src/human_worldmodel/studio3d/assets/hwm_islet_native_meta.js) · [Decoder](../../src/human_worldmodel/studio3d/assets/hwm_islet_native.js)

The payload is gzip compressed. Each channel has 2,228,224 little-endian occupancy words in Z, tile Y, tile X order. Each bit of a word indicates a nonzero display sample in an 8 × 4 tile, row-major from the least significant bit. After each channel's masks come the occupied bytes in the same order. Native display counts are 7,460,448 for collagen IV, 979,363 for glucagon and 1,081,614 for actin. A small prefix index adds relative offsets in groups of 1,024 words. The uncompressed payload and index together occupy about 47.4 MiB, excluding the base field, rendering and transient buffers.

The packaged-data tests independently rebuild every channel in flat ZYX order using the JavaScript reader and compare its digest to the one computed directly from the windowed OME array. The source check compares decompressed pack bytes so that changes of gzip implementation do not masquerade as image changes.

## A native-spacing 3D window

After loading **Fine · 1,024**, select **Local 3D**. The renderer extracts one 256 × 256 × 68 voxel box at the probe. Its dimensions are 106.274048 × 106.274048 × 68 µm. The box shifts inward at the edges to remain entirely within the field. The first native column or row is the corresponding probe index minus 128, clipped to [0, 768]. The wire frame describes the crop boundary. Straight cut faces are not anatomical surfaces. With a thin slab or peel active, the amber rectangle marks the center of the reference plane.

Three native display channels enter the local 3D texture. The islet mask and tube coverage keep the values of the binned annotation that contains each native pixel center. Enlarging them adds no new traced vessels. Global positions, axial indices and ruler distances stay in the original coordinate frame. Returning to orthogonal sections restores the last point, including changes in optical depth. Leaving the crop releases the local textures.

The WebGL pass uses 0.36 µm steps or smaller when settled. In surface mode it samples along the surface normal and toward a rotatable light to approximate contact shadows at the threshold. These effects convey depth. They change neither stain measurements nor which voxel maximizes the selection ray. Software rendering uses a weighted forward projection with the same crop and coordinate system. The rotation, signal, region and slab controls work in either renderer.

## Reproduction

Install [the build requirements](requirements.txt). The optional source download uses the [versioned public manifest](https://api.pennsieve.io/discover/datasets/43/versions/5/metadata) and pinned file digests. Use an external folder with at least 1 GB of free space. Only the verified OME-TIFF, XML and workbook are needed. Raw images and tables stay outside the checkout. The derived grid and traces are under the source attribution above.

```sh
field=$(mktemp -d)
python tools/atlas/build_islet.py "$field" --download --check
python tools/atlas/build_islet_native.py "$field" --check
python tools/atlas/check_islet_sections.py "$field"  # also needs Node.js
python -m pytest -q tests/test_islet_assets.py
```

Omit `--download` to work entirely from the cached sources. Omit `--check` to write the generated asset. The ordinary studio build and packaged-data tests require no raw sources.
