# Estimating the volume of a second timed collection

[Analysis plan in git](https://github.com/yj-yu/human-worldmodel/blob/9e06deb306ef18b97095ffe9f60c2b6f1ace9bf7/tools/evidence/SECOND_COLLECTION_PROTOCOL.md) · [Primary results](second_collection_results.json) · [Exploratory median fits](second_collection_median.json) · [Water balance](WATER.md)

**Knowing the first interval helped only a little.** In 1,134 adult NHANES
exams with a second timed collection, adding the first interval reduced mean
absolute error (MAE) from 69.135 to 68.401 mL. The improvement missed the
2 mL target. Carrying the first mL/min forward gave 78.300 mL MAE, higher
than the 65.379 mL for a constant 0.8 mL/min. These results give no reason
to replace the renal model's background parameter.

## What the prediction means

The question is conditional on a **known wait between two attempts**.
Its value becomes available when the second attempt takes place. The endpoint
is the amount in the second cup in mL. A first low-volume specimen can
trigger a request for more urine at the examination center. People giving
a second sample are highly selected. Intake, incomplete emptying, residual
fluid, events between attempts and the recall error of the pre-exam void
time can all matter. We observe no ureteric jets or urinary glucose in this
comparison. The wait itself can depend on how the participant feels.

The two times are URDTIME1 and URDTIME2, the amounts URXVOL1 and URXVOL2.
Use the first two attempts in this order, and keep a recorded zero at the
second attempt. Require both times and first volume to be positive. Do not
use the third attempt, pool consecutive volumes, or recover volume from a
rounded rate. The [NCHS codebook](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_UCFLOW.htm)
uses pooled collections for analyte concentrations. The [2016 laboratory
manual, chapter 4](https://wwwn.cdc.gov/nchs/data/nhanes/public/2015/manuals/2016_MEC_Laboratory_Procedures_Manual.pdf)
describes repeat requests after an inadequate specimen.

| Period | Adults with positive exam weight | Eligible pairs | Use |
| --- | ---: | ---: | --- |
| [2009–10](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2009/DataFiles/UCFLOW_F.htm) | 6,360 | 853 | Training |
| [2011–12](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2011/DataFiles/UCFLOW_G.htm) | 5,615 | 940 | Training |
| [2013–14](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2013/DataFiles/UCFLOW_H.htm) | 5,924 | 1,332 | Training |
| [2015–16](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2015/DataFiles/UCFLOW_I.htm) | 5,735 | 890 | Interval calibration and temporal check |
| [2017–March 2020](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_UCFLOW.htm) | 8,965 | 1,134 | Final test |

The [cohort builder](second_collection_data.py) checks every input file
and unique keys before joining within release. Exclusion counts appear
in the results. In all periods the separate zero-first group with a valid
interval pair was too small to report. The 2017–18 data are part of the
combined release. The earlier [background rate analysis](WATER.md) had
already used a marginal summary of that release. The current paired question,
split and criterion were fixed in git before the new extraction.

## What the losses show

Each row uses the same 1,134 targets. The typical target is skewed. The
median is 81 mL and the mean is 110.84 mL. Bias is prediction minus recorded
volume. All errors are in mL. Width is mean interval width in mL. Coverage
uses the 80% nominal interval calibrated on 2015–16.

| Model | MAE | RMSE | Bias | Coverage | Width |
| --- | ---: | ---: | ---: | ---: | ---: |
| Wait | 70.89 | 86.22 | 9.23 | 78.7% | 185.2 |
| Wait and first mL | 69.14 | 84.64 | 7.08 | 80.2% | 183.5 |
| Wait, first mL and first interval | 68.40 | 84.09 | 6.08 | 80.3% | 183.0 |
| 0.8 mL/min | 65.38 | 90.06 | −20.12 | 80.1% | 182.8 |
| Training median of second rates | 65.09 | 90.40 | −22.15 | 80.1% | 183.6 |
| First mL/min | 78.30 | 112.23 | −72.98 | 81.4% | 182.6 |
| First rate limited to 0.2–3 | 75.82 | 110.34 | −70.15 | 81.3% | 181.7 |

The paired change was −0.456 mL in 2015–16 and −0.734 mL in the final
sample. Of the latter, 608 improved and none tied. A 5,000-draw resampling
of the 49 masked survey units in 24 strata gave a central 95% stability
range from −1.099 to −0.379 mL. It holds model fits fixed. Examination
weights applied at scoring yielded −0.313 mL. The primary score uses equal
weights among observed pairs. These results do not estimate national
performance.

All test second volumes were positive. Requiring both intervals to span
at least 15 minutes kept 1,131 and gave −0.727 mL. Splitting the known
wait at 60 and 120 minutes gave +0.041 mL (92), −0.763 mL (535), and
−0.844 mL (507). These are descriptive checks.

### Loss choice after the primary result

The training objective was squared error with ridge regularization. The
history fit led on RMSE, while the simple training median of second rates
gave the lowest MAE among the seven fixed comparisons. We therefore also
fit **unpenalized median regressions after seeing both evaluations**.
They used the same columns, training rows and nonnegative prediction floor.
A dual linear program checks stationarity, bounds and the primal–dual gap
of the unconstrained linear fit before flooring. MAE for volume and history
was 64.00 and 63.74 mL in 2015–16, then 62.35 and 61.83 mL in the test
sample. The latter history fit underpredicted by 25.87 mL on average.
The exploratory analysis changes both loss and regularization. It uses
a known test set and cannot change the primary decision.

## Refitting on the device

The [browser reference](collection_browser.py) retains one 7 × 7
cross-product matrix for each of the three training releases F, G and H
and one from calibration release I. Each matrix is the sum of outer
products of (1, W/60, log(W/60), log(1+V), V/100, log(T/60), Y).
W and T are the second and first intervals in minutes, V and Y the first
and second volumes in mL. No matrix comes from final test release P.

The [browser fit](../../src/human_worldmodel/studio3d/assets/hwm_collection_fit.js)
adds the chosen training matrices, recovers means and covariances and
solves for standardized slopes by Cholesky factorization. The intercept
uses the training means. The default penalty 0.01 and all three training
releases reproduce the corresponding prespecified coefficients. Arbitrary
training subsets and penalties are for exploration. The fixed scores on
P never update during refitting.

Given the full coefficient vector padded with zeros for omitted features
and a final −1 for the outcome, the quadratic form of that vector against
a cross-product matrix is the residual sum of squares. This gives exact
**raw** RMSE on training rows and on I. A zero floor changes the errors
of individual rows and cannot be recovered from those moments. Therefore
the interactive RMSE uses raw estimates, the volume display floors at
zero, and only the locked comparison reports MAE, clipped RMSE and
interval performance on P. Comparing many penalties against I turns it
into tuning data.

The optional local verification compares 10 × 1,134 locked estimates in
JavaScript and Python, then checks 36 fits of three model sizes, three
training selections and four penalties. It passes the local observations
to Node over standard input without saving them in the site.

## Reproduction

Use a fresh external directory. The analysis used Python 3.12, NumPy
2.5.5, pandas 2.3.3 and SciPy 1.18.1 (the last only for the exploratory
fit). The optional download contacts the NCHS public data library. Keep
the ten XPORT files outside the repository. No participant rows or
record-level predictions are included.

```sh
export HWM_SECOND_COLLECTION="$(mktemp -d)"
python -m tools.evidence.second_collection "$HWM_SECOND_COLLECTION" --fetch --check
python -m tools.evidence.second_collection "$HWM_SECOND_COLLECTION" --median --check
python -m tools.evidence.collection_browser "$HWM_SECOND_COLLECTION" --check --verify
python -m pytest -q tests/test_second_collection.py
```

[Code and published precision](second_collection.py) use nine decimal
places in the stored summaries. Median regression can have more than one
optimum, so use the same solver for coefficient-level replication. Tests
include independent ridge fitting by augmented least squares, withheld
outcome changes, calibration-only changes and an empty sampling cluster.
