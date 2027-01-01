# Early plasma and a second endpoint in urine

[Criteria locked at 34cceaaf](EXPOSURE_RECOVERY_PLAN.md) · [Input checks](exposure_recovery_inputs.py) · [Computation](exposure_recovery.py) · [Results](exposure_recovery.json)

The two endpoints disagree. **The bounded update failed the plasma
criterion.** Scaling the unconditional prior to the 6 h value was
more accurate. **Urinary recovery passed the primary comparison**
but every estimate was high. Changing the meal assumption in just
two studies reverses that result. A small late plasma error does not
resolve where the drug goes.

## What was tested

The [fed development studies](EXPOSURE_LATE.md) supplied an observation
schedule and log widths 0.08 and 0.02. Apply them without retuning to
the fasted regional family. Supply one study mean at 1, 2 and 6 h.
Evaluate the plasma samples strictly after 6 h through 24 h. Compare
unchanged urinary empagliflozin in the final 24 h interval as a
percentage of **one** oral event, removing earlier cumulative losses.
No mass, clearance, glucose or exposure summary is an input. In studies
with five daily events, all five contribute to plasma and to any
further excretion. No claims for dosing, patients or clinical outcomes.

| Estimator | Hours | Plasma MAE / peak | MAE ng/mL | Signed ng/mL | Factor | Urine MAE, percentage points |
|---|---|---:|---:|---:|---:|---:|
| Prior | none | 20.00% | 92.54 | +92.54 | 1.888 | 4.71 |
| Fixed entry | 1, 2, 4 | 3.28% | 15.29 | +14.84 | 1.148 | 4.48 |
| Fixed entry | 1, 2, 6 | 2.28% | 10.08 | +8.85 | 1.110 | 4.48 |
| Bounded entry | 1, 2, 6 | 1.09% | 5.28 | +0.62 | 1.074 | 3.05 |
| Rescale prior | 6 | 0.75% | 3.46 | −2.74 | 1.061 | — |

Plasma uses 35 values from 7 arms of 5 publications. Urine uses 6
endpoints across 4. Give publications equal influence after averaging
their arms. MAE / peak uses the highest eligible observed group
concentration. The factor is exp of the study-weighted mean absolute log
ratio. Bias is estimate minus observation. For urine, all signed errors
were positive so mean bias equals MAE. Central 90% ranges included 30
of 35 plasma values but only 1 of 6 urine values. They do not have
demonstrated frequentist coverage. The rescaled prior has no mass rule.

## Checks and breakdown

| Group, historical mg | Design | Plasma error, fixed → bounded 1,2,6 | Plasma scaled | Urine observed % | Bounded % | Latent 5–95% |
|---|---|---:|---:|---:|---:|---:|
| Seman 10 | first | 1.93 → 0.56% | 0.62% | 16.24 | 18.81 | 17.03–19.79 |
| Seman 25 | first | 4.36 → 0.87% | 0.98% | 13.11 | 17.35 | 16.54–18.11 |
| Seman 50 | first | 1.00 → 1.23% | 1.97% | 13.58 | 18.84 | 17.44–19.76 |
| Brand 50 | fifth | 2.29 → 0.65% | 0.72% | 17.24 | 21.25 | 20.14–22.25 |
| Friedrich 50 | fifth | 0.87 → 0.88% | 0.73% | 20.91 | 21.55 | 19.71–23.57 |
| Macha pioglitazone study 50 | fifth | 0.39 → 0.64% | 0.79% | — | 22.04 | 19.77–23.59 |
| Macha hepatic control 50 | first | 5.40 → 2.41% | 0.29% | 14.33 | 17.84 | 16.24–22.71 |

* Omitting Seman gives 2.24 → 1.14% plasma vs 0.63% rescaling. Urine
  error falls from 4.09 to 2.72 points. This leaves three recovery
  studies. No independent replication by counting markers.
* Changing Brand and Friedrich from unknown-as-fasted to fed gives
  3.37 → 1.49% plasma vs 0.92% rescaling, and **3.60 → 3.66** points
  for urine. Treating every study as fed in an additional sensitivity
  gives 4.15 → 1.81% and 1.90 → 2.91 points. These sensitivity analyses
  do not identify which meal was taken.
