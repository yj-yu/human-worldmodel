"""Bibliography and correction integrity. No network or participant files."""

from __future__ import annotations

import runpy
from pathlib import Path

import pytest

from human_worldmodel.biology.evidence import MEDICAL_EVIDENCE_REGISTRY

SCRIPTS = Path(__file__).resolve().parents[1] / "tools" / "evidence"
sources = runpy.run_path(str(SCRIPTS / "source_index.py"))


def test_generated_indexes_and_repository_identifiers():
    sources["build"](True)
    rows = sources["load"]()
    aliases = sources["verify"](rows)
    index = {r["id"]: r for r in rows}
    for ref in MEDICAL_EVIDENCE_REGISTRY.values():
        if ref.identifier == "ASME V&V 40-2018":
            key = "ASME-VV40"
        else:
            (identifier,) = sources["identifiers"](ref.identifier)
            key = aliases[identifier]
        assert ref.year == int(index[key]["year"])
    assert "https://" not in sources["script"](rows)
    for _, _, target in sources["TOPICS"].values():
        assert (sources["ROOT"] / target.split("#")[0]).is_file()


def test_publication_identifiers_and_notice_coverage():
    ids = sources["identifiers"]
    assert list(ids("[paper](https://doi.org/10.18632/aging.101414).")) == [
        "10.18632/aging.101414"
    ]
    assert list(ids("pmID 30802240, pmC6388911")) == ["pmid:30802240", "pmc6388911"]
    assert list(ids("arXiv:2106.00170")) == ["10.48550/arxiv.2106.00170"]
    data = sources["load"]()
    notices = [sources["record"](r) for r in data if r["kind"] == "correction"]
    assert all(r["related"].startswith("pmid:") for r in notices)
    tripod = next(r for r in notices if r["id"] == "pmid:38636956")
    assert tripod["textChecked"] and tripod["related"] == "pmid:38626948"
    wis = next(r for r in notices if r["id"] == "pmid:36197847")
    assert wis["textChecked"] and wis["related"] == "pmid:33577550"
    aha = [r for r in notices if r["related"] in ("pmid:37807924", "pmid:37947085")]
    assert len(aha) == 3 and not any(r["textChecked"] for r in aha)
    assert sources["TEXT_CHECKED"] == {r["id"] for r in notices if r["textChecked"]}
    linked = next(r for r in data if r["id"] == sources["UNRESOLVED"])
    assert sources["link"](linked).startswith("https://www.cdc.gov/")
    assert sources["link"](linked).endswith(".pdf")


def test_missing_parent_unsafe_site_and_duplicate_alias_are_rejected():
    data = sources["load"]()
    notice = next(r for r in data if r["kind"] == "correction")
    with pytest.raises(ValueError, match="missing parent"):
        sources["verify"]([r for r in data if r["id"] != notice["related"]])
    with pytest.raises(ValueError, match="untrusted"):
        sources["verify"]([{**data[0], "site": "invalid.example/page"}, *data[1:]])
    with pytest.raises(ValueError, match="conflicting alias"):
        sources["verify"]([*data, {**data[0], "id": "DUPLICATE"}])


def test_offline_metadata_checks_keep_preprints_out_of_pubmed_queries(monkeypatch):
    from collections import Counter
    from urllib.parse import parse_qs, urlsplit

    from tools.evidence import verify_sources as v

    rows = v.load()
    med = next(r for r in rows if r["origin"] == "EPMC" and r["kind"] == "article")
    ppr = next(r for r in rows if r["origin"] == "EPMC" and r["kind"] == "preprint")
    seen = []

    def response(url):
        q = parse_qs(urlsplit(url).query)["query"][0]
        seen.append(q)
        prem = "SRC:PPR" in q
        rec = ppr if prem else med
        row = {"title": rec["title"], "doi": rec["doi"], "pubYear": rec["year"]}
        if prem:
            row.update(source="PPR", pubTypeList={"pubType": ["Preprint"]})
        else:
            row.update(source="MED", pmid=rec["id"][5:], pmcid=rec["pmc"])
        return {"resultList": {"result": [row]}}

    monkeypatch.setattr(v, "fetch", response)
    monkeypatch.setattr(v.time, "sleep", lambda _: None)
    known = Counter()
    failures = []
    v.check_epmc([med, ppr], failures, known)
    assert not failures and known["EPMC"] == 2
    assert "SRC:MED" in seen[0] and med["id"][5:] in seen[0]
    assert "SRC:PPR" in seen[1] and ppr["doi"] in seen[1]
    assert ppr["doi"] not in seen[0] and "EXT_ID:" not in seen[1]
    first = response("https://example.com/?query=SRC:PPR")["resultList"]["result"][0]
    with pytest.raises(ValueError, match="preprint metadata"):
        v.check_preprint(ppr, {**first, "source": "MED"})
    with pytest.raises(ValueError, match="preprint status"):
        v.check_preprint(
            ppr,
            {
                **first,
                "commentCorrectionList": {"commentCorrection": [{"type": "Withdrawn"}]},
            },
        )
    monkeypatch.setattr(
        v, "fetch", lambda _: {"resultList": {"result": [first, first]}}
    )
    with pytest.raises(ValueError, match="Duplicate"):
        v.lookup([ppr], True)


