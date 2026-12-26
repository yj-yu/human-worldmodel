/* The colours on the exposed plane distinguish the atlas surfaces.
 * Fine grain is illustrative, not a scan of the interior. */
(function (S) {
  'use strict';
  const vertex = `#version 300 es
 precision highp float;
 layout(location=0) in vec3 aPos;
 layout(location=1) in vec3 aEdges;
 layout(location=3) in vec3 aInfo;
 uniform mat4 uModel,uVP;
 uniform vec4 uPlane;
 out vec3 native,world,normal;
 out vec2 edges;
 flat out float id,layer,kind,fluid;
 flat out vec3 dye;
 void main(){
   id=mod(aInfo.y,4096.);
   kind=floor(aInfo.y/4096.);
   layer=aInfo.z;
   float c=aInfo.x;
   dye=vec3(floor(c/65536.),floor(mod(c,65536.)/256.),mod(c,256.))/255.;
   native=aPos*1000.;
   edges=aEdges.xy;fluid=aEdges.z;
   vec3 q=(aPos-vec3(0.,${S.HomeSection.anchor},0.))*vec3(-1.,1.,-1.);
   normal=transpose(inverse(mat3(uModel)))*uPlane.xyz;
   world=(uModel*vec4(q,1.)).xyz;
   gl_Position=uVP*vec4(world,1.);
 }`;
  const fragment = `#version 300 es
 precision highp float;
 uniform bool uPick;
 uniform vec4 uModelFocus;
 uniform float uSelected;
 uniform vec3 uEye;
 in vec3 native,world,normal;
 in vec2 edges;
 flat in float id,layer,kind,fluid;
 flat in vec3 dye;
 out vec4 colour;
 float hash(vec3 p){
   vec3 q=fract(p*vec3(.1087,.1373,.0991));
   q+=dot(q,q.yzx+21.27);
   return fract((q.x+q.y)*q.z);
 }
 float grain(vec3 p) {
   vec3 a=floor(p),d=fract(p);
   vec3 e=vec3(1,0,0);
   vec3 s=d*d*(3.-2.*d);
   return mix(mix(mix(hash(a),hash(a+e),s.x),mix(hash(a+e.yxz),hash(a+e+e.yxz),s.x),s.y),
          mix(mix(hash(a+e.zyx),hash(a+e+e.zyx),s.x),mix(hash(a+e.yxz+e.zyx),hash(a+1.),s.x),s.y),s.z);
 }
 void main(){
   if(uPick){
     colour=vec4(mod(id,256.)/255.,floor(id/256.)/255.,0.,1.);
     return;
   }
   vec3 V=normalize(uEye-world),N=normalize(normal);
   vec3 p=native;
   float pixel=max(length(dFdx(p)),length(dFdy(p)));
   float yarn=1.-smoothstep(.18,1.12,pixel);
   float f=grain(.26*p+id*.29);
   float g=grain(.77*p+3.2*f);
   float fleck=(grain(2.7*p+.8*g)-.5)*yarn;
   float edge=max(.0,min(edges.x,edges.y));
   float line=1.-smoothstep(.0,.41+pixel*.95,edge);
   float band=1.-smoothstep(.2,2.2+pixel,edge);
   float scatter=.78+.14*f+.14*g+.14*fleck;
   vec3 base=mix(dye,vec3(1.,.78,.62),.18);
   if(kind==7.){
      // Dense striations aligned with a slowly turning material frame.
      float phase=dot(p,vec3(.46,.57,.69))+1.35*f+.28*g;
      float thread=cos(phase*6.9)*(1.-smoothstep(.21,.84,fwidth(phase)));
      base=mix(vec3(.493,.134,.168),vec3(.926,.468,.412),.38*f+.52*g);
      base+=vec3(.083,.055,.048)*thread;
   }else if(kind==6.){
      base=mix(vec3(.48,.174,.233),vec3(.965,.643,.567),.49*f+.39*g+.17);
      scatter+=.24*fleck-.19*smoothstep(.65,.9,g);
   }else if(layer==3.){
      base=mix(vec3(.42,.115,.144),vec3(.79,.31,.30),.31*f+.55*g);
   }else if(layer==4.){
      base=mix(vec3(.71,.34,.22),vec3(1.,.809,.537),.32*f+.45*g+.15);
   }else if(layer==5.){
      base=mix(vec3(.53,.157,.177),vec3(.945,.51,.416),.64*g+.2*f);
   }else if(layer==6.){
      base=mix(vec3(.4,.245,.123),vec3(.997,.731,.281),g*.19+.61);
   }else if(kind==8.){
      base=mix(dye,vec3(.235,.089,.115),.28);
   }
   float gloss=.16*pow(max(.0,dot(N,V)),4.)*(g+.32);
   vec3 tone=base*(scatter+.09*band)+gloss*vec3(1.,.8,.72);
   bool selected=id==uSelected;
   if(uSelected>0.&&!selected)tone*=.67;
   if(fluid>.5){
      // A single smooth interface, registered to the lumen. The colour
      // identifies the compartment and does not encode concentration.
      vec3 R=reflect(-V,N);
      float windowLight=pow(max(0.,dot(R,normalize(vec3(-.31,.91,.18)))),6.);
      float soft=grain(p*.023);
      vec3 deep=vec3(.036,.363,.402),shallow=vec3(.221,.836,.741);
      float path=exp2(-.087*edge);
      tone=mix(deep,shallow,.2+.23*soft+.54*path);
      tone+=vec3(.72,.89,.92)*(.21*windowLight+.12*band+.22*gloss);
      if(uSelected>0.&&!selected)tone*=.67;
      tone=mix(tone,vec3(.754,.994,.937),.91*line);
   }else{
      tone=mix(tone,selected?vec3(1.,.842,.45):mix(vec3(.65,1.,.934),base,.31),.91*line);
   }
   float relief=dot(world-uModelFocus.xyz,normalize(uEye-uModelFocus.xyz));
   colour=vec4(tone,clamp(.52+1.56*relief,.16,.94));
 }`;
  function create(gl, program, release) {
    const shader = program(vertex, fragment);
    const { u, p } = shader;
    const vao = gl.createVertexArray(),
      array = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, array);
    for (const i of [0, 1, 3]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12);
    }
    release.push(() => {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(array);
    });
    let previous;
    function draw(view, mesh, matrix, plane, selected, pick) {
      if (!mesh.cap.length) return;
      gl.useProgram(p);
      gl.bindVertexArray(vao);
      if (previous !== mesh) {
        gl.bindBuffer(gl.ARRAY_BUFFER, array);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.cap, gl.DYNAMIC_DRAW);
        previous = mesh;
      }
      gl.uniform1i(u.uPick, +pick);
      gl.uniform1f(u.uSelected, selected);
      gl.uniform3fv(u.uEye, view.eye);
      gl.uniform4fv(u.uModelFocus, plane);
      gl.uniformMatrix4fv(u.uVP, false, view.vp);
      gl.uniformMatrix4fv(u.uModel, false, matrix);
      gl.uniform4fv(u.uPlane, mesh.frame.clip);
      // For an eye on the removed side every surviving point is behind
      // the section. Resolve coplanar overlaps by the same ordering as
      // the inset. On the retained side the existing surfaces hide it.
      const eye = view.eye.map((v, j) => v - matrix[12 + j]);
      const [x, y, z, d] = mesh.frame.clip;
      const along = (k) => matrix[k] * eye[0] + matrix[k + 1] * eye[1] + matrix[k + 2] * eye[2];
      const front = x * along(0) + y * along(4) + z * along(8) > d;
      if (front) gl.disable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.cap.length / 12);
      if (front) gl.enable(gl.DEPTH_TEST);
    }
    return draw;
  }
  S.HomeSliceGL = Object.freeze({ create });
})(globalThis.HWMStudio);
