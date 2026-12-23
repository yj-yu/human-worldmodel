# Can a watch learn when to discount movement?

The [advance plan](OPTICAL_PROTOCOL.md) was fixed in [1d1b055](https://github.com/yj-yu/human-worldmodel/commit/1d1b055). Commit [9c79c95](https://github.com/yj-yu/human-worldmodel/commit/9c79c95) froze [the fitted selector](optical_fit.json) before evaluating any PPG-DaLiA labels. Its SHA-256 is `4e21f5b83fc09bfcc11e302eb64b0919db8d3109a5901d6d0cf1ac2c002c0ea7`. The primary question concerns transfer to that everyday dataset. [The independent test](#transfer-to-daily-activities) found higher error for the learned choice than for both simple rules.

[Bilingual six-page draft with activity contrasts](https://yj-yu.github.io/human-worldmodel/research/wrist.html) · [offline copy](../../docs/research/wrist.html). Run `python tools/evidence/optical_paper.py` to check the locked inputs and prose against the saved file. Use `--write` to refresh its two editions after reviewing changes.

## Exercise development check

The learned selector increased mean absolute error by **1.77 bpm** against the largest optical peak. Five of eight people improved, but individual differences ranged from −8.32 to +31.01 bpm. A constant set to the training median had far less error than any spectral rule. These simple signal estimators are unreliable in this setting.

| Eight held-out people, 19 recordings | MAE (bpm) | Mean signed error (bpm) | Absolute error >10 bpm |
| --- | ---: | ---: | ---: |
| Largest optical peak | 47.72 | −0.71 | 72.28% |
| Always discount motion | 52.16 | +25.75 | 72.11% |
| Learned choice | 49.50 | +2.13 | 73.70% |
| Training median | 23.88 | −4.85 | 69.85% |

Each person was held out once, including all their recordings, while the other seven supplied the training data. Means give equal weight to people and then to recordings per person. The learned choice changed 667 of 3,320 windows (20.75% with these weights). The separate full fit uses 1,872 windows with candidate peaks over 5 bpm apart.

| Paired difference in MAE (bpm) | Mean | Participant bootstrap 95% interval |
| --- | ---: | ---: |
| Learned − optical | +1.77 | −4.50 to +10.76 |
| Learned − discount | −2.66 | −13.88 to +7.93 |
| Discount − optical | +4.43 | −10.01 to +24.13 |

All three descriptive intervals include zero. The folds share fitting data and only eight people contribute. Windows overlap by six seconds. The 10,000 paired resamples treat people as the sampling units. Moving the ECG windows by −1 or +1 s gave learned minus optical differences of +2.01 (3,301 pairs) and +2.00 bpm (3,320 pairs) respectively. Neither shift resolves the uncertainty.

| Exercise | People | Windows | Optical MAE | Discount MAE | Learned MAE | Median MAE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cycling, high resistance | 3 | 631 | 47.80 | 18.82 | 44.68 | 16.52 |
| Cycling, low resistance | 5 | 868 | 33.23 | 22.11 | 31.63 | 13.72 |
| Running | 5 | 729 | 50.81 | 60.62 | 52.30 | 26.57 |
| Walking | 6 | 1,092 | 53.50 | 70.29 | 53.15 | 21.00 |

These are descriptive strata with different participants. Discounting a coincident peak can remove the pulse as well as motion. A 1 bpm search grid comes from zero padding. Eight seconds of measurement still limits frequency resolution. The [protocol paper](https://doi.org/10.3390/data2010001) also documents device alignment and drift. Apparent differences between activities do not isolate a mechanism.

## Reproduce the frozen fit

Use Python 3.12, NumPy and the optional WFDB reader (tested with NumPy 2.5.5 and wfdb 6.3.0). Keep the [PhysioNet exercise archive by Jarchi and Casson](https://doi.org/10.13026/c2pq1x) in an external directory. The command checks all 59 entries against the pinned manifest. It skips one text annotation and uses 11,388 annotated R peaks. Twelve of 3,332 unshifted windows lacked complete sensor data. No further exclusions applied to these windows.

```sh
python -m pip install "numpy==2.5.5" "wfdb==6.3.0"
python tools/evidence/optical_fit.py /tmp/hwm-pulse --download --check
python -m pytest -q tests/test_optical.py
```

Omit `--download` to use an existing `wrist.zip`. Omit `--check` only to regenerate the two JSON files. [All aggregate scores](optical_exercise.json) include the offset checks and activity strata. The browser requires no WFDB installation. These tests estimate a rate during a window. The work offers no validation for a commercial watch, an individual heart model or a medical decision.

## Transfer to daily activities

The [exercise model and internal scores](https://github.com/yj-yu/human-worldmodel/commit/9c79c956fca5a03206c2d21cf8cf161da12a4413) were pushed before computing any external scores. We applied that single fit without updating its weights or decision rules. On [PPG-DaLiA](https://doi.org/10.24432/c53890), **the learned choice increased MAE by 0.52 bpm** relative to the optical rule. The paired participant interval was +0.14 to +0.93 bpm. It also lost to the fixed motion discount. Both planned learning hypotheses failed.

| Everyday activities, 15 people | MAE (bpm) | Mean signed error (bpm) | Absolute error >10 bpm |
| --- | ---: | ---: | ---: |
| Largest optical peak | 17.96 | −14.38 | 39.95% |
| Always discount motion | 16.30 | −8.82 | 35.57% |
| Learned choice | 18.48 | −15.65 | 40.15% |
| Exercise training median | 23.47 | +14.16 | 81.15% |

| Paired difference in MAE (bpm) | Mean | Participant bootstrap 95% interval | People with lower MAE¹ |
| --- | ---: | ---: | ---: |
| Learned − optical (primary) | +0.52 | +0.14 to +0.93 | 4/15 |
| Learned − discount | +2.17 | +0.56 to +3.98 | 4/15 |
| Discount − optical | −1.66 | −3.16 to −0.28 | 10/15 |

¹ Counts people for whom the first method had lower MAE. No ties occurred. The learned rule changed 3,261 of 64,697 windows (5.00% when participants receive equal weight), down from 20.75% in the internal check. The fixed discount improved walking by 4.25 bpm and worsened sitting by 1.85 bpm relative to optical. A global benefit can still reverse inside activities.

| Midpoint activity | People | Windows | Optical MAE | Discount MAE | Learned MAE | Median MAE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Transition | 15 | 17,495 | 21.96 | 19.34 | 22.50 | 19.72 |
| Sitting | 15 | 4,573 | 2.83 | 4.69 | 2.83 | 42.95 |
| Stairs | 15 | 3,242 | 37.00 | 33.02 | 39.93 | 21.51 |
| Table soccer | 15 | 2,316 | 29.18 | 27.16 | 29.24 | 20.77 |
| Cycling | 15 | 3,478 | 29.40 | 23.35 | 31.09 | 23.11 |
| Driving | 15 | 6,846 | 12.62 | 12.41 | 12.76 | 22.23 |
| Lunch break | 14 | 13,550 | 12.99 | 12.19 | 13.07 | 23.51 |
| Walking | 14 | 4,696 | 28.95 | 24.70 | 29.92 | 14.89 |
| Working | 14 | 8,501 | 8.35 | 9.50 | 8.50 | 28.68 |

**Interpretation.** Negative bias indicates underestimation. Activity strata are descriptive. Timing, site, device, conditioning, population, activity mix and reference definitions change together. This comparison cannot isolate why transfer failed. In both datasets, 8 s windows start every 2 s. The 64,697 rows represent 15 independent participant series at most. Intervals condition on the particular fitted model. No multiple-comparison adjustment was made. These simple single-window baselines do not establish the accuracy of any commercial watch.

**Synchronization.** Every participant's synchronized BVP (64 Hz) and acceleration (32 Hz) yielded exactly the number of whole windows in the supplied ECG-derived label sequence. All windows passed the checks, including all 2,622 from the released portion of S6. The 4 Hz activity at second 4 of each window was used only to report strata. The study defines labels by averaging instantaneous rate. As a time-base check we separately computed rates from complete intervals among 192,229 R peak entries at 700 Hz, counting four repeated timestamps once each. The absolute difference from published labels had median 0.094 bpm, mean 0.325 and 95th percentile 1.258. In 75 windows the difference exceeded 10 bpm. This diagnostic cannot prove exact beat alignment. The published labels were unchanged for every evaluation.

**Reproduction.** Download the [UCI record](https://archive.ics.uci.edu/dataset/495/ppg+dalia) outside the checkout. Use the wrapper zip, its inner `data.zip` or `-` for stdin. The [reader](optical_archive.py) checks the SHA-256 of the 2,864,337,783-byte inner zip before parsing numeric buffers. It never unpickles or executes the recording files. Allow several GB of free memory. A pipe also buffers the complete zip in memory. No other datasets, ML frameworks or fitted objects are required.

```sh
curl --http1.1 -fL 'https://archive.ics.uci.edu/static/public/495/ppg+dalia.zip' -o /tmp/hwm-pulse/ppg-dalia.zip
python tools/evidence/optical_dalia.py /tmp/hwm-pulse/ppg-dalia.zip --check
python -m pytest -q tests/test_optical.py tests/test_optical_daily.py
```

[Full aggregate results](optical_daily.json) use NumPy PCG64 seed 84272 for 10,000 paired resamples. Credit to Reiss, Indlekofer and Schmidt, PPG-DaLiA, UCI Machine Learning Repository (2019), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with the protocol by Reiss, Indlekofer, Schmidt and Van Laerhoven in [Deep PPG](https://doi.org/10.3390/s19143079). Derived outputs are our own analysis. No participant recordings or individual trajectories are distributed.

## Interactive comparison

In the [home scene](../atlas/HOME.md#wristwatch-and-motion), **H** opens a wristwatch. The activity menu reproduces the three methods’ group summaries above. Its exercise row uses held-out people. Its everyday rows use the fixed exercise fit. Each row reports mean absolute error, so the sign of a change cannot be inferred from an individual bar.

The live dial uses a separate **synthetic** example. The simulator provides a breathing rate and pulse rate for a selected minute. Four pulse harmonics, breathing modulation, a user-specified interfering rhythm with a harmonic, deterministic interference and drift generate 256 optical samples. The same interfering rhythm drives three synthetic acceleration axes. The browser computes the three frequency estimates using the same detrending, frequency grid, scoring and frozen coefficients as the offline analysis. The direct Fourier sum and the offline FFT are checked against each other. All three estimates use the complete eight seconds even when the cursor is near the start. Replaying the window illustrates timing without streaming new estimates.

This is a controlled way to demonstrate frequency overlap. The waveform shape, optical coupling, arm motion, fit of the strap and the response of the body are unvalidated. The dial uses no participant signals. Comparing its error with group errors cannot validate it or establish individual accuracy.

## What can a better choice achieve?

**Exploratory diagnostic after the external test.** A learner restricted to two peaks can only be as good as the closer one. With positive weights `w` summing to 1, reference `y` and output `q` chosen separately from `u` or `v` in each window, the smallest attainable sample MAE is

    sum w × min(|u − y|, |v − y|) ≤ sum w × |q − y|.

This lower bound is exact on these samples because knowing the reference would let us choose the closer candidate in every window. It is unavailable to an actual estimator. It also bounds any selector using context, including a history of past windows, as long as its final prediction must equal one of these two candidates. An interpolator, a tracker allowed other rates or different preprocessing can go below it.

| Participant-weighted measure | Exercise | Daily |
| --- | ---: | ---: |
| Best possible two-peak choice, bpm | 35.80 | 12.46 |
| Best possible with optical forced when separation ≤ 5 bpm | 36.12 | 12.85 |
| Learned error above this restricted minimum, bpm | 13.38 | 5.63 |
| Training median MAE, bpm | 23.88 | 23.47 |
| Both peaks within 10 bpm | 13.20% | 54.39% |
| Only optical within 10 bpm | 14.53% | 5.66% |
| Only discount within 10 bpm | 14.69% | 10.04% |
| Neither within 10 bpm | 57.58% | 29.91% |

In these exercise recordings **no two-peak choice can beat the training median overall**, even with the reference in hand. This also holds for six of eight people individually and for each of the four activity aggregates. In daily life the minimum drops below the training median overall. It remains above the median’s error in walking, stairs and table soccer. The simple median sets a sample-specific error scale and does not track fluctuations.

The raw counts with both candidates over 10 bpm away were 1,837 of 3,320 and 19,272 of 64,697. Percentages use the original participant and recording weights. These limits condition on the observed sensor signals, annotations and extraction, without generalizing to another device, another reference or a population. A direct Fourier calculation independently reproduced both minima and counts. The floor was not a planned hypothesis and changes none of the original scores.

[Detailed aggregate limits](optical_limits.json). Reproduction uses the same local files and checks the published overall and activity-level statistics before computing bounds.

```sh
python tools/evidence/optical_limits.py /tmp/hwm-pulse/wrist.zip /tmp/hwm-pulse/ppg-dalia.zip --check
python -m pytest -q tests/test_optical_limits.py
```
