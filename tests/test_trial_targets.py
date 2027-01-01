"""Synthetic threshold reports, screening and command-line contracts."""

import json

import pytest

from human_worldmodel import cli
from human_worldmodel.trials import report


def test_preserve_sample_denominators_and_marginals_across_splits():
    base = report.cohort(n=500, preset="NCT01734785")
    assert "rates" not in base
    enriched = report.cohort(n=500, preset="NCT01734785", target=6.8, drift=0.15)
    rates = enriched.pop("rates")
    assert enriched == base
    assert rates["comparison"] == "<" and rates["unit"] == "fraction"
    a = rates["paired"]
    assert a["n"] == base["paired"]["n"] == 154
    for rows in rates["strata"].values():
        assert sum(r["n"] for r in rows.values()) == a["n"]
        for key in ("control", "linked", "gap"):
            assert sum(v["n"] * v.get(key, 0) for v in rows.values()) == pytest.approx(
                a["n"] * a[key]
            )
    assert a["only_active"]["min"] == pytest.approx(a["gap"])
    assert a["only_control"]["min"] == 0


def test_zero_week_uses_observed_baseline_and_no_background():
    x = report.cohort(target=7, sd=1, drift=1, weeks=0, arms=3)
    z = x["rates"]
    assert z["sd_pp"] == z["drift_pp"] == 0
    a = z["paired"]
    assert a["control"] == a["linked"] == a["mean"] == a["independent"]
    assert a["only_active"]["max"] == a["only_control"]["max"] == a["gap"] == 0
    assert x["parallel"] == report.cohort(weeks=0, arms=3, sd=1)["parallel"]


def test_empty_profile_set_never_becomes_zero_response_rate():
    x = report.cohort(n=1, low=70, high=70, target=7, filters={"age": (20, 30)})
    assert x["rates"]["paired"] == {"n": 0}
    assert "No rates estimated" in report.describe(x)
    assert "NaN" not in json.dumps(x, allow_nan=False)


@pytest.mark.parametrize(
    "patch",
    [
        {"target": 5.9},
        {"target": 9.1},
        {"target": True},
        {"target": 7, "drift": -1.1},
        {"target": 7, "sd": 0.02},
        {"target": 7, "sd": float("nan")},
        {"drift": 0.1},
        {"drift": False},
        {"target": 7, "scheme": "age-sex"},
    ],
)
def test_invalid_or_inactive_options_rejected(patch):
    with pytest.raises(ValueError):
        report.cohort(**patch)


def test_offline_cli_shows_assumptions_and_rates(capsys):
    with pytest.raises(SystemExit) as code:
        cli.main(["cohort", "--help"])
    assert code.value.code == 0
    helptext = capsys.readouterr().out
    assert "(6–9%)" in helptext and "--screen-a1c" in helptext
    assert cli.main(["cohort", "--target", "7"]) == 0
    text = capsys.readouterr().out
    assert (
        "32.93%" in text and "53.82%" in text and "20.89" in text and "31.92%" in text
    )
    assert (
        cli.main(["cohort", "--target", "7", "--drift", "-.3", "--sd", "0", "--json"])
        == 0
    )
    x = json.loads(capsys.readouterr().out)["rates"]
    assert x["drift_pp"] == -0.3 and x["sd_pp"] == 0
    assert x["paired"]["only_active"]["min"] == x["paired"]["only_active"]["max"]
