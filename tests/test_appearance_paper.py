"""The researcher and the interactive study should see the same numerical results."""

import json
import re

from tools.evidence import appearance_paper as paper


def test_tracer_editions_reproduce_primary_results_and_every_model():
    html = paper.PAGE.read_text(encoding="utf-8")
    assert html == paper.render()
    data = json.loads((paper.HERE / "appearance_results.json").read_text(encoding="utf-8"))["scores"]
    parts = re.findall(r'<article lang="(.*?)">(.*?)</article>', html, re.S)
    assert [lang for lang, _ in parts] == ["ko", "en"]
    for lang, body in parts:
        assert body.count("<section>") == 6
        assert body.count('role="img"') == 14 and body.count("<figcaption>") == 4
        assert body.count("<details>") == 3
        assert body.count("<table>") == 16
        for target in (paper.PLAN, paper.POINTS, paper.REVISION, "CC BY 4.0", "../#world/appearance"):
            assert target in body
        for doi in ("10.15125/bath-00608", "10.3390/nu12010029", "10.1093/ajcn/nqz017"):
            assert "https://doi.org/" + doi in body
        for k, precision in (("rate", 4), ("glucose", 2)):
            scores = data[k]
            for scope in paper.STUDIES:
                row = scores[scope]
                for v in (row["delta"], *row["bounds"]):
                    assert paper.signed(v, precision) in body
            for m in scores["overall"]["errors"]:
                labels = paper.NAMES[m]
                name = labels[0 if lang == "ko" else 1]
                expected = "".join(
                    "<td>" + paper.num(scores[st]["errors"][m], precision) + "</td>" for st in paper.STUDIES
                )
                assert f">{name}</th>" + expected in body.replace("<strong>", "").replace("</strong>", "")
            for arm in paper.GROUPS:
                assert paper.signed(scores[arm]["delta"], precision) in body


def test_observation_plots_and_tables_keep_both_sampling_grids():
    html = paper.PAGE.read_text(encoding="utf-8")
    points = json.loads((paper.HERE / "appearance_points.json").read_text(encoding="utf-8"))["curves"]
    n = sum(len(p["rate"]["points"]) for p in points.values())
    assert n == 36
    # Three sets of 36 observed markers plus two panels with three contrast markers per edition.
    assert html.count("<circle ") == 2 * (n * 3 + 6)
    for detail in re.findall(r"<details>(.*?)</details>", html, re.S):
        assert len(re.findall('<th scope="row">', detail)) == n
        times = [int(v) for v in re.findall(r'<th scope="row">(\d+)</th>', detail)]
        assert times == [v[0] for arm in paper.GROUPS for v in points[arm]["rate"]["points"]]
    assert "default-src 'none'" in html and "noindex" in html
    assert not re.search(
        r"""<(script|object|embed|form|base|iframe|link)\b|\s(?:on\w+|src|srcset)=|@import|url\s*\(""",
        html,
        re.IGNORECASE,
    )
