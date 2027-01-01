# Secondary endpoint audit for the frozen trial simulations

The [baseline forecast archive](cohort_forecast.json) at
[1d7167a7](https://github.com/yj-yu/human-worldmodel/commit/1d7167a7fa97cbcb8ec58433e0960b4a29dab763)
contains the predicted FPG means as well as the HbA1c forecasts. After
[scoring HbA1c](EXPOSURE_COHORT.md), we reviewed titles, units, labels,
and dates for same-week fasting plasma glucose in the ten fixed studies.
Before extracting the corresponding registered FPG result fields,
specify this additional, exploratory diagnostic. It is conditional on
the choice of studies and on having seen HbA1c. Preserve all previous
scores. No variable enters the prediction from a follow-up visit.

| Registry | Zero-based outcome index | Unit | Predicted FPG difference, mg/dL (10 / 25 mg) |
|---|---:|---|---|
| NCT01193218 | 2 | mg/dL | −27.6 / −31.5 |
| NCT01370005 | 4 | mg/dL | −25.9 / −29.4 |
| NCT01649297 | 1 | mg/dL | −24.6 / −28.0 |
| NCT01734785 | 1 | mmol/L | −28.5 / −32.5 |
| NCT03351478 | 3 | mmol/L | — / −30.4 |
| NCT04233801 | 5 | mg/dL | −27.7 / −31.4 |

Use active minus concurrent comparator change, multiply mmol/L by
18.0156. Keep the same groups, direction, time and equal-study weighting.
Report mean absolute error, RMSE and bias for the six studies and show
every pair. As controls use a fixed −25 mg/dL change and the 50-year-old
reference subject at each design as in the HbA1c forecasts.

**Where does HbA1c error arise?** Write F and H for the predicted
between-arm mean differences in fasting glucose and HbA1c and f, h
for their observations. The frozen response implies a ratio k = H / F.
Then H − h = k(F − f) + (k f − h) exactly. Report both signed terms and
their absolute sizes. The second term is the remaining error when
substituting the same-week observed glucose contrast. Also test a
fixed response gain 0.466 / 18.0156, the limiting steady-state
coefficient. Both use a future measurement. These are explanatory
calculations only. Do not fit the gain, overwrite the primary comparison,
or attribute any residual causally to a specific organ, glucose process
or disease mechanism. Different populations, timing, measurement errors
and adjusted means could invalidate such an interpretation.
