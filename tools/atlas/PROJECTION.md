# Transmission through a breathing, beating reference body

[Open the study](https://yj-yu.github.io/human-worldmodel/#world/projection) · [한국어 사용법](../../docs/121-projection.md) · [Reference anatomy](README.md) · [Thorax](../../docs/74-chest.md) · [Urinary model](../evidence/WATER.md)

An orthographic detector integrates material lengths through the same posed surface buffers used by the whole-body section tool. The two views share a camera and a sampled line. The user can orbit, probe either projection, drag within the linked cross section, compare phases, or move through a simulated day. All computation runs on the local device. Images, detector profiles and probe records contain synthetic values.

## What is measured

A detector pixel represents its centre ray. For the selected energy, the material lookup gives a mass attenuation coefficient in cm²/g. Multiply by the stated reference density in g/cm³, then divide by ten to obtain μ in mm⁻¹. With material lengths ℓ in mm, the primary fraction is

```text
τ = Σ μ_k ℓ_k
T = exp(−τ)
water equivalent length = τ / μ_water
```

The total occupied length excludes gaps between limbs. A ray through empty space has T = 1. An unbalanced surface crossing invalidates the ray, removes its intervals and leaves measurement fields blank. The counter includes invalid rays in both images. These conditions have different meanings.

The energy selector reads exactly five tabulated energies, 40, 50, 60, 80 and 100 keV. The model deliberately omits spectra, beam geometry beyond parallel rays, in-scatter, noise, detector response, dose and attenuation by material outside the body. A local contrast curve and multiscale detail enhancement affect the display. Organ colours encode component lengths. The change view displays Δτ = τ(current) − τ(reference), with orange for positive values and blue for negative values. A negative Δτ increases primary transmission. Computed values and exported lengths are independent of display gain and sharpening.

## Material data and assumptions

[Seltzer, NIST SRD 126](https://doi.org/10.18434/t4d01f), based on the [Hubbell and Seltzer tables](https://physics.nist.gov/PhysRefData/XrayMassCoef/cover.html), provides [densities in Table 2](https://physics.nist.gov/PhysRefData/XrayMassCoef/tab2.html) and the following Table 4 values. The July 2004 tables give separate columns for mass attenuation and mass energy absorption. Only the former is used here.

| Reference material | Density, g/cm³ | μ/ρ at 60 keV, cm²/g | Use |
| --- | ---: | ---: | --- |
| [Soft tissue, ICRU-44](https://physics.nist.gov/PhysRefData/XrayMassCoef/ComTab/tissue.html) | 1.06 | 0.2048 | Background, myocardium, kidneys and the soft fraction of bone paths |
| [Cortical bone, ICRU-44](https://physics.nist.gov/PhysRefData/XrayMassCoef/ComTab/bone.html) | 1.92 | 0.3148 | Cortical fraction of bones and teeth |
| [Lung tissue, ICRU-44](https://physics.nist.gov/PhysRefData/XrayMassCoef/ComTab/lung.html) | 1.05 | 0.2053 | Tissue fraction of the five lobes |
| [Air, dry, near sea level](https://physics.nist.gov/PhysRefData/XrayMassCoef/ComTab/air.html) | 0.001205 | 0.1875 | Trachea, bronchi and gas in the lobes |
| [Liquid water](https://physics.nist.gov/PhysRefData/XrayMassCoef/ComTab/water.html) | 1 | 0.2059 | Bladder fluid and water-equivalent scale |

The default 45% cortical fraction and 70% end-expiratory air fraction are adjustable assumptions. The nominal lobe volume at end expiration is 1,386.44 mL in this template. For reference volume V₀, reference air fraction f₀ and added volume ΔV, gas occupies the fraction (f₀ V₀ + ΔV) / (V₀ + ΔV). This preserves the assumed tissue volume in the five unclipped lobe surfaces. The constraint precedes overlaps with ribs, airways and other materials. Whole-body gas exchange and chest-wall compliance cannot be inferred from this calculation. The chest transform displays at most 2,500 mL of added volume.

Bladder fluid uses the inner shape derived from the registered urinary surface. The outer organ geometry has a 40 mL display floor. Below that limit, the inner radius scales by the cube root of the fluid volume divided by 40 mL. Zero volume removes every fluid triangle. The display cap is 550 mL. The readout and export distinguish simulated and displayed volumes. Where water disappears, the simplified envelope assigns the remaining path to background soft tissue. This can increase attenuation slightly. The surrounding organs do not solve a contact or displacement problem.

The urine glucose mass comes from the time-integrated renal model, independent of image brightness. Concentration in mg/dL equals 100 times the accumulated mass in mg divided by liquid volume in mL. The numerical % w/v value equals mg/dL divided by 1,000. Empty fluid has undefined concentration. Changes in sugar concentration do not alter μ. The day model, meal composition and phase controls have their own uncertainties. No clinical or individual-level performance has been established.

## Mesh provenance and algorithm

The whole-body decoder yields 2,145 parts in the registered reference frame. Of these, 353 material spans enter this calculation. They comprise skin and the external ear component, five lobes, eight heart wall and papillary components, two kidneys, one fluid surface, 101 tracheobronchial components and 234 bone and tooth components. Cartilage, tendons and discs stay in the background material. The packed model with positive fluid volume contains 239,062 triangles. See [anatomy provenance and modifications](README.md). BodyParts3D © The Database Center for Life Science, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The study separates, caps, deforms and projects these surfaces.

The registered skin FJ2810 is a 115,718-triangle shell. Direct integration measures the thin layer. To obtain the body envelope, `projection_skin.py` constructs the face-adjacency graph with undirected capacities equal to shared edge length rounded to 0.01 mm. In the reference frame in mm, seeds have face centroids with 980 < y < 1390, |x| < 98, |z| > 68 and normalized face normals with |nᶻ| > 0.7. The sign of nᶻ z distinguishes interior from exterior in these seed areas. Each terminal link has capacity 1,000,000. The minimum cut of 128.32 mm in these rounded units separates two directed eyelid margins with 32 and 35 edges.

At runtime a flood from face zero stops at the 67 frozen half-edges. It selects 62,171 exterior triangles. Two reversed centroid fans add 67 faces. This approximation closes the eyes for occupancy. It cannot reproduce fine eyelid anatomy. The exterior and external ear component can overlap. Their union is counted once.

- The shared body ray implementation supplies the first pose. The compact representation retains the same two thoracic offsets per moving vertex and calls the same heart transform after float32 rounding. An empty bladder has its own topology. The two most recent states can be reused without rewriting live body vertices.
- The orthographic raster uses double-precision projected coordinates, integer pixel centres in a half-pixel-shifted frame, and half-open edges. It sorts depth crossings within each pixel and maintains a signed winding count per material. Winding is nonzero inside. The near side faces the observer. Off-body gaps are skipped.
- Only intervals inside the outer envelope count. From highest to lowest priority, an overlap belongs to bone or teeth, airway, fluid, kidney, myocardium, lobe or other soft tissue. The displayed cross section retains the ordered boundaries along the detector row. A tilted view yields an oblique section. The 3D anchor survives orbit until it leaves the field of view. The detector origin shifts by at most half a pixel in each direction to align a pixel centre with the anchor. This keeps the measurement on the same anatomical line when changing layouts or resizing the viewport.
- Two panels share one ray calculation. During manipulation a reduced raster previews the camera. Settling recomputes a full frame. Selection, settings changes and export use a generation token so an old worker result cannot publish measurements for a newer pose. A local in-page implementation uses the same numerical routines when workers are unavailable.
- CSV rows correspond to every detector column on the selected line. `primary_fraction` ranges from zero to one. Rendered percentages multiply it by 100. The matched and change views add the full reference profile. A matched comparison renders the reference at its own phase and attenuation coefficients in the same camera. The movable divider clips two fully computed planes and does not change the ray or its numerical measurements. JSON includes the camera transform, pixel spacing via pixels per metre, material coefficients, absolute sampled point and ordered intervals. The coordinates describe a synthetic model, without a patient frame of reference. PNG reports draw the selected or clipped image and the linked cross section with current and reference readouts. Text and marks are rendered independently of the displayed panel size.

## Reproduction

From the repository root, with the project environment active and Node.js installed, run the following commands. Only the last command requests data from the network. The skin recovery step additionally uses NumPy and SciPy. It reads atlas geometry directly from the shipped decoder. The browser needs neither package.

```sh
python -m pytest -q tests/test_projection.py
node tests/projection_body.cjs --audit > /tmp/hwm-projection.json
python -m pytest -q tests/test_pages_demo.py -k 'projection_uses_one_pose'
python tools/atlas/projection_skin.py
python tools/atlas/projection_nist.py /tmp/hwm-nist --download
```

The NIST verifier pins six SHA-256 digests and checks five densities and all 25 mass attenuation coefficients. Re-run without `--download` to read an existing copy. Review source changes before changing any digest. The demo embeds only the small numerical table.

The synthetic tests include 10 cm of water, shared triangle edges, disconnected slabs, a reverse-wound cavity, an open shell, overlapping materials, 100 crossing pairs and oblique cubes with analytic centre lengths. They also compare the worker and local image planes. Eight additional poses compare the packed vertex, face and label buffers byte for byte with a full refit of the reference layers.

## Numerical checks on the reference mesh

The audit uses the default profile in `tests/projection_body.cjs`, a 164 mL pre-void bladder, heart phase 0.115, end expiration and a 500 mL breath. These are numerical consistency checks on a known mesh. There are no paired clinical observations in this experiment.

| Raster size | Centre spacing | Range of fluid volumes from projected lengths | Occupied volume range |
| --- | ---: | ---: | ---: |
| 384 × 864 | 2.118 mm | 163.983–164.067 mL | 69,793.21–69,793.52 mL |
| 768 × 1,728 | 1.059 mm | 163.959–163.980 mL | 69,792.22–69,792.85 mL |
| 1,280 × 2,880 | 0.635 mm | 164.004–164.008 mL | 69,792.59–69,793.09 mL |

All four rotations (0, 0.818, π/2 and π radians) used each spacing. Summing each ray length times pixel area recovers volume. All 12 rasters had zero unpaired rays. The signed tetrahedral fluid volume was 164.0000003 mL. The sum of separate envelope and ear volumes was 69,802.47 mL before union. Inflating the five lobes from expiration to the peak increased their combined volume by 500 mL within 0.002 mL.

At eight landmarks and two orientations per landmark, a separate exhaustive Möller–Trumbore implementation intersected the full triangle set. The maximum absolute error against the scanline method for any of the seven material lengths was 0.00000832 mm. Both routines share the same registered source surfaces and overlap rule. This test bounds implementation disagreement at those samples only. It cannot establish anatomical accuracy, diagnostic performance or urine glucose validity.
