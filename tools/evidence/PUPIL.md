# Light measurements, pupil timing and prospective prediction

[한국어와 영어 연구 초안](https://yj-yu.github.io/human-worldmodel/research/pupil.html) · [화면 조작과 수치](../../docs/72-pupil.md) · [Home](https://yj-yu.github.io/human-worldmodel/#world/home)

These are AI-assisted secondary analyses. They have no external registration, journal submission or peer review. They assess errors on processed records under explicit observation assumptions. No image of a participant enters the demo or the model fitting scripts. The demo does not use a camera.

## Three different questions

1. **An apartment scene.** The age-dependent optical reference uses [Watson and Yellott (2012)](https://doi.org/10.1167/12.10.12), equations 10 and 21. We assume a uniform 60° binocular disc and use the apartment’s directional irradiance texture to illustrate illuminance. The texture has no absolute calibration. The reference gives an adapted size. No learned time shift is applied.
2. **Paired light and pupil records.** In 28 held-out people, adding one preceding light sample reduced mean field MSE by 0.064 mm². The same fits increased lab MSE by 0.063 mm² in 27 with enough lab pairs. Exploratory alignment made the extra field gain much smaller. Negative offsets pair a pupil with earlier light. This does not identify a human response delay or an error in a particular clock.
3. **A display study with six participants.** Adding previous display labels increased one-shape MSE for all six. Early pupil changes in the same trial provided useful information in a retrospective forecast. A simple residual carried forward beat the learned one-sample predictor on MAE in both layouts. Neither result licenses an individual prediction in the home.

## What was decided when

| Stage | Archived decision | Aggregate result |
| --- | --- | --- |
| Primary field analysis | [de92184](https://github.com/yj-yu/human-worldmodel/blob/de92184/tools/evidence/PUPIL_PROTOCOL.md) | [Fit on 55](pupil_fit.json), [test](pupil_score.json) |
| Direction, other splits and constrained fit | [Exploratory sequence](PUPIL_TRANSFER.md) | [Transfer](pupil_transfer.json), [curve](pupil_curve.json) |
| Matched timing audit after inspecting shifts | [cf1b919](https://github.com/yj-yu/human-worldmodel/blob/cf1b919/tools/evidence/PUPIL_TRANSFER.md) | [Intervals](pupil_alignment.json), [matched comparisons](pupil_timing.json) |
| Event and rotation sensitivity after inspecting peaks | [123393e](https://github.com/yj-yu/human-worldmodel/blob/123393e/tools/evidence/PUPIL_TRANSFER.md) | [Events](pupil_events.json) |
| Previous display condition | [ffb647f](https://github.com/yj-yu/human-worldmodel/blob/ffb647f/tools/evidence/PUPIL_SCREEN_PROTOCOL.md) | [Stimulus contrasts](pupil_screen.json) |
| Same-trial forecasts after seeing those contrasts | [c1012eb](https://github.com/yj-yu/human-worldmodel/blob/c1012eb/tools/evidence/PUPIL_SCREEN_PROTOCOL.md) | [Forecasts](pupil_forecast.json) |

The timing, condition and forecast analyses use participants more than once across questions. Their agreement cannot establish replication. The paper generator checks the hashes of all nine reports before writing the two language editions.

## Inputs and rights

Keep the input files outside the repository. Neither test suite nor Pages build downloads participant records. Use official public releases with their original line endings.

- Lazar et al. (2024), [study](https://doi.org/10.1098/rsos.191613). Lazar and Spitschan, [Figshare v3](https://doi.org/10.6084/m9.figshare.24230848.v3), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use `merged_data_incl.csv`, file 45842568. The [2026 data descriptor](https://doi.org/10.1038/s41597-026-07816-w) describes estimated times for both streams based on calibration time and sample order. A common time origin shift would not explain a relative shift. At 10 s per sample we cannot recover the onset of a rapid reflex.
- Spitschan (2026), [preprint](https://doi.org/10.64898/2026.08.05.742771) and [analysis CSV at 9d60b21](https://github.com/tscnlab/Spitschan_OphthalmicPhysiolOpt_2026/blob/9d60b21d3a5093466266d1a338c6cab88bfa2c2d/data/derived/lazar_analysis_data.csv). [Their open questions](https://github.com/tscnlab/Spitschan_OphthalmicPhysiolOpt_2026/blob/9d60b21d3a5093466266d1a338c6cab88bfa2c2d/docs/open_questions.md) discuss the association between participant samples and corrected spectra. We matched all 29,663 rows of the included cohort by participant and sample number. We also repeated the timing comparison with the pre-correction spectral values in that file. Error on individual samples cannot be compared directly to error on binned medians. No copy of this analysis table is redistributed.
- Eisma, van Vliet, Nederveen and de Winter (2024), [study](https://doi.org/10.1088/2057-1976/ad865d), [4TU.ResearchData v1](https://doi.org/10.4121/624445db-e312-495c-a9d9-c467d9f98eee.v1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Only `Conditions.zip` and `Pupil_and_fft.zip` are needed. `pupil_screen.py` checks both archives and reads the authors’ processed PTS and PTS2 arrays. The paper's methods and figures 8–10 and the analysis labels in `read_and_process.m` refer to percent change in diameter. Some comments in `filterpupil.m` mention area. We follow the published diameter interpretation. We cannot verify the tracker configuration or repeat the full preprocessing from the separate raw archive, for the reason recorded in [the protocol](PUPIL_SCREEN_PROTOCOL.md). A screen trial begins here at the start of the recorded flicker epoch, following a two-second static cue.

## Reproduce the analysis

We used Python 3.12.14, NumPy 2.5.5 and h5py 3.16.0. From the repository root, set `PUPIL_DATA` to a directory with the four inputs above. Several GB of available RAM are useful for the 4TU MATLAB archive. The command below reads the two display archives once, checks both held-out reports, then compares the all-six-person group fits with the shipped coefficients.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
s=tools/evidence
p="$PUPIL_DATA/merged_data_incl.csv"
python "$s/pupil.py" "$p" --check
python "$s/pupil_transfer.py" "$p" --check
python "$s/pupil_curve.py" "$p" --check
python "$s/pupil_alignment.py" "$p" --check
python "$s/pupil_timing.py" "$p" "$PUPIL_DATA/lazar_analysis_data.csv" --check
python "$s/pupil_events.py" "$p" --check
python "$s/pupil_export.py" "$PUPIL_DATA/Conditions.zip" "$PUPIL_DATA/Pupil_and_fft.zip" --check
python "$s/pupil_paper.py"
python -m pytest -q tests/test_pupil*.py tests/test_home.py -k pupil
```

To inspect each display report separately, invoke `pupil_screen.py` and `pupil_forecast.py` with the same two ZIP arguments and `--check`. Remove `--check` only for a deliberate regeneration of that output. The field training fold is written separately by `pupil.py --fit`. Review changed estimates and update the paper digests and interpretation together before running `pupil_paper.py --write`.

## What reaches the browser

The [exporter](pupil_export.py) refits within each layout, rounds the coefficients to six decimals and includes held-out MAE by method. The [viewer](../../src/human_worldmodel/studio3d/assets/hwm_home_pupil_screen.js) evaluates the same additive labels for 72 combinations, including nominal **target** frequency in the four-square task. It neither draws nor flashes those stimuli. It stores no subject traces. For illustration only, change of y percent becomes 4 × (1 + y/100) mm on the avatar. This is independent of the room optics, the day and the user’s baseline.

The model comparison scores all eligible observed trials. The interactive control restricts an illustrative 0.50 s observation to −10% through +4%. Holding that observation fixed is a hypothetical intervention on the input, and no individual prediction interval is available. The CSV carries the assumed 4 mm baseline, the original-scale predictions and dataset credit. Values during the 0.50–1.00 s gap are blank for both conditioned forecasts. The full stimulus fit remains visible over the gap.

A stronger follow-up would require a common trigger or timing reference, preserved raw tracker settings, forward-only filtering and a separate population with irregular transitions. A prospective analysis should keep persistence and residual carry-forward as reference algorithms and test loss under a change of environment.
