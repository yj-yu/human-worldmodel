# Additional late samples after the joint calibration

This plan was written after seeing the five-study results in the
[exploratory calibration](EXPOSURE_GUARD_PLAN.md). That fit can pass
the previous screening rule on the development studies. Freeze both
the constrained fit and the secondary, fixed-clearance fit on all
five studies before scoring plasma beyond day one in the other
publications. Keep the unmodified and double-capacity models as
references. No weight fitting, group-specific forecast selection,
adding terminal draws to the inputs or changing meal assumptions
after inspection.

The files in the [previous first-day comparison](EXPOSURE_CURATED.md)
are already on disk. These articles and some summaries are familiar,
and the 1–24 h observations have already been scored. Prior primary
evaluation discarded later draws. This is an additional test of
transfer across publications and times in the same curation, without
prospective registration or independent subjects at each time.

* Primary comparison uses **the same seven healthy adult reference
  groups from four publications**. Keep Chen and Li fasting and fed
  separate, Macha 2013d alone, Macha 2014 shared 10 mg alone (mean
  of the paired panels at each time), Macha 2014 25 mg alone after
  breakfast. The last two groups share a publication. Use only 1, 2,
  6 h plasma and the recorded dose as inputs, existing meal classes,
  reference eGFR. Extend the same multiplier set to the fed prior
  without re-estimating those multipliers. Keep 23 and 47 h times for
  the breakfast study. Expect 18 markers after 24 h, through 72 h.
* Use the same mean absolute log ratio and MAE in ng/mL, averaging
  within groups and then within and across publications. Require both
  to decrease vs the original, the log score to improve in at least
  three of four publications, and normalized first-day error >6 h
  through 24 h not to increase by more than 0.10 percentage points.
  Show bias, the common 36 h clock, omit the last draw and one study
  at a time. Report any disagreement with the fixed-clearance control.
  No new paired recovery is available.
* For the four related drug interaction groups, check conditional
  prediction after 1, 2 and 6 h **in each condition**. Report common
  late coexposed/control ratios and log-ratio errors vs no interaction
  and the published area ratio where available. Include the matching
  panels for rifampicin and probenecid. Score these checks separately.
  Neither the partner effect nor the early plasma is predicted from
  chemistry. Do not assign interaction mechanisms.
* Heise 2013 lacks a reliable matching early panel, Hailat has
  inconsistent summary conventions, the warfarin study uses repeated
  events, and the clinical groups in the training set cannot be external.
  Keep the exclusion log. Use the existing digest and provenance
  requirements for numerical aggregates. Retain all failures.
