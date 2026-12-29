# What changes at 15 elapsed minutes?

Exploratory precision check after seeing the [pointwise index results](MEAL_WINDOWS.md). All 96 capped index decisions at 15 steps are known. We have seen the case summaries and margins at other thresholds, including examples of delay distributions. We have not counted the decisions or optimized the restricted 16-step cases required below. This extension reuses simulations and has no external registration.

## Distinguish what a minute records

A mass pair is assigned entry time in [i,i+1) and renal loss time in [j,j+1), in minutes. An instantaneous event is allowed. Loss must follow or coincide with entry, including in a shared bin. Allow any placement of events inside those cells satisfying these conditions. The two mixing restrictions constrain the **minute totals** only. These placements need not correspond to trajectories of the detailed physiological model.

For d = 15, the new estimand is the share for which elapsed loss time minus entry time is at least d minutes. We expect the sharp lower bound in a given class to be its minimum tail at d+1 steps and the sharp upper bound to be its maximum tail at d steps. Prove or disprove this, including attainability with simultaneous mass in the same entry and loss bin. Check the extreme placements explicitly. The secondary threshold is 5 minutes. Do not use interpolation of fractional times to choose a preferred point inside this interval.

## Compare levels of information

On the [same grid](MEAL_DWELL_PROTOCOL.md), consider chronology alone, proportional loss for older masses, the additional first-bin loss cap, and the fixed minute pair table of the simulator. Reuse the 15 and 5 step comparisons. Extend the window computation by one state bit for 16 steps. In each class report minimum, median and maximum widths in percentage points, and counts necessarily at least half, necessarily below half and ambiguous at the same 10⁻⁹ tie tolerance. Report how many previously determined answers become ambiguous, the example settings, and the subset excluding 300 g. Keep the two partial meals separate.

Check each attained continuous objective from a time assignment for both endpoints of each class in all 98 cases. Check preservation of margins, nonnegative elapsed time and containment in less restrictive intervals to 10⁻⁹ in normalized mass. Compare with enumerating the two sub-bin times 0.25 and 0.75 independently for small constructed tables. If the proposed expression fails, report the discrepancy. Report departures from this plan.

The question concerns a coarsened simulator observation. It cannot determine the actual delay of a person's glucose or predict a new urine measurement from a meal.
