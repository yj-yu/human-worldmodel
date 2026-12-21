# Does a new glucose reading improve forecasts of hidden appearance?

[Earlier fits](TRANSIT.md) · [External mass checks](COLLECTION.md) · [Training plan](../../docs/17-action-world-model.md)

## Status and question

Exploratory project protocol before fitting or scoring this update. We have seen the source outcomes, point forecasts, cohort differences and cross-study discrepancies in the links above. We know that the history-specific training mean was a strong reference. All reused data, including the separate Stanford cohort, count as development evidence. There is no external preregistration. No changes to the default whole-body solver or to glucose transport in the simulator.

A 75 g drink has known size and timing. The model receives one **new plasma glucose measurement at 30 minutes** in addition to the starting value. Does it improve the subsequent forecast of both the plasma response and the rate at which glucose from the drink appears in circulation? We will also ask whether pairing the observation with the right person matters, whether a second measurement at 60 minutes helps, and whether a simple regression matches the mechanistic update.

The drinking history enters the dynamics, the measurement updates the relative weights of evolving hypotheses, and the next time step moves each state forward. Hidden rates have never been observed for the person being tested. Success on glucose alone will not count as success on both outcomes.

## Context

This builds on established ideas. A focused Europe PMC search on 2026-12-21 used terms including data assimilation, state estimation, glucose appearance, oral glucose, mixed effects and early OGTT prediction. It was not a systematic review. We did not reproduce the following methods.

