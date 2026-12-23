# How much onset error can reverse the comparison?

Follow-up to [the rendered trunk check](BED_RENDER.md). The nine HAPT test participants, their aggregate scores with matched starts and the direction of the timing differences are already known. This is a sensitivity analysis on the same recordings. We have not yet computed the offset-dependent scores. No animation or learning parameter will be changed in this analysis.

## A bounded nuisance offset

Compare the revised and original trunk paths sampled at the same 401 instants as before. For each of the 36 held-out bouts and for each timing rule, let D(δ) be the difference of the two W₁ errors in seconds, revised minus original. A positive δ delays **both** simulated movements by δ relative to the observed motion. Use the original raw knots, normalization and interpolation. We translate the full proposed time distributions, allow negative times and leave every observed sample and label untouched.

Report the range of mean D as each bout's offset varies independently within [−r, r]. This permits dependence on direction, duration, subject and even the errors themselves. It does not permit assigning different offsets to the two proposals in a pair. Weight bouts within person and direction then give directions and people equal weight. Retain all observations. Our primary question concerns the direction-specific **typical training durations**. Repeat with the durations known in hindsight.

- Use radii 0, 0.02, 0.05, 0.10, 0.25, 0.5, 1 and 2 s. Include the full unattached range over all finite offsets. If attainable, find the smallest common radius allowing a nonnegative mean D. Compare with the sufficient radius from the triangle inequality, −mean D(0)/2.
- Distinguish a single shared clock shift for all 36 bouts from a different offset per bout. Report the sharp range and critical radius for each. Show the curve in both directions out to 2 s.
- Separately, allow each proposed animation to choose its own starting time after seeing a bout. Compare their minimized errors using paired participant-level percentile intervals as in [the first protocol](BED_PROTOCOL.md). Also align the centroids for each proposal and repeat. Neither calculation represents prospective performance.

## Calculation and checks

A linear cumulative curve is piecewise linear in the inverse direction between its distinct probability knots, with possible jumps at flat pieces. Under uniform probability, the residual time difference between the observed and proposed quantiles is therefore a mixture of uniforms and point masses. W₁ at a shifted start is the mean absolute deviation of these residuals from the shift. Each contrast is piecewise quadratic. Check all knots, interior stationary points and endpoints, including the constant tails. Use independent time-axis integration, synthetic flat pieces, point masses, grid checks and the reported zero-offset results to verify the implementation.

The ranges describe numerical sensitivity to an alignment convention. They cannot recover a real onset error distribution, account for deployment latency, fix an incorrect pose or establish timing in another cohort. A boundary convention that adds or removes samples is a different operation, covered in the earlier analysis.
