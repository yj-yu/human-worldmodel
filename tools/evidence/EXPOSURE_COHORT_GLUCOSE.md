# Checking both links between exposure and HbA1c

[Main results](EXPOSURE_COHORT.md) · [Follow-up plan](EXPOSURE_COHORT_GLUCOSE_PLAN.md) ·
[Fasting scores](cohort_glucose.json) · [Later case checks](cohort_cases.json)

The frozen forecasts include fasting glucose as well as HbA1c.
Six fixed studies had a same-week fasting endpoint in the reviewed
registry tables. We planned this exploratory check after seeing HbA1c
and before extracting the associated FPG outcomes. Each study has
equal weight.

| Registered trial | Historical mg | FPG trial difference, mg/dL | FPG error, mg/dL | Glucose term, pp | Remaining, pp |
|---|---:|---:|---:|---:|---:|
| NCT01193218 | 10 | −29.34 | +1.73 | +0.042 | −0.008 |
| | 25 | −37.76 | +6.26 | +0.151 | +0.039 |
| NCT01370005 | 10 | −22.42 | −3.43 | −0.082 | +0.083 |
| | 25 | −31.64 | +2.24 | +0.054 | −0.099 |
| NCT01649297 | 10 | −17.40 | −7.15 | −0.184 | −0.027 |
| | 25 | −22.50 | −5.49 | −0.141 | −0.078 |
| NCT01734785 | 10 | −32.43 | +3.97 | +0.103 | −0.048 |
| | 25 | −37.65 | +5.20 | +0.134 | −0.273 |
| NCT03351478 | 25 | −19.82 | −10.57 | −0.272 | −0.010 |
| NCT04233801 | 10 | −20.05 | −7.65 | −0.196 | +0.475 |
| | 25 | −24.13 | −7.30 | −0.187 | +0.371 |

Errors are prediction minus observation. The last two columns sum
to the HbA1c residual before rounding. Under the model's ratio of
mean changes, the first term represents the part attributable
arithmetically to missing the fasting contrast. The second is the
residual if the observed contrast were supplied. No causal attribution.

| FPG approach | MAE | Bias | RMSE |
|---|---:|---:|---:|
| Matched | 5.963 | −2.730 | 6.572 |
| Reference at protocol | 6.254 | +0.379 | 6.919 |
| Fixed −25 mg/dL | 6.057 | +1.246 | 7.016 |

Fasting MAE barely improves over a constant. In the same six trials
HbA1c MAE is 0.160 pp before substitution. The glucose term alone
has MAE 0.152. With observed fasting change supplied, the remaining
MAE is 0.127, but RMSE goes from 0.188 to **0.197**. The fixed
0.466 / 18.0156 gain gives MAE 0.132 and RMSE 0.198.
Both substitutions depend on future measurements. A new forecast
should be scored before making either substitution.

## Two post hoc case investigations

**Different changes after eating.** In [NCT04233801](https://clinicaltrials.gov/study/NCT04233801?tab=results)
the same 24-week record includes two-hour postprandial glucose.
The contrasts are −56.32 and −60.71 mg/dL versus fasting values
of −20.05 and −24.13. The two effects vary by sampling context.
A fasting-only turnover model misses the rest of the day. This
motivates a separate meal-response check with measured daily glucose.
Two isolated values cannot identify the integrated glucose profile.
[Insulin combination study](https://pubmed.ncbi.nlm.nih.gov/36864540/).

**Largest main error.** The [NCT02453555 publication](https://pubmed.ncbi.nlm.nih.gov/29766636/)
reports additional baseline means and a −40.18 mg/dL (SE 3.33)
24-week fasting contrast absent from the registry fields used above.
This is a separate case selected on error. Table 1 has 93 and 182
participants for pooled baseline matching, except 181 in the latter
group for FPG. The initial sample's mean BMI of 30.93 exceeds
the trial's pooled 26.20. Reweight the same candidate pool without
changing the PK or PD coefficients.

| Baseline inputs added | FPG prediction, mg/dL | HbA1c prediction, pp | HbA1c residual, pp |
|---|---:|---:|---:|
| None | −28.46 | −0.731 | +0.409 |
| BMI | −29.33 | −0.752 | +0.388 |
| FPG | −28.65 | −0.736 | +0.404 |
| BMI, HbA1c, FPG, eGFR, duration | −29.47 | −0.756 | +0.384 |

Including these additional summaries leaves a substantial error.
Substituting the *observed week 24* fasting contrast into the original
gain gives −1.033 against −1.14. The residual after this substitution
is +0.108 pp. Baseline case mix alone does not explain the gap.
The different background treatment, model assumptions and
selection all remain plausible contributors. We added no group or
trial-specific multiplier to the simulator.

Run `python -m tools.evidence.cohort_glucose` and
`python -m tools.evidence.cohort_cases`. The first accepts
`--sources DIRECTORY` with pinned registry files. For the second,
also pass `--article FILE` with the [JATS XML](https://pmc-oa-opendata.s3.amazonaws.com/PMC6099460.1/PMC6099460.1.xml)
identified by digest in [the case reader](cohort_cases.py).
