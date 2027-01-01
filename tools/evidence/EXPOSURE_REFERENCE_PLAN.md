# Can the measured reference explain part of a plasma prediction error?

**Status.** Fix the estimators and evaluation before retrieving the
two designated *test-formulation* TSV files. All development outcomes,
the trials, both reference profiles and some summary statistics are
already familiar. Existing curation and model archives may include
related data. No claim of prospective or fully blinded evaluation.
This protocol concerns average oral empagliflozin concentrations, not
individual prediction, clinical safety or equivalence.

## Why these comparisons

The [occasion analysis](EXPOSURE_OCCASION.md) found that forcing
the last control residual through a constant change in removal hurt
the full curve. In an exploratory inspection we also tried adding
the whole control residual, multiplying by the whole residual ratio,
using a midpoint, and multiplying by its square root. The last rule
beat the unadjusted projection on both normalized absolute error and
log error in each of the three development cases. This is selection
after seeing the data. Do not count those cases as a test.

Consider a different task. The complete reference curve is known for a
trial. Observe only the test arm's early means at 1 and 2 h. Estimate
the rest of the test arm at the scheduled times of the **same trial**.
The predicted analyte is empagliflozin in plasma. A predictor that
needs the complete reference cannot replace a no-reference forecast.

## Development and estimator

Use only the three fifth-day [paired trajectories](exposure_occasion.json)
in the central analysis. Within each, take the frozen control and
combination predictions, both using the pre-event, 1 h and 2 h means.
Let e be ln(observed reference / projected reference), z the same
residual of the combination at the same time. Fit one shared coefficient

`w = clip(Σ mean(e z) / Σ mean(e²), 0, 1)`,

with one mean over (2, 24] per study. Use zero when the denominator
is zero. This minimizes the study-balanced squared log residual for
a single multiplicative correction. Show leave-one-study-out weights
in development. Transfer this one coefficient without further fitting.

For each new arm use the frozen [healthy prior](EXPOSURE_FILTER.md),
one event, fasted class, **1 and 2 h only**. Approximate the posterior
mean by one mass-conserving 31-state path. Use the four factors,
penalties, grid and two numerical starts of the
[fifth-day projection](exposure_carryover.py), dropping t = 0 and the
four earlier events. Keep the same neutral fasted template for both
formulations. No mixture or projection is fitted using later values.

Given projected curves f for the test arm and g for the reference,
and observed reference R, predict `f(t) (R(t)/g(t))^w`.
Treat it as a prediction of a measured plasma mean. Do not map the
correction to an organ, a rate or a urine amount. The original two
physical paths still conserve the administered amount. Report the
following comparators.

* Fixed half correction, w = 0.5, selected in development.
* Unadjusted, w = 0. Full correction, w = 1.
* Copy the reference R directly.
* Multiply R by the geometric mean of test / reference at 1 and 2 h.
* As another benchmark that does not use late reference data,
  retain the original empirical posterior mean of the test arm.

## Numerical holdback

Use only public group concentration records, no simulation outputs,
from [the archived revision](https://github.com/matthiaskoenig/empagliflozin-model/tree/14369f425c66c87e1a65e0aca561edc35fb839ea).
Retain the original units and a separate conversion to ng/mL.

1. [Chen 2020](https://pubmed.ncbi.nlm.nih.gov/32498113/) fasted
   10 mg. Use `Chen2020_Fasting_R_EMP10` and
   `Chen2020_Fasting_T_EMP10`. The fed test was used elsewhere in
   development. The reference has been studied extensively. The
   curation's fasted count of 30 differs from the abstract's 29
   completers. Give each observed time the same weight.
2. [Jiang 2023](https://pubmed.ncbi.nlm.nih.gov/37521035/) fasted
   25 mg. Use `Jiang2023b_empagliflozin_ref` and
   `Jiang2023b_empagliflozin_test`. The reference was previously
   digitized separately and the original figure was seen. Cross-check
   the two reference readings as a secondary analysis.
3. The inventory has no matching Li test dataset. Exclude Hailat
   consistently due to the prior unit and dose discrepancies.

The initial reader may see only file digests, headers, times, the
reference record and test means at 1 and 2 h. Snap the nominal times
to 1, 2, 4 and 24 h within the existing [clock](exposure_curated.py)
tolerances. If either early time is missing, exclude that trial and
report failure to complete the primary evaluation. Freeze all predicted
test values at every positive reference concentration through 24 h
in a separate commit **before** reading later test values.

## Evaluation

Use positive observed means for the primary log and absolute scores.
Score times strictly after 2 h through 24 h. Match each reference point
to the nearest unused eligible test point within 0.06 h through 12 h,
0.15 h later. In a tie use the earlier time. No interpolation, imputation,
peak alignment or time selection by observed error. Report missing,
unmatched and zero markers and an absolute-error sensitivity with any
recorded zeros included. Require at least four later matched positive
observations per study. Do not pool with development.
Report absolute and signed errors in ng/mL, MAE / largest available
positive test mean through 24 h, and exp(mean absolute log ratio).
Average times within each study and average studies equally, taking
logs before averaging factors. Also show (2, 6] and (6, 24] separately.

For the learned coefficient to pass, require both normalized MAE and
log error to beat both **unadjusted projection** and **copy reference**
in the two-study average. Show any reversals in individual studies.
Report every loss against all other comparators. Evaluate the
previously favored half correction on the same criteria separately.
Do not replace the default model based on two reformulation studies.
To probe shared versus independent errors, repeat scoring after
multiplying *all later* paired observations by factors 0.97, 1 or
1.03 independently per arm and study. Hold the early fits fixed, apply
the reference shift to every predictor that uses it and recompute
the peak denominator. These are 81 hypothetical readings, not a
probability model. Keep the unperturbed primary decision.
