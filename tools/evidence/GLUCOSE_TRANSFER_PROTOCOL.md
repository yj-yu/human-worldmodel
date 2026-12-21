# Which parts of an oral glucose model should a reading update?

[Earlier results](GLUCOSE_UPDATE.md) · [Training protocol](GLUCOSE_UPDATE_PROTOCOL.md) · [State equations](TRANSIT_PROTOCOL.md) · [Action-conditioned model](../../docs/17-action-world-model.md)

## Status

Exploratory follow-up, written before evaluating these comparisons. We chose the question after seeing the [first update experiment](GLUCOSE_UPDATE.md). In that experiment the correct person's 30-minute reading reduced average glucose error versus another person's reading and increased rate error. We have inspected all three conditions and both cohorts. A training mean and a regularized linear correction are known strong references. This project record is not an external preregistration.

**Question one.** Can we change a glucose forecast in response to a glucose reading while leaving the estimated mass of oral glucose reaching circulation intact? Quantify what happens to glucose error, the rate error we avoid or incur, and why the original update moves those errors differently.

**Question two.** A world model must distinguish two histories for the same person. If we know a glucose response under a third history, does that help us predict the difference between the other two? This is a test of transfer across visits. We do not assume that visit-specific weights represent persistent individual physiology.

## Data, fits and inputs

