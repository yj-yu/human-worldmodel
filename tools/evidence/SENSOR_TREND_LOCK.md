# Frozen 15-minute CGM estimates

[The plan](SENSOR_TREND_PLAN.md) was committed at
[942a78b4](https://github.com/yj-yu/human-worldmodel/commit/942a78b48947eff0640931907a6cf55c7ec91a3d).
This checkpoint contains the training, interval calibration, evaluation
and decision code. No HUPA or Stanford outcomes were scored for the new
experiment before this checkpoint. Keep the raw data outside the checkout.

| Site | Training people | Training issues with a target | Calibration people | Calibration issues with a target |
| --- | ---: | ---: | ---: | ---: |
| Brno | 46 | 120,266 | 12 | 29,440 |
| Shanghai T2DM | 78 | 80,975 | 20 | 19,846 |

## What is fixed

* [Parameters and multipliers](sensor_trend_fit.json) SHA-256
  `598ac34e69b475bd9a311e7d92994557c20ddf804b52633872ef9302cd5b6501`
* [Calibration aggregates](sensor_trend_calibration.json) SHA-256
  `ce414d381f3bc03716f9dd007fb7e3e30c4db743693279f112233030c03d43a3`
* The calibration sample is reserved for the radius multipliers.
  Calibration results are descriptive. A 90% pooled target gives each
  site half the weight. It does not require 90% at either site.
* The linear control's unpenalized intercept is in an AdamW group with
  zero decay. Other parameters use weight decay 0.01. The previous
  model is a reference and does not enter either network. It used some
  Brno recordings, possibly including calibration participants.
* All forecasts use the same 101 time slots. The perturbation uses half
  of the clipped latest increment in place of the adaptive term.
  The simple trend comparator halves the unscaled change before clipping
  the increment. Early sensitivity requires the target in the first 14
  days measured from the first valid time in each recording.
* During evaluation, the person-level summaries for each subset are
  paired before resampling. The displayed averages are rounded to eight
  decimal places. Point and interval decisions use the same recorded
  precision. Causal availability here refers only to timestamps on file.

## Reproduction

Use Linux x86-64, Python 3.12.14, NumPy 2.5.5 and PyTorch 2.12.1+cpu.
Workbook readers use xlrd 2.0.2, openpyxl 3.1.5 and defusedxml 0.7.1.
The CPU fitting run uses one thread. Other builds may differ at the
last digits. For inference and all transfer comparisons read the
pinned weights. Scoring does not require PyTorch. See the
[plan](SENSOR_TREND_PLAN.md) for provenance, target selection and
permissions. Set `PRIVATE` to a private directory outside this checkout.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python tools/evidence/sensor_trend_fit.py \
  "$PRIVATE/brno" "$PRIVATE/shanghai" --download --check
python tools/evidence/sensor_trend_transfer.py calibration \
  "$PRIVATE/brno" "$PRIVATE/shanghai" --check
```

If the two development archives are already available locally omit
`--download`. Use `brno/but-cgm/SHA256SUMS.txt` and the corresponding
glucose files, plus `shanghai/data.zip`. Only the two original external
archives are needed for the transfer command after the freeze.

```bash
python tools/evidence/sensor_trend_transfer.py evaluate \
  "$PRIVATE/HUPA-UCM.zip" "$PRIVATE/stanford-s1.gz"
```

The first argument is the HUPA-UCM v1 archive containing `Raw_Data`.
The second is the compressed Stanford S1 tab-separated file. The
readers verify the digests listed in [the input module](sensor_trend_data.py).
The command produces only aggregate counts, errors and uncertainty
summaries. Add `--check` to compare against a previously saved result on
the same platform. The output concerns the next stored sensor value
only. Never feed it back as a blood value, a treatment target or a
change to the simulated kidney.
