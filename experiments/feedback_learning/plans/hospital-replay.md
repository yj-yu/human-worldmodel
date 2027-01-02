# A six-test check at a held hospital

[Selection and endpoints](hospital.md) and [fixed modeling choices](hospital-models.md) precede this implementation. The development file contains only 2012 inputs and predictions, represented by aggregate counts, fitted slopes and whole-array digests. The references are B stays with both days observed for every test. In scikit-learn 1.10, the logistic calibration penalty uses `alpha=1`, equivalent to `C=1`. The same 2012 archives are reused. No part of the application or medical simulator is needed for this experiment.

From the repository root, with the variables and CPU environment in the [reproduction guide](../README.md), run the following commands. If the encoder files are already in `$notes` from the original eight-test study, reuse that directory. The prefix `six-` distinguishes all new files. The two Node commands that write files require the outputs to be absent.

```sh
python "$pkg/replay.py" test
python "$pkg/held.py" development --data "$data"
node "$other/encode_notes.mjs" --six verify
node "$other/encode_notes.mjs" --six notes "$notes"
node "$other/encode_notes.mjs" --six e5 "$notes"
```

## Audit the information boundary

The source-only command recomputes [all source matches](../report/held_development.json). The hospital command uses the same fixed sample with either the public S3 endpoint or the `physionet` provider. Downloading stores compressed files in ordinal order without decoding measurements. Retrying resumes an incomplete download. A server error, missing file or digest mismatch cannot trigger a substitute observation. Follow the publisher's usage conditions and keep the directory private.

```sh
hospital="$study/held"
python "$pkg/held_source.py" --hospital "$hospital"
python "$pkg/held_source.py" --hospital "$hospital" --verify
python "$pkg/held.py" forecast --data "$data" --hospital "$hospital" --notes "$notes"
python "$pkg/held.py" score --data "$data" --hospital "$hospital" --notes "$notes"
```

Each stage verifies its reference file by default. To write an original report add `--output "$study/reports"` on that stage. This never skips a prerequisite. The forecasting stage requires a fixed sample digest in `held_source.py` and verified training results. The scoring stage requires a saved `report/held_forecast.json` and verifies the entire forecast, including each text selection rule and the distribution supported on the bank. Separate commits record these boundaries as the analysis proceeds. Commands for a later stage cannot verify until its corresponding aggregate report is available.

## Interpreting the summaries

The six-test analysis uses every eligible record with 24 consecutive hourly bins for prediction, even if a patient could never enter scoring. Counts for the second day refer to this forecast population. The mean point loss first averages absolute errors within each assay, divides by its training scale, then averages the six ratios. The glucose comparison uses all repeated glucose observations, with quartiles fixed in A and a minimum cell count. Its exploratory intervals resample eligible stays and recompute the square root in every replicate.

For the primary comparison the unit is one adult record with 48 bins and six repeats. Euclidean projection matches six marginal probabilities as closely as possible using a mixture of existing patterns. The reported weights are represented by one digest. The marginal solution is unique but many joint laws can give it. If the truth is an available vertex, the projection cannot increase the Brier score. There is no such guarantee for an unrepresented truth. We count both and report mean projection costs by subgroup when each has at least 50 stays.

The directional contrast at the six-test endpoint uses the archived balanced English and Korean encodings and an intersection criterion. Results for other selectors, the five-test loss, assay subsets, projection, pairing and glucose are exploratory. Direct marginals alone do not specify a coherent joint example. Mismatch in that row is the risk implied by sampling those binary marginals. No clinical label is presented to a language model.

The project uses the PhysioNet release by Reyna and colleagues under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [source and study restrictions](hospital.md). All analysis code here is MIT licensed. No individual observations, model weights, predictions or selections are redistributed.
