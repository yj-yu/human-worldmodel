/* Transparent window panes use the same metre coordinates as HomeRoom.
 * Reflect the room before drawing the real lens. Only the paths through
 * visible glass receive precipitation. No particles enter the simulation. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const banks = S.HomeMap.glazing;
  const offset = (percent) => (S.HomeMap.sash.travel * percent) / 100;
  // A second pair of rails in front of the fixed mullions, with a recessed
  // reveal, a brushed pull, end caps and two countersunk fasteners.
  function sash(percent) {
    const { origin, end, y, track, pull } = S.HomeMap.sash;
    const m = S.HomeMesh.create();
    const { box, rod } = m,
      { metal, chrome } = S.HomeMesh.Mat;
    const width = end - origin,
      ink = 0x353637,
      gun = 0x686762,
      edge = 0xbab6ab;
    const x = origin + offset(percent);
    m.part(4, () =>
      m.group(x, 0, track, 0, () => {
        for (const side of [0, width]) {
          box(side, 1.264, 0, 0.05, 2.258, 0.054, ink, metal, 0.003, 1);
          box(side + 0.002, 1.264, 0.028, 0.037, 2.253, 0.007, gun, metal, 0.002, 1);
          box(side - 0.014, 1.264, 0.032, 0.004, 2.249, 0.002, edge, chrome);
        }
        for (const level of [0.169, 2.363]) {
          box(width * 0.5, level, 0, width - 0.05, 0.047, 0.048, ink, metal);
          box(width * 0.5, level + 0.011, 0.024, width - 0.05, 0.005, 0.004, edge, metal);
        }
        box(0, y, 0.037, 0.044, 0.365, 0.014, 0x211f1d, metal, 0.006);
        box(0, y, 0.046, 0.04, 0.359, 0.01, 0xa18b67, metal, 0.004);
        for (const k of [-1, 1]) {
          const a = y + k * 0.126;
          rod([0, a, 0.047], [0, a, 0.116], 0.014, 0x8e7858, metal, 16, 0.011);
          rod([0, a, 0.05], [0, a, 0.058], 0.017, 0x4b4135, metal, 16);
          rod([0, a, 0.105], [0, a, 0.114], 0.012, 0xe3c490, metal, 16);
          const b = y + k * 0.16;
          rod([0, b, 0.051], [0, b, 0.053], 0.0041, 0x514b42, metal, 12);
          box(0, b, 0.053, 0.0049, 0.001, 0.001, 0x211e1b, metal);
        }
        const c = 0xd6b787;
        m.post(0, y - 0.156, pull, 0.014, 0.312, c, metal, 20);
        for (const k of [-1, 1]) {
          m.ball(0, y + k * 0.156, pull, 0.014, 0.008, 0.014, c, metal, 16);
          m.post(0, y + k * 0.145 - 0.0015, pull, 0.0146, 0.003, ink, metal, 20);
        }
      }),
    );
    return m.patches;
  }
  // Compare the sight line at the fixed plane and the inner track.
  // Keep blowing rain visible through the gap, without wetting the air.
  const tracks = `uniform vec4 uTrack; // fixed left, right, inner depth and travel
float panelX(vec2 glassXZ){
 float dz=glassXZ.y-uEye.z;
 return abs(dz)<.0001?glassXZ.x:uEye.x+(glassXZ.x-uEye.x)*(uTrack.z-uEye.z)/dz;
}
`;
  function visible({ eye, vp }) {
    const list = [];
    for (const bank of banks) {
      const delta = eye[bank.axis] - bank.at;
      // A visitor can stand on either side of the living-room glass.
      // The west face has no walkable exterior.
      if (Math.abs(delta) <= 0.02 || (delta < 0 && bank.axis !== 2)) continue;
      const region = S.HomeVisibility.aperture({ eye, vp }, bank);
      if (region) list.push({ ...bank, region, exterior: delta < 0 });
    }
    return list;
  }
  function reflect(view, { axis, at }) {
    const { Mat4 } = S.Math;
    const transform = Mat4.identity(),
      eye = view.eye.slice();
    transform[axis * 5] = -1;
    transform[12 + axis] = at * 2;
    eye[axis] = at * 2 - eye[axis];
    const vp = Mat4.multiply(view.vp, transform);
    return { eye, vp, inv: Mat4.invert(vp) };
  }
  const vertex = `#version 300 es
precision highp float;
uniform mat4 uVP;
uniform vec4 uRect;
uniform vec2 uWall;
out vec3 pos;
void main(){
 vec2 uv=vec2(gl_VertexID%2,gl_VertexID/2);
 vec2 p=mix(uRect.xy,uRect.zw,uv);
 pos=uWall.x==1.?vec3(p.x,uWall.y,p.y):uWall.x>.5?vec3(p,uWall.y):vec3(uWall.y,p.y,p.x);
 gl_Position=uVP*vec4(pos,1.);
}
`;
  const glass = `#version 300 es
precision highp float;
in vec3 pos;
uniform sampler2D uReflected;
uniform vec3 uEye,uLight;
uniform vec2 uWall,uSize;
uniform float uMask,uEnabled;
${tracks}
out vec4 colour;
void main(){
 if(uWall.x==1.){colour=vec4(0.,0.,1.,1.);return;}
 bool north=uWall.x>.5;
 float rail=panelX(pos.xz);
 bool gap=north && uTrack.w>0. && pos.x>uTrack.x && pos.x<uTrack.y && (rail<uTrack.x+uTrack.w || rail>uTrack.y+uTrack.w);
 if(uMask>.5){colour=north?vec4(1,0,gap?1:0,1):vec4(0,1,0,1);return;}
 if(gap)discard;
 vec3 dir=normalize(uEye-pos);
 float grazing=1.-abs(uWall.x>.5?dir.z:dir.x);
 float fresnel=grazing*grazing*grazing*grazing;
 vec2 uv=gl_FragCoord.xy/uSize;
 vec3 inside=texture(uReflected,uv).rgb;
 // At night a lit interior dominates the darker view outside. A second
 // faint offset image models the far interface of a double-glazed pane.
 vec2 off=(uWall.x>.5?dir.xy:dir.zy)*vec2(.002,.003);
 inside=mix(inside,texture(uReflected,uv+off).rgb,.19);
 float night=(1.-uLight.x)*(.21+.79*uLight.z);
 bool reverse=north && uEye.z<uWall.y;
 float k=(reverse?.037+.169*uLight.x:.068+.343*night)+.49*fresnel;
 if(north && uTrack.w>0. && pos.x>uTrack.y && rail<uTrack.y+uTrack.w)k=1.-(1.-k)*(1.-.77*k);
 vec3 tint=vec3(.56,.73,.815)*(.185+.84*uLight.x);
 colour=vec4(mix(tint,inside,.91*uEnabled),min(.82,k)*(.42+.58*uEnabled));
}
`;
  const shower = `#version 300 es
precision highp float;
in vec3 ray;
uniform vec3 uEye,uLight;
uniform sampler2D uBase,uVisible,uPool;
uniform vec4 uPoolRect;
uniform vec2 uSize;
uniform float uSeconds,uSnow,uField;
${tracks}
out vec4 colour;
float rand(vec2 id){
 vec3 p=fract(id.xyx*vec3(.1031,.1030,.0973));
 p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
// Parallel sheets measured outside the glass. The offset ray maintains
// depth parallax when walking past the window. Each column drifts through
// cells at a different speed so the paths never wrap in synchrony.
float fall(vec2 p, float layer, float pixel, float time){
 float snow=uSnow;
 float cell=mix(.298,.364,snow)+layer*.073;
 p.x+=p.y*mix(.18,.32,snow);
 if(snow>.5) p.x+=.06*sin(p.y*2.4+time*1.6+layer);
 vec2 q=p/cell;
 float column=rand(vec2(floor(q.x),layer+51.3));
 q.y+=mix(4.7,.87,snow)*time*(.82+.39*column)/cell;
 vec2 id=floor(q)+vec2(79.*layer,9.);
 vec2 f=fract(q)-.5;
 float size=rand(id+19.1);
 f.x-=(rand(id)-.5)*.8;
 f.y-=(rand(id+.75)-.5)*.61;
 f*=cell;
 float r=mix(.0018,.0089,snow)*(.51+.91*size);
 float h=mix(.037+.03*size,.001,snow);
 float aa=max(pixel*.61,.0009);
 float d=length(vec2(f.x,max(0.,abs(f.y)-h)));
 float a=1.-smoothstep(max(.0,r-aa),r+aa,d);
 return a*min(1.,r/aa)*(.5+.5*size);
}
// A pressed bead bends the city and the room behind it. Near the bottom
// the air/glass boundary creates a dark rim and a small catchlight.
vec4 drops(vec2 p,float cell,float seed,float px,float sec,float moving){
 float strip=floor(p.x/cell);
 float fall=rand(vec2(strip,seed+15.));
 float motion=moving*(sec*(.025+.058*fall)+fall*2.31);
 p.y+=motion+.008*moving*sin(sec*2.+fall*9.);
 vec2 q=p/vec2(cell,cell*(1.+1.9*moving));
 vec2 id=floor(q)+seed;
 float a=rand(id),b=rand(id+.432);
 vec2 f=(fract(q)-.5)*vec2(1.,1.+1.9*moving);
 f.x-=(a-.5)*.79;
 f.y-=moving<.5?(b-.5)*.76:-.58;
 f.x+=.018*sin(p.y*83.+strip*6.)*moving;
 float r=.016+.062*pow(rand(id+4.786),2.);
 r+=.016*moving;
 vec2 n=f/r;
 n.y*=1.-moving*.4;
 float d=length(n);
 float aa=clamp(px/cell/r,.095,2.6);
 float body=1.-smoothstep(max(.0,1.-aa*.6),1.+aa*.6,d);
 float light=1.-smoothstep(.02,.31+aa*.43,length(n-vec2(-.14,.5)));
 float edge=smoothstep(.55,1.,d);
 float gain=(light*.62-.17*edge-.17*n.y)*body;
 if(moving>.5){
   float trail=1.-smoothstep(.002,.016+px/cell,abs(f.x));
   gain+=.084*trail*smoothstep(.03,.12,f.y)*(1.-smoothstep(.12,1.34,f.y));
 }
 float coverage=min(1.,1.43/aa);
 return vec4(n*body,gain,body)*coverage;
}
// The inside surface is in metres. A fixed set of nucleation sites
// grows with local water, independent of the outdoor weather clock.
uniform vec3 uDew;
uniform sampler2D uTowel;
uniform bool uWiped;
uniform vec4 uSheet[3];
// The touched surface moves in the exact same local coordinates as
// the beads. Pane occlusion and the outdoor weather remain independent.
float coverage(vec2 p,bool north){
 if(!uWiped)return 1.;
 int i=north?(p.x>1.96?2:0):1;
 vec4 box=uSheet[i];
 vec2 q=(p-box.xy)/(box.zw-box.xy);
 if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.))))return 1.;
 return texture(uTowel,vec2(q.x,(q.y+float(i))/3.)).r;
}
uniform float uPixelScale;
float fogNoise(vec2 p){
 vec2 i=floor(p), u=fract(p);
 u=u*u*(3.-2.*u);
 return mix(mix(rand(i),rand(i+vec2(1,0)),u.x),
            mix(rand(i+vec2(0,1)),rand(i+1.),u.x),u.y);
}
vec4 pearl(vec2 p,float cell,float seed,float px,float film){
 vec2 q=p/cell;
 vec2 id=floor(q)+seed, f=fract(q)-.5;
 vec2 r=vec2(rand(id),rand(id+9.71));
 f-=(r-.5)*.672;
 float age=rand(id+42.378);
 float size=rand(id+15.21);
 float radius=.122*(.36+1.14*size*size)*pow(clamp((film-.65*age)/8.,0.,2.9),.3333);
 radius=max(radius,.00001);
 // A little weight at the foot of each bead, and a tight contact rim.
 float elongation=1.+.35*size*size*smoothstep(.067,.186,radius);
 f.y+=radius*(elongation-1.);
 vec2 n=f/radius;
 n.y/=elongation;
 n.x*=clamp(1.+.097*n.y,.83,1.21);
 float d=length(n);
 float aa=clamp(px/(cell*radius),.07,3.);
 float coverage=1.-smoothstep(max(0.,1.-aa*.51),1.+aa*.51,d);
 coverage*=min(1.,2.12/aa)*smoothstep(0.,.03,radius);
 return vec4(n/max(1.,d),coverage,min(1.,.33*aa));
}
vec3 rill(vec2 p,float film,float px){
 float cell=.093;
 float id=floor(p.x/cell);
 float seed=rand(vec2(id,75.17));
 float centre=.21+.56*rand(vec2(58.,id));
 float start=1.05+1.28*rand(vec2(11.,id));
 float travel=max(0.,film-5.-14.*seed)*(.027+.063*seed);
 float tip=start-travel;
 float dx=(fract(p.x/cell)-centre)*cell+
    .0016*sin(p.y*39.+id)+.00066*sin(p.y*89.-id)+.00053*sin(p.y*133.+seed);
 float span=smoothstep(tip-.006,tip+.002,p.y)*(1.-smoothstep(start-.06,start,p.y));
 float gain=smoothstep(0.,.023,travel);
 float wash=1.-smoothstep(.0011,.0057+px,abs(dx));
 float line=(1.-smoothstep(.0001,.00054+px,abs(abs(dx)-.0031)))*min(1.,.002/px);
 return vec3(span*gain*wash,span*gain*line,
    gain*(1.-smoothstep(.0019,.0045+px,length(vec2(dx,.531*(p.y-tip))))));
}
float paneMask(vec2 uv,bool north){
 vec3 m=texture(uVisible,uv).rgb;
 return north?max(0.,m.x-m.z):m.y;
}
// Scatter across a small solid angle, rejecting taps that hit the open
// sash, sill, frames, leaves or a person closer to the camera.
vec3 diffusePane(vec2 uv,vec3 origin,float radius,bool north,float phase){
 vec3 sum=origin;
 float weight=1.;
 vec2 d=vec2(cos(phase),sin(phase));
 for(int j=0;j<12;j++){
   vec2 p=uv+radius*d*sqrt((float(j)+.5)/12.)/uSize;
   float w=paneMask(p,north);
   sum+=w*texture(uBase,p).rgb;
   weight+=w;
   d=mat2(-.73737,.67549,-.67549,-.73737)*d;
 }
 return sum/weight;
}
vec3 condensation(vec3 base,vec2 uv,vec2 p,float film,float px,bool north){
 vec2 extent=north?(p.x<1.96?vec2(-4.51,.082):vec2(2.36,1.18)):vec2(-.12,1.09);
 float width=north?(p.x<1.96?1.515:1.155):.645;
 float end=north?2.45:2.01;
 float border=min(min(end-p.y,p.y-extent.y),(.5-abs(fract((p.x-extent.x)/width)-.5))*width);
 float edge=1.-smoothstep(.014,.233,border);
 float mottled=.58*fogNoise(p*6.)+.31*fogNoise(p*24.)+.11*fogNoise(p*67.);
 float local=film*(.445+1.07*mottled+.516*edge);
 float amount=1.-exp(-.193*local);
 float grain=rand(floor(p*613.))-.5;
 vec3 stream=rill(p,film,px);
 float cover=amount*(1.-.86*stream.x);
 float radius=clamp((.018+.047*cover)/uPixelScale*uSize.y,1.,42.);
 vec3 haze=diffusePane(uv,base,radius,north,mottled*3.+grain*.097);
 float grey=dot(haze,vec3(.26,.64,.1));
 float light=.16+.8*uLight.x+.095*uLight.z;
 vec3 cooler=mix(vec3(grey),haze,.45)*.61+vec3(.34,.377,.412)*light;
 vec3 mist=mix(base,cooler,min(.99,cover*1.12));
 mist+=cover*light*(.037*grain+.085*(mottled-.5));
 // Three levels share the same local liquid supply. Pixel coverage
 // softens sub-pixel beads, preserving the broad haze from across the room.
 vec4 b=pearl(p,.026,36.7,px,local);
 vec4 a=pearl(p+.008,.0117,3.08,px,local*.725);
 if(a.z>b.z)b=a;
 if(px<.002){
    a=pearl(p-.003,.0048,7.17,px,local*.623);
    if(a.z>b.z)b=a;
 }
 float opacity=b.z*(1.-stream.x);
 vec2 n=b.xy;
 vec2 bend=uv-n*vec2(.050,.066)/uPixelScale*vec2(uSize.y/uSize.x,1.);
 vec3 lens=mix(base,texture(uBase,bend).rgb,paneMask(bend,north));
 float aa=b.w;
 float rim=smoothstep(.56,1.,length(n));
 float glint=1.-smoothstep(.02,.25+.24*aa,length(n-vec2(-.25,.51)));
 float caustic=1.-smoothstep(.07,.32+.22*aa,length((n+vec2(-.14,.59))*vec2(.49,1.)));
 vec3 water=mix(mist,lens,.672-.315*aa)*(.97-.328*rim-.084*n.y);
 water+=(glint*.72+caustic*.233)*light*vec3(1.,.988,.923);
 mist=mix(mist,water,opacity);
 mist+=(.145*stream.y+.19*stream.z)*light;
 return mist;
}
// An impact grows into a damped ring train. Phase and centre stay in
// tile coordinates while the lens moves. Taper each cell at its edges.
vec3 impact(vec2 p,float time){
 vec2 id=floor(p);
 float t=time*.833+rand(id+7.12);
 id+=floor(t)*vec2(-41.,25.);
 float age=fract(t);
 vec2 centre=(vec2(rand(id+1.91),rand(id+27.))-.5)*.34;
 vec2 d=fract(p)-.5-centre;
 float r=length(d);
 float x=r-age*.537;
 float wave=sin(x*124.)*exp(-x*x*220.)*smoothstep(.0,.04,age)*
   (1.-smoothstep(.12,.79,age))*(1.-smoothstep(.263,.327,r));
 return vec3(wave*d/max(.001,r),abs(wave));
}
float damp(vec2 at){
 vec2 i=floor(at),a=fract(at);a=a*a*(3.-2.*a);
 return mix(mix(rand(i),rand(i+vec2(1,0)),a.x),mix(rand(i+vec2(0,1)),rand(i+1.),a.x),a.y);
}
vec3 porcelain(vec3 base,vec2 uv){
 vec3 v=normalize(ray);
 vec2 p=uEye.xz+v.xz*((.002-uEye.y)/min(-.005,v.y));
 vec2 tile=(p-vec2(.12,-3.83))/vec2(.382,.37);
 float joint=min(abs(fract(tile.x+.5)-.5),abs(fract(tile.y+.5)-.5));
 float height=max(-p.y-3.83,abs(p.x-.12)-3.67);
 float pool=.58*damp(p*5.661)+.34*damp(p*16.48)+.08*damp(p*81.);
 float wet=smoothstep(.423,1.31,height+.87*(pool-.5));
 wet*=.42+.58*smoothstep(.241,.639,pool);
 float glaze=wet*smoothstep(.001,.026,joint);
 vec3 ripple=impact(p*3.18,uSeconds)+impact(p.yx*4.17,uSeconds*1.237).yxz;
 vec2 drift=vec2(damp(p*126.),damp(p*93.653))-.5;
 float graz=pow(1.-abs(v.y),4.);
 vec2 shift=(drift*1.37+ripple.xy*4.42*glaze)/uSize;
 vec2 radius=vec2(1.35,2.3)*(.94-.51*glaze)/uSize;
 vec2 at=clamp(uv+shift,uPoolRect.xy,uPoolRect.zw);
 vec3 ref=texture(uPool,at).rgb*.38;
 ref+=(texture(uPool,at+radius).rgb+texture(uPool,at-radius).rgb+
        texture(uPool,at+vec2(radius.x,-radius.y)).rgb+texture(uPool,at+vec2(-radius.x,radius.y)).rgb)*.155;
 float coat=(.12+.71*graz)*(.11+.89*glaze);
 vec3 image=mix(base*(1.-.126*glaze),ref,min(.64,coat+glaze*.25));
 return image+.073*ripple.z*glaze*(.39+.61*uLight.x);
}
void main(){
 vec2 uv=gl_FragCoord.xy/uSize;
 vec3 base=texture(uBase,uv).rgb;
 vec3 mask=texture(uVisible,uv).rgb;
 // Blue by itself marks the depth-tested horizontal reflector. An
 // open slot in the sash is red plus blue and must never pick it up.
 float slab=max(0.,mask.b-mask.r);
 if(slab>.002&&uPoolRect.z>0.){
   colour=vec4(mix(base,porcelain(base,uv),slab),1.);return;
 }
 float alpha=max(mask.x,mask.y);
 if(alpha<.002){colour=vec4(base,1.);return;}
 bool north=mask.x>mask.y;
 vec3 d=north?ray:ray.zyx;
 vec3 eye=north?uEye:uEye.zyx;
 float facing=north && eye.z< -3.791?-1.:1.;
 float distance=facing*(eye.z+(north?3.791:4.84));
 float cosine=max(-d.z*facing,.01);
 vec2 stepRay=d.xy/cosine;
 vec2 p=eye.xy+stepRay*distance;
 float pixel=clamp(length(d)/cosine*distance*1.21/uSize.y,.00015,.042);
 float time=uSeconds;
 float flakes=.0;
 if(uSnow>=0. && facing>0. && uField<1.) for(int i=0;i<5;i++) {
   float z=.21+float(i)*(.71+.37*float(i));
   flakes+=fall(p+stepRay*z,float(i),pixel*(1.+z/distance),time);
 }
 flakes*=1.-uField;
 float daylight=uLight.x;
 vec3 snow=vec3(.936,.972,1.)*(.72+.28*daylight);
 vec3 outside=mix(base,snow,min(1.,flakes*mix(.75,.986,uSnow)));
 if(mask.z>.5*alpha){colour=vec4(mix(base,outside,alpha),1.);return;}
 if(north && uTrack.w>0.){
    float rail=panelX(vec2(p.x,-3.791));
    if(rail>=uTrack.x+uTrack.w && rail<=uTrack.y+uTrack.w)p.x=rail-uTrack.w;
 }
 if(uSnow==0.) {
    vec4 bead=drops(p,.079,2.,pixel,time,0.);
    bead+=drops(p,.039,7.5,pixel,time,0.)*.68;
    bead+=drops(p,.136,12.5,pixel,time,1.);
    vec2 offset=bead.xy*vec2(.023,.033)/(.46+distance*.21);
    vec3 bent=texture(uBase,uv-offset).rgb;
    vec3 edge=texture(uVisible,uv-offset).rgb;
    float onGlass=north?max(0.,edge.r-edge.b):edge.g;
    outside=mix(outside,bent,min(.92,bead.w*onGlass));
    outside+=bead.z*vec3(.88,.95,1.);
 }else if(uSnow>.5){
   // Soft frost gathers at the sill and the sash.
   vec2 extent=north?(p.x<1.96?vec2(-4.51,.082):vec2(2.36,1.18)):vec2(-.12,1.09);
   float width=north?(p.x<1.96?1.515:1.155):.645;
   float border=min(p.y-extent.y,(.5-abs(fract((p.x-extent.x)/width)-.5))*width);
   float grain=rand(floor(p*390.));
   float frost=1.-smoothstep(.027,.134,border+.045*grain+.016*sin(13.*p.x));
   outside=mix(outside,snow,.25*frost);
 }
 // The movable sheet sits in front of the fixed glass. Intersect
 // its actual plane even when shut. Local coordinates stay stationary
 // on the rail as the visitor looks sideways or slides the window.
 if(north){
    float sheet=facing*(eye.z-uTrack.z);
    vec2 local=eye.xy+stepRay*sheet;
    local.x-=uTrack.w;
    if(local.x>=uTrack.x && local.x<=uTrack.y){
       distance=sheet;
       p=local;
    }
 }
 float film=north?(p.x>1.96?uDew.z:p.x<${S.HomeMap.dividers.kitchen}?uDew.y:uDew.x):uDew.y;
 film*=coverage(p,north);
 if(film>.0001) {
   float footprint=clamp(length(d)/cosine*distance*uPixelScale/uSize.y,.00004,.048);
   outside=condensation(outside,uv,p,film,footprint,north);
 }
 colour=vec4(mix(base,outside,alpha),1.);
}
`;
  // In the open air, draw the same world-space drops from every lens.
  // Pixel-sized capsules follow the projected velocity. The contact pass
  // already holds the distance to the first opaque surface, including
  // the moving person, the railing and the street trees.
  const drift = `#version 300 es
precision highp float;
precision highp int;
uniform mat4 uVP;
uniform vec2 uSize;
uniform float uZoom,uSeconds,uSnow;
out vec2 sampleXY;
flat out vec3 capsule;
float random(uint x){
 x^=x>>16;
 x*=0x7feb352du;
 x^=x>>15;
 x*=0x846ca68bu;
 return float(x^(x>>16))*(1./4294967296.);
}
void main(){
 uint id=uint(gl_InstanceID)*7u;
 float size=random(id+4u);
 float phase=random(id+6u)*6.2831853;
 float speed=mix(5.8,.91,uSnow)*(.68+.45*size+.14*random(id+5u));
 // A 32 m wide street volume. No trajectories inside the apartment or
 // under the covered balcony. Wrap above and below the occupied storey.
 float age=uSeconds*speed;
 float y=mod(random(id+1u)*16.-age,16.)-6.6;
 float wind=.67+.31*random(id+3u);
 float wave=phase+uSeconds*(1.3+.55*wind);
 float x=mod(random(id)*32.+wind*uSeconds*.76,32.)-16.+uSnow*.22*sin(wave);
 float z=-3.81-random(id+2u)*13.5;
 float exposed=max(-5.43-z,abs(x-.11)-4.97);
 if(exposed<0.){gl_Position=vec4(0.,0.,2.,1.);return;}
 vec3 position=vec3(x,y,z);
 vec4 clip=uVP*vec4(position,1.);
 float viewDepth=clip.w;
 if(viewDepth<.15||viewDepth>15.8){gl_Position=vec4(0.,0.,2.,1.);return;}
 vec4 dv=uVP*vec4(wind*.76+uSnow*.32*cos(wave),-speed,0.,0.);
 vec2 along=(dv.xy-clip.xy*dv.w/viewDepth)*(.5*uSize/viewDepth);
 float v=length(along);
 vec2 dir=v>.001?along/v:vec2(0.,1.);
 float scale=uZoom/viewDepth;
 float r=scale*mix(.00164,.0084,uSnow)*(.52+size*.97);
 float len=min(72.,v*mix(.0087,.0038,uSnow));
 float strength=mix(.74,.96,uSnow)*(.59+.41*size)*smoothstep(0.,.16,exposed);
 strength*=smoothstep(.15,.49,viewDepth)*(1.-smoothstep(10.6,15.8,viewDepth));
 float radius=max(.62,r);
 capsule=vec3(radius,len,strength*min(1.,r/radius));
 vec2 corner=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
 sampleXY=corner*(vec2(0.,len)+radius+1.);
 vec2 pixel=sampleXY.x*vec2(-dir.y,dir.x)+sampleXY.y*dir;
 clip.xy+=2.*pixel/uSize*viewDepth;
 gl_Position=clip;
}
`;
  const driftLight = `#version 300 es
precision highp float;
uniform highp sampler2D uSurface;
uniform vec2 uSize;
uniform vec3 uLight;
uniform float uSnow,uStrength;
uniform bool uRetained;
in vec2 sampleXY;
flat in vec3 capsule;
out vec4 colour;
void main(){
 if(uRetained){
   float depth=dot(texture(uSurface,gl_FragCoord.xy/uSize).ba,vec2(256.,1.)*(255./4096.));
   if(depth<1./gl_FragCoord.w) discard;
 }
 vec2 offset=vec2(sampleXY.x,max(0.,abs(sampleXY.y)-capsule.y));
 float d=length(offset);
 float a=1.-smoothstep(max(.0,capsule.x-.72),capsule.x+.72,d);
 vec3 light=mix(vec3(.785,.877,.988),vec3(.968,.987,1.),uSnow);
 light*=.61+.39*uLight.x;
 float soft=1.-.14*min(1.,d/capsule.x);
 colour=vec4(light*soft,uStrength*capsule.z*a);
}
`;
  function create({ gl, program, texture, target, software }) {
    const panes = program(vertex, glass);
    const reflected = [target(8), target(9)];
    let pool = null;
    const floor = { axis: 1, at: 0.002, panes: [[-4.69, -5.282, 4.91, -3.88]] };
    function wetFloor(view, w, h, moving, draw) {
      const region = S.HomeVisibility.aperture(view, floor);
      if (!region || (region[2] - region[0]) * (region[3] - region[1]) < 0.002 || (software && moving))
        return;
      const scale = Math.min(software ? 0.48 : 0.67, Math.sqrt((software ? 138240 : 331776) / (w * h)));
      const x = Math.max(1, Math.round(w * scale)),
        y = Math.max(1, Math.round(h * scale));
      // Reserve the third target only when there is wet tile on screen.
      // The contact texture can reuse its unit after the film composition.
      pool ??= target(14);
      if (!pool(x, y)) return;
      const { scissor, frame: clip } = S.HomeRender.mirrorRect(region, x, y);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(...scissor);
      draw(reflect(view, floor), x, y, clip, floor);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const [l, b, r, t] = region;
      const ix = 1.71 / x,
        iy = 1.71 / y;
      return [l + ix, b + iy, Math.max(l + ix, r - ix), Math.max(b + iy, t - iy)];
    }
    let rain = null,
      backdrop = null,
      mask = null,
      frame = null,
      cache = null;
    let reflectedViews = 0,
      showers = 0;
    const visibility = gl.createQuery();
    let fence = null;
    function release() {
      if (fence) gl.deleteSync(fence);
      fence = null;
    }
    function layer(unit) {
      const tx = texture(unit, true);
      for (const edge of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, edge, gl.CLAMP_TO_EDGE);
      let w = 0,
        h = 0;
      const copy = (width, height) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tx);
        if (w !== width || h !== height) {
          // The antialiased canvas is opaque RGB. Accept both it and
          // the RGBA motion buffer as copy sources.
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, width, height, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
          w = width;
          h = height;
        }
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
      };
      copy.tx = tx;
      return copy;
    }
    // Share the depth-tested glass mask with the cloth. The gap, curtain,
    // plants and trim must occlude both the pointer and the brush footprint.
    // Resolve on first contact only. Repainting drops leaves this mask intact.
    function glassProbe() {
      if (!frame?.wet || !frame.list.length || !mask || gl.isContextLost()) return null;
      if (frame.probe) return frame.probe;
      const { w, h } = frame;
      const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      const fb = gl.createFramebuffer();
      if (!fb) return null;
      const bytes = new Uint8Array(w * h * 4);
      try {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mask.tx, 0);
        if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      } finally {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
        gl.deleteFramebuffer(fb);
      }
      const banks = new Uint8Array(w * h);
      for (let k = 0, i = 0; k < banks.length; k++, i += 4)
        banks[k] = bytes[i + 1] >= 128 ? 2 : bytes[i] - bytes[i + 2] >= 128 ? 1 : 0;
      const sx = w / gl.canvas.clientWidth,
        sy = h / gl.canvas.clientHeight;
      frame.probe = (x, y, zone) => {
        const col = Math.floor(x * sx),
          row = h - 1 - Math.floor(y * sy);
        return col >= 0 && col < w && row >= 0 && row < h && banks[col + w * row] === (zone === 1 ? 2 : 1);
      };
      return frame.probe;
    }
    function prepare(view, scene, day, w, h, moving, draw, dew) {
      cache = null;
      release();
      const list = scene.plan || scene.cabinet ? [] : visible(view);
      const wet = scene.sky === 'rain' || scene.sky === 'snow';
      const { origin, end, track } = S.HomeMap.sash;
      const atDoor = Math.min(view.eye[2], scene.p?.[1] ?? Infinity);
      // Blend out the distant sheets as the camera approaches the open
      // sash. Once outside, precipitation no longer needs a visible pane.
      const field =
        wet &&
        (view.eye[2] < -3.75 || scene.opening >= S.HomeMap.balcony.min) &&
        !scene.plan &&
        !scene.cabinet &&
        !scene.section &&
        !scene.wipeMask
          ? Math.min(1, Math.max(0, (-atDoor - 2.73) / 1.02))
          : 0;
      frame = {
        field,
        view,
        list,
        day,
        w,
        h,
        wet: wet || !!dew,
        dew,
        wipe: scene.wipeMask,
        precipitation: wet ? (scene.sky === 'snow' ? 1 : 0) : -1,
        moving,
        track: [origin, end, track, offset(scene.opening || 0)],
      };
      if (field && scene.sky === 'rain' && view.eye[2] < -3.81)
        frame.poolRect = wetFloor(view, w, h, moving, draw);
      // The small eye-level mirror and the north and west banks of windows
      // have separate targets. Never sample a texture still being rendered.
      for (const bank of list) {
        const [l, b, r, t] = bank.region;
        const area = (r - l) * (t - b);
        if (area < 0.0001 || (software && moving)) continue;
        const i = bank.axis === 2 ? 0 : 1;
        const scale = Math.min(software ? 0.51 : 0.72, Math.sqrt((software ? 204800 : 506880) / (w * h)));
        const x = Math.max(1, Math.round(w * scale)),
          y = Math.max(1, Math.round(h * scale));
        if (!reflected[i](x, y)) continue;
        const { scissor, frame: clip } = S.HomeRender.mirrorRect(bank.region, x, y);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(...scissor);
        draw(reflect(view, bank), x, y, clip, bank);
        gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        bank.unit = 8 + i;
        reflectedViews++;
      }
    }
    function drawPanes(maskOnly) {
      const { list, view, w, h, day } = frame;
      const { p, u } = panes;
      gl.useProgram(p);
      gl.bindVertexArray(null);
      gl.uniformMatrix4fv(u.uVP, false, view.vp);
      gl.uniform1f(u.uMask, maskOnly ? 1 : 0);
      gl.uniform4fv(u.uTrack, frame.track);
      gl.uniform3fv(u.uEye, view.eye);
      gl.uniform3fv(u.uLight, day);
      gl.uniform2f(u.uSize, w, h);
      if (maskOnly && frame.poolRect) {
        gl.uniform2f(u.uWall, 1, floor.at);
        gl.uniform1i(u.uReflected, 8);
        gl.uniform4fv(u.uRect, floor.panes[0]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      for (const bank of list) {
        gl.uniform2f(u.uWall, bank.axis, bank.at);
        // Unit 9 doubles as the moving curtain depth map during the
        // room pass. Restore this window reflection before sampling it.
        if (bank.unit === 9) reflected[1].attach();
        gl.uniform1i(u.uReflected, bank.unit || 8);
        gl.uniform1f(u.uEnabled, bank.unit ? 1 : 0);
        for (const bounds of bank.panes) {
          gl.uniform4fv(u.uRect, bounds);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
    }
    function finish(seconds, surface = null) {
      if (!frame.list.length && !frame.field) return;
      frame.surface = surface;
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawPanes(false);
      gl.disable(gl.BLEND);
      if (frame.wet) {
        // Resolve the finished, antialiased scene once. Keep its depth
        // attachment to mark just the glass pixels, with the mullions,
        // curtains, hands and furnishings still occluding precipitation.
        if (!rain) {
          rain = program(S.HomeMaterials.background, shower);
          backdrop = layer(10);
          mask = layer(11);
        }
        const { w, h } = frame;
        backdrop(w, h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        // A view can face the window through an opaque partition.
        // Check coverage asynchronously before animating the next frame.
        if (visibility && !frame.moving && !frame.field) gl.beginQuery(gl.ANY_SAMPLES_PASSED, visibility);
        drawPanes(true);
        if (visibility && !frame.moving && !frame.field) gl.endQuery(gl.ANY_SAMPLES_PASSED);
        mask(w, h);
        cache = frame;
        compose(seconds);
        if (frame.moving || (frame.field && !surface)) cache = null;
      }
      gl.depthMask(true);
    }
    function animate(seconds) {
      if (!cache) return false;
      if (
        visibility &&
        !cache.field &&
        gl.getQueryParameter(visibility, gl.QUERY_RESULT_AVAILABLE) &&
        !gl.getQueryParameter(visibility, gl.QUERY_RESULT)
      ) {
        release();
        cache = null;
        return false;
      }
      // Never queue a backlog of full-screen copies on a slow driver.
      if (fence && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return true;
      release();
      compose(seconds);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      return true;
    }
    // Reuse the resolved backdrop and occlusion mask when only the
    // pointer path changed. Texture 15 is free in this final colour pass.
    let towel = null,
      version = null;
    function bindTowel(u, wipe) {
      gl.uniform1i(u.uWiped, Number(!!wipe));
      gl.uniform1i(u.uTowel, wipe ? 15 : 10);
      if (!wipe) return;
      if (!towel) {
        towel = texture(15, true);
        for (const edge of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
          gl.texParameteri(gl.TEXTURE_2D, edge, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, wipe.width, wipe.height, 0, gl.RED, gl.UNSIGNED_BYTE, null);
      } else {
        gl.activeTexture(gl.TEXTURE15);
        gl.bindTexture(gl.TEXTURE_2D, towel);
      }
      if (version !== wipe.token) {
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          0,
          wipe.width,
          wipe.height,
          gl.RED,
          gl.UNSIGNED_BYTE,
          wipe.pixels,
        );
        version = wipe.token;
      }
      gl.uniform4fv(u['uSheet[0]'], S.HomeWipe.planes.flat());
    }
    function repaint(wipe, seconds) {
      if (!cache || cache.wipe?.token === wipe?.token) return false;
      release();
      cache.wipe = wipe;
      compose(seconds);
      return true;
    }
    let storm = null;
    function inAir(seconds) {
      const { view, day, w, h, precipitation, field, surface } = cache;
      if (!field) return;
      storm ??= program(drift, driftLight);
      const { p, u } = storm;
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uVP, false, view.vp);
      gl.uniform2f(u.uSize, w, h);
      gl.uniform3fv(u.uLight, day);
      gl.uniform1f(u.uZoom, h * view.projection[5] * 0.5);
      gl.uniform1f(u.uSnow, precipitation);
      gl.uniform1f(u.uStrength, field);
      gl.uniform1f(u.uSeconds, seconds);
      // At rest, reuse the linear camera depth from the contact pass.
      // While moving, the current depth attachment still belongs to this lens.
      if (surface) surface(14);
      else gl.enable(gl.DEPTH_TEST);
      gl.uniform1i(u.uSurface, surface ? 14 : 10);
      gl.uniform1i(u.uRetained, Number(!!surface));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, precipitation ? 6100 : 8300);
      gl.disable(gl.BLEND);
    }
    function compose(seconds) {
      const { p, u } = rain;
      const { view, w, h, day, dew, precipitation } = cache;
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uInv, false, view.inv);
      gl.uniform3fv(u.uEye, view.eye);
      gl.uniform3fv(u.uLight, day);
      gl.uniform2f(u.uSize, w, h);
      gl.uniform1i(u.uBase, 10);
      gl.uniform1i(u.uVisible, 11);
      if (cache.poolRect) pool.attach();
      gl.uniform1i(u.uPool, cache.poolRect ? 14 : 10);
      gl.uniform4fv(u.uPoolRect, cache.poolRect || [0, 0, 0, 0]);
      gl.uniform1f(u.uSeconds, seconds);
      gl.uniform4fv(u.uTrack, cache.track);
      gl.uniform1f(u.uSnow, precipitation);
      gl.uniform1f(u.uField, cache.field);
      gl.uniform1f(u.uPixelScale, 2 / view.projection[5]);
      gl.uniform3fv(u.uDew, dew || [0, 0, 0]);
      bindTowel(u, cache.wipe);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      inAir(seconds);
      gl.enable(gl.DEPTH_TEST);
      showers++;
    }
    return {
      prepare,
      finish,
      dispose() {
        release();
        if (visibility) gl.deleteQuery(visibility);
        cache = null;
      },
      animate,
      repaint,
      glassProbe,
      info: () => ({
        wetFloor: !!frame?.poolRect,
        streetWeather: !!frame?.field,
        windows: frame?.list.length || 0,
        reflectedViews,
        showers,
        weatherMotion: !!cache,
      }),
    };
  }
  S.HomeWindows = Object.freeze({ visible, reflect, create, sash });
})(globalThis);
