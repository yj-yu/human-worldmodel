# Learning the shape of glucose recovery under load

[Development dataset and protocol](https://pmc.ncbi.nlm.nih.gov/articles/PMC7301160/)
· [Related baseline use](RENAL_GLUCOSE.md) · [Initial challenge](EXPOSURE_CLAMP_PLAN.md)

This is retrospective work. The existing project used baseline estimates
from Al-Jobori et al. The paper's design, cohort sizes, and the failure
of our newer single-threshold model in a separate acute study are known.
Freeze this analysis before extracting the numeric curves in Figure 2.
The decision to try this structure was prompted by that earlier failure.

## Why

The old fraction model misses untreated spill. Shifting a single
saturating capacity to match the healthy low-load response overstates
loss at high glucose. What curvature lies between these predictions?
The rationale for considering downstream recovery is discussed in
[PMID 31423699](https://pubmed.ncbi.nlm.nih.gov/31423699/) and
[PMID 38363006](https://pubmed.ncbi.nlm.nih.gov/38363006/).
We will not interpret any fitted constant as a protein measurement.

## Model

For plasma glucose G in mg/dL, let R0(G) = G − L(G,T0,s). Use the
same smooth L and healthy background constraint as in the initial
challenge. Fit T0 separately for groups without diabetes and with type
2 diabetes using baseline fractional excretion. Restrict T0 to 120–450
mg/dL. Put R* = R0(103⅓). Define

```text
R(G,h,b) = R0(G) / [1 + ((1−h)^(−b)−1) (R0(G)/R*)^b]^(1/b)
```

It gives R = R* (1−h) at reference and R = R0 at h = 0. Its slope
with respect to R0 is in [0,1]. Increasing b emphasizes the reduction
of recovery at higher loads. The b = 0 limit is fractional inhibition.
Fit one b shared by the two groups in [0.03,4]. For each group estimate
a single effective h in [0,0.99] from the **48 h visit**. Use the same
T0 and estimate h separately for each comparator. Without measured
plasma drug concentrations, keep this shape analysis independent of the
exact timing of the last tablet on a clamp day.

## Data and checks

1. Use the 40-minute stages at nominal glucose 140 to 460 mg/dL in
   40 mg/dL increments, excluding fasting. Read fractional excretion
   from Figure 2. Preserve original marker coordinates, mark unresolvable
   points missing and compare means on common readable support. Use
   source limits and axis coordinates. No borrowing across visits or
   extrapolation of an unreadable endpoint. Report per-group averages
   against any corresponding published summaries and note differences
   in aggregation. Do not redistribute figures.
2. Optimize squared error in percentage points with equal weight for
   both groups and for stages within group, separately by visit as
   described above. Check convergence from multiple starting values.
   Evaluate the frozen 48 h curve at the **14-day visit**. This tests
   temporal stability in repeated groups. It cannot establish transfer
   to new participants. Compare MAE in percentage points with the fitted
   b = 0 limit, the prior single-threshold response with independently
   fitted h, and carrying the actual 48 h value forward per stage.
   For a favorable decision require lower MAE than all three overall
   and no increase over 1 percentage point against any in either group.
   Report ±1.5 pixel perturbations of the 14-day means for the direction
   of comparison. Report an additional check fitting the curvature
   only in one cohort and allowing only h to adjust in the other.
3. As retrospective diagnostics insert the learned b into the previous
   one-minute acute and renal study replay, **without the fitted h**.
   Instead use the frozen earlier venous response h(C) at each minute.
   Keep T0 at 12.5 mmol/L in both acute groups and the four renal
   strata. Use the previous acceptance rule, plus compare outcomes
   with fitted T0 by group (map MODY to the group without diabetes
   only for sensitivity). Report both failures and improvements.
   None of these comparisons is a new independent trial.
4. Do not switch the public default or claim individual forecasting
   validity based on the exercise. Archive the observations, parameters,
   residuals and scores under this protocol.
