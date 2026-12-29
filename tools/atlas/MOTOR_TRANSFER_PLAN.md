# Spatial transfer from IBC to a second motor study

This plan follows the exploratory IBC result of 49/60 for a single peak and 60/60 for both regional means and whole-map correlation. We know that reflecting the test images swapped hand and foot sides in the latter two methods. We also know that both foot peaks lie high in the IBC grid, above the top of the 2009c template mask at those coordinates. We inspected the second study's methods, design, image listing, metadata, events and a separate finger-versus-foot header. We have not scored any second-study maps. This is a prospective analysis decision in the repository, not a public preregistration.

## Question

Will training regions from IBC retain the distinction between hand and foot in a different experiment, on a different grid, in the same people on two visits? The inputs are statistical contrasts. The labels are experiment conditions, with no side information in the second release. No spontaneous behavior, laterality, symptom or real-time activity is inferred.

## Locked inputs

- Use all 12 IBC participants to fit the three summaries from [the internal comparison](MOTOR_PLAN.md), with no refitting to the second study.
- Use the public [OpenNeuro ds000114 1.0.2](https://openneuro.org/datasets/ds000114/versions/1.0.2) FitLins run-level t maps for all 10 participants at test and retest. The published design codes `footlipsvfinger` as (foot + lips)/2 − finger and `fingerlipsvfoot` as (finger + lips)/2 − foot. Multiply each by −1. Use no other maps to classify. Lips are part of the experimental contrast and are never scored as tongue.
- Confirm the three task regressors in the available design figures. Report motion using the public fMRIPrep framewise displacement column, ignoring n/a values. Flag a run for description if over 20% of its finite values exceed 0.5 mm. This is an audit convention. Keep all runs. If a motion record is unavailable, report that fact. Do not replace missing task maps or add unmatched runs.

## Fixed scoring

Use the original sforms to sample the two test t fields at the 1.5 mm IBC grid centres using trilinear interpolation. The MNI152 variants are approximate correspondences. Use no data-driven registration, peak shifts or spatial tuning. Set missing values to zero. For coverage, separately report the proportion of training locations with finite nonzero nearest-neighbour support in the query. Report that proportion by method and training task.

Score all four lateralized IBC templates separately using peak, mean in all cells with training median Z ≥ 2, and Pearson correlation. Compute the arithmetic mean of left and right scores **within each movement**. The larger of the resulting two scores independently selects finger or foot. Ties are missed. No pairwise assignment, calibration or adaptation is allowed. In particular, decoding a finger map does not force a foot label on the other map.

Report correct counts for each visit, movement and method. The primary comparison is region versus peak across 40 decisions. Also give full versus region. Compare methods by counting people better, tied and worse on their four queries. Report the number correct on both visits by movement and the number with all four correct per method. Report per-movement test–retest agreement separately from accuracy. A twice-wrong label agrees and a tied score does not produce an agreed label. Show raw counts. The two tasks share runs and each participant contributes two visits. Do not treat 40 decisions as 40 independent experiments.

Report the results regardless of direction, including coverage, mask mismatch, repeated measures and motion. Separate any later sensitivity analysis from this comparison. No external image or individual score goes in the application.
