"""Probe hairline continuity and isolate the rear of the head from face paint."""

import json
import shutil

from check_home_dew import EXTRA
from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

PROBE = """
() => {
  const S=HWMStudio, H=S.HomeDay, owner=S.HomeActor;
  const canvas=document.getElementById('out'), gl=canvas.getContext('webgl2');
  const day=H.initial(), camera=S.HomeRender.camera;
  // Keep the geometry, pose, mass, normals and illumination fixed. Move
  // part of the face chart to the nostril. The control sees the change
  // on the cheek. A rear view should see no change at all, even where
  // the moving cap and the simplified skull cross each other.
  let painted=false, builds=0;
  S.HomeActor={...owner,build(state){
    const patches=owner.build(state);
    builds++;
    if(painted)for(const p of patches){
      if(!p.faceChart)continue;
      const q=p.faceChart.slice();
      for(let i=0;i<q.length;i+=6){
        if(Math.abs(q[i])>.04||Math.abs(q[i+2])<.043||q[i+1]<-.079||q[i+1]>.015)continue;
        q[i]=.007;
        q[i+1]=-.043;
      }
      p.faceChart=q;
    }
    return patches;
  }};
  function draw(angle,moving,mark) {
    const target=[-.96,1.616,-2.045];
    const eye=[target[0]+.497*Math.sin(angle),target[1],target[2]+.497*Math.cos(angle)];
    const state={...S.HomePlayer.initial(),p:[-.96,-2],heading:0,yaw:0,pitch:0,sky:'clear',
      at:0,shown:day,data:day.run.data,minute:733,lights:'auto',temperature:22,humidity:50,
      air:1,opening:100,follow:true,windowShot:{eye,target,fov:.51,body:true,detail:!moving}};
    painted=mark;
    // The standing pose is independent of gait phase. Change its cache
    // key to request a new upload. Confirm that it was not reused.
    state.phase=mark?1:0;
    const lens=camera(canvas.clientWidth,canvas.clientHeight,state,room.rig);
    const before=builds;
    room.render(lens,state,moving);
    if(before===builds)throw Error('cached pose');
    const rgb=new Uint8Array(4*canvas.width*canvas.height);
    gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,rgb);
    if(gl.getError()||gl.isContextLost())throw Error('WebGL fault');
    return rgb;
  }
  const rows=[];
  for(const moving of [false,true])for(const angle of [0,.49,Math.PI]){
    const a=draw(angle,moving,false);
    const b=draw(angle,moving,true);
    const w=canvas.width,h=canvas.height;
    let changed=0,high=0,bright=0;
    // Stay away from the reflected face and other windows. Count a
    // quarter-frame rectangle centred on the actual subject.
    for(let y=Math.floor(.25*h);y<.75*h;y++)for(let x=Math.floor(.25*w);x<.75*w;x++){
      const p=(y*w+x)*4;
      const d=Math.max(Math.abs(a[p]-b[p]),Math.abs(a[p+1]-b[p+1]),Math.abs(a[p+2]-b[p+2]));
      high=Math.max(high,d);
      if(d>1)changed++;
      bright+=a[p];
    }
    const view=angle>3?'face':angle?'rear side':'nape';
    const check={view,moving,w,h,changed,high};
    if(bright<w*h*4||(angle>3?changed<100:changed>0))throw Error(JSON.stringify(check));
    rows.push(check);
  }
  return rows;
}
"""


def main():
    with sync_playwright() as pw:
        browser = launch(pw, shutil.which("chromium") or pw.chromium.executable_path)
        try:
            page = room_page(browser, 464, 412)
            for name in EXTRA.split():
                page.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            page.evaluate(
                "window.room=HWMStudio.HomeRender.create(document.getElementById('out'),()=>{});void 0"
            )
            page.wait_for_function(
                "room.info().ready && room.info().glossy", timeout=90000
            )
            print(json.dumps(page.evaluate(PROBE), indent=2))
        finally:
            browser.close()


if __name__ == "__main__":
    main()
