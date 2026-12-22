# Should a model learn the change between visits directly?

**Exploratory follow-up after seeing the [unseen-person, unseen-drink result](prefix_unseen.json).** That experiment found a smaller error on individual starts and a larger error on repeated-drink differences when adding sensor state to the meal. We have seen related [repeat analyses](DUAL_CGM.md) in these data. This plan is recorded before fitting a distinct within-pair response or estimating any contrasts below. It is a hypothesis-generating analysis on a reused dataset. There is no independent registration.

Keep all [preprocessing, measurement units, issue time, outcomes and devices](PASSAGE_DEVICES_PROTOCOL.md) from the [double holdout](PASSAGE_UNSEEN_PROTOCOL.md). Retain its 128 cells with two eligible starts each, 34 people in total. The first observed change at each horizon is y₁ and second is y₂, measured from each encounter's own +15. The difference is y₂ − y₁. We continue to forecast the **contrast of two sensor changes**, with both early prefixes available. Neither later outcome is supplied as input. This is not an online forecast made at the first breakfast.

## Determine where the reversal arises

Re-score the original joint and meal-only start models on the exact 256 matched starts, retaining their **original training rows**. Give equal total weight to each person, then pairs within person, then visits. For forecast errors e₁ and e₂, check at every device direction and horizon that

```text
(e₁² + e₂²) / 2 = ((e₁ + e₂)/2)² + (e₂ − e₁)² / 4
```

Report joint minus meal differences for the three terms with paired intervals. The mean term uses both visits to describe errors retrospectively. Do not call it a prospective predictor.

## Learn contrasts from contrasts

In every train/test fold exclude every row of the evaluation person **and** every row of the evaluation drink from training. Use one input device's predictors and labels throughout training. Use the same standardized state terms as before, namely latest level, rise since premeal, and change from +10 to +15. Let z₂ − z₁ be the difference between the two state vectors. Learn an odd linear readout with no intercept on these three differences and a target (y₂ − y₁) / 25, one per horizon. Minimize weighted mean squared error plus 0.01 times the squared slope norm. Weight training people equally then pairs equally within person. Both orderings imply the same loss. This model cannot predict a constant order effect. It is limited to repeats of an identical composition.

Compare with zero, the difference of the original two joint predictions, and the difference of a joint model trained on **the identical paired training sample**, weighting training pairs equally within person then visits equally within each pair. Use the original weighted ridge and nutrient and sensor terms for that joint model. For diagnosis also train on the last two state terms only (omit latest level, retain both changes) and on the latest level alone. Do not select a subset after the test.

The **primary exploratory comparison** is the three-term direct difference versus zero on crossed devices, in mean squared error. Report the same contrast against both joint models, the subset contrasts against zero, and the direct three-term minus two-term comparison. Report RMSE, MAE, paired MSE changes, counts of people improved, both directions and both same-device directions, pooled scores, and the primary comparison by drink and in the last three horizons. Check response to swapping visits, scaling, held-out outcomes, sample weights, arithmetic identity and zero-signal cases on synthetic examples. Use 10,000 paired participant bootstrap resamples of fixed forecasts, default_rng 38161, percentile intervals and leave-one-test-person ranges. These omit refit uncertainty. The primary designation controls reporting order within this analysis only. No multiplicity correction or confirmatory inference.

Use only the [CGMacros v1.0.0](https://doi.org/10.13026/3z8q-x658) archive in the noncommercial research environment. Respect [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) for any adaptations. No raw values, subjects, fitted parameters or per-visit outcomes may be exported to the demo or repository.
