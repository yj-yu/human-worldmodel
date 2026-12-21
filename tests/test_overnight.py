"""Training and time boundaries of the water policy comparison. No real visits."""

import hashlib
import json
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import overnight_check as verify
from tools.evidence import overnight_study as study

d = study.data
m = study.model


def synthetic(seed=881):
    rng = np.random.default_rng(seed)
    a = {
        name: rng.uniform(1, 5, (d.COUNT, 2, len(heading)))
        for name, (_, _, heading) in d.SHEETS.items()
    }
    pre = rng.uniform(55, 95, (d.COUNT, 2))
    post = pre - rng.uniform(0.11, 0.8, pre.shape)
    a["weight"] += 70
    a["heat"] = np.stack([pre, post, pre - post], axis=2)
    a["heat"][0, 0, 2] += 0.03
    a["water"][:, :, 0] = (
        pre
        * np.stack([np.full(len(pre), 3.0), rng.uniform(32, 52, len(pre))], axis=1)
        * 0.001
    )
    a["urine"] *= 130
    a["serum"] += 280
    return a


def test_loader_keys_columns_and_missing_data(tmp_path):
    rows = [
        ("name", "day1", "day2"),
        ("HYPO",),
        ("HP02", 0, 3),
        ("HP01", None, 2),
        ("Average", 0, 1),
        ("RE",),
        ("HP01", 1, "missing"),
        ("HP02", 3, 4),
    ]
    args = 2, ("day1", "day2"), 2
    keys, a = d.align(rows, *args)
    assert len(keys) == 2
    np.testing.assert_equal(a, [[[np.nan, 2], [1, np.nan]], [[0, 3], [3, 4]]])
    changed = rows.copy()
    changed[2], changed[3] = rows[3], rows[2]
    np.testing.assert_equal(d.align(changed, *args)[1], a)
    for bad in [
        rows[1:],
        rows[:-1],
        rows + [rows[-1]],
        rows + [("RE",)],
        rows[:-1] + [("HP09", 1, 2)],
    ]:
        with pytest.raises(ValueError):
            d.align(bad, *args)
    with pytest.raises(ValueError, match="outside"):
        d.load(__file__)
    f = tmp_path / "visits.xlsx"
    f.write_bytes(b"new version")
    with pytest.raises(ValueError, match="Unrecognized"):
        d.load(f)
    with pytest.raises(ValueError):
        verify.read(f)


def test_workbook_gate_uses_recorded_liters_and_heat_measurements():
    a = d.validate(synthetic())
    result = d.construct(a)
    assert np.allclose(result["dose"][:, 0], 3)
    assert np.all(result["x"] > 0)
    a["heat"][:, :, 2] += 50
    np.testing.assert_array_equal(d.construct(a)["h"], result["h"])
    with pytest.raises(ValueError, match="mass"):
        d.validate(a)
    for k in ["heat", "weight", "water", "urine"]:
        a = synthetic()
        a[k][0, 0, :] = np.nan
        with pytest.raises(ValueError):
            d.validate(a)
    a = synthetic()
    a["water"][:, 0, :] /= 10
    with pytest.raises(ValueError, match="units"):
        d.validate(a)


def test_observations_and_arm_reversal():
    raw = synthetic()
    q = d.construct(raw)
    assert study.exclusion(q) == 0
    # A reader for an earlier fasting sample would violate the protocol.
    for key in ("glucose", "serum", "insulin", "copeptin"):
        raw[key][:, :, 1] = 1e6
    assert all(
        np.array_equal(t, d.construct(raw)["morning"][k])
        for k, t in q["morning"].items()
    )
    alt = d.construct({k: v[:, ::-1].copy() for k, v in raw.items()})
    for key in ("x", "h", "z"):
        np.testing.assert_allclose(alt[key], -q[key])

    def forecasts(w):
        return m.validate(
            w["x"],
            d.gap(w["challenge"]["glucose"])[:, 3],
            z=w["z"],
            g0=d.gap(w["morning"]["glucose"]),
        )

    a, b = forecasts(q), forecasts(alt)
    for key in m.BRIDGE:
        np.testing.assert_allclose(a[key], -b[key], atol=1e-12)
    y = d.gap(q["morning"]["urine"])
    scaled = m.validate(1000 * q["x"], y)
    for k, v in m.validate(q["x"], y).items():
        np.testing.assert_allclose(v, scaled[k], atol=1e-10)
    # The day 4 bridge collapses to one effective slope. Today's values
    # do not enter it.
    params = m.fit_bridge(q["x"], y, q["z"], d.gap(q["morning"]["glucose"]))
    np.testing.assert_allclose(
        m.forecast(params, q["x"])["forecast"],
        q["x"] * (params["state"] @ params["raw"]),
    )
    assert m.forecast(params, [0])["forecast"].item() == 0
    assert m.apply(m.fit(np.ones(len(y)), y, q["h"]), [2], [0])[
        "intercept"
    ] == pytest.approx(y.mean())


