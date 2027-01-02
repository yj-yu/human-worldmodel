"""Build the offline evidence index and check citation coverage.

The annotated snapshot is the input. No article abstracts, affiliation records,
participant data, or external requests are used by the builder or by CI.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SNAPSHOT = HERE / "sources.tsv"
INDEX = ROOT / "docs/15-source-index.md"
ASSET = ROOT / "src/human_worldmodel/studio3d/assets/hwm_sources_data.js"
TOPICS = {
    "anatomy": ("해부와 3D", "Anatomy & 3D", "tools/atlas/README.md"),
    "clinical": (
        "검진과 임상 지표",
        "Exam & clinical markers",
        "tools/evidence/PHENOAGE.md",
    ),
    "pulse": (
        "심박과 혈압",
        "Pulse & pressure",
        "tools/evidence/README.md#treadmill-pulse",
    ),
    "heart": (
        "심장 영상",
        "Cardiac imaging",
        "tools/evidence/README.md#left-ventricular-geometry-and-cyclic-volume",
    ),
    "breath": (
        "호흡과 폐",
        "Breathing",
        "tools/evidence/README.md#ventilation-and-tidal-volume-protocol",
    ),
    "meal": (
        "소화와 혈당",
        "Digestion & glucose",
        "tools/evidence/README.md#post-meal-glucose",
    ),
    "water": ("수분과 요로", "Water & urinary tract", "tools/evidence/WATER.md"),
    "sleep": ("수면과 뇌파", "Sleep & EEG", "tools/evidence/SLEEP.md"),
    "walk": ("걷기와 산소", "Walking & oxygen", "tools/evidence/WALKING.md"),
    "gait": ("보행 주기", "Gait cycle", "tools/evidence/GAIT.md"),
    "time_use": ("생활시간", "Time use", "tools/evidence/TIME_USE.md"),
    "air": ("실내 공기와 환기", "Indoor air & ventilation", "tools/evidence/WINDOWS.md"),
    "vision": ("빛과 동공", "Light and pupil", "tools/evidence/PUPIL.md"),
    "stance": ("서 있는 자세", "Quiet standing", "tools/evidence/SWAY.md"),
    "chair": ("앉기와 일어서기", "Chair transfers", "tools/evidence/CHAIR.md"),
    "reach": ("팔과 손목", "Arm and wrist", "tools/evidence/ARM_PROTOCOL.md"),
    "cycle": (
        "자전거와 체력",
        "Cycling & fitness",
        "tools/evidence/README.md#cycle-ergometry",
    ),
    "heat": (
        "열과 땀",
        "Heat & sweat",
        "tools/evidence/README.md#exercise-in-a-hot-chamber",
    ),
    "exposure": (
        "약물과 임상시험",
        "Drug exposure & trials",
        "tools/evidence/EXPOSURE_PLAN.md",
    ),
    "coffee": (
        "커피",
        "Coffee",
        "tools/evidence/README.md#oral-coffee-and-time-to-peak",
    ),
    "han": ("한강과 도시 지도", "Han River maps", "tools/atlas/HAN_PARKS.md"),
    "methods": ("계산 방법", "Methods", "docs/14-world-state.md"),
}
ROLES = {
    "data": ("원자료", "Source data"),
    "method": ("계산 근거", "Method"),
    "fit": ("계수 설정", "Development"),
    "compare": ("결과 비교", "Comparison"),
    "context": ("배경", "Background"),
    "screen": ("비교 제외", "Screened out"),
    "correction": ("정정문", "Correction"),
}
KINDS = {
    "article": ("논문", "Article"),
    "trial": ("임상시험 등록 결과", "Trial results"),
    "registration": ("임상시험 등록 계획", "Trial registration"),
    "regulatory": ("규제기관 자료", "Regulatory document"),
    "chapter": ("책의 장", "Book chapter"),
    "dataset": ("데이터셋", "Dataset"),
    "software": ("소프트웨어", "Software"),
    "model": ("모형", "Model"),
    "supplement": ("보충자료", "Supplement"),
    "correction": ("정정문", "Correction"),
    "standard": ("표준", "Standard"),
    "preprint": ("사전 공개", "Preprint"),
}
# Content checks are deliberately opt-in. Any new notice defaults to metadata only.
TEXT_CHECKED = {
    "10.1186/1745-6215-13-24",
    "pmid:30802240",
    "pmid:33045039",
    "pmid:34415908",
    "pmid:35655283",
    "pmid:36197847",
    "pmid:38636956",
    "pmid:40168307",
    "pmid:40367996",
    "pmid:40868295",
    "pmid:43008110",
}
UNRESOLVED = "10.15620/cdc:117142"
DOI = re.compile(r"(?<![.\d])10\.\d{4,9}/[a-z0-9\-._:+/()]+", re.IGNORECASE)
PMID = re.compile(
    r"(?:PMID\s*[:#]?\s*|pubmed\.ncbi\.nlm\.nih\.gov/|ncbi\.nlm\.nih\.gov/pubmed/)(\d{5,9})\b",
    re.IGNORECASE,
)
PMC = re.compile(r"\bPMC\d{5,9}(?:\b|(?=_))", re.IGNORECASE)
ARXIV = re.compile(
    r"(?:arxiv\s*:\s*|arxiv\.org/(?:abs|pdf)/)(\d{4}\.\d{4,5})", re.IGNORECASE
)
DOCUMENTS = {
    "PMDA-P201400167": (
        "www.pmda.go.jp/drugs/2014/P201400167/530353000_22600AMX01387000_A100_3.pdf",
        "077c381c353d0678e2020c1330081ae5b3bfc79f68b726b78518c2c128c784da",
    ),
    "FDA-208658": (
        "www.accessdata.fda.gov/drugsatfda_docs/nda/2016/208658Orig1s000ClinPharmR.pdf",
        "191884e8a968be8d4f8efe7defb4ff4fa5f5207641eafc7ccf69f608e926a457",
    ),
    "FDA-206073": (
        "www.accessdata.fda.gov/drugsatfda_docs/nda/2015/206073Orig1s000ClinPharmR.pdf",
        "ba72db5d746482d537e1266dd29847fa3fec0767c7b98b627f4ba8c22fde3472",
    ),
    "FDA-212614": (
        "www.accessdata.fda.gov/drugsatfda_docs/nda/2020/212614Orig1s000ClinPharmR.pdf",
        "5a46ab352c1728429342c58c0bcf30e9d173b61f6d1bf89eb409da655b2d49aa",
    ),
    "FDA-206111": (
        "www.accessdata.fda.gov/drugsatfda_docs/nda/2015/206111Orig1s000ClinPharmR.pdf",
        "762947c0952b15bc0fc980d67d4f5e4c0c5d17f655177976ff45af4647d787a0",
    ),
    "EMA-238334": (
        "www.ema.europa.eu/en/documents/assessment-report/synjardy-epar-public-assessment-report_en.pdf",
        "3e4a104b85c2fd294131f06f2529f0bc2784eb8651a23f91ae7c50970c2b5bfb",
    ),
    "FDA-204629": (
        "www.accessdata.fda.gov/drugsatfda_docs/nda/2014/204629Orig1s000ClinPharmR.pdf",
        "bd76285728edfc1a96e2f9dcbf29d8f0f7b1bb5fb05f5939ea1f70232d9df47d",
    ),
    "EMA-137741": (
        "www.ema.europa.eu/en/documents/assessment-report/jardiance-epar-public-assessment-report_en.pdf",
        "e3fc38c5fc9d4ed575e6395a9b4ad228e8de6b03f9a55848fd9d274dee36376a",
    ),
    "SPL-JARDIANCE-32": (
        "dailymed.nlm.nih.gov/dailymed/services/v2/spls/faf3dd6a-9cd0-39c2-0d2e-232cb3f67565.xml",
        "9e3acb82b92269c08ced31428d494950b168418319816f16981a4d4bb2a7111d",
    ),
}
REGULATORY_SITES = {v[0].partition("/")[0] for v in DOCUMENTS.values()}
SITES = {
    *REGULATORY_SITES,
    "www.airkorea.or.kr",
    "clinicaltrials.gov",
    "www.cdc.gov",
    "wwwn.cdc.gov",
    "www.bls.gov",
    "www.asme.org",
    "dbarchive.biosciencedbc.jp",
    "cgmdb.stanford.edu",
    "nist.mni.mcgill.ca",
}
EXTS = {
    ".py",
    ".md",
    ".js",
    ".cjs",
    ".tsx",
    ".ts",
    ".mjs",
    ".toml",
    ".txt",
    ".html",
    ".yaml",
    ".json",
    ".ipynb",
    ".bib",
    ".rst",
    ".yml",
    ".csv",
    ".tsv",
}


def identifiers(s):
    """Normalize bare IDs, links and IDs before a Markdown closing parenthesis."""
    for m in DOI.finditer(s):
        doi = m[0].lower().rstrip(".:,/")
        while doi.endswith(")") and doi.count("(") < doi.count(")"):
            doi = doi[:-1]
        yield doi
    for m in PMID.finditer(s):
        yield "pmid:" + m[1]
    for m in PMC.finditer(s):
        yield m[0].lower()
    for m in ARXIV.finditer(s):
        yield "10.48550/arxiv." + m[1]


def mentions():
    """Find all supported identifiers in tracked source files, ignoring the index itself."""
    paths = (
        subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
        .decode()
        .split("\0")
    )
    seen = defaultdict(set)
    for path in paths:
        f = ROOT / path
        if (
            f in {ASSET, SNAPSHOT, INDEX, Path(__file__).resolve()}
            or f.suffix not in EXTS
            or not f.is_file()
            or f.is_symlink()
        ):
            continue
        for line in f.read_text(encoding="utf-8", errors="replace").splitlines():
            if not any(
                w in line.lower() for w in ("10.", "pmc", "pmid", "pubmed", "arxiv")
            ):
                continue
            for k in identifiers(line):
                seen[k].add(path)
    return seen


def load():
    with SNAPSHOT.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter="\t"))


def verify(entries):
    aliases = {}
    by_id = {r["id"]: r for r in entries}
    if len(entries) != len(by_id):
        raise ValueError("duplicate source ID")
    for r in entries:
        k = r["id"]
        if not re.fullmatch(r"pmid:\d{5,9}|[A-Z0-9-]+", k) and not DOI.fullmatch(k):
            raise ValueError("bad source ID " + k)
        if any(v is None or re.search(r"[<>\r\n\t]", v) for v in r.values()):
            raise ValueError("malformed row " + k)
        if not all(
            r[a].strip() for a in ("title", "year", "venue", "ko", "en", "origin")
        ):
            raise ValueError("missing metadata " + k)
        if r["topic"] not in TOPICS or r["role"] not in ROLES or r["kind"] not in KINDS:
            raise ValueError("unknown category " + k)
        if not re.fullmatch(r"(?:19|20)\d\d", r["year"]):
            raise ValueError("invalid year " + k)
        doi, pmc, site = r["doi"], r["pmc"], r["site"]
        if doi and (not DOI.fullmatch(doi) or doi != doi.lower()):
            raise ValueError("invalid DOI " + k)
        if k.startswith("10.") and doi != k:
            raise ValueError("inconsistent DOI " + k)
        if pmc and not re.fullmatch(r"PMC\d{5,9}", pmc):
            raise ValueError("invalid PMCID " + k)
        if site and (
            site.partition("/")[0] not in SITES
            or not re.fullmatch(r"[a-zA-Z0-9./_-]+", site)
            or ".." in site
        ):
            raise ValueError("untrusted source site " + k)
        regulatory = r["kind"] == "regulatory"
        if (regulatory or site.partition("/")[0] in REGULATORY_SITES) and (
            not regulatory or k not in DOCUMENTS or site != DOCUMENTS[k][0]
        ):
            raise ValueError("unverified regulatory source " + k)
        trial = r["kind"] in {"trial", "registration"}
        if (trial or site.startswith("clinicaltrials.gov/")) and (
            not trial
            or not re.fullmatch(r"NCT\d{8}", k)
            or site != "clinicaltrials.gov/study/" + k
        ):
            raise ValueError("inconsistent trial record " + k)
        if not (site or pmc or k.startswith("pmid:") or doi):
            raise ValueError("no source link " + k)
        if (r["kind"] == "correction") != (r["role"] == "correction"):
            raise ValueError("bad correction tag " + k)
        if (
            r["kind"] in {"correction", "supplement"}
            and by_id.get(r["related"], {}).get("kind") != "article"
        ):
            raise ValueError("missing parent article " + k)
        if r["related"] and r["related"] not in by_id:
            raise ValueError("missing related source " + k)
        for value in (k, doi, pmc):
            if value and aliases.setdefault(value.lower(), k) != k:
                raise ValueError("conflicting alias " + value)
    if not TEXT_CHECKED <= {r["id"] for r in entries if r["kind"] == "correction"}:
        raise ValueError("missing reviewed notice")
    return aliases


def coverage(entries):
    aliases = verify(entries)
    locations = mentions()
    missing = sorted(set(locations) - aliases.keys())
    if missing:
        raise ValueError(
            "Unindexed sources\n"
            + "\n".join(m + " in " + ", ".join(sorted(locations[m])) for m in missing)
        )
    print(
        "Covered",
        len(locations),
        "distinct identifiers across",
        len({aliases[k] for k in locations}),
        "records",
    )
    return locations


def record(r):
    entry = {k: v for k, v in r.items() if v}
    entry["year"] = int(r["year"])
    if r["kind"] == "correction":
        entry["textChecked"] = r["id"] in TEXT_CHECKED
    return entry


def script(entries):
    data = {
        "topics": {k: v[:2] for k, v in TOPICS.items()},
        "roles": ROLES,
        "kinds": KINDS,
        "items": [record(r) for r in entries],
    }
    content = json.dumps(data, separators=(",", ":"), ensure_ascii=False).replace(
        "<", r"\u003c"
    )
    return (
        "// Generated by tools/evidence/source_index.py. Bibliographic details and project notes only.\n"
        + "globalThis.HWMStudio.SourcesData = Object.freeze("
        + content
        + ");\n"
    )


def link(r):
    if r["site"]:
        return "https://" + r["site"]
    if r["doi"]:
        return "https://doi.org/" + quote(r["doi"], safe="/.:()-_")
    return "https://pubmed.ncbi.nlm.nih.gov/" + r["id"][5:] + "/"


def label(s):
    return s.replace("|", "&#124;").replace("[", "&#91;").replace("]", "&#93;")


def doc(entries):
    keys = {r["id"]: r for r in entries}
    notices = [r for r in entries if r["kind"] == "correction"]
    parents = defaultdict(list)
    for r in notices:
        parents[r["related"]].append(r)
    summary = Counter(r["kind"] for r in entries)
    lines = [
        "# 연구 출처와 정정 기록",
        "",
        (
            "이 목록은 저장소에서 인용한 자료와 관련 정정문을 다룹니다. 각 설명은 이 프로젝트에서 자료를 사용한 방식입니다. "
            "논문을 모두 정독했거나 각 모형의 임상적 정확성이 입증됐다는 뜻은 아닙니다."
        ),
        "",
        f"전체 {len(entries)}건 · "
        + " · ".join(KINDS[k][0] + " " + str(summary[k]) + "건" for k in KINDS),
        "",
        "[검사 범위와 재현 절차](../tools/evidence/SOURCES.md) · [실측 자료 분석](../tools/evidence/README.md) · [임상 지표](12-medical-evidence-and-literature-matrix.md) · [시뮬레이션 가정](14-world-state.md)",
        "",
        (
            "모형의 계수를 정할 때 본 결과와 조건을 정한 뒤 비교한 결과는 구분합니다. 비교에는 이미 보았던 자료와 탐색적 분석도 포함됩니다. "
            "연구 표본이 겹치거나 같은 자료가 다른 버전으로 공개된 경우가 있어 목록의 건수를 독립 표본 수로 해석할 수 없습니다."
        ),
        "",
        "## 정정문 확인 범위",
        "",
        "| 원 논문 | 정정문 | 확인한 내용 |",
        "| --- | --- | --- |",
    ]
    for n in notices:
        p = keys[n["related"]]
        lines.append(
            f"| [{label(p['title'])}]({link(p)}) | [{n['year']} · {'본문 확인' if n['id'] in TEXT_CHECKED else '서지정보만 확인'}]({link(n)}) | {n['ko']} |"
        )
    lines.extend(["", "## 주제별 자료", ""])
    for topic, (ko, en, path) in TOPICS.items():
        items = sorted(
            (r for r in entries if r["topic"] == topic),
            key=lambda r: (-int(r["year"]), r["id"]),
        )
        lines.extend(
            [
                f"### {ko} · {en}",
                "",
                "[관련 방법 문서](../" + path + ")",
                "",
                "| 연도 · 활용 | 출처 | 이 프로젝트에서의 쓰임 |",
                "| --- | --- | --- |",
            ]
        )
        for r in items:
            lead = r["authors"].split("|")[0].split(",")[0]
            by = (label(lead) + " · ") if lead else ""
            ids = []
            if r["id"].startswith("pmid:"):
                pmid = r["id"][5:]
                ids.append(f"[PMID {pmid}](https://pubmed.ncbi.nlm.nih.gov/{pmid}/)")
            if r["pmc"]:
                ids.append(
                    f"[{r['pmc']}](https://pmc.ncbi.nlm.nih.gov/articles/{r['pmc']}/)"
                )
            if r["doi"]:
                ids.append("`" + r["doi"] + "`")
            if r["id"] in parents:
                for notice in parents[r["id"]]:
                    ids.append(f"[정정 {notice['year']}]({link(notice)})")
            if r["related"]:
                ids.append("[원 논문](" + link(keys[r["related"]]) + ")")
            source = f"{by}[{label(r['title'])}]({link(r)}) · {label(r['venue'])}"
            if ids:
                source += " · " + " · ".join(ids)
            lines.append(
                f"| {r['year']} · {ROLES[r['role']][0]} | {source} | {label(r['ko'])} |"
            )
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def build(check):
    entries = load()
    coverage(entries)
    stale = []
    for path, content in [(INDEX, doc(entries)), (ASSET, script(entries))]:
        if check:
            if not path.is_file() or path.read_text(encoding="utf-8") != content:
                stale.append(path.name)
        else:
            path.write_text(content, encoding="utf-8")
    if stale:
        raise SystemExit("Stale source index · " + ", ".join(stale))
    print(len(entries), "entries,", len(TEXT_CHECKED), "notices with content checks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="fail on unindexed citations or stale generated files",
    )
    build(parser.parse_args().check)
