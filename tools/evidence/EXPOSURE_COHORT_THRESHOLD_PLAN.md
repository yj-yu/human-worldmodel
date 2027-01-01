# Do individual differences help forecast a trial's HbA1c response rate?

**Retrospective analysis plan.** The HbA1c *changes*, the outcome
descriptions and the study designs are already known. The earlier work
used the same public files and looked at related publications. This
is neither a blind validation set nor a trial registration. Freeze
the expected percentages in a separate commit before extracting and
scoring the threshold results for this comparison. Publish a failed
test and every eligible contrast. Do not change the patient generator,
screen, target, time, endpoint definition or equations after scoring.

## Question and eligible studies

A single mean can arise from very different sets of individual
responses. Does preserving the link between a simulated adult's
baseline and their modelled change improve the prediction of the
proportion below **7.0%** at the study endpoint? This is one historical
trial definition, not a goal for a person. We can check published arm
rates and rate differences. They do not identify a person's joint
potential outcomes, calibration of personal probabilities or safety.

Check all ten fixed protocols from the
[original comparison](EXPOSURE_COHORT.md). These four pinned
registrations list HbA1c strictly below 7% at the relevant endpoint.
Use the original placebo and once-daily empagliflozin arms, excluding
other regimens, doses and active comparators. Index is zero-based in
the ClinicalTrials.gov API v2 outcome measures. Keep the existing hashes.

| Study | Index | Week | Active arms, mg | Reported unit |
|---|---:|---:|---|---|
| [NCT01193218](https://clinicaltrials.gov/study/NCT01193218?tab=results) | 1 | 12 | 10, 25 | Percentage |
| [NCT01370005](https://clinicaltrials.gov/study/NCT01370005?tab=results) | 3 | 12 | 10, 25 | Participants |
| [NCT03351478](https://clinicaltrials.gov/study/NCT03351478?tab=results) | 7 | 26 | 25 | Percentage |
| [NCT04233801](https://clinicaltrials.gov/study/NCT04233801?tab=results) | 1 | 24 | 10, 25 | Percentage |

Use the rate as printed for percentages. Divide participant counts by
their own endpoint denominators. Check arm titles, units, denominators,
time and category. If a unit is ambiguous, stop for that study and
document the discrepancy before examining scores. Do not reconstruct
counts from rounded percentages. Keep the populations as reported.
They differ in analysis sets and handling of incomplete or rescued
observations. The stepped study and other endpoints are outside this
comparison.

## Freeze before the rate comparison

* Reuse the [original forecast](cohort_forecast.json), synthetic
  generator, 100,000 candidates, seed 124501, dose and time, eligibility,
  mandatory background drugs, individual variation, matching variables
  and entropy tilt. Generate a second cohort at seed 124502 for
  numerical sensitivity. Reproduce each mean change before accepting
  the new endpoint. No outcome values enter matching. Avoid assigning
  race or origin based on country.
* For synthetic adult i let Bᵢ be baseline HbA1c in percent, wᵢ their
  normalized weight and Dᵢ the modelled active-minus-placebo difference
  in percentage points (pp). Under control set Dᵢ = 0. The simulated
  endpoint is Bᵢ + Dᵢ + μ + εᵢ. Take μ = 0 and εᵢ independent of baseline
  and response, Normal with SD σ = **0.60 pp** as in the existing
  [allocation experiment](EXPOSURE_COHORT_PARALLEL.md). This scale
  came from change on placebo in NCT01370005, which is also in this
  comparison. It was not an estimate of residual SD at fixed baseline.
  There is no dropout or rescue process. Use the unrounded synthetic
  endpoint throughout.
* **Linked.** Average Φ((7 − Bᵢ − Dᵢ − μ)/σ) with weights wᵢ. Integrate
  the background analytically. For σ = 0 use a strict inequality.
* **Mean change.** Apply the same weighted mean D to everyone in the
  study and arm. This preserves the mean exactly and removes response
  variation.
* **Independent.** Integrate over all combinations Bᵢ and Dⱼ with
  weights wᵢwⱼ. This preserves both marginal distributions and
  removes their association. Use a numerical grid for the smooth
  normal CDF when necessary, with a direct small-sample check. The
  three methods share the same simulated placebo rate.
* Additional controls are constant D = −0.71 pp (Figure 3 reference
  used previously) and a zero rate difference. Inspect σ = 0, 0.30
  and 1.00 pp with μ = 0, and μ = ±0.20 pp at σ = 0.60. Inspect
  the pooled recruitment generator and direct measured-FPG mode
  separately under default assumptions. These are sensitivity checks,
  not candidates for in-sample tuning.

## Scores and decision

The primary estimand is the active rate minus placebo rate, expressed
in percentage points of participants. Positive error means an excessive
predicted increase. Use unrounded predictions for calculations. Average
absolute errors first across active contrasts in a study, then equally
across studies. Also report bias, root mean squared error with the
same weights, study omissions and every residual. For arm rates, give
one vote to each study, splitting votes equally across all included
arms, counting the shared control only once. Separate placebo and
active-arm errors. Quantify how the control error cancels or compounds
in contrasts.

Require lower primary MAE for the linked model than **both** the mean
and independent versions overall and after each single study omission
before describing a consistent gain. Also show the result omitting the
source of the SD. Report any reversal and the size of the Monte Carlo
differences. No formal hypothesis test, confidence interval assuming
independent arms, subgroup efficacy claim, personal risk score or
dosing interpretation. Study-specific error correction would require
a new plan and separate data.

Only public study summaries and synthetic examples may be published.
No survey records or individual observations belong in a report,
browser asset or repository.
