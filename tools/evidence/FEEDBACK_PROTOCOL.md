# Does a second sensor help once the target sensor is already updating?

**Analysis plan before scoring these contrasts.** We have already seen these sites, including [the existing 44-person fit and its uninterrupted forecasts](DYNAMICS_TRAINING.md), [activity timing](MOTION_ORDER.md) and [earlier diary replay](ARRIVAL.md). This is a retrospective, exploratory stress test of a frozen state transition. No newly recruited cohort, external registration, safety evaluation or intervention is implied.

## Fixed model and origins

Recreate the same local CPU two-member ensemble as in `dynamics_training.json` from commit `100a669`. Require the serialized model SHA-256 `cd5518681cf288f8e79aaca4eb7cbaf55659602c1d86ca99a13ecc9e7e400cce` before scoring. Keep the training participants, epochs, seeds, normalizations, meal spread and order fixed. Do not use the distributed all-Brno model on its training participants.

Use the same 4,535 half-hour starts from the 12 reserved BUT CGM participants and 3,795 starts from the 15 BIG IDEAs Lab participants. For each start t, start empty at t−120 min and process 24 five-minute bins, using available readings at the end of each bin. Require ≥18 readings in history per signal, both readings in the last bin and both in bins ending at t+30, t+60 and t+120. These criteria select on future availability. Missing intermediate readings remain missing. Keep the local time conversion and the input and source fingerprint checks in `dynamics_cli_check.py`. See [input data and attribution](DYNAMICS_TRAINING.md#reproduce-the-aggregate-report).

## Identical future, different messages

For each origin create four copies of the state at t. Release neither sensor, only CGM, only pulse or both for bins ending at +5, +10, …, +30 minutes. In every bin issue its forecast before releasing any measurement. Freeze the resulting states after +30 and predict the remaining 90 minutes with no further readings. Preserve the originally issued predictions. All four arms have identical diary visibility and action quantities. Use recorded diaries including future entries in the primary comparison. They are hindsight inputs. For a sensitivity analysis conceal **all new** diary entries from t onward, keeping portions from meals already underway. Duke has no movement diary in this reader.

**Primary** is the change in +60 CGM mean absolute error, both minus CGM-only, in mg/dL, separately at each site. Negative values favor adding pulse. Call it replicated improvement only if the upper ends of both paired 95% intervals are below zero. **Secondary** is the analogous change in +60 pulse error, both minus pulse-only, in bpm. Do not select a model or tune on either contrast.

Also report the absolute shift in forecast when adding the other signal, marginal nominal 90% coverage, full interval width, both versus neither, +120 error, and results for holding the last available target measurement at t or at +30. These holds are important because +30 shortens lead time. A large gain over the no-message arm is not evidence that the second channel adds value.

As a diagnostic, replace each newly available other-sensor measurement by that arm's own pre-update ensemble mean bounded to the loader limits. Keep availability and the genuine target sensor the same. Compare both real sensors against this substituted-value arm. These pseudo-readings can alter the age, last level, slow mean, per-member residuals and hidden state. They do not isolate a physiological mechanism. Count clipping.

## Summaries and checks

Average each error within participant and then average across participants. Use 10,000 participant draws with replacement within site, preserving the pairing of all arms and keeping fits fixed. Use NumPy default RNG seeds 40107 for Brno and 40108 for Duke and linear percentile endpoints. Report how many participant means improve. Include a leave-one-participant-out range for the primary change. No window-level independence, clinical threshold, subgroup search or multiple-testing claim. Overlap, small participant counts and previous exposure to both sites limit interpretation.

Verify that every arm has the same first-step prediction, that replacing a measurement never changes its own pre-update prediction, and that the no-message +60 and +120 scores reproduce the earlier report. Compare independent JavaScript and Python implementations using artificial windows. Publish only aggregates from the two real datasets. A practical failure to transfer or a harm from adding the other sensor is an informative result.
