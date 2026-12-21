# Water today, a glucose challenge tomorrow

[Analysis plan before fitting](https://github.com/yj-yu/human-worldmodel/blob/e543ffb9308f6d04f9e03da4a71b7b5b8bea80ac/tools/evidence/OVERNIGHT_PROTOCOL.md) · [All results and coefficients](overnight_results.json) · [Independent check](overnight_check.py) · [Korean training plan](../../docs/35-training-plan.md)

**A large average effect of two drinking policies was easy to predict. The exact prescription did not improve the prediction for an unseen person.** In a separate comparison an update with measured morning hydration reduced glucose error at one hour but increased it over the available two-hour trajectory. Restriction to complete cases changed the direction. This small public crossover is useful for testing which predictions can be made at each time.

![Forecast error for urine osmolality and for the time course of serum glucose](overnight.svg)

## The test

[Carroll and colleagues](https://doi.org/10.1152/japplphysiol.00771.2018) studied 16 healthy adults twice in random order. Following three days of monitoring and an hour in a heat tent, the study assigned a low-water policy (H) or a rehydration policy (R). Participants had restricted food choices and a salt-containing sandwich. They could drink extra water in R. The following morning included urine and blood sampling and a 75 g oral glucose tolerance test. Each policy was observed once per person, on separate days, 5–35 days apart between periods. The original study found no significant trial × time effect for glucose. Our secondary analysis tests prediction in held-out people. It does not reestimate the published analysis of variance.

We retain the direction **R minus H** throughout. At the end of heat exposure the mean prescribed volumes were 3.041 and 0.216 L, or 42.70 and 3.03 mL per kg of pre-heat mass. The gap ranged from 30.27 to 51.94 mL/kg. It partly reflects lean mass and heat losses. Actual intake can differ. Only the assignment to two policies was randomized. A regression on the size of the gap does not identify an effect per liter.

Remove both visits of one person. Fit on the other complete pairs for that outcome. Predict the excluded person's contrast from the training mean or from one slope through zero against the prescription gap. Zero predicts no difference. Error is the mean of absolute paired errors, with equal weight for each person. A model that assigns everyone the same predicted contrast can perform well when the mean dominates individual variation. Each time point has its own training support.

## Primary result

The workbook has day 5 means of 966.13 and 533.26 mOsm/kg for H and R. The paired difference averaged −432.87 mOsm/kg. This is **total urinary particle concentration per kilogram of solvent**. It gives no mass of glucose and no voided volume.

| Held-person prediction | MAE, mOsm/kg | Assumptions |
|---|---:|---|
| Zero | 432.87 | No policy difference |
| Mean of other people | 123.98 | Same effect for everyone in a fold |
| Prescription gap | 154.73 | One coefficient, zero intercept |
| Gap and heat loss | 149.70 | Second coefficient penalized |
| Gap and free intercept | 131.47 | Two unpenalized coefficients |

The preselected gap model increased MAE by **30.75 mOsm/kg**. Seven people improved and nine worsened. Dropping one person and repeating the entire evaluation gave a range from +19.59 to +43.52. Keeping the held-out errors fixed and resampling people gave 95% percentile limits [+0.81, +59.64]. Fitting again inside 10,000 resamples, with all copies of a scored person excluded, gave **[−15.23, +67.49]**. This is insufficient evidence of either a reliable benefit or a reliable harm. The more stable-looking interval ignores how other people affect each training fit.

A useful diagnostic is the direction of the slope. The through-zero estimate is −10.50 mOsm/kg per mL/kg. With an intercept it is +3.11 (correlation +0.152). A large separation between the two policies can drive the first slope even when the *size* of the prescribed gap is a poor predictor of the *size* of the response. Holding out the four smallest gaps gave MAEs of 70.79 for the training mean and 138.64 for the slope. At the four largest gaps these were 155.70 and 232.44. Those are small, selected subsets.

## Secondary outcomes

| Morning target | Pairs | Mean R−H | Zero MAE | Mean MAE | Dose MAE |
|---|---:|---:|---:|---:|---:|
| Mass change, percentage points | 16 | +1.64 | 1.69 | 1.01 | 0.93 |
| Mass change, kg | 16 | +1.19 | 1.22 | 0.75 | 0.69 |
| Urine specific gravity | 16 | −0.0115 | 0.0115 | 0.0038 | 0.0049 |
| Serum osmolality, mOsm/kg | 15 | −10.07 | 10.07 | 3.22 | 2.13 |
| Serum glucose, mmol/L | 16 | −0.133 | 0.328 | 0.314 | 0.320 |
| Serum insulin, pmol/L | 16 | +1.56 | 8.85 | 9.44 | 9.32 |
| Plasma copeptin, pmol/L | 16 | −15.58 | 28.04 | 24.20 | 23.96 |

Subtracting day 4 from day 5 within each visit yields a different question. For urine osmolality there were 15 complete pairs and the mean and dose errors were 163.45 and 185.38. For serum osmolality they were 4.06 and 4.16. The apparent benefit for the unadjusted serum value disappeared. Time 0 can follow a biopsy in a subset of people, which particularly affects interpretation of copeptin.

| After glucose, available pairs | Paired measurements | Zero MAE | Mean MAE | Dose MAE |
|---|---:|---:|---:|---:|
| Serum glucose, mmol/L | 124 | 0.892 | 0.916 | 0.919 |
| Serum osmolality, mOsm/kg | 77 | 8.425 | 3.659 | 3.414 |
| Serum insulin, pmol/L | 78 | 56.32 | 58.85 | 58.66 |

These comparisons use each outcome's available paired times. The following test needs additional measurements and its references are recalculated on that smaller set.

## Updating a forecast

The morning state contains paired differences in urine osmolality, fasting serum osmolality and mass change. Each coordinate is scaled as [planned](OVERNIGHT_PROTOCOL.md). We learn how the prescribed gap predicts these three coordinates and how observed morning state predicts glucose at each later time. For the sealed forecast the two linear stages reduce algebraically to one effective slope. A more detailed state cannot by itself create extra information about the test person. An update can bring new information, provided the measurements are available.

| Method | 60 min, 15 people | Available times, 15 people | All eight times, 13 people |
|---|---:|---:|---:|
| Predict zero | 1.145 | 0.872 | 0.892 |
| Training mean | 1.086 | 0.910 | 0.950 |
| Direct prescription slope | 1.069 | 0.912 | 0.954 |
| Sealed overnight forecast | 1.058 | 0.905 | 0.952 |
| Replace predicted hydration with measured | 0.985 | 0.956 | 0.911 |
| Carry fasting glucose difference forward | 1.005 | 0.840 | 0.851 |
| Fasting difference plus increments from measured hydration | 0.806 | 0.898 | 0.872 |

All entries are MAE in mmol/L. The available-time and complete-case columns contain 116 and 104 paired measurements. Average over times within person first. The complete-case analysis refits the model after applying its stricter eligibility rule. The sign of the change from the hydration update is sensitive to that choice (+0.052 vs −0.042). Carrying the fasting contrast forward was competitive. The apparent advantage of adding hydration at 60 minutes did not extend to the full two hours. No measurement arrival times were supplied. The rows using measured inputs assume they are available before scoring. These are exploratory checks, with many endpoints and few people.

## Reconciliation with the paper

- The volume worksheet labels H as 0.3 mL/kg. The workbook notes, paper and [data description](https://researchdata.bath.ac.uk/547/) state 3 mL/kg. Dividing recorded liters by pre-heat weight gives 2.96–3.13 mL/kg. We used recorded liters exactly. One listed heat loss differs from the pre/post difference by 0.033 kg. Only the latter enters the prespecified heat-loss diagnostic.
- The [article, Table 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC6397405/#T3) gives day 4 and 5 means of 554 and 965 for H, 419 and 532 for R. The numeric workbook cells give 524.98 and 966.13, 428.44 and 533.26, with one day 4 R value missing. Within-visit changes from available workbook pairs average +441.15 and +93.40, close to the printed +442 and +93. The day 4 discrepancy remains unresolved. No participant was removed or value changed to match the paper.
- The first available fasting sample, using the optional pre-biopsy value if present, reproduces the paper's rounded glucose means (5.10, 5.02) and insulin means (27.09, 27.62). This was an additional **source audit only**. All fitted targets and updates use the planned common time 0 (glucose 5.244, 5.111 and insulin 29.59, 31.15). Those are different estimands.
- All paired outcome analyses above follow the frozen design. Additional audit summaries have no path into training. We do not insert any fitted coefficient into the main simulator. The dataset lacks repeated visits within policy, timed urinary glucose collection and concurrent glucose excretion.

## Reproduction

Source and license are [Harriet Carroll, University of Bath, 2018](https://doi.org/10.15125/BATH-00547), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The paired contrasts, fitted coefficients, predictions, figure and diagnostics are our adaptations. No raw data are redistributed and no endorsement is implied. Run from the repository root with Python 3.12, NumPy 2.5.5 and openpyxl 3.1.5. The [reader](overnight_data.py) requires the source hash and rejects input inside the checkout.

```sh
work=$(mktemp -d)
curl --fail --location 'https://researchdata.bath.ac.uk/547/1/Dataset_glycemia%20-%20to%20publish.xlsx' --output "$work/visits.xlsx"
python tools/evidence/overnight_study.py "$work/visits.xlsx" --check
python tools/evidence/overnight_check.py "$work/visits.xlsx"
python tools/evidence/overnight_figure.py --check
pytest -q tests/test_overnight.py
```

Use `--write` on the study script to regenerate the [full record](overnight_results.json). It includes arm means, per-time sample counts, all listed methods, day 4 sensitivities, coefficients refit for demonstration and code hashes. Validation errors use separate held-out predictions.

The [independent calculation](overnight_check.py) reads numeric worksheet XML directly, uses augmented least squares, and draws indices instead of working with participant multiplicities. It matched 424 summary entries for the primary comparison and glucose updates within 5.1 × 10⁻⁹. Altering a held-out person's morning results left that person's day 4 predictions unchanged. Altering later glucose results left both their forecast and their time-0 updates unchanged. These checks concern implementation and information flow. They cannot establish clinical validity.