Use the code and hashes from revision [ea89313](https://github.com/yj-yu/human-worldmodel/tree/ea89313a23112fc22c7b903ebb2e6ffce4344998/tools/evidence). Reuse `glucose_update_study.prepare` to read the [two study sources](TRANSIT.md#reproduction-and-credits), fit each of the 12 folds and the full population. Hold out **all** visits of one participant per fold. Use the original 12 joint hypotheses, a fixed 75 g drink, the original decayed history of carbohydrate and cycling and the discrepancy scale 15 mg/dL. Do not refit to the new objectives. The only individual information provided to a model is the declared reference glucose change from that visit's time zero. No individual tracer observation enters an update.

- Bath. Twelve men, three conditions each. BR is breakfast and rest, FE is fasting and exercise, BE is breakfast and exercise. Use the trial identifiers checked in `glucose_flux.load`. Keep the two outcomes separate, plasma glucose change from the start in mg/dL and tracer-derived rate of drink glucose appearance in g/min. The time grid is 10 through 120 minutes, step 10.
- Stanford. Use the same 51 complete records, fasted rest assumption, all Bath participants in training, glucose at 30 minutes as input and the 120-minute glucose change as the only target. The two sites, histories and measurements differ. We have no second site's appearance rates or repeated visits.

## Crossed hypotheses

For training fit vectors `θ₁ … θₙ` with `n = 12` and zero-based indexing, let `Aᵢ` contain positions 0–5 and 12 (transit weights, appearing fraction). Let `Bⱼ` contain 6–11 and 13 (immediate and delayed feedback, effective volume). Evaluate the ordinary model at all 144 combinations `(Aᵢ,Bⱼ)` from the same training fit. In every pair the rate, cumulative mass, in-transit and unassigned mass depend only on the row. The predicted concentration depends on both. Functional dependence of concentration on input mass is retained. This recombination is a deliberate modeling assumption. Pairs may include response combinations absent from the training data. Rows and columns are aggregate parameter vectors, never records from individual people.

The main comparison uses the uniform product prior `pᵢⱼ = 1/n²`. It preserves each marginal distribution and can change the mean glucose prediction from the original diagonal prior. Keep a separate **no-reading forecast for each prior**. Sensitivity analysis mixes the original pairs back in, `pᵢⱼ = 0.5/n² + 0.5 · 1[i=j]/n`. Also include the original paired model unchanged. Use no data-dependent mixing.

For observed glucose changes `yₛ` and model predictions `Gᵢⱼ(s)` define `log Lᵢⱼ = −Σₛ (yₛ − Gᵢⱼ(s))² / (2 · 15²)`. Recompute these from the complete observed prefix for each issuance with stable normalization.

| Update | Weights |
|---|---|
| None | `pᵢⱼ` |
| Both | Normalize `pᵢⱼ Lᵢⱼ` across all pairs |
| Response only | Normalize `pᵢⱼ Lᵢⱼ` within each row, then multiply by that row's prior mass |
| Transit only | Normalize `pᵢⱼ Lᵢⱼ` within each column, then multiply by that column's prior mass |

The last two are restrictions on the feedback from observations. They do not give the unrestricted posterior. The response-only rule fixes the marginal weight on each transit path exactly. With the original diagonal prior either restriction would leave every weight unchanged. Compare to a second baseline that takes the **previous experiment's updated glucose** together with its unchanged prior rate as separate outputs. This pair of outputs need not have a common distribution over the states. Report it as a reference, never as a single mechanistic forecast.

## Within a visit

1. Observe 30 minutes and forecast the nine times from 40 to 120. Primary comparison is **response only minus both**, with the product prior. Measure mean absolute errors for both targets and paired differences. Compare to the corresponding no-reading forecast. A physiological improvement cannot be claimed on the basis of a constant rate prediction. The question concerns which error is traded for which. Compare both errors to the earlier diagonal update, the training condition mean and the previously specified linear predictor.
2. Use 30 and 60 and forecast 70–120. Also score the 30-only forecasts over 70–120. Report the same comparisons with identical windows. Separately assess the Stanford endpoint using 30 minutes only.
3. Diagnose the first experiment's sensitivity to a glucose change. For a scalar output `X`, the derivative of its updated mean under the original likelihood with respect to a reading `y` is `Cov_w(X,G(30)) / 15²`. For the two restricted rules average the corresponding conditional covariances with the fixed marginal weights. Evaluate all gains at the fold's history-specific training mean at 30 minutes. Compare with the original linear reference slope from the training covariance. Report curves of mean sensitivity by future time for both targets and the fraction of condition-by-fold-by-time predictions with opposite signs. Verify derivatives against a centered finite difference with 0.001 mg/dL steps. Local gains are properties of predictions, not causal effects.
4. Assess error changes on the first update at 40–120 by comparing signed prediction revisions `d = new − old` to signed prior errors `e = old − truth`. Report the paired **mean squared error** change as `mean(d²) + 2 mean(e d)`. A useful correction must be directed against the error and large enough to matter without overshooting. This decomposition is descriptive and independent of the MAE decision.

## A third history as reference

This analysis deliberately rotates the roles of the visits. Do not assign a calendar order to the trials. For each held-out person the model receives the **30- and 60-minute** changes from one reference visit. It gets no outcome from either target visit. Score all 12 times for the two other histories and their difference. Each person contributes all three rotations.

| Known reference | Target difference | Interpretation |
|---|---|---|
| FE | BE − BR | Exercise, same breakfast |
| BR | BE − FE | Breakfast, both exercise |
| BE | FE − BR | Both factors differ, secondary |

Apply weights computed from the reference history to both target histories, keeping the parameter vectors and weights the same between targets. Do not use future observations from either. Include no-reading, original diagonal, product and mixed prior comparisons. This reuse is an explicit hypothesis of stability across visits. A different-day forecast is not the same as two outcomes measured simultaneously from a common state.

References include the two training condition means and their difference, zero predicted difference, and a **learned transfer** predictor. For this last comparator predict each target vector `Y` from the two reference changes `X`, using training people only, centered separately for each reference and target history. Use `mean(Y) + (x − mean(X)) (Cxx + 15² I)⁻¹ Cxy`, sample covariances with divisor `n_train − 1`. Subtract the two target predictions to predict a difference. Also try the simpler same increment at both targets, the average of the two deviations of the person's reference glucose from its training mean added to each glucose forecast. Keep its rate at the training mean. The increment cancels exactly when taking the difference. This control helps distinguish a better level from a better action contrast.

Report the mean of the two single-factor contrast errors as the central transfer outcome. Show each contrast separately, raw levels in the two target visits, and the third contrast separately. Record how much predicted contrasts actually change on average when given the reference. Compare all to the history mean. An observation helps action prediction here only if the contrast MAE falls. Improvement on the two absolute levels alone does not qualify. Use the two glucose changes from **each other person** in the respective reference condition as a mismatch check. Keep folds fixed. Average absolute errors before averaging the 11 alternatives. This diagnostic includes training participants as donors.

## Reporting and checks

For absolute errors and signed biases average times within visit or contrast, then visits or rotations, then people. All paired differences use intact-person resampling 10,000 times, seed 26109, predictions fixed, percentile limits 2.5 and 97.5. Report people improved and both errors regardless of sign. Tiny differences below 10⁻¹⁰ in the reported unit count as ties. Intervals omit training variation and method selection. Multiple evaluations on 12 participants are exploratory. Pre-existing measurement correlations, unknown persistence, the small number of histories and uncertainty in the tracer estimates limit interpretation.

Check that no withheld target enters training or the weights, estimates are finite, no posterior weight is negative, mass is conserved through each fixed forecast, the response-only marginal rate is unchanged at every minute, and the diagonal forecasts agree with the previous results. Verify a second implementation on the complete study predictions. Publish aggregates, methods, checks and limitations. Never ship source rows, individual visit weights or held-person predictions. The whole-body solver, urinary calculations and mixed meal estimates remain unchanged.
