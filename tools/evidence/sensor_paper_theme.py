"""Shared script-free layout and bilingual labels for sensor reports."""

from html import escape


def pair(ko, en):
    return f'<span lang="ko">{escape(ko)}</span><span lang="en">{escape(en)}</span>'


CSS = """:root{color:#17363d;background:#f7f7f2;font:17px/1.6 Arial,"Noto Sans CJK KR",sans-serif;--teal:#00655a;--orange:#a43d15;--line:#c9d6d1;--dim:#455e62}
*{box-sizing:border-box}
body{max-width:1296px;padding:0 clamp(16px,4vw,60px) 54px;margin:auto;overflow-wrap:anywhere;word-break:keep-all}
a{color:var(--teal);text-underline-offset:4px}
nav,.picker,footer,.legend,.links{display:flex;gap:8px;align-items:center}
nav{height:76px;font-size:.87rem;border-bottom:2px solid var(--teal)}
nav a{margin-right:auto;text-decoration:none;font-weight:bold}
input{position:absolute;width:1px;height:1px;clip-path:inset(50%);margin:0}
label{font-size:.87rem;border-radius:5px;padding:7px 14px;font-weight:bold;color:var(--teal);cursor:pointer}
label:hover{background:#dfebe6}
#ko:checked~nav [for=ko],#en:checked~nav [for=en],#h30:checked~.picker [for=h30],#h60:checked~.picker [for=h60],#h120:checked~.picker [for=h120]{color:white;background:var(--teal)}
#ko:checked~main [lang=en],#en:checked~main [lang=ko],#ko:checked~footer [lang=en],#en:checked~footer [lang=ko],.result{display:none}
#h30:checked~.t30,#h60:checked~.t60,#h120:checked~.t120{display:block}
#ko:focus-visible~nav [for=ko],#en:focus-visible~nav [for=en],#h30:focus-visible~.picker [for=h30],#h60:focus-visible~.picker [for=h60],#h120:focus-visible~.picker [for=h120],a:focus-visible,summary:focus-visible{outline:3px solid var(--orange);outline-offset:4px}
header{padding:44px 0 25px;max-width:980px}
.kicker,.tag{font-size:.77rem;letter-spacing:.07em;font-weight:bold;color:var(--teal)}
h1,h2,figcaption{letter-spacing:-.03em;line-height:1.26;text-wrap:balance}
h1{font-size:clamp(2rem,4.3vw,3.35rem);margin:.36em 0}
h1 [lang=en],h2 [lang=en]{font-family:Georgia,serif;font-weight:normal}
h2{margin:1.55em 0 .5em;font-size:clamp(1.36rem,2.7vw,1.95rem)}
p{margin:.6em 0}
header p{font-size:1.14rem;max-width:870px}
.note,.guide,.secondary,small,footer,.legend,.checks b{font-size:.87rem;color:var(--dim)}
.note{margin-top:1.1em}
.links{margin-top:22px;gap:12px 26px;flex-wrap:wrap}
.links a:first-child{padding:11px 20px;border-radius:5px;background:var(--teal);color:white;text-decoration:none;font-weight:bold}
.picker{gap:4px;border-top:1px solid var(--line);padding:19px 0 10px;flex-wrap:wrap}
.picker>b{margin-right:10px}
.result{font-variant-numeric:tabular-nums}
.forests,.tables,.text{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin:14px 0}
figure,table{border-top:3px solid var(--teal);background:white;margin:0}
figure{padding:22px 24px;--first:94px;--last:155px}
figcaption{font-size:1.26rem;font-weight:700}
.tag{vertical-align:middle;margin-right:14px}
.secondary{margin:.35em 0 1em}
.estimate{display:grid;grid-template-columns:var(--first) 1fr var(--last);align-items:center;border-top:1px solid #e2e9e5;font-size:.95rem}
.estimate b,small{display:block;line-height:1.45}
small{font-size:.74rem}
.gain,.legend b{--tone:var(--teal)}
.loss,.legend strong{--tone:var(--orange)}
.plot{position:relative;height:65px;background:linear-gradient(to right,transparent calc(50% - .6px),#789090 calc(50% - .6px),#789090 calc(50% + .6px),transparent calc(50% + .6px))}
.plot i,.plot b{display:block;position:absolute;top:50%;color:var(--tone);transform:translateY(-50%)}
.plot i{height:11px;border-left:2px solid;border-right:2px solid;background:linear-gradient(currentColor,currentColor) no-repeat center/100% 2px}
.plot b{margin-left:-5px;width:10px;height:10px;background:currentColor;border-radius:50%}
.axis{display:flex;justify-content:space-between;margin:0 var(--last) 0 var(--first);font-size:.72rem;color:var(--dim);border-top:1px solid var(--line)}
.axis span:nth-child(2){position:absolute;left:50%;transform:translateX(-50%)}
.axis{position:relative}
.value{text-align:right;white-space:nowrap}
.value b,.legend strong,.legend b{color:var(--tone)}
.legend{justify-content:center;text-align:center;gap:24px;font-size:.82rem}
.legend b,.legend strong{white-space:nowrap}
.tables{grid-template-columns:repeat(3,minmax(0,1fr));margin:18px 0 26px}
table{font-size:.84rem;border-collapse:collapse;line-height:1.32;width:100%}
caption{text-align:left;font-weight:bold;font-size:1rem;margin-bottom:.55rem}
caption small{display:inline;margin-left:6px;font-weight:normal}
th,td{text-align:right;padding:10px 7px;border-bottom:1px solid #dee6e1;white-space:nowrap}
th:first-child{text-align:left;white-space:normal}
thead th{color:var(--teal)}
th small{font-size:.69rem;font-weight:normal}
tbody tr:nth-child(even){background:#e8f1eb}
summary{color:var(--teal);cursor:pointer;font-weight:bold;padding:.85em 0}
details{border-top:1px solid var(--line)}
.checks b{display:block;margin-bottom:6px}
.text{gap:10px 36px}
.text h3{margin:12px 0 .5em}
.text p{font-size:.96rem}
article{margin-top:3em;border-top:2px solid var(--teal)}
.refs{font-size:.83em;color:var(--dim)}
.refs li{margin:.5em 0}
footer{justify-content:space-between;border-top:1px solid var(--line);padding-top:18px;flex-wrap:wrap;margin-top:2.5em}
@media(max-width:1180px){
 .tables{gap:10px}
 table{font-size:.79rem}
 th,td{padding:10px 4px}
 figure{padding:18px;--first:80px;--last:146px}
}
@media(max-width:1030px){
 body{max-width:800px}
 .forests,.tables,.text{grid-template-columns:1fr}
 .tables{gap:26px}
 table{font-size:.94rem}
 th,td{padding:10px}
 .text{gap:0}
}
@media(max-width:620px){
 :root{font-size:16px}
 nav{height:64px;gap:4px}
 label{padding:8px 10px}
 header{padding:28px 0 16px}
 header p{font-size:1.04rem}
 .links{font-size:.92rem}
 .picker{font-size:.88rem}
 .picker>b{display:block;width:100%}
 .legend{display:grid;grid-template-columns:1fr 1fr;gap:6px;justify-items:start}
 .legend strong{grid-column:2;grid-row:1;justify-self:end}
 .legend>span{grid-column:1/-1;text-align:left}
 figure{padding:16px 14px;--first:0;--last:0}
 .estimate{grid-template-columns:1fr auto;padding-top:12px}
 .site small{display:inline;margin-left:6px}
 .site b{display:inline}
 .value small{font-size:.71rem}
 .plot{grid-column:1/-1;grid-row:2;height:34px}
 table{font-size:clamp(12px,3.45vw,15px)}
 th,td{padding:9px 3px}
}
@media(max-width:370px){
 body{padding:0 12px 30px}
 nav{font-size:.82rem}
 nav label{font-size:.8rem;padding:7px}
 .site small{display:block;margin-left:0}
 .estimate{font-size:.9rem}
 th,td{padding:8px 2px}
 th small{font-size:10px}
}
@page{size:A4;margin:14mm}
@media print{
 :root{font-size:10pt;line-height:1.38;background:white}
 body{padding:0;max-width:none}
 nav,input,.picker,.links,details,footer{display:none}
 header{padding:0 0 10px}
 h1{font-size:24pt}
 h2{font-size:17pt}
 figure{padding:10px;--first:56px;--last:106px}
 .forests,.text{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 .legend{display:flex;gap:10px}
 .estimate{grid-template-columns:var(--first) 1fr var(--last);font-size:9pt;padding:0}
 .plot{grid-area:auto;height:43px;background:none}
 .plot i{background:none}
 .plot i:after{content:"";display:block;border-top:1px solid;position:relative;top:5px}
 .plot b{border:4px solid}
 .plot:before{content:"";position:absolute;left:50%;border-left:1px solid #789090;height:100%}
 small,.value small,th small{font-size:7pt}
 .tables{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
 caption{font-size:9pt}
 table{font-size:7.7pt}
 th,td{padding:6px 2px}
 article{break-before:page;margin-top:0}
 .text p{font-size:10.2pt}
 a{color:inherit}
}
"""
