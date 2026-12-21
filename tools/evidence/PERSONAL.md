# What remains of an older sensor history after personal correction?

[Plan fixed before these updates](https://github.com/yj-yu/human-worldmodel/blob/d2844d2c8e157b44e8fbeb5a9bc19c4fd47ce54e/tools/evidence/PERSONAL_PROTOCOL.md) · [All paired estimates](personal_results.json) · [Earlier time-aligned comparison](RECOVERY.md) · [Korean training plan](../../docs/35-training-plan.md)

The analysis separates two types of information about a person. A recurrent model can remember their past measurements. A second learner can remember which of its own forecasts were wrong. Does carrying earlier sensor summaries still help when **both** models have that second learner?

For ordinary Brno forecasts from day two, the Summary advantage over Window declined from 0.01516 to 0.00398 scaled units when we gave each model the same opportunity to learn from its own earlier errors. The remaining advantage was about 0.042 mg/dL and 0.088 bpm. At Duke and Glucdict, the corresponding intervals covered zero. A full recurrent state added little on average to the corrected summary in these tests. Neither equivalence nor any biological interpretation follows from this.

## One update rule for all four models

[Earlier results on these same sources](GLUCDICT.md) motivated this exploratory follow-up. The network fits, grouping, clocks and scoring sets are unchanged. All networks were trained on Brno, with held-out groups in Brno. We average the predictions of the two seeds first. No diary enters any of these evaluations.

- **Fixed** uses an [earlier two-hour predictor](ROLLOUT.md) with a different fitting schedule. **Window**, **Summary** and **Stream** share an architecture and a matched schedule. Window begins fresh two hours before each forecast. Summary additionally carries the previous level, age, weighted first and second moments and effective count for each signal. Stream also carries the learned hidden vector. Each has its own trained weights. See [state construction](STATE.md).
- **Raw** uses the frozen prediction. **Offset** learns only an intercept from earlier errors. **Linear** also fits the recent mean, departure from the mean, predicted change and two local clock features. Each method uses the [same prespecified ridge rule and clipping](REPLAY_PROTOCOL.md#frozen-prediction-and-three-comparators). Each learns separately per signal, five-minute lead and recording. The forecast being corrected is always the original one.
- Once the target for an earlier prediction arrives, it can inform new forecasts at or after that instant. Missing labels give no update. No adjusted forecast enters a later sensor history or takes the place of a measurement. The four models see the same issue and outcome times. Data delivery at bin end is assumed.
- We use each recording from the beginning, reset across visits and split the ambiguous Glucdict hour in the local alignment. No parameters or errors pass between segments. We distinguish people (Brno, Duke) from recording folders (Glucdict). The Glucdict article reports 12 people but the release has 13 folders. The two clock analyses use the same data.

## Which predictions contribute?

**Ordinary** issues start with at least one day elapsed. A **first day** issue is earlier. Both score the available 30 / 60 / 120 minute outcomes. In the **overlap** task we keep the forecast made at A, for outcomes 90 / 120 minutes after A. These are precisely 30 / 60 minutes after the simulated hour without measurements in [the archive study](RECOVERY.md). This set requires a subsequently complete hour before masking. Nothing after A can enter a forecast made then. Do not compare absolute scores between tasks.

Units are issued / contributing all signal by horizon cells. For each cell, average absolute errors over observed targets within a unit. Divide by 20 mg/dL and 15 bpm, average cells equally, then average units equally. Limits are paired percentile intervals from 10,000 resamples of units with fixed weights. The assumption of independent Glucdict folders is unverified. Repeated use of all these data and many secondary contrasts limits interpretation.

| Task | Source | Issues | Units | Glucose labels | Pulse labels |
|---|---|---:|---:|---|---|
| Ordinary | Brno | 21659 | 56 / 56 | 21331 / 21241 / 21123 | 21340 / 21164 / 20868 |
| Ordinary | Duke | 3759 | 15 / 15 | 3731 / 3709 / 3675 | 3655 / 3588 / 3503 |
| Ordinary | Glucdict local | 2035 | 13 / 13 | 2007 / 1984 / 1944 | 1919 / 1816 / 1636 |
| Ordinary | Glucdict UTC | 2032 | 13 / 13 | 2018 / 2007 / 1984 | 1917 / 1816 / 1636 |
| Overlap | Brno | 19088 | 56 / 56 | 18848 / 18766 | 18822 / 18664 |
| Overlap | Duke | 3524 | 15 / 15 | 3503 / 3484 | 3429 / 3367 |
| Overlap | Glucdict local | 1759 | 13 / 13 | 1738 / 1721 | 1658 / 1567 |
| Overlap | Glucdict UTC | 1770 | 13 / 13 | 1758 / 1748 | 1669 / 1578 |
| First day | Brno | 2424 | 56 / 56 | 2393 / 2388 / 2381 | 2404 / 2403 / 2401 |
| First day | Duke | 497 | 14 / 14 | 495 / 493 / 490 | 485 / 478 / 470 |
| First day | Glucdict local | 293 | 13 / 13 | 286 / 284 / 280 | 278 / 263 / 237 |
| First day | Glucdict UTC | 273 | 13 / 13 | 265 / 262 / 260 | 261 / 248 / 229 |

## Paired comparisons

Negative favors the first method. The prespecified primary comparison is **Summary − Window with Linear, ordinary Brno**. The final column is that contrast minus the corresponding unadjusted contrast. A positive value means that correction shifted the comparison toward Window. This subtraction is descriptive. It does not apportion effects among learned parameters.

| Task | Source | Raw | With Linear [95% limits] | Favors Summary | Change in contrast [95% limits] |
|---|---|---:|---:|---:|---:|
| Ordinary | Brno | −0.01516 | −0.00398 [−0.00634, −0.00166] | 36 | +0.01118 [+0.00791, +0.01485] |
| Ordinary | Duke | +0.00209 | +0.00097 [−0.00228, +0.00420] | 6 | −0.00112 [−0.00979, +0.00835] |
| Ordinary | Glucdict local | −0.01231 | −0.00071 [−0.00647, +0.00495] | 8 | +0.01159 [+0.00002, +0.02371] |
| Ordinary | Glucdict UTC | −0.00967 | −0.00413 [−0.00901, +0.00097] | 9 | +0.00553 [−0.00529, +0.01682] |
| Overlap | Brno | −0.02162 | −0.00634 [−0.00942, −0.00334] | 40 | +0.01528 [+0.01096, +0.02009] |
| Overlap | Duke | −0.00169 | +0.00135 [−0.00298, +0.00604] | 8 | +0.00305 [−0.00845, +0.01636] |
| Overlap | Glucdict local | −0.02404 | −0.00402 [−0.01338, +0.00520] | 8 | +0.02002 [+0.00471, +0.03578] |
| Overlap | Glucdict UTC | −0.01595 | −0.01046 [−0.01881, −0.00203] | 9 | +0.00549 [−0.00985, +0.02170] |
| First day | Brno | +0.00513 | +0.00306 [−0.00281, +0.00936] | 28 | −0.00206 [−0.00587, +0.00341] |
| First day | Duke | −0.00136 | +0.00113 [−0.01361, +0.01529] | 7 | +0.00249 [−0.00425, +0.00910] |
| First day | Glucdict local | −0.01068 | −0.00614 [−0.02727, +0.01222] | 7 | +0.00453 [−0.00369, +0.01457] |
| First day | Glucdict UTC | +0.00415 | +0.00357 [−0.00910, +0.01547] | 5 | −0.00058 [−0.00665, +0.00587] |

On the primary comparison 36 of 56 people favored Summary, compared with 48 before correction. Omitting each person once gives −0.00436 to −0.00360 for the corrected difference. In the local Glucdict overlap analysis the contrast is uncertain. In the UTC sensitivity the Summary advantage appears larger. A change in alignment affects both the available pairs and the prediction features.

The first two numeric columns below give the physical errors **subtracted** for corrected Summary minus corrected Window. The last two compare corrected Stream against other corrected models. The signs on glucose and pulse often disagree. For instance Summary had higher glucose error and lower pulse error at Duke, whereas the directions reversed at Glucdict.

| Task | Source | Glucose (mg/dL) | Pulse (bpm) | Stream − Summary [95% limits] | Stream − Fixed [95% limits] |
|---|---|---:|---:|---:|---:|
| Ordinary | Brno | −0.042 | −0.088 | −0.00001 [−0.00041, +0.00037] | −0.00204 [−0.00467, +0.00055] |
| Ordinary | Duke | +0.196 | −0.118 | −0.00064 [−0.00259, +0.00060] | +0.00382 [+0.00044, +0.00724] |
| Ordinary | Glucdict local | −0.197 | +0.126 | +0.00029 [−0.00127, +0.00189] | −0.00111 [−0.00841, +0.00590] |
| Ordinary | Glucdict UTC | −0.365 | +0.149 | −0.00011 [−0.00151, +0.00134] | −0.00580 [−0.01276, +0.00101] |
| Overlap | Brno | −0.099 | −0.116 | −0.00029 [−0.00084, +0.00025] | −0.00549 [−0.00864, −0.00244] |
| Overlap | Duke | +0.262 | −0.156 | −0.00064 [−0.00297, +0.00086] | +0.00176 [−0.00280, +0.00669] |
| Overlap | Glucdict local | −0.340 | +0.135 | +0.00131 [−0.00103, +0.00437] | −0.00721 [−0.01739, +0.00355] |
| Overlap | Glucdict UTC | −0.654 | +0.177 | +0.00051 [−0.00167, +0.00292] | −0.01294 [−0.02191, −0.00446] |
| First day | Brno | +0.001 | +0.091 | −0.00077 [−0.00151, −0.00007] | +0.00968 [+0.00421, +0.01545] |
| First day | Duke | +0.167 | −0.091 | +0.00080 [−0.00055, +0.00208] | −0.00184 [−0.01412, +0.01028] |
| First day | Glucdict local | −0.626 | +0.285 | −0.00166 [−0.00509, +0.00168] | −0.01011 [−0.03256, +0.00895] |
| First day | Glucdict UTC | −0.339 | +0.361 | −0.00239 [−0.00657, +0.00106] | +0.00299 [−0.00839, +0.01462] |

## What correction alone bought

The following comparisons are within each base model, ordinary issues from day two. The glucose and pulse columns are changes with Linear relative to Raw, averaged across horizons. The final column asks whether learning more than an intercept helped.

| Source | Base | Linear − Raw [95% limits] | Improved | Glucose | Pulse | Linear − Offset [95% limits] |
|---|---|---:|---:|---:|---:|---:|
| Brno | Fixed | −0.00792 [−0.01350, −0.00287] | 33 | −0.304 | −0.009 | −0.00687 [−0.01106, −0.00331] |
| Brno | Window | −0.01391 [−0.01933, −0.00906] | 45 | −0.419 | −0.104 | −0.00997 [−0.01465, −0.00606] |
| Brno | Summary | −0.00274 [−0.00693, +0.00114] | 29 | −0.037 | −0.054 | −0.00537 [−0.00924, −0.00195] |
| Brno | Stream | −0.00279 [−0.00699, +0.00104] | 29 | −0.045 | −0.050 | −0.00583 [−0.00977, −0.00235] |
| Duke | Fixed | −0.03306 [−0.04175, −0.02419] | 14 | −1.019 | −0.227 | −0.02698 [−0.03430, −0.01944] |
| Duke | Window | −0.03303 [−0.04519, −0.02198] | 14 | −0.941 | −0.285 | −0.02719 [−0.03455, −0.01954] |
| Duke | Summary | −0.03415 [−0.04443, −0.02328] | 14 | −1.007 | −0.270 | −0.03297 [−0.04352, −0.02266] |
| Duke | Stream | −0.03288 [−0.04322, −0.02228] | 14 | −0.990 | −0.244 | −0.03207 [−0.04292, −0.02161] |
| Glucdict local | Fixed | −0.04317 [−0.05962, −0.03035] | 13 | −1.185 | −0.406 | −0.02736 [−0.04838, −0.01093] |
| Glucdict local | Window | −0.04428 [−0.05966, −0.03226] | 13 | −1.218 | −0.414 | −0.02679 [−0.04768, −0.01063] |
| Glucdict local | Summary | −0.03268 [−0.05143, −0.01616] | 12 | −0.576 | −0.549 | −0.02635 [−0.04567, −0.01160] |
| Glucdict local | Stream | −0.03107 [−0.04942, −0.01464] | 12 | −0.567 | −0.507 | −0.02589 [−0.04501, −0.01115] |
| Glucdict UTC | Fixed | −0.03722 [−0.05346, −0.02194] | 12 | −1.041 | −0.335 | −0.02681 [−0.04373, −0.01281] |
| Glucdict UTC | Window | −0.04028 [−0.05345, −0.02704] | 12 | −1.103 | −0.381 | −0.02585 [−0.04201, −0.01233] |
| Glucdict UTC | Summary | −0.03475 [−0.05269, −0.01852] | 12 | −0.478 | −0.684 | −0.02462 [−0.03996, −0.01197] |
| Glucdict UTC | Stream | −0.03202 [−0.05000, −0.01576] | 10 | −0.465 | −0.612 | −0.02349 [−0.03862, −0.01103] |

The opportunity to learn from past errors was particularly valuable on transfer. At Duke all four comparisons with Raw favored Linear for 14 of 15 people, counted separately for each model. The first-day pattern was different. At Brno Linear increased Fixed error by 0.00743 [0.00307, 0.01136] on the first day. This does not establish a preferred start time. Early and late predictions have different support, time of day, activity and possible measurement effects.

## MAE with common update opportunities

Raw, Offset and Linear are scaled. Last columns are Linear MAE in physical units. All per-cell values, including Raw and Offset, counts without an earlier label, signs, intervals and leave-one-out ranges are in [the aggregate record](personal_results.json).

### Ordinary, 30 / 60 / 120 minutes

| Source | Fit | Raw | Offset | Linear | Glucose (mg/dL) | Pulse (bpm) |
|---|---|---:|---:|---:|---|---|
| Brno | Fixed | 0.60669 | 0.60564 | 0.59876 | 10.32 / 11.28 / 11.99 | 8.21 / 9.65 / 10.84 |
| Brno | Window | 0.61463 | 0.61069 | 0.60072 | 10.38 / 11.30 / 11.95 | 8.25 / 9.71 / 10.88 |
| Brno | Summary | 0.59947 | 0.60211 | 0.59673 | 10.38 / 11.30 / 11.82 | 8.21 / 9.63 / 10.74 |
| Brno | Stream | 0.59951 | 0.60255 | 0.59672 | 10.40 / 11.31 / 11.82 | 8.21 / 9.62 / 10.73 |
| Duke | Fixed | 0.59810 | 0.59202 | 0.56505 | 9.60 / 12.23 / 13.83 | 7.50 / 8.03 / 8.58 |
| Duke | Window | 0.60157 | 0.59573 | 0.56854 | 9.59 / 12.30 / 13.78 | 7.66 / 8.12 / 8.64 |
| Duke | Summary | 0.60366 | 0.60248 | 0.56951 | 9.74 / 12.49 / 14.03 | 7.60 / 8.01 / 8.45 |
| Duke | Stream | 0.60175 | 0.60093 | 0.56887 | 9.76 / 12.50 / 14.03 | 7.57 / 8.00 / 8.41 |
| Glucdict local | Fixed | 0.78413 | 0.76832 | 0.74096 | 10.82 / 13.30 / 14.96 | 11.63 / 12.60 / 13.14 |
| Glucdict local | Window | 0.78456 | 0.76707 | 0.74028 | 10.87 / 13.34 / 14.86 | 11.68 / 12.54 / 13.10 |
| Glucdict local | Summary | 0.77225 | 0.76591 | 0.73957 | 10.76 / 13.18 / 14.53 | 11.82 / 12.69 / 13.20 |
| Glucdict local | Stream | 0.77092 | 0.76574 | 0.73986 | 10.78 / 13.21 / 14.55 | 11.78 / 12.67 / 13.23 |
| Glucdict UTC | Fixed | 0.78331 | 0.77291 | 0.74610 | 11.16 / 13.52 / 14.90 | 11.81 / 12.61 / 13.04 |
| Glucdict UTC | Window | 0.78482 | 0.77039 | 0.74454 | 11.07 / 13.49 / 14.85 | 11.89 / 12.55 / 13.01 |
| Glucdict UTC | Summary | 0.77515 | 0.76502 | 0.74041 | 10.85 / 13.16 / 14.31 | 12.04 / 12.74 / 13.12 |
| Glucdict UTC | Stream | 0.77232 | 0.76378 | 0.74030 | 10.88 / 13.17 / 14.32 | 12.01 / 12.71 / 13.13 |

### Overlap, 90 / 120 minutes from A

| Source | Fit | Raw | Offset | Linear | Glucose (mg/dL) | Pulse (bpm) |
|---|---|---:|---:|---:|---|---|
| Brno | Fixed | 0.65190 | 0.64958 | 0.64115 | 11.50 / 11.79 | 10.22 / 10.78 |
| Brno | Window | 0.65999 | 0.65548 | 0.64229 | 11.49 / 11.76 | 10.28 / 10.82 |
| Brno | Summary | 0.63837 | 0.64317 | 0.63594 | 11.43 / 11.62 | 10.18 / 10.69 |
| Brno | Stream | 0.63801 | 0.64314 | 0.63566 | 11.43 / 11.62 | 10.17 / 10.68 |
| Duke | Fixed | 0.65557 | 0.64644 | 0.61608 | 13.08 / 13.74 | 8.29 / 8.56 |
| Duke | Window | 0.65415 | 0.64597 | 0.61713 | 13.06 / 13.67 | 8.37 / 8.61 |
| Duke | Summary | 0.65245 | 0.65178 | 0.61848 | 13.31 / 13.94 | 8.25 / 8.42 |
| Duke | Stream | 0.64934 | 0.64971 | 0.61784 | 13.31 / 13.94 | 8.25 / 8.38 |
| Glucdict local | Fixed | 0.85346 | 0.82634 | 0.79671 | 14.21 / 14.87 | 12.85 / 13.14 |
| Glucdict local | Window | 0.84336 | 0.81982 | 0.79221 | 14.14 / 14.78 | 12.78 / 13.06 |
| Glucdict local | Summary | 0.81932 | 0.81712 | 0.78818 | 13.81 / 14.43 | 12.94 / 13.17 |
| Glucdict local | Stream | 0.81911 | 0.81761 | 0.78950 | 13.84 / 14.45 | 12.95 / 13.20 |
| Glucdict UTC | Fixed | 0.84588 | 0.82869 | 0.80351 | 14.41 / 15.08 | 12.95 / 13.15 |
| Glucdict UTC | Window | 0.84117 | 0.82497 | 0.80053 | 14.40 / 15.01 | 12.86 / 13.11 |
| Glucdict UTC | Summary | 0.82522 | 0.81615 | 0.79006 | 13.76 / 14.35 | 13.11 / 13.21 |
| Glucdict UTC | Stream | 0.82314 | 0.81552 | 0.79057 | 13.78 / 14.37 | 13.10 / 13.23 |

### First day, 30 / 60 / 120 minutes

| Source | Fit | Raw | Offset | Linear | Glucose (mg/dL) | Pulse (bpm) |
|---|---|---:|---:|---:|---|---|
| Brno | Fixed | 0.66763 | 0.67111 | 0.67506 | 12.08 / 13.41 / 14.61 | 8.75 / 10.42 / 11.50 |
| Brno | Window | 0.67717 | 0.67965 | 0.68245 | 12.19 / 13.49 / 14.78 | 8.88 / 10.52 / 11.69 |
| Brno | Summary | 0.68229 | 0.68171 | 0.68551 | 12.20 / 13.51 / 14.74 | 8.95 / 10.63 / 11.78 |
| Brno | Stream | 0.68200 | 0.68138 | 0.68474 | 12.21 / 13.52 / 14.75 | 8.91 / 10.62 / 11.73 |
| Duke | Fixed | 0.60692 | 0.60535 | 0.59640 | 11.24 / 13.70 / 15.20 | 7.10 / 7.55 / 8.92 |
| Duke | Window | 0.59709 | 0.59751 | 0.59264 | 11.24 / 13.50 / 15.24 | 7.27 / 7.58 / 8.50 |
| Duke | Summary | 0.59573 | 0.59840 | 0.59377 | 11.38 / 13.84 / 15.26 | 7.19 / 7.50 / 8.39 |
| Duke | Stream | 0.59636 | 0.59917 | 0.59456 | 11.42 / 13.87 / 15.30 | 7.16 / 7.52 / 8.40 |
| Glucdict local | Fixed | 0.81112 | 0.81066 | 0.79795 | 13.18 / 16.95 / 18.98 | 10.31 / 11.91 / 12.77 |
| Glucdict local | Window | 0.80471 | 0.80616 | 0.79564 | 13.27 / 16.90 / 18.53 | 10.50 / 11.89 / 12.70 |
| Glucdict local | Summary | 0.79403 | 0.80358 | 0.78950 | 13.04 / 16.12 / 17.66 | 10.77 / 12.25 / 12.91 |
| Glucdict local | Stream | 0.79197 | 0.80128 | 0.78784 | 13.01 / 16.11 / 17.69 | 10.71 / 12.17 / 12.92 |
| Glucdict UTC | Fixed | 0.77885 | 0.78134 | 0.78072 | 13.21 / 14.41 / 15.87 | 12.11 / 12.91 / 12.62 |
| Glucdict UTC | Window | 0.77998 | 0.78369 | 0.78254 | 13.36 / 14.47 / 15.63 | 12.09 / 12.96 / 12.79 |
| Glucdict UTC | Summary | 0.78413 | 0.78974 | 0.78611 | 13.42 / 13.73 / 15.28 | 12.29 / 13.30 / 13.33 |
| Glucdict UTC | Stream | 0.78204 | 0.78747 | 0.78371 | 13.41 / 13.77 / 15.36 | 12.20 / 13.18 / 13.24 |

## Reproduction

Recreate the [original folds](ROLLOUT.md#reproduce-the-calculations), [summary and streaming weights](STATE.md#reproduction-and-integrity), and [Glucdict sensor export](GLUCDICT.md#reproduction-and-credit) in the same private workspace. Keep measurements and predictions out of the repository.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
for label in stream repeat
do
  python tools/evidence/personal_study.py "$work/brno" "$work/duke" "$work/glucdict" "$work/$label" "$work/${label}-controls" "$work/folds" --check
done
python -m pytest -q tests/test_personal_study.py
```

- [Update and independent direct fit](personal_update.py) · [Study](personal_study.py) · [Tests](../../tests/test_personal_study.py). Direct least squares on the first, middle and last prefixes of each segment reproduced 117,504 corrected values within 10⁻¹² in physical units. All 1,582,656 predictions from Fixed with Linear matched the earlier implementation exactly. Totals include the Glucdict sensitivity. The repeat data extraction and second sets of state and streaming weights reproduced the aggregate output byte for byte.
- A first execution stopped at an integrity check requesting a first-day Fixed table absent from the earlier streaming report. The revised check reconciles the available first-day scores (Window and Stream), all four shared methods in the ordinary comparison and the earlier overlap estimates. The check against Fixed plus Linear for every issue was retained. No models, comparisons or rules for eligibility or scoring changed.
- [Šaclová et al., BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60) and [Pikulin, Glucdict v1](https://doi.org/10.6084/m9.figshare.25939312.v1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Cho, Kim, Bent and Dunn, BIG IDEAs v1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). We used the prior [two-site](ROLLOUT.md#source-changes-and-reuse) and [Glucdict](GLUCDICT.md#data-and-clock) transformations, learned corrections from earlier residuals and computed aggregate differences.

These retrospective comparisons do not establish a physiological state, the effect of an action, or safe predictions for any individual. A new external dataset and observed arrival times are needed to assess the update procedure prospectively.
