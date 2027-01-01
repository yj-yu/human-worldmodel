# Exploratory follow-up to the slow-exchange failure

The last draw dominates the absolute improvement in the
[after-day-one comparison](EXPOSURE_TAIL_PLAN.md). At 36 h and during
the first day the doubled capacity often pushes the prediction in
the wrong direction. A larger store at fixed clearance delays the
return of the drug to the circulation. It does not increase the
infinite area of any path. A second control on systemic clearance
may help. These same five studies have already been examined, so
this plan is for method development. Do not count the new evaluation
as fresh independent evidence.

1. Keep the same groups, input times, endpoint definitions and omitted
   publications. Apply three factors to each prior path. Effective
   systemic clearance multiplier in {0.70, 0.85, 1, 1.15}, slow
   capacity multiplier in {1, 1.5, 2, 3}, bidirectional conductance
   multiplier in {0.5, 1, 2}. Keep each prior systemic availability
   and eventual oral fraction in urine fixed. Check early likelihoods
   and terminal predictions for the two overlapping reference paths.
   Reject infeasible or unbalanced inputs.
2. Fit a single nonnegative unit-sum set of weights for **complete**
   candidate trajectories in the training publications. The total
   drug mass is preserved at every time. No time-specific blending.
   Fit by linear programming. Training loss is mean absolute late error
   divided by 1 ng/mL plus the observed concentration, plus 0.05 times
   mean late error in ng/mL. Use the mean of within-group, within-study
   and across-study errors, as in the earlier comparison. Add 0.01 times
   the mean squared log change of the three path multipliers to limit
   large deviations. The first-day normalized plasma error and recovery
   error on the training set must each be at most baseline. Selection
   does not see the omitted publication. Use the same five tests of
   held-out performance as the original comparison.
3. Controls include removal of both training constraints, a fixed
   systemic clearance, a fixed exchange pool, a single best cell subject
   to both constraints, and the doubled-capacity and original curves.
   Add single-publication deletions, stricter within-study constraints
   and omission of one training study at a time where possible.
4. Report all endpoint changes, the mixture weights, the worst residuals
   by group, and transfer to other published cohorts where available.
   If a fit appears promising, repeat selected trajectories at order five
   with the weights fixed. These are numerical and study-level checks.
   The fitted distribution cannot identify the underlying tissue or
   establish safety or efficacy.
