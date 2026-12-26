/* Deferred, orthographic rendering of two independent depth layers.
 * The inspection window changes opacity. Texture is illustrative. The
 * lighting pass never moves the points used for picking or measurement. */
(function (S) {
  'use strict';
  const P = S.Pancreas;
  const vertex = `#version 300 es
 precision highp float;
 layout(location=0) in vec3 point;
 layout(location=1) in vec3 normal;
 layout(location=2) in vec2 attrs;
 uniform mat3 basis;
 uniform vec4 frame;
 out vec3 N;
 out float ao;
 out float depth;
 flat out float cap;
 uniform float bias;
 void main(){
   vec3 p=basis*point;
   cap=step(7.,attrs.y);
   gl_Position=vec4(frame.xy + frame.zw*p.xy,-(p.z+cap*bias)/240.,1.);
   N=basis*normal;
   ao=attrs.x;
   depth=p.z;
 }`;
  const fragment = `#version 300 es
 precision highp float;
 in vec3 N;
 in float ao;
 in float depth;
 flat in float cap;
 uniform vec2 part;
 layout(location=0) out vec4 normalAO;
 layout(location=1) out vec4 surface;
 void main(){
   vec3 n=normalize(N+vec3(0.,0.,1.e-8));
   normalAO=vec4(n*.5+.5,ao);
   float z=floor((depth+240.)*(65535./480.)+.5);
   surface=vec4(floor(z/256.),mod(z,256.),part.x+cap*8.,part.y)/255.;
 }`;
  const quad = `#version 300 es
 void main(){
   vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
   gl_Position=vec4(p,0.,1.);
 }`;
  const display = `#version 300 es
 precision highp float;
 precision highp sampler2D;
 uniform sampler2D tissueNormal,tissueZ,organNormal,organZ;
 uniform mat3 basis;
 uniform vec3 key;
 uniform vec2 screen,origin;
 uniform float scale;
 uniform vec3 scope;
 uniform int quality;
 out vec4 outColor;
 // Depth in atlas millimetres. Record blue 0 is clear.
 float depth(vec4 p){
   return p.b>0.?dot(p.rg,vec2(256.,1.))*(480.*255./65535.)-240.:-512.;
 }
 vec4 tex(sampler2D page,vec2 p){return texture(page,p/screen);}
 float hash(vec3 p){
   p=fract(p*.1031);
   p+=dot(p,p.yzx+33.33);
   return fract((p.x+p.y)*p.z);
 }
 float noise(vec3 q) {
   vec3 p=floor(q),f=fract(q);
   f=f*f*(3.-2.*f);
   return mix(mix(mix(hash(p),hash(p+vec3(1,0,0)),f.x),
                  mix(hash(p+vec3(0,1,0)),hash(p+vec3(1,1,0)),f.x),f.y),
              mix(mix(hash(p+vec3(0,0,1)),hash(p+vec3(1,0,1)),f.x),
                  mix(hash(p+vec3(0,1,1)),hash(p+vec3(1)),f.x),f.y),f.z);
 }
 // A small view-space hemisphere. Ignore the outer layer when inspecting
 // the structures beneath it. Samples beyond the local radius fade away.
 float peek(vec2 p,bool inside){
   float q=depth(tex(organZ,p));
   if(!inside)q=max(q,depth(tex(tissueZ,p)));
   return q;
 }
 vec2 occlusion(vec2 p,vec3 n,float z,bool inside){
   float occ=0.,shadow=0.;
   float angle=hash(vec3(p,0.))*6.2831853;
   vec2 radial=vec2(cos(angle),sin(angle));
   vec2 toward=normalize(key.xy);
   for(int i=0;i<12;i++){
     float d=(float(i)+.55)/12.;
     float r=1./scale+12.*d*d;
     vec2 stepXY=r*radial;
     float dz=peek(p+stepXY*scale,inside)-z;
     float d2=r*r+dz*dz;
     occ+=max(0.,dot(n,vec3(stepXY,dz))*inversesqrt(d2)-.085)*(83./(83.+d2));
     radial=mat2(-.7374,.6755,-.6755,-.7374)*radial;
     if(i<7){
       float t=float(i+1);
       float m=t*t*.46;
       float h=peek(p+scale*m*toward,inside)-z;
       shadow+=smoothstep(.14,2.1,h-m*key.z/length(key.xy))*(46./(46.+abs(h)));
     }
   }
   return vec2(max(.46,1.-occ*.124),max(.52,1.-shadow*.126));
 }
 vec3 material(int id){
   if(id==1)return vec3(.99,.625,.277);
   if(id==2)return vec3(.34,.944,.866);
   if(id==3)return vec3(.965,.211,.161);
   if(id==4)return vec3(.235,.48,.91);
   if(id==5)return vec3(.796,.424,.304);
   return vec3(.61,.215,.284);
 }
 void main(){
   vec2 p=gl_FragCoord.xy;
   vec2 q=(p-origin)/scale;
   float dist=length(p-scope.xy)-scope.z;
   bool inside=dist<0.;
   vec4 tissue=tex(tissueZ,p),other=tex(organZ,p);
   bool paired=tissue.b>8./255.&&other.b>8./255.;
   bool top=paired ? other.b>12./255. : depth(tissue)>depth(other);
   bool glass=inside&&top&&other.b==0.;
   bool front=top&&(!inside||glass);
   vec4 record=front?tissue:other;
   float z=depth(record);
   vec3 bg=mix(vec3(.022,.048,.078),vec3(.074,.149,.192),exp(-dot(q/vec2(110.,82.),q/vec2(110.,82.))));
   bg+=vec3(.005,.011,.016)*(1.-smoothstep(.1,.86,abs(dist)*.024));
   if(record.b==0.){
     outColor=vec4(bg,1.);
     return;
   }
   int id=int(round(record.b*255.));
   bool cut=id>8;
   if(cut)id-=8;
   vec4 data=front?tex(tissueNormal,p):tex(organNormal,p);
   vec3 n=normalize(data.xyz*2.-1.);
   if(n.z<0.) n=-n;
   vec3 xyz=vec3(q,z)*basis;
   vec3 color=material(id);
   float relief=0.;
   if(id==1){
     float lobe=noise(xyz*.43);
     float grain=noise(xyz*1.31);
     float edge=pow(max(0.,1.-abs(lobe-.5)*5.),3.);
     float pore=quality==1?noise(xyz*3.8):.5;
     relief=(lobe-.5)*.38+(grain-.5)*.13+(pore-.5)*.045-edge*.036;
     color=mix(vec3(.89,.451,.185),vec3(1.,.766,.396),.12+.7*lobe+.15*grain);
     color+=edge*vec3(.033,.065,.075)+(pore-.5)*.056;
   }else if(id>=5){
     float grain=noise(xyz*1.72);
     relief=(noise(xyz*.34)-.5)*.14+(grain-.5)*.052;
     color*=.883+.14*grain+.105*noise(xyz*.17);
   }
   if(cut){
     float fine=noise(xyz*2.55);
     if(id==1){
       float cell=noise(xyz*.90+fine*.09);
       color=mix(vec3(.87,.39,.18),vec3(1.,.825,.53),.14+.56*cell+.34*fine);
     }else{
       color=mix(color,vec3(1.,.79,.69),id>=5?.25:.06);
     }
     relief=(fine-.5)*.046;
   }
   if(quality==1&&abs(relief)>0.){
     vec2 slope=clamp(vec2(dFdx(relief),dFdy(relief))*scale,vec2(-.38),vec2(.38));
     n=normalize(n-vec3(slope,0.));
   }
   float rim=pow(1.-max(0.,n.z),2.2);
   float skin=id==1?.31:.19;
   float diffuse=clamp((dot(n,key)+skin)/(1.+skin),0.,1.);
   float fill=max(0.,dot(n,normalize(vec3(.75,-.42,.28))));
   float back=max(0.,dot(n,normalize(vec3(.57,.54,-.43))));
   vec2 visibility=quality==1?occlusion(p,n,z,inside&&!glass):vec2(1.);
   float baked=mix(.47,1.,data.w);
   if(id==2)baked=mix(.76,1.,data.w);
   float local=baked*visibility.x;
   vec3 lit=color*(vec3(.341,.295,.309)+.23*fill);
   lit+=color*vec3(.86,.83,.775)*diffuse*visibility.y;
   lit+=color*vec3(.37,.22,.19)*max(0.,-dot(n,key));
   vec3 h=normalize(key+vec3(0.,0.,1.));
   float s=max(0.,dot(n,h));
   float sheen=pow(s,15.)*.107+pow(s,id==1?53.:77.)*(id>=2&&id<=4?.39:.235);
   lit+=sheen*visibility.y*vec3(.99,.944,.845);
   lit*=pow(vec3(local),vec3(.82,1.,1.04));
   lit+=back*vec3(.28,.345,.451)*(.32+rim)*local;
   lit+=rim*vec3(.075,.135,.165)*baked;
   if(cut){
     lit=mix(lit,color,.44);
     vec2 d=vec2(1.35,0.);
     float edge=0.;
     for(int i=0;i<4;i++){
       vec4 b=front?tex(tissueZ,p+d):tex(organZ,p+d);
       if(abs(record.b-b.b)>.001)edge+=.26;
       d=vec2(-d.y,d.x);
     }
     lit+=vec3(.32,.255,.17)*edge;
   }
   if(id==2)lit+=vec3(.092,.203,.193);
   if(record.a>.5)lit=mix(lit,vec3(1.,.895,.53),.12+rim*.6);
   if(glass){
     float outline=1.-smoothstep(0.,2.,abs(dist));
     lit=bg+vec3(.064,.106,.137)*(.53+lit.r*1.5+rim*1.3)+outline*vec3(.56,.36,.18);
   }else if(inside&&top){
     lit=mix(lit,vec3(.31,.54,.53),.034);
   }
   outColor=vec4(clamp(lit+(hash(vec3(p,2.))-.5)*.007,0.,1.),1.);
 }`;

  function compile(gl, vs, fs) {
    const program = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        gl.deleteProgram(program);
        throw Error(message);
      }
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw Error(message);
    }
    return program;
  }
  function target(gl) {
    const f = gl.createFramebuffer(),
      z = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.bindRenderbuffer(gl.RENDERBUFFER, z);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
    const channels = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1];
    const tex = channels.map((channel) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const prop of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, prop, gl.NEAREST);
      for (const prop of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, prop, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, channel, gl.TEXTURE_2D, t, 0);
      return t;
    });
    gl.drawBuffers(channels);
    let w = 0,
      h = 0;
    function begin(width, height) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      if (w !== width || h !== height) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, z);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
        for (const t of tex) {
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
          throw Error('Pancreas buffers unavailable');
        w = width;
        h = height;
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
    return {
      tex,
      begin,
      dispose() {
        for (const t of tex) gl.deleteTexture(t);
        gl.deleteRenderbuffer(z);
        gl.deleteFramebuffer(f);
      },
    };
  }
  function upload(gl, part) {
    const vao = gl.createVertexArray(),
      v = gl.createBuffer(),
      i = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, v);
    gl.bufferData(gl.ARRAY_BUFFER, part.v, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, part.faces, gl.STATIC_DRAW);
    for (let j = 0; j < 3; j++) {
      gl.enableVertexAttribArray(j);
      gl.vertexAttribPointer(j, j === 2 ? 2 : 3, gl.FLOAT, false, 32, j * 12);
    }
    gl.bindVertexArray(null);
    return {
      part,
      vao,
      dispose() {
        gl.deleteVertexArray(vao);
        gl.deleteBuffer(i);
        gl.deleteBuffer(v);
      },
    };
  }
  function renderer() {
    const page = document.createElement('canvas');
    const gl = page.getContext('webgl2', {
      depth: false,
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) return null;
    const draw = compile(gl, vertex, fragment),
      shade = compile(gl, quad, display);
    const loc = (p, k) => gl.getUniformLocation(p, k);
    const targets = [target(gl), target(gl)];
    gl.clearColor(0, 0, 0, 0);
    gl.disable(gl.DITHER);
    gl.useProgram(shade);
    const samplers = ['tissueNormal', 'tissueZ', 'organNormal', 'organZ'];
    samplers.forEach((name, n) => gl.uniform1i(loc(shade, name), n));
    let cache = null,
      meshes = [];
    function render(ctx, data, view, c, fast, selected) {
      if (gl.isContextLost()) throw Error('Pancreas context lost');
      const { width: w, height: h, right: r, up: u, eye: e, scale: s } = c;
      if (cache !== data) {
        for (const x of meshes) x.dispose();
        meshes = data.parts.map((p) => upload(gl, p));
        cache = data;
      }
      if (page.width !== w || page.height !== h) {
        page.width = w;
        page.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.useProgram(draw);
      gl.enable(gl.DEPTH_TEST);
      // A column-major rotation from anatomical to camera axes.
      const basis = [r[0], u[0], e[0], r[1], u[1], e[1], r[2], u[2], e[2]];
      gl.uniformMatrix3fv(loc(draw, 'basis'), false, basis);
      gl.uniform4f(loc(draw, 'frame'), (2 * c.h) / w - 1, 1 - (2 * c.k) / h, (2 * s) / w, (2 * s) / h);
      for (let j = 0; j < 2; j++) {
        targets[j].begin(w, h);
        for (const { vao, part } of meshes) {
          if (!P.visible(view, part) || (part.layer === 0) !== (j === 0)) continue;
          gl.bindVertexArray(vao);
          gl.uniform2f(loc(draw, 'part'), part.layer + 1, part.key === selected ? 255 : 0);
          gl.uniform1f(loc(draw, 'bias'), P.rank[part.layer] * 0.001);
          gl.drawElements(gl.TRIANGLES, part.faces.length, gl.UNSIGNED_INT, 0);
        }
      }
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(shade);
      for (let i = 0; i < 4; i++) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, targets[i >> 1].tex[i & 1]);
      }
      gl.uniformMatrix3fv(loc(shade, 'basis'), false, basis);
      gl.uniform2f(loc(shade, 'origin'), c.h, h - c.k);
      gl.uniform2f(loc(shade, 'screen'), w, h);
      gl.uniform1f(loc(shade, 'scale'), s);
      gl.uniform1i(loc(shade, 'quality'), fast ? 0 : 1);
      const angle = 2.26 - view.light;
      gl.uniform3f(loc(shade, 'key'), 0.814 * Math.cos(angle), 0.814 * Math.sin(angle), 0.581);
      const rad =
        view.solo || view.mode === 0 || view.mode === 3 ? -500 : view.mode === 2 ? w + h + 1e4 : c.radius;
      gl.uniform3f(loc(shade, 'scope'), c.lens[0], h - c.lens[1], rad);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      ctx.drawImage(page, 0, 0);
    }
    return {
      render,
      gl,
      dispose() {
        for (const x of meshes) x.dispose();
        for (const layer of targets) layer.dispose();
        gl.deleteProgram(draw);
        gl.deleteProgram(shade);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
  }
  S.PancreasGL = Object.freeze({ renderer });
})(globalThis.HWMStudio);
