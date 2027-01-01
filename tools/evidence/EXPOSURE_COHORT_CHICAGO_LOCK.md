# Chicago forecasts at the month-18 cutoff

[Eligibility and scoring plan committed before opening follow-up](https://github.com/yj-yu/human-worldmodel/blob/4edb0d0c1a2ade0d8d6df695838209cea772b2e6/tools/evidence/EXPOSURE_COHORT_CHICAGO_PLAN.md)
· [Numerical lock](cohort_chicago_lock.json) · [Scorer](cohort_chicago_score.py)

Of the 221 enrolled, HbA1c was available for 195 at six months,
183 at twelve months and 183 at eighteen months. The two 183-person
sets differ. All three first-year readings were available for 174
(80 program first and 94 usual care first). Months 12 and 18 were
available for 172. Of these, 164 also had complete first-year periods.
They contribute **no** training data to their own predictions.

These are forecasts over the 172 pairs before checking month 24.
All results in the following table are HbA1c percentages. The SD is
variation among point forecasts, not estimated accuracy.

| Information | Mean | SD |
|---|---:|---:|
| Start | 8.7924 | 1.7111 |
| Program-specific common change | 8.2161 | 1.6778 |
| Start fit | 8.4576 | 0.7966 |
| Entry | 8.4838 | 0.8361 |
| Latest | 8.5616 | 1.7773 |
| Two labs | 8.4479 | 1.2172 |
| Update | 8.4491 | 1.2276 |
| Context | 8.4524 | 1.2364 |

Mean radius is 2.059 percentage points. The difference in mean level
between Entry and Update is small, while the predicted spread differs
substantially. An independent least-squares fit deleting each of these
people and augmenting the design by the square root of the penalty
agreed within 7 × 10⁻¹⁴ pp across 860 predictions.

The aggregate model vectors under `illustration_only` are always
separate from the validation loop. No month-24 value was selected
to compute or verify this file. Reproduction uses the two public
[UIC files](https://doi.org/10.25417/uic.24002007.v1) outside the
repository, with rights and attribution as in the [plan](EXPOSURE_COHORT_CHICAGO_PLAN.md).

```bash
python -m tools.evidence.cohort_chicago /data/JNO_data1.csv --through18 /data/JNO_data2.csv
```
