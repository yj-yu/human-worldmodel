# Can a good glucose prediction hide an inaccurate appearance rate?

This exploratory comparison follows [our earlier evaluation](GLUCOSE_FLUX.md) on the same 12 participants. We have seen that study’s glucose and tracer summaries and the fixed solver’s errors. We have inspected the Stanford fields, baseline range in aggregate, participant overlap within that release, completeness and agreement at 120 min with its clinical table. We have also read the second Bath publication, including its reported outcomes and the archive guide, and inspected the top of its data sheet. The new model below has yet to be fitted or scored. This is a versioned project plan without an external registry.

## Scope and sources

* Train and cross-validate on [Edinburgh et al.](https://doi.org/10.1152/ajpendo.00163.2018), [University of Bath release 608](https://doi.org/10.15125/bath-00608), CC BY 4.0. Reuse `glucose_flux.load` and `observations`, the original SHA-256 checks, all people and all three visits. The target rate is the tracer-derived appearance of the test drink, in g/min. This rate is estimated from measurements including plasma glucose, so it is an additional constraint with shared measurement error. It cannot serve as error-free ground truth. Use change from plasma glucose measured at drink onset, mg/dL. Predict the twelve 10-minute endpoints from +10 through +120 min. No post-drink observation enters a test prediction.
* Leave out each person with all their visits from every fitted quantity. Participants contribute equally. Use one rounded profile throughout (76 kg, 180 cm, 23 y, fitness 53, fasting 90 mg/dL). As in the earlier analysis, simulate 65 g carbohydrate over ten minutes at −180 min for the breakfast (11 g fat, 19 g protein, GI 0.69), 160 W for the hour ending at 0 for cycling and 75 g glucose over five minutes from 0. The two alternative prehistories omit cycling or breakfast. Use 08:00 at −180. The existing model uses a 2.5 kcal/min drink. No measured insulin, person labels, visit names or observed changes are predictors for the state model.
* Test the full-data fits on a **fourth history** without prior breakfast or exercise. Use Hall et al. (2018), [S5 Data](https://doi.org/10.1371/journal.pbio.2005143.s014) and [S8 Data](https://doi.org/10.1371/journal.pbio.2005143.s017), CC BY 4.0. Earlier meal work used [S6](https://doi.org/10.1371/journal.pbio.2005143.s015) from this study. Those models and examples are excluded here. Require inclusion in the 57-person clinical table. Restrict S8 to the OGTT rows, one complete visit with samples at 0, 30, 120 min (51 people). Use the same-visit 0-minute measurement, as fasting fields elsewhere in the release can differ. Also give endpoint results using the 54 matched records with both 0 and 120 available. Use the common profile for everyone. Source methods describe 75 g glucose after overnight fasting and do not establish equivalence to arterialized sampling. Neither appearance rates nor a time series between the two endpoints is available for evaluation.
* As a separate check of concentration after **rest versus cycling** use only the group means in [Edinburgh et al. 2017, Table 1](https://doi.org/10.1017/S0007114517001362). In ten men after a fast, compare the 120-minus-0 response after each condition to arterialized (6.50 − 5.43 and 6.23 − 4.88) and venous (5.84 − 5.24 and 5.85 − 4.95) glucose in mmol/L, multiplied by 18.0182. Use the same nominal 160 W as above for prescribed half-maximal power. One participant reduced the load in the second half. The archive describes carrying forward the last sample in one trial. No individual rows from that archive enter any calculation. This is another study at the same site, with unknown overlap. Do not pool it with any participant analysis.
* Do not use any external score, target arm, OGTT endpoint or tracer rate to tune the model, change training length or pick a preferred initialization for a fold. Attach no clinical application.

## Candidate state model

Use two summaries of recent actions. Start both at zero and update once per minute through the last minute before the test drink. Let `b' = exp(−1/180) b + prior available carbohydrate grams / 25` and `e' = exp(−1/60) e + cycling watts / 6000`. They are decayed exposure summaries. Neither is a measured organ state. Freeze `d = (1,b,e)` at the start of the test drink. Use `(1)` alone for pooled fits. The dataset cannot identify breakfast-by-exercise interactions or responses to changes in timing or dose. No later action enters the evaluation.

The following discrete state advances once per minute. Quantities on the right are at the current time. All states start at zero. For each of three parallel channels use four serial pools. Set `p` to 4 divided by 25, 72 or 130 minutes. For an intake `u` grams in the next minute and channel weight `w`,

```text
x1' = (1 − p) x1 + w u
xj' = (1 − p) xj + p x(j−1)       for j = 2, 3, 4
r   = a sum_channels p x4         systemic appearance in g/min
g'  = g + 1000 r / (76 V) − k g − h z
z'  = z + (g − z)/25
```

At sample minute t compare the current state `g` (mg/dL above the onset value) and the outflow rate `r` at that time. Integrate cumulative grams over the preceding intervals. Require input = mass still in transit + cumulative appearance + cumulative unassigned output `(1−a) sum p x4` to roundoff. The last two concentration terms describe net relaxation and delayed feedback. They can absorb errors in endogenous production, peripheral use and the assumed initial state. We do not infer insulin or a specific organ's role.

Let `w = softmax(d·θ₁, 0, d·θ₂)` and `k = .030 exp(d·θ₃)`, `h = .018 exp(d·θ₄)`. Let `a = sigmoid(log(4) + v)` and `V = 1.88 exp(q)` in dL/kg. Set box bounds ±4 for weight coefficients and v, ±1 for rate intercepts, ±0.55 for rate slopes and ±log(2) for q. These are engineering choices. We have no evidence of physiological identifiability. The common denominator permits an exact scale test.

For each active loss use mean squared residuals normalized by 0.20 g/min for appearance or 25 mg/dL for glucose, with all times, people and visits equally weighted. Sum active losses. Add `.002` times the squared intercepts, v and q, and `.02` times the squared history slopes. Use SciPy bounded least squares, zero initial coordinates, three-point or analytic Jacobian, default trust-region reflective solver, tolerance 1e−9 and at most 800 function evaluations. Fitting means by condition/time gives the same minimizer because training is balanced. Verify convergence. No multi-start selection on holdouts.

## Comparisons and reporting

For both pooled and exposure-dependent versions fit three models.

1. **Glucose only** fits θ₁…θ₄ and q with v fixed to zero. As a structural check also show that scaling a and V together by 0.75 gives the same entire glucose curve and 25% less appearance, to floating point precision. This is a diagnostic transformation without a new fit.
2. **Rate first** fits θ₁, θ₂, v to appearance. Freeze those parameters and fit θ₃, θ₄, q to glucose. Thus fitting concentration cannot move the estimated rate.
3. **Joint** uses both losses and all parameters in the same optimization.

Compare with (i) the [unchanged simulator](../../src/human_worldmodel/studio3d/assets/hwm_dynamics.js) at revision `aa80cf4`, (ii) the training-only sample mean at each time across all visits and (iii) the corresponding mean per arm. A zero change in glucose is an additional baseline. At external times without a matching visit use only the global mean, fixed simulator and learned models. Do not estimate absolute concentration using an unobserved baseline.

**Primary contrast.** Compare the history-dependent joint fit with the history-dependent glucose-only fit in the Bath crossover for both outcomes. Report mean absolute error and joint minus glucose-only error. Average over sample times, visits, then participants. Report how many people improve and the 95% percentile interval from 10,000 intact-person bootstrap samples (NumPy default_rng, seed 26081). These intervals condition on the fitted folds and omit selection and retraining uncertainty. Call a tradeoff favorable within this study only if mean rate MAE decreases by at least 0.01 g/min and mean glucose MAE rises by no more than 2 mg/dL. These are descriptive thresholds for this project. Do not equate a point-estimate criterion with a clinical margin or statistical noninferiority.

**Secondary.**

* Repeat for the rate-first model and report pooled ablations. Compare drink-derived cumulative grams at minute 120 with both mass summaries (HV and trapezoidal integration, separately). Compare OOF mean peak times on the measured grid. Report signed errors, including poor fits.
* Evaluate the difference between the breakfast-exercise and breakfast-rest responses and between the breakfast-exercise and fasted-exercise responses at each time. Compare absolute errors with a zero contrast and a training-only arm-mean contrast. Use within-person subtraction before scoring. A shared curve predicts no difference, which may be hard to beat for individuals even if the group result changes.
* For Stanford report change MAE and bias by time and mean over both endpoints, with an intact-person interval for the joint versus glucose-only difference. Compare the same two predictions at 120 minutes in the expanded set. The additional Bath comparison reports signed concentration errors at 120 minutes and the exercise difference, keeping sampling methods separate.
* Validate saved fits in an independent browser implementation using every withheld prediction at each minute and report numerical agreement. Keep the default simulator unchanged. If included in the viewer, show a separate research comparison without treating a 75 g glucose drink as a surrogate for a mixed meal, renal excretion, or a personal health prediction.

## Source checksums

The 608 archive hashes are already in `glucose_flux.py`. For S5, expect a SQLite file with SHA-256 `fa1a43cc870bc4bc98f6af47b5e59e1168d77ec9664a3187cad2b9e623911ad6`. For S8, expect a tab-separated file with SHA-256 `082470c6d9c3a7add37169b85dd1fbed34a4bdedd0e314d0780d8661a63df168`. Distribute only aggregate statistics and the population fits. Keep identifiers, individual measurements and fold predictions out of the repository and browser.
