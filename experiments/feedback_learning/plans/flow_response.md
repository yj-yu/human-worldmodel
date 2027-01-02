# Improving a hidden rate under a fixed plasma response

This is a **follow-up** to [cross-visit scaling](flow_memory.md) using the same small Bath crossover. The scaling results, the earlier enrichment comparison in [ORAL_HISTORY](../../../tools/evidence/ORAL_HISTORY.md) and the route comparisons motivated this design. We have seen the cross-visit scores. Even choosing a separate scale with hindsight had higher average absolute error (0.1287 g/min) than a direct regression fitted on the training participants (0.0663). The score of the clipped personal coefficient was 0.1312. The new study asks what can still be corrected while preserving the concentration curve at every minute. It is exploratory, with no new participants. We will keep unsuccessful comparisons.

## One design, two training sizes

Use the same three conditions, original loader and measurements. For n = 11 or 3, fit on every distinct set of n people from the twelve. Predict separately for every excluded person. Each of their three visits in turn is the target. The main input is both other rate curves. Also use a single source curve, equally weighting the two choices **after** scoring. Only the training persons contribute to population model fitting, group means, response bounds and shrinkage. No held measurements of the target visit enter decisions. This is cross-condition reconstruction. Visit chronology is ignored.

## What to predict before simulating

For each target h, average the available source curves to give X. Set D to the target rate curve minus X. Concatenate D over all target and source configurations for each training person, separately by number of source visits. The history adjustment is the corresponding block of the training mean of D. Multiply that adjustment by

    a = max(0, 1 - S / (n ||mean(D)||^2)),

using zero for a zero denominator, where S is the sum of sample variances of the coordinates of D (denominator n minus one). Equivalently the numerator of a before dividing by the squared mean is the mean inner product across different people. This discounts changes of condition that do not recur across people. Use the nonnegative part of X plus the shrunken adjustment. One weight applies to every history and time, with no tuning on excluded people.

Compare with the raw X, adding the whole adjustment, the history mean and two ordinary regressions. Fit one intercept for each target condition and a common slope per time on the centered source values (subtract their training mean within the corresponding source conditions). The scalar regression averages the source predictor over all times first, as before. The time-specific regression uses the corresponding time only. Fit separately for one or two sources with uniform weights and a zero slope if the input is constant. Floor rate forecasts at zero. All methods see the same source visits. Their use of timing information differs.

## One new response model

Use the exact population joint fit from the training people and the 75 g dose. Hold the entire simulated change in plasma glucose g and its delayed response z fixed. With a = 76 times effective volume in dL/kg divided by 1,000, solve for the compatible systemic rate at minute t,

    r[t] = a (g[t+1] - g[t]) + b[t] g[t] + d[t] z[t].

Here b/a and d/a are positive clearance and feedback coefficients. Allow each coefficient to interpolate linearly between its values at minute 0 and 120. Use the original volume limits, history effects and the original ranges of both intercepts at each endpoint. The resulting five coordinates (a and the four endpoints of b and d) enter linearly. Extend the original population curve by one interval with no new intake, to close the equation for the sample at 120. Include a static version at full training size with both coefficients constant over time.

Enforce nonnegative rates, with cumulative appearance through each minute no larger than the largest permitted systemic fraction times the cumulative delivery from the fastest of the original four-stage transit routes. The latter is an envelope because all slower routes use a smaller transition probability per minute in each of the four stages. Allow an additional holding pool after that route. No entered material can return to the transit chain. Release each minute only a fraction of the available pool. Account separately for the remaining fraction that never reaches the holding pool. This is an effective model with a release schedule calculated before replay, not an assertion about an organ or what caused the rates. The scale-only family is nested.

Minimize mean absolute distance to the shrunken prediction on the 12 sample times by linear programming. Check primal and dual feasibility and objective agreement. Recreate the scheduled releases from the start with the 75 g drink, without reading the original glucose curve or the desired rates during the forward replay. Verify the full time course, positivity and all mass balances independently, allowing only rounding error (1e-6 mg/dL, 1e-7 g or g/min). Compare with the best scale projection of the *same* input. At full training size also project the direct scalar forecasts and compute the optimistic minimum error in the new class after revealing the held rates. This last calculation is a capacity check. No projections of observed targets supply information to any training or prediction step.

## Evaluation

Compare the upgraded replay with the scale projection on the same shrunken prediction, both other visits and 11 training people. To claim an advantage over linear regression at either training size, compare to both scalar and time-specific regression on the same source visits and report the comparison with the raw average. Report unconstrained and replayed results separately. Use absolute rate error in g/min averaged over times, source choices, targets and training subsets per held person. Report squared error as well. Give paired differences and fixed-prediction 95% intervals by resampling the 12 people as intact blocks (10,000 draws, seed 481605), with the signs and deletion analysis of the previous plan. The 220 training subsets at size three do not multiply the number of people. These intervals omit selection and refitting uncertainty. Do not claim that a better level forecast predicts a condition effect, or that a recovered rate or coefficient is biological truth.
