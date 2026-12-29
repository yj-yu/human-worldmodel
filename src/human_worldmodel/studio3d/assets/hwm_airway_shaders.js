/* WebGL2 and software share the same coordinates, material functions and
 * depth convention. A projection with +Z in front sees the inner faces. */
(function (S) {
  'use strict';
  const screen = `#version 300 es
precision highp float;
uniform vec2 size;
const float nearClip=${S.AirwayRaster.near};
const float farClip=550.;
float clipZ(float z) {
 return ((farClip+nearClip)*z-2.*farClip*nearClip)/(farClip-nearClip);
}
`;
  const view = `
uniform vec2 stretch;
uniform mat3 frame;
uniform float focal;
`;
  const vertex =
    screen +
    view +
    `
layout(location=0) in vec4 position;
layout(location=1) in vec4 normal;
uniform vec3 eye;
out vec3 pos;
out vec3 outward;
out vec2 region;
void main(){
 vec3 q=position.xyz;
 q.x*=stretch.x;
 q.z=(q.z+39.)*stretch.x-39.;
 float sy=q.y<155.?stretch.y:1.;
 q.y=155.+(q.y-155.)*sy;
 vec3 v=(q-eye)*frame;
 pos=q;
 outward=(normal.xyz/vec3(stretch.x,sy,stretch.x))*frame;
 region=vec2(position.w,normal.w);
 gl_Position=vec4(v.xy*(2.*focal)/size,clipZ(v.z),v.z);
}`;
  const fragment =
    screen +
    view +
    `
precision highp sampler3D;
uniform sampler3D field3;
uniform float reach;
uniform int mode;
uniform bool connector;
in vec3 pos;
in vec3 outward;
in vec2 region;
out vec4 color;
float sat(float x){return clamp(x,0.,1.);}
float field(vec3 v){return texture(field3,(v+.5)/64.).r-.5;}
vec3 rangeColor(float d,float face){
 float a=sat(d*.1),b=sat((d-10.)/10.),c=sat((d-20.)/28.);
 float line=sat(1.-abs(d-5.*floor(.5+d/5.))/.11)*sat(2.5-.052*d);
 float shade=(.57+.43*sqrt(face))*(1.-.56*sat((d-48.)/28.));
 return shade*vec3(254.-204.*a+4.*b-12.*c,205.+11.*a-87.*b-93.*c,110.+82.*a+27.*b-117.*c)+50.*line;
}
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*size)/focal;
 vec3 ray=vec3(uv,1.);
 float d=length(ray)/gl_FragCoord.w;
 vec3 axis=normalize(ray);
 if(mode==2){
   color=vec4(rangeColor(d,sat(dot(axis,normalize(outward))))/255.,1.);
   return;
 }
 float x=pos.x/stretch.x,y=pos.y>155.?pos.y:155.+(pos.y-155.)/stretch.y,w=(pos.z+39.)/stretch.x-39.;
 float broad=field(vec3(.17*x,.13*y,.17*w));
 float fiber=field(vec3(.41*x-.06*y,.23*y+.32*broad,.44*w+.61*broad));
 float middle=field(vec3(1.33*x,.92*y+fiber,1.46*w+broad));
 float grain=field(vec3(4.52*x,4.33*y,4.61*w));
 float pore=field(vec3(12.4*x,12.1*y,13.5*w));
 float fine=sat(1.65-d*9./focal);
 float rough=middle*.46+grain*.68+.83*pore*fine;
 float furrow=sat((y-82.)*.105)*region.x*sin(1.13*y-.11*x+.23*w+1.4*broad);
 float filaments=sat(1.-abs(fiber+.16*middle+.031*grain)*30.);
 float branch=filaments*sat(.22+1.8*broad+.6*middle)*sat(1.4-d*4./focal);
 vec3 detail=vec3(.188*rough,.196*(.56*grain+fiber*.54-.8*fine*pore-.3*middle)+.065*furrow,
   .185*(.22*grain+broad*.26+.29*middle-.84*pore*fine));
 vec3 n=normalize(outward+detail*frame);
 float face=sat(dot(n,axis));
 float diffuse=sat(dot(normalize(ray+vec3(.1,-.08,0.)),normalize(outward)));
 float incidence=.34+.57*sqrt(diffuse)+.09*face;
 float loss=1./(1.+d*d/(reach*reach));
 float shade=(.23+.77*sqrt(loss))*sqrt(loss);
 float angle=1./(1.+.28*dot(uv,uv));
 float light=angle*incidence*shade;
 float body=.135*broad+.135*fiber+.075*middle+.054*rough+.057*furrow;
 float sq=face*face,s4=sq*sq,s8=s4*s4,s16=s8*s8;
 float gloss=angle*loss*(18.*sq+48.*s4+50.*s16+300.*s16*s16*s16)*sat(.78+.49*grain+.61*middle+.41*pore*fine);
 float raw=9.+light*(344.+128.*body-18.*branch)+gloss*.90;
 float red=raw<=209.?raw:209.+46.*(raw-209.)/(raw-163.);
 float green=2.+light*(142.+204.*body+21.*light-42.*branch)+gloss*.95;
 float blue=5.+light*(119.+148.*body+17.*light-38.*branch)+gloss;
 float mark=mode==1?(connector?.91:region.y*.35):0.;
 color=vec4(mix(vec3(red,green,blue),vec3(37.+26.*light,94.+169.*light,124.+133.*light),mark)/255.,1.);
}`;
  // One instanced quad per tracer sample. Point sprites clip an entire
  // glyph when its centre exits the screen, which can flicker at the rim.
  const sprite =
    screen +
    `
layout(location=0) in vec4 item;
layout(location=1) in float gain;
out vec2 uv;
out float alpha;
void main(){
 uv=vec2((gl_VertexID&1)==0?-1.:1.,gl_VertexID>=2?1.:-1.);
 vec2 p=(item.xy+uv*item.w)/size;
 gl_Position=vec4((2.*p-1.)*vec2(1.,-1.)*item.z,clipZ(item.z),item.z);
 alpha=gain;
}`;
  const glow = `#version 300 es
precision highp float;
in vec2 uv;
in float alpha;
out vec4 color;
void main(){
 float a=max(0.,1.-dot(uv,uv)),w=a*a,b=w*w;
 vec3 ink=alpha<0.?vec3(255.,181.+50.*b,32.+88.*b*b):vec3(40.+168.*b*b,243.,251.);
 color=vec4(ink/255.,abs(alpha)*w*(.37+.63*b));
}`;
  S.AirwayShaders = Object.freeze({ vertex, fragment, sprite, glow });
})(globalThis.HWMStudio);
