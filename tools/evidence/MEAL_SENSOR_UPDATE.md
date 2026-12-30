# Can the first two sensor readings improve a post-meal forecast?

**Decision.** Keep the 45-minute decay rule as the default for this experiment.
Two learned updates reduced some errors in development but both had larger mean
errors than decay in two external cohorts. Neither showed reliable 90% coverage.
The models estimate **change in a continuous glucose monitor (CGM)**. They do
not measure blood, identify absorption or establish what would happen to one
person after a different meal. These results are for research only.

- [Public analysis plan](https://github.com/yj-yu/human-worldmodel/blob/efb0d326da13220de5428d6e2366f896f76691f5/tools/evidence/MEAL_SENSOR_UPDATE_PLAN.md) before fitting.
- [Frozen Bath fit and internal results](https://github.com/yj-yu/human-worldmodel/tree/7fef3fef3048773860a36794e7c5adda1611df44/tools/evidence) before external scoring.
- [Training moments](meal_sensor_fit.json) · [Internal evaluation](meal_sensor_internal.json) · [External evaluation](meal_sensor_transfer.json).
- All three data releases were known from earlier work in this project. This is a
  retrospective test with a recorded order of analysis, without an independent
  prospective replication.

## What the model gets

At 30 minutes after meal onset it has a baseline, two changes at 15 and 30
minutes, and the nutrient description used by the fixed simulator. The body
is the same standard simulated adult for each scored meal. Its clock starts
at 08:00. For Bath we use [seven fixed protocols](FRUIT_TRANSFER_PLAN.md).
For the two external releases we use carbohydrate, fat, protein and fibre
totals at onset with default kinetics. Baseline-subtracted simulated tissue
fluid uses a fixed 9.7-minute time constant. The simulator never sees a
participant identifier, CGM trace or timestamp. We did not refit physiology.

The [two multivariate regressions](meal_sensor_model.py) learn eight means and
an 8 × 8 covariance each. One fits CGM changes alone. The other fits changes
minus simulated tissue changes. The training grid runs every 15 minutes from
+15 through +120. Use the population covariance and add 25 (mg/dL)² to its
diagonal before conditioning. A linear solve produces the intercept and gains
from observed coordinates. A pointwise normal interval uses the conditional
variance including this same floor. The [plan](MEAL_SENSOR_UPDATE_PLAN.md)
gives the equations, the other reference methods and the rule for model choice.
The floor is a modeling assumption. A band does not represent instrument
precision or simultaneous coverage of the trajectory.

Six forecasts are issued at 15-minute intervals from +45 through +120.
Only +60 and +120 were scored, 30 and 90 minutes ahead at issue. A comparison
with the learned prior omits both early changes. Two more omit one at a time.
For the primary comparator we add the latest observation error to the
simulator and multiply that error by `exp(−(t−30)/45)`. All changes, errors
and widths below are in mg/dL.

## Records and credit

- **Development in Bath.** [Hutchins et al., AJCN (2025)](https://doi.org/10.1016/j.ajcnut.2025.02.024),
  [Javier Gonzalez, Mendeley Data v1](https://doi.org/10.17632/3m82byt9s3.1),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We converted
  mmol/L to mg/dL with a factor of 18.0156 and subtracted the time-zero
  CGM. All 15 fasted adults completed all seven conditions. Each held-out
  prediction excludes the person and every example of the target condition.
  This leaves 84 visits for training in each of 105 folds. The six paired
  comparisons exclude both conditions, leaving 70 visits per fit. Both arms
  provide their own early observations. We then refitted on all 105 visits
  for transfer, including the two unconditioned means. No meter readings
  enter any fit or endpoint.
- **Primary external test at Stanford.** [Hall et al., PLOS Biology (2018)](https://doi.org/10.1371/journal.pbio.2005143),
  [S6 Data](https://doi.org/10.1371/journal.pbio.2005143.s015) and
  [S5 Table](https://doi.org/10.1371/journal.pbio.2005143.s009),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We used the
  published nutrient totals for three breakfasts. Of 176 candidate series,
  [the existing complete-clock rule](transfer.py) retained 120 in 29 people,
  including breakfasts without repeats. It requires a three-hour span, the
  pre-breakfast samples at −15, −10 and −5 and all eight post-meal samples.
  Subtract the median of those three pre-meal values.
- **Second external test at Duke.** Contains information from Cho, Kim, Bent
  and Dunn, [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44),
  PhysioNet under [ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/).
  We used the [same isolation, nutrient and monitoring rules](meal_external.py)
  as [the earlier study](MEAL_PROTOCOL.md). From 692 recorded onsets, 479 had
  a nearby intake, 21 lacked coverage, 38 failed composition checks, one
  lacked a baseline and three lacked endpoints. All 150 retained meals in
  14 people had both causal inputs. Subtract the median of at least two
  readings in [−15,0). Use the latest value in (10,15] and (25,30], treating
  it as the nominal endpoint. Only the outcome clock allows a nearest
  observation within 2.5 minutes, with ties going to the earlier reading.

For each data source we selected episodes and times, formed changes and
computed group statistics. No individual traces or dates are published.
Future monitoring and, in Duke, lack of logged nearby intake enter selection.
This limits generalization to an online setting. Timestamp order cannot
establish when a device actually reported each observation.

## Person-weighted results

First average absolute errors across the two endpoints, then meals within each
person and finally people. Each person has equal weight within a cohort.
Paired differences below use a percentile interval from 10,000 resamples
of participants with fixed predictions and seed 14429. Negative differences
favor the body plus learned residual. Samples are small, folds overlap and
these intervals do not include retraining uncertainty or multiple-testing
adjustments.

| Evaluation | Body | Decay | Body + prior | Body + fit | Sensor fit | Fit minus decay [95%] | People improved |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bath meals | 20.02 | 24.01 | 17.20 | 17.43 | 17.99 | −6.58 [−9.36, −3.42] | 13 / 15 |
| Bath paired differences | 17.01 | 19.01 | 17.01 | 17.53 | 18.03 | −1.48 [−2.85, +0.04] | 12 / 15 |
| Stanford | 19.80 | 18.98 | 20.20 | 19.80 | 20.22 | +0.82 [−1.65, +3.64] | 17 / 29 |
| Duke | 23.24 | 21.53 | 26.15 | 25.80 | 27.73 | +4.27 [+2.85, +5.80] | 0 / 14 |

In Bath the two observations did not improve on the same model's prior
(+0.22 [−0.10, +0.57]). The improvement over decay alone therefore cannot
demonstrate the value of seeing both early readings. A shared residual prior
cancels in paired differences. With both beginnings known, the learned update
increased paired MAE by 0.52 [0.02, 1.03] compared with this prior. No
cross-arm uncertainty model was fitted. Single-arm bands should never be
subtracted to construct paired intervals.

In Stanford the primary interval includes zero. More people had lower error
with the body-aware fit, yet the size of the increases outweighed the gains.
In Duke all 14 people had higher mean error. The body term was useful
relative to fitting sensor changes alone in some comparisons, including
a difference of −1.93 [−3.97, −0.03] in Duke. That secondary comparison
does not overturn the primary one or validate a hidden physiological process.

| Body + fit | MAE 60 / 120 | Bias overall | Nominal 90% covered at 60 / 120 | Mean full width 60 / 120 |
| --- | ---: | ---: | ---: | ---: |
| Bath | 26.55 / 8.30 | −0.18 | 88.6% / 92.4% | 102.88 / 36.92 |
| Stanford | 22.26 / 17.34 | −11.13 | 89.4% / 70.5% | 103.62 / 37.16 |
| Duke | 21.31 / 30.29 | −15.51 | 88.2% / 41.2% | 103.62 / 37.16 |

Bias is forecast minus observation. The learned distribution narrowed at
two hours. Its external errors did not shrink enough to support that
narrowing. The overall fraction covered dropped from 90.5% in Bath to 79.9%
at Stanford and 64.7% at Duke. These are participant-weighted rates over the
two scored times. Curves between scored times remain exploratory.

## Prespecified sensitivity checks

- In the 119 Stanford breakfasts with a time-zero reading, changing from
  pre-meal median to that reading moved MAE from 19.64 to 19.86 for the
  body-aware fit and 18.98 to 18.96 for decay.
- All 150 Duke meals also had samples in (5,10] and (20,25]. Using these
  five-minute older readings moved MAE from 25.803 to 25.804 for the
  body-aware fit and from 21.529 to 22.178 for decay.
- Full reports include the zero-change, last-value, limited-trend and
  profile-decay comparators, all four observation masks, the bias and
  mean estimate of each method and the two endpoint contrasts.

Meal composition, devices, populations, predictor error and study design
differ together. These tests cannot attribute the shift to any one cause.
For the next experiment, learn duration-specific spread on separate
development data, include mixed meals and reserve a new external cohort.
Report coverage, interval width and point accuracy together. Never tune
and re-label the releases above as an unseen test.

## Reproduction

Use Python 3.12, NumPy 2.5.5, openpyxl 3.1.5, defusedxml 0.7.1 and Node 24.
Use a private directory outside the repository. Review source licenses
before downloading. The scripts check source and simulator digests before
computing the reports. Repeating the following commands without the download
flags uses only local copies.

```sh
umask 077
work=$(mktemp -d)
python tools/evidence/meal_sensor_fit.py "$work" --download --check
curl --fail --location https://ndownloader.figshare.com/files/12486680 -o "$work/hall.tsv"
python tools/evidence/meal_sensor_transfer.py "$work/hall.tsv" "$work/duke" --download-duke --check
python tools/evidence/meal_sensor_assets.py --check
python tools/evidence/meal_sensor_paper.py --check
python -m pytest -q tests/test_meal_sensor_update.py
```

The frozen fit SHA-256 is
`360eeaebc4e03b742fde798dd7eadfe89c5ca4d915f90003576636507a8e0098`.
The [external evaluator](meal_sensor_transfer.py) verifies this digest
before it reads either external release. The [scorer](meal_sensor_score.py)
saves aggregate values only. Repeating the two evaluations with an
independent augmented least-squares calculation reproduced the model
errors, average interval widths, coverage and primary paired intervals.
