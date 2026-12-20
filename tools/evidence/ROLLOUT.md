# Joint pulse and glucose rollouts

[Protocol](https://github.com/yj-yu/human-worldmodel/blob/6846fea/tools/evidence/ROLLOUT_PROTOCOL.md) · [Implementation](https://github.com/yj-yu/human-worldmodel/commit/58fc720) · [Full training fit](rollout_fit.json)

## Source, changes and reuse

The full fit derives from Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik, Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek, [Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database (BUT CGM), version 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Please keep this attribution with the derived parameters.

We reconstructed pulse from successive QRS positions, summarized sensor channels in five-minute bins, encoded past observations and logs with availability indicators, and trained two GRUs and direct ridge regressors. Only aggregated parameters, training metadata and training losses are in the full fit. The linear models stored alongside the GRUs omit the movement and sleep channels for the transfer comparison. The recurrent weights were trained with random masks including complete schedules. No transfer cohort entered this fit.

The frozen file SHA256 is `e0168d7c928e8c64b10d7a0d537e78d8d6e829871a762359ebc8296be73e30af`. The model is experimental. It has no individual clinical or causal interpretation.

## Held-out people

[Grouped results](rollout_scores.json) · [Exploratory follow-up plan](ROLLOUT_FOLLOWUP.md)

The 56 people supplied 22,006 eligible origins from 60 sessions. From the same recorded history, the schedule-conditioned GRU had smaller participant-weighted error than the GRU with its future event channels masked. The prespecified normalized score fell from 0.60124 to 0.54436. The difference was −0.05688 (95% participant bootstrap interval −0.06604 to −0.04817) with 54 of 56 improving. The ridge model also gained about 0.058 from the schedule.

| Mean absolute error, three horizons | Glucose (mg/dL) | Pulse (bpm) |
|---|---:|---:|
| Last reading | 14.36 | 11.23 |
| Ridge, unknown schedule | 11.87 | 10.16 |
| Ridge, full schedule | 11.43 | 8.75 |
| GRU, unknown schedule | 11.40 | 9.49 |
| GRU, activity and sleep only | 11.35 | 8.17 |
| GRU, meals only | 10.94 | 9.37 |
| GRU, all timings but no doses | 11.09 | 8.12 |
| GRU, full schedule | 10.93 | 8.14 |
| GRU, future meals delayed 15 min | 11.01 | 8.17 |

The input is the **realized** schedule revealed one bin at a time. Neither unanticipated plans nor free-living counterfactuals were validated. All intervals keep the overlapping training fits fixed and sample people, not forecast times. These are estimates for the source cohort under its measurement coverage.

## Exercise and hidden differences in interval coverage

The [second analysis](ROLLOUT_FOLLOWUP.md) was planned after seeing the marginal and two-hour schedule results. Its [results](rollout_audit.json) are exploratory. The paired difference in schedule benefit between the two methods, (F−H) for GRU minus (F−H) for ridge, was +0.00112 [−0.00206, +0.00421]. This is inconclusive.

| 60-minute forecast | People | Windows | Pooled coverage | Stratified coverage | Pooled total width | Stratified total width |
|---|---:|---:|---:|---:|---:|---:|
| Pulse during activity | 54 | 845 | 58.5% | 87.9% | 37.7 bpm | 71.3 bpm |
| Pulse after activity | 56 | 836 | 75.7% | 88.9% | 37.7 bpm | 54.0 bpm |
| Pulse during sleep without activity | 56 | 7,211 | 97.5% | 89.8% | 37.7 bpm | 15.2 bpm |
| Pulse, all windows | 56 | 22,006 | 89.9% | 89.6% | 37.7 bpm | 33.5 bpm |
| Glucose, meal by endpoint | 56 | 5,133 | 79.6% | 89.8% | 49.1 mg/dL | 67.6 mg/dL |
| Glucose, all windows | 56 | 22,006 | 90.0% | 90.1% | 49.1 mg/dL | 47.8 mg/dL |

We changed the calibration radii using held-out calibration people. The point predictions did not change. Differences in exercise, meal and sleep coverage offset each other. For 60-minute pulse, the stratified minus pooled mean interval score was −5.98 bpm [−7.04, −4.86]. Width is penalized alongside misses. At 120 minutes, coverage during activity remained **84.5%** even with a 75.1 bpm mean width. That level of uncertainty rules out a reliable individualized reading.

## Fixed-weight transfer to wrist rates and a different CGM

[Transfer results](rollout_transfer.json). The available schedule in BIG IDEAs contains meals. No exercise or sleep channels were supplied. We masked those channels across both history and future, including in the companion linear comparison. Of 16 records, one lacked a standard food-log header. The other 15 people contributed 3,795 windows. Among 5,850 possible origins 1,363 lacked a last pair, 268 had short histories and 424 lacked at least one requested endpoint. The logs yielded 109 in-span entries with incomplete doses. We retained their timestamps. The change from beat-derived to wrist HR and different sensor recording precision are additional sources of shift.

| Method | Glucose MAE (mg/dL) | Pulse MAE (bpm) |
|---|---:|---:|
| Last reading | 13.91 | 10.06 |
| Ridge, unknown future | 13.36 | 8.71 |
| Ridge, recorded meals | 13.07 | 8.73 |
| GRU, unknown future | 12.65 | 8.31 |
| GRU, meal timing | 12.39 | 8.28 |
| GRU, recorded meals | 12.07 | 8.33 |
| GRU, future meal records 15 min later | 11.97 | 8.34 |

The weighted joint change was −0.01390 [−0.02106, −0.00655], 13/15 improving. Glucose changed by −0.58 [−0.84, −0.31] mg/dL and pulse by +0.02 [−0.07, +0.11] bpm. Nutrient inputs added a further −0.32 [−0.50, −0.14] mg/dL versus timing alone. Here the scheduled meal delay **lowered** glucose error by 0.10 [0.04, 0.17] mg/dL. Both the location of the meal in time and losing events at the far edge of the window can influence this comparison. It does not measure a physiological delay. This is a different task from [the isolated-meal transfer study](SENSOR_LEARNING.md), including overlapping meals and changing activity. Both sources have appeared in other analyses in this repository.

These aggregate transfer comparisons use Cho, Kim, Bent and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, under the [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). We aligned local times, aggregated numeric EGV and pulse values, and scored the fixed predictions. No BIG IDEAs records entered the fit.

## High step counts in an independent watch dataset

[Commit specifying the test](https://github.com/yj-yu/human-worldmodel/blob/cdabce5/tools/evidence/HUPA_PROTOCOL.md) · [Results](rollout_hupa.json) · [Primary code](rollout_hupa.py) · [Second implementation](rollout_review.py)

The HUPA-UCM source contains both interpolated tables and raw watch exports. We used the latter and identified 41,461 eligible times across 25 people. For the main 60-minute comparison, 23 people had at least five high-step endpoints. These people contributed 40,858 times, of which 1,182 ended with at least 300 steps in five minutes. The two sides of each comparison use the same people and equal participant weights.

**The pulse-only estimate missed the active windows disproportionately.** Marginal 90% coverage was 89.74%. During high-step periods it was 26.93%, a difference of −62.81 percentage points (fixed-fit, participant-resampled 95% interval −69.31 to −56.32). Coverage fell for all 23 people. This comparison uses the clock and pulse history only, a deliberate missing-modality stress test of the frozen model. Each radius was calibrated using other people from this cohort. These are not unmodified Brno intervals.

| At 60 min | People | MAE overall / high (bpm) | Coverage overall / high | High minus overall (points) |
|---|---:|---:|---:|---:|
| Pulse history | 23 | 8.44 / 27.30 | 89.7% / 26.9% | −62.8 |
| Hold last pulse | 23 | 9.14 / 23.66 | 90.1% / 53.0% | −37.2 |
| Also include sparse historic CGM | 21 | 8.36 / 28.04 | 89.7% / 30.8% | −58.9 |
| Reveal realized high-step labels as walking | 23 | 7.95 / 11.12 | 90.0% / 78.8% | −11.2 |

* The simpler last-reading forecast had lower MAE in the high-step subset, despite worse overall accuracy. Changing the threshold to 200 or 400 steps per five minutes gave gaps of −46.55 and −65.71 points, with 25 and 12 people respectively.
* Revealing realized activity is an oracle sensitivity analysis. Giving the pulse-only forecast a separate calibration radius chosen by the **actual target step count** raised high-step coverage to 89.8% and increased mean total width from 36.8 to 89.6 bpm. The point forecast stayed unchanged. That label is generally unknown in advance.
* The [Spanish study](https://doi.org/10.1016/j.dib.2024.110559) uses a different device, population and activity definition from BUT CGM. Step counts can miss exercise such as cycling. Watch HR and steps are separate exports from one device with proprietary processing. The study tests an error pattern under domain shift. It cannot justify treatment or exercise decisions.
* A second implementation rebuilt watch bins, used a shifted calendar with an explicit midnight endpoint, computed GRU gates in double precision and used weighted inverted-CDF quantiles. It checked the 41,461 eligible times and the primary sample sizes, paired direction, MAEs, widths and coverage. Its first calendar ended one bin too early for ten sessions. Including the right endpoint resolved that discrepancy without changing the original analysis.

The watch results derive from J. Ignacio Hidalgo, Jorge Alvarado, Marta Botella, Aranzazu Aramendi, J. Manuel Velasco and Oscar Garnica, [HUPA-UCM Diabetes Dataset v1](https://doi.org/10.17632/3hbcscwz44.1), Mendeley Data (2024), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Original time series, treatment data and participant estimates are not redistributed. We aggregated the raw watch exports by clock time, evaluated the already frozen predictions and used only prior raw historic glucose in the indicated sensitivity check.

[Can an interval adapt to activity before the future is known?](ACTIVITY.md) We tested a learned history-based scale in two additional datasets. See the paired results and source terms there.

## Reproduce the calculations

Use Python 3.12 and a private workspace **outside** the repository. Read the respective data and license terms before downloading. The Brno and Duke commands verify the pinned manifests and selected file hashes. The HUPA-UCM commands hash canonical member names and contents because ZIP metadata may change. Only the model trained on Brno enters the shared checkpoint.

```sh
python -m pip install numpy==2.5.5 pandas==3.1.2 pytest
python -m pip install --index-url https://download.pytorch.org/whl/cpu torch==2.12.1+cpu
umask 077
work="$(mktemp -d)"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/rollout_train.py "$work/brno" "$work/folds" --jobs 3 --download --check
python tools/evidence/rollout_score.py "$work/brno" --folds "$work/folds" --check
python tools/evidence/rollout_audit.py "$work/brno" "$work/folds" --check
python tools/evidence/rollout_score.py "$work/duke" --external --download --check
curl -fsSL 'https://data.mendeley.com/public-api/zip/3hbcscwz44/download/1' -o "$work/hupa.zip"
python tools/evidence/rollout_hupa.py "$work/hupa.zip" --check
python tools/evidence/rollout_review.py "$work/hupa.zip"
python -m pytest tests/test_sensor_rollout.py
```

Omit `--download` when replaying local files. The full experiment used Python 3.12.14 on CPU, three concurrent one-thread fits, 16 epochs per seed and two seeds per fold. Two executions took 162 and 157 seconds for loading and fitting after download. The eight JSON fit files matched byte for byte, and both executions reproduced the group and calibration summaries. Different numerical libraries or CPU architectures can affect strict byte comparisons. Scratch fold weights are for local evaluation. No source rows are required to inspect the public summaries.
