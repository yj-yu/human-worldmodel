# A change detector outside the exercise laboratory

Can we improve recognition of activity changes in older adults by refitting the same lower-back sensor model on everyday recordings? Can an extra thigh sensor, 15 more seconds of data or a short personal calibration help? This is a test of reported activity transitions. None of the recordings supplies a target for blood glucose, muscle force or oxygen uptake.

## Before measuring outcomes

Commit this plan after reviewing the data descriptions, papers, archive contents, checksums, CSV headers and timestamp spacing. No new acceleration values, activity sequences or model scores were examined for this analysis. We know the earlier [exercise results](EFFORT_ONSET.md). Prior work by [Ustad et al.](https://doi.org/10.3390/s23052368) trained activity recognition on HARTH and evaluated it on HAR70+. Here we ask whether **any** transition took place at a specified time resolution. This also differs from identifying the current activity.

Use the following UCI Machine Learning Repository releases under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The dates in the source index follow UCI donation years. Derive features, models and group metrics locally. Do not redistribute the recordings or publish predictions identified by participant or original clock.

- **Development**. [HARTH](https://doi.org/10.24432/C5NC90), Logacjov, Kongsvold, Bach, Bårdstu and Mork. All 22 people from both collection sessions described by [Logacjov et al.](https://doi.org/10.3390/s21237853). UCI 779 ZIP SHA-256 `2ab54d6b11467ddbe998dfb60355f9f1ae181b0af7a89e7c78bb7af2cf16b64a`.
- **External evaluation**. [HAR70+](https://doi.org/10.24432/C5CW3D), Logacjov and Ustad. All 18 people aged 70–95, five using walking aids. UCI 780 ZIP SHA-256 `5db89b85c1a4f494f51fcc6661eb2ad41dd7efbc4799c776e794c56fb439e5c3`. Freeze and hash the fit on 779 before scoring 780. Never select a configuration on 780. Keep any subsequent personalization analysis separate.

## Windows

1. Select the named columns for timestamp, six axes in g and video label, ignoring exported indexes. Preserve the file order. Use the nearest of 50 and 100 Hz implied by the median timestamp increment. The description gives 50 Hz, but one development file has 10 ms increments. Use native samples, with a sensitivity analysis omitting that file from training. Split at any sample spacing outside ±1 ms of the nominal interval. Never fill across these gaps. Fail on a missing axis, timestamp or invalid label.
2. In each uninterrupted run start at the first full sample. Use complete 60 s blocks stepping by 15 s. Let t fall 30 s into the block. A second grid starts five seconds later and reuses all fitted parameters. Measure time by native sample count within a run. Score the same blocks for immediate and delayed predictions, including sedentary periods.
3. The reference is one if **any** original label differs from its immediate predecessor during [t,t+15 s). Include the transition at t, exclude the one at t+15, and count a return to the earlier activity as part of the same positive window. Keep every released activity code, including short shuffles, stairs and the distinct cycling states. Use latency from the first such transition. Report separately how often positive windows have multiple changes. A secondary breakdown distinguishes changes involving sitting or lying (7,8), shuffling (3) and stairs (4,5). Groups may overlap.
4. End the immediate reading at t+15 s and the delayed one at t+30 s, both exclusive. Each sees only the measurements since t−30 s. No code, person, age, time, task duration or activity history enters either predictor. Keep the comparison conditional on complete blocks and acknowledge any source filtering and annotation latency.

## Signals and fits

For consecutive five-second bins at each sensor compute its three axis means and the RMS length after subtracting those means. Use an RMS floor of 10⁻⁶ g. Convert RMS values to clipped log₂ ratios using the first six bins as in the [exercise plan](EFFORT_ONSET_PLAN.md). Keep the same single-channel sustained and single-step tracks and peak contrasts (`effort_onset_model.contrasts`). Each scalar yields 16 immediate or 24 delayed features.

- **Frozen**. Apply the earlier population waist model directly to the lower back, using `effort_onset_fit.json` SHA-256 `6bd54b061b5ce3b6ea9898fc90abdb856a3da38c311108b79a6ff6c2f19cad28`. This tests a transfer assumption between sensor sites and quite different activities.
- **Constant**. Use the development prevalence with people weighted equally.
- **Offset**. Keep the frozen logits and fit a single additive constant by matching the development prevalence (weighted logistic loss).
- **Back**. Refit the waist logistic model from scratch with those exact features on the lower back.
- **Pair**. Concatenate back RMS features, thigh RMS features and two more sets, one for each site's three mean axes. For each signed difference in the three means use its Euclidean length in g instead of absolute difference, then the same log transform and peaks. No baseline division or clipping of g before the differences. Fit a logistic model.
- **Network**. Use the pair features and average predictions of three 12-unit tanh networks with seeds 6801, 6802 and 6803. Preserve the same [standardization, initialization and optimization](EFFORT_ONSET_PLAN.md), including the 0.1 standard deviation floor, ±5 clipping, summed logistic loss plus eight times squared slopes for regression, and 120 full-batch Adam updates with penalized mean loss for the neural nets.

Fit each deadline separately on the unshifted development grid at the natural prevalence. Use equal total weight per person, summing to the number of windows. Estimate scales on training data only. Repeat the main development fits leaving one participant out at a time for internal comparison. Score both populations separately. Refit only the immediate back comparator for the sampling-rate sensitivity check.

## Success and calibration

**Primary**. External, unshifted, immediate Back minus Frozen in Brier score. Average within person, then equally across people. Resample the 18 paired differences 10,000 times with NumPy PCG64 seed 68101, without refitting. Report a clear improvement on this sample only if the upper percentile endpoint of the two-sided 95% interval is negative. This does not establish benefit over a prevalence update. Compare with Offset and Constant explicitly.

Report secondary paired differences for Pair versus Back, Network versus Pair and delay versus immediate, and show the shifted-grid comparison. Include log loss, pooled average precision with ties, person-balanced observed versus predicted probability, the earlier calibration bins with the five-person rule, pooled confusion counts at 0.5, median delay for hits and false alarms per hour of evaluated 15 s intervals. The alarms are separate window decisions with no refractory period. Show calibration and recognition errors even if rankings disagree. Confidence intervals omit training uncertainty, study design and source shifts.

**Secondary supervised calibration**. In each external file use complete unshifted blocks entirely within the first 600 s of elapsed timestamp time to adjust a single intercept for immediate Back, Pair and Network. Minimize summed logistic loss plus twice the squared adjustment. Evaluate only complete blocks starting at or after elapsed 600 s, with at least ten calibration blocks and ten evaluation blocks per person. Compare to the unchanged model on exactly those later blocks. No individual intercept enters a population fit. Repeat no part of this analysis to select the penalty, threshold or length. This estimate requires annotated prior changes.

Reconstruct features, scores, timing, calibration and inference independently. Verify later data cannot influence earlier inference and external labels cannot influence the frozen fits. Cross-check any browser implementation numerically. This study supplies no clinical alarm or validation of health outcomes.
