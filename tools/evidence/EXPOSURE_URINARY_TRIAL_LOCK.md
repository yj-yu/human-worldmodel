# Registry predictions before opening the urinary endpoint

[Plan d4a63042](EXPOSURE_URINARY_TRIAL_PLAN.md) ·
[Code](exposure_urinary_trial.py) · [Forecasts](exposure_urinary_trial_fit.json)

Using only the registered exposure classes, multiply plasma AUC
in nmol·h/L by 0.45091. The first exposure in 1245.4 extrapolates
to infinity. Its denominator is the modeled area to infinity. All
first urinary predictions are 24 h. Repeated exposures use the
registered steady-state interval. Readouts are summary comparisons.
There is no person-specific estimate or advice.

| Trial | Historical mg | AUC first / repeated, nmol·h/L | Entry split first / repeated | Predicted parent recovery %, first / repeated |
|---|---:|---:|---:|---:|
| [1245.4](https://clinicaltrials.gov/study/NCT00558571) | 10 | 1740 / 1870 | .334 / .359 | 9.437 / 12.208 |
| | 25 | 4340 / 4740 | .333 / .364 | 9.415 / 12.378 |
| [1245.15](https://clinicaltrials.gov/study/NCT00885118) | 10 | 2040 / 2580 | .471 / .495 | 13.317 / 16.843 |
| | 25 | 5190 / 6330 | .480 / .486 | 13.552 / 16.529 |
| [1245.2](https://clinicaltrials.gov/study/NCT01924767) | 10 | 1620 / 2000 | .374 / .384 | 10.575 / 13.056 |
| | 25 | 4200 / 4890 | .388 / .375 | 10.967 / 12.769 |

All entry splits are physically feasible in the linear model. Without
using exposure, unchanged recovery is 16.236 / 19.544% for nominal
partition 0.73680 and 12.391 / 14.916% for the fitted 0.56231. The
training constant gives 16.458% for both occasions. All seven predictions
are in the archive. Unchanged percentage is relative to one event.

We checked the trial identifiers, group labels and operation of a
reader that fails if any non-AUC row is requested. The underlying
public records include urinary results, and earlier searches retrieved
related studies and summaries. This is a numerical separation of
target fields in a retrospective analysis, without a claim of blinding.
ClinicalTrials.gov can revise a record. The reader refuses a different
file digest. Reproduce with NumPy and optional SciPy.

```sh
python -m tools.evidence.exposure_urinary_trial --verify
python -m tools.evidence.exposure_urinary_trial --sources /tmp/empagliflozin-registry --fetch
```

The forecast digest is `6a16a91995760e2aaa6a9ce19dbec5ff41e44b3d4207a99dda653b659060569d`.
Aggregate exposures from ClinicalTrials.gov. Network and calibration
data adapted from Alejandro, Elias, Babaeva and König (2026),
[Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677), with
derived tables under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
