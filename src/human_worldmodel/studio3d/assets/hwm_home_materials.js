/* Linear lighting with separate day, direct sun and practicals. The texture
 * atlas is a visibility cache, never a panorama. Every surface is parallax-
 * correct at arbitrary positions and receives view-dependent highlights. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    cleaner = S.HomeMap.cleaner;
  // Depth-only pass for the building and the moving figure.
  const depthVS = `#version 300 es
layout(location=0) in vec3 aPosition;
layout(location=3) in vec2 aSurface;
layout(location=4) in vec2 aTex;
uniform mat4 uVP;
void main(){
 gl_Position=uVP*vec4(aPosition,1.);
 // The distant perforated tree crowns write depth in the shaded
 // pass. A solid proxy would hide the skyline through the gaps.
 if(aSurface.x==15. && aTex.x>=192. && aTex.x<224.)gl_Position=vec4(0.,0.,2.,1.);
}
`;
  const depthFS = `#version 300 es
precision highp float;
void main(){}
`;
  const vs = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColour;
layout(location=3) in vec2 aSurface;
layout(location=4) in vec2 aTex;
uniform mat4 uVP,uHead;
uniform float uMap;
out vec3 P,N,C;
flat out int material,layer;
uniform float uPantry;
out vec2 chart;
uniform highp sampler3D uField;
uniform vec3 uOrigin,uGridScale,uInset;
out vec3 roomLight;
// Project diffuse light onto a six-direction basis. The middle channel
// stores unobstructed sunlight, projected once onto the actual normal.
vec3 lightAt(vec3 p, vec3 n) {
 vec3 q=clamp((p-uOrigin)*uGridScale,uInset,vec3(1.)-uInset);
 vec3 face=(q.zzz+vec3(0.,2.,4.)+step(n,vec3(0.)))/6.;
 vec3 a=textureLod(uField,vec3(q.xy,face.x),0.).rgb;
 vec3 b=textureLod(uField,vec3(q.xy,face.y),0.).rgb;
 vec3 c=textureLod(uField,vec3(q.xy,face.z),0.).rgb;
 vec3 w=n*n;
 vec3 l=w.x*a+w.y*b+w.z*c;
 return vec3(l.r,l.g,4.*l.b);
}
void main(){
 P=aPosition;N=aNormal;C=aColour;
 material=int(aSurface.x+.25);layer=int(aSurface.y+.25);chart=aTex;
 // Share the normal field below the occiput before sampling
 // directional lighting. The neck, cap and skin each have a distinct
 // grid. Their depth ordering changes during a turn.
 if(layer==4&&(material==24||(material==22&&chart.x<1.5)||
               (material==20&&chart.x>11.8&&chart.x<13.2))){
   vec3 q=1000.*((P-uHead[3].xyz)*mat3(uHead));
   float bridge=smoothstep(9.,37.,q.z)*smoothstep(-108.,-78.,q.y)*(1.-smoothstep(-41.,-6.,q.y));
   if(bridge>.001){
     vec3 arc=normalize(vec3(q.x*1.38,-25.-.35*(q.y+60.),q.z+1.));
     N=normalize(mix(N,mat3(uHead)*arc,bridge));
   }
 }
 roomLight=layer==4?lightAt(P,N):vec3(0.);
 // Preserve both material coordinates on the bending strips, including
 // in the G-buffer. These surfaces still sample the original bake.
 if((material==3||material==14)&&layer<2&&fract(aSurface.x)>.1)
  roomLight=vec3(2.*(fract(aSurface)-vec2(.125,0.)),1.);
 gl_Position=uVP*vec4(P,1.);
 if((uMap>.5&&(layer==2||(layer==3&&(uMap<1.5||material==15))))||(layer==5&&uPantry>.0))gl_Position=vec4(0.,0.,2.,1.);
}
`;
  const background = `#version 300 es
precision highp float;
uniform mat4 uInv;
uniform vec3 uEye;
out vec3 ray;
void main(){
 vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 vec4 w=uInv*vec4(p,1.,1.);ray=w.xyz-uEye*w.w;
 gl_Position=vec4(p,1.,1.);
}
`;
  const hash2 = `float hash(vec2 x){vec3 p=fract(vec3(x.xyx)*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
`;
  const noise = `float noiseAt(vec2 v){return texture(grain,v/256.).r;}
`;
  const pattern = `float border(vec2 v,vec2 gap){
 vec2 a=abs(fract(v+.5)-.5),f=min(fwidth(v),vec2(.16));
 return 1.-min(smoothstep(0.,gap.x+f.x,a.x),smoothstep(0.,gap.y+f.y,a.y));
}
// Keep the mip levels for precipitation and the width of the
// exterior grout on the original tile, leaf or rail. Neighbours in
// the later screen pass can be many metres away.
vec3 terraceField(int m,vec3 p){
 float flakes=noiseAt(p.xz*29.+p.y*4.);
 float blot=noiseAt(p.xz*6.73+p.y*2.351);
 vec2 tile=(p.xz-vec2(.12,-3.83))/vec2(.382,.37);
 return vec3(flakes,blot,m==5?border(tile,vec2(.006)):0.);
}
// Filter wood grain and grout against the original triangle. Computing
// derivatives on the deferred image can cross a depth discontinuity.
vec2 board(int m,vec2 uv){
 if(m==5){
   vec2 grid=uv*(P.x<0.?vec2(4.0,7.):vec2(2.5,2.5));
   return vec2(1.,.945+.055*hash(floor(grid))-.27*border(grid,vec2(.006)));
 }
 float seam=1.;
 vec2 q=m==2?uv.yx:uv;
 if(m==4){
   q=uv.yx;
   float strip=floor(q.y*5.89);
   vec2 grid=vec2(q.x/1.82+hash(vec2(strip,23.)),q.y*5.89);
   float plank=hash(floor(grid));
   seam=.962+.116*plank-.276*border(grid,vec2(.0007,.006));
   q+=plank*vec2(4.2,9.3);
 }
 float warp=(noiseAt(q*vec2(1.4,18.))-.5)*.008+(noiseAt(q*vec2(4.,7.))-.5)*.003;
 q.y+=warp;
 float grain1=noiseAt(q*vec2(2.3,95.)),grain2=noiseAt(q*vec2(7.8,557.));
 float grain3=noiseAt(q*vec2(1.21,28.));
 return vec2(seam,.803+.125*grain1+.14*grain2+.12*grain3);
}
vec3 printArt(vec2 uv,float type){
 float d=distance((uv-vec2(.34,.27))*vec2(1.,1.08),vec2(0.));
 vec3 c=mix(vec3(.99,.925,.813),vec3(.86,.415,.187),1.-smoothstep(.142,.147,d));
 float p=uv.x;
 for(int i=0;i<4;i++){
 float k=float(i);
 float h=.384+.118*k+.089*sin(7.6*p+k*14.)+.047*sin(10.6*p+k*.7)+.008*noiseAt(vec2(p*38.,k));
 vec3 a=mix(vec3(.735,.727,.543),vec3(.107,.229,.248),k*.31);
 if(type>.5)a=a.bgr;
 c=mix(c,a,smoothstep(h-.002,h+.002,uv.y));
 }
 return c;
}
vec3 dialAt(vec2 st){
  return texture(uRoom,vec2(.75,.25)+st*.249).rgb;
}
// A physical seven-segment face under the glass of HomeRoom.bedside.
// Evaluate on that surface in both paths, before resolving deferred colour.
uniform int uNightClock;
// The horizontal component is zero outside the optional pulse display.
uniform vec2 uNightPulse;
float glowBar(vec2 d,float span){
  return length(vec2(max(0.,abs(d.x)-span),d.y));
}
float bedsideDigit(int value,vec2 q){
  const int masks[10]=int[10](63,6,91,79,102,109,125,7,127,111);
  int m=masks[value];
  float d=.08;
  if((m&1)!=0)d=min(d,glowBar(q-vec2(0.,.028),.012));
  if((m&2)!=0)d=min(d,glowBar(q.yx-vec2(.014,.014),.011));
  if((m&4)!=0)d=min(d,glowBar(q.yx-vec2(-.014,.014),.011));
  if((m&8)!=0)d=min(d,glowBar(q+vec2(0.,.028),.012));
  if((m&16)!=0)d=min(d,glowBar(q.yx+vec2(.014,.014),.011));
  if((m&32)!=0)d=min(d,glowBar(q.yx+vec2(-.014,.014),.011));
  if((m&64)!=0)d=min(d,glowBar(q,.012));
  return d;
}
vec3 bedsideTime(vec3 p){
  vec2 q=vec2(dot(p.xz-vec2(2.359,-3.215),vec2(.96638998,-.25708055)),p.y-.561);
  float px=clamp(max(fwidth(q.x),fwidth(q.y)),.00035,.02);
  if (uNightPulse.x>0.) {
    // The same smoked glass and emission model as the clock. One
    // decimal, with space for the leading 1 at 100.0–105.0 bpm.
    int n=clamp(int(uNightPulse.x*10.+.5),1,1050);
    bool wide=n>=1000;
    vec2 v=q*vec2(wide?1.22:1.08,1.);
    float d=bedsideDigit((n/100)%10,v+vec2(wide?.009:.022,0.));
    if(wide)d=min(d,bedsideDigit(1,v+vec2(.051,0.)));
    d=min(d,bedsideDigit((n/10)%10,v-vec2(wide?.033:.02,0.)));
    d=min(d,bedsideDigit(n%10,v-vec2(wide?.092:.079,0.)));
    d=min(d,length(v-vec2(wide?.062:.049,-.026))*.72);
    float light=(1.-smoothstep(.0026-px*.53,.0026+px*.53,d))*min(1.,.0065/px)+.23*exp(-180.*d);
    float r=(wide?.0165:.0205)*(1.+.13*uNightPulse.y);
    vec2 heart=(q+vec2(wide?.074:.068,0.))/r;
    // Circular lobes with a tangent at the join to the lower tip.
    vec2 lobe=vec2(abs(heart.x)-.46,heart.y-.29);
    if(lobe.y<0.)lobe.x=max(0.,lobe.x);
    float sd=(lobe.y<-.38183766?(abs(heart.x)-heart.y-.93367532)*.70710678:
      length(lobe)-.54)*r;
    float led=1.-smoothstep(-px*.61,px*.61,sd)+.16*exp(-165.*abs(sd));
    return vec3(.052,.087,.101)+vec3(.48,1.,.855)*light+
      vec3(1.,.226,.201)*led*(.79+.40*uNightPulse.y);
  }
  int hour=uNightClock/60, mins=uNightClock%60;
  float d=length(vec2(q.x,abs(q.y)-.011));
  d=min(d,bedsideDigit(hour/10,q+vec2(.075,0.)));
  d=min(d,bedsideDigit(hour%10,q+vec2(.031,0.)));
  d=min(d,bedsideDigit(mins/10,q-vec2(.031,0.)));
  d=min(d,bedsideDigit(mins%10,q-vec2(.075,0.)));
  float radiance=(1.-smoothstep(.0026-px*.53,.0026+px*.53,d))*min(1.,.0065/px);
  return vec3(.052,.087,.101)+vec3(1.,.733,.387)*(radiance+.23*exp(-180.*d));
}
vec3 displayAt(vec3 P){
  if(P.x>2.1 && P.x<2.6 && P.z< -3.05)return bedsideTime(P);
  // A 256-pixel front panel and a round cap below the wall displays.
  if(P.x< -4.2 && P.y<1.){
    vec2 st=P.y>.72 ? vec2(256.,912.)+vec2(-P.z+(${cleaner.z}),P.x- (${cleaner.x}))* (96./.068):
        vec2(256.-(P.z-(${cleaner.z}))*(512./${cleaner.width}),672.-(P.y-${cleaner.level})*(256./${cleaner.height}));
    return texture(uRoom,st/1024.).rgb;
  }
  // See HomeRoom.climatePanel. Leave the gutter between the large
  // digits of the indoor unit and the thermostat on the same wall.
  if(P.x< -4.4){
    vec2 panel=P.y>2.?vec2(.5-(P.z+1.978)/.154,(.5-(P.y-2.313)/.06)*200./512.):
                     vec2(.5-(P.z+.714)/.272,(224.+(.5-(P.y-1.395)/.153)*288.)/512.);
    return texture(uRoom,panel*.5).rgb;
  }
  vec2 st=P.x>4.?vec2(.5+(P.z+.31)/.676,.5-(P.y-1.127)/.382):
                   vec2(.5+(P.x-.421)/.198,.5-(P.y-1.2769)/.1004);
  vec2 origin=vec2(P.x>4.?512.:0.,0.);
  return texture(monitor,(origin+clamp(st,vec2(.002),vec2(.998))*vec2(512.,288.))/vec2(1024.,512.)).rgb;
}
vec3 pictureAt(int m,vec3 P){
 if(m==11 && P.x>4.4){
   vec2 pixel=vec2(512.+3400.*(P.z+.3097125),400.+2120.*(4.5601-P.x));
   vec3 label=texture(monitor,pixel/vec2(1024.,512.)).rgb;
   vec3 ink=mix(label,vec3(.275,.947,.799),.54*smoothstep(.0008,.003,.798-P.y));
   // The quick path stores the ink in an 8-bit attachment.
   return floor(ink*255.+.5)/255.;
 }
 vec2 p=m==11?vec2(.5-(P.z+1.817)/1.004,.5-(P.y-1.703)/.912):
 (P.z>2.?vec2(.5-(P.x+.048)/1.122,.5-(P.y-2.078)/.636):vec2(.5+(P.x-3.062)/.589,.5-(P.y-1.661)/.815));
 return printArt(p,float(m==18));
}
float intakePixel(vec3 point){
  return clamp(154.*max(length(dFdx(point)),length(dFdy(point))),.014,.75);
}
float flooring(int m,vec3 P,vec2 uv){
 if(m==4){
   vec2 b=uv.yx/vec2(1.82,.17);
   b.x+=hash(vec2(floor(b.y),23.));
   return .955+.126*hash(floor(b))-.221*border(b,vec2(.001,.006));
 }
 return .98-.21*border(uv*(P.x<0.?vec2(4.,7.):vec2(2.5)),vec2(.006));
}
`;
  const cutaway = ` if(uMap>.5&&P.z>3.08&&P.x < -1.54&&P.y>1.48)discard;
 if(uMap>.5 && layer==1 && (P.y>.65||P.z>3.72&&P.y>.21)) discard;
`;
  const surface = `in vec3 P,N,C;
flat in int material,layer;
in vec2 chart;
in vec3 roomLight;
`;
  // Sample the mip level on the original spray in the geometry pass.
  // Share filtered coverage between stills, reflections and motion.
  const crowns = `
vec3 sprigAt(vec2 uv){
 float variety=floor(uv.y*(1./32.)+.5);
 vec2 local=vec2(uv.x-200.,uv.y-variety*32.);
 vec2 tile=vec2(mod(variety,2.),floor(variety*.5));
 // Use projected leaf area instead of the longest axis. In profile an
 // anisotropic spray can cover a fraction of a pixel in just one axis.
 vec2 a=dFdx(uv)*128., b=dFdy(uv)*128.;
 float det=abs(a.x*b.y-a.y*b.x);
 float lod=clamp(.5*log2(max(1.,det))-.35,0.,2.53);
 vec3 data=textureLod(grain,.5*(tile+clamp(local,.008,.992)),lod).gba;
 float slope=det/max(1.,dot(a,a)+dot(b,b));
  vec2 edge=min(local,1.-local);
 data*=smoothstep(.093,.235,slope)*smoothstep(0.,.042,min(edge.x,edge.y));
 return vec3(data.r,data.gb/max(data.r,.01));
}
`;
  const capture = (fabric, food) => `#version 300 es
#define QUICK
precision highp float;
precision highp int;
${surface}
layout(location=0) out vec4 worldZ;
layout(location=1) out vec4 normalU;
layout(location=2) out vec4 lightV;
layout(location=3) out vec4 colourType;
uniform float uMap;
uniform sampler2D grain,monitor,uRoom;
uniform bool uDetailed;
${hash2}
${noise}
${crowns}
${pattern}
float sat(float x){return clamp(x,0.,1.);}
${fabric}
${food}
void main(){
${cutaway}
 worldZ=vec4(P,gl_FragCoord.z);
 normalU=vec4(N,chart.x);
 // Keep fwidth and mip level selection on the original surface, before
 // the resolve step sees adjacent pixels belonging to other objects.
 // The ambient volume only supplies light on the moving figure (layer 4).
 vec3 payload=roomLight;
 if(material==15 && chart.x>=192. && chart.x<224.){
   payload=sprigAt(chart);
   if(payload.r<.367)discard;
 }
 float payloadV=chart.y;
 // Use neighbours on the intake surface. Resolving dFdx after capture
 // would span the room behind it around its silhouette and panel edges.
 if(material==0 && layer==0 && P.x< -4.26 && P.y<.434)payload.x=intakePixel(P);
 else if(material==12)payload=layer==4?dialAt(chart):displayAt(P);
 else if((material==11 || material==18)&&layer!=4)payload=pictureAt(material,P);
 else if(layer==3 && material!=15)payload=terraceField(material,P);
 else if(uDetailed && (material==1 || material==2 || material==4 || material==5)){
   vec3 a=abs(normalize(N));
   vec2 uv=a.y>.64?P.xz:(a.x>a.z?P.zy:P.xy);
   vec2 pattern=board(material,uv);
   // Only static surfaces need the two chart coordinates for baked
   // lighting. Moving wooden props use both slots for their pattern.
   if(layer==4)normalU.w=pattern.x;
   else payload.xy=pattern;
   if(layer==4)payloadV=pattern.y;
 }
 else if(material==4 || material==5){
   vec3 a=abs(normalize(N));
   vec2 uv=a.y>.64?P.xz:(a.x>a.z?P.zy:P.xy);
   payload.x=flooring(material,P,uv);
 }
 lightV=vec4(payload,payloadV);
 // The 5-bit material and 3-bit layer fit in the alpha byte.
 // Evaluate knit seams while neighbours still belong to the same
 // primitive. The deferred pass sees different surfaces at its edges.
 vec3 tint=!uDetailed&&material==28?jersey(chart,C):C;
 // Moving keycaps need the probe irradiance in lightV as well as ink.
 if(material==11&&layer==4)tint=pictureAt(material,P);
 // Sample height derivatives while all lanes still belong to the
 // same cake triangle. After visibility, a neighbour may be skin.
 if(material==31&&(uDetailed||uMacro)){
   vec3 n=normalize(N);
   float spec=.104;
   treat(tint,n,spec);
   normalU=vec4(n,spec);
 }
 colourType=vec4(tint,float(8*material+layer)/255.);
}
`;
  // Re-rasterize the room at the canvas sample positions. The centre of
  // an edge pixel belongs to one lit surface, but other samples may be on
  // a different wall or behind the arm. Apply coverage to each separately.
  const coverage = `#version 300 es
precision highp float;
precision highp int;
${surface}
uniform sampler2D grain;
uniform highp sampler2D uFrame,uWorldZ,uColourType;
uniform vec3 uEye,uLight;
out vec4 colour;
${crowns}
const ivec2 offsets[8]=ivec2[8](
 ivec2(1,0),ivec2(-1,0),ivec2(0,-1),ivec2(0,1),
 ivec2(1,1),ivec2(-1,1),ivec2(-1,-1),ivec2(1,-1)
);
bool sameSurface(vec4 v){
 return int(v.a*255.+.5)==8*material+layer;
}
void main(){
 if(material==15 && chart.x>=192. && chart.x<224. && sprigAt(chart).r<.367)discard;
 ivec2 p=ivec2(gl_FragCoord.xy);
 vec4 centre=texelFetch(uWorldZ,p,0);
 vec3 delta=centre.xyz-P;
 if(centre.w<1.&&dot(delta,delta)<1.e-9&&sameSurface(texelFetch(uColourType,p,0))){
   colour=texelFetch(uFrame,p,0);
   return;
 }
 // Look for the nearest lit sample with matching material and layer.
 // Penalize depth jumps in units of the local footprint. The actor's
 // colour bytes can encode other quantities (e.g. the hair tangent).
 ivec2 size=textureSize(uFrame,0);
 float footprint=distance(uEye,P)/float(size.y);
 float scale=.003/max(1.e-7,footprint*footprint);
 float best=2.;
 ivec2 pick=p;
 for(int i=0;i<8;i++){
   ivec2 q=clamp(p+offsets[i],ivec2(0),size-1);
   vec4 other=texelFetch(uColourType,q,0);
   vec4 point=texelFetch(uWorldZ,q,0);
   if(point.w>=1.||!sameSurface(other))continue;
   vec3 d=point.xyz-P;
   vec3 tint=other.rgb-C;
   float cost=(layer==4?0.:dot(tint,tint))+scale*dot(d,d);
   if(cost<best){
     best=cost;
     pick=q;
   }
 }
 // A feature narrower than a pixel may have no centre anywhere nearby.
 // Give its actual coverage an ambient colour, never the occluded surface.
 vec3 base=material==22?vec3(.18,.128,.09):C;
 colour=best<2.?texelFetch(uFrame,pick,0):vec4(base*(.25+.67*uLight.x),1.);
}
`;
  const common = `
uniform vec2 uResolution;
uniform vec3 uLight; // daylight, sunlight, lamp intensity
uniform vec3 uBeam; // points from the room toward the sun
uniform float uWeather; // 0 clear, 1 overcast, 2 rain, 3 snow
uniform float uMap;
uniform sampler2D grain;
out vec4 colour;
${noise}float sat(float x){return clamp(x,0.,1.);}
float film(){
 vec2 uv=gl_FragCoord.xy/uResolution-.5;
 return 1.01-.34*dot(uv,uv);
}
vec3 sky(vec3 d){
 float y=sat(d.y+.026);
 float dusk=sat(.92-uLight.y)*uLight.x;
 vec3 noon=mix(vec3(1.,.998,.98),vec3(.43,.68,.88),pow(y,.58)*1.37);
 noon+=vec3(.3,.061,-.164)*dusk;
 vec3 evening=mix(vec3(.235,.309,.412),vec3(.026,.075,.149),sqrt(y));
 if(uWeather>.5){
   vec3 gray=mix(vec3(.83,.86,.89),vec3(.335,.436,.514),sqrt(y));
   if(uWeather>2.5)gray=mix(gray,vec3(.981,.989,1.),.44);
   else if(uWeather>1.5)gray*=vec3(.77,.823,.87);
   noon=gray;
   evening=mix(evening,vec3(.255,.249,.281),.21);
 }
 if(uWeather<.5&&uBeam.y>0.){
   float mu=max(0.,dot(d,uBeam));
   float halo=.47*pow(mu,33.)+.43*pow(mu,410.);
   float disk=smoothstep(.999976,.999996,mu);
   noon+=vec3(1.,.776,.513)*(halo+disk)*smoothstep(0.,.13,uBeam.y);
 }
 return mix(evening,noon,uLight.x);
}
${hash2}`;
  const copy = `#version 300 es
precision highp float;
uniform sampler2D uFrame;
out vec4 colour;
void main(){
 colour=texelFetch(uFrame,ivec2(gl_FragCoord.xy),0);
}
`;
  // The anatomy pass restores full sample depth separately. Resolve
  // the room outline before copying the clean room for later taps.
  const contour = `#version 300 es
precision highp float;
uniform highp sampler2D uFrame;
vec3 roomAt(ivec2 p){
 return texelFetch(uFrame,clamp(p,ivec2(0),textureSize(uFrame,0)-1),0).rgb;
}
float luma(vec3 c){
 return dot(c,vec3(.25,.625,.125));
}
// Follow both sides of the step. Positive distances are turns onto
// this pixel's side. Saturated distances mean no corner was found.
float turn(ivec2 p,ivec2 across,ivec2 along,float a,float span){
 for(int i=1;i<=5;i++){
   p+=along;
   float left=(luma(roomAt(p))-a)/span;
   float right=(luma(roomAt(p+across))-a)/span;
   if(left>.57&&right>.48)return float(i);
   if(left<.52&&right<.43)return -float(i);
   if(right-left<.22)return 0.;
 }
 return -6.;
}
// Approximate the area of the pixel on the other side of a diagonal
// boundary. Leave textures and straight runs alone.
vec3 contour(ivec2 p,vec3 c){
 ivec2 x=ivec2(1,0),y=ivec2(0,1);
 float m=luma(c);
 float r=luma(roomAt(p+x)),l=luma(roomAt(p-x));
 float u=luma(roomAt(p+y)),d=luma(roomAt(p-y));
 float sx=max(abs(m-r),abs(m-l)),sy=max(abs(m-u),abs(m-d));
 if(max(sx,sy)<.049)return c;
 float h=abs(l+r-2.*m),v=abs(u+d-2.*m);
 if(sx>.049&&sy>.049){
   float lu=luma(roomAt(p-x+y)),ru=luma(roomAt(p+x+y));
   float ld=luma(roomAt(p-x-y)),rd=luma(roomAt(p+x-y));
   h+=.5*(abs(lu+ru-2.*u)+abs(ld+rd-2.*d));
   v+=.5*(abs(lu+ld-2.*l)+abs(ru+rd-2.*r));
 }
 ivec2 stepX=abs(m-r)>abs(m-l)?x:-x,stepY=abs(m-u)>abs(m-d)?y:-y;
 ivec2 across=h>v?stepX:stepY, along=h>v?y:x;
 vec3 next=roomAt(p+across);
 float span=luma(next)-m;
 if(abs(span)<.049)return c;
 float a=turn(p,across,along,m,span),b=turn(p,across,-along,m,span);
 if(a*b>=0.)return c;
 float near=max(a,b)-.5,far=-min(a,b)-.5;
 float amount=max(0.,.5-near/(near+far));
 if(near==.5 && far==.5)amount=.125;
 return mix(c,next,amount*smoothstep(.049,.106,abs(span)));
}
out vec4 colour;
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy);
 colour=vec4(contour(p,texelFetch(uFrame,p,0).rgb),1.);
}
`;
  const sky = `#version 300 es
precision highp float;
in vec3 ray;
${common}
void main(){
 if(uMap>.5){vec2 f=gl_FragCoord.xy/uResolution;colour=vec4(mix(vec3(.055,.079,.098),vec3(.176,.224,.245),f.y),1.);return;}
 vec3 d=normalize(ray),c=sky(d);
 // Three octaves of wind-sheared clouds above the ridge.
 if(d.y>0.){
   vec2 p=d.xz/(.077+d.y);
   float vapor=.51*noiseAt(1.71*p)+.317*noiseAt(3.69*p+37.)+.173*noiseAt(9.7*p+69.);
   float fade=smoothstep(.025,.15,d.y);
   if(uWeather>.5)c*=1.+(vapor-.5)*.375*fade;
   else c=mix(c,vec3(1.,.984,.966),.46*smoothstep(.54,.76,vapor)*uLight.x*fade);
 }
 vec2 horizon=d.xz;
 float height=.093+.018*sin(23.*d.x)+.037*noiseAt(horizon*22.)+.017*noiseAt(horizon*101.)+.006*noiseAt(horizon*220.);
 height+=.012*cos(d.x*5.);
 float ridges=1.-smoothstep(height-.005,height+.005,d.y);
 c=mix(c,vec3(.624,.748,.788)*(.22+.78*uLight.x),ridges*.55);
 float tier=.063+.014*sin(13.*d.x)+.037*noiseAt(horizon*17.)+.009*noiseAt(horizon*126.)+.005*noiseAt(horizon*320.);
 c=mix(c,vec3(.407,.578,.614)*(.153+.87*uLight.x),.53*(1.-smoothstep(tier-.002,tier+.002,d.y)));
 if(d.y<-.04)c*=1.-.47*sat((-d.y-.04)*4.);
 colour=vec4(c*film(),1.);
}
`;
  const sunlight = `uniform mat4 uRoomVP;
uniform highp sampler2DShadow uBuilding;
uniform float uSunSize;
uniform highp sampler2DShadow uStrips;
uniform float uStripSize;
float stripLight(vec3 n,float mu) {
 float bias=(14./uStripSize)*sqrt(max(0.,1.-mu*mu));
 vec3 q=(uRoomVP*vec4(P+n*bias,1.)).xyz*.5+.5;
 q.z-=.00016;
#ifdef QUICK
 return texture(uStrips,q);
#else
 vec3 o=vec3(.68/uStripSize,.47/uStripSize,.0);
 return .4*texture(uStrips,q)+.15*(texture(uStrips,q+o)+texture(uStrips,q-o)+
    texture(uStrips,q+vec3(-o.y,o.x,.0))+texture(uStrips,q+vec3(o.y,-o.x,.0)));
#endif
}
float beam(vec3 n, float mu) {
 // One comparison tap spans up to four depth texels. Push the receiving
 // plane along its normal to cover that footprint, more at grazing angles.
 float bias=(13./uSunSize)*sqrt(max(0.,1.-mu*mu));
 vec3 q=(uRoomVP*vec4(P+n*bias,1.)).xyz*.5+.5;
 q.z-=.00013;
#ifdef QUICK
 return texture(uBuilding,q);
#else
 // Place the filter on the receiving plane. Moving one sample in the
 // light's image coordinates changes depth on a sloped surface.
 vec3 x=vec3(uRoomVP[0].x,uRoomVP[1].x,uRoomVP[2].x);
 vec3 y=vec3(uRoomVP[0].y,uRoomVP[1].y,uRoomVP[2].y);
 float radius=.008;
 float slope=radius/(18.*max(mu,.10));
 vec3 a=vec3(.5*radius*length(x),0.,slope*dot(normalize(x),n));
 vec3 b=vec3(0.,.5*radius*length(y),slope*dot(normalize(y),n));
 float value=texture(uBuilding,q)*2.;
 value+=texture(uBuilding,q+a)+texture(uBuilding,q-a)+texture(uBuilding,q+b)+texture(uBuilding,q-b);
 a*=.82;b*=.82;
 value+=texture(uBuilding,q+a+b)+texture(uBuilding,q+a-b)+texture(uBuilding,q-a+b)+texture(uBuilding,q-a-b);
 return .1*value;
#endif
}
`;
  const shirtPanel = `
// Dominant panels use the halfway cuts of the blended wet field.
// The same code drives a depth-tested pick and the selected weave.
int shirtPanel(int kind,vec2 uv){
 if(kind==3 && uv.x>3.5)return 0;
 if(kind==29) {
   if(uv.y>.34)return -1;
   if(uv.y<.105)return 1;
   return abs(uv.x-.5)<.25 ? 2 : 9;
 }
 if(kind!=28)return -1;
 float t=abs(uv.x-.5)*4.;
 float x=min(t,2.-t),y=uv.y;
 if(y>.936&&x<.245)return 0;
 if(y+.114*x>.824&&x>.53)return 1;
 bool outside=x>.3735+.087*y;
 if(t>=1.){
   if(y<.154)return 7;
   if(y<.4515)return outside?6:5;
   return outside?4:3;
 }
 if(y<.154)return 14;
 if(y<.412)return outside?13:12;
 if(y<.7165)return outside?11:10;
 return 8;
}
`;
  // Baking and breaking leave different surface features. The local
  // chart stays with the food even when the face changes width. Filter
  // the smallest cells before they drop below one screen pixel.
  const confection = `
#ifdef QUICK
uniform bool uMacro;
#endif
float crumbNoise(vec2 q) {return textureLod(grain,q*(1./256.),0.).r;}
// Each irregular cell can hold a gas pocket. Rotate the second scale
// to keep the grain from suggesting a regular grid of pinholes.
vec3 pocket(vec2 q, float px) {
  vec2 tile=floor(q), delta=fract(q)-.5;
  float size=hash(tile+vec2(6.,77.));
  vec2 jitter=vec2(hash(tile+19.),hash(tile+47.))-.5;
  delta+=jitter*.42;
  delta.x*=.88+.36*hash(tile+37.);
  float radius=.062+.241*size*size;
  float r=length(delta);
  float blur=.022+min(.24,.43*px);
  float f=1.-smoothstep(.35,1.2,px);
  float core=(1.-smoothstep(radius-blur,radius+blur,r))*f;
  float rim=(1.-smoothstep(.035,.057+blur,abs(radius-r)))*f;
  return vec3(core,rim,clamp(-delta.y*4.8,-1.,1.)*rim);
}
// Form the normal from the derivative of a height in mm. The scale is
// independent of the distance from the camera. Reject silhouette spans.
vec3 snackRelief(vec3 n,float h,float texel) {
  vec3 dx=dFdx(P)*1000.,dy=dFdy(P)*1000.;
  vec3 a=cross(dy,n),b=cross(n,dx);
  float det=dot(dx,a);
  vec3 grad=(dFdx(h)*a+dFdy(h)*b)*sign(det)/max(abs(det),.00001);
  grad*=min(1.,.68/max(length(grad),.001))*(1.-smoothstep(.64,2.25,texel));
  return normalize(n-grad);
}
void treat(inout vec3 albedo,inout vec3 n,inout float spec) {
  // The lids, rim and broken wall occupy disjoint charts.
  bool lid=abs(chart.y)>24.;
  bool inside=!lid&&chart.x<0.;
  vec2 q=chart;
  if(lid)q.y-=64.*sign(q.y);
  if(inside)q.x+=40.;
  // Keep the chart offsets until after measuring the footprint. A
  // quad that also contains a finger must not borrow its height.
  float px=max(length(dFdx(chart)),length(dFdy(chart)));
  float small=1.-smoothstep(.33,.94,px);
  float wave=crumbNoise(q*.31+21.)-.5;
  float fleck=(crumbNoise(q*2.3+19.)-.5)*small;
  float rough=crumbNoise(q*.94+34.)-.5;
  float height=0.;
  if(inside){
    // A torn crumb, a pinched marshmallow core and fragments of shell.
    vec2 holes=vec2(q.x*.82,q.y*1.02)+vec2(wave,rough)*.37;
    vec3 pore=pocket(holes,px);
    vec3 gaps=pocket(mat2(.78,.626,-.626,.78)*holes*.665+4.82,px*.66);
    float pit=max(pore.x,gaps.x);
    float rim=pore.y+gaps.y;
    float light=pore.z+gaps.z;
    float y=abs(q.y-.45*wave-.148*sin(q.x*.73));
    float edge=y+.71*rough+.76*fleck+.21*rim+.32*wave;
    float cream=1.-smoothstep(2.82,3.37,edge);
    float crust=smoothstep(10.5,13.9,edge);
    float shell=smoothstep(12.76,13.29,edge+1.62*wave+.34*rim);
    float chip=max(shell,1.-smoothstep(1.53,2.67,36.5-abs(q.x)+wave));
    vec3 sponge=mix(vec3(.954,.695,.372),vec3(.64,.311,.12),crust);
    sponge*=1.+.20*wave+.26*rough+.34*fleck-.375*pit+.093*rim+.16*light;
    vec3 filling=mix(vec3(1.03,.976,.881),vec3(.833,.619,.419),smoothstep(1.97,3.33,edge));
    filling*=1.+.11*wave+.127*rough+.103*fleck-.082*pit+.045*light;
    albedo=mix(mix(sponge,filling,cream),vec3(.314,.132,.068)*(1.+.351*rough),chip);
    albedo*=1.-.17*(1.-smoothstep(.0,.89,abs(edge-3.28)));
    spec=mix(.017+.056*cream,.088,chip);
    height=(.22*rough+.129*fleck-.281*pit+.048*rim)*(1.-.62*cream)+.24*cream+.08*chip;
  }else{
    // The outer shell has a dull cocoa bloom, small pits and flow
    // ridges. Edge highlights move with the light in the room.
    float ridge=sin(1.66*q.x+wave*1.23+.46*q.y);
    vec3 pits=pocket(q*.66+wave*.32,px*.66);
    float mask=smoothstep(.5,.91,crumbNoise(q*.21+36.));
    float dimple=pits.x*mask;
    float sheen=crumbNoise(q*.124+1.)-.5;
    albedo*=.94+.183*wave+.163*rough+.141*fleck+.025*ridge-.19*dimple;
    albedo+=vec3(.05,.041,.036)*smoothstep(.22,.44,sheen)*(.6+rough);
    if(!lid){
      float joint=abs(abs(q.y+.54*wave+.13*ridge)-3.29);
      albedo*=.82+.18*smoothstep(0.,1.22,joint);
    }
    spec=.127+.041*rough+.046*sheen-.045*dimple;
    height=.14*rough+.06*fleck+.182*wave+.024*ridge-.17*dimple;
  }
  n=snackRelief(n,height,px);
}
`;
  const cloth = `
${shirtPanel}
// All fabric coordinates travel with the garment. Distances in this
// chart are nominal millimetres in the relaxed pose. Filter stitches
// with the pixel footprint before the room or mirror downsamples them.
float seamAt(float d,float r,float px){
 return (1.-smoothstep(max(0.,r-.5*px),r+.5*px,abs(d)))*min(1.,(r*2.)/px);
}
float yarnAt(vec2 p,vec2 span){
 float fade=1.-smoothstep(.55,2.9,max(span.x,span.y));
 float slub=noiseAt(p*vec2(.79,.5));
 float twill=cos(3.1415926*p.x+.81*sin(4.2*p.y));
 float thread=cos(4.2*p.y+sin(3.1415926*p.x));
 return .948+.104*slub+fade*(.042*twill+.026*thread);
}
float ribs(float column,float along,float width){
 float px=max(.02,fwidth(column));
 float ridge=cos(6.2831853*column);
 float course=cos(5.92*along+ridge);
 float fall=1.-smoothstep(.15,.62,px);
 return 1.+fall*(.143*ridge-.057*ridge*ridge+.038*course*(1.-smoothstep(.29,1.25,width)));
}
vec3 topstitch(vec3 base,float d,float along,float px){
 float trough=seamAt(d,1.52,px);
 float roll=seamAt(d+2.1,1.32,px);
 float sides=seamAt(abs(d)-3.78,.86,px);
 float fine=1.-smoothstep(.8,3.1,px);
 float stitch=.68+.32*mix(.52,smoothstep(-.8,.5,sin(along*2.07)),fine);
 base*=1.-.327*trough+.114*roll-.159*sides;
 return base+vec3(.073,.117,.101)*sides*stitch;
}
float pulseThread(vec2 p,float px){
#ifdef QUICK
 // Fold the same polyline into ramps in the moving pass. Only the
 // larger raster needs a distance test for each embroidered segment.
 float y=13.*sat((p.x+16.)/7.)-29.*sat((p.x+9.)/11.)+
         23.*sat((p.x-2.)/9.)-7.*sat((p.x-11.)/5.);
 float slope=step(-16.,p.x)-step(16.,p.x);
 return seamAt((p.y-y)*(1.-.46*slope),2.03,px)*(1.-smoothstep(35.,38.,abs(p.x)));
#else
 vec2 a=vec2(-37.,0.);
 vec2 path[6]=vec2[6](vec2(-16.,0.),vec2(-9.,13.),vec2(2.,-16.),vec2(11.,7.),vec2(16.,0.),vec2(36.,0.));
 float gap=96.;
 for(int k=0;k<6;k++){
   vec2 b=path[k],d=b-a;
   gap=min(gap,length(p-a-d*sat(dot(p-a,d)/dot(d,d))));
   a=b;
 }
 return seamAt(gap,2.03,px);
#endif
}
// Four groups of local water fractions. The measurement zones in
// Raccuglia et al. meet on moving fabric, independent of the camera.
// The second component shapes a damp front for the ordinary view only.
// The third limits the sleeve map to the cut of a short-sleeved shirt.
uniform vec4 uFabric[4];
uniform float uClothScale;
uniform int uShirtSelection;
uniform bool uRefreshDial;
vec3 regionWet(int kind,vec2 uv){
 vec4 a=uFabric[0],b=uFabric[1],c=uFabric[2],d=uFabric[3];
 if(kind==3)return vec3(a.x,.09+.21*uv.y,1.);
 float y=uv.y;
 if(kind==29){
    float front=smoothstep(.108,.391,.5-abs(uv.x-.5));
    float panel=mix(c.y,a.z,front);
    float edge=1.-smoothstep(.279,.401,y);
    return vec3(mix(a.y,panel,smoothstep(.05,.161,y)),.265+1.73*y+.18*abs(2.*front-1.),edge);
 }
 float theta=abs(uv.x-.5)*4.;
 // theta=0 at the spine, 1 on the flanks and 2 at mid-chest.
 float x=min(theta,2.-theta);
 float outer=smoothstep(.231,.516,x-.087*y);
 float belt=smoothstep(.093,.215,y);
 float belly=mix(b.y,b.z,outer);
 float chest=mix(a.w,b.x,outer);
 float front=mix(b.w,mix(belly,chest,smoothstep(.368,.535,y)),belt);
 float lower=mix(d.x,d.y,outer);
 float middle=mix(c.z,c.w,outer);
 float back=mix(d.z,mix(lower,middle,smoothstep(.322,.502,y)),belt);
 back=mix(back,c.x,smoothstep(.639,.794,y));
 float anterior=smoothstep(.888,1.112,theta);
 float field=mix(back,front,anterior);
 field=mix(field,a.y,smoothstep(.708,.94,y+.114*x)*smoothstep(.3,.76,x));
 field=mix(field,a.x,smoothstep(.879,.994,y)*(1.-smoothstep(.05,.44,x)));
 // Central and underarm contact broaden as the local fraction rises.
 vec2 q=vec2(x*(1.33-.65*y),y-mix(.659,.815,anterior));
 float tail=1.-smoothstep(.48,.83,y);
 float channel=1.-smoothstep(.017,.195,x);
 float seam=.075*channel*tail+.031*(1.-smoothstep(.01,.16,abs(x-.316)));
 float central=length(q*vec2(1.+.68*tail,1.07+.23*anterior))-seam;
 float arm=length(vec2(.902-x,1.52*(y-.65)));
 float near=min(central,.164+arm);
 return vec3(field,.17+near,1.);
}
vec3 showWater(vec3 colour,int kind,vec2 uv,float facing){
 vec3 z=regionWet(kind,uv);
 if(z.z<.001)return colour;
 if(uClothScale>.0){
    // A common absolute 0–250 g/m² scale for both materials. Only this
    // view uses false colour. Keep the lighting and folds legible.
    float p=min(1.,z.x*uClothScale);
    vec3 tint=mix(vec3(.106,.198,.276),vec3(.2,.807,.763),min(1.,3.*p));
    tint=mix(tint,vec3(1.,.865,.516),sat(3.*p-1.));
    tint=mix(tint,vec3(1.,.322,.204),sat(3.*p-2.));
    float relief=.724+.405*sat(colour.g*1.62)+.073*sat(facing);
    return mix(colour,tint*relief,z.z);
 }
 if(z.x<=.0008)return colour;
 // Offset the two halves of the knit without a seam at the sternum.
 vec2 p=vec2(abs(fract(uv.x)-.5)*2.,uv.y+.39*abs(fract(uv.x+.25)-.5));
 float fleck=.187*(noiseAt(p*vec2(12.,11.))-.5)+.12*(noiseAt(p*vec2(33.,41.))-.5);
#ifndef QUICK
 fleck+=.083*(noiseAt(p*vec2(88.,137.))-.5)+.047*(noiseAt(p*vec2(211.,303.))-.5);
#endif
 float spread=1.654*sqrt(z.x)-z.y+fleck;
 float soaked=smoothstep(-.105,.082,spread)*smoothstep(.001,.062,z.x);
 float intensity=(.58+.42*smoothstep(.024,.562,z.x))*soaked;
 float wet=z.z*min(1.,intensity+.115*smoothstep(.045,.63,z.x));
 vec3 dye=colour*vec3(.414,.471,.558);
 float edge=1.-sat(facing);
 dye+=vec3(.026,.058,.071)*(edge*edge);
 return mix(colour,dye,wet);
}
vec3 jersey(vec2 coord,vec3 base){
 // The front straddles the UV seam. Mirror the raglan pattern on
 // each side of the chest, leaving a smaller mark over the heart.
 vec2 mm=coord*vec2(1184.,588.)-vec2(0.,28.);
 vec2 size=max(fwidth(mm),vec2(.24));
 float px=min(21.,max(size.x,size.y));
 float x=mm.x-(coord.x>.5?1184.:0.);
 float side=min(abs(x),abs(mm.x-592.));
 float h=495.-mm.y;
 float d=(side-119.-.583*h-.00144*h*h)*.797;
 float cap=smoothstep(-px*.53,px*.53,d);
 vec3 cloth=mix(base,vec3(.102,.311,.331),cap);
 float dart=(abs(x)*1.43-mm.y+479.)*.57;
#ifdef QUICK
 cloth*=1.-.21*seamAt(d,1.82,px)-.145*(1.-smoothstep(-px,px,dart));
#else
 float gather=smoothstep(291.,372.,mm.y);
 float wear=sin(.059*mm.y-.033*side+.4)*.023*gather;
 float grain=noiseAt(coord*vec2(256.,141.));
 cloth*=yarnAt(mm,size)*(.958+.084*grain+wear);
 // Double row at the armhole and an inset V under the front collar.
 cloth=topstitch(cloth,d,mm.y-side*.35,px);
 cloth+=vec3(.088,.134,.077)*seamAt(d-7.4,1.,px);
 float face=smoothstep(470.,481.,mm.y)*(1.-smoothstep(540.,548.,mm.y));
 float inset=face*(1.-smoothstep(-px*.5,px*.5,dart));
 cloth*=mix(1.,.857*ribs(x*.331,mm.y,size.y),inset);
 cloth=mix(cloth,topstitch(cloth,dart,mm.y,px),face);
 cloth*=1.-.21*smoothstep(526.,549.,mm.y);
#endif
 bool back=abs(mm.x-592.)<296.;
 vec2 p=back?vec2(mm.x-592.,mm.y-447.):vec2(x+104.,mm.y-393.)*1.24;
 float badge=0.;
 if(abs(p.x)<45.&&abs(p.y)<23.)badge=pulseThread(p,back?px:px*1.24);
 float stitch=1.;
#ifndef QUICK
 stitch+=.135*sin(5.*mm.x+2.*mm.y)*(1.-smoothstep(.3,1.1,px));
#endif
 return mix(cloth,vec3(.723,.872,.739)*stitch,badge);
}
vec3 jerseySleeve(vec2 coord,vec3 base){
 vec3 cloth=base*vec3(.52,.687,.748);
 vec3 band=vec3(.081,.249,.25);
#ifdef QUICK
 return mix(cloth,band,smoothstep(.876,.884,coord.y));
#else
 vec2 mm=vec2(408.,668.)*coord;
 vec2 size=max(fwidth(mm),vec2(.21));
 float px=min(14.,max(size.x,size.y));
 float cuff=(coord.y-.88)/.12;
 float join=mm.y-587.84;
 float turn=smoothstep(-.5*px,.5*px,join);
 float shade=1.-.056*smoothstep(.23,.46,abs(coord.x-.5));
 float seam=mm.x-204.;
 float puckering=.013*sin(18.8*coord.x+mm.y*.21);
 vec3 yarn=mix(cloth,band,turn);
 yarn*=shade*yarnAt(mm,size)*(.957+.087*noiseAt(coord*vec2(256.,146.))+puckering);
 yarn*=mix(1.,ribs(78.*coord.x,cuff*53.,size.y*.68),turn);
 yarn*=1.-.26*seamAt(join,2.35,px)+.073*seamAt(join-3.8,1.35,px);
 yarn+=vec3(.09,.137,.115)*seamAt((cuff-.74)*53.,.96,px);
 yarn*=1.-.26*smoothstep(.9,1.,cuff);
 return topstitch(yarn,seam,mm.y,px);
#endif
}
`;
  const fs = `#version 300 es
precision highp float;
precision highp int;
#ifdef DEFERRED
uniform highp sampler2D uWorldZ,uNormalU,uLightV,uColourType;
vec3 P,N,C,roomLight;
int material,layer;
vec2 chart;
#else
${surface}
#endif
uniform sampler2D baked,monitor,uReflection,uRoom;
uniform float uMirror,uPupil,uHomeShare;
uniform mat4 uHead;
uniform vec3 uWindow; // normal in xz and a signed offset, reflected lens only
uniform vec3 uEye;
uniform vec2 uFeet;
uniform vec3 uSoles[8];
${sunlight}
uniform mat4 uSunVP;
uniform highp sampler2DShadow uCaster;
uniform float uShadow;
float shade(){
 if(uShadow<.5)return 1.;
 vec3 q=(uSunVP*vec4(P,1.)).xyz*.5+.5;
 if(min(min(q.x,q.y),min(1.-q.x,1.-q.y))<.009)return 1.;
 q.z-=.0016;
#ifdef QUICK
 return texture(uCaster,q);
#else
 float total=0.;
 // Sun radius approximation, in the same light plane for both mirrors.
 float r=.0037;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
   total+=texture(uCaster,q+vec3(float(i)*r,float(j)*r,0.));
 }
 return total/9.;
#endif
}
float footShadow(int i){
 // Distance to the closest point on the bent sole. A rising heel
 // casts a broader, fainter shadow without shifting the whole foot.
 vec3 a=uSoles[i]-P.xzy;
 float contact=0.;
 for(int k=1;k<4;k++){
   vec3 b=uSoles[i+k]-P.xzy;
   vec3 d=b-a;
   float t=clamp(-dot(a,d)/max(dot(d,d),.0001),0.,1.);
   vec3 q=a+t*d;
   float lift=max(q.z,0.);
   float radius=(k==3?mix(.082,.038,t):.082)+.52*lift;
   contact=max(contact,.86*exp(-1.23*dot(q.xy,q.xy)/(radius*radius)-13.5*lift));
   a=b;
 }
 return contact;
}
// Approximate the solid angle of each limb from the receiving surface.
// A wrist can shadow the keys or a thigh even in a room with no direct sun.
// Up to eight contacts. Radius and base height travel with the tray,
// including what is left on the dining table while a spoon is raised.
uniform vec4 uDishes[8];
uniform float uRinse;
float dishAmbient(vec3 p,vec3 n){
 if(uDishes[0].w<=.0||n.y<.04||abs(uDishes[0].y-p.y)>.055)return 1.;
 float sum=0.;
 for(int i=0;i<8;i++){
   vec4 dish=uDishes[i];
   if(dish.w<=.0)break;
   vec3 d=p-dish.xyz;
   sum+=exp2(-1.36*dot(d.xz,d.xz)/(dish.w*dish.w)-89.*abs(d.y));
 }
 return max(.16,1.-.87*sum*n.y);
}
uniform mat4 uVP;
// A deferred fragment belongs to the full-screen triangle. Recover
// the original camera depth for contact shadows and hair filtering.
float pixelDepth(){
#ifdef DEFERRED
 return (uVP*vec4(P,1.)).w;
#else
 return 1./gl_FragCoord.w;
#endif
}
#ifndef QUICK
uniform highp sampler2D uNearField;
uniform float uOcclude;
float contactLight(vec2 location){
 if(uOcclude<.5)return 1.;
 vec4 sampleAO=texture(uNearField,location);
 float z=dot(sampleAO.ba,vec2(256.,1.)*(255./4096.));
 // Depth discontinuities in the upsample cannot darken a foreground
 // edge with ambient occlusion taken from an unrelated surface.
 float gap=abs(z-pixelDepth())/(.005+.012*z);
 float amount=sampleAO.r*(1.-smoothstep(.35,2.3,gap));
 return exp2(-2.35*amount);
}
#endif
uniform vec4 uCapsule[24];
float bodyAmbient(vec3 p,vec3 n){
 vec2 delta=p.xz-uFeet;
 if(dot(delta,delta)>1.56)return 1.;
 float sum=0.;
 for(int i=0;i<12;i++){
   if(i==6&&layer!=4)break;
   vec4 a=uCapsule[i*2],b=uCapsule[i*2+1];
   vec3 d=b.xyz-a.xyz,q=a.xyz-p;
   float t=clamp(-dot(d,q)/max(.000001,dot(d,d)),0.,1.);
   q+=d*t;
   float r=mix(a.w,b.w,t);
   float u=inversesqrt(max(.00001,dot(q,q)));
   float facing=max(0.,dot(n,q)*u);
   float cover=min(1.,r*u);
   sum+=cover*cover*facing;
 }
 return max(.25,exp2(-1.18*sum*(1.-smoothstep(.9,1.56,dot(delta,delta)))));
}
uniform vec4 uUse;
uniform float uPantry;
uniform float uReady;
${common}
${crowns}
${cloth}
${confection}
#ifndef QUICK
// Three rows of HDR incident light. Octahedral maps have folded gutters:
// the end of a reflection remains filterable at every supported roughness.
uniform sampler2D uGloss;
uniform vec3 uProbe[6];
uniform float uSpan;
vec3 expandLight(vec2 st,float lod){
 vec3 q=textureLod(uGloss,st,lod).rgb;
 return q*q/max(vec3(.104),1.-q*q);
}
vec3 glossyRoom(vec3 ray,float lod,vec3 day,vec3 sun,vec3 lamp){
 bool east=P.x>1.9;
 bool bath=east&&P.z>.81;
 int i=east?(bath?0:4):(P.x< -3.89&&P.z<1.77?1:P.x< -1.48?(P.z>1.?2:3):5);
 // Intersect the room bounds first, then aim from the capture position.
 vec3 lo=vec3(east?1.9:-4.8,0.,bath?.81:-3.75);
 vec3 hi=vec3(east?4.99:1.9,2.71,east&&!bath?.81:3.75);
 vec3 t=(mix(lo,hi,step(vec3(0.),ray))-P)/mix(min(ray,vec3(-.0001)),max(ray,vec3(.0001)),step(vec3(0.),ray));
 float span=max(.02,min(t.x,min(t.y,t.z)));
 vec3 d=P+ray*span-uProbe[i];
 vec2 uv=d.xz/max(.00001,dot(abs(d),vec3(1.)));
 if(d.y<0.)uv=(1.-abs(uv.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),uv));
 vec2 st=(vec2(float(i),0.)+.5+.5*uv*uSpan)/vec2(6.,3.);
 vec3 light=expandLight(st,lod)*day+expandLight(st+vec2(0.,1./3.),lod)*sun+
            expandLight(st+vec2(0.,2./3.),lod)*lamp;
 return light+vec3(.009,.011,.015);
}
// Approximate the closest moving occluders in the chrome of the spout.
// Each hand's tapered segment is already fitted to its actual pose.
vec3 handReflection(vec3 d,vec3 incident,vec3 light){
 for(int j=8;j<12;j+=2){
   vec4 a=uCapsule[j],b=uCapsule[j+1];
   vec3 axis=b.xyz-a.xyz,delta=a.xyz-P;
   vec3 side=axis-d*dot(axis,d);
   float t=clamp(-dot(delta,side)/max(.00001,dot(side,side)),0.,1.);
   vec3 q=delta+t*axis;
   float s=dot(q,d),r=mix(a.w,b.w,t);
   if(r>.001&&s>.0&&s<.45){
     float mask=1.-smoothstep(.72,1.36,length(q-d*s)/r);
     incident=mix(incident,vec3(.474,.217,.096)*light,mask);
   }
 }
 return incident;
}
#endif
${pattern}// Integrate only along the portion of the view ray in the rising vapour,
// stopping at the first visible surface (including fingers and the lid).
// uSteam holds intensity, visual seconds, vessel (-1 on table, 0 open, 1 covered) and surface height.
uniform vec4 uSteam;
float plume(vec3 ray,float stop){
 if(uSteam.x<.001)return 0.;
 float t=uSteam.y;
 bool covered=uSteam.z>.5;
 bool bowl=uSteam.z<-.5;
 vec3 base=bowl?vec3(-2.51,.867+uSteam.w,-.748):vec3(-3.166,.965+uSteam.w,3.267);
 if(covered)base+=vec3(.032,0.,.039);
 vec3 rel=uEye-base,mid=rel-vec3(.0,.146,.0);
 float centre=-dot(mid,ray);
 float span=.193*.193-dot(mid,mid)+centre*centre;
 if(span<=.0)return 0.;
 float reach=sqrt(span),start=max(.0,centre-reach);
 float end=min(stop,centre+reach);
 if(end<=start)return 0.;
#ifdef QUICK
 const int count=6;
#else
 const int count=14;
#endif
 float ds=(end-start)/float(count),density=0.;
 for(int i=0;i<count;i++){
   vec3 q=rel+ray*(start+(float(i)+.49)*ds);
   float y=q.y;
   if(y<=0.||y>=.324)continue;
   float phase=y*23.-t*3.65;
   vec2 shift=vec2(.083*y+y*.146*sin(phase),.091*y*cos(phase*1.45));
   vec2 c=q.xz-shift;
   float w=(covered?.0125:bowl?.034:.042)+.161*y;
   float edge=dot(c,c)/(w*w);
   if(edge>4.)continue;
   vec2 p=vec2(39.*c.x+24.*c.y,28.*y-4.81*t);
   float mist=textureLod(grain,(p+vec2(.013,2.9))/256.,.0).r;
#ifndef QUICK
   mist=.71*mist+.29*textureLod(grain,(p*2.02+vec2(5.3,-1.8*t))/256.,.0).r;
#endif
   float thread=mix(.075,1.52,smoothstep(.13,.8,mist));
   float column=exp(-1.54*edge)*smoothstep(0.,.056,y)*(1.-smoothstep(.058,.322,y));
   density+=thread*column;
 }
 return 1.-exp(-uSteam.x*ds*density*(covered?4.5:2.02));
}
// Millimetres covered by a pixel at this depth. The length of the
// second VP row removes the camera rotation. Use an explicit mip on
// hair, where neighbouring samples can be on entirely different locks.
float millimetresPerPixel(){
 float focal=length(vec3(uVP[0][1],uVP[1][1],uVP[2][1]));
 return 2000.*pixelDepth()/max(1.,focal*uResolution.y);
}
float fibreNoise(vec2 p,float mm){
 return textureLod(grain,p/256.,log2(max(1.,mm))).r;
}
// Additional sweat on a forehead-sized patch. Normalised mean film depth,
// spill intensity, cumulative runoff and cumulative secretion in µL.
uniform vec4 uSweatA,uSweatB;
uniform float uSweatLine;
vec4 sweat;
float browPatch(vec2 a,float front){
 float arch=17.8+3.4*sin(.076*a.x)-.00136*a.x*a.x;
 float low=smoothstep(arch-8.,arch+5.,a.y);
 float high=1.-smoothstep(43.,59.,a.y+.0018*a.x*a.x);
 return low*high*(1.-smoothstep(53.,69.,a.x))*smoothstep(.12,.59,front);
}
// Analytic spherical caps in the mesh's millimetre chart. Jitter stays
// inside each cell. Fade subpixel water into the smooth film lobe.
vec4 sweatCap(vec2 q,float radius,float px){
 float r=max(.002,radius);
 float d=length(q);
 float cover=(1.-smoothstep(r-.57*px,r+.57*px,d))*sat(1.61*r/px);
 return vec4(q/max(r,d),cover,sat(.41*px/r));
}
vec4 sweatBeads(vec2 xy,float px,float pitch,float amount,float dose){
 vec2 axis=pitch<2.?vec2(.8,.6):vec2(.38462,-.92308);
 mat2 turn=mat2(axis,-axis.y,axis.x);
 vec2 uv=turn*xy/pitch;
 vec2 cell=floor(uv);
 float a=hash(cell+13.1),b=hash(cell.yx-2.73),c=hash(cell+47.7);
 float size=.068+.161*c*c+.061*hash(cell.yx+11.6);
 vec2 local=fract(uv)-.5-(.94-1.93*size)*(vec2(a,b)-.5);
 float pulse=.84+.16*sin(43.*a+dose*(.009+.014*b));
 float start=.86*hash(cell+vec2(23.7,-18.9));
 float radius=pitch*size*pulse*smoothstep(start,start+.27,amount);
 return sweatCap((local*turn)*pitch,radius,px);
}
vec3 sweatLight(vec3 base,vec3 n,vec3 v,vec3 source,vec3 lampDir,vec3 sky,vec3 lamp,vec3 sun){
 vec3 front=n*mat3(uHead);
 vec2 a=vec2(abs(chart.x),chart.y);
 if(a.y< -55.||a.y>59.||front.z>-.12||a.x>69.)return base;
 float border=browPatch(a,-front.z);
 float px=max(.045,millimetresPerPixel())/max(.46,dot(n,v));
 float detail=1.-smoothstep(.48,1.94,px);
 vec2 xy=vec2(chart.x*(1.+.000036*chart.x*chart.x),chart.y);
 float wet=sweat.x;
 float amount=sqrt(wet);
 float sheen=border*sat(1.63*amount);
 vec4 bead=vec4(0.);
 float streak=0.;
 if(border>.001&&detail>.001){
   // Break up the coalescing edges. A second, sparser population grows
   // only after the dropwise regime, preserving the smaller droplets.
   float t=fibreNoise(xy*.141,px*.141);
   vec2 field=xy+vec2(2.1*t,3.5*fibreNoise(xy*.092,px*.092));
   float scale=amount*(.61+.89*t);
   bead=sweatBeads(field,px,1.57,.78*scale,sweat.w);
   vec4 pool=sweatBeads(field+vec2(17.7,6.2),px,5.38,smoothstep(.21,1.33,scale),sweat.w*.31);
   if(pool.z>bead.z)bead=pool;
   bead.z*=border;
   sheen*=.74+.45*t;
 }
 if(sweat.y>.001&&a.x>36.&&a.y<38.&&detail>.001){
   // Gravity projected into the moving head frame. Skip downhill
   // streaks on a reclined head. The volume clock stops on pause.
   vec2 down=(vec3(0.,-1.,0.)*mat3(uHead)).xy;
   float upright=smoothstep(.44,.91,-down.y);
   float side=sign(chart.x);
   float seed=side>0.? .746:.281;
   float f=fract(seed+sweat.z*(.0047+seed*.0032));
   float y=34.-a.y;
   float x=a.x-(47.7+7.6*seed+.019*y+side*clamp(down.x,-.18,.18)*y+
               1.37*sin(.142*y+seed*7.)+.43*sin(.38*y+1.8*seed));
   float fade=upright*sweat.y*smoothstep(0.,12.,y)*(1.-smoothstep(71.,87.,y))*
               smoothstep(37.,47.,a.x)*(1.-smoothstep(61.,68.,a.x));
   float dy=81.*f-y;
   float width=1.09*fade*(.8+.25*sin(.49*y));
   streak=fade*(1.-smoothstep(.0,width+.61*px,abs(x)))*smoothstep(-.4,3.,dy)*(1.-smoothstep(4.,29.,dy));
   vec4 drip=sweatCap(vec2(x*side,dy*.58),1.37*sqrt(fade),px);
   drip.z*=fade;
   if(drip.z>bead.z)bead=drip;
 }
 if(sheen+bead.z+streak<.0001)return base;
 // A wet sheen still transmits the diffuse pigment under the surface.
 vec3 key=normalize(v+source);
 vec3 bulb=normalize(v+lampDir);
 float gloss=sat(sheen*(.37+.63*amount)+streak);
 vec3 shine=sky*pow(sat(dot(n,key)),92.)+lamp*pow(sat(dot(n,bulb)),77.);
 base*=1.-.091*gloss;
 base+=gloss*(shine*.392+.027*(sky+lamp));
 float mask=bead.z*detail;
 if(mask<.001)return base;
 // Use an orthonormal tangent frame on the curved forehead. The
 // highlight depends on the observer and actual room light directions.
 vec3 right=normalize(cross(n,uHead[1].xyz));
 vec3 up=cross(right,n);
 vec2 s=bead.xy*.84;
 vec3 cap=n*sqrt(max(.01,1.-dot(s,s)))+right*s.x+up*s.y;
 vec3 ray=reflect(-v,cap);
 float edge=dot(bead.xy,bead.xy);
 float fres=pow(1.-sat(dot(cap,v)),4.);
 float lod=bead.w;
 float window=pow(sat(dot(ray,source)),mix(29.,6.,lod));
 float light=pow(sat(dot(ray,lampDir)),mix(52.,8.,lod));
 float disk=pow(sat(dot(ray,uBeam)),mix(132.,20.,lod));
 float caustic=pow(sat(dot(n-s.x*right-s.y*up,key)*.81),6.);
 vec3 refracted=base*(.971-.446*edge)+base*.583*caustic;
 vec3 reflected=sky*(3.48*window+.071)+lamp*(3.12*light+.057)+sun*(3.9*disk);
 return mix(base,refracted+reflected*(1.-.54*lod)+.48*fres*(sky+lamp),mask);
}
// Direction turns outward along the eyebrow. The undercoat also
// serves as a stable low-frequency version on a distant head.
float browAt(vec2 xy){
 float x=abs(xy.x);
 float u=sat((x-11.8)/44.8);
 float arch=12.4+4.12*sin(2.77*u)-4.32*u*u*u+.59*sign(xy.x);
 arch+=.68*sin(9.6*u+.92*sign(xy.x));
 float w=4.52-2.27*u+.79*sin(4.08*u);
 float h=xy.y-arch;
 float taper=smoothstep(9.3,19.,x)*(1.-smoothstep(41.4,57.9,x));
#ifdef QUICK
 return .729*taper*(1.-smoothstep(.18*w,1.32*w,abs(h)));
#else
 float mm=millimetresPerPixel();
 float detail=1.-smoothstep(.33,.91,1.42*mm);
 float y=h+.09*sin(xy.x*.77+.25*h);
 float t=h/w;
 float bend=smoothstep(.02,.83,u);
 // Two growth directions meet at the arch. Comb the lower hairs up
 // and out while the upper ones lie flatter toward the temple.
 float fan=y*(.407+1.76*bend-.074*t);
 float sweep=x-fan+.213*sin(y*.48+u*9.2);
 float tuft=fibreNoise(vec2(sweep*.64,xy.y*.18),mm*(.69+bend));
 float shortHair=fibreNoise(vec2(sweep*5.04+tuft*.44,xy.y*.592),mm*(5.18+4.*bend));
 float fine=fibreNoise(vec2((x-y*(.63+2.27*bend))*4.74,y*.338),mm*(5.8+5.92*bend));
 float crossHair=fibreNoise(vec2((x+(.49+1.46*bend)*y)*1.95,h*.29),mm*(2.32+2.46*bend));
 float cap=smoothstep(-.27,1.04,t)*smoothstep(.02,.682,u);
 float density=max(.57*shortHair+.43*fine,crossHair*.73*cap);
 float edge=abs(t)+.22*(.5-tuft)+.27*(.5-density)*detail;
 float bulk=1.-smoothstep(.226,1.228,edge);
 float body=taper*(.074+.926*bulk)*(1.-smoothstep(1.,1.57,edge));
 float hair=smoothstep(.217,.81,density);
 float flecks=smoothstep(.591,.79,density);
 float stray=(1.-smoothstep(.57,1.47,edge))*taper;
 return sat(body*(.66+.148*tuft+.412*(hair-.5)*detail)+stray*flecks*.346*detail);
#endif
}
// Shade the cavity in the same local chart as the continuous ala.
float nostrilAt(vec2 a){
 float t=(a.x-9.38)/4.19;
 float y=a.y+37.78-1.02*t+.48*t*t;
 vec2 d=vec2(t,y/(1.51+.19*t));
 float r=length(d);
 return (1.-smoothstep(.55,1.27,r))*.87+.13*exp(-.677*r*r);
}
void main(){
#ifdef DEFERRED
 ivec2 ij=ivec2(gl_FragCoord.xy);
 vec4 wz=texelFetch(uWorldZ,ij,0);
 if(wz.w>=1.)discard;
 gl_FragDepth=wz.w;
 P=wz.xyz;
 vec4 nu=texelFetch(uNormalU,ij,0);
 vec4 lv=texelFetch(uLightV,ij,0);
 vec4 ct=texelFetch(uColourType,ij,0);
 N=nu.xyz;roomLight=lv.rgb;chart=vec2(nu.w,lv.w);
 C=ct.rgb;
 int code=int(ct.a*255.+.5);
 material=code/8;layer=code%8;
#endif
 int m=material;
 // Compare identical geometry under the same light. The split is in
 // viewport coordinates, with both films fixed in head coordinates.
 if(m==24&&((P-uHead[3].xyz)*mat3(uHead)).z<-.018)sweat=gl_FragCoord.x<uSweatLine*uResolution.x?uSweatA:uSweatB;
 // Negative during the reflected pass. Reject the wall behind the mirror.
 if(uWindow.z>0. && (layer==3 || dot(P.xz,uWindow.xy)+uWindow.z<.063))discard;
 // Standing on the balcony, a reflected ray starts on the street side.
 if(uWindow.z<0. && dot(P.xz,uWindow.xy)+uWindow.z<.025)discard;
 // Reflect only the world above the rain film, never the slab below it.
 if(uWindow.z==0. && uWindow.x>.5 && P.y<.003)discard;
 if(uMirror<-.5&&P.x>=-uMirror-.001)discard;
 if(m==10&&uMirror>.5&&abs(P.x-uMirror)<.002){
   vec2 uv=gl_FragCoord.xy/uResolution;
   vec3 room=texture(uReflection,uv).rgb;
   colour=vec4(room*vec3(.865,.914,.934)+vec3(.043,.049,.052),1.);
   return;
 }
${cutaway} vec3 n=normalize(N),v=normalize(uEye-P),albedo=C;
 float fibreSize=0.;
 float along=chart.y;
 if(m==22){
   float shade=floor(chart.y*.5+.125);
   along-=2.*shade;
   albedo=mix(vec3(.158,.116,.082),vec3(.291,.203,.146),sat((shade-42.)/21.));
 }
#ifndef QUICK
 vec3 cornea=vec3(0.);
 float wetnessEye=0.;
#endif
 float dist=length(P-uEye),dusk=sat(.96-uLight.y),spec=.03;
 // Smooth normals on the fully enclosed sleeve can graze the view
 // along the shoulder. Keep outward normals on that silhouette.
 // Foliage normals represent exposure on a crown. Flipping them for
 // the viewer would move sunlight and snow as the camera turns.
 if(dot(n,v)<-.01 && m!=29 && !(m==15&&chart.x>=192.&&chart.x<224.))n=-n;
 // Hair, skin and the neck overlap at the occiput. Use one frame
 // there even as the coarse meshes exchange depth order in a turn.
 float nape=0.;
 vec3 backPoint=vec3(0.);
 bool collar=m==20&&chart.x>11.8&&chart.x<13.2;
 bool cap=m==22&&chart.x<1.5;
 if(collar||m==24||cap){
   backPoint=1000.*((P-uHead[3].xyz)*mat3(uHead));
   vec3 q=backPoint;
   float post=smoothstep(-9.,16.,q.z);
   nape=post;
   if(collar)nape*=smoothstep(.29,.53,chart.y);
   if(cap)nape*=1.-smoothstep(-24.,20.,q.y);
 }
 vec3 a=abs(n);
 vec2 uv=a.y>.64?P.xz:(a.x>a.z?P.zy:P.xy);
 vec3 l=texture(baked,chart).rgb;
 if(m==12){
#ifdef DEFERRED
   vec3 screen=roomLight;
#else
   vec3 screen=layer==4?dialAt(chart):displayAt(P);
#endif
   float fres=pow(1.-sat(dot(n,v)),3.);
   vec3 glare=sky(reflect(-v,n));
   if(layer==4){
     // Keep the resolved multisample colour of unchanged glass, especially
     // near the bezel. The lower tile matches the cached room, not the
     // last button press. A tiny tolerance covers mip sampling roundoff.
     if(uRefreshDial){
       vec3 old=texture(uRoom,vec2(.75,.75)+chart*.249).rgb;
       if(dot(chart,chart)>.97*.97 || all(lessThan(abs(screen-old),vec3(.00001))))discard;
     }
     vec2 xy=chart;
     float reflection=.009+.057*smoothstep(.38,.97,-xy.y-xy.x*.41);
     float lip=.12*smoothstep(.953,.999,length(chart));
     colour=vec4(screen*(1.-.56*fres)+glare*(reflection+lip+.31*fres),1.);
   }
   else if(P.x< -4.4)colour=vec4(screen*(1.-.4*fres)+glare*(.026+.21*fres),1.);
   else colour=vec4(screen*(.98-.5*fres)+glare*(.037+.25*fres),1.);
   return;
 }
#ifdef QUICK
 float tex=.5,broad=.5;
#else
 float tex=noiseAt(uv*564.),broad=noiseAt(uv*89.);
#endif
 // Staggered intake perforations around the cylindrical filter housing.
 // Fade to the area average before the sub-pixel grid starts to shimmer.
 if(m==0&&layer==0&&P.x< -4.26&&P.y>.059&&P.y<.434&&abs(P.z-(${cleaner.z}))<.2){
   vec2 off=P.xz-vec2(${cleaner.x},${cleaner.z});
   if(abs(dot(off,off)-${cleaner.r * cleaner.r})<.0007){
     vec2 grid=vec2(atan(off.y,off.x)*29.284509,(P.y-.072)/.0061);
#ifdef DEFERRED
     float pixel=roomLight.x;
#else
     float pixel=intakePixel(P);
#endif
     grid.x+=.5*mod(floor(grid.y),2.);
     vec2 f=fract(grid)-.5;
     float q=length(f*vec2(1.,.91));
     float edge=1.-smoothstep(.322-pixel*.5,.322+pixel*.5,q);
     float lip=1.-smoothstep(.378-pixel*.5,.378+pixel*.5,q);
     float mask=smoothstep(.067,.078,P.y)*(1.-smoothstep(.411,.423,P.y));
     float holes=mix(.69*edge+.19*lip+.1*lip*f.y,.346,smoothstep(.19,.68,pixel));
     albedo*=1.-mask*holes;
     spec*=1.-mask*edge;
   }
 }
 if(m==15){
   // Windows use the local columns and storeys of each wall. Their
   // interior reveals shift with the observer. Solid slab faces, trees,
   // roof equipment and the road share the same atmospheric perspective.
   int style=int(floor(chart.x/32.));
   float sunlit=max(0.,dot(n,uBeam))*uLight.y;
   float night=1.-uLight.x;
   float dusk=uLight.x*(1.-smoothstep(.09,.45,uBeam.y));
   float weather=uWeather<.5?1.:uWeather<1.5?.865:uWeather<2.5?.63:.926;
   float height=smoothstep(-18.,12.,P.y);
   vec3 skylight=vec3(.701,.804,.91)*(.69+.31*height+.09*n.y);
   vec3 ambient=mix(vec3(.087,.126,.174),skylight,uLight.x);
   vec3 direct=mix(vec3(1.,.509,.22),vec3(1.,.924,.802),smoothstep(.05,.62,uBeam.y));
   vec3 light=ambient*weather+direct*sunlit*.63;
   light*=.958+.114*dot(n,normalize(vec3(-.58,.277,.93)));
   albedo=C*light;
   if(style>=1&&style<=3){
     bool office=style==2, brick=style==3;
     vec2 tile=floor(chart), q=fract(chart)-.5;
     float rand=hash(tile), room=hash(tile+vec2(17.,52.));
     float floorTint=hash(vec2(float(style),floor(chart.y)));
     float coverage=clamp(dist/uResolution.y*.331,.008,.182);
     vec2 halfWindow=office?vec2(.472,.385):brick?vec2(.327,.292):vec2(.423,.349);
     vec2 rise=vec2(q.x,q.y-.049);
     vec2 f=abs(rise);
     float wall=max(f.x-halfWindow.x,f.y-halfWindow.y);
     float opening=1.-smoothstep(-.016-coverage,.013+coverage,wall);
     float frame=1.-smoothstep(.007,.022+coverage,abs(wall));
     // Offset blinds and interior light behind the frame in both axes.
     vec3 side=vec3(n.z,0.,-n.x);
     vec2 tilt=vec2(dot(v,side),v.y)/max(.264,dot(n,v));
     vec2 inside=rise-tilt*(brick?.093:.071);
     vec2 e=abs(inside)-halfWindow;
     float inset=1.-smoothstep(-.031-coverage,.012+coverage,max(e.x,e.y));
     float blind=smoothstep(.411-.676*room*room,.458-.676*room*room,inside.y);
     // A stable rank for each room. A changing survey-based activity
     // share varies the brightness, with fewer lights in the offices.
     float share=office?.046+.343*uHomeShare:.026+.874*uHomeShare;
     float lit=smoothstep(.0,.079,rand+share-.962)*night;
     vec3 glow=mix(vec3(1.,.61,.293),vec3(1.,.87,.667),room);
     if(office)glow=mix(glow,vec3(.77,.94,1.),.56);
     float mullion=1.-smoothstep(.002,.014+coverage,abs(q.x));
     float middle=1.-smoothstep(.006,.016+coverage,abs(q.y+.106));
     float hardware=office?.65*middle:max(.792*mullion,.437*middle);
     float aa=1.-smoothstep(.046,.151,coverage);
     float curtain=smoothstep(.071,.277,abs(inside.x)+.32*(room-.54));
     vec3 ray=reflect(-v,n);
     vec3 reflected=sky(ray)*vec3(.493,.627,.748);
     float opposite=smoothstep(-.21,.269,ray.y+.1*(floorTint-.5));
     vec3 pane=mix(vec3(.038,.094,.153),reflected,.369+.485*opposite);
     pane*=.676+.322*rand+.172*floorTint;
     pane=mix(pane,vec3(.62,.598,.536)*light,.48*blind+.234*curtain);
     pane=mix(pane,glow*(.726+.387*room),lit*(.948-.362*blind-.382*curtain));
     pane*=.494+.506*inset;
     pane*=1.-.217*smoothstep(.194,.331,q.y);
     pane=mix(pane,(office?vec3(.28,.364,.41):vec3(.603,.622,.611))*light,.85*aa*hardware);
     albedo*=.939+.077*floorTint;
     // Dark soffits and a thin sunward reveal cast onto each storey.
     float soffit=smoothstep(.243,.508,q.y);
     float shade=office?.104:brick?.155:.385;
     albedo*=1.-shade*soffit;
     if(!brick)pane*=1.-.206*soffit;
     float sill=1.-smoothstep(.015,.042+coverage,abs(q.y+halfWindow.y-.022));
     albedo*=1.-.169*sill;
     if(office)albedo*=.613;
     if(brick){
       float lintel=1.-smoothstep(.017,.044+coverage,abs(q.y-.381));
       albedo+=.127*light*lintel;
     }
     float shadeEdge=smoothstep(.012,.016,abs(inside.y+.226));
     if(!office&&room>.671)pane=mix(pane,.641*light,.23*(1.-shadeEdge));
     albedo=mix(albedo,pane,opening);
     albedo=mix(albedo,vec3(.38,.41,.414)*light,.616*frame*aa);
     float fringe=exp(-8.*max(.0,wall));
     albedo+=glow*lit*fringe*(1.-opening)*.062;
   }else if(style==6){
     // The shade of each leaf includes its fold, the local density of
     // branches, light passed through the crown and warm edge sunlight.
#ifdef DEFERRED
     vec3 tint=roomLight;
#else
     vec3 tint=sprigAt(chart);
     if(tint.r<.367)discard;
#endif
     float young=smoothstep(.4,1.,tint.z);
     float glow=smoothstep(.1,.99,tint.y);
     float crown=smoothstep(-.75,.89,n.y+.55*(tint.y-.5));
     float key=dot(n,uBeam);
     float sun=uLight.y*smoothstep(-.38,.927,key)*(.45+.55*glow)*(.22+.78*crown);
     float leaf=smoothstep(.09,.39,tint.z);
     vec3 grass=C*mix(vec3(.727,.902,.698),vec3(1.326,1.104,.68),young);
     vec3 dye=mix(vec3(.25,.218,.145),grass,leaf);
     float occlusion=.642+.288*crown+.28*glow;
     albedo=dye*occlusion*(ambient*weather*(.57+.723*glow)+direct*sun*.713);
     albedo+=vec3(.109,.084,.018)*sun*crown*leaf;
     if(uWeather>2.5) albedo=mix(albedo,vec3(.947,.97,1.)*light,smoothstep(.29,.87,crown)*.941);
   }else if(style==8){
     // Long grooves follow the grain rather than the illuminated edge.
     float ridges=textureLod(grain,vec2(.12*P.x+.135*P.z,.009*P.y),.43).r;
     albedo*=.55+.417*ridges+.234*sunlit;
   }else if(style==5){
     vec2 lane=P.z> -20.3 ? P.zx : P.xz;
     float road=1.-smoothstep(2.8,3.11,abs(lane.y+23.24));
     float marking=step(.79,fract(lane.x*.219))*exp(-10.*abs(lane.y+23.24));
     albedo=mix(albedo,light*(vec3(.206,.219,.23)+vec3(.784,.65,.36)*marking),road);
     vec2 lamp=vec2((fract(lane.x/11.38+.5)-.5)*11.38,lane.y+22.04);
     albedo+=night*.361*exp(-dot(lamp,lamp)*.103)*vec3(1.,.558,.249);
   }else if(style==7) albedo+=C*night;
   if(uWeather>2.5&&n.y>.65&&style!=6) albedo=vec3(.951,.979,1.)*(.216+.784*uLight.x);
   float density=uWeather>2.5?.0182:uWeather>1.5?.0161:uWeather>.5?.009:.0064;
   float haze=clamp(1.-exp(-dist*density*(1.19-.44*height)),.015,.937);
   vec3 mist=mix(sky(-v),vec3(.68,.808,.872)*(.181+.85*uLight.x),.546);
   mist+=vec3(.164,.044,-.086)*dusk;
   colour=vec4(mix(albedo,mist,haze)*film(),1.);return;
 }
 if(layer==3)l=vec3(.38,.46*max(dot(n,normalize(vec3(-.5,.66,-1.))),0.),.025);
 if(layer==4){
    vec3 ray=normalize(vec3(-.53,.66,-1.));
    l=roomLight;
    l.g*=max(0.,dot(ray,n));
 }else if(uReady<.5){
 vec3 ray=vec3(-.53,.66,-1.);
 vec3 glass=P+ray*(P.z+3.75);
 float full=step(-4.51,glass.x)*step(glass.x,1.55)+step(2.36,glass.x)*step(glass.x,4.67)*step(1.18,glass.y);
 float light=full*(1.-smoothstep(2.39,2.51,glass.y));
 float diffuse=.118+.18*max(n.y,0.)+.194*max(-n.z,0.)+.036*abs(n.x);
 l=vec3(diffuse,light*max(0.,dot(normalize(ray),n)),.136+.302*max(n.y,0.)+.14*abs(n.x));
 }
#ifndef QUICK
 float contactAO=contactLight(gl_FragCoord.xy/uResolution);
 l.rb*=layer==3?mix(1.,contactAO,.874):contactAO;
 if(layer!=3&&uPantry<=.0)l.rb*=bodyAmbient(P,n)*dishAmbient(P,n);
#endif
 if(uLight.y>.002){
  if(uSunSize>0.){
    float mu=max(0.,dot(uBeam,n));
    l.g=mu>.012?mu*beam(n,mu):0.;
    if(l.g>.001 && uStripSize>.0)l.g*=stripLight(n,mu);
  }
  if(l.g>.002&&layer!=3)l.g*=shade();
 }else l.g=0.;
 vec3 napeLight=l+vec3(.028,0.,0.);
 if(m==11||m==18){
#ifdef DEFERRED
   albedo=(layer==4?C:roomLight)*(.951+tex*.086);
#else
   albedo=pictureAt(m,P)*(.951+tex*.086);
#endif
 }
#ifdef QUICK
 if(m==4||m==5){
#ifdef DEFERRED
   albedo*=roomLight.x;
#else
   albedo*=flooring(m,P,uv);
#endif
 }else if(m==23){
   vec2 gaze=(floor(C.rg*255.+.5)-128.)/16.;
   vec2 q=(chart-vec2(.497,.559))*vec2(27.84,8.45);
   q.y=q.y*max(.001,4.*chart.x*(1.-chart.x))+(chart.x-.5)*1.23;
   q-=gaze;
   float d=length(q);
   float pupil=.5*uPupil;
   vec3 iris=mix(vec3(.043,.033,.032),vec3(.242,.137,.069),smoothstep(pupil-.49,pupil+.49,d));
   albedo=mix(iris,vec3(.761,.692,.664),smoothstep(4.8,6.7,d));
   albedo*=.937-.347*smoothstep(.39,.99,chart.y)-.193*abs(chart.x*2.-1.);
   vec2 xy=vec2(C.b<.5?-1.:1.,1.)*(q/7.82+gaze/11.8);
   vec3 film=mat3(uHead)*normalize(vec3(xy,-sqrt(max(.047,1.-dot(xy,xy)))));
   vec3 ray=reflect(-v,film);
   vec3 src=normalize(vec3(P.x>1.9?3.53:-3.753,2.31,-3.79)-P);
   float glow=pow(sat(dot(src,ray)),36.)*(1.-smoothstep(5.1,7.31,d));
   albedo+=vec3(.85,.897,.944)*uLight.x*glow;
   spec=.011;
   l.r+=.028;
 }else if(m==22){
   if(chart.x<1.5){
     float clip=smoothstep(.91,1.41,abs(chart.x-.5)*6.2831853);
     float fade=1.-smoothstep(-.014,.088+.112*clip,along);
     albedo=mix(albedo,vec3(.558,.358,.245),fade*(.33+.58*clip));
   }else{
     float front=1.-smoothstep(-.049,-.023,((P-uHead[3].xyz)*mat3(uHead)).z);
     float taper=1.-smoothstep(.0,.17,along);
     albedo=mix(albedo,vec3(.603,.398,.278),front*taper*(chart.x<3.5?.57:.33));
   }
 }else if(m==31 && uMacro) {
#ifdef DEFERRED
   spec=chart.x;
#else
   treat(albedo,n,spec);
#endif
   l.rb*=bodyAmbient(P,n);
 }else if(m==21 && chart.x>43.5 && uMacro){
   float p=chart.y;
   albedo=mix(vec3(.946,.72,.632),vec3(.879,.582,.506),smoothstep(.09,.21,p));
   albedo=mix(albedo,vec3(.985,.843,.731),smoothstep(.88,.94,p));
   l.r+=.0345;
 }else if(m==20||m==24){
   // Carry the largest colour fields through a low-resolution turn.
   // Only the resting shader resolves individual pores and hairs.
   l.r+=.0345;
   bool lid=m==20&&chart.x>=8.&&chart.x<=11.;
   if(m==24||lid){
      vec2 xy=lid?1000.*((P-uHead[3].xyz)*mat3(uHead)).xy:chart;
      vec2 a=vec2(abs(xy.x),xy.y);
      vec2 socket=(a-vec2(30.,.6))/vec2(24.,14.);
      vec2 nose=(a-vec2(3.,-39.))/vec2(16.,6.);
      float beard=1.-smoothstep(-77.,-55.,a.y-.47*a.x);
      vec2 cheek=(a-vec2(45.,-23.))/vec2(19.,14.);
      vec2 flare=(a-vec2(11.5,-34.5))/vec2(5.81,4.36);
      float fringe=smoothstep(32.,55.,a.y+.0019*a.x*a.x);
      float textureTone=textureLod(grain,xy*.421/256.,1.).r-.5;
      albedo+=vec3(.021,-.029,-.015)*sat(1.-dot(cheek,cheek));
      albedo*=1.-.163*sat(1.-dot(flare,flare))-.252*fringe+.091*textureTone;
      float under=1.-smoothstep(-109.,-76.,a.y);
      float eye=sat(1.-dot(socket,socket));
      albedo*=vec3(1.001,.973,.993)*(1.-.227*eye-.236*sat(1.-dot(nose,nose)));
      albedo*=mix(vec3(1.),vec3(.84,.893,.953),beard)*(1.-.21*under);
      albedo=mix(albedo,vec3(.164,.088,.065),browAt(xy));
      albedo=mix(albedo,vec3(.275,.124,.091),nostrilAt(a));
      if(lid)albedo*=.821+.179*smoothstep(.0,.46,chart.x<9.5?chart.y:1.-chart.y);
   }else if(chart.x>1.5){
      float region=floor(chart.x*.5);
      if(region==2.||region==3.) {
        float t=region==2.?1.-chart.y:chart.y;
        albedo*=vec3(.933,.894,.89)*(.751+.24*smoothstep(.0,.36,t));
      }else if(region==8.){
        float angle=6.283185*(chart.x-16.);
        float radius=cos((chart.y-.5)*3.13859);
        vec2 q=radius*vec2(cos(angle),sin(angle))+vec2(.235,.069);
        float pit=sat(1.-23.*dot(q,q));
        float shell=1.-smoothstep(.21,.91,radius);
        albedo*=vec3(1.,.923,.921)*(1.-.26*shell-.41*pit);
      }else if(region==10.||region==11.)albedo=mix(albedo,vec3(.517,.297,.239),.53);
      else if(region==6.)albedo*=.657+.328*sin(3.14159*chart.y);
      else if(uMacro && (region==20.||region==21.)){
        vec2 q=chart-vec2(2.*region,0.);
        float textureTone=noiseAt(q*vec2(46.,82.))-.5;
        float joint=min(abs(q.y-.36),abs(q.y-.56));
        float band=region==21.?1.-smoothstep(.0,.024,joint):0.;
        albedo*=1.+.076*textureTone-.143*band;
        l.rb*=bodyAmbient(P,n);
      }
   }
 }
#ifndef DEFERRED
 // Use the same RGBA8 albedo precision as the moving geometry pass.
 else if(m==28)albedo=roundEven(255.*jersey(chart,albedo))/255.;
#endif
 else if(m==29)albedo=jerseySleeve(chart,albedo);
#else
 if(m==1||m==2||m==4){
#ifdef DEFERRED
 vec2 wood=layer==4?chart:roomLight.xy;
#else
 vec2 wood=board(m,uv);
#endif
 if(m==4){
   albedo*=wood.x;
   spec=.125;
 }
 albedo*=wood.y;
 }else if(m==5){
#ifdef DEFERRED
 albedo*=layer==4?chart.y:roomLight.y;
#else
 vec2 grid=uv*(P.x<0.?vec2(4.0,7.):vec2(2.5,2.5));
 albedo*=.945+.055*hash(floor(grid))-.27*border(grid,vec2(.006));
#endif
 spec=.132;
 }else if(m==3||m==13||m==28||m==29||m==30){
 float fuzz=.04*(1.-abs(dot(n,v)));
 if(layer==4){
   // Leave the weave fixed to the moving sleeve and trouser rings.
   albedo*=.961+.078*noiseAt(chart*vec2(256.,86.));
 }else if(m==3 && layer==1 && roomLight.z>.5){
   // The woven tracks, turned hem and double stitch belong to the
   // cloth. Use local coordinates so they never slide during a gust.
   vec2 uv=roomLight.xy;
   // Surface distance stays close to a metre when the pleats open.
   vec2 mm=uv*vec2(982.,2630.);
   float fold=sin(3.141593*(9.75*uv.x+.14*uv.y+.05*sin(5.*uv.x+6.*uv.y)));
   vec2 footprint=max(vec2(.8),fwidth(mm));
   float hem=min(mm.y,2630.-mm.y);
   float edge=982.*min(uv.x,1.-uv.x);
   float margin=min(hem-64.,edge-13.);
   float turn=1.-smoothstep(-3.,3.,margin);
   float stitch=min(min(abs(hem-58.),abs(hem-52.)),abs(edge-9.));
   float px=max(.8,fwidth(margin));
   float seam=(1.-smoothstep(.35,1.4+px,stitch))*min(1.,1.6/px);
   vec2 fade=1.-smoothstep(vec2(.7),vec2(3.7),footprint);
   vec2 rib=sin(mm*vec2(1.91,2.08));
   float weave=dot(rib*fade,vec2(.036,.025));
   float wool=noiseAt(mm*vec2(.29,.025))-.5;
   float ridge=smoothstep(-1.,.86,fold);
   albedo*=.873+.163*ridge+weave+.126*wool-.084*turn-.242*seam;
   float soft=(1.-.23*turn)*(.64+.44*ridge);
   l.r*=.72+.32*ridge;
   // Diffuse backlight across the pleats, with extra attenuation where
   // the fabric doubles over. Keep direct shadows on the room surfaces.
   l.r+=soft*(.096+.063*abs(n.z));
   if(uBeam.z<-.06){
     vec2 pane=P.xy-(P.z+3.75)*uBeam.xy/uBeam.z;
     float through=smoothstep(.0,.053,min(min(pane.y-.082,2.45-pane.y),3.03-abs(pane.x+1.48)));
     l.g+=through*soft*(.10+.154*abs(dot(n,uBeam)));
   }
 }else albedo*=.794+.253*tex+.138*broad;
 if(m==3 && layer==4 && chart.x>25.5){
   vec2 q=vec2(chart.x-26.,chart.y);
   vec2 grid=vec2(5.*q.x,6.2*(q.y-.14));
   vec2 mm=q*vec2(1074.,1466.);
   float px=max(.2,length(fwidth(mm)));
   vec2 d=abs(fract(grid+.5)-.5)*vec2(214.8,236.45);
   float stitch=1.-smoothstep(.36,1.1+px,abs(min(d.x,d.y)-1.8));
   float fold=exp(-.008*pow(min(d.x,d.y),2.));
   float pattern=smoothstep(.137,.151,q.y);
   float edge=abs(mm.y-159.);
   float trim=1.-smoothstep(.21,.9+px,abs(edge-1.9));
   float grain=sin(4.8*mm.y)*.036+sin(4.8*mm.x)*.038;
   albedo*=1.-pattern*.083*fold-.19*min(1.,1.5/px)*(pattern*stitch+trim)
           +grain*(1.-smoothstep(.4,1.5,px))+.07*(tex-.5);
 }else if(m==3 && layer==4 && chart.x>23.5){
   // Two diagonal sets of yarn on the watch band, filtered in chart space.
   vec2 yarn=vec2((chart.x-24.)*161.,chart.y*31.);
   float fade=1.-smoothstep(.28,1.18,length(fwidth(yarn)));
   albedo*=.87+fade*(.16*sin(6.283*(yarn.x+yarn.y))+.14*cos(6.283*(yarn.x-yarn.y)));
 }else if(m==3 && layer==4 && chart.x>3.5){
   // Rib columns curve over the folded collar, including its return.
   float band=chart.y;
   float px=max(.27,fwidth(band)*49.);
   albedo*=ribs((chart.x-4.)*134.,band*48.,px);
   albedo*=.98-.29*seamAt((band-.748)*49.,1.36,px);
   albedo*=.7+.3*smoothstep(.11,.4,band);
   albedo+=vec3(.142,.186,.146)*seamAt((band-.624)*49.,1.18,px);
 }else if(m==3 && layer==4 && chart.x>1.5){
   // Filter the rib columns in screen space and follow the rolled hem
   // with a pair of rows of stitches. The threads stay on the moving wrist.
   float yarn=(chart.x-2.)*72.;
   float px=fwidth(yarn);
   float detail=1.-smoothstep(.18,.68,px);
   float ridge=cos(yarn*6.2831853);
   float band=min(abs(chart.y-.425),abs(chart.y-.721));
   float edge=max(.003,fwidth(chart.y));
   float seam=(1.-smoothstep(.008,.018+edge,band))*min(1.,.019/edge);
   albedo*=.946+detail*(.15*ridge-.067*ridge*ridge)+.101*noiseAt(chart*vec2(142.,71.));
   albedo*=1.-.39*seam;
   albedo+=.066*seam*detail*smoothstep(-.24,.39,ridge);
 }
 if(m==30){
   // The trouser chart runs around the leg then down the inseam.
   // Fade fine stitching and diagonal twill before they alias.
   vec2 mm=chart*vec2(467.,868.);
   float gap=(abs(fract(chart.x*2.)-.5)*.5)*467.;
   float px=max(.32,fwidth(mm.x));
   float welt=1.-smoothstep(1.6,3.7+px,gap);
   float thread=1.-smoothstep(.76,1.61+px,abs(gap-4.3));
   float grain=noiseAt(chart*vec2(143.,257.));
   float bias=dot(mm,vec2(.76,.63));
   float fade=1.-smoothstep(.41,1.12,fwidth(bias));
   float twill=.07*sin(bias*3.91)*fade;
   float knee=1.-smoothstep(.06,.41,abs(chart.y-.48));
   albedo*=.924+.121*grain+twill+.082*knee;
   albedo*=1.-.26*welt*min(1.,6./px);
   albedo+=vec3(.179,.129,.075)*thread*min(1.,1.8/px)*(.65+.35*step(.34,fract(mm.y*.18)));
 }
 if(m==29)albedo=jerseySleeve(chart,albedo);
 if(m==28)albedo=jersey(chart,albedo);
 albedo+=fuzz;
 if(m==13&&layer==4){
   // Moulded stipple on the foam. The pads are dynamic meshes and
   // receive sole contact like a floor under the same pair of shoes.
   vec2 st=chart*vec2(39.,61.);
   float cell=length(fract(st)-.5);
   float fade=1.-smoothstep(.48,1.65,dist);
   albedo*=.98-.089*fade*(1.-smoothstep(.12,.41,cell))+.034*tex;
 }else if(m==13){
 vec2 q=abs(uv+vec2(.012,1.814))/vec2(1.09,1.44);
 float b=max(q.x,q.y);
 float band=step(.81,b)*step(b,.891);
 float weave=abs(fract((q.y+.024*abs(fract(q.x*8.)-.5))*33.)-.5);
 albedo*=1.-band*(.238+weave*.35)-.36*step(.92,b)*step(b,.935)-.107*step(.41,weave);
 }
 spec=.008;
 }else if(m==6||m==7){spec=.59;albedo*=.94+.10*tex;}
 else if(m==9||m==16){spec=.235;if(m==9)albedo*=.944+.064*broad+.047*tex;}
 else if(m==31){
#ifdef DEFERRED
   spec=chart.x;
#else
   spec=.104;
   treat(albedo,n,spec);
#endif
 }

 else if(m==20||m==21||m==24){
   spec=m==21?.126:.04;
   l.r+=.0345;
   l.g=mix(l.g,.46*l.g+.36,sat(l.g*1.32)*.4);
   bool lid=m==20 && chart.x>=8. && chart.x<=11.;
   float mm=millimetresPerPixel();
   if(m!=24&&!lid)albedo*=.982+.032*fibreNoise(uv*564.,mm*.564);
   if(m==24||lid){
     // The cheek and eyelid share a millimetre chart. Recover the
     // chart for the lids after the hinge has moved. The rest of the
     // face carries its coordinates through jaw deformation.
     vec2 xy=lid?1000.*((P-uHead[3].xyz)*mat3(uHead)).xy:chart;
     vec2 a=vec2(abs(xy.x),xy.y);
     // A cheek may border hair, air or another UV chart in the same
     // pixel quad. Use projected millimetres throughout this material.
     float fine=fibreNoise(xy*2.41,2.41*mm)-.5;
     float mid=fibreNoise(xy*.391,.391*mm)-.5;
     float warm=fibreNoise(xy*.117,.117*mm)-.5;
     float detail=1.-smoothstep(.53,2.1,1.42*mm);
     vec2 p=(a-vec2(30.,.6))/vec2(21.8,13.7);
     float sockets=exp(-dot(p,p));
     p=(a-vec2(29.,-10.))/vec2(16.,4.3);
     float bag=exp(-dot(p,p));
     p=(a-vec2(45.,-23.))/vec2(19.,14.);
     float blush=exp(-dot(p,p));
     p=(a-vec2(11.5,-34.5))/vec2(5.81,4.36);
     float flare=exp(-dot(p,p));
     p=(a-vec2(0.,-40.4))/vec2(16.,5.26);
     float nose=exp(-dot(p,p));
     p=(a-vec2(25.6,-61.4))/vec2(4.,4.6);
     float corner=exp(-dot(p,p));
     p=(a-vec2(0.,-73.))/vec2(16.,4.15);
     float fold=exp(-dot(p,p));
     p=(a-vec2(24.-(a.y+54.)*.36,-50.))/vec2(3.,13.);
     float smile=exp(-dot(p,p));
     p=(a-vec2(11.,-59.))/vec2(14.,8.);
     float mouth=exp(-dot(p,p));
     float freckle=detail*smoothstep(.262,.491,fine+.273*mid)*blush;
     vec3 localN=n*mat3(uHead);
     // The forehead curves under a swept fringe, with diffuse light
     // reaching further below the tips near the temples.
     float hairLine=47.9+2.64*sin(.084*xy.x)+.7*sin(.393*xy.x)-.0023*a.x*a.x;
     float fringe=smoothstep(hairLine-13.,hairLine+8.,a.y)*smoothstep(.21,.8,-localN.z);
     // Contact where the pinna and temple meet.
     vec3 ear=((P-uHead[3].xyz)*mat3(uHead))*1000.;
     vec2 around=vec2(ear.z-3.84-.22*(ear.y+9.47),ear.y+9.47)/vec2(18.6,34.9);
     float root=(1.-smoothstep(.74,1.39,length(around)))*smoothstep(58.,72.,a.x);
     float side=smoothstep(43.,73.,a.x);
     float occlusion=.181*sockets+.063*bag+.22*flare+.239*nose+
             .22*corner+.125*fold+.096*smile+.115*mouth+.298*fringe+.205*root;
     // Broken capillaries and skin colour vary over much longer distances
     // than the pores. Keep both fields in the rotating head chart.
     vec2 q=xy+vec2(1.7*warm,1.4*mid);
     float pink=fibreNoise(q*.073+17.,.076*mm)-.47;
     float flux=fibreNoise(q*.247-11.,.26*mm)-.5;
     albedo*=vec3(1.001,.973,.993)*(1.-occlusion-.17*freckle+(.089*fine*detail+.053*mid+.033*warm)*(1.-.73*side));
     albedo+=vec3(.022,-.036,-.018)*(blush+.38*mouth+.55*flare+.45*sockets+pink+.78*flux);
     albedo+=vec3(.016,.025,.045)*bag;
     // Fine horizontal lines taper out before reaching the temples.
     float line=a.y+.0029*a.x*a.x+.78*sin(xy.x*.19)+.39*warm;
     float foldA=exp(-pow(abs(line-26.7)*1.69,2.));
     float foldB=exp(-pow(abs(line-33.4)*1.47,2.));
     albedo*=1.-(.037*foldA+.035*foldB)*detail*(1.-smoothstep(23.,47.,a.x));
     vec2 furrow=vec2(a.x-5.2-.11*(a.y-9.),a.y-11.)/vec2(1.3,6.);
     albedo*=1.-.052*exp(-dot(furrow,furrow));
     // Under the beard, low-frequency blue-grey persists even when the
     // individual hair shafts and their direction can no longer resolve.
     float jaw=1.-smoothstep(-71.+.49*a.x,-56.+.45*a.x,a.y+2.*warm);
     float cheeks=(1.-smoothstep(.0,11.,a.y+69.-.53*a.x))*(1.-smoothstep(57.,68.,a.x));
     float chin=1.-smoothstep(-85.,-64.,a.y);
     float moustache=exp(-pow(abs(a.y+52.+.011*a.x*a.x)*.169,2.))*(1.-smoothstep(18.,28.,a.x));
     float beard=sat(.82*chin+.72*cheeks+.32*jaw+.94*moustache);
     float stubble=beard*(1.-.94*mouth)*(.72+.29*warm+.282*mid);
     albedo*=mix(vec3(1.),vec3(.82,.872,.931),stubble);
     // A root and a short tapered shaft in each millimetre-scale cell.
     // Sub-pixel strands fade into the broader tint on a moving face.
     vec2 field=vec2(xy.x+.086*a.y*sign(xy.x),a.y-.16*a.x);
     vec2 cell=field*vec2(1.16,.91)+vec2(.31*warm+.22*mid,.23*warm-.18*mid);
     vec2 id=floor(cell);
     float r0=hash(id),r1=hash(id+37.5);
     vec2 local=fract(cell)-.5-.77*(vec2(r0,r1)-.5);
     float bend=sign(xy.x)*(.14+.54*r1);
     local.x+=local.y*(bend-.19);
     float px=clamp(1.61*mm,.09,1.84);
     float shadow=1.-smoothstep(.0,.409+px*.54,length(local));
     float distRoot=length(local*vec2(1.,.51+.32*r0));
     float follicle=1.-smoothstep(.027,.107+px*.42,distRoot);
     float hairs=follicle*(.133/(.14+px))*(.6+.74*r0)+.104*shadow;
     albedo*=1.-stubble*detail*(.049+.52*hairs)*(1.-.72*side);
     float tzone=1.-smoothstep(7.,26.,a.x);
     // Small bumps follow head axes. A camera pan cannot move the
     // pores and fine detail fades before the pattern aliases.
     vec2 slope=vec2(fibreNoise(xy*2.41+vec2(1.,0.),2.41*mm),
                     fibreNoise(xy*2.41+vec2(0.,1.),2.41*mm))-.5-fine;
     vec3 bump=mat3(uHead)*vec3(slope,0.);
     n=normalize(n+.098*(bump-n*dot(n,bump))*detail*(1.-.84*side));
     spec=(.027+.038*tzone+.014*blush)*(.94+fine*.41+.56*mid);
     float brows=browAt(xy);
     albedo=mix(albedo,vec3(.172,.103,.079),brows);
     float cavity=nostrilAt(a);
     albedo=mix(albedo,vec3(.246,.108,.081),cavity);
     spec=mix(spec,.009,max(brows,cavity));
     l*=.76+.24*smoothstep(-109.,-76.,a.y);
     if(lid){
       bool upper=chart.x<9.5;
       float u=chart.x-(upper?8.:10.);
       float t=upper?chart.y:1.-chart.y;
       float span=smoothstep(.01,.22,min(u,1.-u));
       float edge=1.-smoothstep(.0,.26,t);
       float crease=.56+.129*(u-.5)+.038*sin(6.*u);
       float line=exp(-pow(abs(t-crease)*16.,2.));
       float tint=1.-smoothstep(.11,.77,t);
       albedo*=vec3(1.,.99,.989)*(1.-span*((upper?.234:.126)*edge+(upper?.162:.036)*line));
       albedo+=tint*vec3(.046,.008,.008);
       spec+=.047*edge;
     }
   }else if(m==21&&chart.x>43.5){
     vec2 p=chart-vec2(44.,0.);
     float s=2.*p.x-1.;
     float edge=smoothstep(.58,1.,abs(s));
     float bed=smoothstep(.095,.19,p.y+.13*s*s);
     float rim=smoothstep(.88,.94,p.y);
     float fleck=noiseAt(p*vec2(68.,4.));
     albedo=mix(vec3(.941,.72,.632),vec3(.879,.582,.506),bed);
     albedo=mix(albedo,vec3(.985,.843,.731),rim);
     albedo*=1.02-.067*edge+.039*(fleck-.5);
     spec=.214;
   }else if(m==20&&chart.x>1.5){
     float region=floor(chart.x*.5);
     vec2 p=chart-vec2(2.*region,0.);
     float edge=smoothstep(0.,.22,p.y)*(1.-smoothstep(.77,1.,p.y));
     if(region==23.){
       // Millimetres along the watch arm and around its surface. Keep the
       // contact shadow and pore texture fixed as the hand rotates.
       float x=190.*p.y-60.;
       float theta=p.x*6.2831853,halfWidth=33.*cos(theta);
       float dorsal=smoothstep(.04,.93,sin(theta));
       vec2 uv=vec2(x,204.*p.x);
       float visible=1.-smoothstep(.52,1.6,length(fwidth(uv)));
       float pores=noiseAt(uv*2.43)-.5;
       float mottling=noiseAt(uv*.5+12.)-.49;
       float flush=noiseAt(uv*.071)-.5;
       float veins=halfWidth-10.3-3.7*sin(.094*x+.4);
       float vein=exp(-veins*veins*.15-((x-45.)*(x-45.))*.0014)*dorsal;
       float pressure=1.-smoothstep(11.6,15.6,abs(x));
       float glass=1.-smoothstep(21.,31.,length(vec2(x,halfWidth)));
       float nearCuff=1.-smoothstep(-40.,-26.,x);
       float contact=max(max(.318*pressure,.329*nearCuff),.28*dorsal*glass);
       float crease=x-32.+.004*halfWidth*halfWidth+.29*mottling;
       float fold=exp(-crease*crease*1.25)+.62*exp(-((crease-3.)*(crease-3.))*.913);
       albedo*=1.+visible*(.088*pores+.06*mottling)+.048*flush;
       albedo+=vec3(.047,.013,.008)*flush-vec3(.043,.018,.006)*vein;
       albedo*=1.-.12*fold*(1.-.78*dorsal)-contact;
       spec=.057*(1.+.62*pores*visible);
     }else if(region==20.||region==21.){
       // UVs follow the web and the phalanges. Keep freckles and the
       // transverse folds attached even as the joints open and close.
       bool finger=region==21.;
       vec2 uv=p*vec2(finger?53.:214.,finger?112.:131.);
       vec2 width=fwidth(uv);
       float fine=1.-smoothstep(.55,1.87,length(width));
       float detail=noiseAt(uv*2.89)-.5;
       float mid=noiseAt(uv*.46)-.5;
       float warm=noiseAt(uv*.1)-.5;
       vec3 bare=albedo;
       albedo=albedo*vec3(1.048,1.029,1.026)*(.99+mid*.052+detail*.093*fine);
       albedo+=warm*vec3(.044,.023,.017);
       float facing=max(0.,dot(normalize(vec3(-.35,.95,.27)),n));
       albedo*=.887+.138*facing;
       if(finger){
          float back=sin(6.283185*p.x);
          float ridge=smoothstep(.12,.89,back);
          float transverse=cos(6.283185*p.x);
          float knot=min(abs(p.y-.36),abs(p.y-.56));
          float roll=exp(-pow(16.*knot,2.));
          float offset=transverse*transverse*.013+mid*.006+.003*sin(12.*transverse);
          float line=p.y+offset-.006;
          float g=abs(mod(line-.26,.20)-.1);
          float fold=exp(-pow(187.*g,2.))+.57*exp(-pow(259.*abs(g-.016),2.));
          float shade=(.82+mid*.4)*roll*(.36+.64*ridge);
          float between=(1.-smoothstep(.04,.35,p.y))*(1.-ridge);
          float root=exp(-pow(abs(p.y-.123)*10.,2.))*ridge;
          float tip=smoothstep(.5,.91,p.y);
          albedo*=1.-.22*between-.054*(1.-ridge)-.126*fold*shade*fine;
          albedo*=vec3(1.+.057*root,1.-.076*shade-.03*tip,1.-.078*shade-.02*tip);
          albedo+=vec3(.04,.012,.004)*tip;
          float tight=exp(-pow(abs(knot-.023)*69.,2.));
          albedo+=(.028*tight*ridge-.018*fold)*fine*roll;
          spec=.054+.048*ridge;
       }else{
          float back=1.-smoothstep(.186,.275,abs(p.x-.231));
          float along=sin(6.283185*4.*p.x/.46154);
          float tendons=.016*along*smoothstep(.42,1.,p.y);
          float vein=abs(p.x-.187-.028*sin(6.5*p.y)-.002*sin(24.*p.y));
          float trace=.073*exp(-vein*155.)*smoothstep(.5,.62,p.y)*smoothstep(.0,.28,1.-p.y);
          albedo+=back*(tendons-vec3(1.,.2,.28)*trace);
          albedo*=.94+.075*back;
          spec=.083;
       }
       float seam=1.-smoothstep(0.,.18,finger?p.y:1.-p.y);
       albedo=mix(albedo,bare*vec3(1.03,1.015,1.01),seam);
       spec=mix(spec,.075,seam);
     }else if(region==2.||region==3.){
       float t=region==2.?1.-p.y:p.y;
       vec2 lip=vec2((p.x+.018*t*(2.*p.x-1.))*96.,t*4.);
       // Filter 96 furrows over a mouth roughly 50 mm wide.
       float ridge=fibreNoise(lip,1.92*mm);
       float feather=smoothstep(.56,1.,t);
       albedo=mix(albedo*vec3(.961,.928,.94)*(.992+.239*(ridge-.5)),vec3(.678,.421,.321),.96*feather);
       albedo*=.743+.256*smoothstep(.0,.37,t);
       albedo*=1.-.228*smoothstep(.59,.99,abs(p.x*2.-1.));
       spec=.034+.067*edge;
     }else if(region==10.||region==11.){
       // A single fine lash can occupy only a fraction of a pixel.
       float density=1./max(.001,mm);
       float strand=(region==10.?.213:.128)*(1.-.935*p.y);
       float coverage=smoothstep(.016,.648,density*strand);
       albedo=mix(vec3(.559,.328,.258),albedo,.05+.951*coverage);
       spec=.002;
     }else if(region==9.){
       float wet=sin(3.14159*p.x);
       albedo=mix(albedo,vec3(.948,.819,.748),wet*smoothstep(.27,.87,p.y)*.31);
       spec=.163*wet+.041;
     }else if(region==8.){
       // Match the folded auricle surface in head space.
       float phi=(p.y-.5)*3.13859, a=6.283185*p.x;
       vec2 q=cos(phi)*vec2(cos(a),sin(a));
       float cheek=smoothstep(-.8,.35,sin(phi));
       float shell=1.-smoothstep(.32,.96,length(q));
       vec2 canal=(q-vec2(-.235,-.069))*vec2(5.55,6.81);
       float pit=exp(-dot(canal,canal));
       float notch=exp(-pow(abs(length(q)-.65)*7.1,2.));
       float warm=cheek*(shell+.4*notch);
       vec2 bowl=(q-vec2(.017,.027))*vec2(2.19,2.31);
       float inner=exp(-dot(bowl,bowl));
       float fold=exp(-pow(abs(length(q)-.88)*9.,2.));
       float ridge=exp(-pow(abs(q.x-.347-.39*q.y+.87*q.y*q.y)*5.7,2.)-4.67*q.y*q.y);
       float rim=fold*smoothstep(.43,.86,q.y);
       albedo*=vec3(1.-.078*warm,1.-.236*warm,1.-.18*warm);
       albedo*=1.-cheek*(.648*pit+.184*notch+.189*inner-.154*ridge-.11*fold);
       albedo*=.953+.079*fibreNoise(vec2(43.,78.)*q,2.56*mm);
       albedo.r+=.063*rim;
       spec=.024+.024*cheek*(fold+ridge);
     }else if(region==6.){
       float neck=pow(max(0.,sin(3.14159*p.y)),.77);
       float sternum=pow(abs(2.*p.x-1.),.74);
       float fall=.938-.32*(1.-neck)-.27*smoothstep(.437,.812,p.y);
       float band=exp(-pow(abs(sternum-.13-.43*p.y)*13.,2.));
       fall+=.09*neck*band;
       albedo*=fall*(.974+.047*noiseAt(p*vec2(114.,68.)));
     }
   }
 }else if(m==23){
    // The eyelids have their own UVs. Projecting the offset of the globe
    // in millimetres avoids stretching the iris as the lid descends.
    vec2 gaze=(floor(C.rg*255.+.5)-128.)/16.;
    float side=C.b<.5?-1.:1.;
    vec2 q=(chart-vec2(.497,.559))*vec2(27.84,8.45);
    q.y=q.y*pow(max(.001,sin(3.141593*chart.x)),.73)+(chart.x-.5)*1.23;
    q-=gaze;
    float r=length(q);
    float aa=clamp(fwidth(r)*.65,.022,1.9);
    float pupil=.5*uPupil;
    // Parameterise the stroma between the moving pupillary margin and
    // the fixed limbus. Keep a continuous angular texture at the seam.
    vec2 orient=normalize(q+vec2(.0001));
    float zone=sat((r-pupil)/(5.72-pupil));
    float root=noiseAt(orient*9.6+vec2(zone,3.*zone));
    float fibre=noiseAt(orient*43.+zone*1.9+root*.5);
    float spoke=noiseAt(orient*81.+vec2(zone*5.2,root*1.6));
    float ridge=.297+.125*(root-.5)+.071*(fibre-.5);
    float collarette=1.-smoothstep(.0,.078+aa*.19,abs(zone-ridge));
    float periphery=1.-smoothstep(.687-aa*.14,.997+aa*.14,zone);
    float furrows=sin(zone*119.+5.5*root)*.037*zone;
    float micro=smoothstep(.024,.43,aa);
    vec3 iris=mix(vec3(.384,.211,.079),vec3(.263,.161,.085),smoothstep(.126,.653,zone));
    iris*=.54+.47*root+.43*fibre+(.57*(spoke-.5)+furrows)*(1.-micro);
    iris+=vec3(.132,.097,.035)*collarette*(.14+root);
    iris*=.95-.081*q.y;
    iris=mix(vec3(.105,.074,.062),iris,periphery);
    iris*=.48+.52*smoothstep(.0,.082,zone);
    iris=mix(vec3(.027,.021,.022),iris,smoothstep(pupil-aa,pupil+aa,r));
    vec3 white=mix(vec3(.748,.705,.682),vec3(.54,.337,.323),pow(abs(2.*chart.x-1.),1.48));
    vec2 cap=q*vec2(.31,1.7);
    float vein=abs(noiseAt(cap+.62*noiseAt(.44*cap))-.54);
    white.gb-=vec2(.072,.06)*smoothstep(6.3,12.5,r)*(1.-smoothstep(.0,.062,vein))*(1.-micro);
    albedo=mix(iris,white,smoothstep(5.63-aa,5.97+aa,r));
    albedo*=.989-.381*smoothstep(.384,.98,chart.y)-.163*abs(2.*chart.x-1.)-.086*(1.-smoothstep(.025,.179,chart.y));
    // The tear film bulges in front of the iris. Rotate its optical
    // axis towards the same target as the pupil. The wider sclera
    // follows the globe. Both axes are in the posed head frame.
    vec2 flip=vec2(side,1.);
    vec2 normal=flip*(q/7.82+gaze/11.8);
    vec2 outer=flip*(q+gaze)/11.8;
    normal=mix(normal,outer,smoothstep(5.71,8.86,r));
    cornea=mat3(uHead)*normalize(vec3(normal,-sqrt(max(.047,1.-dot(normal,normal)))));
    wetnessEye=(1.-smoothstep(4.86,7.39,r))*(1.-.79*smoothstep(.74,.98,chart.y));
    albedo+=vec3(.064,.081,.109)*smoothstep(.29,.92,chart.y)*(1.-smoothstep(5.2,7.4,r));
    float trough=smoothstep(.016,.057,chart.y)*(1.-smoothstep(.064,.121,chart.y));
    albedo+=vec3(.089,.086,.078)*trough*(.4+fibre);
    albedo+=.057*exp(-pow(abs(q.y+3.12)*2.1,2.));
    spec=.011;
    l.r+=.028;
 }else if(m==22){
    fibreSize=millimetresPerPixel();
    if(chart.x>1.5){
      vec2 p=vec2(fract(chart.x*.5)*2.,along);
      float width=chart.x>5.5?23.:chart.x>3.5?15.:2.;
      float band=p.x+.048*sin(p.y*5.31+.87*p.x);
      float line=fibreNoise(vec2(band*width,p.y*3.1),2.1*fibreSize);
      float tuft=fibreNoise(vec2(band*width*.295,p.y*1.54),.78*fibreSize);
      float fringe=1.-smoothstep(.163,.664,fibreSize);
      float thread=sin(band*8.1*width+4.8*p.y+2.6*line);
      albedo*=.67+.085*sin(p.y*3.1416)+.44*line+.18*thread*fringe+.19*tuft;
      albedo*=.856+.183*sin(3.14159*p.x);
      // Fade the smallest tapered tips into the temple they cover.
      vec3 q=((P-uHead[3].xyz)*mat3(uHead))*1000.;
      float temple=(1.-smoothstep(42.,59.,q.y))*(1.-smoothstep(-48.,-21.,q.z));
      float fan=sin(p.y*3.14159);
      float size=chart.x<3.5?.339*sqrt(.017+fan):4.32*(.036+fan);
      float cover=1.-smoothstep(.087,1.35,size/max(.071,fibreSize));
      float taper=1.-smoothstep(.0,.146,p.y);
      float fade=temple*(.53*taper+.41*cover);
      albedo=mix(albedo,vec3(.649,.405,.295),fade);
      spec=.016+.028*line;
    } else {
      float u=(chart.x-.5)*6.2831853,row=along;
      float h=u-.067*row+.024*sin(6.*u+4.*row);
      float tuft=sin(h*23.+.6*sin(u*7.+3.*row))+.4*sin(h*42.+row);
      float density=fibreNoise(vec2(h*71.,row*4.),.93*fibreSize);
      float silk=fibreNoise(vec2(h*156.,row*6.+tuft*.15),1.92*fibreSize);
      float fall=1.-smoothstep(.27,.96,fibreSize);
      float shortCut=smoothstep(.9,1.39,abs(u));
      float fray=.032*(silk-.61)+.025*(density-.67);
      float fade=smoothstep(-.013,.077+shortCut*.116,row+fray);
      float stubble=fibreNoise(vec2(h*263.,row*173.),2.9*fibreSize);
      albedo*=.661+.351*density+.314*silk+.114*tuft;
      albedo*=1.+.125*fall*sin(h*635.+tuft+11.*row);
      vec3 roots=vec3(.708,.448,.314)*(.818+.371*stubble);
      albedo=mix(roots,albedo,mix(mix(.19,.015,shortCut),1.,fade));
      spec=.027+.026*fade*(.76*density+.49*silk);
      l.r+=.018;
    }
 }else if(m==14){
   if(layer==0 && roomLight.z>.5){
     // Branching veins curve from the midrib toward the distal tip.
     vec2 q=roomLight.xy;
     float a=abs(2.*q.x-1.);
     float dy=q.y-.19*a+.078*a*a+.016*step(.5,q.x);
     float w=max(.006,fwidth(a));
     float rib=(1.-smoothstep(.006,.033+w,a))*min(1.,.06/w);
     float phase=11.*dy;
     float pw=max(.025,fwidth(phase));
     float vein=(1.-smoothstep(.016,.057+pw,abs(fract(phase)-.5)))*min(1.,.084/pw);
     float edge=smoothstep(.85,1.,a);
     float mottled=noiseAt(vec2(a*9.,dy*37.))-.5;
     albedo*=.895+.177*q.y+.14*mottled+.086*edge;
     albedo+=vec3(.116,.112,.045)*(rib+.51*vein*(1.-a));
     l.r+=.086*(1.-.32*rib);
     spec=.048+.073*(1.-a);
   }else albedo*=.836+tex*.231+broad*.144;
   if(layer==3){
     float rib=abs(chart.x-.5);
     float minor=rib-.46*chart.y+.039*chart.y*chart.y;
     float vein=(1.-smoothstep(.0,.064,rib))+.63*(1.-smoothstep(.0,.131,abs(fract(7.*minor)-.5)));
     albedo*=.706+.286*chart.y+.063*vein+.217*max(.0,1.-rib*2.);
   }
 }
 else {albedo*=.969+.031*tex+.028*broad;}
#endif
 // Project the clipped roots in millimetres around the head. A
 // shared field survives both the live and full resolution tessellations.
 if(nape>.001){
   float a=atan(backPoint.x,max(.7,backPoint.z));
   float r=abs(a), y=backPoint.y;
   float rise=25.*smoothstep(.31,.94,r)+72.*smoothstep(.83,1.59,r);
   float x=a*74.;
   float line=-78.2+rise-2.8*sin(.117*x)*sin(.051*x-.5)+.77*sin(.691*x+.32);
   float reach=y-line;
   float flow=x+.058*y+1.21*sin(.075*x-.044*y)+.345*sin(.226*x+.051*y);
   float mm=millimetresPerPixel();
   float tuft=fibreNoise(vec2(flow*.21,y*.036),.29*mm)-.5;
   float shaft=fibreNoise(vec2(flow*1.73,y*.119),1.85*mm)-.5;
#ifdef QUICK
   float tip=shaft;
   float pore=tuft;
#else
   float tip=fibreNoise(vec2(flow*3.84,y*.631),3.97*mm)-.5;
   float pore=fibreNoise(vec2(x,y)*1.84,1.91*mm)-.5;
#endif
   float fray=reach+tuft*7.9+shaft*7.61+tip*5.19;
   float tone=smoothstep(-3.4,49.,fray);
   float point=smoothstep(-6.,2.,fray)*(1.-smoothstep(13.,46.,reach));
   float roots=sat(tone+point*(.091+.18*tuft+.227*shaft+.317*tip));
   vec3 skin=vec3(.589,.382,.274)*(.977+.122*pore+.047*tuft);
   skin*=1.-.092*exp(-.0042*(y+68.)*(y+68.));
   vec3 clip=vec3(.226,.161,.123)*(.978+.44*shaft+.316*tuft+.231*tip);
   albedo=mix(albedo,mix(skin,clip,roots),nape);
   l=mix(l,napeLight,nape);
   spec=mix(spec,.025+.013*roots,nape);
 }
 vec3 reflection=reflect(-v,n);
 vec3 day=vec3(.959,1.,1.088)*uLight.x;
 if(uWeather>.5){
   day*=uWeather>2.5?vec3(.936,1.,1.1):uWeather>1.5?vec3(.503,.642,.78):vec3(.782,.852,.905);
 }
 if(layer==3){
   // A covered walkway stays drier by the wall. Snow can collect on
   // exposed rims and leaves while the recesses retain their colour.
   float outward=max(-P.z-3.83,abs(P.x-.12)-3.67);
#ifdef DEFERRED
   vec3 coating=roomLight;
#else
   vec3 coating=terraceField(m,P);
#endif
   float flakes=coating.x,blot=coating.y;
   float blend=clamp((outward+.26*(blot-.52)+.086*(flakes-.5))/1.53,0.,1.);
   float exposed=smoothstep(.16,.96,blend);
   float up=smoothstep(.21,.91,n.y);
   float top=up*(.32+.68*exposed);
   if(m==5){
     // Continuous porcelain grid on both sides of the centreline.
     vec2 tile=(P.xz-vec2(.12,-3.83))/vec2(.382,.37);
     float joint=coating.z;
     albedo=C*(.966+.052*hash(floor(tile))+.061*(flakes-.51)-.19*joint);
     spec=.088;
   }
   if(uWeather>2.5){
     float pack=top*smoothstep(.04,.59,blend+.34*(blot-.61));
     if(m==14){
       // Shadows under the flower heads, only the upper rosette catches a cap.
       pack*=smoothstep(.54,.88,P.y+.16*(blot-.56)+.124*(flakes-.48))*
              smoothstep(.12,.96,n.y-.416*abs(chart.x-.5));
       pack*=.92;
     }
     if(m==5){
       // The windward edge is broken up at three spatial scales.
       // A few grains of slush on the tile side soften the boundary.
       float crystal=fibreNoise(P.xz*273.31,.27331*millimetresPerPixel());
       float drift=blend+.44*(blot-.53)+.28*(flakes-.48)+.26*(crystal-.5);
       float flurry=smoothstep(.27,.88,drift)*smoothstep(.56,.91,crystal);
       pack=.95*smoothstep(.479,.673,drift)+.142*flurry;
       pack=clamp(pack,0.,.988)*up;
       albedo*=1.-.17*smoothstep(.31,.61,blend);
     }
     float glint=.788+.087*blot+.075*flakes+.076*(tex-.32);
     albedo=mix(albedo,vec3(.849,.926,.993)*glint,pack);
     l.r+=.103*pack;
   }else if(uWeather>1.5){
     albedo*=1.-(.129+.163*up)*(.33+.67*exposed);
     spec+=.24*top;
   }
 }
 vec3 lamp=vec3(1.,.696,.426)*uLight.z;
 vec3 sun=mix(vec3(1.,.497,.229),vec3(1.,.89,.704),smoothstep(.046,.626,uBeam.y))*uLight.y;
 float gain=m==14?1.34:1.;
 vec3 irradiance=vec3(.012,.016,.025)+gain*(1.91*l.r*day+2.09*l.g*sun+1.33*l.b*lamp);
 if(P.y<.091&&(layer!=4||m==13)){
 vec2 d=uFeet-P.xz;
 if(dot(d,d)<1.44){
 float contact=max(footShadow(0),footShadow(4));
 float ao=.45*exp(-6.6*dot(d,d));
 irradiance*=max(.083,(1.-ao)*(1.-contact));
 }
 }
 if(layer==6){
    // Fridge LEDs at the front edge light the shelves from above.
    vec3 key=normalize(vec3(.36,.73,-.58));
    float glow=.206+.627*max(dot(n,key),0.)+.171*abs(n.x);
    float cabinet=smoothstep(2.944,3.082,P.z);
    float open=smoothstep(.018,.28,uPantry);
    // Shelf contact and bounce light. Project vertically onto the four
    // tray heights and soften towards the edges of their footprints.
    float level=clamp(floor((P.y-.806+.04)/.288),0.,3.);
    float h=P.y-.806-level*.288;
    float width=level<.5?.742/3.:.742/4.;
    float x=(P.x+1.073)/width+(level<.5?.5:0.);
    float dx=(fract(x)-.5)*width;
    vec2 d=vec2(dx,P.z-3.154);
    float radius=level<.5?.089:level>2.5?.055:.066;
    float occlusion=exp(-1.1*dot(d,d)/(radius*radius)-58.*abs(h));
    float falloff=1.-.52*smoothstep(3.128,3.54,P.z);
    float led=exp(-21.*abs(abs(P.x+1.073)-.379)-12.*abs(P.z-3.079));
    float rim=pow(1.-max(0.,dot(n,v)),3.);
    float bounce=.74+.31*smoothstep(0.,.083,h)-.21*smoothstep(.203,.251,h);
    float shade=1.-.136*smoothstep(.275,.381,abs(P.x+1.073));
    float spot=pow(max(dot(reflection,key),0.),23.);
    vec3 outside=(.58*day+.71*lamp+.017)*(.42+.82*glow);
    float diffuse=(glow*falloff*shade*bounce+.32*led+.09*rim+spot*(spec+.08))*(1.-.88*occlusion);
    irradiance=mix(outside,vec3(.86,.957,1.01)*diffuse*1.45*open,cabinet);
#ifndef QUICK
    irradiance*=contactAO;
    if(m==0 && cabinet>.995)albedo*=.959+.09*tex;
#endif
 }
 vec3 lin=albedo*albedo*irradiance;
 if(m==8){
   lin=albedo*albedo*(1.2+5.8*lamp);
   if(P.x>2.19&&P.x<2.51&&P.z< -3.24&&P.y<.9){
     vec3 radius=vec3(P.x-2.351,0.,P.z+3.401);
     float seam=abs(dot(normalize(radius),n));
     float z=(P.y-.764)*9.;
     lin*=(.455+.66*seam)*(.64+.68*exp(-1.3*z*z))*(.88+.18*tex);
   }
 }
 // Chili oil changes both reflected colour and the strength of the
 // window reflection. A low-frequency mask breaks up the oily film.
 bool stock=m==17&&albedo.r>albedo.b+.18;
 if(stock){
   float oil=smoothstep(.29,.84,broad);
   lin*=vec3(1.23,1.18,.61)*(.84+.43*oil);
   lin+=vec3(.103,.014,.001)*(.51+oil)*(.35+l.r+.28*lamp.r);
 }
 if(m==10||m==17)spec=stock?.119:.86;
#ifdef QUICK
 lin+=spec*irradiance*.054;
 if(m==10)lin=mix(lin,vec3(.135),.58);
#else
 float fresnel=pow(1.-sat(dot(n,v)),4.);
 vec3 toWindow=(P+reflection*((-3.75-P.z)/min(-.0001,reflection.z)));
 float through=smoothstep(.0,.44,min(1.55-toWindow.x,toWindow.x+4.51))*smoothstep(0.,.47,min(2.45-toWindow.y,toWindow.y))*step(.001,-reflection.z);
 float gleam=pow(max(0.,dot(reflection,uBeam)),44.);
 vec3 env=mix(irradiance*.16,day*1.4,through);
 if(m>=20 && m<=24)env=mix(irradiance*.17,day*.64,smoothstep(-.94,-.19,-dot(reflection,normalize(vec3(.35,.55,-1.)))));
 lin+=spec*((.16+.56*fresnel)*env+1.18*gleam*l.g*sun);
 if(m==10){lin=mix(lin,env*.94,.69);}
#endif
#ifdef QUICK
 if(m==31 && uMacro) {
   float fresnel=pow(1.-sat(dot(n,v)),4.);
#else
 if(m==31) {
#endif
   vec3 beam=normalize(vec3(-1.48,2.31,-3.79)-P);
   vec3 direction=normalize(vec3(.37,.79,-.38));
   float facing=.57*sat(dot(n,beam)+.135)+.43*sat(dot(n,direction)+.11);
   float windowHighlight=pow(sat(dot(reflection,beam)),18.);
   float softbox=pow(sat(dot(reflection,direction)),25.);
   lin*=.755+.421*facing;
   lin+=spec*(windowHighlight*.49+softbox*.41+.069*fresnel)*irradiance;
 }
#ifndef QUICK
 bool chrome=m==25;
 bool filmWater=m==26;
 bool porcelain=m==16;
 bool metal=m==7||m==6;
 float wetness=1.-smoothstep(.103,.226,length(P-vec3(4.643,1.093,2.952)));
 float rinsed=uRinse*(1.-smoothstep(.215,.385,length(P-vec3(-4.44,1.095,.364))));
 wetness=max(wetness,rinsed);
 bool glaze=(m==20||m==21)&&wetness>.001;
 // The metal, water and glazed ceramics use the same room as the
 // mirror, progressively blurred by their micro-surface roughness.
 if(uSpan>.0&&(chrome||metal||porcelain||m==17||filmWater||m==27||glaze)){
    float rough=chrome?.61:filmWater?.52:metal?2.24:porcelain?1.63:glaze?2.46:1.31;
    vec3 reflected=glossyRoom(reflection,rough,day,sun,lamp);
    if(chrome){
       if((P.x>4.6&&P.z>2.72)||rinsed>.0)reflected=handReflection(reflection,reflected,irradiance);
       lin=.052*irradiance+reflected*(.812+.156*fresnel);
    }else if(filmWater){
       float ripple=smoothstep(.944,.972,P.y);
       float streak=pow(1.-abs(dot(n,normalize(vec3(.89,.034,.46)))),12.);
       vec3 pool=vec3(.96,.971,.951)*(.326*day+.35*lamp+.016);
       vec3 water=vec3(.519,.797,.906)*(.51*day+.47*lamp+.018)*(.65+.55*streak);
       lin=mix(pool,water,ripple)+reflected*(.212+.611*fresnel)+streak*.121*(day+lamp);
    }else if(m==27){
       lin+=vec3(.234,.29,.34)*(day+lamp)+reflected*(.047+.711*fresnel);
    }else{
       float coat=stock?.038:metal?.23:glaze?.042:porcelain?.073:.143;
       // The same incident light grazes the wet fingertips and the
       // glazed well. Keep the effect local to the active sink.
       if(porcelain||glaze)coat+=rinsed*(glaze?-.004:.037);
       vec3 tint=metal?mix(vec3(.2),albedo,.79):vec3(1.);
       float gloss=glaze?wetness*(coat+.165*fresnel):coat+(.49-coat)*fresnel;
       lin=lin*(1.-gloss)+reflected*tint*gloss;
    }
 }
#else
 if(m==25)lin+=.11*(day+lamp)*(.15+.85*abs(n.x));
 if(m==26||m==27)lin+=vec3(.202,.274,.3)*(day+lamp);
#endif
 // Restore directional contrast in the soft field for the moving
 // figure. Aim at the appropriate aperture and local luminaire.
 // The baked field still determines visibility, colour and strength.
 if(layer==4 && (m==3 || (m>=20&&m<=24)||m==28 || m==29 || m==30)){
#ifdef QUICK
   // Keep a broad directional term in motion. The full pass considers
   // the individual lamp and aperture and resolves the grazing fibres.
   vec3 key=normalize(vec3(P.x>1.9 ? 3.53 : -1.48,2.31,-3.79)-P);
   float sky=l.r*uLight.x/(.0001+l.r*uLight.x+1.39*l.b*uLight.z);
   float light=mix(.65+.53*sat(n.y+.14),.532+.78*sat(dot(n,key)+.19),sky);
   lin*=light;
   if(m==22){
     vec3 t=normalize(C*2.-1.+vec3(0.,.00001,0.));
     float h=dot(t,normalize(v+key))-.072;
     float spec=exp(-19.*h*h);
     lin+=(1.-nape)*(spec*(.029+.068*sat(dot(n,key)))*day*l.r+.013*lamp*l.b);
   }else if(m==24){
     float spec=pow(sat(dot(n,normalize(v+key))),38.);
     lin+=(1.-nape)*.101*spec*day*l.r;
     if(sweat.x>.0){
       // At hand distance keep the same droplet centres in motion.
       // On a distant head only the integrated film is resolvable.
       if(millimetresPerPixel()<1.94){
         vec3 fixture=normalize(vec3(.02,2.67,-1.28)-P);
         lin=sweatLight(lin,n,v,key,fixture,day*l.r,lamp*l.b,sun*l.g);
       }else{
         float wet=browPatch(vec2(abs(chart.x),chart.y),-(n*mat3(uHead)).z)*sqrt(sweat.x);
         lin=lin*(1.-.091*wet)+wet*(.392*spec*day*l.r+.027*(day*l.r+lamp*l.b));
       }
     }
   }
#else
   bool lash=m==20&&chart.x>=20.&&chart.x<=23.;
   bool skin=m==20 || m==21 || m==24;
   bool textile=m==3 || m==28 || m==29 || m==30;
   bool east=P.x>1.9;
   bool bath=east&&P.z>.81;
   bool sink=P.x< -3.12&&P.z>-.6&&P.z<1.6;
   vec3 aperture=east?(bath?vec3(1.8,1.8,1.8):vec3(3.53,2.17,-3.791)):
                 sink?vec3(-4.84,1.83,.51):vec3(-1.48,2.31,-3.791);
   vec3 spot=east?(bath?vec3(4.18,2.67,2.34):vec3(3.,2.67,.09)):
             P.x< -1.37?(P.z<-.37?vec3(-2.51,1.64,-1.36):vec3(-3.74,2.67,1.15)):
             P.z>0.?vec3(-.46,2.67,1.45):vec3(.02,2.67,-1.28);
   vec3 source=normalize(aperture-P),fixture=normalize(spot-P);
   float front=dot(n,source),top=dot(n,fixture);
   float tint=clamp(.52*front+.48,0.,1.);
   float rim=pow(1.-sat(dot(n,v)),2.75);
   // A broad key and warm fill wrap around the face and knuckles.
   float fill=mix(skin?.32:.15,.25,nape);
   float key=sat((front+fill)/(1.+fill));
   float back=sat((top+fill)/(1.+fill));
   float direct=1.35*l.r*uLight.x;
   float local=1.88*l.b*uLight.z;
   float sky=direct/(.0001+direct+local);
   float contrast=mix(.61+.64*back,.51+.93*key,sky);
   lin*=contrast;
   vec3 diffuseNape=lin;
   if(textile){
     // Soft cloth sheen on fibres nearly parallel to the eye.
     float edge=.1+1.77*rim;
     lin+=edge*(.006+.038*key)*day*l.r+edge*(.008+.036*back)*lamp*l.b;
   }else{
     vec3 halfDay=normalize(v+source);
     vec3 halfLamp=normalize(v+fixture);
     float glint=pow(max(0.,dot(halfDay,n)),m==22?19.:38.);
     float bulb=pow(max(0.,dot(halfLamp,n)),25.);
     vec3 reflected=day*glint*l.r+lamp*bulb*l.b;
     if(lash){
        // The subpixel lash has very little clear-coat reflection.
        lin=mix(lin,albedo*albedo*irradiance*.65,.66);
     }else if(skin){
        float thin=1.-abs(front);
        lin+=vec3(1.,.41,.25)*thin*(.033+.067*rim)*(l.r*day+l.b*lamp);
        float lobes=m==24?.58+spec*14.:.86;
        lin+=reflected*vec3(.11,.106,.101)*lobes;
        if(m==24){
          vec3 skinFilm=day*l.r*pow(sat(dot(n,halfDay)),134.)+lamp*l.b*pow(sat(dot(n,halfLamp)),126.);
          lin+=vec3(1.,.944,.887)*skinFilm*spec*1.681;
          if(sweat.x>.0)lin=sweatLight(lin,n,v,source,fixture,day*l.r,lamp*l.b,sun*l.g);
        }
        if(rinsed>.001) {
          float droplet=noiseAt(chart*vec2(86.,158.));
          vec3 shine=pow(max(.0,dot(halfDay,n)),91.)*l.r*day+
                      pow(max(.0,dot(halfLamp,n)),86.)*l.b*lamp;
          lin+=vec3(.30,.30,.28)*shine*rinsed*(.24+.86*droplet);
        }
     }else if(m==23){
        // The broad reflection comes from the room's HDR probes. The
        // narrower maxima follow the window and the local luminaire.
        vec3 ray=reflect(-v,cornea);
        float mm=millimetresPerPixel();
        float blur=1.+.81*mm*mm;
        float lod=clamp(log2(1.+mm*5.68),.17,4.);
        vec3 light=uSpan>.0?glossyRoom(ray,lod,day,sun,lamp):.11*irradiance;
        float clear=.021+.063*pow(1.-sat(dot(cornea,v)),3.);
        // The large living-room opening spans four panes. Resolve
        // the brighter top of its outer bays on the wet surface.
        float pane=pow(sat(dot(source,ray)),96./blur);
        if(!east&&!sink){
          vec3 left=normalize(vec3(-3.753,2.32,-3.791)-P);
          vec3 right=normalize(vec3(.793,2.32,-3.791)-P);
          pane=.21*pane+pow(sat(dot(left,ray)),104./blur)+.58*pow(sat(dot(right,ray)),147./blur);
        }
        float bulb=pow(sat(dot(fixture,ray)),162./blur);
        float sky=smoothstep(.0,.078,l.r)*pane;
        lin+=wetnessEye*(light*clear+(1.18*lamp*bulb+1.09*day*sky)/blur);
     }else if(m==22){
        // The tangent is interpolated along each individual lock.
        vec3 raw=C*2.-1.;
        vec3 strand=raw*inversesqrt(max(1.e-8,dot(raw,raw)));
        vec2 angles=vec2(dot(strand,halfDay),dot(strand,halfLamp));
        // An off-axis primary lobe follows the cuticle. The wider
        // secondary lobe is tinted by transmitted light in the fibre.
        vec2 primary=angles-.079;
        vec2 secondary=angles+.157;
        vec2 bands=exp(-44.*primary*primary);
        vec2 broad=exp(-13.*secondary*secondary);
        vec3 copper=vec3(.072,.043,.027);
        vec3 gloss=day*key*l.r*(.106*bands.x+copper*broad.x)
                  +lamp*back*l.b*(.119*bands.y+copper*broad.y);
        float fibre=.33+1.17*fibreNoise(vec2(chart.x,along)*vec2(chart.x<1.5?517.:22.,7.),1.69*fibreSize);
        float edge=chart.x>1.5?1.:smoothstep(.0,.182,along);
        gloss=mix(gloss,.037*reflected,smoothstep(.9,3.2,fibreSize));
        lin+=fibre*edge*(gloss*(.4+.71*sat(dot(n,v)))+
            reflected*vec3(.024,.018,.012)+rim*(.026+.079*tint)*(day*l.r+lamp*l.b));
     }else{
        lin+=reflected*.047;
     }
   }
   // The same short follicles may land on the cap or the neck.
   if(nape>.001){
     vec3 wrapped=vec3(1.,.48,.275)*(.023+.047*rim)*(l.r*day+l.b*lamp);
     lin=mix(lin,diffuseNape+wrapped,nape);
   }
#endif
 }
 if(uUse.w>0.)lin+=vec3(.3,.147,.046)*uUse.w*exp(-3.82*dot(P-uUse.xyz,P-uUse.xyz));
 // Shoulder on sunlit whites, gentle toe in the darkest creases.
 vec3 c=max(vec3(0.),lin)*vec3(1.03,1.,.965);
 c=(c*(1.81*c+.21))/(c*(1.58*c+.78)+.158);
 c=pow(c,vec3(.506));
 c=mix(c,vec3(.837,.891,.943),min(.15,dist*.0033)*uLight.x);
 if(layer==4 && (uFabric[3].w>.0||uClothScale>.0) && (m==28||m==29||(m==3&&chart.x>3.5&&chart.x<23.5)))
   c=showWater(c,m,chart,abs(dot(v,n)));
 if(layer==4 && uShirtSelection>0 && (m==28||m==29||m==3)){
   int panel=shirtPanel(m,chart);
   if(panel>=0){
     if(panel==uShirtSelection-1){
       float thread=sin(423.7*chart.x-194.8*chart.y);
       c+=vec3(.19,.16,.071)*(.823+.177*thread);
     }else c*=.733;
   }
 }
 if(uSteam.x>.0)c=mix(c,vec3(.913,.928,.951)*(.58+.38*max(uLight.x,uLight.z)),plume(-v,dist));
 colour=vec4(c*film()+(hash(gl_FragCoord.xy)-.5)*.004,1.);
}
`;
  const focus = `#version 300 es
precision highp float;
uniform highp sampler2D uScene;
uniform highp sampler2D uDepth;
uniform vec2 uLens; // inverse focus distance (m^-1), pupil radius (m) times focal length (px)
// Software sees world positions at native resolution. The forward
// path reuses the packed depth of the contact pass after MSAA.
uniform bool uWorld,uMoving;
uniform vec4 uViewDepth;
out vec4 result;
// Camera space depth is packed as two linear bytes. Sampling both
// together is continuous, including on a carry to the high byte.
float distanceAt(vec2 uv) {
  vec4 pixel=textureLod(uDepth,clamp(uv,vec2(0.),vec2(.999999)),0.);
  if(uWorld) return pixel.w>=1.?16.:max(.01,dot(uViewDepth,vec4(pixel.xyz,1.)));
  return max(.01,dot(pixel.ba,vec2(256.,1.)*(255./4096.)));
}
float luma(vec3 c){return dot(c,vec3(.26,.61,.13));}
vec3 at(vec2 uv){
  vec2 d=.5/vec2(textureSize(uScene,0));
  return textureLod(uScene,clamp(uv,d,1.-d),0.).rgb;
}
vec3 soften(vec3 c,vec2 uv,vec2 px){
  if(!uWorld) return c;
  vec3 a=at(uv+px*vec2(-.65,.65));
  vec3 b=at(uv+px*.65);
  vec3 d=at(uv-px*.65);
  vec3 e=at(uv+px*vec2(.65,-.65));
  vec4 lum=vec4(luma(a),luma(b),luma(d),luma(e));
  vec2 dir=vec2(lum.z+lum.w-lum.x-lum.y,lum.y+lum.w-lum.x-lum.z);
  // A hair tip or lash may have high contrast but zero net gradient.
  // Estimate coverage from the diagonal footprint before sharpening
  // the longer contour. Leave low-contrast skin and cloth alone.
  vec3 mean=.25*(a+b+d+e);
  float feature=smoothstep(.041,.164,abs(luma(c)-luma(mean)));
  c=mix(c,mean,.66*feature);
  float edge=smoothstep(.071,.251,length(dir));
  if(edge<.001)return c;
  dir=dir*px/max(abs(dir.x),abs(dir.y));
  vec3 nearPair=(at(uv+dir*.47)+at(uv-dir*.47))*.5;
  vec3 pair=(at(uv+dir*1.18)+at(uv-dir*1.18))*.5;
  float agreement=1.-smoothstep(.029,.13,abs(luma(pair)-luma(nearPair)));
  return mix(c,mix(mix(nearPair,pair,.38*agreement),mean,.236+.41*feature),(.88-.5*feature)*edge);
}
void main(){
  vec2 px=1./vec2(textureSize(uScene,0));
  vec2 uv=gl_FragCoord.xy*px;
  float z=distanceAt(uv);
  float k=min(23.,abs(1./z-uLens.x)*uLens.y);
  vec3 core=at(uv);
  // Past the blend interval only the disk contributes.
  vec3 sharp=k<2.21?soften(core,uv,px):core;
  if(k<.93){result=vec4(sharp,1.);return;}
  // A fixed disk in lens space. Reject any sharper foreground sample
  // whose footprint does not actually reach this pixel. Sum radiance.
  vec3 sum=core*core;
  float w=1.;
  vec2 dir=vec2(.1887,.982);
  // Use fewer taps on the smaller moving target. Keep the same
  // physical pupil, focal plane and sharp foreground in both passes.
  int taps=uMoving?(uWorld?7:12):28;
  for(int i=0;i<taps;i++){
    float r=sqrt((float(i)+.68)/float(taps))*k;
    vec2 p=uv+dir*px*r;
    float depth=distanceAt(p);
    float support=abs(1./depth-uLens.x)*uLens.y;
    float weight=smoothstep(r-1.21,r+.39,support);
    vec3 c=at(p);
    sum+=weight*c*c;
    w+=weight;
    dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
  }
  result=vec4(mix(sharp,sqrt(sum/w),smoothstep(.93,2.21,k)),1.);
}`;
  // Small leafy twigs share the otherwise unused channels of the existing
  // noise texture. Coverage, value and chlorophyll are premultiplied before
  // downsampling, so a distant branch never picks up the transparent border.
  function grainMap() {
    const N = 256,
      tex = new Uint8Array(N * N * 4);
    const noise = S.HomeMesh.create(66821).random;
    for (let i = 0; i < tex.length; i += 4) tex[i] = Math.floor(noise() * 256);
    const R = S.HomeMesh.create(247086).random;
    const t = 256,
      field = new Uint8Array(t * t * 2);
    function stroke(x, y, a, b, half, bend, shade, leaf) {
      const dx = a - x,
        dy = b - y,
        length = Math.hypot(dx, dy),
        pad = half + Math.abs(bend) + 1;
      const x0 = Math.max(2, Math.floor(Math.min(x, a) - pad)),
        x1 = Math.min(t - 3, Math.ceil(Math.max(x, a) + pad)),
        y0 = Math.max(2, Math.floor(Math.min(y, b) - pad)),
        y1 = Math.min(t - 3, Math.ceil(Math.max(y, b) + pad));
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const u = ((i - x) * dx + (j - y) * dy) / (length * length);
          if (u < 0 || u > 1) continue;
          const arc = 4 * u * (1 - u);
          const v = ((j - y) * dx - (i - x) * dy) / length - bend * arc;
          const span = leaf ? half * arc * (1.35 - 0.7 * u) : half * (1 - 0.33 * u);
          if (Math.abs(v) > span) continue;
          const k = 2 * (j * t + i);
          const tone = leaf
            ? shade + 19 * (u - 0.5) + (v < 0 ? 12 : -11) + (Math.abs(v) < 0.58 ? 27 : 0)
            : shade;
          field[k] = Math.max(1, Math.min(255, tone));
          field[k + 1] = leaf;
        }
    }
    function sprig(x, y, theta, length, rank, tone) {
      const a = x + length * Math.sin(theta),
        b = y + length * Math.cos(theta);
      stroke(x, y, a, b, 0.72 + 0.518 * rank, 0.3, 72 + 10 * rank, 0);
      if (rank > 0) {
        const count = rank === 3 ? 5 : rank === 2 ? 3 : 2;
        for (let j = 0; j < count; j++) {
          const f = (j + 0.69 + 0.27 * R()) / count;
          const ang = theta + (j === count - 1 ? 0.3 - R() * 0.6 : (j % 2 ? -1 : 1) * (0.5 + 0.726 * R()));
          sprig(
            x + (a - x) * f,
            y + (b - y) * f,
            ang,
            length * (0.55 + 0.102 * R()),
            rank - 1,
            tone + 28 * (R() - 0.41),
          );
        }
      } else {
        const n = 3 + Math.floor(R() * 3);
        for (let k = 0; k < n; k++) {
          const p = (k + 0.61) / n,
            alpha = theta + (k % 2 ? 1 : -1) * (0.45 + 1.08 * R());
          const u = x + p * (a - x),
            v = y + p * (b - y),
            l = 9 + 14 * R();
          stroke(
            u,
            v,
            u + l * Math.sin(alpha),
            v + l * Math.cos(alpha),
            l * (0.14 + 0.175 * R()),
            (R() - 0.5) * 7.4,
            tone + 78 * (R() - 0.52),
            94 + R() * 158,
          );
        }
      }
    }
    for (let tile = 0; tile < 4; tile++) {
      field.fill(0);
      // Stagger both sides of the leader, leaving a few open pockets.
      for (const [theta, length, tone] of [
        [-0.814, 61, 104],
        [0.711, 64, 116],
        [-0.207, 81, 143],
        [0.257, 91, 160],
      ]) {
        sprig(128, 5, theta + 0.32 * (R() - 0.5), length * (0.93 + 0.1 * R()), 3, tone);
      }
      const ox = (tile % 2) * 128,
        oy = (tile >> 1) * 128;
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 128; x++) {
          const idx = (x * 2 + y * 2 * t) * 2,
            i = ((y + oy) * N + x + ox) * 4;
          let n = 0,
            shade = 0,
            green = 0;
          for (let j = 0; j < 4; j++) {
            const k = idx + ((j % 2) + (j >> 1) * t) * 2;
            if (field[k]) n++;
            shade += field[k];
            green += field[k + 1];
          }
          tex[i + 1] = Math.round(n * 63.75);
          tex[i + 2] = Math.round(shade * 0.25);
          tex[i + 3] = Math.round(green * 0.25);
        }
    }
    return tex;
  }
  S.HomeMaterials = Object.freeze({
    grainMap,
    focus,
    coverage,
    vs,
    fs,
    capture: capture(cloth, confection),
    sky,
    copy,
    contour,
    background,
    depthVS,
    depthFS,
    sunlight,
    shirtPanel,
  });
})(globalThis);
