# Left and right movement sequences

What can a causal filter of task instructions predict about motor-region BOLD in a new person doing a new sequence? The input is a visual instruction with a known onset and duration. Adjusted BOLD is a retrospective outcome. These models do not identify movement quality, voluntary effort, neural firing or an individual's health.

[Replay the study](https://yj-yu.github.io/human-worldmodel/#world/brain/motor/sequence) · [Edit movements](https://yj-yu.github.io/human-worldmodel/#world/brain/motor/sequence/edit) · [Bilingual research draft](https://yj-yu.github.io/human-worldmodel/research/sequence.html)

## Data and separation

- [Midnight Scan Club, OpenNeuro ds000224, 1.0.3](https://doi.org/10.18112/openneuro.ds000224.v1.0.3) and [Gordon et al., Neuron (2017)](https://doi.org/10.1016/j.neuron.2017.07.011). The dataset is CC0. Use the public OpenNeuro fMRIPrep 22.0.2 derivatives. See [processing boilerplate](FMRIPREP_MSC.md). The events and derivative files are pinned separately in [the input manifest](motor_sequence.tsv).
- The four sampling regions are frozen from [independent IBC maps](MOTOR.md). Names refer to the task defining a region. A left-hand region is often in the right hemisphere. The data from [ds000114](MOTOR_TIME.md) determine the frozen response weights and earlier history vocabulary.
- Ten adults contributed 200 runs with 104 nominal frame starts at 2.2 s per run. One run had no usable coverage in three regions. Among 199 covered runs, 20,275 of 20,696 frames met the quality rule. The manifest retains the excluded run. The 199 runs cover 31 ordered schedules and 29 cue orders when timing is ignored. Two runs are unbalanced.
- Sample each IBC location in physical coordinates, with trilinear interpolation and no positive interpolation weight outside the run brain mask. First average the valid raw sites in each region. Use the retained run mean as the denominator for percent signal change. Adjust within a run for an intercept, cosine regressors and six motion parameters. Exclude non-steady-state frames and finite framewise displacement above 0.5 mm. Keep the original clock and cue history across exclusions. Whole-run normalisation and nuisance removal require the complete scan.
- Freeze the [transfer and refit comparison](MOTOR_SEQUENCE_PLAN.md) before reading the MSC time courses. The [response-shape comparison](MOTOR_SHAPE_PLAN.md) followed inspection of the first results. Both are timestamped project plans, without independent preregistration or prospective data collection.

## Results

Compute each person's RMSE after pooling their eligible samples, in percentage points (pp) of adjusted BOLD. Positive gain means lower error for the learned model. Subtract RMSE within each person first, then take the median across ten people. Subtracting the medians of the two RMSE columns would reverse the direction in the first row.

| Target | Fixed median | Learned median | Paired gain | Improved |
| --- | ---: | ---: | ---: | ---: |
| Frozen transfer, hands minus feet | 0.701700 | 0.699946 | −0.003758 | 4/10 |
| MSC refit, hands minus feet | 0.711927 | 0.708686 | +0.007082 | 8/10 |
| MSC refit, left minus right hand | 0.541265 | 0.484575 | +0.049035 | 10/10 |
| MSC refit, left minus right foot | 0.688595 | 0.690899 | +0.007194 | 7/10 |

In transfer, evaluate every 2.5 s filter lag at its true time relative to each new 2.2 s frame. Combine the two hands and the two feet. Exclude the unfamiliar tongue blocks and 35 s after them because the other task used lips. The primary analysis retains 11,876 frames. Of these, 6,548 (55.1%) have no exact training history. Starting the input 2.2 s later at scheduled motion gives +0.022779 pp in the paired comparison. Dropping motion regressors gives +0.014562 pp. The evidence for a better transferred response is sensitive to these decisions.

In 189 refit splits, discard every training run from the held-out person and every run matching the test schedule. Each split uses 169–179 other runs, including tongue instructions. The 12-lag filter has 60 ridge slopes and an unpenalised intercept (λ = 10). Compare a double gamma response with fitted amplitudes, a current-cue model, a schedule clock and an input that pools sides. The paired gain of the full filter over pooled input for the hand contrast is +0.304895 pp. The fixed and learned filters both know the side. Transfer and refit have different eligible frames and cannot be ranked across rows.

The exploratory hand result persists against a response with separate delay and width terms (+0.047902 pp). It remains positive for all ten people after requiring at least 75% coverage in every region (119 runs, +0.042283 pp). A filter using only one signed hand channel, left +1 and right −1, beats the larger filter in nine people by a median of just 0.001520 pp. This is a useful candidate for independent replication. The ten participants are the sampling units. Training sets overlap and the secondary comparisons reuse the data. These counts are descriptive.

## Reproduce the analyses

Run from the repository root with NumPy and SciPy. Install NiBabel for the optional image check. Supply a private cache path outside the checkout. The first download transfers about 34.4 GB. The extractor recycles temporary 4D files and keeps verified summaries for the second pass. The source files use SHA-256 checks. Unavailable or altered files stop the reconstruction. Use `--refresh` with `--download` to force extraction. Cached runs require no network.

```sh
python -m tools.atlas.motor_sequence /tmp/msc-motor --download --check
python -m tools.atlas.motor_shape /tmp/msc-motor --check
python -m tools.atlas.motor_sequence_replication /tmp/msc-motor
python -m pytest -q tests/test_motor_sequence.py tests/test_motor_time.py tests/test_motor_maps.py
```

The independent check constructs convolutions separately and uses direct least squares on all 189 training sets. For the source-image check run the following. The second command uses the first run per person. It can download missing derivatives temporarily. The largest difference observed between independent sampling and the extractor across those ten runs with two adjustment sets was 3.37 × 10⁻¹³ pp.

```sh
python tools/atlas/ibc_motor.py /tmp/ibc-motor --download --check
python -m tools.atlas.motor_sequence_replication /tmp/msc-motor --images /tmp/ibc-motor --download
```

See [transfer and refits](motor_sequence_results.json), [response shapes](motor_shape_results.json) and [aggregate release checks](motor_sequence_check.json). The release contains population summaries and coefficient matrices. Never commit the cache, individual residuals or scans.

## Reuse a downloaded model

The motion explorer exports JSON and CSV. The display retains the 20 schedules with at least five people. Repeated observations at each time within person are averaged before taking the population median. Three of the 2,080 possible frames remain blank at the same five-person threshold. The difference of the region medians can differ from the median contrast.

Editing switches both curves to the same all-data model. The edited schedule and reference have no observation columns. The holdout scores apply only to the separate evaluation fits. Exact 12-command history counts use the full training set. A zero indicates an extrapolation. A match does not guarantee accuracy. Rest contributes zero input. A movement block includes 2.2 seconds for the cue, then one repetition every 1.1 seconds. A scheduled pose is illustrative. The pose uses separate motion data or a schematic animation.

```sh
python -I -S tools/atlas/motor_predict.py motor-msc-model.json > replay.csv
python -I -S tools/atlas/motor_predict.py motor-msc-model.json --cues "RHand 12x, Rest 5s, LFoot 8x" --method learned --penalty 10 > new.csv
```

The standalone reader uses the Python standard library. It reconstructs the lower triangle of the Gram matrix and the pooled cross-product to refit both the full and signed filters. This file is distinct from the optional language model used for text interpretation. It contains neither language model weights nor a personal body model.
