# Fed combination studies · a failed transfer and a reversal in bias

[Model and criteria, 47546242](EXPOSURE_STACK_PLAN.md) · [Registered readings, 3bf1140d](exposure_formulation_inputs.py) · [Every prediction](exposure_formulations.json) · [Error decomposition](exposure_formulation_audit.json)

**Keep the trained mixture experimental.** On the two primary studies
it underestimated all 14 later plasma means, increasing MAE from 4.27
to 6.61 ng/mL. The [preceding test](EXPOSURE_FED.md) found that the
release model overestimated all 11 future means in two *other* studies.
Learning to compensate for that tendency did not travel to these trials.
The data do not establish a clinical interaction, dosing, safety or
individual response. No change to the default simulation.

## Protocol and primary results

All five studies used oral empagliflozin after a meal. The other
ingredients identify protocols only. Use one event even for simultaneous
tablets. Reveal the group concentrations at 1, 2 and 4 h. Also evaluate
1 and 2 h alone. In both cases predict the same group values **strictly
after 4 h through 24 h**. The primary test uses two studies with
coadministered metformin XR, separate tablets. Each contributes seven
markers at 5, 6, 7, 8, 10, 12 and 24 h. Some summary endpoints were
[already known](EXPOSURE_COMPARISON.md). Trial profiles were read after
freezing the estimators.

| Origin | Estimator | MAE / peak | MAE ng/mL | Bias ng/mL | Error factor | Inside interval |
|---|---|---:|---:|---:|---:|---:|
| 4 h | Regional | 3.15% | 5.14 | −3.80 | 1.062 | 14/14 |
| 4 h | Release | **2.71%** | **4.27** | −4.22 | **1.047** | 12/14 |
| 4 h | Learned scale | 7.72% | 11.91 | −11.91 | 1.169 | — |
| 4 h | Learned mixture | 3.86% | 6.61 | −6.61 | 1.101 | 14/14 |
| 2 h | Regional | 4.49% | 5.77 | +0.68 | 1.103 | 14/14 |
| 2 h | Release | **2.59%** | **3.70** | +2.55 | **1.070** | 14/14 |
| 2 h | Learned scale | 7.70% | 11.16 | −11.16 | 1.154 | — |
| 2 h | Learned mixture | 6.30% | 9.24 | −9.24 | 1.181 | 14/14 |

MAE / peak divides by the largest eligible observed group concentration
through 24 h, used in scoring only. Bias is predicted minus observed.
Average arms within study, then studies equally. The factor exponentiates
the pooled absolute log error. Interval counts use latent 5th–95th
percentiles. Coverage here cannot establish calibration. A population
of trajectories can span every point while their mean misses in the
same direction every time. The learned scalar has no trajectory interval.

### Loss at the last observation versus the subsequent change

| Study | Release → mixture, normalized MAE, 4 h origin | Observed / mixture at 4 h, ng/mL | Fall at 6 h, observed / release / mixture | Observed / mixture at 24 h |
|---|---:|---:|---:|---:|
| 1276.15 | 2.84 → 4.85% | 203.5 / 197.5 | 21.3 / 25.5 / 27.9% | 19.1 / 15.1 |
| 1276.28 | 2.58 → 2.88% | 87.1 / 87.7 | 22.0 / 26.4 / 28.1% | 7.7 / 6.3 |
| 1275.3 | 1.98 → 3.52% | 214.5 / 210.6 | 25.9 / 26.2 / 28.1% | 20.7 / 15.7 |
| 1361.3 fixed | 6.65 → 9.78% | 204.0 / 203.7 | 13.2 / 25.5 / 28.7% | 21.2 / 15.0 |
| 1361.3 separate | 5.68 → 6.56% | 188.8 / 192.2 | 9.2 / 23.9 / 25.1% | 19.7 / 20.1 |
| 1361.11 fixed | 3.90 → 6.75% | 74.5 / 78.5 | 12.0 / 24.3 / 27.4% | 8.6 / 6.6 |

In 1276.15 the most similar training history was 1245.79, with a
**30.1%** observed 4–6 h decline. In 1276.28 the strongest similarity
was to the Macha breakfast control. The final mixtures assigned 45.9%
and 47.7% to the fastest removal perturbation. The two-input versions
assigned 73.5% and 94.4%. Proximity on early dose-normalized concentrations
can be misleading for later behavior.

For the mixture, write mean late log error as the 4 h log error plus
the mean log error in change relative to 4 h. The contributions are
−0.0295 and −0.0910 for 1276.15 and +0.0078 and −0.0797 for 1276.28.
Exactly rescaling to the known 4 h values leaves normalized errors of
3.51% and 3.25%, still larger than release. In 1361.3 fixed, an initial
−0.0014 grows by −0.2166. The model expects 145.2 ng/mL at 6 h versus
177.0 observed. Plasma alone cannot separate continued absorption,
distribution, clearance and differences in study populations.

