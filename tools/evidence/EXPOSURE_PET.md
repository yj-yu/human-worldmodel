# When the liver signal falls and the blood signal rises

[Protocol 15fed2ef](EXPOSURE_PET_PLAN.md) · [Aggregate results](exposure_pet.json) ·
[Calculation](exposure_pet.py) · [Independent check](exposure_pet_verify.py) ·
[Summary consistency checks](SUMMARY_BOUNDS.md) ·
[Error cancellation and learned weights](EXPOSURE_PET_POOLING.md) ·
[Research draft](../../docs/research/tracer-pet.html)

**A measured change in blood exposure had the wrong direction for liver
exposure in 9 of 10 people.** A model that learned the liver partition
during inhibition from other participants recovered the direction in
all 10. With no second blood measurement our integrated mass balance
missed its prespecified criterion. The difference matters when asking
which internal changes can be inferred from an earlier visit alone.

## A tracer in humans

[Marie et al. (2025)](https://doi.org/10.1016/j.apsb.2025.03.030)
imaged [¹¹C]glyburide (glibenclamide) before and during inhibition of
hepatic uptake by rifampicin. They corrected for physical decay. The
blood signal came from the left ventricle and aorta on the scan.
The response is an integrated standardized uptake value, **SUV·min**,
over the first 30 minutes. This is neither venous parent concentration
nor tissue drug mass. SUV is a normalized PET signal. Tissue signal
also includes local blood. These experiments cannot predict the
effects of combining medicines in practice.

[Table S1](https://pmc-oa-opendata.s3.amazonaws.com/PMC12144993.1/mmc1.pdf)
contains 16 baseline and 10 follow-up scans. Only the ten pairs enter
the models. We reproduced the reported arithmetic mean of within-person
changes in blood, +24.1% (sample SD 24.25 percentage points), and liver,
−49.74% (SD 9.55). The means of the two visits have a different ratio.
For instance, 275.08 / 228.28 gives a 20.5% rise. For partition K, take
the area of an individual tissue divided by that person's blood area
on the same visit. Mean liver K fell from 2.243 to 0.899.

| Signal | Pairs | First area | Second area | Mean change % | Increased |
|---|---:|---:|---:|---:|---:|
| Blood | 10 | 228.28 | 275.08 | +24.10 | 9 |
| Liver | 10 | 502.43 | 247.98 | −49.74 | 0 |
| Kidney | 10 | 221.25 | 248.92 | +14.55 | 7 |
| Spleen | 10 | 105.50 | 124.94 | +20.41 | 8 |
| Myocardium | 10 | 106.38 | 137.36 | +37.58 | 9 |
| Pancreas | 10 | 159.82 | 172.56 | +13.74 | 6 |
| Brain | 9 | 5.20 | 7.05 | +40.31 | 8 |
| Muscle | 10 | 8.65 | 11.40 | +36.59 | 8 |

Images from this protocol also appear in a
[whole-body kinetic model](https://doi.org/10.1007/s40262-025-01562-9)
and a [network analysis](https://doi.org/10.1186/s13550-025-01348-x).
They help interpret the experiments. They do not supply independent
validation observations. The kinetic model represented the interaction
as an increase in an effective liver-to-blood rate. The original study
measured lower net uptake by an integration plot. These descriptions
address different parameters. A change in K alone cannot identify
separate transport rates or molecular inhibition constants.

## Test with the second visit withheld

Leave one volunteer out of all parameter estimation. Supply that
person's baseline areas only. Estimate a geometric mean second-visit
liver K on the remaining nine. The [budget](EXPOSURE_PET_PLAN.md)
treats the liver separately and maintains the baseline integrated
volume coefficient for the rest of the body. The anatomical coefficient
of 0.021 L/kg comes from `FVli` in the [released physiological
parameters](https://doi.org/10.5281/zenodo.18480677). We transferred
no drug-specific parameters. A unit input over 1 min, no loss of
label and a 30 min window give 29.5 integrated minutes. Predicted
areas conserve this assumed total. The independent coefficient for
the rest of the body need not remain stable under inhibition.

Each error factor is exp(mean |log(estimate / observation)|), best
at one. The seven-tissue summary first averages within each tissue,
then averages log errors across tissues equally. MAE uses SUV·min.

| Second-visit estimate | Blood factor | Liver factor | Seven tissues | Liver MAE | Liver direction |
|---|---:|---:|---:|---:|---:|
| Carry first values | 1.310 | 2.025 | 1.426 | 254.45 | 0/10 |
| Other volunteers' geometric means | **1.103** | **1.198** | **1.187** | 44.36 | 10/10 |
| Learn paired changes per tissue | 1.175 | 1.206 | 1.257 | **44.26** | 10/10 |
| Scale every tissue by learned blood change | 1.175 | 2.460 | 1.384 | 362.48 | 0/10 |
| Integrated label budget | 1.132 | 1.246 | 1.254 | 54.74 | 10/10 |

The budget got 9/10 blood directions and all liver directions right,
yet lost to the simple second-visit geometric means on all three
factors. Holding the rest-of-body coefficient fixed and inserting the
actual second-visit blood and liver areas missed the label budget by
3.45 min on average in absolute terms. Five estimates were high.
The effective coefficient changed by +9.85% on average with SD 35.57
percentage points. Treating it as fixed is a substantive assumption.
Changing the assumed liver fraction to 0.016 or 0.026, or changing
the integrated budget to 27 or 30 min, never beat the simple geometric
means on the seven-tissue factor (1.253–1.279 vs 1.187).

## Now reveal second-visit blood

The estimate for each tissue is the measured second blood area times
a partition. Personal means keep each volunteer's own first partition.
Liver replacement uses the other volunteers' geometric mean second
liver partition, with all other tissues unchanged. Pooled partitions
use this approach in every tissue. Paired K learns the geometric mean
within-person ratio K1/K0 separately in each tissue.

| Error factor | Personal K0 | Replace liver | Pool K1 | Paired K |
|---|---:|---:|---:|---:|
| Liver | 2.460 | 1.125 | 1.125 | 1.180 |
| Kidney | 1.143 | 1.143 | 1.138 | 1.130 |
| Spleen | 1.088 | 1.088 | 1.116 | 1.092 |
| Myocardium | 1.228 | 1.228 | 1.129 | 1.257 |
| Pancreas | 1.171 | 1.171 | 1.147 | 1.210 |
| Brain | 1.243 | 1.243 | 1.133 | 1.268 |
| Muscle | 1.175 | 1.175 | 1.170 | 1.196 |
| **Seven tissues** | **1.304** | **1.166** | **1.137** | **1.189** |

The conditional replacement passed both prespecified comparisons.
Liver MAE fell from 379.28 to 28.17 SUV·min. The seven-tissue factor
stayed lower after deleting each volunteer in turn and redoing all
fits. The change in this factor ranged from −0.144 to −0.131 against
personal K0, and from −0.114 to −0.028 against baseline-only learned
paired changes. Pooled K1 had the lowest overall factor, at a cost
in spleen. These folds overlap. They are neither independent trials
nor a population uncertainty interval. The exploratory counts within
a factor of 1.25 in the JSON have no clinical threshold interpretation.

The result is conditional on an observed, image-derived 30 min blood
area. Replacing it with a venous draw or a predicted concentration
would change the question. Liver was chosen with knowledge of these
results. The inhibition condition, tracer route and sampling window
are specific to this study. The [single oral empagliflozin
analysis](EXPOSURE_TRANSIENT.md) remains a separate experiment.
The [rifamycin literature review](https://doi.org/10.1080/25310429.2026.2640663)
highlights limits of generalizing studies in healthy volunteers.
[Canagliflozin PET](https://doi.org/10.1002/cpt.2886) addresses another
tracer and target occupancy. We did not transplant its tissue values.

## Reproduction

Download only the public supplement outside the repository. Poppler
`pdftotext` handles the text-order reader and PyMuPDF supports the
optional cross-check. All 180 available published K values agree
within the rounding intervals of their respective areas and ratios.
One baseline spleen entry in an unpaired visit and one follow-up brain
entry were unavailable. Keep the latter pair's other outcomes.
The second script reads PDF coordinates, assigns visit pairs in page
order and redoes 408 aggregate checks on factors, log biases, MAEs,
directions, mean areas and mean paired changes using scalar arithmetic to tolerance 10⁻⁸. Only aggregates enter version control.

```sh
curl -fL https://pmc-oa-opendata.s3.amazonaws.com/PMC12144993.1/mmc1.pdf -o /tmp/glyburide-pet-s1.pdf
python -m tools.evidence.exposure_pet /tmp/glyburide-pet-s1.pdf --cross-read --check
python -m tools.evidence.exposure_pet_verify /tmp/glyburide-pet-s1.pdf
python -m tools.evidence.exposure_pet_data   # check the offline aggregate adapter
python -m pytest -q tests/test_exposure_pet.py
```

Aggregates are adapted from Solène Marie et al. (2025), supplementary
Table S1, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Transformations include within-person ratios, means and held-out
comparisons. See the [source index](../../docs/15-source-index.md).
