# Beyond 24 h · frozen before reading the remaining test means

[Plan fae68c9d](EXPOSURE_REFERENCE_LATE_PLAN.md) · [Code](exposure_reference_late.py)
· [All predictions](exposure_reference_late_fit.json)

No test observation after 24 h is required. The inputs in addition to
the previous lock are the reference tail and, only for the last three
benchmarks, the archived test data through 24 h. Choosing the physical projection by its 24 h error selects the
alternative in both studies. It has the higher penalized cost on the early fit in
each study. It preserves much more drug in the slow compartment.

| Trial | h | Measured reference | Learned | Half | Primary physical | Alternative physical |
|---|---:|---:|---:|---:|---:|---:|
| Chen | 36 | 4.477 | 3.945 | 3.432 | 2.585 | 7.414 |
| | 48 | 3.295 | 2.303 | 1.605 | 0.769 | 5.966 |
| | 72 | 0.990 | 0.506 | 0.261 | 0.068 | 3.946 |
| Jiang | 34 | 9.900 | 9.826 | 9.169 | 7.965 | 19.223 |
| | 48 | 4.200 | 3.616 | 2.953 | 1.954 | 14.738 |

Values are group means or predictions in ng/mL. Both starts use the
same reference template. Only the last two columns describe unadjusted
physical projections. The two solutions for Jiang at 48 h still have
0.046 vs 3.036 mg in the slow pool and have lost 5.666 vs 6.131 mg
through urinary parent. Neither mass has been measured here.

SHA-256 of the forecast archive is
`183be5af9577a629c3405e27aff5ee99658053755ed555d5f2636e4b856f0c13`.
Use `python -m tools.evidence.exposure_reference_late --verify` for
an independent SciPy matrix exponential check, adding
`--sources /tmp/reference-means` to read the two archived reference
files instead of the included reference points.

Adapted constants and group means © Alejandro, Elias, Babaeva and
König (2026), [Zenodo 18480677](https://doi.org/10.5281/zenodo.18480677).
The derived tables retain [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
