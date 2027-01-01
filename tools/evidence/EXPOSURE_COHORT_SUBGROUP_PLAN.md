# Can the model recover differences within one randomized trial?

[Study](https://clinicaltrials.gov/study/NCT02589639) ·
[Article and Figure S2](https://pubmed.ncbi.nlm.nih.gov/31692244/) ·
[Baseline calculation](cohort_subgroups.py) · [Frozen estimates](cohort_subgroups.json)

**Secondary retrospective check, week 16.** The [main benchmark](EXPOSURE_COHORT.md)
already includes the overall estimate. We know the overall arm results,
the paper's design, Table 1, the subgroup labels, and qualitative discussion
including interactions with renal function, BMI and HbA1c. The entire
publication and archive are public. We checked the source hashes and read
the left labels of Figure S2, but have yet to extract its subgroup estimates
or confidence limits. Fix the following analysis and all model numbers first.
Do not count this study again in the main benchmark.

The primary version uses the [original forecast](cohort_forecast.json)
from 1d7167a7, keeping precisely the same 100,000 candidates, screening
rules and weights. The matched age, fraction female and HbA1c are 58.7,
73/266 and 8.75%. The sensitivity adds the four Table 1 means BMI 26.9,
eGFR 84.2, diabetes duration 13.8 years and FPG 161.3 mg/dL by entropy
balancing. It retains the registry's more precise HbA1c. There is no
Japanese nationality term or mapping to a US race and origin code.
Insulin treatment type is unavailable in the simulator. Neither is
the C-peptide screen. We do not model the washout or rescue treatment.

Predicted differences in HbA1c change versus placebo, in percentage
points. Each cell shows the 10 and 25 mg arms in that order.

| Baseline subgroup | Original | With extra means |
|---|---:|---:|
| Age 20–49 y | −0.882 / −1.009 | −0.805 / −0.918 |
| Age 50–64 y | −0.730 / −0.829 | −0.663 / −0.749 |
| Age 65–74 y | −0.641 / −0.724 | −0.571 / −0.642 |
| HbA1c <8.5% | −0.681 / −0.773 | −0.612 / −0.692 |
| HbA1c ≥8.5% | −0.760 / −0.864 | −0.690 / −0.780 |
| BMI <25 | −0.749 / −0.843 | −0.667 / −0.751 |
| BMI 25 to <30 | −0.729 / −0.826 | −0.652 / −0.737 |
| BMI 30 to <35 | −0.732 / −0.832 | −0.660 / −0.751 |
| Male | −0.755 / −0.859 | −0.685 / −0.776 |
| Female | −0.655 / −0.741 | −0.586 / −0.660 |
| eGFR ≥90 | −0.797 / −0.910 | −0.745 / −0.848 |
| eGFR 60 to <90 | −0.659 / −0.745 | −0.612 / −0.689 |
| eGFR 45 to <60 | −0.573 / −0.642 | −0.532 / −0.594 |

For each of the five splits, form every pair of levels at the same amount.
Calculate the absolute error in their predicted difference of treatment
contrasts. Average pairs within each amount, then amounts, then the five
splits equally. Compare against predicting an identical treatment contrast
for all levels within a split (zero gradient). This prevents a common
shift in the study mean from counting as heterogeneity. Also report
mean absolute error of cell effects with the same nested averaging,
including as a control each arm's original overall prediction, and
describe intervals. No tests treating overlapping cells as independent.

Use the stated figure labels. Exclude unsupported insulin types, sparse
categories omitted by the investigators and any different cut points.
Record omissions. Repeat descriptively after requiring at least 20
observations on both sides of a contrast in every included cell.
Report the number of surviving split–amount pairs and compare only on
common support. Report failure if a model does worse than zero gradient.
The estimates are adjusted population summaries and have sampling error.
This check cannot identify an individual's effect or validate race,
ethnicity or nationality as a modifier of response.

For reproduction, run `python -m tools.evidence.cohort_subgroups`.
Pass `--article FILE` to re-extract the Table 1 means from the archived
[open XML](https://pmc-oa-opendata.s3.amazonaws.com/PMC7065067.1/PMC7065067.1.xml).
The JSON contains both source digests and the figure archive URL.
Its own SHA-256 is `32eb4b2753f64b736bdf264f223a076744d3d54f20182418ef9608cb4b4501dd`.
