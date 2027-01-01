# Can a reported standard deviation coexist with its range?

[Arithmetic checks](summary_bounds.py) · [Audited values](summary_bounds.json) ·
[Tests](../../tests/test_summary_bounds.py) · [Separate glyburide study](EXPOSURE_PET.md)

[Geist et al. (2026)](https://doi.org/10.1016/j.molmet.2026.102477)
used a glucose analogue in dynamic PET before and after two weeks of
SGLT2 inhibition. Section 2.6 reports 17 evaluable human datasets out of
20. Table 1 reports mean ± SD with minimum and maximum in parentheses.
The group received either empagliflozin or dapagliflozin. The tracer
reports renal glucose handling. It does not measure the distribution
of either medicine. The reported activity fell from 33 ± 6% to 10 ± 6%.
Do not use a static kidney signal or urinary glucose concentration as
a substitute for that dynamic quantity.

We checked all 20 table cells with a mean, SD and range. The XML, the
[PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC13833530.1/PMC13833530.1.pdf)
and the abstract agree on the follow-up urine glucose summary.
In the original units of mmol/L, **155 ± 7 (41–269) is incompatible
with a conventional SD and this sample size**. We found no correction
linked to the DOI in the Europe PMC or Crossref records checked on
2027-01-01. The check assumes that the summaries describe the same
unweighted observations and use the same units. It cannot determine
what was intended, whether a different denominator was used, or
whether a number was mistyped.

## Bounds with rounding

Let n denote the number of observations, d the degrees-of-freedom
adjustment (1 for sample SD, 0 for population SD), x and y the minimum
and maximum, and m the mean. Two squared deviations alone give

    (n − d) s² ≥ (m − x)² + (y − m)² ≥ (y − x)² / 2.

Any one deviation D must be offset by the other n−1 deviations with
sum −D. By Cauchy's inequality,

    (n − d) s² ≥ D² + D² / (n − 1).

The upper bound follows by averaging (z − x)(y − z) ≥ 0 over the
observations z and deducting the squared mean,

    (n − d) s² ≤ n (y − m)(m − x).

In each check allow half a unit of the last printed place independently
in each quantity. For example, the smallest possible width of 41–269
is 268.5 − 41.5 = 227. Even allowing an SD up to 7.5, the first bound
requires at least 40.128 for n = 17 and d = 1. This discrepancy also
survives n = 20 and d = 0 (lower bound 35.892). A smaller sample with
that same range only increases the minimum SD.

| Table 1 cell | Reported | Min sample SD, n = 17 | Min population SD, n = 17 | Min sample SD, n = 20 |
|---|---|---:|---:|---:|
| Albumin/creatinine, initial (mg/mmol) | 133 ± 424 (5–1824) | 435.503 | 422.500 | 397.785 |
| Urine glucose, initial (mmol/L) | 3 ± 9 (0.1–41) | 9.535 | 9.250 | 8.709 |
| Urine glucose, follow-up (mmol/L) | 155 ± 7 (41–269) | 40.128 | 38.930 | 36.824 |

The first two flags depend on the SD convention or the sample size,
and the second is near a rounding boundary. Treat them as questions
for the source. The remaining 17 summaries pass these necessary
checks. Passing cannot establish that the measurements were correct.

The variance accessor rejects flagged cells before they can be used
to weight a fit. None of these 20 renal-study summaries entered the
[paired PET models](EXPOSURE_PET.md) or the [oral drug
model](EXPOSURE_CIRCULATION.md). We do not replace an SD by its bound,
equate SD with standard error, or extrapolate an individual's response.

## Reproduction

```sh
python -m tools.evidence.summary_bounds
python -m pytest -q tests/test_summary_bounds.py
curl -fL https://www.ebi.ac.uk/europepmc/webservices/rest/PMC13833530/fullTextXML -o /tmp/renal-pet.xml
python -m tools.evidence.summary_bounds --xml /tmp/renal-pet.xml
```

The archive pins the article XML by SHA-256. If the upstream bytes
change, inspect the table and any published corrections before
refreshing. The alternative sample size of 20 is only a sensitivity
check. The published summary and code here use no individual
images. Values adapted from Table 1, Geist et al., 2026,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
