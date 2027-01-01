# Can the control period explain a common last-draw error?

**Exploratory, all six profiles already seen.** Freeze the following
comparison before fitting the new occasion factor. This cannot be a
new validation of the [fifth-day forecasts](EXPOSURE_CARRYOVER.md).
The motivating error was exposed by that analysis. At 24 h every
combination curve was underpredicted. In the first paper the
control trough difference was even larger than in the combination.
No individual predictions, treatment decisions or updates to the
default simulator will follow from these cases.

## Algebra before fitting

Use the three published comparisons in the same order, the linear
panel readings and the same reading margins as the frozen experiment.
In the second study the control includes metformin. Replicate the
following checks in both study arms.

Let `g(t)` be the mean concentration from one event with `g(0) = 0`.
With identical oral events every 24 hours, linear kinetics common
across occasions and no drug at the start,

`B = Σ g(24j)` for j = 1, ..., 4 at the pre-event draw,
and `L = B + g(120)` at the end of the fifth interval.

Test whether the observed difference can be accounted for by the
registered figure-reading margins and the original kinetic forecast.
Compute a second bound. If the single-event concentration retains
at most a fraction q across every 24 h interval after the first day,
then `0 ≤ (L − B) / B ≤ q⁴ / (1 + q + q² + q³)`. Find the smallest
admissible q and its effective half-life `−24 ln(2)/ln(q)`. Repeat
with B at its upper and L at its lower reading limit. Report cases
with no positive lower bound or no solution in [0, 1]. These are
requirements on an idealized decline, never clinical estimates.

Where both mean and SD of endpoint half-lives are reported, also
test an explicit hypothetical extension. Assume every participant's
post-day-one residual decays no slower than that participant's fitted
terminal slope. Bound its half-life by the largest value compatible
with n, a sample SD and the sample mean, allowing for rounding. This
extension is unverified. Terminal fits through 24 h give no guarantee
about the true behavior on days 2–5. No standard error or p-value is
inferred from a figure.

## Conditional transfer, using more information

Use the control arm's pre-event, 1 and 2 h means for a separate
[trough-conditioned projection](exposure_carryover.py). Use the
original frozen model of the combination arm. Include no later
combination observation in the new calculation. Main analysis assumes
fasted templates as before.

1. Run the 31-state system until the fifth administration. Retain all
   original states, including previous exits.
2. Fit one positive multiplier between 0.5 and 2 to the control arm's
   **24 h** concentration. Apply the same multiplier to the three
   instantaneous removal rates from parent drug to liver conjugate,
   kidney conjugate and urinary parent for the entire last interval.
   Recompute donor diagonals. Keep entry, return, tissue distribution,
   flows, and conjugate disposal fixed. If an endpoint falls outside the
   range use the nearest boundary and flag it.
3. Transfer the fitted multiplier to the same interval of the
   combination arm. Also test a bounded sensitivity, limiting the
   magnitude of log multiplier to 0.043. This is the log SD of apparent
   clearance across crossover occasions in [Jiang et al.](https://pubmed.ncbi.nlm.nih.gov/38675482/).
   It is only a scale comparison. A crossover SD of an individual is
   neither a daily common effect nor a prior SD for a group mean.
4. Compare both physical trajectories with the original frozen
   projection, the unadjusted control profile and the original
   combination estimate multiplied by `exp(h × r / 24)`. Here r is the
   log ratio of observed to predicted **control** plasma at 24 h.
   The exponential comparator is a signal adjustment with no mass
   interpretation. Also compare a fixed no-information multiplier of 1.
5. Preserve 125 mg of parent equivalents and non-negativity. Check
   uniformization against an independent matrix exponential, and
   integral against numerical quadrature. Compare cumulative and
   last-interval urinary parent and 24 h AUC, with no urine validation
   claim. Compare modeled area with the printed group summaries only
   as a secondary diagnostic.

Score the conditional estimate with exactly the same windows,
equal publication weights, peak-normalized absolute error and log
error as the [prior plan](EXPOSURE_CARRYOVER_PLAN.md). Require both
metrics to improve against the unchanged projection and the exponential
comparator in the three-study aggregate **and** after dropping each
study in turn. Show every loss, signed error and 24 h absolute error.
Also show early (2, 6] and late (6, 24] absolute errors. Repeat with
the control 24 h reading moved by one reading margin in either
direction. Retain the original failed/fragile results, even if a
post hoc adjustment looks better.

A calibrated common shift can absorb timing, food, assay, formulation,
model error or chance. It cannot identify a change in clearance.
Participants in a crossover are reused. The complete control period
may not be available before a given person's combination period.
Only the original no-control calculation is a two-hour forecast
without additional information.

## Context

[Maganti et al.](https://pubmed.ncbi.nlm.nih.gov/18446514/) compare
ways to assess steady state. [Abrantes et al.](https://pubmed.ncbi.nlm.nih.gov/30767254/)
examine the problem of reusing occasion-specific variation in a
different drug. [Yousef et al.](https://pubmed.ncbi.nlm.nih.gov/39200307/)
discuss linear superposition. We checked the [2025 correction](https://pubmed.ncbi.nlm.nih.gov/40868295/)
to their illustrative arithmetic. Use no example parameters from the
review. No inference here overrides the original study conclusions
about steady state or drug interaction.
