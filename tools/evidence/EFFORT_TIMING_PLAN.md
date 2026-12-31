# Motion timing across the six activities

Prepared before calculating code-wise rhythm outside the [previous stairmill check](STAIRS.md). We have already seen the stairmill rates, earlier motion norms around the changes and their prediction errors. This analysis concerns playback speed alone. It must never change an exertion forecast, its input signals or its score.

## Question and primary comparison

Can one command-independent period estimator on ankle motion recover the **requested pedalling rate** within 5% on at least 90% of cycling stages in the [synchronized archive](https://doi.org/10.6084/m9.figshare.7473191.v4)? Commanded rates in the data description are 70 rpm for codes 15–17 and 100 rpm for code 18. Commands can differ from actual delivery. We have no crank angle, marked strides or force plate reference in these files.

Use all recorded active stages with supported codes 1–9 and 11–21, no gas, body mass or EMG filters. Within each stage select [60, 180) and [210, 330) seconds from its first timestamp. Reject incomplete windows, irregular samples (128 Hz, ±0.1% tolerance), nonfinite ankle axes or constant traces at either ankle. Both windows are required for a cycling success. Count all failures including missing windows. Report results pooled and by cadence with participant counts. Summarize the distribution across people of cycling success fractions.

## Fixed estimator

1. Estimate each ankle separately. Subtract each axis mean over its window. For each integer lag from 48 through 560 samples, sum the three lagged inner products and divide by the product of the Euclidean lengths of the overlapping three-channel arrays. Use a common denominator across axes.
2. Among interior peaks (higher than the left neighbor and at least as high as the right), take the shortest lag with correlation at least 0.35 and at least 85% of the largest such peak. If none qualifies, return missing. Refine the lag by the vertex of the quadratic through the peak and its two neighbors. Convert to cycles per minute. The estimator cannot see the activity or target.
3. Require the two ankle estimates to agree to 5% of their average in each window. Require the two window averages to agree to 5% of their average. The average of all four estimates is the stage value. For comparison use a single strongest frequency in the same range after summing the three Hann-windowed axis powers, zero padded to 131,072 samples. Apply the same agreement rules. Retain cycling failures for both estimators in the denominator.
4. For walking, running and stairs report twice the cycle rate as estimated steps per minute. For each code release the number of attempted and accepted stages, and the median and quartiles across accepted people if at least five contributed. Compare the two walking codes at 1.2 m/s within people. Check within-person ordering for walking, walking to running, backward walking, the two speeds at each incline and stairs. Record missing pairs. Never substitute command speed for observed cycling cadence in the accuracy calculation.

## Interpretation

Harmonics and changes in timing within windows can yield a misleading peak. Agreement between ankles is an internal check. Agreement with the cycling command cannot establish accuracy for walking or stair climbing. For illustration use the median accepted rate when at least five people contributed. Otherwise keep the separate motion reference rate and mark it. Animate the cycle at the prescribed rpm, regardless of the result. Keep the uncertain stairmill heights and power outside these estimates.

These are late-stage reference rhythms. The switch display may smoothly interpolate between them. It cannot reconstruct individual contacts, the first seconds after a change or the timing of a muscle peak from these summaries. Use aggregate outputs only.
