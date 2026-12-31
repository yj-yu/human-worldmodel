# Can repeated scans help when one strong correction failed?

The 45-minute rate correction failed on average in
[the first study](GALLBLADDER.md). We already know those three Bari
curves, the milk MRI and the Ankara pairs. The following tests are a
**follow-up on new groups**. The sources, descriptions, methods,
figure captions and in some cases study conclusions are known. Fix
these decisions before viewing or extracting these four graphs. No
outcomes from them in parameter fitting, prior selection or cadence.
Do not pool participant counts or claim independence across published
studies. This is a small transfer test of group averages.

## Four settings

Use controls or baseline before treatment, never the effects of drugs
or disease. Extract group means in the following order of preference:
tables, vector marker centres in the archived PDF, readable raster
markers. Skip unresolvable arms or times and report why. If mean
ejection fraction is plotted through the entire evaluation period, use
it. Otherwise use the mean volume curve, converting to percent change
from the corresponding fasting mean. Record the difference in estimand.

| Source | Fat, clock and eligibility | PDF SHA-256 |
| --- | --- | --- |
| [Chuah et al.](https://doi.org/10.5056/jnm.2011.17.4.411) | 2.6 g, soup placebo, 0 at end of drinking, use fasting at −10 for normalisation | 30479d70079f8d57f4ec7366708313cd877813506537aa72933f00a013621c90 |
| [Di Ciaula et al.](https://doi.org/10.1186/1471-230X-8-7) | 13 g, 300 kcal drink, healthy controls. Some authors overlap with the first Bari study | 6eec569bfa00eb4bd77a342fbe89b2923cb056b3df049069d50a02b8e5a8a156 |
| [Loreno et al.](https://doi.org/10.1155/2009/683040) | 21.6 g solid mixed meal, healthy controls | 84f9f8a36ef7f50439598bab0b897bcf27673d3b79f24364a3216a954c252829 |
| [Nexøe-Larsen et al.](https://doi.org/10.1111/dom.13420) | 23.7 g, 600 kcal drink with marker, pre-treatment. Evaluate eligible baseline arms separately and average the scores within study | cbbbad80748ba8f8684654bf19cc48d31e2be2b01276a2440a6d8151756ba748 |

Use the paper's clock (minutes since reported zero). For the model use
a single pulse at zero for each study, reflecting the earlier fit.
Test a ±5 minute displacement of the effective input as a sensitivity.
Results depend on start vs end conventions. Report uncertainty from
reading the plots. These curves cannot identify instantaneous flow.

## Forecast from two scans

Primary cut at minute 60. Reveal the scans at 30 and 60 only, selecting
the nearest reported times within ±5 minutes, earlier in a tie. Use
their actual times. Score all available later observations through
minute 120, ending earlier where the paper ends. Require at least two
future points. Secondary, for the same studies with available times,
use 15 and 30 and score strictly later through minute 60. No other
readings besides fasting are available to the models. Keep the earlier
Bari curves as a separate descriptive replay only.

Use the published milk model to set the clock and a **fixed** discrete
bank for heterogeneity in the response. For each model the physical
constraints are unchanged. Vary four independent multipliers or offsets:

- shift the milk delay by 0, 8 or 20 min with weights 4, 2, 1
- multiply the drive decay time by 0.35, 0.6, 1, 1.7 or 3 with
  weights 1, 2, 4, 2, 1
- multiply recovery by 0.5, 1 or 2 with weights 1, 2, 1
- multiply contraction by `2^(j/2)` for integer j from −5 to +5.
  Use weights proportional to `exp(−j² / 8)`.

Compute weights by multiplying the prior by independent Gaussian
likelihoods for percentage-point errors at both scans, working SD 4 pp
(also report 2 and 8). The grid and weights are engineering choices,
not an estimated population distribution. Use a log-sum-exp shift.
Restart each member's remaining fraction at the last measured value
for the forecast, retaining its drive clock, and take the weighted
mean. Do not revise observed history. If the measured volume exceeds
fasting, allow a transient fraction above one and disclose it. Predictions
conditional on a single scan and the width of the bank are checks only.

## Comparators and decision

Report percent-change MAE per arm, per study and the equally weighted
study average for these rules:

1. Frozen milk curve, no observations.
2. Carry the last observation forward.
3. Reset just the fraction of the milk curve to the last observed
   fraction. Do not change parameters.
4. Solve for the milk contraction multiplier matching the last
   observation, as in the first analysis with the time changed.
   Record infeasible rates and still use the closest endpoint.
5. Bank using only the last scan and the primary two-scan bank.

For a useful two-scan gain require at least three evaluable studies,
at least 2 pp lower average MAE than **each** of rules 1–4, a lower
mean than the last-only bank, and lower MAE than carry and reset in a
strict majority of studies. If missed, show the method as exploratory
and retain the simple baseline for comparison. Per-study results take
priority over an overall win. Do not claim clinical or individual
prediction even if the engineering gate passes.
