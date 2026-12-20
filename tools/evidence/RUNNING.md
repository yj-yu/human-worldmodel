# Predicting joint motion across running speeds

[Plan](https://github.com/yj-yu/human-worldmodel/blob/9f55647/tools/evidence/RUN_PROTOCOL.md) · [Contact audit added before fitting](https://github.com/yj-yu/human-worldmodel/commit/5fb24a4) · [Frozen model and evaluator](https://github.com/yj-yu/human-worldmodel/commit/c92d959) · [Fit](run_fit.json) · [Cross-validation](run_scores.json) · [Extension](run_extension.json) · [Native file audit](run_audit.json)

How much can a group model recover about a new runner from speed and six observations of each joint? On the original study series, speed reduced average angular error when both the person and speed were withheld. The strongest result in the additional records concerned the early observations. Few additional trials could distinguish the speed models.

![Fitted curves of the three joints and paired errors for two reconstruction tasks](running.svg)

## Test material

[Fukuchi, Fukuchi and Duarte (2017)](https://doi.org/10.7717/peerj.3298) report 28 regular runners on an instrumented treadmill wearing standard neutral shoes. Fatigue and trial order could influence the fitted response. We use the published mean Z angles for both legs. Each target averages the two sides at matching ipsilateral phase and many strides, over 100 bins from foot strike to just before the next strike of that foot. This removes asymmetry and stride variability.

The [versioned archive](https://doi.org/10.6084/m9.figshare.4543435.v5) contains additional files. We excluded one format pilot. All 27 remaining original records had all three speeds (81 profiles). The 11 additional records had 17 profiles with finite angles, including just three people with both endpoints. No extension trajectory exactly matched a development trajectory. File numbering cannot establish participant independence. This is a within-archive check. No external institution was tested.

## Full-cycle prediction

Following the [fixed design](RUN_PROTOCOL.md), we estimate intercept and slope for speed at each joint and cycle bin, followed by projection onto a periodic Fourier basis with eight harmonics. The comparator uses a single periodic curve per joint. At 3.5 m/s both methods give the same prediction in balanced training folds. Errors below are mean absolute errors (MAE) in degrees. We weight each phase and joint equally within each trial, average the available speeds within person, then average people.

| Test | People | Trials | Phase only | With speed | Paired difference and 95% interval |
|---|---:|---:|---:|---:|---:|
| Primary, exclude target person and speed | 27 | 81 | 6.72 | 4.85 | −1.87 [−2.16, −1.59] |
| Same design, 2.5 m/s only | 27 | 27 | 7.95 | 4.83 | |
| Same design, 3.5 m/s only | 27 | 27 | 4.60 | 4.60 | |
| Same design, 4.5 m/s only | 27 | 27 | 7.63 | 5.13 | |
| Exclude person, train on all speeds | 27 | 81 | 5.68 | 4.67 | −1.01 [−1.24, −0.78] |
| Additional records, fixed fit | 11 | 17 | 5.91 | 5.67 | −0.24 [−0.60, 0.00] |

All 27 development participants improved on average across speeds in the primary comparison. The result is driven by extrapolation from the other two speeds to the slowest and fastest endpoints. Hip, knee and ankle MAEs changed from 6.49, 8.85 and 4.83 to 4.27, 6.20 and 4.09 degrees. The knee retained the largest error. With all speeds in training and the test person excluded, the MAE of the fast minus slow contrast fell from 9.00 to 3.67 degrees. In the three additional complete profiles that error fell from 9.82 to 7.66, with **worse** ankle contrast error (4.82 to 4.91).

## Can an early observation help?

Supply angles for all three joints at phases 0, 5, 10, 15, 20 and 25%. Score only phases 26 through 99. A speed prior has no observations. The offset model adds each joint's mean early residual to its curve. The conditional estimate uses how early and late residuals covary in the training people. It adds `C_all,early (C_early,early + 16 I)⁻¹ r_early` to the prior in degrees. This regularized linear update needs no later angles.

| Test | Speed prior | Hold last | Joint offset | Conditional | Conditional minus prior |
|---|---:|---:|---:|---:|---:|
| New person and speed | 5.29 | 26.57 | 4.91 | 3.95 | −1.33 [−1.68, −0.99] |
| New person | 5.05 | 26.57 | 4.62 | 3.72 | −1.33 [−1.69, −0.97] |
| Additional records | 6.05 | 26.23 | 5.07 | 4.43 | −1.62 [−2.24, −0.98] |

26 of 27 people improved over the speed prior in the double holdout and 10 of 11 in the extension. Compared with a simpler offset the gain is smaller, −0.96 [−1.29, −0.63] in the double holdout and −0.64 [−1.66, +0.34] in the extension. A new dataset is needed to distinguish the two corrections. Intervals use 10,000 paired participant resamples of held-out errors. Training folds overlap and are held fixed in the bootstrap. Secondary comparisons are descriptive.

**This reconstructs a phase-normalized mean cycle.** Source processing supplies phase and stride boundaries, including future foot strikes. Filtering and averaging may use the whole trial. Predicting an unknown future time in a live stream would require causal phase estimation, a preceding-stride history, unfiltered or causally filtered samples, and separate tests for sensor delay and abrupt changes of pace.

## Running cadence and contact detection

The original implementation paired rising edges before rejecting contacts shorter than 100 ms. At higher speeds there were many brief force excursions. A short contact could terminate the previous interval prematurely. We kept those results and a 40 N sensitivity analysis. The **post hoc** correction removes short contacts before pairing successive onsets at 20 N. Filtering and other inclusion rules are in the [addendum](RUN_PROTOCOL.md).

| Speed | First 20 N | 40 N | Remove short contacts first | Paper, Table 4 × 2 | Corrected duty |
|---|---:|---:|---:|---:|---:|
| 2.5 m/s | 162.98 | 161.61 | 161.60 | 161.64 | 39.48% |
| 3.5 m/s | 182.45 | 171.36 | 171.24 | 171.36 | 34.96% |
| 4.5 m/s | 210.68 | 184.14 | 183.38 | 183.48 | 33.06% |

Each number before the last column is **steps per minute**. The paper reports strides per minute in 28 participants. This study includes 27 of them. The corrected cadence differed from a separate peak-spacing estimate by 0.23, 0.29 and 0.31 steps/min in mean absolute terms. They share the same signal. This does not validate stance duration.

* In the double holdout, adding speed reduced corrected-cadence MAE from 14.09 to 9.23 steps/min and one-foot duty MAE from 3.94 to 2.87 percentage points. With the original 20 N pairing duty MAE rose from 2.81 to 3.36 points. At 40 N it fell from 3.50 to 2.60.
* Fitting all 27 people gives `cadence = 172.0743 + 10.8881 (v − 3.5)` steps/min and `duty = 0.358319 − 0.032077 (v − 3.5)`, with speed `v` in m/s. The measured range is 2.5 to 4.5 m/s. Two steps span one complete stride. The interval after toe-off and before the other foot lands is the estimated flight time.

## Repeated exports change the apparent error

A second, **post hoc** audit followed an unexpected result. At 4.5 m/s in the extension, the fitted cadence had an MAE of 24.06 steps/min. The three people with measurements at all speeds each have **three byte-identical force text files** labeled 2.5, 3.5 and 4.5 m/s. All nine are listed with their original filenames, Figshare IDs and digests in the [text manifest](run_extra.txt). No such duplication occurred in the 81 development force signals.

We retrieved the [17 corresponding C3D trials](run_native.txt) and extracted vertical force from the one active belt at 300 Hz. Some unused channels contain a constant sentinel. The [audit](run_audit.py) rejects ambiguous or empty trials. All 17 native vertical signals were distinct. For the duplicated groups, text and native forces matched to within 0.003 N RMS at the slowest speed. At the other two speeds the differences ranged from 912 to 1,040 N RMS and all absolute correlations were below 0.08. The remaining eight text signals matched the corresponding native signals within 0.003 N RMS. This is a file-level observation about release 5. It does not establish why the files differ or how the original paper was processed.

| Timing outcome in the extension | Mean-only fit | Speed fit |
|---|---:|---:|
| Text force, all available speeds, steps/min MAE | 8.15 | 8.30 |
| Native force, all available speeds, steps/min MAE | 7.01 | 6.34 |
| Native force, 4.5 m/s, 3 participants, steps/min MAE | 6.79 | 8.63 |
| Native force, all available speeds, duty MAE in percentage points | 2.47 | 2.22 |

The native-signal calculation changes the direction of the pooled estimate. The simpler mean still wins at the highest speed in those three cases. The original [extension scores](run_extension.json) and [diagnostic results](run_audit.json) are separate. The model was frozen before either test. It was never refitted on these additional records.

The angle targets come from separate processed files. We did not reconstruct the original joint angles from raw markers. As a sensitivity analysis, excluding the three people with duplicate force files leaves eight people at the middle speed. On this subset the partial-cycle error fell from 5.96 to 4.37 degrees, compared with 4.83 for the offset correction. Full-cycle speed effects cannot be evaluated on a single central speed.

## Positioning the anatomy

For the display we separately fitted 150 Hz markers from the same 27 development runners. No pilot or extension record contributed. We retrieved 27 static files and 81 running C3Ds using [versioned hashes](run_markers.txt). All 81 native and text vertical force series agreed closely after identical 10 Hz filtering (minimum correlation 0.99999). This check covers the development files only. The extension export issue above still applies.

[run_motion.py](run_motion.py) aligns static pelvis, shank and shoe clusters by least squares under a proper rotation. A cluster needs at least three visible, non-collinear markers. This lets us transfer approximate knee and ankle midpoints, hip proxies and shoe landmarks through gaps in individual markers. Each hip proxy uses the height and fore–aft position of the standing trochanter marker and the transverse position of the corresponding knee center. These are display landmarks. They do not implement the original joint coordinate system.

We use the audited 20 N contact rule above. The lower heel and fifth metatarsal average 50 ms after a strike identifies the stance side. We require two alternating steps of 0.22–0.55 s, returning to that side with marker coverage. This yielded **6,754 overlapping strides** across both sides (34–55 per side and trial). Adjacent strides share a step. The unit of study remains the participant. Positions are filtered at 10 Hz, detrended for belt drift at the pelvis and mirrored into right-foot coordinates. We combine within-side medians, weight sides and trials equally and fit speed plus eight harmonics. The symmetric pelvic motion, vertical excursion and shoe roll support the animation. We retain the separate angle target and scores from the processed files for evaluating predictions.

## Contact force for the display

A separate fit uses all **6,916 complete contacts** in the same 81 development runs. We find the 20 N bounding samples of each contact, discard intervals shorter than 100 ms, subtract a linear edge offset and resample the vertical and forward channels to 101 samples. We remove net forward impulse for steady level running and normalize both axes together by the vertical area. The speed regression uses one mean shape per trial. These shape estimates are post hoc. The angle and timing comparisons above do not test them.

The offline client scales the profile by the predicted duty fraction. Over one step the mean vertical force is one body weight and mean forward force is zero by construction. Both forces vanish during flight. Piecewise-linear acceleration integrates to a periodic idealized trajectory. The displacement and velocity integration constants are set for a repeating step with zero net drift. A wind change can alter duration. The normalized force shape still assumes steady balance and omits a net aerodynamic impulse. Neither individual foot strike type nor impact transients above the 10 Hz filter cutoff are resolved. Do not infer local joint load, contact pressure or injury risk.

## Reproduce

Run from the repository root with Python 3.12. Use a separate environment and keep the public data outside the repository. Each optional download verifies the exact published bytes before saving the file. Omit `--download` for local replay.

```sh
python -m pip install numpy==2.5.5 scipy==1.18.1 ezc3d==1.7.3 pytest
study="$(mktemp -d)"
python tools/evidence/run_model.py "$study" --download --check
python tools/evidence/run_model.py "$study" --download --extension --check
python tools/evidence/run_audit.py "$study" --download --check
python tools/evidence/run_motion.py "$study" --download --check
python tools/evidence/run_assets.py --check
python tools/evidence/run_figure.py --check
python -m pytest tests/test_running_study.py
```

All coefficients, comparisons and figures above are derived from Reginaldo K. Fukuchi, Claudiane A. Fukuchi and Marcos Duarte's [running biomechanics data v5](https://doi.org/10.6084/m9.figshare.4543435.v5) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Transformations include side averaging, filtering, period and duty estimates, regression, conditional reconstruction and comparison between formats. These data concern level treadmill running. Retargeted anatomy, the arms and torso, wind, individual fatigue, tissue loads and injury risks were not evaluated in these trials.
