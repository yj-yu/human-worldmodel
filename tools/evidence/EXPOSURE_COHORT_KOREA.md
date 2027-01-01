# Can a synthetic trial predict who crosses an HbA1c threshold?

[Analysis plan c51344de](EXPOSURE_COHORT_KOREA_PLAN.md) · [Estimates locked at 031c2b1a](EXPOSURE_COHORT_KOREA_LOCK.md) · [Reader](cohort_korea_outcomes.py) · [Scores](cohort_korea_score.json) · [Exploratory diagnostics](EXPOSURE_COHORT_KOREA_DIAGNOSTICS.md)

**Retrospective check, two Korean studies, 397 participants in the
reported analysis sets.** Neither study trained the model. They were
public when the plan was written. These are two similar designs with
potentially overlapping settings. They cannot establish clinical validity,
accuracy for identifiable people, or a general effect of country or race.

The control-only calibration **failed** the primary transfer test. For
strict HbA1c below 7%, mean absolute error (MAE) went up from 4.635 to
4.837 percentage points (pp) of participants. Lee worsened and Lim
improved. Error in active minus control differences rose in both. Keep
the original background for exploration. Calibrating a spread using
other control arms is insufficient evidence that we know how broad each
arm's response will be in another trial.

## What went into the check

| Article | Trial and reported populations (control / 10 / 25 mg) | Week 24, before switches |
|---|---|---|
| [Lee et al., 2026](https://doi.org/10.1111/dom.70386) | [NCT05566028](https://clinicaltrials.gov/study/NCT05566028), 56 / 57 / 58 | [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC12890737/), efficacy text and Fig 3, full analysis set with last observation carried forward, primary ANCOVA |
| [Lim et al., 2026](https://doi.org/10.1111/dom.70669) | [NCT07076056](https://clinicaltrials.gov/study/NCT07076056), 76 / 76 / 74 | [Full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC13146161/), Table 2, Fig 1G, supplement Fig S3A and Table S2. Repeated measures model for changes, missing targets treated as nonresponse |

In both studies the comparison adds empagliflozin to metformin and
sitagliptin. The simulator lacks a sitagliptin or formulation term,
run-in, differential loss, rescue and changes to background therapy.
Lee reports three controls receiving rescue in the treatment period.
Lim censors post-rescue HbA1c for the primary estimand. Response
percentages and adjusted changes have different observation rules.
The [baseline match](EXPOSURE_COHORT_KOREA_LOCK.md) meets all 13
reported targets per study (maximum absolute error below 10⁻⁷).
Many different patient distributions satisfy the same constraints.

Percentages below are **printed** figure labels. We read the three
week-24 bars per target in legend order, transcribed the labels,
checked all 12 digit sequences against OCR, and compared the Lim active
<7% values to the text. OCR lost some decimal points. The graphic
determines punctuation, panel and assignment. The higher resolution
[Lim PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC13146161.1/PMC13146161.1.pdf)
confirmed Fig 1 panels C, D and G. No bar heights, imputed counts,
extension period or composite response definitions enter the scores.
The reader pins the source versions and checks selected labels and
tables. Transcription still warrants independent review.

## Absolute and relative performance

Error is prediction minus observed. The original model uses zero drift
and residual SD 0.60 pp of HbA1c. The trained alternative uses a mixture
of four historical control shifts and SD 0.39. These SDs are working
assumptions. Errors below have units of pp **of participants**.

| Study | Arm | Observed <7% | Original error | Trained error | Observed <6.5% | Original error | Trained error |
|---|---|---:|---:|---:|---:|---:|---:|
| Lee | Control | 21.4% | −4.231 | −7.003 | 3.6% | +1.460 | −1.116 |
| Lee | 10 mg | 47.4% | −5.288 | −4.457 | 21.1% | +0.300 | −1.786 |
| Lee | 25 mg | 43.1% | +2.488 | +3.717 | 17.2% | +7.249 | +5.539 |
| Lim | Control | 25.00% | −3.876 | −6.207 | 6.58% | +0.067 | −3.048 |
| Lim | 10 mg | 53.95% | −6.830 | −4.834 | 18.42% | +7.284 | +5.754 |
| Lim | 25 mg | 55.41% | −5.099 | −2.803 | 13.51% | +15.343 | +14.289 |

One vote per study. Each arm contributes once to its study mean. The
gap metric averages two active comparisons per study, each against the
same control. Root mean squared error (RMSE) takes the square root
after averaging squared errors. The two endpoints and two comparisons
are correlated.

| <7% | Arm MAE | Signed mean | RMSE | Gap MAE linked | Common mean | Independent |
|---|---:|---:|---:|---:|---:|---:|
| Lee original | 4.002 | −2.344 | 4.166 | 3.888 | 4.046 | 3.828 |
| Lim original | 5.268 | −5.268 | 5.406 | 2.088 | 1.072 | 1.631 |
| Both original | 4.635 | −3.806 | 4.826 | 2.988 | 2.559 | 2.730 |
| Lee trained | 5.059 | −2.581 | 5.251 | 6.633 | 8.203 | 6.853 |
| Lim trained | 4.615 | −4.615 | 4.822 | 2.389 | 5.425 | 2.820 |
| Both trained | 4.837 | −3.598 | 5.041 | 4.511 | 6.814 | 4.836 |
| Shifts only | 3.710 | −2.486 | 3.912 | 3.405 | 2.572 | 3.176 |
| SD only | 6.064 | −5.265 | 6.611 | 6.127 | 8.889 | 6.533 |

* Linking each baseline to its own simulated effect **fails** to beat
  both a common change and the product of marginals with the original
  background. It **passes** under the trained background. Even that
  linked model has larger gap MAE than all three original models.
* Training lowered active-arm MAE from 4.926 to 3.953 pp and worsened
  control MAE from 4.054 to 6.605. The Lim 25 mg gap error of −1.222 pp
  before training hides errors of −5.099 and −3.876 pp. A contrast can
  cancel much of an absolute miss.
* Changing only the shifts gives smaller arm errors but larger gap errors.
  We do not select it after seeing these results. At the secondary
  threshold of 6.5%, original and trained arm MAEs are 5.284 and 5.255,
  gap MAEs 7.361 and 8.366. Results include every case in the archive.
* The largest miss is Lim 25 mg below 6.5%. The model puts 21.46% in
  **[6.5%, 7%)**, versus 41.90% by subtraction of the two reported
  rates. A uniform shift cannot repair both errors. Raising the <7%
  estimate by shifting all outcomes down also raises the already high
  estimate below 6.5%. Two cumulative probabilities alone do not
  identify a distribution, residual correlation or mechanism.

## Continuous changes against control

The table uses direct adjusted differences and published 95% confidence
intervals. These intervals describe estimates in the trial, not model
prediction intervals. The last two columns refer to fasting plasma glucose.

| Study | mg | Observed HbA1c, pp [95% CI] | Model | Observed FPG, mg/dL [95% CI] | Model |
|---|---:|---:|---:|---:|---:|
| Lee | 10 | −0.7 [−1.0, −0.4] | −0.598 | −32.2 [−41.4, −23.1] | −23.15 |
| Lee | 25 | −0.8 [−1.1, −0.5] | −0.677 | −32.6 [−42.0, −23.1] | −26.22 |
| Lim | 10 | −0.54 [−0.78, −0.29] | −0.615 | −27.84 [−37.93, −17.75] | −23.80 |
| Lim | 25 | −0.61 [−0.85, −0.36] | −0.694 | −30.00 [−40.13, −19.87] | −26.86 |

HbA1c MAE is 0.0958 pp versus 0.0925 for constant −0.71 pp and 0.6625
for zero. Underestimation of reductions in Lee and overestimation in
Lim largely cancel in mean bias (+0.0166). The model underestimates
the FPG decrease in all four comparisons, MAE 5.653 mg/dL. Lim Table 2
labels its uncertainty for arm changes as SE despite a reference to SD
in the text. We use the table. All Table 2 arm subtractions agree at
the displayed precision. For Lee the text provides direct changes versus
control. Figure 2 panel lettering appears reversed relative to the
caption. No coordinates or rounded endpoints were read off those curves.

### Baseline HbA1c

Lee reports a split at 8.5%, so it cannot answer the planned comparison.
Lim reports printed numbers in Fig 1C,D rather than in a main table.
Use the methods and figure caption (<8%, ≥8%). A results paragraph
places equality on the other side. Treat this figure comparison as
descriptive. In the 25 mg upper group the displayed changes subtract to
−0.91, the printed contrast is −0.92. We retain the direct contrast.

| Lim | <8% observed ± SE | Model | ≥8% observed ± SE | Model | Upper minus lower, observed / model |
|---|---:|---:|---:|---:|---:|
| 10 mg | −0.44 ± 0.13 | −0.586 | −0.74 ± 0.27 | −0.690 | −0.30 / −0.105 |
| 25 mg | −0.48 ± 0.13 | −0.661 | −0.92 ± 0.27 | −0.779 | −0.44 / −0.118 |

### Sensitivity to recruiting a different population

| Scenario | HbA1c MAE | FPG MAE | Original <7 arm / gap MAE | Trained <7 arm / gap MAE |
|---|---:|---:|---:|---:|
| Primary | 0.096 | 5.65 | 4.635 / 2.988 | 4.837 / 4.511 |
| Means and renal margin | 0.095 | 5.68 | 4.876 / 3.013 | 5.144 / 4.282 |
| Screen only | 0.091 | 3.69 | 12.267 / 5.705 | 12.535 / 4.437 |
| New seed | 0.096 | 5.30 | 4.595 / 2.915 | 4.825 / 4.664 |
| Pooled generator | 0.096 | 5.60 | 4.622 / 2.950 | 4.830 / 4.552 |
| Direct FPG | 0.107 | 6.51 | 5.054 / 3.616 | 5.360 / 2.606 |

Matching the population matters for this particular rate endpoint.
Different scenarios rank differently for FPG and for arm differences.
No numerical comparison is a dosing recommendation or validates real
individual predictions.

## Reproduction

```bash
python -m tools.evidence.cohort_korea_score
python -m pytest -q tests/test_cohort_korea*.py

# Optional source and forecast recheck, outside version control
public_dir=$(mktemp -d)
python -m tools.evidence.cohort_korea_score --folder "$public_dir" --download
python -m tools.evidence.cohort_korea --folder "$public_dir"
```

The publications are [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/).
The repository includes derived aggregate numerical results and links.
Source documents, graphics and identifiable data are excluded.
