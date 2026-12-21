# What survives of a meal forecast after thirty minutes?

Plan for a **secondary analysis**, written following [the schedule study](ROLLOUT.md), [the composition study](COMPOSITION.md) and [the two-body demo](../../docs/41-issued-forecasts.md). We know that masking all future nutrients worsened average glucose error on these cohorts. We have also seen different responses to a synthetic 300 g carbohydrate challenge in two incompatible models. Neither finding answers how much evidence supports that input, or how the prediction changes at a meal when the first half hour of sensor data becomes available. Neither cohort is an untouched validation sample.

## Data and support audit

Use the verified raw files, five-minute bin definitions, missingness masks, grouped folds and frozen point models in [the original plan](ROLLOUT_PROTOCOL.md) and [source and license notes](ROLLOUT.md). The seven Brno evaluation folds never include the scored person in training or calibration. Keep both sensors and logs. At Duke use the full Brno fit with activity and sleep masked for the entire sequence. Never train a dose response or a selector on the scored outcomes.

Count the meal bins that actually occur, without counting the same bin in overlapping histories or endpoints. Reconstruct the raw nonnegative nutrient sums per (session, five-minute clock bin) before the ceilings of 150 g carbohydrate, 60 g fat and 75 g protein. Retain a time but mark the whole dose missing when any contributing entry is missing or invalid. Verify the encoding against the original frozen inputs. Tabulate four populations separately in each release.

1. All in-span meal bins
2. At least one original eligible four-hour window includes that bin
3. At least one original eligible forecast includes that bin in the future portion
4. The matched origins defined below

Show the numbers of bins and distinct people at each limit and over each limit, within carbohydrate categories [0,25), [25,50), [50,75), [75,100), [100,125), [125,150], (150,300), and 300 g or more. Report the conjunction of 300 g or more carbohydrate and 84 g or more fat. Report counts only for sparse tails. A bin may be a single food, a combination or part of a meal. Assess whether recorded end times are actually available. Do not infer ingestion duration.

## Matched targets

Issue immediately before **each known-dose meal bin** t. Include all eligible bins, even overlapping meals. The clock denotes the start of the bin containing the logged timestamp. An observation within that bin cannot be in the input history. Announce the recorded logs only as each bin is simulated. This represents scheduled actions known as they occur, not information verified to have been available at issue.

Require a full two-hour history at both t and t+30 min, with each channel present in at least 18 of 24 bins and a complete last pair at both boundaries. Require observed glucose and pulse for the same two target bins ending at t+60 and t+120 min. Use this common set for all main comparisons. Specify sequential counts of exclusions and identify the number with no other meal entry for the following 115 minutes. Show a sensitivity restricted to that subgroup. No eligibility condition uses a sensor value *as an input* before it occurs. Retrospective target completeness can select different people or actions.

## Comparisons

The **primary** comparison is Brno glucose mean absolute error in mg/dL at t+60, full 30-minute reissue minus 30-minute reissue with that half hour of paired sensors hidden. A negative difference favors the new readings. The origin, length, model, action diary, clock and target are matched. In the hidden version regenerate the held levels, age since last reading and availability flags without any readings at or after t. The two most recent hours at the later issue necessarily drop the first half hour of the original history. A history with all six final bins missing can be unusual for this model. This is an information stress test, not an estimate of the benefit of a deployed sensor.

Secondary comparisons use the following three histories. In each, include the actual index meal or retain only its timestamp with all three doses set to unknown. The rest of the log stays fixed. Masking a *past* dose may be less familiar to the model than masking a future dose. Preserve that distinction.

| History | Prediction time | Sensor records consumed |
|---|---|---|
| First | t | [t−120,t) |
| Clock only | t+30 | [t−90,t) plus 30 minutes marked missing |
| Reissued | t+30 | [t−90,t+30) |

Compare reissue vs first, clock only vs first, actual vs missing index nutrients at each issue, and both updates vs persistence of the latest observed value. Compare the change in nutrient benefit between first and reissued forecasts. In addition to absolute error report the absolute and signed change of forecasts, to separate changing a prediction from improving one. Summarize both horizons and channels, both cohorts, and by carbohydrate bands below 50, 50 to below 100 and 100 g or more. Include a clock sensitivity separating the earliest logged time in the bin before and at or after the 2.5-minute midpoint. No optimization, testing of a dose intervention, ranking of combinations or choice of model based on these results.

Average over eligible meal bins within a person first, then equally across people. Keep repeated visits with that person. Only report comparative estimates for groups with at least ten people. Use 10,000 participant bootstrap draws with the models held fixed, NumPy default_rng seed 20261221 and percentile bounds 2.5 and 97.5. Report improvement counts. Do not treat overlapping windows as independent samples. Neither the intervals nor cross-cohort comparisons account for model refitting or multiple comparisons.

Check the primary calculation independently with a separate window construction and NumPy recurrence, including masked freshness and age. Require predictions unchanged after replacing target and later sensor observations. Check that later meal logs cannot influence earlier targets. Publish aggregate diagnostics and reproducible code only. Do not import any of these records into the app or infer blood, urine or individual glucose dynamics from an input ceiling.
