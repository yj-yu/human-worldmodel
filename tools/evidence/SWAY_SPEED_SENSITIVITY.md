# Does matching the individual matter?

Post-hoc follow-up to [the initial plan](SWAY_SPEED_PROTOCOL.md) and [cross-task results](sway_speed.json). The regression beat its constant comparator on mean squared log error in the two designated evaluations, but the simple ratio had a slightly lower error in each. The average Delft target is also far from the PDS constant. Before examining person-level associations, we set the following checks. The same records are used again. This is neither a preregistration nor an independent validation.

## Decompose the gain

Keep the two designated tests and both secondary tests. Use the original log-transformed values, predictions and reference constant. Let f denote the regression prediction, y the observed target, c the PDS population constant and bars unweighted means. Use denominators n, including for variances and covariances.

```
MSE(c) − MSE(f) =
    [(mean(y) − c)² − (mean(y) − mean(f))²]
    − variance(f) + 2 covariance(f, y)
```

Report all three terms and their sum. The first term is the change due to the group mean, the second is the cost of a variable prediction without correct pairing, and the third is the reduction relative to random reassignment of the same forecasts. A person-specific advantage beyond fixing the mean needs the third term to exceed that cost. Use each participant bootstrap sample to recompute the last two terms together. Give a percentile interval using 20,000 paired resamples, seed 3626. The comparison with the test group's mean prediction uses test inputs, so it is an explanatory check only.

## Reassignment and independent repeats

Use a two-sided randomisation test on the absolute centred cross-product of f and y. Use 199,999 uniformly permuted assignments of y, NumPy default RNG seed 3626, with a plus-one correction and inclusion of ties. Give the Pearson correlation. Report the two designated comparisons with Holm adjustments for this pair of tests. All other intervals and tests are descriptive.

Test whether the same frozen regression still helps when the input comes from a different trial. Use the first minute of OR2 and the first eligible **different** V recording, ordered as in the first analysis, again with at least 1,100 valid steps. Keep the same targets. Report how many have that input. Report both input choices on the subset that has both. Do not impute the second input from a later part of the first. This tests sensitivity to the choice of input. It reuses the same subjects and outcomes.

A relationship in levels may be strong even if the change between conditions is essentially a fixed factor. We will not treat absolute-speed prediction as evidence that individual sensitivity to a change in support or vision can be inferred. The ratio comparison remains the direct check of that question.
