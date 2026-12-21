# Does a learned breakfast contrast survive a change of sensor?

## Question and scope

Take the same person's **first encounters** with two breakfast recipes. Use a rule learned on a separate study of seven foods to predict that person's difference on two later breakfasts. Evaluate the same episode pair twice using simultaneous, different devices. Can a partial update improve on a group prediction **even if we switch devices for evaluation**?

This is a project analysis plan, not a trial registration. We fixed it before computing these contrasts. We know the results in [Wu and Hall](MEAL_REPEATS.md), [Brno and Duke](MEAL_MEMORY.md), published reports, and our own [earlier CGMacros development comparisons](README.md#post-meal-glucose) in a selected subset of eight people. Here we inspected the archive structure, headers and distributions of meal labels, nutrients, sequence positions and consumption fields without computing any new glucose summaries. Of 45 files, two lack the consumption column. Of 416 breakfast rows in the other files, 338 say 100 and 78 say 1. Before glucose and timing exclusions, 34 people have two entries each for all four repeated recipes at 100. We have previously used the archive, so this is a new task on a reused resource.

### Why ask it?

- [Howard et al.](https://doi.org/10.1093/ajcn/nqaa198) and [Merino et al.](https://doi.org/10.1093/ajcn/nqac026) studied meal ranking on simultaneous devices in different populations. A rank correlation between devices measures a different property from prediction on **future repeats**.
- [Das et al.](https://doi.org/10.1038/s41597-025-05851-7) studied prediction of breakfast area in CGMacros. [Bulbul et al.](https://doi.org/10.3390/metabo16090671) assessed carbohydrate associations on the same devices. [Raza et al.](https://doi.org/10.2196/113658) report endpoint-specific sensor corrections. We do not correct either sensor toward the other.
- The [Zhao preprint](https://doi.org/10.21203/rs.3.rs-11558064/v1) considers measurement reliability and transfer between cohorts. Here the people, dates and meals stay fixed when we change the label source. The [Saha repository abstract](https://doi.org/10.5281/zenodo.23526695) raises the risk of look-ahead in interpolated CGM. No input from the predicted day, even premeal glucose, is used. Interpolation affects the target and historical measurements. We cannot recover unprocessed data.
- Previous results already motivated the choice of a shrinkage model. There is no claim of novelty, confirmed physiological effect or therapeutic utility.

## Locked sources and selection

1. Use [Wu et al.](https://doi.org/10.1038/s41591-025-03719-2) exactly as in [the earlier protocol](MEAL_REPEATS_PROTOCOL.md). Fit `meal_repeats.fit` once to the entire plain-food panel (38 IDs). With its previous per-person weighting and ridge penalty, the shared retention coefficient is **0.22959874940561434**. Use this value unchanged. It is close to the mean outer-fold retention in that experiment.
2. Use [Gutierrez-Osuna, Kerr, Mortazavi and Das, CGMacros v1.0.0](https://doi.org/10.13026/3z8q-x658), on [PhysioNet](https://doi.org/10.1161/01.CIR.101.23.e215), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). For noncommercial research. Use `CGMacros_dateshifted365.zip`, SHA-256 `05c8b0e6f1a2757050aced55ce4bf6ab2ac9b30f2fd8ca193056812d9c621d4d`. Do not redistribute individual records, images or local fitted weights. Document modifications here. Only code and numerical research summaries will enter the repository.
3. Read the numbered participant CSVs only. Strip header whitespace. Use timestamps, meal type, percent consumed, the four nutrients below and Libre GL, Dexcom GL. No photos, demographics or disease labels. Use the date-shifted timestamps as supplied, sorted within person. Match exact numeric nutrient tuples. Use the recorded 10.5 g of fat in preference to the paper's rounded 11 g. Treat names as composition labels.

| Breakfast | Carbohydrate g | Protein g | Fat g | Fiber g | Contrast vs A |
|---|---:|---:|---:|---:|---|
| A | 66 | 22 | 10.5 | 0 | Shared reference |
| B | 66 | 66 | 10.5 | 0 | More protein |
| C | 66 | 22 | 42 | 0 | More fat |
| D | 24 | 22 | 10.5 | 0 | Less carbohydrate |

4. Require exactly two logged breakfasts for a recipe in chronological order before filtering by consumption or outcomes. A usable breakfast has `Amount Consumed` equal to 100. Omit blank, missing and ambiguous 1 entries. Require at least three hours of earlier recording and no other nonempty meal-type entry from 180 minutes before to 120 minutes after, inclusive. Require unique and complete finite sensor minutes on both devices from −30 to +120. Keep readings as released, without further interpolation or smoothing. Record exclusion counts including missing headers.
5. Pair each repeated B, C or D with a repeated A of the same person. Both first encounters must start at least 720 minutes before the earlier of the second encounters. Do not use one second encounter to predict the other. Differences always mean alternative minus A, regardless of which comes first on the clock. Score everyone with at least one eligible pair. Report a separate complete-four-recipe sensitivity. If fewer than five contributors, omit that comparison and state why.
6. At +15, 30, …, 120 minutes subtract the median at −15, −10 and −5 minutes **on the same device and occasion**. These are summaries of the released interpolated traces. The measurement frequencies were 15 min for Libre and 5 min for Dexcom. The unit is mg/dL. Changes from an earlier median at −30, −25 and −20 minutes provide a prespecified sensitivity to the baseline window. Neither window is an input from a future meal.

## Predictions and scoring

For each test person hold out **all their measurements** from the group reference. For each recipe, take the first occurrence of every other participant with exactly two logged occurrences and an eligible first occurrence. Their repeats need not be usable. Average equally over sensors then people for that recipe and time to give the site mean `m`. Never estimate a reference from a second encounter. Require at least five other contributors per recipe used. This uses a site reference in addition to the transported slope. It is not zero-shot transfer.

For one person, one recipe pair and one history device, let `x` be the two first curves. Predictions for the two later meals are

- **Mean** = `m`
- **Copy** = `x`
- **Shrink** = `m + 0.22959874940561434 (x − m)`
- **Zero** = always predict zero change for each meal and hence zero difference.

One device supplies both first curves, then we score against each device's second curves. The prediction gets the nutrient identities and these completed histories. The two recipes on the second encounters must match the first two nutrient tuples exactly. No measurement from either second encounter enters a forecast. Neither the order of the two test meals nor a person's identity is a model feature. The design is retrospective, conditioning on eligibility and future availability.

For one contrast, calculate the predicted and observed differences between the alternative and A. Subtract those differences, then take the absolute value. Average over eight times, available recipe pairs within person and the two history directions, then give people equal weight. The **switched** score uses Libre history with Dexcom evaluation and Dexcom history with Libre evaluation. The **same** score uses the same sensor for both. Individual-meal error is the mean of the two absolute errors at each time with identical pair weights. A appears repeatedly by design. Errors on levels are errors in each meal's change from its own baseline.

**One primary comparison.** Switched-device difference MAE of Shrink minus Mean, averaged as above. A negative change favors retention. Report the number improving, a descriptive 95% percentile interval with 10,000 bootstrap draws of people using NumPy `default_rng(20261222)` and the range of point estimates after omitting each participant in turn and rebuilding all site means. Bootstrap predictions remain fixed. Resample neither minutes nor meals as independent observations. The interval conditions on labels, protocol, weights and fitted means. It does not account for shared training or model choice. Report the estimate whatever its sign. Compute all contrasts before rounding.

### Secondary and diagnostic comparisons

- Report same and switched scores for all methods on both tasks. For Shrink and Copy report paired changes from Mean, plus switched minus same. Give both history directions separately. Also average the two histories before updating, scoring against the two devices separately then averaging the losses. Avoid scoring a fit to both histories on an artificially smoothed mean outcome.
- Report the primary result for each alternative, all four complete recipes and the earlier baseline. Include the relative order of first and later breakfasts. Describe the absolute disagreement of the two second-device readings for each meal and for their contrast. Report how often time-average contrasts from the same two later meals have different signs, counting a zero on either device as a tie, separate from opposite signs.
- As a history control compare Shrink to the average **loss** of Shrink on the first curves of each other person with two suitable first meals of that pair. Keep site means, target meals and switched sensor direction fixed. Use only first curves, even for donors. Do not date-match, infer traits or link people between studies. This is an imperfect control. The donor contributes to the shared mean and has a different person, sensor instance and schedule.
- For a scalar target contrast at a single minute, let `p_D, p_L` be the two predictions and `y_D, y_L` the two later observations. The paired change in MAE after switching is
  ```text
  (|p_D − y_L| + |p_L − y_D| − |p_D − y_D| − |p_L − y_L|) / 2
  ```
  It equals the intersection length of the prediction interval between `p_D` and `p_L` and the observed interval between `y_D` and `y_L`, signed by the product `(p_D − p_L)(y_D − y_L)`. Check the identity numerically. Report overlap frequency and separate nonnegative favorable and unfavorable magnitudes. Also report the switched-minus-same change in mean squared error. Its pointwise value is exactly the signed product. High device disagreement alone need not produce an observable difference in absolute error. These intervals connect two numbers, with no probability coverage interpretation.
- Provide tests on invented records for chronology, missingness, label isolation, exclusion of test histories from their own reference, weighting and the error identities. Validate the shared retention against the existing JavaScript predictor. Code, aggregate JSON and the figure must rebuild from the pinned archives. No new parameter search or changes after scoring without a labeled amendment.

## Interpretation

The breakfast sequences have near-fixed order, the two devices have different sites and time resolution and the supplied files are preprocessed. Sensor effects, food order, day, drift, baseline choice, behavior and physiology can interact. Neither device measures ground truth plasma glucose or renal glucose. Neither the two sensors nor the three comparisons constitute independent replications. This study cannot identify personalized causal effects, predict individual urinary glucose or recommend what to eat.
