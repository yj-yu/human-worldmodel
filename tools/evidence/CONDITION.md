# Updating a sensor trajectory without restarting the forecast

[Analysis plan before training](https://github.com/yj-yu/human-worldmodel/blob/765389d86ad5f5463ac6e4c25bb5e146c4a95f35/tools/evidence/CONDITION_PROTOCOL.md) · [All scores](condition_results.json) · [Group parameters](condition_fits.json) · [Previous experiment](DOSE.md) · [GRU and data](ROLLOUT.md)

**The new estimate did not clearly beat a fresh run of the GRU.** It did reduce error relative to the same model before observing the first half hour. At 60 minutes the updated pulse interval covered 92% overall but only 64% when activity was logged. The available sensor history alone could not reliably account for subsequent exercise.

![Glucose error differences and pulse coverage by activity](condition.svg)

## Data, separation and timing

We reused the frozen predictors in [the meal-bin analysis](DOSE.md), the [eligibility rules](DOSE_PROTOCOL.md) and the two releases linked in [the original protocol](ROLLOUT_PROTOCOL.md). Saclova et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), provided 3,074 matched meal bins from 56 participants in Brno. Cho et al., [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), PhysioNet, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/), provided 392 from 14 participants at Duke. Both have been studied previously. Clock alignment, the requirement for readings at 30, 60 and 120 minutes and the assumption that the entire dose is known at bin start all limit generalization. Meal bins can contain multiple items or be close to other meals.

The primary setup supplied the two hours before the meal and the index meal. We hid activity and sleep from meal onset onward and all later diary entries. The +30 rerun used exactly the same information mask. No diary was revealed by the passage of time alone. A separate **recorded** policy supplied activities and foods as logged through each prediction step. Activity and sleep were unavailable throughout at Duke. The second policy represents having a matching advance plan, which is unlikely in ordinary use.

For each of seven Brno splits:

1. The two original GRUs had been trained with 40 people's data. Neither the calibration nor the test group contributed.
2. On eight further people we estimated the mean and covariance of the error vector across all 24 five-minute bins, glucose then pulse. We did this independently for each information policy.
3. On eight test people we kept the first GRU trajectory and conditioned the error model on observed sensors, including any available subset through minute 30. All people from the test group were excluded from both fits.

We then pooled only the Brno calibration predictions. Each person contributed once. At Duke we paired that error model with the original GRU ensemble fitted on **all** Brno participants. This switch from fold-fit to full-fit residual dynamics is a limitation. No Duke measurement trained or selected the model.

## What was learned?

[Code](condition_model.py) · [Fitting and data flow](condition_fit.py) · [Scoring](condition_score.py)

For each initial forecast `f` we observed errors `r = (y − f) / scale` with scales 20 mg/dL and 15 bpm. We weighted participants equally and divided their weights equally among their meals. We centered each coordinate using its observed weighted mean `m`. If `q` is its total observed weight, we divided observed deviations by `sqrt(q)`, substituting zero for unavailable deviations. The minimum observed weight was 0.970 across calibration folds. The covariance `C` uses 90% of the resulting weighted outer products and 10% of their diagonal, plus 0.000001 times the identity in standardized units. This guarantees a solvable system, without supplying fictitious readings. Missingness may still be informative.

If `O` indexes received measurements, the conditional residual mean and covariance are

```text
m_new = m + C[:,O] solve(C[O,O], r[O] − m[O])
C_new = C − C[:,O] solve(C[O,O], C[O,:])
prediction = f + scale × m_new
```

The **prior** already includes the mean error correction. It can differ from the raw first forecast. The update learns associations among past errors and later errors. It can use only one sensor, only some times, or both. Unobserved errors are random variables under a working Gaussian model. The covariance depends on the mask and the information policy. In particular, with a fixed mask an unusually high new reading moves the mean without widening the band.

## Results

The primary endpoint was **60-minute glucose** after 30 minutes of information, with only the index meal supplied. MAE increased by **0.175 mg/dL** relative to restarting the GRU in Brno, with a 95% interval from −0.110 to +0.467 and 25 of 56 participants improving. At Duke the difference was +0.062 [−0.740, +0.832], with 6 of 14 improving. The two estimates differed in absolute terms by 4.54 and 3.56 mg/dL on average. Similar aggregate error does not mean the two trajectories agreed, or establish equivalence.

| Glucose MAE, mg/dL | Brno +60 | Duke +60 | Brno +120 | Duke +120 |
|---|---:|---:|---:|---:|
| First GRU | 16.786 | 20.616 | 13.825 | 14.507 |
| Prior | 16.896 | 20.582 | 13.975 | 14.577 |
| First 15 min | 16.961 | 20.719 | 13.916 | 14.308 |
| +30 pair only | 16.166 | 19.448 | 13.588 | 14.216 |
| Glucose only through +30 | 16.139 | 19.145 | 13.641 | 14.169 |
| Pulse only through +30 | 16.959 | 20.781 | 14.026 | 14.485 |
| Both through +30 | **16.168** | **19.395** | **13.678** | **14.151** |
| Rerun GRU at +30 | 15.993 | 19.333 | 13.444 | 14.247 |
| Hold +30 value | 20.387 | 19.492 | 20.259 | 19.311 |
| Shift entire first path by +30 residual | 20.233 | 18.700 | 19.194 | 18.908 |

