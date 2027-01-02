# IST prediction lock

[Original plan](https://github.com/yj-yu/human-worldmodel/blob/33fc6e420d3a4d45db201f5b10a8bbb6f4866b97/tools/evidence/cohort_stroke_plan.json)
· [Methods](EXPOSURE_COHORT_STROKE_PLAN.md) · [Amended manifest](cohort_stroke_plan.json)
· [Forecast commitment](cohort_stroke_lock.json) · [Model](../../src/human_worldmodel/trials/stroke.json)

The size and checksum of the corrected Edinburgh release matched the
[version 2 entry](https://doi.org/10.7488/ds/104). Sandercock et al.,
International Stroke Trial database, University of Edinburgh, ODC-By 1.0.
The following are our own derived results. We accessed the CSV after
commit `33fc6e42`. The study's published aggregate results were known.
Held outcomes were masked for this fit.

| Split | Distinct hospital numbers | Enrolled | 14 days known | 6 months known |
| --- | ---: | ---: | ---: | ---: |
| Training | 321 | 13,321 | 13,319 | 13,234 |
| Reserved | 145 | 6,114 | masked | masked |

## One amendment based on training data

The original inconsistency check stopped the fit. The training cross-tab
contained one record of death at day 14 and dependence at six months.
We checked the meanings of SET14D, ID14 and OCCODE against the dictionary.
The available definitions do not resolve which entry is correct. We
will keep the recorded endpoint at each visit. Use actual day-14
survival for the later death risk set and for eligibility for a day-14
update. Use the six-month code for death or dependence and the two
functional stages. A conflicting record can thus inform two different
visit marginals, never the survivor update. We will apply the same rule
at reserved hospitals and count conflicts there. We have not used
additional dates or comments to adjudicate a record.

The manifest includes the original commit and digest plus revised code
digests for this explicit opt-in. We retained the original predictors,
hospital partition, random seeds, penalties, fitting procedure, endpoint
definitions and evaluation measures. No further training changes were
needed before this lock.

## Unscored predictions

Recompute every forecast from the masked file. Verify the SHA-256 of
the canonical forecast arrays rounded to six decimals in source order
against `held_forecasts_sha256`. Preserve only the digest and averages.
All forecasts use actual randomized assignment. These are averages over
the full reserved set. The scoring denominators will depend on follow-up.

| Probability | Full reserved mean |
| --- | ---: |
| Death by 14 days | 8.55% |
| Later death by six months | 12.45% |
| Dependent at six months | 41.53% |
| Independent without full recovery | 20.10% |
| Recovered | 17.38% |
| Death or dependence, clinical tree | 62.52% |
| Death or dependence, demographic tree | 63.51% |
| Death or dependence, training rate | 63.84% |

The enrollment check has 65,536 synthetic participants. The clinical
tree gives them 64.07% average risk with a 23.77 percentage point
standard deviation. Shuffling the clinical fields independently gives
65.57% with an 18.55 point standard deviation despite identical marginal
frequencies. The locked forecasts are for historical research only.
They do not establish accuracy, modern applicability or treatment benefit.

```sh
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_stroke_fit /tmp/hwm-ist-study --check
python -m pytest tests/test_cohort_stroke.py
```
