# Conditional mixtures of fed plasma profiles

[Previous high residuals](EXPOSURE_FED.md) ·
[Constrained regression](exposure_stack.py) · [Input construction](exposure_stack_fit.py) ·
[Frozen normal equations and validation folds](exposure_stack_fit.json)

## A change in release alone left a late bias

We predicted higher concentrations than observed at all eleven late
draws in the previous two meal studies. The residual grew even after
accounting for the concentration reached by four hours. In exploratory
replays we varied apparent removal, hepatic loss, tissue capacity,
reversible storage and both removal and storage together. Multiplying
both loss coefficients by 1.16 before conditioning reduced three-input
mean normalized error from 4.71% to 2.39% over six known single-agent
arms, but increased it from 1.82% to 7.18% for the 1276.5 fed
coformulation. Tuning to all six alone could miss a population where
entry, exposure and decay differ jointly.

This document records training decisions and locks a transfer test to
other **fed combinations**. It does not claim that the drugs interact,
that reduced clearance caused a discrepancy, or that a constituent's
concentration predicts treatment response.

## What is learned

For each input count, infer a convex mixture of five distributions of
conserved trajectories. Each distribution uses the [fed release
model](EXPOSURE_RELEASE_PLAN.md) with the same early log-concentration
likelihood and speed 4. Multiply both intrinsic loss coefficients by
one of 1, 0.84, 1.16 or 1.32, retaining the absorbed fraction at portal
entry. The effective clearances remain flow-limited and hepatic
first-pass changes consistently. The fifth variant instead divides
the non-blood tissue scale and slow storage capacity by 1.16 with
unchanged clearance. These exploratory perturbations cannot be
interpreted as inferred patient physiology. A single set of posterior
weights applies to plasma concentration, eventual area, urinary amount
and the other mass states.

* Eight development study profiles, one fed group each. Chen reference,
  Li reference, Macha breakfast control, Sheng first event, FDA 1245.79,
  Seman food trial, 1276.5 fixed combination and Macha day five.
  Retain the uncertain fed label in the last group. Exclude the paired
  Chen test arm. All outcomes were previously studied.
* For each history (1, 1+2, 1+2+4 h), use the natural log of each
  concentration divided by mg to measure distance. For a target x,
  weight study s by exp(−mean((x − xₛ)²)/(2h²))/n. A common model
  uses 1/n. Do not renormalize the study weights. Distant examples
  contribute less relative to the penalty.
* Let P be the matrix of the five conditional means at the observed
  times strictly after 4 through 24 h in that study. Regress the
  study's vector y of late means on P. Minimize the weighted average
  study loss, mean((Pβ − y)²/(y max_observed)), plus λ‖β − e₁‖².
  The maximum is the largest observed mean over the scoring protocol,
  including the early times. It enters training scores only. For the
  estimated weights require nonnegativity and sum one. Enumerate the
  31 faces and solve their equality-constrained normal equations.
  When all available profiles are far from x the weights approach
  unmodified release. Retain a separately tuned scalar baseline, least
  squares on the first column with penalty λ(g−1)², as a statistical
  comparator without a kinetic interpretation.
* The compact model stores early input features and the Gram matrix
  and right-hand side per study and history. A new target contributes
  the early means and clock only. Search h ∈ {common, 0.5, 0.25,
  0.125} and λ ∈ {0.01, 0.001, 0.0001}. Select by leaving out each
  publication and minimizing equal-weight normalized MAE on the
  identical **late** window, averaged over the two- and three-input
  histories. Use these settings for all histories. Estimate performance
  with an additional outer publication omission. This nesting cannot
  undo the earlier use of all eight studies in model design.

### Results before transfer

The full fit selects bandwidth 0.125 for both predictors and penalties
0.0001 (mixture) and 0.01 (scale). These choices approach the search
edges. Fold choices can differ. All values below are from outer
omissions, ordered release → mixture → scalar.

