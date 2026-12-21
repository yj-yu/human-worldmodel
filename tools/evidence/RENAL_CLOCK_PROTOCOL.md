# How sensitive is the shared renal response to clock alignment?

This analysis follows the [full-history result](RENAL_HISTORY.md). We have seen the published curves and the earlier results. The present note precedes the calculation with panel-specific times. It is an exploratory sensitivity analysis in the same five people. Its purpose is to test whether a difference that might motivate a learned person-specific state can instead be accommodated by time alignment.

## Estimand

Keep the 50 digitized urinary loss rates, per-person weighting, Cockcroft–Gault scaling, constant plasma prehistory and piecewise linear glucose interpolation. Use the [previous function class](RENAL_HISTORY_PROTOCOL.md) with one shared order-preserving response and unit gain for the full 60-minute history. Introduce a single additional nonnegative time offset δ per panel. For the urine reading labeled t, the plasma history becomes

```text
x(a) = G(t − δ − a),    0 ≤ a ≤ 60 minutes.
```

Each person keeps the same δ for all rates, so only five extra numbers are allowed. The sign means a urinary reading may reflect an earlier glucose history. We cannot infer whether such a shift would reflect kinetics, sample collection, a clock difference, interpolation or something else. A 1 mL aliquot every five minutes does not imply a five-minute pooled collection.

**Primary question.** With each δ between zero and one minute, how small could the equal-person mean absolute error (mg/min) become if both the shifts and the entire common response were chosen after seeing all 50 outcomes? Compare with δ = 0. Also examine maximum offsets of 0.25, 0.5, 2 and 5 minutes. These are sensitivity settings from a fraction of a minute up to one nominal sampling interval. They are not estimates of error. Only use nominal graph readings for feasible fits. Separately report a lower bound allowing the previous ±2 pixel and ±30% filtration relaxations in combination with uncertain timing. No population inferences or claims about oral intake.

## Bounds before looking at the result

For any vector of fixed shifts, evaluate peak and directed differences at both endpoints and the union of all **shifted** knots. Optimize the same weighted absolute-error program and verify the extension. This is constructive and gives an upper bound on the best error with free shifts. Include a reproducible vector of offsets and predictions.

For a lower bound, use the following facts.

1. Subtracting the smallest common offset can only expand peaks and directed differences. The sampled curves extend constantly into the past before time zero. No information is lost at the far end of a 60-minute window. The optimum therefore has a representative on at least one face with a zero coordinate.
2. Partition possible times at integer offsets and sort the fractional parts inside each unit cube. On a resulting simplex, each plasma knot stays inside or outside the window and the relative order of knots stays fixed, allowing equality on faces. Evaluating one curve at a knot of the other is affine in the two offsets there. A peak or a directed difference is a maximum of affine functions. Its value at an interior point is at most the barycentric interpolation of the values at the vertices.
3. Use that upper interpolation in the shared inequalities. Optimize the barycentric coordinates and the response values together by linear programming. The resulting objective lower-bounds the error anywhere on that simplex. For the two smaller maximum shifts the entire cube is within a minute. For the one-minute primary and smaller ranges, cover all 5 × 24 simplices, check dual and primal feasibility and compare the bounds. Evaluate real shifts at promising relaxed solutions. If needed refine simplices by longest-edge bisection toward a 0.005 mg/min gap, reporting the remaining gap even if it exceeds this tolerance. Stop after 30,000 refinements per setting.
4. For two and five minutes, a coarser ordering relaxation and a constructive search are acceptable if the number of simplices is prohibitive. In this case bound a pair's distance by dropping the common offset, retaining its ordering, and maximizing over the allowed offset difference. Its maximum occurs at integer knots or range endpoints. Report which bounds are loose. The combination with vertical and filtration uncertainty can use this coarser relaxation at every setting.

Independently check the fixed-shift constraints against direct interpolation at the relevant knots. Test the upper bounds on interior shifts. Compare against no clock freedom, a common offset and the result allowing an independent response per person at zero offset. Increasing the allowed maximum cannot increase the true optimum. A failure to prove a positive bound does not demonstrate a good fit. A feasible fit after inspecting all outcomes is not a method for predicting an unseen person.
