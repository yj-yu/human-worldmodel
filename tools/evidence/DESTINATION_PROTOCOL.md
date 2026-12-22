# Can a time-use model predict which activity comes next when the current one changes?

## What is fixed before looking at the test outcomes

[Our first study](TIME_USE.md) improved the probability of a switch. Given a switch, its distribution over destinations was fixed. One interpretation is that a short activity often interrupts another one. A probability model might therefore benefit from knowing the previous distinct activity. The hypothesis concerns a joint pattern in reported diary activities. An interruption, its purpose and the respondent's intentions are unobserved.

This is a dated repository plan, without external registration. The 2025 results of the earlier study are known. We checked archive availability, checksums and headers for the two older releases before committing this document. No 2018 or 2019 outcomes have been evaluated for this project at this point. We will record implementation departures with the results.

### Training and transfer

1. Use the [same fixed reader and category definitions](TIME_USE_PROTOCOL.md) as before. Use complete 04:00 to 04:00 diaries of adults in the US American Time Use Survey (ATUS), positive final weights rescaled to mean one among included adults per year and the diary's original weekday or weekend. Take 95 quarter-hour origins per diary, starting at 04:00. The outcome is the class exactly 15 minutes later within the same diary. A class can have changed more than once in that interval.
2. Fit on 2022, 2023 and 2024 pooled. Use [2018](https://www.bls.gov/tus/data/datafiles-2018.htm) and [2019](https://www.bls.gov/tus/data/datafiles-2019.htm) pooled as the **primary transfer test**. These earlier release years precede the pandemic. Training on later diaries measures transport to another period. This is a retrospective test and cannot demonstrate prospective deployment accuracy.
3. Score 2025 separately for a descriptive check in the forward direction. The [fieldwork gap](https://www.bls.gov/tus/notices/2026/october2025shutdown.htm) and prior use of that release motivate keeping it separate. Do not tune or refit on any test year. Do not publish individual records or case IDs.

### Question and estimators

Let `i` be the class at the origin. Let `k` encode day type and quarter hour. Merge contiguous minutes of the same class before deriving an episode. Let `a` be the elapsed bucket in the original analysis, and `p` the class of the minute immediately preceding the start of this episode. Only past and present minutes enter these features. When the onset is unobserved at 04:00, both extensions below use the original destination distribution unchanged. Never use episode length at completion or read the previous diary day.

The event `Y != i` means that the destination at the horizon differs from the current class. The seven classes include Other. For every model the switch probability `q` is the frozen clock, current class and elapsed logistic fit in [time_use_model.py](time_use_model.py). The distribution over the six remaining classes is `r`. Score the full distribution given by `P(Y=i)=1-q` and `P(Y=j)=q r[j]` for `j != i`.

| Destination model | Log scores over alternatives `j != i` |
| --- | --- |
| Clock | `log r0[j]` where `r0` is the original smoothed clock and current-class distribution, removing `i` and normalising |
| Elapsed | `log r0[j] + b[i,a,j]` |
| History | `log r0[j] + b[i,a,j] + g[i,p,j] + d[i,a] × 1(j=p)` |

Normalise with softmax over alternatives. The last term lets the extra tendency to return depend on the elapsed bucket. Estimate all offsets separately for each current class and model. Fit only changed training origins with an observed previous class. Minimise weighted negative conditional log likelihood plus `25/2` times the sum of squares of all fitted offsets. No fitted intercept outside these arrays, parameter search, tuning on the test data or model selection by subgroup. Reuse the earlier clock estimates with their original smoothing. Keep class order for ties.

### Primary contrast and decision rule

Compute **History minus Elapsed** in weighted mean conditional natural log loss per **changed origin**, pooled over the two transfer years. Include left-censored origins in the denominator, with zero loss difference for those rows. Use the sum of weighted loss differences divided by the sum of weights on changed origins. Negative favours History. Resample entire diaries within each year, keeping the same sample sizes, final weights and fixed models. Use 10,000 paired bootstrap replicates, NumPy PCG64 seed 83157, and the central 95% percentile interval. This describes held-out diary sensitivity conditional on the fitted model. It does not implement BLS survey-design variance, calendar uncertainty or refitting.

Offer the History destination model as an optional game input only if all of the following hold.

- The primary interval is entirely below zero.
- The History minus Clock conditional loss difference is negative in each transfer year separately, on pooled origins shifted by seven minutes, on the pooled awake-at-home origin subset and in 2025.
- At default quarter hours, the conditional History minus Elapsed difference is negative on pooled changes where the previous class is known and neither that class nor the origin is Other.

Otherwise leave the existing apartment model in place. Preserve default behaviour and a way to inspect the simpler forecast even if these conditions hold.

### Other measurements

Report origin and diary counts, conditional loss and top-one accuracy among switches, return frequency, ordinary seven-way loss and accuracy, and the binary switch loss and Brier score. Check that the full log loss equals switch log loss plus the weighted switch fraction times conditional destination log loss. Also show changes returning to `p` separately from other changes with known history. Stratify by current class. Repeat the transfer evaluation at 04:07 through 03:37 using the preceding quarter-hour cell and recomputed observed history. Awake-at-home means the origin is neither Sleep nor Other. All secondary results are descriptive. Examine whether gains depend on the broad residual category. Population probabilities do not measure a specific household or identify the causal effect of an action on the body.
