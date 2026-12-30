# A day of glucose history and the two-hour meal response

[Interactive comparison](https://yj-yu.github.io/human-worldmodel/?lang=en#world/calibration/meals/day) · [Korean and English note](../../docs/research/meal-day.html) · [User guide](../../docs/141-meal-day.md) · [Plan](https://github.com/yj-yu/human-worldmodel/blob/a16c4b45b0c88d48d7bfa9f3c90aff5acf4dc59c/tools/evidence/MEAL_DAY_PLAN.md) · [Fit before transfer](https://github.com/yj-yu/human-worldmodel/tree/8d24885d5dbfee1909a4da454e3ec70071b67e43/tools/evidence)

The previous model subtracted premeal sensor glucose from every observation
and then dropped the starting level. We asked whether knowing how that
level compared with the preceding day added predictive information.

**On 131 eligible meals from 14 people in Duke, the prior-day model reduced
mean absolute error by 1.21 mg/dL** compared with the original one-hour fit.
Eleven people had smaller mean errors. Comparing against a model with the
same fixed reference of 100 mg/dL for everyone gave a smaller, uncertain
difference. The new estimate still had a mean signed error of −9.52 mg/dL
and its nominal 90% band covered 72.5% of outcomes. This is an optional
research comparison. It cannot establish glucose levels or organ states
in an individual or support dosing, diet or diagnosis.

## Design and provenance

This was a retrospective follow-up to [the one-hour fit](MEAL_HOUR.md).
We had seen both sources and the previous aggregate results. We committed
a plan before counting the day windows or training, then committed the
Brno coefficients and cross-validation before scoring Duke. The checkpoints
are Git records. Neither a prospective study nor peer review has taken place.

- **Development and internal validation** used Lucie Saclova, Andrea Nemcova,
  Tobias Goldschmidt, Martin Kralik, Daniela Chlibkova, Lukas Smital, Radovan
  Smisek and Jaromir Hubalek, [BUT CGM v1.0.0](https://doi.org/10.13026/hv8f-3w60),
  PhysioNet, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  We converted glucose units with factor 18.0182, aligned logged meals,
  constructed preceding-day summaries, trained regressions and calibrated
  intervals. Missing fibre is represented by zero in the simulation.
- **External evaluation** contains information from Cho, Kim, Bent and Dunn,
  [BIG IDEAs Lab Glycemic Variability and Wearable Device Data v1.1.3](https://doi.org/10.13026/aw6y-fc44),
  PhysioNet, [ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/).
  We aggregated foods, aligned relative times and calculated sensor changes,
  error summaries and intervals. The parameters were fixed before evaluation.

The [base eligibility checks](sensor_study.py) require three hours of
preceding sensor span, two hours after, and no neighboring logged food
within that interval. They enforce nutrient bounds, a baseline and endpoint
coverage. Selection uses subsequent information. The selected panel
excludes many real-world meals with intervening food or incomplete follow-up.

| Source | Logged onsets | Eligible in the one-hour study | Insufficient day | Primary meals | People | Matched delay check |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Brno | 4,218 | 642 | 45 | 597 | 58 | 579 |
| Duke | 692 | 150 | 19 | 131 | 14 | 131 |

The full tables give counts for earlier exclusions. On the original
642 and 150 meals the original model scored 12.56 and 23.85 mg/dL.
Restricting to meals with adequate history changes these values to
12.54 and 22.91 even before refitting. All contrasts below use paired
predictions on that restricted set.

## Prediction clock

1. Combine duplicate sensor timestamps by their median. Partition minutes
   [−1440, −15) into 95 bins of 15 minutes. Require 76 populated bins and
   ignore empty bins. Compute the median and interquartile range (IQR) of the
   bin medians. Quantiles use linear interpolation at fractional rank (n−1)p.
2. The separate starting value is the median of at least two unique readings
   in [−15, 0). Use the last reading in each of (10, 15], (25, 30] and
   (55, 60], minus that starting value. The target is the sensor change at
   +120, allowing ±2.5 minutes, choosing closest and then earlier. The model
   sees no observed outcome. The simulated meal path is a deterministic
   reference, computed from nutrient inputs only.
3. Reuse [the one-hour regression](meal_hour_model.py). Let b at 15, 30,
   60 and 120 be the simulated tissue changes, and e be the three observed
   changes minus b at each matching time. The anchor is
   `b120 + exp(−60 / 45) × e60`. Fit the remaining error divided by 20 with
   participant-balanced Huber loss, threshold 1 and ridge penalty 0.1 on
   the slopes. The input row contains an intercept and e15, e30, e60,
   b120, each nonconstant term divided by 20.
4. Fit the matched control on 597 meals. For the fixed-reference fit append
   `clip(100 − baseline, −60, 60) / 20`. For the history fit append
   `clip(prior median − baseline, −60, 60) / 20` instead. The history
   coefficient is 0.38859847 after cancellation of the two scale factors.
   A 10 mg/dL increase in the prior median adds 3.89 mg/dL to the forecast
   within the clipping range, all else equal. Other fitted coefficients
   can also change relative to the old model.
5. In Brno hold each person out. For each outer holdout, withhold one more
   person to estimate calibration errors within the training sample. The
   symmetric radius is the person-balanced empirical 90th percentile of
   absolute errors. For the alternative width use errors divided by
   `sqrt(10² + (IQR / 1.349)²)` and multiply the resulting quantile by the
   current scale. The center is identical. For transfer use out-of-fold
   Brno errors and a final all-Brno fit. The original model and decay
   retain the original one-hour calibration folds and radii.

## Results

Mean absolute error (MAE) in mg/dL. Each participant has equal weight.
The return rule predicts the earlier median minus the starting value. The
decay rule uses only the anchor. The last column uses the new model.

| Cohort | Zero | Return | Decay | Original | Matched | Fixed 100 | History |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Brno | 15.37 | 13.59 | 12.92 | 12.54 | 12.54 | 12.18 | 11.75 |
| Duke | 29.99 | 26.15 | 22.98 | 22.91 | 22.85 | 22.21 | 21.70 |

Differences below are history MAE minus comparator MAE. Intervals are
95% percentiles of 10,000 paired whole-person bootstrap draws with seed
48105, conditional on fitted models. Counts indicate people with lower
MAE. Only the Duke versus original comparison was primary.

| Comparator | Brno | Lower / 58 | Duke | Lower / 14 |
| --- | ---: | ---: | ---: | ---: |
| Original | −0.79 [−1.21, −0.33] | 43 | **−1.21 [−2.23, −0.19]** | 11 |
| Matched | −0.79 [−1.22, −0.34] | 42 | −1.15 [−2.16, −0.16] | 11 |
| Fixed 100 | −0.44 [−0.84, −0.01] | 35 | −0.51 [−1.48, +0.33] | 7 |
| Decay | −1.17 [−1.80, −0.57] | 42 | −1.28 [−2.96, +0.30] | 9 |

The shared baseline appears in both the predictor and the outcome.
Measurement noise and regression toward typical levels can induce a useful
association. A lower MAE does not demonstrate learning an individual's
metabolism. The fixed-reference comparison leaves that question open.

| Cohort | History bias | Constant coverage / width | IQR coverage / width | Score change, IQR minus constant |
| --- | ---: | ---: | ---: | ---: |
| Brno | −0.23 | 89.9% / 48.87 | 90.1% / 54.19 | +1.91 [−1.13, +4.75] |
| Duke | −9.52 | 72.5% / 48.36 | 80.5% / 57.43 | −4.47 [−18.54, +9.61] |

Bias is forecast minus observation. Interval score is width plus 20 times
the distance outside the nearer end, in mg/dL. Smaller is better. Adding
IQR widened the bands. Both score contrasts include zero. The constant
width remains the initial choice.

For a five-minute delay, move each postmeal input window five minutes
earlier with the same weights, prior day and target. On paired records,
history MAE rose by 0.24 [0.07, 0.42] mg/dL in Brno and 0.76 [0.29,
1.35] mg/dL in Duke. Delayed Duke MAE was 22.46 mg/dL.

## Reproduce

Use Python with NumPy and Node as for [the earlier analysis](MEAL_HOUR.md).
Read the source terms. Keep raw files outside the checkout. From its root
in a prepared environment run

```sh
work="$(mktemp -d)"
python tools/evidence/meal_day_fit.py "$work/brno" --download --check
python tools/evidence/meal_day_transfer.py "$work/duke" --download --check
python tools/evidence/meal_day_assets.py --check
python tools/evidence/meal_day_paper.py --check
python -m pytest -q tests/test_meal_day.py tests/test_meal_hour.py
```

[Fit](meal_day_fit.json) · [Cross-validation](meal_day_internal.json) ·
[Transfer](meal_day_transfer.json) · [Model code](meal_day_model.py)

The saved fit has SHA-256 `501a331b8fc7bcc0e0f1bdd3d603e5f8b9973eb16dca4f87cc3631dda7012788`.
An independent calculation recomputed the premeal bins, solved the three
Huber objectives with BFGS for the full fit, 58 outer holdouts and 3,306
ordered inner folds per model, and reproduced the aggregate comparisons.
Synthetic tests compare both interval rules and the browser point estimates
with Python. No participant histories or identifiers ship with the demo.
