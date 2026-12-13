import { ponds } from './biomes'
import grade from './grade.glsl?raw'
import { quality } from './quality'
import { noiseMap } from './surface'
import * as T from 'three'
import { lengthOf, passage, smooth } from './journey'
import type { Land } from './land'

export function caster(...objects: T.Object3D[]) {
  for (const object of objects) object.layers.enable(1)
}

// Trees and rocks don't move. Project their depth once for the whole valley
// and reuse it for dappled shadows and shafts of scattered light in the fog.
export function sunMap(renderer: T.WebGLRenderer, world: Land) {
  const width = quality.shadows * 640,
    height = quality.shadows * 1152
  const map = new T.WebGLRenderTarget(width, height, { depthTexture: new T.DepthTexture(width, height) })
  const eye = new T.OrthographicCamera(-90, 90, 144, -144, 1, 440)
  const z = -lengthOf(world.id) * 0.5
  eye.position.set(35, 74, z - 174)
  eye.lookAt(0, 0, z)
  eye.layers.set(1)
  const hidden: T.Object3D[] = []
  world.scene.traverse((obj) => {
    if (obj.layers.isEnabled(1) && !obj.visible) {
      obj.visible = true
      hidden.push(obj)
    }
  })
  renderer.setRenderTarget(map)
  renderer.render(world.scene, eye)
  for (const obj of hidden) obj.visible = false
  renderer.setRenderTarget(null)
  return { map, matrix: eye.projectionMatrix.clone().multiply(eye.matrixWorldInverse) }
}

