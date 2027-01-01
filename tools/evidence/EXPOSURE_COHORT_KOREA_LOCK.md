# Predictions for two 24-week Korean trials

[Plan at c51344de](EXPOSURE_COHORT_KOREA_PLAN.md) · [Inputs](cohort_korea_sources.py) ·
[Control fit](cohort_control_fit.py) · [Predictions](cohort_korea.py) · [Full numerical archive](cohort_korea.json) · [Observed comparison](EXPOSURE_COHORT_KOREA.md)

**Retrospective forecast lock.** The publications were already public.
The input reader takes eligibility from the supplements and overall
statistics from Table 1. We fixed the calculations and results below
before extracting the Korean arm outcomes. These are model predictions,
not treatment guidance, trial results or validation of an individual's
response.

* [Lee et al.](https://doi.org/10.1111/dom.70386), Diabetes Obesity and
  Metabolism 2026, [NCT05566028](https://clinicaltrials.gov/study/NCT05566028).
  Use the baseline column with n = 171. Convert duration from months
  to years. Use the reported 62 women and eGFR mean and SD.
* [Lim et al.](https://doi.org/10.1111/dom.70669), Diabetes Obesity and
  Metabolism 2026, [NCT07076056](https://clinicaltrials.gov/study/NCT07076056).
  Use the total column with n = 226. Calculate the female fraction
  from 117 men. Match 119/226 below eGFR 90 and 190/226 below HbA1c
  8.5%. Do not replace the first count by a guessed mean.

## Matching and predicted contrasts

Both matches meet 13 criteria. Lee retains 52,480 of 100,000 candidates
with effective size 8,979 and largest weight 0.115%. Lim retains 62,876
with effective size 9,126 and largest weight 0.073%. These sizes
describe weighted synthetic support. They are not real patient counts.
Meeting the targets does not recover the unreported joint distribution.

Results use the original equations with metformin background. All arms
of both trials also involved sitagliptin, an unmodelled factor. HbA1c
differences in pp and FPG differences in mg/dL are against the control
change. Lower and upper refer to simulated baseline HbA1c below 8% and
at least 8%, using original weights within each stratum. AUC in
ng·h/mL is a model exposure over one daily interval.

| Study | mg | Δ HbA1c | Δ FPG | Lower Δ HbA1c | Upper Δ HbA1c | AUC |
|---|---:|---:|---:|---:|---:|---:|
| Lee | 10 | −0.5980 | −23.15 | −0.5675 | −0.6612 | 1,145.6 |
| Lee | 25 | −0.6772 | −26.22 | −0.6429 | −0.7482 | 2,864.0 |
| Lim | 10 | −0.6146 | −23.80 | −0.5858 | −0.6905 | 1,190.9 |
| Lim | 25 | −0.6938 | −26.86 | −0.6614 | −0.7793 | 2,977.3 |

## Hypothesis about variability

A background fitted using four earlier **control** groups gives residual
SD 0.39 pp of HbA1c. For a new trial, compute the rate once per shift
(+0.30, +0.03, −0.30, −0.13 pp) and average. The fitted background is
an experiment. It made predictions **worse** in internal study deletion.
Leaving out each study also leaves out its shift. No held-out shift or
rate enters the fit for its own fold.

| Control left out | SD on three | Observed below 7% | Original | Trained on three |
|---|---:|---:|---:|---:|
| NCT01193218 | 0.39 | 2.80% | 13.80% | 14.47% |
| NCT01370005 | 0.46 | 7.14% | 14.43% | 14.37% |
| NCT03351478 | 0.43 | 15.60% | 12.95% | 8.78% |
| NCT04233801 | 0.30 | 8.20% | 3.95% | 1.08% |

Across these folds MAE rose from 6.295 to 8.211 pp of participants.
The original 0.60 pp reference SD already drew on NCT01370005.
The continuous change analysis and rate analysis in the first two
studies also use different denominators. These limitations travel
with the model.

## Expected percentages of participants

| Study | Background | HbA1c cutoff | Control | 10 mg | 25 mg |
|---|---|---:|---:|---:|---:|
| Lee | Original | <7% | 17.169 | 42.112 | 45.588 |
| Lee | Trained | <7% | 14.397 | 42.943 | 46.817 |
| Lim | Original | <7% | 21.124 | 47.120 | 50.311 |
| Lim | Trained | <7% | 18.793 | 49.116 | 52.607 |
| Lee | Original | <6.5% | 5.060 | 21.400 | 24.449 |
| Lee | Trained | <6.5% | 2.484 | 19.314 | 22.739 |
| Lim | Original | <6.5% | 6.647 | 25.704 | 28.853 |
| Lim | Trained | <6.5% | 3.532 | 24.174 | 27.799 |

The primary training test concerns **all arm rates below 7%**, giving
each trial and each of its three arms equal weight. The predeclared
test also checks active-minus-control errors. The full archive contains
fractional rates with ten decimals, all variants, training diagnostics
and exact source digests. Reproduce with the forecast dependencies.

```bash
python -m tools.evidence.cohort_korea
python -m pytest -q tests/test_cohort_korea.py
```

To independently verify the source fields, put the documents outside
the checkout. This example uses a private temporary directory.

```bash
public_dir=$(mktemp -d)
python -m tools.evidence.cohort_korea_sources --folder "$public_dir" --download
python -m tools.evidence.cohort_korea --folder "$public_dir"
```

The public article and supplement licenses are
[CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/).
No documents, images or patient records are bundled. The predictions
and derivative numerical analyses are original calculations.
Archive SHA-256 is `1b9cafd3f0e029f5640cfe15fbb1f18707161cd60411cdc1affecd295f9a7150`.
