import * as T from 'three'
import { noiseMap } from './surface'
import { herdMesh, type Species } from './herd-mesh'

export const watcherAura = 4

export function animal(kind: Species, moving = true, aura = 0) {
  const calf = kind === 'calf',
    tall = kind === 'giraffe' || calf,
    gazelle = kind === 'gazelle'
  const { near, distant, coat, normal, adult } = herdMesh(kind)
  const h = adult === 'elephant' ? 2.14 : calf ? 0.93 : tall ? 2.6 : gazelle ? 1.13 : 1.18
  const clock = { value: 0 }
  const eyeLevel = calf ? 3.12 : tall ? 4.8 : gazelle ? 1.51 : 1.2
  function individual(shade = 1) {
    const motion = new T.Vector4(0, moving ? 1 : 0, 0, 0)
    const gesture = new T.Vector4(0, 0, 0, 0)
    const blink = { value: 0 }
    const material = new T.MeshBasicMaterial({
      vertexColors: true,
      map: coat,
      side: T.DoubleSide,
      transparent: gazelle || aura === watcherAura,
      opacity: gazelle ? 0.89 : 1,
    })
    material.name = 'animal'
    material.userData = { aura, h, normal, motion, gesture, eyeLevel, blink }
    material.color.setScalar(shade)
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        clock,
        aura: { value: aura },
        fur: { value: noiseMap },
        relief: { value: normal ?? noiseMap },
        hasRelief: { value: normal ? 1 : 0 },
        height: { value: h },
        motion: { value: motion },
        gesture: { value: gesture },
        eyeLevel: { value: eyeLevel },
        blink,
        species: { value: tall ? 1 : gazelle ? 2 : 0 },
      })
      shader.vertexShader =
        'attribute vec2 part; varying vec4 coat; varying vec3 hideWorld,smoothHide; varying float eyeLight; uniform vec4 motion,gesture; uniform float height,eyeLevel,blink;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
      vec3 transformed=position;
      coat=vec4(position,1.);
      float joint=part.x;
      eyeLight=joint==7.?1.-blink:0.;
      float leg=abs(joint);
      float lift=gesture.w;
      float breath=gesture.z;
      if(leg>.1 && leg<2.5){
        float cycle=fract(motion.x+step(1.5,leg)*.5+step(0.,joint)*.24);
        float foot=clamp(1.-(position.y-.09)/height,0.,1.);
        float swing=clamp((cycle-.6)*2.5,0.,1.);
        float up=sin(swing*3.14159)*motion.y;
        float reach=(.3-cycle+smoothstep(.6,1.,cycle))*motion.y;
        float bend=sin(foot*3.14159);
        transformed.x+=foot*reach+sign(joint)*.17*bend*up;
        transformed.y+=foot*up*.16+lift*(1.-foot);
      }else if(joint==3.){
        float tip=clamp(1.-position.y/height,0.,1.);
        transformed.z+=gesture.x*tip;
        transformed.y+=abs(gesture.x)*tip*.41+lift;
      }else if(joint==10.){
        transformed.x+=gesture.y*part.y;
        transformed.y+=.11*gesture.y*part.y;
      }else if(joint>=4.){
        float weight=part.y;
        if(joint==6.) transformed.y+=gesture.y*max(0.,abs(position.z)-.13);
        if(joint==7.) transformed.y=mix(transformed.y,eyeLevel,blink*(1.-smoothstep(.017,.073,abs(transformed.y-eyeLevel))));

        vec3 neck=joint==9.?vec3(2.29,2.1,0.):vec3(.55,height+.24,0.);
        vec3 arm=transformed-neck;
        float dip=motion.z*weight;
        float turn=motion.w*weight;
        float dx=arm.x*cos(dip)-arm.y*sin(dip);
        transformed=neck+vec3(dx*cos(turn)-arm.z*sin(turn),arm.x*sin(dip)+arm.y*cos(dip),arm.z*cos(turn)+dx*sin(turn));
        transformed.y+=lift+breath*.01;
      }else{
        transformed.z*=1.+.027*breath;
        transformed.y+=lift+.01*breath;
      }
      if(modelMatrix[1].y<0.)vColor.rgb*=.33;
      smoothHide=mat3(modelMatrix)*normal;
      hideWorld=(modelMatrix*vec4(transformed,1.)).xyz;
    `,
        )
      shader.vertexShader = shader.vertexShader.replace(
        '#include <fog_vertex>',
        `
      #include <fog_vertex>
      #ifdef USE_FOG
        if(modelMatrix[1].y<0.)vFogDepth*=.53;
      #endif
    `,
      )
      shader.fragmentShader =
        'varying vec4 coat; varying vec3 hideWorld,smoothHide; varying float eyeLight; uniform float species,height,aura,clock; uniform sampler2D fur,relief;uniform float hasRelief;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec2 st=coat.xy+vec2(.37,.21)*abs(coat.z);
      vec4 g=texture2D(fur,st*vec2(1.91,.29));
      if(vMapUv.x>1.5) diffuseColor.rgb=vMapUv.x>2.5?vec3(.009,.005,.003):vec3(.96,.78,.49);
      vec3 n=normalize(smoothHide);
      if(hasRelief>.5){
        vec3 a=dFdx(hideWorld),b=dFdy(hideWorld);
        vec2 u=dFdx(vMapUv),v=dFdy(vMapUv);
        vec3 t=cross(b,n)*u.x+cross(n,a)*v.x;
        vec3 bit=cross(b,n)*u.y+cross(n,a)*v.y;
        vec3 bump=texture2D(relief,vMapUv).xyz*2.-1.;
        float scale=inversesqrt(max(1.e-16,max(dot(t,t),dot(bit,bit))));
        n=normalize(n*bump.z+(t*bump.x+bit*bump.y)*scale*.82);
      }
      vec3 eyeDir=normalize(cameraPosition-hideWorld);
      if(dot(n,eyeDir)<0.)n=-n;
      vec3 lightDir=normalize(vec3(.19,.36,-1.));
      float edge=pow(1.-clamp(dot(n,eyeDir),0.,1.),3.);
      float hair=texture2D(fur,st*vec2(5.1,.73)+g.r*.04).b;
      float velvet=.63+.32*g.a+.24*hair+.19*g.b;
      diffuseColor.rgb*=velvet*(.65+.39*n.y+.76*max(0.,dot(n,lightDir)));
      diffuseColor.rgb+=vec3(1.,.55,.23)*edge*(.02+.27*max(.0,-dot(eyeDir,lightDir)))*(.35+.9*hair)*coat.w;
      if(aura==${watcherAura}.) {
        float pulse=.74+.26*sin(clock*1.48-coat.y*7.+g.r*3.);
        float pattern=smoothstep(.25,.75,texture2D(map,vMapUv).r)*.39;
        float tips=smoothstep(5.04,5.2,coat.y);
        diffuseColor.rgb=diffuseColor.rgb*vec3(.075,.16,.34)+vec3(.14,.83,1.)*((pattern+tips)*pulse+eyeLight*1.6)+vec3(.29,.23,.64)*edge;
        diffuseColor.a*=smoothstep(3.45,4.27,coat.y)*smoothstep(-4.2,.55,hideWorld.y);
        if(diffuseColor.a<.002)discard;
      }else if(aura>0.){
        vec3 light=aura==1.?vec3(.13,1.,.78):aura==2.?vec3(.34,.49,1.):vec3(1.,.24,.055);
        float line=coat.y-height-.15*sin(3.7*coat.x+.6)+.068*sin(8.*coat.x)+g.r*.08;
        float wave=pow(.5+.5*cos(5.*coat.x-clock*2.1),4.);
        vec2 cell=vec2(st.x*9.,line*13.);
        float dots=1.-smoothstep(.025,.23,length(fract(cell)-.5));
        float spots=dots*(1.-smoothstep(.01,.33,abs(line)))*(.4+wave);
        float mark=exp(-abs(line)*36.)+spots+exp(-abs(line+.08)*90.)*.62;
        float horn=smoothstep(.24,.5,abs(coat.z))*smoothstep(1.,1.23,coat.x);
        float crown=species==2.?smoothstep(height+.75,height+.98,coat.y):horn;
        float spine=smoothstep(height+.38,height+.7,coat.y)*(.06+dots*.86);
        diffuseColor.rgb*=.42;
        diffuseColor.rgb+=light*((.38+wave)*mark*coat.w+crown*.92+spine+.025);
      }
    `,
        )
    }

    const mesh = new T.Mesh(near, material)
    return { mesh, motion, gesture, blink }
  }
  const first = individual()
  return { ...first, clock, distant, individual }
}
