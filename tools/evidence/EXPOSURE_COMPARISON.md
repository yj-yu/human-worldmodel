# Five Mexican trials and ten combination trials

[Plan](EXPOSURE_REPAIR_PLAN.md) `78a9804c` ·
[Development](EXPOSURE_REPAIR.md) `16aead43` ·
[Scores and individual arm ratios](exposure_comparison.json)

**Decision.** The new distributed arrival and separate peak statistic
fail both planned transfer criteria. Keep the earlier estimates and the
negative result. All methods underpredict much of the exposure here.
These are means of adult study groups. They do not justify individual
prediction, clinical bioequivalence, dosing or assigning causality to
a co-administered medicine, formulation, ancestry or research site.

## Independent comparisons after the second lock

Use exp(mean absolute log error), ideal 1. Columns show **AUC∞ / Cmax**
scores. Average errors over arms first. In Mexico, first give the
single fasted article and the four-study fed article equal weight.
In the registry give each study equal weight. The single space and
both versions of the original exchange fit predict identical AUC.
The original two versions have matching peak values by design.

| Model | Mexican trials | Immediate release | Extended release metformin |
|---|---:|---:|---:|
| First anchored exchange | 1.685 / 2.057 | 1.184 / 1.431 | 1.238 / 1.496 |
| Anchored one space | 1.685 / 2.945 | 1.184 / 2.050 | 1.238 / 2.142 |
| Dose rule with first food ratios | 1.510 / 1.595 | 1.114 / 1.133 | 1.109 / 1.163 |
| New curve maximum | 1.737 / 2.067 | 1.248 / 1.415 | 1.291 / 1.491 |
| New peak statistic | 1.737 / 1.714 | 1.248 / 1.204 | 1.291 / 1.250 |

The separate statistic reduces Mexican peak absolute percentage error
from 51.4% (first exchange) to 41.6%. But the rule achieves 37.3% and
the AUC score deteriorates by 0.052, past the allowed 0.02. Equal
study weights in Mexico give 1.733 / 1.728 for the new statistic vs
1.476 / 1.600 for the rule. In immediate release, peaks improve from
29.4% to 16.1% (rule 11.1%), and AUC worsens from 14.9% to 19.1%.
The older method predicted the maximum of a smooth trajectory. Almost
all the peak improvement is from separating the two estimands.

### Case analysis

