# What does the second log entry add?

[Earlier plan](INTAKE_PROTOCOL.md) · [Observed comparisons](INTAKE.md) · [Locked readout](intake_fit.json)

The [multi-start results](https://github.com/yj-yu/human-worldmodel/tree/726ef34d547817a297a6b6eb68128e9d01612e4f/tools/evidence/INTAKE.md) showed a benefit from respecting the diary over merging all intakes at the first start. Much smaller differences appeared against taking the first entry alone. We have seen those outcomes, including 30-minute blocks, and have not yet calculated the following contrasts. This follow-up is exploratory and reuses these participants. It is not an independent confirmation.

## Partition the earlier result without changing its weights

For each of the 594 Brno and 61 Duke sequences retain the original issue, duration convention, glucose targets, person and start weights and fitted model. Denote absolute error for logged starts by L, for the first start only by F and for all grams merged at the first start by M. Calculate on the original denominator, treating excluded contributions as zero:

```text
L − M = (F − M) before + (F − M) after + (L − F) after
```

Before means the bin ends no later than the exact second start s. L must equal F there. This separates errors from moving later food to an earlier time from errors associated with adding future entries as they occur. Recompute all three components on every bootstrap draw. Also report the time-conditional L − F MAE difference after s by averaging nonempty post-start bins within each eligible start, then people. This has a different denominator.

## Second-start forecast without later entries

Take the first later start s, measured in minutes from the original bin edge. Sum item grams sharing that exact timestamp. Let u be the start of the five-minute bin containing s. Keep u ≤ 90, a valid CGM value for the bin ending at u and ≥5 of the 6 observed bins ending at u+5 through u+30. Exclude any third distinct start earlier than u+30. No future food enters the resulting forecasts. The exclusion rule does use the future diary to define this subset. The observation window spans 25–30 minutes after entry, with the first bin potentially straddling s.

Use two paired paths from the same state and last observation. F uses only the first entry, L also receives the second. Preserve earlier memory. Both predict as of u and receive the same additive correction to the output at t, with time in minutes:

```text
correction(t) = (observed CGM at u − predicted CGM at u) exp(−(t − u)/30)
```

The 30-min decay is a fixed engineering choice made for this follow-up and has no clinical interpretation. Do not fit any parameters to the eligible subset. The second dose and its timing may be reported only retrospectively. Assume these are available as soon as the second entry occurs. This is a replay under that assumption. Arrival timestamps are unavailable.

**Primary follow-up contrast.** In Brno compare corrected L minus corrected F for mean absolute error in mg/dL over these six bins. Give each available bin equal weight within start, each start equal weight within person and each person equal weight. Report the same contrast with the external Brno fit in Duke, with any result for fewer than ten people flagged. Negative favors adding the second entry. Also report the same comparison without correction, persistence of the latest CGM, absolute path shifts, differences in the first and second 15-minute windows with both revisions, and the contribution of CGM correction with and without a diary update. Observe no other CGM through the end of the evaluation. Selection, clock and initial state match in all arms.

Refit the original training process with 5,000 participant draws using seeds 52701 (Brno, exclude all copies of evaluated person) and 52702 (Duke, independent training and evaluation resamples). For subsets use the same participant multiplicities as on the full study and renormalize across eligible copies. Omit and count replicates with no eligible participants. Report percentile 95% intervals and the number of people improved. All effects are forecast-error contrasts on recorded outcomes, not effects of eating, and these intervals omit prior exploration. Compare the original point estimates and independently check selection, timing, the partition, and all point estimates.
