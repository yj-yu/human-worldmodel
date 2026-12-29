# Can two arrival curves reveal time in circulation?

Versioned computational protocol, written before computing the residence distributions or extrema below. This is a secondary analysis of previously simulated days. It has no external registration. The [earlier entry-time analysis](MEAL_RESOLUTION.md) and the [five crossing curves](../../src/human_worldmodel/studio3d/assets/hwm_jet_journey.js) motivated it. We know the location of each median in the 300 g example. We have not evaluated the paired delay distribution across these scenarios.

## Target and clock

Select the glucose equivalent attributed to one marked meal **and recovered in a fixed final synthetic urine specimen**. Take the minute index of entry into the simulator's effective systemic pool as `I`. Take the minute index of renal loss, before ureter transport, as `J`. Use one-minute bins starting at the beginning of the day, numbered from zero. Measure the delay `D = J − I` in bin steps. Same-bin entry and loss count as zero steps. A delay of exactly 15 steps need not correspond to 15 elapsed minutes. This quantity excludes gastric, ureter and storage time. These are virtual label masses in a simulator. The pool has no unique anatomical equivalent.

Keep all 96 whole meals from [the original design](jet_origins.cjs). Use 30, 75, 120 and 300 g of carbohydrate over 20 min, wait 30, 60 or 120 min from the end of intake and collect. Cross these with both transport clocks, both exchange rates and both prior histories. Include the first and last pieces of the 300 g example only for numerical checks and illustration. Repeat the main summaries excluding all 300 g cases because those exceed the evidence range. Keep all zero-mass cases in a separate count. No tuning, stochastic replication, p-values or population intervals.

## What is identifiable?

Keep the two normalized mass histograms fixed. Allow every nonnegative pairing that respects chronology `I ≤ J`, including ties. Impose no further physiological or within-bin ordering constraints. The mean of D is the difference of the two marginal means. The primary question is whether the same two histograms can also resolve whether **at least half** the retained mass has a delay of 15 steps or more. This threshold is an illustrative quarter-hour on the display. It has no diagnostic meaning.

1. Calculate sharp lower and upper shares at 15 steps, the width in percentage points and the share inside this range under the existing within-minute mixing model. Count scenarios necessarily at or above one half, necessarily below one half and those allowing either answer. Treat shares within 10⁻⁹ of half as equal to half for classification. Report minimum, median and maximum width and modeled share.
2. Report the same summaries at 5 and 30 steps as sensitivity analyses. Compute the smallest and largest feasible lower median of D, using the first bin with cumulative mass at least one half. Use the same tie tolerance. Report the range of possible median widths. The two endpoints may need different pairings.
3. Compare the difference of marginal lower medians with the lower median from the actual modeled pairing. Report signed and absolute error summaries and counts of nonzero errors. Compare mean and median as distinct estimands. Quantify the fraction reversing time under an independent product of the histograms. Do not treat that product as an admissible comparator when it violates order.
4. Show the 75 g, 120 min wait, time clock, no prior history and zero exchange example in detail. Include the 300 g, 60 min wait, same settings, as a second illustration. Present explicit feasible pairings at both 15-step extremes, their row and column checks, and their common mean. State the extent to which a specific residence claim requires the mixing assumptions.

## Independent checks

Reconstruct the model joint masses with a separate forward integration of the marked cohorts and an independent reconstruction of the two-sided retention clock. Check against the browser's analytic transfer, both marginals and the specimen mass. Bound the total absolute discrepancy at 2 × 10⁻⁷ mg per setting and verify the mean identity to 10⁻⁶ steps. Check order, nonnegativity and margins of both extremizing witnesses. Verify both optima at 15 steps in all 98 settings using a separate transportation linear program with triangular support, with an absolute share tolerance of 2 × 10⁻⁶. Exhaust small integer examples including ties. Disclose any failures or post-plan extensions.

The two histograms already condition on a future draw and are ineligible as inputs to a prospective forecast. Closeness among implementations cannot establish accuracy for people. No personal urinary residence time, tracer origin or diagnostic decision will be inferred.
