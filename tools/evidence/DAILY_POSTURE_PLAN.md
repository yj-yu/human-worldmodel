# Inferring posture now and 15 seconds later

Two accelerometers can reveal whether someone is sitting or walking. What do their readings tell us about what the person will do **next**? Can a learned forecast improve on simply carrying forward the current probabilities? Commit both this protocol and the [change study](EVERYDAY_PLAN.md) before examining the new signal or label sequences. This is a second use of those same cohorts. The studies share test participants. The plan excludes feedback from the transition results and no evaluation labels may guide the fit.

## Inputs, labels and timing

Use the exact HARTH development and HAR70+ external sources, license, file checks, sensor axes, participant split, gap rules and sampling frequencies of that protocol. The [original HARTH paper](https://doi.org/10.3390/s21237853) and [HAR70+ study](https://doi.org/10.3390/s23052368) already report activity recognition. Evaluate completed and future intervals separately. File time and personal identity are withheld. Never interpolate between runs.

Split each run into disjoint three-second intervals from the first sample. Keep the modal activity over all native samples, breaking a tie by the last occurrence among tied classes. Use this fixed order.

1. Walk (1)
2. Run (2)
3. Shuffle (3)
4. Stairs up (4)
5. Stairs down (5)
6. Stand (6)
7. Sit (7)
8. Lie (8)
9. Cycle (13, 14, 130 or 140 combined before counting)

Keep all nine probabilities in both populations even though the external protocol lists only seven activities. Keep mixed and stationary intervals. Score current recognition on every complete interval. For 15 s forecasts require the next five intervals without a gap. The future target is the fifth, [12,15) seconds after the observed interval. Require no future labels to issue a score. Report this conditional scoring rule and quantify excluded intervals. First collapse adjacent pairs in the single 100 Hz file by their mean for features only, keeping all labels. Retain the published axes in g.

## Fully specified features

For each sensor in a completed interval take the three axes and the vector magnitude as four univariate series (150 samples each). Use the following per series.

- Mean, population standard deviation, min, max and RMS of successive differences.
- RMS of the centered series in four bands [1/3,1), [1,2), [2,4), [4,10) Hz, computed as √(2 × sum of squared DFT magnitudes) divided by 150.
- Autocorrelations at 10, 25 and 50 samples using the full centered sum of squares as denominator, floored at 10⁻¹², and summing products over the overlap.

Append three correlations between the centered x, y, z axes in xy, xz, yz order (dot product divided by product of norms floored at 10⁻¹²). Concatenate back then thigh. Also fit a back-only comparator. No additional normalization of orientation or context from neighboring intervals. Only the current completed interval is used. The time spent in each activity, reference labels and later movements are unknown to the model.

## Learning and calibration

Fit softmax networks separately for current back, current pair and future pair. Train on current labels for the first two, on future labels for the third. Average probabilities across three runs with NumPy PCG64 seeds 6901, 6902 and 6903. Give each person equal total training weight normalized to mean one over eligible intervals. Use these weights for feature means and population standard deviations. Floor standard deviations at 0.001 and clip standardized values to ±6.

Use one 32-unit tanh layer. Draw input and output matrices in order from independent zero-mean normals with standard deviations 1/√input width and 1/√32. Initialize hidden biases to zero and output biases to natural logs of weighted class proportions with one additional count per class. Use 160 full-batch Adam steps with the [earlier coefficients](EFFORT_ONSET_PLAN.md), learning rate 0.01, mean weighted cross-entropy and 0.0005 times squared weights excluding biases. Do not oversample rare activities or tune against external data.

For each of the three ensembles collect development predictions from five person-disjoint folds, assigning alphabetically sorted CSV filenames by zero-based rank modulo five. Fit a scalar inverse temperature in [0.25,4] on these out-of-fold log mean probabilities by minimizing person-weighted cross-entropy. Apply softmax to scaled log probabilities (probability floor 10⁻¹⁵). Refit weights on all development participants, retaining this temperature. Freeze and hash models and calibration before external scoring. Show calibration gains or losses relative to the uncalibrated ensemble.

Compute two reference forecasts on the same future-eligible rows.

- **Carry**. Keep the calibrated current pair probabilities unchanged.
- **Transition**. Multiply these probabilities by a nine-by-nine matrix of empirical probabilities of activity 15 s later given the current class. Fit the matrix on development labels only, using mean-one participant-balanced weights over eligible pairs and adding one count to each cell before normalizing each row.

## Endpoints

**Primary**. On HAR70+ compare calibrated direct future prediction with Carry. Use the sum over all nine classes of squared probability errors with a one-hot target (no factor of ½), averaged within participant then equally across participants. Compute direct minus Carry. Resample paired participants 10,000 times with NumPy PCG64 seed 69101, without refitting. Report a clear gain in this sample only if the two-sided 95% percentile interval ends below zero. Other results do not substitute for this test.

Secondary analyses include Transition versus Carry and direct, current pair versus back, and calibrated versus raw. Show results for unchanged and changed endpoint labels separately. Summarize person-weighted log loss, accuracy, confidence and top-class reliability in tenths. Report pooled confusion matrices and recall by supported reference activity, plus predictions assigned to out-of-protocol classes. Merge adjacent reliability bins until at least five people contribute and suppress small strata. Check alternate implementations of features, training, inference, time alignment and scoring, including tests with changed future signals.

This test cannot recover coordinates, joint loads, diagnoses or intentions. A visualization can show a possible motion given the measurements. A person's planned action remains unknown. Cross-person transfer is sensitive to placement, protocol, activity mix, annotation rules and use of walking aids. Both cohorts are small. Intervals from a participant are dependent, and conditional intervals omit model development uncertainty.
