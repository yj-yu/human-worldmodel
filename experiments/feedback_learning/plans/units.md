# Fixed mapping from the public eICU demo

This note refines the [transfer plan](transfer.md) using public documentation, publisher checksums, column headers, unit label counts and visit-key availability. The C scoring command has been started. No C score or eICU lab result has been inspected for this mapping. The eICU demo has 2,520 unit stay keys, 1,841 distinct patient keys and 2,119 rows marked as unit visit one. Selecting one qualifying stay per person matters. We do not try to restore site identifiers.

Use the system-standard units below. The listed unit was unique for each lab name in the categorical metadata. All numeric factors equal one. For monovalent ions 1 mmol/L corresponds to 1 mEq/L, and 1 K/mcL to 1 cell/nL. Original site interface strings vary. Where potassium or bicarbonate has an interface string ending in /mL in conflict with the system's /L, exclude the result. Do not guess a factor of 1,000. No site identifier, treatment, narrative, diagnosis, raw time of day or length of stay enters a forecast.

| Lab | System label | Analysis unit |
| --- | --- | --- |
| creatinine | mg/dL | mg/dL |
| BUN | mg/dL | mg/dL |
| glucose | mg/dL | mg/dL |
| sodium | mmol/L | mEq/L |
| potassium | mmol/L | mEq/L |
| bicarbonate | mmol/L | mmol/L |
| Hct | % | % |
| platelets x 1000 | K/mcL | cells/nL |

Input records use drawn time in [0, 1440) and a revision timestamp strictly before 1440. Use only numeric lab results with the accepted units. If successive valid revisions cover one draw, take the latest available at prediction. Use the median at tied latest revisions. Group the distinct minutes equally on day two. A revised first-day result unavailable at prediction cannot enter either view. The two sources may differ in how timestamps are assigned. In particular the 2012 archive lacks a separate revision time.

Limit the reduced view to the eight assays, age and recorded sex. Keep A, B and C ages as recorded and interpret the eICU top code as 90. Use original predictor settings and weight estimation. In the common-input refit, apply the four accepted functions in order with unavailable inputs masked. Do not learn new edits. A function that uses only unavailable evidence makes no adjustment. Fit the same boosted residual and two-layer network specifications. All fitting and interval calibration use 2012 A and B only.

Evaluate only after prediction. Use unit visit one and at least 2,880 minutes in the unit. Among eligible rows choose one per nonempty patient key as planned. For each method and each supported panel use a macro-average over eligible tests on the original A scales. Resample the selected patient rows, including those without a score. Compare both hybrid versions against persistence and each other. For the C comparison use the first-day records of stays with recorded age at least 18, irrespective of repeat testing. Compute intervals for both transferred pipelines. Report differences without familywise claims or transport of the source coverage guarantee.
