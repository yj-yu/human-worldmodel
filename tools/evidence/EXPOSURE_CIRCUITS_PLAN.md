# Further plasma tests after the circulation update

Freeze [the new estimator](EXPOSURE_REWEIGHT.md) and the earlier
[empirical filter](EXPOSURE_FILTER.md) before reading further
concentration series. This is a timestamped retrospective analysis
plan. Study abstracts, summary endpoints and the dataset inventory
are available. The newly tested concentrations have not yet been
extracted. Past summaries and overlapping designs limit independence.

## Sources and priorities

Use only published adult group data. Consider the public aggregate
measurements curated alongside [Alejandro, Elias, Babaeva and König,
2026](https://github.com/matthiaskoenig/empagliflozin-model/tree/14369f425c66c87e1a65e0aca561edc35fb839ea)
at this exact revision. Attribute the original studies and independent
curation. No participant series, original artwork, model training
outputs or external executable code. Keep source downloads outside
the repository. Retain links, file checks, derived estimates, schedules
and errors. Cross-check identities against study publications and
registries rather than relying on the study map alone. In particular
Macha2014 has a repeated identifier from Jiang2023b in the inventory.

1. **Primary** single oral reference exposure, healthy adults. Chen2020
   and Li2020 fasted and fed reference formulations, Macha2013d single
   alone and Macha2014 alone in the three single-dose
   comparisons if eligible. Only concentrations and protocols whose
   identity, units, clock and dose can be verified. Tag previously
   examined trial summaries. Aggregate arms within each publication
   before averaging publications. Show a separate Chen and Li estimate,
   since interaction summaries in this repository have been inspected.
   The Macha2013e warfarin paper specifies repeated empagliflozin despite
   a single-dose tag in the inventory. Exclude it from the primary test.
2. **Clinical transfer** outside development. Evaluate the first event
   of Zhao2015 and Heise2013 at 10 and 25 mg, plus the normal and
   impaired 25 mg groups of Sarashina2014 when identifiable. Default to
   fasted for no meal description and report the fed sensitivity.
   Do not merge these with healthy cohorts. Keep longer schedules
   separate from an initial event. Mark known renal and repeated-study
   summary results. No fitting to treatment response.
3. **Other conditions**. Keep Hailat2022 apart because dose and summary
   conventions conflict. If the plasma chart in PMC12931065 can be read,
   evaluate its 10 mg coadministration separately. Exclude curves used
   in the original 200 development positions, the previous three-study
   replay and other already-scored profiles from the new test.
4. **Mechanistic check**. For the paired probes of Macha2014, compare
   observed *time-varying* coexposed/control ratios to no change, the
   published constant area ratio and a baseline clearance-only
   hypothesis conditional on area. Compare residuals during rise and
   decline. This is a diagnostic using measured interaction information.
   Do not pool this with prediction. Extend to the other two publications
   if the regimens and clock align. Use day five versus day six as a
   separate observation in the warfarin study if the time origin is clear.

## Endpoints

The primary forecast reveals 1 h and 2 h group means and scores samples
strictly after 2 h through 24 h. Compare (i) previous empirical
filter, (ii) regional prior, (iii) geometric and last-only rescaling,
(iv) compact exposure-axis support, (v) full three-node regional
distribution. Include a one-observation and a three-observation check.
No future-dependent gain, timescale or profile selection. Use the
observed maximum only in scoring. Evaluate study-weighted MAE / maximum
observed mean, MAE, bias and exp(mean absolute log ratio) for positive
observations. Score prediction ranges for inclusion only. Require at
least two eligible publications. Require lower normalized and
multiplicative errors than the prior and both simple rescalings and
lower normalized error than compact support. Report losses against
the earlier filter regardless. No clinical accuracy threshold is implied.

Curated positions may reflect graph registration error. Match nearest
nominal inputs at 1, 2 or 4 h only within 0.06 h. Permit up to 0.12 h
at 24 h. Map only those anchors to their nominal times. Round other
times to the nearest hundredth hour. Exclude predose, unreadable,
nonpositive, duplicate or post-next-event samples. No interpolation
to supply a missing input. Record exclusions explicitly. Use positive
legible means through 24 h for the normalizing peak and require at
least three later values. Use actual dose and a single input. If
an ambiguous data file cannot be resolved, show the limitation
instead of choosing a scale from fit quality. Do not use secondary
results to revise the test.
