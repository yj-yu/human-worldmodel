# The fitted renal fraction failed in three further registrations

[Design d4a63042](EXPOSURE_URINARY_TRIAL_PLAN.md) ·
[Predictions 63a84dd4](EXPOSURE_URINARY_TRIAL_LOCK.md) · [Frozen field reader](exposure_urinary_trial.py)
· [Outcome reader](exposure_urinary_trial_score.py) · [All residuals](exposure_urinary_trial_score.json)

A renal split that improved a [five-publication comparison](EXPOSURE_HORIZON.md)
should **not** be adopted. In 12 registered geometric means, the plasma
area helped the original model. The lower learned fraction then removed
too much urinary parent, especially after multiple events. Even the
better calculation missed a group by almost seven percentage points.

## What was held back

We reviewed designs and AUC fields, fixed the code and forecasts for
the registered outcomes and subsequently opened the urinary percentage
fields for this analysis. The original public documents contain both,
and publication summaries and related models were familiar. This checks
a targeted transfer in historical studies, not independent prospective
validation. All 12 registered percentages were positive. The two
amounts and two occasions are repeated comparisons within each study.

Table entries are first / repeated interval **unchanged parent as a
percent of one event in 24 h**. The modeling columns both require
reported plasma area (AUC). They assume p = 0.73680 and p = 0.56231
respectively. Only the split between renal parent and conjugate differs.
The two calculations have identical parent plasma concentrations for
the same entry split.

| Registry study | Study mg | Reported | Original + AUC | Fitted + AUC |
|---|---:|---:|---:|---:|
| [1245.4](https://clinicaltrials.gov/study/NCT00558571) | 10 | 12.50 / 18.30 | 12.36 / 16.00 | 9.44 / 12.21 |
| | 25 | 13.30 / 17.80 | 12.34 / 16.22 | 9.41 / 12.38 |
| [1245.15](https://clinicaltrials.gov/study/NCT00885118) | 10 | 15.60 / 21.60 | 17.45 / 22.07 | 13.32 / 16.84 |
| | 25 | 15.40 / 20.80 | 17.76 / 21.66 | 13.55 / 16.53 |
| [1245.2](https://clinicaltrials.gov/study/NCT01924767) | 10 | 10.10 / 18.20 | 13.86 / 17.11 | 10.58 / 13.06 |
| | 25 | 7.38 / 11.40 | 14.37 / 16.73 | 10.97 / 12.77 |

## Prespecified tests

Each trial has equal weight. MAE and bias in percentage points. Positive
bias means too high. Factor = exp(mean absolute log ratio), best at one.
The last two columns compare repeated minus first. Observed average
increase **5.637 points**. A constant gives zero predicted change.

| Inputs | Split | MAE | Bias | Factor | Mean change | Change MAE |
|---|---|---:|---:|---:|---:|---:|
| Training mean | — | 3.661 | +1.259 | 1.290 | 0 | 5.637 |
| Schedule | Original | 3.244 | +2.692 | 1.257 | 3.308 | 2.329 |
| Schedule | Fitted | 3.348 | −1.545 | 1.263 | 2.524 | 3.112 |
| Schedule | 24 h training only | 3.649 | −2.129 | 1.291 | 2.416 | 3.220 |
| Schedule and AUC | Original | **2.307** | +1.295 | **1.187** | 3.608 | **2.029** |
| Schedule and AUC | Fitted | 3.516 | −2.611 | 1.289 | 2.753 | 2.883 |
| Schedule and AUC | 24 h training only | 3.810 | −3.149 | 1.318 | 2.636 | 3.001 |

* Neither primary transfer test passed. With AUC the fitted split
  improves first MAE 2.675 → 2.524 but worsens the factor 1.247 → 1.253.
  In the repeated interval both worsen, 1.940 → 4.509 and 1.130 → 1.326.
  Without AUC it improves first MAE 3.856 → 2.423 but worsens repeated
  MAE 2.631 → 4.273.
* In 1245.4 and 1245.15 the AUC-conditioned error rises 1.246 → 4.616
  and 1.384 → 3.290. In 1245.2 it falls 4.293 → 2.644. No single-trial
  omission restores the overall AUC-conditioned pass. Without AUC
  omitting 1245.15 changes the decision to a pass.
* The AUC field in 1245.4 lists day 1 in its general time field but
  has separate classes AUC0–∞ and AUCτ,ss. Only here do we use AUC to
  infinity to condition a first 24 h calculation. Excluding it from
  the first comparison gives MAE 3.738 → 2.048, factor 1.362 → 1.200
  with AUC. This leaves only four values from two trials.
* The first-stage renal split was trained using estimated input and
  disappearance from just two early plasma points. An error in either
  can be absorbed by p. The neutral split with measured AUC corresponds
  to about 31.62 mL/min in the interval. The fitted split gives 24.13.
  The ratios of reported area and recovery imply 16.24–36.17 mL/min,
  excluding the first extrapolated area. A shared change cannot match
  this variation. These ratios need not equal average individual renal
  clearances. Group composition, sampling and estimator differences
  remain unresolved. No attribution to an enzyme or transporter.

## Additional discrepancy check after opening the percentages

For both trials that also tabulate urinary amount, convert
`Ae (nmol) × 0.00045091 × 100 / event mg` to percent. With a fixed
event and the same set of participants, geometric means scale by
that constant. Six of eight pairs differ by less than 0.06 points.
Two disagree appreciably.

* In 1245.2 at 25 mg the 24 h amounts **4770 and 7520 nmol** imply
  **8.60 and 13.56%**. The registered fractions are **7.38 and
  11.40%**. The corresponding geometric coefficients of variation
  also differ (54.6 vs 73.0% and 43.6 vs 53.6%). Check analysis sets,
  exclusions and definitions before treating them as the same sample.
  We found no participant data to resolve this. Keep the registered
  percentages. Substituting *all* available amount conversions would
  give AUC-conditioned MAE 2.030 vs 3.357 and the same failed decision.
* [Heise et al., Table 6](https://pmc.ncbi.nlm.nih.gov/articles/PMC3889329/#Tab6)
  give arithmetic means with SD for this 25 mg comparison (9.00 and
  12.7%). This is a different summary. The repeated AUC and urinary
  rows in the registry also give different analysis counts for 25 mg
  (9 and 8). We cannot use one statistic to overwrite another.
* [Kanada et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC4020257/)
  summarize the range of mean urinary fractions with coefficients of
  variation in the four-week Japanese study. Preserve the geometric
  means from the registry. In 1245.4 the first urinary class states
  14 and 16 participants, compared with 16 and 16 in the AUC field.
  The [four-week abstract](https://pubmed.ncbi.nlm.nih.gov/23356556/)
  supports the study amounts and group sizes.

## Reproduce

```sh
python -m tools.evidence.exposure_urinary_trial --verify
python -m tools.evidence.exposure_urinary_trial_score
# If the original digest-matched files are present
python -m tools.evidence.exposure_urinary_trial_score --sources /tmp/empagliflozin-registry
python -m pytest -q tests/test_exposure_urinary_trial*.py
```

ClinicalTrials.gov results were posted in 2014. Model and earlier
group measurements adapted from Alejandro, Elias, Babaeva and König
(2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677).
Derived tables retain [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
No participant-level inference or clinical instructions.
