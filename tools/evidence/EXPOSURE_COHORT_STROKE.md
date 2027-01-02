# Forecasting death or dependence in a historical randomized stroke trial

[Analysis plan](EXPOSURE_COHORT_STROKE_PLAN.md) · [Training amendment](EXPOSURE_COHORT_STROKE_LOCK.md) · [Results](cohort_stroke_score.json) · [Scorer](cohort_stroke_score.py)

The International Stroke Trial enrolled 19,435 people in 1991–96. These
results address generalization to other hospital numbers **within that
trial**. No contemporary population or clinical use has been validated.
The source contains age and recorded sex. It cannot answer questions
about self-identified race, ethnicity or ancestry.

## What was tested

1. [Commit 33fc6e42](https://github.com/yj-yu/human-worldmodel/commit/33fc6e420d3a4d45db201f5b10a8bbb6f4866b97)
   fixed the plan before retrieving the corrected release. Prior published
   results were known. We found one contradictory visit pair in training
   and kept each endpoint in its own risk set. The training amendment
   records the handling and preserves the original plan.
2. [Commit 24b143a3](https://github.com/yj-yu/human-worldmodel/commit/24b143a3ccb14655f0e0e1420c63f554b0e5de25)
   froze forecasts for 6,114 people in 145 reserved hospital numbers.
   The scorer matched the model, code, split and rounded prediction
   digests before accessing the reserved outcomes. There were no
   conflicting survival codes in this set.
3. The four marginal counts of 14-day deaths and percentages of six-month
   death or dependence reproduced the [original paper](https://doi.org/10.1016/S0140-6736(97)04011-7)
   to the published precision. The paper reports 467 hospitals, while
   the corrected database yields 466 distinct canonical hospital numbers.
   We treat the latter as clusters. We cannot verify a one-to-one mapping.

| Original allocation | Enrolled | 14-day deaths | Death or dependence at six months |
| --- | ---: | ---: | ---: |
| Aspirin | 9,720 | 872 | 6,000 / 9,639 (62.2%) |
| Avoid aspirin | 9,715 | 909 | 6,125 / 9,646 (63.5%) |
| Heparin | 9,717 | 876 | 6,063 / 9,641 (62.9%) |
| Avoid heparin | 9,718 | 905 | 6,062 / 9,644 (62.9%) |

The two randomized factors overlap. Each participant appears in one row
of each pair. We did not reproduce an adjusted significance test or
equate individual secondary event indicators with combinations from
the publication.

## Results at reserved hospitals

Of 6,051 with six-month follow-up, 3,677 (60.77%) died or were dependent.
The clinical tree forecast 62.57%. For a binary outcome the Brier score
averages squared differences of probability and the observed 0 or 1.

| Model | Brier ↓ | AUC | Predicted | Calibration slope |
| --- | ---: | ---: | ---: | ---: |
| Age, recorded sex and assignment | 0.21283 | 0.697 | 63.57% | 1.103 |
| Clinical tree | 0.17838 | 0.797 | 62.57% | 1.043 |

**Primary paired change −0.03445** (95% bootstrap interval −0.03935 to
−0.02979), a 16.19% relative loss reduction. Across all 6,114 including
the 63 without follow-up, even adversarial assignment of each unknown
binary outcome bounds the change between −0.03517 and −0.03240. The
clinical tree and a direct clinical logistic model had similar Brier
scores (difference +0.00017, interval −0.00012 to +0.00048). Incremental
information in the presentation explains the main comparison. Evidence
for a better score from the tree structure alone is weak.

Intervals resample whole hospital numbers 4,000 times conditional on one
fit and split. They exclude training uncertainty. The remaining analyses
are secondary and describe this sample, without multiplicity correction.

### Where the error is concentrated

| Recorded state | Observed | Predicted | Error in percentage points |
| --- | ---: | ---: | ---: |
| Dead by six-month follow-up | 20.97% | 21.05% | +0.08 |
| Dependent | 39.80% | 41.51% | +1.72 |
| Independent without full recovery | 21.42% | 20.07% | −1.34 |
| Recovered | 17.82% | 17.36% | −0.45 |

Death and dependence are distinct. Most of the +1.80 point composite
bias was in dependence. The mean error also varied by risk. In the
10–20% forecast band (174 participants), the predicted 16.25% compared
with 9.20% observed. In the 90–100% band (965) these values were 94.80%
and 94.20%. Cells below 30 participants are omitted.

All eight reported age and sex intersections had lower mean Brier loss
with the clinical tree. The benefit in loss need not imply calibration.
For example, the 286 women aged 18–59 had 35.31% observed against 42.16%
predicted. One participant with known outcome had no usable adult age.
The study's recorded binary field limits interpretation.

Among the 5,519 observed 14-day survivors with six-month outcomes, the
update reduced the Brier score from 0.18918 to 0.18829 (paired change
−0.00089, interval −0.00174 to −0.00006). This comparison uses the
same observed survivors on both sides. Survival at day 14 changes the
information available for the forecast.

## What the virtual cohort reproduced

In 65,536 synthetic participants, shuffling the clinical variables across
people left marginal frequencies identical. The root mean squared error
of 16 joint prevalences against reserved enrollment was **1.18 percentage
points** with conditional draws and 3.25 with shuffling. Arm and leg
deficits co-occurred in 73.8% observed, 73.7% generated and 64.8%
shuffled. The ordering missed some patterns. Impaired consciousness and a
leg deficit co-occurred in 18.7% observed, 21.2% generated and 18.2%
shuffled. Matching these frequencies does not verify individual trajectories.

## Randomized differences were much less stable

Among complete cases in reserved hospitals the observed risk difference
for aspirin allocation minus avoidance was **+0.88 percentage points**.
The clinical main-effect model forecast −2.37 points and the interaction
model −2.41. A residualized estimate with the working half-randomization
assumption was +0.95 points (−1.29 to +3.09). Sampling variation, missing
outcomes and the original minimization procedure limit interpretation.

Adding the interactions changed the prespecified residual loss by
−0.0000068 (−0.0001773 to +0.0001585). The zero-contrast reference had
the smallest point loss. The sign in the reserved subset also differs
from the full trial. These data cannot establish a patient-specific
benefit or harm. The simulator does not choose treatment.

## Reproduction and attribution

Sandercock et al. [International Stroke Trial database (version 2)](https://doi.org/10.7488/ds/104),
University of Edinburgh, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).
The split, forecasts, simulations and analyses are derived work. To
reproduce the score using the same corrected CSV, follow the
[setup and verification steps](EXPOSURE_COHORT_STROKE_PLAN.md#reproduction)
then run the commands below. Unit tests need no participant files.

```sh
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_stroke_score /tmp/hwm-ist-study --check
python -m pytest tests/test_cohort_stroke.py
```
