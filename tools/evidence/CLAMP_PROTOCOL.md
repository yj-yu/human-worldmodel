# Does one earlier urine collection improve later clamp predictions?

Written before retrieving or reading the plots for extraction. We have read the study designs, captions, threshold and capacity summaries and prior project results. This is a small retrospective engineering check, with prior exposure to the papers. It cannot validate forecasts for a new person.

## Decision

Can **one signed residual** from a completed collection reduce absolute error in later group mean excretion rates over the existing renal model and carrying the earlier measurement forward? A discrepancy in maximum transport should persist after saturation at a fixed filtration rate. Using an observed early discrepancy to update later estimates is one possible form of short-term model memory. It does not change the simulated bloodstream, and only estimates excretion conditional on a specified clamp.

* [DeFronzo et al.](https://doi.org/10.2337/dc13-0387), Figure 3A, two separate pretreatment curves. Use the healthy group as the primary check and the type 2 diabetes group as a change of population. Use study baseline absolute filtration means 128 and 127 mL/min respectively. The preset threshold and transport ratio remain fixed. Use the target labels in mg/dL, 50 apart. Use 300 mg/dL as the sole earlier measurement on each curve and every later readable target through 550. Divide amounts per 40 min by 40. A 5 min delay gives 1/8 of the preceding step rate and 7/8 of the present step rate.
* [Polidori et al.](https://doi.org/10.1210/jc.2012-4205), clamp part 1, panel B. Use the 261 mg/dL target as the anchor, then 306 mg/dL as an independent study check. This is a different timing regime. Collections cover the final 90 min after 60 min at a step, so the preceding step has zero weight. Use the default absolute 120 mL/min. A clearance per 1.73 m² cannot be substituted. Record the reported ordinate units and convert to mg/min. This group was on background therapy. Exclude all study-drug curves and mixed meals.
* Extract group markers or bar tops, never error bar tips. Do not blend arms. Save pixel centers and ticks against a hash of each public raster, without redistributing images or any subject-level material. Do not force monotonicity. Flag overlaps and drop unresolved coordinates. With a missing anchor or no later value in any group the decision remains unresolved. Record numbers of participants at late steps when available. Use the group means as plotted even if composition changes. No original participant data, confidence intervals or independent replicates can be inferred from these sequences.

## Estimators frozen for this check

Use the app's default threshold 190 mg/dL, mean saturation 33700/139 mg/dL and 0.03% trace loss. Let F be filtration in dL/min. At each target G, the production rate is F times the integral mean of max(0, G − c) under the existing uniform saturation rule, plus trace loss on what remains. Apply the timing weights above to obtain the fixed prediction P. No refitting.

1. Fixed P.
2. Carry the observed anchor A forward.
3. Update once. At every later step use max(0, P + A − P_anchor), clipped to the filtered rate at that step (same timing weights). Use **only the one anchor from that group**, including in the last step. No recursion or access to later observations.
4. Diagnostic only. Continue from A along the fully saturated slope using F times the change of target glucose. Check for near redundancy with the update. Do not claim a learned effect when a straight line performs as well.

Calculate MAE in mg/min within each group across later steps and the unweighted mean across groups. Show signed prediction errors at each target. Primary rule for a promising result is strictly lower MAE for the single update than both fixed and carry **separately in all three groups**. Absolute group errors are dependent. Repeated steps are not new people.

## Sensitivity and use

Repeat the score with constant 120 mL/min across groups, a 0 and 15 min delay, and filtration scaled by 0.85 and 1.15, changing one factor at a time. Perturb every read, including each anchor, by ±2 pixels vertically, allowing independent signs across markers but using the same reading for all estimators. Report worst differences against both comparators (also account for the center read). Call the decision stable only if it survives these checks. No optimization after extraction. Keep even a promising correction out of the live model. It would need prospective same-person collections, known filtration and timing, delivered rather than targeted glucose, agreement on new diets and an explicit water model before considering individual use.
