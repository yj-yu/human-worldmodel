# Does a first scan add information to a pooled estimate?

Plan for a **secondary, retrospective analysis** of Marie et al. Table S1.
The original [tests](EXPOSURE_PET_PLAN.md) and their [aggregate
results](EXPOSURE_PET.md) are known. The aim is to explain their errors
and test interpolation without fitting to a person's own outcome.
This is a development experiment on the same small cohort. A new score
cannot replace an independent replication.

## Error source

In the integrated budget, the predicted tissue signal is a blood area
multiplied by a partition. Substituting the actual follow-up blood area
yields exactly the conditional liver replacement rule for all tissues.
Verify this identity for every held-out pair. Set

- b = ln(predicted blood / measured blood)
- k = ln(estimated partition / measured partition)
- e = ln(predicted tissue / measured tissue) = b + k

Report mean b², k², 2bk and e² separately for each tissue, plus counts
where supplying blood reduced, preserved or increased absolute log error.
The same person's errors across regions are dependent. The sign of
the cross term matters because a blood error can offset a partition error.
Do not infer an independent biological pathway from the term. Measured
blood appears in both denominators. Do not publish identifiable examples.

## Partial pooling

Keep the original inclusion, masking and averaging rules. For each site
with complete pairs write X and Y for log first and second area.
For the conditional task use log tissue/blood at both visits and
multiply the estimated second partition by **observed** blood area.
The two tasks have separate parameters. At test time the estimate on
the log scale is

```text
mean_train(Y) + w (X_test − mean_train(X))
```

The anchors w=0 and w=1 must reproduce the previously published
pooled and paired-change predictions for that task. Compare them with
w=1/2 and one fitted w shared by the seven tissues. Estimate this
weight only within each outer training set. In an inner leave-one-person
loop, collect offsets x and y from the other training volunteers' log
means. Minimize mean squared log error across tissues with equal weights
per tissue. This gives w = sum_r mean_r(x y) / sum_r mean_r(x²),
clipped to [0,1], falling back to zero for constant inputs. Fit blood
separately by the same rule for the first-visit task. Never score
blood in the conditional task. Compute site-specific weights only as
an exploratory diagnostic. No genotype, age or scanner covariates.

## Evaluation and stopping

For each outer fold, exclude both visits and **all sites** for that
volunteer before any fit. Predict every eligible site. Exclude the
missing brain pair only from brain training and scoring, including the
inner loop. Primary endpoint for each task is the seven-tissue error
factor, with one equal weight per tissue and the original absolute log
error. Repeat the complete analysis after deleting each volunteer in turn.
A shared-weight improvement must beat both anchors and the half-weight
rule in the full set and all deletion refits. Report which sites worsen,
including liver and kidneys. Additional descriptive measures are area
MAE, signed log bias, change-direction agreement, the range of outer
weights and squared log error. Do not select weights by the evaluation
results, assert significance from overlapping folds, add a dosing rule
or change the main simulation based on this exercise.

Independently check the inner weights by using the algebraic identity
that the centered log value in the inner holdout equals its deviation
from the full training mean times n/(n−1), using each tissue's own n.
Reconstruct the anchors against the saved original report and check
a synthetic held-out perturbation before interpreting results.
