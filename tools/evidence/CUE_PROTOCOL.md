# Can a movement cue help when a plan can change?

[Previous findings](ACTIVITY.md) · [Spain and Italy](ACTIVITY_PROTOCOL.md) · [Two watch periods](FITBIT_PROTOCOL.md)

**Exploratory extension.** We have seen all earlier outcomes, including the large gap at high step counts. The current Brno model was trained on dense paired signals. Its missing glucose input at other sites, its symmetric intervals, or both could explain poor performance. We will train directly on watch history and estimate lower and upper quantiles separately. We will also ask how much advance information about a high-step endpoint would have helped. These are new comparisons on reused data. They cannot confirm a prospective effect. We fix this specification before training the new models.

## Data and comparisons

Reuse all eligibility checks, grouping, timing and source digests as in [the earlier analysis](ACTIVITY.md#what-entered-the-estimates). All periods have three complete endpoints. The primary label here is 300 or more recorded steps in the final five minutes of the 60-minute horizon. Always evaluate the 30 and 120 minute horizons separately. No other step threshold will be searched. Never give the model an actual future pulse or step trajectory.

1. Fit in **HUPA-UCM**. Use the same five development folds with the next group for calibration (15 people to fit, five to calibrate, five to score). Fit again on all 25 people to transfer. Never merge any of the Spanish, Italian or survey records.
2. Evaluate the full fit in the **April–May survey**, its earlier overlapping period and **MMASH**. Use other IDs at each site to adjust intervals, excluding the scored ID completely. Do not choose models by performance. Report unadjusted predictions too. The sample sizes, shared IDs and earlier knowledge of these data limit interpretation.
3. Compare two input sets. Both have local clock sine and cosine per history bin, observed pulse centered at 75 and divided by 15 or zero if missing, and a pulse presence flag. The second adds the average recorded step rate per second capped at 4 (zero if missing) and a step presence flag. The input is strictly 24 bins long. No CGM, diary, future actions or person ID. The last observed pulse is guaranteed present.
4. The key diagnostic is the **high-step minus overall 60-minute coverage gap** for the new pulse-plus-steps model after local calibration, with the same group matching as before. Check both with and without past steps and compare against the previous history-scale intervals. This changes training data, inputs, prediction target and model. It cannot isolate a missing-glucose effect. A persistent gap would show that the old input mismatch is not necessary for it to occur.

## Model and loss

Use one GRU layer of 32 units, zero initial hidden state, followed by a linear layer on the final state. Give each horizon separate outputs for a probability of high steps and three sets of pulse quantiles. The three sets estimate the unconditional future given history, the future given a low-step label, and the future given a high-step label. Each consists of the 5th, 50th and 95th percentiles. The predicted median is a residual from the last standardized pulse. Subtract and add separate softplus distances to keep quantiles ordered. The direct predictions use only history. The auxiliary conditional heads can be selected **only** in explicitly hypothetical or retrospective analyses.

* Average the three [quantile losses](https://doi.org/10.2307/1913643) for each of the direct and label-selected branches. Average those two losses, add 0.1 × binary cross entropy for the high step event, then average across horizons and windows. No upweighting of events. Never select the best epoch or variant.
* Each epoch samples the same number of windows as in the training set, with replacement and equal person probabilities. Train 16 epochs per seed with CPU PyTorch, deterministic algorithms, one thread, seeds 1701 and 2903, batch 512, AdamW learning rate 0.003, weight decay 0.001, gradient norm capped at 1. Average the two forecasts in their natural units, including the probabilities. Keep all coefficients, inputs and per-group errors in private scratch space. Publish aggregate diagnostics and digests only.
* Use the signed score max(lower − target, target − upper) as in [Romano, Patterson and Candès](https://doi.org/10.48550/arXiv.1905.03222). Subtract its weighted empirical 90th percentile from the lower end and add it to the upper end. Limit shrinkage so the estimated median stays inside. Use equal group weights and inverted empirical CDF. Repeated, overlapping data and this weighting differ from the exchangeable split-conformal construction. We make no finite-sample coverage claim.
* Calibrate the direct branch across all observations. Calibrate each conditional branch on calibration times with that label, reverting to the direct correction if there are fewer than four groups or 30 usable times. Count fallback origins. Report an oracle choosing between both conditional branches by the actual target step label. This is distinct from a plan.

## What happens when a movement cue is wrong?

For the pulse-plus-steps model only, suppose the person supplies a positive cue about the **target bin**. A cue selects the adjusted high-step branch. Without it use the adjusted direct branch, since silence supplies no explicit low-step label. Keep all branches and calibration fits fixed. The earlier oracle, in contrast, always knows which of two labels occurred.

Let `Y` be the high-step indicator, `s = P(cue | Y = 1)` and `f = P(cue | Y = 0)`. Assume the cue is otherwise independent of errors given this label, with the same rates for all groups. Define `D` as the interval score for the high-step branch minus the direct score. Let `A = mean(Y × D)` and `B = mean((1 − Y) × D)`, averaging first within an ID and then equally over IDs. The expected change in score under this assumed rule is

```text
Δ(s, f) = s × A + f × B
```

This is an exact two-state expectation under an imposed assignment mechanism. The cue may correlate with errors in practice, even given the binary label. Actual plans, user compliance, walking speed and actions between origin and target are unavailable. Do not estimate actual intention accuracy, a biological response to walking or the effect of advice.

* Compute A and B across all groups and report the fraction of high-step windows with the same averaging. If A is negative and B positive, show the value of f at which the expected change is zero at s = 0.8. Flag values outside [0,1], flat or reversed trade-offs. Repeat with one group omitted from the mean at a time, keeping its original calibration contribution fixed. Suppress the cue calculation when fewer than five groups have at least five high-step endpoints. Retain the original minimum for calibration separately.
* Report assumed s = 0.8 at f = 0, 0.01, 0.05 and 0.10. Give score changes, mean coverage, width and the high-step subset coverage. Include both extreme assignment rules (always direct and always use the high head) as computational checks. If presenting a slider, aggregate these expectations with the identical affine formula and report the implied proportion of positive cues that coincide with high steps. It is undefined for a completely silent rule.
* At each horizon report direct and oracle MAE, coverage, high and low misses, width and interval score as in [the original scoring plan](ACTIVITY_PROTOCOL.md#outcomes-and-reporting). Give the history classifier's Brier score and the Brier score of a constant probability estimated in its training sample, with equal person weights. These probabilities do not select a branch. Use 10,000 paired group bootstrap resamples and fixed fits, seed 20261220. Keep all tests descriptive. Withhold subgroup estimates when fewer than five groups meet the existing rule. Do not search for an optimal threshold or publish per-ID estimates.

## Source and privacy

[Prior source terms](ACTIVITY.md#reproduction-and-licenses) apply. The analysis uses aggregated raw pulse and step files from Hidalgo et al., HUPA-UCM v1, and Furberg et al., Fitbit survey, both under CC BY 4.0. The Italian analysis contains information from [MMASH](https://doi.org/10.13026/cerq-fc86) by Rossi et al., made available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/). The source and transformation algorithms for any derived Italian database remain available under those terms. No model or statistic here is a medical device.