- Compared to the prior, the full update improved 60-minute glucose MAE by 0.728 [0.452, 1.031] in Brno and 1.187 [0.377, 1.875] at Duke.
- Compared to conditioning just on the latest pair, the differences were +0.002 [−0.145, +0.156] and −0.053 [−0.365, +0.273]. The data do not establish that the other five bins helped.
- Compared to transferring the entire +30 residual, the full update changed error by −4.065 [−4.865, −3.297] in Brno and +0.694 [−0.965, +2.204] at Duke. The single best point estimate depends on the cohort.
- Among Brno meal bins with at least 100 g carbohydrate (234 bins, 45 people), the contrast against rerunning was −0.119 [−1.104, +0.883]. Duke had only nine people in this group. The [dose ceilings](DOSE.md) still apply. No statement about a 300 g intervention follows.
- Under the recorded policy, differences versus rerunning were +0.225 [−0.069, +0.528] and +0.015 [−0.719, +0.741]. Both policies were specified before fitting.

Every error averages over matched bins within a person, then over people. Intervals use 10,000 participant resamples and fixed model fits. They omit refitting uncertainty. Results beyond the primary comparison are exploratory with no adjustment for multiple comparisons.

## Why the intervals matter

For a single sensor at a single horizon, the 90% Gaussian band extends 1.645 model standard deviations either side of its prediction. The interval score adds 20 times the distance of a miss to total width. Lower scores are better. **These are estimates of sensor variation under this model.** They are not medical ranges or simultaneous guarantees.

| +60 glucose, index meal only | Brno prior | Brno update | Duke prior | Duke update |
|---|---:|---:|---:|---:|
| Coverage | 90.5% | 89.7% | 86.4% | 87.1% |
| Width, mg/dL | 73.41 | 69.66 | 74.51 | 71.42 |
| Interval score, mg/dL | 101.85 | 98.27 | 128.57 | 120.86 |
| Both sensors at both endpoints covered | 74.0% | 72.1% | 71.3% | 74.8% |

The +60 glucose interval score improved by 3.57 [2.25, 4.90] and 7.71 [0.93, 12.88] mg/dL. The final row is the fraction of bins with **all four** realized endpoints inside their respective intervals. There is no 90% target for that joint event.

### The pooled pulse coverage hides missed activity

| Brno pulse, +60 | Bins | People | MAE, bpm | Width, bpm | Coverage |
|---|---:|---:|---:|---:|---:|
| Index only, all | 3,074 | 56 | 10.07 | 48.13 | 92.3% |
| Index only, activity logged | 255 | 51 | 22.58 | 48.08 | **63.8%** |
| Index only, no activity logged | 2,819 | 56 | 8.77 | 48.13 | 95.4% |
| Recorded, all | 3,074 | 56 | 8.98 | 40.05 | 90.9% |
| Recorded, activity logged | 255 | 51 | 12.37 | 39.85 | **80.7%** |
| Recorded, no activity logged | 2,819 | 56 | 8.47 | 40.05 | 92.5% |

The scoring subgroup uses any recorded activity in the full first hour, including time after the update. An absent entry does not establish rest. With activity logged, mean signed error was −15.67 bpm in the index-only policy and +0.51 bpm using the recorded schedule. The latter was still undercovered. Policy differences also reflect the separate error fits and other logged events. We cannot attribute the change to exercise alone. Duke has no comparable activity field.

**Next test.** Separate activity in the observed and unobserved half hours. Compare updating the error law using only the sensor prefix with explicitly presenting an activity plan. Test calibration across the activity boundary on participants absent from training, without choosing interval widths using later realised activity.

## Reproduce

Prepare the verified source directories and frozen fold fits as in [DOSE.md](DOSE.md#reproduction). Use the same NumPy and CPU PyTorch environment.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python tools/evidence/condition_study.py "$work/brno" "$work/duke" "$work/folds" --check
python tools/evidence/condition_figure.py --check
python -m pytest -q tests/test_condition.py
```

`--write` rebuilds both files of summaries. The study script checks hashes and the previous recorded-policy errors. The [independent reconstruction](condition_check.py) uses separate session eligibility and GRU feature construction, NumPy gates, explicit weighted outer products and scalar observations in reverse order. Across 36,888 Brno endpoint calculations the largest discrepancy was below 0.000014. The primary contrast and interval endpoints agreed within 0.0000001. No participant-specific path, residual or covariance was exported.
