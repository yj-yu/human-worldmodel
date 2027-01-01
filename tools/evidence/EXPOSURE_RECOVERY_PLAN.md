# Can a sparse plasma update predict urinary recovery?

[Method and development results](EXPOSURE_LATE.md) · [Independent curation](EXPOSURE_CURATED.md#attribution-and-files)

Lock a retrospective test **before reading the listed time-series
files**. The inventory, file sizes, summaries, some other arms and
related FDA reviews have already been examined. Use only public human
adult group aggregates from the same [curation commit](https://github.com/matthiaskoenig/empagliflozin-model/tree/14369f425c66c87e1a65e0aca561edc35fb839ea).
Verify against the original papers and registrations when available.
A trial may contribute to one test even if the other endpoint is
missing. Keep all mismatches visible.

### Intended groups

1. [Seman](https://pubmed.ncbi.nlm.nih.gov/27121669/) first event 10,
   25 and 50 mg in the **dose escalation**, outside the previous fed
   comparison. Do not substitute the earlier fed arm. Check sample
   timings and provenance of urinary mass. The publication has informed
   model design through a different arm. Show an omission analysis.
2. [Brand](https://pubmed.ncbi.nlm.nih.gov/23054692/) and
   [Friedrich](https://pubmed.ncbi.nlm.nih.gov/23328275/), 50 mg after
   five daily events before adding sitagliptin or linagliptin. Evaluate
   a [pioglitazone trial](https://pubmed.ncbi.nlm.nih.gov/26051874/)
   pre-combination 50 mg fifth event if a matching group profile exists.
   Do not attribute a difference between two trial days to an interaction.
3. [Macha hepatic study](https://pubmed.ncbi.nlm.nih.gov/23859534/),
   50 mg only in normal controls. Keep the impairment groups out.
4. [Chen mass balance](https://pubmed.ncbi.nlm.nih.gov/25547626/),
   50 mg. Parent concentrations and unchanged parent only. Keep this
   **separate** because it is a radiolabel study and total recovery
   is already known. Do not compare plasma radioactivity or parent
   plus metabolites to plasma parent. Also separate the earlier
   [Zhao and kidney examples](EXPOSURE_RENAL.md) if inspected.

### Forecast and criteria

* Use the previous three-node regional fasted prior with direct input
  and speed 1 for an explicitly fasted or unspecified trial. For known
  fed use the three-node speed 4 fed release prior. Include a fed
  sensitivity for unknown conditions. Use every recorded group dose
  for that same group only. One or five events separated by 24 hours.
  These research doses include 50 mg from the original publications.
* Transfer the **fixed** log width 0.08 for portal entry and 0.02
  for the 6 h sample. Reveal only the 1, 2 and 6 h group concentrations.
  No learning or tuning on the assessment. Use no subsequent plasma
  measurements and **no urine data** in the prediction. Compare with
  the same trajectory family given (a) zero observations, (b) 1, 2
  and 4 h and (c) 1, 2 and 6 h with fixed entry and 0.09 final log
  width. Also compare plasma to the unconditional curve rescaled to
  the 6 h value. Use the [earlier rules](EXPOSURE_CIRCUITS_PLAN.md)
  for positioning, including the same 0.06 h tolerance for the 6 h
  anchor, 0.12 h at 24 h. Do not round other draws to anchors. Exclude
  an arm missing a common input from matched comparisons. At least
  three positive late plasma means through 24 h for curve scoring.
* **Primary plasma endpoint**. Score strictly after 6 h through 24 h.
  Mean absolute error divided by maximum observed group mean through
  24 h and exp of mean absolute log ratio. Require both lower than
  the 1,2,6 fixed-entry comparison and the rescaled prior, and lower
  normalized error than 1,2,4. Include absolute error, signed bias
  and inclusion in latent central 90% ranges. Show losses by study.
* **Primary urinary endpoint**. For matching arms compare known
  cumulative unchanged parent through 24 h, expressed as percentage
  points of one oral event. Subtract all mass excreted before the
  latest event. Require strictly lower absolute error than all three
  conserved alternatives (a)–(c). No scaling of an excreted fraction
  to fit the plasma point outside the physical model. Do not treat
  a cumulative curve and its transformed percent recovery as separate
  evidence. Prefer reported fraction recovered if the matching amount
  conflicts and report the discrepancy. Exclude mismatched units,
  intervals or denominators. Report shorter collection windows and
  earlier measurements descriptively if interpretable. Glucose in
  urine is a separate endpoint.
* For each endpoint average groups within publication then publications
  equally, no weighting by sample count across studies. Fewer than two
  eligible publications for an endpoint means inconclusive. No claim
  of joint success unless both pass. No change to the main simulator
  based on results of this test alone.

Neither portal uptake nor absolute bioavailability can generally be
identified from these group plasma means. Accurate concentrations do
not establish the partition of mass into urinary and other routes.
