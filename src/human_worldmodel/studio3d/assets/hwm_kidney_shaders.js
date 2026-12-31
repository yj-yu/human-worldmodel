/* Camera-space capsule intersections, terminal splats and a separately
   rasterized isodensity surface. All passes use the same millimeter frame. */
(function (S) {
  'use strict';
  const pre = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 size;
uniform mat3 camera;
uniform vec3 offset;
uniform float unit;
uniform float plane;
uniform sampler2D colors;
uniform int selected;
uniform float ratio;
uniform bool emphasis;
uniform bool quick;
float sat(float a){return clamp(a,0.,1.);}
ivec2 coord(int j){return ivec2(j&511,j>>9);}
vec3 view(vec3 p){return p*camera*unit+offset;}
vec2 ndc(vec2 p){return vec2(1.,-1.)*(2.*p/size-1.);}
float layer(float z){return .5-z/(256.*unit);}
vec2 pixel(){return vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);}
`;
  const vertexHeader = pre.slice(0, pre.indexOf('vec2 pixel()'));
  const tube =
    vertexHeader +
    `
layout(location=0) in vec3 a;
layout(location=1) in vec3 b;
layout(location=2) in vec4 settings;
flat out vec3 A;
flat out vec3 B;
flat out vec2 interval;
flat out float radius;
flat out int id;
void main(){
  id=int(settings.y);
  interval=settings.zw;
  A=view(a);B=view(b);
  float r=.001*settings.x*unit*(id==selected?ratio:1.);
  float floorPx=.24+.078*min(9.,unit);
  radius=sqrt(1.10*r*r+floorPx*floorPx);
  vec2 lo=min(A.xy,B.xy)-radius;
  vec2 hi=max(A.xy,B.xy)+radius;
  vec2 corners=vec2(gl_VertexID&1,gl_VertexID>>1);
  gl_Position=vec4(ndc(mix(lo,hi,corners)),0.,1.);
  if(min(A.z,B.z)>plane+radius || texelFetch(colors,coord(id),0).a<.5)
     gl_Position=vec4(2.,2.,0.,1.);
}
`;
  const section =
    pre +
    `
flat in vec3 A;
flat in vec3 B;
flat in vec2 interval;
flat in float radius;
flat in int id;
uniform vec3 inlet;
uniform vec3 axis;
layout(location=0) out vec4 sampleId;
layout(location=1) out vec4 normals;
void main(){
  vec2 p=pixel();
  vec3 L=B-A;
  vec2 s=p-A.xy;
  float d=length(L.xy);
  vec2 dir=d<.00001?vec2(1.,0.):L.xy/d;
  float side=s.x*dir.y-s.y*dir.x;
  float h2=radius*radius-side*side;
  if(h2<0.)discard;
  float pos=dot(dir,s)+L.z*sqrt(h2)/max(length(L),.000001);
  float t=d>.00001?sat(pos/d):step(0.,L.z);
  vec3 center=mix(A,B,t);
  vec2 xy=p-center.xy;
  float z2=radius*radius-dot(xy,xy);
  if(z2<0.)discard;
  float z=center.z+sqrt(z2);
  float boundary=plane;
  if(id==0){
    float a=dot(p-inlet.xy,axis.xy);
    if(axis.z<-.00001)boundary=min(boundary,inlet.z-a/axis.z);
    else if(a+(min(z,plane)-inlet.z)*axis.z<0.)discard;
  }
  float cap=0.;
  if(z>boundary){
    vec3 w=vec3(s,boundary-A.z);
    t=sat(dot(w,L)/max(dot(L,L),.0000001));
    float dist=length(w-t*L)/radius;
    if(dist>1.)discard;
    // Overlapping caps should show the lumen of the widest exposed tube.
    cap=.01+.99*dist;
    z=boundary+.012*unit*(1.-dist);
    xy=vec2(0.);
  }
  gl_FragDepth=layer(z);
  int index=id+1;
  sampleId=vec4(float(index&255)/255.,float(index>>8)/255.,mix(interval.x,interval.y,t),cap);
  normals=vec4(.5+.5*xy/radius,sat(radius/unit/.56),1.);
}
`;
  const dots =
    vertexHeader +
    `
layout(location=0) in vec3 a;
uniform int start;
uniform bool diffuse;
flat out int id;
void main(){
  id=gl_VertexID+start;
  vec3 p=view(a);
  gl_Position=vec4(ndc(p.xy),2.*layer(p.z)-1.,1.);
  if(p.z>plane || texelFetch(colors,coord(id),0).a<.5)gl_Position=vec4(2.,2.,0.,1.);
  gl_PointSize=diffuse ? clamp(unit*1.35,2.,24.):clamp(unit*(emphasis?.39:.253),1.48,14.);
}
`;
  const drop =
    pre +
    `
flat in int id;
uniform bool diffuse;
out vec4 value;
void main(){
  vec2 q=2.*gl_PointCoord-1.;
  float d2=dot(q,q);
  if(d2>1.) discard;
  if(diffuse){
    float energy=.018*exp(-2.7*d2);
    value=vec4(energy);
  }else{
    int key=id+1;
    value=vec4(vec3(key&255,(key>>8)&255,key>>16)/255.,.53+.4*sat(.56-.48*(q.x+q.y)));
  }
}
`;
  const surface =
    vertexHeader +
    `
layout(location=0) in vec3 a;
layout(location=1) in vec3 normal;
out vec3 n;
void main(){
  vec3 p=view(a);
  n=normal*camera;
  gl_Position=vec4(ndc(p.xy),2.*layer(p.z)-1.,1.);
}
`;
  const envelope =
    pre +
    `
in vec3 n;
out vec4 value;
void main(){value=vec4(.5*normalize(n)+.5,1.);}
`;
  const screen =
    vertexHeader +
    `
void main(){
 vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(2.*p-1.,0.,1.);
}
`;
  const shade =
    pre +
    `
uniform sampler2D tubeKey;
uniform sampler2D tubeNormal;
uniform sampler2D tubeDepth;
uniform sampler2D dotKey;
uniform sampler2D dotDepth;
uniform sampler2D density;
uniform sampler2D coat;
uniform sampler2D coatDepth;
uniform sampler2D clockMap;
uniform bool artery;
uniform bool pressure;
uniform float shell;
uniform float instant;
out vec4 result;
float noise(vec3 p){
 vec3 q=fract(p*.1031);
 q+=dot(q,q.zyx+31.32);
 return fract((q.x+q.y)*q.z);
}
float grain(vec3 p){
 vec3 u=floor(p),w=fract(p);
 w=w*w*(3.-2.*w);
 return mix(mix(mix(noise(u),noise(u+vec3(1,0,0)),w.x),
                mix(noise(u+vec3(0,1,0)),noise(u+vec3(1,1,0)),w.x),w.y),
            mix(mix(noise(u+vec3(0,0,1)),noise(u+vec3(1,0,1)),w.x),
                mix(noise(u+vec3(0,1,1)),noise(u+vec3(1,1,1)),w.x),w.y),w.z);
}
vec3 base(int index,float fraction){
 vec3 c=texelFetch(colors,coord(index),0).rgb;
 if(instant<0.)return c;
 vec2 t=texelFetch(clockMap,coord(index),0).rg;
 float age=instant-mix(t.x,t.y,fraction);
 float front=1.-smoothstep(0.,.022,abs(age));
 vec3 dry=mix(c,vec3(.14,.28,.39),.8);
 vec3 wet=mix(vec3(.12,.83,.74),vec3(.16,.55,.63),sat(age*1.2));
 return mix(mix(dry,wet,smoothstep(-.003,.003,age)),vec3(1.,.87,.49),front);
}
float depthAt(sampler2D tex,vec2 uv){return (.5-texture(tex,uv).r)*256.;}
void main(){
 vec2 uv=gl_FragCoord.xy/size;
 vec4 kv=texture(tubeKey,uv);
 ivec3 key=ivec3(round(kv.rgb*255.));
 int id=key.r+key.g*256-1;
 float z=depthAt(tubeDepth,uv);
 float rho=texture(density,uv).r;
 vec2 rel=pixel()/size-vec2(.49,.44);
 float ambient=1./(1.+6.*rel.x*rel.x+4.*rel.y*rel.y);
 vec3 c=(vec3(4,10,18)+vec3(7,16,19)*ambient+vec3(8,39,45)*rho)/255.;
 if(id>=0){
    vec3 tissue=base(id,kv.b);
    vec3 s=texture(tubeNormal,uv).rgb;
    vec2 xy=2.*s.rg-1.;
    vec3 n=vec3(xy,sqrt(sat(1.-dot(xy,xy))));
    float thickness=s.b;
    vec3 world=camera*vec3((pixel()-offset.xy)/unit,z-offset.z/unit);
    float textureValue=quick?.5:.55*grain(world*1.8)+.45*grain(world*5.1);
    float diffuse=dot(n,vec3(-.54,-.64,.548));
    float lit=sat(.45+.56*diffuse);
    float shine=sat(dot(n,vec3(-.23,-.362,.904)));
    float opposite=sat(dot(n,vec3(.73,-.25,-.19)));
    float occlusion=0.;
    if(!quick){
      float angle=6.283*noise(vec3(gl_FragCoord.xy,0.));
      vec2 d=vec2(cos(angle),sin(angle));
      for(int i=0;i<16;i++){
        vec2 dir=d*(.6+float(i)*.24)*unit/size;
        float gap=depthAt(tubeDepth,uv+dir)-z;
        occlusion+=smoothstep(.15,1.4,gap)*(1.-smoothstep(6.,20.,gap));
        d=mat2(-.737,.676,-.676,-.737)*d;
      }
    }
    float glint=(.49*pow(shine,48.)+.23*pow(shine,7.))*(.31+.69*thickness);
    float haze=sat(.68+z/90.);
    float rim=(1.-n.z)*(1.-n.z);
    float light=(.39+lit*.78-.07*thickness+.11*rim)*(1.-.04*occlusion)*(.52+.55*haze);
    float scatter=artery?.08+.19*thickness:.02;
    vec3 body=tissue*vec3(1.+scatter*(1.-lit),1.-.49*scatter,1.-.5*scatter);
    c=body*light*(.928+.145*textureValue)+glint*vec3(.85,.71,.58)*(.65+.69*textureValue)
       +opposite*vec3(.07,.205,.243)+rim*vec3(0.,.024,.055);
    c=mix(c,vec3(.035,.141,.212),(1.-haze)*.42);
    if(kv.a>.005){
       float t=sat((kv.a-.01)/.99);
       float edge=sat((t-.765)*24.);
       float wall=.71+.28*sat((.99-t)*9.);
       c=tissue*mix(.16+.32*t*t,wall,edge)+edge*vec3(.21,.17,.134);
    }
 }
 vec4 dl=texture(dotKey,uv);
 if(dl.a>0.){
   ivec3 point=ivec3(round(dl.rgb*255.));
   int index=point.r+point.g*256+point.b*65536-1;
   float dz=depthAt(dotDepth,uv);
   float cover=id<0?1.:(dz>z?(emphasis?.91:.32):0.);
   float strength=(emphasis?.9:.62)*(.34+.66*sat(.6+dz/60.))*cover;
   c=mix(c,base(index,1.)*(dl.a+(emphasis?.23:-.06)),strength);
 }
 vec4 surface=texture(coat,uv);
 if(shell>0.&&surface.a>.5){
   float boundary=depthAt(coatDepth,uv);
   float diff=boundary-plane/unit;
   if(z<boundary){
     vec3 n=surface.xyz*2.-1.;
     float edge=pow(1.-abs(n.z),3.);
     float a=sat(.3+dot(n,vec3(-.37,-.52,.22)));
     float b=sat(dot(n,vec3(.79,-.22,-.15)));
     float gloss=pow(sat(dot(n,vec3(-.32,-.45,.833))),21.);
     float blend=diff<=0.?.052+.164*a+.18*b+.53*edge+.08*gloss:.015;
     float v=(blend+sat(1.-abs(diff)/.55)*.57)*shell*(id>=0?.48:1.);
     vec3 lid=vec3(45.+112.*edge+66.*gloss,(pressure?108.:173.)+35.*edge+13.*gloss,203.+34.*edge+25.*gloss);
     c+=v*(lid/255.-c*vec3(.63,.64,.56));
   }
 }
 c+=(noise(vec3(gl_FragCoord.xy,.1))-.5)*.012;
 result=vec4(c,1.);
}
`;
  S.KidneyShaders = Object.freeze({ tube, section, dots, drop, surface, envelope, screen, shade });
})(globalThis.HWMStudio);
