"""Optional metadata and correction recheck against public services.

Requests use only publication IDs and the official URLs in the reviewed
snapshot. This script never reads participant data and does not update
the snapshot, add claims, or mark an erratum as checked.
"""

from __future__ import annotations

import html
import json
import re
import time
import unicodedata
from collections import Counter
from hashlib import sha256
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

if __package__:
    from .source_index import DOCUMENTS, UNRESOLVED, load, verify
else:
    from source_index import DOCUMENTS, UNRESOLVED, load, verify


def fetch(url, *, binary=False, limit=12_000_000):
    request = Request(
        url,
        headers={
            "User-Agent": "HumanWorldmodel-CitationCheck/1.0 (public reference metadata)"
        },
    )
    for attempt in range(3):
        if attempt:
            time.sleep(2**attempt)
        try:
            with urlopen(request, timeout=35) as response:
                body = response.read(limit)
            return body if binary else json.loads(body)
        except (OSError, ValueError) as e:
            if attempt == 2 or (isinstance(e, HTTPError) and e.code in (400, 403, 404)):
                raise
    raise RuntimeError("request failed")


def title(s):
    s = unicodedata.normalize("NFKC", html.unescape(s))
    return re.sub(r"\W", "", re.sub("<[^>]+>", "", s)).casefold()


# An erratum may be registered by DOI even though Europe PMC supplies no
# PubMed link. Match the complete notice, including the nature of the change.
# An unknown or changed unnumbered notice must fail the metadata check.
UNNUMBERED = {
    ("pmid:21510853", "Erratum in", "Trials. 2012;13:24", None): "10.1186/1745-6215-13-24",
    (
        "pmid:23397305",
        "Erratum in",
        "Eur Respir J. 2013 Nov;42(5):1432",
        "Ranganathan, Sarah [corrected to Ranganathan, Sarath]",
    ): "10.1183/09031936.50069712",
}


def notice_id(parent, item):
    if item.get("id"):
        return "pmid:" + item["id"]
    key = (parent, item["type"], item.get("reference"), item.get("note"))
    if key not in UNNUMBERED:
        raise ValueError("unrecognized notice without PubMed ID " + str(key))
    return UNNUMBERED[key]


def check_paper(row, result, notices):
    same = (
        result.get("source") == "MED"
        and result.get("pmid") == row["id"][5:]
        and title(row["title"]) == title(result["title"])
        and row["year"] == result.get("pubYear")
        and row["doi"] == result.get("doi", "").lower()
        and row["pmc"] == result.get("pmcid", "")
    )
    if not same:
        raise ValueError("publication metadata changed")
    types = result.get("pubTypeList", {}).get("pubType", [])
    if any("retract" in t.lower() or "concern" in t.lower() for t in types):
        raise ValueError("check retraction or expression of concern")
    if ("Published Erratum" in types) != (row["kind"] == "correction"):
        raise ValueError("notice type changed")
    links = result.get("commentCorrectionList", {}).get("commentCorrection", [])
    for item in links:
        if "retract" in item["type"].lower() or "concern" in item["type"].lower():
            raise ValueError("new publication warning")
    for typ, expected in [
        ("Erratum in", notices),
        ("Erratum for", {row["related"]} if row["kind"] == "correction" else set()),
    ]:
        linked = {notice_id(row["id"], item) for item in links if item["type"] == typ}
        if linked != expected:
            raise ValueError(typ + " changed " + str(linked))


def check_other(row, by_id):
    doi = row["doi"]
    if row["origin"] == "Crossref":
        record = fetch("https://api.crossref.org/works/" + quote(doi, safe="/"))[
            "message"
        ]
        if doi != record["DOI"].lower():
            raise ValueError("DOI mismatch")
        if row["kind"] == "supplement":
            parent = by_id[row["related"]]
            components = record["relation"]["is-component-of"]
            if parent["doi"] not in {v["id"].lower() for v in components}:
                raise ValueError("parent changed")
        elif title(record["title"][0]) != title(row["title"]):
            raise ValueError("title changed")
    elif row["origin"] == "DataCite":
        record = fetch("https://api.datacite.org/dois/" + quote(doi, safe="/"))["data"][
            "attributes"
        ]
        if (
            record["doi"].lower() != doi
            or title(record["titles"][0]["title"]) != title(row["title"])
            or str(record["publicationYear"]) != row["year"]
        ):
            raise ValueError("dataset metadata changed")
    elif row["kind"] == "regulatory":
        site, digest = DOCUMENTS[row["id"]]
        data = fetch("https://" + site, binary=True, limit=50_000_000)
        if row["site"] != site or sha256(data).hexdigest() != digest:
            raise ValueError("regulatory document version changed")
    elif row["kind"] in {"trial", "registration"}:
        if not re.fullmatch(r"NCT\d{8}", row["id"]):
            raise ValueError("invalid trial ID")
        data = fetch("https://clinicaltrials.gov/api/v2/studies/" + row["id"])
        p = data["protocolSection"]
        ident = p["identificationModule"]
        protocol = row["kind"] == "registration"
        posted = "studyFirstPostDateStruct" if protocol else "resultsFirstPostDateStruct"
        if (
            ident["nctId"] != row["id"]
            or title(ident["briefTitle"]) != title(row["title"])
            or p["statusModule"].get(posted, {}).get("date", "")[:4] != row["year"]
            or (protocol and not p.get("outcomesModule", {}).get("primaryOutcomes"))
            or (protocol and (data.get("hasResults") or data.get("resultsSection")))
            or (not protocol and not data.get("resultsSection", {}).get("outcomeMeasuresModule"))
        ):
            raise ValueError("trial metadata or results availability changed")
    elif row["site"]:
        data = fetch("https://" + row["site"], binary=True)
        if row["origin"] == "AirKorea":
            identifiers = (
                "국립환경과학원의 최종확정자료입니다",
                "도시대기",
                "-999",
                'fnDownloadLog("1657eebba9237", "24", "2024")',
                "readDownloadFile.do?fileId=1657eebba9237&fileSeq=24",
            )
            if row["year"] != "2024" or any(
                x.encode() not in data for x in identifiers
            ):
                raise ValueError("AirKorea 2024 archive page changed")
        elif doi == UNRESOLVED:
            expected = (
                "2e9cae2ffd17b276d200f9388860e682f995a7210bb004bdba54f63f412e446c"
            )
            if sha256(data).hexdigest() != expected:
                raise ValueError("NCHS linkage guide changed")
        else:
            target = (
                row["site"].split("/")[-1].split(".")[0]
                if row["origin"] == "NCHS"
                else "BodyParts3D"
                if row["origin"] == "DBCLS"
                else "Continuous Glucose Monitoring Database"
                if row["origin"] == "Stanford"
                else row["title"]
                if row["origin"] == "BLS"
                else "Assessing Credibility"
            )
            match = re.search(
                r"<title[^>]*>(.*?)</title>",
                data.decode(errors="replace"),
                re.IGNORECASE | re.DOTALL,
            )
            if not match or title(target) not in title(match[1]):
                raise ValueError("unexpected page title")
            if row["origin"] == "BLS":
                sep = "_" if row["year"] in {"2016", "2017"} else "-"
                for suffix in ("act", "rost", "resp"):
                    link = f"/tus/datafiles/atus{suffix}{sep}{row['year']}.zip"
                    if link.encode() not in data:
                        raise ValueError("Missing ATUS archive link")
            if row["id"] == "STANFORD-CGMDB" and b"/data/data_cgm.csv" not in data:
                raise ValueError("Stanford CGM file link missing")
    else:
        raise ValueError("no verifier")


