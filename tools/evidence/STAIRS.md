# Stair descent, foot timing and a conflicting workload key

[Plan frozen before computing the angles](https://github.com/yj-yu/human-worldmodel/commit/068bc2de2cd199af987db3a9a74a6a1a90b23142) · [Analysis](stairs_motion.py) · [Scalar check](stairs_verify.py) · [Results](stairs_motion.json) · [Cadence](stairs_cadence.json)

## Does reversing a climb reproduce a descent?

An avatar can reuse a walking cycle, reverse a climbing cycle, or take a separate path on the way down. We tested knee flexion on stairs of intermediate height for a person excluded from the training data. **Separate descending curves reduced mean absolute error by 2.44°** compared with reversing the ascent and fitting the timing, with a descriptive 95% interval of −3.57° to −1.35°. Nine of ten people improved. We also compared a simpler option, using the nearest descending curve. Its error was only 0.76° higher on average than interpolating between heights.

| Method | Hip | Knee | Ankle |
| --- | ---: | ---: | ---: |
| Ascent, unchanged | 18.03 | 32.15 | 17.08 |
| Ascent, reversed | 22.83 | 43.28 | 17.87 |
| Reversed and shifted, using training data | 15.93 | 8.44 | 9.06 |
| Reversed and shifted, given the answer | 15.20 | 7.39 | 8.53 |
| Descent at the nearer training height | 6.78 | 6.76 | 5.10 |
| Interpolated descent | 6.66 | 6.01 | 4.75 |

All entries are mean absolute errors in degrees. We compared source angles before adapting them to the anatomy. The fitted shift moved the reversed knee trajectories by 63 to 65 samples out of 150. The hip required 110 to 115 samples. An independent shift for each joint gives the reverse approach considerable flexibility and can break coordination between joints. Even choosing a separate shift after seeing each held knee trace left an average error of 7.39°. This bound applies only to circular shifts of these particular templates.

- For each of ten people we used the other nine at the **97 and 162 mm** settings. All trials at 120 and 146 mm were excluded from fitting. A separate median was computed for every person before combining people. We predicted both held descents using the same training endpoints. Errors for interpolated descent versus aligned reversal were 6.01° versus 8.51° at 120 mm, and 6.00° versus 8.38° at 146 mm.
- We found 1,902 complete sagittal strides across the five portions of the staircase. The prespecified `s3` portion had 351 strides across both directions and all heights, of which 101 were test descents at the two intermediate heights. Repeated strides, heights and phases do not count as extra people.
- Each participant contributed one paired difference. We resampled those differences 10,000 times with fixed predictions. Training sets overlap and these limits omit retraining uncertainty. Separate curves also improved hip and ankle error by 9.26° and 4.31°, respectively. Each comparison improved for nine participants, who need not be the same nine.
- [Reznick et al. (2021)](https://doi.org/10.1038/s41597-021-01057-9) studied short flights at a self-selected pace. There were no force plates on the stairs. The [release](https://doi.org/10.6084/m9.figshare.14558184.v1) and [README](https://doi.org/10.6084/m9.figshare.14125814.v1) are CC0. The project previously used the treadmill section. These predictions do not measure individual forces, clearance of a particular shoe or accident risk.

## Can we identify the actual stairmill loads?

The [CC0 release by Ingraham, Ferris & Remy](https://doi.org/10.6084/m9.figshare.7473191.v4) contains six-minute protocols. Nine of ten participants did the stairmill task. Table 3 of the [deposited description](https://ndownloader.figshare.com/files/14573960) lists 60 W for each of codes 19, 20 and 21. Table 1 of the [associated paper](https://doi.org/10.1152/japplphysiol.00714.2018) lists 60, 75 and 90 W. The codes are retained as labels. **We did not verify a wattage assignment.**

Our planned check used the left minus right ankle acceleration magnitudes. The two 120 s windows produced peaks within 5% of each other in 6/9, 7/9 and 8/9 people, respectively. Only three had a complete triple. Two showed increasing estimates. We had required at least eight. Individual-ankle peaks agreed with the paired peak in 62 of 108 windows. Median single-leg autocorrelation at that inferred stride period was 0.007, suggesting the peak often represented something else. We selected windows by timestamps with a regularity check on the sampling intervals. An initial check against absolute sample number dropped all second windows because the recorded clock drifts about 1.8 samples in six minutes. This implementation issue was corrected before scoring all 54 windows.

### Follow-up with directional acceleration

The norm is insensitive to rotation of a constant-magnitude vector. We tried several signal summaries after the primary check failed, including acceleration on each axis, torso magnitude, a leg sum and swing peaks. For a reproducible secondary comparison we retained the same two time windows, analyzed each ankle separately, and summed the three power spectra **after** computing the FFT. The two ankle rates agreed within 5% in 54 of 54 windows. Averaging these estimates, 25/27 stages met the between-window tolerance, leaving seven people with three consistent stages.

| Stairmill code | Median steps/min across all nine | Middle half | Median within-person ratio to code 19 |
| --- | ---: | ---: | ---: |
| 19 | 26.48 | 24.61–26.98 | 1.00 |
| 20 | 34.57 | 34.04–35.71 | 1.31 |
| 21 | 39.90 | 38.20–40.46 | 1.51 |

All nine point estimates increased, including the two people with a discordant pair of windows. But a torso peak using the analogous three-axis calculation matched the ankle estimate in just 19/54 windows for the chest and 28/54 for the waist. A different harmonic can dominate. These calculated rates have no independent step annotations, and we chose the secondary representation after inspecting these signals. Keep the original negative result. A frequency, even if correct, does not establish the power delivered to the machine.

The stairmill and motion studies involve different people and conditions. The adjustable stairs cannot supply the step height of the stairmill. Other published group means also differ by task. [Teh and Aziz](https://doi.org/10.1097/00005768-200204000-00021) reported 33.5 and 17.0 mL/kg/min in the final 30 seconds of climbing and descending 180 steps of 15 cm. [Bassett et al.](https://doi.org/10.1097/00005768-199709000-00019) reported 8.6 and 2.9 MET on an escalator at 70 steps per minute during a longer test. Neither supplies a reference measurement for a particular person stepping through a few stairs at home.

## Reproduce

Use Python 3.12 with NumPy, h5py and SciPy. Run these commands from the repository root with `work` pointing to an empty private directory outside the checkout. We used NumPy 2.5.5, h5py 3.16.0 and SciPy 1.18.1. The archive preparation reads about 8.6 GB over HTTPS one file at a time, verifies each source against a fixed SHA-256 before parsing, and writes approximately 2.2 GB of numerical caches. Use `--local /path/to/source` with the ten original .mat files instead of `--download` to reuse an existing download. Do not share these caches. Keep only aggregate results in the checkout.

```sh
umask 077
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
curl -fLsS https://ndownloader.figshare.com/files/28998063 -o "$work/Normalized.mat"
python tools/evidence/stairs_motion.py "$work/Normalized.mat" --check
python tools/evidence/stairs_verify.py "$work/Normalized.mat"
python tools/evidence/effort_archive.py "$work/effort" --download
python tools/evidence/stairs_cadence.py "$work/effort" --check
python -m pytest -q tests/test_stairs.py
```

The cadence calculation uses only motion. The cache preparer also checks labels and retains separate metabolic and muscle channels for subsequent studies. The controlled labels, thresholds and study code are specific to these releases.

## Moving the atlas over the four risers

[Reconstruction](stairs_paths.py) · [Solver](stairs_fit.py) · [Kneecap and bony surfaces](PATELLA.md) · [Fit diagnostics](stairs_paths.json) · [Independent rendering checks](../../tests/world_stairs.cjs)

This is a separate use of the complete sample after the prediction test. The display combines all available heights and people. It does not depict a particular participant. Each stage uses the median within a person followed by the median across people. The fifth contact brings both feet to the landing. During that final transfer the leading leg finishes `s2w` while the other leg has started `a1`. For this supporting leg we used another 309 strides from 9 to 10 people per setting. They do not contribute to the held-out analysis.

1. The two legs alternate from the approach to the landing. Same-leg intervals span two footfalls. We estimate six intervals from the five pooled durations with a weak penalty on successive differences. We assign the leading leg to the right. Pairing absolute frame numbers across trials would incorrectly imply a single continuous capture. A separate repeating mode uses the `s3` template, fitting a two-step cycle with one riser of vertical and one tread of forward travel per step.
2. The fitted surface uses the **measured dimensions** in the lab README. For example, the condition named 30° used 146 × 295 mm. The label is not the arctangent of the dimension ratio. The landing positions come from the median inter-step ankle displacements. Forefoot flexion, foot placement within a tread, lateral sway, yaw, upper-body motion and toe release are modeling choices. Toe and ankle displacement supply a release cue in a restricted phase window. The markers are not switches.
3. At 40 knots per step we solve for both legs and one shared pelvis with sparse Gauss–Newton iterations. The thigh and shank lengths remain fixed. The objective penalizes disagreement with the pooled angles and moving ankle, excessive curvature, knee hyperextension, motion relative to rolling contact targets and incursions into the union of stair solids. Roll follows the quantized weights on the actual outsole. On descent, a toe extending over the edge cannot define the level of the higher tread.
4. Before fitting, the largest overlap between the shoe and the stairs on a marker-guided path was 54.84 mm. Over the eight finite flights, the mean absolute change to the pooled knee reference was **1.26°**, compared with **1.37°** for the eight repeated cycles. These are in-sample retargeting differences. The 6.01° on held-out knee angles above measures a different task. The hip and ankle diagnostics use sagittal proxies. Neither determines the error of internal tissue motion.
5. The browser interpolates the fitted parameters, reconstructs the skeleton and adds a 1 mm rendering allowance for tread lugs between knots. The dense check compares both entire shoe meshes with independently constructed tread heights at 400 intervals per step. It also checks where triangle edges cross risers and follows material points through heel roll. In 22,416 sampled poses, the minimum vertical margin at a triangle edge crossing was 0.45 mm. The smallest vertex margin was 0.44 mm. The largest gap while marked in support was 1.93 mm. The maximum tangential displacement at consecutive supporting knots, averaging incoming and outgoing material points, was 0.24 mm. These are discrete numerical checks. They cannot certify continuous collision freedom between every pair of samples, identify joint loading or assess a person's balance.

Rebuild with the same motion archive, NumPy and SciPy versions above and Node 24. Store the original file outside the checkout.

```sh
python tools/evidence/stairs_paths.py "$work/Normalized.mat" --check
node tests/world_stairs.cjs --dense
```
