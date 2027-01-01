# A matched reference helps in the mean. A fixed half adjustment does better.

[Design 63f7e4f9](EXPOSURE_REFERENCE_PLAN.md) · [Predictions 92039685](EXPOSURE_REFERENCE_LOCK.md)
· [Per-time errors and all starts](exposure_reference_score.json)
· [Scoring code](exposure_reference_score.py) · [Separate extension](EXPOSURE_REFERENCE_LATE_PLAN.md)

We used two early test-formulation plasma means and the full measured
reference from the same study. The 17 later test means through 24 h
were withheld numerically until the forecasts were committed. All
matched exactly in time, all were positive, none required imputation.
These are two historical crossover studies of fasting healthy adults
taking oral empagliflozin. They cannot establish individual prediction,
bioequivalence, activity in a target tissue or safety.

## Results after 2 h through 24 h

Average over times within a study, then over the two studies equally.
Bias is predicted minus observed. MAE and bias use ng/mL. The percentage
is MAE divided by the largest available test mean through 24 h in the
same study. The factor is exp(mean absolute log ratio), best at one.
The last two columns split the MAE by time.

| Prediction | MAE | Bias | % of peak | Factor | ≤6 h | >6 h |
|---|---:|---:|---:|---:|---:|---:|
| Learned 0.7454 | 3.188 | +2.162 | 1.051 | 1.0273 | 4.746 | 1.692 |
| Fixed half | 2.904 | +2.015 | 1.041 | 1.0267 | 4.430 | 1.461 |
| No adjustment | 4.165 | +1.774 | 1.575 | 1.0462 | 6.281 | 2.140 |
| Full adjustment | 4.013 | +2.335 | 1.326 | 1.0390 | 5.526 | 2.536 |
| Copy reference | 5.108 | −4.888 | 1.641 | 1.0353 | 8.973 | 1.348 |
| Reference × early ratio | **2.897** | +0.660 | 1.044 | 1.0324 | 4.030 | 1.795 |
| Early empirical mean | 3.680 | +2.564 | 1.229 | 1.0360 | 5.437 | 1.997 |

Both partial adjustments passed the two prespecified comparisons against
no adjustment and direct copying, on both normalized and log errors.
The learned rule lost on both measures to fixed half and on normalized
MAE to the scaled reference. Bias in absolute terms was larger than
without adjustment. The simplest copy had the lowest MAE after 6 h.
Only the unadjusted model and early empirical mean can operate without
the later reference readings.

| Test formulation | n times | Learned MAE | Half | Unadjusted | Copy | Scaled | Full | Empirical |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| [Chen 10 mg](https://pubmed.ncbi.nlm.nih.gov/32498113/) | 9 | 1.027 | 1.365 | 2.380 | 1.429 | 1.388 | 1.310 | 1.269 |
| [Jiang 25 mg](https://pubmed.ncbi.nlm.nih.gov/37521035/) | 8 | 5.349 | 4.444 | 5.950 | 8.788 | 4.406 | 6.716 | 6.090 |

* In Chen, learned adjustment reduced the absolute error at all nine
  times vs unadjusted. At 4 h a shortfall of 5.77 fell to 3.34.
  Half still had slightly less log error (1.0227 vs 1.0229).
* In Jiang it won at three of eight times. It repaired most of the
  excess at 2.5 h (+11.98 to −4.81) and 3 h (+15.79 to +9.60),
  but raised the 6 h excess from 3.02 to 8.88. Even at 24 h two
  different mistakes nearly cancel. The physical estimate is 21.76
  against 25.00. The measured reference is higher than its physical
  estimate (24.40 vs 20.35), which lifts the test projection to
  24.91. The scaled reference beats the learned rule on both scores.
* Moving each later arm together by −3%, 0 or +3% independently by
  study gives **40 of 81** wins on all four inequalities for the
  learned coefficient, **51 of 81** for half. These settings probe
  coherent reading errors. They are neither independent replications
  nor a probability of success. A second reading of the same Jiang
  reference figure through 24 h differed by 0.028 ng/mL on average
  (absolute), maximum 0.0554, across 13 positive points. Agreement
  with a plot does not quantify experimental or sampling error.
* The two matched alternative starts still passed. Either mixed pair of
  starts failed for both rules. Sharing a model error between arms can
  make a correction look portable. In the test arms the two starts
  differed **9.55× and 9.06×** in the 24 h slow-pool amount, with
  under 0.5% difference in cumulative parent urine. There are no
  observed amounts for those states here. Neither adjusted plasma
  points nor a good venous fit identify them. Keep both solutions
  visible, preserve mass in each and leave the default unchanged.

## Scope and verification

The coefficient fits log residuals in three different fifth-day studies.
Half was chosen after inspecting those development cases. We knew
the reference curves, other related outcomes, some summaries and the
Jiang figure before this test. The [lock](EXPOSURE_REFERENCE_LOCK.md)
describes the two-start deviation discovered before scoring. The
count fields in Chen are 30 for reference and 29 for test, with 29
completers reported in the abstract. Jiang has 27 per profile.
No participant data or SD-based precision weights enter the scores.
This numerical holdback and small descriptive comparison cannot
replace independent validation in a new study.

```sh
python -m tools.evidence.exposure_reference_score
# After fetching the digest-checked curation as in the lock
python -m tools.evidence.exposure_reference_score --sources /tmp/reference-means
python -m pytest -q tests/test_exposure_reference*.py
```

The archived forecasts and scored means adapt Alejandro, Elias, Babaeva
and König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677)
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The derived tables use the same license. Source units are mol/m³,
converted by 450910 to ng/mL. Decimal places support reproduction of
the calculations, not greater resolution in the original figures.