export class LightPass {
  target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    samples: 4,
    colorSpace: T.SRGBColorSpace,
  })
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  private uniforms = {
    image: { value: this.target.texture },
    depth: { value: this.target.depthTexture },
    shadowTex: new T.Uniform<T.Texture | null>(null),
    inverseViewProjection: { value: new T.Matrix4() },
    eye: { value: new T.Vector3() },
    lightMatrix: { value: new T.Matrix4() },
    haze: { value: new T.Color() },
    pixel: { value: new T.Vector2() },
    near: { value: 0.01 },
    sun: { value: 0 },
    gain: { value: 1 },
    taps: { value: 12 },
    layers: { value: 5 },
    mist: { value: noiseMap },
    pond: { value: new T.Vector3() },
    time: { value: 0 },
    zone: { value: 0 },
  }
  private screen = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: this.uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
      varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
      fragmentShader: `
      varying vec2 coord;
      uniform sampler2D image,depth,shadowTex;
      uniform float near,sun,gain,time,zone;
      uniform sampler2D mist;
      uniform int taps,layers;
      uniform vec2 pixel;
      uniform vec3 haze,eye,pond;
      uniform mat4 inverseViewProjection,lightMatrix;
      ${grade}
      float distanceTo(float z){return near/(1.-z*(1.-near/300.));}
      float visibility(vec3 p){
        return smoothstep(-.003,.0015,texture2D(shadowTex,p.xy).r-p.z);
      }
      void main(){
        vec4 sceneColor=texture2D(image,coord);
        vec3 c=sceneColor.rgb;
        float z=texture2D(depth,coord).r,d=distanceTo(z);
        float ao=0.;
        vec3 glow=vec3(0.);
        for(int i=0;i<taps;i++){
          float a=float(i)*2.399963;
          vec2 stepDir=pixel*vec2(cos(a),sin(a));
          float r=(float(i)+2.)/(float(taps)+2.);
          float gap=d-distanceTo(texture2D(depth,coord+stepDir*r*min(23.,93./d)).r);
          ao+=smoothstep(.025,.2,gap)*(1.-smoothstep(.23,1.5,gap));
          vec3 tap=texture2D(image,coord+stepDir*r*21.).rgb;
          glow+=tap*smoothstep(.55,1.,max(tap.r,max(tap.g,tap.b)));
        }
        c*=1.-.42*ao/float(taps)*(1.-smoothstep(12.,37.,d));
        vec4 w=inverseViewProjection*vec4(coord*2.-1.,z*2.-1.,1.);
        // Sample the drifting mist along the visible stretch of the view ray.
        // Its height is measured from the plain, including the one overhead.
        vec3 ray=w.xyz/w.w-eye;
        if(mod(zone,2.)==0. && d>1.){
          float vapour=0.;
          for(int i=0;i<layers;i++){
            vec3 p=eye+ray*((float(i)+.5)/float(layers)*min(1.,32./d));
            vec4 cloud=texture2D(mist,p.xz*.028+vec2(time*.004,.0));
            float h=zone==6.?min(p.y,22.-p.y):p.y;
            float waterFog=zone==4.?1.:1.-smoothstep(.0,2.,distance(p.xz,pond.xy)-pond.z);
            float wisp=smoothstep(.49,.79,cloud.g+.14*cloud.b)*exp(-abs(p.y-.28)*4.4);
            vapour+=smoothstep(.32,.76,cloud.r+.12*cloud.g)*exp(-abs(h-.6)*1.1)+waterFog*wisp*1.9;
          }
          float weight=smoothstep(1.,26.,d)*vapour*.45/max(float(layers),1.);
          vec3 tint=zone==8.?vec3(.12,.13,.36):haze;
          c=mix(c,tint,weight);
        }
        if(sun>.0){
          vec3 q=(lightMatrix*vec4(w.xyz/w.w,1.)).xyz*.5+.5;
          vec3 origin=(lightMatrix*vec4(eye,1.)).xyz*.5+.5;
          vec3 dx=vec3(.0013,0.,0.),dy=vec3(0.,.0007,0.);
          float shade=(visibility(q)*2.+visibility(q+dx)+visibility(q-dx)+visibility(q+dy)+visibility(q-dy))/6.;
          c*=1.-(1.-shade)*sun*.54*mix(.13,1.,sceneColor.a)*(1.-smoothstep(7.,42.,d));
          float shaft=0.;
          float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          for(int i=0;i<taps;i++) {
            vec3 point=mix(origin,q,(float(i)+jitter)*min(1.,26./d)/float(taps));
            shaft+=visibility(point);
          }
          c+=haze*sun*shaft*.096/float(taps)*smoothstep(.8,24.,d);
        }
        c+=glow*(zone>=4.&&zone<10.?.32:.135)/float(taps);
        c*=gain;
        gl_FragColor=vec4(develop(c),1.);
        #include <colorspace_fragment>
      }
    `,
    }),
  )
  resize(w: number, h: number) {
    if (this.target.samples !== quality.samples) {
      this.target.dispose()
      this.target.samples = quality.samples
    }
    this.uniforms.layers.value = quality.fog
    this.uniforms.taps.value = quality.taps
    this.target.setSize(w, h)
    this.uniforms.pixel.value.set(1 / w, 1 / h)
  }
  finish(
    renderer: T.WebGLRenderer,
    camera: T.PerspectiveCamera,
    world: Land,
    shadow: ReturnType<typeof sunMap> | undefined,
    end: number,
    s: number,
    time: number,
  ) {
    const u = this.uniforms
    u.time.value = time
    u.zone.value = world.id
    const pond = ponds[world.id]
    if (pond) u.pond.value.set(pond.x, -pond.s, pond.radius)
    if (world.scene.fog) u.haze.value.copy(world.scene.fog.color)
    u.near.value = camera.near
    u.inverseViewProjection.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
    u.eye.value.copy(camera.position)
    u.sun.value = 0
    u.shadowTex.value = shadow?.map.depthTexture ?? null
    if (shadow) {
      u.lightMatrix.value.copy(shadow.matrix)
      const index = world.id / 2
      const fade = smooth(Math.min(Math.abs(s), Math.abs(s - lengthOf(world.id))) / 5)
      u.sun.value = fade * [1, 0.85, 0.23, 0.43, 0, smooth((end - 15) / 10)][index]
    }
    u.gain.value = world.id === 10 ? 0.56 + 0.44 * smooth((end - 12) / 13) : passage(world.id) ? 0.94 : 1
    renderer.setRenderTarget(null)
    renderer.render(this.screen, this.camera)
  }
}
