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

## Results with fixed models

The release contains 1,143 walking files (241, 228, 222, 231 and 221
in C1–5). All passed the basic clock and pelvis checks. The speed bounds
exclude 41 fast trials from the primary cadence check. Error is predicted
minus observed. The two numbers in each comparison are the baseline and
the candidate MAEs, averaged first within person.

| Cadence, steps/min | People | Passes | Speed only | With height | Signed error with height |
| --- | ---: | ---: | ---: | ---: | ---: |
| C4 and C5, natural | 50 | 411 | 6.30 | 5.25 | −3.99 |
| C4, comfortable | 50 | 231 | 5.12 | 3.99 | −2.69 |
| C5, fast | 45 | 180 | 8.25 | 7.41 | −5.98 |
| C1–3, paced | 50 | 449 | 6.33 | 5.46 | +2.52 |
| C2, paced | 50 | 225 | 7.85 | 6.88 | +6.66 |
| C3, paced | 50 | 222 | 4.86 | 4.04 | −1.72 |

The primary mean change in MAE was −1.05 steps/min (95% interval
−1.77 to −0.33), with 34 of 50 improving. The fixed ratio comparator
had MAE 13.25. With left-cycle speed the two MAEs were 6.29 and
5.28 (50 people, 414 passes). All C1 recordings fall below the planned
pace limit except two. We omit any score based on fewer than five people.
The tendency to underestimate at fast speeds remains.

| C4 and C5 timing, ms | People | Passes | Raw MAE | Adjusted MAE | Adjusted bias | 95% interval on MAE change |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial contact, annotations | 50 | 452 | 32.31 | 10.25 | −4.93 | −23.60 to −20.33 |
| Toe-off, annotations | 50 | 452 | 12.26 | 48.02 | −48.02 | +34.54 to +36.93 |
| Initial contact, plate subset | 49 | 263 | 35.77 | 13.20 | −8.62 | −24.69 to −20.04 |
| Toe-off, plate subset | 49 | 302 | 12.68 | 27.52 | −26.48 | +9.73 to +19.52 |

The transfer helped at initial contact but moved toe-off too early.
The plate check omitted 189 initial contacts and 150 toe-offs under
the 30 ms matching rule. It checks only the subset in close agreement
with the annotations. The two parts of the comparison have different
sample compositions and may be sensitive to marker placement, threshold,
terrain and clipping. In C1–3, initial-contact MAE against annotations
went from 71.32 to 29.21 ms and toe-off MAE rose from 35.88 to 106.74 ms
(691 and 688 evaluable passes). We keep the recorded overground event
times for display and leave both treadmill equations unchanged.

### Reproduction

In a separate working directory install the dependencies from
[WALKING.md](WALKING.md) and `ezc3d==1.7.3` (CPython 3.12).
Set `tools` to the absolute path of this repository's `tools/evidence`.
The script checks the digest and reads one recording at a time.

```sh
mkdir -p overground
curl -fL https://ndownloader.figshare.com/files/22295019 -o overground/sch-v8.zip
python "$tools/overground.py" overground --check
```
