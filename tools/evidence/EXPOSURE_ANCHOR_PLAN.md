# Test a third plasma measurement after the rise

[Reason for this retrospective analysis](EXPOSURE_HORIZON.md). In the
largest first-day misses both the empirical prior and its physical
projection greatly overestimate concentration by hour 6. All outcomes
in these eight groups and the formulation comparisons are known.
Predefine this additional model comparison before fitting. No external
replication claim.

## Three observations, one physical path

Use the same archived inputs, nominal template and bounds as the
[horizon study](EXPOSURE_HORIZON_PLAN.md). Use historical group means
of parent empagliflozin at 1, 2 and 6 h. Compare fitting the three
readings directly to fitting a smooth empirical prediction based on
the first two. Minimize

    sum_j (log(P(t_j)/y_j) / sigma_j)^2 + sum_k (log(theta_k) / s_k)^2

Use the earlier [filter](exposure_filter.py) log observation widths
0.18, 0.115 and 0.09 in order, moving the third width from 4 to 6 h.
The four log factor widths are 0.35, 0.22, 0.35, 0.35. Keep the bounds
and two starts. Choose smaller cost with ties going to the first.
The observation widths are regularizers, not estimated standard errors
of the particular trials. The complete 31-state solution remains
positive and preserves parent equivalents.

Call this model D. Also compare D with only two inputs and with 4 h
instead of 6 h. Compare to C without refitting, the empirical bank
updated at 1, 2 and 6 h and a simpler benchmark. For the latter scale
the neutral template to the 6 h sample only. This uses linearity in
the amount entering the gut. Report if any implied entry is outside
(0, 1). Do not interpret a physically impossible scale as a mass path.

## Evaluation

Score strictly after 6 h through 24 h, then after 24 h through 72 h.
Retain the separate 96 h point. Apply the same time, group and
publication weights and plasma metrics. To prefer D for further
evaluation require lower first-day normalized MAE and lower late MAE
and log error than both C and the 6 h scaling benchmark. Show the
two formulation test arms separately. A secondary comparison uses all
four formulation arms. The eight-group series includes mixed healthy
and type 2 diabetes populations.

Repeat the renal split calculation for D without changing total
removal. Exclude all groups of a publication together. Require lower
recovery MAE than both C with its own held-study partition and the
held-study training constant. Include nominal D and duration-matched
fits. Repeat the comparison excluding historical 50 mg groups from
both training and scoring. No coefficient or result here enters the
separate registry challenge. Keep the current default regardless of
the outcome.
