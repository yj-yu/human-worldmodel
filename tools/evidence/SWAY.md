# Can the torso help predict the head?

We estimated **horizontal head position 250 ms ahead** during quiet standing. For ten held-out participants, combining pelvis, shoulder and head motion reduced mean error from 0.915 to 0.722 mm against separate coordinate models. A second comparison against a denser head-only predictor in three additional standing conditions gave a 0.467 mm reduction. Both tests use one laboratory and the same ten test participants. The clock starts after the last included sample of each five-frame mean.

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

**Scope.** The data come from a single laboratory and the transfer conditions share the ten test participants. The result concerns a filtered, stationary task. The character's morphology, stance, room and clothing differ from the experiment. A new laboratory, untapered causal sensor feeds and tests under voluntary motion are needed before generalizing beyond this setting.