[PMID 42356460](https://doi.org/10.3390/ph19060842) Figure 3 and
Table 2. [PMID 42653697](https://doi.org/10.3390/ph19081200) Figure 4
and Table 2. Use reference formulation arithmetic means. The first
article calls Tmax a median in the discussion despite the table heading
mean ± SD. All five conditions include 250 mL of 10% glucose, with an
additional ~800 kcal breakfast starting 30 minutes before the tablet
in the four fed conditions. No separate matching glucose-drink control.
The original development curves did not encode that drink.

| Reference condition, mg | AUC∞ ng h/mL | Cmax ng/mL | Tmax h | Predicted / observed AUC | Peak ratio | Peak ratio given AUC |
|---|---:|---:|---:|---:|---:|---:|
| Fasted 25 | 4368.04 | 593.99 | 2.86 | 0.574 | 0.591 | 1.031 |
| Fed A 5/850 | 650.20 | 72.83 | 4.11 | 0.605 | 0.593 | 0.979 |
| Fed B 12.5/500 | 1742.32 | 181.40 | 4.59 | 0.565 | 0.595 | 1.053 |
| Fed C 12.5/850 | 1798.17 | 194.62 | 4.08 | 0.547 | 0.554 | 1.013 |
| Fed D 12.5/1000 | 1649.86 | 192.22 | 4.16 | 0.596 | 0.561 | 0.941 |

Post hoc, supply **measured AUC∞** and only predict Cmax/AUC∞. This
gives peak MAPE 3.39%, 5.71% and 3.52% in the three sets. The dose
rule with the same information gives 5.23%, 5.24% and 5.41%. This
diagnoses a large common error in exposure scale. It is circular as a
real-time forecast since the area includes peak and future samples.
It does not rescue timing. New mean absolute Tmax error in Mexico
is 1.87 h, vs 1.01 h for the first fast exchange and 1.68 h for slow.
The Mexican fasted reference implies CL/F of 5.72 L/h. Relative to
the new fit, increasing absolute F alone would require reference
F ≤ 0.574. That conflicts with *some* fully mixed blood assumptions
in the development note. Distribution, clearance, assay procedures
and the observation model merit separate examination. A genetically
determined cause is not established.

## From original plots to errors

The primary graph check uses 76 identifiable reference means out of
108 post-administration times. Seventeen were at or before 1 h. For
the separate log check retain 68 positive means from 0.5 h onward
at or above 2 ng/mL, the lower end of both calibration ranges. A group
mean can be below this level when individual observations are censored.
The handling of those individual values cannot be recovered.
No imputed predose concentration in scoring.

| Trajectory | MAE / measured peak | First hour / same peak | Multiplicative |
|---|---:|---:|---:|
| First exchange, fast | 21.71% | 9.85% | 1.599 |
| First exchange, slow | 24.20% | 15.35% | 1.743 |
| One space | 27.72% | 7.09% | 1.836 |
| New distributed arrival | 26.12% | 19.78% | 1.835 |

When scaled to **observed AUC∞**, new first-hour error grows to
45.6%, vs 26.0% for first fast exchange. Absorption timing is a
separate failure. A hard lag had failed in China. Here it helps.
Ironically the one-space model is best early and worst overall.

[Readings](exposure_marks.py) are hand-checked pixel positions on
the PDF's original embedded plots. Join the two vertical tiles on
page 5 in the first paper. Use the single large image on page 7 in
the second. Map the time grid in Methods to the horizontal tick
spacing. Filled black marks are the reference. Use the log inset for
specified positions. Compare accessible marker centers against axes,
neighbors and error bars. A darkness test checks registration, not
whether the dot belongs to the right arm. The table extractor checks
input hashes, endpoints and formulation columns.

* Shift linear readings up and down by four pixels on the first
  plot and 14 pixels on the second, or two and six pixels in the
  logarithmic insets. All-time error ranges from 26.0% to 26.3% for
  the new model and 21.4% to 22.0% for first fast exchange. These
  shifts only probe digitization. They do not address sampling error.
* Use all 108 positions as a second check. Average test and reference
  where legible. Use the visible test series at unresolved positions
  and the visible reference at A's first draw. This approximate pair
  gives 25.9% vs 21.3%. Equal weighting of studies on the reference
  set gives 25.1% vs 19.3%. Missing reference positions affect the
  exact error, including its denominator.
* For a separate area check on the **test** arm, use a zero baseline
  and the linear trapezoid. In A to D it gives 623, 1631, 1754 and
  1664 ng h/mL, within 3.5% of Table 2's 602, 1625, 1733 and 1652.
  The test series uses approximate centers where overlapped, including
  the unresolved start near zero in A. For fasted 25 mg, compare
  4624.8 to 4370.9. Using log interpolation on declines instead gives
  4382.1. The three final intervals account for 213.2 of that 242.7
  change. This sensitivity cannot establish how the authors integrated
  individual records or handled values below quantitation.

## Trial accounting and source quality

Six immediate-release registry studies cover 21 arms. These are
multi-period studies. The arms are not independent participants.

* NCT01211197, NCT01672788, NCT01811953 and NCT01844531. Verify the
  six arms of NCT01811953 from study 1276.8 in FDA NDA 206111 clinical
  pharmacology review pp 16–17. The first four correspond to 12.5/1000,
  the last two to 5/1000. EMA/238334/2015 pp 29–30 and the shared
  publication (PMID 26932302) give additional context. No double
  counting. The protocol calls arms medium and low.
* NCT02577315 has **two** 12.5/500 tablets vs free components totaling
  25/1000. NCT05083949 compares 10/850 free to 12.5/850 fixed, with
  results already normalized to dose. Multiply by each actual parent
  dose to recover endpoint units. Retain the study's adjusted geometric
  means. The other registry results use geometric means except arithmetic
  means in NCT01211197.
* Four comparisons with extended-release metformin are separate
  (16 arms). NCT01975220, NCT02106923, NCT02230995 and NCT02266472.
  Use results titles and descriptions for NCT01975220. The low-strength
  protocol description says fed while the arm name and results say
  fasted. Removing both disputed arms gives 1.287 / 1.240 vs the
  rule's 1.103 / 1.154. Retain trial weighting.
* NCT02028767 reports metformin outcomes only. NCT02102932 has no
  clear meal assignment in the retrieved record. Neither receives
  primary weight. The latter has eight rows under both assumptions
  in the sensitivity calculation. The predicted **peak** error factor
  is 1.52 fasted or 2.48 fed.
* A 2024–26 Europe PMC title query for empagliflozin with
  bioequivalence, bioavailability, healthy or pharmacokinetic terms
  returned 27 records. Additional targeted queries included
  pharmacodynamics and transport. Screened the public abstracts of
  PMID 41077870, PMID 40277386 and PMID 41578725. No accessible
  absolute reference concentrations there. The last reports ~28% and
  ~15% decreases in empagliflozin peak and area with food. Do not
  infer either the amount in a single study participant or other
  formulation effects. This is a targeted evidence search.
* A citation discrepancy matters here. The fasted article's discussion
  quotes a Jordanian AUC of 5270.50 while its cited study PMC8879246
  Table 1 reports 527.05 for a different dose, with AUC to last draw
  larger than AUC∞. The cited table also uses a dimensionally ambiguous
  unit. Leave both numbers outside the fit. No silent factor of ten.
  In the combination article, Table 4's metformin AUC0–t numbers differ
  slightly from Table 2. Preserve Table 2 and keep the metformin
  analyte separate. Do not treat either as parent empagliflozin.

## Reproduce

From the repository with NumPy, SciPy and PyMuPDF installed, choose
a fresh directory outside the repository. Do not commit original files.

```sh
python -m tools.evidence.exposure_fetch --combination /tmp/combo-sources
python -m tools.evidence.exposure_comparison /tmp/combo-sources /tmp/combo-sources --out /tmp/check.json
python -m pytest -q tests/test_exposure*.py tests/test_kinetic_flow.py
```

Separate downloads of all 12 records reproduced the original bulk
registry calculation exactly. PDF and XML versions are pinned. Check
titles, dates and outcome ordering on updates. Trials report different
statistics, meals and formulations and come from related sponsors.
No claim of 15 independent research networks or patient-level accuracy.
