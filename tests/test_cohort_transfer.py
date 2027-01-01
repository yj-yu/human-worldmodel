"""Separate baseline-only population generation from destination scoring."""

from __future__ import annotations

import math
from hashlib import sha256

import numpy as np
import pytest

from human_worldmodel.trials import followup, response, transfer, transport
from tools.evidence import cohort_transfer as run
from tools.evidence import cohort_transfer_people as people
from tools.evidence import cohort_transfer_source as src


def test_summary_quantiles_allocate_mass_on_each_left_closed_bin():
    grid = np.arange(1, 15)
    cuts = [2, 6, 9]
    a = transport.quartiles(grid, cuts)
    b = transport.quartiles(grid, cuts, uniform=True)
    for law in a, b:
        p = np.diff(np.r_[0.0, law.cdf])
        np.testing.assert_allclose(
            np.bincount(np.searchsorted(cuts, grid, side="right"), p), 0.25
        )
    assert b.cdf[1] - b.cdf[0] == 0.25 / 4
    assert a.cdf[1] < b.cdf[1]
    assert not a.grid.flags.writeable
    grid[-1] = 88
    assert a.grid[-1] == 14
    for bad in ([0, 2, 3], [4, 4, 7], [1.1, 1.8, 6], [2, 4, math.inf], [2, 4]):
        with pytest.raises(ValueError):
            transport.quartiles(grid, bad)
    with pytest.raises(ValueError):
        transport.quartiles([1, 3, 3, 8], cuts)
    with pytest.raises(ValueError):
        transport.quartiles(grid, cuts, uniform=1)


def test_baseline_has_only_requested_headings_and_calibration_is_independent(tmp_path):
    data = src.read()
    assert tuple(data) == ("sources", "calibration", "arms")
    assert {v["doi"] for v in data["sources"].values()} == {
        v[2] for v in src.XML.values()
    }
    assert [v["n"] for v in data["arms"].values()] == [1719, 207, 136, 32, 33]
    assert data["calibration"]["registry"] == "NCT01719003"
    assert data["calibration"]["a1c"]["vs_empa"]["estimate"] == -0.63
    assert data["calibration"]["fpg"]["vs_empa"]["estimate"] == -12.6
    fail = tmp_path / "13617391.xml"
    fail.write_text("changed")
    with pytest.raises(ValueError, match="version"):
        src.baseline(tmp_path, "fdc")
    assert (
        sha256(run.FILE.read_bytes()).hexdigest()
        == "89f0bfbbe2d54c34aa86caa7e459e3c907a8c65fc0b6cc54b85dd55de810b120"
    )


@pytest.mark.parametrize("key", src.KEYS)
def test_margins_before_outcomes_and_regeneration_of_main_predictions(key):
    data = src.read()
    b = data["arms"][key]
    q, bal, check = people.population(key, b)
    ref = run.read()["arms"][key]
    w = bal.weights
    assert check["max_error"] < 1e-7
    assert 10000 < check["ess"] <= len(w)
    assert check["ess"] == pytest.approx(ref["balance"]["ess"])
    assert w @ q["female"] == pytest.approx(b["female"] / b["n"])
    for k, (mu, sd) in b["moments"].items():
        assert w @ q[k] == pytest.approx(mu)
        assert np.sqrt(w @ ((q[k] - mu) ** 2) * b["n"] / (b["n"] - 1)) == pytest.approx(
            sd
        )
    if key == "fdc":
        assert check["equalities"] == 22
        for k, c in b["quartiles"].items():
            v = q["fpg"] / response.MM if k == "fpg_mmol" else q[k]
            np.testing.assert_allclose([w @ (v < x) for x in c], [0.25, 0.5, 0.75])
        assert w @ (q["bmi"] < 24) == pytest.approx(457 / 1702)
    pred = run.predictions(key, q, data)
    cut = run.PRIMARY.get(key, 7.0)
    main = ref["main"]["all"]
    assert main["measures"] == pytest.approx(
        {k: w @ v for k, v in pred.summary().items()}, abs=2e-8
    )
    assert main["rates"][str(cut)] == pytest.approx(
        {k: w @ v for k, v in pred.rates(cut).items()}, abs=2e-8
    )
    for rows in ref["main"]["cells"].values():
        assert sum(v["share"] for v in rows.values()) == pytest.approx(1.0)
        for model in transfer.MODELS:
            avg = sum(v["share"] * v["rates"][str(cut)][model] for v in rows.values())
            assert avg == pytest.approx(main["rates"][str(cut)][model])
    assert np.all(q["duration"] <= q["age"] - 20)
    assert np.allclose(q["weight"], q["bmi"] * (q["height"] / 100) ** 2)


