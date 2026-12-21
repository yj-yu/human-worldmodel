# Does training on a complete predicted trajectory recover a missed glucose reversal?

This is a follow-up to [the HuMet analysis](HUMET.md). We saw the one-hour training results and the observed A–B curves, including the unexpected three-hour gap. We have not fitted or scored the multistep objective on these records. This plan is retrospective, with one primary comparison and several descriptive checks. It cannot make the same cohort into new evidence.

## Hold the model fixed

Use exactly the [HuMet files, clocks, six episodes, scaling, event traces and memory](HUMET_PROTOCOL.md) in the first experiment. A precedes B for everyone. The timing of the morning meal, the fast, order and visit were not randomized. Use measured plasma glucose, insulin and lactate. No CGM, urine signals, doses inferred from labels, synthetic traces or appended cases.

Keep the shared affine state transition, including the two measurements before the episode in the main condition. Compare two ways to estimate its coefficients.

- **Hourly.** Supply the measured previous state at each of the 20 transitions per training person and minimize squared error in the next state. Reproduce the first study.
- **Trajectory.** Start once per episode at the same measured state, pass the model's own three outputs back to it and minimize the sum of all 20 squared errors. Score every future state once. Each of four four-hour episodes and two two-hour episodes starts at its own onset. Apply no floor inside the training loss, so both objectives operate on untruncated standardized predictions. Use predicted states from hour one onward even when an observation exists. Known event traces decay as before.

Both objectives sum errors in standardized units and add the squared norm of every slope, penalty one, no penalty on the intercept. Fit with and without morning lab memory. Initialize each trajectory fit at the corresponding hourly optimum. Use a deterministic quasi-Newton method with an analytic gradient through all repeated predictions, backtracking and checks on convergence, improvement and stability. Do not search for a better initialization on held-out scores. The objective is nonconvex. Report failures, negative values and the state matrix spectral radius. No claim to global optimality.

Training on equal-length prefixes within each step can use pooled sums. Let Z contain the inputs at episode onset. A raw h-step forecast can be written Z R(h), even when training with predicted feedback. At h = 1 use R(1) = W. At h + 1 use R(h) times the current-state rows of W, plus the intercept and the trace and memory rows of W scaled by their h-step decay factors. Thus only ZᵀZ, ZᵀY(h) and squared target sums over eligible episodes are needed at each step. Never publish person-specific rows, sample codes, train/test splits with identifiers, or per-person sufficient statistics.

## Evaluation

Remove each whole person, train on 14, and forecast A and B independently using only what is known at each noon. For scoring and feedback retain the zero floor in original units from the first study. Check unclipped scoring as a sensitivity. The primary estimate is **trajectory minus hourly** mean absolute error in each person's B − A glucose gap, averaged over 1 to 4 hours within the person, then equally over 15 people. Negative favors trajectory training. Use the memory version for the primary contrast. Compare to predicting zero difference and to the mean curves of the other people.

- Report paired wins, ties and losses, and a percentile interval from 10,000 participant resamples of held-out errors with predictions fixed, seed 12212026. Refit after removing one more person throughout the cross-validation to check influence. No participant-level probability or confirmatory significance claims.
- Compare signed prediction errors, directions and MAE at each horizon. Count how often both the measured and forecast gaps start negative and become positive at three hours. The direction check follows observation of the group means. Show insulin, lactate, per-episode errors and the result without morning memory. Repeat with the first extra set of actual lab measurements supplied at +1. Replace the state only, retain the scheduled traces and the original onset memory, and compare the remaining three hours on identical targets before and after revision.
- Hold out each lunch sequence as in the first study. Excluding B also removes cycling from every training person. Compare errors on the unseen four-hour visit to holding noon and the other lunch's training mean. Check cycling and cold as separate tests of predicting after a subsequent action, using their measured onsets.
- Verify the pooled loss and gradient against direct recurrence, finite differences and held-person perturbations. With an affine update, a common added action cancels from the B − A contrast unless clipping intervenes. Demonstrate that property on test inputs. A better loss alone cannot teach the model interactions that it cannot express.

Publish results of either sign and keep any new fit in a research view separate from whole-body estimates. A genuine state-by-action interaction would require a different model and an intervention repeated both with and without the action, under randomized conditions.
