# When a walking log hides the pace

[3D comparison in Korean](../../docs/40-walking-response.md) · [Analysis plan committed before fitting](https://github.com/yj-yu/human-worldmodel/blob/7769548d4e93524698f1f6c5149cff3414a9a3e9/tools/evidence/BREAKS_PROTOCOL.md) · [All estimates](breaks_results.json) · [Model](breaks_model.py) · [Independent calculation](breaks_check.py) · [Training plan in Korean](../../docs/35-training-plan.md)

A 3.2 km/h walk and a 6.0 km/h walk produce exactly the same inputs to our [paired glucose and pulse model](ROLLOUT.md) if their timing is the same. Its training diaries encode the fraction of the five-minute interval spent walking. A larger recurrent state cannot recover a future speed missing from those inputs.

**Adding speed made a modest difference to raw pulse error in this sample. The advantage disappeared when we accounted for variation in training people.** The direction reversed when we measured change from the start of each visit. An exploratory signal for skin temperature over the calf merits replication.

![Matched heart rate and calf temperature, with and without removal of the baseline and with two estimates of uncertainty](breaks.svg)

## One pace excluded from training

Twenty-one adults each sat for three hours on three days in random order. After a common warm-up, they sat continuously (C) or got up for five minutes of treadmill walking at minutes 50, 100 and 150 at 3.2 (L) or 6.0 km/h (M). The first measurement after a break was close to it. Later measurements were farther away. Each time point combines a different delay, number of walks and total time sitting. We cannot distinguish the effects of these three factors.

Leave a person and **all** their visits out, then exclude **all M visits** in training. Take the difference of L and C at each follow-up in the other 20 people. Learn one linear readout of two decaying states driven minute by minute by speed. Predict what changes when speed increases from L to M. The model never sees a training outcome for that faster speed. The two branches begin in the same state. No visit label, participant input or physiological measurement is needed to run the difference model. Its contrast is a population prediction, shared across people given the same training data. No parameters were tuned on the scores.

| Pulse, M minus L (bpm) | 60 min | 120 min | 180 min |
|---|---:|---:|---:|
| Observed paired mean | +5.43 | +5.24 | +5.52 |
| Existing Brno GRU | 0 | 0 | — |
| Existing equations | +3.95 | +0.03 | <0.01 |
| Learned with L and C | +0.86 | +1.02 | +1.05 |
| Learned with both speeds and C | +2.49 | +2.63 | +2.62 |

**Primary comparison.** At 60 and 120 minutes the mean absolute error (MAE) for M minus L declined from 6.952 to 6.397 bpm. The paired difference was −0.555 bpm, with 17/21 improvements, no ties and four deteriorations. Omitting any single scored error gave −0.643 to −0.510 bpm. Only a small part of the observed average difference was recovered. No individual effect was identified.

Resampling the 21 held-out errors 10,000 times gave [−0.857, −0.213] bpm. Those errors share most of their training visits. Resampling **people and repeating the fits** gave [−1.954, +1.076] bpm. Within each draw all copies of the tested person are excluded from training. The latter interval includes both a possible gain and a loss. Both are descriptive percentile intervals with limited information about participants and no resampling of occasions within person.

| Same 60 and 120 min, paired pulse MAE | M−L | L−C | M−C |
|---|---:|---:|---:|
| Predict zero | 6.95 | 6.03 | 8.69 |
| Brno GRU | 6.95 | 9.09 | 7.27 |
| Existing equations | 6.37 | 7.39 | 7.83 |
| Train on L and C | 6.40 | 6.36 | 7.94 |
| Train on M and C | 5.45 | 6.91 | 6.94 |
| Train on all, omit speed | 6.95 | 7.17 | 7.24 |
| Train on all, include speed | 5.61 | 6.73 | 7.00 |
| Other people's mean per arm and time | 5.58 | 6.35 | 6.89 |

Every in-study fit in the table excludes the person being evaluated. Training on M answers a different question. Predicting the mean in each arm requires examples of that exact schedule. Brno uses its usual two-hour synthetic prehistory. In both walking branches all 24 future steps, including forecasts for both output channels, were identical. The equations used the same walk schedule, a fixed profile and the five-minute mean pulse ending at each follow-up. If we use the nominal sample alone or the five following minutes, their M−L error becomes 6.70 or 6.87. The L-trained error is 6.40 in both alternative windows. There are no glucose outcomes.

## Why a baseline matters

Subtracting each visit's own starting measurement changes both the training label and the test label. Testing the resulting model was planned. We additionally crossed both choices **after** seeing the findings to explain the reversal.

| Pulse MAE for M−L (bpm) | Predict zero | Train on raw L−C | Train on changes in L−C |
|---|---:|---:|---:|
| Evaluate raw levels | 6.95 | 6.40 | 7.68 |
| Evaluate change from baseline | 7.19 | 6.72 | 7.74 |

At the fork the pre-break difference between L and C already averaged **+2.29 bpm**. The difference between M and L was only **+0.10 bpm**. Removing baselines during training moved the mean predictions by 1.94 and 2.01 bpm at the two times. The predicted speed difference then became negative at both times. Scaling an L−C contrast by pace risks scaling day-to-day differences too. No pulse advantage over the zero forecast survived the refit uncertainty on either target.

## Other channels

The same procedure was applied independently to every output. Values below are MAE differences versus predicting zero for M−L at the first two follow-ups, with 95% person-refit limits. Negative is better. These are unadjusted secondary checks. Signals share people and visits. MAP is derived from both pressure measurements.

| Outcome | Raw visit | Change from visit baseline |
|---|---:|---:|
| Pulse, bpm | −0.555 [−1.954, +1.076] | +0.549 [−0.641, +2.673] |
| Systolic pressure, mmHg | +0.149 [−0.325, +0.958] | +0.202 [−0.723, +2.628] |
| Diastolic pressure, mmHg | −0.018 [−0.267, +0.599] | −0.034 [−0.442, +0.198] |
| Mean pressure, mmHg | +0.018 [−0.268, +0.563] | −0.024 [−0.530, +1.127] |
| Thigh skin, °C | −0.064 [−0.131, +0.078] | −0.035 [−0.167, +0.178] |
| Calf skin, °C | −0.177 [−0.344, +0.078] | −0.363 [−0.481, −0.140] |

For change in calf temperature, error fell from 1.530 to 1.167 °C, improving for 18 of 21 people. The initial M−L difference averaged −0.555 °C. Removing it increased the target contrast. The workbook provides two leg sites per side and four times. The preprint has limited detail about thermography. No interpretation as core temperature or internal heat flow is warranted. A useful replication would fix the calf outcome first, vary the timing independently of dose, measure room conditions and repeat each person's control and walking days. Without those repeats, do not infer an individual response to walking.

## Reproduce

The data are [Antônio Ribeiro Neto, Figshare v1](https://doi.org/10.6084/m9.figshare.32736966.v1), 2026. The related [Research Square preprint](https://doi.org/10.21203/rs.3.rs-10657442/v1) identifies the same dataset. See [the source and permissions](BREAKS_PROTOCOL.md#source). The derived means, bilateral averages, timing assumptions, coefficients, figure and scores are our adaptations under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). No endorsement is implied. No individual values are redistributed.

Run from the repository root with Node and Python 3.12, NumPy 2.5.5 and openpyxl 3.1.5. The loader checks the file digest, labels, numeric order, times and completeness. The independent pressure identity check was within 1 mmHg in 84/84 cases per arm. The source identification column for moderate systolic pressure is excluded. No source measurements are passed to the JavaScript reference.

```sh
work=$(mktemp -d)
curl --fail --location https://ndownloader.figshare.com/files/65694513 --output "$work/visits.xlsx"
python tools/evidence/breaks_study.py "$work/visits.xlsx" --check
python tools/evidence/breaks_check.py "$work/visits.xlsx"
python tools/evidence/breaks_figure.py --check
python tools/evidence/breaks_assets.py --check
pytest -q tests/test_breaks.py tests/test_breaks_assets.py
```

The [offline export](breaks_assets.py) keeps the 21-person coefficients, arm means and validation summaries. Only speed drives the new state. The exported script reproduces a direct convolution for six signals, four choices of training data and both targets on arbitrary unseen timings. The optional trial markers require two distinct matching walking plans and no shared exercise within the window. They do not certify a match to each visitor's other exposures or preceding state. In the demo the separate whole-body line uses the current profile and minute-end pulse. The reference above uses the frozen profile and a closing five-minute window.

Use `--write` in place of the first `--check` to regenerate the full record. It includes absolute arm errors, all three contrasts, mean predictions and errors by time, all variants, coefficients and frozen code hashes. [A second calculation](breaks_check.py) uses elapsed time since each completed bout, augmented least squares and resampled indices. It reproduced 236 summary numbers including all primary refit limits within 5 × 10⁻⁹. It shares the workbook loader. Tests perturb omitted-person outcomes and all moderate-speed outcomes and check causality on arbitrary schedules.
