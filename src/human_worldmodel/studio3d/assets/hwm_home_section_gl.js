/* Render the posed atlas to an independent depth buffer. Project that
 * image back only onto visible clothing fragments. Room geometry, hands
 * and props retain their original depth, shadows and reflections. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  // Tail and support width in projected FJ2563 coordinates, fraction
  // across the junction and reference texture (food or liquid).
  const swallow = `
 uniform vec4 uBolus;
 uniform vec2 uThroat;
 float throat(float y){return (uThroat.x-y)*uThroat.y;}
 vec2 sleeve(float x){
   float r=clamp((x-uBolus.x)/uBolus.y,0.,1.);
   float content=4.*r*(1.-r);
   float delta=(x-uBolus.x+.028)/.048;
   float contraction=exp(-delta*delta);
   return vec2(content,contraction);
 }
 float diameter(float x){
   vec2 b=sleeve(x);
   float taper=smoothstep(0.,.043,x)*(1.-smoothstep(.945,1.,x));
   return 1.+dot(b,vec2(mix(.56,.39,uBolus.w),-.395))*taper;
 }
 `;
  const vertex = () => `#version 300 es
 precision highp float;
 layout(location=0)in vec3 aPos;
 layout(location=1)in vec3 aNorm;
 layout(location=2)in vec3 aFiber;
 layout(location=3)in vec3 aInfo;
 uniform mat4 uModel, uVP;
 uniform mat4 uLinks[11];
 uniform bool uLinked;
 uniform vec2 uMotion;
 uniform vec2 uAntrum;
 uniform highp int uLayer;
 out vec3 world, normal, dye, pos, native;
 out float light;
 flat out float kind, id;
 ${swallow}
 ${S.PathwayMesh.rig.vertex}
 void main(){
   id=mod(aInfo.y,4096.);
   kind=floor(aInfo.y/4096.);
   float c=aInfo.x;
   vec3 base=vec3(floor(c/65536.),floor(mod(c,65536.)/256.),mod(c,256.))/255.;
   if(uLayer==1&&uAntrum.x>0.){
     // GastricRenderer stores millimetres on axes rotated 45 degrees
     // about atlas x. The normal rotates without the origin shift.
     mat3 axes=mat3(1.,0.,0.,0.,.70710678,-.70710678,0.,.70710678,.70710678);
     vec3 offset=vec3(0.,1.175,.05),turn=vec3(-1.,1.,-1.);
     vec3 mm=offset+.001*(axes*aPos);
     native=offset+.001*(axes*aFiber);
     pos=turn*(mm-vec3(0.,${S.HomeSection.anchor},0.));
     world=(uModel*vec4(pos,1.)).xyz;
     normal=mat3(uModel)*(turn*(axes*aNorm));
     kind=aInfo.x;
     const int ids[5]=int[5](${['FJ2564', 'FJ2563', 'FJ2573', 'FJ3499', 'FJ3594'].map((k) => S.Body.anatomy().ranges.get(k).id).join(',')});
     id=float(ids[int(aInfo.y)-1]);
     light=.944;dye=vec3(.85,.37,.31);
     gl_Position=uVP*vec4(world,1.);
     return;
   }
   if(uLinked&&uLayer==0){
      world=(uLinks[10]*vec4(aPos,1.)).xyz;
      normal=transpose(inverse(mat3(uLinks[10])))*aNorm;
      pos=(aPos-vec3(0.,${S.HomeSection.anchor},0.))*vec3(-1.,1.,-1.);
      native=aPos;
      dye=base;light=aInfo.z;
      gl_Position=uVP*vec4(world,1.);
      return;
   }
   if(uLayer>=12){
     // The three fibre channels of these private layers hold the two
     // joint indices and their weight. Keep the atlas ID for picking.
     mat4 skin=uLinks[int(aFiber.x)]*(1.-aFiber.z)+uLinks[int(aFiber.y)]*aFiber.z;
     world=(skin*vec4(aPos,1.)).xyz;
     pos=transpose(mat3(uModel))*(world-uModel[3].xyz);
     native=aPos;
     normal=transpose(inverse(mat3(skin)))*aNorm;
     light=aInfo.z;
     dye=base;
     gl_Position=uVP*vec4(world,1.);
     return;
   }
   vec3 p=aPos,n=aNorm;
   ${S.Body.motionGLSL}
   articulate(p,n,base,kind);
   if(uLayer==1&&uBolus.y>0.&&id==${S.Body.anatomy().ranges.get('FJ2563').id}.){
     float x=throat(aPos.y);
     float scale=diameter(x);
     vec2 radius=aFiber.xz;
     p.xz+=radius*(scale-1.);
     // Inverse transpose of the varying radial scale at this slice.
     float slope=(diameter(x+.002)-diameter(x-.002))*250.*uThroat.y;
     n.xz/=scale;
     n.y+=slope*dot(n.xz,radius);
     n=normalize(n);
   }
   // Reference axes remain orthonormal through the change of facing.
   vec3 turn=vec3(-1.,1.,-1.);
   pos=turn*(p-vec3(0.,${S.HomeSection.anchor},0.));
   native=aPos;
   normal=mat3(uModel)*(turn*n);
   world=(uModel*vec4(pos,1.)).xyz;
   light=aInfo.z;
   dye=base;
   gl_Position=uVP*vec4(world,1.);
 }
 `;
  const tissue = () => `
 // All coordinates below are anchored to the undeformed atlas in mm.
 // Filter the weave and veins at screen scale. These are illustration
 // marks, not extra branches or lesions in the underlying reference.
 float silk(float phase){
   return sin(phase)*(1.-smoothstep(1.1,3.5,fwidth(phase)));
 }
 uniform highp sampler2D uCoat;
 // Triplanar texture coordinates in the material frame. The atlas need
 // not have UV charts. Use the major plane on a rounded surface.
 float network(vec3 p,float warp){
   vec3 n=cross(dFdx(p),dFdy(p));
   vec3 w=n*n;
   w*=w;
   w/=max(1.e-18,w.x+w.y+w.z);
   p=p*.0055+warp*vec3(.013,.009,.017);
   return dot(w,vec3(texture(uCoat,p.yz).r,texture(uCoat,p.zx).r,texture(uCoat,p.xy).r));
 }
 vec3 reliefNormal(vec3 n, float height){
   // Screen-space surface gradient. A tangent map would introduce seams
   // between the independently segmented atlas parts.
   vec3 dx=dFdx(world)*1000.,dy=dFdy(world)*1000.;
   vec3 a=cross(dy,n),b=cross(n,dx);
   float det=dot(dx,a);
   vec3 g=dFdx(height)*a+dFdy(height)*b;
   return normalize(n-sign(det)*g/max(1.e-5,abs(det)+1.95*length(g)));
 }
 float windowLight(vec3 n,vec3 h,vec3 along,float width,float lengthwise) {
   vec3 d=n-h;
   float y=dot(d,along);
   float perpendicular=max(0.,dot(d,d)-y*y);
   return exp2(-perpendicular*width-y*y*lengthwise);
 }
 // An illustrative connective-tissue pattern over the pleura.
 // Distances to the nearest two scattered sites, in rest coordinates.
 float lobules(vec3 x) {
   vec3 base=floor(x),f=x-base;
   vec2 d=vec2(8.);
   for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){
     vec3 b=vec3(i,j,k);
     vec3 q=fract((base+b)*vec3(.1031,.1137,.1331));
     q+=dot(q,q.yxz+31.32);
     vec3 jitter=fract((q.xxy+q.yzz)*q.zyx);
     vec3 a=b+.12+.76*jitter-f;
     float r=dot(a,a);
     d=vec2(min(d.x,r),min(d.y,max(d.x,r)));
   }
   vec2 dist=sqrt(d);
   return dist.y-dist.x;
 }
 // The same log(1 + mg/dL) scale as the one-minute readout. Inactive
 // and empty states use different sentinels. Tissue stays visible.
 uniform vec4 uTrace; // bladder, marked age, retained, minutes
 uniform float uLine[15];
 vec3 tracer(float v){
   float x=4.*clamp(v,0.,1.);
   vec3 a=vec3(40,148,229), b=vec3(35,215,187), c=vec3(251,183,77);
   vec3 d=vec3(249,98,74), e=vec3(233,113,223);
   return (x<1.?mix(a,b,x):x<2.?mix(b,c,x-1.):x<3.?mix(c,d,x-2.):mix(d,e,x-3.))/255.;
 }
 // A thin wet membrane reflects smaller lights over the broader,
 // diffusely scattering tissue. Keep diffuse structure in the shadows.
 vec3 visceral(vec3 N,vec3 V,vec3 K,vec3 F,vec3 up,vec3 side,float ao,float d){
   vec3 p=native*1000.;
   float mm=max(length(dFdx(p)),length(dFdy(p)));
   float mottling=field(.039*p+41.)-.5;
   float sheet=field(.113*p+7.)-.5;
   float speck=(field(.53*p+19.)-.5)*(1.-smoothstep(.75,2.6,mm));
   float grain=(field(1.55*p+15.)-.5)*(1.-smoothstep(.24,.98,mm));
   float micro=speck+.64*grain;
   float wave=sheet+.47*mottling+.077*speck;
   float lace=min(1.,1.45*network(p,mottling+.37*sheet+.09*speck));
   float height=.048*micro+.08*sheet+.148*mottling+.118*lace;
   float sheen=1., scatter=1.;
   vec3 tint;
   vec3 emission=vec3(0.);
   if(uLayer==1&&uAntrum.x>0.){
     // The material coordinate travels with the wall. Split highlights
     // across the cut lip, the folded mucosa and the outer membrane.
     vec2 yz=(p.yz-vec2(1175.,50.))*.70710678;
     float h=yz.x-yz.y,z=yz.x+yz.y;
     vec2 arch=vec2(.86*(p.x-14.),h-3.);
     float radius=length(arch);
     float stria=.5+.5*silk(3.84*(radius-.15*z)+11.*mottling+4.5*sheet);
     float twig=field(.153*p+.58*mottling+.09*sheet)-.5;
     float trace=1.-smoothstep(.006,.018+.68*fwidth(twig),abs(twig+.07*mottling));
     trace*=smoothstep(-.29,.337,sheet+.45*mottling);
     float cap=.9*lace;
     if(kind==2.){
       // A staggered second set of crests interrupted by shallow
       // grooves breaks up the long folds near the greater curvature.
       float warp=field(p*vec3(.062,.069,.04)+1.2*mottling)-.5;
       float bend=radius-.22*z+2.13*sin(z*.21+4.5*mottling)+8.4*mottling+2.72*sheet+5.7*warp;
       float loops=.5+.5*silk(.747*bend);
       float branches=.5+.5*silk(1.325*bend+.13*h+5.9*warp);
       float local=field(p*.041+4.7+.27*sheet);
       float ridge=mix(loops,branches,.54*smoothstep(.31,.78,local));
       float crest=pow(max(0.,ridge),.43);
       float pocket=pow(1.-ridge,3.);
       float velvet=field(.34*p+1.35*sheet)-.5;
       tint=mix(vec3(.53,.106,.103),vec3(.99,.537,.431),crest);
       tint*=.927-.165*pocket+.14*sheet+.209*velvet+.071*stria+.08*warp;
       tint-=cap*vec3(.079,.18,.155)+trace*vec3(.069,.133,.115);
       height+=1.04*crest-.29*pocket+.053*stria+.135*velvet+.1*twig;
       sheen=1.19;scatter=1.22;
     }else if(kind==3.){
       tint=mix(vec3(.794,.295,.229),vec3(1.,.783,.532),.5+.4*stria+.32*sheet);
       height+=.19*stria;sheen=.62;
     }else if(kind==7.){
       tint=vec3(.724,.092,.093)+.088*sheet+.064*micro;
       height*=.4;sheen=1.1;
     }else{
       tint=kind==1.?vec3(.892,.399,.321):vec3(.748,.311,.247);
       tint+=vec3(.097,.122,.091)*(mottling+.84*sheet)+vec3(.074,.07,.046)*micro+.059*stria;
       tint=mix(tint,vec3(.375,.032,.064),min(.87,cap+.22*trace));
       height+=.037*stria+.055*twig;
       sheen=.95;
     }
     if(kind<=3.&&h<0.){
       float arc=abs(p.x-uAntrum.y);
       float scale=max(.1,.72*fwidth(p.x));
       float hit=1.-smoothstep(.35,.55+scale,arc);
       vec3 mark=uAntrum.y<0.?vec3(1.,.676,.172):uAntrum.y>9.?vec3(.764,.516,1.):vec3(.182,.946,.883);
       tint=mix(tint,mark,.92*hit);
       emission+=mark*(.329*hit+.215*exp(-.61*arc));
     }
   }else if(uLayer==5){
     float hilum=1.-smoothstep(31.,44.,abs(p.x)+2.*sheet+3.*mottling);
     hilum*=1.-smoothstep(6.,24.,abs(p.y-(p.x>0.?1115.:1098.)));
     float fibre=silk(p.y*1.11+.71*p.z+2.6*wave);
     tint=vec3(.626,.173,.159)+vec3(.135,.117,.076)*(mottling+.46*sheet);
     tint+=vec3(.105,.081,.056)*micro+vec3(.014,.011,.008)*fibre;
     tint=mix(tint,vec3(.962,.582,.417)+.13*sheet,hilum*clamp(.73+wave,.2,1.));
     tint=mix(tint,vec3(.283,.043,.073),.49*lace);
     height*=.84;
   }else if(uLayer==6){
     if(id==${S.Body.anatomy().ranges.get('FJ3149').id}.){
       vec3 f=p-vec3(-.5,887.,2.);
       float u=atan(f.x+.0001,f.z);
       float edge=smoothstep(4.,23.,length(f.xz));
       float fibre=edge*silk(17.*u+.43*f.y+5.*mottling+2.4*sheet);
       float crossFibre=silk(1.4*f.y+.383*p.x-.46*p.z+1.23*fibre+3.7*wave);
       float bundle=edge*silk(44.*u-.64*f.y+.65*crossFibre+4.4*sheet);
       tint=vec3(.775,.338,.247)+vec3(.129,.093,.081)*(mottling+.45*sheet+micro);
       tint+=.022*fibre+.027*crossFibre+.02*bundle;
       tint=mix(tint,vec3(.43,.064,.079),lace*.68);
       height+=.03*crossFibre+.033*fibre+.024*bundle;
       sheen=.81;
       if(uTrace.w>=0.&&uTrace.x>=0.){
         // A view through the muscle coat into a single mixed volume.
         float face=clamp(dot(N,V),0.,1.);
         float clear=smoothstep(.15,.65,face);
         vec3 ink=tracer(uTrace.x);
         tint=mix(tint,ink*(.76+.085*wave+.044*micro-.073*lace),.38+.52*clear);
         emission+=ink*(.087+.184*clear);
         sheen=1.07;
         height*=.98;
         float mark=1.-smoothstep(.028,.135,abs(face-.26));
         emission+=uTrace.z*vec3(.721,.923,1.)*mark*.404;
       }
     }else{
       float strand=silk(3.1*p.z+1.21*p.x+.18*p.y+2.3*wave);
       tint=mix(vec3(.864,.512,.296),vec3(1.,.815,.596),smoothstep(1040.,1107.,p.y));
       tint+=.11*micro+.037*strand+.135*sheet-.076*lace;
       height=.52*height+.029*strand;
       sheen=.79;
       if(uTrace.w>0.){
         // Display equal minute bands over the native height of each
         // ureter. Both sides repeat the combined reading. The height
         // scale is illustrative and does not infer flow speed.
         vec2 ends=p.x>0.?vec2(1073.,912.):vec2(1055.,906.);
         float path=clamp((ends.x-p.y)/(ends.x-ends.y),0.,.99999)*uTrace.w;
         float aa=min(.24,.52*fwidth(path));
         int j=int(floor(path));
         float edge=abs(fract(path)-.5);
         if(uLine[j]>=0.){
           vec3 ink=tracer(uLine[j]);
           float band=1.-smoothstep(.425-aa,.49+aa,edge);
           tint=mix(tint*.45,ink*(.76+.08*wave+.065*micro),.9*band);
           emission+=ink*band*.365;
           if(abs(uTrace.y-float(j))<.5){
             float collar=smoothstep(.30-aa,.389+aa,edge);
             float rim=1.-smoothstep(.32,.69,dot(N,V));
             emission+=vec3(.88,.96,1.)*(.835*collar+.498*rim+.116);
           }
         }
       }
     }
   }else if(kind==6.){
     float w=lobules(p*.076+vec3(.22,.13,-.083)*wave);
     float aa=max(.006,.74*fwidth(w));
     float web=(1.-smoothstep(.005,.033+aa,w))*.028/(.028+aa);
     tint=mix(dye,vec3(.898,.489,.428),.44);
     tint+=vec3(.192,.164,.173)*(.77*wave+.77*micro);
     tint=mix(tint,vec3(.305,.133,.145),.39*lace+.371*web);
     height+=.078*micro-.073*web;sheen=.59;
   }else if(kind==7.){
     if(dye.b<.53&&dye.r<.75){
       float arch=p.x+.35*p.y+.47*p.z+7.*mottling+.54*sheet;
       float line=silk(arch*1.07+.21*p.y);
       float streak=silk(arch*2.13+.63*line);
       tint=vec3(.69,.148,.12)+.134*wave+.104*micro+.022*line+.014*streak;
       tint=mix(tint,vec3(.911,.563,.31),.31*lace);
       height+=.041*line+.025*streak;
     }else{
       // Preserve the separate coronary tree and cardiac veins.
       tint=dye+.12*micro+.06*wave;
       sheen=.71;
     }
   }else if(kind==8.){
     bool portal=dye.g>dye.r&&dye.g>dye.b;
     bool vein=dye.b>dye.r;
     tint=portal?vec3(.114,.56,.54):(vein?vec3(.117,.336,.581):vec3(.754,.137,.093));
     tint=tint*(.99+.103*micro+.14*sheet+.106*mottling)+.028*speck;
     height*=.33;sheen=.78;scatter=.61;
   }else if(uLayer==3){
     tint=vec3(.488,.12,.124)+vec3(.147,.106,.068)*(mottling+.6*sheet);
     tint+=vec3(.089,.071,.055)*micro-.053*lace;
     height*=.75;sheen=1.04;
   }else if(uLayer==4){
     if(id==${S.Body.anatomy().ranges.get('FJ2630').id}.){
       tint=vec3(.178,.785,.696)*(.97+.112*sheet+.089*micro);
       height*=.27;
       emission+=vec3(.042,.228,.201);
       sheen=.86;
     }else{
       // Illustrative, fixed to the atlas surface. No microscopic marks
       // here are sampled from the independent fluorescence specimen.
       float groove=lobules(.153*p+vec3(.14,.23,-.15)*wave);
       float seam=1.-smoothstep(.014,.172,groove);
       float fold=smoothstep(.03,.39,groove);
       height+=.264*fold-.094*seam+.101*sheet;
       tint=vec3(.906,.544,.294)+vec3(.144,.171,.132)*(micro+mottling+.6*sheet);
       tint+=vec3(.082,.093,.074)*fold;
       tint=mix(tint,vec3(1.,.783,.515),.29*seam);
       tint=mix(tint,vec3(.508,.168,.11),.32*lace);
       sheen=.63;
     }
   }else{
     bool stomach=uLayer==1&&id==${S.Body.anatomy().ranges.get('FJ2564').id}.;
     float streak=silk(.37*p.z+.77*p.x+(stomach?.55:.118)*p.y+wave*6.);
     height+=.055*streak;
     tint=stomach?vec3(.883,.456,.357):
           uLayer==9?vec3(.68,.299,.25):uLayer==1?vec3(.758,.353,.288):dye*vec3(.94,.917,.953);
     tint+=vec3(.134,.103,.071)*(mottling+.52*sheet)+vec3(.123,.087,.071)*micro+.022*streak;
     tint=mix(tint,vec3(.408,.069,.088),.72*lace);
     float signal=stomach?uTransit.x:uLayer==2?uTransit.y:0.;
     if(uIntake&&(stomach||uLayer==2)){
       // A whole-compartment label. Keep the moving tissue detail
       // independent of the fraction of this portion still present.
       vec3 ink=stomach?vec3(1.,.674,.146):vec3(.145,.839,.689);
       float fraction=clamp(signal,0.,1.);
       // The intestine typically holds far less than the stomach.
       float amount=stomach?sqrt(fraction):1.-exp(-9.*fraction);
       tint=mix(tint,ink*(.95+.12*wave+.18*micro+.11*sheet),amount);
       emission+=ink*.218*amount;
     }else{
       tint=mix(tint,vec3(.97,.613,.18)+.11*wave,.67*signal);
       emission+=vec3(.165,.059,.004)*signal;
     }
     sheen=.93;
     if(uLayer==1&&uBolus.y>0.){
       vec3 marker=mix(vec3(1.,.651,.135),vec3(.129,.798,.979),uBolus.w);
       float strength,band;
       if(stomach){
         // The inlet lies on the posterior wall. A diffusing surface
         // stain lets the arrival be read from the front and the side.
         vec3 v=(p-vec3(28.,1198.,33.))*vec3(1.,1.12,.77);
         float dist=length(v)+mottling*9.+2.1*wave;
         float extent=84.*sqrt(uBolus.z);
         float fill=smoothstep(0.,.087,uBolus.z);
         strength=fill*(1.-smoothstep(extent-15.,extent+9.,dist));
         band=fill*(1.-smoothstep(0.,6.,abs(dist-extent)));
       }else{
         float x=throat(native.y);
         vec2 b=sleeve(x);
         float ring=silk(1.48*p.x-.41*p.z+.104*p.y+.84*mottling+wave*1.34);
         height+=.065*ring;
         strength=b.x;
         band=pow(b.x,6.);
         tint*=1.-b.y*vec3(.137,.46,.34);
         tint+=.039*ring+.048*streak;
       }
       tint=mix(tint,marker*(.97+.21*micro+.172*sheet+.117*streak),.92*strength);
       emission+=marker*(.16*strength+.182*band)+vec3(.073,.071,.040)*band;
       sheen+=.34*strength;
     }
   }
   N=reliefNormal(N,height);
   float nv=clamp(dot(N,V),0.,1.);
   float nl=dot(N,K);
   float nf=dot(N,F);
   float rim=pow(1.-nv,2.7);
   vec3 wrap=smoothstep(vec3(-.83,-.57,-.44),vec3(1.07,.98,.97),vec3(nl));
   vec3 diffuse=tint*(vec3(.191,.2,.251)+vec3(.878,.815,.759)*wrap+.12*nv);
   diffuse+=tint*vec3(.224,.28,.365)*max(0.,nf);
   diffuse+=scatter*vec3(.136,.025,.008)*pow(max(0.,1.-abs(nl)),3.)*smoothstep(.34,.81,tint.r);
   vec3 hk=normalize(K+V),hf=normalize(F+V);
   float sky=windowLight(N,hk,up,68.,21.);
   float strip=windowLight(N,hk,up,375.,66.);
   float gleam=windowLight(N,hf,side,189.,48.);
   vec3 spec=vec3(1.,.914,.822)*(.165*sky+.439*strip)+vec3(.46,.786,1.)*.25*gleam;
   spec+=vec3(1.,.843,.73)*.075*pow(max(dot(N,hk),0.),15.);
   vec3 c=(diffuse+spec*sheen)*(.305+.725*ao)*(.86+.19*d);
   c+=rim*(vec3(.124,.321,.421)+.108*tint)*(.47+.53*ao);
   return c+emission;
 }
 `;
  // Identical UVs in the colour pass, the shifted ID probe and the
  // clothing projection. Aperture width is independent of supersampling.
  const aperture = `
 uniform vec4 uWindow, uAxes;
 vec2 gate(vec2 uv){
   vec2 d=uv-uWindow.xy;
   return vec2(dot(d,uAxes.xy),dot(d,uAxes.zw));
 }
 `;
  const paint = () => `#version 300 es
 precision highp float;
 in vec3 world, normal, dye, pos, native;
 in float light;
 flat in float kind,id;
 uniform vec3 uEye;
 uniform mat4 uModel;
 uniform vec4 uFocus, uSlice;
 uniform vec2 uTransit;
 uniform bool uIntake;
 uniform vec2 uAntrum;
 uniform highp int uLayer, uMode;
 uniform bool uGhost, uPick, uSolo;
 uniform float uSelected;
 uniform vec4 uRaster;
 ${aperture}
 out vec4 colour;
 float hash(vec3 p) {
   vec3 q=fract(p*.1031);
   q+=dot(q,q.yxz+31.32);
   return fract((q.x+q.z)*q.y);
 }
 float field(vec3 p){
   vec3 a=floor(p),f=fract(p);
   f=f*f*(3.-2.*f);
   vec3 s=vec3(1,0,0);
   return mix(mix(mix(hash(a),hash(a+s),f.x),mix(hash(a+s.yxz),hash(a+s+s.yxz),f.x),f.y),
     mix(mix(hash(a+s.zyx),hash(a+s+s.zyx),f.x),mix(hash(a+s.yxz+s.zyx),hash(a+1.),f.x),f.y),f.z);
 }
 ${swallow}
 ${tissue()}
 void main(){
   if(uLayer<12&&(pos.y>.557||pos.y<-.129))discard;
   if(uLayer==7&&uMode==4&&pos.y>.28)discard;
   if(uLayer==7&&uMode==1&&pos.y<.279)discard;
   // Depth relative to the torso centre, in the viewing direction.
   float relief=dot(world-uFocus.xyz,normalize(uEye-uFocus.xyz));
   float cut=dot(uSlice.xyz,uSlice.xyz)>.5?uSlice.w-dot(pos,uSlice.xyz):uFocus.w-relief;
   if(cut<0.||(uSolo&&!uGhost&&id!=uSelected))discard;
   bool gland=uLayer==4&&id==${S.Body.anatomy().ranges.get('FJ2629').id}.;
   bool ductWindow=uWindow.w>0.&&uSelected==${S.Body.anatomy().ranges.get('FJ2630').id}.;
   if(uGhost&&uLayer==4&&!gland)discard;
   if(uWindow.w>0.){
     vec2 q=gate((gl_FragCoord.xy+uRaster.zw)*uRaster.xy);
     bool inside=dot(q,q)<1.;
     if(uGhost&&gland&&!inside)discard;
     if(!uGhost&&inside&&id!=uSelected&&(relief>uWindow.z||(ductWindow&&gland)))discard;
   }
   if(uPick){
     colour=vec4(mod(id,256.)/255.,floor(id/256.)/255.,0.,1.);
     return;
   }
   vec3 V=normalize(uEye-world);
   vec3 N=normalize(normal+vec3(1e-6));
   bool reverse=dot(N,V)<0.;
   N=reverse?-N:N;
   vec3 up=vec3(0,1,0);
   vec3 side=normalize(cross(up,V)+vec3(.00001,0,0));
   up=cross(V,side);
   vec3 K=normalize(.88*up-.67*side+.62*V);
   vec3 F=normalize(-.29*up+.67*side+.21*V);
   float NL=dot(N,K),nv=max(0.,dot(N,V));
   float rim=pow(max(0.,1.-nv),2.3);
   float wax=smoothstep(-.73,1.,NL);
   float ao=clamp(light,.14,1.);
   float d=clamp(.52+1.56*relief,.16,.94);
   vec3 tint=dye;
   float scatter=1.;
   float pore=0.;
   float gloss=.74;
   vec3 c;
   if((uLayer>0&&uLayer<=9)||(uLayer<12&&kind==8.)){
     c=visceral(N,V,K,F,up,side,ao,d);
   }else{
     if(uLayer>=14){
       // Longitudinal striations are illustration marks in material space.
       // Fine lines fade when their spacing approaches the pixel footprint.
       float arc=field(native*vec3(83.,13.,75.))-.5;
       float stria=(native.x+native.y*.103+native.z*.62+.0023*arc)*1680.;
       float line=cos(stria)*(1.-smoothstep(.87,3.1,fwidth(stria)));
       float tissue=field(native*vec3(126.,25.,134.));
       tint=mix(vec3(.57,.129,.134),vec3(.966,.385,.265),.53*tissue+.32*fract(id*.618));
       tint+=vec3(.073,.054,.034)*line;
       tint=mix(tint,vec3(1.,.823,.672),.22*smoothstep(.56,.95,tissue));
       scatter=.91;gloss=.79;
     }else if(uLayer>=12 || (uLayer==0 && uMode==5)){
       pore=field(native*382.)-.5;
       tint=mix(vec3(.813,.65,.475),vec3(1.,.953,.81),.25+.6*ao);
       float mottling=field(native*76.)-.5;
       tint+=vec3(.06,.101,.087)*mottling;
       scatter=.18;gloss=.36;
     }else if(uLayer==0){
       tint=vec3(.94,.844,.715);
       scatter=.14;gloss=.35;
     }
     tint*=1.+.084*pore;
     vec3 spec=vec3(1.,.907,.782)*(.348*pow(max(0.,dot(N,normalize(K+V))),54.)+.092*pow(max(0.,dot(N,normalize(F+V))),19.));
     vec3 diffuse=tint*(vec3(.231,.234,.274)+vec3(.812,.762,.7)*wax+.129*nv);
     diffuse+=tint*vec3(.212,.30,.377)*max(dot(N,F),0.);
     diffuse+=scatter*vec3(.136,.021,.009)*pow(1.-abs(NL),3.)*smoothstep(.39,.86,tint.r);
     c=(diffuse+spec*gloss)*(.339+.687*ao)*(.88+.18*d);
     c+=rim*(vec3(.16,.317,.379)+.149*tint)*(.53+.47*ao);
   }
   if(reverse&&uFocus.w<.4)c=mix(c,.36*tint,.53);
   c=mix(c,vec3(.64,1.,.919),.85*(1.-smoothstep(.0,.0027,cut)));
   if(uSelected>0.&&!uGhost&&!uSolo){
     if(id==uSelected){
       c=mix(c,vec3(1.,.865,.362),mix(.44,.09,uWindow.w))+vec3(.246,.164,.058)*rim;
     }else c=mix(c,vec3(.042,.096,.125),mix(.43,.23,uWindow.w));
   }
   if(uGhost){
     if(gland){
       c=mix(vec3(.037,.082,.102),c,.27)+rim*vec3(.45,.315,.152);
     }else c=mix(vec3(.033,.114,.156),vec3(.37,.719,.794),(.05+.19*nv+.445*rim)*ao);
     d=.076;
   }
   colour=vec4(c,d);
 }
 `;
  const fit = `#version 300 es
 layout(location=0) in vec3 aPosition;
 layout(location=1) in vec3 aNormal;
 uniform mat4 uVP, uModel;
 out vec3 local, norm, world;
 void main(){
   world=aPosition;norm=aNormal;
   local=transpose(mat3(uModel))*(aPosition-uModel[3].xyz);
   gl_Position=uVP*vec4(aPosition,1.);
 }
 `;
  const project = `#version 300 es
 precision highp float;
 in vec3 local,norm,world;
 uniform vec3 uEye;
 uniform highp sampler2D uImage;
 uniform vec2 uSize,uOffset;
 ${aperture}
 uniform float uPixel;
 uniform float uContrast;
 uniform bool uProbe,uLinked;
 uniform int uSupport;
 uniform float uSide;
 out vec4 colour;
 const vec2 samples[12]=vec2[12](
 vec2(.283,.023),vec2(-.25,.218),vec2(.027,-.405),vec2(.283,.38),
 vec2(-.563,-.106),vec2(.511,-.325),vec2(-.175,.65),vec2(-.343,-.6),
 vec2(.802,.257),vec2(-.822,.339),vec2(.401,-.85),vec2(.277,.96));
 void main(){
   vec2 uv=(gl_FragCoord.xy+uOffset)/uSize;
   vec4 surface=texture(uImage,uv);
   float y=local.y;
   float width=.195+.054*smoothstep(.252,.49,y);
   float upper=smoothstep(.491,.56,y);
   float end=max(abs(local.x)/width,(abs(y-.212)-.193)/.176);
   float mask=uLinked?1.:1.-smoothstep(.82,1.08,end);
   // Include the roots of the limbs under the garment. Only extend into
   // the shoulder yoke or waistband on the chosen side of the figure.
   if(uSupport==9){
     // Continue just the visible sections across a sleeve, without
     // extending the trunk grid along the rest of the forearm.
     mask=smoothstep(.02,.105,surface.a);
   }else if(uSupport!=0){
     float lateral=uSide==0.?1.:uSide*local.x;
     // Keep the actual insertion visible a little farther than the
     // background grid. The far arm still disappears behind the torso.
     float inPart=smoothstep(.02,.12,surface.a);
     if(uSupport==6)mask=smoothstep(.24,.38,y+.103*inPart)*smoothstep(-.027,.035,lateral);
     else mask=(1.-smoothstep(.01,.127,y-.046*inPart))*smoothstep(-.027,.042,lateral);
   }
   if(mask<.002||(uProbe&&(mask<.21||surface.a<.1)))discard;
   float skin=abs(dot(normalize(norm+vec3(1e-6)),normalize(uEye-world)));
   vec3 base=mix(vec3(.012,.042,.071),vec3(.039,.144,.19),.44*skin+.36*smoothstep(-.12,.4,y));
   float rim=pow(1.-min(1.,skin),2.);
   vec2 grid=vec2(atan(local.x,-local.z)*.166,y)/.025;
   vec2 grad=max(fwidth(grid),vec2(.0001));
   vec2 line=abs(fract(grid+.5)-.5)/grad;
   float trace=(1.-smoothstep(0.,.87,min(line.x,line.y)))*(1.-smoothstep(.13,.52,max(grad.x,grad.y)));
   base+=vec3(.05,.165,.172)*(trace*.41+rim*.96);
   float ao=0.,shine=0.;
   vec2 radius=vec2(clamp(uPixel*.009,2.13,18.))/uSize;
   for(int k=0;k<12;k++){
     float d=texture(uImage,uv+samples[k]*radius).a;
     float delta=d-surface.a;
     ao+=smoothstep(.004,.048,delta)*(1.-smoothstep(.104,.35,delta));
     shine+=smoothstep(.128,.24,d);
   }
   base+=vec3(.075,.262,.289)*shine/12.;
   vec3 lit=surface.rgb*(1.-.72*ao/12.);
   float present=smoothstep(.009,.061,surface.a);
   vec3 image=mix(base,lit,present);
   if(!uLinked&&uSupport!=9)image+=vec3(.283,.817,.801)*.39*(1.-smoothstep(0.,.019,abs(end-.924)));
   if(uWindow.w>0.){
     // An antialiased boundary belongs on the visible garment, never in
     // the anatomy ID or its depth. Leave room objects in front intact.
     vec2 q=gate(uv);
     float radius=length(q);
     float edge=(radius-1.)/max(fwidth(radius),1e-5);
     float bracket=1.-smoothstep(.09,.155,min(abs(q.x),abs(q.y)));
     float lip=1.-smoothstep(.12+bracket,.94+bracket,abs(edge));
     image*=1.-.37*exp2(-.058*edge*edge);
     vec3 ink=mix(vec3(.38,.84,.82),vec3(.76,1.,.954),bracket);
     image=mix(image,ink,lip*(.75+.21*bracket));
   }
   image*=1.-.09*upper;
   colour=vec4(image,mask*mix(.82,.995,present)*uContrast);
 }
 `;
  // A single wrapping 8-bit chart, generated once, independent of the
  // camera, time and participant. Branching marks have no atlas IDs.
  function capsule() {
    const side = 1024;
    const ink = new Uint8Array(side * side);
    const roll = S.HomeMesh.create(8705).random;
    function mark(x, y, radius, density) {
      const w = Math.ceil(radius);
      for (let j = Math.floor(y) - w; j <= Math.floor(y) + w; j++) {
        const v = (j & (side - 1)) * side;
        for (let i = Math.floor(x) - w; i <= Math.floor(x) + w; i++) {
          const k = v + (i & (side - 1));
          const q = Math.sqrt((i - x) ** 2 + (j - y) ** 2);
          const value = density * Math.min(1, radius + 0.51 - q);
          if (value > ink[k]) ink[k] = value;
        }
      }
    }
    function grow(x, y, angle, size, depth, alpha) {
      const reach = Math.round(size * (37 + 37 * roll()));
      let next = 0.14 + 0.19 * roll(),
        turn = 0,
        side = roll() < 0.5 ? 1 : -1;
      for (let k = 0; k < reach; k++) {
        const t = k / reach;
        const r = size * (1 - 0.81 * t);
        mark(x, y, r, alpha * (1 - t * t));
        turn = turn * 0.74 + (roll() - 0.5) * 0.104;
        angle += turn;
        x += 0.79 * Math.cos(angle);
        y += 0.79 * Math.sin(angle);
        if (t >= next && depth > 0) {
          grow(
            x,
            y,
            angle + side * (0.36 + 0.73 * roll()),
            size * (0.39 + 0.28 * roll()),
            depth - 1,
            alpha * 0.93,
          );
          next += 0.19 + 0.176 * roll();
          side = roll() > 0.21 ? -side : side;
          angle += side * 0.151;
        }
      }
    }
    for (let i = 0; i < 52; i++) {
      const x = side * roll(),
        y = side * roll(),
        angle = 2 * Math.PI * roll();
      const radius = 1.15 + 1.17 * roll(),
        strength = 177 + 78 * roll();
      grow(x, y, angle, radius, 3, strength);
      grow(x, y, angle + Math.PI, radius, 3, strength);
    }
    return { ink, side };
  }
  function coat(gl, release) {
    const tex = gl.createTexture(),
      { side, ink } = capsule();
    release.push(() => gl.deleteTexture(tex));
    // Unit 7 also carries a 3D room probe and may be temporarily used
    // for contacts. Rebind the 2D image for this program on every draw.
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, side, side, 0, gl.RED, gl.UNSIGNED_BYTE, ink);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return (u) => {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u.uCoat, 7);
    };
  }
  // Keep the settled colour and ID grid independent of a layer change,
  // such as closing a window or replacing a mesh after a download.
  function grid(w, h, moving, software, limit) {
    // Software WebGL executes the tissue shader on every covered sample,
    // including hidden folds. At rest, afford extra samples on small views
    // without quadrupling the work in a close-up. Never undersample the
    // room or consult a frame timer between the colour and pick passes.
    const samples = software ? Math.max(810000, w * h) : moving ? 1840000 : 4200000;
    const scale = Math.min(
      moving && software ? 1 : 2,
      Math.sqrt(samples / (w * h)),
      limit / Math.max(w, h),
    );
    return [Math.round(w * scale), Math.round(h * scale)];
  }
  function create({ gl, program, target, release, software }) {
    const H = S.HomeSection;
    const paintMesh = program(vertex(), paint()),
      overlay = program(fit, project);
    // Unit 14 is used by deferred room lighting before this pass.
    const bindCoat = coat(gl, release);
    const unit = 14;
    const start = target(unit);
    let pixelID,
      singlePicks = 0;
    const buffers = [];
    let fineBuffer, drawSlice;
    const { layers } = H.anatomy();
    const chunks = layers.map(H.motionRanges);
    let frozenKey = null,
      frozen = null,
      restored = 0;
    function upload(layer, dynamic = false) {
      const vao = gl.createVertexArray(),
        v = gl.createBuffer(),
        i = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, v);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i);
      gl.bufferData(gl.ARRAY_BUFFER, layer.vertices, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, layer.indices, gl.STATIC_DRAW);
      for (let k = 0; k < 4; k++) {
        gl.enableVertexAttribArray(k);
        gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 48, 12 * k);
      }
      release.push(() => {
        gl.deleteVertexArray(vao);
        gl.deleteBuffer(v);
        gl.deleteBuffer(i);
      });
      return dynamic ? { vao, array: v } : vao;
    }
    let stomach;
    const coats = new Map();
    function gastricBuffer(signal) {
      stomach ??= S.HomeGastric.surface();
      const frame = stomach.frame(signal);
      const { mesh, wall } = frame;
      if (!coats.has(wall)) {
        coats.set(wall, { ...upload(mesh, true), frame });
      }
      const coat = coats.get(wall);
      if (coat.frame !== frame) {
        gl.bindBuffer(gl.ARRAY_BUFFER, coat.array);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.vertices);
        coat.frame = frame;
      }
      return { vao: coat.vao, count: mesh.indices.length };
    }
    const limit = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE));
    let frames = 0,
      triangles = 0;
    // Read only on a deliberate tap. The ID pass shares the articulation,
    // clip plane and depth order of the colour pass. The second query uses
    // the original room depth and the garment mask. An ID behind the
    // player's sleeve, a plate or the table must never be accepted.
    const probes = new Set();
    const px = (n, value) => Math.min(n - 1, Math.max(0, Math.floor(n * value)));
    function confirm(hit, id, w, h, uniform, projectSurface) {
      if (!id) {
        hit.finish(0);
        return;
      }
      const query = gl.createQuery();
      if (!query) {
        hit.finish(0);
        return;
      }
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(px(w, hit.x), px(h, hit.y), 1, 1);
      gl.colorMask(false, false, false, false);
      gl.uniform1i(uniform, 1);
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, query);
      projectSurface();
      gl.endQuery(gl.ANY_SAMPLES_PASSED);
      gl.uniform1i(uniform, 0);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.SCISSOR_TEST);
      const item = { frame: 0, query };
      probes.add(item);
      function ready() {
        if (gl.isContextLost()) return;
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          item.frame = requestAnimationFrame(ready);
          return;
        }
        const visible = gl.getQueryParameter(query, gl.QUERY_RESULT);
        gl.deleteQuery(query);
        probes.delete(item);
        hit.finish(visible ? id : 0);
      }
      item.frame = requestAnimationFrame(ready);
    }
    release.push(() => {
      for (const { frame, query } of probes) {
        cancelAnimationFrame(frame);
        gl.deleteQuery(query);
      }
      probes.clear();
    });
    function draw(view, section, geometry, w, h, moving, actor, restore, probe) {
      const { matrix } = geometry;
      const L = S.HomeLimbs;
      const linked = !!section.rig && L.active(section);
      const blocks = linked ? L.blocks(geometry, section) : geometry.blocks;
      if (!matrix || !blocks?.length) return false;
      const { mode, air, pump, volume, transit, peel, contrast } = section;
      const [x, y] = grid(w, h, moving, software, limit);
      // Keep the last relief texture intact on a settled tap. Shift
      // the viewport so only its ID is rasterized into a 1x1 target.
      if (probe) pixelID ??= target(unit);
      if (!(x && y && (probe ? pixelID(1, 1, true) : start(x, y, true)))) {
        restore();
        return false;
      }
      const { hit, solo, selected } = section;
      const plane = linked
        ? L.plane(section, view.eye)
        : H.plane(matrix, view.eye, mode, peel, solo ? selected : 0, section.refined);
      const cutaway = section.cutaway;
      const gate = cutaway ? null : H.aperture(matrix, view, section, w, h);
      function bindWindow(u) {
        gl.uniform4fv(u.uWindow, gate?.frame ?? [0, 0, 0, 0]);
        gl.uniform4fv(u.uAxes, gate?.axes ?? [0, 0, 0, 0]);
      }
      const pixel = (h * view.projection[5] * 0.5) / view.distance;
      const { p, u } = paintMesh;
      const ox = probe ? px(w, hit.x) : 0,
        oy = probe ? px(h, hit.y) : 0;
      gl.viewport(probe ? -px(x, hit.x) : 0, probe ? -px(y, hit.y) : 0, x, y);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(p);
      bindCoat(u);
      gl.uniformMatrix4fv(u.uVP, false, view.vp);
      gl.uniformMatrix4fv(u.uModel, false, matrix);
      gl.uniform3fv(u.uEye, view.eye);
      gl.uniform4fv(u.uFocus, plane);
      gl.uniform4fv(u.uSlice, cutaway?.frame.clip ?? [0, 0, 0, 0]);
      bindWindow(u);
      gl.uniform4f(u.uRaster, 1 / x, 1 / y, probe ? px(x, hit.x) : 0, probe ? px(y, hit.y) : 0);
      gl.uniform2fv(u.uTransit, transit);
      gl.uniform1i(u.uIntake, +!!section.intake);
      const gastric = section.gastric ? gastricBuffer(section.gastric) : null;
      gl.uniform2f(u.uAntrum, +!!gastric, section.gastric?.x ?? 0);
      const bolus = section.swallow;
      gl.uniform4fv(u.uBolus, bolus || [0, 0, 0, 0]);
      if (bolus) {
        const { top, height } = H.esophagus();
        gl.uniform2f(u.uThroat, top, 1 / height);
      }
      const trace = section.trace;
      gl.uniform4fv(u.uTrace, trace ? trace.slice(0, 4) : [-1, -1, 0, -1]);
      if (trace?.length > 4) gl.uniform1fv(u['uLine[0]'], trace.slice(4));
      gl.uniform1i(u.uMode, mode);
      gl.uniform1f(u.uSelected, selected);
      gl.uniform1i(u.uSolo, +solo);
      gl.uniform2f(u.uMotion, pump, air);
      S.PathwayMesh.rig.uniforms(gl, u, S.PathwayMesh.pose(volume, H.omitPortal(mode)));
      gl.uniform1i(u.uLinked, +linked);
      if (linked) gl.uniformMatrix4fv(u['uLinks[0]'], false, section.rig.matrices);
      const [ghost, front] = linked
        ? [[], L.layers(section)]
        : bolus || gastric
          ? [[0], [1]]
          : section.intake
            ? [[0], [1, 2, 9]]
            : H.sets[mode];
      let submitted = 0;
      const refined = section.refined && H.detailed() ? H.anatomy(true).layers[4] : null;
      function pass(selected, muted, part = 0) {
        gl.uniform1i(u.uGhost, +muted);
        for (const i of selected) {
          if (refined && i === 4) {
            if (part) continue;
            fineBuffer ??= upload(refined);
            gl.bindVertexArray(fineBuffer);
            gl.uniform1i(u.uLayer, i);
            gl.drawElements(gl.TRIANGLES, refined.indices.length, gl.UNSIGNED_INT, 0);
            submitted += refined.triangles;
            continue;
          }
          if (gastric && i === 1) {
            // Only the backdrop is static. Stream the selected wall
            // through the same posed depth, picking and garment masks.
            if (part !== 1) continue;
            gl.bindVertexArray(gastric.vao);
            gl.uniform1i(u.uLayer, i);
            gl.drawElements(gl.TRIANGLES, gastric.count, gl.UNSIGNED_INT, 0);
            submitted += gastric.count / 3;
            continue;
          }
          const limb = i >= 12;
          const ranges = limb ? (part ? [] : [L.indices(i, mode === 5 ? 0 : section.side)]) : chunks[i][part];
          if (!ranges.length) continue;
          buffers[i] ??= upload(limb ? L.entries(i).mesh : i === 1 ? H.esophagus() : layers[i]);
          gl.bindVertexArray(buffers[i]);
          gl.uniform1i(u.uLayer, i);
          for (const [first, count] of ranges) {
            gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 4 * first);
            submitted += count / 3;
          }
        }
      }
      // LEQUAL keeps the last writer at a depth tie. Use the same order
      // for picking, normal frames and the restored software target.
      function foreground(pick = false) {
        pass(front, false, 0);
        pass(front, false, 1);
        if (cutaway?.cap.length) {
          drawSlice ??= S.HomeSliceGL.create(gl, program, release);
          drawSlice(view, cutaway, matrix, plane, selected, pick);
          submitted += cutaway.cap.length / 36;
          gl.useProgram(p);
        }
      }
      let part = 0;
      if (hit) {
        const ix = probe ? 0 : px(x, hit.x),
          iy = probe ? 0 : px(y, hit.y);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(ix, iy, 1, 1);
        gl.uniform1i(u.uPick, 1);
        const buffer = new Uint8Array(4);
        const dithering = gl.isEnabled(gl.DITHER);
        gl.disable(gl.DITHER);
        foreground(true);
        gl.readPixels(ix, iy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
        part = buffer[0] + 256 * buffer[1];
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (dithering) gl.enable(gl.DITHER);
        gl.disable(gl.SCISSOR_TEST);
        gl.uniform1i(u.uPick, 0);
      }
      // The atlas target is single-sampled. Reuse fixed colour AND depth
      // so a beating heart still passes behind visible vessels. Keep
      // moving taps on the regular ID and visibility path.
      const fixedBackdrop = () => {
        if (ghost.length && section.ribs) {
          pass(ghost, true);
          gl.clear(gl.DEPTH_BUFFER_BIT);
        }
        // Retain the gland as a faint non-pickable landmark behind the
        // duct. It never occludes a real surface or enters a hit result.
        if (gate && selected === S.Body.anatomy().ranges.get('FJ2630').id) {
          pass([4], true);
          gl.clear(gl.DEPTH_BUFFER_BIT);
        }
      };
      const canReuse = !cutaway && !linked && software && moving && !hit && x * y <= 160000;
      const key = canReuse
        ? [
            x,
            y,
            ...matrix,
            ...view.vp,
            ...view.eye,
            mode,
            +section.ribs,
            +solo,
            selected,
            section.opening,
            +!!refined,
            ...(gate?.frame ?? []),
            ...(gate?.axes ?? []),
            peel,
            volume,
            ...transit,
            +!!section.intake,
            +!!gastric,
            ...(trace || []),
            ...(bolus || []),
          ].join('/')
        : null;
      if (key) {
        if (frozenKey === key) {
          restored++;
        } else {
          frozen ??= target(unit);
          if (frozen(x, y)) {
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            fixedBackdrop();
            pass(front, false, 0);
            frozenKey = key;
          } else frozenKey = null;
          start(x, y, true);
        }
      }
      if (probe) {
        // The original colour pass wrote the precise garment mask
        // (including interpolated edges) at this same camera and pose.
        start(x, y, true);
        probe(ox, oy);
      } else if (key && frozenKey === key) {
        frozen.read();
        gl.blitFramebuffer(0, 0, x, y, 0, 0, x, y, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        pass(front, false, 1);
      } else {
        fixedBackdrop();
        foreground();
      }
      if (!probe) {
        restore();
        gl.viewport(0, 0, w, h);
      }
      const q = overlay.u;
      gl.useProgram(overlay.p);
      gl.uniformMatrix4fv(q.uVP, false, view.vp);
      gl.uniformMatrix4fv(q.uModel, false, matrix);
      gl.uniform3fv(q.uEye, view.eye);
      gl.uniform2f(q.uSize, w, h);
      bindWindow(q);
      gl.uniform2f(q.uOffset, ox, oy);
      gl.uniform1i(q.uImage, unit);
      gl.uniform1f(q.uPixel, pixel);
      gl.uniform1f(q.uContrast, contrast);
      gl.uniform1i(q.uLinked, +linked);
      gl.depthMask(false);
      gl.uniform1f(q.uSide, section.side === 1 ? -1 : section.side === 2 ? 1 : 0);
      function projectSurface() {
        if (linked && mode >= 6) {
          gl.uniform1i(q.uSupport, mode);
          actor.surface(geometry.parts[8]);
          gl.uniform1i(q.uSupport, 0);
        }
        actor.surface(blocks);
        if (cutaway && geometry.sleeves?.length) {
          gl.uniform1i(q.uSupport, 9);
          actor.surface(geometry.sleeves);
          gl.uniform1i(q.uSupport, 0);
        }
      }
      if (hit) confirm(hit, part, probe ? 1 : w, probe ? 1 : h, q.uProbe, projectSurface);
      if (probe) {
        singlePicks++;
        gl.depthMask(true);
        restore();
        gl.viewport(0, 0, w, h);
        return true;
      }
      triangles = submitted;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      projectSurface();
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      frames++;
      return true;
    }
    return { draw, info: () => ({ frames, triangles, restored, singlePicks }) };
  }
  S.HomeSectionGL = Object.freeze({ create, grid });
})(globalThis);
