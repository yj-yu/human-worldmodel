# What changes after the first half hour of a meal?

[Protocol before this analysis](https://github.com/yj-yu/human-worldmodel/blob/280eb1e22b57a88ee502064df5028ca9824df41e/tools/evidence/DOSE_PROTOCOL.md) · [Aggregate results](dose_results.json) · [Reproduce](#reproduction) · [3D replay](../../docs/41-issued-forecasts.md) · [Training plan](../../docs/35-training-plan.md)

**At the same one-hour target, revealing the first half hour of glucose and pulse reduced mean absolute glucose error by 0.80 mg/dL in Brno and 1.27 mg/dL at Duke.** Prediction changes were much larger than accuracy gains. The benefit versus simply carrying the most recent glucose value forward differed between datasets.

This is a planned secondary analysis of previously explored data. We used two public cohorts and the [original fitted network](ROLLOUT.md). We examined the model's ability to use information in recorded schedules. A changed prediction after a simulated meal cannot establish what would happen after eating it.

![Carbohydrate support, paired differences and errors at 60 minutes](dose.svg)

## How much information does a box contain?

The demo assumes 12 units with 300 g carbohydrate and 84 g fat. The GRU accepts at most 150, 60 and 75 g per five minutes of carbohydrate, fat and protein, respectively. A larger amount with otherwise identical encoded values is indistinguishable to the GRU. We audited these limits on the raw food logs before clipping. One bin includes every entry whose start falls in that five-minute interval. Each bin counts once even if it falls within several forecast windows. A bin need not be a whole meal.

| Source and scope | All bins | Known doses | Carbohydrate >150 g | Carbohydrate ≥300 g | Also fat ≥84 g |
|---|---:|---:|---:|---:|---:|
| Brno, in sensor span | 4,091 | 4,091 | 70 | 3 | 1 |
| Brno, training windows | 3,582 | 3,582 | 55 | 3 | 1 |
| Brno, future part | 3,399 | 3,399 | 50 | 3 | 1 |
| Brno, matched targets | 3,074 | 3,074 | 44 | 3 | 1 |
| Duke, in sensor span | 642 | 565 | 18 | 1 | 1 |
| Duke, evaluation windows | 539 | 473 | 14 | 1 | 1 |
| Duke, future part | 495 | 434 | 12 | 1 | 1 |
| Duke, matched targets | 392 | 392 | 11 | 1 | 1 |

The Brno training windows are the union of 22,006 eligible four-hour segments before log masking in the full fit. The held-person evaluations use subsets of this material. The Duke windows are the union of 3,795 segments, unused for fitting. The matched evaluation starts a new forecast at each eligible onset and can include bins beyond the old half-hour sampling grid. One of the 15 Duke people with sensor windows had no in-span meal bin.

- Of the 55 Brno training bins above the carbohydrate ceiling, three were at least 300 g. Those three came from two people. Two more bins were exactly 150 g. Fat exceeded its ceiling in 49 bins and protein in 27. Counts across nutrients can overlap.
- Multiple entries in a bin sum only when all three fields of every entry are finite and nonnegative. Otherwise the bin retains its timestamp and no nutrient quantities. The newly aggregated, then capped values were checked against the input channels for every session.
- **There is no evidence here for a dose response to a box.** The last column counts bins meeting two lower bounds. It identifies neither the food nor a prescribed portion. One such bin in each release, collapsed inputs and no visit with a controlled alternative make the intended contrast unidentifiable.

## Design

Use only verified food and sensor files from the original project releases, preserving the five-minute bins, preprocessing, local time conventions and missing-channel indicators. Define `t` as the start of the meal bin. Use a 24-bin history ending just before `t`, then shift the origin by six bins. Score predictions for the **same** intervals `[t+55,t+60)` and `[t+115,t+120)` in minutes. The model sees realized diary entries as each bin is simulated, with no events after a target supplied to its prediction. Real-world diary entry and sensor upload times were not provided. All results assume the relevant inputs are available immediately.

| Calculation | Sensor observations | Role |
|---|---|---|
| First | `[t−120,t)` | Original forecast |
| No new readings | `[t−90,t)` | Advance 30 min without revealing either sensor, including their availability |
| Updated | `[t−90,t+30)` | Same clock, history length, entries and model, with the first 30 min revealed |
| Last value | Final measured bin before `t+30` | Carry the latest pair forward unchanged |

Each reissue starts from a fresh encoding of its 24-bin window. In the masked half hour both freshness flags stay off, observation ages increase and levels are carried forward. This deliberately pushes the model into a setting where its last six paired readings are missing. The model was trained at origins with both most recent measurements present. A difference from this masked prediction is not a real-world sensor benefit estimate. Comparing the first prediction against the update also changes the time remaining and drops old readings.

### Sequential attrition

| Exclusion | Brno | Duke |
|---|---:|---:|
| In-span meal bins | 4,091 | 642 |
| Missing dose | 0 | 77 |
| Insufficient recorded time span | 82 | 13 |
| Missing pair before t | 540 | 104 |
| Fewer than 18 readings of either channel in the initial 24 bins | 95 | 22 |
| Missing pair before t+30 | 95 | 7 |
| Insufficient reissue history | 0 | 0 |
| Incomplete pair at either target | 205 | 27 |
| **Included** | **3,074** | **392** |
| **Contributing people** | **56** | **14** |

Both histories and targets must pass for every comparison. Retrospective completeness can select particular types of meals. Use a person's average across eligible bins, then average across people. Brno predictions come from seven held-person splits with two seeds per split. No test person enters their own training or calibration folds. Duke uses the full Brno ensemble with sleep and activity masked throughout. Intervals are percentile limits over 10,000 participant draws, keeping all models fixed. These limits exclude refitting uncertainty. Results outside the Brno 60-minute glucose contrast of Updated minus No new readings are secondary. No multiplicity correction was made.

## What changed and what improved?

| Difference in MAE, updated minus comparator | Brno, 60 min | Duke, 60 min |
|---|---:|---:|
| Glucose vs no new readings, mg/dL | **−0.802 [−1.108, −0.516]** | −1.267 [−2.361, −0.134] |
| Glucose vs first, mg/dL | −0.684 [−0.979, −0.405] | −1.171 [−2.348, +0.094] |
| Glucose vs last value, mg/dL | −4.702 [−5.464, −3.983] | −0.324 [−1.364, +0.738] |
| Pulse vs no new readings, bpm | −1.356 [−1.647, −1.089] | −0.449 [−1.662, +0.330] |

Revealing the first half hour changed 60-minute glucose forecasts by **6.17 mg/dL** on average in absolute terms in Brno and **6.52 mg/dL** at Duke. The signed shifts were +0.74 and −2.13 mg/dL. MAE fell for 41 of 56 people and 11 of 14. These metrics answer different questions. A conspicuous jump in an interactive prediction can be a small improvement, no improvement or a deterioration.

- At **120 minutes**, updated minus no new readings gave −0.370 [−0.588, −0.159] mg/dL in Brno and −0.336 [−0.897, +0.274] at Duke. Compared with carrying forward the last value, differences were −7.03 and −5.31 mg/dL.
- With **no other meal entry** in the following 115 minutes, 1,633 Brno and 243 Duke bins remained. The same 60-minute comparison gave −1.038 and −1.469 mg/dL. These are time windows with no further recorded start. They do not establish single-food exposure or fasting.
- For **≥100 g of carbohydrate**, Brno had 234 bins from 45 people. The 60-minute update versus no new readings gave −0.233 [−1.651, +1.535] mg/dL. Versus the first prediction it gave +0.042 [−1.387, +1.816]. There were 34 bins from nine people at Duke, below the planned ten-person minimum. We report counts only.
- **What if the nutrient amounts were unknown?** We masked only the index dose and its availability flag, keeping its timing and all other entries. At 60 minutes in Brno the known dose reduced MAE by 0.625 mg/dL at first and by 0.224 after updating. The attenuation was +0.401 [+0.181, +0.616]. At Duke the reductions were 2.898 and 2.625, a change of +0.272 [−0.548, +1.176]. These contrasts depend on how the trained network interprets a masked past versus a masked future meal.

### Time fields

All Brno matched bins had their earliest log in the first half of the bin. At Duke 346 of 392 did, with an update contrast of −1.327 mg/dL. There were six people in the second half and we suppressed that estimate. The time within a bin can reflect timestamp rounding.

Brno has no meal end field. The [Duke release description](https://physionet.org/content/big-ideas-glycemic-wearable/1.1.3/) describes end datetimes. Among 1,266 in-span item rows, 577 had no end, and 689 supplied clock times without a date. Comparing clocks within the same day gave 618 positive differences, 56 ties and 15 negative differences. Of the positive gaps, 565 were between five minutes and two hours inclusive. We did not infer midnight rollovers, impute durations or use end fields in forecasts. These item rows can refer to parts of the same meal.

## Reproduction

See the [original data notes and download commands](ROLLOUT.md#reproduce-the-calculations) for the exact environments, local files and Brno checkpoints. With those data **outside** the repository, run from the root.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/dose_study.py "$work/brno" "$work/duke" "$work/folds" --check
python tools/evidence/dose_figure.py --check
python -m pytest tests/test_dose.py
```

The [main calculation](dose_score.py) uses batched PyTorch inference. The [second calculation](dose_check.py) starts from the original releases' aligned measurement and event bins. It independently selects eligible targets, constructs each history and its masking, runs the NumPy GRU recurrence and resamples people. Maximum absolute discrepancy across **83,184** predictions was below 0.000014 in the corresponding output units. The largest discrepancy for the primary statistic and its interval endpoints across both sources was below 0.0000003 mg/dL. Test data for boundary and perturbation checks are synthetic. No food labels, participant rows or identifiers are published.

## Sources and transformations

- Saclova, Nemcova, Goldschmidt, Kralik, Chlibkova, Smital, Smisek and Hubalek. [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Cho, Kim, Bent and Dunn. [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).

Adaptations here include dose aggregation, window selection, paired forecasts, error summaries and the figure. No endorsement is implied.
