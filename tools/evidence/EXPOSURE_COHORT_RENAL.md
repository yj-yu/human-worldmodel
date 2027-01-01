# How much can a second assay narrow kidney scenarios?

[Open the simulation](https://yj-yu.github.io/human-worldmodel/?lang=en#world/trial/renal) ·
[Locked plan](EXPOSURE_COHORT_RENAL_PLAN.md) ·
[Pre-score commit 67fb9bb7](https://github.com/yj-yu/human-worldmodel/commit/67fb9bb78e3044ed2ebf7a312f08322ada4b16b2) ·
[Fitted coefficients](../../src/human_worldmodel/trials/renal.json) ·
[Full scores](cohort_renal_score.json) · [Exploratory calculations](cohort_renal_impact.json)

**An additional BUN measurement helped reconstruct a withheld estimate of
kidney function in both time periods.** In the later survey, adding blood
urea nitrogen to age, recorded sex, body size, HbA1c and time since
diagnosis reduced mean absolute error from 15.00 to 11.82 mL/min/1.73 m².
The near-zero average bias concealed errors of opposite sign. Among people
with reference eGFR below 60 the median prediction was high by 16.68 on
average. Only 62.0% of this subset fell inside the central 80% interval.

This is an optional missing-input experiment for a synthetic participant.
The target is a same-visit **creatinine-based formula result**. The surveys
provide neither measured filtration nor trial drug concentrations or
treatment responses. A clinician might have creatinine and BUN together.
Masking one does not replicate why it could be missing in practice.
Never replace available measurements with these scenarios or use them for
patient care, treatment choice or dosing.

## Data and design

Use the adult diabetes proxy defined in the [plan](EXPOSURE_COHORT_RENAL_PLAN.md).
Train only on 2011–March 2020 NHANES (1,598 adults, effective n 674.84).
Keep participants outside the pharmacology model's eGFR range when evaluating
this baseline task. This retained 51 such participants in training, 9 in
2021–23 (of 392, effective n 258.14) and 15 in 2007–10 (of 619, effective n
342.26). None otherwise eligible lacked positive BUN. Compute
[CKD-EPI 2021](https://pubmed.ncbi.nlm.nih.gov/34554658/) from serum
creatinine, age and recorded sex. No race factor. The last two fields are
also predictors, making an age and sex baseline essential.

The primary analysis uses the [NCHS 2017 bridge](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_BIOPRO.htm)
and the [2021–23 bridge](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/BIOPRO_L.htm).
BUN is in mg/dL on the Cobas 6000 scale. Extending the earlier adjustment
to 2007–10 is an assumption. The raw-scale sensitivity below does not
resolve all laboratory differences.

The question arose after seeing eGFR summaries in this project. We froze
models, plan and evaluation code before running this specific masked task.
This was a retrospective time split. It was neither prospectively
registered nor externally blinded. The comparison with 2007–10 runs
backward in time. [Training](cohort_renal_fit.py) used separate weighted
smooth quantile regressions and a fixed penalty for the 10th, 50th and 90th
percentiles. Coefficients moved from the analysis folder into the package
after scoring, unchanged byte for byte (SHA-256
`d7110ee970c532ab20cf4b43883f0797ba3c1549cf5c4cd4aabbb065794a652c`).

## Error and uncertainty

MAE and RMSE use the predicted median. Bias is the weighted mean prediction
minus target. MQL averages the three pinball losses. Coverage counts values
between P10 and P90 inclusive. Width is the mean distance between the
endpoints. Units are mL/min/1.73 m² except percentages.

| Period | Model | MAE | MQL | Bias | RMSE | P10–90 coverage | Width |
|---|---|---:|---:|---:|---:|---:|---:|
| 2021–23 | Constant | 18.33 | 5.623 | +1.26 | 22.84 | 78.1% | 57.7 |
| 2021–23 | Age + sex | 14.98 | 4.548 | +2.90 | 19.44 | 76.8% | 44.4 |
| 2021–23 | Profile | 15.00 | 4.581 | +2.54 | 19.41 | 75.0% | 45.3 |
| 2021–23 | Age + sex + BUN | 11.92 | 3.618 | -0.07 | 14.80 | 77.1% | 40.5 |
| 2021–23 | Profile + BUN | 11.82 | 3.629 | -0.03 | 14.74 | 76.9% | 40.7 |
| 2007–10 | Constant | 17.85 | 5.480 | +4.13 | 22.44 | 80.9% | 57.7 |
| 2007–10 | Age + sex | 13.57 | 4.195 | +5.24 | 18.58 | 84.0% | 44.8 |
| 2007–10 | Profile | 13.07 | 4.046 | +5.08 | 17.99 | 85.1% | 44.8 |
| 2007–10 | Age + sex + BUN | 11.75 | 3.611 | +5.58 | 15.61 | 82.6% | 37.9 |
| 2007–10 | Profile + BUN | 11.48 | 3.535 | +5.50 | 15.37 | 83.6% | 37.4 |

For the full fit there were no quantile crossings in either evaluation
sample. The two miss rates below and above its interval were 8.51% and
14.60% in 2021–23, and 12.02% and 4.35% in 2007–10. The full model met
the predeclared rule for a synthetic scenario in both periods. Its advantage
over the smaller BUN model is unclear in the later period.

The sign of each difference is first minus second. **Full** adds BUN to
profile. **Bun** adds BUN to demographics alone. Paired 95% t intervals
use masked survey strata and sampling units, including units without a
domain observation (15 and 32 design degrees of freedom). They address
evaluation sampling error conditional on the fitted models. They do not
include training uncertainty or adjustments for multiple comparisons.

| Period | Comparison | Δ MAE [95% CI] | Δ MQL [95% CI] |
|---|---|---:|---:|
| 2021–23 | full − profile | -3.17 [-4.76, -1.59] | -0.951 [-1.382, -0.521] |
| 2021–23 | full − demographic | -3.16 [-4.69, -1.63] | -0.919 [-1.356, -0.481] |
| 2021–23 | bun − demographic | -3.06 [-4.57, -1.56] | -0.930 [-1.368, -0.493] |
| 2021–23 | full − bun | -0.09 [-0.35, +0.16] | +0.012 [-0.037, +0.061] |
| 2007–10 | full − profile | -1.59 [-2.42, -0.77] | -0.511 [-0.743, -0.280] |
| 2007–10 | full − demographic | -2.09 [-2.99, -1.19] | -0.660 [-0.922, -0.397] |
| 2007–10 | bun − demographic | -1.82 [-2.69, -0.95] | -0.584 [-0.841, -0.327] |
| 2007–10 | full − bun | -0.27 [-0.43, -0.10] | -0.075 [-0.133, -0.018] |

With no instrument adjustments at evaluation, the full model produced
MAE 11.75 and 11.36, MQL 3.613 and 3.530, and biases +0.72 and +3.13.
Both primary point errors remained lower than profile alone. The
difference in earlier bias warrants caution in transferring the level.

## Where averaging hides errors

| Period | Group | n | Effective n | MAE | Bias | P10–90 coverage |
|---|---|---:|---:|---:|---:|---:|
| 2021–23 | 45–64 | 183 | 122.7 | 12.04 | +0.21 | 76.5% |
| 2021–23 | 65–79 | 185 | 145.1 | 12.37 | -0.34 | 73.9% |
| 2021–23 | Female | 178 | 120.0 | 12.04 | +0.24 | 79.4% |
| 2021–23 | Male | 214 | 139.7 | 11.66 | -0.23 | 75.1% |
| 2021–23 | Target <60 | 78 | 54.9 | 17.50 | +16.68 | 62.0% |
| 2021–23 | Target ≥60 | 314 | 206.6 | 10.72 | -3.29 | 79.8% |
| 2021–23 | Hispanic | 75 | 46.0 | 12.49 | -7.18 | 72.6% |
| 2021–23 | NH White | 205 | 137.2 | 11.62 | -0.40 | 77.8% |
| 2021–23 | NH Black | 57 | 37.4 | 12.47 | +8.41 | 78.6% |
| 2021–23 | Other or multiracial | 33 | 25.0 | 12.02 | +0.63 | 73.9% |
| 2007–10 | 20–44 | 37 | 25.5 | 8.41 | +4.06 | 97.3% |
| 2007–10 | 45–64 | 305 | 153.8 | 11.58 | +5.75 | 86.4% |
| 2007–10 | 65–79 | 277 | 175.5 | 12.02 | +5.49 | 77.1% |
| 2007–10 | Female | 300 | 164.9 | 12.57 | +5.85 | 83.6% |
| 2007–10 | Male | 319 | 177.4 | 10.49 | +5.18 | 83.7% |
| 2007–10 | Target <60 | 109 | 70.0 | 21.84 | +20.07 | 50.2% |
| 2007–10 | Target ≥60 | 510 | 278.6 | 9.70 | +3.00 | 89.4% |

NH means non-Hispanic in the US survey. Only groups meeting both
n ≥30 and effective n ≥20 are displayed. Age 20–44 and NH Asian
were too sparse in the later survey. Comparable categories were unavailable
for the earlier split. The sign difference between later Hispanic and NH
Black bias estimates warrants investigation of cohort mix, assay context,
measurement error and barriers to care. There is no support here for
assigning biological effects or adjusting an individual by category.
All these checks are descriptive, with overlapping groups.

Conditioning on the hidden target can itself induce bias in residuals
through regression to the mean. A large signed error below 60 is an
important limitation. The model does not know a person's true stratum.
Using this split as a correction would leak the target.

## After scoring, inspect intervals of the observed BUN input

The table shows evaluation n / MAE / coverage by assumed BUN band. We
selected these intervals after seeing the primary results. Sample sizes
are unweighted. The same n and effective n reporting rule applies. Having
sufficient observations in a BUN band does not guarantee support for a
specific combination of age, sex and body measurements.

| BUN (mg/dL) | Fit n | 2021–23 | 2007–10 |
|---|---:|---:|---:|
| <10 | 214 | Sparse | 134 / 8.67 / 83.7% |
| [10, 15) | 552 | 130 / 9.81 / 79.5% | 227 / 11.07 / 85.2% |
| [15, 20) | 450 | 114 / 13.43 / 75.7% | 139 / 12.77 / 85.1% |
| [20, 25) | 202 | 62 / 14.77 / 66.0% | 67 / 16.88 / 71.2% |
| [25, 30) | 83 | 35 / 13.46 / 85.9% | Sparse |
| ≥30 | 97 | Sparse | Sparse |

## How baseline error propagates through the drug equations

These are **model-to-model** diagnostics decided after seeing the survey
results. Compare each assumed eGFR with the reference eGFR on the same
participant, holding all other inputs constant. Use only those for whom
the reference and both predicted medians lie within 30–135. This leaves
382 of 392 people in the later survey and 602 of 619 in the earlier one.
The median for the model with BUN was outside the range in two and three
cases respectively, overlapping the reference exclusions. The profile-only
median was within range throughout. Skipping unsupported people can
understate deployment error.

The [apparent clearance calculation](../../src/human_worldmodel/trials/response.py)
gives the steady-day AUC ratio directly. With a common positive dose
all other terms cancel, so

```text
AUC(assumed) / AUC(reference) = (reference eGFR / assumed eGFR)^0.333
```

The next table reports weighted mean absolute percentage errors and
the signed mean with BUN. The last column gives the paired change
in absolute percentage error after adding BUN. The lower eGFR group
still has a systematic negative exposure error in both releases.

| Period | Group | n | Profile | Profile + BUN | Signed with BUN | Difference in pp [95% CI] |
|---|---|---:|---:|---:|---:|---:|
| 2021–23 | All | 382 | 5.95% | 4.85% | -0.28% | -1.10 [-1.71, -0.50] |
| 2021–23 | Target <60 | 69 | 13.64% | 9.00% | -8.70% | -4.65 [-6.11, -3.18] |
| 2021–23 | Target ≥60 | 313 | 4.55% | 4.09% | +1.25% | -0.46 [-0.89, -0.03] |
| 2007–10 | All | 602 | 5.02% | 4.62% | -2.32% | -0.40 [-0.64, -0.16] |
| 2007–10 | Target <60 | 92 | 12.65% | 11.03% | -10.48% | -1.62 [-2.85, -0.38] |
| 2007–10 | Target ≥60 | 510 | 3.90% | 3.68% | -1.12% | -0.22 [-0.47, +0.04] |

For a separate calculation restrict to fasting subsamples with positive
fasting weight and observed fasting glucose of 75–260 mg/dL. The kidney
screen retained 201 of 205 and 269 of 276 respectively. Use fasting
weights, no latent effects or background medication, and the same
empagliflozin study condition (10 mg, 24 weeks) in both calculations.
These are mean absolute differences from the **simulation supplied
with the reference eGFR**, including for the placebo-adjusted changes.
This experiment isolates a single input error. It cannot estimate
total error against clinical measurements.

| Period | Metric | n | Profile | Profile + BUN | Paired difference [95% CI] |
|---|---:|---:|---:|---:|---:|
| 2021–23 | AUC (ng·h/mL) | 201 | 64.19 | 48.90 | -15.29 [-22.97, -7.60] |
| 2021–23 | Δ FPG (mg/dL) | 201 | 1.044 | 0.798 | -0.246 [-0.407, -0.086] |
| 2021–23 | Δ HbA1c (pp) | 201 | 0.02656 | 0.02031 | -0.00625 [-0.01037, -0.00213] |
| 2007–10 | AUC (ng·h/mL) | 269 | 51.17 | 45.80 | -5.37 [-9.96, -0.79] |
| 2007–10 | Δ FPG (mg/dL) | 269 | 0.817 | 0.687 | -0.130 [-0.237, -0.024] |
| 2007–10 | Δ HbA1c (pp) | 269 | 0.02075 | 0.01744 | -0.00331 [-0.00603, -0.00060] |

## Reproduce

With the forecast extra and the research dependencies NumPy, pandas
and SciPy installed, run from the repository root. Keep the source cache
outside the repository. Omit `--download` for a fully populated cache.

```sh
L=$(mktemp -d)
E=$(mktemp -d)
python -m tools.evidence.cohort_sources fit "$L" --download
python -m tools.evidence.cohort_sources validation "$L" --download
python -m tools.evidence.cohort_sources earlier "$E" --download
python -m tools.evidence.cohort_renal_fit "$L"
python -m tools.evidence.cohort_renal_score --later "$L" --earlier "$E"
python -m tools.evidence.cohort_renal_impact --later "$L" --earlier "$E"
python -m tools.evidence.cohort_browser
python -m pytest -q tests/test_cohort_renal.py tests/test_cohort_browser.py
```

For an offline synthetic example the installed package only needs its
forecast extra. The masked simulation below has no access to eGFR.

```python
from human_worldmodel.trials.generator import generate
from human_worldmodel.trials.variation import renal_scenarios

person = generate(n=1, seed=1245)
del person["egfr"]
for row in renal_scenarios(person, bun=25, hour=1.5, weeks=24):
    print(row["quantile"], row["egfr"], row["response"])
```

Only aggregate coefficients and supported summary statistics ship to
the page. BUN can be varied over 2–75 mg/dL for sensitivity. The 10th,
50th and 90th percentiles describe **the eGFR input**. They cannot
provide confidence bounds on a person's drug response. Values outside the pharmacology
range retain the proposed eGFR and yield no drug result.
