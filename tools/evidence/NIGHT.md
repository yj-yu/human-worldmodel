# Generating a night from lights out

[Gap sensitivity](NIGHT_GAPS.md) · [Anonymous mixture](NIGHT_MIX.md) · [Age reassignment follow-up](NIGHT_AGE.md) · [Locked comparison](NIGHT_PROTOCOL.md) · [Data checks](night_data.py) · [Fit](night_train.py) · [Parameters](night_fit.json) · [Generator](night_kernel.py)

## Reproduce locally

The data are from Kemp and colleagues, [Sleep-EDF Database Expanded 1.0.0](https://doi.org/10.13026/C2X676), via [PhysioNet](https://physionet.org/content/sleep-edfx/1.0.0/). The original database is available under [ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/). This analysis uses derived stage categories. Only the learned coefficients and aggregate counts are included here. Place the source files **outside the repository**. No signal files are needed. The optional download reads the checksummed source manifest, both workbooks, the Cassette annotations and only the placebo annotations for Telemetry.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python -m pip install numpy==2.5.5 scipy==1.18.1 xlrd==2.0.2 torch==2.12.1
python tools/evidence/night_data.py /tmp/sleep-edfx --fetch
python tools/evidence/night_train.py /tmp/sleep-edfx
pytest -q tests/test_night_kernel.py
```

Training checks the published parameters by default. Use `--write` to replace them in a separate checkout. We used Python 3.12, x86-64 CPU PyTorch and one thread. Numerical libraries and CPUs can affect the final digits. Prediction from the frozen parameters needs only NumPy.

The workbook assigns a lights-off clock time. A negative offset can occur when recording starts after lights out. We align on the nearest day, mark any initial gap as unscored and leave holes between annotations intact. The older Cassette slow-wave comparison continues to require contiguous files. The kernel processes a half-minute grid forward. Missing labels interrupt the input sequence. The first observed label after each such break initializes state, and its successor is the first possible target.

Of 78 training nights in 40 participants, one lacked 90% coverage of the first six hours. The 77 included nights have 55,392 scored half minutes in this interval. Using up to eight hours for fitting gave 73,841 targets with a known preceding stage, including a nominal awake state before the first epoch of a night. There is no participant-specific tuning. The direct transition fits target summed unweighted log loss plus a fixed penalty. For the neural comparator, padding only follows each valid run. The GRU resets between runs and never sees unobserved future labels. One recurrent training batch contains every run.

Published parameters are for a hypothetical process. No personal hypnograms or real-time sensor readings are supplied by the game.

## Frozen evaluation

[Fit at 12296e3](https://github.com/yj-yu/human-worldmodel/commit/12296e3e35033f545d2d2be7a6b527555540c4c2) · [Scoring code](night_study.py) · [All metrics](night_results.json) · [Score checks](../../tests/test_night_study.py)

Run `python tools/evidence/night_study.py /tmp/sleep-edfx` with the same inputs. This verifies the frozen fit digest before loading either evaluation sample. Reproduction took under a minute on one CPU thread here. The script does not fit any models. Use `--write` to emit the aggregate JSON.

The home test included 38 people, 75 nights, 53,936 of 54,000 labeled epochs and 53,878 targets. Hospital evaluation included 22 people, one placebo night each, 15,721 of 15,840 labeled epochs and 15,693 targets. Missing epochs and the first label following each gap are omitted from conditional forecast errors. The first label can still enter an occupancy target. A switch requires two adjacent measured epochs.

### What moved

Each row gives the average of person scores, weighting nights equally within a person. Conditional log loss uses natural logs. The occupancy energy score compares distributions of 60-dimensional vectors in minutes. It is not an estimate of minutes incorrectly labeled. The last two columns concern adjacent stage switches across the six hours. Every metric is better when lower except the mean number of simulated switches, which should be compared to **93.88** at home and **92.09** in hospital, measured on the same available positions.

| Sample | Method | Log loss | Brier | Energy | Switch CRPS | Mean switches |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Home | Clock | 1.37773 | 0.68959 | 46.114 | 382.383 | 484.23 |
| Home | Chain | 0.48407 | 0.22823 | 38.863 | 21.416 | 79.72 |
| Home | Duration | 0.42283 | 0.20489 | 37.454 | 19.398 | 78.70 |
| Home | Memory | 0.41405 | 0.20191 | 37.303 | 19.365 | 79.66 |
| Home | GRU | 0.41335 | 0.20149 | 37.212 | 19.244 | 81.10 |
| Hospital | Clock | 1.34174 | 0.68234 | 47.484 | 381.619 | 481.65 |
| Hospital | Chain | 0.46716 | 0.22475 | 41.537 | 19.428 | 79.15 |
| Hospital | Duration | 0.39841 | 0.19525 | 38.895 | 17.578 | 78.24 |
| Hospital | Memory | 0.38923 | 0.19157 | 38.659 | 17.532 | 79.23 |
| Hospital | GRU | 0.38951 | 0.19142 | 38.400 | 17.411 | 80.70 |

Primary contrast **Memory minus Duration** with descriptive paired 95% participant bootstrap intervals, number improved and Monte Carlo standard error where relevant. These intervals do not include uncertainty from fitting, finite path simulation or choosing a dataset.

| Sample | Score | Difference | Interval | Improved | MC SE |
| --- | --- | ---: | --- | ---: | ---: |
| Home | Log loss | −0.00879 | [−0.01053, −0.00692] | 36/38 | — |
| Hospital | Log loss | −0.00918 | [−0.01300, −0.00477] | 19/22 | — |
| Home | Energy | −0.151 | [−0.229, −0.070] | 26/38 | 0.027 |
| Hospital | Energy | −0.236 | [−0.378, −0.088] | 15/22 | 0.026 |
| Home | Switch CRPS | −0.033 | [−0.110, +0.056] | 26/38 | 0.051 |
| Hospital | Switch CRPS | −0.046 | [−0.192, +0.120] | 16/22 | 0.050 |

The larger occupancy gain came from replacing Chain with Duration (−1.408 and −2.643). The additional three timescales reduced conditional log loss by about 2% and occupancy energy by less than 1% in each sample. The neural comparator also improved on Duration in aggregate, with the lowest mean occupancy energy among these five. We did not set a superiority test between Memory and GRU. Evidence for fewer errors in the simulated switch count was weak. Even though Clock puts 169.5 minutes into stage 2 at home, close to 166.6 observed, it switches more than five times as often as recorded.

### What failed to carry over

In the complete-record subset, home (32 people, 51 nights) energy difference was −0.123 [−0.223, −0.018], improving 21 of 32. Hospital (12 people) energy difference was −0.059 [−0.271, +0.132], improving **5 of 12**. The hospital log-loss difference in these same people was −0.01068 [−0.01476, −0.00645], improving 11 of 12. The full and complete-record analyses compare different subsets of people as well as positions. Missing annotations cannot be identified as the cause.

In hospital Memory generated 32.6 minutes of stages 3+4 against 65.6 observed, and 62.2 minutes awake against 41.1. GRU generated 37.6 minutes of 3+4. One relative score improving did not give absolute calibration. The collection setting, scoring and participant mix differ. These results give no clinical reference ranges or basis for inferring an individual's sleep stages. The next useful test is whether an additional feature predicts who differs **within** a setting, separately from correcting its overall average.
