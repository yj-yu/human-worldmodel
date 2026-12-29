# Recovering an ordered pairing from three mass records

[Exploratory plan fixed in c9b2d1d0](https://github.com/yj-yu/human-worldmodel/blob/c9b2d1d0d1fbc363325b2ff989fd8318d8f17049/tools/evidence/MEAL_DWELL_RECONSTRUCTION.md) · [Original question](MEAL_DWELL.md) · [All results](meal_dwell_reconstruction_results.json) · [Live view](https://yj-yu.github.io/human-worldmodel/#world/jets/dwell) · [CSV guide](../../docs/132-residence.md)

There is a distinction between knowing the two histograms, assuming a particular mixing law, and knowing how much label crossed **both** boundaries within each bin. In this simulation, the mixing law and these three length-n records recover the n(n+1)/2 possible joint masses to floating-point precision. Only label that ultimately reaches the specified specimen is counted throughout. This is a retrospective calculation on synthetic material.

## Reconstruction

Use mass in mg and let the joint table be `P[i,j]` for systemic entry i and renal loss j. Denote row totals by a, column totals by b and diagonal entries by s. The triangular support requires i ≤ j. At the start of bin j the retained mass already waiting is

```text
R[j] = sum over i < j of (a[i] − b[i])
max(0, b[j] − R[j]) ≤ s[j] ≤ min(a[j], b[j])
```

Initialize all cohort stocks to zero. At j, take `b[j] − s[j]` from older stocks in proportion to their current sizes. Assign the diagonal mass `s[j]`, then add `a[j] − s[j]` as new stock. Skip division at an empty prefix. The last bin can be partial. The two marginals sum to the same total M. Nonnegative prefixes, the displayed inequalities and equal totals suffice for the algorithm to match both marginals and the diagonal.

**Why this recovers the model.** At the opening of j any two older cohorts have the same future retained loss per unit still circulating, because the subsequent transition rates and collection weights are shared. Their current-bin losses are in that same proportion. This argument applies to their stocks restricted to eventual recovery. The cohort ratios therefore determine the allocation of `b[j] − s[j]`. The remaining stock is known for the next bin and induction recovers the table. This is also apparent from the [product of survival factors](MEAL_DWELL.md) for strictly later losses. The argument works for adjacent groups of bins. Recalculate the diagonal by summing each **square block**, which includes transfers between different fine bins inside one coarse bin.

**A counterexample outside the assumption.** Put one unit each in entries 0 and 1, with one unit leaving in each of 2 and 3. Sending the oldest first gives delays (2, 2). Sending it last gives (3, 1). Both diagonals vanish and both pairs of histograms are identical. Proportional allocation gives a mixture of both, so records alone do not identify age-dependent loss.

## Discarding the diagonal

If no diagonal is recorded, add `a[j]` to the available stock before allocating the entire `b[j]`. Denote the resulting matrix by Q. Its diagonal is `m[j] = a[j] b[j] / (R[j] + a[j])`, with zero for an empty denominator.

**Maximum entropy on the permitted support.** Normalize by M. Fixing the entry law makes maximizing joint entropy equivalent to maximizing the conditional entropy of exit given entry. Write the exit time as a sequence of binary choices to leave now or stay, stopping at exit. By the chain rule, at step j the contribution is a sum of binary entropies, one per eligible cohort, weighted by the cohort's current probability mass. The total eligible weight and the total exiting weight are fixed by the marginals. Concavity bounds this sum by the eligible weight times the entropy at the common exit probability `b[j] / (R[j] + a[j])`. Applying that probability to every eligible cohort attains all stepwise bounds simultaneously. Strict concavity on positive weights gives uniqueness. Zero and unit probabilities also force the assignment. With a fixed diagonal the current cohort's entropy is fixed, so the same argument on older cohorts yields the first reconstruction.

**Why the model has less same-bin mass.** Consider a bin ending at v. Write S(t,r) for survival in the effective pool from entry at t to time r. Write h(r) for the instantaneous retained loss rate per circulating unit and F for the future retained amount per unit present at v. The odds of a retained exit before v versus after v for material present from t are

```text
integral from t to v of S(t,r) h(r) dr / (S(t,v) F)
  = integral from t to v of h(r) / (S(r,v) F) dr .
```

The second form uses multiplicative survival. Since the integrand is nonnegative, later entry cannot increase the odds. A mixture of entry times in the bin has a conditional probability of exiting within that bin at most that of the older stock. Thus `s[j]/a[j] ≤ (b[j] − s[j])/R[j]`, or `s[j] ≤ m[j]`. An empty new or old cohort forces equality. If F vanishes, all material counted as retained leaves by v, also giving equality in any occupied bin. Equivalently, the discrete pieces are obtained by integrating these rates within the current step. This reasoning relies on a common future independent of cohort age and origin, on the chosen fixed history.

## Numerical comparison

Columns give minimum / median / maximum total variation for Q compared with the model. Total variation is half the L1 distance after normalization. Delay is the distribution of j − i on the displayed grid. The final column is the **largest absolute L1 error in mg with the diagonal supplied**, across all 98 cases including two individual pieces, repeated for reference.

| Whole meals | Width in min | Joint TV from margins | Delay TV from margins | Max error with s, mg |
|---:|---:|---:|---:|---:|
| 96 | 1 | 0.01116 / 0.03224 / 0.04418 | 0.01108 / 0.03094 / 0.04366 | 2.48e-15 |
| 96 | 5 | 0.04504 / 0.08872 / 0.12487 | 0.04476 / 0.08722 / 0.12336 | 2.47e-15 |
| 96 | 15 | 0.03058 / 0.10027 / 0.14356 | 0.03058 / 0.09921 / 0.14250 | 4.97e-15 |
| 96 | 30 | 0.00000 / 0.06529 / 0.12667 | 0.00000 / 0.06529 / 0.12667 | 1.94e-15 |
| 72 | 1 | 0.01116 / 0.02960 / 0.04418 | 0.01108 / 0.02890 / 0.04366 | 2.48e-15 |
| 72 | 5 | 0.04504 / 0.08446 / 0.10909 | 0.04476 / 0.08325 / 0.10865 | 2.47e-15 |
| 72 | 15 | 0.03769 / 0.09732 / 0.14356 | 0.03769 / 0.09379 / 0.14250 | 4.97e-15 |
| 72 | 30 | 0.00000 / 0.06767 / 0.12667 | 0.00000 / 0.06767 / 0.12667 | 1.94e-15 |

At one minute, omitting the diagonal produced absolute errors in the share with j − i ≥ 15 of 0.004 / 0.303 / 0.735 percentage points across all 96 settings. Excluding 300 g left 0.004 / 0.282 / 0.735 points in the remaining 72 settings. The absolute lower-median error was 0 / 0 / 1 step in both groups. Neither group showed a change of the half-share decision. These are results on a deterministic grid. The [sharp chronological bounds](MEAL_DWELL.md) show how much uncertainty remains without any mixing law.

Across the 98 checks with the diagonal supplied, the largest absolute 15-step share error was 2.23 × 10⁻¹⁶ or less. No single diagonal exceeded the corresponding m by more than 10⁻⁹ mg. The largest positive residual was 5.28 × 10⁻¹⁸ mg or less. Resolutions above one minute describe different estimands, since the delays are differences of larger bin indices.

## Reproduction and related work

```sh
python -m tools.evidence.meal_dwell_reconstruction --csv /tmp/reconstruction.csv
python -m pytest tests/test_meal_dwell.py
```

The first command needs Node and NumPy. The browser's [compact CSV](../../docs/132-residence.md) contains the same three records alongside a separate delay axis. Multiplying marginals without respecting time order can put positive mass below the triangle. For context see [Strassen on prescribed marginals](https://doi.org/10.1214/aoms/1177700153), [Nutz and Wang on directional transport](https://doi.org/10.1214/21-AAP1712), [Kim on bounds for the distribution of differences under support restrictions](https://arxiv.org/abs/1410.5885) and [Butucea et al. on maximum entropy for order statistics](https://doi.org/10.3150/16-BEJ868). The finite-bin derivations above are provided for this specific audit. No general priority claim is made.

Do not supply any of these three records to a prospective predictor. Even their first row depends on future collection and survival. [Public tracer observations](ORAL_LABEL.md) assess other targets and cannot validate these latent pairings.
