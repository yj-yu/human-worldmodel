# Why the urine workbook cannot validate a daily mass

[Article](https://doi.org/10.12688/f1000research.51114.1) ·
[ElDash, Shaheen & Sabri, Dryad 2021](https://doi.org/10.5061/dryad.k0p2ngf7b) ·
[CC0 archive](https://zenodo.org/records/4495740) ·
[Aggregate checks](cohort_urine_audit.json) · [Code](cohort_urine_audit.py)

**Exclude both periods of this report from urinary glucose mass
calibration and validation.** The archived cumulative values depend on
sample row order within a single time interval. The meaning of the units
also needs clarification. This finding concerns those files and our
ability to use them. It does not establish how the authors produced the
article. The [plasma analysis](EXPOSURE_COHORT_LEVELS.md) uses a different
dataset with explicit times and separate checks.

## Check the axis before fitting

The article describes a 10 mg event in 16 healthy volunteers in the
evening followed by another period in the morning. Collection intervals
are 0–4, 4–8, 8–12 and 12–24 h in each period. We inspected two workbooks,
four sheets each. Each sheet has **one interval**, with 16 distinct
sample numbers. We used the spreadsheets' cached numbers and inspected
cell formulas separately, without executing them. Each comparison is
within one sheet. We never map samples across intervals or periods.

* Each row satisfies D = C / 100, E = B × D and G = F / 1,000.
* In **120/120** adjacent row pairs, the difference of F from the row
  above equals E on the current row (absolute tolerance 10⁻⁷). In seven
  sheets, **105** formulas explicitly add the preceding F to the current
  E. The evening 8–12 h sheet contains static values in F. Its geometric
  summary is in F units. We divide that summary by 1,000 for comparison.
* F starts at the first E for six sheets. There is a nonzero offset in
  each last sheet. We preserve both offsets when checking the archive.
* The article uses g/dL for the cumulative quantity in Table 2, grams
  for collection and in the discussion, and mentions a geometric mean
  in the methods. A concentration and a collected mass differ by a
  volume. **If** B is mg/dL and C is mL, D is dL and E would be mg.
  Scaling E by 1,000 would give grams per collection. This assumption
  still cannot make an accumulation across sample rows a time series.

The table compares numbers on the workbook scale. “Stored” is the
geometric mean of G and its sample SD. “Forward” and “reverse” recompute
the geometric mean of the running sum of E / 1,000 from zero with the
same set of products, changing only their order. The last column is
the ordinary mean of E / 1,000 conditional on the units above.

| Period | h | Paper Table 2 | Stored | Forward | Reverse | Conditional g |
|---|---|---:|---:|---:|---:|---:|
| Evening | 0–4 | 23.5 ± 10 | 23.46 ± 10.16 | 23.46 | 14.29 | 2.56 |
| | 4–8 | 13 ± 7 | 12.89 ± 7.35 | 12.89 | 8.92 | 1.59 |
| | 8–12 | 21 ± 16 | 20.62 ± 15.69 | 20.62 | 15.61 | 2.97 |
| | 12–24 | 69 ± 30 | 68.07 ± 42.00 | 67.85 | 38.91 | 8.29 |
| Morning | 0–4 | 19 ± 22 | 19.05 ± 21.72 | 19.05 | 23.77 | 3.84 |
| | 4–8 | 14 ± 10 | 13.77 ± 10.38 | 13.77 | 15.07 | 2.43 |
| | 8–12 | 9 ± 6 | 9.50 ± 5.96 | 9.50 | 12.89 | 1.48 |
| | 12–24 | 39 ± 16 | 37.59 ± 15.75 | 37.50 | 35.08 | 4.64 |

Several numbers are close, with discrepancies including the last evening
SD. A valid interval mean is invariant to row order. If units, dilution
and complete collections in the same cohort were confirmed, linearity
would allow adding the four arithmetic means without matching people.
The resulting **conditional** sums are 15.42 and 12.40 g. We cannot
establish these conditions from the headers. We cannot infer an
individual total, its SD or an effect of clock time. Do not substitute
these sums for published outcomes, infer misconduct or choose the values
closest to a model. The [earlier scores](EXPOSURE_TRANSFER.md#urinary-glucose)
are kept as a record of the original comparison.

## Recheck

Keep both cumulative workbooks from the CC0 archive in a private
directory outside the checkout. The code verifies both SHA-256 digests.
Install NumPy, openpyxl and pytest. No workbook or sample row is distributed.

```bash
python -m tools.evidence.cohort_urine_audit /outside/visits
python -m pytest -q tests/test_cohort_urine_audit.py
```
