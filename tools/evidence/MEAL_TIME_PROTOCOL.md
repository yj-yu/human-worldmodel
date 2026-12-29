# When did the glucose in a timed cup enter systemic circulation?

## Status and scope

Computational sensitivity study. Save this analysis plan before scoring the full factorial design for the appearance-time endpoints below. This document is a versioned analysis plan, not an external registration.

The simulator, the 98-case [generator](jet_origins.cjs), total mass comparisons and the [exchange results](JET_ORIGINS.md) already exist. While developing the joint kernel we examined one 300 g reference example, its two end portions, the same whole meal with exchange 5 and one alternative clock. In the reference example the maximum contribution to the cup came from minute 40 and maximum systemic appearance by collection came from minute 66, indexing the first minute as zero. We also tested numerical identities on other simulated days. The example motivated the question. We have not tabulated the following timing contrasts across the design. This is a deterministic analysis of one simulated profile. It has no human validation endpoint.

## Quantities

Index the intervals from the start of the simulation to the scheduled withdrawal by `i = 0, …, T−1`. Let `A_i` be the marked mass entering the systemic pool during that minute. Let `C_i` be the mass from that same entry interval present in the final withdrawal. Use the original oral kinetics and the pulsed transport model, complete mixing at each loss, mixing within each parcel and instantaneous mixing at the bladder. Include any earlier withdrawal. Hold each simulation fixed while assigning origin. All masses use glucose equivalents in mg. Use only inputs through the target time, and include the noncontributing tail of `A`.

Use minute midpoints in `center(X) = Σ(i + 0.5) X_i / Σ X_i`. The estimand concerns the timing of **systemic entry**. It does not locate the time of the bite, the renal exit or the jet peak. Midpoint summaries approximate continuous means to within 0.5 min per mean. Allow up to 1 min for a contrast between two means. Treat a zero total as undefined and disclose the number of such cases. Keep all cases in the accounting checks.

## Fixed contrasts

Use the 96 whole-meal rows in the existing generator. Cross the four meal descriptions, three waiting times, two histories, two transport clocks and two exchanges. Treat the two single-portion examples as illustrations only. Pair only rows identical in all remaining fields.

1. **Primary.** For each row compute `center(C) − center(A)`. Tabulate the minimum, median, maximum and counts below −1 min, within [−1, 1] min and above 1 min. The proposed tendency is earlier entry among molecules represented in the cup. Report how many rows give a strict negative difference. A nonnegative row defeats the strict ordering across this design. Also report the same summary excluding the 300 g extrapolation.
2. **History.** For each of 48 pairs compute `center(C with history) − center(C alone)`. The joint history adds 500 mL water at minute 24 and a 60% void at minute 42. We expect a shift towards later systemic entry. Report the same summaries. Do not assign this contrast to water or the earlier void separately.
3. **Hidden exchange.** In 48 pairs compare `center(C at 5) − center(C at 0)` in minutes. The units of exchange are mg/kg/min. An increase in exchange can only reduce each entry cohort’s contribution in this model. This fact alone does not order the two normalized centers. Report the same summaries without a directional claim. Verify cohort-level monotonicity.

The unit of analysis is a designed parameter combination. Report deterministic summaries and do not compute population intervals, p-values or frequencies of clinical events. No tuning, exclusion by model fit or change to the default simulation follows from these comparisons.

## Numerical checks

Compare the browser's backward weights with a separate backward differential equation integrated using classical RK4 over all production boundaries at no more than 2.5 s per step. Derive the weights from arrival times and withdrawals separately in Python. For all 98 cases require per-entry and summed absolute differences below 2 × 10⁻⁷ mg and verify that each pulse's attributed sum agrees with the original clock. For the 300 g reference case check every cell by running the original clock with only a single minute marked at a time. Report failures explicitly. These are implementation checks with shared physiological inputs.

## Limits

An attribution conditional on complete mixing does not identify the mass in an unlabelled human urine sample. In particular, [the prior blood enrichment evaluation](ORAL_LABEL.md) found scale and timing discrepancies. No comparison against a matched clinical meal-and-void time series is planned. The 300 g example lies beyond the project's 160 g comparison range.
