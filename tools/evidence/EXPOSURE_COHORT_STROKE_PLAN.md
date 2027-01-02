# Can a simulated historical trial forecast outcomes at other hospitals?

[Machine-readable plan](cohort_stroke_plan.json) · [Data gate](cohort_stroke_source.py)
· [Model](../../src/human_worldmodel/trials/stroke.py) ·
[Enrollment](../../src/human_worldmodel/trials/stroke_population.py) ·
[Scores](cohort_stroke_metrics.py) · [Joint distribution](cohort_stroke_case.py)

This is a retrospective check of a historical randomized study. It has
no clinical or dosing use. We know the published aggregate results,
the variable dictionary, the correction note and earlier analyses. We
are committing this design before downloading the corrected participant
file. All predictions will be fixed in a second commit before decoding
outcomes at reserved hospitals. This is internal validation in a new
set of hospitals in the same trial, without any present-day cohort.

## Questions

1. **Primary.** How much does information at enrollment improve the
   six-month probability of death or dependence beyond age, recorded sex
   and trial assignment? The score is the paired mean Brier difference
   (clinical probability tree minus demographic probability tree).
   Lower is better. Everyone with known six-month status in the reserved
   hospitals counts once. Report the absolute difference and the percent
   reduction relative to the demographic loss.
2. How much of the joint presentation can a sample of virtual participants
   reproduce at other hospitals? Compare a conditional generator with the
   same generated values shuffled across people.
3. How do earlier survival information and baseline risk affect forecasts?
   Predict the mutually exclusive terminal states and separately predict
   selected 14-day events. Evaluate the known-survivor update only among
   people observed alive at 14 days with known outcomes at six months.
4. Does good risk prediction entail useful information about differences
   between randomized groups? Test whether adding many aspirin interactions
   improves a residual score on reserved hospitals. The primary evaluation
   above is prognostic. No person reveals their outcome under both arms.

## Sources and scope