* Using FDA text summaries for both DPP-4 trials and adding the
  pioglitazone trial as a presumed final interval gives 4.17 → 2.89
  points for urine. The primary endpoint requires an explicit
  time-series collection period. One profile plus its summary count
  only once.
* Effective trajectory counts 1/Σw² are only 3.0–10.3 for the bounded
  update. With a fasted shape family trained on other populations, even
  similar observed late concentrations may produce different estimates
  of entry and disposition.

## Sources and exclusions

Read only adult group tables from the pinned [Alejandro, Elias, Babaeva
and König aggregate curation](EXPOSURE_CURATED.md#attribution-and-files).
No external executable model, participant records, original tables
or artwork. The scripts verify content hashes, unit fields, group,
event, tissue, analyte, count and observation clock. Use 0.45091 ng/mL
per nmol/L and 0.45091 mg per µmol. For amount records the denominator
is the group dose in mg. Read the mean's units even when the empty
individual column uses different units. In all duplicate amount and
percent files the disagreement was less than 0.00005 percentage points.
Retain reported percents.

1. [Seman et al.](https://pubmed.ncbi.nlm.nih.gov/27121669/) single
   rising dose, N = 6, 6, 5 in the curated sets. Distinct from the
   50 mg fed comparison. The 72 h value inferred from a table by
   the curators for the 50 mg urine curve is outside the window.
2. [Brand et al.](https://pubmed.ncbi.nlm.nih.gov/23054692/) 1245.27
   and [Friedrich et al.](https://pubmed.ncbi.nlm.nih.gov/23328275/)
   1245.30. Use day five before adding sitagliptin or linagliptin.
   N = 16 per study. The Brand curation uses the semi-log panel
   because of a possible one-position shift in the linear panel.
   Friedrich urine positions use collection ends rather than
   the visual offset. [FDA NDA 204629](https://www.accessdata.fda.gov/drugsatfda_docs/nda/2014/204629Orig1s000ClinPharmR.pdf)
   printed pp 79 and 81 gives 17.1% and 20.7% for the monotherapies.
   The table on p 79 appears to duplicate the sitagliptin rows.
   Use the empagliflozin text below the table only. Both meal
   conditions remain uncertain. The EU registry did not make a public
   result available under 2008-006089-27.
3. [Macha et al.](https://pubmed.ncbi.nlm.nih.gov/26051874/) first
   trial, before adding pioglitazone, 1245.17, N = 18 in the mean
   series. FDA pp 70 and 75 verify the design and a 20.1% recovery
   summary. The curation includes no matching interval amounts.
4. [Macha et al.](https://pubmed.ncbi.nlm.nih.gov/23859534/) study
   1245.13, normal hepatic controls, N = 12. FDA p 101 and
   [NCT01111318](https://clinicaltrials.gov/study/NCT01111318)
   confirm that **16.6% is the 96 h endpoint**. Use 14.33% from
   the curated curve at 24 h. Only the 4, 12 and 24 h positions
   are available through 24 h. No interpolated 8 h point.
5. [Chen et al.](https://pubmed.ncbi.nlm.nih.gov/25547626/) separate
   flag. Both intended files name C14-empagliflozin. Converting the
   urinary series as if it were all parent gives 23.52% at 24 h and
   **28.47% at 144 h**. The publication reports 23.7% unchanged
   urinary parent overall and 54.4% excreted radioactivity. Those
   measurements need not be interchangeable. Exclude both curves
   from scoring until the analyte and denominator can be reconciled.

## Reproduction

Use Python, NumPy and PyMuPDF. A fresh independent download reproduced
the archived scores. Files are optional and stay outside the checkout.

```sh
python -m tools.evidence.exposure_recovery_inputs /tmp/recovery --fetch
python -W error -m tools.evidence.exposure_recovery /tmp/recovery --out /tmp/recovery.json
python -m pytest -q tests/test_exposure_recovery.py tests/test_exposure_entry.py
```
