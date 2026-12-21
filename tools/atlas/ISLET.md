# A confocal volume of a human pancreatic islet

[Campbell-Thompson M, Butterworth E, Carty K, Nasif L and Peñaloza J. Human islet microvasculature analysis. SPARC dataset 43, version 5, 2021.](https://doi.org/10.26275/fcrd-lbid) [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The source credits MBF Bioscience for conversion to OME-TIFF and segmentation. This project selects the single field with deposited XML tracing, reduces spatial resolution, windows fluorescence, interpolates between contours and assigns new display colors. These changes are ours. No endorsement by the contributors is implied.

This is one fixed human tissue field. It contains **no insulin stain**. The glucagon signal does not measure plasma glucose or circulating glucagon. The image and the blood assays come from independent archives. Model predictions cannot change this specimen. There are no measured flow directions, secretion rates, per-person anatomy, intervention responses or repeat images in this display.

## Coordinates and signal

The uncompressed 16-bit image uses XYCZT axes, 1,024 × 1,024 pixels, three channels, 68 planes and a single time. Lateral pitch is 0.415133 µm and axial spacing is 1 µm. All three channels and all planes are retained. Average disjoint 4 × 4 blocks in each plane before display, giving 256 × 256 × 68 voxels with pitch 1.660532 × 1.660532 × 1 µm. OME channel names determine the order. We selected floors for visual separation in this field, based on the marginal brightness distributions. They are unsuitable for stain quantification or cell counts.

| Signal | Display floor | Nonzero display voxels |
|---|---:|---:|
| Collagen IV | 4,000 | 479,531 |
| Glucagon | 5,000 | 38,480 |
| Smooth muscle actin | 3,800 | 65,634 |

For channel floor b and mean intensity x the display byte is `round(255 × sqrt(max(x−b,0)/(65535−b)))`. Below-floor information is lost. Sparse channels use runs of one to 128 zeros or literal bytes. The fourth grid is the interpolated annotation. Each decoded channel carries an SHA-256 check. The browser expands the volume only on demand.

The MBF coordinate origin is (109.048676, −32.282173, 0) µm. Reverse Y and Z, subtract the corresponding origin before reversal and add half a native voxel along each axis to express positions relative to the field edge. At the 3,765 trace vertices, trilinear readings in the original collagen IV channel averaged 19,895.2 digital units. Offsetting by −6 or +6 planes gave 4,669.9 and 5,244.1. This is a registration sanity check. Tracing and intensity come from the same field and are not independent evidence.

## Annotations

The 20 closed contours span 11 annotated planes at four-plane intervals, from index 3 to 43. Fill the polygons on each plane, then interpolate the signed in-plane distance to the outlines. The mask is empty outside those planes. It is a guide to a region of interest. Some annotated vessels lie beyond it. A soft display edge preserves the interpolated boundary.

We retain all 285 collagen IV trace polylines from XML. Tube coverage interpolates the local diameter along each line segment with a 1.25 µm display margin. Collagen IV also labels other basement membranes. Neither the fluorescence nor this visualization identifies a vessel lumen with certainty. The 19 groups and their XML edge order supply no hemodynamics.

The accompanying workbook lists **284** lengths. They agree with the first 284 XML lengths to within 0.006 µm each. Both include a zero-length entry. The last XML edge, about 11.053 µm, has no corresponding row. The XML total is 9,751.54 µm, compared with 9,740.53 in the sheet. Rounding also contributes. The renderer uses all positive-length XML segments, including the extra edge. Coordinates and diameters are stored in hundredths of a micrometre with a 1 µm bias on position to preserve a slightly outlying sample. The packed traces reconstruct the same total length.

## Reproduction

Install [the build requirements](requirements.txt). The optional source download uses the [versioned public manifest](https://api.pennsieve.io/discover/datasets/43/versions/5/metadata) and pinned file digests. Use an external folder with at least 1 GB of free space. Only the verified OME-TIFF, XML and workbook are needed. Raw images and tables stay outside the checkout. The derived grid and traces are under the source attribution above.

```sh
field=$(mktemp -d)
python tools/atlas/build_islet.py "$field" --download --check
python -m pytest -q tests/test_islet_assets.py
```

Omit `--download` to work entirely from the cached sources. Omit `--check` to write the generated asset. The ordinary studio build and packaged-data tests require no raw sources.
