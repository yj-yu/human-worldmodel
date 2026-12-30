"""Render the social card and loading image directly from the bundled mesh.

Optional authoring tool. It needs Playwright, Chromium with WebGL2 and
Noto Sans CJK KR. Pages publishes the reviewed renders directly.
"""

from __future__ import annotations

import argparse
import base64
from pathlib import Path

from playwright.sync_api import sync_playwright

from human_worldmodel.studio3d import build_studio_html, build_studio_payload

CARD = """<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<style>
* { box-sizing:border-box }
body {
  margin:0; width:1200px; height:630px; overflow:hidden;
  background:radial-gradient(ellipse 45% 105% at 71% 48%, #254859 0%, #112431 49%, #091420 91%);
  font-family:"Noto Sans CJK KR",sans-serif; color:#f3f7f6;
}
body::before {content:"";position:absolute;inset:0;
  background:linear-gradient(#77dcf50c 1px,transparent 1px),linear-gradient(90deg,#77dcf50c 1px,transparent 1px);
  background-size:46px 46px;mask-image:linear-gradient(to left,black,black 30%,transparent 80%)}
header { position:absolute; top:55px; left:56px; display:flex; align-items:center; gap:12px;
  font:30px Arial,sans-serif; letter-spacing:-1px }
header svg { width:49px; height:49px; color:#81e6cf }
h1 { position:absolute; top:164px; left:60px; margin:0; letter-spacing:-6px; font-size:93px;
  line-height:1.2; font-weight:700 }
h1 span { color:#87ebd4; font:700 100px Arial,sans-serif;letter-spacing:-4px }
p { position:absolute; left:66px; bottom:119px; margin:0; display:flex; align-items:center;
  gap:14px; font-size:25px; letter-spacing:-.7px; color:#c9dbe5 }
p i { width:5px; height:5px; background:#81e6cf; border-radius:50% }
footer {position:absolute;left:67px;bottom:43px;font-size:14px;color:#8daaba}
img { position:absolute; width:700px; height:630px; top:0;left:495px;filter:drop-shadow(0 18px 16px #0004) }
#lines { position:absolute; inset:0; width:1200px; height:630px; }
section { position:absolute; display:grid;gap:3px;padding:12px 18px;width:143px;font-size:17px;
  border:1px solid #62869980;border-radius:14px;background:#0d2030de;color:#c7dce8 }
section div {font:16px Arial,sans-serif;color:#acc0cf}
section b {font-size:34px;color:white}
section.heartrate {left:1012px;top:157px}
section.glucose {left:549px;top:379px}
section small {color:var(--ink);font-weight:600;font-size:16px}
</style>
<header><div>Human <strong>Worldmodel</strong></div></header>
<h1><span>3D</span> 전신<br>시뮬레이터</h1>
<p>8개 레이어<i></i>27개 지표<i></i>시간별 변화</p>
<footer>모의 데이터 · BodyParts3D © The Database Center for Life Science · CC BY 4.0</footer>
<img alt="3D 전신의 상체와 장기">
<svg id="lines"></svg>
<section class="heartrate">심박수<div><b></b> bpm</div><small></small></section>
<section class="glucose">혈당<div><b></b> mg/dL</div><small></small></section>
</html>"""


def render(output: Path, chromium: str | None) -> None:
    payload = build_studio_payload(None, mode="standalone_export", days=3)
    html = build_studio_html(payload, standalone=True)
    with sync_playwright() as engine:
        browser = engine.chromium.launch(
            executable_path=chromium,
            args=["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        page = browser.new_page(
            viewport={"width": 1440, "height": 900}, device_scale_factor=2, reduced_motion="reduce"
        )
        page.set_default_timeout(60_000)
        url = "http://127.0.0.1/studio.html"

        def serve(route):
            if route.request.url == url:
                route.fulfill(body=html, content_type="text/html; charset=utf-8")
            else:
                route.abort()

        page.route("**/*", serve)
        page.goto(url + "#world")
        page.wait_for_selector("#w-surface canvas:visible")
        art = page.evaluate("""() => {
            const host = document.body.appendChild(document.createElement('div'));
            host.style.cssText = 'position:absolute;width:700px;height:630px';
            const B = HWMStudio.Body;
            const scene = B.create(host, {pixels:2000000});
            if (!scene.info().backend.startsWith('WebGL')) throw Error('Requires WebGL 2');
            const view = {...B.initialView(), yaw:-.28, zoom:2.12, y:-.478};
            const {project} = scene.draw(view);
            const canvas = host.querySelector('canvas');
            function point(k,id) {
                const pin = document.querySelector('#w-pins [data-w="metric-'+k+'"]');
                return [project(scene.find(id).bounds.center), pin.querySelector('b').textContent,
                        pin.querySelector('.w-diff').textContent];
            }
            const result = {
                image: canvas.toDataURL(),
                logo: document.querySelector('.w-brand svg').outerHTML,
                hr: point('hr','FJ2428'), glucose: point('glucose','FJ2564')
            };
            host.style.cssText='position:absolute;width:114px;height:222px';
            scene.draw();
            result.preview = canvas.toDataURL('image/webp',.84).split(',')[1];
            return result;
        }""")
        page.close()
        body_path = output.with_name("whole.webp")
        if output.resolve() == Path(__file__).resolve().with_name("atlas.jpg"):
            body_path = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets/whole.webp"
        body_path.write_bytes(base64.b64decode(art.pop("preview"), validate=True))
        card = browser.new_page(viewport={"width": 1200, "height": 630})
        card.set_content(CARD)
        card.evaluate("""async ({image,logo,hr,glucose}) => {
            document.querySelector('header').insertAdjacentHTML('afterbegin', logo);
            const body = document.querySelector('img');
            body.src = image;
            await Promise.all([body.decode(), document.fonts.ready]);
            function draw(selector, [[x,y],reading,delta], tone, right) {
                const node = document.querySelector(selector);
                node.querySelector('b').textContent = reading;
                node.querySelector('small').textContent = delta;
                node.style.setProperty('--ink',tone);
                const {left,top,width,height} = node.getBoundingClientRect();
                const X = left + (right ? 0 : width), Y = top + height / 2;
                x+=495;
                document.querySelector('#lines').insertAdjacentHTML('beforeend',
                    '<g stroke="'+tone+'" fill="none"><path stroke-width="1.5" d="M'+X+' '+Y+'H'+
                    (x+X)/2+'L'+x+' '+y+'"/><circle cx="'+x+'" cy="'+y+'" r="11"/><circle fill="'+
                    tone+'" cx="'+x+'" cy="'+y+'" r="4"/></g>');
            }
            draw('.heartrate',hr,'#ff8796',true);
            draw('.glucose',glucose,'#ffbd6e',false);
        }""", art)
        card.screenshot(path=output, type="jpeg", quality=94)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", help="Use a system Chromium binary instead of Playwright's")
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("atlas.jpg"))
    options = parser.parse_args()
    render(options.output, options.chromium)
