# Does matching the change in volume to its own change in rate matter?

**Exploratory extension after the original comparisons.** We have already
seen [the repeated-void results](VOID_REPEAT.md) including the implied
time and rate errors. This plan is written before computing the following
pairing diagnostics. It is neither an independent replication nor a
prospective registration with an external registry. It uses the identical
frozen Figure S2 selection and does not alter the original protocol.

## Motivation

When both sides of a comparison include V, a method can appear successful
even if the observed V and Q changes have no special pairing. A first
observation can also calibrate an individual level. To separate these,
work directly with relative changes in **plotted mean rate**, without
using time as a target. Holding the first observation fixed, write

- x = log(V₂/V₁), y = log(Q₂/Q₁)
- ŷ = a x, with a = 0 (keep initial rate), ½ (root), 1 (keep implied time)
- log(D₂/D₁) = x − y for D = V/Q.

Absolute log error for rate is algebraically identical to absolute log
error for implied time. The two cannot be counted as independent evidence.
A log score is unit-free. The first comparisons deliberately used seconds.

## Primary descriptive comparison

Use only the first and second connected markers on each line so each
line has exactly one vote. Keep the original primary (lossless) and
secondary (JPEG) selections separate. No further exclusions, realignment,
threshold, or pixel re-reading. No dates or point-level results published.

1. Compare observed mean absolute log error for a = ½ with keeping Q₁.
   Compute also the contrast against a = 1. Negative favors the root.
2. Break the pairing of x and y within each selection. For each fixed
   a, the expected mean error over all permutations of y is exactly the
   mean of all n² pair costs, including the diagonal. The attainable
   low and high mean errors are the same-order and reverse-order matches
   of a x and y. This follows by uncrossing neighbors for absolute loss.
   Report the observed minus the permutation mean, and the endpoints.
   No exchangeability claim, null test, sampling interval, or p-value.
3. Report an independent absolute-error audit using the **rate** scale
   mL/s, Q₁ exp(a x) vs Q₂, on the original pairs only. Reassigning
   y to a different baseline would change the weighting on that scale.
   Also tabulate R² without fitting, relative to keeping the first log
   rate, 1 − Σ(y−a x)²/Σy². Report undefined for a zero denominator.
4. Leave out each line in turn. Fit a continuous exponent a by least
   squares through the origin on the remaining first changes only, no
   clipping and no pooling across panels. Use a = 0 when all training
   x are zero. Report the held-out rate, absolute log and squared log
   scores, along with the range of fitted exponents. Do not apply
   fixed-coefficient permutation bounds to a learned coefficient.
5. Sensitivity to a single line uses the range after deleting one line
   and recomputing the paired root minus all-pairs average root error,
   and root minus initial-rate error. Grid sensitivity repeats the two
   contrasts for all combinations of −1, 0, +1 vertical-pixel shifts
   applied to the four roles Q₁,V₁,Q₂,V₂ separately but shared across
   lines. List the number of unusable grids if a shifted point reaches
   zero. These are descriptive perturbations, not a complete uncertainty
   model.

A line can connect selected points from a publication. It is not an
independently identified person. Permutation diagnostics quantify the
role of pairing in this drawing. Only a new, independently timed data
source could address generalizability of the clock. There is no planned
change to the simulation default from this exercise.
