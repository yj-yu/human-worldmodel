# The added value of a late food entry

[Illustrated draft](https://yj-yu.github.io/human-worldmodel/research/arrival.html) · [Tables and figures](arrival_paper.py) · [Plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/8fe7b34bf45f11a1763d3347a2fd50bbb436dc56/tools/evidence/ARRIVAL_PROTOCOL.md) · [Training receipt](https://github.com/yj-yu/human-worldmodel/blob/bba74932b86b1fa1e107ce48a1086d1107cbbaab/tools/evidence/arrival_fits.json) · [Complete results](https://github.com/yj-yu/human-worldmodel/blob/484572f89642bd35cc18acfbdc74043072ac2f05/tools/evidence/arrival_results.json) · [Why did the comparison reverse?](ARRIVAL_SHIFT.md) · [Dose information and personal response](ARRIVAL_PAIR.md) · [한국어](../../docs/54-learning.md)

Imagine a diary reports at 08:30 that a meal started at 08:00. Several sensor readings have already arrived. Does the entry help predict the sensor value for the bin ending at 09:00? We simulated this reporting delay in two studies without access to true delivery times. These are retrospective predictions. The times in this example are illustrative.

**Using the original meal time reduced absolute glucose error relative to omitting the entry in both studies.** Treating the entry as a new meal instead gave a worse result in Brno but a better one at Duke. We would not set a clock correction from these results. The two sites had different sensors and populations and could also differ in intake timing, diary habits or the speed of the response.

## What the model learns

A single transition is shared over the entire recording. At each five-minute step, the model integrates carbohydrate, fat and protein input into short, intermediate and long delay filters. It also integrates activity and sleep. A gated recurrent cell uses those features, the clock, the availability of the logs, the most recent glucose and pulse, their ages and slow averages to produce the next state's prediction. A readout predicts a location and a positive scale for each signal. If a sensor measurement arrives, a second gated cell takes the signed and absolute discrepancies and two measurement indicators. It updates the state for the next bin. Predictions never become measurements.

Each network has two 24-dimensional gated cells and a four-output readout. The fits minimize Laplace loss over branches extending two hours without new observations, plus a one-step loss in the observed stream. Both tasks use the same weights. The observation update sees each measurement after its corresponding one-step prediction. There is no text, food identity, individual identifier or scenario index. The fixed delay filters are features of the predictor. They have no direct interpretation as anatomical compartments. [Equations, channel order and sampling](ARRIVAL_PROTOCOL.md#state-and-training)

We trained on 22,006 rolling origins before exclusions, with 173,604 chronological bins from 56 people in 60 recordings. A participant's repeat recordings stay in the same fold. For seven folds we excluded the evaluation group and the next group and trained on the remaining 40 people. Both initializations of each model were scored together. A separate pair fitted to all 56 was applied to the 15 recordings at Duke, including 14 people meeting the meal-specific criteria. Neither cohort is new to this project. We froze the plans after checking support and froze all fit checksums before scoring the delayed messages.

## A matched comparison at 30 minutes

- **Replay** restores the state before the entry, supplies the entry and processes all intervening measurements in order. Its state at issue matched the state obtained with the message on time. We evaluated the current forecast only. An archived forecast would remain unchanged.
- **Omit** retains the same sensor history and other diary bins. It removes just that entry.
- **Now** issues from Omit with those same grams supplied from the current time. It has no future diary. A duration of 15 minutes is assumed everywhere. The alternative can change the size and shape of the predicted response.

We selected one start per occupied five-minute bin with ≥10 g carbohydrate and complete nutrients within the specified limits. At issue we required ≥18 of the preceding 24 bins per sensor, including both values in the last bin. We checked the remaining [eligibility criteria](ARRIVAL_PROTOCOL.md#sources-and-eligible-starts) using only the prefix. This yielded 2,639 Brno and 295 Duke issues. We scored available outcomes separately.

| 30 minutes after receipt | Brno, 56 people | Duke, 14 people |
|---|---:|---:|
| Scored glucose readings | 2,590 | 293 |
| Replay MAE, mg/dL | 16.037 | 20.158 |
| Omit | 16.609 | 23.336 |
| Now | 16.534 | 18.805 |
| Last observed glucose | 21.050 | 21.394 |
| [Original GRU](ROLLOUT.md), Replay | 16.433 | 21.074 |
| **Replay − Omit** | **−0.572 [−0.885, −0.255]** | **−3.178 [−4.696, −1.932]** |
| People with smaller Replay error than Omit | 40 / 56 | 13 / 14 |
| Replay − Now | −0.497 [−0.781, −0.208] | +1.353 [+0.395, +2.327] |
| People with smaller Replay error than Now | 40 / 56 | 1 / 14 |
| Replay − original GRU Replay | −0.396 [−0.674, −0.108] | −0.916 [−1.596, −0.178] |
| Replay − last observed | −5.013 [−5.744, −4.328] | −1.236 [−3.479, +0.934] |

Each participant has equal weight after averaging available absolute errors over their issues. Paired 95% percentile intervals use 10,000 draws of participants with the fits fixed. The primary Replay − Omit changes for the two separate seeds were −0.547 and −0.563 in Brno, −3.352 and −2.978 at Duke. Dropping one person at a time gave ranges of −0.632 to −0.521 and −3.498 to −2.556, respectively. The mean absolute changes in forecasts were 4.730 and 6.730 mg/dL.

- When there was no other food entry after this one through issue, the main contrast was −0.676 in Brno and −3.237 at Duke (2,191 and 272 scored). Without food in the two hours before the initial bin the changes were −1.061 and −3.976 (1,365 and 186 scored).
- The original two-hour GRUs also gave opposite signs for Replay − Now (−0.579 and +1.518). These networks receive the dose as a single onset. The comparison of architectures includes different training objectives, histories and representations.
- For **pulse**, Replay − Omit was −0.029 [−0.088, +0.032] bpm in 2,601 scored Brno issues and −0.039 [−0.226, +0.207] in 286 Duke issues. A smaller glucose error does not demonstrate better prediction of pulse or of unmeasured body states.

### Nominal 90% sensor intervals

Intervals for future values can cover more observations simply by getting wider. The model averages the two locations and scales and uses a single Laplace distribution. The following coverage and mean **full widths** concern the glucose predictions above. They describe empirical inclusion, without a coverage guarantee.

| Input | Brno covered | Width (mg/dL) | Duke covered | Width (mg/dL) |
|---|---:|---:|---:|---:|
| Replay | 91.7% | 72.10 | 85.8% | 73.42 |
| Omit | 82.8% | 58.85 | 64.6% | 52.26 |
| Now | 94.4% | 84.48 | 90.1% | 85.84 |

### What happens if entries arrive later?

Hold the same 2,340 Brno and 271 Duke starts with a scorable 30-minute glucose target at **every** simulated delay. Numbers below are changes in absolute error (mg/dL) relative to the indicated comparator. The delay runs from the start of the recorded bin. The target moves with the issue time. Each interval begins with a different amount of sensor history and ends at a different point after the entry.

| Delay | Brno vs Omit | Duke vs Omit | Brno vs Now | Duke vs Now |
|---|---:|---:|---:|---:|
| 5 min | −3.302 | −0.760 | −0.042 | +0.034 |
| 15 min | −2.512 | −2.145 | +0.068 | +0.090 |
| 30 min | −0.649 | −3.314 | −0.475 | +1.433 |
| 45 min | −0.155 | −0.832 | −1.201 | +0.064 |
| 60 min | −0.094 | −0.177 | −1.995 | −0.547 |
| 90 min | −0.081 | +0.110 | −2.223 | −2.670 |

For example, after 90 minutes in Brno, replaying the food at the original time looked substantially better than adding it now, with very little improvement over omission. The matched interval versus Omit was −0.169 to +0.013 mg/dL. The full report includes outcomes for delays selected separately and for all four leads. A simulated delay is not a biological latency.

### Outside this selection

At half-hourly issues with the same sensor-history rule and **no meal requirement**, we compared no future log with retrospective revelation of available schedules. The previous diary remained available in both. Here there were 24,083 Brno issues and 4,256 Duke issues. These include the first day of each recording.

| Signal and place | No new entries, MAE at +30 / +60 / +120 | Reveal available future entries | Original GRU with those entries |
|---|---:|---:|---:|
| CGM in Brno (mg/dL) | 10.29 / 11.34 / 12.27 | 10.12 / 10.82 / 11.52 | 10.21 / 11.01 / 11.82 |
| CGM at Duke (mg/dL) | 10.45 / 13.15 / 14.88 | 10.29 / 12.60 / 14.11 | 10.33 / 12.39 / 13.89 |
| Pulse in Brno (bpm) | 8.08 / 9.62 / 11.10 | 7.71 / 8.92 / 10.11 | 7.39 / 8.25 / 8.98 |
| Pulse at Duke (bpm) | 7.50 / 8.11 / 9.11 | 7.55 / 8.20 / 9.13 | 7.59 / 8.21 / 9.06 |

In Brno the original GRU remained more accurate on pulse with the schedule revealed. At Duke, which supplied food information only, revealing entries made pulse prediction slightly worse on average at 30 and 60 minutes. Some of these future entries may become known only when the outcome has already been measured. They cannot be used to claim online performance.

## Prior evidence

- In a study with 60 people in Japan, 75% of entries were recorded within **six hours** of meal start ([Fukuo et al.](https://doi.org/10.1016/j.jada.2009.04.013), abstract). We have no estimate of actual reporting delays in the two diaries here.
- A [review of nutrition in prediction](https://doi.org/10.3390/nu16142214) covered 138 models in type 1 diabetes. [Zhao et al.](https://doi.org/10.1177/193229681200600317) smoothed inputs with second-order transfer functions. [Martinsson et al.](https://doi.org/10.1007/s41666-019-00059-y) studied Gaussian recurrent variance estimates. [Sevil et al.](https://doi.org/10.1109/tbme.2020.3049109) used wrist-derived activity features. These precedents concern features and losses. Their populations, treatments and targets differ from this test.
- The timing of a **detected** event also has uncertainty. [Daniels et al.](https://doi.org/10.3390/s22020466) estimated a mean delay of 38 min for detecting meals and snacks in simulation. [Benedetti et al.](https://doi.org/10.1177/19322968261502414) compared detected events with actual carbohydrate announcements. [Cester et al.](https://doi.org/10.1109/embc58623.2025.11254578) simulated errors in timing, amount and omission for control. The last two comparisons use abstracts.
- [Calzavara et al.](https://doi.org/10.1109/tbme.2026.3730324) examined responses to changed inputs alongside predictive accuracy (abstract). Our current test scores alternative information paths against one outcome. It cannot tell people when or what to eat. The [next analysis](ARRIVAL_SHIFT.md) asks which shifts in a prediction could be exchanged between meals.

## Reproduction and credits

Start with the [original CPU instructions](ROLLOUT.md#reproduce-the-calculations) through the Duke download. Use a checkout of this project with Python 3.12, NumPy 2.5.5, pandas 3.1.2 and PyTorch 2.12.1+cpu. HUPA data are unnecessary. Keep output directories outside the checkout. The standard installation includes the frozen NumPy weights. Use `pip install '.[forecast]'` for inference only.

```bash
python -m pip install -e .
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
for label in first repeat
do
  python tools/evidence/arrival_train.py "$work/brno" "$work/$label" --jobs 2 --check
  python tools/evidence/arrival_study.py "$work/brno" "$work/duke" "$work/$label" "$work/folds" --check
  python tools/evidence/arrival_shift.py "$work/brno" "$work/duke" "$work/$label" "$work/folds" --check
done
python tools/evidence/arrival_check.py "$work/brno" "$work/duke" "$work/first" "$work/folds"
python tools/evidence/arrival_export.py "$work/first/fit-7.json" --check
python tools/evidence/arrival_assets.py --check
# Node 24 on PATH for the offline browser implementation
python tools/evidence/arrival_browser.py "$work/brno" "$work/duke" "$work/first" "$work/folds"
python -m pytest -q tests/test_arrival*.py tests/test_sensor_observer.py tests/test_sensor_timeline.py tests/test_timeline_browser.py
```

Two full runs (three workers, then two) reproduced all eight two-network files and both aggregate reports byte for byte. Elapsed fitting time was 332 s and 427 s respectively in a shared four-core environment. The [installable NumPy model](../../src/human_worldmodel/learning/observer.py) independently reconstructed 875,272 forecast values and the same number of interval radii from the selected files. Maximum discrepancies from PyTorch were below 0.000014 and 0.000018 in the respective units. The [check](arrival_check.py) also reselected issues and recomputed both main paired differences and percentile intervals. The [browser replication](arrival_browser.py) ran the [JavaScript transition](../../src/human_worldmodel/studio3d/assets/hwm_sensor_step.js) with Node 24.22.3 over the same 764,768 Brno and 110,504 Duke outputs for each quantity. It used held-out fold parameters for Brno and the packaged release for Duke. The largest differences from PyTorch were 0.00001369 for the forecasts and 0.00001739 for their radii. A [separate interchange test](../../tests/test_timeline_browser.py) sent a synthetic journal from Python to JavaScript and back, including delayed observations, removals and a change of day. These checks assess software consistency.

- Šaclová, Nemcova, Goldschmidt, Kralik, Chlíbková, Smital, Smisek and Hubálek. [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Derived work includes QRS interval rates, time alignment, training, common weights and comparisons.
- Cho, Kim, Bent and Dunn. [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). Derived work includes alignment and transfer summaries. The training set excludes this study. No participant records are included here.

The primary comparison is exploratory and the rest are descriptive. Intervals do not account for model fitting, prior work on these datasets or unreported meals. Neither study documents independent ingestion and arrival times. The result concerns a sensor estimate only. It cannot establish a physiological mechanism or clinical safety.
