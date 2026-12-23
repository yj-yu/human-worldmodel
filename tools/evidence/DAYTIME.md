# What the clock gets right after a meal

[Response shape and the Gibbs protocol](DAYTIME_SHAPE.md) · [Four later studies](DAYTIME_EXTERNAL.md) · [Fixed design](DAYTIME_PLAN.md) · [Group summaries](daytime_areas.tsv) · [Predictions, fits and contrasts](daytime_results.json) · [Try a portion comparison](https://yj-yu.github.io/human-worldmodel/#world/dinner)

The existing clock reduces error for night versus day glucose responses relative to predicting no difference. It misses most of the magnitude. A model learned from both glucose and insulin improves glucose predictions but **increases insulin error** in this small collection. The coefficients concentrate at the edge of the search. The default clock is unchanged. The [interactive comparison](https://yj-yu.github.io/human-worldmodel/#world/meal-time) now lets you hold the time multiplier at 1 for the entire day. [Minute-level tests](../../tests/home_overnight.cjs) compare both settings with the [archived equations](frozen/README.md). The public example starts at 88.9 mg/dL. The numerical stress test below uses 90 mg/dL.

## What the observations measure

[Leung et al.](https://doi.org/10.1080/07420528.2019.1683856) tabulated glucose and insulin responses to a matched challenge during the day and at night. We adapted Appendices 3 and 4 of [their release](https://doi.org/10.6084/m9.figshare.11298530), Taylor & Francis, 2019, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We transcribed all 24 pairs to a tabular format, shortened condition labels, retained the units as printed and added arm keys. The standard deviations in these tables were adjusted by the authors using correlation factors 0.4 and 0.3. We use only means for the comparison. Holmback glucose iAUC was calculated by the review authors. Area labels follow their adjudication. Magnitudes such as 15,383 mg/dL × h in the supplement suggest a possible scale or unit problem. A common multiplicative factor cancels within each row.

The outcome is `200 × (night − day) / (|night| + |day|)`. For example, the Gibbs low-GI glucose areas of 142 and 309 yield +74.06%. Insulin areas of 1,356 and 1,077 yield −22.93%. These are symmetric differences in **areas**. They do not describe glucose readings, individual risks or percentages of sugar in urine.

The [protocol commit](https://github.com/yj-yu/human-worldmodel/tree/43258ee8f55840f79332271d1f2e183b10be0afd/tools/evidence) fixes the clock, input proxies, quadrature, study families and coefficient grid before we inspected the two tables of means. This retrospective exercise uses aggregate data. It does not recreate the original meals or reproduce the review's meta-analysis. Most rows report incremental AUC. Two pairs per analyte include baseline, which can reduce the relative contrast.

## Results in percentage points

Errors are absolute. Average within each family and analyte first. Joint scores give each family one vote, with equal weight to its available outcomes. The joint column therefore differs from an average of the two other columns. Learned coefficients and constant predictions are selected on the other eight families. The sensitivity-only and release-only variants fix the other parameter at its current value.

| Prediction | Glucose, 9 families | Insulin, 8 families | Joint |
| --- | ---: | ---: | ---: |
| No difference | 50.24 | 21.21 | 38.24 |
| Existing clock | 36.94 | 13.42 | 27.10 |
| Constant per analyte, learned | 37.13 | 17.01 | 27.43 |
| Learn insulin action | 31.43 | 14.22 | 24.17 |
| Learn release | 30.31 | 26.01 | 29.13 |
| Learn both | 23.68 | 21.05 | 22.84 |

| Error change | Mean | Family bootstrap 95% interval | Lower error | Drop-one range |
| --- | ---: | ---: | ---: | ---: |
| Existing minus no difference, glucose | −13.30 | −17.53 to −8.58 | 9/9 | −14.86 to −12.47 |
| Existing minus no difference, insulin | −7.79 | −14.79 to +0.14 | 5/8 | −10.62 to −6.27 |
| Both learned minus existing, glucose | −13.26 | −22.32 to −2.55 | 8/9 | −17.53 to −11.24 |
| Both learned minus existing, insulin | +7.63 | +2.51 to +12.48 | 2/8 | +6.44 to +9.13 |
| Both learned minus existing, joint | −4.26 | −9.95 to +2.14 | 7/9 | −6.82 to −2.50 |

These intervals resample family-level evaluation errors. The folds share training data. Neither the bootstrap nor deleting a scored family refits the model. The intervals cannot represent uncertainty in the original means, full fitting procedure, nonindependent samples or meal reconstruction.

All 13 glucose means increased at night. The existing model averages +13.32% vs observed +50.24%. In six predefined variants, glucose error ranges from 36.11 to 38.98 points, below the zero-difference error throughout. An equally weighted constant has similar overall error to the clock. Predicting the direction correctly provides little evidence that the phase or amplitude is physiological.

The observed insulin direction opposed glucose in three of 11 pairs. The original Gibbs report found no detectable difference in insulin responses. A [post-hoc analysis](DAYTIME_SHAPE.md) repeats the fits with its 120-minute window and GI 37/73 and checks the solver’s response shape. Al-Naimi and Gibbs low GI are comparable within the same reference and reported window. Holmback high carbohydrate links two publications. Gil-Lozano uses 180 and 120 minutes for the two outcomes. The current model never gives opposite directions here. Its release term is proportional to glucose above baseline, with a clearance term proportional to insulin above baseline. This links the two outcomes tightly even if insulin action changes with time.

The two-parameter training selects 0.33, the maximum tested action amplitude, in all nine folds. Release amplitudes range from 0.11 to 0.22. The solution cannot identify a person's insulin sensitivity or secretion. Later experiments should test the two outcomes separately and report how errors propagate to organs outside the fit.

## Propagation in the apartment

Change only the time of a synthetic meal. Use the equation defaults, including 90 mg/dL fasting glucose. The published demo initializes a different synthetic person. Each 468 g serving represents 12 pieces, with 300 g of carbohydrate, 168 g of sugars, 84 g of fat and 24 g of protein. The model allocates 20 minutes to ingestion, waits 60 minutes, then collects a complete void. Every volume is 164 mL. Results below are calculated, outside the meal range and unvalidated against urine measurements.

| Action, release | Peak glucose at 08:00 / 22:10 start, mg/dL | Glucose mass in sample, mg | Urine glucose, mg/dL |
| --- | ---: | ---: | ---: |
| 0, 0 | 205.47 / 205.47 | 24.79 / 24.79 | 15.11 / 15.11 |
| 0.22, 0 | 196.79 / 216.19 | 10.32 / 72.00 | 6.29 / 43.90 |
| 0.33, 0.11 | 188.86 / 228.13 | 8.18 / 179.10 | 4.99 / 109.21 |
| 0.33, 0.165 | 186.91 / 231.06 | 8.14 / 216.11 | 4.96 / 131.77 |
| 0.33, 0.22 | 185.07 / 234.23 | 8.10 / 260.04 | 4.94 / 158.56 |

The renal layer accumulates glucose over time, with saturable recovery and a delay. A modest change in peak blood glucose can coincide with a several-fold difference in the simulated sample. Neither the portion size nor these urinary values should inform clinical decisions. See the [separate renal evaluation](RENAL_GLUCOSE.md).

## Reproduce

Use the project dev dependencies and Node. Offline reproduction uses the checked-in TSV. For the optional transcription check place the two original PDFs in one directory under their original names and use Poppler's `pdftotext`. Source checks compare hashes, author, year, units, day/night clocks, means and adjusted SDs.

```sh
python tools/evidence/daytime_study.py --check
python tools/evidence/daytime_study.py --check --verify-pdfs /path/to/appendices
python -m pytest -q tests/test_daytime.py
```

The source table contains group summaries only. No individual clinical records were used. The numerical comparison, proxies, code and interpretations here are our own.
