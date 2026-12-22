# Does fitting the apartment bicycle improve the avatar’s knee motion?

This is a dated repository plan for an exploratory comparison. We have already inspected the data and published the separate [pedal experiment](PEDAL.md) in this repository. Its rendering variant and tuning used this cohort. The apartment geometry and the on-screen graphs exist before this comparison. We have inspected the virtual motion, including its range, and have not scored the apartment alternatives on measured angles. This plan is versioned here before that scoring. It has no external registration.

## Data and question

Use [Rico-Bini et al., La Trobe](https://doi.org/10.26181/32978849.v1), CC BY 4.0, and their [methods](https://doi.org/10.1186/s13102-026-01881-9). Reuse the checked archive and parser in `pedal.py`. Select the standard upright ergometer, `MB_MO = 2`. The 13 participants each have left hip, knee and ankle angles on 360 phase samples at minutes 4, 9 and 14. Average the three records within each person. Do not include mini-bike data, right-side imputation, force data or the knee-moment cohort in this comparison.

Our question is whether refitting a periodic shoe pitch and a single common phase offset to the **fixed apartment geometry** reduces error in the knee flexion that its UI displays. The practical alternative is to transfer the foot pitch of the existing laboratory linkage to the apartment. The apartment uses the walking character, a different shoe and a different bicycle.

## Locked geometry

Use metres and radians internally for geometry. Relative to the left hip, with lateral pointing outward, up positive and forward positive, the ankle is

```text
θ = source phase + δ
x = 0.150 − 0.088
u = −0.759 + 0.166 cos θ + 0.111 cos β − 0.106 sin β
v =  0.175 + 0.166 sin θ − 0.111 sin β − 0.106 cos β
```

The 111 mm stack is the 97 mm sole depth plus the platform half-thickness of 14 mm. β is a periodic pitch function of source phase. Reproduce `HomeGait.articulate` with 441 mm thigh and 433 mm shank. If d is the hip-to-ankle vector, put the knee at c d plus the positive circle radius times the unit projection of (0.118, 0, 1) perpendicular to d, where c = (thigh² − shank² + ‖d‖²) / (2 ‖d‖²). Do not fit the seat, crank, leg lengths or foot contact point.

Report the unsigned 3D angle between the thigh and shank, zero at full extension. Project the thigh and shank directions to the sagittal plane and compute forward angle from downward. Use thigh angle for hip excursion and pitch minus shank angle for ankle excursion. Independently centre each hip and ankle waveform on its own cycle mean for scoring. Keep absolute knee flexion. The recorded anatomical frames differ from the graphics frames.

## Model comparison

Leave out one entire participant at a time. Use the equally weighted training mean for all fits. No time warping or per-test-person alignment. Fit or evaluate these alternatives inside every fold.

1. **Transfer**. Refit the original rendering variant with `pedal.solve(training_mean, display=True)`. Transfer only its three-harmonic pitch coefficients and phase offset into the apartment. This is the comparator deployed before this experiment.
2. **Apartment fit**. Estimate the seven pitch coefficients and one phase offset directly in the apartment linkage. Start at constant −8° and zero offset. Use SciPy least squares with the existing rendering fit tolerances and an offset bound of ±30°. Concatenate the three angular residual series in degrees, 0.18 times pitch deviation from −8°, twice the distance outside the pitch interval [−35°, 15°], twice the distance outside the knee interval [18°, 125°], and 2000 times distance in metres outside the feasible reach interval. Do not include the original seat penalties because the seat is fixed.
3. **Phase only**. Keep the transferred pitch coefficients fixed in source phase and refit only the phase offset under the apartment objective. Start at the transferred offset. This probes how much of the difference can be explained by alignment.
4. **Flat shoe**. Keep pitch at zero and optimize only the offset from zero with the same bounds. This retains ankle contact and apartment dimensions.
5. **Unconstrained reference**. Report the training mean smoothed with the existing six-harmonic least-squares projection. This is a numerical comparator without guaranteed pedal contact.

The primary contrast is apartment fit minus transfer in mean absolute knee error, averaged first over 360 angles then equally over 13 people. Negative favours the apartment fit. Show all models’ knee, hip-excursion and ankle-excursion MAE, their equal-weight three-channel mean, the number of participants with smaller knee error and a paired percentile interval from 20,000 resamples of participant-level error differences with NumPy generator seed 20261223. Repeat the contrast for the phase-only alternative. The interval describes variation in the paired held-out scores with shared training sets. Do not claim independent replication, infer clinical relevance or treat individual angles as independent observations.

## Deployment check

Compare the actual browser solver to the Python geometry over a full turn. Refit the apartment model on all participants, verify the reach and report ranges at 36,000 equally spaced phases. Use it for the avatar if the mean held-out knee error and three-channel mean are both smaller than transfer, neither excursion error worsens by more than 1°, all target positions are reachable, knee flexion stays within 10–135°, and shoe pitch within −40° to 20°. Otherwise retain the current transfer and report the result. These limits govern this visualization. They are not safety thresholds for exercise.

Use aggregate parameters and results only. The study cannot establish performance for a new cohort, other bicycle geometries, the right side, joint loading or any particular viewer. The motion fit must not alter oxygen demand or the apartment clock.
