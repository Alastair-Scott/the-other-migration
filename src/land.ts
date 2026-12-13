import { meadow, litter } from './meadow'
import { surface, noiseMap, panoramas } from './surface'
import * as T from 'three'
import { ground, lengthOf, trail, random, smooth, mix } from './journey'
import { Shape, halo, blend, tint } from './sculpt'

import { water } from './water'
import { palettes, bankDistance } from './biomes'
export type Tick = (time: number, x: number, s: number, still: number, ending: number) => void
export interface Land {
  id: number
  water?: {
    mesh: T.Mesh
    mirror: T.Uniform<T.Texture | null>
    lakeData: T.Vector4
    disturb(x: number, s: number, t: number): void
  }
  scene: T.Scene
  ticks: Tick[]
  listen?: (x: number, s: number, time: number) => boolean
  lods: Set<T.BufferGeometry>
  obstacles: { x: number; s: number; radius: number }[]
}

export function sky({ id, scene, ticks }: Land) {
  const p = palettes[id / 2]
  const night = id === 10
  const uniforms = {
    horizon: { value: new T.Color(night ? 0x4b3456 : p.fog) },
    top: { value: new T.Color(night ? 0x07051c : p.top) },
    clouds: { value: noiseMap },
    daylight: { value: panoramas.daylight },
    starlight: { value: panoramas.starlight },
    aurora: { value: id === 8 ? 1 : id === 4 ? 0.6 : 0 },
    stars: { value: night || id === 4 || id === 8 ? 1 : 0 },
    sun: { value: id === 0 ? 0.65 : 0 },
    time: { value: 0 },
  }
  const dome = new T.Mesh(
    new T.SphereGeometry(210, 36, 20),
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      side: T.BackSide,
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }`,
      fragmentShader: `
      varying vec3 ray;
      uniform vec3 horizon,top;
      uniform float stars,sun,time,aurora;
      uniform sampler2D clouds,daylight,starlight;
      float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 d=normalize(ray);
        float h=max(d.y,0.);
        vec2 uv=d.xz/(h+.12);
        float cloud=noise(uv*1.8+time*.002)*.58+noise(uv*4.)*.26+noise(uv*9.)*.16;
        vec3 col=mix(horizon,top,smoothstep(-.04,.95,h+cloud*.14));
        col+=horizon*(cloud-.48)*.28*smoothstep(.0,.25,h);
        vec4 cirrus=texture2D(clouds,uv*vec2(.18,.26)+vec2(.001*time,0.));
        col*=1.-smoothstep(.48,.8,cirrus.r+.09*cirrus.g)*.32*smoothstep(.01,.22,h);
        float longitude=atan(d.x,-d.z)*.15915494;
        float latitude=asin(min(h,.99999))*.31831;
        vec2 cloudUV=vec2(.57+longitude+.00043*time*h,.5+latitude*(.75+.5*latitude));
        vec3 skyPhoto=texture2D(daylight,cloudUV).rgb;
        float lightness=dot(skyPhoto,vec3(.54,.36,.1));
        vec3 storm=mix(top*.65,horizon*1.22,smoothstep(.32,.97,lightness));
        vec3 amber=pow(skyPhoto,vec3(2.1,2.85,3.5))*vec3(1.23,.76,.56);
        vec3 bank=mix(storm,amber,smoothstep(0.,.6,sun));
        vec3 galaxy=texture2D(starlight,vec2(.68+longitude,.5+latitude)).rgb;
        float starscape=pow(max(0.,dot(galaxy,vec3(.37,.4,.23))-.28),2.);
        vec3 cosmos=col*.65+vec3(.56,.65,1.2)*starscape;
        col=mix(col,mix(bank,cosmos,stars),smoothstep(.0,.14,h)*.89);
        float dist=distance(d,normalize(vec3(.19,.232,-1.)));
        col+=vec3(1.,.55,.23)*sun*(.68*exp(-dist*6.)+.55*exp(-dist*20.)+1.75*(1.-smoothstep(.023,.025,dist)));
        if(aurora>0.){
          float az=atan(d.x,-d.z);
          float arc=h-.49-.12*sin(az*4.+time*.1)-.04*sin(az*11.+time*.19);
          float curtains=texture2D(clouds,vec2(az*1.8-time*.012,arc*.18)).r;
          float bands=exp(-abs(arc)*9.)+.35*exp(-abs(arc+.12)*16.);
          col+=mix(vec3(.02,.65,.52),vec3(.35,.095,.62),smoothstep(-.1,.18,arc))
               *aurora*bands*curtains*curtains*smoothstep(.07,.3,h);
        }
        if(aurora>.9 && d.z<0.){
          vec2 axis=vec2(d.x,h-.394);
          float a=atan(axis.y,axis.x);
          float r=length(axis);
          float arc=abs(r-.126);
          float ray=texture2D(clouds,normalize(axis)*.68+time*.006).g;
          float plume=.55+.44*sin(7.*a+sin(5.*a-time*.4)+time*.27);
          float corona=exp(-arc*36.)*(.35+ray*plume)+exp(-arc*310.);
          col=mix(col,vec3(.012,.004,.032),1.-smoothstep(.12,.127,r));
          col+=vec3(1.,.38,.11)*corona+vec3(.4,.035,.21)*exp(-arc*12.)*ray;
        }
        vec2 q=uv*98.;
        col+=stars*step(.986,hash(floor(q)))*(1.-smoothstep(.02,.17,length(fract(q)-.5)))*smoothstep(.05,.5,h);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
  dome.material.name = 'sky'
  dome.frustumCulled = false
  dome.renderOrder = 100
  scene.add(dome)
  scene.fog = new T.FogExp2(uniforms.horizon.value, night ? 0.026 : p.density)
  const fog = scene.fog
  ticks.push((time, _x, _s, _still, end) => {
    uniforms.time.value = time
    if (night) {
      const t = smooth((end - 15) / 10)
      uniforms.horizon.value.set(0x4b3456).lerp(new T.Color(p.fog), t)
      uniforms.top.value.set(0x07051c).lerp(new T.Color(p.top), t)
      uniforms.stars.value = 1 - t
      uniforms.sun.value = t
      fog.color.copy(uniforms.horizon.value)
    }
  })
}

