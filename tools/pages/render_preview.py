"""Render the Pages link preview locally from the synthetic Studio.

Optional authoring tool. It needs Playwright, Chromium with WebGL2 and
Noto Sans CJK KR. The Pages workflow publishes the reviewed JPEG directly.
"""

from __future__ import annotations

import argparse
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
  background:radial-gradient(ellipse 53% 80% at 74% 48%, #2b414c 0%, #13242e 52%, #09131b 95%, #070f16);
  font-family:"Noto Sans CJK KR",sans-serif; color:#f3f7f6;
}
header { position:absolute; top:55px; left:57px; display:flex; align-items:center; gap:13px;
  font:28px Arial,sans-serif; letter-spacing:-1px }
svg { width:49px; height:49px; color:#81e6cf }
h1 { position:absolute; top:179px; left:64px; margin:0; letter-spacing:-6px; font-size:104px;
  line-height:1.17; font-weight:700 }
h1 span { color:#8ce9d3; font:600 110px Arial,sans-serif; letter-spacing:-5px }
p { position:absolute; left:68px; bottom:77px; margin:0; display:flex; align-items:center;
  gap:19px; font-size:24px; font-weight:400; letter-spacing:-.6px; color:#bed1d7 }
p i { width:4px; height:4px; background:#83a3ac; border-radius:50% }
img { position:absolute; width:825px; top:calc(50% - 18px); left:414px; transform:translateY(-50%);
  filter:drop-shadow(0 22px 20px #0004) }
</style>
<header><div>Human <strong>Worldmodel</strong></div></header>
<h1><span>3D</span> 인체<br>아틀라스</h1>
<p><span></span><i></i>한국어 / English</p>
<img alt="피부 단면">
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
        page.goto(url + "#system-integumentary")
        page.wait_for_selector(".callout[data-key=skin-sweat]:visible")
        art = page.evaluate("""() => {
            const app = window.__HWM_STUDIO_API__;
            if (!app.isWebGL2Ready() || !app.explorer.isSkinStudy()) throw Error('Skin study required');
            app.setAnimationPaused(true);
            app.renderFrameNow(0.5);
            return {
                image: document.querySelector('#hwm-gl-canvas').toDataURL(),
                logo: document.querySelector('.identity > svg').outerHTML,
                count: Object.keys(window.HWMStudio.AtlasData.chapterImages).length
            };
        }""")
        page.close()
        card = browser.new_page(viewport={"width": 1200, "height": 630})
        card.set_content(CARD)
        card.evaluate("""async ({image,logo,count}) => {
            document.querySelector('header').insertAdjacentHTML('afterbegin', logo);
            document.querySelector('p span').textContent = count + '개 장면';
            const skin = document.querySelector('img');
            skin.src = image;
            await Promise.all([skin.decode(), document.fonts.ready]);
        }""", art)
        card.screenshot(path=output, type="jpeg", quality=94)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", help="Use a system Chromium binary instead of Playwright's")
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("atlas.jpg"))
    options = parser.parse_args()
    render(options.output, options.chromium)
