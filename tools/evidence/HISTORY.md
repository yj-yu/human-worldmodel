# Sensitivity to earlier glucose and its predictive value

[Analysis plan at 3063eff](https://github.com/yj-yu/human-worldmodel/blob/3063efffc9d7cde05ca04d18f5d58edbb4d41387/tools/evidence/HISTORY_PROTOCOL.md) · [Results](history_results.json) · [Fit hashes](history_fits.json) · [Try two histories](../../docs/33-meal-histories.md) · [Training decisions](../../docs/17-action-world-model.md)

**In the external evaluation, using two hours of glucose reduced mean absolute error by an estimated 0.25 mg/dL at 60 minutes.** The 95% interval includes a small increase in error. If we simply removed earlier glucose at evaluation the apparent advantage was 2.53 mg/dL. The difference between these two tests matters for deciding what a world model should remember.

![60-minute glucose error with the true history minus error from refitting with limited history, masking only at evaluation, or exchanging earlier paths.](history.svg)

## A controlled refit

Every origin supplies 24 five-minute bins of pulse, clock, available meal and activity information. Future logs are hidden in the primary evaluation (H). The **long** model sees up to 24 glucose readings. The **short** model sees only the final glucose reading during both training and evaluation. Even the short model has recurrent state. Interstitial glucose is the sensor outcome. We score the bin ending at +60 minutes.

We used the [original paired GRU](ROLLOUT.md), two seeds, fixed 16-epoch fits, a 32-unit state, the same windows, person groups, targets, optimization, schedule masks and missingness logic. We mask each restricted sensor **before** building forward-filled levels, flags and ages. Eligibility is assessed once on the complete source. These results apply to people with adequate records, even when we subsequently remove measurements. [Implementation](history_train.py) and [evaluation](history_score.py).

| Group | People | Origins | Long MAE | Short MAE | Long − short [95% limits] | Improved |
|---|---:|---:|---:|---:|---:|---:|
| **Duke**, Brno weights fixed | 15 | 3,795 | 12.966 | 13.218 | **−0.252 [−0.614, +0.078]** | 8 |
| Brno, held-out folds | 56 | 22,006 | 11.459 | 12.242 | −0.783 [−0.951, −0.620] | 51 |

Every person receives equal weight. We average errors within person, then take paired differences and resample people 10,000 times at fixed weights. On Duke the point estimate ranged from −0.317 to −0.156 mg/dL when we dropped one person at a time. Separate seeds gave −0.156 and −0.287. Both point in the same direction, with intervals including zero. The two fitted predictors differ by **4.36 mg/dL** on average in their Duke forecasts, much more than the estimated error reduction. Neither a clear improvement nor equivalence is established on the external data.

## How far back?

The table gives glucose MAE in mg/dL under H. Each length uses separately trained models. The last two rows are references.

| Glucose minutes | Pulse minutes | Brno +30 | +60 | +120 | Duke +30 | +60 | +120 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 5 | 120 | 10.97 | 12.24 | 13.18 | 10.21 | 13.22 | 14.91 |
| 15 | 120 | 10.96 | 12.22 | 13.12 | 10.35 | 13.34 | 14.93 |
| 30 | 120 | 10.72 | 11.87 | 12.83 | 10.27 | 13.13 | 14.75 |
| 60 | 120 | 10.43 | 11.61 | 12.58 | 10.38 | 13.13 | 14.66 |
| 120 | 120 | 10.31 | 11.46 | 12.42 | 10.36 | 12.97 | 14.63 |
| 120 | 5 | 10.35 | 11.46 | 12.38 | 10.25 | 12.96 | 14.54 |
| 5 | 5 | 11.05 | 12.29 | 13.16 | 10.36 | 13.17 | 14.83 |
| 120 (ridge) | 120 | 10.75 | 11.93 | 12.94 | 10.96 | 13.59 | 15.54 |
| Hold final value | — | 12.54 | 14.38 | 16.15 | 10.22 | 14.08 | 17.43 |

At +60 minutes on Duke, keeping all pulse given full glucose barely affected glucose error (+0.002 mg/dL) but helped pulse itself (8.22 versus 9.06 bpm). Holding glucose fixed at its last observation beat the two-hour GRU at +30 minutes on Duke. Selecting one history length or horizon from these comparisons would use the test data again.

Giving each available diary entry as its bin starts (F) yielded a long-minus-short change of −0.337 [−0.706, −0.003] mg/dL in Duke. In 422 origins from 14 people with a meal logged in the first 30 minutes, this difference was −0.330 [−0.742, +0.080] with F and −0.237 [−0.749, +0.237] with H. These subgroup labels and the F schedules are only known retrospectively. These are point-in-time MAEs. The [delayed meal study](DELAY.md) also reports trajectories averaged over all 24 future steps.

### What breaks when a predictor loses an input?

With the **long** weights held fixed, remove the first 23 glucose readings. In Duke the 60-minute MAE becomes 15.50, worse than simply holding the last glucose (14.08). The change in favor of the true history is −2.534 [−3.689, −1.490] mg/dL. In Brno it is −1.969 [−2.451, −1.504]. Every retained training window had at least 18 observed glucose bins. A single observation is outside that pattern. This test measures sensitivity to unexpected loss of history. The refit estimates what this same architecture can learn if built for that restriction.

## Same person, same current levels, another path

A second check keeps the long weights and the entire pulse sequence. We replace only the previous glucose path with one from at least four hours earlier in the same recording. For the main match the earlier path must end within 2 mg/dL glucose, 10 bpm pulse and three hours on a circular clock. We shift the earlier trace to the same final glucose. For the exact match **no shift is needed**. Clock and all action inputs remain unchanged. The [matcher](history_match.py) runs a separate scalar check for every choice. Windows may share earlier observations. See [tie, range and completeness rules](HISTORY_PROTOCOL.md).

| Group and match | People | Origins | Mean absolute forecast difference | True minus exchanged MAE [95% limits] | Improved |
|---|---:|---:|---:|---:|---:|
| Brno, similar | 56 | 11,854 | 4.49 | −0.902 [−1.081, −0.722] | 51 |
| Duke, similar | 14 | 2,035 | 4.44 | +0.039 [−0.245, +0.301] | 6 |
| Brno, exact | 56 | 8,165 | 4.25 | −0.842 [−1.043, −0.631] | 50 |
| Duke, exact | 14 | 948 | 3.98 | +0.089 [−0.240, +0.449] | 7 |

Complete glucose histories were available for 19,665 Brno and 3,756 Duke origins. In the exact-match subset in Duke, **repeating** the final glucose for every past bin even yielded a lower MAE than the actual path (11.47 versus 12.04). On exact matches with opposite 30-minute trends of at least 10 mg/dL, the true-minus-exchanged MAE was −2.37 [−3.61, −1.09] in Brno (410 origins, 50 people) and +2.52 [−1.47, +6.05] in Duke (38 origins, 12 people). Selection for repeatable endpoints changes the sample. An exchanged path can contradict meal or pulse timing. A predictive response to the path does not establish a physiological mechanism.

## Implications for training

1. Refit a simpler model at the same input budget before assigning importance to a history. Include a hold-last and direct linear control for each endpoint.
2. Check whether the actual earlier path improves accuracy when the final level is fixed. Report how much of the population can be matched. Keep synthetic path sensitivity separate from performance on recorded outcomes.
3. [Study cadence and outcome device separately](HISTORY_SENSOR.md). Brno used a Dexcom G7 and ECG-derived timing, Duke a Dexcom G6 and wrist-derived HR. Both glucose streams have nominal five-minute sampling. Differences in study population, logging, missingness and processing preclude attributing the results to a particular device.

This is a public exploratory protocol, without independent registration. We had seen earlier results on both datasets. Overlapping windows reduce the amount of independent information, the external sample has 15 people, intervals condition on fitted weights and the many secondary comparisons have no multiplicity correction. No test validates treatment decisions, urine composition or an individual's counterfactual outcome. The default model is unchanged.

## Reproduce

Use the [original setup](ROLLOUT.md#reproduce-the-calculations) through the original grouped models and the Duke data download. Keep the same `work` directory and thread limits. The scripts use Python 3.12, NumPy 2.5.5 and CPU PyTorch 2.12.1. Each fitting run needs a fresh directory outside the checkout.

```sh
python tools/evidence/history_train.py "$work/brno" "$work/folds" "$work/history" --jobs 3 --check
python tools/evidence/history_study.py "$work/brno" "$work/duke" "$work/folds" "$work/history" --check
python -m pytest tests/test_history_model.py
```

Each run trains six histories × eight partitions × two initializations. Each of the 48 files also contains two direct ridge controls. The seventh history uses the original locked models. Two separate CPU runs took 780 and 831 seconds with three training processes. Each produced the same 48 files byte for byte, and the second analysis reproduced the scores and SVG. We verify all hashes, reference MAEs, unchanged targets, identical inputs after masking, and the two matching algorithms. Different numeric libraries may change last digits.

Data from Šaclová et al., [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and Cho, Kim, Bent and Dunn, [BIG IDEAs Lab v1.1.3](https://doi.org/10.13026/aw6y-fc44), [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215). We aligned records, limited observed inputs, trained on Brno and computed aggregate errors. No recording, matched trace or participant identifier is included.

## Browser replay

[Try the six choices](../../docs/33-meal-histories.md). The original and delayed predictors are unchanged. Three more Brno ensembles cover last-only, spaced and recent glucose histories. A sixth option masks earlier glucose only at evaluation using the original weights. The browser artifact includes the three new parameter sets, their scales, observation positions, version, credit and **Brno and Duke** aggregate scores. No paired-device data enter the simulator. Only the two selected forecasts enter the CSV. Changing the glucose input mask cannot change the organ calculation.

After reproducing these fits and the [two cadence controls](HISTORY_SENSOR.md#reproduce), run with Node 24 and the same Python environment.

```sh
python tools/evidence/history_assets.py --history "$work/history" --cadence "$work/cadence" --check
python tools/evidence/history_verify.py "$work/duke"
python -m pytest tests/test_history_assets.py tests/test_meal_fork.py tests/test_delay_model.py
```

To regenerate from the fits, omit `--check` in the first command. With just a checkout, `python tools/evidence/history_assets.py --check` checks the three parameter digests and rebuilds the metadata from the public reports.

The four additional choices reproduced the 3,795 Duke histories for all five information policies across 24 future bins. Over 1,821,600 predicted glucose/pulse pairs, maximum absolute differences were below 0.000022 against PyTorch and 0.000004 against NumPy. The test also changes excluded inputs, checks the evaluation mask against the original model and checks split continuations after serializing state on selected batches. These are numerical agreement checks. See the tables above for errors against actual observations.
