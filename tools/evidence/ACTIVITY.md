# What is hidden by average pulse coverage?

[Study plan](https://github.com/yj-yu/human-worldmodel/blob/4f3ee20/tools/evidence/ACTIVITY_PROTOCOL.md) · [Spanish fit](https://github.com/yj-yu/human-worldmodel/commit/1f4f24a) · [Italian test and longer watch plan](https://github.com/yj-yu/human-worldmodel/commit/6f22e81) · [Watch test](https://github.com/yj-yu/human-worldmodel/commit/620e097)

**A better average interval score coexisted with many missed high-step endpoints.** At one hour, in a matched set of nine survey IDs, the history-based interval covered 91.2% of recorded pulse values overall and 24.9% when the target five minutes contained at least 300 steps. The people, devices and activity definition limit generalization. These are measurements of the forecasting procedure. There is no individual coverage guarantee.

The [original study](ROLLOUT.md) evaluated a joint glucose and pulse model using recorded schedules, then found a large coverage gap for activity. The follow-up uses its **frozen point forecast**, supplied with only local clock and the preceding two hours of pulse. The scale model also sees the recorded steps during those two hours. No sensor measurements from the future or future plans enter either prediction. The masked-input task differs from a schedule-conditioned simulation in the app.

## Two questions, two tests

* Italy was the test of whether a scale learned in Spain improved **mean interval score** over a common width. The comparison used the same predictions for both methods.
* Too few high-step periods occurred in Italy for the planned activity analysis. We then specified an additional test in a longer, publicly shared Fitbit survey. Its main question was the **coverage gap** for the learned procedure. The April–May period was the primary test. An earlier period includes many of the same exports.
* We specified these steps in the repository before evaluating the corresponding outcomes. They are follow-up analyses motivated by earlier results, with no formal registration or independent research team. See [the first plan](ACTIVITY_PROTOCOL.md) and [the follow-up](FITBIT_PROTOCOL.md).

### Scoring

Each origin is followed for 30, 60 and 120 minutes. A prediction targets the pulse median during the final five minutes. Intervals have a nominal 90% level. We score the full width plus 20 times the distance outside the interval, in bpm. Lower scores are better. The [interval score](https://doi.org/10.1198/016214506000001437) penalizes both excessive width and misses. Reported coverage counts endpoints on the limits as covered. For each group we average across its eligible origins before averaging across groups. A group is a participant in the Spanish and Italian studies and an export ID in the survey.

At each horizon we fit a separate 16-feature ridge regression plus intercept for log of one plus absolute pulse error. Features include pulse history, predicted pulse, clock, step rates, activity history and missingness. [The specification](ACTIVITY_PROTOCOL.md#point-and-interval-rules) fixes all transforms and the penalty. We use the exponential of the regression output, clipped to [1, 60], as a **relative scale**. For a new group, the half-width is the predicted scale times the weighted 90th percentile of absolute error divided by scale from calibration groups. A constant scale gives the pooled method. We also report stratification by predicted pulse or recent movement, a last-reading baseline, and a retrospective reference using the actual future activity label.

The Spanish development folds use separate groups for fitting (15), calibration (5) and scoring (5). Each external test uses the fixed Spanish scale and the other groups at that site for calibration. Calibration groups receive equal total weight, including within each stratum. The three stratified methods fall back to pooling when fewer than 30 origins or four calibration groups are available. Bootstrap limits use 10,000 paired resamples of groups and fixed fits, seed 20261220. They do not propagate retraining uncertainty. We also recalibrate after omitting each group. None of these estimates is a test of causal effects, individual safety or clinical performance.

## Average results at 60 minutes

| Data and use | Groups | Times | Pulse MAE | Coverage, pooled → learned | Full width | Interval score | Paired score change [95% limits] |
|---|---:|---:|---:|---:|---:|---:|---:|
| HUPA-UCM, development | 25 | 41,461 | 8.39 | 89.5 → 89.9% | 36.69 → 35.62 | 55.12 → 53.74 | −1.37 [−2.15, −0.59] |
| MMASH, test | 22 | 4,166 | 7.63 | 89.8 → 89.8% | 33.05 → 32.16 | 56.17 → 53.85 | −2.32 [−4.82, −0.21] |
| Survey, Apr–May | 13 | 8,992 | 8.79 | 89.9 → 89.9% | 35.71 → 34.20 | 62.42 → 61.16 | −1.26 [−2.24, −0.25] |
| Same survey, earlier period | 13 | 3,737 | 9.10 | 89.8 → 89.9% | 37.58 → 37.46 | 62.75 → 62.18 | −0.57 [−1.85, 0.76] |

MAE, width and score use bpm. The Spanish development pipeline first reproduced the original leave-one-person-out result. The table uses five calibration participants per fold, so it can differ from that result. The simpler predicted-pulse stratification had a lower development score (53.28) than the learned method. The prespecified methods remained unchanged.

**Italy.** Among 22 people, 15 showed a lower 60-minute score. Repeating the leave-one-out calibration after deleting one participant at a time yielded changes from −2.74 to −1.37 with jackknife standard error 1.24 bpm. A normal approximation of −2.32 ± 1.96 × 1.24 includes zero. The precision depends on how we treat shared calibration data. The 30-minute difference was −2.88 [−5.45, −0.76]. At 120 minutes it was −0.59 [−3.17, 1.62]. Removing the three-second interbeat timing margin changed the 60-minute estimate to −2.27. Restricting to half-hour origins left 675 windows and gave −1.80 [−4.11, 0.24].

**Sparse activity.** Of 18 Italian high-step endpoints at one hour, only two people had at least five each. We suppress estimates for fewer than five people. The one-step-per-observed-second sensitivity left three people. At 200 recorded steps, six people contributed 56 qualifying endpoints among 1,079 times. Coverage for the learned method was 85.5% overall and 32.2% in that subset, a difference of −53.3 [−76.4, −25.3] points. This small, secondary group cannot answer the original 300-step question. In the primary 60-minute test the retrospective reference fell back to pooling on 18 origins and the recent-movement method on 30.

## The activity gap in the longer watch test

Nine IDs had five or more high-step endpoints, contributing 7,350 times and 258 high endpoints. The table uses exactly these IDs for both contexts. All methods except holding the last value shared the same point forecast. Its MAE rose from 9.04 to 34.09 bpm. Holding the last value gave 10.94 and 33.81 bpm.

| Method | Overall coverage | High-step coverage | Mean full width, overall / high (bpm) | Interval score, overall / high |
|---|---:|---:|---:|---:|
| Pooled | 89.9% | 21.6% | 35.72 / 35.72 | 65.57 / 389.38 |
| Predicted pulse group | 91.9% | 24.2% | 41.95 / 39.92 | 68.06 / 361.20 |
| Recent movement group | 90.1% | 20.8% | 35.59 / 35.65 | 65.48 / 389.97 |
| Learned scale | 91.2% | 24.9% | 35.08 / 37.09 | 63.71 / 383.96 |
| Last value with its own pooled interval | 88.4% | 45.3% | 47.00 / 47.00 | 89.43 / 338.13 |
| Retrospective future-step group | 90.4% | 86.5% | 36.12 / 121.37 | 55.86 / 167.96 |

* **Main estimate.** The learned high-step minus overall difference was −66.32 [−75.12, −55.85] percentage points, lower in 9/9 IDs. The jackknife deleting each of the 13 IDs and recalibrating ranged from −69.19 to −63.52 with SE 4.86. The pooled gap was −68.32 points. Between methods, the change in high-step coverage was +3.26 [0.05, 6.69] points. Four IDs improved, two worsened and three tied. The learned score was lower for 10 of 13 IDs across all times, with jackknife SE 0.58.
* **What the recent past told us.** Among 233 matched high endpoints preceded by 15 fully recorded minutes with no high bin before the origin, learned coverage was 23.4%, a gap of −67.8 points. The corresponding recent-high subset had three qualifying IDs. We cannot tell when activity began during the subsequent hour. The retrospective grouping had access to the eventual step count. Its high-step width exceeded 120 bpm. That result cannot be used as a prospective interval.
* **Other conditions.** The learned gap was −58.8 and −65.4 points at 30 and 120 minutes. At 60 minutes, repeating with 200 and 400 steps gave −43.9 and −71.4 points. The earlier period yielded −72.6 points among six IDs with 99 high endpoints. These comparisons share users or windows. The smaller score at 60 minutes did not extend clearly to 120 minutes, −0.16 [−1.15, 0.87].
* **No local calibration.** Fixing the two 60-minute calibration constants on the full Italian sample yielded 89.7% learned coverage across all 13 April–May IDs, versus 88.2% pooled. Among the same nine IDs as above, learned coverage was 90.8% overall and 23.8% at high steps. This sensitivity changes the calibration population, grid and devices.

## What entered the estimates

| Source | Candidate times | Past pulse exclusion | Missing future pulse | Missing target steps | Used |
|---|---:|---:|---:|---:|---:|
| HUPA-UCM | 52,837 | 8,481 | 2,895 | 0 | 41,461 |
| MMASH | 5,280 | 277 | 421 | 416 | 4,166 |
| Survey Apr–May | 17,962 | 7,758 | 1,208 | 4 | 8,992 |
| Survey earlier | 6,193 | 1,971 | 484 | 1 | 3,737 |

Exclusions are sequential. Future availability selects complete evaluation times. People with missing readings and periods of interrupted wear may have different errors. Five-minute bins are left-closed. We require a final pulse bin and at least 18 of 24 historical pulse bins. Pulse and steps must both be available at all three endpoints. No glucose or schedule enters the point forecast. Its weights were developed on a different mix of inputs.

- Spanish and survey half-hour origins require five valid step minutes per target and at least 20 distinct in-range pulse seconds per observed pulse bin. The survey contains 14 pulse IDs in each period, with 13 overlapping before eligibility screening. One ID per period contributed no eligible windows. There are 34 and 33 step IDs in the two exports, more than the described 30 consenting users. Grouping by ID may miscount people. No claim about independent individuals, location, demographics or treatment is warranted.
- In MMASH we use five-minute origins, at least 90 valid interbeat intervals per pulse bin and 210 observed wrist seconds per step bin. Both streams crossed midnight once in all 22 pairs. Two pairs had irregular day fields. Start times differed by at most 38 seconds. The analysis advanced each reported beat time by three seconds before binning. Step totals use only recorded seconds. There were 5,852 eligible wrist bins of 6,370 in span. None contained 300 seconds. The Italian sample was young, healthy and male. Its recording length, measurement device and step completeness differ from the two watch sources.
- Future movement can select times of physiological change, optical measurement error, or both. The evaluated labels miss movements such as cycling and reflect the device algorithm. These associations cannot determine how much error would be prevented by knowing an intended activity. The [limits of conditional guarantees](https://doi.org/10.1093/imaiai/iaaa017) also matter when interpreting nominal coverage.

## Reproduction and licenses

Use the [pinned environment and HUPA archive](ROLLOUT.md#reproduce-the-calculations) with Python 3.12.14. Keep files outside the checkout and review all data terms before download. No personal files or calibration models are included in the repository.

```sh
umask 077
work="$(mktemp -d)"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
curl -fsSL 'https://data.mendeley.com/public-api/zip/3hbcscwz44/download/1' -o "$work/hupa.zip"
curl -fsSL 'https://physionet.org/files/mmash/1.0.0/MMASH.zip' -o "$work/MMASH.zip"
curl -fsSL 'https://www.kaggle.com/api/v1/datasets/download/arashnic/fitbit?datasetVersionNumber=2' -o "$work/fitness.zip"
python tools/evidence/activity_check.py fit "$work/hupa.zip" "$work/scale.json" --check
python tools/evidence/activity_check.py test "$work/MMASH.zip" "$work/scale.json" --check
python tools/evidence/activity_watch.py "$work/fitness.zip" "$work/MMASH.zip" "$work/scale.json" --check
python tools/evidence/activity_review.py "$work/hupa.zip" "$work/MMASH.zip" "$work/fitness.zip" "$work/scale.json"
python -m pytest tests/test_activity_intervals.py tests/test_sensor_rollout.py
```

The [development](activity_fit.json), [Italian](activity_test.json) and [survey](activity_watch.json) summaries include all methods, exclusions, fallback counts, contrasts and sparse groups. The development fit freezes coefficients rounded to 12 decimal places via a SHA-256 digest. Identical builds reproduced all three reports byte for byte. Hardware or numerical library changes can affect these strict checks.

A [second implementation](activity_review.py) resampled the primary external data by calendar time, rebuilt windows, ran the GRU with [direct double-precision equations](rollout_review.py), refit the 60-minute Spanish regression using augmented least squares and compared weighted quantiles via NumPy. The largest absolute coefficient difference was below 3 × 10⁻⁸. Counts and pooled and learned 60-minute results agreed within the specified numerical tolerances, including the survey test with external calibration. This is a code check by the same project.

* For the Brno forecast and Spanish transformations, retain [the original acknowledgments and CC BY 4.0 licenses](ROLLOUT.md#source-changes-and-reuse). The Spanish error model uses the same [HUPA-UCM v1](https://doi.org/10.17632/3hbcscwz44.1) pulse and step data, with historical steps as additional scale inputs.
* Contains information from [MMASH v1.0.0](https://doi.org/10.13026/cerq-fc86) by Alessio Rossi, Eleonora Da Pozzo, Dario Menicagli, Chiara Tremolanti, Corrado Priami, Alina Sirbu, David Clifton, Claudia Martini and David Morelli, made available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/). The [data paper](https://doi.org/10.3390/data5040091) reports informed consent and University of Pisa ethical approval 0077455/2018 for the original collection. Any derived MMASH database is available under ODbL via the full transformation algorithm ([reader](activity_mmash.py), [model](activity_check.py), [intervals](activity_intervals.py), [transfer](activity_watch.py), [checks](activity_review.py)) in accordance with section 4.6b. We share aggregate results. We keep individual tables separate and private.
* Robert Furberg, Julia Brinton, Michael Keating and Alexa Ortiz, [Crowd-Sourced Fitbit Datasets 03.12.2016–05.12.2016](https://doi.org/10.5281/zenodo.53894), Zenodo (2016), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), via [Möbius's Kaggle mirror v2](https://www.kaggle.com/datasets/arashnic/fitbit/versions/2). The original service was unavailable here. The mirror labels its upload CC0. We retain the original deposit's attribution terms and make no claim of byte identity with the Zenodo archive. We used only timestamped pulse and minute steps, cropped the earlier period to remove overlap, [aggregated the records](activity_fitbit.py) and computed new predictions and interval summaries.
