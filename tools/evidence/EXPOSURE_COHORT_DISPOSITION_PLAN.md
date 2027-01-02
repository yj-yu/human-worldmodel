# Can a simulated population explain a mean concentration curve?

Prospective scoring rules for a retrospective experiment with dapagliflozin
10 mg. This is a public development log. The parent drugs, trial outcomes
and publications already exist. No patient was enrolled for this work.

We chose the profiles using article methods, arm metadata and the
[fixed list of files](cohort_disposition_lock.json). We have seen
background PK summaries, a qualitative interaction conclusion and a
reported exposure summary for Cho. We have yet to retrieve the 13
digitized series. Cho belongs to the descriptive set. We will commit the
models, arm inputs, numerical predictions and this text to main before
reading any of those series. This design tests transfer of published
equations. It cannot establish prospective clinical performance.

## Question and primary comparison

Averaging people and simulating one person with average inputs need not
give the same curve. Our primary comparison tests a full replacement of
the earlier plasma model (one central compartment, weight effect only)
by the mean over a virtual population (delayed absorption, two systemic
compartments, several clearance pathways, profile effects and residual
between-person variability). We expect less overprediction of late
concentrations. We will keep the original equation for its original
12-week HbA1c analysis. Refitting pharmacodynamics would be a separate
experiment.

For each of these four reference arms take the last scheduled single or
daily dose as hour 0. Age and weight are nominal arm means in years
and kg. The female fraction weights expectations for the two recorded
sex categories. The means may describe a randomized set larger than
the observed PK sample.

