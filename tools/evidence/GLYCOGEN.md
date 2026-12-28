# Transient liver glycogen after a meal

An exploratory comparison of two published group curves. [Plan before the dinner extraction](https://github.com/yj-yu/human-worldmodel/blob/8b576a427f24a7952fd05d043402606d6d90ebe5/tools/evidence/GLYCOGEN_PLAN.md) · [All estimates and sensitivities](glycogen_transfer_results.json) · [Independent checks](../../tests/test_glycogen_transfer.py)

## What transferred?

A curve that rises and then falls followed the second meal more closely than cumulative absorption. Mean absolute error (MAE) over the four acquisition windows was **8.53 versus 14.76 mmol/L liver**. The difference was −6.23. The delayed intake-only curve had an MAE of 13.17. These results are conditional on the two meals, the starting measurements and the timing assumptions below. The data do not establish a within-person dose response.

| Predictor | Morning MAE | Dinner MAE | Dinner bias | Dinner RMSE | Error at maxima* | Largest window | 16-time MAE |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Premeal level | 64.50 | 37.62 | −37.62 | 41.94 | 56.39 | all equal | 38.29 |
| Cumulative uptake | 16.44 | 14.76 | −1.61 | 15.31 | 13.43 | 420–480 | 15.46 |
| **Delayed uptake** | **5.30** | **8.53** | **−0.24** | **9.52** | **7.48** | **300–360** | **10.38** |
| Delayed intake | 11.57 | 13.17 | +1.45 | 13.29 | 12.26 | 180–240 | 13.39 |
| Copy morning curve | 5.30 | 26.16 | +26.16 | 26.98 | 23.93 | 300–360 | 26.16 |

\* Absolute difference between the largest predicted and largest measured window mean. Morning is in-sample. Dinner columns use a different study. The last column scores the 16 group means without first averaging residuals in four windows. All concentration differences are **mmol of glucosyl units per litre of liver**. Window endpoints are minutes from the meal.

| Dinner window | Observed change | Cumulative | Delayed uptake | Signed error of delayed uptake |
| --- | ---: | ---: | ---: | ---: |
| 60–120 | +14.14 | +22.26 | +16.60 | +2.46 |
| 180–240 | +55.15 | +37.17 | +45.09 | −10.06 |
| 300–360 | +56.39 | +41.62 | +48.91 | −7.48 |
| 420–480 | +24.79 | +42.96 | +38.91 | +14.12 |

The near-zero mean bias hides both a shallow middle and a slow return. The two middle windows differ in their observed means by only 1.24 mmol/L. The individual peak time reported by the dinner authors (mean 247 min) summarizes a different quantity. At the first dinner time (about +74 min) the group mean is below baseline. Our positive transient cannot reproduce that dip. No postmeal point was available at +60 min in the extracted series.

## Reconstruction

* [Taylor et al., JCI 1996](https://doi.org/10.1172/JCI118379), Table I and figure 3, study A. Eight adults, nine means. Use all eight changes from an overnight baseline of 207 mmol/L. Digitizing the native figure and comparing with the five duplicate means in S1 gave a largest absolute discrepancy of 1.642 mmol/L. We used the original group trajectory through about 560 min. The paper's mean of individual maxima (316 mmol/L) exceeds the largest group mean at a common time (about 296 mmol/L). The simpler energy conversion gives 138.638 g of carbohydrate. A 150 g sensitivity reflects uncertainty in that conversion.
* [Krssak et al., Diabetes 2004](https://doi.org/10.2337/diabetes.53.12.3048), protocol A and figure 3A. Seven glucose-tolerant adults, mixed liquid dinner containing 83.6 g of carbohydrate at 17:00. Use the average of the two negative-time control means in S1 (273.12 mmol/L). The original text gives 275 mmol/L before dinner. Methods describe measurement from 16:00 to 16:30, earlier than the two digitized points (about −27 and −12 min). No time shift or slope correction was applied. All predictions after the meal use the postmeal times as digitized. Neither the next morning nor the diabetes or clamp arms contributed.
* [König, Bulik & Holzhütter, PLOS Computational Biology 2012](https://doi.org/10.1371/journal.pcbi.1002577), [Dataset S1](https://doi.org/10.1371/journal.pcbi.1002577.s001), © 2012 König et al., [Creative Commons Attribution](https://journals.plos.org/ploscompbiol/article?id=10.1371/journal.pcbi.1002577). Adaptations include selecting the two group series, subtracting baseline, averaging windows and comparing with newly fitted predictions. The decimal places in S1 preserve the digitization for reproducibility. They overstate measurement precision. Its adjacent error-bar columns play no part in scoring. The project's response model was developed independently of the biochemical model in that paper.

The fasting liquid breakfast contained glucose, protein and fat. The dinner followed two earlier meals. Both use the Worldmodel mixed-meal simulation. The validation run starts with its own concentration level and no residual gut contents. Only the **timing of virtual uptake** and a dose-related amplitude pass into the storage regression. No observed postmeal glucose, insulin or liver measurement is an input.

## Time and dose

Let u be the available carbohydrate absorbed in a single minute, in grams. Add that pulse at the interval midpoint. At age s minutes its contribution to change above the starting concentration is

~~~text
ΔC(s) = gain · u · (s / τ) · exp(1 − s / τ),  s ≥ 0
~~~

Sum contributions across all preceding minutes. The best morning fit has τ = 154 min and gain = 0.71823 mmol/L per gram for the delayed uptake model. The intake control uses τ = 259 min and gain = 0.54138. The cumulative control uses 0.52100 mmol/L per gram. The peak of an isolated pulse occurs at τ. A meal has a spread of pulses, so its peak occurs later. Parameters are regression coefficients. No carbohydrate mass or energy is added to the gut, blood or urinary ledgers.

A transparent discrete convolution and grid projection in Python provide the reference implementation. In the browser the same signal needs just two states. Write a = exp(−1/τ) and b = exp(−0.5/τ). Initialize P = Q = 0. Compute both right sides from the previous states.

~~~text
P' = a P + b u
Q' = a (Q + P / τ) + b u / (2 τ)
ΔC = exp(1) · gain · Q'
~~~

## Sensitivity and limitations

The eight specified changes each preserve the direction of the comparison. The error range for the delayed uptake model was 7.73–9.80. Cumulative and delayed intake errors were 14.59–15.27 and 12.98–13.55.

| Single change | Cumulative MAE | Delayed uptake MAE | Intake-only MAE |
| --- | ---: | ---: | ---: |
| Morning 150 g | 15.02 | 9.26 | 13.55 |
| Dinner 5 min | 14.85 | 8.59 | 13.26 |
| Dinner 20 min | 14.59 | 8.43 | 12.98 |
| Dinner GI 1 | 15.27 | 8.67 | 13.17 |
| Morning GI 0.65 | 14.70 | 7.73 | 13.17 |
| Substitute five S1 points | 14.76 | 8.61 | 13.19 |
| Premeal −5 mmol/L | 14.76 | 9.80 | 13.17 |
| Premeal +5 mmol/L | 14.76 | 8.53 | 13.17 |

There is one transfer experiment. The four windows are repeated measurements on the same group. They give no sampling distribution or estimate of individual accuracy. Diet, prior meals, age, assay, basal stores, dose and time of day all differ. The model has no saturation, exercise-induced glycogen use, independent gluconeogenesis or fasting depletion. Multiple meals add linearly. Very large snacks, exercise and late predictions are unvalidated and can be physiologically implausible. Numerical sensitivity is not a confidence interval. A useful next comparison needs multiple doses and meal times within participants with serial absolute concentrations and a study entirely excluded from fitting.

## Reproduce

With NumPy and Node available, run from the repository root. The expected results include no raw participant data. Offline tests fit the morning curve and separately evaluate the frozen coefficients on the held-out dinner.

~~~sh
python tools/evidence/glycogen_transfer.py --check
python -m pytest -q tests/test_glycogen_transfer.py
~~~

For the optional source check, fetch the linked Dataset S1 ZIP into a scratch directory outside the repository. With xlrd 2.0.2 available, run the following. The SHA-256 check precedes reading any workbook cells.

~~~sh
python tools/evidence/glycogen_transfer.py --check --verify-source /path/to/Dataset-S1.zip
~~~
