"""Synthetic fixtures only. The clinical workbooks stay outside this project."""

import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pytest

from tools.evidence import cohort_addenda as study
from tools.evidence import cohort_addenda_fit as fit
from tools.evidence import cohort_addenda_metrics as metrics
from tools.evidence import cohort_addenda_source as src


def fake():
    # Synthetic groups match only the five public margins used for coding.
    n = 96
    c = {i: np.zeros(n) for i in src.BASE}
    c[0][:47] = 1
    c[409] = 2 - c[0]
    c[384][:] = 1
    c[384][28:47] = 2
    c[384][-19:] = 2
    c[2][:] = 59
    c[411][:] = np.where(c[0], 7.8, 7.9)
    c[301][:] = np.where(c[0], 165, 169)
    c[27][:] = 1.65
    c[123][:] = 28.0
    c[662][:] = 1000 * 1.65**2 * 28
    for i, j in ((2, 432), (123, 441), (301, 395), (384, 385), (411, 413)):
        c[j] = c[i].copy()
    return c


def random_trial(seed):
    rng = np.random.default_rng(seed)
    x = src._profiles(fake())
    x["age"] = rng.integers(40, 71, 96)
    x["a1c"] = rng.uniform(6.8, 9.4, 96)
    x["fpg"] = rng.uniform(110, 230, 96)
    x["kg"] = rng.uniform(60, 105, 96)
    x["bmi"] = x["kg"] / 1.65**2
    x["duration"] = rng.uniform(0.5, 15, 96)
    return x


def fitted():
    q = random_trial(8)
    return {
        "fits": {
            k: fit._learn(q, k, q[k] + 0.2 * q["age"] - 0.1 * q["a1c"])
            for k in fit.LABELS
        }
    }


def test_pin_and_external_upload_boundary(tmp_path):
    with pytest.raises(ValueError, match="outside"):
        src.verified(Path(__file__))
    f = tmp_path / "malformed.xlsx"
    with ZipFile(f, "w") as z:
        z.writestr("data.xlsx", b"x" * src.SIZE)
    with pytest.raises(ValueError, match="release"):
        src.verified(f)
    assert [src._letter(i) for i in (0, 25, 26, 51, 701, 702)] == [
        "A",
        "Z",
        "AA",
        "AZ",
        "ZZ",
        "AAA",
    ]
    assert np.isnan(src._numeric("."))
    assert src._numeric("2.345e+1") == 23.45
    for invalid in ("=3+4", "1e500", "NA", "not a number"):
        with pytest.raises(ValueError):
            src._numeric(invalid)
    assert {242, 302, 394, 410, 414}.isdisjoint(src.BASE)


def test_baseline_refuses_wrong_units_codes_or_unmatched_repeat():
    x = src._profiles(fake())
    assert (x["active"].sum(), x["female"].sum()) == (47, 38)
    assert x["kg"].mean() == pytest.approx(28 * 1.65**2)
    for j in [662, 27, 2, 384, 409, 411, 395]:
        c = fake()
        c[j][3] += 100
        with pytest.raises(ValueError):
            src._profiles(c)
    c = fake()
    c[0] = 1 - c[0]
    c[409] = 2 - c[0]
    with pytest.raises(ValueError, match="assignment"):
        src._profiles(c)


def test_ignore_other_sheet_values_and_treat_error_cells_as_missing(
    tmp_path, monkeypatch
):
    path = tmp_path / "fixture.xlsx"
    sheet = f'<worksheet xmlns="{src.NS[1:-1]}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>rdzgrou</t></is></c></row>'
    sheet += '<row r="2"><c r="A2"><v>1</v></c><c r="B2"><f>BAD</f></c></row>'
    sheet += '<row r="3"><c r="A3" t="e"><v>998</v></c></row></sheetData></worksheet>'
    with ZipFile(path, "w") as z:
        z.writestr("xl/worksheets/sheet1.xml", sheet)
    monkeypatch.setattr(src, "verified", lambda p: p.read_bytes())
    monkeypatch.setattr(src, "N", 2)
    y = src._columns(path, {0: "rdzgrou"})
    assert y[0][0] == 1 and np.isnan(y[0][1])
    with pytest.raises(ValueError, match="header"):
        src._columns(path, {0: "different"})


