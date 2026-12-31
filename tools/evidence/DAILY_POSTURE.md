# A recognizer can be accurate and still miss what comes next

Can three seconds of movement tell us what a person will do 15 seconds later? We compared the current probability vector, a learned table of transitions and a direct neural forecast. [Plan](DAILY_POSTURE_PLAN.md) at `774c83e5` · [fit and digests](DAILY_MOTION_REPRODUCE.md) at `0ed5746c` · [external results](daily_posture_results.json).

## One external population, two questions

We trained and calibrated on 22 participants in [HARTH](https://doi.org/10.24432/C5NC90). The 41,406 completed intervals gave 38,848 future pairs. We held back all 18 participants in [HAR70+](https://doi.org/10.24432/C5CW3D). Each interval had a single reference label assigned by the most frequent activity. We kept mixed intervals and retained probability for all nine activities, including running and cycling. Neither is annotated in the external source. This test reuses the data in [the change study](EVERYDAY.md). A difference between endpoints and a change somewhere within an interval are distinct outcomes. A person can stand, walk and return to standing.

We scored current recognition on 14,932 external intervals. For 13,776 of them the recording continued without a gap through a fifth subsequent interval. We issued a forecast using only the completed interval and scored the reference 12–15 seconds later. Each participant contributes equally to accuracy, confidence, log loss and the nine-class Brier score (sum of squared errors, range 0–2). Percentile intervals resample participants, holding the fits fixed. The counts by reference activity are pooled.

| Model | Top choice correct | Mean top probability | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Now, back | 74.90% | 78.84% | .34174 | .65145 |
| Now, back and thigh | 90.93% | 88.35% | .13112 | .26756 |
| Future, keep current probabilities | 79.04% | 88.72% | .34080 | .88112 |
| Future, transition table | 80.89% | 76.97% | .27899 | .55013 |
| Future, direct network | 79.23% | 75.21% | .29867 | .57737 |

**Primary result.** Compared with carrying the calibrated current probabilities forward, the direct forecast reduced Brier score in 15 of 18 people. The difference was −.04213 [−.05441, −.02812]. Accuracy moved only about 0.2 percentage points. The transition table multiplying the current network output was better on average than the direct network, with Brier difference −.01968 [−.03106, −.00909]. This secondary result could guide a later study with a fresh test cohort. No policy for choosing between forecasts was fitted on these outcomes.

## The largest errors are concentrated around changes

| Endpoint labels | Windows | Carry accuracy · Brier | Table accuracy · Brier | Direct accuracy · Brier |
| --- | ---: | ---: | ---: | ---: |
| Same | 11,367 | 93.76% · .09631 | 95.18% · .12113 | 91.67% · .16319 |
| Different | 2,409 | 8.79% · 1.51243 | 13.03% · 1.03625 | 18.84% · .95748 |

When the two reference labels were different, the direct network improved on Carry for every participant. It **still chose the wrong activity more than four times in five**. Its mean top probability was 59.87%. When the labels were the same, Carry had lower Brier loss for all 18. These groups require looking ahead, so we cannot choose the method on that basis in a live forecast. Future windows overlap in their information about behavior. Thousands of windows provide 18 independent participants at most.

## What the second sensor contributes

The paired recognizer improved Brier by .21062 [.14954, .28903] compared with the lower back alone. It correctly recognized sitting in 3,114/3,190 intervals, lying in 1,258/1,345, standing in 2,627/2,795 and walking in 6,497/7,201. Shuffling was harder (135/337). It recognized ascent in 15/30 and descent in only **3/34**. Nineteen of the 34 descents were called level walking. The limited number of stair intervals leaves substantial uncertainty. The back-only network predicted cycling 871 times. The paired network did so 21 times. After 15 s the table and direct network put 36 and 41 intervals respectively into cycling. The test protocol cannot validate cycling or running.

## Calibration

We estimated a single inverse temperature per task using development predictions made on people excluded from those fits. On the external sample, calibration changed Brier by −.00339 [−.00497, −.00156] for the paired recognizer and −.00725 [−.01068, −.00366] for the direct forecast. For the back-only recognizer the change was +.00182 [−.00255, +.00791]. A positive temperature preserves each top choice. It cannot repair a systematic class error. [Full confusion and reliability tables](daily_posture_results.json) give the exact counts.

[Ustad et al.](https://doi.org/10.3390/s23052368) previously studied activity recognition in these populations. Different class definitions, eligibility, training sources and scoring rules preclude an accuracy ranking with that work. The present results describe semi-structured, sensor-equipped activity. They do not establish intention, physical capacity, a safe direction of travel or correctness of the joint positions in a 3D animation.
