# Matched reference model · frozen before scoring

[Design 63f7e4f9](EXPOSURE_REFERENCE_PLAN.md) ·
[Early reader and estimator](exposure_reference.py) · [Prediction record](exposure_reference_fit.json)

The training weight is 0.7454051421 when the three earlier studies
receive equal weight. Leaving one out gives 0.5812, 0.8371 and
0.7449, respectively. This is an adjustment to group readings only.
No tissue concentrations, entry rates or amounts are altered by this
statistical correction.

* [Chen](https://pubmed.ncbi.nlm.nih.gov/32498113/), fasting. The
  reference and test count fields are 30 and 29. Early test inputs
  144.2573 and 146.2193 ng/mL. Nine reference times after 2 h through
  24 h. The primary prediction for the test formulation at 24 h is
  10.1826 ng/mL, compared to 8.6986 without correction and 10.5390
  when copying the reference.
* [Jiang](https://pubmed.ncbi.nlm.nih.gov/37521035/), fasting. Count
  fields both 27. Early test inputs 316.8007 and 353.2008 ng/mL.
  Eight later reference times. Last primary prediction 24.9059,
  uncorrected 21.7574, copy 24.4001.

The only test-arm numerical inputs inspected for this calculation
are the 1 and 2 h concentrations. The preparation step verified file
digests and printed time grids and these early rows. No later values
are needed to reproduce the archive. The Chen fed comparison,
the two reference profiles, some summary statistics and the Jiang
figure were already known. Prior external archives cover related
trials. These circumstances limit any claim of blinding.

## Numerical deviation before opening the later observations

The two optimizer starts used in the [fifth-day comparison](EXPOSURE_CARRYOVER.md)
did not converge to the same four coefficients for a single event.
The original assertion of agreement stopped the first calculation.
Keep the previous primary zero start and store the other solution
too. In all four fits the primary has the smaller penalized residual.
Also freeze each of the three possible alternatives for the test
and reference starts. Report the primary result regardless of which
start scores better and disclose any change in pass status.

| Arm | Squared cost, primary / alternate | Slow pool at 24 h, mg | Parent urine at 24 h, mg |
|---|---:|---:|---:|
| Chen reference | 0.0356 / 0.1077 | 0.196 / 1.868 | 2.112 / 2.103 |
| Chen test | 0.0366 / 0.1092 | 0.200 / 1.913 | 2.162 / 2.153 |
| Jiang reference | 0.0321 / 0.1060 | 0.472 / 4.315 | 4.932 / 4.911 |
| Jiang test | 0.0341 / 0.1115 | 0.509 / 4.611 | 5.292 / 5.269 |

These are distinct local solutions subject to a penalty. They are
not equally supported samples from a posterior distribution. Their
proximity on cumulative urinary parent gives little assurance about
the slow pool. Neither quantity is an observed outcome here.

The SHA-256 of the complete prediction file is
`f6941d7097fc67316779eef9fac8df0594a47b0eb9fa83400842f21d48da8579`.
Check without overwriting it.

```sh
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.exposure_reference /tmp/reference-means --fetch
```

Requires NumPy and SciPy. Data remain outside the repository. Reported
quantities adapt public group means and rate constants from Alejandro,
Elias, Babaeva and König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677)
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
No source figure or participant data are included.
