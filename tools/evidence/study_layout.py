"""Typesetting for self-contained bilingual research drafts."""


def num(value, dp=2):
    return f"{value:,.{dp}f}".replace("-", "−")


def table(labels, rows, caption):
    heads = "".join(f'<th scope="col">{v}</th>' for v in labels)
    body = ""
    for name, *cells in rows:
        values = "".join(f"<td>{v}</td>" for v in cells)
        body += f'<tr><th scope="row">{name}</th>{values}</tr>\n'
    return f"<table><caption>{caption}</caption><thead><tr>{heads}</tr></thead><tbody>{body}</tbody></table>"


_HEAD = """<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>{title}</title>
<style>
:root{font:17px/1.57 Arial,'Noto Sans CJK KR',sans-serif;--ink:#163344;--muted:#4a6572;--rule:#c9dadc;--green:#006960;--rust:#af4819;--wash:#ebf5f3;background:#e6eeef;color:var(--ink)}
*{box-sizing:border-box}
body{margin:0}
a{color:var(--green);text-decoration-thickness:.07em;text-underline-offset:.17em}
a:hover{color:var(--rust)}
body>input{position:absolute;left:0;width:1px;height:1px;opacity:0}
#kr:checked~article[lang=en],#en:checked~article[lang=ko]{display:none}
nav,article{max-width:850px;margin:auto}
nav,.folio,footer,.legend,.actions{display:flex;align-items:center;justify-content:space-between;gap:10px}
nav{padding:20px 4px}
nav label{border-radius:6px;cursor:pointer;font-weight:600;padding:5px 12px}
nav a{margin-right:auto;font-weight:600}
#kr:checked~nav [for=kr],#en:checked~nav [for=en]{background:var(--green);color:#fff}
#kr:focus-visible~nav [for=kr],#en:focus-visible~nav [for=en],a:focus-visible{outline:3px solid var(--rust);outline-offset:2px}
article[lang=ko]{word-break:keep-all;overflow-wrap:anywhere}
section{background:#fff;border-radius:4px;margin:0 auto 28px;padding:38px clamp(22px,5vw,65px) 32px;box-shadow:0 6px 22px #193e4a0b}
.folio,footer{font-size:.78rem;font-weight:600;color:var(--green)}
.folio{padding-bottom:10px;border-bottom:2px solid var(--green);letter-spacing:.04em}
footer{padding-top:10px;border-top:1px solid var(--rule);margin-top:1.5rem;color:var(--muted)}
.folio span:last-child,footer span:last-child{white-space:nowrap}
h1,h2,p,figure{margin:0}
h1{font-size:clamp(1.65rem,4.35vw,2.28rem);letter-spacing:-.04em;line-height:1.22;margin:1.1rem 0 .78rem;text-wrap:balance}
h2{margin:1.45rem 0 .34rem;letter-spacing:-.02em;line-height:1.3;font-size:1.35rem}
p{margin-top:.52rem}
.lead{font-size:1.11rem;line-height:1.56;color:#274b5a}
.formula,.note{margin:.85rem 0;background:var(--wash);padding:.62rem 1rem;border-left:3px solid var(--green)}
.formula b{font:600 1.09rem/1.5 Georgia,serif;color:var(--green)}
.formula p,.note p{margin:0}
.legend{justify-content:center;font-weight:600;color:var(--green);font-size:.87rem;margin:.8rem auto 0;gap:2rem}
.legend span:before{content:"";display:inline-block;width:23px;margin-right:6px;vertical-align:middle;border-top:3px solid}
.legend span+span{color:var(--rust)}
.legend span+span:before{border-top-style:dashed}
.plots{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.45rem}
svg{display:block;width:100%;height:auto}
svg text{font:12px Arial,'Noto Sans CJK KR',sans-serif;fill:var(--muted);font-variant-numeric:tabular-nums}
svg .axis{font-weight:600}
.grid{stroke:var(--rule);stroke-width:1}
.origin{stroke:var(--ink);stroke-width:1.2}
.slow{color:var(--green)}
.usual{color:var(--rust)}
circle{fill:currentColor;stroke:white;stroke-width:1}
.ci,.trace,.end{fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round}
.end{stroke-width:1.25}
.trace.usual{stroke-dasharray:6 3}
.forest{width:min(100%,620px);margin:.55rem auto 0}
.forest text{font-size:15px}
figcaption,.sources{font-size:.85rem;color:var(--muted);line-height:1.46}
figcaption{margin-top:.34rem}
table{margin:1rem 0 .5rem;width:100%;border-collapse:collapse;font-size:.92rem;line-height:1.4;font-variant-numeric:tabular-nums}
caption{font-weight:600;text-align:left;margin-bottom:.5rem}
td,th{text-align:right;padding:.36rem .4rem;border-bottom:1px solid var(--rule)}
th:first-child{text-align:left}
tbody th{font-weight:400}
thead{color:var(--green);background:var(--wash)}
td{white-space:nowrap}
section:nth-child(2) tbody tr:nth-child(2) *{font-weight:600;color:var(--green)}
.actions{justify-content:flex-start;flex-wrap:wrap;gap:1rem;font-size:.91rem;font-weight:600;margin-top:1.15rem}
.sources p{margin:.22em 0}
@media screen and (max-width:870px){nav{padding-inline:17px}section{box-shadow:none}}
@media screen and (max-width:625px){
 :root{font-size:16px}
 section{padding:22px 16px}
 .plots{grid-template-columns:1fr;margin:auto;max-width:368px}
 h1{font-size:1.64rem}
 .forest text{font-size:18px}
 nav{font-size:.85rem;gap:4px}
 nav label{padding-inline:6px}
 table{font-size:clamp(11px,3.1vw,14px)}
 th,td{padding:.38rem .16rem}
 caption{font-size:.88rem}
 .actions{gap:.6rem}
 .folio,footer{font-size:.74rem}
}
@page{size:A4;margin:15mm 17mm}
@media print {
 :root{font-size:10.8pt;line-height:1.43;background:#fff;print-color-adjust:exact}
 nav,body>input{display:none}
 section{min-height:262mm;border-radius:0;padding:0;margin:0;box-shadow:none;display:flex;flex-direction:column;break-after:page}
 section:last-child{break-after:auto}
 h1{font-size:22pt;margin:.85rem 0 .55rem}
 h2{font-size:14pt;margin-top:1rem}
 section:first-child p{line-height:1.53}
 .lead{font-size:11.4pt;line-height:1.43}
 .formula,.note{margin:.6rem 0}
 .forest{max-width:550px}
 .sources{margin-bottom:1rem}
 .legend{margin:.4rem 0 0}
 footer{margin-top:auto}
 .actions{margin-bottom:1rem}
}
</style></head>
<body>
<input type="radio" id="kr" name="edition" checked>
<input type="radio" id="en" name="edition">
<nav><a href="./">← HWM Research</a><label for="kr">한국어</label><label for="en" lang="en">English</label></nav>
"""


def head(title):
    return _HEAD.replace("{title}", title)
