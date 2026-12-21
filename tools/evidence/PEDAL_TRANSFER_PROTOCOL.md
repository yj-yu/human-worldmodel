# Can a rider's observed curve travel to an unseen setting?

This follow-up specification records the comparison **after** we studied the same 492 participant–condition means in [Pedal](PEDAL.md), where transfer from 80 rpm / 210 W was promising. We have seen the summary results for that reference and the population model. The comparison below has no external registry or untouched cohort. It tests performance inside a shared measurement protocol. The question is whether a learned **person-specific response to changes in the controls** improves on carrying a person's residual unchanged. The new model has not yet been fitted or scored.

## Held-out task

Use the exact OSF release, SHA-256, selection of the sagittal component, unshifted phase, harmonics and incomplete cases from [the initial specification](PEDAL_PROTOCOL.md). The controls are assigned power and cadence. Each curve is the laboratory's within-condition average. Acquisition order and real-time observation quality are unavailable. For each test target exclude its rider and its setting across **all** riders from every population estimate, including all covariances. No reference recorded from that rider enters population fitting.

* **One reference, primary.** For each of 492 held-out targets, condition on each other available setting from that person in turn. Never use the outcome at the test setting. All directed changes count, with no minimum separation in power or cadence.
* **Two references, secondary.** Use every unordered pair of other available settings for the same target. Keep the target and person exclusions identical. No test target can also be a reference. Use both observed curves for conditioning.
* **Scope.** This simulates having a completed measurement before prediction. The release does not establish such an ordering or test real-time adaptation. The outcome is a calculated external moment in N·m. Comparisons concern conditional prediction and cannot identify the effects of an intervention.

## Model to fit

Let `x` be the three-component row from the earlier proposed model (constant, centered/scaled nominal torque, centered squared cadence). Let `y` be the row of 13 Fourier coefficients of a 360-point observation. Retain the constant and divide all nonconstant coefficients by √2 so that squared Euclidean distances equal the phase-mean squared distances between retained curves. At reconstruction multiply these entries by √2. Use fixed degrees of freedom throughout. All regularization choices below are engineering priors, kept independent of the new scores.

1. Fit the same weighted population mean `x B`, giving equal total weight to each remaining rider. Write each training person's centered outcomes as `E = Y − X B`.
2. Fit each training person's deviations `U = (XᵀX + diag(0,1,1))⁻¹ Xᵀ E`. The two slopes are shrunk toward zero. Stack the three rows of `U` to form a 39-component column. Compute the sample covariance across people, denoted `C`. Apply `shrink(A) = 0.8 A + 0.2 diag(diag(A)) + 0.0001 I`. The random coefficient vector has prior mean zero and covariance `shrink(C)`. We do not correct for noise in the estimated coefficients.
3. Independently obtain each training person's **unpenalized** residuals after fitting `X` to `Y`. Compute their residual cross-products divided by residual degrees of freedom, skipping this covariance step for people with zero residual degrees of freedom. Average the covariance matrices equally over the remaining people and apply the same shrinkage to obtain `R`. This models unexplained curve variation across settings. It is an approximation to the covariance at a new setting, with no repeated trials available to separate measurement noise from model error.
4. For a setting `s` define `H(s) = x(s) ⊗ I₁₃`. Start at latent mean `m = 0` and covariance `V = shrink(C)`. With an observed reference, update by Gaussian conditioning on its Fourier coefficients. Assume independent residuals across settings.

```text
e = yᵀ − (x B)ᵀ − H m
K = V Hᵀ (H V Hᵀ + R)⁻¹
m ← m + K e
V ← V − K H V
```

At a new setting predict `(x B)ᵀ + H m`, reconstructing all 360 original phases. Never refit on the target. The prior is learned across riders and the new state can be updated with measurements. It has no model of time between curves, recovery or long-term adaptation. Do not display posterior covariance as calibrated uncertainty.

## Comparisons

* **Population** uses the shared `B` alone.
* **Copy** uses the mean smoothed reference waveform, ignoring controls.
* **Carry**, the primary comparator, adds the mean observed residual across references to the population prediction. It is the successful method of the earlier center-setting experiment.
* **Fixed shape** retains only the leading 13 × 13 block of the prior covariance (rider-specific intercept), with all slope rows and columns zero. Use the same conditioning and residual model. This ablation tests the value of person-specific dependence on the controls.
* **Adaptive** uses the full 39-dimensional update.

Report MAE against the **unsmoothed** outcome, averaging phase, then reference choices per target, then targets per rider, then riders. Primary contrast is adaptive minus carry using one reference. Negative favors adaptive. For paired percentile limits average the rider differences over 10,000 whole-rider resamples with replacement, NumPy default_rng seed 17062, percentiles 2.5 and 97.5, keeping all fits fixed. Count improved people, report every model and report results by target setting. Also repeat the one-reference comparison using only the original center reference to check agreement with the prior analysis. All secondary results are descriptive. These repeated forecasts share training data and outcomes. Counts of changes are **not** independent sample sizes.

Keep worse results and numerical failures visible. If a browser export is built, fit it separately on the entire release. Verify software parity against the analysis implementation using the same omitted inputs. Personal observations must remain local. Publish only population parameters and aggregate checks. No individual load or exercise guidance can be inferred from this study.
