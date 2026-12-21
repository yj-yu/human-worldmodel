"""The late request, scale changes and scoring group never exchange data."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from tools.evidence import pulse_width_assets as a
from tools.evidence import pulse_width_figure as figure


def test_experiments_have_only_applicable_aggregate_statistics():
    assert a.ASSET.read_text() == a.render()
    assert figure.FILE.read_text() == figure.render()
    stats = a.stored()
    table = json.loads(a.REPORT.read_bytes())
    for site, policies in stats["sites"].items():
        for policy, groups in policies.items():
            assert set(groups) == (set(a.GROUPS) if site == "brno" else {"all"})
            for k, values in groups.items():
                assert values["people"] >= 10
                ref = table["sites"][site][policy]["groups"][k]
                assert values["bins"] == ref["bins"]
                for method, score in values["scale"].items():
                    assert score == [ref["methods"][method][m][0][1] for m in a.METRICS]
                for method, measures in values["extra"].items():
                    assert method in ("extra_pair", "extra_pulse")
                    for metric, score in measures.items():
                        assert score == ref["methods"][method][metric]


def test_late_readings_and_fitted_scale_in_browser_match_numpy():
    if not shutil.which("node"):
        pytest.skip("Node required")
    rows = json.loads(
        subprocess.check_output(
            ["node", str(Path(__file__).with_name("world_condition.cjs")), "--extra"],
            timeout=40,
        )
    )
    assert len(rows) == 4
    np = pytest.importorskip("numpy")
    from tools.evidence import pulse_width_fit as compute
    from tools.evidence import pulse_width_model as m

    stats = json.loads(a.FITS.read_bytes())
    data = json.loads((a.HERE / "condition_fits.json").read_bytes())
    for row in rows:
        name = row["policy"]
        curve = data["fits"][name]
        law = m.m.Curve(np.array(curve["mean"]), np.array(curve["cov"]))
        first, early, extra = [
            np.array([row[k]], float) for k in ("first", "early", "extra")
        ]
        old = compute.predict(law, first, early)
        more = compute.late(law, first, early, extra)
        np.testing.assert_allclose(
            np.array(row["center"])[[11, 23]], more.center[0], atol=5e-8, rtol=0
        )
        np.testing.assert_allclose(
            np.array(row["low"])[[11, 23]],
            (more.center - more.half)[0],
            atol=5e-8,
            rtol=0,
        )
        prefix = np.array([[row["history"], *row["early"]]])
        x = m.matrix(m.summary(prefix, first[:, 5]), np.zeros((1, 2)))
        np.testing.assert_allclose(
            row["scale"]["scaled"], x[0, 0, 4:8], atol=1e-9, rtol=0
        )
        for key in ("constant", "pulse"):
            weights = np.asarray(stats["fits"][name]["weights"][key])
            h = m.width(weights, x, m.columns(name)[key], old.half)
            np.testing.assert_allclose(
                row["scale"][key]["width"], 2 * h[0, 0, 1], atol=5e-8, rtol=0
            )
