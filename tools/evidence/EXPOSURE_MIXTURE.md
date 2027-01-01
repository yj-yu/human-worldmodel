# Can a learned blend transfer to a second oral glucose study?

[Plan](EXPOSURE_MIXTURE_PLAN.md) · [Development study](EXPOSURE_DELAY.md) ·
[Forecast archive](exposure_mixture_fit.json) · [Scores](exposure_mixture_score.json)

## Independent data source, overlapping investigators

[Chen et al. (2023)](https://doi.org/10.1038/s41467-023-36946-7),
[NCT03790839](https://clinicaltrials.gov/study/NCT03790839), studied
sitagliptin, the combination and dorzagliatin in 15 people with type 2
diabetes. This is another sequential study, with group **means**.
Development used [Liu et al. (2026)](https://doi.org/10.1038/s41467-026-71798-x)
group **medians**. The order here describes our analysis. This is a
retrospective transfer test. Nine time-by-group results have repeated
observations in the same trial.

Take the two delayed predictions G (gamma) and S (sustained) from the
development study. For its nine late medians y, set the weight on S to
Σ[(S−G)(y−G)] / Σ[(S−G)²], clipped to [0, 1]. The result was
0.6022417895. The [plan](EXPOSURE_MIXTURE_PLAN.md) at `7ec58216`
locked that weight and the comparisons before examining the new curves.
We had seen some reported areas, the trial design and the caption.
All target fits use time zero and the four readings through 120 min.
No group receives an empagliflozin signal. Group assignments never enter
the response equations. Thus forecasts require early measured glucose
and cannot predict an interaction from drug names.

We archived those forecasts and 30 one-at-a-time early reading
perturbations at `e8a5762f` before reviewing the 150, 180 and 240 min
markers. The scorer checks the forecast hash. It applies no correction.

## A discrepancy in the source

[Supplementary Figure S3a, p. 5](https://pmc-oa-opendata.s3.amazonaws.com/PMC10014962.1/41467_2023_36946_MOESM1_ESM.pdf)
disagrees with its caption. We preserve each shape across the early and
late readings. The archive keys `sita` and `dorza` came from the caption.
Use the scorer's mapping by marker when interpreting the archive.

| Marker | Caption | In-plot key | Integrated mean increment, mg·h/dL |
|---|---|---|---:|
| Triangle | Sitagliptin | Dorzagliatin | 337.77 |
| Circle | Combination | Combination | 224.34 |
| Square | Dorzagliatin | Sitagliptin | 372.40 |

The reported iAUCs are 378 for sitagliptin, 253 for the combination and
339 for dorzagliatin. The closer agreement with the in-plot key is
suggestive. The iAUC and figure populations can differ (9/15/14 versus
15/15/14 in this drug order), and integration of the circle is also off.
We leave monotherapy identification unresolved. Results are indexed
by **shape**, including in exported rows. This ambiguity cannot change
the pooled forecast comparisons.

For the embedded 787 × 587 image, y = 478.5 and 80.0 pixels map to 0
and 400 mg/dL. Marker centers are in the [fit](exposure_mixture.py)
and [score](exposure_mixture_score.py) modules. The paper supplies the
means through a figure. Decimals describe the reproducible digitization.

## Late MAE, mg/dL

| Forecast | Triangle | Circle | Square | Pooled |
|---|---:|---:|---:|---:|
| Hold | 105.56 | 106.90 | 82.98 | 98.48 |
| Gamma, immediate | 37.73 | 51.01 | 21.40 | 36.71 |
| Gamma, delayed | 14.35 | 25.60 | 10.45 | 16.80 |
| Sustained, immediate | 26.83 | 36.64 | 8.95 | 24.14 |
| Sustained, delayed | 29.57 | 21.57 | 51.56 | 34.23 |
| Learned blend | 12.10 | 6.09 | 33.14 | 17.11 |
| Fixed half and half | 10.44 | 5.00 | 28.40 | 14.61 |

The learned blend improved pooled MAE versus the immediate gamma
reference but failed the locked criteria. It missed the square by more
than the reference and did worse overall than the delayed gamma component.
The fixed blend had lower pooled error. Choosing a new model from this
table would require a fresh test.

Each of 15 early marker centers was moved up and down by three pixels
in separate refits. None of these 30 reversed the learned versus fixed
pooled ordering. Eleven reversed the comparison with delayed gamma.
With the early centers fixed and each late marker free to vary by three
pixels, the learned minus fixed pooled MAE spans +1.70 to +3.16 mg/dL.
Each paired comparison uses the same outcome for both forecasts. These
are reading sensitivities, excluding systematic axis errors, sampling
variation and changes in treatment or population.

## Reproduce

```sh
python -m tools.evidence.exposure_mixture --out /tmp/mixture-refit.json
python -m tools.evidence.exposure_mixture_score --out /tmp/mixture-score.json
python -m pytest -q tests/test_exposure_delay.py
```

The first command needs SciPy. The second reads the original archive.
Optionally add `--supplement 41467_2023_36946_MOESM1_ESM.pdf` to verify
the source hash. No participant records, figure images, treatment
recommendations or individual forecasts are included.

The [next test](EXPOSURE_RETURN.md) conditions directly on the level
and slope at two hours, with three more publications for evaluation.
