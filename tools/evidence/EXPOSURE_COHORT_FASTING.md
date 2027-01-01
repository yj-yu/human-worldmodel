# What if the fasting glucose measurement is unavailable?

[Plan, fitted coefficients and scoring code fixed in 430fa2f9](EXPOSURE_COHORT_FASTING_PLAN.md) ·
[Training](cohort_fasting_fit.py) · [Small model](../../src/human_worldmodel/trials/fasting.json) ·
[Evaluation](cohort_fasting_score.py) · [All aggregate results](cohort_fasting_score.json)

**Use HbA1c alone for optional baseline scenarios.** Its median misses
the withheld measurement by about 31 mg/dL on average. Extra measurements
slightly reduced that error in the later survey and slightly increased it
in the earlier one. Give a known fasting measurement precedence.
The data are cross-sectional, and the check cannot establish individual
drug response, forecast future glucose, or infer a diagnosis.

## Why try this?

The [previous generator](EXPOSURE_COHORT_LOCK.md) understated the
HbA1c–FPG correlation. A population sampler that preserves means and
some correlations can still be a poor way to fill in a missing value.
We fit a separate model to estimate conditional percentiles of **fasting
plasma glucose**, with the other measurements from that same visit.
This leaves the generator and all previously frozen treatment predictions
unchanged. The later survey informed the question, so this is a
retrospective transfer check.

Train on 764 eligible people from NHANES 2011–March 2020 (weight-only
effective size 306.3). Although the drug response model uses a restricted
FPG range of 75–260 mg/dL, retain all 57 observations outside it during
training. Also retain outside measurements in the two test periods.
The [plan](EXPOSURE_COHORT_FASTING_PLAN.md) describes all screens,
assay changes and the decision rule. No model uses race or ethnicity as
a predictor.

## Independent time periods

Mask FPG in August 2021–August 2023 (217 people, effective size 128.8)
and separately in 2007–10 (299, effective size 156.6). The latter tests
transfer **backwards**. Compare predictions and observed laboratory
values using fasting subsample weights. MAE measures absolute errors of
the median. MQL averages the three quantile losses. Both are in mg/dL.
Smaller is better. Coverage is the weighted fraction between the
predicted 10th and 90th percentiles, inclusive.

| Inputs | Later MAE | Later MQL | Coverage | Earlier MAE | Earlier MQL | Coverage |
|---|---:|---:|---:|---:|---:|---:|
| Constant from training | 43.26 | 13.81 | 74.6% | 40.00 | 12.93 | 76.7% |
| Age and recorded sex | 42.08 | 13.35 | 74.1% | 38.21 | 11.87 | 79.6% |
| HbA1c | 30.83 | 9.95 | 79.3% | 31.27 | 10.19 | 76.8% |
| HbA1c plus age, recorded sex, height, BMI, eGFR and duration | 30.52 | 9.85 | 79.2% | 31.47 | 10.08 | 76.5% |
| Approximate inverse of pooled generator | 33.61 | 11.19 | 69.2% | 33.34 | 11.14 | 70.1% |

The last row is a secondary comparison trained on more restricted FPG.
No fitted quantiles crossed in either test. The HbA1c model's signed
median errors (prediction minus observation) averaged −0.65 and −2.05.
The middle 80% spanned 108.4 and 97.7 mg/dL on average, with lower and
upper miss rates of 9.4% and 11.2% later, 12.3% and 10.8% earlier.

## Comparison uncertainty

Each row uses paired errors on the same people. Ranges are descriptive
95% t intervals using masked survey strata and sampling units, including
zero contributions from units outside the domain. Degrees of freedom are
15 and 32. The intervals condition on the fitted coefficients. They exclude
uncertainty in training, laboratory harmonization, model selection and bias
in who attends a fasting visit. No multiple-comparison adjustment.

| MAE difference, first minus second | Later | Earlier |
|---|---:|---:|
| HbA1c − constant | −12.43 [−18.97, −5.90] | −8.73 [−13.03, −4.43] |
| HbA1c − age and recorded sex | −11.25 [−16.99, −5.52] | −6.95 [−11.00, −2.90] |
| Full profile − HbA1c | −0.30 [−1.40, +0.80] | +0.21 [−0.93, +1.35] |

The full regression reduced MQL by 0.10 and 0.11, respectively. The
corresponding ranges [−0.40, +0.20] and [−0.46, +0.23] include zero.
It failed the fixed rule requiring improvement on both metrics in both
periods. There is no basis here to remove those inputs from the separate
drug response model.

## Where errors remain large

* The later HbA1c model's MAE was 24.5 below HbA1c 8.5% and 44.9 at
  or above 8.5%. Earlier these errors were 26.0 and 50.1. At 9% the
  three FPG scenarios are 125.1, 208.7 and **278.6** mg/dL. The last
  exceeds the response range. Report it without calculating a drug
  effect. At least one scenario was outside for a weighted 29.5% and
  17.1% of test profiles.
* Coverage also varied. In the later survey it was 86.9% among women
  and 74.8% among men as recorded. Mean signed errors ranged from −6.3
  to +11.5 among the three reportable race and origin categories. The
  latter estimate used 31 people (effective size 17.3). These overlapping
  subgroups have different measurement distributions. Without additional
  evidence they cannot establish biological group effects. Suppress cells
  with fewer than 30 people. No compatible race and origin variable
  was used in the earlier releases.
* Limiting evaluation to the 201 and 269 people whose **observed** FPG
  met the engine bounds reduces MAE to 26.1 and 26.6. Filtering on the
  target gives optimistic errors for missing measurements. Without
  survey weights the all-range errors are 30.0 and 35.7. Leaving earlier
  FPG and creatinine on the released laboratory scales gives 30.5
  compared with 30.6 for the full regression. See the [CDC fasting
  laboratory notes](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2015/DataFiles/GLU_I.htm)
  and [variance guidance](https://wwwn.cdc.gov/nchs/nhanes/tutorials/varianceestimation.aspx).

## Reproduce

Use an external cache, with the CDC public-use data terms. Only public
aggregates and coefficients are committed. The replay used Python 3.12,
NumPy 2.5.5, pandas 3.1.2 and SciPy 1.18.1. The fitted coefficient file
uses eight decimal places. Optimizer and BLAS differences can affect
the last digits. The commands check the committed files without
overwriting them.

```sh
python -m pip install -e '.[forecast]' pandas scipy
cache=$(mktemp -d)
for part in fit validation earlier
do
  python -m tools.evidence.cohort_sources "$part" "$cache" --download
done
python -m tools.evidence.cohort_fasting_fit "$cache"
python -m tools.evidence.cohort_fasting_score --later "$cache" --earlier "$cache"
```

For a synthetic scenario without any raw data, call
`human_worldmodel.trials.fasting.quantiles({"a1c": [8.0]}, "a1c")`.
The output in mg/dL is approximately 117.9, 175.5 and 230.4. These
percentiles describe baseline measurements, separate from variation
in how a drug is absorbed or its effect. An observed profile remains
editable without any imputation.
