"""Compare incremental overhead lighting with a complete, same-size redraw."""

import json
import shutil

from check_home_dew import EXTRA
from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

PROBE = """
() => {
  const S=HWMStudio, H=S.HomeDay, camera=S.HomeRender.camera;
  const canvas=document.getElementById('out'), gl=canvas.getContext('webgl2');
  const initial=H.initial();
  const rows=[];
  let count=0,data=initial.run.data;
  const frames=[[-.66,1.82],[-.788,1.44],[-.9,1.1],[-1.08,.41],
    [2.157,1.26],[-.96,-2.9],[-.96,-3.52],[-.96,-4.68],[-2.2,-4.35],[-3.85,-4.35]];
  for(const [minute,opening,sky,spread] of [[733,0,'clear',0],[480,100,'clear',0],
        [480,71,'clear',75],[730,71,'rain',75],[906,100,'clear',34],
        [354,0,'clear',0],[1200,0,'snow',0]]){
    const d=H.vent(initial,opening), start=room.info();
    for(let i=0;i<(opening?frames.length:6);i++){
      const state={...S.HomePlayer.initial(),p:frames[i],heading:i*.6,yaw:.1,phase:i*1.478,
        walking:true,target:'walk',fastWalk:true,sky,at:Math.max(0,minute-350),shown:d,minute,lights:'auto',temperature:22,humidity:50,
        air:1,opening,plan:true,follow:true,curtains:spread,breezeTime:i*.37,weatherTime:0};
      function draw(){
        state.data=data;
        const view=camera(canvas.clientWidth,canvas.clientHeight,state,room.rig);
        const then=performance.now();
        room.render(view,state,true);
        const rgb=new Uint8Array(4*canvas.width*canvas.height);
        gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,rgb);
        if(gl.getError()||gl.isContextLost())throw Error('WebGL fault');
        return {rgb,ms:Math.round(performance.now()-then),...room.info()};
      }
      const before=room.info().stripMaps,candidate=draw();
      if(opening && i && candidate.stripMaps!==before)
        throw Error('fast cloth advanced between lighting ticks');
      // A fresh day identity invalidates the retained image even when
      // all of its numerical values match. Keep all light inputs fixed.
      if(i===0){
        if(candidate.planFraction!==1)throw Error('room or weather change left a partial image');
        continue;
      }
      data={...data};
      const full=draw();
      if(full.frames!==candidate.frames+1||full.planFraction!==1)
        throw Error('control did not redraw');
      let peak=0,total=0,maxX=0,maxY=0,bright=0,changes=0;
      for(let j=0;j<full.rgb.length;j+=4){
        const a=candidate.rgb,b=full.rgb;
        const diff=Math.max(Math.abs(a[j]-b[j]),Math.abs(a[j+1]-b[j+1]),Math.abs(a[j+2]-b[j+2]));
        bright+=candidate.rgb[j];
        if(diff>1)changes++;
        if(diff>0)total++;
        if(diff>peak){
          peak=diff;
          maxX=(j/4)%canvas.width;
          maxY=Math.floor((j/4)/canvas.width);
        }
      }
      if(canvas.width*canvas.height<350000)throw Error('low resolution plan');
      if(bright<canvas.width*canvas.height*6)throw Error('empty image');
      if(candidate.planFraction<1)count++;
      rows.push({minute,opening,i,share:Math.round(candidate.planFraction*1000)/1000,ms:candidate.ms,control:full.ms,
         peak,changes,total,maxX,maxY});
    }
    if(room.info().planHits===start.planHits)throw Error('no incremental frames in '+minute);
  }
  if(count<rows.length*.72)throw Error('too few incremental frames');
  return {width:canvas.width,height:canvas.height,count,rows};
}
"""


def main():
    with sync_playwright() as pw:
        browser = launch(pw, shutil.which("chromium") or pw.chromium.executable_path)
        try:
            page = room_page(browser, 1240, 775)
            for name in (EXTRA + " home_breeze").split():
                page.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            page.evaluate(
                "window.room=HWMStudio.HomeRender.create(document.getElementById('out'),()=>{});void 0"
            )
            page.wait_for_function(
                "room.info().ready && room.info().glossy", timeout=90000
            )
            result = page.evaluate(PROBE)
            print(json.dumps(result))
            if any(r["peak"] > 1 for r in result["rows"]):
                raise RuntimeError("Retained plan differs from a full redraw")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
