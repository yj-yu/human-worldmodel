# Can a delayed glucose response explain the late dip?

[Original glucose model](EXPOSURE_OGTT_PLAN.md) · [Previous comparison](EXPOSURE_MEDIAN_PLAN.md) · [Liu et al.](https://doi.org/10.1038/s41467-026-71798-x)

All endpoints of the empagliflozin and combined periods have been
seen. A single-sequence study is vulnerable to period effects. The
source table of dorzagliatin-only glucose medians has not been used yet.
The published mean iAUC and the small graphic of all three panels
are known, as are the authors' fitted parameters. This is a post hoc
mechanism and forecast test using only **published aggregate medians**.
Keep it separate from fitting arithmetic mean areas.

## Hypothesis

The combination curve crosses below its starting concentration after
the appearance peak. Net removal proportional only to the instantaneous
positive increment cannot do this. Test the smallest additional state
representing delayed action, coupled to a longer appearance profile.

1. Use the eight actual OGTT times in Supplementary Figure S3,
   Source Data column E, visits A/B/C. Use each measured time-zero
   median as G0. Preserve the 75 g challenge, 14 L effective volume,
   appearance fraction 0.80 and 100 mL/min from the original analysis.
   Use the same `fraction` renal scenario with the earlier periodic
   plasma signal for A, amplitude change for B, and no circulating
   empagliflozin for C (five days on dorzagliatin alone). The group
   treatment assignment is observed. No dorzagliatin PK is inferred.
2. Cross the original gamma appearance with uniform release over
   two hours followed by first-order transfer. The latter has input
   A × (1−exp(−λt))/T for 0 ≤ t ≤ T and decays exponentially at λ
   afterwards, where A = 75 f and T = 2 h. Supplementary Appendix B
   motivates this alternative. Use a fixed 120 minutes equal to the
   early observation window. Sensitivity only, use the reported
   fitted durations of 140, 144 and 144 minutes. These use later data.
3. Cross each input with immediate or delayed feedback. Define the
   change in glucose mass X in g, basal mass B = G0 V / 100, and
   recovery state H in g-equivalent, both initially zero.

```text
dH/dt = (max(0, X) − H) / τ
dX/dt = input − 0.15 X − k Y − ΔU
Y = X                                  immediate
Y = H (1 + X/B)                        delayed
```

   ΔU is incremental UGE in g/h. A negative term denotes removal
   below baseline. Check absolute mass stays nonnegative. H is a
   proxy for lagged action, never added to glucose mass. τ =
   1 / (60 exp(−4.41)) h borrows the time scale of the remote effect
   in Appendix B. This is not the published insulin model. Table S1's
   fixed and bootstrap P2 entries differ. Also show 0.5 h and 2 h
   as sensitivities. The fixed 0.15/h relaxation is a hypothesis.
4. Fit λ in [0.5,6]/h and k in [0,4]/h independently for each arm
   and each model by minimizing squared error on **30, 60, 90 and
   120 min only**, from multiple starts. Never use 150, 180 or
   240 min, total area, or later hormone responses as fit inputs.
   Compare the delayed sustained-input model against the gamma
   immediate model, the two single changes and simply retaining
   the 120-minute value. Report signed residuals, bias, late MAE
   and early MAE. Check the half step, mass ledger and sensitivity
   to the assumed duration and delay. No subgroup switching.
5. For the primary revision require lower late MAE than gamma
   immediate and the last-value baseline in each period, lower
   pooled late MAE than both single changes, and the correct sign of
   the 240-minute increment in the combined period. Pooled MAE
   gives all nine late comparisons equal weight. Report the
   previously unextracted third period separately. No prospective
   validity or mechanism identification follows even on a pass.