* [Albers et al.](https://doi.org/10.1371/journal.pcbi.1005232) update glucose predictions with new measurements using a dual unscented Kalman filter. Their five participants each contributed multiple meals. The [correction](https://doi.org/10.1371/journal.pcbi.1009325) supplies PDF versions of appendices. [Møller et al.](https://doi.org/10.1007/s10928-009-9145-5) used stochastic oral-test modeling and an extended Kalman filter to study insulin secretion indices (abstract reviewed).
* [Eichenlaub et al.](https://doi.org/10.1177/19322968211026978) use glucose alone and compare inferred responses with an oral minimal model. [Faggionato et al.](https://doi.org/10.1109/tbme.2023.3324206) use continuous glucose and insulin pump data, with another model based on plasma sampling as reference. [Al-Matouq et al.](https://doi.org/10.1109/tcbb.2019.2905198) reconstruct fluxes with a sparse representation and additional information (abstract reviewed). Reconstruction with information across a meal and prediction before the next observation have different information sets.
* [Haidar et al.](https://doi.org/10.1016/j.cmpb.2012.01.010) use hierarchical Bayesian smoothing of glucose fluxes (abstract reviewed). In a [different study](https://doi.org/10.1152/ajpendo.00581.2011) the authors compare tracer estimates with a known intravenous input. There is uncertainty even in the tracer-derived targets. [Faggionato et al.](https://doi.org/10.1016/j.cmpb.2026.109703) report mixed-effects models of tracer-derived meal appearance to construct priors for digital twins (online 2026-10-30, issue 2027, abstract reviewed). We use no parameters from that study.

Our limited contribution is an evaluation pairing **future** concentration with **future** tracer-derived rate, using the same observation times and subjects across updates and keeping each candidate trajectory conservative. The approach below is a finite approximation with engineered scales. No optimality, identifiability, clinical or novelty claim.

## Data and chronology

Use the [same checked inputs and transformations](TRANSIT_PROTOCOL.md#scope-and-sources) through `glucose_transit_study.measurements` and `concentrations`. Pin the code to `bbbd832951456e8edc1eaac84db791b9c3aa7211`.

1. [Bath 608](https://doi.org/10.15125/bath-00608) has 12 participants with three visits each. Train 12 times, withholding a person's **entire** set of visits from all fitted quantities, including variability and regression estimates. For each visit, reset independently and provide only the rounded prehistory and 75 g signal already specified. The input at minute 30 is the plasma change since drink onset, in mg/dL. Evaluate the change and tracer-derived appearance (g/min) at minutes 40 through 120 on the ten-minute grid. Ignore the 10- and 20-minute measurements and all tracer data at inference.
2. For a second update use only minutes 30 and 60. Compare with just minute 30 on the **same** later grid of minutes 70 through 120.
3. Train on all 12 and apply without retuning to the fasted-rest history in the 51 complete Stanford records from [S5](https://doi.org/10.1371/journal.pbio.2005143.s014) and [S8](https://doi.org/10.1371/journal.pbio.2005143.s017). Give the 30-minute change and score only the 120-minute change. Never infer a tracer or urine target for this group. Neither participant equivalence nor equivalence of glucose sampling methods is assumed.

## Learned finite distribution

Reuse the history-dependent [joint fit](glucose_transit_model.py), including its objective, three transit channels, one-minute update and effective concentration response. After learning this population center in each training set, estimate **visit** offsets for the two weight intercepts, two log feedback intercepts, available-fraction logit and log volume. For each training visit minimize

```text
mean_t [((rate(t) − observed rate(t)) / 0.20)²
      + ((change(t) − observed change(t)) / 25)²] + 0.04 zᵀz
offset = (1.2, 1.2, 0.35, 0.35, 0.7, 0.25) ⊙ z,    −2 ≤ zⱼ ≤ 2
```

Fit on the same 12 post-dose times as the center. Use SciPy bounded least squares, analytic derivatives, zeros to start, tolerances 1e−9 and at most 800 evaluations. Convergence is required. Offsets can move effective parameters beyond the population fit box. They combine measurement variability, between-person and within-person variation, and lack of fit. No component has a diagnostic meaning.

For `d = 6` coordinates compute the training mean `m` and sample covariance `C` of the fitted standardized offsets across all 33 or 36 training visits with divisor `n − 1`. Use the symmetric positive semidefinite square root. Use `2d` points `m ± √d C^(1/2)[:, j]`, clipped coordinatewise to [−2, 2]. Convert each to a full model by adding the offset to the population center. Each gets equal prior weight. The points summarize moments and correspond to no selected participant. Clipping and the nonlinear map change the resulting moments. Repeat the procedure using only plasma change during all training, with the appearing fraction fixed at 0.8 and the corresponding offset omitted (`d = 5`).

Each model carries its own 12 pools, plasma change, delayed response, cumulative consumption, appearance and unassigned mass. When a reading arrives at time `s`, multiply weight `wⱼ` by `exp(−(reading − predicted changeⱼ(s))²/(2σ²))` and normalize stably. Use `σ = 15` mg/dL. Show sensitivities at 7.5 and 30 without choosing a winner. This is an assumed discrepancy scale. Shared baseline error and serial dependence violate the simple independent-noise model. Use the weighted mean at the forecast origin for all later predictions until the next measurement. No resampling or hidden state reset. Previously issued values must remain available. A new estimate of already absorbed mass can jump because the weights have changed. The conservation test applies within each forecast, including at the origin.

## Comparators and reporting

* Compare the updated joint ensemble to its own uniform prior, the original joint point fit, the updated glucose-only ensemble, the training mean at each visit type and time, and a regularized linear predictor. For glucose also report carrying the latest observed change forward. For Stanford use the overall training mean since there is no matching visit. Also try the additive extrapolation `BR + FE − BE` as a secondary reference.
* For the linear predictor center all training outcomes by visit type and time, then stack residuals across visits and people into one covariance matrix with divisor `n − 3`. For observation indices `O`, target `y` and corresponding mean vector `μ` predict `μ_y + C_yO (C_OO + 15² I)⁻¹ (reading_O − μ_O)`. Use the corresponding mean or extrapolation for the external comparison. This output benchmark has no positivity or conservation constraint. Report the number of negative predicted appearance rates. Never use it as an organ trajectory.
* **Primary.** Report change in mean absolute error (updated joint minus uniform joint) for both targets after the 30-minute reading. Average errors across future times, then visits, then people. Also report bias, per-time errors, people improved, and paired 95% percentile intervals from 10,000 bootstrap draws of intact people, seed 26109. Keep forecasts fixed during resampling. These intervals omit retraining, overlapping folds and all selection uncertainty. Call the update promising on this task only if it improves both mean errors versus its own prior and the visit mean. Any superiority over linear updating requires a separate comparison. No clinical thresholds or hypothesis tests.
* **Secondary.** For each held-out visit use each *other* participant's 30-minute glucose change in the same condition, keeping the evaluated person's fitted fold and outcomes fixed. Average absolute errors over all 11 replacements. These deliberately mismatched inputs include training participants. Use this as a sensitivity check for the specificity of the measurement, never as deployment performance. Repeat with the other 50 participants for Stanford. Report the second update, discrepancy sensitivity and external glucose errors separately.
* Check mass balance, monotone cumulative appearance per fixed forecast, no access to future inputs, and agreement with independent browser code. Do not export individual predictions, offsets, visit records or identifiers. Only population-level models and aggregate scores may enter the browser. Keep new inputs and all calculations local. No treatment or dosing predictions.
