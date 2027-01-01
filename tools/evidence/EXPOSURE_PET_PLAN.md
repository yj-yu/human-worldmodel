# Can a rise in blood exposure predict a fall in the liver?

Retrospective model test. This protocol is written before implementing
the paired calculations or scoring the alternatives. We read the
published group effects (blood +24%, liver −50%), the figures and
methods and saw parts of the supplement. The liver is singled out
because the trial probed hepatic OATP transport and its results are
known. This is a stress test of the mapping from blood to tissue under
a perturbation, with no independent clinical validation. No individual
treatment recommendations or inference about oral empagliflozin.

## Data and units

Use [Marie et al. 2025](https://doi.org/10.1016/j.apsb.2025.03.030),
[Table S1, page 5](https://pmc-oa-opendata.s3.amazonaws.com/PMC12144993.1/mmc1.pdf),
CC BY 4.0, SHA-256
`adc2e145e7a17507e6b4392662b1fb0adea15596e6d9792d634a2e9dac3e1354`.
Work on the published integrated values for the 10 volunteers scanned
twice. Exclude six with baseline only from all fits and scores.
Use the 0–30 min area of the decay-corrected, body-weight-normalized
PET signal in blood B (image-derived), liver L, kidneys, spleen,
myocardium, pancreas, brain and muscle after a tracer injection of
[¹¹C]glyburide. Compare baseline (0) and the later visit with
rifampicin (1). Do not double count [kinetic](https://doi.org/10.1007/s40262-025-01562-9)
or [network](https://doi.org/10.1186/s13550-025-01348-x) reanalyses.
Divide the printed tissue and blood AUC values for each ratio. Use the
printed Kp only as a check.
Cross-check the ratio columns after accounting for table precision.
Record any discrepancy. Exclude missing pairs only for the affected
outcome. Omit demographics, genotypes and individual records from
version control. Publish group statistics, algorithms and checks.

## Main estimate from the first visit only

For each paired volunteer in turn, withhold **every** observation from
both visits from training. The model may read that volunteer's baseline
areas at prediction time. Estimate q, the geometric mean of L1/B1
on the other volunteers. This is a blocked liver partition estimate,
not an inferred molecular affinity. Keep each other tissue's own
baseline partition K0 = T0/B0. Use the following simplified budget.

* Assume a one-minute constant input, unit density for SUV normalization
  and negligible loss of total label during the 30 min window. Decay
  has already been corrected. The integrated label normalized by the
  injected activity is W = 30 − 1/2 = 29.5 minutes. Assume an effective
  liver volume per body weight f = 0.021 L/kg (same numerical value
  in mL/g), from parameter `FVli` of the
  [fixed physiology reference](EXPOSURE_EXTERNAL_PLAN.md). Transfer only
  this anatomical assumption. Use no empagliflozin kinetics or fitted
  interaction coefficients.
* Collapse the other contributions into a nonnegative effective volume
  per body weight v = (W − f L0) / B0. This is an integrated distribution
  coefficient and need not equal circulating volume. Hold v fixed.
  Then B̂1 = W / (v + f q), L̂1 = q B̂1, T̂1 = K0 B̂1 for other tissues.
  Flag any nonpositive v. Never truncate or silently drop an infeasible
  case. Check the budget at both visits. Test v stability with the
  measured B1, L1, and report the discrepancy in W versus v B1 + f L1.
* Compare to keeping baseline values, using the geometric mean of the
  other volunteers' second measurements for each outcome, and applying
  the geometric mean of their paired changes in each outcome to that
  volunteer's own baseline. A blood-only strategy estimates B1 from
  the paired blood change in training and scales **all** tissues
  by this factor.

## Second visit blood revealed

Condition all blood-based estimates on the observed B1. Compare
constant personal K0 in every tissue to replacing only liver K0 by q
(the primary conditional change), replacing every K0 by its
training-set geometric mean on visit 1, or multiplying each K0
by the corresponding geometric mean paired change of K on the
training visits. Use all available complete pairs per tissue for these
training means. Also retain the baseline-only and paired-change
forecasts. Report the difference when B1 is known, without attributing
any gain from extra data to improved mechanism.

## Checks and criteria

Use absolute log error averaged over volunteers per outcome. Report
exp(mean absolute log error), signed log bias, mean absolute error
in SUV·min, and direction agreement for the paired change, counting
a zero change correct only against another zero. For the seven-tissue
score average **log errors** equally across organs. Never count tissues
or visits as independent people. Repeat with one volunteer omitted
from the whole training and scoring exercise, refitting every fold.
Repeat the budget for f = 0.016 and 0.026 and for W = 27 and 30
(one assumption at a time). These are sensitivity checks.
Show exact sign counts and check extraction of the reported arithmetic
percentage changes and their sample standard deviations. Do not tune
to force agreement.

Treat the baseline-only budget as a successful improvement only if
it reduces error factors for blood, liver **and** the seven-tissue
average versus both learned group baselines (paired change and mean
second measurement), without a reversal on any leave-one-out repeat.
Treat the conditional replacement as successful if liver and overall
errors beat constant personal K0 and making the change using the
baseline-only paired outcome ratios in the full sample. Explicitly
report when the other conditional alternatives do better, and every
organ made worse. No tuning, switching of default models, subgroup
selection, or claims about a new clinical setting based on these scores.