def test_independent_readouts_and_supports():
    raw = synthetic()
    raw["glucose"][0, 0, 3] = np.nan
    raw["serum"][1, 1, 2] = np.nan
    raw["glucose"][2, 1, 5] = np.nan
    raw["urine"][3, 0, 0] = np.nan
    q = d.construct(raw)
    table = study.morning(q)
    assert table["urine"]["n"] == 16 and table["urine_change"]["n"] == 15
    plain = study.challenge(q)
    assert plain["people"] == 16 and plain["paired_samples"] == 126
    bridge = study.challenge(q, bridge=True)
    complete = study.challenge(q, bridge=True, complete=True)
    assert bridge["people"] == 15 and bridge["paired_samples"] == 118
    assert complete["people"] == 13 and complete["paired_samples"] == 104
    assert bridge["times"]["15"]["n"] == 14
    assert bridge["times"]["60"]["n"] == 15
    assert (
        bridge["times"]["15"]["demo_fit"]["state"][0]
        != bridge["times"]["60"]["demo_fit"]["state"][0]
    )
    g = d.gap(raw["glucose"][:, :, 2:])
    for i, (minute, mask, arms, extra) in enumerate(
        study.cases(q, "glucose", True, False)
    ):
        paths = m.validate(q["x"][mask], d.gap(arms), **extra)
        for j, hold in enumerate(np.flatnonzero(mask)):
            expected = verify.guesses(q["x"], q["z"], g, i + 1, hold, mask)
            for name, v in expected.items():
                assert paths[name][j] == pytest.approx(v, abs=1e-9)
        assert bridge["times"][str(minute)]["n"] == mask.sum()


def test_repeated_people_are_not_their_own_training_visits():
    x = np.array([0.9, 1.1, 0.85, 0.98, 1.21])
    y = np.array([230.0, -47, -60, -500, -95])
    weights = m.draw(len(x), samples=500, seed=7124)
    weights[0] = [5, 0, 0, 0, 0]
    weights[1] = [1, 0, 1, 3, 0]
    actual, fixed = m.resample(x, y, weights)
    expected = []
    original = []
    for w in weights:
        if np.count_nonzero(w) < 2:
            continue
        ids = np.repeat(np.arange(len(x)), w)
        contributions = []
        for i in ids:
            k = ids[ids != i]
            guess = x[i] * np.linalg.lstsq(x[k, None], y[k], rcond=None)[0].item()
            contributions.append(abs(guess - y[i]) - abs(y[k].mean() - y[i]))
        expected.append(np.mean(contributions))
        original.append(verify.paired(x, y)[ids].mean())
    np.testing.assert_allclose(actual, expected, atol=1e-10)
    np.testing.assert_allclose(fixed, original, atol=1e-10)
    for bad in [weights[:1], weights * 2, -weights, np.ones(3)]:
        with pytest.raises(ValueError):
            m.resample(x, y, bad)
    with pytest.raises(ValueError):
        m.validate(x[:2], y[:2])
    with pytest.raises(ValueError):
        m.fit(np.zeros_like(x), y)


def test_published_output_matches_frozen_plan_and_code():
    record = json.loads(study.OUTPUT.read_bytes())
    assert record["plan"] == study.PROTOCOL
    assert record["source"] == d.DOI and d.SHA256 == verify.DIGEST == record["sha256"]
    for path in [study.__file__, d.__file__, m.__file__]:
        p = Path(path)
        assert (
            record["implementation"][p.name]
            == hashlib.sha256(p.read_bytes()).hexdigest()
        )
    primary = record["primary"]
    assert primary["people"] == 16 and primary["improved_tied_worse"] == [7, 0, 9]
    assert primary["mae_shift"] == pytest.approx(30.74681, abs=1e-5)
    assert primary["refitted_interval"][0] < 0 < primary["fixed_interval"][0]
    assert record["exclusion_max_abs"] == 0
    a, b = (record["updates"][name] for name in ("paired", "complete"))
    assert (a["people"], b["people"]) == (15, 13)
    assert (
        a["vs_sealed"]["morning"]["mean_shift"]
        > 0
        > b["vs_sealed"]["morning"]["mean_shift"]
    )
    assert a["times"]["60"]["estimates"]["fasting_hydration"]["mae"] == pytest.approx(
        0.8061, abs=0.0001
    )


def test_hydration_figure_is_generated_from_the_report():
    from tools.evidence import overnight_figure

    assert overnight_figure.FILE.read_text("utf-8") == overnight_figure.render()