| Arm | Age | kg | F | Schedule | Protocol |
|---|---:|---:|---:|---|---|
| Kim HC, Korea | 24.2 | 71.49 | 0 | 1 tablet | [PDH reference, Fig 2](https://doi.org/10.2147/DDDT.S404182) · [registration](https://clinicaltrials.gov/study/NCT04938752) |
| Yang, China | 28.9 | 62.2 | 4/14 | day 1 | [10 mg group](https://doi.org/10.1016/j.clinthera.2013.06.017) |
| Jang, Korea | 23.65 | 71.45 | 0 | day 5 of 5 | [part 1](https://doi.org/10.1016/j.clinthera.2020.01.003) · [NCT03616392](https://clinicaltrials.gov/study/NCT03616392) |
| Kim D, Korea | 30.5 | 69.1 | 0 | day 5 of 5 | [arm 2](https://doi.org/10.1111/cts.13566) · [NCT03766724](https://clinicaltrials.gov/study/NCT03766724) |

For Jang the intervention TSV labels offsets −4 to 0 with hours. The
registry explicitly describes D308 alone once daily for five days in
part 1. We use −96, −72, −48, −24, 0 hours. For Kim D use arm 2.
Do not continue dosing after the last input. For Kim HC select
dapagliflozin propanediol monohydrate. Exclude the formate prodrug.
Khomitskaya is ineligible as monotherapy. Both formulations included
metformin under fed conditions. No race or nationality parameter enters
the equations. With three male-only arms these data provide little
leverage on sex effects. They cannot validate demographic strata.

### Score

For each series use digitized elapsed hours and mean concentrations at
the reported sample times through 24 hours. Convert mass or molar
concentrations to ng/mL. Confirm the export's molecular weight if
conversion was applied. Recover the plotted time origin from the
protocol and sampling schedule. Exclude prior-day draws. Treat a draw
within 0.1 hours of 24 as hour 24 and a predose point within 0.03 h
of 0 as 0. Use the sampled predose concentration if present. With
a single dose insert zero at time 0 if absent. With multiple doses
and no predose point begin at the first available sample. End at the
last eligible draw with no extrapolation. Document any shorter span
or ambiguity. Do not substitute a different trial after inspection.

* Interpolate each observed and predicted series linearly on its common
  grid. Integrate the absolute difference, splitting segments where the
  two lines cross. Divide this by the observed trapezoidal area on that
  grid. A value of 0.20 means absolute discrepancies with total area
  equal to 20% of the observed area.
* The primary number is the unweighted mean of the four within-arm
  differences in this score, `virtual − one`. A negative result favors
  the virtual population. Show all four pairs and the range after
  removing each study. Do not treat sample times as independent people.
  If a primary series cannot be interpreted, flag an incomplete primary
  test and report available arms individually.
* Also report MAE in ng/mL at draws, signed area error, discrete peak
  height and time, and discrepancies through 2 h, from 2 to 8 h and
  after 8 h on the same domain. The peak of an arm mean has a different
  meaning from the mean of individual peak heights. Avoid assigning a
  trial's reported mean individual Cmax to its mean curve.

## Frozen equations and counterchecks

1. `one` uses [Kobuchi et al. 2025](https://doi.org/10.7150/ijms.111519)
   with rates converted from days to hours. Superpose isolated tablets
   to support the interruption in Yang. Unit tests match the earlier
   continuous daily schedule through its last trough.
2. `transit` uses the final column of Table 1 and the supplementary
   equations from [van der Walt et al. 2013](https://doi.org/10.1038/psp.2013.20).
   Use the reported body-size exponents, age and sex terms and normal
   hepatic function. Set absolute creatinine clearance using ideal body
   weight to 100 mL/min for comparability. The studies do not supply a
   harmonized value. This is a choice for sensitivity analysis. Never
   insert an indexed eGFR into that field. `reference` holds age, mass,
   sex and clearance at 53.5, 70, male and 80.14 across all studies.
3. `virtual` averages step 2 over 8,192 paired draws for each represented
   sex, sharing draws across arms. Hold reported age and weight fixed
   to separate arm inputs from unmeasured random effects. Transform
   each lognormal CV with √log(1+CV²). Retain the correlation of 0.562
   between formation clearance and D3OG distribution volume on the
   latent scale. Apply the bioavailability footnote's delta method,
   with logit SD 0.111/(1−0.858). Leave out measurement noise.
   Compare `virtual` with `transit` and `transit` with `reference` to
   separate changes in averaging from changes in arm inputs. These
   comparisons are secondary.
4. `lag` uses the previous type 2 diabetes and healthy reference model
   in [Supplementary Table S2](https://doi.org/10.1002/jcph.2062) with
   0.248 h lag. No individual coefficients from the type 1 study are
   applied.
5. `bayes_proxy` is exploratory. Use the MCSim posterior medians in
   [Mikhailova et al. 2026](https://doi.org/10.1002/psp4.70307),
   supplement 3 Table S4. Supplement 1 writes different loss and gain
   rates across the Tr5 → Tr6 transition. Use five ktr steps followed by
   one ka step to conserve input, modeling apparent oral parameters.
   We cannot infer which implementation was fitted from that line.
   Published studies may overlap this model's inputs. Keep this comparator
   outside the primary test.

For the 2013 equations the oral input to the final absorption state
is gamma with shape NN+1 and rate (NN+1)/MTT. The final state empties
at the same rate, yielding shape NN+2 entering central. We normalize
the gamma density exactly, using its convolution with both exponentials
of the distribution matrix and a third for D3OG. An independent ODE
includes the final absorption state explicitly. Amounts in the ledger
use mg of parent equivalents. Metabolite concentrations use the
supplement's molecular-weight ratio 585/409. Check mass at each
sample and the infinite-time identity AUC = F × amount / clearance.

## Additional transfers

- Predict day 10 in Yang using day 1 and days 5–10. Test D3OG plasma
  independently on days 1 and 10. Both profiles come from the same
  10 mg arm. Do not count them as two independent studies.
- [Imamura](https://doi.org/10.1007/s13300-012-0016-5) provides a
  Japanese type 2 diabetes comparison. Use median age 55 and mass
  67.3 kg, female fraction 9/22. [Sha](https://doi.org/10.1111/dom.12418)
  provides a meal challenge 20 min after dose 4. Use age 36.1, 78.9 kg
  and 7/54. Include [Cho](https://doi.org/10.3390/pharmaceutics13010070)
  as a descriptive single-dose check (age 23.3, 72.8 kg, male).
- For lobeglitazone (Jang), evogliptin (Kim D) and voglibose (Imamura)
  use the explicit null of unchanged dapagliflozin PK. Compare areas
  and peak heights for the two mean curves on the shared time interval
  and report the observed ratios relative to 1. Keep the reference
  arm's error visible. A small ratio difference cannot establish
  bioequivalence, clinical safety or absence of interaction.

## Sources and reproduction

Use the published [Nemitz, Elias & König PBPK/PD
study](https://doi.org/10.3390/pharmaceutics18030287) and
[Zenodo](https://doi.org/10.5281/zenodo.13987865) as the data guide.
Arm inputs came from methods and group/intervention metadata within
the [fixed snapshot](https://github.com/matthiaskoenig/dapagliflozin-model/tree/3ecbb902b09fee2b3b0990d430bc82bd50d26b8a).
The 13 file identifiers in the lock come from the Git tree. Retain
attribution and [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
for adapted data, including unit conversions and error summaries.
The population model is our independent mathematical implementation.
The PK/PD publication also used some of the same public observations,
so it cannot serve as an independent validation dataset.

```sh
python -m pip install -e '.[dev,biomechanics]'
python -m tools.evidence.cohort_disposition_numeric
python -m tools.evidence.cohort_disposition_lock --check
python -m pytest -q tests/test_cohort_disposition.py
```

The [forecast file](cohort_disposition_lock.json) stores 20 anchor
times per arm, all coefficients via pinned code hashes, the input
schedule and sampling seed. Use these equations directly at digitized
times. No fitting to concentration values is part of the locked analysis.
The simulation never uses identifying clinical records.
