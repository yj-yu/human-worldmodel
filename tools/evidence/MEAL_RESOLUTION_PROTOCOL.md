# How much timing information survives aggregation?

Secondary computational analysis. This file freezes the calculation before computing the continuous time moments and the grouped intervals below. It follows the [original timing design](MEAL_TIME_PROTOCOL.md) and [its results](MEAL_TIME.md), including the exploratory direction reversals. Those findings and the reference example motivated the questions. This versioned plan has no external registration. No clinical observations or participant frequencies are involved.

## Questions

1. How far do one-minute midpoint differences depart from the continuous entry-time differences under the simulator's own within-minute input and mixing convention?
2. If the only data kept were the mass that entered in each time bin and its subset recovered in a cup, what range of differences is compatible with those aggregate masses alone? How does the number with unambiguous direction change with bin size?
3. In the previously reported 75 g example, where is the continuous crossing? What fraction range cannot resolve the direction using only the one-minute totals?

## Design and outcomes

Keep the original 96 whole-meal settings, plus two portion checks excluded from comparisons. Also repeat the default-clock extension with the four original meals, both exchanges and targets at 50, 80, 140, 200 and 260 min. Include the 256 previously eligible comparisons of no previous void versus a complete one at gaps of 90, 60, 45, 30, 15, 5 and 1 min before the target. Each pair counts once even where several pairs share the same no-void reference. No model changes, substitutions or exclusions by outcome. Use glucose equivalents in mg and minutes from the start.

Let A denote total marked systemic input through collection and C the recovered part of that input. The contrast is mean entry time among C minus mean entry time among A. Compute the continuous mean under constant marked input in each minute and the original first-order mixing and transport, using a separate integration of the first moment. For the 96 cases report median and maximum absolute one-minute discretization error, range of continuous contrasts and direction counts. For the 256 paired simulations report the number changing from negative to positive on the continuous scale, also applying the original stricter criterion of below −1 to above +1 min. Report undefined cases with zero mass separately.

Group each time series into bins of 1, 5, 15, 30 and 60 min anchored at zero, shortening the final bin at the target. With only grouped input and recovered masses, move the recovered subset to the left edges and its complement to the right edges, then swap. No extra ordering within bins. The resulting limits concern information loss under grouping. They deliberately relax the transport rules. For each width report the count with an upper limit below zero in the 96-case design, and the count of pairs with a strictly negative interval followed by a strictly positive interval in the 256-case extension. Count limits within 10⁻⁹ min of zero as touching zero. Also report on the 149 pairs originally below −1 and above +1 min. Do not interpret these bounds as sampling intervals.

In the existing 75 g, 20 min, no exchange, minute 80 withdrawal and minute 140 collection example, interpolate intermediate fractions by subtracting a proportional part of the recovered amount and its time moment. Solve the continuous zero analytically. Locate the zero of each one-minute bound by bisection if bracketed. Check both limits against a fine grid. Do not assign crossing fractions to empty samples.

## Numerical checks

Use all pulse formation boundaries and all minute boundaries. Compare independent forward and reverse first moments computed for the 98 original cases. At a step of at most 2.5 s compare to a repetition with half that upper bound. Require mean differences below 10⁻⁶ min, mass disagreement below 2 × 10⁻⁷ mg and containment inside all grouped bounds within 10⁻⁸ min. Check the previously published signs, including the 149 reference reversals. Report failures. Do not retune the original simulation or switch the browser display from the minute-based definition in this analysis.
