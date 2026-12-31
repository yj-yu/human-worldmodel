# Finding an exercise change from the last few seconds of movement

The [previous detector](ROLLING_EFFORT.md) missed every change on the main clock at a 50% cutoff. Its inputs compared a 15-second signal with the preceding minute. Movement that changed earlier could still produce a large ratio. The [follow-up plan](EFFORT_ONSET_PLAN.md) fixed the contrast, timing and decision rules in [df2f4c41](https://github.com/yj-yu/human-worldmodel/commit/df2f4c41dacd984f003035172ce3a2f4e7f252c2) before computing the new five-second sequences.

In the same 61 laboratory recordings, the new detector reduced held-person probability error for **10 of 10 people**. At 50%, it found 54 of 123 switches and missed 69. It produced 11 false alerts, up from four. The median delay of correctly detected changes was 8.5 seconds from the recorded shift in the protocol. A device using these scores as commands could both react late and make unintended switches.

## What the detector sees

The [recordings](https://doi.org/10.6084/m9.figshare.7473191.v4) from [Ingraham, Ferris and Remy](https://doi.org/10.1152/japplphysiol.00714.2018) are CC0. Use the same eligibility and two 15 s grids as [study 66](STREAM_PLAN.md). There were 3,515 windows on each grid. The outcome is a change of the activity code during [t, t+15). It can indicate a change of speed, incline or resistance during the same type of activity. Labels, respiration, the clock and the next activity stay outside the classifiers. The analysis is conditional on continued supported exercise with usable respiratory outcomes. This selection uses later data. Inference requires sensors only.

- At t+15, the classifier reads nine consecutive five-second bins. The first six establish the reference level for each sensor. The next three cover the scoring interval. "Immediate" means at that interval's end.
- At t+30 a separate classifier uses three more bins to reconsider the exact same interval. Every such estimate incurs an additional 15 s.
- In each bin, use the mean EMG envelope on each side and muscle, and acceleration RMS about the three-axis mean at each site. Express changes in log₂ units from a geometric reference, clipping to ±3 before combining sides. Compare adjacent bins and three-bin means across candidate boundaries. The inputs retain magnitudes of common shifts and channel-wise changes, plus how large the peak within the scoring interval is relative to peaks outside it.
- Each regression and neural ensemble learns scales and parameters from nine people. The tenth person's records are held out together. Rotate the held person through all ten. Fit a final set of weights to all participants for local use. These last weights are excluded from the reported evaluation.

The main grid contained 31,635 immediate bins, including overlap. Of 253,080 bilateral muscle readings, 1,238 had only one available side and none had both missing. Eleven side measurements and six accelerometer summaries were clipped. For the longer input, 1,656 of 337,440 bilateral readings were one-sided and 36 side measurements and six motion summaries were clipped. All four motion sites were available in all bins. [Full availability counts](effort_onset_results.json) also include the shifted grid.

## Primary and secondary comparisons

The primary comparison is the Brier score of combined sequence logistic regression minus the previous combined detector. Smaller is better. Average the squared differences between the probability and the binary outcome per person first. The change was **−0.013333** [−0.015644, −0.011428], from 0.033415 to 0.020082. The paired interval excludes zero. This is about a 40% reduction in squared probability error on these data. It is a different quantity from the fraction of changes detected.

The following table uses the original clock. AP is average precision, computed within participants, counting ties together and averaging across participants. TP and FP are pooled counts at each stated cutoff. The hourly denominator represents 14.65 hours of eligible opportunities. The last column gives median latency in seconds for true positives at 50%.

| Inputs and deadline | Brier | AP | TP / FP 50% | TP / FP 10% | FP / h 50% | Median s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Training frequency | 0.033746 | .035 | 0 / 0 | 0 / 0 | 0.00 | — |
| Previous two-sensor rule | 0.033415 | .157 | 0 / 4 | 22 / 111 | 0.27 | — |
| Waist, immediate | 0.026209 | .454 | 27 / 11 | 60 / 120 | 0.75 | 9.50 |
| Eight muscles, immediate | 0.023704 | .517 | 38 / 18 | 74 / 104 | 1.23 | 8.50 |
| Four motion sites, immediate | 0.020737 | .575 | 51 / 11 | 73 / 82 | 0.75 | 8.50 |
| **Both, immediate** | **0.020082** | .598 | **54 / 11** | 78 / 94 | 0.75 | 8.50 |
| Three networks, immediate | 0.019806 | .600 | 58 / 13 | 78 / 125 | 0.89 | 8.50 |
| Waist, delayed | 0.022229 | .540 | 44 / 11 | 74 / 103 | 0.75 | 23.50 |
| Eight muscles, delayed | 0.020593 | .611 | 53 / 20 | 85 / 99 | 1.37 | 23.50 |
| Four motion sites, delayed | 0.017847 | .672 | 64 / 14 | 85 / 82 | 0.96 | 22.51 |
| Both, delayed | 0.018296 | .657 | 65 / 16 | 85 / 82 | 1.09 | 23.50 |
| Three networks, delayed | 0.017039 | .693 | 73 / 22 | 92 / 118 | 1.50 | 23.50 |

**Timing and false alerts.** The extra 15 s yielded 11 more true positives at 50% for combined logistic regression and five more false positives. Its Brier change from immediate to delayed was −0.001786 [−0.003964, +0.000597]. This interval includes zero. Lowering the immediate cutoff to 10% produced 94 false alerts for 78 correct detections. In the highest probability bin of the primary model, mean predicted frequency was 92.7% and measured frequency 85.8%, weighting people equally.

**Timing sensitivity.** Moving the grid by 7.5 s without retraining gave a primary change of −0.012065 [−0.014153, −0.010162], again negative in ten people. The count at 50% changed from 54 correct and 11 false alerts to 50 and 13. The grid reuses the same sessions and people. The additional comparisons, including the neural model and the waist-only result, are descriptive.

**Limits.** Intervals use 10,000 paired resamples of people with seed 67101, holding fits fixed. Training sets overlap and the intervals omit training uncertainty. Exercise timing came from a laboratory protocol and can differ from actual movement. A one-site device was approximated using a specific waist-mounted accelerometer. This does not establish performance with a phone or other wearable, during rest or illness, or in everyday life. The system leaves activity changes under the user's control.

## Reproduction

Use the [private archive preparation](STAIRS.md#reproduce) and [exercise environment](EFFORT.md#reproduction-and-limits) with NumPy 2.5.5 and PyTorch 2.12.1 on CPU. Keep the cache outside the repository. The new estimator uses NumPy. The cross-check repeats training via PyTorch automatic differentiation.

```bash
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/effort_onset_score.py "$work/effort" --check
python tools/evidence/effort_onset_verify.py "$work/effort"
python -m pytest -q tests/test_effort_onset.py tests/test_rolling_effort.py
```

[Sequences](effort_onset_data.py) · [training](effort_onset_model.py) · [scoring](effort_onset_score.py) · [independent checks](effort_onset_verify.py) · [population weights](effort_onset_fit.json) · [full results](effort_onset_results.json)

Independent reconstruction of 7,030 windows agreed within 4.36 × 10⁻¹⁵ log₂ units. Logistic gradients were below 10⁻⁷ in absolute value. Repeating 66 network fits (two deadlines, three seeds and eleven training sets) changed parameters by at most 3.06 × 10⁻¹³. Separate computations checked average precision, Brier and log scores, every reported confusion matrix, calibration stratum, latency and paired interval. Synthetic tests change the held-out person's measurements and labels, remove future measurements, and shift channel gains.

## Five-second series in the browser

The [asset builder](effort_onset_assets.py) groups the same complete 16-issue strips as [study 66](ROLLING_EFFORT.md#continuous-replays-and-browser-inference), retaining at least five people per illustration. The ten groups have 54 memberships. Each point shows the participant mean of held-out estimates, with probability averaged after inference. The mean log ratios provide a separate illustration for sensor editing. Scoring these means with the population weights can give different answers. The groups were selected around known switches. They cannot estimate everyday prevalence.

The [JavaScript check](effort_onset_browser.py) evaluated 14,060 sequences, covering both clocks with held-person and population fits. Across 140,600 probabilities for five methods and two deadlines the largest discrepancy was 1.50 × 10⁻¹⁵. The viewer reveals the final three measurement bins and the later reading only after the additional 15 seconds.

```bash
python tools/evidence/effort_onset_assets.py --replay "$work/effort" --check
python tools/evidence/effort_onset_browser.py "$work/effort"
node tests/world_effort_onset.cjs
```