def test_only_within_arm_associations_transfer():
    q = random_trial(56)
    a = q["active"]
    y = 0.43 * q["a1c"] + 0.003 * q["fpg"]
    original = fit._learn(q, "a1c", y)
    plus = fit._learn(q, "a1c", y + 14 * a - 7)
    assert plus == original
    q["fpg"][0] = np.nan
    q["duration"][-1] = np.nan
    v = fit.complete(q)
    assert v[0, 1] == pytest.approx(np.nanmean(q["fpg"][a]))
    assert v[-1, 4] == pytest.approx(np.nanmean(q["duration"][~a]))
    q["fpg"][a] = np.nan
    with pytest.raises(ValueError):
        fit.complete(q)


def test_treatment_means_held_fixed_and_label_inert():
    q = random_trial(12)
    m = q["active"]
    coeff = fitted()
    f = study.predict(q, coeff)
    assert not np.isfinite(f.increments["a1c"]["kinetics"][~m]).any()
    for k, models in f.increments.items():
        for name in ("baseline", "labs", "profile"):
            for arm in (m, ~m):
                assert models[name][arm].mean() == pytest.approx(
                    models["common"][arm].mean()
                )
    h = f.increments["a1c"]
    assert h["fixed_weight"][m].mean() == pytest.approx(h["kinetics"][m].mean())
    assert np.all(h["common"][~m] == -0.4)
    assert np.all(f.increments["fpg"]["common"][~m] == -25)
    alt = study.predict(
        {**q, "ethnicity": np.arange(96), "country": "unknown", "post": np.full(96, 8)},
        coeff,
    )
    for k, models in f.increments.items():
        for name, v in models.items():
            np.testing.assert_array_equal(v, alt.increments[k][name])


def test_identical_increment_paired_scores_threshold_and_missing():
    q = random_trial(85)
    q["fpg"][0] = np.nan
    f = study.predict(q, fitted())
    y = {k: q[k] + v["common"] for k, v in f.increments.items()}
    y["a1c"][:2] = np.nan
    y["a1c"][2] = 7.0
    saved = y["a1c"].copy()
    res = metrics.score(q, f, y)
    d = res["a1c"]["dapagliflozin"]
    assert d["n"] == 45 and d["missing_final"] == 2
    assert res["fpg"]["dapagliflozin"]["n"] == 46
    assert d["threshold"]["integrated"]["observed"] == pytest.approx(
        (saved[2:47] < 7.0).mean(), abs=1.0e-7
    )
    assert d["mae_differences"]["kinetics-common"]["difference"] > 0
    assert d["models"]["common"]["rho_change"] is None
    assert d["models"]["profile"]["rmse"] ** 2 == pytest.approx(
        sum(d["models"]["profile"]["mse_parts"].values()), abs=3.0e-7
    )
    assert res["fpg"]["glibenclamide"]["models"]["common"]["mae"] == 0
    assert res["fpg"]["arm_difference"]["observed"] == pytest.approx(-34.409796 + 25)
    np.testing.assert_array_equal(y["a1c"], saved)


def test_tied_ranks_fixed_bootstrap_and_small_cells():
    assert metrics.rho(
        np.array([1.0, 1.0, 2]), np.array([2.0, 2.0, 1.0])
    ) == pytest.approx(-1)
    assert metrics.interval(np.ones(25)) == {"difference": 1.0, "low": 1.0, "high": 1.0}
    z = np.arange(30.0)
    assert metrics._gap(z < 14, z, {"a": z}) is None
    assert metrics._gap(z < 15, z, {"a": z})["change_gap"] == -15
    with pytest.raises(ValueError):
        metrics.interval(z[:14])


def test_public_lock_preserves_code_training_and_baseline_predictions():
    data = json.loads(study.LOCK.read_bytes())
    assert study.hashes() == data["sha256"]
    assert data["source_sha256"] == src.SHA and data["license"] == "CC BY-NC 4.0"
    assert data["training"]["fits"]["a1c"]["n"] == 151
    d = data["predictions"]["dapagliflozin"]
    assert (d["n"], d["female"]) == (47, 19)
    assert d["increments"]["a1c"]["common"] == {"mean": -0.3996576, "sd": 0.0}
    assert d["increments"]["a1c"]["kinetics"]["sd"] == 0.1103558
    with pytest.raises(ValueError, match="Frozen"):
        study.check({**data, "version": -1})
