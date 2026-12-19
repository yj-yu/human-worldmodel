"""Make a self-contained, read-only demonstration site from the packaged Studio."""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path
import re

from human_worldmodel.studio3d import STUDIO_JS_ASSETS, build_studio_html, build_studio_payload
from human_worldmodel.studio3d.bundle import serialize_embedded_json

HERE = Path(__file__).resolve().parent


def publish(assets: Path, name: str, data: bytes) -> tuple[str, str, int, bool]:
    stem = Path(name).stem + "-" + hashlib.sha256(data).hexdigest()[:16]
    (assets / (stem + Path(name).suffix)).write_bytes(data)
    packed = len(data) > 64 * 1024
    if packed:
        (assets / (stem + ".bin")).write_bytes(gzip.compress(data, compresslevel=6, mtime=0))
    return name, stem, len(data), packed


def build(output: Path, revision: str) -> None:
    if not re.fullmatch(r"[a-f0-9]{7,40}|local", revision):
        raise ValueError("Expected a commit ID")
    # The destination is the entire Pages artifact. Never reuse a populated
    # directory or include an input store, local measurements or filenames.
    output.mkdir(exist_ok=False, parents=True)
    assets = output / "assets"
    assets.mkdir()
    payload = build_studio_payload(None, mode="standalone_export", days=3)
    subject = payload["subject"]
    if subject["has_store"] or subject["observations_count"]:
        raise ValueError("Only the synthetic Studio may be published")
    subject.update(subject_pseudonym="demo", clinical_partner="")
    html = build_studio_html(payload, standalone=True, title="Human Worldmodel · 3D 인체 아틀라스")
    html = html.replace('<html lang="en">', f'<html lang="ko" data-revision="{revision}">')
    html = html.replace(
        '<meta charset="utf-8" />',
        '<meta charset="utf-8" />\n'
        '<meta name="description" content="인체의 구조와 단면을 직접 탐색하는 교육용 3D 아틀라스" />\n'
        '<meta name="referrer" content="no-referrer" />\n'
        '<meta http-equiv="Content-Security-Policy" content="connect-src \'self\'; '
        'base-uri \'none\'; object-src \'none\'; form-action \'none\'" />',
    )
    # Keep the dashboard's validated bootstrap and stylesheet. Deliver scripts
    # as independently cacheable resources. Reinsert their contents in order
    # so Export still produces a single HTML document with no network access.
    start = html.index('<script data-hwm-asset="')
    cursor = start
    manifest = []
    cover = None
    body = None
    for name in STUDIO_JS_ASSETS:
        tag = f'<script data-hwm-asset="{name}">'
        before = html.index(tag, cursor)
        if html[cursor:before].strip():
            raise ValueError("Unexpected content between scripts")
        before += len(tag)
        end = html.index("</script>", before)
        data = html[before:end].encode("utf-8")
        cursor = end + len("</script>")
        if b"const chapterImages=" in data:
            images = json.loads(data.split(b"const chapterImages=", 1)[1].split(b";\n", 1)[0])
            cover = images["skin"]
        if name == "hwm_atlas_data.js":
            # Keep names, bounds, motion meshes and search data ready for
            # navigation. Fetch the exact full-resolution bytes separately.
            lead = b"const REF_DATA="
            prefix, encoded = data.split(lead + b'"', 1)
            field, suffix = encoded.split(b'";', 1)
            body = publish(assets, "hwm_body.mesh", base64.b64decode(field, validate=True))
            data = prefix + lead + b"studio.bodyStream;" + suffix
        manifest.append(publish(assets, name, data))
    if not body:
        raise ValueError("Missing reference geometry")
    if not cover or not cover.startswith("data:image/webp;base64,"):
        raise ValueError("Missing atlas preview")
    cover_html = (HERE / "cover.html").read_text(encoding="utf-8").replace("@PREVIEW@", cover)
    loader = (HERE / "load.js").read_text(encoding="utf-8").replace("/*@SCRIPTS@*/ []", serialize_embedded_json(manifest))
    loader = loader.replace("/*@BODY@*/ []", serialize_embedded_json(body))
    html = html[:start] + '<script data-demo>\n' + loader + '\n</script>' + html[cursor:]
    html = html.replace("<body>", "<body>\n" + cover_html, 1)
    if "data-hwm-asset=" in html or "window.__HWM_INITIAL_STATE__" not in html:
        raise ValueError("Unexpected Studio template")
    (output / "index.html").write_text(html, encoding="utf-8")
    print(f"Built {revision} with {len(manifest)} Studio modules")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New directory to publish")
    parser.add_argument("--revision", default="local")
    args = parser.parse_args()
    build(args.output, args.revision)
