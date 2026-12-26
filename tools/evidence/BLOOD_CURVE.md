# Three early blood markers and the shape of the next 90 minutes

[Plan committed before fitting](https://github.com/yj-yu/human-worldmodel/blob/e5b6ce62ae4785771ceb9535b98b0c25b87348ab/tools/evidence/BLOOD_CURVE_PLAN.md) · [All results](blood_curve_results.json) · [Model](../../src/human_worldmodel/learning/blood_curve.py) · [Evaluation](blood_curve.py)

**Combining three markers gave no clear overall advantage over fitting each separately.** In 91 people, joint forecasts at minute 30 lowered the average error in future levels from 0.29246 to 0.28605 and raised the error in subsequent changes from 0.23212 to 0.23871. A second study illustrates why those distinctions matter. Adding the early insulin ratio to a glucose forecast increased the average glucose error in the Norwegian study. A follow-up comparison in the source cohort ran in the opposite direction.

For an evaluation of whether the ranges at multiple times jointly contain the observations, see [coverage of a complete forecast sequence](BLOOD_BANDS.md). The interval experiment refits its own models on separate training and calibration splits.

## People and observations

[Ahmadi et al.](https://doi.org/10.2215/CJN.0000000000000566) studied people with and without chronic kidney disease under a standardized **75 g oral glucose challenge**. The [SUGAR v1 data](https://doi.org/10.6084/m9.figshare.24978102.v1) contain 99 unique participant rows. We required positive finite oral glucose, insulin and total GLP-1 at −10, −5, 0, 30, 60, 90 and 120 min. That left 91 participants, including 55 below 60 and 36 at or above 60 on `gfr_comb`. The split is a numerical subgroup check. The model never receives that value. Complete cases may differ from those with missing samples.

We averaged the three pre-load measurements in the assay units before taking logs, as in the study's baseline definition. The working units follow the article, since the workbook headers omit units. Glucose is in mg/dL, insulin in µU/mL, total glucagon-like peptide-1 (GLP-1) in pM. GLP-1 is distinct from the glucagon in the [earlier four-marker experiment](BLOOD_RESPONSE.md). No record from the tissue viewer enters these fits.

## What the joint model buys

We removed one whole participant, fit the intercepts, input scales and ridge slopes on the remaining 90, then supplied just the held-out history through the cutoff. At minute 30 each participant contributed nine outcomes. The score is the average of the absolute natural-log differences over the three future times and three markers, then over people. The training baseline is specific to the future time and marker. The headline models predict absolute log concentrations, so a common fasting divisor does not appear on both sides of their regressions.

| Observations used at 30 min | All levels | Glucose | Insulin | GLP-1 | Subsequent changes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fasting and 30 min, joint | 0.28605 | 0.14615 | 0.41221 | 0.29977 | 0.23871 |
| Fasting and 30 min, own marker | 0.29246 | 0.16701 | 0.40059 | 0.30979 | 0.23212 |
| Joint log ratios to fasting | 0.30458 | 0.14731 | 0.44186 | 0.32459 | 0.23497 |
| Latest three only | 0.31798 | 0.15420 | 0.46826 | 0.33147 | 0.23717 |
| Fasting three only | 0.32091 | 0.17926 | 0.42165 | 0.36182 | 0.23928 |
| Training median by time | 0.41817 | 0.19475 | 0.57880 | 0.48097 | 0.24387 |
| Repeat last level | 0.47115 | 0.18924 | 0.53960 | 0.68463 | 0.26567 |

The **primary contrast** of joint minus own was −0.00642. Joint had lower error for 51 people and higher error for 40. The 95% percentile interval from 5,000 participant bootstrap refits was **[−0.01390, +0.01086]**. In each resample we excluded every copy of a person when evaluating that person. The weights enter training, standardization and held-out scoring. This interval includes both a decrease and an increase.

For the last column we compared the predicted and observed log changes from 60 to 90 and from 90 to 120 min. Neither endpoint was available when making the forecast. Averaging over both intervals and all markers, the joint fit helped less with the shape of the curve than with its level. For example, insulin log-change errors went from 0.3011 and 0.3670 with own history to 0.3147 and 0.3840 with joint history. The results file includes agreement of the signs of these changes, counting an exact zero as its own sign.

### Does the fasting average help?

On the same 91 people, the three-draw baseline increased joint error by 0.00150 relative to the minute-0 draw alone. The refit interval was [−0.00261, +0.00677]. For own history, the change was +0.00022 [−0.00332, +0.00447]. The draws include biological and analytical variation. This comparison does not establish equivalence of sampling protocols.

### As the next panel becomes available

The target below is always minute 120. Each row starts with a new observed prefix. Each model predicts directly from those observations. The output of one forecast never becomes an input to the next. Values are mean absolute errors in the working assay units.

| Last observation | Method | Glucose (mg/dL) | Insulin (µU/mL) | GLP-1 (pM) |
| ---: | --- | ---: | ---: | ---: |
| 30 | Joint | 25.58 | 32.81 | 5.33 |
| 30 | Own | 27.87 | 31.39 | 5.36 |
| 30 | Carry | 33.16 | 49.58 | 23.27 |
| 60 | Joint | 21.63 | 31.66 | 4.43 |
| 60 | Own | 24.89 | 30.53 | 4.58 |
| 60 | Carry | 41.86 | 38.75 | 8.30 |
| 90 | Joint | 17.06 | 23.63 | 4.32 |
| 90 | Own | 18.53 | 22.13 | 4.35 |
| 90 | Carry | 28.12 | 25.34 | 5.18 |

More recent observations also leave a shorter forecast horizon. This comparison cannot separate those two effects. In the internal filtration split, joint minus own level error at the 30 min origin was −0.00697 when training below 60 and testing at or above 60, and +0.01117 in the reverse direction. These checks are descriptive.

## Why a glucose-only transfer check matters

The external study has no matching GLP-1 history here. We therefore fit two **different two-time glucose rules** from the SUGAR minute-0 data. The first uses log glucose levels at 0 and 30 min. The second adds only log(insulin at 30 / insulin at 0), which cancels a constant change of insulin units. These are smaller models than the three-assay joint model. No target outcomes entered the transferred fits.

| Glucose evaluation | People | Glucose alone | With insulin ratio | Carry | Source time median | People helped by ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SUGAR → Norway, planned | 57 | 0.17057 | 0.21022 | 0.17691 | 0.31303 | 20 |
| SUGAR leave-one-out, added after seeing Norway | 91 | 0.16829 | 0.14711 | 0.18924 | 0.19475 | 56 |

These are absolute log errors averaged over the same three future times. In Norway the error at 120 min increased from 26.68 to 30.03 mg/dL. Mean signed log errors (predicted minus observed) across the three draws ranged from +0.050 to +0.058 for glucose alone and from +0.154 to +0.172 after adding the ratio. A follow-up question is how much comes from shifts in the distribution of early ratios versus changes in the conditional relationship. This test alone cannot assign a cause.

We used the [Isaksen et al. archive](https://doi.org/10.18710/KRYLXN), the [existing unique-ID and completeness checks](CHALLENGE.md), and 18.0156 mg/dL per mmol/L glucose. A ratio cannot resolve assay or study differences. This is an exploratory reuse of both archives with no adjustment for secondary comparisons. Transport of the smaller rule gives no external validation for the full panel. Neither the results nor the residual deciles in the results file are calibrated clinical predictions. They cannot estimate a meal response, insulin secretion or urinary glucose.

[A follow-up with local early measurements](BLOOD_SHIFT.md) separates a mean difference from variation across people. It found little advantage over glucose alone in Norway after adjustment. The reverse direction and the Bath sampling sites behaved differently.

## Reproduce

Use the external source folder for [the two original challenge workbooks](CHALLENGE.md). Keep it outside the repository. Run in the analysis environment with NumPy and openpyxl. The first command recomputes the grouped refits and checks the aggregate file. Omit `--check` to regenerate it. The check allows 1e−10 relative or 1e−12 absolute floating-point error across numerical libraries. Labels and counts must agree exactly.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/blood_curve.py "$folder" --check
python -m pytest -q tests/test_blood_curve.py
```

The [synthetic checks](../../tests/test_blood_curve.py) recover the fitted forecasts with independent augmented least squares. They also change only held-out future observations, rescale and permute assay units, compare resampling against literal duplicates and test constant channels. The output contains no individual results.

## Why a new observation revises a forecast

The offline [curve estimator](../../src/human_worldmodel/studio3d/assets/hwm_blood_curve.js) uses the 91-person fit. It predicts directly from a supplied prefix. The following accounting identity is a property of these nested joint regressions. It is a software check and an explanation of a fitted response, without any causal interpretation.

Let X be standardized log inputs through the previous cutoff, Z the next panel of standardized log inputs, and y a later log concentration. Fit on identical people with identical centering, scaling and penalty. Write V for the coefficients on Z in the regression of y on [X, Z]. The first block of the normal equations gives

```
G       = XᵀX/n + 0.1 I
G W_new = Xᵀ(y − mean(y))/n − (XᵀZ/n) V
W_new   = W_old − W_Z V
```

Here W_old is the earlier slope for y and W_Z is the earlier slope for Z, both using X alone. For a new row the change in the predicted **log** concentration equals

```
new − old = (z − x W_Z) V
          = sum_j (log observed_j − log previously predicted_j) V_j / sd_j
```

The previous forecast of the arriving panel is only a reference in this calculation. The model receives observed values. This equality can fail if the fits use different participants, penalties or feature definitions. At the first cutoff, the reference is the time-specific training geometric mean. The bars there sum standardized input terms by marker across fasting and 30 min. Exponentiate the **sum** of the signed log terms and multiply by the reference to recover the new concentration. Adding separate changes in mg/dL would not be equivalent.

[Cross-language replay](blood_curve_browser.py) checked both baseline definitions, three cutoffs, seven methods and every future marker for the 91 histories. The 22,932 estimates agreed with the Python implementation to within 6 × 10⁻¹³ assay units in this run. The check recomputed the slopes by perturbing individual log inputs. It also checked 1,638 later revisions against the earlier forecasts. The largest absolute log remainder, including checks at the initial cutoff, was below 3 × 10⁻¹⁵. These checks use the fitted population for numerical parity. Error estimates in the tables above use leave-one-out predictions.

The [browser data](blood_curve_assets.py) contain aggregate coefficients, percentiles, errors and log residual deciles. The displayed error range at a forecast f multiplies f by the exponentials of the 10th and 90th percentiles of held-out log(observation/prediction) for that target and cutoff. This is a scale illustration, with no guarantee of conditional coverage.

```sh
OPENBLAS_NUM_THREADS=1 python tools/evidence/blood_curve_assets.py "$folder" --check
OPENBLAS_NUM_THREADS=1 python tools/evidence/blood_curve_browser.py "$folder"
python -m pytest -q tests/test_blood_curve_client.py
```
