/* Lung materials and breath deformation for the shared depth renderer. */
(function (S) {
  'use strict';
  const M = S.GasMesh;
  // Center of interest, field height, minimum width, z span and pose.
  const views = {
    sac: [[0, 0, -49], 324, 291, 680, -0.182, 0.22],
    vessel: [[0, 1, 0], 29, 33, 140, -0.075, 0.17],
    cell: [[0, 0, 0], 9.25, 10, 14, 0.32, -0.71],
  };

  const colors = [
    [245, 39, 31],
    [231, 128, 117],
    [247, 165, 132],
    [183, 68, 78],
    [136, 54, 43],
    [255, 177, 135],
    [132, 62, 73],
    [42, 229, 255],
    [255, 177, 27],
    [209, 57, 59],
  ];

  const fragment = (noise) => `#version 300 es
precision highp float;
precision highp int;
in vec3 dir;
in vec3 point;
in vec2 uv;
flat in int kind;
uniform float tint;
uniform bool marked;
out vec4 color;
${noise}
// Perfused tracery is a material pattern on the walls. It is independent
// of the actual tubes at the capillary zoom level.
float network(vec3 x){
 vec3 g=floor(x);
 vec3 d=fract(x);
 float nearest=9., nextD=9.;
 for (int k=-1;k<=1;k++) for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
   vec3 shift=vec3(i,j,k);
   vec3 p=(g+shift)*vec3(.118,.167,.173);
   p=fract(p); p+=dot(p,p.yzx+31.29);
   vec3 delta=shift+.13+.74*fract((p.xxy+p.yzz)*p.zyx)-d;
   float r=dot(delta,delta);
   nextD=min(nextD,max(nearest,r));
   nearest=min(nearest,r);
 }
 return sqrt(nextD)-sqrt(nearest);
}
void main(){
 vec3 n=normalize(dir);
 if(n.z<0.) n=-n;
 vec3 key=normalize(vec3(-.47,.66,.65));
 vec3 eye=vec3(0.,0.,1.);
 float gloss=1.;
 vec3 albedo;
 float cavity=1.;
 float scale=kind==0?4.:kind<3?.4:2.6;
 vec3 q=point*scale;
 float grain=field(q*2.6)-.5;
 float plasma=field(q*.28)-.5;
 vec3 fuzz=vec3(field(q+vec3(.26,1.,0.))-.5,field(q.yzx*1.14)-.5,grain);
 float wet=kind==0?.11:.235;
 n=normalize(n+wet*fuzz);
 if(kind==0){
    // Biconcave cells have a thin center. Pigment and highlights are
    // illustrative. Neither maps a measured saturation.
    albedo=mix(vec3(.59,.054,.126),vec3(.995,.147,.091),tint);
    float hollow=1.-smoothstep(.017,.51,uv.x);
    albedo+=hollow*vec3(.07,.036,.039);
    albedo*=1.+.074*plasma+.095*grain;
    cavity=.74+.26*smoothstep(.02,.33,uv.x);
    gloss=1.17;
 }else if(kind==9){
    float edge=1.-smoothstep(.021,.105,min(uv.y,1.-uv.y));
    albedo=mix(vec3(.74,.095,.12),vec3(1.,.52,.375),edge)*(1.+.12*plasma+.15*grain);
    gloss=.3;
 }else if(kind==1){
    vec3 pt=point*.049;
    pt+=.24*vec3(field(pt),field(pt.yzx+.7),field(pt.zxy+.2));
    float line=1.-smoothstep(.012,.16,network(pt));
    vec3 vessel=mix(vec3(.65,.128,.176),vec3(.43,.213,.34),field(point*.015));
    albedo=mix(vec3(.954,.536,.482),vessel,.46*line);
    albedo*=1.+.18*plasma+.11*grain;
    cavity=mix(.52,1.,smoothstep(.0,.91,uv.x));
    gloss=.67;
 }else if(kind==2){
    albedo=vec3(1.,.618,.51)*(1.+.213*plasma+.17*grain);
    gloss=.86;
 }else if(kind==3 || kind==4){
    vec3 base=kind==4?vec3(.64,.21,.19):
      mix(vec3(.54,.179,.315),vec3(.84,.239,.218),smoothstep(-19.,19.,point.x));
    float fiber=field(point*vec3(.48,2.68,1.3)+plasma*.3);
    albedo=mix(base,vec3(1.,.54,.45),.44*fiber);
    albedo*=1.+.13*grain+.18*plasma;
    gloss=.79;
    if(kind==4)cavity=.69;
 }else if(kind==5){
    albedo=vec3(1.,.683,.49)*(1.+.13*grain);
    gloss=1.;
 }else if(kind==6){
    albedo=vec3(.63,.283,.336)*(1.+.43*plasma+.25*grain);
    gloss=.58;
 }else{
    vec3 light=kind==7?vec3(.09,.92,.99):vec3(1.,.63,.135);
    color=vec4(light*(.68+.41*n.z)+.62*pow(max(0.,dot(n,key)),6.),1.);
    return;
 }
 float facing=max(n.z,0.);
 float back=max(0.,dot(n,normalize(vec3(.84,.32,-.41))));
 float wrap=max(0.,.33+.67*dot(n,key));
 float edge=pow(1.-facing,3.);
 vec3 r=reflect(-eye,n);
 float spec=pow(max(0.,dot(r,key)),24.);
 float hot=pow(max(0.,dot(r,key)),145.);
 float strip=pow(max(0.,dot(r,normalize(vec3(.78,.23,.59)))),12.);
 float soft=pow(max(0.,dot(r,normalize(vec3(-.38,.78,-.5)))),5.);
 float bottom=pow(max(0.,-n.y),2.);
 vec3 diffuse=albedo*(vec3(.417,.31,.39)+wrap*vec3(.731,.7,.63));
 vec3 scatter=back*vec3(.4,.132,.057)+edge*vec3(.34,.157,.09)+bottom*vec3(.16,.057,.054);
 vec3 coat=gloss*(vec3(1.,.88,.81)*(.54*spec+.41*hot)+
    vec3(.46,.72,.97)*(.19*strip+.39*soft)+edge*vec3(.27,.271,.23));
 vec3 lit=(diffuse+scatter+coat)*cavity;
 // The timed cell carries a thin luminous outline. Use the actual surface
 // normal and depth buffer so the near wall can still occlude the mark.
 if(marked){
   float border=pow(1.-clamp(abs(normalize(dir).z),0.,1.),2.2);
   lit+=vec3(.13,.96,.85)*border+vec3(.15,.045,.025);
 }
 color=vec4(lit,1.);
}`;

  function layers(scenes, view, clock, softwareOnly) {
    const mode = view.profile ? 'profile' : view.mode;
    const key = mode + Number(softwareOnly);
    const scene = (scenes[key] ??= M.scene(mode, softwareOnly));
    return M.instances(scene, clock.transit ?? clock.phase, clock.valid, clock.track);
  }
  S.GasRender = S.MicroRender.configure({
    views,
    fragment,
    layers,
    color: (type) => colors[type],
    pulmonaryRadius: M.duct.radius,
    sharp: ['cell'],
  });
})(globalThis.HWMStudio);
