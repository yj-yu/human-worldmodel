# Separating a shared late miss from individual plasma differences

[Original result](EXPOSURE_COHORT_LEVELS.md) · [Exploratory protocol](EXPOSURE_COHORT_RECALIBRATION_PLAN.md) ·
[Code](cohort_recalibration.py) · [Scores by hour and period](cohort_recalibration.json)

The two-reading model **failed** its first comparison in 16 volunteers.
This post hoc analysis asks where the error came from and whether
other visits in that same setting could have helped. We used no
personal demographics and no linkage across periods. **No correction
from this study is applied to an individual or shipped as a fitted
model.** Scores are retrospective, protocol-specific and exploratory.

## Most of the error came from the final time

The 24 h point accounts for **83.0%** of all squared log errors of the
original two-reading update (91.4% evening, 71.2% morning). With 65,536
draws using seeds 1245, 4937 and 2103, the log RMSEs were .4409, .4451
and .4415. More draws alone did little to change the conclusion.
This does not resolve low effective sample size for individual visits.

We compared each period's ratio of mean concentration at 24 h to mean
concentration at 6 h against single-event healthy adult reference curves.
Use a geometric mean across eligible arms within each paper. The final
column reports which times were available *after* 6 h, without time
interpolation.

| Source | Curves | C24 / C6 | Targets, h |
|---|---|---:|---|
| [Chen 2020](https://pubmed.ncbi.nlm.nih.gov/32498113/) | Fasted, fed | .1418 | 8, 10, 12, 24 |
| [Li 2020](https://pubmed.ncbi.nlm.nih.gov/32799565/) | Fasted, fed | .1258 | 8, 12, 24 |
| [Macha 2013](https://pubmed.ncbi.nlm.nih.gov/23497760/) | Single-drug reference | .0966 | 8, 10, 12, 24 |
| [Macha 2014](https://pubmed.ncbi.nlm.nih.gov/24491572/) | Shared reference once | .1346 | 8, 12, 24 |
| [Seman 2013](https://pubmed.ncbi.nlm.nih.gov/27121669/) | 10, 25 mg | .1486 | 8, 10, 12, 24 |
| [ElDash 2021](https://doi.org/10.12688/f1000research.51114.1) | Evening | .0661 | 8, 10, 12, 24 |
| Same volunteers | Morning | .0870 | 8, 10, 12, 24 |

Neither ElDash ratio falls within the five historical values. The
geometric means of **within-visit** ratios are .0636 and .0807. Different
meals, protocols, assays, small late concentrations, dose and reading
figures can all matter. These comparisons do not identify a clearance
mechanism, clock effect or error in the plasma observations.

At each available time, fit a common log ratio on other publications.
Within the five historical papers, the root of publication-averaged
mean square log error for these omitted curves was .1212. The fixed
[Baron](https://doi.org/10.1007/s13300-016-0174-y) and simplified
[Jiang](https://doi.org/10.3390/ph17040522) ratios gave .1472 and .0965.
These are comparisons of study averages. Sources were already known.
Using all five papers gives .1281 at 24 h, compared to .1495 and .1308
for the two models. Scaling the three shapes at each ElDash visit's 6 h
measurement gives log RMSE .3660, .4292 and .3756 across the four later
times. This is still a marked error on those visits.

## Could a past cohort have helped?

Split each period separately, omitting one entire visit at a time.
For each target time, estimate an offset from the mean of the other
15 log residuals. For the simple 6 h estimator this amounts to multiplying
that visit's 6 h measurement by the geometric mean target/6 h ratio of
the other 15. Any fixed time-specific multiplier cancels. The first row
below estimates only a time-specific geometric mean of other outcomes.
It isolates what knowing this particular visit adds.

| Base for calibration | Evening log RMSE | Morning | Pooled | MAE, ng/mL | Geometric prediction/observation |
|---|---:|---:|---:|---:|---:|
| Other visits only | .2920 | .3351 | .3143 | 5.66 | 1.000 |
| **6 h** | **.1820** | **.2524** | **.2200** | **2.64** | 1.000 |
| Log average at 2 and 6 h | .2971 | .3893 | .3463 | 5.50 | 1.000 |
| Reweighted at 6 h | .1904 | .2533 | .2241 | 2.67 | 1.000 |
| Reweighted at 2 and 6 h | .2158 | .2895 | .2553 | 3.70 | 1.000 |
| Ridge, 6 h | .1987 | .2729 | .2387 | 2.79 | 1.001 |
| Ridge, 6 h and log ratio | .2352 | .2688 | .2525 | 2.92 | .993 |

The first five geometric ratios must equal one by construction. The
last two rows fit slopes anew within each training split. Assigning
another visit's 6 h measurement at the same fitted offset increases the
root of expected squared log error from .2200 to .3815. All 15 alternative
inputs are equally likely. No held-out target enters that offset.

| Target | Other visits only | 6 h | Reweight 6 h | Reweight both |
|---|---:|---:|---:|---:|
| 8 h | .244 | .085 | .089 | .222 |
| 10 h | .266 | .120 | .121 | .205 |
| 12 h | .278 | .177 | .177 | .221 |
| 24 h | .433 | .375 | .383 | .348 |

These are log RMSEs after local calibration. At the last time alone
both measurements help in this comparison. At earlier times the
simpler 6 h measurement has the edge. Selecting a method separately
for each target here would further bias the comparison.

## How many calibration visits?

[Exact calculation](EXPOSURE_COHORT_RECALIBRATION_PLAN.md) over all
subsets of k from the 15 other visits, averaging squared log errors
before taking roots. This is a property of the observed finite sample.
The curve shape is constrained by the variance of a sample mean.

| k | Other visits only | 6 h | Reweight 6 h | Reweight both |
|---|---:|---:|---:|---:|
| 1 | .4304 | .3013 | .3068 | .3496 |
| 2 | .3727 | .2609 | .2657 | .3027 |
| 4 | .3402 | .2382 | .2426 | .2764 |
| 8 | .3228 | .2260 | .2301 | .2622 |
| 15 | .3143 | .2200 | .2241 | .2553 |

The first k beating **both** fixed shape references in **each** period
was 11 without an individual measurement, 2 with 6 h or reweighting at
6 h, and 3 with two-reading reweighting. Simple log averaging never met
this comparison. These crossings cannot set a sample size in a new study.

For fixed bases we used the second and fourteenth ordered training
residuals as a 75% reference range. Its 96/128 coverage is a rank identity
in the absence of ties. The geometric upper/lower ratios for the four
table columns were 2.14, 1.54, 1.56 and 1.65. Mean log interval scores
(width plus eight times distance outside) were 1.077, .623, .673 and
.838. Use an independent, protocol-matched cohort to assess prediction
error and coverage before considering any application. These scores do
not assess long-term efficacy, safety, or a dose recommendation.

## Reproduce

Use the [CC0 plasma workbooks](https://doi.org/10.5061/dryad.brv15dv8j)
by ElDash, Shaheen & Sabri in a private directory outside this checkout.
The optional `--fetch-means` obtains only the digest-checked TSVs of
study averages from the [2026 curation by Alejandro et al.](https://doi.org/10.5281/zenodo.18480677).
See [attribution and unit checks](EXPOSURE_CURATED.md#attribution-and-files).
Keep source files outside version control. Use NumPy, openpyxl and pytest.

```bash
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_recalibration /outside/visits /outside/curated /outside/controls --fetch-means
python -m pytest -q tests/test_cohort_recalibration.py
```

Only aggregate diagnostics are distributed. The [separate urine
workbooks](EXPOSURE_COHORT_URINE_AUDIT.md) play no role in these scores.
