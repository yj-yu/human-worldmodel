# A short typing sample during a desk visit

[Use the desk](https://yj-yu.github.io/human-worldmodel/#world/home) · [Graphics and playback](../atlas/HOME.md#typing-a-note) · [한국어](../../docs/68-home.md#책상에서-타이핑하기)

Ask the character to `type for 10 minutes at the desk`. The note quotes the simulated heart rate in bpm and glucose in mg/dL rounded at the start of the desk action. The monitor footer follows the time shown in the scene. After eating or cycling, values on the first line can differ from the footer. Rewinding reconstructs the prefix, fingers, key heights and displayed measurements from those two clocks.

## Published observations

Anna Maria Feit, Daryl Weir and Antti Oulasvirta recorded the movements of 30 typists. Their [2016 study](https://doi.org/10.1145/2858036.2858233) describes differences in finger use and relates performance to consistent key assignments, preparing for upcoming strokes and limiting whole-hand displacement. These observations motivate the use of a mostly fixed assignment, two independent hand schedules and a glide between adjacent targets. The animation selects one possible strategy. People use many others. [Author copy](https://userinterfaces.aalto.fi/how-we-type/resources/HowWeType_CHI16.pdf)

Vivek Dhakal, Anna Maria Feit, Per Ola Kristensson and Antti Oulasvirta summarised 168,960 volunteers in an online transcription task. The following numbers in milliseconds are group means from Table 3 of [their 2018 study](https://doi.org/10.1145/3173574.3174220) ([author copy](https://userinterfaces.aalto.fi/136Mkeystrokes/resources/chi-18-analysis.pdf)). IKI is the time between consecutive key-down events. Hold is the time between a key's down and up events. The pair columns refer to their bigram analysis.

| Timing reference | IKI | Hold | Left | Right | Alternate | Repeat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Slowest tenth | 481.03 | 128.99 | 385.18 | 379.81 | 408.77 | 230.76 |
| All participants | 238.66 | 116.25 | 215.23 | 203.60 | 198.26 | 176.36 |
| Fastest tenth | 121.70 | 104.49 | 124.37 | 117.24 | 108.62 | 144.79 |

## Choices in this implementation

- `HomeTyping.schedule` uses the middle row by default. Each transition uses its pair value plus 0.61 times the difference between the overall and alternating intervals. At a space boundary it uses 1.16 times the overall interval. A fixed sinusoidal modulation of up to 17% varies the cadence. A space lasts 6% longer. The first key closes at 250 ms. The final key releases 280 ms before the end.
- The same hand must release its previous key and have time to move. The required gap in ms is the greater of `52 + 1.81 × hand shift in mm` and `54 + 1.69 × repeated finger reach in mm`. Opposite hands may overlap. The model omits mistakes, corrections, individual practice histories and most same-hand rollover. A particular phrase can differ materially from the published means.
- Positions use millimetres, a 19.05 mm pitch and 3 mm of cap travel. A continuously interpolated path passes through the switch halfway down and halfway up. Cap depth, fingertip position, text and optional sound refer to the same events. Segment lengths, joint couplings, hand shapes, activation points, layout and timing modifiers are graphics assumptions. We did not fit them to participant traces.
- The visit has one short motor sample whatever its duration. The body clock advances by the requested minutes. The paces carry no information about the player's ability, health, fatigue, tendon loads or energy expenditure. The physiology keeps the existing seated rest or stress input. No personal keystroke timings enter the model.

## Reproduction

Run `node tests/home_typing.cjs` and `python -m pytest tests/test_home_renderer.py`. The first exercises the key schedule, both hands and both mesh resolutions, including 41 printable targets, reverse seeking, chart data and camera placement. The second compares moving and settled WebGL draws, with a repeated frame and an eye-level view. These tests measure implementation consistency. Validation against paired motion capture, actual switch events and calibrated hand geometry would be separate work.

## Two-set Korean and switch events

`HomeTypingText` accepts 1–32 characters with at most 64 printable strokes. It normalises the phrase to NFC. For a modern Hangul syllable subtract `0xAC00` from the Unicode scalar, then index the 19 initials, 21 medial vowels and 28 final states. Vowels such as ㅘ and finals such as ㄺ take two strokes. A new consonant can temporarily appear as a final and then carry into the next syllable. The 11,172 syllables are checked against a second sequence table in `tests/home_keys.cjs`. The implementation has the entire phrase in advance. It does not emulate arbitrary input methods, correction keys, the language switch or a person's decisions.

A required Shift uses the opposite little finger, 48 ms before the printable stroke through 24 ms after its release. The interval is measured between the two most recent physical key-down events, including Shift. Their overlap is `max(0, min(up1, up2) − down2)` for ordered presses. Travel shows the deepest current cap displacement. The event CSV reports the 3 mm full travel and the intended pad target in the seated coordinates (+x to the character's right, −z toward the screen). The small counter measures printable strokes. For `손 씻고 물 250mL 마시기` this gives 26 printable strokes and 28 total events. The screen, keyboard and daylight scene use the paused reading throughout.

Shift offsets, automatic language choice, the Korean mappings and the use of transcription timing for Korean text are design choices. Neither cited study supplies a Korean timing model for this task. All events are synthesised from the supplied phrase. The optional local CSV reveals the key sequence. The unsubmitted phrase is cleared from the editor when the panel closes. Copying to the home prompt is a separate explicit action that leaves text there until the player edits or uses it.
