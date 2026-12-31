/* Athletic test kit and lead ports, locked to the unposed scan. The
 * shared exercise head supplies the eye, hair and collar detail. */
(function (S) {
  'use strict';
  const H = S.CooldownHardware,
    G = S.GaitRig,
    Y = S.ExerciseStepMask;
  const exterior = [1, 0, 0, 1, 0, 0, 0, 0];
  const study = { bounds: { center: [0, 1.565, 0.222] }, normal: [0, 0, 1] };
  const jersey = (monitored) =>
    Y.rig.skinStudy.finish +
    `
 if(uSkinCentre.w>.5&&mm.y<1410.){
    float x=abs(mm.x), y=mm.y,z=mm.z;
    float grain3=rough(1598.*local+.51*micro)-.5;
    float side=x-(166.-.075*(y-1140.));
    float low=length(vec2(x-91.,y-1055.));
    float high=length(vec2(x-92.,y-1363.));
    float port=${monitored ? 'z>30.?min(low,high):500.' : '500.'};
    float hole=min(port-25.5,max(-side,y-1305.-.14*(x-165.)));
    ${monitored ? '' : 'hole=max(-side+14.,y-1294.-.07*(x-165.));'}
    bool arm=side>0.&&y>675.;
    float end=611.;
    vec3 skin=vec3(.804,.56,.439)+.06*(micro-.5)+.09*grain3*closeUp;
    float kneecap=length(vec2(x-87.,y-458.));
    skin+=vec3(.05,-.029,-.012)*(1.-smoothstep(9.,54.,kneecap));
    vec3 cloth=vec3(.083,.172,.248);
    float panel=x+.6*max(0.,1080.-y)+.23*max(0.,y-1250.)-.19*z;
    float seam=abs(panel-117.);
    vec3 stripe=vec3(.167,.743,.70);
    cloth=mix(cloth,vec3(.123,.251,.327),smoothstep(75.,160.,panel));
    if(seam<5.)cloth=seam<2.6?stripe:vec3(.035,.092,.132);
    if(y<983.)cloth=vec3(.081,.133,.202);
    if(y<198.){
       cloth=vec3(.785,.873,.885);
       if(abs(y-174.)<4.||abs(y-186.)<3.)cloth=vec3(.068,.194,.241);
    }
    if(port<30.)cloth=vec3(.165,.349,.403);
    if(port<27.6)cloth=vec3(.063,.13,.177);
    if(port<26.)cloth=vec3(.45,.691,.7);
    if(y>940.&&side>0.&&hole<12.&&hole>8.)cloth=stripe;
    bool outside=(y>198.&&y<end)||(arm&&hole<0.)||port<25.5;
    float knit=sin(y*4.4+sin(mm.x*2.1))*.02+cos(mm.x*3.5+mm.z)*.016;
    cloth+=.073*grain3*closeUp+knit*closeUp+.031*(micro-.5);
    vec3 base1=outside?skin:cloth;
    vec3 fabric=base1*(.34+vec3(.97,.93,.88)*diffuse+.79*bounce);
    fabric+=vec3(.134,.191,.209)*edge+vec3(.065,.111,.154)*flank;
    fabric+=vec3(1.,.95,.84)*(outside?.073:.037)*pow(shine,34.);
    if(outside)fabric+=vec3(.078,.031,.014)*(1.-diffuse);
    fabric*=mix(.41,1.,ao);
    lit=mix(fabric,lit,smoothstep(1398.,1410.,y));
 }`;
  const skinStudy = { ...Y.rig.skinStudy, finish: jersey(true) };
  const plain = { ...Y.rig.skinStudy, finish: jersey(false) };
  const shirts = new WeakMap(),
    vests = new WeakMap();
  function uniform(layer, monitored) {
    const v = layer.vertices,
      tones = Y.fabric(v);
    const ankle = [0xc9dbe2, 0x114553, 0xdce9e1, 0x15434c, 0xce8e6a];
    const chest = [0x152a41, 0x297089, 0x12283a, 0x608495, 0xce8e6a];
    const port = [0x142c43, 0x17495b, 0x0d1e2c, 0x537d91, 0xce8e6a];
    const knee = [0x142338, 0x0e1e31, 0x142338, 0x142338, 0xce8e6a];
    const kit = {
      distance(i, collar) {
        const x = 1000 * Math.abs(v[i]),
          y = 1000 * v[i + 1],
          z = 1000 * v[i + 2];
        if (y > 1407) return collar;
        let field, color;
        if (y < 660) {
          field = Math.min(y - 198, 612 - y);
          color = y < 198 ? 0xc9dbe2 : 0x142338;
        } else {
          const side = x - (166 - 0.075 * (y - 1140));
          const hole =
            monitored && z > 30
              ? 25.5 - Math.min(Math.hypot(x - 91, y - 1055), Math.hypot(x - 92, y - 1363))
              : -500;
          field = Math.max(
            collar,
            monitored
              ? Math.min(side, 1305 + 0.14 * (x - 165) - y)
              : Math.min(side - 14, 1294 + 0.07 * (x - 165) - y),
            hole,
          );
          const panel = x + 0.6 * Math.max(0, 1080 - y) + 0.23 * Math.max(0, y - 1250) - 0.19 * z;
          color = y < 950 ? 0x142338 : panel > 120 ? 0x1b364d : 0x152a41;
        }
        tones.codes.push(i);
        tones.colors.push(field > 0 ? 0xce8f6e : color);
        return field;
      },
      dyes(i) {
        const y = v[i + 1];
        if (y < 0.29) return ankle;
        if (y < 0.68) return knee;
        if (y > 1.4) return null;
        return Math.abs(v[i]) < 0.135 ? port : chest;
      },
    };
    return Y.neckline(layer, tones, kit);
  }
  function deform(layer, pose, pump, air) {
    if (!pose.closeMask || layer.vertices[10] >> 12 !== 1) {
      const item = Y.rig.deform(layer, pose, pump, air);
      if (layer.trackShadow) shadeTrack(layer, item, pose);
      return item;
    }
    const src = layer.bindSource ?? layer;
    const coats = pose.plainKit ? shirts : vests;
    if (!coats.has(src.indices)) coats.set(src.indices, uniform(src, !pose.plainKit));
    return coats.get(src.indices)(S.ReachRig.deform(layer, pose, pump, air));
  }

  // Two projected segments on each side follow heel lift and toe roll.
  // A higher segment casts a weaker, wider contact shadow on the belt.
  const shadows = `
 uniform vec3 uContact[6];
 float footprint(vec2 at,vec3 a,vec3 b){
    vec2 d=b.xz-a.xz;
    float t=clamp(dot(at-a.xz,d)/max(.00001,dot(d,d)),0.,1.);
    vec3 p=mix(a,b,t);
    float h=clamp(p.y/.132,0.,1.);
    vec2 offset=at-p.xz;
    return (1.-.92*h)*(1.-smoothstep(.0011,.011+.015*h,dot(offset,offset)));
 }
 `;
  const ground = `
 if(aJoints.x==${H.deck}.&&abs(p.y+.0018)<.00001){
   float occ=0.;
   for(int j=0;j<6;j+=3){
     occ=max(occ,max(footprint(p.xz,uContact[j],uContact[j+1]),
          footprint(p.xz,uContact[j+1],uContact[j+2])));
   }
   tint*=1.-.86*occ;
 }
 `;
  const idle = new Float32Array(18);
  function uniforms(gl, program, pose) {
    G.uniforms(gl, program, pose);
    gl.uniform3fv(program.uContact, pose.contacts ?? idle);
  }
  function shadeTrack(layer, item, pose) {
    const pts = pose.contacts;
    if (!pts) return;
    const {
      vertices: v,
      trackShadow: [first, last],
    } = layer;
    const out = item.vertices;
    const { smooth } = G.skeleton;
    for (let i = first * 12; i < 12 * last; i += 12) {
      let amount = 0;
      const x = v[i],
        z = v[i + 2];
      for (let j = 0; j < 15; j += 3) {
        if (j === 6) continue;
        const dx = pts[j + 3] - pts[j],
          dz = pts[j + 5] - pts[j + 2],
          a = x - pts[j],
          b = z - pts[j + 2];
        const t = Math.min(1, Math.max(0, (dx * a + dz * b) / Math.max(1e-5, dx * dx + dz * dz)));
        const h = Math.min(1, Math.max(0, (pts[j + 1] + t * (pts[j + 4] - pts[j + 1])) / 0.132));
        const dist = (a - t * dx) ** 2 + (b - t * dz) ** 2;
        amount = Math.max(amount, (1 - 0.92 * h) * (1 - smooth(0.0011, 0.011 + 0.015 * h, dist)));
      }
      const rgb = v[i + 9] | 0,
        k = 1 - 0.86 * amount;
      out[i + 9] =
        (Math.round(k * (rgb >> 16)) << 16) |
        (Math.round(k * ((rgb >> 8) & 255)) << 8) |
        Math.round(k * (rgb & 255));
    }
  }
  const rig = {
    ...S.ReachRig,
    joints: H.count,
    wideStage: true,
    vertex: G.shader(H.count, shadows, ground),
    uniforms,
    skinStudy,
    deform,
  };
  S.CooldownGear = Object.freeze({ ...H, rig, study, exterior, plain });
})(globalThis.HWMStudio);