def test_large_metadata_queries_only_retry_404_in_disjoint_groups(monkeypatch):
    from urllib.error import HTTPError

    from tools.evidence import verify_sources as v

    seen = []

    def lookup(batch, preprints):
        assert not preprints
        seen.append(len(batch))
        if len(batch) > 5:
            raise HTTPError("test", 404, "large query", {}, None)
        return {key: key for key in batch}

    monkeypatch.setattr(v.time, "sleep", lambda _: None)
    monkeypatch.setattr(v, "lookup", lookup)
    keys = list(range(13))
    assert v.lookup_with_fallback(keys, False) == {key: key for key in keys}
    assert seen == [13, 5, 5, 3]

    def denied(batch, preprints):
        raise HTTPError("test", 403, "denied", {}, None)

    monkeypatch.setattr(v, "lookup", denied)
    with pytest.raises(HTTPError, match="403"):
        v.lookup_with_fallback(keys, False)


def test_ist_notice_without_a_pubmed_id_must_match_the_corrected_release():
    from tools.evidence import verify_sources as v

    parent = "pmid:21510853"
    item = {"type": "Erratum in", "reference": "Trials. 2012;13:24"}
    doi = v.notice_id(parent, item)
    assert doi == "10.1186/1745-6215-13-24"
    assert doi in sources["TEXT_CHECKED"]
    assert next(r for r in sources["load"]() if r["id"] == doi)["related"] == parent
    for change in ({"note": "Changed"}, {"reference": "Trials. 2012;13:25"}):
        with pytest.raises(ValueError):
            v.notice_id(parent, item | change)


def test_unnumbered_correction_needs_the_matching_reference_and_note():
    from tools.evidence import verify_sources as v

    records = {r["id"]: r for r in sources["load"]()}
    original = records["pmid:23397305"]
    doi = "10.1183/09031936.50069712"
    assert records[doi]["related"] == original["id"]
    correction = {
        "type": "Erratum in",
        "reference": "Eur Respir J. 2013 Nov;42(5):1432",
        "note": "Ranganathan, Sarah [corrected to Ranganathan, Sarath]",
    }
    record = {
        "source": "MED",
        "pmid": original["id"][5:],
        "title": original["title"],
        "doi": original["doi"],
        "pubYear": original["year"],
        "commentCorrectionList": {"commentCorrection": [correction]},
    }
    v.check_paper(original, record, {doi})
    for change in ({"note": "Revised"}, {"reference": "Unknown"}, {"id": "38636956"}):
        record["commentCorrectionList"]["commentCorrection"] = [correction | change]
        with pytest.raises(ValueError):
            v.check_paper(original, record, {doi})
    assert v.notice_id("", {"id": "38636956"}) == "pmid:38636956"


def test_registry_links_are_tied_to_the_exact_result_record(monkeypatch):
    from tools.evidence import verify_sources as check

    rows = sources["load"]()
    trial = next(r for r in rows if r["id"] == "NCT01451775")
    assert sources["link"](trial) == "https://clinicaltrials.gov/study/NCT01451775"
    changed = [{**r, "site": "clinicaltrials.gov/study/NCT01242176"}
               if r is trial else r for r in rows]
    with pytest.raises(ValueError, match="trial record"):
        sources["verify"](changed)
    target = {
        "protocolSection": {
            "identificationModule": {
                "nctId": trial["id"], "briefTitle": trial["title"],
            },
            "statusModule": {"resultsFirstPostDateStruct": {"date": trial["year"] + "-01-01"}},
        },
        "resultsSection": {"outcomeMeasuresModule": {"outcomeMeasures": [{}]}},
    }

    def lookup(url):
        assert url == "https://clinicaltrials.gov/api/v2/studies/NCT01451775"
        return target

    monkeypatch.setattr(check, "fetch", lookup)
    check.check_other(trial, {})
    del target["resultsSection"]
    with pytest.raises(ValueError, match="results availability"):
        check.check_other(trial, {})


def test_registry_plans_are_distinct_from_posted_results(monkeypatch):
    from tools.evidence import verify_sources as check

    row = next(r for r in sources["load"]() if r["id"] == "NCT05417646")
    assert row["kind"] == "registration"
    record = {
        "protocolSection": {
            "identificationModule": {"nctId": row["id"], "briefTitle": row["title"]},
            "statusModule": {"studyFirstPostDateStruct": {"date": row["year"] + "-07-01"}},
            "outcomesModule": {"primaryOutcomes": [{"measure": "Urinary glucose excretion"}]},
        },
        "hasResults": False,
    }
    monkeypatch.setattr(check, "fetch", lambda url: record)
    check.check_other(row, {})
    with pytest.raises(ValueError, match="trial metadata"):
        check.check_other({**row, "kind": "trial"}, {})
    record["hasResults"] = True
    with pytest.raises(ValueError, match="trial metadata"):
        check.check_other(row, {})
