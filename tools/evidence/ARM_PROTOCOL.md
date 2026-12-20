# Can the intended action improve prediction of an unseen person's wrist?

This project protocol freezes one internal evaluation **before model fitting or scoring**. It is exploratory and has no registry entry. We inspected the archive, marker names and missingness, counts, coordinate ranges, velocities, durations, example trajectories and the task descriptions first. These data can no longer serve as a blinded external test.

## Motivation

A simulator receives a common history and a new action. For a short motor task we can compare three information sets on held-out recordings. What can the clock and task predict? What does recent measured motion add? Given the same history of motion, does knowing the goal still help? A difference in prediction error is evidence about available information in these recordings. It cannot establish the response to switching a person's goal in the middle of a movement.

## Cohort and observations

- Use [Averta et al., U-Limb](https://doi.org/10.7910/DVN/FU3QZ9), Harvard Dataverse (2020), CC0 1.0. The [paper](https://doi.org/10.1093/gigascience/giab043) and the archive readme describe the protocol. Read only `MHH/Data/kinematic/Healthy/*.csv` for tasks 12, 15 and 16 (glass, small cup by its handle, mimed bite of an apple). Each includes reaching and returning at a table. The glass and cup instructions specify three seconds for drinking. No measured volume, glucose, swallowing, hand grasp or food mass is available from these markers.
- Use the exact 2,098,962,644 byte `MHH.rar`, Harvard file 3874018, SHA-256 `3078cd2996c30e93eb23c8a147a0ac05f7a6ea7970a83764da145972ebf9b2a9`. Keep the archive local. Do not extract other folders or save participant-level results. Expect 59, 45 and 56 trials in 20, 17 and 20 people respectively, 20 people in total. Include all 160. Repeated performances have unequal counts. Some recordings contain two extra marker names or an extra units row. Use column names.
- At 200 Hz use the midpoint of WRA and WRB (wrist), ELB_L (lateral epicondyle) and SA_3 (acromion), in mm. The medial elbow marker has frequent gaps. Do not impute it or substitute it for ELB_L. Use the initial CS_1 through CS_4 centroid only to infer side. Subtract initial SA_3. Reflect lateral coordinates if the initial shoulder is left of the subject's midline anatomically. In atlas coordinates +X points to anatomical left, +Y up, +Z forward. In lab coordinates these are X, Z and −Y. A matched movement of the other arm therefore appears on the atlas right. The marker midpoint and the lateral marker are proxies, separate from modeled joint centers.
- [Frykberg et al.](https://doi.org/10.1186/s12984-021-00895-3) report distinct timings, definitions and peak angles for a separate sample. Use that work for context and retain the difference in protocols. No fitting to their table.

## Training and scoring

Leave **one whole person out** at a time across all tasks and repeats. Fit on the other 19. Give each training person equal weight and their available trials equal weight within that person. After evaluating the folds, fit a production version on everyone. Export only aggregate weights, timing and error summaries.

The training algorithm estimates the drives of a damped system over normalized progress. For each trial interpolate markers to 101 equally spaced phases. Fit the mean trajectory by least squares with a small fixed penalty on second differences of the drive. For position `x`, progress derivative `v` and piecewise constant target `g`, use `x'' = 45² (g − x) − 90 v` in normalized time. Start at the mean first pose with zero velocity. Use the exact constant-drive transition with steps of 0.01, and penalty 0.02 on the sum of squared second differences. For playback use the median training duration. An articulated body can add geometric constraints after prediction. Keep all scoring in raw marker space.

Hold-out updates are every 0.10 s starting at elapsed zero. Use no future sample, phase label, time-to-completion, individual's trial duration or other trials of that person during prediction. Initialize a distribution over 101 progress bins at zero, and five equal-probability speeds corresponding to training duration quantiles 10, 25, 50, 75 and 90%. Advance by the speed and diffuse progress (Gaussian width 1.5 bins per update). Condition the distribution on the wrist and elbow positions, using fixed coordinate scales 45 mm and 60 mm. A speed stays fixed within each hypothesis. At the forecast horizon, use each hypothesis's expected phase plus the current wrist residual decayed with a 0.35 s time constant. Average over the posterior distribution. Do not tune settings on fold errors.

| Label | At the forecast origin |
|---|---|
| Hold | Last wrist position |
| Velocity | Constant velocity over the preceding 100 ms |
| Clock | Task-specific learned trajectory at elapsed time plus horizon, using the training median duration |
| Pooled | Update progress from observed motion using one model pooled over tasks |
| Action | Same update, with a model selected by the given task |

Use forecast origins every 100 ms from 0.50 s, ending when the target would fall past the recording. Score all methods at the same origins for each horizon. **Primary contrast** is Action minus Pooled mean Euclidean 3D wrist error (mm) at +0.50 s. Negative favors conditioning. Also report +0.20 and +1.00 s, all methods and per-task results descriptively. Average errors within each trial, then within each held-out person, then over people. Estimate a descriptive 95% interval by paired resampling of 20 people's summarized errors (10,000 draws, NumPy PCG64 seed 7413). Folds share training data. The interval describes test-person heterogeneity conditional on these fits and excludes retraining uncertainty.

A null or adverse result is retained. Do not call an improvement over a clock-only path a success for action conditioning. The short tasks, fixed acquisition site, retrospective alignment, limited objects and small sample constrain interpretation. New activities, different protocols, genuinely interrupted reaches, standing or walking while drinking, other age groups and clinical use require new tests.
