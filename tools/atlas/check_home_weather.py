"""Exercise both faces of the sliding glass and retained weather offline."""

import argparse
import json
import shutil

from check_home_dew import EXTRA
from home_browser import ASSETS, launch, room_page
from playwright.sync_api import sync_playwright

PROBE = """
async () => {
 const S=HWMStudio, H=S.HomeDay, canvas=document.getElementById('out');
 const room=window.weatherRoom, gl=canvas.getContext('webgl2');
 const day=H.initial();
 const w=canvas.clientWidth,h=canvas.clientHeight;
 const cases=[
   ['street','snow',[-.96,1.56,-4.79],[-.94,1.24,-6.64]],
   ['street','rain',[-.96,1.56,-4.79],[-.94,1.24,-6.64]],
   ['tile','rain',[-.965,1.51,-4.54],[-.96,.45,-4.575]],
   ['tile','snow',[-.965,1.51,-4.54],[-.96,.45,-4.575]],
   ['pot','rain',[-1.85,1.51,-4.21],[-2.85,.81,-5.06]],
   ['rail','snow',[-1.85,1.51,-4.21],[-2.85,.81,-5.06]],
   ['inside','rain',[-.96,1.48,-5.08],[-.74,1.23,-3.1]],
   ['inside','snow',[-.96,1.48,-5.08],[-.74,1.23,-3.1]],
   ['clear','clear',[-.96,1.56,-4.79],[-.94,1.24,-6.64]],
 ];
 const results=[];
 function read(){
   const bytes=new Uint8Array(canvas.width*canvas.height*4);
   gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
   if (gl.getError()||gl.isContextLost()) throw Error('WebGL fault');
   return bytes;
 }
 for(const [place,sky,eye,target] of cases){
   const state={...S.HomePlayer.initial(),p:[eye[0],eye[2]],sky,at:0,shown:day,data:day.run.data,minute:733,
       lights:'auto',temperature:22,humidity:44,air:1,opening:100,dewdrops:[0,0,0],weatherTime:1.34,
       windowShot:{eye,target,fov:1.09}};
   const view=S.HomeRender.camera(w,h,state,room.rig);
   const before=room.info();
   room.render(view,state,false);
   const a=read();
   const info=room.info();
   if(sky==='clear'){
     if(info.streetWeather||info.weatherMotion||room.animateWeather(2))throw Error('dry scene');
     continue;
   }
   if (!info.streetWeather||!info.weatherMotion||info.showers!==before.showers+1)
     throw Error('missing weather '+JSON.stringify(info));
   const interiors=place==='inside',floor=place==='tile';
   if(!!info.wetFloor!==((floor||place==='pot')&&sky==='rain'))throw Error('unexpected floor pass '+place);
   const glass=room.glassProbe();
   if (interiors) {
     if(info.reflectedViews<=before.reflectedViews||!S.HomeWindows.visible(view).some(b=>b.exterior))
       throw Error('no outward reflection');
     const glazed=x=>glass(...view.project([x,1.53,-3.791]).slice(0,2),0);
     if(glazed(-.95)||!glazed(-.24))throw Error('gap or overlapping glass');
   }else if(place==='street'&&info.windows)throw Error('window behind the camera');
   async function next(t) {
     const count=room.info().showers;
     for(let i=0;i<80;i++) {
       await new Promise(resolve=>requestAnimationFrame(resolve));
       if(!room.animateWeather(t))throw Error('stopped on the balcony');
       if(room.info().showers>count)return read();
     }
     throw Error('weather stalled');
   }
   const b=await next(1.67),again=await next(1.34);
   if(info.frames!==room.info().frames)throw Error('unexpected full scene render');
   let changed=0,rewind=0,gap=0,leak=0,guard=0,bleed=0,wet=0,rings=0,dry=0,sheltered=0;
   const W=canvas.width,Ht=canvas.height;
   for(let k=0;k<a.length;k+=4){
     let d=0;
     for(let i=k;i<k+3;i++){
       d=Math.max(d,Math.abs(a[i]-b[i]));
       rewind=Math.max(rewind,Math.abs(a[i]-again[i]));
     }
     if(d>4)changed++;
     if(!interiors&&!floor&&place!=='rail'&&place!=='pot')continue;
     const u=(k/4%W+.5)*w/W,v=(1-(Math.floor(k/(W*4))+.5)/Ht)*h;
     const {origin:o,direction:r}=view.ray(u,v);
     if(place==='pot'){
       const t=(-4.8365-o[2])/r[2],x=o[0]+t*r[0],y=o[1]+t*r[1];
       if(t>0&&Math.abs(x+3.23)<.28&&y>.092&&y<.315){
         guard++;
         if(d>2)bleed++;
       }
       continue;
     }
     if(floor){
       if(r[1]<-.01){
         const t=-o[1]/r[1],x=o[0]+t*r[0],z=o[2]+t*r[2];
         if(x>-2.37&&x<.31&&z< -4.82&&z> -5.26){
           wet++;
           if(d>2)rings++;
         }
         if(x>-2.37&&x<.31&&z> -4.019&&z< -3.905){
           dry++;
           if(d>2)sheltered++;
         }
       }
       continue;
     }
     const z=interiors?-3.791:-5.35,t=(z-o[2])/r[2];
     const x=o[0]+t*r[0],y=o[1]+t*r[1];
     if(t<=0)continue;
     if(interiors && x> -1.27&&x<-.61&&y>.4&&y<2.1){
       gap++;
       if(d>2)leak++;
     }
     if(!interiors&&Math.abs(y-1.094)<.011&&Math.abs(x)<4.4){
       guard++;
       if(d>2)bleed++;
     }
   }
   const row={place,sky,width:W,height:Ht,changed,rewind,gap,leak,guard,bleed,wet,rings,dry,sheltered};
   if(floor&&(wet<500||dry<200||sheltered||(sky==='rain'?rings<20:rings>0)))throw Error(JSON.stringify(row));
   if(rewind>1||leak||(interiors?gap<300:!floor&&changed<180)||
      ((place==='rail'||place==='pot')&&(guard<100||bleed>guard*.01)))throw Error(JSON.stringify(row));
   results.push(row);
 }
 return results;
}
"""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = launch(pw, args.chromium or pw.chromium.executable_path)
        try:
            page = room_page(browser, 660, 406)
            for name in EXTRA.split():
                page.add_script_tag(path=ASSETS / f"hwm_{name}.js")
            page.evaluate(
                "window.weatherRoom=HWMStudio.HomeRender.create(document.getElementById('out'),()=>{});void 0"
            )
            page.wait_for_function(
                "weatherRoom.info().ready && weatherRoom.info().glossy", timeout=90000
            )
            print(json.dumps(page.evaluate(PROBE), indent=2))
        finally:
            browser.close()


if __name__ == "__main__":
    main()
