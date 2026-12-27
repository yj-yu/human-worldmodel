/* Common lighting for the physical sky, ground and reflected scene.
 * Textures are generated locally. No photographic environment maps. */
(function (S) {
  'use strict';
  const skyVertex = `#version 300 es
out vec2 pos;
void main(){
 pos=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
 gl_Position=vec4(pos,0.,1.);
}`;
  const atmosphere = `
uniform highp vec3 uSun,uEye;
uniform highp float uDay,uWarm,uMist,uClock;
uniform highp sampler2D uNoise,uLamps;
vec3 lamps(vec2 p){return texture(uLamps,p/1536.+.5).rgb;}
float sat(float v){return clamp(v,0.,1.);}
// Floodlights on the outer bridges. Lower concrete warms near the
// cap beams. The taller steelwork picks up a cooler wash above it.
vec3 flood(vec3 albedo,float y) {
 float t=smoothstep(2.,15.,y);
 vec3 lo=mix(vec3(.09,.06,.04),vec3(1.58,1.03,.48),t*t);
 vec3 hi=mix(vec3(.63,.73,.87),vec3(.27,.37,.58),smoothstep(29.,96.,y));
 return albedo*albedo*mix(lo,hi,smoothstep(14.,27.,y));
}
float grain(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float hash(vec2 p){
 vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 a+=dot(a,a.yzx+33.33);
 return fract((a.x+a.y)*a.z);
}
vec3 horizon(vec3 ray){
 float toward=pow(max(dot(ray,uSun),0.),5.);
 vec3 color=mix(vec3(.082,.135,.211),vec3(.80,.867,.892),uDay);
 color=mix(color,vec3(.94,.58,.40)+toward*vec3(.14,.24,.205),uWarm*.88);
 return color+uWarm*vec3(.045,.02,.01)+.03*toward;
}
vec3 haze(vec3 col,vec3 ray,float d){
 float k=(1.-exp(-d*uMist));
 return mix(col,horizon(ray),k);
}
vec3 direct(){
 return mix(vec3(.98,.926,.816),vec3(1.,.596,.242),uWarm);
}
vec3 finish(vec3 c){
 c=c/(1.+.12*c);
 return pow(max(c,vec3(0.)),vec3(.47));
}
`;
  const sky =
    `#version 300 es
precision highp float;
precision highp int;
in vec2 pos;
out vec4 color;
uniform mat4 uInv,uLast;
uniform sampler2D uReflection;
uniform highp sampler2DShadow uShadow;
uniform mat4 uLight;
uniform int uMode;
uniform int uMirror,uWaves;
uniform float uLevel;
` +
    atmosphere +
    `
float clouds(vec2 p){
 float density=texture(uNoise,p).b*.62;
 density+=texture(uNoise,p*2.31).g*.25;
 density+=texture(uNoise,p*4.2).r*.13;
 return smoothstep(.36,.78,density);
}
vec3 sky(vec3 v){
 float high=pow(sat(v.y),.43);
 float glare=max(dot(uSun,v),0.);
 vec3 zenith=mix(vec3(.016,.035,.099),vec3(.153,.469,.735),uDay);
 zenith=mix(zenith,vec3(.232,.31,.53),.72*uWarm);
 vec3 c=mix(horizon(v),zenith,sat(high*1.22));
 vec2 pt=v.xz/max(.035,v.y+.035)*.117+.24;
 float cl=clouds(pt)*smoothstep(-.01,.13,v.y);
 vec3 vapor=mix(vec3(.19,.23,.33),vec3(1.,.98,.941),uDay);
 c=mix(c,vapor+uWarm*vec3(.03,-.07,-.12),cl*.86);
 float disk=smoothstep(.999934,.999962,glare);
 float corona=pow(glare,750.)*.37+pow(glare,24.)*.21;
 c+=(direct()*corona+disk*vec3(1.8,1.44,1.03))*(1.-cl*.80)*smoothstep(-.11,.016,uSun.y);
 if(uDay<.22){
  vec2 st=640.*v.xz/(.2+max(v.y,.0));
  c+=.78*step(.9988,hash(floor(st)))*smoothstep(.05,.4,v.y)*(1.-smoothstep(.12,.55,length(fract(st)-.5)))*(1.-uDay);
  float moon=max(0.,dot(v,normalize(vec3(-.41,.53,.84))));
  c+=vec3(.64,.78,1.)*(smoothstep(.999939,.999975,moon)+.15*pow(moon,640.));
 }
 return c;
}
vec2 cell(vec2 q){
 return texture(uNoise,q).rg-.5;
}

// Centres at known distances behind the bow, including both turns.
// Project onto the closest leg. Wake geometry stays in river metres.
uniform highp sampler2D uCraft;
uniform highp vec2 uTrail[6];
uniform highp float uCruise;
vec3 swell(vec2 p,vec2 chop){
  if(uCruise<0.||any(greaterThan(abs(p-uTrail[0]),vec2(102.))))return vec3(0.);
  float along=0.,best=30000.;
  for(int i=0;i<5;i++){
    vec2 d=uTrail[i+1]-uTrail[i];
    vec2 q=p-uTrail[i];
    float f=clamp(dot(q,d)/dot(d,d),i==0?-.5:0.,i==4?1.5:1.);
    q-=f*d;
    float ds=dot(q,q);
    if(ds<best){along=18.*(float(i)+f);best=ds;}
  }
  if(along< -4.||along>90.||best>860.)return vec3(0.);
  float x=along,z=sqrt(best);
  float wash=1.-smoothstep(51.,90.,x);
  float ripple=.41*chop.x+.37*chop.y;
  float foam=texture(uNoise,p*.098+vec2(.054,.072)*uCruise).r;
  float shadow=(1.-smoothstep(3.,6.2,z))*(1.-smoothstep(30.,39.,x))*smoothstep(-2.,6.,x);
  float bow=(1.-smoothstep(.12,1.45,abs(z-.6-.416*x+ripple)))*smoothstep(-1.,3.,x)*(1.-smoothstep(6.,18.,x));
  float wake=z-.312*x-1.+ripple;
  float wedge=1.-smoothstep(.43,3.7,abs(wake));
  float streak=cos(2.17*wake+.74*sin(.54*x)+1.9*uCruise+1.55*chop.y);
  float waves=wedge*(.49+.51*streak)*smoothstep(4.,18.,x);
  float prop=(1.-smoothstep(1.59,4.91+.122*max(0.,x-34.),abs(z-1.65+ripple)))*smoothstep(31.,37.,x);
  float bubbles=sat(.79*foam+.41+.51*ripple);
  return vec3(shadow,wash*sat((.89*bow+.55*waves+.84*prop)*bubbles),wash*(.56*bow+.64*waves+.51*prop));
}
vec3 hull(vec3 sky,vec2 q){
  if(uCruise<0.)return sky;
  vec4 craft=texture(uCraft,q);
  return mix(sky,craft.rgb,craft.a);
}
vec3 foam(vec3 c,vec3 wake){
  vec3 white=mix(vec3(.135,.255,.314),vec3(.86,.94,.91),uDay);
  return mix(c*(1.-.48*wake.x),white,.73*wake.y);
}
vec3 river(vec3 v,vec2 uv){
 float dist=(uEye.y-uLevel)/max(.0005,-v.y);
 vec2 p=uEye.xz+v.xz*dist;
 float t=uClock;
 vec2 add=cell(p*vec2(.0095,.024)+vec2(.0014*t,t*.005));
 vec2 uv2=mat2(.86,.5,-.5,.86)*p;
 add+=cell(uv2*vec2(.026,.073)+vec2(-t*.005,.019*t))*.79;
 add+=cell(p*vec2(.075,.21)+vec2(.041*t,.076*t))*.67;
 vec3 wake=swell(p,add);
 add+=wake.z*vec2(.43*sin(t*2.61+p.x),.51*cos(t*2.12+p.y));
 vec3 n=normalize(vec3(add.x*.044,1.,add.y*.066));
 float t1=pow(1.-sat(-dot(v,n)),3.);
 float r=smoothstep(4.,680.,dist);
 vec2 q=clamp(uv+add*vec2(.008,.028)*mix(.61,1.,r),.001,.999);
 vec3 reflected=hull(texture(uReflection,q).rgb,q);
 float tone=texture(uNoise,p*.0008).b;
 vec3 depth=mix(vec3(.115,.279,.264),vec3(.205,.405,.414),.52*tone+.17);
 depth*=mix(vec3(.152,.242,.327),vec3(1.),uDay);
 depth=mix(depth,vec3(.22,.293,.35),.49*uWarm);
 vec3 c=mix(depth,reflected*vec3(.84,.91,.91),.26+.64*t1);
 // A green-brown shelf and narrow wavelets fade into the deeper
 // channel. Clamp the baked band at its physical 1536 m footprint.
 vec2 land=p+add*.91;
 float margin=1.-smoothstep(716.,767.,max(abs(land.x),abs(land.y)));
 float nearBank=margin*texture(uLamps,land/1536.+.5).a;
 float shelf=smoothstep(.024,.996,nearBank)*(.45+.25*tone+.12*add.x);
 vec3 shallows=mix(vec3(.059,.139,.154),vec3(.347,.422,.305),uDay);
 c=mix(c,shallows,shelf*(1.-.76*t1));
 float wave=cos(nearBank*54.+add.y*3.+1.7*t);
 float edge=smoothstep(.65,.967,nearBank)*smoothstep(.26,.79,add.y+wave*.77);
 c+=vec3(.183,.213,.192)*edge*(.19+.81*uDay);
 vec3 h=normalize(uSun-v);
 float glitter=pow(max(0.,dot(h,n)),520.);
 float flash=pow(max(0.,dot(h,n)),125.);
 float amount=smoothstep(-.035,.094,uSun.y);
 vec3 sh=(uLight*vec4(p.x,0.,p.y,1.)).xyz*.5+.5;
 if(uMode>0&&max(abs(sh.x-.5),abs(sh.y-.5))<.499){
   float shadow=texture(uShadow,sh);
   amount*=shadow;
   c*=1.-.28*(1.-shadow)*smoothstep(.04,.29,uSun.y);
 }
 c+=(1.17*glitter+.197*flash)*direct()*amount;
 if(uDay<.82){
   vec2 f=lamps(p+add*4.5).rg;
   c+=(vec3(.26,.135,.088)*f.r+vec3(.11,.25,.355)*f.g)*(1.-uDay)*(.62+add.y);
   c+=.27*max(reflected-vec3(.08,.10,.15),vec3(0.))*(1.-uDay);
 }
 c+=vec3(.043,.076,.081)*add.x*(.32+.68*uDay);
 return mix(foam(c,wake),horizon(v),smoothstep(3600.,24500.,dist));
}
// While dragging on a software renderer reuse the last reflected
// scene at the water's world position, never at a stale screen UV.
vec3 movingRiver(vec3 v){
 float d=(uEye.y-uLevel)/max(.0005,-v.y);
 vec2 p=uEye.xz+v.xz*d;
 vec2 wave=cell(p*vec2(.009,.025)+vec2(uClock*.0016,uClock*.004));
 vec4 projected=uLast*vec4(p.x,uLevel,p.y,1.);
 vec2 uv=.5+.5*projected.xy/max(.001,projected.w);
 float ok=step(.001,projected.w)*(1.-smoothstep(.447,.5,max(abs(uv.x-.5),abs(uv.y-.5))));
 vec3 reflected=texture(uReflection,clamp(uv+wave*vec2(.014,.032),.001,.999)).rgb;
 vec3 farColor=horizon(v);
 float shelf=texture(uLamps,p/1536.+.5).a*step(max(abs(p.x),abs(p.y)),766.);
 vec3 deep=mix(vec3(.132,.337,.358),vec3(.279,.394,.317),.64*shelf)+wave.x*.078;
 deep*=mix(vec3(.152,.242,.327),vec3(1.),uDay);
 float t=1.+v.y;
 vec3 light=hull(mix(farColor*.77,reflected,ok),pos*.5+.5+wave*vec2(.007,.025));
 vec3 c=mix(deep,light*.88,.26+.63*t*t*t);
 if(uMode>0){
   vec3 sh=(uLight*vec4(p.x,uLevel,p.y,1.)).xyz*.5+.5;
   float shadow=max(abs(sh.x-.5),abs(sh.y-.5))<.499?texture(uShadow,sh):1.;
   vec3 rough=normalize(vec3(wave.x*.057,1.,wave.y*.085));
   float sparkle=max(0.,dot(normalize(uSun-v),rough));
   c*=1.-.28*(1.-shadow)*smoothstep(.04,.29,uSun.y);
   c+=direct()*shadow*(1.09*pow(sparkle,440.)+.21*pow(sparkle,112.))*smoothstep(.01,.1,uSun.y);
 }
 return mix(foam(c,swell(p,wave)),farColor,smoothstep(3600.,24500.,d));
}
void main(){
 vec4 r=uInv*vec4(pos,.25,1.);
 vec3 dir=normalize(r.xyz/r.w-uEye);
 vec2 uv=pos*.5+.5;
 vec3 c=uMirror==0 && uWaves>0 && dir.y<-.0001?(uWaves==2?movingRiver(dir):river(dir,uv)):sky(dir);
 c+=(grain(gl_FragCoord.xy)-.5)/255.;
 color=vec4(c,1.);
}`;
  const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aN;
layout(location=2) in vec3 aColor;
layout(location=3) in float aMat;
layout(location=4) in vec2 aUv;
layout(location=5) in vec4 aPlacement;
layout(location=6) in vec3 aTint;
layout(location=7) in vec4 aDrive;
layout(location=8) in vec3 aNext;
layout(location=9) in vec3 aNextNormal;
uniform mat4 uVp,uModel;
uniform vec3 uEye;
uniform int uKind;
uniform highp float uClock;
out vec3 P,N,C;
centroid out vec2 U;
flat out int A;
void main(){
 P=aPos;N=aN;C=aColor;U=aUv;
 A=int(aMat+.5);
 if(uKind==1){
  P=(uModel*vec4(P,1.)).xyz;
  N=mat3(uModel)*N;
  A=A==23?25:A==24||A==20?26:A==28||A==29?27:0;
 }else if(uKind==2||uKind==5||uKind==6||uKind==7){
  if(uKind==6){
    // Identical interpolation for the colour and shadow cameras.
    P=mix(P,aNext,aDrive.x);
    N=normalize(mix(N,aNextNormal,aDrive.x));
    float rise=aDrive.y*(1.-smoothstep(.135,.76,P.y));
    P.y+=P.x*rise;
    N=normalize(vec3(N.x-N.y*rise,N.yz));
  }
  if(uKind==5){
    if(A==50)C.r*=aTint.x;
    // Body pitch, axle roll, passenger door opening and brake intensity.
    // Both the shadow and colour passes receive the same rigid transforms.
    if(A==67){
      vec2 w=vec2(cos(aDrive.y),sin(aDrive.y));
      mat2 roll=mat2(w,vec2(-w.y,w.x));
      P.xy=U+roll*(P.xy-U);N.xy=roll*N.xy;
      A=C.r>.31?6:0;
    }else if(A==68){
      P.x+=aDrive.z*U.x;
      P.z+=.076*smoothstep(.0,.24,aDrive.z);
      A=int(U.y+.5);U=vec2(0.);
    }else if(A==69){
      C*=.53+.47*aDrive.w;
    }
    vec2 slope=vec2(cos(aDrive.x),sin(aDrive.x));
    mat2 bank=mat2(slope,vec2(-slope.y,slope.x));
    P.xy=bank*P.xy;N.xy=bank*N.xy;
  }
  if(A==56){
    float spin=aTint.x;
    mat2 roll=mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
    P.xy=roll*P.xy;N.xy=roll*N.xy;
  }
  if(uKind==2 && U.x < -10.){
   // Only character batches encode joints here. Hull deck UVs can
   // extend to negative metre coordinates beyond the stern.
   // Rotate the whole chain (including anything in the hand)
   // and its normals around a fixed shoulder in the local frame.
   float key=-U.x-10.,part=floor(key);
   float y=1.+fract(key),side=mod(part,2.)*2.-1.;
   float z=side*.171*(y<1.32?.91:1.);
   float phase=dot(aPlacement.xz,vec2(.591,1.729))+part;
   float rhythm=sin(2.05*uClock+phase)+.38*sin(3.13*uClock-.51*phase);
   float angle=part<2.?-.129*rhythm:part==3.?.216*rhythm-.082:part==2.?.134*rhythm:.211*rhythm;
   vec2 w=vec2(cos(angle),sin(angle));
   mat2 swing=mat2(w,vec2(-w.y,w.x));
   if(part>=4.) {
    vec2 joint=vec2(.181,z);
    P.xz=joint+swing*(P.xz-joint);N.xz=swing*N.xz;
   }else if(part==2.){
    vec2 joint=vec2(.013,y);
    P.xy=joint+swing*(P.xy-joint);N.xy=swing*N.xy;
   }else{
    vec2 joint=vec2(y,z);
    P.yz=joint+swing*(P.yz-joint);N.yz=swing*N.yz;
   }
  }
  if(uKind==2&&(A==51 || A==52 || U.x< -10.)){
   // Vary the upper body without shifting the feet or the seat.
   // Keep the height constant as a player crosses the pitch.
   float build=fract(dot(aTint,vec3(1.743,.387,1.191)));
   P.y*=1.+.12*(build-.5)*smoothstep(.12,.83,P.y);
  }
  vec2 k=vec2(cos(aPlacement.w),sin(aPlacement.w));
  mat2 r=mat2(k,vec2(-k.y,k.x));
  P.xz=r*P.xz;
  N.xz=r*N.xz;
  P+=aPlacement.xyz;
  if(A==18||A==52||A==63)C*=aTint;
 }else if(uKind==8){
   // Preserve a common root across colour passes. Let distant blades
   // sink into the ground instead of switching off at a tile boundary.
   vec2 k=vec2(cos(aPlacement.w),sin(aPlacement.w));
   mat2 r=mat2(k,vec2(-k.y,k.x));
   P.xz=r*P.xz;N.xz=r*N.xz;
   float wind=.86*sin(dot(aPlacement.xz,vec2(.79,.44))+1.78*uClock)+.36*sin(dot(aPlacement.xz,vec2(.17,-.82))+2.93*uClock);
   float fade=1.-smoothstep(7.,21.,distance(uEye,aPlacement.xyz));
   P.xz+=vec2(.012,.007)*U.y*wind;
   P.y=mix(-.009,P.y,fade);
   P+=aPlacement.xyz;
   C*=aTint*mix(.73,1.124,U.y);
 }else if(uKind==3){
  // Geographic buildings share a unit box. Instance attributes encode
  // east/height/south, azimuth and full width, height and depth.
  vec2 k=vec2(cos(aPlacement.w),sin(aPlacement.w));
  mat2 r=mat2(k,vec2(-k.y,k.x));
  P*=aTint;P.xz=r*P.xz;P+=aPlacement.xyz;
  float warmth=fract(dot(floor(aPlacement.xz),vec2(.04713,.0613)));
  float tone=fract(dot(floor(aPlacement.zx),vec2(.01973,.0173)));
  vec3 stone=mix(vec3(.657,.692,.724),vec3(.878,.853,.784),warmth);
  if(aN.y>.5){
    A=4;
    C=mix(vec3(.491,.525,.512),vec3(.803,.78,.748),tone);
    if(aTint.y<22.&&warmth>.66)C*=vec3(.667,1.08,.965);
    U*=aTint.zx;
  }else{
    bool shortBlock=aTint.y<26.;
    A=shortBlock?29:aTint.y>92.&&tone>.35?7:5;
    C=shortBlock&&tone>.55?mix(vec3(.604,.379,.291),vec3(.78,.684,.604),warmth):stone;
    C*=.9+.125*tone;
    U*=vec2(abs(aN.x)>.5?aTint.z:aTint.x,aTint.y);
  }
  N.xz=r*N.xz;
 }else if(A==13){
  vec2 size=aN.xy;
  if(uKind==4){
    P=aPlacement.xyz;
    U.x+=aPlacement.w;
    size=aTint.xy;
    float rgb=aTint.z;
    C=vec3(floor(rgb/65536.),mod(floor(rgb/256.),256.),mod(rgb,256.))/255.;
  }
  vec2 dir=aN.z<-4.?normalize((uEye-P).xz+vec2(.00001)):vec2(cos(aN.z),sin(aN.z));
  vec2 t=vec2(fract(U.x)-.5,U.y-.53);
  // Only the crown tile is horizontal. Branch azimuths can exceed
  // a full turn, so the angle cannot encode the plane orientation.
  if(U.x>=7.){
   P.xz+=mat2(dir,vec2(-dir.y,dir.x))*(t*aN.xy);
   N=vec3(0.,1.,0.);
   C*=smoothstep(.11,.51,abs(normalize(uEye-aPos).y))*.23+.77;
  }else{
   P+=vec3(dir.y*t.x*size.x,size.y*U.y,-dir.x*t.x*size.x);
   N=normalize(vec3(dir.x*.39+dir.y*t.x,t.y+.35,dir.y*.39-dir.x*t.x));
  }
 }
 gl_Position=uVp*vec4(P,1.);
}`;
  const leaf = `
uniform highp sampler2D uLeaves;
vec4 sprig(vec2 uv){
 float tile=floor(uv.x);
 vec2 base=vec2(mod(tile,4.),floor(tile/4.));
 vec2 coord=vec2(fract(uv.x),1.-uv.y);
 vec2 st=(base+.008+.984*coord)/vec2(4.,2.);
 vec2 dx=dFdx(uv),dy=dFdy(uv);
 float span=max(length(dx),length(dy));
 vec4 c=textureGrad(uLeaves,st,dx*vec2(.25,-.5),dy*vec2(.25,-.5));
 float margin=min(min(coord.x,1.-coord.x),min(coord.y,1.-coord.y));
 c.a*=smoothstep(.005,.039,margin)*(1.-smoothstep(.29,.8,span));
 return c;
}
`;
  const shadow =
    `#version 300 es
precision highp float;
precision highp int;
centroid in vec2 U;
flat in int A;
` +
    leaf +
    `
void main(){if(A==13&&sprig(U).a<.46)discard;}`;
  // Metre-scale basket weave. Fade each joint independently as the
  // bricks become narrower than a pixel. Use the same bond in motion.
  const bond = `
// The same world-space fibres and worn patches survive a switch to
// motion rendering. Keep blades in a cooler green with dry tips.
uniform highp sampler2D uThatch;
vec3 lawn(vec2 q,vec3 base){
  vec2 p=mat2(.903,.43,-.43,.903)*q;
  vec3 bed=texture(uNoise,p*.0173).rgb-.5;
  vec3 tuft=texture(uNoise,(p+.74*bed.gb)*.147).rgb-.5;
  vec3 fleck=texture(uThatch,p*.390625+.145*bed.xy).rgb-vec3(.461,.480,.443);
  float yellow=smoothstep(.11,.67,bed.r+.56*bed.g+.43*tuft.b);
  vec3 v=base*mix(vec3(.80,.893,.87),vec3(.985,.926,.965),yellow);
  v*=.978+.168*bed.b+.12*bed.g+.185*tuft.r+.18*tuft.g;
  return v*(1.+.89*fleck);
}
vec3 basket(vec3 c,vec2 uv){
 vec2 q=uv/.216,w=fwidth(q);
 float flip=mod(dot(floor(q),vec2(1.)),2.);
 vec2 pair=mix(q,q.yx,flip);
 pair.y*=2.;
 vec2 span=mix(w,w.yx,flip)*vec2(1.,2.);
 vec2 mortar=vec2(.012,.021);
 vec2 side=abs(fract(pair+.5)-.5);
 vec2 line=(1.-smoothstep(mortar,mortar+span+.001,side))*(1.-smoothstep(vec2(.13),vec2(.57),span));
 float grain=hash(floor(pair)+flip*17.);
 float gain=1.-smoothstep(.22,1.,max(w.x,w.y));
 return c*(.981-.229*max(line.x,line.y)+gain*.246*(grain-.5))+
     gain*vec3(.081,-.009,-.053)*(hash(floor(pair)+7.)-.5);
}
float joint(float v){
 float k=v*3.15;
 float a=fwidth(k);
 float seam=abs(fract(k+.5)-.5);
 return 1.+(.26-.57*smoothstep(.006,.024,seam))*(1.-smoothstep(.028,.04+a,seam))*(1.-smoothstep(.05,.35,a));
}
`;
  // The display draws an original animated river motif in panel UVs.
  // The light pool depends on distance to the installation, and has
  // no effect on illumination with the ordinary park selected.
  const activity = `
// Signed distance to the painted lines in metres. Integrate across
// the pixel footprint in both the moving and still surface passes. No
// separate coplanar strips to fight the turf at grazing angles.
float marking(float d,float width){
 float w=max(.003,fwidth(d)), a=d-.5*w, b=d+.5*w;
 return clamp((min(b,width)-max(a,-width))/w,0.,1.);
}
// Curved clear coats reflect the river horizon, with a narrow
// highlight on glass and a broader one on the metallic base.
vec3 coachwork(vec3 pos,vec3 n,vec3 c,bool glass){
 vec3 v=normalize(pos-uEye);
 vec3 r=reflect(v,n);
 float a=atan(r.x,r.z);
 float ridge=.036+.023*sin(10.*a)+.016*sin(29.*a+.017*pos.z);
 float sky=smoothstep(ridge-.074,ridge+.065,r.y);
 vec3 env=mix(vec3(.153,.184,.187),vec3(.866,.946,1.)-vec3(.61,.4,.21)*max(0.,r.y),sky);
 env+=.16*exp(-16.*abs(r.y-.148));
 float rim=pow(1.-abs(dot(n,v)),3.);
 return mix(c,env,glass?.35+.42*rim:.083+.28*rim);
}
// Distance along the deck and across it use the same lane pitch as
// the instance paths, including the 79 cm setback on both sides.
vec3 motorway(vec2 uv,vec3 c,float lanes){
 float pitch=lanes>3.5?3.355:3.5166667;
 float x=(uv.x-.79)/pitch;
 float band=1.-smoothstep(lanes*.5-.95,lanes*.5-.36,abs(x-lanes*.5));
 float mark=marking((fract(x+.5)-.5)*pitch,.073);
 float dash=marking((fract(uv.y*.1)-.5)*10.,1.84);
 float wear=abs(abs(fract(x)-.5)*pitch-.731);
 float rubber=1.-smoothstep(.07,.38,wear+fwidth(x)*.56);
 return mix(c*(1.-.107*rubber),vec3(.904,.906,.871),mark*band*dash);
}
float perimeter(vec2 p,vec2 size){
 vec2 q=abs(p)-size;
 return max(q.x,q.y);
}
vec3 footballTurf(vec2 uv,vec3 c){
 vec2 q=abs(uv),s=vec2(37.97,25.50),goal=s-q;
 float pitch=perimeter(uv,s);
 float a=marking(pitch,.074);
 float details=marking(uv.x,.071);
 details=max(details,marking(length(uv)-7.5,.071));
 details=max(details,marking(perimeter(vec2(goal.x,q.y),vec2(14.,16.1)),.069));
 details=max(details,marking(perimeter(vec2(goal.x,q.y),vec2(4.86,8.614)),.069));
 float area=length(vec2(goal.x-9.78,q.y));
 details=max(details,marking(area-7.5,.067)*smoothstep(13.97,14.1,goal.x));
 details=max(details,marking(length(goal)-1.035,.069));
 details=max(details,marking(min(area,length(q)),.189));
 float band=uv.x/11.70, aa=max(.001,fwidth(band));
 float stripe=1.-smoothstep(.25-min(.25,aa*.5),.25+min(.25,aa*.5),abs(fract(band-.25)-.5));
 c*=mix(.94,1.04,mix(stripe,.5,smoothstep(.34,.95,aa)));
 c*=.918+.16*texture(uNoise,uv*.287).g;
 float coverage=max(a,details*(1.-smoothstep(-.015,.09,pitch)));
 return mix(c,vec3(.965,.956,.894),coverage);
}
uniform vec4 uShow;
vec3 spill(vec3 p){
 if(uShow.w<.001)return vec3(0.);
 vec3 q=(p-uShow.xyz)*uShow.w;
 float r=dot(q,q);
 if(r>2.2)return vec3(0.);
 float fall=(1.-smoothstep(.0,2.2,r))/(.51+2.03*r);
 float side=.5+.5*sin(4.2*q.z+3.7*q.x+.37*uClock);
 return mix(vec3(.99,.389,.153),vec3(.174,.441,1.08),side)*fall;
}
// A grazing key on the shoulders and a cooler bounce from the canopy.
vec3 dress(vec3 lit, vec3 n, vec3 p, float height, float dark){
 vec3 toLight=normalize(vec3(-.56,.74,-.37));
 if(uShow.w>.0 && distance(p,uShow.xyz)*uShow.w<2.6)
   toLight=normalize(uShow.xyz-p+vec3(.001,4.,0.));
 float facing=max(0.,dot(n,toLight));
 float bounce=.7+.28*max(n.y,0.);
 float bodyShade=mix(.53,1.,smoothstep(.0,.56,height));
 float contrast=.54+facing*.67;
 return lit*(bounce*bodyShade*mix(.77+.3*facing,contrast,dark));
}
vec3 screenLight(vec2 uv){
 vec2 p=vec2(uv.x,(uv.y-.48)*1.3);
 float t=.31*uClock;
 float line=p.y-.151*sin(p.x*5.7+t)+.073*sin(p.x*9.7-t*1.07);
 vec3 sky=mix(vec3(.024,.044,.151),vec3(.056,.281,.626),.5+.5*sin(5.6*p.x-1.5*p.y+t));
 float crest=abs(line);
 float width=max(.001,fwidth(line));
 float silk=.5+.5*cos(line*93.+1.45*sin(13.5*p.x-t));
 sky+=vec3(.09,.54,.991)*exp(-5.*crest)*(.22+.68*silk);
 sky+=vec3(.84,.45,.183)*exp(-15.*abs(line-.079));
 sky+=vec3(.27,.47,.464)*(1.-smoothstep(.002,.012+width,crest));
 vec2 sun=vec2((p.x-.67)*2.31,p.y-.154);
 sky=mix(sky,vec3(1.21,.61,.247),1.-smoothstep(.134,.144+width,length(sun)));
 return sky;
}
// Interior materials use the room's local floor coordinates in metres.
// Warm indirect light from the counter and ceiling dies away towards
// the port windows. The aperture repeats at the pitch of the stiles.
float pool(vec2 p){return 1./(1.+dot(p,p));}
// The sloping atrium and the two Yanghwa rooms have distinct
// floors, rooflines and lighting. Derive grain and lamp distances
// in the same local coordinate frame as the tables and stairwell.
uniform vec4 uAtrium;
// The ground-light grid has no vertical axis. Compensate for
// overlapping sources from the lobby, boarding zone and café.
float stackedLights(vec3 p){
  if(uAtrium.z==0.)return 1.;
  float x=length(p.xz-uAtrium.xy);
  float k=smoothstep(11.,15.,p.y)*(1.-smoothstep(10.,19.,x));
  return 1.-.624*k;
}
vec3 atriumLight(vec3 lit,vec3 col,vec3 p,vec3 n,vec3 toEye,int k){
 vec2 v=p.xz-uAtrium.xy;
 vec2 q=vec2(dot(v,uAtrium.zw),dot(v,vec2(-uAtrium.w,uAtrium.z)));
 float h=p.y-16.14;
 float ceiling=4.67+min(0.,q.x+1.22)*.192-h;
 float up=sat(n.y);
 float rim=min(min(q.y+1.03,9.29-q.y),min(q.x+6.56,9.22-q.x));
 float sky=pool(vec2(.72*rim,.081*h));
 vec2 lamps=vec2(mod(q.x+6.56,3.286)-1.643,min(abs(q.y-1.67),abs(q.y-6.67)));
 float glow=pool(lamps*.943);
 float under=pool(vec2((q.x-6.318)*1.66,(q.y-1.44)*1.54));
 float occlusion=1.-.386*(1.-smoothstep(.037,.48,rim))*(1.-smoothstep(.06,.72,h));
 vec3 tint=vec3(1.,.69,.409);
 vec3 fill=.443*uDay*sky*vec3(.759,.903,1.);
 vec3 warm=tint*(.125+.244*glow+.434*under);
 vec3 c=lit*(.73+.14*uDay)+col*col*(fill+warm)*(.59+.66*up);
 if(k==57||k==59||k==62){
   vec2 u=q;
   if(k!=59&&abs(q.x)>4.)u=u.yx;
   float grain=mix(h,u.y,abs(n.y))*121.+2.17*sin(1.341*u.x+u.y*5.533)+sin(u.y*48.217)*1.707;
   float sharp=1.-smoothstep(.39,2.28,fwidth(grain));
   c*=1.+sharp*(.099*sin(grain)+.056*sin(.673*grain));
   if(k==59){
     vec2 board=vec2(u.y/.183,(u.x+2.11*hash(vec2(floor(u.y/.183),13.62)))/2.45);
     vec2 end=abs(fract(board+.5)-.5);
     vec2 w=fwidth(board)+.0002;
     vec2 line=(1.-smoothstep(vec2(0.),w+vec2(.017,.002),end))*min(vec2(1.),vec2(.013,.001)/w);
     c*=.864+.246*hash(floor(board));
     c*=1.-.33*max(line.x,line.y);
     float seat=1.-smoothstep(.35,1.38,abs(q.x+5.946));
     float trough=1.-smoothstep(.034,.61,length(max(abs(q-vec2(-2.333,3.652))-vec2(.546,1.127),0.)));
     float deck=1.-smoothstep(.032,.675,length(max(abs(q-vec2(4.03,3.44))-vec2(2.97,1.018),0.)));
     occlusion*=1.-.471*seat-.59*trough-.426*deck;
   }else if(k==62&&up>.5&&q.x<-5.34){
     float plate=length(max(abs(q-vec2(-5.928,5.698))-vec2(.236,.256),0.));
     float cups=min(min(length(q-vec2(-5.907,6.083)),length(q-vec2(-6.014,3.614))),
                    min(length(q-vec2(-6.027,4.829)),length(q-vec2(-6.027,6.917))));
     float shade=smoothstep(.025,.208,min(cups,plate+.034));
     occlusion*=.379+.621*shade;
   }
 }else if(k==58){
    c+=.19*col*sky*uDay;
    occlusion*=1.-.26*(1.-smoothstep(.0,.18,min(rim,ceiling)));
 }
 if(k==60||k==61||k==62){
    vec3 r=reflect(-normalize(toEye),n);
    float l=pow(sat(1.-abs(dot(n,normalize(toEye)))),3.);
    float highlights=pow(max(0.,r.y),15.)+pow(max(0.,-r.x*.88+r.z*.44),34.);
    c+=(.033+.111*uDay)*vec3(.62,.75,1.)*l+(.092+.18*uDay)*vec3(1.,.814,.589)*highlights*(k==62?.44:1.);
 }
 return c*occlusion;
}
vec3 roomLight(vec3 lit,vec3 col,vec2 q,float y,vec3 n,vec3 toEye,int kind){
 float h=y-10.246;
 float off=mod(q.x+1.333,2.666)-1.333;
 float hole=length(vec2(off,h-1.530));
 float edge=min(min(q.y+1.617,4.152-q.y),14.76-abs(q.x));
 float ceiling=3.06-h;
 float up=sat(n.y),side=1.-abs(n.y);
 float wall=1.-smoothstep(.12,.82,edge);
 vec2 spot=vec2(mod(q.x+1.2745,2.549)-1.2745,min(abs(q.y-.217),abs(q.y-2.613)));
 float sunbeam=pool(vec2(hole,4.152-q.y))*.84;
 float bulbs=pool(spot*.83);
 float barLight=smoothstep(.41,1.84,q.x)*pool(vec2((q.y-.42)*1.07,(h-1.31)*1.41));
 vec3 warm=vec3(1.,.72,.443)*(.143+.242*bulbs+.602*barLight);
 vec3 fill=vec3(.642,.755,.89)*uDay*(.178+.41*sunbeam);
 vec3 bounce=col*col*(warm+fill)*(.76+.39*up);
 vec3 c=lit*mix(.71,.39,1.-uDay)+bounce;
 float ao=(1.-.47*wall*(1.-smoothstep(0.,.33,h)))*
          (.544+.456*smoothstep(.005,.26,min(h,ceiling)+.06*up));
 // Direct and indirect grain. Furniture has no plank joints.
 if(kind==57||kind==59||kind==62){
    float v=side*h+(1.-side)*q.y;
    float grain=v*114.+2.9*sin(q.x*1.913+v*4.73)+1.082*sin(v*46.+q.x*.771);
    float texel=max(.001,fwidth(grain));
    float wave=sin(grain)+.48*sin(grain*2.88+3.5*sin(q.x*.6));
    c*=1.+.057*wave*(1.-smoothstep(.49,3.9,texel));
    if(kind==59){
      float slat=q.y/.167;
      float end=(q.x+2.63*hash(vec2(floor(slat),91.6)))/2.115;
      float joint=marking(fract(slat)-.5,.006)+marking(fract(end)-.5,.0008);
      c*=1.-.28*sat(joint)+.115*(hash(floor(vec2(slat+.5,end+.5)))-.5);
      ao*=.495+.505*smoothstep(.07,.91,edge);
      float counter=smoothstep(1.25,1.723,q.x)*(1.-smoothstep(.96,1.614,q.y));
      ao*=1.-counter*.67;
      float nearTable=pool(vec2(off,q.y-.377)*3.8)*step(q.x,1.);
      float nearStool=pool(vec2(abs(off)-.739,q.y-.377)*6.)*step(q.x,1.);
      float nearBench=pool(vec2(off-.286,q.y-2.697)*5.1);
      ao*=1.-.65*nearTable-.46*nearStool-.48*nearBench;
      ao*=1.-.51*smoothstep(2.68,3.59,q.y);
    }else if(kind==62&&up>.6){
      float vessel=min(length(vec2(off+.36,q.y-3.469)),length(vec2(off-.514,q.y-3.557)));
      if(q.x>1.334)vessel=length(vec2(off-.194,q.y-3.598));
      if(q.y<2.)vessel=length(vec2(off-.084,q.y-.291));
      ao*=.45+.55*smoothstep(.009,.171,vessel);
    }
 }else if(kind==58){
    ao*=.681+.319*smoothstep(.82,.989,hole);
    c+=col*vec3(.20,.183,.149)*sunbeam;
 }
 if(kind==60||kind==61){
   vec3 r=reflect(-normalize(toEye),n);
   float band=pow(max(0.,r.y),11.);
   c+=vec3(.298,.231,.165)*band+
       vec3(.052,.073,.092)*uDay*pow(sat(1.-abs(dot(n,normalize(toEye)))),3.);
   c*=.931+.139*up;
 }
 return c*ao;
}
vec3 cotton(vec3 color,vec2 uv){
 vec2 col=abs(fract(uv*3.64)-.5);
 vec2 sw=smoothstep(vec2(.116),vec2(.136),col);
 float keep=1.-smoothstep(.083,.191,max(fwidth(uv.x),fwidth(uv.y)));
 return mix(color,vec3(.953,.912,.826),(.55-.24*sw.x-.24*sw.y)*keep);
}
`;
  // Premultiplied glass, contact shadows and soft lights. Opaque
  // geometry has already contributed its colour and depth.
  const effects = `#version 300 es
precision highp float;
precision highp int;
in vec3 P,N,C;
centroid in vec2 U;
flat in int A;
out vec4 color;
uniform float uDay,uClock;
uniform vec3 uEye;
uniform vec4 uAtrium;
void main(){
 vec2 v=2.*U-1.;
 float gain;
 if(A==54){
   // Screen-space coverage for a knotted goal net. As the threads
   // become subpixel, converge to their mean opacity to avoid moiré.
   vec2 cells=U/.132;
   vec2 d=abs(fract(cells+.5)-.5),w=max(fwidth(cells),vec2(.001));
   vec2 fine=clamp((.029+.5*w-d)/w,0.,1.);
   fine=mix(fine,vec2(.058),smoothstep(.23,.89,w));
   float coverage=1.-(1.-fine.x)*(1.-fine.y);
   float a=.73*coverage;
   color=vec4(C*a*(.5+.5*uDay),a);
   return;
 }
 if(A==53){
   // One outward face per window. Moving the lens changes both
   // the reflection and the view through to the physical interior.
   vec3 view=normalize(uEye-P),n=normalize(N);
   float facing=dot(view,n);
   if(facing<.001)discard;
   float fresnel=pow(1.-facing,4.);
   vec3 r=reflect(-view,n);
   float azimuth=atan(r.x,r.z);
   float ridge=.033+.016*sin(azimuth*11.)+.028*sin(azimuth*24.);
   float field=smoothstep(ridge-.038,ridge+.018,r.y);
   vec3 c=mix(vec3(.126,.223,.171),vec3(.77,.87,.99)-.25*max(0.,r.y),field);
   c+=.07*exp(-19.*abs(r.y-.101));
   c=mix(c,C,.27)*(.29+.71*uDay);
   float alpha=clamp(.16+.22*uDay+.46*fresnel,0.,.89);
   if(uAtrium.z!=0.&&P.y>12.5&&C.r<.411&&length(P.xz-uAtrium.xy)<14.6){
     // Outward-only blue solar glass. From a table inside the rays
     // remain unobstructed. Transmit more of the room after dusk.
     alpha=clamp(.123+.56*uDay+.25*fresnel,0.,.86);
     c*=vec3(.249,.383,.487)+.24*fresnel;
   }
   color=vec4(c*alpha,alpha);
   return;
 }
 if(A==50){
   float r=dot(v,v);
   color=vec4(.0,.0,.0,C.r*(1.-smoothstep(.0,1.,r))/(1.+2.8*r));
   return;
 }
 if(A==48){
   float r=dot(v,v);
   gain=.19*exp(-4.1*r)+.58*exp(-24.*r);
 }else{
   float face=abs(dot(normalize(P-uEye),normalize(N)));
   gain=.148*face*pow(1.-min(1.,abs(v.x)),1.1)*(1.-U.y)*(.94+.06*sin(1.7*uClock+P.z));
 }
 float falloff=1.-smoothstep(88.,207.,length(uEye-P));
 color=vec4(C*gain*falloff*(1.-smoothstep(.07,.79,uDay)),0.);
}`;
  // A live second draw of just two triangles over the retained far
  // water. A fixed camera may reuse colour and depth, but never the
  // ripples. Opaque pads, decks and people already own their depth.
  const basin =
    `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 P,C;
centroid in vec2 U;
out vec4 color;
uniform highp sampler2D uPool;
uniform sampler2DShadow uLocal,uShadow;
uniform mat4 uLast,uClose,uLight;
uniform int uNear;
uniform float uGain;
` +
    atmosphere +
    `
void main(){
 vec2 p=P.xz;
 float t=uClock;
 vec3 ray=P-uEye;
 float d=length(ray); ray/=max(.001,d);
 // Short cross-wind waves on deep, still water, with a fine
 // capillary component that vanishes before it can alias.
 float far=smoothstep(.31,1.2,max(fwidth(p.x),fwidth(p.y)));
 vec2 swell=texture(uNoise,p*vec2(.025,.063)+vec2(.0016,-.0045)*t).rg-.5;
 vec2 small=texture(uNoise,vec2(p.y-.3*p.x,p.x+.3*p.y)*vec2(.092,.17)+vec2(.0035,.013)*t).gr-.5;
 float ripple=.19*sin(.88*t+2.81*p.x-5.71*p.y)+.072*sin(1.51*t+1.33*p.x+12.9*p.y);
 vec2 wave=.71*swell+(.51*small+vec2(.46*ripple,ripple))*(1.-far);
 vec3 n=normalize(vec3(.039*wave.x,1.,.062*wave.y));
 float face=sat(-dot(n,ray));
 float fresnel=.0204+.9796*pow(1.-face,5.);
 // Reproject during movement, discarding out-of-frame samples
 // rather than stretching a single border texel across the tank.
 vec4 last=uLast*vec4(P,1.);
 vec2 uv=last.xy/max(.0001,last.w)*.5+.5;
 vec2 jitter=wave*vec2(.012,.024)*(.66+.34*smoothstep(.3,3.,d));
 vec2 edge=min(uv,1.-uv);
 float inset=smoothstep(.0,.033,min(edge.x,edge.y))*step(.0,last.w);
 vec3 reflected=texture(uPool,clamp(uv+jitter*inset,.001,.999)).rgb;
 vec3 sky=horizon(ray)*(.38+.62*uDay);
 reflected=mix(sky,reflected,inset);
 float light=1.;
 if(uNear==1){
   vec3 q=(uClose*vec4(P+vec3(0.,.039,0.),1.)).xyz*.5+.5;
   if(max(abs(q.x-.5),abs(q.y-.5))<.486)light=texture(uLocal,q-vec3(0.,0.,.000027));
 }else if(uNear==2){
   vec3 q=(uLight*vec4(P+vec3(0.,.18,0.),1.)).xyz*.5+.5;
   light=texture(uShadow,q-vec3(0.,0.,.000074));
 }
 float detritus=texture(uNoise,p*.029+swell*.004).g;
 vec3 depth=mix(vec3(.095,.219,.181),C*vec3(.89,.845,.76),detritus*.73);
 depth*=mix(vec3(.15,.22,.29),vec3(1.),uDay);
 depth*=mix(.57,1.,light);
 depth=mix(depth,vec3(.225,.238,.19),.38*uWarm);
 vec3 c=mix(depth,reflected*vec3(.91,.96,.974),.18+.75*fresnel);
 float glint=pow(sat(dot(reflect(ray,n),uSun)),391.);
 c+=direct()*(.72*glint*light*uDay);
 c+=vec3(.35,.17,.079)*lamps(p).x*(1.-uDay);
 c=haze(c,ray,d);
 c+=(grain(gl_FragCoord.xy)-.5)/255.;
 color=vec4(c,uGain);
}`;
  const surface =
    `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 P,N,C;
centroid in vec2 U;
flat in int A;
out vec4 color;
uniform mat4 uLight,uClose,uActors,uDistrict;
uniform sampler2DShadow uShadow,uLocal,uCast,uBlocks;
uniform int uMode,uMirror,uNear,uKind,uMobile;
uniform float uClipY;
uniform vec3 uFoot;
uniform highp sampler2D uSigns,uCover,uStones,uIvy;
uniform vec4 uCrop;
` +
    leaf +
    atmosphere +
    bond +
    activity +
    `
float shadowTap(sampler2DShadow map,vec3 coord,float texel){
 coord.z-=.000061;
 return .25*(texture(map,coord+vec3(.5,-.38,0.)*texel)+texture(map,coord+vec3(-.43,.56,0.)*texel)+texture(map,coord+vec3(-.5,-.56,0.)*texel)+texture(map,coord+vec3(.49,.5,0.)*texel));
}
float shade(vec3 n){
 if(uMode==0||uSun.y<.015)return 1.;
 vec3 p=P+n*.095;
 if(uNear==1){
   vec3 l=(uClose*vec4(p,1.)).xyz*.5+.5;
   if(max(abs(l.x-.5),abs(l.y-.5))<.49)return shadowTap(uLocal,l,1./1536.);
 }
 vec3 q=(uLight*vec4(p+n*.27,1.)).xyz*.5+.5;
 float local=1.;
 if(max(abs(q.x-.5),abs(q.y-.5))<.496)local=shadowTap(uShadow,q,1./2048.);
 if(max(abs(P.x),abs(P.z))<290.||local<.02)return local;
 vec3 outer=(uDistrict*vec4(P+n*1.15+uSun*1.43,1.)).xyz*.5+.5;
 if(max(abs(outer.x-.5),abs(outer.y-.5))>.49)return local;
 return min(local,.16+.84*texture(uBlocks,outer));
}
float seam(float x,float w){
 float d=abs(fract(x+.5)-.5);
 float a=fwidth(x);
 return (1.-smoothstep(w,w+a+.001,d))*(1.-smoothstep(.24,.69,a));
}
// Average a periodic marking over the screen pixel. Expanding the
// paint's width with fwidth would turn the far lanes into a zebra stripe.
float painted(float x,float coverage){
  return floor(x)*coverage+min(fract(x),coverage);
}
float strokes(float x,float coverage){
 float span=max(.0001,fwidth(x));
 float q=x+.5*coverage;
 return clamp((painted(q+.5*span,coverage)-painted(q-.5*span,coverage))/span,0.,1.);
}
float tile(vec2 p,float w){
 return max(seam(p.x,w),seam(p.y,w));
}
float specular(vec3 n,vec3 d,float e){
 return pow(max(0.,dot(normalize(uSun-d),n)),e);
}
void main(){
 if(P.y<uClipY)discard;
 vec3 n=normalize(N);
 vec3 ray=P-uEye;
 float d=length(ray);ray/=max(.001,d);
 vec3 col=C;
 bool isTree=A==13;
 float ao=1.,emission=0.,shine=0.;
 if(isTree){
   if(U.x>=7.&&abs(ray.y)<.56)discard;
   vec4 c=sprig(U);if(c.a<.45)discard;
   col*=c.rgb*vec3(1.37,1.24,1.48);
   ao=.71+.36*U.y;
 }else if(A==15||A==71){
   vec4 a=texture(uSigns,U);if(a.a<.1)discard;col*=a.rgb;emission=.28;
 }else if(A==14){
   float shade=.44+.64*sat(dot(n,uSun));
   float rough=(texture(uNoise,P.xz*.0064).g-.5)+.51*(texture(uNoise,P.xz*.018).b-.5);
   vec2 uv=uCrop.xy+P.xz*uCrop.zw;
   vec2 density=texture(uCover,uv).rg;
   float tree=smoothstep(.02,.85,density.r);
   float city=smoothstep(.09,.83,density.g);
   float zone=1.-smoothstep(.44,.499,max(abs(uv.x-.5),abs(uv.y-.5)));
   vec3 green=mix(vec3(.522,.537,.375),vec3(.131,.316,.158),tree);
   vec3 built=mix(vec3(.345,.362,.374),vec3(.616,.604,.586),.5+rough);
   vec3 local=mix(green,built,city);
   vec3 c=mix(col,local,zone)*(.235+.765*uDay)*(shade+.24*rough);
   c=mix(c,vec3(.247,.356,.27)*(.21+.79*uDay),.26*smoothstep(31.,120.,P.y));
   c=mix(c,vec3(.091,.15,.224),.13);
   color=vec4(haze(c,ray,.88*d),1.);
   return;
 }
 vec2 pt=abs(n.y)>.55?P.xz:U;
 vec3 breakup=texture(uNoise,pt*.29).rgb;
 float variation=texture(uNoise,pt*.013).b-.5;
 float grainy=breakup.r-.5;
 if(A==28){
   // R is the WorldCover tree fraction and G the built fraction.
   // Use local detail to break up contours at the 8-pixel cell scale.
   vec2 local=mat2(.826,.563,-.563,.826)*P.xz;
   float mass=texture(uNoise,local*.0077).g;
   vec2 mixCover=texture(uCover,uCrop.xy+(P.xz+14.*(breakup.xy-.5))*uCrop.zw).rg;
   float grove=smoothstep(.02,.81,mixCover.r+.15*variation);
   float paved=smoothstep(.09,.91,mixCover.g+.27*(mass-.5));
   vec3 green=mix(vec3(.497,.589,.354),vec3(.176,.312,.177),grove);
   vec3 city=mix(vec3(.388,.427,.423),vec3(.626,.615,.573),mass);
   col=mix(green,city,paved);
   col+=.086*variation+.088*grainy;
   ao=.83+.18*mass;
   emission=.191*smoothstep(.55,.67,breakup.r)*paved;
 }else if(A==1){
   col=lawn(P.xz,col);
 }else if(A==74){
   ao=.81+.22*U.y;
 }else if(A==55){
   col=footballTurf(U,col);
 }else if(A==2||A==9){
   vec2 b=pt*(A==2?vec2(2.4,4.8):vec2(4.,10.));
   b.x+=.5*mod(floor(b.y),2.);
   float wall=hash(floor(b))-.5;
   float gap=tile(b,.016);
   col*=1.+.12*wall*(1.-smoothstep(.25,.64,fwidth(b.x)))+.12*grainy+.20*variation;
   col*=.94+.12*texture(uNoise,pt*.269).a;
   col=mix(col,vec3(.39,.37,.325),.365*gap);
 }else if(A==65||A==66){
   col=motorway(U,col,A==66?4.:3.)*(1.+.18*grainy+.092*variation);
 }else if(A==3){
   col*=1.+.14*grainy+.07*variation;
   float line=strokes((U.x-.53)/3.35,.046);
   float edge=1.-smoothstep(.41,.82,abs(U.x-.53));
   float lane=line*max(edge,strokes(U.y*.095,.419));
   col=mix(col,vec3(.925,.918,.886),.84*lane);
 }else if(A==4){
   col*=1.+.16*variation+.08*grainy-.11*seam(pt.x*.61,.015);
 }else if(A==5||A==17||A==7||A==29){
   vec2 a=U/(A==17?vec2(.175,1.):A==7?vec2(1.75,3.6):A==29?vec2(3.4,3.12):vec2(2.58,3.14));
   vec2 e=abs(fract(a)-.5),size=fwidth(a);
   float glass=A==17?.94:A==7?.944:A==29?.557:.758;
   vec2 pane=1.-smoothstep(vec2(.5*glass-.025),.5*glass+.022+min(.14*size,vec2(.1)),e);
   float q=mix(pane.x*pane.y,glass*glass,smoothstep(.32,1.12,max(size.x,size.y)));
   float light=hash(floor(a)+floor(P.zx*.016));
   vec3 reflected=mix(vec3(.19,.255,.30),vec3(.68,.81,.878),sat(.3+reflect(ray,n).y*.9+light*.32));
   float altitude=sat(P.y/247.);
   vec3 tint=mix(vec3(.167,.276,.335),vec3(.69,.79,.86),sat(.23+.62*altitude+.21*n.x-.145*n.z));
   if(A==7)reflected=mix(reflected,tint,.7);
   float skyline=smoothstep(.21,.84,texture(uNoise,P.xz*.00059+P.yy*.00032).b);
   reflected*=.87+.168*skyline+.12*altitude;
   if(A==17)reflected=mix(vec3(.586,.393,.191),vec3(.961,.778,.445),.21*light+.39*skyline+.4*altitude);
   if(abs(n.y)<.35){
    if(A==5||A==29){
      // Alternating service cores, balcony slabs and vertical spandrel bands.
      float wall=smoothstep(.74,.78,fract(a.x*.177))*(1.-smoothstep(.946,.987,fract(a.x*.177)));
      q*=1.-.84*wall;
      col*=.94+.06*wall-.14*seam(a.y,.049);
    }
    col=mix(col,reflected,q);
    if(A==7||A==17)col*=1.-.12*seam(U.y/(A==7?3.6:1.),.042);
    float block=hash(floor(P.xz*.018));
    emission=(smoothstep(.71,.77,light)*(.42+.54*block)+.095*block)*q;
    shine=specular(n,ray,46.)*q+pow(1.-abs(dot(ray,n)),4.)*.18*q;
   }
 }else if(A==76){
   // Rolled flanges and the vertical lap joints have rows of heads.
   vec2 edge=abs(fract(U/vec2(2.34,1.11)+.5)-.5)*vec2(2.34,1.11);
   float line=1.-smoothstep(.01,.04,min(edge.x,edge.y));
   vec2 cell=fract(U*vec2(8.54,8.1)+.5)-.5;
   float pins=1.-smoothstep(.08,.152,min(edge.x,edge.y));
   float head=length(cell);
   float near=1.-smoothstep(.009,.092,max(fwidth(U.x),fwidth(U.y)));
   float seam=1.-smoothstep(.076,.11,edge.x);
   float light=mix(-.23,.31,smoothstep(-.11,.14,-cell.y));
   float rivet=(light-.11)*(1.-smoothstep(.13,.26,head));
   col*=1.+variation*.108-.11*seam+near*(-.205*line+pins*rivet);
   shine=.38*specular(n,ray,31.);
 }else if(A==77){
   // Lime wash and sediment at the waterline, seams and runoff above.
   vec2 u=vec2(P.x+.73*P.z,P.y);
   float bleed=texture(uNoise,u*vec2(.022,.0022)).g;
   float stain=texture(uNoise,P.xz*.011).r;
   float wet=1.-smoothstep(.09,.68,P.y-.19*stain);
   float tide=1.-smoothstep(.025,.09,abs(P.y-.79-.073*bleed));
   float course=abs(fract((P.y-.06)*.636)-.5);
   float seam=(1.-smoothstep(.002,.009,course))*(1.-smoothstep(.006,.061,fwidth(P.y)));
   col*=.903+.128*stain+.089*bleed-.14*seam-.042*grainy;
   col=mix(col,vec3(.27,.282,.192),.58*wet+.18*tide);
 }else if(A==78){
   // Local quartz flakes with a finer mica grain. The coarser cloudy
   // component stays continuous at the joints between blocks.
   float q=texture(uNoise,U*.744).a;
   float trace=texture(uNoise,vec2(P.x-.757*P.z,P.y)*.076).r;
   float chips=smoothstep(.71,.86,q);
   float mica=texture(uNoise,U*1.373).b;
   col*=.968+.094*grainy+.117*(trace-.5)-.232*chips+.355*(mica-.5);
   shine=.14*specular(n,ray,24.);
 }else if(A==75){
   vec3 v=reflect(ray,n);
   float glint=.5+.5*sin(v.x*7.+v.z*5.);
   col=mix(col*.338,vec3(.589,.798,.906),sat(.43+.59*v.y+.12*glint));
   col*=.72+.19*smoothstep(.007,.71,U.y);
   float light=.3+.42*(1.-smoothstep(.09,.26,abs(U.y-.819)));
   col=mix(vec3(.996,.69,.396),col,smoothstep(.18,.79,uDay));
   emission=light;
   shine=.31*specular(n,ray,76.);
 }else if(A==63||A==64){
   col=coachwork(P,n,col,A==64);
   shine=specular(n,ray,A==64?127.:79.)*.79;
 }else if(A==6||A==18){
   shine=specular(n,ray,28.)*.46;col*=1.+.084*variation;
 }else if(A==44){
   // Solid seat boards have physical gaps. Run fibres down the length,
   // leaving the exposed end grain slightly darker.
   vec2 fibre=U*vec2(.014,.48);
   fibre.y+=.012*sin(U.x*6.2+U.y*11.);
   float grainLine=texture(uNoise,fibre).r;
   float planed=texture(uNoise,fibre*vec2(1.4,3.6)).a;
   col*=.87+.22*grainLine+.11*planed;
   col*=.86+.14*smoothstep(0.,.017+fwidth(U.y),U.y);
   shine=.034*specular(n,ray,21.);
 }else if(A==8||A==21||A==23){
   vec2 p=A==8?U.yx:U;
   col*=1.+.25*(texture(uNoise,p*vec2(.366,.017)).r-.5)+.12*grainy-.36*seam(p.y*(A==23?3.:6.35),.022);
 }else if(A==10||A==11||A==16||A==20){
    float sparkle=texture(uNoise,pt*2.6).g-.5;
    if(A==20){
      vec2 bark=U*vec2(3.07,.17);
      bark.x+=.125*(texture(uNoise,U*.067).g-.5);
      vec3 grooves=texture(uNoise,bark).rgb-.5;
      col*=.84+.34*grooves.g+.29*grooves.r+.21*grooves.b+.11*texture(uNoise,bark*2.).a;
    }
    col*=1.+.45*grainy+.38*variation+.28*sparkle;
    if(A==16){
      vec2 block=U*vec2(.67,1.18);block.x+=.46*floor(block.y);
      col*=.97-.26*tile(block,.024)+.26*(hash(floor(block))-.5);
      float stain=texture(uNoise,U*vec2(.075,.017)).g;
      float level=P.y+.31*breakup.b-.75*stain+.09*grainy;
      col*=.48+.52*smoothstep(.08,2.23,level);
      col*=1.-.19*stain+.064*variation;
      col=mix(col,col*vec3(.63,.79,.4),.66*(1.-smoothstep(.1,3.29,level))*smoothstep(.21,.78,stain));
    }
    if(A==20){
      if(C.b>.75){
        // Dark lenticels interrupt the paper-like birch bark.
        vec2 b=vec2(U.x+.29*P.z,U.y+.037*grainy+.102*P.x);
        float marks=texture(uNoise,b*vec2(.208,.883)).r;
        float scars=texture(uNoise,b*vec2(.066,.064)).g;
        float fade=1.-smoothstep(.011,.075,fwidth(b.y));
        col*=1.-.72*smoothstep(.77,.94,marks+.124*scars)*fade;
        col*=.54+.46*smoothstep(.09,1.23,U.y+scars-.433);
      }
    }
 }else if(A==40){
   float grime=texture(uNoise,U*.23).r;
   col=basket(col,U)*(.896+.171*grime+.31*grainy+.22*variation);
   col*=mix(vec3(.74,.81,.61),vec3(1.),smoothstep(.08,.37,grime));
 }else if(A==41){
   float fibre=texture(uNoise,U*vec2(3.8,.14)).a;
   col*=joint(U.y)*(.87+.3*fibre+.13*variation+.13*grainy);
   ao*=.58+.42*smoothstep(6.5,9.84,P.y);
   shine=.078*specular(n,ray,17.);
 }else if(A==72){
    // The pad UV is a disk centred on its petiole. Bend fine
    // secondary veins slightly as they branch toward the rim.
    vec2 q=2.*U-1.;
    float r=length(q);
    float s=atan(q.y,q.x+.00004)*2.546479;
    float close=1.-smoothstep(.014,.1,fwidth(r));
    float radial=abs(fract(s+.054*sin(6.*r)+.5)-.5);
    float split=abs(fract(7.5*r-.88*radial+.036*grainy)-.5);
    float mainVein=1.-smoothstep(.009,.027+fwidth(s),radial*r);
    float sideVeins=(1.-smoothstep(.0,.092,split))*smoothstep(.145,.62,r);
    float lip=smoothstep(.925,.99,r);
    float detail=.124*mainVein+.068*sideVeins+.114*lip-.15*radial;
    col*=.91+.12*r+close*(detail+.093*grainy+.094*variation);
    n=normalize(n+vec3(q.x,.0,q.y)*(.045*radial+.096*lip));
    shine=.196*specular(n,ray,49.)+.104*pow(1.-sat(-dot(ray,n)),3.);
 }else if(A==73){
    float ribs=.5+.5*sin(39.*U.y+2.7*U.x);
    col*=.89+.16*U.x+.061*ribs;
    shine=.08*specular(n,ray,21.);
 }else if(A==42){
   col*=(.78+.33*U.y+.139*seam(U.x+.5,.031)+.18*grainy)*(1.-.11*seam(U.x*4.+U.y,.066));
   shine=.043*specular(n,ray,11.)+.046*U.y;
 }else if(A==43){
   col*=.61+.32*cos(U.x*112.)*(1.-smoothstep(.012,.047,fwidth(U.x)));
 }else if(A==36){
   vec2 q=U*.26;
   vec3 stone=texture(uStones,q+.012*breakup.rg).rgb;
   col=mix(col,stone,.84);
   col*=1.05+.24*grainy+.23*variation;
 }else if(A==37){
   vec2 p=U/vec2(2.28,1.24);
   float rinse=texture(uNoise,U*vec2(.092,.012)).r;
   float pores=texture(uNoise,U*.71).b;
   float dirt=sat(.46*breakup.g+.27*pores+.65*rinse-.174);
   float streak=smoothstep(.098,.82,dirt);
   float bore=1.-smoothstep(.012,.025,length(fract(p*2.+.25)-.5)*.79);
   float form=tile(p,.004);
   float near=1.-smoothstep(.031,.24,fwidth(p.y));
   col*=1.02+.15*variation+.204*grainy+.39*(pores-.5)-.086*form-.38*bore*near;
   col=mix(col,col*vec3(.5,.57,.33),.58*streak);
   if(abs(n.y)<.25){
     float splash=1.-smoothstep(0.,1.7,U.y+.57*(1.-dirt));
     col*=1.-.31*splash-.18*streak*smoothstep(.59,.93,rinse);
     ao*=.71+.29*smoothstep(.0,1.,U.y);
   }
 }else if(A==38){
   vec3 leaf=texture(uIvy,U*vec2(.67,-.68)).rgb;
   vec3 moss=texture(uIvy,U.yx*.467+.11).rgb;
   col*=mix(leaf,moss,.31)*vec3(3.48,2.54,4.14);
   col*=.98+.42*grainy+.35*(breakup.b-.5)+.33*variation;
   ao*=.69+.32*smoothstep(6.32,9.68,P.y);
   shine=.083*specular(n,ray,20.)*leaf.g;
 }else if(A==32||A==33||A==34||A==35){
   // Near architecture. Meter-scale seams fade into their mean
   // coverage when a panel or mullion fits inside a screen pixel.
   if(A==32){
     float joint=tile(U/vec2(2.44,1.24),.0058);
     float panel=hash(floor(U/vec2(2.44,1.24)));
     col*=.972+.051*panel+.051*variation+.064*grainy-.128*joint;
     col*=.84+.16*smoothstep(.0,.36,U.y);
     shine=specular(n,ray,54.)*.085;
   }else if(A==33){
     vec3 bounce=reflect(ray,n);
     float sky=sat(.45+.97*bounce.y);
     float pattern=texture(uNoise,bounce.xz*.26+bounce.yy*.05).g-.5;
     float strips=seam(U.x/.106,.095);
     col=mix(col,vec3(.637,.785,.825),.31*sky);
     col*=.95+.11*sky+.11*pattern-.101*strips-.095*tile(U/vec2(3.84,2.94),.006);
     emission=.09+.61*step(.4,abs(n.x)+abs(n.z));
     shine=specular(n,ray,32.)*.29;
   }else if(A==34){
     if(abs(n.y)<.66){
       vec3 bounce=reflect(ray,n);
       float stripe=hash(floor(vec2(U.x/1.34,U.y/3.83)));
       float glass=1.-tile(U/vec2(1.34,3.83),.015);
       float high=sat(.41+.74*bounce.y);
       float skybox=texture(uNoise,vec2(atan(bounce.x,bounce.z)*.392,bounce.y*.084)).r;
       vec3 field=mix(vec3(.226,.296,.298),vec3(.757,.864,.897),sat(high+.59*(skybox-.5)));
       col=mix(vec3(.154,.186,.194),mix(C*.97,field,.42+.49*pow(1.-abs(dot(ray,n)),2.))*(.88+.21*stripe),glass);
       col*=1.-.11*seam(U.y/1.22,.019);
       shine=specular(n,ray,64.)*glass*.67;
       emission=glass*(.055+.51*smoothstep(.23,.83,stripe));
     }
   }else{
     vec2 part=U*vec2(2.6,4.4);
     part.x+=.5*floor(part.y);
     float block=hash(floor(part));
     col*=.961+.063*block+.071*grainy+.089*variation-.14*tile(part,.013);
   }
 }else if(A==30||A==31){
   float rock=texture(uNoise,P.xz*.39+P.y*vec2(.147,.212)).b-.5;
   float moss=texture(uNoise,vec2(P.x+.7*P.z,P.y)*.14).g;
   if(A==30){
     float bed=(U.y+.83*rock+.119*U.x+.14*breakup.b)*.94;
     float seamrock=seam(bed,.038)*(.62+.33*variation);
     col*=1.+.233*rock+.19*grainy-.25*seamrock;
     col=mix(col,col*vec3(.52,.71,.39),smoothstep(.33,.83,moss)*.92);
   }else{
     vec3 facet=cross(dFdx(P),dFdy(P));
     n=normalize(.45*n+.86*facet/max(.000001,length(facet)));
     col*=1.+.22*rock+.27*grainy;
   }
   float wet=1.-smoothstep(.057,.72,P.y-.214*rock+.18*grainy);
   col*=1.-.32*wet;
   shine=wet*specular(n,ray,52.)*.31;
 }else if(A==19){
   shine=.089+specular(n,ray,38.)*.6+grainy*.103;
   col*=.8+.4*breakup.g;
 }else if(A==12||A==24){
   emission=A==12?1.8:1.52;
 }else if(A!=13&&uKind!=1){
   col*=.996+.154*variation+.06*grainy;
 }
 if(A==22){
    emission=1.;
    col=mix(col,vec3(.49,.76,.9),.68);
 }
 if(A==25){
   vec2 v=(U-vec2(.49,.455))*vec2(3.185,1.);
   float r=length(v);
   col=mix(vec3(.17,.096,.072),vec3(.81,.74,.68),smoothstep(.527,.614,r));
   col*=.63+.37*smoothstep(.22,.28,r);
   col+=.33*(1.-smoothstep(.065,.107,length(v-vec2(.11,.21))));
 }else if(A==26){
   col*=.933+.139*breakup.r;
 }else if(A==27){
   float yarn=texture(uNoise,U*3.2).a;
   col*=.97+.13*(yarn-.5);
 }
 float imp=shade(n);
 if(uMobile==1&&imp>.001){
   vec3 pos=(uActors*vec4(P+n*.032,1.)).xyz*.5+.5;
   if(max(abs(pos.x-.5),abs(pos.y-.5))<.494)
    imp*=.12+.88*shadowTap(uCast,pos,1./1024.);
 }
 float cosine=max(0.,dot(n,uSun));
 if(A==73)cosine=.36+.64*abs(dot(n,uSun));
 if(A==74)cosine=.31+.68*abs(dot(n,uSun));
 if(A==42)cosine=.32+.68*abs(dot(n,uSun));
 if(isTree)cosine=.36+.61*cosine;
 if(A==26)cosine=.16+.8*cosine;
 float beam=imp*smoothstep(.003,.22,uSun.y);
 vec3 ambient=mix(vec3(.051,.088,.156),vec3(.374,.463,.58),uDay);
 ambient*=.63+.42*sat(n.y*.7+.42);
 float visibility=1.;
 vec3 fg=P-uFoot;
 if(uKind==0&&dot(fg,fg)<16.&&fg.y<.55){
  vec2 ax=fg.xz+min(1.86,.56/max(.08,uSun.y))*uSun.xz;
  visibility*=1.-.44*exp(-6.*dot(fg.xz,fg.xz))-.14*exp(-3.*dot(ax,ax));
 }
 if(A==5||A==16||A==7||A==29)ao*=.68+.32*smoothstep(0.,24.,P.y);
 if(A==1||A==2||A==21||A==8)ao*=.96;
 if(A==47)col=cotton(col,U);
 vec3 base=pow(max(col,vec3(0.)),vec3(2.13));
 vec3 skyBounce=vec3(.045,.032,.018)*uDay;
 vec3 lighting=ambient+skyBounce+direct()*cosine*beam*(1.08+.27*uWarm);
 vec3 field=lamps(P.xz);
 if(uDay<.91)field.rg*=stackedLights(P);
 if(P.y<11. && A!=13)ao*=1.-.56*field.b;
 float dark=1.-smoothstep(.15,.91,uDay);
 if(dark>.001){
   float reach=1.-smoothstep(16.,29.,P.y);
   lighting+=(vec3(1.48,.712,.299)*field.r+vec3(.37,.64,.91)*field.g)*reach*dark;
   if(A==2||A==21||A==23)lighting+=vec3(.104,.068,.045)*dark;
   if(A==3||A==65||A==66)lighting+=vec3(.18,.122,.093)*dark;
   if(A==3&&max(abs(P.x),abs(P.z))>455.){
      lighting+=vec3(.41,.22,.105)*dark*pow(abs(sin(U.y*.097)),6.);
   }
   if(uKind==1)lighting+=vec3(.26,.21,.21)*dark;
 }
 if(uShow.w>.0)lighting+=spill(P)*(.16+.89*dark);
 if(A==51||A==52)lighting=dress(lighting,n,P,U.y,dark);
 if(A==73)lighting+=vec3(.259,.164,.119)*uDay;
 if(A==42)lighting+=vec3(.28,.32,.149)*uDay*smoothstep(7.4,11.26,P.y);
 vec3 lit=base*lighting*ao*visibility+direct()*(shine*beam);
 float lamp=1.-smoothstep(.075,.54,uDay);
 lit+=vec3(1.,.64,.27)*emission*lamp;
 if(A==76)lit+=col*vec3(.49,.43,.34)*lamp*(.23+.49*smoothstep(11.,22.,P.y));
 if(A==22)lit=mix(lit,vec3(.54,.97,1.83),lamp);
 if(A==39)lit+=flood(col,P.y)*lamp;
 if(A==45)lit=screenLight(U);
 if(A==46)lit+=col*col*(1.18+1.19*lamp);
 if(A==24)lit+=vec3(1.,.128,.019)*lamp*.43;
 if(A==69)lit+=vec3(1.09,.024,.006)*col.r*col.r*(1.42+dark);
 if(A==70)lit+=col*col*(.61+3.28*dark);
 if(A==71)lit+=col*col*(1.33+dark);
 if(A>=57&&A<=62){
    if(uAtrium.z!=0.)lit=atriumLight(lit,col,P,n,uEye-P,A);
    else lit=roomLight(lit,col,U,P.y,n,uEye-P,A);
 }
 vec3 c=finish(lit);
 c=haze(c,ray,d);
 c+=.016*pow(sat(dot(ray,uSun)),8.)*uDay;
 c+=(grain(gl_FragCoord.xy)-.5)/255.;
 color=vec4(c,1.);
}`;
  // Interactive fallback for a CPU WebGL implementation. It uses the
  // same meshes, leaf alpha, labels, sun map and geographic cover. One
  // shadow lookup replaces the multi-tap filters until motion ends.
  const motion =
    `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 P,N,C;
centroid in vec2 U;
flat in int A;
out vec4 color;
uniform mat4 uLight;
uniform sampler2DShadow uShadow;
uniform int uMode;
uniform float uClipY;
uniform vec3 uFoot;
uniform vec4 uCrop;
uniform highp sampler2D uSigns,uCover,uStones,uIvy;
` +
    leaf +
    atmosphere +
    bond +
    activity +
    `
void main(){
 if(P.y<uClipY)discard;
 vec3 col=C,n=normalize(N);
 float beam=max(0.,dot(n,uSun));
 float lamp=0.;
 if(A==13){
   if(U.x>=7.&&abs(P.y-uEye.y)<.56*length(P-uEye))discard;
   vec4 leaf=sprig(U);
   if(leaf.a<.45)discard;
   col*=leaf.rgb*vec3(1.37,1.24,1.48)*(.84+.2*U.y);
   beam=.36+.61*beam;
 }else if(A==63||A==64){
   col=coachwork(P,n,col,A==64);
 }else if(A==75){
   col=mix(vec3(.99,.74,.45),col*vec3(.69,.82,.91),uDay);
   lamp=.42;
 }else if(A==15||A==71){
   vec4 decal=texture(uSigns,U);
   if(decal.a<.1)discard;
   col*=decal.rgb;lamp=.31;
 }else if(A==28){
   vec2 c=texture(uCover,uCrop.xy+P.xz*uCrop.zw).rg;
   col=mix(mix(vec3(.49,.58,.36),vec3(.193,.337,.183),c.x),vec3(.46,.49,.49),c.y);
 }else if(A==1){
   col=lawn(P.xz,col);
 }else if(A==74){
   beam=.31+.68*abs(dot(n,uSun));
 }else if(A==55){
   col=footballTurf(U,col);
 }else if(A==65||A==66){
   col=motorway(U,col,A==66?4.:3.);
 }else if(A==3||A==8||A==21){
   float z=A==3?U.x:A==8?U.x*6.35:U.y*6.35;
   float d=abs(fract(z+.5)-.5);
   float a=fwidth(z);
   float line=(1.-smoothstep(.023,.026+a,d))*(1.-smoothstep(.24,.69,a));
   if(A==3)col=mix(col,vec3(.65,.62,.5),line);
   else col*=1.-.27*line;
 }else if(A==5||A==7||A==29||A==34||A==33){
   if(abs(n.y)<.65){
      vec2 f=U*vec2(.593,.31);
      vec2 a=abs(fract(f)-.5);
      float window=1.-smoothstep(.22,.34,max(a.x,a.y));
      float glass=(A==5||A==29)?.17+.59*window:.68+.22*window;
      col=mix(col,vec3(.39,.535,.61),glass);
      lamp=window*smoothstep(.64,.84,hash(floor(f)+floor(P.zx*.016)))*.76;
   }
 }else if(A==36)col=texture(uStones,U*.26).rgb;
 else if(A==37){
   vec2 tile=U/vec2(2.28,1.24);
   vec2 top=abs(fract(tile+.5)-.5);
   float seam=1.-smoothstep(.005,.023,min(top.x,top.y));
   col*=.72+.37*texture(uNoise,U*vec2(.086,.022)).r-.112*seam;
 }
 else if(A==38)col*=texture(uIvy,U*vec2(.67,-.68)).rgb*vec3(3.43,2.47,4.1);
 else if(A==40)col=basket(col,U);
 else if(A==41)col*=joint(U.y);
 else if(A==42||A==73)beam=.32+.68*abs(dot(n,uSun));
 else if(A==43)col*=.61+.32*cos(U.x*112.)*(1.-smoothstep(.012,.047,fwidth(U.x)));
 else if(A==12||A==24)lamp=1.34;
 else if(A==25){
    float r=length((U-vec2(.49,.455))*vec2(3.185,1.));
    col=mix(vec3(.17,.096,.072),vec3(.81,.74,.68),smoothstep(.527,.614,r));
 }else if(A==26)beam=.16+.8*beam;
 if(uMode==1&&beam>.01){
    vec3 p=(uLight*vec4(P+n*.37,1.)).xyz*.5+.5;
    p.z-=.000064;
    if(max(abs(p.x-.5),abs(p.y-.5))<.496)beam*=texture(uShadow,p);
 }
 vec3 illumination=mix(vec3(.051,.088,.156),vec3(.374,.463,.58),uDay)*(.74+.33*max(0.,n.y));
 illumination+=direct()*(beam*smoothstep(.003,.22,uSun.y)*1.087)+vec3(.045,.032,.018)*uDay;
 float dark=1.-smoothstep(.12,.87,uDay);
 if(dark>.001)illumination+=dark*(lamps(P.xz).r*stackedLights(P)*vec3(1.47,.713,.305)+vec3(.128,.094,.068));
 vec3 foot=P-uFoot;
 if(foot.y<.42){
   vec2 shade=foot.xz+min(1.2,.58/max(.11,uSun.y))*uSun.xz;
   illumination*=1.-.53*max(0.,1.-4.*dot(foot.xz,foot.xz))-.17*max(0.,1.-2.*dot(shade,shade));
 }
 if(A==47)col=cotton(col,U);
 if(uShow.w>.0)illumination+=spill(P)*(.16+.89*dark);
 if(A==51||A==52)illumination=dress(illumination,n,P,U.y,dark);
 vec3 lit=col*col*illumination+vec3(1.,.64,.27)*lamp*dark;
 if(A==39)lit+=flood(col,P.y)*dark;
 if(A==45)lit=screenLight(U);
 if(A==46)lit+=col*col*(1.18+1.19*dark);
 if(A==69)lit+=vec3(1.09,.024,.006)*col.r*col.r*(1.42+dark);
 if(A==70)lit+=col*col*(.61+3.28*dark);
 if(A==71)lit+=col*col*(1.33+dark);
 if(A>=57&&A<=62){
    if(uAtrium.z!=0.)lit=atriumLight(lit,col,P,n,uEye-P,A);
    else lit=roomLight(lit,col,U,P.y,n,uEye-P,A);
 }
 vec3 fog=mix(vec3(.082,.135,.211),vec3(.80,.867,.892),uDay);
 color=vec4(mix(fog,sqrt(max(lit,vec3(0.))/(1.+.12*lit)),exp(-length(P-uEye)*uMist)),1.);
}`;
  // Restore only opaque samples. The live sky, water, vehicles, people
  // and transparent surfaces still draw every frame, with depth testing.
  const restore = `#version 300 es
precision highp float;
uniform highp sampler2D uStreet,uDepth;
out vec4 color;
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy);
 float z=texelFetch(uDepth,p,0).r;
 if(z>=1.)discard;
 color=texelFetch(uStreet,p,0);
 gl_FragDepth=z;
}`;
  S.HanShaders = Object.freeze({ restore, skyVertex, sky, vertex, surface, shadow, motion, effects, basin });
})(globalThis.HWMStudio);
