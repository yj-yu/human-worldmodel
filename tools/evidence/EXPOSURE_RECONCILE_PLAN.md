# Can a plasma update coexist with a renal clearance update?

Freeze this comparison before running their combination. It reuses
published data that have already motivated both changes. It is a
retrospective check of compatibility, with six impaired groups from
two papers and no claim of an independent clinical validation.

1. Use exactly the three impaired groups per study, group filtration
   values, events, clocks and observations in the [rate check](EXPOSURE_RATE.md)
   and [plasma check](EXPOSURE_MONITOR.md). Verify them against the saved
   inputs. Use all post-day-one plasma means in the group before averaging
   equally over groups and studies. Report errors by group, study and
   pool. Score the 96 h fraction of the event recovered unchanged in
   percentage points. Do not use urine, binding, reference AUC, held-out
   clearances or concentrations after 24 h for inference.
2. Cross two factors. Start with the linked partition and original
   1, 2, 6 h update. Compare that base with the wider 1, 2, 6, 12,
   24 h update, the proportional partition with the original update
   and the combination. Use the existing geometric mean of R/g
   learned on all four groups of the **other** study only. g denotes
   indexed eGFR/100 as a working covariate. At each prior point apply
   the g^(1/3) total, then the discrete multipliers and only then the
   proposed replacement renal clearance. Adjust the residual pathway
   and first pass to preserve total and systemic F. Report the mass
   projected onto feasibility limits. Do not fit an additional rate.
3. Use the [scrambled integration](EXPOSURE_INTEGRATION.md) with eight
   seeds, starting with 512 points per profile per scramble, then check
   the first 128 and each scramble. Retain both estimates. Flag numerical
   instability if any group moves by over 0.15 ng/mL MAE or 0.15 percentage
   points between the two pooled resolutions, or if the pooled primary
   verdict reverses. In that case repeat with 2,048 per scramble before
   interpreting that comparison. Confirm the base at the earlier grid
   resolution against the archived rate results.
4. To pass, the combination must lower MAE in **each study** vs the base
   for both later plasma and recovery. Also require pooled plasma MAE
   within 0.10 ng/mL of the plasma-only change or lower, and pooled
   recovery MAE within 0.10 percentage points of the partition-only
   change or lower. These are engineering tolerances for two promising
   changes to coexist. They do not have a clinical interpretation. Report
   mean error factors and biases, with the existing [five-term accounting](EXPOSURE_ROUTE.md#why-the-failure-matters),
   plus signed group residuals to expose error cancellation.
5. As sensitivity checks use the wide prior with 1, 2, 6 h only and
   with 24 h added alone, using both partitions. Keep these separate
   from the main comparison. Do not pick a winner by group or replace
   the default model based on these two papers.