| History | MAE / observed maximum | MAE (ng/mL) | Bias (ng/mL) | Multiplicative |
|---|---:|---:|---:|---:|
| 1 h | 9.60 → 8.53 → 8.50% | 20.39 → 16.42 → 15.02 | 18.56 → 9.68 → 6.99 | 1.300 → 1.323 → 1.299 |
| 1, 2 h | 6.15 → 6.31 → 6.30% | 13.01 → 11.68 → 10.01 | 11.95 → 7.22 → 3.11 | 1.216 → 1.244 → 1.230 |
| 1, 2, 4 h | 4.50 → 4.21 → 4.00% | 9.98 → 8.83 → 7.41 | 9.31 → 6.49 → 3.21 | 1.158 → 1.147 → 1.130 |

The mixture loses to the scalar comparator at three inputs. In the
coformulation it gives 6.8% normalized error vs 1.8% for unmodified
release. No replacement of a default.

## Locked further test

Before reading the following time profiles we verified registry schedules
and FDA file inventories. Some of these **summary** peaks and exposure
ratios have been used in the [prior summary comparison](EXPOSURE_COMPARISON.md).
We have seen other pages and summary tables of these submissions.
Use the file checks in [the source inventory](source_index.py).

1. Primary two metformin XR trials in NDA 208658 Figures 5 and 6,
   studies 1276.15 (NCT02230995) and 1276.28 (NCT02266472).
   Empagliflozin doses in the fed studies were 25 and 10 mg with
   metformin XR 1,000 mg. Read the upper empagliflozin panels for
   the fixed combination and the separate-tablet reference in each.
   Published mean lines are eligible. If symbols overlap and only
   one arm can be read, keep it alone. Never duplicate a shared
   trajectory into both arms or fill a missing input by interpolation.
   Average arms within trial then trials equally. Require both
   eligible studies for a conclusion. Document the reported
   central-tendency statistic. Geometric means are a sensitivity
   analysis if identified as such.
2. Separate transfer to a different coadministered agent. NDA 206073
   Figure 4, trial 1275.3 (NCT01189201), fed combination with
   linagliptin. Check NDA 212614 for legible empirical plasma curves
   of studies 1361.3 and 1361.11 under fed conditions. For any
   eligible arm retain actual mg and event count. Use only the
   concentration of the parent drug. The earlier immediate-release
   1276.8 plots in NDA 206111 were inspected during the previous
   work. Keep them outside this new primary test.
3. Use the [previous input policy](EXPOSURE_CIRCUITS_PLAN.md)
   and trial-registered nominal clocks. Check labels, marker
   registration, units, formulation and eligibility before
   applying the model. Minimum three positive late draws. Normalize
   by the maximum eligible mean through 24 h. Only the 1, 2, 4 h
   means are supplied at the primary origin, and every comparison
   uses the same window strictly after 4 h through 24 h. Report an
   earlier two-input origin separately. Include a reading sensitivity
   before making claims about the direction of the effect.
4. Report normalized MAE, absolute and signed errors, exp of mean
   absolute log ratios, and count inside latent 5–95% ranges.
   Require strictly lower normalized and multiplicative error than
   the unmodified release, lower normalized error than both the tuned
   scalar and the previous regional model. Include steady-state or
   pre-event mass only in repeated regimens. Report individual losses.
   Do not choose by future values or change the decision for poor
   legibility. If both arms of a trial are readable, also compare the
   ratio of fixed to reference concentrations for common late markers
   against a ratio of one. No attribution to a molecular mechanism.

## Reproduce

Obtain the external directories from [development](EXPOSURE_RELEASE_PLAN.md)
and the [previous test](EXPOSURE_FED.md) respectively.

```sh
python -m tools.evidence.exposure_stack_fit /tmp/release-inputs /tmp/fed-material --out /tmp/stack.json
python -m pytest -q tests/test_exposure_stack.py tests/test_exposure_fed.py tests/test_exposure_release.py
```
