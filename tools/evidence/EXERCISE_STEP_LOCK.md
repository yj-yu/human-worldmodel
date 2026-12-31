# Five signals, one planned effort

The [study plan](https://github.com/yj-yu/human-worldmodel/commit/4c73ee5734fc5fccfd0ee3c49efe20fe3b6d6d38) predates the new bins and fits. This checkpoint fixes the [reader](exercise_step_data.py), [features, update and lagged baseline](exercise_step_model.py), [fitting rule](exercise_step_fit.py), [held-out evaluation](exercise_step_score.py) and [transfer rules](exercise_step_transfer.py) before looking at the held-out forecast scores.

### Fitted features

Each prediction consumes exactly four consecutive half-minute means. Only the action models can see the upcoming workload. Even at the third and fourth update they cannot access a new observation. Units, order, timing and the comparator's step integrals are in [the plan](EXERCISE_STEP_PLAN.md).

Of the 54 initial [Brno tests](https://doi.org/10.13026/hv8f-3w60), 46 supplied examples. We read 33,840 breath rows, retained 1,157 half-minute bins and obtained 973 training transitions. There are 178 eligible one-minute forecasts at load changes, 172 two-minute forecasts there and 46 constant-load two-minute checks. At the five-second offset 982 transitions are available. No other data enter parameter estimation. The full-data fit never supplies the Brno test forecasts.

The [frozen JSON](exercise_step_fit.json) includes slopes and intercepts for the linear fits and the two neural networks. Its SHA-256 digest is `8e13ba1f571f21adf53e664cbb65ad69a54eef6e1b4ac8c8837fcb851bd61637`. Two independent CPU runs were byte-identical. The model fits 30-second averages. The coefficients alone cannot determine how one heart beats or how a lung moves within such an interval.

### Reproduction

Use a private location outside the checkout. CPU reference environment on Linux with Python 3.12, NumPy 2.5.5, PyTorch 2.12.1+cpu and openpyxl 3.1.5. The latter library is needed only for reading the treadmill release. Small floating-point differences are possible on other systems.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
umask 077
work=$(mktemp -d)
python tools/evidence/exercise_step_fit.py "$work" --download --check
```

Only the [BUT CGM 1.0.0](https://physionet.org/content/but-cgm/1.0.0/) test tables, manifest and attribution files are needed for fitting. Credit to Šaclová and colleagues, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected respiratory and heart measurements, aligned them to the nominal workload and fitted the updates. See [all sources](EXERCISE_STEP_PLAN.md#sources) for the planned analyses.
