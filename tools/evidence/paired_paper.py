"""Static Korean and English A4 editions with keyboard-selectable figures."""

from __future__ import annotations

import argparse
import hashlib
import json
from html import escape
from pathlib import Path

if __package__:
    from .prior_duration_paper import table
else:
    from prior_duration_paper import table

ROOT = Path(__file__).parent
ARTICLES = ROOT.parents[1] / "docs/research"
REPO = "https://github.com/yj-yu/human-worldmodel"
__all__ = [
    "ARTICLES",
    "REPO",
    "ROOT",
    "ci",
    "link",
    "number",
    "pages",
    "read",
    "render",
    "run",
    "switch",
    "table",
]


def read(path, expected):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError(f"Review revised inputs in {path.name}")
    return json.loads(raw)


def number(x, digits=1, signed=False):
    return format(x, ("+" if signed else "") + f".{digits}f").replace("-", "−")


def ci(interval, digits=1, scale=1):
    return "[" + ", ".join(number(x * scale, digits) for x in interval) + "]"


def link(url, body):
    return f'<a href="{escape(url)}">{escape(body)}</a>'


def switch(key, options, caption, default=0):
    if default < 0 or default >= len(options):
        raise ValueError("Selected figure missing")
    out = ['<figure class="chart">']
    for i, (label, body) in enumerate(options):
        name = f"{key}-{i}"
        current = " checked" if i == default else ""
        first = " default" if i == default else ""
        out.append(
            f'<input type="radio" name="{key}" id="{name}"{current}><label for="{name}">{escape(label)}</label>'
        )
        out.append(f'<div class="choice{first}">{body}</div>')
    out.append(f"<figcaption>{caption}</figcaption></figure>")
    return "\n".join(out)


def pages(lang, number, title, items):
    result = [f'<article lang="{lang}">']
    for i, (slug, caption, headline, body) in enumerate(items, 1):
        h = "h1" if i == 1 else "h2"
        result.extend(
            [
                f'<section id="{lang}-{slug}"><header><b>Human Worldmodel　/　{number}</b><span>{escape(caption)}</span></header>',
                f"<{h}>{escape(headline)}</{h}>",
                body.strip(),
                f"<footer>{link('#' + lang + '-start', title)}<span>{i:02d}　/　{len(items):02d}</span></footer></section>",
            ]
        )
    result.append("</article>")
    return "\n".join(result)


def render(title, article, data):
    template = (ROOT / "paired_paper.html").read_text()
    output = "\n".join(article(data, lang) for lang in ("ko", "en"))
    return template.replace("@@TITLE@@", escape(title)).replace("@@ARTICLES@@", output)


def run(output, build):
    parser = argparse.ArgumentParser(description=build.__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = build()
    if args.check:
        if output.read_text() != text:
            raise SystemExit(f"{output.name} is out of date")
    else:
        output.write_text(text)
    print(output.name, len(text.encode("utf-8")))
