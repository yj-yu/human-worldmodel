# Does an early plasma sample help forecast the same trajectory?

A six-profile check after [the aggregate study](EXPOSURE_COHORT_DISPOSITION.md).
This plan, the [synthetic distribution](cohort_kinetic_plan.json),
[conditioning rule](../../src/human_worldmodel/trials/kinetic_update.py)
and [contrasts](cohort_kinetic_methods.py) precede retrieval of the six
individual time series. This is a retrospective analysis of an already
public figure. We will lock mean forecasts after reading just the five
early measurements from each curve, then score the four held samples.

## Source and scope

[Van der Aart-van der Beek et al. (2020)](https://doi.org/10.1016/j.jchromb.2020.122257)
published an analytical method and examples. We use the six dapagliflozin
series attributed to Figure 3 in the
[fixed extraction](https://github.com/matthiaskoenig/dapagliflozin-model/tree/3ecbb902b09fee2b3b0990d430bc82bd50d26b8a).
Its [study notes](https://github.com/matthiaskoenig/dapagliflozin-model/blob/3ecbb902b09fee2b3b0990d430bc82bd50d26b8a/src/pkdb_models/models/dapagliflozin/experiments/studies/vanderAartvanderBeek2020.py)
describe adults with non-diabetic kidney disease and macroalbuminuria
taking 10 mg orally once daily for six weeks. Use that regimen including
the current dose and 41 earlier days. An intervention file abbreviates
treatment as ten doses and says multiple weeks. Report a ten-day
sensitivity. The six empagliflozin examples describe a different group.
Never link the two drugs' curve labels to each other.

We reviewed the method abstract, metadata and extractor notes.
We could not independently verify the full text of the assay paper
during design. Individual covariates, actual intake and prior food
are unavailable. [DIAMOND, Table 1](https://doi.org/10.1007/s40262-020-00956-1)
and [the trial registration](https://clinicaltrials.gov/study/NCT03190694)
provide background only. We cannot establish whether these six people
are part of that trial. We know the published aggregate background
results. Do not claim independence from the information used here or
from underlying model development.

## Virtual population before taking a sample

Draw 65,536 simulated trajectories with the [frozen generator](cohort_kinetic_plan.py).
Age and body weight are independent normal draws using the background
study's summary means and SDs of 50.8 ± 13.8 years and 81.0 ± 20.2 kg,
redrawing outside 18–85 and 40–160. Use a female probability of 15/48.
Use an independent discrete assumption of 30, 60 or 90 mL/min for
absolute creatinine clearance calculated with ideal body weight, with
probabilities 0.25, 0.50 and 0.25. No conversion from indexed eGFR.
The choices do not estimate a joint distribution for these six people.
No ancestry or race coefficient enters. Use the same adults with
the same parameter effects for all draws over time.

The [oral disposition model](../../src/human_worldmodel/trials/dapa_disposition.py)
and [between-person variation](cohort_disposition_numeric.py) come from
the preceding experiment. For any concentration C in ng/mL, suppose a reading
conditional on C has independent Gaussian error with SD
√(0.465² + (0.207 C)²) using the 2013 residual terms. These include
model discrepancy and need not describe the 2020 assay. Reweight each
trajectory by the product of the five likelihoods, including the inverse
SD terms. Predict the marginal weighted median at each later time.
Record inverse sum of squared weights and maximum share. A small
effective count indicates inadequate overlap. Keep the result visible
even if the support is poor. The 10th–90th percentiles are for latent
trajectories. The proportion of noisy readings falling inside is
descriptive.

## Split, comparisons and scores

Use study time from the last dose at 0, 30, 60, 90 and 120 minutes as
input. Hold 150, 180, 210 and 240 minutes for scoring. Preserve time
units before converting to hours. For digitized plots accept the
corresponding nominal bin within 0.10 hour. No held concentration
is read by the prediction function. Require six complete grids or
document a deviation before any scoring. Accept a recorded zero as
zero and never fill a missing personal outcome. Verify the pinned Git
file IDs, molar units, substance and sampling grid. When possible
compare to the same extraction before unit conversion as a check.

- Primary is mean person MAE in ng/mL for all five measurements minus
  the unconditioned virtual median. Each person has the same weight.
  A negative value favors individualized updating. Report how many
  people improve, the median paired difference and the range of means
  after dropping one person at a time. The latter measures sensitivity
  to one curve. It is not a confidence interval.
- Compare also with carrying forward the last sample, and with a
  strong simple rule that multiplies the entire prior median curve
  by the ratio of the 2 h reading to its prior median. Secondary
  updates condition on predose alone, 30 min alone, 120 min alone,
  30 and 120 min, or the three measurements through 60 min. All
  target the same four future times. Do not select a winner for
  deployment on the basis of six curves.
- Compute MAE at each held time, aggregate RMSE, bias, and counts
  within the virtual range when available. For all five and for
  simple scaling compare the actual pairing with all 720 assignments
  of the six full predicted profiles to the six observed profiles.
  Include the actual arrangement and permutations with fixed points.
  Count assignments with MAE no larger than actual up to 1e-9 ng/mL.
  This is a pairing diagnostic. No exchangeability claim or clinical
  hypothesis test follows from the count.

The 24 held readings are repeated observations within six selected
examples. Figure resolution and assignment of points to lines could
matter. The target is short-term concentration only. No AUC over the
rest of the day, clinical endpoint or treatment strategy follows.

## Records

[Source extraction by Nemitz, Elias & König](https://doi.org/10.5281/zenodo.13987865)
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Preserve attribution on new aggregate summaries. Do not redistribute
individual trajectories. Run with NumPy and SciPy as in the prior
study. A saved synthetic bank is optional.

```sh
python -m tools.evidence.cohort_kinetic_plan --check --save-bank ../synthetic-plasma.npy
python -m pytest -q tests/test_cohort_kinetic_update.py
```
