# Can exact pairs preserve every property of the displayed profile?

Exploratory extension after seeing the results with 8 and 36 features,
the quarter-weight exceptions and their required frequency slack. We
have inspected the original scalar and vector results and preliminary
checks across candidate sources. No result on the following profile
matching calculation has been used to set these comparisons.

## Objects and thresholds

Use the same two sets of 6,051 IST recipients and all three candidate
sources in design-context.md. The primary bank is still age and sex,
seed 731421. Each explanation has two positions and reproduces the
scalar forecast on every draw. Use positive numerical weights, or a
minimum of 25% or 45% on both. Permit a repeated central singleton as
in the shared pair analysis. Group candidates at three resolutions.

1. The exact 8-bit profile that generates the bilingual text. Preserving
   this law preserves every frequency on the 256 possible profiles,
   including every expected text score in either language.
2. The same eight entries distinguishing unknown or unassessed status
   from a recorded negative, as in design-explicit.md. Keep all cases.
3. Each candidate index distinct, including duplicate records.

The position law counts both slots equally. Find its smallest total
variation distance from the unselected bank law at each resolution.
Report the mean, percentage of banks permitting zero discrepancy,
fraction of the bank with no neighbor at this resolution, number of
banks with no legal pair, and the maximum discrepancy when feasible.
Report conditional hospital bootstrap intervals as elsewhere. Compare
directly with the 36-frequency feasibility counts at the quarter floor.
No patient outcomes or language model vectors enter this calculation.

## Check the construction

Make an undirected edge between profiles admitting an eligible pair.
Loops are allowed. The symmetric graph can be lifted to a bipartite
graph with one copy of each original bank index on each side. Let d be
the fraction unmatched by a maximum matching on one side, and i the
fraction with no neighbor. Test the proposed minimum max(i, d/2).
Verify a constructive pair law, its exact forecast and its discrepancy
on each bank, along with a dual or covering certificate. Compare to
full pair linear programs on small synthetic examples. Include rare
and infeasible cases. Report a failure of the formula if encountered.

As elsewhere, a display law which preserves every frequency in a
simulator need not match the distribution of real patients. Preserving
the distribution in expectation does not make a draw typical.
