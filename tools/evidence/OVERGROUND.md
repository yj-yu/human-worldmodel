# Overground walking

## Transfer protocol

[Schreiber & Moissenet, Scientific Data 2019](https://doi.org/10.1038/s41597-019-0124-4)
measured 50 healthy adults on a **10 m level walkway**. We use their
[Figshare version 8](https://doi.org/10.6084/m9.figshare.7734767.v8),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Each recorded
pass contains two right and two left initial contacts and one or two
toe-offs on each side. A 5 N threshold or visual review of markers was
used to annotate events. Measurements have already been smoothed by
the source team. The paper and release describe 100 Hz optical markers,
two force plates and eight right-leg EMG channels at 1,500 Hz.
C1, C2 and C3 used a metronome. C4 and C5 used comfortable and fast
self-selected speeds. This is an exploratory reanalysis.

Before looking at aggregate outcomes we examined labels, units, coordinate
signs, trial duration and event structure in a few files. The distributed
data dictionary prints mm for height. The C3D subject metadata specify
metres and example magnitudes support metres. Body mass uses kg.

1. Include all dynamic recordings C1–5 with a complete right cycle on
   the supplied event clock. Reject incomplete or non-finite markers
   used in an analysis, a direction opposite the left/right axis, and
   implausible activity (cycle outside 0.6–4.5 s or stance outside
   45–90%). The primary out-of-cohort test uses only natural walking
   C4–5. Report C4, C5 and the externally paced C1–3 separately.
2. Speed in km/h is the absolute forward travel of the midpoint
   of the greater trochanters between successive **right** contacts divided
   by elapsed time, converted from mm/s. Cadence is 120 divided by that
   duration in seconds. The quantities share a time denominator, which
   can favour agreement. Repeat with the left contact clock for speed
   and retain the right clock for cadence. Restrict both comparisons to
   the domain of [the fixed CADENCE equations](WALKING.md), 1.6–6.5 km/h.
   Evaluate the height-aware and speed-only estimates, with fixed
   step-to-height ratio as an additional comparison. No refitting.
3. Separately check whether the [optical timing offsets](GAIT.md) travel
   across settings. The short recordings end close to the first or last
   contact. Locate the **one** right initial contact with more surrounding
   footage. Require both margins to be at least 18% of a cycle. Look for
   the anterior peak of the lateral ankle marker relative to the midpoint
   of the trochanters in a ±18% window. Locate the most posterior
   forefoot (mean of first and fifth metatarsal head positions) in
   a ±18% window around the intervening right toe-off. Exclude extrema
   on the search boundary and calculate errors in ms against the released
   annotations. Use the supplied stride duration for both frozen offsets.
   This measures local timing differences conditional on a known cycle.
   It cannot test detection from a continuous stream. For a second,
   instrumented comparison use only a **unique** plate edge within 30 ms
   of the labelled event and count omitted events.
4. Compare unadjusted and adjusted mean absolute errors and report signed
   bias. Average trial errors within participants then average participants
   equally. Use 10,000 paired participant resamples of MAE differences with
   seed 20261220. Show negative, mixed and null results. There is no test
   of disease detection, mobility impairment or individual prognosis.