def check_preprint(row, result):
    """The PPR index uses a DOI and no MED identifier."""
    same = (
        row["kind"] == "preprint"
        and result.get("source") == "PPR"
        and result.get("doi", "").lower() == row["doi"]
        and result.get("pubYear") == row["year"]
        and title(row["title"]) == title(result["title"])
        and "Preprint" in result.get("pubTypeList", {}).get("pubType", [])
    )
    if not same:
        raise ValueError("preprint metadata changed")
    links = result.get("commentCorrectionList", {}).get("commentCorrection", [])
    warnings = result["pubTypeList"]["pubType"] + [i["type"] for i in links]
    if any(
        re.search("retract|withdraw|concern|erratum", t, re.IGNORECASE)
        for t in warnings
    ):
        raise ValueError("check preprint status")


def lookup(batch, preprints):
    if preprints:
        query = (
            "SRC:PPR AND (" + " OR ".join('DOI:"' + r["doi"] + '"' for r in batch) + ")"
        )
    else:
        query = (
            "SRC:MED AND (" + " OR ".join("EXT_ID:" + r["id"][5:] for r in batch) + ")"
        )
    search = urlencode(
        {"query": query, "format": "json", "pageSize": 30, "resultType": "core"}
    )
    data = fetch("https://www.ebi.ac.uk/europepmc/webservices/rest/search?" + search)
    result = {}
    for r in data["resultList"]["result"]:
        key = r["doi"].lower() if preprints else "pmid:" + r["pmid"]
        if key in result:
            raise ValueError("Duplicate result for " + key)
        result[key] = r
    return result


def lookup_with_fallback(batch, preprints):
    """Some large OR queries return HTTP 404 while their subsets resolve."""
    try:
        return lookup(batch, preprints)
    except HTTPError as error:
        if error.code != 404 or len(batch) <= 5:
            raise
        records = {}
        for start in range(0, len(batch), 5):
            time.sleep(0.3)
            found = lookup(batch[start : start + 5], preprints)
            if records.keys() & found.keys():
                raise ValueError("Duplicate result across metadata batches")
            records.update(found)
        return records


def check_epmc(rows, failures, checked):
    for preprints in (False, True):
        papers = [
            r
            for r in rows
            if r["origin"] == "EPMC" and (r["kind"] == "preprint") == preprints
        ]
        for i in range(0, len(papers), 15):
            batch = papers[i : i + 15]
            try:
                records = lookup_with_fallback(batch, preprints)
            except (OSError, ValueError, KeyError) as exc:
                failures.append((", ".join(r["id"] for r in batch), str(exc)))
                continue
            for row in batch:
                try:
                    result = records[row["id"]]
                    if preprints:
                        check_preprint(row, result)
                    else:
                        notices = {
                            r["id"]
                            for r in rows
                            if r["kind"] == "correction" and r["related"] == row["id"]
                        }
                        check_paper(row, result, notices)
                    checked["EPMC"] += 1
                except (KeyError, ValueError) as exc:
                    failures.append((row["id"], str(exc)))
            time.sleep(0.3)


def main():
    rows = load()
    verify(rows)
    by_id = {r["id"]: r for r in rows}
    failures = []
    checked = Counter()
    check_epmc(rows, failures, checked)
    print("Verified Europe PMC records", checked["EPMC"], flush=True)
    for row in rows:
        if row["origin"] == "EPMC":
            continue
        try:
            check_other(row, by_id)
            checked[row["origin"]] += 1
        except (OSError, ValueError, KeyError, IndexError) as exc:
            failures.append((row["id"], str(exc)))
        time.sleep(0.3)
    print("Metadata and official pages", dict(checked))
    for k, err in failures:
        print(k, err)
    if failures or sum(checked.values()) != len(rows):
        raise SystemExit("Manual attention required")


if __name__ == "__main__":
    main()