### Transfer and paired formulation contrasts

| Separate group | Origin | Late points | Regional | Release | Learned scale | Mixture | Mixture factor | Inside |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1275.3 | 4 h | 5 | 1.79% | 1.98% | 6.35% | 3.52% | 1.133 | 5 |
| 1275.3 | 2 h | 5 | 3.61% | 1.89% | 8.64% | 8.21% | 1.301 | 5 |
| Geometric means | 4 h | 21 | 4.33% | 5.03% | 10.84% | 7.46% | 1.164 | 8 |
| Geometric means | 2 h | 28 | 6.69% | 4.72% | 13.44% | 11.67% | 1.301 | 21 |

* In 1361.3 at 24 h the ratio of the fixed to individual group means
  is approximately 1.076. Independent mixture updates predict **0.743**.
  The late ratio error factor for predicting one at every sample is
  1.051, compared with 1.137 for the mixture and 1.063 for release.
  After just two observations the factors are 1.051, 1.104 and 1.133.
* In 1361.11 the analogous two-input factors are 1.053, 1.074 and
  1.071. The learned scalar gets 1.037 in this case and 1.043 in
  1361.3. Late concentrations, especially ratios of two low values,
  are sensitive to marker positions. These are ratios of reported
  curves. No paired-subject variance, equivalence interval or causal
  mechanism can be recovered from them.

### Sensitivity and provenance

Move each supplied marker vertically by −2, 0 or +2 pixels and all
later markers together by −2, 0 or +2. Keep other positions fixed.
The primary difference in normalized MAE, mixture minus release, stays
between **+0.86 and +1.42 percentage points** for the three-input case
(6,561 joint scenarios) and +2.81 and +4.46 with two (729). This is
a reading sensitivity, not an uncertainty interval. A post-test
five-node grid with the same learned coefficients gives 2.21% for
release and 3.11% for the mixture at the 4 h origin. Only two trials
entered this comparison.

* [FDA 208658](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2016/208658Orig1s000ClinPharmR.pdf),
  Figures 5A and 6A, file pages 12 and 14. [1276.15](https://clinicaltrials.gov/study/NCT02230995)
  and [1276.28](https://clinicaltrials.gov/study/NCT02266472). Empagliflozin
  25 or 10 mg with metformin XR 1,000 mg. Filled black reference
  symbols, 30 in each legend. The open fixed-combination symbols
  overlap at 2 h. No second series inferred. The plots describe group
  profiles without an explicit arithmetic or geometric qualifier.
  The geometric LS statistics for individual endpoints do not resolve
  this ambiguity. Primary inclusion assumes the plotted curves are
  study means. Requiring explicitly named means would leave **no**
  eligible primary studies.
* [FDA 206073](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2015/206073Orig1s000ClinPharmR.pdf),
  Figure 4, printed page 15, file page 18. [1275.3](https://clinicaltrials.gov/study/NCT01189201).
  Red fed squares, 25 mg with linagliptin 5 mg. Caption says mean.
  The registry's fed Cmax group has 18 observations. Do not infer
  a denominator at every time. Red marker centers align with the
  registry draws through 24 h.
* [FDA 212614](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2020/212614Orig1s000ClinPharmR.pdf),
  file pages 22 and 25, geometric means. Black fixed, open individual
  tablets. [1361.3](https://clinicaltrials.gov/study/NCT03259490),
  25 mg with linagliptin 5 mg and metformin XR 1,000 mg, N = 29 each.
  [1361.11](https://clinicaltrials.gov/study/NCT03629054), total
  10 mg with linagliptin 5 mg and metformin XR 2,000 mg, two fixed
  tablets vs separate components. The plot lists 27 and 28,
  the registry's peak endpoint 29 and 30. Use the plot as drawn.
  The 4 h open symbol is occluded. The reference enters only the
  two-input comparison and its denominator uses the highest *visible*
  value. The two origins thus have different geometric-mean samples.
* All 96 registered points use a linear nmol/L scale converted by
  0.45091 to ng/mL. Join symbols to nominal trial times. Check the
  page, object, size, clock and local marker contrast in each source.
  The shared SHA-256 [inventory](source_index.py) covers all three
  reviews. No patient records or artwork in the distribution.

## Reproduce

Use Python, NumPy and PyMuPDF. The [training protocol](EXPOSURE_STACK_PLAN.md)
describes the separate model fit. The test reads the committed fit.
Downloads go to an external directory only.

```sh
python -m tools.evidence.exposure_formulation_inputs /tmp/formulations --fetch
python -W error -m tools.evidence.exposure_formulations /tmp/formulations --out /tmp/formulations.json
python -W error -m tools.evidence.exposure_formulation_audit --out /tmp/diagnostic.json
python -m pytest -q tests/test_exposure_formulations.py tests/test_exposure_stack.py
```
