"""The printed and interactive articles must agree with the audited runs."""

import re
from urllib.parse import urlsplit

import pytest

from tools.evidence import bed_render_paper as turn
from tools.evidence import daytime_paper as meal
from tools.evidence import night_pulse_paper as pulse
from tools.evidence import paired_paper as p


def editions(module):
    for language in ("ko", "en"):
        yield (
            module.PAPER.read_text()
            .split(f'<article lang="{language}">')[1]
            .split("</article>")[0]
        )


@pytest.mark.parametrize(
    ("module", "first"),
    [(turn, "bed_results"), (pulse, "night_pulse_bias"), (meal, "daytime_results")],
)
def test_editions_are_reproducible_and_self_contained(module, first, tmp_path):
    doc = module.PAPER.read_text()
    assert module.render() == doc
    (tmp_path / (first + ".json")).write_text("{}")
    with pytest.raises(ValueError, match="Review revised inputs"):
        module.load(tmp_path)
    assert "default-src 'none'" in doc and 'content="noindex"' in doc
    assert not re.search(
        r"<(script|object|embed|link|iframe|base|form)\b|\s(?:on\w+|src|srcset)=|url\(",
        doc,
        re.IGNORECASE,
    )
    ids = re.findall(' id="([^"]+)"', doc)
    assert len(ids) == len(set(ids))
    assert set(re.findall(' for="([^"]+)"', doc)) == set(
        re.findall('<input [^>]*id="([^"]+)"', doc)
    )
    for link in re.findall(' href="([^"]+)"', doc):
        if link.startswith("#"):
            assert link[1:] in ids
        elif link not in (
            "./",
            "../#world/bed",
            "../#world/night",
            "../#world/meal-time",
        ):
            url = urlsplit(link)
            assert url.scheme == "https" and url.hostname in {
                "github.com",
                "doi.org",
                "creativecommons.org",
                "opendatacommons.org",
            }
    for edition in editions(module):
        pages = 8 if module is meal else 7
        assert edition.count("<section ") == pages
        assert edition.count("<footer>") == pages
        route = "../#world/meal-time" if module is meal else "../#world/bed"
        assert module.REF in edition and route in edition
        for figure in re.findall(
            r'<figure class="chart">(.*?)</figure>', edition, re.DOTALL
        ):
            assert (
                figure.count('class="choice default"') == figure.count(" checked") == 1
            )
            assert figure.count("<input") == figure.count('<div class="choice')
    assert "동료 심사 전" in doc and "No peer review or submission" in doc


def test_rendered_motion_and_independent_bounds_are_in_both_languages():
    data = turn.load()
    for body in editions(turn):
        lines = re.findall(r'<path class="[ab]" [^>]*d="M([^"]+)"', body)
        assert [len(x.split("L")) for x in lines] == [101, 101, 101, 101, 81]
        for duration in ("typical", "known"):
            rows = data["bed_render"][duration]["input_minus_others"]
            for key in (
                "direct",
                "revised",
                "separate",
                "pooled",
                "reverse",
                "linear",
                "jerk",
            ):
                assert p.number(1000 * rows[key]["both"]) in body
            for bounds in data["check"][duration].values():
                assert f"{bounds['below_ms']}–{bounds['above_ms']}" in body
                assert bounds["below_upper_ms"] < 0 < bounds["above_lower_ms"]


def test_both_monitors_all_forecasts_and_reference_errors():
    data = pulse.load()
    for body in editions(pulse):
        assert "../#world/night" in body
        for name, source in [
            ("wrist", data["results"]),
            ("ecg", data["external"]["first"]),
        ]:
            for metric in ("mae", "centered"):
                for score in source["forecast"][metric]["bpm"].values():
                    assert pulse.n(score) in body
            display = source["display"]["mae"]["differences"]["stage_minus_binary"]
            assert pulse.interval(display) in body
            sample = data["bias"][name]
            assert pulse.n(sample["threshold"][0]) in body
            for b in range(-3, 4):
                assert pulse.n(sample["sensitivity"][str(b)], True) in body
        assert "2,048" in body


def test_meal_timing_tables_cover_both_clocks_outcomes_and_external_pairs():
    early, later, case = meal.load().values()
    for body in editions(meal):
        assert "../#world/meal-time" in body
        curves = re.findall(r'<path class="[ab]" d="M([^"]+)"', body)
        assert [len(line.split("L")) for line in curves] == [121] * 4
        assert body.count('<figure class="chart">') == 3
        for model in ("null", "shipped", "action", "release", "constant", "both"):
            for column in early["scores"][model].values():
                assert meal.n(column["mae"]) in body
        for pair in later["primary"]:
            assert meal.n(pair["observed"], True) in body
            for key in ("shipped", "both"):
                assert meal.n(pair["predicted"][key], True) in body
        for row in case["shape"]["late"]:
            assert p.number(row["grid_lower_bound"], 4) in body
            assert meal.n(row["max_input_tail"] * 100) + "%" in body
            assert meal.n(row["need_input_tail"] * 100) + "%" in body
        for row in early["illustrations"]:
            for sample in row["runs"]:
                assert all(meal.n(sample[k]) in body for k in ("peak", "mgDl", "mg"))


def test_register_each_study_exactly_once():
    index = (p.ARTICLES / "index.html").read_text()
    items = re.findall('<a class="study" href="([^"]+)"', index)
    assert len(items) == len(set(items))
    assert set(items) == {
        doc.name for doc in p.ARTICLES.glob("*.html") if doc.name != "index.html"
    }
    assert f"{len(items)}편" in index
