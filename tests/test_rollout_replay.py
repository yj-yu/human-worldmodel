"""Every local update is tied to a forecast and a received outcome."""

import json
import subprocess
from pathlib import Path

import pytest


def test_browser_time_order_and_personal_updates():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_replay.cjs"))],
        check=True,
        timeout=45,
    )


def test_aggregate_flow_and_protocol():
    folder = Path(__file__).resolve().parents[1] / "tools" / "evidence"
    results = json.loads((folder / "replay_results.json").read_text())
    assert results["minutes"] == [30, 60, 120]
    for site, people in [("brno", 56), ("duke", 15)]:
        a, b = results[site]["immediate"], results[site]["delayed"]
        assert a["counts"]["issued"] > b["counts"]["issued"]
        for condition in [a, b]:
            counts = condition["counts"]
            assert (
                counts["candidates"]
                == counts["issued"] + counts["no_last_pair"] + counts["short_history"]
            )
            assert condition["eligible_people"] == people
            means = condition["methods"]
            for metric in condition["by_horizon"].values():
                for channel in metric.values():
                    assert (
                        channel["all"]["scored"]
                        == channel["early"]["scored"] + channel["later"]["scored"]
                    )
                    assert channel["all"]["scored"] <= counts["issued"]
            for name, contrast in condition["paired"].items():
                left, right = name.split("-")
                assert contrast["joint"]["delta"] == pytest.approx(
                    means[left]["joint"] - means[right]["joint"], abs=2e-6
                )


@pytest.fixture
def experiment():
    np = pytest.importorskip("numpy")
    from tools.evidence import rollout_replay as r

    ensemble, _ = r.train.restore(json.loads(r.train.FIT.read_text()))
    series = np.column_stack(
        [100 + 30 * np.sin(np.arange(400) / 15), 80 + 20 * np.cos(np.arange(400) / 7)]
    )
    series[10:16, 0] = np.nan
    series[119:122, 1] = np.nan
    return r, np, ensemble, series


def test_arbitrary_late_targets_match_batch_refit(experiment):
    r, np, _, _ = experiment
    rng = np.random.default_rng(123)
    origins = np.arange(0, 316, 6)
    arrivals = origins + rng.integers(1, 79, size=len(origins))
    x = rng.normal(size=(len(origins), 6))
    x[:, 0] = 1
    y = rng.normal(size=len(origins))
    y[[2, 12, 41]] = np.nan
    counts, offsets, predicted = r.history_solution(origins, arrivals, x, y)
    for i, t in enumerate(origins):
        keep = (arrivals <= t) & np.isfinite(y)
        assert counts[i] == sum(keep)
        assert offsets[i] == pytest.approx(y[keep].sum() / (32 + sum(keep)))
        design = np.concatenate([x[keep], np.sqrt(32) * np.eye(6)])
        b = np.linalg.lstsq(design, np.r_[y[keep], np.zeros(6)], rcond=None)[0]
        assert predicted[i] == pytest.approx(np.clip(x[i] @ b, -1, 1))


def test_no_complete_target_filter_and_no_lookahead(experiment):
    r, np, ensemble, series = experiment
    whole = r.Session(33, 6, series)
    for delayed in [False, True]:
        one, counts = r.replay(whole, ensemble, delayed)
        # The first 24 bins have six gaps. The delay removes one more
        # reading and then delays the next origin's last bin.
        assert one.origins[0] == (42 if delayed else 30)
        assert one.learned[0].sum() == 0
        np.testing.assert_array_equal(one.values["fixed"][0], one.values["linear"][0])
        assert np.isnan(one.final[-1]).any()  # issue through record end
        truncated = r.Session(33, 6, series[:251].copy())
        early, _ = r.replay(truncated, ensemble, delayed)
        ix = one.origins <= truncated.end
        np.testing.assert_array_equal(early.origins, one.origins[ix])
        np.testing.assert_array_equal(early.learned, one.learned[ix])
        for k in r.RULES:
            np.testing.assert_allclose(
                early.values[k], one.values[k][ix], atol=1e-5, rtol=0
            )
        for j, t in enumerate(one.origins):
            for step in (1, 6, 12, 24):
                target = one.origins[:j] + step - 1 - whole.start
                target = target[target < len(series)]
                valid = target[whole.arrival(delayed)[target] <= t]
                np.testing.assert_array_equal(
                    one.learned[j, step - 1], np.isfinite(series[valid]).sum(0)
                )
        assert len(one.origins) == counts["issued"]


def test_late_bin_unavailable_during_priming(experiment):
    r, np, _, series = experiment
    record = r.Session(0, 0, series)
    origins, past, counts = r.issue(record, record.arrival(True))
    assert 30 not in origins
    at = origins.tolist().index(36)
    assert np.isfinite(past[at, -1]).all()
    assert np.isnan(past[at, -2]).all()
    assert np.isfinite(past[at, -7]).all()
    assert counts["no_last_pair"] > 0


def test_reissue_reads_only_each_body_past_and_keeps_the_selected_fit():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_issued.cjs"))],
        check=True,
        timeout=30,
    )
