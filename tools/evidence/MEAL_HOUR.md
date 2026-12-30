# What did the one-hour observation add?

**Result.** For a forecast of the two-hour change in continuous glucose monitor
(CGM) readings, the one-hour model reduced participant-weighted mean absolute
error (MAE) by **2.93 mg/dL** versus the half-hour model in the primary external
cohort. Eleven of 14 participants in Duke had lower MAE. A simple decay rule
with the same one-hour information had a slightly lower mean error than the fit.
We retain the original [30-minute default](MEAL_SENSOR_UPDATE.md) and make the
[one-hour comparison](../../docs/139-meal-hour.md) optional.

This is a retrospective follow-up using previously examined cohorts. We
[specified the comparisons](https://github.com/yj-yu/human-worldmodel/blob/5610168471e104b6be4fd489bebd66343daa0ab5/tools/evidence/MEAL_HOUR_PLAN.md)
before fitting, then
[committed the weights, widths and internal checks](https://github.com/yj-yu/human-worldmodel/tree/3b3a1872f04f82ed7db527db2bd74a5776886acf/tools/evidence)
before scoring those parameters on external data. All methods share the
same meals within a comparison. A forecast from +60 minutes has a shorter
lead time than one from +30. Their difference combines that advantage with
a new reading and a different set of fitted parameters.

## Data, eligibility and credit

All numbers refer to CGM changes from a visit-specific baseline. Sensor
results do not validate hidden digestive or renal states. The study cannot
identify a person's response to a different meal or support any diagnosis,
dosing or diet decision. We export aggregate comparisons and fitted parameters
only. Review the licenses before using any source.

- **Development.** Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin
  Kralik, Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek,
  [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60), PhysioNet,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  We selected paired meal logs and CGM streams, converted mmol/L with the
  factor 18.0182, derived changes, fitted regressions and estimated interval
  widths. The [parser](sensor_sources.py) counted 65 records, two lacking a
  required file. Among 4,218 meal onsets we excluded 3,455 with neighboring
  intake, 25 with insufficient span, 44 for nutrient data, 18 for missing
  baseline, 18 for missing endpoints and six for early coverage. Ten of the
  remaining 652 lacked a complete new prefix. The result was **642 meals
  in 58 people**. The simulator uses zero as a placeholder for missing fibre.
- **Primary external test.** Contains information from Cho, Kim, Bent and
  Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44),
  PhysioNet under [ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/).
  We derived nutrient totals, onset times and CGM changes from logged meals.
  The [Duke selection](sensor_train.py) retained 150 of 692 onsets in 14
  participants. All 150 had all three inputs.
- **Second external test.** [Hall et al., PLOS Biology (2018)](https://doi.org/10.1371/journal.pbio.2005143),
  [S6 Data](https://doi.org/10.1371/journal.pbio.2005143.s015) and
  [S5 Table](https://doi.org/10.1371/journal.pbio.2005143.s009),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We used the
  three published breakfast compositions. Of 176 Stanford series, 120
  breakfasts in 29 people passed the [complete-grid rule](transfer.py).
  Baseline was the median at −15, −10 and −5 minutes. Use exact +120.
- **Stress test.** Javier Gonzalez, [Mendeley Data v1](https://doi.org/10.17632/3m82byt9s3.1),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
  [Hutchins et al., AJCN (2025)](https://doi.org/10.1016/j.ajcnut.2025.02.024).
  The Bath crossover includes 105 fasted visits, seven per person, with
  protocol-specific simulated curves. Convert mmol/L with factor 18.0156.
  Use the exact CGM values at 0, 15, 30, 60 and 120 minutes. The previous
  Bath model used all these participants, so we omit it in this test.

The [shared sampling rules](sensor_study.py) for Brno and Duke require no
other logged intake from −180 to +120 minutes and a sensor span covering that
window. Combine simultaneous entries and enforce the existing nutrient bounds.
Take the median of at least two readings in [−15, 0) as baseline. Require an
observation within 2.5 minutes of +60 and +120. Only the closest +120 value
is used for the label, with ties going to the earlier value. For **input**,
take the last available value in each of (10, 15], (25, 30] and (55, 60].
A +60 eligibility measurement after 60 cannot enter the model. Complete
outcomes and future meal isolation select these cases retrospectively.
The design gives no guarantee of prospective availability or sensor latency.

## Model and calibration

The [replay](meal_hour_data.py) sends nutrient totals or named protocols to
the original local [simulator](meal_sensor_sim.cjs). Logged meals use the
standard virtual body at 08:00. There is no personalization or unobserved
activity reconstruction. Its synthetic tissue-fluid time constant is 9.7 min.
Let `b` be its predicted changes and `y` the observed changes, in mg/dL.
For cutoff `c` use `P = (15, 30)` or `P = (15, 30, 60)`.

```text
r(t) = y(t) − b(t)
a(c) = b(120) + r(c) exp((c − 120) / 45)
x(c) = [1, r(P) / 20, b(120) / 20]
forecast(c) = a(c) + 20 x(c) β(c)
```

Fit one [Huber regression](meal_hour_model.py) per cutoff on
`(y(120) − a(c)) / 20` at threshold 1, with a penalty of `0.05 × sum(β²)` on
slopes only. Use iteratively reweighted least squares until the maximum
absolute parameter change is at most 1e−10. Each participant receives equal
total weight, split equally among their meals. The sensor-only fit sets all
`b` to zero. Decay uses `a` directly. Other references use zero change, the
last recorded change, the body alone, or the previous frozen Bath prediction
with its original band.

[Cross-validation](meal_hour_fit.py) holds out a whole person. For each outer
test participant, predict each of the remaining 57 people after excluding both
of them from training. One fit suffices for each of the 1,653 unordered pairs.
The left 90th percentile of the absolute inner errors, equally weighted by
person, gives the symmetric interval radius. Use separate radii for all methods.
Fit all 642 meals for transfer and use the single-holdout errors for the
transfer radii. The [external scorer](meal_hour_transfer.py) checks the fit
digest before accessing external files. Neither an external person nor the
120-minute outcome can inform a forecast for that person.

## Results at +120 minutes

The [scorer](meal_hour_score.py) averages each person's errors, then averages
over people. Differences subtract the comparator's MAE. Negative favors the
first method. Brackets are paired 95% percentile intervals from 10,000
resamples of whole participants with the predictions fixed, seed 39712.
The primary comparison is the Duke row of the second table. The rest are
descriptive, without multiplicity adjustment. Repeated meals are dependent
and the intervals leave training uncertainty out.

| MAE, mg/dL | Zero | Body | Bath +30 | Decay +30 | Fit +30 | Last +60 | Sensor fit +60 | Decay +60 | Fit +60 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Brno | 15.50 | 14.79 | 15.47 | 14.61 | 13.52 | 18.28 | 12.60 | 13.05 | 12.56 |
| Duke | 30.84 | 25.71 | 30.29 | 25.18 | 26.78 | 23.81 | 24.26 | 23.79 | 23.85 |
| Stanford | 17.55 | 17.76 | 17.34 | 18.02 | 16.32 | 25.11 | 14.75 | 16.19 | 15.07 |
| Bath | 8.41 | 15.53 | — | 18.93 | 15.45 | 33.56 | 16.79 | 15.83 | 15.90 |

| Fit +60 minus | Fit +30 | People improved | Decay +60 | Sensor fit +60 |
| --- | ---: | ---: | ---: | ---: |
| Brno | −0.96 [−1.49, −0.44] | 41 / 58 | −0.49 [−0.94, −0.04] | −0.04 [−0.20, +0.12] |
| Duke | −2.93 [−5.28, −1.08] | 11 / 14 | +0.06 [−1.34, +1.53] | −0.42 [−0.94, +0.12] |
| Stanford | −1.25 [−3.74, +0.86] | 15 / 29 | −1.12 [−2.01, −0.27] | +0.32 [−0.08, +0.69] |
| Bath | +0.44 [−2.02, +3.78] | 8 / 15 | +0.07 [−0.77, +0.95] | −0.89 [−1.39, −0.34] |

At +30 minutes the mixed-meal fit improved over the prior Bath fit in all
14 Duke participants (−3.52 [−4.83, −2.31]). Decay still had lower MAE in
Duke at both times. In Stanford, the body-aware model beat decay at one
hour but the sensor-only fit had the lowest MAE among the three. The
prespecified requirement for an improvement over same-time decay in **both**
external US cohorts was not met. In Bath predicting zero change by two hours
had lower MAE than any trained rule. These results cannot separate
population, diet, measurement device and timing effects.

### What happened to the bands?

Bias is forecast minus observation. Nominal 90% coverage is the equally
weighted mean of within-person coverage. The interval score is full width
plus 20 times the distance of the observation beyond the nearest bound, with
zero extra cost inside. The lower the score, the better. Units are mg/dL
except coverage. All columns describe the body-aware Brno models.

| Study | Bias +60 | Covered +30 → +60 | Width +30 → +60 | Score +30 → +60 | Score difference |
| --- | ---: | ---: | ---: | ---: | ---: |
| Brno | +0.10 | 89.8% → 90.5% | 57.38 → 52.91 | 83.61 → 74.82 | −8.79 [−13.59, −3.94] |
| Duke | −12.21 | 68.8% → 70.5% | 57.20 → 52.93 | 236.56 → 198.60 | −37.96 [−78.70, −9.22] |
| Stanford | +3.28 | 85.2% → 81.2% | 57.20 → 52.93 | 114.06 → 99.24 | −14.83 [−41.81, +6.67] |
| Bath | +14.57 | 89.5% → 78.1% | 57.20 → 52.93 | 70.40 → 98.65 | +28.25 [+2.08, +68.94] |

The old Bath +30 band covered 41.2% in Duke at a width of 37.16. The new
Brno +30 band was wider and covered 68.8%. Internal calibration transferred
poorly to all three external studies at one hour. The large negative bias
in Duke and large positive bias in Bath illustrate why a universal offset
would be misleading. A new study could estimate person-specific bias from
earlier completed meals only, then evaluate strictly forward in time.

### Older inputs

For people with complete inputs in both windows, move each of the three
input windows five minutes earlier and keep all parameters fixed. This
tests stale inputs. The release does not identify true arrival times.

| Matched +60 fit | People | Meals | On-time MAE | Older MAE | Older minus on-time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Brno | 58 | 624 | 12.490 | 12.738 | +0.25 [+0.03, +0.46] |
| Duke | 14 | 150 | 23.846 | 24.734 | +0.89 [+0.26, +1.69] |
| Stanford | 29 | 116 | 14.742 | 14.800 | +0.06 [−0.34, +0.50] |

## Reproduction

Use Python 3.12, NumPy 2.5.5, openpyxl 3.1.5, defusedxml 0.7.1 and Node 24.
Download into a private directory outside the repository. The scripts verify
source hashes. Omit the download flags and curl step for a local replay.

```sh
umask 077
work=$(mktemp -d)
python tools/evidence/meal_hour_fit.py "$work/brno" --download --check
curl --fail --location https://ndownloader.figshare.com/files/12486680 -o "$work/hall.tsv"
python tools/evidence/meal_hour_transfer.py "$work/duke" "$work/hall.tsv" "$work/bath" --download --check
python tools/evidence/meal_hour_assets.py --check
python tools/evidence/meal_hour_paper.py --check
python -m pytest -q tests/test_meal_hour.py tests/test_meal_sensor_update.py
```

The [frozen model](meal_hour_fit.json) has SHA-256
`ae30f14bc8ed42e783c34909e1b97ac4239c6070416e7fb4df724a4a84c82935`.
The [internal](meal_hour_internal.json) and [external](meal_hour_transfer.json)
reports include all simple references, biases, widths, interval scores,
coverage and the matched sensitivity checks. We also solved the same weighted
Huber objectives independently with BFGS, including each ordered pair of
held-out people. This reproduced the fitted coefficients, held-out
predictions' aggregate errors, coverage, widths and resampling intervals.
The browser checks use synthetic examples for all seven Bath protocols,
three readouts and both cutoffs. No public participant record enters the app.
