# Timing a turn onto the bed

Exploratory plan before processing the motion labels or signals, December 2026. This is a repository decision record. It is not a preregistration.

## Question

Should the return from lying be played as the reverse of the transition into lying? We can test timing, while the contact geometry must come from the actual apartment. [Reyes-Ortiz et al., HAPT](https://doi.org/10.24432/C54G7M), UCI 341 ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), report 30 volunteers aged 19–48, an inertial sensor at the waist and manually labeled transitions. Use only the waist gyroscope at 50 Hz and the raw activity boundaries for **sit to lie** and **lie to sit**. Keep all valid bouts, including repeats. Keep participants together using the official window train/test participant lists. Verify no overlap. Summarize coverage and support before fitting. Never infer a person's diagnosis or a fall from this data.

## Fit before evaluating held-out people

Compute a phase proxy using accumulated angular speed divided by the total. Each raw sample contributes the norm of the three-axis angular velocity times 0.02 seconds. Use rectangular integration, zero at the left boundary and one at the right. Interpolate that cumulative curve to 101 equally spaced fractions of the annotated duration. No activity outside the annotated interval enters. Include the end sample for inclusive label intervals. Check the index convention against the supplied metadata and raw file bounds, and repeat with each boundary shifted by a sample if ambiguous.

Average repeats within each direction and person. Fit one mean normalized curve per direction across training people. The typical duration is the median of their within-person mean durations in seconds. Use separate timing curves for animation so that settling, pushing and swinging can be drawn in the order specific to each direction. Freeze before scoring the held-out group. The other choices are listed below.

1. Constant progress at normalized time u.
2. Minimum jerk, 10u³ − 15u⁴ + 6u⁵.
3. Pooled timing, halfway between the direction-specific training curve and one minus the opposite training curve at time 1−u.
4. Reversed opposite training curve alone. For duration compare one pooled training median across the two directions of each person and the opposite-direction median.

## Primary and secondary outcomes

Use mean absolute error in **percentage points of accumulated rotation** at the 99 interior fractions. Calculate error per bout before averaging within person and direction. Average directions equally per person, then people equally. Primary contrast is the two direction-specific curves minus pooled timing. Also report error by direction, change versus the two simple clocks and reversed opposite, participant wins and a 5,000-draw paired descriptive bootstrap percentile interval by participant (NumPy PCG64 seed 8064). Give duration MAE in seconds. If a person has no usable bout in one direction, show that fact and restrict paired results to people with both. Repeat the summary using accumulated rotation between 5% and 95% of each bout, renormalizing progress in that window and applying the same transformation to the fixed curves. Report all comparisons whether or not separate curves win. Uncertainty excludes the fitting sample.

The trajectory is a timing proxy. A waist-mounted sensor cannot identify joint angles, contact force, mattress compliance, clothing, exact hand positions, the sleeping surface, or the pose used to lie down. All spatial motions in the game are illustrative. The fit must not alter the amount of sleep, physiology or world-clock history.
