"""Render the public apartment loading image with the offline WebGL camera."""

import argparse
import base64
import shutil

from home_browser import HERE, launch, room_page
from playwright.sync_api import sync_playwright

OUTPUT = HERE.parent / "pages" / "home.webp"


def render(chromium):
    with sync_playwright() as pw:
        browser = launch(pw, chromium)
        try:
            page = room_page(browser, 640, 400)
            page.evaluate(
                """()=>{
                const canvas=document.getElementById('out');
                window.renderer=HWMStudio.HomeRender.create(canvas,()=>{});
                }"""
            )
            page.wait_for_function("renderer.info().ready && renderer.info().glossy")
            uri = page.evaluate(
                """()=>{
                const s=HWMStudio,canvas=document.getElementById('out');
                const d=s.HomeDay.initial();
                const scene={...s.HomePlayer.initial(), minute:d.start,at:0,data:d.run.data,
                  lights:'auto',sky:'clear',temperature:d.temperature,humidity:d.humidity,air:d.air,
                  opening:0};
                const v=s.HomeRender.camera(canvas.clientWidth,canvas.clientHeight,scene,renderer.rig);
                renderer.render(v,scene);
                const pic=canvas.toDataURL('image/webp',.78);
                if(canvas.getContext('webgl2').getError()||!renderer.info().contact?.frames)
                  throw Error('Room frame incomplete');
                renderer.dispose();
                return pic;
                }"""
            )
            if not uri.startswith("data:image/webp;base64,"):
                raise ValueError("WebP encoder unavailable")
            return base64.b64decode(uri.split(",")[1], validate=True)
        finally:
            browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--chromium", default=shutil.which("chromium") or shutil.which("google-chrome")
    )
    data = render(parser.parse_args().chromium)
    OUTPUT.write_bytes(data)
    print(f"Saved {OUTPUT.name} ({len(data)} bytes)")
