# Do joint demographic cells in the virtual cohort describe baseline measurements?

This **retrospective** extension of the [generator check](EXPOSURE_COHORT_FIT.md)
is specified before scoring cross-classified cells. The original marginal
results, masked fasting predictions and the later survey screening check
are known. No model will be refitted to these results. A comparison of
baseline measurements cannot validate a drug response or support a
biological interpretation of a US self-reported category.

## Question and fixed design

A simulator can generate thousands of people in any cell. How much of
the much smaller independent-period survey actually supports comparing
those cells? Does adding the US survey grouping to age and recorded sex
improve predictions of group means and **differences**?

* Reuse the frozen [generator](cohort_validation.py), training standard
  deviations and the same 2021–23 [NHANES](https://wwwn.cdc.gov/nchs/nhanes/continuousnhanes/default.aspx?Cycle=2021-2023)
  analysis. Main denominator 383 adults with phlebotomy weights, fasting
  denominator 201 adults with fasting weights. Use height, BMI, eGFR,
  HbA1c and years since diagnosis for the first, FPG for the second.
  The same age, adult-onset, laboratory and anthropometric limits apply.
* Cross age (20–44, 45–64, 65–79), recorded sex (F, M), and the
  five [recruitment categories](../../src/human_worldmodel/trials/generator.py)
  in all three pairs and in the single three-way table. Also report
  each one-way margin as context. Do not pool survey releases,
  collapse labels, merge adjacent bins or infer missing measurements.
* Keep a cell in an analysis only with at least 30 observations **and**
  Kish effective size at least 20. This is a research filter. No claim
  that a cell meets NCHS publication standards. No real cell means,
  signed contrasts, survey rows or exact cell counts will be saved.
  Report counts of retained cells, total possible cells and fractions
  of survey weight covered. The demo may mark which bins support a
  check. Apply no filter to purely synthetic cells. Keep empty
  simulated cells empty and warn about simulated counts below 30.
* For each later demographic record, draw 512 baseline replicates in
  each of the three existing modes using matched innovations at seeds
  240401 and 240402. Average the replicates first, then average with
  the survey weights within each cell. Compare joint with pooled
  (no group term) and unconditional independent marginals. These
  are conditional measurement forecasts given demographics. The
  earlier generation of age and recorded sex is not being scored.
* Divide absolute errors by each measurement's training SD. The
  **main metric** is the mean absolute error of all unordered
  within-table differences of supported cell means in the four
  crossed tables. Pool the errors over measurements, tables and
  pairs, equal weight per error. Exclude tables with fewer than two
  supported cells. Report the number of terms, corresponding mean
  errors and separate main and fasting results. Report `null` for
  any empty comparison. Report one-way results separately.
* Also score contrasts that hold the other crossed axes fixed,
  changing only the survey category. A useful group term would need
  lower main and category-only errors than both competing modes,
  on both seeds. No decision if the category-only check is empty.
  Report how often a single three-way cell is independently
  checkable. No inferential test. The contrasts reuse the same
  sample, survey observations are clustered, sparse cells are
  selected, and replicates only test numerical sensitivity. A
  smaller discrepancy here is descriptive, never a clinical gate.

## Interpretation in the simulator

Use the same synthetic records for the display, the numerical screen
and allocation. Stratifying after baseline screening changes the
composition. The display uses paired drug-minus-placebo effects and
steady-state exposure. Decomposing a modeled contrast into input
contributions explains the equations. It does not estimate causal
effects, compare real clinical subgroups or validate a treatment.
