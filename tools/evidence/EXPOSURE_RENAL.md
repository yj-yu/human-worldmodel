# Renal correction · a better late value, a worse curve

[Earlier failure](EXPOSURE_CURATED.md) · [Analysis plan `f971045a`](EXPOSURE_RENAL_PLAN.md) ·
[Estimator `74d9f109`](exposure_revision.py) · [Results](exposure_strata.json)

**The revision failed the reserved comparison.** The Japanese example
motivated changing elimination. Applying the proposed power law to
another trial helped with severe impairment at 24 h, but worsened
the curve endpoint. Keep the new sensitivity as an experiment. Do
not use it as a replacement for the reference curve or infer a safe
clinical exposure.

## What was fixed

Use a dimensionless renal covariate g = indexed eGFR / 100, in the same
units for numerator and denominator. Keep absorption kinetics, F, exchange
and capacities fixed in each realization. The three cases use

    unchanged     Cr′ = Cr        Ctotal′ = Cr + Ch
    renal only    Cr′ = g Cr      Ctotal′ = g Cr + Ch
    power law     Cr′ = g Cr      Ctotal′ = g^(1/3) (Cr + Ch)

The third case uses the published **total** clearance dependence from
FDA NDA 204629 pp 131 and 143, derived as in the plan. Ch′ = Ctotal′−Cr′
is an accounting residual. Effective clearance paths are converted
back to local sink rates and portal entry for each realization. Never
apply the power and then add renal impairment a second time. Keep the
previous log-uncertainty weights and likelihood. The free filtration
rate and urine glucose calculation are outside this test.

The first external benchmark uses the FDA population equation with
reference covariates, eGFR entered, oral lag 0.5 h, ka = 0.196/h, CL/F =
10.6 g^(1/3) L/h, V2/F = 3.14 L, V3/F = 70.6 L, Q/F = 6.34 L/h.
The second integrates the reported log variance of CL/F, V3/F, ka
(0.142, 0.0744, 0.0262) and first-pair covariance 0.0447 by five-point
Gauss-Hermite quadrature in each dimension. Compare the sponsor
summary with Baron et al., PMC5014782. The two calculations are
reference scenarios. No study-specific demographic effects, time-varying
renal function, residual observation variance, interaction or treatment
recommendation. The typical curve need not equal the mean of any group.

## Results

The prior example used Sarashina 2014, a single 25 mg study in type 2
diabetes. For the new check, the curated Macha2014f profiles (PMID
23859488) follow a single historical 50 mg event. Scale the unit-dose
model linearly for this offline test. The [trial record](https://clinicaltrials.gov/study/NCT01907113)
lists 8, 9, 7, 8 and 8 participants for plasma summaries in the normal,
mild, moderate, severe and kidney failure strata. An earlier draft
incorrectly listed eight in every stratum. The scores use equal weights
per stratum and are unchanged.
The severe group includes participants without diabetes. Exclude dialysis.
Area summaries and the trial protocol were already known. The four
sets of time-point means were held out until the estimator commit.
Do not assume independence of every source used by population models.

The primary analysis weights the mild, moderate and severe strata
equally. In both studies the two-observation endpoint includes 27
positive means after 2 h through 24 h. Normalize absolute errors by
each group's maximum plotted mean. Also show exp(mean absolute log
error), with optimum 1.

| Comparison | Sarashina normalized | Multiplicative | Macha normalized | Multiplicative |
|---|---:|---:|---:|---:|
| Unchanged, two observations | 17.04% | 1.573 | 6.52% | 1.187 |
| Renal only, two observations | 13.69% | 1.379 | 6.20% | **1.148** |
| Proposed power, two observations | 11.59% | 1.284 | **7.08%** | 1.173 |
| Power prior without observations | 6.80% | 1.118 | 29.13% | 1.603 |
| Scale power prior to 2 h | 7.53% | 1.181 | 7.81% | 1.182 |
| Sponsor typical | 19.22% | 1.528 | **4.44%** | **1.083** |
| Sponsor population mean | 18.09% | 1.463 | 5.11% | 1.113 |

The proposed correction loses to both comparators on normalized
error and to renal only on multiplicative error in Macha. It has a
39.3 ng/mL MAE, compared with 34.5 for renal only and 25.5 for the
typical comparator. Direction of bias changes by study. At 24 h,
estimates from unchanged / renal only / power in ng/mL are

| Macha group | Observed | Unchanged | Renal | Power |
|---|---:|---:|---:|---:|
| Normal, excluded from score | 34.2 | 35.2 | 33.5 | 33.4 |
| Mild | 48.6 | 42.5 | 50.0 | 51.8 |
| Moderate | 55.8 | 40.8 | 57.9 | 66.8 |
| Severe | 85.1 | 37.7 | 62.6 | 89.5 |

Sarashina severe 24 h observed 74.7, estimated 19.6 / 32.4 / 47.5.
A lower early concentration can come from slower input, greater
distribution, lower availability or a different measurement. In a
restricted support the posterior can prefer a profile with a short
tail even as the clearance prior moves the other way. The conditioning
step alone has no universal benefit. Effective support 1/Σw² after
two observations in impaired groups is 6.1–14.6 and 9.9–15.4 out of
243. The power prediction range includes 14/27 and 26/27 later means,
respectively. These are descriptive, correlated proportions.

## Checks and departures

* On a common 18-marker window after 4 h the power update gives
  5.11 → 9.70 → 3.72% in Sarashina and 23.87 → 7.20 → 3.91% in
  Macha with one, two and three observations. With all three
  observations renal only gives 2.34% in Macha and the latest-only
  rescaling 2.83%. The typical comparator gives 2.27%.
* At two observations changing the exponent to 0.25 or 0.42 gives
  12.98% or 10.15% in Sarashina, 5.90% or 8.47% in Macha.
  Selecting whichever wins in each study would leak future information.
  Replacing group eGFRs with category references gives 11.62% and 7.18%.
* The model uses a healthy fasted shape distribution. Age, formulation,
  body composition, co-medication, glycaemia and assay are unresolved.
  No withdrawal of the original negative result. Calibrating on a
  study-matched reference arm instead of individual early strata is a
  different task requiring a separate test.

## Reproduce

Use the [pinned external curation and attribution](EXPOSURE_CURATED.md).
The command downloads only group profiles and one public figure into
a new external folder. With an existing verified copy omit `--fetch`.
Run with NumPy and SciPy. Subject tables, model code and source artwork
are not redistributed.

```sh
python -m tools.evidence.exposure_strata /tmp/renal-inputs --fetch --out /tmp/strata.json
python -m pytest -q tests/test_exposure_revision.py tests/test_exposure_strata.py
```
