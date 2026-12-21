# A forecast made before the gap is a stronger comparator

[Protocol fixed before scoring](https://github.com/yj-yu/human-worldmodel/blob/499d5cc03f553a344300aaf2493d1ecccf5fa0a2/tools/evidence/RECOVERY_PROTOCOL.md) · [All aggregate results](recovery_results.json) · [Earlier study](STREAM.md) · [Korean roadmap](../../docs/35-training-plan.md)

Suppose glucose and pulse were last seen at 08:00. At 09:00 there is still no new observation. To predict 09:30, a two-hour model can keep the forecast it issued at 08:00 or start over with only the history since 07:00. These choices give different estimates, even though the model weights and target are identical.

**Keeping the original two-hour prediction reduced error at both sites.** In Brno the continuous model still beat this stronger comparator. At Duke, its apparent benefit over a restart became inconclusive against the stored prediction. An earlier, individually adjusted forecast performed better than either at Duke. During naturally incomplete periods there was no clear advantage of continuous state over a restart at either site.

## Who and when

This is a secondary analysis of two previously examined public datasets. We froze the weights and specified the comparison after seeing the previous artificial-gap result. Brno uses the same seven person groups as [the chronological study](STREAM_PROTOCOL.md). Each model excludes its own test group and one neighboring group. Duke uses networks trained on all of Brno. No diaries enter these predictions. Delivery at each five-minute bin end is assumed.

- A is an eligible half-hour forecast with a complete latest pair and at least 18 of 24 readings per channel. T is one hour later and at least a day after recording start. Out of 21,689 anchors in Brno and 3,754 at Duke, 19,088 and 3,524 respectively had a complete hour following A. We hid those twelve pairs. At A, the model already covered the two evaluation times, T + 30 and T + 60 minutes. They are A + 90 and A + 120. A prediction for T + 120 would fall outside that range.
- We scored each available outcome and averaged absolute errors within person and cell. We scaled glucose by 20 mg/dL and pulse by 15 bpm, averaged the four cells, and averaged people equally. All 56 Brno and 15 Duke participants had four cells for this comparison. At the two horizons, Brno contributed 18,848 and 18,766 glucose targets and 18,822 and 18,664 pulse targets. Duke contributed 3,503 and 3,484 glucose targets and 3,429 and 3,367 pulse targets.
- These are forced forecasts on selected well-recorded periods. The first study used three horizons and did not require an eligible forecast at A. Use only comparisons **within** each analysis. Percentile intervals use 10,000 paired participant resamples with training held fixed. Secondary comparisons are unadjusted.

## No new readings

**Reissued Window** reads the last two hours at T, including an hour of masked measurements. **Archived Window** keeps its prediction from A. The weights are identical. **Stream** processes the observed prefix once and advances through the missing hour. **Fixed** and **Linear** are [earlier models](REPLAY_PROTOCOL.md) issued at A. Linear adjusts Fixed from errors that have already come in by A. Tables show mean absolute errors, with 30 and 60 minutes in that order. Lower scores are better.

| Site | Method | Glucose (mg/dL) | Pulse (bpm) | Scaled |
|---|---|---|---|---:|
| Brno | Reissued Window | 12.21 / 12.61 | 10.67 / 11.33 | 0.67688 |
| Brno | Archived Window | 11.93 / 12.33 | 10.37 / 11.04 | 0.65999 |
| Brno | Stream | 11.43 / 11.73 | 10.18 / 10.73 | 0.63801 |
| Brno | Archived Fixed | 11.85 / 12.25 | 10.19 / 10.85 | 0.65190 |
| Brno | Archived Linear | 11.50 / 11.79 | 10.22 / 10.78 | 0.64115 |
| Brno | Last pair at A | 14.95 / 15.88 | 12.21 / 13.56 | 0.81495 |
| Duke | Reissued Window | 14.66 / 15.26 | 8.98 / 9.35 | 0.67956 |
| Duke | Archived Window | 13.92 / 14.61 | 8.74 / 9.11 | 0.65415 |
| Duke | Stream | 14.21 / 14.75 | 8.49 / 8.75 | 0.64934 |
| Duke | Archived Fixed | 14.12 / 14.84 | 8.61 / 9.00 | 0.65557 |
| Duke | Archived Linear | 13.08 / 13.74 | 8.29 / 8.56 | 0.61608 |
| Duke | Last pair at A | 15.77 / 17.39 | 10.75 / 11.23 | 0.78074 |

| Difference in scaled MAE [95% limits] | Brno | Duke |
|---|---:|---:|
| Stream − Reissued Window | −0.03887 [−0.04902, −0.02970] | −0.03022 [−0.06882, −0.00245] |
| Archived Window − Reissued Window | −0.01689 [−0.02308, −0.01113] | −0.02542 [−0.04494, −0.00905] |
| Stream − Archived Window | −0.02198 [−0.02788, −0.01645] | −0.00481 [−0.02739, +0.01072] |
| Stream − Archived Linear | −0.00314 [−0.00799, +0.00208] | +0.03325 [+0.02040, +0.04563] |
| Archived Linear − Archived Fixed | −0.01076 [−0.01849, −0.00371] | −0.03948 [−0.05297, −0.02691] |

At the person and target level the first row equals the sum of the next two. In Brno, **0.01689 of the 0.03887** difference was also achievable by keeping Window's earlier prediction. At Duke the corresponding figures were **0.025415 of 0.030225**. The arithmetic decomposition concerns these averages. It cannot assign a causal fraction to a model component.

The predeclared primary comparison, Stream minus Archived Window in Brno, favored Stream for 51 of 56 people. Mean changes were −0.551 mg/dL and −0.246 bpm. At Duke only 6 of 15 favored Stream, and its glucose error **increased** by 0.214 mg/dL while pulse error fell by 0.305 bpm. Omitting one Duke participant at a time moved the scaled difference between −0.00724 and +0.00474. The archived Linear model beat Stream for 14 of 15 people there.

### Revisions at the same target time

Without any new observations, restarting Window moved the two glucose predictions by an average absolute 2.75 and 2.72 mg/dL in Brno, 3.46 and 3.43 at Duke. Corresponding pulse revisions were 1.52 and 1.58 bpm in Brno and 1.25 and 1.27 at Duke. These movement estimates include issues without later labels. Continuing the original Window state or Stream state through the hour instead reproduced its own earlier predictions exactly on this CPU. This is expected when the clock advances by the same steps and no new information arrives.

## When sensors return

Continued Window retains its two-hour state from A and processes the hour to T, including whichever observations return. It is a change of inference after training on two-hour histories. Last available holds the latest visible level of each channel. Cases use the same originally complete records throughout.

| Site | Available between A and T | Reissued Window | Continued Window | Stream | Last available |
|---|---|---:|---:|---:|---:|
| Brno | None | 0.67688 | 0.65999 | 0.63801 | 0.81495 |
| Brno | Final 5 min | 0.60636 | 0.59256 | 0.58281 | 0.65570 |
| Brno | Final 15 min | 0.59105 | 0.58166 | 0.57304 | 0.65570 |
| Brno | Final 30 min | 0.58066 | 0.57525 | 0.56638 | 0.65570 |
| Brno | Full hour | 0.57277 | 0.57249 | 0.56308 | 0.65570 |
| Brno | Glucose only | 0.64789 | 0.64098 | 0.62677 | 0.75759 |
| Brno | Pulse only | 0.61303 | 0.60535 | 0.59582 | 0.71306 |
| Duke | None | 0.67956 | 0.65415 | 0.64934 | 0.78074 |
| Duke | Final 5 min | 0.61060 | 0.59311 | 0.59656 | 0.62078 |
| Duke | Final 15 min | 0.59245 | 0.58159 | 0.58616 | 0.62078 |
| Duke | Final 30 min | 0.57844 | 0.57245 | 0.57769 | 0.62078 |
| Duke | Full hour | 0.56655 | 0.56657 | 0.57224 | 0.62078 |
| Duke | Glucose only | 0.61171 | 0.60499 | 0.61260 | 0.66947 |
| Duke | Pulse only | 0.63417 | 0.62188 | 0.62418 | 0.73206 |

The first restored pair accounts for much of the forecast improvement. The order of single-channel results changes across sites. With Stream, Brno benefited more from seeing pulse alone, Duke more from seeing glucose alone. The quantities and scales of the signals, selection, movement and measurement procedures all affect these comparisons.

## Incomplete periods as recorded

At T the observation rule sometimes fails despite eligibility at A. Here every method sees the observations that actually arrived by its issue time. The data do not identify why samples are absent. The last row at each site is included in the neither-eligible group. The third column counts candidate issues. The fourth gives people issued and then people contributing all four cells. Used labels are glucose, pulse at 30 / 60 minutes. We omit estimates below five people. Cases with no outcomes still contribute to the issued counts.

| Site | Eligibility at T | Issues | People | Used labels | Stream − Reissued Window [95% limits] |
|---|---|---:|---|---|---:|
| Brno | All incomplete at T | 776 | 56 / 54 | 688, 516 / 719, 556 | −0.0031 [−0.0175, +0.0121] |
| Brno | Pulse ineligible only | 409 | 56 / 49 | 382, 165 / 384, 198 | −0.0126 [−0.0301, +0.0052] |
| Brno | Glucose ineligible only | 344 | 46 / 41 | 277, 329 / 296, 326 | −0.0057 [−0.0217, +0.0112] |
| Brno | Neither eligible | 23 | 14 / 12 | 13, 12 / 21, 20 | −0.0209 [−0.0645, +0.0212] |
| Brno | Both absent for an hour | 8 | 8 / 8 | 8, 8 / 8, 8 | −0.0311 [−0.0856, +0.0169] |
| Duke | All incomplete at T | 190 | 15 / 14 | 164, 89 / 168, 113 | +0.0049 [−0.0262, +0.0310] |
| Duke | Pulse ineligible only | 160 | 15 / 14 | 157, 62 / 157, 86 | +0.0132 [−0.0229, +0.0463] |
| Duke | Glucose ineligible only | 27 | 9 / 3 | 5, 13 / 8, 13 | — |
| Duke | Neither eligible | 3 | 2 / 0 | 0, 0 / 0, 0 | — |
| Duke | Both absent for an hour | 0 | 0 / 0 | 0, 0 / 0, 0 | — |

With neither sensor returning for a complete hour there were only **eight** cases at Brno and **zero** at Duke. This cannot validate the artificial result under real device interruption. For the broader incomplete groups, Stream versus the stored Window prediction changed by −0.0792 [−0.1084, −0.0500] in Brno and −0.0614 [−0.1291, +0.0033] at Duke. Most of these periods contained some new information. Missing later labels can affect the comparison. No method is selected for clinical or individual use.

## Checks and reproduction

[Construct the original folds](ROLLOUT.md#reproduce-the-calculations) and [reproduce the streaming fits](STREAM.md) first. Run on local copies outside the repository with the same CPU environment.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/recovery_study.py "$work/brno" "$work/duke" "$work/stream" "$work/folds" --check
python -m pytest -q tests/test_recovery_study.py
```

The first twelve steps without readings were checked against the original forecast. Its remaining twelve steps matched the overlap at T. With the hour revealed, the full Stream rescan and the two-hour restart matched direct forecasts at T. An independent float64 reconstruction at selected issues checked 3,840 scalar predictions across five methods with maximum absolute differences below 0.00001. We repeated the calculation with the independently reproduced fits and obtained identical aggregate files. See [forecast construction](recovery_forecast.py), [independent checks](recovery_review.py), [paired analysis](recovery_score.py) and [runner](recovery_study.py).

## Data and credit

Šaclová et al., [BUT CGM 1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cho, Kim, Bent and Dunn, [BIG IDEAs Lab 1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). We used [aligned glucose and pulse](ROLLOUT.md#source-changes-and-reuse), inserted observation gaps, replayed forecasts, and aggregated errors. The original records remain at their sources.