- Sandercock P, Niewada M, Członkowska A. [International Stroke Trial
  database, version 2](https://doi.org/10.7488/ds/104), University of
  Edinburgh. [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).
  [Study archive](https://datashare.ed.ac.uk/handle/10283/128),
  [dictionary](https://datashare.ed.ac.uk/server/api/core/bitstreams/069dc665-f3c8-4c95-8ec0-bf6736e0c8ac/content),
  [database article](https://doi.org/10.1186/1745-6215-12-101) and
  [erratum](https://doi.org/10.1186/1745-6215-13-24). Corrected dates
  supersede a previous release. Check the repository-supplied size
  (4,798,288 bytes) and checksum before parsing the corrected CSV.
- The [1997 Lancet report](https://doi.org/10.1016/S0140-6736(97)04011-7)
  describes 19,435 people with suspected acute ischaemic stroke enrolled
  in 1991–96. Aspirin or avoidance was crossed with heparin or avoidance,
  including two heparin groups. Use intention to treat throughout. The
  trial predates current stroke care. We will reproduce the published
  marginal results as a data check after scoring. An observed difference
  between groups does not identify which person benefited.
- [PATH statement](https://doi.org/10.7326/M18-3667) and
  [explanation](https://doi.org/10.7326/M18-3668). We separate risk
  modeling from effect modeling. [Nguyen et al.](https://doi.org/10.1016/j.jclinepi.2020.05.022)
  illustrate the latter in IST. [Chen et al., 2026](https://doi.org/10.1093/aje/kwag065)
  found inconsistent validity across 17 methods using IST and CAST.
  We share the IST source. We do not have CAST participant data.
  This is a separate analysis of IST with related limitations.
- No ethnicity is recorded in the released baseline dictionary.
  We do not infer it from country or other proxies. No sample here
  can validate differences by self-reported identity. For a different
  study with such reports see the [Chicago validation](EXPOSURE_COHORT_CHICAGO.md).

Keep all original files outside this repository. Do not log individual
records, free text, identifiers, event dates or hospital codes. The public
artifacts contain model coefficients, an enrollment distribution, method
metadata and aggregate diagnostics. The data remain subject to their
source terms. Use synthetic examples only in the UI.

## Information boundary and allocation

Keep all randomized participants. Convert hospital number to canonical
decimal when possible. Assign all people sharing that number to the
same split using the first four bytes of the SHA-256 digest of the fixed
prefix `hwm-ist-hospital-v1/` and the canonical number. Reserve the group
when the big-endian integer is zero modulo three. No selection based
on group size, outcomes or effect estimates. The group identifier is
used only to split and estimate variation across hospitals. This is a
number-based partition, without assumptions about geographic distance.

One source file contains all time points. During training follow-up
columns from reserved rows remain opaque CSV fields. The parser never
accesses them and supplies a missing sentinel. Use a digest of the
rounded individual forecasts in source order for reproducibility and
report their means. The scorer will re-create the digest from the
masked input and check it before enabling follow-up access.

Use baseline age, recorded sex, pressure, symptom delay, waking,
pretrial aspirin and heparin, atrial fibrillation, consciousness,
CT timing and visible infarct, and eight documented deficits.
Include assigned groups in all nonconstant prognosis models.
Exclude dates, geography, later diagnoses, actual receipt, adherence,
complications, discharge destination and the study's own outcome
forecast fields. Pilot H and M represent the same heparin stratum.
Treat inability to assess a deficit as a separate level. Retain
missing continuous predictors using fixed centers and indicators.
Unknown atrial fibrillation in the pilot phase is one such marker.
It could also encode systematic differences in period or site.

## Forecasts

The primary outcome uses `OCCODE` 1 or 2 versus 3 or 4. Exclude missing
six-month labels from the primary score. Bound the paired loss difference
across the entire reserved sample by assigning missing labels their
per-person best and worst possible difference. This is a sensitivity
range. No missing-at-random assumption is needed for the bounds.

Estimate four ridge-logistic probabilities with summed Bernoulli loss.
The penalty is 4 times half the sum of squared non-intercept coefficients.
Use the fixed feature scales in `stroke.py`. There is no tuning. The
demographic tree uses age, age squared, missing age, recorded sex and
age by sex. The clinical tree adds the remaining presentation fields,
pressure curvature, age by altered consciousness and the joint arm and
leg deficit. Both include the two randomization factors.

| Conditional event | Training group |
| --- | --- |
| Death by 14 days | Known `SET14D` with `ID14` available |
| Later death by follow-up | Observed 14-day survivors with six-month status |
| Dependence at six months | Six-month survivors |
| Full recovery | Six-month independent survivors |

If the four conditional probabilities are e, d, c and r, the five states
have probabilities e, (1−e)d, Sc, S(1−c)(1−r), S(1−c)r with
S = (1−e)(1−d). Sum the first three to predict the composite. A day-14
survivor has e set to zero. This conditioning is purely prognostic.
Contradictory survival labels require investigation before fitting.

Predict the separate indicators `ISC14`, `H14` and `TRAN14` as additional
marginal events with the clinical inputs. They can overlap. Do not add
them to the terminal probabilities. Also report a constant forecast
derived from the training frequency and direct logistic forecasts.

Report binary Brier, log loss, midrank AUC, mean calibration error and
where defined a diagnostic logistic calibration intercept and slope.
Compute calibration in fixed 10-point probability bins. Score four final
states by summed multicategory Brier and log loss. Check ages 18–59,
60–69, 70–79, 80+, recorded sex and their intersections, alertness,
atrial fibrillation and selected motor presentations. Suppress
descriptive cells below 30 participants. Scores at small sites and
extreme risks may be imprecise. No subgroup inference or model choice
based on the best entry.

For paired differences, draw 4,000 resamples of whole held-out hospitals
with replacement. Use participant-weighted means within each replicate.
Report 2.5th and 97.5th percentiles conditional on this fit and partition.
They omit training uncertainty and are not simultaneous bounds.

## Separating prognosis from variation by randomized arm

Fit a direct logistic model for the composite with clinical main effects
and both trial factors. A second model adds interactions of centered
aspirin assignment with each baseline term except the intercept.
These additional coefficients have penalty 160 on the same scale.
For each reserved baseline and its assigned heparin group define

- m, the mean of the two direct main-effect forecasts over aspirin arms.
- τ, the forecast probability under aspirin allocation minus the forecast
  under avoidance. An additive logit has a varying absolute difference.
- A, the actual binary assignment. Y is the binary composite.

Keep m fixed across comparisons. Score the mean squared residual
`(Y − m − (A − 0.5)τ)²`, comparing the interaction model with the direct
main effects, a constant risk difference averaged over training inputs,
and zero. Compare their errors with the same hospital resamples. Examine
reserved quartiles of predicted risk and interaction-model contrast,
keeping ties together. Report raw arm proportions and the mean of
`2(2A − 1)(Y − m)`. The latter estimates a risk difference in expectation
under exact half-randomization with complete outcomes. Nominal one-half
is a working reference. The original balancing scheme and missing outcomes
limit this interpretation. No exact randomization test is claimed.

## Enrollment and internal replication

Use only training baselines. Smooth age with a 2.5-year kernel over
integer ages 18–105 by recorded sex. Draw the other fields in the fixed
order in `stroke_population.py` using regularized conditional logits.
Represent delay and pressure with predeclared bin values. Where either
side of a binary split has fewer than 30 people, use a smoothed intercept
alone. Co-occurrence in a generative ordering has no causal direction.
Generate 65,536 new synthetic adults and an independently shuffled copy
of each non-demographic column. Age and recorded sex remain paired.
The control preserves every marginal count.

Compare both sets against held enrollment before looking at subgroup
outcomes. Report RMSE of 16 prespecified pair prevalences and the marginal
errors. This check evaluates the frequency of joint presentations. It
cannot validate efficacy. Nominal assignment proportions for simulation
are half for aspirin and half, one quarter, one quarter across the
heparin groups. No replay of the actual allocation order is attempted.

## Reproduction

In an environment with NumPy, run the following in the project root.

```sh
python -m tools.evidence.cohort_stroke_fit --plan --check
python -m tools.evidence.cohort_stroke_source /tmp/hwm-ist-study --download
OPENBLAS_NUM_THREADS=1 python -m tools.evidence.cohort_stroke_fit /tmp/hwm-ist-study --check
```

The last check requires the next commit with the fit artifacts.
Log any parsing changes or deviations before unmasking the outcomes.

See the [training conflict and prediction lock](EXPOSURE_COHORT_STROKE_LOCK.md)
for the single amendment made before scoring. The
[original machine plan](https://github.com/yj-yu/human-worldmodel/blob/33fc6e420d3a4d45db201f5b10a8bbb6f4866b97/tools/evidence/cohort_stroke_plan.json)
remains available.
