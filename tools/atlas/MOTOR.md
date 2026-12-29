# Movement maps and cross-study transfer

For the related time-series analysis, see [Movement cues, regional BOLD and held-out visits](MOTOR_TIME.md).

## What these maps measure

The [IBC first release](https://doi.org/10.1038/sdata.2018.105) provides processed statistical maps for 12 participants. Its [NeuroVault collection 2138](https://neurovault.org/collections/2138/) is marked CC0. Use only the 60 fixed-effects Z maps for the left hand, right hand, left foot, right foot and tongue **minus the average of those five conditions**. See the [contrast matrix](https://github.com/individual-brain-charting/public_analysis_code/blob/2d9a6852bc7e3b164adef28b02b4d38d386c53ac/ibc_data/contrasts/HcpMotor.csv). We use the independently acquired IBC experiment. No WU-Minn HCP image is used.

A high Z describes evidence for a relative experimental contrast in one participant. The displayed value is the median across people at that position. It is neither a group-test Z nor an effect size. It cannot estimate activation at a particular moment, blood flow, energy use, glucose, task duration or the viewer's own movement. There is no time series in a contrast map.

## Coordinates and compression

- Use the published MNI152 grid. The storage sform maps I,J,K to (78 − 1.5 I, −112 + 1.5 J, −50 + 1.5 K) mm. The builder reverses X. The output grid is 105 × 126 × 91 with X fastest and RAS-positive axes.
- Require finite values. Treat zero as unavailable. Check that each participant has the same nonzero mask in every contrast. The coverage field counts nonzero contributors. The shared support contains 461,984 voxels. It is an analysis mask. It does not delineate tissue.
- Keep cells where all 12 contributed and the median Z is at least 1.00. Values below the storage floor are unreported. The threshold and counts are descriptive. Neither the mask nor threshold corrects for multiple comparisons. Determine the peak on unquantized values. Use a floor to hundredths for the adjustable map so all quarter-step thresholds are exact. Include the number of contributors with Z > 0 and Z ≥ 2 separately from the display threshold.
- The [2009c structural reference](BRAIN.md) in the other viewer is a different population and template. The IBC paper specifies MNI152 normalization without establishing an exact warp to 2009c. Both foot maxima are at Z coordinate +82 mm. At the nearest reference columns the mask ends at +80 and +79 mm. Do not clip, relocate, or label either peak with the tissue of that template.
- `hwm_motor_data.js` holds six base64-encoded zlib streams. The first packs two coverage counts per byte with the even flat index in the low nibble. The remaining five contain increasing little-endian uint32 flat indices, then little-endian uint16 hundredths and finally a byte per cell. The low nibble counts positives and the high nibble counts Z ≥ 2. The 2,164 distinct cells at median Z ≥ 2 describe the full display sample only.

## Explore the maps

Open [the movement viewer](https://yj-yu.github.io/human-worldmodel/#world/brain/motor) or enter `right foot motor map`. Choose a task on the figure or in the top row to jump to its peak. The bars change the task **at the current coordinate**. Show the other side to compare left and right. In the 3D panel, drag to orbit, use the wheel to zoom and select a point to take three orthogonal sections. The highest displayed statistic along a ray owns the pick. Empty space on a background locates a grid point at the surface depth. An empty cell or a statistic below the threshold does not become an active point. Switch a section into the large panel to inspect a particular depth. The coordinate labels use the participant's right, anterior and superior directions.

- **T1** draws a separate [MNI152NLin2009cAsym](BRAIN.md) reference at the same numerical millimetre coordinates for orientation. At a half-millimetre section, only T1 intensities are interpolated between the adjacent planes. There is no warp, tissue assignment or surface projection of a statistic. The millimetre positions remain identical with this background off.
- **Coverage** uses just the IBC support masks. Blue shows the intersection, with lower counts dimmed in sections. Press the active background again to hide it. All three modes share the same section layout.
- **PNG** renders four panels at fixed resolution, independently of the screen. **CSV** gives the visible set of grid cells before maximum projection, including ties and overlapping tasks. A selected cell can be absent when filtered out. **Validation** shows fixed estimates independent of the map controls and downloads the aggregate metrics in JSON.
- A visit here cannot advance the simulated day. Returning to a structural MRI review restores the original time, layer and cursor. No movement label changes a modelled concentration.

## Internal comparison

The [fixed decisions](MOTOR_PLAN.md) follow a preliminary look at the complete group map. The [aggregate results](motor_results.json) include the confusion matrices, coverage, selection sizes and participant comparisons. Rows represent known labels. Columns use the same order, followed by a tie column. Build the support using only the 11 training participants. Use no other test map to decide a label.

|Method|Correct of 60|Correct after reflecting test X|Left hand|Right hand|Left foot|Right foot|Tongue|
|---|---:|---:|---:|---:|---:|---:|---:|
|Peak|49|14|7|10|12|9|11|
|Mean over median Z ≥ 2|60|12|12|12|12|12|12|
|Full correlation|60|12|12|12|12|12|12|

Eight people improved and four tied for the regional score versus peak. With X reflected, the regional and full scores exchanged left and right for all 48 limb maps and retained the 12 tongue labels. Reflection probes side dependence. It is not a chance experiment.

## Independent test and retest

The [second analysis plan](MOTOR_TRANSFER_PLAN.md) was fixed after the internal comparison. [Gorgolewski et al.](https://doi.org/10.1186/2047-217X-2-6) measured 10 other people twice, two or three days apart. See [OpenNeuro ds000114 1.0.2](https://doi.org/10.18112/openneuro.ds000114.v1.0.2), the [CC0 FitLins release metadata](https://openneuro-derivatives.s3.amazonaws.com/fitlins/ds000114-fitlins/task-fingerfootlips/dataset_description.json), the [workflow and support acknowledgements](https://openneuro-derivatives.s3.amazonaws.com/fitlins/ds000114-fitlins/README.md) and [model specification](https://github.com/demidenm/openneuro_glmfitlins/blob/b436109c1578ebd0194a974c8bfc37fbf7edf2ba/statsmodel_specs/ds000114/ds000114-fingerfootlips_specs.json).

The fMRI model convolves three task regressors with the SPM response and includes translation, rotation and cosine terms. The release used Nilearn and specified 5 mm isotropic run smoothing. Check all 20 design reports for the three event labels and six rigid motion terms. Use the negative of each published t map for (foot + lips)/2 − finger and (finger + lips)/2 − foot. Use lips only in those contrasts. The comparison asks about **finger versus foot**, with no side label. Average the left and right template scores within each movement. Fit on all 12 IBC participants. Do not tune on the test visits.

The test sform origin is (−96.5, −132.5, −78.5) mm in MNI152NLin2009cAsym. Sample linearly at the training centres, replacing nonfinite values with zero. Use the nearest centre only to audit coverage, rounding half-grid ties toward higher coordinates. A nonzero value at a template location does not imply exact anatomical correspondence across cohorts. The right foot peak has nonzero nearest coverage in only 34 of 40 maps. Classify all maps. In the fMRIPrep confounds, 90 of 3,660 finite framewise displacements exceed 0.5 mm across 3,680 rows. No run exceeds the descriptive 20% flag. These checks do not establish absence of motion artifacts.

|Method|Visit 1, finger and foot|Visit 2, finger and foot|All four correct|
|---|---:|---:|---:|
|Peak|9/10 and 9/10|10/10 and 10/10|9/10 people|
|Regional mean|10/10 and 10/10|10/10 and 10/10|10/10 people|
|Full correlation|10/10 and 10/10|10/10 and 10/10|10/10 people|

Both peak errors come from one person's first visit. The [external results](motor_transfer.json) report repeats separately from correctness. This is a small, cued, block-contrast comparison. People, visits and conditions are dependent. It does not demonstrate a general accuracy rate or superiority in new populations.

## Rebuild

Use NumPy with the repository environment. From the repository root, choose directories outside the checkout. The initial download needs network access. Later checks use only those local inputs.

```sh
python tools/atlas/ibc_motor.py /tmp/ibc-motor --download --check
python tools/atlas/motor_transfer.py /tmp/ibc-motor /tmp/motor-repeat --download --check
python -m pytest tests/test_motor_maps.py
```

[IBC manifest](ibc_maps.tsv) rows are ordered in blocks of five, with the NeuroVault image ID as the local file stem. [Transfer manifest](motor_transfer.tsv) hashes cover two maps, a design report and motion table for every run. Both tools verify SHA-256 before parsing. Use `--write` to regenerate tracked group summaries. No individual image, design, movement log, per-person score or BOLD series is shipped. The browser never needs the source directories.
