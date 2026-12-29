# Can the interval be made sharp for a particular threshold?

**Exploratory extension following [the envelope results](MEAL_MIXING.md).** This plan was written after seeing those simulations and before calculating the extrema below. The primary design already showed 92 unresolved half-share decisions at 15 steps and the conservative mixing interval left 12. The same settings are used here. There is no independent clinical sample or external registration.

## Two separate restrictions

Use the same two recovery-conditioned vectors a, b on the one-minute grid. At bin j let Rⱼ be opening stock and sⱼ the within-bin mass. For both classes allocate the current loss from older cohorts proportionally to their outstanding masses, as in the [reconstruction](MEAL_RECONSTRUCTION.md). Allow each diagonal entry to vary freely within its limits.

1. **Older cohorts only.** Use the full feasible range ℓⱼ = max(0, bⱼ − Rⱼ) to hⱼ = min(aⱼ, bⱼ). New arrivals may leave at a higher fraction than previously accumulated stock.
2. **Also limit the first-bin loss.** Use ℓⱼ through mⱼ = aⱼ bⱼ / (Rⱼ + aⱼ), using zero at an empty bin. This is the class used in the conservative envelope.

The working conjecture is that the isolated older-cohort rule resolves some decisions even without a first-bin inequality. A second question is how many unresolved decisions under the conservative envelope become decisive by computing the actual extremes under both restrictions. Compare the widths for the two classes with the original chronological bounds. Compare the second with the envelope as well. The targets concern one threshold at a time. Never use the resulting sequence of separate optima as a single survival curve.

## Planned computation and checks

Measure the share of marked mass with exit minus entry ≥ d index steps. Use the original classification tolerance of 10⁻⁹ around ½. Keep d = 15 primary. Use d = 5 as a secondary comparison. The proposed algorithm has exponential dependence on d. Do not use it at d = 30. The earlier conservative comparison at d = 30 remains available.

For d > 0, the contribution of entry i can be expressed using aᵢ − sᵢ and the older-stock survival factors over the next d − 1 bins. Each term uses a consecutive window and is affine separately in each choice. Check that an endpoint assignment suffices. If valid, optimize by keeping the last d − 1 binary choices and retaining both extremal partial sums. Report running time, space complexity and treatment of empty bins, ties and short horizons. If this fails, explain the obstruction.

- Keep the same [96 whole meals](MEAL_DWELL_PROTOCOL.md), the same 72 lower-dose subset, both example meals and the two partial-meal verification cases. Report each class's minimum, median and maximum width in percentage points, and counts necessarily at least half, below half or unresolved. Report which settings change classification relative to the previous relaxation. Include widths and limits per case in the generated CSV.
- Return a minimizing and maximizing diagonal for every case, class and threshold. Check their feasible entries and reconstruct each complete table by chronological allocation in Python. Check the objective, total, margins, ordering, proportionality, containment of the original simulation and nesting within the applicable previous bounds, to 10⁻⁹ in normalized mass. If a decisive answer conflicts with the simulation or a weaker decisive answer, report the failure.
- Independently exhaust all endpoint assignments on small constructed fractional and integer problems with both types of limits. Include zero stock inside a run, tied exits, d = 1 and d at least the horizon. Check interior choices against the purported extrema. Report any deviations from this plan.

The two restrictions define mathematical classes. The detailed simulator imposes additional dynamics. A single specimen would not provide either of the conditioning curves used as inputs here.