@pytest.mark.parametrize("active", [True, False])
@pytest.mark.parametrize("reduced", [True, False])
def test_transfer_center_agrees_with_archived_scalar_followup(active, reduced):
    person = response.profile(age=64, a1c=8.4, fpg=166.0, female=True)
    ref = followup.predict(
        person, active=active, biguanide=True, su=True, sensitivity=reduced
    )
    b = transfer.Branch(
        1, "metformin+su", prior_metformin=True, prior_su=True, active=active
    )
    fit = run.noise.read()["sensitivity" if reduced else "all"]["fit"]
    forecasts = [
        transfer.project(person, (b,), mg, 24, fit, reduced=reduced) for mg in (10, 25)
    ]
    for name, value in (
        ("simulated", ref["simulated"]),
        ("adjusted", ref["learned"]["offset"]),
    ):
        avg = sum(x.summary()[name][0] for x in forecasts) * 0.5
        assert avg + 8.4 == pytest.approx(value, abs=1e-12)
    assert forecasts[0].parts[0].leverage[0] == ref["learned"]["unusual"]
    assert forecasts[0].parts[0].auc[0] > 0
    if not active:
        assert forecasts[0].parts[0].simulated[0] == 0


def test_unknown_overlap_and_zero_increment_do_not_erase_exposure():
    data = src.read()
    for label, share in (
        ("reference", 0.5 * 0.171),
        ("min_overlap", 0),
        ("max_overlap", 0.171),
    ):
        rows = run.branches("fdc", data, label)
        assert sum(x.share for x in rows) == pytest.approx(1.0)
        assert sum(x.share for x in rows if x.prior_metformin) == pytest.approx(0.5)
        assert sum(x.share for x in rows if not x.active) == pytest.approx(0.171)
        assert sum(
            x.share for x in rows if not x.active and x.prior_metformin
        ) == pytest.approx(share)
    q = response.profile()
    for week, delta in ((12, -0.315), (24, -0.63), (26, -0.63)):
        a = run.predictions("fdc", q, data, week=week).summary()
        b = run.predictions("fdc", q, data, mode="no_shift", week=week).summary()
        assert a["auc"] == pytest.approx(b["auc"])
        for k in transfer.MODELS:
            assert (a[k] - b[k])[0] == pytest.approx(0.5 * delta)
    with pytest.raises(ValueError):
        run.branches("fdc", data, "bad")


def test_cdf_and_quantile_of_mixture_use_weights_and_respect_fallback():
    data = src.read()
    q = response.profile(age=63, bmi=31, fpg=201.0)
    alt = response.profile(age=76, a1c=7.0, female=True)
    sample = {k: np.concatenate([q[k], alt[k]]) for k in q}
    pred = run.predictions("fdc", sample, data)
    assert pred.support.tolist() == [True, False]
    y = pred.rates(7)
    assert max(z[1] for z in y.values()) - min(z[1] for z in y.values()) < 1e-12
    w = np.array([0.7, 0.3])

    def cdf(limit, change):
        result = 0.0
        for b in pred.parts:
            for j, v in enumerate(w):
                mu = b.adjusted[j] + (0 if change else pred.baseline[j])
                sd = pred.fit["adjusted_sd"] if j == 0 else 0.6
                result += (
                    0.5 * b.share * v * math.erfc((mu - limit) / (math.sqrt(2.0) * sd))
                )
        return result

    assert w @ y["wide"] == pytest.approx(cdf(7, False), abs=8e-8)
    for change in (False, True):
        v = pred.quantile("wide", w, 0.25, change=change)
        assert cdf(v, change) == pytest.approx(0.25, abs=8e-8)
    with pytest.raises(ValueError):
        pred.quantile("adjusted", [1, 1], 0.5)
    with pytest.raises(ValueError):
        pred.quantile("adjusted", w, 1.0)
    with pytest.raises(ValueError):
        pred.quantile("not-a-model", w, 0.5)
    with pytest.raises(ValueError):
        transfer.project(q, [transfer.Branch(0.9)], 10, 24, pred.fit)
    with pytest.raises(ValueError):
        transfer.Branch(0.5, active=1)
    with pytest.raises(ValueError):
        transfer.Branch(0.5, shift_a1c=float("nan"))
    with pytest.raises(ValueError):
        run.predictions("fdc", q, data, measured=1)


def test_matched_and_separate_amounts_use_different_distributions():
    d = run.read()
    a = d["arms"]
    joint = run.standardized(a)
    assert joint["difference"] == pytest.approx(
        d["standardized"]["difference"], abs=1e-8
    )
    for k in transfer.MODELS:
        assert joint["difference"][k] == pytest.approx(-0.0953316434, abs=1e-8)
    assert (
        a["jp25"]["main"]["all"]["measures"]["adjusted"]
        - a["jp10"]["main"]["all"]["measures"]["adjusted"]
        > 0.14
    )
    for key, cut in run.PRIMARY.items():
        r = a[key]["main"]["all"]["rates"][str(cut)]
        e = a[key]["sensitivity_to_weights"]["wide__adjusted"]
        for k, v in (
            ("difference", r["wide"] - r["adjusted"]),
            ("midpoint", (r["wide"] + r["adjusted"]) / 2),
        ):
            bound = e[k]
            assert (
                bound["dual_lo"] - 1e-8
                <= bound["lo"]
                < v
                < bound["hi"]
                <= bound["dual_hi"] + 1e-8
            )
            assert bound["lo"] > 0
