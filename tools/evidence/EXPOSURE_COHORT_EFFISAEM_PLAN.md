# Can a virtual population predict sex and age contrasts in EFFISAEM?

[Baseline-only reader](cohort_effisaem_source.py) · [Inputs](cohort_effisaem_baseline.json) ·
[Forecast](cohort_effisaem.py) · [Predictions fixed before scoring](cohort_effisaem_lock.json)

## Comparison chosen before extracting the changes

[Saifuddin et al.](https://doi.org/10.4103/ijem.ijem_189_23) followed
adults with type 2 diabetes at 21 outpatient sites across Bangladesh.
We chose this study because it reports 12-week changes within both sex
and age groups in one empagliflozin cohort. The article is public.
We used metadata, methods, headings, Table 1 and the **baseline** column
of Table 2. We fixed this plan and the numerical forecasts before reading
the week 12 or change columns. This is a retrospective exercise, without
independent blinding or prospective registration.

* Take HbA1c change as week 12 minus baseline in percentage points (pp).
  Use the published difference if its orientation agrees with the two
  displayed means after allowing for rounding. Reverse the sign and
  endpoints together when the source reports a reduction. Flag
  discrepancies and show the direct subtraction too. Keep any
  inconsistencies visible.
* Primary contrast is **female minus male** change. The secondary
  contrast is **20–50 minus >50 years**. Use Table 2 as published.
  Compare absolute error with the error from predicting equal group
  changes (zero gap). Also report the raw group levels of change.
  A closer point forecast alone cannot establish a difference.
* Vary each displayed change by half its last printed unit. Compare
  both errors at the same contrast values, including interior kinks.
  If the published limits describe 95% intervals for change, also
  propagate their endpoints by subtraction as a stress range. The
  latter has no nominal 95% coverage for the contrast. As an additional
  approximation only, use quadrature of half-widths for disjoint groups
  under independent normal errors. Site effects and shared decisions
  can break this assumption. Do not use within-group significance
  tests as evidence of a difference across groups.
* Separately check the overall mean, BMI, HbA1c and eGFR bands,
  and overall fasting plasma glucose (FPG) if units and timing
  allow. Use within-partition mean absolute error across cells
  and also center the changes on the overall change to expose
  variation missed by a common shift. Keep denominators separate.
  Do not pool the five partitions as independent samples.
* Scores are descriptive. Treatment may change in response to health.
  There is no concurrent untreated arm. We cannot recover drug effects,
  assess patient ranking or judge clinical suitability from these data.

## What the synthetic population represents

The study enrolled adults aged 18–70 with HbA1c ≥7.5% and eGFR ≥30.
Table 1 covers 1,340 adults from age 20. Its sex counts are 636 female
and 704 male. The two age bands have 678 and 662 members. The safety
table has a different denominator and is outside this analysis. We
cannot reproduce additional exclusions for comorbidity and medication
history. We do not infer anyone's ethnicity from a study's location.

The simulator permits HbA1c up to 10.5%. On [7.5, 10.5], the
[variance bound](https://doi.org/10.1080/00029890.2000.12005203)
at the reported mean 9.9% is (10.5−9.9)(9.9−7.5). The corresponding
maximum sample SD is 1.2004 pp at n=1,340. Even taking 9.85%, it reaches
only 1.2364 pp. The printed SD of 1.4 implies at least 1.35 pp.
The highest band alone has mean 11.2%. **The full baseline distribution
is impossible in this engine.** We make no forecasts of absolute final
HbA1c, target rates or learned regression outputs here.

The [turnover model](../../src/human_worldmodel/trials/response.py)
uses FPG and other clinical traits to compute *changes*. Conditional on
these, the numerical starting HbA1c affects only the absolute endpoint.
We use 8, 9.25 and 10.25 as in-range **band codes** with masses
178/1340, 612/1340 and 550/1340. We check that moving every code to
either input limit, after forming the groups and weights, leaves all
simulated changes identical. This does not validate the equations in
more severe disease. Table 1 puts 10% in the highest band. Table 2
labels that band >10%. The corresponding counts may differ.

## Building one possible joint distribution

1. Generate 65,536 candidates, seed 124527. Use maximum entropy on
   age in years (20–70) and on grids of height (130–208 cm by 0.1),
   BMI (18–48 by 0.05), eGFR (30–135 by 0.1) and FPG (75–260 mg/dL
   by 0.1), initially matching each mean, sample SD and reported band
   proportions. Convert glucose with 18.0156 mg/dL per mmol/L.
2. Draw age and recorded sex independently initially. Use the
   [pooled NHANES model](EXPOSURE_COHORT_FIT.md) for conditional ranks,
   including the link between HbA1c bands and glucose. Retain the survey
   model for missing diabetes duration and calculate weight from height
   and BMI. The [rank transport](../../src/human_worldmodel/trials/transport.py)
   assumes that part of the US dependence structure transfers. Survey
   group indicators have zero coefficients. These samples are synthetic.
3. Apply [entropy balancing](https://doi.org/10.1093/pan/mpr025) with
   26 equalities. Twelve constrain first and second moments of six
   measurements including body weight, using (n−1)/n for squared
   sample SD. Eight match the five marginal partitions, omitting
   redundant shares. Six approximate severity associations. To impose
   the last six, assign each band the published mean 7.9, 9.3 or 11.2
   as an auxiliary score and match its between-group contrasts to
   reported **starting** HbA1c contrasts. This preserves differences
   while allowing a common rounding offset per partition. These scores
   never enter pharmacology. Also run without these six constraints.
4. Report inverse sum of squared weights and largest share. Using only
   reweighting of the original US draws gave effective size 172. The
   primary rank transport gives 15,060 and maximum weight 0.501%.
   These describe simulation concentration. The BMI <23 band alone
   has effective size about 75. Treat it as fragile.

## Prespecified simulation

Apply the [Baron et al. population equations](https://doi.org/10.1007/s13300-016-0174-y)
at fixed effects and a common never-smoking assumption. Hold the initial
10 mg protocol through week 12. Represent the baseline metformin and
sulphonylurea margins as a common mixture across every profile, with
34 combination, 934 metformin and 372 remaining weights out of 1,340.
The overlap is assumed. Other therapies, including insulin, could change,
and lifestyle measures were intensified. The model gives them zero
additional drift. The study allowed a decision at week six. An alternative
takes everyone through a 10 to 25 mg switch then, carrying glucose and
HbA1c changes forward. Avoid comparisons by achieved dose because that
decision used on-treatment glucose. No treatment recommendations.

| Prediction | Overall | Female | Male | 20–50 | >50 |
|---|---:|---:|---:|---:|---:|
| HbA1c change, pp | −0.7080 | −0.6547 | −0.7562 | −0.7982 | −0.6157 |
| FPG change, mg/dL | −28.20 | −26.26 | −29.96 | −31.67 | −24.66 |
| Dose-interval AUC, ng·h/mL | 1077 | 1137 | 1023 | 991 | 1166 |

All alternatives are sensitivity checks. They cover a second seed,
independent traits, original survey scales, removing height and weight
constraints, removing severity contrasts, using observed FPG directly
in turnover, residual biological variation, current smoking and
switching at six weeks. No selection among them after scoring.

## Unknown associations

Use the [finite population solver](../../src/human_worldmodel/trials/margins.py)
to change only the weights, preserving all 26 equalities. Given reference
weights w, a group indicator G with fixed share p and change d, the
contrast is the expectation of s=(G−p)d/[p(1−p)]. Minimize and maximize
that expectation over distributions q with [relative entropy](https://doi.org/10.1287/moor.2015.0776)
D(q || w) ≤ ε. Choose stress radii 0.01 and 0.05 nats per person,
without fitting them to outcomes. These are conditional sensitivity
ranges, with **no sampling or clinical coverage guarantee**.

For centered constraints X, any positive η and multiplier β give the
upper bound η(ε + log Σ w exp[(s + Xβ)/η]). Exponential weights attain
equality when balanced and the radius binds. Solve with backtracking
and check both dual gaps, balance and attained radius. Repeat with −s.
Separately calculate the least divergence needed for a zero gap.
Repeat with hypothetical subgroup FPG and eGFR differences fixed at
their modeled values. This measures the potential importance of missing
cross-tabulations, without claiming observed improvements.

| Signed HbA1c difference, pp | Reference | ε=0.01 | ε=0.05 | Least divergence for zero |
|---|---:|---:|---:|---:|
| Female − male | +0.1014 | +0.042 to +0.160 | −0.030 to +0.231 | 0.0297 |
| 20–50 − older | −0.1825 | −0.233 to −0.131 | −0.294 to −0.067 | 0.1291 |

Also rerun each profile with both sex inputs. Average the within-profile
difference over each group's covariates with equal weight on each group.
The remaining difference comes from the composition of those groups in
the model. This is a calculation about equation inputs. It does not
describe a medical intervention.

## Reproduction

Use Python 3.11+ with NumPy. The XML is © 2024 Indian Journal of
Endocrinology and Metabolism, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The repository stores factual aggregates, code and forecasts. Keep the
[Europe PMC XML](https://www.ebi.ac.uk/europepmc/webservices/rest/PMC11642514/fullTextXML)
outside the checkout. The reader requires the release digest in
[the baseline record](cohort_effisaem_baseline.json). Skip the first
command to replay wholly offline.

```sh
python -m tools.evidence.cohort_effisaem_source "$XML"
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -m tools.evidence.cohort_effisaem
python -m pytest -q tests/test_trial_margins.py tests/test_cohort_effisaem.py
```
