"""Independent controls for the log-rate comparison, using synthetic lines."""

from itertools import permutations
import json
from math import log, sqrt

import numpy as np
import pytest

from tools.evidence import void_pairing as a


def lines():
    pairs = [(2.5, 0.5), (1.25, 2.5), (1, 0.6), (0.8, 1.1), (0.55, 0.3), (1.45, 0.72)]
    return [np.array([[q, 270], [q * rate, 270 * volume]]) for q, (volume, rate) in enumerate(pairs, 10)]


def test_mean_min_max_are_exact_for_every_small_assignment_including_ties():
    pred = [0.7, -0.25, 0.2, 0.7, 0.1, 0.55]
    obs = [0.13, 0.24, -0.3, 0.4, -0.2, 0.33]
    values = [
        sum(abs(x - y) for x, y in zip(pred, order, strict=True)) / len(obs) for order in permutations(obs)
    ]
    bounds = a.bounds(pred, obs)
    assert bounds == pytest.approx(
        dict(
            low=min(values),
            high=max(values),
            mean=sum(values) / len(values),
            paired_minus_mean=values[0] - sum(values) / len(values),
        )
    )
    with pytest.raises(ValueError):
        a.bounds([1, 2], [0])


def test_rate_and_time_absolute_log_errors_coincide_even_when_natural_unit_ranking_changes():
    study = a.audit(lines(), [0.12, 2.5])
    for key, alpha in [("rate", 0), ("root", 0.5), ("time", 1)]:
        logs, rates, null = [], [], []
        for (q0, v0), (q, v) in lines():
            t = v0 / q0 * (v / v0) ** (1 - alpha)
            logs.append(abs(log(t / (v / q))))
            rates.append(abs(v / t - q))
            null.append(log(q / q0) ** 2)
        row = study["rules"][key]
        assert row["log_mae"] == pytest.approx(np.mean(logs))
        assert row["mae_ml_s"] == pytest.approx(np.mean(rates))
        assert row["log_r2_vs_rate"] == pytest.approx(1 - np.sum(np.square(logs)) / sum(null))
        assert row["pairing"]["paired_minus_mean"] == pytest.approx(np.mean(logs) - row["pairing"]["mean"])


def test_third_points_do_not_matter_and_held_out_line_cannot_fit_itself():
    clean = lines()
    altered = [np.vstack((line, [100, 3])) for line in clean]
    assert a.audit(clean, [0.2, 3]) == a.audit(altered, [0.2, 3])
    x, y, *_ = a.log_changes(np.stack(clean))
    reference = a.leave_out(x, y)
    for k in range(len(x)):
        holds = np.arange(len(x)) != k
        slope = np.linalg.lstsq(x[holds, None], y[holds], rcond=None)[0][0]
        assert reference[k] == pytest.approx(slope)
        assert a.leave_out(x + 10 * ~holds, y - 90 * ~holds)[k] == reference[k]


def test_perfect_root_unknown_slope_and_shift_guard():
    data = [np.array([[q, 100], [q * sqrt(q / 10), 10 * q]]) for q in range(7, 14)]
    result = a.audit(data, [0.2, 3])
    for name in ("fit", "root"):
        assert result["rules"][name]["log_mae"] == pytest.approx(0)
        assert result["rules"][name]["log_r2_vs_rate"] == pytest.approx(1)
    assert result["sensitivity"]["leave_one"]["paired_minus_mean"][1] < 0
    flat = a.audit([np.ones((2, 2))] * 5, [1, 1])
    assert flat["rules"]["fit"]["exponents"] == [0, 0]
    assert flat["rules"]["fit"]["log_r2_vs_rate"] is None
    assert flat["sensitivity"]["invalid_shifts"] == 81 - 2**4
    with pytest.raises(ValueError):
        a.audit(data[:3], [0.1, 2])
    with pytest.raises(ValueError):
        a.audit(data, [0.1, 0])


def test_article_uses_summaries_only_and_distinguishes_pairing_from_a_beaten_baseline():
    out = json.loads(a.OUT.read_text())
    for key, n in (("female", 19), ("male", 6)):
        panel = out[key]
        assert panel["lines"] == n
        assert set(panel) == {"lines", "rules", "root_minus_rate", "root_minus_time", "sensitivity"}
        terms = panel["rules"]
        assert set(terms) == {"rate", "root", "time", "fit"}
        assert "pairing" not in terms["fit"]
        for method in ("root", "time", "rate"):
            bound = terms[method]["pairing"]
            assert bound["low"] <= terms[method]["log_mae"] <= bound["high"]
        assert panel["sensitivity"]["four_roles"]["paired_minus_mean"][1] < 0
        assert panel["sensitivity"]["invalid_shifts"] == 0
    assert out["female"]["root_minus_rate"] > 0 > out["male"]["root_minus_rate"]
    assert out["female"]["root_minus_time"] < 0 < out["male"]["root_minus_time"]


def test_bilingual_draft_links_distinct_endpoints_and_all_three_stages():
    from tools.evidence import void_paper as draft

    data = draft.load()
    doc = draft.PAPER.read_text(encoding="utf-8")
    assert draft.render() == doc and "default-src 'none'" in doc
    assert "<script" not in doc and "noindex" in doc
    assert 'href="void.html"' in draft.PAPER.with_name("index.html").read_text(encoding="utf-8")
    for lang in ("ko", "en"):
        section = doc.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert section.count("<section>") == 4 and section.count("<table>") == 2
        assert section.count('role="img"') == 2
        for name in ("void", "response"):
            assert f"../#world/{name}" in section
        assert "10.3390/jcm13102857" in section and "CC BY 4.0" in section
        for name in ("CURVE", "REPEAT", "RATE_PAIRING"):
            assert f"VOID_{name}_PROTOCOL.md" in section
        for key in ("root", "constant", "cosine", "linear"):
            assert draft.num(data[0]["held_out"]["timing_mae_s"][key]) + " s" in section
        for panel in ("female", "male"):
            for value in data[1][panel]["all"]["mae_s"].values():
                assert draft.num(value) in section
            for key in ("root", "rate", "fit"):
                assert draft.num(data[2][panel]["rules"][key]["log_mae"], 3) in section