export function* terrain(land: Land, memories: T.Texture[]) {
  const { id, scene } = land
  const p = palettes[id / 2],
    rand = random(100 + id)
  const length = lengthOf(id)
  const wet = id === 4
  const shape = new Shape()
  const width = 96
  for (let s = -90; s <= length + 90; s++) {
    if (s % 20 === 0) yield
    const path = trail(id, s)
    for (let x = -width; x <= width; x++) {
      const d = Math.abs(x - path)
      const y = ground(id, x, s)
      const shore = bankDistance(id, x, s)
      const soil = blend(p.soil, p.grass, smooth((d - 0.65) * 0.7))
      const c = tint(soil, (0.59 + 0.36 * rand() + 0.09 * Math.sin(x * 1.6 + s)) * (d < 1.2 ? 1.18 : 0.85))
      if (d < 1.4) c.multiplyScalar(0.93 + 0.09 * Math.cos((d + 0.13 * Math.sin(s)) * 6))
      const i = shape.vertex(
        x,
        wet ? -0.22 : shore < 1.4 ? mix(-0.34, y, smooth((shore - 0.47) / 0.93)) : y,
        -s,
        c,
      )
      const j = i - 2 * width - 1
      if (x > -width && s > -90) shape.faces.push(j - 1, j, i, j - 1, i, i - 1)
    }
  }
  scene.add(shape.mesh(surface('soil')))
  yield
  yield* meadow(land)
  litter(land)
  yield
  water(land, memories)
}

export function motes({ id, scene, ticks }: Land) {
  const rand = random(55 + id),
    points = []
  const length = lengthOf(id)
  for (let i = 0; i < (id % 2 ? 180 : 1100); i++)
    points.push((rand() - 0.5) * (id % 2 ? 7 : 74), rand() * (id % 2 ? 6 : 14), -rand() * (length + 20))
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const dust = new T.Points(
    geo,
    new T.PointsMaterial({
      map: halo,
      size: 0.27,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: T.AdditiveBlending,
      color: id === 4 ? 0x51ffff : 0xffc280,
    }),
  )
  scene.add(dust)
  ticks.push((t) => {
    dust.position.set(Math.sin(t * 0.17) * 0.8, Math.cos(t * 0.32) * 0.43, Math.sin(t * 0.24) * 0.6)
  })
}
