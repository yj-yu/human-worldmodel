# Response shape and laterality in the MSC motor task

## What we know

This follow-up is exploratory. We have already analysed the secondary left-minus-right hand endpoint in the [first plan](MOTOR_SEQUENCE_PLAN.md). Among the ten people the learned filter reduced RMSE relative to the single fixed delay curve in all ten, by a paired median 0.049035 percentage points (pp). The primary transfer endpoint and the refitted hand-minus-foot endpoint did not show this pattern. We have also seen the other results in the first analysis and the range of regional coverage. We have not run the following comparisons. This is a dated decision within the project, without independent registration or a fresh evaluation cohort.

The first analysis used 199 of 200 scans. One scan had no coverage of three of the four external regions. It failed the nonempty region rule. All 31 schedules remain represented. The first aggregate results file has SHA-256 `59d666faa8af14d4414fad91e7ec4a8c9793df83ef8a3cc8ec1ca913563743a7`. The input manifest has SHA-256 `29dcf990de024e3eb2a139b1775f64df493b024e82efbe1359b9e9fa5fb78c41`.

## Question and comparisons

Could one global delay curve be an unduly weak baseline for the apparent gain on left-minus-right **hand** signals? Use this endpoint alone for this follow-up. Keep the original input and outcome units, within-run centring, exclusion mask and folds withholding the test person and the exact test schedule. Fit each comparison exclusively on retained training frames. Do not use any held-out predictions to choose a parameter. Keep an unpenalised intercept in each fit.

1. Repeat the original single curve and the twelve-lag five-cue ridge regression (penalty 10). The latter is the reference for all paired differences. A positive value means the comparator has greater RMSE than this reference.
2. Use five cues with a more flexible response basis. Let h(t) be the original difference of gamma densities, zero for negative time. Sample at 0, 2.2, …, 33 s. For each shift and dilation independently normalise the discrete response to sum one. Form three columns per cue by convolution with the original h(t), the difference between h(t − 0.1) and h(t + 0.1), and the difference between h(t/1.1) and h(t/0.9). Fit all 15 slopes by least squares. This tests local changes in delay and width. Do not call it an exact SPM basis. **Primary follow-up** is the within-person error difference of this flexible basis versus the original ridge filter.
3. Fit the same flexible basis and the single curve with the instruction interval removed (start 2.2 s later, original offset). This is scheduled movement timing. No measurement of movement execution is available.
4. Test a smaller symmetric model with one input per frame, +1 for the left hand cue, −1 for the right and zero otherwise. Use the original times, twelve taps and ridge penalty 10. Separate biological conclusions about hemispheric symmetry would require more data.

## Checks and reporting

Repeat the complete fitting and scoring separately after requiring at least half and at least three quarters of **each** of the four IBC masks in each retained scan. Report available subjects, runs, schedules, folds and frames. If a run would have fewer than two distinct other training participants, flag the analysis as unscorable. As a separate check on all 199 scans, drop movement regressors while retaining the cosine terms and exclusion mask. Include the primary contrast, gains against every comparator, positive, negative and tied counts and descriptive quartiles by participant. No selection of a winning model from the checks. Do not interpret repeated measurements, overlapping fits or secondary findings as independent replications.
