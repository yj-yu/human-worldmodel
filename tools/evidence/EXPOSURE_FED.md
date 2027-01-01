# Fed plasma release · a smaller error with three observations, a larger one with two

[Plan and model at bffccc4c](EXPOSURE_RELEASE_PLAN.md) · [Input registration](exposure_fed_inputs.py) · [Trial results](exposure_fed_test.json) · [Residual audit](exposure_fed_audit.json)

We read new concentration curves from two healthy-adult meal studies
after fixing the release model. **The narrow primary criterion passed.
All 11 late means were still overestimated.** The rule is a research
comparison. These are correlated group averages and cannot establish
dosing, safety, interactions or individual responses. The analysis
does not change the default simulator.

## Planned comparison

For each series, divide the mean absolute plasma error by the largest
positive observed mean through 24 h. Average the two study scores equally.
The factor is exp of the study-average mean absolute log ratio. One is
ideal. Each row below uses the same five plus six markers after 4 h.

| Supplied observations | Regional | Release | Regional → release MAE, ng/mL | Factor | In 5th–95th percentiles |
|---|---:|---:|---:|---:|---:|
| 1 h | 20.42% | 17.53% | 60.56 → 49.51 | 1.558 → 1.497 | 10 → 10 |
| 1 and 2 h | **6.51%** | 8.86% | 18.51 → 24.70 | 1.218 → 1.274 | 10 → 11 |
| 1, 2 and 4 h, primary | 8.37% | **7.40%** | 24.32 → 21.53 | 1.288 → 1.250 | 5 → 8 |

All six mean signed errors in this table are positive and equal to
the corresponding MAE. At three inputs release passes against the
original update on normalized and multiplicative errors. The two
unconditional priors give 26.98% and 20.28%. Rescaling the original
prior to the 4 h sample yields 9.45% and a factor of 1.263. In Seman
alone that rescaling does better on normalized error (9.75% vs 10.06%).
The original update with just **two** samples beats the new three-input
method on this fixed window. Choosing the best origin after seeing the
data would bias the comparison.

Using every marker after the last observation, the normalized errors
are 24.35% → 24.04% with one input (21 targets), 5.59% → 10.31%
with two (17) and 8.37% → 7.40% with three (11). Two trials provide
little information on study-to-study differences. No inference on
calibrated interval coverage is justified.

| Group | After first two inputs, fixed window | Add 4 h, fixed window | Mean signed error after three inputs (ng/mL) |
|---|---:|---:|---:|
| 1245.79, fed 25 mg | 4.86 → 7.38% | 5.39 → 4.75% | +11.09 → +9.77 |
| Seman, fed 50 mg | 8.17 → 10.34% | 11.34 → 10.06% | +37.54 → +33.30 |
| Macha repeated, separate | 9.46 → 12.16% | 6.36 → 5.88% | +8.68 → +8.02 |
| 1276.5 coformulation, separate | 11.39 → 2.42% | 3.17 → 1.82% | +2.73 → −1.69 |
| Chen crossover test, related | 0.71 → 3.01% | 4.43 → 4.34% | +5.37 → +4.94 |

## Disentangling a miss at 4 h from a decay error

After locking and scoring, we separated the log error at each later
marker into the discrepancy at the final known anchor and the discrepancy
in relative change. For a release estimate q and observed group mean y,

    log(qt/yt) = log(q4/y4) + log[(qt/q4) / (yt/y4)].

| Trial | Observed / estimated 4 h, ng/mL | Fall from 4 to 6 h, observed / estimated | Initial + mean relative-change discrepancy | Observed / estimated 24 h |
|---|---:|---:|---:|---:|
| 1245.79 | 178.9 / 179.1 | 30.1 / 23.8% | 0.0009 + 0.1370 | 17.4 / 20.0 |
| Seman | 312.5 / 331.1 | 31.6 / 22.8% | 0.0577 + 0.2502 | 28.1 / 42.6 |
| Macha | 75.0 / 77.7 | 34.0 / 23.8% | 0.0349 + 0.2890 | 6.1 / 9.8 |
| 1276.5 | 97.4 / 97.6 | 21.1 / 24.2% | 0.0020 − 0.0310 | 10.6 / 10.8 |

