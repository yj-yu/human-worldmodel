# Does a change over time transfer between groups?

This is a post hoc explanation of the [nine-stage check](EXPOSURE_SHAPE_PLAN.md).
Both 14-day curves have been inspected. The graded model underestimates
all nine diabetes values and particularly the highest glucose stages
in the other group. This motivates testing a shared time effect. This
is not an independent validation. Specify the update before computing
the new scores and keep the earlier result intact.

1. Use the original shared shape and group-specific baselines learned
   on baseline and 48 hours. Take only **one** group's day 14 means.
   Fit its single effective inhibition parameter again in [0,0.99] at
   fixed shape, minimizing mean squared errors across those nine stages.
   Work in remaining recovery at reference, 1 − h. Multiply the other
   group's 48-hour remaining recovery by the donor's day 14 to 48-hour
   remaining recovery ratio. Restrict the resulting h to [0,0.99].
   This represents a change in effective recovery across two visits.
   It assumes neither a specific molecular cause nor a continuous
   response over days. Repeat in reverse.
2. Compute the other group's nine model estimates before giving the
   evaluator its day 14 curve. Score MAE and bias in percentage points.
   Compare the previous frozen graded model, carrying each stage's 48 h
   observation forward, adding a constant equal to the donor's average
   change, and adding the donor's stage-matched change to each target
   48 h value. Clip direct percentage estimates to [0,100]. Also test
   day 14 fitting in the target as an explicitly in-sample reference.
3. Require improvement against both unchanged curves in each group.
   Separately report whether the update improves over **both** simple
   corrections, pooled equally, and within each group. Test stability
   by excluding one stage at a time in the donor fit. Include sensitivity
   to moving all donor day 14 markers up or down 1.5 pixels. The donor
   constant and stage-specific corrections are descriptive baselines.
   No automatic deployment of a learned effect. With two groups time
   and cohort effects are not independently replicated.
