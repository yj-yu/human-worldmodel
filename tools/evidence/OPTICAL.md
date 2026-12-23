# Can a watch learn when to discount movement?

The [advance plan](OPTICAL_PROTOCOL.md) was fixed in [1d1b055](https://github.com/yj-yu/human-worldmodel/commit/1d1b055). This first release freezes [the fitted selector](optical_fit.json) before evaluating any PPG-DaLiA labels. Its SHA-256 is `4e21f5b83fc09bfcc11e302eb64b0919db8d3109a5901d6d0cf1ac2c002c0ea7`. The primary question concerns transfer to that everyday dataset. The development results below cannot answer it.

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
