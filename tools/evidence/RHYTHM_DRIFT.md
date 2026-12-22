# The first cue matters more than repeatedly observing its phase

[Plan](https://github.com/yj-yu/human-worldmodel/blob/3620359ca63f12115da38f6d68983c2911074200/tools/evidence/RHYTHM_DRIFT_PROTOCOL.md) · [Pre-scoring clarification of the unpaced median](https://github.com/yj-yu/human-worldmodel/blob/db7408d7165a18f819d12e0fa4b164e74454c3db/tools/evidence/RHYTHM_DRIFT_PROTOCOL.md) · [Results](rhythm_drift_results.json) · [Evaluation](rhythm_drift.py) · [Earlier phase test](RHYTHM_PHASE.md)

The display can start at any phase. Can we match the next 24 seconds of a real guided walk? In 14 people the answer depended on what we had observed. Starting at a chosen minimum gave **48.73%** agreement on the direction of the chest signal. Knowing the current phase of the auditory cue and keeping the starting cadence gave **77.98%**. Observing the recent step rate again every two seconds gave **79.08%** without another cue phase observation. We never used these participants’ belt readings as model inputs.

## The last four seconds of an open forecast

All 420 sequences qualified, five in each of 84 walks. There were 20,160 half-second changes, with no measured ties. The unit for uncertainty is a person. Training omitted each test person and all other walks at the test command. The step rate is the guidance application's bilateral frequency estimate. The phase of a logged cue is available only to the models indicated. Direction refers to a trailing belt signal. It does not measure airflow.

| Elapsed | Chosen minimum | Current | Trailing | Fitted | Rate only | Fresh |
|---|---:|---:|---:|---:|---:|---:|
| 0–4 s | 48.96% | 79.38% | 79.40% | 79.40% | 79.38% | 79.40% |
| 4–8 | 48.48% | 78.93% | 78.69% | 79.05% | 78.96% | 79.23% |
| 8–12 | 48.93% | 78.69% | 78.84% | 79.02% | 79.23% | 79.43% |
| 12–16 | 47.92% | 78.60% | 78.75% | 79.17% | 79.49% | 79.49% |
| 16–20 | 48.27% | 77.02% | 77.02% | 77.56% | 78.87% | 78.90% |
| 20–24 | 49.82% | 75.27% | 75.95% | 76.52% | 78.57% | 78.39% |

Current keeps the previous 3 s median. Trailing uses the previous 30 s mean. Fitted extrapolates from prior rates, ratio, issue time and a previous unpaced walk. **Rate only** and **Fresh** both use a new observation every two seconds. Rate only integrates the measured step frequencies from the original phase. Fresh also reads a new cue phase. They are sequences of short forecasts, with more observations than the four open-loop cases. For each half-second change both ends use the same issued mapping. No jump at a new issue can count as a rise or fall.

- **Primary**. Fresh minus Current over seconds (20,24] was +3.13 percentage points, participant bootstrap 95% interval [+1.90, +4.32]. Agreement improved in 13/14. Omitting one person at a time gave +2.85 to +3.49 points. The change on the two extreme commands was +3.13 [−0.18, +6.61], compared with +3.13 [+1.52, +4.73] for the four interior commands.
- Rate only minus Current was +3.30 [+2.14, +4.43]. Fresh minus Rate only was −0.18 [−0.63, +0.27] points. The added phase measurement reduced the mean circular cue error from 0.0112 to 0.0033 turns, yet we could not establish improvement on the belt. This does not show equivalence.
- Starting from an arbitrary minimum gave 29.25 [23.39, 34.55] points less agreement than Current across all 24 s. All 14 people favored Current. **No short-horizon result should be attached to a particular frame of a simulation with unknown initial phase.**
- The fitted cadence model reduced the error in mean step rate over 24 s to 0.590 steps/min, from 0.682 using Current and 0.650 using Trailing. Against Current, last-block direction agreement improved by 1.25 [0.36, 1.99] points. Against Trailing the estimate was +0.57 [−0.39, +1.46]. The prior unpaced walk alone gave step-rate MAE 2.327 steps/min.
- Across all 24 s, absolute errors in standardized belt position averaged 1.0125 for the chosen minimum, 0.6453 for Current, 0.6440 for Trailing, 0.6400 for Fitted, 0.6321 for Rate only and 0.6320 for Fresh. The origin's 30 s belt history defines the scale of the scored outcome.

These estimates describe the same cohort and a single visit as the earlier experiments. The statistical intervals condition on the fitted models. The 24 s sequence starts are at 120, 144, 168, 192 and 216 s. Their motion histories share measurements with earlier scored windows. We used only the available history at each issue. No comparison here evaluates switching the assigned ratio within a walk. Agreement could partly arise from trunk motion or synchronization between the devices.

Run `OPENBLAS_NUM_THREADS=1 python tools/evidence/rhythm_drift.py "$AGH" --check` with [the same verified data](RHYTHM_PHASE.md) and `python -m pytest -q tests/test_rhythm_drift.py`. The tests change later cues, later gait and the entire chest record, compare constant-frequency propagation with an independent two-coordinate implementation and check alignment at refresh boundaries.

**Credit.** Ludwin Molina Arias, Patryk Ciężarek, Magdalena Smoleń, Anna Broniec-Wójcik and Joanna Zyznawska. [AGH University of Krakow, RODBUK v1, 2026](https://doi.org/10.58032/AGH/D5WLM0), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Derived fits and grouped prediction scores. No traces or individual results are included.
