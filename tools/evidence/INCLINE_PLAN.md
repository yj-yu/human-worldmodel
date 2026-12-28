# Can level and steep trials predict the shape of a stride between them?

Analysis plan dated 2026-12-28. The motivating use case is a 10% treadmill grade (5.71°). We need an estimate between recorded inclinations. This retrospective test uses 5° as a withheld internal condition. We inspected the paper, counts, stride durations, completeness and sample level-ground poses before this plan. We have not computed uphill angle contrasts or evaluated the interpolator. This repository record is not a prospective registration.

[Reznick et al., Scientific Data 2021](https://doi.org/10.1038/s41597-021-01057-9) describe the [normalized dataset](https://doi.org/10.6084/m9.figshare.14558184.v1) and [README](https://doi.org/10.6084/m9.figshare.14125814.v1). Use CC0 Normalized.mat with SHA-256 `c83cad34fca5748dd565c212a335658c2e7ea0a5be1b162c6b7d70b010c03dae`. Only aggregate derivatives enter the project.

## Withheld condition and participant

Use all ten participants at each of three nominal walking speeds (0.8, 1.0, 1.2 m/s) on the level, at 5° and at 10° uphill. Belt speeds were adjusted for leg length. Use the normalized first angle component for the hip, knee and ankle, all 150 samples per stride, pooling sides within each participant with a pointwise median. The 90 participant conditions have 4,291 complete angle rows. Give participants and speeds equal weight even if stride counts differ.

For each participant hold out the participant entirely. Take the pointwise median over the other nine people's median curves at each speed, joint and endpoint incline (0° and 10°). Predict the held-out person's 5° curve as the arithmetic midpoint of these two templates. The comparator uses the level template alone. No training or tuning uses the 5° condition. No temporal realignment beyond the supplied heel-strike normalization.

The primary statistic is the change in mean absolute **knee** angle error in degrees, midpoint minus level. First average absolute deviations over the 150 gait phases and three speeds per participant, then over people. Negative favours interpolation. Report both errors, change, number improved and differences by speed. Hip and ankle are secondary. For each joint give descriptive 2.5th and 97.5th percentiles across 10,000 participant bootstrap samples (NumPy PCG64, seed 20261229, linear quantiles). Resample complete participants together with their fixed held-out errors. Folds share training participants and the interval does not account for refitting. No clinical or population inference.

As a secondary test with a known personal level trace, compare that trace plus one half of the training templates' difference against repeating the person's level trace. Keep this out of the primary evaluation.

## Limits of the animation

For display we can use all nine conditions and all ten participants, convert grade to angle, and interpolate within the observed grid. Use the nearest nominal boundary outside the speed range and show the mismatch. Preserve distinctions between source joint angles, mapped segment poses and rendered joints after foot contact corrections. Report separately any checks on rendered poses. This study cannot validate 5 km/h individualized uphill biomechanics, trunk and arm motion, muscle activation, starts or stops, or six-hour metabolic outcomes. The separate [crossover plan](MEAL_BREAKS_PLAN.md) governs the latter.
