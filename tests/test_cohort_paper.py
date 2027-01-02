"""The public draft is generated only from verified aggregates and a synthetic example."""

import base64
import csv
import io
from html.parser import HTMLParser
from math import isclose

import numpy as np
import pytest

from tools.evidence import cohort_effisaem_paper as contrast
from tools.evidence import cohort_effisaem_tables as eff_tables
from tools.evidence import cohort_followup_paper as followup
from tools.evidence import cohort_followup_tables as followup_tables
from tools.evidence import cohort_paper as paper
from tools.evidence import cohort_pioneer_paper as pioneer
from tools.evidence import cohort_rates_paper as rates
from tools.evidence import cohort_rates_tables as summaries
from tools.evidence import cohort_records_paper as records
from tools.evidence import cohort_records_tables as records_tables
from tools.evidence import cohort_safepak_rates as hits
from tools.evidence import cohort_transfer_paper as transfer
from tools.evidence import cohort_transfer_tables as transfer_tables


class Review(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.ids = set()
        self.rows = []
        self.languages = set()
        self.figures = 0

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        assert tag not in {
            "script",
            "object",
            "img",
            "iframe",
            "video",
            "embed",
            "form",
            "use",
            "canvas",
            "audio",
        }
        assert not any(k.startswith("on") or k == "src" for k in info)
        if key := info.get("id"):
            assert key not in self.ids
            self.ids.add(key)
        if tag == "a":
            self.links.append(info["href"])
        if tag == "span" and "lang" in info:
            self.languages.add(info["lang"])
        if tag == "table":
            self.rows.append(0)
        if tag == "tr":
            self.rows[-1] += 1
        if tag == "figure":
            self.figures += 1


def test_paper_is_live_linked_bilingual_and_self_contained():
    html = paper.render()
    assert html == paper.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in html
    seen = Review()
    seen.feed(html)
    assert seen.languages == {"ko", "en"}
    assert seen.ids == {
        "ko",
        "en",
        "population",
        "profile",
        "registry",
        "cases",
        "subgroups",
        "resampling",
        "sources",
    }
    assert seen.rows == [6, 3, 11, 8, 5, 8, 5, 4]
    assert seen.figures == 5 and html.count("<svg ") == 3
    assert (
        paper.PAGE.with_name("index.html")
        .read_text()
        .count('href="virtual-trials.html"')
        == 1
    )
    src = (paper.PAGE.parents[1] / "15-source-index.md").read_text()
    x = paper.read()
    for k in x["forecast"]["studies"]:
        assert k in src and paper.STUDY + k + "?tab=results" in seen.links
    for pmid in [*paper.PAPERS.values(), *paper.CONTEXT.values()]:
        assert (
            f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/" in seen.links
            and str(pmid) in src
        )
    for k in (
        x["forecast"]["plan"],
        x["forecast"]["fit"],
        x["score"]["lock"],
        x["glucose"]["plan"],
        x["subgroup_score"]["lock"],
    ):
        assert paper.BASE + "/commit/" + k in seen.links
    for href in seen.links:
        if href.startswith(paper.ROOT):
            assert (paper.HERE / href.removeprefix(paper.ROOT)).is_file()
        else:
            assert href.startswith(
                ("https://", "../?lang=auto#world/trial", "./index.html")
            )
    for path in (
        "",
        "/design",
        "/individual",
        "/randomized",
        "/validation",
        "/subgroups",
        "/resampling",
    ):
        assert paper.SITE + "/trial" + path in seen.links


def test_private_data_is_unnecessary_for_single_profile_and_every_reported_contrast():
    q, rows = paper.example()
    assert q["age"].tolist() == [68]
    assert rows[0]["egfr"] == pytest.approx(99.91535)
    assert rows[1]["egfr"] == 35
    assert rows[0]["cl"] > rows[1]["cl"]
    assert rows[1]["auc"] > rows[0]["auc"]
    assert rows[1]["h"] > rows[0]["h"]
    for r in rows:
        assert r["delta"][0] == 0
        assert isclose(r["delta"][-1], r["h"])
        assert np.all(np.diff(r["delta"]) <= 0)
        assert isclose(r["level"][0], r["level"][-1])
    study = paper.read()
    table = paper.registry(study)
    assert table.count("<tr>") == 19
    for k, arms in study["score"]["primary"].items():
        row = next(s for s in table.split("<tr>") if paper.trial(k) in s)
        for key, v in arms.items():
            assert paper.n(v["truth"]) in row
            assert (
                paper.n(
                    study["forecast"]["studies"][k]["arms"][key]["predicted"][
                        "matched"
                    ],
                    3,
                )
                in row
            )
            assert paper.fmt(v["errors"]["matched"]) in row
    assert all(
        s in paper.gradients(study)
        for s in ("0.000107", "−0.24 / −0.30", "+0.100 / +0.118", "0.3233")
    )
    assert all(
        s in paper.dispersion(study)
        for s in ("3,105", "613", "1,953", "8 / 17", "0 / 7")
    )
    assert all(
        s in paper.cases(study)
        for s in ("−40.18", "−56.32", "−20.05", "0.409", "0.384", "0.108")
    )
    assert all(s in paper.lead(study) for s in ("0.175", "0.103", "−0.059 / +0.014"))


def test_any_archived_result_change_requires_review(monkeypatch):
    for key in paper.DIGEST:
        with monkeypatch.context() as m:
            m.setitem(paper.DIGEST, key, "0" * 64)
            with pytest.raises(ValueError, match="changed report inputs"):
                paper.render()


def test_rate_report_has_complete_arms_forecast_provenance_and_unambiguous_tables():
    html = rates.render()
    assert html == rates.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in html
    seen = Review()
    seen.feed(html)
    assert seen.languages == {"ko", "en"}
    assert seen.ids == {
        "ko",
        "en",
        "population",
        "registry",
        "transfer",
        "gaps",
        "limit",
        "subgroups",
        "sources",
    }
    assert seen.rows == [3, 8, 6, 4, 7, 5, 3, 5, 6, 3]
    assert seen.figures == 4
    assert (
        rates.PAGE.with_name("index.html")
        .read_text()
        .count('href="trial-response.html"')
        == 1
    )
    for part in html.split("<table>")[1:]:
        header, *rows = part.split("</table>", 1)[0].split("<tr>")[1:]
        assert all(r.count("<td>") + 1 == header.count("<th ") for r in rows)
    x = rates.read()
    for study, r in x["rates"]["designs"].items():
        assert paper.STUDY + study + "?tab=results" in seen.links
        if study in rates.NAMES:
            for d in rates.DOSES:
                for level in ("7.0", "6.5"):
                    y, b = rates.rate(r, d, level)
                    assert rates.pct(y) in html and rates.pct(b) in html
                assert all(isclose(sum(q), 100) for q in rates.cut(r, d))
    for key in ("threshold", "korea"):
        assert rates.BASE + "/commit/" + x[key]["plan"] in seen.links
        assert rates.BASE + "/commit/" + x[key + "_score"]["lock"] in seen.links
    for doi in ("dom.70386", "dom.70669"):
        assert "https://doi.org/10.1111/" + doi in seen.links
    for href in seen.links:
        if href.startswith(paper.ROOT):
            assert (paper.HERE / href.removeprefix(paper.ROOT)).is_file()
        else:
            assert href.startswith(
                (
                    "https://",
                    "../?lang=auto#world/trial",
                    "./index.html",
                    "./virtual-trials.html",
                )
            )
    assert all(paper.SITE + k in seen.links for k, _, _ in rates.refs())


def test_rate_report_reproduces_failed_transfer_and_post_hoc_limit(monkeypatch):
    x = rates.read()
    assert "41.90%" in rates.lead(x) and "21.46%" in rates.lead(x)
    assert all(
        k in rates.transfer(x)
        for k in ("4.635", "4.837", "2.988", "4.511", "6.295", "8.211")
    )
    assert all(
        k in rates.detail(x) for k in ("13.51%", "28.85%", "7.361", "2.559", "2.729")
    )
    assert all(k in rates.bound(x) for k in ("32.31%", "56.11%", "34.45%", "+20.94"))
    assert all(
        k in rates.changes(x) for k in ("+0.099", "+0.122", "−0.118", "[−0.85, −0.36]")
    )
    assert "NCT03351478" in rates.history(x) and "4.006" in rates.history(x)
    for key in rates.DIGEST:
        with monkeypatch.context() as m:
            m.setitem(rates.DIGEST, key, "0" * 64)
            with pytest.raises(ValueError, match="Review the rate report"):
                rates.render()
    with pytest.raises(ValueError, match="Inconsistent cells"):
        rates.table("Unbalanced", ["Trial", "Visit"], [("Trial", ["x", "y"])])


def test_rate_tables_reproduce_direct_rounding_without_losing_study_labels():
    reports = list(summaries.reports())
    assert len(reports) == 3
    for path, report in reports:
        assert path.read_text() == report
    with pytest.raises(ValueError, match="Review table structure"):
        summaries.render("", {"Study | mg": [("a", "b")]})


def test_week12_report_ties_both_languages_to_prespecified_scores(monkeypatch):
    b, s = followup.read()
    page = followup.render()
    assert followup.PAGE.read_text() == page
    assert not any(q in page for q in ("&amp;gt;", "&amp;lt;"))
    assert "default-src 'none'" in page
    seen = Review()
    seen.feed(page)
    assert seen.figures == 4 and seen.languages == {"ko", "en"}
    assert seen.ids == {
        "ko",
        "en",
        "population",
        "primary",
        "changes",
        "gradients",
        "learning",
        "audit",
        "sources",
    }
    assert seen.rows == [6, 6, 4, 5, 6, 5, 8, 5, 4, 5, 5]
    assert (
        followup.PAGE.with_name("index.html")
        .read_text()
        .count('href="trial-followup.html"')
        == 1
    )
    assert "https://doi.org/" + b["doi"] in seen.links
    assert "https://doi.org/10.1186/s12902-022-01213-1" in seen.links
    assert paper.BASE + "/commit/" + s["precommit"] in seen.links
    assert paper.BASE + "/commit/" + followup.SCORED in seen.links
    for href in seen.links:
        if href.startswith(paper.ROOT):
            assert (paper.HERE / href.removeprefix(paper.ROOT)).is_file()
        elif href.startswith("./"):
            assert followup.PAGE.with_name(href.removeprefix("./")).is_file()
        else:
            assert href.startswith(("https://", "../?lang=auto#world/trial"))
    assert all(paper.SITE + k in seen.links for k, _, _ in followup.refs())
    assert all(
        t in followup.lead(b, s)
        for t in (
            "1.017",
            "1.029",
            "0.418",
            "0.421",
            "0.510",
            "−0.0123",
            "[−0.0536, +0.0281]",
        )
    )
    assert "[−0.0589, +0.0431]" in followup.primary(b, s)
    assert all(
        t in followup.changes(b, s)
        for t in ("−0.061", "−0.610", "36.11%", "32.47%", "28.58%")
    )
    for g in s["gradients"].values():
        assert followup.interval(g) in followup.interactions(b, s)
    assert all(
        t in followup.learning(b, s)
        for t in ("0.831", "0.816", "0.468", "0.445", "1.224")
    )
    assert all(
        t in followup.audit(b, s)
        for t in ("59 / 57", "0.510", "+0.180", "35 / 84", "30 / 84", "27 / 87")
    )
    assert set(followup.GAPS) == set(followup_tables.SUBGROUPS)
    assert set(followup.PANELS) == set(followup_tables.EXCLUSIONS) - {"all"}
    for key in followup.DIGEST:
        with monkeypatch.context() as m:
            m.setitem(followup.DIGEST, key, "0" * 64)
            with pytest.raises(ValueError, match="Review the SAFE-PAK report"):
                followup.render()


def test_week12_csv_and_markdown_use_aggregates_only():
    b, s = followup.read()
    assert len(followup_tables.reports(b, s)) == 7
    assert followup_tables.render() == followup_tables.FILE.read_text()
    records = io.StringIO()
    followup_tables.metrics(s, records)
    records.seek(0)
    items = list(csv.DictReader(records))
    assert len(items) == 116
    keys = ("excluded_if_equal", "endpoint", "week", "arm", "method")
    cells = {tuple(r[k] for k in keys): r for r in items}
    assert len(items) == len(cells)
    assert all(
        r["dataset_doi"] == b["doi"] and int(r["n"]) >= 20 and len(r) == 11
        for r in items
    )
    assert all(float(r["mae"]) <= float(r["rmse"]) + 1e-7 for r in items)
    assert (
        float(cells["none", "a1c", "24", "active", "equal"]["mae"])
        == s["primary"]["individual"]["mae"]
    )
    assert cells["all_18", "a1c", "24", "active", "visit"]["n"] == "59"
    assert cells["both", "fpg", "24", "usual", "original"]["n"] == "53"
    assert not any(
        r["week"] == "12" and r["method"] in ("visit", "update", "last") for r in items
    )


def test_target_ordering_uses_independent_visit_counts_and_strict_threshold():
    a = np.repeat([True, False], 60)
    all_people = np.ones_like(a)
    y = np.full((len(a), 2), 7.0)
    y[:24, 0] = 6.95
    y[60:83, 0] = 6.99
    w = y.copy()
    w[80, 0] = np.nan
    w[-5:, 0] = np.nan
    fake = {12: y, 24: w}
    report = hits.rates(a, all_people, fake)
    assert report == {
        12: {"active": (24, 60), "usual": (23, 60)},
        24: {"active": (24, 60), "usual": (22, 54)},
    }
    keep = all_people.copy()
    keep[:2] = False
    assert hits.rates(a, keep, fake)[12]["active"] == (22, 58)
    with pytest.raises(ValueError, match="Insufficient target"):
        hits.rates(a, a, fake)
    with pytest.raises(ValueError, match="Boolean masks"):
        hits.rates(a.astype(float), keep, fake)
    with pytest.raises(ValueError, match="Inconsistent visits"):
        hits.rates(a, keep, {12: y, 24: w[:-1]})
    _, s = followup.read()
    for week, seen in hits.BEFORE.items():
        assert (
            tuple(round(100 * k / n, 1) for k, n in seen.values())
            == hits.PUBLISHED[week]
        )
        for arm, (below, total) in hits.AFTER[week].items():
            cell = followup.visit(s, week)["cells"][arm]
            assert total == cell["n"]
            if week == 24:
                assert abs(below / total - cell["threshold"]["observed"]) <= 5e-8


def test_pioneer_draft_reproduces_arm_independent_partitions_and_diagnostics(
    monkeypatch,
):
    x = pioneer.read()
    page = pioneer.render()
    assert pioneer.PAGE.read_text() == page
    assert "default-src 'none'" in page and "&amp;lt;" not in page
    report = Review()
    report.feed(page)
    assert report.languages == {"ko", "en"}
    assert report.figures == 3
    assert report.ids == {
        "ko",
        "en",
        "population",
        "endpoints",
        "shape",
        "gradient",
        "cells",
        "sensitivity",
        "sources",
    }
    assert report.rows == [6, 4, 5, 6, 3, 3, 19, 8, 7]
    assert (
        pioneer.PAGE.with_name("index.html")
        .read_text()
        .count('href="trial-pioneer.html"')
        == 1
    )
    for href in report.links:
        if href.startswith(paper.ROOT):
            assert (paper.HERE / href.removeprefix(paper.ROOT)).is_file()
        elif href.startswith("./"):
            assert pioneer.PAGE.with_name(href.removeprefix("./")).is_file()
        else:
            assert href.startswith(("https://", "../?lang=auto#world/trial"))
    assert all(paper.SITE + k in report.links for k, _, _ in pioneer.refs())
    for commit in [pioneer.INITIAL, pioneer.SCORED]:
        assert paper.BASE + "/commit/" + commit in report.links
    assert "https://doi.org/10.1111/dom.14710" in report.links
    assert "https://doi.org/10.2337/dc19-0883" in report.links
    assert "https://creativecommons.org/licenses/by-nc/4.0/" in report.links
    assert all(
        t in pioneer.lead(x)
        for t in ("0.229", "0.203", "2.97", "11.37", "37.91%", "28.53%")
    )
    assert all(
        t in pioneer.scores(x)
        for t in (
            "158/395",
            "68/395",
            "165/382",
            "83/382",
            "−37.47",
            "38.54%",
            "42.20%",
        )
    )
    assert all(
        t in pioneer.shape(x)
        for t in ("−0.703", "0.853", "0.368", "1.043", "+1.14", "−10.52")
    )
    assert all(
        t in pioneer.age(x)
        for t in (
            "−0.877",
            "−1.444",
            "+0.3",
            "−1.257",
            "0.175",
            "0.168",
            "[+0.017, +0.093]",
        )
    )
    for family in pioneer.GROUPS:
        for cell in x["lock"]["groups"][family]:
            for key in pioneer.MODELS:
                assert pioneer.sig(cell["predicted"][key]) in pioneer.cells(x)
    assert all(
        t in pioneer.sensitivity(x)
        for t in ("−0.026", "+0.129", "10.71", "7.41", "0.155")
    )
    for key in pioneer.DIGEST:
        with monkeypatch.context() as m:
            m.setitem(pioneer.DIGEST, key, "0" * 64)
            with pytest.raises(ValueError, match="Review the PIONEER 2 report"):
                pioneer.render()


def test_effisaem_draft_includes_both_failures_and_verified_offline_tables(monkeypatch):
    x = eff_tables.read()
    page = contrast.render()
    assert contrast.PAGE.read_text() == page
    assert "default-src 'none'" in page and "&amp;lt;" not in page
    report = Review()
    report.feed(page)
    assert report.languages == {"ko", "en"}
    assert report.figures == 3 and report.rows == [15, 4, 7, 5]
    assert report.ids == {
        "ko",
        "en",
        "profile",
        "cells",
        "exposure",
        "ranges",
        "fit",
        "ceiling",
        "sources",
    }
    assert (
        contrast.PAGE.with_name("index.html")
        .read_text()
        .count('href="trial-contrast.html"')
        == 1
    )
    csvs = []
    for href in report.links:
        if href.startswith(paper.ROOT):
            assert (paper.HERE / href.removeprefix(paper.ROOT)).is_file()
        elif href.startswith("./"):
            assert contrast.PAGE.with_name(href.removeprefix("./")).is_file()
        elif href.startswith("data:text/csv;charset=utf-8;base64,"):
            csvs.append(base64.b64decode(href.split(",", 1)[1], validate=True).decode())
        else:
            assert href.startswith(("https://", "../?lang=auto#world/trial"))
    assert csvs == [eff_tables.render(kind) for kind in ("12-week", "contrasts")]
    assert all(paper.SITE + k in report.links for k, _, _ in contrast.refs())
    for commit in [eff_tables.INITIAL, eff_tables.SCORED]:
        assert paper.BASE + "/commit/" + commit in report.links
    assert "https://doi.org/" + x["baseline"]["doi"] in report.links
    assert "https://creativecommons.org/licenses/by-nc-sa/4.0/" in report.links
    assert all(
        v in contrast.lead(x)
        for v in ("+0.101", "−0.300", "−0.182", "−0.100", "0.401", "0.082")
    )
    assert all(
        v in contrast.population(x)
        for v in ("65,536", "1.236", "15,060", "1,498", "1,449")
    )
    assert all(v in contrast.cells(x) for v in ("−0.708", "1.203", "1.15"))
    assert all(
        v in contrast.mechanisms(x)
        for v in ("+0.070", "+0.032", "0.886", "0.890", "0.858")
    )
    assert all(
        v in contrast.ranges(x)
        for v in ("−0.030", "+0.231", "+0.057", "65.6%", "67.5%")
    )
    assert all(
        v in contrast.retrospective(x)
        for v in ("+65.2", "−0.707", "0.665", "+0.083", "+0.122")
    )
    assert all(
        v in contrast.ceiling(x) for v in ("1.398", "1.403", "0.1287", "1,085,280")
    )
    monkeypatch.setitem(eff_tables.DIGEST, "lock", "stale")
    with pytest.raises(ValueError, match="lock"):
        contrast.render()


def test_effisaem_csvs_roundtrip_counts_errors_and_published_precision():
    d = eff_tables.read()
    rows = list(csv.DictReader(io.StringIO(eff_tables.render())))
    assert len(rows) == len(d["outcomes"]["a1c"]) == 14
    for part in ("all", "sex", "age", "bmi", "a1c", "egfr"):
        assert sum(int(x["n_table1"]) for x in rows if x["partition"] == part) == 1340
    by_cell = {x["cell"]: x for x in rows}
    for k, r in by_cell.items():
        assert r["forecast_commit"] == eff_tables.INITIAL and r["week"] == "12"
        obs = d["outcomes"]["a1c"][k]
        assert float(r["observed_change_pp"]) == obs["change"]
        assert (
            float(r["reported_lower95_pp"])
            <= obs["change"]
            <= float(r["reported_upper95_pp"])
        )
        y = float(r["forecast_10mg_change_pp"])
        assert y == d["lock"]["main"]["groups"][k]["a1c"]
        err = float(r["prediction_minus_observed_pp"])
        assert err == pytest.approx(y - obs["change"]) and err > 0
        assert bool(r["boundary_note"]) == (k in ("mid_a1c", "high_a1c"))
    cases = list(csv.DictReader(io.StringIO(eff_tables.render("contrasts"))))
    assert len(cases) == 10
    for row in cases:
        first, second = [by_cell[row[k]] for k in ("first", "second")]
        forecast, observed, error = map(
            float, (row["forecast_gap_pp"], row["observed_gap_pp"], row["error_pp"])
        )
        assert forecast == pytest.approx(
            float(first["forecast_10mg_change_pp"])
            - float(second["forecast_10mg_change_pp"])
        )
        assert observed == pytest.approx(
            float(first["observed_change_pp"]) - float(second["observed_change_pp"])
        )
        assert error == pytest.approx(forecast - observed)
        assert abs(error) - abs(observed) == pytest.approx(
            float(row["excess_abs_error_pp"])
        )
        lo, hi = map(float, (row["scenario_low_pp"], row["scenario_high_pp"]))
        assert lo <= forecast <= hi
        if row["contrast"] == "sex":
            assert observed < lo and observed < 0 < forecast
    assert all("profile" not in row and "patient_id" not in row for row in rows + cases)


def test_replay_paper_links_verified_aggregates_and_two_offline_csvs(monkeypatch):
    d = transfer_tables.read()
    html = transfer.render()
    assert transfer.PAGE.read_text() == html
    assert "default-src 'none'" in html and "&amp;lt;" not in html
    v = Review()
    v.feed(html)
    assert v.languages == {"ko", "en"}
    assert v.figures == 3 and v.rows == [5, 5, 6, 7, 6, 8, 4]
    assert v.ids == {
        "ko",
        "en",
        "timing",
        "bound",
        "profiles",
        "rates",
        "missing",
        "strata",
        "checks",
        "sources",
    }
    index = transfer.PAGE.with_name("index.html").read_text()
    assert index.count('href="trial-transfer.html"') == 1
    for h in (transfer.KOTITLE, transfer.ENTITLE):
        assert h in index and h in html
    csvs = []
    for link in v.links:
        if link.startswith(paper.ROOT):
            assert (paper.HERE / link.removeprefix(paper.ROOT)).is_file()
        elif link.startswith("./"):
            assert transfer.PAGE.with_name(link.removeprefix("./")).is_file()
        elif link.startswith("data:text/csv;charset=utf-8;base64,"):
            csvs.append(base64.b64decode(link.split(",", 1)[1], validate=True).decode())
        else:
            assert link.startswith(("https://", "../?lang=auto#world/trial"))
    assert csvs == [transfer_tables.render(k) for k in ("samples", "targets")]
    assert all(paper.SITE + k in v.links for k, _, _ in transfer.refs())
    for key in ["FORECAST", "RESULT", "SCHEDULE", "MEANS"]:
        assert paper.BASE + "/commit/" + getattr(transfer_tables, key) in v.links
    for key, record in d["transfer_baseline"]["sources"].items():
        assert "https://doi.org/" + record["doi"] in v.links, key
    assert "https://creativecommons.org/licenses/by-sa/4.0/" in v.links
    assert "https://doi.org/10.5281/zenodo.18480677" in v.links
    assert all(
        a in transfer.timing(d)
        for a in ["16.65", "4.71", "3.14", "71.7%", "855.32", "−33.32", "+32.48"]
    )
    assert all(
        a in transfer.ceiling(d) for a in ["8.54", "8.86", "25.58", "9.45", "13.67"]
    )
    assert all(
        a in transfer.rates(d) for a in ["−2.08", "+6.42", "26.41%", "10.54", "12.71"]
    )
    assert all(
        a in transfer.missing(d)
        for a in ["42.35%", "42.41%", "58.87%", "40.95%", "73.24%", "−1.631", "+0.335"]
    )
    assert all(a in transfer.strata(d) for a in ["+10.50", "−1.31", "49.49%", "20.31%"])
    assert all(
        a in transfer.secondary(d)
        for a in ["+0.148", "−0.095", "−3.69", "17.11", "39.80%", "23.54%"]
    )
    for k in transfer_tables.DIGEST:
        with monkeypatch.context() as m:
            m.setitem(transfer_tables.DIGEST, k, "stale")
            with pytest.raises(ValueError, match=k):
                transfer.render()


def test_replay_csv_preserves_different_analysis_populations_and_scales():
    data = transfer_tables.read()
    rows = list(csv.DictReader(io.StringIO(transfer_tables.render("targets"))))
    assert len(rows) == 73
    assert {r["paper_doi"] for r in rows} == set(transfer_tables.DOI.values())
    for row in rows:
        assert float(row["prediction_minus_report"]) == pytest.approx(
            float(row["predicted"]) - float(row["reported"]), abs=1e-7
        )
        if row["study"] == "italy":
            assert row["denominator_n"] == ""
        if row["population"] == "all" and row["study"] == "fdc":
            assert row["study_arm_n"] == "1719"
            assert row["denominator_n"] == (
                "1719" if row["visit"] == "month_6" else "1438"
            )
        if row["study"] == "early":
            assert row["denominator_n"] == "136" and row["use"] == "descriptive"
        if row["study"] == "japan":
            assert "25_minus_10" in row["endpoint"] and row["unit"] in ("pp", "mg/dL")
    for name, mean in data["transfer_score"]["mean_absolute_pp"].items():
        errors = [
            abs(float(r["prediction_minus_report"]))
            for r in rows
            if r["use"] == "primary" and r["model"] == transfer_tables.IDS[name]
        ]
        assert len(errors) == 2 and np.mean(errors) == pytest.approx(mean, abs=1e-7)
    sampled = list(csv.DictReader(io.StringIO(transfer_tables.render("samples"))))
    assert len(sampled) == 22 and sum(int(r["late"]) for r in sampled) == 10
    q = data["split_score"]
    t = np.array([float(r["hours"]) for r in sampled])
    y = np.array([float(r["mean_ng_ml"]) for r in sampled])
    assert all(r["attribution"] == q["credit"] for r in sampled)
    assert t.tolist() == q["hours"] and y.tolist() == q["plasma_ng_ml"]

    def area(z):
        return np.sum(np.diff(t) * (z[:-1] + z[1:]) / 2)

    assert area(y) == pytest.approx(q["observed"]["area"])
    for model, scores in q["scores"].items():
        yhat = np.array([float(r[model + "_ng_ml"]) for r in sampled])
        err = np.array([float(r[model + "_error_ng_ml"]) for r in sampled])
        assert err == pytest.approx(yhat - y, abs=1e-8)
        assert area(yhat) == pytest.approx(scores["profile"]["area"])
        assert abs(err[t > 12]).mean() == pytest.approx(scores["evening"]["mae"])
        assert abs(err).mean() == pytest.approx(scores["all"]["mae"])


def test_records_paper_links_verified_aggregates_and_three_offline_csvs(monkeypatch):
    d = records_tables.read()
    html = records.render()
    assert records.PAGE.read_text() == html
    assert "default-src 'none'" in html and "&amp;lt;" not in html
    v = Review()
    v.feed(html)
    assert v.languages == {"ko", "en"}
    assert v.figures == 3 and v.rows == [6, 10, 4, 5, 6, 9, 4, 4]
    assert v.ids == {
        "ko",
        "en",
        "design",
        "models",
        "synthetic",
        "shuffle",
        "missing",
        "groups",
        "metric",
        "limits",
        "sources",
    }
    index = records.PAGE.with_name("index.html").read_text()
    assert index.count('href="trial-records.html"') == 1
    for h in (records.KOTITLE, records.ENTITLE):
        assert h in index and h in html
    csvs = []
    for link in v.links:
        if link.startswith(paper.ROOT):
            assert (paper.HERE / link.removeprefix(paper.ROOT)).is_file()
        elif link.startswith("./"):
            assert records.PAGE.with_name(link.removeprefix("./")).is_file()
        elif link.startswith("data:text/csv;charset=utf-8;base64,"):
            csvs.append(base64.b64decode(link.split(",", 1)[1], validate=True).decode())
        else:
            assert link.startswith(("https://", "../?lang=auto#world/trial"))
    assert csvs == [records_tables.render(k) for k in ("visits", "linkage", "groups")]
    assert all(paper.SITE + k in v.links for k, _, _ in records.refs())
    for key in ["PLAN", "FORECAST", "RESULT", "EXAMPLE", "SWAP"]:
        assert paper.BASE + "/commit/" + getattr(records_tables, key) in v.links
    for field in ("article", "data"):
        assert "https://doi.org/" + d["plan"][field] in v.links
    assert all(
        x in records.lead(d) for x in ("1.147", "1.138", "0.952", "0.974", "17.0%")
    )
    assert all(x in records.models(d) for x in ("−0.195", "−0.320", "−0.083"))
    assert all(x in records.simulated(d) for x in ("−0.186", "−0.078"))
    assert all(x in records.shuffled(d) for x in ("1.199", "0.171", "0.076", "65.7%"))
    assert all(x in records.bounds(d) for x in ("−0.247", "−0.107", "+0.187", "+0.274"))
    assert all(x in records.groups(d) for x in ("+0.050", "−0.176", "+0.276"))
    assert all(x in records.effects(d) for x in ("−0.022",))
    for k in records_tables.DIGEST:
        with monkeypatch.context() as mp:
            mp.setitem(records_tables.DIGEST, k, "invalid")
            with pytest.raises(ValueError, match=k):
                records.render()


def test_records_csv_reproduces_person_weighted_errors_and_shuffle_decomposition():
    def rows(key):
        return list(csv.DictReader(io.StringIO(records_tables.render(key))))

    visits, groups, link = map(rows, ("visits", "groups", "linkage"))
    assert (len(visits), len(groups), len(link)) == (18, 46, 16)
    assert all(
        x["source_doi"] == "10.25417/uic.24002007.v1" for x in visits + groups + link
    )
    assert all(int(x["complete_n"]) >= 15 for x in groups)
    for year, count in (("1", 174), ("2", 156)):
        v = {x["method"]: x for x in visits if x["year"] == year}
        assert len(v) == 9
        assert all(int(x["complete_n"]) == count for x in v.values())
        assert (
            v["example"]["midpoint"] == "generated"
            and v["example"]["status"] == "posthoc"
        )
        assert (
            v["update"]["midpoint"] == "observed" and v["entry"]["midpoint"] == "unused"
        )
        for x in v.values():
            if x["forecast_hba1c_pct"]:
                assert float(x["bias_pp"]) == pytest.approx(
                    float(x["forecast_hba1c_pct"]) - float(x["observed_hba1c_pct"]),
                    abs=1.6e-7,
                )
        parts = [
            x
            for x in groups
            if x["year"] == year
            and x["subgroup"] in ("african_american", "latino_hispanic")
        ]
        assert sum(int(x["complete_n"]) for x in parts) == count
        for k in ("entry", "latest", "update"):
            err = (
                sum(int(x["complete_n"]) * float(x[k + "_mae_pp"]) for x in parts)
                / count
            )
            assert err == pytest.approx(float(v[k]["mae_pp"]), abs=1.2e-7)
    for x in link:

        def extract(key, row=x):
            return float(row["scored_" + key + "_pp"])

        assert x["status"] == "posthoc" and int(x["scored_n"]) == 156
        assert int(x["pool_n"]) == (156 if x["pool"] == "complete" else 172)
        assert (
            0 <= float(x["changed_value_fraction"]) <= float(x["moved_fraction"]) <= 1
        )
        assert extract("jensen") >= 0
        assert extract("shuffled_mae") - extract("linked_mae") == pytest.approx(
            extract("centroid_minus_linked") + extract("jensen"), abs=2.1e-7
        )
        b = (
            float(x["pool_excess_lower_bound_pp"]),
            float(x["pool_excess_upper_bound_pp"]),
        )
        if x["pool"] == "complete":
            assert b[0] == b[1] == extract("shuffled_minus_linked")
        else:
            assert b[0] < b[1]


def test_plasma_draft_separates_traces_and_aggregate_individual_errors(monkeypatch):
    from tools.evidence import cohort_plasma_paper as plasma
    from tools.evidence import cohort_plasma_tables as tables

    doc = plasma.render()
    assert plasma.PAGE.read_text() == doc
    assert "default-src 'none'" in doc and "&amp;lt;" not in doc
    index = plasma.PAGE.with_name("index.html").read_text()
    assert index.count('href="trial-plasma.html"') == 1
    for title in (plasma.KOTITLE, plasma.ENTITLE):
        assert title in index and title in doc
    v = Review()
    v.feed(doc)
    assert v.languages == {"ko", "en"} and v.figures == 3
    assert v.rows == [6, 6, 4, 7, 4, 10, 3, 4, 11]
    assert len(v.ids) == 12
    for part, _, _ in plasma.refs():
        assert paper.SITE + part in v.links
    for ref in tables.CHECKS.values():
        assert paper.BASE + "/commit/" + ref in v.links
    data = tables.read()
    for row in data["disposition_score"]["profiles"].values():
        assert "https://doi.org/" + row["article"] in v.links
    assert "https://doi.org/" + data["kinetic_lock"]["source"] in v.links
    csvs = []
    for link in v.links:
        if link.startswith(paper.ROOT):
            assert (paper.HERE / link.removeprefix(paper.ROOT)).is_file()
        elif link.startswith("./"):
            assert plasma.PAGE.with_name(link.removeprefix("./")).is_file()
        elif link.startswith("data:text/csv;charset=utf-8;base64,"):
            csvs.append(base64.b64decode(link.split(",", 1)[1], validate=True).decode())
        else:
            assert link.startswith(("https://", "../?lang=auto#world/trial"))
    assert csvs == [tables.render(k) for k in tables.TABLES]
    assert "14.02" in plasma.lead(data) and "5.14" in plasma.lead(data)
    assert "128.19" in plasma.means(data) and "12.82" in plasma.means(data)
    assert all(x in plasma.shift(data) for x in ("7.30", "12.27", "14.65%"))
    assert "1.193" in plasma.paired(data) and "36.62%" in plasma.paired(data)
    assert "+11.91" in plasma.intervals(data) and "59.98" in plasma.intervals(data)
    for key in tables.DIGEST:
        with monkeypatch.context() as mp:
            mp.setitem(tables.DIGEST, key, "stale")
            with pytest.raises(ValueError, match=key):
                plasma.render()


def test_plasma_csvs_reconstruct_areas_and_all_sample_subsets():
    from tools.evidence import cohort_plasma_tables as tables

    curves, scores, held, subsets, bands = (
        list(csv.DictReader(io.StringIO(tables.render(k)))) for k in tables.TABLES
    )
    assert list(map(len, [curves, scores, held, subsets, bands])) == [
        163,
        72,
        9,
        32,
        10,
    ]
    for row in curves + scores + held + subsets + bands:
        assert "by-sa/4.0" in row["license"] and "zenodo.13987865" in row["attribution"]
    assert sum(int(row["structural_zero"]) for row in curves) == 2
    primary = []
    for row in scores:
        stream = [s for s in curves if s["profile"] == row["profile"]]
        t = np.array([float(s["hours"]) for s in stream])
        y = np.array([float(s["mean_ng_ml"]) for s in stream])
        yhat = np.array([float(s[row["method"] + "_ng_ml"]) for s in stream])
        assert (np.diff(t) > 0).all()
        obs = np.sum((y[1:] + y[:-1]) * np.diff(t) / 2)
        assert obs == pytest.approx(float(row["auc_obs_ng_h_ml"]))
        # Split each crossing at its interpolated zero and sum both triangles.
        total = 0
        for a, b, dt in zip((yhat - y)[:-1], (yhat - y)[1:], np.diff(t), strict=True):
            if a * b >= 0:
                total += dt * (abs(a) + abs(b)) / 2
            else:
                x = a / (a - b)
                total += dt * (x * abs(a) + (1 - x) * abs(b)) / 2
        assert total / obs == pytest.approx(float(row["normalized_error_fraction"]))
        if row["primary"] == "1" and row["method"] == "virtual":
            primary.append(total / obs)
    assert len(primary) == 4 and np.mean(primary) == pytest.approx(0.128231479)
    for row in held + subsets + bands:
        assert row["people"] == "6" and row["draws"] == "24"
    for row in held:
        by_time = [float(row[f"mae_{t}min_ng_ml"]) for t in (150, 180, 210, 240)]
        assert np.mean(by_time) == pytest.approx(float(row["mae_ng_ml"]))
    costs = {int(row["mask"]): float(row["mae_ng_ml"]) for row in subsets}
    assert set(costs) == set(range(32))
    assert all(costs[m + 1] > costs[m] for m in range(0, 32, 2))
    for row in bands:
        assert int(row["inside"]) + int(row["below"]) + int(row["above"]) == 24
        assert float(row["interval_score_ng_ml"]) >= float(row["width_ng_ml"])
