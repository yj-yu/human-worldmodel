# Three registry comparisons of urinary parent after one and repeated events

[Motivation and training groups](EXPOSURE_HORIZON.md).
Check the transfer of the renal fraction using aggregate clinical trial
summaries. The measurement times, group labels, column definitions,
participant counts, units and registrations have been inspected. The
current data reader has not printed the numeric outcome fields.
Related public records, summaries, original publications and curation
may have been encountered before. These are historical data. No claim
of complete blinding or independence from the original published model.

## Selection and planned separation

Search ClinicalTrials.gov for interventions empagliflozin, BI 10773
or Jardiance with results. Screen the registered endpoint names
(127 records returned). Of six candidates with parent recovery,
[NCT01111318](https://clinicaltrials.gov/study/NCT01111318),
[NCT01316341](https://clinicaltrials.gov/study/NCT01316341)
and [NCT01907113](https://clinicaltrials.gov/study/NCT01907113)
overlap the partition development groups. Use the remaining three
trials at 10 and 25 mg, the two common historical study amounts
within the prior range. Only these amounts are compared.

1. [NCT00558571](https://clinicaltrials.gov/study/NCT00558571)
   study 1245.4. First AUC extrapolated to infinity and interval AUC
   at steady state are classes of the same field. Use the class names
   and disclose that the general time field only mentions day 1.
   The first fraction has a different denominator per its class label.
2. [NCT00885118](https://clinicaltrials.gov/study/NCT00885118)
   study 1245.15. Separate first and steady-state interval AUC. First
   final blood time is 23 h 55 min. Use the reported interval.
3. [NCT01924767](https://clinicaltrials.gov/study/NCT01924767)
   study 1245.2. Separate first AUC to 24 h and repeated AUC over a
   dosing interval. Use the two fe0–24 classes. Do not include its
   12 h or 48 h results. The associated [multiple-dose publication](https://pubmed.ncbi.nlm.nih.gov/23838841/)
   is familiar from prior work.

Primary outcome is the reported geometric mean percentage of an oral
event excreted unchanged in urine over 24 h, on the first day and at
reported steady state. No substitution of urinary glucose, conjugate,
AUC, renal clearance or isotope recovery for this endpoint. No use of
Ae, fe or clearance values to construct forecasts. Fetch and hash
the complete registry documents. Read only the two plasma AUC values
per arm in the prediction reader. Freeze **all predictions before
reading the target percentages**. Report missing or inconsistent data,
do not silently change units.

## Predictions

Use the neutral single-event matrix and fixed rates without fitting any
new profiles. Let e inject one mg, Q the transient parent block in h⁻¹,
U its 24 h transition. Integrated occupancy for one event over 24 h is
`(e − e U)(−Q)⁻¹`. For steady 24 h intervals it is `e(−Q)⁻¹` by
superposition, assuming time-invariant linear rates, no omitted events
and achieved periodicity. Show a finite-repeat numerical check.
Convert vein mg·h to ng·h/mL using the plasma volume. Multiply kidney
mg·h by total removal to urine and conjugate. Only fraction p of that
loss counts toward urinary parent. The same equations apply per mg.

* Use the p from all five publications in the C fit, approximately
  0.56231. Keep the neutral p of 0.73680 as comparator. Also show p
  from the 24 h training publications only (0.53826).
* Without AUC report both neutral and calibrated estimates, along
  with a constant learned from the same five publications (16.46%).
* Given the matching plasma AUC, scale the entering fraction by
  observed / nominal AUC per mg. Convert nmol·h/L with 0.45091.
  Use the nominal whole AUC for the first comparison only in 1245.4,
  the first interval for the other first-day comparisons and the
  whole AUC for repeated intervals. Always score 24 h recovery,
  even when the conditioning measurement includes an extrapolated
  portion. Report physical impossibility if entry is outside (0,1).
  Compare all three fractions. This is a conditional accounting test,
  with much more information than a forecast made from amount alone.

## Scores

For each trial average equally over the two dose groups and two
occasions. Average trials equally. Compare MAE and signed bias in
percentage points plus exp(mean absolute log ratio) over positive
fractions. Require all 12 positive values for the complete comparison.
For the AUC-conditioned p to transfer require both lower MAE and lower
factor than nominal p with AUC and than the learned constant. Separately
report the same comparisons without AUC. Include first and repeated
occasions separately, each trial, omission of each, and the paired
steady minus first contrast in percentage points against a zero-change
benchmark. Keep the original sign even if the mean falls. Show a
sensitivity excluding study 1245.4 from the first-day comparison.

Groups and analysis sets can differ by endpoint, the registry
summaries are geometric and the earlier training used curated group
means. No participant-level pairing, uncertainty calibration or
clinical instructions are implied.
