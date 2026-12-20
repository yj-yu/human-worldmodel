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