In 1245.79 matching the 4 h concentration exactly by rescaling would
still leave 4.71% normalized error. In Seman it would leave 7.59%.
The coformulation differs in direction. Residual input, distribution
and removal can all affect the 4 to 6 h decline. It cannot identify
clearance or an organ of action. A useful next test permits disposition
to vary separately from the first two observations.

### Numerical and reading sensitivity

* Post hoc five-node quadrature per dimension gives 6.34% → 5.76%
  (factors 1.222 → 1.194) on the primary comparison. The difference
  between numerical grids exceeds the difference between mechanisms.
  Both grids rank the two three-input methods the same way.
* Move each of the three input markers vertically by −2, 0 or +2 pixels
  and all later markers together by −2, 0 or +2 in Figure 23. Keep
  the remaining markers unchanged. The change in pooled normalized
  error is −1.07 to −0.86 percentage points across the 81 scenarios.
  Under analogous ±3 pixel shifts for Figure 4 the release comparison
  wins only 54/81 scenarios. These ranges test digitization choices.
  They omit errors in the original trials and the curation.

## Material, prior information and protocol

* [NDA 204629](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2014/204629Orig1s000ClinPharmR.pdf)
  Figure 23, printed page 42 (file page 46), object 154, fed open circles
  N = 17. Pixel row 566.5 is 1 nmol/L and 132.36 pixels upward is one
  decade. Check the circle rim contrast and assign the
  [NCT01451775](https://clinicaltrials.gov/study/NCT01451775) schedule.
  The original plot separates markers horizontally by about a third
  of an hour on each side. For the fed markers use x ≈ 153.6 + 14.19t
  through 24 h. The profile is newly extracted. The underlying study's
  summary area and meal ratios are [known inputs](EXPOSURE_DEVELOPMENT.md).
  This limits independence.
* [Seman et al.](https://pubmed.ncbi.nlm.nih.gov/27121669/), Figure 4
  fed plasma mean, N = 14. Independent curators read vector coordinates
  at nominal times. Check their substance, group, tissue and nmol/L
  unit. The study's urinary glucose summaries were previously used
  for a [separate comparison](EXPOSURE_TRANSFER.md). We have not
  independently digitized the original Figure 4. The 50 mg amount is a
  historical trial condition only.
* [Macha et al.](https://pubmed.ncbi.nlm.nih.gov/26138865/), N = 16.
  Use only the 10 mg daily arm on day five. The single-event label of
  the 24 h trace omits earlier events. Use the five-day schedule from
  the publication. The fed annotation comes from the curated inventory
  and is uncertain. Assuming a fasted earlier regional bank gives 2.84%
  at three inputs. Retain both. The study is excluded from the primary.
* [NDA 206111](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2015/206111Orig1s000ClinPharmR.pdf)
  Figure 4, printed page 20 of 52 (file page 63), object 214. Green
  fed triangles from a fixed combination of empagliflozin 12.5 mg
  with metformin 1,000 mg,
  [NCT01211197](https://clinicaltrials.gov/study/NCT01211197).
  Use x ≈ 317.2 + 10.14t and (1112 − y)/0.81 nmol/L. Omit the two
  crowded markers before 1 h. The trial summary was already known.
  No separate inference on the effect of metformin.
* [Chen et al.](https://pubmed.ncbi.nlm.nih.gov/32498113/) fed test
  formulation N = 29, mol/m³. Shared participants with a reference
  profile in development. Use the [curation, license information and
  original study attribution](EXPOSURE_CURATED.md#attribution-and-files)
  for Chen, Macha and Seman. The analysis reads the group mean files
  only. No subject tables, artwork, original files or outside models are
  distributed. Convert nmol/L to ng/mL with 0.45091 and mol/m³ with 450910.

## Reproduction

Use NumPy and PyMuPDF. SHA-256 checks cover three downloaded mean
tables and both regulatory documents. A fresh acquisition reproduced
the same result file. Only an external directory is accepted for downloads.

```sh
python -m tools.evidence.exposure_fed_inputs /tmp/fed-material --fetch
python -W error -m tools.evidence.exposure_fed_test /tmp/fed-material --out /tmp/locked.json
python -W error -m tools.evidence.exposure_fed_audit /tmp/fed-material --out /tmp/change.json
python -m pytest -q tests/test_exposure_release.py tests/test_exposure_fed.py
```
