# Can the torso help predict the head?

[Korean and English draft](https://yj-yu.github.io/human-worldmodel/research/standing.html) · [Research index](https://yj-yu.github.io/human-worldmodel/research/)

Switch the input delay on Figure 1, or select a language and print to A4. The printed figure always shows the main comparison. Tables 2 and 3 also report the delayed scores. Verify the document with `python tools/evidence/sway_paper.py`. Use `--write` after editing the draft generator. It checks the hashes of the fit and four aggregate reports.

We estimated **horizontal head position 250 ms ahead** during quiet standing. For ten held-out participants, combining pelvis, shoulder and head motion reduced mean error from 0.915 to 0.722 mm against separate coordinate models. A second comparison against a denser head-only predictor in three additional standing conditions gave a 0.467 mm reduction. Both tests use one laboratory and the same ten test participants. **The advantage did not replicate in a second laboratory** in [the external eyes-open test](#a-new-laboratory-changed-the-result). The clock starts after the last included sample of each five-frame mean.

## What was measured

[Dos Santos, Fukuchi, Fukuchi & Duarte (PeerJ, 2017)](https://doi.org/10.7717/peerj.3626) provide [PDS v1 on figshare](https://doi.org/10.6084/m9.figshare.4525082.v1), [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Twenty-seven younger and 22 older adults stood still for 60 seconds, barefoot with arms down and heels 10 cm apart. Eyes-open trials involved watching a target. Each person completed three trials in each of four conditions, in randomized order. We used only marker coordinates. We did not load health records, demographic covariates, platform forces or calibration trials.

For each 100 Hz frame, the six coordinates are anterior and rightward position for three marker means. The pelvis uses both anterior and posterior superior iliac spines on both sides, the shoulder midpoint uses both shoulder markers, and the head uses the front and back markers on each side. We converted metres to mm and averaged consecutive non-overlapping sets of five frames, giving 1,200 samples per file at 20 Hz. These centroids differ from centres of mass, joints and the centre of pressure.

**Timing limitation.** The investigators applied a zero-lag, fourth-order 10 Hz Butterworth filter to the marker positions before release. Even if every model input ends by the forecast origin, the published inputs may already contain information from later raw frames. This analysis estimates predictability of the released trajectories. A prospective test needs original unfiltered streams, causal preprocessing and a latency budget.

## Predefined comparison

- [Initial design](SWAY_PROTOCOL.md) at [308a1c9](https://github.com/yj-yu/human-worldmodel/commit/308a1c9044294b39590ca94d8018eb4a7a8ad223)
- [Fit and code](sway_fit.json) at [34f23bf](https://github.com/yj-yu/human-worldmodel/commit/34f23bfc77f205994b6d6e2b4f81755e9ee40e14), before test scoring
- [First scores](sway_results.json) and [second design](SWAY_TRANSFER_PROTOCOL.md) at [95a7472](https://github.com/yj-yu/human-worldmodel/commit/95a7472dc1b1c7f6c6c617240971277a0218a435)
- [Second scores](sway_transfer.json) against stronger controls

All 117 development trials were eyes open on a rigid surface (OR) from 39 participants. The other ten participants supply all test results below. No required markers were missing in any of the 237 files used. The first comparison used 30 OR trials. At each origin from sample 32 to 1,159 inclusive, each predictor estimated change from the last position. The 1,128 origins in a trial overlap. We took the square root of the mean squared 2D distance over all origins and trials **for each person**, then the arithmetic mean over people. Each interval comes from 20,000 paired bootstrap resamples of ten people (seed 3626). Sampling frames independently would seriously understate uncertainty.

| Head error, mm | Hold position | Constant velocity over last 250 ms | Separate axes | Joint | Joint − separate, 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| **250 ms** | **1.752** | **1.441** | **0.915** | **0.722** | **−0.193 [−0.231, −0.160]** |
| 500 ms | 3.194 | 3.331 | 2.250 | 1.897 | −0.353 [−0.439, −0.278] |
| 1 s | 5.259 | 7.659 | 4.583 | 4.323 | −0.260 [−0.352, −0.160] |
| 2 s | 7.176 | 15.526 | 6.868 | 6.804 | −0.064 [−0.103, −0.028] |

The primary 250 ms contrast favoured the joint model for 10 of 10 people. The advantage was much smaller by two seconds. Shoulders at two seconds had an interval spanning zero, −0.039 to +0.013 mm. All horizons for pelvis and shoulders are available in the [score file](sway_results.json). These secondary contrasts are descriptive.

## Is a longer list of head positions enough?

The second analysis reuses the OR training covariance unchanged. Both head axes now enter together. The dense controls see every past sample in the same 1.6 seconds. Our comparison uses the same origins 34 to 1,159 for all controls and timing conditions. The first two origins of the original analysis are dropped to make the delayed-input comparison possible. OR was already seen during analysis and is excluded from the transfer average.

| Head error at 250 ms, mm | Head | Dense head | Head + shoulders | Head + pelvis | Joint | Dense joint |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Inputs | 12 | 64 | 24 | 24 | 36 | 192 |
| OR · eyes open, rigid | 0.915 | 0.916 | 0.750 | 0.829 | 0.722 | 0.719 |
| CR · eyes closed, rigid | 1.069 | 1.070 | 0.865 | 0.973 | 0.829 | 0.824 |
| OF · eyes open, foam | 1.903 | 1.911 | 1.500 | 1.715 | 1.450 | 1.454 |
| CF · eyes closed, foam | 2.624 | 2.638 | 2.036 | 2.311 | 1.937 | 1.943 |
| **Mean over CR, OF, CF** | **1.865** | **1.873** | **1.467** | **1.667** | **1.406** | **1.407** |
| Same three, input ends 100 ms earlier | 3.062 | 3.069 | 2.558 | 2.692 | 2.383 | 2.382 |

For the 90 additional trials we first averaged the three condition-specific errors within each participant. The paired difference (joint minus dense head) was **−0.467 mm [−0.592, −0.345]**, with 10 of 10 improving. When the final 100 ms were withheld, we refitted for a 350 ms horizon from the earlier input, keeping the target times fixed. The difference was −0.685 mm [−0.878, −0.490]. This check does not undo the source filter. The shoulders supplied most of the observed gain over head history. The dense joint model did not consistently improve on the six-lag joint model. A coordination pattern that improves prediction is not proof of causal control by any segment.

## From positions to an animator and a predictor

For each training trial remove the time mean, multiply by a periodic Hann window `w` and take the DFT `F`. For `N = 1200` the spectral entry at each bin is `conj(F_i) F_j / (N sum(w²))`. Drop DC, average trials per person, then average people. The inverse real FFT times N gives `C_ij(d) = E[x_i(t) x_j(t+d)]` with negative lags indexed circularly. Only training moments use circular indexing. Predictions use chronological samples from one trial. It approximates the training motions by a stationary process and shortens long-range dependence through tapering.

The displacement features are `x(t) − x(t−a)` for lags of 1, 2, 4, 8, 16 and 32 samples. Their covariance blocks are `C(0) − C(−b) − C(a) + C(a−b)`. Cross-covariance with change at horizon h is `C(h) − C(0) − C(h+a) + C(a)`. Add 0.001 times the input variances to the diagonal and solve for the linear weights. The separate controls each see one axis of one point. No centring or scaling on a whole test sequence is needed. [Synthetic checks](../../tests/test_sway.py) compare the matrices with time-domain regression, check the direction of the lag and poison future observations.

The renderer uses the same training spectrum through 3 Hz. Each positive-frequency matrix has a lower Cholesky factor. For each column the animation stores two times the real and imaginary components, quantized to micrometres, then multiplies them by cosine and sine with a shared phase. This retains the relative phase across body regions. The 180 bins capture at least 99.995% of estimated training variance on each channel before quantization. Timing jitter within a bin and randomized phase synthesize a new motion. There is no video or individual trajectory in the model. Synthetic drawings are evaluated separately from marker forecasts.

## A new laboratory changed the result

We reused the [weights and six comparisons](sway_transfer.py) trained on PDS and predicted the head centroid in another laboratory. The primary external comparison **did not replicate the mean benefit**. With eyes open, joint prediction had a mean distance error of **1.912 mm**, against **1.713 mm** for a predictor using only the head at all 32 past lags. The paired difference of **+0.199 mm** had a 95% participant bootstrap interval of **−0.093 to +0.549 mm**.

### Study boundary

[Leeuwis, van Aerts, Seth & Forbes (2026)](https://doi.org/10.1371/journal.pcbi.1013522) studied energy expenditure and initiation of walking. We used only preferred standing in their first experiment at TU Delft. Thirteen adults stood with their arms down for five minutes with eyes open or closed, wearing a metabolic analyser. The authors recorded 43 markers at 100 Hz. Their [DataverseNL v1.1 deposit](https://doi.org/10.34894/rawehm) has a [CC BY 4.0 licence](https://creativecommons.org/licenses/by/4.0/). We selected, rotated, aggregated and scored the marker trajectories, changing the research question. The original authors did not evaluate our forecast.

[Protocol at 77e75a7](https://github.com/yj-yu/human-worldmodel/blob/77e75a7/tools/evidence/SWAY_EXTERNAL_PROTOCOL.md) was committed before reading preferred-posture positions. [Reader](sway_delft.py) and [evaluation](sway_external.py) were fixed at [028f350](https://github.com/yj-yu/human-worldmodel/commit/028f350) before scoring. Five-frame averaging, units, regression and horizon were unchanged. The only orientation calibration used the first second of each recording to align the shoulder axis and determine the front from the pelvic markers. The publication reports marker gap filling and 6 Hz low-pass filtering in the musculoskeletal workflow. The TRC export code copies labelled Qualisys positions with an axis transformation. We cannot establish the preprocessing history of every sample.

Of 25 eyes-open and 26 eyes-closed recordings, one per condition lacked both anterior pelvic markers in its header. The remaining 49 supplied 143,054 and 149,019 candidate origins respectively. Missing marker values removed 233 overlapping windows from three eyes-open recordings, leaving 142,821 and 149,019 forecasts per timing scheme. Every model used the same windows. A window includes the complete input history and target, with enough past samples to run the delayed comparison too. All 13 people contributed to both conditions. No trial was removed on grounds of model fit.

### Participant-level results

| Forecast, mm | Eyes open | Eyes closed | Open, 100 ms delay | Closed, 100 ms delay |
| --- | ---: | ---: | ---: | ---: |
| Hold | 3.649 | 3.289 | 4.960 | 4.468 |
| Velocity | 2.732 | 2.527 | 4.150 | 3.862 |
| Two head axes, six lags | 1.717 | 1.553 | 2.822 | 2.550 |
| Head, all 32 lags | 1.713 | 1.547 | 2.818 | 2.544 |
| Head and shoulders | 1.880 | 1.449 | 3.048 | 2.427 |
| Head and pelvis | 1.802 | 1.535 | 2.955 | 2.504 |
| All three, six lags | 1.912 | 1.463 | 3.125 | 2.447 |
| All three, 32 lags | 1.912 | 1.465 | 3.117 | 2.444 |

We averaged squared distances within a person and condition before taking the square root. Each person then contributed one RMSE per model. In the eyes-open comparison, seven people out of 13 had lower error with the joint model (two-sided exact sign test p = 1). The median difference was −0.025 mm. Yet every leave-one-person-out **mean** difference was positive, from +0.081 to +0.257 mm. When a few losses are large, a count of improvements and the average error can tell different stories.

With eyes closed, 11 of 13 improved, the median difference was −0.227 mm and the two-sided sign test gave p = 0.0225. The mean difference was −0.084 mm [−0.279, +0.206]. The sign test concerns direction. The interval concerns the mean. Eyes closed was secondary and we did not adjust for multiple comparisons. At 100 ms delay, the mean differences were +0.307 [−0.122, +0.801] and −0.098 [−0.375, +0.298] mm respectively. [Full results](sway_external.json) include counts, intervals, exact tests and input digests.

[Hsu et al.](https://doi.org/10.1152/jn.01142.2006) studied coordinated joint variation and head stability. [Honegger et al.](https://doi.org/10.1016/j.neuroscience.2012.04.017) found frequency-dependent coordination between head and trunk rotations. [Scholz et al.](https://doi.org/10.1007/s00221-012-3210-9) examined the response to a moving visual field. Our question is the incremental forecast value of other marker histories, given dense head measurements. These results show why strong within-study coordination need not yield a portable improvement. They cannot isolate the contributions of trial duration, processing, sensor noise, participant mix or instructions.

### Reproduce the Delft check

Reuse the PDS development cache. The second cache stores the selected, transformed positions, about 13 MB. The download reads about 945 MB of compressed archive members and requires an HTTP server with byte ranges. It checks the pinned directory digest and relies on ZIP member length and CRC checks. Keep both caches outside the repository. Use a fresh folder to repeat acquisition.

```sh
python tools/evidence/sway_delft.py ../delft
python tools/evidence/sway_external.py ../pds ../delft --check
python -m pytest -q tests/test_sway_external.py
```

## Does a 20-second calibration help?

We chose this exploratory question after seeing the preferred-posture results. The [plan](SWAY_PREFIX_PROTOCOL.md) at [9df5463](https://github.com/yj-yu/human-worldmodel/commit/9df5463) and [analysis](sway_prefix.py) at [f3e5e43](https://github.com/yj-yu/human-worldmodel/commit/f3e5e43) preceded numerical inspection of 152 held-back Delft recordings. The participants were already known. They used visual feedback to match their centre of pressure to a target for about two minutes. The six file labels denote angles in hundredths of a radian. The degree values below are prescribed, rounded whole-body lean angles from the source paper. They do not measure each person's actual lean.

We retained 146 recordings, with 52,664 calibration and 285,969 evaluation origins. Each level lost one recording because both anterior pelvic markers (RASI and LASI) were missing. The six-level mean includes the 12 people with every target, totalling 141 recordings with 50,859 calibration and 276,164 evaluation origins. The remaining participant had no eligible zero-target recording. The level summaries use all available people. Overlapping windows contribute to each person's error. They are not independent participants.

For each trial the first 20 seconds set one number, the weight given to the three-point forecast J relative to the two-axis, 32-lag head forecast H. The combination H + a(J − H) minimised the sum of squared horizontal distances, with a constrained to [0, 1]. We kept the two PDS forecasters frozen. At 20 Hz the calibration origins ran from 34 to 394, inclusive, and the first eligible evaluation origin was 434. Even its 34-block lookback starts at block 400, after the last allowed calibration target at 399. We compared the fitted weight with an equal mixture on the same later observations.

**The primary comparison was inconclusive.** Mean error fell from 1.205784 to 1.166955 mm, a difference of −0.038829 mm (−3.2%). The paired 95% interval spans −0.129683 to +0.045244 mm. Nine of 12 improved, with a median change of −0.026421 mm and a two-sided sign test p = 0.146. Each person's six root mean squared distances carry equal weight, and each person has one vote. We drew 20,000 percentile resamples of people with replacement using seed 3626. The fitted weight had median 0.780 and quartiles 0.618 and 0.937. Of the 141 weights, 26 hit one and none hit zero.

| Comparison on identical later windows | RMSE, mm | Calibrated minus comparison, mm | Paired 95% interval, mm | Improved / 12 |
| --- | ---: | ---: | ---: | ---: |
| Fixed equal mix, primary | 1.206 | −0.039 | [−0.130, +0.045] | 9 |
| Dense head H | 1.337 | −0.170 | [−0.269, −0.065] | 11 |
| Three points J | 1.276 | −0.109 | [−0.214, −0.028] | 8 |
| Select H or J on first 20 seconds | 1.197 | −0.030 | [−0.048, −0.015] | 9 |
| Fit a on the other 12 people's preferred stance | 1.225 | −0.058 | [−0.147, +0.033] | 10 |
| Fit a on this person's preferred stance | 1.196 | −0.029 | [−0.121, +0.050] | 8 |

| Target | Nominal angle | People | Trials | Calibrated, mm | Equal mix, mm | Difference, mm |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| −2 | −1.15° | 13 | 25 | 1.421 | 1.334 | +0.088 |
| 0 | 0.00° | 12 | 24 | 1.128 | 1.207 | −0.079 |
| 2 | 1.15° | 13 | 23 | 1.084 | 1.099 | −0.016 |
| 4 | 2.29° | 13 | 24 | 1.146 | 1.194 | −0.047 |
| 6 | 3.44° | 13 | 25 | 0.920 | 1.049 | −0.129 |
| 10 | 5.73° | 13 | 25 | 1.298 | 1.351 | −0.054 |

Averaging the forecasts already reduces error compared with either input alone in this sample. Comparisons with individual models cannot establish a benefit from learning a personal weight. The backward target also shows why counts and means ask different questions. Eight of 13 improved there while mean error rose by 0.088 mm. Secondary comparisons are exploratory and have no multiplicity correction. See the complete [aggregate estimates](sway_prefix.json) for each comparison.

With the earlier PDS and Delft caches, the prescribed conditions add about 1.13 GB of network transfer and 16 MB of transformed data.

```sh
python tools/evidence/sway_delft.py ../delft --targets
python tools/evidence/sway_prefix.py ../pds ../delft --check
python -m pytest -q tests/test_sway_prefix.py
```

## Simulation check

The [browser model](../../src/human_worldmodel/studio3d/assets/hwm_home_sway.js) draws one set of shared phases per seed. We evaluated 128 seeds from 3626 to 3753 inclusive, each for 1,200 frames at 20 Hz, without loading any participant trajectory. The measures below use the same per-trial population standard deviation and Pearson correlation as the training summary. We average trials within a person and then people for the experimental column. The animation column gives each simulated minute equal weight.

| Measure | PDS development trials | Generated minutes |
| --- | ---: | ---: |
| Pelvis SD, anterior / right, mm | 5.103 / 3.026 | 4.469 / 2.562 |
| Shoulder SD, anterior / right, mm | 6.930 / 3.963 | 6.507 / 3.297 |
| Head SD, anterior / right, mm | 8.465 / 4.691 | 7.764 / 3.856 |
| Pelvis and head correlation, anterior / right | 0.749 / 0.826 | 0.834 / 0.834 |
| Shoulders and head correlation, anterior / right | 0.924 / 0.945 | 0.957 / 0.957 |

The generated head's lateral SD is 18% lower, and the generated body points move together more closely. None of the 153,600 frames reached the smooth excursion limits. The simulator draws from one averaged, tapered spectrum. Removing DC after windowing changes the distribution of the slowest motion. Random phases also do not reproduce between-person differences. These are descriptive checks on the animator under the training condition. The trajectories provide no new evidence for the prediction comparison.

In [the apartment](https://yj-yu.github.io/human-worldmodel/#world/home) press **Q** or enter `show standing balance`. A separate 60 s clip uses seed 3626 and includes both endpoints. The position plot shows the last five seconds. Open it for an enlarged comparison from the last known head position to the current simulated position, with a diamond for the joint forecast and a square for independent axes. The CSV uses seconds relative to the clip start, with negative times for warm-up, and horizontal mm in body axes. The 1,201-frame synthetic RMS distances are 0.674 and 0.867 mm. Instantaneous errors can favour either estimate. The archived PDS scores above use different inputs and a different averaging scheme.

The [runtime check](../../tests/home_sway.cjs) independently recomputes every forecast from the saved coefficients, inspects posed high and low resolution meshes and checks 12,001 poses over ten minutes for foot slip, limb length and horizontal landmark error. It does not evaluate a medical sensor or validate individual balance.

## Changing vision and support in the apartment

The PDS protocol [4 in the draft](https://yj-yu.github.io/human-worldmodel/research/standing.html) used two 6 cm Airex foam blocks, one on each force platform. The open-eye condition included a 5 cm black target 4.35 m away at eye height. On eyes-closed trials the participant closed their eyes before acquisition. We treat these as four different stationary tasks. A change in the control switches the entire trajectory while holding the cursor and random phases fixed. It does not model the transient response of the nervous system to closing one's eyes.

For animation we kept the original OR fit and selected the other 351 training trials from the same 39 people. Four CF trials have a blank right anterior or posterior pelvic marker for all 6,000 frames. We excluded them without filling or substituting a marker. This leaves one participant with two CF repetitions and another with none. We estimate each spectrum by averaging within each available person and then across people, independently for each task. The original OR forecast weights stay fixed throughout, as in the transfer test. Additional animation data were never used in the forecast study.

The screen reports the mean speed of the head-marker centroid on the horizontal plane. Sum distances between consecutive 20 Hz observations and divide by 59.95 s. We use the first 1,200 samples, without the extra slider endpoint. The PDS value gives each development participant equal weight. The four generated traces use the same phases at seed 3626 so the difference between conditions is easy to see. Phase matching is an animation choice. Real trials cannot be aligned this way.

| Eyes and support | Training trials (people) | Training speed | Screen | 128 simulated minutes | 10 test people |
| --- | ---: | ---: | ---: | ---: | ---: |
| Open, firm (OR) | 117 (39) | 6.56 | 6.56 | 6.70 | 6.36 |
| Closed, firm (CR) | 117 (39) | 7.37 | 7.42 | 7.52 | 7.70 |
| Open, foam (OF) | 117 (39) | 13.92 | 14.69 | 15.11 | 14.12 |
| Closed, foam (CF) | 113 (38) | 19.35 | 19.79 | 20.56 | 21.03 |

Speeds are in mm/s. All 120 test trials come from the ten previously used PDS test people, whose data did not enter any animation fit. This is a descriptive check with familiar data. For each task we generated 128 minutes with seeds 3626–3753. The smooth displacement limit affected 0, 0, 279 and 871 frames respectively out of 153,600 per task. Simulation means follow the order of the four experimental means. Dispersion is substantially smaller. On CF the 5th–95th percentiles were 19.30–21.89 mm/s across seeds and 13.27–31.08 mm/s across ten people's mean speeds. These intervals describe different sources of variation. A random phase cannot stand in for a person's stability, and ten people give very imprecise tail estimates. Head-position SD is also too small on several axes. See the [statistics](sway_surface_score.json) and [training summaries](sway_surface_fit.json).

The two blocks are drawn at 60 mm at their free edges and 51 mm under the shoes. The indentation, dimensions in plan, placement and clothing are visual approximations. The experiment used bare feet and a controlled target. The model does not infer plantar pressure, falls, disease, footwear effects or gaze feedback. Both vision and support are controlled conditions selected by the viewer. No camera data are used.

### Reproduce all four conditions

Use the existing PDS OR and transfer cache. The new download transfers about 2.48 GB. It verifies the deposit hashes before retaining only six horizontal coordinates per sample outside the repository. A digest over file names and little-endian arrays guards against stale preprocessing. The browser receives aggregate spectral factors, mean training speeds, participant counts and regression coefficients. No individual movement or identifier is included.

```sh
python tools/evidence/sway_surface_data.py ../pds --download
python tools/evidence/sway_surface_fit.py ../pds --check
python tools/evidence/sway_surface_score.py ../pds --check
python -m pytest -q tests/test_sway_surface.py tests/test_home_renderer.py
node tests/home_sway.cjs
```

[Follow-up on predicting mean speed](SWAY_SPEED.md) asks whether a minute on a firm floor helps estimate speed when the eyes or support change.

## Reproduce

With Python 3.12 and NumPy 2.5.5, from the repository root, choose an external cache with about 700 MB free. The full download transfers about 1.69 GB. Omit `--transfer` to fetch only training records, or use `--include-test` for the initial OR analysis.

```sh
python tools/evidence/sway_data.py ../pds --transfer
python tools/evidence/sway_fit.py ../pds --check
python tools/evidence/sway_score.py ../pds --check
python tools/evidence/sway_transfer.py ../pds --check
python -m pytest -q tests/test_sway.py
node tests/home_sway.cjs --population
```

The downloader checks the selected manifest digest, byte counts and the deposit's checksums. An interrupted run can reuse the cached files. The other commands read the external cache offline. Remove `--check` to regenerate the aggregate outputs. A change in numerical libraries can change the last printed digit.

**Scope.** The PDS transfer conditions share ten test participants. The independent Delft study supplied 13 more people. The result concerns a filtered, stationary task. The character's morphology, stance, room and clothing differ from the experiment. A new laboratory, untapered causal sensor feeds and tests under voluntary motion are needed before generalizing beyond this setting.
